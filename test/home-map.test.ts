import { describe, expect, it } from "vitest";
import { boardMap } from "../src/home/map.ts";

const board = (items: unknown[]) => JSON.stringify({ version: 2, name: "Plans", items });

describe("the picture of a board", () => {
  it("has a box for each thing that has a place, in the order they are painted", () => {
    const map = boardMap(
      board([
        { id: "n", type: "note", x: 100, y: 100, w: 240, h: 240, color: "pink", text: "Hello" },
        { id: "f", type: "frame", x: 0, y: 0, w: 1440, h: 900, title: "Home", page: true },
        { id: "c", type: "component", parent: "f", component: "card" },
        { id: "a", type: "arrow", from: { item: "n", side: "right" }, to: { x: 900, y: 40 } },
        { id: "t", type: "text", x: 1500, y: 0, text: "Words" },
      ]),
    );
    expect(map.boxes.map((box) => box.kind)).toEqual(["frame", "note", "text"]);
    expect(map.boxes[1]).toMatchObject({ x: 100, y: 100, w: 240, h: 240, color: "pink" });
    expect(map.boxes[2]).toMatchObject({ w: 240, h: 32 });
  });

  it("shows all of it, in the shape of a tile, with the board in the middle", () => {
    const { view } = boardMap(board([{ id: "f", type: "frame", x: 0, y: 0, w: 4000, h: 1000, title: "Wide" }]));
    expect(view.w / view.h).toBeCloseTo(1.5);
    expect(view.x).toBeLessThan(0);
    expect(view.x + view.w).toBeGreaterThan(4000);
    expect(view.x + view.w / 2).toBeCloseTo(2000);
    expect(view.y + view.h / 2).toBeCloseTo(500);
  });

  it("is empty for a board with nothing on it, and for a file that is not a board", () => {
    expect(boardMap(board([])).boxes).toEqual([]);
    expect(boardMap("not a board").boxes).toEqual([]);
    expect(boardMap(board([{ id: "n", type: "note", x: 0, y: 0, w: 240, h: 240, hidden: true, text: "" }])).boxes).toEqual([]);
  });
});
