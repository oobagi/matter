import { describe, expect, it } from "vitest";
import { previewCamera, previewed, previewName, screenInView, screenToPreview } from "../src/client/app/preview.ts";
import type { Item } from "../src/shared/board.ts";

const screen = (id: string, x: number, y: number, w = 400, h = 300): Item => ({ id, type: "frame", x, y, w, h, title: id.toUpperCase(), page: true });
const held = (id: string, parent: string): Item => ({ id, type: "component", parent, x: 0, y: 0, component: "button" });
const note = (id: string, x: number, y: number): Item => ({ id, type: "note", x, y, w: 100, h: 100, color: "yellow", text: "" });
const view = { camera: { x: 0, y: 0, z: 1 }, viewport: { w: 1000, h: 800 } };

describe("the screen Preview shows", () => {
  const items = [screen("a", 0, 0), held("save", "a"), screen("b", 2000, 0), note("in", 2100, 100), note("out", 5000, 5000)];

  it("is the selected one, or the one that holds what is selected", () => {
    expect(screenToPreview({ ...view, items, selection: ["b"] })).toBe("b");
    expect(screenToPreview({ ...view, items, selection: ["save"] })).toBe("a");
    expect(screenToPreview({ ...view, items, selection: ["in"] })).toBe("b");
  });

  it("is otherwise the one nearest the middle of the view", () => {
    expect(screenToPreview({ ...view, items, selection: [] })).toBe("a");
    expect(screenToPreview({ ...view, items, selection: ["out"] })).toBe("a");
    expect(screenToPreview({ ...view, camera: { x: -1800, y: 0, z: 1 }, items, selection: [] })).toBe("b");
  });

  it("is none on a board with no screens", () => {
    expect(screenToPreview({ ...view, items: [note("n", 0, 0)], selection: ["n"] })).toBeUndefined();
  });
});

describe("the screen a tapped component goes into", () => {
  const items = [screen("a", 0, 0), screen("b", 600, 0), held("save", "b"), screen("far", 5000, 0), { ...screen("gone", 100, 400), hidden: true } as Item];
  const camera = { x: 0, y: 0, z: 1 };
  const area = { x: 0, y: 0, w: 1000, h: 800 };

  it("is the selected one while it is in view, or the one that holds what is selected", () => {
    expect(screenInView(area, { items, camera, selection: ["a"] })?.id).toBe("a");
    expect(screenInView(area, { items, camera, selection: ["save"] })?.id).toBe("b");
    expect(screenInView(area, { items, camera, selection: ["far"] })?.id).toBe("a");
  });

  it("is otherwise the one in view nearest the middle, and never a hidden one", () => {
    expect(screenInView({ ...area, x: 400, w: 600 }, { items, camera, selection: [] })?.id).toBe("b");
    expect(screenInView({ ...area, y: 350, h: 400 }, { items, camera, selection: [] })).toBeUndefined();
  });
});

describe("the view in Preview", () => {
  it("puts a screen that fits at its own size, in the middle of the room above the bars", () => {
    expect(previewCamera({ x: 100, y: 50, w: 400, h: 300 }, { w: 1000, h: 800 })).toEqual({ x: 200, y: 170, z: 1 });
  });

  it("makes a screen that is too large smaller, with the same room clear around it", () => {
    const camera = previewCamera({ x: 0, y: 0, w: 1936, h: 500 }, { w: 1000, h: 800 });
    expect(camera.z).toBe(0.5);
    expect(camera.x).toBe(16);
    // Tall ones are held above the bars along the bottom.
    const tall = previewCamera({ x: 0, y: 0, w: 100, h: 1416 }, { w: 1000, h: 800 });
    expect(tall.z).toBe(0.5);
    expect(tall.y).toBe(16);
  });
});

describe("what is seen in Preview", () => {
  const loose = (id: string, x: number, y: number): Item => ({ id, type: "component", x, y, w: 80, h: 32, component: "button" });
  const items = [screen("a", 0, 0), held("save", "a"), loose("on", 40, 40), loose("off", 900, 40), screen("b", 2000, 0), held("back", "b")];

  it("is the one screen, with the loose components that sit on it", () => {
    const back = { camera: view.camera, selection: [], part: null };
    // What the screen holds is drawn inside it, so only the loose ones are named.
    expect([...(previewed({ items, preview: { screen: "a", back } }) ?? [])].toSorted()).toEqual(["a", "on"]);
    expect(previewName({ items, preview: { screen: "b", back } })).toBe("B");
  });

  it("is the whole board when there is no screen to show", () => {
    expect(previewed({ items, preview: null })).toBeUndefined();
    expect(previewName({ items, preview: null })).toBeUndefined();
  });
});
