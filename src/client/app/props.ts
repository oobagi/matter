/**
 * Reading a definition's props. Each is a name and a line written for
 * people: `"primary | secondary: which kind it is"`. This file finds the
 * type in that line, the default if it gives one, and what is left to say,
 * and cuts the type into pieces that can each be shown in their own way.
 * Nothing here is checked against the component: it shows what was written.
 */

export type TokenKind =
  /** A type the language has: `string`, `boolean`, `function`, `null`. */
  | "keyword"
  /** One of the values a prop takes: `primary` in `primary | secondary`. */
  | "value"
  | "number"
  /** A type with a name: `ReactNode`. */
  | "type"
  /** What a function is given, or a key of an object. */
  | "name"
  /** The signs between the rest: `|`, `=>`, brackets, commas. They carry their own spaces. */
  | "mark"
  /** Words in brackets after a value: the `(16)` of `sm (16)`. */
  | "note"
  /** Plain words where a type would be: `icon name`. */
  | "words";

export interface Token {
  kind: TokenKind;
  text: string;
}

export interface Prop {
  name: string;
  /** Written with a `?` after its name. */
  optional: boolean;
  /** The type, in pieces. Empty when the line is only a description. */
  type: readonly Token[];
  /** What it is when left out, written after ` = `. */
  default?: Token;
  about?: string;
}

const OPENS = "({[";
const CLOSES = ")}]";
const KEYWORDS = new Set(["string", "number", "boolean", "function", "void", "null", "undefined", "true", "false", "any", "unknown", "never", "object"]);
const NUMBER = /^-?\d+(?:\.\d+)?$/;
/** A name in the shape types have, two words or more run together: `ReactNode`. One word alone could be a value, `Off`. */
const NAMED = /^[A-Z][a-z0-9]+(?:[A-Z][a-z0-9]*)+$/;
const KNOWN = new Set(["Date", "Element", "Node", "Promise"]);
const NAME = /^(?:\.\.\.)?[\w$]+$/;

const mark = (text: string): Token => ({ kind: "mark", text });

/** Cut `text` at each `sign` that is not inside brackets. */
function splitTop(text: string, sign: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let index = 0; index < text.length; index++) {
    const character = text[index] as string;
    if (OPENS.includes(character)) depth++;
    else if (CLOSES.includes(character)) depth = Math.max(0, depth - 1);
    else if (depth === 0 && text.startsWith(sign, index)) {
      parts.push(text.slice(from, index));
      from = index + sign.length;
      index = from - 1;
    }
  }
  parts.push(text.slice(from));
  return parts;
}

/** Where the bracket opened at `at` closes, or -1 when it never does. */
function closing(text: string, at: number): number {
  let depth = 0;
  for (let index = at; index < text.length; index++) {
    const character = text[index] as string;
    if (OPENS.includes(character)) depth++;
    else if (CLOSES.includes(character) && --depth === 0) return index;
  }
  return -1;
}

function isPlainType(text: string): boolean {
  return KEYWORDS.has(text) || NUMBER.test(text) || NAMED.test(text) || KNOWN.has(text);
}

/** True when `text` is written the way a type is, and not as a few words about the prop. */
function looksLikeType(text: string): boolean {
  const type = text.trim();
  if (type === "") return false;
  if (splitTop(type, "|").length > 1) return true;
  if (type.endsWith("[]")) return looksLikeType(type.slice(0, -2));
  if (type.startsWith("{")) return closing(type, 0) === type.length - 1;
  if (type.startsWith("(")) {
    const end = closing(type, 0);
    return end > 0 && (end === type.length - 1 || type.slice(end + 1).trimStart().startsWith("=>"));
  }
  return isPlainType(type);
}

