import type { Part, PartValue } from "./bridge.ts";
import { hasPoint, type Point } from "./geometry.ts";
import { words } from "./words.ts";

/**
 * Looking inside a component: which of its parts a press picks, where the
 * keys go from one, and what is left selected when a part goes away. Pure
 * functions over the parts as the project's React drew them (see
 * `runtime/parts.ts`). The rules are the ones for things that hold one
 * another on a board (`pick.ts`), one level further in: the parts come after
 * the component on the path.
 */

/** A part's place among the parts of its component: which one at each level, outermost first. */
export type PartPath = readonly number[];

/**
 * One level of a selected part: where it was, and what it was. A part is
 * read afresh every time, so this is how the same one is known again.
 */
export interface PartStep {
  index: number;
  /** The id of its definition. */
  component: string;
  /** What React told it from its neighbors by, when the project gave it one. */
  key?: string;
}

export const pathOf = (trail: readonly PartStep[]): number[] => trail.map((step) => step.index);

/** The part at a place, or nothing when there is none there. */
export function partAt(parts: readonly Part[], path: PartPath): Part | undefined {
  let list = parts;
  let found: Part | undefined;
  for (const index of path) {
    found = list[index];
    if (!found) return undefined;
    list = found.parts;
  }
  return found;
}

/** A place as it is remembered: with what is there at each level. Nothing, when the place is empty. */
export function trailTo(parts: readonly Part[], path: PartPath): PartStep[] | undefined {
  const trail: PartStep[] = [];
  let list = parts;
  for (const index of path) {
    const part = list[index];
    if (!part) return undefined;
    trail.push({ index, component: part.component, ...(part.key === undefined ? {} : { key: part.key }) });
    list = part.parts;
  }
  return trail.length > 0 ? trail : undefined;
}

/** The parts under a point, outermost first, each as its place. Of two side by side that both cover it, the one drawn later is on top. */
export function partsAt(parts: readonly Part[], point: Point): number[][] {
  const chain: number[][] = [];
  let list = parts;
  let at: number[] = [];
  for (;;) {
    const index = list.findLastIndex((part) => part.box !== undefined && hasPoint(part.box, point));
    if (index === -1) return chain;
    at = [...at, index];
    chain.push(at);
    list = (list[index] as Part).parts;
  }
}

function shared(a: PartPath, b: PartPath): number {
  let count = 0;
  while (count < a.length && count < b.length && a[count] === b[count]) count += 1;
  return count;
}

/**
 * Which part a press picks. `chain` is what is under the pointer, and
 * `selected` the part that is selected now, if one is. Nothing means the
 * component itself.
 *
 * A click never goes in by itself: with no part selected it picks the
 * component. With one selected, it picks the part at the same level under
 * the pointer: a neighbor, or the selected one again. A double click goes
 * one level in toward the pointer, and stays on the deepest. With Command
 * or Control, the deepest part there, whatever is selected.
 */
export function pickPart(chain: readonly PartPath[], selected: PartPath | undefined, how: "click" | "drill" | "deepest"): PartPath | undefined {
  const deepest = chain.at(-1);
  if (!deepest) return undefined;
  if (how === "deepest") return deepest;
  if (!selected || selected.length === 0) return how === "drill" ? chain[0] : undefined;
  const same = shared(deepest, selected);
  if (how === "drill" && same === selected.length) return chain[Math.min(selected.length, chain.length - 1)];
  return chain[Math.min(same, selected.length - 1, chain.length - 1)];
}

/** Where Enter goes: the first part in this one, or the first of the component. Nothing, when there is none. */
export function partIn(parts: readonly Part[], path: PartPath): number[] | undefined {
  const inside = path.length === 0 ? parts : partAt(parts, path)?.parts;
  return inside && inside.length > 0 ? [...path, 0] : undefined;
}

/** Where Tab goes: the next part in the same holder, or the one before, going round at the ends. Nothing, when it is the only one. */
export function partBeside(parts: readonly Part[], path: PartPath, back: boolean): number[] | undefined {
  const index = path.at(-1);
  if (index === undefined) return undefined;
  const holder = path.slice(0, -1);
  const beside = holder.length === 0 ? parts : partAt(parts, holder)?.parts;
  if (!beside || beside.length < 2 || index >= beside.length) return undefined;
  return [...holder, (index + (back ? -1 : 1) + beside.length) % beside.length];
}

/**
 * The same parts as they are now. Each level is looked for where it was,
 * and a part the project gave a key is followed by it, so a list that only
 * changes its order keeps the same row. Where a level is no longer there,
 * what is left is the nearest thing around it: the trail up to there.
 * Empty, when that is the component itself.
 */
