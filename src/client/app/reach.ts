/**
 * What a key reaches in Matter's own panels and bars: the heading that is
 * the third one down, the first field of the right panel, the field that
 * finds a component. The key handlers act on these and `KeyHints` draws
 * their caps on them, so a cap is always on the thing its key does.
 */

/** True for something a person could press now: it is drawn, and nothing around it is put away. */
function live(element: Element): boolean {
  return element.closest("[inert]") === null && element.getClientRects().length > 0;
}

/** What has the keyboard, looked for through every shadow root. */
export function activeElement(): HTMLElement | null {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active instanceof HTMLElement ? active : null;
}

/**
 * The headings that fold a section, counted down the left panel on its open
 * tab and then down the right panel. The ninth is the last that has a key.
 */
export function foldHeadings(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('.m-panel[data-side="left"] .m-heading.m-fold, .m-panel[data-side="right"] .m-heading.m-fold')].filter(live).slice(0, 9);
}

/** The first field of the right panel, a line to type in or a list to pick from. Undefined when it has none, as with several things selected. */
export function firstField(root: ParentNode): HTMLElement | undefined {
  return [...root.querySelectorAll<HTMLElement>('.m-panel[data-side="right"] .m-panel-body :is(input:not([type="color"]), .m-select)')].find(live);
}

/** The first control of the bar over what is selected. */
export function styleBarStart(root: ParentNode): HTMLElement | undefined {
  return [...root.querySelectorAll<HTMLElement>(".m-stylebar button")].find(live);
}

/** The field that finds a component, on the Components tab. */
export function findField(root: ParentNode): HTMLInputElement | undefined {
  return [...root.querySelectorAll<HTMLInputElement>('.m-panel[data-side="left"] .m-panel-bar input')].find(live);
}

/** The button of the board's theme in the view bar, in a project with themes. */
export function themeButton(root: ParentNode): HTMLElement | undefined {
  return [...root.querySelectorAll<HTMLElement>('.m-toolbar[data-bar="view"] [data-keys="alt+m"]')].find(live);
}

/** The mark that folds the row of a layer, when the row is in sight and has something under it. */
export function layerFold(root: ParentNode, id: string): HTMLElement | undefined {
  return [...root.querySelectorAll<HTMLElement>(`.m-list [data-layer="${CSS.escape(id)}"] > .m-row > .m-row-fold.m-fold`)].find(live);
}

/**
 * The control of Matter's the keyboard was taken to on purpose: by Tab, or
 * by a key that goes to a panel. Enter and Space press it, and Escape leaves
 * it for the board. A control that was only pressed with the pointer keeps
 * the keyboard too, but the keys are still the board's: Space still moves
 * the view after a press on a tool, and Enter still goes into what is
 * selected after a press on its row.
 */
let keyed: EventTarget | null = null;

/** True when the keyboard was taken to `target` on purpose. */
export function keyboardIsOn(target: EventTarget | undefined): boolean {
  return target !== undefined && target === keyed;
}

/** Keep track of which control the keyboard was taken to, in Matter's own tree. Hands back what stops it. */
export function watchKeyboard(root: ShadowRoot): () => void {
  let byTab = false;
  const onKeyDown = (event: KeyboardEvent) => {
    byTab = event.key === "Tab";
  };
  const onPointerDown = () => {
    byTab = false;
  };
  const onFocusIn = (event: Event) => {
    keyed = byTab ? event.target : null;
    byTab = false;
  };
  const onFocusOut = (event: Event) => {
    if (event.target === keyed) keyed = null;
  };
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("pointerdown", onPointerDown, true);
  root.addEventListener("focusin", onFocusIn);
  root.addEventListener("focusout", onFocusOut);
  return () => {
    keyed = null;
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("pointerdown", onPointerDown, true);
    root.removeEventListener("focusin", onFocusIn);
    root.removeEventListener("focusout", onFocusOut);
  };
}

/**
 * Put the keyboard on what `find` finds, once it is drawn. What a key just
 * opened, a panel or a tab, is drawn a moment later, so it is looked for
 * over a few frames.
 */
export function focusSoon(find: () => HTMLElement | undefined, frames = 6): void {
  const found = find();
  if (found) {
    found.focus();
    if (found instanceof HTMLInputElement) found.select();
    // A key brought the keyboard here, so the keys are this control's until it is left.
    keyed = found;
    return;
  }
  if (frames > 0) requestAnimationFrame(() => focusSoon(find, frames - 1));
}
