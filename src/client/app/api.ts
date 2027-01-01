import { PATHS, type BoardInfo, type PageSources, type ProjectInfo, type ServerEvent } from "../../shared/bridge.ts";
import { here } from "./base.ts";

/** What this window goes by when it saves, so it knows its own saves from another window's. New each time the page loads. */
export const WINDOW_ID = Math.random().toString(36).slice(2);

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(here(PATHS.api) + path, init);
  if (!response.ok) throw new Error((await response.text()) || `The request failed (${response.status}).`);
  return response;
}

export const api = {
  info: async (): Promise<ProjectInfo> => (await request("info")).json() as Promise<ProjectInfo>,
  boards: async (): Promise<BoardInfo[]> => (await request("boards")).json() as Promise<BoardInfo[]>,
  /** The board's file as text, or nothing when there is no such file yet. */
  async read(id: string): Promise<string | undefined> {
    const response = await fetch(`${here(PATHS.api)}boards/${encodeURIComponent(id)}`);
    return response.status === 200 ? response.text() : undefined;
  },
  write: (id: string, text: string, keepalive = false) => request(`boards/${encodeURIComponent(id)}?by=${WINDOW_ID}`, { method: "PUT", body: text, keepalive }),
  create: async (name: string): Promise<BoardInfo> => (await request("boards", { method: "POST", body: JSON.stringify({ name }) })).json() as Promise<BoardInfo>,
  /** Rename a board. Its file is renamed with it, so the answer carries the board's new id. */
  rename: async (id: string, name: string): Promise<BoardInfo> => (await request(`boards/${encodeURIComponent(id)}?by=${WINDOW_ID}`, { method: "PATCH", body: JSON.stringify({ name }) })).json() as Promise<BoardInfo>,
  /** A copy of a board, listed under the one it was made from. */
  duplicate: async (from: string): Promise<BoardInfo> => (await request("boards", { method: "POST", body: JSON.stringify({ from }) })).json() as Promise<BoardInfo>,
  /** Put the boards in this order. The answer is the list as it now is. */
  order: async (order: readonly string[]): Promise<BoardInfo[]> => (await request("boards", { method: "PUT", body: JSON.stringify({ order }) })).json() as Promise<BoardInfo[]>,
  /** Delete a board. Its file goes to the project's trash, and the answer says what `restore` needs to bring it back. */
  remove: async (id: string): Promise<{ trashed?: string; at?: number }> => (await request(`boards/${encodeURIComponent(id)}`, { method: "DELETE" })).json() as Promise<{ trashed?: string; at?: number }>,
  /** Bring a deleted board back to the place in the list it had. */
  restore: async (trashed: string, at: number): Promise<BoardInfo> => (await request("boards", { method: "POST", body: JSON.stringify({ trashed, at }) })).json() as Promise<BoardInfo>,
  /** Save a picture in the project and get back the `src` a board uses for it. */
  async upload(file: Blob, name: string): Promise<string> {
    const response = await request(`assets?name=${encodeURIComponent(name)}`, { method: "POST", body: file });
    return ((await response.json()) as { src: string }).src;
  },
  /** The project's modules a page's components may come from, for the export. */
  sources: async (): Promise<PageSources> => (await request("sources")).json() as Promise<PageSources>,
  /** Hear about board files as they change on disk. `onOpen` is called each time the stream opens: again after a phone slept, when what it would have said meanwhile was lost. */
  listen(onEvent: (event: ServerEvent) => void, onOpen: () => void): () => void {
    const source = new EventSource(`${here(PATHS.api)}events`);
    source.onopen = onOpen;
    source.onmessage = (message) => onEvent(JSON.parse(String(message.data)) as ServerEvent);
    return () => source.close();
  },
};

/** The address a browser loads an image item from. */
export function imageUrl(src: string): string {
  if (/^(?:https?:|data:|blob:|\/\/)/.test(src)) return src;
  // A file of the project's own, named from its root.
  if (src.startsWith("/")) return here(src);
  return here(PATHS.assets) + src.replace(/^assets\//, "").split("/").map(encodeURIComponent).join("/");
}
