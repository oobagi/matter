import { describe, expect, it } from "vitest";
import type { BoxItem, ComponentItem, FrameItem, Item } from "../src/shared/board.ts";
import { ancestorsOf, childrenOf, deepOrder, descendantsOf, dropAt, heldTrees, indexAmong, inSlot, pageNodes, putInto, readingOrder, rootOf, slotOf, slotsOf, takeOut, topmost, withHeld, type DropWorld } from "../src/shared/tree.ts";

const page: FrameItem = { id: "page", type: "frame", x: 0, y: 0, w: 400, h: 600, title: "Home", page: true };
const held = (id: string, parent: string, more: Partial<ComponentItem> = {}): ComponentItem => ({ id, type: "component", parent, x: 0, y: 0, component: id.replace(/\d+$/, ""), ...more });
const free = (id: string, x = 0, y = 0): ComponentItem => ({ id, type: "component", x, y, w: 120, h: 40, component: "button" });
const ids = (items: readonly Item[]) => items.map((item) => item.id);

/** A page with a stack of two buttons, and a card after it. */
const board: Item[] = [page, held("stack", "page"), held("button1", "stack"), held("button2", "stack"), held("card", "page"), free("loose", 600, 0)];

describe("what holds what", () => {
  it("lists what a thing holds in the order of the file", () => {
    expect(ids(childrenOf(board, "page"))).toEqual(["stack", "card"]);
    expect(ids(childrenOf(board, "stack"))).toEqual(["button1", "button2"]);
    expect(childrenOf(board, "loose")).toEqual([]);
  });

  it("finds everything inside, at any depth", () => {
    expect([...descendantsOf(board, "page")]).toEqual(["stack", "button1", "button2", "card"]);
    expect([...withHeld(board, ["stack", "loose"])].toSorted()).toEqual(["button1", "button2", "loose", "stack"]);
  });

  it("goes up from a thing to what is on the board itself", () => {
    expect(ancestorsOf(board, "button1")).toEqual(["stack", "page"]);
    expect(rootOf(board, "button1")).toBe("page");
    expect(rootOf(board, "loose")).toBe("loose");
  });

  it("keeps of a selection only what nothing else in it holds", () => {
    expect(topmost(board, ["button1", "stack", "card"])).toEqual(["stack", "card"]);
  });

  it("puts a child that names no slot, or one its holder lacks, in the first", () => {
    expect(slotOf(held("a", "card") as never, ["children", "footer"])).toBe("children");
    expect(slotOf(held("a", "card", { slot: "footer" }) as never, ["children", "footer"])).toBe("footer");
    expect(slotOf(held("a", "card", { slot: "gone" }) as never, ["children", "footer"])).toBe("children");
    const items = [free("card"), held("a", "card"), held("b", "card", { slot: "footer" }), held("c", "card", { slot: "children" })];
    expect(ids(inSlot(items, "card", "children", ["children", "footer"]))).toEqual(["a", "c"]);
  });
});

describe("the tree the project draws", () => {
  it("is a page's components top to bottom, each with what it holds", () => {
    expect(pageNodes(board, "page")).toEqual([
      { id: "stack", component: "stack", slots: { "": [{ id: "button1", component: "button" }, { id: "button2", component: "button" }] } },
      { id: "card", component: "card" },
    ]);
  });

  it("carries a component's state and values, and names its slots", () => {
    const items = [free("card"), held("a", "card", { values: { label: "Hi" } }), held("b", "card", { slot: "footer", state: "Disabled" })];
    expect(slotsOf(items, "card")).toEqual({ "": [{ id: "a", component: "a", values: { label: "Hi" } }], footer: [{ id: "b", component: "b", state: "Disabled" }] });
    expect(slotsOf(items, "a")).toBeUndefined();
  });

  it("is kept by what is on the board itself, and only for what holds something", () => {
    const trees = heldTrees(board);
    expect([...trees.keys()]).toEqual(["page"]);
    expect(trees.get("page")?.[""]?.map((node) => node.id)).toEqual(["stack", "card"]);
    expect(heldTrees([page, free("loose")]).size).toBe(0);
  });

  it("stops at a thing that says it is inside itself", () => {
    const loop = [held("a", "b"), held("b", "a")];
    expect(pageNodes(loop, "a").map((node) => node.id)).toEqual(["b"]);
  });
});

