/**
 * Whether a page used an Escape itself. In Preview one Escape goes back to
 * editing, unless what is being used had a use for the key: then the key is
 * its own, and Preview stays. Whether it did is seen, not guessed. The page
 * said the key was taken (`preventDefault`), the browser had a dialog or a
 * popover open that Escape shuts, something in the page changed as the key
 * went through (a menu of the page's own that it shut), or the words in the
 * field the keyboard is in changed (a search field is emptied by Escape).
 */

/** The attributes a page changes when it shuts something. */
const WATCHED = ["open", "hidden", "aria-expanded", "aria-hidden", "data-state", "class", "style"];

/**
 * What in a page Escape will close by the browser's own doing: a modal
 * dialog, or a popover that is not a manual one. A manual popover (a tooltip,
 * a toast) and a dialog opened beside the page stay open through Escape, so
 * they must not hold the key: it would never leave Preview while one showed.
 * When the page's own code closes one of those on Escape, the page changes
 * as the key goes through, and that is seen on its own.
 */
function popupOpen(doc: Document): boolean {
  try {
    return doc.querySelector('dialog:modal, :popover-open:not([popover="manual" i])') !== null;
  } catch {
    // A browser that knows no popovers has none open.
    return doc.querySelector("dialog[open]") !== null;
  }
}

/** The words in the field the keyboard is in, when it is in one. */
function typed(doc: Document): { field: Element; words: string } | undefined {
  const field = doc.activeElement as (Element & { value?: unknown }) | null;
  return field && typeof field.value === "string" ? { field, words: field.value } : undefined;
}

export interface EscapeWatch {
  /** Before the page hears the key: on its way down. */
  before: () => void;
  /** After the page's own listeners have all heard it. `done` is told whether the page used the key. */
  after: (event: KeyboardEvent, done: (used: boolean) => void) => void;
  stop: () => void;
}

export function watchEscape(view: Window): EscapeWatch {
  const doc = view.document;
  let press: { open: boolean; changed: boolean; was: ReturnType<typeof typed>; observer: MutationObserver } | undefined;
  return {
    before() {
      press?.observer.disconnect();
      const now = { open: popupOpen(doc), changed: false, was: typed(doc), observer: new MutationObserver(() => (now.changed = true)) };
      now.observer.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: WATCHED });
      press = now;
    },
    after(event, done) {
      const mine = press;
      // After the page's own listeners, whichever of them were added later than Matter's.
      view.setTimeout(() => {
        mine?.observer.disconnect();
        if (press === mine) press = undefined;
        const emptied = mine?.was !== undefined && (mine.was.field as Element & { value?: unknown }).value !== mine.was.words;
        done(event.defaultPrevented || mine?.open === true || mine?.changed === true || emptied);
      }, 0);
    },
    stop() {
      press?.observer.disconnect();
      press = undefined;
    },
  };
}
