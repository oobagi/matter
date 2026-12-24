/** What can be done to a list of items. Pure: every function returns a new list. */
import { headTrim } from "../../shared/arrow-look.ts";
import { DEFAULTS, endItem, endPoint, endSide, isBox, newId, parentOf, type ArrowEnd, type ArrowItem, type BoxItem, type FrameItem, type Item, type Line, type SectionItem } from "../../shared/board.ts";
import { route, type Place, type Route } from "../../shared/connector.ts";
import { contains, hasPoint, resizeRect, round, scaleInto, union, type Handle, type Point, type Rect, type ResizeOptions, type Size } from "../../shared/geometry.ts";
import { groupItems, insideGroup, withMembers } from "../../shared/groups.ts";
import { deepOrder, isHeld } from "../../shared/tree.ts";

/**
 * The size of an item that sizes itself, as last seen on screen. For one
 * that something else holds, `x` and `y` say where it was seen on the board
 * as well: what holds it lays it out, so the file has no place for it.
 */
export type Measure = (id: string) => (Size & Partial<Point>) | undefined;

const NOWHERE: Rect = { x: 0, y: 0, w: 0, h: 0 };

/** False for something held that has not been seen on screen: it has no box to speak of yet. */
export function hasPlace(item: BoxItem, measure: Measure): boolean {
  return parentOf(item) === undefined || measure(item.id)?.x !== undefined;
}

const FALLBACK: Readonly<Record<BoxItem["type"], Size>> = {
  note: { w: DEFAULTS.note.w, h: DEFAULTS.note.h },
  shape: { w: DEFAULTS.shape.w, h: DEFAULTS.shape.h },
  text: { w: 80, h: 28 },
  image: { w: DEFAULTS.image.w, h: 240 },
  section: { w: DEFAULTS.section.w, h: DEFAULTS.section.h },
  frame: { w: DEFAULTS.frame.w, h: DEFAULTS.frame.h },
  component: { w: 120, h: 40 },
};

/** The box an item takes up in the world. A size the file leaves out comes from the screen. */
export function boundsOf(item: BoxItem, measure: Measure): Rect {
  const seen = measure(item.id);
  if (parentOf(item) !== undefined) return seen?.x !== undefined && seen.y !== undefined ? { x: seen.x, y: seen.y, w: seen.w, h: seen.h } : NOWHERE;
  const fallback = FALLBACK[item.type];
  const w = ("w" in item ? item.w : undefined) ?? seen?.w ?? fallback.w;
  let h = ("h" in item ? item.h : undefined) ?? seen?.h ?? fallback.h;
  // A note grows to fit its words, and so does a shape, so its `h` is the least it can be.
  if ((item.type === "note" || item.type === "shape") && seen) h = Math.max(h, seen.h);
  if ((item.type === "text" || (item.type === "image" && item.h === undefined)) && seen) h = seen.h;
  return { x: item.x, y: item.y, w, h };
}

/** What an arrow attaches to: everything with a box but a section and a frame, which are places to draw in. Over one of those, and over empty board, an end is left where it is put. */
export const ATTACHES: ReadonlySet<Item["type"]> = new Set(["note", "text", "image", "component", "shape"]);

/** How far short of a box an arrow attached to it stops. */
export const ARROW_GAP = 8;
/** How far a line in right angles runs straight out of a side before it may turn, and how round its corners are. */
export const ARROW_STUB = 24;
export const ARROW_RADIUS = 12;

/** Looks a box up by id. */
export type FindBox = (id: string) => BoxItem | undefined;

export function boxFinder(items: readonly Item[]): FindBox {
  const boxes = new Map(items.filter(isBox).map((item) => [item.id, item]));
  return (id) => boxes.get(id);
}

/** What of an arrow says where its line runs. Only its ends are needed: the rest is how an arrow is drawn when it says nothing. */
export type Drawn = Pick<ArrowItem, "from" | "to"> & Partial<Pick<ArrowItem, "bend" | "fromHead" | "toHead" | "thickness">> & { line?: Line };

