import { describe, expect, it } from "vitest";
import type { Control, DefinitionInfo } from "../src/shared/definitions.ts";
import { layoutConfig, layoutControls, layoutPatch, layoutValues, resolveLayout, sizeControl, sizingControls } from "../src/shared/layout.ts";

const select = (options: string[], value = options[0] as string): Control => ({ type: "select", options, value });
const toggle = (value = false): Control => ({ type: "toggle", value });
const definition = (name: string, controls: Record<string, Control>, more: Partial<DefinitionInfo> = {}): DefinitionInfo => ({ id: name.toLowerCase(), name, group: "Layout", states: [], controls, live: true, slots: ["children"], ...more }) as DefinitionInfo;

/** A layout component whose controls go by the usual names. */
const stack = definition("Stack", {
  direction: select(["column", "row"]),
  gap: select(["none", "small", "medium", "large"], "medium"),
  padding: select(["none", "small", "medium", "large"], "none"),
  align: select(["stretch", "start", "center", "end"]),
  justify: select(["start", "center", "end", "between"]),
  surface: select(["none", "page", "card"]),
  grow: toggle(),
  fill: toggle(),
});

/** One that names everything its own way. */
const box = definition("Box", {
  axis: select(["y", "x"]),
  space: { type: "number", value: 8, min: 0, max: 64, step: 4 },
  inset: { type: "number", value: 0 },
  cross: select(["top", "middle", "bottom"]),
  main: select(["leading", "trailing", "apart"]),
  expand: toggle(),
  tone: select(["plain", "raised"]),
});

const button = definition("Button", { label: { type: "text", value: "Save" }, expand: toggle() }, { slots: [] });

describe("what a config says of the layout component", () => {
  it("takes a name alone as the component", () => {
    expect(layoutConfig("Stack")).toEqual({ component: "Stack" });
    expect(layoutConfig("  ")).toBeUndefined();
    expect(layoutConfig(undefined)).toBeUndefined();
    expect(layoutConfig(["Stack"])).toBeUndefined();
    expect(layoutConfig({ gap: "gap" })).toBeUndefined();
  });

  it("keeps what it understands and leaves the rest out", () => {
    expect(layoutConfig({ component: "Box", direction: { control: "axis", row: "x", column: "y", other: 1 }, gap: "space", padding: 4, align: { control: "cross", start: "top", nope: "x" }, justify: "main", grow: "expand" })).toEqual({
      component: "Box",
      direction: { control: "axis", row: "x", column: "y" },
      gap: "space",
      align: { control: "cross", start: "top" },
      justify: "main",
      grow: "expand",
    });
    expect(layoutConfig({ component: "Box", direction: { control: "wrap", row: false } })).toEqual({ component: "Box", direction: { control: "wrap", row: false } });
  });
});

