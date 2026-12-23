/**
 * The half of Matter that runs with the project's own React. The project's
 * Vite serves it, so `react` here is the project's copy, and the components it
 * draws get the project's CSS, fonts and plugins for free.
 */
import { Component, createElement, useEffect, useState, type ComponentType, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BOX_ATTRIBUTE, EMPTY_ATTRIBUTE, FILL_ATTRIBUTE, ITEM_ATTRIBUTE, LINK_ATTRIBUTE, PLAY_ATTRIBUTE, RUNTIME_EVENT, RUNTIME_KEY, type InstanceCallbacks, type InstanceHandle, type InstanceProps, type InstanceStatus, type MatterRuntime, type RuntimeSnapshot, type TreeCallbacks, type TreeHandle, type TreeProps, type Where } from "../shared/bridge.ts";
import type { Theme } from "../shared/config.ts";
import { controlValues, describe, filledSides, findDefinitions, type Definition, type DefinitionInfo } from "../shared/definitions.ts";
import type { TreeNode } from "../shared/tree.ts";
import { capture } from "./capture.ts";

interface Loaded {
  definition: Definition;
  info: DefinitionInfo;
}

/**
 * What the project's wrapper is given: the component, the definition exactly as the project exported it, the theme, and where it is drawn.
 * Around a page it is drawn once, around everything the page holds, and there is no one definition to give it.
 */
type Wrapper = ComponentType<{ children?: ReactNode; definition: Definition | undefined; theme: Theme | undefined; where: Where }>;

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

interface LiveProps {
  definition: Definition;
  values: Record<string, unknown>;
  set: (patch: Record<string, unknown>) => void;
  slots: Record<string, ReactNode>;
  where: Where;
  /** Told what `render` returned each time, for a component that can be exported. */
  onDrawn?: (node: ReactNode) => void;
}

/** `render` is called as a component, so a definition may use hooks in it. */
function Live({ definition, values, set, slots, where, onDrawn }: LiveProps): ReactNode {
  const node = definition.render ? definition.render(values as Record<string, never>, set, slots, where) : null;
  onDrawn?.(node);
  return node;
}

/**
 * What each held live component returned from `render` last: the project's
 * own components, with their props. An export is written from these. `by`
 * is the instance that drew it, so one going away does not take with it what
 * its replacement has already drawn.
 */
const drawn = new Map<string, { by: object; node: ReactNode }>();

/** A held component takes no room of its own: what it draws is laid out by what holds it, as in the app. */
const CONTENTS: CSSProperties = { display: "contents" };

const NO_HELD: TreeCallbacks = { onChange() {}, onStatus() {} };

/**
 * What a component is handed for each of its slots: the components put in
 * it, in order. One that names no slot, or a slot the definition does not
 * have, goes in the first. A slot nothing is in is left out, so the
 * definition can tell, and show what it likes there.
 */
function slotContent(info: DefinitionInfo, nodes: Record<string, TreeNode[]> | undefined, held: TreeCallbacks): Record<string, ReactNode> {
  const first = info.slots[0];
  if (!nodes || first === undefined) return {};
  const lists: Record<string, ReactElement[]> = {};
  for (const [name, list] of Object.entries(nodes)) {
    const slot = info.slots.includes(name) ? name : first;
    (lists[slot] ??= []).push(...list.map((node) => createElement(Held, { key: node.id, node, held })));
  }
  return lists;
}

/** True when a component that takes children has none in its first slot: on a board it then keeps a little room, so there is somewhere to drop one. */
function isEmpty(info: DefinitionInfo, nodes: Record<string, TreeNode[]> | undefined): boolean {
  const first = info.slots[0];
  if (first === undefined) return false;
  return !Object.entries(nodes ?? {}).some(([name, list]) => list.length > 0 && (name === first || !info.slots.includes(name)));
}

/** One component that another component, or a page, holds, with what it holds in turn. */
function Held({ node, held }: { node: TreeNode; held: TreeCallbacks }): ReactNode {
  const entry = loaded.get(node.component);
  const state = entry && node.state !== undefined ? entry.definition.states?.find((candidate) => candidate.label === node.state) : undefined;
  const problem = !entry ? `No component has the id "${node.component}".` : node.state !== undefined && !state ? `${entry.info.name} has no state named "${node.state}".` : undefined;
  useEffect(() => {
    held.onStatus(node.id, problem ? { kind: "missing", message: problem } : { kind: "ok" });
  }, [held, node.id, problem]);
  const [self] = useState(() => ({}));
  useEffect(
    () => () => {
      if (drawn.get(node.id)?.by === self) drawn.delete(node.id);
    },
    [node.id, self],
  );
  if (!entry || problem) return null;
  const { definition, info } = entry;
  let inner: ReactNode;
  if (state) inner = state.show ? createElement("div", { className: `show-${state.show}`, style: CONTENTS }, state.node) : state.node;
  else if (definition.render) inner = createElement(Live, { definition, values: controlValues(info.controls, node.values), set: (patch) => held.onChange(node.id, patch), slots: slotContent(info, node.slots, held), where: "board", onDrawn: (drew) => drawn.set(node.id, { by: self, node: drew }) });
  else inner = definition.states?.[0]?.node ?? null;
  const onError = (error: unknown) => held.onStatus(node.id, { kind: "error", message: error instanceof Error ? error.message : String(error) });
  return createElement("div", { [ITEM_ATTRIBUTE]: node.id, ...(node.link ? { [LINK_ATTRIBUTE]: "" } : {}), ...(!state && isEmpty(info, node.slots) ? { [EMPTY_ATTRIBUTE]: "" } : {}), style: CONTENTS }, createElement(Boundary, { key: generation, onError }, inner));
}

