/**
 * The edges between the things in a container, to be dragged. An edge sizes
 * one of its two neighbors, and writes only that component's own size
 * control (`app/size.ts` says which, `shared/size.ts` has the rules). They
 * are drawn over the canvas in window pixels, so a grip is the same at any
 * zoom.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties } from "react";
import type { ComponentItem, Item } from "../../shared/board.ts";
import { rectToScreen, type Camera, type Point, type Rect, type Size } from "../../shared/geometry.ts";
import { canHug, namedSizes, nearestStop, sameSize, sizePatch, sizeWords, stepped, stopsOf, stopValue, type SizeNow, type Stop } from "../../shared/size.ts";
import { beginGesture, change, endGesture } from "../app/board.ts";
import { withValues } from "../app/layout.ts";
import { edgesOf, setSize, setSizeDrag, sizesOf, useSizeDrag, type Edge, type SideSize } from "../app/size.ts";
import { get, measure, set, useStore } from "../app/store.ts";
import { Tooltip } from "../ui/basics.tsx";
import { probeSizes, type Probe } from "./size-probe.ts";

/** How far across a handle is on the window where the gap is narrower than that. */
const ACROSS = 12;
/** A gap narrower than this on the window has no room for a grip at rest. */
const GRIP_ROOM = 6;
/** Neighbors shorter than this on the window have no handle: a grip would cover them. */
const SHORTEST = 40;
/** How far the pointer goes before a press is a drag. */
const THRESHOLD = 3;

type Moved = NonNullable<Edge["target"]>;

const NO_EDGES: readonly Edge[] = [];

/** Where an edge is on the window: as long as its two neighbors, cut to what can be seen, and as far across as the gap. Nothing, when too little of it can be seen. */
function placeOf(edge: Edge, camera: Camera, viewport: Size, always: boolean): { box: Rect; gap: number } | undefined {
  const rect = rectToScreen(camera, edge.gap);
  const x = edge.axis === "x";
  const gap = x ? rect.w : rect.h;
  const across = Math.max(gap, ACROSS);
  const middle = x ? rect.x + rect.w / 2 : rect.y + rect.h / 2;
  const from = Math.max(x ? rect.y : rect.x, 0);
  const to = Math.min(x ? rect.y + rect.h : rect.x + rect.w, x ? viewport.h : viewport.w);
  const seen = middle + across / 2 > 0 && middle - across / 2 < (x ? viewport.w : viewport.h);
  if (!always && (!seen || to - from < SHORTEST)) return undefined;
  const length = Math.max(0, to - from);
  return { box: x ? { x: middle - across / 2, y: from, w: across, h: length } : { x: from, y: middle - across / 2, w: length, h: across }, gap };
}

function boxStyle(rect: Rect): CSSProperties {
  return { left: rect.x, top: rect.y, width: rect.w, height: rect.h };
}

const SIDE_WORDS = { width: "Width", height: "Height" } as const;

interface Press {
  pointer: number;
  edge: Edge;
  moved: Moved;
  /** How the side could be set when it was pressed. */
  sizing: SideSize;
  /** Where the pointer went down, and where it is now, in the window. */
  start: Point;
  last: Point;
  /** The board as it was, to put back. */
  origin: Item[];
  /** How large the thing was, and where its two ends were along the way it is dragged, on the board. */
  size: number;
  near: number;
  far: number;
  /** The sizes it can stop at, once they have been measured. Only for named sizes. */
  stops?: Stop[];
  probe?: Probe;
  dragging: boolean;
  /** Escape put the size back. The pointer is still down, and no longer does anything. */
  over: boolean;
}

/**
 * Listen for a drag on one edge. The canvas listens on itself, and by the
 * time React hears a press the canvas has acted on it, so these are on the
 * handle's own element and stop there: a press on a handle is never a press
 * on the board, and never changes what is selected.
 */
