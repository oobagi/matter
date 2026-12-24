/** Group and Ungroup, for the keyboard, the menus and the right panel. */
import { newId } from "../../shared/board.ts";
import { groupable, membersOf, ungroupItems } from "../../shared/groups.ts";
import { isHeld } from "../../shared/tree.ts";
import { change } from "./board.ts";
import { groupInPlace } from "./items.ts";
import { get, measure, set, toast, type State } from "./store.ts";

/** True when what is selected can be grouped: two or more loose things at one level. */
export function canGroup(state: Pick<State, "items" | "selection"> = get()): boolean {
  return groupable(state.items, state.selection) !== undefined;
}

/** True when a group is selected. */
export function canUngroup(state: Pick<State, "items" | "selection"> = get()): boolean {
  return state.items.some((item) => item.type === "group" && state.selection.includes(item.id));
}

/** Put what is selected in a new group, which is selected in its place. */
export function groupSelection(): void {
  const { items, selection } = get();
  if (!groupable(items, selection)) {
    // What a screen holds is laid out by it, and is kept together by a row or a column.
    if (items.some((item) => isHeld(item) && selection.includes(item.id))) toast("Use Wrap for things in a screen", { once: true });
    return;
  }
  const id = newId("group", new Set(items.map((item) => item.id)));
  change((list) => groupInPlace(list, selection, id, measure));
  if (get().items.some((item) => item.id === id)) set({ selection: [id], editing: null });
}

/** Take the selected groups away. What was in them is selected. */
export function ungroupSelection(): void {
  const { items, selection } = get();
  const groups = items.filter((item) => item.type === "group" && selection.includes(item.id)).map((item) => item.id);
  if (groups.length === 0) return;
  const freed = groups.flatMap((id) => membersOf(items, id).map((member) => member.id));
  change((list) => groups.reduce((next, id) => ungroupItems(next, id), list));
  set({ selection: [...selection.filter((id) => !groups.includes(id)), ...freed], editing: null });
}
