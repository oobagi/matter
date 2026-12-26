import { describe, expect, it } from "vitest";
import { addIn, afterMove, cloneWithIds, dissolve, dropAt, forFile, holdersOf, keptIn, landingFor, moveBy, paintOrder, putIn, settled, takenIn, withCarried } from "../src/client/app/items.ts";
import { layerTree, type Layer } from "../src/client/app/layers.ts";
import { themeFinder } from "../src/client/app/themes.ts";
import { parseBoard, serializeBoard, tidyGroups, tidyParents, type BoxItem, type Item } from "../src/shared/board.ts";
import { groupItems, ungroupItems } from "../src/shared/groups.ts";

const none = () => undefined;
const note = (id: string, x: number, y: number, more: Partial<Item> = {}): Item => ({ id, type: "note", x, y, w: 100, h: 100, color: "yellow", text: "", ...more }) as Item;
const section = (id: string, x: number, y: number, w: number, h: number, more: Partial<Item> = {}): Item => ({ id, type: "section", x, y, w, h, color: "gray", title: id, ...more }) as Item;
const frame = (id: string, x: number, y: number, w: number, h: number, more: Partial<Item> = {}): Item => ({ id, type: "frame", x, y, w, h, title: id, ...more }) as Item;
const group = (id: string, more: Partial<Item> = {}): Item => ({ id, type: "group", ...more }) as Item;
const arrow = (id: string, from: string | { x: number; y: number }, to: string | { x: number; y: number }, more: Partial<Item> = {}): Item => ({ id, type: "arrow", from, to, ...more }) as Item;

const parent = (items: readonly Item[], id: string) => holdersOf(items, none).get(id) ?? null;
const said = (items: readonly Item[], id: string) => items.find((item) => item.id === id)?.in;
const ids = (tree: readonly Layer[]): unknown[] => tree.map((node) => (node.children.length > 0 ? [node.item.id, ids(node.children)] : node.item.id));
const list = (items: readonly Item[]) => ids(layerTree(items, none));
const order = (items: readonly Item[]) => items.map((item) => item.id).join(" ");
const move = (items: Item[], id: string, dx: number, dy: number) => afterMove(moveBy(items, items, withCarried(items, [id], none), dx, dy), items, [id], none);

// Two sections side by side, a note in the first, and a note on the board.
const board: Item[] = [section("s", 0, 0, 400, 400), section("t", 500, 0, 400, 400), note("a", 50, 50), note("out", 1000, 0)];

describe("what a thing is in", () => {
  it("is where it lies, for a thing that does not say", () => {
    expect(parent(board, "a")).toBe("s");
    expect(parent(board, "out")).toBe(null);
  });

  it("is what it says, wherever it lies", () => {
    const moved = board.map((item) => (item.id === "a" ? { ...item, in: "t" } : item)) as Item[];
    expect(parent(moved, "a")).toBe("t");
    expect(list(moved)).toEqual(["out", ["t", ["a"]], "s"]);
  });

  it("is the board for one that says none, though it lies in a section", () => {
    const over = board.map((item) => (item.id === "a" ? { ...item, in: null } : item)) as Item[];
    expect(parent(over, "a")).toBe(null);
    expect(list(over)).toEqual(["out", "a", "t", "s"]);
  });

  it("does not change when a thing that says it hangs over an edge", () => {
    const stated = settled(board, none);
    const hanging = stated.map((item) => (item.id === "a" ? { ...item, x: 350 } : item)) as Item[];
    expect(parent(hanging, "a")).toBe("s");
    // The same move on a board that says nothing takes it out, which is why every change makes it say.
    expect(parent(board.map((item) => (item.id === "a" ? { ...item, x: 350 } : item)) as Item[], "a")).toBe(null);
  });

  it("is painted in its place: over what it is in, among the things beside it", () => {
    const stated: Item[] = [section("s", 0, 0, 400, 400), note("a", 1000, 1000, { in: "s" }), note("out", 50, 50, { in: null })];
    expect(paintOrder(stated, none).map((item) => item.id)).toEqual(["s", "a", "out"]);
  });

  it("keeps a group one thing: what is in it is in a section only when the section is in the group too", () => {
    const grouped: Item[] = [section("s", 0, 0, 400, 400), group("g"), note("a", 50, 50, { group: "g", in: "s" }), note("b", 1000, 0, { group: "g", in: null })];
    expect(parent(grouped, "a")).toBe("g");
    const inside: Item[] = [group("g"), section("s", 0, 0, 400, 400, { group: "g", in: null }), note("a", 900, 900, { group: "g", in: "s" }), note("b", 1000, 0, { group: "g", in: null })];
    expect(parent(inside, "a")).toBe("s");
    expect(list(inside)).toEqual([["g", ["b", ["s", ["a"]]]]]);
  });

  it("breaks a ring between what one thing says and where another lies", () => {
    // The big section says it is in the small one, which lies inside it.
    const ring: Item[] = [section("big", 0, 0, 800, 800, { in: "small" }), section("small", 100, 100, 200, 200)];
    const holders = holdersOf(ring, none);
    expect(holders.get("big")).toBe("small");
    expect(holders.get("small")).toBe(null);
  });
});