function watch(element: HTMLElement, edgeNow: () => Edge): () => void {
  let press: Press | undefined;

  const pointerOf = (at: Point): Point => {
    const corner = element.closest(".m-overlay")?.getBoundingClientRect();
    return { x: at.x - (corner?.left ?? 0), y: at.y - (corner?.top ?? 0) };
  };

  /** Set the size the pointer asks for, and say what is drawn for it. */
  const apply = () => {
    const now = press;
    if (!now?.dragging || now.over) return;
    const state = get();
    const x = now.edge.axis === "x";
    const travel = (x ? now.last.x - now.start.x : now.last.y - now.start.y) / state.camera.z;
    // A thing after the edge has its far side held, so it grows as the pointer goes back toward the one that gives way.
    const raw = now.size + (now.moved.before ? travel : -travel);
    const item = state.items.find((other) => other.id === now.moved.id);
    const live = sizesOf(item)[now.edge.side];
    const spec = now.sizing.size?.spec;
    let next: SizeNow | undefined;
    let stop: Stop | undefined;
    if (spec?.type === "number") {
      const hug = now.sizing.size?.hug;
      next = { kind: "fixed", value: stepped(spec, raw, typeof hug === "number" ? hug : undefined) };
    } else if (now.stops) {
      stop = nearestStop(now.stops, raw);
      if (stop) next = { kind: "named", value: stopValue(stop, live?.now.kind === "named" ? live.now.value : undefined) };
    }
    if (next && live && item?.type === "component" && !sameSize(live.now, next)) {
      const patch = sizePatch(live, next);
      if (patch) change((list) => list.map((other) => (other.id === item.id && other.type === "component" ? withValues(other, patch) : other)));
    }
    const label = next?.kind === "fixed" ? String(next.value) : next?.kind === "named" ? sizeWords(next.value) : undefined;
    // Every other size it can stop at, as where the edge would be: from the end of the thing that stays where it is.
    const stops = (now.stops ?? []).filter((other) => other !== stop).map((other) => (now.moved.before ? now.near + other.size : now.far - other.size));
    setSizeDrag({ edge: now.edge, target: now.moved.id, pointer: pointerOf(now.last), label, stops });
  };

  /** The drag is over: its changes are one step to undo, and nothing more is drawn for it. */
  const settle = () => {
    endGesture();
    // In this order, so the handle is never left out between the two and keeps the pointer until it is let go.
    set({ dragging: false });
    setSizeDrag(null);
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !press || press.over) return;
    // Escape is this drag's, and not the board's: nothing is deselected by it.
    event.stopPropagation();
    event.preventDefault();
    const now = press;
    now.over = true;
    now.probe?.stop();
    if (!now.dragging) return;
    change(now.origin);
    settle();
  };

  const end = (event?: PointerEvent) => {
    const now = press;
    if (!now) return;
    press = undefined;
    window.removeEventListener("keydown", onKey, true);
    now.probe?.stop();
    if (event && element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
    if (now.dragging && !now.over) settle();
  };

  const onDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    if (press) return;
    const edge = edgeNow();
    const moved = edge.target;
    const state = get();
    const item = state.items.find((other) => other.id === moved?.id);
    const box = moved ? measure(moved.id) : undefined;
    if (!moved || item?.type !== "component" || box?.x === undefined || box.y === undefined) return;
    // A number being typed in a panel is set before the edge moves, as it is by a press on the board.
    const root = element.getRootNode();
    for (const active of [root instanceof ShadowRoot ? root.activeElement : null, document.activeElement]) {
      if (active instanceof HTMLElement && active !== document.body) active.blur();
    }
    const x = edge.axis === "x";
    const at = { x: event.clientX, y: event.clientY };
    const now: Press = { pointer: event.pointerId, edge, moved, sizing: moved.size, start: at, last: at, origin: state.items, size: x ? box.w : box.h, near: x ? box.x : box.y, far: x ? box.x + box.w : box.y + box.h, dragging: false, over: false };
    press = now;
    element.setPointerCapture(event.pointerId);
    window.addEventListener("keydown", onKey, true);
    if (moved.size.size?.spec.type !== "select" || !(root instanceof ShadowRoot)) return;
    // What each named size comes to is only known by drawing it. The size it has now is the one already drawn.
    const current = moved.size.now.kind === "named" ? moved.size.now.value : undefined;
    const probe = probeSizes(root, item as ComponentItem, moved.size, namedSizes(moved.size).filter((value) => value !== current));
    now.probe = probe;
    void probe.sizes.then((sizes) => {
      if (press !== now || now.over) return;
      now.stops = stopsOf([...(current === undefined ? [] : [{ value: current, size: now.size }]), ...sizes]);
      apply();
    });
  };

  const onMove = (event: PointerEvent) => {
    const now = press;
    if (!now || event.pointerId !== now.pointer) return;
    event.stopPropagation();
    if (now.over) return;
    now.last = { x: event.clientX, y: event.clientY };
    const starting = !now.dragging;
    if (starting) {
      if (Math.hypot(now.last.x - now.start.x, now.last.y - now.start.y) < THRESHOLD) return;
      now.dragging = true;
      beginGesture();
    }
    apply();
    // Everything else over the canvas gives way, as it does to any drag. After the drag is told, so the handle is never left out between the two.
    if (starting) set({ dragging: true });
  };

  const onUp = (event: PointerEvent) => {
    if (!press || event.pointerId !== press.pointer) return;
    event.stopPropagation();
    end(event);
  };

  /** A double click sets what the edge sizes back to only what it needs, when it can be told that. */
  const onDouble = (event: MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
    const moved = edgeNow().target;
    if (moved && canHug(moved.size)) setSize(moved.id, edgeNow().side, { kind: "hug" });
  };

  const stay = (event: Event) => event.stopPropagation();

  element.addEventListener("pointerdown", onDown);
  element.addEventListener("pointermove", onMove);
  element.addEventListener("pointerup", onUp);
  element.addEventListener("pointercancel", onUp);
  element.addEventListener("lostpointercapture", onUp);
  element.addEventListener("click", stay);
  element.addEventListener("dblclick", onDouble);
  return () => {
    end();
    element.removeEventListener("pointerdown", onDown);
    element.removeEventListener("pointermove", onMove);
    element.removeEventListener("pointerup", onUp);
    element.removeEventListener("pointercancel", onUp);
    element.removeEventListener("lostpointercapture", onUp);
    element.removeEventListener("click", stay);
    element.removeEventListener("dblclick", onDouble);
  };
}

