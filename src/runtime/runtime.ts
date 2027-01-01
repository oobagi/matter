/**
 * The half of Matter that runs with the project's own React. The project's
 * Vite serves it, so `react` here is the project's copy, and the components it
 * draws get the project's CSS, fonts and plugins for free.
 */
import { Component, createContext, createElement, useContext, useEffect, useLayoutEffect, useState, type ComponentType, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BOX_ATTRIBUTE, EMPTY_ATTRIBUTE, FILL_ATTRIBUTE, heldMark, ITEM_ATTRIBUTE, LINK_ATTRIBUTE, PLAY_ATTRIBUTE, RUNTIME_EVENT, RUNTIME_KEY, SCREEN_ATTRIBUTE, WRAP_ATTRIBUTE, type InstanceCallbacks, type InstanceHandle, type InstanceProps, type InstanceStatus, type MatterRuntime, type Part, type RuntimeSnapshot, type TreeCallbacks, type TreeHandle, type TreeProps, type Where } from "../shared/bridge.ts";
import type { Theme } from "../shared/config.ts";
import { controlValues, describe, filledSides, findDefinitions, missingReason, type Definition, type DefinitionInfo } from "../shared/definitions.ts";
import type { Rect } from "../shared/geometry.ts";
import { ownSizeStyle, type Flow, type OwnSizes } from "../shared/own-size.ts";
import { screenDefinitions, type ScreenModule } from "../shared/screens.ts";
import type { TreeNode } from "../shared/tree.ts";
import { capture } from "./capture.ts";
import { drawnNodes, learn, noKinds, oneLine, partsUnder, type Fiber, type Kinds, type PartsHost } from "./parts.ts";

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

/** True once the project's definitions have been read. Definitions that could not be read say why themselves, and no component is called missing for it. */
const listed = (): boolean => snapshot.status === "ready" || snapshot.definitions.length > 0;

function publish(next: RuntimeSnapshot): void {
  snapshot = next;
  for (const listener of listeners) listener();
  for (const redraw of mounted) redraw();
  window.dispatchEvent(new CustomEvent(RUNTIME_EVENT));
}

export interface LoadOptions {
  exportName?: string;
  wrapper?: unknown;
  /** The project's screens that are files, each with what it exports. */
  screens?: readonly ScreenModule[];
}

/** Take a freshly imported definitions module. Called again on every hot update. */
export function load(module: Record<string, unknown>, options: LoadOptions = {}): void {
  const next = new Map<string, Loaded>();
  const written = findDefinitions(module, options.exportName);
  // A component the project wrote a definition for is listed once, as that definition.
  const plain = (name: string) => name.toLowerCase().replaceAll(/[^a-z0-9]/g, "");
  const names = new Set(written.map((definition) => plain(definition.name)));
  const files = screenDefinitions(options.screens ?? [], (component, props) => createElement(component as ComponentType, props)).filter((definition) => definition.screen !== undefined || !names.has(plain(definition.name)));
  for (const definition of [...written, ...files]) {
    const info = describe(definition);
    if (!next.has(info.id)) next.set(info.id, { definition, info });
  }
  loaded = next;
  if ("wrapper" in options) wrapper = typeof options.wrapper === "function" ? (options.wrapper as Wrapper) : undefined;
  generation += 1;
  learnKinds([...next.values()]);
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
  const id = idOf.get(definition);
  if (id !== undefined) learn(kinds, id, node);
  return node;
}

/**
 * Which of the project's components each definition is the one of, so a
 * component drawn inside another can be told to be a Button or a Card (see
 * `parts.ts`). Read again each time the definitions are.
 */
let kinds: Kinds = noKinds();
const idOf = new WeakMap<Definition, string>();
const NOTHING = (): void => {};

/** Calls a definition's `render` as a component, for the component it returns, and draws nothing. */
function Learn({ entry, into }: { entry: Loaded; into: Kinds }): ReactNode {
  const { definition, info } = entry;
  learn(into, info.id, definition.render?.(controlValues(info.controls) as Record<string, never>, NOTHING, {}, "tile"));
  return null;
}

