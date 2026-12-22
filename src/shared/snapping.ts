import { resizeRect, type Handle, type Rect, type ResizeOptions } from "./geometry.ts";

/**
 * Snapping for a box being dragged or resized. Pure functions, no DOM.
 *
 * When an edge or the center of the dragged box comes close to an edge or
 * center of another item, the box jumps into line and a guide is drawn
 * through everything it lines up with. When it comes close to the spot that
 * leaves equal gaps between it and its neighbors, it jumps there and the
 * gaps are marked.
 */

/** A line showing what the dragged box is lined up with. */
export interface Guide {
  /** "x" is a vertical line at a world x. "y" is a horizontal line at a world y. */
  axis: "x" | "y";
  position: number;
  /** Where the line starts and ends along the other axis. */
  start: number;
  end: number;
}

export interface SnapResult {
  /** Where the box should sit. Whole numbers. */
  x: number;
  y: number;
  guides: Guide[];
}

/** One axis of a rectangle: where it starts and how long it is. */
interface Span {
  start: number;
  length: number;
}

function endOf(span: Span): number {
  return span.start + span.length;
}

/** The three places on a span that can line up: its start, its middle and its end. */
function anchors(span: Span): [number, number, number] {
  return [span.start, span.start + span.length / 2, span.start + span.length];
}

/**
 * Two anchors this close count as lined up. Half a unit, because a box sits
 * on whole numbers while the middle of an odd-sized box falls on a half.
 */
const ALIGNED = 0.5;

/** The smallest shift that lines the moving span up with one of the others, or 0. */
function snapOffset(moving: Span, others: readonly Span[], threshold: number): number {
  let best = 0;
  let bestDistance = Infinity;
  for (const other of others) {
    for (const target of anchors(other)) {
      for (const anchor of anchors(moving)) {
        const offset = target - anchor;
        const distance = Math.abs(offset);
        if (distance <= threshold && distance < bestDistance) {
          best = offset;
          bestDistance = distance;
        }
      }
    }
  }
  return best;
}

function toSpans(rect: Rect, axis: "x" | "y"): { along: Span; across: Span } {
  const horizontal = { start: rect.x, length: rect.w };
  const vertical = { start: rect.y, length: rect.h };
  return axis === "x" ? { along: horizontal, across: vertical } : { along: vertical, across: horizontal };
}

/** Guides on one axis for a box that has already been moved into place. */
function guidesFor(moving: Rect, others: readonly Rect[], axis: "x" | "y"): Guide[] {
  const self = toSpans(moving, axis);
  const guides = new Map<number, Guide>();
  for (const other of others) {
    const spans = toSpans(other, axis);
    for (const target of anchors(spans.along)) {
      if (!anchors(self.along).some((anchor) => Math.abs(anchor - target) <= ALIGNED)) continue;
      // One line per position, long enough to reach every box on it.
      const start = Math.min(self.across.start, spans.across.start);
      const end = Math.max(endOf(self.across), endOf(spans.across));
      const existing = guides.get(target);
      guides.set(target, {
        axis,
        position: target,
        start: Math.min(start, existing?.start ?? start),
        end: Math.max(end, existing?.end ?? end),
      });
    }
  }
  return [...guides.values()].toSorted((a, b) => a.position - b.position);
}

/**
 * Where a dragged box should land, and the guides to show.
 *
 * `moving` is the box where the pointer has put it. `threshold` is how close,
 * in world units, an edge must be to another before it snaps. Each axis snaps
 * on its own. With nothing in reach the box stays where the pointer put it.
 */
export function snapMove(moving: Rect, others: readonly Rect[], threshold: number): SnapResult {
  const dx = snapOffset(
    toSpans(moving, "x").along,
    others.map((other) => toSpans(other, "x").along),
    threshold,
  );
  const dy = snapOffset(
    toSpans(moving, "y").along,
    others.map((other) => toSpans(other, "y").along),
    threshold,
  );
  const placed = { ...moving, x: Math.round(moving.x + dx), y: Math.round(moving.y + dy) };
  return {
    x: placed.x,
    y: placed.y,
    guides: [...guidesFor(placed, others, "x"), ...guidesFor(placed, others, "y")],
  };
}

/** A gap between two neighbors that matches the gap beside it. */
export interface GapGuide {
  /** "x" is a gap between boxes side by side. "y" is a gap between boxes one above the other. */
  axis: "x" | "y";
  /** Where the gap starts and ends along its axis. */
  start: number;
  end: number;
  /** Where its mark sits on the other axis. */
  at: number;
}

