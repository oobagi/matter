/**
 * The menus a right-click opens: what each lists for what it was opened on,
 * and what its items do. What cannot be done is not listed, so the rules
 * for that are here, as plain functions. `panels/Menus.tsx` draws them.
 */
import type { Item } from "../../shared/board.ts";
import { startSize, type DefinitionInfo } from "../../shared/definitions.ts";
import { rectToScreen, toWorld, type Point, type Size } from "../../shared/geometry.ts";
import { groupable } from "../../shared/groups.ts";
import type { Layout } from "../../shared/layout.ts";
import { bodyOf, layoutBodyOf } from "../../shared/pick.ts";
import { shortcutLabel } from "../../shared/platform.ts";
import { FIRST_SLOT, isHeld } from "../../shared/tree.ts";
import { addComponent, addComponentInto, copyText, deleteSelection, freeSpot, pasteText, setTool, startEditing } from "./actions.ts";
import { freeArea, rememberCamera } from "./board.ts";
import { closeDetails } from "./details.ts";
import { boundsOf, boundsOfAll } from "./items.ts";
import { isContainer } from "./layout.ts";
import { takesComponents } from "./nesting.ts";
import { selectedPart, selectedPartBox } from "./parts.ts";
import type { Look } from "./place.ts";
import { screenInView } from "./preview.ts";
import { gapFor, panToShow } from "./selection-place.ts";
import { boardSize } from "./sizing.ts";
import { setLeftTab, setPanel } from "./sidebar.ts";
import { get, measure, set, toast, type MenuFor } from "./store.ts";

let opened = 0;

/** True for a place words are typed, in Matter or in one of the project's components. A right-click there is for the words, and the browser's own menu has what they need. */
export function typesWords(target: EventTarget | undefined): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement);
}

/**
 * Matter's panels and bars have no menu of their own, and the browser's is
 * held back there, so a right-click never opens one menu here and another
 * there. It is left alone where a menu of Matter's opened, where words are
 * typed, on the Tokens tab, all through Preview, and with Shift held.
 */
export function holdBackMenu(event: MouseEvent): void {
  if (event.defaultPrevented || event.shiftKey || get().tool === "interact") return;
  const path = event.composedPath();
  if (typesWords(path[0])) return;
  const classes = path.flatMap((node) => (node instanceof Element ? [...node.classList] : []));
  if (classes.includes("m-tokens") || !(classes.includes("m-chrome") || classes.includes("m-layer"))) return;
  event.preventDefault();
}

/** Open the menu for something at a point of the window. Another one that was open gives way to it. */
export function openMenu(at: { x: number; y: number }, on: MenuFor): void {
  opened += 1;
  set({ menu: { id: opened, x: Math.round(at.x), y: Math.round(at.y), on } });
}

export function closeMenu(): void {
  if (get().menu !== null) set({ menu: null });
}

/** What the menu for the selection lists besides Cut, Copy, Duplicate and Delete, which it always has. */
export interface Listed {
  /** The one screen that is selected, to preview. */
  preview: string | undefined;
  /** Bring to front and Send to back. */
  order: boolean;
  /** Two or more loose things at one level, which can be kept together. */
  group: boolean;
  /** A group is selected. */
  ungroup: boolean;
  wrap: boolean;
  unwrap: boolean;
  /** The one older frame that has no layout yet. */
  addLayout: string | undefined;
  /** The one screen whose code can be copied or downloaded. */
  code: string | undefined;
  /** The one thing that can be given a name here. */
  rename: string | undefined;
  /** True for one component, which has details to open. */
  details: boolean;
}

/**
 * What can be done with the selection, and so what its menu lists. On the
 * board a name is typed on a screen or a section, which draw theirs, and a
 * group is named on its row. On a row in Layers anything can be named, since
 * every row has one. `holds` says what components can be put in.
 */
export function listedFor(items: readonly Item[], selection: readonly string[], layout: Layout | undefined, inLayers = false, holds: (item: Item) => boolean = takesComponents): Listed {
  const picked = items.filter((item) => selection.includes(item.id));
  const only = picked.length === 1 ? picked[0] : undefined;
  const first = picked[0];
  const components = picked.length > 0 && picked.every((item) => item.type === "component");
  const together = components && picked.every((item) => item.type === "component" && first?.type === "component" && item.parent === first.parent && (item.slot ?? FIRST_SLOT) === (first.slot ?? FIRST_SLOT));
  const addLayout = layout !== undefined && only?.type === "frame" && layoutBodyOf(items, only.id, holds, layout.component) === undefined ? only.id : undefined;
  return {
    preview: only?.type === "frame" ? only.id : undefined,
    // What a row or a column holds has no front or back: it has a place among its neighbors.
    order: picked.length > 0 && picked.every((item) => !isHeld(item)),
    group: groupable(items, selection) !== undefined,
    ungroup: picked.some((item) => item.type === "group"),
    wrap: layout !== undefined && together,
    unwrap: layout !== undefined && picked.some((item) => isContainer(item, layout) && items.some((other) => other.type === "component" && other.parent === item.id)),
    addLayout,
    code: only?.type === "frame" && only.page === true ? only.id : undefined,
    rename: only && (inLayers || only.type === "frame" || only.type === "section" || only.type === "group") ? only.id : undefined,
    details: only?.type === "component",
  };
}

/** True where the browser lets a page read the clipboard when asked to, which is what Paste in a menu needs. */
export function canPaste(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.clipboard?.readText === "function";
}

