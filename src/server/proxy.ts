/** Handing a request on to a project's own server, and its answer back, piece by piece as it comes. */
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import net from "node:net";
import type { Duplex } from "node:stream";
import { send } from "./http.ts";

const LOOPBACK = "127.0.0.1";
/** What is between one pair of ends and is not handed on. Node says these anew on each side. */
const OWN_TO_ONE_SIDE = new Set(["connection", "keep-alive", "proxy-connection", "expect", "upgrade"]);

/** The headers as they came, in their order and their own letters, without the ones in `left`. */
function headersWithout(raw: readonly string[], left: ReadonlySet<string>): string[] {
  const kept: string[] = [];
  for (let at = 0; at + 1 < raw.length; at += 2) if (!left.has((raw[at] as string).toLowerCase())) kept.push(raw[at] as string, raw[at + 1] as string);
  return kept;
}

const ANSWER_LEFT = new Set([...OWN_TO_ONE_SIDE, "transfer-encoding"]);

export interface PassOptions {
  port: number;
  agent: http.Agent;
  /** Told when the answer begins. */
  onAnswer?: (answer: IncomingMessage) => void;
}

/**
 * Hand a request on. `Host` goes as the browser sent it, so the project's server can still tell its own page from
 * another site's. Nothing is gathered up on the way, in either direction.
 */
export function passRequest(request: IncomingMessage, response: ServerResponse, options: PassOptions): void {
  const bodiless = request.headers["content-length"] === undefined && request.headers["transfer-encoding"] === undefined;
  const upstream = http.request({ host: LOOPBACK, port: options.port, agent: options.agent, method: request.method ?? "GET", path: request.url ?? "/", headers: headersWithout(request.rawHeaders, OWN_TO_ONE_SIDE) });
  // The browser went away, so nobody waits for the rest.
  const gone = () => upstream.destroy();
  response.once("close", gone);
  response.on("error", gone);

  upstream.on("response", (answer) => {
    response.writeHead(answer.statusCode ?? 502, answer.statusMessage, headersWithout(answer.rawHeaders, ANSWER_LEFT));
    // What has no length comes over time, and the page hears that it has begun before the first piece.
    if (answer.headers["content-length"] === undefined) response.flushHeaders();
    options.onAnswer?.(answer);
    // Cut off partway, the browser is told so too, and does not take half an answer for a whole one.
    answer.on("error", () => {
      if (!response.writableEnded) response.destroy();
    });
    answer.pipe(response);
  });
  upstream.on("error", (error: NodeJS.ErrnoException) => {
    response.off("close", gone);
    if (response.destroyed) return;
    if (response.headersSent) response.destroy();
    // A connection kept from an earlier request can be closed just as it is used again. Nothing was done with this one yet.
    else if (upstream.reusedSocket && error.code === "ECONNRESET" && bodiless && (request.method === "GET" || request.method === "HEAD")) passRequest(request, response, options);
    else send(response, 502, `The project's server did not answer: ${error.message}`);
  });
  if (bodiless) upstream.end();
  else request.pipe(upstream);
}

/** Hand on a socket a page asks for, such as the one Vite sends its updates over. After the first words it is two pipes. */
export function passUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer, port: number): void {
  const upstream = net.connect(port, LOOPBACK, () => {
    const lines = [`${request.method ?? "GET"} ${request.url ?? "/"} HTTP/1.1`];
    for (let at = 0; at + 1 < request.rawHeaders.length; at += 2) lines.push(`${request.rawHeaders[at]}: ${request.rawHeaders[at + 1]}`);
    upstream.write(`${lines.join("\r\n")}\r\n\r\n`, "latin1");
    if (head.length > 0) upstream.write(head);
    upstream.pipe(socket);
    socket.pipe(upstream);
  });
  upstream.setNoDelay(true);
  const drop = () => {
    upstream.destroy();
    socket.destroy();
  };
  for (const end of [upstream, socket]) end.on("error", drop).on("close", drop);
}

/** Say no to a socket. */
export function refuseUpgrade(socket: Duplex, status: number, reason: string): void {
  socket.on("error", () => {});
  socket.end(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
}
