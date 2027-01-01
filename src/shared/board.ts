/**
 * The board file format. A board is one JSON file in `.matter/boards/`, written
 * so a person or an agent can read and edit it by hand. See docs/board-format.md.
 */

import { ownSizes, type OwnSizes } from "./own-size.ts";

/**
 * 2: the order of `items` is the order they are painted in, between things
 * in one place. Before that, sections were painted first, then frames, then
 * the rest, and connectors over everything, whatever order the file had.
 */
export const BOARD_VERSION = 2;

export const NOTE_COLORS = ["yellow", "pink", "blue", "green", "purple", "gray"] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

export const TEXT_SIZES = ["small", "medium", "large", "huge"] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

interface Placed {
  id: string;
  /** What the Layers list calls it. Left out, it goes by what it is: its words, its component, its file. */
  name?: string;
  /** The id of the group it is in. Something a page or a component holds is in none. */
  group?: string;
  /**
   * The id of the section or the screen it is in, or `null` for none: it is
   * then on the board itself, or straight in its group. Left out, where it
   * lies decides, as on a board from before this was kept: it is in the
   * smallest section or screen that wholly holds it.
   */
  in?: string | null;
  /** It cannot be picked or moved on the board, and neither can what it holds. In the Layers list it still can. */
  locked?: true;
  /** It is not drawn, and neither is what it holds. In a layout it takes no room. */
  hidden?: true;
  x: number;
  y: number;
}

/** What an item says when something else holds it. Its place then comes from that, so its `x` and `y` are not kept. */
export interface Held {
  /** The id of what it is in: a component that takes children, or a frame that is a page. Its place among the others there is its place in the file. */
  parent?: string;
  /** Which of a component's slots it is in. Left out, the first. */
  slot?: string;
}

export interface NoteItem extends Placed {
  type: "note";
  w: number;
  h: number;
  text: string;
  color: NoteColor;
  /** `auto`: the words are set as large as fits the note, and smaller as more are typed. Left out, they keep one size. */
  size?: "auto";
}

export interface TextItem extends Placed {
  type: "text";
  /** Left out, the text is as wide as its longest line. */
  w?: number;
  text: string;
  size: TextSize;
}

export interface ImageItem extends Placed {
  type: "image";
  /** Left out, Matter fills the size in from the picture. */
  w?: number;
  h?: number;
  /** A file in `matter/`, such as `assets/photo.png`, or a web address. Left out, it is an empty place a picture is chosen for later. */
  src?: string;
}

export interface SectionItem extends Placed {
  type: "section";
  w: number;
  h: number;
  title: string;
  color: NoteColor;
  /** The name of the theme everything wholly inside it is shown in. Left out, the board's. */
  theme?: string;
}

export interface FrameItem extends Placed {
  type: "frame";
  w: number;
  h: number;
  title: string;
  /** The name of the theme it and everything wholly inside it are shown in. Left out, the board's. */
  theme?: string;
  /** A page: the components put in it are laid out as they would be in the app's own root, one after the other, and it can be exported. */
  page?: true;
}

export interface ComponentItem extends Placed, Held {
  type: "component";
  /** The id of a component definition. */
  component: string;
  /** The label of one of its named states. Left out, it is live and follows `values`. */
  state?: string;
  /** Control values that differ from the definition's own. */
  values?: Record<string, unknown>;
  /** The id of a frame on this board. Under Interact, a click on the component goes there. */
  link?: string;
  /** The box the component lives in. A side left out follows the component's own size. */
  w?: number;
  h?: number;
  /** For one that something holds: the sizes Matter set on it itself, where its own controls cannot say them. */
  sized?: OwnSizes;
}

export const SHAPES = ["rectangle", "rounded", "ellipse", "diamond", "parallelogram", "cylinder"] as const;
export type ShapeKind = (typeof SHAPES)[number];

export const ALIGNS = ["left", "center", "right"] as const;
export type Align = (typeof ALIGNS)[number];

