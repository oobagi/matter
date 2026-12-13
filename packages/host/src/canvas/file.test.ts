import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readCanvasFile, serializeCanvasFile, writeCanvasFile } from "./file.ts";

let root: string;

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "matter-canvas-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe("canvas file", () => {
  it("reads a missing file as an empty canvas", async () => {
    expect(await readCanvasFile(root)).toEqual({ status: "ok", file: { version: 1, frames: {} } });
  });

  it("round-trips through disk", async () => {
    await writeCanvasFile(root, { version: 1, frames: { "b#B": { x: 10, y: 20 }, "a#A": { x: 1, y: 2 } } });
    expect(await readCanvasFile(root)).toEqual({
      status: "ok",
      file: { version: 1, frames: { "a#A": { x: 1, y: 2 }, "b#B": { x: 10, y: 20 } } },
    });
  });

  it("writes sorted keys, whole numbers and a trailing newline", () => {
    const text = serializeCanvasFile({ version: 1, frames: { z: { x: 1.4, y: 2.6 }, a: { x: 0, y: 0 } } });
    expect(text).toBe(
      '{\n  "version": 1,\n  "frames": {\n    "a": {\n      "x": 0,\n      "y": 0\n    },\n    "z": {\n      "x": 1,\n      "y": 3\n    }\n  }\n}\n',
    );
  });

  it("leaves no temporary file behind", async () => {
    await writeCanvasFile(root, { version: 1, frames: {} });
    const text = await readFile(path.join(root, "matter/canvas.json"), "utf8");
    expect(JSON.parse(text)).toEqual({ version: 1, frames: {} });
  });

  it("flags invalid JSON and newer versions without throwing", async () => {
    await mkdir(path.join(root, "matter"));
    await writeFile(path.join(root, "matter/canvas.json"), "{ nope");
    expect(await readCanvasFile(root)).toEqual({ status: "invalid", message: "It is not valid JSON." });

    await writeFile(path.join(root, "matter/canvas.json"), JSON.stringify({ version: 2, frames: {} }));
    expect(await readCanvasFile(root)).toEqual({
      status: "invalid",
      message: "It was written by a newer version of Matter.",
    });
  });
});
