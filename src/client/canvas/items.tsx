import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { Image as ImageIcon, Play, TriangleAlert } from "lucide-react";
import { DEFAULTS, type BoxItem, type ComponentItem, type FrameItem, type ImageItem, type NoteItem, type SectionItem, type ShapeItem, type ShapeKind, type TextItem } from "../../shared/board.ts";
import type { InstanceStatus, MatterRuntime, TreeCallbacks } from "../../shared/bridge.ts";
import { fitDashes } from "../../shared/arrow-look.ts";
import type { Theme } from "../../shared/config.ts";
import { definitionsById, startSize } from "../../shared/definitions.ts";
import { intersects, type Rect, type Size } from "../../shared/geometry.ts";
import { endRoom, heightFor, shapePath, sideRoom } from "../../shared/shapes.ts";
import type { TreeNode } from "../../shared/tree.ts";
import { chooseImage, patchItems, stopEditing } from "../app/actions.ts";
import { writeBack } from "../app/play.ts";
import { previewSize, startPreview } from "../app/preview.ts";
import { imageUrl } from "../app/api.ts";
import { change } from "../app/board.ts";
import { NO_THEME } from "../app/page-theme.ts";
import { getRuntime, whenRuntime } from "../app/runtime.ts";
import { boardSize, fillsBox, INSTANCE_LAYOUT, knownLook, rememberLook } from "../app/sizing.ts";
import { get, reportProblem, reportSize, useStore, type State } from "../app/store.ts";
import { Button, Tooltip } from "../ui/index.ts";
import { useHeldPlaces } from "./held.ts";
import { ScreenFrame } from "./Screen.tsx";
import { zoomReader } from "./zoom.ts";

interface ViewProps<T> {
  item: T;
  selected: boolean;
  editing: boolean;
}

/** Tell the store how big an item that sizes itself turned out. */
function useMeasured(id: string) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const report = () => reportSize(id, { w: element.offsetWidth, h: element.offsetHeight });
    const observer = new ResizeObserver(report);
    observer.observe(element);
    report();
    return () => {
      observer.disconnect();
      reportSize(id, undefined);
    };
  }, [id]);
  return ref;
}

function place(item: BoxItem, size: CSSProperties = {}): CSSProperties {
  return { left: item.x, top: item.y, ...size };
}

interface WordsProps {
  id: string;
  text: string;
  editing: boolean;
  placeholder: string;
  /** Kept in the item, however the item keeps its words. */
  onChange: (text: string) => void;
}

/** Write the words of a note, a text or a shape back to it as they are typed. */
function setText(id: string) {
  return (text: string) => patchItems([id], (item) => (item.type === "note" || item.type === "text" || item.type === "shape" ? { ...item, text } : item), `text:${id}`);
}

/** The words of a note, a text, a shape or an arrow: plain when shown, a text box of the same size when typed into. */
export function Words({ id, text, editing, placeholder, onChange }: WordsProps) {
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!editing) return;
    const element = box.current;
    element?.focus({ preventScroll: true });
    element?.setSelectionRange(element.value.length, element.value.length);
  }, [editing]);

  if (!editing) return <div className="m-words">{text}</div>;
  return (
    <div className="m-edit" data-value={text || placeholder}>
      <textarea
        ref={box}
        value={text}
        placeholder={placeholder}
        spellCheck={false}
        rows={1}
        aria-label={`Words of ${id}`}
        onChange={(event) => onChange(event.target.value)}
        onBlur={stopEditing}
        onKeyDown={(event) => {
          if (event.key === "Escape") event.currentTarget.blur();
          event.stopPropagation();
        }}
      />
    </div>
  );
}

/** The sizes a new note tries its words at, largest first. Past the last it has the size every note had before, the one a note keeps when its file says nothing, and it grows. */
const NOTE_STEPS = ["1", "2", "3"] as const;
/** The room a note keeps around its words: over and under together, and on both sides together. The style sheet sets the same. */
const NOTE_ROOM = { h: 28, w: 32 };

