/**
 * A component's details: everything its definition says about it, opened
 * over the board from its tile. Which one is open is part of the address
 * (`?component=button`), so every component has a link of its own and the
 * browser's Back button goes from one to the last.
 */
import { setLeftTab } from "./sidebar.ts";
import { get, set, type LeftTab } from "./store.ts";

const PARAM = "component";

/** The component an address asks for, or null when it asks for the board alone. */
export function componentIn(search: string): string | null {
  return new URLSearchParams(search).get(PARAM) || null;
}

/** The address of a component's details, or of the board alone when `id` is null. The rest of the address stays as it is. */
export function detailsHref(id: string | null, from: string): string {
  const url = new URL(from);
  if (id === null) url.searchParams.delete(PARAM);
  else url.searchParams.set(PARAM, id);
  return `${url.pathname}${url.search}${url.hash}`;
}

/** The narrowest a column of examples gets, the gap between two, and the room an example keeps clear around its component. The stylesheet uses the same three. */
const COLUMN = 176;
const GAP = 12;
const INSET = 16;
/** The narrowest a grid of four columns gets. */
const FOUR_COLUMNS = 4 * COLUMN + 3 * GAP;

/**
 * How much of a row an example takes, in a grid `room` wide: one column, two
 * of four, or all of it. It goes by how wide its component starts, and by how
 * wide the columns are right now. Two columns are only ever half of a row, so
 * a grid of wide examples never leaves the end of every row empty.
 */
export function exampleSpan(width: number | undefined, room = FOUR_COLUMNS): 1 | 2 | "row" {
  const columns = Math.max(1, Math.floor((room + GAP) / (COLUMN + GAP)));
  const column = (room - GAP * (columns - 1)) / columns;
  // Half a pixel over is rounding.
  if (width === undefined || width <= column - 2 * INSET + 0.5) return 1;
  return columns === 4 && width <= 2 * column + GAP - 2 * INSET + 0.5 ? 2 : "row";
}

/** The tab the left panel was on when details were opened from the board, to put back when they close. */
let tabBefore: LeftTab | null = null;

/** Put the left panel back on the tab it was on before the details took it to Components. */
function backToTab(): void {
  if (tabBefore !== null) setLeftTab(tabBefore);
  tabBefore = null;
}

/**
 * Open a component's details over the board. It is a new step for the Back button. With `atTile`, the left panel
 * goes to the Components tab, where the component's tile is, and comes back to the tab it was on when they close.
 */
export function openDetails(id: string, atTile = false): void {
  if (atTile && get().leftTab !== "components") {
    tabBefore ??= get().leftTab;
    setLeftTab("components");
  }
  if (id === get().details) return;
  // Whatever was on its way to the board is given up, and nothing on the board stays open under the details.
  set({ details: id, editing: null, placing: null });
  window.history.pushState(null, "", detailsHref(id, location.href));
}

/** Close the details. The board under them is as it was. */
export function closeDetails(): void {
  if (get().details === null) return;
  set({ details: null });
  backToTab();
  window.history.pushState(null, "", detailsHref(null, location.href));
}

/** Read what the address asks for: at the start, and whenever Back or Forward changes it. Returns a way to stop. */
export function followAddress(): () => void {
  const read = () => {
    const details = componentIn(location.search);
    if (details === get().details) return;
    // A component on its way to the board is given up either way: the page it was picked up on is gone.
    set(details === null ? { details, placing: null } : { details, editing: null, placing: null });
    // A component's details open beside its tile, which is on the Components tab.
    if (details !== null) setLeftTab("components");
    else backToTab();
  };
  read();
  window.addEventListener("popstate", read);
  return () => window.removeEventListener("popstate", read);
}

