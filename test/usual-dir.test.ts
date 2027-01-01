import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { boardsDirOf, usualDir } from "../src/server/store.ts";

const made: string[] = [];
const project = (...folders: string[]): string => {
  const root = mkdtempSync(path.join(tmpdir(), "matter-dir-"));
  made.push(root);
  for (const folder of folders) mkdirSync(path.join(root, folder), { recursive: true });
  return root;
};

afterEach(() => {
  for (const root of made.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("where a project's boards are kept, when its config does not say", () => {
  it("is .matter in a project that has no boards yet", () => {
    const root = project();
    expect(usualDir(root)).toBe(path.join(root, ".matter"));
  });

  it("is the matter folder of a project that already keeps its boards there", () => {
    const root = project("matter/boards");
    expect(usualDir(root)).toBe(path.join(root, "matter"));
  });

  it("is .matter once the project has one, whatever else is there", () => {
    const root = project("matter/boards", ".matter");
    expect(usualDir(root)).toBe(path.join(root, ".matter"));
  });

  it("is looked for again when the folder a project last said is gone", () => {
    const root = project(".matter/boards");
    expect(boardsDirOf(root, path.join(root, "matter"))).toBe(path.join(root, ".matter"));
    expect(boardsDirOf(root, path.join(root, ".matter"))).toBe(path.join(root, ".matter"));
    expect(boardsDirOf(root)).toBe(path.join(root, ".matter"));
  });

  it("is .matter beside a folder named matter that holds no boards", () => {
    const root = project("matter/notes");
    expect(usualDir(root)).toBe(path.join(root, ".matter"));
  });
});