function NoteView({ item, selected, editing }: ViewProps<NoteItem>) {
  const ref = useMeasured(item.id);
  const auto = item.size === "auto";
  // The words are set at the largest size at which they fit the note as it is kept, and no word of them is cut. Before paint, so no wrong size is ever seen.
  useLayoutEffect(() => {
    const element = ref.current;
    const words = element?.firstElementChild;
    if (!element || !(words instanceof HTMLElement)) return;
    delete element.dataset.step;
    if (!auto) return;
    for (const step of NOTE_STEPS) {
      element.dataset.step = step;
      if (words.offsetHeight <= item.h - NOTE_ROOM.h && wordsFit(element, words)) return;
    }
    delete element.dataset.step;
  }, [ref, auto, item.text, item.w, item.h, editing]);
  return (
    <div ref={ref} className="m-ui m-item m-note" data-item={item.id} data-color={item.color} data-selected={selected} style={place(item, { width: item.w, minHeight: item.h })}>
      <Words id={item.id} text={item.text} editing={editing} placeholder="Note" onChange={setText(item.id)} />
    </div>
  );
}

/** True when no word is wider than the room there is for it. Words break anywhere to stay inside, which would hide one that did not fit, so they are asked with that off. */
function wordsFit(note: HTMLElement, words: HTMLElement): boolean {
  note.dataset.whole = "true";
  const fits = words.scrollWidth <= words.clientWidth;
  delete note.dataset.whole;
  return fits;
}

/** The ink and the gap of a dashed border. */
const BORDER_DASH = [5, 6] as const;

