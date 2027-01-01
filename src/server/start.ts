import { existsSync, readFileSync } from "node:fs";
import { hostname, tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ViteDevServer } from "vite";
import { loadConfig, type LoadedConfig } from "./config.ts";
import { guard, KEY_PARAM, networkAddresses, newSecret } from "./gate.ts";
import { loadVite } from "./load-vite.ts";
import { matterPlugin } from "./plugin.ts";

/** Matter is served to this machine and no other, unless it is asked for more. */
const LOOPBACK = "127.0.0.1";
/** Every address this machine has. */
const EVERYWHERE = "0.0.0.0";
export const DEFAULT_PORT = 5300;

export interface StartOptions {
  root: string;
  port?: number;
  /** Where Matter's built files are. Tests point this at a build of their own. */
  distDir?: string;
  /**
   * Open it to the network this machine is on, so a phone on the same Wi-Fi can reach it. Everything is then
   * behind a key that is in the link (see `gate.ts`). True listens on every address. A test names the one
   * address to listen on, so it can try the key without opening anything.
   */
  host?: boolean | string;
}

export interface Matter {
  /** The link on this machine. Opened to the network, it has the key in it. */
  url: string;
  /** The links for other devices on the same network, each with the key in it. None unless it was opened to them. */
  network: string[];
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
 * server stays private to this machine, unless `host` opens it, and never
 * opens a window by itself.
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
  const secret = options.host ? newSecret() : undefined;
  const listensOn = options.host === true ? EVERYWHERE : options.host || LOOPBACK;

  // A cache of its own, so Matter never fights the project's dev server.
  const cacheDir = existsSync(path.join(root, "node_modules")) ? path.join(root, "node_modules", ".matter", "vite") : path.join(tmpdir(), "matter-vite", Buffer.from(root).toString("base64url").slice(-24));

  const server: ViteDevServer = await loaded.vite.createServer({
    root,
    base: "/",
    mode: "development",
    clearScreen: false,
    logLevel: "warn",
    cacheDir,
    // Opened to the network, it may be asked for by this machine's name as well as by its address.
    server: { host: listensOn, port: options.port ?? DEFAULT_PORT, strictPort: false, open: false, ...(secret !== undefined ? { allowedHosts: [hostname().toLowerCase()] } : {}) },
    optimizeDeps: config.components ? { include: ["react", "react-dom/client"] } : {},
    plugins: [matterPlugin({ vite: loaded.vite, root, project, config, clientDir: path.join(distDir, "client"), runtimeFile: path.join(distDir, "runtime.js") })],
  });
  // Before it listens, so nothing is ever answered without the key.
  if (secret !== undefined) {
    const http = server.httpServer;
    if (!http) {
      await server.close();
      throw new Error("There is no server to put the key on.");
    }
    guard(http as unknown as import("node:http").Server, secret, () => {
      const at = http.address();
      return at && typeof at !== "string" ? at.port : 0;
    });
  }
  await server.listen();

  const address = server.httpServer?.address();
  if (!address || typeof address === "string") {
    await server.close();
    throw new Error("The server did not report a port.");
  }
  const key = secret === undefined ? "" : `?${KEY_PARAM}=${secret}`;
  const network = options.host === true ? networkAddresses().map((name) => `http://${name}:${address.port}/${key}`) : [];
  return { url: `http://${LOOPBACK}:${address.port}/${key}`, network, project, config, ownVite: loaded.own, close: () => server.close() };
}
