import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { DEFAULT_PORT } from "../shared/hub.ts";
import { CHILD_COMMAND, CLI } from "./command.ts";

// What each command needs is loaded by that command. The hub stays small because it never loads what starts Vite.

const HELP = `Matter: a canvas for your project.

Usage
  matter [folder]                 Open a project in the hub, and print its link.
                                  Starts the hub here if none is running.
  matter [folder] --port <n>      Serve one project by itself, on a port of its own.
  matter [folder] --host          The same, open to other devices on this Wi-Fi.
  matter status [--json]          Show what is running, where, and what it costs.
  matter stop [name or folder]    Put one project to sleep, or stop the hub and
                                  everything it started.
  matter hub                      Run only the hub, here.
  matter install                  macOS: start the hub by itself on the first visit.
  matter uninstall                macOS: undo that.

  folder          The project to open. Default: the current folder. Write ./status
                  for a folder that is named like a command.

The hub serves every project at one address, http://127.0.0.1:${DEFAULT_PORT}/<name>/.
A project wakes when its link is opened and sleeps five minutes after its last
window is closed.

Options
  --port <n>      The port to serve on.
  --host          Open it to other devices on this Wi-Fi, such as a phone.
                  The link then has a key in it, and nothing answers without it.
  --open          Open the link in your browser.
  --json          With status: print it as JSON.
  -h, --help      Show this help.
`;

const COMMANDS = ["status", "stop", "hub", "install", "uninstall"] as const;
type Command = (typeof COMMANDS)[number] | "open";

interface Asked {
  command: Command;
  /** The folder, or for stop the name or folder. */
  what?: string;
  port?: number;
  host: boolean;
  open: boolean;
  json: boolean;
  onDemand: boolean;
}

/** The options each command takes. */
const TAKES: Readonly<Record<Command, readonly string[]>> = { open: ["--port", "--host", "--open"], status: ["--json"], stop: [], hub: ["--open", "--on-demand"], install: [], uninstall: [] };

function readArgs(args: readonly string[]): Asked {
  const command: Command = COMMANDS.find((name) => name === args[0]) ?? "open";
  const asked: Asked = { command, host: false, open: false, json: false, onDemand: false };
  for (let index = command === "open" ? 0 : 1; index < args.length; index += 1) {
    const arg = args[index] ?? "";
    const name = arg.split("=", 1)[0] as string;
    if (!arg.startsWith("-")) {
      if (command !== "open" && command !== "stop") throw new Error(`matter ${command} takes no folder.`);
      asked.what = arg;
    } else if (!TAKES[command].includes(name)) throw new Error(`Unknown option ${arg}. Try matter --help.`);
    else if (name === "--port") {
      const value = arg.includes("=") ? arg.slice("--port=".length) : (args[++index] ?? "");
      asked.port = Number.parseInt(value, 10);
      if (!Number.isInteger(asked.port) || asked.port < 1 || asked.port > 65535) throw new Error(`"${value}" is not a port.`);
    } else if (arg === "--host") asked.host = true;
    else if (arg === "--open") asked.open = true;
    else if (arg === "--json") asked.json = true;
    else if (arg === "--on-demand") asked.onDemand = true;
    else throw new Error(`Unknown option ${arg}. Try matter --help.`);
  }
  return asked;
}

const say = (...lines: string[]): void => void process.stdout.write(`${lines.join("\n")}\n`);

