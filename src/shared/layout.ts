/**
 * Auto layout. Matter lays nothing out itself: a container on a board is the
 * project's own layout component, and what the Layout section changes are
 * that component's props. The config names the component and, where the
 * names do not say it already, which of its controls mean what. What may be
 * chosen is always what the control itself allows.
 */
import { definitionId, type Control, type DefinitionInfo } from "./definitions.ts";

/** Where children sit across the way they run: the cross axis. */
export const ACROSS = ["start", "center", "end", "stretch"] as const;
export type Across = (typeof ACROSS)[number];

/** Where children sit along the way they run: the main axis. */
export const ALONG = ["start", "center", "end", "between"] as const;
export type Along = (typeof ALONG)[number];

export type Direction = "row" | "column";

/** The control that says which way children run, and its values for across and for down. A toggle's are `true` and `false`. */
export interface DirectionConfig {
  control: string;
  row?: string | boolean;
  column?: string | boolean;
}

/** A control with a few named values, and what the project calls each of them. */
export type ChoiceConfig<K extends string> = { control: string } & { [key in K]?: string };

/** The two sides a thing can be sized on. */
export type SizedSide = "width" | "height";

/**
 * The control that sets a width or a height, with its value that means only
 * what the thing needs, and its value that means all the room there is. A
 * name for a control of named sizes, a number for one that is a number.
 */
export interface SizeControl {
  control: string;
  hug?: string | number;
  fill?: string | number;
}

/** What a config says of the project's layout component. Everything but `component` may be left out where the control's own name says it. */
export interface LayoutConfig {
  /** The id or the name of the definition: the component a container on a board is. */
  component: string;
  /** Which way its children run. */
  direction?: string | DirectionConfig;
  /** The room between its children. */
  gap?: string;
  /** The room around them. */
  padding?: string;
  /** Where they sit across the way they run. */
  align?: string | ChoiceConfig<Across>;
  /** Where they sit along it. */
  justify?: string | ChoiceConfig<Along>;
  /** A toggle: take the room that is left in the container it is in. */
  grow?: string;
  /** A toggle: be as large as what it is in. */
  fill?: string;
  /** How wide it is: a control of named widths, or a number. */
  width?: string | SizeControl;
  /** How tall it is, the same way. */
  height?: string | SizeControl;
}

/** The layout component as Matter uses it: the definition, and the controls it found for each thing. One it found none for is left out, and is not offered. */
export interface Layout {
  /** The id of the definition. */
  component: string;
  direction?: { control: string; row: string | boolean; column: string | boolean };
  gap?: string;
  padding?: string;
  align?: { control: string; values: Partial<Record<Across, string>> };
  justify?: { control: string; values: Partial<Record<Along, string>> };
  grow?: string;
  fill?: string;
  width?: SizeControl;
  height?: SizeControl;
}

/** How a container lays out right now, in Matter's words. A thing its component has no control for, or holds a value Matter has no word for, is left out. */
export interface LayoutValues {
  direction?: Direction;
  align?: Across;
  justify?: Along;
  grow?: boolean;
  fill?: boolean;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
}

function choice<K extends string>(value: unknown, keys: readonly K[]): string | ChoiceConfig<K> | undefined {
  if (typeof value === "string") return text(value);
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  const control = text(raw.control);
  if (!control) return undefined;
  const named: Record<string, string> = {};
  for (const key of keys) {
    const name = text(raw[key]);
    if (name !== undefined) named[key] = name;
  }
  return { control, ...named } as ChoiceConfig<K>;
}

function directionConfig(value: unknown): string | DirectionConfig | undefined {
  if (typeof value === "string") return text(value);
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  const control = text(raw.control);
  if (!control) return undefined;
  const way = (entry: unknown) => (typeof entry === "boolean" ? entry : text(entry));
  const row = way(raw.row);
  const column = way(raw.column);
  return { control, ...(row === undefined ? {} : { row }), ...(column === undefined ? {} : { column }) };
}

function sizeConfig(value: unknown): string | SizeControl | undefined {
  if (typeof value === "string") return text(value);
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  const control = text(raw.control);
  if (!control) return undefined;
  const said = (entry: unknown) => (typeof entry === "number" && Number.isFinite(entry) ? entry : text(entry));
  const hug = said(raw.hug);
  const fill = said(raw.fill);
  return { control, ...(hug === undefined ? {} : { hug }), ...(fill === undefined ? {} : { fill }) };
}

