import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "electron-vite";
import type { Plugin } from "vite";

// Workspace packages ship TypeScript source, so they are bundled in.
// Real npm dependencies (such as the native parser) stay external.
const bundledWorkspacePackages = ["@matter/host", "@matter/protocol"];

/**
 * A strict Content Security Policy for the packaged editor.
 * It is left out in development because Vite's hot reload needs inline scripts.
 * Frames come from the local frame server, which is the only origin allowed in iframes.
 */
function contentSecurityPolicy(): Plugin {
  const policy = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "frame-src http://127.0.0.1:*",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
  return {
    name: "matter:csp",
    apply: "build",
    transformIndexHtml: () => [
      { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: policy }, injectTo: "head-prepend" },
    ],
  };
}

export default defineConfig({
  main: {
    build: {
      externalizeDeps: { exclude: bundledWorkspacePackages },
    },
  },
  preload: {
    build: {
      // A sandboxed preload script must be a single CommonJS file.
      externalizeDeps: false,
      rolldownOptions: {
        output: { format: "cjs" },
      },
    },
  },
  renderer: {
    root: path.resolve(import.meta.dirname, "src/renderer"),
    build: { minify: true },
    plugins: [react(), tailwindcss(), contentSecurityPolicy()],
  },
});
