/**
 * Auto layout on the board. Matter lays nothing out itself: a container is
 * the project's own layout component, named in its config, and everything
 * here either puts one of those on the board or changes its props. With no
 * layout component named, none of this does anything. `shared/layout.ts`
 * says which control means what; `shared/tree.ts` has the moves.
 */
import { DEFAULTS, newId, type ComponentItem, type FrameItem, type Item } from "../../shared/board.ts";
import { controlValues, definitionsById, type DefinitionInfo } from "../../shared/definitions.ts";
import { intersects, toWorld, union, type Point } from "../../shared/geometry.ts";
import { layoutPatch, layoutValues, resolveLayout, sizeControl, sizingControls, type Layout, type LayoutValues } from "../../shared/layout.ts";
import { layoutBodyOf } from "../../shared/pick.ts";
import { childrenOf, directionOf, FIRST_SLOT, isHeld, putInto, readingOrder, topmost, unwrap, wrapIn } from "../../shared/tree.ts";
import { patchItems } from "./actions.ts";
import { change, freeArea, zoomToFit } from "./board.ts";
import { closeDetails } from "./details.ts";
import { boundsOf, hasPlace, insideOf, removeItems, takenIn } from "./items.ts";
import { takesComponents } from "./nesting.ts";
import { setLeftTab } from "./sidebar.ts";
import { get, measure, set, toast, type State } from "./store.ts";

let kept: { config: unknown; definitions: unknown; layout: Layout | undefined } | undefined;

/** Building a screen on a board, from rows and columns, is no longer offered. What reads the layout component is on its way out with it. */
const RETIRED = true as boolean;