/** The line an arrow draws, or nothing when an end is missing or the two ends meet. */
export function arrowRoute(arrow: Drawn, find: FindBox, measure: Measure): Route | undefined {
  const place = (end: ArrowEnd): Place | undefined => {
    const point = endPoint(end);
    if (point) return point;
    const item = find(endItem(end) as string);
    if (!item || !hasPlace(item, measure)) return undefined;
    const side = endSide(end);
    return { rect: boundsOf(item, measure), ...(item.type === "shape" ? { kind: item.shape } : {}), ...(side ? { side } : {}) };
  };
  const from = place(arrow.from);
  const to = place(arrow.to);
  if (!from || !to) return undefined;
  const thickness = arrow.thickness ?? "regular";
  return route(from, to, {
    line: arrow.line ?? "straight",
    ...(arrow.bend ? { bend: arrow.bend } : {}),
    gap: ARROW_GAP,
    stub: ARROW_STUB,
    radius: ARROW_RADIUS,
    trimStart: headTrim(arrow.fromHead ?? DEFAULTS.arrow.fromHead, thickness),
    trimEnd: headTrim(arrow.toHead ?? DEFAULTS.arrow.toHead, thickness),
  });
}

/** The two ends of the line an arrow draws. */
export function arrowPath(arrow: Drawn, find: FindBox, measure: Measure): { start: Point; end: Point } | undefined {
  const line = arrowRoute(arrow, find, measure);
  return line ? { start: line.start, end: line.end } : undefined;
}

/** The box around a line. */
export function boundsOfLine(line: Route): Rect {
  const points = [line.start, line.end, ...line.flat];
  const left = Math.min(...points.map((point) => point.x));
  const top = Math.min(...points.map((point) => point.y));
  return { x: left, y: top, w: Math.max(...points.map((point) => point.x)) - left, h: Math.max(...points.map((point) => point.y)) - top };
}

/** The box around `items`. An arrow counts by the line it draws among `all` the items on the board, and a group by what is in it there. */
export function boundsOfAll(items: readonly Item[], measure: Measure, all: readonly Item[] = items): Rect | undefined {
  const find = boxFinder(all);
  const rects = (item: Item): Rect[] => {
    if (isBox(item)) return hasPlace(item, measure) ? [boundsOf(item, measure)] : [];
    if (item.type === "group") {
      const inside = insideGroup(all, item.id);
      return all.filter((other) => other.type !== "group" && inside.has(other.id)).flatMap(rects);
    }
    const line = arrowRoute(item, find, measure);
    return line ? [boundsOfLine(line)] : [];
  };
  return union(items.flatMap(rects));
}

/** True for what is lined up, spaced and counted as one thing: a box on the board itself, or a group. */
export function isUnit(item: Item): boolean {
  return item.type === "group" || (isBox(item) && !isHeld(item));
}

/** A section or a frame: a place on the board that holds whatever lies wholly inside it. */
export type Holder = SectionItem | FrameItem;

export function isHolder(item: Item): item is Holder {
  return item.type === "section" || item.type === "frame";
}

/** What holds what, and the paint order that follows from it, for the board they were last worked out for. */
let known: { items: readonly Item[]; measure: Measure; holders?: Map<string, string | null>; order?: Item[] } | undefined;

function knownFor(items: readonly Item[], measure: Measure): NonNullable<typeof known> {
  if (known?.items !== items || known.measure !== measure) known = { items, measure };
  return known;
}

/** A size on the screen changed, so what lies wholly inside what may have. */
export function forgetHolders(): void {
  known = undefined;
}

/**
 * What each loose thing on the board is in: the smallest section or frame
 * that wholly holds it, or null for the board itself. A connector counts by
 * the line it draws, and a group by the box around what is in it. What
 * something holds by name is not among these.
 *
 * What is in a group stays in it. It is in a section or a frame only when
 * that one is in the group too, and otherwise in the group itself. So a
 * group is one thing in the place it is in, and what a grouped section
 * holds is still painted over the section.
 */
