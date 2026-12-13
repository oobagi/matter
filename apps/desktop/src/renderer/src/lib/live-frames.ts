import { intersects, type Rect } from "./camera.ts";

/**
 * Every live frame is a real page with its own scripts, so only a limited
 * number run at once. The rest show a placeholder until they are needed.
 */
export const LIVE_FRAME_LIMIT = 16;

interface FrameBox extends Rect {
  id: string;
}

/**
 * Decide which frames should be running.
 *
 * Frames on screen come first, nearest the center of the view first. Slots
 * left over go to frames that were live most recently, so panning back to
 * something you just looked at does not reload it.
 *
 * Returns ids ordered from most to least important. Pass the result back in
 * as `previous` on the next call.
 */
export function selectLiveFrames(
  frames: readonly FrameBox[],
  visible: Rect,
  previous: readonly string[],
  limit: number = LIVE_FRAME_LIMIT,
): string[] {
  // Load a little past the edges so frames are ready just before they scroll in.
  const marginX = visible.width * 0.25;
  const marginY = visible.height * 0.25;
  const reach: Rect = {
    x: visible.x - marginX,
    y: visible.y - marginY,
    width: visible.width + marginX * 2,
    height: visible.height + marginY * 2,
  };
  const centerX = visible.x + visible.width / 2;
  const centerY = visible.y + visible.height / 2;

  const distance = (frame: FrameBox) =>
    Math.hypot(frame.x + frame.width / 2 - centerX, frame.y + frame.height / 2 - centerY);

  const live = frames
    .filter((frame) => intersects(frame, reach))
    .toSorted((a, b) => distance(a) - distance(b))
    .slice(0, limit)
    .map((frame) => frame.id);

  const existing = new Set(frames.map((frame) => frame.id));
  const chosen = new Set(live);
  for (const id of previous) {
    if (live.length >= limit) break;
    if (existing.has(id) && !chosen.has(id)) {
      live.push(id);
      chosen.add(id);
    }
  }
  return live;
}
