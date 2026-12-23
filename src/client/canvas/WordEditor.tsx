import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { rootOf } from "../../shared/tree.ts";
import { patchItems, stopEditing } from "../app/actions.ts";
import { get, useStore, type State, type Wording } from "../app/store.ts";
import { drawnIn, findWords, linesOf, placeOf } from "./words.ts";

/** What a text control of a live component holds now, or undefined when there is no such control to type into. */
function wordsOf(state: State, id: string, control: string): string | undefined {
  const item = state.items.find((candidate) => candidate.id === id);
  if (item?.type !== "component" || item.state !== undefined) return undefined;
  const found = state.runtime.definitions.find((definition) => definition.id === item.component)?.controls[control];
  if (found?.type !== "text") return undefined;
  const own = item.values?.[control];
  return typeof own === "string" ? own : found.value;
}

/** Everything about how the words are set that decides where each letter lands. */
const TYPE = [
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "fontStretch",
  "fontVariantCaps",
  "fontVariantNumeric",
  "fontVariantLigatures",
  "fontFeatureSettings",
  "fontVariationSettings",
  "fontKerning",
  "fontOpticalSizing",
  "lineHeight",
  "letterSpacing",
  "wordSpacing",
  "textTransform",
  "textIndent",
  "tabSize",
  "direction",
  "textRendering",
  "wordBreak",
  "hyphens",
] as const;

/** Where the words are on the board, and how they are set. */
interface Place {
  x: number;
  y: number;
  /** How wide the lines run, for words that run over more than one. One line is as wide as its words. */
  w: number | undefined;
  /** True when the component keeps a line break that is typed. */
  breaks: boolean;
  type: CSSProperties;
}

/**
 * A component's own words, typed where they are drawn. The component goes on
 * drawing them, so what is seen is the real thing in the project's own type.
 * Over them is a text box of Matter's, set the same way and with no ink: all
 * it adds is the caret and the selection. Each keystroke is written to the
 * control, the component draws again, and the box follows the words.
 */
export function WordEditor({ id, wording, host, canvas }: { id: string; wording: Wording; host: HTMLElement; canvas: RefObject<HTMLDivElement | null> }) {
  const control = wording.control;
  const value = useStore((state) => wordsOf(state, id, control));
  const [place, setPlace] = useState<Place | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const run = useRef<Text>(undefined);
  /** Where the words were last seen, on the board. Words drawn again are looked for nearest here. */
  const last = useRef({ x: wording.x, y: wording.y });
  const entered = useRef(value);

  const look = () => {
    const sheet = canvas.current;
    const scope = drawnIn(host, id);
    const words = wordsOf(get(), id, control);
    if (!sheet || scope.length === 0 || words === undefined) return;
    const { camera } = get();
    const origin = sheet.getBoundingClientRect();
    let node = run.current;
    if (!node?.isConnected || node.data !== words) node = findWords(scope, words, { x: last.current.x * camera.z + camera.x + origin.left, y: last.current.y * camera.z + camera.y + origin.top });
    run.current = node;
    const parent = node?.parentElement;
    const lines = node ? linesOf(node) : [];
    const first = lines[0];
    // With no words drawn there is nothing to go by, so the box stays where they last were.
    if (!parent || !first) return;
    const style = getComputedStyle(parent);
    const left = Math.min(...lines.map((line) => line.left));
    const right = Math.max(...lines.map((line) => line.right));
    const top = Math.min(...lines.map((line) => line.top));
    const wraps = new Set(lines.map((line) => Math.round(line.top))).size > 1 || words.includes("\n");
    // A line of type sits in the middle of its line height, so the box starts above the letters by half of what is left over.
    const lineHeight = Number.parseFloat(style.lineHeight);
    const lead = Number.isFinite(lineHeight) ? (lineHeight - first.height / camera.z) / 2 : 0;
    const x = (left - origin.left - camera.x) / camera.z;
    const y = (top - origin.top - camera.y) / camera.z - lead;
    last.current = { x: x + (right - left) / camera.z / 2, y: y + first.height / camera.z / 2 };
    const type: Record<string, string> = { caretColor: style.color };
    for (const name of TYPE) type[name] = style[name];
    if (wraps) type.textAlign = style.textAlign;
    // Half a pixel of room each side, so a line that only just fits is not broken sooner here than there.
    const next: Place = { x: wraps ? x - 0.5 : x, y, w: wraps ? (right - left) / camera.z + 1 : undefined, breaks: /^(pre|break-spaces)/.test(style.whiteSpace), type };
    setPlace((before) => (before && JSON.stringify(before) === JSON.stringify(next) ? before : next));
  };
  const looking = useRef(look);
  useLayoutEffect(() => {
    looking.current = look;
  });

  // The words move as they are typed, and as anything around them changes size.
  useLayoutEffect(() => {
    looking.current();
    const scope = placeOf(host, rootOf(get().items, id));
    if (!scope) return;
    let waiting = 0;
    const soon = () => {
      waiting ||= requestAnimationFrame(() => {
        waiting = 0;
        looking.current();
      });
    };
    const sizes = new ResizeObserver(soon);
    const changes = new MutationObserver(soon);
    sizes.observe(scope);
    changes.observe(scope, { childList: true, subtree: true, characterData: true, attributes: true });
    return () => {
      cancelAnimationFrame(waiting);
      sizes.disconnect();
      changes.disconnect();
    };
  }, [host, id]);

  // With nothing to type into, there is nothing to do: the component changed, or the words could not be found.
  const lost = value === undefined;
  useEffect(() => {
    if (lost) stopEditing();
  }, [lost]);

  const placed = place !== null;
  useEffect(() => {
    if (!placed) return;
    box.current?.focus({ preventScroll: true });
    box.current?.select();
  }, [placed]);

  if (!place || value === undefined) return null;
  const write = (words: string) => patchItems([id], (item) => (item.type === "component" ? { ...item, values: { ...item.values, [control]: words } } : item), `values:${id}`);
  return (
    <div className="m-ui m-wording" data-wraps={place.w !== undefined} data-value={value} style={{ left: place.x, top: place.y, ...(place.w === undefined ? {} : { width: place.w }), ...place.type }}>
      <textarea
        ref={box}
        value={value}
        aria-label={control}
        spellCheck={false}
        rows={1}
        onChange={(event) => write(event.target.value)}
        onBlur={stopEditing}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            // Escape puts back the words that were there.
            if (entered.current !== undefined && value !== entered.current) write(entered.current);
            event.currentTarget.blur();
          } else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            // Enter is done. A new line is Shift and Enter, where the component would keep one.
            if (!event.shiftKey) event.currentTarget.blur();
            if (!event.shiftKey || !place.breaks) event.preventDefault();
          }
          event.stopPropagation();
        }}
      />
    </div>
  );
}
