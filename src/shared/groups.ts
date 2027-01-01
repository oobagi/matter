/**
 * Groups: things on the board kept together, to be picked, moved, copied and
 * deleted as one. A group is a line of its own in the board's file, with no
 * place and no size: it is where its members are, and each of them says
 * which group it is in with `group`. Only loose things are grouped. What a
 * page or a component holds is laid out by that, and is wrapped in a row or
 * a column to be kept together. Pure: every function returns a new value.
 */
import { itemsById, parentOf, type GroupItem, type Item } from "./board.ts";
import { clickPick, drillPick } from "./pick.ts";
import { rootOf } from "./tree.ts";

/** The groups `id` is in, the nearest first. */
export function groupsOf(items: readonly Item[], id: string): string[] {
  const byId = itemsById(items);
  const up: string[] = [];
  for (let at = byId.get(id)?.group; at !== undefined && !up.includes(at) && byId.get(at)?.type === "group"; at = byId.get(at)?.group) up.push(at);
  return up;
}

/** From the outermost group `id` is in, down to `id` itself. */
export function groupPath(items: readonly Item[], id: string): string[] {
  return [...groupsOf(items, id).toReversed(), id];
}

/** What is straight in a group, in the order of the file. */
export function membersOf(items: readonly Item[], group: string): Item[] {
  return items.filter((item) => item.group === group);
}

function byGroup(items: readonly Item[]): Map<string, string[]> {
  const within = new Map<string, string[]>();
  for (const item of items) {
    if (item.group === undefined) continue;
    const list = within.get(item.group);
    if (list) list.push(item.id);
    else within.set(item.group, [item.id]);
  }
  return within;
}

/** Everything in a group at any depth, the groups in it among them. The group itself is not. */
export function insideGroup(items: readonly Item[], group: string): Set<string> {
  const within = byGroup(items);
  const found = new Set<string>();
  const visit = (id: string) => {
    for (const member of within.get(id) ?? []) {
      if (found.has(member)) continue;
      found.add(member);
      visit(member);
    }
  };
  visit(group);
  return found;
}

/** `ids`, and everything in the groups among them. */
export function withMembers(items: readonly Item[], ids: Iterable<string>): Set<string> {
  const all = new Set(ids);
  if (!items.some((item) => item.type === "group" && all.has(item.id))) return all;
  const within = byGroup(items);
  const seen = new Set<string>();
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    for (const member of within.get(id) ?? []) {
      all.add(member);
      visit(member);
    }
  };
  // What is added on the way is visited too.
  for (const id of all) visit(id);
  return all;
}

/** The group every one of `ids` is straight in, when they share one: the group the person is in. */
export function groupAround(items: readonly Item[], ids: readonly string[]): string | undefined {
  const byId = itemsById(items);
  const first = byId.get(ids[0] ?? "")?.group;
  return first !== undefined && ids.every((id) => byId.get(id)?.group === first) ? first : undefined;
}

/** The group the person is in: the one everything selected is straight in, something a page or a component holds counted by the thing on the board around it. */
export function groupIn(items: readonly Item[], selection: readonly string[]): string | undefined {
  return groupAround(items, [...new Set(selection.map((id) => rootOf(items, id)))]);
}

function shared(a: readonly string[], b: readonly string[]): number {
  let count = 0;
  while (count < a.length && count < b.length && a[count] === b[count]) count += 1;
  return count;
}

/** What a press picked among the groups a thing is in. */
export interface GroupPick {
  id: string;
  /** True when that is as far in as this press goes: a group, or the thing itself when a double click came in to it from a group around it. Otherwise the press goes on into the thing, as it would with no groups. */
  stays: boolean;
}

/**
 * What a press on `id`, a thing on the board itself, picks among the groups
 * it is in. A click picks the outermost group, unless what is selected is
 * already inside one of them: then it picks at that level, the thing itself
 * or the group beside the selection that it is in. A double click goes one
 * level further in than the selection, toward the thing.
 */
export function groupPick(items: readonly Item[], selection: readonly string[], id: string, how: "click" | "drill"): GroupPick {
  const path = groupPath(items, id);
  if (path.length === 1) return { id, stays: false };
  // Something a page or a component holds is in the groups the thing on the board around it is in.
  const selected = selection.map((other) => groupPath(items, rootOf(items, other)));
  if (how === "click") {
    const picked = clickPick(path, 0, selected) ?? id;
    return { id: picked, stays: picked !== id };
  }
  const only = selected.length === 1 ? selected[0] : undefined;
  const above = only !== undefined && only.length < path.length && shared(path, only) === only.length;
  const picked = drillPick(path, 0, selected) ?? id;
  return { id: picked, stays: picked !== id || above };
}

