import { useSyncExternalStore } from "react";
import { isBox, itemsById, type ArrowEnd, type Item, type Line, type ShapeKind, type Side } from "../../shared/board.ts";
import type { BoardInfo, ProjectInfo, RuntimeSnapshot, TokenFile } from "../../shared/bridge.ts";
import type { Camera, Point, Rect, Size } from "../../shared/geometry.ts";
import type { PartStep } from "../../shared/parts.ts";
import type { GapGuide, Guide } from "../../shared/snapping.ts";
import { forgetHolders } from "./items.ts";

/**
 * What the pointer does. Select arranges the board, and a component is a
 * thing to pick up like any other. Hand only moves the view. Interact uses
 * the components, which then take the pointer and the keyboard themselves.
 * The rest each make one kind of item.
 */
/** `interact` is the tool that is on in Preview: the components take the pointer and the keys. */
export type Tool = "select" | "hand" | "interact" | "note" | "text" | "shape" | "section" | "arrow" | "image";

/**
 * A run of Preview. `screen` is the one screen that is shown, alone and
 * fitted in the window, or null on a board with no screens, which is then
 * run where it is. `back` is how the board was looked at before, which is
 * what going back to editing puts back.
 */
export interface Preview {
  screen: string | null;
  back: { camera: Camera; selection: string[]; part: readonly PartStep[] | null };
}

/** What the left panel shows: what is on the board, the project's components, or its design tokens. */
export type LeftTab = "layers" | "components" | "tokens";

/** A token's value as changed here and not yet written to its file. */
export interface TokenEdit {
  /** The stylesheet it is in. */
  path: string;
  name: string;
  /** The blocks the declaration is in, outermost first. */
  context: readonly string[];
  /** What the file said when the change was made. */
  from: string;
  value: string;
}

export interface TokensState {
  /** The token stylesheets as they are on disk. */
  files: readonly TokenFile[];
  /** Unsaved changes, by stylesheet and token key. */
  edits: Readonly<Record<string, TokenEdit>>;
  saving: boolean;
}

/** A component on its way to the board, riding the pointer at the size it will have there. */
export interface Placing {
  /** The id of its definition. */
  definition: string;
  /** The state it goes down in, or undefined for the live component. */
  state: string | undefined;
  /** The live component's control values that differ from where its definition starts them. */
  values?: Record<string, unknown>;
  /** Where the pointer is, in the window. */
  x: number;
  y: number;
  /** True while it is dragged from its tile: letting go puts it down. Otherwise a press on the board does. */
  held: boolean;
}

/** Words of a component being typed where they are drawn. */
export interface Wording {
  /** The text control that holds them. */
  control: string;
  /** Where on the board they were found, to tell them from the same words drawn elsewhere in the component. */
  x: number;
  y: number;
}

/** What a right-click menu is a menu for. */
export type MenuFor =
  /** What is selected, right-clicked on the board. `at` is the point of the board that was under the pointer, which is where Paste here puts things. */
  | { kind: "things"; at: Point }
  /** What is selected, right-clicked on its row in Layers. */
  | { kind: "layers" }
  /** The part that is selected, on the board or in Layers. */
  | { kind: "part" }
  /** The board itself, where nothing is. */
  | { kind: "canvas"; at: Point }
  /** A board, on its row. */
  | { kind: "board"; id: string }
  /** A component as its tile shows it, or as one picture in its details does: the way it would go on the board. */
  | { kind: "component"; definition: string; state: string | undefined; values?: Record<string, unknown> | undefined; details: boolean };

/** The right-click menu that is open. `x` and `y` are where the pointer was in the window, and each one opened has its own `id`. */
export interface OpenMenu {
  id: number;
  x: number;
  y: number;
  on: MenuFor;
}