describe("a connector", () => {
  const joined: Item[] = [...board, note("b", 200, 200), arrow("line", "a", "b"), arrow("across", "a", "out"), arrow("free", "a", { x: 300, y: 300 })];

  it("attached at both ends is in the innermost thing that holds both of them", () => {
    expect(parent(joined, "line")).toBe("s");
    expect(parent(joined, "across")).toBe(null);
  });

  it("stays there when one of its ends hangs over an edge", () => {
    const stated = settled(joined, none);
    const nudged = move(stated, "b", 150, 0);
    expect(parent(nudged, "b")).toBe("s");
    expect(parent(nudged, "line")).toBe("s");
    expect(said(nudged, "line")).toBeUndefined();
  });

  it("follows its ends when one of them changes hands", () => {
    const stated = settled(joined, none);
    const moved = putIn(stated, new Set(["b"]), "t", none);
    expect(parent(moved, "line")).toBe(null);
    expect(parent(putIn(moved, new Set(["a"]), "t", none), "line")).toBe("t");
  });

  it("with a loose end says what it is in, like anything else", () => {
    const stated = settled(joined, none);
    expect(said(stated, "free")).toBe("s");
    expect(parent(move(stated, "free", 0, 0), "free")).toBe("s");
  });

  it("counts an end that a screen holds as in that screen", () => {
    const paged: Item[] = [section("s", 0, 0, 2000, 2000), frame("f", 100, 100, 500, 500, { page: true }), { id: "one", type: "component", parent: "f", x: 0, y: 0, component: "button" }, { id: "two", type: "component", parent: "f", x: 0, y: 0, component: "button" }, note("n", 900, 900), arrow("in", "one", "two"), arrow("half", "one", "n")];
    expect(parent(paged, "in")).toBe("f");
    expect(parent(paged, "half")).toBe("s");
  });
});

describe("the first change to a board", () => {
  it("makes every loose thing say what it is in, as it is then", () => {
    const stated = settled(board, none);
    expect(stated.map((item) => item.in)).toEqual([null, null, "s", null]);
    expect(settled(stated, none)).toBe(stated);
    expect(list(stated)).toEqual(list(board));
  });

  it("keeps a thing in what it was in when a change leaves it saying nothing", () => {
    const stated = settled(board, none);
    // A resize builds the thing again from how it was before the drag, which said nothing.
    const made = stated.map((item) => (item.id === "a" ? note("a", 380, 50) : item));
    expect(said(keptIn(made, stated, none), "a")).toBe("s");
  });

  it("places something new by where it lies", () => {
    const stated = settled(board, none);
    const made = keptIn([...stated, note("new", 600, 100), note("far", 3000, 0)], stated, none);
    expect(said(made, "new")).toBe("t");
    expect(said(made, "far")).toBe(null);
  });

  it("keeps a connector where its ends were when one of them is let go", () => {
    const joined = settled([...board, note("b", 200, 200), arrow("line", "a", "b")], none);
    const loose = joined.map((item) => (item.id === "line" ? arrow("line", "a", { x: 2000, y: 2000 }) : item));
    expect(said(keptIn(loose, joined, none), "line")).toBe("s");
  });
});

