/**
 * What a component on a board is made of: the project's other components
 * that it draws. They are read from React, which keeps a record of every
 * component it drew (a fiber), in the order and the nesting it drew them.
 * Nothing is asked of the project for this.
 *
 * Only a component that has a definition is a part. A definition does not
 * name its component: it gives a `render` and some states, each of which
 * returns the component as an element. So the component is learned from
 * those, and a fiber is then matched to a definition by the component
 * itself. A helper, a wrapper, a link or a provider matches nothing, and
 * what is in it moves up a level. So does a component whose definition
 * says it is no part (`part: false`).
 */
import { isValidElement, type ReactElement, type ReactNode } from "react";
import type { Part, PartValue } from "../shared/bridge.ts";
import type { Control } from "../shared/definitions.ts";
import type { Rect } from "../shared/geometry.ts";
import { words } from "../shared/words.ts";

/** What React keeps for each thing it drew. Not a public part of React, so only what is read here is named, and all of it may be missing. */
export interface Fiber {
  type: unknown;
  elementType?: unknown;
  key?: string | null;
  return: Fiber | null;
  child?: Fiber | null;
  sibling?: Fiber | null;
  memoizedProps: unknown;
  stateNode?: unknown;
}

const MEMO = Symbol.for("react.memo");
const FORWARD_REF = Symbol.for("react.forward_ref");
const LAZY = Symbol.for("react.lazy");
/** How many of a list's items are read for their words. */
const MOST_ITEMS = 5;
/** How long what a part says may be. It is cut on one line in any case. */
const MOST_SAID = 120;
/** How deep a value is looked into for components, so one that holds itself ends. */
const DEEPEST = 6;

type Props = Record<string, unknown>;

/** True for what the project wrote as a component: a function, or one wrapped by `memo`, `forwardRef` or `lazy`. Not a provider or any other part of React. */
export function isComponentType(type: unknown): boolean {
  if (typeof type === "function") return true;
  if (typeof type !== "object" || type === null) return false;
  const kind = (type as { $$typeof?: unknown }).$$typeof;
  return kind === MEMO || kind === FORWARD_REF || kind === LAZY;
}

/** What React calls a component. Empty when it has no name. */
export function nameOf(type: unknown, depth = 0): string {
  if ((typeof type !== "function" && typeof type !== "object") || type === null || depth > 3) return "";
  const named = type as { displayName?: unknown; name?: unknown; render?: unknown; type?: unknown };
  if (typeof named.displayName === "string" && named.displayName) return named.displayName;
  if (typeof named.name === "string" && named.name) return named.name;
  return nameOf(named.render, depth + 1) || nameOf(named.type, depth + 1);
}

/** What a list of things to draw comes to once the ones that draw nothing are left out. */
function drawnOnes(node: unknown): unknown[] {
  if (node === null || node === undefined || typeof node === "boolean" || node === "") return [];
  if (Array.isArray(node)) return node.flatMap(drawnOnes);
  return [node];
}

/**
 * The component a definition shows: the one thing `render`, or a state,
 * comes to. Plain elements, fragments and providers around it are looked
 * through while there is one thing in them. Nothing, when it shows several
 * things side by side or none.
 */
export function principal(node: ReactNode): unknown {
  let at: unknown = node;
  for (let depth = 0; depth < 12; depth += 1) {
    const ones = drawnOnes(at);
    if (ones.length !== 1 || !isValidElement(ones[0])) return undefined;
    const element = ones[0] as ReactElement<Props>;
    if (isComponentType(element.type)) return element.type;
    at = element.props.children;
  }
  return undefined;
}

/** Which definition each of the project's components is the one of. */
export interface Kinds {
  /** A component, and the id of its definition. */
  byType: Map<unknown, string>;
  /** The same by the component's name, for one that a hot update has replaced. Null for a name two of them share. */
  byName: Map<string, string | null>;
  /** The components each definition shows, by its id: the component on the board is one of these itself, and so is not a part of itself. */
  own: Map<string, Set<unknown>>;
  /** The definitions that said they are no part: a scroll area, a tooltip. They are looked through. */
  passed: Set<string>;
}

export function noKinds(): Kinds {
  return { byType: new Map(), byName: new Map(), own: new Map(), passed: new Set() };
}

/** A definition's name as an id is written, to tell which of two definitions a component is named after. */
const plain = (name: string): string => name.toLowerCase().replaceAll(/[^a-z0-9]/g, "");

/** Note the component a definition shows. Of two definitions that show the same one, it is the one of the definition named after it, or else of the first. */
export function learn(kinds: Kinds, id: string, node: ReactNode): void {
  const type = principal(node);
  if (type === undefined) return;
  let own = kinds.own.get(id);
  if (!own) kinds.own.set(id, (own = new Set()));
  if (own.has(type)) return;
  own.add(type);
  const name = nameOf(type);
  const before = kinds.byType.get(type);
  if (before === undefined || (before !== id && plain(name) === plain(id) && plain(name) !== plain(before))) kinds.byType.set(type, id);
  if (!name) return;
  // Two components of one name that are not the one of the same definition: the name says nothing.
  const ids = new Set([...kinds.byType].filter(([other]) => nameOf(other) === name).map(([, otherId]) => otherId));
  kinds.byName.set(name, ids.size === 1 ? (kinds.byType.get(type) as string) : null);
}

