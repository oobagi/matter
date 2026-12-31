/** Everything a person can do to the board, as plain functions the canvas, the panels and the keyboard all share. */
import { DEFAULTS, isBox, LINES, linkedFrame, newId, sameEnd, SHAPES, type ArrowEnd, type ArrowItem, type BoxItem, type ComponentItem, type FrameItem, type ImageItem, type Item, type Line, type ShapeKind, type Side } from "../../shared/board.ts";
import { firstState, type DefinitionInfo } from "../../shared/definitions.ts";
import { clampZoom, contains, fitScale, toWorld, zoomAt, type Point, type Rect, type Size } from "../../shared/geometry.ts";
import { resolveLayout } from "../../shared/layout.ts";
import { groupAround } from "../../shared/groups.ts";
import { placeNew } from "../../shared/placement.ts";
import { layoutBodyOf, stepBeside, stepIn, stepOut } from "../../shared/pick.ts";
import { ancestorsOf, childrenOf, inSlot, isHeld, putInto, slotOf, topmost, withHeld, type Place } from "../../shared/tree.ts";
import { api } from "./api.ts";
import { change, freeArea, rememberCamera, sealHistory, zoomToFit } from "./board.ts";
import { closeDetails } from "./details.ts";
import { addIn, afterMove, alignItems, ARROW_GAP, arrowRoute, boundsOf, boundsOfAll, boxFinder, cloneWithIds, copyable, dissolve, distributeItems, footprint, hasPlace, holdersOf, isHolder, isUnit, kidsOf, landAt, lockedIn, landingFor, moveBy, removeItems, reorder, rootsOf, settled, takenIn, toggled, unlocked, unseenIn, withCarried, type AlignTo, type Clones, type Landing, type PutType } from "./items.ts";
import { pointerAt } from "./pointer.ts";
import { dropLayers, layerName, renameLayer, stepLayers, type LayerDrop } from "./layers.ts";
import { dropUnder, slotsFor, takesComponents } from "./nesting.ts";
import { boardSize } from "./sizing.ts";
import { hasProperties, setPanel, setProperties } from "./sidebar.ts";
import { get, measure, set, sitsInRow, toast, type Tool } from "./store.ts";

/** What marks clipboard text as items from a Matter board. */
const CLIPBOARD_KEY = "matter/items";
const ZOOM_STEPS = [0.05, 0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];

function ids(): Set<string> {
  return new Set(get().items.map((item) => item.id));
}

export function setTool(tool: Tool): void {
  // Under a component's details the board is only looked at, so a tool that changes it or uses it closes them.
  if (tool !== "select" && tool !== "hand") closeDetails();
  // Interact puts the board down: nothing stays selected to be deleted or nudged by a key meant for a component.
  // Picking a tool gives up a component that was on its way to the board.
  // A tool that puts something down shows its footprint at once, where the pointer already is.
  const pointer = isPutTool(tool) ? pointerAt() : null;
  const ending = get().preview !== null && tool !== "interact";
  // Nothing is pointed at either: the pointer goes into the screen's own page, and the board would never hear it leave.
  set(tool === "interact" ? { tool, editing: null, placing: null, offer: null, selection: [], hovered: null, overPart: null, pointer } : { tool, editing: null, placing: null, offer: null, pointer });
  // Preview put the view back as it was before it, which is the one to come back to next time.
  if (ending) rememberCamera();
}

/** Pick the shape the Shape tool draws, or the kind of line the Arrow tool does. The tool is picked with it. */
export function setDraw(what: { shape: ShapeKind } | { line: Line }): void {
  set({ draw: { ...get().draw, ...what } });
  setTool("shape" in what ? "shape" : "arrow");
}

const PUT_TOOLS: ReadonlySet<string> = new Set<PutType>(["note", "text", "shape", "section", "image"]);

/** True for a tool that puts an item down where the board is pressed. */
/** The next shape, or the next kind of connector, after the one the tool puts down now. A tool's key pressed again goes through its kinds. */
export function nextKind(tool: "shape" | "arrow"): void {
  const { draw } = get();
  if (tool === "shape") setDraw({ shape: SHAPES[(SHAPES.indexOf(draw.shape) + 1) % SHAPES.length] as ShapeKind });
  else setDraw({ line: LINES[(LINES.indexOf(draw.line) + 1) % LINES.length] as Line });
}

export function isPutTool(tool: Tool): tool is PutType {
  return PUT_TOOLS.has(tool);
}


export function select(selection: string[]): void {
  set({ selection });
}

/** Everything on the board itself, a group as one thing. What those things hold goes wherever they go. */
export function selectAll(): void {
  const { items } = get();
  // But for what is locked or hidden, which is picked only in the list.
  const locked = lockedIn(items, measure);
  const unseen = unseenIn(items, measure);
  set({ selection: items.filter((item) => !isHeld(item) && item.group === undefined && !locked.has(item.id) && !unseen.has(item.id)).map((item) => item.id), editing: null });
}

