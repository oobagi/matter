/**
 * What the pointer does on the canvas: pan, zoom, select, move, resize and
 * draw. These are plain DOM listeners, not React ones, because a press inside
 * a project component starts in the page's own DOM, which Matter's React does
 * not own, and reaches the canvas only as a native event.
 *
 * A component takes the pointer itself in two cases only: under the Interact
 * tool, and while it is the one opened for use by a double click. The rest of
 * the time it is shut to the pointer (see `ComponentView`), and a press on it
 * is a press on an item like any other. A double click on words a text
 * control holds does not open it: the words are typed where they are (see
 * `WordEditor`).
 */
import { isBox, parentOf, type ArrowEnd, type BoxItem, type Item } from "../../shared/board.ts";
import { contains, fromPoints, intersects, lineTouches, toWorld, union, zoomAt, type Handle, type Point, type Rect, type ResizeOptions } from "../../shared/geometry.ts";
import { resizeSnapped, snapBox } from "../../shared/snapping.ts";
import { ancestorsOf, isHeld, putInto, rootOf, takeOut, topmost } from "../../shared/tree.ts";
import { textControl } from "../../shared/definitions.ts";
import { heldIds, ITEM_ATTRIBUTE } from "../../shared/bridge.ts";
import { addArrow, addImages, chooseImage, createAt, emptyImage, followLink, isPutTool, linkFor, select, startEditing, startWording, stopEditing } from "../app/actions.ts";
import { beginGesture, change, endGesture, rememberCamera, revealSelection } from "../app/board.ts";
import { closeDetails } from "../app/details.ts";
import { arrowPath, boundsOf, boxFinder, hasPlace, itemAt, moveBy, resizeItems, resizeStart, withCarried, type Measure, type PutType } from "../app/items.ts";
import { dropUnder, heldAt } from "../app/nesting.ts";
import { cancelPlacing, dropPlacing, movePlacing } from "../app/place.ts";
import { rememberPointer } from "../app/pointer.ts";
import { get, measure, NO_OVERLAY, set, type State } from "../app/store.ts";
import { wordsAt } from "./words.ts";

/** How far the pointer travels before a press counts as a drag. */
const DRAG_THRESHOLD = 3;
/** How small a side, on screen, a drag may draw a new item. One let go smaller than this was a click, and puts down the usual size. */
const SMALLEST_DRAWN = 24;
/** How close, in screen pixels, a dragged box must come to another before it snaps into line. */
const SNAP_DISTANCE = 6;
/** What a mouse wheel that counts in lines scrolls for each line. */
const PIXELS_PER_LINE = 16;
/**
 * What an arrow end attaches to. Over a section or a frame, which are places to draw in, and over empty canvas,
 * it is left where it is put.
 */
const ATTACHES: ReadonlySet<Item["type"]> = new Set(["note", "text", "image", "component"]);

type Gesture =
  | { kind: "pan"; start: Point; cameraX: number; cameraY: number }
  /** On the board under a component's details: a drag moves the view, and a press that goes nowhere closes them. */
  | { kind: "look"; start: Point; cameraX: number; cameraY: number; moved: boolean }
  /** `nests` is true when everything dragged is a component, which a page or another component can take in. */
  | { kind: "move"; start: Point; origin: Item[]; ids: Set<string>; moved: boolean; pressed: string; narrowOnClick: boolean; bounds: Rect | undefined; others: Rect[]; nests: boolean }
  /** A drag of components that something holds: to another place in it, into something else, or out onto the board. Nothing changes until they are let go. */
  | { kind: "carry"; start: Point; ids: string[]; moved: boolean; pressed: string; narrowOnClick: boolean; boxes: Map<string, Rect> }
  | { kind: "resize"; start: Point; origin: Item[]; ids: string[]; handle: Handle; sizes: Measure; from: Rect; options: ResizeOptions; others: Rect[] }
  /** `pressed` is the section or frame the drag started on the empty part of. Let go with no drag, that is what the press picked. */
  | { kind: "marquee"; start: Point; base: string[]; pressed: string | undefined; moved: boolean }
  /** `at` is where on the canvas it started, to tell a drag from a click. */
  | { kind: "draw"; start: Point; at: Point; what: PutType; moved: boolean }
  | { kind: "arrow"; start: Point; from: ArrowEnd; to: ArrowEnd }
  | { kind: "end"; id: string; end: "from" | "to"; origin: Item[] };

