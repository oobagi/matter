import type { ViteDevServer } from "vite";

/** Files a project writes class names in. */
const SOURCE_FILE = /\.(?:[cm]?[jt]sx?|html|mdx?|vue|svelte|astro)$/;
/** How long to wait for more files to be added before the stylesheets are built again. */
const STYLES_DELAY_MS = 30;

/**
 * Build the page's stylesheets again when a source file is added.
 *
 * Tailwind finds a project's class names by reading its files when it builds
 * a stylesheet, and from then on only watches the files it read. A component
 * file added while Matter is open is never read, so classes written only
 * there would have no CSS. Building the stylesheet again reads the new file
 * and starts watching it, and the page gets the new styles as a hot update.
 * Stylesheets without Tailwind are built again too, which costs little and
 * changes nothing.
 */
export function rebuildStylesOnAdd(server: Pick<ViteDevServer, "watcher" | "environments">): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  server.watcher.on("add", (file: string) => {
    if (!SOURCE_FILE.test(file) || file.split(/[\\/]/).includes("node_modules")) return;
    clearTimeout(timer);
    timer = setTimeout(() => void rebuildStyles(server), STYLES_DELAY_MS);
  });
}

async function rebuildStyles(server: Pick<ViteDevServer, "environments">): Promise<void> {
  const environment = server.environments.client;
  const sheets = [...environment.moduleGraph.idToModuleMap.values()].filter((module) => module.file?.endsWith(".css") === true);
  for (const sheet of sheets) {
    try {
      await environment.reloadModule(sheet);
    } catch {
      // A stylesheet that fails to build shows its own error in the page.
    }
  }
}
