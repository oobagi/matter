import { describe, expect, it } from "vitest";
import { controlValues, describe as describeDefinition, findDefinitions, type Definition } from "../src/shared/definitions.ts";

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
      states: [{ label: "Default" }, { label: "Wide", width: 720 }, { label: "Half", width: 384 }, { label: "Exact", width: 300 }],
      props: { kind: "primary | secondary" },
    });
  });

  it("fills the gaps of a bare definition", () => {
    expect(describeDefinition(badge)).toEqual({ id: "badge", name: "Badge", group: "Components", about: "", controls: {}, live: false, states: [{ label: "Only" }], props: {} });
  });
});

describe("controlValues", () => {
  it("starts from each control's value and lays an item's own on top", () => {
    expect(controlValues(button.controls ?? {}, { busy: true })).toEqual({ kind: "primary", busy: true });
  });
});
