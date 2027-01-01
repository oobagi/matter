/** The open board: loading it, saving it, and its undo history. */
import { BOARD_VERSION, itemsById, parseBoard, serializeBoard, tidyGroups, tidyParents, type Item } from "../../shared/board.ts";
import type { BoardInfo, ServerEvent } from "../../shared/bridge.ts";
import { fitCamera, type Camera, type Rect } from "../../shared/geometry.ts";
import { moved } from "../../shared/order.ts";
import { api, WINDOW_ID } from "./api.ts";
import { keptAs } from "./base.ts";
import { History } from "./history.ts";
import { boundsOfAll, forFile, keptIn, settled } from "./items.ts";
import { NARROW_PADDING, narrowFreeArea } from "../../shared/narrow.ts";
import { isNarrow, panelReach, showBoards } from "./sidebar.ts";
import { withStartSizes } from "./sizing.ts";
import { loadTokens } from "./tokens.ts";
import { dropUndoToast, get, measure, set, toast, type State } from "./store.ts";

const SAVE_DELAY_MS = 300;
/** What undo brings back: the items, and the theme the board was in. */
interface Snapshot {
  items: Item[];
  theme: string | null;
}

const history = new History<Snapshot>();

/** The text the board's file holds, as far as Matter knows. */
let savedText = "";
/** The same board as Matter would write it. A file laid out by hand is left alone until something on the board changes. */
let savedBoard = "";
let saveTimer: ReturnType<typeof setTimeout> | undefined;
/** True from a change on the board until it is sent to be saved. */
let unsaved = false;
/** How many saves are on their way. */
let saving = 0;
/** Another window saved this board and this one has yet to read it, because it was busy with a change of its own. */
let missed = false;
/** Goes up each time the board is read again, so only the last answer is taken. */
let asked = 0;
/** The board from before a drag, kept until the drag ends so the whole drag is one undo step. */
let gesture: Snapshot | undefined;

function snapshot(): Snapshot {
  const { items, theme } = get();
  return { items, theme };
}

function currentText(): string {
  const { name, items, theme } = get();
  return serializeBoard({ version: BOARD_VERSION, name, ...(theme ? { theme } : {}), items: forFile(items, measure) });
}

function fileHolds(text: string, board = text): void {
  savedText = text;
  savedBoard = board;
}

function syncHistory(): void {
  set({ canUndo: history.canUndo, canRedo: history.canRedo });
}

export interface ChangeOptions {
  /** Changes with the same key that come close together undo as one. */
  merge?: string;
  /** False for a change that is not the user's own, such as a size filled in from a picture. */
  record?: boolean;
  /**
   * What else changes with the items, such as the guides a drag shows. It is set at once with them, so a step of a
   * drag is one change of the store and not several, and it is set as well when the items turn out not to change.
   */
  also?: Partial<Pick<State, "overlay">>;
}

/**
 * Change the board's items. Every edit goes through here, so every edit is
 * saved and can be undone.
 *
 * A board that was only looked at may hold things that do not say which
 * section or frame they are in, and are placed by where they lie. Before the
 * person's first change each of them is made to say it, as it is then, and
 * every change after keeps them saying it. So nothing changes hands because
 * it was nudged over an edge: only an act that means to does that.
 */
export function change(next: Item[] | ((items: Item[]) => Item[]), options: ChangeOptions = {}): void {
  const held = get().items;
  // A drag that is given up puts back the very board it began on, which is then no change at all.
  if (gesture && next === gesture.items) {
    if (next !== held) set({ ...options.also, items: next });
    else if (options.also) set(options.also);
    return;
  }
  const own = options.record !== false;
  const before = own ? settled(held, measure) : held;
  const made = typeof next === "function" ? next(before) : next;
  if (made === before || made === held) {
    if (options.also) set(options.also);
    return;
  }
  // A group left with one thing in it, or none, is gone, however that came about. A thing in a section that is gone is in none.
  const after = tidyParents(tidyGroups(own ? keptIn(made, before, measure) : made));
  // A toast that offers to undo is about the change before this one.
  if (options.record !== false) dropUndoToast();
  if (options.record !== false && !gesture) history.record(snapshot(), options.merge);
  const byId = itemsById(after);
  const { selection } = get();
  set({ ...options.also, items: after, selection: selection.every((id) => byId.has(id)) ? selection : selection.filter((id) => byId.has(id)), canUndo: history.canUndo, canRedo: history.canRedo });
  scheduleSave();
}