/** The project's layout component, as its config names it and its definitions have it. Nothing, when the config names none. The same object until one of those changes, so it can be read from the store. */
export function layoutFor(state: Pick<State, "info" | "runtime">): Layout | undefined {
  // Screens are files now, and nothing is built from rows and columns on a board. Nothing names a layout component, so what was built with one before is still drawn, by its own components, and nothing offers to build more.
  if (RETIRED) return undefined;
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

export function definitionOf(id: string): DefinitionInfo | undefined {
  return definitionsById(get().runtime.definitions).get(id);
}

/** True for a container: the project's layout component, live. In one of its states it is a fixed picture, and lays nothing out. */
export function isContainer(item: Item | undefined, layout: Layout | undefined = currentLayout()): item is ComponentItem {
  return layout !== undefined && item?.type === "component" && item.component === layout.component && item.state === undefined;
}

/** The row or column that fills a screen, which is the screen's own layout. Nothing, for a screen laid out any other way. */
export function screenBody(items: readonly Item[], screen: Item, layout: Layout | undefined = currentLayout()): string | undefined {
  return screen.type === "frame" ? layoutBodyOf(items, screen.id, takesComponents, layout?.component) : undefined;
}

/** What a row or a column goes by: the name it was given, or else the word for the way it lays out. Nothing, for anything else. */
export function layerTitle(item: Item | undefined, layout: Layout | undefined = currentLayout()): string | undefined {
  if (!isContainer(item, layout) || !layout) return undefined;
  return item.name || (containerValues(item, layout).direction === "row" ? "Row" : "Column");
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

/** How far a new screen goes from the one before it. */
const SCREEN_GAP = 80;

/**
 * Make a screen, at once: there is nothing to draw and no mode to be in.
 * It is as large as a desktop and named after it. It goes to the right of
 * the last screen with their tops level, clear of every other screen, and
 * the first one goes in the middle of the view. With a layout component
 * named it is a page with one row or column in it that fills it, so what is
 * dropped on it lands in that. With none it is a plain frame. It is
 * selected and shown whole, with the components beside it to build it from.
 * One undo step.
 */
export function newScreen(): void {
  closeDetails();
  const layout = currentLayout();
  const { items, camera } = get();
  const { w, h } = DEFAULTS.frame;
  const others = items.filter((item): item is FrameItem => item.type === "frame");
  const last = others.at(-1);
  const area = freeArea();
  const middle = toWorld(camera, { x: area.x + area.w / 2, y: area.y + area.h / 2 });
  let at = last ? { x: last.x + last.w + SCREEN_GAP, y: last.y } : { x: Math.round(middle.x - w / 2), y: Math.round(middle.y - h / 2) };
  for (let blocker = others.find((other) => intersects({ ...at, w, h }, other)); blocker; blocker = others.find((other) => intersects({ ...at, w, h }, other))) at = { x: blocker.x + blocker.w + SCREEN_GAP, y: at.y };
  const ids = taken();
  const frame: FrameItem = { id: newId("frame", ids), type: "frame", x: at.x, y: at.y, w, h, title: "Desktop", ...(layout ? { page: true as const } : {}) };
  const root = layout ? [{ ...newContainer(layout, new Set([...ids, frame.id]), { fill: true }), parent: frame.id }] : [];
  // A screen that is drawn takes in what it wholly covers.
  change((list) => takenIn([...list, frame, ...root], [frame.id], measure));
  set({ selection: [frame.id], editing: null, placing: null, offer: null, tool: "select" });
  setLeftTab("components");
  zoomToFit({ x: frame.x, y: frame.y, w, h });
}

/** How large a screen that is a file starts: what its definition says, which is a desktop. */
export function screenSize(definition: DefinitionInfo): { w: number; h: number } {
  return { w: definition.width ?? DEFAULTS.frame.w, h: definition.height ?? DEFAULTS.frame.h };
}

/**
 * Put a screen that is a file of the project on the board, its top left at
 * `point`: a page named for it that holds it and nothing else, so it is the
 * file itself that is shown, live. One undo step.
 */
export function addFileScreen(definition: DefinitionInfo, point: Point): void {
  const ids = taken();
  const frame: FrameItem = { id: newId("frame", ids), type: "frame", x: Math.round(point.x), y: Math.round(point.y), ...screenSize(definition), title: definition.name, page: true };
  const held: ComponentItem = { id: newId("component", new Set([...ids, frame.id])), type: "component", parent: frame.id, x: 0, y: 0, component: definition.id };
  change((list) => [...list, frame, held]);
  set({ selection: [frame.id], editing: null, placing: null, offer: null, tool: "select" });
}

/** The components of a frame that is not a page yet, in the order they read: the loose ones that are in it. */
function insideFrame(list: readonly Item[], frame: FrameItem): ComponentItem[] {
  const within = insideOf(list, [frame.id], measure);
  const inside = list.filter((item): item is ComponentItem => item.type === "component" && !isHeld(item) && within.has(item.id));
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

/** Give a screen from before screens had one its layout: what is in it goes into one row or column that fills it. One undo step, and a way straight back. */
export function addLayout(id: string): void {
  const layout = currentLayout();
  if (!layout) return;
  const before = get().items;
  layOutFrame(layout, id);
  if (get().items !== before) toast("Added layout", { undo: true });
}

/**
 * Wrap what is selected in a container, which takes its place: the layout
 * runs the way the pieces sat. The pieces must be components in the same
 * place. A frame selected alone is laid out itself. One undo step.
 */
export function wrapSelection(): void {
  const layout = currentLayout();
  if (!layout) return toast("Name your layout component in matter.config first.");
  const { items, selection } = get();
  if (selection.length === 0) return;
  const picked = topmost(items, selection).flatMap((id) => items.find((item) => item.id === id) ?? []);
  if (picked.length === 1 && picked[0]?.type === "frame") return addLayout(picked[0].id);
  const chosen = picked.filter((item): item is ComponentItem => item.type === "component");
  const first = chosen[0];
  if (!first || chosen.length !== picked.length) return toast("Only components go in a row or column.");
  if (chosen.some((item) => item.parent !== first.parent || (item.slot ?? FIRST_SLOT) !== (first.slot ?? FIRST_SLOT))) return toast("Select things that are in the same place to wrap them.");
  const seen = chosen.filter((item) => hasPlace(item, measure));
  const boxes = seen.map((item) => boundsOf(item, measure));
  const direction = directionOf(boxes);
  // On the board itself the pieces go in in the order they sit, along the way they run.
  const along = direction === "row" ? "x" : "y";
  const order = isHeld(first) ? chosen : chosen.toSorted((a, b) => boundsOf(a, measure)[along] - boundsOf(b, measure)[along]);
  const corner = union(boxes) ?? { x: first.x, y: first.y };
  // Pieces of one group are wrapped inside it: the container is in the group in their place.
  const group = chosen.every((item) => item.group === first.group) ? first.group : undefined;
  const container = { ...newContainer(layout, taken(), direction ? { direction } : {}, corner), ...(group === undefined ? {} : { group }) };
  change((list) => {
    // On the board itself the container is in the section or screen its first piece was in.
    const house = list.find((item) => item.id === first.id)?.in;
    return wrapIn(list, order.map((item) => item.id), isHeld(first) || house === undefined ? container : { ...container, in: house });
  });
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
  const said = chosen.length === 1 ? `Unwrapped ${layerTitle(items.find((item) => item.id === chosen[0]), layout) ?? "Column"}` : `Unwrapped ${chosen.length} things`;
  change((list) => {
    let next = list;
    for (const id of chosen) {
      // On the board itself each piece stays where it was drawn.
      const places = new Map(childrenOf(next, id).flatMap((child) => (hasPlace(child, measure) ? [[child.id, boundsOf(child, measure)] as const] : [])));
      // What a container in a group held is in that group once it is on the board itself.
      const container = next.find((item) => item.id === id);
      const group = container?.group;
      // And in the section or screen the container was in.
      const house = container?.in;
      const inside = new Set(childrenOf(next, id).map((child) => child.id));
      next = removeItems(unwrap(next, id, places), new Set([id]));
      if (group !== undefined || house !== undefined) next = next.map((item) => (inside.has(item.id) && !isHeld(item) ? ({ ...item, ...(group === undefined ? {} : { group }), ...(house === undefined ? {} : { in: house }) } as Item) : item));
    }
    return next;
  });
  set({ selection: freed, editing: null });
  toast(said, { undo: true });
}
