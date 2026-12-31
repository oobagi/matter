import { describe, expect, it } from "vitest";
import { gapFor, panToShow, placeBar, placePanel, placePanelNarrow, type BarPlace, type Gap } from "../src/client/app/selection-place.ts";
import type { Item } from "../src/shared/board.ts";
import type { Rect, Size } from "../src/shared/geometry.ts";
import { narrowFreeArea } from "../src/shared/narrow.ts";

/** A window of 1440 by 900 with the left panel open. */
const wide: Rect = { x: 324, y: 0, w: 1116, h: 828 };
const bar: Size = { w: 220, h: 40 };
const dotted: Gap = { over: 40, under: 40 };
const plain: Gap = { over: 12, under: 12 };

describe("how far the bar keeps from the thing", () => {
  const loose: Item = { id: "c", type: "component", x: 0, y: 0, component: "button" };

  it("is past the dots of what a connector can be drawn from", () => {
    expect(gapFor({ id: "n", type: "note", x: 0, y: 0, w: 100, h: 100, color: "yellow", text: "" })).toEqual({ over: 40, under: 40 });
    // A component has its name over it as well.
    expect(gapFor(loose).over).toBeGreaterThan(40);
    expect(gapFor(loose, true).over).toBe(28);
  });

  it("is close to what has no dots", () => {
    expect(gapFor({ ...loose, parent: "f" })).toEqual({ over: 28, under: 12 });
    expect(gapFor(undefined)).toEqual({ over: 12, under: 12 });
  });
});

describe("the bar of what is selected", () => {
  const thing: Rect = { x: 700, y: 400, w: 180, h: 180 };

  it("is over the middle of the thing, past its dots", () => {
    expect(placeBar({ thing, bar, gap: dotted, area: wide })).toEqual({ at: "over", x: 680, y: 320 });
  });

  it("goes under it when there is no room over it, and inside it when there is none there either", () => {
    expect(placeBar({ thing: { ...thing, y: 60 }, bar, gap: dotted, area: wide })).toEqual({ at: "under", x: 680, y: 280 });
    expect(placeBar({ thing: { ...thing, y: 20, h: 900 }, bar, gap: dotted, area: wide })).toEqual({ at: "inside", x: 680, y: 12 });
  });

  it("stays inside what is free", () => {
    expect(placeBar({ thing: { ...thing, x: 200 }, bar, gap: dotted, area: wide }).x).toBe(336);
    expect(placeBar({ thing: { ...thing, x: 1400 }, bar, gap: dotted, area: wide }).x).toBe(1440 - 12 - 220);
  });

  it("is outside the top right corner of a screen, or its left one with no room there", () => {
    const screen: Rect = { x: 700, y: 140, w: 300, h: 650 };
    const small: Size = { w: 80, h: 40 };
    expect(placeBar({ thing, screen, bar: small, gap: plain, area: wide })).toEqual({ at: "beside", side: "right", x: 1012, y: 140 });
    expect(placeBar({ thing, screen: { ...screen, x: 1000 }, bar: small, gap: plain, area: wide })).toEqual({ at: "beside", side: "left", x: 908, y: 140 });
    // Its corner is out of sight, so the bar is as high as it can be.
    expect(placeBar({ thing, screen: { ...screen, y: -200 }, bar: small, gap: plain, area: wide }).y).toBe(12);
  });

  it("is over the thing when its screen leaves no room on either side", () => {
    expect(placeBar({ thing, screen: { x: 400, y: 100, w: 1000, h: 700 }, bar, gap: plain, area: wide }).at).toBe("over");
  });
});

