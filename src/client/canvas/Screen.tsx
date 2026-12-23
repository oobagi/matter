/**
 * A screen run in a document of its own.
 *
 * On a board a screen is drawn in Matter's page, where the window its
 * components see is the browser's. That is right for looking at a design,
 * and wrong for using it: a menu put on <body>, a dialog in the browser's
 * top layer, a toast at the bottom of the window and anything `100vw` wide
 * come out where they belong in the window, which is on top of Matter and
 * nowhere near the screen. So under Interact each screen in view is run in a
 * frame the size of its device, loaded with the project's own modules. In
 * there the window is the screen, and the frame is scaled with the board
 * like anything else on it. The project's components are not changed.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { heldIds, ITEM_ATTRIBUTE, PATHS, PLAY_ATTRIBUTE, RUNTIME_EVENT, RUNTIME_KEY, SCREEN_ROOT, type MatterRuntime, type TreeCallbacks, type TreeHandle, type TreeProps } from "../../shared/bridge.ts";
import { linkFor, setTool } from "../app/actions.ts";
import { LINKED, takeLinked, writeBack } from "../app/play.ts";
import { watchTokenCss } from "../app/tokens.ts";

/** What a component in a screen asks of the board: a control written back, which a run keeps beside the board. Why one could not be drawn is said by the copy on the board. */
const HELD: TreeCallbacks = { onChange: writeBack, onStatus() {} };

/** The keys that change how the board is looked at. They do that with the keyboard anywhere, a text box in a screen included. */
const VIEW_KEYS: ReadonlySet<string> = new Set(["=", "+", "-", "0"]);

/**
 * What in a page Escape will close by the browser's own doing: a modal
 * dialog, or a popover that is not a manual one. A manual popover (a tooltip,
 * a toast) and a dialog opened beside the page stay open through Escape, so
 * they must not hold the key: it would never leave Interact while one showed.
 * When the screen's own code closes one of those on Escape, the page changes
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

/** True when the keyboard is on something in the page that takes keys of its own: a field, a button, a link. */
function hasKeyboard(doc: Document): boolean {
  const active = doc.activeElement;
  return active !== null && active !== doc.body && active !== doc.documentElement;
}

/** True when something in the page, under the pointer, can scroll the way the wheel is turning. The page itself scrolls when what is on it is taller than the screen. */
function scrollsWithin(view: Window, event: WheelEvent): boolean {
  const down = Math.abs(event.deltaY) >= Math.abs(event.deltaX);
  const root = view.document.documentElement;
  for (let node = event.target as Element | null; node && node.nodeType === 1; node = node.parentElement) {
    const style = view.getComputedStyle(node);
    const can = node === root ? /auto|scroll|visible/ : /auto|scroll/;
    if (down ? can.test(style.overflowY) && node.scrollHeight > node.clientHeight : can.test(style.overflowX) && node.scrollWidth > node.clientWidth) return true;
  }
  return false;
}

/** A screen that has been painted in its frame. */
interface Running {
  /** Draw what the screen holds now, in the theme it is in now. */
  update: (props: TreeProps) => void;
}

/**
 * Run a screen in a frame whose page has loaded: draw it with the project's
 * runtime there, and pass on what the board still has to hear. Returns a
 * way to stop.
 */
