/**
 * What holds what. Most of a board is flat: a thing is where its `x` and `y`
 * say. A component inside another component, or inside a frame that is a
 * page, is the exception. It says so with `parent`, and its place comes from
 * what holds it and from where it is in the file among the others there.
 * How those are laid out is the project's own doing: a stack is one of its
 * components, not something of Matter's.
 */
import type { OwnSizes } from "./own-size.ts";
import { isBox, itemsById, parentOf, type BoxItem, type ComponentItem, type Item } from "./board.ts";

/** One component in a tree the project's React draws, with what it holds in each of its slots. */
export interface TreeNode {
  id: string;
  component: string;
  state?: string;
  values?: Record<string, unknown>;
  slots?: Record<string, TreeNode[]>;
  /** The sizes Matter set on it itself. */
  sized?: OwnSizes;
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
  return { id: item.id, component: item.component, ...(item.state === undefined ? {} : { state: item.state }), ...(item.values ? { values: item.values } : {}), ...(slots ? { slots } : {}), ...(item.sized ? { sized: item.sized } : {}), ...(item.link === undefined ? {} : { link: true as const }) };
}

/**
 * A page's items without what is hidden in it: each hidden component it
 * holds, and all that one holds. The page itself stays, hidden or not.
 */
export function shownIn(items: readonly Item[], page: string): Item[] {
  if (!items.some((item) => item.hidden && isHeld(item))) return items as Item[];
  const byId = new Map(items.map((item) => [item.id, item]));
  const gone = (item: Item): boolean => {
    const seen = new Set<string>();
    for (let at: Item | undefined = item; at && at.id !== page && !seen.has(at.id); at = isHeld(at) ? byId.get(at.parent) : undefined) {
      if (at.hidden && isHeld(at)) return true;
      seen.add(at.id);
    }
    return false;
  };
  return items.filter((item) => !gone(item));
}

