/**
 * How the left panel is left: which tab it is on, how wide it is, and which
 * sections are folded shut. All of it is kept in the browser for the
 * project, and not for each board: the panel lists the project's own things,
 * the same on every board, and a look around never writes a board file. The
 * panel with the selection's properties is opened and closed here too.
 */
import { isNarrowWidth } from "../../shared/narrow.ts";
import { keptAs } from "./base.ts";
import { get, set, type LeftTab, type State } from "./store.ts";

/**
 * How wide the left panel is to start with, and how narrow and how wide a drag of its edge may make it. It
 * is never narrower than it starts: its three tabs are as wide as each other, and the longest word of theirs
 * needs that much. The stylesheet has the same usual width.
 */
export const PANEL_WIDTH = { usual: 300, min: 300, max: 480 } as const;

/** What points here is a finger: a phone or a tablet. It is asked each time, since a mouse can be plugged in. */
const finger = typeof matchMedia === "function" ? matchMedia("(pointer: coarse)") : undefined;
export function underFinger(): boolean {
  return finger?.matches ?? false;
}
// Whatever is laid out by it is laid out again when it changes.
finger?.addEventListener("change", () => set({ viewport: { ...get().viewport } }));

/**
 * True on a phone held upright: a narrow window under a finger (see `shared/narrow.ts`). With a mouse a
 * window of any width is laid out as it always was, since there a component is dragged out of the panel.
 */
export function isNarrow(state: Pick<State, "viewport"> = get()): boolean {
  return underFinger() && isNarrowWidth(state.viewport.w);
}

/** The least of the board that stays in sight beside the panel. */
const BESIDE = 320;

/**
 * How wide the left panel is drawn. That is the width it was dragged to, unless the window cannot hold it
 * with some board beside it: then it gives up what it has past its usual width. The width it was dragged to
 * is kept, and comes back with the room.
 */
export function shownWidth(state: Pick<State, "panelWidth" | "viewport"> = get()): number {
  const { panelWidth, viewport } = state;
  return viewport.w === 0 ? panelWidth : Math.max(PANEL_WIDTH.usual, Math.min(panelWidth, viewport.w - 24 - BESIDE));
}

/** How much of its side of the window the left panel takes: its width, and 12 clear on both sides of it. */
export function panelReach(state: Pick<State, "panelWidth" | "viewport"> = get()): number {
  return shownWidth(state) + 24;
}

function within(width: number): number {
  return Math.round(Math.max(PANEL_WIDTH.min, Math.min(PANEL_WIDTH.max, width)));
}

/** Make the left panel this wide, within what it allows. With no width, as wide as it starts. */
export function setPanelWidth(width: number = PANEL_WIDTH.usual): void {
  const next = within(width);
  if (get().panelWidth === next) return;
  set({ panelWidth: next });
  keep("widths", JSON.stringify({ left: next }));
}

function key(what: string): string {
  return keptAs(get().info?.project, what);
}

function keep(what: string, value: string): void {
  try {
    localStorage.setItem(key(what), value);
  } catch {
    // A private window may refuse storage. The panel still changes.
  }
}

/** Read how the panels were left. Called once the project is known. */
export function recallSidebar(): void {
  try {
    const tab = localStorage.getItem(key("tab"));
    const folded = JSON.parse(localStorage.getItem(key("folded")) ?? "[]") as unknown;
    const widths = JSON.parse(localStorage.getItem(key("widths")) ?? "{}") as { left?: unknown } | null;
    set({
      panelWidth: typeof widths?.left === "number" ? within(widths.left) : PANEL_WIDTH.usual,
      // A component's details are open beside its tile, so an address that opens them opens that tab.
      // It opens on Layers, the board's own things, and after that as it was left.
      leftTab: get().details !== null ? "components" : tab === "components" || tab === "tokens" ? tab : "layers",
      folded: Object.fromEntries((Array.isArray(folded) ? folded : []).filter((entry): entry is string => typeof entry === "string").map((entry) => [entry, true as const])),
    });
  } catch {
    // Start on Components with everything open.
  }
}

/** Open the left panel or put it away. It is kept for the browser, the same in every project. On a phone there is room for one panel, so the properties give way to it. */
export function setPanel(open: boolean): void {
  if (get().panelOpen === open) return;
  set({ panelOpen: open, ...(open && isNarrow() ? { properties: false } : {}) });
  try {
    localStorage.setItem("matter:panels", JSON.stringify({ left: open }));
  } catch {
    // Not worth a message.
  }
}

/** True when what is selected has properties to open: one thing, or one group. A connector has none, since all there is to set about it is in the bar over it. */
export function hasProperties(state: Pick<State, "items" | "selection"> = get()): boolean {
  const only = state.selection.length === 1 ? state.items.find((item) => item.id === state.selection[0]) : undefined;
  return only !== undefined && only.type !== "arrow";
}

/** True while the panel with the properties is in sight. */
export function propertiesShown(state: Pick<State, "properties" | "items" | "selection"> = get()): boolean {
  return state.properties && hasProperties(state);
}

/** Open the properties of what is selected, or close them. On a phone the left panel gives way to them. */
export function setProperties(open: boolean): void {
  if (get().properties === open) return;
  set({ properties: open, ...(open && isNarrow() ? { panelOpen: false } : {}) });
}

/** Bring the list of boards into sight: the left panel open, on Layers, with Boards unfolded. */
export function showBoards(): void {
  setPanel(true);
  setLeftTab("layers");
  toggleFold("boards", false);
}

export function setLeftTab(tab: LeftTab): void {
  if (tab === get().leftTab) return;
  set({ leftTab: tab });
  keep("tab", tab);
}

/** The key a section or frame in the Layers list is folded by. It is the board's, since another board has other things on it. */
export function layerFoldKey(id: string): string {
  return `layer:${get().boardId ?? ""}:${id}`;
}

/** Fold a section shut, or open it again. */
export function toggleFold(id: string, shut = !get().folded[id]): void {
  if (shut === (get().folded[id] === true)) return;
  const { [id]: _was, ...rest } = get().folded;
  const folded = shut ? { ...rest, [id]: true as const } : rest;
  set({ folded });
  keep("folded", JSON.stringify(Object.keys(folded)));
}

/** Fold shut these layers of the open board, and open every other one of it, in one go. */
export function setLayerFolds(shut: readonly string[]): void {
  const prefix = layerFoldKey("");
  const rest = Object.entries(get().folded).filter(([name]) => !name.startsWith(prefix));
  const folded = Object.fromEntries([...rest, ...shut.map((id) => [layerFoldKey(id), true as const] as const)]);
  set({ folded });
  keep("folded", JSON.stringify(Object.keys(folded)));
}

/** What a section needs to fold: whether it is open, and the press that changes it. Read through `useStore`, so the section draws again when it folds. */
export function foldOf(folded: Readonly<Record<string, true>>, id: string): { open: boolean; onToggle: () => void } {
  return { open: folded[id] !== true, onToggle: () => toggleFold(id) };
}
