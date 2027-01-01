/**
 * Where a page's components come from, for the export: the project's modules
 * that the definitions reach, and what an import of each one says. The page
 * loads the same modules again by the same address, which costs nothing, and
 * finds each component among their exports.
 */
import path from "node:path";
import type { EnvironmentModuleNode, ViteDevServer } from "vite";
import { under } from "../shared/base.ts";
import type { PageSources, SourceModule } from "../shared/bridge.ts";
import type { LoadedConfig } from "./config.ts";

const CODE = /\.[cm]?[jt]sx?$/;

export interface ImportOptions {
  /** The project's `resolve.alias` entries that name a folder. */
  aliases: readonly { find: string; replacement: string }[];
  /** The folder the file that imports is in. */
  folder: string;
}

const posix = (value: string) => value.split(path.sep).join("/");

/**
 * What an import of `file` says. An alias of the project's that covers the
 * file is used, since that is how the project writes it and it holds
 * wherever the page ends up. Otherwise it is the path from `folder`.
 */
export function importFrom(file: string, options: ImportOptions): { from: string; relative?: true } {
  const bare = posix(file).replace(CODE, "").replace(/\/index$/, "");
  const aliases = options.aliases.map((alias) => ({ find: alias.find.replace(/\/+$/, ""), base: posix(alias.replacement).replace(/\/+$/, "") })).toSorted((a, b) => b.base.length - a.base.length);
  for (const alias of aliases) {
    if (!alias.find || !alias.base) continue;
    if (bare === alias.base) return { from: alias.find };
    if (bare.startsWith(`${alias.base}/`)) return { from: `${alias.find}/${bare.slice(alias.base.length + 1)}` };
  }
  const relative = posix(path.relative(options.folder, bare)) || ".";
  return { from: relative.startsWith(".") ? relative : `./${relative}`, relative: true };
}

/** The address the page has this module under. Vite adds the time of a module's last hot update, and the page loaded it that way. */
function addressOf(module: EnvironmentModuleNode, base: string): string {
  const address = under(base, module.url);
  if (module.lastHMRTimestamp <= 0) return address;
  return `${address}${address.includes("?") ? "&" : "?"}t=${module.lastHMRTimestamp}`;
}

/** The modules the definitions reach, nearest first, each with what an import of it says. */
export async function pageSources(server: ViteDevServer, config: LoadedConfig, root: string, base = "/"): Promise<PageSources> {
  const folder = config.pages ?? root;
  const sources: PageSources = { modules: [], folder: posix(path.relative(root, folder)) };
  if (!config.components) return sources;
  const environment = server.environments.client;
  const first = await environment.moduleGraph.getModuleByUrl(config.components);
  if (!first) return sources;

  const options: ImportOptions = {
    aliases: server.config.resolve.alias.flatMap((alias) => (typeof alias.find === "string" && path.isAbsolute(alias.replacement) ? [{ find: alias.find, replacement: alias.replacement }] : [])),
    folder,
  };
  // A package Vite has bundled for the page is one file, and is imported by the package's name.
  const optimizer = environment.depsOptimizer;
  const packages = new Map<string, string>();
  for (const info of Object.values({ ...optimizer?.metadata.optimized, ...optimizer?.metadata.discovered })) packages.set(posix(info.file), info.id);

  /** A module of the project's own code, as opposed to a package, a stylesheet or a picture. */
  const isOwn = (module: EnvironmentModuleNode): module is EnvironmentModuleNode & { file: string; id: string } =>
    module.type === "js" && module.file !== null && module.id === module.file && !module.id.includes("\0") && CODE.test(module.file) && !module.file.includes("/node_modules/") && !optimizer?.isOptimizedDepFile(module.file);

  const sourceOf = (module: EnvironmentModuleNode): SourceModule | undefined => {
    const name = module.file === null ? undefined : packages.get(posix(module.file));
    if (name !== undefined) return { url: addressOf(module, base), from: name };
    return isOwn(module) ? { url: addressOf(module, base), ...importFrom(module.file, options) } : undefined;
  };

  const seen = new Set([first]);
  const queue = [first];
  for (let at = 0; at < queue.length; at += 1) {
    const module = queue[at] as EnvironmentModuleNode;
    const source = sourceOf(module);
    if (source) sources.modules.push(source);
    // Only the project's own code is followed, and only what it imports outright: a module it would load later has not run yet.
    if (!isOwn(module)) continue;
    const outright = (module as { staticImportedUrls?: Set<string> }).staticImportedUrls;
    for (const next of module.importedModules) {
      if (seen.has(next) || (outright && !outright.has(next.url))) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return sources;
}
