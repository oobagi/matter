import { afterEach, describe, expect, it } from "vitest";
import { FILL_WIDTH, forgetFills, rememberFill, startWidth, withStartSizes } from "../src/client/app/sizing.ts";
import type { Item } from "../src/shared/board.ts";
import { describe as describeDefinition } from "../src/shared/definitions.ts";

const definitions = [
  describeDefinition({ name: "Reply Box", width: 608, render: () => null }),
  describeDefinition({ name: "Thread", width: 720, height: 640, render: () => null, states: [{ label: "Empty", node: null, height: 240 }, { label: "Bare", node: null }] }),
  describeDefinition({ name: "Composer", render: () => null }),
  describeDefinition({ name: "Button", render: () => null }),
];
const component = (id: string, name: string, rest: Record<string, unknown> = {}): Item => ({ id, type: "component", x: 0, y: 0, component: name, ...rest });

afterEach(() => forgetFills());

describe("withStartSizes", () => {
  it("gives a component with no size the width and height its definition names", () => {
    const [reply, thread] = withStartSizes([component("a", "reply-box"), component("b", "thread")], definitions);
    expect(reply).toEqual(component("a", "reply-box", { w: 608 }));
    expect(thread).toEqual(component("b", "thread", { w: 720, h: 640 }));
  });

  it("uses the state's size for a state, not the live component's", () => {
    const [empty, bare] = withStartSizes([component("a", "thread", { state: "Empty" }), component("b", "thread", { state: "Bare" })], definitions);
    expect(empty).toEqual(component("a", "thread", { state: "Empty", h: 240 }));
    expect(bare).toEqual(component("b", "thread", { state: "Bare" }));
  });

  it("fills in only the side the file leaves out", () => {
    const [wide, tall, both] = withStartSizes([component("a", "thread", { w: 500 }), component("b", "thread", { h: 300 }), component("c", "thread", { w: 500, h: 300 })], definitions);
    expect(wide).toEqual(component("a", "thread", { w: 500, h: 640 }));
    expect(tall).toEqual(component("b", "thread", { w: 720, h: 300 }));
    expect(both).toEqual(component("c", "thread", { w: 500, h: 300 }));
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
    const [reply, , composer] = definitions;
    expect(startWidth(reply!, undefined)).toBe(608);
    expect(startWidth(composer!, undefined)).toBeUndefined();
    rememberFill("composer", undefined, true);
    expect(startWidth(composer!, undefined)).toBe(FILL_WIDTH);
  });
});
