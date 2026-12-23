/**
 * Finding the size a component starts at, so that none lands on a board
 * collapsed.
 *
 * A component with a size of its own, a button say, is as big as it draws.
 * One that takes whatever room it is given (`width: 100%`, `flex: 1`) has no
 * size to find: on a board nothing gives it room, so it shrinks to nothing.
 * The two are told apart by giving the component room and seeing whether it
 * takes it.
 */
import type { Item } from "../../shared/board.ts";
import { BOX_ATTRIBUTE } from "../../shared/bridge.ts";
import { startSize, type DefinitionInfo } from "../../shared/definitions.ts";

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
  return after.some((width, index) => width > (before[index] ?? 0) + 1);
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

/** The definitions were read again, and any of them may draw differently now. */
export function forgetFills(): void {
  known.clear();
  drawnWidths.clear();
}

/** The width a component in `state` starts at when nobody has sized it: its definition's, or the standing one when it is known to take the room it is given. */
export function startWidth(definition: DefinitionInfo, state: string | undefined): number | undefined {
  return startSize(definition, state).width ?? (knownToFill(definition.id, state) ? FILL_WIDTH : undefined);
}

/**
 * Give each component that names no size the one it would start at if it
 * were put on the board from the panel: the width and the height its state
 * or its definition asks for. A board written by hand, by a script or by an
 * agent often leaves both out. A side nobody names is left as it is: such a
 * width is found by looking at the component once it has drawn, and such a
 * height follows what it draws. Gives back the same list when nothing needed a size.
 */
export function withStartSizes(items: Item[], definitions: readonly DefinitionInfo[]): Item[] {
  let changed = false;
  const next = items.map((item) => {
    if (item.type !== "component" || (item.w !== undefined && item.h !== undefined)) return item;
    const definition = definitions.find((candidate) => candidate.id === item.component);
    if (!definition) return item;
    const w = item.w ?? startWidth(definition, item.state);
    const h = item.h ?? startSize(definition, item.state).height;
    if (w === item.w && h === item.h) return item;
    changed = true;
    return { ...item, ...(w === undefined ? {} : { w }), ...(h === undefined ? {} : { h }) };
  });
  return changed ? next : items;
}
