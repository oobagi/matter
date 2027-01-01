/**
 * Keeping a board sharp in Safari when it is zoomed past its own size.
 *
 * The board is one element, scaled. Safari draws an element into a picture of
 * its own as soon as something inside it needs one: an area that scrolls, an
 * animation that runs, anything a project's component brings. That picture is
 * made at the size the element is laid out at, and scaling it up only
 * stretches it, so at 400% everything on the board is four times too coarse.
 * Chrome makes the picture at the size it is seen at, and has no such trouble.
 *
 * So where Safari would stretch, the board is laid out larger and scaled by
 * less: CSS `zoom` at a whole number, the level, with the rest of the way left
 * to the scale. At 250% that is three times the size and a scale of 0.83.
 * Every picture Safari makes is then at least as fine as it is seen.
 * Sizes and places read the same under `zoom` as without it
 * (`getBoundingClientRect`, `offsetWidth`, `ResizeObserver`), so nothing that
 * measures the board knows of it.
 *
 * Two costs decide when. Changing the level lays the whole board out again,
 * so it waits for a zoom to rest. And a board laid out much larger than it is
 * seen costs memory by the square, so a zoom that is going out gives the
 * level up as soon as the board is more than twice too large.
 *
 * One thing is not the same. The system font is drawn for its size, and
 * `zoom` makes it a larger size: words set in it run up to a tenth narrower
 * above 100%. A font a project brings is scaled as it is.
 */
import type { Item } from "../../shared/board.ts";
import { MAX_ZOOM } from "../../shared/geometry.ts";

/** Safari, and every browser on an iPhone, which is Safari inside. */
export const SAFARI = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg\//.test(navigator.userAgent);

/** The level a board zoomed to `z` is sharp at, and no larger than it has to be. */
export function levelFor(z: number): number {
  return z <= 1 ? 1 : Math.min(MAX_ZOOM, Math.ceil(z));
}

/**
 * The level to lay the board out at now, from the one it is at. At rest it is the one the zoom calls for. While the
 * zoom is under way it never goes up, and goes down only once the board is more than twice the size it is seen at.
 */
export function nextLevel(level: number, z: number, resting: boolean): number {
  const fits = levelFor(z);
  if (resting) return fits;
  return level > fits && level > 2 * z ? fits : level;
}

let looked: readonly Item[] | undefined;
let found = false;

/** Whether anything on the board is drawn by the project. Only that brings what Safari makes a picture for: a board of notes and shapes is sharp as it is. */
export function hasComponents(items: readonly Item[]): boolean {
  if (items !== looked) {
    looked = items;
    found = items.some((item) => item.type === "component");
  }
  return found;
}
