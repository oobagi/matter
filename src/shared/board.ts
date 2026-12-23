/**
 * The board file format. A board is one JSON file in `matter/boards/`, written
 * so a person or an agent can read and edit it by hand. See docs/board-format.md.
 */

export const BOARD_VERSION = 1;

export const NOTE_COLORS = ["yellow", "pink", "blue", "green", "purple", "gray"] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

export const TEXT_SIZES = ["small", "medium", "large", "huge"] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

interface Placed {
  id: string;
  /** What the Layers list calls it. Left out, it goes by what it is: its words, its component, its file. */
  name?: string;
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
}

/** One end of an arrow: the id of the item it is attached to, or a point on the board it was left at. */
export type ArrowEnd = string | { x: number; y: number };

export interface ArrowItem {
  id: string;
  /** What the Layers list calls it. */
  name?: string;
  type: "arrow";
  from: ArrowEnd;
  to: ArrowEnd;
}

export type BoxItem = NoteItem | TextItem | ImageItem | SectionItem | FrameItem | ComponentItem;
export type Item = BoxItem | ArrowItem;
export type ItemType = Item["type"];

export interface Board {
  version: number;
  name: string;
  /** The name of the theme the project's components are shown in. Left out, the project's first. */
  theme?: string;
  items: Item[];
}

export const DEFAULTS = {
  note: { w: 220, h: 220, color: "yellow" as NoteColor },
  text: { size: "medium" as TextSize },
  image: { w: 360, h: 240 },
  section: { w: 640, h: 420, color: "gray" as NoteColor },
  frame: { w: 1440, h: 900 },
};

export function isBox(item: Item): item is BoxItem {
  return item.type !== "arrow";
}

/** The id of what holds an item, when something does. */
export function parentOf(item: Item): string | undefined {
  return item.type === "component" ? item.parent : undefined;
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
  const x = num(point.x);
  const y = num(point.y);
  return x !== undefined && y !== undefined ? { x, y } : undefined;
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
    case "note":
      return { id, type: "note", x, y, w: w ?? DEFAULTS.note.w, h: h ?? DEFAULTS.note.h, color: oneOf(raw.color, NOTE_COLORS, DEFAULTS.note.color), text: str(raw.text) ?? "" };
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
      const box = parent ? {} : { ...(w ? { w } : {}), ...(h ? { h } : {}) };
      const link = str(raw.link)?.trim();
      return { id, type: "component", ...held, x, y, ...box, component, ...(state ? { state } : {}), ...(values && Object.keys(values).length > 0 ? { values } : {}), ...(link ? { link } : {}) };
    }
    case "arrow": {
      const from = arrowEnd(raw.from);
      const to = arrowEnd(raw.to);
      if (!from || !to) return "an arrow needs `from` and `to`, each the id of an item or a point with `x` and `y`";
      return { id, type: "arrow", from, to };
    }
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
    items.push(name ? { ...item, name } : item);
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

  const name = str(file.name)?.trim() || fallbackName;
  const theme = str(file.theme)?.trim();
  return { board: { version: BOARD_VERSION, name, ...(theme ? { theme } : {}), items: linked }, problems };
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

/** True when two ends are the same item, or the same point. */
export function sameEnd(a: ArrowEnd, b: ArrowEnd): boolean {
  if (typeof a === "string" || typeof b === "string") return a === b;
  return a.x === b.x && a.y === b.y;
}

function isPlace(items: Item[], end: ArrowEnd): boolean {
  return typeof end !== "string" || items.some((item) => item.id === end && item.type !== "arrow");
}

const KEY_ORDER = ["id", "type", "name", "parent", "slot", "x", "y", "w", "h", "from", "to", "color", "size", "title", "theme", "page", "src", "component", "state", "values", "link", "text"];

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
