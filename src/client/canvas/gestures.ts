/**
 * What the pointer does on the canvas: pan, zoom, select, move, resize and
 * draw. These are plain DOM listeners, not React ones, because a press inside
 * a project component starts in the page's own DOM, which Matter's React does
 * not own, and reaches the canvas only as a native event.
 */
import { isBox, type Item } from "../../shared/board.ts";
import { contains, fromPoints, intersects, toWorld, zoomAt, type Handle, type Point } from "../../shared/geometry.ts";
import { addArrow, addImages, createAt, select, startEditing, stopEditing } from "../app/actions.ts";
import { beginGesture, change, endGesture, rememberCamera, revealSelection } from "../app/board.ts";
import { boundsOf, itemAt, moveBy, resizeItems, withCarried, type Measure } from "../app/items.ts";
import { get, measure, set } from "../app/store.ts";

/** How far the pointer travels before a press counts as a drag. */
const DRAG_THRESHOLD = 3;

type Gesture =
  | { kind: "pan"; start: Point; cameraX: number; cameraY: number }
  | { kind: "move"; start: Point; origin: Item[]; ids: Set<string>; moved: boolean; pressed: string; narrowOnClick: boolean }
  | { kind: "resize"; start: Point; origin: Item[]; ids: string[]; handle: Handle; sizes: Measure }
  | { kind: "marquee"; start: Point; base: string[] }
  | { kind: "draw"; start: Point }
  | { kind: "arrow"; from: string };

interface Hit {
  id?: string;
  part?: string;
  handle?: Handle;
}

const NO_OVERLAY = { marquee: null, draft: null, arrow: null, panning: false };

