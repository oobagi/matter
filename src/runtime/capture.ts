/**
 * Reads what the project's React drew for a page, for the export. A
 * definition's `render` returns React elements: the project's components,
 * with their props and children. Those are the page, so they are read as
 * they are, and each component is traced to the module that exports it.
 * Nothing is read from the DOM, which no longer knows a Button from a div.
 */
import { Fragment, isValidElement, Profiler, StrictMode, Suspense, type ReactElement, type ReactNode } from "react";
import type { CapturedPage, ComponentRef, PageNode, PageValue } from "../shared/page-code.ts";
import type { TreeNode } from "../shared/tree.ts";
import { isPlain, nameOf } from "./parts.ts";

export interface CaptureHost {
  /** The component an element of Matter's own stands for: one that something holds. */
  held(element: ReactElement): TreeNode | undefined;
  /** What that component drew last, or why it drew nothing. */
  drawn(node: TreeNode): { node: ReactNode } | { problem: string };
  /** The style Matter gave it for its size, as CSS declarations, when it set one. */
  sized?(node: TreeNode): Record<string, string> | undefined;
}

/**
 * A size Matter set is a style, and a component cannot be handed one it has
 * no prop for. So in the code it is on an element around the component,
 * which the component fills.
 */
function sizeStyle(declarations: Record<string, string>): PageValue {
  const entries: [string, PageValue][] = [["display", { kind: "literal", value: "grid" }]];
  for (const [name, value] of Object.entries(declarations)) {
    // An element of its own has no size to be put back to.
    if (value === "auto" && name !== "flex-basis") continue;
    const pixels = /^(\d+(?:\.\d+)?)px$/.exec(value);
    entries.push([name.replaceAll(/-([a-z])/g, (_, letter: string) => letter.toUpperCase()), { kind: "literal", value: pixels ? Number(pixels[1]) : /^\d+$/.test(value) ? Number(value) : value }]);
  }
  return { kind: "object", entries };
}

/** Parts of React that draw their children and nothing else. */
const SEE_THROUGH = new Set<unknown>([Fragment, StrictMode, Suspense, Profiler]);
/** How far into a prop's value is read before giving up, so a value that holds itself ends. */
const DEEPEST = 8;
/** An export with more members than this is data, not a family of components. */
const MOST_MEMBERS = 200;

type Props = Record<string, unknown>;

/** A function, or one of React's wrappers around one: `memo`, `forwardRef`, a context. */
function isComponent(value: unknown): boolean {
  if (typeof value === "function") return true;
  return typeof value === "object" && value !== null && "$$typeof" in value && !isValidElement(value);
}

function keysOf(value: object): string[] {
  try {
    return Object.keys(value);
  } catch {
    return [];
  }
}

/** A member of a module or of an export. Reading one can throw, when two modules import each other. */
function memberOf(holder: object, key: string): unknown {
  try {
    return (holder as Props)[key];
  } catch {
    return undefined;
  }
}

interface Index {
  byIdentity: Map<unknown, ComponentRef>;
  byName: Map<string, ComponentRef>;
}

/**
 * Every component the modules export, by itself and by name. The modules
 * come nearest the definitions first, so a component is imported from where
 * the definitions import it. A component is found by name only when it is no
 * longer the one that was exported, which a hot update can do.
 */
function indexOf(modules: readonly Record<string, unknown>[]): Index {
  const byIdentity = new Map<unknown, ComponentRef>();
  const byName = new Map<string, ComponentRef>();
  modules.forEach((module, at) => {
    for (const key of keysOf(module)) {
      const value = memberOf(module, key);
      if (!isComponent(value)) continue;
      const own = nameOf(value);
      const ref: ComponentRef = { name: key === "default" ? own || "Component" : key, module: at, export: key };
      const known = byIdentity.get(value);
      // One thing under several names, as an icon is: the name it gives itself is the one to write.
      if (!known || (known.module === at && key === own)) byIdentity.set(value, ref);
      if (!byName.has(ref.name)) byName.set(ref.name, ref);
    }
  });
  // Then what hangs off an export, such as `Menu.Item`. An export of its own always wins.
  modules.forEach((module, at) => {
    for (const key of keysOf(module)) {
      const value = memberOf(module, key);
      if ((typeof value !== "function" && typeof value !== "object") || value === null || isValidElement(value) || Array.isArray(value)) continue;
      const members = keysOf(value);
      if (members.length > MOST_MEMBERS) continue;
      for (const member of members) {
        if (!/^[A-Z]/.test(member)) continue;
        const inner = memberOf(value, member);
        if (!isComponent(inner) || byIdentity.has(inner)) continue;
        const base = key === "default" ? nameOf(value) || "Component" : key;
        byIdentity.set(inner, { name: `${base}.${member}`, module: at, export: key, member });
      }
    }
  });
  return { byIdentity, byName };
}

/** True for what React draws: words, numbers, elements, and lists of them. */
function isNode(value: unknown): boolean {
  if (value === null || value === undefined || typeof value === "boolean" || typeof value === "string" || typeof value === "number" || typeof value === "bigint") return true;
  if (Array.isArray(value)) return value.every(isNode);
  return isValidElement(value);
}

