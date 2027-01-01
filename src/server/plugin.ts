import { createReadStream, existsSync, statSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import type { Plugin, ViteDevServer } from "vite";
import { PATHS, SCREEN_ATTRIBUTE, SCREEN_ROOT, type ProjectInfo, type ServerEvent, type TokenChange, type TokenFile } from "../shared/bridge.ts";
import { applyTokenChanges } from "../shared/tokens.ts";
import { entrySource, loadConfig, type LoadedConfig } from "./config.ts";
import { pinOnEnd, isPinnable } from "./pin.ts";
import { pageSources } from "./sources.ts";
import { BoardStore, imageType } from "./store.ts";
import { rebuildStylesOnAdd } from "./styles.ts";

type Vite = typeof import("vite");

export interface MatterOptions {
  vite: Vite;
  root: string;
  /** The project's name, for the page title. */
  project: string;
  config: LoadedConfig;
  /** Matter's built UI. */
  clientDir: string;
  /** Matter's built runtime, a module the project's Vite serves as is. */
  runtimeFile: string;
}

const STATIC_TYPES: Readonly<Record<string, string>> = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".map": "application/json",
};

/** The largest picture Matter will take, in bytes. */
const MAX_UPLOAD = 40 * 1024 * 1024;
/** A board file is read this long after it changes, so a writer that saves in pieces is done. */
const SETTLE_MS = 40;
/** The name the token stylesheets wait under. No board can have it. */
const TOKENS_TIMER = "\u0000tokens";
const ORDER_TIMER = "\u0000order";

