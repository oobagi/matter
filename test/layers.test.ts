import { describe, expect, it } from "vitest";
import { boundsOf } from "../src/client/app/items.ts";
import { canDropLayers, dropLayers, dropTargetAt, holdersAbove, layerName, layerRows, layerTree, layerWords, looseTargetAt, renameLayer, shownTree, stepLayers, stillView, type Layer } from "../src/client/app/layers.ts";
import type { BoxItem, Item } from "../src/shared/board.ts";
import type { DefinitionInfo } from "../src/shared/definitions.ts";
import { contains } from "../src/shared/geometry.ts";

const none = () => undefined;
const note = (id: string, x: number, y: number, text = ""): Item => ({ id, type: "note", x, y, w: 100, h: 100, color: "yellow", text });
const frame = (id: string, x: number, y: number, w: number, h: number): Item => ({ id, type: "frame", x, y, w, h, title: id.toUpperCase() });
const section = (id: string, x: number, y: number, w: number, h: number): Item => ({ id, type: "section", x, y, w, h, color: "gray", title: id.toUpperCase() });

/** A tree as nested ids, which is all most of these read. */
const ids = (tree: readonly Layer[]): unknown[] => tree.map((node) => (node.children.length > 0 ? [node.item.id, ids(node.children)] : node.item.id));
const box = (items: readonly Item[], id: string) => boundsOf(items.find((item) => item.id === id) as BoxItem, none);
const parentOf = (items: readonly Item[], id: string) => layerRows(layerTree(items, none)).find((row) => row.item.id === id)?.parent;

// A section holding a frame holding two notes, a note loose in the section, and a note and an arrow out on the board.
const board: Item[] = [
  section("s", 0, 0, 1000, 800),
  frame("f", 100, 100, 500, 500),
  note("a", 150, 150),
  note("b", 300, 150),
  note("loose", 700, 100),
  note("out", 1200, 0),
  { id: "arrow", type: "arrow", from: "out", to: { x: 1500, y: 300 } },
];

describe("what the list goes by", () => {
  const rest = { boardId: "plan", items: board, selection: ["a"], part: null, measured: 1, drawn: 1, dragging: false, overlay: { marquee: null } };
  const moved = [...board];

  it("is the very same object until something in it changes", () => {
    const viewOf = stillView();
    const before = viewOf(rest);
    expect(viewOf({ ...rest })).toBe(before);
    expect(viewOf({ ...rest, measured: 2 })).not.toBe(before);
    expect(viewOf({ ...rest, items: moved }).items).toBe(moved);
  });

  it("stands still while the board is dragged on, and has caught up when that ends", () => {
    const viewOf = stillView();
    const before = viewOf(rest);
    expect(viewOf({ ...rest, items: moved, dragging: true })).toBe(before);
    expect(viewOf({ ...rest, selection: ["b"], overlay: { marquee: { x: 0, y: 0, w: 9, h: 9 } } })).toBe(before);
    expect(viewOf({ ...rest, items: moved, selection: ["b"] })).toMatchObject({ items: moved, selection: ["b"] });
  });

  it("is never that of a board that is no longer open", () => {
    const viewOf = stillView();
    viewOf(rest);
    expect(viewOf({ ...rest, boardId: "other", items: [], dragging: true }).items).toEqual([]);
  });
});

describe("what a thing is in", () => {
  it("is said from the nearest out, as the tree has it", () => {
    expect(holdersAbove(board, "a", none)).toEqual(["f", "s"]);
    expect(holdersAbove(board, "out", none)).toEqual([]);
    expect(holdersAbove(board, "gone", none)).toEqual([]);
  });

  it("goes up through what holds a component by name, and stops at a ring", () => {
    const held = (id: string, parent: string): Item => ({ id, type: "component", x: 0, y: 0, component: "card", parent });
    expect(holdersAbove([...board, held("card", "f"), held("button", "card")], "button", none)).toEqual(["card", "f", "s"]);
    expect(holdersAbove([held("x", "y"), held("y", "x")], "x", none)).toEqual(["y"]);
  });
});