describe("finding the layout component", () => {
  it("reads the usual names with nothing but the component named", () => {
    expect(resolveLayout({ component: "Stack" }, [button, stack])).toEqual({
      component: "stack",
      direction: { control: "direction", row: "row", column: "column" },
      gap: "gap",
      padding: "padding",
      align: { control: "align", values: { start: "start", center: "center", end: "end", stretch: "stretch" } },
      justify: { control: "justify", values: { start: "start", center: "center", end: "end", between: "between" } },
      grow: "grow",
      fill: "fill",
    });
  });

  it("finds it by id as well as by name", () => {
    expect(resolveLayout({ component: "stack" }, [stack])?.component).toBe("stack");
  });

  it("reads other names where they are among the ones a project might use", () => {
    expect(resolveLayout({ component: "Box" }, [box])).toEqual({
      component: "box",
      direction: { control: "axis", row: "x", column: "y" },
      gap: "space",
      padding: "inset",
      align: { control: "cross", values: { start: "top", center: "middle", end: "bottom" } },
      justify: { control: "main", values: { start: "leading", end: "trailing", between: "apart" } },
      grow: "expand",
    });
  });

  it("goes by the config where it names a control or a value", () => {
    const odd = definition("Flex", { way: select(["down", "side"]), room: select(["0", "1", "2"]), place: select(["a", "b", "c"]), wide: toggle() });
    expect(resolveLayout({ component: "Flex" }, [odd])).toEqual({ component: "flex" });
    expect(resolveLayout({ component: "Flex", direction: { control: "way", row: "side", column: "down" }, gap: "room", align: { control: "place", start: "a", center: "b", end: "c" }, grow: "wide" }, [odd])).toEqual({
      component: "flex",
      direction: { control: "way", row: "side", column: "down" },
      gap: "room",
      align: { control: "place", values: { start: "a", center: "b", end: "c" } },
      grow: "wide",
    });
  });

  it("leaves out what the config gets wrong, and never guesses in its place", () => {
    const layout = resolveLayout({ component: "Stack", gap: "spacing", direction: { control: "direction", row: "sideways" }, align: { control: "align", start: "top" }, grow: "surface" }, [stack]);
    expect(layout?.gap).toBeUndefined();
    expect(layout?.direction).toBeUndefined();
    expect(layout?.align).toEqual({ control: "align", values: { center: "center", end: "end", stretch: "stretch" } });
    expect(layout?.grow).toBeUndefined();
    expect(layout?.padding).toBe("padding");
  });

  it("reads a toggle as the direction, by its name or by what the config says", () => {
    const row = definition("Row", { horizontal: toggle(), gap: select(["s", "m"]) });
    expect(resolveLayout({ component: "Row" }, [row])?.direction).toEqual({ control: "horizontal", row: true, column: false });
    const column = definition("Col", { vertical: toggle(true) });
    expect(resolveLayout({ component: "Col" }, [column])?.direction).toEqual({ control: "vertical", row: false, column: true });
    const wrap = definition("Wrap", { stacked: toggle() });
    expect(resolveLayout({ component: "Wrap", direction: { control: "stacked", column: true } }, [wrap])?.direction).toEqual({ control: "stacked", row: false, column: true });
  });

  it("is nothing with no config, no such component, or one that cannot hold others", () => {
    expect(resolveLayout(undefined, [stack])).toBeUndefined();
    expect(resolveLayout({ component: "Grid" }, [stack])).toBeUndefined();
    expect(resolveLayout({ component: "Button" }, [button])).toBeUndefined();
    expect(resolveLayout({ component: "Stack" }, [{ ...stack, live: false }])).toBeUndefined();
  });

  it("never lets one value of the project's mean two places", () => {
    const loose = definition("Lay", { align: select(["start", "fill"]), justify: select(["start", "end"]) });
    const layout = resolveLayout({ component: "Lay", align: { control: "align", start: "start", center: "start" } }, [loose]);
    expect(layout?.align?.values).toEqual({ start: "start", stretch: "fill" });
  });
});

describe("reading and setting how a container lays out", () => {
  const layout = resolveLayout({ component: "Box" }, [box]);
  if (!layout) throw new Error("no layout");

  it("names the controls it sets, so they are listed once", () => {
    expect([...layoutControls(layout, box.controls)].toSorted()).toEqual(["axis", "cross", "inset", "main", "space"]);
  });

  it("leaves a control in the list when it has a value Matter has no word for", () => {
    const more = definition("Lay", { direction: select(["column", "row", "row-reverse"]), align: select(["start", "center", "baseline"]), justify: select(["start", "end", "between"]), gap: select(["0", "8"]) });
    const found = resolveLayout({ component: "Lay" }, [more]);
    if (!found) throw new Error("no layout");
    expect([...layoutControls(found, more.controls)].toSorted()).toEqual(["gap", "justify"]);
  });

  it("reads the project's values in Matter's words", () => {
    expect(layoutValues(layout, { axis: "x", cross: "middle", main: "apart", expand: true })).toEqual({ direction: "row", align: "center", justify: "between", grow: true });
    expect(layoutValues(layout, { axis: "diagonal", cross: "baseline" })).toEqual({ grow: false });
  });

  it("writes Matter's words as the project's values, and nothing for what it cannot say", () => {
    expect(layoutPatch(layout, { direction: "row", align: "end", justify: "between", grow: true })).toEqual({ axis: "x", cross: "bottom", main: "apart", expand: true });
    expect(layoutPatch(layout, { align: "stretch", justify: "center", fill: true })).toEqual({});
  });
});