describe("a linked component in the tree", () => {
  it("says it is linked, and nothing more", () => {
    const linked: Item[] = [page, held("button1", "page", { link: "other" }), held("button2", "page")];
    expect(pageNodes(linked, "page")).toEqual([{ id: "button1", component: "button", link: true }, { id: "button2", component: "button" }]);
  });
});

describe("putting things in", () => {
  it("puts a component last in a page, without the place and the size it had", () => {
    const next = putInto(board, ["loose"], { parent: "page" });
    expect(ids(next)).toEqual(["page", "stack", "button1", "button2", "card", "loose"]);
    expect(next.at(-1)).toEqual({ id: "loose", type: "component", parent: "page", x: 0, y: 0, component: "button" });
  });

  it("puts it just before the child it was dropped before", () => {
    expect(ids(putInto(board, ["loose"], { parent: "stack", before: "button2" }))).toEqual(["page", "stack", "button1", "loose", "button2", "card"]);
    expect(ids(putInto(board, ["card"], { parent: "page", before: "stack" }))).toEqual(["page", "card", "stack", "button1", "button2", "loose"]);
  });

  it("takes what a thing holds along, right after it", () => {
    const next = putInto([...board, free("box", 900, 0)], ["stack"], { parent: "box" });
    expect(ids(next)).toEqual(["page", "card", "loose", "box", "stack", "button1", "button2"]);
    expect(childrenOf(next, "stack").length).toBe(2);
  });

  it("names the slot, unless it is the first", () => {
    const next = putInto(board, ["loose"], { parent: "card", slot: "footer" });
    expect(next.find((item) => item.id === "loose")).toMatchObject({ parent: "card", slot: "footer" });
  });

  it("never puts a thing into itself or into what it holds", () => {
    expect(putInto(board, ["stack"], { parent: "stack" })).toBe(board);
    expect(putInto(board, ["stack"], { parent: "button1" })).toBe(board);
  });

  it("hands back the same list when the thing is there already", () => {
    expect(putInto(board, ["button1"], { parent: "stack", before: "button2" })).toBe(board);
    expect(putInto(board, ["card"], { parent: "page" })).toBe(board);
  });

  it("moves only the outermost of what it is given", () => {
    const next = putInto(board, ["stack", "button1"], { parent: "page" });
    expect(ids(next)).toEqual(["page", "card", "stack", "button1", "button2", "loose"]);
    expect(next.find((item) => item.id === "button1")).toMatchObject({ parent: "stack" });
  });
});

describe("taking things out", () => {
  it("puts a component on the board at the point given, in front, with what it holds", () => {
    const next = takeOut(board, new Map([["stack", { x: 10.4, y: 20.6 }]]));
    expect(ids(next)).toEqual(["page", "card", "loose", "stack", "button1", "button2"]);
    expect(next.find((item) => item.id === "stack")).toEqual({ id: "stack", type: "component", x: 10, y: 21, component: "stack" });
    expect(next.find((item) => item.id === "button1")).toMatchObject({ parent: "stack" });
  });

  it("hands back the same list when nothing is held", () => {
    expect(takeOut(board, new Map([["loose", { x: 1, y: 1 }]]))).toBe(board);
  });
});

describe("back to front", () => {
  it("lists what a thing holds after it, the deepest last", () => {
    expect(ids(deepOrder(board, [page as BoxItem, board.at(-1) as BoxItem]))).toEqual(["page", "stack", "button1", "button2", "card", "loose"]);
  });
});

