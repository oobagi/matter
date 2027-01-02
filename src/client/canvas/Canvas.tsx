import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { PLAY_ATTRIBUTE } from "../../shared/bridge.ts";
import type { Theme } from "../../shared/config.ts";
import { Image as ImageIcon } from "lucide-react";
import { DEFAULTS, itemsById, type Item } from "../../shared/board.ts";
import { toWorld } from "../../shared/geometry.ts";
import { isPutTool } from "../app/actions.ts";
import { boxFinder, footprint, lockedIn, paintOrder, unseenIn } from "../app/items.ts";
import { keptTrees } from "../app/nesting.ts";
import { attachParts, redrawn } from "../app/parts.ts";
import { withPlayed } from "../app/play.ts";
import { previewed, refit } from "../app/preview.ts";
import { measure, set, useStore } from "../app/store.ts";
import { boardTheme, themeFinder } from "../app/themes.ts";
import { drawDotGrid } from "./dot-grid.ts";
import { attachGestures } from "./gestures.ts";
import { ItemView, shapeLook, ShapeOutline } from "./items.tsx";
import { ArrowView, DraftArrow, Overlay } from "./overlay.tsx";
import { hasComponents, nextLevel, SAFARI } from "./sharp.ts";
import { WordEditor } from "./WordEditor.tsx";
import { tellZoom, zoomReadersChanged } from "./zoom.ts";

/** The dots behind the board, painted again whenever the view moves. */
function Grid() {
  const ref = useRef<HTMLCanvasElement>(null);
  const camera = useStore((state) => state.camera);
  const viewport = useStore((state) => state.viewport);

  useLayoutEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || viewport.w === 0 || viewport.h === 0) return;
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(viewport.w * ratio);
    const height = Math.round(viewport.h * ratio);
    // Setting the size clears the picture, so it is only set when it changes.
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    drawDotGrid(context, camera, viewport, ratio, getComputedStyle(canvas).getPropertyValue("--m-dot").trim() || "rgba(20, 20, 15, 0.2)");
  }, [camera, viewport]);

  return <canvas ref={ref} className="m-grid" aria-hidden="true" />;
}

/**
 * Where the board is looked at from, put on the world as it changes. It is a thing of its own so that a step of a
 * pan or a zoom draws this and nothing else: the board itself, with everything on it, is not gone over again.
 *
 * In Safari a board with components on it is laid out larger past 100%, and scaled by that much less, so it stays
 * sharp (`sharp.ts`). The level is part of the same write as the scale, so the two are never a frame apart.
 */
function View({ world }: { world: RefObject<HTMLDivElement | null> }) {
  const camera = useStore((state) => state.camera);
  const enlarges = useStore((state) => SAFARI && hasComponents(state.items));
  const zooming = useStore((state) => SAFARI && state.zooming);
  const [level, setLevel] = useState(1);
  const next = enlarges ? nextLevel(level, camera.z, !zooming) : 1;
  if (next !== level) setLevel(next);
  useLayoutEffect(() => {
    const element = world.current;
    if (!element) return;
    if (level === 1) element.style.removeProperty("zoom");
    else element.style.setProperty("zoom", String(level));
    // Under `zoom` the element's own lengths are that much larger too, so where it is moved to is divided as the scale is.
    element.style.setProperty("transform", `translate(${camera.x / level}px, ${camera.y / level}px) scale(${camera.z / level})`);
  }, [camera, level, world]);
  // The zoom is not put on the board for everything to inherit: what is drawn by it is told, in the same turn as the board is scaled.
  useLayoutEffect(() => tellZoom(camera.z, world.current), [camera.z, world]);
  return null;
}

const NO_THEMES: readonly Theme[] = [];

/**
 * Whether the board is kept as one picture while it is zoomed (see `zoomUnderWay`). Chrome then scales the picture
 * and paints nothing until the zoom rests. Safari paints such a picture again at each step, and more slowly than it
 * paints the board: on a board of 1,366 things a step was up to 56 ms with it and up to 18 without. So Safari, and
 * every browser on an iPhone, which is Safari inside, is left to paint the board as it always does.
 */
const KEEPS_PICTURE = !SAFARI;

/**
 * What the tool that is picked would put down with a click, where it would
 * go: the thing itself at its usual size, faint, with its middle under the
 * pointer. It is there before the press, and gives way to the box a drag draws.
 */
