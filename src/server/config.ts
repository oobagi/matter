import { existsSync, readdirSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { usualDir } from "./store.ts";
import { readThemes, type MatterConfig, type Theme } from "../shared/config.ts";
import { COMPONENTS_GROUP, isScreenFile, type FileKind, type FoundPart } from "../shared/screens.ts";
import { words } from "../shared/words.ts";
import { readComponents } from "./props.ts";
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
  /** The folders screens are read from: the app's own, which the config names, and the drafts beside the boards. The folders of components are here too. */
  screens: ScreenFolder[];
  /** Why the config could not be used, in plain words. */
  error?: string;
}

export interface ScreenFolder {
  dir: string;
  kind: FileKind;
}

/** One file of screens or of components: where it is, what the project calls it, and what a page imports it by. */
export interface ScreenFile {
  file: string;
  path: string;
  address: string;
  kind: FileKind;
  /** For a file of components: the heading they are listed under, which is the folder it is in. */
  group?: string;
  /** For a file of components: what was read of each one's props. */
  found?: FoundPart[];
}

/** Where a project's components usually are, for a project that does not say. The first that is there counts. */
const USUAL_COMPONENTS = ["src/components", "components", "src/ui", "app/components"];

/** The folder of components of a project that names none, when it has one of the usual ones. */
export function usualComponents(root: string): ScreenFolder[] {
  const found = USUAL_COMPONENTS.map((name) => path.join(root, name)).find(isFolder);
  return found ? [{ dir: found, kind: "component" }] : [];
}

function isFolder(file: string): boolean {
  try {
    return statSync(file).isDirectory();
  } catch {
    return false;
  }
}

/** No project has this many screens, and a folder named by mistake might. */
const MOST_SCREENS = 400;

/** Where drafts are: beside the boards. */
export function draftsDir(dir: string): string {
  return path.join(dir, "drafts");
}

/** The folder a file of screens is in, when it is in one. */
export function screenFolderOf(folders: readonly ScreenFolder[], file: string): ScreenFolder | undefined {
  if (!isScreenFile(path.basename(file))) return undefined;
  return folders.find((folder) => {
    const relative = path.relative(folder.dir, file);
    return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
  });
}

/** Every file of screens and of components there is now: the app's screens, the drafts, then the components, each folder in the order of its names. A file in two folders counts once, as the first. */
export function screenFiles(folders: readonly ScreenFolder[], root: string): ScreenFile[] {
  const found = new Map<string, ScreenFile>();
  const order: FileKind[] = ["app", "draft", "component"];
  const walk = (dir: string, kind: FileKind, top = dir) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries.toSorted((a, b) => a.name.localeCompare(b.name))) {
      if (found.size >= MOST_SCREENS) return;
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "node_modules" && !entry.name.startsWith(".")) walk(file, kind, top);
      } else if (isScreenFile(entry.name) && !found.has(file)) {
        const within = path.relative(top, file).split(path.sep);
        // Components are listed by the folder they are in, inside the one that was named.
        const group = kind === "component" ? { group: within.length > 1 ? words(within[0] as string) : COMPONENTS_GROUP } : {};
        found.set(file, { file, kind, path: path.relative(root, file).split(path.sep).join("/"), address: importAddress(file, root, root), ...group });
      }
    }
  };
  for (const folder of folders.toSorted((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))) walk(folder.dir, folder.kind);
  return [...found.values()];
}

/** What was read of each file of components, kept until the file changes. */
const read = new Map<string, { at: number; found: FoundPart[] }>();

/** What a file of components exports and what each can be told, read from the file. Nothing, for one that cannot be read. */
export async function readParts(file: string): Promise<FoundPart[]> {
  let at: number;
  try {
    at = statSync(file).mtimeMs;
  } catch {
    read.delete(file);
    return [];
  }
  const kept = read.get(file);
  if (kept?.at === at) return kept.found;
  let found: FoundPart[] = [];
  try {
    // Matter's own Vite reads it, whichever Vite the project has: it keeps the types, which is where the props are.
    const { parseAstAsync } = await import("vite");
    const program = await parseAstAsync(await readFile(file, "utf8"), { lang: file.endsWith(".jsx") ? "jsx" : "tsx" });
    found = readComponents(program);
  } catch {
    found = [];
  }
  read.set(file, { at, found });
  return found;
}

/** True when what a file of components can be told is not what it was when the file was last read. */
export async function partsChanged(file: string): Promise<boolean> {
  const before = JSON.stringify(read.get(file)?.found ?? []);
  return JSON.stringify(await readParts(file)) !== before;
}

