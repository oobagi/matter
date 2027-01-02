/**
 * The hub: one address for every project. It hands each request on to the project it names, starts that project's
 * server when it is asleep, and stops it once nobody is looking. Nothing here loads Vite, so a hub with nothing
 * open costs what Node does and no more.
 */
import { existsSync, statSync } from "node:fs";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import { isIP, type AddressInfo } from "node:net";
import path from "node:path";
import type { Duplex } from "node:stream";
import { fileURLToPath } from "node:url";
import { PATHS, type BoardInfo } from "../shared/bridge.ts";
import { DEFAULT_PORT, HUB_API, HUB_PREFIX, type HubState, type KnownProject, type ProjectState } from "../shared/hub.ts";
import { boardsDirOf } from "./store.ts";
import { boardsIn, boardText } from "./boards.ts";
import { faviconOf } from "./favicon.ts";
import { isSameOrigin, readBody, send, sendFile, STATIC_TYPES } from "./http.ts";
import { memoryOf } from "./memory.ts";
import { endStream, ProjectProcess } from "./project.ts";
import { passRequest, passUpgrade, refuseUpgrade } from "./proxy.ts";
import { readRecords } from "./records.ts";
import { isGone, realFolder, Registry } from "./registry.ts";
import { matterVersion } from "./version.ts";

const LOOPBACK = "127.0.0.1";
/** How long a project is left running with nobody looking. */
export const IDLE_MS = 5 * 60_000;
/** Changes that come together are told together. */
const SETTLE_MS = 50;
/** How often the state is looked at while someone listens, for what nobody tells the hub: a board file, memory, a server started by hand. */
const LOOK_MS = 2_000;
const HEARTBEAT_MS = 25_000;
/** A change in memory smaller than this is not news. */
const MEMORY_STEP = 8 * 1024 * 1024;
const MAX_BODY = 10_000;

export interface HubOptions {
  /** The port to listen on. Default: 5300. */
  port?: number;
  /** A socket that is listening already, by its number, in place of a port. */
  fd?: number;
  /** How long a project with no window is left running, in milliseconds. */
  idleMs?: number;
  /** Started by the system on a visit: it closes by itself once nothing has been open for the idle time. */
  onDemand?: boolean;
  /** Where the home page's files are. */
  homeDir?: string;
  /** Where the projects' servers print. */
  print?: (text: string) => void;
}

export interface Hub {
  url: string;
  port: number;
  /** Add the project in a folder. The answer is what the hub knows it as. */
  add(root: string): KnownProject;
  close(): Promise<void>;
  /** Settled once it has closed, whoever asked for that. */
  closed: Promise<void>;
}

/** The port the hub is on. `MATTER_HUB_PORT` names another. */
export function hubPort(): number {
  const port = Number.parseInt(process.env.MATTER_HUB_PORT ?? "", 10);
  return Number.isInteger(port) && port >= 0 && port <= 65535 ? port : DEFAULT_PORT;
}

function idleTime(): number {
  const ms = Number.parseInt(process.env.MATTER_IDLE_MS ?? "", 10);
  return Number.isInteger(ms) && ms > 0 ? ms : IDLE_MS;
}

/**
 * Whether a request was sent to this machine by a name of its own. A site can point a name of its own at this
 * machine, and its pages would then count as the hub's. No such name is answered. Vite goes by the same rule.
 */