function Footprint() {
  const tool = useStore((state) => state.tool);
  const pointer = useStore((state) => state.pointer);
  const camera = useStore((state) => state.camera);
  const drawing = useStore((state) => state.overlay.draft !== null);
  // A new note takes the color of the last one, so its footprint does too.
  const color = useStore((state) => state.items.findLast((item) => item.type === "note")?.color ?? DEFAULTS.note.color);
  const shape = useStore((state) => state.draw.shape);
  if (!pointer || drawing || !isPutTool(tool)) return null;
  const box = footprint(tool, toWorld(camera, pointer));
  const at = { left: box.x, top: box.y };
  const sized = { ...at, width: box.w, height: box.h };
  switch (tool) {
    case "note":
      return <div className="m-ui m-item m-note m-footprint" data-color={color} style={sized} />;
    case "shape": {
      const look = shapeLook({ shape }, box);
      return (
        <div className="m-ui m-item m-shape m-footprint" {...look} style={{ ...look.style, ...at }}>
          <ShapeOutline kind={shape} size={box} />
        </div>
      );
    }
    case "text":
      return (
        <div className="m-ui m-item m-text m-footprint" data-size={DEFAULTS.text.size} data-fixed="false" style={{ ...at, width: "max-content" }}>
          <div className="m-words">Text</div>
        </div>
      );
    case "image":
      return (
        <div className="m-ui m-item m-image m-footprint" data-empty="true" style={sized}>
          <ImageIcon size={20} strokeWidth={1.5} aria-hidden="true" className="m-image-mark" />
        </div>
      );
    case "section":
      return (
        <div className="m-ui m-item m-section m-footprint" data-color={DEFAULTS.section.color} style={sized}>
          <div className="m-title">Section</div>
        </div>
      );
  }
}

/** Say on each thing drawn in the world how far forward it is painted. */
function stack(world: HTMLElement | null, depth: ReadonlyMap<string, number>): void {
  for (const child of world?.children ?? []) {
    if (!(child instanceof HTMLElement) || child.dataset.item === undefined) continue;
    const z = String(depth.get(child.dataset.item) ?? "");
    if (child.style.zIndex !== z) child.style.zIndex = z;
  }
}

/** Say on each thing drawn in the world whether it is locked: a press goes through what is, to whatever is behind it. */
function mark(world: HTMLElement | null, locked: ReadonlySet<string>): void {
  for (const child of world?.children ?? []) {
    // A connector says so itself: it is drawn in a layer of its own, which has no name.
    const id = child instanceof HTMLElement && child.classList.contains("m-item") ? child.dataset.item : undefined;
    if (id !== undefined) child.toggleAttribute("data-locked", locked.has(id));
  }
}

/** Hands back the value from before for as long as the new one says the same. */
function keeper<T>(same: (before: T, next: T) => boolean): (next: T) => T {
  let kept: { value: T } | undefined;
  return (next) => {
    if (!kept || (kept.value !== next && !same(kept.value, next))) kept = { value: next };
    return kept.value;
  };
}

/** The value from the last draw for as long as the new one says the same, so what goes by it is not done again. */
function useKept<T>(next: T, same: (before: T, next: T) => boolean): T {
  const [keep] = useState(() => keeper(same));
  return keep(next);
}

function sameDepth(before: ReadonlyMap<string, number>, next: ReadonlyMap<string, number>): boolean {
  return before.size === next.size && [...next].every(([id, z]) => before.get(id) === z);
}

function sameIds(before: ReadonlySet<string>, next: ReadonlySet<string>): boolean {
  return before.size === next.size && [...next].every((id) => before.has(id));
}

/** True when two lists of things are the same elements in the page. A frame that becomes a page, or stops being one, is drawn as another element. */
function sameElements(before: readonly Item[], next: readonly Item[]): boolean {
  return before.length === next.length && next.every((item, index) => {
    const was = before[index];
    return was === item || (was?.id === item.id && was.type === item.type && (was.type === "frame" ? was.page : undefined) === (item.type === "frame" ? item.page : undefined));
  });
}

/**
 * Put `flags` on the one thing in the world that the pointer is over, and on
 * no other. They say what that thing does not show while it is pointed at.
 * On the canvas itself, each would have the browser work out the style of
 * everything on the board again whenever it came or went.
 */
