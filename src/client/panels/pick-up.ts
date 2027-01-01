/**
 * Picking a component up out of its details. A press on its picture that
 * travels becomes a drag, and the component rides the pointer to the board
 * the way one dragged from a tile does. A press that goes nowhere is the
 * component's own, so a switch, a field or a menu in it works as it always
 * did, and whatever has a drag of its own keeps it.
 *
 * The component is drawn by the project, in the page, and only shown in the
 * picture through a slot. Its presses never reach Matter's React, so these
 * are plain listeners, as the board's are (`canvas/gestures.ts`).
 */
import type { Point } from "../../shared/geometry.ts";
import { cancelPlacing, DRAG_THRESHOLD, dropPlacing } from "../app/place.ts";

/** What keeps a drag for itself: where words are typed or picked, a slider, and anything the project made draggable. */
const OWN_DRAG =
  'input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="reset"], [type="file"], [type="color"], [type="image"]), textarea, select, [contenteditable]:not([contenteditable="false"]), [role="slider"], [role="scrollbar"], [role="textbox"], [role="spinbutton"], [draggable="true"]';

interface Press {
  pointer: number;
  x: number;
  y: number;
  /** The press itself, and the mouse press that came with it: a component that took either for itself says so on them. */
  down: PointerEvent;
  mouse: MouseEvent | undefined;
  /** Everything between what was pressed and the picture. */
  within: Element[];
  /** How far the picture was scrolled. */
  scrollX: number;
  scrollY: number;
  dragging: boolean;
}

/**
 * Let a picture be picked up by dragging it. `pickUp` is called once, with
 * the point of the window the drag has reached, when a press becomes one.
 * `host` is Matter's element in the page. Returns a way to stop.
 */
export function attachPickUp(stage: HTMLElement, host: HTMLElement, pickUp: (at: Point) => void): () => void {
  let press: Press | undefined;

  const end = () => {
    if (press?.dragging) host.style.cursor = "";
    press = undefined;
    window.removeEventListener("pointermove", onMove, true);
    window.removeEventListener("pointerup", onUp, true);
    window.removeEventListener("pointercancel", onCancel, true);
  };

  /** Whether the component took the press for a drag of its own, or the picture was scrolled by it. */
  const taken = (current: Press) =>
    current.down.defaultPrevented || current.mouse?.defaultPrevented === true || current.within.some((element) => element.hasPointerCapture(current.pointer)) || stage.scrollLeft !== current.scrollX || stage.scrollTop !== current.scrollY;

  const onMove = (event: PointerEvent) => {
    if (!press || event.pointerId !== press.pointer || press.dragging) return;
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < DRAG_THRESHOLD) return;
    if (taken(press)) return end();
    press.dragging = true;
    document.getSelection()?.removeAllRanges();
    // The pointer is Matter's until it is let go, as it is in a drag from a tile: nothing it passes over lights up.
    try {
      host.setPointerCapture(press.pointer);
    } catch {
      // The press ended before this was heard. The drag ends with it.
    }
    host.style.cursor = "grabbing";
    pickUp({ x: event.clientX, y: event.clientY });
  };

  const onUp = (event: PointerEvent) => {
    if (!press || event.pointerId !== press.pointer) return;
    const dragged = press.dragging;
    end();
    if (!dragged) return;
    event.stopPropagation();
    // The click that ends a drag is nobody's.
    const swallow = (click: Event) => {
      click.stopPropagation();
      click.preventDefault();
    };
    window.addEventListener("click", swallow, true);
    setTimeout(() => window.removeEventListener("click", swallow, true));
    // Let go over the board, it goes down there. Anywhere else, it is given up.
    const root = stage.getRootNode() as ShadowRoot;
    dropPlacing(root.elementFromPoint(event.clientX, event.clientY)?.closest(".m-canvas"), { x: event.clientX, y: event.clientY }, event.metaKey || event.ctrlKey);
  };

  const onCancel = (event: PointerEvent) => {
    if (!press || event.pointerId !== press.pointer) return;
    const dragged = press.dragging;
    end();
    if (dragged) cancelPlacing();
  };

  const onDown = (event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary) return;
    // A press whose end was never heard is over by the time the next one starts.
    if (press) onCancel(press.down);
    const path = event.composedPath();
    const within = path.slice(0, path.indexOf(stage)).filter((target): target is Element => target instanceof Element);
    if (within.some((element) => element.matches(OWN_DRAG))) return;
    // A press on the picture's own scrollbar scrolls it.
    if (path[0] === stage && (event.offsetX >= stage.clientWidth || event.offsetY >= stage.clientHeight)) return;
    press = { pointer: event.pointerId, x: event.clientX, y: event.clientY, down: event, mouse: undefined, within, scrollX: stage.scrollLeft, scrollY: stage.scrollTop, dragging: false };
    window.addEventListener("pointermove", onMove, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onCancel, true);
  };

  const onMouseDown = (event: MouseEvent) => {
    if (press && !press.mouse) press.mouse = event;
  };

  /** A picture or a link in the component is not dragged off on its own while the press may yet pick the component up. */
  const onDragStart = (event: DragEvent) => {
    if (press) event.preventDefault();
  };

  stage.addEventListener("pointerdown", onDown);
  stage.addEventListener("mousedown", onMouseDown);
  stage.addEventListener("dragstart", onDragStart);
  return () => {
    const dragged = press?.dragging;
    end();
    if (dragged) cancelPlacing();
    stage.removeEventListener("pointerdown", onDown);
    stage.removeEventListener("mousedown", onMouseDown);
    stage.removeEventListener("dragstart", onDragStart);
  };
}