describe("the file", () => {
  it("says what a thing is in, and nothing for one on the board that lies over no section", () => {
    const written = forFile(settled(board, none), none);
    expect(written.map((item) => ("in" in item ? item.in : "unsaid"))).toEqual(["unsaid", "unsaid", "s", "unsaid"]);
  });

  it("says none for a thing on the board that lies over a section", () => {
    const over = settled(board, none).map((item) => (item.id === "out" ? { ...item, x: 300, y: 300 } : item)) as Item[];
    const written = forFile(over, none);
    expect(written.find((item) => item.id === "out")).toMatchObject({ in: null });
    const text = serializeBoard({ version: 2, name: "B", items: written });
    expect(text).toContain('"in": null');
    expect(text).toContain('"in": "s"');
    const { board: read, problems } = parseBoard(text, "B");
    expect(problems).toEqual([]);
    expect(list(read.items)).toEqual(list(over));
  });

  it("reads a board that says nothing as it always did, and writes it back the same", () => {
    const text = serializeBoard({ version: 2, name: "B", items: board });
    expect(text).not.toContain('"in"');
    expect(serializeBoard(parseBoard(text, "B").board)).toBe(text);
  });

  it("puts right what cannot be, and says so", () => {
    const text = serializeBoard({ version: 2, name: "B", items: [...board.map((item) => (item.id === "a" ? { ...item, in: "gone" } : item.id === "out" ? { ...item, in: "a" } : item)), note("b", 0, 900), arrow("line", "a", "b", { in: "s" })] as Item[] });
    const { board: read, problems } = parseBoard(text, "B");
    expect(problems).toHaveLength(3);
    expect(said(read.items, "a")).toBe(null);
    expect(said(read.items, "out")).toBe(null);
    expect(read.items.find((item) => item.id === "line")).not.toHaveProperty("in");
  });

  it("says none only where a section could be taken to hold the thing: one its top left corner is in", () => {
    const stated = settled(board, none);
    const at = (x: number, y: number) => forFile(stated.map((item) => (item.id === "out" ? { ...item, x, y } : item)) as Item[], none).find((item) => item.id === "out");
    // Its corner is in the section, the rest hangs out.
    expect(at(350, 350)).toHaveProperty("in", null);
    // It lies over the section's edge, and its corner is outside.
    expect(at(-50, -50)).not.toHaveProperty("in");
  });

  it("reads back as it was, whatever was put where", () => {
    let seed = 7;
    const next = (below: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % below;
    };
    for (let round = 0; round < 60; round++) {
      const holders = Array.from({ length: 4 }, (_, index) => (next(2) === 0 ? section(`s${index}`, next(600), next(600), 300 + next(500), 300 + next(500)) : frame(`s${index}`, next(600), next(600), 300 + next(500), 300 + next(500))));
      const notes = Array.from({ length: 8 }, (_, index) => note(`n${index}`, next(1200), next(1200)));
      let items = settled([...holders, ...notes], none);
      // Half of everything is put somewhere it does not lie.
      for (const item of items) if (next(2) === 0) items = putIn(items, new Set([item.id]), next(5) === 0 ? null : `s${next(4)}`, none);
      if (next(2) === 0) items = groupItems(items, [`n${next(4)}`, `n${4 + next(4)}`], "g");
      items = tidyParents(tidyGroups(items));
      const text = serializeBoard({ version: 2, name: "B", items: forFile(items, none) });
      const { board: read, problems } = parseBoard(text, "B");
      expect(problems).toEqual([]);
      expect(list(read.items)).toEqual(list(items));
      expect([...holdersOf(read.items, none)].toSorted()).toEqual([...holdersOf(items, none)].toSorted());
    }
  });

  it("leaves a thing in none when the section it was in is gone", () => {
    const stated = settled(board, none);
    expect(said(tidyParents(stated.filter((item) => item.id !== "s")), "a")).toBe(null);
  });
});

