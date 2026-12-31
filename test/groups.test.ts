import { describe, expect, it } from "vitest";
import { alignItems, boundsOfAll, cloneWithIds, groupInPlace, holdersOf, moveBy, paintOrder, resizeItems, resizeStart, withCarried } from "../src/client/app/items.ts";
import { canDropLayers, dropLayers, layerName, layerTree, type Layer } from "../src/client/app/layers.ts";
import { parseBoard, serializeBoard, tidyGroups, type Item } from "../src/shared/board.ts";
import { groupable, groupAround, groupIn, groupItems, groupPath, groupPick, groupsOf, insideGroup, membersOf, pickAtLevel, pickerAtLevel, ungroupItems, withMembers } from "../src/shared/groups.ts";

const none = () => undefined;
const note = (id: string, x: number, y: number, group?: string): Item => ({ id, type: "note", x, y, w: 100, h: 100, color: "yellow", text: id, ...(group ? { group } : {}) });
const section = (id: string, x: number, y: number, w: number, h: number, group?: string): Item => ({ id, type: "section", x, y, w, h, color: "gray", title: id.toUpperCase(), ...(group ? { group } : {}) });
const group = (id: string, outer?: string): Item => ({ id, type: "group", ...(outer ? { group: outer } : {}) });
const ids = (items: readonly Item[]) => items.map((item) => item.id);
const tree = (layers: readonly Layer[]): unknown[] => layers.map((node) => (node.children.length > 0 ? [node.item.id, tree(node.children)] : node.item.id));

// Two notes in a group, that group and a third note in another, and one note on its own.
const nested: Item[] = [note("out", 900, 0), group("g"), group("h", "g"), note("a", 0, 0, "h"), note("b", 200, 0, "h"), note("c", 400, 0, "g")];

describe("what is in a group", () => {
  it("is read from each thing's own line", () => {
    expect(groupsOf(nested, "a")).toEqual(["h", "g"]);
    // A change leaves another list, and the answer is for the list that is asked about.
    const out = nested.map((item) => (item.id === "h" ? group("h") : item));
    expect(groupsOf(out, "a")).toEqual(["h"]);
    expect(groupsOf(nested, "a")).toEqual(["h", "g"]);
    expect(groupPath(nested, "a")).toEqual(["g", "h", "a"]);
    expect(groupPath(nested, "out")).toEqual(["out"]);
    expect(ids(membersOf(nested, "g"))).toEqual(["h", "c"]);
    expect([...insideGroup(nested, "g")].toSorted()).toEqual(["a", "b", "c", "h"]);
    expect([...withMembers(nested, ["g", "out"])].toSorted()).toEqual(["a", "b", "c", "g", "h", "out"]);
    expect([...withMembers(nested, ["a"])]).toEqual(["a"]);
  });

  it("says which group the person is in", () => {
    expect(groupAround(nested, ["a", "b"])).toBe("h");
    expect(groupAround(nested, ["h", "c"])).toBe("g");
    expect(groupAround(nested, ["a", "c"])).toBeUndefined();
    expect(groupAround(nested, ["g"])).toBeUndefined();
    expect(groupAround(nested, [])).toBeUndefined();
    // Something a screen holds counts by the screen.
    const held: Item[] = [group("g"), { id: "f", type: "frame", x: 0, y: 0, w: 400, h: 400, title: "F", group: "g" }, note("n", 600, 0, "g"), { id: "button", type: "component", parent: "f", x: 0, y: 0, component: "button" }];
    expect(groupIn(held, ["button"])).toBe("g");
    expect(groupAround(held, ["button"])).toBeUndefined();
  });
});

