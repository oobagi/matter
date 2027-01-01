/**
 * Sizes of Matter's own. How large a thing in a container is, is first of all
 * its component's to say, by its controls (`size.ts`). Most components have
 * no control for it, and then Matter says it itself, the way a design tool
 * does: a number of pixels, all the room there is, or only what it needs.
 */

/**
 * A size Matter sets itself on something held, where its component has no
 * control that can say it: a number of pixels, all the room there is, or
 * only what it needs. It is a style on what the component draws, so every
 * component can be sized the same way, whatever its props are.
 */
export type OwnSize = number | "fill" | "hug";

/** The sizes Matter set itself on one held thing. A side left out is as its component and what holds it make it. */
export interface OwnSizes {
  w?: OwnSize;
  h?: OwnSize;
}

/** One side as the file may say it, or nothing for anything else. */
export function ownSize(value: unknown): OwnSize | undefined {
  if (value === "fill" || value === "hug") return value;
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

/** What a file says under `sized`, with anything that is not a size left out. Nothing, when nothing is left. */
export function ownSizes(value: unknown): OwnSizes | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const w = ownSize(raw.w);
  const h = ownSize(raw.h);
  return w === undefined && h === undefined ? undefined : { ...(w === undefined ? {} : { w }), ...(h === undefined ? {} : { h }) };
}

/** How what holds a thing lays it out: side by side or one under the other in a flex box, and whether it stretches what it holds across that way. Nothing, in ordinary flow. */
export interface Flow {
  direction: "row" | "column";
  stretches: boolean;
}

function sideStyle(size: OwnSize, side: "width" | "height", flow: Flow | undefined): Record<string, string> {
  const along = flow !== undefined && (flow.direction === "row") === (side === "width");
  if (typeof size === "number") return { [side]: `${size}px`, ...(along ? { "flex-grow": "0", "flex-shrink": "0", "flex-basis": "auto" } : {}) };
  if (!flow) return { [side]: size === "fill" ? "100%" : side === "width" ? "fit-content" : "auto" };
  if (along) return size === "fill" ? { "flex-grow": "1", "flex-shrink": "1", "flex-basis": "0%", [`min-${side}`]: "0", [side]: "auto" } : { "flex-grow": "0", "flex-basis": "auto", [side]: "auto" };
  // Across the way it runs. One that hugs is only told so where it would be stretched: anywhere else it is already as large as it needs, in the place its holder puts it.
  if (size === "fill") return { "align-self": "stretch", [side]: "auto" };
  return flow.stretches ? { "align-self": "flex-start", [side]: "auto" } : {};
}

/** The style that gives a held thing the sizes Matter set on it, as CSS declarations, in what holds it. */
export function ownSizeStyle(sized: OwnSizes, flow: Flow | undefined): Record<string, string> {
  return { ...(sized.w === undefined ? {} : sideStyle(sized.w, "width", flow)), ...(sized.h === undefined ? {} : sideStyle(sized.h, "height", flow)) };
}
