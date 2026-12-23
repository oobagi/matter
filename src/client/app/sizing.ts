/**
 * Finding the size a component starts at, so that none lands on a board
 * collapsed, and none sits in a box larger than itself.
 *
 * A component with a size of its own, a button say, is as big as it draws.
 * One that takes whatever room it is given (`width: 100%`, `flex: 1`) has no
 * size to find: on a board nothing gives it room, so it shrinks to nothing.
 * The two are told apart by giving the component room and seeing whether it
 * takes it. On a board the size a definition asks for is room offered in the
 * same way: a component that takes it starts at that size, and the box of
 * one that does not fits the component.
 */
import type { Item } from "../../shared/board.ts";
import { BOX_ATTRIBUTE } from "../../shared/bridge.ts";
import { startSize, type DefinitionInfo, type StartSize } from "../../shared/definitions.ts";

/** The width a component starts at when it takes the room it is given and its definition names no width. */
export const FILL_WIDTH = 480;

/**
 * How the project's side of a component is laid out: one cell that whatever
 * is in it fills, so a wrapper's surface covers the whole box and the box
 * inside it can be sized against it. The cell gives way down to nothing, so
 * the box on the board is never wider than it was dragged to be. It is a
 * world of its own for `position: fixed`.
 */
export const INSTANCE_LAYOUT = "display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);box-sizing:border-box;position:relative;transform:translate(0)";

/** What a component drew: the elements in Matter's box, looking through any that draw no box of their own. */
function drawn(instance: HTMLElement): Element[] {
  const box = instance.querySelector(`[${BOX_ATTRIBUTE}]`);
  const found: Element[] = [];
  const visit = (parent: Element) => {
    for (const child of parent.children) {
      if (getComputedStyle(child).display === "contents") visit(child);
      else found.push(child);
    }
  };
  if (box) visit(box);
  return found;
}

function widthOf(element: Element): number {
  return element instanceof HTMLElement ? element.offsetWidth : element.getBoundingClientRect().width;
}

function heightOf(element: Element): number {
  return element instanceof HTMLElement ? element.offsetHeight : element.getBoundingClientRect().height;
}

/** True when any of them is larger than it was, by more than rounding. */
function grew(before: readonly number[], after: readonly number[]): boolean {
  return after.some((size, index) => size > (before[index] ?? 0) + 1);
}

/**
 * Whether the component in `instance` takes the room it is given. `frame` is
 * the element that decides how much room there is, and is as wide as its
 * content right now. Undefined while the component has drawn nothing yet.
 */
export function fillsWidth(instance: HTMLElement, frame: HTMLElement): boolean | undefined {
  const roots = drawn(instance);
  if (roots.length === 0) return undefined;
  const before = roots.map(widthOf);
  const kept = frame.style.width;
  frame.style.width = `${FILL_WIDTH}px`;
  const after = roots.map(widthOf);
  frame.style.width = kept;
  return grew(before, after);
}

/** Whether a component takes the room it is given, each way. */
export interface Fills {
  width: boolean;
  height: boolean;
}

/** How much more room than its definition asks for a component is offered, to see whether it takes that too. */
const MORE = 160;

/**
 * Look at a component on a board: whether it takes the width and the height
 * its definition offers. `frame` is the item's box and `offered` the size
 * the definition asks to start at. A side counts as taken when the component
 * is larger with the room than without it, or larger still with more: so one
 * that grows only up to a `max-width` counts, and so does one whose own
 * content is wider than the room. With no width offered it is tried the way
 * `fillsWidth` does. A height is tried only when one is offered, at the
 * width the component will have. Undefined while it has drawn nothing yet.
 */
export function fillsBox(instance: HTMLElement, frame: HTMLElement, offered: StartSize): Fills | undefined {
  const roots = drawn(instance);
  if (roots.length === 0) return undefined;
  const kept = { width: frame.style.width, height: frame.style.height };
  const taken = (side: "width" | "height", own: string, room: number, measure: (element: Element) => number): boolean => {
    frame.style[side] = own;
    const alone = roots.map(measure);
    frame.style[side] = `${room}px`;
    const given = roots.map(measure);
    frame.style[side] = `${room + MORE}px`;
    const more = roots.map(measure);
    return grew(alone, more) || grew(given, more);
  };
  frame.style.height = "auto";
  frame.style.width = "max-content";
  const width = offered.width === undefined ? (fillsWidth(instance, frame) ?? false) : taken("width", "max-content", offered.width, widthOf);
  frame.style.width = width ? `${offered.width ?? FILL_WIDTH}px` : "max-content";
  const height = offered.height !== undefined && taken("height", "auto", offered.height, heightOf);
  frame.style.width = kept.width;
  frame.style.height = kept.height;
  return { width, height };
}