describe("a press on something in a group", () => {
  it("picks the outermost group first", () => {
    expect(groupPick(nested, [], "a", "click")).toEqual({ id: "g", stays: true });
    expect(groupPick(nested, ["out"], "a", "click")).toEqual({ id: "g", stays: true });
    expect(groupPick(nested, ["g"], "a", "click")).toEqual({ id: "g", stays: true });
  });

  it("picks at the level the person is in", () => {
    // In the outer group, the inner one is one thing.
    expect(groupPick(nested, ["c"], "a", "click")).toEqual({ id: "h", stays: true });
    expect(groupPick(nested, ["h"], "c", "click")).toEqual({ id: "c", stays: false });
    // In the inner group, the things in it are picked themselves.
    expect(groupPick(nested, ["a"], "b", "click")).toEqual({ id: "b", stays: false });
    expect(groupPick(nested, ["a"], "a", "click")).toEqual({ id: "a", stays: false });
  });

  it("goes on into something that is in no group", () => {
    expect(groupPick(nested, [], "out", "click")).toEqual({ id: "out", stays: false });
    expect(groupPick(nested, ["a"], "out", "drill")).toEqual({ id: "out", stays: false });
  });

  it("goes in one level on a double click, and only then into the thing", () => {
    expect(groupPick(nested, ["g"], "a", "drill")).toEqual({ id: "h", stays: true });
    expect(groupPick(nested, ["h"], "a", "drill")).toEqual({ id: "a", stays: true });
    expect(groupPick(nested, ["a"], "a", "drill")).toEqual({ id: "a", stays: false });
    expect(groupPick(nested, ["g"], "c", "drill")).toEqual({ id: "c", stays: true });
  });

  it("picks what a box drawn across it would: the outermost group, or what is in the group the box began in", () => {
    expect(pickAtLevel(nested, "a", undefined)).toBe("g");
    expect(pickAtLevel(nested, "out", undefined)).toBe("out");
    expect(pickAtLevel(nested, "a", "g")).toBe("h");
    expect(pickAtLevel(nested, "c", "g")).toBe("c");
    expect(pickAtLevel(nested, "a", "h")).toBe("a");
    expect(pickAtLevel(nested, "c", "h")).toBeUndefined();
    expect(pickAtLevel(nested, "out", "g")).toBeUndefined();
  });

  it("picks the same for one thing after another as for each alone", () => {
    for (const level of [undefined, "g", "h"]) {
      const pick = pickerAtLevel(nested, level);
      for (const id of [...ids(nested), ...ids(nested)]) expect(pick(id)).toBe(pickAtLevel(nested, id, level));
    }
  });
});

describe("grouping", () => {
  const loose: Item[] = [note("x", 0, 0), note("a", 200, 0), note("y", 400, 0), note("b", 600, 0), note("z", 800, 0)];

  it("takes two or more loose things at one level", () => {
    expect(ids(groupable(loose, ["b", "a"]) ?? [])).toEqual(["a", "b"]);
    expect(groupable(loose, ["a"])).toBeUndefined();
    expect(groupable(loose, ["a", "gone"])).toBeUndefined();
    expect(groupable(nested, ["a", "c"])).toBeUndefined();
    expect(ids(groupable(nested, ["h", "c"]) ?? [])).toEqual(["h", "c"]);
    expect(ids(groupable(nested, ["g", "out"]) ?? [])).toEqual(["out", "g"]);
    const held: Item[] = [{ id: "f", type: "frame", x: 0, y: 0, w: 400, h: 400, title: "F" }, { id: "one", type: "component", parent: "f", x: 0, y: 0, component: "button" }, { id: "two", type: "component", parent: "f", x: 0, y: 0, component: "button" }];
    expect(groupable(held, ["one", "two"])).toBeUndefined();
  });

  it("puts the group where the one furthest forward was, and keeps their order", () => {
    const made = groupItems(loose, ["b", "a"], "g");
    expect(ids(made)).toEqual(["x", "y", "g", "a", "b", "z"]);
    expect(made.filter((item) => item.group === "g").map((item) => item.id)).toEqual(["a", "b"]);
    expect(groupItems(loose, ["a"], "g")).toBe(loose);
    expect(groupItems(loose, ["a", "b"], "x")).toBe(loose);
  });

  it("makes a group in a group for things that are in one", () => {
    const made = groupItems(nested, ["a", "b"], "inner");
    expect(made.find((item) => item.id === "inner")).toEqual({ id: "inner", type: "group", group: "h" });
    expect(groupPath(made, "a")).toEqual(["g", "h", "inner", "a"]);
  });

  it("is undone by taking the group away, which leaves what was in it where the group was", () => {
    const made = groupItems(loose, ["a", "b"], "g");
    const freed = ungroupItems(made, "g");
    expect(ids(freed)).toEqual(["x", "y", "a", "b", "z"]);
    expect(freed.some((item) => item.group !== undefined)).toBe(false);
    // What was in an inner group is in the outer one.
    const out = ungroupItems(nested, "h");
    expect(out.filter((item) => item.group === "g").map((item) => item.id)).toEqual(["a", "b", "c"]);
    expect(ungroupItems(loose, "a")).toBe(loose);
  });
});

