import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { readThemes, type MatterConfig, type Theme } from "../shared/config.ts";
import { layoutConfig, type LayoutConfig } from "../shared/layout.ts";

type Vite = typeof import("vite");

export const CONFIG_NAMES = ["matter.config.ts", "matter.config.mts", "matter.config.js", "matter.config.mjs", "matter.config.json"];

export interface LoadedConfig {
  /** The config file, when the project has one. */
  file?: string;
  /** The folder boards and assets live in. */
  dir: string;
  /** Import addresses, ready to write into a module the project's Vite serves. */
  components?: string;
  setup: string[];
  wrapper?: string;
  exportName?: string;
  themes: Theme[];
  /** The folder an exported page is written for. The project's own folder, when left out. */
  pages?: string;
  /** What the config says of the project's layout component, when it names one. */
  layout?: LayoutConfig;
  /** The token stylesheets: where each one is, and what Matter calls it, which is its path from the project. */
  tokens: TokenSource[];
  /** Why the config could not be used, in plain words. */
  error?: string;
}

export interface TokenSource {
  file: string;
  path: string;
}

export function findConfig(root: string): string | undefined {
  return CONFIG_NAMES.map((name) => path.join(root, name)).find((file) => existsSync(file));
}

/**
 * Turn a path from the config into something a browser module can import.
 * A relative path is measured from the config file; anything else is a
 * package name and is left for the project's Vite to resolve.
 */
export function importAddress(specifier: string, configDir: string, root: string): string {
  if (!specifier.startsWith(".") && !path.isAbsolute(specifier)) return specifier;
  const file = path.resolve(configDir, specifier);
  const relative = path.relative(root, file);
  const posix = (value: string) => value.split(path.sep).join("/");
  if (relative.startsWith("..") || path.isAbsolute(relative)) return `/@fs/${posix(file).replace(/^\//, "")}`;
  return `/${posix(relative)}`;
}

async function readConfig(vite: Vite, file: string, root: string): Promise<unknown> {
  if (file.endsWith(".json")) return JSON.parse(await readFile(file, "utf8"));
  const result = await vite.loadConfigFromFile({ command: "serve", mode: "development" }, file, root, "silent");
  return result?.config;
}

export async function loadConfig(vite: Vite, root: string): Promise<LoadedConfig> {
  const file = findConfig(root);
  const fallback: LoadedConfig = { dir: path.join(root, "matter"), setup: [], themes: [], tokens: [] };
  if (!file) return fallback;

  let raw: unknown;
  try {
    raw = await readConfig(vite, file, root);
  } catch (error) {
    return { ...fallback, file, error: `${path.basename(file)} could not be read: ${error instanceof Error ? error.message : String(error)}` };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...fallback, file, error: `${path.basename(file)} must export an object.` };
  }

  const config = raw as MatterConfig;
  const configDir = path.dirname(file);
  const address = (specifier: string) => importAddress(specifier, configDir, root);
  const loaded: LoadedConfig = {
    file,
    dir: path.resolve(configDir, typeof config.dir === "string" && config.dir ? config.dir : "matter"),
    setup: Array.isArray(config.setup) ? config.setup.filter((entry): entry is string => typeof entry === "string").map(address) : [],
    themes: readThemes(config.themes),
    tokens: tokenSources(config.tokens, configDir, root),
  };
  if (typeof config.components === "string" && config.components) {
    const target = path.resolve(configDir, config.components);
    if (config.components.startsWith(".") && !existsSync(target)) loaded.error = `${path.basename(file)} points at ${config.components}, which does not exist.`;
    else loaded.components = address(config.components);
  }
  if (typeof config.wrapper === "string" && config.wrapper) loaded.wrapper = address(config.wrapper);
  if (typeof config.export === "string" && config.export) loaded.exportName = config.export;
  if (typeof config.pages === "string" && config.pages) loaded.pages = path.resolve(configDir, config.pages);
  const layout = layoutConfig(config.layout);
  if (layout) loaded.layout = layout;
  return loaded;
}

/** The stylesheets named in `tokens`, each once. Only a stylesheet can be one: Matter writes to these files. */
function tokenSources(value: unknown, configDir: string, root: string): TokenSource[] {
  const names = (Array.isArray(value) ? value : [value]).filter((entry): entry is string => typeof entry === "string" && entry.trim() !== "");
  const sources: TokenSource[] = [];
  for (const name of names) {
    const file = path.resolve(configDir, name);
    if (!file.endsWith(".css") || sources.some((source) => source.file === file)) continue;
    sources.push({ file, path: path.relative(root, file).split(path.sep).join("/") });
  }
  return sources;
}

/**
 * The module that loads a project's definitions into the runtime. Imports are
 * dynamic so a file that fails to load is reported in Matter and not lost in
 * the console, and it accepts its own hot updates so an edit to a definition
 * redraws the instances and never reloads the page.
 */
export function entrySource(config: LoadedConfig, runtimeUrl: string): string {
  if (!config.components) return `export {};\n`;
  const q = (value: string) => JSON.stringify(value);
  const options = [config.exportName ? `exportName: ${q(config.exportName)}` : "", "wrapper: wrapper.default"].filter(Boolean).join(", ");
  const lines = [
    `import { load, fail } from ${q(runtimeUrl)};`,
    `let definitions;`,
    `let wrapper = {};`,
    `const apply = () => load(definitions, { ${options} });`,
    `try {`,
    ...config.setup.map((specifier) => `  await import(${q(specifier)});`),
    config.wrapper ? `  wrapper = await import(${q(config.wrapper)});` : "",
    `  definitions = await import(${q(config.components)});`,
    `  apply();`,
    `} catch (error) {`,
    `  console.error(error);`,
    `  fail(error);`,
    `}`,
    `if (import.meta.hot) {`,
    `  import.meta.hot.accept(${q(config.components)}, (next) => { if (next) { definitions = next; apply(); } });`,
    config.wrapper ? `  import.meta.hot.accept(${q(config.wrapper)}, (next) => { if (next) { wrapper = next; apply(); } });` : "",
    `}`,
  ];
  return `${lines.filter(Boolean).join("\n")}\n`;
}