/** What a config says under `layout`, with anything that is not understood left out. A name alone is the component. */
export function layoutConfig(value: unknown): LayoutConfig | undefined {
  if (typeof value === "string") return text(value) ? { component: value.trim() } : undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const component = text(raw.component);
  if (!component) return undefined;
  const direction = directionConfig(raw.direction);
  const align = choice(raw.align, ACROSS);
  const justify = choice(raw.justify, ALONG);
  const named = Object.fromEntries((["gap", "padding", "grow", "fill"] as const).flatMap((key) => (text(raw[key]) ? [[key, text(raw[key])]] : [])));
  const width = sizeConfig(raw.width);
  const height = sizeConfig(raw.height);
  return { component, ...(direction ? { direction } : {}), ...(align ? { align } : {}), ...(justify ? { justify } : {}), ...named, ...(width ? { width } : {}), ...(height ? { height } : {}) };
}

/** A name with only its letters and digits, in lowercase, so `flex-start`, `flexStart` and `FlexStart` are one. */
function plain(name: string): string {
  return name.toLowerCase().replaceAll(/[^a-z0-9]+/g, "");
}

/** The names a control goes by when the config does not name it. Only an exact name counts: a guess that is wrong would change the wrong prop. */
const CONTROL_NAMES = {
  direction: ["direction", "dir", "orientation", "axis", "flow"],
  gap: ["gap", "spacing", "space"],
  padding: ["padding", "pad", "inset"],
  align: ["align", "alignitems", "items", "cross"],
  justify: ["justify", "justifycontent", "distribute", "main"],
  grow: ["grow", "flex", "expand"],
  fill: ["fill", "full", "fullsize"],
  width: ["width", "w"],
  height: ["height", "h"],
} as const;

/** What a control of named sizes may call the size a thing has by itself, and the size of all the room there is. Neither is a size an edge can be dragged to. */
const HUG_VALUES = ["auto", "hug", "fit", "none"];
const FILL_VALUES = ["fill", "full"];

/** A toggle that says the direction by its own name: on means across for the first, and down for the second. */
const ROW_TOGGLES = ["row", "horizontal", "inline"];
const COLUMN_TOGGLES = ["column", "vertical"];

const ROW_VALUES = ["row", "horizontal", "x", "across", "inline"];
const COLUMN_VALUES = ["column", "col", "vertical", "y", "down", "block"];

/** What a project may call each place its children can sit. */
const PLACE_VALUES: Readonly<Record<Across | Along, readonly string[]>> = {
  start: ["start", "flexstart", "top", "left", "leading", "begin"],
  center: ["center", "middle"],
  end: ["end", "flexend", "bottom", "right", "trailing"],
  stretch: ["stretch", "fill", "full"],
  between: ["between", "spacebetween", "apart"],
};

function found(controls: Record<string, Control>, named: string | undefined, usual: readonly string[]): string | undefined {
  if (named !== undefined) return named in controls ? named : undefined;
  return Object.keys(controls).find((name) => usual.includes(plain(name)));
}

function option(options: readonly string[], usual: readonly string[]): string | undefined {
  return options.find((candidate) => usual.includes(plain(candidate)));
}

function findDirection(controls: Record<string, Control>, config: LayoutConfig["direction"]): Layout["direction"] {
  const said = typeof config === "object" ? config : undefined;
  const named = typeof config === "string" ? config : said?.control;
  const name = found(controls, named, CONTROL_NAMES.direction) ?? (named === undefined ? Object.keys(controls).find((candidate) => controls[candidate]?.type === "toggle" && [...ROW_TOGGLES, ...COLUMN_TOGGLES].includes(plain(candidate))) : undefined);
  const control = name === undefined ? undefined : controls[name];
  if (name === undefined || !control) return undefined;
  if (control.type === "toggle") {
    const row = typeof said?.row === "boolean" ? said.row : typeof said?.column === "boolean" ? !said.column : !COLUMN_TOGGLES.includes(plain(name));
    return { control: name, row, column: !row };
  }
  if (control.type !== "select") return undefined;
  const pick = (given: string | boolean | undefined, usual: readonly string[]) => (typeof given === "string" ? (control.options.includes(given) ? given : undefined) : option(control.options, usual));
  const row = pick(said?.row, ROW_VALUES);
  const column = pick(said?.column, COLUMN_VALUES);
  return row !== undefined && column !== undefined && row !== column ? { control: name, row, column } : undefined;
}

