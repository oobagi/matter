/** One project as the hub runs it: a server in a process of its own, started when it is asked for and stopped when it is not. */
import { fork, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import type { ProjectStatus } from "../shared/hub.ts";
import { CHILD_COMMAND, CLI } from "./command.ts";

/** What a project's server tells the hub. */
export type ChildMessage =
  | { type: "ready"; port: number; project: string; dir: string; components: boolean }
  | { type: "failed"; message: string }
  /** Its config was read again. */
  | { type: "config"; dir: string; components: boolean };

/** How long a project has to start. A first start bundles its packages, which takes a large one a while. */
const START_MS = 120_000;
/** How long it has to stop before it is made to. */
const STOP_MS = 3_000;
/** How much of what a server printed is kept, to say why it failed. */
const TAIL = 4_000;
/** What an open page is told when its project is stopped by hand, in milliseconds: not to ask again right away, which would start it. */
const ASK_AGAIN_MS = 60 * 60_000;

/** End a stream of events so that the page waits before it asks again. Only between two events, or half a one would be heard. */
export function endStream(response: ServerResponse, between = true): void {
  response.end(between ? `retry: ${ASK_AGAIN_MS}\n\n` : undefined);
}

export interface ProjectProcessOptions {
  id: string;
  root: string;
  /** Where what the server prints goes. */
  print: (text: string) => void;
  /** Something about it changed. */
  onChange: () => void;
  /** It said what its project is. */
  onInfo: (info: { dir: string; project?: string }) => void;
}

export class ProjectProcess {
  status: ProjectStatus = "asleep";
  error: string | undefined;
  components = false;
  port = 0;
  wokeAt = 0;
  /** When something was last asked of it. */
  usedAt = 0;
  agent = new http.Agent({ keepAlive: true });
  private readonly options: ProjectProcessOptions;
  private child: ChildProcess | undefined;
  private waking: Promise<void> | undefined;
  private stopping: Promise<void> | undefined;
  /** It was put to sleep while it was still starting. */
  private calledOff = false;
  /** The open streams of events, which are the windows that have it open, and whether each is between two events. */
  private readonly streams = new Map<ServerResponse, { between: boolean }>();
  private readonly running = new Set<ServerResponse>();

  constructor(options: ProjectProcessOptions) {
    this.options = options;
  }

  get pid(): number | undefined {
    return this.child?.pid;
  }

  get windows(): number {
    return this.streams.size;
  }

  /** Whether someone is looking at it or waiting for it. */
  get busy(): boolean {
    return this.status === "waking" || this.streams.size > 0 || this.running.size > 0;
  }

  /** Count a request until it is answered. */
  track(response: ServerResponse): void {
    this.usedAt = Date.now();
    this.running.add(response);
    response.once("close", () => {
      this.running.delete(response);
      this.usedAt = Date.now();
      this.options.onChange();
    });
    this.options.onChange();
  }

  /** Count a request as a window, once it is answered with a stream of events. */
  trackWindow(response: ServerResponse, answer: IncomingMessage): void {
    const stream = { between: true };
    this.streams.set(response, stream);
    answer.on("data", (chunk: Buffer) => {
      stream.between = chunk.subarray(-2).toString("latin1") === "\n\n";
    });
    response.once("close", () => {
      this.streams.delete(response);
      this.usedAt = Date.now();
      this.options.onChange();
    });
    this.options.onChange();
  }

  /** Start it, if it is not up, and wait until it can answer. Everyone who asks meanwhile waits for the same start. */
  wake(): Promise<void> {
    if (this.status === "awake") return Promise.resolve();
    this.waking ??= this.start().finally(() => {
      this.waking = undefined;
    });
    return this.waking;
  }

  private async start(): Promise<void> {
    this.calledOff = false;
    this.set("waking");
    // The one before it may still be on its way out, and they share a cache.
    await this.stopping;
    try {
      if (!this.calledOff) await this.launch();
      if (this.calledOff) throw new Error("It was put to sleep while it was starting.");
    } catch (error) {
      if (this.calledOff) this.set("asleep");
      else this.set("failed", error instanceof Error ? error.message : String(error));
      throw error;
    }
  }

  private launch(): Promise<void> {
    const { id, root, print } = this.options;
    if (!existsSync(root)) return Promise.reject(new Error(`There is no folder at ${root}.`));
    return new Promise((resolve, reject) => {
      // Its own input and output, never the hub's: those can be the socket the hub listens on.
      const child = fork(CLI, [CHILD_COMMAND, root, `/${id}/`], { cwd: root, execArgv: [], stdio: ["ignore", "pipe", "pipe", "ipc"] });
      this.child = child;
      let tail = "";
      const heard = (chunk: Buffer) => {
        const text = chunk.toString("utf8");
        tail = (tail + text).slice(-TAIL);
        print(text);
      };
      child.stdout?.on("data", heard);
      child.stderr?.on("data", heard);

      const fail = (message: string) => {
        clearTimeout(timer);
        reject(new Error(message));
        child.kill("SIGKILL");
      };
      const timer = setTimeout(() => fail(`It did not start within ${START_MS / 1000} seconds.`), START_MS);

      child.on("message", (message: ChildMessage) => {
        if (message.type === "failed") return fail(message.message);
        this.components = message.components;
        this.options.onInfo(message.type === "ready" ? { dir: message.dir, project: message.project } : { dir: message.dir });
        if (message.type === "config") return this.options.onChange();
        clearTimeout(timer);
        // Stopped in the moment it was ready.
        if (this.calledOff) return;
        this.port = message.port;
        this.wokeAt = Date.now();
        this.usedAt = Date.now();
        this.set("awake");
        resolve();
      });
      child.on("error", (error) => fail(error.message));
      child.on("exit", (code, signal) => {
        if (this.child !== child) return;
        this.child = undefined;
        const how = `${signal ?? `code ${code ?? "unknown"}`}`;
        // While it was starting, this is why it did not. Once it has failed for a reason of its own, this changes nothing.
        fail([`Its server stopped before it was ready (${how}).`, tail.trim()].filter(Boolean).join("\n\n"));
        if (this.status === "awake") {
          this.letGo();
          this.set("failed", [`Its server stopped by itself (${how}).`, tail.trim()].filter(Boolean).join("\n\n"));
        }
      });
    });
  }

  /** Stop it, and wait until it is gone. The next request starts it again. */
  sleep(): Promise<void> {
    const child = this.child;
    if (this.status === "waking") this.calledOff = true;
    if (this.stopping) return this.stopping;
    if (!child) {
      if (this.status === "failed") this.set("asleep");
      return Promise.resolve();
    }
    this.stopping = new Promise<void>((resolve) => {
      const force = setTimeout(() => child.kill("SIGKILL"), STOP_MS);
      child.once("exit", () => {
        clearTimeout(force);
        resolve();
      });
      child.kill("SIGTERM");
    }).finally(() => {
      this.stopping = undefined;
    });
    for (const [response, stream] of this.streams) endStream(response, stream.between);
    this.letGo();
    if (this.status === "awake") this.set("asleep");
    return this.stopping;
  }

  /** Forget the connections to a server that is gone or going. */
  private letGo(): void {
    this.agent.destroy();
    this.agent = new http.Agent({ keepAlive: true });
    this.port = 0;
  }

  private set(status: ProjectStatus, error?: string): void {
    this.status = status;
    this.error = error;
    this.options.onChange();
  }
}
