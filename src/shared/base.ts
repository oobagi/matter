/**
 * The path a project is served under. Alone on a port it is `/`. Under a hub it is `/<id>/`, and everything
 * the page asks for has that in front. Only addresses ever have it: a board file never does, so a board
 * opens the same either way.
 */

/** The name of the page's `<meta>` that says what it is served under. */
export const BASE_META = "matter-base";

/** A base as it is used everywhere: one slash before it and one after. */
export function tidyBase(base: string | undefined): string {
  const inner = (base ?? "").replace(/^\/+|\/+$/g, "");
  return inner === "" ? "/" : `/${inner}/`;
}

/** The address of `path`, which starts with a slash, under a base. */
export function under(base: string, path: string): string {
  return base + path.slice(1);
}

/** What is left of an address once the base is off it, or nothing when it is not under the base. */
export function withoutBase(base: string, address: string): string | undefined {
  return address.startsWith(base) ? `/${address.slice(base.length)}` : undefined;
}