/** The section, frame or group that everything selected is straight in, when it is loose and they share one. */
export function selectionParent(): string | undefined {
  const { items, selection } = get();
  const holders = holdersOf(items, measure);
  const first = holders.get(selection[0] ?? "");
  return first !== null && first !== undefined && selection.every((id) => holders.get(id) === first) ? first : undefined;
}

/**
 * Escape, and Shift Enter: from the one thing selected to what holds it, and
 * from what is in a group to the group. From something on the board itself,
 * to nothing. With `toHolder`, as Shift Enter has it, what is in a section
 * or a screen goes out to that. Escape lets go of it.
 */
export function stepOutSelection(toHolder = false): void {
  const { items, selection } = get();
  const out = selection.length === 1 ? stepOut(items, selection[0] as string) : undefined;
  const around = out === undefined ? groupAround(items, selection) : undefined;
  if (around !== undefined) return select([around]);
  const holder = out === undefined && toHolder ? selectionParent() : undefined;
  if (holder !== undefined) return select([holder]);
  const above = out === undefined ? undefined : stepOut(items, out);
  select(out === undefined ? [] : [above !== undefined && screenLayout(items, above) === out ? above : out]);
}

/** The row or column that fills a screen is the screen's own layout and never a thing to pick, so going in passes over it, and so does going out. */
function screenLayout(items: readonly Item[], screen: string): string | undefined {
  const { info, runtime } = get();
  return layoutBodyOf(items, screen, takesComponents, resolveLayout(info?.layout, runtime.definitions)?.component);
}

/** Enter on something that holds others goes in, to the first of them: of a group, a section, or a screen with no layout, the one in front. Says whether it did. */
export function stepInSelection(): boolean {
  const { items, selection } = get();
  const only = selection.length === 1 ? (selection[0] as string) : undefined;
  const inside = only === undefined ? undefined : items.find((item) => item.id === only);
  const front = inside && (inside.type === "group" || isHolder(inside)) ? kidsOf(items, measure).get(inside.id)?.at(-1)?.id : undefined;
  const first = only === undefined ? undefined : inside?.type === "group" ? front : (stepIn(items, screenLayout(items, only) ?? only) ?? front);
  if (first === undefined) return false;
  select([first]);
  return true;
}

/** Tab and Shift Tab: to the next thing in the same holder, or the one before it. Says whether there was one. */
export function stepBesideSelection(back: boolean): boolean {
  const { items, selection } = get();
  const next = selection.length === 1 ? stepBeside(items, selection[0] as string, back) : undefined;
  if (next === undefined) return false;
  select([next]);
  return true;
}

export function startEditing(id: string): void {
  sealHistory();
  set({ editing: id, selection: [id] });
}

/** The frame a click on this component goes to under Interact: the one it is linked to, or the one the nearest thing it is in is. */
export function linkFor(id: string): FrameItem | undefined {
  const { items } = get();
  for (const at of [id, ...ancestorsOf(items, id)]) {
    const frame = linkedFrame(items, items.find((item) => item.id === at));
    if (frame) return frame;
  }
  return undefined;
}

/** Type a component's own words where it draws them: the ones its text control `control` holds, found at this point on the board. */
export function startWording(id: string, control: string, at: Point): void {
  sealHistory();
  set({ editing: id, wording: { control, x: at.x, y: at.y }, selection: [id] });
}

export function stopEditing(): void {
  const { editing, items } = get();
  if (!editing) return;
  sealHistory();
  set({ editing: null });
  // Text with no words in it is nothing at all.
  const item = items.find((candidate) => candidate.id === editing);
  if (item?.type === "text" && item.text.trim() === "") change((list) => removeItems(list, new Set([editing])), { record: false });
  // An arrow whose words were all taken away has none, and nowhere to keep them.
  if (item?.type === "arrow" && item.label !== undefined && item.label.trim() === "") change((list) => list.map((other) => (other.id === editing ? unlabeled(other) : other)), { record: false });
}

function unlabeled(item: Item): Item {
  if (item.type !== "arrow") return item;
  const { label: _label, labelAt: _labelAt, ...rest } = item;
  return rest;
}

/** The middle of the part of the canvas that is free, as a world point. */
export function viewCenter(): Point {
  const area = freeArea();
  return toWorld(get().camera, { x: area.x + area.w / 2, y: area.y + area.h / 2 });
}

/** Where a new thing was put down: its box, and whether the pointer put it there. */
export interface PutAt {
  box?: Rect | undefined;
  byPoint?: boolean;
}

/** Where new things put down at `at` go among the layers: on top of the section or screen they were put down in, or just above the selected layer when the pointer did not put them there. */
function landingAt(list: readonly Item[], at: PutAt): Landing {
  return landingFor(list, get().selection, at.box, measure, at.byPoint === true);
}

/**
 * Add new things to the board. They go where they were put down: on top of
 * the section or screen under them, or just above the selected layer when
 * nothing says where. With `back` they go behind what is there.
 */
