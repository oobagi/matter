/**
 * The key Matter asks for once it is open to the network. Left as it starts,
 * Matter listens only to this machine and none of this is used. Opened with
 * `--host`, it hands out the project's source and writes its files to
 * whoever can reach it, so everything it serves is behind a secret that is
 * made fresh at each start and printed, in the link, once.
 *
 * The link carries the key the first time. The answer to it is a cookie the
 * page cannot read and the same address without the key, so the key is not
 * left in the address bar. After that the cookie is what is checked, here,
 * on every request and on the socket that reloads the page.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingHttpHeaders, IncomingMessage, Server, ServerResponse } from "node:http";
import { hostname, networkInterfaces } from "node:os";
import type { Duplex } from "node:stream";

/** What the key is called in the link. */
export const KEY_PARAM = "key";

export function newSecret(): string {
  return randomBytes(24).toString("base64url");
}

/** The cookie is named for the port: a browser sends a cookie to every port of a machine, and each Matter has a key of its own. */
export function cookieName(port: number): string {
  return `matter_key_${port}`;
}

/** This machine's addresses on the networks it is on. */
export function networkAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flatMap((addresses) => addresses ?? [])
    .filter((address) => address.family === "IPv4" && !address.internal)
    .map((address) => address.address);
}

/** The names a browser may reach this server by: this machine itself, its addresses on the network, and its own name. */
export function ownHosts(port: number): Set<string> {
  return new Set(["127.0.0.1", "localhost", "[::1]", ...networkAddresses(), hostname()].map((name) => `${name.toLowerCase()}:${port}`));
}

export type Verdict =
  | { pass: true }
  /** `location` is where to go instead, and `cookie` what to keep, for a link that came with the right key. */
  | { pass: false; status: number; text: string; location?: string; cookie?: string };

function matches(given: string | undefined, secret: string): boolean {
  if (given === undefined) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

function cookieOf(headers: IncomingHttpHeaders, name: string): string | undefined {
  for (const part of (headers.cookie ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at !== -1 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return undefined;
}

/**
 * Whether a request is let through. It is refused when it was not sent to this server by one of its own
 * names, or comes from a page of another site, so a site open in the same browser cannot reach in. It is
 * refused without the key. A page asked for with the key in its address is sent on to the same address
 * without it, with the cookie that holds it from then on.
 */
export function judge(request: { method?: string | undefined; url?: string | undefined; headers: IncomingHttpHeaders }, secret: string, port: number, hosts: ReadonlySet<string> = ownHosts(port)): Verdict {
  const host = (request.headers.host ?? "").toLowerCase();
  if (!hosts.has(host)) return { pass: false, status: 403, text: "This is not an address Matter answers to." };
  const origin = request.headers.origin;
  if (origin !== undefined) {
    let from = "";
    try {
      from = new URL(origin).host.toLowerCase();
    } catch {
      // Not an address at all, such as the "null" a page with no address of its own sends.
    }
    if (!hosts.has(from)) return { pass: false, status: 403, text: "Matter only answers its own page." };
  }
  if (matches(cookieOf(request.headers, cookieName(port)), secret)) return { pass: true };
  const method = request.method ?? "GET";
  const url = new URL(request.url ?? "/", `http://${host}`);
  if ((method === "GET" || method === "HEAD") && matches(url.searchParams.get(KEY_PARAM) ?? undefined, secret)) {
    url.searchParams.delete(KEY_PARAM);
    return { pass: false, status: 302, text: "", location: `${url.pathname}${url.search}`, cookie: `${cookieName(port)}=${secret}; Path=/; HttpOnly; SameSite=Lax` };
  }
  return { pass: false, status: 401, text: "This link needs its key. Open the link Matter printed when it started." };
}

/** What a server hears when it is asked for something: these come with a response to answer on, */
const ANSWERED = new Set<string | symbol>(["request", "checkContinue", "checkExpectation"]);
/** and these with the bare socket. */
const SOCKETED = new Set<string | symbol>(["upgrade", "connect"]);

/**
 * Put the key in front of everything a server answers: every request, and every socket it is asked to open.
 * The check sits where the server announces them, ahead of whatever listens, so it holds for what starts
 * listening later as well. `port` is asked for at each request, since the server may not have one yet.
 */
export function guard(server: Server, secret: string, port: () => number): void {
  const announce = server.emit.bind(server) as (event: string | symbol, ...args: unknown[]) => boolean;
  server.emit = ((event: string | symbol, ...args: unknown[]): boolean => {
    const answered = ANSWERED.has(event);
    if (!answered && !SOCKETED.has(event)) return announce(event, ...args);
    const verdict = judge(args[0] as IncomingMessage, secret, port());
    if (verdict.pass) return announce(event, ...args);
    if (answered) {
      const response = args[1] as ServerResponse;
      response.writeHead(verdict.status, {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        ...(verdict.location !== undefined ? { Location: verdict.location } : {}),
        ...(verdict.cookie !== undefined ? { "Set-Cookie": verdict.cookie } : {}),
      });
      response.end(verdict.text);
    } else {
      // A socket is never sent on with a cookie: the page that opens one already has it.
      const status = verdict.status === 302 ? 401 : verdict.status;
      (args[1] as Duplex).end(`HTTP/1.1 ${status} ${status === 403 ? "Forbidden" : "Unauthorized"}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    }
    return true;
  }) as Server["emit"];
}
