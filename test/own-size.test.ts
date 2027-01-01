import { describe, expect, it } from "vitest";
import { parseBoard, serializeBoard } from "../src/shared/board.ts";
import { ownSizes, ownSizeStyle, type Flow } from "../src/shared/own-size.ts";

const row: Flow = { direction: "row", stretches: true };
const column: Flow = { direction: "column", stretches: true };

describe("a size of Matter's own, as a file says it", () => {
  it("is a number of pixels, fill or hug, on either side", () => {
    expect(ownSizes({ w: 240, h: "fill" })).toEqual({ w: 240, h: "fill" });
    expect(ownSizes({ w: "hug" })).toEqual({ w: "hug" });
  });

  it("leaves out what is not a size", () => {
    expect(ownSizes({ w: 0, h: "wide" })).toBeUndefined();
    expect(ownSizes({ w: -4, h: 80 })).toEqual({ h: 80 });
    expect(ownSizes("fill")).toBeUndefined();
    expect(ownSizes([240])).toBeUndefined();
  });
});

describe("the style that gives a held thing its size", () => {
  it("fixes a side at a number, and along the way things run keeps it from growing or shrinking", () => {
    expect(ownSizeStyle({ w: 240 }, row)).toEqual({ width: "240px", "flex-grow": "0", "flex-shrink": "0", "flex-basis": "auto" });
    expect(ownSizeStyle({ w: 240 }, column)).toEqual({ width: "240px" });
    expect(ownSizeStyle({ h: 80 }, undefined)).toEqual({ height: "80px" });
  });

  it("fills by growing along the way things run, and by stretching across it", () => {
    expect(ownSizeStyle({ w: "fill" }, row)).toEqual({ "flex-grow": "1", "flex-shrink": "1", "flex-basis": "0%", "min-width": "0", width: "auto" });
    expect(ownSizeStyle({ w: "fill" }, column)).toEqual({ "align-self": "stretch", width: "auto" });
    expect(ownSizeStyle({ h: "fill" }, column)["flex-grow"]).toBe("1");
  });

  it("hugs by not growing, and across by not being stretched", () => {
    expect(ownSizeStyle({ h: "hug" }, column)).toEqual({ "flex-grow": "0", "flex-basis": "auto", height: "auto" });
    expect(ownSizeStyle({ w: "hug" }, column)).toEqual({ "align-self": "flex-start", width: "auto" });
    // What holds it does not stretch it, so it is told nothing and stays where it was put.
    expect(ownSizeStyle({ w: "hug" }, { direction: "column", stretches: false })).toEqual({});
  });

  it("is a width of its own in ordinary flow", () => {
    expect(ownSizeStyle({ w: "fill", h: "hug" }, undefined)).toEqual({ width: "100%", height: "auto" });
    expect(ownSizeStyle({ w: "hug" }, undefined)).toEqual({ width: "fit-content" });
  });

  it("sets both sides at once", () => {
    expect(ownSizeStyle({ w: "fill", h: 120 }, row)).toEqual({ "flex-grow": "1", "flex-shrink": "1", "flex-basis": "0%", "min-width": "0", width: "auto", height: "120px" });
  });
});

describe("a board file", () => {
  const text = `{ "items": [
    { "id": "f", "type": "frame", "page": true },
    { "id": "s", "type": "component", "parent": "f", "component": "stack" },
    { "id": "b", "type": "component", "parent": "s", "component": "button", "sized": { "w": 240, "h": "fill", "d": 3 } },
    { "id": "c", "type": "component", "parent": "s", "component": "button", "sized": { "w": "wide" } },
    { "id": "loose", "type": "component", "component": "button", "sized": { "w": 240 } }
  ] }`;

  it("keeps the sizes Matter set on what is held, and only there", () => {
    const { board } = parseBoard(text, "x");
    expect(board.items.find((item) => item.id === "b")).toMatchObject({ sized: { w: 240, h: "fill" } });
    expect(board.items.find((item) => item.id === "c")).not.toHaveProperty("sized");
    expect(board.items.find((item) => item.id === "loose")).not.toHaveProperty("sized");
  });

  it("writes them back", () => {
    expect(serializeBoard(parseBoard(text, "x").board)).toContain(`"sized": { "w": 240, "h": "fill" }, "component": "button"`);
  });
});