describe("how much room a component takes in a container", () => {
  const layout = resolveLayout({ component: "Box" }, [box]);
  if (!layout) throw new Error("no layout");

  it("is the layout component's own toggles for a container", () => {
    expect(sizingControls(layout, box)).toEqual({ grow: "expand" });
  });

  it("is a toggle of the same or a usual name on any other component", () => {
    expect(sizingControls(layout, button)).toEqual({ grow: "expand" });
    expect(sizingControls(layout, definition("Input", { full: toggle(), grow: select(["a", "b"]) }, { slots: [] }))).toEqual({ fill: "full" });
    expect(sizingControls(layout, definition("Text", { text: { type: "text", value: "" } }, { slots: [] }))).toEqual({});
  });
});

describe("the control that sets a width or a height", () => {
  const sized = definition("Stack", { direction: select(["column", "row"]), width: select(["auto", "rail", "list"]), grow: toggle() });
  const layout = (config: Parameters<typeof resolveLayout>[0], from: DefinitionInfo) => resolveLayout(config, [from]) as NonNullable<ReturnType<typeof resolveLayout>>;

  it("is found by the usual names, with the value that hugs", () => {
    expect(layout({ component: "Stack" }, sized).width).toEqual({ control: "width", hug: "auto" });
    expect(layout({ component: "Stack" }, sized).height).toBeUndefined();
    expect(layout({ component: "Stack" }, stack).width).toBeUndefined();
    const short = definition("Stack", { direction: select(["column", "row"]), w: select(["fit", "narrow", "full"]), h: { type: "number", value: 0, min: 40 } });
    expect(layout({ component: "Stack" }, short).width).toEqual({ control: "w", hug: "fit", fill: "full" });
    expect(layout({ component: "Stack" }, short).height).toEqual({ control: "h", hug: 0 });
  });

  it("goes by the config where it names the control, or the values that hug and fill", () => {
    const own = definition("Box", { axis: select(["y", "x"]), span: { type: "number", value: 0, min: 80, max: 640, step: 8 }, tall: select(["natural", "half", "screen"]) });
    expect(layout({ component: "Box", width: "span" }, own).width).toEqual({ control: "span", hug: 0 });
    expect(layout({ component: "Box", height: { control: "tall", hug: "natural", fill: "screen" } }, own).height).toEqual({ control: "tall", hug: "natural", fill: "screen" });
    expect(layoutConfig({ component: "Box", width: "span", height: { control: "tall", hug: "natural", fill: "screen", other: 1 } })).toEqual({ component: "Box", width: "span", height: { control: "tall", hug: "natural", fill: "screen" } });
    expect(layoutConfig({ component: "Box", width: 4, height: { hug: "natural" } })).toEqual({ component: "Box" });
  });

  it("never guesses: a number that does not start at 0 has no value that hugs, and a toggle or words set no size", () => {
    const fixed = definition("Stack", { direction: select(["column", "row"]), width: { type: "number", value: 240 }, height: toggle() });
    expect(layout({ component: "Stack" }, fixed).width).toEqual({ control: "width" });
    expect(layout({ component: "Stack" }, fixed).height).toBeUndefined();
    expect(layout({ component: "Stack", width: "size" }, sized).width).toBeUndefined();
    expect(layout({ component: "Stack", width: { control: "width", hug: "small" } }, sized).width).toEqual({ control: "width", hug: "auto" });
  });

  it("is the same control, or one of a usual name, on any other component", () => {
    const found = layout({ component: "Stack" }, sized);
    expect(sizeControl(found, sized, "width")).toEqual({ control: "width", hug: "auto" });
    const composer = definition("Composer", { placeholder: { type: "text", value: "" }, height: { type: "number", value: 0, min: 112, max: 480, step: 8 } }, { slots: [] });
    expect(sizeControl(found, composer, "height")).toEqual({ control: "height", hug: 0 });
    expect(sizeControl(found, composer, "width")).toBeUndefined();
    expect(sizeControl(found, button, "width")).toBeUndefined();
    // A name that only has the word in it is not the control.
    const near = definition("Chart", { minWidth: { type: "number", value: 0 }, widthMode: select(["auto", "wide"]) }, { slots: [] });
    expect(sizeControl(found, near, "width")).toBeUndefined();
    // What the config names for the layout component counts on the others too.
    const own = definition("Box", { axis: select(["y", "x"]), span: { type: "number", value: 0 } });
    const pill = definition("Pill", { span: { type: "number", value: 0 } }, { slots: [] });
    expect(sizeControl(layout({ component: "Box", width: "span" }, own), pill, "width")).toEqual({ control: "span", hug: 0 });
  });
});
