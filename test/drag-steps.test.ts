import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../src/client/app/api.ts";
import { beginGesture, change, endGesture } from "../src/client/app/board.ts";
import { moveBy } from "../src/client/app/items.ts";
import { keptTrees } from "../src/client/app/nesting.ts";
import { get, NO_OVERLAY, set } from "../src/client/app/store.ts";
import type { ComponentItem, FrameItem, Item } from "../src/shared/board.ts";

const note = (id: string, x = 0): Item => ({ id, type: "note", x, y: 0, w: 100, h: 100, color: "yellow", text: id });
const page = (x = 0): FrameItem => ({ id: "page", type: "frame", x, y: 900, w: 400, h: 600, title: "Home", page: true });
const held = (id: string, parent: string, more: Partial<ComponentItem> = {}): ComponentItem => ({ id, type: "component", parent, x: 0, y: 0, component: "button", ...more });

describe("what each thing holds, from one step of a drag to the next", () => {
  const button = held("b", "page");
  const start: Item[] = [page(), button, note("n")];

  it("is the very same answer while nothing held has changed, though the page itself moves", () => {
    const before = keptTrees(start);
    expect(before.get("page")).toBeDefined();
    expect(keptTrees([page(50), button, note("n", 300)])).toBe(before);
  });

  it("changes with what is held, with its order, and with a holder that goes away", () => {
    const other = held("c", "page");
    const both = keptTrees([page(), button, other]);
    const swapped = keptTrees([page(), other, button]);
    expect(swapped.get("page")).not.toEqual(both.get("page"));
    const said = keptTrees([page(), other, held("b", "page", { values: { label: "Go" } })]);
    expect(said.get("page")).not.toEqual(swapped.get("page"));
    keptTrees(start);
    expect(keptTrees([button, note("n")]).has("page")).toBe(false);
  });

  it("keeps the tree of a page when it is another page that changed", () => {
    const second = { ...page(1000), id: "second" };
    const before = keptTrees([page(), second, button, held("d", "second")]);
    const after = keptTrees([page(), second, button, held("d", "second", { state: "Busy" })]);
    expect(after.get("page")).toBe(before.get("page"));
    expect(after.get("second")).not.toBe(before.get("second"));
  });
});

describe("a step of a drag", () => {
  const guides = { ...NO_OVERLAY, panning: true };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(api, "write").mockResolvedValue(new Response());
    set({ boardId: "plan", items: [note("a"), note("b", 300)], selection: ["a"], overlay: NO_OVERLAY, canUndo: false, canRedo: false });
  });
  afterEach(() => {
    endGesture();
    vi.useRealTimers();
  });

  it("sets what is drawn over the canvas along with the items", () => {
    beginGesture();
    const origin = get().items;
    change((items) => moveBy(items, origin, new Set(["a"]), 10, 0), { also: { overlay: guides } });
    expect(get().items[0]).toMatchObject({ x: 10 });
    expect(get().overlay).toBe(guides);
    expect(get().selection).toEqual(["a"]);
  });

  it("sets it as well when no item changes, and when the drag is given up", () => {
    change((items) => items, { also: { overlay: guides } });
    expect(get().overlay).toBe(guides);
    beginGesture();
    const origin = get().items;
    change((items) => moveBy(items, origin, new Set(["a"]), 10, 0));
    change(origin, { also: { overlay: NO_OVERLAY } });
    expect(get().items).toBe(origin);
    expect(get().overlay).toBe(NO_OVERLAY);
  });

  it("can be undone after, as one step, and lets go of what a change takes away", () => {
    change((items) => items.filter((item) => item.id !== "a"));
    expect(get().selection).toEqual([]);
    expect(get().canUndo).toBe(true);
    expect(get().canRedo).toBe(false);
  });
});
