/**
 * What a file's components can be told, read from the file itself. A project
 * writes its components once, with their props and the values those start
 * at, and Matter reads that: nothing is written a second time for it. Only
 * what the file itself says is read. A type that comes from another file is
 * not followed, and a prop with such a type has a control only when the
 * value it starts at says what it is.
 */
import type { Control } from "../shared/definitions.ts";
import { words } from "../shared/words.ts";

/** A node of the tree a parser makes of a file. Only the few shapes read here are looked at. */
interface Node {
  type: string;
  [key: string]: unknown;
}

/** One component a file exports, and what it can be told. */
export interface FoundComponent {
  /** The name it is exported by: `default`, or its own. */
  exported: string;
  /** What it is called in the file, when it has a name there. */
  name?: string;
  controls: Record<string, Control>;
  /** What a prop that has no control starts at, when it must be given something: a list. */
  given?: Record<string, unknown>;
}

/** What a list of words starts as, so a menu or a select has something in it. */
const SAMPLE_WORDS: readonly string[] = ["One", "Two", "Three"];

/** What a prop's type comes to, as far as a control goes. */
type Kind = { kind: "text" | "number" | "toggle" | "node" | "handler" | "unknown" } | { kind: "select"; options: string[] };

/** How far a name is followed to another name. Nothing a person wrote goes deeper. */
const DEEPEST = 8;
/** Types that hand their first argument on with the same props, or fewer. */
const PASSES = new Set(["Partial", "Required", "Readonly", "Omit", "Pick", "PropsWithChildren", "PropsWithoutRef", "PropsWithRef"]);
/** Types that are something to draw. */
const NODES = new Set(["ReactNode", "ReactElement", "ReactChild", "Element"]);

const isNode = (value: unknown): value is Node => typeof value === "object" && value !== null && typeof (value as Node).type === "string";
const list = (value: unknown): Node[] => (Array.isArray(value) ? value.filter(isNode) : []);
const nameOf = (value: unknown): string | undefined => (isNode(value) && value.type === "Identifier" && typeof value.name === "string" ? value.name : undefined);

/** The value past anything that only says what type it is. */
function plain(node: unknown): Node | undefined {
  let at = isNode(node) ? node : undefined;
  for (let steps = 0; at && steps < DEEPEST && (at.type === "TSAsExpression" || at.type === "TSSatisfiesExpression" || at.type === "ParenthesizedExpression" || at.type === "TSNonNullExpression"); steps += 1) at = isNode(at.expression) ? at.expression : undefined;
  return at;
}

/** A value written out in the file: words, a number, or yes or no. */
function literal(node: unknown): string | number | boolean | undefined {
  const value = plain(node);
  if (!value) return undefined;
  if (value.type === "Literal" && (typeof value.value === "string" || typeof value.value === "number" || typeof value.value === "boolean")) return value.value;
  if (value.type === "TemplateLiteral" && list(value.expressions).length === 0) return list(value.quasis).map((part) => (part.value as { cooked?: string } | undefined)?.cooked ?? "").join("");
  if (value.type === "UnaryExpression" && value.operator === "-") {
    const inner = literal(value.argument);
    return typeof inner === "number" ? -inner : undefined;
  }
  return undefined;
}

/** The last name of a type that is referred to: `ReactNode` of `React.ReactNode`. */
function typeName(node: unknown): string | undefined {
  if (!isNode(node)) return undefined;
  return node.type === "TSQualifiedName" ? nameOf(node.right) : nameOf(node);
}

const typeArguments = (node: Node): Node[] => list((node.typeArguments as Node | undefined)?.params ?? (node.typeParameters as Node | undefined)?.params);
const annotated = (node: unknown): Node | undefined => (isNode(node) && isNode(node.typeAnnotation) && isNode(node.typeAnnotation.typeAnnotation) ? node.typeAnnotation.typeAnnotation : undefined);

/**
 * Read the components a file exports. `program` is the file as a parser read
 * it, with its types kept (`parseAst` of Vite, with `lang` set). A file that
 * is not what is expected has no components, and nothing is thrown.
 */
