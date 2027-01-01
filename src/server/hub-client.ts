/** How the command line talks to a hub that is already running. */
import { HUB_API, type HubState, type ProjectState } from "../shared/hub.ts";
import { hubPort } from "./hub.ts";
import { isAlive, readRecords } from "./records.ts";

const ANSWER_MS = 5_000;

export interface FoundHub {
  url: string;
  state: HubState;
}

async function ask(url: string): Promise<FoundHub | undefined> {
  try {
    const answer = await fetch(`${url}${HUB_API.slice(1)}state`, { signal: AbortSignal.timeout(ANSWER_MS) });
    const state = (await answer.json()) as Partial<HubState>;
    return answer.ok && typeof state.hub?.pid === "number" ? { url, state: state as HubState } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The hub that is running, or nothing. It is found by its run record. With `visit`, its usual address is asked as
 * well, which starts one that the system holds the port for.
 */
export async function findHub(visit = false): Promise<FoundHub | undefined> {
  for (const record of readRecords().filter((other) => other.kind === "hub")) {
    const found = await ask(record.url);
    if (found?.state.hub.pid === record.pid) return found;
  }
  const port = hubPort();
  return visit && port !== 0 ? ask(`http://127.0.0.1:${port}/`) : undefined;
}

async function post(hub: FoundHub, route: string, body?: unknown): Promise<unknown> {
  const answer = await fetch(`${hub.url}${HUB_API.slice(1)}${route}`, { method: "POST", ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  if (!answer.ok) throw new Error(await answer.text());
  return answer.json();
}

export const addProject = async (hub: FoundHub, root: string): Promise<ProjectState> => (await post(hub, "projects", { root })) as ProjectState;

export const stopProject = async (hub: FoundHub, id: string): Promise<void> => void (await post(hub, `projects/${id}/stop`));

/** Stop the hub and everything it started, and wait until it is gone. */
export async function stopHub(hub: FoundHub): Promise<void> {
  await post(hub, "stop");
  for (const end = Date.now() + 10_000; isAlive(hub.state.hub.pid); await new Promise((resolve) => setTimeout(resolve, 50))) {
    if (Date.now() > end) throw new Error(`The hub (process ${hub.state.hub.pid}) did not stop.`);
  }
}