/** A shape with words in it, for a diagram. */
export interface ShapeItem extends Placed {
  type: "shape";
  shape: ShapeKind;
  w: number;
  /** It grows taller than this when the words need it. */
  h: number;
  text: string;
  /** What it is filled with. Left out, the color of paper. */
  fill?: NoteColor | "none";
  /** The color of the line around it. Left out, ink. */
  border?: NoteColor | "none";
  /** The line around it is dashed. */
  dashed?: true;
  /** Left out, small. */
  size?: TextSize;
  /** Left out, the words are in the middle. */
  align?: "left" | "right";
}

export const SIDES = ["top", "right", "bottom", "left"] as const;
export type Side = (typeof SIDES)[number];

/** An end of an arrow fixed to the middle of one side of an item. */
export interface SideEnd {
  item: string;
  side: Side;
}

/**
 * One end of an arrow: the id of the item it is attached to, which it leaves by whichever side
 * faces its other end; an item and the side it is fixed to; or a point on the board it was left at.
 */
export type ArrowEnd = string | SideEnd | { x: number; y: number };

export const LINES = ["straight", "elbow", "curved"] as const;
export type Line = (typeof LINES)[number];

export const HEADS = ["none", "arrow", "triangle", "dot", "diamond"] as const;
export type Head = (typeof HEADS)[number];

export const THICKNESSES = ["thin", "regular", "thick"] as const;
export type Thickness = (typeof THICKNESSES)[number];

/** Where the run of an elbow that was moved by hand sits: `x` for a run that goes up and down, `y` for one that goes across. */
export type Bend = { x: number } | { y: number };

export interface ArrowItem {
  id: string;
  /** What the Layers list calls it. */
  name?: string;
  /** The id of the group it is in. */
  group?: string;
  /**
   * The id of the section or the screen it is in, or `null` for none. Only
   * for one with an end left at a point. One attached at both ends says
   * nothing: it is in the innermost section or screen both of them are in.
   */
  in?: string | null;
  locked?: true;
  hidden?: true;
  type: "arrow";
  from: ArrowEnd;
  to: ArrowEnd;
  /** How the line runs between its ends. Left out, straight. */
  line?: "elbow" | "curved";
  bend?: Bend;
  /** What is drawn at each end. Left out, nothing where it starts and an arrow where it ends. */
  fromHead?: Head;
  toHead?: Head;
  /** Left out, ink. */
  color?: NoteColor;
  /** Left out, regular. */
  thickness?: "thin" | "thick";
  dashed?: true;
  /** Words on the line. */
  label?: string;
  /** How far along the line the words sit, from 0 where it starts to 1 where it ends. Left out, the middle. */
  labelAt?: number;
}

/**
 * Things kept together, to be picked, moved, copied and deleted as one. It
 * has no place and no size: it is where its members are, and each of those
 * says it is in the group with `group`. Only loose things are grouped.
 */
export interface GroupItem {
  id: string;
  /** What the Layers list calls it. Left out, "Group". */
  name?: string;
  type: "group";
  /** The id of the group this one is in. */
  group?: string;
  /** The id of the section or the screen it is in, or `null` for none. Left out, where what is in it lies decides. */
  in?: string | null;
  /** What is in it cannot be picked or moved on the board. */
  locked?: true;
  /** What is in it is not drawn. */
  hidden?: true;
}

export type BoxItem = NoteItem | TextItem | ImageItem | SectionItem | FrameItem | ComponentItem | ShapeItem;
export type Item = BoxItem | ArrowItem | GroupItem;
export type ItemType = Item["type"];

export interface Board {
  version: number;
  name: string;
  /** The name of the theme the project's components are shown in. Left out, the project's first. */
  theme?: string;
  items: Item[];
}

export const DEFAULTS = {
  note: { w: 240, h: 240, color: "yellow" as NoteColor },
  shape: { w: 176, h: 112, shape: "rectangle" as ShapeKind, size: "small" as TextSize },
  arrow: { fromHead: "none" as Head, toHead: "arrow" as Head },
  text: { size: "medium" as TextSize },
  image: { w: 360, h: 240 },
  section: { w: 640, h: 420, color: "gray" as NoteColor },
  frame: { w: 1440, h: 900 },
};