export function readComponents(program: unknown): FoundComponent[] {
  if (!isNode(program)) return [];
  const types = new Map<string, Node>();
  const values = new Map<string, Node>();
  const exports: { exported: string; local?: string; node?: Node }[] = [];

  const declare = (node: unknown, exported?: "named" | "default") => {
    if (!isNode(node)) return;
    if (node.type === "TSInterfaceDeclaration" || node.type === "TSTypeAliasDeclaration") {
      const name = nameOf(node.id);
      if (name) types.set(name, node);
    } else if (node.type === "FunctionDeclaration" || node.type === "ClassDeclaration") {
      const name = nameOf(node.id);
      if (name) values.set(name, node);
      if (exported) exports.push({ exported: exported === "default" ? "default" : (name as string), ...(name ? { local: name } : {}), node });
    } else if (node.type === "VariableDeclaration") {
      for (const declarator of list(node.declarations)) {
        const name = nameOf(declarator.id);
        if (!name) continue;
        values.set(name, declarator);
        if (exported) exports.push({ exported: name, local: name, node: declarator });
      }
    } else if (exported === "default") {
      const local = nameOf(node);
      exports.push({ exported: "default", ...(local ? { local } : { node }) });
    }
  };

  for (const statement of list(program.body)) {
    if (statement.type === "ExportNamedDeclaration") {
      if (isNode(statement.declaration)) declare(statement.declaration, "named");
      else if (!statement.source) for (const specifier of list(statement.specifiers)) exports.push({ exported: nameOf(specifier.exported) ?? String((specifier.exported as Node | undefined)?.value ?? ""), ...(nameOf(specifier.local) ? { local: nameOf(specifier.local) as string } : {}) });
    } else if (statement.type === "ExportDefaultDeclaration") declare(statement.declaration, "default");
    else declare(statement);
  }

  /** The members a type says its props are: name to whether it may be left out, and its type. */
  const membersOf = (type: Node | undefined, depth = 0): Map<string, { optional: boolean; type?: Node }> => {
    const members = new Map<string, { optional: boolean; type?: Node }>();
    if (!type || depth > DEEPEST) return members;
    const add = (from: Map<string, { optional: boolean; type?: Node }>) => {
      for (const [name, member] of from) members.set(name, member);
    };
    const own = (signatures: Node[]) => {
      for (const member of signatures) {
        if (member.type !== "TSPropertySignature" && member.type !== "TSMethodSignature") continue;
        const name = nameOf(member.key) ?? (typeof (member.key as Node | undefined)?.value === "string" ? ((member.key as Node).value as string) : undefined);
        if (!name) continue;
        const of = member.type === "TSMethodSignature" ? ({ type: "TSFunctionType" } as Node) : annotated(member);
        members.set(name, { optional: member.optional === true, ...(of ? { type: of } : {}) });
      }
    };
    if (type.type === "TSTypeLiteral") own(list(type.members));
    else if (type.type === "TSIntersectionType") for (const part of list(type.types)) add(membersOf(part, depth + 1));
    else if (type.type === "TSInterfaceDeclaration") {
      for (const parent of list(type.extends)) add(membersOf({ type: "TSTypeReference", typeName: parent.expression, typeArguments: parent.typeArguments } as Node, depth + 1));
      own(list((type.body as Node | undefined)?.body));
    } else if (type.type === "TSTypeAliasDeclaration") add(membersOf(isNode(type.typeAnnotation) ? type.typeAnnotation : undefined, depth + 1));
    else if (type.type === "TSTypeReference") {
      const name = typeName(type.typeName);
      const found = name ? types.get(name) : undefined;
      if (found) add(membersOf(found, depth + 1));
      else if (name && PASSES.has(name)) {
        add(membersOf(typeArguments(type)[0], depth + 1));
        if (name === "PropsWithChildren") members.set("children", { optional: true, type: { type: "TSTypeReference", typeName: { type: "Identifier", name: "ReactNode" } } });
      }
    }
    return members;
  };

  /** The names of an object written out in the file, or the words of a list of them. */
  const namesIn = (name: string | undefined, as: "keys" | "items"): string[] | undefined => {
    const declarator = name ? values.get(name) : undefined;
    const value = plain(declarator?.type === "VariableDeclarator" ? declarator.init : undefined);
    if (as === "keys" && value?.type === "ObjectExpression") {
      const keys = list(value.properties).map((property) => (property.type === "Property" && property.computed !== true ? (nameOf(property.key) ?? literal(property.key)) : undefined));
      return keys.every((key): key is string => typeof key === "string") && keys.length > 0 ? keys : undefined;
    }
    if (as === "items" && value?.type === "ArrayExpression") {
      const items = (Array.isArray(value.elements) ? value.elements : []).map(literal);
      return items.every((item): item is string => typeof item === "string") && items.length > 0 ? items : undefined;
    }
    return undefined;
  };

  const kindOf = (type: Node | undefined, depth = 0): Kind => {
    const unknown: Kind = { kind: "unknown" };
    if (!type || depth > DEEPEST) return unknown;
    switch (type.type) {
      case "TSStringKeyword":
        return { kind: "text" };
      case "TSNumberKeyword":
        return { kind: "number" };
      case "TSBooleanKeyword":
        return { kind: "toggle" };
      case "TSFunctionType":
        return { kind: "handler" };
      case "TSParenthesizedType":
        return kindOf(isNode(type.typeAnnotation) ? type.typeAnnotation : undefined, depth + 1);
      case "TSLiteralType": {
        const value = literal(type.literal);
        return typeof value === "string" ? { kind: "select", options: [value] } : typeof value === "boolean" ? { kind: "toggle" } : typeof value === "number" ? { kind: "number" } : unknown;
      }
      case "TSUnionType": {
        const parts = list(type.types)
          .filter((part) => part.type !== "TSUndefinedKeyword" && part.type !== "TSNullKeyword")
          .map((part) => kindOf(part, depth + 1));
        if (parts.length === 0) return unknown;
        if (parts.every((part) => part.kind === "select")) return { kind: "select", options: [...new Set(parts.flatMap((part) => (part.kind === "select" ? part.options : [])))] };
        const kinds = new Set(parts.map((part) => part.kind));
        if (kinds.size === 1) return parts[0] as Kind;
        // Words or one of a few names is words. Anything or something to draw is something to draw.
        if (kinds.has("node")) return { kind: "node" };
        if (kinds.has("text") && [...kinds].every((kind) => kind === "text" || kind === "select" || kind === "number")) return { kind: "text" };
        return unknown;
      }
      case "TSTypeOperator": {
        const query = isNode(type.typeAnnotation) ? type.typeAnnotation : undefined;
        const options = type.operator === "keyof" && query?.type === "TSTypeQuery" ? namesIn(nameOf(query.exprName), "keys") : undefined;
        return options ? { kind: "select", options } : unknown;
      }
      case "TSIndexedAccessType": {
        let of = isNode(type.objectType) ? type.objectType : undefined;
        if (of?.type === "TSParenthesizedType") of = isNode(of.typeAnnotation) ? of.typeAnnotation : undefined;
        const options = of?.type === "TSTypeQuery" && (type.indexType as Node | undefined)?.type === "TSNumberKeyword" ? namesIn(nameOf(of.exprName), "items") : undefined;
        return options ? { kind: "select", options } : unknown;
      }
      case "TSTypeReference": {
        const name = typeName(type.typeName);
        if (!name) return unknown;
        if (NODES.has(name)) return { kind: "node" };
        const found = types.get(name);
        return found?.type === "TSTypeAliasDeclaration" ? kindOf(isNode(found.typeAnnotation) ? found.typeAnnotation : undefined, depth + 1) : unknown;
      }
      default:
        return unknown;
    }
  };

  /** What a prop that is a list starts as: a few words for a list of words, and an empty list for any other. Nothing for what is no list. */
  const listOf = (type: Node | undefined, depth = 0): unknown[] | undefined => {
    if (!type || depth > DEEPEST) return undefined;
    const inner = (of: unknown): unknown[] => (isNode(of) && of.type === "TSStringKeyword" ? [...SAMPLE_WORDS] : []);
    if (type.type === "TSArrayType") return inner(type.elementType);
    if (type.type === "TSParenthesizedType" || (type.type === "TSTypeOperator" && type.operator === "readonly")) return listOf(isNode(type.typeAnnotation) ? type.typeAnnotation : undefined, depth + 1);
    if (type.type !== "TSTypeReference") return undefined;
    const name = typeName(type.typeName);
    if (name === "Array" || name === "ReadonlyArray") return inner(typeArguments(type)[0]);
    const found = name ? types.get(name) : undefined;
    return found?.type === "TSTypeAliasDeclaration" ? listOf(isNode(found.typeAnnotation) ? found.typeAnnotation : undefined, depth + 1) : undefined;
  };

  /** The function that is the component, past `memo` and `forwardRef`, with the type of its props when that is said beside it. */
  const functionOf = (node: Node | undefined, depth = 0): { fn: Node; props?: Node } | undefined => {
    const at = plain(node);
    if (!at || depth > DEEPEST) return undefined;
    if (at.type === "FunctionDeclaration" || at.type === "FunctionExpression" || at.type === "ArrowFunctionExpression") return { fn: at };
    if (at.type === "VariableDeclarator") {
      const inner = functionOf(isNode(at.init) ? at.init : undefined, depth + 1);
      // `const Button: FC<ButtonProps> = ...`
      const said = annotated(at.id);
      const props = said?.type === "TSTypeReference" ? typeArguments(said)[0] : undefined;
      return inner && props && !inner.props ? { ...inner, props } : inner;
    }
    if (at.type === "CallExpression") {
      const inner = functionOf(list(at.arguments)[0], depth + 1);
      const given = typeArguments(at);
      // `forwardRef<Ref, Props>` says the props second, and `memo<Props>` first.
      const props = given.length > 1 ? given[1] : given[0];
      return inner && props && !inner.props ? { ...inner, props } : inner;
    }
    const name = nameOf(at);
    return name ? functionOf(values.get(name), depth + 1) : undefined;
  };

  const found: FoundComponent[] = [];
  const taken = new Set<string>();
  for (const { exported, local, node } of exports) {
    if (exported === "" || taken.has(exported) || !(exported === "default" || /^[A-Z]/.test(exported))) continue;
    const component = functionOf(node ?? (local ? values.get(local) : undefined));
    if (!component) continue;
    taken.add(exported);
    const name = local ?? nameOf(component.fn.id);
    const param = list(component.fn.params)[0];
    const said = membersOf(annotated(param) ?? component.props);
    const starts = new Map<string, string | number | boolean | undefined>();
    const defaulted = new Set<string>();
    if (param?.type === "ObjectPattern") {
      for (const property of list(param.properties)) {
        const key = property.type === "Property" ? (nameOf(property.key) ?? literal(property.key)) : undefined;
        if (typeof key !== "string") continue;
        const value = isNode(property.value) ? property.value : undefined;
        starts.set(key, value?.type === "AssignmentPattern" ? literal(value.right) : undefined);
        if (value?.type === "AssignmentPattern") defaulted.add(key);
      }
    }
    const controls: Record<string, Control> = {};
    const given: Record<string, unknown> = {};
    for (const prop of new Set([...starts.keys(), ...said.keys()])) {
      const member = said.get(prop);
      const control = controlFor(prop, kindOf(member?.type), starts.get(prop), member ? member.optional : true, name ?? exported);
      if (control) controls[prop] = control;
      // A list that must be given is given one, so the component has something to go through.
      const items = control || !member || member.optional || defaulted.has(prop) ? undefined : listOf(member.type);
      if (items) given[prop] = items;
    }
    found.push({ exported, ...(name ? { name } : {}), controls, ...(Object.keys(given).length > 0 ? { given } : {}) });
  }
  return found;
}