/** A shape's outline, drawn to the size it is on the board. */
export function ShapeOutline({ kind, size, dashed = false }: { kind: ShapeKind; size: Size; dashed?: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  const { outline, lid } = shapePath(kind, size);
  // The dashes are fitted to the outline, so they meet where it closes.
  useLayoutEffect(() => {
    for (const path of ref.current?.querySelectorAll("path") ?? []) {
      if (dashed) path.style.strokeDasharray = fitDashes(path.getTotalLength(), BORDER_DASH, path.dataset.part !== "lid").join(" ");
      else path.style.removeProperty("stroke-dasharray");
    }
  }, [outline, lid, dashed]);
  return (
    <svg ref={ref} className="m-shape-outline" aria-hidden="true">
      <path d={outline} />
      {lid && <path data-part="lid" d={lid} />}
    </svg>
  );
}

/** How a shape is drawn: its outline, filled and lined as the item says, and the room its words are kept in. */
export function shapeLook(item: Pick<ShapeItem, "shape" | "fill" | "border" | "size" | "align">, size: Size) {
  const side = sideRoom(item.shape, size.w);
  const { top, bottom } = endRoom(item.shape, size);
  return {
    "data-kind": item.shape,
    "data-color": item.fill ?? "paper",
    "data-stroke": item.border ?? "ink",
    "data-size": item.size ?? DEFAULTS.shape.size,
    "data-align": item.align ?? "center",
    style: { width: size.w, height: size.h, padding: `${top}px ${side}px ${bottom}px` },
  };
}

function ShapeView({ item, selected, editing }: ViewProps<ShapeItem>) {
  const ref = useMeasured(item.id);
  const words = useRef<HTMLDivElement>(null);
  // How tall the words are, which says how tall the shape must be to hold them. The room at their sides goes by the width alone, so this does not change as the shape grows.
  const [tall, setTall] = useState(0);
  useLayoutEffect(() => {
    const element = words.current;
    if (!element) return;
    const read = () => setTall(element.offsetHeight);
    const observer = new ResizeObserver(read);
    observer.observe(element);
    read();
    return () => observer.disconnect();
  }, []);
  const size = { w: item.w, h: Math.max(item.h, heightFor(item.shape, item.w, tall)) };
  const { style, ...look } = shapeLook(item, size);
  return (
    <div ref={ref} className="m-ui m-item m-shape" data-item={item.id} {...look} data-selected={selected} style={place(item, style)}>
      <ShapeOutline kind={item.shape} size={size} dashed={item.dashed === true} />
      <div ref={words} className="m-shape-words">
        <Words id={item.id} text={item.text} editing={editing} placeholder="" onChange={setText(item.id)} />
      </div>
    </div>
  );
}

function TextView({ item, selected, editing }: ViewProps<TextItem>) {
  const ref = useMeasured(item.id);
  return (
    <div ref={ref} className="m-ui m-item m-text" data-item={item.id} data-size={item.size} data-fixed={item.w !== undefined} data-selected={selected} style={place(item, { width: item.w ?? "max-content" })}>
      <Words id={item.id} text={item.text} editing={editing} placeholder="Text" onChange={setText(item.id)} />
    </div>
  );
}

function ImageView({ item, selected }: ViewProps<ImageItem>) {
  const ref = useMeasured(item.id);
  // With no picture yet it is an empty place for one, and says so.
  if (item.src === undefined) {
    return (
      <div ref={ref} className="m-ui m-item m-image" data-empty="true" data-item={item.id} data-selected={selected} style={place(item, { width: item.w ?? DEFAULTS.image.w, height: item.h ?? DEFAULTS.image.h })}>
        <ImageIcon size={20} strokeWidth={1.5} aria-hidden="true" className="m-image-mark" />
        <Button data-part="action" onClick={() => chooseImage(item.id)}>
          Choose image
        </Button>
      </div>
    );
  }
  return (
    <div ref={ref} className="m-ui m-item m-image" data-item={item.id} data-selected={selected} style={place(item, { width: item.w ?? 360, height: item.h ?? "auto" })}>
      <img
        src={imageUrl(item.src)}
        alt=""
        draggable={false}
        onLoad={(event) => {
          // A picture added by hand may leave its size out. Fill it in once, from the picture itself.
          if (item.w !== undefined && item.h !== undefined) return;
          const { naturalWidth, naturalHeight } = event.currentTarget;
          if (!naturalWidth || !naturalHeight) return;
          const w = item.w ?? Math.min(naturalWidth, 480);
          const h = Math.round((naturalHeight / naturalWidth) * w);
          change((list) => list.map((other) => (other.id === item.id && other.type === "image" ? { ...other, w, h } : other)), { record: false });
        }}
      />
    </div>
  );
}

/** The text box a section's or frame's name is typed in. It starts from the name each time it opens. */
function TitleEditor({ id, title, own }: { id: string; title: string; own: boolean }) {
  const [draft, setDraft] = useState(title);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => {
    box.current?.focus({ preventScroll: true });
    box.current?.select();
  }, []);
  const commit = () => {
    const next = draft.trim();
    if (next && next !== title) patchItems([id], (item) => (item.type === "section" || item.type === "frame" ? { ...item, title: next } : item));
    stopEditing();
  };
  return (
    <div className={own ? "m-ui m-title" : "m-title"}>
      <input
        ref={box}
        value={draft}
        aria-label="Name"
        spellCheck={false}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
          event.stopPropagation();
        }}
      />
    </div>
  );
}

/**
 * A section's or frame's name: a label to grab it by, and a text box while it is being renamed.
 * With `own` it starts from Matter's look by itself, for a page, whose frame does not.
 */
function Title({ id, title, editing, own = false }: { id: string; title: string; editing: boolean; own?: boolean }) {
  if (editing) return <TitleEditor id={id} title={title} own={own} />;
  return (
    <div className={own ? "m-ui m-title" : "m-title"} data-part="label">
      {title}
    </div>
  );
}

/** The way to try a screen, at the other end of the line of its name, while the screen is selected. With little room for it on the window there is none. */
function ScreenPlay({ item }: { item: FrameItem }) {
  const fits = useStore((state) => item.w * state.camera.z >= 72);
  if (!fits) return null;
  return (
    <Tooltip label="Preview">
      <button ref={zoomReader} type="button" className="m-ui m-screen-play" data-part="play" aria-label={`Preview ${item.title}`} onClick={() => startPreview(item.id)}>
        <Play size={12} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </Tooltip>
  );
}

