/**
 * The line an arrow draws between its two ends: straight, in right angles, or
 * as one curve. Each end is a box it is attached to, with the side it leaves
 * by when one is fixed, or a point it was left at. No DOM.
 */
import type { Bend, Line, ShapeKind, Side } from "./board.ts";
import { center, hasPoint, type Point, type Rect } from "./geometry.ts";
import { outlinePoint, sideMiddle } from "./shapes.ts";

/** One end of a line: a point on the board, or the box of the item it is attached to. */
export type Place = Point | Attached;

export interface Attached {
  rect: Rect;
  /** The shape drawn in the box, when it is not the box itself. */
  kind?: ShapeKind;
  /** The side the line is fixed to. Left out, it takes the one that faces its other end. */
  side?: Side;
}

export interface RouteOptions {
  line: Line;
  bend?: Bend;
  /** How far short of a box the line stops. */
  gap: number;
  /** How far an elbow runs straight out of a side before it may turn. */
  stub: number;
  /** How round an elbow's corners are. */
  radius: number;
  /** How much further back the line itself stops at each end, to make room for what is drawn there. */
  trimStart?: number;
  trimEnd?: number;
}

/** A stretch of an elbow that can be moved sideways by hand. */
export interface Run {
  /** `x` for a run that goes up and down, which moves across, and `y` for one that goes across. */
  axis: "x" | "y";
  /** Its middle. */
  at: Point;
  length: number;
}

export interface Route {
  /** The line as an SVG path. */
  d: string;
  /** The same line as short straight stretches, for finding a place along it and what it touches. */
  flat: Point[];
  /** How long `flat` is. */
  length: number;
  /** Where each end comes to a point, and the way the line is heading there, in radians. */
  start: Point;
  end: Point;
  startAngle: number;
  endAngle: number;
  /** The stretches of an elbow that can be moved. */
  runs: Run[];
}

const OUT: Readonly<Record<Side, Point>> = { top: { x: 0, y: -1 }, right: { x: 1, y: 0 }, bottom: { x: 0, y: 1 }, left: { x: -1, y: 0 } };

function isAttached(place: Place): place is Attached {
  return "rect" in place;
}

function spot(place: Place): Point {
  return isAttached(place) ? center(place.rect) : place;
}

function boxOf(place: Place): Rect {
  return isAttached(place) ? place.rect : { x: place.x, y: place.y, w: 0, h: 0 };
}

/**
 * The side of a box that faces something else. Beside it, the side toward it. Above or below, likewise.
 * Off a corner, the line makes one turn: it leaves the first box up or down and comes into the second from the side.
 */
export function facingSide(rect: Rect, other: Rect, first: boolean): Side {
  const right = other.x - (rect.x + rect.w);
  const left = rect.x - (other.x + other.w);
  const below = other.y - (rect.y + rect.h);
  const above = rect.y - (other.y + other.h);
  const across = Math.max(right, left);
  const down = Math.max(below, above);
  const sideways: Side = right >= left ? "right" : "left";
  const upright: Side = below >= above ? "bottom" : "top";
  if (across >= 0 && down >= 0) return first ? upright : sideways;
  if (across >= 0) return sideways;
  if (down >= 0) return upright;
  // One over the other: by which way the middles lie furthest apart.
  const from = center(rect);
  const to = center(other);
  return Math.abs(to.x - from.x) >= Math.abs(to.y - from.y) ? (to.x >= from.x ? "right" : "left") : to.y >= from.y ? "bottom" : "top";
}

interface End {
  /** Where the line meets this end. */
  at: Point;
  /** The way out of the item here. For an end left at a point it is only the way the line is best taken. */
  out: Point;
  /** True when `out` is the side of an item, which the line must not double back over. */
  fixed: boolean;
  rect: Rect | undefined;
}

function add(a: Point, b: Point, scale = 1): Point {
  return { x: a.x + b.x * scale, y: a.y + b.y * scale };
}

function dot(a: Point, b: Point): number {
  return a.x * b.x + a.y * b.y;
}

function minus(a: Point, b: Point): Point {
  return { x: a.x - b.x, y: a.y - b.y };
}

