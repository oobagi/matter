import { afterEach, describe, expect, it } from "vitest";
import { boardSize, FILL_WIDTH, forgetFills, knownLook, rememberFill, rememberLook, startWidth, withStartSizes } from "../src/client/app/sizing.ts";
import type { Item } from "../src/shared/board.ts";
import { describe as describeDefinition } from "../src/shared/definitions.ts";

const definitions = [
  describeDefinition({ name: "Reply Box", width: 608, render: () => null }),
  describeDefinition({ name: "Thread", width: 720, height: 640, render: () => null, states: [{ label: "Empty", node: null, height: 240 }, { label: "Bare", node: null }] }),
  describeDefinition({ name: "Composer", render: () => null }),
  describeDefinition({ name: "Button", render: () => null }),
  describeDefinition({ name: "Keypad", width: 384, height: 600, render: () => null }),
];
const [reply, thread, composer, button, keypad] = definitions as [(typeof definitions)[number], (typeof definitions)[number], (typeof definitions)[number], (typeof definitions)[number], (typeof definitions)[number]];
const component = (id: string, name: string, rest: Record<string, unknown> = {}): Item => ({ id, type: "component", x: 0, y: 0, component: name, ...rest });
const BOTH = { width: true, height: true };
const NEITHER = { width: false, height: false };

afterEach(() => forgetFills());

describe("boardSize", () => {
  it("is not known until the component has been looked at", () => {
    expect(boardSize(reply, undefined)).toBeUndefined();
    expect(boardSize(button, undefined)).toBeUndefined();
  });

  it("is the size its definition asks for, on each side it takes the room on", () => {
    rememberLook(thread, undefined, BOTH);
    rememberLook(reply, undefined, { width: true, height: false });
    expect(boardSize(thread, undefined)).toEqual({ w: 720, h: 640 });
    expect(boardSize(reply, undefined)).toEqual({ w: 608 });
  });

  it("leaves out a side the component has a size of its own on, whatever its definition asks for", () => {
    rememberLook(keypad, undefined, NEITHER);
    rememberLook(thread, undefined, { width: false, height: true });
    expect(boardSize(keypad, undefined)).toEqual({});
    expect(boardSize(thread, undefined)).toEqual({ h: 640 });
  });

  it("is the standing width for one that takes the room and asks for no width", () => {
    rememberLook(composer, undefined, { width: true, height: false });
    expect(boardSize(composer, undefined)).toEqual({ w: FILL_WIDTH });
    // No height is made up for one that asks for none.
    rememberLook(composer, undefined, BOTH);
    expect(boardSize(composer, undefined)).toEqual({ w: FILL_WIDTH });
  });

  it("goes by what a tile or the details found, for one that asks for no size", () => {
    rememberFill("composer", undefined, true);
    rememberFill("button", undefined, false);
    expect(knownLook(composer, undefined)).toEqual({ width: true, height: false });
    expect(boardSize(composer, undefined)).toEqual({ w: FILL_WIDTH });
    expect(boardSize(button, undefined)).toEqual({});
    // One that asks for a size has to be looked at on a board: a tile only ever saw it at that size.
    rememberFill("reply-box", undefined, true);
    expect(knownLook(reply, undefined)).toBeUndefined();
  });

  it("keeps each state apart", () => {
    rememberLook(thread, "Empty", { width: true, height: true });
    expect(boardSize(thread, "Empty")).toEqual({ w: FILL_WIDTH, h: 240 });
    expect(boardSize(thread, "Bare")).toBeUndefined();
    expect(boardSize(thread, undefined)).toBeUndefined();
  });

  it("tells a tile what a look on a board found, when no width is asked for", () => {
    rememberLook(composer, undefined, { width: true, height: false });
    expect(startWidth(composer, undefined)).toBe(FILL_WIDTH);
  });
});

describe("withStartSizes", () => {
  it("gives a component with no size the one it starts at, once it has been looked at", () => {
    const items = [component("a", "reply-box"), component("b", "thread"), component("c", "keypad")];
    expect(withStartSizes(items, definitions)).toBe(items);
    rememberLook(reply, undefined, { width: true, height: false });
    rememberLook(thread, undefined, BOTH);
    rememberLook(keypad, undefined, NEITHER);
    expect(withStartSizes(items, definitions)).toEqual([component("a", "reply-box", { w: 608 }), component("b", "thread", { w: 720, h: 640 }), component("c", "keypad")]);
  });

  it("uses the state's size for a state, not the live component's", () => {
    rememberLook(thread, "Empty", BOTH);
    rememberLook(thread, "Bare", NEITHER);
    const [empty, bare] = withStartSizes([component("a", "thread", { state: "Empty" }), component("b", "thread", { state: "Bare" })], definitions);
    expect(empty).toEqual(component("a", "thread", { state: "Empty", w: FILL_WIDTH, h: 240 }));
    expect(bare).toEqual(component("b", "thread", { state: "Bare" }));
  });

  it("fills in only the side the file leaves out", () => {
    rememberLook(thread, undefined, BOTH);
    const [wide, tall, both] = withStartSizes([component("a", "thread", { w: 500 }), component("b", "thread", { h: 300 }), component("c", "thread", { w: 500, h: 300 })], definitions);
    expect(wide).toEqual(component("a", "thread", { w: 500, h: 640 }));
    expect(tall).toEqual(component("b", "thread", { w: 720, h: 300 }));
    expect(both).toEqual(component("c", "thread", { w: 500, h: 300 }));
  });

  it("never changes a size the file gives, even one the component does not take", () => {
    rememberLook(keypad, undefined, NEITHER);
    const items = [component("a", "keypad", { w: 384, h: 600 }), component("b", "keypad", { w: 384 })];
    expect(withStartSizes(items, definitions)).toBe(items);
  });

  it("leaves a component whose definition names no size to be measured, unless it is known to fill", () => {
    const items = [component("a", "composer"), component("b", "button")];
    expect(withStartSizes(items, definitions)).toBe(items);
    rememberFill("composer", undefined, true);
    rememberFill("button", undefined, false);
    expect(withStartSizes(items, definitions)).toEqual([component("a", "composer", { w: FILL_WIDTH }), component("b", "button")]);
  });

  it("gives back the same list when there is nothing to size", () => {
    const items: Item[] = [component("a", "thread", { w: 1, h: 2 }), component("b", "gone"), { id: "n", type: "note", x: 0, y: 0, w: 220, h: 220, color: "yellow", text: "" }];
    expect(withStartSizes(items, definitions)).toBe(items);
    expect(withStartSizes(items, [])).toBe(items);
  });
});

describe("startWidth", () => {
  it("is the definition's, or else the standing width for one known to fill", () => {
    expect(startWidth(reply, undefined)).toBe(608);
    expect(startWidth(composer, undefined)).toBeUndefined();
    rememberFill("composer", undefined, true);
    expect(startWidth(composer, undefined)).toBe(FILL_WIDTH);
  });
});
