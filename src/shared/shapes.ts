/** The outlines of the shapes a diagram is made of, worked out from a box. No DOM. */
import type { ShapeKind, Side } from "./board.ts";
import { center, type Point, type Rect, type Size } from "./geometry.ts";

/** How thick a shape's border is. It is drawn inside the box, so the outline is half of this in from it. */
export const BORDER = 2;

/** How round the corners are, measured at the box. */
const CORNER = 4;
const ROUND_CORNER = 16;
const DIAMOND_CORNER = 6;
const SLANT_CORNER = 4;

/** How far the top of a parallelogram is pushed over from its bottom. It goes by the width alone, so the lean stays as the shape grows taller. */
export function slantOf(width: number): number {
  return Math.min(24, width / 4);
}

/** How tall half the oval at each end of a cylinder is. Given no height it is what a cylinder of this width has once it is tall enough. */
export function capOf(width: number, height = Infinity): number {
  return Math.min(12, width * 0.08, height / 6);
}

const n = (value: number) => Math.round(value * 100) / 100;

function roundedRect(w: number, h: number, corner: number, inset: number): string {
  const r = Math.max(0, Math.min(corner, w / 2, h / 2) - inset);
  const left = inset;
  const top = inset;
  const right = w - inset;
  const bottom = h - inset;
  if (r === 0) return `M${n(left)},${n(top)} H${n(right)} V${n(bottom)} H${n(left)} Z`;
  return `M${n(left + r)},${n(top)} H${n(right - r)} A${n(r)},${n(r)} 0 0 1 ${n(right)},${n(top + r)} V${n(bottom - r)} A${n(r)},${n(r)} 0 0 1 ${n(right - r)},${n(bottom)} H${n(left + r)} A${n(r)},${n(r)} 0 0 1 ${n(left)},${n(bottom - r)} V${n(top + r)} A${n(r)},${n(r)} 0 0 1 ${n(left + r)},${n(top)} Z`;
}

/** A closed outline through these corners, each rounded by going `radius` along both of its edges, never over half an edge. */
function roundedCorners(corners: readonly Point[], radius: number): string {
  let d = "";
  corners.forEach((corner, index) => {
    const toward = (other: Point): Point => {
      const length = Math.hypot(other.x - corner.x, other.y - corner.y);
      const part = length === 0 ? 0 : Math.min(radius, length / 2) / length;
      return { x: corner.x + (other.x - corner.x) * part, y: corner.y + (other.y - corner.y) * part };
    };
    const before = toward(corners[(index - 1 + corners.length) % corners.length]!);
    const after = toward(corners[(index + 1) % corners.length]!);
    d += `${index === 0 ? "M" : "L"}${n(before.x)},${n(before.y)} Q${n(corner.x)},${n(corner.y)} ${n(after.x)},${n(after.y)} `;
  });
  return `${d}Z`;
}

/**
 * The outline of a shape that fills a box of this size, as SVG paths. `inset` pulls it in from the box
 * on every side, by half the thickness of the line, so the whole line is inside the box. `lid` is
 * what is drawn over the outline and never filled: the front edge of a cylinder's lid.
 */
export function shapePath(kind: ShapeKind, size: Size, inset = BORDER / 2): { outline: string; lid?: string } {
  const { w, h } = size;
  const left = inset;
  const top = inset;
  const right = w - inset;
  const bottom = h - inset;
  switch (kind) {
    case "rectangle":
      return { outline: roundedRect(w, h, CORNER, inset) };
    case "rounded":
      return { outline: roundedRect(w, h, ROUND_CORNER, inset) };
    case "ellipse": {
      const rx = Math.max(0, w / 2 - inset);
      const ry = Math.max(0, h / 2 - inset);
      return { outline: `M${n(left)},${n(h / 2)} A${n(rx)},${n(ry)} 0 1 1 ${n(right)},${n(h / 2)} A${n(rx)},${n(ry)} 0 1 1 ${n(left)},${n(h / 2)} Z` };
    }
    case "diamond":
      return {
        outline: roundedCorners(
          [
            { x: w / 2, y: top },
            { x: right, y: h / 2 },
            { x: w / 2, y: bottom },
            { x: left, y: h / 2 },
          ],
          DIAMOND_CORNER,
        ),
      };
    case "parallelogram": {
      const slant = slantOf(w);
      return {
        outline: roundedCorners(
          [
            { x: left + slant, y: top },
            { x: right, y: top },
            { x: right - slant, y: bottom },
            { x: left, y: bottom },
          ],
          SLANT_CORNER,
        ),
      };
    }
    case "cylinder": {
      const cap = capOf(w, h);
      const rx = Math.max(0, w / 2 - inset);
      const rim = top + cap;
      const foot = bottom - cap;
      return {
        outline: `M${n(left)},${n(rim)} A${n(rx)},${n(cap)} 0 0 1 ${n(right)},${n(rim)} V${n(foot)} A${n(rx)},${n(cap)} 0 0 1 ${n(left)},${n(foot)} Z`,
        lid: `M${n(left)},${n(rim)} A${n(rx)},${n(cap)} 0 0 0 ${n(right)},${n(rim)}`,
      };
    }
  }
}