function usePointedFlags(canvas: RefObject<HTMLElement | null>, world: RefObject<HTMLElement | null>, flags: Readonly<Record<string, boolean>>): void {
  const over = useRef<Element | undefined>(undefined);
  const now = useRef(flags);
  useLayoutEffect(() => {
    now.current = flags;
    for (const [name, on] of Object.entries(flags)) over.current?.toggleAttribute(name, on);
  }, [flags]);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const onOver = (event: Event) => {
      const thing = event.composedPath().find((node): node is Element => node instanceof Element && node.parentNode !== null && node.parentNode === world.current);
      if (thing === over.current) return;
      for (const name of Object.keys(now.current)) over.current?.removeAttribute(name);
      over.current = thing;
      for (const [name, on] of Object.entries(now.current)) thing?.toggleAttribute(name, on);
    };
    element.addEventListener("pointerover", onOver);
    return () => element.removeEventListener("pointerover", onOver);
  }, [canvas, world]);
}

/** The board itself: the world of items, and the selection drawn over it. */
export function Canvas({ host }: { host: HTMLElement }) {
  const ref = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const items = useStore((state) => state.items);
  const selection = useStore((state) => state.selection);
  const editing = useStore((state) => state.editing);
  const wording = useStore((state) => state.wording);
  const preview = useStore((state) => state.preview);
  const zooming = useStore((state) => KEEPS_PICTURE && state.zooming);
  const tool = useStore((state) => state.tool);
  const spaceHeld = useStore((state) => state.spaceHeld);
  const panning = useStore((state) => state.overlay.panning);
  const placing = useStore((state) => state.placing !== null);
  const details = useStore((state) => state.details !== null);
  const themes = useStore((state) => state.info?.themes) ?? NO_THEMES;
  const themeName = useStore((state) => state.theme);
  const played = useStore((state) => state.played);
  const runs = useStore((state) => state.runs);
  // A part of a component is selected or pointed at: its purple line is the only one the component shows.
  const looking = useStore((state) => state.part !== null || state.overPart !== null);
  // Over something in a group a press picks the group, so the thing under the pointer shows no line of its own.
  const overGroup = useStore((state) => state.hovered !== null && itemsById(state.items).get(state.hovered)?.type === "group");
  usePointedFlags(ref, board, useMemo(() => ({ "data-over-group": overGroup, "data-looking": looking }), [overGroup, looking]));
  // What a section or frame holds goes by sizes read from the screen, so the order things are painted in, and each item's theme, are asked for again when one changes.
  useStore((state) => state.measured);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => {
      set({ viewport: { w: canvas.clientWidth, h: canvas.clientHeight } });
      // A screen that has the window keeps it, whatever size the window becomes.
      refit();
    });
    observer.observe(canvas);
    set({ viewport: { w: canvas.clientWidth, h: canvas.clientHeight } });
    const detach = attachGestures(canvas);
    return () => {
      observer.disconnect();
      detach();
    };
  }, []);

  // What the project's components draw is watched, so the parts read from it are read again when it changes.
  useEffect(() => (board.current ? attachParts(host, board.current) : undefined), [host]);
  // Nothing is read while the board is in use, so it is read once that ends.
  useEffect(() => {
    if (tool !== "interact") redrawn();
  }, [tool]);

  // The page is told when the board is under Interact, so a linked component can show the pointer a link does.
  useEffect(() => {
    host.toggleAttribute(PLAY_ATTRIBUTE, tool === "interact");
    return () => host.removeAttribute(PLAY_ATTRIBUTE);
  }, [host, tool]);

  const chosen = useMemo(() => new Set(selection), [selection]);
  // Under Interact the components are shown with what they said while they were used, which is kept beside the board and not on it.
  const shown = useMemo(() => withPlayed(items, played), [items, played]);
  // The order things are painted in is worked out once for the board as it stands, whoever asks, and is the same list until the board or a size changes.
  const ordered = paintOrder(items, measure);
  const lifted = useStore((state) => state.lifted);
  // How far forward each thing is painted, from 1 at the back. What is being dragged is over everything until it is let go: it changes hands only then.
  // A drag changes the board at every step and the order at none, so the numbers are the same ones until one of them is another.
  const depth = useKept(
    useMemo(() => {
      const order = lifted ? [...ordered.filter((item) => !lifted.has(item.id)), ...ordered.filter((item) => lifted.has(item.id))] : ordered;
      return new Map(order.map((item, index) => [item.id, index + 1]));
    }, [ordered, lifted]),
    sameDepth,
  );
  // In the page everything stays in the order it was first drawn in, and says what it is painted over with a number.
  // An element that is moved in the page starts over: a screen under Preview loads again, a list scrolled in a component goes back to its top. So nothing is ever moved.
  const [seen] = useState(() => new Map<string, number>());
  // What is hidden is not drawn, and neither is what it holds. In a layout it is left out, so it takes no room there.
  const unseen = unseenIn(items, measure);
  const drawn = useMemo(() => (unseen.size === 0 ? shown : shown.filter((item) => !unseen.has(item.id))), [shown, unseen]);
  const locked = useKept(lockedIn(items, measure), sameIds);
  const inPage = useMemo(() => {
    for (const id of depth.keys()) if (!seen.has(id)) seen.set(id, seen.size);
    return drawn.filter((item) => depth.has(item.id)).toSorted((a, b) => (seen.get(a.id) ?? 0) - (seen.get(b.id) ?? 0));
  }, [drawn, depth, seen]);
  // The number is put on what is drawn here, and not handed to each item, so a change of order draws none of them again.
  const elements = useKept<readonly Item[]>(inPage, sameElements);
  // oxlint-disable-next-line react/exhaustive-effect-dependencies -- a component that is run again is drawn again, and needs its number again, as does what is drawn for the first time.
  useLayoutEffect(() => stack(board.current, depth), [depth, runs, elements]);
  // oxlint-disable-next-line react/exhaustive-effect-dependencies -- what is drawn again, or for the first time, is marked again.
  useLayoutEffect(() => mark(board.current, locked), [locked, runs, elements]);
  const find = useMemo(() => boxFinder(items), [items]);
  const held = useMemo(() => keptTrees(drawn), [drawn]);
  // Preview shows one screen and nothing else. The rest stays as it is drawn, unseen, so going back to editing is at once.
  const only = useMemo(() => (tool === "interact" ? previewed({ items, preview }) : undefined), [tool, items, preview]);
  const themeOf = useMemo(() => themeFinder(items, themes, boardTheme(themes, themeName), measure), [items, themes, themeName]);

  // What is drawn again, or for the first time, or is newly selected, may be drawn by the zoom: it is told before it is painted.
  // oxlint-disable-next-line react/exhaustive-effect-dependencies -- these are what say that such a thing may be new.
  useLayoutEffect(() => zoomReadersChanged(board.current), [elements, runs, selection]);
  // A sheet over the board takes the pointer for the tools that never touch an item. Interact has none: the components are what it is for.
  // While a component is being placed it takes every press, so nothing under the pointer lights up as if it would be picked.
  // Under a component's details the board is only looked at: a drag moves the view, and nothing on it takes a press.
  const capture = spaceHeld || tool === "hand" ? (panning ? "grabbing" : "grab") : placing ? "place" : details ? (panning ? "grabbing" : "look") : tool === "interact" ? (panning ? "grabbing" : undefined) : tool === "text" ? "text" : tool !== "select" ? "crosshair" : undefined;
  // The names of what is selected give way to what is being placed.
  const hushed = capture === "place";

  return (
    <div ref={ref} className="m-canvas" data-tool={tool} data-preview={tool !== "interact" ? undefined : only ? "true" : "board"}>
      <Grid />
      <div ref={board} className="m-world" data-zooming={zooming || undefined}>
        {inPage.map((item) =>
          item.type === "group" ? null : item.type === "arrow" ? (
            <ArrowView key={item.id} arrow={item} selected={chosen.has(item.id)} editing={editing === item.id} z={depth.get(item.id) ?? 0} locked={locked.has(item.id)} />
          ) : (
            <ItemView key={`${item.id} ${runs[item.id] ?? 0}`} item={item} selected={chosen.has(item.id)} hushed={hushed && chosen.has(item.id)} editing={editing === item.id} previewed={only?.has(item.id) === true} host={host} theme={themeOf(item)} held={held.get(item.id)} />
          ),
        )}
        <DraftArrow find={find} />
        <Footprint />
        {editing !== null && wording !== null && <WordEditor key={`${editing} ${wording.control} ${wording.x} ${wording.y}`} id={editing} wording={wording} host={host} canvas={ref} />}
      </div>
      <View world={board} />
      <Overlay />
      {capture && <div className="m-ui m-capture" data-cursor={capture} />}
    </div>
  );
}
