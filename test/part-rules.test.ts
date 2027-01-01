import { describe, expect, it } from "vitest";
import type { Part } from "../src/shared/bridge.ts";
import { madeOf, partAt, partBeside, partIn, partRows, partsAt, pathOf, pickPart, sameTrail, settle, trailTo, valueName, valueWords } from "../src/shared/parts.ts";
import { words } from "../src/shared/words.ts";

const part = (component: string, more: Partial<Part> = {}): Part => ({ component, says: "", values: [], parts: [], ...more });
const box = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });

/** A list with a heading, two filter buttons and three cards, each with a badge and a button. */
const card = (key: string, y: number): Part =>
  part("card", { key, says: key, box: box(0, y, 100, 40), parts: [part("badge", { says: "New", box: box(4, y + 24, 20, 12) }), part("button", { says: "Follow up", box: box(60, y + 24, 36, 12) })] });
const list: Part[] = [part("text", { says: "Inbox", box: box(0, 0, 60, 16) }), part("button", { says: "All", box: box(0, 20, 20, 12) }), part("button", { says: "Unpaid", box: box(24, 20, 30, 12) }), card("maple", 40), card("stump", 90), card("hedge", 140)];

describe("partsAt", () => {
  it("is the parts under a point, outermost first", () => {
    expect(partsAt(list, { x: 70, y: 70 })).toEqual([[3], [3, 1]]);
    expect(partsAt(list, { x: 30, y: 50 })).toEqual([[3]]);
    expect(partsAt(list, { x: 80, y: 5 })).toEqual([]);
  });

  it("takes the one drawn later of two that cover the point, and passes by one that is not drawn", () => {
    const over = [part("card", { box: box(0, 0, 50, 50) }), part("badge", { box: box(10, 10, 10, 10) }), part("button")];
    expect(partsAt(over, { x: 15, y: 15 })).toEqual([[1]]);
    expect(partsAt(over, { x: 40, y: 40 })).toEqual([[0]]);
  });
});

describe("pickPart", () => {
  const onButton = partsAt(list, { x: 70, y: 70 });
  const onCard = partsAt(list, { x: 30, y: 50 });
  const onOtherButton = partsAt(list, { x: 70, y: 120 });

  it("a click with no part selected picks the component", () => {
    expect(pickPart(onButton, undefined, "click")).toBeUndefined();
  });

  it("a click with a part selected picks at the same level", () => {
    // The card is selected: a press on its own button keeps it, and one on another card picks that card.
    expect(pickPart(onButton, [3], "click")).toEqual([3]);
    expect(pickPart(onOtherButton, [3], "click")).toEqual([4]);
    // Its badge is selected: the button beside it is picked, and in another card, the card.
    expect(pickPart(onButton, [3, 0], "click")).toEqual([3, 1]);
    expect(pickPart(onOtherButton, [3, 0], "click")).toEqual([4]);
    expect(pickPart(onCard, [3, 0], "click")).toEqual([3]);
  });

  it("a click on the component's own empty room picks the component", () => {
    expect(pickPart([], [3], "click")).toBeUndefined();
  });

  it("a double click goes one level in, toward the pointer, and stays on the deepest", () => {
    expect(pickPart(onButton, undefined, "drill")).toEqual([3]);
    expect(pickPart(onButton, [3], "drill")).toEqual([3, 1]);
    expect(pickPart(onButton, [3, 1], "drill")).toEqual([3, 1]);
    expect(pickPart(onCard, [3], "drill")).toEqual([3]);
    // Away from what is selected it picks what a click would.
    expect(pickPart(onOtherButton, [3], "drill")).toEqual([4]);
    expect(pickPart([], undefined, "drill")).toBeUndefined();
  });

  it("with Command or Control it picks the deepest", () => {
    expect(pickPart(onButton, undefined, "deepest")).toEqual([3, 1]);
    expect(pickPart(onButton, [0], "deepest")).toEqual([3, 1]);
    expect(pickPart([], [0], "deepest")).toBeUndefined();
  });
});

describe("stepping", () => {
  it("Enter goes to the first part inside, or nowhere", () => {
    expect(partIn(list, [])).toEqual([0]);
    expect(partIn(list, [3])).toEqual([3, 0]);
    expect(partIn(list, [0])).toBeUndefined();
    expect(partIn([], [])).toBeUndefined();
  });

  it("Tab goes to the next in the same holder, round the ends", () => {
    expect(partBeside(list, [0], false)).toEqual([1]);
    expect(partBeside(list, [5], false)).toEqual([0]);
    expect(partBeside(list, [0], true)).toEqual([5]);
    expect(partBeside(list, [3, 1], false)).toEqual([3, 0]);
    expect(partBeside([part("card", { parts: [part("badge")] })], [0, 0], false)).toBeUndefined();
    expect(partBeside(list, [], false)).toBeUndefined();
  });
});

