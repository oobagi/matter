import { center, intersects, type Point, type Rect, type Size } from "./geometry.ts";

/**
 * Where something new goes: as near the middle of what the person is looking
 * at as it can be without covering what is already there. Pure functions, no
 * DOM.
 */

/** Space left between a new item and its neighbors. */
export const NEW_ITEM_GAP = 24;

function grow(rect: Rect, by: number): Rect {
  return { x: rect.x - by, y: rect.y - by, w: rect.w + by * 2, h: rect.h + by * 2 };
}

/**
 * The top left corner for a new box of `size`, wanted centered on `middle`.
 *
 * If that spot is free, it is used. Otherwise the box goes beside one of the
 * boxes already there, lined up with it and a gap away, at whichever free
 * spot is nearest the wanted one. There is always one: the far side of the
 * outermost box.
 */
export function placeNew(size: Size, middle: Point, taken: readonly Rect[], gap = NEW_ITEM_GAP): Point {
  const wanted: Rect = { x: Math.round(middle.x - size.w / 2), y: Math.round(middle.y - size.h / 2), ...size };
  // A neighbor closer than the gap counts as covered. One exactly a gap away does not.
  const free = (spot: Rect) => !taken.some((other) => intersects(grow(other, gap), spot));
  if (free(wanted)) return { x: wanted.x, y: wanted.y };

  const spots: Rect[] = taken.flatMap((other) => [
    { ...size, x: other.x + other.w + gap, y: other.y },
    { ...size, x: other.x - size.w - gap, y: other.y },
    { ...size, x: other.x, y: other.y + other.h + gap },
    { ...size, x: other.x, y: other.y - size.h - gap },
  ]);
  let best: Rect | undefined;
  let bestDistance = Infinity;
  for (const spot of spots) {
    if (!free(spot)) continue;
    const at = center(spot);
    const distance = Math.hypot(at.x - middle.x, at.y - middle.y);
    if (distance < bestDistance) {
      best = spot;
      bestDistance = distance;
    }
  }
  const spot = best ?? wanted;
  return { x: Math.round(spot.x), y: Math.round(spot.y) };
}
