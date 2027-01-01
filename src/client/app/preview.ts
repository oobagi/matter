/**
 * Preview: one screen alone, fitted in the window, and used as the app
 * would be. It is a look at the screen and not a change to it: the run it
 * starts is the one in `play.ts`, where nothing a component says is kept.
 * Going back to editing puts the view and the selection as they were (the
 * store does that, whatever ends the run). On a board with no screens the
 * whole board is run where it is.
 */
import type { FrameItem, Item } from "../../shared/board.ts";
import { clampZoom, intersects, rectToScreen, toWorld, type Camera, type Rect, type Size } from "../../shared/geometry.ts";
import { isHeld, rootOf } from "../../shared/tree.ts";
import { linkFor, setTool } from "./actions.ts";
import { aboveOf, boundsOf, insideOf, unseenIn } from "./items.ts";
import { get, measure, set, zoomUnderWay, type State } from "./store.ts";

/** The room kept clear around a screen in Preview, and under it for the bars along the bottom. */
const CLEAR = 16;
const DOCK_ROOM = 76;
/** How long the view takes to get to the screen. */
const MOVE_MS = 200;

function screens(items: readonly Item[]): FrameItem[] {
  return items.filter((item): item is FrameItem => item.type === "frame");
}

/** How far a point is from a box: nothing, when it is in it. */
function distance(box: Rect, x: number, y: number): number {
  return Math.hypot(Math.max(box.x - x, 0, x - box.x - box.w), Math.max(box.y - y, 0, y - box.y - box.h));
}

/** The screens that are drawn. A hidden one is not, so there is nothing of it to show. */
function drawn(items: readonly Item[]): FrameItem[] {
  const unseen = unseenIn(items, measure);
  return screens(items).filter((screen) => !unseen.has(screen.id));
}

/** The one of these screens that is selected, or that holds what is. */
function selectedScreen(items: readonly Item[], selection: readonly string[], among: readonly FrameItem[]): FrameItem | undefined {
  for (const id of selection.toReversed()) {
    if (!items.some((other) => other.id === id)) continue;
    const root = rootOf(items, id);
    // Something loose on the board is in the nearest screen it is in.
    for (const up of [root, ...aboveOf(items, root, measure)]) {
      const screen = among.find((candidate) => candidate.id === up);
      if (screen) return screen;
    }
  }
  return undefined;
}

function nearest(among: readonly FrameItem[], x: number, y: number): FrameItem | undefined {
  return among.toSorted((a, b) => distance(a, x, y) - distance(b, x, y))[0];
}

/**
 * The screen Preview shows when none was asked for: the one that is
 * selected, or that holds what is, or else the one nearest the middle of
 * the view. Nothing, on a board with no screens.
 */
export function screenToPreview(state: Pick<State, "items" | "selection" | "camera" | "viewport"> = get()): string | undefined {
  const { items, selection, camera, viewport } = state;
  const all = drawn(items);
  return (selectedScreen(items, selection, all) ?? nearest(all, (viewport.w / 2 - camera.x) / camera.z, (viewport.h / 2 - camera.y) / camera.z))?.id;
}

/**
 * The screen a component that was tapped goes into: of those in view, the
 * one that is selected or holds what is, or else the one nearest the
 * middle. `area` is the part of the window the board is seen in. Nothing,
 * with no screen in view.
 */
export function screenInView(area: Rect, state: Pick<State, "items" | "selection" | "camera"> = get()): FrameItem | undefined {
  const { items, selection, camera } = state;
  const inView = drawn(items).filter((screen) => intersects(rectToScreen(camera, screen), area));
  const middle = toWorld(camera, { x: area.x + area.w / 2, y: area.y + area.h / 2 });
  return selectedScreen(items, selection, inView) ?? nearest(inView, middle.x, middle.y);
}

/** Where the view is for a screen to be whole in the window: in the middle of the room above the bars, and never larger than it is. */
export function previewCamera(screen: Rect, viewport: Size): Camera {
  const room = { w: Math.max(1, viewport.w - CLEAR * 2), h: Math.max(1, viewport.h - CLEAR - DOCK_ROOM) };
  const z = clampZoom(Math.min(1, room.w / Math.max(1, screen.w), room.h / Math.max(1, screen.h)));
  return { x: Math.round(CLEAR + (room.w - screen.w * z) / 2 - screen.x * z), y: Math.round(CLEAR + (room.h - screen.h * z) / 2 - screen.y * z), z };
}

let moving = 0;

/** Move the view to where it should be, over a moment, or at once for someone who asked for less motion. */
function moveTo(to: Camera): void {
  cancelAnimationFrame(moving);
  const from = get().camera;
  const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (still || (from.x === to.x && from.y === to.y && from.z === to.z)) return set({ camera: to });
  const start = performance.now();
  const step = (now: number) => {
    // Whatever ends Preview on the way ends the move with it.
    if (get().tool !== "interact") return;
    const t = Math.min(1, (now - start) / MOVE_MS);
    const eased = 1 - (1 - t) ** 3;
    if (to.z !== from.z) zoomUnderWay();
    set({ camera: t === 1 ? to : { x: from.x + (to.x - from.x) * eased, y: from.y + (to.y - from.y) * eased, z: from.z + (to.z - from.z) * eased } });
    if (t < 1) moving = requestAnimationFrame(step);
  };
  moving = requestAnimationFrame(step);
}

function fit(id: string): void {
  const screen = get().items.find((item) => item.id === id);
  if (screen?.type === "frame") moveTo(previewCamera(boundsOf(screen, measure), get().viewport));
}

/** Try the board. `screen` is the one whose Preview button was pressed. Without it, the one `screenToPreview` finds. */
export function startPreview(screen?: string): void {
  const state = get();
  if (state.tool === "interact") return;
  const shown = screen ?? screenToPreview(state) ?? null;
  const back = { camera: state.camera, selection: state.selection, part: state.part };
  // What is shown is known before the run starts, so no other screen is ever started for it.
  set({ preview: { screen: shown, back } });
  setTool("interact");
  if (shown !== null) fit(shown);
}

/** Back to editing, with the view and the selection as they were. */
export function endPreview(): void {
  if (get().tool === "interact") setTool("select");
}

/** In Preview a click on something linked shows the screen it is linked to, in place of the one that was shown. False when it is linked to none. */
export function followLink(id: string): boolean {
  const frame = linkFor(id);
  if (!frame) return false;
  const { preview } = get();
  if (preview) set({ preview: { ...preview, screen: frame.id } });
  fit(frame.id);
  return true;
}

/** What Preview draws: the one screen, and the loose components that are in it. Nothing, when the whole board is shown. */
export function previewed(state: Pick<State, "items" | "preview">): ReadonlySet<string> | undefined {
  const id = state.preview?.screen;
  const screen = id === null || id === undefined ? undefined : state.items.find((item) => item.id === id);
  if (screen?.type !== "frame") return undefined;
  const shown = new Set([screen.id]);
  const inside = insideOf(state.items, [screen.id], measure);
  for (const item of state.items) if (item.type === "component" && !isHeld(item) && inside.has(item.id)) shown.add(item.id);
  return shown;
}

/** The name of the screen Preview is showing, for the bar that leads back. */
export function previewName(state: Pick<State, "items" | "preview">): string | undefined {
  const id = state.preview?.screen;
  const screen = id === null || id === undefined ? undefined : state.items.find((item) => item.id === id);
  return screen?.type === "frame" ? screen.title : undefined;
}