/** Tells its root it has been drawn, once. */
function Drawn({ done }: { done: () => void }): ReactNode {
  useEffect(done, [done]);
  return null;
}

/**
 * A state is the component as an element already, so it is read as it is.
 * `render` has to be called, and may use hooks, so each is called once as a
 * component in a root that is in no page, and nothing it returns is drawn.
 * A `render` that cannot be called there is learned when it is first drawn.
 */
function learnKinds(entries: Loaded[]): void {
  const into = noKinds();
  kinds = into;
  for (const { definition, info } of entries) {
    idOf.set(definition, info.id);
    if (definition.part === false) into.passed.add(info.id);
    for (const state of definition.states ?? []) learn(into, info.id, state.node);
  }
  const live = entries.filter((entry) => entry.definition.render);
  if (live.length === 0) return;
  try {
    const root = createRoot(document.createElement("div"));
    const done = () => void setTimeout(() => root.unmount());
    let node: ReactNode = [...live.map((entry) => createElement(Boundary, { key: entry.info.id, onError: NOTHING }, createElement(Learn, { entry, into }))), createElement(Drawn, { key: "", done })];
    if (wrapper) node = createElement(wrapper, { definition: undefined, theme: undefined, where: "tile" }, node);
    root.render(createElement(Boundary, { onError: done }, node));
  } catch {
    // Without them a part is still found once its component has been drawn on a board or in its tile.
  }
}

/**
 * What each held live component returned from `render` last: the project's
 * own components, with their props. An export is written from these. `by`
 * is the instance that drew it, so one going away does not take with it what
 * its replacement has already drawn.
 */
const drawn = new Map<string, { by: object; node: ReactNode }>();

/** An element that takes no room of its own: what is in it is laid out by what holds it. */
const CONTENTS: CSSProperties = { display: "contents" };

/**
 * Matter puts no element around a held component. One more element would be
 * one more child in the project's markup, and a rule that picks children out
 * (`> * + *`, `:first-child`, `:has(> button)`) would see it in place of the
 * component, so a page would not be laid out as the same code is in the app.
 *
 * Which component drew an element is read from React instead: on every node
 * it draws, React keeps the fiber that drew it, and going up from there
 * passes the `Held` it is in. Each held component's own outermost elements
 * are then marked with its id, which is what the canvas goes by. The key is
 * not a public part of React, so when it cannot be read Matter falls back to
 * an element of its own around each one (`wrapped`).
 */
const FIBER = /^__react(Fiber|InternalInstance)\$/;
let fiberKey: string | undefined;

function fiberOf(element: Element): Fiber | undefined {
  const own = element as unknown as Record<string, Fiber | undefined>;
  if (fiberKey !== undefined && own[fiberKey]) return own[fiberKey];
  const key = Object.keys(element).find((name) => FIBER.test(name));
  if (key === undefined) return undefined;
  fiberKey = key;
  return own[key];
}

/** The held components an element is the outermost drawing of, outermost first: every one between it and the element it is in. */
function heldBy(fiber: Fiber): string[] {
  const ids: string[] = [];
  for (let up = fiber.return; up && typeof up.type !== "string"; up = up.return) {
    if (up.type === Held) ids.unshift((up.memoizedProps as { node: TreeNode }).node.id);
  }
  return ids;
}

/** The element in the page a held component is drawn somewhere inside: the one `mount` or `mountTree` was given. */
const Place = createContext<HTMLElement | undefined>(undefined);

/** What each held component is, for its marks. `by` is the instance that said so, as for `drawn`. */
const flags = new Map<string, { by: object; link: boolean; empty: boolean; sized: OwnSizes | undefined }>();
/** The style properties Matter put on an element for its size, so it only ever takes away its own. */
const styled = new WeakMap<Element, string[]>();
/** The size style each held component was last given, for the code of a page. */
const ownStyles = new Map<string, Record<string, string>>();
/** The places that hold components, each watched for anything drawn or taken away in it. */
const watched = new Map<HTMLElement, { held: number; changes: MutationObserver }>();
/** The places whose marks may be out of date. */
const stale = new Set<HTMLElement>();
/** The elements Matter has marked, so it only ever takes away a mark of its own. */
const marked = new WeakSet<Element>();
let marking = false;
let wrapped = false;

