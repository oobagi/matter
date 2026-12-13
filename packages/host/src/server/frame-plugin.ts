import { existsSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { isFramesFile, SETUP_FILE_CANDIDATES } from "../paths.ts";
import { frameEntrySource } from "./frame-entry.ts";

/** Page that renders one frame: `/__matter/frame?file=<frames file>&export=<name>`. */
export const FRAME_PAGE_PATH = "/__matter/frame";

/** Browser-facing URL prefix of the per-file entry module. */
const ENTRY_URL_PREFIX = "/@matter/frame-entry/";
/** Internal module id. The leading NUL keeps other plugins from touching it. */
const ENTRY_ID_PREFIX = "\0matter:frame-entry/";

export function framePagePath(file: string, exportName: string): string {
  const query = new URLSearchParams({ file, export: exportName });
  return `${FRAME_PAGE_PATH}?${query.toString()}`;
}

/**
 * Vite plugin that teaches a project's dev server to render Matter frames.
 *
 * It adds one page and one virtual module, and changes nothing about how the
 * project's own code is built.
 */
export function matterFramePlugin(root: string): Plugin {
  return {
    name: "matter:frames",
    apply: "serve",

    resolveId(id) {
      if (!id.startsWith(ENTRY_URL_PREFIX)) return undefined;
      const file = decodeFile(id.slice(ENTRY_URL_PREFIX.length));
      return file ? ENTRY_ID_PREFIX + encodeFile(file) : undefined;
    },

    load(id) {
      if (!id.startsWith(ENTRY_ID_PREFIX)) return undefined;
      const file = decodeFile(id.slice(ENTRY_ID_PREFIX.length));
      if (!file) return undefined;
      const setupFile = SETUP_FILE_CANDIDATES.find((candidate) => existsSync(path.join(root, candidate)));
      return frameEntrySource({
        framesUrl: `/${file}`,
        ...(setupFile ? { setupUrl: `/${setupFile}` } : {}),
      });
    },

    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const url = new URL(request.url ?? "/", "http://frame.invalid");
        if (url.pathname !== FRAME_PAGE_PATH) return next();

        const file = url.searchParams.get("file") ?? "";
        if (!isFramesFile(file) || !existsSync(path.join(root, file))) {
          response.statusCode = 404;
          response.setHeader("Content-Type", "text/plain; charset=utf-8");
          response.end("Matter: no such frames file.");
          return;
        }

        const page = framePageHtml(`${ENTRY_URL_PREFIX}${encodeFile(file)}`);
        server
          .transformIndexHtml(request.url ?? FRAME_PAGE_PATH, page)
          .then((html) => {
            response.statusCode = 200;
            response.setHeader("Content-Type", "text/html; charset=utf-8");
            response.setHeader("Cache-Control", "no-store");
            response.end(html);
          })
          .catch(next);
      });
    },
  };
}

function framePageHtml(entryUrl: string): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Matter frame</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="${entryUrl}"></script>
  </body>
</html>
`;
}

/** Frames file paths are encoded so the module URL has no dots or slashes for other tools to misread. */
function encodeFile(file: string): string {
  return Buffer.from(file, "utf8").toString("base64url");
}

function decodeFile(token: string): string | undefined {
  // Vite may append a query such as `?t=123` after a hot update.
  const clean = token.split("?")[0] ?? "";
  if (!/^[A-Za-z0-9_-]+$/.test(clean)) return undefined;
  const file = Buffer.from(clean, "base64url").toString("utf8");
  return isFramesFile(file) ? file : undefined;
}
