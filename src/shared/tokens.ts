/**
 * A project's design tokens: the custom properties in the stylesheets its
 * config names. This file reads them out of the text, with where each value
 * sits, so a value can be changed in place and nothing else in the file moves.
 * It runs in the browser, which shows them, and on the server, which writes them.
 */
import type { TokenChange } from "./bridge.ts";
import type { Theme } from "./config.ts";

export interface Token {
  /** The property, such as `--color-ink`. */
  name: string;
  value: string;
  /** Where the value sits in the text. */
  start: number;
  end: number;
  /** The blocks the declaration is in, outermost first: `@theme static`, or `@media (min-width: 40rem)` then `.dark`. */
  context: string[];
  /** Which column of the table it belongs in: empty for the page's own values, or else the selector that sets it apart. */
  column: string;
  /** Names this declaration within its file: its column, its name, and which it is of several alike. */
  key: string;
  /** The title of the group it is in, from the comment above the group. */
  heading?: string;
  /** The comment after it on its own line. */
  note?: string;
}

/** The index just past the comment that starts at `at`. */
function skipComment(text: string, at: number): number {
  const end = text.indexOf("*/", at + 2);
  return end === -1 ? text.length : end + 2;
}

/** The index just past the string that starts at `at`. A string nobody closed ends with its line. */
function skipString(text: string, at: number): number {
  const quote = text[at];
  let i = at + 1;
  while (i < text.length && text[i] !== quote) {
    if (text[i] === "\n") return i;
    i += text[i] === "\\" ? 2 : 1;
  }
  return Math.min(text.length, i + 1);
}

function isSpace(char: string | undefined): boolean {
  return char === " " || char === "\n" || char === "\t" || char === "\r" || char === "\f";
}

/** A comment's words on one line, without the stars some people start each line with. */
function commentWords(body: string): string {
  return body
    .split("\n")
    .map((line) => line.replace(/^\s*\*+\s?/, ""))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * The title a comment gives the group under it: its words up to the first
 * period or colon, so "Surfaces: depth is tone" heads a group called
 * "Surfaces". Rules drawn with dashes or equals signs around it are dropped.
 */
export function headingOf(body: string): string | undefined {
  const words = commentWords(body).replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})\]]+$/gu, "");
  return words.split(/[.:](?:\s|$)/)[0]?.trim() || undefined;
}

/** True when nothing but space comes before `at` on its line. */
function startsLine(text: string, at: number): boolean {
  for (let i = at - 1; i >= 0 && text[i] !== "\n"; i -= 1) if (!isSpace(text[i])) return false;
  return true;
}

/** Where a statement that is not a custom property ends: at its `;`, at the `{` that opens its block, or at the `}` that closes the block it is in. */
function statementEnd(text: string, from: number): number {
  let depth = 0;
  let i = from;
  while (i < text.length) {
    const char = text[i];
    if (text.startsWith("/*", i)) i = skipComment(text, i);
    else if (char === '"' || char === "'") i = skipString(text, i);
    else if (char === "\\") i += 2;
    else {
      if (depth === 0 && (char === ";" || char === "{" || char === "}")) return i;
      if (char === "(" || char === "[") depth += 1;
      else if ((char === ")" || char === "]") && depth > 0) depth -= 1;
      i += 1;
    }
  }
  return text.length;
}

/** The value of a custom property that starts at `from`: where its words begin and end, and where the declaration stops. */
function valueSpan(text: string, from: number): { start: number; end: number; stop: number } {
  let depth = 0;
  let first = -1;
  let last = -1;
  let i = from;
  const solid = (to: number) => {
    if (first === -1) first = i;
    last = to;
    i = to;
  };
  while (i < text.length) {
    const char = text[i];
    if (text.startsWith("/*", i)) i = skipComment(text, i);
    else if (char === '"' || char === "'") solid(skipString(text, i));
    else if (char === "\\") solid(Math.min(text.length, i + 2));
    else if (depth === 0 && (char === ";" || char === "}")) break;
    else {
      if (char === "(" || char === "[" || char === "{") depth += 1;
      else if ((char === ")" || char === "]" || char === "}") && depth > 0) depth -= 1;
      if (isSpace(char)) i += 1;
      else solid(i + 1);
    }
  }
  return first === -1 ? { start: from, end: from, stop: i } : { start: first, end: last, stop: i };
}

