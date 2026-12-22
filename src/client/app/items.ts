/** What can be done to a list of items. Pure: every function returns a new list. */
import { DEFAULTS, isBox, newId, type ArrowItem, type BoxItem, type Item } from "../../shared/board.ts";
import { contains, resizeRect, round, scaleInto, union, type Handle, type Rect, type Size } from "../../shared/geometry.ts";

/** The size of an item that sizes itself, as last seen on screen. */
export type Measure = (id: string) => Size | undefined;

const FALLBACK: Readonly<Record<BoxItem["type"], Size>> = {
  note: { w: DEFAULTS.note.w, h: DEFAULTS.note.h },
  text: { w: 80, h: 28 },
  image: { w: DEFAULTS.image.w, h: 240 },
  section: { w: DEFAULTS.section.w, h: DEFAULTS.section.h },
  frame: { w: DEFAULTS.frame.w, h: DEFAULTS.frame.h },
  component: { w: 120, h: 40 },
};

/** The box an item takes up in the world. A size the file leaves out comes from the screen. */
export function boundsOf(item: BoxItem, measure: Measure): Rect {
  const seen = measure(item.id);
  const fallback = FALLBACK[item.type];
  const w = ("w" in item ? item.w : undefined) ?? seen?.w ?? fallback.w;
  let h = ("h" in item ? item.h : undefined) ?? seen?.h ?? fallback.h;
  // A note grows to fit its words, so its `h` is the least it can be.
  if (item.type === "note" && seen) h = Math.max(h, seen.h);
  if ((item.type === "text" || (item.type === "image" && item.h === undefined)) && seen) h = seen.h;
  return { x: item.x, y: item.y, w, h };
}

export function boundsOfAll(items: readonly Item[], measure: Measure): Rect | undefined {
  return union(items.filter(isBox).map((item) => boundsOf(item, measure)));
}

/** Back to front: sections, then frames, then everything else in file order. */
export function paintOrder(items: readonly Item[]): BoxItem[] {
  const boxes = items.filter(isBox);
  return [...boxes.filter((item) => item.type === "section"), ...boxes.filter((item) => item.type === "frame"), ...boxes.filter((item) => item.type !== "section" && item.type !== "frame")];
}

/** The front-most box under a world point. */
export function itemAt(items: readonly Item[], measure: Measure, point: { x: number; y: number }): BoxItem | undefined {
  return paintOrder(items)
    .toReversed()
    .find((item) => {
      const box = boundsOf(item, measure);
      return point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h;
    });
}

/**
 * Everything that moves when `ids` are dragged: the items themselves, plus
 * whatever sits wholly inside a section or frame among them.
 */
export function withCarried(items: readonly Item[], ids: readonly string[], measure: Measure): Set<string> {
  const moving = new Set(ids);
  const holders = items.filter((item): item is BoxItem => moving.has(item.id) && (item.type === "section" || item.type === "frame"));
  for (const holder of holders) {
    const outer = boundsOf(holder, measure);
    for (const item of items) {
      if (isBox(item) && !moving.has(item.id) && contains(outer, boundsOf(item, measure))) moving.add(item.id);
    }
  }
  return moving;
}

export function moveBy(items: readonly Item[], origin: readonly Item[], ids: ReadonlySet<string>, dx: number, dy: number): Item[] {
  const start = new Map(origin.filter(isBox).map((item) => [item.id, item]));
  return items.map((item) => {
    const from = start.get(item.id);
    return isBox(item) && from && ids.has(item.id) ? { ...item, x: Math.round(from.x + dx), y: Math.round(from.y + dy) } : item;
  });
}

/** Which grips an item offers. Text only gets wider; a picture keeps its shape. */
export function handlesFor(selected: readonly BoxItem[]): readonly Handle[] {
  if (selected.length === 0) return [];
  if (selected.length > 1) return ["nw", "ne", "se", "sw"];
  const type = selected[0]?.type;
  if (type === "text") return ["e", "w"];
  if (type === "image") return ["nw", "ne", "se", "sw"];
  return ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
}

const MIN_SIZE: Readonly<Record<BoxItem["type"], Size>> = {
  note: { w: 80, h: 48 },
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

/** Drag one grip of the selection by (dx, dy), measured from where the drag began. */
export function resizeItems(items: readonly Item[], origin: readonly Item[], ids: readonly string[], handle: Handle, dx: number, dy: number, measure: Measure): Item[] {
  const start = origin.filter((item): item is BoxItem => isBox(item) && ids.includes(item.id));
  if (start.length === 0) return [...items];
  const next = new Map<string, BoxItem>();

  if (start.length === 1) {
    const item = start[0] as BoxItem;
    const min = MIN_SIZE[item.type];
    next.set(item.id, sized(item, resizeRect(boundsOf(item, measure), handle, dx, dy, { minW: min.w, minH: min.h, keepAspect: item.type === "image" }), handle));
  } else {
    const from = union(start.map((item) => boundsOf(item, measure))) as Rect;
    const to = resizeRect(from, handle, dx, dy, { minW: 24, minH: 24, keepAspect: true });
    for (const item of start) {
      const box = round(scaleInto(boundsOf(item, measure), from, to));
      const keepsW = "w" in item && item.w !== undefined;
      const keepsH = "h" in item && item.h !== undefined;
      next.set(item.id, { ...item, x: box.x, y: box.y, ...(keepsW ? { w: Math.max(1, box.w) } : {}), ...(keepsH ? { h: Math.max(1, box.h) } : {}) } as BoxItem);
    }
  }
  return items.map((item) => next.get(item.id) ?? item);
}

/** Remove items, and any arrow left with a missing end. */
export function removeItems(items: readonly Item[], ids: ReadonlySet<string>): Item[] {
  return items.filter((item) => !ids.has(item.id) && !(item.type === "arrow" && (ids.has(item.from) || ids.has(item.to))));
}

/**
 * Copies of `source` with new ids, moved by (dx, dy). An arrow is copied only
 * when both of its ends are, and then joins the copies.
 */
export function cloneItems(source: readonly Item[], taken: ReadonlySet<string>, dx: number, dy: number): Item[] {
  const used = new Set(taken);
  const ids = new Map<string, string>();
  for (const item of source) {
    const id = newId(item.type, used);
    used.add(id);
    ids.set(item.id, id);
  }
  const copies: Item[] = [];
  for (const item of source) {
    const id = ids.get(item.id) as string;
    if (item.type === "arrow") {
      const from = ids.get(item.from);
      const to = ids.get(item.to);
      if (from && to) copies.push({ id, type: "arrow", from, to } satisfies ArrowItem);
    } else copies.push({ ...item, id, x: Math.round(item.x + dx), y: Math.round(item.y + dy) });
  }
  return copies;
}

/** The items to copy for a selection: the chosen ones, and the arrows that join two of them. */
export function copyable(items: readonly Item[], ids: ReadonlySet<string>): Item[] {
  return items.filter((item) => ids.has(item.id) || (item.type === "arrow" && ids.has(item.from) && ids.has(item.to)));
}

export function reorder(items: readonly Item[], ids: ReadonlySet<string>, to: "front" | "back"): Item[] {
  const chosen = items.filter((item) => ids.has(item.id));
  const rest = items.filter((item) => !ids.has(item.id));
  return to === "front" ? [...rest, ...chosen] : [...chosen, ...rest];
}