function isOwnName(request: IncomingMessage): boolean {
  let name: string;
  try {
    name = new URL(`http://${request.headers.host ?? ""}`).hostname;
  } catch {
    return false;
  }
  return name === "localhost" || name.endsWith(".localhost") || isIP(name.replace(/^\[|\]$/g, "")) !== 0;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Say why a project cannot be shown: a page to a browser that asked for one, and words to anything else. */
function sendFailure(request: IncomingMessage, response: ServerResponse, name: string, message: string): void {
  const heading = `${name} could not start`;
  if (!(request.headers.accept ?? "").includes("text/html")) return send(response, 503, `${heading}. ${message}`);
  response.writeHead(503, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
  response.end(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(heading)} · Matter</title>
  </head>
  <body>
    <h1>${escapeHtml(heading)}</h1>
    <pre style="white-space: pre-wrap">${escapeHtml(message)}</pre>
    <p>Load this page again to try once more.</p>
  </body>
</html>
`);
}

export async function startHub(options: HubOptions = {}): Promise<Hub> {
  const homeDir = options.homeDir ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "home");
  const idleMs = options.idleMs ?? idleTime();
  const print = options.print ?? (() => {});
  const startedAt = new Date().toISOString();
  const version = matterVersion();
  // A project cannot be called what the home page's own files are, since those are served beside it.
  const registry = new Registry((id) => id === "assets" || existsSync(path.join(homeDir, id)));
  const processes = new Map<string, ProjectProcess>();
  const listeners = new Set<ServerResponse>();
  const sockets = new Set<Duplex>();
  let port = 0;
  /** When something was last asked of the hub, for one that closes by itself. */
  let usedAt = Date.now();
  let closing: Promise<void> | undefined;

  const processOf = (project: KnownProject): ProjectProcess => {
    const found = processes.get(project.id);
    if (found) return found;
    const made = new ProjectProcess({
      id: project.id,
      root: project.root,
      print,
      onChange: () => changed(),
      onInfo: ({ dir }) => registry.update(project.id, { dir }),
    });
    processes.set(project.id, made);
    return made;
  };

  /** A project whose folder is gone is forgotten, and a server left with no project is stopped. */
  const forgetGone = (): void => {
    registry.prune();
    for (const [id, running] of processes) {
      if (registry.find(id)) continue;
      processes.delete(id);
      void running.sleep().catch(() => {});
    }
  };

  const state = async (): Promise<HubState> => {
    forgetGone();
    const known = registry.list();
    const own = new Set([process.pid, ...[...processes.values()].map((running) => running.pid)]);
    const others = readRecords().filter((record) => !own.has(record.pid));
    const memory = await memoryOf([...[...processes.values()].map((running) => running.pid), ...others.map((record) => record.pid)].filter((pid) => pid !== undefined));
    const projects = await Promise.all(
      known.map(async ({ dir, ...project }): Promise<ProjectState> => {
        const boards = await boardsIn(boardsDirOf(project.root, dir));
        const running = processes.get(project.id);
        const status = running?.status ?? "asleep";
        const icon = faviconOf(project.root)?.tag;
        const common = { ...project, boards, state: status, ...(icon === undefined ? {} : { icon }) };
        if (running && status === "failed") return { ...common, error: running.error ?? "" };
        if (!running || status !== "awake" || running.pid === undefined) return common;
        const held = memory.get(running.pid);
        return {
          ...common,
          pid: running.pid,
          port: running.port,
          ...(held === undefined ? {} : { memory: held }),
          wokeAt: new Date(running.wokeAt).toISOString(),
          windows: running.windows,
          ...(running.busy ? {} : { sleepsAt: new Date(running.usedAt + idleMs).toISOString() }),
          components: running.components,
        };
      }),
    );
    return {
      hub: { pid: process.pid, port, startedAt, memory: process.memoryUsage.rss(), version, onDemand: options.onDemand === true },
      projects,
      others: others.map((record) => {
        const icon = faviconOf(record.root)?.tag;
        return { ...record, ...(memory.has(record.pid) ? { memory: memory.get(record.pid) as number } : {}), ...(icon === undefined ? {} : { icon }) };
      }),
    };
  };

  // What is told to whoever listens: the whole state, each time it is not what it was.
  let told = "";
  let telling: ReturnType<typeof setTimeout> | undefined;
  /** The state with memory in steps, since every look finds it a little different. */
  const gist = (now: HubState) => JSON.stringify(now, (key, value: unknown) => (key === "memory" && typeof value === "number" ? Math.round(value / MEMORY_STEP) : value));
  const tell = async () => {
    if (listeners.size === 0) return;
    const now = await state();
    const next = gist(now);
    if (next === told) return;
    told = next;
    const frame = `data: ${JSON.stringify(now)}\n\n`;
    for (const listener of listeners) listener.write(frame);
  };
  const changed = () => {
    telling ??= setTimeout(() => {
      telling = undefined;
      void tell().catch(() => {});
    }, SETTLE_MS);
  };

  const add = (root: string): KnownProject => {
    const project = registry.add(root);
    changed();
    return project;
  };

  /** Wake a project and ask its own server for a board, so it is made by the same code as any other. */
  const makeBoard = async (project: KnownProject, name: string): Promise<BoardInfo> => {
    const running = processOf(project);
    await running.wake();
    running.usedAt = Date.now();
    const answer = await fetch(`http://${LOOPBACK}:${running.port}/${project.id}${PATHS.api}boards`, { method: "POST", body: JSON.stringify({ name }) });
    if (!answer.ok) throw new Error(await answer.text());
    return (await answer.json()) as BoardInfo;
  };

  const api = async (request: IncomingMessage, response: ServerResponse, route: string): Promise<void> => {
    const method = request.method ?? "GET";
    if (method !== "GET" && !isSameOrigin(request)) return send(response, 403, "Matter only takes changes from its own page.");
    if (method !== "GET") usedAt = Date.now();

    if (route === "state" && method === "GET") return send(response, 200, await state());
    if (route === "events" && method === "GET") {
      const now = await state();
      if (response.destroyed) return;
      response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store" });
      response.write(`data: ${JSON.stringify(now)}\n\n`);
      listeners.add(response);
      response.on("close", () => {
        listeners.delete(response);
        usedAt = Date.now();
      });
      return;
    }
    if (route === "stop" && method === "POST") {
      response.on("close", () => void close());
      return send(response, 200, { ok: true });
    }

    /** The icon of the project in a folder. It is a file of the project's, so it is sent as a picture and as nothing that could run. */
    const sendIcon = (folder: string | undefined): void => {
      const icon = folder === undefined ? undefined : faviconOf(folder);
      if (!icon) return send(response, 404, "It has no icon.");
      response.setHeader("X-Content-Type-Options", "nosniff");
      response.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox");
      response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      sendFile(request, response, icon.file, icon.type);
    };
    const [, other] = /^others\/(\d+)\/icon$/.exec(route) ?? [];
    if (other !== undefined && method === "GET") return sendIcon(readRecords().find((record) => record.pid === Number(other) && record.kind !== "hub")?.root);

    const body = async (): Promise<Record<string, unknown>> => {
      const value = JSON.parse((await readBody(request, MAX_BODY)).toString("utf8") || "{}") as unknown;
      return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
    };
    const show = async (id: string) => (await state()).projects.find((project) => project.id === id);

    if (route === "projects" && method === "POST") {
      const { root } = await body();
      if (typeof root !== "string" || !path.isAbsolute(root)) return send(response, 400, "Name the project's folder by its full path.");
      if (realFolder(root) === undefined) return send(response, 404, `There is no folder at ${root}.`);
      return send(response, 200, await show(add(root).id));
    }

    const [, id, what, which] = /^projects\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?$/.exec(route) ?? [];
    if (id === undefined) return send(response, 404, "The hub has nothing at that address.");
    const project = registry.find(id);
    if (!project) return send(response, 404, `The hub knows no project called ${id}.`);
    if (which !== undefined) {
      // One board, as it is in its file: what the home page draws its picture from.
      const text = what === "boards" && method === "GET" ? await boardText(boardsDirOf(project.root, project.dir), decodeURIComponent(which)) : undefined;
      if (text === undefined) return send(response, 404, "The hub has nothing at that address.");
      response.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      response.end(text);
      return;
    }
    if (what === "icon" && method === "GET") return sendIcon(project.root);
    if (what === undefined && method === "DELETE") {
      // Forgotten first, so nothing asked meanwhile starts it again.
      const running = processes.get(id);
      registry.remove(id);
      processes.delete(id);
      await running?.sleep();
      changed();
      return send(response, 200, { ok: true });
    }
    if (what === "stop" && method === "POST") {
      await processes.get(id)?.sleep();
      return send(response, 200, await show(id));
    }
    if (what === "boards" && method === "POST") {
      const { name } = await body();
      return send(response, 200, await makeBoard(project, typeof name === "string" ? name : ""));
    }
    return send(response, 404, "The hub has nothing at that address.");
  };

  /** The project an address is in, by the first part of it. */
  const projectAt = (address: string): KnownProject | undefined => registry.find(/^\/([^/?]+)/.exec(address)?.[1] ?? "");

  const passOn = async (request: IncomingMessage, response: ServerResponse, project: KnownProject): Promise<void> => {
    const running = processOf(project);
    const { pathname } = new URL(request.url ?? "/", "http://matter.invalid");
    const isStream = request.method === "GET" && pathname === `/${project.id}${PATHS.api}events`;
    if (isStream) running.usedAt = Date.now();
    else running.track(response);
    if (request.method === "GET" && pathname === `/${project.id}/`) registry.update(project.id, { lastOpenedAt: new Date().toISOString() });
    try {
      await running.wake();
    } catch (error) {
      if (isGone(project.root)) {
        forgetGone();
        changed();
        if (!response.destroyed) send(response, 404, "Matter has nothing at that address.");
        return;
      }
      if (!response.destroyed) sendFailure(request, response, project.name, error instanceof Error ? error.message : String(error));
      return;
    }
    // The browser may have stopped waiting.
    if (response.destroyed) return;
    passRequest(request, response, { port: running.port, agent: running.agent, ...(isStream ? { onAnswer: (answer: IncomingMessage) => running.trackWindow(response, answer) } : {}) });
  };

  /** A file of the home page, or a line of words while there is no home page. */
  const home = (request: IncomingMessage, response: ServerResponse, pathname: string): void => {
    if (request.method === "GET" || request.method === "HEAD") {
      const file = path.join(homeDir, pathname === "/" ? "index.html" : decodeURIComponent(pathname));
      const type = STATIC_TYPES[path.extname(file)];
      if (type && file.startsWith(homeDir + path.sep) && statSync(file, { throwIfNoEntry: false })?.isFile()) return sendFile(request, response, file, type);
      if (pathname === "/") return send(response, 200, "Matter is running. A project is at its own address here, such as /my-app/.\n");
    }
    send(response, 404, "Matter has nothing at that address.");
  };

  const handle = async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    if (!isOwnName(request)) return send(response, 403, "This is not an address Matter answers to.");
    if (closing) return send(response, 503, "Matter is stopping.");
    const address = request.url ?? "/";
    const { pathname, search } = new URL(address, "http://matter.invalid");
    usedAt = Date.now();
    if (pathname.startsWith(HUB_API)) return api(request, response, pathname.slice(HUB_API.length));
    if (pathname.startsWith(HUB_PREFIX)) return send(response, 404, "The hub has nothing at that address.");

    const project = projectAt(address);
    if (project) {
      if (pathname !== `/${project.id}`) return passOn(request, response, project);
      response.writeHead(302, { Location: `/${project.id}/${search}` });
      response.end();
      return;
    }
    // A component may ask for a file by its place in the app, such as `/logo.png`. The page that asked says which project that is in.
    const from = request.method === "GET" && pathname !== "/" ? askedFrom(request) : undefined;
    if (from) {
      response.writeHead(307, { Location: `/${from.id}${address}`, "Cache-Control": "no-store" });
      response.end();
      return;
    }
    home(request, response, pathname);
  };

  /** The project whose page asked for this, when one did. */
  const askedFrom = (request: IncomingMessage): KnownProject | undefined => {
    try {
      const page = new URL(request.headers.referer ?? "");
      return page.host === request.headers.host ? projectAt(page.pathname) : undefined;
    } catch {
      return undefined;
    }
  };

  const server = http.createServer((request, response) => {
    handle(request, response).catch((error: unknown) => {
      if (response.headersSent) response.destroy();
      else send(response, error instanceof SyntaxError || error instanceof URIError ? 400 : 500, error instanceof Error ? error.message : String(error));
    });
  });

  // A page whose project was stopped asks for its socket again every second. That alone never starts a project, or none would stay stopped.
  server.on("upgrade", (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    const project = projectAt(request.url ?? "/");
    const running = project && processes.get(project.id);
    if (!isOwnName(request)) return refuseUpgrade(socket, 403, "Forbidden");
    if (!running || (running.status !== "awake" && running.status !== "waking")) return refuseUpgrade(socket, 503, "Service Unavailable");
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    running.wake().then(
      () => {
        if (!socket.destroyed) passUpgrade(request, socket, head, running.port);
      },
      () => refuseUpgrade(socket, 503, "Service Unavailable"),
    );
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.fd === undefined ? { host: LOOPBACK, port: options.port ?? hubPort() } : { fd: options.fd }, () => {
      server.off("error", reject);
      resolve();
    });
  });
  port = (server.address() as AddressInfo).port;

  // Look for what has been left alone for long enough.
  const sweep = setInterval(
    () => {
      const now = Date.now();
      let up = false;
      for (const running of processes.values()) {
        if (running.status === "awake" && !running.busy && now - running.usedAt >= idleMs) void running.sleep();
        else if (running.status === "awake" || running.status === "waking") up = true;
      }
      if (up || listeners.size > 0) usedAt = now;
      if (options.onDemand === true && now - usedAt >= idleMs) void close();
    },
    Math.min(10_000, Math.max(20, idleMs / 5)),
  );
  const look = setInterval(() => void tell().catch(() => {}), LOOK_MS);
  const heartbeat = setInterval(() => {
    for (const listener of listeners) listener.write(": still here\n\n");
  }, HEARTBEAT_MS);

  let finished: () => void = () => {};
  const closed = new Promise<void>((resolve) => {
    finished = resolve;
  });

  const close = (): Promise<void> => {
    closing ??= (async () => {
      for (const timer of [sweep, look, heartbeat]) clearInterval(timer);
      clearTimeout(telling);
      server.close();
      for (const listener of listeners) endStream(listener);
      await Promise.all([...processes.values()].map((running) => running.sleep()));
      for (const socket of sockets) socket.destroy();
      server.closeAllConnections();
      finished();
    })();
    return closing;
  };

  return { url: `http://${LOOPBACK}:${port}/`, port, add, close, closed };
}
