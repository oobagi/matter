import { mkdir, readdir, readFile, rm, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { startHub, type Hub } from "../src/server/hub.ts";
import { isAlive, readRecords } from "../src/server/records.ts";
import type { HubState, ProjectState } from "../src/shared/hub.ts";
import { ask, board, clear, project, socket, stream, tempFolder, until } from "./serving.ts";

let dir: string;
let hub: Hub;

const state = async (): Promise<HubState> => JSON.parse((await ask(hub.port, "/__hub/api/state")).body) as HubState;
const shop = async (): Promise<ProjectState> => (await state()).projects.find((one) => one.id === "shop") as ProjectState;
const is = (wanted: ProjectState["state"]) => until(async () => (await shop()).state === wanted, `the project is ${wanted}`);

async function begin(idleMs = 60_000): Promise<void> {
  dir = await tempFolder("hub");
  vi.stubEnv("MATTER_HOME", path.join(dir, "home"));
  await project(path.join(dir, "shop"), { "package.json": `{"name":"@acme/shop"}`, "src/secret.ts": `export const from = "the project";\n`, "matter/boards/first.json": board("First"), "matter/boards/second.json": board("Second"), "matter/boards.json": `{"order":["second","first"]}` });
  hub = await startHub({ port: 0, idleMs, homeDir: path.join(dir, "site") });
  hub.add(path.join(dir, "shop"));
}
async function end(): Promise<void> {
  await hub.close();
  vi.unstubAllEnvs();
  await clear(dir);
}

describe("a hub", () => {
  beforeAll(() => begin());
  afterAll(end);

  it("lists a project that is asleep with its boards, and starts nothing to do so", async () => {
    const now = await state();
    expect(now.hub).toMatchObject({ pid: process.pid, port: hub.port, onDemand: false });
    expect(now.hub.memory).toBeGreaterThan(1_000_000);
    expect(now.hub.version).toMatch(/^\d+\.\d+\.\d+/);
    expect(now.projects).toHaveLength(1);
    expect(now.projects[0]).toMatchObject({ id: "shop", name: "shop", root: path.join(dir, "shop"), state: "asleep", lastOpenedAt: "" });
    expect(now.projects[0]?.boards.map(({ id, name }) => ({ id, name }))).toEqual([
      { id: "second", name: "Second" },
      { id: "first", name: "First" },
    ]);
    expect(Date.parse(now.projects[0]?.boards[0]?.modified ?? "")).toBeGreaterThan(Date.now() - 60_000);
    expect(now.projects[0]).not.toHaveProperty("pid");
  });

  it("has a line of words at its own address, and the home page once there is one", async () => {
    expect(await ask(hub.port, "/")).toMatchObject({ status: 200, body: expect.stringContaining("Matter is running") });
    await project(path.join(dir, "site"), { "index.html": "<h1>Home</h1>", "assets/home.js": "// home" });
    await writeFile(path.join(dir, "secret.html"), "not for anyone");
    expect(await ask(hub.port, "/")).toMatchObject({ body: "<h1>Home</h1>", headers: { "content-type": "text/html; charset=utf-8" } });
    expect((await ask(hub.port, "/assets/home.js")).body).toBe("// home");
    expect((await ask(hub.port, "/..%2Fsecret.html")).status).toBe(404);
    expect((await ask(hub.port, "/nothing")).status).toBe(404);
  });

  it("wakes a project when it is asked for, once for everyone who asks", async () => {
    expect(await ask(hub.port, "/shop?board=first")).toMatchObject({ status: 302, headers: { location: "/shop/?board=first" } });
    expect((await shop()).state).toBe("asleep");
    const [page, source, boards] = await Promise.all([ask(hub.port, "/shop/?board=first"), ask(hub.port, "/shop/src/secret.ts"), ask(hub.port, "/shop/__matter/api/boards")]);
    expect(page.body).toContain(`<meta name="matter-base" content="/shop/" />`);
    expect(source.body).toContain("the project");
    expect(JSON.parse(boards.body)).toHaveLength(2);
    const now = await shop();
    expect(now).toMatchObject({ state: "awake", windows: 0, components: false });
    expect(now.pid).not.toBe(process.pid);
    expect(now.memory).toBeGreaterThan(1_000_000);
    expect(Date.parse(now.sleepsAt ?? "")).toBeGreaterThan(Date.now());
    expect(Date.parse(now.lastOpenedAt)).toBeGreaterThan(Date.now() - 60_000);
    // One server for the three of them, which wrote down that it is there. It is this hub's, so it is none of the others.
    expect(readRecords()).toMatchObject([{ pid: now.pid, kind: "child", port: now.port, root: path.join(dir, "shop"), project: "@acme/shop" }]);
    expect((await state()).others).toEqual([]);
  });

  it("passes on what a browser sends, as it sent it", async () => {
    const mine = { Host: `localhost:${hub.port}`, Origin: `http://localhost:${hub.port}` };
    const large = board("First").replace("[]", `[], "pad": "${"x".repeat(3_000_000)}"`);
    expect((await ask(hub.port, "/shop/__matter/api/boards/first?by=me", { method: "PUT", headers: mine, body: large })).status).toBe(200);
    expect(await readFile(path.join(dir, "shop/matter/boards/first.json"), "utf8")).toBe(large);
    // In pieces, with no length given.
    expect((await ask(hub.port, "/shop/__matter/api/boards/first", { method: "PUT", headers: { ...mine, "Transfer-Encoding": "chunked" }, body: board("First") })).status).toBe(200);
    expect(await readFile(path.join(dir, "shop/matter/boards/first.json"), "utf8")).toBe(board("First"));
    const theirs = await ask(hub.port, "/shop/__matter/api/boards/first", { method: "PUT", headers: { ...mine, Origin: "http://evil.example" }, body: "{}" });
    expect(theirs.status).toBe(403);
    const picture = Buffer.from(Array.from({ length: 256 }, (_, byte) => byte));
    expect((await ask(hub.port, "/shop/__matter/api/assets?name=a.png", { method: "POST", headers: mine, body: picture })).status).toBe(200);
    const sent = await ask(hub.port, "/shop/__matter/assets/a.png");
    expect(sent.headers["content-length"]).toBe("256");
    expect((await ask(hub.port, "/shop/__matter/assets/a.png", { headers: { "If-None-Match": String(sent.headers.etag) } })).status).toBe(304);
  });

  it("passes events on as they happen, and counts each stream as a window", async () => {
    const events = await stream(hub.port, "/shop/__matter/api/events");
    expect(events.headers["content-type"]).toBe("text/event-stream");
    await events.until(/connected/);
    expect(await shop()).toMatchObject({ windows: 1 });
    expect(await shop()).not.toHaveProperty("sleepsAt");
    await ask(hub.port, "/shop/__matter/api/boards/first?by=window-a", { method: "PUT", body: board("Renamed") });
    await events.until(/"type":"saved","id":"first","by":"window-a"/);
    events.close();
    await until(async () => (await shop()).windows === 0, "the window is gone");
  });

  it("passes on the socket Vite updates the page over", async () => {
    expect((await socket(hub.port, "/shop/")).status).toBe(101);
    const token = /const wsToken = "([^"]+)"/.exec((await ask(hub.port, "/shop/@vite/client")).body)?.[1] ?? "";
    expect((await socket(hub.port, `/shop/?token=${token}`, "vite-hmr")).first).toContain(`"connected"`);
    expect((await socket(hub.port, "/nobody/")).status).toBe(503);
  });

  it("sends a file asked for by its place in the app to the project whose page asked", async () => {
    const page = (host: string) => ({ headers: { Referer: `http://${host}/shop/__matter/screen` } });
    expect(await ask(hub.port, "/logo.png?v=1", page(`127.0.0.1:${hub.port}`))).toMatchObject({ status: 307, headers: { location: "/shop/logo.png?v=1" } });
    expect((await ask(hub.port, "/logo.png", page("evil.example"))).status).toBe(404);
  });

  it("hands over one board as it is in its file", async () => {
    const answer = await ask(hub.port, "/__hub/api/projects/shop/boards/first");
    expect(answer).toMatchObject({ status: 200, headers: { "content-type": "application/json; charset=utf-8" } });
    expect(answer.body).toBe(await readFile(path.join(dir, "shop/matter/boards/first.json"), "utf8"));
    expect((await ask(hub.port, "/__hub/api/projects/shop/boards/none")).status).toBe(404);
    expect((await ask(hub.port, "/__hub/api/projects/shop/boards/..%2F..%2Fpackage")).status).toBe(404);
  });

  it("says which project has an icon of its own, and hands it over as a picture", async () => {
    expect(await shop()).not.toHaveProperty("icon");
    expect((await ask(hub.port, "/__hub/api/projects/shop/icon")).status).toBe(404);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16"/></svg>`;
    await project(path.join(dir, "shop"), { "public/favicon.svg": svg });
    const { icon } = await shop();
    expect(icon).toEqual(expect.any(String));
    const answer = await ask(hub.port, `/__hub/api/projects/shop/icon?v=${icon}`);
    expect(answer).toMatchObject({ status: 200, body: svg, headers: { "content-type": "image/svg+xml", "x-content-type-options": "nosniff", "content-security-policy": expect.stringContaining("sandbox") } });
    // A server the hub did not start is known by its process, and only a live one is answered for.
    const run = path.join(dir, "home/run");
    await writeFile(path.join(run, `${process.ppid}.json`), JSON.stringify({ pid: process.ppid, kind: "standalone", port: 1, root: path.join(dir, "shop"), project: "shop", startedAt: new Date().toISOString(), url: "http://127.0.0.1:1/" }));
    expect((await state()).others[0]).toMatchObject({ pid: process.ppid, icon });
    expect(await ask(hub.port, `/__hub/api/others/${process.ppid}/icon`)).toMatchObject({ status: 200, body: svg });
    expect((await ask(hub.port, "/__hub/api/others/4000000/icon")).status).toBe(404);
    await rm(path.join(run, `${process.ppid}.json`));
    await rm(path.join(dir, "shop/public/favicon.svg"));
    expect(await shop()).not.toHaveProperty("icon");
  });

  it("makes a board in a project", async () => {
    const made = await ask(hub.port, "/__hub/api/projects/shop/boards", { method: "POST", body: `{"name":"Third one"}` });
    expect(JSON.parse(made.body)).toEqual({ id: "third-one", name: "Third one" });
    expect((await shop()).boards.map((one) => one.id)).toEqual(["second", "first", "third-one"]);
  });

  it("names the servers it did not start, and drops a record whose server is gone", async () => {
    const record = (pid: number) => ({ pid, kind: "standalone", port: 1, root: "/work/other", project: "other", startedAt: new Date().toISOString(), url: "http://127.0.0.1:1/" });
    const run = path.join(dir, "home/run");
    await writeFile(path.join(run, `${process.ppid}.json`), JSON.stringify(record(process.ppid)));
    await writeFile(path.join(run, "4000000.json"), JSON.stringify(record(4_000_000)));
    expect((await state()).others).toMatchObject([{ ...record(process.ppid), startedAt: expect.any(String) }]);
    expect(await readdir(run)).not.toContain("4000000.json");
    await rm(path.join(run, `${process.ppid}.json`));
  });

  it("takes changes from its own page only, and answers to no other name", async () => {
    const other = { Origin: "http://evil.example" };
    for (const [method, route] of [["POST", "projects"], ["DELETE", "projects/shop"], ["POST", "projects/shop/stop"], ["POST", "projects/shop/boards"], ["POST", "stop"]] as const) expect((await ask(hub.port, `/__hub/api/${route}`, { method, headers: other, body: "{}" })).status).toBe(403);
    for (const address of ["/", "/shop/", "/__hub/api/state"]) expect((await ask(hub.port, address, { headers: { Host: `evil.example:${hub.port}` } })).status).toBe(403);
    expect((await shop()).state).toBe("awake");
  });

  it("adds a project and forgets it, and never touches its files", async () => {
    const root = path.join(dir, "notes");
    await project(root, { "matter/boards/a.json": board("A") });
    const add = (body: unknown) => ask(hub.port, "/__hub/api/projects", { method: "POST", body: JSON.stringify(body) });
    expect(JSON.parse((await add({ root })).body)).toMatchObject({ id: "notes", state: "asleep", boards: [{ id: "a" }] });
    expect((await add({ root: "notes" })).status).toBe(400);
    expect((await add({ root: path.join(dir, "nowhere") })).status).toBe(404);
    expect((await ask(hub.port, "/__hub/api/projects", { method: "POST", body: "{ nope" })).status).toBe(400);
    await ask(hub.port, "/notes/");
    const pid = (await state()).projects.find((one) => one.id === "notes")?.pid as number;
    expect(isAlive(pid)).toBe(true);
    expect((await ask(hub.port, "/__hub/api/projects/notes", { method: "DELETE" })).status).toBe(200);
    expect(isAlive(pid)).toBe(false);
    expect((await state()).projects.map((one) => one.id)).toEqual(["shop"]);
    expect((await ask(hub.port, "/notes/")).status).toBe(404);
    expect(await readdir(path.join(root, "matter/boards"))).toEqual(["a.json"]);
  });

  it("puts a project to sleep when told, tells its page not to hurry back, and wakes it again", async () => {
    const events = await stream(hub.port, "/shop/__matter/api/events");
    await events.until(/connected/);
    const { pid } = await shop();
    expect(JSON.parse((await ask(hub.port, "/__hub/api/projects/shop/stop", { method: "POST" })).body)).toMatchObject({ id: "shop", state: "asleep" });
    await events.ended;
    expect(events.text()).toMatch(/\n\nretry: 3600000\n\n$/);
    expect(isAlive(pid as number)).toBe(false);
    // The page's other way back does not wake it either.
    expect((await socket(hub.port, "/shop/")).status).toBe(503);
    expect((await shop()).state).toBe("asleep");
    expect((await ask(hub.port, "/shop/")).status).toBe(200);
    expect((await shop()).pid).not.toBe(pid);
  });

  it("says when a server stops by itself, and starts it again", async () => {
    process.kill((await shop()).pid as number, "SIGKILL");
    await is("failed");
    expect((await shop()).error).toContain("stopped by itself (SIGKILL)");
    expect((await ask(hub.port, "/shop/")).status).toBe(200);
    await is("awake");
  });

  it("tells whoever listens each time something changes", async () => {
    const events = await stream(hub.port, "/__hub/api/events");
    await events.until(/"state":"awake"/);
    await ask(hub.port, "/__hub/api/projects/shop/stop", { method: "POST" });
    await events.until(/"state":"asleep"[^\n]*\n\n$/);
    // A board file that changed is news too, though nothing told the hub.
    await writeFile(path.join(dir, "shop/matter/boards/first.json"), board("By hand"));
    await events.until(/"By hand"/);
    events.close();
  });
});