describe("settle", () => {
  const trail = (path: number[]) => trailTo(list, path) ?? [];

  it("remembers a place with what is there", () => {
    expect(trail([3, 1])).toEqual([{ index: 3, component: "card", key: "maple" }, { index: 1, component: "button" }]);
    expect(trailTo(list, [9])).toBeUndefined();
    expect(trailTo(list, [])).toBeUndefined();
    expect(pathOf(trail([3, 1]))).toEqual([3, 1]);
    expect(partAt(list, [3, 1])?.says).toBe("Follow up");
  });

  it("keeps a part that is still there", () => {
    expect(settle(list, trail([3, 1]))).toEqual(trail([3, 1]));
    expect(sameTrail(settle(list, trail([1])), trail([1]))).toBe(true);
  });

  it("follows a keyed part to its new place in a list that changed its order", () => {
    const turned = [list[0], list[1], list[2], list[5], list[4], list[3]] as Part[];
    expect(pathOf(settle(turned, trail([3, 1])))).toEqual([5, 1]);
  });

  it("falls back to the nearest thing still there", () => {
    // The maple card went: a part that was in it is left with nothing, which is the component.
    const without = list.filter((one) => one.key !== "maple");
    expect(settle(without, trail([3, 1]))).toEqual([]);
    // The card is there and its button is not: the card.
    const bare = list.map((one) => (one.key === "maple" ? { ...one, parts: [one.parts[0] as Part] } : one));
    expect(pathOf(settle(bare, trail([3, 1])))).toEqual([3]);
    // An unkeyed part whose place now holds another kind of thing is gone.
    expect(settle([part("badge"), ...list.slice(1)], trail([0]))).toEqual([]);
  });

  it("takes a part of the same kind in the same place for the same one", () => {
    const changed = list.map((one, index) => (index === 1 ? part("button", { says: "Everything" }) : one));
    expect(pathOf(settle(changed, trail([1])))).toEqual([1]);
  });
});

describe("partRows", () => {
  const cards = (count: number) => Array.from({ length: count }, (_, index) => part("card", { says: `Job ${index}` }));
  const shape = (rows: ReturnType<typeof partRows>) => rows.map((row) => (row.kind === "part" ? row.index : `${row.count} more`));

  it("shows a short list whole", () => {
    expect(shape(partRows([part("text"), ...cards(6)]))).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("cuts a run of more than six of one kind at five", () => {
    expect(shape(partRows([part("text"), part("button"), ...cards(40), part("button")]))).toEqual([0, 1, 2, 3, 4, 5, 6, "35 more", 42]);
  });

  it("shows more of a run when asked, by where the run starts", () => {
    const rows = partRows([part("text"), ...cards(80)], (run) => (run === 1 ? 50 : 0));
    expect(rows.length).toBe(1 + 55 + 1);
    expect(rows.at(-1)).toEqual({ kind: "more", run: 1, count: 25 });
    expect(shape(partRows(cards(40), () => 50))).toEqual(Array.from({ length: 40 }, (_, index) => index));
  });

  it("gives the selected part a row of its own after the five", () => {
    expect(shape(partRows(cards(40), undefined, 20))).toEqual([0, 1, 2, 3, 4, 20, "34 more"]);
    expect(shape(partRows(cards(40), undefined, 3))).toEqual([0, 1, 2, 3, 4, "35 more"]);
  });

  it("never leaves one more", () => {
    expect(shape(partRows(cards(7), undefined, 6))).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(shape(partRows(cards(56), () => 50))).toEqual(Array.from({ length: 56 }, (_, index) => index));
    expect(shape(partRows(cards(7)))).toEqual([0, 1, 2, 3, 4, "2 more"]);
  });
});

describe("madeOf", () => {
  it("is one entry for each kind, in the order they are first drawn, with what each says", () => {
    expect(madeOf(list)).toEqual([
      { component: "text", says: ["Inbox"] },
      { component: "button", says: ["All", "Unpaid"] },
      { component: "card", says: ["maple", "stump", "hedge"] },
    ]);
    expect(madeOf([])).toEqual([]);
  });
});

describe("values as words", () => {
  it("reads each kind of value", () => {
    expect(valueWords("Stump grinding")).toBe("Stump grinding");
    expect(valueWords("secondary", ["primary", "secondary"])).toBe("Secondary");
    expect(valueWords("secondary")).toBe("secondary");
    expect(valueWords(3)).toBe("3");
    expect(valueWords(true)).toBe("On");
    expect(valueWords(false)).toBe("Off");
    expect(valueWords({ components: ["Badge", "Button"] })).toBe("Badge, Button");
    expect(valueWords({ components: ["Item", "Item", "Item", "Item", "Item", "Item", "Item"] })).toBe("Item x 7");
    expect(valueWords({ components: ["Header", "Item", "Item", "Footer", "Item"] })).toBe("Header, Item x 2, Footer, Item");
    expect(valueWords({ items: ["Newest first", "Oldest first"], count: 2 })).toBe("Newest first, Oldest first");
    expect(valueWords({ items: ["a", "b", "c", "d", "e"], count: 40 })).toBe("40 items");
    expect(valueWords({ items: [], count: 1 })).toBe("1 item");
  });

  it("names the rows", () => {
    expect(valueName("children", "Follow up")).toBe("Text");
    expect(valueName("children", { components: ["Badge"] })).toBe("Main");
    expect(valueName("iconOnly", true)).toBe("Icon only");
    expect(words("imageURL")).toBe("Image URL");
  });
});
