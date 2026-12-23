/** Everything a person can do to the board, as plain functions the canvas, the panels and the keyboard all share. */
import { DEFAULTS, isBox, newId, sameEnd, type ArrowEnd, type BoxItem, type ImageItem, type Item, type ItemType } from "../../shared/board.ts";
import { firstState, type DefinitionInfo } from "../../shared/definitions.ts";
import { clampZoom, contains, fitScale, rectToScreen, toWorld, zoomAt, type Point, type Size } from "../../shared/geometry.ts";
import { placeNew } from "../../shared/placement.ts";
import { api } from "./api.ts";
import { change, freeArea, rememberCamera, sealHistory, zoomToFit } from "./board.ts";
import { closeDetails } from "./details.ts";
import { alignItems, arrowPath, boundsOf, boundsOfAll, boxFinder, cloneItems, copyable, distributeItems, moveBy, removeItems, reorder, type AlignTo } from "./items.ts";
import { dropLayers, renameLayer, type LayerDrop } from "./layers.ts";
import { boardSize } from "./sizing.ts";
import { get, measure, set, toast, type Tool } from "./store.ts";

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
  set(tool === "interact" ? { tool, editing: null, placing: null, selection: [] } : { tool, editing: null, placing: null });
}

/** The component that is open for use while the board is being arranged, if one is. */
export function componentInUse(): string | undefined {
  const { editing, items } = get();
  return editing !== null && items.some((item) => item.id === editing && item.type === "component") ? editing : undefined;
}

export function select(selection: string[]): void {
  set({ selection });
}

export function selectAll(): void {
  set({ selection: get().items.map((item) => item.id), editing: null });
}

export function startEditing(id: string): void {
  sealHistory();
  set({ editing: id, selection: [id] });
}

export function stopEditing(): void {
  const { editing, items } = get();
  if (!editing) return;
  sealHistory();
  set({ editing: null });
  // Text with no words in it is nothing at all.
  const item = items.find((candidate) => candidate.id === editing);
  if (item?.type === "text" && item.text.trim() === "") change((list) => removeItems(list, new Set([editing])), { record: false });
}

/** The middle of the part of the canvas that is free, as a world point. */
export function viewCenter(): Point {
  const area = freeArea();
  return toWorld(get().camera, { x: area.x + area.w / 2, y: area.y + area.h / 2 });
}

export function addItems(items: Item[], options: { edit?: boolean } = {}): void {
  if (items.length === 0) return;
  change((list) => [...list, ...items]);
  const first = items[0] as Item;
  set({ selection: items.map((item) => item.id), editing: options.edit ? first.id : null, tool: "select" });
}

export function createAt(type: Exclude<ItemType, "arrow" | "component">, point: Point, size?: { w: number; h: number }): void {
  const id = newId(type, ids());
  const x = Math.round(point.x);
  const y = Math.round(point.y);
  switch (type) {
    case "note":
      return addItems([{ id, type, x: x - DEFAULTS.note.w / 2, y: y - DEFAULTS.note.h / 2, w: DEFAULTS.note.w, h: DEFAULTS.note.h, color: lastNoteColor(), text: "" }], { edit: true });
    case "text":
      return addItems([{ id, type, x, y: y - 14, size: DEFAULTS.text.size, text: "" }], { edit: true });
    case "section":
      return addItems([{ id, type, x, y, w: size?.w ?? DEFAULTS.section.w, h: size?.h ?? DEFAULTS.section.h, color: DEFAULTS.section.color, title: "Section" }], { edit: true });
    case "frame":
      return addItems([{ id, type, x, y, w: size?.w ?? DEFAULTS.frame.w, h: size?.h ?? DEFAULTS.frame.h, title: "Desktop" }]);
    case "image":
      // An empty place for a picture: the size it was drawn, or the usual one around a click.
      return addItems([size ? { id, type, x, y, w: size.w, h: size.h } : { id, type, x: x - DEFAULTS.image.w / 2, y: y - DEFAULTS.image.h / 2, w: DEFAULTS.image.w, h: DEFAULTS.image.h }]);
  }
}

/** A new note takes the color of the last note on the board, so a run of notes matches. */
function lastNoteColor() {
  return get().items.findLast((item) => item.type === "note")?.color ?? DEFAULTS.note.color;
}

