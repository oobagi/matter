/**
 * The hub: one small server with one address that every project is opened at, under a path of its own. It starts a
 * project's server when something is asked of it and stops it when nobody is looking. This is what it says of itself.
 */
import type { BoardInfo } from "./bridge.ts";

/** Where Matter is, unless it is told otherwise. */
export const DEFAULT_PORT = 5300;

/** Everything of the hub's own is under this. No project can have an id that starts like it. */
export const HUB_PREFIX = "/__hub/";
export const HUB_API = "/__hub/api/";

/** A project the hub knows, as it is kept in `projects.json`. Times are ISO 8601. */
export interface KnownProject {
  /** Its path on the hub. Short, unique, and the same for as long as the hub knows it. */
  id: string;
  name: string;
  root: string;
  addedAt: string;
  /** When its page was last opened. Empty when it never was. */
  lastOpenedAt: string;
  /** The folder its boards and pictures are in, as its server last said. Missing until it has run once. */
  dir?: string;
}

export type ProjectStatus = "asleep" | "waking" | "awake" | "failed";

export interface BoardSummary extends BoardInfo {
  /** When its file was last written. */
  modified: string;
}

export interface ProjectState extends Omit<KnownProject, "dir"> {
  /** In the order they are listed in the project. */
  boards: BoardSummary[];
  state: ProjectStatus;
  /** Why it could not be started, or stopped by itself. Only when it failed. */
  error?: string;
  /** The rest is only there while it is awake. */
  pid?: number;
  port?: number;
  /** In bytes. Missing where the system does not say. */
  memory?: number;
  wokeAt?: string;
  /** How many pages have it open. One that has been out of sight for ten minutes does not count. */
  windows?: number;
  /** When it goes to sleep if nothing more is asked of it. Missing while a window has it open. */
  sleepsAt?: string;
  /** Whether it has components to show. */
  components?: boolean;
  /** It has an icon of its own, and this changes when the icon does. Missing when it has none. */
  icon?: string;
}

/**
 * What one Matter server wrote down about itself when it started, in `run/<pid>.json`. `hub` is the hub, `child` a
 * project's server that a hub started, and `standalone` a server started by hand for one project.
 */
export interface RunRecord {
  pid: number;
  kind: "hub" | "child" | "standalone";
  port: number;
  /** The project's folder. Empty for a hub. */
  root: string;
  project: string;
  startedAt: string;
  /** Without the key, when it needs one. */
  url: string;
}

export interface HubInfo {
  pid: number;
  port: number;
  startedAt: string;
  memory: number;
  version: string;
  /** True when the system started it on a visit, and it stops by itself once nothing is open. */
  onDemand: boolean;
}

export interface HubState {
  hub: HubInfo;
  projects: ProjectState[];
  /** Matter servers on this machine that this hub did not start. */
  others: (RunRecord & { memory?: number; icon?: string })[];
}