export function addItems(items: Item[], options: { edit?: boolean; back?: boolean } & PutAt = {}): void {
  if (items.length === 0) return;
  const sections = items.filter((item) => item.type === "section").map((item) => item.id);
  // A section that is drawn takes in what it wholly covers.
  change((list) => takenIn(addIn(list, items, landingAt(list, options), measure, options.back === true), sections, measure));
  const first = items[0] as Item;
  set({ selection: items.map((item) => item.id), editing: options.edit ? first.id : null, tool: "select" });
}

/**
 * Put a new item down. With a `size` it was drawn by a drag, and `point` is
 * its top left corner. Without one it was a click, and it goes where its
 * footprint showed it: its usual size, the middle of it at `point`.
 */
export function createAt(type: PutType, point: Point, size?: { w: number; h: number }): void {
  const id = newId(type, ids());
  const usual = footprint(type, point);
  const x = size ? Math.round(point.x) : usual.x;
  const y = size ? Math.round(point.y) : usual.y;
  const w = size?.w ?? usual.w;
  const h = size?.h ?? usual.h;
  const put: PutAt = { box: { x, y, w, h }, byPoint: true };
  switch (type) {
    case "note":
      // A new note sets its words as large as fits it.
      return addItems([{ id, type, x, y, w, h, color: lastNoteColor(), size: "auto", text: "" }], { edit: true, ...put });
    case "shape":
      return addItems([{ id, type, shape: get().draw.shape, x, y, w, h, text: "" }], { edit: true, ...put });
    case "text":
      // Drawn, it keeps the width it was drawn at and wraps there. Clicked, it is as wide as its words.
      return addItems([{ id, type, x, y, ...(size ? { w } : {}), size: DEFAULTS.text.size, text: "" }], { edit: true, ...put });
    case "section":
      // A section is drawn around things, so it goes behind them: what it does not wholly hold is not covered by it.
      return addItems([{ id, type, x, y, w, h, color: DEFAULTS.section.color, title: "Section" }], { edit: true, back: true, ...put });
    case "image":
      // An empty place for a picture.
      return addItems([{ id, type, x, y, w, h }], put);
  }
}

/** A new note takes the color of the last note on the board, so a run of notes matches. */
export function lastNoteColor() {
  return get().items.findLast((item) => item.type === "note")?.color ?? DEFAULTS.note.color;
}

/** Draw an arrow of the kind last picked. Each end is an item it attaches to or a point it is left at. Hands back its id, or nothing when there is no line to draw. */
export function addArrow(from: ArrowEnd, to: ArrowEnd): string | undefined {
  const { items, draw } = get();
  const line = draw.line === "straight" ? {} : { line: draw.line };
  // No line to draw: both ends on one item, or too close to tell apart.
  if (sameEnd(from, to) || !arrowRoute({ from, to, ...line }, boxFinder(items), measure)) return undefined;
  // One already drawn between the very same two places is the same line again. Between other sides of the same two things it is a line of its own.
  const same = (a: ArrowEnd, b: ArrowEnd) => JSON.stringify(a) === JSON.stringify(b);
  const exists = items.some((item) => item.type === "arrow" && same(item.from, from) && same(item.to, to));
  if (exists) return undefined;
  const id = newId("arrow", ids());
  change((list) => [...list, { id, type: "arrow", from, to, ...line } satisfies ArrowItem]);
  set({ selection: [id], tool: "select" });
  return id;
}

/** The side of a new item an arrow that arrives heading `angle` comes into. */
function sideFacing(angle: number): Side {
  const turn = ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  if (turn < Math.PI / 4 || turn >= (Math.PI * 7) / 4) return "left";
  if (turn < (Math.PI * 3) / 4) return "top";
  if (turn < (Math.PI * 5) / 4) return "right";
  return "bottom";
}

/**
 * Put a note or a shape at the loose end of the arrow an offer is for, joined to it,
 * and open it for its words. Its side that the arrow comes into sits where the end was left.
 */
export function takeOffer(what: "note" | ShapeKind): void {
  const { offer, items } = get();
  if (!offer) return;
  const arrow = items.find((item) => item.id === offer.arrow);
  set({ offer: null });
  if (arrow?.type !== "arrow") return;
  const line = arrowRoute(arrow, boxFinder(items), measure);
  const side = sideFacing(line?.endAngle ?? 0);
  const { w, h } = what === "note" ? DEFAULTS.note : DEFAULTS.shape;
  const x = Math.round(side === "left" ? offer.x + ARROW_GAP : side === "right" ? offer.x - ARROW_GAP - w : offer.x - w / 2);
  const y = Math.round(side === "top" ? offer.y + ARROW_GAP : side === "bottom" ? offer.y - ARROW_GAP - h : offer.y - h / 2);
  const id = newId(what === "note" ? "note" : "shape", ids());
  const made: BoxItem = what === "note" ? { id, type: "note", x, y, w, h, color: lastNoteColor(), size: "auto", text: "" } : { id, type: "shape", shape: what, x, y, w, h, text: "" };
  // The new thing goes on top of what it was put down in, and the arrow's loose end takes hold of it.
  change((list) => {
    const joined = list.map((item) => (item.id === arrow.id && item.type === "arrow" ? { ...item, to: id } : item));
    return addIn(joined, [made], landingFor(list, [], boundsOf(made, measure), measure, true), measure);
  });
  set({ selection: [id], editing: id, tool: "select" });
}

