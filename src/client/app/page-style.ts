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

/** Go through every style rule that applies right now, in the order the page gives them. A stylesheet from another site cannot be read, and is passed over. */
function eachStyleRule(rules: CSSRuleList, visit: (rule: CSSStyleRule) => void): void {
  for (const rule of rules) {
    if (rule instanceof CSSStyleRule) visit(rule);
    if (rule instanceof CSSMediaRule && !matchMedia(rule.media.mediaText).matches) continue;
    if (rule instanceof CSSSupportsRule && !CSS.supports(rule.conditionText)) continue;
    if (rule instanceof CSSImportRule) {
      try {
        if (rule.styleSheet) eachStyleRule(rule.styleSheet.cssRules, visit);
      } catch {
        // Not ours to read.
      }
      continue;
    }
    if ("cssRules" in rule) eachStyleRule((rule as CSSGroupingRule).cssRules, visit);
  }
}

function matches(element: Element, selector: string): boolean {
  try {
    return element.matches(selector);
  } catch {
    return false;
  }
}

/** What the page says about its text color and its background, as it is written: `var(--color-text)`, not the color that comes to. */
export interface PageDeclared {
  color?: string;
  background?: string;
}

/**
 * The text color and background the page's stylesheets give <body>, or
 * failing that <html>, kept only where they are written with a variable.
 * Those are the ones a theme changes: inside an element that wears a theme's
 * class the variable has another value, but what <body> hands down is the
 * color already worked out, and so the wrong one.
 */
export function pageDeclared(): PageDeclared {
  const found: PageDeclared = {};
  for (const element of [document.documentElement, document.body]) {
    for (const sheet of document.styleSheets) {
      try {
        eachStyleRule(sheet.cssRules, (rule) => {
          if (!matches(element, rule.selectorText)) return;
          const color = rule.style.getPropertyValue("color");
          if (color) found.color = color;
          const background = rule.style.getPropertyValue("background-color") || rule.style.getPropertyValue("background");
          if (background) found.background = background;
        });
      } catch {
        // A stylesheet from another site.
      }
    }
  }
  return { ...(found.color?.includes("var(") ? { color: found.color } : {}), ...(found.background?.includes("var(") ? { background: found.background } : {}) };
}
