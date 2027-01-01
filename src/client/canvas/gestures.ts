/**
 * What the pointer does on the canvas: pan, zoom, select, move, resize and
 * draw. These are plain DOM listeners, not React ones, because a press inside
 * a project component starts in the page's own DOM, which Matter's React does
 * not own, and reaches the canvas only as a native event.
 *
 * A component takes the pointer itself only under the Interact tool. The
 * rest of the time it is shut to the pointer (see `ComponentView`), and a
 * press on it is a press on an item like any other. A double click on words
 * a text control holds types them where they are (see `WordEditor`), and
 * anywhere else on a component it goes in to look at the parts it draws
 * (see `app/parts.ts`).
 */
import { endItem, endPoint, isBox, parentOf, SIDES, type ArrowEnd, type BoxItem, type Item, type Side } from "../../shared/board.ts";
import { nearestAlong } from "../../shared/connector.ts";
import { contains, fromPoints, hasPoint, intersects, lineTouches, toWorld, union, zoomAt, type Camera, type Handle, type Point, type Rect, type ResizeOptions } from "../../shared/geometry.ts";
import { groupIn, groupPick, groupsOf, pickerAtLevel, withMembers } from "../../shared/groups.ts";
import { sideMiddle } from "../../shared/shapes.ts";
import { isMenuPress, modKey as deepKey } from "../../shared/platform.ts";
import { resizeSnapped, snapBox } from "../../shared/snapping.ts";
import { isHeld, putInto, rootOf, takeOut, topmost } from "../../shared/tree.ts";
import { textControl } from "../../shared/definitions.ts";
import { heldIds, ITEM_ATTRIBUTE } from "../../shared/bridge.ts";
import { addArrow, addImages, chooseImage, createAt, emptyImage, isPutTool, linkFor, select, setTool, startEditing, startWording, stopEditing } from "../app/actions.ts";
import { openMenu } from "../app/menu.ts";
import { LINKED, takeLinked } from "../app/play.ts";
import { beginGesture, change, endGesture, rememberCamera } from "../app/board.ts";
import { closeDetails } from "../app/details.ts";
import { arrowRoute, ATTACHES, boundsOf, boundsOfAll, boxFinder, dropAt, everyBox, hasPlace, itemAt, lockedIn, moveBy, resizeItems, resizeStart, takenIn, unlocked, unseenIn, withCarried, type Measure, type PutType } from "../app/items.ts";
import { screenBody } from "../app/layout.ts";
import { dropUnder, heldAt, pickUnder } from "../app/nesting.ts";
import { cancelPlacing, dropPlacing, movePlacing } from "../app/place.ts";
import { rememberPointer } from "../app/pointer.ts";
import { partIsReadOnly, partUnder, pointAtPart, selectedPart, selectPart } from "../app/parts.ts";
import { get, measure, NO_OVERLAY, set, usedInRun, zoomUnderWay, type Overlay, type State } from "../app/store.ts";
import { wordsAt } from "./words.ts";

/** How far the pointer travels before a press counts as a drag. */
const DRAG_THRESHOLD = 3;
/** The same for a finger, which is never as still as a mouse. */
const TOUCH_SLOP = 8;
/** How long a finger rests in one place before it asks for the menu a right-click opens. */
const HOLD_MS = 450;
/** How small a side, on screen, a drag may draw a new item. One let go smaller than this was a click, and puts down the usual size. */
const SMALLEST_DRAWN = 24;
/** How close, in screen pixels, a dragged box must come to another before it snaps into line. */
const SNAP_DISTANCE = 6;
/** What a mouse wheel that counts in lines scrolls for each line. */
const PIXELS_PER_LINE = 16;
/** How near the middle of a side, on screen, an arrow end must come to be fixed to that side. */
const SIDE_REACH = 14;
/** How far outside what is in a group, on screen, its edge is drawn. */
const GROUP_EDGE = 4;

type Gesture =
  | { kind: "pan"; start: Point; cameraX: number; cameraY: number }
  /** On the board under a component's details: a drag moves the view, and a press that goes nowhere closes them. */
  | { kind: "look"; start: Point; cameraX: number; cameraY: number; moved: boolean }
  /** `nests` is true when everything dragged is a component, which a page or another component can take in. */
  | { kind: "move"; start: Point; origin: Item[]; ids: Set<string>; moved: boolean; pressed: string; narrowOnClick: boolean; bounds: Rect | undefined; others: Rect[]; nests: boolean }
  /** A drag of components that something holds: to another place in it, into something else, or out onto the board. Nothing changes until they are let go. */
  | { kind: "carry"; start: Point; ids: string[]; moved: boolean; pressed: string; narrowOnClick: boolean; boxes: Map<string, Rect> }
  | { kind: "resize"; start: Point; origin: Item[]; ids: string[]; handle: Handle; sizes: Measure; from: Rect; options: ResizeOptions; others: Rect[] }
  /** `pressed` is the section or frame the drag started on the empty part of. Let go with no drag, that is what the press picked. `level` is the group the box was begun in, when the person was in one: it picks among what is in that. `lines` is where the connectors run, as far as the box has asked. */
  | { kind: "marquee"; start: Point; base: string[]; pressed: string | undefined; moved: boolean; level: string | undefined; lines?: { items: readonly Item[]; measured: number; of: Map<string, readonly Point[]> } }
  /** `at` is where on the canvas it started, to tell a drag from a click. */
  | { kind: "draw"; start: Point; at: Point; what: PutType; moved: boolean }
  /** `offer` is true for one drawn off the side of what is selected: let go on empty board, what goes at its end is offered. */
  | { kind: "arrow"; start: Point; from: ArrowEnd; to: ArrowEnd; offer: boolean }
  | { kind: "end"; id: string; end: "from" | "to"; origin: Item[] }
  /** A stretch of an elbow moved sideways: across for one that runs up and down, and up or down for one that runs across. */
  | { kind: "bend"; id: string; axis: "x" | "y"; origin: Item[] }
  /** The words on an arrow, moved along its line. */
  | { kind: "label"; id: string; start: Point; origin: Item[]; moved: boolean }
  /** A press on a part of a component. A part cannot be moved, so a drag from one says so, once, and moves nothing. */
  | { kind: "part"; start: Point; told: boolean }
  /**
   * One finger on what is not picked. A drag moves the view, and never the thing under it. Lifted where it went
   * down it is a tap, which does what a click there does, so `down` and the path it took are kept for that.
   * Held still it asks for the menu, and `hold` is the wait for that.
   */
  | { kind: "touch"; start: Point; cameraX: number; cameraY: number; moved: boolean; down: PointerEvent; path: EventTarget[]; hold: number }
  /** Two fingers: the view goes with the point between them, and is as much larger as they come apart. With one of them lifted, it goes with the other. */
  | { kind: "pinch"; center: Point; spread: number | undefined };

interface Hit {
  id?: string;
  part?: string;
  handle?: Handle;
  end?: "from" | "to";
  /** The dot outside one side of what is selected, to draw an arrow from. */
  dot?: Side;
  /** A stretch of the selected elbow, and the way it moves. */
  run?: "x" | "y";
}