function pageHtml(project: string): string {
  const title = project.replace(/[<&]/g, "");
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
    <title>${title} · Matter</title>
    <link rel="icon" type="image/svg+xml" href="${PATHS.client}favicon.svg" />
  </head>
  <body></body>
</html>
`;
}

/**
 * The page one screen is run in. It is the project's page and nothing else: the root an app would draw
 * into, as tall as the window, and the module that loads the project's components. The few rules are in
 * Matter's layer, first in the page, so anything the project says of <body> wins.
 */
function screenHtml(): string {
  return `<!doctype html>
<html lang="en" ${SCREEN_ATTRIBUTE}>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Screen · Matter</title>
    <style>@layer matter { html, body, #${SCREEN_ROOT} { height: 100%; } body { margin: 0; } #${SCREEN_ROOT} { display: block; box-sizing: border-box; } }</style>
  </head>
  <body><div id="${SCREEN_ROOT}"></div></body>
</html>
`;
}

/** The module that loads the project's components goes in after Vite has been through the page, as Matter's own script does. */
function withEntry(html: string): string {
  return html.replace("</body>", `  <script type="module" src="${PATHS.entry}"></script>\n  </body>`);
}

/**
 * Matter's own script goes in after Vite has been through the page. It is a built file served as is,
 * and Vite would otherwise try to transform it ahead of time and log that it cannot load it.
 */
function withClient(html: string): string {
  return html.replace("</body>", `  <script type="module" src="${PATHS.client}matter.js"></script>\n  </body>`);
}

function send(response: ServerResponse, status: number, body: unknown): void {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  response.statusCode = status;
  response.setHeader("Content-Type", typeof body === "string" ? "text/plain; charset=utf-8" : "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.end(text);
}

/**
 * Send a file, or only say that the browser's copy is still right. The browser asks every time, so a file that
 * changed is never shown old. When a file was last written goes by `ctime`: a package manager may give every file
 * in a package the same `mtime`, and two builds can be the same size.
 */
function sendFile(request: IncomingMessage, response: ServerResponse, file: string, type: string): void {
  const { size, ctimeMs } = statSync(file);
  const tag = `W/"${size.toString(36)}-${ctimeMs.toString(36)}"`;
  response.setHeader("Cache-Control", "no-cache");
  response.setHeader("ETag", tag);
  const known = (request.headers["if-none-match"] ?? "").split(",").map((other) => other.trim());
  if (known.includes(tag)) {
    response.statusCode = 304;
    response.end();
    return;
  }
  response.statusCode = 200;
  response.setHeader("Content-Type", type);
  response.setHeader("Content-Length", size);
  createReadStream(file).pipe(response);
}

async function readBody(request: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const piece = chunk as Buffer;
    size += piece.length;
    if (size > limit) throw new Error("That file is too large.");
    chunks.push(piece);
  }
  return Buffer.concat(chunks);
}

/** A write must come from Matter's own page, never from another site open in the same browser. */
function isSameOrigin(request: IncomingMessage): boolean {
  const origin = request.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.host;
  } catch {
    return false;
  }
}

/**
 * The Vite plugin that turns a project's dev server into Matter: it serves
 * Matter's page at `/`, the board files over a small API, and one module that
 * loads the project's component definitions. It changes nothing about how the
 * project's own code is built.
 */
export function matterPlugin(options: MatterOptions): Plugin {
  const { root, clientDir, runtimeFile } = options;
  let config = options.config;
  let store = new BoardStore(config.dir);
  const streams = new Set<ServerResponse>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  const broadcast = (event: ServerEvent) => {
    const frame = `data: ${JSON.stringify(event)}\n\n`;
    for (const stream of streams) stream.write(frame);
  };

  const info = (): ProjectInfo => ({
    project: options.project,
    components: Boolean(config.components),
    dir: path.relative(root, store.boardsDir).split(path.sep).join("/") || ".",
    themes: config.themes,
    tokens: config.tokens.map((source) => source.path),
    ...(config.layout ? { layout: config.layout } : {}),
    ...(config.error ? { configError: config.error } : {}),
  });

  const readTokens = async (source: { file: string; path: string }): Promise<TokenFile> => {
    try {
      return { path: source.path, text: await readFile(source.file, "utf8") };
    } catch {
      return { path: source.path };
    }
  };

  /** A token stylesheet changed on disk, by Matter's own save or anyone else's. */
  const onTokenFile = () => {
    clearTimeout(timers.get(TOKENS_TIMER));
    timers.set(
      TOKENS_TIMER,
      setTimeout(() => {
        timers.delete(TOKENS_TIMER);
        broadcast({ type: "tokens" });
      }, SETTLE_MS),
    );
  };

  /** The order of the boards changed on disk, by Matter or by hand. */
  const onOrderFile = () => {
    clearTimeout(timers.get(ORDER_TIMER));
    timers.set(
      ORDER_TIMER,
      setTimeout(() => {
        timers.delete(ORDER_TIMER);
        void (async () => broadcast({ type: "boards", boards: await store.list() }))();
      }, SETTLE_MS),
    );
  };

  /** A board file was added, changed or removed on disk. */
  const onBoardFile = (id: string) => {
    clearTimeout(timers.get(id));
    timers.set(
      id,
      setTimeout(() => {
        timers.delete(id);
        void (async () => {
          broadcast({ type: "boards", boards: await store.list() });
          const text = await store.read(id);
          if (text === undefined) return;
          // A save made in one window is news to the others. An edit made outside Matter is news to all of them.
          const by = store.writerOf(id, text);
          broadcast(by === undefined ? { type: "board", id, text } : { type: "saved", id, by });
        })();
      }, SETTLE_MS),
    );
  };

  const api = async (server: ViteDevServer, request: IncomingMessage, response: ServerResponse, url: URL): Promise<void> => {
    const route = url.pathname.slice(PATHS.api.length);
    const method = request.method ?? "GET";
    if (method !== "GET" && !isSameOrigin(request)) return send(response, 403, "Matter only takes changes from its own page.");

    if (route === "info" && method === "GET") return send(response, 200, info());

    if (route === "events" && method === "GET") {
      response.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
      response.write(": connected\n\n");
      streams.add(response);
      request.on("close", () => streams.delete(response));
      return;
    }

    if (route === "boards" && method === "GET") return send(response, 200, await store.list());
    if (route === "boards" && method === "POST") {
      const body = JSON.parse((await readBody(request, 10_000)).toString("utf8") || "{}") as { name?: unknown; from?: unknown; trashed?: unknown; at?: unknown };
      // A copy of a board, a board brought back from the trash, or a new one.
      if (typeof body.from === "string") {
        const copy = await store.duplicate(body.from);
        return copy ? send(response, 200, copy) : send(response, 404, "There is no such board to copy.");
      }
      if (typeof body.trashed === "string") {
        const back = await store.restore(body.trashed, typeof body.at === "number" ? body.at : Number.MAX_SAFE_INTEGER);
        return back ? send(response, 200, back) : send(response, 404, "That board is no longer in the trash.");
      }
      return send(response, 200, await store.create(typeof body.name === "string" ? body.name : ""));
    }
    if (route === "boards" && method === "PUT") {
      const body = JSON.parse((await readBody(request, 100_000)).toString("utf8") || "{}") as { order?: unknown };
      return send(response, 200, await store.order(Array.isArray(body.order) ? body.order.filter((id): id is string => typeof id === "string") : []));
    }

    if (route.startsWith("boards/")) {
      const id = decodeURIComponent(route.slice("boards/".length));
      const by = url.searchParams.get("by") ?? "";
      if (method === "GET") {
        const text = await store.read(id);
        // A board with no file yet is not an error: it is a board nobody has drawn on.
        if (text === undefined) {
          response.statusCode = 204;
          response.end();
          return;
        }
        return send(response, 200, text);
      }
      if (method === "PUT") {
        await store.write(id, (await readBody(request, MAX_UPLOAD)).toString("utf8"), by);
        return send(response, 200, { ok: true });
      }
      if (method === "PATCH") {
        const body = JSON.parse((await readBody(request, 10_000)).toString("utf8") || "{}") as { name?: unknown };
        return send(response, 200, await store.rename(id, typeof body.name === "string" ? body.name : "", by));
      }
      if (method === "DELETE") {
        return send(response, 200, { ok: true, ...(await store.remove(id)) });
      }
    }

    if (route === "sources" && method === "GET") return send(response, 200, await pageSources(server, config, root));

    if (route === "tokens" && method === "GET") return send(response, 200, await Promise.all(config.tokens.map(readTokens)));
    if (route === "tokens" && method === "PUT") {
      const body = JSON.parse((await readBody(request, 1_000_000)).toString("utf8") || "{}") as { path?: unknown; changes?: unknown };
      // Only a stylesheet the config names is ever written, and only the values in it.
      const source = config.tokens.find((candidate) => candidate.path === body.path);
      if (!source) return send(response, 404, "The config names no token stylesheet at that path.");
      const changes = (Array.isArray(body.changes) ? body.changes : []).filter((change): change is TokenChange => typeof change?.key === "string" && typeof change?.value === "string");
      const before = await readFile(source.file, "utf8");
      const after = applyTokenChanges(before, changes);
      if (after.text !== before) await writeFile(source.file, after.text, "utf8");
      return send(response, 200, { path: source.path, text: after.text, missing: after.missing });
    }

    if (route === "assets" && method === "POST") {
      const bytes = await readBody(request, MAX_UPLOAD);
      if (bytes.length === 0) return send(response, 400, "The file is empty.");
      return send(response, 200, { src: await store.saveAsset(url.searchParams.get("name") ?? "image.png", bytes) });
    }

    return send(response, 404, "Matter has nothing at that address.");
  };

  const handle = (server: ViteDevServer, request: IncomingMessage, response: ServerResponse, next: (error?: unknown) => void): void => {
    const url = new URL(request.url ?? "/", "http://matter.invalid");
    const pathname = url.pathname;

    if (request.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
      server
        .transformIndexHtml("/", pageHtml(options.project))
        .then((transformed) => {
          const html = withClient(transformed);
          response.statusCode = 200;
          response.setHeader("Content-Type", "text/html; charset=utf-8");
          response.setHeader("Cache-Control", "no-store");
          response.end(html);
        })
        .catch(next);
      return;
    }

    if (request.method === "GET" && pathname === PATHS.screen) {
      server
        .transformIndexHtml("/", screenHtml())
        .then((transformed) => {
          response.statusCode = 200;
          response.setHeader("Content-Type", "text/html; charset=utf-8");
          response.setHeader("Cache-Control", "no-store");
          response.end(withEntry(transformed));
        })
        .catch(next);
      return;
    }

    if (pathname.startsWith(PATHS.api)) {
      api(server, request, response, url).catch((error: unknown) => send(response, 500, error instanceof Error ? error.message : String(error)));
      return;
    }

    if (request.method === "GET" && pathname.startsWith(PATHS.client)) {
      const file = path.join(clientDir, decodeURIComponent(pathname.slice(PATHS.client.length)));
      const type = STATIC_TYPES[path.extname(file)];
      if (path.dirname(file) !== clientDir || !type || !existsSync(file)) return send(response, 404, "No such file.");
      return sendFile(request, response, file, type);
    }

    if (request.method === "GET" && pathname.startsWith(PATHS.assets)) {
      const file = store.assetFile(decodeURIComponent(pathname.slice(PATHS.assets.length)));
      if (!file || !existsSync(file)) return send(response, 404, "No such picture.");
      return sendFile(request, response, file, imageType(file) ?? "application/octet-stream");
    }

    if (request.method === "GET" && isPinnable(request.url ?? "")) pinOnEnd(response, request.url ?? "");
    next();
  };

  return {
    name: "matter",
    apply: "serve",
    enforce: "pre",

    resolveId(id) {
      return id === PATHS.entry || id === PATHS.runtime ? id : undefined;
    },

    async load(id) {
      if (id === PATHS.runtime) return readFile(runtimeFile, "utf8");
      if (id === PATHS.entry) return entrySource(config, PATHS.runtime);
      return undefined;
    },

    // A board or a picture is data, not code. Without this, a stylesheet that
    // scans the project for class names would be built again on every save.
    handleHotUpdate(update) {
      const relative = path.relative(store.dir, update.file);
      return relative.startsWith("..") || path.isAbsolute(relative) ? undefined : [];
    },

    configureServer(server) {
      rebuildStylesOnAdd(server);
      server.watcher.add(store.dir);
      server.watcher.add(config.tokens.map((source) => source.file));

      server.watcher.on("all", (_event, file) => {
        const id = store.boardIdOf(file);
        if (id) return onBoardFile(id);
        if (file === store.orderFile) return onOrderFile();
        if (config.tokens.some((source) => source.file === file)) return onTokenFile();
        if (file !== config.file) return;
        // The config changed: read it again and start the page over.
        void loadConfig(options.vite, root).then((next) => {
          config = next;
          store = new BoardStore(config.dir);
          server.watcher.add(store.dir);
          server.watcher.add(config.tokens.map((source) => source.file));
          const entry = server.moduleGraph.getModuleById(PATHS.entry);
          if (entry) server.moduleGraph.invalidateModule(entry);
          broadcast({ type: "reload" });
        });
      });

      const heartbeat = setInterval(() => {
        for (const stream of streams) stream.write(": still here\n\n");
      }, 25_000);
      server.httpServer?.on("close", () => {
        clearInterval(heartbeat);
        for (const stream of streams) stream.end();
      });

      // Before Vite's own handlers, so Matter's page wins `/` over the app's.
      server.middlewares.use((request, response, next) => handle(server, request, response, next));
    },
  };
}