/** Give up on what an offer is for. With `remove`, the arrow it was for goes too. */
export function closeOffer(remove = false): void {
  const { offer } = get();
  if (!offer) return;
  set({ offer: null });
  if (remove) {
    change((list) => removeItems(list, new Set([offer.arrow])));
    set({ selection: [] });
  }
}

/**
 * Where something new of `size` goes when nobody said where: the middle of
 * the view, or beside what is already there when the middle is taken.
 */
export function freeSpot(size: Size, alsoTaken: readonly BoxItem[] = []): Point {
  const { items } = get();
  return placeNew(
    size,
    viewCenter(),
    [...items.filter(isBox), ...alsoTaken].map((item) => boundsOf(item, measure)),
  );
}

/**
 * Put a component on the board, at the size its definition or its state asks
 * for. With no width named it is as wide as it draws. One that has not been
 * seen yet is looked at once it is on the board, and widened then if it
 * turns out to take whatever room it is given. With no `look` it starts the
 * way its tile shows it: live when it can be, or else in its first state.
 */
export function addComponent(definition: DefinitionInfo, point: Point, look?: { state: string | undefined; values?: Record<string, unknown> | undefined }, byPoint = true): void {
  const state = look ? look.state : firstState(definition);
  // One not looked at yet goes down with no size, and gets its own once it has drawn.
  const { w, h } = boardSize(definition, state) ?? {};
  const values = state === undefined && look?.values && Object.keys(look.values).length > 0 ? look.values : undefined;
  const x = Math.round(point.x);
  const y = Math.round(point.y);
  addItems([{ id: newId("component", ids()), type: "component", x, y, component: definition.id, ...(state ? { state } : {}), ...(values ? { values } : {}), ...(w ? { w } : {}), ...(h ? { h } : {}) }], { box: { x, y, w: w ?? 0, h: h ?? 0 }, byPoint });
}

/** Put a component into a page, or into another component, at a place among what is there. */
export function addComponentInto(definition: DefinitionInfo, place: Place, look?: { state: string | undefined; values?: Record<string, unknown> | undefined }): void {
  const state = look ? look.state : firstState(definition);
  const values = state === undefined && look?.values && Object.keys(look.values).length > 0 ? look.values : undefined;
  const id = newId("component", ids());
  const item: ComponentItem = { id, type: "component", parent: place.parent, x: 0, y: 0, component: definition.id, ...(state ? { state } : {}), ...(values ? { values } : {}) };
  change((list) => putInto([...list, item], [id], place));
  set({ selection: [id], editing: null, tool: "select" });
}

export function patchItems(targets: readonly string[], patch: (item: Item) => Item, merge?: string): void {
  const wanted = new Set(targets);
  change((list) => list.map((item) => (wanted.has(item.id) ? patch(item) : item)), merge ? { merge } : {});
}

/**
 * Delete what is selected. What a thing holds goes with it: what is in a
 * group, in a section and in a screen. With `keep`, the sections among them
 * are taken away alone, and what was in each stays where it is, in what the
 * section was in.
 */
export function deleteSelection(keep = false): void {
  const { selection } = get();
  if (selection.length === 0) return;
  const { items } = get();
  const picked = items.filter((item) => selection.includes(item.id));
  const alone = new Set(keep ? picked.filter((item) => item.type === "section").map((item) => item.id) : []);
  const rest = selection.filter((id) => !alone.has(id));
  /** What goes: the sections taken away alone, and the rest with all they hold. */
  const going = (list: readonly Item[]) => new Set([...alone, ...withHeld(list, withCarried(list, rest, measure))]);
  const gone = going(items);
  change((list) => {
    const freed = dissolve(list, alone, measure);
    return removeItems(freed, going(freed));
  });
  set({ selection: [], editing: null });
  // A lot went at one press: say what, with the way straight back.
  const only = picked.length === 1 ? picked[0] : undefined;
  const { definitions } = get().runtime;
  if (only && gone.size > 1) toast(`Deleted ${layerName(only, definitions, items, resolveLayout(get().info?.layout, definitions))}`, { undo: true });
  else if (picked.length >= 5) toast(`Deleted ${picked.length} things`, { undo: true });
}

/**
 * Add copies to the board. A copy of something held, whose holder was not
 * copied with it, goes in right after the one it was made from.
 */
