/** What a project's `matter.config.ts` holds. Every field is optional. */
export interface MatterConfig {
  /** The file that exports the component definitions, relative to the config file. */
  components?: string;
  /** Which export of that file to read. Left out, Matter finds the lists of definitions itself. */
  export?: string;
  /**
   * Modules to load before any component: the global stylesheet, fonts, and
   * anything else the app's entry file imports for its effect. Paths are
   * relative to the config file; package names work too.
   */
  setup?: string[];
  /** A file whose default export wraps every component, for providers. */
  wrapper?: string;
  /** The folder boards and assets are kept in, relative to the config file. Default: `matter`. */
  dir?: string;
}
