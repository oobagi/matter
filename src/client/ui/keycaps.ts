/**
 * Where the key caps go. A cap is drawn on its control while the key's
 * modifier is held, by `KeyHints`. This is the arithmetic of it, with no
 * page in it: where one cap sits by its control, and how caps on one line
 * that would touch are moved apart.
 */

/** A box in the window, as `getBoundingClientRect` gives it. */
export interface CapBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** `after` is past the mark that folds a heading. The others are in `KeysAt`. */
export type CapPlace = "under" | "over" | "before" | "end" | "after";

/** A cap is this tall, and laps this far over the lower edge of the control it is under. */
export const CAP_HEIGHT = 16;
const LAP = 5;
/** Over a control it laps one more, which is as far as it goes without touching the icon: it is then clear of a cap on the heading over the row. */
const LAP_OVER = 6;
/** How far a cap beside or inside something keeps from its edge. */
const BESIDE = 6;
/** How far caps on one line keep from each other, and from the edge of the window. */
const BETWEEN = 2;
const EDGE = 4;

/**
 * The middle of a cap `width` wide for a control at `box`. Under a control
 * it laps the edge by 5, and over one by 6, in the middle of the control:
 * `track` is given for a tab or a segment, whose edge is the track's. Before
 * and after it is 6 clear. At the end it is 6 inside the right edge.
 */
export function capPoint(place: CapPlace, box: CapBox, width: number, track: CapBox = box): { x: number; y: number } {
  const middle = (box.top + box.bottom) / 2;
  switch (place) {
    case "under":
      return { x: (box.left + box.right) / 2, y: track.bottom - LAP + CAP_HEIGHT / 2 };
    case "over":
      return { x: (box.left + box.right) / 2, y: track.top + LAP_OVER - CAP_HEIGHT / 2 };
    case "before":
      return { x: box.left - BESIDE - width / 2, y: middle };
    case "after":
      return { x: box.right + BESIDE + width / 2, y: middle };
    case "end":
      return { x: box.right - BESIDE - width / 2, y: middle };
  }
}

/**
 * Where each cap goes across the window, given the middle it wants, its
 * width and the line it is on. Caps on one line that would touch are spread
 * apart, 2 between them, evenly about the middles they wanted. None is
 * nearer than 4 to the window's edge. Hands back the middles, in the order
 * the caps were given.
 */
export function spreadCaps(caps: readonly { x: number; y: number; width: number }[], windowWidth: number): number[] {
  interface Placed {
    index: number;
    want: number;
    width: number;
    y: number;
    x: number;
  }
  const placed: Placed[] = caps.map((cap, index) => ({ index, want: cap.x, width: cap.width, y: cap.y, x: cap.x }));
  const lines: Placed[][] = [];
  for (const cap of placed.toSorted((a, b) => a.y - b.y)) {
    const line = lines.at(-1);
    if (line?.[0] && Math.abs(line[0].y - cap.y) < CAP_HEIGHT / 2) line.push(cap);
    else lines.push([cap]);
  }
  for (const line of lines) {
    const blocks: { caps: Placed[]; width: number; x: number }[] = [];
    for (const cap of line.toSorted((a, b) => a.want - b.want)) {
      let block = { caps: [cap], width: cap.width, x: cap.want };
      // A block that would touch the one before it joins it, and the two sit about the mean of where their caps wanted to be.
      for (let last = blocks.at(-1); last && last.x + last.width / 2 + BETWEEN > block.x - block.width / 2; last = blocks.at(-1)) {
        blocks.pop();
        const joined = [...last.caps, ...block.caps];
        const width = last.width + BETWEEN + block.width;
        let at = 0;
        let off = 0;
        for (const one of joined) {
          off += one.want - (at + one.width / 2);
          at += one.width + BETWEEN;
        }
        block = { caps: joined, width, x: off / joined.length + width / 2 };
      }
      block.x = Math.max(EDGE + block.width / 2, Math.min(block.x, windowWidth - EDGE - block.width / 2));
      blocks.push(block);
    }
    for (const block of blocks) {
      let at = block.x - block.width / 2;
      for (const cap of block.caps) {
        cap.x = at + cap.width / 2;
        at += cap.width + BETWEEN;
      }
    }
  }
  // Its left edge is on a whole pixel, so the ring around it is sharp.
  return placed.map((cap) => Math.round(Math.max(EDGE, Math.min(cap.x - cap.width / 2, windowWidth - EDGE - cap.width))) + cap.width / 2);
}
