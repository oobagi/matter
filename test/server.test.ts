import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { entrySource, importAddress } from "../src/server/config.ts";
import { resolveEsmEntry } from "../src/server/load-vite.ts";
import { isPinnable, pinSelfImports } from "../src/server/pin.ts";
import { assetName, BoardStore } from "../src/server/store.ts";

describe("config", () => {
  it("turns a path in the config into an address a page can import", () => {
    expect(importAddress("./src/components.tsx", "/work/app", "/work/app")).toBe("/src/components.tsx");
    expect(importAddress("../shared/ui/index.ts", "/work/app", "/work/app")).toBe("/@fs/work/shared/ui/index.ts");
    expect(importAddress("@fontsource-variable/geist", "/work/app", "/work/app")).toBe("@fontsource-variable/geist");
  });

  it("writes the module that loads the definitions", () => {
    const source = entrySource({ dir: "/work/app/matter", components: "/src/components.tsx", setup: ["some-font", "/src/index.css"], exportName: "families", themes: [], tokens: [], screens: [] }, "/@matter/runtime.js");
    expect(source).toContain(`import { load, fail } from "/@matter/runtime.js";`);
    expect(source.indexOf(`await import("some-font")`)).toBeLessThan(source.indexOf(`await import("/src/index.css")`));
    expect(source.indexOf(`await import("/src/index.css")`)).toBeLessThan(source.indexOf(`await import("/src/components.tsx")`));
    expect(source).toContain(`exportName: "families"`);
    expect(source).toContain(`import.meta.hot.accept("/src/components.tsx"`);
  });

  it("loads nothing when the config names no components", () => {
    expect(entrySource({ dir: "/x", setup: [], themes: [], tokens: [], screens: [] }, "/@matter/runtime.js")).toBe("export {};\n");
  });
});

describe("loading Vite", () => {
  it("finds a package's entry for import", () => {
    expect(resolveEsmEntry({ exports: { ".": { import: "./dist/node/index.js", require: "./index.cjs" } } })).toBe("./dist/node/index.js");
    expect(resolveEsmEntry({ exports: "./main.js" })).toBe("./main.js");
    expect(resolveEsmEntry({ module: "./esm.js", main: "./cjs.js" })).toBe("./esm.js");
  });
});

describe("pinSelfImports", () => {
  it("makes a module's import of itself name the copy that was asked for", () => {
    const code = `import * as RefreshRuntime from "/@react-refresh";\nexport function Button() {}\nimport * as __vite_react_currentExports from "/src/ui/Button.tsx?t=300";\n`;
    expect(pinSelfImports(code, "/src/ui/Button.tsx?t=100")).toContain(`from "/src/ui/Button.tsx?t=100";`);
    expect(pinSelfImports(code, "/src/ui/Button.tsx")).toContain(`from "/src/ui/Button.tsx";`);
  });

  it("leaves the name a hot update is sent to as it is", () => {
    const first = `import { createHotContext as __vite__createHotContext } from "/@vite/client";import.meta.hot = __vite__createHotContext("/src/ui/Button.tsx");const a = 1;\n`;
    const self = `import * as __vite_react_currentExports from "/src/ui/Button.tsx?t=300";\n`;
    const pinned = pinSelfImports(first + self, "/src/ui/Button.tsx?t=100");
    expect(pinned).toContain(`__vite__createHotContext("/src/ui/Button.tsx");`);
    expect(pinned).toContain(`from "/src/ui/Button.tsx?t=100";`);
  });

  it("leaves other imports alone", () => {
    const code = `import { cx } from "/src/ui/cx.ts?t=300";\nconst text = "/src/ui/Button.tsx?t=300";\n`;
    expect(pinSelfImports(code, "/src/ui/Button.tsx?t=100")).toBe(code);
  });

  it("only looks at the project's own modules", () => {
    expect(isPinnable("/src/ui/Button.tsx?t=100")).toBe(true);
    expect(isPinnable("/@matter/runtime.js")).toBe(false);
    expect(isPinnable("/node_modules/.vite/deps/react.js")).toBe(false);
    expect(isPinnable("/src/index.css")).toBe(false);
  });
});