function markSoon(place: HTMLElement): void {
  if (wrapped) return;
  stale.add(place);
  if (marking) return;
  marking = true;
  // After React has finished the commit, and before the canvas next looks.
  queueMicrotask(mark);
}

function setMark(element: Element, name: string, value: string | undefined): void {
  if (value === undefined) element.removeAttribute(name);
  else if (element.getAttribute(name) !== value) element.setAttribute(name, value);
}

/** How what an element is in lays it out, as the browser has it. Nothing, where that is not a flex box. */
function flowOf(element: Element): Flow | undefined {
  let holder = element.parentElement;
  while (holder && getComputedStyle(holder).display === "contents") holder = holder.parentElement;
  if (!holder) return undefined;
  const style = getComputedStyle(holder);
  if (!style.display.includes("flex")) return undefined;
  return { direction: style.flexDirection.startsWith("row") ? "row" : "column", stretches: style.alignItems === "stretch" || style.alignItems === "normal" };
}

/**
 * Give what a held component drew the sizes Matter set on it, as a style of
 * its own that wins over the component's, and take away what it was given
 * before and has no more. React leaves alone a style it did not write.
 */
function size(element: Element, ids: readonly string[]): void {
  const owner = ids.find((id) => flags.get(id)?.sized !== undefined);
  const sized = owner === undefined ? undefined : flags.get(owner)?.sized;
  for (const id of ids) if (id !== owner) ownStyles.delete(id);
  const before = styled.get(element);
  if (!sized && !before) return;
  const { style } = element as unknown as ElementCSSInlineStyle;
  if (!style) return;
  const next = sized ? ownSizeStyle(sized, flowOf(element)) : {};
  for (const name of before ?? []) if (!(name in next)) style.removeProperty(name);
  for (const [name, value] of Object.entries(next)) if (style.getPropertyValue(name) !== value || style.getPropertyPriority(name) !== "important") style.setProperty(name, value, "important");
  if (sized && owner !== undefined) {
    styled.set(element, Object.keys(next));
    ownStyles.set(owner, next);
  } else styled.delete(element);
}

