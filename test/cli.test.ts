import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { agentPlist } from "../src/server/launchd.ts";
import { isAlive } from "../src/server/records.ts";
import { span, statusText } from "../src/server/status.ts";
import type { HubState, RunRecord } from "../src/shared/hub.ts";
import { ask, board, clear, project, stream, tempFolder, until } from "./serving.ts";

const CLI = path.join(import.meta.dirname, "../src/server/cli.ts");

describe("the command line", () => {
  let dir: string;
  let environment: NodeJS.ProcessEnv;
  const started: ChildProcess[] = [];

  /** Run a command to its end. */
  const run = (...args: string[]): Promise<{ code: number | null; out: string }> =>
    new Promise((resolve) => {
      const child = start(args);
      let out = "";
      for (const from of [child.stdout, child.stderr]) from?.on("data", (chunk: Buffer) => (out += chunk.toString("utf8")));
      child.on("close", (code) => resolve({ code, out }));
    });
  /** Start a command that stays, and wait for the address it prints. */
  const serve = async (...args: string[]): Promise<{ child: ChildProcess; link: string; port: number }> => {
    const child = start(args);
    let out = "";
    for (const from of [child.stdout, child.stderr]) from?.on("data", (chunk: Buffer) => (out += chunk.toString("utf8")));
    await until(() => /http:\S+\n/.test(out) || child.exitCode !== null, "an address is printed");
    const link = /http:\S+/.exec(out)?.[0];
    if (link === undefined) throw new Error(out);
    return { child, link, port: Number(new URL(link).port) };
  };
  const start = (args: string[], stdio: number | "pipe" = "pipe") => {
    const child = spawn(process.execPath, [CLI, ...args], { cwd: dir, env: environment, stdio: stdio === "pipe" ? ["ignore", "pipe", "pipe"] : [stdio, stdio, stdio] });
    started.push(child);
    return child;
  };
  const gone = (child: ChildProcess) => until(() => child.exitCode !== null || child.signalCode !== null, "the process ends");
  const records = async (): Promise<RunRecord[]> => {
    const names = await readdir(path.join(dir, "home/run")).catch(() => []);
    return Promise.all(names.map(async (name) => JSON.parse(await readFile(path.join(dir, "home/run", name), "utf8")) as RunRecord));
  };

  beforeEach(async () => {
    dir = await tempFolder("cli");
    await project(path.join(dir, "shop"), { "package.json": `{"name":"@acme/shop"}`, "matter/boards/first.json": board("First") });
    await project(path.join(dir, "notes"), { "matter/boards/a.json": board("A") });
    // Writes down each time a process that is not a project's server loads Vite.
    await writeFile(
      path.join(dir, "watch.mjs"),
      `import { appendFileSync } from "node:fs";
import { registerHooks } from "node:module";
if (!process.argv.includes("__child")) registerHooks({ resolve(name, context, next) { if (name === "vite" || name.includes("/vite/")) appendFileSync(${JSON.stringify(path.join(dir, "loaded-vite"))}, process.argv.join(" ") + "\\n"); return next(name, context); } });
`,
    );
    environment = { ...process.env, MATTER_HOME: path.join(dir, "home"), MATTER_HUB_PORT: "0", NODE_OPTIONS: `--import=${path.join(dir, "watch.mjs")}` };
  });
  afterEach(async () => {
    for (const child of started.splice(0)) {
      if (child.exitCode !== null || child.signalCode !== null) continue;
      child.kill("SIGTERM");
      await gone(child);
    }
    await until(async () => (await records()).every((record) => !isAlive(record.pid)), "nothing is left running");
    await clear(dir);
  });

  it("is the hub when none is running, and joins it when one is", async () => {
    const hub = await serve("shop");
    expect(hub.link).toBe(`http://127.0.0.1:${hub.port}/shop/`);
    expect(await run("notes")).toEqual({ code: 0, out: `http://127.0.0.1:${hub.port}/notes/\n` });
    expect(await run("shop")).toEqual({ code: 0, out: `${hub.link}\n` });
    expect((await ask(hub.port, "/shop/")).status).toBe(200);

    const { out } = await run("status");
    expect(out).toContain(`Hub: http://127.0.0.1:${hub.port}/`);
    expect(out).toMatch(/Awake\n {2}Project .*\n {2}shop +http:\S+\/shop\/ +\d+ MB +\d+ s +0 +in [45] min/);
    expect(out).toMatch(/Asleep\n {2}Project .*\n {2}notes +http:\S+\/notes\//);
    const json = JSON.parse((await run("status", "--json")).out) as HubState;
    expect(json).toMatchObject({ hub: { pid: hub.child.pid, port: hub.port }, others: [] });
    const child = json.projects.find((one) => one.id === "shop")?.pid as number;

    expect((await run("stop", "./shop")).out).toBe("shop is asleep. Its link wakes it.\n");
    expect(isAlive(child)).toBe(false);
    expect((await run("stop", "shop")).out).toBe("shop was asleep already.\n");
    expect(await run("stop", "nobody")).toMatchObject({ code: 1, out: expect.stringContaining("knows no project called nobody") });

    await ask(hub.port, "/notes/");
    expect(await run("stop")).toEqual({ code: 0, out: "Stopped the hub and everything it started.\n" });
    await gone(hub.child);
    expect(hub.child.exitCode).toBe(0);
    expect(await records()).toEqual([]);
    // The hub served two projects, and never loaded Vite itself.
    expect(existsSync(path.join(dir, "loaded-vite"))).toBe(false);
  });

  it("says what is there with no hub running", async () => {
    expect((await run("status")).out).toContain("No projects yet");
    expect((await run("stop")).out).toContain("not running");
    const hub = await serve("shop");
    hub.child.kill("SIGINT");
    await gone(hub.child);
    const alone = await serve("notes", "--port", String(await freePort()));
    expect(alone.link).toBe(`http://127.0.0.1:${alone.port}/`);
    // Served by itself, a project's Vite runs in this very process.
    expect(existsSync(path.join(dir, "loaded-vite"))).toBe(true);
    const { out } = await run("status");
    expect(out).toContain("Hub: not running");
    expect(out).toMatch(/Asleep\n.*\n {2}shop /);
    expect(out).toMatch(new RegExp(`Other Matter servers\\n.*\\n {2}notes +http://127.0.0.1:${alone.port}/ .* ${alone.child.pid} +started by hand`));
    expect(JSON.parse((await run("status", "--json")).out)).toMatchObject({ hub: null, projects: [{ id: "shop", state: "asleep", boards: [{ id: "first" }] }], others: [{ pid: alone.child.pid, kind: "standalone" }] });
    alone.child.kill("SIGTERM");
    await gone(alone.child);
    expect(await records()).toEqual([]);
  });

  it("leaves no project running when the hub is cut off", async () => {
    const hub = await serve("shop");
    await ask(hub.port, "/shop/");
    const child = (await records()).find((record) => record.kind === "child")?.pid as number;
    expect(isAlive(child)).toBe(true);
    hub.child.kill("SIGKILL");
    await until(() => !isAlive(child), "the project's server ends");
  });

  it("serves from a socket it was handed, prints nothing to it, and closes by itself", async () => {
    environment = { ...environment, MATTER_IDLE_MS: "700" };
    const before = (await serve("shop")).child;
    before.kill("SIGTERM");
    await gone(before);

    // As launchd does it: one listening socket, as input, output and error output all three.
    const listening = net.createServer();
    await new Promise<void>((resolve) => listening.listen(0, "127.0.0.1", resolve));
    const { port } = listening.address() as net.AddressInfo;
    const hub = start(["hub", "--on-demand"], (listening as unknown as { _handle: { fd: number } })._handle.fd);
    // From here on only the hub has it.
    await new Promise((resolve) => listening.close(resolve));

    expect((await ask(port, "/shop/")).status).toBe(200);
    const now = JSON.parse((await ask(port, "/__hub/api/state")).body) as HubState;
    expect(now.hub).toMatchObject({ pid: hub.pid, port, onDemand: true });
    const events = await stream(port, "/shop/__matter/api/events");
    await events.until(/connected/);
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    expect(hub.exitCode).toBeNull();
    events.close();
    await gone(hub);
    expect(hub.exitCode).toBe(0);
    expect(isAlive(now.projects[0]?.pid as number)).toBe(false);
    expect(await readFile(path.join(dir, "home/hub.log"), "utf8")).toMatch(/The hub started on http:\S+\n[\s\S]*The hub closed\.\n$/);
  });

  it("refuses what it does not know, in plain words", async () => {
    expect(await run("nowhere")).toMatchObject({ code: 1, out: expect.stringContaining("There is no folder at") });
    expect(await run("status", "--open")).toMatchObject({ code: 1, out: expect.stringContaining("Unknown option --open") });
    expect(await run("shop", "--port", "no")).toMatchObject({ code: 1, out: expect.stringContaining(`"no" is not a port`) });
    expect((await run("--help")).out).toContain("matter status [--json]");
  });
});

async function freePort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as net.AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

describe("matter status", () => {
  it("tells a length of time in words", () => {
    expect([4_000, 90_000, 3_600_000 * 5 + 120_000, 86_400_000 * 3].map(span)).toEqual(["4 s", "1 min", "5 h 2 min", "3 days"]);
  });

  it("says where the hub will be when the system starts it", () => {
    expect(statusText({ hub: null, projects: [], others: [] }, { address: "http://127.0.0.1:1/", installed: true })).toContain("It starts on the first visit to http://127.0.0.1:1/");
  });
});

describe("what launchd is told", () => {
  const plist = agentPlist({ node: "/usr/local/bin/node", cli: "/work/R&D/dist/cli.js", port: 5300, environment: { PATH: "/usr/bin:/bin" } });

  it("holds the port and hands the hub the socket", () => {
    expect(plist).toContain("<string>/work/R&amp;D/dist/cli.js</string>");
    expect(plist).toMatch(/<key>SockServiceName<\/key>\s*<string>5300<\/string>/);
    expect(plist).toMatch(/<key>inetdCompatibility<\/key>\s*<dict>\s*<key>Wait<\/key>\s*<true\/>/);
  });

  it.runIf(process.platform === "darwin")("is a property list macOS can read", async () => {
    const dir = await tempFolder("plist");
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "a.plist"), plist);
    const read = JSON.parse(execFileSync("plutil", ["-convert", "json", "-o", "-", path.join(dir, "a.plist")], { encoding: "utf8" })) as Record<string, unknown>;
    expect(read).toMatchObject({ Label: "dev.matter.hub", ProgramArguments: ["/usr/local/bin/node", "/work/R&D/dist/cli.js", "hub", "--on-demand"], inetdCompatibility: { Wait: true }, Sockets: { Hub: { SockNodeName: "127.0.0.1" } } });
    await clear(dir);
  });
});
