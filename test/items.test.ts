import { describe, expect, it } from "vitest";
import { boundsOf, cloneItems, copyable, handlesFor, itemAt, moveBy, paintOrder, removeItems, reorder, resizeItems, withCarried } from "../src/client/app/items.ts";
import type { BoxItem, Item } from "../src/shared/board.ts";

const none = () => undefined;
const note = (id: string, x: number, y: number): Item => ({ id, type: "note", x, y, w: 100, h: 100, color: "yellow", text: "" });
const section: Item = { id: "s", type: "section", x: 0, y: 0, w: 500, h: 500, color: "gray", title: "S" };

describe("bounds", () => {
  it("uses the size on screen for what the file leaves out", () => {
    const text: BoxItem = { id: "t", type: "text", x: 5, y: 6, size: "medium", text: "Hi" };
    expect(boundsOf(text, () => ({ w: 42, h: 28 }))).toEqual({ x: 5, y: 6, w: 42, h: 28 });
    expect(boundsOf(text, none).w).toBeGreaterThan(0);
  });

  it("lets a note be taller than its h when its words need it", () => {
    const item = note("n", 0, 0) as BoxItem;
    expect(boundsOf(item, () => ({ w: 100, h: 180 })).h).toBe(180);
    expect(boundsOf(item, () => ({ w: 100, h: 60 })).h).toBe(100);
  });
});

describe("sections and frames", () => {
  const items: Item[] = [section, note("in", 50, 50), note("edge", 450, 50), note("out", 900, 900), { id: "f", type: "frame", x: 100, y: 200, w: 300, h: 250, title: "F" }, note("deep", 150, 250)];

  it("carry what sits wholly inside them", () => {
    expect([...withCarried(items, ["s"], none)].toSorted()).toEqual(["deep", "f", "in", "s"]);
    expect([...withCarried(items, ["f"], none)].toSorted()).toEqual(["deep", "f"]);
    expect([...withCarried(items, ["in"], none)]).toEqual(["in"]);
  });

  it("move with it, from where the drag began", () => {
    const moved = moveBy(items, items, withCarried(items, ["s"], none), 10.4, -20.6);
    expect(moved.find((item) => item.id === "in")).toMatchObject({ x: 60, y: 29 });
    expect(moved.find((item) => item.id === "out")).toMatchObject({ x: 900, y: 900 });
    // A second step of the same drag measures from the start, not from the last step.
    const again = moveBy(moved, items, withCarried(items, ["s"], none), 20, 0);
    expect(again.find((item) => item.id === "in")).toMatchObject({ x: 70, y: 50 });
  });

  it("paint behind everything else", () => {
    expect(paintOrder([note("a", 0, 0), { id: "f", type: "frame", x: 0, y: 0, w: 10, h: 10, title: "F" }, section, note("b", 0, 0)]).map((item) => item.id)).toEqual(["s", "f", "a", "b"]);
  });

  it("are behind a note when both are under the pointer", () => {
    expect(itemAt(items, none, { x: 60, y: 60 })?.id).toBe("in");
    expect(itemAt(items, none, { x: 300, y: 20 })?.id).toBe("s");
    expect(itemAt(items, none, { x: 2000, y: 20 })).toBeUndefined();
  });
});

describe("resizing", () => {
  it("only makes text wider", () => {
    const text: Item = { id: "t", type: "text", x: 0, y: 0, size: "medium", text: "Hi" };
    const [next] = resizeItems([text], [text], ["t"], "e", 100, 50, () => ({ w: 60, h: 28 }));
    expect(next).toEqual({ ...text, w: 160 });
    expect(handlesFor([text as BoxItem])).toEqual(["e", "w"]);
  });

  it("sets only the direction a component's side grip moves", () => {
    const component: Item = { id: "c", type: "component", x: 0, y: 0, component: "button" };
    const seen = () => ({ w: 80, h: 36 });
    expect(resizeItems([component], [component], ["c"], "e", 40, 0, seen)[0]).toEqual({ ...component, w: 120 });
    expect(resizeItems([component], [component], ["c"], "s", 0, 14, seen)[0]).toEqual({ ...component, h: 50 });
    expect(resizeItems([component], [component], ["c"], "se", 40, 14, seen)[0]).toEqual({ ...component, w: 120, h: 50 });
  });

  it("scales a group and keeps its shape", () => {
    const items = [note("a", 0, 0), note("b", 100, 100)];
    const next = resizeItems(items, items, ["a", "b"], "se", 200, 0, none);
    expect(next[0]).toMatchObject({ x: 0, y: 0, w: 200, h: 200 });
    expect(next[1]).toMatchObject({ x: 200, y: 200, w: 200, h: 200 });
  });
});

describe("removing and copying", () => {
  const items: Item[] = [note("a", 0, 0), note("b", 200, 0), note("c", 400, 0), { id: "ab", type: "arrow", from: "a", to: "b" }, { id: "bc", type: "arrow", from: "b", to: "c" }];

  it("removes the arrows of a removed item", () => {
    expect(removeItems(items, new Set(["a"])).map((item) => item.id)).toEqual(["b", "c", "bc"]);
  });

  it("copies an arrow only with both of its ends, joined to the copies", () => {
    const picked = copyable(items, new Set(["a", "b"]));
    expect(picked.map((item) => item.id)).toEqual(["a", "b", "ab"]);
    const copies = cloneItems(picked, new Set(items.map((item) => item.id)), 24, 24);
    const [a, b, arrow] = copies;
    expect(a).toMatchObject({ x: 24, y: 24 });
    expect(new Set([...copies.map((item) => item.id), ...items.map((item) => item.id)]).size).toBe(8);
    expect(arrow).toMatchObject({ type: "arrow", from: a?.id, to: b?.id });
  });

  it("brings to the front and sends to the back", () => {
    expect(reorder(items, new Set(["a"]), "front").at(-1)?.id).toBe("a");
    expect(reorder(items, new Set(["c"]), "back")[0]?.id).toBe("c");
  });
});
