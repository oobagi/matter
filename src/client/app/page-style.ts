/**
 * The page's own text styles, for a component shown inside Matter's UI.
 *
 * On the canvas nothing between the page and a component sets an inherited
 * property, so a component inherits from <body> exactly as it does in the
 * app. Inside a panel that cannot hold: the panel resets everything for
 * Matter's own controls. So what a child of <body> would have inherited is
 * read from <body> and set again on the element the component is shown in.
 * Custom properties need no help: no reset touches them.
 */

/**
 * The inherited properties a page is likely to set. Left out on purpose: the
 * ones that only matter to something being used (cursor, pointer-events), and
 * the colors that follow `color` until they are set, which would stop
 * following it once written down (caret-color, -webkit-text-fill-color).
 */
const INHERITED = [
  "color",
  "color-scheme",
  "accent-color",
  "direction",
  "font-family",
  "font-size",
  "font-style",
  "font-weight",
  "font-stretch",
  "font-size-adjust",
  "font-kerning",
  "font-optical-sizing",
  "font-feature-settings",
  "font-variation-settings",
  "font-variant-caps",
  "font-variant-ligatures",
  "font-variant-numeric",
  "font-variant-east-asian",
  "font-synthesis",
  "hyphens",
  "letter-spacing",
  "line-height",
  "list-style-position",
  "list-style-type",
  "overflow-wrap",
  "quotes",
  "tab-size",
  "text-align",
  "text-indent",
  "text-rendering",
  "text-shadow",
  "text-transform",
  "text-wrap",
  "white-space",
  "word-break",
  "word-spacing",
  "writing-mode",
  "-webkit-font-smoothing",
  "-webkit-text-size-adjust",
] as const;

export type PageStyle = Readonly<Record<string, string>>;

export function pageStyle(): PageStyle {
  const body = document.body;
  const computed = getComputedStyle(body);
  const style: Record<string, string> = {};
  for (const name of INHERITED) {
    const value = computed.getPropertyValue(name);
    if (value) style[name] = value;
  }
  // A line height written as a plain number is handed down as that number, but read back in pixels.
  // Passed on in pixels, small text in a component would get the page's tall lines.
  if ("computedStyleMap" in body && typeof CSSUnitValue !== "undefined") {
    const lineHeight = body.computedStyleMap().get("line-height");
    if (lineHeight instanceof CSSUnitValue && lineHeight.unit === "number") style["line-height"] = String(lineHeight.value);
  }
  return style;
}
