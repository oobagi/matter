/**
 * Keeping the page in step with the project's themes. Matter puts a theme's
 * class on the element around each component. This file sees to what that
 * alone leaves out: the color text starts from in a themed element, the
 * page's background in each theme, and the things a component opens on
 * <body>, outside every themed element.
 */
import { parseRgb, type Rgba } from "../../shared/color.ts";
import type { Theme } from "../../shared/config.ts";
import { pageDeclared, type PageDeclared } from "./page-style.ts";
import { get, set, useStore } from "./store.ts";
import { readsDark } from "./themes.ts";
import type { CSSProperties } from "react";

/** The key the page's color is kept under when it wears no theme at all. */
export const NO_THEME = "";

/** Marks an element Matter adds to the page only to read a color from it. */
export const PROBE_ATTRIBUTE = "data-matter-probe";

export function themeClasses(theme: Theme | undefined): string[] {
  return theme?.class.split(/\s+/).filter(Boolean) ?? [];
}

let sheet: HTMLStyleElement | undefined;

/**
 * Inside an element that wears a theme's class, text starts from the color
 * <body> asks for, worked out again with that theme's values. The rule sits
 * in the first layer of the page, so anything the project says about color
 * comes before it.
 */
function themeRules(themes: readonly Theme[], declared: PageDeclared): string {
  const scopes = themes.map((theme) => themeClasses(theme).map((name) => `.${CSS.escape(name)}`).join("")).filter(Boolean);
  if (!declared.color || scopes.length === 0) return "";
  return `@layer matter-theme{${scopes.join(",")}{color:${declared.color}}}`;
}

/** The page's background color in a theme, or with no theme at all. One the page leaves clear is white, as a browser shows it. */
function pageColor(theme: Theme | undefined, declared: PageDeclared): string {
  let color = getComputedStyle(document.body).backgroundColor;
  if (theme && declared.background && themeClasses(theme).length > 0) {
    const probe = document.createElement("div");
    probe.setAttribute(PROBE_ATTRIBUTE, "");
    probe.className = theme.class;
    probe.style.display = "none";
    probe.style.background = declared.background;
    document.body.append(probe);
    color = getComputedStyle(probe).backgroundColor;
    probe.remove();
  }
  return CLEAR.test(color) ? "#fff" : color;
}

/** What a preview is painted with, as the browser worked it out. */
export type Paint = Pick<CSSProperties, "backgroundColor" | "backgroundImage" | "backgroundSize" | "backgroundPosition" | "backgroundRepeat">;

const CLEAR = /^rgba\(.*,\s*0\)$|^transparent$/;

/**
 * A CSS `background` as it comes out inside a theme. It is read from an
 * element in the page that wears the theme's class, where the project's
 * custom properties mean what they mean around a component, and handed back
 * worked out, so it can paint a part of Matter's own. Nothing, for a value
 * that paints nothing: the page's color is used then.
 */
export function paintIn(theme: Theme | undefined, background: string): Paint | undefined {
  const probe = document.createElement("div");
  probe.setAttribute(PROBE_ATTRIBUTE, "");
  probe.className = theme?.class ?? "";
  probe.style.display = "none";
  probe.style.background = background;
  document.body.append(probe);
  const style = getComputedStyle(probe);
  const paint = { backgroundColor: style.backgroundColor, backgroundImage: style.backgroundImage, backgroundSize: style.backgroundSize, backgroundPosition: style.backgroundPosition, backgroundRepeat: style.backgroundRepeat };
  probe.remove();
  if (paint.backgroundImage === "none") return CLEAR.test(paint.backgroundColor) ? undefined : { backgroundColor: paint.backgroundColor };
  return paint;
}

/** What each background came to in each theme. Many tiles ask for the same one. `refreshPage` empties it when the stylesheets change. */
const paints = new Map<string, Paint | undefined>();

/** What a definition asks its previews to be painted with, in a theme. It is read again when the page's stylesheets change. */
export function usePaint(background: string | undefined, theme: Theme | undefined): Paint | undefined {
  // Asked for, so whatever draws with it draws again once the stylesheets have changed.
  useStore((state) => state.styles);
  if (background === undefined) return undefined;
  const key = `${theme?.name ?? NO_THEME}\u0000${background}`;
  if (!paints.has(key)) paints.set(key, paintIn(theme, background));
  return paints.get(key);
}

let ink: CanvasRenderingContext2D | null | undefined;

/** A color as the browser paints it. One written in another color space is painted once and read back. */
function painted(color: string): Pick<Rgba, "r" | "g" | "b"> | undefined {
  const read = parseRgb(color);
  if (read) return read;
  ink ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!ink) return undefined;
  ink.fillStyle = "#fff";
  ink.fillStyle = color;
  ink.fillRect(0, 0, 1, 1);
  const [r = 255, g = 255, b = 255] = ink.getImageData(0, 0, 1, 1).data;
  return { r, g, b };
}

/** Read the page's stylesheets again. Called when they load and whenever they change. */
export function refreshPage(): void {
  const themes = get().info?.themes ?? [];
  const declared = pageDeclared();
  const rules = themeRules(themes, declared);
  if (!sheet) {
    sheet = document.createElement("style");
    sheet.dataset.matter = "theme";
    document.head.prepend(sheet);
  }
  if (sheet.textContent !== rules) sheet.textContent = rules;
  const pageColors: Record<string, string> = { [NO_THEME]: pageColor(undefined, declared) };
  for (const theme of themes) pageColors[theme.name] = pageColor(theme, declared);
  const pageDark: Record<string, boolean> = {};
  for (const [name, color] of Object.entries(pageColors)) {
    const shown = painted(color);
    pageDark[name] = shown !== undefined && readsDark(shown);
  }
  paints.clear();
  set({ pageColors, pageDark, styles: get().styles + 1 });
}

const NOT_PORTALS = new Set(["SCRIPT", "STYLE", "LINK", "TEMPLATE", "NOSCRIPT", "MATTER-ROOT"]);
/** The class names Matter itself put on each element, so it takes off only its own. */
const worn = new WeakMap<Element, string[]>();
let portalClasses: string[] = [];

function dress(element: Element): void {
  if (NOT_PORTALS.has(element.tagName) || element.hasAttribute(PROBE_ATTRIBUTE)) return;
  const kept: string[] = [];
  for (const name of worn.get(element) ?? []) {
    if (portalClasses.includes(name)) kept.push(name);
    else element.classList.remove(name);
  }
  for (const name of portalClasses) {
    if (element.classList.contains(name)) continue;
    element.classList.add(name);
    kept.push(name);
  }
  worn.set(element, kept);
}

/**
 * A toast or a menu that a component opens on <body> is outside every themed
 * element, so each element directly under <body> wears the board's theme.
 * The page itself does not: a frame in the plain theme could not undo it.
 */
export function themePortals(theme: Theme | undefined): void {
  portalClasses = themeClasses(theme);
  for (const element of document.body.children) dress(element);
}

/** Follow the page: its stylesheets as they change, and what is added to <body>. Returns a way to stop. */
export function watchPage(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const styles = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(refreshPage, 60);
  });
  styles.observe(document.head, { childList: true, subtree: true, characterData: true });
  const portals = new MutationObserver((records) => {
    for (const record of records) for (const node of record.addedNodes) if (node instanceof Element) dress(node);
  });
  portals.observe(document.body, { childList: true });
  return () => {
    clearTimeout(timer);
    styles.disconnect();
    portals.disconnect();
  };
}
