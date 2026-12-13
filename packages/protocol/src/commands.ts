import { z } from "zod";
import { projectSnapshot } from "./project.ts";

/**
 * The command layer.
 *
 * Every action a person or an agent can take is one named command with a
 * schema for its input and output. The desktop UI calls these today. The MCP
 * and CLI will be generated from this same table, so they can never drift
 * from what the UI can do.
 */
interface CommandDefinition<P extends z.ZodType, R extends z.ZodType> {
  readonly description: string;
  readonly params: P;
  readonly result: R;
}

function command<P extends z.ZodType, R extends z.ZodType>(
  definition: CommandDefinition<P, R>,
): CommandDefinition<P, R> {
  return definition;
}

export const frameMove = z.object({
  frameId: z.string().min(1),
  x: z.number().finite(),
  y: z.number().finite(),
});
export type FrameMove = z.infer<typeof frameMove>;

export const commands = {
  "project.open": command({
    description: "Open a project folder and start rendering its frames.",
    params: z.object({ root: z.string().min(1) }),
    result: projectSnapshot,
  }),
  "project.close": command({
    description: "Close the open project and stop its frame server.",
    params: z.object({}),
    result: z.null(),
  }),
  "canvas.moveFrames": command({
    description: "Move one or more frames to new positions on the canvas.",
    params: z.object({ moves: z.array(frameMove).min(1).max(1_000) }),
    result: projectSnapshot,
  }),
} as const;

export type CommandName = keyof typeof commands;
export type CommandParams<N extends CommandName> = z.infer<(typeof commands)[N]["params"]>;
export type CommandResult<N extends CommandName> = z.infer<(typeof commands)[N]["result"]>;

export function isCommandName(value: unknown): value is CommandName {
  return typeof value === "string" && Object.hasOwn(commands, value);
}