/** How wide and tall a note was made before notes sized their words. One in a file that leaves its size out still is. */
const OLD_NOTE = 220;

export function isBox(item: Item): item is BoxItem {
  return item.type !== "arrow" && item.type !== "group";
}

/** The id of what holds an item, when something does. */
export function parentOf(item: Item): string | undefined {
  return item.type === "component" ? item.parent : undefined;
}

const indexed = new WeakMap<readonly Item[], ReadonlyMap<string, Item>>();

/**
 * The items of a list by their id. It is made once for each list and kept for as long as the list is, so asking about
 * one thing after another on a large board does not go through the whole board each time. A list of items is never
 * changed in place: every change makes a new list, which gets a map of its own.
 */
export function itemsById(items: readonly Item[]): ReadonlyMap<string, Item> {
  let byId = indexed.get(items);
  if (!byId) {
    byId = new Map(items.map((item) => [item.id, item]));
    indexed.set(items, byId);
  }
  return byId;
}

/** True for a frame that is a page. */
export function isPage(item: Item | undefined): item is FrameItem & { page: true } {
  return item?.type === "frame" && item.page === true;
}

/** True for what can hold components by name: a page, or a component, which may have slots. */
/** The frame a click on this component goes to under Interact: the one its `link` names, when that is a frame on the board. */
export function linkedFrame(items: readonly Item[], item: Item | undefined): FrameItem | undefined {
  if (item?.type !== "component" || item.link === undefined) return undefined;
  const found = items.find((other) => other.id === item.link);
  return found?.type === "frame" ? found : undefined;
}

export function canHold(item: Item | undefined): boolean {
  return isPage(item) || item?.type === "component";
}

/** A short id that says what the item is, such as `note-k3f9x2`. */
export function newId(type: ItemType, taken?: ReadonlySet<string>): string {
  for (;;) {
    const id = `${type}-${Math.random().toString(36).slice(2, 8).padEnd(6, "0")}`;
    if (!taken?.has(id)) return id;
  }
}

/** A board's file name, without `.json`: lowercase words joined by dashes. */
export function slugify(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return slug || "board";
}

export function isBoardId(id: string): boolean {
  return /^[a-z0-9][a-z0-9_-]{0,79}$/i.test(id);
}

function num(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? Math.round(value * 100) / 100 : undefined;
}

function size(value: unknown): number | undefined {
  const n = num(value);
  return n !== undefined && n > 0 ? n : undefined;
}

function str(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function oneOf<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return options.includes(value as T) ? (value as T) : fallback;
}

function arrowEnd(value: unknown): ArrowEnd | undefined {
  if (typeof value === "string") return value || undefined;
  if (!value || typeof value !== "object") return undefined;
  const point = value as Record<string, unknown>;
  const item = str(point.item);
  // An item with a side that is not one of the four is attached to the item as a whole.
  if (item) return SIDES.includes(point.side as Side) ? { item, side: point.side as Side } : item;
  const x = num(point.x);
  const y = num(point.y);
  return x !== undefined && y !== undefined ? { x, y } : undefined;
}

/** The id of the item an end is attached to, or nothing for an end left at a point. */
export function endItem(end: ArrowEnd): string | undefined {
  return typeof end === "string" ? end : "item" in end ? end.item : undefined;
}

/** The side an end is fixed to, when it is fixed to one. */
export function endSide(end: ArrowEnd): Side | undefined {
  return typeof end === "object" && "item" in end ? end.side : undefined;
}

/** The point an end was left at, or nothing for one attached to an item. */
export function endPoint(end: ArrowEnd): { x: number; y: number } | undefined {
  return typeof end === "object" && "x" in end ? end : undefined;
}

function bendOf(value: unknown): Bend | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  const x = num(raw.x);
  const y = num(raw.y);
  return x !== undefined ? { x } : y !== undefined ? { y } : undefined;
}

