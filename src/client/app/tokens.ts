/** The project's design tokens: reading them, changing them on the page, and writing the changes back to their files. */
import { PATHS, type TokenChange, type TokenFile } from "../../shared/bridge.ts";
import type { Theme } from "../../shared/config.ts";
import { isSafeValue, overrideCss, parseTokens, tokenTable, type Token } from "../../shared/tokens.ts";
import { get, set, toast, type TokenEdit, type TokensState } from "./store.ts";

/** How wide the Tokens panel is with `columns` columns of values, in pixels. The canvas keeps clear of it. */
export function tokensWidth(columns: number): number {
  return 196 + Math.max(1, columns) * 132;
}

/** How many columns of values the project's token stylesheets have: the most of any one of them. */
export function tokenColumns(files: readonly TokenFile[], themes: readonly Theme[]): number {
  return Math.max(1, ...files.map((file) => (file.text === undefined ? 1 : tokenTable(parseTokens(file.text), themes).columns.length)));
}

let measured: { files: readonly TokenFile[]; width: number } | undefined;

/** How wide the Tokens panel is for the files as they are now. Worked out once for each reading of the files. */
export function tokensPanelWidth(): number {
  const { files } = get().tokens;
  if (measured?.files !== files) measured = { files, width: tokensWidth(tokenColumns(files, get().info?.themes ?? [])) };
  return measured.width;
}

export function editKey(path: string, token: Pick<Token, "key">): string {
  return `${path}\u0000${token.key}`;
}

function patch(next: Partial<TokensState>): void {
  set({ tokens: { ...get().tokens, ...next } });
}

function storageKey(): string {
  return `matter:${get().info?.project ?? ""}:tokens`;
}

/** Unsaved changes are kept through a reload: the page reloads whenever the config is saved. */
function remember(edits: Readonly<Record<string, TokenEdit>>): void {
  try {
    if (Object.keys(edits).length === 0) localStorage.removeItem(storageKey());
    else localStorage.setItem(storageKey(), JSON.stringify(edits));
  } catch {
    // A private window may refuse storage. The changes are still on the page.
  }
}

function recall(): Record<string, TokenEdit> {
  try {
    const kept = JSON.parse(localStorage.getItem(storageKey()) ?? "{}") as Record<string, TokenEdit> | null;
    return kept && typeof kept === "object" ? kept : {};
  } catch {
    return {};
  }
}

let sheet: HTMLStyleElement | undefined;
/** Values just written to their files. They stay over the page for a moment, until the project's own build has caught up with the files. */
let settling: Record<string, TokenEdit> = {};
const SETTLE_MS = 1500;

/** Put the unsaved values over the stylesheet's own, so every component on the page shows them. */
function show(edits: Readonly<Record<string, TokenEdit>>): void {
  const css = overrideCss([...Object.values(settling), ...Object.values(edits)]);
  if (!sheet) {
    if (!css) return;
    sheet = document.createElement("style");
    sheet.dataset.matter = "tokens";
  }
  // Last in the page, after anything the project's own build has added since.
  if (sheet !== document.head.lastElementChild) document.head.append(sheet);
  if (sheet.textContent !== css) sheet.textContent = css;
}

function commit(edits: Readonly<Record<string, TokenEdit>>): void {
  patch({ edits });
  show(edits);
  remember(edits);
}

/** Keep the changes that still mean something: the token is still in its file, and the file does not already say the same. */
function stillOpen(edits: Readonly<Record<string, TokenEdit>>, files: readonly TokenFile[]): Record<string, TokenEdit> {
  const values = new Map<string, string>();
  for (const file of files) for (const token of parseTokens(file.text ?? "")) values.set(editKey(file.path, token), token.value);
  const kept: Record<string, TokenEdit> = {};
  for (const [key, edit] of Object.entries(edits)) {
    const value = values.get(key);
    if (value !== undefined && value !== edit.value) kept[key] = { ...edit, from: value };
  }
  return kept;
}

let started = false;

/** Read the token stylesheets, at the start and whenever one changes on disk. */
export async function loadTokens(): Promise<void> {
  if ((get().info?.tokens.length ?? 0) === 0) return;
  try {
    const response = await fetch(`${PATHS.api}tokens`);
    if (!response.ok) throw new Error(await response.text());
    const files = (await response.json()) as TokenFile[];
    const edits = stillOpen(started ? get().tokens.edits : recall(), files);
    started = true;
    patch({ files });
    commit(edits);
  } catch (error) {
    toast(`Could not read the tokens: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function toggleTokens(): void {
  patch({ open: !get().tokens.open });
}

/** Change a token's value. The page shows it at once; its file is not touched until the changes are saved. */
export function editToken(path: string, token: Token, value: string): void {
  const next = value.trim();
  const key = editKey(path, token);
  const { [key]: _before, ...rest } = get().tokens.edits;
  if (next === token.value) return commit(rest);
  if (!isSafeValue(next)) {
    toast(next === "" ? "A token needs a value." : "That value would break the stylesheet, so it was not kept.");
    return;
  }
  commit({ ...rest, [key]: { path, name: token.name, context: token.context, from: token.value, value: next } });
}

/** Drop every unsaved change. */
export function revertTokens(): void {
  commit({});
}

/** Write the unsaved changes into their files, each value in the place of the old one. */
export async function saveTokens(): Promise<void> {
  const { edits, saving } = get().tokens;
  if (saving || Object.keys(edits).length === 0) return;
  const byPath = new Map<string, TokenChange[]>();
  for (const [key, edit] of Object.entries(edits)) byPath.set(edit.path, [...(byPath.get(edit.path) ?? []), { key: key.slice(edit.path.length + 1), value: edit.value }]);
  patch({ saving: true });
  try {
    let files = [...get().tokens.files];
    for (const [path, changes] of byPath) {
      const response = await fetch(`${PATHS.api}tokens`, { method: "PUT", body: JSON.stringify({ path, changes }) });
      if (!response.ok) throw new Error((await response.text()) || `The request failed (${response.status}).`);
      const written = (await response.json()) as TokenFile & { missing: string[] };
      files = files.map((file) => (file.path === path ? { path, text: written.text } : file));
      if (written.missing.length > 0) toast(written.missing.length === 1 ? "One token is no longer in its file, so its change was dropped." : `${written.missing.length} tokens are no longer in their files, so their changes were dropped.`);
    }
    patch({ files, saving: false });
    // What the files now say is no longer a change.
    settling = { ...settling, ...edits };
    commit(stillOpen(get().tokens.edits, files));
    setTimeout(() => {
      settling = {};
      show(get().tokens.edits);
    }, SETTLE_MS);
  } catch (error) {
    patch({ saving: false });
    toast(`Could not save the tokens: ${error instanceof Error ? error.message : String(error)}`);
  }
}