/** The definition a drawn component is the one of. By the component itself, and by its name only when it is no longer the one the definitions hold. */
export function kindOf(kinds: Kinds, fiber: Fiber): string | undefined {
  if (!isComponentType(fiber.type) && !isComponentType(fiber.elementType)) return undefined;
  const known = kinds.byType.get(fiber.type) ?? kinds.byType.get(fiber.elementType);
  if (known !== undefined) return known;
  const name = nameOf(fiber.elementType) || nameOf(fiber.type);
  return (name && kinds.byName.get(name)) || undefined;
}

/** True when a drawn component is the one a definition shows: the component on the board itself. */
function isOwn(kinds: Kinds, id: string, fiber: Fiber): boolean {
  const own = kinds.own.get(id);
  if (!own) return false;
  if (own.has(fiber.type) || own.has(fiber.elementType)) return true;
  if (kinds.byType.has(fiber.type) || kinds.byType.has(fiber.elementType)) return false;
  const name = nameOf(fiber.elementType) || nameOf(fiber.type);
  return name !== "" && [...own].some((type) => nameOf(type) === name);
}

export interface PartsHost {
  kinds: Kinds;
  /** True for a component that was put there on the board: it is a thing of its own, and never a part. */
  isHeld(fiber: Fiber): boolean;
  /** The name of the component an element of Matter's own stands for, when it is one that was put there on the board. */
  heldName(element: ReactElement): string | undefined;
  /** The name a definition goes by. */
  nameFor(id: string): string | undefined;
  /** The controls a definition has, to tell which of a part's values are words and which are one of a few choices. */
  controlsFor?(id: string): Record<string, Control> | undefined;
  /** Where the things a part drew are in the window, and what they say. */
  look(nodes: readonly unknown[]): { box?: Rect; says: string };
  /** Told the record React keeps of each part, as it is found. */
  seen?(part: Part, fiber: Fiber): void;
}

/** What a drawn component put in the page: its outermost elements and bare words, in order. What is in a portal is drawn elsewhere, and is not its own. */
export function drawnNodes(fiber: Fiber, out: unknown[] = []): unknown[] {
  for (let at = fiber.child ?? null; at; at = at.sibling ?? null) {
    const node = at.stateNode as { nodeType?: unknown; containerInfo?: unknown } | null | undefined;
    if (typeof at.type === "string" || (at.type === null && node?.nodeType === 3)) out.push(node);
    else if (node?.containerInfo === undefined) drawnNodes(at, out);
  }
  return out;
}

/**
 * The parts under a fiber, in the order they are drawn. `self` is the id of
 * the definition whose component this is: the first of that component met
 * is the thing itself, and is looked through.
 */
export function partsUnder(top: Fiber, self: string | undefined, host: PartsHost): Part[] {
  let own = self;
  const walk = (first: Fiber | null | undefined, out: Part[], above: { fiber: Fiber; kind: string } | undefined) => {
    for (let at = first ?? null; at; at = at.sibling ?? null) {
      if (host.isHeld(at)) continue;
      if (own !== undefined && isOwn(host.kinds, own, at)) {
        own = undefined;
        walk(at.child, out, above);
        continue;
      }
      const kind = kindOf(host.kinds, at);
      // A component wrapped by `memo` is drawn as two, one right in the other: they are one part.
      if (kind === undefined || host.kinds.passed.has(kind) || (above !== undefined && above.kind === kind && at.return === above.fiber && typeof above.fiber.type === "object")) {
        walk(at.child, out, above);
        continue;
      }
      const values = valuesOf(at.memoizedProps, host);
      const drew = host.look(drawnNodes(at));
      // What it was given says what it is; what it draws first may be an initial in a picture, or a time.
      const says = saidBy(values, host.controlsFor?.(kind)) || drew.says;
      const part: Part = { component: kind, ...(typeof at.key === "string" ? { key: at.key } : {}), ...drew, says, values, parts: [] };
      host.seen?.(part, at);
      walk(at.child, part.parts, { fiber: at, kind });
      out.push(part);
    }
  };
  const out: Part[] = [];
  walk(top.child, out, undefined);
  return out;
}

