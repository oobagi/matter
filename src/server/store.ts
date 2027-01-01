import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/** The folder a project keeps its boards in, when it names none. */
export const USUAL_DIR = ".matter";
/** What that folder was called before. A project that has one, and no `.matter`, goes on using it. */
const EARLIER_DIR = "matter";

/** Where the boards of the project in `base` are kept, when its config does not say. */
export function usualDir(base: string): string {
  const now = path.join(base, USUAL_DIR);
  const before = path.join(base, EARLIER_DIR);
  return !existsSync(now) && existsSync(path.join(before, "boards")) ? before : now;
}

/** Where a project's boards are, going by the folder it last said (`said`) for as long as that folder is there. One that was renamed since is looked for again. */
export function boardsDirOf(root: string, said?: string): string {
  return said && existsSync(said) ? said : usualDir(root);
}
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
  /** The order the boards are listed in. A board it does not name comes after the ones it does, by its file name. */
  readonly orderFile: string;
  /** The text Matter itself last wrote to each board and the window that asked for it, so its own saves are not mistaken for outside edits. */
  private readonly written = new Map<string, { text: string; by: string }>();

  constructor(dir: string) {
    this.dir = dir;
    this.boardsDir = path.join(dir, "boards");
    this.assetsDir = path.join(dir, "assets");
    this.orderFile = path.join(dir, "boards.json");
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
    const there = new Set(ids);
    const placed = (await this.readOrder()).filter((id) => there.has(id));
    const rest = ids.filter((id) => !placed.includes(id)).toSorted((a, b) => a.localeCompare(b));
    const boards: BoardInfo[] = [];
    for (const id of [...placed, ...rest]) boards.push({ id, name: (await this.nameOf(id)) ?? id });
    return boards;
  }

  private async readOrder(): Promise<string[]> {
    try {
      const value = JSON.parse(await readFile(this.orderFile, "utf8")) as { order?: unknown };
      return Array.isArray(value.order) ? [...new Set(value.order.filter((id): id is string => typeof id === "string" && isBoardId(id)))] : [];
    } catch {
      return [];
    }
  }

  /** Keep the order the boards are in, one to a line, so a change reads well in a diff. */
  private async writeOrder(ids: readonly string[]): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    const lines = ids.map((id) => `    ${JSON.stringify(id)}`);
    const text = `{\n  "order": ${lines.length > 0 ? `[\n${lines.join(",\n")}\n  ]` : "[]"}\n}\n`;
    const temporary = path.join(this.dir, `.boards.${randomBytes(4).toString("hex")}.tmp`);
    await writeFile(temporary, text, "utf8");
    await rename(temporary, this.orderFile);
  }

  /** Change the list as it stands now, and keep the result. */
  private async reorder(change: (ids: string[]) => string[]): Promise<void> {
    await this.writeOrder(change((await this.list()).map((board) => board.id)));
  }

  /** Put the boards in this order. A board that is left out keeps its place after the ones that are named. */
  async order(ids: readonly string[]): Promise<BoardInfo[]> {
    await this.reorder((now) => [...ids.filter((id) => now.includes(id)), ...now.filter((id) => !ids.includes(id))]);
    return this.list();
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

  /** Write through a temporary file, so a reader never sees half a board. `by` is the window that asked for it. */
  async write(id: string, text: string, by = ""): Promise<void> {
    if (!isBoardId(id)) throw new Error("That is not a board name.");
    await mkdir(this.boardsDir, { recursive: true });
    const temporary = path.join(this.boardsDir, `.${id}.${randomBytes(4).toString("hex")}.tmp`);
    this.written.set(id, { text, by });
    await writeFile(temporary, text, "utf8");
    await rename(temporary, this.boardFile(id));
  }

  /** The window that saved `text`, when it is what Matter itself last wrote to this board. Nothing when it came from outside. */
  writerOf(id: string, text: string): string | undefined {
    const last = this.written.get(id);
    return last?.text === text ? last.by : undefined;
  }

  /** A file name for a board of this name that no board has yet. */
  private freeId(name: string): string {
    const base = slugify(name);
    let id = base;
    for (let count = 2; existsSync(this.boardFile(id)); count += 1) id = `${base}-${count}`;
    return id;
  }

  /** A new board goes last in the list. */
  async create(name: string): Promise<BoardInfo> {
    const clean = name.trim() || "Untitled";
    const before = (await this.list()).map((board) => board.id);
    const id = this.freeId(clean);
    await this.write(id, serializeBoard({ version: BOARD_VERSION, name: clean, items: [] }));
    await this.writeOrder([...before, id]);
    return { id, name: clean };
  }

  /** A copy of a board, with everything on it, listed right under the one it was made from. */
  async duplicate(id: string): Promise<BoardInfo | undefined> {
    const text = await this.read(id);
    if (text === undefined) return undefined;
    const before = (await this.list()).map((board) => board.id);
    const { board } = parseBoard(text, id);
    const taken = new Set(await Promise.all(before.map(async (other) => (await this.nameOf(other)) ?? other)));
    let name = `${board.name} copy`;
    for (let count = 2; taken.has(name); count += 1) name = `${board.name} copy ${count}`;
    const copy = this.freeId(name);
    await this.write(copy, serializeBoard({ ...board, name }));
    const at = before.indexOf(id);
    await this.writeOrder([...before.slice(0, at + 1), copy, ...before.slice(at + 1)]);
    return { id: copy, name };
  }

  /**
   * Give a board a new name. Its file takes the name too when that file name is free,
   * so `.matter/boards/` reads like the list in the app.
   */
  async rename(id: string, name: string, by = ""): Promise<BoardInfo> {
    const clean = name.trim() || "Untitled";
    const text = await this.read(id);
    if (text === undefined) return this.create(clean);
    const { board } = parseBoard(text, clean);
    const base = slugify(clean);
    let next = base;
    for (let count = 2; next !== id && existsSync(this.boardFile(next)); count += 1) next = `${base}-${count}`;
    const before = (await this.list()).map((other) => other.id);
    await this.write(next, serializeBoard({ ...board, name: clean }), by);
    if (next !== id) {
      this.written.delete(id);
      await rm(this.boardFile(id), { force: true });
      // It keeps its place in the list under its new file name.
      await this.writeOrder(before.map((other) => (other === id ? next : other)));
    }
    return { id: next, name: clean };
  }

  /**
   * A deleted board is moved to `.matter/.trash/`, so one wrong click loses
   * nothing. The answer names the file it became, which `restore` takes to
   * put the board back.
   */
  async remove(id: string): Promise<{ trashed: string; at: number } | undefined> {
    if (!isBoardId(id) || !existsSync(this.boardFile(id))) return undefined;
    const before = (await this.list()).map((board) => board.id);
    const trash = path.join(this.dir, ".trash");
    await mkdir(trash, { recursive: true });
    this.written.delete(id);
    const trashed = `${id}-${Date.now()}.json`;
    await rename(this.boardFile(id), path.join(trash, trashed));
    if (existsSync(this.orderFile)) await this.writeOrder(before.filter((other) => other !== id));
    return { trashed, at: before.indexOf(id) };
  }

  /** Bring a deleted board back from the trash, to the place in the list it had. */
  async restore(trashed: string, at: number): Promise<BoardInfo | undefined> {
    const file = path.join(this.dir, ".trash", trashed);
    const named = /^(.+)-\d+\.json$/.exec(trashed)?.[1];
    if (path.dirname(file) !== path.join(this.dir, ".trash") || named === undefined || !isBoardId(named) || !existsSync(file)) return undefined;
    const before = (await this.list()).map((board) => board.id);
    let id = named;
    for (let count = 2; existsSync(this.boardFile(id)); count += 1) id = `${named}-${count}`;
    await mkdir(this.boardsDir, { recursive: true });
    await rename(file, this.boardFile(id));
    const place = Math.max(0, Math.min(before.length, Math.round(at)));
    await this.writeOrder([...before.slice(0, place), id, ...before.slice(place)]);
    return { id, name: (await this.nameOf(id)) ?? id };
  }

  /**
   * Keep a picture in `.matter/assets/` and return the `src` a board uses for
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