describe("the tree", () => {
  it("puts each thing under the smallest section or frame that wholly holds it", () => {
    expect(ids(layerTree(board, none))).toEqual(["arrow", "out", ["s", ["loose", ["f", ["b", "a"]]]]]);
  });

  it("reads front to back: the later in the file the further forward, whatever kind of thing it is", () => {
    const items: Item[] = [note("n1", 0, 0), frame("f1", 2000, 0, 200, 200), section("s1", 3000, 0, 200, 200), note("n2", 500, 0), frame("f2", 2500, 0, 200, 200), { id: "line", type: "arrow", from: "n1", to: "n2" }, note("n3", 900, 0)];
    expect(ids(layerTree(items, none))).toEqual(["n3", "line", "f2", "n2", "s1", "f1", "n1"]);
  });

  it("leaves out on the board what only partly overlaps a frame", () => {
    const items: Item[] = [frame("f", 0, 0, 300, 300), note("half", 250, 250)];
    expect(ids(layerTree(items, none))).toEqual(["half", "f"]);
  });

  it("holds an arrow whose whole line is inside", () => {
    const items: Item[] = [frame("f", 0, 0, 800, 400), note("a", 50, 50), note("b", 500, 50), { id: "ab", type: "arrow", from: "a", to: "b" }];
    expect(ids(layerTree(items, none))).toEqual([["f", ["ab", "b", "a"]]]);
  });

  it("never lets two frames of one size hold each other", () => {
    const items: Item[] = [frame("f1", 0, 0, 300, 300), frame("f2", 0, 0, 300, 300)];
    expect(ids(layerTree(items, none))).toEqual([["f1", ["f2"]]]);
  });

  it("counts how deep each thing is", () => {
    const depths = Object.fromEntries(layerRows(layerTree(board, none)).map((row) => [row.item.id, row.depth]));
    expect(depths).toEqual({ arrow: 0, out: 0, s: 0, loose: 1, f: 1, b: 2, a: 2 });
  });

  it("leaves out what a folded section or frame holds", () => {
    const rows = layerRows(layerTree(board, none), (id) => id === "f");
    expect(rows.map((row) => row.item.id)).toEqual(["arrow", "out", "s", "loose", "f"]);
  });
});

