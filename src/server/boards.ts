/** The boards of a project that is asleep, read from its folder. */
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import type { BoardSummary } from "../shared/hub.ts";
import { BoardStore } from "./store.ts";

/** Lists are kept until a file changes: a name is inside its board, and a board can be large. */
const kept = new Map<string, { stamp: string; boards: BoardSummary[] }>();

const written = async (file: string): Promise<{ mtimeMs: number; size: number } | undefined> => stat(file).catch(() => undefined);

/** The boards in `dir`, which is the folder a project keeps its `boards/` in, in their order. */
export async function boardsIn(dir: string): Promise<BoardSummary[]> {
  const store = new BoardStore(dir);
  const names = (await readdir(store.boardsDir).catch(() => [] as string[])).filter((name) => store.boardIdOf(path.join(store.boardsDir, name)) !== undefined);
  const files = await Promise.all([store.orderFile, ...names.map((name) => path.join(store.boardsDir, name))].map(async (file) => ({ file, at: await written(file) })));
  const stamp = files.map(({ file, at }) => `${file}:${at?.mtimeMs ?? ""}:${at?.size ?? ""}`).join("\n");
  const before = kept.get(dir);
  if (before?.stamp === stamp) return before.boards;
  const modified = new Map(files.map(({ file, at }) => [file, at?.mtimeMs ?? 0]));
  const boards = (await store.list()).map((board) => ({ ...board, modified: new Date(modified.get(store.boardFile(board.id)) ?? 0).toISOString() }));
  kept.set(dir, { stamp, boards });
  return boards;
}

/** What is in one board's file, or nothing when there is no such board. Read from the folder, so a look at it wakes nothing. */
export async function boardText(dir: string, id: string): Promise<string | undefined> {
  return new BoardStore(dir).read(id);
}