/** What a held component asks of the board: a control written back, and whether it could be drawn. */
const HELD: TreeCallbacks = {
  onChange: writeBack,
  onStatus: (id, status) => reportProblem(id, status.kind === "ok" ? undefined : status.message),
};

/** The ids of everything in a tree of held components. */
function idsIn(held: Record<string, TreeNode[]> | undefined): string[] {
  const ids: string[] = [];
  const visit = (nodes: readonly TreeNode[]) => {
    for (const node of nodes) {
      ids.push(node.id);
      for (const list of Object.values(node.slots ?? {})) visit(list);
    }
  };
  for (const list of Object.values(held ?? {})) visit(list);
  return ids;
}

/** Why the first of these that could not be drawn could not be. */
function useHeldProblem(held: Record<string, TreeNode[]> | undefined): string | undefined {
  const ids = useMemo(() => idsIn(held), [held]);
  return useStore((state: State) => {
    for (const id of ids) if (state.problems[id] !== undefined) return state.problems[id];
    return undefined;
  });
}

interface Drawn<P> {
  update(props: P): void;
  unmount(): void;
}

/**
 * An element in the page itself for the project's React to draw into, where
 * the project's CSS applies. A <slot> of the same name shows it on the
 * canvas. It answers the pointer and the keyboard only while it is in use;
 * otherwise it is `inert`, so a press lands on the item behind it, nothing
 * in it lights up under the pointer, and Tab passes it by.
 */
function useLive<P extends { theme?: Theme }>(host: HTMLElement, slot: string, style: string, props: P, inUse: boolean, start: (runtime: MatterRuntime, element: HTMLElement, props: P) => Drawn<P>): RefObject<HTMLDivElement | undefined> {
  const handle = useRef<Drawn<P>>(undefined);
  const instance = useRef<HTMLDivElement>(undefined);
  const now = useRef({ props, inUse, start });
  useLayoutEffect(() => {
    now.current = { props, inUse, start };
  });

  useEffect(() => {
    const element = document.createElement("div");
    element.slot = slot;
    element.style.cssText = style;
    // The theme's class goes on the element around the component, in the page, where the project's CSS can see it.
    element.className = now.current.props.theme?.class ?? "";
    element.inert = !now.current.inUse;
    instance.current = element;
    host.append(element);
    const stopWaiting = whenRuntime(() => {
      const runtime = getRuntime();
      if (runtime) handle.current = now.current.start(runtime, element, now.current.props);
    });
    return () => {
      stopWaiting();
      handle.current?.unmount();
      handle.current = undefined;
      instance.current = undefined;
      element.remove();
    };
  }, [host, slot, style]);

  useEffect(() => {
    const element = instance.current;
    if (!element) return;
    // Whatever in it had the keyboard gives it back, so the board's own shortcuts work again.
    if (!inUse && document.activeElement instanceof HTMLElement && element.contains(document.activeElement)) document.activeElement.blur();
    element.inert = !inUse;
  }, [inUse]);

  useEffect(() => {
    handle.current?.update(props);
    if (instance.current) instance.current.className = props.theme?.class ?? "";
  }, [props]);

  return instance;
}

const EDGES = ["n", "e", "s", "w"] as const;

function Edges() {
  return EDGES.map((edge) => <span key={edge} className="m-edge" data-edge={edge} data-part="edge" />);
}

function SectionView({ item, selected, editing }: ViewProps<SectionItem>) {
  return (
    <div className="m-ui m-item m-section" data-item={item.id} data-color={item.color} data-selected={selected} style={place(item, { width: item.w, height: item.h })}>
      <Edges />
      <Title id={item.id} title={item.title} editing={editing} />
    </div>
  );
}

/**
 * The project's side of a page fills the frame, and lays out like the app's
 * own root: what is in it runs down the page. It is a world of its own for
 * `position: fixed`, and its words cannot be selected.
 */