/** Draw an arrow. Each end is an item it attaches to or a point it is left at. */
export function addArrow(from: ArrowEnd, to: ArrowEnd): void {
  const { items } = get();
  // No line to draw: both ends on one item, or too close to tell apart.
  if (sameEnd(from, to) || !arrowPath({ from, to }, boxFinder(items), measure)) return;
  const exists = items.some((item) => item.type === "arrow" && sameEnd(item.from, from) && sameEnd(item.to, to));
  if (exists) return;
  const id = newId("arrow", ids());
  change((list) => [...list, { id, type: "arrow", from, to }]);
  set({ selection: [id], tool: "select" });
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
export function addComponent(definition: DefinitionInfo, point: Point, look?: { state: string | undefined; values?: Record<string, unknown> | undefined }): void {
  const state = look ? look.state : firstState(definition);
  // One not looked at yet goes down with no size, and gets its own once it has drawn.
  const { w, h } = boardSize(definition, state) ?? {};
  const values = state === undefined && look?.values && Object.keys(look.values).length > 0 ? look.values : undefined;
  addItems([{ id: newId("component", ids()), type: "component", x: Math.round(point.x), y: Math.round(point.y), component: definition.id, ...(state ? { state } : {}), ...(values ? { values } : {}), ...(w ? { w } : {}), ...(h ? { h } : {}) }]);
}

export function patchItems(targets: readonly string[], patch: (item: Item) => Item, merge?: string): void {
  const wanted = new Set(targets);
  change((list) => list.map((item) => (wanted.has(item.id) ? patch(item) : item)), merge ? { merge } : {});
}

export function deleteSelection(): void {
  const { selection } = get();
  if (selection.length === 0) return;
  change((list) => removeItems(list, new Set(selection)));
  set({ selection: [], editing: null });
}

export function duplicateSelection(): void {
  const { items, selection } = get();
  const copies = cloneItems(copyable(items, new Set(selection)), ids(), 24, 24);
  if (copies.length === 0) return;
  change((list) => [...list, ...copies]);
  set({ selection: copies.map((item) => item.id) });
}

export function nudge(dx: number, dy: number): void {
  const { selection } = get();
  if (selection.length === 0) return;
  change((list) => moveBy(list, list, new Set(selection), dx, dy), { merge: "nudge" });
}

export function align(to: AlignTo): void {
  if (selectedBoxes().length < 2) return;
  change((list) => alignItems(list, new Set(get().selection), to, measure));
}

export function distribute(axis: "x" | "y"): void {
  if (selectedBoxes().length < 3) return;
  change((list) => distributeItems(list, new Set(get().selection), axis, measure));
}

export function bringTo(where: "front" | "back"): void {
  const { selection } = get();
  if (selection.length === 0) return;
  change((list) => reorder(list, new Set(selection), where));
}

/** The selection as clipboard text. */
export function copyText(): string | undefined {
  const { items, selection } = get();
  const copied = copyable(items, new Set(selection));
  return copied.length > 0 ? JSON.stringify({ [CLIPBOARD_KEY]: copied }) : undefined;
}

/** Paste clipboard text: items copied from a board land as items, anything else as a text item. */
export function pasteText(text: string, at?: Point): void {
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
    addItems([{ id: newId("text", ids()), type: "text", x: Math.round(point.x), y: Math.round(point.y), size: "medium", text: words, ...(words.length > 60 ? { w: 360 } : {}) }]);
    return;
  }
  const bounds = boundsOfAll(copied, measure);
  const target = at ?? viewCenter();
  const stillThere = copied.some((item) => get().items.some((other) => other.id === item.id));
  // Pasting next to what was copied reads as a duplicate; pasting elsewhere lands where you are looking.
  const dx = bounds && (at || !stillThere) ? target.x - (bounds.x + bounds.w / 2) : 24;
  const dy = bounds && (at || !stillThere) ? target.y - (bounds.y + bounds.h / 2) : 24;
  const copies = cloneItems(copied, ids(), dx, dy);
  change((list) => [...list, ...copies]);
  set({ selection: copies.map((item) => item.id), editing: null });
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
  addItems(added);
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

/**
 * Bring items into sight. What is already wholly in the free part of the
 * canvas stays put. Otherwise the board slides to put it in the middle, and
 * zooms out only when it is too large to fit as it is.
 */
export function revealItems(targets: readonly string[]): void {
  const { items, camera } = get();
  const bounds = boundsOfAll(items.filter((item) => targets.includes(item.id)), measure, items);
  if (!bounds) return;
  const area = freeArea();
  const onScreen = rectToScreen(camera, bounds);
  if (contains(area, onScreen)) return;
  if (onScreen.w > area.w - 32 || onScreen.h > area.h - 32) return zoomToFit(bounds);
  set({ camera: { ...camera, x: Math.round(camera.x + area.x + area.w / 2 - (onScreen.x + onScreen.w / 2)), y: Math.round(camera.y + area.y + area.h / 2 - (onScreen.y + onScreen.h / 2)) } });
  rememberCamera();
}

/** Pick a layer from the list: it is selected and brought into sight. With `add`, it joins the selection or leaves it. */
export function selectLayer(id: string, add = false): void {
  const { selection, tool } = get();
  const next = add ? (selection.includes(id) ? selection.filter((other) => other !== id) : [...selection, id]) : [id];
  // The list arranges the board, so it puts down whatever tool was being used on it.
  set({ selection: next, editing: null, placing: null, ...(tool === "select" ? {} : { tool: "select" as const }) });
  if (next.includes(id)) revealItems([id]);
}

export function renameItem(id: string, name: string): void {
  change((list) => {
    const next = renameLayer(list, id, name);
    return next.every((item, index) => item === list[index]) ? list : next;
  });
}

/** Let dragged layers go at a place in the list. They stay selected. */
export function dropLayersAt(targets: readonly string[], drop: LayerDrop): void {
  change((list) => dropLayers(list, new Set(targets), drop, measure));
  set({ selection: [...targets], editing: null });
}

export function togglePanel(side: "left" | "right"): void {
  const { panels } = get();
  const next = { ...panels, [side]: !panels[side] };
  set({ panels: next });
  try {
    localStorage.setItem("matter:panels", JSON.stringify(next));
  } catch {
    // Not worth a message.
  }
}

/** The selected boxes, in file order. */
export function selectedBoxes(): BoxItem[] {
  const { items, selection } = get();
  return items.filter((item): item is BoxItem => isBox(item) && selection.includes(item.id));
}

export { boundsOf };
