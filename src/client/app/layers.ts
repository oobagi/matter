/**
 * What is on a board as a list to read down: the front-most thing first, and
 * what a section or a frame holds listed under it. Pure: every function
 * returns a new value.
 *
 * A section or a frame holds whatever sits wholly inside it, which is the
 * same rule a drag and a theme go by, so moving a layer into or out of one
 * is a move on the board. A component in a page, or in another component,
 * is the exception: the file says what holds it, and what it comes after.
 * A group is the other: the file says what is in it, so moving a layer into
 * or out of one moves nothing on the board.
 */
import { endItem, isBox, type ArrowItem, type Item, type ShapeKind } from "../../shared/board.ts";
import { controlValues, type DefinitionInfo } from "../../shared/definitions.ts";
import { contains, intersects, type Point, type Rect, type Size } from "../../shared/geometry.ts";
import { layoutValues, type Layout } from "../../shared/layout.ts";
import { NEW_ITEM_GAP, placeNew } from "../../shared/placement.ts";
import { isHeld, putInto, takeOut, type Place } from "../../shared/tree.ts";
import { boundsOf, boundsOfAll, holdersOf, isHolder, moveBy, withCarried, type Measure } from "./items.ts";

export interface Layer {
  item: Item;
  /** How many sections, frames and groups it is inside. */
  depth: number;
  /** The id of the section, frame or group that holds it, or null on the board itself. */
  parent: string | null;
  /** What it holds. First what floats over it, front first, and then the components put in it, in their own order. */
  children: Layer[];
  /** True for a page, and for a component that takes others: components can be put in it. */
  takes: boolean;
}

/** Says whether components can be put in an item: a page, or a component with slots. */
export type Takes = (item: Item) => boolean;

const TAKES_NONE: Takes = () => false;

export { isHolder };

/**
 * The board as a tree. Something belongs to the smallest section or frame
 * that wholly holds it. Lists run front to back, the way the board is
 * painted: between things in one place, the later in the file the further
 * forward.
 */
export function layerTree(items: readonly Item[], measure: Measure, takes: Takes = TAKES_NONE): Layer[] {
  const order = new Map(items.map((item, index) => [item.id, index]));
  const holders = holdersOf(items, measure);
  // What something holds by name is in it, wherever it is drawn.
  const parentOf = (item: Item): string | null => (isHeld(item) ? item.parent : (holders.get(item.id) ?? null));

  const nodes = new Map<string, Layer>(items.map((item) => [item.id, { item, depth: 0, parent: parentOf(item), children: [], takes: takes(item) }]));
  const roots: Layer[] = [];
  for (const node of nodes.values()) (node.parent === null ? roots : (nodes.get(node.parent)?.children ?? roots)).push(node);
  const settle = (list: Layer[], depth: number) => {
    // What is held reads the way it is laid out, first to last, under whatever floats over it.
    list.sort((a, b) => (isHeld(a.item) || isHeld(b.item) ? Number(isHeld(a.item)) - Number(isHeld(b.item)) || (order.get(a.item.id) ?? 0) - (order.get(b.item.id) ?? 0) : (order.get(b.item.id) ?? 0) - (order.get(a.item.id) ?? 0)));
    for (const node of list) {
      node.depth = depth;
      settle(node.children, depth + 1);
    }
  };
  settle(roots, 0);
  return roots;
}

/**
 * The tree as the list shows it. The one row or column that fills a screen
 * is the screen's own layout and never a thing to pick, so it has no row:
 * what it holds is listed as the screen's, a level further out. `body` says
 * which of a screen's layers that is, if any.
 */
export function shownTree(tree: readonly Layer[], body: (screen: Item) => string | undefined): Layer[] {
  const raise = (node: Layer, parent: string | null, depth: number): Layer => {
    const hidden = node.item.type === "frame" ? body(node.item) : undefined;
    const children = node.children.flatMap((child) => (child.item.id === hidden ? child.children.map((inner) => raise(inner, node.item.id, depth + 1)) : [raise(child, node.item.id, depth + 1)]));
    return { ...node, parent, depth, children };
  };
  return tree.map((node) => raise(node, null, 0));
}

/** Every layer of a tree, read top to bottom. What a folded one holds is left out. */
export function layerRows(tree: readonly Layer[], folded: (id: string) => boolean = () => false): Layer[] {
  return tree.flatMap((node) => [node, ...(folded(node.item.id) ? [] : layerRows(node.children, folded))]);
}

