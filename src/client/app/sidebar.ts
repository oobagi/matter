/**
 * How the panels are left: which tab the left one is on, and which sections
 * are folded shut. Both are kept in the browser for the project, and not
 * for each board: the panels list the project's own things, the same on
 * every board, and a look around never writes a board file.
 */
import { get, set, type LeftTab } from "./store.ts";

/** How much of its side of the window a panel takes: its width, 264, and 12 clear on both sides of it. The stylesheet has the same numbers. */
export const PANEL_REACH = 288;
/** The same for the left panel, which is 300 wide: its three tabs are as wide as each other, and the longest word of theirs needs that much. */
export const LEFT_REACH = 324;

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
    set({
      // A component's details are open beside its tile, so an address that opens them opens that tab.
      leftTab: get().details !== null || tab === "components" ? "components" : tab === "tokens" ? "tokens" : "layers",
      folded: Object.fromEntries((Array.isArray(folded) ? folded : []).filter((entry): entry is string => typeof entry === "string").map((entry) => [entry, true as const])),
    });
  } catch {
    // Start on Layers with everything open.
  }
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
  const { [id]: _was, ...rest } = get().folded;
  const folded = shut ? { ...rest, [id]: true as const } : rest;
  set({ folded });
  keep("folded", JSON.stringify(Object.keys(folded)));
}

/** What a section needs to fold: whether it is open, and the press that changes it. Read through `useStore`, so the section draws again when it folds. */
export function foldOf(folded: Readonly<Record<string, true>>, id: string): { open: boolean; onToggle: () => void } {
  return { open: folded[id] !== true, onToggle: () => toggleFold(id) };
}