export interface State {
  info: ProjectInfo | null;
  boards: BoardInfo[];
  boardId: string | null;
  name: string;
  /** The name of the theme the board's file asks for, or null when it names none. */
  theme: string | null;
  items: Item[];
  selection: string[];
  /**
   * The part of the one selected component that is being looked at: where it is among the component's parts,
   * level by level. A part is one of the project's own components that the component draws. It is looked at and
   * never changed, and nothing about it is in the board's file. Null when the selection is the thing itself.
   */
  part: readonly PartStep[] | null;
  /** The part the pointer is over, on the board or in the Layers list: the one the next press would pick. */
  overPart: { item: string; path: readonly number[] } | null;
  /** The lists of parts that are open in Layers, and how many more of a long run of one kind are shown, by key. They start shut and are not kept. */
  partsOpen: Readonly<Record<string, number>>;
  /** Goes up when what the project's components drew changes, so what is read from it is read again. */
  drawn: number;
  /** The item that is open: a note or text whose words are being typed, or a component in use. */
  editing: string | null;
  /** The text control whose words are being typed where the component in `editing` draws them. Null while that component is open for use instead. */
  wording: Wording | null;
  /** The board whose name is being typed in the list. */
  renaming: string | null;
  /** The thing whose name is being typed on its row in Layers. */
  naming: string | null;
  /** The right-click menu that is open. There is never more than one. */
  menu: OpenMenu | null;
  tool: Tool;
  /** What the Shape and Arrow tools make: the shape and the kind of line last picked. */
  draw: { shape: ShapeKind; line: Line };
  /** The run of Preview that is on, or null while the board is being edited. */
  preview: Preview | null;
  /** An arrow drawn off the side of an item and let go on empty board, and the point it was left at: what goes there is being picked. */
  offer: { arrow: string; x: number; y: number } | null;
  /** A drag is moving or sizing what is selected. */
  dragging: boolean;
  /** What a drag is moving across the board, which is painted over everything until it is let go. */
  lifted: ReadonlySet<string> | null;
  camera: Camera;
  /** The zoom is changing step after step: the wheel or two fingers are zooming, or the view is on its way to a screen in Preview. See `zoomUnderWay`. */
  zooming: boolean;
  viewport: Size;
  /** The left panel is open. When it is not, it is rolled up into its header, and on a phone it is away. */
  panelOpen: boolean;
  /** The panel with the properties of what is selected is open beside it. */
  properties: boolean;
  /** Everything of Matter's over the canvas is put away, to look at the board alone. It all comes back as it was. */
  bare: boolean;
  /** Where the pointer is over the canvas, from its top left corner, while a tool that puts something down is picked. Null when it is elsewhere. */
  pointer: Point | null;
  /** The tab the left panel is on. */
  leftTab: LeftTab;
  /** How wide the left panel is. A drag of its inner edge changes it, and it is kept in the browser. */
  panelWidth: number;
  /** The sections of the panels that are folded shut, and the sections and frames in the Layers list that are, by key. */
  folded: Readonly<Record<string, true>>;
  /** The item the pointer is over in the Layers list, marked on the board. */
  hovered: string | null;
  /**
   * What the components said while they were used under Interact, by item: the row that is selected, the tab
   * that is open. It is shown over what the board says and is never part of the board, so using a screen
   * changes no file. Leaving Interact empties it.
   */
  played: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  /** How many times a thing on the board was used under Interact and then left. A new number draws it afresh, as it was designed. */
  runs: Readonly<Record<string, number>>;
  runtime: RuntimeSnapshot;
  /** One short thing said at the bottom of the window. With `undo`, it ends in a button that takes back the change it tells of. */
  toast: { id: number; text: string; undo?: true } | null;
  canUndo: boolean;
  canRedo: boolean;
  /** Goes up when an item that sizes itself changes size on screen. */
  measured: number;
  /** The component being placed, or null when none is. */
  placing: Placing | null;
  spaceHeld: boolean;
  /** The pointer is over the board, and not over a panel or the toolbar. */
  overBoard: boolean;
  /** The list of shortcuts is open. */
  help: boolean;
  /** What a drag in progress draws over the canvas. */
  overlay: Overlay;
  /** The page's background color in each theme, by the theme's name. */
  pageColors: Readonly<Record<string, string>>;
  /** Goes up when the page's stylesheets change, so a color read from them is read again. */
  styles: number;
  tokens: TokensState;
  /** Why a component that something else holds could not be drawn, by its id. */
  problems: Readonly<Record<string, string>>;
  /** The id of the component whose details are open over the board, or null when none are. */
  details: string | null;
}

