/**
 * Finding where the components a page or another component holds have been
 * drawn. The project's React draws them inside what holds them, and what
 * holds them lays them out, so Matter learns their places by looking.
 */
import { useEffect, type RefObject } from "react";
import { heldIds, ITEM_ATTRIBUTE } from "../../shared/bridge.ts";
import { reportPlaces, type HeldPlace } from "../app/store.ts";

/** True for an element that draws no box of its own. */
function isContents(element: Element): boolean {
  return getComputedStyle(element).display === "contents";
}

/** What a marked element shows: itself, or when it draws no box of its own, the elements in it and any words it holds bare. */
export function drawnBy(marker: Element, elements: Element[], boxes: DOMRect[]): void {
  if (!isContents(marker)) {
    elements.push(marker);
    boxes.push(marker.getBoundingClientRect());
    return;
  }
  for (const child of marker.childNodes) {
    if (child instanceof Element) drawnBy(child, elements, boxes);
    else if (child.nodeType === Node.TEXT_NODE && child.textContent?.trim()) {
      const range = document.createRange();
      range.selectNodeContents(child);
      boxes.push(range.getBoundingClientRect());
    }
  }
}

/** True when what holds this lays its children out side by side. */
function sitsInRow(marker: Element, first: Element | undefined): boolean {
  let holder = (first ?? marker).parentElement;
  while (holder && isContents(holder)) holder = holder.parentElement;
  if (!holder) return false;
  const style = getComputedStyle(holder);
  if (style.display.includes("flex")) return style.flexDirection.startsWith("row");
  if (style.display.includes("grid")) return style.gridAutoFlow.startsWith("column");
  // In ordinary flow, words and other inline things run across and everything else runs down.
  return first === undefined || getComputedStyle(first).display.startsWith("inline");
}

/**
 * Which sides of a held thing take all the room what holds it has: it grows
 * along the way that runs, or it is as large as its holder across it. This
 * is read from what the browser drew, so it is true whoever said so: a prop
 * of the component, its holder stretching it, or a size of Matter's own.
 */
function fillsOf(first: Element | undefined, row: boolean): { w: boolean; h: boolean } {
  const none = { w: false, h: false };
  if (!(first instanceof HTMLElement)) return none;
  let holder = first.parentElement;
  while (holder && isContents(holder)) holder = holder.parentElement;
  if (!holder) return none;
  const style = getComputedStyle(holder);
  const room = { w: holder.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight), h: holder.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) };
  const whole = { w: Math.abs(first.offsetWidth - room.w) < 1, h: Math.abs(first.offsetHeight - room.h) < 1 };
  if (!style.display.includes("flex")) return { w: whole.w, h: false };
  const grows = parseFloat(getComputedStyle(first).flexGrow) > 0;
  return row ? { w: grows, h: whole.h } : { w: whole.w, h: grows };
}

/**
 * Keep the store told where everything `root` holds is. `frame` is the
 * item's own element on the canvas, whose corner the places are measured
 * from, and `instance` the element in the page the project draws into.
 */
export function useHeldPlaces(root: string, active: boolean, frame: RefObject<HTMLElement | null>, instance: RefObject<HTMLElement | undefined>): void {
  useEffect(() => {
    const outer = frame.current;
    const inner = instance.current;
    if (!active || !outer || !inner) return;
    let waiting = 0;
    let watched = new Set<Element>();
    const read = () => {
      waiting = 0;
      const origin = outer.getBoundingClientRect();
      // The canvas is zoomed, so what the screen says is put back into the board's own units.
      const zoom = outer.offsetWidth > 0 ? origin.width / outer.offsetWidth : 1;
      const seen = new Map<string, HeldPlace>();
      const now = new Set<Element>();
      // A component that draws more than one element at its top has a mark on each of them.
      const found = new Map<string, { marker: Element; elements: Element[]; boxes: DOMRect[] }>();
      for (const marker of inner.querySelectorAll(`[${ITEM_ATTRIBUTE}]`)) {
        const elements: Element[] = [];
        const boxes: DOMRect[] = [];
        drawnBy(marker, elements, boxes);
        for (const element of elements) now.add(element);
        for (const id of heldIds(marker)) {
          const earlier = found.get(id);
          if (earlier) {
            earlier.elements.push(...elements);
            earlier.boxes.push(...boxes);
          } else found.set(id, { marker, elements: [...elements], boxes: [...boxes] });
        }
      }
      for (const [id, { marker, elements, boxes }] of found) {
        const drawn = boxes.filter((box) => box.width > 0 || box.height > 0);
        if (drawn.length === 0 || zoom <= 0) continue;
        const left = Math.min(...drawn.map((box) => box.left));
        const top = Math.min(...drawn.map((box) => box.top));
        const right = Math.max(...drawn.map((box) => box.right));
        const bottom = Math.max(...drawn.map((box) => box.bottom));
        seen.set(id, { x: (left - origin.left) / zoom, y: (top - origin.top) / zoom, w: (right - left) / zoom, h: (bottom - top) / zoom, row: sitsInRow(marker, elements[0]), fills: fillsOf(elements[0], sitsInRow(marker, elements[0])) });
      }
      for (const element of now) if (!watched.has(element)) sizes.observe(element);
      for (const element of watched) if (!now.has(element)) sizes.unobserve(element);
      watched = now;
      reportPlaces(root, seen);
    };
    const soon = () => {
      waiting ||= requestAnimationFrame(read);
    };
    // A size changing anywhere moves what comes after it, and so does anything drawn, taken away or restyled.
    const sizes = new ResizeObserver(soon);
    const changes = new MutationObserver(soon);
    sizes.observe(inner);
    changes.observe(inner, { childList: true, subtree: true, attributes: true, characterData: true });
    soon();
    return () => {
      cancelAnimationFrame(waiting);
      sizes.disconnect();
      changes.disconnect();
      reportPlaces(root, undefined);
    };
  }, [root, active, frame, instance]);
}
