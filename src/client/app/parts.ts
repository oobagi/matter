/**
 * Looking inside a component on the board: its parts, as the project's
 * React drew them, and which of them is selected or pointed at. A part is
 * read and never changed, so nothing here writes the board. The rules are
 * in `shared/parts.ts`; this is the side that reads the screen and the store.
 */
import type { Part } from "../../shared/bridge.ts";
import { itemsById, type Item } from "../../shared/board.ts";
import { definitionsById } from "../../shared/definitions.ts";
import type { Point, Rect } from "../../shared/geometry.ts";
import { partAt, partBeside, partIn, partsAt, pathOf, pickPart, sameTrail, settle, trailTo, type PartPath, type PartStep } from "../../shared/parts.ts";
import { rootOf } from "../../shared/tree.ts";
import { placeOf } from "../canvas/words.ts";
import { openDetails } from "./details.ts";
import { currentLayout } from "./layout.ts";
import { getRuntime } from "./runtime.ts";
import { get, noteFellBack, set, toast, type State } from "./store.ts";

let host: HTMLElement | null = null;
let world: HTMLElement | null = null;
/** Goes up with every change to what the project drew. The store's `drawn` follows it a frame later, for what is on screen. */
let version = 0;
/** How long after a change to what one thing drew the parts of everything else are read again. */
const ALL_AGAIN_MS = 250;

/**
 * Watch what the project's components draw. `page` is Matter's element in
 * the page, which they are drawn in, and `board` the element everything on
 * the board is in, whose corner and zoom say where a thing in the window is
 * on the board. Returns a way to stop.
 */
export function attachParts(page: HTMLElement, board: HTMLElement): () => void {
  host = page;
  world = board;
  let waiting = 0;
  let settling: ReturnType<typeof setTimeout> | undefined;
  /** The things on the board that were drawn again since the last frame. */
  const again = new Set<string>();
  const changes = new MutationObserver((records) => {
    version += 1;
    for (const root of rootsOf(records, page)) {
      drawnAgain(root);
      again.add(root);
    }
    waiting ||= requestAnimationFrame(() => {
      waiting = 0;
      // They are read once more now that the frame has them as they are.
      for (const root of again) drawnAgain(root);
      again.clear();
      lookAgain();
      // Which component a part is one of is learned as the project draws, and what is learned from one thing tells of the parts of others. So a little after a change everything is read again, once for all that changed meanwhile.
      settling ??= setTimeout(() => {
        settling = undefined;
        redrawn();
      }, ALL_AGAIN_MS);
    });
  });
  changes.observe(page, { childList: true, subtree: true, characterData: true });
  return () => {
    changes.disconnect();
    cancelAnimationFrame(waiting);
    clearTimeout(settling);
    if (host === page) host = null;
    if (world === board) world = null;
  };
}

const PLACE = "matter-";

/** The things on the board that these changes to the page are in. Each is drawn in an element of its own, straight in `page`. What is in none of them was taken away, and that is a change of its own. */
function rootsOf(records: readonly MutationRecord[], page: HTMLElement): Set<string> {
  const roots = new Set<string>();
  const add = (node: Node | null) => {
    if (node instanceof Element && node.slot.startsWith(PLACE)) roots.add(node.slot.slice(PLACE.length));
  };
  for (const { target, addedNodes, removedNodes } of records) {
    if (target === page) {
      for (const node of [...addedNodes, ...removedNodes]) add(node);
      continue;
    }
    let node: Node | null = target;
    while (node && node.parentNode !== page) node = node.parentNode;
    add(node);
  }
  return roots;
}

/** Any of what the project drew may have changed, and what is read from it is all read again. */
export function redrawn(): void {
  shapes.clear();
  lookAgain();
}