const PAGE_STYLE = "display:block;box-sizing:border-box;position:relative;transform:translate(0);width:100%;height:100%;-webkit-user-select:none;user-select:none";

/** How long a screen's own frame is waited for before the copy on the board is used after all. */
const FRAME_WAIT_MS = 10_000;

/** Where a screen's own frame is under Interact: not painted yet, painted, or given up on. */
type FrameState = "waiting" | "drawn" | "failed";

/** Leave an element where it is, unseen, or show it again. */
function setUnseen(element: HTMLElement, unseen: boolean): void {
  if (unseen) element.style.setProperty("visibility", "hidden");
  else element.style.removeProperty("visibility");
}

/** True when any of a box on the board is in the window. */
function inWindow({ camera, viewport }: Pick<State, "camera" | "viewport">, box: Rect): boolean {
  return intersects({ x: -camera.x / camera.z, y: -camera.y / camera.z, w: viewport.w / camera.z, h: viewport.h / camera.z }, box);
}

/**
 * A frame that is a page. The components put in it are drawn by the
 * project's React as one tree, in the order they are in, and the project's
 * own components lay them out. Nothing of Matter's styles what is inside, so
 * the frame itself does not start from Matter's own look: only its name does.
 */
function PageView({ item, selected, editing, previewed, host, theme, held }: ViewProps<FrameItem> & { previewed: boolean; host: HTMLElement; theme: Theme | undefined; held: Record<string, TreeNode[]> | undefined }) {
  const ref = useRef<HTMLDivElement>(null);
  const page = useStore((state) => state.pageColors[theme?.name ?? NO_THEME]);
  const interact = useStore((state) => state.tool === "interact");
  // In Preview the screen that is shown is run in a frame of its own, where the window its components see is the screen (see `ScreenFrame`).
  // On a board with no screen picked, which is run as a whole, that is every screen in view.
  const inView = useStore((state) => state.tool === "interact" && (state.preview?.screen == null ? inWindow(state, item) : state.preview.screen === item.id));
  // While it has the window it is the shape of the window, as the app is in a browser. On the board it is the size it was drawn. Two numbers, since the store compares what is read by identity.
  const wide = useStore((state) => previewSize(state, item.id)?.w);
  const tall = useStore((state) => previewSize(state, item.id)?.h);
  const [framed, setFramed] = useState(false);
  const [frame, setFrame] = useState<FrameState>("waiting");
  // A screen has its frame from when it is first in view until Interact is left, so what was done in it is kept while the board is moved about.
  if (!interact) {
    if (framed) setFramed(false);
    if (frame !== "waiting") setFrame("waiting");
  } else if (inView && !framed && frame !== "failed") setFramed(true);
  const drawn = frame === "drawn";
  const failed = frame === "failed";
  const onDrawn = useCallback((is: boolean) => setFrame((before) => (is ? "drawn" : before === "drawn" ? "waiting" : before)), []);
  // A frame that never draws gives the screen back to the copy on the board, which can then be used as it was before there were frames.
  useEffect(() => {
    if (!framed || drawn) return;
    const timer = setTimeout(() => {
      setFramed(false);
      setFrame("failed");
    }, FRAME_WAIT_MS);
    return () => clearTimeout(timer);
  }, [framed, drawn]);
  // The copy on the board stays as it was drawn until the frame has painted, and is unseen after. It is never the one that is used, unless the frame failed.
  const inUse = interact && failed;
  const runtimeError = useStore((state) => (state.runtime.status === "error" ? state.runtime.message : undefined));
  const slot = `matter-${item.id}`;
  const props = useMemo(() => ({ nodes: Object.values(held ?? {}).flat(), ...(theme ? { theme } : {}) }), [held, theme]);
  const instance = useLive(host, slot, PAGE_STYLE, props, inUse, (runtime, element, first) => runtime.mountTree(element, first, HELD));
  useHeldPlaces(item.id, held !== undefined, ref, instance);
  useEffect(() => {
    const element = instance.current;
    if (!element) return;
    setUnseen(element, drawn);
    return () => setUnseen(element, false);
  }, [instance, drawn]);
  const problem = useHeldProblem(held) ?? (held ? runtimeError : undefined);
  return (
    <div ref={ref} className="m-item m-frame" data-page="true" data-item={item.id} data-selected={selected} data-previewed={previewed || undefined} style={place(item, { width: wide ?? item.w, height: tall ?? item.h, ...(page ? ({ "--m-page": page } as CSSProperties) : {}) })}>
      <div className="m-live" data-part="live">
        <slot name={slot} />
        {framed && <ScreenFrame title={item.title} props={props} onDrawn={onDrawn} />}
        {problem && (
          <div className="m-ui m-problem" data-part="label">
            <TriangleAlert size={14} strokeWidth={1.75} aria-hidden="true" />
            {problem}
          </div>
        )}
      </div>
      <Edges />
      <Title id={item.id} title={item.title} editing={editing} own />
      {selected && <ScreenPlay item={item} />}
    </div>
  );
}