describe("names", () => {
  const definitions = [{ id: "button", name: "Button" }];

  it("go by what the thing is", () => {
    expect(layerName(frame("f", 0, 0, 10, 10))).toBe("F");
    expect(layerName(note("n", 0, 0, "  Call the bank\nbefore noon"))).toBe("Call the bank");
    expect(layerName(note("n", 0, 0))).toBe("Note");
    expect(layerName({ id: "t", type: "text", x: 0, y: 0, size: "medium", text: "" })).toBe("Text");
    expect(layerName({ id: "i", type: "image", x: 0, y: 0, src: "assets/team%20photo.png" })).toBe("team photo.png");
    expect(layerName({ id: "i", type: "image", x: 0, y: 0, src: "https://example.com/a/hero.jpg?w=2" })).toBe("hero.jpg");
    expect(layerName({ id: "i", type: "image", x: 0, y: 0, w: 10, h: 10 })).toBe("Image");
    expect(layerName({ id: "c", type: "component", x: 0, y: 0, component: "button" }, definitions)).toBe("Button");
    expect(layerName({ id: "c", type: "component", x: 0, y: 0, component: "button", state: "Disabled" }, definitions)).toBe("Button · Disabled");
    expect(layerName({ id: "c", type: "component", x: 0, y: 0, component: "gone" }, definitions)).toBe("gone");
    expect(layerName({ id: "a", type: "arrow", from: "x", to: "y" })).toBe("Connector");
    const joined = [note("n", 0, 0, "Idea"), frame("f", 0, 0, 10, 10)];
    expect(layerName({ id: "a", type: "arrow", from: "n", to: "f" }, [], joined)).toBe("Idea to F");
    expect(layerName({ id: "a", type: "arrow", from: "n", to: { x: 0, y: 0 } }, [], joined)).toBe("Connector from Idea");
    expect(layerName({ id: "a", type: "arrow", from: { x: 0, y: 0 }, to: "f" }, [], joined)).toBe("Connector to F");
    expect(layerName({ id: "a", type: "arrow", name: "Flow", from: "n", to: "f" }, [], joined)).toBe("Flow");
    expect(layerName({ id: "a", type: "arrow", from: "n", to: "f", label: "then\nmore" }, [], joined)).toBe("then");
    expect(layerName({ id: "s", type: "shape", shape: "diamond", x: 0, y: 0, w: 10, h: 10, text: "" })).toBe("Diamond");
    expect(layerName({ id: "s", type: "shape", shape: "diamond", x: 0, y: 0, w: 10, h: 10, text: "Sent?" })).toBe("Sent?");
  });

  it("come with the component's own words, which tell it from the others of its kind", () => {
    const known: Pick<DefinitionInfo, "id" | "controls">[] = [
      { id: "button", controls: { kind: { type: "select" as const, options: ["primary"], value: "primary" }, label: { type: "text" as const, value: "Send quote" } } },
      { id: "item", controls: { note: { type: "text" as const, value: "Two lines" }, title: { type: "text" as const, value: "Inbox" } } },
      { id: "field", controls: { placeholder: { type: "text" as const, value: "Search" }, label: { type: "text" as const, value: "" } } },
      { id: "stack", controls: { gap: { type: "select" as const, options: ["small"], value: "small" } } },
    ];
    const one = (component: string, more: Record<string, unknown> = {}): Item => ({ id: "c", type: "component", x: 0, y: 0, component, ...more });
    // The words it starts with are the words it draws.
    expect(layerWords(one("button"), known)).toBe("Send quote");
    expect(layerWords(one("button", { values: { label: "Call\nnow" } }), known)).toBe("Call");
    // A label, a title or a name comes before any other text of its.
    expect(layerWords(one("item"), known)).toBe("Inbox");
    // With none of those holding anything, the first text that does.
    expect(layerWords(one("field"), known)).toBe("Search");
    expect(layerWords(one("stack"), known)).toBeUndefined();
    expect(layerWords(one("gone"), known)).toBeUndefined();
    // One that was given a name goes by that alone, and one in a state by the state.
    expect(layerWords(one("button", { name: "Primary action" }), known)).toBeUndefined();
    expect(layerWords(one("button", { state: "Disabled" }), known)).toBeUndefined();
    expect(layerWords(note("n", 0, 0, "Words"), known)).toBeUndefined();
  });

  it("go by the name a thing was given", () => {
    expect(layerName({ ...note("n", 0, 0, "Words"), name: "Reminder" })).toBe("Reminder");
  });

  it("are given, changed and taken away again", () => {
    const named = renameLayer(board, "a", "  First  ");
    expect(named.find((item) => item.id === "a")).toMatchObject({ name: "First" });
    const cleared = renameLayer(named, "a", " ");
    expect(cleared.find((item) => item.id === "a")).not.toHaveProperty("name");
    expect(renameLayer(board, "f", "Home").find((item) => item.id === "f")).toMatchObject({ title: "Home" });
    // A frame keeps its title when the new one is empty.
    expect(renameLayer(board, "f", "").find((item) => item.id === "f")).toMatchObject({ title: "F" });
  });
});