/**
 * Size the components that came without one, as a file written outside
 * Matter may leave them. Called when a board is read and when the
 * definitions are. It is no step to undo: the board only now says what it showed.
 */
export function sizeComponents(): void {
  change((items) => withStartSizes(items, get().runtime.definitions), { record: false });
}

/** Start a drag: changes until `endGesture` are one undo step. */
export function beginGesture(): void {
  gesture ??= snapshot();
}

export function endGesture(): void {
  const before = gesture;
  gesture = undefined;
  if (before && before.items !== get().items) history.record(before);
  history.seal();
  syncHistory();
  if (missed) void catchUp();
}

/** End a run of typing or nudging, so the next change is its own undo step. */
export function sealHistory(): void {
  history.seal();
}

function restore(before: Snapshot | undefined): void {
  if (!before) return;
  dropUndoToast();
  const ids = new Set(before.items.map((item) => item.id));
  const { selection, part } = get();
  const kept = selection.filter((id) => ids.has(id));
  // A part that is being looked at stays selected while its component does. If the step took the part away, the selection falls back when the component draws again.
  set({ items: before.items, theme: before.theme, selection: kept, part: kept.length === selection.length ? part : null, editing: null });
  syncHistory();
  scheduleSave();
}

export function undo(): void {
  restore(history.undo(snapshot()));
}

export function redo(): void {
  restore(history.redo(snapshot()));
}

/** Show the board in another of the project's themes. It is saved with the board, and can be undone. */
export function setBoardTheme(theme: string): void {
  if (theme === get().theme) return;
  history.record(snapshot());
  history.seal();
  set({ theme });
  syncHistory();
  scheduleSave();
}

function scheduleSave(): void {
  unsaved = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void saveNow(), SAVE_DELAY_MS);
}