export interface Overlay {
  marquee: Rect | null;
  /** A section or an empty image being drawn, or where a component dragged out of a page would land. */
  draft: Rect | null;
  /** An arrow being drawn. */
  arrow: { from: ArrowEnd; to: ArrowEnd; line: Line } | null;
  /** The items an arrow end would attach to if it were let go now, or the one thing that would take dragged components. */
  targets: readonly string[];
  /** The item an arrow end is over, whose sides are shown to attach to, and the side it would attach to if it were let go now. */
  sides: { id: string; side: Side | null } | null;
  /** True when `targets` is what would take dragged components. */
  taking: boolean;
  /** The slot of it they would go in, when that is not its first. */
  slot: string | null;
  /** The line a dragged component would go at among what a page or another component holds, in the world. */
  drop: Rect | null;
  /** What the dragged box is lined up with, and the equal gaps beside it. */
  guides: readonly Guide[];
  gaps: readonly GapGuide[];
  panning: boolean;
}

const NO_LIST: readonly never[] = [];
export const NO_OVERLAY: Overlay = { marquee: null, draft: null, arrow: null, targets: NO_LIST, sides: null, taking: false, slot: null, drop: null, guides: NO_LIST, gaps: NO_LIST, panning: false };

/** Nothing played, and nothing run: one empty record, so nothing is drawn again for it. */
export const NO_PLAYED: Readonly<Record<string, never>> = {};

let state: State = {
  info: null,
  boards: [],
  boardId: null,
  name: "",
  theme: null,
  items: [],
  selection: [],
  part: null,
  overPart: null,
  partsOpen: {},
  drawn: 0,
  editing: null,
  wording: null,
  renaming: null,
  naming: null,
  menu: null,
  tool: "select",
  draw: { shape: "rectangle", line: "elbow" },
  preview: null,
  offer: null,
  dragging: false,
  lifted: null,
  camera: { x: 0, y: 0, z: 1 },
  zooming: false,
  viewport: { w: 0, h: 0 },
  panelOpen: true,
  properties: false,
  bare: false,
  pointer: null,
  leftTab: "layers",
  panelWidth: 300,
  folded: {},
  hovered: null,
  played: NO_PLAYED,
  runs: NO_PLAYED,
  runtime: { status: "loading", definitions: [] },
  toast: null,
  canUndo: false,
  canRedo: false,
  measured: 0,
  placing: null,
  spaceHeld: false,
  overBoard: false,
  help: false,
  overlay: NO_OVERLAY,
  pageColors: {},
  styles: 0,
  tokens: { files: [], edits: {}, saving: false },
  problems: {},
  details: null,
};

const listeners = new Set<() => void>();

export function get(): State {
  return state;
}

/** The things on the board that were pressed while under Interact. */
const used = new Set<string>();

/** Note that something on the board itself was used under Interact, so it is drawn afresh when Interact is left. */
export function usedInRun(id: string): void {
  used.add(id);
}

/** What ends with a run under Interact: what the components said is put away, and each thing that was used starts over. */
function endRun(): Partial<State> {
  const runs = { ...state.runs };
  for (const id of used) runs[id] = (runs[id] ?? 0) + 1;
  const ended = { played: NO_PLAYED, ...(used.size > 0 ? { runs } : {}) };
  used.clear();
  return ended;
}