/** What an arrow may say beyond its two ends. Anything left out, or not understood, is how an arrow is drawn when it says nothing. */
function arrowLook(raw: Record<string, unknown>): Partial<ArrowItem> {
  const line = raw.line === "elbow" || raw.line === "curved" ? raw.line : undefined;
  const bend = line === "elbow" ? bendOf(raw.bend) : undefined;
  const fromHead = oneOf(raw.fromHead, HEADS, DEFAULTS.arrow.fromHead);
  const toHead = oneOf(raw.toHead, HEADS, DEFAULTS.arrow.toHead);
  const color = NOTE_COLORS.includes(raw.color as NoteColor) ? (raw.color as NoteColor) : undefined;
  const thickness = raw.thickness === "thin" || raw.thickness === "thick" ? raw.thickness : undefined;
  const label = str(raw.label);
  const at = num(raw.labelAt);
  const labelAt = at === undefined ? undefined : Math.min(1, Math.max(0, at));
  return {
    ...(line ? { line } : {}),
    ...(bend ? { bend } : {}),
    ...(fromHead === DEFAULTS.arrow.fromHead ? {} : { fromHead }),
    ...(toHead === DEFAULTS.arrow.toHead ? {} : { toHead }),
    ...(color ? { color } : {}),
    ...(thickness ? { thickness } : {}),
    ...(raw.dashed === true ? { dashed: true as const } : {}),
    ...(label ? { label } : {}),
    ...(label && labelAt !== undefined && labelAt !== 0.5 ? { labelAt } : {}),
  };
}

/** A fill or a border: one of the colors, `none`, or left out for the usual one. */
function paint(value: unknown): NoteColor | "none" | undefined {
  return value === "none" || NOTE_COLORS.includes(value as NoteColor) ? (value as NoteColor | "none") : undefined;
}

function readItem(raw: Record<string, unknown>, id: string): Item | string {
  const x = num(raw.x) ?? 0;
  const y = num(raw.y) ?? 0;
  const w = size(raw.w);
  const h = size(raw.h);
  const named = str(raw.theme)?.trim();
  const theme = named ? { theme: named } : {};
  const parent = str(raw.parent)?.trim();
  const slot = str(raw.slot)?.trim();
  const held = parent ? { parent, ...(slot ? { slot } : {}) } : {};
  switch (raw.type) {
    case "note": {
      // A note with no size of its own is the size its kind is made at: one that sizes its words, 240, and one from before that, 220.
      const side = raw.size === "auto" ? DEFAULTS.note.w : OLD_NOTE;
      return { id, type: "note", x, y, w: w ?? side, h: h ?? side, color: oneOf(raw.color, NOTE_COLORS, DEFAULTS.note.color), ...(raw.size === "auto" ? { size: "auto" as const } : {}), text: str(raw.text) ?? "" };
    }
    case "shape": {
      const fill = paint(raw.fill);
      const border = paint(raw.border);
      const textSize = oneOf(raw.size, TEXT_SIZES, DEFAULTS.shape.size);
      return {
        id,
        type: "shape",
        shape: oneOf(raw.shape, SHAPES, DEFAULTS.shape.shape),
        x,
        y,
        w: w ?? DEFAULTS.shape.w,
        h: h ?? DEFAULTS.shape.h,
        ...(fill ? { fill } : {}),
        ...(border ? { border } : {}),
        ...(raw.dashed === true ? { dashed: true as const } : {}),
        ...(textSize === DEFAULTS.shape.size ? {} : { size: textSize }),
        ...(raw.align === "left" || raw.align === "right" ? { align: raw.align } : {}),
        text: str(raw.text) ?? "",
      };
    }
    case "text":
      return { id, type: "text", x, y, ...(w ? { w } : {}), size: oneOf(raw.size, TEXT_SIZES, DEFAULTS.text.size), text: str(raw.text) ?? "" };
    case "image": {
      const src = str(raw.src);
      // With no picture it is an empty place for one, which needs a size of its own.
      if (!src) return { id, type: "image", x, y, w: w ?? DEFAULTS.image.w, h: h ?? DEFAULTS.image.h };
      return { id, type: "image", x, y, ...(w ? { w } : {}), ...(h ? { h } : {}), src };
    }
    case "section":
      return { id, type: "section", x, y, w: w ?? DEFAULTS.section.w, h: h ?? DEFAULTS.section.h, color: oneOf(raw.color, NOTE_COLORS, DEFAULTS.section.color), title: str(raw.title) ?? "Section", ...theme };
    case "frame":
      return { id, type: "frame", x, y, w: w ?? DEFAULTS.frame.w, h: h ?? DEFAULTS.frame.h, title: str(raw.title) ?? "Frame", ...theme, ...(raw.page === true ? { page: true as const } : {}) };
    case "component": {
      const component = str(raw.component);
      if (!component) return "a component needs the id of a definition in `component`";
      const state = str(raw.state);
      const values = raw.values && typeof raw.values === "object" && !Array.isArray(raw.values) ? (raw.values as Record<string, unknown>) : undefined;
      // What is held by something else is as large as it is there, so a size in the file means nothing and is dropped.
      const own = parent ? ownSizes(raw.sized) : undefined;
      const box = parent ? (own ? { sized: own } : {}) : { ...(w ? { w } : {}), ...(h ? { h } : {}) };
      const link = str(raw.link)?.trim();
      return { id, type: "component", ...held, x, y, ...box, component, ...(state ? { state } : {}), ...(values && Object.keys(values).length > 0 ? { values } : {}), ...(link ? { link } : {}) };
    }
    case "arrow": {
      const from = arrowEnd(raw.from);
      const to = arrowEnd(raw.to);
      if (!from || !to) return "an arrow needs `from` and `to`, each the id of an item or a point with `x` and `y`";
      return { id, type: "arrow", from, to, ...arrowLook(raw) };
    }
    case "group":
      return { id, type: "group" };
    default:
      return `unknown type ${JSON.stringify(raw.type)}`;
  }
}

