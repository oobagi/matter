import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Matter's own version, from the package this file is in, built or not. */
export function matterVersion(): string {
  for (let dir = path.dirname(fileURLToPath(import.meta.url)); dir !== path.dirname(dir); dir = path.dirname(dir)) {
    try {
      const manifest = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8")) as { name?: unknown; version?: unknown };
      if (manifest.name === "matter-canvas" && typeof manifest.version === "string") return manifest.version;
    } catch {
      // Not in this folder.
    }
  }
  return "unknown";
}
