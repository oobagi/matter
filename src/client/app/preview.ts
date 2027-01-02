/**
 * Preview: one screen alone, with the whole window to itself, and used as
 * the app would be. Nothing of the board is left around it: no bars, no
 * panels, and a view that stays where it is. It is a look at the screen and
 * not a change to it: the run it starts is the one in `play.ts`, where
 * nothing a component says is kept. Going back to editing puts the view and
 * the selection as they were (the store does that, whatever ends the run).
 * On a board with no screens the whole board is run where it is.
 */
import { isPage, linkedFrame, type FrameItem, type Item } from "../../shared/board.ts";
import { clampZoom, type Camera, type Rect, type Size } from "../../shared/geometry.ts";
import { isHeld, rootOf } from "../../shared/tree.ts";
import { linkFor, setTool } from "./actions.ts";
import { aboveOf, boundsOf, insideOf, unseenIn } from "./items.ts";
import { get, measure, set, zoomUnderWay, type State } from "./store.ts";

/** How long the view takes to get to the screen. */
const MOVE_MS = 200;

function screens(items: readonly Item[]): FrameItem[] {
  return items.filter((item): item is FrameItem => item.type === "frame");
}

/** The screens that are drawn. A hidden one is not, so there is nothing of it to show. */
function drawn(items: readonly Item[]): FrameItem[] {
  const unseen = unseenIn(items, measure);
  return screens(items).filter((screen) => !unseen.has(screen.id));
}

/** The one of these screens a thing is, or is in. Something loose on the board is in the nearest screen it is in. */
function screenOf(items: readonly Item[], id: string, among: readonly FrameItem[]): FrameItem | undefined {
  const root = rootOf(items, id);
  for (const up of [root, ...aboveOf(items, root, measure)]) {
    const screen = among.find((candidate) => candidate.id === up);
    if (screen) return screen;
  }
  return undefined;
}

/** The one of these screens that is selected, or that holds what is. */
function selectedScreen(items: readonly Item[], selection: readonly string[], among: readonly FrameItem[]): FrameItem | undefined {
  for (const id of selection.toReversed()) {
    const screen = items.some((other) => other.id === id) ? screenOf(items, id, among) : undefined;
    if (screen) return screen;
  }
  return undefined;
}

/** The first of these screens, as a page is read: of the ones in the top row, the one furthest left. */
function first(among: readonly FrameItem[]): FrameItem | undefined {
  const top = among.toSorted((a, b) => a.y - b.y)[0];
  if (!top) return undefined;
  return among.filter((screen) => screen.y < top.y + top.h).toSorted((a, b) => a.x - b.x)[0];
}

/**
 * Where the flow begins: a screen that leads to another, and that none
 * leads to. When the links go round, the first of the screens that lead
 * somewhere, and on a board with no links the first screen.
 */
function flowStart(items: readonly Item[], among: readonly FrameItem[]): FrameItem | undefined {
  const shown = new Set(among.map((screen) => screen.id));
  const leads = new Set<string>();
  const led = new Set<string>();
  for (const item of items) {
    const to = linkedFrame(items, item);
    if (!to || !shown.has(to.id)) continue;
    const from = screenOf(items, item.id, among);
    if (!from || from.id === to.id) continue;
    leads.add(from.id);
    led.add(to.id);
  }
  const linked = among.filter((screen) => leads.has(screen.id));
  const starts = linked.filter((screen) => !led.has(screen.id));
  return first(starts.length > 0 ? starts : linked.length > 0 ? linked : among);
}

/**
 * The screen Preview shows when none was asked for: the one that is
 * selected, or that holds what is, or else the one the flow begins at.
 * Nothing, on a board with no screens.
 */
export function screenToPreview(state: Pick<State, "items" | "selection"> = get()): string | undefined {
  const { items, selection } = state;
  const all = drawn(items);
  return (selectedScreen(items, selection, all) ?? flowStart(items, all))?.id;
}

