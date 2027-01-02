/** What the home page asks of the hub, and what it is told. */
import { useEffect, useState } from "react";
import type { BoardInfo } from "../shared/bridge.ts";
import { HUB_API, type HubState } from "../shared/hub.ts";

/** The hub's state, told again each time it changes. Nothing is listened for while the page is out of sight. */
export function useHub(): HubState | undefined {
  const [state, setState] = useState<HubState>();
  useEffect(() => {
    let stream: EventSource | undefined;
    const follow = () => {
      if (document.hidden) {
        stream?.close();
        stream = undefined;
        return;
      }
      if (stream) return;
      stream = new EventSource(`${HUB_API}events`);
      stream.onmessage = (event) => setState(JSON.parse(String(event.data)) as HubState);
    };
    follow();
    document.addEventListener("visibilitychange", follow);
    return () => {
      document.removeEventListener("visibilitychange", follow);
      stream?.close();
    };
  }, []);
  return state;
}

/** Ask the hub to change something. What it answers is thrown as words when it says no. */
async function change(method: "POST" | "DELETE", route: string, body?: unknown): Promise<unknown> {
  const answer = await fetch(HUB_API + route, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  if (!answer.ok) throw new Error(await answer.text());
  return answer.json();
}

export const addProject = (root: string) => change("POST", "projects", { root });
export const stopProject = (id: string) => change("POST", `projects/${id}/stop`);
export const makeBoard = (id: string) => change("POST", `projects/${id}/boards`, { name: "" }) as Promise<BoardInfo>;

/** What is in one board's file. */
export async function boardText(project: string, board: string): Promise<string> {
  const answer = await fetch(`${HUB_API}projects/${project}/boards/${encodeURIComponent(board)}`);
  if (!answer.ok) throw new Error(await answer.text());
  return answer.text();
}

/** Where the picture a project has for itself is. `tag` is what the hub said of it, so a picture that changed is asked for again. */
export const iconAddress = (id: string, tag: string) => `${HUB_API}projects/${id}/icon?v=${encodeURIComponent(tag)}`;
/** The same for a server the hub did not start, which is known by its process. */
export const otherIconAddress = (pid: number, tag: string) => `${HUB_API}others/${pid}/icon?v=${encodeURIComponent(tag)}`;

export const projectAddress = (id: string) => `/${id}/`;
export const boardAddress = (id: string, board: string) => `/${id}/?board=${encodeURIComponent(board)}`;