export function holdersOf(items: readonly Item[], measure: Measure): ReadonlyMap<string, string | null> {
  const kept = knownFor(items, measure);
  if (kept.holders) return kept.holders;
  const at = new Map(items.map((item, index) => [item.id, index]));
  const place = (item: Item) => at.get(item.id) ?? 0;
  const byId = new Map(items.map((item) => [item.id, item]));
  const holders = items
    .filter(isHolder)
    .map((item) => ({ item, rect: boundsOf(item, measure) }))
    // Smallest first, so the first one found to hold a thing is the innermost. Of two the same size, the one in front.
    .toSorted((a, b) => a.rect.w * a.rect.h - b.rect.w * b.rect.h || place(b.item) - place(a.item));
  const find = boxFinder(items);
  const members = new Map<string, Item[]>();
  for (const item of items) {
    if (item.group === undefined || isHeld(item)) continue;
    const list = members.get(item.group);
    if (list) list.push(item);
    else members.set(item.group, [item]);
  }
  const rects = new Map<string, Rect | undefined>();
  const rectOf = (item: Item): Rect | undefined => {
    if (rects.has(item.id)) return rects.get(item.id);
    // Set first, so a group that a broken file puts inside itself ends there.
    rects.set(item.id, undefined);
    let rect: Rect | undefined;
    if (isBox(item)) rect = boundsOf(item, measure);
    else if (item.type === "group") rect = union((members.get(item.id) ?? []).flatMap((member) => rectOf(member) ?? []));
    else {
      const line = arrowRoute(item, find, measure);
      rect = line && boundsOfLine(line);
    }
    rects.set(item.id, rect);
    return rect;
  };
  /** The group a thing says it is in, when that is a group on the board. */
  const groupOf = (item: Item): string | undefined => (item.group !== undefined && byId.get(item.group)?.type === "group" ? item.group : undefined);
  const out = new Map<string, string | null>();
  /** The groups a section or a frame is inside: the ones it is in itself, and the ones whatever holds it is inside. */
  const around = new Map<string, ReadonlySet<string>>();
  const aroundOf = (holder: Holder): ReadonlySet<string> => {
    const found = around.get(holder.id);
    if (found) return found;
    const all = new Set<string>();
    around.set(holder.id, all);
    for (let group = groupOf(holder); group !== undefined && !all.has(group); group = groupOf(byId.get(group) as Item)) all.add(group);
    const up = byId.get(parentFor(holder) ?? "");
    if (up && isHolder(up)) for (const group of aroundOf(up)) all.add(group);
    return all;
  };
  const parentFor = (item: Item): string | null => {
    const found = out.get(item.id);
    if (found !== undefined) return found;
    const own = groupOf(item);
    let parent: string | null = own ?? null;
    const rect = rectOf(item);
    if (rect) {
      const area = rect.w * rect.h;
      for (const holder of holders) {
        if (holder.item.id === item.id || !contains(holder.rect, rect)) continue;
        // Two holders of one size and place: the one behind holds the other, never both ways.
        if (isHolder(item) && holder.rect.w * holder.rect.h === area && place(holder.item) > place(item)) continue;
        const groups = own !== undefined || item.type === "group" ? aroundOf(holder.item) : undefined;
        // A group is never in something that is in the group.
        if (item.type === "group" && groups?.has(item.id)) continue;
        if (own !== undefined && !groups?.has(own)) continue;
        parent = holder.item.id;
        break;
      }
    }
    out.set(item.id, parent);
    return parent;
  };
  for (const item of items) if (!isHeld(item)) parentFor(item);
  kept.holders = out;
  return out;
}

/**
 * Everything loose on the board, back to front, connectors among the rest.
 * The order of the file is the order of the paint between things in one
 * place: on the board itself, or in one section or frame. What a section or
 * a frame holds is painted right over it, whichever of them is older, so
 * nothing put in one is ever under it. What something holds by name is
 * drawn inside that, and is not among these.
 */
export function paintOrder(items: readonly Item[], measure: Measure): readonly Item[] {
  const kept = knownFor(items, measure);
  if (kept.order) return kept.order;
  const holders = holdersOf(items, measure);
  const within = new Map<string | null, Item[]>();
  for (const item of items) {
    if (isHeld(item)) continue;
    const parent = holders.get(item.id) ?? null;
    const list = within.get(parent);
    if (list) list.push(item);
    else within.set(parent, [item]);
  }
  const out: Item[] = [];
  const paint = (parent: string | null) => {
    for (const item of within.get(parent) ?? []) {
      // A group paints nothing itself: what is in it is painted at the group's place.
      if (item.type !== "group") out.push(item);
      if (isHolder(item) || item.type === "group") paint(item.id);
    }
  };
  paint(null);
  kept.order = out;
  return out;
}

/**
 * `ids` in a new group with the id `id`, painted where the one of them
 * furthest forward was: the group's line goes right after whatever is beside
 * it now and was painted before that one. So a thing on a section is still
 * over the section once it is grouped with something beside the section.
 * Hands back the list it was given when they cannot be grouped.
 */