function withCopies(list: Item[], { copies, from }: Clones): Item[] {
  const made = new Set(copies.map((copy) => copy.id));
  let next = [...list, ...copies];
  for (const copy of copies) {
    if (copy.type !== "component" || copy.parent === undefined || made.has(copy.parent)) continue;
    const siblings = childrenOf(next, copy.parent).filter((other) => other.id !== copy.id);
    const after = siblings[siblings.findIndex((other) => other.id === from.get(copy.id)) + 1];
    next = putInto(next, [copy.id], { parent: copy.parent, ...(copy.slot ? { slot: copy.slot } : {}), ...(after && !made.has(after.id) ? { before: after.id } : {}) });
  }
  return next;
}

/** The copies that are picked once they are on the board: not the ones that only came along inside another. */
function outermost(copies: readonly Item[]): string[] {
  const made = new Set(copies.map((copy) => copy.id));
  return copies
    .filter((copy) => !(copy.type === "component" && copy.parent !== undefined && made.has(copy.parent)) && !(copy.group !== undefined && made.has(copy.group)) && !(typeof copy.in === "string" && made.has(copy.in)))
    .map((copy) => copy.id);
}

/** A copy goes just above the one it was made from, in whatever that is in. */
export function duplicateSelection(): void {
  const { selection } = get();
  let picked: string[] = [];
  change((list) => {
    const clones = cloneWithIds(copyable(list, withHeld(list, withCarried(list, selection, measure))), new Set(list.map((item) => item.id)), 24, 24);
    if (clones.copies.length === 0) return list;
    picked = outermost(clones.copies);
    let next = withCopies(list, clones);
    for (const id of picked) {
      const copy = next.find((item) => item.id === id);
      const from = clones.from.get(id);
      if (!copy || isHeld(copy) || from === undefined) continue;
      const rest = next.filter((item) => item.id !== id);
      const at = rest.findIndex((item) => item.id === from);
      // Right after its line: later in the file is further forward.
      if (at !== -1) next = [...rest.slice(0, at + 1), copy, ...rest.slice(at + 1)];
    }
    return next;
  });
  if (picked.length > 0) set({ selection: picked });
}

/**
 * Move one step among its neighbors each selected thing that something
 * holds: earlier for a step up or to the left, later for one down or to the
 * right. A step goes along the way the neighbors run, so `across` moves
 * only what sits in a row and a step up or down only what sits in a column.
 * Hands back the list it was given when nothing can move.
 */
function stepHeld(list: Item[], selection: readonly string[], later: boolean, across: boolean): Item[] {
  let next = list;
  const chosen = topmost(list, selection);
  for (const id of later ? chosen.toReversed() : chosen) {
    const item = next.find((other) => other.id === id);
    if (!item || !isHeld(item) || sitsInRow(id) !== across) continue;
    const slots = slotsFor(next.find((other) => other.id === item.parent)) ?? [];
    const siblings = inSlot(next, item.parent, slotOf(item, slots), slots);
    const at = siblings.findIndex((other) => other.id === id);
    const to = later ? at + 1 : at - 1;
    const swap = siblings[to];
    // It never steps over another that is moving with it.
    if (!swap || chosen.includes(swap.id)) continue;
    const before = later ? siblings[to + 1] : swap;
    next = putInto(next, [id], { parent: item.parent, ...(item.slot ? { slot: item.slot } : {}), ...(before ? { before: before.id } : {}) });
  }
  return next;
}

export function nudge(dx: number, dy: number): void {
  const { items } = get();
  // What is locked is not moved by a key.
  const selection = unlocked(items, get().selection, measure);
  if (selection.length === 0) return;
  // What something else holds has no place to nudge: an arrow key moves it among its neighbors there, along the way they run.
  const held = items.filter((item) => selection.includes(item.id)).every(isHeld);
  if (held) return change((list) => stepHeld(list, selection, dx > 0 || dy > 0, dx !== 0), { merge: "nudge" });
  // A group goes with what is in it, and a section or a screen with what is in it, as in a drag.
  change((list) => afterMove(moveBy(list, list, withCarried(list, selection, measure), dx, dy), list, selection, measure), { merge: "nudge" });
}

/**
 * Type where a thing is, or how large. A typed place moves it with all it
 * holds, as the arrow keys do, and a typed size on a section is a resize of
 * it. No value takes the number away, for a side that works itself out.
 */
export function setNumber(id: string, key: "x" | "y" | "w" | "h", value: number | undefined): void {
  change((list) => {
    const item = list.find((other) => other.id === id);
    if (!item) return list;
    if ((key === "x" || key === "y") && value !== undefined && !isHeld(item)) {
      const box = boundsOfAll([item], measure, list);
      const by = Math.round(value) - Math.round(isBox(item) ? item[key] : (box?.[key] ?? value));
      if (by === 0) return list;
      return afterMove(moveBy(list, list, withCarried(list, [id], measure), key === "x" ? by : 0, key === "y" ? by : 0), list, [id], measure);
    }
    const next = list.map((other) => {
      if (other.id !== id) return other;
      if (value !== undefined) return { ...other, [key]: Math.round(value) } as Item;
      const { [key]: _removed, ...rest } = other as unknown as Record<string, unknown>;
      return rest as unknown as Item;
    });
    return item.type === "section" ? takenIn(next, [id], measure, list, true) : next;
  });
}

