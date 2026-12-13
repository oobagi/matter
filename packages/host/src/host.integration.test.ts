import { cp, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { HostEvent, HostResponse, ProjectSnapshot } from "@matter/protocol";
import { createHost, type Host } from "./index.ts";

/**
 * Runs the real host against a copy of the sample app, with the sample app's
 * real Vite. Slower than a unit test, and the only thing that proves a frame
 * actually reaches a browser-ready state.
 */
const sampleApp = path.dirname(createRequire(import.meta.url).resolve("@matter/sample-app/package.json"));

let root: string;
let host: Host;
let nextId = 0;
const events: HostEvent[] = [];

async function call(method: string, params: unknown): Promise<HostResponse> {
  const response = await host.handle({ id: nextId++, method, params });
  if (!response) throw new Error("The host did not answer.");
  return response;
}

async function callOk<T>(method: string, params: unknown): Promise<T> {
  const response = await call(method, params);
  if (!response.ok) throw new Error(`${response.error.code}: ${response.error.message}`);
  return response.result as T;
}

async function waitFor<T>(read: () => T | undefined, what: string): Promise<T> {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const value = read();
    if (value !== undefined) return value;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error(`Timed out waiting for ${what}.`);
}

beforeAll(async () => {
  // Work on a copy so the test can write files without touching the repo.
  root = await mkdtemp(path.join(os.tmpdir(), "matter-host-"));
  await cp(sampleApp, root, {
    recursive: true,
    filter: (source) => !source.includes(`${path.sep}node_modules`),
  });
  await symlink(path.join(sampleApp, "node_modules"), path.join(root, "node_modules"), "dir");
  host = createHost({ emit: (event) => events.push(event) });
});

afterAll(async () => {
  await host.dispose();
  await rm(root, { recursive: true, force: true });
});

describe("host", () => {
  let snapshot: ProjectSnapshot;

  it("opens a project and lists its frames in a default layout", async () => {
    snapshot = await callOk<ProjectSnapshot>("project.open", { root });
    expect(snapshot.name).toBe("@matter/sample-app");
    expect(snapshot.problems).toEqual([]);
    expect(snapshot.frames.map((frame) => frame.id)).toEqual([
      "button#Primary",
      "button#Secondary",
      "button#Danger",
      "dashboard#Desktop",
      "dashboard#Mobile",
      "dashboard#AllDone",
      "sign-in#Desktop",
      "sign-in#Mobile",
    ]);
    const allDone = snapshot.frames.find((frame) => frame.id === "dashboard#AllDone");
    expect(allDone).toMatchObject({ name: "All done", group: "Dashboard", width: 390, height: 844 });
    expect(snapshot.frameServerOrigin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
  });

  it("serves a frame page and a compiled entry module", async () => {
    const frame = snapshot.frames[0];
    if (!frame) throw new Error("No frames.");

    const page = await fetch(snapshot.frameServerOrigin + frame.path);
    expect(page.status).toBe(200);
    const html = await page.text();
    const entryUrl = /<script type="module" src="(\/@matter\/frame-entry\/[^"]+)"/.exec(html)?.[1];
    expect(entryUrl).toBeDefined();

    const entry = await fetch(snapshot.frameServerOrigin + entryUrl);
    expect(entry.status).toBe(200);
    expect(entry.headers.get("content-type")).toContain("javascript");
    const code = await entry.text();
    expect(code).toContain("/matter/frames/button.frames.tsx");
    expect(code).toContain("/matter/setup.ts");

    const framesModule = await fetch(`${snapshot.frameServerOrigin}/matter/frames/button.frames.tsx`);
    expect(framesModule.status, await framesModule.text()).toBe(200);
  });

  it("refuses to serve files that are not frames files", async () => {
    for (const file of ["package.json", "matter/frames/../../package.json", "src/App.tsx"]) {
      const query = new URLSearchParams({ file, export: "x" });
      const response = await fetch(`${snapshot.frameServerOrigin}/__matter/frame?${query}`);
      expect(response.status, file).toBe(404);
    }
  });

  it("does not write a canvas file just because a project was opened", async () => {
    await expect(readFile(path.join(root, "matter/canvas.json"), "utf8")).rejects.toThrow();
  });

  it("moves a frame and saves every position", async () => {
    const moved = await callOk<ProjectSnapshot>("canvas.moveFrames", {
      moves: [{ frameId: "button#Primary", x: -400.4, y: 250.6 }],
    });
    expect(moved.frames.find((frame) => frame.id === "button#Primary")).toMatchObject({ x: -400, y: 251 });

    const saved = JSON.parse(await readFile(path.join(root, "matter/canvas.json"), "utf8"));
    expect(saved.version).toBe(1);
    expect(Object.keys(saved.frames)).toHaveLength(8);
    expect(saved.frames["button#Primary"]).toEqual({ x: -400, y: 251 });
  });

  it("rejects bad requests with a clear code", async () => {
    const unknownFrame = await call("canvas.moveFrames", { moves: [{ frameId: "nope", x: 0, y: 0 }] });
    expect(unknownFrame).toMatchObject({ ok: false, error: { code: "invalid_request" } });

    const badParams = await call("canvas.moveFrames", { moves: "all of them" });
    expect(badParams).toMatchObject({ ok: false, error: { code: "invalid_request" } });

    const unknownCommand = await call("files.deleteEverything", {});
    expect(unknownCommand).toMatchObject({ ok: false, error: { code: "unknown_command" } });

    expect(await host.handle("not a request")).toBeUndefined();
  });

  it("notices a new frames file", async () => {
    events.length = 0;
    await writeFile(
      path.join(root, "matter/frames/empty.frames.tsx"),
      "export const Blank = { viewport: { width: 200, height: 100 }, render: () => <p>Blank</p> };\n",
    );
    const event = await waitFor(
      () => events.find((item) => item.snapshot.frames.some((frame) => frame.id === "empty#Blank")),
      "the new frame to appear",
    );
    const blank = event.snapshot.frames.find((frame) => frame.id === "empty#Blank");
    // New frames land below everything that already has a saved position.
    const lowestSaved = Math.max(
      ...event.snapshot.frames.filter((frame) => frame.id !== "empty#Blank").map((frame) => frame.y + frame.height),
    );
    expect(blank?.y).toBeGreaterThan(lowestSaved);
  });

  it("reports a syntax error as a problem and keeps the other frames", async () => {
    events.length = 0;
    await writeFile(path.join(root, "matter/frames/empty.frames.tsx"), "export const Blank = {{{\n");
    const event = await waitFor(() => events.find((item) => item.snapshot.problems.length > 0), "a problem");
    expect(event.snapshot.problems[0]?.file).toBe("matter/frames/empty.frames.tsx");
    expect(event.snapshot.frames).toHaveLength(8);
  });

  it("says so when a folder is not a project it can open", async () => {
    const empty = await mkdtemp(path.join(os.tmpdir(), "matter-empty-"));
    try {
      const response = await call("project.open", { root: empty });
      expect(response).toMatchObject({ ok: false, error: { code: "unsupported_project" } });
    } finally {
      await rm(empty, { recursive: true, force: true });
    }
  });
});