describe("dropping a layer", () => {
  const order = (items: readonly Item[]) => items.map((item) => item.id).join(" ");

  it("moves it in front of the one it is dropped above", () => {
    // `a` goes above `b`: later in the file, and nowhere on the board.
    const next = dropLayers(board, new Set(["a"]), { parent: "f", before: "b" }, none);
    expect(ids(layerTree(next, none))).toEqual(["arrow", "out", ["s", ["loose", ["f", ["a", "b"]]]]]);
    expect(box(next, "a")).toEqual(box(board, "a"));
  });

  it("moves it behind the rest when dropped at the bottom", () => {
    const next = dropLayers(board, new Set(["b"]), { parent: "f", before: null }, none);
    expect(ids(layerTree(next, none))).toEqual(["arrow", "out", ["s", ["loose", ["f", ["a", "b"]]]]]);
    const back = dropLayers(next, new Set(["b"]), { parent: "f", before: "a" }, none);
    expect(order(back)).toBe(order(board));
  });

  it("hands back the same list when nothing changes", () => {
    expect(dropLayers(board, new Set(["b"]), { parent: "f", before: "a" }, none)).toBe(board);
  });

  it("puts it into a frame, and leaves it where it is drawn", () => {
    const next = dropLayers(board, new Set(["out"]), { parent: "f", before: "b" }, none);
    expect(parentOf(next, "out")).toBe("f");
    expect(next.find((item) => item.id === "out")).toMatchObject({ in: "f" });
    expect(box(next, "out")).toEqual(box(board, "out"));
    expect(contains(box(next, "f"), box(next, "out"))).toBe(false);
    expect(ids(layerTree(next, none))).toEqual(["arrow", ["s", ["loose", ["f", ["out", "b", "a"]]]]]);
  });

  it("takes it out of a frame, into the section around it, and leaves it where it is drawn", () => {
    const next = dropLayers(board, new Set(["a"]), { parent: "s", before: "loose" }, none);
    expect(parentOf(next, "a")).toBe("s");
    expect(box(next, "a")).toEqual(box(board, "a"));
    expect(contains(box(next, "f"), box(next, "a"))).toBe(true);
  });

  it("takes it out onto the board, and leaves it where it is drawn", () => {
    const next = dropLayers(board, new Set(["a"]), { parent: null, before: "out" }, none);
    expect(parentOf(next, "a")).toBe(null);
    expect(next.find((item) => item.id === "a")).toMatchObject({ in: null });
    expect(box(next, "a")).toEqual(box(board, "a"));
    expect(ids(layerTree(next, none))[1]).toBe("a");
  });

  it("moves nothing on the board, whatever is dropped where", () => {
    for (const [id, parent] of [["out", "s"], ["loose", "f"], ["f", null], ["b", null], ["arrow", "f"]] as const) {
      const next = dropLayers(board, new Set([id]), { parent, before: null }, none);
      expect(next).not.toBe(board);
      for (const item of board) if (item.type !== "arrow") expect(box(next, item.id)).toEqual(box(board, item.id));
      expect(next.find((item) => item.id === "arrow")).toMatchObject({ from: "out", to: { x: 1500, y: 300 } });
    }
  });

  it("carries what a frame holds", () => {
    const next = dropLayers(board, new Set(["f"]), { parent: null, before: null }, none);
    expect(parentOf(next, "f")).toBe(null);
    expect(parentOf(next, "a")).toBe("f");
    expect(box(next, "a").x - box(next, "f").x).toBe(50);
  });

  it("moves several at once, and keeps their order", () => {
    const next = dropLayers(board, new Set(["a", "b"]), { parent: "s", before: "loose" }, none);
    expect(ids(layerTree(next, none))).toEqual(["arrow", "out", ["s", ["b", "a", "loose", "f"]]]);
    expect(box(next, "a")).not.toEqual(box(next, "b"));
  });

  it("moves only the frame when what it holds is dragged along with it", () => {
    const next = dropLayers(board, new Set(["f", "a"]), { parent: null, before: null }, none);
    expect(parentOf(next, "a")).toBe("f");
  });

  it("refuses what cannot be", () => {
    // Into itself, or into something it holds.
    expect(canDropLayers(board, new Set(["s"]), { parent: "f", before: null }, none)).toBe(false);
    expect(canDropLayers(board, new Set(["f"]), { parent: "f", before: null }, none)).toBe(false);
    // Into something that is not a section or a frame.
    expect(canDropLayers(board, new Set(["out"]), { parent: "a", before: null }, none)).toBe(false);
    // Something larger than where it is going goes in all the same: the list never asks how large a thing is.
    expect(canDropLayers([...board, frame("big", 3000, 0, 900, 900)], new Set(["big"]), { parent: "f", before: null }, none)).toBe(true);
    // A connector attached at both ends is where its ends are. One with a loose end goes where it is put.
    const joined: Item[] = [...board, { id: "joined", type: "arrow", from: "a", to: "b" }];
    expect(parentOf(joined, "joined")).toBe("f");
    expect(canDropLayers(joined, new Set(["joined"]), { parent: "s", before: null }, none)).toBe(false);
    expect(canDropLayers(joined, new Set(["joined"]), { parent: "f", before: "a" }, none)).toBe(true);
    expect(canDropLayers(board, new Set(["arrow"]), { parent: "f", before: null }, none)).toBe(true);
    expect(canDropLayers(board, new Set(["out"]), { parent: "f", before: null }, none)).toBe(true);
    expect(dropLayers(board, new Set(["s"]), { parent: "f", before: null }, none)).toBe(board);
  });
});

