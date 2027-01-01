/** What Matter's servers answer with: words, JSON and files. The plugin and the hub both use it. */
import { createReadStream, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";

export const STATIC_TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".json": "application/json",
  ".map": "application/json",
};

export function send(response: ServerResponse, status: number, body: unknown): void {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  response.statusCode = status;
  response.setHeader("Content-Type", typeof body === "string" ? "text/plain; charset=utf-8" : "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.end(text);
}

/**
 * Send a file, or only say that the browser's copy is still right. The browser asks every time, so a file that
 * changed is never shown old. When a file was last written goes by `ctime`: a package manager may give every file
 * in a package the same `mtime`, and two builds can be the same size.
 */
export function sendFile(request: IncomingMessage, response: ServerResponse, file: string, type: string): void {
  const { size, ctimeMs } = statSync(file);
  const tag = `W/"${size.toString(36)}-${ctimeMs.toString(36)}"`;
  response.setHeader("Cache-Control", "no-cache");
  response.setHeader("ETag", tag);
  const known = (request.headers["if-none-match"] ?? "").split(",").map((other) => other.trim());
  if (known.includes(tag)) {
    response.statusCode = 304;
    response.end();
    return;
  }
  response.statusCode = 200;
  response.setHeader("Content-Type", type);
  response.setHeader("Content-Length", size);
  createReadStream(file).pipe(response);
}

export async function readBody(request: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const piece = chunk as Buffer;
    size += piece.length;
    if (size > limit) throw new Error("That file is too large.");
    chunks.push(piece);
  }
  return Buffer.concat(chunks);
}

/** A write must come from Matter's own page, never from another site open in the same browser. */
export function isSameOrigin(request: IncomingMessage): boolean {
  const origin = request.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.host;
  } catch {
    return false;
  }
}
