import type { Rect } from "./camera.ts";

/**
 * Snapping for a frame being dragged. Pure functions, no DOM.
 *
 * When an edge or the center of the dragged frame comes close to an edge or
 * center of another frame, the frame jumps into line and a guide is drawn
 * through everything it lines up with.
 */

/** A line showing what the dragged frame is lined up with. */
export interface Guide {
  /** "x" is a vertical line at a world x. "y" is a horizontal line at a world y. */
  axis: "x" | "y";
  position: number;
  /** Where the line starts and ends along the other axis. */
  start: number;
  end: number;
}

export interface SnapResult {
  /** Where the frame should sit. Whole numbers. */
  x: number;
  y: number;
  guides: Guide[];
}

/** One axis of a rectangle: where it starts and how long it is. */
interface Span {
  start: number;
  length: number;
}

/** The three places on a span that can line up: its start, its middle and its end. */
function anchors(span: Span): [number, number, number] {
  return [span.start, span.start + span.length / 2, span.start + span.length];
}

/**
 * Two anchors this close count as lined up. Half a unit, because a frame sits
 * on whole numbers while the middle of an odd-sized frame falls on a half.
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
  const horizontal = { start: rect.x, length: rect.width };
  const vertical = { start: rect.y, length: rect.height };
  return axis === "x" ? { along: horizontal, across: vertical } : { along: vertical, across: horizontal };
}

/** Guides on one axis for a frame that has already been moved into place. */
function guidesFor(moving: Rect, others: readonly Rect[], axis: "x" | "y"): Guide[] {
  const self = toSpans(moving, axis);
  const guides = new Map<number, Guide>();
  for (const other of others) {
    const spans = toSpans(other, axis);
    for (const target of anchors(spans.along)) {
      if (!anchors(self.along).some((anchor) => Math.abs(anchor - target) <= ALIGNED)) continue;
      // One line per position, long enough to reach every frame on it.
      const start = Math.min(self.across.start, spans.across.start);
      const end = Math.max(self.across.start + self.across.length, spans.across.start + spans.across.length);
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
 * Where a dragged frame should land, and the guides to show.
 *
 * `moving` is the frame where the pointer has put it. `threshold` is how close,
 * in world units, an edge must be to another before it snaps. Each axis snaps
 * on its own. With nothing in reach the frame stays where the pointer put it.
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
