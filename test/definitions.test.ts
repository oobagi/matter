import { describe, expect, it } from "vitest";
import { controlValues, definitionsById, describe as describeDefinition, filledSides, findDefinitions, firstState, missingReason, startSize, textControl, type Control, type Definition } from "../src/shared/definitions.ts";

const button: Definition = {
  name: "Split Button",
  group: "Controls",
  about: "Two halves.",
  controls: { kind: { type: "select", options: ["primary", "secondary"], value: "primary" }, busy: { type: "toggle", value: false } },
  render: () => null,
  states: [
    { label: "Default", node: null },
    { label: "Wide", node: null, wide: true },
    { label: "Half", node: null, wide: "half" },
    { label: "Exact", node: null, width: 300 },
  ],
  props: { kind: "primary | secondary" },
};
const badge: Definition = { name: "Badge", states: [{ label: "Only", node: null }] };

describe("definitionsById", () => {
  it("finds each by its id, the first of two with one id, in one map for each list", () => {
    const first = { id: "a", name: "First" };
    const list = [first, { id: "b", name: "Other" }, { id: "a", name: "Second" }];
    expect(definitionsById(list).get("a")).toBe(first);
    expect(definitionsById(list).get("none")).toBeUndefined();
    expect(definitionsById(list)).toBe(definitionsById(list));
    expect(definitionsById([...list])).not.toBe(definitionsById(list));
  });
});

describe("missingReason", () => {
  it("says nothing until the project's definitions have been read", () => {
    expect(missingReason({ component: "shell" }, undefined, false)).toBeUndefined();
    expect(missingReason({ component: "shell" }, undefined, true)).toBe(`No component has the id "shell".`);
  });

  it("knows a state that is not there from one that is", () => {
    const info = describeDefinition(badge);
    expect(missingReason({ component: "badge" }, info, true)).toBeUndefined();
    expect(missingReason({ component: "badge", state: "Only" }, info, true)).toBeUndefined();
    expect(missingReason({ component: "badge", state: "Gone" }, info, true)).toBe(`Badge has no state named "Gone".`);
  });
});

describe("findDefinitions", () => {
  it("reads the default export", () => {
    expect(findDefinitions({ default: [button, badge], other: [badge] })).toEqual([button, badge]);
  });

  it("reads the export it is told to", () => {
    expect(findDefinitions({ default: [button], families: [badge] }, "families")).toEqual([badge]);
    expect(findDefinitions({ families: [badge] }, "missing")).toEqual([]);
  });

  it("finds the lists itself when there is no default", () => {
    expect(findDefinitions({ families: [button, badge], groups: ["Controls"], helper: () => {} })).toEqual([button, badge]);
  });

  it("skips what is not a definition", () => {
    expect(findDefinitions({ default: [button, { name: "No render or states" }, null, "text"] })).toEqual([button]);
  });
});

describe("describe", () => {
  it("makes the id from the name and keeps the serializable half", () => {
    expect(describeDefinition(button)).toEqual({
      id: "split-button",
      name: "Split Button",
      group: "Controls",
      about: "Two halves.",
      controls: button.controls,
      live: true,
      slots: [],
      states: [{ label: "Default" }, { label: "Wide", width: 720 }, { label: "Half", width: 384 }, { label: "Exact", width: 300 }],
      props: { kind: "primary | secondary" },
    });
  });

  it("fills the gaps of a bare definition", () => {
    expect(describeDefinition(badge)).toEqual({ id: "badge", name: "Badge", group: "Components", about: "", controls: {}, live: false, slots: [], states: [{ label: "Only" }], props: {} });
  });
});

describe("background", () => {
  const base: Definition = { name: "Reply Box", render: () => null };
  it("is kept as it is written, for Matter to read inside a theme", () => {
    expect(describeDefinition({ ...base, background: " var(--color-sheet) " }).background).toBe("var(--color-sheet)");
  });
  it("is left out when a definition names none, or names nothing", () => {
    expect("background" in describeDefinition(base)).toBe(false);
    expect("background" in describeDefinition({ ...base, background: "  " })).toBe(false);
    expect("background" in describeDefinition({ ...base, background: 4 as unknown as string })).toBe(false);
  });
});

