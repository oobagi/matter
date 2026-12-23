/**
 * The seam between Matter's own UI and the project's components. They share a
 * page but not a copy of React: the runtime is built by the project's Vite and
 * draws with the project's React, and Matter's UI talks to it only through
 * this interface.
 */
import type { Theme } from "./config.ts";
import type { DefinitionInfo } from "./definitions.ts";

/** Where an instance is drawn: on a board, in a component's details, or in its tile in the Components panel. */
export type Where = "board" | "details" | "tile";

export interface InstanceProps {
  component: string;
  state?: string;
  values?: Record<string, unknown>;
  /** The theme it is shown in, handed on to the project's wrapper. */
  theme?: Theme;
  /** Where it is drawn, handed on to the project's wrapper. A board, when left out. */
  where?: Where;
}

/**
 * Marks the element the runtime draws each component in: a centered row as
 * large as the item on the board. Matter reads the component's own size from
 * what is inside it.
 */
export const BOX_ATTRIBUTE = "data-matter-box";

export type InstanceStatus = { kind: "ok" } | { kind: "missing"; message: string } | { kind: "error"; message: string };

export interface InstanceCallbacks {
  /** A live component wrote one of its controls back. */
  onChange(patch: Record<string, unknown>): void;
  onStatus(status: InstanceStatus): void;
}

export interface InstanceHandle {
  update(props: InstanceProps): void;
  unmount(): void;
}

export interface RuntimeSnapshot {
  status: "loading" | "ready" | "error";
  message?: string;
  definitions: DefinitionInfo[];
}

export interface MatterRuntime {
  snapshot(): RuntimeSnapshot;
  subscribe(listener: () => void): () => void;
  mount(element: HTMLElement, props: InstanceProps, callbacks: InstanceCallbacks): InstanceHandle;
}

export const RUNTIME_KEY = "__matterRuntime";
export const RUNTIME_EVENT = "matter:runtime";

/** Paths the server answers on. Everything of Matter's own sits under one prefix. */
export const PATHS = {
  client: "/__matter/client/",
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
  /** A token stylesheet changed on disk. */
  | { type: "tokens" }
  | { type: "reload" };
