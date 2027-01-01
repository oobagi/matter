/**
 * A page as a React file. The project's React says what each component on
 * the page drew: which of the project's own components, with which props and
 * children. That is written out here as the code someone would have typed,
 * with an import for every component from the module that exports it.
 * Nothing of Matter's is in the file. See "A page as code" in docs/components.md.
 */

/** A component in what was drawn, and where it comes from when a module of the project exports it. */
export interface ComponentRef {
  /** What it is called: its export when one was found, or else the name React knows it by. */
  name: string;
  /** Which of the modules exports it, by its place in the list. Missing when none does. */
  module?: number;
  /** The export it is, or the export it hangs off: `default`, or a name. */
  export?: string;
  /** The rest of the way, for a component that is a member of an export: `Item` in `Menu.Item`. */
  member?: string;
}

/** One thing a component drew. Fragments are gone by now: what was in one is in its place. */
export type PageNode = { kind: "text"; text: string } | { kind: "element"; tag: string | ComponentRef; key?: string; props: [name: string, value: PageValue][]; children: PageNode[] };

/** The value of a prop. */
export type PageValue =
  | { kind: "literal"; value: string | number | boolean | null | undefined }
  /** Something to draw: a component, some words, or several of either. */
  | { kind: "nodes"; nodes: PageNode[] }
  | { kind: "list"; items: PageValue[] }
  | { kind: "object"; entries: [name: string, value: PageValue][] }
  /** A handler. What it did on the board is not something a file can say, so it is written empty. */
  | { kind: "function" }
  /** A component handed over as itself, as an icon often is. */
  | { kind: "component"; ref: ComponentRef }
  /** A plain piece of code that stands for the value, such as `new Date("2026-01-01")`. */
  | { kind: "code"; code: string }
  /** Something that cannot be written down. `what` names it in a few words. */
  | { kind: "other"; what: string };

/** A module of the project a component may be imported from. */
export interface PageSource {
  /** What an import of it says: `@/ui/Button`, `../ui/Button`, `lucide-react`. */
  from: string;
  /** True when `from` is a path from the folder the file is written for, and so moves with the file. */
  relative?: boolean;
}

export interface PageInput {
  /** The frame's name. */
  title: string;
  nodes: readonly PageNode[];
  sources: readonly PageSource[];
  /** The folder relative imports are written from, as the project names it. Empty for the project's own folder. */
  folder?: string;
  /** What could not be drawn, and so is not in the file. */
  problems?: readonly string[];
}

/** What the project's React says a page drew. */
export interface CapturedPage {
  nodes: PageNode[];
  /** What could not be drawn, and so is not among them. */
  problems: string[];
}

export interface PageCode {
  /** The component's name, which is also the file's: `Inbox` for `Inbox.tsx`. */
  name: string;
  code: string;
}

/** As wide as a line gets before it is broken. */
const WIDTH = 100;
const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const RESERVED = new Set(["break", "case", "catch", "class", "const", "continue", "debugger", "default", "delete", "do", "else", "enum", "export", "extends", "false", "finally", "for", "function", "if", "import", "in", "instanceof", "new", "null", "return", "super", "switch", "this", "throw", "true", "try", "typeof", "var", "void", "while", "with", "yield", "let", "static", "await"]);

/** A name a component can go by in code, made from any words: "inbox, new" becomes `InboxNew`. */
export function componentName(words: string, fallback = "Page"): string {
  const parts = words.normalize("NFKD").match(/[A-Za-z0-9]+/g) ?? [];
  const name = parts.map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join("");
  if (!name) return fallback;
  return /^[0-9]/.test(name) ? `${fallback}${name}` : name;
}

function indent(lines: readonly string[]): string[] {
  return lines.map((line) => (line ? `  ${line}` : line));
}

/** True when the lines are one line that fits in what is left of the row. */
function fits(lines: readonly string[], room: number): boolean {
  return lines.length === 1 && (lines[0] as string).length <= room;
}

/** Words that can sit between two tags as they are. Anything JSX would read differently is written as a string instead. */
function plainText(text: string): boolean {
  return text !== "" && text === text.trim() && !/[{}<>&\n\r\t\\]|\s{2}/.test(text);
}

