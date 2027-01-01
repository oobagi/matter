/** One project's server, run by a hub in a process of its own. It tells the hub how it is, and ends when the hub does. */
import type { LoadedConfig } from "./config.ts";
import type { ChildMessage } from "./project.ts";
import { keepRecord } from "./records.ts";
import { startMatter, type Matter } from "./start.ts";

/** How long the server has to close before the process ends anyway. */
const CLOSE_MS = 2_000;

export async function runChild(root: string, base: string): Promise<void> {
  let matter: Matter | undefined;
  const end = () => {
    setTimeout(() => process.exit(0), CLOSE_MS);
    void Promise.resolve(matter?.close())
      .catch(() => {})
      .finally(() => process.exit(0));
  };
  // The hub is gone, however it went, so there is nobody left to serve.
  process.on("disconnect", () => process.exit(0));
  process.on("SIGTERM", end);
  // Ctrl+C in a terminal reaches every process in it. The hub hears it too, and stops this one in its own time.
  process.on("SIGINT", () => {});
  if (!process.connected) throw new Error("Only a hub starts this.");

  const tell = (message: ChildMessage, then?: () => void) => process.send?.(message, () => then?.());
  const about = (config: LoadedConfig) => ({ dir: config.dir, components: Boolean(config.components) });
  try {
    matter = await startMatter({ root, base, port: 0, onConfig: (config) => tell({ type: "config", ...about(config) }) });
    keepRecord({ kind: "child", port: matter.port, root, project: matter.project, url: matter.url });
    tell({ type: "ready", port: matter.port, project: matter.project, ...about(matter.config) });
  } catch (error) {
    tell({ type: "failed", message: error instanceof Error ? error.message : String(error) }, () => process.exit(1));
  }
}