function mark(): void {
  marking = false;
  let drew = false;
  let read = false;
  for (const place of stale) {
    const walker = document.createTreeWalker(place, NodeFilter.SHOW_ELEMENT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const element = node as Element;
      const fiber = fiberOf(element);
      drew = true;
      read ||= fiber !== undefined;
      const ids = fiber ? heldBy(fiber) : [];
      if (ids.length === 0) {
        if (!marked.has(element)) continue;
        marked.delete(element);
      } else marked.add(element);
      setMark(element, ITEM_ATTRIBUTE, ids.length > 0 ? ids.map(heldMark).join(" ") : undefined);
      setMark(element, LINK_ATTRIBUTE, ids.some((id) => flags.get(id)?.link) ? "" : undefined);
      setMark(element, EMPTY_ATTRIBUTE, ids.some((id) => flags.get(id)?.empty) ? "" : undefined);
      size(element, ids);
    }
  }
  stale.clear();
  if (flags.size === 0 || !drew || read) return;
  wrapped = true;
  for (const draw of mounted) draw();
}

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
  const problem = missingReason(node, entry?.info, listed());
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
  const place = useContext(Place);
  const link = node.link === true;
  // The one thing that fills a screen is the screen's own layout: empty, it is an empty screen, and says nothing.
  const empty = entry !== undefined && !problem && !state && node.alone !== true && isEmpty(entry.info, node.slots);
  useLayoutEffect(() => {
    if (!place) return;
    let watching = watched.get(place);
    if (!watching) {
      watching = { held: 0, changes: new MutationObserver(() => markSoon(place)) };
      watching.changes.observe(place, { childList: true, subtree: true });
      watched.set(place, watching);
    }
    const counted = watching;
    counted.held += 1;
    return () => {
      counted.held -= 1;
      if (counted.held === 0) {
        counted.changes.disconnect();
        watched.delete(place);
      }
      markSoon(place);
    };
  }, [place]);
  // Every time it is drawn: what it draws may be other elements now, and whether it is linked or empty may have changed.
  useLayoutEffect(() => {
    flags.set(node.id, { by: self, link, empty, sized: node.sized });
    if (place) markSoon(place);
  });
  useLayoutEffect(
    () => () => {
      if (flags.get(node.id)?.by !== self) return;
      flags.delete(node.id);
      ownStyles.delete(node.id);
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
  const safe = createElement(Boundary, { key: generation, onError }, inner);
  if (!wrapped) return safe;
  return createElement("div", { [ITEM_ATTRIBUTE]: heldMark(node.id), [WRAP_ATTRIBUTE]: "", ...(link ? { [LINK_ATTRIBUTE]: "" } : {}), ...(empty ? { [EMPTY_ATTRIBUTE]: "" } : {}), style: CONTENTS }, safe);
}

/**
 * Something that takes children and has none would be nothing at all on a
 * board, with nowhere to drop the first one. So while it is empty it keeps a
 * little room, with a faint dashed line around it. The line is a middle gray,
 * which shows on a light surface and on a dark one: a component in a dark
 * theme can sit on the light board, where its own text color would be lost.
 * The line is as thin however far the board is zoomed. The canvas says how
 * far on the element that is marked empty, and since the number is not
 * inherited, what is drawn inside that element takes it from there.
 * This is only ever on a board, never in what is exported.
 */
function markEmpties(): void {
  if (document.getElementById("matter-empties")) return;
  const style = document.createElement("style");
  style.id = "matter-empties";
  style.textContent = `[${ITEM_ATTRIBUTE}][${EMPTY_ATTRIBUTE}]:empty, [${BOX_ATTRIBUTE}][${EMPTY_ATTRIBUTE}] > :empty, [${WRAP_ATTRIBUTE}][${EMPTY_ATTRIBUTE}] > :empty { min-width: 48px; min-height: 48px; box-sizing: border-box; outline: calc(1px / var(--m-zoom, 1)) dashed rgb(128 128 128); outline-offset: calc(-1px / var(--m-zoom, 1)); background-image: linear-gradient(rgb(128 128 128 / 0.08) 0 0); } [${BOX_ATTRIBUTE}][${EMPTY_ATTRIBUTE}] > :empty, [${WRAP_ATTRIBUTE}][${EMPTY_ATTRIBUTE}] > :empty { --m-zoom: inherit; }`;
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
      const problem = missingReason(props, undefined, listed());
      if (problem) report({ kind: "missing", message: problem });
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
    root.render(createElement(Place.Provider, { value: element }, createElement(Boundary, { key: `${generation}:${attempt}`, onError }, node)));
  };

  mounted.add(draw);
  placed.set(element, () => props.component);
  draw();
  return {
    update(next) {
      props = next;
      draw();
    },
    unmount() {
      mounted.delete(draw);
      placed.delete(element);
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
    root.render(createElement(Place.Provider, { value: element }, node));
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

/** The component `mount` drew in each place, by its definition's id. */
const placed = new WeakMap<HTMLElement, () => string>();
const CONTAINER = /^__reactContainer\$/;

/** The top of what React drew in a place, as it is now. React keeps two copies of its record and swaps them, so the one in use is asked for. */
function topOf(place: HTMLElement): Fiber | undefined {
  const own = place as unknown as Record<string, Fiber | undefined>;
  const key = Object.keys(place).find((name) => CONTAINER.test(name));
  let top = key === undefined ? undefined : own[key];
  if (!top) {
    const walker = document.createTreeWalker(place, NodeFilter.SHOW_ELEMENT);
    for (let node = walker.nextNode(); node && !top; node = walker.nextNode()) top = fiberOf(node as Element);
    while (top?.return) top = top.return;
  }
  return (top?.stateNode as { current?: Fiber } | null | undefined)?.current ?? top;
}

/** The held components under each top that has been asked about, until the page next has a moment: a list of layers asks about every one in a row. */
let heldUnder: Map<Fiber, Map<string, Fiber>> | undefined;

/** The record of one held component, wherever it is under `top`. */
function heldFiber(top: Fiber, id: string): Fiber | undefined {
  if (!heldUnder) {
    heldUnder = new Map();
    queueMicrotask(() => (heldUnder = undefined));
  }
  let found = heldUnder.get(top);
  if (!found) {
    found = new Map();
    const open: Fiber[] = [top];
    for (let at = open.pop(); at; at = open.pop()) {
      if (at.type === Held) found.set((at.memoizedProps as { node: TreeNode }).node.id, at);
      if (at.sibling) open.push(at.sibling);
      if (at.child) open.push(at.child);
    }
    heldUnder.set(top, found);
  }
  return found.get(id);
}

/** True for an element that draws no box of its own. */
const isContents = (element: Element): boolean => getComputedStyle(element).display === "contents";

/** The boxes an element shows: its own, or when it draws none, those of what is in it. */
function boxesOf(node: Node, out: DOMRect[]): void {
  if (node instanceof Element && !isContents(node)) out.push(node.getBoundingClientRect());
  else if (node instanceof Element) for (const child of node.childNodes) boxesOf(child, out);
  else if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
    const range = document.createRange();
    range.selectNodeContents(node);
    out.push(range.getBoundingClientRect());
  }
}

/** The first words in something drawn, or what it says of itself with none: a placeholder, then a label or what a picture is of. */
function saysOf(nodes: readonly Node[]): string {
  for (const node of nodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (node.textContent?.trim()) return oneLine(node.textContent);
      continue;
    }
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      const within = text.parentElement?.localName;
      if (within !== "script" && within !== "style" && text.textContent?.trim()) return oneLine(text.textContent);
    }
  }
  for (const names of [["placeholder"], ["aria-label", "alt"]]) {
    const selector = names.map((name) => `[${name}]`).join(", ");
    for (const node of nodes) {
      if (!(node instanceof Element)) continue;
      const found = node.matches(selector) ? node : node.querySelector(selector);
      const said = found && names.map((name) => found.getAttribute(name)).find((value) => value?.trim());
      if (said) return oneLine(said);
    }
  }
  return "";
}