export interface ParsedBoard {
  board: Board;
  /** Plain sentences about anything in the file that was skipped or repaired. */
  problems: string[];
}

/**
 * Read a board file. It is forgiving: a missing id, size or color gets a
 * default, and an item that cannot be understood is skipped and reported, so
 * one bad line never loses the rest of the board. Only text that is not JSON
 * at all throws.
 */
export function parseBoard(text: string, fallbackName: string): ParsedBoard {
  const raw: unknown = JSON.parse(text);
  const problems: string[] = [];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { board: { version: BOARD_VERSION, name: fallbackName, items: [] }, problems: ["The file is not a board object."] };
  }
  const file = raw as Record<string, unknown>;
  const list = Array.isArray(file.items) ? file.items : [];
  if (file.items !== undefined && !Array.isArray(file.items)) problems.push("`items` is not a list.");

  const taken = new Set<string>();
  const items: Item[] = [];
  list.forEach((entry: unknown, index) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      problems.push(`Item ${index + 1} is not an object.`);
      return;
    }
    const record = entry as Record<string, unknown>;
    const wanted = str(record.id)?.trim();
    const type = str(record.type) as ItemType | undefined;
    let id = wanted;
    if (!id || taken.has(id)) {
      id = newId(type ?? "note", taken);
      if (wanted) problems.push(`Two items share the id "${wanted}". One was given a new id.`);
    }
    const item = readItem(record, id);
    if (typeof item === "string") {
      problems.push(`Item ${index + 1} was skipped: ${item}.`);
      return;
    }
    taken.add(id);
    // A section or a frame goes by its title.
    const name = item.type === "section" || item.type === "frame" ? undefined : str(record.name)?.trim();
    const group = str(record.group)?.trim();
    // What a page or a component holds is in that, and in no section of its own.
    const within = record.in === null ? null : str(record.in)?.trim() || undefined;
    items.push({ ...item, ...(name ? { name } : {}), ...(group ? { group } : {}), ...(within !== undefined && parentOf(item) === undefined ? { in: within } : {}), ...(record.locked === true ? { locked: true as const } : {}), ...(record.hidden === true ? { hidden: true as const } : {}) });
  });

  const freed = freeStrays(items, problems);
  const kept = freed.filter((item) => {
    if (item.type !== "arrow") return true;
    const ok = !sameEnd(item.from, item.to) && isPlace(freed, item.from) && isPlace(freed, item.to);
    if (!ok) problems.push(`Arrow "${item.id}" was skipped: each end must be an item on the board or a point, and the two must differ.`);
    return ok;
  });

  // A link goes to a frame on this board, and to nothing else.
  const linked = kept.map((item) => {
    if (item.type !== "component" || item.link === undefined || linkedFrame(kept, item)) return item;
    problems.push(`The link on "${item.id}" was dropped: "${item.link}" is not a frame on this board.`);
    const { link: _link, ...rest } = item;
    return rest;
  });

  // A group is two or more loose things, and what is in one says the id of a group that is on the board.
  const grouped = tidyGroups(linked);
  if (grouped !== linked) {
    const left = new Set(grouped.map((item) => item.id));
    const groups = new Set(linked.filter((item) => item.type === "group").map((item) => item.id));
    for (const item of linked) {
      if (!left.has(item.id)) problems.push(`Group "${item.id}" was skipped: a group needs two or more things in it.`);
      else if (item.group !== undefined && !groups.has(item.group)) problems.push(`"${item.id}" was taken out of "${item.group}", which is not a group on this board.`);
      else if (item.group !== undefined && parentOf(item) !== undefined) problems.push(`"${item.id}" was taken out of "${item.group}": "${parentOf(item)}" holds it, and only loose things are grouped.`);
    }
  }

  // What a thing says it is in is a section or a screen on the board, and never itself or something inside it.
  const placed = tidyParents(grouped);
  if (placed !== grouped) {
    for (const [index, item] of placed.entries()) {
      const was = grouped[index] as Item;
      if (was.in !== item.in && typeof was.in === "string") problems.push(`"${item.id}" is not in "${was.in}": ${whyNotIn(grouped, was)}.`);
    }
  }

  const name = str(file.name)?.trim() || fallbackName;
  const theme = str(file.theme)?.trim();
  // A board from before the order of the file was the order of the paint is put in the order it was painted in.
  const version = typeof file.version === "number" ? file.version : 1;
  return { board: { version: BOARD_VERSION, name, ...(theme ? { theme } : {}), items: version < 2 ? inPaintedOrder(placed) : placed }, problems };
}