describe("the arrow keys and a typed place", () => {
  const stated = settled(board, none);

  it("change nothing while a thing hangs over the edge", () => {
    const hanging = move(stated, "a", 340, 0);
    expect(parent(hanging, "a")).toBe("s");
    expect(order(hanging)).toBe(order(stated));
    // One step at a time, as the keys go, up to the last step that still touches the section.
    let stepped = stated;
    for (let step = 0; step < 349; step += 1) stepped = move(stepped, "a", 1, 0);
    expect(parent(stepped, "a")).toBe("s");
    expect(parent(move(stepped, "a", 1, 0), "a")).toBe(null);
  });

  it("take a thing out when it is wholly out, onto the board", () => {
    const outside = move(stated, "a", 0, 500);
    expect(parent(outside, "a")).toBe(null);
    expect(said(outside, "a")).toBe(null);
  });

  it("take a thing out into the section that wholly holds it then, on top there", () => {
    const withB = settled([...board, note("b", 600, 100)], none);
    const across = move(withB, "a", 600, 0);
    expect(parent(across, "a")).toBe("t");
    expect(list(across)).toEqual(["out", ["t", ["a", "b"]], "s"]);
  });

  it("take a thing on the board into a section it is moved wholly into", () => {
    const into = move(stated, "out", -400, 100);
    expect(parent(into, "out")).toBe("t");
  });

  it("leave a thing out that lies over a section on purpose", () => {
    const over = stated.map((item) => (item.id === "out" ? { ...item, x: 600, y: 100 } : item)) as Item[];
    expect(parent(over, "out")).toBe(null);
    expect(parent(move(over, "out", 10, 0), "out")).toBe(null);
  });

  it("leave a thing in a section it was put in by hand though it lies elsewhere", () => {
    const far = stated.map((item) => (item.id === "out" ? { ...item, in: "s" } : item)) as Item[];
    expect(parent(move(far, "out", 10, 0), "out")).toBe("s");
  });

  it("carry what a section holds, and take in what it comes to cover", () => {
    const small = settled([section("s", 0, 0, 400, 400), note("a", 50, 50), note("b", 600, 100)], none);
    const moved = move(small, "s", 450, 0);
    expect(moved.find((item) => item.id === "a")).toMatchObject({ x: 500, in: "s" });
    expect(parent(moved, "b")).toBe("s");
    expect(list(moved)).toEqual([["s", ["b", "a"]]]);
  });
});