/** What the project drew has changed: what is read from it is read again, and a part that is no longer there gives way to the nearest thing around it that is. */
function lookAgain(): void {
  version += 1;
  const state = get();
  // Under Interact nothing is looked into, and a screen in use may draw every frame.
  if (state.tool === "interact") return;
  const patch: Partial<State> = { drawn: state.drawn + 1 };
  const item = state.selection[0];
  let fell = false;
  if (state.part !== null && item !== undefined) {
    const parts = shapeOf(item);
    const now = settle(parts, state.part);
    if (!sameTrail(now, state.part)) {
      patch.part = now.length > 0 ? now : null;
      // Only a part that is gone is a fall: one that has only moved in its list is the same one.
      fell = now.length < state.part.length;
    }
  }
  if (state.overPart !== null && !partAt(shapeOf(state.overPart.item), state.overPart.path)) patch.overPart = null;
  set(patch);
  if (fell) noteFellBack();
}

/** Where a box in the window is on the board. Read from the board's own element, so it is right even before the store's view has been drawn. */
function toBoard(box: Rect): Rect | undefined {
  if (!world) return undefined;
  const corner = world.getBoundingClientRect();
  const zoom = new DOMMatrixReadOnly(getComputedStyle(world).transform).a || 1;
  return { x: (box.x - corner.left) / zoom, y: (box.y - corner.top) / zoom, w: box.w / zoom, h: box.h / zoom };
}

function onBoard(parts: readonly Part[]): Part[] {
  return parts.map((part) => {
    const { box, ...rest } = part;
    const placed = box && toBoard(box);
    return { ...rest, ...(placed ? { box: placed } : {}), parts: onBoard(part.parts) };
  });
}

function readParts(id: string, bare: boolean): Part[] {
  const { items } = get();
  const runtime = getRuntime();
  const item = itemsById(items).get(id);
  // A server that was started before Matter was last built still hands out the runtime it started with, which may not read parts.
  if (!runtime || typeof runtime.parts !== "function" || !host || item?.type !== "component") return [];
  const root = rootOf(items, id);
  const place = placeOf(host, root);
  if (!(place instanceof HTMLElement)) return [];
  const parts = runtime.parts(place, root === id ? undefined : id, bare);
  return bare ? parts : onBoard(parts);
}

const NONE: Part[] = [];
const shapes = new Map<string, { definitions: unknown; item: Item | undefined; root: string; times: number; parts: Part[] }>();
/** How many times each thing on the board has been drawn again. */
const times = new Map<string, number>();

function drawnAgain(root: string): void {
  times.set(root, (times.get(root) ?? 0) + 1);
}

const places = new Map<string, { version: number; definitions: unknown; measured: number; items: readonly Item[]; parts: Part[] }>();

/** The parts of a component on the board, without where they are: what Layers and the panels go by. Read once for each change to the component, or to what the project drew for the thing on the board it is in. */
export function shapeOf(id: string): Part[] {
  const { runtime, items } = get();
  const item = itemsById(items).get(id);
  const root = item ? rootOf(items, id) : id;
  const drawnTimes = times.get(root) ?? 0;
  const kept = shapes.get(id);
  if (kept && kept.definitions === runtime.definitions && kept.item === item && kept.root === root && kept.times === drawnTimes) return kept.parts;
  const read = readParts(id, true);
  // One list for every component with no parts, so what draws from it is not drawn again for nothing.
  const parts = read.length > 0 ? read : NONE;
  shapes.set(id, { definitions: runtime.definitions, item, root, times: drawnTimes, parts });
  return parts;
}

/** The parts of a component on the board, each with where it is on the board, cut to what can be seen of it. */
export function partsOf(id: string): Part[] {
  const { runtime, measured, items } = get();
  const kept = places.get(id);
  if (kept?.version === version && kept.definitions === runtime.definitions && kept.measured === measured && kept.items === items) return kept.parts;
  const parts = readParts(id, false);
  // Only what is being looked at is kept: nothing else is asked about over and over.
  if (places.size > 3) places.clear();
  places.set(id, { version, definitions: runtime.definitions, measured, items, parts });
  return parts;
}

