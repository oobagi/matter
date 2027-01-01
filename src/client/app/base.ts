/** What this page is served under, which the page itself says. Read once: it never changes while the page is open. */
import { BASE_META, tidyBase, under } from "../../shared/base.ts";

const BASE = tidyBase(typeof document === "undefined" ? "/" : document.querySelector<HTMLMetaElement>(`meta[name="${BASE_META}"]`)?.content);

/** The hub's home page, where every project is. A page that is not under a hub has none. */
export const HOME: string | undefined = BASE === "/" ? undefined : "/";

/** Where one of the server's `PATHS`, or any address that starts with a slash, is for this page. */
export const here = (path: string): string => under(BASE, path);

/**
 * What the browser keeps something of this project under. Projects under a hub share one address, and two of them
 * can have the same name, as two checkouts of one project do, so there the base tells them apart.
 */
export const keptAs = (project: string | undefined, what: string): string => `matter:${project ?? ""}${BASE === "/" ? "" : `@${BASE.slice(1, -1)}`}:${what}`;
