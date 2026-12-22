// Builds Matter's three parts: the UI (a browser bundle with its own React),
// the runtime (a module the project's Vite serves, so React stays outside it)
// and the server (the command line tool).
import { copyFile, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { build } from "vite";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// `MATTER_DIST` builds somewhere else, so a server running from `dist/` is left alone.
const dist = path.resolve(root, process.env.MATTER_DIST ?? "dist");
const shared = { root, configFile: false, logLevel: "warn", publicDir: false };

await rm(dist, { recursive: true, force: true });

await build({
  ...shared,
  plugins: [react()],
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: path.join(dist, "client"),
    emptyOutDir: true,
    sourcemap: true,
    lib: { entry: path.join(root, "src/client/main.tsx"), formats: ["es"], fileName: () => "matter.js" },
  },
});
await copyFile(path.join(root, "src/client/favicon.svg"), path.join(dist, "client/favicon.svg"));

await build({
  ...shared,
  build: {
    outDir: dist,
    emptyOutDir: false,
    minify: false,
    lib: { entry: path.join(root, "src/runtime/runtime.ts"), formats: ["es"], fileName: () => "runtime.js" },
    rollupOptions: { external: ["react", "react-dom/client"] },
  },
});

await build({
  ...shared,
  build: {
    outDir: dist,
    emptyOutDir: false,
    minify: false,
    target: "node22",
    ssr: true,
    rollupOptions: {
      input: { cli: path.join(root, "src/server/cli.ts"), index: path.join(root, "src/index.ts") },
      output: { format: "es", entryFileNames: "[name].js", chunkFileNames: "[name]-[hash].js" },
      external: ["vite"],
    },
  },
});

console.log(`Built ${path.relative(root, dist) || "."}/`);
