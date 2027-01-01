/**
 * What holds what. Most of a board is flat: a thing is where its `x` and `y`
 * say. A component inside another component, or inside a frame that is a
 * page, is the exception. It says so with `parent`, and its place comes from
 * what holds it and from where it is in the file among the others there.
 * How those are laid out is the project's own doing: a stack is one of its
 * components, not something of Matter's.
 */
import { itemsById, parentOf, type BoxItem, type ComponentItem, type Item } from "./board.ts";

/** One component in a tree the project's React draws, with what it holds in each of its slots. */
export interface TreeNode {
  id: string;
  component: string;
  state?: string;
  values?: Record<string, unknown>;
  slots?: Record<string, TreeNode[]>;
  /** True when a click on it goes to a frame, so it can say so under the pointer. */
  link?: true;
  /** True for the only thing straight in a screen. It is the screen's own layout, so with nothing in it it is not marked as empty: an empty screen is just the screen. */
  alone?: true;
}

/** The slot a child is in when it names none: the first one its parent's definition lists. */
export const FIRST_SLOT = "";

/** A component that something holds. */
export type HeldItem = ComponentItem & { parent: string };

/** True when something holds this item. */
export function isHeld(item: Item): item is HeldItem {
  return parentOf(item) !== undefined;
}

/** What is directly in `parent`, in the order of the file. With `slot`, only what is in that slot. */
export function childrenOf(items: readonly Item[], parent: string, slot?: string): HeldItem[] {
  return items.filter((item): item is HeldItem => parentOf(item) === parent && (slot === undefined || ((item as HeldItem).slot ?? FIRST_SLOT) === slot));
}

function byParent(items: readonly Item[]): Map<string, HeldItem[]> {
  const within = new Map<string, HeldItem[]>();
  for (const item of items) {
    if (!isHeld(item)) continue;
    const list = within.get(item.parent);
    if (list) list.push(item);
    else within.set(item.parent, [item]);
  }
  return within;
}

/** Everything in `id`, at any depth. `id` itself is not among them. */
export function descendantsOf(items: readonly Item[], id: string): Set<string> {
  const found = new Set<string>();
  const within = byParent(items);
  const visit = (parent: string) => {
    for (const child of within.get(parent) ?? []) {
      if (found.has(child.id)) continue;
      found.add(child.id);
      visit(child.id);
    }
  };
  visit(id);
  return found;
}

/** `ids`, and everything in them. */
export function withHeld(items: readonly Item[], ids: Iterable<string>): Set<string> {
  const chosen = new Set(ids);
  const all = new Set(chosen);
  for (const id of chosen) for (const inside of descendantsOf(items, id)) all.add(inside);
  return all;
}

/** What holds `id`, nearest first, up to the one that is on the board itself. */
export function ancestorsOf(items: readonly Item[], id: string): string[] {
  const byId = itemsById(items);
  const up: string[] = [];
  const first = byId.get(id);
  let parent = first ? parentOf(first) : undefined;
  while (parent !== undefined && !up.includes(parent)) {
    up.push(parent);
    const next = byId.get(parent);
    parent = next ? parentOf(next) : undefined;
  }
  return up;
}

/** The item on the board itself that `id` is in, or `id` when nothing holds it. */
export function rootOf(items: readonly Item[], id: string): string {
  return ancestorsOf(items, id).at(-1) ?? id;
}

/** Of `ids`, the ones nothing else among them holds: moving those moves the rest. */
export function topmost(items: readonly Item[], ids: readonly string[]): string[] {
  const chosen = new Set(ids);
  return ids.filter((id) => !ancestorsOf(items, id).some((up) => chosen.has(up)));
}

function slotsIn(within: ReadonlyMap<string, HeldItem[]>, id: string, seen: Set<string>): Record<string, TreeNode[]> | undefined {
  const slots: Record<string, TreeNode[]> = {};
  for (const child of within.get(id) ?? []) {
    const node = nodeOf(within, child, seen);
    if (node) (slots[child.slot ?? FIRST_SLOT] ??= []).push(node);
  }
  return Object.keys(slots).length > 0 ? slots : undefined;
}

function nodeOf(within: ReadonlyMap<string, HeldItem[]>, item: ComponentItem, seen: Set<string>): TreeNode | undefined {
  if (seen.has(item.id)) return undefined;
  seen.add(item.id);
  const slots = slotsIn(within, item.id, seen);
  return { id: item.id, component: item.component, ...(item.state === undefined ? {} : { state: item.state }), ...(item.values ? { values: item.values } : {}), ...(slots ? { slots } : {}), ...(item.link === undefined ? {} : { link: true as const }) };
}

/** What a component holds in each of its slots, for the project's React to draw inside it. Nothing, when it holds nothing. */
export function slotsOf(items: readonly Item[], id: string): Record<string, TreeNode[]> | undefined {
  return slotsIn(byParent(items), id, new Set([id]));
}

/** The slot a child is in, among the slots its parent has. One that names none, or one its parent does not have, is in the first. */
export function slotOf(child: HeldItem, slots: readonly string[]): string {
  return child.slot !== undefined && slots.includes(child.slot) ? child.slot : (slots[0] ?? FIRST_SLOT);
}

