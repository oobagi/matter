import { PATHS, type BoardInfo, type PageSources, type ProjectInfo, type ServerEvent } from "../../shared/bridge.ts";

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(PATHS.api + path, init);
  if (!response.ok) throw new Error((await response.text()) || `The request failed (${response.status}).`);
  return response;
}

export const api = {
  info: async (): Promise<ProjectInfo> => (await request("info")).json() as Promise<ProjectInfo>,
  boards: async (): Promise<BoardInfo[]> => (await request("boards")).json() as Promise<BoardInfo[]>,
  /** The board's file as text, or nothing when there is no such file yet. */
  async read(id: string): Promise<string | undefined> {
    const response = await fetch(`${PATHS.api}boards/${encodeURIComponent(id)}`);
    return response.status === 200 ? response.text() : undefined;
  },
  write: (id: string, text: string, keepalive = false) => request(`boards/${encodeURIComponent(id)}`, { method: "PUT", body: text, keepalive }),
  create: async (name: string): Promise<BoardInfo> => (await request("boards", { method: "POST", body: JSON.stringify({ name }) })).json() as Promise<BoardInfo>,
  /** Rename a board. Its file is renamed with it, so the answer carries the board's new id. */
  rename: async (id: string, name: string): Promise<BoardInfo> => (await request(`boards/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ name }) })).json() as Promise<BoardInfo>,
  remove: (id: string) => request(`boards/${encodeURIComponent(id)}`, { method: "DELETE" }),
  /** Save a picture in the project and get back the `src` a board uses for it. */
  async upload(file: Blob, name: string): Promise<string> {
    const response = await request(`assets?name=${encodeURIComponent(name)}`, { method: "POST", body: file });
    return ((await response.json()) as { src: string }).src;
  },
  /** The project's modules a page's components may come from, for the export. */
  sources: async (): Promise<PageSources> => (await request("sources")).json() as Promise<PageSources>,
  /** Hear about board files as they change on disk. */
  listen(onEvent: (event: ServerEvent) => void): () => void {
    const source = new EventSource(`${PATHS.api}events`);
    source.onmessage = (message) => onEvent(JSON.parse(String(message.data)) as ServerEvent);
    return () => source.close();
  },
};

/** The address a browser loads an image item from. */
export function imageUrl(src: string): string {
  if (/^(?:https?:|data:|blob:|\/)/.test(src)) return src;
  return PATHS.assets + src.replace(/^assets\//, "").split("/").map(encodeURIComponent).join("/");
}