describe("letting go of a drag", () => {
  const stated = settled([...board, note("b", 600, 100)], none);
  const drag = (items: Item[], id: string, dx: number, dy: number, at: { x: number; y: number }) => dropAt(moveBy(items, items, withCarried(items, [id], none), dx, dy), [id], at, none);

  it("puts a thing in the section under the pointer, on top of what is there", () => {
    const dropped = drag(stated, "a", 600, 0, { x: 700, y: 100 });
    expect(parent(dropped, "a")).toBe("t");
    expect(list(dropped)).toEqual(["out", ["t", ["a", "b"]], "s"]);
  });

  it("goes by the pointer, and not by how much of the thing is over the edge", () => {
    // Most of it is over the next section, and the pointer is still in the first.
    const hanging = drag(stated, "a", 330, 0, { x: 390, y: 100 });
    expect(parent(hanging, "a")).toBe("s");
    // Most of it is still in the first, and the pointer is on the board between the two.
    const between = drag(stated, "a", 320, 0, { x: 450, y: 100 });
    expect(parent(between, "a")).toBe(null);
  });

  it("keeps its place in the order when it stays in what it was in", () => {
    const two = settled([section("s", 0, 0, 400, 400), note("a", 50, 50), note("c", 200, 200)], none);
    const dropped = drag(two, "a", 10, 10, { x: 100, y: 100 });
    expect(order(dropped)).toBe(order(two));
  });

  it("passes over a section too small for it", () => {
    const nested = settled([section("s", 0, 0, 400, 400), section("tiny", 100, 100, 50, 50), note("n", 1000, 0)], none);
    const dropped = drag(nested, "n", -900, 70, { x: 120, y: 120 });
    expect(parent(dropped, "n")).toBe("s");
  });

  it("does not ask how big a thing just taken out of a layout is", () => {
    // The layout had stretched it wider than the section it is let go in.
    const wide = (id: string) => (id === "a" ? { w: 900, h: 40 } : undefined);
    const loose = [...stated.filter((item) => item.id !== "a"), { id: "a", type: "component", component: "button", x: 520, y: 50 } as Item];
    expect(holdersOf(dropAt(loose, ["a"], { x: 560, y: 60 }, wide), wide).get("a") ?? null).toBe(null);
    const dropped = dropAt(loose, ["a"], { x: 560, y: 60 }, wide, false);
    expect(said(dropped, "a")).toBe("t");
  });

  it("puts a section into a section, with what it holds", () => {
    const big = settled([section("big", 0, 0, 2000, 2000), section("s", 3000, 0, 400, 400), note("a", 3050, 50)], none);
    const dropped = drag(big, "s", -2800, 100, { x: 300, y: 200 });
    expect(list(dropped)).toEqual([["big", [["s", ["a"]]]]]);
  });

  it("never puts a thing into itself or into what it holds", () => {
    const nested = settled([section("s", 0, 0, 400, 400), section("in", 50, 50, 200, 200)], none);
    const dropped = drag(nested, "s", 10, 0, { x: 100, y: 100 });
    expect(parent(dropped, "s")).toBe(null);
    expect(parent(dropped, "in")).toBe("s");
  });

  it("keeps what is in a group in the group", () => {
    const grouped = settled([section("s", 0, 0, 400, 400), group("g"), note("a", 1000, 0, { group: "g" }), note("b", 1200, 0, { group: "g" })], none);
    const dropped = drag(grouped, "a", -900, 100, { x: 150, y: 150 });
    expect(parent(dropped, "a")).toBe("g");
    // The whole group goes in as one thing.
    const whole = drag(grouped, "g", -900, 100, { x: 150, y: 150 });
    expect(list(whole)).toEqual([["s", [["g", ["b", "a"]]]]]);
  });
});

describe("a section", () => {
  it("takes in what it wholly covers when it is drawn", () => {
    const drawn = takenIn(settled([section("s", 0, 0, 400, 400), note("a", 50, 50, { in: null }), note("half", 350, 50, { in: null }), note("far", 900, 0)], none), ["s"], none);
    expect(list(drawn)).toEqual(["far", "half", ["s", ["a"]]]);
  });

  it("takes in only what a move or a resize covered, and leaves out what lay over it on purpose", () => {
    const before = settled([section("s", 0, 0, 400, 400), note("on", 50, 50, { in: null }), note("b", 450, 50)], none);
    const wider = before.map((item) => (item.id === "s" ? { ...item, w: 600 } : item)) as Item[];
    const after = takenIn(wider, ["s"], none, before, true);
    expect(parent(after, "b")).toBe("s");
    expect(parent(after, "on")).toBe(null);
  });

  it("lets go of what a resize left wholly outside, to where the section is, and keeps what still touches it", () => {
    const before = settled([section("s", 0, 0, 600, 400), note("a", 50, 50), note("edge", 250, 50), note("b", 450, 50)], none);
    const narrower = before.map((item) => (item.id === "s" ? { ...item, w: 300 } : item)) as Item[];
    const after = takenIn(narrower, ["s"], none, before, true);
    expect(list(after)).toEqual(["b", ["s", ["edge", "a"]]]);
  });

  it("taken away alone leaves what it held where it was, in its place in the order", () => {
    const stated = settled([note("under", 900, 0), section("s", 0, 0, 400, 400), note("a", 50, 50), note("b", 200, 200), note("over", 1200, 0)], none);
    const freed = dissolve(stated, new Set(["s"]), none).filter((item) => item.id !== "s");
    expect(list(freed)).toEqual(["over", "b", "a", "under"]);
    expect(freed.find((item) => item.id === "a")).toMatchObject({ x: 50, y: 50, in: null });
  });

  it("goes with all it holds when it is moved, copied or deleted", () => {
    const stated: Item[] = [section("s", 0, 0, 400, 400), section("in", 50, 50, 200, 200, { in: "s" }), note("a", 2000, 2000, { in: "in" }), note("out", 60, 60, { in: null })];
    expect([...withCarried(stated, ["s"], none)].toSorted()).toEqual(["a", "in", "s"]);
  });
});

