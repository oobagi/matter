import { existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ViteDevServer } from "vite";
import { loadConfig, type LoadedConfig } from "./config.ts";
import { loadVite } from "./load-vite.ts";
import { matterPlugin } from "./plugin.ts";

/** Matter is only ever served to this machine. */
const LOOPBACK = "127.0.0.1";
export const DEFAULT_PORT = 5300;

export interface StartOptions {
  root: string;
  port?: number;
  /** Where Matter's built files are. Tests point this at a build of their own. */
  distDir?: string;
}

export interface Matter {
  url: string;
  project: string;
  config: LoadedConfig;
  /** True when the project's own Vite is serving it. */
  ownVite: boolean;
  close(): Promise<void>;
}

function projectName(root: string): string {
  try {
    const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { name?: unknown };
    if (typeof manifest.name === "string" && manifest.name) return manifest.name;
  } catch {
    // No package.json: the folder's name will do.
  }
  return path.basename(root);
}

/**
 * Start Matter on a project: the project's own Vite dev server, with its own
 * config, plus Matter's plugin. A few server options are overridden so the
 * server stays private to this machine and never opens a window by itself.
 */
export async function startMatter(options: StartOptions): Promise<Matter> {
  const root = path.resolve(options.root);
  if (!existsSync(root)) throw new Error(`There is no folder at ${root}.`);
  const distDir = options.distDir ?? path.dirname(fileURLToPath(import.meta.url));
  const loaded = await loadVite(root);
  const config = await loadConfig(loaded.vite, root);
  if (config.components && !loaded.react) {
    config.error = "This project does not have React installed, so its components cannot be shown.";
    delete config.components;
  }
  const project = projectName(root);

  // A cache of its own, so Matter never fights the project's dev server.
  const cacheDir = existsSync(path.join(root, "node_modules")) ? path.join(root, "node_modules", ".matter", "vite") : path.join(tmpdir(), "matter-vite", Buffer.from(root).toString("base64url").slice(-24));

  const server: ViteDevServer = await loaded.vite.createServer({
    root,
    base: "/",
    mode: "development",
    clearScreen: false,
    logLevel: "warn",
    cacheDir,
    server: { host: LOOPBACK, port: options.port ?? DEFAULT_PORT, strictPort: false, open: false },
    optimizeDeps: config.components ? { include: ["react", "react-dom/client"] } : {},
    plugins: [matterPlugin({ vite: loaded.vite, root, project, config, clientDir: path.join(distDir, "client"), runtimeFile: path.join(distDir, "runtime.js") })],
  });
  await server.listen();

  const address = server.httpServer?.address();
  if (!address || typeof address === "string") {
    await server.close();
    throw new Error("The server did not report a port.");
  }
  return { url: `http://${LOOPBACK}:${address.port}/`, project, config, ownVite: loaded.own, close: () => server.close() };
}
