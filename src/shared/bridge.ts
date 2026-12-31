/**
 * The seam between Matter's own UI and the project's components. They share a
 * page but not a copy of React: the runtime is built by the project's Vite and
 * draws with the project's React, and Matter's UI talks to it only through
 * this interface.
 */
import type { Theme } from "./config.ts";
import type { DefinitionInfo } from "./definitions.ts";
import type { Rect } from "./geometry.ts";
import type { LayoutConfig } from "./layout.ts";
import type { CapturedPage, PageSource } from "./page-code.ts";
import type { TreeNode } from "./tree.ts";

/** Where an instance is drawn: on a board, in a component's details, or in its tile in the Components tab. */
export type Where = "board" | "details" | "tile";

export interface InstanceProps {
  component: string;
  state?: string;
  values?: Record<string, unknown>;
  /** The theme it is shown in, handed on to the project's wrapper. */
  theme?: Theme;
  /** Where it is drawn, handed on to the project's wrapper. A board, when left out. */
  where?: Where;
  /** What it holds in each of its slots, drawn inside it. */
  slots?: Record<string, TreeNode[]>;
  /** True when a click on it goes to a frame, so it can say so under the pointer. */
  link?: boolean;
}

/** What a page holds: its components top to bottom, each with everything in it, drawn as one tree by the project's React. */
export interface TreeProps {
  nodes: TreeNode[];
  theme?: Theme;
}

/**
 * Marks what the runtime drew for one held component, by the item's id. The
 * mark is on the component's own outermost elements: Matter puts no element
 * around a held component, so the project's markup is what it is in the app.
 * A component that draws no element of its own shares the element of the one
 * it holds, so a mark can carry more than one id, outermost first.
 */
export const ITEM_ATTRIBUTE = "data-matter-item";

/** Beside the mark when it is on an element of Matter's own around the component, which is only when React will not say what drew what. */
export const WRAP_ATTRIBUTE = "data-matter-wrap";

/** An id as it is written in a mark. The ids are kept as words, so one with a space in it is written without. */
export const heldMark = (id: string): string => encodeURIComponent(id);

/** The held components an element is marked for, outermost first. Nearly always one. */
export function heldIds(element: Element): string[] {
  return (element.getAttribute(ITEM_ATTRIBUTE) ?? "").split(" ").filter(Boolean).map(decodeURIComponent);
}

/** Selects the elements marked for one held component. */
export const heldSelector = (id: string): string => `[${ITEM_ATTRIBUTE}~="${CSS.escape(heldMark(id))}"]`;

/** Marks a component on a board that takes children and has none yet. */
export const EMPTY_ATTRIBUTE = "data-matter-empty";

/**
 * Marks the element the runtime draws each component in: a centered row as
 * large as the item on the board. Matter reads the component's own size from
 * what is inside it.
 */
export const BOX_ATTRIBUTE = "data-matter-box";

/**
 * On Matter's box around a live component whose definition names a width or
 * a height: the sides named, as words. On those sides the component is laid
 * out across the box, the way a column in the app lays out what is in it.
 */
export const FILL_ATTRIBUTE = "data-matter-fill";

/** Marks what the runtime draws for a component that is linked to a frame. */
export const LINK_ATTRIBUTE = "data-matter-link";

/** On Matter's own element in the page while the board is under Interact, which is when a link is followed. */
export const PLAY_ATTRIBUTE = "data-matter-play";

/**
 * On the root element of a screen's own document. Under Interact each screen is run in a document of its own,
 * so the window a component sees is the screen: a menu on <body>, a dialog in the top layer and `100vw` all
 * come out inside it. The runtime reads this to leave out what is only for a board.
 */
export const SCREEN_ATTRIBUTE = "data-matter-screen";

/** The element in a screen's document that the screen is drawn into, as an app's root element. */
export const SCREEN_ROOT = "matter-screen";

export type InstanceStatus = { kind: "ok" } | { kind: "missing"; message: string } | { kind: "error"; message: string };

export interface InstanceCallbacks {
  /** A live component wrote one of its controls back. */
  onChange(patch: Record<string, unknown>): void;
  onStatus(status: InstanceStatus): void;
  /** For the components it holds in its slots. */
  held?: TreeCallbacks;
}

export interface InstanceHandle {
  update(props: InstanceProps): void;
  unmount(): void;
}

export interface TreeCallbacks {
  /** A live component in the tree wrote one of its controls back. */
  onChange(id: string, patch: Record<string, unknown>): void;
  /** One of its components could not be drawn, or can be again. */
  onStatus(id: string, status: InstanceStatus): void;
}