export function align(to: AlignTo): void {
  if (selectedUnits() < 2) return;
  change((list) => afterMove(alignItems(list, new Set(unlocked(list, get().selection, measure)), to, measure), list, unlocked(list, get().selection, measure), measure));
}

export function distribute(axis: "x" | "y"): void {
  if (selectedUnits() < 3) return;
  change((list) => afterMove(distributeItems(list, new Set(unlocked(list, get().selection, measure)), axis, measure), list, unlocked(list, get().selection, measure), measure));
}

export function bringTo(where: "front" | "back"): void {
  const { selection } = get();
  if (selection.length === 0) return;
  change((list) => {
    const held = topmost(list, selection).filter((id) => list.some((item) => item.id === id && isHeld(item)));
    const free = new Set(selection.filter((id) => !held.includes(id) && !list.some((item) => item.id === id && isHeld(item))));
    // A group goes with what is in it, in the order that had.
    let next = free.size > 0 ? reorder(list, withCarried(list, free, measure), where) : list;
    // Something held has no front or back: it goes last among its neighbors, or first.
    for (const id of where === "front" ? held : held.toReversed()) {
      const item = next.find((other) => other.id === id);
      if (!item || !isHeld(item)) continue;
      const slots = slotsFor(next.find((other) => other.id === item.parent)) ?? [];
      const first = inSlot(next, item.parent, slotOf(item, slots), slots).find((other) => other.id !== id);
      next = putInto(next, [id], { parent: item.parent, ...(item.slot ? { slot: item.slot } : {}), ...(where === "back" && first ? { before: first.id } : {}) });
    }
    return next;
  });
}

/**
 * One place nearer the front or the back, among the things at the same
 * level. What a row or a column holds has no front or back: it moves one
 * place along, later for forward, as the arrow keys move it.
 */
export function stepOrder(to: "forward" | "backward"): void {
  const { selection } = get();
  if (selection.length === 0) return;
  change((list) => {
    const later = to === "forward";
    const along = stepHeld(stepHeld(list, selection, later, true), selection, later, false);
    return stepLayers(along, new Set(selection), to, measure, takesComponents);
  });
}

/** The selection as clipboard text. */
export function copyText(): string | undefined {
  const { selection } = get();
  // Each thing is copied saying what it is in, so that what a copied section holds is pasted in it.
  const items = settled(get().items, measure);
  const picked = withHeld(items, withCarried(items, selection, measure));
  // Something held is copied with where it was drawn, so that pasted on its own it has a place to go.
  const copied = copyable(items, picked).map((item) => (item.type === "component" && isHeld(item) && !picked.has(item.parent) && hasPlace(item, measure) ? { ...item, x: Math.round(boundsOf(item, measure).x), y: Math.round(boundsOf(item, measure).y) } : item));
  return copied.length > 0 ? JSON.stringify({ [CLIPBOARD_KEY]: copied }) : undefined;
}

/**
 * Paste clipboard text: items copied from a board land as items, anything else as a text item.
 * With `at` they land there, and with `drop` too they go where a drop there would put them:
 * over a screen, components go into its layout.
 */
