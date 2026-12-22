import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { TriangleAlert } from "lucide-react";
import type { BoxItem, ComponentItem, FrameItem, ImageItem, NoteItem, SectionItem, TextItem } from "../../shared/board.ts";
import type { InstanceHandle, InstanceStatus } from "../../shared/bridge.ts";
import { patchItems, stopEditing } from "../app/actions.ts";
import { imageUrl } from "../app/api.ts";
import { change } from "../app/board.ts";
import { getRuntime, whenRuntime } from "../app/runtime.ts";
import { reportSize, useStore } from "../app/store.ts";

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
}

/** The words of a note or a text: plain when shown, a text box of the same size when typed into. */
function Words({ id, text, editing, placeholder }: WordsProps) {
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
        onChange={(event) => patchItems([id], (item) => (item.type === "note" || item.type === "text" ? { ...item, text: event.target.value } : item), `text:${id}`)}
        onBlur={stopEditing}
        onKeyDown={(event) => {
          if (event.key === "Escape") event.currentTarget.blur();
          event.stopPropagation();
        }}
      />
    </div>
  );
}

function NoteView({ item, selected, editing }: ViewProps<NoteItem>) {
  const ref = useMeasured(item.id);
  return (
    <div ref={ref} className="m-ui m-item m-note" data-item={item.id} data-color={item.color} data-selected={selected} style={place(item, { width: item.w, minHeight: item.h })}>
      <Words id={item.id} text={item.text} editing={editing} placeholder="Note" />
    </div>
  );
}

function TextView({ item, selected, editing }: ViewProps<TextItem>) {
  const ref = useMeasured(item.id);
  return (
    <div ref={ref} className="m-ui m-item m-text" data-item={item.id} data-size={item.size} data-fixed={item.w !== undefined} data-selected={selected} style={place(item, { width: item.w ?? "max-content" })}>
      <Words id={item.id} text={item.text} editing={editing} placeholder="Text" />
    </div>
  );
}

function ImageView({ item, selected }: ViewProps<ImageItem>) {
  const ref = useMeasured(item.id);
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
function TitleEditor({ id, title }: { id: string; title: string }) {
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
    <div className="m-title">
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

/** A section's or frame's name: a label to grab it by, and a text box while it is being renamed. */
function Title({ id, title, editing }: { id: string; title: string; editing: boolean }) {
  if (editing) return <TitleEditor id={id} title={title} />;
  return (
    <div className="m-title" data-part="label">
      {title}
    </div>
  );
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

function FrameView({ item, selected, editing }: ViewProps<FrameItem>) {
  return (
    <div className="m-ui m-item m-frame" data-item={item.id} data-selected={selected} style={place(item, { width: item.w, height: item.h })}>
      <Edges />
      <Title id={item.id} title={item.title} editing={editing} />
    </div>
  );
}

/**
 * How the project's side of a component is laid out: centered in the box, and a world of its own for `position: fixed`.
 * Its words cannot be selected, as nothing else on the board can. A text box in it still can be typed in.
 */
const INSTANCE_STYLE = "display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:100%;height:100%;min-width:0;position:relative;transform:translate(0);-webkit-user-select:none;user-select:none";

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
function ComponentView({ item, selected, editing, host }: ViewProps<ComponentItem> & { host: HTMLElement }) {
  const ref = useMeasured(item.id);
  const [status, setStatus] = useState<InstanceStatus>({ kind: "ok" });
  const handle = useRef<InstanceHandle>(undefined);
  const instance = useRef<HTMLDivElement>(undefined);
  const inUse = useStore((state) => state.tool === "interact") || editing;
  const inUseNow = useRef(inUse);
  useLayoutEffect(() => {
    inUseNow.current = inUse;
  }, [inUse]);
  const name = useStore((state) => state.runtime.definitions.find((definition) => definition.id === item.component)?.name);
  const runtimeError = useStore((state) => (state.runtime.status === "error" ? state.runtime.message : undefined));
  const slot = `matter-${item.id}`;
  const props = useMemo(() => ({ component: item.component, ...(item.state === undefined ? {} : { state: item.state }), ...(item.values ? { values: item.values } : {}) }), [item.component, item.state, item.values]);
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  }, [props]);

  useEffect(() => {
    const element = document.createElement("div");
    element.slot = slot;
    element.style.cssText = INSTANCE_STYLE;
    element.inert = !inUseNow.current;
    instance.current = element;
    host.append(element);
    const id = item.id;
    const stopWaiting = whenRuntime(() => {
      handle.current = getRuntime()?.mount(element, latest.current, {
        onChange: (patch) => patchItems([id], (other) => (other.type === "component" ? { ...other, values: { ...other.values, ...patch } } : other), `values:${id}`),
        onStatus: setStatus,
      });
    });
    return () => {
      stopWaiting();
      handle.current?.unmount();
      handle.current = undefined;
      instance.current = undefined;
      element.remove();
    };
  }, [host, item.id, slot]);

  useEffect(() => {
    const element = instance.current;
    if (!element) return;
    // Whatever in it had the keyboard gives it back, so the board's own shortcuts work again.
    if (!inUse && document.activeElement instanceof HTMLElement && element.contains(document.activeElement)) document.activeElement.blur();
    element.inert = !inUse;
  }, [inUse]);

  useEffect(() => {
    handle.current?.update(props);
  }, [props]);

  const problem = status.kind === "ok" ? (name === undefined ? runtimeError : undefined) : status.message;
  return (
    <div ref={ref} className="m-item m-component" data-item={item.id} data-selected={selected} data-open={editing} style={place(item, { width: item.w ?? "max-content", height: item.h })}>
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
  editing: boolean;
  host: HTMLElement;
}

/** One item on the canvas. It draws again only when the item itself changes. */
export const ItemView = memo(function ItemView({ item, selected, editing, host }: ItemViewProps) {
  switch (item.type) {
    case "note":
      return <NoteView item={item} selected={selected} editing={editing} />;
    case "text":
      return <TextView item={item} selected={selected} editing={editing} />;
    case "image":
      return <ImageView item={item} selected={selected} editing={editing} />;
    case "section":
      return <SectionView item={item} selected={selected} editing={editing} />;
    case "frame":
      return <FrameView item={item} selected={selected} editing={editing} />;
    case "component":
      return <ComponentView item={item} selected={selected} editing={editing} host={host} />;
  }
});