/** One word or value. In a list of choices, what is not a type is one of the choices. */
function piece(text: string, choice: boolean): Token {
  if (KEYWORDS.has(text)) return { kind: "keyword", text };
  if (NUMBER.test(text)) return { kind: "number", text };
  if (NAMED.test(text) || KNOWN.has(text)) return { kind: "type", text };
  const quoted = /^(["'`])(.*)\1$/.exec(text);
  if (quoted) return { kind: "value", text: quoted[2] as string };
  return { kind: choice ? "value" : "words", text };
}

/** What a function is given, or the keys of an object: names, each with a `?` or a type of its own if it has one. */
function fields(text: string): Token[] {
  return splitTop(text, ",")
    .map((part) => part.trim())
    .filter(Boolean)
    .flatMap((part, index) => [...(index > 0 ? [mark(", ")] : []), ...field(part)]);
}

function field(part: string): Token[] {
  const [head = "", ...rest] = splitTop(part, ":");
  const written = head.trim();
  const optional = written.endsWith("?");
  const name = optional ? written.slice(0, -1) : written;
  if (!NAME.test(name)) return looksLikeType(part) ? typeTokens(part) : [{ kind: "words", text: part }];
  const type = rest.join(":").trim();
  return [{ kind: "name", text: name }, ...(optional ? [mark("?")] : []), ...(type ? [mark(": "), ...typeTokens(type)] : [])];
}

/** One type that is not a list of choices. */
function single(type: string, choice: boolean): Token[] {
  if (type.endsWith("[]") && type.length > 2) return [...single(type.slice(0, -2).trimEnd(), choice), mark("[]")];
  if (type.startsWith("(")) {
    const end = closing(type, 0);
    const after = end < 0 ? "" : type.slice(end + 1).trim();
    if (end > 0 && after.startsWith("=>")) {
      const gives = after.slice(2).trim();
      return [mark("("), ...fields(type.slice(1, end)), mark(")"), mark(" => "), ...(looksLikeType(gives) ? typeTokens(gives) : [{ kind: "words" as const, text: gives }])];
    }
    if (end === type.length - 1) return [mark("("), ...typeTokens(type.slice(1, end)), mark(")")];
  }
  if (type.startsWith("{") && closing(type, 0) === type.length - 1) {
    const inside = type.slice(1, -1).trim();
    return inside ? [mark("{ "), ...fields(inside), mark(" }")] : [mark("{}")];
  }
  const noted = /^([^(){}[\]]*\S)\s+(\([^()]*\))$/.exec(type);
  if (noted) return [piece(noted[1] as string, choice), { kind: "note", text: ` ${noted[2]}` }];
  return [piece(type, choice)];
}

/** A type in pieces: `a | b`, `(value) => void`, `{ id, label? }[]`, `string`. */
export function typeTokens(text: string): Token[] {
  const choices = splitTop(text, "|").map((choice) => choice.trim());
  if (choices.length > 1) return choices.flatMap((choice, index) => [...(index > 0 ? [mark(" | ")] : []), ...single(choice, true)]);
  return single(text.trim(), false);
}

/**
 * Read one prop. The line is `type`, `type: what it is for`,
 * `type = default: what it is for`, or only what it is for. A name that ends
 * in `?` is optional. Up to two plain words before a colon are taken as the
 * type too, so `icon name: shown before the label` reads as it was meant.
 * Words after a type and a comma, `string, as written`, are what it is for.
 */
export function readProp(key: string, text: string): Prop {
  const optional = key.length > 1 && key.endsWith("?");
  const name = optional ? key.slice(0, -1) : key;
  const line = text.trim();
  const [head = "", ...after] = splitTop(line, ": ");
  let about = after.join(": ").trim();
  const [first = "", ...given] = splitTop(head, " = ");
  let type = first.trim();
  const initial = given.join(" = ").trim();
  // A type, a comma and more words: the words are the start of what it is for.
  const [lead = "", ...more] = splitTop(type, ", ");
  if (more.length > 0 && looksLikeType(lead) && !looksLikeType(type)) {
    about = [more.join(", ").trim(), about].filter(Boolean).join(": ");
    type = lead.trim();
  }
  const written = looksLikeType(type);
  const short = after.length > 0 && type !== "" && type.split(/\s+/).length <= 2;
  if (!written && !short) return { name, optional, type: [], ...(line ? { about: line } : {}) };
  return {
    name,
    optional,
    type: written ? typeTokens(type) : [{ kind: "words", text: type }],
    ...(initial ? { default: piece(initial, true) } : {}),
    ...(about ? { about } : {}),
  };
}

export function readProps(props: Readonly<Record<string, string>>): Prop[] {
  return Object.entries(props).map(([key, text]) => readProp(key, text));
}

/** A few pieces of a type that belong on one line. */
export interface Phrase {
  tokens: readonly Token[];
  /** False for one too long to promise a line of its own, which may break inside. */
  whole: boolean;
}

/** The most characters kept together: a little less than a line of code in the narrowest details. */
const WHOLE = 32;

/**
 * Where a type may go on to another line: before a `|`, `=>` or `=`, after a
 * comma, and inside the brackets of an object. So a value never parts from
 * its `|` or its note, nor a key from its `?`. Every one of those places is
 * a space, so the phrases joined with a space give back the same text.
 */
export function phrases(tokens: readonly Token[]): Phrase[] {
  const groups: Token[][] = [[]];
  for (const token of tokens) {
    const { text } = token;
    const before = token.kind === "mark" && text.startsWith(" ");
    const after = token.kind === "mark" && (text === ", " || text === "{ ");
    if (before) groups.push([]);
    (groups[groups.length - 1] as Token[]).push(before ? mark(text.slice(1)) : after ? mark(text.trimEnd()) : token);
    if (after) groups.push([]);
  }
  return groups.filter((group) => group.length > 0).map((group) => ({ tokens: group, whole: group.reduce((length, token) => length + token.text.length, 0) <= WHOLE }));
}