export function attachGestures(canvas: HTMLElement): () => void {
  const root = canvas.getRootNode() as ShadowRoot;
  let gesture: Gesture | undefined;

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
      const data = (node as HTMLElement).dataset;
      if (data.handle) return { handle: data.handle as Handle };
      part ??= data.part;
      if (data.item) return { id: data.item, part: part ?? "body" };
    }
    return {};
  };
  const hit = (event: Event): Hit => hitIn(event.composedPath());
  /**
   * What is under a point. A press on an item captures the pointer, and the click and double click
   * that follow are then sent to the canvas itself, so their own path no longer names the item.
   */
  const hitAt = (x: number, y: number): Hit => {
    const path: Element[] = [];
    for (let node = root.elementFromPoint(x, y); node; node = node.parentElement) path.push(node);
    return hitIn(path);
  };

  /** Leave whatever was being typed, in Matter or in a component. */
  const settle = () => {
    stopEditing();
    for (const active of [root.activeElement, document.activeElement]) {
      if (active instanceof HTMLElement && active !== document.body) active.blur();
    }
  };

  const begin = (event: PointerEvent, next: Gesture) => {
    gesture = next;
    canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const onPointerDown = (event: PointerEvent) => {
    if (gesture) return;
    const state = get();
    const point = screenPoint(event);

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
      const from = itemAt(state.items, measure, world);
      event.preventDefault();
      if (!from) return;
      set({ overlay: { ...NO_OVERLAY, arrow: { from: from.id, to: world } } });
      return begin(event, { kind: "arrow", from: from.id });
    }

    const target = hit(event);
    if (target.handle) {
      beginGesture();
      // Sizes are read once, as the drag starts. Read live, a note that grows as it is dragged would feed its own growth.
      const seen = new Map(state.selection.map((id) => [id, measure(id)]));
      return begin(event, { kind: "resize", start: world, origin: state.items, ids: state.selection, handle: target.handle, sizes: (id) => seen.get(id) });
    }

    if (target.id) {
      const id = target.id;
      if (state.editing === id) return;
      const chosen = state.selection.includes(id);
      const item = state.items.find((candidate) => candidate.id === id);

      // A press inside a live component goes to the component. Matter only notes which one it was.
      if (target.part === "live") {
        stopEditing();
        if (event.shiftKey) select(chosen ? state.selection.filter((other) => other !== id) : [...state.selection, id]);
        else if (!chosen) select([id]);
        return;
      }

      settle();
      let selection = state.selection;
      if (event.shiftKey) selection = chosen ? selection.filter((other) => other !== id) : [...selection, id];
      else if (!chosen) selection = [id];
      select(selection);
      if (!selection.includes(id) || !item || !isBox(item)) return event.preventDefault();
      return begin(event, { kind: "move", start: world, origin: state.items, ids: withCarried(state.items, selection, measure), moved: false, pressed: id, narrowOnClick: chosen && !event.shiftKey && selection.length > 1 });
    }

    settle();
    if (!event.shiftKey) select([]);
    begin(event, { kind: "marquee", start: point, base: event.shiftKey ? state.selection : [] });
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!gesture) return;
    const state = get();
    const point = screenPoint(event);
    const world = toWorld(state.camera, point);
    switch (gesture.kind) {
      case "pan":
        set({ camera: { ...state.camera, x: gesture.cameraX + point.x - gesture.start.x, y: gesture.cameraY + point.y - gesture.start.y } });
        break;
      case "move": {
        const dx = world.x - gesture.start.x;
        const dy = world.y - gesture.start.y;
        if (!gesture.moved) {
          if (Math.hypot(dx, dy) * state.camera.z < DRAG_THRESHOLD) break;
          gesture.moved = true;
          beginGesture();
        }
        const { origin, ids } = gesture;
        change((items) => moveBy(items, origin, ids, dx, dy));
        break;
      }
      case "resize": {
        const { origin, ids, handle, start, sizes } = gesture;
        change((items) => resizeItems(items, origin, ids, handle, world.x - start.x, world.y - start.y, sizes));
        break;
      }
      case "marquee": {
        const marquee = fromPoints(gesture.start, point);
        const area = fromPoints(toWorld(state.camera, gesture.start), world);
        const inside = state.items.filter((item) => {
          if (!isBox(item)) return false;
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
      case "arrow":
        set({ overlay: { ...NO_OVERLAY, arrow: { from: gesture.from, to: world } } });
        break;
    }
  };

  const finish = (event: PointerEvent, cancelled: boolean) => {
    const done = gesture;
    if (!done) return;
    gesture = undefined;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    set({ overlay: NO_OVERLAY });
    const state = get();
    const world = worldPoint(event);
    switch (done.kind) {
      case "pan":
        rememberCamera();
        break;
      case "move":
        if (done.moved) endGesture();
        else if (done.narrowOnClick && !cancelled) select([done.pressed]);
        break;
      case "resize":
        endGesture();
        break;
      case "draw": {
        if (cancelled) break;
        const box = fromPoints(done.start, world);
        if (box.w * state.camera.z > 24 && box.h * state.camera.z > 24) createAt("section", box, { w: Math.round(box.w), h: Math.round(box.h) });
        else createAt("section", done.start);
        break;
      }
      case "arrow": {
        const to = cancelled ? undefined : itemAt(state.items, measure, world);
        if (to) addArrow(done.from, to.id);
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
    // A pinch on a trackpad arrives as a wheel with the control key down.
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      const delta = Math.max(-60, Math.min(60, event.deltaY));
      set({ camera: zoomAt(camera, screenPoint(event), camera.z * Math.exp(-delta * 0.01)) });
    } else {
      if (scrollsInside(event)) return;
      event.preventDefault();
      const dx = event.shiftKey && event.deltaX === 0 ? event.deltaY : event.deltaX;
      const dy = event.shiftKey && event.deltaX === 0 ? 0 : event.deltaY;
      set({ camera: { ...camera, x: camera.x - dx, y: camera.y - dy } });
    }
    rememberCamera();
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
  canvas.addEventListener("dragover", onDragOver);
  canvas.addEventListener("drop", onDrop);
  return () => {
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerCancel);
    canvas.removeEventListener("dblclick", onDoubleClick);
    canvas.removeEventListener("wheel", onWheel);
    canvas.removeEventListener("dragover", onDragOver);
    canvas.removeEventListener("drop", onDrop);
  };
}
