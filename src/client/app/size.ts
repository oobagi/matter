/**
 * Sizes set by hand, on the board: what each side of a held component can
 * be told, the edges between the things in a container and which of the two
 * each one sizes, and the drag that is under way. `shared/size.ts` has the
 * rules; this is the part that reads the board and the screen, and writes.
 */
import { useSyncExternalStore } from "react";
import { parentOf, type ComponentItem, type Item } from "../../shared/board.ts";
import { controlValues } from "../../shared/definitions.ts";
import type { Point, Rect } from "../../shared/geometry.ts";
import { sizeControl, type Layout, type SizedSide } from "../../shared/layout.ts";
import { bodyOf, clickPick, floorOf, pathOf, pathsOf } from "../../shared/pick.ts";
import type { OwnSize } from "../../shared/own-size.ts";
import { canDrag, edgeRule, SIZED_SIDES, sizeNow, sizePatch, stepped, type SizeNow, type Sizing } from "../../shared/size.ts";
import { childrenOf, rootOf, type HeldItem } from "../../shared/tree.ts";
import { patchItems } from "./actions.ts";
import { hasPlace } from "./items.ts";
import { containerValues, currentLayout, definitionOf, fillToggles, isContainer, layoutFor, withValues } from "./layout.ts";
import { takesComponents } from "./nesting.ts";
import { fillsNow, get, measure, sitsInRow, type State } from "./store.ts";

/** What one side of something held can be told about its size, and what it is told now. */
export interface SideSize extends Sizing {
  now: SizeNow;
}

/** True when what holds this runs across. A container says so itself. Anything else is read from where the browser put the thing. */
function runsAcross(item: ComponentItem, holder: Item | undefined, layout: Layout): boolean {
  const way = isContainer(holder, layout) ? containerValues(holder, layout).direction : undefined;
  return way === undefined ? sitsInRow(item.id) : way === "row";
}

/**
 * What a held component can be told about its width and its height. Along
 * the way its holder runs, that is its toggles for taking the room, and its
 * size control if it has one. Across that way, only a size control. A side
 * with neither is left out. Nothing, for what is loose on the board, or
 * held in one of its states, or in a project that names no layout component.
 */
export function sizesOf(item: Item | undefined, layout: Layout | undefined = currentLayout()): Partial<Record<SizedSide, SideSize>> {
  if (!layout || item?.type !== "component" || item.state !== undefined || item.parent === undefined) return {};
  const definition = definitionOf(item.component);
  if (!definition) return {};
  const holder = get().items.find((other) => other.id === item.parent);
  const along: SizedSide = runsAcross(item, holder, layout) ? "width" : "height";
  const toggles = fillToggles(item, layout);
  const values = controlValues(definition.controls, item.values);
  const sides: Partial<Record<SizedSide, SideSize>> = {};
  for (const side of SIZED_SIDES) {
    const found = sizeControl(layout, definition, side);
    const spec = found ? definition.controls[found.control] : undefined;
    const size = found && (spec?.type === "select" || spec?.type === "number") ? { ...found, spec } : undefined;
    const own = side === along ? toggles : undefined;
    if (!size && !own) continue;
    const sizing: Sizing = { side, ...(size ? { size } : {}), toggles: own?.all ?? [], ...(own ? { turnsOn: own.turnsOn } : {}) };
    sides[side] = { ...sizing, now: sizeNow(sizing, values) };
  }
  return sides;
}

/** Tell one side of a held component something else about its size. One undo step, and with `merge`, one with the changes of the same key that come close after it. */
export function setSize(id: string, side: SizedSide, next: SizeNow, merge?: string): void {
  const sizing = sizesOf(get().items.find((item) => item.id === id))[side];
  const patch = sizing && sizePatch(sizing, next);
  if (!patch) return;
  patchItems([id], (item) => (item.type === "component" ? withValues(item, patch) : item), merge);
}

/** One side of something held, as the Size rows show it and set it. */
export interface HeldSide {
  side: SizedSide;
  now: SizeNow;
  /** What its own component can be told about this side, when it has a control for it. */
  sizing?: SideSize;
}

const OWN_KEY = { width: "w", height: "h" } as const;

/**
 * How wide and how tall something held is, for every component alike. A size
 * Matter set on it itself comes first, then what its own controls say. With
 * neither it is what it was drawn as: filling when it takes all the room
 * there is, and hugging when it does not. Nothing, for what is loose.
 */
