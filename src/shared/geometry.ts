/** Rectangles, cameras and the bit of math the canvas needs. No DOM. */

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Size {
  w: number;
  h: number;
}

/** Where the world is drawn: a world point p shows at `p * z + (x, y)`. */
export interface Camera {
  x: number;
  y: number;
  z: number;
}

/** As far out as a zoom by hand goes. */
export const MIN_ZOOM = 0.05;
/** As far out as the view goes by itself, to show all of a board too large for that. */
export const MIN_FIT_ZOOM = 0.01;
export const MAX_ZOOM = 4;

export function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
}

export function toWorld(camera: Camera, screen: Point): Point {
  return { x: (screen.x - camera.x) / camera.z, y: (screen.y - camera.y) / camera.z };
}

export function toScreen(camera: Camera, world: Point): Point {
  return { x: world.x * camera.z + camera.x, y: world.y * camera.z + camera.y };
}

export function rectToScreen(camera: Camera, rect: Rect): Rect {
  return { x: rect.x * camera.z + camera.x, y: rect.y * camera.z + camera.y, w: rect.w * camera.z, h: rect.h * camera.z };
}

/**
 * Change the zoom while the world point under `anchor` (a screen point) stays put. A view that was fitted from
 * further out than a zoom by hand goes can be zoomed in from there, and no further out.
 */
export function zoomAt(camera: Camera, anchor: Point, z: number): Camera {
  const next = Math.min(MAX_ZOOM, Math.max(Math.min(MIN_ZOOM, camera.z), z));
  const world = toWorld(camera, anchor);
  return { x: anchor.x - world.x * next, y: anchor.y - world.y * next, z: next };
}

/** The camera that shows all of `bounds` inside a viewport, never closer than 100% and as far out as it takes, down to 1%. */
export function fitCamera(bounds: Rect, viewport: Size, padding = 80, maxZoom = 1): Camera {
  const roomW = Math.max(1, viewport.w - padding * 2);
  const roomH = Math.max(1, viewport.h - padding * 2);
  const z = Math.max(MIN_FIT_ZOOM, Math.min(maxZoom, roomW / Math.max(1, bounds.w), roomH / Math.max(1, bounds.h)));
  return {
    x: Math.round(viewport.w / 2 - (bounds.x + bounds.w / 2) * z),
    y: Math.round(viewport.h / 2 - (bounds.y + bounds.h / 2) * z),
    z,
  };
}

export function fromPoints(a: Point, b: Point): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

export function union(rects: readonly Rect[]): Rect | undefined {
  if (rects.length === 0) return undefined;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const rect of rects) {
    left = Math.min(left, rect.x);
    top = Math.min(top, rect.y);
    right = Math.max(right, rect.x + rect.w);
    bottom = Math.max(bottom, rect.y + rect.h);
  }
  return { x: left, y: top, w: right - left, h: bottom - top };
}

export function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** True when `inner` lies wholly inside `outer`. */
export function contains(outer: Rect, inner: Rect): boolean {
  return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
}

export function hasPoint(rect: Rect, point: Point): boolean {
  return point.x >= rect.x && point.x <= rect.x + rect.w && point.y >= rect.y && point.y <= rect.y + rect.h;
}

