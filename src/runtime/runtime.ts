/**
 * The half of Matter that runs with the project's own React. The project's
 * Vite serves it, so `react` here is the project's copy, and the components it
 * draws get the project's CSS, fonts and plugins for free.
 */
import { Component, createElement, type ComponentType, type CSSProperties, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BOX_ATTRIBUTE, RUNTIME_EVENT, RUNTIME_KEY, type InstanceCallbacks, type InstanceHandle, type InstanceProps, type InstanceStatus, type MatterRuntime, type RuntimeSnapshot, type Where } from "../shared/bridge.ts";
import type { Theme } from "../shared/config.ts";
import { controlValues, describe, findDefinitions, type Definition, type DefinitionInfo } from "../shared/definitions.ts";

interface Loaded {
  definition: Definition;
  info: DefinitionInfo;
}

/** What the project's wrapper is given: the component, the definition exactly as the project exported it, the theme, and where it is drawn. */
type Wrapper = ComponentType<{ children?: ReactNode; definition: Definition; theme: Theme | undefined; where: Where }>;

/**
 * The box every component is drawn in: a row as large as the item on the
 * board, with the component in the middle of it. A component that takes the
 * room it is given (`width: 100%`, `flex: 1`, `height: 100%`) follows the box
 * when it is resized; one with a size of its own keeps it.
 */
const BOX_STYLE: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box", width: "100%", height: "100%", minWidth: 0, minHeight: 0 };

let loaded = new Map<string, Loaded>();
let wrapper: Wrapper | undefined;
let snapshot: RuntimeSnapshot = { status: "loading", definitions: [] };
/** Goes up each time the definitions are read again, so a crashed component gets another try. */
let generation = 0;
const listeners = new Set<() => void>();
const mounted = new Set<() => void>();

function publish(next: RuntimeSnapshot): void {
  snapshot = next;
  for (const listener of listeners) listener();
  for (const redraw of mounted) redraw();
  window.dispatchEvent(new CustomEvent(RUNTIME_EVENT));
}

export interface LoadOptions {
  exportName?: string;
  wrapper?: unknown;
}

/** Take a freshly imported definitions module. Called again on every hot update. */
export function load(module: Record<string, unknown>, options: LoadOptions = {}): void {
  const next = new Map<string, Loaded>();
  for (const definition of findDefinitions(module, options.exportName)) {
    const info = describe(definition);
    if (!next.has(info.id)) next.set(info.id, { definition, info });
  }
  loaded = next;
  if ("wrapper" in options) wrapper = typeof options.wrapper === "function" ? (options.wrapper as Wrapper) : undefined;
  generation += 1;
  if (next.size === 0) {
    const where = options.exportName ? `the export "${options.exportName}"` : "the file's exports";
    publish({ status: "error", message: `No component definitions were found in ${where}.`, definitions: [] });
    return;
  }
  publish({ status: "ready", definitions: [...next.values()].map((entry) => entry.info) });
}

export function fail(error: unknown): void {
  publish({ status: "error", message: error instanceof Error ? error.message : String(error), definitions: snapshot.definitions });
}

interface BoundaryProps {
  onError: (error: unknown) => void;
  children?: ReactNode;
}

class Boundary extends Component<BoundaryProps, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  override componentDidCatch(error: unknown): void {
    this.props.onError(error);
  }
  override render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

/** `render` is called as a component, so a definition may use hooks in it. */
function Live({ definition, values, set }: { definition: Definition; values: Record<string, unknown>; set: (patch: Record<string, unknown>) => void }): ReactNode {
  return definition.render ? definition.render(values as Record<string, never>, set) : null;
}

function mount(element: HTMLElement, first: InstanceProps, callbacks: InstanceCallbacks): InstanceHandle {
  const root: Root = createRoot(element);
  let props = first;
  let attempt = 0;
  let crashed = false;
  let lastStatus = "";

  const report = (status: InstanceStatus) => {
    const key = JSON.stringify(status);
    if (key === lastStatus) return;
    lastStatus = key;
    callbacks.onStatus(status);
  };

  const draw = () => {
    const entry = loaded.get(props.component);
    if (!entry) {
      root.render(null);
      if (snapshot.status !== "loading") report({ kind: "missing", message: `No component has the id "${props.component}".` });
      return;
    }
    const { definition, info } = entry;
    const state = props.state === undefined ? undefined : definition.states?.find((candidate) => candidate.label === props.state);
    if (props.state !== undefined && !state) {
      root.render(null);
      report({ kind: "missing", message: `${info.name} has no state named "${props.state}".` });
      return;
    }

    let node: ReactNode;
    if (state) node = state.show ? createElement("div", { className: `show-${state.show}`, style: { display: "contents" } }, state.node) : state.node;
    else if (definition.render) node = createElement(Live, { definition, values: controlValues(info.controls, props.values), set: callbacks.onChange });
    else node = definition.states?.[0]?.node ?? null;

    node = createElement("div", { [BOX_ATTRIBUTE]: "", style: BOX_STYLE }, node);
    if (wrapper) node = createElement(wrapper, { definition, theme: props.theme, where: props.where ?? "board" }, node);
    if (crashed) {
      crashed = false;
      attempt += 1;
    }
    const onError = (error: unknown) => {
      crashed = true;
      report({ kind: "error", message: error instanceof Error ? error.message : String(error) });
    };
    report({ kind: "ok" });
    root.render(createElement(Boundary, { key: `${generation}:${attempt}`, onError }, node));
  };

  mounted.add(draw);
  draw();
  return {
    update(next) {
      props = next;
      draw();
    },
    unmount() {
      mounted.delete(draw);
      root.unmount();
    },
  };
}

export const runtime: MatterRuntime = {
  snapshot: () => snapshot,
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  mount,
};

(window as unknown as Record<string, unknown>)[RUNTIME_KEY] = runtime;
window.dispatchEvent(new CustomEvent(RUNTIME_EVENT));