function openInBrowser(url: string): void {
  const command = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
  const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
  spawn(command, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

/** Stop on Ctrl+C, when asked to by the system, and when the terminal it runs in is closed. */
function onStop(end: () => void): void {
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(signal, end);
}

/** The first port from `port` on that nothing on this machine has. A server open to the network can share a port with one that is not, and the link for this machine would then lead to the other one. */
async function freeHere(port: number): Promise<number> {
  for (let next = port; next <= 65535; next += 1) {
    const free = await new Promise<boolean>((resolve) => {
      const server = net.createServer();
      server.once("error", () => resolve(false));
      server.listen(next, "127.0.0.1", () => server.close(() => resolve(true)));
    });
    if (free) return next;
  }
  return port;
}

/** One project on a port of its own, with no hub. */
async function serveOne(root: string, asked: Asked): Promise<void> {
  const [{ startMatter }, { keepRecord }] = await Promise.all([import("./start.ts"), import("./records.ts")]);
  const { host } = asked;
  const port = asked.port ?? DEFAULT_PORT;
  const matter = await startMatter({ root, port: host ? await freeHere(port) : port, host });
  // The key is printed here and written down nowhere.
  keepRecord({ kind: "standalone", port: matter.port, root, project: matter.project, url: matter.url.replace(/\?.*$/, "") });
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
  say(...lines, ``);
  if (asked.open) openInBrowser(matter.url);
  onStop(() => void matter.close().finally(() => process.exit(0)));
}

/** Be the hub, in this terminal, until it is stopped. */
async function beHub(root: string | undefined, open: boolean): Promise<void> {
  const [{ startHub }, { keepRecord }] = await Promise.all([import("./hub.ts"), import("./records.ts")]);
  const hub = await startHub({ print: (text) => void process.stderr.write(text) });
  keepRecord({ kind: "hub", port: hub.port, root: "", project: "", url: hub.url });
  onStop(() => void hub.close());
  void hub.closed.then(() => process.exit(0));
  const link = root === undefined ? hub.url : `${hub.url}${hub.add(root).id}/`;
  say(``, `  ${link}`, ``, `  The Matter hub runs here until you press Ctrl+C. Open another project with: matter <folder>`, ``);
  if (open) openInBrowser(link);
}

/** Be the hub the system started on a visit, on the socket it handed over as this process's input. */
async function beHubOnDemand(): Promise<void> {
  const { printToLog } = await import("./quiet.ts");
  const log = printToLog();
  const line = (text: string) => log(`${new Date().toISOString()} ${text}\n`);
  const fail = (error: unknown) => {
    line(`The hub stopped: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}`);
    process.exit(1);
  };
  process.on("uncaughtException", fail);
  process.on("unhandledRejection", fail);
  try {
    const [{ startHub }, { keepRecord }] = await Promise.all([import("./hub.ts"), import("./records.ts")]);
    const hub = await startHub({ fd: 0, onDemand: true, print: log });
    keepRecord({ kind: "hub", port: hub.port, root: "", project: "", url: hub.url });
    line(`The hub started on ${hub.url}`);
    onStop(() => void hub.close());
    await hub.closed;
    line("The hub closed.");
    process.exit(0);
  } catch (error) {
    fail(error);
  }
}

/** Open a project in the hub: the one that is running, or else this process. */
async function openInHub(root: string, open: boolean): Promise<void> {
  const [{ findHub, addProject }, { hubPort }, { realFolder }] = await Promise.all([import("./hub-client.ts"), import("./hub.ts"), import("./registry.ts")]);
  if (realFolder(root) === undefined) throw new Error(`There is no folder at ${root}.`);
  const join = async (): Promise<boolean> => {
    const hub = await findHub(true);
    if (!hub) return false;
    const link = `${hub.url}${(await addProject(hub, root)).id}/`;
    say(link);
    if (open) openInBrowser(link);
    return true;
  };
  if (await join()) return;
  try {
    await beHub(root, open);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
    // Another one may have started in the same moment.
    if (await join()) return;
    throw new Error(`Port ${hubPort()} is taken by something that is not a Matter hub. Stop that first, or serve this project by itself with: matter --port <n>`, { cause: error });
  }
}

async function showStatus(json: boolean): Promise<void> {
  const [{ readStatus, statusText }, { hubPort }, { isInstalled }] = await Promise.all([import("./status.ts"), import("./hub.ts"), import("./launchd.ts")]);
  const status = await readStatus();
  if (json) return say(JSON.stringify(status, null, 2));
  process.stdout.write(statusText(status, { address: `http://127.0.0.1:${hubPort()}/`, installed: isInstalled() }));
}

async function stop(what: string | undefined): Promise<void> {
  const [{ findHub, stopHub, stopProject }, { realFolder }, { isInstalled }] = await Promise.all([import("./hub-client.ts"), import("./registry.ts"), import("./launchd.ts")]);
  const hub = await findHub();
  if (!hub) return say("The hub is not running, so there is nothing to stop.");
  if (what === undefined) {
    await stopHub(hub);
    return say("Stopped the hub and everything it started.", ...(hub.state.hub.onDemand && isInstalled() ? ["It starts again on the next visit. To end that: matter uninstall"] : []));
  }
  const { projects } = hub.state;
  const root = realFolder(path.resolve(what));
  const named = projects.filter((project) => project.name === what);
  const project = projects.find((other) => other.id === what) ?? (named.length === 1 ? named[0] : undefined) ?? projects.find((other) => other.root === root);
  if (!project) throw new Error(named.length > 1 ? `More than one project is called ${what}. Use one of: ${named.map((other) => other.id).join(", ")}` : `The hub knows no project called ${what}. matter status lists them.`);
  await stopProject(hub, project.id);
  say(project.state === "asleep" ? `${project.name} was asleep already.` : `${project.name} is asleep. Its link wakes it.`);
}

/** Whether this was to start something, for what is said when it does not work. */
let starting = false;

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args[0] === CHILD_COMMAND) {
    const { runChild } = await import("./child.ts");
    return runChild(args[1] ?? "", args[2] ?? "/");
  }
  if (args.includes("-h") || args.includes("--help")) return say(HELP.trimEnd());
  const asked = readArgs(args);
  starting = asked.command === "open" || asked.command === "hub";
  if (asked.command === "hub") return asked.onDemand ? beHubOnDemand() : startOnlyHub(asked.open);
  if (asked.command === "status") return showStatus(asked.json);
  if (asked.command === "stop") return stop(asked.what);
  if (asked.command === "install" || asked.command === "uninstall") {
    const [{ install, uninstall }, { hubPort }] = await Promise.all([import("./launchd.ts"), import("./hub.ts")]);
    if (asked.command === "uninstall") {
      uninstall();
      return say("macOS no longer starts the hub. Run it yourself with: matter hub");
    }
    await install(CLI, hubPort());
    return say(`Installed. The hub starts on the first visit to http://127.0.0.1:${hubPort()}/ and stops when nothing is open.`, `It runs Matter from ${path.dirname(CLI)}. If that folder moves, install again.`);
  }
  const root = path.resolve(asked.what ?? ".");
  return asked.host || asked.port !== undefined ? serveOne(root, asked) : openInHub(root, asked.open);
}

async function startOnlyHub(open: boolean): Promise<void> {
  const { findHub } = await import("./hub-client.ts");
  const hub = await findHub(true);
  if (hub) return say(`A hub is running already, at ${hub.url}`);
  await beHub(undefined, open);
}

main().catch((error: unknown) => {
  process.stderr.write(`\n  ${starting ? "Matter could not start: " : ""}${error instanceof Error ? error.message : String(error)}\n\n`);
  process.exit(1);
});
