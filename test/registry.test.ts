import { mkdir, readdir, readFile, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Registry } from "../src/server/registry.ts";
import { clear, tempFolder } from "./serving.ts";

describe("the projects a hub knows", () => {
  let dir: string;
  let home: string;
  let registry: Registry;
  const folder = async (name: string, packageName?: string) => {
    const root = path.join(dir, name);
    await mkdir(root, { recursive: true });
    if (packageName !== undefined) await writeFile(path.join(root, "package.json"), JSON.stringify({ name: packageName }));
    return root;
  };
  beforeEach(async () => {
    dir = await tempFolder("registry");
    home = path.join(dir, "home");
    registry = new Registry((id) => id === "assets", home);
  });
  afterEach(() => clear(dir));

  it("starts with none, and writes nothing until there is one", async () => {
    expect(registry.list()).toEqual([]);
    expect(await readdir(dir)).toEqual([]);
  });

  it("names a project by its package without the scope, or by its folder", async () => {
    expect(registry.add(await folder("a", "@shop/web"))).toMatchObject({ id: "web", name: "web", lastOpenedAt: "" });
    expect(registry.add(await folder("My Shop"))).toMatchObject({ id: "my-shop", name: "My Shop" });
  });

  it("gives each an id of its own, and never one that is spoken for", async () => {
    expect(registry.add(await folder("a", "web")).id).toBe("web");
    expect(registry.add(await folder("b", "web")).id).toBe("web-2");
    expect(registry.add(await folder("c", "@other/web")).id).toBe("web-3");
    expect(registry.add(await folder("d", "assets")).id).toBe("assets-2");
    expect(registry.add(await folder("__hub")).id).toBe("hub");
  });

  it("knows a folder it has already, by whatever path", async () => {
    const root = await folder("a", "web");
    const first = registry.add(root);
    await symlink(root, path.join(dir, "link"));
    expect(registry.add(path.join(dir, "link"))).toEqual(first);
    expect(registry.add(`${root}/`)).toEqual(first);
    expect(registry.list()).toHaveLength(1);
  });

  it("refuses a folder that is not there, and a file", async () => {
    await writeFile(path.join(dir, "file"), "");
    expect(() => registry.add(path.join(dir, "nowhere"))).toThrow("There is no folder");
    expect(() => registry.add(path.join(dir, "file"))).toThrow("There is no folder");
  });

  it("keeps the list in a file, and hears of changes made to it elsewhere", async () => {
    const { id } = registry.add(await folder("a", "web"));
    registry.update(id, { dir: "/somewhere/boards" });
    const other = new Registry(() => false, home);
    expect(other.find("web")?.dir).toBe("/somewhere/boards");
    other.remove("web");
    expect(registry.list()).toEqual([]);
    expect(await readdir(path.join(dir, "a"))).toEqual(["package.json"]);
  });

  it("forgets a project whose folder is gone, and gives its id to the next", async () => {
    const root = await folder("a", "web");
    registry.add(root);
    registry.add(await folder("b", "notes"));
    await clear(root);
    registry.prune();
    expect(registry.list().map((project) => project.id)).toEqual(["notes"]);
    await clear(path.join(dir, "b"));
    expect(registry.add(await folder("c", "web")).id).toBe("web");
    expect(registry.list().map((project) => project.id)).toEqual(["web"]);
  });

  it("passes over an entry it cannot use, and sets a broken file aside", async () => {
    await mkdir(home);
    await writeFile(registry.file, JSON.stringify([{ id: "__hub", root: "/x" }, { id: "ok", root: "/x" }, { id: "ok", root: "/y" }, { id: "no-root" }, null]));
    expect(registry.list()).toMatchObject([{ id: "ok", name: "ok", root: "/x" }]);
    await writeFile(registry.file, "[ nope");
    expect(registry.list()).toEqual([]);
    expect(await readFile(`${registry.file}.broken`, "utf8")).toBe("[ nope");
  });
});
