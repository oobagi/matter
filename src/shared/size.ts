/**
 * Sizes set by hand. How large a thing in a container is, is the project's
 * own: a control of its component, and the toggles by which it takes the
 * room that is left. So an edge dragged on a board, and the Width and Height
 * rows in the panel, only ever write those. These are the rules, as pure
 * functions: what a side can be told, what it is told now, which control
 * values say something else, and which of two neighbors an edge sizes.
 */
import type { Control } from "./definitions.ts";
import type { SizeControl, SizedSide } from "./layout.ts";

export const SIZED_SIDES: readonly SizedSide[] = ["width", "height"];

/** A control that can set a size: named sizes, or a number of pixels. */
export type SizeSpec = Extract<Control, { type: "select" | "number" }>;

/** What one side of a held component can be told. */
export interface Sizing {
  side: SizedSide;
  /** The control that sets this side, with the control itself. Left out for a component that has none. */
  size?: SizeControl & { spec: SizeSpec };
  /** The toggles by which it takes the room there is, along the way its holder runs. Empty across that way, and for a component with none. */
  toggles: readonly string[];
  /** The one of them that Fill turns on where the thing is. */
  turnsOn?: string;
}

/** What a side is told now: only what it needs, all the room there is, one of its control's named sizes, or a number. */
export type SizeNow = { kind: "hug" } | { kind: "fill" } | { kind: "named"; value: string } | { kind: "fixed"; value: number };

/** The named sizes of a control: every one of its values but the ones that hug and fill. */
export function namedSizes(sizing: Sizing): string[] {
  const size = sizing.size;
  if (size?.spec.type !== "select") return [];
  return size.spec.options.filter((name) => name !== size.hug && name !== size.fill);
}

/** True when the side can be told to take only what it needs: by its control's own value for that, or with no control, by turning its toggles off. */
export function canHug(sizing: Sizing): boolean {
  return sizing.size ? sizing.size.hug !== undefined : sizing.toggles.length > 0;
}

/** True when the side can be told to take all the room there is: by a toggle, or by its control's own value for that. */
export function canFill(sizing: Sizing): boolean {
  return sizing.turnsOn !== undefined || sizing.size?.fill !== undefined;
}

/** True when the side has a size an edge can be dragged to: a number, or at least one named size. */
export function canDrag(sizing: Sizing | undefined): boolean {
  if (!sizing?.size) return false;
  return sizing.size.spec.type === "number" || namedSizes(sizing).length > 0;
}

/** What a side is told now, read from the component's control values. A toggle that is on wins: the thing takes the room whatever its size says. */
export function sizeNow(sizing: Sizing, values: Record<string, unknown>): SizeNow {
  if (sizing.toggles.some((name) => values[name] === true)) return { kind: "fill" };
  const size = sizing.size;
  if (!size) return { kind: "hug" };
  const value = values[size.control];
  if (size.fill !== undefined && value === size.fill) return { kind: "fill" };
  if (size.hug !== undefined && value === size.hug) return { kind: "hug" };
  if (size.spec.type === "number") return { kind: "fixed", value: typeof value === "number" ? value : size.spec.value };
  return { kind: "named", value: String(value) };
}

export function sameSize(a: SizeNow, b: SizeNow): boolean {
  if (a.kind === "named") return b.kind === "named" && a.value === b.value;
  if (a.kind === "fixed") return b.kind === "fixed" && a.value === b.value;
  return a.kind === b.kind;
}

/**
 * The control values that tell a side something else. A size set by name or
 * by number turns the toggles off, since a thing that takes the room has no
 * size of its own. Filling by a toggle puts the size back to what hugs, so
 * the file does not keep a size that no longer shows. Nothing, when the
 * component cannot be told this.
 */
export function sizePatch(sizing: Sizing, next: SizeNow): Record<string, unknown> | undefined {
  const size = sizing.size;
  const off = Object.fromEntries(sizing.toggles.map((name) => [name, false]));
  switch (next.kind) {
    case "hug":
      if (!canHug(sizing)) return undefined;
      return { ...off, ...(size ? { [size.control]: size.hug } : {}) };
    case "fill":
      if (sizing.turnsOn !== undefined) return { ...off, [sizing.turnsOn]: true, ...(size?.hug !== undefined ? { [size.control]: size.hug } : {}) };
      return size?.fill !== undefined ? { [size.control]: size.fill } : undefined;
    case "named":
      if (size?.spec.type !== "select" || !size.spec.options.includes(next.value)) return undefined;
      return { ...off, [size.control]: next.value };
    case "fixed":
      if (size?.spec.type !== "number") return undefined;
      return { ...off, [size.control]: next.value };
  }
}