describe("BoardStore", () => {
  let dir: string;
  let store: BoardStore;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "matter-test-"));
    store = new BoardStore(path.join(dir, "matter"));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it("starts with no boards and no folder", async () => {
    expect(await store.list()).toEqual([]);
    expect(await store.read("anything")).toBeUndefined();
  });

  it("creates boards with file names that do not clash", async () => {
    expect(await store.create("Inbox AI draft")).toEqual({ id: "inbox-ai-draft", name: "Inbox AI draft" });
    expect(await store.create("Inbox AI draft")).toEqual({ id: "inbox-ai-draft-2", name: "Inbox AI draft" });
    expect(await store.list()).toEqual([
      { id: "inbox-ai-draft", name: "Inbox AI draft" },
      { id: "inbox-ai-draft-2", name: "Inbox AI draft" },
    ]);
    expect(JSON.parse((await store.read("inbox-ai-draft")) ?? "")).toEqual({ version: 2, name: "Inbox AI draft", items: [] });
  });

  it("knows its own writes from someone else's", async () => {
    await store.write("a", "one", "this window");
    expect(store.writerOf("a", "one")).toBe("this window");
    await writeFile(store.boardFile("a"), "two");
    expect(store.writerOf("a", (await store.read("a")) ?? "")).toBeUndefined();
  });

  it("lists a hand-made file by its name, or by its file name when it has none", async () => {
    await store.write("by-hand", `{ "items": [] }`);
    await store.write("broken", `{ nope`);
    expect(await store.list()).toEqual([
      { id: "broken", name: "broken" },
      { id: "by-hand", name: "by-hand" },
    ]);
  });

  it("refuses a name that would leave the folder", async () => {
    await expect(store.write("../escape", "x")).rejects.toThrow();
    expect(await store.read("../escape")).toBeUndefined();
    expect(store.assetFile("../../secret.png")).toBeUndefined();
    expect(store.assetFile("notes.txt")).toBeUndefined();
  });

  it("renames a board's file along with the board", async () => {
    await store.create("Untitled");
    await store.write("untitled", `{ "name": "Untitled", "items": [{ "id": "n", "type": "note", "text": "Keep me" }] }`);
    expect(await store.rename("untitled", "Inbox AI draft")).toEqual({ id: "inbox-ai-draft", name: "Inbox AI draft" });
    expect(await store.read("untitled")).toBeUndefined();
    expect(JSON.parse((await store.read("inbox-ai-draft")) ?? "")).toMatchObject({ name: "Inbox AI draft", items: [{ id: "n", text: "Keep me" }] });
    // A name whose file is taken gets a number, and a board keeps its file when only the spelling changes.
    await store.create("Notes");
    expect(await store.rename("inbox-ai-draft", "Notes")).toEqual({ id: "notes-2", name: "Notes" });
    expect(await store.rename("notes-2", "NOTES 2")).toEqual({ id: "notes-2", name: "NOTES 2" });
    // A renamed board keeps its place in the list.
    expect((await store.list()).map((board) => board.id)).toEqual(["notes-2", "notes"]);
  });

  const ids = async () => (await store.list()).map((board) => board.id);

  it("lists boards in the order they were put in, and a new one last", async () => {
    await store.create("Zebra");
    await store.create("Apple");
    await store.create("Mango");
    expect(await ids()).toEqual(["zebra", "apple", "mango"]);
    expect((await store.order(["mango", "zebra", "apple"])).map((board) => board.id)).toEqual(["mango", "zebra", "apple"]);
    expect(JSON.parse(await readFile(store.orderFile, "utf8"))).toEqual({ order: ["mango", "zebra", "apple"] });
    // A board left out of the order asked for stays, after the ones named. One that is not there is passed over.
    expect((await store.order(["apple", "nobody"])).map((board) => board.id)).toEqual(["apple", "mango", "zebra"]);
  });

  it("lists a file made by hand after the ones in order, by its file name", async () => {
    await store.create("Zebra");
    await store.write("by-hand", `{ "items": [] }`);
    await store.write("a-hand", `{ "items": [] }`);
    expect(await ids()).toEqual(["zebra", "a-hand", "by-hand"]);
    // An order file that cannot be read is the same as none.
    await writeFile(store.orderFile, "{ nope");
    expect(await ids()).toEqual(["a-hand", "by-hand", "zebra"]);
  });

  it("copies a board to the place under it", async () => {
    await store.create("Checkout");
    await store.create("Notes");
    await store.write("checkout", `{ "name": "Checkout", "items": [{ "id": "n", "type": "note", "text": "Keep me" }] }`);
    expect(await store.duplicate("checkout")).toEqual({ id: "checkout-copy", name: "Checkout copy" });
    expect(await store.duplicate("checkout")).toEqual({ id: "checkout-copy-2", name: "Checkout copy 2" });
    expect(await ids()).toEqual(["checkout", "checkout-copy-2", "checkout-copy", "notes"]);
    expect(JSON.parse((await store.read("checkout-copy")) ?? "")).toMatchObject({ name: "Checkout copy", items: [{ id: "n", text: "Keep me" }] });
    expect(await store.duplicate("nobody")).toBeUndefined();
  });

  it("brings a deleted board back to its place", async () => {
    await store.create("One");
    await store.create("Two");
    await store.create("Three");
    await store.write("two", `{ "name": "Two", "items": [{ "id": "n", "type": "note", "text": "Keep me" }] }`);
    const gone = await store.remove("two");
    expect(gone?.at).toBe(1);
    expect(await ids()).toEqual(["one", "three"]);
    expect(await store.restore(gone?.trashed ?? "", gone?.at ?? 0)).toEqual({ id: "two", name: "Two" });
    expect(await ids()).toEqual(["one", "two", "three"]);
    expect(JSON.parse((await store.read("two")) ?? "")).toMatchObject({ items: [{ id: "n", text: "Keep me" }] });
    // Nothing outside the trash is ever brought in, and a file that is gone is no board.
    expect(await store.restore("../boards/one.json", 0)).toBeUndefined();
    expect(await store.restore(gone?.trashed ?? "", 0)).toBeUndefined();
    expect(await store.remove("nobody")).toBeUndefined();
  });

  it("moves a deleted board to the trash folder", async () => {
    await store.create("Gone");
    await store.remove("gone");
    expect(await store.list()).toEqual([]);
    expect(await readdir(path.join(dir, "matter", ".trash"))).toHaveLength(1);
  });

  it("keeps a picture once, however often it is added", async () => {
    const teal = Buffer.from("teal");
    expect(await store.saveAsset("My Photo.PNG", teal)).toBe("assets/my-photo.png");
    expect(await store.saveAsset("My Photo.PNG", teal)).toBe("assets/my-photo.png");
    expect(await store.saveAsset("My Photo.PNG", Buffer.from("other"))).toBe("assets/my-photo-2.png");
    expect(await readFile(store.assetFile("my-photo-2.png") ?? "", "utf8")).toBe("other");
    expect(await readdir(store.assetsDir)).toHaveLength(2);
  });

  it("gives a pasted picture a plain name", () => {
    expect(assetName("Screen Shot 2026-12-21 at 9.41.png")).toBe("screen-shot-2026-12-21-at-9-41.png");
    expect(assetName("???.weird")).toBe("image.png");
  });
});
