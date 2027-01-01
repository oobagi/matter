/** What the server tests share: folders to serve, and requests as a browser would send them. */
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";

const REPO = path.dirname(import.meta.dirname);

/** A temporary folder by its real name, which is how the registry keeps it. */
export const tempFolder = async (name: string): Promise<string> => realpath(await mkdtemp(path.join(tmpdir(), `matter-${name}-`)));

export const clear = (folder: string): Promise<void> => rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });

/** Write a project's files, each by its path. With `packages`, it has those of this repository's installed. */
export async function project(root: string, files: Readonly<Record<string, string>>, packages: readonly string[] = []): Promise<void> {
  for (const [name, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, name)), { recursive: true });
    await writeFile(path.join(root, name), text);
  }
  for (const name of packages) {
    const link = path.join(root, "node_modules", name);
    await mkdir(path.dirname(link), { recursive: true });
    await symlink(await realpath(path.join(REPO, "node_modules", name)), link);
  }
}

export const board = (name: string): string => `${JSON.stringify({ version: 2, name, items: [] })}\n`;

export interface Answer {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

export interface Ask {
  method?: string;
  headers?: Record<string, string>;
  body?: string | Buffer;
}

export function ask(port: number, address: string, options: Ask = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const sent = http.request({ host: "127.0.0.1", port, path: address, method: options.method ?? "GET", headers: options.headers ?? {}, agent: false }, (response) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("end", () => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks).toString("utf8") }));
      response.on("error", reject);
    });
    sent.on("error", reject);
    sent.end(options.body);
  });
}

export interface Stream {
  headers: http.IncomingHttpHeaders;
  /** All that has come so far. */
  text(): string;
  /** Settled once what has come matches. */
  until(pattern: RegExp): Promise<string>;
  ended: Promise<void>;
  close(): void;
}

/** Open a stream of events and keep it open. */
export function stream(port: number, address: string): Promise<Stream> {
  return new Promise((resolve, reject) => {
    const sent = http.get({ host: "127.0.0.1", port, path: address, agent: false }, (response) => {
      let text = "";
      const looks = new Set<() => void>();
      response.on("data", (chunk: Buffer) => {
        text += chunk.toString("utf8");
        for (const look of looks) look();
      });
      response.on("error", () => {});
      resolve({
        headers: response.headers,
        text: () => text,
        until: (pattern) =>
          new Promise((found) => {
            const look = () => {
              if (!pattern.test(text)) return;
              looks.delete(look);
              found(text);
            };
            looks.add(look);
            look();
          }),
        ended: new Promise((done) => response.on("close", () => done())),
        close: () => sent.destroy(),
      });
    });
    sent.on("error", reject);
  });
}

const SOCKET = { Connection: "Upgrade", Upgrade: "websocket", "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==", "Sec-WebSocket-Version": "13" };

/** Ask for a socket as Vite's own client does. The answer is the status, and the first thing the server says over it. */
export function socket(port: number, address: string, protocol = "vite-ping"): Promise<{ status: number; first: string }> {
  return new Promise((resolve, reject) => {
    const sent = http.request({ host: "127.0.0.1", port, path: address, agent: false, headers: { ...SOCKET, "Sec-WebSocket-Protocol": protocol } }, (response) => {
      response.resume();
      resolve({ status: response.statusCode ?? 0, first: "" });
    });
    sent.on("upgrade", (response, opened, head) => {
      const done = (bytes: Buffer) => {
        opened.destroy();
        resolve({ status: response.statusCode ?? 0, first: bytes.toString("latin1") });
      };
      if (protocol === "vite-ping" || head.length > 0) done(head);
      else opened.once("data", done);
    });
    sent.on("error", reject);
    sent.end();
  });
}

/** Wait until something holds, looking often. */
export async function until(holds: () => boolean | Promise<boolean>, what: string, ms = 10_000): Promise<void> {
  for (const end = Date.now() + ms; !(await holds()); await new Promise((resolve) => setTimeout(resolve, 20))) {
    if (Date.now() > end) throw new Error(`Waited too long until ${what}.`);
  }
}
