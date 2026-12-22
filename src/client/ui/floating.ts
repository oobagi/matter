/**
 * Where a menu, popover or tooltip goes: next to the thing that opened it,
 * and always inside the window. Pure functions, no DOM.
 */

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

export type Side = "top" | "bottom" | "left" | "right";
export type Align = "start" | "center" | "end";

export interface PlaceOptions {
  /** The side of the anchor to open on. Flips to the other side when there is no room. */
  side?: Side;
  /** How to line up along that side: with the anchor's start, its middle or its end. */
  align?: Align;
  /** Space between the anchor and the floating box. */
  gap?: number;
  /** Space to keep between the floating box and the window's edge. */
  margin?: number;
}

export interface Placed {
  left: number;
  top: number;
  /** The side it ended up on, after flipping. */
  side: Side;
}

const OPPOSITE: Readonly<Record<Side, Side>> = { top: "bottom", bottom: "top", left: "right", right: "left" };

/** The room on one side of the anchor, along the axis the floating box opens on. */
function roomOn(side: Side, anchor: Box, viewport: Size): number {
  switch (side) {
    case "top":
      return anchor.top;
    case "bottom":
      return viewport.height - (anchor.top + anchor.height);
    case "left":
      return anchor.left;
    case "right":
      return viewport.width - (anchor.left + anchor.width);
  }
}

function alignAlong(align: Align, start: number, length: number, size: number): number {
  if (align === "start") return start;
  if (align === "end") return start + length - size;
  return start + (length - size) / 2;
}

function clamp(value: number, min: number, max: number): number {
  // When the box is larger than the window, its start wins: that is where reading begins.
  return Math.max(min, Math.min(value, max));
}

/** Place a floating box of a known size against an anchor, inside the viewport. */
export function placeFloating(anchor: Box, floating: Size, viewport: Size, options: PlaceOptions = {}): Placed {
  const { side: wanted = "bottom", align = "start", gap = 4, margin = 8 } = options;
  const vertical = wanted === "top" || wanted === "bottom";
  const needed = (vertical ? floating.height : floating.width) + gap + margin;

  // Flip only when the wanted side is too small and the other side has more room.
  let side = wanted;
  if (roomOn(wanted, anchor, viewport) < needed && roomOn(OPPOSITE[wanted], anchor, viewport) > roomOn(wanted, anchor, viewport)) {
    side = OPPOSITE[wanted];
  }

  let left: number;
  let top: number;
  if (vertical) {
    left = alignAlong(align, anchor.left, anchor.width, floating.width);
    top = side === "bottom" ? anchor.top + anchor.height + gap : anchor.top - gap - floating.height;
  } else {
    top = alignAlong(align, anchor.top, anchor.height, floating.height);
    left = side === "right" ? anchor.left + anchor.width + gap : anchor.left - gap - floating.width;
  }

  return {
    left: Math.round(clamp(left, margin, viewport.width - margin - floating.width)),
    top: Math.round(clamp(top, margin, viewport.height - margin - floating.height)),
    side,
  };
}

/** An anchor with no size, for a menu opened at the pointer. */
export function pointBox(x: number, y: number): Box {
  return { left: x, top: y, width: 0, height: 0 };
}
