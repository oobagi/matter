import { describe, expect, it } from "vitest";
import { canvasFile, commands, isCommandName } from "./index.ts";

describe("canvasFile", () => {
  it("accepts a valid file", () => {
    const parsed = canvasFile.safeParse({ version: 1, frames: { "a#B": { x: 0, y: -20.5 } } });
    expect(parsed.success).toBe(true);
  });

  it("rejects a file from a newer version", () => {
    expect(canvasFile.safeParse({ version: 2, frames: {} }).success).toBe(false);
  });

  it("rejects positions that are not finite numbers", () => {
    const parsed = canvasFile.safeParse({ version: 1, frames: { a: { x: Infinity, y: 0 } } });
    expect(parsed.success).toBe(false);
  });
});

describe("commands", () => {
  it("knows its own names", () => {
    expect(isCommandName("project.open")).toBe(true);
    expect(isCommandName("toString")).toBe(false);
    expect(isCommandName(42)).toBe(false);
  });

  it("rejects an empty move list", () => {
    expect(commands["canvas.moveFrames"].params.safeParse({ moves: [] }).success).toBe(false);
  });
});