export interface TreeHandle {
  update(props: TreeProps): void;
  unmount(): void;
}

export interface RuntimeSnapshot {
  status: "loading" | "ready" | "error";
  message?: string;
  definitions: DefinitionInfo[];
}

/**
 * A value a part was given, as it can be read: words, a number, on or off,
 * the names of the components it was handed, or a list (the words of its
 * first few things, and how many there are).
 */
export type PartValue = string | number | boolean | { components: string[] } | { items: string[]; count: number };

/**
 * One of the project's own components that a component on a board draws.
 * A part is looked at and never changed: nothing about it is in the board's
 * file, and it is read afresh from what the project's React drew.
 */
export interface Part {
  /** The id of its definition. Only a component with a definition is a part. */
  component: string;
  /** What React tells it from its neighbors by, when the project gave it one. */
  key?: string;
  /** What it goes by: the name, title, label or other words it was given, or else the first words it draws. Empty when it says nothing. */
  says: string;
  /** What it was given, in the project's order. */
  values: { name: string; value: PartValue }[];
  /** Where it is in the window, cut to what can be seen of it. Missing when nothing of it can be. */
  box?: Rect;
  /** The parts it draws in turn. */
  parts: Part[];
}

export interface MatterRuntime {
  snapshot(): RuntimeSnapshot;
  subscribe(listener: () => void): () => void;
  mount(element: HTMLElement, props: InstanceProps, callbacks: InstanceCallbacks): InstanceHandle;
  mountTree(element: HTMLElement, props: TreeProps, callbacks: TreeCallbacks): TreeHandle;
  /**
   * What the components in `nodes` drew, as the project's own components with their props, for the export.
   * `modules` are the project's modules as the page loaded them, so each component can be traced to the one that exports it.
   */
  capture(nodes: readonly TreeNode[], modules: readonly Record<string, unknown>[]): CapturedPage;
  /**
   * What a component is made of: the parts it draws, in order. `place` is the element `mount` or `mountTree` was given,
   * and `held` the id of a component something there holds; without it, the component `mount` drew there.
   * With `bare`, only what they are and what they say: where each one is, is not looked up.
   */
  parts(place: HTMLElement, held?: string, bare?: boolean): Part[];
  /** Bring a part into sight inside its component, when a list it is in has scrolled it away. `path` is its place among the parts, level by level. */
  showPart(place: HTMLElement, held: string | undefined, path: readonly number[]): void;
}

export const RUNTIME_KEY = "__matterRuntime";
export const RUNTIME_EVENT = "matter:runtime";

/** Paths the server answers on. Everything of Matter's own sits under one prefix. */
export const PATHS = {
  client: "/__matter/client/",
  /** The page a screen is run in, in a frame of its own. */
  screen: "/__matter/screen",
  assets: "/__matter/assets/",
  api: "/__matter/api/",
  entry: "/@matter/entry.js",
  runtime: "/@matter/runtime.js",
} as const;

export interface BoardInfo {
  id: string;
  name: string;
}

export interface ProjectInfo {
  /** The project's name, for the window title. */
  project: string;
  /** True when the config names a definitions file, so there is a runtime to load. */
  components: boolean;
  /** Why the config could not be read, when it could not. */
  configError?: string;
  /** The boards folder, relative to the project, for messages. */
  dir: string;
  /** The project's themes, the default first. Empty when it names none. */
  themes: Theme[];
  /** The stylesheets that hold its design tokens, relative to the project. */
  tokens: string[];
  /** What the config says of the project's layout component, when it names one. Which definition that is, is found in the page. */
  layout?: LayoutConfig;
}

/** A module of the project that a component on a page may come from. */
export interface SourceModule extends PageSource {
  /** The address the page loaded it from. */
  url: string;
}

/** The project's modules, nearest the definitions first, for the export. */
export interface PageSources {
  modules: SourceModule[];
  /** The folder an exported page is written for, relative to the project. Empty for the project's own folder. */
  folder: string;
}

/** One token stylesheet as it is on disk. `text` is missing when the file could not be read. */
export interface TokenFile {
  path: string;
  text?: string;
}

/** A new value for one custom property, named by the key the token parser gives it. */
export interface TokenChange {
  key: string;
  value: string;
}

export type ServerEvent =
  | { type: "boards"; boards: BoardInfo[] }
  /** A board file changed on disk and Matter did not write it. `text` is undefined when it is not JSON. */
  | { type: "board"; id: string; text: string }
  /** A window saved a board. `by` is the one that did, which has it already. The others read it again. */
  | { type: "saved"; id: string; by: string }
  /** A token stylesheet changed on disk. */
  | { type: "tokens" }
  | { type: "reload" };
