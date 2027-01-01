/** A small picture of a board: every thing on it as a box, drawn from its file alone, so nothing is started to make it. */
import { DEFAULTS, inPaintedOrder, parseBoard, type Item } from "../shared/board.ts";

export type MapKind = "frame" | "section" | "note" | "shape" | "image" | "text" | "component";

export interface MapBox {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: MapKind;
  /** The color of a note or a section, by its name. */
  color?: string;
}

export interface BoardMap {
  boxes: MapBox[];
  /** The part of the board the picture shows. It is always in the picture's own shape. */
  view: { x: number; y: number; w: number; h: number };
}

/** More than this is not drawn: a picture this small could not show it. */
const MOST = 400;
/** The least the picture shows, so a board with one note on it is not one yellow square. */
const LEAST = { w: 1800, h: 1200 };
/** The picture's shape, which is a tile's. */
const SHAPE = 3 / 2;
/** The size of a thing whose file does not say: its words or its component decide it on the board. */
const UNSAID: Record<"text" | "component", { w: number; h: number }> = { text: { w: 240, h: 32 }, component: { w: 240, h: 120 } };

const sized = (item: Item, side: "w" | "h", otherwise: number): number => {
  const value = (item as unknown as Record<string, unknown>)[side];
  return typeof value === "number" && value > 0 ? value : otherwise;
};

function boxOf(item: Item): MapBox | undefined {
  if (item.type === "arrow" || item.type === "group" || item.hidden) return undefined;
  // What a screen or a component holds has no place of its own: it is wherever that puts it.
  if (item.type === "component" && item.parent !== undefined) return undefined;
  const fallback = item.type === "text" || item.type === "component" ? UNSAID[item.type] : DEFAULTS[item.type];
  const box = { x: item.x, y: item.y, w: sized(item, "w", fallback.w), h: sized(item, "h", fallback.h), kind: item.type };
  return item.type === "note" || item.type === "section" ? { ...box, color: item.color } : box;
}

export function boardMap(text: string): BoardMap {
  let items: Item[] = [];
  try {
    items = parseBoard(text, "").board.items;
  } catch {
    // A file that is not a board has an empty picture.
  }
  const boxes = inPaintedOrder(items)
    .map(boxOf)
    .filter((box) => box !== undefined)
    .slice(0, MOST);
  if (boxes.length === 0) return { boxes, view: { x: 0, y: 0, ...LEAST } };
  const left = Math.min(...boxes.map((box) => box.x));
  const top = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.w));
  const bottom = Math.max(...boxes.map((box) => box.y + box.h));
  // A little room around it all, then as much more as the picture's shape asks for, with the board in the middle.
  let w = Math.max((right - left) * 1.12, LEAST.w);
  let h = Math.max((bottom - top) * 1.12, LEAST.h);
  if (w / h > SHAPE) h = w / SHAPE;
  else w = h * SHAPE;
  return { boxes, view: { x: (left + right - w) / 2, y: (top + bottom - h) / 2, w, h } };
}
