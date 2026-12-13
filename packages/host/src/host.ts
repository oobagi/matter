import {
  CommandError,
  commands,
  hostRequest,
  isCommandName,
  type CommandName,
  type CommandParams,
  type CommandResult,
  type HostEvent,
  type HostResponse,
} from "@matter/protocol";
import { Project } from "./project.ts";

export interface HostOptions {
  /** Called when something changes that the editor did not ask for, such as a file edit. */
  emit(event: HostEvent): void;
}

export interface Host {
  /**
   * Handle one message from an editor. Always resolves, never throws.
   * Returns nothing when the message is too malformed to answer.
   */
  handle(message: unknown): Promise<HostResponse | undefined>;
  dispose(): Promise<void>;
}

type Handlers = { [N in CommandName]: (params: CommandParams<N>) => Promise<CommandResult<N>> };

/**
 * A host owns a project's files and its frame server, and runs commands
 * against them. It knows nothing about Electron or any other transport, so the
 * same code can sit behind the desktop app, a CLI, or a cloud workspace.
 */
export function createHost({ emit }: HostOptions): Host {
  let project: Project | undefined;

  const requireProject = (): Project => {
    if (!project) throw new CommandError("no_project", "No project is open.");
    return project;
  };

  const closeProject = async () => {
    const closing = project;
    project = undefined;
    await closing?.close();
  };

  const handlers: Handlers = {
    "project.open": async ({ root }) => {
      await closeProject();
      project = await Project.open(root, (snapshot) => emit({ event: "project.changed", snapshot }));
      return project.snapshot;
    },
    "project.close": async () => {
      await closeProject();
      return null;
    },
    "canvas.moveFrames": ({ moves }) => requireProject().moveFrames(moves),
  };

  const run = async <N extends CommandName>(name: N, rawParams: unknown): Promise<CommandResult<N>> => {
    const parsed = commands[name].params.safeParse(rawParams);
    if (!parsed.success) {
      throw new CommandError("invalid_request", `Invalid parameters for ${name}: ${parsed.error.message}`);
    }
    return handlers[name](parsed.data as CommandParams<N>);
  };

  return {
    async handle(message) {
      const request = hostRequest.safeParse(message);
      if (!request.success) return undefined;
      const { id, method, params } = request.data;

      try {
        if (!isCommandName(method)) {
          throw new CommandError("unknown_command", `Unknown command "${method}".`);
        }
        return { id, ok: true, result: await run(method, params) };
      } catch (error) {
        if (error instanceof CommandError) {
          return { id, ok: false, error: { code: error.code, message: error.message } };
        }
        const detail = error instanceof Error ? error.message : String(error);
        return { id, ok: false, error: { code: "internal", message: detail } };
      }
    },
    dispose: closeProject,
  };
}
