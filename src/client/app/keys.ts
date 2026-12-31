/**
 * What the keys for the boards, the panels and the bars do. `shortcuts.ts`
 * listens for the keys and calls these. Each one is something a control
 * does too, so a key and its control never drift apart.
 */
import { createBoard, deleteBoard, duplicateBoard, moveBoard, openBoard, setBoardTheme } from "./board.ts";
import { copyPage, downloadPage } from "./export.ts";
import { layerRows, layersToFold, layerTree } from "./layers.ts";
import { currentLayout } from "./layout.ts";
import { listedFor } from "./menu.ts";
import { findField, firstField, focusSoon, foldHeadings, layerFold, styleBarStart, viewMenuButton } from "./reach.ts";
import { takesComponents } from "./nesting.ts";
import { collapseParts } from "./parts.ts";
import { hasProperties, setLayerFolds, setLeftTab, setPanel, setProperties, showBoards, toggleFold } from "./sidebar.ts";
import { get, measure, set, type LeftTab, type State } from "./store.ts";
import { currentBoardTheme, otherTheme } from "./themes.ts";
import { revertTokens, saveTokens } from "./tokens.ts";

/** Open the board at a place in the list, counted from 0. With `last`, the last one. */
export function goToBoard(place: number | "last"): void {
  const { boards, boardId } = get();
  const board = boards[place === "last" ? boards.length - 1 : place];
  if (board && board.id !== boardId) void openBoard(board.id);
}

/** Open the board before the open one in the list, or the one after it. */
export function stepBoard(by: 1 | -1): void {
  const { boards, boardId } = get();
  const at = boards.findIndex((board) => board.id === boardId);
  if (at !== -1) goToBoard(Math.max(0, Math.min(boards.length - 1, at + by)));
}

export function newBoard(): void {
  void createBoard();
}

/** Type a new name for the open board, on its row. */
export function renameOpenBoard(): void {
  const { boardId } = get();
  if (boardId === null) return;
  showBoards();
  set({ renaming: boardId });
}

export function duplicateOpenBoard(): void {
  const { boardId } = get();
  if (boardId !== null) void duplicateBoard(boardId);
}

/** Move the open board one place up the list, or down. */
export function moveOpenBoard(by: 1 | -1): void {
  const { boards, boardId } = get();
  const at = boards.findIndex((board) => board.id === boardId);
  if (boardId !== null && at !== -1) void moveBoard(boardId, at + by);
}

/** Delete the open board. A note says so, with Undo. */
export function deleteOpenBoard(): void {
  const { boardId } = get();
  if (boardId !== null) void deleteBoard(boardId);
}

/** Show a tab of the left panel, and the panel with it when it is rolled up. Tokens only in a project that has them. */
export function showTab(tab: LeftTab): void {
  if (tab === "tokens" && (get().info?.tokens.length ?? 0) === 0) return;
  setPanel(true);
  setLeftTab(tab);
}

/** True while the Layers tab is the one in sight, which is when its key folds the layers instead of opening it. */
export function layersShown(state: Pick<State, "panelOpen" | "leftTab"> = get()): boolean {
  return state.panelOpen &&state.leftTab === "layers";
}

/**
 * Fold every layer shut but the ones on the way down to what is selected,
 * and the lists of parts with them. Nothing on the board changes.
 */
export function collapseLayers(): void {
  const { items, selection, part } = get();
  const rows = layerRows(layerTree(items, measure, takesComponents));
  // With a part selected, its component stays open as well: the part's row is under it.
  setLayerFolds(layersToFold(rows, selection).filter((id) => !(part !== null && selection.includes(id))));
  collapseParts();
}

/** Option L: the Layers tab, and once that is in sight, its layers folded shut. */
export function layersKey(): void {
  if (layersShown()) collapseLayers();
  else showTab("layers");
}

/** Put the keyboard in the field that finds a component. */
export function findComponent(root: ParentNode): void {
  showTab("components");
  focusSoon(() => findField(root));
}

/** Put the keyboard on the first field of the properties, which are opened for it. With nothing that has any selected, or no field there, nothing happens. */
export function goToProperties(root: ParentNode): void {
  if (!hasProperties()) return;
  setProperties(true);
  focusSoon(() => firstField(root));
}

/** Put the keyboard on the first control of the bar over what is selected. */
export function goToStyleBar(root: ParentNode): void {
  focusSoon(() => styleBarStart(root), 0);
}

/** Fold the section that is the `count`th one down the panels, or open it again. */
export function foldSection(root: ParentNode, count: number): void {
  foldHeadings(root)[count - 1]?.click();
}

/** Fold what the one selected layer holds, on its row in Layers, or open it again. */
export function foldSelectedLayer(root: ParentNode): void {
  const { selection } = get();
  if (selection.length === 1) layerFold(root, selection[0] as string)?.click();
}

/** Type a new name for the one thing selected, on its row in Layers, which is brought into sight. */
export function renameSelection(): void {
  const { selection } = get();
  if (selection.length !== 1) return;
  setPanel(true);
  setLeftTab("layers");
  toggleFold("layers", false);
  set({ naming: selection[0] as string });
}

/** Copy the code of the one screen selected, or download it. Nothing for anything else. */
export function codeOfSelection(download: boolean): void {
  const { items, selection } = get();
  const { code } = listedFor(items, selection, currentLayout());
  if (code !== undefined) void (download ? downloadPage(code) : copyPage(code));
}

/** The board's other theme, in a project with two. With more, the menu they are listed in opens. */
export function switchTheme(root: ParentNode): void {
  const state = get();
  const themes = state.info?.themes ?? [];
  if (themes.length < 2) return;
  const other = otherTheme(themes, currentBoardTheme(state));
  if (other) setBoardTheme(other.name);
  else viewMenuButton(root)?.click();
}

function unsavedTokens(): boolean {
  const { tokens } = get();
  return Object.keys(tokens.edits).length > 0 && !tokens.saving;
}

export function saveUnsavedTokens(): void {
  if (unsavedTokens()) void saveTokens();
}

export function revertUnsavedTokens(): void {
  if (unsavedTokens()) revertTokens();
}
