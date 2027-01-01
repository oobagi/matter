/**
 * Where the bar of what is selected goes, and the panel with its properties.
 * All of it is in screen space, and none of it knows about the page, so it
 * can be tested.
 *
 * `area` is the part of the window that is free: beside the left panel, and
 * above the tools. On a phone it is also below the line at the top.
 */
import type { Item } from "../../shared/board.ts";
import type { Point, Rect, Size } from "../../shared/geometry.ts";
import { isHeld } from "../../shared/tree.ts";
import { ATTACHES } from "./items.ts";

/** How far the bar and the panel keep from the edges of what is free. */
export const EDGE = 12;
/** How far the panel is from the bar, where one is right under or over the other. */
const BESIDE_BAR = 8;
/** How wide the panel is. On a phone it is as wide as the window. */
export const PANEL_WIDTH = 264;
/** How far a screen is from the bar beside it. */
const BESIDE_SCREEN = 12;
/** The least height that is worth giving the panel on one side of the bar when there is more room on the other. */
const SMALLEST = 120;
/** How much of a tall thing stays in sight over or under its panel on a phone. */
const IN_SIGHT = 96;

/** How far the bar keeps from the thing it is for: past its name and its dots when it is over it, and past its size when it is under. */
export interface Gap {
  over: number;
  under: number;
}

export interface BarPlace extends Point {
  /** Over the thing, or under it. `inside` is at the top of what is free, over the thing itself, when there is no room on either side. `beside` is outside the corner of its screen. */
  at: "over" | "under" | "inside" | "beside";
  /** Which side of the screen it is on, when it is beside one. */
  side?: "left" | "right";
}

export interface PanelPlace extends Point {
  /** How tall it can be. What does not fit scrolls. */
  height: number;
}

/**
 * How far the bar keeps from what is selected. `only` is the one thing that is, or nothing with several selected. One
 * that a connector can be drawn from has a dot off each side, one sized by hand says its size under it, and a
 * component and a screen have a name over them. `quiet` says no dots are shown.
 */
export function gapFor(only: Item | undefined, quiet = false): Gap {
  if (only?.type === "arrow") return { over: 16, under: 16 };
  const component = only?.type === "component";
  if (only && ATTACHES.has(only.type) && !isHeld(only) && !quiet) return { over: component ? 58 : 40, under: component || only.type === "image" ? 62 : 40 };
  if (component) return { over: 28, under: isHeld(only) ? 12 : 36 };
  if (only?.type === "frame") return { over: 32, under: 36 };
  return { over: 12, under: only?.type === "section" ? 36 : 12 };
}

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(value, max));

/** The box the bar and the panel stay in. */
function inside(area: Rect): { left: number; top: number; right: number; bottom: number } {
  return { left: area.x + EDGE, top: area.y + EDGE, right: area.x + area.w - EDGE, bottom: area.y + area.h - EDGE };
}

/**
 * Where the bar goes. Given `screen`, the box of the screen a thing is in, or
 * that is the thing itself, it is outside the screen's top right corner, or
 * its top left one, so nothing of the screen is covered. It goes where the
 * panel would fit too, so opening the panel never moves the bar. Where
 * neither side has the room, and for anything else, it is over the thing, or
 * under it when there is no room over it.
 */
export function placeBar({ thing, screen, bar, gap, area }: { thing: Rect; screen?: Rect | undefined; bar: Size; gap: Gap; area: Rect }): BarPlace {
  const room = inside(area);
  if (screen) {
    const wide = Math.max(bar.w, PANEL_WIDTH);
    const y = clamp(screen.y, room.top, Math.max(room.top, room.bottom - bar.h));
    const right = screen.x + screen.w + BESIDE_SCREEN;
    if (right + wide <= room.right) return { at: "beside", side: "right", x: Math.max(room.left, right), y };
    const left = screen.x - BESIDE_SCREEN;
    if (left - wide >= room.left) return { at: "beside", side: "left", x: Math.min(left, room.right) - bar.w, y };
  }
  const x = Math.max(room.left, Math.min(thing.x + thing.w / 2 - bar.w / 2, room.right - bar.w));
  const above = thing.y - gap.over - bar.h;
  if (above >= room.top) return { at: "over", x, y: above };
  const under = thing.y + thing.h + gap.under;
  return under + bar.h <= room.bottom ? { at: "under", x, y: under } : { at: "inside", x, y: room.top };
}

