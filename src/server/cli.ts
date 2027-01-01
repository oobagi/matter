import { spawn } from "node:child_process";
import path from "node:path";
import { DEFAULT_PORT } from "../shared/hub.ts";
import { startMatter } from "./start.ts";

const HELP = `Matter: a canvas for your project.

Usage
  matter [folder] [options]

  folder          The project to open. Default: the current folder.

Options
  --port <n>      The port to serve on. Default: ${DEFAULT_PORT}.
  --host          Open it to other devices on this Wi-Fi, such as a phone.
                  The link then has a key in it, and nothing answers without it.
  --open          Open the link in your browser.
  -h, --help      Show this help.
`;

function openInBrowser(url: string): void {
  const command = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
  const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
  spawn(command, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  let root = process.cwd();
  let port = DEFAULT_PORT;
  let open = false;
  let host = false;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? "";
    if (arg === "-h" || arg === "--help") {
      process.stdout.write(HELP);
      return;
    }
    if (arg === "--open") open = true;
    else if (arg === "--host") host = true;
    else if (arg === "--port" || arg.startsWith("--port=")) {
      const value = arg.includes("=") ? arg.slice("--port=".length) : (args[++index] ?? "");
      port = Number.parseInt(value, 10);
      if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`"${value}" is not a port.`);
    } else if (arg.startsWith("-")) throw new Error(`Unknown option ${arg}. Try matter --help.`);
    else root = path.resolve(arg);
  }

  const matter = await startMatter({ root, port, host });
  const relative = (file: string) => path.relative(root, file) || ".";
  const lines = [``, `  Matter is open on ${matter.project}`];
  if (host) {
    lines.push(`  Here        ${matter.url}`);
    for (const link of matter.network) lines.push(`  Wi-Fi       ${link}`);
    lines.push(``, matter.network.length > 0 ? `  Anyone on this Wi-Fi who has that link can see and change this project until Matter is stopped.` : `  No network was found, so it is open on this machine only.`);
  } else lines.push(`  ${matter.url}`);
  lines.push(``, `  Boards      ${relative(path.join(matter.config.dir, "boards"))}`);
  if (matter.config.error) lines.push(`  Components  ${matter.config.error}`);
  else if (matter.config.components) lines.push(`  Components  ${matter.config.components.replace(/^\//, "")}`);
  else lines.push(`  Components  none yet: add a matter.config.ts to show yours`);
  process.stdout.write(`${lines.join("\n")}\n\n`);
  if (open) openInBrowser(matter.url);

  const stop = () => {
    void matter.close().finally(() => process.exit(0));
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((error: unknown) => {
  process.stderr.write(`\n  Matter could not start: ${error instanceof Error ? error.message : String(error)}\n\n`);
  process.exit(1);
});