/** What has been found out so far, by component and state, so the next one of a kind starts at the right width at once. */
const known = new Map<string, boolean>();

function lookKey(component: string, state: string | undefined): string {
  return `${component}\u0000${state ?? ""}`;
}

export function rememberFill(component: string, state: string | undefined, fills: boolean): void {
  known.set(lookKey(component, state), fills);
}

export function knownToFill(component: string, state: string | undefined): boolean | undefined {
  return known.get(lookKey(component, state));
}

/** How wide the ones with a size of their own have drawn, by component and state. */
const drawnWidths = new Map<string, number>();

export function rememberDrawnWidth(component: string, state: string | undefined, width: number): void {
  drawnWidths.set(lookKey(component, state), width);
}

export function drawnWidth(component: string, state: string | undefined): number | undefined {
  return drawnWidths.get(lookKey(component, state));
}

/** What a look at a component on a board found, by component and state. */
const looks = new Map<string, Fills>();

export function rememberLook(definition: DefinitionInfo, state: string | undefined, fills: Fills): void {
  looks.set(lookKey(definition.id, state), fills);
  // With no width asked for, this is what its tile or its details would find too.
  if (startSize(definition, state).width === undefined) rememberFill(definition.id, state, fills.width);
}

/** What is known of a component on a board. One that asks for no size has only its width to know, which its tile or its details may have found already. */
export function knownLook(definition: DefinitionInfo, state: string | undefined): Fills | undefined {
  const found = looks.get(lookKey(definition.id, state));
  if (found) return found;
  const offered = startSize(definition, state);
  const width = knownToFill(definition.id, state);
  return offered.width === undefined && offered.height === undefined && width !== undefined ? { width, height: false } : undefined;
}

/**
 * The size a component starts at on a board. A side it takes the room on is
 * the one its definition asks for, or the standing width when it asks for
 * none. A side it has a size of its own on is left out, so the box fits the
 * component. Undefined until the component has been looked at.
 */
export function boardSize(definition: DefinitionInfo, state: string | undefined): { w?: number; h?: number } | undefined {
  const look = knownLook(definition, state);
  if (!look) return undefined;
  const offered = startSize(definition, state);
  return { ...(look.width ? { w: offered.width ?? FILL_WIDTH } : {}), ...(look.height && offered.height !== undefined ? { h: offered.height } : {}) };
}

/** The definitions were read again, and any of them may draw differently now. */
export function forgetFills(): void {
  known.clear();
  drawnWidths.clear();
  looks.clear();
}

/** The width a component in `state` is shown at in its details: its definition's, or the standing one when it is known to take the room it is given. */
export function startWidth(definition: DefinitionInfo, state: string | undefined): number | undefined {
  return startSize(definition, state).width ?? (knownToFill(definition.id, state) ? FILL_WIDTH : undefined);
}

/**
 * Give each component that names no size the one it would start at if it
 * were put on the board from the panel. A board written by hand, by a script
 * or by an agent often leaves both sides out. One that has not been looked
 * at yet is left as it is: it is sized once it has drawn. Gives back the
 * same list when nothing needed a size.
 */
export function withStartSizes(items: Item[], definitions: readonly DefinitionInfo[]): Item[] {
  let changed = false;
  const next = items.map((item) => {
    // One that something else holds is as large as it is there.
    if (item.type !== "component" || item.parent !== undefined || (item.w !== undefined && item.h !== undefined)) return item;
    const definition = definitions.find((candidate) => candidate.id === item.component);
    if (!definition) return item;
    const size = boardSize(definition, item.state);
    if (!size) return item;
    const w = item.w ?? size.w;
    const h = item.h ?? size.h;
    if (w === item.w && h === item.h) return item;
    changed = true;
    return { ...item, ...(w === undefined ? {} : { w }), ...(h === undefined ? {} : { h }) };
  });
  return changed ? next : items;
}
