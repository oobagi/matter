/**
 * Auto layout on the board. Matter lays nothing out itself: a container is
 * the project's own layout component, named in its config, and everything
 * here either puts one of those on the board or changes its props. With no
 * layout component named, none of this does anything. `shared/layout.ts`
 * says which control means what; `shared/tree.ts` has the moves.
 */
import { newId, type ComponentItem, type FrameItem, type Item } from "../../shared/board.ts";
import { controlValues, type DefinitionInfo } from "../../shared/definitions.ts";
import { contains, union, type Point } from "../../shared/geometry.ts";
import { layoutPatch, layoutValues, resolveLayout, sizeControl, sizingControls, type Layout, type LayoutValues } from "../../shared/layout.ts";
import { childrenOf, directionOf, FIRST_SLOT, isHeld, putInto, readingOrder, topmost, unwrap, wrapIn } from "../../shared/tree.ts";
import { patchItems, setTool } from "./actions.ts";
import { change } from "./board.ts";
import { boundsOf, footprint, hasPlace, removeItems } from "./items.ts";
import { startPlacing } from "./place.ts";
import { windowPointer } from "./pointer.ts";
import { get, measure, set, toast, type FrameKind, type State } from "./store.ts";

let kept: { config: unknown; definitions: unknown; layout: Layout | undefined } | undefined;

/** The project's layout component, as its config names it and its definitions have it. Nothing, when the config names none. The same object until one of those changes, so it can be read from the store. */
export function layoutFor(state: Pick<State, "info" | "runtime">): Layout | undefined {
  const config = state.info?.layout;
  const { definitions } = state.runtime;
  const last = kept;
  if (last && last.config === config && last.definitions === definitions) return last.layout;
  const layout = resolveLayout(config, definitions);
  kept = { config, definitions, layout };
  return layout;
}

export function currentLayout(): Layout | undefined {
  return layoutFor(get());
}

function definitionOf(id: string): DefinitionInfo | undefined {
  return get().runtime.definitions.find((candidate) => candidate.id === id);
}

/** True for a container: the project's layout component, live. In one of its states it is a fixed picture, and lays nothing out. */
export function isContainer(item: Item | undefined, layout: Layout | undefined = currentLayout()): item is ComponentItem {
  return layout !== undefined && item?.type === "component" && item.component === layout.component && item.state === undefined;
}

/** How a container lays out now, in Matter's words. */
export function containerValues(item: ComponentItem, layout: Layout): LayoutValues {
  const definition = definitionOf(item.component);
  return definition ? layoutValues(layout, controlValues(definition.controls, item.values)) : {};
}

/** A component's values with `patch` over them. A value its definition starts at anyway is not written down. */
export function withValues(item: ComponentItem, patch: Record<string, unknown>): ComponentItem {
  const controls = definitionOf(item.component)?.controls ?? {};
  const values: Record<string, unknown> = { ...item.values };
  for (const [name, value] of Object.entries(patch)) {
    if (controls[name]?.value === value) delete values[name];
    else values[name] = value;
  }
  const { values: _values, ...rest } = item;
  return Object.keys(values).length > 0 ? { ...rest, values } : rest;
}

/** Change how containers lay out. One undo step. */
export function setLayout(ids: readonly string[], next: LayoutValues): void {
  const layout = currentLayout();
  if (!layout) return;
  const patch = layoutPatch(layout, next);
  if (Object.keys(patch).length === 0) return;
  patchItems(ids, (item) => (isContainer(item, layout) ? withValues(item, patch) : item));
}

/** Set one of a component's controls. Typing in a field undoes as one step. */
export function setControl(id: string, name: string, value: unknown): void {
  patchItems([id], (item) => (item.type === "component" ? withValues(item, { [name]: value }) : item), `values:${id}:${name}`);
}