describe("putting groups right", () => {
  it("leaves a board with good groups, or with none, as it is", () => {
    expect(tidyGroups(nested)).toBe(nested);
    const plain = [note("a", 0, 0)];
    expect(tidyGroups(plain)).toBe(plain);
  });

  it("takes away a group left with one thing or none, and the one thing takes its place", () => {
    const one = tidyGroups([group("g"), note("a", 0, 0, "g")]);
    expect(one).toEqual([note("a", 0, 0)]);
    // The inner group goes, its one thing is in the outer group, and that still has two.
    const inner = tidyGroups([group("g"), group("h", "g"), note("a", 0, 0, "h"), note("c", 400, 0, "g")]);
    expect(inner).toEqual([group("g"), note("a", 0, 0, "g"), note("c", 400, 0, "g")]);
    // And one that leaves the outer with one thing takes that away too.
    expect(tidyGroups([group("g"), group("h", "g"), note("a", 0, 0, "h")])).toEqual([note("a", 0, 0)]);
    expect(tidyGroups([group("g")])).toEqual([]);
  });

  it("takes out what cannot be in a group", () => {
    // A group that is not on the board, and a thing that is no group.
    expect(tidyGroups([note("a", 0, 0, "gone"), note("b", 0, 0, "a")])).toEqual([note("a", 0, 0), note("b", 0, 0)]);
    // What a screen holds is laid out by it.
    const held: Item[] = [group("g"), note("a", 0, 0, "g"), note("b", 0, 0, "g"), { id: "f", type: "frame", x: 0, y: 0, w: 400, h: 400, title: "F" }, { id: "c", type: "component", parent: "f", x: 0, y: 0, component: "button", group: "g" }];
    expect(tidyGroups(held).find((item) => item.id === "c")).not.toHaveProperty("group");
    // Two groups each in the other are in neither, and then hold nothing.
    expect(tidyGroups([group("g", "h"), group("h", "g"), note("a", 0, 0)])).toEqual([note("a", 0, 0)]);
  });
});

describe("a board file with groups", () => {
  const file = (items: unknown[]) => JSON.stringify({ version: 2, name: "B", items });

  it("is read and written with each thing saying the group it is in", () => {
    const text = file([
      { id: "g", type: "group", name: "Steps" },
      { id: "a", type: "note", group: "g", x: 0, y: 0, w: 100, h: 100, color: "yellow", text: "a" },
      { id: "b", type: "note", group: "g", x: 200, y: 0, w: 100, h: 100, color: "yellow", text: "b" },
      { id: "line", type: "arrow", group: "g", from: "a", to: "b" },
    ]);
    const { board, problems } = parseBoard(text, "B");
    expect(problems).toEqual([]);
    expect(board.items[0]).toEqual({ id: "g", type: "group", name: "Steps" });
    expect(board.items.slice(1).every((item) => item.group === "g")).toBe(true);
    const written = serializeBoard(board);
    expect(written).toContain('{ "id": "g", "type": "group", "name": "Steps" }');
    expect(written).toContain('{ "id": "a", "type": "note", "group": "g", "x": 0');
    expect(parseBoard(written, "B").board).toEqual(board);
  });

  it("says what it put right", () => {
    const { board, problems } = parseBoard(
      file([
        { id: "g", type: "group" },
        { id: "a", type: "note", group: "g", x: 0, y: 0, text: "a" },
        { id: "b", type: "note", group: "gone", x: 0, y: 0, text: "b" },
      ]),
      "B",
    );
    expect(board.items.map((item) => [item.id, item.group])).toEqual([
      ["a", undefined],
      ["b", undefined],
    ]);
    expect(problems).toEqual(['Group "g" was skipped: a group needs two or more things in it.', '"b" was taken out of "gone", which is not a group on this board.']);
  });

  it("never joins a connector to a group", () => {
    const { board, problems } = parseBoard(file([{ id: "g", type: "group" }, { id: "a", type: "note", group: "g", x: 0, y: 0, text: "a" }, { id: "b", type: "note", group: "g", x: 200, y: 0, text: "b" }, { id: "line", type: "arrow", from: "a", to: "g" }]), "B");
    expect(board.items.map((item) => item.id)).toEqual(["g", "a", "b"]);
    expect(problems).toHaveLength(1);
  });
});

