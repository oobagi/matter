/**
 * Interact is a run of the screen, not an edit of it. What a component
 * writes back while it is used there (the row that is selected, the tab that
 * is open) is kept beside the board and shown over what the board says. The
 * board's file never changes for it, and leaving Interact shows the design
 * as it was. Outside Interact, a component opened by a double click is being
 * set up, and what it writes back is the board's.
 */
import type { Item } from "../../shared/board.ts";
import { patchItems } from "./actions.ts";
import { get, set, type State } from "./store.ts";

/** A live component wrote some of its controls back. */
export function writeBack(id: string, patch: Record<string, unknown>): void {
  const { tool, played } = get();
  if (tool === "interact") return set({ played: { ...played, [id]: { ...played[id], ...patch } } });
  patchItems([id], (other) => (other.type === "component" ? { ...other, values: { ...other.values, ...patch } } : other), `values:${id}`);
}

/** The board as it is shown: each component with what it said under Interact over its own values. The very same list when nothing was said. */
export function withPlayed(items: Item[], played: State["played"]): Item[] {
  if (Object.keys(played).length === 0) return items;
  return items.map((item) => {
    const said = played[item.id];
    return said && item.type === "component" ? { ...item, values: { ...item.values, ...said } } : item;
  });
}