/** A frame is a screen, so it is drawn on the page's own background, in the theme the frame is in. */
function FrameView({ item, selected, editing, previewed, theme }: ViewProps<FrameItem> & { previewed: boolean; theme: Theme | undefined }) {
  const page = useStore((state) => state.pageColors[theme?.name ?? NO_THEME]);
  return (
    <div className="m-ui m-item m-frame" data-item={item.id} data-selected={selected} data-previewed={previewed || undefined} style={place(item, { width: item.w, height: item.h, ...(page ? ({ "--m-page": page } as CSSProperties) : {}) })}>
      <Edges />
      <Title id={item.id} title={item.title} editing={editing} />
      {selected && <ScreenPlay item={item} />}
    </div>
  );
}

/**
 * The project's side of a component is as large as the item on the board.
 * Its words cannot be selected, as nothing else on the board can. A text box in it still can be typed in.
 */
const INSTANCE_STYLE = `${INSTANCE_LAYOUT};width:100%;height:100%;-webkit-user-select:none;user-select:none`;

/**
 * A live component. The project's React draws it into an element in the page
 * itself, where the project's CSS applies, and a <slot> shows that element
 * here, at the item's place on the canvas.
 *
 * It runs all the time, but it answers the pointer and the keyboard only
 * while it is in use: under the Interact tool, or once a double click has
 * opened it. Otherwise it is `inert`, so a press lands on the item behind
 * it, nothing in it lights up under the pointer, and Tab passes it by.
 */
