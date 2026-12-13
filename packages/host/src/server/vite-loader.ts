import { readFile } from "node:fs/promises";
import { findPackageJSON } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { CommandError } from "@matter/protocol";

type Vite = typeof import("vite");

const MIN_VITE_MAJOR = 6;

/**
 * Load Vite from the project being opened, not from Matter.
 *
 * A project's config and plugins are written against the Vite it has installed,
 * so running any other copy risks subtle breakage. Using the project's own
 * toolchain also means a frame renders exactly the way the app does.
 */
export async function loadProjectVite(root: string): Promise<Vite> {
  const packageJsonPath = findDependency(root, "vite");
  if (!packageJsonPath) {
    throw new CommandError(
      "unsupported_project",
      "This folder does not have Vite installed. Matter works with Vite + React projects. If this is one, install its dependencies first.",
    );
  }
  if (!findDependency(root, "react-dom")) {
    throw new CommandError(
      "unsupported_project",
      "This folder does not have React installed. Matter works with Vite + React projects.",
    );
  }

  const manifest = JSON.parse(await readFile(packageJsonPath, "utf8")) as PackageManifest;
  const major = Number.parseInt(String(manifest.version ?? "").split(".")[0] ?? "", 10);
  if (!Number.isInteger(major) || major < MIN_VITE_MAJOR) {
    throw new CommandError(
      "unsupported_project",
      `This project uses Vite ${manifest.version ?? "(unknown version)"}. Matter needs Vite ${MIN_VITE_MAJOR} or newer.`,
    );
  }

  const entry = resolveEsmEntry(manifest);
  if (!entry) {
    throw new CommandError("unsupported_project", "Could not find the entry point of this project's Vite.");
  }
  const entryPath = path.join(path.dirname(packageJsonPath), entry);
  return (await import(pathToFileURL(entryPath).href)) as Vite;
}

function findDependency(root: string, name: string): string | undefined {
  try {
    return findPackageJSON(name, pathToFileURL(path.join(root, "package.json")));
  } catch {
    return undefined;
  }
}

export interface PackageManifest {
  version?: string;
  main?: string;
  module?: string;
  exports?: unknown;
}

/** Find the file an `import "pkg"` would load, from the package's own manifest. */
export function resolveEsmEntry(manifest: PackageManifest): string | undefined {
  const exported = manifest.exports;
  const root =
    typeof exported === "object" && exported !== null && "." in exported
      ? (exported as Record<string, unknown>)["."]
      : exported;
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
