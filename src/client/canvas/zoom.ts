/**
 * How far the board is zoomed, told to the few things on it that are drawn by
 * it: a name that keeps its size on the screen, a line that stays as thin
 * however far the board is zoomed.
 *
 * `--m-zoom` is a property that is not inherited, and it is written on each
 * thing that reads it, and on nothing else. The board used to say it once, for
 * everything on it to inherit, and after that a stylesheet of a few rules said
 * it. Either way the browser worked out styles far and wide at every step of a
 * zoom. Safari goes over everything on the board whenever a stylesheet
 * changes at all: on a board of 1,366 things that was 100 ms of every step,
 * where scaling the board is 5. Written on a thing, the number costs the style
 * of that thing.
 *
 * So a step of a zoom tells only what is seen to keep its size: the names of
 * the screens, and what is selected. The rest is told once the zoom has come
 * to rest, or when the pointer goes onto it, which is before it is first
 * drawn.
 */
import { EMPTY_ATTRIBUTE } from "../../shared/bridge.ts";

const ZOOM = "--m-zoom";

/** Always there, and seen to keep its size while the board is zoomed: a screen's name and its Preview button. Told at every step. */
export const SEEN: readonly string[] = [".m-frame > .m-title", ".m-screen-play"];

/** Always there, with nothing to see of it: what takes the press for a connector. Told when the zoom rests. */
export const AT_REST: readonly string[] = [".m-arrow-hit"];

/**
 * Drawn by the zoom only on a thing that is pointed at or selected: the line around it, its name tag, the band
 * behind a connector. These are the things that read it themselves, and what reads it straight inside one.
 * A thing is told when the pointer goes onto it and when it is selected.
 */
export const ON_THING: readonly string[] = [".m-note", ".m-text", ".m-image", ".m-shape", ".m-component"];
export const IN_THING: readonly string[] = [".m-component-label", ".m-live", ".m-arrow-band", ".m-arrow-hit"];

/** The same in the page, where the runtime marks a component that is empty. What it draws inside one takes the number from it. */
export const BY_ZOOM_IN_PAGE = `[${EMPTY_ATTRIBUTE}]`;

/** A thing on the board: what the pointer is over, what is selected. */
const THING = ".m-item, .m-arrow";
const CHOSEN = '[data-selected="true"]';

/** How long the zoom is still before what waits for it to rest is told it. */
const REST_MS = 200;
/** Past this many, what is told at every step waits for the zoom to rest as well. */
const FEW = 80;

/** The zoom as it was last said, and the element everything on the board is in. */
let said = "1";
let board: Element | null = null;
/** What is told at every step, found once for the board as it is drawn. */
let seen: Element[] | undefined;
let chosen: Element[] | undefined;
let resting: ReturnType<typeof setTimeout> | undefined;
/** The one rule in the page, what it was last told, and the wait for the runtime to mark what is empty. */
let inPage: CSSStyleRule | undefined;
let pageSaid = "1";
let pageWait: ReturnType<typeof setTimeout> | undefined;

/** Write the zoom on one element, unless it has it. */
function give(element: Element): void {
  const style = (element as HTMLElement | SVGElement).style;
  if (style.getPropertyValue(ZOOM) !== said) style.setProperty(ZOOM, said);
}

/** Tell one thing on the board, and what reads the zoom inside it. */
function tellThing(thing: Element): void {
  give(thing);
  for (const part of thing.querySelectorAll(IN_THING.join(", "))) give(part);
}

/**
 * Tell the page, where a component that is empty is outlined by the zoom. The rule is changed only while something
 * is marked empty: a change to a rule of the page has the browser style the project's components again.
 */
function tellPage(): void {
  if (!inPage || pageSaid === said || !document.querySelector(BY_ZOOM_IN_PAGE)) return;
  inPage.style.setProperty(ZOOM, said);
  pageSaid = said;
}

/** Tell everything that is drawn by the zoom now: the board is at rest, or what is on it has changed. */
function tellAll(): void {
  if (!board) return;
  for (const element of board.querySelectorAll([...SEEN, ...AT_REST].join(", "))) give(element);
  for (const thing of board.querySelectorAll(`${CHOSEN}, :is(${THING}):hover`)) tellThing(thing);
  tellPage();
}

/**
 * Get ready to hand the zoom out, once, before anything is drawn.
 *
 * The property is registered with no type, so that the number is used as it
 * is written. Registered as a number it would be rounded to six digits, and a
 * name tag could land a fraction of a pixel from where it was.
 */
export function followZoom(root: ShadowRoot): void {
  CSS.registerProperty({ name: ZOOM, syntax: "*", inherits: false });
  // The page may replace the sheets it has adopted, so its rule is in an element of its own, as the runtime's rules are.
  const page = document.createElement("style");
  page.id = "matter-zoom";
  page.textContent = `${BY_ZOOM_IN_PAGE} { ${ZOOM}: 1; }`;
  document.head.append(page);
  const rule = page.sheet?.cssRules[0];
  inPage = rule instanceof CSSStyleRule ? rule : undefined;
  // The pointer goes onto a thing: it is told before its line or its name is first painted.
  const onOver = (event: Event) => {
    const thing = event.composedPath().find((node): node is Element => node instanceof Element && node.matches(THING));
    if (thing) tellThing(thing);
  };
  root.addEventListener("pointerover", onOver, true);
  root.addEventListener("mouseover", onOver, true);
}

/** Say how far the board is zoomed now. `world` is the element everything on the board is in. */
export function tellZoom(zoom: number, world: Element | null): void {
  said = String(zoom);
  board = world;
  clearTimeout(resting);
  resting = setTimeout(tellAll, REST_MS);
  if (!world) return;
  seen ??= [...world.querySelectorAll(SEEN.join(", "))];
  chosen ??= [...world.querySelectorAll(CHOSEN)];
  if (seen.length <= FEW) for (const element of seen) give(element);
  if (chosen.length <= FEW) for (const thing of chosen) tellThing(thing);
}

/** Something that is told at every step has just been drawn by itself, or taken away: it is told at once, and those told at every step are found again. */
export function zoomReader(element: Element | null): void {
  seen = undefined;
  if (element) give(element);
}

/**
 * What is drawn on the board, or what is selected on it, is no longer what it was: something new may read the zoom,
 * and is told it before it is painted. The runtime marks an empty component a moment after it is drawn, so the page
 * is asked once more then.
 */
export function zoomReadersChanged(world: Element | null): void {
  board = world;
  seen = undefined;
  chosen = undefined;
  tellAll();
  clearTimeout(pageWait);
  pageWait = setTimeout(tellPage, 300);
}
