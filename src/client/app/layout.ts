/**
 * Screens on the board: the frame the Screen tool puts down, and the frame a
 * screen that is a file of the project is shown in.
 */
import { DEFAULTS, newId, type ComponentItem, type FrameItem } from "../../shared/board.ts";
import { definitionsById, type DefinitionInfo } from "../../shared/definitions.ts";
import { intersects, toWorld, type Point } from "../../shared/geometry.ts";
import { change, freeArea, zoomToFit } from "./board.ts";
import { closeDetails } from "./details.ts";
import { takenIn } from "./items.ts";
import { setLeftTab } from "./sidebar.ts";
import { get, measure, set } from "./store.ts";

export function definitionOf(id: string): DefinitionInfo | undefined {
  return definitionsById(get().runtime.definitions).get(id);
}

function taken(): Set<string> {
  return new Set(get().items.map((item) => item.id));
}

/** How far a new screen goes from the one before it. */
const SCREEN_GAP = 80;

/**
 * Make a screen, at once: there is nothing to draw and no mode to be in.
 * It is as large as a desktop and named after it. It goes to the right of
 * the last screen with their tops level, clear of every other screen, and
 * the first one goes in the middle of the view. It is a plain frame: what
 * is put on it sits where it is put. It is selected and shown whole. One
 * undo step.
 */
export function newScreen(): void {
  closeDetails();
  const { items, camera } = get();
  const { w, h } = DEFAULTS.frame;
  const others = items.filter((item): item is FrameItem => item.type === "frame");
  const last = others.at(-1);
  const area = freeArea();
  const middle = toWorld(camera, { x: area.x + area.w / 2, y: area.y + area.h / 2 });
  let at = last ? { x: last.x + last.w + SCREEN_GAP, y: last.y } : { x: Math.round(middle.x - w / 2), y: Math.round(middle.y - h / 2) };
  for (let blocker = others.find((other) => intersects({ ...at, w, h }, other)); blocker; blocker = others.find((other) => intersects({ ...at, w, h }, other))) at = { x: blocker.x + blocker.w + SCREEN_GAP, y: at.y };
  const ids = taken();
  const frame: FrameItem = { id: newId("frame", ids), type: "frame", x: at.x, y: at.y, w, h, title: "Desktop" };
  // A screen that is drawn takes in what it wholly covers.
  change((list) => takenIn([...list, frame], [frame.id], measure));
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