function places<K extends Across | Along>(controls: Record<string, Control>, config: string | ChoiceConfig<K> | undefined, usual: readonly string[], keys: readonly K[]): { control: string; values: Partial<Record<K, string>> } | undefined {
  const said = typeof config === "object" ? (config as Record<string, string>) : undefined;
  const name = found(controls, typeof config === "string" ? config : said?.control, usual);
  const control = name === undefined ? undefined : controls[name];
  if (name === undefined || control?.type !== "select") return undefined;
  const values: Partial<Record<K, string>> = {};
  const taken = new Set<string>();
  for (const key of keys) {
    const given = said?.[key];
    const value = given !== undefined ? (control.options.includes(given) ? given : undefined) : option(control.options, PLACE_VALUES[key]);
    // One value of the project's cannot mean two places.
    if (value === undefined || taken.has(value)) continue;
    taken.add(value);
    values[key] = value;
  }
  return Object.keys(values).length > 0 ? { control: name, values } : undefined;
}

function toggle(controls: Record<string, Control>, named: string | undefined, usual: readonly string[]): string | undefined {
  const name = found(controls, named, usual);
  return name !== undefined && controls[name]?.type === "toggle" ? name : undefined;
}

/**
 * A control as one that sets a size. Named sizes are a select, and which of
 * its values hug and fill are the ones the config says, or the usual words
 * for them. A number is a size in pixels: it hugs at the value the config
 * says, or at 0 when that is where it starts, since nothing starts out with
 * no width at all. Any other kind of control sets no size.
 */
function asSize(controls: Record<string, Control>, name: string | undefined, said: Partial<SizeControl> = {}): SizeControl | undefined {
  const control = name === undefined ? undefined : controls[name];
  if (name === undefined || !control) return undefined;
  if (control.type === "select") {
    const pick = (given: string | number | undefined, usual: readonly string[]) => (typeof given === "string" && control.options.includes(given) ? given : option(control.options, usual));
    const hug = pick(said.hug, HUG_VALUES);
    const fill = pick(said.fill, FILL_VALUES);
    return { control: name, ...(hug === undefined ? {} : { hug }), ...(fill === undefined || fill === hug ? {} : { fill }) };
  }
  if (control.type !== "number") return undefined;
  const hug = typeof said.hug === "number" ? said.hug : control.value === 0 ? 0 : undefined;
  const fill = typeof said.fill === "number" && said.fill !== hug ? said.fill : undefined;
  return { control: name, ...(hug === undefined ? {} : { hug }), ...(fill === undefined ? {} : { fill }) };
}

function findSize(controls: Record<string, Control>, config: string | SizeControl | undefined, usual: readonly string[]): SizeControl | undefined {
  return asSize(controls, found(controls, typeof config === "string" ? config : config?.control, usual), typeof config === "object" ? config : {});
}

/**
 * Find the project's layout component among its definitions, and the control
 * for each thing a container can be told. Nothing, when the config names no
 * component, or names one that is not there or cannot hold others.
 */
export function resolveLayout(config: LayoutConfig | undefined, definitions: readonly DefinitionInfo[]): Layout | undefined {
  if (!config) return undefined;
  const wanted = definitionId(config.component);
  const definition = definitions.find((candidate) => candidate.id === config.component) ?? definitions.find((candidate) => candidate.id === wanted || definitionId(candidate.name) === wanted);
  if (!definition || !definition.live || definition.slots.length === 0) return undefined;
  const { controls } = definition;
  const way = findDirection(controls, config.direction);
  // A toggle that already says the direction is not also read as something else.
  const rest = way && controls[way.control]?.type === "toggle" ? Object.fromEntries(Object.entries(controls).filter(([name]) => name !== way.control)) : controls;
  const gap = found(rest, config.gap, CONTROL_NAMES.gap);
  const padding = found(rest, config.padding, CONTROL_NAMES.padding);
  const align = places(rest, config.align, CONTROL_NAMES.align, ACROSS);
  const justify = places(rest, config.justify, CONTROL_NAMES.justify, ALONG);
  const grow = toggle(rest, config.grow, CONTROL_NAMES.grow);
  const fill = toggle(rest, config.fill, CONTROL_NAMES.fill);
  const width = findSize(rest, config.width, CONTROL_NAMES.width);
  const height = findSize(rest, config.height, CONTROL_NAMES.height);
  return {
    component: definition.id,
    ...(way ? { direction: way } : {}),
    ...(gap === undefined ? {} : { gap }),
    ...(padding === undefined ? {} : { padding }),
    ...(align ? { align } : {}),
    ...(justify ? { justify } : {}),
    ...(grow === undefined ? {} : { grow }),
    ...(fill === undefined ? {} : { fill }),
    ...(width ? { width } : {}),
    ...(height ? { height } : {}),
  };
}

