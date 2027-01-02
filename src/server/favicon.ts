/**
 * The picture a project has for itself, which the hub's home page shows beside its name. It is the icon the
 * project's own page names, or else a file where one is usually kept. Nothing is started to find it.
 */
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { STATIC_TYPES } from "./http.ts";

/** The kinds of picture that are shown. */
const KINDS: ReadonlySet<string> = new Set([".svg", ".png", ".ico"]);
/** A picture larger than this is not an icon. */
const MAX_BYTES = 1_000_000;
/** A page that names an icon is not longer than this where it names it. */
const MAX_PAGE = 200_000;
/** The pages a project may name its icon in. */
const PAGES = ["index.html", "public/index.html", "src/index.html"];
/** Where an icon is usually kept when no page names one, the ones that stay sharp first. */
const PLACES = ["favicon", "public/favicon", "public/icon", "public/logo", "static/favicon", "app/icon", "app/favicon", "src/app/icon", "src/app/favicon", "src/favicon", "assets/icon", "assets/favicon"].flatMap((place) => [".svg", ".png", ".ico"].map((kind) => place + kind));

export interface Favicon {
  file: string;
  /** What it is sent as. */
  type: string;
  /** Changes when the file does, so a page that has the old one asks again. */
  tag: string;
}

/** What a tag of a page says for one of its attributes. */
function said(tag: string, name: string): string | undefined {
  const found = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i").exec(tag);
  return found?.[1] ?? found?.[2] ?? found?.[3];
}

/**
 * The icons a page names, as they are written there: the ones called `icon` first, a picture that stays sharp at
 * any size before the others, and then the one a phone puts on its home screen. One at another address is left out.
 */
export function namedIcons(html: string): string[] {
  const own: string[] = [];
  const touch: string[] = [];
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = (said(tag, "rel") ?? "").toLowerCase().split(/\s+/);
    const href = said(tag, "href")?.replace(/[?#].*$/, "");
    if (!href || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) continue;
    if (rel.includes("icon")) own.push(href);
    else if (rel.includes("apple-touch-icon")) touch.push(href);
  }
  const sharp = (href: string) => (href.toLowerCase().endsWith(".svg") ? 0 : 1);
  return [...own.toSorted((a, b) => sharp(a) - sharp(b)), ...touch];
}

/** One file of a project as an icon, when it is a picture in the project and not too large to be one. */
function iconAt(root: string, place: string): Favicon | undefined {
  const file = path.resolve(root, place);
  const type = STATIC_TYPES[path.extname(file).toLowerCase()];
  if (!type || !KINDS.has(path.extname(file).toLowerCase()) || !file.startsWith(root + path.sep)) return undefined;
  const found = statSync(file, { throwIfNoEntry: false });
  if (!found?.isFile() || found.size === 0 || found.size > MAX_BYTES) return undefined;
  return { file, type, tag: `${found.size.toString(36)}-${Math.round(found.mtimeMs).toString(36)}` };
}

/** The icon of the project in a folder. Nothing, when it has none. */
export function faviconOf(folder: string): Favicon | undefined {
  if (!folder) return undefined;
  const root = path.resolve(folder);
  for (const page of PAGES) {
    const file = path.join(root, page);
    const found = statSync(file, { throwIfNoEntry: false });
    if (!found?.isFile() || found.size > MAX_PAGE) continue;
    let html: string;
    try {
      html = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    for (const href of namedIcons(html)) {
      // A page says where its icon is as its server answers: from `public/`, from beside the page, or from the project's folder.
      const from = href.startsWith("/") ? [path.join("public", href), href.slice(1)] : [path.join(path.dirname(page), href)];
      for (const place of from) {
        const icon = iconAt(root, place);
        if (icon) return icon;
      }
    }
  }
  for (const place of PLACES) {
    const icon = iconAt(root, place);
    if (icon) return icon;
  }
  return undefined;
}