export function attachGestures(canvas: HTMLElement): () => void {
  const root = canvas.getRootNode() as ShadowRoot;
  let gesture: Gesture | undefined;
  /** Escape was pressed: the drag goes on until the button is let go, and then nothing is changed. */
  let givenUp = false;
  /** The held component the pointer is over, which is marked on the board. */
  let pointed: string | null = null;
  /** The fingers on the board, and where each one is. */
  const fingers = new Map<number, Point>();
  /** True while a tap is doing what a click there does: by then the finger is up, so there is no press to keep hold of. */
  let tapping = false;
  /** When a finger held still last opened a menu. The browser may ask for one of its own a moment later, for the same hold. */
  let menuHeld = -Infinity;
  /** When and where a press on the board last closed a component's details. */
  let closed = { at: -Infinity, x: 0, y: 0 };
  /** True for the second press of a double press whose first one closed a component's details. Closing them is all the two do. */
  const closedBy = (event: { clientX: number; clientY: number }) => performance.now() - closed.at < 500 && Math.hypot(event.clientX - closed.x, event.clientY - closed.y) < 5;

  const screenPoint = (event: { clientX: number; clientY: number }): Point => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const worldPoint = (event: { clientX: number; clientY: number }): Point => toWorld(get().camera, screenPoint(event));

  /** What a press picks inside `root` (see `pickUnder`). The row or column that fills a screen is never picked: the screen is. */
  const pickIn = (holder: string, under: string | undefined, how: "click" | "drill" | "deepest"): string => {
    const picked = pickUnder(holder, under, how);
    const { items } = get();
    const top = items.find((item) => item.id === holder);
    return top && picked === screenBody(items, top) ? holder : picked;
  };

  /** The group a press on `id`, a thing on the board itself, picks: the outermost one it is in, until the person is in that. Nothing, when the press goes on to the thing. */
  const groupOver = (state: State, id: string, how: "click" | "drill"): string | undefined => {
    const picked = groupPick(state.items, state.selection, id, how);
    return picked.stays ? picked.id : undefined;
  };
  /** The group a box drawn from `world` picks in: the one the person is in, or one around that, when the box is begun inside its edge. */
  const levelAt = (state: State, world: Point): string | undefined => {
    const around = groupIn(state.items, state.selection);
    if (around === undefined) return undefined;
    // The edge is drawn a little clear of what is in the group, and inside it counts from there.
    const clear = GROUP_EDGE / state.camera.z;
    return [around, ...groupsOf(state.items, around)].find((id) => {
      const box = boundsOfAll(state.items.filter((item) => item.id === id), measure, state.items);
      return box !== undefined && hasPoint({ x: box.x - clear, y: box.y - clear, w: box.w + clear * 2, h: box.h + clear * 2 }, world);
    });
  };

  /** What of Matter's a press landed on. Elements of the project's own are looked through. */
  const hitIn = (nodes: Iterable<EventTarget>): Hit => {
    let part: string | undefined;
    for (const node of nodes) {
      if (node === canvas) break;
      if (!(node instanceof Element) || node.getRootNode() !== root) continue;
      const data = (node as HTMLElement | SVGElement).dataset;
      if (data.handle) return { handle: data.handle as Handle };
      if (data.end) return { end: data.end as "from" | "to" };
      if (data.dot) return { dot: data.dot as Side };
      if (data.run) return { run: data.run === "x" ? "x" : "y" };
      part ??= data.part;
      if (data.item) return { id: data.item, part: part ?? "body" };
    }
    return {};
  };
  /**
   * What is under a point. A press on an item captures the pointer, and the click and double click
   * that follow are then sent to the canvas itself, so their own path no longer names the item.
   */
  const hitAt = (x: number, y: number): Hit => {
    const path: Element[] = [];
    for (let node = root.elementFromPoint(x, y); node; node = node.parentElement) path.push(node);
    return hitIn(path);
  };

  /** True for a place words are typed: there, a press and a drag belong to the text. */
  const isTextBox = (node: EventTarget | undefined): node is HTMLElement => node instanceof HTMLElement && (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement || node.isContentEditable);

  /** Leave whatever was being typed, in Matter or in a component. */
  const settle = () => {
    stopEditing();
    for (const active of [root.activeElement, document.activeElement]) {
      if (active instanceof HTMLElement && active !== document.body) active.blur();
    }
  };

  /** Words left selected anywhere on the page stay selected through a press Matter handles itself, so they are let go by hand. */
  const dropWords = () => document.getSelection()?.removeAllRanges();

  const begin = (event: PointerEvent, next: Gesture) => {
    gesture = next;
    givenUp = false;
    if (tapping) return;
    canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  /** Where the fingers are as one: the point between the first two, and how far apart they are. */
  const pinchOf = (): { center: Point; spread: number | undefined } => {
    const [first, second] = [...fingers.values()];
    if (!first) return { center: { x: 0, y: 0 }, spread: undefined };
    if (!second) return { center: first, spread: undefined };
    return { center: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 }, spread: Math.max(1, Math.hypot(first.x - second.x, first.y - second.y)) };
  };

  /** The boxes on screen a drag or a resize can line up with, leaving out what is being moved. */
  const snapTargets = (state: State, moving: ReadonlySet<string>): Rect[] => {
    // Line up with what the person can see, not with things far off screen.
    const corner = toWorld(state.camera, { x: 0, y: 0 });
    const visible = { ...corner, w: state.viewport.w / state.camera.z, h: state.viewport.h / state.camera.z };
    // And never with what is hidden.
    const unseen = unseenIn(state.items, measure);
    return state.items
      .filter((item): item is BoxItem => isBox(item) && !isHeld(item) && !moving.has(item.id) && !unseen.has(item.id))
      .map((item) => boundsOf(item, measure))
      .filter((box) => intersects(box, visible));
  };

  /** A drag of the selection, and of what its sections and frames hold, from `start`. */
  const moveOf = (start: Point, pressed: string, narrowOnClick: boolean): Gesture => {
    const state = get();
    // What is locked stays where it is, though it was picked in the list.
    const ids = withCarried(state.items, unlocked(state.items, state.selection, measure), measure);
    // The whole group snaps as one box, so the things in it keep their places among themselves.
    const bounds = union(state.items.filter((item): item is BoxItem => isBox(item) && !isHeld(item) && ids.has(item.id)).map((item) => boundsOf(item, measure)));
    const picked = new Set(state.selection);
    const chosen = state.items.filter((item) => picked.has(item.id));
    const nests = chosen.length > 0 && chosen.every((item) => item.type === "component" && !isHeld(item));
    return { kind: "move", start, origin: state.items, ids, moved: false, pressed, narrowOnClick, bounds, others: snapTargets(state, ids), nests };
  };

  /** A drag of the held components in the selection, from `start`. */
  const carryOf = (start: Point, pressed: string, narrowOnClick: boolean): Gesture => {
    const state = get();
    const free = unlocked(state.items, state.selection, measure);
    const held = state.items.filter((item): item is BoxItem => isBox(item) && isHeld(item) && free.includes(item.id));
    const ids = topmost(state.items, held.map((item) => item.id));
    const boxes = new Map(held.filter((item) => ids.includes(item.id) && hasPlace(item, measure)).map((item) => [item.id, boundsOf(item, measure)]));
    return { kind: "carry", start, ids, moved: false, pressed, narrowOnClick, boxes };
  };

  /** What shows where dragged components would go: the thing that would take them, and the line among what it holds. */
  const dropMarks = (world: Point, moving: ReadonlySet<string>, free: boolean): Pick<State["overlay"], "targets" | "taking" | "slot" | "drop"> => {
    const drop = free ? undefined : dropUnder(world, moving);
    return { targets: drop ? [drop.place.parent] : NO_OVERLAY.targets, taking: drop !== undefined, slot: drop?.place.slot ?? null, drop: drop?.line ?? null };
  };

  /**
   * Where an arrow end goes when it is put down here, and what is shown for it. Near the middle of a side
   * of something, from just outside it too, it is fixed to that side. Anywhere else on the thing it is
   * attached to all of it, and leaves by whichever side faces its other end. Elsewhere it is left at the point.
   */
  const aim = (world: Point, event: PointerEvent, other?: string): { end: ArrowEnd; over: Overlay["sides"] } => {
    const point = { x: Math.round(world.x), y: Math.round(world.y) };
    // Command or Control leaves it at the point, whatever is under it.
    if (event.metaKey || event.ctrlKey) return { end: point, over: null };
    const state = get();
    const reach = SIDE_REACH / state.camera.z;
    const under = itemAt(state.items, measure, world);
    let near: { id: string; side: Side; distance: number } | undefined;
    for (const item of everyBox(state.items, measure)) {
      if (!ATTACHES.has(item.type) || item.id === other || !hasPlace(item, measure)) continue;
      // Only what is in front counts: a side of something behind what the pointer is on is not what it is aimed at.
      if (under && under.id !== item.id && ATTACHES.has(under.type)) continue;
      const box = boundsOf(item, measure);
      if (!hasPoint({ x: box.x - reach, y: box.y - reach, w: box.w + reach * 2, h: box.h + reach * 2 }, world)) continue;
      // On something small the sides are close together, and the middle of it must stay open to take all of it.
      const within = Math.min(reach, Math.max(4 / state.camera.z, Math.min(box.w, box.h) / 3));
      for (const side of SIDES) {
        const middle = sideMiddle(box, side, item.type === "shape" ? item.shape : undefined);
        const distance = Math.hypot(middle.x - world.x, middle.y - world.y);
        if (distance <= within && (!near || distance < near.distance)) near = { id: item.id, side, distance };
      }
    }
    if (near) return { end: { item: near.id, side: near.side }, over: { id: near.id, side: near.side } };
    if (under && ATTACHES.has(under.type) && under.id !== other) return { end: under.id, over: { id: under.id, side: null } };
    return { end: point, over: null };
  };
  /** What is marked as taking all of an arrow end: the things an end is attached to as a whole. */
  const targetsOf = (...ends: ArrowEnd[]): string[] => ends.filter((end) => typeof end === "string");
  /** What is drawn while an arrow end is being put somewhere. */
  const aimMarks = (over: Overlay["sides"], ...ends: ArrowEnd[]): Pick<Overlay, "targets" | "sides"> => ({ targets: targetsOf(...ends), sides: over });

  /**
   * What a press does. `touch` is true for a finger: it does what a mouse does, but for one thing. By touch a
   * drag moves only what is already picked. From anything else it moves the view, and what is under it is picked by a tap.
   */
  const press = (event: PointerEvent, path: EventTarget[], touch: boolean) => {
    // A press that asks for a menu picks nothing up. What it does is in `onContextMenu`.
    if (gesture || isMenuPress(event)) return;
    const state = get();
    const point = screenPoint(event);
    if (!isTextBox(path[0])) dropWords();

    if (event.button === 1 || (event.button === 0 && (state.spaceHeld || state.tool === "hand"))) {
      set({ overlay: { ...NO_OVERLAY, panning: true } });
      return begin(event, { kind: "pan", start: point, cameraX: state.camera.x, cameraY: state.camera.y });
    }
    if (event.button !== 0) return;
    // A press in the box a component's words are being typed in is the box's: it moves the caret.
    if (state.wording !== null && isTextBox(path[0])) return;
    if (closedBy(event)) return event.preventDefault();
    if (state.placing) {
      // The component riding the pointer goes down where the press is. This comes before the details, which are out of its way while it rides.
      event.preventDefault();
      settle();
      dropPlacing(canvas, { x: event.clientX, y: event.clientY }, event.metaKey || event.ctrlKey);
      return;
    }
    if (state.details !== null) {
      // Under a component's details the board is looked at, not changed. A drag moves the view, as it does under Interact, and a press that goes nowhere closes them, as one beside a menu does.
      return begin(event, { kind: "look", start: point, cameraX: state.camera.x, cameraY: state.camera.y, moved: false });
    }
    // The Preview button on the line of a screen's name is a button, and the press is its own.
    if (hitIn(path).part === "play") return;
    if (state.tool === "interact") {
      // A press inside a component is the component's. Anywhere else, it moves the view.
      const used = hitIn(path);
      if (used.part === "live") {
        // What is used in a run starts over when the run ends.
        if (used.id !== undefined) usedInRun(used.id);
        return;
      }
      set({ overlay: { ...NO_OVERLAY, panning: true } });
      return begin(event, { kind: "pan", start: point, cameraX: state.camera.x, cameraY: state.camera.y });
    }
    const world = toWorld(state.camera, point);

    if (isPutTool(state.tool)) {
      // A click puts one down where its footprint is, and a drag draws it to size.
      settle();
      return begin(event, { kind: "draw", start: world, at: point, what: state.tool, moved: false });
    }
    if (state.tool === "arrow") {
      settle();
      const { end: from, over } = aim(world, event);
      set({ overlay: { ...NO_OVERLAY, ...aimMarks(over, from) } });
      return begin(event, { kind: "arrow", start: point, from, to: from, offer: false });
    }

    const target = hitIn(path);
    if (target.dot) {
      // A dot outside a side of what is selected: an arrow is drawn out of that side.
      const id = state.selection[0];
      if (!id) return;
      settle();
      const from = { item: id, side: target.dot };
      return begin(event, { kind: "arrow", start: point, from, to: from, offer: true });
    }
    if (target.run) {
      const id = state.selection[0];
      if (!id) return;
      beginGesture();
      set({ dragging: true });
      return begin(event, { kind: "bend", id, axis: target.run, origin: state.items });
    }
    if (target.handle) {
      // Nothing locked is sized on the board.
      const begun = unlocked(state.items, state.selection, measure).length === state.selection.length ? resizeStart(state.items, state.selection, measure) : undefined;
      if (!begun) return;
      beginGesture();
      set({ dragging: true });
      // Sizes are read once, as the drag starts. Read live, a note that grows as it is dragged would feed its own growth.
      const sized = withMembers(state.items, state.selection);
      const seen = new Map([...sized].map((id) => [id, measure(id)]));
      return begin(event, { kind: "resize", start: world, origin: state.items, ids: state.selection, handle: target.handle, sizes: (id) => seen.get(id), ...begun, others: snapTargets(state, sized) });
    }
    if (target.end) {
      const id = state.selection[0];
      if (!id) return;
      beginGesture();
      set({ dragging: true });
      return begin(event, { kind: "end", id, end: target.end, origin: state.items });
    }

    if (target.id && target.part === "action") {
      // A button on an item, such as Choose image: the press is the button's, and the item is selected with it.
      settle();
      return select([target.id]);
    }
    if (target.id) {
      let id = target.id;
      // What is open keeps the press: the words being typed, or the component in use, with everything drawn along with it. Its label still picks it up.
      if (state.editing !== null && state.wording === null && rootOf(state.items, state.editing) === id && target.part !== "label") return;
      // A page, or a component that holds others, is one element on the canvas. Which of the things in it was pressed is read from where they are:
      // the outer layer first, then by levels, as a click picks in Figma. With Command or Control, the deepest thing there.
      const holder = id;
      // Something in a group is picked as the group, until the person is in it. With Command or Control, the thing itself.
      const whole = deepKey(event) ? undefined : groupOver(state, holder, "click");
      const under = whole !== undefined || target.part === "label" || target.part === "edge" ? undefined : heldAt(holder, world);
      const picked = under === undefined ? holder : pickIn(holder, under, deepKey(event) ? "deepest" : "click");
      const deep = picked === holder ? undefined : picked;
      let inside: string | undefined;
      if (whole !== undefined) id = whole;
      if (deep) {
        // A press inside a page that is selected is on the page, so it can be dragged by what it holds. A click there, with no drag, goes in to what was pressed.
        const outer = !event.shiftKey && !deepKey(event) && state.selection.includes(holder) && state.items.find((item) => item.id === holder)?.type === "frame";
        if (outer) inside = deep;
        id = outer ? holder : deep;
      }
      // A part of a component is picked once its component is: by a press beside the part that is selected, or with Command or Control, which goes to the deepest thing there.
      // Shift adds to what is selected, which is never a part.
      const within = under ?? holder;
      const picks = !event.shiftKey && target.part !== "label" && target.part !== "edge" && (deepKey(event) || selectedPart(state)?.item === within) ? partUnder(within, world, deepKey(event) ? "deepest" : "click") : undefined;
      if (touch && (picks !== undefined || !state.selection.includes(id))) return beginTouch(event, path);
      if (picks) {
        settle();
        selectPart(within, picks);
        return begin(event, { kind: "part", start: point, told: false });
      }
      if (target.part === "tag" && whole === undefined) {
        // The words on an arrow: a press picks the arrow, and a drag moves them along its line.
        settle();
        if (!state.selection.includes(id)) select(event.shiftKey ? [...state.selection, id] : [id]);
        return begin(event, { kind: "label", id, start: point, origin: state.items, moved: false });
      }
      const chosen = state.selection.includes(id);
      settle();
      const pressed = state.items.find((item) => item.id === id);
      // A section or a frame is a place to work in. A click on the empty part of one picks it, and a drag from there
      // sweeps up what is in it, as on the bare board. Once it is picked, the same drag moves it. Its name always does.
      // One with nothing in it has nothing to sweep up, so it is picked up by a drag like any other thing.
      const place = deep === undefined && target.part !== "label" && (pressed?.type === "section" || pressed?.type === "frame");
      if (!chosen && place && (withCarried(state.items, [id], measure).size > 1 || state.items.some((item) => parentOf(item) === id))) {
        const level = levelAt(state, world);
        if (!event.shiftKey) select([]);
        return begin(event, { kind: "marquee", start: point, base: event.shiftKey ? state.selection : [], pressed: id, moved: false, level });
      }
      let selection = state.selection;
      if (event.shiftKey) selection = chosen ? selection.filter((other) => other !== id) : [...selection, id];
      else if (!chosen) selection = [id];
      select(selection);
      const narrowOnClick = inside !== undefined || (chosen && !event.shiftKey && selection.length > 1);
      if (!selection.includes(id)) return event.preventDefault();
      return begin(event, pressed && isHeld(pressed) ? carryOf(world, inside ?? id, narrowOnClick) : moveOf(world, inside ?? id, narrowOnClick));
    }

    if (touch) return beginTouch(event, path);
    settle();
    const level = levelAt(state, world);
    if (!event.shiftKey) select([]);
    begin(event, { kind: "marquee", start: point, base: event.shiftKey ? state.selection : [], pressed: undefined, moved: false, level });
  };

  /** One finger down on what is not picked: nothing is changed yet. What it does is told by what the finger does next. */
  const beginTouch = (event: PointerEvent, path: EventTarget[]) => {
    const { camera } = get();
    const hold = window.setTimeout(() => {
      if (gesture?.kind !== "touch" || gesture.down !== event || gesture.moved) return;
      // Held still: the menu a right-click there opens. The finger is still down, and lifting it does nothing more.
      gesture = undefined;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      menuHeld = performance.now();
      menuAt(event, path);
    }, HOLD_MS);
    begin(event, { kind: "touch", start: screenPoint(event), cameraX: camera.x, cameraY: camera.y, moved: false, down: event, path, hold });
  };

  /**
   * A finger that went down on a connector lying over something selected is now a drag: it moves what is selected,
   * as if the connector were not there. True when it does. Lifted without a drag it was a tap, which picks the connector.
   */
  const dragUnder = (touch: Extract<Gesture, { kind: "touch" }>): boolean => {
    const { items } = get();
    const isArrow = (id: string | undefined) => items.some((item) => item.id === id && item.type === "arrow");
    if (!isArrow(hitIn(touch.path).id)) return false;
    const under = root
      .elementsFromPoint(touch.down.clientX, touch.down.clientY)
      .map((element) => element.closest<HTMLElement>("[data-item]"))
      .find((element) => element && !isArrow(element.dataset.item));
    if (!under) return false;
    // The press is run again on what is under it. Only a press on what is selected starts a drag of it by touch.
    gesture = undefined;
    press(touch.down, [under], true);
    const begun = gesture as Gesture | undefined;
    if (begun?.kind === "move" || begun?.kind === "carry") return true;
    if (begun?.kind === "touch") clearTimeout(begun.hold);
    gesture = touch;
    return false;
  };

  /** Give up what is being dragged: what was being moved, sized or drawn goes back to how it was, and letting go then changes nothing. */
  const giveUp = () => {
    if (!gesture || givenUp) return;
    givenUp = true;
    if ((gesture.kind === "move" && gesture.moved) || gesture.kind === "resize" || gesture.kind === "end" || gesture.kind === "bend" || (gesture.kind === "label" && gesture.moved)) change(gesture.origin);
    if (gesture.kind === "marquee") select(gesture.base);
    set({ overlay: NO_OVERLAY });
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType !== "touch") return press(event, event.composedPath(), false);
    fingers.set(event.pointerId, screenPoint(event));
    if (fingers.size === 1) return press(event, event.composedPath(), true);
    // A second finger gives up whatever the first was doing, and the two move the view together.
    if (gesture && gesture.kind !== "pinch") {
      giveUp();
      finish(event, true);
    }
    for (const id of fingers.keys()) canvas.setPointerCapture(id);
    event.preventDefault();
    // Under Interact the sheet this puts over the board keeps the two fingers from the components.
    set({ overlay: { ...NO_OVERLAY, panning: true } });
    gesture = { kind: "pinch", ...pinchOf() };
    givenUp = false;
  };

  /**
   * A right-click picks what a click there would, and opens the menu for it. What is already selected stays
   * selected, with everything selected beside it. On a part, when a click there would pick the part, the menu
   * is the part's. On the board where nothing is, the selection is let go and the menu is the board's. With
   * Shift the browser's own menu opens instead, as it does in Preview and where words are typed.
   */
  const onContextMenu = (event: MouseEvent) => {
    // A finger held still has opened it already.
    if (performance.now() - menuHeld < 1000) return event.preventDefault();
    menuAt(event, event.composedPath());
  };
  const menuAt = (event: MouseEvent, path: EventTarget[]) => {
    const before = get();
    if (event.shiftKey || before.tool === "interact" || isTextBox(path[0])) return;
    // With a tool that puts things down the board takes every press itself, so what is under this one is found by where things are.
    const under = before.tool === "select" ? undefined : itemAt(before.items, measure, worldPoint(event));
    const target: Hit = before.tool === "select" ? hitIn(path) : { ...(under ? { id: rootOf(before.items, under.id) } : {}), part: "body" };
    // What is open keeps the press, and the browser's menu with it.
    if (before.editing !== null && before.wording === null && target.id !== undefined && rootOf(before.items, before.editing) === target.id && target.part !== "label") return;
    event.preventDefault();
    // Under a component's details the board is only looked at, and nothing on its way to the board has a menu. With everything put away there is nowhere to draw one.
    if (gesture || before.placing || before.details !== null || before.bare) return;
    settle();
    if (before.tool !== "select") setTool("select");
    const state = get();
    const at = { x: event.clientX, y: event.clientY };
    const world = worldPoint(event);
    if (target.id === undefined) {
      // A handle, an end or a dot is drawn on what is selected, so a press on one is a press on that.
      if ((target.handle || target.end || target.dot || target.run) && state.selection.length > 0) return openMenu(at, selectedPart(state) ? { kind: "part" } : { kind: "things", at: world });
      select([]);
      return openMenu(at, { kind: "canvas", at: world });
    }
    // The name of a screen and its Preview button are on the screen, and never on its layout.
    const holder = target.id;
    const onName = target.part === "label" || target.part === "edge" || target.part === "play";
    // In a group it is the group's menu, or the thing's own once the person is in the group.
    const whole = deepKey(event) ? undefined : groupOver(state, holder, "click");
    const inside = onName || whole !== undefined ? undefined : heldAt(holder, world);
    const id = whole ?? (inside === undefined ? holder : pickIn(holder, inside, deepKey(event) ? "deepest" : "click"));
    const within = inside ?? holder;
    if (!onName && whole === undefined && (deepKey(event) || selectedPart(state)?.item === within)) {
      const picks = partUnder(within, world, deepKey(event) ? "deepest" : "click");
      if (picks && selectPart(within, picks)) return openMenu(at, { kind: "part" });
    }
    // Selecting it again lets go of a part of it that was being looked at.
    if (!state.selection.includes(id)) select([id]);
    else if (state.part !== null) select(state.selection);
    openMenu(at, { kind: "things", at: world });
  };

  /** Mark the held component under the pointer, so it is plain what a press would pick. */
  const mark = (id: string | null) => {
    // The Layers list marks things too. Over the board, the pointer is here and not there, so whatever it left marked is let go.
    if (id === pointed && get().hovered === id) return;
    pointed = id;
    if (get().hovered !== id) set({ hovered: id });
  };
  /** Where the pointer last was over the board with nothing held down, so what is marked can follow a key. */
  let lastOver: { clientX: number; clientY: number } | null = null;
  /**
   * The part of the component under the pointer that the next press would pick, to mark it. With a part selected, the one a
   * click picks. With the component selected, a click on it changes nothing, so it is the part a double click would go in to:
   * that is how it shows there is something inside. Over words the component itself holds there is none, since a double click
   * there types. With Command or Control, the deepest part there.
   */
  const partToPoint = (holder: string, within: string, at: { clientX: number; clientY: number }, deep: boolean): number[] | undefined => {
    const state = get();
    const world = worldPoint(at);
    const chosen = selectedPart(state);
    if (chosen?.item === within && !deep) {
      const path = partUnder(within, world, "click");
      return path && (path.length !== chosen.path.length || path.some((index, level) => index !== chosen.path[level])) ? path : undefined;
    }
    if (!deep && !(state.selection.length === 1 && state.selection[0] === within)) return undefined;
    const path = partUnder(within, world, deep ? "deepest" : "drill");
    if (!path || deep) return path;
    return wordsUnder(at, holder) ? undefined : path;
  };
  const hoverOn = (target: Hit, at: { clientX: number; clientY: number }, deep: boolean) => {
    const state = get();
    if (state.tool !== "select" || state.placing || state.details !== null || state.editing !== null || state.spaceHeld) {
      pointAtPart(null);
      return mark(null);
    }
    // Over something in a group, the group is what a press would pick, until the person is in it.
    const whole = target.id === undefined || deep ? undefined : groupOver(state, target.id, "click");
    if (whole !== undefined) {
      pointAtPart(null);
      return mark(whole);
    }
    const inRoom = target.id !== undefined && target.part !== "label" && target.part !== "edge" && target.part !== "action";
    const under = inRoom ? heldAt(target.id as string, worldPoint(at)) : undefined;
    const picked = under === undefined || target.id === undefined ? undefined : pickIn(target.id, under, deep ? "deepest" : "click");
    mark(picked === undefined || picked === target.id ? null : picked);
    const within = inRoom ? (under ?? (target.id as string)) : undefined;
    const path = within === undefined ? undefined : partToPoint(target.id as string, within, at, deep);
    pointAtPart(path ? (within as string) : null, path);
  };
  const hover = (event: PointerEvent) => {
    lastOver = { clientX: event.clientX, clientY: event.clientY };
    hoverOn(hitIn(event.composedPath()), lastOver, deepKey(event));
  };
  /** Mark again where the pointer rests: what a press would pick there goes by what is selected, and that just changed. */
  const remark = (deep: boolean) => {
    if (!lastOver || gesture) return;
    hoverOn(hitAt(lastOver.clientX, lastOver.clientY), lastOver, deep);
  };
  /**
   * What is marked is what a press would pick, so it changes the moment Command or Control goes down or comes up.
   * Any other key may have changed what is selected, Enter into a group or Escape out of one, so it is marked again when the key comes up.
   */
  const onDeepKey = (event: KeyboardEvent) => {
    if (event.type === "keydown" && event.key !== "Meta" && event.key !== "Control") return;
    remark(deepKey(event));
  };

  /** Where the pointer is over the canvas is kept, and shown to a tool that puts something down, which draws its footprint there. */
  const follow = (event: PointerEvent) => {
    const point = screenPoint(event);
    rememberPointer(point);
    const { tool, pointer } = get();
    if (isPutTool(tool) ? pointer?.x !== point.x || pointer.y !== point.y : pointer !== null) set({ pointer: isPutTool(tool) ? point : null });
  };

  /** With the tool that draws arrows, what an arrow would start on is marked before the press. */
  const aimAhead = (event: PointerEvent) => {
    const state = get();
    if (state.spaceHeld || state.placing || state.details !== null) return;
    const { end, over } = aim(worldPoint(event), event);
    const before = state.overlay;
    const targets = targetsOf(end);
    if (before.sides?.id === over?.id && before.sides?.side === over?.side && before.targets[0] === targets[0]) return;
    set({ overlay: { ...NO_OVERLAY, targets, sides: over } });
  };

  const onPointerMove = (event: PointerEvent) => {
    const touch = event.pointerType === "touch";
    if (touch && fingers.has(event.pointerId)) fingers.set(event.pointerId, screenPoint(event));
    follow(event);
    // A finger marks nothing on its way: there is no pointer resting over the board to mark for.
    if (!gesture) return touch ? undefined : get().tool === "arrow" ? aimAhead(event) : hover(event);
    if (givenUp) return;
    const state = get();
    const point = screenPoint(event);
    const slop = touch ? TOUCH_SLOP : DRAG_THRESHOLD;
    const world = toWorld(state.camera, point);
    // Command or Control lets go of the guides for as long as it is held.
    const snapping = !(event.metaKey || event.ctrlKey);
    const reach = SNAP_DISTANCE / state.camera.z;
    switch (gesture.kind) {
      case "pan":
        set({ camera: { ...state.camera, x: gesture.cameraX + point.x - gesture.start.x, y: gesture.cameraY + point.y - gesture.start.y } });
        break;
      case "touch":
        if (!gesture.moved) {
          if (Math.hypot(point.x - gesture.start.x, point.y - gesture.start.y) < slop) break;
          clearTimeout(gesture.hold);
          if (dragUnder(gesture)) return onPointerMove(event);
          gesture.moved = true;
          // The view goes from where the finger is now, so it does not jump the little way that made this a drag.
          gesture.start = point;
        }
        set({ camera: { ...state.camera, x: gesture.cameraX + point.x - gesture.start.x, y: gesture.cameraY + point.y - gesture.start.y } });
        break;
      case "pinch": {
        const next = pinchOf();
        const moved = { ...state.camera, x: state.camera.x + next.center.x - gesture.center.x, y: state.camera.y + next.center.y - gesture.center.y };
        const camera = gesture.spread !== undefined && next.spread !== undefined && next.spread !== gesture.spread ? zoomAt(moved, next.center, (moved.z * next.spread) / gesture.spread) : moved;
        if (camera.z !== moved.z) zoomUnderWay();
        set({ camera });
        gesture.center = next.center;
        gesture.spread = next.spread;
        break;
      }
      case "look":
        if (!gesture.moved) {
          if (Math.hypot(point.x - gesture.start.x, point.y - gesture.start.y) < slop) break;
          gesture.moved = true;
        }
        set({ overlay: { ...NO_OVERLAY, panning: true }, camera: { ...state.camera, x: gesture.cameraX + point.x - gesture.start.x, y: gesture.cameraY + point.y - gesture.start.y } });
        break;
      case "move": {
        let dx = world.x - gesture.start.x;
        let dy = world.y - gesture.start.y;
        if (!gesture.moved) {
          if (Math.hypot(dx, dy) * state.camera.z < slop) break;
          gesture.moved = true;
          beginGesture();
          set({ dragging: true, lifted: gesture.ids });
        }
        // Shift keeps the drag to the direction it has gone furthest in.
        if (event.shiftKey) {
          if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
          else dx = 0;
        }
        const { origin, ids, bounds, others } = gesture;
        let lines: Pick<State["overlay"], "guides" | "gaps"> = NO_OVERLAY;
        if (bounds && snapping) {
          const snapped = snapBox({ ...bounds, x: bounds.x + dx, y: bounds.y + dy }, others, reach);
          // The direction Shift is holding still does not snap either.
          const held = event.shiftKey ? (dx === 0 ? "x" : "y") : undefined;
          if (held !== "x") dx = snapped.x - bounds.x;
          if (held !== "y") dy = snapped.y - bounds.y;
          lines = { guides: snapped.guides.filter((guide) => guide.axis !== held), gaps: snapped.gaps.filter((gap) => gap.axis !== held) };
        }
        // Over something that would take it in, that is what is shown, and not what it lines up with.
        const marks = gesture.nests ? dropMarks(world, ids, !snapping) : undefined;
        const overlay = marks?.targets.length ? { ...NO_OVERLAY, ...marks } : { ...NO_OVERLAY, guides: lines.guides, gaps: lines.gaps };
        change((items) => moveBy(items, origin, ids, dx, dy), { also: { overlay } });
        break;
      }
      case "carry": {
        const dx = world.x - gesture.start.x;
        const dy = world.y - gesture.start.y;
        if (!gesture.moved) {
          if (Math.hypot(dx, dy) * state.camera.z < slop) break;
          gesture.moved = true;
        }
        const marks = dropMarks(world, new Set(gesture.ids), !snapping);
        // With nothing under it to take it, it would land on the board itself, here.
        const landing = marks.targets.length > 0 ? undefined : union([...gesture.boxes.values()].map((box) => ({ ...box, x: box.x + dx, y: box.y + dy })));
        set({ overlay: { ...NO_OVERLAY, ...marks, draft: landing ?? null } });
        break;
      }
      case "resize": {
        const { origin, ids, handle, start, sizes, from, options, others } = gesture;
        const free = { dx: world.x - start.x, dy: world.y - start.y, guides: NO_OVERLAY.guides };
        const drag = snapping ? resizeSnapped(from, handle, free.dx, free.dy, others, reach, options) : free;
        change((items) => resizeItems(items, origin, ids, handle, drag.dx, drag.dy, sizes), { also: { overlay: { ...NO_OVERLAY, guides: drag.guides } } });
        break;
      }
      case "marquee": {
        const began = !gesture.moved;
        if (began) {
          if (Math.hypot(point.x - gesture.start.x, point.y - gesture.start.y) < slop) break;
          gesture.moved = true;
        }
        const marquee = fromPoints(gesture.start, point);
        const area = fromPoints(toWorld(state.camera, gesture.start), world);
        // Nothing moves while the box is drawn, so where each connector runs is worked out once for all its steps.
        if (gesture.lines?.items !== state.items || gesture.lines.measured !== state.measured) gesture.lines = { items: state.items, measured: state.measured, of: new Map() };
        const lines = gesture.lines.of;
        const find = boxFinder(state.items);
        const locked = lockedIn(state.items, measure);
        const unseen = unseenIn(state.items, measure);
        const inside = state.items.filter((item) => {
          // A group is picked by what is in it. What is locked or hidden is not picked on the board.
          if (item.type === "group" || locked.has(item.id) || unseen.has(item.id)) return false;
          if (!isBox(item)) {
            let flat = lines.get(item.id);
            if (!flat) lines.set(item.id, (flat = arrowRoute(item, find, measure)?.flat ?? []));
            const corners = flat;
            return corners.some((corner, index) => index > 0 && lineTouches(area, corners[index - 1] as Point, corner));
          }
          // What something else holds is picked by a press, not swept up with what holds it.
          if (isHeld(item)) return false;
          const box = boundsOf(item, measure);
          // A section or frame is chosen only when all of it is inside, so a drag across one picks what it holds.
          return item.type === "section" || item.type === "frame" ? contains(area, box) : intersects(area, box);
        });
        // What is in a group is picked as the group. Begun in a group, the box picks among what is in that one.
        const pick = pickerAtLevel(state.items, gesture.level);
        const selection = [...new Set([...gesture.base, ...inside.flatMap((item) => pick(item.id) ?? [])])];
        // Most steps take in nothing new. Then only the box is drawn, and what goes by the selection is left alone.
        const same = !began && selection.length === state.selection.length && selection.every((id, index) => id === state.selection[index]);
        set({ overlay: { ...NO_OVERLAY, marquee }, ...(same ? {} : { selection }) });
        break;
      }
      case "draw":
        // Until it is a drag, the footprint stays where it would go down.
        if (!gesture.moved) {
          if (Math.hypot(point.x - gesture.at.x, point.y - gesture.at.y) < slop) break;
          gesture.moved = true;
        }
        set({ overlay: { ...NO_OVERLAY, draft: fromPoints(gesture.start, world) } });
        break;
      case "arrow": {
        const { from } = gesture;
        const { end: to, over } = aim(world, event, endItem(from));
        gesture.to = to;
        const drawn = Math.hypot(point.x - gesture.start.x, point.y - gesture.start.y) >= slop;
        set({ overlay: { ...NO_OVERLAY, arrow: drawn ? { from, to, line: state.draw.line } : null, ...aimMarks(over, from, to) } });
        break;
      }
      case "end": {
        const { id, end } = gesture;
        const arrow = state.items.find((item) => item.id === id);
        if (arrow?.type !== "arrow") break;
        const { end: next, over } = aim(world, event, endItem(end === "from" ? arrow.to : arrow.from));
        change((items) => items.map((item) => (item.id === id && item.type === "arrow" ? { ...item, [end]: next } : item)), { also: { overlay: { ...NO_OVERLAY, ...aimMarks(over, next) } } });
        break;
      }
      case "bend": {
        const { id, axis } = gesture;
        const arrow = state.items.find((item) => item.id === id);
        if (arrow?.type !== "arrow") break;
        const value = Math.round(axis === "x" ? world.x : world.y);
        const bend = axis === "x" ? { x: value } : { y: value };
        // It goes only where the line can still reach it without doubling back over a side. Past that, it stays where it last could.
        const line = arrowRoute({ ...arrow, bend }, boxFinder(state.items), measure);
        if (!line?.runs.some((run) => run.axis === axis && Math.abs(run.at[axis] - value) < 0.5)) break;
        change((items) => items.map((item) => (item.id === id && item.type === "arrow" ? { ...item, bend } : item)));
        break;
      }
      case "part":
        // A part stays where its component draws it. The component is not moved in its place: moving something other than what is selected would be a surprise.
        if (!gesture.told && Math.hypot(point.x - gesture.start.x, point.y - gesture.start.y) >= slop) {
          gesture.told = true;
          partIsReadOnly();
        }
        break;
      case "label": {
        if (!gesture.moved) {
          if (Math.hypot(point.x - gesture.start.x, point.y - gesture.start.y) < slop) break;
          gesture.moved = true;
          beginGesture();
          set({ dragging: true });
        }
        const { id } = gesture;
        const arrow = state.items.find((item) => item.id === id);
        const line = arrow?.type === "arrow" ? arrowRoute(arrow, boxFinder(state.items), measure) : undefined;
        if (!line) break;
        // Never so near an end that the words would sit on what is drawn there.
        const part = Math.round(Math.min(0.92, Math.max(0.08, nearestAlong(line.flat, world).part)) * 100) / 100;
        change((items) =>
          items.map((item) => {
            if (item.id !== id || item.type !== "arrow") return item;
            const { labelAt: _labelAt, ...rest } = item;
            return part === 0.5 ? rest : { ...rest, labelAt: part };
          }),
        );
        break;
      }
    }
  };

  const finish = (event: PointerEvent, cancelled: boolean) => {
    const done = gesture;
    if (!done) return;
    const dropped = cancelled || givenUp;
    gesture = undefined;
    givenUp = false;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    set(get().dragging ? { overlay: NO_OVERLAY, dragging: false, lifted: null } : { overlay: NO_OVERLAY });
    const state = get();
    const world = worldPoint(event);
    /** The sections among `ids`, and in the groups among them. */
    const sectionsIn = (ids: Iterable<string>) => {
      const all = withMembers(state.items, ids);
      return state.items.filter((item) => item.type === "section" && all.has(item.id)).map((item) => item.id);
    };
    switch (done.kind) {
      case "pan":
      case "pinch":
        rememberCamera();
        break;
      case "touch":
        clearTimeout(done.hold);
        if (done.moved) rememberCamera();
        break;
      case "look":
        if (done.moved) rememberCamera();
        else if (!dropped) {
          closed = { at: performance.now(), x: event.clientX, y: event.clientY };
          closeDetails();
        }
        break;
      case "move":
        if (done.moved) {
          // Let go over a page or a component that takes others, components go into it. Command or Control leaves them on the board.
          const drop = !dropped && done.nests && !(event.metaKey || event.ctrlKey) ? dropUnder(world, done.ids) : undefined;
          const free = unlocked(state.items, state.selection, measure);
          if (drop) change((items) => putInto(items, items.filter((item) => free.includes(item.id)).map((item) => item.id), drop.place));
          // Let go, each thing is in the section or screen under the pointer, and a section takes in what it came to cover. Space held keeps everything in what it was in.
          else if (!dropped && !state.spaceHeld) change((items) => takenIn(dropAt(items, free, world, measure), sectionsIn(done.ids), measure, done.origin));
          endGesture();
        } else if (done.narrowOnClick && !dropped) select([done.pressed]);
        break;
      case "carry": {
        if (!done.moved) {
          if (done.narrowOnClick && !dropped) select([done.pressed]);
          break;
        }
        if (dropped) break;
        const drop = event.metaKey || event.ctrlKey ? undefined : dropUnder(world, new Set(done.ids));
        if (drop) change((items) => putInto(items, done.ids, drop.place));
        else {
          // Out on the board, each one keeps the place under the pointer it was picked up by.
          const dx = world.x - done.start.x;
          const dy = world.y - done.start.y;
          const places = new Map(done.ids.map((id) => [id, { x: (done.boxes.get(id)?.x ?? done.start.x) + dx, y: (done.boxes.get(id)?.y ?? done.start.y) + dy }]));
          // Each is on top of the section or screen it was let go in, whatever size the layout had made it.
          change((items) => dropAt(takeOut(items, places), done.ids, world, measure, false));
        }
        break;
      }
      case "resize":
        // A section takes in what it came to cover, and lets go of what it no longer touches.
        if (!dropped) change((items) => takenIn(items, sectionsIn(done.ids), measure, done.origin, true));
        endGesture();
        break;
      case "end":
      case "bend":
        endGesture();
        break;
      case "label":
        if (done.moved) endGesture();
        break;
      case "draw": {
        if (dropped) break;
        const box = fromPoints(done.start, world);
        // A drag draws it that size. A press alone puts one down at the usual size. Text is drawn only as wide as the drag: it is as tall as its words.
        const drawn = done.moved && box.w * state.camera.z > SMALLEST_DRAWN && (done.what === "text" || box.h * state.camera.z > SMALLEST_DRAWN);
        if (drawn) createAt(done.what, box, { w: Math.round(box.w), h: Math.round(box.h) });
        else createAt(done.what, done.start);
        break;
      }
      case "arrow": {
        const point = screenPoint(event);
        const drawn = Math.hypot(point.x - done.start.x, point.y - done.start.y) >= (event.pointerType === "touch" ? TOUCH_SLOP : DRAG_THRESHOLD);
        if (dropped || !drawn) break;
        const id = addArrow(done.from, done.to);
        // Drawn off the side of something and let go on empty board, what goes at its end is offered there.
        const loose = endPoint(done.to);
        if (id && done.offer && loose) set({ offer: { arrow: id, x: loose.x, y: loose.y } });
        break;
      }
      case "marquee":
        // A click on the empty part of a section or a frame picks it. With Shift it joins what is picked, or leaves it.
        if (done.pressed !== undefined && !done.moved && !dropped) {
          const id = done.pressed;
          select(event.shiftKey ? (done.base.includes(id) ? done.base.filter((other) => other !== id) : [...done.base, id]) : [id]);
        }
        break;
    }
  };

  /** A finger came up, or was taken away. True when two were moving the view and another is still down: it goes on with that one. */
  const lifted = (event: PointerEvent): boolean => {
    if (event.pointerType !== "touch") return false;
    fingers.delete(event.pointerId);
    if (gesture?.kind !== "pinch" || fingers.size === 0) return false;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    Object.assign(gesture, pinchOf());
    return true;
  };

  const onPointerUp = (event: PointerEvent) => {
    if (lifted(event)) return;
    if (gesture?.kind === "touch" && !gesture.moved && !givenUp) {
      // A tap: what a click there does, all at once, now that it is known not to be a drag.
      const { down, path, hold } = gesture;
      clearTimeout(hold);
      gesture = undefined;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      tapping = true;
      try {
        press(down, path, false);
      } finally {
        tapping = false;
      }
    }
    const clicked = gesture === undefined || ((gesture.kind === "move" || gesture.kind === "carry") && !gesture.moved);
    finish(event, false);
    // A click changed what is selected with the pointer still where it was.
    if (clicked) remark(deepKey(event));
  };
  const onPointerCancel = (event: PointerEvent) => {
    if (!lifted(event)) finish(event, true);
  };
  /** A finger that came up somewhere the board does not hear of is no longer on it. */
  const onWindowPointerEnd = (event: PointerEvent) => {
    if (event.pointerType === "touch" && !event.composedPath().includes(canvas)) fingers.delete(event.pointerId);
  };

  /** Whether the pointer is over the board is kept, so a key can go by it: Space moves the board only from there. */
  const onPointerEnter = () => set({ overBoard: true });
  const onPointerLeave = () => {
    // Only what the board marked is the board's to let go: by now the Layers list may have marked the row the pointer went to.
    if (pointed !== null && get().hovered === pointed) set({ hovered: null });
    pointAtPart(null);
    pointed = null;
    lastOver = null;
    rememberPointer(null);
    set({ overBoard: false, pointer: null });
  };

  /** A component being placed follows the pointer wherever it goes in the window, over the panels too. Over the board, what would take it in is marked. */
  const onWindowPointerMove = (event: PointerEvent) => {
    const state = get();
    if (!state.placing) return;
    movePlacing({ x: event.clientX, y: event.clientY });
    const overBoard = root.elementFromPoint(event.clientX, event.clientY)?.closest(".m-canvas") === canvas;
    const marks = overBoard ? dropMarks(worldPoint(event), new Set(), event.metaKey || event.ctrlKey) : undefined;
    const before = state.overlay;
    if (marks?.targets.length) {
      if (before.targets[0] !== marks.targets[0] || before.drop?.x !== marks.drop?.x || before.drop?.y !== marks.drop?.y || before.drop?.w !== marks.drop?.w || before.drop?.h !== marks.drop?.h) set({ overlay: { ...NO_OVERLAY, ...marks } });
    } else if (before.targets.length > 0 || before.drop) set({ overlay: NO_OVERLAY });
  };

  /** Escape gives a drag up: what was being moved, sized or drawn goes back to how it was. */
  const onKeyDown = (event: KeyboardEvent) => {
    const { placing } = get();
    // A component being placed is given up by Escape, and put down where it is by Enter.
    if (placing && (event.key === "Escape" || event.key === "Enter")) {
      event.stopPropagation();
      event.preventDefault();
      if (event.key === "Enter") dropPlacing(canvas, placing);
      else cancelPlacing();
      return;
    }
    if (event.key !== "Escape" || !gesture || givenUp || gesture.kind === "pan" || gesture.kind === "look" || gesture.kind === "part" || gesture.kind === "touch" || gesture.kind === "pinch") return;
    if (gesture.kind === "carry" && !gesture.moved) return;
    event.stopPropagation();
    event.preventDefault();
    giveUp();
  };

  /**
   * Under Interact a link wins (see `takeLinked`). Which held component a press was on is read from the
   * mark on what it drew. A component with no link keeps the pointer.
   */
  const linkedUnder = (event: Event): string | undefined => {
    if (get().tool !== "interact") return undefined;
    const path = event.composedPath();
    const target = hitIn(path);
    if (target.id === undefined || target.part !== "live") return undefined;
    const drew = path.find((node): node is Element => node instanceof Element && node.hasAttribute(ITEM_ATTRIBUTE));
    // An element two components share is marked for both, and the press is the inner one's.
    const id = (drew && heldIds(drew).at(-1)) ?? target.id;
    return linkFor(id) ? id : undefined;
  };
  const onLinked = (event: Event) => {
    const id = linkedUnder(event);
    if (id !== undefined) takeLinked(event, id);
  };

  /** The words of a live component under the pointer that one of its text controls holds, in the board item `within`. */
  const wordsUnder = (event: { clientX: number; clientY: number }, within: string): { id: string; control: string } | undefined => {
    const found = root.host instanceof HTMLElement ? wordsAt(root.host, within, event.clientX, event.clientY) : undefined;
    if (!found) return undefined;
    const state = get();
    const owner = state.items.find((candidate) => candidate.id === found.owner);
    if (owner?.type !== "component" || owner.state !== undefined) return undefined;
    const definition = state.runtime.definitions.find((candidate) => candidate.id === owner.component);
    const control = definition && textControl(definition.controls, owner.values, found.words);
    return control === undefined ? undefined : { id: owner.id, control };
  };

  const onDoubleClick = (event: MouseEvent) => {
    const state = get();
    if (state.tool !== "select") return;
    if (closedBy(event)) return;
    const target = hitAt(event.clientX, event.clientY);
    // Inside something that is open for use, a double click is the component's own.
    if (state.editing !== null && state.wording === null && target.id !== undefined && rootOf(state.items, state.editing) === target.id) return;
    // In a group it goes one level in: from the group to what is under the pointer in it. Only from there does it go on, into the thing itself.
    const whole = target.id === undefined || deepKey(event) ? undefined : groupOver(state, target.id, "drill");
    if (whole !== undefined) {
      if (!(state.selection.length === 1 && state.selection[0] === whole)) select([whole]);
      return remark(false);
    }
    const inRoom = target.id !== undefined && target.part !== "label" && target.part !== "edge";
    const under = inRoom ? heldAt(target.id as string, worldPoint(event)) : undefined;
    // It goes one level further in than what is selected, toward the pointer, and with Command or Control straight to the deepest thing there.
    const drilled = inRoom ? pickIn(target.id as string, under, deepKey(event) ? "deepest" : "drill") : undefined;
    const deep = drilled === target.id ? undefined : drilled;
    // A bar on a stretch of the selected connector lies on its line, so a double click on one is a double click on the line.
    const onLine = target.run !== undefined ? state.selection[0] : undefined;
    const item = state.items.find((candidate) => candidate.id === (deep ?? target.id ?? onLine));
    if (!item || state.editing === item.id) return;
    if (deep !== undefined && !(state.selection.length === 1 && state.selection[0] === deep)) {
      // It went in a level. When that is as far in as there is to go and there are words of its own under the pointer, they are typed where they are.
      select([deep]);
      const reached = deep === under ? wordsUnder(event, target.id as string) : undefined;
      if (reached?.id === deep) startWording(reached.id, reached.control, worldPoint(event));
      return;
    }
    // On an empty image it goes for the picture.
    if (emptyImage(item.id)) return chooseImage(item.id);
    // On a component's own words, when a text control holds them, it types them where they are.
    const words = target.id !== undefined && target.part !== "label" && target.part !== "edge" ? wordsUnder(event, target.id) : undefined;
    if (words) return startWording(words.id, words.control, worldPoint(event));
    // A component is not opened for use: that is what Interact is for. A double click goes in to look at the parts it draws, one level at a time,
    // and with Command or Control to the deepest. On the deepest one, and on a component that draws none, it does nothing.
    if (item.type === "component") {
      const path = target.part === "label" || target.part === "edge" ? undefined : partUnder(item.id, worldPoint(event), deepKey(event) ? "deepest" : "drill");
      if (path) selectPart(item.id, path);
      return;
    }
    // A double click goes in: to the words of a note, a text, a shape or an arrow, or to a name.
    if (item.type === "note" || item.type === "text" || item.type === "shape" || item.type === "arrow" || ((item.type === "section" || item.type === "frame") && target.part === "label")) startEditing(item.id);
  };

  /** True when something of the project's under the pointer can scroll the way the wheel is turning. */
  const scrollsInside = (event: WheelEvent): boolean => {
    for (const node of event.composedPath()) {
      if (node === canvas) return false;
      if (!(node instanceof HTMLElement) || node.getRootNode() === root) continue;
      const style = getComputedStyle(node);
      const vertical = /auto|scroll/.test(style.overflowY) && node.scrollHeight > node.clientHeight && Math.abs(event.deltaY) >= Math.abs(event.deltaX);
      const horizontal = /auto|scroll/.test(style.overflowX) && node.scrollWidth > node.clientWidth && Math.abs(event.deltaX) > Math.abs(event.deltaY);
      if (vertical || horizontal) return true;
    }
    return false;
  };

  /**
   * What the wheel has asked of the view since the last frame. A trackpad sends more turns than there are frames, and
   * moving the view for each one would draw the board more often than it is shown. So the turns are kept, and once a
   * frame the view goes where it would be had each been done as it came.
   */
  let turns: ((camera: Camera) => Camera)[] = [];
  let turnFrame = 0;
  const applyTurns = () => {
    cancelAnimationFrame(turnFrame);
    turnFrame = 0;
    if (turns.length === 0) return;
    const before = get().camera;
    const camera = turns.reduce((view, turn) => turn(view), before);
    turns = [];
    if (camera.z !== before.z) zoomUnderWay();
    set({ camera });
    rememberCamera();
  };
  const turnView = (turn: (camera: Camera) => Camera) => {
    turns.push(turn);
    if (turnFrame === 0) turnFrame = requestAnimationFrame(applyTurns);
  };

  const onWheel = (event: WheelEvent) => {
    const scale = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? PIXELS_PER_LINE : 1;
    // A pinch on a trackpad arrives as a wheel with the control key down.
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      const delta = Math.max(-60, Math.min(60, event.deltaY * scale));
      const at = screenPoint(event);
      turnView((camera) => zoomAt(camera, at, camera.z * Math.exp(-delta * 0.01)));
    } else {
      if (scrollsInside(event)) return;
      event.preventDefault();
      const dx = (event.shiftKey && event.deltaX === 0 ? event.deltaY : event.deltaX) * scale;
      const dy = (event.shiftKey && event.deltaX === 0 ? 0 : event.deltaY) * scale;
      turnView((camera) => ({ ...camera, x: camera.x - dx, y: camera.y - dy }));
    }
  };

  /**
   * Safari on a Mac says a pinch on the trackpad in events of its own, with how far apart the fingers are as a
   * share of where they started, and zooms the whole page unless they are taken. So they are taken everywhere
   * in the window, and over the board they zoom the board. A device with a touch screen says its pinch with
   * two pointers as well, which is where it is read.
   */
  const pinches = navigator.maxTouchPoints === 0;
  let pinchedFrom: number | undefined;
  const onPinch = (event: Event) => {
    event.preventDefault();
    const pinch = event as Event & { scale?: number; clientX: number; clientY: number };
    if (event.type === "gesturestart") pinchedFrom = get().camera.z;
    else if (event.type === "gestureend") pinchedFrom = undefined;
    else if (pinchedFrom !== undefined && typeof pinch.scale === "number") {
      const at = screenPoint(pinch);
      const to = pinchedFrom * pinch.scale;
      turnView((camera) => zoomAt(camera, at, to));
    }
  };
  const keepPage = (event: Event) => event.preventDefault();
  const PINCH = ["gesturestart", "gesturechange", "gestureend"] as const;

  /** A picture or a link in a component in use is not picked up by the browser, unless the project made it draggable. */
  const onDragStart = (event: DragEvent) => {
    const target = event.composedPath()[0];
    if (!(target instanceof Element && target.closest('[draggable="true"]'))) event.preventDefault();
  };

  const hasFiles = (event: DragEvent) => [...(event.dataTransfer?.types ?? [])].includes("Files");
  const onDragOver = (event: DragEvent) => {
    if (hasFiles(event)) event.preventDefault();
  };
  const onDrop = (event: DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    const at = worldPoint(event);
    // Dropped on an empty image, the picture goes into it.
    void addImages([...(event.dataTransfer?.files ?? [])], at, emptyImage(itemAt(get().items, measure, at)?.id)?.id);
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("pointerenter", onPointerEnter);
  canvas.addEventListener("pointerleave", onPointerLeave);
  // On the way down, so a linked component never hears its own press.
  for (const type of LINKED) canvas.addEventListener(type, onLinked, true);
  canvas.addEventListener("dblclick", onDoubleClick);
  canvas.addEventListener("contextmenu", onContextMenu);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  if (pinches) {
    for (const type of PINCH) {
      canvas.addEventListener(type, onPinch);
      window.addEventListener(type, keepPage);
    }
  }
  canvas.addEventListener("dragstart", onDragStart);
  canvas.addEventListener("dragover", onDragOver);
  canvas.addEventListener("drop", onDrop);
  // On the window, and first, so Escape is heard before the shortcuts.
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("keydown", onDeepKey);
  window.addEventListener("keyup", onDeepKey);
  window.addEventListener("pointermove", onWindowPointerMove, true);
  window.addEventListener("pointerup", onWindowPointerEnd, true);
  window.addEventListener("pointercancel", onWindowPointerEnd, true);
  return () => {
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerCancel);
    canvas.removeEventListener("pointerenter", onPointerEnter);
    canvas.removeEventListener("pointerleave", onPointerLeave);
    for (const type of LINKED) canvas.removeEventListener(type, onLinked, true);
    canvas.removeEventListener("dblclick", onDoubleClick);
    canvas.removeEventListener("contextmenu", onContextMenu);
    canvas.removeEventListener("wheel", onWheel);
    for (const type of PINCH) {
      canvas.removeEventListener(type, onPinch);
      window.removeEventListener(type, keepPage);
    }
    // Turns of the wheel that have not been shown yet are not lost.
    applyTurns();
    canvas.removeEventListener("dragstart", onDragStart);
    canvas.removeEventListener("dragover", onDragOver);
    canvas.removeEventListener("drop", onDrop);
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("keydown", onDeepKey);
    window.removeEventListener("keyup", onDeepKey);
    window.removeEventListener("pointermove", onWindowPointerMove, true);
    window.removeEventListener("pointerup", onWindowPointerEnd, true);
    window.removeEventListener("pointercancel", onWindowPointerEnd, true);
  };
}
