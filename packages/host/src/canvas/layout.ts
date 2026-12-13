import type { FramePlacement } from "@matter/protocol";
import type { DiscoveredFrame } from "../frames/discover.ts";

/** Space between frames in the same row. */
export const FRAME_GAP = 120;
/** Space between rows. Leaves room for the label above each frame. */
export const ROW_GAP = 200;

export interface PlacedFrame extends DiscoveredFrame {
  x: number;
  y: number;
}

/**
 * Give every frame a position.
 *
 * Frames with a saved placement keep it. The rest are laid out automatically,
 * one row per frames file, below everything that is already placed. The result
 * depends only on the inputs, so a project nobody has arranged yet looks the
 * same on every machine without writing anything to disk.
 */
export function placeFrames(
  frames: readonly DiscoveredFrame[],
  placements: Readonly<Record<string, FramePlacement>>,
): PlacedFrame[] {
  const placed = new Map<string, PlacedFrame>();
  let left = Infinity;
  let bottom = -Infinity;

  for (const frame of frames) {
    const placement = placements[frame.id];
    if (!placement) continue;
    placed.set(frame.id, { ...frame, x: placement.x, y: placement.y });
    left = Math.min(left, placement.x);
    bottom = Math.max(bottom, placement.y + frame.height);
  }

  const originX = Number.isFinite(left) ? left : 0;
  let rowY = Number.isFinite(bottom) ? bottom + ROW_GAP : 0;

  let rowFile: string | undefined;
  let rowHeight = 0;
  let cursorX = originX;

  for (const frame of frames) {
    if (placed.has(frame.id)) continue;
    if (rowFile !== undefined && frame.file !== rowFile) {
      rowY += rowHeight + ROW_GAP;
      rowHeight = 0;
      cursorX = originX;
    }
    rowFile = frame.file;
    placed.set(frame.id, { ...frame, x: cursorX, y: rowY });
    cursorX += frame.width + FRAME_GAP;
    rowHeight = Math.max(rowHeight, frame.height);
  }

  // Return in discovery order so lists stay stable as frames move.
  return frames.map((frame) => placed.get(frame.id) as PlacedFrame);
}