/** A block that only gathers rules and changes nothing about where a value applies. */
function onlyGroups(prelude: string): boolean {
  return prelude.startsWith("@layer");
}

/** Where the page's own values are set: Tailwind's `@theme`, or the root of the page. */
const BASE = /^(?:@theme\b.*|:root|html|:host|\*)$/i;

function columnOf(context: readonly string[]): string {
  const real = context.filter((prelude) => !onlyGroups(prelude));
  const only = real.length === 1 ? real[0] : undefined;
  if (real.length === 0 || only?.split(",").every((part) => BASE.test(part.trim()))) return "";
  return real.join(" ");
}

const DECLARATION = /--[A-Za-z0-9_-]+(?=\s*:)/y;

/** Every custom property in a stylesheet, in the order it is written. */
export function parseTokens(text: string): Token[] {
  const tokens: Token[] = [];
  const seen = new Map<string, number>();
  const blocks: { prelude: string; heading: string | undefined }[] = [];
  /** The title of the group being read, and a comment that will head the next group if a token follows it. */
  let heading: string | undefined;
  let pending: string | undefined;
  let i = 0;

  while (i < text.length) {
    const char = text[i];
    if (isSpace(char) || char === ";") {
      i += 1;
      continue;
    }
    if (text.startsWith("/*", i)) {
      const end = skipComment(text, i);
      if (startsLine(text, i)) pending = headingOf(text.slice(i + 2, Math.max(i + 2, end - 2)));
      i = end;
      continue;
    }
    if (char === "}") {
      heading = blocks.pop()?.heading;
      pending = undefined;
      i += 1;
      continue;
    }

    DECLARATION.lastIndex = i;
    const name = DECLARATION.exec(text)?.[0];
    if (!name) {
      // The start of a block, or a declaration that is no token. A comment above either says nothing about the tokens after it.
      const end = statementEnd(text, i);
      pending = undefined;
      if (text[end] === "{") {
        blocks.push({ prelude: commentless(text.slice(i, end)), heading });
        heading = undefined;
        i = end + 1;
      } else i = end;
      continue;
    }

    const span = valueSpan(text, text.indexOf(":", i + name.length) + 1);
    if (pending !== undefined) heading = pending;
    pending = undefined;
    const context = blocks.map((block) => block.prelude);
    const column = columnOf(context);
    const count = seen.get(`${column}|${name}`) ?? 0;
    seen.set(`${column}|${name}`, count + 1);
    const token: Token = { name, value: text.slice(span.start, span.end), start: span.start, end: span.end, context, column, key: `${column}|${name}|${count}`, ...(heading ? { heading } : {}) };
    i = text[span.stop] === ";" ? span.stop + 1 : span.stop;

    // A comment after it on the same line is a note about this one token.
    let after = i;
    while (text[after] === " " || text[after] === "\t") after += 1;
    if (text.startsWith("/*", after)) {
      i = skipComment(text, after);
      const note = commentWords(text.slice(after + 2, Math.max(after + 2, i - 2)));
      if (note) token.note = note;
    }
    tokens.push(token);
  }
  return tokens;
}

