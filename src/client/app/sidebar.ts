/**
 * How the panels are left: which tab the left one is on, and which sections
 * are folded shut. Both are kept in the browser for the project, and not
 * for each board: the panels list the project's own things, the same on
 * every board, and a look around never writes a board file.
 */
import { isNarrowWidth, panelsAfter } from "../../shared/narrow.ts";
import { get, set, type LeftTab, type State } from "./store.ts";

export type PanelSide = "left" | "right";

/**
 * How wide each side panel is to start with, and how narrow and how wide a drag of its edge may make it.
 * The left one is never narrower than it starts: its three tabs are as wide as each other, and the longest
 * word of theirs needs that much. The stylesheet has the same two usual widths.
 */
export const PANEL_WIDTHS: Readonly<Record<PanelSide, { usual: number; min: number; max: number }>> = {
  left: { usual: 300, min: 300, max: 480 },
  right: { usual: 264, min: 264, max: 420 },
};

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

/** The least of the board that stays in sight between the two panels. */
const BETWEEN = 320;

/**
 * How wide a side panel is drawn. That is the width it was dragged to, unless the window cannot hold both
 * panels with some board between them: then each gives up its share of what it has past its usual width.
 * The width it was dragged to is kept, and comes back with the room.
 */
export function shownWidth(state: Pick<State, "widths" | "viewport">, side: PanelSide): number {
  const { widths, viewport } = state;
  const over = widths.left + widths.right + 48 + BETWEEN - viewport.w;
  if (viewport.w === 0 || over <= 0) return widths[side];
  const spare = { left: widths.left - PANEL_WIDTHS.left.usual, right: widths.right - PANEL_WIDTHS.right.usual };
  const all = spare.left + spare.right;
  if (all <= 0) return widths[side];
  return Math.round(widths[side] - (Math.min(over, all) * spare[side]) / all);
}

/** How much of its side of the window a panel takes: its width, and 12 clear on both sides of it. */
export function panelReach(side: PanelSide, state: Pick<State, "widths" | "viewport"> = get()): number {
  return shownWidth(state, side) + 24;
}

/** Make a side panel this wide, within what it allows. With no width, as wide as it starts. */
export function setPanelWidth(side: PanelSide, width?: number): void {
  const { usual, min, max } = PANEL_WIDTHS[side];
  const next = Math.round(Math.max(min, Math.min(max, width ?? usual)));
  const { widths } = get();
  if (widths[side] === next) return;
  set({ widths: { ...widths, [side]: next } });
  keep("widths", JSON.stringify({ ...widths, [side]: next }));
}

function key(what: string): string {
  return `matter:${get().info?.project ?? ""}:${what}`;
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
    const widths = JSON.parse(localStorage.getItem(key("widths")) ?? "{}") as Partial<Record<PanelSide, unknown>> | null;
    const wide = (side: PanelSide) => (typeof widths?.[side] === "number" ? Math.max(PANEL_WIDTHS[side].min, Math.min(PANEL_WIDTHS[side].max, widths[side])) : PANEL_WIDTHS[side].usual);
    set({
      widths: { left: wide("left"), right: wide("right") },
      // A component's details are open beside its tile, so an address that opens them opens that tab.
      // It opens on Components, where a screen is built from, and after that as it was left.
      leftTab: get().details !== null ? "components" : tab === "layers" || tab === "tokens" ? tab : "components",
      folded: Object.fromEntries((Array.isArray(folded) ? folded : []).filter((entry): entry is string => typeof entry === "string").map((entry) => [entry, true as const])),
    });
  } catch {
    // Start on Components with everything open.
  }
}

/** Open a side panel or put it away. It is kept for the browser, the same in every project. */
export function setPanel(side: PanelSide, open: boolean): void {
  const { panels } = get();
  if (panels[side] === open) return;
  const next = panelsAfter(panels, side, open, isNarrow());
  set({ panels: next });
  try {
    localStorage.setItem("matter:panels", JSON.stringify(next));
  } catch {
    // Not worth a message.
  }
}

/** Bring the list of boards into sight: the left panel open, on Layers, with Boards unfolded. */
export function showBoards(): void {
  setPanel("left", true);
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
