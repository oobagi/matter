/**
 * `matter install`: macOS itself holds the hub's port and starts the hub on the first visit, so nothing of Matter's
 * runs until then. launchd hands the hub the listening socket as its input, output and error output, which is why
 * the hub started this way prints nothing (see `quiet.ts`).
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { homedir } from "node:os";
import path from "node:path";

export const LABEL = "dev.matter.hub";

export const agentFile = (): string => path.join(homedir(), "Library", "LaunchAgents", `${LABEL}.plist`);

export const isInstalled = (): boolean => process.platform === "darwin" && existsSync(agentFile());

export interface AgentOptions {
  node: string;
  cli: string;
  port: number;
  /** What the hub and the projects it starts find in their environment. launchd gives them almost nothing. */
  environment: Readonly<Record<string, string>>;
}

const text = (value: string) => `<string>${value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</string>`;

/** What launchd is told. */
export function agentPlist({ node, cli, port, environment }: AgentOptions): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  ${text(LABEL)}
  <key>ProgramArguments</key>
  <array>
    ${[node, cli, "hub", "--on-demand"].map(text).join("\n    ")}
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    ${Object.entries(environment)
      .map(([name, value]) => `<key>${name}</key>\n    ${text(value)}`)
      .join("\n    ")}
  </dict>
  <key>Sockets</key>
  <dict>
    <key>Hub</key>
    <dict>
      <key>SockNodeName</key>
      <string>127.0.0.1</string>
      <key>SockServiceName</key>
      <string>${port}</string>
      <key>SockFamily</key>
      <string>IPv4</string>
      <key>SockType</key>
      <string>stream</string>
    </dict>
  </dict>
  <key>inetdCompatibility</key>
  <dict>
    <key>Wait</key>
    <true/>
  </dict>
  <key>ProcessType</key>
  <string>Interactive</string>
</dict>
</plist>
`;
}

/** Node by an address that outlives an upgrade of it. The one it runs from can have its version in it. */
function stableNode(): string {
  const same = (file: string) => {
    try {
      return realpathSync(file) === realpathSync(process.execPath);
    } catch {
      return false;
    }
  };
  // Homebrew keeps a versioned Node, such as node@24, out of `bin`, under `opt`.
  const major = process.versions.node.split(".")[0];
  const places = ["/opt/homebrew", "/usr/local"].flatMap((prefix) => [`${prefix}/bin/node`, `${prefix}/opt/node@${major}/bin/node`]);
  return places.find(same) ?? process.execPath;
}

const target = () => `gui/${process.getuid?.() ?? 0}`;

function launchctl(...args: string[]): void {
  execFileSync("launchctl", args, { stdio: ["ignore", "ignore", "pipe"] });
}

function unload(): void {
  try {
    launchctl("bootout", `${target()}/${LABEL}`);
  } catch {
    // It was not loaded.
  }
}

function onlyOnMac(): void {
  if (process.platform !== "darwin") throw new Error("This works on macOS only. Elsewhere, run: matter hub");
}

const isFree = (port: number): Promise<boolean> =>
  new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
  });

export async function install(cli: string, port: number): Promise<void> {
  onlyOnMac();
  unload();
  // launchd lets go of the port a moment after it is told to.
  for (let tries = 0; !(await isFree(port)); tries += 1) {
    if (tries === 10) throw new Error(`Port ${port} is taken by something else. Stop that first. matter status shows the Matter servers that are running.`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const node = stableNode();
  const environment = {
    PATH: [...new Set([path.dirname(node), ...(process.env.PATH ?? "/usr/bin:/bin").split(":")])].join(":"),
    ...(process.env.MATTER_HOME ? { MATTER_HOME: path.resolve(process.env.MATTER_HOME) } : {}),
    ...(process.env.MATTER_IDLE_MS ? { MATTER_IDLE_MS: process.env.MATTER_IDLE_MS } : {}),
  };
  mkdirSync(path.dirname(agentFile()), { recursive: true });
  writeFileSync(agentFile(), agentPlist({ node, cli, port, environment }));
  launchctl("bootstrap", target(), agentFile());
}

export function uninstall(): void {
  onlyOnMac();
  unload();
  rmSync(agentFile(), { force: true });
}