function ComponentView({ item, selected, hushed, previewed, host, theme, held }: ViewProps<ComponentItem> & { hushed: boolean; previewed: boolean; host: HTMLElement; theme: Theme | undefined; held: Record<string, TreeNode[]> | undefined }) {
  const ref = useMeasured(item.id);
  const [status, setStatus] = useState<InstanceStatus>({ kind: "ok" });
  const inUse = useStore((state) => state.tool === "interact");
  const name = useStore((state) => definitionsById(state.runtime.definitions).get(item.component)?.name);
  const runtimeError = useStore((state) => (state.runtime.status === "error" ? state.runtime.message : undefined));
  const slot = `matter-${item.id}`;
  const props = useMemo(
    () => ({ component: item.component, where: "board" as const, ...(item.state === undefined ? {} : { state: item.state }), ...(item.values ? { values: item.values } : {}), ...(theme ? { theme } : {}), ...(held ? { slots: held } : {}), ...(item.link === undefined ? {} : { link: true }) }),
    [item.component, item.state, item.values, item.link, theme, held],
  );
  const id = item.id;
  const instance = useLive(host, slot, INSTANCE_STYLE, props, inUse, (runtime, element, first) =>
    runtime.mount(element, first, {
      onChange: (patch) => writeBack(id, patch),
      onStatus: setStatus,
      held: HELD,
    }),
  );
  useHeldPlaces(item.id, held !== undefined, ref, instance);
  const heldProblem = useHeldProblem(held);

  // One with a side nobody has sized is looked at once it has drawn. A side it takes the room on gets the size its definition asks for; a side it has a size of its own on is left to fit it.
  const noWidth = item.w === undefined;
  const noHeight = item.h === undefined;
  useEffect(() => {
    const element = instance.current;
    const frame = ref.current;
    if ((!noWidth && !noHeight) || !element || !frame) return;
    let done = false;
    const look = () => {
      if (done) return;
      const definition = definitionsById(get().runtime.definitions).get(item.component);
      if (!definition) return;
      const found = knownLook(definition, item.state) ?? fillsBox(element, frame, startSize(definition, item.state));
      if (!found) return;
      stop();
      rememberLook(definition, item.state, found);
      const { w, h } = boardSize(definition, item.state) ?? {};
      if (!(noWidth && w !== undefined) && !(noHeight && h !== undefined)) return;
      change((list) => list.map((other) => (other.id === item.id && other.type === "component" ? { ...other, ...(other.w === undefined && w !== undefined ? { w } : {}), ...(other.h === undefined && h !== undefined ? { h } : {}) } : other)), { record: false });
    };
    // One with no size of its own never changes size as it draws, so what it draws is watched for as well.
    const resized = new ResizeObserver(look);
    const drew = new MutationObserver(look);
    const stop = () => {
      done = true;
      resized.disconnect();
      drew.disconnect();
      cancelAnimationFrame(frameId);
    };
    resized.observe(element);
    drew.observe(element, { childList: true, subtree: true });
    const frameId = requestAnimationFrame(look);
    return stop;
  }, [noWidth, noHeight, item.id, item.component, item.state, ref, instance]);

  const problem = status.kind === "ok" ? (name === undefined ? runtimeError : heldProblem) : status.message;
  return (
    <div ref={ref} className="m-item m-component" data-item={item.id} data-selected={selected} data-hushed={hushed || undefined} data-previewed={previewed || undefined} style={place(item, { width: item.w ?? "max-content", height: item.h })}>
      <div className="m-ui m-component-label" data-part="label">
        {name ?? item.component}
        {item.state ? ` · ${item.state}` : ""}
      </div>
      <div className="m-live" data-part="live">
        <slot name={slot} />
        {problem && (
          <div className="m-ui m-problem" data-part="label">
            <TriangleAlert size={14} strokeWidth={1.75} aria-hidden="true" />
            {problem}
          </div>
        )}
      </div>
    </div>
  );
}

interface ItemViewProps {
  item: BoxItem;
  selected: boolean;
  /** True for one that is selected while its name gives way to what is being placed or dropped. */
  hushed: boolean;
  editing: boolean;
  /** True for what Preview is showing: one screen, and the components that sit on it. */
  previewed: boolean;
  host: HTMLElement;
  /** The theme it is shown in, when the project has themes. */
  theme: Theme | undefined;
  /** What it holds, when it holds anything: the components the project's React draws inside it. */
  held: Record<string, TreeNode[]> | undefined;
}

/** One item on the canvas. It draws again only when the item itself changes, or what it holds does. */
export const ItemView = memo(function ItemView({ item, selected, hushed, editing, previewed, host, theme, held }: ItemViewProps) {
  switch (item.type) {
    case "note":
      return <NoteView item={item} selected={selected} editing={editing} />;
    case "text":
      return <TextView item={item} selected={selected} editing={editing} />;
    case "shape":
      return <ShapeView item={item} selected={selected} editing={editing} />;
    case "image":
      return <ImageView item={item} selected={selected} editing={editing} />;
    case "section":
      return <SectionView item={item} selected={selected} editing={editing} />;
    case "frame":
      if (item.page) return <PageView item={item} selected={selected} editing={editing} previewed={previewed} host={host} theme={theme} held={held} />;
      return <FrameView item={item} selected={selected} editing={editing} previewed={previewed} theme={theme} />;
    case "component":
      return <ComponentView item={item} selected={selected} hushed={hushed} editing={editing} previewed={previewed} host={host} theme={theme} held={held} />;
  }
});
