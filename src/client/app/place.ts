/**
 * Placing: a component dragged from its tile, or from a picture in its
 * details, rides the pointer, drawn at the size it will have on the board,
 * until it is put down. `canvas/Placing.tsx` draws it, and
 * `canvas/gestures.ts` hears the press and the keys that end it. For as long
 * as one rides the pointer, the details are out of its way (`panels/Details.tsx`).
 */
import { startSize, type DefinitionInfo } from "../../shared/definitions.ts";
import { toWorld, type Camera, type Point, type Size } from "../../shared/geometry.ts";
import { addComponent, addComponentInto } from "./actions.ts";
import { closeDetails } from "./details.ts";
import { addFileScreen, screenSize } from "./layout.ts";
import { dropUnder } from "./nesting.ts";
import { boardSize } from "./sizing.ts";
import { get, NO_OVERLAY, set } from "./store.ts";

/** How a component goes down: in one of its states, or live with these control values. */
export interface Look {
  state: string | undefined;
  values?: Record<string, unknown> | undefined;
}

/** How far a press on a component's picture travels before it becomes a drag: on its tile, and in its details. */
export const DRAG_THRESHOLD = 4;

/** How big the one riding the pointer has drawn, at the board's own scale. Unknown until it has. */
let drawn: Size | undefined;

export function reportPlacingSize(size: Size): void {
  drawn = size;
}

/**
 * Where a box of `size` goes for its middle to be under a point of the
 * window. `origin` is the canvas's top left corner in the window.
 */
export function placedAt(pointer: Point, origin: Point, camera: Camera, size: Size): Point {
  const middle = toWorld(camera, { x: pointer.x - origin.x, y: pointer.y - origin.y });
  return { x: Math.round(middle.x - size.w / 2), y: Math.round(middle.y - size.h / 2) };
}

/**
 * Pick a component up. It follows the pointer from `at`, a point of the
 * window. With `held` the button is down already, as in a drag from a tile
 * or from a picture in the details, and letting go puts it down. Otherwise a
 * press does, or Enter. Details that are open stay open, out of the way,
 * until it is known whether it went down.
 */
export function startPlacing(definition: DefinitionInfo, look: Look, at: Point, held = false): void {
  drawn = undefined;
  const values = look.state === undefined && look.values && Object.keys(look.values).length > 0 ? look.values : undefined;
  set({ placing: { definition: definition.id, state: look.state, ...(values ? { values } : {}), x: at.x, y: at.y, held }, tool: "select", editing: null });
}

/** The pointer moved, to a point of the window. */
export function movePlacing(at: Point): void {
  const { placing } = get();
  if (placing && (placing.x !== at.x || placing.y !== at.y)) set({ placing: { ...placing, x: at.x, y: at.y } });
}

/** Give it up: nothing goes on the board, and details that were open are back as they were. */
export function cancelPlacing(): void {
  if (get().placing) set({ placing: null, overlay: NO_OVERLAY });
}

/**
 * Put it down with its middle at a point of the window, on `canvas`. Over a
 * page, or over a component that takes others, it goes into that, among
 * what is there; `free` leaves it on the board itself all the same. It is
 * selected, as anything new is, and details that were open close, so it is
 * seen where it landed. With no canvas under the point it is given up. Says
 * whether it went down.
 */
export function dropPlacing(canvas: Element | null | undefined, at: Point, free = false): boolean {
  const { placing, camera, runtime } = get();
  if (!placing) return false;
  const size = drawn;
  const definition = runtime.definitions.find((candidate) => candidate.id === placing.definition);
  if (!canvas || !definition) {
    cancelPlacing();
    return false;
  }
  // The details close before it is let go of, so they are never seen on their way back.
  closeDetails();
  set({ placing: null, overlay: NO_OVERLAY });
  const rect = canvas.getBoundingClientRect();
  // A screen that is a file is a screen on the board too: it goes down whole, in a frame of its own, and into nothing.
  if (definition.screen) {
    addFileScreen(definition, placedAt(at, { x: rect.left, y: rect.top }, camera, screenSize(definition)));
    return true;
  }
  const drop = free ? undefined : dropUnder(toWorld(camera, { x: at.x - rect.left, y: at.y - rect.top }), new Set());
  if (drop) {
    addComponentInto(definition, drop.place, { state: placing.state, values: placing.values });
    return true;
  }
  // Put down before it has drawn, it goes by what its definition says of its size.
  const start = boardSize(definition, placing.state);
  const offered = startSize(definition, placing.state);
  const box = size ?? { w: start?.w ?? offered.width ?? 240, h: start?.h ?? offered.height ?? 80 };
  addComponent(definition, placedAt(at, { x: rect.left, y: rect.top }, camera, box), { state: placing.state, values: placing.values });
  return true;
}
