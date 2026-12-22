import path from "node:path";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// A small Vite + React + Tailwind app with a path alias, to try Matter on.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.join(path.dirname(fileURLToPath(import.meta.url)), "src") } },
});