export function heldSides(item: Item | undefined, layout: Layout | undefined = currentLayout()): Record<SizedSide, HeldSide> | undefined {
  if (item?.type !== "component" || item.parent === undefined) return undefined;
  const controls = sizesOf(item, layout);
  const fills = fillsNow(item.id);
  const side = (name: SizedSide): HeldSide => {
    const sizing = controls[name];
    const own = item.sized?.[OWN_KEY[name]];
    const drawn: SizeNow = { kind: fills?.[OWN_KEY[name]] ? "fill" : "hug" };
    // Its controls saying it hugs is not the last word: what holds it may stretch it all the same.
    const now: SizeNow = typeof own === "number" ? { kind: "fixed", value: own } : own !== undefined ? { kind: own } : sizing && sizing.now.kind !== "hug" ? sizing.now : drawn;
    return { side: name, now, ...(sizing ? { sizing } : {}) };
  };
  return { width: side("width"), height: side("height") };
}

/**
 * Tell one side of something held how large to be. What its own controls can
 * say, they say, so the code of the page stays the project's own. Anything
 * else is a size of Matter's own on the thing, and then its controls are put
 * back to hugging, so two things never say two sizes.
 */
export function setHeldSize(id: string, side: SizedSide, next: SizeNow, merge?: string): void {
  const item = get().items.find((other) => other.id === id);
  if (item?.type !== "component" || item.parent === undefined) return;
  const sizing = sizesOf(item)[side];
  const along = (sitsInRow(id) ? "width" : "height") === side;
  // Hugging across the way things run is never the component's to say: what holds it decides whether it is stretched.
  const spec = sizing?.size?.spec;
  const hug = sizing?.size?.hug;
  // A number of its own control's is on that control's steps.
  const told: SizeNow = next.kind === "fixed" && spec?.type === "number" ? { kind: "fixed", value: stepped(spec, next.value, typeof hug === "number" ? hug : undefined) } : next;
  const said = sizing && (told.kind !== "hug" || along) ? sizePatch(sizing, told) : undefined;
  if (!said && next.kind === "named") return;
  const own: OwnSize | undefined = said || next.kind === "named" ? undefined : next.kind === "fixed" ? next.value : next.kind;
  const quiet = said ?? (sizing ? sizePatch(sizing, { kind: "hug" }) : undefined);
  const key = OWN_KEY[side];
  patchItems(
    [id],
    (other) => {
      if (other.type !== "component") return other;
      const { sized, ...rest } = quiet ? withValues(other, quiet) : other;
      const kept = { ...sized, [key]: own };
      if (own === undefined) delete kept[key];
      return Object.keys(kept).length > 0 ? { ...rest, sized: kept } : rest;
    },
    merge,
  );
}

/** What a thing is called where there is room for a word or two: the name it was given, Row or Column for a container, or its component's name. */
function nameOf(item: ComponentItem, layout: Layout): string {
  if (item.name !== undefined && item.name.trim() !== "") return item.name;
  const { component } = item;
  if (isContainer(item, layout)) return containerValues(item, layout).direction === "row" ? "Row" : "Column";
  return definitionOf(component)?.name ?? "Component";
}

/** The edge between two things that sit one after the other in a container. */
export interface Edge {
  /** The two things it lies between, which tell it from every other edge. */
  key: string;
  /** The thing on the board itself that all of this is in. A press an edge does not take is a press on that. */
  root: string;
  /** The way it is dragged: across for an edge between things side by side, and up or down for one between things over each other. */
  axis: "x" | "y";
  /** The side of its neighbor that it sets. */
  side: SizedSide;
  /** The room between the two on the board, as long as the two side by side. */
  gap: Rect;
  /** The neighbor a drag sizes. Left out when neither can be sized. */
  target?: { id: string; before: boolean; size: SideSize; name: string };
  /** Why it cannot be dragged, when it cannot. */
  why?: string;
  /** True when its grip shows with no pointer on it. */
  rest: boolean;
}

/** True for a container that is selected: itself, or as the body of a screen that is. */
function isChosen(items: readonly Item[], container: ComponentItem, selection: ReadonlySet<string>): boolean {
  if (selection.has(container.id)) return true;
  const holder = parentOf(container);
  return holder !== undefined && selection.has(holder) && bodyOf(items, holder, takesComponents) === container.id;
}