describe("a group on the board", () => {
  // A section at the back with a note on it, a group of two notes beside it, and a note in front of everything.
  const board: Item[] = [section("s", 0, 0, 500, 500), note("on", 50, 50), group("g"), note("a", 600, 0, "g"), note("b", 800, 0, "g"), note("top", 650, 50)];

  it("is as large as what is in it, and goes where that goes", () => {
    expect(boundsOfAll(board.filter((item) => item.id === "g"), none, board)).toEqual({ x: 600, y: 0, w: 300, h: 100 });
    expect([...withCarried(board, ["g"], none)].toSorted()).toEqual(["a", "b", "g"]);
    const moved = moveBy(board, board, withCarried(board, ["g"], none), 10, 20);
    expect(moved.find((item) => item.id === "a")).toMatchObject({ x: 610, y: 20 });
    expect(moved.find((item) => item.id === "top")).toMatchObject({ x: 650, y: 50 });
  });

  it("takes along what a section in it holds", () => {
    const withSection: Item[] = [group("g"), section("s", 0, 0, 500, 500, "g"), note("on", 50, 50), note("a", 600, 0, "g")];
    expect([...withCarried(withSection, ["g"], none)].toSorted()).toEqual(["a", "g", "on", "s"]);
    // The note on the section is still the section's, and is painted over it.
    expect(holdersOf(withSection, none).get("on")).toBe("s");
    expect(ids(paintOrder(withSection, none))).toEqual(["s", "on", "a"]);
  });

  it("is painted as one thing at the place of its line, whatever is in it and wherever those lines are", () => {
    expect(ids(paintOrder(board, none))).toEqual(["s", "on", "a", "b", "top"]);
    // The lines of what is in it may be anywhere in the file: it is the group's line that says where they are painted.
    const apart: Item[] = [note("a", 600, 0, "g"), section("s", 0, 0, 500, 500), note("on", 50, 50), group("g"), note("top", 650, 50), note("b", 800, 0, "g")];
    expect(ids(paintOrder(apart, none))).toEqual(["s", "on", "a", "b", "top"]);
    expect(holdersOf(apart, none).get("a")).toBe("g");
  });

  it("is in a section when all of it is inside, as one thing", () => {
    const inside: Item[] = [section("s", 0, 0, 500, 500), group("g"), note("a", 50, 50, "g"), note("b", 200, 50, "g"), note("out", 900, 0)];
    const holders = holdersOf(inside, none);
    expect(holders.get("g")).toBe("s");
    expect(holders.get("a")).toBe("g");
    expect(tree(layerTree(inside, none))).toEqual(["out", ["s", [["g", ["b", "a"]]]]]);
    // With one of them outside the section, the group is on the board, and both stay in it.
    const across: Item[] = [section("s", 0, 0, 500, 500), group("g"), note("a", 50, 50, "g"), note("b", 900, 50, "g")];
    expect(holdersOf(across, none).get("g")).toBeNull();
    expect(holdersOf(across, none).get("a")).toBe("g");
    expect(tree(layerTree(across, none))).toEqual([["g", ["b", "a"]], "s"]);
  });

  it("leaves the paint order of a board with no groups as it was", () => {
    const plain: Item[] = [note("first", 50, 50), section("s", 0, 0, 500, 500), note("in", 200, 200), { id: "f", type: "frame", x: 600, y: 0, w: 300, h: 300, title: "F" }, note("deep", 650, 50), { id: "line", type: "arrow", from: "first", to: "in" }];
    expect(ids(paintOrder(plain, none))).toEqual(["s", "first", "in", "line", "f", "deep"]);
    expect([...holdersOf(plain, none)]).toEqual([
      ["first", "s"],
      ["s", null],
      ["in", "s"],
      ["f", null],
      ["deep", "f"],
      ["line", "s"],
    ]);
  });

  it("is made where the one of them furthest forward was painted", () => {
    // A note on a section, made before the section, grouped with one beside the section: it stays over the section.
    const before: Item[] = [note("on", 50, 50), note("beside", 600, 0), section("s", 0, 0, 500, 500), note("top", 650, 50)];
    expect(ids(paintOrder(before, none))).toEqual(["beside", "s", "on", "top"]);
    const made = groupInPlace(before, ["on", "beside"], "g", none);
    expect(ids(made)).toEqual(["s", "g", "on", "beside", "top"]);
    expect(ids(paintOrder(made, none))).toEqual(["s", "on", "beside", "top"]);
    // With nothing in the way the group's line is where the one in front was.
    const plain: Item[] = [note("x", 0, 0), note("a", 200, 0), note("y", 400, 0), note("b", 600, 0), note("z", 800, 0)];
    expect(ids(groupInPlace(plain, ["a", "b"], "g", none))).toEqual(["x", "y", "g", "a", "b", "z"]);
    expect(groupInPlace(plain, ["a"], "g", none)).toBe(plain);
  });

  it("is sized from a corner with everything in it, in proportion", () => {
    const start = resizeStart(board, ["g"], none);
    expect(start?.from).toEqual({ x: 600, y: 0, w: 300, h: 100 });
    expect(start?.options.keepAspect).toBe(true);
    const sized = resizeItems(board, board, ["g"], "se", 300, 100, none);
    expect(sized.find((item) => item.id === "a")).toMatchObject({ x: 600, y: 0, w: 200, h: 200 });
    expect(sized.find((item) => item.id === "b")).toMatchObject({ x: 1000, y: 0, w: 200, h: 200 });
    expect(sized.find((item) => item.id === "top")).toMatchObject({ x: 650, y: 50, w: 100 });
  });

  it("is lined up as one thing", () => {
    const lined = alignItems(board, new Set(["g", "top"]), "top", none);
    // The group is already at the top of the two, and the note comes up to it.
    expect(lined.find((item) => item.id === "a")).toMatchObject({ x: 600, y: 0 });
    expect(lined.find((item) => item.id === "top")).toMatchObject({ x: 650, y: 0 });
    const left = alignItems(board, new Set(["g", "on"]), "left", none);
    // Both of its notes move by what the group moves, and keep their places in it.
    expect(left.find((item) => item.id === "a")).toMatchObject({ x: 50 });
    expect(left.find((item) => item.id === "b")).toMatchObject({ x: 250 });
  });

  it("is copied whole, the copies in the copy of the group", () => {
    const { copies } = cloneWithIds(board.filter((item) => withMembers(board, ["g"]).has(item.id)), new Set(ids(board)), 24, 24);
    const copy = copies.find((item) => item.type === "group");
    expect(copies).toHaveLength(3);
    expect(copies.filter((item) => item.type === "note").every((item) => item.group === copy?.id)).toBe(true);
    // One thing copied out of a group stays in that group.
    const one = cloneWithIds([board[3] as Item], new Set(ids(board)), 24, 24).copies[0];
    expect(one?.group).toBe("g");
  });

  it("is called Group, or what it was named", () => {
    expect(layerName(group("g"))).toBe("Group");
    expect(layerName({ id: "g", type: "group", name: "Steps" })).toBe("Steps");
  });
});

