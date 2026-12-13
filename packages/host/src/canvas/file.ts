import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { canvasFile, emptyCanvasFile, type CanvasFile } from "@matter/protocol";
import { CANVAS_FILE } from "../paths.ts";

export type CanvasFileState =
  | { status: "ok"; file: CanvasFile }
  /** The file exists but cannot be used. It is left untouched until a person fixes it. */
  | { status: "invalid"; message: string };

/** Read `matter/canvas.json`. A missing file is fine and reads as an empty canvas. */
export async function readCanvasFile(root: string): Promise<CanvasFileState> {
  let text: string;
  try {
    text = await readFile(path.join(root, CANVAS_FILE), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { status: "ok", file: emptyCanvasFile() };
    }
    throw error;
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { status: "invalid", message: "It is not valid JSON." };
  }

  const parsed = canvasFile.safeParse(json);
  if (!parsed.success) {
    const version = (json as { version?: unknown } | null)?.version;
    const message =
      typeof version === "number" && version > 1
        ? "It was written by a newer version of Matter."
        : "It does not match the expected format.";
    return { status: "invalid", message };
  }
  return { status: "ok", file: parsed.data };
}

/**
 * Write `matter/canvas.json`.
 *
 * Keys are sorted and numbers are whole so that moving one frame changes one
 * line in a diff. The write goes to a temporary file first and is then renamed,
 * so a crash can never leave a half-written canvas behind.
 */
export async function writeCanvasFile(root: string, file: CanvasFile): Promise<void> {
  const target = path.join(root, CANVAS_FILE);
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${process.pid}.tmp`;
  await writeFile(temporary, serializeCanvasFile(file), "utf8");
  await rename(temporary, target);
}

export function serializeCanvasFile(file: CanvasFile): string {
  const frames: CanvasFile["frames"] = {};
  for (const id of Object.keys(file.frames).toSorted()) {
    const placement = file.frames[id];
    if (placement) frames[id] = { x: Math.round(placement.x), y: Math.round(placement.y) };
  }
  return `${JSON.stringify({ version: file.version, frames }, null, 2)}\n`;
}
