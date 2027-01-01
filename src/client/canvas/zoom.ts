/**
 * How far the board is zoomed, told to the few things on it that are drawn by
 * it: a name that keeps its size on the screen, a line that stays as thin
 * however far the board is zoomed.
 *
 * The board used to say it once, on itself, for everything on it to inherit.
 * Every step of a zoom then had the browser work out the style of everything
 * on the board again, for the sake of the few things that read the number. So
 * `--m-zoom` is a property that is not inherited, and only what reads it is
 * given it, by rules whose value is all that a step changes.
 */
import { EMPTY_ATTRIBUTE } from "../../shared/bridge.ts";

const ZOOM = "--m-zoom";

/**
 * What on the board is drawn by the zoom, and is told it at every step. For
 * each rule of the stylesheet that reads `--m-zoom` this has the rule's own
 * selector, or, for a thing that is hidden most of the time, the selectors of
 * the rules that show it. A rule that reads the zoom and is not fed here draws
 * as if the zoom were 1, so a test holds this list against the stylesheet.
 */
export const BY_ZOOM: readonly string[] = [
  // A screen's name and its Preview button are always there.
  ".m-frame > .m-title",
  ".m-screen-play",
  // So is what takes the press for a connector. The band behind one is there only while it is pointed at or selected.
  ".m-arrow-hit",
  '.m-canvas[data-tool="select"] .m-arrow:hover > .m-arrow-band',
  '.m-arrow[data-selected="true"] > .m-arrow-band',
  '.m-canvas[data-tool="select"] .m-arrow[data-selected="true"]:hover > .m-arrow-band',
  // A component's name tag is there only then as well.
  '.m-canvas[data-tool="select"] .m-component:hover > .m-component-label',
  '.m-component[data-selected="true"] > .m-component-label',
  // The line around a component under the pointer.
  '.m-canvas[data-tool="select"] .m-component:hover > .m-live',
  // A dragged component while something would take it.
  '.m-canvas[data-taken="true"] .m-world > .m-component[data-selected="true"]',
];

/**
 * The line around a note, a text, a picture or a shape under the pointer, which is told the zoom apart from the rest.
 * Its rule says `:hover` of the very thing it draws on. When the value of such a rule changes the browser works out
 * the style of every thing the rule could be about, pointed at or not, and on a board of notes that is most of a
 * step. So this rule is told the zoom when the zoom comes to rest, and before that only if the pointer goes onto
 * such a thing. One that is under the pointer while the zoom changes is told by itself.
 */
export const BY_ZOOM_UNDER_POINTER = '.m-canvas[data-tool="select"] :is(.m-note, .m-text, .m-image, .m-shape):hover';
const POINTED_KINDS = ".m-note, .m-text, .m-image, .m-shape";

/**
 * What reads the zoom while it cannot be seen: a component's name tag and the band behind a connector, until a rule
 * above shows one. Nothing of them is drawn, but a hidden name tag still has its size, and how the browser divides
 * what is near it into layers goes by that size, down to the smoothing of a letter's edge. So these are told the
 * zoom as well, once it has come to rest. Everything on the board at rest then has the size it had when everything
 * inherited the number, and no step of a zoom works out the style of a tag nobody sees.
 */
export const BY_ZOOM_AT_REST: readonly string[] = [".m-component-label", ".m-arrow-band"];

/** The same in the page, where the runtime marks a component that is empty. What it draws inside one takes the number from it. */
export const BY_ZOOM_IN_PAGE = `[${EMPTY_ATTRIBUTE}]`;

/** How long the zoom is still before the rules that wait for it to rest are told it. */
const REST_MS = 200;

/** A way to tell one rule the zoom. */
type Tell = (zoom: string) => void;

/** The rules that are told at every step: one among Matter's own styles and one in the page. */
let told: Tell[] = [];
/** The rule for what is under the pointer, the zoom it has yet to be told, and the things that were told by themselves meanwhile. */
let pointed: Tell | undefined;
let owed: string | undefined;
const alone = new Set<HTMLElement>();
/** The rule for what cannot be seen, and the zoom as it was last said. */
let unseen: Tell | undefined;
let said = "1";
let resting: ReturnType<typeof setTimeout> | undefined;

