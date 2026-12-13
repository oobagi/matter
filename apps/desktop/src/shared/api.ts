import type { FrameMove, ProjectSnapshot } from "@matter/protocol";

/**
 * The contract between the editor window and the main process.
 *
 * The main process owns the app's state and pushes it to the window whenever
 * it changes. The window only asks for things to happen. It is never handed a
 * way to read files or open arbitrary paths.
 */
export interface RecentProject {
  root: string;
  name: string;
}

export type ProjectState =
  | { phase: "idle" }
  | { phase: "opening"; root: string; name: string }
  | { phase: "open"; snapshot: ProjectSnapshot }
  | { phase: "failed"; root: string; name: string; message: string };

export interface AppState {
  project: ProjectState;
  recents: RecentProject[];
}

export type MenuCommand = "zoom-in" | "zoom-out" | "zoom-to-100" | "zoom-to-fit" | "zoom-to-selection";

export type ActionResult = { ok: true } | { ok: false; message: string };

export interface MatterApi {
  /** `darwin`, `win32` or `linux`. Used for small layout differences such as the title bar. */
  platform: string;
  getState(): Promise<AppState>;
  onState(listener: (state: AppState) => void): () => void;
  onMenuCommand(listener: (command: MenuCommand) => void): () => void;
  /** Show the folder picker and open what the person chooses. */
  pickProject(): Promise<void>;
  /** Reopen a project from the recents list. Paths not on that list are refused. */
  openRecent(root: string): Promise<void>;
  closeProject(): Promise<void>;
  moveFrames(moves: FrameMove[]): Promise<ActionResult>;
}

export const channels = {
  getState: "app:get-state",
  state: "app:state",
  menuCommand: "menu:command",
  pickProject: "project:pick",
  openRecent: "project:open-recent",
  closeProject: "project:close",
  moveFrames: "canvas:move-frames",
} as const;