/**
 * Every edge on the board that shows, or would under the pointer. Inside a
 * selected container, and on the two sides of a selected thing, an edge that
 * can move shows its grip at rest. Anywhere else an edge that can move is
 * there only at the level a click would pick now, and shows only under the
 * pointer. One that cannot move is told only inside a selected container.
 * `measured` is asked for because the answer is read from where things were
 * last seen, which is new whenever that number is.
 */
export function edgesOf(state: Pick<State, "items" | "selection" | "info" | "runtime" | "measured">): Edge[] {
  const layout = layoutFor(state);
  if (!layout) return [];
  const { items } = state;
  const selection = new Set(state.selection);
  const chosenPaths = pathsOf(items, state.selection);
  const edges: Edge[] = [];
  for (const container of items) {
    if (!isContainer(container, layout)) continue;
    const held = childrenOf(items, container.id).filter((child) => hasPlace(child, measure));
    if (held.length < 2) continue;
    const across = runsAcross(held[0] as HeldItem, container, layout);
    const side: SizedSide = across ? "width" : "height";
    const within = isChosen(items, container, selection);
    const path = pathOf(items, (held[0] as HeldItem).id);
    // Everything in one container is at one level, so the first of them says whether a click would pick any of them.
    const picked = clickPick(path, floorOf(items, path, takesComponents), chosenPaths) === (held[0] as HeldItem).id;
    const sizes = new Map(held.map((child) => [child.id, sizesOf(child, layout)[side]]));
    for (let index = 0; index + 1 < held.length; index += 1) {
      const before = held[index] as HeldItem;
      const after = held[index + 1] as HeldItem;
      const a = measure(before.id);
      const b = measure(after.id);
      if (a?.x === undefined || a.y === undefined || b?.x === undefined || b.y === undefined) continue;
      // Things that wrapped onto another line, or lie over each other, have no edge between them.
      const from = across ? a.x + a.w : a.y + a.h;
      const to = across ? b.x : b.y;
      if (to < from - 0.5) continue;
      const start = across ? Math.min(a.y, b.y) : Math.min(a.x, b.x);
      const end = across ? Math.max(a.y + a.h, b.y + b.h) : Math.max(a.x + a.w, b.x + b.w);
      const gap = across ? { x: from, y: start, w: Math.max(0, to - from), h: end - start } : { x: start, y: from, w: end - start, h: Math.max(0, to - from) };
      const one = sizes.get(before.id);
      const other = sizes.get(after.id);
      const rule = edgeRule({ name: nameOf(before, layout), sizes: canDrag(one), fills: one?.now.kind === "fill" }, { name: nameOf(after, layout), sizes: canDrag(other), fills: other?.now.kind === "fill" }, side);
      const sized = rule.sizes === "before" ? before : rule.sizes === "after" ? after : undefined;
      const size = sized ? sizes.get(sized.id) : undefined;
      const rest = within || selection.has(before.id) || selection.has(after.id);
      if (sized && size ? !rest && !picked : !within) continue;
      edges.push({
        key: `${before.id} ${after.id}`,
        root: rootOf(items, container.id),
        axis: across ? "x" : "y",
        side,
        gap,
        ...(sized && size ? { target: { id: sized.id, before: sized === before, size, name: nameOf(sized, layout) } } : {}),
        ...(rule.sizes === undefined ? { why: rule.why } : {}),
        rest,
      });
    }
  }
  return edges;
}

/** An edge being dragged, as what is drawn for it. */
export interface SizeDrag {
  /** The edge, as it was when it was pressed. It is drawn from this if the board stops having it while it is dragged. */
  edge: Edge;
  /** The thing being sized, which has the outline. */
  target: string;
  /** Where the pointer is, from the corner of the canvas. */
  pointer: Point;
  /** The size it is set to now, as a word or a number. Nothing until the drag has set one. */
  label: string | undefined;
  /** Where the edge would be at each other size it can stop at, on the board, along the way it is dragged. */
  stops: readonly number[];
}

let drag: SizeDrag | null = null;
const watching = new Set<() => void>();

export function sizeDrag(): SizeDrag | null {
  return drag;
}

export function setSizeDrag(next: SizeDrag | null): void {
  if (next === drag) return;
  drag = next;
  for (const watcher of watching) watcher();
}

function watch(watcher: () => void): () => void {
  watching.add(watcher);
  return () => watching.delete(watcher);
}

/** The edge being dragged, or null. It is kept beside the store: nothing but the canvas draws by it. */
export function useSizeDrag(): SizeDrag | null {
  return useSyncExternalStore(watch, sizeDrag);
}