/** A place for the moving span that leaves equal gaps, and the gaps it leaves. */
interface GapFit {
  start: number;
  gaps: [number, number][];
}

/**
 * The places along one axis where the moving span would sit with equal gaps:
 * halfway between the neighbor before it and the one after, or one more step
 * along from two neighbors on the same side.
 */
function gapFits(moving: Span, neighbors: readonly Span[]): GapFit[] {
  const middle = moving.start + moving.length / 2;
  const before = neighbors.filter((other) => endOf(other) <= middle).toSorted((a, b) => endOf(b) - endOf(a));
  const after = neighbors.filter((other) => other.start >= middle).toSorted((a, b) => a.start - b.start);
  const left = before[0];
  const right = after[0];
  const fits: GapFit[] = [];
  if (left && right) {
    const room = right.start - endOf(left) - moving.length;
    if (room >= 0) {
      const start = endOf(left) + room / 2;
      fits.push({ start, gaps: [[endOf(left), start], [start + moving.length, right.start]] });
    }
  }
  const farLeft = left && before.find((other) => endOf(other) <= left.start);
  if (left && farLeft) {
    const gap = left.start - endOf(farLeft);
    fits.push({ start: endOf(left) + gap, gaps: [[endOf(farLeft), left.start], [endOf(left), endOf(left) + gap]] });
  }
  const farRight = right && after.find((other) => other.start >= endOf(right));
  if (right && farRight) {
    const gap = farRight.start - endOf(right);
    const start = right.start - gap - moving.length;
    fits.push({ start, gaps: [[start + moving.length, right.start], [endOf(right), farRight.start]] });
  }
  return fits;
}

/** The boxes that sit beside `moving` along an axis: the ones it overlaps on the other axis. */
function beside(moving: Rect, others: readonly Rect[], axis: "x" | "y"): Span[] {
  const self = toSpans(moving, axis);
  return others
    .map((other) => toSpans(other, axis))
    .filter((spans) => spans.across.start < endOf(self.across) && endOf(spans.across) > self.across.start)
    .map((spans) => spans.along);
}

/** The shift along one axis that leaves equal gaps, when one is within `threshold`. */
function gapOffset(moving: Rect, others: readonly Rect[], axis: "x" | "y", threshold: number): number {
  const self = toSpans(moving, axis).along;
  let best = 0;
  let bestDistance = Infinity;
  for (const fit of gapFits(self, beside(moving, others, axis))) {
    const distance = Math.abs(fit.start - self.start);
    if (distance <= threshold && distance < bestDistance) {
      best = fit.start - self.start;
      bestDistance = distance;
    }
  }
  return best;
}

/** The equal gaps around a box that has already been moved into place. */
export function gapGuides(placed: Rect, others: readonly Rect[]): GapGuide[] {
  const guides = new Map<string, GapGuide>();
  for (const axis of ["x", "y"] as const) {
    const self = toSpans(placed, axis);
    const at = self.across.start + self.across.length / 2;
    for (const fit of gapFits(self.along, beside(placed, others, axis))) {
      // A whole unit of slack: the box sits on whole numbers, and an odd amount of room cannot be halved evenly.
      if (Math.abs(fit.start - self.along.start) > 1) continue;
      for (const [start, end] of fit.gaps) {
        // The gaps next to the box are drawn up to where the box really is.
        const from = start === fit.start + self.along.length ? endOf(self.along) : start;
        const to = end === fit.start ? self.along.start : end;
        if (to - from < 1) continue;
        guides.set(`${axis}:${from}:${to}`, { axis, start: from, end: to, at });
      }
    }
  }
  return [...guides.values()];
}

/**
 * Where a dragged box should land: lined up with its neighbors where an edge
 * or a center is in reach, and otherwise evenly spaced between them where
 * that is. Each axis is decided on its own, and lining up wins.
 */
export function snapBox(moving: Rect, others: readonly Rect[], threshold: number): SnapResult & { gaps: GapGuide[] } {
  const lined = snapMove(moving, others, threshold);
  const linedOn = (axis: "x" | "y") => lined.guides.some((guide) => guide.axis === axis);
  const x = linedOn("x") ? lined.x : Math.round(moving.x + gapOffset(moving, others, "x", threshold));
  const y = linedOn("y") ? lined.y : Math.round(moving.y + gapOffset(moving, others, "y", threshold));
  const placed = { ...moving, x, y };
  return { x, y, guides: [...guidesFor(placed, others, "x"), ...guidesFor(placed, others, "y")], gaps: gapGuides(placed, others) };
}

