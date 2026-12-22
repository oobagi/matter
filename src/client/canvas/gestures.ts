/**
 * What the pointer does on the canvas: pan, zoom, select, move, resize and
 * draw. These are plain DOM listeners, not React ones, because a press inside
 * a project component starts in the page's own DOM, which Matter's React does
 * not own, and reaches the canvas only as a native event.
 */
import { isBox, type ArrowEnd, type BoxItem, type Item } from "../../shared/board.ts";
import { contains, fromPoints, intersects, lineTouches, toWorld, union, zoomAt, type Handle, type Point, type Rect, type ResizeOptions } from "../../shared/geometry.ts";
import { resizeSnapped, snapBox } from "../../shared/snapping.ts";
import { addArrow, addImages, createAt, select, startEditing, stopEditing } from "../app/actions.ts";
import { beginGesture, change, endGesture, rememberCamera, revealSelection } from "../app/board.ts";
import { arrowPath, boundsOf, boxFinder, itemAt, moveBy, resizeItems, resizeStart, withCarried, type Measure } from "../app/items.ts";
import { get, measure, NO_OVERLAY, set, type State } from "../app/store.ts";

/** How far the pointer travels before a press counts as a drag. */
const DRAG_THRESHOLD = 3;
/** The same, for a press inside a live component, which also has to tell a drag from a slightly shaky click. */
const LIVE_DRAG_THRESHOLD = 4;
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
  | { kind: "move"; start: Point; origin: Item[]; ids: Set<string>; moved: boolean; pressed: string; narrowOnClick: boolean; bounds: Rect | undefined; others: Rect[] }
  | { kind: "resize"; start: Point; origin: Item[]; ids: string[]; handle: Handle; sizes: Measure; from: Rect; options: ResizeOptions; others: Rect[] }
  | { kind: "marquee"; start: Point; base: string[] }
  | { kind: "draw"; start: Point }
  | { kind: "arrow"; start: Point; from: ArrowEnd; to: ArrowEnd }
  | { kind: "end"; id: string; end: "from" | "to"; origin: Item[] };

interface Hit {
  id?: string;
  part?: string;
  handle?: Handle;
  end?: "from" | "to";
}

/** A press inside a live component that has not yet turned into a click or a drag. */
interface Press {
  pointerId: number;
  x: number;
  y: number;
  id: string;
  narrowOnClick: boolean;
}