/** Save what was changed here. A window that changed nothing never writes, so it cannot put an old board over another window's. */
export async function saveNow(keepalive = false): Promise<void> {
  clearTimeout(saveTimer);
  const { boardId } = get();
  if (!boardId || !unsaved) return;
  unsaved = false;
  const text = currentText();
  if (text !== savedText && text !== savedBoard) {
    const before = [savedText, savedBoard] as const;
    fileHolds(text);
    saving += 1;
    try {
      await api.write(boardId, text, keepalive);
    } catch (error) {
      fileHolds(...before);
      unsaved = true;
      toast(`Could not save: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      saving -= 1;
    }
  }
  if (missed) void catchUp();
}

/**
 * Read the open board again, since another window may have saved it. What was
 * changed here and is not in the file yet comes first: then this waits, and
 * reads once that is saved. A board that changed here while it was being read
 * is read again for the same reason.
 */
export async function catchUp(): Promise<void> {
  const { boardId } = get();
  if (!boardId) return;
  const busy = () => unsaved || saving > 0 || gesture !== undefined;
  missed = busy();
  if (missed) return;
  const held = savedText;
  asked += 1;
  const turn = asked;
  const text = await api.read(boardId).catch(() => undefined);
  if (turn !== asked || get().boardId !== boardId || text === undefined) return;
  if (busy()) missed = true;
  else if (savedText !== held) await catchUp();
  else takeText(boardId, text);
}

function cameraKey(id: string): string {
  return keptAs(get().info?.project, `camera:${id}`);
}

/** How long the view is left to come to rest before it is written down. */
const CAMERA_DELAY_MS = 200;
/** The view that is waiting to be written down, as it was when it was last asked to be kept, and the board it is of. */
let cameraToKeep: { key: string; camera: Camera; last: string; board: string } | undefined;
let cameraTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * Keep the view for the next time the board is opened. A wheel and a drag ask at every step, and writing to storage
 * holds the page up each time, so the view is written once, a moment after the last of them, as it was then.
 */
export function rememberCamera(): void {
  const { boardId, camera, info } = get();
  if (!boardId) return;
  cameraToKeep = { key: cameraKey(boardId), camera, last: keptAs(info?.project, "board"), board: boardId };
  clearTimeout(cameraTimer);
  cameraTimer = setTimeout(keepCamera, CAMERA_DELAY_MS);
}

/** Write down the view that is waiting, at once: the page is going away, or another board is about to be shown. */
export function keepCamera(): void {
  clearTimeout(cameraTimer);
  const waiting = cameraToKeep;
  cameraToKeep = undefined;
  if (!waiting) return;
  try {
    localStorage.setItem(waiting.key, JSON.stringify(waiting.camera));
    localStorage.setItem(waiting.last, waiting.board);
  } catch {
    // Private windows may refuse storage. The camera is only a convenience.
  }
}

function recallCamera(id: string): Camera | undefined {
  try {
    const camera = JSON.parse(localStorage.getItem(cameraKey(id)) ?? "null") as Partial<Camera> | null;
    if (camera && [camera.x, camera.y, camera.z].every((value) => typeof value === "number" && Number.isFinite(value))) return camera as Camera;
  } catch {
    // Fall through to fitting the board.
  }
  return undefined;
}

export function lastBoard(): string | undefined {
  try {
    return localStorage.getItem(keptAs(get().info?.project, "board")) ?? undefined;
  } catch {
    return undefined;
  }
}

/** The part of the canvas the left panel and the toolbar leave free. The panel with the properties goes where there is room for it, so it takes none of this. */
export function freeArea(): Rect {
  const state = get();
  const { viewport, panelOpen } = state;
  if (isNarrow(state)) return narrowFreeArea(viewport, panelOpen);
  const left = panelOpen ? panelReach(state) : 0;
  return { x: left, y: 0, w: Math.max(200, viewport.w - left), h: Math.max(200, viewport.h - 72) };
}

/** Show `bounds`, or the whole board, in the free part of the canvas. */
export function zoomToFit(bounds?: Rect): void {
  const target = bounds ?? boundsOfAll(get().items, measure);
  const area = freeArea();
  if (!target) {
    set({ camera: { x: Math.round(area.x + area.w / 2), y: Math.round(area.y + area.h / 2), z: 1 } });
    return;
  }
  const camera = fitCamera(target, area, isNarrow() ? NARROW_PADDING : 48);
  set({ camera: { x: camera.x + area.x, y: camera.y + area.y, z: camera.z } });
  rememberCamera();
}

function show(name: string, items: Item[], id: string, theme: string | null = null): void {
  history.clear();
  gesture = undefined;
  unsaved = false;
  missed = false;
  asked += 1;
  // The view of the board that was open is written down before this one's takes its place.
  keepCamera();
  // A menu, and a name being typed, were for what the board before this one showed.
  set({ boardId: id, name, theme, items, selection: [], editing: null, placing: null, menu: null, naming: null, canUndo: false, canRedo: false });
  const url = new URL(location.href);
  url.searchParams.set("board", id);
  window.history.replaceState(null, "", url);
  const camera = recallCamera(id);
  if (camera) set({ camera });
  // Pictures and text report their sizes after they are drawn, so fit once they have.
  else setTimeout(() => zoomToFit(), 120);
  sizeComponents();
}

export async function openBoard(id: string): Promise<void> {
  await saveNow();
  const text = await api.read(id);
  const fallback = get().boards.find((board) => board.id === id)?.name ?? "Untitled";
  if (text === undefined) {
    fileHolds(serializeBoard({ version: BOARD_VERSION, name: fallback, items: [] }));
    show(fallback, [], id);
    return;
  }
  try {
    const { board, problems } = parseBoard(text, fallback);
    fileHolds(text, serializeBoard(board));
    show(board.name, board.items, id, board.theme ?? null);
    if (problems.length > 0) toast(problems.length === 1 ? (problems[0] as string) : `${problems.length} things in this board's file could not be read.`);
  } catch {
    fileHolds(serializeBoard({ version: BOARD_VERSION, name: fallback, items: [] }));
    show(fallback, [], id);
    toast(`${id}.json is not valid JSON, so the board is shown empty.`);
  }
}

function uniqueName(boards: BoardInfo[], base: string): string {
  const names = new Set(boards.map((board) => board.name));
  if (!names.has(base)) return base;
  for (let count = 2; ; count += 1) if (!names.has(`${base} ${count}`)) return `${base} ${count}`;
}

/** The boards as the project has them, with the open one after them when it has no file yet: it is still a board. */
function listed(boards: BoardInfo[]): BoardInfo[] {
  const { boardId, name } = get();
  return boardId && !boards.some((board) => board.id === boardId) ? [...boards, { id: boardId, name }] : boards;
}

/** Write the open board as it is on screen, so its file holds all of it before that file is copied or put away. */
async function writeOpen(): Promise<void> {
  clearTimeout(saveTimer);
  const { boardId } = get();
  if (!boardId) return;
  const text = currentText();
  const pending = unsaved;
  unsaved = false;
  saving += 1;
  try {
    await api.write(boardId, text);
    fileHolds(text);
  } catch (error) {
    unsaved ||= pending;
    throw error;
  } finally {
    saving -= 1;
  }
}

/** A new board goes last in the list, opens, and is ready to be named. */
export async function createBoard(): Promise<void> {
  await saveNow();
  const board = await api.create(uniqueName(get().boards, "Untitled"));
  set({ boards: [...get().boards.filter((other) => other.id !== board.id), board] });
  showBoards();
  await openBoard(board.id);
  set({ renaming: board.id });
}

/** A copy of a board with everything on it. It is listed under the one it was made from, and opens. */
export async function duplicateBoard(id: string): Promise<void> {
  let copy: BoardInfo;
  try {
    if (id === get().boardId) await writeOpen();
    copy = await api.duplicate(id);
  } catch (error) {
    toast(`Could not duplicate the board: ${error instanceof Error ? error.message : String(error)}`);
    return;
  }
  set({ boards: listed(await api.boards()) });
  showBoards();
  await openBoard(copy.id);
}

/** Put a board at another place in the list. `to` is the place it has once it is there. */
export async function moveBoard(id: string, to: number): Promise<void> {
  const { boards } = get();
  const from = boards.findIndex((board) => board.id === id);
  const at = Math.max(0, Math.min(boards.length - 1, to));
  if (from === -1 || at === from) return;
  const next = moved(boards, from, at);
  // The list changes at once, and the project is told after.
  set({ boards: next });
  try {
    await api.order(next.map((board) => board.id));
  } catch (error) {
    toast(`Could not move the board: ${error instanceof Error ? error.message : String(error)}`);
    set({ boards: listed(await api.boards()) });
  }
}

export async function renameBoard(id: string, name: string): Promise<void> {
  const clean = name.trim();
  if (!clean) return;
  const open = id === get().boardId;
  if (open) {
    // Save first, so the file that gets renamed holds everything on screen.
    set({ name: clean });
    unsaved = true;
    await saveNow();
  }
  let renamed: BoardInfo;
  try {
    renamed = await api.rename(id, clean);
  } catch (error) {
    toast(`Could not rename the board: ${error instanceof Error ? error.message : String(error)}`);
    return;
  }
  if (open && get().boardId === id) {
    // The file moved with the name. Carry on with the same board under its new id.
    fileHolds(currentText());
    set({ boardId: renamed.id });
    const url = new URL(location.href);
    url.searchParams.set("board", renamed.id);
    window.history.replaceState(null, "", url);
    rememberCamera();
  }
  set({ boards: listed(await api.boards()) });
}

/**
 * Delete a board. Its file goes to the project's trash, and for a few
 * seconds Undo brings it back to its place in the list. The board's own
 * undo does not: that is the history of what is on the open board.
 */
export async function deleteBoard(id: string): Promise<void> {
  const before = get().boards;
  const at = before.findIndex((board) => board.id === id);
  const gone = before[at];
  if (!gone) return;
  const wasOpen = id === get().boardId;
  let kept: { trashed?: string; at?: number };
  try {
    // The file that is put away holds everything that is on screen.
    if (wasOpen) await writeOpen();
    kept = await api.remove(id);
  } catch (error) {
    toast(`Could not delete the board: ${error instanceof Error ? error.message : String(error)}`);
    return;
  }
  const rest = get().boards.filter((board) => board.id !== id);
  const boards = rest.length > 0 ? rest : [{ id: "untitled", name: "Untitled" }];
  set({ boards, ...(get().renaming === id ? { renaming: null } : {}) });
  // The board that takes its place in the list opens, or the one over it when it was the last.
  if (wasOpen) await openBoard((boards[Math.min(at, boards.length - 1)] as BoardInfo).id);
  const { trashed } = kept;
  if (trashed === undefined) return;
  toast(`Deleted ${gone.name}`, {
    undo: () => void restoreBoard(trashed, kept.at ?? at, wasOpen),
  });
}

async function restoreBoard(trashed: string, at: number, open: boolean): Promise<void> {
  let back: BoardInfo;
  try {
    back = await api.restore(trashed, at);
  } catch (error) {
    toast(`Could not bring the board back: ${error instanceof Error ? error.message : String(error)}`);
    return;
  }
  if (open) await openBoard(back.id);
  // The board made to stand in for the last one goes with it, unless something was put on it.
  set({ boards: listed(await api.boards()) });
}

/** A board file changed on disk, or the list of boards did. */
export function onServerEvent(event: ServerEvent): void {
  if (event.type === "reload") {
    location.reload();
    return;
  }
  if (event.type === "tokens") {
    void loadTokens();
    return;
  }
  if (event.type === "boards") {
    set({ boards: listed(event.boards) });
    return;
  }
  if (event.id !== get().boardId) return;
  if (event.type === "board") takeText(event.id, event.text);
  else if (event.by !== WINDOW_ID) void catchUp();
}

/** Show the open board as its file now has it. What is selected or being typed stays so while it is still there, and the view stays where it is. */
function takeText(id: string, text: string): void {
  if (text === savedText) return;
  try {
    const { board, problems } = parseBoard(text, get().name);
    fileHolds(text, serializeBoard(board));
    if (serializeBoard(board) === currentText()) return;
    // An edit made in the file or in another window is one more step, so it can be undone like any other.
    history.record(snapshot());
    history.seal();
    const ids = new Set(board.items.map((item) => item.id));
    const { selection, part, editing, wording } = get();
    const kept = selection.filter((other) => ids.has(other));
    const open = editing !== null && ids.has(editing);
    set({ name: board.name, theme: board.theme ?? null, items: board.items, selection: kept, part: kept.length === selection.length ? part : null, editing: open ? editing : null, wording: open ? wording : null });
    syncHistory();
    sizeComponents();
    if (problems.length > 0) toast(problems.length === 1 ? (problems[0] as string) : `${problems.length} things in this board's file could not be read.`);
  } catch {
    toast(`${id}.json is not valid JSON right now, so the board was left as it is.`);
  }
}
