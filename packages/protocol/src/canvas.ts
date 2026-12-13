import { z } from "zod";

/**
 * The on-disk format of `matter/canvas.json`.
 *
 * This file holds only what the canvas adds on top of the code: where frames
 * sit. What a frame renders, and its default size, live in the frames files.
 */
export const CANVAS_FILE_VERSION = 1;

const coordinate = z.number().finite();

export const framePlacement = z.object({
  x: coordinate,
  y: coordinate,
});
export type FramePlacement = z.infer<typeof framePlacement>;

export const canvasFile = z.object({
  version: z.literal(CANVAS_FILE_VERSION),
  frames: z.record(z.string(), framePlacement),
});
export type CanvasFile = z.infer<typeof canvasFile>;

export function emptyCanvasFile(): CanvasFile {
  return { version: CANVAS_FILE_VERSION, frames: {} };
}