function commentless(prelude: string): string {
  return prelude
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Whether `value` can stand as a custom property's value without changing
 * what the rest of the stylesheet means: nothing in it ends the declaration
 * or the block early, and every bracket, string and comment in it is closed.
 */
export function isSafeValue(value: string): boolean {
  if (value.trim() === "") return false;
  let depth = 0;
  let i = 0;
  while (i < value.length) {
    const char = value[i];
    if (value.startsWith("/*", i)) {
      const end = value.indexOf("*/", i + 2);
      if (end === -1) return false;
      i = end + 2;
    } else if (char === '"' || char === "'") {
      const end = skipString(value, i);
      if (end - 1 === i || value[end - 1] !== char) return false;
      i = end;
    } else if (char === "\\") i += 2;
    else {
      if (char === "(" || char === "[" || char === "{") depth += 1;
      else if (char === ")" || char === "]" || char === "}") {
        if (depth === 0) return false;
        depth -= 1;
      } else if (char === ";" && depth === 0) return false;
      i += 1;
    }
  }
  return depth === 0;
}

/**
 * Write new values into a stylesheet, each in the place of the old one, so
 * every comment, the order and the spacing stay as they were. A change for a
 * token the text no longer has, or with a value that would break the
 * stylesheet, is left out and named in `missing`.
 */
export function applyTokenChanges(text: string, changes: readonly TokenChange[]): { text: string; missing: string[] } {
  const tokens = new Map(parseTokens(text).map((token) => [token.key, token]));
  const wanted = new Map(changes.map((change) => [change.key, change.value.trim()]));
  const found: { token: Token; value: string }[] = [];
  const missing: string[] = [];
  for (const [key, value] of wanted) {
    const token = tokens.get(key);
    if (token && isSafeValue(value)) found.push({ token, value });
    else missing.push(key);
  }
  let next = text;
  // From the end of the file back, so a change never moves a place still to be written.
  for (const { token, value } of found.toSorted((a, b) => b.token.start - a.token.start)) next = next.slice(0, token.start) + value + next.slice(token.end);
  return { text: next, missing };
}

/**
 * CSS that puts new values over the ones a stylesheet gives, for showing a
 * change before it is saved. Each sits in the same blocks as the declaration
 * it stands in for, so it applies in the same places, and is marked
 * important, so it wins wherever on the page the stylesheet is.
 */
export function overrideCss(edits: readonly { context: readonly string[]; name: string; value: string }[]): string {
  return edits
    .map(({ context, name, value }) => {
      const blocks = context.filter((prelude) => !onlyGroups(prelude)).map((prelude) => (prelude.startsWith("@theme") ? ":root,:host" : prelude));
      const scopes = blocks.length > 0 ? blocks : [":root"];
      const important = /!\s*important\s*$/i.test(value) ? "" : " !important";
      return `${scopes.map((scope) => `${scope}{`).join("")}${name}:${value}${important}${"}".repeat(scopes.length)}`;
    })
    .join("\n");
}

export interface TokenColumn {
  /** The column's key: a token's `column`. */
  key: string;
  label: string;
  /** The theme whose values these are, when the column matches one. */
  theme?: Theme;
}

export interface TokenRow {
  name: string;
  note?: string;
  /** One for each column, in the columns' order. */
  cells: (Token | undefined)[];
}

export interface TokenGroup {
  /** Empty for the tokens with no comment above them. */
  title: string;
  rows: TokenRow[];
}

export interface TokenTable {
  columns: TokenColumn[];
  groups: TokenGroup[];
}

/** The theme a column's selector belongs to: `.dark`, `:root.dark` and `html.dark` all belong to the theme whose class is `dark`. */
function themeOf(column: string, themes: readonly Theme[]): Theme | undefined {
  if (column === "") return themes.find((theme) => theme.class === "");
  const parts = column.split(",").map((part) => part.trim());
  return themes.find((theme) => {
    if (!theme.class) return false;
    const selector = `.${theme.class.split(/\s+/).join(".")}`;
    return parts.some((part) => part === selector || part === `:root${selector}` || part === `html${selector}` || part === `:where(${selector})`);
  });
}

/**
 * The tokens as a table: a row for each name, a column for each place it is
 * given a value, and the rows gathered under the file's own comments.
 * The page's own values come first, then each selector in the order the file has them.
 */
export function tokenTable(tokens: readonly Token[], themes: readonly Theme[]): TokenTable {
  const keys = [...new Set(tokens.map((token) => token.column))].toSorted((a, b) => Number(b === "") - Number(a === ""));
  const columns = keys.map((key): TokenColumn => {
    const theme = themeOf(key, themes);
    return { key, label: theme?.name ?? (key === "" ? "Default" : key), ...(theme ? { theme } : {}) };
  });
  const groups = new Map<string, TokenGroup>();
  const rows = new Map<string, TokenRow>();
  for (const token of tokens) {
    let row = rows.get(token.name);
    if (!row) {
      row = { name: token.name, cells: columns.map(() => undefined) };
      rows.set(token.name, row);
      const title = token.heading ?? "";
      const group = groups.get(title) ?? { title, rows: [] };
      groups.set(title, group);
      group.rows.push(row);
    }
    // Where a file gives one name two values in one place, the later is the one the page uses.
    row.cells[keys.indexOf(token.column)] = token;
    if (token.note && (row.note === undefined || token.column === "")) row.note = token.note;
  }
  return { columns, groups: [...groups.values()] };
}
