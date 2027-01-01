import { writeFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startMatter, type Matter } from "../src/server/start.ts";
import { tidyBase, under, withoutBase } from "../src/shared/base.ts";
import { ask, board, clear, project, socket, stream, tempFolder } from "./serving.ts";

describe("a base", () => {
  it("has one slash before it and one after", () => {
    expect([undefined, "", "/", "shop", "/shop", "/shop/"].map(tidyBase)).toEqual(["/", "/", "/", "/shop/", "/shop/", "/shop/"]);
  });

  it("goes on an address and comes off it", () => {
    expect(under("/", "/src/a.ts?t=1")).toBe("/src/a.ts?t=1");
    expect(under("/shop/", "/src/a.ts?t=1")).toBe("/shop/src/a.ts?t=1");
    expect(withoutBase("/", "/src/a.ts")).toBe("/src/a.ts");
    expect(withoutBase("/shop/", "/shop/src/a.ts")).toBe("/src/a.ts");
    expect(withoutBase("/shop/", "/shop/")).toBe("/");
    expect(withoutBase("/shop/", "/shop")).toBeUndefined();
    expect(withoutBase("/shop/", "/shopping/a.ts")).toBeUndefined();
  });
});

const FILES = {
  "package.json": JSON.stringify({ name: "shop", type: "module" }),
  "vite.config.js": `import react from "@vitejs/plugin-react";\nexport default { plugins: [react()] };\n`,
  "matter.config.json": JSON.stringify({ components: "./src/components.jsx" }),
  "src/components.jsx": `import { Button } from "./Button.jsx";\nexport const button = { name: "Button", render: () => <Button /> };\n`,
  "src/Button.jsx": `export function Button() { return <button>One</button>; }\n`,
  "matter/boards/first.json": board("First"),
  "matter/assets/dot.png": "a picture",
  "dist/client/matter.js": "// Matter's own page",
  "dist/runtime.js": `import "react";\nexport const load = () => {};\nexport const fail = () => {};\n`,
};

describe.each(["/", "/shop/"])("a project served under %s", (base) => {
  let root: string;
  let matter: Matter;
  const get = (address: string) => ask(matter.port, under(base, address));

  beforeAll(async () => {
    root = await tempFolder("base");
    await project(root, FILES, ["react", "react-dom", "vite", "@vitejs/plugin-react"]);
    matter = await startMatter({ root, port: 0, base, distDir: path.join(root, "dist") });
  }, 30_000);
  afterAll(async () => {
    await matter.close();
    await clear(root);
  });

  it("says so in its link and in both its pages", async () => {
    expect(matter.url).toBe(`http://127.0.0.1:${matter.port}${base}`);
    const page = await get("/");
    expect(page.status).toBe(200);
    expect(page.body).toContain(`<meta name="matter-base" content="${base}" />`);
    expect(page.body).toContain(`src="${base}__matter/client/matter.js"`);
    expect(page.body).toContain(`href="${base}__matter/client/favicon.svg"`);
    expect(page.body).toContain(`src="${base}@vite/client"`);
    const screen = await get("/__matter/screen");
    expect(screen.body).toContain(`<meta name="matter-base" content="${base}" />`);
    expect(screen.body).toContain(`src="${base}@matter/entry.js"`);
  });

  it("answers for everything of Matter's own", async () => {
    expect((await get("/__matter/client/matter.js")).body).toBe("// Matter's own page");
    expect((await get("/__matter/assets/dot.png")).body).toBe("a picture");
    expect(JSON.parse((await get("/__matter/api/info")).body)).toMatchObject({ project: "shop", components: true, dir: "matter/boards" });
    expect(JSON.parse((await get("/__matter/api/boards")).body)).toEqual([{ id: "first", name: "First" }]);
    const events = await stream(matter.port, under(base, "/__matter/api/events"));
    expect(await events.until(/connected/)).toBe(": connected\n\n");
    events.close();
  });

  it("serves the modules that load the components, each naming the next where it is", async () => {
    const entry = await get("/@matter/entry.js");
    expect(entry.status).toBe(200);
    expect(entry.body).toContain(`"${base}@matter/runtime.js"`);
    expect(entry.body).toContain(`"${base}src/components.jsx"`);
    const runtime = await get("/@matter/runtime.js");
    expect(runtime.body).toContain(`"${base}node_modules/.matter/${base === "/" ? "vite" : "hub"}/deps/react.js`);
  });

  it("has the socket that updates the page", async () => {
    expect((await socket(matter.port, base)).status).toBe(101);
    const token = /const wsToken = "([^"]+)"/.exec((await get("/@vite/client")).body)?.[1] ?? "";
    expect((await socket(matter.port, `${base}?token=${token}`, "vite-hmr")).first).toContain(`"connected"`);
  });

  it("says where the page has each module, and a changed one imports the copy that was asked for", async () => {
    const button = async () => {
      const { modules } = JSON.parse((await get("/__matter/api/sources")).body) as { modules: { url: string; from: string }[] };
      return modules.find((module) => module.from.endsWith("/Button"))?.url ?? "";
    };
    await get("/src/components.jsx");
    await get("/src/Button.jsx");
    expect(await button()).toBe(`${base}src/Button.jsx`);
    await writeFile(path.join(root, "src/Button.jsx"), `export function Button() { return <button>Two</button>; }\n`);
    await expect.poll(button, { timeout: 5_000 }).toMatch(new RegExp(`^${base}src/Button\\.jsx\\?t=\\d+$`));
    const old = await get("/src/Button.jsx?t=5");
    expect(old.body).toContain("Two");
    expect(old.body).toContain(`"${base}src/Button.jsx?t=5"`);
    expect(old.body).not.toMatch(/Button\.jsx\?t=\d{6,}/);
  });

  it("writes nothing of where it is served into a board", async () => {
    const made = await ask(matter.port, under(base, "/__matter/api/boards"), { method: "POST", body: `{"name":"Second"}` });
    expect(JSON.parse(made.body)).toEqual({ id: "second", name: "Second" });
    const saved = await ask(matter.port, under(base, "/__matter/api/assets?name=a.png"), { method: "POST", body: "another" });
    expect(JSON.parse(saved.body)).toEqual({ src: "assets/a.png" });
    expect((await get("/__matter/api/boards/second")).body).not.toContain("shop");
  });
});

describe("a project served under a path", () => {
  it("sends its bare name on to it, and answers for nothing outside it", async () => {
    const root = await tempFolder("under");
    const matter = await startMatter({ root, port: 0, base: "shop" });
    try {
      expect(await ask(matter.port, "/shop?board=first")).toMatchObject({ status: 302, headers: { location: "/shop/?board=first" } });
      expect((await ask(matter.port, "/__matter/api/info")).status).toBe(404);
      expect((await ask(matter.port, "/shopping/")).status).toBe(404);
    } finally {
      await matter.close();
      await clear(root);
    }
  });
});
