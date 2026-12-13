import { z } from "zod";
import { projectSnapshot } from "./project.ts";

/**
 * Wire format between the editor and a host.
 *
 * It is plain JSON on purpose. Today it crosses a process boundary inside the
 * desktop app. Later the same messages cross a WebSocket to a remote host.
 */
export const hostRequest = z.object({
  id: z.number().int().nonnegative(),
  method: z.string().min(1),
  params: z.unknown(),
});
export type HostRequest = z.infer<typeof hostRequest>;

export const errorCodes = [
  /** The request was malformed or failed validation. */
  "invalid_request",
  /** The command name is not known to this host. */
  "unknown_command",
  /** The command needs an open project and there is none. */
  "no_project",
  /** The folder is not a project Matter can open. The message says why. */
  "unsupported_project",
  /** Anything else. */
  "internal",
] as const;
export type ErrorCode = (typeof errorCodes)[number];

export const hostError = z.object({
  code: z.enum(errorCodes),
  message: z.string(),
});
export type HostError = z.infer<typeof hostError>;

export const hostResponse = z.discriminatedUnion("ok", [
  z.object({ id: z.number(), ok: z.literal(true), result: z.unknown() }),
  z.object({ id: z.number(), ok: z.literal(false), error: hostError }),
]);
export type HostResponse = z.infer<typeof hostResponse>;

export const hostEvent = z.discriminatedUnion("event", [
  /** The open project changed on disk. Carries the full new snapshot. */
  z.object({ event: z.literal("project.changed"), snapshot: projectSnapshot }),
]);
export type HostEvent = z.infer<typeof hostEvent>;

/** An error a command can throw to return a specific code to the caller. */
export class CommandError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = "CommandError";
    this.code = code;
  }
}
