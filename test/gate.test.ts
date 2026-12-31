import { mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cookieName, judge, KEY_PARAM, networkAddresses, newSecret } from "../src/server/gate.ts";
import { startMatter, type Matter } from "../src/server/start.ts";

const PORT = 5300;
const HOSTS = new Set([`127.0.0.1:${PORT}`, `192.168.1.20:${PORT}`]);
const SECRET = "the-right-key";
const ask = (headers: Record<string, string>, url = "/", method = "GET") => judge({ method, url, headers: { host: `192.168.1.20:${PORT}`, ...headers } }, SECRET, PORT, HOSTS);

describe("the key", () => {
  it("is new each time, and long", () => {
    expect(newSecret()).not.toBe(newSecret());
    expect(newSecret().length).toBeGreaterThanOrEqual(32);
  });

  it("refuses a request with no key, and one with the wrong key", () => {
    expect(ask({})).toMatchObject({ pass: false, status: 401 });
    expect(ask({ cookie: `${cookieName(PORT)}=wrong` })).toMatchObject({ pass: false, status: 401 });
    expect(ask({}, `/?${KEY_PARAM}=wrong`)).toMatchObject({ pass: false, status: 401 });
    // The key of a Matter on another port is not this one's.
    expect(ask({ cookie: `${cookieName(PORT + 1)}=${SECRET}` })).toMatchObject({ pass: false, status: 401 });
  });

  it("lets a request through with the key in its cookie", () => {
    expect(ask({ cookie: `other=1; ${cookieName(PORT)}=${SECRET}` })).toEqual({ pass: true });
    expect(ask({ cookie: `${cookieName(PORT)}=${SECRET}`, origin: `http://192.168.1.20:${PORT}` }, "/__matter/api/boards/a", "PUT")).toEqual({ pass: true });
  });

  it("sends a link with the key on to the same address without it, with the cookie", () => {
    const verdict = ask({}, `/?${KEY_PARAM}=${SECRET}&board=inbox`);
    expect(verdict).toMatchObject({ pass: false, status: 302, location: "/?board=inbox" });
    expect(verdict.pass === false && verdict.cookie).toBe(`${cookieName(PORT)}=${SECRET}; Path=/; HttpOnly; SameSite=Lax`);
    // Only a page that is asked for: a save never carries the key in its address.
    expect(ask({}, `/__matter/api/boards/a?${KEY_PARAM}=${SECRET}`, "PUT")).toMatchObject({ pass: false, status: 401 });
  });

  it("refuses a request sent to another name, or from another site's page, even with the key", () => {
    const cookie = `${cookieName(PORT)}=${SECRET}`;
    expect(judge({ method: "GET", url: "/", headers: { host: `evil.example:${PORT}`, cookie } }, SECRET, PORT, HOSTS)).toMatchObject({ pass: false, status: 403 });
    expect(judge({ method: "GET", url: "/", headers: { cookie } }, SECRET, PORT, HOSTS)).toMatchObject({ pass: false, status: 403 });
    expect(ask({ cookie, origin: "http://evil.example" }, "/__matter/api/boards/a", "PUT")).toMatchObject({ pass: false, status: 403 });
    expect(ask({ cookie, origin: "null" }, "/__matter/api/boards/a", "PUT")).toMatchObject({ pass: false, status: 403 });
  });
});

interface Answer {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

/** One request to a server on this machine. A stream that stays open is read until its first piece. */
function request(port: number, pathname: string, options: { method?: string; headers?: Record<string, string>; body?: string | Buffer } = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const sent = http.request({ host: "127.0.0.1", port, path: pathname, method: options.method ?? "GET", headers: options.headers ?? {} }, (response) => {
      const chunks: Buffer[] = [];
      const done = () => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks).toString("utf8") });
      response.on("data", (chunk: Buffer) => {
        chunks.push(chunk);
        if (String(response.headers["content-type"]).startsWith("text/event-stream")) {
          done();
          sent.destroy();
        }
      });
      response.on("end", done);
    });
    sent.on("upgrade", (response, socket) => {
      socket.destroy();
      resolve({ status: response.statusCode ?? 0, headers: response.headers, body: "" });
    });
    sent.on("error", reject);
    sent.end(options.body);
  });
}

