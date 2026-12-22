/**
 * The component definition format: how a project tells Matter what its
 * components are. A definition is a plain object, so a project needs nothing
 * from Matter to write one. See docs/components.md.
 */
import type { ReactNode } from "react";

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
  /** How wide it starts on the canvas, in pixels. Left out, it takes the width it wants. */
  width?: number;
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
  controls?: Record<string, Control>;
  /** The live component. `set` writes a control back, so a switch can switch. */
  render?: (values: Record<string, never>, set: (patch: Record<string, unknown>) => void) => ReactNode;
  states?: readonly State[];
  /** Prop name to its type, in a few words. */
  props?: Record<string, string>;
  /** How wide the live component starts on the canvas, in pixels. */
  width?: number;
}

/** What Matter's own UI knows about a definition: everything but the React parts. */
export interface DefinitionInfo {
  id: string;
  name: string;
  group: string;
  about: string;
  controls: Record<string, Control>;
  /** True when it has a `render`, so it can be live. */
  live: boolean;
  states: { label: string; width?: number }[];
  props: Record<string, string>;
  width?: number;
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

function stateWidth(state: State): number | undefined {
  if (typeof state.width === "number") return state.width;
  if (state.wide === true) return 720;
  if (state.wide === "half") return 384;
  return undefined;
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
    .map((state) => {
      const width = stateWidth(state);
      return width ? { label: state.label, width } : { label: state.label };
    });
  return {
    id: definition.id ?? definitionId(definition.name),
    name: definition.name,
    group: definition.group ?? DEFAULT_GROUP,
    about: definition.about ?? "",
    controls,
    live: typeof definition.render === "function",
    states,
    props: { ...definition.props },
    ...(typeof definition.width === "number" ? { width: definition.width } : {}),
  };
}

/** A live component's starting values, with an item's own values on top. */
export function controlValues(controls: Record<string, Control>, own?: Record<string, unknown>): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const [name, control] of Object.entries(controls)) values[name] = control.value;
  return { ...values, ...own };
}
