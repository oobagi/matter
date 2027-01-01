import type { ServerResponse } from "node:http";

/** A module's own address with nothing after it, or with only the time of a hot update. */
const PINNABLE = /^\/[^?#]*\.[cm]?[jt]sx?(?:\?t=\d+)?$/;

/** Whether a request is for a module of the project's own. `url` is without the base the project is served under. */
export function isPinnable(url: string): boolean {
  return PINNABLE.test(url) && !url.startsWith("/@") && !url.startsWith("/__matter/") && !url.includes("/node_modules/");
}

/**
 * Make a module that imports itself import the very copy that was asked for.
 *
 * The React plugin ends each component file with an import of the file itself,
 * to compare its exports from one version to the next. Vite then adds the time
 * of the file's newest hot update to that import. When edits land faster than
 * the page fetches them, as an agent's often do, the copy asked for is older
 * than the newest, so it imports a newer copy of itself, which may import a
 * newer one still. A chain like that runs newest first and oldest last, the
 * oldest wins, and the page never runs the newer copies again because it
 * already has them. The canvas would then show an old version for good.
 *
 * `url` is the request as the page sent it, with the base the project is served under, which Vite writes into imports too. Only a whole import statement of
 * the same path is changed, with or without a time on it. `import.meta` is
 * not one: Vite's own first line, `import.meta.hot = createHotContext("/the/file")`,
 * names the file a hot update is sent to, and must stay as it is. With the
 * time put on it, a page loaded after a file's first hot update would never
 * be sent another for it.
 */
export function pinSelfImports(code: string, url: string): string {
  const file = url.split("?")[0] ?? "";
  if (file === "" || !code.includes(file)) return code;
  const escaped = file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const own = new RegExp(`(^|[;\\n])(\\s*import\\b(?!\\s*\\.)[^\\n;"']*?)(["'])${escaped}(?:\\?t=\\d+)?\\3`, "g");
  return code.replace(own, (_whole, before: string, statement: string) => `${before}${statement}${JSON.stringify(url)}`);
}

/** Pin a module's imports of itself as the response is sent. Vite sends a module in one piece. */
export function pinOnEnd(response: ServerResponse, url: string): void {
  const end = response.end.bind(response) as (...parts: unknown[]) => ServerResponse;
  response.end = ((chunk?: unknown, ...rest: unknown[]) => {
    const isText = typeof chunk === "string" || Buffer.isBuffer(chunk);
    if (!isText || response.headersSent || !String(response.getHeader("Content-Type") ?? "").includes("javascript")) return end(chunk, ...rest);
    return end(pinSelfImports(chunk.toString(), url), ...rest);
  }) as ServerResponse["end"];
}