describe("Matter opened to the network", () => {
  let root: string;
  let matter: Matter;
  let port: number;
  let key: string;
  let cookie: string;
  const SOCKET = { Connection: "Upgrade", Upgrade: "websocket", "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==", "Sec-WebSocket-Version": "13", "Sec-WebSocket-Protocol": "vite-hmr" };
  /** Each kind of thing Matter answers: the page, a source file of the project, a read, a save, an upload, the stream of changes, and the socket that reloads the page. */
  const KINDS: readonly { name: string; path: string; method?: string; headers?: Record<string, string>; body?: string }[] = [
    { name: "the page", path: "/" },
    { name: "a source file", path: "/src/secret.ts" },
    { name: "a read", path: "/__matter/api/boards/first" },
    { name: "a save", path: "/__matter/api/boards/first", method: "PUT", body: `{"version":1,"name":"Changed","items":[]}` },
    { name: "an upload", path: "/__matter/api/assets?name=a.png", method: "POST", headers: { "Content-Type": "image/png" }, body: "not a picture" },
    { name: "the stream of changes", path: "/__matter/api/events" },
    { name: "the socket that reloads the page", path: "/", headers: SOCKET },
  ];
  const board = () => readFile(path.join(root, "matter", "boards", "first.json"), "utf8");

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), "matter-gate-"));
    await mkdir(path.join(root, "src"), { recursive: true });
    await mkdir(path.join(root, "matter", "boards"), { recursive: true });
    await writeFile(path.join(root, "src", "secret.ts"), `export const secret = "from the project";\n`);
    await writeFile(path.join(root, "matter", "boards", "first.json"), `{"version":1,"name":"First","items":[]}\n`);
    // On this machine only: the key is tried without anything being opened to a network.
    matter = await startMatter({ root, port: 0, host: "127.0.0.1" });
    const url = new URL(matter.url);
    port = Number(url.port);
    key = url.searchParams.get(KEY_PARAM) ?? "";
    cookie = `${cookieName(port)}=${key}`;
  });
  afterAll(async () => {
    await matter.close();
    await rm(root, { recursive: true, force: true });
  });

  it("has the key in its link", () => {
    expect(key.length).toBeGreaterThanOrEqual(32);
  });

  for (const kind of KINDS) {
    it(`refuses ${kind.name} with no key`, async () => {
      const before = await board();
      const answer = await request(port, kind.path, { ...(kind.method ? { method: kind.method } : {}), headers: { ...kind.headers }, ...(kind.body ? { body: kind.body } : {}) });
      expect(answer.status).toBe(401);
      expect(answer.body).not.toContain("from the project");
      expect(answer.body).not.toContain("First");
      expect(await board()).toBe(before);
    });

    it(`refuses ${kind.name} with the wrong key`, async () => {
      const before = await board();
      const wrong = { Cookie: `${cookieName(port)}=${"x".repeat(key.length)}` };
      const inCookie = await request(port, kind.path, { ...(kind.method ? { method: kind.method } : {}), headers: { ...kind.headers, ...wrong }, ...(kind.body ? { body: kind.body } : {}) });
      expect(inCookie.status).toBe(401);
      const join = kind.path.includes("?") ? "&" : "?";
      const inLink = await request(port, `${kind.path}${join}${KEY_PARAM}=${"x".repeat(key.length)}`, { ...(kind.method ? { method: kind.method } : {}), headers: { ...kind.headers }, ...(kind.body ? { body: kind.body } : {}) });
      expect(inLink.status).toBe(401);
      expect(await board()).toBe(before);
    });

    it(`answers ${kind.name} with the key`, async () => {
      const answer = await request(port, kind.path, { ...(kind.method ? { method: kind.method } : {}), headers: { ...kind.headers, Cookie: cookie }, ...(kind.body ? { body: kind.body } : {}) });
      expect([401, 403]).not.toContain(answer.status);
    });
  }

  it("sends the link on without the key, and the cookie it leaves opens the page", async () => {
    const first = await request(port, `/?${KEY_PARAM}=${key}&board=first`);
    expect(first.status).toBe(302);
    expect(first.headers.location).toBe("/?board=first");
    const left = String(first.headers["set-cookie"]?.[0]);
    expect(left).toContain("HttpOnly");
    const page = await request(port, "/?board=first", { headers: { Cookie: left.split(";")[0] as string } });
    expect(page.status).toBe(200);
    expect(page.body).toContain("Matter");
    expect(page.body).not.toContain(key);
  });

  it("reads and saves with the key", async () => {
    const read = await request(port, "/__matter/api/boards/first", { headers: { Cookie: cookie } });
    expect(read.status).toBe(200);
    expect(read.body).toContain(`"version":1`);
    const source = await request(port, "/src/secret.ts", { headers: { Cookie: cookie } });
    expect(source.body).toContain("from the project");
    const saved = await request(port, "/__matter/api/boards/first", { method: "PUT", headers: { Cookie: cookie, Origin: `http://127.0.0.1:${port}` }, body: `{"version":1,"name":"Saved","items":[]}` });
    expect(saved.status).toBe(200);
    expect(await board()).toContain("Saved");
  });

  it("sends a picture once, and again only when it has changed", async () => {
    const file = path.join(root, "matter", "assets", "dot.png");
    const address = "/__matter/assets/dot.png";
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, "one");
    const first = await request(port, address, { headers: { Cookie: cookie } });
    expect(first).toMatchObject({ status: 200, body: "one" });
    const tag = String(first.headers.etag);
    const again = await request(port, address, { headers: { Cookie: cookie, "If-None-Match": `"other", ${tag}` } });
    expect(again).toMatchObject({ status: 304, body: "" });
    expect(again.headers.etag).toBe(tag);
    // A copy the browser has is no way past the key.
    expect((await request(port, address, { headers: { "If-None-Match": tag } })).status).toBe(401);
    // As long as before, and written over in place.
    await new Promise((resolve) => setTimeout(resolve, 20));
    await writeFile(file, "two");
    expect(await request(port, address, { headers: { Cookie: cookie, "If-None-Match": tag } })).toMatchObject({ status: 200, body: "two" });
  });

  it("tells every window which one saved a board", async () => {
    const heard = new Promise<string>((resolve, reject) => {
      const stream = http.get({ host: "127.0.0.1", port, path: "/__matter/api/events", headers: { Cookie: cookie } }, (response) => {
        let text = "";
        response.on("data", (chunk: Buffer) => {
          text += chunk.toString("utf8");
          const found = /^data: (.*"by":"window-a".*)$/m.exec(text)?.[1];
          if (found === undefined) return;
          resolve(found);
          stream.destroy();
        });
      });
      stream.on("error", reject);
    });
    await new Promise((resolve) => setTimeout(resolve, 100));
    const saved = await request(port, "/__matter/api/boards/first?by=window-a", { method: "PUT", headers: { Cookie: cookie }, body: `{"version":1,"name":"From A","items":[]}` });
    expect(saved.status).toBe(200);
    expect(JSON.parse(await heard)).toEqual({ type: "saved", id: "first", by: "window-a" });
  });

  it("refuses another site's page, and another name for this server, even with the key", async () => {
    const before = await board();
    const other = await request(port, "/__matter/api/boards/first", { method: "PUT", headers: { Cookie: cookie, Origin: "http://evil.example" }, body: `{"version":1,"name":"Theirs","items":[]}` });
    expect(other.status).toBe(403);
    const renamed = await request(port, "/__matter/api/boards/first", { headers: { Cookie: cookie, Host: `evil.example:${port}` } });
    expect(renamed.status).toBe(403);
    const socket = await request(port, "/", { headers: { ...SOCKET, Cookie: cookie, Origin: "http://evil.example" } });
    expect(socket.status).toBe(403);
    expect(await board()).toBe(before);
  });
});

describe("Matter as it starts", () => {
  it("has no key, and cannot be reached by this machine's address on the network", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "matter-plain-"));
    const matter = await startMatter({ root, port: 0 });
    try {
      const url = new URL(matter.url);
      expect(url.search).toBe("");
      expect(matter.network).toEqual([]);
      expect((await request(Number(url.port), "/")).status).toBe(200);
      // With no network there is no such address to try.
      for (const address of networkAddresses()) {
        const reached = await new Promise<boolean>((resolve) => {
          const socket = net.connect({ host: address, port: Number(url.port) });
          socket.setTimeout(1500, () => {
            socket.destroy();
            resolve(false);
          });
          socket.on("connect", () => {
            socket.destroy();
            resolve(true);
          });
          socket.on("error", () => resolve(false));
        });
        expect(reached).toBe(false);
      }
    } finally {
      await matter.close();
      await rm(root, { recursive: true, force: true });
    }
  });
});