describe("new things", () => {
  const stated = settled([...board, note("b", 100, 250)], none);

  it("go on top of the section they are put down in", () => {
    const made = note("new", 600, 100);
    const next = addIn(stated, [made], landingFor(stated, [], { x: 600, y: 100, w: 100, h: 100 }, none, true), none);
    expect(list(next)).toEqual(["out", ["t", ["new"]], ["s", ["b", "a"]]]);
  });

  it("go just above the selected layer, in what that is in", () => {
    const made = note("new", 250, 250);
    const next = addIn(stated, [made], landingFor(stated, ["a"], { x: 250, y: 250, w: 100, h: 100 }, none, false), none);
    expect(list(next)).toEqual(["out", "t", ["s", ["b", "new", "a"]]]);
  });

  it("go where they land when that is not in what the selected layer is in", () => {
    const made = note("new", 600, 100);
    const next = addIn(stated, [made], landingFor(stated, ["a"], { x: 600, y: 100, w: 100, h: 100 }, none, false), none);
    expect(parent(next, "new")).toBe("t");
  });

  it("copied with a section stay in the copy of it", () => {
    const { copies } = cloneWithIds(stated.filter((item) => ["s", "a", "b"].includes(item.id)), new Set(stated.map((item) => item.id)), 1000, 1000);
    const copy = copies.find((item) => item.type === "section") as Item;
    expect(copies.filter((item) => item.type === "note").map((item) => item.in)).toEqual([copy.id, copy.id]);
  });
});

describe("a group", () => {
  it("is in the section its front member was in, and its members are straight in it", () => {
    const stated = settled([section("s", 0, 0, 400, 400), note("a", 50, 50), note("b", 200, 200)], none);
    const grouped = groupItems(stated, ["a", "b"], "g");
    expect(list(grouped)).toEqual([["s", [["g", ["b", "a"]]]]]);
    expect(grouped.find((item) => item.id === "g")).toMatchObject({ in: "s" });
    expect(said(grouped, "a")).toBe(null);
    // Taken apart, they are in the section again.
    const apart = ungroupItems(grouped, "g");
    expect(list(apart)).toEqual([["s", ["b", "a"]]]);
    expect(said(apart, "a")).toBe("s");
  });

  it("left with one thing in it hands that thing to the section it was in", () => {
    const stated = settled([section("s", 0, 0, 400, 400), note("a", 50, 50), note("b", 200, 200)], none);
    const grouped = groupItems(stated, ["a", "b"], "g");
    const one = tidyGroups(grouped.filter((item) => item.id !== "b"));
    expect(list(one)).toEqual([["s", ["a"]]]);
    expect(said(one, "a")).toBe("s");
  });
});

describe("a theme", () => {
  const themes = [{ name: "light", selector: ".light" }, { name: "dark", selector: ".dark" }] as never[];
  it("is that of the nearest section a thing is in that names one, wherever it lies", () => {
    const stated: Item[] = [section("s", 0, 0, 400, 400, { theme: "dark" } as Partial<Item>), note("in", 2000, 2000, { in: "s" }), note("over", 50, 50, { in: null })];
    const themeOf = themeFinder(stated, themes, themes[0], none);
    expect(themeOf(stated[1] as BoxItem)).toBe(themes[1]);
    expect(themeOf(stated[2] as BoxItem)).toBe(themes[0]);
  });
});