/** Right under the bar, or right over it when it does not fit there and there is more room that way. */
function againstBar(x: number, bar: Rect, height: number, room: { top: number; bottom: number }): PanelPlace {
  const y = bar.y + bar.h + BESIDE_BAR;
  const under = room.bottom - y;
  const over = bar.y - BESIDE_BAR - room.top;
  if (height <= under || under >= over) return { x, y, height: Math.max(0, under) };
  return { x, y: bar.y - BESIDE_BAR - Math.min(height, over), height: over };
}

/**
 * Where the panel goes in a window with room beside things: to the right of
 * the thing, level with its top and `clear` of it, or to its left when there
 * is no room on the right. Beside a screen it is under the bar. `height` is
 * how tall the panel is with nothing cut off.
 */
export function placePanel({ thing, at, bar, clear, area, height }: { thing: Rect; at: BarPlace; bar: Size; clear: number; area: Rect; height: number }): PanelPlace {
  const room = inside(area);
  const box: Rect = { x: at.x, y: at.y, w: bar.w, h: bar.h };
  if (at.at === "beside") return againstBar(at.side === "left" ? box.x + box.w - PANEL_WIDTH : box.x, box, height, room);
  const tall = Math.min(height, room.bottom - room.top);
  const y = clamp(thing.y, room.top, room.bottom - tall);
  // Near the bottom of the window it moves up, and could come to the level of a bar that is wider than the thing. Then it is past the end of the bar too.
  const level = y < box.y + box.h + BESIDE_BAR && y + tall > box.y - BESIDE_BAR;
  const right = Math.max(thing.x + thing.w + clear, level ? box.x + box.w + BESIDE_BAR : 0, room.left);
  if (right + PANEL_WIDTH <= room.right) return { x: right, y, height: room.bottom - y };
  const left = Math.min(thing.x - clear, level ? box.x - BESIDE_BAR : Infinity, room.right) - PANEL_WIDTH;
  if (left >= room.left) return { x: left, y, height: room.bottom - y };
  // No room on either side of something as wide as the window: over the thing, at the end of the bar.
  return againstBar(room.right - PANEL_WIDTH, box, height, room);
}

/** Where the panel goes on a phone: on the far side of the bar from the thing, as wide as the window. */
export function placePanelNarrow({ at, bar, area, height }: { at: BarPlace; bar: Size; area: Rect; height: number }): PanelPlace {
  const room = inside(area);
  const y = at.y + bar.h + BESIDE_BAR;
  const under = room.bottom - y;
  const over = at.y - BESIDE_BAR - room.top;
  const [far, near] = at.at === "under" ? [under, over] : [over, under];
  const goesUnder = (at.at === "under") === !(far < Math.min(height, SMALLEST) && near > far);
  return goesUnder ? { x: EDGE, y, height: Math.max(0, under) } : { x: EDGE, y: at.y - BESIDE_BAR - Math.min(height, Math.max(0, over)), height: Math.max(0, over) };
}

/**
 * How far the view of a phone moves for the thing, its bar and its panel to
 * be in sight together: nothing when they are. `height` is how tall the
 * panel is, or 0 with none open. A tall thing gives way first, down to a
 * piece of it, and after that the panel scrolls.
 */
export function panToShow({ thing, bar, gap, area, height }: { thing: Rect; bar: Size; gap: Gap; area: Rect; height: number }): Point {
  const room = inside(area);
  const panel = height > 0 ? height + BESIDE_BAR : 0;
  const piece = Math.min(thing.h, IN_SIGHT);
  let y: number;
  if (placeBar({ thing, bar, gap, area }).at === "under") {
    const bottom = thing.y + thing.h;
    y = clamp(bottom, room.top + piece, Math.max(room.top + piece, room.bottom - gap.under - bar.h - panel)) - bottom;
  } else {
    const lowest = room.bottom - piece;
    y = clamp(thing.y, Math.min(lowest, room.top + panel + bar.h + gap.over), lowest) - thing.y;
  }
  // Across, a thing that fits is all in sight, and of a wider one there is a piece.
  const fits = thing.w <= room.right - room.left;
  const x = fits ? clamp(thing.x, room.left, room.right - thing.w) - thing.x : clamp(thing.x, room.left + IN_SIGHT - thing.w, room.right - IN_SIGHT) - thing.x;
  return { x: Math.round(x) || 0, y: Math.round(y) || 0 };
}