export function center(rect: Rect): Point {
  return { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
}

/** The eight grips of a selection box, named by compass point. */
export const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
export type Handle = (typeof HANDLES)[number];

export interface ResizeOptions {
  minW?: number;
  minH?: number;
  /** Keep the box's shape. A corner then follows whichever way the pointer moved more. */
  keepAspect?: boolean;
}

/** Drag one grip of `rect` by (dx, dy). The opposite side stays where it is. */
export function resizeRect(rect: Rect, handle: Handle, dx: number, dy: number, options: ResizeOptions = {}): Rect {
  const { minW = 1, minH = 1, keepAspect = false } = options;
  const west = handle.includes("w");
  const east = handle.includes("e");
  const north = handle.includes("n");
  const south = handle.includes("s");

  let w = rect.w + (east ? dx : west ? -dx : 0);
  let h = rect.h + (south ? dy : north ? -dy : 0);

  if (keepAspect && rect.w > 0 && rect.h > 0) {
    const ratio = rect.w / rect.h;
    const horizontal = east || west;
    const vertical = north || south;
    if (horizontal && vertical) {
      if (Math.abs(w - rect.w) / rect.w >= Math.abs(h - rect.h) / rect.h) h = w / ratio;
      else w = h * ratio;
    } else if (horizontal) h = w / ratio;
    else w = h * ratio;
    // Both sides are tied by the ratio, so one floor on the width covers both, even past zero.
    w = Math.max(w, minW, minH * ratio);
    h = w / ratio;
  } else {
    w = Math.max(minW, w);
    h = Math.max(minH, h);
  }

  return {
    x: west ? rect.x + rect.w - w : rect.x,
    y: north ? rect.y + rect.h - h : rect.y,
    w,
    h,
  };
}

/** Move and scale `rect` the way its group went from `from` to `to`. */
export function scaleInto(rect: Rect, from: Rect, to: Rect): Rect {
  const sx = from.w > 0 ? to.w / from.w : 1;
  const sy = from.h > 0 ? to.h / from.h : 1;
  return { x: to.x + (rect.x - from.x) * sx, y: to.y + (rect.y - from.y) * sy, w: rect.w * sx, h: rect.h * sy };
}

/** Where a line from the middle of `rect` toward `toward` leaves the box, pushed out by `gap`. */
export function edgePoint(rect: Rect, toward: Point, gap = 0): Point {
  const from = center(rect);
  const dx = toward.x - from.x;
  const dy = toward.y - from.y;
  if (dx === 0 && dy === 0) return from;
  const halfW = rect.w / 2 + gap;
  const halfH = rect.h / 2 + gap;
  const scale = Math.min(dx === 0 ? Infinity : halfW / Math.abs(dx), dy === 0 ? Infinity : halfH / Math.abs(dy));
  return { x: from.x + dx * scale, y: from.y + dy * scale };
}

/** The two ends of an arrow between two boxes, or nothing when they overlap too much to draw one. */
export function arrowEnds(from: Rect, to: Rect, gap = 6): { start: Point; end: Point } | undefined {
  const start = edgePoint(from, center(to), gap);
  const end = edgePoint(to, center(from), gap);
  const pointsTheSameWay = (end.x - start.x) * (center(to).x - center(from).x) + (end.y - start.y) * (center(to).y - center(from).y) > 0;
  return pointsTheSameWay ? { start, end } : undefined;
}

/**
 * The two ends of an arrow whose ends are each a box it is attached to or a
 * point it was left at. A box end stops at the edge of the box, `gap` short of
 * it. Nothing when there is no line to draw: a point inside the box at the
 * other end, or two points in the same place.
 */
export function arrowLine(from: Rect | Point, to: Rect | Point, gap = 6): { start: Point; end: Point } | undefined {
  const fromBox = "w" in from;
  const toBox = "w" in to;
  if (fromBox && toBox) return arrowEnds(from, to, gap);
  const around = (rect: Rect): Rect => ({ x: rect.x - gap, y: rect.y - gap, w: rect.w + gap * 2, h: rect.h + gap * 2 });
  if (fromBox) return hasPoint(around(from), to) ? undefined : { start: edgePoint(from, to, gap), end: to };
  if (toBox) return hasPoint(around(to), from) ? undefined : { start: from, end: edgePoint(to, from, gap) };
  return from.x === to.x && from.y === to.y ? undefined : { start: from, end: to };
}

/** True when the line from `a` to `b` touches `rect`. */
export function lineTouches(rect: Rect, a: Point, b: Point): boolean {
  if (hasPoint(rect, a) || hasPoint(rect, b)) return true;
  const corners: Point[] = [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.w, y: rect.y },
    { x: rect.x + rect.w, y: rect.y + rect.h },
    { x: rect.x, y: rect.y + rect.h },
  ];
  const side = (p: Point, q: Point, r: Point) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  const cross = (p: Point, q: Point) => side(a, b, p) !== side(a, b, q) && side(p, q, a) !== side(p, q, b);
  return corners.some((corner, index) => cross(corner, corners[(index + 1) % 4] as Point));
}

export function round(rect: Rect): Rect {
  return { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.w), h: Math.round(rect.h) };
}

/** How much to shrink something of `size` so all of it shows in `box`. Never more than 1: a small thing is shown at its own size. */
export function fitScale(size: Size, box: Size): number {
  if (size.w <= 0 || size.h <= 0) return 1;
  return Math.max(0, Math.min(1, box.w / size.w, box.h / size.h));
}