/** True for an arrow attached to something at both ends. Where it is follows from where those are. */
export function isJoined(item: Item): boolean {
  return item.type === "arrow" && endItem(item.from) !== undefined && endItem(item.to) !== undefined;
}

/** What a thing that says it is in `item.in` is told when it cannot be. */
function whyNotIn(items: readonly Item[], item: Item): string {
  const holder = items.find((other) => other.id === item.in);
  if (isJoined(item)) return "a connector attached at both ends is where its ends are";
  if (!holder) return "nothing on this board has that id";
  if (holder.type !== "section" && holder.type !== "frame") return "only a section or a screen has things in it";
  return "it would be inside itself";
}

/**
 * The same items with what each says it is in put right, which every change
 * to a board ends with. `in` names a section or a screen on the board, and
 * going up from a thing, through what it is in and the group it is in, never
 * comes back to it. One that names anything else is in none. A connector
 * attached at both ends says nothing, and neither does something a page or
 * a component holds. Hands back the list it was given when nothing needed
 * putting right.
 */
export function tidyParents(items: Item[]): Item[] {
  if (!items.some((item) => item.in !== undefined)) return items;
  const byId = itemsById(items);
  const holds = (id: string) => {
    const holder = byId.get(id);
    return holder?.type === "section" || holder?.type === "frame";
  };
  // What is over each thing, as far as the file says: the section or screen it names, or else its group.
  const up = (item: Item): string | undefined => (typeof item.in === "string" && holds(item.in) ? item.in : item.group);
  const drop = new Map<string, null | undefined>();
  for (const item of items) {
    if (item.in === undefined) continue;
    if (parentOf(item) !== undefined || isJoined(item)) drop.set(item.id, undefined);
    else if (item.in !== null && (!holds(item.in) || item.in === item.id)) drop.set(item.id, null);
  }
  for (const item of items) {
    if (typeof item.in !== "string" || drop.has(item.id)) continue;
    const seen = new Set([item.id]);
    for (let at: Item | undefined = byId.get(item.in); at; ) {
      if (seen.has(at.id)) {
        // Round to itself, it is in none. A ring further up is for the things in it to break.
        if (at.id === item.id) drop.set(item.id, null);
        break;
      }
      seen.add(at.id);
      const next: string | undefined = drop.has(at.id) ? at.group : up(at);
      at = next === undefined ? undefined : byId.get(next);
    }
  }
  if (drop.size === 0) return items;
  return items.map((item) => {
    if (!drop.has(item.id)) return item;
    const { in: _in, ...rest } = item;
    return (drop.get(item.id) === null ? { ...rest, in: null } : rest) as Item;
  });
}

