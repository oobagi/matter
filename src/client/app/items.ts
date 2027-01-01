/** What can be done to a list of items. Pure: every function returns a new list. */
import { headTrim } from "../../shared/arrow-look.ts";
import { DEFAULTS, endItem, endPoint, endSide, isBox, isJoined, itemsById, newId,parentOf, type ArrowEnd, type ArrowItem, type BoxItem, type FrameItem, type Item, type Line, type SectionItem } from "../../shared/board.ts";
import { route, type Place, type Route } from "../../shared/connector.ts";
import { contains, hasPoint, intersects, resizeRect, round, scaleInto, union, type Handle, type Point, type Rect, type ResizeOptions, type Size } from "../../shared/geometry.ts";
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
  const byId = itemsById(items);
  return (id) => {
    const item = byId.get(id);
    return item && isBox(item) ? item : undefined;
  };
}

/** What of an arrow says where its line runs. Only its ends are needed: the rest is how an arrow is drawn when it says nothing. */
export type Drawn = Pick<ArrowItem, "from" | "to"> & Partial<Pick<ArrowItem, "bend" | "fromHead" | "toHead" | "thickness">> & { line?: Line };

/** Where the two ends of an arrow are: all of the board that its line goes by. */
export interface Ends {
  from: Place;
  to: Place;
}

/** Where an arrow's ends are now, or nothing when one is missing. */
export function arrowEnds(arrow: Pick<ArrowItem, "from" | "to">, find: FindBox, measure: Measure): Ends | undefined {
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
  return from && to ? { from, to } : undefined;
}

function samePlace(a: Place, b: Place): boolean {
  if (!("rect" in a) || !("rect" in b)) return !("rect" in a) && !("rect" in b) && a.x === b.x && a.y === b.y;
  return a.rect.x === b.rect.x && a.rect.y === b.rect.y && a.rect.w === b.rect.w && a.rect.h === b.rect.h && a.kind === b.kind && a.side === b.side;
}

/** True when both ends are where they were, so the line between them is the same line. */
export function sameEnds(a: Ends | undefined, b: Ends | undefined): boolean {
  return a === b || (a !== undefined && b !== undefined && samePlace(a.from, b.from) && samePlace(a.to, b.to));
}

/**
 * Where one arrow's ends are, asked for at every change of the store. The answer is the very same object for as long
 * as the ends are where they were, so a drag draws again only the arrows that are attached to what it moves. `measured`
 * is the store's count of sizes read from the screen: while it and the items stand, nothing is looked up at all.
 */
export function endsKeeper(): (arrow: Pick<ArrowItem, "from" | "to">, items: readonly Item[], measured: number, measure: Measure) => Ends | undefined {
  let last: { from: ArrowEnd; to: ArrowEnd; items: readonly Item[]; measured: number; ends: Ends | undefined } | undefined;
  return (arrow, items, measured, measure) => {
    if (last && last.items === items && last.measured === measured && last.from === arrow.from && last.to === arrow.to) return last.ends;
    const now = arrowEnds(arrow, boxFinder(items), measure);
    last = { from: arrow.from, to: arrow.to, items, measured, ends: last && sameEnds(last.ends, now) ? last.ends : now };
    return last.ends;
  };
}

/** The line an arrow draws, or nothing when an end is missing or the two ends meet. */
export function arrowRoute(arrow: Drawn, find: FindBox, measure: Measure): Route | undefined {
  return routeBetween(arrow, arrowEnds(arrow, find, measure));
}

