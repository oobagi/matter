import { describe, expect, it } from "vitest";
import { heldIds, heldMark, ITEM_ATTRIBUTE } from "../src/shared/bridge.ts";

/** Enough of an element to read a mark from. */
const marked = (value: string | null) => ({ getAttribute: (name: string) => (name === ITEM_ATTRIBUTE ? value : null) }) as unknown as Element;

describe("the mark on what a held component drew", () => {
  it("reads one id", () => {
    expect(heldIds(marked(heldMark("component-a1b2c3")))).toEqual(["component-a1b2c3"]);
  });

  it("reads every id an element is shared by, outermost first", () => {
    expect(heldIds(marked(["outer", "inner"].map(heldMark).join(" ")))).toEqual(["outer", "inner"]);
  });

  it("keeps an id with a space or a quote in it whole", () => {
    const ids = ["my button", 'the "one"', "100%"];
    expect(heldIds(marked(ids.map(heldMark).join(" ")))).toEqual(ids);
  });

  it("reads none from an element with no mark", () => {
    expect(heldIds(marked(null))).toEqual([]);
    expect(heldIds(marked(""))).toEqual([]);
  });
});
