import { describe, expect, it } from "vitest";
import { immersed, pageFit, previewCamera, previewed, previewSize, screenToPreview } from "../src/client/app/preview.ts";
import type { Item } from "../src/shared/board.ts";

const screen = (id: string, x: number, y: number, w = 400, h = 300): Item => ({ id, type: "frame", x, y, w, h, title: id.toUpperCase(), page: true });
const held = (id: string, parent: string): Item => ({ id, type: "component", parent, x: 0, y: 0, component: "button" });
const note = (id: string, x: number, y: number): Item => ({ id, type: "note", x, y, w: 100, h: 100, color: "yellow", text: "" });
const linked = (id: string, parent: string, link: string): Item => ({ id, type: "component", parent, x: 0, y: 0, component: "button", link });
const back = { camera: { x: 0, y: 0, z: 1 }, selection: [], part: null };

describe("the screen Preview shows", () => {
  const items = [screen("a", 0, 0), held("save", "a"), screen("b", 2000, 0), note("in", 2100, 100), note("out", 5000, 5000)];

  it("is the selected one, or the one that holds what is selected", () => {
    expect(screenToPreview({ items, selection: ["b"] })).toBe("b");
    expect(screenToPreview({ items, selection: ["save"] })).toBe("a");
    expect(screenToPreview({ items, selection: ["in"] })).toBe("b");
  });

  it("is otherwise the first one, as a page is read", () => {
    expect(screenToPreview({ items, selection: [] })).toBe("a");
    expect(screenToPreview({ items, selection: ["out"] })).toBe("a");
    // One a little lower in the same row is still before the ones to its right, and a row below comes after.
    const rows = [screen("low", 0, 400), screen("right", 500, 0), screen("left", 0, 20)];
    expect(screenToPreview({ items: rows, selection: [] })).toBe("left");
  });

  it("is the one the flow begins at, when screens are linked", () => {
    // C leads to B, and B to A: the flow begins at C, though A is first on the board.
    const flow = [screen("a", 0, 0), screen("b", 500, 0), screen("c", 1000, 0), linked("next", "c", "b"), linked("last", "b", "a")];
    expect(screenToPreview({ items: flow, selection: [] })).toBe("c");
    // Links that go round begin at the first screen that leads somewhere.
    const round = [screen("alone", 0, 0), screen("b", 500, 0), screen("c", 1000, 0), linked("next", "c", "b"), linked("again", "b", "c")];
    expect(screenToPreview({ items: round, selection: [] })).toBe("b");
    // The selected screen wins over the start of the flow.
    expect(screenToPreview({ items: flow, selection: ["a"] })).toBe("a");
  });

  it("is none on a board with no screens", () => {
    expect(screenToPreview({ items: [note("n", 0, 0)], selection: ["n"] })).toBeUndefined();
  });
});

describe("the view in Preview", () => {
  it("makes a page the shape of the window", () => {
    // Wider than the window: it keeps its width, is made smaller until it is as wide as the window, and fills it top to bottom.
    expect(pageFit({ x: 0, y: 0, w: 2000, h: 500 }, { w: 1000, h: 800 })).toEqual({ camera: { x: 0, y: 0, z: 0.5 }, w: 2000, h: 1600 });
    expect(pageFit({ x: 300, y: 100, w: 1728, h: 1080 }, { w: 1512, h: 860 })).toEqual({ camera: { x: -262.5, y: -87.5, z: 0.875 }, w: 1728, h: 983 });
    // Narrower than the window: a page drawn for a window is as wide as the window, at its own size.
    expect(pageFit({ x: 300, y: 100, w: 1728, h: 1080 }, { w: 1888, h: 996 })).toEqual({ camera: { x: -300, y: -100, z: 1 }, w: 1888, h: 996 });
    expect(pageFit({ x: 0, y: 0, w: 1024, h: 768 }, { w: 1888, h: 996 })).toEqual({ camera: { x: 0, y: 0, z: 1 }, w: 1888, h: 996 });
    // Exactly as wide: nothing to choose.
    expect(pageFit({ x: 10, y: 20, w: 1000, h: 500 }, { w: 1000, h: 800 })).toEqual({ camera: { x: -10, y: -20, z: 1 }, w: 1000, h: 800 });
  });

  it("keeps a page drawn for a phone as wide as the phone, in the middle of a wider window", () => {
    expect(pageFit({ x: 100, y: 200, w: 390, h: 844 }, { w: 1512, h: 860 })).toEqual({ camera: { x: 461, y: -200, z: 1 }, w: 390, h: 860 });
  });

  it("draws a page that size only while it has the window", () => {
    const items = [screen("a", 0, 0, 2000, 500), { ...screen("drawn", 3000, 0, 2000, 500), page: undefined } as Item];
    const viewport = { w: 1000, h: 800 };
    expect(previewSize({ tool: "interact", items, viewport, preview: { screen: "a", back } }, "a")).toEqual({ w: 2000, h: 1600 });
    expect(previewSize({ tool: "interact", items, viewport: { w: 2400, h: 900 }, preview: { screen: "a", back } }, "a")).toEqual({ w: 2400, h: 900 });
    // Another screen, a screen that is a drawing, a board run as a whole, and the board while editing are the size they are.
    expect(previewSize({ tool: "interact", items, viewport, preview: { screen: "a", back } }, "drawn")).toBeUndefined();
    expect(previewSize({ tool: "interact", items, viewport, preview: { screen: "drawn", back } }, "drawn")).toBeUndefined();
    expect(previewSize({ tool: "interact", items, viewport, preview: { screen: null, back } }, "a")).toBeUndefined();
    expect(previewSize({ tool: "select", items, viewport, preview: null }, "a")).toBeUndefined();
  });

  it("puts a screen that is a drawing at its own size, in the middle of the window, when it fits", () => {
    expect(previewCamera({ x: 100, y: 50, w: 400, h: 300 }, { w: 1000, h: 800 })).toEqual({ x: 200, y: 200, z: 1 });
  });

  it("makes a drawing that is too large as large as the window, edge to edge, and shows all of it", () => {
    const camera = previewCamera({ x: 0, y: 0, w: 2000, h: 500 }, { w: 1000, h: 800 });
    expect(camera).toEqual({ x: 0, y: 275, z: 0.5 });
    const tall = previewCamera({ x: 0, y: 0, w: 100, h: 1600 }, { w: 1000, h: 800 });
    expect(tall).toEqual({ x: 475, y: 0, z: 0.5 });
  });

  it("gives a screen the window only while it is shown", () => {
    const items = [screen("a", 0, 0)];
    expect(immersed({ tool: "interact", items, preview: { screen: "a", back } })).toBe(true);
    // A board with no screens is run where it is.
    expect(immersed({ tool: "interact", items, preview: { screen: null, back } })).toBe(false);
    expect(immersed({ tool: "select", items, preview: null })).toBe(false);
  });
});

describe("what is seen in Preview", () => {
  const loose = (id: string, x: number, y: number): Item => ({ id, type: "component", x, y, w: 80, h: 32, component: "button" });
  const items = [screen("a", 0, 0), held("save", "a"), loose("on", 40, 40), loose("off", 900, 40), screen("b", 2000, 0), held("back", "b")];

  it("is the one screen, with the loose components that sit on it", () => {
    // What the screen holds is drawn inside it, so only the loose ones are named.
    expect([...(previewed({ items, preview: { screen: "a", back } }) ?? [])].toSorted()).toEqual(["a", "on"]);
  });

  it("is the whole board when there is no screen to show", () => {
    expect(previewed({ items, preview: null })).toBeUndefined();
  });
});
