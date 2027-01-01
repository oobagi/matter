import { describe, expect, it } from "vitest";
import { listedFor } from "../src/client/app/menu.ts";
import { placeFloating, pointBox } from "../src/client/ui/floating.ts";
import type { Item } from "../src/shared/board.ts";
import { isMenuPress } from "../src/shared/platform.ts";

const layout = { component: "stack", direction: { control: "direction", row: "row", column: "column" } };
const holds = (item: Item) => item.type === "component" && item.component === "stack";
const note = (id: string): Item => ({ id, type: "note", x: 0, y: 0, w: 200, h: 200, color: "yellow", text: "" });
const part = (id: string, parent: string | undefined, component = "button"): Item => ({ id, type: "component", ...(parent ? { parent } : {}), x: 0, y: 0, component });
const board: Item[] = [
  note("n1"),
  note("n2"),
  { id: "sec", type: "section", x: 0, y: 300, w: 400, h: 300, color: "gray", title: "Plans" },
  { id: "scr", type: "frame", x: 500, y: 0, w: 400, h: 300, title: "Home", page: true },
  part("body", "scr", "stack"),
  part("b1", "body"),
  part("row", "body", "stack"),
  part("b2", "row"),
  part("b3", "row"),
  part("empty", "body", "stack"),
  { id: "old", type: "frame", x: 1000, y: 0, w: 400, h: 300, title: "Old" },
  part("loose", undefined),
  part("loose2", undefined),
  { id: "a1", type: "arrow", from: "n1", to: "n2" },
];
const listed = (selection: string[], inLayers = false, named = true) => listedFor(board, selection, named ? layout : undefined, inLayers, holds);
/** The names of what is listed, in the order the menu has them. */
const names = (selection: string[], inLayers = false, named = true) => {
  const all = listed(selection, inLayers, named);
  return [all.preview && "preview", all.order && "order", all.wrap && "wrap", all.unwrap && "unwrap", all.addLayout && !all.wrap && "add layout", all.code && "code", all.rename && "rename", all.details && "details"].filter(Boolean).join(" ");
};

describe("what a menu lists for the selection", () => {
  it("a note, a connector, and several things: only their order", () => {
    expect(names(["n1"])).toBe("order");
    expect(names(["a1"])).toBe("order");
    expect(names(["n1", "n2", "a1"])).toBe("order");
  });

  it("a section can be named on the board", () => {
    expect(names(["sec"])).toBe("order rename");
  });

  it("a screen: Preview, its code, and its name", () => {
    expect(names(["scr"])).toBe("preview order code rename");
    expect(listed(["scr"]).preview).toBe("scr");
    expect(listed(["scr"]).code).toBe("scr");
  });

  it("an older frame: Add layout, and no code until it has one", () => {
    expect(names(["old"])).toBe("preview order add layout rename");
    expect(listed(["old"]).addLayout).toBe("old");
    // With no layout component named there is nothing to add.
    expect(names(["old"], false, false)).toBe("preview order rename");
  });

  it("a component in a screen has no front or back, and can be wrapped", () => {
    expect(names(["b1"])).toBe("wrap details");
    expect(names(["b2", "b3"])).toBe("wrap");
  });

  it("components in different places cannot be wrapped together", () => {
    expect(names(["b1", "b2"])).toBe("");
    expect(names(["b1", "loose"])).toBe("");
  });

  it("a row that holds things can be unwrapped, and an empty one cannot", () => {
    expect(names(["row"])).toBe("wrap unwrap details");
    expect(names(["empty"])).toBe("wrap details");
  });

  it("loose components have an order too", () => {
    expect(names(["loose"])).toBe("order wrap details");
    expect(names(["loose", "loose2"])).toBe("order wrap");
  });

  it("components and anything else together: only their order", () => {
    expect(names(["loose", "n1"])).toBe("order");
  });

  it("with no layout component named, nothing is wrapped", () => {
    expect(names(["b1"], false, false)).toBe("details");
    expect(names(["row"], false, false)).toBe("details");
  });

  it("on a row in Layers any one thing can be named", () => {
    expect(listed(["n1"]).rename).toBeUndefined();
    expect(listed(["n1"], true).rename).toBe("n1");
    expect(listed(["b1"], true).rename).toBe("b1");
    expect(listed(["n1", "n2"], true).rename).toBeUndefined();
  });

  it("loose things at one level can be grouped, and a group can be taken apart and named", () => {
    expect(listed(["n1", "n2", "a1"]).group).toBe(true);
    expect(listed(["n1"]).group).toBe(false);
    // Two loose components list both ways to keep them together, and two that a row holds only Wrap.
    expect(listed(["loose", "loose2"])).toMatchObject({ group: true, wrap: true });
    expect(listed(["b2", "b3"])).toMatchObject({ group: false, wrap: true });
    const grouped: Item[] = [{ id: "g", type: "group" }, { ...note("n1"), group: "g" }, { ...note("n2"), group: "g" }, note("n3")];
    const on = (selection: string[]) => listedFor(grouped, selection, layout, false, holds);
    expect(on(["g"])).toMatchObject({ order: true, group: false, ungroup: true, rename: "g" });
    expect(on(["g", "n3"])).toMatchObject({ group: true, ungroup: true, rename: undefined });
    expect(on(["n1", "n2"])).toMatchObject({ group: true, ungroup: false });
    expect(on(["n1", "n3"]).group).toBe(false);
  });

  it("lists nothing more for nothing", () => {
    expect(names([])).toBe("");
  });
});

describe("a menu at the pointer", () => {
  const viewport = { width: 1000, height: 600 };
  const menu = { width: 168, height: 222 };
  const options = { side: "bottom", align: "start", gap: 2, margin: 8 } as const;

  it("opens just under the pointer, from its left", () => {
    expect(placeFloating(pointBox(300, 200), menu, viewport, options)).toEqual({ left: 300, top: 202, side: "bottom" });
  });

  it("opens upward when there is no room under the pointer", () => {
    expect(placeFloating(pointBox(300, 500), menu, viewport, options)).toEqual({ left: 300, top: 500 - 2 - 222, side: "top" });
  });

  it("stays inside the window at its right edge", () => {
    expect(placeFloating(pointBox(990, 200), menu, viewport, options).left).toBe(1000 - 8 - 168);
  });
});

describe("a press that asks for a menu", () => {
  it("is the right button", () => {
    expect(isMenuPress({ button: 2, ctrlKey: false })).toBe(true);
    expect(isMenuPress({ button: 0, ctrlKey: false })).toBe(false);
    expect(isMenuPress({ button: 1, ctrlKey: false })).toBe(false);
  });
});
