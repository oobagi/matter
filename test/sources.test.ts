import { describe, expect, it } from "vitest";
import { importFrom } from "../src/server/sources.ts";

const folder = "/app/src/pages";

describe("importFrom", () => {
  it("writes the path from the folder the page is meant for, without the extension", () => {
    expect(importFrom("/app/src/ui/Button.tsx", { aliases: [], folder })).toEqual({ from: "../ui/Button", relative: true });
    expect(importFrom("/app/src/pages/parts/Row.ts", { aliases: [], folder })).toEqual({ from: "./parts/Row", relative: true });
    expect(importFrom("/app/src/ui/index.ts", { aliases: [], folder })).toEqual({ from: "../ui", relative: true });
    expect(importFrom("/app/src/ui/Button.tsx", { aliases: [], folder: "/app" })).toEqual({ from: "./src/ui/Button", relative: true });
    expect(importFrom("/app/src/pages/index.tsx", { aliases: [], folder })).toEqual({ from: ".", relative: true });
  });

  it("uses an alias of the project's that covers the file, the closest one first", () => {
    const aliases = [
      { find: "@", replacement: "/app/src" },
      { find: "@ui/", replacement: "/app/src/ui/" },
      { find: "~other", replacement: "/elsewhere" },
    ];
    expect(importFrom("/app/src/ui/Button.tsx", { aliases, folder })).toEqual({ from: "@ui/Button" });
    expect(importFrom("/app/src/lib/format.ts", { aliases, folder })).toEqual({ from: "@/lib/format" });
    expect(importFrom("/app/src/ui/index.ts", { aliases, folder })).toEqual({ from: "@ui" });
    expect(importFrom("/app/vendor/thing.js", { aliases, folder })).toEqual({ from: "../../vendor/thing", relative: true });
    expect(importFrom("/app/srcother/x.ts", { aliases, folder })).toEqual({ from: "../../srcother/x", relative: true });
  });
});