/** What Preview puts back when it ends: how the board was looked at, and what was selected, where that is still there. */
function previewBack(preview: Preview, items: readonly Item[]): Partial<State> {
  const ids = new Set(items.map((item) => item.id));
  const selection = preview.back.selection.filter((id) => ids.has(id));
  return { camera: preview.back.camera, selection, part: selection.length === preview.back.selection.length ? preview.back.part : null };
}

/** True from when the selection fell back by itself, because the part that was selected went away, until it is next picked by hand. */
let fellBack = false;

/** Whether what is selected got there by itself, when a part went away. A Delete meant for the part must not take the component around it. */
export function selectionFellBack(): boolean {
  return fellBack;
}

/** Note that the selection has just fallen back by itself. */
export function noteFellBack(): void {
  fellBack = true;
}

export function set(patch: Partial<State>): void {
  // Interact is a run of the screen, so whatever leaves it, or goes to another board, ends the run.
  const leaving = state.tool === "interact" && ((patch.tool !== undefined && patch.tool !== "interact") || (patch.boardId !== undefined && patch.boardId !== state.boardId));
  // A part is in the one thing selected, so whatever selects something is on the thing itself unless it says otherwise.
  const whole = "selection" in patch && !("part" in patch) && state.part !== null ? { part: null } : {};
  if ("selection" in patch) fellBack = false;
  // The properties are of what is selected, so with nothing selected they are closed.
  const closed = patch.selection?.length === 0 && state.properties ? { properties: false } : {};
  // Preview ends with the tool it runs under. Back on the same board, the view and the selection are as they were before it. Another board has its own, and is opened for editing.
  const switched = patch.boardId !== undefined && patch.boardId !== state.boardId;
  const ended = !leaving ? {} : switched ? { preview: null, tool: "select" as const } : state.preview ? { preview: null, ...previewBack(state.preview, patch.items ?? state.items) } : {};
  // Words are typed in the item that is open, so whatever opens or closes one ends them unless it says otherwise.
  state = { ...state, ...("editing" in patch && !("wording" in patch) ? { wording: null } : {}), ...whole, ...closed, ...patch, ...(leaving ? endRun() : {}), ...ended };
  for (const listener of listeners) listener();
}

/** How long after the last step of a zoom the board is still kept as a picture of its own. */
const ZOOM_REST_MS = 200;
let zoomRest: ReturnType<typeof setTimeout> | undefined;

/**
 * Say that the zoom has just changed, and that more steps are likely: a turn of the wheel, a pinch, a frame of a
 * move. While that goes on the board is a layer of its own, which the browser scales as a picture. Otherwise every
 * step draws every tile of the board again, which is most of what a zoom costs. A moment after the last step the
 * board is drawn the way it always is, so at rest nothing is different.
 */
export function zoomUnderWay(): void {
  if (!state.zooming) set({ zooming: true });
  clearTimeout(zoomRest);
  zoomRest = setTimeout(() => set({ zooming: false }), ZOOM_REST_MS);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Read one thing from the store. The selector must hand back the same value until that thing changes. */
export function useStore<T>(selector: (state: State) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

/** Sizes of the items that size themselves (text, components, notes that grew), as the screen has them. */
const sizes = new Map<string, Size>();
let pending = false;

/**
 * Where something another item holds was last seen: its box, measured from
 * the corner of the item on the board that it is in, so it stays right
 * while that item is dragged. `row` says it sits beside its neighbors.
 */
export interface HeldPlace extends Rect {
  row: boolean;
  /** The sides on which it takes all the room what holds it has. */
  fills: { w: boolean; h: boolean };
}

const places = new Map<string, HeldPlace & { root: string }>();

/** The size of an item as the screen has it. For one that something else holds, where it is on the board as well. */
export function measure(id: string): (Size & Partial<Point>) | undefined {
  const place = places.get(id);
  if (!place) return sizes.get(id);
  const root = itemsById(state.items).get(place.root);
  return root && isBox(root) ? { x: root.x + place.x, y: root.y + place.y, w: place.w, h: place.h } : undefined;
}

/** True when something held sits beside its neighbors, and not under them. */
export function sitsInRow(id: string): boolean {
  return places.get(id)?.row ?? false;
}

/** The sides on which something held takes all the room there is, as it was last drawn. */
export function fillsNow(id: string): { w: boolean; h: boolean } | undefined {
  return places.get(id)?.fills;
}

function measuredSoon(): void {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    set({ measured: state.measured + 1 });
  });
}