/** A string that can sit in double quotes as an attribute. JSX reads `&` there as the start of an entity. */
function plainAttribute(text: string): boolean {
  return !/["&\n\r\t\\{}]/.test(text);
}

interface Local {
  /** What the file calls it. */
  name: string;
  module: number;
  export: string;
}

class Writer {
  /** One for every export that is imported, by module and export. */
  readonly locals = new Map<string, Local>();
  readonly taken = new Set<string>();
  /** Components no module exports, by the name they are written with. */
  readonly unknown = new Set<string>();
  /** Values that could not be written, each said once. */
  readonly lost = new Set<string>();

  private readonly sources: readonly PageSource[];

  constructor(sources: readonly PageSource[]) {
    this.sources = sources;
  }

  private claim(wanted: string): string {
    const base = IDENTIFIER.test(wanted) && !RESERVED.has(wanted) ? wanted : componentName(wanted, "Component");
    let name = base;
    for (let count = 2; this.taken.has(name); count += 1) name = `${base}${count}`;
    this.taken.add(name);
    return name;
  }

  /** The name to write a component with, importing it on the way. */
  tag(ref: ComponentRef): string {
    if (ref.module === undefined || ref.export === undefined || !this.sources[ref.module]) {
      const name = componentName(ref.name, "Component");
      this.unknown.add(name);
      return name;
    }
    const key = `${ref.module}\u0000${ref.export}`;
    let local = this.locals.get(key);
    if (!local) {
      const wanted = ref.export === "default" ? (ref.member === undefined ? ref.name : componentName((this.sources[ref.module] as PageSource).from.split("/").at(-1) ?? "", "Component")) : ref.export;
      // A tag that starts small is read as HTML, so a component written as a tag is given a name that does not.
      local = { name: this.claim(ref.member === undefined && !/^[A-Z_$]/.test(wanted) ? componentName(wanted, "Component") : wanted), module: ref.module, export: ref.export };
      this.locals.set(key, local);
    }
    return ref.member === undefined ? local.name : `${local.name}.${ref.member}`;
  }

  /** A value as an expression, as it goes between braces. */
  value(value: PageValue, room: number, where: string): string[] {
    switch (value.kind) {
      case "literal":
        return [typeof value.value === "string" ? JSON.stringify(value.value) : Object.is(value.value, -0) ? "-0" : String(value.value)];
      case "function":
        return ["() => {}"];
      case "component":
        return [this.tag(value.ref)];
      case "code":
        return [value.code];
      case "other":
        this.lost.add(`${where} (${value.what})`);
        return ["undefined"];
      case "nodes": {
        const only = value.nodes.length === 1 ? value.nodes[0] : undefined;
        if (value.nodes.length === 0) return ["null"];
        if (only?.kind === "text") return [JSON.stringify(only.text)];
        if (only) return this.node(only, room);
        return ["<>", ...indent(value.nodes.flatMap((node) => this.node(node, room - 2))), "</>"];
      }
      case "list": {
        if (value.items.length === 0) return ["[]"];
        const items = value.items.map((item) => this.value(item, room - 2, where));
        const flat = `[${items.map((lines) => lines[0]).join(", ")}]`;
        if (items.every((lines) => lines.length === 1) && flat.length <= room) return [flat];
        return ["[", ...indent(items.flatMap((lines) => [...lines.slice(0, -1), `${lines.at(-1) as string},`])), "]"];
      }
      case "object": {
        if (value.entries.length === 0) return ["{}"];
        const entries = value.entries.map(([name, inner]) => {
          const lines = this.value(inner, room - 2, where);
          const key = IDENTIFIER.test(name) ? name : JSON.stringify(name);
          return [`${key}: ${lines[0] as string}`, ...lines.slice(1)];
        });
        const flat = `{ ${entries.map((lines) => lines[0]).join(", ")} }`;
        if (entries.every((lines) => lines.length === 1) && flat.length <= room) return [flat];
        return ["{", ...indent(entries.flatMap((lines) => [...lines.slice(0, -1), `${lines.at(-1) as string},`])), "}"];
      }
    }
  }

  /** One prop as it is written in a tag. Nothing, for a prop that was not given. */
  private attribute(name: string, value: PageValue, room: number, where: string): string[] {
    if (value.kind === "literal") {
      if (value.value === undefined) return [];
      if (value.value === true) return [name];
      if (typeof value.value === "string" && plainAttribute(value.value)) return [`${name}="${value.value}"`];
    }
    const lines = this.value(value, room - 2, `${name} of ${where}`);
    if (lines.length === 1) return [`${name}={${lines[0] as string}}`];
    // A list or an object hugs its braces. Anything else that runs over a line is set in from them.
    const first = lines[0] as string;
    if (first === "[" || first === "{") return [`${name}={${first}`, ...lines.slice(1, -1), `${lines.at(-1) as string}}`];
    return [`${name}={`, ...indent(lines), "}"];
  }

  node(node: PageNode, room: number): string[] {
    if (node.kind === "text") return [plainText(node.text) ? node.text : `{${JSON.stringify(node.text)}}`];
    const tag = typeof node.tag === "string" ? node.tag : this.tag(node.tag);
    const props: [string, PageValue][] = [...(node.key === undefined ? [] : [["key", { kind: "literal", value: node.key }] as [string, PageValue]]), ...node.props];
    const attributes = props.filter(([name]) => /^[A-Za-z_$][\w$:.-]*$/.test(name)).map(([name, value]) => this.attribute(name, value, room - 2, tag));
    for (const [name] of props) if (!/^[A-Za-z_$][\w$:.-]*$/.test(name)) this.lost.add(`${JSON.stringify(name)} of ${tag} (not a name a prop can have in JSX)`);
    const given = attributes.filter((lines) => lines.length > 0);
    const inline = given.every((lines) => lines.length === 1) ? [tag, ...given.map((lines) => lines[0] as string)].join(" ") : undefined;
    const end = node.children.length === 0 ? " />" : ">";

    let open: string[];
    if (inline !== undefined && inline.length + end.length + 1 <= room) open = [`<${inline}${end}`];
    else open = [`<${tag}`, ...indent(given.flat()), end.trim()];
    if (node.children.length === 0) return open;

    const close = `</${tag}>`;
    const only = node.children.length === 1 ? node.children[0] : undefined;
    if (only?.kind === "text" && open.length === 1) {
      const text = this.node(only, room);
      const line = `${open[0] as string}${text[0] as string}${close}`;
      if (fits([line], room)) return [line];
    }
    return [...open, ...indent(node.children.flatMap((child) => this.node(child, room - 2))), close];
  }
}

/** Several things, as a sentence would list them: "a", "a and b", "a, b and c". */
function listed(parts: readonly string[]): string {
  if (parts.length < 2) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts.at(-1) as string}`;
}

/** The file for a page: its imports, and one component that draws what the page holds. */
export function pageCode(input: PageInput): PageCode {
  const name = componentName(input.title);
  const writer = new Writer(input.sources);
  // The page's own name is taken first, so nothing it imports can be called the same.
  writer.taken.add(name);

  const room = WIDTH - 4;
  let body: string[];
  if (input.nodes.length === 0) body = ["return null;"];
  else {
    const drawn = writer.value({ kind: "nodes", nodes: [...input.nodes] }, room, name);
    body = drawn.length === 1 ? [`return ${drawn[0] as string};`] : ["return (", ...indent(drawn), ");"];
  }

  const byModule = new Map<number, Local[]>();
  for (const local of writer.locals.values()) byModule.set(local.module, [...(byModule.get(local.module) ?? []), local]);
  const imports = [...byModule]
    .map(([module, locals]) => {
      const from = (input.sources[module] as PageSource).from;
      const main = locals.find((local) => local.export === "default");
      const named = locals
        .filter((local) => local.export !== "default")
        .toSorted((a, b) => a.export.localeCompare(b.export))
        .map((local) => (local.name === local.export ? local.name : `${local.export} as ${local.name}`));
      const what = [...(main ? [main.name] : []), ...(named.length > 0 ? [`{ ${named.join(", ")} }`] : [])].join(", ");
      return { from, line: `import ${what} from ${JSON.stringify(from)};` };
    })
    .toSorted((a, b) => a.from.localeCompare(b.from));

  const moves = [...byModule.keys()].some((module) => input.sources[module]?.relative);
  const header = [
    `// ${input.title.trim() || name}, a page built in Matter.`,
    ...(moves ? [`// Imports are written for a file in ${input.folder ? input.folder : "the project's own folder"}.`] : []),
    "// Handlers are empty, and every value is fixed at what the board showed.",
    "// Not in this file: links between frames, the theme, and the frame's size.",
    ...(writer.unknown.size > 0 ? [`// Not imported, because no module of the project exports ${writer.unknown.size === 1 ? "it" : "them"}: ${listed([...writer.unknown])}.`] : []),
    ...(writer.lost.size > 0 ? [`// Left out, because code cannot say ${writer.lost.size === 1 ? "it" : "them"}: ${listed([...writer.lost])}.`] : []),
    ...(input.problems ?? []).map((problem) => `// ${problem}`),
  ];

  const lines = [...header, "", ...imports.map((entry) => entry.line), ...(imports.length > 0 ? [""] : []), `export function ${name}() {`, ...indent(body), "}"];
  return { name, code: `${lines.join("\n")}\n` };
}
