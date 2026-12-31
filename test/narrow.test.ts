import { describe, expect, it } from "vitest";
import { fitCamera } from "../src/shared/geometry.ts";
import { previewCamera } from "../src/client/app/preview.ts";
import { isNarrowWidth, isSmallScreen, NARROW_DOCK, NARROW_PADDING, NARROW_PREVIEW_DOCK, NARROW_TOP, narrowFreeArea, panelsAfter } from "../src/shared/narrow.ts";

describe("a narrow window", () => {
  it("is one narrower than 600, once it has been measured", () => {
    expect(isNarrowWidth(390)).toBe(true);
    expect(isNarrowWidth(599)).toBe(true);
    expect(isNarrowWidth(600)).toBe(false);
    expect(isNarrowWidth(844)).toBe(false);
    expect(isNarrowWidth(0)).toBe(false);
  });

  it("knows a phone held either way from a larger screen", () => {
    expect(isSmallScreen({ w: 390, h: 844 })).toBe(true);
    expect(isSmallScreen({ w: 844, h: 390 })).toBe(true);
    expect(isSmallScreen({ w: 820, h: 1180 })).toBe(false);
    expect(isSmallScreen({ w: 1440, h: 900 })).toBe(false);
  });

  it("leaves the board all of its width, between the line with the name and the bars", () => {
    expect(narrowFreeArea({ w: 390, h: 844 })).toEqual({ x: 0, y: NARROW_TOP, w: 390, h: 844 - NARROW_TOP - NARROW_DOCK });
    // Never so little that nothing could be fit in it.
    expect(narrowFreeArea({ w: 390, h: 300 }).h).toBe(200);
  });

  it("fits a board inside what is free", () => {
    const area = narrowFreeArea({ w: 390, h: 844 });
    const bounds = { x: -400, y: 100, w: 2400, h: 1800 };
    const camera = fitCamera(bounds, area, NARROW_PADDING);
    const left = bounds.x * camera.z + camera.x;
    const right = (bounds.x + bounds.w) * camera.z + camera.x;
    const top = bounds.y * camera.z + camera.y + area.y;
    const bottom = (bounds.y + bounds.h) * camera.z + camera.y + area.y;
    expect(left).toBeGreaterThanOrEqual(NARROW_PADDING - 1);
    expect(right).toBeLessThanOrEqual(390 - NARROW_PADDING + 1);
    expect(top).toBeGreaterThanOrEqual(NARROW_TOP);
    expect(bottom).toBeLessThanOrEqual(844 - NARROW_DOCK);
  });

  it("shows a whole screen in Preview above both bars", () => {
    const screen = { x: 100, y: 200, w: 390, h: 844 };
    const camera = previewCamera(screen, { w: 390, h: 844 }, true);
    expect((screen.y + screen.h) * camera.z + camera.y).toBeLessThanOrEqual(844 - NARROW_PREVIEW_DOCK + 1);
    expect(screen.y * camera.z + camera.y).toBeGreaterThanOrEqual(15);
    // A window that is not a phone's keeps the room it always kept, however narrow it is.
    expect(previewCamera(screen, { w: 390, h: 844 })).toEqual(previewCamera(screen, { w: 390, h: 844 }, false));
    expect(previewCamera(screen, { w: 390, h: 844 }).z).toBeCloseTo((844 - 16 - 76) / 844, 5);
    const wide = previewCamera(screen, { w: 1280, h: 800 });
    expect((screen.y + screen.h) * wide.z + wide.y).toBeLessThanOrEqual(800 - 76 + 1);
    expect(wide.z).toBeCloseTo((800 - 16 - 76) / 844, 5);
  });

  it("opens one panel at a time", () => {
    expect(panelsAfter({ left: false, right: true }, "left", true, true)).toEqual({ left: true, right: false });
    expect(panelsAfter({ left: true, right: false }, "right", true, true)).toEqual({ left: false, right: true });
    // Putting one away leaves the other as it is.
    expect(panelsAfter({ left: true, right: false }, "left", false, true)).toEqual({ left: false, right: false });
  });
});

describe("a window that is not narrow", () => {
  it("opens and puts away each panel by itself", () => {
    expect(panelsAfter({ left: false, right: true }, "left", true, false)).toEqual({ left: true, right: true });
    expect(panelsAfter({ left: true, right: true }, "right", false, false)).toEqual({ left: true, right: false });
  });
});