function run(element: HTMLIFrameElement, props: () => TreeProps, report: (running: Running | undefined) => void): () => void {
  const view = element.contentWindow;
  const doc = element.contentDocument;
  if (!view || !doc) return () => {};
  let handle: TreeHandle | undefined;
  let stopped = false;
  let unsubscribe = () => {};

  // The whole document is the screen, so it wears the screen's theme, and what a component puts on <body> wears it too.
  const wear = (next: TreeProps) => {
    doc.documentElement.className = next.theme?.class ?? "";
  };
  const running: Running = {
    update(next) {
      handle?.update(next);
      wear(next);
    },
  };
  const mount = (runtime: MatterRuntime) => {
    const place = doc.getElementById(SCREEN_ROOT);
    if (!place || handle || stopped) return;
    const first = props();
    wear(first);
    doc.documentElement.setAttribute(PLAY_ATTRIBUTE, "");
    handle = runtime.mountTree(place, first, HELD);
    // It is shown once it has been painted, so the screen never blinks empty.
    view.requestAnimationFrame(() => view.requestAnimationFrame(() => !stopped && report(running)));
  };
  const adopt = () => {
    const runtime = (view as unknown as Record<string, MatterRuntime | undefined>)[RUNTIME_KEY];
    if (!runtime) return;
    view.removeEventListener(RUNTIME_EVENT, adopt);
    const ready = () => {
      if (runtime.snapshot().status !== "loading") mount(runtime);
    };
    unsubscribe = runtime.subscribe(ready);
    ready();
  };
  view.addEventListener(RUNTIME_EVENT, adopt);
  adopt();

  // The values of tokens that are changed and not yet saved are over the project's stylesheets here too.
  const tokens = doc.createElement("style");
  tokens.dataset.matter = "tokens";
  const unwatch = watchTokenCss((css) => {
    tokens.textContent = css;
    if (css && tokens !== doc.head.lastElementChild) doc.head.append(tokens);
  });

  /** The wheel pans and zooms the board from in here as well, unless something in the screen scrolls with it. */
  const onWheel = (event: WheelEvent) => {
    if (!(event.ctrlKey || event.metaKey) && scrollsWithin(view, event)) return;
    event.preventDefault();
    const box = element.getBoundingClientRect();
    const zoom = element.offsetWidth > 0 ? box.width / element.offsetWidth : 1;
    element.dispatchEvent(
      new WheelEvent("wheel", { bubbles: true, cancelable: true, composed: true, clientX: box.left + event.clientX * zoom, clientY: box.top + event.clientY * zoom, deltaX: event.deltaX, deltaY: event.deltaY, deltaMode: event.deltaMode, ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey, altKey: event.altKey }),
    );
  };

  /** A key the screen has no use for is the board's, as it is when the keyboard is on the board. */
  const pass = (event: KeyboardEvent) => {
    const copy = new KeyboardEvent(event.type, { bubbles: true, cancelable: true, key: event.key, code: event.code, repeat: event.repeat, ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey, altKey: event.altKey });
    if (!window.dispatchEvent(copy)) event.preventDefault();
  };

  /**
   * Escape closes what is open in the screen first, and leaves Interact only
   * when it did nothing there. Whether it did is seen, not guessed: the
   * browser had a dialog or a popover open, the screen said the key was its
   * own, or something in the page changed as the key went through.
   */
  let open = false;
  let changed = false;
  let watching: MutationObserver | undefined;
  const beforeEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    open = popupOpen(doc);
    changed = false;
    watching?.disconnect();
    watching = new MutationObserver(() => {
      changed = true;
    });
    watching.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open", "hidden", "aria-expanded", "aria-hidden", "data-state", "class", "style"] });
  };
  const afterEscape = (event: KeyboardEvent) => {
    const wasOpen = open;
    // After the screen's own listeners, whichever of them were added later than this one.
    view.setTimeout(() => {
      watching?.disconnect();
      watching = undefined;
      if (stopped || event.defaultPrevented || wasOpen || changed) return;
      // Out of a field first, and then out of Interact.
      const active = doc.activeElement as HTMLElement | null;
      if (hasKeyboard(doc) && typeof active?.blur === "function") return active.blur();
      setTool("select");
    }, 0);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") return afterEscape(event);
    if (event.defaultPrevented) return;
    const forView = (event.metaKey || event.ctrlKey) && VIEW_KEYS.has(event.key);
    if (forView || !hasKeyboard(doc)) pass(event);
  };
  const onKeyUp = (event: KeyboardEvent) => {
    if (!hasKeyboard(doc)) pass(event);
  };

  /** The held component a press is on, when it is linked: read from the mark on what it drew, as on the board. */
  const onLinked = (event: Event) => {
    for (const node of event.composedPath()) {
      const marked = node as Element;
      if (marked.nodeType !== 1 || !marked.hasAttribute(ITEM_ATTRIBUTE)) continue;
      const id = heldIds(marked).at(-1);
      if (id !== undefined && linkFor(id)) takeLinked(event, id);
      return;
    }
  };

  view.addEventListener("wheel", onWheel, { passive: false });
  view.addEventListener("keydown", beforeEscape, true);
  view.addEventListener("keydown", onKeyDown);
  view.addEventListener("keyup", onKeyUp);
  // On the way down, so a linked component never hears its own press.
  for (const type of LINKED) doc.addEventListener(type, onLinked, true);

  return () => {
    stopped = true;
    view.removeEventListener(RUNTIME_EVENT, adopt);
    view.removeEventListener("wheel", onWheel);
    view.removeEventListener("keydown", beforeEscape, true);
    view.removeEventListener("keydown", onKeyDown);
    view.removeEventListener("keyup", onKeyUp);
    for (const type of LINKED) doc.removeEventListener(type, onLinked, true);
    watching?.disconnect();
    unwatch();
    unsubscribe();
    handle?.unmount();
    handle = undefined;
    report(undefined);
  };
}

interface ScreenFrameProps {
  /** The screen's name, which is what the frame is called. */
  title: string;
  /** What the screen holds, and the theme it is in. */
  props: TreeProps;
  /** Told once the screen has been painted in its frame, and again when it no longer is. */
  onDrawn: (drawn: boolean) => void;
}

/** The frame a screen is run in under Interact. It fills the screen's place on the board. */
export function ScreenFrame({ title, props, onDrawn }: ScreenFrameProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const running = useRef<Running>(undefined);
  const [shown, setShown] = useState(false);
  const now = useRef({ props, onDrawn });
  useLayoutEffect(() => {
    now.current = { props, onDrawn };
  });

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    let stop = () => {};
    // Each time its page loads: the first time, and again should the project's dev server ever reload it.
    const start = () => {
      stop();
      stop = run(
        element,
        () => now.current.props,
        (drawn) => {
          running.current = drawn;
          // What changed on the board while it was being painted is drawn now.
          drawn?.update(now.current.props);
          setShown(drawn !== undefined);
          now.current.onDrawn(drawn !== undefined);
        },
      );
    };
    element.addEventListener("load", start);
    return () => {
      element.removeEventListener("load", start);
      stop();
    };
  }, []);

  useEffect(() => {
    running.current?.update(props);
  }, [props]);

  // The frame is Matter's own page running the project's own code, as the board does. It needs scripts and its own origin, and a sandbox that allows both is none.
  // oxlint-disable-next-line react/iframe-missing-sandbox
  return <iframe ref={frame} className="m-screen" data-shown={shown} src={PATHS.screen} title={title} />;
}
