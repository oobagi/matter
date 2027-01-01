import { describe, expect, it } from "vitest";
import { alignItems, arrowPath, arrowRoute, boundsOf, boundsOfAll, boxFinder, cloneItems, cloneWithIds, copyable, distributeItems, endsKeeper, everyBox, footprint, handlesFor, hasPlace, itemAt, moveBy, paintOrder, removeItems, reorder, resizeItems, resizeStart, routeBetween, withCarried, type Measure } from "../src/client/app/items.ts";
import { inPaintedOrder, type BoxItem, type Item } from "../src/shared/board.ts";

const none = () => undefined;
const note = (id: string, x: number, y: number): Item => ({ id, type: "note", x, y, w: 100, h: 100, color: "yellow", text: "" });
const section: Item = { id: "s", type: "section", x: 0, y: 0, w: 500, h: 500, color: "gray", title: "S" };

describe("where the ends of a connector are", () => {
  const arrow = { id: "ab", type: "arrow", from: "a", to: "b" } as const;
  const items: Item[] = [note("a", 0, 0), note("b", 400, 0), note("c", 900, 0), arrow];

  it("is the very same answer until one of them is somewhere else", () => {
    const endsOf = endsKeeper();
    const before = endsOf(arrow, items, 0, none);
    expect(before).toBeDefined();
    // Something it is not attached to moves, and a size is read that changes neither end.
    const elsewhere = items.map((item) => (item.id === "c" ? note("c", 950, 0) : item));
    expect(endsOf(arrow, elsewhere, 0, none)).toBe(before);
    expect(endsOf(arrow, elsewhere, 1, none)).toBe(before);
    const moved = items.map((item) => (item.id === "b" ? note("b", 420, 0) : item));
    const after = endsOf(arrow, moved, 1, none);
    expect(after).not.toBe(before);
    expect(after?.to).toMatchObject({ rect: { x: 420 } });
  });

  it("goes by the arrow it is asked about, by a size read from the screen, and is nothing without an end", () => {
    const endsOf = endsKeeper();
    const before = endsOf(arrow, items, 0, none);
    expect(endsOf({ from: "a", to: "c" }, items, 0, none)?.to).toMatchObject({ rect: { x: 900 } });
    expect(endsOf(arrow, items, 0, none)).toEqual(before);
    expect(endsOf(arrow, items, 1, () => ({ w: 100, h: 180 }))?.from).toMatchObject({ rect: { h: 180 } });
    expect(endsOf(arrow, items.slice(1), 1, none)).toBeUndefined();
  });

  it("draws the same line as the arrow does by itself", () => {
    for (const line of ["straight", "elbow", "curved"] as const) {
      const drawn = { ...arrow, line } as const;
      expect(routeBetween(drawn, endsKeeper()(drawn, items, 0, none))).toEqual(arrowRoute(drawn, boxFinder(items), none));
    }
  });
});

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

  it("are painted where the file has them, like anything else", () => {
    const far: Item = { id: "far", type: "section", x: 2000, y: 0, w: 100, h: 100, color: "gray", title: "Far" };
    const screen: Item = { id: "screen", type: "frame", x: 3000, y: 0, w: 100, h: 100, title: "Screen" };
    expect(paintOrder([note("a", 0, 0), screen, far, note("b", 50, 50)], none).map((item) => item.id)).toEqual(["a", "screen", "far", "b"]);
  });

  it("are painted under what they hold, whichever is older", () => {
    expect(paintOrder([note("a", 0, 0), { id: "f", type: "frame", x: 0, y: 0, w: 10, h: 10, title: "F" }, section, note("b", 0, 0)], none).map((item) => item.id)).toEqual(["s", "a", "f", "b"]);
    // What a frame in a section holds is painted with the frame, before the next thing the section holds.
    expect(paintOrder(items, none).map((item) => item.id)).toEqual(["s", "in", "f", "deep", "edge", "out"]);
  });

  it("hold a connector whose whole line is inside, and paint it at its own place there", () => {
    const line: Item = { id: "line", type: "arrow", from: { x: 20, y: 20 }, to: { x: 80, y: 80 } };
    const through: Item = { id: "through", type: "arrow", from: { x: 20, y: 20 }, to: { x: 900, y: 900 } };
    expect(paintOrder([line, through, section, note("in", 50, 50), note("out", 900, 900)], none).map((item) => item.id)).toEqual(["through", "s", "line", "in", "out"]);
  });

  it("paint a board from version 1 as that version did: sections, frames, the rest, then connectors", () => {
    // Nothing here lies across the edge of a section or a frame, which is the only place the two orders can part.
    const board: Item[] = [
      note("n1", 2000, 0),
      { id: "line", type: "arrow", from: "n1", to: "n2" },
      { id: "f", type: "frame", x: 600, y: 0, w: 400, h: 400, title: "F" },
      note("inF", 650, 50),
      section,
      note("inS", 50, 50),
      note("n2", 2000, 400),
    ];
    const before = ["s", "f", "n1", "inF", "inS", "n2", "line"];
    expect(inPaintedOrder(board).map((item) => item.id)).toEqual(before);
    const now = paintOrder(inPaintedOrder(board), none).map((item) => item.id);
    expect(now).toEqual(["s", "inS", "f", "inF", "n1", "n2", "line"]);
    // Every two that touch are painted the same way round as before.
    const touching = [
      ["s", "inS"],
      ["f", "inF"],
      ["n1", "line"],
      ["n2", "line"],
    ] as const;
    for (const [under, over] of touching) expect(now.indexOf(under) < now.indexOf(over)).toBe(before.indexOf(under) < before.indexOf(over));
  });

  it("part from version 1 only where something lies across an edge", () => {
    const screen: Item = { id: "screen", type: "frame", x: 0, y: 0, w: 500, h: 500, title: "Screen" };
    const inner: Item = { id: "inner", type: "section", x: 50, y: 50, w: 200, h: 200, color: "gray", title: "Inner" };
    const order = (list: Item[]) => paintOrder(inPaintedOrder(list), none).map((item) => item.id);
    // A section wholly inside a screen was under the screen, and is now over it.
    expect(order([screen, inner])).toEqual(["screen", "inner"]);
    // A note in a section, under an older note that lies across the section's edge: it was over that note, and is now under it.
    expect(order([note("across", 450, 50), section, note("in", 380, 50)])).toEqual(["s", "in", "across"]);
    // Two sections that overlap, with a note of the first one where they do: the note was over both, and is now under the second.
    const second: Item = { id: "second", type: "section", x: 400, y: 0, w: 500, h: 500, color: "gray", title: "Second" };
    expect(order([section, second, note("shared", 390, 50)])).toEqual(["s", "shared", "second"]);
    // A connector wholly inside a section was over everything, and is now under a note that lies across the edge.
    const line: Item = { id: "line", type: "arrow", from: { x: 420, y: 60 }, to: { x: 480, y: 120 } };
    expect(order([section, note("across", 450, 50), line])).toEqual(["s", "line", "across"]);
  });

  it("paint one that lies inside another over it, whatever order the file has them in", () => {
    const inner: Item = { id: "inner", type: "section", x: 10, y: 10, w: 100, h: 100, color: "gray", title: "Inner" };
    const outer: Item = { id: "outer", type: "section", x: 0, y: 0, w: 400, h: 400, color: "gray", title: "Outer" };
    const apart: Item = { id: "apart", type: "section", x: 900, y: 0, w: 50, h: 50, color: "gray", title: "Apart" };
    expect(paintOrder([inner, apart, outer], none).map((item) => item.id)).toEqual(["apart", "outer", "inner"]);
    // So a press inside the inner one is on it.
    expect(itemAt([inner, apart, outer], none, { x: 50, y: 50 })?.id).toBe("inner");
    expect(itemAt([inner, apart, outer], none, { x: 300, y: 300 })?.id).toBe("outer");
    // Two that only overlap keep the file's order.
    const beside: Item = { id: "beside", type: "section", x: 300, y: 300, w: 400, h: 400, color: "gray", title: "Beside" };
    expect(paintOrder([beside, outer], none).map((item) => item.id)).toEqual(["beside", "outer"]);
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

describe("arrows with loose ends", () => {
  const items: Item[] = [
    section,
    note("a", 50, 50),
    note("far", 900, 900),
    { id: "inside", type: "arrow", from: { x: 300, y: 300 }, to: { x: 400, y: 420 } },
    { id: "tied", type: "arrow", from: "a", to: { x: 300, y: 100 } },
    { id: "leaving", type: "arrow", from: { x: 300, y: 300 }, to: { x: 800, y: 800 } },
    { id: "joined", type: "arrow", from: "a", to: "far" },
  ];

  it("draws from the edge of an item to a point", () => {
    expect(arrowPath({ from: "a", to: { x: 300, y: 100 } }, boxFinder(items), none)).toEqual({ start: { x: 158, y: 100 }, end: { x: 300, y: 100 } });
    expect(arrowPath({ from: "gone", to: { x: 300, y: 100 } }, boxFinder(items), none)).toBeUndefined();
  });

  it("go along with a section when every end does", () => {
    expect([...withCarried(items, ["s"], none)].toSorted()).toEqual(["a", "inside", "s", "tied"]);
    // Nothing is carried by something that holds nothing.
    expect([...withCarried(items, ["a"], none)]).toEqual(["a"]);
  });

  it("move their loose ends, and leave an attached end to its item", () => {
    const moved = moveBy(items, items, new Set(["inside", "tied"]), 10, -20);
    expect(moved.find((item) => item.id === "inside")).toMatchObject({ from: { x: 310, y: 280 }, to: { x: 410, y: 400 } });
    expect(moved.find((item) => item.id === "tied")).toMatchObject({ from: "a", to: { x: 310, y: 80 } });
    expect(moved.find((item) => item.id === "leaving")).toBe(items[5]);
  });

  it("are copied with their points moved, and only with what they are attached to", () => {
    const taken = new Set(items.map((item) => item.id));
    const alone = cloneItems(copyable(items, new Set(["inside"])), taken, 24, 24);
    expect(alone).toHaveLength(1);
    expect(alone[0]).toMatchObject({ type: "arrow", from: { x: 324, y: 324 }, to: { x: 424, y: 444 } });
    // Its item was not copied, so there is nothing for the copy to hold on to.
    expect(cloneItems(copyable(items, new Set(["tied"])), taken, 24, 24)).toEqual([]);
    const both = cloneItems(copyable(items, new Set(["a", "tied"])), taken, 24, 24);
    expect(both[1]).toMatchObject({ type: "arrow", from: both[0]?.id, to: { x: 324, y: 124 } });
  });

  it("go when the item they are attached to goes, and stay when a loose end is all they have", () => {
    expect(removeItems(items, new Set(["a"])).map((item) => item.id)).toEqual(["s", "far", "inside", "leaving"]);
  });

  it("count toward the box around a selection", () => {
    expect(boundsOfAll([items[3] as Item], none, items)).toEqual({ x: 300, y: 300, w: 100, h: 120 });
    expect(boundsOfAll([items[4] as Item], none, items)).toEqual({ x: 158, y: 100, w: 142, h: 0 });
  });
});

describe("resizing starts", () => {
  it("from one item's own box and limits, or a group's box with its shape kept", () => {
    const items: Item[] = [note("a", 0, 0), note("b", 300, 0), { id: "i", type: "image", x: 0, y: 500, w: 200, h: 100, src: "a.png" }];
    expect(resizeStart(items, ["a"], none)).toEqual({ from: { x: 0, y: 0, w: 100, h: 100 }, options: { minW: 80, minH: 48, keepAspect: false } });
    expect(resizeStart(items, ["i"], none)?.options.keepAspect).toBe(true);
    // An empty image has no shape to keep, so it is sized like any box.
    const empty: Item = { id: "e", type: "image", x: 0, y: 0, w: 200, h: 100 };
    expect(resizeStart([empty], ["e"], none)?.options.keepAspect).toBe(false);
    expect(handlesFor([empty as BoxItem])).toHaveLength(8);
    expect(handlesFor([items[2] as BoxItem])).toEqual(["nw", "ne", "se", "sw"]);
    expect(resizeStart(items, ["a", "b"], none)).toEqual({ from: { x: 0, y: 0, w: 400, h: 100 }, options: { minW: 24, minH: 24, keepAspect: true } });
    expect(resizeStart(items, ["gone"], none)).toBeUndefined();
  });
});

describe("aligning and spacing", () => {
  const items: Item[] = [note("a", 0, 0), note("b", 150, 40), note("c", 700, 300), note("other", 2000, 2000)];
  const ids = new Set(["a", "b", "c"]);
  const at = (list: Item[], id: string) => {
    const item = list.find((candidate) => candidate.id === id) as BoxItem;
    return [item.x, item.y];
  };

  it("lines the chosen up on an edge or the middle of the box around them", () => {
    expect(alignItems(items, ids, "left", none).map((item) => (item as BoxItem).x)).toEqual([0, 0, 0, 2000]);
    expect(alignItems(items, ids, "right", none).map((item) => (item as BoxItem).x)).toEqual([700, 700, 700, 2000]);
    expect(alignItems(items, ids, "center", none).map((item) => (item as BoxItem).x)).toEqual([350, 350, 350, 2000]);
    expect(alignItems(items, ids, "top", none).map((item) => (item as BoxItem).y)).toEqual([0, 0, 0, 2000]);
    expect(alignItems(items, ids, "middle", none).map((item) => (item as BoxItem).y)).toEqual([150, 150, 150, 2000]);
    expect(alignItems(items, ids, "bottom", none).map((item) => (item as BoxItem).y)).toEqual([300, 300, 300, 2000]);
  });

  it("spaces three or more evenly and keeps the outer two in place", () => {
    const across = distributeItems(items, ids, "x", none);
    expect([at(across, "a"), at(across, "b"), at(across, "c")]).toEqual([[0, 0], [350, 40], [700, 300]]);
    const down = distributeItems(items, ids, "y", none);
    expect([at(down, "a"), at(down, "b"), at(down, "c")]).toEqual([[0, 0], [150, 150], [700, 300]]);
    // Two have nothing between them to space.
    expect(distributeItems(items, new Set(["a", "b"]), "x", none)).toEqual(items);
  });

  it("brings along what a section holds", () => {
    const board: Item[] = [{ ...section, x: 1000, w: 300, h: 300 } as Item, note("held", 1050, 50), note("lone", 0, 400)];
    const aligned = alignItems(board, new Set(["s", "lone"]), "left", none);
    expect(at(aligned, "s")).toEqual([0, 0]);
    expect(at(aligned, "held")).toEqual([50, 50]);
    expect(at(aligned, "lone")).toEqual([0, 400]);
  });
});

describe("components held by a page or by another component", () => {
  // A page with a stack in it, the stack with two buttons, and a button out on the board.
  const page: Item = { id: "page", type: "frame", x: 100, y: 100, w: 400, h: 300, title: "Home", page: true };
  const held = (id: string, parent: string): Item => ({ id, type: "component", parent, x: 0, y: 0, component: "button" });
  const items: Item[] = [page, held("stack", "page"), held("one", "stack"), held("two", "stack"), { id: "free", type: "component", x: 600, y: 100, component: "button" }];
  // Where each was drawn. "two" has not been drawn yet.
  const seen: Measure = (id) => ({ stack: { x: 100, y: 100, w: 400, h: 60 }, one: { x: 110, y: 110, w: 80, h: 40 }, free: { w: 80, h: 40 } })[id];
  const box = (id: string) => items.find((item) => item.id === id) as BoxItem;

  it("are where they were drawn, and nowhere until they are", () => {
    expect(boundsOf(box("one"), seen)).toEqual({ x: 110, y: 110, w: 80, h: 40 });
    expect(boundsOf(box("two"), seen)).toEqual({ x: 0, y: 0, w: 0, h: 0 });
    expect(hasPlace(box("one"), seen)).toBe(true);
    expect(hasPlace(box("two"), seen)).toBe(false);
    // Something on the board has a place whether or not it was drawn.
    expect(hasPlace(box("free"), none)).toBe(true);
  });

  it("are painted by what holds them, and found under a point deepest first", () => {
    expect(paintOrder(items, seen).map((item) => item.id)).toEqual(["page", "free"]);
    expect(everyBox(items, seen).map((item) => item.id)).toEqual(["page", "stack", "one", "two", "free"]);
    expect(itemAt(items, seen, { x: 120, y: 120 })?.id).toBe("one");
    expect(itemAt(items, seen, { x: 300, y: 120 })?.id).toBe("stack");
    expect(itemAt(items, seen, { x: 300, y: 300 })?.id).toBe("page");
    // One that has not been drawn is never under the pointer, not even at the corner of the board.
    expect(itemAt(items, seen, { x: 0, y: 0 })).toBeUndefined();
  });

  it("are left out of the box around a selection until they are drawn", () => {
    expect(boundsOfAll([box("one"), box("two")], seen, items)).toEqual({ x: 110, y: 110, w: 80, h: 40 });
    expect(boundsOfAll([box("two")], seen, items)).toBeUndefined();
  });

  it("have no grips, and are not moved, lined up or spaced on their own", () => {
    expect(handlesFor([box("one")])).toEqual([]);
    expect(handlesFor([box("free"), box("one")])).toEqual([]);
    expect(moveBy(items, items, new Set(["one", "free"]), 10, 10).map((item) => ("x" in item ? item.x : undefined))).toEqual([100, 0, 0, 0, 610]);
    expect(alignItems(items, new Set(["one", "free"]), "left", seen)).toEqual(items);
    expect(distributeItems(items, new Set(["stack", "one", "free"]), "x", seen)).toEqual(items);
  });

  it("go where the page goes, without a move of their own", () => {
    // A page carries what floats wholly inside it. What it holds by name needs no carrying.
    expect([...withCarried(items, ["page"], seen)]).toEqual(["page"]);
  });

  it("are copied into the copy of what held them, or beside the original when that was not copied", () => {
    const taken = new Set(items.map((item) => item.id));
    const both = cloneWithIds([box("stack"), box("one")], taken, 24, 24);
    const [stack, one] = both.copies;
    expect(stack).toMatchObject({ type: "component", parent: "page", x: 0, y: 0 });
    expect(one).toMatchObject({ type: "component", parent: stack?.id });
    expect(both.from.get(one?.id as string)).toBe("one");
    const alone = cloneWithIds([box("one")], taken, 24, 24).copies[0];
    expect(alone).toMatchObject({ parent: "stack", x: 0, y: 0 });
    expect(alone?.id).not.toBe("one");
  });
});

describe("links to a frame", () => {
  const frame = (id: string): Item => ({ id, type: "frame", x: 0, y: 0, w: 400, h: 300, title: id });
  const button = (id: string, link?: string): Item => ({ id, type: "component", x: 0, y: 0, component: "button", ...(link ? { link } : {}) });
  const items: Item[] = [frame("home"), frame("next"), button("go", "next"), button("back", "home")];

  it("go when the frame does, and stay when something else does", () => {
    const left = removeItems(items, new Set(["next"]));
    expect(left.map((item) => item.id)).toEqual(["home", "go", "back"]);
    expect(left[1]).not.toHaveProperty("link");
    expect(left[2]).toMatchObject({ link: "home" });
    expect(removeItems(items, new Set(["back"]))[2]).toMatchObject({ id: "go", link: "next" });
  });

  it("are copied to the copy of the frame, or to the same frame when it was not copied", () => {
    const taken = new Set(items.map((item) => item.id));
    const [next, go] = cloneWithIds([items[1] as Item, items[2] as Item], taken, 24, 24).copies;
    expect(next?.id).not.toBe("next");
    expect(go).toMatchObject({ type: "component", link: next?.id });
    expect(cloneWithIds([items[2] as Item], taken, 24, 24).copies[0]).toMatchObject({ link: "next" });
  });
});

describe("footprint", () => {
  it("is the usual size of what a tool puts down, with its middle at the point", () => {
    expect(footprint("note", { x: 500, y: 400 })).toEqual({ x: 380, y: 280, w: 240, h: 240 });
    expect(footprint("shape", { x: 500, y: 400 })).toEqual({ x: 412, y: 344, w: 176, h: 112 });
    expect(footprint("section", { x: 0, y: 0 })).toEqual({ x: -320, y: -210, w: 640, h: 420 });
    expect(footprint("image", { x: 180.4, y: 120.6 })).toEqual({ x: 0, y: 1, w: 360, h: 240 });
  });

  it("is one line at the point for text, which has no width until it has words", () => {
    expect(footprint("text", { x: 100, y: 100 })).toEqual({ x: 100, y: 86, w: 0, h: 28 });
  });
});