describe("the order of layers", () => {
  const order = (items: readonly Item[]) => items.map((item) => item.id).join(" ");
  const apart: Item[] = [section("back", 0, 0, 300, 300), note("n", 1000, 0), frame("screen", 2000, 0, 300, 300), { id: "line", type: "arrow", from: "n", to: { x: 1500, y: 600 } }];

  it("lets a section be put in front of a note, and a note in front of a connector", () => {
    expect(ids(layerTree(apart, none))).toEqual(["line", "screen", "n", "back"]);
    const front = dropLayers(apart, new Set(["back"]), { parent: null, before: "line" }, none);
    expect(ids(layerTree(front, none))).toEqual(["back", "line", "screen", "n"]);
    const over = dropLayers(apart, new Set(["n"]), { parent: null, before: "line" }, none);
    expect(ids(layerTree(over, none))).toEqual(["n", "line", "screen", "back"]);
  });

  it("moves a connector among the things it is with", () => {
    const under = dropLayers(apart, new Set(["line"]), { parent: null, before: null }, none);
    expect(ids(layerTree(under, none))).toEqual(["screen", "n", "back", "line"]);
    expect(order(under)).toBe("line back n screen");
  });

  it("steps one forward or backward at a time, among the things in the same place", () => {
    expect(order(stepLayers(apart, new Set(["back"]), "forward", none))).toBe("n back screen line");
    expect(order(stepLayers(apart, new Set(["line"]), "backward", none))).toBe("back n line screen");
    // At the front already, or at the back: nothing to do.
    expect(stepLayers(apart, new Set(["line"]), "forward", none)).toBe(apart);
    expect(stepLayers(apart, new Set(["back"]), "backward", none)).toBe(apart);
    // In a frame it steps past what the frame holds, and never out of it.
    expect(order(stepLayers(board, new Set(["a"]), "forward", none))).toBe("s f b a loose out arrow");
    expect(stepLayers(board, new Set(["b"]), "forward", none)).toBe(board);
  });

  it("steps several together, and keeps them in their order", () => {
    expect(order(stepLayers(apart, new Set(["back", "n"]), "forward", none))).toBe("screen back n line");
    expect(order(stepLayers(apart, new Set(["screen", "line"]), "backward", none))).toBe("back screen line n");
    // Two that are apart each step past the one in front of them.
    expect(order(stepLayers(apart, new Set(["back", "screen"]), "forward", none))).toBe("n back line screen");
  });
});

describe("where a pointer lets go", () => {
  // arrow, out, s, loose, f, b, a
  const rows = layerRows(layerTree(board, none));
  const at = (id: string) => rows.findIndex((row) => row.item.id === id);

  it("is above a row over its top half", () => {
    expect(dropTargetAt(rows, at("out"), 0.2, 0)).toMatchObject({ drop: { parent: null, before: "out" }, edge: "above", depth: 0 });
    expect(dropTargetAt(rows, at("b"), 0.2, 2)).toMatchObject({ drop: { parent: "f", before: "b" }, edge: "above", depth: 2 });
  });

  it("is under a row over its bottom half", () => {
    expect(dropTargetAt(rows, at("b"), 0.8, 2)).toMatchObject({ drop: { parent: "f", before: "a" }, edge: "below", depth: 2 });
    expect(dropTargetAt(rows, at("arrow"), 0.8, 0)).toMatchObject({ drop: { parent: null, before: "out" }, edge: "below" });
  });

  it("is inside a section or a frame over its middle", () => {
    expect(dropTargetAt(rows, at("f"), 0.5, 1)).toMatchObject({ drop: { parent: "f", before: "b" }, edge: "into", depth: 2 });
    const folded = layerRows(layerTree(board, none), (id) => id === "f");
    expect(dropTargetAt(folded, at("f"), 0.5, 1)).toMatchObject({ drop: { parent: "f", before: "b" }, edge: "into" });
  });

  it("is the top of what an open frame holds, under its row", () => {
    expect(dropTargetAt(rows, at("f"), 0.9, 1)).toMatchObject({ drop: { parent: "f", before: "b" }, edge: "below", depth: 2 });
  });

  it("goes out a level for each indent the pointer is short of, under the last thing held", () => {
    expect(dropTargetAt(rows, at("a"), 0.8, 2)).toMatchObject({ drop: { parent: "f", before: null }, depth: 2 });
    expect(dropTargetAt(rows, at("a"), 0.8, 1)).toMatchObject({ drop: { parent: "s", before: null }, depth: 1 });
    expect(dropTargetAt(rows, at("a"), 0.8, 0)).toMatchObject({ drop: { parent: null, before: null }, depth: 0 });
  });

  it("stays in when the next row is in there too", () => {
    expect(dropTargetAt(rows, at("loose"), 0.8, 0)).toMatchObject({ drop: { parent: "s", before: "f" }, depth: 1 });
  });

  it("is nothing where there is no row", () => {
    expect(dropTargetAt(rows, 99, 0.5, 0)).toBeUndefined();
  });
});

