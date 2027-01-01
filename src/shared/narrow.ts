/**
 * A narrow window under a finger: a phone held upright. There the board has
 * the whole width, the board's name and the view bar are in a line at the
 * top, the tools are in a row at the bottom, and the panel drops down under
 * the name. These are the numbers for that, kept apart from the page so they
 * can be tested. The stylesheet has the same ones.
 */
import type { Rect, Size } from "./geometry.ts";

/** A window narrower than this is narrow. */
export const NARROW = 600;
/** How much of the bottom of a narrow window the tools take. */
export const NARROW_DOCK = 64;
/** How much of the top of a narrow window the line with the board's name takes. */
export const NARROW_TOP = 60;
/** Where the panel under that line starts, and how much of the window's height it has. */
export const NARROW_PANEL_TOP = 68;
export const NARROW_PANEL_SHARE = 0.5;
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

/** What of a narrow window is free for the board: all of its width, between the line at the top, or the panel under it when that is open, and the tools. */
export function narrowFreeArea(viewport: Size, panelOpen = false): Rect {
  const top = panelOpen ? NARROW_PANEL_TOP + Math.round(viewport.h * NARROW_PANEL_SHARE) : NARROW_TOP;
  return { x: 0, y: top, w: viewport.w, h: Math.max(120, viewport.h - top - NARROW_DOCK) };
}