describe("a group in the Layers list", () => {
  const board: Item[] = [section("s", 0, 0, 500, 500), note("on", 50, 50), group("g"), note("a", 600, 0, "g"), note("b", 800, 0, "g"), note("free", 1200, 0)];

  it("lists what is in it under it, front first", () => {
    expect(tree(layerTree(board, none))).toEqual(["free", ["g", ["b", "a"]], ["s", ["on"]]]);
  });

  it("takes a thing dropped into it without moving it on the board", () => {
    const dropped = dropLayers(board, new Set(["free"]), { parent: "g", before: "b" }, none);
    expect(dropped.find((item) => item.id === "free")).toMatchObject({ x: 1200, y: 0, group: "g" });
    expect(tree(layerTree(dropped, none))).toEqual([["g", ["free", "b", "a"]], ["s", ["on"]]]);
    // From a section too: it stays where it is drawn, and is in the group.
    const from = dropLayers(board, new Set(["on"]), { parent: "g", before: null }, none);
    expect(from.find((item) => item.id === "on")).toMatchObject({ x: 50, y: 50, group: "g" });
    expect(tree(layerTree(from, none))).toEqual(["free", ["g", ["b", "a", "on"]], "s"]);
  });

  it("lets a thing go out of it without moving it on the board", () => {
    const three: Item[] = [...board, note("c", 1000, 0, "g")];
    const out = dropLayers(three, new Set(["c"]), { parent: null, before: "free" }, none);
    expect(out.find((item) => item.id === "c")).toEqual({ ...note("c", 1000, 0), in: null });
    expect(tree(layerTree(out, none))).toEqual(["c", "free", ["g", ["b", "a"]], ["s", ["on"]]]);
  });

  it("changes the order of what is in it", () => {
    const swapped = dropLayers(board, new Set(["a"]), { parent: "g", before: "b" }, none);
    expect(tree(layerTree(swapped, none))).toEqual(["free", ["g", ["a", "b"]], ["s", ["on"]]]);
    expect(ids(paintOrder(swapped, none))).toEqual(["s", "on", "b", "a", "free"]);
  });

  it("takes nothing that a screen holds", () => {
    const held: Item[] = [...board, { id: "f", type: "frame", x: 0, y: 1000, w: 400, h: 400, title: "F" }, { id: "button", type: "component", parent: "f", x: 0, y: 0, component: "button" }];
    expect(canDropLayers(held, new Set(["button"]), { parent: "g", before: null }, none, (item) => item.type === "frame")).toBe(false);
    expect(canDropLayers(held, new Set(["free"]), { parent: "g", before: null }, none, (item) => item.type === "frame")).toBe(true);
  });

  it("never goes into itself", () => {
    expect(canDropLayers(nested, new Set(["g"]), { parent: "h", before: null }, none)).toBe(false);
  });
});