/** The part that is selected, with the component it is in. */
export function selectedPart(state: Pick<State, "selection" | "part"> = get()): { item: string; trail: readonly PartStep[]; path: number[] } | undefined {
  const item = state.selection[0];
  return state.part !== null && state.selection.length === 1 && item !== undefined ? { item, trail: state.part, path: pathOf(state.part) } : undefined;
}

/** The key the list of parts under a component, or under one of its parts, is opened by in Layers. */
export const partsKey = (item: string, path: PartPath = []): string => `${item}/${path.join(".")}`;

/** Open the list of parts under a component or a part in Layers, or shut it. Lists start shut, and are open only until the page is loaded again. */
export function toggleParts(key: string): void {
  const { [key]: was, ...rest } = get().partsOpen;
  set({ partsOpen: was === undefined ? { ...rest, [key]: 1 } : rest });
}

/** The key a long run of one kind of part is shown further by: the list it is in, and where in it the run starts. */
export const runKey = (list: string, run: number): string => `${list}+${run}`;

/** Show more of a long run of parts in Layers. */
export function showMoreParts(key: string, more: number): void {
  const open = get().partsOpen;
  set({ partsOpen: { ...open, [key]: (open[key] ?? 0) + more } });
}

/** Shut every list of parts in Layers but the ones on the way down to the part that is selected. */
export function collapseParts(): void {
  const state = get();
  const looking = selectedPart(state);
  set({ partsOpen: looking ? opened({ ...state, partsOpen: {} }, looking.item, looking.path) : {} });
}

/** Open the lists in Layers down to a part, so its row can be seen. */
function opened(state: State, item: string, path: PartPath): State["partsOpen"] {
  let open = state.partsOpen;
  for (let depth = 0; depth < path.length; depth += 1) {
    const key = partsKey(item, path.slice(0, depth));
    if (!open[key]) open = { ...open, [key]: 1 };
  }
  return open;
}

/** Select a part of a component on the board. The component is what is selected, as far as anything that changes the board can tell. */
export function selectPart(item: string, path: PartPath): boolean {
  const trail = trailTo(shapeOf(item), path);
  if (!trail) return false;
  const state = get();
  set({ selection: [item], part: trail, editing: null, overPart: null, partsOpen: opened(state, item, path) });
  return true;
}

/** Bring a part into sight inside its component, when a list it is in has scrolled it away. That changes what is seen and not the board. */
export function showPart(item: string, path: PartPath): void {
  const { items } = get();
  const runtime = getRuntime();
  if (!runtime || typeof runtime.showPart !== "function" || !host) return;
  const root = rootOf(items, item);
  const place = placeOf(host, root);
  if (!(place instanceof HTMLElement)) return;
  runtime.showPart(place, root === item ? undefined : item, path);
  lookAgain();
}

/**
 * The part of a component that a press at a point of the board picks, by the rules of `pickPart`. Nothing, for
 * the component itself. A part selected in some other component says nothing about this one.
 */
export function partUnder(item: string, at: Point, how: "click" | "drill" | "deepest"): number[] | undefined {
  const chain = partsAt(partsOf(item), at);
  const chosen = selectedPart();
  const picked = pickPart(chain, chosen?.item === item ? chosen.path : undefined, how);
  return picked ? [...picked] : undefined;
}

/** Mark the part the pointer is over, or none. */
export function pointAtPart(item: string | null, path?: PartPath): void {
  const before = get().overPart;
  if (item === null || path === undefined) {
    if (before !== null) set({ overPart: null });
    return;
  }
  if (before?.item === item && before.path.length === path.length && before.path.every((index, at) => index === path[at])) return;
  set({ overPart: { item, path: [...path] } });
}