export function pasteText(text: string, at?: Point, drop = false): void {
  let copied: Item[] | undefined;
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>;
    if (Array.isArray(parsed?.[CLIPBOARD_KEY])) copied = parsed[CLIPBOARD_KEY] as Item[];
  } catch {
    // Not items: plain words.
  }
  if (!copied) {
    const words = text.trim();
    if (!words) return;
    const point = at ?? viewCenter();
    const x = Math.round(point.x);
    const y = Math.round(point.y);
    addItems([{ id: newId("text", ids()), type: "text", x, y, size: "medium", text: words, ...(words.length > 60 ? { w: 360 } : {}) }], { box: { x, y, w: 0, h: 0 }, byPoint: at !== undefined });
    return;
  }
  const board = get().items;
  const within = new Set(copied.map((item) => item.id));
  // Something held that was copied without its holder goes back beside the one it was copied from, when that is still here. Anywhere else it lands on the board itself.
  const beside = (item: Item) => item.type === "component" && item.parent !== undefined && !within.has(item.parent) && !at && board.some((other) => other.id === item.id && other.type === "component" && other.parent === item.parent);
  const loose = copied.map((copy): Item => {
    // What was copied out of a group goes back into it, unless it is put somewhere by hand.
    const { group, ...apart } = copy;
    const item = (group !== undefined && at && !within.has(group) ? apart : copy) as Item;
    if (item.type !== "component" || item.parent === undefined || within.has(item.parent) || beside(item)) return item;
    const { parent: _parent, slot: _slot, ...own } = item;
    return own;
  });
  const free = loose.filter((item) => !(item.type === "component" && item.parent !== undefined));
  const bounds = boundsOfAll(free, measure);
  const target = at ?? viewCenter();
  const stillThere = copied.some((item) => board.some((other) => other.id === item.id));
  const { selection } = get();
  // With one section or screen selected, what is pasted goes into it.
  const only = selection.length === 1 && !at ? board.find((item) => item.id === selection[0]) : undefined;
  const into = only && isHolder(only) ? only : undefined;
  // Pasting next to what was copied reads as a duplicate; pasting elsewhere lands where you are looking.
  let dx = bounds && (at || !stillThere) ? target.x - (bounds.x + bounds.w / 2) : 24;
  let dy = bounds && (at || !stillThere) ? target.y - (bounds.y + bounds.h / 2) : 24;
  if (into && bounds) {
    // It lands in the middle of the section when it would not be wholly in it otherwise.
    const room = boundsOf(into, measure);
    if (!contains(room, { ...bounds, x: bounds.x + dx, y: bounds.y + dy })) {
      dx = room.x + room.w / 2 - (bounds.x + bounds.w / 2);
      dy = room.y + room.h / 2 - (bounds.y + bounds.h / 2);
    }
  }
  const clones = cloneWithIds(loose, ids(), dx, dy);
  const picked = outermost(clones.copies);
  const allLoose = clones.copies.filter((copy) => picked.includes(copy.id)).every((copy) => copy.type === "component" && copy.parent === undefined);
  const slot = at && drop && allLoose ? dropUnder(at, new Set())?.place : undefined;
  const landed = bounds ? { ...bounds, x: bounds.x + dx, y: bounds.y + dy } : undefined;
  change((list) => {
    const next = withCopies(list, clones);
    if (slot) return putInto(next, picked, slot);
    const roots = rootsOf(clones.copies);
    // With nothing selected to go by, what was copied out of a group that is still here goes back into it.
    if (!into && !at && selection.length === 0) for (const copy of clones.copies) if (copy.group !== undefined && next.some((item) => item.id === copy.group && item.type === "group")) roots.delete(copy.id);
    return landAt(next, roots, into ? { parent: into.id } : landingFor(list, selection, landed, measure, at !== undefined), measure);
  });
  set({ selection: picked, editing: null });
}

const WEB_PICTURES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif", "image/svg+xml"]);

/**
 * A picture this browser can show: its size, and its bytes in a format every browser reads.
 * A photo in another format (HEIC from a phone, say) is kept as PNG where the browser can open it at all.
 */
async function readPicture(picture: Blob): Promise<{ w: number; h: number; bytes: Blob; converted: boolean } | undefined> {
  const url = URL.createObjectURL(picture);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const w = image.naturalWidth || 320;
    const h = image.naturalHeight || 240;
    if (WEB_PICTURES.has(picture.type)) return { w, h, bytes: picture, converted: false };
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")?.drawImage(image, 0, 0);
    const bytes = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    return bytes ? { w, h, bytes, converted: true } : undefined;
  } catch {
    return undefined;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function givenName(picture: Blob): string {
  return picture instanceof File && picture.name ? picture.name : `pasted.${picture.type.split("/")[1]?.replace("jpeg", "jpg").replace("svg+xml", "svg") ?? "png"}`;
}

/** Read a picture and save it into the project. Says so and gives nothing back when it cannot be done. */
async function savePicture(picture: Blob): Promise<{ src: string; w: number; h: number } | undefined> {
  const given = givenName(picture);
  try {
    const read = await readPicture(picture);
    if (!read) {
      toast(`This browser cannot open ${given}.`);
      return undefined;
    }
    const src = await api.upload(read.bytes, read.converted ? `${given.replace(/\.[^.]*$/, "")}.png` : given);
    return { src, w: read.w, h: read.h };
  } catch (error) {
    toast(`Could not add ${given}: ${error instanceof Error ? error.message : String(error)}`);
    return undefined;
  }
}

/** The empty image with this id, if there is one. */
export function emptyImage(id: string | undefined): ImageItem | undefined {
  const item = id === undefined ? undefined : get().items.find((candidate) => candidate.id === id);
  return item?.type === "image" && item.src === undefined ? item : undefined;
}

/**
 * Put a picture into an empty image. It is shown whole, as large as fits in
 * the box that was drawn for it and no larger than the picture is, in the
 * middle of that box, and the item becomes the picture's own shape.
 */
export async function fillImage(id: string, picture: Blob): Promise<void> {
  if (!picture.type.startsWith("image/")) return toast("Only pictures can go on a board.");
  const saved = await savePicture(picture);
  if (!saved) return;
  patchItems([id], (item) => {
    if (item.type !== "image") return item;
    const box = boundsOf(item, measure);
    const scale = fitScale(saved, box);
    const w = Math.max(1, Math.round(saved.w * scale));
    const h = Math.max(1, Math.round(saved.h * scale));
    return { ...item, x: Math.round(box.x + (box.w - w) / 2), y: Math.round(box.y + (box.h - h) / 2), w, h, src: saved.src };
  });
}

/** Ask for one picture from the computer, for the image with this id. */
export function chooseImage(id: string): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    if (file) void fillImage(id, file);
  });
  input.click();
}

