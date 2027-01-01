import { realpathSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { findPackageJSON } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

type Vite = typeof import("vite");

const MIN_VITE_MAJOR = 6;

export interface LoadedVite {
  vite: Vite;
  /** True when the project has its own Vite, so its config, plugins and aliases apply. */
  own: boolean;
  version: string;
  /** True when the project can draw React components. */
  react: boolean;
}

/**
 * Use the project's own Vite when it has one. A project's config and plugins
 * are written against the Vite it installed, so components then build exactly
 * the way the app does. A project without Vite still gets the canvas, served
 * by the Vite that ships with Matter.
 */
export async function loadVite(root: string): Promise<LoadedVite> {
  const react = Boolean(findDependency(root, "react")) && Boolean(findDependency(root, "react-dom"));
  const manifestPath = findDependency(root, "vite");
  if (!manifestPath) {
    const vite = await import("vite");
    return { vite, own: false, version: vite.version, react };
  }

  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as PackageManifest;
  const version = String(manifest.version ?? "");
  const major = Number.parseInt(version.split(".")[0] ?? "", 10);
  if (!Number.isInteger(major) || major < MIN_VITE_MAJOR) {
    throw new Error(`This project uses Vite ${version || "(unknown version)"}. Matter needs Vite ${MIN_VITE_MAJOR} or newer.`);
  }
  const entry = resolveEsmEntry(manifest);
  if (!entry) throw new Error("Could not find the entry point of this project's Vite.");
  const vite = (await import(pathToFileURL(path.join(path.dirname(manifestPath), entry)).href)) as Vite;
  return { vite, own: true, version, react };
}

/**
 * The real path of a dependency's package.json, as the project would find it.
 * pnpm hands back a symlink; its real path is the one whose neighbors can be
 * resolved, so it is followed here once.
 */
export function findDependency(root: string, name: string): string | undefined {
  try {
    const found = findPackageJSON(name, pathToFileURL(path.join(root, "package.json")));
    return found ? realpathSync(found) : undefined;
  } catch {
    return undefined;
  }
}

export interface PackageManifest {
  name?: string;
  version?: string;
  main?: string;
  module?: string;
  exports?: unknown;
}

/** Find the file an `import "pkg"` would load, from the package's own manifest. */
export function resolveEsmEntry(manifest: PackageManifest): string | undefined {
  const exported = manifest.exports;
  const root = typeof exported === "object" && exported !== null && "." in exported ? (exported as Record<string, unknown>)["."] : exported;
  return pickCondition(root) ?? manifest.module ?? manifest.main;
}

function pickCondition(target: unknown): string | undefined {
  if (typeof target === "string") return target;
  if (Array.isArray(target)) {
    for (const item of target) {
      const picked = pickCondition(item);
      if (picked) return picked;
    }
    return undefined;
  }
  if (typeof target !== "object" || target === null) return undefined;
  const conditions = target as Record<string, unknown>;
  for (const condition of ["import", "node", "default"]) {
    const picked = pickCondition(conditions[condition]);
    if (picked) return picked;
  }
  return undefined;
}