describe("where a drop goes", () => {
  const boxes: Record<string, { x: number; y: number; w: number; h: number }> = {
    page: { x: 0, y: 0, w: 400, h: 600 },
    stack: { x: 0, y: 0, w: 400, h: 100 },
    button1: { x: 10, y: 10, w: 100, h: 40 },
    button2: { x: 130, y: 10, w: 100, h: 40 },
    card: { x: 0, y: 120, w: 400, h: 200 },
    loose: { x: 600, y: 0, w: 120, h: 40 },
  };
  const world = (slots: Record<string, readonly string[]> = { page: [""], stack: ["children"] }): DropWorld => ({
    order: deepOrder(board, [page, board.at(-1) as BoxItem]),
    boxOf: (item) => boxes[item.id],
    slotsOf: (item) => slots[item.id],
    inRow: (id) => id.startsWith("button"),
  });
  const moving = new Set(["loose"]);

  it("is nothing over the board itself", () => {
    expect(dropAt(board, { x: 900, y: 900 }, moving, world())).toBeUndefined();
  });

  it("is into the page, between the things it holds, under the pointer", () => {
    expect(dropAt(board, { x: 200, y: 400 }, moving, world())).toEqual({ place: { parent: "page" }, line: { x: 0, y: 330, w: 400, h: 0 } });
  });

  it("is beside something that takes nothing, into what holds it", () => {
    expect(dropAt(board, { x: 200, y: 130 }, moving, world())).toEqual({ place: { parent: "page", before: "card" }, line: { x: 0, y: 110, w: 400, h: 0 } });
    expect(dropAt(board, { x: 200, y: 300 }, moving, world())?.place).toEqual({ parent: "page" });
  });

  it("is among a row's children by the middle of each", () => {
    expect(dropAt(board, { x: 40, y: 30 }, moving, world())).toEqual({ place: { parent: "stack", before: "button1" }, line: { x: 0, y: 10, w: 0, h: 40 } });
    expect(dropAt(board, { x: 100, y: 30 }, moving, world())).toEqual({ place: { parent: "stack", before: "button2" }, line: { x: 120, y: 10, w: 0, h: 40 } });
    expect(dropAt(board, { x: 300, y: 30 }, moving, world())).toEqual({ place: { parent: "stack" }, line: { x: 240, y: 10, w: 0, h: 40 } });
  });

  it("is into something empty with no line to draw", () => {
    expect(dropAt(board, { x: 200, y: 200 }, moving, world({ page: [""], stack: ["children"], card: ["children"] }))).toEqual({ place: { parent: "card" } });
  });

  it("never goes into what is being moved, or beside itself", () => {
    expect(dropAt(board, { x: 100, y: 30 }, new Set(["stack"]), world())?.place).toEqual({ parent: "page", before: "card" });
    expect(dropAt(board, { x: 40, y: 30 }, new Set(["button1"]), world())?.place).toEqual({ parent: "stack", before: "button2" });
  });

  it("goes to the slot the nearest thing is in", () => {
    const items = [free("win"), held("a", "win", { slot: "side" }), held("b", "win")];
    const slotted: DropWorld = { order: deepOrder(items, [items[0] as BoxItem]), boxOf: (item) => ({ win: { x: 0, y: 0, w: 300, h: 100 }, a: { x: 0, y: 0, w: 80, h: 100 }, b: { x: 100, y: 0, w: 200, h: 40 } })[item.id], slotsOf: (item) => (item.id === "win" ? ["children", "side"] : undefined), inRow: () => false };
    expect(dropAt(items, { x: 90, y: 80 }, new Set(), slotted)?.place).toEqual({ parent: "win", slot: "side" });
    expect(dropAt(items, { x: 200, y: 80 }, new Set(), slotted)?.place).toEqual({ parent: "win" });
  });
});

describe("a place among boxes", () => {
  const boxes = [
    { x: 0, y: 0, w: 100, h: 40 },
    { x: 0, y: 50, w: 100, h: 40 },
  ];
  it("is before the first box whose middle is past the point", () => {
    expect(indexAmong(boxes, { x: 0, y: 10 }, false)).toBe(0);
    expect(indexAmong(boxes, { x: 0, y: 30 }, false)).toBe(1);
    expect(indexAmong(boxes, { x: 0, y: 80 }, false)).toBe(2);
    expect(indexAmong(boxes, { x: 60, y: 0 }, true)).toBe(2);
  });
});

describe("the order boxes read in", () => {
  it("is down the board, and left to right along a row", () => {
    const boxes = [
      { x: 200, y: 4, w: 80, h: 30 },
      { x: 0, y: 100, w: 400, h: 50 },
      { x: 0, y: 0, w: 100, h: 40 },
      { x: 120, y: 10, w: 60, h: 20 },
    ];
    expect(readingOrder(boxes)).toEqual([2, 3, 0, 1]);
  });

  it("starts a new row for a box mostly under the last", () => {
    expect(readingOrder([{ x: 50, y: 30, w: 40, h: 40 }, { x: 0, y: 0, w: 40, h: 40 }])).toEqual([1, 0]);
  });
});
