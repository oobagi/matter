import path from "node:path";
import { fileURLToPath } from "node:url";

/** The command line itself, built or not. Node runs the source as it is, for the tests. */
export const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), import.meta.url.endsWith(".ts") ? "cli.ts" : "cli.js");

/** The word that makes the command line a project's server, for the hub and no one else. */
export const CHILD_COMMAND = "__child";
