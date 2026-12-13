import { describe, expect, it } from "vitest";
import type { DiscoveredFrame } from "../frames/discover.ts";
import { FRAME_GAP, placeFrames, ROW_GAP } from "./layout.ts";

function frame(id: string, file: string, width = 400, height = 300): DiscoveredFrame {
  return { id, file, exportName: id, name: id, group: file, width, height };
}

describe("placeFrames", () => {
  it("lays unplaced frames out in one row per file", () => {
    const placed = placeFrames(
      [frame("a1", "a"), frame("a2", "a", 200, 500), frame("b1", "b")],
      {},
    );
    expect(placed.map(({ id, x, y }) => ({ id, x, y }))).toEqual([
      { id: "a1", x: 0, y: 0 },
      { id: "a2", x: 400 + FRAME_GAP, y: 0 },
      { id: "b1", x: 0, y: 500 + ROW_GAP },
    ]);
  });

  it("keeps saved placements and puts new frames below them", () => {
    const placed = placeFrames([frame("a1", "a"), frame("a2", "a")], { a1: { x: -50, y: 1000 } });
    expect(placed.map(({ id, x, y }) => ({ id, x, y }))).toEqual([
      { id: "a1", x: -50, y: 1000 },
      { id: "a2", x: -50, y: 1000 + 300 + ROW_GAP },
    ]);
  });

  it("ignores placements for frames that no longer exist", () => {
    const placed = placeFrames([frame("a1", "a")], { gone: { x: 9999, y: 9999 } });
    expect(placed).toHaveLength(1);
    expect(placed[0]).toMatchObject({ x: 0, y: 0 });
  });

  it("returns frames in the order they were given", () => {
    const placed = placeFrames([frame("a1", "a"), frame("a2", "a")], { a2: { x: 5, y: 5 } });
    expect(placed.map((item) => item.id)).toEqual(["a1", "a2"]);
  });
});