describe("pages and components that take others", () => {
  const component = (id: string, parent?: string, slot?: string): Item => ({ id, type: "component", ...(parent ? { parent } : {}), ...(slot ? { slot } : {}), x: 900, y: 0, component: id.startsWith("stack") || id.startsWith("card") ? "stack" : "button" });
  // A page with a note floating over it, and in it a stack of two buttons and a card. A button and a note are out on the board.
  const page: Item = { id: "page", type: "frame", x: 0, y: 0, w: 600, h: 400, title: "Home", page: true };
  const items: Item[] = [page, component("stack", "page"), component("one", "stack"), component("two", "stack"), component("card", "page"), note("float", 20, 20), component("free"), note("out", 900, 300)];
  // A page, and anything named a stack or a card, takes components.
  const takes = (item: Item) => (item.type === "frame" && item.page === true) || (item.type === "component" && item.component === "stack");
  const seen = (id: string) => ({ stack: { x: 0, y: 0, w: 600, h: 60 }, one: { x: 0, y: 0, w: 80, h: 40 }, two: { x: 90, y: 0, w: 80, h: 40 }, card: { x: 0, y: 70, w: 600, h: 100 }, free: { w: 80, h: 40 } })[id];
  const tree = () => layerTree(items, seen, takes);
  const order = (list: readonly Item[], parent: string) => list.filter((item) => item.type === "component" && item.parent === parent).map((item) => item.id);

  it("list what is held by name under what holds it, in its own order, below what floats there", () => {
    // On the board itself the later in the file is the further forward, so the note comes before the button.
    expect(ids(tree())).toEqual(["out", "free", ["page", ["float", ["stack", ["one", "two"]], "card"]]]);
    const rows = layerRows(tree());
    expect(rows.find((row) => row.item.id === "two")).toMatchObject({ parent: "stack", depth: 2 });
    expect(rows.filter((row) => row.takes).map((row) => row.item.id)).toEqual(["page", "stack", "card"]);
  });

  it("hold a thing by name even when it is drawn somewhere else", () => {
    const elsewhere = (id: string) => (id === "one" ? { x: 5000, y: 5000, w: 80, h: 40 } : seen(id));
    expect(layerRows(layerTree(items, elsewhere, takes)).find((row) => row.item.id === "one")?.parent).toBe("stack");
  });

  it("take a component dropped on them last, and one dropped above another before it", () => {
    const last = dropLayers(items, new Set(["free"]), { parent: "stack", before: null }, seen, takes);
    expect(order(last, "stack")).toEqual(["one", "two", "free"]);
    expect(last.find((item) => item.id === "free")).not.toHaveProperty("w");
    const first = dropLayers(items, new Set(["free"]), { parent: "stack", before: "one" }, seen, takes);
    expect(order(first, "stack")).toEqual(["free", "one", "two"]);
  });

  it("leave a component loose that is let go among what floats over them", () => {
    // Above the note that floats over the page: it floats there too, in front of the note.
    const floats = dropLayers(items, new Set(["free"]), { parent: "page", before: "float" }, seen, takes);
    expect(order(floats, "page")).toEqual(["stack", "card"]);
    expect(floats.find((item) => item.id === "free")).not.toHaveProperty("parent");
    expect(ids(layerTree(floats, seen, takes))).toEqual(["out", ["page", ["free", "float", ["stack", ["one", "two"]], "card"]]]);
    // One the page's layout held stays where it is drawn, and is no longer in the layout.
    const freed = dropLayers(items, new Set(["card"]), { parent: "page", before: "float" }, seen, takes);
    expect(order(freed, "page")).toEqual(["stack"]);
    expect(freed.find((item) => item.id === "card")).toMatchObject({ x: 0, y: 70 });
    expect(freed.find((item) => item.id === "card")).not.toHaveProperty("parent");
    expect(ids(layerTree(freed, seen, takes))).toEqual(["out", "free", ["page", ["card", "float", ["stack", ["one", "two"]]]]]);
    // Under the last of them it goes into the layout, as it does on the page's own row.
    expect(order(dropLayers(items, new Set(["free"]), { parent: "page", before: "stack" }, seen, takes), "page")).toEqual(["free", "stack", "card"]);
  });

  it("keep what stays loose out of their layout: among what is held, it goes just above the first of them", () => {
    const rows = layerRows(tree());
    const at = (id: string) => rows.findIndex((row) => row.item.id === id);
    const first = { drop: { parent: "page", before: "stack" }, row: at("stack"), edge: "above", depth: 1 };
    // Between two held rows, under the last one, on one, and inside one that holds others.
    expect(looseTargetAt(rows, dropTargetAt(rows, at("card"), 0.1, 1)!)).toEqual(first);
    expect(looseTargetAt(rows, dropTargetAt(rows, at("card"), 0.9, 1)!)).toEqual(first);
    expect(looseTargetAt(rows, dropTargetAt(rows, at("stack"), 0.5, 2)!)).toEqual(first);
    expect(looseTargetAt(rows, dropTargetAt(rows, at("two"), 0.9, 2)!)).toEqual(first);
    // Among what floats it is left alone, and so is the page's own row.
    const above = dropTargetAt(rows, at("float"), 0.1, 1)!;
    expect(looseTargetAt(rows, above)).toBe(above);
    const into = dropTargetAt(rows, at("page"), 0.5, 1)!;
    expect(looseTargetAt(rows, into)).toBe(into);
    // Out on the board nothing is held.
    const out = dropTargetAt(rows, at("out"), 0.1, 0)!;
    expect(looseTargetAt(rows, out)).toBe(out);
    // The place it names is the end of what floats over the page.
    const dropped = dropLayers(items, new Set(["out"]), first.drop, seen, takes);
    expect(ids(layerTree(dropped, seen, takes))).toEqual(["free", ["page", ["float", "out", ["stack", ["one", "two"]], "card"]]]);
  });

  it("move a component among the others, and bring along what it holds", () => {
    const moved = dropLayers(items, new Set(["card"]), { parent: "page", before: "stack" }, seen, takes);
    expect(order(moved, "page")).toEqual(["card", "stack"]);
    const nested = dropLayers(items, new Set(["stack"]), { parent: "card", before: null }, seen, takes);
    expect(order(nested, "card")).toEqual(["stack"]);
    expect(order(nested, "stack")).toEqual(["one", "two"]);
    // What it holds comes right after it in the file.
    expect(nested.map((item) => item.id).join()).toContain("stack,one,two");
  });

  it("keep the slot of the one a thing is dropped beside", () => {
    const withFooter = items.map((item) => (item.id === "two" ? { ...item, slot: "footer" } : item)) as Item[];
    const dropped = dropLayers(withFooter, new Set(["free"]), { parent: "stack", before: "two" }, seen, takes);
    expect(dropped.find((item) => item.id === "free")).toMatchObject({ parent: "stack", slot: "footer" });
    expect(dropLayers(withFooter, new Set(["free"]), { parent: "stack", before: "one" }, seen, takes).find((item) => item.id === "free")).not.toHaveProperty("slot");
  });

  it("let a component out onto the board, where it was drawn", () => {
    const out = dropLayers(items, new Set(["two"]), { parent: null, before: null }, seen, takes);
    const two = out.find((item) => item.id === "two");
    expect(two).not.toHaveProperty("parent");
    expect(two).toMatchObject({ x: seen("two")?.x, y: seen("two")?.y, in: null });
    expect(order(out, "stack")).toEqual(["one"]);
  });

  it("refuse what cannot be", () => {
    // A note is not put into a component, and nothing but components goes in by name.
    expect(canDropLayers(items, new Set(["out"]), { parent: "stack", before: null }, seen, takes)).toBe(false);
    expect(canDropLayers(items, new Set(["free", "out"]), { parent: "page", before: null }, seen, takes)).toBe(false);
    // A note does float over a page, as over any frame.
    expect(canDropLayers(items, new Set(["out"]), { parent: "page", before: null }, seen, takes)).toBe(true);
    // Nothing goes into itself, into what it holds, or into a component that takes nothing.
    expect(canDropLayers(items, new Set(["stack"]), { parent: "stack", before: null }, seen, takes)).toBe(false);
    expect(canDropLayers(items, new Set(["page"]), { parent: "stack", before: null }, seen, takes)).toBe(false);
    expect(canDropLayers(items, new Set(["free"]), { parent: "one", before: null }, seen, takes)).toBe(false);
    expect(dropLayers(items, new Set(["free"]), { parent: "one", before: null }, seen, takes)).toBe(items);
  });

  it("are gone into over the middle of their row, after the last thing in them", () => {
    const rows = layerRows(tree());
    const at = (id: string) => rows.findIndex((row) => row.item.id === id);
    expect(dropTargetAt(rows, at("stack"), 0.5, 2)).toMatchObject({ drop: { parent: "stack", before: null }, edge: "into" });
    expect(dropTargetAt(rows, at("card"), 0.5, 2)).toMatchObject({ drop: { parent: "card", before: null }, edge: "into" });
    // A button takes nothing, so its middle is only above or below it.
    expect(dropTargetAt(rows, at("one"), 0.4, 3)).toMatchObject({ drop: { parent: "stack", before: "one" }, edge: "above" });
  });
});

