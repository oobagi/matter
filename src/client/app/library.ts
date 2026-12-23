/**
 * The Library: a page for each of the project's components, made from its
 * definition, shown in place of the board. Which page is open is part of the
 * address (`?component=button`), so every component has a link of its own
 * and the browser's Back button goes from page to page.
 */
import { startSize, type DefinitionInfo } from "../../shared/definitions.ts";
import { addComponent, freeSpot } from "./actions.ts";
import { fitIfWaiting } from "./board.ts";
import { startWidth } from "./sizing.ts";
import { get, set } from "./store.ts";

const PARAM = "component";

/** The component an address asks for, or null when it asks for a board. */
export function componentIn(search: string): string | null {
  return new URLSearchParams(search).get(PARAM) || null;
}

/** The address of a component's page, or of the board when `id` is null. The rest of the address stays as it is. */
export function libraryHref(id: string | null, from: string): string {
  const url = new URL(from);
  if (id === null) url.searchParams.delete(PARAM);
  else url.searchParams.set(PARAM, id);
  return `${url.pathname}${url.search}${url.hash}`;
}

/** The narrowest a column of a page's examples gets, the gap between two, and the room an example keeps clear around its component. The stylesheet uses the same three. */
const COLUMN = 240;
const GAP = 12;
const INSET = 16;
/** The narrowest a grid of four columns gets. */
const FOUR_COLUMNS = 4 * COLUMN + 3 * GAP;

/**
 * How much of a row an example takes, in a grid `room` wide: one column, two
 * of four, or all of it. It goes by how wide its component starts, and by how
 * wide the columns are right now. Two columns are only ever half of a row, so
 * a page of wide examples never leaves the end of every row empty.
 */
export function exampleSpan(width: number | undefined, room = FOUR_COLUMNS): 1 | 2 | "row" {
  const columns = Math.max(1, Math.floor((room + GAP) / (COLUMN + GAP)));
  const column = (room - GAP * (columns - 1)) / columns;
  // Half a pixel over is rounding.
  if (width === undefined || width <= column - 2 * INSET + 0.5) return 1;
  return columns === 4 && width <= 2 * column + GAP - 2 * INSET + 0.5 ? 2 : "row";
}

function storageKey(what: "page" | "theme"): string {
  return `matter:${get().info?.project ?? ""}:library-${what}`;
}

function recall(what: "page" | "theme"): string | null {
  try {
    return localStorage.getItem(storageKey(what));
  } catch {
    return null;
  }
}

function remember(what: "page" | "theme", value: string): void {
  try {
    localStorage.setItem(storageKey(what), value);
  } catch {
    // A private window may refuse storage. The page still shows.
  }
}

/** Once the board is back on screen and its items have been measured. */
function afterBoard(callback: () => void): void {
  requestAnimationFrame(() => requestAnimationFrame(callback));
}

/**
 * Open a component's page. With no id it is the page last looked at, or
 * else the first component's. It is a new step for the Back button.
 */
export function openLibrary(id?: string): void {
  const { definitions } = get().runtime;
  const last = recall("page");
  const wanted = id ?? (definitions.some((definition) => definition.id === last) ? (last as string) : definitions[0]?.id);
  if (wanted === undefined || wanted === get().library) return;
  set({ library: wanted, editing: null });
  window.history.pushState(null, "", libraryHref(wanted, location.href));
  remember("page", wanted);
}

/** Go back to the board. */
export function closeLibrary(): void {
  if (get().library === null) return;
  set({ library: null });
  window.history.pushState(null, "", libraryHref(null, location.href));
  afterBoard(fitIfWaiting);
}

/** Read what the address asks for: at the start, and whenever Back or Forward changes it. Returns a way to stop. */
export function followAddress(): () => void {
  const read = () => {
    const library = componentIn(location.search);
    if (library === get().library) return;
    set({ library, editing: null });
    if (library === null) afterBoard(fitIfWaiting);
    else remember("page", library);
  };
  read();
  window.addEventListener("popstate", read);
  return () => window.removeEventListener("popstate", read);
}

/** The theme the Library was last shown in. Read once the project is known. */
export function recallLibraryTheme(): void {
  set({ libraryTheme: recall("theme") });
}

export function setLibraryTheme(name: string): void {
  set({ libraryTheme: name });
  remember("theme", name);
}

/**
 * Put what a page shows onto the board: the live component with the values
 * its controls have now, or one of its states. It goes back to the board,
 * where the new component is selected and ready to move.
 */
export function addFromLibrary(definition: DefinitionInfo, state: string | undefined, values?: Record<string, unknown>): void {
  closeLibrary();
  afterBoard(() => {
    const size = { w: startWidth(definition, state) ?? 240, h: startSize(definition, state).height ?? 80 };
    addComponent(definition, freeSpot(size), { state, values });
  });
}
