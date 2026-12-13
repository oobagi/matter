import { utilityProcess, type UtilityProcess } from "electron";
import {
  hostEvent,
  hostResponse,
  type CommandName,
  type CommandParams,
  type CommandResult,
  type ErrorCode,
  type HostEvent,
} from "@matter/protocol";

export class HostCommandError extends Error {
  readonly code: ErrorCode | "host_stopped";

  constructor(code: ErrorCode | "host_stopped", message: string) {
    super(message);
    this.name = "HostCommandError";
    this.code = code;
  }
}

interface Pending {
  resolve(value: unknown): void;
  reject(error: Error): void;
}

export interface HostClientOptions {
  /** Path to the built host entry script. */
  modulePath: string;
  onEvent(event: HostEvent): void;
  /** The host process ended without being asked to. */
  onUnexpectedExit(): void;
}

/** Runs the host in its own process and speaks the host protocol to it. */
export class HostClient {
  readonly #options: HostClientOptions;
  readonly #pending = new Map<number, Pending>();
  #child: UtilityProcess | undefined;
  #ready: Promise<UtilityProcess> | undefined;
  #nextId = 0;
  #disposed = false;

  constructor(options: HostClientOptions) {
    this.#options = options;
  }

  async request<N extends CommandName>(method: N, params: CommandParams<N>): Promise<CommandResult<N>> {
    const child = await this.#start();
    const id = this.#nextId++;
    return new Promise<CommandResult<N>>((resolve, reject) => {
      this.#pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
      // This is Electron's process messaging, not window.postMessage. There is no origin to target.
      // oxlint-disable-next-line unicorn/require-post-message-target-origin
      child.postMessage({ id, method, params });
    });
  }

  dispose(): void {
    this.#disposed = true;
    this.#child?.kill();
    this.#child = undefined;
    this.#ready = undefined;
  }

  #start(): Promise<UtilityProcess> {
    if (this.#disposed) return Promise.reject(new HostCommandError("host_stopped", "The app is shutting down."));
    this.#ready ??= new Promise<UtilityProcess>((resolve) => {
      const child = utilityProcess.fork(this.#options.modulePath, [], {
        serviceName: "Matter Host",
        stdio: "inherit",
      });
      this.#child = child;
      child.once("spawn", () => resolve(child));
      child.on("message", (message) => this.#receive(message));
      child.once("exit", () => this.#handleExit(child));
    });
    return this.#ready;
  }

  #receive(message: unknown): void {
    const response = hostResponse.safeParse(message);
    if (response.success) {
      const pending = this.#pending.get(response.data.id);
      if (!pending) return;
      this.#pending.delete(response.data.id);
      if (response.data.ok) pending.resolve(response.data.result);
      else pending.reject(new HostCommandError(response.data.error.code, response.data.error.message));
      return;
    }
    const event = hostEvent.safeParse(message);
    if (event.success) this.#options.onEvent(event.data);
  }

  #handleExit(child: UtilityProcess): void {
    if (this.#child !== child) return;
    this.#child = undefined;
    this.#ready = undefined;
    for (const pending of this.#pending.values()) {
      pending.reject(new HostCommandError("host_stopped", "The project host stopped unexpectedly."));
    }
    this.#pending.clear();
    if (!this.#disposed) this.#options.onUnexpectedExit();
  }
}
