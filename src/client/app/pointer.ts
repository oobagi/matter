/**
 * Where the pointer last was over the canvas, from the canvas's top left
 * corner, or null while it is somewhere else. It is kept outside the store,
 * since it changes with every move and almost nothing draws from it. A tool
 * that puts something down reads it once, as it is picked, to show its
 * footprint before the pointer has moved again.
 */
import type { Point } from "../../shared/geometry.ts";

let at: Point | null = null;

export function pointerAt(): Point | null {
  return at;
}

export function rememberPointer(point: Point | null): void {
  at = point;
}
