import type { LayoutConfig } from "./layout.ts";

/** One look of the project, such as light or dark, and the class that turns it on. */
export interface Theme {
  /** What it is called in Matter, and in board files. */
  name: string;
  /** The class Matter puts on an element around each component. Empty for the look the page has with no class. */
  class: string;
}

/** What a project's `matter.config.ts` holds. Every field is optional. */
export interface MatterConfig {
  /**
   * Where the project's components are, relative to the config file. A
   * folder: every component a file in it exports is listed, with controls
   * read from its props, and nothing more is written for it. A file: one
   * that exports component definitions, for the states and the samples a
   * folder cannot say. Both can be named, in a list. Left out, Matter looks
   * for `src/components`, `components` and `src/ui`.
   */
  components?: string | string[];
  /** Which export of that file to read. Left out, Matter finds the lists of definitions itself. */
  export?: string;
  /**
   * Modules to load before any component: the global stylesheet, fonts, and
   * anything else the app's entry file imports for its effect. Paths are
   * relative to the config file; package names work too.
   */
  setup?: string[];
  /**
   * A file whose default export wraps every component, for providers and for
   * the surface a component sits on. It receives `children`, the component's
   * `definition` as the project wrote it, and the `theme` it is shown in.
   */
  wrapper?: string;
  /** The project's themes. The first is the one a board starts in. */
  themes?: Theme[];
  /** The stylesheets that hold the project's design tokens, relative to the config file. */
  tokens?: string | string[];
  /** The folder boards and assets are kept in, relative to the config file. Default: `.matter`, or `matter` in a project that already keeps its boards there. */
  dir?: string;
  /**
   * The folders the app's own screens are in, relative to the config file.
   * Every component a file in them exports is listed and can be put on a
   * board, where it is the file itself, live. Drafts need no line here:
   * they are the files in `drafts` in the folder above.
   */
  screens?: string | string[];
  /**
   * The folder the app's pages are kept in, relative to the config file. A
   * page exported from a board is written to be put there: its imports are
   * paths from that folder. Left out, they are paths from the project's own
   * folder. Matter never writes the file itself.
   */
  pages?: string;
  /**
   * The component screens are laid out with: a stack, a row, a box. Its id or
   * its name alone, when its controls go by the usual names (`direction`,
   * `gap`, `padding`, `align`, `justify`, `grow`, `fill`), or an object that
   * says which control is which. With it, the Frame tool makes a screen with
   * one of these already in it, and a selected one gets a Layout section.
   */
  layout?: string | LayoutConfig;
}

/** The themes of a config, with anything that is not a theme left out. Two themes cannot share a name. */
export function readThemes(value: unknown): Theme[] {
  if (!Array.isArray(value)) return [];
  const themes: Theme[] = [];
  for (const entry of value as unknown[]) {
    if (!entry || typeof entry !== "object") continue;
    const { name, class: className } = entry as { name?: unknown; class?: unknown };
    if (typeof name !== "string" || !name.trim() || themes.some((theme) => theme.name === name.trim())) continue;
    themes.push({ name: name.trim(), class: typeof className === "string" ? className.trim() : "" });
  }
  return themes;
}