/** An end on a box: at the middle of a side, `gap` out from it. */
function sideEnd(place: Attached, other: Place, first: boolean, gap: number): End {
  const side = place.side ?? facingSide(place.rect, boxOf(other), first);
  return { at: add(sideMiddle(place.rect, side, place.kind), OUT[side], gap), out: OUT[side], fixed: true, rect: place.rect };
}

/** The way a line is best taken from an end left at a point, given the end it goes to. */
function looseOut(at: Point, other: End): Point {
  const delta = minus(other.at, at);
  if (other.fixed) {
    // Ahead of the side it comes from, it faces that side. Off to one side of it, it is come at from across.
    const along = -dot(delta, other.out);
    const offside = Math.abs(other.out.x !== 0 ? delta.y : delta.x);
    if (along > 0 && along >= offside) return { x: -other.out.x, y: -other.out.y };
    return other.out.x !== 0 ? { x: 0, y: Math.sign(delta.y) || 1 } : { x: Math.sign(delta.x) || 1, y: 0 };
  }
  return Math.abs(delta.x) >= Math.abs(delta.y) ? { x: Math.sign(delta.x) || 1, y: 0 } : { x: 0, y: Math.sign(delta.y) || 1 };
}

function endsOf(from: Place, to: Place, gap: number): [End, End] {
  const start: End | undefined = isAttached(from) ? sideEnd(from, to, true, gap) : undefined;
  const end: End | undefined = isAttached(to) ? sideEnd(to, from, false, gap) : undefined;
  const loose = (place: Place, other: End | undefined, otherPlace: Place): End => {
    const at = place as Point;
    const facing = other ?? { at: spot(otherPlace), out: { x: 0, y: 0 }, fixed: false, rect: undefined };
    return { at, out: looseOut(at, facing), fixed: false, rect: undefined };
  };
  const first = start ?? loose(from, end, to);
  const second = end ?? loose(to, start, from);
  // Two loose ends face each other.
  if (!start && !end) second.out = { x: -first.out.x, y: -first.out.y };
  return [first, second];
}

/** A list of corners with none twice over and none in the middle of a straight stretch. */
function tidy(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const point of points) {
    const last = out.at(-1);
    if (last && Math.abs(last.x - point.x) < 0.01 && Math.abs(last.y - point.y) < 0.01) continue;
    const before = out.at(-2);
    if (last && before) {
      const inLine = (Math.abs(before.x - last.x) < 0.01 && Math.abs(last.x - point.x) < 0.01) || (Math.abs(before.y - last.y) < 0.01 && Math.abs(last.y - point.y) < 0.01);
      // A stretch that turns back over itself is kept, so the line still reaches where it was sent.
      const onward = dot(minus(last, before), minus(point, last)) >= 0;
      if (inLine && onward) out.pop();
    }
    out.push(point);
  }
  return out;
}

/** True when a run placed by hand can be reached from both ends without the line doubling back over a side. */
function canBend(bend: Bend, start: End, end: End, first: Point, last: Point): boolean {
  const axis = "x" in bend ? "x" : "y";
  const value = "x" in bend ? bend.x : bend.y;
  const clear = (side: End, from: Point) => !side.fixed || side.out[axis] === 0 || (value - from[axis]) * side.out[axis] >= 0;
  return clear(start, first) && clear(end, last);
}