/**
 * Save pictures into the project and put them on the board, side by side
 * from `at`. With `into`, the id of an empty image, the first picture goes
 * there and the rest go down beside it.
 */
export async function addImages(files: readonly Blob[], at?: Point, into?: string): Promise<void> {
  const pictures = files.filter((file) => file.type.startsWith("image/"));
  if (pictures.length === 0) {
    if (files.length > 0) toast("Only pictures can go on a board.");
    return;
  }
  const target = emptyImage(into);
  if (target) {
    await fillImage(target.id, pictures[0] as Blob);
    pictures.shift();
    if (pictures.length === 0) return;
  }
  const start = at ?? viewCenter();
  const added: BoxItem[] = [];
  let x = start.x;
  for (const picture of pictures) {
    const saved = await savePicture(picture);
    if (!saved) continue;
    const w = Math.min(saved.w, 480);
    const h = Math.round((saved.h / saved.w) * w);
    const spot = at && !target ? { x: Math.round(x), y: Math.round(start.y) } : freeSpot({ w, h }, added);
    added.push({ id: newId("image", new Set([...ids(), ...added.map((item) => item.id)])), type: "image", ...spot, w, h, src: saved.src });
    x += w + 24;
  }
  addItems(added, { box: added[0] ? boundsOf(added[0], measure) : undefined, byPoint: at !== undefined && !target });
}

export function zoomTo(z: number, anchor?: Point): void {
  const area = freeArea();
  const camera = zoomAt(get().camera, anchor ?? { x: area.x + area.w / 2, y: area.y + area.h / 2 }, clampZoom(z));
  set({ camera });
  rememberCamera();
}

export function zoomStep(direction: 1 | -1): void {
  const z = get().camera.z;
  const next = direction === 1 ? ZOOM_STEPS.find((step) => step > z * 1.01) : ZOOM_STEPS.findLast((step) => step < z * 0.99);
  if (next) zoomTo(next);
}

export function zoomToSelection(): void {
  const { items, selection } = get();
  const chosen = items.filter((item) => selection.includes(item.id));
  const bounds = boundsOfAll(chosen, measure, items);
  if (bounds) zoomToFit(bounds);
}

/** Pick a layer from the list. Only the selection changes: nothing moves on the board, and neither does the view. With `add`, it joins the selection or leaves it. */
export function selectLayer(id: string, add = false): void {
  const { selection } = get();
  selectLayers(add ? (selection.includes(id) ? selection.filter((other) => other !== id) : [...selection, id]) : [id]);
}

/** Pick these layers from the list, and nothing else. */
export function selectLayers(picked: readonly string[]): void {
  // The list arranges the board, so it puts down whatever tool was being used on it.
  set({ selection: [...picked], editing: null, placing: null, ...(get().tool === "select" ? {} : { tool: "select" as const }) });
}

/** Zoom the board to these things, as a double click on a row's icon does. */
export function zoomToItems(targets: readonly string[]): void {
  const { items } = get();
  const bounds = boundsOfAll(items.filter((item) => targets.includes(item.id)), measure, items);
  if (bounds) zoomToFit(bounds);
}

/** Lock these things, or what is selected: they cannot be picked or moved on the board. When all of them are locked already, unlock them. */
export function toggleLocked(targets: readonly string[] = get().selection): void {
  change((list) => toggled(list, targets, "locked"));
}

/** Hide these things, or what is selected: they are not drawn. When all of them are hidden already, show them. */
export function toggleHidden(targets: readonly string[] = get().selection): void {
  change((list) => toggled(list, targets, "hidden"));
}

export function renameItem(id: string, name: string): void {
  change((list) => {
    const next = renameLayer(list, id, name);
    return next.every((item, index) => item === list[index]) ? list : next;
  });
}

/** Let dragged layers go at a place in the list. They stay selected. */
export function dropLayersAt(targets: readonly string[], drop: LayerDrop): void {
  change((list) => dropLayers(list, new Set(targets), drop, measure, takesComponents));
  set({ selection: [...targets], editing: null });
}

export function togglePanel(): void {
  setPanel(!get().panelOpen);
}

/** Open the properties of the one thing selected, or close them. With nothing selected, or several things, nothing happens. */
export function toggleProperties(): void {
  if (hasProperties()) setProperties(!get().properties);
}

/** Put away everything of Matter's over the canvas, or bring it back as it was. Nothing is kept: a reload shows it all again. */
export function toggleBare(): void {
  const { bare } = get();
  // What was open over the board is shut on the way, so nothing of it is left hanging there.
  set(bare ? { bare: false } : { bare: true, help: false });
}

/** How many things are selected as lining up and spacing count them: a group is one, and what something holds is none. */
export function selectedUnits(): number {
  const { items, selection } = get();
  const picked = new Set(selection);
  return items.filter((item) => isUnit(item) && picked.has(item.id)).length;
}

export { boundsOf };
