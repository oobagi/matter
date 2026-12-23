import { useSyncExternalStore } from "react";
import type { ArrowEnd, Item } from "../../shared/board.ts";
import type { BoardInfo, ProjectInfo, RuntimeSnapshot, TokenFile } from "../../shared/bridge.ts";
import type { Camera, Rect, Size } from "../../shared/geometry.ts";
import type { GapGuide, Guide } from "../../shared/snapping.ts";

/**
 * What the pointer does. Select arranges the board, and a component is a
 * thing to pick up like any other. Hand only moves the view. Interact uses
 * the components, which then take the pointer and the keyboard themselves.
 * The rest each make one kind of item.
 */
export type Tool = "select" | "hand" | "interact" | "note" | "text" | "section" | "frame" | "arrow" | "image";

/** What the left panel shows: what is on the board, or the project's components. */
export type LeftTab = "layers" | "components";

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
  /** The Tokens panel is showing. */
  open: boolean;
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

export interface State {
  info: ProjectInfo | null;
  boards: BoardInfo[];
  boardId: string | null;
  name: string;
  /** The name of the theme the board's file asks for, or null when it names none. */
  theme: string | null;
  items: Item[];
  selection: string[];
  /** The item that is open: a note or text whose words are being typed, or a component in use. */
  editing: string | null;
  /** The board whose name is being typed in the list. */
  renaming: string | null;
  tool: Tool;
  camera: Camera;
  viewport: Size;
  panels: { left: boolean; right: boolean };
  /** The tab the left panel is on. */
  leftTab: LeftTab;
  /** The sections of the panels that are folded shut, and the sections and frames in the Layers list that are, by key. */
  folded: Readonly<Record<string, true>>;
  /** The item the pointer is over in the Layers list, marked on the board. */
  hovered: string | null;
  runtime: RuntimeSnapshot;
  toast: { id: number; text: string } | null;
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
  /** Whether the page is dark in each theme, by the theme's name. */
  pageDark: Readonly<Record<string, boolean>>;
  /** Goes up when the page's stylesheets change, so a color read from them is read again. */
  styles: number;
  tokens: TokensState;
  /** The id of the component whose details are open over the board, or null when none are. */
  details: string | null;
  /** The name of the theme details were last shown in, or null to follow the board's. It is their own, so looking at a component in another theme never changes a board. */
  detailsTheme: string | null;
}

export interface Overlay {
  marquee: Rect | null;
  /** A section or an empty image being drawn. */
  draft: Rect | null;
  /** An arrow being drawn. */
  arrow: { from: ArrowEnd; to: ArrowEnd } | null;
  /** The items an arrow end would attach to if it were let go now. */
  targets: readonly string[];
  /** What the dragged box is lined up with, and the equal gaps beside it. */
  guides: readonly Guide[];
  gaps: readonly GapGuide[];
  panning: boolean;
}

const NO_LIST: readonly never[] = [];
export const NO_OVERLAY: Overlay = { marquee: null, draft: null, arrow: null, targets: NO_LIST, guides: NO_LIST, gaps: NO_LIST, panning: false };

let state: State = {
  info: null,
  boards: [],
  boardId: null,
  name: "",
  theme: null,
  items: [],
  selection: [],
  editing: null,
  renaming: null,
  tool: "select",
  camera: { x: 0, y: 0, z: 1 },
  viewport: { w: 0, h: 0 },
  panels: { left: true, right: true },
  leftTab: "layers",
  folded: {},
  hovered: null,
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
  pageDark: {},
  styles: 0,
  tokens: { open: false, files: [], edits: {}, saving: false },
  details: null,
  detailsTheme: null,
};

const listeners = new Set<() => void>();

export function get(): State {
  return state;
}

export function set(patch: Partial<State>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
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

export function measure(id: string): Size | undefined {
  return sizes.get(id);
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
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    set({ measured: state.measured + 1 });
  });
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
let toastCount = 0;

/** Say one short thing at the bottom of the screen for a few seconds. */
export function toast(text: string): void {
  clearTimeout(toastTimer);
  toastCount += 1;
  set({ toast: { id: toastCount, text } });
  toastTimer = setTimeout(() => set({ toast: null }), 5000);
}