/** The same files, each file of components with what was read of its props. */
export async function withProps(files: readonly ScreenFile[]): Promise<ScreenFile[]> {
  return Promise.all(files.map(async (entry) => (entry.kind === "component" ? { ...entry, found: await readParts(entry.file) } : entry)));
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
  const fallback: LoadedConfig = { dir: usualDir(root), setup: [], themes: [], tokens: [], screens: [{ dir: draftsDir(usualDir(root)), kind: "draft" }, ...usualComponents(root)] };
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
  const dir = typeof config.dir === "string" && config.dir ? path.resolve(configDir, config.dir) : usualDir(configDir);
  const named = (Array.isArray(config.screens) ? config.screens : [config.screens]).filter((entry): entry is string => typeof entry === "string" && entry.trim() !== "");
  const loaded: LoadedConfig = {
    file,
    dir,
    screens: [...named.map((entry): ScreenFolder => ({ dir: path.resolve(configDir, entry), kind: "app" })), { dir: draftsDir(dir), kind: "draft" }],
    setup: Array.isArray(config.setup) ? config.setup.filter((entry): entry is string => typeof entry === "string").map(address) : [],
    themes: readThemes(config.themes),
    tokens: tokenSources(config.tokens, configDir, root),
  };
  // A folder is components to find, and a file is their definitions. With neither said, the usual folders are looked in.
  const places = (Array.isArray(config.components) ? config.components : [config.components]).filter((entry): entry is string => typeof entry === "string" && entry !== "");
  if (places.length === 0) loaded.screens.push(...usualComponents(configDir));
  for (const place of places) {
    const target = path.resolve(configDir, place);
    if (place.startsWith(".") && !existsSync(target)) loaded.error = `${path.basename(file)} points at ${place}, which does not exist.`;
    else if (isFolder(target)) loaded.screens.push({ dir: target, kind: "component" });
    else if (!loaded.components) loaded.components = address(place);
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
export function entrySource(config: LoadedConfig, runtimeUrl: string, screens: readonly ScreenFile[] = []): string {
  if (!config.components && screens.length === 0) return `export {};\n`;
  const q = (value: string) => JSON.stringify(value);
  const options = [config.exportName ? `exportName: ${q(config.exportName)}` : "", "wrapper: wrapper.default", screens.length > 0 ? "screens" : ""].filter(Boolean).join(", ");
  const lines = [
    `import { load, fail } from ${q(runtimeUrl)};`,
    `let definitions = {};`,
    `let wrapper = {};`,
    screens.length > 0 ? `const screens = ${JSON.stringify(screens.map(({ path: from, kind, group, found }) => ({ path: from, kind, ...(group ? { group } : {}), ...(found ? { found } : {}) })))};` : "",
    `const apply = () => load(definitions, { ${options} });`,
    `try {`,
    ...config.setup.map((specifier) => `  await import(${q(specifier)});`),
    config.wrapper ? `  wrapper = await import(${q(config.wrapper)});` : "",
    config.components ? `  definitions = await import(${q(config.components)});` : "",
    // A screen that cannot be loaded is one screen less, and says so where it is shown. The rest are still there.
    screens.length > 0 ? `  await Promise.all([` : "",
    ...screens.map((screen, index) => `    import(${q(screen.address)}).then((module) => { screens[${index}].module = module; }, (error) => { console.error(error); screens[${index}].error = error instanceof Error ? error.message : String(error); }),`),
    screens.length > 0 ? `  ]);` : "",
    `  apply();`,
    `} catch (error) {`,
    `  console.error(error);`,
    `  fail(error);`,
    `}`,
    `if (import.meta.hot) {`,
    // The list of screens is in this module, so it is read again when a file is added or taken away.
    screens.length > 0 ? `  import.meta.hot.accept();` : "",
    config.components ? `  import.meta.hot.accept(${q(config.components)}, (next) => { if (next) { definitions = next; apply(); } });` : "",
    config.wrapper ? `  import.meta.hot.accept(${q(config.wrapper)}, (next) => { if (next) { wrapper = next; apply(); } });` : "",
    ...screens.map((screen, index) => `  import.meta.hot.accept(${q(screen.address)}, (next) => { if (next) { screens[${index}].module = next; delete screens[${index}].error; apply(); } });`),
    `}`,
  ];
  return `${lines.filter(Boolean).join("\n")}\n`;
}