describe("a screen's own layout", () => {
  const takes = (item: Item) => item.type === "component" && item.component === "stack";
  const part = (id: string, parent: string, component = "button"): Item => ({ id, type: "component", parent, x: 0, y: 0, component });
  const screen: Item[] = [{ ...frame("f", 0, 0, 400, 300), page: true } as Item, part("body", "f", "stack"), part("row", "body", "stack"), part("save", "row"), part("title", "body")];

  it("has no row: what it holds is listed as the screen's", () => {
    const tree = layerTree(screen, none, takes);
    expect(ids(tree)).toEqual([["f", [["body", [["row", ["save"]], "title"]]]]]);
    const shown = shownTree(tree, () => "body");
    expect(ids(shown)).toEqual([["f", [["row", ["save"]], "title"]]]);
    const rows = layerRows(shown);
    expect(rows.map((row) => [row.item.id, row.depth, row.parent])).toEqual([
      ["f", 0, null],
      ["row", 1, "f"],
      ["save", 2, "row"],
      ["title", 1, "f"],
    ]);
  });

  it("stays in the list when the screen has no layout of its own", () => {
    const tree = layerTree(screen, none, takes);
    expect(ids(shownTree(tree, () => undefined))).toEqual(ids(tree));
  });

  it("names a live layout component by the way it lays out", () => {
    const layout = { component: "stack", direction: { control: "direction", row: "row", column: "column" } };
    const known = [{ id: "stack", name: "Stack", controls: { direction: { type: "select" as const, options: ["row", "column"], value: "column" } } }];
    const stack = (extra: object = {}): Item => ({ id: "s", type: "component", x: 0, y: 0, component: "stack", ...extra }) as Item;
    expect(layerName(stack(), known, [], layout)).toBe("Column");
    expect(layerName(stack({ values: { direction: "row" } }), known, [], layout)).toBe("Row");
    // In one of its states it is the component as its file shows it, and goes by its name.
    expect(layerName(stack({ state: "Wide" }), known, [], layout)).toBe("Stack · Wide");
    expect(layerName(stack({ name: "Header" }), known, [], layout)).toBe("Header");
    expect(layerName(stack(), known)).toBe("Stack");
  });
});
