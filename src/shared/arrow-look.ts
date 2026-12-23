/** How an arrow is drawn: how thick, what its dashes are, and the shape at each end. No DOM. */
import type { Head, Thickness } from "./board.ts";
import type { Point } from "./geometry.ts";

/** How thick the line is. */
export const STROKES: Readonly<Record<Thickness, number>> = { thin: 1.5, regular: 2.5, thick: 4.5 };

/** The ink and the gap of a dashed line. Its ends are round, so each dash reads as longer than its ink by the line's own thickness. */
export const DASHES: Readonly<Record<Thickness, readonly [number, number]>> = { thin: [4, 5], regular: [6, 7], thick: [10, 12] };

/** How large the shape at an end is: an arrow's wings and a triangle by their length, a dot and a diamond across. */
export const HEAD_SIZES: Readonly<Record<Thickness, Readonly<Record<Exclude<Head, "none">, number>>>> = {
  thin: { arrow: 9, triangle: 9, dot: 8, diamond: 10 },
  regular: { arrow: 12, triangle: 12, dot: 10, diamond: 13 },
  thick: { arrow: 18, triangle: 18, dot: 15, diamond: 19 },
};

/** How far apart the two sides of an arrow's head open, from the line, in radians. */
const WING = 0.45;
/** How wide a triangle is, as a part of its length. */
const TRIANGLE = 0.92;
/** Half the thickness of the line around a filled end, which softens its corners. The end is drawn this much smaller, so it is the size it says. */
const EDGE = 0.75;

/** How much further back than its point the line itself stops: at the back of a triangle, and in the middle of a dot or a diamond, so a thick line never shows past the point. */
export function headTrim(head: Head, thickness: Thickness): number {
  switch (head) {
    case "none":
    case "arrow":
      return 0;
    case "triangle":
      return HEAD_SIZES[thickness].triangle - EDGE;
    case "dot":
    case "diamond":
      return HEAD_SIZES[thickness][head] / 2;
  }
}

const n = (value: number) => Math.round(value * 100) / 100;

/**
 * The shape at one end of a line, as an SVG path. `tip` is where the end comes to a point and `angle`
 * the way the line is heading there. An arrow is two strokes and is not filled. The rest are.
 */
export function headPath(head: Head, tip: Point, angle: number, thickness: Thickness): { d: string; filled: boolean } | undefined {
  if (head === "none") return undefined;
  const size = HEAD_SIZES[thickness][head];
  const along = { x: Math.cos(angle), y: Math.sin(angle) };
  // A point this far back from the tip, and this far to one side of the line.
  const at = (back: number, side = 0) => `${n(tip.x - along.x * back + along.y * side)},${n(tip.y - along.y * back - along.x * side)}`;
  switch (head) {
    case "arrow": {
      const back = size * Math.cos(WING);
      const side = size * Math.sin(WING);
      return { d: `M${at(back, side)} L${at(0)} L${at(back, -side)}`, filled: false };
    }
    case "triangle": {
      const half = (size * TRIANGLE) / 2;
      return { d: `M${at(EDGE)} L${at(size - EDGE, half)} L${at(size - EDGE, -half)} Z`, filled: true };
    }
    case "dot": {
      const r = size / 2 - EDGE;
      return { d: `M${at(size / 2 - r)} A${n(r)},${n(r)} 0 1 0 ${at(size / 2 + r)} A${n(r)},${n(r)} 0 1 0 ${at(size / 2 - r)} Z`, filled: true };
    }
    case "diamond": {
      const half = size / 2 - EDGE;
      return { d: `M${at(EDGE)} L${at(size / 2, half)} L${at(size - EDGE)} L${at(size / 2, -half)} Z`, filled: true };
    }
  }
}

/**
 * A dashed line's ink and gap, stretched a little so a line of this length starts and ends on a whole dash.
 * `closed` is for an outline, which has no ends: it is fitted so the last gap meets the first dash.
 */
export function fitDashes(length: number, [ink, gap]: readonly [number, number], closed = false): [number, number] {
  if (!(length > 0)) return [ink, gap];
  const count = closed ? Math.max(2, Math.round(length / (ink + gap))) : Math.max(1, Math.round((length + gap) / (ink + gap)));
  const stretch = length / (closed ? count * (ink + gap) : count * (ink + gap) - gap);
  return [n(ink * stretch), n(gap * stretch)];
}