export function groupInPlace(items: Item[], ids: readonly string[], id: string, measure: Measure): Item[] {
  const made = groupItems(items, ids, id);
  if (made === items) return items;
  const painted = new Map(paintOrder(items, measure).map((item, index) => [item.id, index]));
  const frontOf = (members: Iterable<string>) => Math.max(-1, ...[...members].map((member) => painted.get(member) ?? -1));
  const inside = insideGroup(made, id);
  const front = frontOf(inside);
  const holders = holdersOf(made, measure);
  const level = holders.get(id) ?? null;
  const beside = made.filter((item) => item.id !== id && !isHeld(item) && !inside.has(item.id) && (holders.get(item.id) ?? null) === level);
  const behind = beside.findLast((item) => (item.type === "group" ? frontOf(insideGroup(made, item.id)) : (painted.get(item.id) ?? -1)) < front);
  const ahead = beside[behind ? beside.indexOf(behind) + 1 : 0];
  const at = (item: Item | undefined) => (item ? made.indexOf(item) : -1);
  const line = made.findIndex((item) => item.id === id);
  // Already there: after the one behind it, and before the next one beside it.
  if (line > at(behind) && (!ahead || line < at(ahead))) return made;
  const moving = made.filter((item) => item.id === id || inside.has(item.id));
  const rest = made.filter((item) => item.id !== id && !inside.has(item.id));
  const to = behind ? rest.indexOf(behind) + 1 : 0;
  return [...rest.slice(0, to), ...moving, ...rest.slice(to)];
}

/** The kinds of item a tool puts down with a click. */
export type PutType = "note" | "text" | "shape" | "section" | "image";

/** How tall a line of text of the usual size is, which is all the size a new text has. */
const TEXT_LINE = 28;

/**
 * Where a click at `point` puts a new item of its usual size: its footprint.
 * The middle of it is under the pointer. A text starts at the pointer and
 * has no width until it has words, so its box is one line tall and nothing wide.
 */
export function footprint(type: PutType, point: Point): Rect {
  if (type === "text") return { x: Math.round(point.x), y: Math.round(point.y - TEXT_LINE / 2), w: 0, h: TEXT_LINE };
  const { w, h } = DEFAULTS[type];
  return { x: Math.round(point.x - w / 2), y: Math.round(point.y - h / 2), w, h };
}

/** Everything with a box, back to front: each thing on the board itself, and after it what it holds, the deepest last. */
export function everyBox(items: readonly Item[], measure: Measure): BoxItem[] {
  return deepOrder(items, paintOrder(items, measure).filter(isBox));
}

/** The front-most box under a world point: of what is held, the deepest. */
export function itemAt(items: readonly Item[], measure: Measure, point: { x: number; y: number }): BoxItem | undefined {
  return everyBox(items, measure).findLast((item) => hasPlace(item, measure) && hasPoint(boundsOf(item, measure), point));
}

/**
 * Everything that moves when `ids` are dragged: the items themselves, what
 * is in a group among them, plus whatever sits wholly inside a section or
 * frame among those. An arrow goes along when each of its ends does: an end
 * left at a point inside one of those sections or frames, or an end
 * attached to something that is moving.
 */
export function withCarried(items: readonly Item[], ids: readonly string[], measure: Measure): Set<string> {
  const moving = withMembers(items, ids);
  const holders = items.filter((item): item is BoxItem => moving.has(item.id) && (item.type === "section" || item.type === "frame")).map((holder) => boundsOf(holder, measure));
  for (const outer of holders) {
    for (const item of items) {
      // What something else holds goes wherever that goes, and is never moved by itself.
      if (isBox(item) && !isHeld(item) && !moving.has(item.id) && contains(outer, boundsOf(item, measure))) moving.add(item.id);
    }
  }
  if (holders.length === 0) return moving;
  const goesAlong = (end: ArrowEnd) => {
    const point = endPoint(end);
    return point ? holders.some((outer) => hasPoint(outer, point)) : moving.has(endItem(end) as string);
  };
  for (const item of items) {
    if (item.type !== "arrow" || moving.has(item.id)) continue;
    const loose = endPoint(item.from) !== undefined || endPoint(item.to) !== undefined;
    if (loose && goesAlong(item.from) && goesAlong(item.to)) moving.add(item.id);
  }
  return moving;
}

