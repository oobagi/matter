import path from "node:path";
import type { FrameMove, HostEvent } from "@matter/protocol";
import type { ActionResult, AppState, ProjectState } from "../shared/api.ts";
import { HostClient, HostCommandError } from "./host-client.ts";
import type { Recents } from "./recents.ts";

export interface AppControllerOptions {
  hostModulePath: string;
  recents: Recents;
  /** Called with the full state every time any part of it changes. */
  onState(state: AppState): void;
}

/**
 * Owns what the app is doing right now: which project is open, opening, or
 * failed. The window renders this state and asks for changes. Nothing else
 * holds a second copy.
 */
export class AppController {
  readonly #host: HostClient;
  readonly #recents: Recents;
  readonly #onState: (state: AppState) => void;
  #project: ProjectState = { phase: "idle" };
  /** Guards against an older, slower open finishing after a newer one. */
  #openToken = 0;

  constructor({ hostModulePath, recents, onState }: AppControllerOptions) {
    this.#recents = recents;
    this.#onState = onState;
    this.#host = new HostClient({
      modulePath: hostModulePath,
      onEvent: (event) => this.#handleHostEvent(event),
      onUnexpectedExit: () => this.#handleHostExit(),
    });
  }

  get state(): AppState {
    return { project: this.#project, recents: this.#recents.items };
  }

  /** The origin frames are served from, when a project is open. */
  get frameServerOrigin(): string | undefined {
    return this.#project.phase === "open" ? this.#project.snapshot.frameServerOrigin : undefined;
  }

  async openProject(root: string): Promise<void> {
    const token = ++this.#openToken;
    const name = path.basename(root);
    this.#setProject({ phase: "opening", root, name });

    try {
      const snapshot = await this.#host.request("project.open", { root });
      if (token !== this.#openToken) return;
      await this.#recents.add({ root: snapshot.root, name: snapshot.name });
      this.#setProject({ phase: "open", snapshot });
    } catch (error) {
      if (token !== this.#openToken) return;
      this.#setProject({ phase: "failed", root, name, message: describe(error) });
    }
  }

  async openRecent(root: string): Promise<void> {
    // The window may only reopen paths this process already knows about.
    if (!this.#recents.has(root)) return;
    await this.openProject(root);
  }

  async closeProject(): Promise<void> {
    this.#openToken++;
    this.#setProject({ phase: "idle" });
    await this.#host.request("project.close", {}).catch(() => undefined);
  }

  async moveFrames(moves: FrameMove[]): Promise<ActionResult> {
    if (this.#project.phase !== "open") return { ok: false, message: "No project is open." };
    const root = this.#project.snapshot.root;
    try {
      const snapshot = await this.#host.request("canvas.moveFrames", { moves });
      if (this.#project.phase === "open" && this.#project.snapshot.root === root) {
        this.#setProject({ phase: "open", snapshot });
      }
      return { ok: true };
    } catch (error) {
      return { ok: false, message: describe(error) };
    }
  }

  dispose(): void {
    this.#host.dispose();
  }

  #handleHostEvent(event: HostEvent): void {
    if (this.#project.phase === "open" && this.#project.snapshot.root === event.snapshot.root) {
      this.#setProject({ phase: "open", snapshot: event.snapshot });
    }
  }

  #handleHostExit(): void {
    if (this.#project.phase !== "open" && this.#project.phase !== "opening") return;
    const root = this.#project.phase === "open" ? this.#project.snapshot.root : this.#project.root;
    const name = this.#project.phase === "open" ? this.#project.snapshot.name : this.#project.name;
    this.#openToken++;
    this.#setProject({
      phase: "failed",
      root,
      name,
      message: "The project's dev server stopped unexpectedly. Open the project again to restart it.",
    });
  }

  #setProject(project: ProjectState): void {
    this.#project = project;
    this.#onState(this.state);
  }
}

function describe(error: unknown): string {
  if (error instanceof HostCommandError) return error.message;
  return error instanceof Error ? error.message : String(error);
}