export function settle(parts: readonly Part[], trail: readonly PartStep[]): PartStep[] {
  const found: PartStep[] = [];
  let list = parts;
  for (const step of trail) {
    const here = list[step.index];
    let index = -1;
    if (step.key !== undefined) index = here?.component === step.component && here.key === step.key ? step.index : list.findIndex((part) => part.component === step.component && part.key === step.key);
    else if (here?.component === step.component) index = step.index;
    if (index === -1) break;
    found.push({ ...step, index });
    list = (list[index] as Part).parts;
  }
  return found;
}

export const sameTrail = (a: readonly PartStep[], b: readonly PartStep[]): boolean => a.length === b.length && a.every((step, index) => step.index === b[index]?.index && step.component === b[index]?.component && step.key === b[index]?.key);

/** How many of one kind may follow each other in a list before it is cut, how many of them then show, and how many more a press on the rest shows. */
export const LONGEST_RUN = 6;
export const RUN_START = 5;
export const RUN_MORE = 50;

/** One row of a list of parts: a part, or the rest of a long run of one kind. `run` is where the run starts, which is what it is opened by. */
export type PartRow = { kind: "part"; index: number; part: Part } | { kind: "more"; run: number; count: number };

/**
 * The parts of one holder as rows. A run of more than six of one kind shows
 * its first five, then one row for the rest. `extra` says how many more of
 * a run have been asked for, by where the run starts. `keep` is a part that
 * shows whatever happens, since it is the one selected: it gets a row of its
 * own after the others. There is never a row for one more: that one shows.
 */
export function partRows(parts: readonly Part[], extra: (run: number) => number = () => 0, keep?: number): PartRow[] {
  const rows: PartRow[] = [];
  for (let start = 0; start < parts.length; ) {
    let end = start + 1;
    while (end < parts.length && (parts[end] as Part).component === (parts[start] as Part).component) end += 1;
    const length = end - start;
    const shown = length > LONGEST_RUN ? Math.min(length, RUN_START + Math.max(0, extra(start))) : length;
    const kept = keep !== undefined && keep >= start + shown && keep < end ? keep : undefined;
    const rest = length - shown - (kept === undefined ? 0 : 1);
    if (rest <= 1) {
      // All of it, or all but one: the one shows too.
      for (let index = start; index < end; index += 1) rows.push({ kind: "part", index, part: parts[index] as Part });
    } else {
      for (let index = start; index < start + shown; index += 1) rows.push({ kind: "part", index, part: parts[index] as Part });
      if (kept !== undefined) rows.push({ kind: "part", index: kept, part: parts[kept] as Part });
      rows.push({ kind: "more", run: start, count: rest });
    }
    start = end;
  }
  return rows;
}

/** What a component is made of: each kind of part it draws itself, in the order they are first drawn, with what each one of that kind says. */
export function madeOf(parts: readonly Part[]): { component: string; says: string[] }[] {
  const kinds = new Map<string, string[]>();
  for (const part of parts) {
    let says = kinds.get(part.component);
    if (!says) kinds.set(part.component, (says = []));
    if (part.says && !says.includes(part.says)) says.push(part.says);
  }
  return [...kinds].map(([component, says]) => ({ component, says }));
}

/** Names in a row, with one that follows itself said once and counted: "Item x 7". */
export function counted(names: readonly string[]): string[] {
  const out: string[] = [];
  for (let start = 0; start < names.length; ) {
    let end = start + 1;
    while (end < names.length && names[end] === names[start]) end += 1;
    out.push(end - start > 1 ? `${names[start]} x ${end - start}` : (names[start] as string));
    start = end;
  }
  return out;
}

/** A value a part was given, as a line of words. `choices` are the values its own control of that name offers: one of those is a name from code, and reads as words. Nothing, for a list with nothing to say. */
export function valueWords(value: PartValue, choices: readonly string[] = []): string {
  if (typeof value === "boolean") return value ? "On" : "Off";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return choices.includes(value) ? words(value) : value;
  if ("components" in value) return counted(value.components).join(", ");
  if (value.count > 0 && value.items.length === value.count) return value.items.join(", ");
  return value.count === 1 ? "1 item" : `${value.count} items`;
}

/** What the row for a value is called. What goes between a component's tags is its text, or with components in it, its main slot. The rest are the project's names as words. */
export function valueName(name: string, value: PartValue): string {
  if (name !== "children") return words(name);
  return typeof value === "object" && "components" in value ? "Main" : "Text";
}
