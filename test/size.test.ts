import { describe, expect, it } from "vitest";
import type { Control } from "../src/shared/definitions.ts";
import { canDrag, canFill, canHug, edgeRule, namedSizes, nearestStop, sameSize, sizeNow, sizePatch, sizeWords, stepped, stopsOf, stopValue, type Neighbor, type Sizing } from "../src/shared/size.ts";

type Select = Extract<Control, { type: "select" }>;
type Number = Extract<Control, { type: "number" }>;

const widths: Select = { type: "select", options: ["auto", "rail", "list"], value: "auto" };
const height: Number = { type: "number", value: 0, min: 112, max: 480, step: 8 };

/** A column of a row: named widths, and a toggle that takes the room that is left. */
const column: Sizing = { side: "width", size: { control: "width", hug: "auto", spec: widths }, toggles: ["grow", "fill"], turnsOn: "grow" };
/** A box whose height is a number that hugs at 0. */
const composer: Sizing = { side: "height", size: { control: "height", hug: 0, spec: height }, toggles: [] };
/** A card that can only take the room or not. */
const card: Sizing = { side: "width", toggles: ["grow"], turnsOn: "grow" };

describe("what a side can be told", () => {
  it("lists the named sizes without the values that hug and fill", () => {
    expect(namedSizes(column)).toEqual(["rail", "list"]);
    expect(namedSizes({ side: "width", size: { control: "w", hug: "fit", fill: "full", spec: { type: "select", options: ["fit", "narrow", "full"], value: "fit" } }, toggles: [] })).toEqual(["narrow"]);
    expect(namedSizes(composer)).toEqual([]);
    expect(namedSizes(card)).toEqual([]);
  });

  it("hugs by the control's own value, or with no control by turning the toggles off", () => {
    expect(canHug(column)).toBe(true);
    expect(canHug(card)).toBe(true);
    expect(canHug({ side: "height", size: { control: "height", spec: { type: "number", value: 200 } }, toggles: [] })).toBe(false);
    expect(canHug({ side: "height", toggles: [] })).toBe(false);
  });

  it("fills by a toggle or by the control's own value", () => {
    expect(canFill(column)).toBe(true);
    expect(canFill(composer)).toBe(false);
    expect(canFill({ side: "width", size: { control: "w", fill: "full", spec: { type: "select", options: ["narrow", "full"], value: "narrow" } }, toggles: [] })).toBe(true);
  });

  it("can be dragged only to a number or a named size", () => {
    expect(canDrag(column)).toBe(true);
    expect(canDrag(composer)).toBe(true);
    expect(canDrag(card)).toBe(false);
    expect(canDrag(undefined)).toBe(false);
    expect(canDrag({ side: "width", size: { control: "width", hug: "auto", fill: "full", spec: { type: "select", options: ["auto", "full"], value: "auto" } }, toggles: [] })).toBe(false);
  });
});

describe("what a side is told now", () => {
  it("reads the control", () => {
    expect(sizeNow(column, { width: "auto", grow: false, fill: false })).toEqual({ kind: "hug" });
    expect(sizeNow(column, { width: "rail", grow: false, fill: false })).toEqual({ kind: "named", value: "rail" });
    expect(sizeNow(composer, { height: 0 })).toEqual({ kind: "hug" });
    expect(sizeNow(composer, { height: 208 })).toEqual({ kind: "fixed", value: 208 });
  });

  it("is fill while a toggle is on, whatever the size says", () => {
    expect(sizeNow(column, { width: "rail", grow: true, fill: false })).toEqual({ kind: "fill" });
    expect(sizeNow(column, { width: "auto", grow: false, fill: true })).toEqual({ kind: "fill" });
    expect(sizeNow(card, { grow: true })).toEqual({ kind: "fill" });
    expect(sizeNow(card, { grow: false })).toEqual({ kind: "hug" });
  });

  it("tells two sizes apart by what they say", () => {
    expect(sameSize({ kind: "hug" }, { kind: "hug" })).toBe(true);
    expect(sameSize({ kind: "hug" }, { kind: "fill" })).toBe(false);
    expect(sameSize({ kind: "named", value: "rail" }, { kind: "named", value: "rail" })).toBe(true);
    expect(sameSize({ kind: "named", value: "rail" }, { kind: "named", value: "list" })).toBe(false);
    expect(sameSize({ kind: "fixed", value: 208 }, { kind: "fixed", value: 208 })).toBe(true);
    expect(sameSize({ kind: "fixed", value: 208 }, { kind: "named", value: "208" })).toBe(false);
  });
});