/**
 * A size in pixels as a number control takes it: on one of its steps,
 * counted from its smallest value, and within its smallest and largest. It
 * is never the value at which the control hugs, which is not a size.
 */
export function stepped(spec: Extract<Control, { type: "number" }>, raw: number, hug?: number): number {
  const step = spec.step !== undefined && spec.step > 0 ? spec.step : 1;
  const from = spec.min ?? 0;
  const most = spec.max ?? Infinity;
  // With no smallest value said, the smallest size is one step: a thing is never no size at all.
  const least = spec.min ?? step;
  const on = from + Math.round((raw - from) / step) * step;
  // Steps that are not whole numbers would otherwise leave a long tail of digits.
  const value = Math.min(most, Math.max(least, Math.round(on * 1000) / 1000));
  return value === hug ? Math.min(most, value + step) : value;
}

/** A place an edge can stop: one size, and every named value that comes to it. */
export interface Stop {
  size: number;
  values: string[];
}

/** The stops of a control of named sizes, smallest first, from how large the thing was drawn with each. Names that come to the same size share a stop, and one that could not be drawn is left out. */
export function stopsOf(drawn: readonly { value: string; size: number | undefined }[]): Stop[] {
  const stops: Stop[] = [];
  for (const { value, size } of drawn.filter((entry): entry is { value: string; size: number } => entry.size !== undefined).toSorted((a, b) => a.size - b.size)) {
    const last = stops.at(-1);
    if (last && Math.abs(last.size - size) < 0.5) last.values.push(value);
    else stops.push({ size, values: [value] });
  }
  return stops;
}

/** The stop nearest a size. */
export function nearestStop(stops: readonly Stop[], size: number): Stop | undefined {
  let nearest: Stop | undefined;
  for (const stop of stops) if (!nearest || Math.abs(stop.size - size) < Math.abs(nearest.size - size)) nearest = stop;
  return nearest;
}

/** The name a stop is written as: the one the thing has already, when that is one of its names, so nothing is rewritten for no change. */
export function stopValue(stop: Stop, current: string | undefined): string {
  return current !== undefined && stop.values.includes(current) ? current : (stop.values[0] as string);
}

/** One of the two things an edge lies between, as far as the edge goes. */
export interface Neighbor {
  /** What it is called, for the words that say why an edge cannot move. */
  name: string;
  /** True when it has a size to set along the way the container runs. */
  sizes: boolean;
  /** True when it is set to take the room that is left. */
  fills: boolean;
}

/**
 * Which of its two neighbors an edge sizes. The one before it, when that has
 * a size to set and is not set to fill. A thing set to fill takes the room
 * that is left, so the edge after it sizes the one after it instead. When
 * neither can be sized, why not, in words to show.
 */
export function edgeRule(before: Neighbor, after: Neighbor, side: SizedSide): { sizes: "before" | "after" } | { sizes: undefined; why: string } {
  if (!before.fills) return before.sizes ? { sizes: "before" } : { sizes: undefined, why: `${before.name} has no ${side} to set` };
  if (after.fills) return { sizes: undefined, why: "Both are set to Fill" };
  return after.sizes ? { sizes: "after" } : { sizes: undefined, why: `${after.name} has no ${side} to set` };
}

/**
 * A name from code as words: `iconOnly`, `icon_only` and `icon-only` are
 * "Icon only". A run of capitals stays as it is, so `imageURL` is "Image URL".
 * Only what is shown: what is written to the board is the project's own name.
 */
export function sizeWords(name: string): string {
  const parts = name
    .replaceAll(/[_\-\s]+/g, " ")
    .replaceAll(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replaceAll(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((part) => (/^[A-Z0-9]{2,}$/.test(part) ? part : part.toLowerCase()));
  const words = parts.join(" ");
  return words === "" ? name : (words[0] as string).toUpperCase() + words.slice(1);
}