/**
 * The same items with their groups put right, which every change to a board
 * ends with. What is in a group says the id of a group that is on the
 * board, is loose, and is never in itself. A group left with one thing in
 * it, or none, is taken away, and the one thing takes its place in whatever
 * group that one was in. Hands back the list it was given when nothing
 * needed putting right.
 */
export function tidyGroups(items: Item[]): Item[] {
  if (!items.some((item) => item.type === "group" || item.group !== undefined)) return items;
  const groups = new Set(items.filter((item) => item.type === "group").map((item) => item.id));
  // The group each thing is in, once what cannot be is left out.
  const up = new Map<string, string | undefined>();
  for (const item of items) up.set(item.id, item.group !== undefined && groups.has(item.group) && item.group !== item.id && parentOf(item) === undefined ? item.group : undefined);
  for (const id of groups) {
    const seen = new Set([id]);
    for (let at = up.get(id); at !== undefined; at = up.get(at)) {
      if (seen.has(at)) {
        up.set(id, undefined);
        break;
      }
      seen.add(at);
    }
  }
  const gone = new Set<string>();
  for (;;) {
    const count = new Map<string, number>();
    for (const [id, to] of up) if (to !== undefined && !gone.has(id)) count.set(to, (count.get(to) ?? 0) + 1);
    const small = [...groups].filter((id) => !gone.has(id) && (count.get(id) ?? 0) < 2);
    if (small.length === 0) break;
    for (const id of small) {
      gone.add(id);
      const outer = up.get(id);
      for (const [member, to] of up) if (to === id) up.set(member, outer);
    }
  }
  let changed = false;
  const byId = new Map(items.map((item) => [item.id, item]));
  const next = items.flatMap((item): Item[] => {
    if (gone.has(item.id)) {
      changed = true;
      return [];
    }
    const to = up.get(item.id);
    if (to === item.group) return [item];
    changed = true;
    const { group: _group, ...rest } = item;
    const freed = (to === undefined ? rest : { ...rest, group: to }) as Item;
    // Straight in a group that is gone, it is in the section or screen the group was in.
    let house = item.in;
    for (let at = item.group; house === null && at !== undefined && gone.has(at); at = byId.get(at)?.group) house = byId.get(at)?.in;
    return [typeof house === "string" && house !== item.in ? ({ ...freed, in: house } as Item) : freed];
  });
  return changed ? next : items;
}

/**
 * The items of a board from version 1, in the order that version painted
 * them: sections, then frames, then the rest, then connectors, and each of
 * those kinds in the order the file had. So an old board looks as it did.
 */
