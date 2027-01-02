import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fitCamera } from "../src/shared/geometry.ts";
import { pageFit } from "../src/client/app/preview.ts";
import { isNarrowWidth, isSmallScreen, NARROW, NARROW_DOCK, NARROW_PADDING, NARROW_PANEL_SHARE, NARROW_PANEL_TOP, NARROW_TOP, narrowFreeArea } from "../src/shared/narrow.ts";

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

  it("leaves the board all of its width, between the line with the name and the tools", () => {
    expect(narrowFreeArea({ w: 390, h: 844 })).toEqual({ x: 0, y: NARROW_TOP, w: 390, h: 844 - NARROW_TOP - NARROW_DOCK });
    // With the panel open, what is under it is left.
    expect(narrowFreeArea({ w: 390, h: 844 }, true)).toEqual({ x: 0, y: 490, w: 390, h: 844 - 490 - NARROW_DOCK });
    // Never so little that nothing could be fit in it.
    expect(narrowFreeArea({ w: 390, h: 200 }).h).toBe(120);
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

  it("gives a phone's screen the whole of a phone in Preview", () => {
    const screen = { x: 100, y: 200, w: 390, h: 844 };
    expect(pageFit(screen, { w: 390, h: 844 })).toEqual({ camera: { x: -100, y: -200, z: 1 }, w: 390, h: 844 });
    // With the browser's own bars taking some of the phone, it is as tall as what is left, and still fills it.
    expect(pageFit(screen, { w: 390, h: 664 })).toEqual({ camera: { x: -100, y: -200, z: 1 }, w: 390, h: 664 });
  });

  it("has the same numbers in the stylesheet", () => {
    const css = readFileSync(new URL("../src/client/styles/index.css", import.meta.url), "utf8");
    const narrow = css.slice(css.indexOf(`@media (width < ${NARROW}px) and (pointer: coarse)`));
    expect(narrow).toContain(`top: ${NARROW_PANEL_TOP}px;`);
    expect(narrow).toContain(`height: ${NARROW_PANEL_SHARE * 100}%;`);
  });
});
