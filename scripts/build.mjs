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
// Vite leaves the line breaks and spaces in a library, and leaves a server build as it is, unless the output itself is told to be small.
const small = { minify: true };

await rm(dist, { recursive: true, force: true });

await build({
  ...shared,
  plugins: [react()],
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: path.join(dist, "client"),
    emptyOutDir: true,
    minify: true,
    lib: { entry: path.join(root, "src/client/main.tsx"), formats: ["es"], fileName: () => "matter.js" },
    rolldownOptions: { output: small },
  },
});
await copyFile(path.join(root, "src/client/favicon.svg"), path.join(dist, "client/favicon.svg"));

await build({
  ...shared,
  build: {
    outDir: dist,
    emptyOutDir: false,
    minify: true,
    lib: { entry: path.join(root, "src/runtime/runtime.ts"), formats: ["es"], fileName: () => "runtime.js" },
    rolldownOptions: { external: ["react", "react-dom/client"], output: small },
  },
});

await build({
  ...shared,
  build: {
    outDir: dist,
    emptyOutDir: false,
    minify: true,
    target: "node22",
    ssr: true,
    rolldownOptions: {
      input: { cli: path.join(root, "src/server/cli.ts"), index: path.join(root, "src/index.ts") },
      output: { ...small, format: "es", entryFileNames: "[name].js", chunkFileNames: "[name]-[hash].js" },
      external: ["vite"],
    },
  },
});

console.log(`Built ${path.relative(root, dist) || "."}/`);