describe("the panel with the properties", () => {
  const thing: Rect = { x: 700, y: 400, w: 180, h: 180 };
  const place = (box: Rect, height = 200, clear = 36) => placePanel({ thing: box, at: placeBar({ thing: box, bar, gap: dotted, area: wide }), bar, clear, area: wide, height });

  it("is to the right of the thing, level with its top and clear of its dots", () => {
    expect(place(thing)).toMatchObject({ x: 916, y: 400 });
    expect(place(thing, 200, 12).x).toBe(892);
  });

  it("is on the left when there is no room on the right", () => {
    expect(place({ ...thing, x: 1100 })).toMatchObject({ x: 1100 - 36 - 264, y: 400 });
  });

  it("stays inside what is free, and says how tall it can be", () => {
    const low = place({ ...thing, y: 700 }, 300);
    expect(low.y).toBe(828 - 12 - 300);
    const tall = place(thing, 2000);
    expect(tall.y).toBe(12);
    expect(tall.height).toBe(828 - 24);
  });

  it("is never on the bar", () => {
    // The bar is wider than the thing, and the panel has moved up to its level.
    const slim: Rect = { x: 760, y: 700, w: 40, h: 40 };
    const at = placeBar({ thing: slim, bar, gap: dotted, area: wide });
    const panel = placePanel({ thing: slim, at, bar, clear: 36, area: wide, height: 500 });
    expect(panel.x).toBeGreaterThanOrEqual(at.x + bar.w + 8);
    // Something as wide as the window has no side to be on.
    const whole: Rect = { x: 340, y: 200, w: 1090, h: 300 };
    const over = placeBar({ thing: whole, bar, gap: dotted, area: wide });
    expect(placePanel({ thing: whole, at: over, bar, clear: 36, area: wide, height: 300 })).toMatchObject({ x: 1440 - 12 - 264, y: over.y + 48 });
  });

  it("is under the bar beside a screen, against the screen on either side of it", () => {
    const right: BarPlace = { at: "beside", side: "right", x: 1012, y: 140 };
    expect(placePanel({ thing, at: right, bar, clear: 12, area: wide, height: 300 })).toEqual({ x: 1012, y: 188, height: 828 - 12 - 188 });
    const left: BarPlace = { at: "beside", side: "left", x: 768, y: 140 };
    expect(placePanel({ thing, at: left, bar, clear: 12, area: wide, height: 300 }).x).toBe(988 - 264);
    // Low in the window there is more room over the bar.
    const low: BarPlace = { at: "beside", side: "right", x: 1012, y: 700 };
    expect(placePanel({ thing, at: low, bar, clear: 12, area: wide, height: 300 }).y).toBe(700 - 8 - 300);
  });
});

describe("on a phone", () => {
  const area = narrowFreeArea({ w: 390, h: 844 });
  const touch: Size = { w: 300, h: 48 };
  const roof = area.y + 12;
  const floor = area.y + area.h - 12;
  /** Where all of it is once the view has moved. */
  const shown = (thing: Rect, height: number, gap = dotted) => {
    const by = panToShow({ thing, bar: touch, gap, area, height });
    const moved = { ...thing, x: thing.x + by.x, y: thing.y + by.y };
    const at = placeBar({ thing: moved, bar: touch, gap, area });
    return { by, thing: moved, at, panel: placePanelNarrow({ at, bar: touch, area, height }) };
  };

  it("puts the panel on the far side of the bar from the thing", () => {
    const low = shown({ x: 100, y: 500, w: 106, h: 106 }, 180);
    expect(low.by).toEqual({ x: 0, y: 0 });
    expect(low.at.at).toBe("over");
    expect(low.panel).toMatchObject({ x: 12, y: low.at.y - 8 - 180 });
    const high = shown({ x: 100, y: 90, w: 106, h: 106 }, 180);
    expect(high.by).toEqual({ x: 0, y: 0 });
    expect(high.at.at).toBe("under");
    expect(high.panel.y).toBe(high.at.y + 48 + 8);
  });

  it("moves the view when the panel has no room, so the thing and the panel are both in sight", () => {
    for (const y of [-400, 60, 150, 250, 400, 700, 900]) {
      const { thing, at, panel } = shown({ x: 100, y, w: 106, h: 106 }, 260);
      expect(panel.height, `at ${y}`).toBeGreaterThanOrEqual(260);
      expect(panel.y, `at ${y}`).toBeGreaterThanOrEqual(roof);
      expect(panel.y + 260, `at ${y}`).toBeLessThanOrEqual(floor);
      expect(thing.y + thing.h, `at ${y}`).toBeGreaterThanOrEqual(roof + 96);
      expect(thing.y, `at ${y}`).toBeLessThanOrEqual(floor - 96);
      expect(at.at, `at ${y}`).not.toBe("inside");
    }
  });

  it("keeps a piece of a tall thing in sight, and lets a tall panel scroll", () => {
    const { thing, panel } = shown({ x: 20, y: 80, w: 350, h: 700 }, 900);
    expect(floor - thing.y).toBeGreaterThanOrEqual(96);
    expect(panel.y).toBe(roof);
    expect(panel.height).toBeLessThan(900);
    expect(panel.height).toBeGreaterThan(300);
  });

  it("brings what is off to the side back into the window", () => {
    expect(panToShow({ thing: { x: 380, y: 300, w: 100, h: 100 }, bar: touch, gap: plain, area, height: 0 })).toEqual({ x: -102, y: 0 });
    expect(panToShow({ thing: { x: 100, y: 300, w: 900, h: 100 }, bar: touch, gap: plain, area, height: 0 })).toEqual({ x: 0, y: 0 });
  });
});