describe("the control values that tell a side something else", () => {
  it("turns the toggles off as it writes a size", () => {
    expect(sizePatch(column, { kind: "named", value: "list" })).toEqual({ grow: false, fill: false, width: "list" });
    expect(sizePatch(composer, { kind: "fixed", value: 208 })).toEqual({ height: 208 });
  });

  it("hugs with the control's own value, and every toggle off", () => {
    expect(sizePatch(column, { kind: "hug" })).toEqual({ grow: false, fill: false, width: "auto" });
    expect(sizePatch(composer, { kind: "hug" })).toEqual({ height: 0 });
    expect(sizePatch(card, { kind: "hug" })).toEqual({ grow: false });
  });

  it("fills with the one toggle that fills where the thing is, and keeps no size that no longer shows", () => {
    expect(sizePatch(column, { kind: "fill" })).toEqual({ grow: true, fill: false, width: "auto" });
    expect(sizePatch(card, { kind: "fill" })).toEqual({ grow: true });
  });

  it("is nothing for what the component cannot be told", () => {
    expect(sizePatch(composer, { kind: "fill" })).toBeUndefined();
    expect(sizePatch(column, { kind: "named", value: "wide" })).toBeUndefined();
    expect(sizePatch(column, { kind: "fixed", value: 200 })).toBeUndefined();
    expect(sizePatch(card, { kind: "named", value: "rail" })).toBeUndefined();
    expect(sizePatch({ side: "height", toggles: [] }, { kind: "hug" })).toBeUndefined();
  });
});

describe("a size in pixels as a number control takes it", () => {
  it("rounds to a step counted from the smallest value", () => {
    expect(stepped(height, 205)).toBe(208);
    expect(stepped(height, 203)).toBe(200);
    expect(stepped({ type: "number", value: 0, min: 10, step: 25 }, 70)).toBe(60);
  });

  it("stays within the smallest and the largest", () => {
    expect(stepped(height, 20)).toBe(112);
    expect(stepped(height, 900)).toBe(480);
  });

  it("steps by one, and is never nothing, when the control says no more", () => {
    expect(stepped({ type: "number", value: 0 }, 207.6)).toBe(208);
    expect(stepped({ type: "number", value: 0 }, -40)).toBe(1);
    expect(stepped({ type: "number", value: 0, step: 0.25 }, 1.3)).toBe(1.25);
  });

  it("is never the value that hugs", () => {
    expect(stepped({ type: "number", value: 0, min: 0, step: 8 }, 2, 0)).toBe(8);
    expect(stepped({ type: "number", value: 0, min: 0, step: 8 }, 2)).toBe(0);
  });
});

describe("where an edge can stop", () => {
  const stops = stopsOf([
    { value: "list", size: 320 },
    { value: "rail", size: 208 },
    { value: "side", size: 208.2 },
    { value: "wide", size: undefined },
  ]);

  it("sorts the sizes, shares a stop between names that come to the same, and leaves out what was not drawn", () => {
    expect(stops).toEqual([
      { size: 208, values: ["rail", "side"] },
      { size: 320, values: ["list"] },
    ]);
  });

  it("stops at the one nearest the pointer", () => {
    expect(nearestStop(stops, 100)?.values).toEqual(["rail", "side"]);
    expect(nearestStop(stops, 263)?.values).toEqual(["rail", "side"]);
    expect(nearestStop(stops, 265)?.values).toEqual(["list"]);
    expect(nearestStop(stops, 900)?.values).toEqual(["list"]);
    expect(nearestStop([], 100)).toBeUndefined();
  });

  it("keeps the name the thing has when that is one of the stop's", () => {
    const shared = stops[0] as (typeof stops)[number];
    expect(stopValue(shared, "side")).toBe("side");
    expect(stopValue(shared, "list")).toBe("rail");
    expect(stopValue(shared, undefined)).toBe("rail");
  });
});

describe("which neighbor an edge sizes", () => {
  const sized = (name: string): Neighbor => ({ name, sizes: true, fills: false });
  const plain = (name: string): Neighbor => ({ name, sizes: false, fills: false });
  const filling = (name: string, sizes = true): Neighbor => ({ name, sizes, fills: true });

  it("is the one before it, when that has a size to set and is not set to fill", () => {
    expect(edgeRule(sized("Rail"), sized("List"), "width")).toEqual({ sizes: "before" });
    expect(edgeRule(sized("Rail"), filling("Column"), "width")).toEqual({ sizes: "before" });
  });

  it("is the one after it, when the one before is set to fill", () => {
    expect(edgeRule(filling("Column"), sized("Details"), "width")).toEqual({ sizes: "after" });
  });

  it("is neither, and says why", () => {
    expect(edgeRule(plain("Card"), sized("Composer"), "height")).toEqual({ sizes: undefined, why: "Card has no height to set" });
    expect(edgeRule(filling("Column"), filling("Column"), "width")).toEqual({ sizes: undefined, why: "Both are set to Fill" });
    expect(edgeRule(filling("Column"), plain("Card"), "width")).toEqual({ sizes: undefined, why: "Card has no width to set" });
  });
});

describe("a name from code as words", () => {
  it("splits it where the code does, and starts with a capital", () => {
    expect(sizeWords("rail")).toBe("Rail");
    expect(sizeWords("iconOnly")).toBe("Icon only");
    expect(sizeWords("icon_only")).toBe("Icon only");
    expect(sizeWords("icon-only")).toBe("Icon only");
    expect(sizeWords("imageURL")).toBe("Image URL");
    expect(sizeWords("2xl")).toBe("2xl");
    expect(sizeWords("")).toBe("");
  });
});