/**
 * Something that takes children and has none would be nothing at all on a
 * board, with nowhere to drop the first one. So while it is empty it keeps a
 * little room, with a faint dashed line around it. The line is a middle gray,
 * which shows on a light surface and on a dark one: a component in a dark
 * theme can sit on the light board, where its own text color would be lost.
 * This is only ever on a board, never in what is exported.
 */
function markEmpties(): void {
  if (document.getElementById("matter-empties")) return;
  const style = document.createElement("style");
  style.id = "matter-empties";
  style.textContent = `[${EMPTY_ATTRIBUTE}] > :empty { min-width: 48px; min-height: 48px; box-sizing: border-box; outline: 1px dashed rgb(143 143 143 / 0.8); outline-offset: -1px; }`;
  document.head.append(style);
}

/**
 * A definition that names a width says its component is written to fill one:
 * a header, a card, a row of a list. In the app a column or the page itself
 * stretches such a thing across. Matter's box is a row that centers, so the
 * live component is told to take the row instead, and a named height
 * stretches it down the box the same way. Nothing is put around the
 * component, so what `render` returns is the component alone.
 *
 * The rules sit in a layer of their own, first in the page, so anything the
 * project says about the same element wins: a `max-width`, a `flex: none`.
 */
function fillNamedSides(): void {
  if (document.getElementById("matter-fill")) return;
  const style = document.createElement("style");
  style.id = "matter-fill";
  style.textContent = `@layer matter { [${BOX_ATTRIBUTE}][${FILL_ATTRIBUTE}~="width"] > * { flex-grow: 1; min-width: 0; } [${BOX_ATTRIBUTE}][${FILL_ATTRIBUTE}~="height"] > * { align-self: stretch; } }`;
  document.head.prepend(style);
}

/**
 * Under Interact a click on a linked component goes to a frame, so the
 * pointer says it can be pressed, as a link's does. The rule is in Matter's
 * layer, so a cursor the project gives the component itself still wins.
 */
function pointAtLinks(): void {
  if (document.getElementById("matter-links")) return;
  const style = document.createElement("style");
  style.id = "matter-links";
  style.textContent = `@layer matter { [${PLAY_ATTRIBUTE}] [${LINK_ATTRIBUTE}], [${PLAY_ATTRIBUTE}] [${LINK_ATTRIBUTE}] * { cursor: pointer; } }`;
  document.head.prepend(style);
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
    else if (definition.render) node = createElement(Live, { definition, values: controlValues(info.controls, props.values), set: callbacks.onChange, slots: slotContent(info, props.slots, callbacks.held ?? NO_HELD), where: props.where ?? "board" });
    else node = definition.states?.[0]?.node ?? null;

    const empty = !state && (props.where ?? "board") === "board" && isEmpty(info, props.slots);
    const sides = filledSides(info, props.state).join(" ");
    node = createElement("div", { [BOX_ATTRIBUTE]: "", ...(props.link ? { [LINK_ATTRIBUTE]: "" } : {}), ...(sides ? { [FILL_ATTRIBUTE]: sides } : {}), ...(empty ? { [EMPTY_ATTRIBUTE]: "" } : {}), style: BOX_STYLE }, node);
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

/** A page: its components one after the other, as in the app's own root, each with what it holds. */
function mountTree(element: HTMLElement, first: TreeProps, callbacks: TreeCallbacks): TreeHandle {
  const root: Root = createRoot(element);
  let props = first;
  const draw = () => {
    let node: ReactNode = props.nodes.map((child) => createElement(Held, { key: child.id, node: child, held: callbacks }));
    if (wrapper) node = createElement(wrapper, { definition: undefined, theme: props.theme, where: "board" }, node);
    root.render(node);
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

/** What a held component drew, for the export: its state as the definition wrote it, or what `render` returned last. */
function drawnBy(node: TreeNode): { node: ReactNode } | { problem: string } {
  const entry = loaded.get(node.component);
  if (!entry) return { problem: `Left out: no component has the id "${node.component}".` };
  if (node.state !== undefined) {
    const state = entry.definition.states?.find((candidate) => candidate.label === node.state);
    return state ? { node: state.node } : { problem: `Left out: ${entry.info.name} has no state named "${node.state}".` };
  }
  if (!entry.definition.render) return { node: entry.definition.states?.[0]?.node ?? null };
  const last = drawn.get(node.id);
  return last ? { node: last.node } : { problem: `Left out: ${entry.info.name} could not be drawn.` };
}

export const runtime: MatterRuntime = {
  snapshot: () => snapshot,
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  mount,
  mountTree,
  capture: (nodes, modules) => capture(nodes, modules, { held: (element) => (element.type === Held ? (element.props as { node: TreeNode }).node : undefined), drawn: drawnBy }),
};

markEmpties();
fillNamedSides();
pointAtLinks();

(window as unknown as Record<string, unknown>)[RUNTIME_KEY] = runtime;
window.dispatchEvent(new CustomEvent(RUNTIME_EVENT));