/** What `nodes` draw, as the project's own components with their props and children. */
export function capture(nodes: readonly TreeNode[], modules: readonly Record<string, unknown>[], host: CaptureHost): CapturedPage {
  const index = indexOf(modules);
  const problems: string[] = [];
  /** The components being read, so one that holds itself ends. */
  const open = new Set<string>();

  const refOf = (type: unknown): ComponentRef => {
    const found = index.byIdentity.get(type);
    if (found) return found;
    const name = nameOf(type);
    return (name && index.byName.get(name)) || { name: name || "Component" };
  };

  const push = (out: PageNode[], node: PageNode) => {
    const last = out.at(-1);
    // Words side by side are one piece of text, as they were typed.
    if (node.kind === "text" && last?.kind === "text") last.text += node.text;
    else out.push(node);
  };

  const held = (node: TreeNode, out: PageNode[]) => {
    if (open.has(node.id)) return;
    open.add(node.id);
    const drawn = host.drawn(node);
    const style = host.sized?.(node);
    if ("problem" in drawn) problems.push(drawn.problem);
    else if (style && Object.keys(style).length > 0) {
      const inner: PageNode[] = [];
      read(drawn.node, inner, false);
      out.push({ kind: "element", tag: "div", props: [["style", sizeStyle(style)]], children: inner });
    } else read(drawn.node, out, false);
    open.delete(node.id);
  };

  function read(value: unknown, out: PageNode[], keyed: boolean): void {
    if (value === null || value === undefined || typeof value === "boolean") return;
    if (typeof value === "string" || typeof value === "number" || typeof value === "bigint") return push(out, { kind: "text", text: String(value) });
    if (Array.isArray(value)) {
      for (const item of value) read(item, out, keyed);
      return;
    }
    if (!isValidElement(value)) return;
    const element = value as ReactElement<Props>;
    const inside = host.held(element);
    if (inside) return held(inside, out);
    if (SEE_THROUGH.has(element.type)) return read(element.props.children, out, false);

    const props: [string, PageValue][] = [];
    const children: PageNode[] = [];
    for (const [name, given] of Object.entries(element.props)) {
      if (given === undefined || name === "ref") continue;
      if (name === "children" && isNode(given)) read(given, children, false);
      else props.push([name, valueOf(given, 0)]);
    }
    push(out, { kind: "element", tag: typeof element.type === "string" ? element.type : refOf(element.type), ...(keyed && element.key !== null ? { key: element.key } : {}), props, children });
  }

  function valueOf(value: unknown, depth: number): PageValue {
    if (value === null || value === undefined || typeof value === "string" || typeof value === "number" || typeof value === "boolean") return { kind: "literal", value };
    if (typeof value === "bigint") return { kind: "code", code: `${value}n` };
    if (typeof value === "symbol") return { kind: "other", what: "a symbol" };
    if (depth > DEEPEST) return { kind: "other", what: "a value that goes too deep" };
    if (isValidElement(value)) {
      const drew: PageNode[] = [];
      read(value, drew, false);
      return { kind: "nodes", nodes: drew };
    }
    if (isComponent(value)) {
      // A function is only a component here when it is exported under a component's name: a helper such as `noop` is a handler.
      const found = index.byIdentity.get(value);
      if (found && /^[A-Z]/.test(found.member ?? found.export ?? "") && (found.export !== "default" || found.member !== undefined || /^[A-Z]/.test(found.name))) return { kind: "component", ref: found };
      const name = nameOf(value);
      const named = /^[A-Z]/.test(name) ? index.byName.get(name) : undefined;
      if (named) return { kind: "component", ref: named };
      return typeof value === "function" ? { kind: "function" } : { kind: "other", what: "a part of React" };
    }
    if (Array.isArray(value)) {
      // What was put in a slot is handed over as a list, and written as the components themselves.
      if (value.length > 0 && value.every((item) => isValidElement(item) && host.held(item))) {
        const drew: PageNode[] = [];
        read(value, drew, false);
        return { kind: "nodes", nodes: drew };
      }
      return {
        kind: "list",
        items: value.map((item): PageValue => {
          if (!isValidElement(item)) return valueOf(item, depth + 1);
          const drew: PageNode[] = [];
          read(item, drew, true);
          return { kind: "nodes", nodes: drew };
        }),
      };
    }
    const object = value as object;
    if (object instanceof Date) return Number.isNaN(object.getTime()) ? { kind: "code", code: "new Date(NaN)" } : { kind: "code", code: `new Date(${JSON.stringify(object.toISOString())})` };
    if (object instanceof RegExp) return { kind: "code", code: String(object) };
    if (!isPlain(object)) return { kind: "other", what: `a ${nameOf(object.constructor) || "thing"} of its own kind` };
    return { kind: "object", entries: keysOf(object).flatMap((key): [string, PageValue][] => (memberOf(object, key) === undefined ? [] : [[key, valueOf(memberOf(object, key), depth + 1)]])) };
  }

  const out: PageNode[] = [];
  for (const node of nodes) held(node, out);
  return { nodes: out, problems };
}
