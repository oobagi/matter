import { describe, expect, it } from "vitest";
import type { BoxItem, ComponentItem, FrameItem, Item } from "../src/shared/board.ts";
import { ancestorsOf, childrenOf, deepOrder, descendantsOf, directionOf, dropAt, heldTrees, indexAmong, inSlot, pageNodes, putInto, readingOrder, rootOf, slotOf, slotsOf, takeOut, topmost, unwrap, withHeld, wrapIn, type DropWorld } from "../src/shared/tree.ts";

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

  it("answers for the list it is given, after a change has left another", () => {
    expect(ancestorsOf(board, "card")).toEqual(["page"]);
    const moved = board.map((item) => (item.id === "card" ? held("card", "stack") : item));
    expect(ancestorsOf(moved, "card")).toEqual(["stack", "page"]);
    expect(ancestorsOf(board, "card")).toEqual(["page"]);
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

describe("a drop near the edge of a container", () => {
  /** A column that holds two rows, one under the other, with no room between them. */
  const items: Item[] = [free("outer"), held("row1", "outer"), held("a", "row1"), held("row2", "outer"), held("b", "row2")];
  const boxes: Record<string, { x: number; y: number; w: number; h: number }> = {
    outer: { x: 0, y: 0, w: 300, h: 200 },
    row1: { x: 0, y: 0, w: 300, h: 100 },
    a: { x: 10, y: 30, w: 80, h: 40 },
    row2: { x: 0, y: 100, w: 300, h: 100 },
    b: { x: 10, y: 130, w: 80, h: 40 },
  };
  const world = (edge?: number): DropWorld => ({
    order: deepOrder(items, [items[0] as BoxItem]),
    boxOf: (item) => boxes[item.id],
    slotsOf: (item) => (item.id === "a" || item.id === "b" ? undefined : ["children"]),
    inRow: (id) => id === "a" || id === "b",
    ...(edge === undefined ? {} : { edge }),
  });

  it("is beside the container, in what holds it", () => {
    expect(dropAt(items, { x: 200, y: 104 }, new Set(), world(8))).toEqual({ place: { parent: "outer", before: "row2" }, line: { x: 0, y: 100, w: 300, h: 0 } });
    expect(dropAt(items, { x: 200, y: 197 }, new Set(), world(8))?.place).toEqual({ parent: "outer" });
  });

  it("is in the container anywhere else, and everywhere when no edge is asked for", () => {
    expect(dropAt(items, { x: 200, y: 150 }, new Set(), world(8))?.place).toEqual({ parent: "row2" });
    expect(dropAt(items, { x: 200, y: 104 }, new Set(), world())?.place).toEqual({ parent: "row2" });
  });

  it("never takes more than a quarter of a small container at each end", () => {
    const small: typeof boxes = { ...boxes, row2: { x: 0, y: 100, w: 300, h: 16 }, b: { x: 400, y: 400, w: 1, h: 1 } };
    const tight: DropWorld = { ...world(8), boxOf: (item) => small[item.id] };
    expect(dropAt(items, { x: 200, y: 108 }, new Set(), tight)?.place).toEqual({ parent: "row2", before: "b" });
    expect(dropAt(items, { x: 200, y: 102 }, new Set(), tight)?.place).toEqual({ parent: "outer", before: "row2" });
  });

  it("is always in what a page holds, whose edges are the page's own", () => {
    const paged: Item[] = [page, held("row1", "page"), held("a", "row1")];
    const filled: DropWorld = { ...world(8), order: deepOrder(paged, [page]), boxOf: (item) => ({ page: { x: 0, y: 0, w: 400, h: 600 }, row1: { x: 0, y: 0, w: 400, h: 600 }, a: { x: 10, y: 10, w: 80, h: 40 } })[item.id] };
    expect(dropAt(paged, { x: 200, y: 2 }, new Set(), filled)?.place.parent).toBe("row1");
  });
});

describe("wrapping things in a container", () => {
  const box = (id: string, more: Partial<ComponentItem> = {}): ComponentItem => ({ id, type: "component", x: 40, y: 60, component: "stack", ...more });

  it("puts the container where the first of them was, with them in it in their order", () => {
    const next = wrapIn(board, ["button2", "button1"], box("wrap", { values: { direction: "row" } }));
    expect(ids(next)).toEqual(["page", "stack", "wrap", "button1", "button2", "card", "loose"]);
    expect(next.find((item) => item.id === "wrap")).toEqual({ id: "wrap", type: "component", parent: "stack", x: 0, y: 0, component: "stack", values: { direction: "row" } });
    expect(ids(childrenOf(next, "stack"))).toEqual(["wrap"]);
    expect(ids(childrenOf(next, "wrap"))).toEqual(["button1", "button2"]);
  });

  it("keeps the place among the others there, and what the wrapped things hold", () => {
    const next = wrapIn(board, ["card"], box("wrap"));
    expect(ids(childrenOf(next, "page"))).toEqual(["stack", "wrap"]);
    const whole = wrapIn(board, ["stack"], box("wrap"));
    expect(ids(childrenOf(whole, "page"))).toEqual(["wrap", "card"]);
    expect(ids(childrenOf(whole, "stack"))).toEqual(["button1", "button2"]);
  });

  it("keeps the slot they were in", () => {
    const items = [free("card"), held("a", "card", { slot: "footer" }), held("b", "card", { slot: "footer" })];
    const next = wrapIn(items, ["a", "b"], box("wrap"));
    expect(next.find((item) => item.id === "wrap")).toMatchObject({ parent: "card", slot: "footer" });
    expect(childrenOf(next, "wrap").every((child) => child.slot === undefined)).toBe(true);
  });

  it("goes on the board where it says for things on the board, which go in in the order given", () => {
    const items = [free("a", 300, 0), free("b", 0, 0), page];
    const next = wrapIn(items, ["b", "a"], box("wrap"));
    expect(next.find((item) => item.id === "wrap")).toEqual({ id: "wrap", type: "component", x: 40, y: 60, component: "stack" });
    expect(ids(childrenOf(next, "wrap"))).toEqual(["b", "a"]);
    expect(next.find((item) => item.id === "a")).toEqual({ id: "a", type: "component", parent: "wrap", x: 0, y: 0, component: "button" });
  });

  it("refuses things in different places, and things that are not components", () => {
    expect(wrapIn(board, ["button1", "card"], box("wrap"))).toBe(board);
    expect(wrapIn(board, ["card", "loose"], box("wrap"))).toBe(board);
    expect(wrapIn(board, ["page"], box("wrap"))).toBe(board);
    expect(wrapIn(board, [], box("wrap"))).toBe(board);
    expect(wrapIn(board, ["card"], box("stack"))).toBe(board);
  });
});

describe("unwrapping a container", () => {
  it("leaves what it held where it was, in order", () => {
    const next = unwrap(board, "stack", new Map());
    expect(ids(next)).toEqual(["page", "button1", "button2", "card", "loose"]);
    expect(ids(childrenOf(next, "page"))).toEqual(["button1", "button2", "card"]);
  });

  it("undoes a wrap", () => {
    const wrapped = wrapIn(board, ["button1", "button2"], { id: "wrap", type: "component", x: 0, y: 0, component: "stack" });
    expect(unwrap(wrapped, "wrap", new Map())).toEqual(board);
  });

  it("puts what a container on the board held on the board, at the points given", () => {
    const items = [free("wrap", 100, 100), held("a", "wrap"), held("b", "wrap"), held("c", "b")];
    const next = unwrap(items, "wrap", new Map([["a", { x: 110, y: 110 }], ["b", { x: 110, y: 160 }]]));
    expect(ids(next)).toEqual(["a", "b", "c"]);
    expect(next[0]).toMatchObject({ x: 110, y: 110 });
    expect(next[1]).toMatchObject({ x: 110, y: 160 });
    expect("parent" in (next[0] as ComponentItem)).toBe(false);
    expect(next[2]).toMatchObject({ parent: "b" });
  });

  it("goes back to the container's corner for one that was never seen", () => {
    const next = unwrap([free("wrap", 100, 120), held("a", "wrap")], "wrap", new Map());
    expect(next).toEqual([{ id: "a", type: "component", x: 100, y: 120, component: "a" }]);
  });

  it("only takes away one that holds nothing, and leaves anything but a component alone", () => {
    expect(ids(unwrap(board, "card", new Map()))).toEqual(["page", "stack", "button1", "button2", "loose"]);
    expect(unwrap(board, "page", new Map())).toBe(board);
  });
});

describe("which way things sit", () => {
  it("is across for things side by side, and down for things one under the other", () => {
    expect(directionOf([{ x: 0, y: 0, w: 100, h: 40 }, { x: 120, y: 4, w: 100, h: 40 }])).toBe("row");
    expect(directionOf([{ x: 0, y: 0, w: 300, h: 40 }, { x: 20, y: 60, w: 100, h: 40 }])).toBe("column");
    expect(directionOf([{ x: 0, y: 0, w: 60, h: 400 }, { x: 60, y: 0, w: 240, h: 400 }, { x: 300, y: 0, w: 500, h: 400 }])).toBe("row");
  });

  it("is the way their middles are spread further when they overlap, or step down a diagonal", () => {
    expect(directionOf([{ x: 0, y: 0, w: 100, h: 40 }, { x: 300, y: 50, w: 100, h: 40 }])).toBe("row");
    expect(directionOf([{ x: 0, y: 0, w: 100, h: 100 }, { x: 20, y: 60, w: 100, h: 100 }])).toBe("column");
  });

  it("is not known for one thing, or for things all in one spot", () => {
    expect(directionOf([{ x: 0, y: 0, w: 100, h: 40 }])).toBeUndefined();
    expect(directionOf([{ x: 0, y: 0, w: 100, h: 40 }, { x: 0, y: 0, w: 100, h: 40 }])).toBeUndefined();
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