/**
 * The control for one prop, or nothing when it is not one to play with: a
 * handler, a thing to draw that is not the children, or a type that could
 * not be read and starts at nothing. Words that may be left out start
 * empty, and are left out while they are. Words that must be there start as
 * the prop's own name, so the component shows something.
 */
function controlFor(prop: string, type: Kind, start: string | number | boolean | undefined, optional: boolean, component: string): Control | undefined {
  if (type.kind === "handler" || /^on[A-Z]/.test(prop)) return undefined;
  if (type.kind === "node") return prop === "children" ? { type: "text", value: typeof start === "string" ? start : words(component) } : undefined;
  if (type.kind === "select") {
    if (type.options.length < 2) return undefined;
    return { type: "select", options: type.options, value: typeof start === "string" && type.options.includes(start) ? start : (type.options[0] as string) };
  }
  if (type.kind === "toggle" || (type.kind === "unknown" && typeof start === "boolean")) return { type: "toggle", value: start === true };
  if (type.kind === "number" || (type.kind === "unknown" && typeof start === "number")) return typeof start === "number" ? { type: "number", value: start } : optional ? undefined : { type: "number", value: 0 };
  if (type.kind === "text" || (type.kind === "unknown" && typeof start === "string")) return { type: "text", value: typeof start === "string" ? start : optional ? "" : words(prop) };
  return undefined;
}
