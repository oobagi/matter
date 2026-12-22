import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { BOARD_VERSION, isBoardId, parseBoard, serializeBoard, slugify } from "../shared/board.ts";
import type { BoardInfo } from "../shared/bridge.ts";

const IMAGE_TYPES: Readonly<Record<string, string>> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".svg": "image/svg+xml",
};

export function imageType(file: string): string | undefined {
  return IMAGE_TYPES[path.extname(file).toLowerCase()];
}

/** A safe file name for an asset: the picture's own name, lowercased, with nothing a path could misuse. */
export function assetName(name: string): string {
  const extension = path.extname(name).toLowerCase();
  const stem = slugify(path.basename(name, path.extname(name)));
  return `${stem === "board" ? "image" : stem}${extension in IMAGE_TYPES ? extension : ".png"}`;
}

/** The boards and assets of one project, as files in its `matter/` folder. */
export class BoardStore {
  readonly dir: string;
  readonly boardsDir: string;
  readonly assetsDir: string;
  /** The text Matter itself last wrote to each board, so its own saves are not mistaken for outside edits. */
  private readonly written = new Map<string, string>();

  constructor(dir: string) {
    this.dir = dir;
    this.boardsDir = path.join(dir, "boards");
    this.assetsDir = path.join(dir, "assets");
  }

  boardFile(id: string): string {
    return path.join(this.boardsDir, `${id}.json`);
  }

  /** The board a file holds, or nothing when the file is not a board. */
  boardIdOf(file: string): string | undefined {
    if (path.dirname(file) !== this.boardsDir || !file.endsWith(".json")) return undefined;
    const id = path.basename(file, ".json");
    return isBoardId(id) ? id : undefined;
  }

  async list(): Promise<BoardInfo[]> {
    let names: string[];
    try {
      names = await readdir(this.boardsDir);
    } catch {
      return [];
    }
    const ids = names.map((name) => this.boardIdOf(path.join(this.boardsDir, name))).filter((id) => id !== undefined);
    const boards: BoardInfo[] = [];
    for (const id of ids.toSorted((a, b) => a.localeCompare(b))) boards.push({ id, name: (await this.nameOf(id)) ?? id });
    return boards;
  }

  private async nameOf(id: string): Promise<string | undefined> {
    try {
      const board = JSON.parse(await readFile(this.boardFile(id), "utf8")) as { name?: unknown };
      return typeof board.name === "string" && board.name.trim() ? board.name.trim() : undefined;
    } catch {
      return undefined;
    }
  }

  async read(id: string): Promise<string | undefined> {
    if (!isBoardId(id)) return undefined;
    try {
      return await readFile(this.boardFile(id), "utf8");
    } catch {
      return undefined;
    }
  }

  /** Write through a temporary file, so a reader never sees half a board. */
  async write(id: string, text: string): Promise<void> {
    if (!isBoardId(id)) throw new Error("That is not a board name.");
    await mkdir(this.boardsDir, { recursive: true });
    const temporary = path.join(this.boardsDir, `.${id}.${randomBytes(4).toString("hex")}.tmp`);
    this.written.set(id, text);
    await writeFile(temporary, text, "utf8");
    await rename(temporary, this.boardFile(id));
  }

  /** True when `text` is what Matter itself last saved for this board. */
  isOwnWrite(id: string, text: string): boolean {
    return this.written.get(id) === text;
  }

  async create(name: string): Promise<BoardInfo> {
    const clean = name.trim() || "Untitled";
    const base = slugify(clean);
    let id = base;
    for (let count = 2; existsSync(this.boardFile(id)); count += 1) id = `${base}-${count}`;
    await this.write(id, serializeBoard({ version: BOARD_VERSION, name: clean, items: [] }));
    return { id, name: clean };
  }

  /**
   * Give a board a new name. Its file takes the name too when that file name is free,
   * so `matter/boards/` reads like the list in the app.
   */
  async rename(id: string, name: string): Promise<BoardInfo> {
    const clean = name.trim() || "Untitled";
    const text = await this.read(id);
    if (text === undefined) return this.create(clean);
    const { board } = parseBoard(text, clean);
    const base = slugify(clean);
    let next = base;
    for (let count = 2; next !== id && existsSync(this.boardFile(next)); count += 1) next = `${base}-${count}`;
    await this.write(next, serializeBoard({ ...board, name: clean }));
    if (next !== id) {
      this.written.delete(id);
      await rm(this.boardFile(id), { force: true });
    }
    return { id: next, name: clean };
  }

  /** A deleted board is moved to `matter/.trash/`, so one wrong click loses nothing. */
  async remove(id: string): Promise<void> {
    if (!isBoardId(id) || !existsSync(this.boardFile(id))) return;
    const trash = path.join(this.dir, ".trash");
    await mkdir(trash, { recursive: true });
    this.written.delete(id);
    await rename(this.boardFile(id), path.join(trash, `${id}-${Date.now()}.json`));
  }

  /**
   * Keep a picture in `matter/assets/` and return the `src` a board uses for
   * it. The same picture saved twice is kept once.
   */
  async saveAsset(name: string, bytes: Buffer): Promise<string> {
    await mkdir(this.assetsDir, { recursive: true });
    const wanted = assetName(name);
    const extension = path.extname(wanted);
    const stem = path.basename(wanted, extension);
    const digest = createHash("sha1").update(bytes).digest("hex");
    let file = wanted;
    for (let count = 2; existsSync(path.join(this.assetsDir, file)); count += 1) {
      const existing = await readFile(path.join(this.assetsDir, file));
      if (createHash("sha1").update(existing).digest("hex") === digest) return `assets/${file}`;
      file = `${stem}-${count}${extension}`;
    }
    await writeFile(path.join(this.assetsDir, file), bytes);
    return `assets/${file}`;
  }

  /** The file behind an asset address, or nothing when the name tries to leave the folder. */
  assetFile(name: string): string | undefined {
    const file = path.join(this.assetsDir, name);
    return path.dirname(file) === this.assetsDir && imageType(file) ? file : undefined;
  }
}