export function inPaintedOrder(items: readonly Item[]): Item[] {
  const rank = (item: Item) => (item.type === "section" ? 0 : item.type === "frame" ? 1 : item.type === "arrow" ? 3 : 2);
  // The sort keeps the file's order within a kind.
  return items.toSorted((a, b) => rank(a) - rank(b));
}

/**
 * An item can only be in something that is on the board, can hold it, and is not inside the item itself.
 * One that names anything else is put on the board on its own, where its `x` and `y` say.
 */
function freeStrays(items: Item[], problems: string[]): Item[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const free = new Set<string>();
  for (const item of items) {
    const parent = parentOf(item);
    if (parent === undefined) continue;
    let why: string | undefined;
    if (!canHold(byId.get(parent))) why = `"${parent}" is not a page or a component on this board`;
    else {
      // Going up from it must end at something that is in nothing, and never come back to it.
      const seen = new Set([item.id]);
      for (let up: string | undefined = parent; up !== undefined; up = parentOf(byId.get(up) as Item)) {
        if (seen.has(up)) {
          why = "it is inside itself";
          break;
        }
        seen.add(up);
        if (!byId.has(up)) break;
      }
    }
    if (why) {
      free.add(item.id);
      problems.push(`"${item.id}" was put on the board on its own: ${why}.`);
    }
  }
  if (free.size === 0) return items;
  return items.map((item) => {
    if (!free.has(item.id) || item.type !== "component") return item;
    const { parent: _parent, slot: _slot, ...rest } = item;
    return rest;
  });
}

/** True when two ends are on the same item, whichever side of it each is on, or at the same point. */
export function sameEnd(a: ArrowEnd, b: ArrowEnd): boolean {
  const first = endItem(a);
  const second = endItem(b);
  if (first !== undefined || second !== undefined) return first === second;
  const from = endPoint(a);
  const to = endPoint(b);
  return from !== undefined && to !== undefined && from.x === to.x && from.y === to.y;
}

function isPlace(items: Item[], end: ArrowEnd): boolean {
  const id = endItem(end);
  return id === undefined || items.some((item) => item.id === id && isBox(item));
}

const KEY_ORDER = ["id", "type", "name", "parent", "slot", "group", "in", "locked", "hidden", "shape", "x", "y", "w", "h", "sized", "from", "to", "line", "bend", "fromHead", "toHead", "color", "fill", "border", "thickness", "dashed", "size", "align", "title", "theme", "page", "src", "component", "state", "values", "link", "label", "labelAt", "text"];

/** JSON on one line, spaced the way a person would write it. */
function inline(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(inline).join(", ")}]`;
  if (value && typeof value === "object") {
    const parts = Object.entries(value)
      .filter(([, entry]) => entry !== undefined)
      .map(([key, entry]) => `${JSON.stringify(key)}: ${inline(entry)}`);
    return parts.length > 0 ? `{ ${parts.join(", ")} }` : "{}";
  }
  return JSON.stringify(value) ?? "null";
}

function itemLine(item: Item): string {
  const record = item as unknown as Record<string, unknown>;
  // What is held by something else has its place from that, so it keeps none of its own.
  const placed = parentOf(item) === undefined;
  const ordered = Object.keys(record)
    .filter((key) => placed || (key !== "x" && key !== "y"))
    .toSorted((a, b) => order(a) - order(b))
    .map((key) => [key, record[key]]);
  return inline(Object.fromEntries(ordered));
}

function order(key: string): number {
  const index = KEY_ORDER.indexOf(key);
  return index === -1 ? KEY_ORDER.length : index;
}

/** Write a board as text: one item per line, keys always in the same order, so diffs stay small. */
export function serializeBoard(board: Board): string {
  const lines = board.items.map((item) => `    ${itemLine(item)}`);
  const items = lines.length > 0 ? `[\n${lines.join(",\n")}\n  ]` : "[]";
  const theme = board.theme ? `\n  "theme": ${JSON.stringify(board.theme)},` : "";
  return `{\n  "version": ${BOARD_VERSION},\n  "name": ${JSON.stringify(board.name)},${theme}\n  "items": ${items}\n}\n`;
}
