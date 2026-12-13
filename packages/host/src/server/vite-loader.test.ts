import { describe, expect, it } from "vitest";
import { resolveEsmEntry } from "./vite-loader.ts";

describe("resolveEsmEntry", () => {
  it("reads a string export", () => {
    expect(resolveEsmEntry({ exports: "./index.mjs" })).toBe("./index.mjs");
  });

  it("prefers the import condition", () => {
    expect(
      resolveEsmEntry({ exports: { ".": { require: "./index.cjs", import: "./dist/node/index.js" } } }),
    ).toBe("./dist/node/index.js");
  });

  it("follows nested conditions", () => {
    expect(
      resolveEsmEntry({ exports: { ".": { import: { types: "./index.d.ts", default: "./index.js" } } } }),
    ).toBe("./index.js");
  });

  it("falls back to module, then main", () => {
    expect(resolveEsmEntry({ module: "./esm.js", main: "./cjs.js" })).toBe("./esm.js");
    expect(resolveEsmEntry({ main: "./cjs.js" })).toBe("./cjs.js");
    expect(resolveEsmEntry({})).toBeUndefined();
  });
});