/** What a page holds, top to bottom, each with everything in it. */
export function pageNodes(items: readonly Item[], page: string): TreeNode[] {
  const within = byParent(items);
  const seen = new Set([page]);
  return (within.get(page) ?? []).flatMap((child) => nodeOf(within, child, seen) ?? []);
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
 * Put components into a new one, `container`, which takes their place. The
 * ones chosen must all be in the same place: held by the same thing in the
 * same slot, where the container goes in at the first of them and they keep
 * their order, or all on the board itself, where the container goes where it
 * says and they go in in the order given. Hands back the list it was given
 * when they are not, or when something chosen is not a component.
 */
export function wrapIn(items: Item[], ids: readonly string[], container: ComponentItem): Item[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  if (byId.has(container.id)) return items;
  const chosen = topmost(items, ids).map((id) => byId.get(id));
  const first = chosen[0];
  if (first?.type !== "component") return items;
  const same = (item: Item | undefined): item is ComponentItem => item?.type === "component" && item.parent === first.parent && (item.slot ?? FIRST_SLOT) === (first.slot ?? FIRST_SLOT);
  if (!chosen.every(same)) return items;
  const picked = new Set(chosen.map((item) => item.id));
  if (first.parent === undefined) {
    const { parent: _parent, slot: _slot, ...loose } = container;
    return putInto(
      [...items, loose],
      chosen.map((item) => item.id),
      { parent: container.id },
    );
  }
  const { parent: _parent, slot: _slot, w: _w, h: _h, ...own } = container;
  const made: ComponentItem = { ...own, x: 0, y: 0, parent: first.parent, ...(first.slot ? { slot: first.slot } : {}) };
  const at = items.findIndex((item) => picked.has(item.id));
  return putInto(
    [...items.slice(0, at), made, ...items.slice(at)],
    items.filter((item) => picked.has(item.id)).map((item) => item.id),
    { parent: made.id },
  );
}

/**
 * Take a component away and leave what it held: where it was, in order,
 * when something holds it, or on the board itself, each at the point given
 * for it, when nothing does. Hands back the list it was given when `id` is
 * not a component.
 */
export function unwrap(items: Item[], id: string, places: ReadonlyMap<string, { x: number; y: number }>): Item[] {
  const container = items.find((item) => item.id === id);
  if (container?.type !== "component") return items;
  const inside = childrenOf(items, id);
  const emptied =
    container.parent === undefined
      ? takeOut(items, new Map(inside.map((child) => [child.id, places.get(child.id) ?? { x: container.x, y: container.y }])))
      : putInto(
          items,
          inside.map((child) => child.id),
          { parent: container.parent, ...(container.slot ? { slot: container.slot } : {}), before: id },
        );
  return emptied.filter((item) => item.id !== id);
}

/**
 * Whether boxes sit side by side or one under the other. Side by side, when
 * each one starts where the one before it ends, going across, and they do
 * not going down; and the other way about. When that does not settle it, as
 * for boxes that step down a diagonal, it is the way their middles are
 * spread further. Nothing, for fewer than two, or for boxes all in one spot.
 */
export function directionOf(boxes: readonly Box[]): "row" | "column" | undefined {
  if (boxes.length < 2) return undefined;
  const apart = (start: "x" | "y", length: "w" | "h") => {
    const along = boxes.toSorted((a, b) => a[start] - b[start]);
    return along.every((box, index) => index === 0 || box[start] >= (along[index - 1] as Box)[start] + (along[index - 1] as Box)[length] - 1);
  };
  const across = apart("x", "w");
  const down = apart("y", "h");
  if (across !== down) return across ? "row" : "column";
  const spread = (start: "x" | "y", length: "w" | "h") => {
    const middles = boxes.map((box) => box[start] + box[length] / 2);
    return Math.max(...middles) - Math.min(...middles);
  };
  const wide = spread("x", "w");
  const tall = spread("y", "h");
  if (wide === 0 && tall === 0) return undefined;
  return wide > tall ? "row" : "column";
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

/** A box on the board, for working out where a drop goes. */
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Where something let go at `point` goes among `boxes`, the children already
 * there, in order. `row` says they run side by side; otherwise one under the
 * other. It goes before the first child whose middle is past the point, so
 * a point over the first half of a child goes before it and over the second
 * half after it.
 */
export function indexAmong(boxes: readonly Box[], point: { x: number; y: number }, row: boolean): number {
  const index = boxes.findIndex((box) => (row ? point.x < box.x + box.w / 2 : point.y < box.y + box.h / 2));
  return index === -1 ? boxes.length : index;
}

/**
 * The order boxes read in: row by row down the board, and left to right
 * along each row. A box is on the row of the one before it when most of it
 * is level with that row. Gives back the places of `boxes`, in that order.
 */
export function readingOrder(boxes: readonly Box[]): number[] {
  const down = boxes.map((_, index) => index).toSorted((a, b) => (boxes[a] as Box).y - (boxes[b] as Box).y);
  const rows: number[][] = [];
  let bottom = -Infinity;
  for (const index of down) {
    const box = boxes[index] as Box;
    const row = rows.at(-1);
    if (row && box.y + box.h / 2 < bottom) row.push(index);
    else rows.push([index]);
    bottom = row && box.y + box.h / 2 < bottom ? Math.max(bottom, box.y + box.h) : box.y + box.h;
  }
  return rows.flatMap((row) => row.toSorted((a, b) => (boxes[a] as Box).x - (boxes[b] as Box).x));
}

/** What finding a place for a drop needs to know of the board, which the list of items does not say. */
export interface DropWorld {
  /** Everything on the board back to front, what is held after what holds it. */
  order: readonly BoxItem[];
  /** Where an item is, when it has a place. */
  boxOf(item: BoxItem): Box | undefined;
  /** The slots of something components can be put in. A page has one, with no name. Nothing, for what holds none. */
  slotsOf(item: BoxItem): readonly string[] | undefined;
  /** True when this child sits beside its neighbors and not under them. */
  inRow(id: string): boolean;
  /**
   * How near the edge of a component that takes others a point is still
   * beside it, and not in it. Without this there would be no way to drop
   * something next to a container that sits tight against its neighbors.
   * Left out, a point over such a component is always in it.
   */
  edge?: number;
}

/** Where something let go would end up. */
export interface Drop {
  place: Place;
  /** The line it would go at, between its neighbors: a box with no width, or with no height. Left out when it would be the only thing there. */
  line?: Box;
}

function holds(box: Box | undefined, point: { x: number; y: number }): box is Box {
  return box !== undefined && point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h;
}

/** True when a point is within `edge` of either end of a box, along the way it and its neighbors run. Never more than a quarter of the box at each end. */
function nearEnd(box: Box | undefined, point: { x: number; y: number }, row: boolean, edge: number): boolean {
  if (!box) return false;
  const length = row ? box.w : box.h;
  const from = row ? point.x - box.x : point.y - box.y;
  const zone = Math.min(edge, length / 4);
  return from < zone || from > length - zone;
}

function far(box: Box, point: { x: number; y: number }): number {
  return Math.hypot(Math.max(box.x - point.x, 0, point.x - box.x - box.w), Math.max(box.y - point.y, 0, point.y - box.y - box.h));
}

/**
 * Where `moving` would go if it were let go at `point`: into the front-most
 * thing under the point that takes components, among what is there already.
 * Over something that takes none it goes beside that, into what holds it.
 * Nothing, when the point is over the board itself or over something on it
 * that holds nothing.
 */
export function dropAt(items: readonly Item[], point: { x: number; y: number }, moving: ReadonlySet<string>, world: DropWorld): Drop | undefined {
  const carried = withHeld(items, moving);
  const under = world.order.findLast((item) => !carried.has(item.id) && holds(world.boxOf(item), point));
  if (!under) return undefined;
  let holder: BoxItem | undefined = under;
  let beside: HeldItem | undefined;
  const above = isHeld(under) ? items.find((item): item is BoxItem => item.id === under.parent && isBox(item)) : undefined;
  if (!world.slotsOf(under)) {
    if (!isHeld(under)) return undefined;
    beside = under;
    holder = above;
  } else if (isHeld(under) && above?.type === "component" && world.edge !== undefined && nearEnd(world.boxOf(under), point, world.inRow(under.id), world.edge)) {
    // A page is left out of this: what fills a page has its edges on the page's own, and a drop there is meant for it.
    beside = under;
    holder = above;
  }
  const slots = holder && world.slotsOf(holder);
  if (!holder || !slots) return undefined;
  const first = slots[0] ?? FIRST_SLOT;
  const seen = childrenOf(items, holder.id).flatMap((child) => {
    const box = carried.has(child.id) ? undefined : world.boxOf(child);
    return box ? [{ child, box }] : [];
  });
  // With several slots it goes where the nearest thing already is.
  const nearest = beside ?? seen.toSorted((a, b) => far(a.box, point) - far(b.box, point))[0]?.child;
  const slot = nearest ? slotOf(nearest, slots) : first;
  const there = seen.filter((entry) => slotOf(entry.child, slots) === slot);
  const place: Place = { parent: holder.id, ...(slot === first ? {} : { slot }) };
  const lead = there[0];
  if (!lead) return { place };
  const row = world.inRow(lead.child.id);
  const index = indexAmong(there.map((entry) => entry.box), point, row);
  const next = there[index];
  const before = there[index - 1];
  const left = Math.min(...there.map((entry) => entry.box.x));
  const top = Math.min(...there.map((entry) => entry.box.y));
  const right = Math.max(...there.map((entry) => entry.box.x + entry.box.w));
  const bottom = Math.max(...there.map((entry) => entry.box.y + entry.box.h));
  // Everything in that place, what is moving included, to read the gap they keep between them.
  const kept = childrenOf(items, holder.id).flatMap((child) => {
    const box = slotOf(child, slots) === slot ? world.boxOf(child) : undefined;
    return box ? [box] : [];
  });
  // Half the gap the others keep: how far past the first or the last a line sits, so it is in the gap and not on the thing. A little, when nothing shows a gap.
  const spare = (start: "x" | "y", length: "w" | "h") => {
    const gaps = kept.slice(1).map((box, i) => box[start] - ((kept[i] as Box)[start] + (kept[i] as Box)[length]));
    const gap = Math.min(...gaps.filter((between) => between > 0));
    return (Number.isFinite(gap) ? gap : 8) / 2;
  };
  // Halfway between its neighbors, or half a gap out from the one it goes first or last beside.
  const at = (start: "x" | "y", length: "w" | "h") => (before && next ? (before.box[start] + before.box[length] + next.box[start]) / 2 : next ? next.box[start] - spare(start, length) : before ? before.box[start] + before.box[length] + spare(start, length) : 0);
  const line = row ? { x: at("x", "w"), y: top, w: 0, h: bottom - top } : { x: left, y: at("y", "h"), w: right - left, h: 0 };
  return { place: next ? { ...place, before: next.child.id } : place, line };
}