/** An item moved by (dx, dy). An arrow moves only the ends left at a point: an attached end follows its item. */
function shifted<T extends Item>(item: T, from: Item, dx: number, dy: number): T {
  // Something held has no place of its own to change.
  if (isHeld(item)) return item;
  if (isBox(item) && isBox(from)) return { ...item, x: Math.round(from.x + dx), y: Math.round(from.y + dy) };
  if (item.type !== "arrow" || from.type !== "arrow") return item;
  const end = (now: ArrowEnd, was: ArrowEnd): ArrowEnd => {
    const at = endPoint(was);
    return at && endPoint(now) ? { x: Math.round(at.x + dx), y: Math.round(at.y + dy) } : now;
  };
  return { ...item, from: end(item.from, from.from), to: end(item.to, from.to) };
}

/** A run of an elbow that was put somewhere by hand, moved by (dx, dy). */
function shiftedBend(bend: NonNullable<ArrowItem["bend"]>, dx: number, dy: number): NonNullable<ArrowItem["bend"]> {
  return "x" in bend ? { x: Math.round(bend.x + dx) } : { y: Math.round(bend.y + dy) };
}

export function moveBy(items: readonly Item[], origin: readonly Item[], ids: ReadonlySet<string>, dx: number, dy: number): Item[] {
  const start = new Map(origin.map((item) => [item.id, item]));
  return items.map((item) => {
    const from = start.get(item.id);
    if (!from) return item;
    const next = ids.has(item.id) ? shifted(item, from, dx, dy) : item;
    if (next.type !== "arrow" || from.type !== "arrow" || !from.bend) return next;
    // A run put somewhere by hand stays there, unless all of the arrow moves: then it goes too.
    const goes = (end: ArrowEnd) => ids.has(endItem(end) ?? item.id);
    return goes(from.from) && goes(from.to) ? { ...next, bend: shiftedBend(from.bend, dx, dy) } : next;
  });
}

/** True for a picture, which keeps its shape. An empty image has none to keep. */
function hasShape(item: BoxItem | undefined): boolean {
  return item?.type === "image" && item.src !== undefined;
}

/** Which grips an item offers. Text only gets wider; a picture keeps its shape. */
export function handlesFor(selected: readonly BoxItem[]): readonly Handle[] {
  // Something held is as large as what holds it makes it.
  if (selected.length === 0 || selected.some(isHeld)) return [];
  if (selected.length > 1) return ["nw", "ne", "se", "sw"];
  const type = selected[0]?.type;
  if (type === "text") return ["e", "w"];
  if (hasShape(selected[0])) return ["nw", "ne", "se", "sw"];
  return ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
}

const MIN_SIZE: Readonly<Record<BoxItem["type"], Size>> = {
  note: { w: 80, h: 48 },
  shape: { w: 40, h: 32 },
  text: { w: 40, h: 1 },
  image: { w: 24, h: 24 },
  section: { w: 120, h: 80 },
  frame: { w: 120, h: 120 },
  component: { w: 16, h: 16 },
};

function sized(item: BoxItem, box: Rect, handle: Handle): BoxItem {
  const { x, y, w, h } = round(box);
  switch (item.type) {
    case "text":
      return { ...item, x, y: item.y, w };
    case "component": {
      // A side grip sets only its own direction, so the other keeps following the component.
      const sideways = handle.includes("e") || handle.includes("w");
      const upright = handle.includes("n") || handle.includes("s");
      return { ...item, x, y, ...(sideways ? { w } : {}), ...(upright ? { h } : {}) };
    }
    default:
      return { ...item, x, y, w, h };
  }
}

/** The boxes a resize of `ids` sizes: those among them, and the ones in a group among them. */
function resized(origin: readonly Item[], ids: readonly string[]): BoxItem[] {
  const all = withMembers(origin, ids);
  return origin.filter((item): item is BoxItem => isBox(item) && all.has(item.id));
}

/** The box a resize of `ids` starts from, and the limits it keeps to. One item has its own; several, or a group, keep their shape. */
export function resizeStart(origin: readonly Item[], ids: readonly string[], measure: Measure): { from: Rect; options: ResizeOptions } | undefined {
  const start = resized(origin, ids);
  const only = start.length === 1 ? start[0] : undefined;
  if (only) {
    const min = MIN_SIZE[only.type];
    return { from: boundsOf(only, measure), options: { minW: min.w, minH: min.h, keepAspect: hasShape(only) } };
  }
  const from = union(start.map((item) => boundsOf(item, measure)));
  return from ? { from, options: { minW: 24, minH: 24, keepAspect: true } } : undefined;
}