/** The corners of a line in right angles from one end to the other. */
function elbow(start: End, end: End, stub: number, bend: Bend | undefined): Point[] {
  // A side is left straight out for a little way before the line may turn. Toward an end left at a point just in front of it, for no more than half the way there.
  const reach = (side: End, other: End): number => {
    if (!side.fixed) return 0;
    const ahead = dot(minus(other.at, side.at), side.out);
    return other.fixed || ahead <= 0 ? stub : Math.min(stub, ahead / 2);
  };
  const first = add(start.at, start.out, reach(start, end));
  const last = add(end.at, end.out, reach(end, start));
  if (bend && canBend(bend, start, end, first, last)) {
    if ("x" in bend) return tidy([start.at, first, { x: bend.x, y: first.y }, { x: bend.x, y: last.y }, last, end.at]);
    return tidy([start.at, first, { x: first.x, y: bend.y }, { x: last.x, y: bend.y }, last, end.at]);
  }
  const across = start.out.x !== 0;
  if (across === (end.out.x !== 0)) {
    // Both ends lie along one direction. `a` is that direction and `p` the one across it.
    const a = across ? "x" : "y";
    const p = across ? "y" : "x";
    const point = (along: number, over: number): Point => (across ? { x: along, y: over } : { x: over, y: along });
    if (start.out[a] === -end.out[a]) {
      if ((last[a] - first[a]) * start.out[a] >= 0) {
        // They face each other with room between: out, across in the middle, and in.
        const middle = (first[a] + last[a]) / 2;
        return tidy([start.at, point(middle, start.at[p]), point(middle, end.at[p]), end.at]);
      }
      // They face away from each other: out, around between the two, and back in.
      return tidy([start.at, first, point(first[a], between(start, end, p, stub)), point(last[a], between(start, end, p, stub)), last, end.at]);
    }
    // They face the same way: out past the further one, and back.
    const far = start.out[a] > 0 ? Math.max(first[a], last[a]) : Math.min(first[a], last[a]);
    return tidy([start.at, point(far, start.at[p]), point(far, end.at[p]), end.at]);
  }
  // One end lies across the other. Where their two lines meet is the one corner, when both can reach it going forward.
  const corner = across ? { x: end.at.x, y: start.at.y } : { x: start.at.x, y: end.at.y };
  if (dot(minus(corner, first), start.out) >= 0 && dot(minus(corner, last), end.out) >= 0) return tidy([start.at, corner, end.at]);
  const turn = across ? { x: first.x, y: last.y } : { x: last.x, y: first.y };
  return tidy([start.at, first, turn, last, end.at]);
}

/** Where a line that has to go around runs, across the direction its ends lie along: between the two boxes when there is room, or past them both. */
function between(start: End, end: End, p: "x" | "y", stub: number): number {
  const size = p === "x" ? "w" : "h";
  const a = start.rect;
  const b = end.rect;
  if (!a || !b) {
    const apart = Math.abs(start.at[p] - end.at[p]);
    return apart > stub ? (start.at[p] + end.at[p]) / 2 : Math.max(a ? a[p] + a[size] : start.at[p], b ? b[p] + b[size] : end.at[p]) + stub;
  }
  if (a[p] + a[size] + stub <= b[p]) return (a[p] + a[size] + b[p]) / 2;
  if (b[p] + b[size] + stub <= a[p]) return (b[p] + b[size] + a[p]) / 2;
  return Math.max(a[p] + a[size], b[p] + b[size]) + stub;
}

const n = (value: number) => Math.round(value * 100) / 100;

/** How many straight pieces stand in for a rounded corner or a curve. */
const CORNER_STEPS = 6;
const CURVE_STEPS = 32;

function quadratic(from: Point, control: Point, to: Point, t: number): Point {
  const u = 1 - t;
  return { x: u * u * from.x + 2 * u * t * control.x + t * t * to.x, y: u * u * from.y + 2 * u * t * control.y + t * t * to.y };
}

function cubic(p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return { x: a * p0.x + b * p1.x + c * p2.x + d * p3.x, y: a * p0.y + b * p1.y + c * p2.y + d * p3.y };
}

/** A line through corners, each rounded off, as a path and as short straight stretches along the same line. */
function rounded(corners: Point[], radius: number): { d: string; flat: Point[] } {
  const first = corners[0] as Point;
  let d = `M${n(first.x)},${n(first.y)}`;
  const flat: Point[] = [first];
  for (let index = 1; index < corners.length; index += 1) {
    const corner = corners[index] as Point;
    const before = corners[index - 1] as Point;
    const after = corners[index + 1];
    if (!after) {
      d += ` L${n(corner.x)},${n(corner.y)}`;
      flat.push(corner);
      break;
    }
    const into = Math.hypot(corner.x - before.x, corner.y - before.y);
    const onward = Math.hypot(after.x - corner.x, after.y - corner.y);
    const r = Math.min(radius, into / 2, onward / 2);
    if (r < 0.5) {
      d += ` L${n(corner.x)},${n(corner.y)}`;
      flat.push(corner);
      continue;
    }
    const enter = { x: corner.x - ((corner.x - before.x) / into) * r, y: corner.y - ((corner.y - before.y) / into) * r };
    const leave = { x: corner.x + ((after.x - corner.x) / onward) * r, y: corner.y + ((after.y - corner.y) / onward) * r };
    d += ` L${n(enter.x)},${n(enter.y)} Q${n(corner.x)},${n(corner.y)} ${n(leave.x)},${n(leave.y)}`;
    flat.push(enter);
    for (let step = 1; step <= CORNER_STEPS; step += 1) flat.push(quadratic(enter, corner, leave, step / CORNER_STEPS));
  }
  return { d, flat };
}

