/**
 * A component's own words, found where the project drew them. A component on
 * a board is inert, so the browser will not say what is under the pointer:
 * the words are found by where they are.
 */
import { heldIds, heldSelector, ITEM_ATTRIBUTE } from "../../shared/bridge.ts";

/** The element in the page everything on the board item `root` is drawn in. */
export function placeOf(host: HTMLElement, root: string): Element | null {
  return host.querySelector(`:scope > [slot="matter-${CSS.escape(root)}"]`);
}

/** The elements everything one component drew is in: the ones marked as its own, when something holds it, or else its own place in the page. */
export function drawnIn(host: HTMLElement, id: string): Element[] {
  const own = [...host.querySelectorAll(heldSelector(id))];
  if (own.length > 0) return own;
  const place = placeOf(host, id);
  return place ? [place] : [];
}

/** The boxes a run of words is drawn in, one for each line it runs over. */
export function linesOf(node: Text): DOMRect[] {
  const range = document.createRange();
  range.selectNodeContents(node);
  return [...range.getClientRects()].filter((rect) => rect.width > 0 && rect.height > 0);
}

/** True when the words can be seen at this point: nothing they are in hides them or cuts them off there. */
function shows(node: Text, scope: Element, x: number, y: number): boolean {
  const parent = node.parentElement;
  if (!parent || getComputedStyle(parent).visibility !== "visible") return false;
  for (let up: Element | null = parent; up && up !== scope; up = up.parentElement) {
    const style = getComputedStyle(up);
    if (style.overflowX === "visible" && style.overflowY === "visible") continue;
    const box = up.getBoundingClientRect();
    if (x < box.left || x > box.right || y < box.top || y > box.bottom) return false;
  }
  return true;
}

/** The run of words drawn under a point on the screen in the board item `root`, and the component that drew it. */
export function wordsAt(host: HTMLElement, root: string, x: number, y: number): { words: string; owner: string } | undefined {
  const scope = placeOf(host, root);
  if (!scope) return undefined;
  let found: Text | undefined;
  let size = Infinity;
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!(node instanceof Text) || node.data.trim() === "") continue;
    for (const rect of linesOf(node)) {
      if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) continue;
      // Of words drawn over one another, the smallest run is the one meant.
      const area = rect.width * rect.height;
      if (area < size && shows(node, scope, x, y)) {
        found = node;
        size = area;
      }
    }
  }
  if (!found) return undefined;
  const mark = found.parentElement?.closest(`[${ITEM_ATTRIBUTE}]`);
  return { words: found.data, owner: (mark && heldIds(mark).at(-1)) ?? root };
}

/**
 * The run in what one component drew that reads exactly `words`. The same
 * words may be drawn more than once, so it is the run nearest a point on the
 * screen. What the component holds is not looked in: those words are not its own.
 */
export function findWords(scopes: readonly Element[], words: string, near: { x: number; y: number }): Text | undefined {
  if (words === "") return undefined;
  let found: Text | undefined;
  let closest = Infinity;
  for (const scope of scopes) {
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => (node instanceof Element && node !== scope && node.hasAttribute(ITEM_ATTRIBUTE) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!(node instanceof Text) || node.data !== words) continue;
      for (const rect of linesOf(node)) {
        const dx = Math.max(rect.left - near.x, 0, near.x - rect.right);
        const dy = Math.max(rect.top - near.y, 0, near.y - rect.bottom);
        const distance = Math.hypot(dx, dy);
        if (distance < closest) {
          found = node;
          closest = distance;
        }
      }
    }
  }
  return found;
}
