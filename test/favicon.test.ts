import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { faviconOf, namedIcons } from "../src/server/favicon.ts";
import { clear, project, tempFolder } from "./serving.ts";

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect width="16" height="16"/></svg>`;

describe("the icons a page names", () => {
  it("are the ones called icon, a picture that stays sharp first, and then the one for a phone", () => {
    const html = `<link rel="stylesheet" href="/site.css"><link rel="apple-touch-icon" href="/touch.png"><link rel="icon" href="/favicon.ico" sizes="any"><link href='/mark.svg?v=2' rel='shortcut icon'><link rel="mask-icon" href="/mask.svg">`;
    expect(namedIcons(html)).toEqual(["/mark.svg", "/favicon.ico", "/touch.png"]);
  });

  it("leave out one that is at another address", () => {
    expect(namedIcons(`<link rel="icon" href="https://example.com/a.png"><link rel="icon" href="//example.com/b.png"><link rel="icon" href="data:image/png;base64,AAAA"><link rel=icon href=own.png>`)).toEqual(["own.png"]);
  });
});

describe("the icon of a project", () => {
  let dir: string;
  beforeAll(async () => {
    dir = await tempFolder("favicon");
    await project(path.join(dir, "named"), { "index.html": `<link rel="icon" href="/mark.svg">`, "public/mark.svg": SVG, "public/favicon.ico": "ico" });
    await project(path.join(dir, "beside"), { "index.html": `<link rel="icon" href="art/mark.png">`, "art/mark.png": "png" });
    await project(path.join(dir, "usual"), { "public/favicon.ico": "ico", "package.json": "{}" });
    await project(path.join(dir, "none"), { "package.json": "{}", "public/favicon.txt": "words" });
    await project(path.join(dir, "outside"), { "index.html": `<link rel="icon" href="../named/public/mark.svg"><link rel="icon" href="/../../named/public/mark.svg">` });
    await project(path.join(dir, "gone"), { "index.html": `<link rel="icon" href="/missing.svg">`, "favicon.png": "png" });
  });
  afterAll(() => clear(dir));

  it("is the one its page names, from where its server would answer it", () => {
    expect(faviconOf(path.join(dir, "named"))).toMatchObject({ file: path.join(dir, "named", "public", "mark.svg"), type: "image/svg+xml" });
    expect(faviconOf(path.join(dir, "beside"))).toMatchObject({ file: path.join(dir, "beside", "art", "mark.png"), type: "image/png" });
  });

  it("is otherwise a file where one is usually kept", () => {
    expect(faviconOf(path.join(dir, "usual"))).toMatchObject({ file: path.join(dir, "usual", "public", "favicon.ico"), type: "image/x-icon" });
    // A page that names a file that is not there does not stop the look.
    expect(faviconOf(path.join(dir, "gone"))).toMatchObject({ file: path.join(dir, "gone", "favicon.png") });
  });

  it("is nothing for a project that has none, and never a file outside the project", () => {
    expect(faviconOf(path.join(dir, "none"))).toBeUndefined();
    expect(faviconOf(path.join(dir, "outside"))).toBeUndefined();
    expect(faviconOf("")).toBeUndefined();
  });

  it("has a tag that changes with the file", async () => {
    const before = faviconOf(path.join(dir, "usual"))?.tag;
    await project(path.join(dir, "usual"), { "public/favicon.ico": "another icon" });
    expect(faviconOf(path.join(dir, "usual"))?.tag).not.toBe(before);
  });
});