export function attachGestures(canvas: HTMLElement): () => void {
  const root = canvas.getRootNode() as ShadowRoot;
  let gesture: Gesture | undefined;
  /** Escape was pressed: the drag goes on until the button is let go, and then nothing is changed. */
  let givenUp = false;
  let press: Press | undefined;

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

  /**
   * True when the pressed part of a component drags something of its own: a
   * slider, something the project made draggable, or a text box that already
   * has the keyboard. Matter then leaves the drag to the component.
   */
  const dragsItself = (path: readonly EventTarget[]): boolean => {
    for (const node of path) {
      if (!(node instanceof HTMLElement)) continue;
      if (node.getRootNode() === root) return false;
      if (node instanceof HTMLInputElement && node.type === "range") return true;
      if (node.getAttribute("role") === "slider" || node.getAttribute("draggable") === "true") return true;
      if (isTextBox(node) && node === document.activeElement) return true;
    }
    return false;
  };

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
      .filter((item): item is BoxItem => isBox(item) && !moving.has(item.id))
      .map((item) => boundsOf(item, measure))
      .filter((box) => intersects(box, visible));
  };

  /** A drag of the selection, and of what its sections and frames hold, from `start`. */
  const moveOf = (start: Point, pressed: string, narrowOnClick: boolean): Gesture => {
    const state = get();
    const ids = withCarried(state.items, state.selection, measure);
    // The whole group snaps as one box, so the things in it keep their places among themselves.
    const bounds = union(state.items.filter((item): item is BoxItem => isBox(item) && ids.has(item.id)).map((item) => boundsOf(item, measure)));
    return { kind: "move", start, origin: state.items, ids, moved: false, pressed, narrowOnClick, bounds, others: snapTargets(state, ids) };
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

  /** After a drag that began inside a component, the click the browser still sends must not reach the component. */
  const swallow = (event: MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
  };

  const onPointerDown = (event: PointerEvent) => {
    if (gesture) return;
    press = undefined;
    const state = get();
    const point = screenPoint(event);
    const path = event.composedPath();
    if (!isTextBox(path[0])) dropWords();

    if (event.button === 1 || (event.button === 0 && (state.spaceHeld || state.tool === "hand"))) {
      set({ overlay: { ...NO_OVERLAY, panning: true } });
      return begin(event, { kind: "pan", start: point, cameraX: state.camera.x, cameraY: state.camera.y });
    }
    if (event.button !== 0) return;
    const world = toWorld(state.camera, point);

    if (state.tool === "note" || state.tool === "text" || state.tool === "frame") {
      event.preventDefault();
      settle();
      return createAt(state.tool, world);
    }
    if (state.tool === "section") {
      settle();
      return begin(event, { kind: "draw", start: world });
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

    if (target.id) {
      const id = target.id;
      if (state.editing === id) return;
      const chosen = state.selection.includes(id);
      const live = target.part === "live";
      // A press inside a live component goes to the component, which may be about to take the keyboard.
      if (live) stopEditing();
      else settle();
      let selection = state.selection;
      if (event.shiftKey) selection = chosen ? selection.filter((other) => other !== id) : [...selection, id];
      else if (!chosen) selection = [id];
      select(selection);
      const narrowOnClick = chosen && !event.shiftKey && selection.length > 1;
      if (!selection.includes(id)) {
        if (!live) event.preventDefault();
        return;
      }
      if (live) {
        // The component gets the press. It becomes Matter's only if the pointer then travels: see `onWindowMove`.
        if (!dragsItself(path)) press = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, id, narrowOnClick };
        return;
      }
      return begin(event, moveOf(world, id, narrowOnClick));
    }

    settle();
    if (!event.shiftKey) select([]);
    begin(event, { kind: "marquee", start: point, base: event.shiftKey ? state.selection : [] });
  };

  /** A press inside a component turns into a drag of the component once the pointer has traveled. */
  const onWindowMove = (event: PointerEvent) => {
    if (!press || gesture || event.pointerId !== press.pointerId) return;
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < LIVE_DRAG_THRESHOLD) return;
    const began = press;
    press = undefined;
    if (!get().selection.includes(began.id)) return;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      return;
    }
    dropWords();
    window.addEventListener("click", swallow, true);
    gesture = moveOf(toWorld(get().camera, screenPoint({ clientX: began.x, clientY: began.y })), began.id, false);
    givenUp = false;
    onPointerMove(event);
  };

  /** The press inside a component ended where it began: it was a click, and the component has had it. */
  const onWindowUp = (event: PointerEvent) => {
    if (!press || event.pointerId !== press.pointerId) return;
    const ended = press;
    press = undefined;
    if (ended.narrowOnClick && event.type === "pointerup") select([ended.id]);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!gesture || givenUp) return;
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
        set({ overlay: { ...NO_OVERLAY, guides: lines.guides, gaps: lines.gaps } });
        change((items) => moveBy(items, origin, ids, dx, dy));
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
        const marquee = fromPoints(gesture.start, point);
        const area = fromPoints(toWorld(state.camera, gesture.start), world);
        const find = boxFinder(state.items);
        const inside = state.items.filter((item) => {
          if (!isBox(item)) {
            const line = arrowPath(item, find, measure);
            return line !== undefined && lineTouches(area, line.start, line.end);
          }
          const box = boundsOf(item, measure);
          // A section or frame is chosen only when all of it is inside, so a drag across one picks what it holds.
          return item.type === "section" || item.type === "frame" ? contains(area, box) : intersects(area, box);
        });
        set({ overlay: { ...NO_OVERLAY, marquee }, selection: [...new Set([...gesture.base, ...inside.map((item) => item.id)])] });
        break;
      }
      case "draw":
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
    // The click that follows a drag comes before any timer, so by then the catch has done its work.
    setTimeout(() => window.removeEventListener("click", swallow, true));
    set({ overlay: NO_OVERLAY });
    const state = get();
    const world = worldPoint(event);
    switch (done.kind) {
      case "pan":
        rememberCamera();
        break;
      case "move":
        if (done.moved) endGesture();
        else if (done.narrowOnClick && !dropped) select([done.pressed]);
        break;
      case "resize":
      case "end":
        endGesture();
        break;
      case "draw": {
        if (dropped) break;
        const box = fromPoints(done.start, world);
        if (box.w * state.camera.z > 24 && box.h * state.camera.z > 24) createAt("section", box, { w: Math.round(box.w), h: Math.round(box.h) });
        else createAt("section", done.start);
        break;
      }
      case "arrow": {
        const point = screenPoint(event);
        const drawn = Math.hypot(point.x - done.start.x, point.y - done.start.y) >= DRAG_THRESHOLD;
        if (!dropped && drawn) addArrow(done.from, done.to);
        break;
      }
      case "marquee":
        break;
    }
  };

  const onPointerUp = (event: PointerEvent) => {
    // A plain click, on an item or inside a live component, may have picked something the properties panel now covers.
    const clicked = gesture === undefined || (gesture.kind === "move" && !gesture.moved);
    finish(event, false);
    // Wait a frame, so the click itself still lands where it was aimed.
    if (clicked && event.button === 0) requestAnimationFrame(revealSelection);
  };
  const onPointerCancel = (event: PointerEvent) => finish(event, true);

  /** Escape gives a drag up: what was being moved, sized or drawn goes back to how it was. */
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !gesture || givenUp || gesture.kind === "pan") return;
    event.stopPropagation();
    event.preventDefault();
    givenUp = true;
    if ((gesture.kind === "move" && gesture.moved) || gesture.kind === "resize" || gesture.kind === "end") change(gesture.origin);
    if (gesture.kind === "marquee") select(gesture.base);
    set({ overlay: NO_OVERLAY });
  };

  const onDoubleClick = (event: MouseEvent) => {
    const state = get();
    if (state.tool !== "select") return;
    const target = hitAt(event.clientX, event.clientY);
    const item = state.items.find((candidate) => candidate.id === target.id);
    if (!item || state.editing === item.id) return;
    if (item.type === "note" || item.type === "text" || ((item.type === "section" || item.type === "frame") && target.part === "label")) startEditing(item.id);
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

  /** A picture or a link in a component must not be picked up by the browser when the component is dragged. */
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
    void addImages([...(event.dataTransfer?.files ?? [])], worldPoint(event));
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("dblclick", onDoubleClick);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  canvas.addEventListener("dragstart", onDragStart);
  canvas.addEventListener("dragover", onDragOver);
  canvas.addEventListener("drop", onDrop);
  // On the window, and first: a press inside a component is followed wherever the pointer goes, and Escape is heard before the shortcuts.
  window.addEventListener("pointermove", onWindowMove, true);
  window.addEventListener("pointerup", onWindowUp, true);
  window.addEventListener("pointercancel", onWindowUp, true);
  window.addEventListener("keydown", onKeyDown, true);
  return () => {
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerCancel);
    canvas.removeEventListener("dblclick", onDoubleClick);
    canvas.removeEventListener("wheel", onWheel);
    canvas.removeEventListener("dragstart", onDragStart);
    canvas.removeEventListener("dragover", onDragOver);
    canvas.removeEventListener("drop", onDrop);
    window.removeEventListener("pointermove", onWindowMove, true);
    window.removeEventListener("pointerup", onWindowUp, true);
    window.removeEventListener("pointercancel", onWindowUp, true);
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("click", swallow, true);
  };
}