/** The line an arrow draws between ends that are known already. */
export function routeBetween(arrow: Omit<Drawn, "from" | "to">, ends: Ends | undefined): Route | undefined {
  if (!ends) return undefined;
  const thickness = arrow.thickness ?? "regular";
  return route(ends.from, ends.to, {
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

/** A section or a frame: a place on the board that things are in. */
export type Holder = SectionItem | FrameItem;

export function isHolder(item: Item): item is Holder {
  return item.type === "section" || item.type === "frame";
}

/** What holds what, and the paint order that follows from it, for the board they were last worked out for. */
let known: { items: readonly Item[]; measure: Measure; holders?: Map<string, string | null>; kids?: Map<string | null, Item[]>; order?: Item[]; boxes?: readonly BoxItem[]; locked?: ReadonlySet<string>; unseen?: ReadonlySet<string> } | undefined;

function knownFor(items: readonly Item[], measure: Measure): NonNullable<typeof known> {
  if (known?.items !== items || known.measure !== measure) known = { items, measure };
  return known;
}

/** A size on the screen changed, so what lies wholly inside what may have, for the things that go by where they lie. */
export function forgetHolders(): void {
  known = undefined;
}

/** Finds the box of anything loose: a connector's is around the line it draws, and a group's around what is in it. */
export function rectFinder(items: readonly Item[], measure: Measure): (item: Item) => Rect | undefined {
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
  return rectOf;
}

/**
 * What each loose thing on the board is in: a section, a frame or a group,
 * or null for the board itself. What something holds by name is not among
 * these.
 *
 * A thing says which section or frame it is in with `in`, and nothing but a
 * deliberate act changes that: hanging over an edge does not. One that says
 * nothing, as on a board from before that was kept, is in the smallest
 * section or frame that wholly holds it, a connector counted by the line it
 * draws and a group by the box around what is in it. A connector attached at
 * both ends is in the innermost section or frame both of those are in.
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
  const byId = itemsById(items);
  const stated = items.some((item) => item.in !== undefined);
  const holders = items
    .filter(isHolder)
    .map((item) => ({ item, rect: boundsOf(item, measure) }))
    // Smallest first, so the first one found to hold a thing is the innermost. Of two the same size, the one in front.
    .toSorted((a, b) => a.rect.w * a.rect.h - b.rect.w * b.rect.h || place(b.item) - place(a.item));
  const rectOf = rectFinder(items, measure);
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
  /** True when a section or a frame can have this thing in it: a group is never in something that is in the group, and what is in a group only in what is in that group too. */
  const takes = (holder: Holder, item: Item, own: string | undefined): boolean => {
    if (own === undefined && item.type !== "group") return true;
    const groups = aroundOf(holder);
    return !(item.type === "group" && groups.has(item.id)) && (own === undefined || groups.has(own));
  };
  /** True when going up from a section or a frame, by what each says it is in, comes to `id`. */
  const saysIn = (holder: Item, id: string): boolean => {
    const seen = new Set<string>();
    for (let up: Item | undefined = holder; up && typeof up.in === "string" && !seen.has(up.id); up = byId.get(up.in)) {
      if (up.in === id) return true;
      seen.add(up.id);
    }
    return false;
  };
  /** The sections and frames a thing is in, the innermost first. For something a page or a component holds, the ones the thing on the board around it is in, after the page itself. */
  const housesOf = (id: string): string[] => {
    const up: string[] = [];
    let item = byId.get(id);
    const seen = new Set<string>();
    while (item && isHeld(item) && !seen.has(item.id)) {
      seen.add(item.id);
      item = byId.get(item.parent);
    }
    if (!item) return up;
    if (isHeld(byId.get(id) as Item) && isHolder(item)) up.push(item.id);
    for (let parent = parentFor(item); parent !== null && !up.includes(parent); ) {
      const above = byId.get(parent);
      if (!above) break;
      if (isHolder(above)) up.push(parent);
      parent = parentFor(above);
    }
    return up;
  };
  const parentFor = (item: Item): string | null => {
    const found = out.get(item.id);
    if (found !== undefined) return found;
    const own = groupOf(item);
    let parent: string | null = own ?? null;
    if (item.type === "arrow" && isJoined(item)) {
      // Where both of its ends are: nothing that is moved near it changes that.
      const far = new Set(housesOf(endItem(item.to) as string));
      const both = housesOf(endItem(item.from) as string).find((id) => far.has(id));
      const holder = both === undefined ? undefined : byId.get(both);
      if (holder && isHolder(holder) && takes(holder, item, own)) parent = holder.id;
    } else if (item.in !== undefined) {
      const holder = item.in === null ? undefined : byId.get(item.in);
      if (holder && isHolder(holder) && holder.id !== item.id && takes(holder, item, own)) parent = holder.id;
    } else {
      const rect = rectOf(item);
      if (rect) {
        const area = rect.w * rect.h;
        for (const holder of holders) {
          if (holder.item.id === item.id || !contains(holder.rect, rect)) continue;
          // Two holders of one size and place: the one behind holds the other, never both ways.
          if (isHolder(item) && holder.rect.w * holder.rect.h === area && place(holder.item) > place(item)) continue;
          if (!takes(holder.item, item, own)) continue;
          // Never in something that says it is in this.
          if (stated && saysIn(holder.item, item.id)) continue;
          parent = holder.item.id;
          break;
        }
      }
    }
    out.set(item.id, parent);
    return parent;
  };
  for (const item of items) if (!isHeld(item)) parentFor(item);
  if (stated) {
    // A ring, which a file written by hand can make between what it says and where things lie, is broken at the thing that closes it.
    for (const item of items) {
      const seen = new Set([item.id]);
      for (let up = out.get(item.id) ?? null; up !== null; up = out.get(up) ?? null) {
        if (seen.has(up)) {
          if (up === item.id) out.set(item.id, groupOf(item) ?? null);
          break;
        }
        seen.add(up);
      }
    }
  }
  kept.holders = out;
  return out;
}

const NO_IDS: ReadonlySet<string> = new Set();

/** Everything that is `flag`, or is in something that is: what a section, a frame or a group holds, and what a page or a component holds by name. */
function flagged(items: readonly Item[], measure: Measure, flag: "locked" | "hidden"): ReadonlySet<string> {
  if (!items.some((item) => item[flag])) return NO_IDS;
  const holders = holdersOf(items, measure);
  const byId = itemsById(items);
  const found = new Map<string, boolean>();
  const has = (item: Item): boolean => {
    const seen = found.get(item.id);
    if (seen !== undefined) return seen;
    // Set first, so a ring in a broken file ends here.
    found.set(item.id, false);
    const up = byId.get(isHeld(item) ? item.parent : (holders.get(item.id) ?? ""));
    const result = item[flag] === true || (up !== undefined && has(up));
    found.set(item.id, result);
    return result;
  };
  return new Set(items.filter(has).map((item) => item.id));
}

/** What cannot be picked or moved on the board: everything locked, and everything in something locked. */
export function lockedIn(items: readonly Item[], measure: Measure): ReadonlySet<string> {
  const kept = knownFor(items, measure);
  kept.locked ??= flagged(items, measure, "locked");
  return kept.locked;
}

/**
 * What is not drawn: everything hidden, and everything in something hidden.
 * A connector attached to one of those has nothing to run to, so it is not
 * drawn either.
 */
export function unseenIn(items: readonly Item[], measure: Measure): ReadonlySet<string> {
  const kept = knownFor(items, measure);
  if (kept.unseen) return kept.unseen;
  const hidden = flagged(items, measure, "hidden");
  if (hidden.size === 0) return (kept.unseen = hidden);
  const unseen = new Set(hidden);
  for (const item of items) {
    if (item.type !== "arrow") continue;
    const ends = [endItem(item.from), endItem(item.to)];
    if (ends.some((end) => end !== undefined && hidden.has(end))) unseen.add(item.id);
  }
  return (kept.unseen = unseen);
}

/** `ids` without what is locked: what the pointer and the keys may move. */
export function unlocked(items: readonly Item[], ids: readonly string[], measure: Measure): string[] {
  const locked = lockedIn(items, measure);
  return locked.size === 0 ? [...ids] : ids.filter((id) => !locked.has(id));
}

/** The board without what is not drawn: what is put on the screen, shown in Preview and written as code. The list it was given, when nothing is hidden. */
export function drawnItems<T extends readonly Item[]>(items: T, measure: Measure): T | Item[] {
  const unseen = unseenIn(items, measure);
  return unseen.size === 0 ? items : items.filter((item) => !unseen.has(item.id));
}

/** `ids` with a flag set on each of them, or with it taken off when all of them had it. Hands back the list it was given when none of them is on the board. */
export function toggled(items: Item[], ids: Iterable<string>, flag: "locked" | "hidden"): Item[] {
  const chosen = new Set(ids);
  const picked = items.filter((item) => chosen.has(item.id));
  if (picked.length === 0) return items;
  const on = !picked.every((item) => item[flag] === true);
  return items.map((item) => {
    if (!chosen.has(item.id) || (item[flag] === true) === on) return item;
    const { [flag]: _was, ...rest } = item;
    return (on ? { ...rest, [flag]: true } : rest) as Item;
  });
}

/** True for a loose thing that says which section or frame it is in, or would: everything loose but a connector attached at both ends. */
export function keepsHouse(item: Item): boolean {
  return !isHeld(item) && !isJoined(item);
}

/**
 * The same board with every loose thing saying what it is in: the section
 * or frame it is in now, or none. This is done before anything on a board
 * is changed, so from then on only a deliberate act moves a thing from one
 * to another. Hands back the list it was given when all of them say.
 */
export function settled(items: Item[], measure: Measure): Item[] {
  if (!items.some((item) => item.in === undefined && keepsHouse(item))) return items;
  const holders = holdersOf(items, measure);
  const byId = new Map(items.map((item) => [item.id, item]));
  return items.map((item) => {
    if (item.in !== undefined || !keepsHouse(item)) return item;
    const parent = byId.get(holders.get(item.id) ?? "");
    return { ...item, in: parent && isHolder(parent) ? parent.id : null };
  });
}

/**
 * A board that was just changed, with every loose thing still saying what it
 * is in. One that the change left saying nothing is in what it was in on
 * `before`, the board from before the change, and a new one is placed by
 * where it lies. So a change that only moves or sizes a thing never moves it
 * from one section to another.
 */
export function keptIn(made: Item[], before: readonly Item[], measure: Measure): Item[] {
  if (!made.some((item) => item.in === undefined && keepsHouse(item))) return made;
  const holders = holdersOf(before, measure);
  const was = new Map(before.map((item) => [item.id, item]));
  const still = new Set(made.map((item) => item.id));
  const kept = made.map((item) => {
    // One that something held until now is new to the board, as far as this goes.
    if (item.in !== undefined || !keepsHouse(item) || !holders.has(item.id)) return item;
    const parent = was.get(holders.get(item.id) ?? "");
    return { ...item, in: parent && isHolder(parent) && still.has(parent.id) ? parent.id : null };
  });
  return settled(kept, measure);
}

/** What is straight in each section, frame and group, and under null on the board itself, back to front. */
export function kidsOf(items: readonly Item[], measure: Measure): ReadonlyMap<string | null, readonly Item[]> {
  const kept = knownFor(items, measure);
  if (kept.kids) return kept.kids;
  const holders = holdersOf(items, measure);
  const within = new Map<string | null, Item[]>();
  for (const item of items) {
    if (isHeld(item)) continue;
    const parent = holders.get(item.id) ?? null;
    const list = within.get(parent);
    if (list) list.push(item);
    else within.set(parent, [item]);
  }
  kept.kids = within;
  return within;
}

/** Everything loose that is in `ids` at any depth: what the sections, frames and groups among them hold, and what those hold. */
export function insideOf(items: readonly Item[], ids: Iterable<string>, measure: Measure): Set<string> {
  const kids = kidsOf(items, measure);
  const found = new Set<string>();
  const visit = (id: string) => {
    for (const child of kids.get(id) ?? []) {
      if (found.has(child.id)) continue;
      found.add(child.id);
      visit(child.id);
    }
  };
  for (const id of ids) visit(id);
  return found;
}

/** The sections, frames and groups a loose thing is in, the nearest first. */
export function aboveOf(items: readonly Item[], id: string, measure: Measure): string[] {
  const holders = holdersOf(items, measure);
  const up: string[] = [];
  for (let at = holders.get(id) ?? null; at !== null && !up.includes(at); at = holders.get(at) ?? null) up.push(at);
  return up;
}

/** The section or frame a thing is in, however far up: past the groups it is in, and for something a page or a component holds, from the thing on the board around it. The frame itself, for what a page holds. */
export function houseOf(items: readonly Item[], id: string, measure: Measure): Holder | undefined {
  const byId = new Map(items.map((item) => [item.id, item]));
  let item = byId.get(id);
  const seen = new Set<string>();
  while (item && isHeld(item) && !seen.has(item.id)) {
    seen.add(item.id);
    item = byId.get(item.parent);
    if (item && isHolder(item)) return item;
  }
  if (!item) return undefined;
  for (const up of aboveOf(items, item.id, measure)) {
    const above = byId.get(up);
    if (above && isHolder(above)) return above;
  }
  return undefined;
}

/**
 * `ids` put in `parent`: a section, a frame or a group, or null for the
 * board itself. Nothing moves on the board, and the order of the file stays.
 * In a section or a frame a thing is in the group that one is in, if any. A
 * connector attached at both ends is where its ends are, so only its group
 * is set. Hands back the list it was given when nothing can go there.
 */
export function putIn(items: Item[], ids: ReadonlySet<string>, parent: string | null, measure: Measure): Item[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const target = parent === null ? undefined : byId.get(parent);
  if (parent !== null && (!target || !(isHolder(target) || target.type === "group"))) return items;
  // Nothing goes into itself, or into what it holds.
  if (parent !== null && (ids.has(parent) || insideOf(items, ids, measure).has(parent))) return items;
  const holders = holdersOf(items, measure);
  let group: string | undefined;
  for (let up = parent; up !== null && group === undefined; up = holders.get(up) ?? null) if (byId.get(up)?.type === "group") group = up;
  const house = target && isHolder(target) ? target.id : null;
  let changed = false;
  const next = items.map((item) => {
    if (!ids.has(item.id) || isHeld(item)) return item;
    const joined = isJoined(item);
    // One that is there already is left as it is, though it may not say so yet.
    if (item.group === group && (joined || item.in === house || (item.in === undefined && (holders.get(item.id) ?? null) === parent))) return item;
    changed = true;
    const { group: _group, in: _in, ...rest } = item;
    return { ...rest, ...(group === undefined ? {} : { group }), ...(joined ? {} : { in: house }) } as Item;
  });
  return changed ? next : items;
}

/** The front-most section or frame under a point that a box of `size` fits in, or nothing. `skip` are the ones that cannot be it. */
export function holderAt(items: readonly Item[], point: Point, size: Size | undefined, measure: Measure, skip: ReadonlySet<string> = new Set()): Holder | undefined {
  return paintOrder(items, measure).findLast((item): item is Holder => {
    if (!isHolder(item) || skip.has(item.id)) return false;
    const room = boundsOf(item, measure);
    return hasPoint(room, point) && (!size || (size.w <= room.w && size.h <= room.h));
  });
}

/** The things among `ids` that are let go, or moved, as one each: loose, and not in something else that is going along. A connector attached at both ends is not one: it is where its ends are. */
function unitsAmong(items: readonly Item[], moving: ReadonlySet<string>, measure: Measure): Item[] {
  const holders = holdersOf(items, measure);
  return items.filter((item) => moving.has(item.id) && keepsHouse(item) && !moving.has(holders.get(item.id) ?? ""));
}

/** `ids` at the top of the place each is in: their lines go last in the file, in the order they had. */
function onTop(items: Item[], ids: ReadonlySet<string>): Item[] {
  return ids.size === 0 ? items : reorder(items, ids, "front");
}

/**
 * Let go of a drag of `ids` at `point`. Each thing goes into the front-most
 * section or frame under the pointer that it fits in, or onto the board, and
 * on top of what is there. One that stays in what it was in keeps its place
 * in the order. What is in a group stays in the group: it goes only into a
 * section or frame that is in the group too. Without `fitted`, as for a thing
 * just taken out of a layout, which made it the size it was, any section or
 * frame under the pointer will do.
 */
export function dropAt(items: Item[], ids: readonly string[], point: Point, measure: Measure, fitted = true): Item[] {
  const moving = withCarried(items, ids, measure);
  const holders = holdersOf(items, measure);
  const byId = new Map(items.map((item) => [item.id, item]));
  const rectOf = rectFinder(items, measure);
  const moves = new Map<string | null, Set<string>>();
  for (const unit of unitsAmong(items, moving, measure)) {
    const rect = rectOf(unit);
    const own = unit.group !== undefined && byId.get(unit.group)?.type === "group" ? unit.group : undefined;
    const outside = own === undefined ? undefined : new Set(items.filter((item) => isHolder(item) && !aboveOf(items, item.id, measure).includes(own)).map((item) => item.id));
    const under = holderAt(items, point, fitted ? rect : undefined, measure, outside ? new Set([...moving, ...outside]) : moving);
    const to = under?.id ?? own ?? null;
    if (to === (holders.get(unit.id) ?? null)) continue;
    const list = moves.get(to);
    if (list) list.add(unit.id);
    else moves.set(to, new Set([unit.id]));
  }
  let next = items;
  for (const [to, units] of moves) next = onTop(putIn(next, units, to, measure), units);
  return next;
}

/**
 * What sections do to the things around them once they are drawn, moved or
 * sized. A section takes in what it has come to cover wholly, of the things
 * beside it, on top of what it holds. With `letGo`, as after a resize, what
 * it held and no longer touches goes out to where the section is, on top
 * there. `before` is the board from before the move: only what the move
 * itself covered or uncovered changes hands, so a thing left over a section
 * on purpose stays out of it. Without it, all the section covers goes in.
 */
export function takenIn(items: Item[], sections: readonly string[], measure: Measure, before?: readonly Item[], letGo = false): Item[] {
  let next = items;
  const rectWas = before ? rectFinder(before, measure) : undefined;
  const was = new Map((before ?? []).map((item) => [item.id, item]));
  for (const id of sections) {
    const section = next.find((item) => item.id === id);
    if (!section || !isHolder(section)) continue;
    const room = boundsOf(section, measure);
    const old = was.get(id);
    const roomWas = old && isHolder(old) ? boundsOf(old, measure) : undefined;
    const rectOf = rectFinder(next, measure);
    const boxWas = (item: Item) => {
      const then = was.get(item.id);
      return then && rectWas ? rectWas(then) : undefined;
    };
    const parent = holdersOf(next, measure).get(id) ?? null;
    const kids = kidsOf(next, measure);
    const taken = new Set<string>();
    for (const beside of kids.get(parent) ?? []) {
      if (beside.id === id || !keepsHouse(beside)) continue;
      const box = rectOf(beside);
      if (!box || !contains(room, box) || (isHolder(beside) && box.w * box.h >= room.w * room.h)) continue;
      const boxBefore = boxWas(beside);
      if (roomWas && boxBefore && contains(roomWas, boxBefore)) continue;
      taken.add(beside.id);
    }
    const freed = new Set<string>();
    if (letGo) {
      for (const child of kids.get(id) ?? []) {
        if (!keepsHouse(child)) continue;
        const box = rectOf(child);
        if (!box || intersects(room, box)) continue;
        const boxBefore = boxWas(child);
        if (roomWas && boxBefore && !intersects(roomWas, boxBefore)) continue;
        freed.add(child.id);
      }
    }
    if (taken.size > 0) next = onTop(putIn(next, taken, id, measure), taken);
    if (freed.size > 0) next = onTop(putIn(next, freed, parent, measure), freed);
  }
  return next;
}

/**
 * What the arrow keys, a typed place and lining up do to what holds the
 * things they moved. `before` is the board from before the move and `ids`
 * what was moved. A thing leaves the section or frame it is in only when the
 * move took it wholly out, and then it is in the smallest one that wholly
 * holds it, or on the board. It goes into a section inside the place it is
 * in when the move took it wholly into that. Hanging over an edge changes
 * nothing. A section that was moved takes in what it came to cover.
 */
export function afterMove(items: Item[], before: readonly Item[], ids: readonly string[], measure: Measure): Item[] {
  const moving = withCarried(items, ids, measure);
  const units = unitsAmong(items, moving, measure);
  const holders = holdersOf(items, measure);
  const byId = new Map(items.map((item) => [item.id, item]));
  const was = new Map(before.map((item) => [item.id, item]));
  const rectOf = rectFinder(items, measure);
  const rectWas = rectFinder(before, measure);
  const places = items.filter((item): item is Holder => isHolder(item) && !moving.has(item.id)).map((item) => ({ item, room: boundsOf(item, measure) }));
  places.sort((a, b) => a.room.w * a.room.h - b.room.w * b.room.h);
  const moves = new Map<string | null, Set<string>>();
  for (const unit of units) {
    const box = rectOf(unit);
    const then = was.get(unit.id);
    const boxWas = then ? rectWas(then) : undefined;
    if (!box || !boxWas) continue;
    const parent = holders.get(unit.id) ?? null;
    const own = unit.group !== undefined && byId.get(unit.group)?.type === "group" ? unit.group : undefined;
    const allowed = (place: Holder) => own === undefined || aboveOf(items, place.id, measure).includes(own);
    const holder = byId.get(parent ?? "");
    const room = holder && isHolder(holder) ? boundsOf(holder, measure) : undefined;
    let to = parent;
    if (room && !intersects(room, box) && intersects(room, boxWas)) {
      to = places.find((place) => contains(place.room, box) && allowed(place.item))?.item.id ?? own ?? null;
    } else {
      const into = places.find((place) => place.item.type === "section" && contains(place.room, box) && !contains(place.room, boxWas) && allowed(place.item) && (parent === null || aboveOf(items, place.item.id, measure).includes(parent)));
      if (into) to = into.item.id;
    }
    if (to === parent) continue;
    const list = moves.get(to);
    if (list) list.add(unit.id);
    else moves.set(to, new Set([unit.id]));
  }
  let next = items;
  for (const [to, group] of moves) next = onTop(putIn(next, group, to, measure), group);
  return takenIn(next, units.filter((unit) => unit.type === "section").map((unit) => unit.id), measure, before);
}

/** Where something new goes among the layers. */
export interface Landing {
  /** The section, frame or group it is in, or null for the board itself. */
  parent: string | null;
  /** The layer it goes just above. Left out, it goes on top of what is there. */
  above?: string;
}

/**
 * Where new things go that were put down at `box`. With `byPoint` they were
 * put down by the pointer, and go on top of the front-most section or frame
 * under the middle of the box that they fit in. Otherwise they go just above
 * the front-most selected layer, in what that is in, as long as they land
 * there: in a section or frame only with the middle of the box in it.
 */
export function landingFor(items: readonly Item[], selection: readonly string[], box: Rect | undefined, measure: Measure, byPoint: boolean): Landing {
  const middle = box ? { x: box.x + box.w / 2, y: box.y + box.h / 2 } : undefined;
  if (!byPoint) {
    const picked = new Set(selection);
    const front = paintOrder(items, measure).findLast((item) => picked.has(item.id)) ?? items.findLast((item) => picked.has(item.id) && !isHeld(item));
    if (front) {
      const parent = holdersOf(items, measure).get(front.id) ?? null;
      const house = houseOf(items, front.id, measure);
      if (!house || !middle || hasPoint(boundsOf(house, measure), middle)) return { parent, above: front.id };
    }
  }
  const under = middle ? holderAt(items, middle, box, measure) : undefined;
  return { parent: under?.id ?? null };
}

/** Put `roots`, which are on the board already, at a landing: in its place, just above the layer it names, or on top of what is there. */
export function landAt(items: Item[], roots: ReadonlySet<string>, landing: Landing, measure: Measure): Item[] {
  const next = putIn(items, roots, landing.parent, measure);
  const lines = next.filter((item) => roots.has(item.id));
  const rest = next.filter((item) => !roots.has(item.id));
  // Just above a layer is right after its line: later in the file is further forward.
  const at = landing.above === undefined ? -1 : rest.findIndex((item) => item.id === landing.above);
  return at === -1 ? [...rest, ...lines] : [...rest.slice(0, at + 1), ...lines, ...rest.slice(at + 1)];
}

/** Of things that are new, the loose ones that are in nothing else that is new. */
export function rootsOf(added: readonly Item[]): Set<string> {
  const made = new Set(added.map((item) => item.id));
  return new Set(added.filter((item) => !isHeld(item) && !(item.group !== undefined && made.has(item.group)) && !(typeof item.in === "string" && made.has(item.in))).map((item) => item.id));
}

/**
 * Add new things to the board at a landing. The ones that are in nothing
 * else that is new go into the landing's place: just above the layer it
 * names, or on top. With `back`, behind what is there.
 */
export function addIn(items: Item[], added: readonly Item[], landing: Landing, measure: Measure, back = false): Item[] {
  if (added.length === 0) return items;
  return back ? putIn([...added, ...items], rootsOf(added), landing.parent, measure) : landAt([...items, ...added], rootsOf(added), landing, measure);
}

/**
 * Take sections away and leave what is in them where it is: in what each
 * section was in, at the section's place in the order.
 */
export function dissolve(items: Item[], sections: ReadonlySet<string>, measure: Measure): Item[] {
  let next = items;
  for (const id of sections) {
    const section = next.find((item) => item.id === id);
    if (section?.type !== "section") continue;
    const parent = holdersOf(next, measure).get(id) ?? null;
    const inside = new Set((kidsOf(next, measure).get(id) ?? []).map((item) => item.id));
    const freed = putIn(next, inside, parent, measure);
    const lines = freed.filter((item) => inside.has(item.id));
    next = freed.flatMap((item) => (item.id === id ? lines : inside.has(item.id) ? [] : [item]));
  }
  return next;
}

/**
 * The board as its file keeps it. A thing in a section or a frame says so.
 * One in none says so only when it lies over a section or a frame that
 * could be taken to hold it when the file is read again: one its top left
 * corner is in, since a thing that works out its own size grows from there.
 * The rest say nothing, so a file reads as before.
 */
export function forFile(items: readonly Item[], measure: Measure): Item[] {
  if (!items.some((item) => item.in === null)) return items as Item[];
  const rectOf = rectFinder(items, measure);
  const byId = new Map(items.map((item) => [item.id, item]));
  const places = items.filter(isHolder).map((item) => ({ id: item.id, rect: boundsOf(item, measure), around: new Set(aboveOf(items, item.id, measure)) }));
  return items.map((item) => {
    if (item.in !== null) return item;
    const rect = rectOf(item);
    // What is in a group is only ever taken to be in a section of that group, and a group never in what it holds.
    const own = item.group !== undefined && byId.get(item.group)?.type === "group" ? item.group : undefined;
    const over = rect !== undefined && places.some((place) => place.id !== item.id && hasPoint(place.rect, rect) && (own === undefined || place.around.has(own)) && !place.around.has(item.id));
    if (over) return item;
    const { in: _in, ...rest } = item;
    return rest as Item;
  });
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
  const within = kidsOf(items, measure);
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
export function everyBox(items: readonly Item[], measure: Measure): readonly BoxItem[] {
  const kept = knownFor(items, measure);
  if (kept.boxes) return kept.boxes;
  const all = deepOrder(items, paintOrder(items, measure).filter(isBox));
  // What is not drawn is not there to be pressed, aimed at or let go on.
  const unseen = unseenIn(items, measure);
  return (kept.boxes = unseen.size === 0 ? all : all.filter((item) => !unseen.has(item.id)));
}

/** The front-most box under a world point: of what is held, the deepest. */
export function itemAt(items: readonly Item[], measure: Measure, point: { x: number; y: number }): BoxItem | undefined {
  return everyBox(items, measure).findLast((item) => hasPlace(item, measure) && hasPoint(boundsOf(item, measure), point));
}

/**
 * Everything that goes along with `ids` when they are dragged, copied or
 * deleted: the items themselves, what is in a group among them, and what is
 * in a section or frame among those, at any depth. What a page or a
 * component holds by name is not among these: it goes wherever that goes.
 */
export function withCarried(items: readonly Item[], ids: Iterable<string>, measure: Measure): Set<string> {
  const moving = withMembers(items, ids);
  if (!items.some((item) => moving.has(item.id) && (isHolder(item) || item.type === "group"))) return moving;
  for (const id of insideOf(items, [...moving], measure)) moving.add(id);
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
  // The board a drag began on is one list for all of the drag, so this map is made once for it.
  const start = itemsById(origin);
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
  // A copy is in the copy of the group it was in, or in the same group when that was not copied. The same goes for the section or frame it was in.
  const regroup = (item: Item) => ({ ...(item.group === undefined ? {} : { group: ids.get(item.group) ?? item.group }), ...(typeof item.in === "string" ? { in: ids.get(item.in) ?? item.in } : {}) });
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