/** Tell the rule for what is under the pointer the zoom it is owed. What was told by itself goes by the rule again. */
function settle(): void {
  if (owed === undefined) return;
  pointed?.(owed);
  owed = undefined;
  for (const element of alone) element.style.removeProperty(ZOOM);
  alone.clear();
}

/** The zoom has come to rest: the rules that waited for that are told it. */
function rest(): void {
  settle();
  unseen?.(said);
}

/**
 * A sheet of one rule among Matter's own styles, and the way to tell the rule the zoom.
 *
 * The rule is written anew each time, and never changed in place through its `style`. Once a rule has been changed
 * in place, Chrome takes several times as long over each thing the rule is about whenever it styles one again, as
 * if it no longer reused what it worked out for the last thing like it. A drag styles every name on the board again
 * at every step, so on a board of 1,345 things rules changed in place made the style work of a step of a drag 6 ms,
 * where rules written anew leave it at the 0.9 ms it was. A step of a zoom costs no more this way.
 */
function ruleIn(root: ShadowRoot, selector: string): Tell {
  const sheet = new CSSStyleSheet();
  const tell: Tell = (zoom) => sheet.replaceSync(`${selector} { ${ZOOM}: ${zoom}; }`);
  tell("1");
  root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  return tell;
}

/**
 * Make the rules that hand the zoom out, once, before anything is drawn.
 *
 * The property is registered with no type, so that the number is used as it
 * is written. Registered as a number it would be rounded to six digits, and a
 * name tag could land a fraction of a pixel from where it was.
 */
export function followZoom(root: ShadowRoot): void {
  CSS.registerProperty({ name: ZOOM, syntax: "*", inherits: false });
  // Each rule is in a sheet of its own, so that a change to one is a change to nothing else.
  const own = ruleIn(root, BY_ZOOM.join(", "));
  pointed = ruleIn(root, BY_ZOOM_UNDER_POINTER);
  unseen = ruleIn(root, BY_ZOOM_AT_REST.join(", "));
  // The page may replace the sheets it has adopted, so its rule is in an element of its own, as the runtime's rules are.
  // A sheet that belongs to an element cannot be written anew, so this one rule is changed in place. It is about
  // nothing but the components that are empty.
  const page = document.createElement("style");
  page.id = "matter-zoom";
  page.textContent = `${BY_ZOOM_IN_PAGE} { ${ZOOM}: 1; }`;
  document.head.append(page);
  const inPage = page.sheet?.cssRules[0];
  told = inPage instanceof CSSStyleRule ? [own, (zoom) => inPage.style.setProperty(ZOOM, zoom)] : [own];
  // The pointer goes onto a thing whose line is drawn by the zoom: its rule is told before the line is first painted.
  const onOver = (event: Event) => {
    if (owed !== undefined && event.target instanceof Element && event.target.closest(POINTED_KINDS)) settle();
  };
  root.addEventListener("pointerover", onOver, true);
  root.addEventListener("mouseover", onOver, true);
}

/** Say how far the board is zoomed now. `board` is the element everything on the board is in. */
export function tellZoom(zoom: number, board: Element | null): void {
  const value = String(zoom);
  for (const tell of told) tell(value);
  owed = value;
  said = value;
  clearTimeout(resting);
  resting = setTimeout(rest, REST_MS);
  // The rule for what is under the pointer waits. If such a thing is under the pointer now, that one is told by itself.
  if (!board?.matches(":hover")) return;
  for (const thing of board.children) {
    if (!(thing instanceof HTMLElement) || !thing.matches(":hover")) continue;
    if (thing.matches(POINTED_KINDS)) {
      thing.style.setProperty(ZOOM, value);
      alone.add(thing);
    }
    return;
  }
}
