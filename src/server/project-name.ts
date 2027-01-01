import { readFileSync } from "node:fs";
import path from "node:path";

/** What a project is called: the name in its package.json, or else its folder's. */
export function projectName(root: string): string {
  try {
    const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { name?: unknown };
    if (typeof manifest.name === "string" && manifest.name) return manifest.name;
  } catch {
    // No package.json: the folder's name will do.
  }
  return path.basename(root);
}

/** A package's name without the scope it is published under. */
export const withoutScope = (name: string): string => name.replace(/^@[^/]+\//, "");