/** The toggles by which a held component says how much room it takes, and the one that "Fill" turns on where it is. Nothing, for one with no such toggle, or held by something that lays out in a way Matter cannot tell. */
export function fillToggles(item: Item | undefined, layout: Layout | undefined): { turnsOn: string; all: string[]; definition: DefinitionInfo } | undefined {
  if (!layout || item?.type !== "component" || item.state !== undefined || item.parent === undefined) return undefined;
  const definition = definitionOf(item.component);
  const holder = get().items.find((other) => other.id === item.parent);
  if (!definition || !holder) return undefined;
  const { grow, fill } = sizingControls(layout, definition);
  // In a container it takes the room that is left. Straight in a page it is as large as the page.
  const turnsOn = isContainer(holder, layout) ? (grow ?? fill) : holder.type === "frame" ? (fill ?? grow) : undefined;
  if (turnsOn === undefined) return undefined;
  return { turnsOn, all: [grow, fill].filter((name): name is string => name !== undefined), definition };
}

/** The controls by which a held component says how wide and how tall it is, by name. Its Width and Height rows set them (see `app/size.ts`). */
function sizeControls(item: Item | undefined, layout: Layout | undefined): string[] {
  if (!layout || item?.type !== "component" || item.state !== undefined || item.parent === undefined) return [];
  const definition = definitionOf(item.component);
  return definition ? (["width", "height"] as const).flatMap((side) => sizeControl(layout, definition, side)?.control ?? []) : [];
}

/** How much room something held takes: only what it needs, or all there is. With the controls that say so, and the ones that set its size, which the list of controls then leaves out. */
export function sizingOf(item: Item | undefined, layout: Layout | undefined = currentLayout()): { fill: boolean; controls: readonly string[] } | undefined {
  const found = fillToggles(item, layout);
  const sized = sizeControls(item, layout);
  if ((!found && sized.length === 0) || item?.type !== "component") return undefined;
  const values = found ? controlValues(found.definition.controls, item.values) : {};
  return { fill: found !== undefined && found.all.some((name) => values[name] === true), controls: [...(found?.all ?? []), ...sized] };
}

function taken(): Set<string> {
  return new Set(get().items.map((item) => item.id));
}

/** A new container that lays out as `values` say. */
function newContainer(layout: Layout, ids: ReadonlySet<string>, values: LayoutValues, at: Point = { x: 0, y: 0 }): ComponentItem {
  return withValues({ id: newId("component", ids), type: "component", x: Math.round(at.x), y: Math.round(at.y), component: layout.component }, layoutPatch(layout, values));
}

/** What the Frame tool makes: the kind last picked, or a plain frame in a project with no layout component to make a screen with. */
export function frameKind(state: Pick<State, "info" | "runtime" | "draw"> = get()): FrameKind {
  return layoutFor(state) ? state.draw.frame : "frame";
}

/**
 * Put a screen down: a frame that is a page, with a container already in
 * it that fills it, so what is dropped on it lands in the container. Where
 * and how large, as `createAt` has it for any frame. One undo step.
 */
export function createScreen(point: Point, size?: { w: number; h: number }): void {
  const layout = currentLayout();
  if (!layout) return;
  const ids = taken();
  const usual = footprint("frame", point);
  const frame: FrameItem = { id: newId("frame", ids), type: "frame", x: size ? Math.round(point.x) : usual.x, y: size ? Math.round(point.y) : usual.y, w: size?.w ?? usual.w, h: size?.h ?? usual.h, title: "Desktop", page: true };
  const root: ComponentItem = { ...newContainer(layout, new Set([...ids, frame.id]), { fill: true }), parent: frame.id };
  change((list) => [...list, frame, root]);
  set({ selection: [frame.id], editing: null, tool: "select" });
}

/** Pick what the Frame tool makes, and the tool with it. */
export function setFrameKind(kind: FrameKind, at?: Point): void {
  set({ draw: { ...get().draw, frame: kind } });
  pickFrameTool(at);
}

/** Pick the Frame tool. A screen and a frame are drawn on the board. A container rides the pointer from `at`, a point of the window, and goes into what it is put down on. */
export function pickFrameTool(at?: Point): void {
  const layout = currentLayout();
  const definition = layout && frameKind() === "container" ? definitionOf(layout.component) : undefined;
  if (!definition) return setTool("frame");
  setTool("select");
  startPlacing(definition, { state: undefined }, at ?? windowPointer() ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 }, false, true);
}

