/**
 * Finding where the components a page or another component holds have been
 * drawn. The project's React draws them inside what holds them, and what
 * holds them lays them out, so Matter learns their places by looking.
 */
import { useEffect, type RefObject } from "react";
import { ITEM_ATTRIBUTE } from "../../shared/bridge.ts";
import { reportPlaces, type HeldPlace } from "../app/store.ts";

/** True for an element that draws no box of its own, as the mark around a held component does not. */
function isContents(element: Element): boolean {
  return element.hasAttribute(ITEM_ATTRIBUTE) || getComputedStyle(element).display === "contents";
}

/** What one held component drew: its elements, and the box of each of those and of any words it drew bare. */
function drawnBy(marker: Element, elements: Element[], boxes: DOMRect[]): void {
  for (const child of marker.childNodes) {
    if (child instanceof Element) {
      if (isContents(child)) drawnBy(child, elements, boxes);
      else {
        elements.push(child);
        boxes.push(child.getBoundingClientRect());
      }
    } else if (child.nodeType === Node.TEXT_NODE && child.textContent?.trim()) {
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
      for (const marker of inner.querySelectorAll(`[${ITEM_ATTRIBUTE}]`)) {
        const id = marker.getAttribute(ITEM_ATTRIBUTE);
        const elements: Element[] = [];
        const boxes: DOMRect[] = [];
        drawnBy(marker, elements, boxes);
        for (const element of elements) now.add(element);
        const drawn = boxes.filter((box) => box.width > 0 || box.height > 0);
        if (!id || drawn.length === 0 || zoom <= 0) continue;
        const left = Math.min(...drawn.map((box) => box.left));
        const top = Math.min(...drawn.map((box) => box.top));
        const right = Math.max(...drawn.map((box) => box.right));
        const bottom = Math.max(...drawn.map((box) => box.bottom));
        seen.set(id, { x: (left - origin.left) / zoom, y: (top - origin.top) / zoom, w: (right - left) / zoom, h: (bottom - top) / zoom, row: sitsInRow(marker, elements[0]) });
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