/** How a place is looked at: where things in it are, cut to what the lists they are in leave in sight. */
function lookIn(place: HTMLElement, bare: boolean): PartsHost["look"] {
  /** The room each element leaves in sight for what is in it: its own box when it cuts off what runs over, within what its own holders leave. */
  const rooms = new Map<Element, Rect | null>();
  const roomIn = (element: Element | null): Rect | null => {
    if (!element || element === place || !place.contains(element)) return null;
    const known = rooms.get(element);
    if (known !== undefined) return known;
    const outer = roomIn(element.parentElement);
    const style = getComputedStyle(element);
    let room = outer;
    if (style.overflowX !== "visible" || style.overflowY !== "visible") {
      const box = element.getBoundingClientRect();
      const own = { x: box.left, y: box.top, w: box.width, h: box.height };
      room = outer ? cut(own, outer) : own;
    }
    rooms.set(element, room);
    return room;
  };
  return (found) => {
    const nodes = found.filter((node): node is Node => node instanceof Node);
    if (bare) return { says: saysOf(nodes) };
    const boxes: DOMRect[] = [];
    for (const node of nodes) boxesOf(node, boxes);
    const shown = boxes.filter((box) => box.width > 0 || box.height > 0);
    const says = saysOf(nodes);
    if (shown.length === 0) return { says };
    const left = Math.min(...shown.map((box) => box.left));
    const top = Math.min(...shown.map((box) => box.top));
    const all = { x: left, y: top, w: Math.max(...shown.map((box) => box.right)) - left, h: Math.max(...shown.map((box) => box.bottom)) - top };
    const room = roomIn(nodes[0]?.parentElement ?? null);
    const box = room ? cut(all, room) : all;
    return box.w > 0 && box.h > 0 ? { box, says } : { says };
  };
}

