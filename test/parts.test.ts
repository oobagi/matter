import { createContext, createElement, forwardRef, Fragment, memo, type ReactElement, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { drawnNodes, kindOf, learn, noKinds, oneLine, partsUnder, principal, saidBy, valuesOf, type Fiber, type Kinds, type PartsHost } from "../src/runtime/parts.ts";
import type { Part } from "../src/shared/bridge.ts";

function Button(_props: Record<string, unknown>): ReactNode {
  return null;
}
function Card(_props: Record<string, unknown>): ReactNode {
  return null;
}
function Badge(_props: Record<string, unknown>): ReactNode {
  return null;
}
function JobList(_props: Record<string, unknown>): ReactNode {
  return null;
}
function Helper(_props: Record<string, unknown>): ReactNode {
  return null;
}
function Tooltip(_props: Record<string, unknown>): ReactNode {
  return null;
}
/** Stands in for Matter's own element around a component that was put there on the board. */
function Held(_props: { node: { id: string; component: string } }): ReactNode {
  return null;
}
/** A component with a name another one has, as after a hot update or in another file. */
function named(name: string): () => ReactNode {
  const made = (): ReactNode => null;
  Object.defineProperty(made, "name", { value: name });
  return made;
}
const Theme = createContext("light");
const Fancy = memo(function Fancy(_props: Record<string, unknown>): ReactNode {
  return null;
});
const Field = forwardRef<HTMLInputElement, { label?: string }>(function Field() {
  return null;
});

/** A record as React keeps one, with what it drew under it. */
function fiber(type: unknown, props: Record<string, unknown> = {}, children: Fiber[] = [], more: Partial<Fiber> = {}): Fiber {
  const made: Fiber = { type, elementType: type, key: null, return: null, child: children[0] ?? null, sibling: null, memoizedProps: props, stateNode: null, ...more };
  children.forEach((child, index) => {
    child.return = made;
    child.sibling = children[index + 1] ?? null;
  });
  return made;
}
/** An element of the page, as a record: what it says stands in for where it is. */
const el = (says: string, children: Fiber[] = []): Fiber => fiber("div", {}, children, { stateNode: { says } });

function kindsOf(definitions: Record<string, ReactNode>): Kinds {
  const kinds = noKinds();
  for (const [id, node] of Object.entries(definitions)) learn(kinds, id, node);
  return kinds;
}

const NAMES: Record<string, string> = { button: "Button", card: "Card", badge: "Badge", "job-list": "Job List" };

function host(kinds: Kinds): PartsHost {
  return {
    kinds,
    isHeld: (record) => record.type === Held,
    heldName: (element) => (element.type === Held ? NAMES[(element.props as { node: { component: string } }).node.component] : undefined),
    nameFor: (id) => NAMES[id],
    look: (nodes) => ({ says: (nodes as { says?: string }[]).map((node) => node.says ?? "").join("|") }),
  };
}

const sample = kindsOf({ button: createElement(Button, null, "Send"), card: createElement(Card, { title: "A" }), badge: createElement(Badge), "job-list": createElement(JobList) });
const names = (parts: Part[]): unknown => parts.map((part) => (part.parts.length > 0 ? [part.component, names(part.parts)] : part.component));

describe("principal", () => {
  it("is the component a definition returns", () => {
    expect(principal(createElement(Button, null, "Send"))).toBe(Button);
    expect(principal(createElement(Fancy))).toBe(Fancy);
    expect(principal(createElement(Field))).toBe(Field);
  });

  it("looks through plain elements, fragments and providers around one thing", () => {
    expect(principal(createElement("div", { className: "p-4" }, createElement(Card)))).toBe(Card);
    expect(principal(createElement(Fragment, null, null, createElement(Card), false))).toBe(Card);
    expect(principal(createElement(Theme.Provider, { value: "dark" }, createElement(Card)))).toBe(Card);
    expect(principal([createElement(Card, { key: "a" })])).toBe(Card);
  });

  it("stops at the first component, whatever it holds", () => {
    expect(principal(createElement(Tooltip, { text: "Hi" }, createElement(Button)))).toBe(Tooltip);
  });

  it("is nothing for several things, words or nothing", () => {
    expect(principal(createElement("div", null, createElement(Card), createElement(Card)))).toBeUndefined();
    expect(principal("words")).toBeUndefined();
    expect(principal(null)).toBeUndefined();
    expect(principal(createElement("hr"))).toBeUndefined();
  });
});

describe("learn and kindOf", () => {
  it("matches a drawn component to its definition by the component itself", () => {
    expect(kindOf(sample, fiber(Button))).toBe("button");
    expect(kindOf(sample, fiber(Card))).toBe("card");
    expect(kindOf(sample, fiber(Helper))).toBeUndefined();
    expect(kindOf(sample, fiber("div"))).toBeUndefined();
    expect(kindOf(sample, fiber(Theme.Provider))).toBeUndefined();
  });

  it("matches the component an element named, when React draws a newer copy of it", () => {
    const newer = named("Card");
    expect(kindOf(sample, fiber(newer, {}, [], { elementType: Card }))).toBe("card");
  });

  it("falls back to the name only for a component the definitions no longer hold", () => {
    const replaced = named("Card");
    expect(kindOf(sample, fiber(replaced))).toBe("card");
  });

  it("does not go by a name two definitions' components share", () => {
    const other = named("Button");
    const kinds = kindsOf({ button: createElement(Button), "icon-button": createElement(other) });
    const third = named("Button");
    expect(kindOf(kinds, fiber(Button))).toBe("button");
    expect(kindOf(kinds, fiber(other))).toBe("icon-button");
    expect(kindOf(kinds, fiber(third))).toBeUndefined();
  });

  it("gives a component two definitions show to the one named after it", () => {
    const kinds = kindsOf({ "primary-button": createElement(Button, { kind: "primary" }), button: createElement(Button) });
    expect(kindOf(kinds, fiber(Button))).toBe("button");
    const first = kindsOf({ "send-button": createElement(Button), "save-button": createElement(Button) });
    expect(kindOf(first, fiber(Button))).toBe("send-button");
  });

  it("matches a component wrapped by memo or forwardRef", () => {
    const kinds = kindsOf({ fancy: createElement(Fancy), field: createElement(Field) });
    expect(kindOf(kinds, fiber(Fancy))).toBe("fancy");
    // A plain function wrapped by `memo` is drawn as the function, and still named by the wrapper.
    expect(kindOf(kinds, fiber((Fancy as unknown as { type: unknown }).type, {}, [], { elementType: Fancy }))).toBe("fancy");
    expect(kindOf(kinds, fiber(Field))).toBe("field");
  });
});

describe("partsUnder", () => {
  it("lists the components with a definition, in order, with what is in each", () => {
    const top = fiber(null, {}, [
      fiber(JobList, {}, [
        el("list", [
          fiber(Button, { children: "All" }, [el("All")]),
          fiber(Card, { title: "Maple removal" }, [el("Maple removal", [fiber(Badge, { children: "New" }, [el("New")]), fiber(Button, { children: "Follow up" }, [el("Follow up")])])], { key: "maple" }),
          fiber(Card, { title: "Stump grinding" }, [el("Stump grinding")], { key: "stump" }),
        ]),
      ]),
    ]);
    const parts = partsUnder(top, "job-list", host(sample));
    expect(names(parts)).toEqual(["button", ["card", ["badge", "button"]], "card"]);
    expect(parts.map((part) => part.says)).toEqual(["All", "Maple removal", "Stump grinding"]);
    expect(parts.map((part) => part.key)).toEqual([undefined, "maple", "stump"]);
    expect(parts[1]?.values).toEqual([{ name: "title", value: "Maple removal" }]);
  });

  it("looks through the component itself, once", () => {
    const top = fiber(null, {}, [fiber(Card, {}, [el("outer", [fiber(Card, {}, [el("inner")])])])]);
    expect(names(partsUnder(top, "card", host(sample)))).toEqual(["card"]);
    expect(partsUnder(top, "card", host(sample))[0]?.says).toBe("inner");
    // Asked about as something else, the outer one is a part too.
    expect(names(partsUnder(top, "job-list", host(sample)))).toEqual([["card", ["card"]]]);
  });

  it("knows the component itself when another definition is named after it", () => {
    const kinds = kindsOf({ "primary-button": createElement(Button, { kind: "primary" }), button: createElement(Button) });
    const top = fiber(null, {}, [fiber(Button, {}, [el("Send")])]);
    expect(partsUnder(top, "primary-button", host(kinds))).toEqual([]);
  });

  it("moves what helpers, wrappers and providers hold up a level", () => {
    const top = fiber(null, {}, [fiber(JobList, {}, [fiber(Theme.Provider, {}, [fiber(Helper, {}, [el("row", [fiber(Button, {}, [el("One")])]), fiber(Helper, {}, [fiber(Badge, {}, [el("Two")])])])])])]);
    expect(names(partsUnder(top, "job-list", host(sample)))).toEqual(["button", "badge"]);
  });

  it("leaves out what was put there on the board, and everything in it", () => {
    const top = fiber(null, {}, [fiber(Card, {}, [el("card", [fiber(Held, { node: { id: "b1", component: "button" } }, [fiber(Button, {}, [el("Dropped")])]), fiber(Badge, {}, [el("Own")])])])]);
    expect(names(partsUnder(top, "card", host(sample)))).toEqual(["badge"]);
  });

  it("counts a component wrapped by memo once", () => {
    const kinds = kindsOf({ fancy: createElement(Fancy), "job-list": createElement(JobList) });
    const inner = (Fancy as unknown as { type: unknown }).type;
    const kindsBoth = kindsOf({ fancy: createElement(Fancy), inner: createElement(inner as never), "job-list": createElement(JobList) });
    const top = () => fiber(null, {}, [fiber(JobList, {}, [fiber(Fancy, {}, [fiber(inner, {}, [el("Fancy")])])])]);
    expect(names(partsUnder(top(), "job-list", host(kinds)))).toEqual(["fancy"]);
    expect(partsUnder(top(), "job-list", host(kinds))[0]?.says).toBe("Fancy");
    expect(names(partsUnder(top(), "job-list", host(kindsBoth)))).toEqual([["fancy", ["inner"]]]);
  });

  it("looks through a component whose definition says it is no part", () => {
    const kinds = kindsOf({ button: createElement(Button), card: createElement(Card), tooltip: createElement(Tooltip), "job-list": createElement(JobList) });
    const top = () => fiber(null, {}, [fiber(JobList, {}, [fiber(Tooltip, {}, [el("area", [fiber(Card, {}, [el("One", [fiber(Tooltip, {}, [fiber(Button, {}, [el("Close")])])])]), fiber(Card, {}, [el("Two")])])])])]);
    expect(names(partsUnder(top(), "job-list", host(kinds)))).toEqual([["tooltip", [["card", [["tooltip", ["button"]]]], "card"]]]);
    kinds.passed.add("tooltip");
    expect(names(partsUnder(top(), "job-list", host(kinds)))).toEqual([["card", ["button"]], "card"]);
    // It is still itself on a board, and what it holds is what a slot is read as.
    expect(names(partsUnder(fiber(null, {}, [fiber(Tooltip, {}, [fiber(Button, {}, [el("Close")])])]), "tooltip", host(kinds)))).toEqual(["button"]);
    expect(valuesOf({ children: createElement(Tooltip, null, createElement(Card), createElement(Card)) }, host(kinds))).toEqual([{ name: "children", value: { components: ["Card", "Card"] } }]);
  });

  it("says what a part was given before what it draws", () => {
    const top = fiber(null, {}, [
      fiber(JobList, {}, [
        fiber(Card, { size: "ml", name: "Maria Lopez", preview: "See you at nine" }, [el("M")]),
        fiber(Card, { size: "ml", preview: "See you at nine", href: "/jobs/3" }, [el("D")]),
        fiber(Button, { variant: "ghost", children: "Send" }, [el("9:30")]),
        fiber(Button, { variant: "ghost" }, [el("Drawn")]),
      ]),
    ]);
    expect(partsUnder(top, "job-list", host(sample)).map((part) => part.says)).toEqual(["Maria Lopez", "See you at nine", "Send", "Drawn"]);
  });

  it("is nothing when the component draws none of the project's own", () => {
    expect(partsUnder(fiber(null, {}, [fiber(Button, {}, [el("Send")])]), "button", host(sample))).toEqual([]);
    expect(partsUnder(fiber(null), "button", host(sample))).toEqual([]);
  });
});

describe("drawnNodes", () => {
  it("is the outermost elements and bare words, and nothing from a portal", () => {
    const words = { nodeType: 3, says: "bare" };
    const portal = fiber(null, {}, [el("elsewhere")], { stateNode: { containerInfo: {} } });
    const drew = fiber(Card, {}, [fiber(Helper, {}, [el("one", [el("inside")])]), fiber(null, {}, [], { stateNode: words }), portal, el("two")]);
    expect((drawnNodes(drew) as { says: string }[]).map((node) => node.says)).toEqual(["one", "bare", "two"]);
  });
});

describe("valuesOf", () => {
  const read = (props: Record<string, unknown>) => valuesOf(props, host(sample));
  const held = (component: string): ReactElement => createElement(Held, { node: { id: component, component } });

  it("keeps words, numbers and toggles as they are, in the project's order", () => {
    expect(read({ title: "Stump grinding", count: 3, disabled: false, kind: "secondary" })).toEqual([
      { name: "title", value: "Stump grinding" },
      { name: "count", value: 3 },
      { name: "disabled", value: false },
      { name: "kind", value: "secondary" },
    ]);
  });

  it("leaves out handlers, looks, wiring and what was not given", () => {
    expect(read({ onClick: () => {}, style: { color: "red" }, className: "p-4", ref: { current: null }, key: "a", missing: undefined, none: null, empty: "" })).toEqual([]);
  });

  it("reads children as words, or as the names of the components in them", () => {
    expect(read({ children: "Follow up" })).toEqual([{ name: "children", value: "Follow up" }]);
    expect(read({ children: ["Follow", " ", "up"] })).toEqual([{ name: "children", value: "Follow up" }]);
    expect(read({ children: [createElement(Badge, { key: "a" }, "New"), createElement("div", { key: "b" }, createElement(Button, null, "Go"))] })).toEqual([{ name: "children", value: { components: ["Badge", "Button"] } }]);
    expect(read({ children: createElement(Helper) })).toEqual([{ name: "children", value: { components: ["Helper"] } }]);
    expect(read({ children: [held("button")] })).toEqual([{ name: "children", value: { components: ["Button"] } }]);
    expect(read({ children: createElement("hr") })).toEqual([]);
  });

  it("reads a component handed over under another name the same way", () => {
    expect(read({ action: createElement(Button, null, "Go") })).toEqual([{ name: "action", value: { components: ["Button"] } }]);
  });

  it("reads a list as the words of its first few things and how many there are", () => {
    expect(read({ options: ["Newest first", "Oldest first"] })).toEqual([{ name: "options", value: { items: ["Newest first", "Oldest first"], count: 2 } }]);
    const jobs = Array.from({ length: 40 }, (_, index) => ({ id: index, title: `Job ${index}` }));
    expect(read({ jobs })).toEqual([{ name: "jobs", value: { items: ["Job 0", "Job 1", "Job 2", "Job 3", "Job 4"], count: 40 } }]);
    expect(read({ rows: [{ id: 1 }, { id: 2 }] })).toEqual([{ name: "rows", value: { items: [], count: 2 } }]);
  });

  it("reads an object by its label, title or name, and leaves out one with none", () => {
    expect(read({ job: { id: 4, title: "Hedge trim" }, customer: { name: "Ada" }, tag: { label: "New", title: "ignored" }, point: { x: 1, y: 2 }, when: new Date(0) })).toEqual([
      { name: "job", value: "Hedge trim" },
      { name: "customer", value: "Ada" },
      { name: "tag", value: "New" },
    ]);
  });
});

describe("saidBy", () => {
  const given = (props: Record<string, unknown>) => valuesOf(props, host(sample));

  it("asks for a name, then a title, then a label", () => {
    expect(saidBy(given({ label: "Jobs", title: "All jobs", name: "jobs" }), undefined)).toBe("jobs");
    expect(saidBy(given({ label: "Jobs", title: "All jobs" }), undefined)).toBe("All jobs");
    expect(saidBy(given({ label: 3 }), undefined)).toBe("3");
    expect(saidBy(given({ name: "circle-check" }), { name: { type: "select", options: ["circle-check", "house"], value: "house" } })).toBe("Circle check");
    expect(saidBy(given({ name: "circle-check" }), undefined)).toBe("circle-check");
  });

  it("then takes other words, and passes by names from code, paths and numbers", () => {
    expect(saidBy(given({ size: "ml", tone: "ghost", href: "/jobs/3", time: "9:30", status: "Urgent" }), undefined)).toBe("Urgent");
    expect(saidBy(given({ kind: "iconOnly", "data-state": "Open now", hint: "Opens the job" }), undefined)).toBe("Opens the job");
    expect(saidBy(given({ size: "ml", unread: 2, open: true }), undefined)).toBe("");
  });

  it("goes by the control a value has, when it has one", () => {
    const controls = { tone: { type: "select", options: ["Quiet", "Loud"], value: "Quiet" }, text: { type: "text", value: "" } } as const;
    expect(saidBy(given({ tone: "Loud", text: "new" }), controls)).toBe("new");
    expect(saidBy(given({ tone: "Loud" }), controls)).toBe("");
  });

  it("takes the words between its tags last, and not components", () => {
    expect(saidBy(given({ children: "Follow up", hint: "Sends a text" }), undefined)).toBe("Sends a text");
    expect(saidBy(given({ children: "Follow up" }), undefined)).toBe("Follow up");
    expect(saidBy(given({ children: createElement(Badge) }), undefined)).toBe("");
  });
});

describe("oneLine", () => {
  it("puts words on one line and cuts a long run", () => {
    expect(oneLine("  Maple\n   removal ")).toBe("Maple removal");
    expect(oneLine("a".repeat(300)).length).toBe(120);
  });
});
