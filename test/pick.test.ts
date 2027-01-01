import { describe, expect, it } from "vitest";
import type { ComponentItem, FrameItem, Item } from "../src/shared/board.ts";
import { bodyOf, clickPick, drillPick, floorOf, layoutBodyOf, pathOf, pathsOf, stepBeside, stepIn, stepOut } from "../src/shared/pick.ts";

const page: FrameItem = { id: "page", type: "frame", x: 0, y: 0, w: 1200, h: 800, title: "Inbox", page: true };
const held = (id: string, parent: string): ComponentItem => ({ id, type: "component", parent, x: 0, y: 0, component: id.replace(/\d+$/, "") });
const free = (id: string): ComponentItem => ({ id, type: "component", x: 0, y: 0, w: 120, h: 40, component: "stack" });

/** A screen: a root that fills the page, three columns in it, and things in the columns. A loose group of two buttons beside it. */
const board: Item[] = [
  page,
  held("root", "page"),
  held("rail", "root"),
  held("button1", "rail"),
  held("button2", "rail"),
  held("list", "root"),
  held("card1", "list"),
  held("title1", "card1"),
  held("main", "root"),
  free("group"),
  held("button3", "group"),
  held("button4", "group"),
];
const holds = (item: Item) => item.type === "component" && !item.id.startsWith("button") && !item.id.startsWith("title");
const path = (id: string | undefined) => pathOf(board, id);
const click = (under: string | undefined, selected: string[] = []) => clickPick(path(under), floorOf(board, path(under), holds), selected.map(path));
const drill = (under: string | undefined, selected: string[] = []) => drillPick(path(under), floorOf(board, path(under), holds), selected.map(path));

describe("the path to what is under the pointer", () => {
  it("runs from the outermost component down, and leaves the page out", () => {
    expect(path("title1")).toEqual(["root", "list", "card1", "title1"]);
    expect(path("button3")).toEqual(["group", "button3"]);
    expect(path("page")).toEqual([]);
    expect(path(undefined)).toEqual([]);
  });

  it("is the path in the list it is given, after a change has left another", () => {
    const moved = board.map((item) => (item.id === "title1" ? held("title1", "rail") : item));
    expect(pathOf(moved, "title1")).toEqual(["root", "rail", "title1"]);
    expect(pathsOf(moved, ["title1", "button3"])).toEqual([["root", "rail", "title1"], ["group", "button3"]]);
    expect(path("title1")).toEqual(["root", "list", "card1", "title1"]);
  });

  it("takes the one container a page holds as its body", () => {
    expect(bodyOf(board, "page", holds)).toBe("root");
    expect(floorOf(board, path("button1"), holds)).toBe(1);
    expect(floorOf(board, path("button3"), holds)).toBe(0);
  });

  it("has no body when the page holds several things, or one that holds nothing", () => {
    const two: Item[] = [page, held("rail", "page"), held("list", "page")];
    expect(bodyOf(two, "page", holds)).toBeUndefined();
    const leaf: Item[] = [page, held("button1", "page")];
    expect(bodyOf(leaf, "page", holds)).toBeUndefined();
    expect(clickPick(pathOf(leaf, "button1"), floorOf(leaf, pathOf(leaf, "button1"), holds), [])).toBe("button1");
  });

  it("takes the body as the screen's own layout only when it is a live one of the project's layout component", () => {
    const stack = (extra: Partial<ComponentItem> = {}): Item[] => [page, { ...held("root", "page"), component: "stack", ...extra }, held("button1", "root")];
    expect(layoutBodyOf(stack(), "page", holds, "stack")).toBe("root");
    // A project with no layout component has no such body.
    expect(layoutBodyOf(stack(), "page", holds, undefined)).toBeUndefined();
    // Another container that happens to fill the screen is a thing of its own.
    expect(layoutBodyOf(stack({ component: "card" }), "page", holds, "stack")).toBeUndefined();
    // So is the layout component shown in one of its states.
    expect(layoutBodyOf(stack({ state: "Wide" }), "page", holds, "stack")).toBeUndefined();
    expect(layoutBodyOf([page, held("rail", "page"), held("list", "page")], "page", holds, "rail")).toBeUndefined();
  });
});

describe("what a click picks", () => {
  it("picks the page behind its components, and on the body's empty room", () => {
    expect(click(undefined)).toBeUndefined();
    expect(click("root")).toBeUndefined();
    expect(click("root", ["root"])).toBeUndefined();
  });

  it("picks the top layer first, wherever in it the press lands", () => {
    expect(click("button1")).toBe("rail");
    expect(click("title1")).toBe("list");
    expect(click("title1", ["page"])).toBe("list");
    expect(click("main")).toBe("main");
  });

  it("keeps the selection on a press inside it", () => {
    expect(click("button1", ["rail"])).toBe("rail");
    expect(click("title1", ["card1"])).toBe("card1");
  });

  it("picks a neighbor of the selection directly", () => {
    expect(click("button2", ["button1"])).toBe("button2");
    expect(click("card1", ["title1"])).toBe("card1");
  });

  it("picks the other layer when the press is in one the selection is not in", () => {
    expect(click("title1", ["button1"])).toBe("list");
    expect(click("button1", ["title1"])).toBe("rail");
  });

  it("goes by the deepest of several selected things", () => {
    expect(click("button2", ["list", "button1"])).toBe("button2");
  });

  it("treats a container on the board itself as the top layer", () => {
    expect(click("button3")).toBe("group");
    expect(click("button3", ["group"])).toBe("group");
    expect(click("button4", ["button3"])).toBe("button4");
    expect(click("group")).toBe("group");
  });
});

describe("what a double click picks", () => {
  it("goes one level in, toward the pointer", () => {
    expect(drill("title1", ["list"])).toBe("card1");
    expect(drill("title1", ["card1"])).toBe("title1");
    expect(drill("button3", ["group"])).toBe("button3");
  });

  it("stays on the deepest thing", () => {
    expect(drill("title1", ["title1"])).toBe("title1");
    expect(drill("main", ["main"])).toBe("main");
  });

  it("picks the body behind the page's components", () => {
    expect(drill("root")).toBe("root");
    expect(drill("root", ["page"])).toBe("root");
    expect(drill(undefined)).toBeUndefined();
  });

  it("picks what a click would when the selection is somewhere else", () => {
    expect(drill("title1", ["button1"])).toBe("list");
    expect(drill("button1")).toBe("rail");
    expect(drill("button1", ["rail", "list"])).toBe("rail");
  });
});

describe("moving through the levels with keys", () => {
  it("steps out to what holds a thing, up to the page, then nowhere", () => {
    expect(stepOut(board, "title1")).toBe("card1");
    expect(stepOut(board, "root")).toBe("page");
    expect(stepOut(board, "page")).toBeUndefined();
    expect(stepOut(board, "group")).toBeUndefined();
  });

  it("steps in to the first thing held", () => {
    expect(stepIn(board, "rail")).toBe("button1");
    expect(stepIn(board, "page")).toBe("root");
    expect(stepIn(board, "button1")).toBeUndefined();
  });

  it("steps to the next thing in the same holder, round the ends", () => {
    expect(stepBeside(board, "rail", false)).toBe("list");
    expect(stepBeside(board, "main", false)).toBe("rail");
    expect(stepBeside(board, "rail", true)).toBe("main");
    expect(stepBeside(board, "title1", false)).toBeUndefined();
    expect(stepBeside(board, "group", false)).toBeUndefined();
  });
});
