import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// React and plain CSS, and nothing else.
export default defineConfig({ plugins: [react()] });