/** Which edge of a box a resize is moving on each axis. `start` is left or top, `end` is right or bottom. */
export interface MovingEdges {
  x?: "start" | "end";
  y?: "start" | "end";
}

/** How far one moving edge must shift to line up with the nearest anchor of another box, or 0. */
function edgeOffset(edge: number, others: readonly Span[], threshold: number): number {
  let best = 0;
  let bestDistance = Infinity;
  for (const other of others) {
    for (const target of anchors(other)) {
      const distance = Math.abs(target - edge);
      if (distance <= threshold && distance < bestDistance) {
        best = target - edge;
        bestDistance = distance;
      }
    }
  }
  return best;
}

/** Guides through the boxes whose anchors one edge of the resized box now sits on. */
function edgeGuides(resized: Rect, edge: number, others: readonly Rect[], axis: "x" | "y"): Guide[] {
  const self = toSpans(resized, axis);
  let guide: Guide | undefined;
  for (const other of others) {
    const spans = toSpans(other, axis);
    if (!anchors(spans.along).some((target) => Math.abs(target - edge) <= ALIGNED)) continue;
    const start = Math.min(self.across.start, spans.across.start);
    const end = Math.max(endOf(self.across), endOf(spans.across));
    guide = { axis, position: edge, start: Math.min(start, guide?.start ?? start), end: Math.max(end, guide?.end ?? end) };
  }
  return guide ? [guide] : [];
}

/**
 * A box being resized, with its moving edges pulled onto the edges and
 * centers of other boxes when they come within `threshold`. Only the moving
 * edges shift: the opposite ones stay put, so the size changes, not the place.
 */
export function snapResize(resizing: Rect, edges: MovingEdges, others: readonly Rect[], threshold: number): { rect: Rect; guides: Guide[] } {
  let { x, y, w, h } = resizing;
  if (edges.x) {
    const edge = edges.x === "start" ? x : x + w;
    const offset = edgeOffset(edge, others.map((other) => toSpans(other, "x").along), threshold);
    if (edges.x === "start") x += offset;
    w += edges.x === "start" ? -offset : offset;
  }
  if (edges.y) {
    const edge = edges.y === "start" ? y : y + h;
    const offset = edgeOffset(edge, others.map((other) => toSpans(other, "y").along), threshold);
    if (edges.y === "start") y += offset;
    h += edges.y === "start" ? -offset : offset;
  }
  const rect = { x, y, w, h };
  return {
    rect,
    guides: [
      ...(edges.x ? edgeGuides(rect, edges.x === "start" ? x : x + w, others, "x") : []),
      ...(edges.y ? edgeGuides(rect, edges.y === "start" ? y : y + h, others, "y") : []),
    ],
  };
}

/** The edges a grip moves, in the words the snapping code uses. */
export function movingEdges(handle: Handle): MovingEdges {
  return {
    ...(handle.includes("w") ? { x: "start" as const } : handle.includes("e") ? { x: "end" as const } : {}),
    ...(handle.includes("n") ? { y: "start" as const } : handle.includes("s") ? { y: "end" as const } : {}),
  };
}

/**
 * A resize by (dx, dy), with the moving edges pulled onto the edges and
 * centers of `others` when they come within `threshold`: the drag to use in
 * its place, the box it gives, and the guides to draw. Keeping the shape
 * turns snapping off: an edge cannot follow both the ratio and a neighbor.
 */
export function resizeSnapped(start: Rect, handle: Handle, dx: number, dy: number, others: readonly Rect[], threshold: number, options: ResizeOptions = {}): { dx: number; dy: number; rect: Rect; guides: Guide[] } {
  const free = resizeRect(start, handle, dx, dy, options);
  if (options.keepAspect) return { dx, dy, rect: free, guides: [] };
  const edges = movingEdges(handle);
  const pulled = snapResize(free, edges, others, threshold).rect;
  // How much further each moving edge has to travel to sit on what it snapped to.
  const moreX = edges.x === "start" ? pulled.x - free.x : edges.x === "end" ? pulled.x + pulled.w - (free.x + free.w) : 0;
  const moreY = edges.y === "start" ? pulled.y - free.y : edges.y === "end" ? pulled.y + pulled.h - (free.y + free.h) : 0;
  const rect = moreX === 0 && moreY === 0 ? free : resizeRect(start, handle, dx + moreX, dy + moreY, options);
  // Guides for where the box ended up, which a size limit can leave short of the line.
  return { dx: dx + moreX, dy: dy + moreY, rect, guides: snapResize(rect, edges, others, ALIGNED).guides };
}