/** Drag one grip of the selection by (dx, dy), measured from where the drag began. */
export function resizeItems(items: readonly Item[], origin: readonly Item[], ids: readonly string[], handle: Handle, dx: number, dy: number, measure: Measure): Item[] {
  const start = resized(origin, ids);
  const begin = resizeStart(origin, ids, measure);
  if (!begin) return [...items];
  const { from, options } = begin;
  const next = new Map<string, BoxItem>();

  if (start.length === 1) {
    const item = start[0] as BoxItem;
    next.set(item.id, sized(item, resizeRect(from, handle, dx, dy, options), handle));
  } else {
    const to = resizeRect(from, handle, dx, dy, options);
    for (const item of start) {
      const box = round(scaleInto(boundsOf(item, measure), from, to));
      const keepsW = "w" in item && item.w !== undefined;
      const keepsH = "h" in item && item.h !== undefined;
      next.set(item.id, { ...item, x: box.x, y: box.y, ...(keepsW ? { w: Math.max(1, box.w) } : {}), ...(keepsH ? { h: Math.max(1, box.h) } : {}) } as BoxItem);
    }
  }
  return items.map((item) => next.get(item.id) ?? item);
}

/** True when an end is attached to one of `ids`. */
function attachedTo(end: ArrowEnd, ids: ReadonlySet<string>): boolean {
  const id = endItem(end);
  return id !== undefined && ids.has(id);
}

/** Remove items, any arrow left attached to something that is gone, and any link to a frame that is. */
export function removeItems(items: readonly Item[], ids: ReadonlySet<string>): Item[] {
  return items
    .filter((item) => !ids.has(item.id) && !(item.type === "arrow" && (attachedTo(item.from, ids) || attachedTo(item.to, ids))))
    .map((item) => {
      if (item.type !== "component" || item.link === undefined || !ids.has(item.link)) return item;
      const { link: _link, ...rest } = item;
      return rest;
    });
}

/** Copies of items, and which item each was made from, by the copy's id. */
export interface Clones {
  copies: Item[];
  from: Map<string, string>;
}

/**
 * Copies of `source` with new ids, moved by (dx, dy). An arrow is copied only
 * when everything it is attached to is, and then joins the copies. Its ends
 * left at a point move with the rest. A copy of something held is held by
 * the copy of what held it, or by the same thing when that was not copied,
 * and a link goes to the copy of its frame in the same way.
 */
export function cloneWithIds(source: readonly Item[], taken: ReadonlySet<string>, dx: number, dy: number): Clones {
  const used = new Set(taken);
  const ids = new Map<string, string>();
  for (const item of source) {
    const id = newId(item.type, used);
    used.add(id);
    ids.set(item.id, id);
  }
  const copies: Item[] = [];
  const from = new Map<string, string>();
  // A copy is in the copy of the group it was in, or in the same group when that was not copied.
  const regroup = (item: Item) => (item.group === undefined ? {} : { group: ids.get(item.group) ?? item.group });
  for (const item of source) {
    const id = ids.get(item.id) as string;
    if (item.type === "group") copies.push({ ...item, id, ...regroup(item) });
    else if (item.type === "arrow") {
      const end = (was: ArrowEnd): ArrowEnd | undefined => {
        const at = endPoint(was);
        if (at) return { x: Math.round(at.x + dx), y: Math.round(at.y + dy) };
        const to = ids.get(endItem(was) as string);
        const side = endSide(was);
        return to === undefined ? undefined : side ? { item: to, side } : to;
      };
      const start = end(item.from);
      const to = end(item.to);
      if (!start || !to) continue;
      copies.push({ ...item, id, from: start, to, ...(item.bend ? { bend: shiftedBend(item.bend, dx, dy) } : {}), ...regroup(item) } satisfies ArrowItem);
    } else if (item.type === "component") {
      const link = item.link === undefined ? {} : { link: ids.get(item.link) ?? item.link };
      if (item.parent !== undefined) copies.push({ ...item, ...link, id, parent: ids.get(item.parent) ?? item.parent });
      else copies.push({ ...item, ...link, id, x: Math.round(item.x + dx), y: Math.round(item.y + dy), ...regroup(item) });
    } else copies.push({ ...item, id, x: Math.round(item.x + dx), y: Math.round(item.y + dy), ...regroup(item) });
    from.set(id, item.id);
  }
  return { copies, from };
}