/** The room kept clear between each side of the box and the words in it, so they stay inside the outline. It goes by the width alone. */
export function sideRoom(kind: ShapeKind, width: number): number {
  switch (kind) {
    case "rectangle":
    case "cylinder":
      return 14;
    case "rounded":
      return 16;
    case "ellipse":
      // The largest box an oval holds is about seven tenths of it each way.
      return n(width * 0.1465 + 4);
    case "diamond":
      // Half of it each way is all a diamond holds.
      return n(width / 4);
    case "parallelogram":
      return n(slantOf(width) + 8);
  }
}

/** The room kept clear over and under the words of a shape drawn at this size. */
export function endRoom(kind: ShapeKind, size: Size): { top: number; bottom: number } {
  switch (kind) {
    case "rectangle":
    case "rounded":
    case "parallelogram":
      return { top: 10, bottom: 10 };
    case "ellipse":
      return { top: n(size.h * 0.1465), bottom: n(size.h * 0.1465) };
    case "diamond":
      return { top: n(size.h / 4), bottom: n(size.h / 4) };
    case "cylinder": {
      const cap = capOf(size.w, size.h);
      return { top: n(2 * cap + 8), bottom: n(cap + 8) };
    }
  }
}

/** How tall a shape this wide must be for words this tall to stay inside its outline. */
export function heightFor(kind: ShapeKind, width: number, words: number): number {
  switch (kind) {
    case "rectangle":
    case "rounded":
    case "parallelogram":
      return Math.ceil(words + 20);
    case "ellipse":
      return Math.ceil(words / 0.707);
    case "diamond":
      return Math.ceil(words * 2);
    case "cylinder":
      return Math.ceil(words + 3 * capOf(width) + 16);
  }
}

/** The middle of one side of the outline drawn in a box. A parallelogram's sides lean, so theirs is in from the box. */
export function sideMiddle(rect: Rect, side: Side, kind?: ShapeKind): Point {
  const middle = center(rect);
  const lean = kind === "parallelogram" ? slantOf(rect.w) / 2 : 0;
  switch (side) {
    case "top":
      return { x: middle.x, y: rect.y };
    case "bottom":
      return { x: middle.x, y: rect.y + rect.h };
    case "left":
      return { x: rect.x + lean, y: middle.y };
    case "right":
      return { x: rect.x + rect.w - lean, y: middle.y };
  }
}

/**
 * Where a line from the middle of a shape toward `toward` leaves its outline, pushed out by `gap`.
 * An oval and a diamond are cut at their own edge. Everything else is cut at its box.
 */
export function outlinePoint(rect: Rect, toward: Point, gap: number, kind?: ShapeKind): Point {
  const from = center(rect);
  const dx = toward.x - from.x;
  const dy = toward.y - from.y;
  if (dx === 0 && dy === 0) return from;
  const a = rect.w / 2;
  const b = rect.h / 2;
  let reach: number;
  if (kind === "ellipse" && a > 0 && b > 0) reach = 1 / Math.hypot(dx / a, dy / b) + gap / Math.hypot(dx, dy);
  else if (kind === "diamond" && a > 0 && b > 0) reach = 1 / (Math.abs(dx) / a + Math.abs(dy) / b) + gap / Math.hypot(dx, dy);
  // A box is cut at the box drawn `gap` around it, so the gap is the same on a side and at a corner.
  else reach = Math.min(dx === 0 ? Infinity : (a + gap) / Math.abs(dx), dy === 0 ? Infinity : (b + gap) / Math.abs(dy));
  return { x: from.x + dx * reach, y: from.y + dy * reach };
}
