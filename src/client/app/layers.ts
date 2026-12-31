/**
 * What is on a board as a list to read down: the front-most thing first, and
 * what a section or a frame holds listed under it. Pure: every function
 * returns a new value.
 *
 * Each thing says what it is in: a section, a frame or a group. So moving a
 * layer into or out of one moves nothing on the board, and the list never
 * changes because something was nudged. A component in a page, or in
 * another component, is the exception: the order there is the layout, so a
 * move in the list is a move on the screen.
 */
import { endItem, isBox, isJoined, itemsById, type ArrowItem, type Item, type ShapeKind } from "../../shared/board.ts";
import { controlValues, definitionsById, type DefinitionInfo } from "../../shared/definitions.ts";
import type { Point } from "../../shared/geometry.ts";
import { layoutValues, type Layout } from "../../shared/layout.ts";
import { isHeld, putInto, takeOut, type Place } from "../../shared/tree.ts";
import { boundsOf, holdersOf, isHolder, putIn, type Measure } from "./items.ts";
import type { State } from "./store.ts";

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

/** What the list goes by of the store, but for how it is folded. */
export type ListView = Pick<State, "boardId" | "items" | "selection" | "part" | "measured" | "drawn">;

/**
 * The store as the list shows it. While a drag on the board moves or sizes
 * something, or draws a box over it, this stays what it was when the drag
 * began, and is what the board has come to as soon as the drag ends. So a
 * step of a drag draws nothing in the list, where nothing could be read in
 * passing anyway.
 */
export function stillView(): (state: ListView & { dragging: boolean; overlay: Pick<State["overlay"], "marquee"> }) => ListView {
  let last: ListView | undefined;
  return (state) => {
    const { boardId, items, selection, part, measured, drawn } = state;
    if (last?.boardId === boardId) {
      if (state.dragging || state.overlay.marquee !== null) return last;
      if (last.items === items && last.selection === selection && last.part === part && last.measured === measured && last.drawn === drawn) return last;
    }
    last = { boardId, items, selection, part, measured, drawn };
    return last;
  };
}

/** What a thing is in, from the nearest out: the section, frame, group or component around it, what that is in, and so on. */
export function holdersAbove(items: readonly Item[], id: string, measure: Measure): string[] {
  const byId = itemsById(items);
  const holders = holdersOf(items, measure);
  const above: string[] = [];
  for (let at = byId.get(id); at; ) {
    const parent = isHeld(at) ? at.parent : holders.get(at.id);
    // A file written by hand may say two things are in one another.
    if (parent === undefined || parent === null || parent === id || above.includes(parent)) break;
    above.push(parent);
    at = byId.get(parent);
  }
  return above;
}

/** Says whether components can be put in an item: a page, or a component with slots. */
export type Takes = (item: Item) => boolean;

const TAKES_NONE: Takes = () => false;

export { isHolder };

/**
 * The board as a tree: each thing under the section, frame or group it is
 * in. Lists run front to back, the way the board is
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

/**
 * The rows from one to another, both counted, as a Shift click picks them:
 * every row between the two as the list shows them, in the order from the
 * first to the second. A row under another that is picked is left out, since
 * what holds it takes it along. Nothing, when either is not a row.
 */
export function rangeOf(rows: readonly Layer[], from: string, to: string): string[] {
  const a = rows.findIndex((row) => row.item.id === from);
  const b = rows.findIndex((row) => row.item.id === to);
  if (a === -1 || b === -1) return [];
  const run = rows.slice(Math.min(a, b), Math.max(a, b) + 1);
  const picked = new Set<string>();
  // Rows are listed with what holds them first, so one pass finds what is under a picked row.
  const under = new Set<string>();
  for (const row of run) {
    if (row.parent !== null && (picked.has(row.parent) || under.has(row.parent))) under.add(row.item.id);
    else picked.add(row.item.id);
  }
  const ids = run.filter((row) => picked.has(row.item.id)).map((row) => row.item.id);
  return a <= b ? ids : ids.toReversed();
}

/** The layers that hold others and are not on the way down to any of `chosen`: what Collapse layers folds shut. */
export function layersToFold(rows: readonly Layer[], chosen: Iterable<string>): string[] {
  const parents = new Map(rows.map((row) => [row.item.id, row.parent]));
  const open = new Set<string>();
  for (const id of chosen) for (let up = parents.get(id) ?? null; up !== null && !open.has(up); up = parents.get(up) ?? null) open.add(up);
  return rows.filter((row) => row.children.length > 0 && !open.has(row.item.id)).map((row) => row.item.id);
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
      const definition = definitionsById(definitions).get(item.component);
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
        const found = id === undefined ? undefined : itemsById(items).get(id);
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
  const controls = definitionsById(definitions).get(item.component)?.controls;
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

interface Plan {
  moving: Layer[];
  /** The place the moved components go among what a page or a component holds, when that is where they were dropped. */
  into?: Place;
  /** Where each moved component that something held is taken out to: where it is drawn. */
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
    return { moving, out, into: { parent: target.item.id, ...(slot ? { slot } : {}), ...(before ? { before: before.item.id } : {}) } };
  }
  // A component only goes into another by name.
  if (target && !isHolder(target.item) && target.item.type !== "group") return undefined;
  for (const node of moving) {
    // A component a page or another component holds is laid out by that, and is never in a group.
    if (isHeld(node.item) && target?.item.type === "group") return undefined;
    // A connector attached at both ends is where its ends are: it changes its place in the order, and never what it is in.
    if (isJoined(node.item) && node.parent !== drop.parent) return undefined;
    if (!isHeld(node.item)) continue;
    // Taken out of a layout, a component stays where it was drawn.
    if (!isBox(node.item)) return undefined;
    const box = boundsOf(node.item, measure);
    out.set(node.item.id, { x: box.x, y: box.y });
  }
  return { moving, out };
}

/** True when the layers `ids` can be let go at `drop`. */
export function canDropLayers(items: readonly Item[], ids: ReadonlySet<string>, drop: LayerDrop, measure: Measure, takes: Takes = TAKES_NONE): boolean {
  return plan(layerTree(items, measure, takes), ids, drop, measure) !== undefined;
}

/**
 * Let the layers `ids` go at `drop`. Nothing moves on the board: a layer
 * that is let go in another section, frame or group is in that from then
 * on, wherever it is drawn. Then the file's order is changed just enough
 * that the list reads the way it was dropped, which is the way the board is
 * then painted. Components dropped into a page's layout, or into a
 * component that takes others, go in by name at the place they were
 * dropped, and that is the one drop that moves them, since the order there
 * is the layout. One dragged out of such a place stays where it was drawn.
 * A drop that changes nothing hands back the list it was given.
 */
export function dropLayers(items: Item[], ids: ReadonlySet<string>, drop: LayerDrop, measure: Measure, takes: Takes = TAKES_NONE): Item[] {
  const tree = layerTree(items, measure, takes);
  const planned = plan(tree, ids, drop, measure);
  if (!planned) return items;
  const { moving, out, into } = planned;
  if (into) {
    return putInto(
      items,
      moving.map((node) => node.item.id),
      into,
    );
  }

  const taken = out.size > 0 ? takeOut(items, out) : items;
  let next = [...putIn(taken, new Set(moving.map((node) => node.item.id)), drop.parent, measure)];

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