/** What a part is called: its definition's name, and for the layout component, Row or Column by the way it lays out. */
export function partName(part: Pick<Part, "component" | "values">): string {
  const { runtime } = get();
  const definition = definitionsById(runtime.definitions).get(part.component);
  const layout = currentLayout();
  if (layout && part.component === layout.component) {
    const control = layout.direction?.control;
    const given = control === undefined ? undefined : (part.values.find((value) => value.name === control)?.value ?? definition?.controls[control]?.value);
    return layout.direction !== undefined && given === layout.direction.row ? "Row" : "Column";
  }
  return definition?.name ?? part.component;
}

/** The way a part lays out what is in it, when it is the project's layout component. */
export function partDirection(part: Pick<Part, "component" | "values">): "row" | "column" | undefined {
  const layout = currentLayout();
  if (!layout || part.component !== layout.component) return undefined;
  return partName(part) === "Row" ? "row" : "column";
}

/** What a part is in: the component on the board, and for a part of a part, the nearest one first. "Card in Job List". */
export function partWhere(item: string, path: PartPath): string {
  const holder = path.length > 1 ? partAt(shapeOf(item), path.slice(0, -1)) : undefined;
  return holder ? `${partName(holder)} in ${componentName(item)}` : componentName(item);
}

/** What a component on the board is called here: its definition's name. */
export function componentName(id: string): string {
  const { items, runtime } = get();
  const item = items.find((candidate) => candidate.id === id);
  return (item?.type === "component" ? runtime.definitions.find((definition) => definition.id === item.component)?.name : undefined) ?? "the component";
}

/** Say why nothing happened: a part belongs to its component, and is changed in the project's code. True when a part is selected, so there was something to say. */
export function partIsReadOnly(): boolean {
  const chosen = selectedPart();
  if (!chosen) return false;
  const part = partAt(shapeOf(chosen.item), chosen.path);
  toast(`${part ? partName(part) : "This"} is part of ${componentName(chosen.item)}`, { once: true });
  return true;
}

/** Enter: in to the first part of what is selected. Says whether there was one. */
export function stepIntoPart(): boolean {
  const state = get();
  const item = state.selection.length === 1 ? state.selection[0] : undefined;
  if (item === undefined) return false;
  const inside = partIn(shapeOf(item), state.part ? pathOf(state.part) : []);
  return inside !== undefined && selectPart(item, inside);
}

/** Escape and Shift Enter: out of a part to the one it is in, or to the component. Says whether a part was selected. */
export function stepOutOfPart(): boolean {
  const chosen = selectedPart();
  if (!chosen) return false;
  if (chosen.path.length > 1) selectPart(chosen.item, chosen.path.slice(0, -1));
  else set({ selection: [chosen.item] });
  return true;
}

/** Tab and Shift Tab: the next part in the same holder. Says whether a part was selected, so the key was its own. */
export function stepBesidePart(back: boolean): boolean {
  const chosen = selectedPart();
  if (!chosen) return false;
  const next = partBeside(shapeOf(chosen.item), chosen.path, back);
  if (next) {
    selectPart(chosen.item, next);
    showPart(chosen.item, next);
  }
  return true;
}

/** Open the details of a part's component in the Components tab. Closing them puts the left panel back on the tab it was on, with the part still selected. */
export function openPartDetails(component: string): void {
  openDetails(component, true);
}

/** Open what there is to know about the selected component, or about the component the selected part is one of. Says whether there was one. */
export function openSelectedDetails(): boolean {
  const state = get();
  const chosen = selectedPart(state);
  if (chosen) {
    const part = partAt(shapeOf(chosen.item), chosen.path);
    if (part) openPartDetails(part.component);
    return part !== undefined;
  }
  const only = state.selection.length === 1 ? state.items.find((item) => item.id === state.selection[0]) : undefined;
  const definition = only?.type === "component" ? state.runtime.definitions.find((candidate) => candidate.id === only.component) : undefined;
  if (definition) openDetails(definition.id);
  return definition !== undefined;
}

/** Where the selected part is on the board, when it can be seen. */
export function selectedPartBox(): Rect | undefined {
  const chosen = selectedPart();
  return chosen ? partAt(partsOf(chosen.item), chosen.path)?.box : undefined;
}