describe("a project that cannot start", () => {
  beforeEach(() => begin());
  afterEach(end);

  it("says why, to everyone who waited, and is tried again the next time", async () => {
    const config = path.join(dir, "shop/vite.config.js");
    await project(path.join(dir, "shop"), { "vite.config.js": `throw new Error("No <b>plugin</b> here");\n` }, ["vite"]);
    const [page, words] = await Promise.all([ask(hub.port, "/shop/", { headers: { Accept: "text/html" } }), ask(hub.port, "/shop/src/secret.ts")]);
    expect(page).toMatchObject({ status: 503, headers: { "content-type": "text/html; charset=utf-8" } });
    expect(page.body).toContain("No &lt;b&gt;plugin&lt;/b&gt; here");
    expect(words).toMatchObject({ status: 503, body: expect.stringContaining("No <b>plugin</b> here") });
    expect(await shop()).toMatchObject({ state: "failed", error: expect.stringContaining("plugin") });
    await writeFile(config, "export default {};\n");
    await utimes(config, new Date(), new Date());
    expect((await ask(hub.port, "/shop/")).status).toBe(200);
    expect(await shop()).not.toHaveProperty("error");
  });

  it("is forgotten once its folder is gone", async () => {
    await clear(path.join(dir, "shop"));
    expect((await state()).projects).toEqual([]);
    expect((await ask(hub.port, "/shop/")).status).toBe(404);
  });

  it("is forgotten when its page is asked for first", async () => {
    await clear(path.join(dir, "shop"));
    expect((await ask(hub.port, "/shop/")).status).toBe(404);
    expect((await state()).projects).toEqual([]);
  });

  it("has its server stopped when its folder goes while it runs", async () => {
    await ask(hub.port, "/shop/");
    const pid = (await shop()).pid as number;
    await clear(path.join(dir, "shop"));
    expect((await state()).projects).toEqual([]);
    await until(() => !isAlive(pid), "its server is gone");
  });

  it("is asleep, not failed, when it is stopped while it starts", async () => {
    const page = ask(hub.port, "/shop/");
    await is("waking");
    await ask(hub.port, "/__hub/api/projects/shop/stop", { method: "POST" });
    expect((await page).status).toBe(503);
    expect((await shop()).state).toBe("asleep");
    expect((await ask(hub.port, "/shop/")).status).toBe(200);
  });
});

describe("a project nobody looks at", () => {
  beforeEach(() => begin(400));
  afterEach(end);

  it("goes to sleep, and not while a window has it open", async () => {
    const events = await stream(hub.port, "/shop/__matter/api/events");
    await events.until(/connected/);
    const pid = (await shop()).pid as number;
    await new Promise((resolve) => setTimeout(resolve, 1_200));
    expect(await shop()).toMatchObject({ state: "awake", pid, windows: 1 });
    events.close();
    await is("asleep");
    await until(() => !isAlive(pid), "its server is gone");
  });

  it("has its boards read from the folder its config names, once it has run", async () => {
    await project(path.join(dir, "shop"), { "matter.config.json": `{"dir":"./design"}`, "design/boards/there.json": board("There") });
    await mkdir(path.join(dir, "shop/matter"), { recursive: true });
    expect((await shop()).boards).toHaveLength(2);
    await ask(hub.port, "/shop/");
    await is("asleep");
    expect((await shop()).boards.map((one) => one.id)).toEqual(["there"]);
  });
});
