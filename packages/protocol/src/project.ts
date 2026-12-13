import { z } from "zod";

/** Frame sizes are clamped to this range so a typo cannot create a 0 px or 1 km frame. */
export const MIN_FRAME_SIZE = 16;
export const MAX_FRAME_SIZE = 10_000;

const dimension = z.number().int().min(MIN_FRAME_SIZE).max(MAX_FRAME_SIZE);

export const viewport = z.object({
  width: dimension,
  height: dimension,
});
export type Viewport = z.infer<typeof viewport>;

/** A frame as the editor sees it: what to render, and where it sits on the canvas. */
export const frame = z.object({
  /** Stable within a project: `<frames file without extension>#<export name>`. */
  id: z.string().min(1),
  /** Frames file, relative to the project root, with forward slashes. */
  file: z.string().min(1),
  exportName: z.string().min(1),
  /** Label shown above the frame. */
  name: z.string().min(1),
  /** Title of the frames file, used to group frames in lists. */
  group: z.string().min(1),
  /** URL path on the frame server that renders this frame. */
  path: z.string().min(1),
  x: z.number().finite(),
  y: z.number().finite(),
  width: dimension,
  height: dimension,
});
export type Frame = z.infer<typeof frame>;

/** Something wrong in the project that the person can fix, such as a syntax error. */
export const problem = z.object({
  file: z.string(),
  message: z.string(),
});
export type Problem = z.infer<typeof problem>;

/** Everything the editor needs to draw a project. Sent whole on every change. */
export const projectSnapshot = z.object({
  root: z.string().min(1),
  name: z.string().min(1),
  /** Origin of the frame server, for example `http://127.0.0.1:51234`. */
  frameServerOrigin: z.url(),
  frames: z.array(frame),
  problems: z.array(problem),
});
export type ProjectSnapshot = z.infer<typeof projectSnapshot>;