describe("startSize", () => {
  const sized: Definition = {
    name: "Sheet",
    width: 480,
    height: 320,
    render: () => null,
    states: [
      { label: "Short", node: null, height: 120 },
      { label: "Wide", node: null, wide: true, height: 0 },
      { label: "Plain", node: null },
    ],
  };
  const info = describeDefinition(sized);

  it("keeps the width and height a definition and its states name", () => {
    expect(info.width).toBe(480);
    expect(info.height).toBe(320);
    expect(info.states).toEqual([{ label: "Short", height: 120 }, { label: "Wide", width: 720 }, { label: "Plain" }]);
  });

  it("is the definition's own for the live component, and the state's for a state", () => {
    expect(startSize(info, undefined)).toEqual({ width: 480, height: 320 });
    expect(startSize(info, "Short")).toEqual({ height: 120 });
    expect(startSize(info, "Wide")).toEqual({ width: 720 });
    expect(startSize(info, "Plain")).toEqual({});
    expect(startSize(info, "Gone")).toEqual({});
  });

  it("starts live when it can, or else on the first state", () => {
    expect(firstState(info)).toBeUndefined();
    expect(firstState(describeDefinition(badge))).toBe("Only");
    expect(firstState(describeDefinition({ name: "Empty", states: [] }))).toBeUndefined();
  });
});

describe("controlValues", () => {
  it("starts from each control's value and lays an item's own on top", () => {
    expect(controlValues(button.controls ?? {}, { busy: true })).toEqual({ kind: "primary", busy: true });
  });
});

describe("slots", () => {
  it("are the places a live component lists for other components", () => {
    expect(describeDefinition({ name: "Card", slots: ["children", "footer"], render: () => null }).slots).toEqual(["children", "footer"]);
  });

  it("are none for a component with only states, which is a fixed picture", () => {
    expect(describeDefinition({ name: "Card", slots: ["children"], states: [{ label: "Only", node: null }] }).slots).toEqual([]);
  });

  it("leave out what is not a name", () => {
    expect(describeDefinition({ name: "Card", slots: ["children", "", 3] as unknown as string[], render: () => null }).slots).toEqual(["children"]);
  });
});

describe("filledSides", () => {
  const header = describeDefinition({ name: "Header", width: 640, render: () => null, states: [{ label: "Title", width: 640, node: null }] });

  it("are the sides a definition names, for the live component", () => {
    expect(filledSides(header, undefined)).toEqual(["width"]);
    expect(filledSides(describeDefinition({ name: "Pane", width: 320, height: 400, render: () => null }), undefined)).toEqual(["width", "height"]);
    expect(filledSides(describeDefinition({ name: "Thread", height: 640, render: () => null }), undefined)).toEqual(["height"]);
  });

  it("are none when it names no size: it keeps its own", () => {
    expect(filledSides(describeDefinition({ name: "Button", render: () => null }), undefined)).toEqual([]);
  });

  it("are none for a state, which is drawn as it is written, whatever width it has", () => {
    expect(filledSides(header, "Title")).toEqual([]);
    expect(filledSides(describeDefinition({ name: "Picture", width: 320, states: [{ label: "Only", node: null }] }), undefined)).toEqual([]);
  });
});

describe("textControl", () => {
  const controls: Record<string, Control> = {
    title: { type: "text", value: "Maple removal" },
    body: { type: "text", value: "Quote sent Tuesday." },
    tone: { type: "select", options: ["good", "Maple removal"], value: "good" },
    count: { type: "number", value: 3 },
  };

  it("is the text control that holds exactly these words", () => {
    expect(textControl(controls, undefined, "Maple removal")).toBe("title");
    expect(textControl(controls, undefined, "Quote sent Tuesday.")).toBe("body");
  });

  it("goes by an item's own value over the control's starting one", () => {
    expect(textControl(controls, { title: "Oak pruning" }, "Oak pruning")).toBe("title");
    expect(textControl(controls, { title: "Oak pruning" }, "Maple removal")).toBeUndefined();
  });

  it("is none for words no text control holds, for part of them, and for no words", () => {
    expect(textControl(controls, undefined, "Follow up")).toBeUndefined();
    expect(textControl(controls, undefined, "Maple")).toBeUndefined();
    expect(textControl(controls, { title: "" }, "")).toBeUndefined();
    expect(textControl(controls, { tone: "Maple removal", title: "x" }, "Maple removal")).toBeUndefined();
    expect(textControl(controls, undefined, "3")).toBeUndefined();
  });

  it("is none when two text controls hold the same words, since either could have drawn them", () => {
    expect(textControl(controls, { body: "Maple removal" }, "Maple removal")).toBeUndefined();
  });
});
