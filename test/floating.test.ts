import { describe, expect, it } from "vitest";
import { placeFloating, pointBox } from "../src/client/ui/floating.ts";

const viewport = { width: 1000, height: 600 };
const menu = { width: 200, height: 150 };

describe("placeFloating", () => {
  it("opens below the anchor, lined up with its start", () => {
    const anchor = { left: 100, top: 100, width: 80, height: 24 };
    expect(placeFloating(anchor, menu, viewport)).toEqual({ left: 100, top: 128, side: "bottom" });
  });

  it("lines up with the anchor's middle or end when asked", () => {
    const anchor = { left: 400, top: 100, width: 80, height: 24 };
    expect(placeFloating(anchor, menu, viewport, { align: "center" }).left).toBe(340);
    expect(placeFloating(anchor, menu, viewport, { align: "end" }).left).toBe(280);
  });

  it("flips above when there is no room below", () => {
    const anchor = { left: 100, top: 560, width: 80, height: 24 };
    expect(placeFloating(anchor, menu, viewport)).toEqual({ left: 100, top: 406, side: "top" });
  });

  it("stays on the wanted side when the other side is even smaller", () => {
    const anchor = { left: 100, top: 100, width: 80, height: 24 };
    const tall = { width: 200, height: 520 };
    const placed = placeFloating(anchor, tall, viewport);
    expect(placed.side).toBe("bottom");
    // Pushed up to fit, keeping the margin at the bottom.
    expect(placed.top).toBe(600 - 8 - 520);
  });

  it("never leaves the window sideways", () => {
    expect(placeFloating({ left: 950, top: 100, width: 40, height: 24 }, menu, viewport).left).toBe(1000 - 8 - 200);
    expect(placeFloating({ left: -30, top: 100, width: 40, height: 24 }, menu, viewport, { align: "end" }).left).toBe(8);
  });

  it("keeps the top left corner in view when the box is larger than the window", () => {
    const huge = { width: 1200, height: 800 };
    expect(placeFloating({ left: 500, top: 300, width: 10, height: 10 }, huge, viewport)).toMatchObject({ left: 8, top: 8 });
  });

  it("opens to the side, and flips to the other side at the edge", () => {
    const anchor = { left: 900, top: 100, width: 80, height: 24 };
    expect(placeFloating(anchor, menu, viewport, { side: "right" })).toEqual({ left: 696, top: 100, side: "left" });
  });

  it("opens at a point, for a menu under the pointer", () => {
    expect(placeFloating(pointBox(300, 200), menu, viewport, { gap: 0 })).toEqual({ left: 300, top: 200, side: "bottom" });
    expect(placeFloating(pointBox(990, 590), menu, viewport, { gap: 0 })).toEqual({ left: 792, top: 440, side: "top" });
  });
});
