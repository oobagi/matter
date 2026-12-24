import { parentOf, type Item } from "./board.ts";
import { childrenOf } from "./tree.ts";

/**
 * Which thing a press picks among things that hold one another. Pure
 * functions, so the rules are easy to test.
 *
 * A path is what a point is over, outermost first: every component from the
 * one a page holds, or the one that sits on the board itself, down to the
 * deepest under the pointer. A page is not in it: the page is what is behind
 * its components.
 */

function walk(byId: ReadonlyMap<string, Item>, id: string): string[] {
  const path: string[] = [];
  for (let at = byId.get(id); at?.type === "component" && !path.includes(at.id); at = byId.get(parentOf(at) ?? "")) path.unshift(at.id);
  return path;
}

/** The components from the outermost down to `id`. Empty for anything that is not a component. */
export function pathOf(items: readonly Item[], id: string | undefined): string[] {
  return id === undefined ? [] : walk(new Map(items.map((item) => [item.id, item])), id);
}

/** The paths of several things at once. */
export function pathsOf(items: readonly Item[], ids: readonly string[]): string[][] {
  if (ids.length === 0) return [];
  const byId = new Map(items.map((item) => [item.id, item]));
  return ids.map((id) => walk(byId, id));
}

/**
 * A page's body: the one container it holds, which everything else on the
 * page is in. A press on the body's own empty room is a press on the page,
 * and the things right inside the body are the page's top layers.
 */
export function bodyOf(items: readonly Item[], page: string, holds: (item: Item) => boolean): string | undefined {
  const top = childrenOf(items, page);
  const only = top.length === 1 ? top[0] : undefined;
  return only && holds(only) ? only.id : undefined;
}

/**
 * A screen's own layout: its body, when that is the project's layout
 * component, whose id is `layout`. It is never a thing to pick by itself.
 * The screen is picked in its place, and its settings are the screen's.
 */
export function layoutBodyOf(items: readonly Item[], page: string, holds: (item: Item) => boolean, layout: string | undefined): string | undefined {
  const id = layout === undefined ? undefined : bodyOf(items, page, holds);
  const body = id === undefined ? undefined : items.find((item) => item.id === id);
  return body?.type === "component" && body.component === layout && body.state === undefined ? id : undefined;
}

/** How many of a path's outermost entries are the page's body: one or none. */
export function floorOf(items: readonly Item[], path: readonly string[], holds: (item: Item) => boolean): number {
  const first = items.find((item) => item.id === path[0]);
  const page = first ? parentOf(first) : undefined;
  return page !== undefined && bodyOf(items, page, holds) === path[0] ? 1 : 0;
}

function shared(a: readonly string[], b: readonly string[]): number {
  let count = 0;
  while (count < a.length && count < b.length && a[count] === b[count]) count += 1;
  return count;
}

/**
 * What a click picks, the way Figma does it: the deepest thing under the
 * pointer whose holder also holds the selection. So a click picks the outer
 * layer first. Once something inside a layer is selected, a click on one of
 * its neighbors picks that neighbor, a click inside the selection keeps it,
 * and a click in some other layer picks that layer. Nothing, when the press
 * is on the page behind its components.
 *
 * `floor` is how many outer entries are the page's body, and `selected` the
 * paths of what is selected.
 */
export function clickPick(path: readonly string[], floor: number, selected: readonly (readonly string[])[]): string | undefined {
  if (path.length <= floor) return undefined;
  let level = 0;
  for (const other of selected) if (other.length > 0) level = Math.max(level, Math.min(shared(path, other), other.length - 1));
  return path[Math.min(Math.max(level, floor), path.length - 1)];
}

/**
 * What a double click picks: one level further in than the selection, toward
 * the pointer. On the page behind its components it is the body. When the
 * selection is already the deepest thing there, it stays. A double click
 * comes after two clicks, so the selection is normally under the pointer
 * already; when it is not, this picks what a click would.
 */
export function drillPick(path: readonly string[], floor: number, selected: readonly (readonly string[])[]): string | undefined {
  if (path.length <= floor) return path.at(-1);
  const only = selected.length === 1 ? selected[0] : undefined;
  if (!only || only.length === 0 || shared(path, only) < only.length) return clickPick(path, floor, selected);
  return path[Math.min(only.length, path.length - 1)];
}

/** Where Escape and Shift Enter go from a thing: to what holds it, or nowhere. */
export function stepOut(items: readonly Item[], id: string): string | undefined {
  const item = items.find((candidate) => candidate.id === id);
  return item ? parentOf(item) : undefined;
}

/** Where Enter goes from a thing that holds others: to the first of them. */
export function stepIn(items: readonly Item[], id: string): string | undefined {
  return childrenOf(items, id)[0]?.id;
}

/** Where Tab goes: the next thing in the same holder, or the one before it, going round at the ends. */
export function stepBeside(items: readonly Item[], id: string, back: boolean): string | undefined {
  const item = items.find((candidate) => candidate.id === id);
  const parent = item ? parentOf(item) : undefined;
  if (parent === undefined) return undefined;
  const beside = childrenOf(items, parent);
  const index = beside.findIndex((other) => other.id === id);
  if (index === -1 || beside.length < 2) return undefined;
  return beside[(index + (back ? -1 : 1) + beside.length) % beside.length]?.id;
}
