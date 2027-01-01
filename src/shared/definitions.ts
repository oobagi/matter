/**
 * The component definition format: how a project tells Matter what its
 * components are. A definition is a plain object, so a project needs nothing
 * from Matter to write one. See docs/components.md.
 */
import type { ReactNode } from "react";
import type { Where } from "./bridge.ts";

/** One thing to play with on a live component. `value` is where it starts. */
export type Control =
  | { type: "select"; options: readonly string[]; value: string }
  | { type: "text"; value: string }
  | { type: "toggle"; value: boolean }
  | { type: "number"; value: number; min?: number; max?: number; step?: number };

/** One fixed look of a component, such as "Disabled" or "With an icon". */
export interface State {
  label: string;
  node: ReactNode;
  /**
   * Hold on a look that only a pointer or the keyboard would give. Matter
   * wraps the state in an element with the class `show-hover`, `show-active`
   * or `show-focus`; the project's CSS decides what that means.
   */
  show?: "hover" | "active" | "focus";
  /** How wide it starts on the canvas, in pixels. Left out, Matter measures it. */
  width?: number;
  /** How tall it starts, in pixels. Left out, it is as tall as it draws. */
  height?: number;
  /** Shorthand for a width: true is 720, "half" is 384. */
  wide?: boolean | "half";
}

export interface Definition {
  /** Left out, it is made from the name: "Split Button" becomes "split-button". */
  id?: string;
  name: string;
  /** The heading it is listed under. */
  group?: string;
  /** One or two sentences: what it is for. */
  about?: string;
  /**
   * What its tile and its examples are painted with, edge to edge: any CSS
   * `background`, read inside the theme it is shown in, such as
   * "var(--color-sheet)". Left out, it is the page's own color.
   */
  background?: string;
  controls?: Record<string, Control>;
  /**
   * The live component. `set` writes a control back, so a switch can switch.
   * `slots` holds what was put inside it on a board, by slot name; a slot nothing was put in is undefined.
   * `where` says where it is drawn, so it can show sample children in its tile and none on a board.
   */
  render?: (values: Record<string, never>, set: (patch: Record<string, unknown>) => void, slots: Record<string, ReactNode>, where: Where) => ReactNode;
  /** The names of the places in it that take other components, such as `children`. The first is where one goes when nobody says. */
  slots?: readonly string[];
  states?: readonly State[];
  /** Prop name to its type, in a few words. */
  props?: Record<string, string>;
  /** How wide the live component starts on the canvas, in pixels. Left out, Matter measures it. */
  width?: number;
  /** How tall the live component starts, in pixels. Left out, it is as tall as it draws. */
  height?: number;
  /**
   * False for a helper that only holds or wraps other things, such as a scroll area or a tooltip. It is then never
   * shown as a part of another component, and what is in it moves up a level. It is a component like any other
   * everywhere else.
   */
  part?: boolean;
  /** Set by Matter for a screen that is a file of the project: whether it is in the app or a draft. See `screens.ts`. */
  screen?: "app" | "draft";
  /** The file it is, from the project's folder, for a screen that is one. */
  file?: string;
}

/** The size a definition or a state asks to start at. A side left out is worked out from the component itself. */
export interface StartSize {
  width?: number;
  height?: number;
}

/** What Matter's own UI knows about a definition: everything but the React parts. */
export interface DefinitionInfo {
  id: string;
  name: string;
  group: string;
  about: string;
  /** The CSS `background` its tile and its examples are painted with, when it names one. */
  background?: string;
  controls: Record<string, Control>;
  /** True when it has a `render`, so it can be live. */
  live: boolean;
  /** The places in it that take other components. Empty when it takes none. */
  slots: string[];
  states: ({ label: string } & StartSize)[];
  props: Record<string, string>;
  width?: number;
  height?: number;
  /** For a screen that is a file of the project: whether it is in the app or a draft. */
  screen?: "app" | "draft";
  /** The file it is, from the project's folder. */
  file?: string;
}

const indexed = new WeakMap<object, ReadonlyMap<string, unknown>>();

/**
 * The definitions of a list by their id. It is made once for each list and kept for as long as the list is, since
 * every component on a board asks for its own again and again. Of two with one id the first counts.
 */
export function definitionsById<T extends { id: string }>(definitions: readonly T[]): ReadonlyMap<string, T> {
  let byId = indexed.get(definitions) as ReadonlyMap<string, T> | undefined;
  if (!byId) {
    // Set last, the first of two with one id is the one that stays.
    byId = new Map(definitions.toReversed().map((definition) => [definition.id, definition]));
    indexed.set(definitions, byId);
  }
  return byId;
}

/**
 * Why a component on a board cannot be drawn, by what the definitions say. `listed` is false until the project's
 * definitions have been read: nothing can be said to be missing before then, so nothing is.
 */
export function missingReason(wanted: { component: string; state?: string | undefined }, info: Pick<DefinitionInfo, "name" | "states"> | undefined, listed: boolean): string | undefined {
  if (!info) return listed ? `No component has the id "${wanted.component}".` : undefined;
  if (wanted.state === undefined || info.states.some((state) => state.label === wanted.state)) return undefined;
  return `${info.name} has no state named "${wanted.state}".`;
}