interface Hit {
  id?: string;
  part?: string;
  handle?: Handle;
  end?: "from" | "to";
}

export function attachGestures(canvas: HTMLElement): () => void {
  const root = canvas.getRootNode() as ShadowRoot;
  let gesture: Gesture | undefined;
  /** Escape was pressed: the drag goes on until the button is let go, and then nothing is changed. */
  let givenUp = false;
  /** The held component the pointer is over, which is marked on the board. */
  let pointed: string | null = null;
  /** When and where a press on the board last closed a component's details. */
  let closed = { at: -Infinity, x: 0, y: 0 };
  /** True for the second press of a double press whose first one closed a component's details. Closing them is all the two do. */
  const closedBy = (event: { clientX: number; clientY: number }) => performance.now() - closed.at < 500 && Math.hypot(event.clientX - closed.x, event.clientY - closed.y) < 5;

  const screenPoint = (event: { clientX: number; clientY: number }): Point => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const worldPoint = (event: { clientX: number; clientY: number }): Point => toWorld(get().camera, screenPoint(event));

  /** What of Matter's a press landed on. Elements of the project's own are looked through. */
  const hitIn = (nodes: Iterable<EventTarget>): Hit => {
    let part: string | undefined;
    for (const node of nodes) {
      if (node === canvas) break;
      if (!(node instanceof Element) || node.getRootNode() !== root) continue;
      const data = (node as HTMLElement | SVGElement).dataset;
      if (data.handle) return { handle: data.handle as Handle };
      if (data.end) return { end: data.end as "from" | "to" };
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
    canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  /** The boxes on screen a drag or a resize can line up with, leaving out what is being moved. */
  const snapTargets = (state: State, moving: ReadonlySet<string>): Rect[] => {
    // Line up with what the person can see, not with things far off screen.
    const corner = toWorld(state.camera, { x: 0, y: 0 });
    const visible = { ...corner, w: state.viewport.w / state.camera.z, h: state.viewport.h / state.camera.z };
    return state.items
      .filter((item): item is BoxItem => isBox(item) && !isHeld(item) && !moving.has(item.id))
      .map((item) => boundsOf(item, measure))
      .filter((box) => intersects(box, visible));
  };

  /** A drag of the selection, and of what its sections and frames hold, from `start`. */
  const moveOf = (start: Point, pressed: string, narrowOnClick: boolean): Gesture => {
    const state = get();
    const ids = withCarried(state.items, state.selection, measure);
    // The whole group snaps as one box, so the things in it keep their places among themselves.
    const bounds = union(state.items.filter((item): item is BoxItem => isBox(item) && !isHeld(item) && ids.has(item.id)).map((item) => boundsOf(item, measure)));
    const chosen = state.items.filter((item) => state.selection.includes(item.id));
    const nests = chosen.length > 0 && chosen.every((item) => item.type === "component" && !isHeld(item));
    return { kind: "move", start, origin: state.items, ids, moved: false, pressed, narrowOnClick, bounds, others: snapTargets(state, ids), nests };
  };

  /** A drag of the held components in the selection, from `start`. */
  const carryOf = (start: Point, pressed: string, narrowOnClick: boolean): Gesture => {
    const state = get();
    const held = state.items.filter((item): item is BoxItem => isBox(item) && isHeld(item) && state.selection.includes(item.id));
    const ids = topmost(state.items, held.map((item) => item.id));
    const boxes = new Map(held.filter((item) => ids.includes(item.id) && hasPlace(item, measure)).map((item) => [item.id, boundsOf(item, measure)]));
    return { kind: "carry", start, ids, moved: false, pressed, narrowOnClick, boxes };
  };

  /** What shows where dragged components would go: the thing that would take them, and the line among what it holds. */
  const dropMarks = (world: Point, moving: ReadonlySet<string>, free: boolean): Pick<State["overlay"], "targets" | "taking" | "drop"> => {
    const drop = free ? undefined : dropUnder(world, moving);
    return { targets: drop ? [drop.place.parent] : NO_OVERLAY.targets, taking: drop !== undefined, drop: drop?.line ?? null };
  };

  /** Where an arrow end goes when it is put down here: onto the item under it, or left at the point. */
  const endAt = (world: Point, event: PointerEvent, other?: ArrowEnd): ArrowEnd => {
    const point = { x: Math.round(world.x), y: Math.round(world.y) };
    // Command or Control leaves it at the point, whatever is under it.
    if (event.metaKey || event.ctrlKey) return point;
    const under = itemAt(get().items, measure, world);
    return under && ATTACHES.has(under.type) && under.id !== other ? under.id : point;
  };
  const targetsOf = (...ends: ArrowEnd[]): string[] => ends.filter((end) => typeof end === "string");

  const onPointerDown = (event: PointerEvent) => {
    if (gesture) return;
    const state = get();
    const point = screenPoint(event);
    const path = event.composedPath();
    if (!isTextBox(path[0])) dropWords();

    if (event.button === 1 || (event.button === 0 && (state.spaceHeld || state.tool === "hand"))) {
      set({ overlay: { ...NO_OVERLAY, panning: true } });
      return begin(event, { kind: "pan", start: point, cameraX: state.camera.x, cameraY: state.camera.y });
    }
    if (event.button !== 0) return;
    // A press in the box a component's words are being typed in is the box's: it moves the caret.
    if (state.wording !== null && isTextBox(path[0])) return;
    if (closedBy(event)) return event.preventDefault();
    if (state.details !== null) {
      // Under a component's details the board is looked at, not changed. A drag moves the view, as it does under Interact, and a press that goes nowhere closes them, as one beside a menu does.
      return begin(event, { kind: "look", start: point, cameraX: state.camera.x, cameraY: state.camera.y, moved: false });
    }
    if (state.placing) {
      // The component riding the pointer goes down where the press is.
      event.preventDefault();
      settle();
      dropPlacing(canvas, { x: event.clientX, y: event.clientY }, event.metaKey || event.ctrlKey);
      return;
    }
    if (state.tool === "interact") {
      // A press inside a component is the component's. Anywhere else, it moves the view.
      if (hitIn(path).part === "live") return;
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
      const from = endAt(world, event);
      set({ overlay: { ...NO_OVERLAY, targets: targetsOf(from) } });
      return begin(event, { kind: "arrow", start: point, from, to: from });
    }

    const target = hitIn(path);
    if (target.handle) {
      const begun = resizeStart(state.items, state.selection, measure);
      if (!begun) return;
      beginGesture();
      // Sizes are read once, as the drag starts. Read live, a note that grows as it is dragged would feed its own growth.
      const seen = new Map(state.selection.map((id) => [id, measure(id)]));
      return begin(event, { kind: "resize", start: world, origin: state.items, ids: state.selection, handle: target.handle, sizes: (id) => seen.get(id), ...begun, others: snapTargets(state, new Set(state.selection)) });
    }
    if (target.end) {
      const id = state.selection[0];
      if (!id) return;
      beginGesture();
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
      // A page, or a component that holds others, is one element on the canvas. Which of the things in it was pressed is read from where they are.
      const deep = target.part === "label" || target.part === "edge" ? undefined : heldAt(id, world);
      let inside: string | undefined;
      if (deep) {
        // A press inside something selected is on that thing, so it can be dragged by what it holds. A click there, with no drag, goes in to what was pressed.
        const outer = event.shiftKey ? undefined : [...ancestorsOf(state.items, deep)].find((up) => state.selection.includes(up));
        if (outer) inside = deep;
        id = outer ?? deep;
      }
      const chosen = state.selection.includes(id);
      settle();
      const pressed = state.items.find((item) => item.id === id);
      // A section or a frame is a place to work in. A click on the empty part of one picks it, and a drag from there
      // sweeps up what is in it, as on the bare board. Once it is picked, the same drag moves it. Its name always does.
      // One with nothing in it has nothing to sweep up, so it is picked up by a drag like any other thing.
      const place = deep === undefined && target.part !== "label" && (pressed?.type === "section" || pressed?.type === "frame");
      if (!chosen && place && (withCarried(state.items, [id], measure).size > 1 || state.items.some((item) => parentOf(item) === id))) {
        if (!event.shiftKey) select([]);
        return begin(event, { kind: "marquee", start: point, base: event.shiftKey ? state.selection : [], pressed: id, moved: false });
      }
      let selection = state.selection;
      if (event.shiftKey) selection = chosen ? selection.filter((other) => other !== id) : [...selection, id];
      else if (!chosen) selection = [id];
      select(selection);
      const narrowOnClick = inside !== undefined || (chosen && !event.shiftKey && selection.length > 1);
      if (!selection.includes(id)) return event.preventDefault();
      return begin(event, pressed && isHeld(pressed) ? carryOf(world, inside ?? id, narrowOnClick) : moveOf(world, inside ?? id, narrowOnClick));
    }

    settle();
    if (!event.shiftKey) select([]);
    begin(event, { kind: "marquee", start: point, base: event.shiftKey ? state.selection : [], pressed: undefined, moved: false });
  };

  /** Mark the held component under the pointer, so it is plain what a press would pick. */
  const mark = (id: string | null) => {
    // The Layers list marks things too. Over the board, the pointer is here and not there, so whatever it left marked is let go.
    if (id === pointed && get().hovered === id) return;
    pointed = id;
    if (get().hovered !== id) set({ hovered: id });
  };
  const hover = (event: PointerEvent) => {
    const state = get();
    if (state.tool !== "select" || state.placing || state.details !== null || state.editing !== null || state.spaceHeld) return mark(null);
    const target = hitIn(event.composedPath());
    mark(target.id && target.part !== "label" && target.part !== "edge" && target.part !== "action" ? (heldAt(target.id, worldPoint(event)) ?? null) : null);
  };

  /** Where the pointer is over the canvas is kept, and shown to a tool that puts something down, which draws its footprint there. */
  const follow = (event: PointerEvent) => {
    const point = screenPoint(event);
    rememberPointer(point);
    const { tool, pointer } = get();
    if (isPutTool(tool) ? pointer?.x !== point.x || pointer.y !== point.y : pointer !== null) set({ pointer: isPutTool(tool) ? point : null });
  };

  const onPointerMove = (event: PointerEvent) => {
    follow(event);
    if (!gesture) return hover(event);
    if (givenUp) return;
    const state = get();
    const point = screenPoint(event);
    const world = toWorld(state.camera, point);
    // Command or Control lets go of the guides for as long as it is held.
    const snapping = !(event.metaKey || event.ctrlKey);
    const reach = SNAP_DISTANCE / state.camera.z;
    switch (gesture.kind) {
      case "pan":
        set({ camera: { ...state.camera, x: gesture.cameraX + point.x - gesture.start.x, y: gesture.cameraY + point.y - gesture.start.y } });
        break;
      case "look":
        if (!gesture.moved) {
          if (Math.hypot(point.x - gesture.start.x, point.y - gesture.start.y) < DRAG_THRESHOLD) break;
          gesture.moved = true;
        }
        set({ overlay: { ...NO_OVERLAY, panning: true }, camera: { ...state.camera, x: gesture.cameraX + point.x - gesture.start.x, y: gesture.cameraY + point.y - gesture.start.y } });
        break;
      case "move": {
        let dx = world.x - gesture.start.x;
        let dy = world.y - gesture.start.y;
        if (!gesture.moved) {
          if (Math.hypot(dx, dy) * state.camera.z < DRAG_THRESHOLD) break;
          gesture.moved = true;
          beginGesture();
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
        set({ overlay: marks?.targets.length ? { ...NO_OVERLAY, ...marks } : { ...NO_OVERLAY, guides: lines.guides, gaps: lines.gaps } });
        change((items) => moveBy(items, origin, ids, dx, dy));
        break;
      }
      case "carry": {
        const dx = world.x - gesture.start.x;
        const dy = world.y - gesture.start.y;
        if (!gesture.moved) {
          if (Math.hypot(dx, dy) * state.camera.z < DRAG_THRESHOLD) break;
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
        set({ overlay: { ...NO_OVERLAY, guides: drag.guides } });
        change((items) => resizeItems(items, origin, ids, handle, drag.dx, drag.dy, sizes));
        break;
      }
      case "marquee": {
        if (!gesture.moved) {
          if (Math.hypot(point.x - gesture.start.x, point.y - gesture.start.y) < DRAG_THRESHOLD) break;
          gesture.moved = true;
        }
        const marquee = fromPoints(gesture.start, point);
        const area = fromPoints(toWorld(state.camera, gesture.start), world);
        const find = boxFinder(state.items);
        const inside = state.items.filter((item) => {
          if (!isBox(item)) {
            const line = arrowPath(item, find, measure);
            return line !== undefined && lineTouches(area, line.start, line.end);
          }
          // What something else holds is picked by a press, not swept up with what holds it.
          if (isHeld(item)) return false;
          const box = boundsOf(item, measure);
          // A section or frame is chosen only when all of it is inside, so a drag across one picks what it holds.
          return item.type === "section" || item.type === "frame" ? contains(area, box) : intersects(area, box);
        });
        set({ overlay: { ...NO_OVERLAY, marquee }, selection: [...new Set([...gesture.base, ...inside.map((item) => item.id)])] });
        break;
      }
      case "draw":
        // Until it is a drag, the footprint stays where it would go down.
        if (!gesture.moved) {
          if (Math.hypot(point.x - gesture.at.x, point.y - gesture.at.y) < DRAG_THRESHOLD) break;
          gesture.moved = true;
        }
        set({ overlay: { ...NO_OVERLAY, draft: fromPoints(gesture.start, world) } });
        break;
      case "arrow": {
        const { from } = gesture;
        const to = endAt(world, event, typeof from === "string" ? from : undefined);
        gesture.to = to;
        const drawn = Math.hypot(point.x - gesture.start.x, point.y - gesture.start.y) >= DRAG_THRESHOLD;
        set({ overlay: { ...NO_OVERLAY, arrow: drawn ? { from, to } : null, targets: targetsOf(from, to) } });
        break;
      }
      case "end": {
        const { id, end } = gesture;
        const arrow = state.items.find((item) => item.id === id);
        if (arrow?.type !== "arrow") break;
        const other = end === "from" ? arrow.to : arrow.from;
        const next = endAt(world, event, typeof other === "string" ? other : undefined);
        set({ overlay: { ...NO_OVERLAY, targets: targetsOf(next) } });
        change((items) => items.map((item) => (item.id === id && item.type === "arrow" ? { ...item, [end]: next } : item)));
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
    set({ overlay: NO_OVERLAY });
    const state = get();
    const world = worldPoint(event);
    switch (done.kind) {
      case "pan":
        rememberCamera();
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
          if (drop) change((items) => putInto(items, items.filter((item) => state.selection.includes(item.id)).map((item) => item.id), drop.place));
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
          change((items) => takeOut(items, places));
        }
        break;
      }
      case "resize":
      case "end":
        endGesture();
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
        const drawn = Math.hypot(point.x - done.start.x, point.y - done.start.y) >= DRAG_THRESHOLD;
        if (!dropped && drawn) addArrow(done.from, done.to);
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

  const onPointerUp = (event: PointerEvent) => {
    // A plain click may have picked something the properties panel now covers.
    const clicked = gesture === undefined || ((gesture.kind === "move" || gesture.kind === "carry") && !gesture.moved);
    // A section or a frame picked by its empty part is brought out only from under the press itself.
    const within = gesture?.kind === "marquee" && gesture.pressed !== undefined && !gesture.moved ? screenPoint(event).x : undefined;
    finish(event, false);
    // Wait a frame, so the click itself still lands where it was aimed.
    if ((clicked || within !== undefined) && event.button === 0) requestAnimationFrame(() => revealSelection(within));
  };
  const onPointerCancel = (event: PointerEvent) => finish(event, true);

  /** Whether the pointer is over the board is kept, so a key can go by it: Space moves the board only from there. */
  const onPointerEnter = () => set({ overBoard: true });
  const onPointerLeave = () => {
    // Only what the board marked is the board's to let go: by now the Layers list may have marked the row the pointer went to.
    if (pointed !== null && get().hovered === pointed) set({ hovered: null });
    pointed = null;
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
    if (event.key !== "Escape" || !gesture || givenUp || gesture.kind === "pan" || gesture.kind === "look") return;
    if (gesture.kind === "carry" && !gesture.moved) return;
    event.stopPropagation();
    event.preventDefault();
    givenUp = true;
    if ((gesture.kind === "move" && gesture.moved) || gesture.kind === "resize" || gesture.kind === "end") change(gesture.origin);
    if (gesture.kind === "marquee") select(gesture.base);
    set({ overlay: NO_OVERLAY });
  };

  /**
   * Under Interact a link wins. A press or a click on a linked component, or on anything it holds, goes to
   * the link's frame and does nothing else: clicking through a prototype must never change the design.
   * So it is stopped here on its way down, before the project's React hears it. The component's own
   * handlers do not run, it takes no focus, and nothing is written to the board. Which held component
   * it was on is read from the mark on what it drew. A component with no link keeps the pointer.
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
    if (id === undefined) return;
    event.stopPropagation();
    if (event.type === "focusin") {
      const [focused] = event.composedPath();
      if (focused instanceof HTMLElement) focused.blur();
      return;
    }
    // No focus, no selected words, no box ticked by the browser itself.
    if (event.type === "mousedown" || event.type === "click" || event.type === "dblclick") event.preventDefault();
    if (event.type === "click" && (event as MouseEvent).button === 0) followLink(id);
  };
  /** Everything a press is made of, and the focus it would give. */
  const LINKED = ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "dblclick", "focusin", "focusout"] as const;

  /** The words of a live component under the pointer that one of its text controls holds, in the board item `within`. */
  const wordsUnder = (event: MouseEvent, within: string): { id: string; control: string } | undefined => {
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
    const deep = target.id !== undefined && target.part !== "label" && target.part !== "edge" ? heldAt(target.id, worldPoint(event)) : undefined;
    const item = state.items.find((candidate) => candidate.id === (deep ?? target.id));
    if (!item || state.editing === item.id) return;
    // On an empty image it goes for the picture.
    if (emptyImage(item.id)) return chooseImage(item.id);
    // On a component's own words, when a text control holds them, it types them where they are.
    const words = target.id !== undefined && target.part !== "label" && target.part !== "edge" ? wordsUnder(event, target.id) : undefined;
    if (words) return startWording(words.id, words.control, worldPoint(event));
    // A double click goes in: to the words of a note or a text, to a name, or to a component, which is then used like the real thing.
    if (item.type === "note" || item.type === "text" || item.type === "component" || ((item.type === "section" || item.type === "frame") && target.part === "label")) startEditing(item.id);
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

  const onWheel = (event: WheelEvent) => {
    const { camera } = get();
    const scale = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? PIXELS_PER_LINE : 1;
    // A pinch on a trackpad arrives as a wheel with the control key down.
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      const delta = Math.max(-60, Math.min(60, event.deltaY * scale));
      set({ camera: zoomAt(camera, screenPoint(event), camera.z * Math.exp(-delta * 0.01)) });
    } else {
      if (scrollsInside(event)) return;
      event.preventDefault();
      const dx = (event.shiftKey && event.deltaX === 0 ? event.deltaY : event.deltaX) * scale;
      const dy = (event.shiftKey && event.deltaX === 0 ? 0 : event.deltaY) * scale;
      set({ camera: { ...camera, x: camera.x - dx, y: camera.y - dy } });
    }
    rememberCamera();
  };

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
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("dragstart", onDragStart);
  canvas.addEventListener("dragover", onDragOver);
  canvas.addEventListener("drop", onDrop);
  // On the window, and first, so Escape is heard before the shortcuts.
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("pointermove", onWindowPointerMove, true);
  return () => {
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerCancel);
    canvas.removeEventListener("pointerenter", onPointerEnter);
    canvas.removeEventListener("pointerleave", onPointerLeave);
    for (const type of LINKED) canvas.removeEventListener(type, onLinked, true);
    canvas.removeEventListener("dblclick", onDoubleClick);
    canvas.removeEventListener("wheel", onWheel);
    canvas.removeEventListener("dragstart", onDragStart);
    canvas.removeEventListener("dragover", onDragOver);
    canvas.removeEventListener("drop", onDrop);
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("pointermove", onWindowPointerMove, true);
  };
}
