import { describe, expect, it } from "vitest";
import { drawnItems, everyBox, lockedIn, toggled, unlocked, unseenIn } from "../src/client/app/items.ts";
import { layerRows, layersToFold, layerTree, rangeOf } from "../src/client/app/layers.ts";
import { parseBoard, serializeBoard, type Item } from "../src/shared/board.ts";
import { pageNodes, shownIn } from "../src/shared/tree.ts";

const none = () => undefined;
const note = (id: string, x: number, y: number, more: Partial<Item> = {}): Item => ({ id, type: "note", x, y, w: 100, h: 100, color: "yellow", text: "", ...more }) as Item;
const section = (id: string, x: number, y: number, w: number, h: number, more: Partial<Item> = {}): Item => ({ id, type: "section", x, y, w, h, color: "gray", title: id, ...more }) as Item;
const page = (id: string, more: Partial<Item> = {}): Item => ({ id, type: "frame", x: 1000, y: 0, w: 400, h: 400, title: id, page: true, ...more }) as Item;
const held = (id: string, parent: string, more: Partial<Item> = {}): Item => ({ id, type: "component", component: "button", x: 0, y: 0, parent, ...more }) as Item;
const sorted = (ids: ReadonlySet<string>) => [...ids].toSorted();

// A section with a note in it, a note on the board, a group of two, and a page with a row of two buttons.
const board: Item[] = [
  section("s", 0, 0, 400, 400),
  note("a", 50, 50, { in: "s" }),
  note("out", 600, 0, { in: null }),
  { id: "g", type: "group", in: null } as Item,
  note("m1", 0, 600, { group: "g", in: null }),
  note("m2", 200, 600, { group: "g", in: null }),
  page("p", { in: null }),
  held("row", "p"),
  held("b1", "row"),
  held("b2", "row"),
  { id: "line", type: "arrow", from: "a", to: "out" } as Item,
];
const set = (items: Item[], id: string, more: Partial<Item>) => items.map((item) => (item.id === id ? ({ ...item, ...more } as Item) : item));

describe("the file", () => {
  it("keeps what is locked and what is hidden, and says nothing for the rest", () => {
    const text = serializeBoard({ version: 2, name: "B", items: set(set(board, "a", { locked: true }), "out", { hidden: true }) });
    expect(text).toContain('"id": "a", "type": "note", "in": "s", "locked": true, "x"');
    expect(text).toContain('"id": "out", "type": "note", "in": null, "hidden": true, "x"');
    expect(text.match(/"locked"/g)).toHaveLength(1);
    expect(text.match(/"hidden"/g)).toHaveLength(1);
    const { board: read, problems } = parseBoard(text, "B");
    expect(problems).toEqual([]);
    expect(read.items.find((item) => item.id === "a")).toMatchObject({ locked: true });
    expect(read.items.find((item) => item.id === "out")).toMatchObject({ hidden: true });
    expect(serializeBoard(read)).toBe(text);
  });

  it("takes only true for either", () => {
    const text = serializeBoard({ version: 2, name: "B", items: [note("a", 0, 0)] }).replace('"text"', '"locked": false, "hidden": "yes", "text"');
    const item = parseBoard(text, "B").board.items[0];
    expect(item).not.toHaveProperty("locked");
    expect(item).not.toHaveProperty("hidden");
  });
});

describe("what is locked", () => {
  it("is the thing, and what it holds: in a section, in a group, and by name", () => {
    expect(sorted(lockedIn(set(board, "s", { locked: true }), none))).toEqual(["a", "s"]);
    expect(sorted(lockedIn(set(board, "g", { locked: true }), none))).toEqual(["g", "m1", "m2"]);
    expect(sorted(lockedIn(set(board, "p", { locked: true }), none))).toEqual(["b1", "b2", "p", "row"]);
    expect(sorted(lockedIn(set(board, "row", { locked: true }), none))).toEqual(["b1", "b2", "row"]);
    expect(lockedIn(board, none).size).toBe(0);
  });

  it("is left out of what the pointer and the keys may move", () => {
    const locked = set(board, "s", { locked: true });
    expect(unlocked(locked, ["a", "out", "s"], none)).toEqual(["out"]);
    expect(unlocked(board, ["a", "out"], none)).toEqual(["a", "out"]);
  });

  it("is turned on for all of what is picked, and off when all of it was on", () => {
    const one = toggled(board, ["a", "out"], "locked");
    expect(one.filter((item) => item.locked).map((item) => item.id)).toEqual(["a", "out"]);
    // One of two locked: both are.
    const mixed = toggled(set(board, "a", { locked: true }), ["a", "out"], "locked");
    expect(mixed.filter((item) => item.locked).map((item) => item.id)).toEqual(["a", "out"]);
    const off = toggled(one, ["a", "out"], "locked");
    expect(off.some((item) => "locked" in item)).toBe(false);
    expect(toggled(board, ["nothing"], "locked")).toBe(board);
  });
});

