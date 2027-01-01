import { describe, expect, it } from "vitest";
import type { Point, Rect, Size } from "../src/shared/geometry.ts";
import { NEW_ITEM_GAP, placeNew } from "../src/shared/placement.ts";

/** A wide gap, to make the cases easy to read. */
const NEW_FRAME_GAP = 120;
const placeNewFrame = (size: Size, middle: Point, taken: readonly Rect[]) => placeNew(size, middle, taken, NEW_FRAME_GAP);

const size = { w: 100, h: 100 };

describe("placeNew", () => {
  it("centers the frame on the wanted point when nothing is there", () => {
    expect(placeNewFrame(size, { x: 500, y: 500 }, [])).toEqual({ x: 450, y: 450 });
    expect(placeNewFrame(size, { x: 500.4, y: 499.6 }, [{ x: 2000, y: 2000, w: 300, h: 300 }])).toEqual({ x: 450, y: 450 });
  });

  it("goes beside the frame it would cover, at the free spot nearest the wanted point", () => {
    const frame = { x: 0, y: 0, w: 400, h: 300 };
    // Wanted over the frame's right half: the nearest free spot is to its right, lined up with its top.
    expect(placeNewFrame(size, { x: 390, y: 60 }, [frame])).toEqual({ x: 400 + NEW_FRAME_GAP, y: 0 });
    // Wanted over its bottom edge: below it, lined up with its left.
    expect(placeNewFrame(size, { x: 60, y: 290 }, [frame])).toEqual({ x: 0, y: 300 + NEW_FRAME_GAP });
  });

  it("skips a spot another frame is in", () => {
    const frames = [
      { x: 0, y: 0, w: 400, h: 300 },
      // Sits where "to the right of the first" would be.
      { x: 520, y: 0, w: 400, h: 300 },
    ];
    const placed = placeNewFrame(size, { x: 390, y: 60 }, frames);
    for (const frame of frames) {
      const apart =
        placed.x >= frame.x + frame.w + NEW_FRAME_GAP ||
        placed.x + size.w <= frame.x - NEW_FRAME_GAP ||
        placed.y >= frame.y + frame.h + NEW_FRAME_GAP ||
        placed.y + size.h <= frame.y - NEW_FRAME_GAP;
      expect(apart).toBe(true);
    }
  });

  it("counts a neighbor closer than the gap as covered, and one exactly a gap away as free", () => {
    const frame = { x: 0, y: 0, w: 100, h: 100 };
    expect(placeNewFrame(size, { x: 270, y: 50 }, [frame])).toEqual({ x: 220, y: 0 });
    // One unit closer is too close, so it is moved out to a full gap.
    expect(placeNewFrame(size, { x: 269, y: 50 }, [frame])).toEqual({ x: 220, y: 0 });
  });

  it("never lands on a frame, however crowded the middle is", () => {
    const frames = [0, 1, 2, 3].map((index) => ({ x: index * 1400, y: 0, w: 1280, h: 800 }));
    const big = { w: 1280, h: 800 };
    const placed = placeNewFrame(big, { x: 2000, y: 400 }, frames);
    expect(frames.some((frame) => placed.x < frame.x + frame.w && placed.x + big.w > frame.x && placed.y < frame.y + frame.h && placed.y + big.h > frame.y)).toBe(false);
  });

  it("leaves a small gap unless told otherwise", () => {
    const note = { x: 0, y: 0, w: 220, h: 220 };
    expect(placeNew({ w: 100, h: 100 }, { x: 200, y: 50 }, [note])).toEqual({ x: 220 + NEW_ITEM_GAP, y: 0 });
  });
});
