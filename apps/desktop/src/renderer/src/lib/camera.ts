/**
 * Camera math for the canvas. Pure functions, no DOM.
 *
 * A camera maps world coordinates (where frames live) to screen coordinates
 * (pixels inside the canvas element):
 *
 *     screen = world * zoom + (x, y)
 */
export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Rect extends Point, Size {}

export interface Camera extends Point {
  zoom: number;
}

export const MIN_ZOOM = 0.02;
export const MAX_ZOOM = 16;

/** The steps Zoom In and Zoom Out move between. */
const ZOOM_STOPS = [0.02, 0.03, 0.06, 0.13, 0.25, 0.5, 1, 2, 4, 8, 16];

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function panBy(camera: Camera, dx: number, dy: number): Camera {
  return { ...camera, x: camera.x + dx, y: camera.y + dy };
}

/** Change zoom while keeping the world point under `anchor` (a screen point) where it is. */
export function zoomAt(camera: Camera, anchor: Point, zoom: number): Camera {
  const next = clampZoom(zoom);
  const scale = next / camera.zoom;
  return {
    zoom: next,
    x: anchor.x - (anchor.x - camera.x) * scale,
    y: anchor.y - (anchor.y - camera.y) * scale,
  };
}

/** Zoom for a wheel or pinch gesture. Equal finger travel gives an equal ratio at any zoom. */
export function wheelZoom(zoom: number, deltaY: number): number {
  return clampZoom(zoom * Math.exp(-deltaY * 0.01));
}

/** The next stop above (`direction` 1) or below (-1) the current zoom. */
export function nextZoomStop(zoom: number, direction: 1 | -1): number {
  const epsilon = 1e-6;
  if (direction === 1) {
    return ZOOM_STOPS.find((stop) => stop > zoom + epsilon) ?? MAX_ZOOM;
  }
  return ZOOM_STOPS.findLast((stop) => stop < zoom - epsilon) ?? MIN_ZOOM;
}

export function screenToWorld(camera: Camera, point: Point): Point {
  return { x: (point.x - camera.x) / camera.zoom, y: (point.y - camera.y) / camera.zoom };
}

/** The part of the world that is on screen. */
export function visibleRect(camera: Camera, viewport: Size): Rect {
  const origin = screenToWorld(camera, { x: 0, y: 0 });
  return {
    x: origin.x,
    y: origin.y,
    width: viewport.width / camera.zoom,
    height: viewport.height / camera.zoom,
  };
}

/** A camera that centers `rect` in the viewport, zoomed out as far as needed to show all of it. */
export function fitRect(
  rect: Rect,
  viewport: Size,
  { padding = 80, maxZoom = 1 }: { padding?: number; maxZoom?: number } = {},
): Camera {
  const availableWidth = Math.max(1, viewport.width - padding * 2);
  const availableHeight = Math.max(1, viewport.height - padding * 2);
  const zoom = clampZoom(
    Math.min(maxZoom, availableWidth / Math.max(1, rect.width), availableHeight / Math.max(1, rect.height)),
  );
  return {
    zoom,
    x: (viewport.width - rect.width * zoom) / 2 - rect.x * zoom,
    y: (viewport.height - rect.height * zoom) / 2 - rect.y * zoom,
  };
}

/** The smallest rectangle that contains every given rectangle. */
export function boundsOf(rects: readonly Rect[]): Rect | undefined {
  if (rects.length === 0) return undefined;
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const rect of rects) {
    left = Math.min(left, rect.x);
    top = Math.min(top, rect.y);
    right = Math.max(right, rect.x + rect.width);
    bottom = Math.max(bottom, rect.y + rect.height);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

export function contains(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

export function formatZoom(zoom: number): string {
  return `${Math.round(zoom * 100)}%`;
}