export const DEFAULT_GROUP = "Components";

export function definitionId(name: string): string {
  return name.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-").replaceAll(/^-+|-+$/g, "");
}

function isControl(value: unknown): value is Control {
  if (!value || typeof value !== "object") return false;
  const control = value as { type?: unknown; options?: unknown };
  if (control.type === "select") return Array.isArray(control.options);
  return control.type === "text" || control.type === "toggle" || control.type === "number";
}

function pixels(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

function stateSize(state: State): StartSize {
  const width = pixels(state.width) ?? (state.wide === true ? 720 : state.wide === "half" ? 384 : undefined);
  const height = pixels(state.height);
  return { ...(width ? { width } : {}), ...(height ? { height } : {}) };
}

export function isDefinition(value: unknown): value is Definition {
  if (!value || typeof value !== "object") return false;
  const definition = value as Partial<Definition>;
  return typeof definition.name === "string" && (typeof definition.render === "function" || Array.isArray(definition.states));
}

/**
 * Find the definitions in a module. `exportName` picks one export; without
 * it the default export is used, or else every export that is a list of
 * definitions, in the order the module wrote them.
 */
export function findDefinitions(module: Record<string, unknown>, exportName?: string): Definition[] {
  const lists = exportName ? [module[exportName]] : "default" in module ? [module.default] : Object.values(module);
  const found: Definition[] = [];
  for (const list of lists) {
    if (Array.isArray(list)) found.push(...list.filter(isDefinition));
    else if (isDefinition(list)) found.push(list);
  }
  return found;
}

/** The serializable half of a definition, with every gap filled in. */
export function describe(definition: Definition): DefinitionInfo {
  const controls: Record<string, Control> = {};
  for (const [name, control] of Object.entries(definition.controls ?? {})) {
    if (isControl(control)) controls[name] = control.type === "select" ? { ...control, options: [...control.options] } : { ...control };
  }
  const states = (definition.states ?? [])
    .filter((state) => state && typeof state.label === "string")
    .map((state) => ({ label: state.label, ...stateSize(state) }));
  const width = pixels(definition.width);
  const height = pixels(definition.height);
  const background = typeof definition.background === "string" ? definition.background.trim() : "";
  return {
    id: definition.id ?? definitionId(definition.name),
    name: definition.name,
    group: definition.group ?? DEFAULT_GROUP,
    about: definition.about ?? "",
    ...(background ? { background } : {}),
    controls,
    live: typeof definition.render === "function",
    slots: typeof definition.render === "function" && Array.isArray(definition.slots) ? definition.slots.filter((slot): slot is string => typeof slot === "string" && slot !== "") : [],
    states,
    props: { ...definition.props },
    ...(width ? { width } : {}),
    ...(height ? { height } : {}),
    ...(definition.screen === "app" || definition.screen === "draft" ? { screen: definition.screen } : {}),
    ...(typeof definition.file === "string" ? { file: definition.file } : {}),
  };
}

/**
 * The size an instance starts at: its state's, or the definition's own when
 * it is the live component. `state` is the label of a state, or undefined for live.
 */
export function startSize(definition: DefinitionInfo, state: string | undefined): StartSize {
  if (state === undefined) return { ...(definition.width ? { width: definition.width } : {}), ...(definition.height ? { height: definition.height } : {}) };
  const found = definition.states.find((candidate) => candidate.label === state);
  return { ...(found?.width ? { width: found.width } : {}), ...(found?.height ? { height: found.height } : {}) };
}

/**
 * The sides of its box a component is laid out across: the ones its
 * definition names, for the live component. Naming a width says the
 * component is written to fill one, as a header or a card fills its column.
 * A state is drawn exactly as its `node` is written, so it has none.
 */
export function filledSides(definition: DefinitionInfo, state: string | undefined): ("width" | "height")[] {
  if (state !== undefined || !definition.live) return [];
  return [...(definition.width === undefined ? [] : ["width" as const]), ...(definition.height === undefined ? [] : ["height" as const])];
}

/** The state a component shows when it is first put on a board: live when it can be, or else its first state. */
export function firstState(definition: DefinitionInfo): string | undefined {
  return definition.live ? undefined : definition.states[0]?.label;
}

/**
 * The text control that holds exactly these words, so words drawn on a board
 * can be typed where they are. When two controls hold the same words there is
 * no telling which were drawn, so neither is named.
 */
export function textControl(controls: Record<string, Control>, own: Record<string, unknown> | undefined, words: string): string | undefined {
  if (words === "") return undefined;
  const values = controlValues(controls, own);
  const names = Object.keys(controls).filter((name) => controls[name]?.type === "text" && values[name] === words);
  return names.length === 1 ? names[0] : undefined;
}

/** A live component's starting values, with an item's own values on top. */
export function controlValues(controls: Record<string, Control>, own?: Record<string, unknown>): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const [name, control] of Object.entries(controls)) values[name] = control.value;
  return { ...values, ...own };
}