/** Where the view is for a screen that is a drawing to have the window: all of it, in the middle, as large as the window lets it be, and never larger than it is. */
export function previewCamera(screen: Rect, viewport: Size): Camera {
  const z = clampZoom(Math.min(1, viewport.w / Math.max(1, screen.w), viewport.h / Math.max(1, screen.h)));
  return { x: Math.round((viewport.w - screen.w * z) / 2 - screen.x * z), y: Math.round((viewport.h - screen.h * z) / 2 - screen.y * z), z };
}

/**
 * How a page has the window. A page is the app, in a window of its own, so
 * it is the shape of the window it is shown in and not the shape it was
 * drawn, and `w` and `h` are how large it is drawn for that. Nothing of
 * them is kept. It is always as tall as the window. In a window narrower
 * than it, it keeps its width and is made smaller until it fits. In a wider
 * one, a page drawn for a window, which is wider than it is tall, is as
 * wide as the window, as the app is in a browser that size. One drawn for a
 * phone or a tablet held upright stays as wide as the device, in the
 * middle. Nothing is ever made larger than it is.
 */
export function pageFit(screen: Rect, viewport: Size): { camera: Camera; w: number; h: number } {
  // Written as a difference, so a page at 0 gives 0 and not -0.
  if (screen.w >= screen.h && viewport.w > screen.w) return { camera: { x: 0 - screen.x, y: 0 - screen.y, z: 1 }, w: viewport.w, h: viewport.h };
  const z = clampZoom(Math.min(1, viewport.w / Math.max(1, screen.w)));
  // An edge that is at the window's is there exactly, so no line of the board shows beside it. Only a page with room beside it is put on a whole pixel.
  const x = (viewport.w - screen.w * z) / 2 - screen.x * z;
  return { camera: { x: z < 1 ? x : Math.round(x), y: 0 - screen.y * z, z }, w: screen.w, h: Math.ceil(viewport.h / z) };
}

/** Where the view is for this screen to have the window. */
function cameraFor(screen: FrameItem, viewport: Size): Camera {
  const box = boundsOf(screen, measure);
  return isPage(screen) ? pageFit(box, viewport).camera : previewCamera(box, viewport);
}

/** How large the screen that has the window is drawn, when that is not how large it is on the board. */
export function previewSize(state: Pick<State, "tool" | "preview" | "items" | "viewport">, id: string): Size | undefined {
  if (state.tool !== "interact" || state.preview?.screen !== id) return undefined;
  const screen = state.items.find((item) => item.id === id);
  if (!isPage(screen)) return undefined;
  const { w, h } = pageFit(boundsOf(screen, measure), state.viewport);
  return { w, h };
}

/** True while one screen has the whole window. The board is not moved or zoomed then, and nothing of Matter's is over it but the way back. */
export function immersed(state: Pick<State, "tool" | "preview" | "items">): boolean {
  if (state.tool !== "interact") return false;
  const id = state.preview?.screen;
  return id != null && state.items.some((item) => item.id === id && item.type === "frame");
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
  if (screen?.type === "frame") moveTo(cameraFor(screen, get().viewport));
}

/** The window changed size: the screen that has it is fitted in it again, at once. A page is the shape of the window by then (`previewSize`). */
export function refit(): void {
  const state = get();
  if (!immersed(state)) return;
  const screen = state.items.find((item) => item.id === state.preview?.screen);
  if (screen?.type !== "frame") return;
  cancelAnimationFrame(moving);
  const camera = cameraFor(screen, state.viewport);
  if (camera.z !== state.camera.z) zoomUnderWay();
  set({ camera });
}

/** What the pointer does that shows the way back. */
export const STIRS = ["pointermove", "pointerdown"] as const;

const heard = new Set<() => void>();

/** The pointer moved or pressed, in the window or in a screen's own page, which the window never hears of. */
export function stir(): void {
  for (const hear of heard) hear();
}

/** Be told of every `stir`. What it hands back stops that. */
export function onStir(hear: () => void): () => void {
  heard.add(hear);
  return () => {
    heard.delete(hear);
  };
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