/** The components a value draws, by name, and the words beside them. A component is not looked into: what it draws is its own. */
function read(value: unknown, host: PartsHost, into: { components: string[]; words: string[] }, depth: number): void {
  if (value === null || value === undefined || typeof value === "boolean" || depth > DEEPEST) return;
  if (typeof value === "string" || typeof value === "number" || typeof value === "bigint") {
    const text = String(value).replaceAll(/\s+/g, " ").trim();
    if (text) into.words.push(text);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) read(item, host, into, depth + 1);
    return;
  }
  if (!isValidElement(value)) return;
  const element = value as ReactElement<Props>;
  const held = host.heldName(element);
  if (held !== undefined) into.components.push(held);
  else if (isComponentType(element.type)) {
    const id = host.kinds.byType.get(element.type);
    // One that is no part is looked through here too: what it holds is what is there.
    if (id !== undefined && host.kinds.passed.has(id)) return read(element.props.children, host, into, depth + 1);
    const name = (id !== undefined ? host.nameFor(id) : undefined) ?? nameOf(element.type);
    if (name) into.components.push(name);
  } else read(element.props.children, host, into, depth + 1);
}

/** True for what React draws: words, numbers, elements, and lists of them with an element among them. */
function isDrawn(value: unknown): boolean {
  if (isValidElement(value)) return true;
  return Array.isArray(value) && value.some((item) => isDrawn(item));
}

/** True for an object written out as one, and not something of a kind of its own. */
export function isPlain(value: object): boolean {
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

/** The words a thing in a list, or a value, goes by: itself, or its label, title or name. */
function wordsOf(value: unknown): string | undefined {
  if (typeof value === "string") return value.trim() || undefined;
  if (typeof value === "number" || typeof value === "bigint") return String(value);
  if (typeof value !== "object" || value === null || Array.isArray(value) || isValidElement(value) || !isPlain(value)) return undefined;
  for (const key of ["label", "title", "name"]) {
    const named = (value as Props)[key];
    if (typeof named === "string" && named.trim()) return named.trim();
    if (typeof named === "number") return String(named);
  }
  return undefined;
}

/** Names that say how a thing looks or is wired, and nothing about what it is. */
const LEFT_OUT = new Set(["key", "ref", "style", "className", "class"]);

/** What a part was given, as it can be read: in the project's order, leaving out what says nothing in words. */
export function valuesOf(props: unknown, host: PartsHost): Part["values"] {
  if (typeof props !== "object" || props === null) return [];
  const out: Part["values"] = [];
  for (const [name, given] of Object.entries(props as Props)) {
    if (LEFT_OUT.has(name) || given === undefined || given === null || typeof given === "function" || typeof given === "symbol") continue;
    let value: PartValue | undefined;
    if (typeof given === "string") value = given;
    else if (typeof given === "number" || typeof given === "boolean") value = given;
    else if (typeof given === "bigint") value = String(given);
    else if (name === "children" || isDrawn(given)) {
      const drew = { components: [] as string[], words: [] as string[] };
      read(given, host, drew, 0);
      if (drew.components.length > 0) value = { components: drew.components };
      else if (drew.words.length > 0) value = drew.words.join(" ");
    } else if (Array.isArray(given)) {
      const items = given.slice(0, MOST_ITEMS).flatMap((item) => wordsOf(item) ?? []);
      value = { items, count: given.length };
    } else value = wordsOf(given);
    if (value !== undefined && value !== "") out.push({ name, value });
  }
  return out;
}

/** The values that name a thing, in the order they are asked. */
const NAMING = ["name", "title", "label"];
/** A name from code, a path, a color or a number: a value that is no words. */
const CODE = /^(?:[a-z0-9]+(?:[-_.:/][a-z0-9]+)*|[a-z]+(?:[A-Z][a-z0-9]*)+|[/#.].*|[a-z]+:.*|[\d\W]+)$/;

/**
 * What a part says, from what it was given: its name, title or label, then
 * any other words it was given, then the words between its tags. Of a value
 * with no control, only what reads as words counts: `ml`, `ghost` and
 * `/jobs/3` are names from code. Empty when it was given no words.
 */
export function saidBy(values: Part["values"], controls: Record<string, Control> | undefined): string {
  const given = new Map(values.map(({ name, value }) => [name, value]));
  for (const name of NAMING) {
    const value = given.get(name);
    const control = controls?.[name];
    // One of a few choices is a name from code, and reads as words: an icon named `circle-check` says "Circle check".
    if (typeof value === "string" && value.trim()) return oneLine(control?.type === "select" && control.options.includes(value) ? words(value) : value);
    if (typeof value === "number") return String(value);
  }
  for (const { name, value } of values) {
    if (typeof value !== "string" || name === "children" || NAMING.includes(name) || name.startsWith("data-")) continue;
    const control = controls?.[name];
    const text = value.trim();
    if (text && (control ? control.type === "text" : /\s/.test(text) || !CODE.test(text))) return oneLine(text);
  }
  const between = given.get("children");
  return typeof between === "string" ? oneLine(between) : "";
}

/** What something says, cut to one line. */
export function oneLine(text: string): string {
  const line = text.replaceAll(/\s+/g, " ").trim();
  return line.length > MOST_SAID ? `${line.slice(0, MOST_SAID - 1).trimEnd()}…` : line;
}