export function reportSize(id: string, size: Size | undefined): void {
  const before = sizes.get(id);
  if (size === undefined) {
    if (!before) return;
    sizes.delete(id);
  } else {
    if (before && Math.abs(before.w - size.w) < 0.5 && Math.abs(before.h - size.h) < 0.5) return;
    sizes.set(id, size);
  }
  // What lies wholly inside a section or a frame goes by these sizes.
  forgetHolders();
  measuredSoon();
}

/** Say where everything in `root` is now. What is no longer in it has no place any more. Nothing at all, when `root` is gone. */
export function reportPlaces(root: string, seen: ReadonlyMap<string, HeldPlace> | undefined): void {
  let changed = false;
  for (const [id, place] of places) {
    if (place.root !== root || seen?.has(id)) continue;
    places.delete(id);
    changed = true;
  }
  for (const [id, place] of seen ?? []) {
    const before = places.get(id);
    const same = before && before.root === root && before.row === place.row && before.fills.w === place.fills.w && before.fills.h === place.fills.h && Math.abs(before.x - place.x) < 0.5 && Math.abs(before.y - place.y) < 0.5 && Math.abs(before.w - place.w) < 0.5 && Math.abs(before.h - place.h) < 0.5;
    if (same) continue;
    places.set(id, { ...place, root });
    changed = true;
  }
  if (!changed) return;
  // A connector joined to one of these is where it is, and what holds a connector goes by its line.
  forgetHolders();
  measuredSoon();
}

/** Keep why a held component could not be drawn, or forget it once it can be. */
export function reportProblem(id: string, problem: string | undefined): void {
  const { problems } = state;
  if (problems[id] === problem) return;
  const { [id]: _gone, ...rest } = problems;
  set({ problems: problem === undefined ? rest : { ...rest, [id]: problem } });
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
let toastCount = 0;
/** What the Undo of the toast that is up does, when that is not the board's own undo. */
let toastUndo: (() => void) | undefined;

/**
 * Say one short thing at the bottom of the screen for a few seconds. With
 * `undo` it tells of a big change to the board and ends in an Undo button:
 * it stays a little longer, and goes at the next change to the board, so
 * that Undo always means this one thing. Given a function, Undo does that
 * in place of the board's own undo.
 */
export function toast(text: string, { once = false, undo = false }: { once?: boolean; undo?: boolean | (() => void) } = {}): void {
  // Said again while it is still up, as by a key held down, the one that is there stays.
  if (once && state.toast?.text === text) return;
  clearTimeout(toastTimer);
  toastCount += 1;
  toastUndo = typeof undo === "function" ? undo : undefined;
  set({ toast: { id: toastCount, text, ...(undo ? { undo: true as const } : {}) } });
  toastTimer = setTimeout(() => set({ toast: null }), undo ? 8000 : 5000);
}

/**
 * What the toast's Undo does when it is not the board's own undo, as for a
 * board that was deleted. Taking it takes the toast away, so it is done once.
 */
export function takeToastUndo(): (() => void) | undefined {
  const own = toastUndo;
  toastUndo = undefined;
  if (own) {
    clearTimeout(toastTimer);
    set({ toast: null });
  }
  return own;
}

/** Take away the toast that offers to undo the last change: the board has changed again. */
export function dropUndoToast(): void {
  if (state.toast?.undo) set({ toast: null });
}
