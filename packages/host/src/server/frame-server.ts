import path from "node:path";
import type { ViteDevServer } from "vite";
import { CommandError } from "@matter/protocol";
import { matterFramePlugin } from "./frame-plugin.ts";
import { loadProjectVite } from "./vite-loader.ts";

/** Frames are only ever served to this machine. */
const LOOPBACK = "127.0.0.1";

export interface FrameServer {
  /** For example `http://127.0.0.1:51234`. */
  origin: string;
  /** Calls back with project-relative paths as files are added, changed or removed. */
  onFileEvent(listener: (relativePath: string) => void): void;
  close(): Promise<void>;
}

/**
 * Start the project's own Vite dev server with Matter's frame plugin added.
 *
 * The project's config file is used as is. A few server options are overridden
 * so the server stays private to this machine, picks a free port, and never
 * opens a browser window on its own.
 */
export async function startFrameServer(root: string): Promise<FrameServer> {
  const vite = await loadProjectVite(root);

  let server: ViteDevServer;
  try {
    server = await vite.createServer({
      root,
      mode: "development",
      clearScreen: false,
      logLevel: "warn",
      // A cache of its own, so Matter never fights the project's dev server.
      cacheDir: path.join(root, "node_modules", ".matter", "vite"),
      server: {
        host: LOOPBACK,
        port: 0,
        strictPort: false,
        open: false,
      },
      plugins: [matterFramePlugin(root)],
    });
    await server.listen();
  } catch (error) {
    throw new CommandError(
      "unsupported_project",
      `The project's dev server failed to start: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  const address = server.httpServer?.address();
  if (!address || typeof address === "string") {
    await server.close();
    throw new CommandError("internal", "The frame server did not report a port.");
  }

  return {
    origin: `http://${LOOPBACK}:${address.port}`,
    onFileEvent(listener) {
      server.watcher.on("all", (_event, file) => {
        const relative = path.relative(root, file);
        if (!relative.startsWith("..") && !path.isAbsolute(relative)) {
          listener(relative.split(path.sep).join("/"));
        }
      });
    },
    close: () => server.close(),
  };
}