/** Copy the selection from a menu, or cut it. Where the browser will not let a menu write the clipboard, the key still does. */
export async function copySelection(cut = false): Promise<void> {
  const text = copyText();
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    return toast(`Press ${shortcutLabel(cut ? "mod+x" : "mod+c")} to ${cut ? "cut" : "copy"}`);
  }
  if (cut) deleteSelection();
}

/** Paste from a menu. With `at`, a point of the board, things go where a drop there would put them. Without it, in the middle of the view. */
export async function pasteFromMenu(at?: Point): Promise<void> {
  let text: string;
  try {
    text = await navigator.clipboard.readText();
  } catch {
    // The browser said no, or the person did when it asked. The key needs no asking.
    return toast(`Press ${shortcutLabel("mod+v")} to paste`);
  }
  pasteText(text, at, at !== undefined);
}

/** Type a new name for the one thing selected: on the board where it draws its name, or on its row in Layers. A group draws no name, so its row is brought into sight to type it on. */
export function renameSelected(id: string, inLayers: boolean): void {
  const group = get().items.some((item) => item.id === id && item.type === "group");
  if (group && !inLayers) {
    setPanel(true);
    setLeftTab("layers");
  }
  if (inLayers || group) set({ naming: id });
  else startEditing(id);
}

/** The size a component will have on the board. One that has not drawn yet goes by what its definition says of it. */
function sizeOnBoard(definition: DefinitionInfo, look: Look): Size {
  const start = boardSize(definition, look.state);
  const offered = startSize(definition, look.state);
  return { w: start?.w ?? offered.width ?? 240, h: start?.h ?? offered.height ?? 80 };
}

/** Put a component on the board in the middle of the view, selected. Details that were open close, so it is seen where it landed. */
export function addToBoard(id: string, look: Look): void {
  const definition = get().runtime.definitions.find((candidate) => candidate.id === id);
  if (!definition) return;
  closeDetails();
  addComponent(definition, freeSpot(sizeOnBoard(definition, look)), look, false);
}

/** How many frames are waited for something new to be drawn, before its size is known. */
const DRAWN_WITHIN = 20;

/** Bring something just put down into sight, with its bar, once it has been drawn and its size is known. */
function showNew(id: string, tries = DRAWN_WITHIN): void {
  requestAnimationFrame(() => {
    const { items, camera, selection } = get();
    const item = items.find((candidate) => candidate.id === id);
    // Something else was picked meanwhile, so the view is left alone.
    if (!item || item.type === "arrow" || item.type === "group" || !selection.includes(id)) return;
    const box = boundsOf(item, measure);
    if (measure(id) === undefined || box.w === 0) return void (tries > 0 && showNew(id, tries - 1));
    const by = panToShow({ thing: rectToScreen(camera, box), bar: { w: 100, h: 48 }, gap: gapFor(item), area: freeArea(), height: 0 });
    if (by.x === 0 && by.y === 0) return;
    set({ camera: { ...camera, x: camera.x + by.x, y: camera.y + by.y } });
    rememberCamera();
  });
}

/**
 * A tap on a component's tile, on a phone, where the panel is over the board
 * and there is nowhere to drag a tile to. It goes into the screen in view,
 * last in its layout, or with none in view on the board, in the middle of
 * the view. It is selected, and the view moves if it is out of sight.
 */
export function addByTap(id: string, look: Look): void {
  const { items, camera, runtime } = get();
  const definition = runtime.definitions.find((candidate) => candidate.id === id);
  if (!definition) return;
  const area = freeArea();
  const screen = screenInView(area);
  if (!screen) addToBoard(id, look);
  else {
    closeDetails();
    if (takesComponents(screen)) addComponentInto(definition, { parent: bodyOf(items, screen.id, takesComponents) ?? screen.id }, look);
    else {
      // An older screen with no layout: in the middle of what is in sight of it.
      const box = rectToScreen(camera, screen);
      const left = Math.max(box.x, area.x);
      const top = Math.max(box.y, area.y);
      const middle = toWorld(camera, { x: (left + Math.min(box.x + box.w, area.x + area.w)) / 2, y: (top + Math.min(box.y + box.h, area.y + area.h)) / 2 });
      const size = sizeOnBoard(definition, look);
      addComponent(definition, { x: middle.x - size.w / 2, y: middle.y - size.h / 2 }, look);
    }
  }
  const added = get().selection[0];
  if (added !== undefined) showNew(added);
}

/**
 * The Menu key, and Shift F10: the menu for what is selected, opened at the
 * middle of it, or the board's own menu in the middle of the view when
 * nothing is. `canvas` is the board's element.
 */
export function openMenuByKey(canvas: Element): void {
  const state = get();
  if (state.tool === "interact" || state.bare || state.details !== null || state.placing !== null || state.dragging) return;
  const rect = canvas.getBoundingClientRect();
  const inWindow = (point: Point) => ({ x: rect.left + point.x, y: rect.top + point.y });
  const middle = (box: { x: number; y: number; w: number; h: number }): Point => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });
  if (state.tool !== "select") setTool("select");
  const part = selectedPart(state) ? selectedPartBox() : undefined;
  if (selectedPart(state)) {
    const at = part ? middle(rectToScreen(state.camera, part)) : middle(freeArea());
    return openMenu(inWindow(at), { kind: "part" });
  }
  const bounds = boundsOfAll(state.items.filter((item) => state.selection.includes(item.id)), measure, state.items);
  if (bounds) {
    const at = middle(rectToScreen(state.camera, bounds));
    return openMenu(inWindow(at), { kind: "things", at: toWorld(state.camera, at) });
  }
  const at = middle(freeArea());
  openMenu(inWindow(at), { kind: "canvas", at: toWorld(state.camera, at) });
}