/**
 * The names of the controls the Layout section sets in full, which the list
 * of controls then leaves out. A select with a value Matter has no word for
 * (a `baseline`, an `around`, a `row-reverse`) stays in that list as well, so
 * the value can still be chosen. The toggles for size are not among these:
 * they go only where the Size row is.
 */
export function layoutControls(layout: Layout, controls: Record<string, Control>): Set<string> {
  const covered = (name: string | undefined, values: readonly unknown[]) => {
    const control = name === undefined ? undefined : controls[name];
    return control !== undefined && (control.type !== "select" || control.options.every((known) => values.includes(known)));
  };
  const names = new Set([layout.gap, layout.padding].filter((name): name is string => name !== undefined && name in controls));
  if (layout.direction && covered(layout.direction.control, [layout.direction.row, layout.direction.column])) names.add(layout.direction.control);
  for (const place of [layout.align, layout.justify]) if (place && covered(place.control, Object.values(place.values))) names.add(place.control);
  return names;
}

function keyOf<K extends string>(values: Partial<Record<K, string>>, value: unknown): K | undefined {
  return (Object.keys(values) as K[]).find((key) => values[key] === value);
}

/** How a container lays out, read from its control values (its own over the definition's). */
export function layoutValues(layout: Layout, values: Record<string, unknown>): LayoutValues {
  const way = layout.direction;
  const direction: Direction | undefined = way ? (values[way.control] === way.row ? "row" : values[way.control] === way.column ? "column" : undefined) : undefined;
  const align = layout.align ? keyOf(layout.align.values, values[layout.align.control]) : undefined;
  const justify = layout.justify ? keyOf(layout.justify.values, values[layout.justify.control]) : undefined;
  return {
    ...(direction ? { direction } : {}),
    ...(align ? { align } : {}),
    ...(justify ? { justify } : {}),
    ...(layout.grow === undefined ? {} : { grow: values[layout.grow] === true }),
    ...(layout.fill === undefined ? {} : { fill: values[layout.fill] === true }),
  };
}

/** The control values that make a container lay out this way. What its component has no control or no value for is left out. */
export function layoutPatch(layout: Layout, next: LayoutValues): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  if (next.direction !== undefined && layout.direction) patch[layout.direction.control] = layout.direction[next.direction];
  if (next.align !== undefined && layout.align?.values[next.align] !== undefined) patch[layout.align.control] = layout.align.values[next.align];
  if (next.justify !== undefined && layout.justify?.values[next.justify] !== undefined) patch[layout.justify.control] = layout.justify.values[next.justify];
  if (next.grow !== undefined && layout.grow !== undefined) patch[layout.grow] = next.grow;
  if (next.fill !== undefined && layout.fill !== undefined) patch[layout.fill] = next.fill;
  return patch;
}

/**
 * The toggles by which a component says how much room it takes in a
 * container: the layout component's own, and for any other component a
 * toggle of the same name, or of one of the usual names.
 */
export function sizingControls(layout: Layout, definition: DefinitionInfo): { grow?: string; fill?: string } {
  if (definition.id === layout.component) return { ...(layout.grow === undefined ? {} : { grow: layout.grow }), ...(layout.fill === undefined ? {} : { fill: layout.fill }) };
  const like = (own: string | undefined, usual: readonly string[]) => Object.keys(definition.controls).find((name) => definition.controls[name]?.type === "toggle" && (name === own || usual.includes(plain(name))));
  const grow = like(layout.grow, CONTROL_NAMES.grow);
  const fill = like(layout.fill, CONTROL_NAMES.fill);
  return { ...(grow === undefined ? {} : { grow }), ...(fill === undefined || fill === grow ? {} : { fill }) };
}

/**
 * The control by which a component says how wide or how tall it is: the
 * layout component's own, and for any other component a control of the same
 * name, or of one of the usual names. Only an exact name counts.
 */
export function sizeControl(layout: Layout, definition: DefinitionInfo, side: SizedSide): SizeControl | undefined {
  const own = layout[side];
  if (definition.id === layout.component) return own;
  const usual: readonly string[] = CONTROL_NAMES[side];
  for (const name of Object.keys(definition.controls)) {
    if (name !== own?.control && !usual.includes(plain(name))) continue;
    const size = asSize(definition.controls, name, own);
    if (size) return size;
  }
  return undefined;
}