/** The components of a frame that is not a page yet, in the order they read: the ones that sit wholly inside it. */
function insideFrame(list: readonly Item[], frame: FrameItem): ComponentItem[] {
  const room = boundsOf(frame, measure);
  const inside = list.filter((item): item is ComponentItem => item.type === "component" && !isHeld(item) && contains(room, boundsOf(item, measure)));
  return readingOrder(inside.map((item) => boundsOf(item, measure))).map((index) => inside[index] as ComponentItem);
}

/**
 * Lay a frame out: it becomes a page if it was not one, and what it holds
 * goes into one container that fills it, running the way the pieces sat.
 * A page that is one container already is left as it is.
 */
function layOutFrame(layout: Layout, id: string): void {
  const { items } = get();
  const frame = items.find((item) => item.id === id);
  if (frame?.type !== "frame") return;
  const pieces = frame.page === true ? childrenOf(items, id) : insideFrame(items, frame);
  const only = pieces.length === 1 ? pieces[0] : undefined;
  if (frame.page === true && isContainer(only, layout)) return;
  const direction = directionOf(pieces.filter((piece) => hasPlace(piece, measure)).map((piece) => boundsOf(piece, measure)));
  const root = newContainer(layout, taken(), { fill: true, ...(direction ? { direction } : {}) });
  const order = pieces.map((piece) => piece.id);
  change((list) => {
    const paged = putInto(list.map((item) => (item.id === id && item.type === "frame" ? { ...item, page: true as const } : item)), order, { parent: id });
    return order.length > 0 ? wrapIn(paged, order, root) : [...paged, { ...root, parent: id }];
  });
  set({ selection: [id], editing: null });
}

/**
 * Wrap what is selected in a container, which takes its place: the layout
 * runs the way the pieces sat. The pieces must be components in the same
 * place. A frame selected alone is laid out itself. One undo step.
 */
export function wrapSelection(): void {
  const layout = currentLayout();
  if (!layout) return toast("Name your layout component in matter.config to wrap things in a container.");
  const { items, selection } = get();
  if (selection.length === 0) return;
  const picked = topmost(items, selection).flatMap((id) => items.find((item) => item.id === id) ?? []);
  if (picked.length === 1 && picked[0]?.type === "frame") return layOutFrame(layout, picked[0].id);
  const chosen = picked.filter((item): item is ComponentItem => item.type === "component");
  const first = chosen[0];
  if (!first || chosen.length !== picked.length) return toast("Only components go in a container.");
  if (chosen.some((item) => item.parent !== first.parent || (item.slot ?? FIRST_SLOT) !== (first.slot ?? FIRST_SLOT))) return toast("Select things that are in the same place to wrap them.");
  const seen = chosen.filter((item) => hasPlace(item, measure));
  const boxes = seen.map((item) => boundsOf(item, measure));
  const direction = directionOf(boxes);
  // On the board itself the pieces go in in the order they sit, along the way they run.
  const along = direction === "row" ? "x" : "y";
  const order = isHeld(first) ? chosen : chosen.toSorted((a, b) => boundsOf(a, measure)[along] - boundsOf(b, measure)[along]);
  const corner = union(boxes) ?? { x: first.x, y: first.y };
  const container = newContainer(layout, taken(), direction ? { direction } : {}, corner);
  change((list) => wrapIn(list, order.map((item) => item.id), container));
  if (get().items.some((item) => item.id === container.id)) set({ selection: [container.id], editing: null });
}

/** Take the selected containers away and leave what they held where it was. One undo step. */
export function unwrapSelection(): void {
  const layout = currentLayout();
  if (!layout) return;
  const { items, selection } = get();
  const chosen = topmost(items, selection).filter((id) => isContainer(items.find((item) => item.id === id), layout));
  if (chosen.length === 0) return;
  const freed = chosen.flatMap((id) => childrenOf(items, id).map((child) => child.id));
  change((list) => {
    let next = list;
    for (const id of chosen) {
      // On the board itself each piece stays where it was drawn.
      const places = new Map(childrenOf(next, id).flatMap((child) => (hasPlace(child, measure) ? [[child.id, boundsOf(child, measure)] as const] : [])));
      next = removeItems(unwrap(next, id, places), new Set([id]));
    }
    return next;
  });
  set({ selection: freed, editing: null });
}
