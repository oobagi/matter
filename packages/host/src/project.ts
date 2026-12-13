import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import {
  CommandError,
  emptyCanvasFile,
  type CanvasFile,
  type FrameMove,
  type Problem,
  type ProjectSnapshot,
} from "@matter/protocol";
import { readCanvasFile, writeCanvasFile } from "./canvas/file.ts";
import { placeFrames } from "./canvas/layout.ts";
import { discoverFrames } from "./frames/discover.ts";
import { CANVAS_FILE, MATTER_DIR } from "./paths.ts";
import { framePagePath } from "./server/frame-plugin.ts";
import { startFrameServer, type FrameServer } from "./server/frame-server.ts";

/** How long to wait after a file event before re-reading the project. */
const REFRESH_DELAY_MS = 60;

interface ProjectState {
  snapshot: ProjectSnapshot;
  canvas: CanvasFile;
  /** False when `canvas.json` exists but is unusable. Matter will not overwrite it. */
  canvasWritable: boolean;
}

/** One open project: its frame server, its frames, and its canvas file. */
export class Project {
  readonly root: string;
  readonly #name: string;
  readonly #server: FrameServer;
  readonly #onChange: (snapshot: ProjectSnapshot) => void;
  #state: ProjectState;
  /** Serializes everything that reads or writes project state. */
  #queue: Promise<unknown> = Promise.resolve();
  #refreshTimer: ReturnType<typeof setTimeout> | undefined;
  #closed = false;

  private constructor(
    root: string,
    name: string,
    server: FrameServer,
    state: ProjectState,
    onChange: (snapshot: ProjectSnapshot) => void,
  ) {
    this.root = root;
    this.#name = name;
    this.#server = server;
    this.#state = state;
    this.#onChange = onChange;

    server.onFileEvent((file) => {
      if (file === MATTER_DIR || file.startsWith(`${MATTER_DIR}/`)) this.#scheduleRefresh();
    });
  }

  static async open(root: string, onChange: (snapshot: ProjectSnapshot) => void): Promise<Project> {
    const info = await stat(root).catch(() => undefined);
    if (!info?.isDirectory()) {
      throw new CommandError("unsupported_project", "That folder does not exist.");
    }
    // Use the real path. File watchers report real paths, and comparing those
    // against a path that goes through a symlink would silently match nothing.
    const resolved = await realpath(path.resolve(root));

    const name = await readProjectName(resolved);
    const server = await startFrameServer(resolved);
    try {
      const state = await readState(resolved, name, server.origin);
      return new Project(resolved, name, server, state, onChange);
    } catch (error) {
      await server.close();
      throw error;
    }
  }

  get snapshot(): ProjectSnapshot {
    return this.#state.snapshot;
  }

  /** Move frames and save every frame's position, so the layout stays put from now on. */
  moveFrames(moves: readonly FrameMove[]): Promise<ProjectSnapshot> {
    return this.#enqueue(async () => {
      if (!this.#state.canvasWritable) {
        throw new CommandError(
          "invalid_request",
          `${CANVAS_FILE} could not be read, so Matter will not overwrite it. Fix or delete the file first.`,
        );
      }

      const known = new Set(this.#state.snapshot.frames.map((frame) => frame.id));
      for (const move of moves) {
        if (!known.has(move.frameId)) {
          throw new CommandError("invalid_request", `There is no frame with the id "${move.frameId}".`);
        }
      }

      // Entries for frames that are missing right now are kept. A frames file
      // with a syntax error should not cost its frames their positions.
      const frames = { ...this.#state.canvas.frames };
      for (const frame of this.#state.snapshot.frames) frames[frame.id] = { x: frame.x, y: frame.y };
      for (const move of moves) frames[move.frameId] = { x: Math.round(move.x), y: Math.round(move.y) };

      await writeCanvasFile(this.root, { ...this.#state.canvas, frames });
      await this.#reload();
      return this.#state.snapshot;
    });
  }

  async close(): Promise<void> {
    this.#closed = true;
    clearTimeout(this.#refreshTimer);
    await this.#queue.catch(() => undefined);
    await this.#server.close();
  }

  #scheduleRefresh(): void {
    if (this.#closed) return;
    clearTimeout(this.#refreshTimer);
    this.#refreshTimer = setTimeout(() => {
      void this.#enqueue(async () => {
        if (this.#closed) return;
        const before = JSON.stringify(this.#state.snapshot);
        await this.#reload();
        if (JSON.stringify(this.#state.snapshot) !== before) this.#onChange(this.#state.snapshot);
      }).catch(() => undefined);
    }, REFRESH_DELAY_MS);
  }

  async #reload(): Promise<void> {
    this.#state = await readState(this.root, this.#name, this.#server.origin);
  }

  #enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.#queue.then(task, task);
    this.#queue = run.catch(() => undefined);
    return run;
  }
}

async function readState(root: string, name: string, frameServerOrigin: string): Promise<ProjectState> {
  const [discovery, canvasState] = await Promise.all([discoverFrames(root), readCanvasFile(root)]);
  const problems: Problem[] = [...discovery.problems];

  let canvas = emptyCanvasFile();
  let canvasWritable = true;
  if (canvasState.status === "ok") {
    canvas = canvasState.file;
  } else {
    canvasWritable = false;
    problems.push({
      file: CANVAS_FILE,
      message: `${canvasState.message} Frames are shown in the default layout and cannot be moved until this is fixed.`,
    });
  }

  const frames = placeFrames(discovery.frames, canvas.frames).map((frame) => ({
    ...frame,
    path: framePagePath(frame.file, frame.exportName),
  }));

  return {
    snapshot: { root, name, frameServerOrigin, frames, problems },
    canvas,
    canvasWritable,
  };
}

async function readProjectName(root: string): Promise<string> {
  try {
    const manifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8")) as { name?: unknown };
    if (typeof manifest.name === "string" && manifest.name.trim() !== "") return manifest.name.trim();
  } catch {
    // No readable package.json. The folder name is a fine fallback.
  }
  return path.basename(root);
}