describe("what is hidden", () => {
  it("is not drawn, with what it holds, and a connector attached to it has nothing to run to", () => {
    expect(sorted(unseenIn(set(board, "s", { hidden: true }), none))).toEqual(["a", "line", "s"]);
    expect(sorted(unseenIn(set(board, "out", { hidden: true }), none))).toEqual(["line", "out"]);
    expect(sorted(unseenIn(set(board, "row", { hidden: true }), none))).toEqual(["b1", "b2", "row"]);
    expect(unseenIn(board, none).size).toBe(0);
  });

  it("is left out of what is drawn, and of what a press or a drop can land on", () => {
    const hidden = set(board, "s", { hidden: true });
    expect(drawnItems(hidden, none).map((item) => item.id)).toEqual(["out", "g", "m1", "m2", "p", "row", "b1", "b2"]);
    expect(drawnItems(board, none)).toBe(board);
    expect(everyBox(hidden, none).map((item) => item.id)).not.toContain("a");
    expect(everyBox(board, none).map((item) => item.id)).toContain("a");
  });

  it("takes no room in a page, and is not in its code", () => {
    const hidden = set(board, "b1", { hidden: true });
    const ids = (nodes: ReturnType<typeof pageNodes>): unknown[] => nodes.map((node) => [node.id, ...Object.values(node.slots ?? {}).flatMap(ids)]);
    expect(ids(pageNodes(shownIn(hidden, "p"), "p"))).toEqual([["row", ["b2"]]]);
    expect(ids(pageNodes(shownIn(set(board, "row", { hidden: true }), "p"), "p"))).toEqual([]);
    // A hidden page is still written when it is asked for, without what is hidden in it.
    expect(ids(pageNodes(shownIn(set(hidden, "p", { hidden: true }), "p"), "p"))).toEqual([["row", ["b2"]]]);
    expect(shownIn(board, "p")).toBe(board);
  });
});

describe("the list", () => {
  const rows = layerRows(layerTree(board, none));
  const order = rows.map((row) => row.item.id);

  it("reads front first, with what a thing holds under it", () => {
    expect(order).toEqual(["line", "p", "row", "b1", "b2", "g", "m2", "m1", "out", "s", "a"]);
  });

  it("picks every row from one to another with Shift, in the order they were asked for", () => {
    expect(rangeOf(rows, "out", "s")).toEqual(["out", "s"]);
    expect(rangeOf(rows, "s", "out")).toEqual(["s", "out"]);
    expect(rangeOf(rows, "out", "out")).toEqual(["out"]);
  });

  it("leaves out a row under one that is picked, since that takes it along", () => {
    expect(rangeOf(rows, "line", "out")).toEqual(["line", "p", "g", "out"]);
    expect(rangeOf(rows, "g", "m1")).toEqual(["g"]);
    // Begun inside a group, the run is of what is in it.
    expect(rangeOf(rows, "m2", "m1")).toEqual(["m2", "m1"]);
    expect(rangeOf(rows, "m1", "s")).toEqual(["m1", "out", "s"]);
  });

  it("picks nothing from a row that is not there", () => {
    expect(rangeOf(rows, "gone", "out")).toEqual([]);
    expect(rangeOf(rows, "out", "gone")).toEqual([]);
  });

  it("folds every layer shut but the way down to what is selected", () => {
    expect(layersToFold(rows, [])).toEqual(["p", "row", "g", "s"]);
    expect(layersToFold(rows, ["b1"])).toEqual(["g", "s"]);
    expect(layersToFold(rows, ["a", "m1"])).toEqual(["p", "row"]);
    // A selected layer that holds things is folded itself: only the way to it stays open.
    expect(layersToFold(rows, ["row"])).toEqual(["row", "g", "s"]);
  });
});
