import { describe, expect, it } from "vitest";
import type { BoxItem, ComponentItem, FrameItem, Item } from "../src/shared/board.ts";
import { ancestorsOf, childrenOf, deepOrder, descendantsOf, heldTrees, inSlot, putInto, rootOf, slotOf, slotsOf, takeOut, topmost, withHeld } from "../src/shared/tree.ts";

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
    expect(heldTrees(board).get("page")?.[""]).toEqual([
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
    expect(slotsOf(loop, "a")?.[""]?.map((node) => node.id)).toEqual(["b"]);
  });
});

describe("a linked component in the tree", () => {
  it("says it is linked, and nothing more", () => {
    const linked: Item[] = [page, held("button1", "page", { link: "other" }), held("button2", "page")];
    expect(heldTrees(linked).get("page")?.[""]).toEqual([{ id: "button1", component: "button", link: true }, { id: "button2", component: "button" }]);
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