/** One edge that can be dragged. */
function Sizer({ edge, moved, box, shown, dragged }: { edge: Edge; moved: Moved; box: Rect; shown: boolean; dragged: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const now = useRef(edge);
  useLayoutEffect(() => {
    now.current = edge;
  });
  useEffect(() => (ref.current ? watch(ref.current, () => now.current) : undefined), []);
  return (
    <span
      ref={ref}
      className="m-sizer"
      data-axis={edge.axis}
      data-shown={shown}
      data-dragged={dragged || undefined}
      role="separator"
      aria-orientation={edge.axis === "x" ? "vertical" : "horizontal"}
      aria-label={`${SIDE_WORDS[edge.side]} of ${moved.name}`}
      style={boxStyle(box)}
    />
  );
}

/** The handles on the edges between the things in a container, and while one is dragged, what the drag shows. */
export function Sizers() {
  const items = useStore((state) => state.items);
  const selection = useStore((state) => state.selection);
  const camera = useStore((state) => state.camera);
  const viewport = useStore((state) => state.viewport);
  const info = useStore((state) => state.info);
  const runtime = useStore((state) => state.runtime);
  // Only with the Select tool, and never while something else has the pointer or the board is being used or looked at.
  const quiet = useStore(
    (state) => state.tool !== "select" || state.part !== null || state.placing !== null || state.editing !== null || state.details !== null || state.spaceHeld || state.dragging || state.offer !== null || state.overlay.marquee !== null || state.overlay.draft !== null || state.overlay.arrow !== null || state.overlay.taking || state.overlay.panning,
  );
  const measured = useStore((state) => state.measured);
  const drag = useSizeDrag();
  const hidden = quiet && !drag;
  // Not worked out again for every step of a pan or a zoom, which move nothing on the board. And not at all while no handle is shown:
  // a drag changes the board at every step, and going through all of it each time would be for nothing.
  const edges = useMemo(() => (hidden ? NO_EDGES : edgesOf({ items, selection, info, runtime, measured })), [hidden, items, selection, info, runtime, measured]);

  if (hidden) return null;
  // While one is dragged it is the only one, and it stays even if the board would no longer have it.
  const shown = drag ? [edges.find((edge) => edge.key === drag.edge.key) ?? drag.edge] : edges;
  const sized = drag ? measure(drag.target) : undefined;
  const dragged = drag ? placeOf(shown[0] as Edge, camera, viewport, true) : undefined;

  return (
    <>
      {drag && sized?.x !== undefined && sized.y !== undefined && <span className="m-outline" style={boxStyle(rectToScreen(camera, { x: sized.x, y: sized.y, w: sized.w, h: sized.h }))} />}
      {drag &&
        dragged &&
        drag.stops.map((stop) => {
          const x = drag.edge.axis === "x";
          const at = stop * camera.z + (x ? camera.x : camera.y);
          return <span key={stop} className="m-size-stop" data-axis={drag.edge.axis} style={x ? { left: at, top: dragged.box.y, height: dragged.box.h } : { top: at, left: dragged.box.x, width: dragged.box.w }} />;
        })}
      {shown.map((edge) => {
        const held = drag !== null;
        const place = placeOf(edge, camera, viewport, held);
        if (!place) return null;
        if (edge.target) return <Sizer key={edge.key} edge={edge} moved={edge.target} box={place.box} shown={edge.rest && place.gap >= GRIP_ROOM} dragged={held} />;
        // Neither neighbor can be sized. The line says so and the words say why, and a press goes through to what is under it, as before.
        return (
          <Tooltip key={edge.key} label={edge.why ?? ""} side={edge.axis === "x" ? "right" : "bottom"}>
            <span className="m-sizer" data-axis={edge.axis} data-fixed="true" data-item={edge.root} data-part="live" style={boxStyle(place.box)} />
          </Tooltip>
        );
      })}
      {drag?.label !== undefined && (
        <span className="m-size" data-at="pointer" style={{ left: drag.pointer.x, top: drag.pointer.y }}>
          {drag.label}
        </span>
      )}
    </>
  );
}
