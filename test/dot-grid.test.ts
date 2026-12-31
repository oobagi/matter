import { describe, expect, it } from "vitest";
import { dotLevels, gridRange, MIN_DOT_GAP } from "../src/client/canvas/dot-grid.ts";
import { MAX_ZOOM, MIN_FIT_ZOOM } from "../src/shared/geometry.ts";

/** Zoom levels from the minimum to the maximum, in small even ratios. */
function zoomSweep(): number[] {
  const zooms: number[] = [];
  for (let zoom = MIN_FIT_ZOOM; zoom <= MAX_ZOOM; zoom *= 1.01) zooms.push(zoom);
  return zooms;
}

describe("dotLevels", () => {
  it("uses a 16 unit grid at 100%, with every other dot one level up", () => {
    const { fine, coarse } = dotLevels(1);
    expect(fine.spacing).toBe(16);
    expect(coarse.spacing).toBe(32);
    expect(coarse.opacity).toBe(1);
  });

  it("never lets dots get closer than the minimum gap", () => {
    for (const zoom of zoomSweep()) {
      const { fine, coarse } = dotLevels(zoom);
      expect(fine.spacing * zoom).toBeGreaterThanOrEqual(MIN_DOT_GAP - 1e-9);
      expect(coarse.spacing).toBe(fine.spacing * 2);
      expect(Number.isInteger(Math.log2(fine.spacing))).toBe(true);
    }
  });

  it("keeps the gap under twice the minimum until dots are one unit apart", () => {
    for (const zoom of zoomSweep()) {
      const { fine } = dotLevels(zoom);
      if (fine.spacing > 1) expect(fine.spacing * zoom).toBeLessThan(MIN_DOT_GAP * 2);
    }
  });

  it("fades new dots in from nothing, so zooming never pops", () => {
    // Just past the point where a finer level becomes possible.
    const threshold = MIN_DOT_GAP / 16;
    const before = dotLevels(threshold * 0.999);
    const after = dotLevels(threshold * 1.001);
    // Before: 32 unit dots are fully shown. After: they are the coarse level,
    // still fully shown, and the new 16 unit dots have barely started to appear.
    expect(before.fine.spacing).toBe(32);
    expect(before.fine.opacity).toBe(1);
    expect(after.coarse.spacing).toBe(32);
    expect(after.fine.spacing).toBe(16);
    expect(after.fine.opacity).toBeLessThan(0.01);
  });

  it("changes opacity gradually across the whole zoom range", () => {
    let previous: ReturnType<typeof dotLevels> | undefined;
    for (const zoom of zoomSweep()) {
      const current = dotLevels(zoom);
      if (previous && previous.fine.spacing === current.fine.spacing) {
        expect(Math.abs(current.fine.opacity - previous.fine.opacity)).toBeLessThan(0.05);
      }
      previous = current;
    }
  });

  it("is never finer than one world unit, however far in", () => {
    expect(dotLevels(MAX_ZOOM).fine.spacing).toBe(4);
    expect(dotLevels(16).fine.spacing).toBe(1);
    expect(dotLevels(64).fine.spacing).toBe(1);
  });

  it("always shows dots, from the furthest out to the furthest in", () => {
    for (const zoom of zoomSweep()) expect(dotLevels(zoom).coarse.opacity).toBe(1);
  });
});

describe("gridRange", () => {
  it("covers exactly the lines on screen", () => {
    expect(gridRange(0, 10, 100)).toEqual({ first: 0, last: 10 });
    expect(gridRange(5, 10, 100)).toEqual({ first: 0, last: 9 });
    expect(gridRange(-25, 10, 100)).toEqual({ first: 3, last: 12 });
    expect(gridRange(250, 10, 100)).toEqual({ first: -25, last: -15 });
  });

  it("includes lines within the margin outside the screen", () => {
    expect(gridRange(-1, 10, 100, 1)).toEqual({ first: 0, last: 10 });
    expect(gridRange(1, 10, 99, 1)).toEqual({ first: 0, last: 9 });
  });
});
