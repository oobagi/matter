/**
 * Screens that are files. A screen is not built in Matter: it is a module of
 * the project, written as any other, and Matter shows what it exports. The
 * app's own screens are in the folders the config names. A draft is a screen
 * that is not in the app yet, kept in `.matter/drafts/`, with the boards.
 * Each component a file exports is one screen, so a file with three has
 * three, as three states of one screen would be written.
 */
import type { ReactNode } from "react";
import type { Control, Definition } from "./definitions.ts";
import { words } from "./words.ts";

/** In the app already, or a draft beside the boards. */
export type ScreenKind = "app" | "draft";

/** A file of the project that Matter lists what it exports from: screens, or the project's components. */
export type FileKind = ScreenKind | "component";

/** One component a file exports, and the controls read from its props. */
export interface FoundPart {
  exported: string;
  /** What it is called in the file. */
  name?: string;
  controls: Record<string, Control>;
  /** What a prop with no control starts at, when it must be given something. */
  given?: Record<string, unknown>;
}

/** One file of screens or of components, as the page loaded it. */
export interface ScreenModule {
  /** Its path from the project's folder, with forward slashes. */
  path: string;
  kind: FileKind;
  /** For a file of components: what was read of each one's props. */
  found?: readonly FoundPart[];
  /** For a file of components: the heading they are listed under. */
  group?: string;
  /** What the file exports, once it has loaded. */
  module?: Record<string, unknown>;
  /** Why it could not be loaded, when it could not. */
  error?: string;
}

/** The heading each kind is listed under. */
export const SCREEN_GROUPS: Readonly<Record<ScreenKind, string>> = { app: "Screens", draft: "Drafts" };

/** The heading the components of a folder are listed under, when they are in no folder of their own inside it. */
export const COMPONENTS_GROUP = "Components";

/** The props a component is handed: its controls, less the words that are empty, which are left out as if nobody wrote them. */
function given(values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== ""));
}

/** How large a screen is shown before anyone has sized it: a desktop. */
export const SCREEN_SIZE = { width: 1280, height: 800 } as const;

/** Files that hold components: not a test, not a story, not a declaration. */
export function isScreenFile(name: string): boolean {
  return /\.[jt]sx$/.test(name) && !/\.(test|spec|stories)\.[jt]sx$/.test(name);
}

/** A file's name as the name of what it exports by default. A file called `index` or `page` is named for its folder. */
export function screenName(path: string): string {
  const parts = path.split("/");
  const base = (parts.at(-1) ?? "").replace(/\.[^.]+$/, "");
  const plain = /^(index|page)$/i.test(base) && parts.length > 1 ? (parts.at(-2) as string) : base;
  return words(plain.replaceAll(/[()[\].]/g, " "));
}

/** True for an export that is a component: a function or a class with a capital, a memo or a forwardRef, or whatever the default is. */
function isComponent(name: string, value: unknown): boolean {
  const named = name === "default" || /^[A-Z]/.test(name);
  if (typeof value === "function") return named;
  return named && typeof value === "object" && value !== null && "$$typeof" in value;
}

/** The id of one screen: its file, and the export when that is not the default. It is what a board file says. */
export function screenId(path: string, exported: string): string {
  return exported === "default" ? path : `${path}#${exported}`;
}

/**
 * The screens of every file, as definitions, so they are listed, placed and
 * drawn like any component. `draw` makes the element: the runtime has the
 * project's React, and this has none. A file that could not be loaded is
 * still one screen, which says why where it would have been drawn.
 */
export function screenDefinitions(screens: readonly ScreenModule[], draw: (component: unknown, props?: Record<string, unknown>) => ReactNode): Definition[] {
  const found: Definition[] = [];
  for (const screen of screens) {
    const { error, module, kind } = screen;
    if (kind === "component") {
      // A file of components that cannot be loaded has none to list. Its error is the project's own to see, where it builds.
      if (!module) continue;
      const seen = new Set<unknown>();
      for (const name of Object.keys(module)) {
        const component = module[name];
        if (!isComponent(name, component) || seen.has(component)) continue;
        seen.add(component);
        const part = screen.found?.find((candidate) => candidate.exported === name);
        const called = part?.name ?? (name === "default" ? undefined : name);
        found.push({
          id: screenId(screen.path, name),
          name: called ? words(called) : screenName(screen.path),
          group: screen.group ?? COMPONENTS_GROUP,
          file: screen.path,
          controls: part?.controls ?? {},
          render: (values) => draw(component, { ...part?.given, ...given(values) }),
        });
      }
      continue;
    }
    const group = SCREEN_GROUPS[kind];
    const shared = { group, screen: kind, file: screen.path, ...SCREEN_SIZE };
    if (error !== undefined || !module) {
      if (error === undefined) continue;
      found.push({ ...shared, id: screen.path, name: screenName(screen.path), about: error, render: () => {
        throw new Error(error);
      } });
      continue;
    }
    const seen = new Set<unknown>();
    // The default first: it is the one the file is named for.
    const names = Object.keys(module).toSorted((a, b) => Number(b === "default") - Number(a === "default"));
    for (const name of names) {
      const component = module[name];
      if (!isComponent(name, component) || seen.has(component)) continue;
      seen.add(component);
      found.push({ ...shared, id: screenId(screen.path, name), name: name === "default" ? screenName(screen.path) : words(name), render: () => draw(component) });
    }
  }
  return found;
}