/**
 * What a box drawn across the board picks for a thing it touches. Begun on
 * the board it is the outermost group the thing is in, or the thing. Begun
 * inside `level`, the group the person is in, it is the member of that group
 * the thing is or is in, and nothing for a thing outside it.
 */
export function pickAtLevel(items: readonly Item[], id: string, level: string | undefined): string | undefined {
  return pickerAtLevel(items, level)(id);
}

/** The same for one thing after another, as a box that touches many has it. What a group is picked as is worked out once, for all that is in it. */
export function pickerAtLevel(items: readonly Item[], level: string | undefined): (id: string) => string | undefined {
  const byId = itemsById(items);
  /** For what is straight in a group: the group it is picked as, `own` when it is picked itself, or nothing. */
  const known = new Map<string, { as?: string; own: boolean }>();
  return (id) => {
    const group = byId.get(id)?.group;
    // On the board itself, in no group: picked as it is, unless the box was begun in one.
    if (group === undefined) return level === undefined ? id : undefined;
    let found = known.get(group);
    if (!found) {
      // From the outermost group in: the first of them, or the one just inside the level.
      const above = groupsOf(items, id).toReversed();
      const at = level === undefined ? 0 : above.indexOf(level) + 1;
      const as = above[at];
      found = level !== undefined && at === 0 ? { own: false } : as === undefined ? { own: true } : { as, own: false };
      known.set(group, found);
    }
    return found.own ? id : found.as;
  };
}

/**
 * The things a new group would hold, in the order of the file: two or more
 * loose things at one level, which is on the board itself or straight in the
 * same group. Nothing, when `ids` are not that.
 */
export function groupable(items: readonly Item[], ids: readonly string[]): Item[] | undefined {
  const picked = new Set(ids);
  const chosen = items.filter((item) => picked.has(item.id));
  const first = chosen[0];
  if (!first || chosen.length < 2 || chosen.length !== picked.size) return undefined;
  return chosen.some((item) => parentOf(item) !== undefined || item.group !== first.group) ? undefined : chosen;
}

/**
 * Put `ids` in a new group with the id `id`. Its line goes where the one of
 * them furthest forward was, and theirs come right after it in the order
 * they had. Hands back the list it was given when they cannot be grouped.
 */
export function groupItems(items: Item[], ids: readonly string[], id: string): Item[] {
  const chosen = groupable(items, ids);
  if (!chosen || items.some((item) => item.id === id)) return items;
  const picked = new Set(chosen.map((item) => item.id));
  const outer = chosen[0]?.group;
  // The group is in the section or screen the one of them furthest forward is in, and they are straight in the group.
  const house = chosen.at(-1)?.in;
  const group: GroupItem = { id, type: "group", ...(outer === undefined ? {} : { group: outer }), ...(house === undefined ? {} : { in: house }) };
  const front = items.findLastIndex((item) => picked.has(item.id));
  const inGroup = (member: Item): Item => ({ ...member, group: id, ...(member.in === undefined ? {} : { in: null }) }) as Item;
  return items.flatMap((item, index): Item[] => (index === front ? [group, ...chosen.map(inGroup)] : picked.has(item.id) ? [] : [item]));
}

/**
 * Take a group away and leave what was in it: in the group that one was in,
 * or in none, and in the section or screen it was in, where its line was. Hands back the list it was given when `id`
 * is not a group.
 */
export function ungroupItems(items: Item[], id: string): Item[] {
  const group = items.find((item) => item.id === id);
  if (group?.type !== "group") return items;
  const outer = group.group;
  const freed = membersOf(items, id).map((member): Item => {
    const { group: _group, ...rest } = member;
    const out = (outer === undefined ? rest : { ...rest, group: outer }) as Item;
    // Straight in the group, it is now in the section or screen the group was in.
    return member.in === null && typeof group.in === "string" ? ({ ...out, in: group.in } as Item) : out;
  });
  const inside = new Set(freed.map((member) => member.id));
  return items.flatMap((item) => (item.id === id ? freed : inside.has(item.id) ? [] : [item]));
}
