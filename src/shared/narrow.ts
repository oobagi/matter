/**
 * A narrow window under a finger: a phone held upright. There a panel lies over the board,
 * so only one is open at a time, and the tools are in two rows with the view
 * bar over them. These are the numbers and the rules for that, kept apart
 * from the page so they can be tested. The stylesheet has the same width and
 * the same room for the bars.
 */
import type { Rect, Size } from "./geometry.ts";

/** A window narrower than this is narrow. */
export const NARROW = 600;
/** How much of the bottom of a narrow window the two rows of tools and the view bar take, with the gap over them. */
export const NARROW_DOCK = 176;
/** The same in Preview, where the one bar that leads back is under the view bar. */
export const NARROW_PREVIEW_DOCK = 132;
/** How much of the top of a narrow window the line with the board's name takes. */
export const NARROW_TOP = 56;
/** How far from the edges of what is free a board is fit there. A wider window keeps more around it. */
export const NARROW_PADDING = 16;

/** A window that has not been measured yet is not narrow. */
export function isNarrowWidth(width: number): boolean {
  return width > 0 && width < NARROW;
}

/** True for a screen as small as a phone's, held either way. */
export function isSmallScreen(screen: Size): boolean {
  return Math.min(screen.w, screen.h) < NARROW;
}

/** What of a narrow window is free for the board: all of its width, between the line with the board's name and the bars. */
export function narrowFreeArea(viewport: Size): Rect {
  return { x: 0, y: NARROW_TOP, w: viewport.w, h: Math.max(200, viewport.h - NARROW_TOP - NARROW_DOCK) };
}

export interface Panels {
  left: boolean;
  right: boolean;
}

/** Which panels are open once one is opened or put away. In a narrow window an open panel lies over the board, so the other gives way to it. */
export function panelsAfter(panels: Panels, side: "left" | "right", open: boolean, narrow: boolean): Panels {
  return open && narrow ? { left: side === "left", right: side === "right" } : { ...panels, [side]: open };
}