function lengthOf(points: readonly Point[]): number {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) total += Math.hypot((points[index] as Point).x - (points[index - 1] as Point).x, (points[index] as Point).y - (points[index - 1] as Point).y);
  return total;
}

function runsOf(corners: readonly Point[], stub: number): Run[] {
  const runs: Run[] = [];
  for (let index = 1; index < corners.length; index += 1) {
    const a = corners[index - 1] as Point;
    const b = corners[index] as Point;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    // A stretch as short as the bit that leaves a side is too short to take hold of.
    if (length <= stub + 8) continue;
    runs.push({ axis: Math.abs(a.x - b.x) < 0.01 ? "x" : "y", at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, length });
  }
  return runs;
}

/** A straight line between two places, or nothing when one is on top of the other. */
function straight(from: Place, to: Place, gap: number): [Point, Point] | undefined {
  const pinned = (place: Place): Point | undefined => {
    if (!isAttached(place)) return place;
    if (place.side) return add(sideMiddle(place.rect, place.side, place.kind), OUT[place.side], gap);
    return undefined;
  };
  const a = pinned(from);
  const b = pinned(to);
  const start = a ?? outlinePoint((from as Attached).rect, b ?? spot(to), gap, (from as Attached).kind);
  const end = b ?? outlinePoint((to as Attached).rect, a ?? spot(from), gap, (to as Attached).kind);
  const around = (rect: Rect): Rect => ({ x: rect.x - gap, y: rect.y - gap, w: rect.w + gap * 2, h: rect.h + gap * 2 });
  // An end left at a point inside the box at the other end has no line to draw.
  if (!isAttached(from) && isAttached(to) && hasPoint(around(to.rect), from)) return undefined;
  if (!isAttached(to) && isAttached(from) && hasPoint(around(from.rect), to)) return undefined;
  if (start.x === end.x && start.y === end.y) return undefined;
  if (isAttached(from) && isAttached(to) && !from.side && !to.side) {
    // Two boxes that overlap too much leave a line that would point the wrong way.
    const way = minus(center(to.rect), center(from.rect));
    if (dot(minus(end, start), way) <= 0) return undefined;
  }
  return [start, end];
}

/** Pull the first and the last point of a line back along it. */
function trimmed(points: Point[], startBy: number, endBy: number): Point[] {
  const out = points.map((point) => ({ ...point }));
  const pull = (at: number, toward: number, by: number) => {
    const a = out[at] as Point;
    const b = out[toward] as Point;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (by <= 0 || length <= by) return;
    out[at] = { x: a.x + ((b.x - a.x) / length) * by, y: a.y + ((b.y - a.y) / length) * by };
  };
  if (out.length >= 2) {
    pull(0, 1, startBy);
    pull(out.length - 1, out.length - 2, endBy);
  }
  return out;
}

/**
 * The line between two places, or nothing when there is none to draw: one end
 * left inside the box at the other, two boxes one over the other, or two points
 * in the same spot.
 */