/** What each shape is called. */
export const SHAPE_NAMES: Readonly<Record<ShapeKind, string>> = { rectangle: "Rectangle", rounded: "Rounded rectangle", ellipse: "Ellipse", diamond: "Diamond", parallelogram: "Parallelogram", cylinder: "Cylinder" };

function firstLine(text: string): string {
  return text.trim().split("\n")[0]?.trim() ?? "";
}

/** The name a file goes by: the last part of its path or address, without what follows a `?`. */
function fileName(src: string): string {
  if (src.startsWith("data:") || src.startsWith("blob:")) return "";
  const last = src.split(/[?#]/)[0]?.split("/").findLast((part) => part !== "") ?? "";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/**
 * What a layer is called: the name it was given, or else what it is. A
 * section or a frame goes by its title, a note or a text by its first line,
 * a picture by its file, and a component by its name and the state it is in.
 * With the project's layout component given, a live one of those goes by the
 * way it lays out: "Row" or "Column".
 */
export function layerName(item: Item, definitions: readonly (Pick<DefinitionInfo, "id" | "name"> & Partial<Pick<DefinitionInfo, "controls">>)[] = [], items: readonly Item[] = [], layout?: Layout): string {
  if (isHolder(item)) return item.title;
  if (item.name) return item.name;
  switch (item.type) {
    case "note":
      return firstLine(item.text) || "Note";
    case "text":
      return firstLine(item.text) || "Text";
    case "shape":
      return firstLine(item.text) || SHAPE_NAMES[item.shape];
    case "image":
      return (item.src && fileName(item.src)) || "Image";
    case "component": {
      const definition = definitions.find((candidate) => candidate.id === item.component);
      if (layout && item.component === layout.component && item.state === undefined) return layoutValues(layout, controlValues(definition?.controls ?? {}, item.values)).direction === "row" ? "Row" : "Column";
      const name = definition?.name ?? item.component;
      return item.state ? `${name} · ${item.state}` : name;
    }
    case "group":
      return "Group";
    case "arrow": {
      // A connector goes by what it joins, so a board with many of them does not list the same word over and over.
      const end = (at: ArrowItem["from"]) => {
        const id = endItem(at);
        const found = id === undefined ? undefined : items.find((other) => other.id === id);
        return found && isBox(found) ? layerName(found, definitions) : undefined;
      };
      const from = end(item.from);
      const to = end(item.to);
      // One with words on it goes by those.
      if (item.label?.trim()) return firstLine(item.label);
      if (from && to) return `${from} to ${to}`;
      if (from) return `Connector from ${from}`;
      if (to) return `Connector to ${to}`;
      return "Connector";
    }
  }
}

/** The text controls whose words say most about a component, the likeliest first. */
const WORD_CONTROLS = ["label", "title", "name", "text", "heading"];

/**
 * The words a live component shows, which tell it from the others of its
 * kind in the list: what its label, title, name or text control holds, or
 * else the first text control of its that holds anything. Nothing, for one
 * that was given a name, which says enough, and for one in a state, which
 * is a fixed picture and goes by the state.
 */
export function layerWords(item: Item, definitions: readonly Pick<DefinitionInfo, "id" | "controls">[] = []): string | undefined {
  if (item.type !== "component" || item.name || item.state !== undefined) return undefined;
  const controls = definitions.find((definition) => definition.id === item.component)?.controls;
  if (!controls) return undefined;
  const values = controlValues(controls, item.values);
  const words = (name: string) => (controls[name]?.type === "text" ? firstLine(String(values[name] ?? "")) : "");
  const names = Object.keys(controls);
  const likely = WORD_CONTROLS.flatMap((usual) => names.filter((name) => name.toLowerCase() === usual));
  return [...likely, ...names].map(words).find((found) => found !== "");
}

/** Give a layer a name. A section or a frame is renamed itself; anything else keeps the name beside what it is, and no name takes it away again. */
export function renameLayer(items: readonly Item[], id: string, name: string): Item[] {
  const clean = name.trim();
  return items.map((item) => {
    if (item.id !== id) return item;
    if (isHolder(item)) return clean && clean !== item.title ? { ...item, title: clean } : item;
    if (clean === (item.name ?? "")) return item;
    const { name: _name, ...rest } = item;
    return (clean ? { ...rest, name: clean } : rest) as Item;
  });
}

/** Where a dragged layer is let go. */
export interface LayerDrop {
  /** The section, frame or group it goes into, or null for the board itself. */
  parent: string | null;
  /** The layer it goes just above in that list, or null for the bottom of it. */
  before: string | null;
}

function find(tree: readonly Layer[], id: string): Layer | undefined {
  for (const node of tree) {
    if (node.item.id === id) return node;
    const inside = find(node.children, id);
    if (inside) return inside;
  }
  return undefined;
}

/** Of `ids`, the ones no other of them holds, top to bottom. What a moved section or frame holds goes with it and is not moved again. */
function outermost(tree: readonly Layer[], ids: ReadonlySet<string>): Layer[] {
  return tree.flatMap((node) => (ids.has(node.item.id) ? [node] : outermost(node.children, ids)));
}

function holds(node: Layer, id: string): boolean {
  return node.children.some((child) => child.item.id === id || holds(child, id));
}

function grow(rect: Rect, by: number): Rect {
  return { x: rect.x - by, y: rect.y - by, w: rect.w + by * 2, h: rect.h + by * 2 };
}

/**
 * A place for a box of `size` inside `holder`, clear of what is there: the
 * first free one reading across and then down, a gap in from the edges. With
 * no room left it goes in the top left corner, over what is there.
 */
export function placeInside(size: Size, holder: Rect, taken: readonly Rect[], gap = NEW_ITEM_GAP): Point {
  const inset = Math.max(0, Math.min(gap, (holder.w - size.w) / 2, (holder.h - size.h) / 2));
  const first = { x: Math.round(holder.x + inset), y: Math.round(holder.y + inset) };
  const lastX = holder.x + holder.w - inset - size.w + 0.5;
  const lastY = holder.y + holder.h - inset - size.h + 0.5;
  // Every step of a gap, and just past each thing that is there, so a place right beside one is never stepped over.
  const steps = (from: number, to: number, past: readonly number[]) => {
    const all = new Set(past.map(Math.round).filter((at) => at >= from && at <= to));
    for (let at = from; at <= to; at += gap) all.add(at);
    return [...all].toSorted((a, b) => a - b);
  };
  for (const room of [gap, 0]) {
    const xs = steps(first.x, lastX, taken.map((other) => other.x + other.w + room));
    const ys = steps(first.y, lastY, taken.map((other) => other.y + other.h + room));
    // A neighbor closer than the gap counts as in the way. One exactly a gap away does not.
    const free = (spot: Rect) => !taken.some((other) => intersects(grow(other, room - 0.5), spot));
    for (const y of ys) {
      for (const x of xs) {
        if (free({ x, y, w: size.w, h: size.h })) return { x, y };
      }
    }
  }
  return first;
}

interface Plan {
  moving: Layer[];
  /** How far each moved layer goes on the board, by id. Left out, it stays where it is. */
  shifts: Map<string, Point>;
  /** The group each moved layer is in from now on, by id: null for none. Left out, it stays in the one it is in. */
  groups: Map<string, string | null>;
  /** The place the moved components go among what a page or a component holds, when that is where they were dropped. */
  into?: Place;
  /** Where each moved component that something held is taken out to, before it is moved on the board. */
  out: Map<string, Point>;
}

/** What a drop would do, or nothing when it cannot be done. */
function plan(tree: readonly Layer[], ids: ReadonlySet<string>, drop: LayerDrop, measure: Measure): Plan | undefined {
  const moving = outermost(tree, ids);
  if (moving.length === 0) return undefined;
  const target = drop.parent === null ? undefined : find(tree, drop.parent);
  if (drop.parent !== null && (!target || !(isHolder(target.item) || target.takes || target.item.type === "group"))) return undefined;
  // Nothing goes into itself, or into something it holds.
  if (target && moving.some((node) => node === target || holds(node, target.item.id))) return undefined;
  if (drop.before !== null && moving.some((node) => node.item.id === drop.before)) return undefined;

  const movingIds = new Set(moving.map((node) => node.item.id));
  const shifts = new Map<string, Point>();
  const groups = new Map<string, string | null>();
  const out = new Map<string, Point>();
  // Among what floats over a screen, a thing is let go as one more of those, and not put into the screen's layout.
  const beside = drop.before === null ? undefined : find(tree, drop.before);
  const amongLoose = beside !== undefined && !isHeld(beside.item) && target !== undefined && isHolder(target.item);
  if (target?.takes && !amongLoose && moving.some((node) => node.item.type === "component")) {
    // Components go in by name, among the components already there. Nothing else can go in with them.
    if (moving.some((node) => node.item.type !== "component")) return undefined;
    const held = target.children.filter((node) => isHeld(node.item) && !movingIds.has(node.item.id));
    // Above something that floats over the page is above everything in it.
    const before = drop.before === null ? undefined : (held.find((node) => node.item.id === drop.before) ?? held[0]);
    const near = before ?? held.at(-1);
    const slot = near?.item.type === "component" ? near.item.slot : undefined;
    return { moving, shifts, groups, out, into: { parent: target.item.id, ...(slot ? { slot } : {}), ...(before ? { before: before.item.id } : {}) } };
  }
  // A component only goes into another by name.
  if (target && !isHolder(target.item) && target.item.type !== "group") return undefined;
  const all = layerRows(tree).map((node) => node.item);
  const rect = (item: Item): Rect | undefined => (isBox(item) ? boundsOf(item, measure) : boundsOfAll([item], measure, all));
  /** The section or frame a layer is drawn in: the nearest one over it in the list, past any groups. */
  const placeOf = (node: Layer | undefined): Layer | undefined => {
    for (let up = node?.parent ?? null; up !== null; ) {
      const above = find(tree, up);
      if (!above || isHolder(above.item)) return above;
      up = above.parent;
    }
    return undefined;
  };
  /** The nearest group over a layer in the list, or the layer when it is one. */
  const groupAt = (node: Layer | undefined): string | null => {
    for (let at = node; at; at = at.parent === null ? undefined : find(tree, at.parent)) if (at.item.type === "group") return at.item.id;
    return null;
  };
  // A group is no place on the board: it is in the section or frame it is drawn in.
  const place = target === undefined || isHolder(target.item) ? target : placeOf(target);
  const group = groupAt(target);
  const room = place ? rect(place.item) : undefined;
  if (place && !room) return undefined;
  const staying = (list: readonly Layer[]) => list.filter((node) => !movingIds.has(node.item.id) && node.item.type !== "arrow").flatMap((node) => rect(node.item) ?? []);
  const taken = staying(place ? place.children : tree);
  for (const node of moving) {
    // A component a page or another component holds is laid out by that, and is never in a group.
    if (isHeld(node.item) && target?.item.type === "group") return undefined;
    const box = rect(node.item);
    // What a screen's layout held and is let go among the loose things of that screen becomes loose where it is drawn.
    const freed = isHeld(node.item) && box !== undefined && room !== undefined && contains(room, box);
    // Dropped in a group, it is in that group. Dropped in a section or a frame, or on the board, it stays in its own group when that is around there too, and in no group when it was in none.
    const own = node.item.group ?? null;
    const now = target?.item.type === "group" || !groupsOver(tree, target, own) ? group : own;
    if (!isHeld(node.item) && now !== own) groups.set(node.item.id, now);
    // Into a group, nothing moves on the board: a thing is in a group wherever it is.
    if (target?.item.type === "group") continue;
    if (placeOf(node) === place && !isHeld(node.item)) continue;
    // An arrow is where its ends are, so it changes places only by being moved on the board.
    if (node.item.type === "arrow" || !box) return undefined;
    if (isHeld(node.item)) out.set(node.item.id, { x: box.x, y: box.y });
    let spot: Point;
    if (freed) {
      spot = { x: box.x, y: box.y };
    } else if (room) {
      if (box.w > room.w || box.h > room.h) return undefined;
      spot = placeInside({ w: box.w, h: box.h }, room, taken);
    } else {
      // Out on the board, beside the outermost section, frame or group it was in.
      let outer = node;
      for (let parent = node.parent; parent !== null; ) {
        const up = find(tree, parent);
        if (!up) break;
        outer = up;
        parent = up.parent;
      }
      const from = rect(outer.item) ?? box;
      spot = placeNew({ w: box.w, h: box.h }, { x: from.x + from.w + NEW_ITEM_GAP + box.w / 2, y: from.y + box.h / 2 }, taken);
    }
    taken.push({ ...box, ...spot });
    shifts.set(node.item.id, { x: spot.x - box.x, y: spot.y - box.y });
  }
  return { moving, shifts, groups, out };
}

/** True when `group` is one of the groups over `node` in the list, or `node` itself. With no group, always. */
function groupsOver(tree: readonly Layer[], node: Layer | undefined, group: string | null): boolean {
  if (group === null) return true;
  for (let at = node; at; at = at.parent === null ? undefined : find(tree, at.parent)) if (at.item.id === group) return true;
  return false;
}

/** True when the layers `ids` can be let go at `drop`. */
export function canDropLayers(items: readonly Item[], ids: ReadonlySet<string>, drop: LayerDrop, measure: Measure, takes: Takes = TAKES_NONE): boolean {
  return plan(layerTree(items, measure, takes), ids, drop, measure) !== undefined;
}

/**
 * Let the layers `ids` go at `drop`. One that changes the section or frame
 * it is in is moved on the board, into a free place there or out beside
 * where it was, with whatever it holds. Then the file's order is changed
 * just enough that the list reads the way it was dropped, which is the way
 * the board is then painted. Components dropped into a page's layout, or
 * into a component that takes others, go in by name at the place they were
 * dropped. One dragged out of such a place lands on the board beside it, or
 * stays where it is drawn when it is let go among what floats over its own
 * screen. A drop that
 * changes nothing hands back the list it was given.
 */
export function dropLayers(items: Item[], ids: ReadonlySet<string>, drop: LayerDrop, measure: Measure, takes: Takes = TAKES_NONE): Item[] {
  const tree = layerTree(items, measure, takes);
  const planned = plan(tree, ids, drop, measure);
  if (!planned) return items;
  const { moving, shifts, groups, out, into } = planned;
  if (into) {
    return putInto(
      items,
      moving.map((node) => node.item.id),
      into,
    );
  }

  let next = out.size > 0 ? takeOut(items, out) : [...items];
  for (const [id, by] of shifts) {
    if (by.x === 0 && by.y === 0) continue;
    next = moveBy(next, next, withCarried(next, [id], measure), by.x, by.y);
  }
  if (groups.size > 0) {
    next = next.map((item) => {
      const group = groups.get(item.id);
      if (group === undefined || (item.group ?? null) === group) return item;
      const { group: _group, ...rest } = item;
      return (group === null ? rest : { ...rest, group }) as Item;
    });
  }

  const movingIds = new Set(moving.map((node) => node.item.id));
  // Taken out of what held it, a component is a new thing on the board, so the ones to order are read from the board as it is now.
  const now = new Map(next.map((item) => [item.id, item]));
  const current = (item: Item) => now.get(item.id) ?? item;
  const siblings = (drop.parent === null ? tree : (find(tree, drop.parent)?.children ?? [])).map((node) => node.item).filter((item) => !movingIds.has(item.id) && !isHeld(item));
  const at = drop.before === null ? -1 : siblings.findIndex((item) => item.id === drop.before);
  const index = at === -1 ? siblings.length : at;
  const wanted = [...siblings.slice(0, index), ...moving.map((node) => current(node.item)), ...siblings.slice(index)];

  // Back to front, so each one finds the ones behind it already in place.
  const placed = new Set<string>();
  for (let i = wanted.length - 1; i >= 0; i -= 1) {
    const item = wanted[i] as Item;
    if (!movingIds.has(item.id)) continue;
    const settled = (other: Item) => !movingIds.has(other.id) || placed.has(other.id);
    const behind = wanted.slice(i + 1).find(settled);
    const ahead = behind ? undefined : wanted.slice(0, i).findLast(settled);
    placed.add(item.id);
    if (!behind && !ahead) continue;
    const self = next.find((other) => other.id === item.id) as Item;
    next = next.filter((other) => other.id !== item.id);
    const anchor = next.findIndex((other) => other.id === (behind ?? ahead)?.id);
    // Later in the file is further forward: just after the one behind it, or just before the one ahead.
    next.splice(behind ? anchor + 1 : anchor, 0, self);
  }
  return next.every((item, i) => item === items[i]) ? items : next;
}

/** One step forward or backward among the things in the same place: past the next one that is painted over it, or under it. */
export function stepLayers(items: Item[], ids: ReadonlySet<string>, to: "forward" | "backward", measure: Measure, takes: Takes = TAKES_NONE): Item[] {
  const tree = layerTree(items, measure, takes);
  let next = items;
  // The one furthest the way they are going moves first, so two picked together keep their order.
  const picked = layerRows(tree).filter((row) => ids.has(row.item.id) && !isHeld(row.item));
  for (const row of to === "forward" ? picked : picked.toReversed()) {
    const siblings = (row.parent === null ? tree : (find(tree, row.parent)?.children ?? [])).filter((node) => !isHeld(node.item));
    const at = siblings.findIndex((node) => node.item.id === row.item.id);
    // Lists read front to back, so forward is up the list. Ones picked together step past the same one, and stay together.
    const past = (to === "forward" ? siblings.slice(0, at).toReversed() : siblings.slice(at + 1)).find((node) => !ids.has(node.item.id));
    if (!past) continue;
    const self = next.find((item) => item.id === row.item.id) as Item;
    const rest = next.filter((item) => item.id !== row.item.id);
    const anchor = rest.findIndex((item) => item.id === past.item.id);
    next = rest.toSpliced(to === "forward" ? anchor + 1 : anchor, 0, self);
  }
  return next;
}

/** A place in the list a dragged layer can be let go at, and where to draw the line or the box that shows it. */
export interface DropTarget {
  drop: LayerDrop;
  /** The row the mark is drawn on. */
  row: number;
  /** On the row itself, for going into it, or along its top or bottom edge. */
  edge: "into" | "above" | "below";
  /** How far in the line starts. */
  depth: number;
}

/**
 * Where a pointer over the list would let a layer go. `rows` are the rows on
 * screen, top to bottom. `part` is how far down row `index` the pointer is,
 * from 0 to 1, and `depth` how far in it is, counted in indents. Over the
 * middle of a section or a frame it goes into it. Under the last thing a
 * section or frame holds, a pointer further out than that thing lets go
 * outside it, one level for each indent.
 */
export function dropTargetAt(rows: readonly Layer[], index: number, part: number, depth: number): DropTarget | undefined {
  const row = rows[index];
  if (!row) return undefined;
  const holder = isHolder(row.item) || row.takes || row.item.type === "group";
  // Into a section, a frame or a group is in front of what it holds. Into something that takes components is after the last of them, where the next one would be put.
  if (holder && part >= 0.25 && part <= 0.75) return { drop: { parent: row.item.id, before: row.takes ? null : (row.children[0]?.item.id ?? null) }, row: index, edge: "into", depth: row.depth + 1 };
  if (part < 0.5) return { drop: { parent: row.parent, before: row.item.id }, row: index, edge: "above", depth: row.depth };
  const next = rows[index + 1];
  // Open, with something in it: under its row is the top of what it holds.
  if (holder && next && next.parent === row.item.id) return { drop: { parent: row.item.id, before: next.item.id }, row: index, edge: "below", depth: row.depth + 1 };
  // The levels this row ends: its own, and each one it is the last of, down to where the next row starts.
  const least = Math.max(next?.depth ?? 0, Math.min(row.depth, depth));
  let at = row;
  while (at.depth > least) {
    const up = rows.findLast((candidate, i) => i < index && candidate.item.id === at.parent);
    if (!up) break;
    at = up;
  }
  const siblings = rows.filter((candidate) => candidate.parent === at.parent && candidate.depth === at.depth);
  const after = siblings[siblings.indexOf(at) + 1];
  return { drop: { parent: at.parent, before: after?.item.id ?? null }, row: index, edge: "below", depth: at.depth };
}

/**
 * The same place for things that stay loose, which never go among what a
 * screen's layout holds: anywhere among those, or under the last of them, is
 * just above the first of them, where the loose things of the screen end.
 */
export function looseTargetAt(rows: readonly Layer[], target: DropTarget): DropTarget {
  const rowOf = (id: string | null) => (id === null ? undefined : rows.find((row) => row.item.id === id));
  let screen = rowOf(target.drop.parent);
  // Into a section, a frame or a group is a place of its own, shown on its row.
  if (!screen || (target.edge === "into" && (isHolder(screen.item) || screen.item.type === "group"))) return target;
  const inside = isHeld(screen.item);
  while (screen && isHeld(screen.item)) screen = rowOf(screen.parent);
  if (!screen || !isHolder(screen.item)) return target;
  const first = rows.findIndex((row) => row.parent === screen.item.id && isHeld(row.item));
  const before = rowOf(target.drop.before);
  if (first === -1 || (!inside && before && !isHeld(before.item))) return target;
  const row = rows[first] as Layer;
  return { drop: { parent: screen.item.id, before: row.item.id }, row: first, edge: "above", depth: row.depth };
}