export function cloneItems(source: readonly Item[], taken: ReadonlySet<string>, dx: number, dy: number): Item[] {
  return cloneWithIds(source, taken, dx, dy).copies;
}

/** The items to copy for a selection: the chosen ones, and the arrows that join two of them. */
export function copyable(items: readonly Item[], ids: ReadonlySet<string>): Item[] {
  return items.filter((item) => ids.has(item.id) || (item.type === "arrow" && attachedTo(item.from, ids) && attachedTo(item.to, ids)));
}

export function reorder(items: readonly Item[], ids: ReadonlySet<string>, to: "front" | "back"): Item[] {
  const chosen = items.filter((item) => ids.has(item.id));
  const rest = items.filter((item) => !ids.has(item.id));
  return to === "front" ? [...rest, ...chosen] : [...chosen, ...rest];
}

export type AlignTo = "left" | "center" | "right" | "top" | "middle" | "bottom";

/** Move each of `moves` and, for a section or frame, what it holds that is not being moved on its own. */
function moveEach(items: readonly Item[], moves: ReadonlyMap<string, Point>, measure: Measure): Item[] {
  const by = new Map(moves);
  for (const [id, move] of moves) {
    for (const carried of withCarried(items, [id], measure)) if (!by.has(carried)) by.set(carried, move);
  }
  return items.map((item) => {
    const move = by.get(item.id);
    return move && (move.x !== 0 || move.y !== 0) ? shifted(item, item, move.x, move.y) : item;
  });
}

/** The chosen things that are lined up and spaced, each with its box. A group is one of them, with the box around what is in it. */
function unitsOf(items: readonly Item[], ids: ReadonlySet<string>, measure: Measure): { id: string; box: Rect }[] {
  return items.flatMap((item) => {
    const box = ids.has(item.id) && isUnit(item) ? boundsOfAll([item], measure, items) : undefined;
    return box ? [{ id: item.id, box }] : [];
  });
}

/** Line the chosen things up along one edge or the middle of the box around them all. */
export function alignItems(items: readonly Item[], ids: ReadonlySet<string>, to: AlignTo, measure: Measure): Item[] {
  const chosen = unitsOf(items, ids, measure);
  const around = union(chosen.map((unit) => unit.box));
  if (!around || chosen.length < 2) return [...items];
  const moves = new Map<string, Point>();
  for (const item of chosen) {
    const box = item.box;
    const dx = to === "left" ? around.x - box.x : to === "center" ? around.x + around.w / 2 - (box.x + box.w / 2) : to === "right" ? around.x + around.w - (box.x + box.w) : 0;
    const dy = to === "top" ? around.y - box.y : to === "middle" ? around.y + around.h / 2 - (box.y + box.h / 2) : to === "bottom" ? around.y + around.h - (box.y + box.h) : 0;
    moves.set(item.id, { x: Math.round(dx), y: Math.round(dy) });
  }
  return moveEach(items, moves, measure);
}

/** Space three or more chosen things evenly along an axis. The first and the last stay where they are. */
export function distributeItems(items: readonly Item[], ids: ReadonlySet<string>, axis: "x" | "y", measure: Measure): Item[] {
  const length = axis === "x" ? "w" : "h";
  const chosen = unitsOf(items, ids, measure).toSorted((a, b) => a.box[axis] - b.box[axis] || a.box[axis] + a.box[length] - (b.box[axis] + b.box[length]));
  const first = chosen[0];
  const last = chosen.at(-1);
  if (!first || !last || chosen.length < 3) return [...items];
  const taken = chosen.reduce((sum, entry) => sum + entry.box[length], 0);
  const gap = (last.box[axis] + last.box[length] - first.box[axis] - taken) / (chosen.length - 1);
  const moves = new Map<string, Point>();
  let at = first.box[axis];
  for (const entry of chosen) {
    const by = Math.round(at - entry.box[axis]);
    moves.set(entry.id, axis === "x" ? { x: by, y: 0 } : { x: 0, y: by });
    at += entry.box[length] + gap;
  }
  return moveEach(items, moves, measure);
}