/** The part of one box that is in another. */
function cut(box: Rect, room: Rect): Rect {
  const x = Math.max(box.x, room.x);
  const y = Math.max(box.y, room.y);
  return { x, y, w: Math.max(0, Math.min(box.x + box.w, room.x + room.w) - x), h: Math.max(0, Math.min(box.y + box.h, room.y + room.h) - y) };
}

/** The parts of what is drawn in a place, and with `seen`, the record React keeps of each. */
function readParts(place: HTMLElement, held: string | undefined, bare = false, seen?: (part: Part, fiber: Fiber) => void): Part[] {
  // Without React's own record there is no telling what drew what.
  if (wrapped) return [];
  try {
    const top = topOf(place);
    const from = top && held !== undefined ? heldFiber(top, held) : top;
    if (!from) return [];
    const self = held !== undefined ? (from.memoizedProps as { node: TreeNode }).node.component : placed.get(place)?.();
    return partsUnder(from, self, {
      kinds,
      isHeld: (fiber) => fiber.type === Held,
      heldName: (element) => (element.type === Held ? (loaded.get((element.props as { node: TreeNode }).node.component)?.info.name ?? "") : undefined),
      nameFor: (id) => loaded.get(id)?.info.name,
      controlsFor: (id) => loaded.get(id)?.info.controls,
      look: lookIn(place, bare),
      ...(seen ? { seen } : {}),
    });
  } catch {
    // React's record is not a public part of it. When it cannot be read, a component is as closed as it was before.
    return [];
  }
}

/** Scroll what a part is in, and nothing outside its place, until the part is in sight. */
function showPart(place: HTMLElement, held: string | undefined, path: readonly number[]): void {
  const fibers = new Map<Part, Fiber>();
  let parts = readParts(place, held, true, (part, fiber) => fibers.set(part, fiber));
  let part: Part | undefined;
  for (const index of path) {
    part = parts[index];
    if (!part) return;
    parts = part.parts;
  }
  const fiber = part && fibers.get(part);
  const first = fiber && drawnNodes(fiber).find((node): node is Node => node instanceof Node);
  const element = first instanceof Element ? first : first?.parentElement;
  if (!element) return;
  for (let holder = element.parentElement; holder && holder !== place && place.contains(holder); holder = holder.parentElement) {
    const style = getComputedStyle(holder);
    if (style.overflowX === "visible" && style.overflowY === "visible") continue;
    const room = holder.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    // The zoom of the board is in both boxes, and not in how far a list has scrolled.
    const zoom = holder.offsetWidth > 0 ? room.width / holder.offsetWidth : 1;
    if (box.top < room.top) holder.scrollTop -= (room.top - box.top) / zoom;
    else if (box.bottom > room.bottom) holder.scrollTop += Math.min(box.bottom - room.bottom, box.top - room.top) / zoom;
    if (box.left < room.left) holder.scrollLeft -= (room.left - box.left) / zoom;
    else if (box.right > room.right) holder.scrollLeft += Math.min(box.right - room.right, box.left - room.left) / zoom;
  }
}

export const runtime: MatterRuntime = {
  snapshot: () => snapshot,
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  mount,
  mountTree,
  capture: (nodes, modules) => capture(nodes, modules, { held: (element) => (element.type === Held ? (element.props as { node: TreeNode }).node : undefined), drawn: drawnBy, sized: (node) => ownStyles.get(node.id) }),
  parts: (place, held, bare) => readParts(place, held, bare),
  showPart,
};

// A screen run in a document of its own is the app, not a board: an empty container there is as empty as it is in the app.
if (!document.documentElement.hasAttribute(SCREEN_ATTRIBUTE)) markEmpties();
fillNamedSides();
pointAtLinks();

(window as unknown as Record<string, unknown>)[RUNTIME_KEY] = runtime;
window.dispatchEvent(new CustomEvent(RUNTIME_EVENT));