export function route(from: Place, to: Place, options: RouteOptions): Route | undefined {
  const { line, gap, stub, radius } = options;
  const trimStart = options.trimStart ?? 0;
  const trimEnd = options.trimEnd ?? 0;

  if (line === "straight") {
    const ends = straight(from, to, gap);
    if (!ends) return undefined;
    const [start, end] = ends;
    const flat = trimmed([start, end], trimStart, trimEnd);
    const angle = Math.atan2(end.y - start.y, end.x - start.x);
    return { d: `M${n((flat[0] as Point).x)},${n((flat[0] as Point).y)} L${n((flat[1] as Point).x)},${n((flat[1] as Point).y)}`, flat, length: lengthOf(flat), start, end, startAngle: angle + Math.PI, endAngle: angle, runs: [] };
  }

  // An end left at a point inside the box at the other end has no line to draw.
  if (!isAttached(from) && isAttached(to) && hasPoint(to.rect, from)) return undefined;
  if (!isAttached(to) && isAttached(from) && hasPoint(from.rect, to)) return undefined;
  const [start, end] = endsOf(from, to, gap);
  if (Math.abs(start.at.x - end.at.x) < 0.5 && Math.abs(start.at.y - end.at.y) < 0.5) return undefined;

  if (line === "curved") {
    // One curve that leaves each end straight out, and bows further the further apart they are along the way it leaves.
    const reach = (out: Point) => Math.max(40, (Math.abs(end.at.x - start.at.x) * Math.abs(out.x) + Math.abs(end.at.y - start.at.y) * Math.abs(out.y)) / 2);
    const p0 = add(start.at, start.out, trimStart);
    const p3 = add(end.at, end.out, trimEnd);
    const p1 = add(start.at, start.out, reach(start.out));
    const p2 = add(end.at, end.out, reach(end.out));
    const flat: Point[] = [];
    for (let step = 0; step <= CURVE_STEPS; step += 1) flat.push(cubic(p0, p1, p2, p3, step / CURVE_STEPS));
    return {
      d: `M${n(p0.x)},${n(p0.y)} C${n(p1.x)},${n(p1.y)} ${n(p2.x)},${n(p2.y)} ${n(p3.x)},${n(p3.y)}`,
      flat,
      length: lengthOf(flat),
      start: start.at,
      end: end.at,
      startAngle: Math.atan2(-start.out.y, -start.out.x),
      endAngle: Math.atan2(-end.out.y, -end.out.x),
      runs: [],
    };
  }

  const corners = elbow(start, end, stub, options.bend);
  if (corners.length < 2) return undefined;
  const second = corners[1] as Point;
  const beforeLast = corners.at(-2) as Point;
  const { d, flat } = rounded(trimmed(corners, trimStart, trimEnd), radius);
  return {
    d,
    flat,
    length: lengthOf(flat),
    start: start.at,
    end: end.at,
    startAngle: Math.atan2(start.at.y - second.y, start.at.x - second.x),
    endAngle: Math.atan2(end.at.y - beforeLast.y, end.at.x - beforeLast.x),
    runs: runsOf(corners, stub),
  };
}

/** The point a part of the way along a line, from 0 at its start to 1 at its end, and the way the line is heading there. */
export function pointAlong(flat: readonly Point[], part: number): { at: Point; angle: number } {
  const total = lengthOf(flat);
  let left = Math.min(1, Math.max(0, part)) * total;
  for (let index = 1; index < flat.length; index += 1) {
    const a = flat[index - 1] as Point;
    const b = flat[index] as Point;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= length || index === flat.length - 1) {
      const t = length === 0 ? 0 : Math.min(1, left / length);
      return { at: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, angle: Math.atan2(b.y - a.y, b.x - a.x) };
    }
    left -= length;
  }
  const only = flat[0] ?? { x: 0, y: 0 };
  return { at: only, angle: 0 };
}

/** How far along a line the place on it nearest to a point is, from 0 to 1, and how far from the line the point is. */
export function nearestAlong(flat: readonly Point[], point: Point): { part: number; distance: number } {
  const total = lengthOf(flat);
  let best = { part: 0, distance: Infinity };
  let walked = 0;
  for (let index = 1; index < flat.length; index += 1) {
    const a = flat[index - 1] as Point;
    const b = flat[index] as Point;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const t = length === 0 ? 0 : Math.min(1, Math.max(0, ((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / (length * length)));
    const distance = Math.hypot(point.x - (a.x + (b.x - a.x) * t), point.y - (a.y + (b.y - a.y) * t));
    if (distance < best.distance) best = { part: total === 0 ? 0 : (walked + length * t) / total, distance };
    walked += length;
  }
  return best;
}
