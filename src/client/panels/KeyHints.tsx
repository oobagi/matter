import { useContext, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { capLabel, capShows, heldKeys, MODIFIERS } from "../../shared/platform.ts";
import { selectedUnits } from "../app/actions.ts";
import { activeElement, firstField, foldHeadings, styleBarStart } from "../app/reach.ts";
import { get } from "../app/store.ts";
import { capPoint, KEYS_SHOWN, LayerContext, spreadCaps, type CapBox, type CapPlace } from "../ui/index.ts";

/** How long a key is held before the caps come up, so a shortcut pressed at once shows nothing. */
const DELAY_MS = 300;
/** The caps fade out before they are taken away. The time is the stylesheet's, with a little over. */
const FADE_MS = 150;
/** A cap keeps this far from the top and the bottom of the window. */
const EDGE = 4;
const CAP_HALF = 8;

/** With a component's details open the board under them is only looked at: these are the keys that still work. */
const DETAILS_KEYS: ReadonlySet<string> = new Set(["v", "h", "mod+\\", "mod+shift+\\", "mod+=", "mod+-"]);
/** With two or more things selected, Option with these letters lines them up, so the tools that have the letters show no cap. */
const ALIGN_LETTERS: ReadonlySet<string> = new Set(["a", "s", "h", "v"]);
const MODIFIER_KEYS: ReadonlySet<string> = new Set(["Alt", "Meta", "Control", "Shift", "AltGraph"]);

interface Cap {
  keys: string;
  place: CapPlace;
  target: HTMLElement;
}

/** Every key that has a control to show it on now: what the controls say of themselves, and the few that go by where a thing is. */
function capsIn(root: ShadowRoot): Cap[] {
  const caps: Cap[] = [...root.querySelectorAll<HTMLElement>("[data-keys]")].map((target) => ({ keys: target.dataset.keys ?? "", place: (target.dataset.keysAt as CapPlace | undefined) ?? "under", target }));
  foldHeadings(root).forEach((target, index) => caps.push({ keys: `alt+shift+${index + 1}`, place: "after", target }));
  const field = firstField(root);
  if (field) caps.push({ keys: "alt+e", place: "end", target: field.closest<HTMLElement>(".m-field") ?? field });
  const style = styleBarStart(root);
  if (style) caps.push({ keys: "alt+y", place: "under", target: style });
  return caps;
}

/** True when nothing is in the way of the caps: no words being typed, nothing dragged or on its way to the board, nothing open over the panels. */
function clear(layer: HTMLElement): boolean {
  const state = get();
  // In Preview the panels and tools are away, and with everything put away there is nothing to draw a cap on.
  if (state.tool === "interact" || state.bare) return false;
  if (state.dragging || state.placing !== null || state.editing !== null || state.wording !== null) return false;
  const active = activeElement();
  if (active && (active.isContentEditable || active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement || active instanceof HTMLSelectElement)) return false;
  // A menu, or anything else opened over the panels. The row of kinds over a tool is part of the toolbar while the tool is on.
  return layer.querySelector('[role="menu"], .m-popover:not([data-pinned="true"])') === null;
}

/** Where something is in the window, as plain numbers. */
function boxOf(element: Element): CapBox {
  const { left, top, right, bottom } = element.getBoundingClientRect();
  return { left, top, right, bottom };
}

/** The row `target` is in, as far as the padlock and the eye a layer shows at its end, so that a cap covers neither. */
function rowBox(target: HTMLElement): CapBox {
  const row = target.closest<HTMLElement>(".m-row");
  if (!row) return boxOf(target);
  const box = boxOf(row);
  const end = row.dataset.tree === "true" ? row.querySelector(":scope > .m-row-end") : null;
  const taken = end ? boxOf(end) : undefined;
  return taken && taken.right > taken.left ? { ...box, right: taken.left } : box;
}

/** Where the cap for `target` wants its middle, or undefined when the control is scrolled away, covered or switched off. */
function pointFor(root: ShadowRoot, cap: Cap, width: number): { x: number; y: number } | undefined {
  const { target, place } = cap;
  if (target.matches(":disabled") || target.closest("[inert]")) return undefined;
  const own = boxOf(target);
  if (own.right - own.left === 0 && own.bottom - own.top === 0) return undefined;
  const found = root.elementFromPoint((own.left + own.right) / 2, (own.top + own.bottom) / 2);
  if (!found || !target.contains(found)) return undefined;
  if (place === "after") {
    // Past the mark that folds the heading.
    const mark = target.querySelector(".m-fold-mark");
    return capPoint(place, { ...own, right: mark ? boxOf(mark).right : own.right }, width);
  }
  // At the end of the whole row, which is wider than the part of it that is pressed.
  if (place === "end") return capPoint(place, rowBox(target), width);
  // A tab or a segment is inside its track, and the cap is on the track's edge.
  const track = target.matches(".m-tab, .m-segment") && target.parentElement ? boxOf(target.parentElement) : own;
  return capPoint(place, own, width, track);
}

/**
 * The keys of every control that has a shortcut, drawn on the controls while
 * Option or Command is held. All of them are in the layer over the panels,
 * so none takes room and no panel's edge cuts one off. A cap shows only if
 * pressing its key now, without letting go, does it.
 */
export function KeyHints() {
  const layer = useContext(LayerContext);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = box.current;
    if (!element || !layer) return;
    const root = element.getRootNode() as ShadowRoot;
    /** The modifiers that are down, as a shortcut names them. */
    let held: string[] = [];
    /** Any of Option, Command, Control and Shift is down. */
    let anyDown = false;
    /** Something else was done while the key was held: the caps stay away until every modifier is let go. */
    let spent = false;
    /** A button of the pointer is down. */
    let pressed = false;
    let shown = false;
    let delay: ReturnType<typeof setTimeout> | undefined;
    let sweep: ReturnType<typeof setTimeout> | undefined;

    const hide = () => {
      clearTimeout(delay);
      delay = undefined;
      if (!shown) return;
      shown = false;
      element.dataset.shown = "false";
      sweep = setTimeout(() => element.replaceChildren(), FADE_MS);
    };

    const draw = () => {
      if (pressed || !clear(layer)) return hide();
      const state = get();
      const lining = !held.includes("shift") && selectedUnits() >= 2;
      const seen = new Set<string>();
      const wanted = capsIn(root).filter((cap) => {
        if (!capShows(cap.keys, held)) return false;
        if (state.details !== null && !DETAILS_KEYS.has(cap.keys)) return false;
        if (lining && ALIGN_LETTERS.has(cap.keys)) return false;
        return true;
      });
      clearTimeout(sweep);
      element.replaceChildren();
      const drawn: { node: HTMLElement; x: number; y: number; width: number }[] = [];
      for (const cap of wanted) {
        // One key, one cap: the first control that is in sight has it.
        if (seen.has(cap.keys)) continue;
        const node = document.createElement("kbd");
        node.className = "m-key";
        node.textContent = capLabel(cap.keys, held.filter((key) => MODIFIERS.includes(key)));
        element.append(node);
        const width = node.offsetWidth;
        const point = pointFor(root, cap, width);
        if (!point) {
          node.remove();
          continue;
        }
        seen.add(cap.keys);
        drawn.push({ node, ...point, width });
      }
      if (drawn.length === 0) return hide();
      const across = spreadCaps(drawn, window.innerWidth);
      drawn.forEach((cap, index) => {
        cap.node.style.left = `${across[index]}px`;
        cap.node.style.top = `${Math.round(Math.max(EDGE + CAP_HALF, Math.min(cap.y, window.innerHeight - EDGE - CAP_HALF)))}px`;
      });
      element.dataset.shown = "true";
      if (!shown) window.dispatchEvent(new Event(KEYS_SHOWN));
      shown = true;
    };

    /** A modifier went down or came up. */
    const update = (event: KeyboardEvent) => {
      held = heldKeys(event);
      if (spent || held.length === 0) return hide();
      if (shown) return draw();
      delay ??= setTimeout(() => {
        delay = undefined;
        draw();
      }, DELAY_MS);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      anyDown = event.altKey || event.metaKey || event.ctrlKey || event.shiftKey;
      if (MODIFIER_KEYS.has(event.key)) {
        if (!event.repeat) update(event);
        return;
      }
      // Any other key: the shortcut was pressed, or something was typed.
      spent = anyDown;
      hide();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      anyDown = event.altKey || event.metaKey || event.ctrlKey || event.shiftKey;
      if (!anyDown) {
        spent = false;
        held = [];
        return hide();
      }
      if (MODIFIER_KEYS.has(event.key)) update(event);
    };
    /** A press, the wheel, a scroll or a new size of the window takes the caps away until the keys are let go. */
    const dismiss = () => {
      spent = anyDown;
      hide();
    };
    const onPointerDown = () => {
      pressed = true;
      dismiss();
    };
    const onPointerUp = () => {
      pressed = false;
    };
    const onBlur = () => {
      spent = false;
      anyDown = false;
      pressed = false;
      held = [];
      hide();
    };

    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("pointerup", onPointerUp, true);
    window.addEventListener("pointercancel", onPointerUp, true);
    window.addEventListener("wheel", dismiss, { capture: true, passive: true });
    window.addEventListener("scroll", dismiss, true);
    root.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    window.addEventListener("blur", onBlur);
    return () => {
      clearTimeout(delay);
      clearTimeout(sweep);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointerup", onPointerUp, true);
      window.removeEventListener("pointercancel", onPointerUp, true);
      window.removeEventListener("wheel", dismiss, true);
      window.removeEventListener("scroll", dismiss, true);
      root.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
      window.removeEventListener("blur", onBlur);
    };
  }, [layer]);

  if (!layer) return null;
  return createPortal(<div ref={box} className="m-ui m-keys" data-shown="false" aria-hidden="true" />, layer);
}
