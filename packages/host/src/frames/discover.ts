import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Problem, Viewport } from "@matter/protocol";
import { FRAMES_DIR, framesFileKey, isFramesFile, toPosix } from "../paths.ts";
import { parseFramesFile } from "./parse.ts";

export const DEFAULT_VIEWPORT: Viewport = { width: 1280, height: 800 };

/** A frame found in the project, before it has a position on the canvas. */
export interface DiscoveredFrame {
  id: string;
  file: string;
  exportName: string;
  name: string;
  group: string;
  width: number;
  height: number;
}

export interface Discovery {
  frames: DiscoveredFrame[];
  problems: Problem[];
}

/** Find every frame in a project by reading its frames files. Nothing is executed. */
export async function discoverFrames(root: string): Promise<Discovery> {
  const files = await listFramesFiles(root);
  const frames: DiscoveredFrame[] = [];
  const problems: Problem[] = [];

  for (const file of files) {
    let source: string;
    try {
      source = await readFile(path.join(root, file), "utf8");
    } catch (error) {
      problems.push({ file, message: `Could not read the file: ${errorMessage(error)}` });
      continue;
    }

    const parsed = parseFramesFile(file, source);
    for (const message of parsed.errors) problems.push({ file, message });

    const key = framesFileKey(file);
    const group = parsed.title ?? humanize(path.posix.basename(key));
    for (const frame of parsed.frames) {
      const viewport = frame.viewport ?? DEFAULT_VIEWPORT;
      frames.push({
        id: `${key}#${frame.exportName}`,
        file,
        exportName: frame.exportName,
        name: frame.name ?? humanize(frame.exportName),
        group,
        width: viewport.width,
        height: viewport.height,
      });
    }
  }

  return { frames, problems };
}

async function listFramesFiles(root: string): Promise<string[]> {
  let entries: string[];
  try {
    entries = await readdir(path.join(root, FRAMES_DIR), { recursive: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  return entries
    .map((entry) => `${FRAMES_DIR}/${toPosix(entry)}`)
    .filter(isFramesFile)
    .toSorted();
}

/** `signInMobile` and `sign-in_mobile` both become `Sign in mobile`. */
export function humanize(identifier: string): string {
  const words = identifier
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((word) => (word === word.toUpperCase() && word.length > 1 ? word : word.toLowerCase()));
  if (words.length === 0) return identifier;
  const sentence = words.join(" ");
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