/** What `parent` holds in one of its `slots`, in order. */
export function inSlot(items: readonly Item[], parent: string, slot: string, slots: readonly string[]): HeldItem[] {
  return childrenOf(items, parent).filter((child) => slotOf(child, slots) === slot);
}

/**
 * What each thing on the board itself holds, for the project's React to draw
 * inside it: by slot, and for a page all under the slot with no name, top to
 * bottom. Things that hold nothing are left out.
 */
export function heldTrees(items: readonly Item[]): Map<string, Record<string, TreeNode[]>> {
  const within = byParent(items);
  const trees = new Map<string, Record<string, TreeNode[]>>();
  if (within.size === 0) return trees;
  for (const item of items) {
    if (isHeld(item) || !within.has(item.id)) continue;
    const seen = new Set([item.id]);
    if (item.type === "component") {
      const slots = slotsIn(within, item.id, seen);
      if (slots) trees.set(item.id, slots);
    } else {
      const nodes = (within.get(item.id) ?? []).flatMap((child) => nodeOf(within, child, seen) ?? []);
      const only = nodes.length === 1 ? nodes[0] : undefined;
      if (nodes.length > 0) trees.set(item.id, { [FIRST_SLOT]: only ? [{ ...only, alone: true }] : nodes });
    }
  }
  return trees;
}

/** A place among what a parent holds: just before one of its children, or after the last of them. */
export interface Place {
  parent: string;
  /** Left out, the first slot. */
  slot?: string;
  /** The id of the child it goes before. Left out, it goes last. */
  before?: string;
}

/** `item` and after it everything it holds, as they are in the file. */
function withInside(items: readonly Item[], item: Item, taken: Set<string>): Item[] {
  const inside = descendantsOf(items, item.id);
  const block = [item, ...items.filter((other) => inside.has(other.id) && !taken.has(other.id))];
  for (const one of block) taken.add(one.id);
  return block;
}

/**
 * Put `ids` into `place.parent`, in the order given. Each one gives up the
 * place and the box it had on the board: in there it is as large as it
 * draws. What it holds goes with it, and stays right after it in the file.
 * Hands back the list it was given when nothing would change.
 */
export function putInto(items: Item[], ids: readonly string[], place: Place): Item[] {
  const moving = new Set(ids);
  // Nothing goes into itself, or into what it holds.
  if (moving.has(place.parent) || ancestorsOf(items, place.parent).some((up) => moving.has(up))) return items;
  const byId = new Map(items.map((item) => [item.id, item]));
  const taken = new Set<string>();
  const blocks: Item[] = [];
  for (const id of topmost(items, ids)) {
    const item = byId.get(id);
    if (item?.type !== "component" || taken.has(id)) continue;
    const { parent: _parent, slot: _slot, w: _w, h: _h, ...rest } = item;
    const there = item.parent === place.parent && item.slot === place.slot && item.w === undefined && item.h === undefined;
    blocks.push(...withInside(items, there ? item : { ...rest, parent: place.parent, ...(place.slot ? { slot: place.slot } : {}), x: 0, y: 0 }, taken));
  }
  if (blocks.length === 0) return items;
  const rest = items.filter((item) => !taken.has(item.id));
  let at = place.before === undefined ? -1 : rest.findIndex((item) => item.id === place.before);
  if (at === -1) {
    // After the last thing the parent holds, at any depth, or after the parent itself.
    const inside = descendantsOf(rest, place.parent);
    at = rest.findLastIndex((item) => item.id === place.parent || inside.has(item.id)) + 1;
  }
  const next = [...rest.slice(0, at), ...blocks, ...rest.slice(at)];
  return next.length === items.length && next.every((item, index) => item === items[index]) ? items : next;
}

/** Take components out of whatever holds them and put each on the board itself, at the point given for it, with what it holds. */
export function takeOut(items: Item[], places: ReadonlyMap<string, { x: number; y: number }>): Item[] {
  const taken = new Set<string>();
  const blocks: Item[] = [];
  for (const item of items) {
    const place = places.get(item.id);
    if (!place || item.type !== "component" || item.parent === undefined || taken.has(item.id)) continue;
    const { parent: _parent, slot: _slot, ...own } = item;
    blocks.push(...withInside(items, { ...own, x: Math.round(place.x), y: Math.round(place.y) }, taken));
  }
  // On the board itself the last in the file is in front, which is where something just let go belongs.
  return blocks.length > 0 ? [...items.filter((item) => !taken.has(item.id)), ...blocks] : items;
}

/**
 * Back to front, for finding what is under a point: each thing on the board
 * itself, and after it everything it holds, the deepest last.
 */
export function deepOrder(items: readonly Item[], top: readonly BoxItem[]): BoxItem[] {
  const within = byParent(items);
  const out: BoxItem[] = [];
  const seen = new Set<string>();
  const visit = (item: BoxItem) => {
    if (seen.has(item.id)) return;
    seen.add(item.id);
    out.push(item);
    for (const child of within.get(item.id) ?? []) visit(child);
  };
  for (const item of top) visit(item);
  return out;
}
