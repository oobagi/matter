import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BY_ZOOM, BY_ZOOM_AT_REST, BY_ZOOM_IN_PAGE, BY_ZOOM_UNDER_POINTER } from "../src/client/canvas/zoom.ts";

interface Rule {
  selectors: string[];
  /** What the rule declares, by property. */
  says: Map<string, string>;
}

/** Split at the commas that are not inside brackets. */
function list(selectors: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let at = 0; at < selectors.length; at += 1) {
    const char = selectors[at];
    if (char === "(" || char === "[") depth += 1;
    else if (char === ")" || char === "]") depth -= 1;
    else if (char === "," && depth === 0) {
      parts.push(selectors.slice(from, at));
      from = at + 1;
    }
  }
  return [...parts, selectors.slice(from)].map((part) => part.replace(/\s+/g, " ").trim()).filter(Boolean);
}

/** The style rules of a stylesheet, those inside a layer or a query among them. Keyframes are not rules of this kind. */
function rulesOf(css: string): Rule[] {
  const rules: Rule[] = [];
  const read = (text: string) => {
    let at = 0;
    while (at < text.length) {
      const open = text.indexOf("{", at);
      const end = text.indexOf(";", at);
      if (open === -1) return;
      // A statement with no block, as `@layer a, b;` is.
      if (end !== -1 && end < open) {
        at = end + 1;
        continue;
      }
      let depth = 1;
      let close = open + 1;
      for (; close < text.length && depth > 0; close += 1) depth += text[close] === "{" ? 1 : text[close] === "}" ? -1 : 0;
      const head = text.slice(at, open).trim();
      const body = text.slice(open + 1, close - 1);
      if (!head.startsWith("@")) rules.push({ selectors: list(head), says: new Map(body.split(";").flatMap((line) => (line.includes(":") ? [[line.slice(0, line.indexOf(":")).trim(), line.slice(line.indexOf(":") + 1).trim()] as const] : []))) });
      else if (!head.startsWith("@keyframes")) read(body);
      at = close;
    }
  };
  read(css.replace(/\/\*[\s\S]*?\*\//g, ""));
  return rules;
}

const rules = rulesOf(readFileSync(new URL("../src/client/styles/index.css", import.meta.url), "utf8"));
const written = new Set(rules.flatMap((rule) => rule.selectors));
const readsZoom = (rule: Rule) => [...rule.says.values()].some((value) => value.includes("var(--m-zoom"));
const isOn = (selector: string, thing: string) => selector === thing || selector.endsWith(` ${thing}`);
/** A selector is told the zoom when it is in the list, or is one of the list with a `:has()` that only narrows it. */
const TOLD = [...BY_ZOOM, BY_ZOOM_UNDER_POINTER];
const told = (selector: string) => TOLD.includes(selector) || TOLD.includes(selector.replace(/:has\((?:[^()]|\([^()]*\))*\)/g, ""));

/** What reads the zoom and is hidden unless a rule shows it, with what hides it. Such a thing is told the zoom at every step by the rules that show it, and once the zoom rests by its own. */
const HIDDEN = [
  { thing: ".m-component-label", property: "opacity", hidden: "0" },
  { thing: ".m-arrow-band", property: "stroke", hidden: "none" },
];

describe("what is drawn by the zoom", () => {
  it("is told the zoom, rule for rule", () => {
    const reading = rules.filter(readsZoom);
    expect(reading.length).toBeGreaterThan(8);
    const untold = reading.flatMap((rule) => (rule.says.get("--m-zoom") === "inherit" ? [] : rule.selectors)).filter((selector) => !told(selector) && !HIDDEN.some(({ thing }) => thing === selector));
    expect(untold).toEqual([]);
  });

  it("is told it wherever a rule shows what is hidden otherwise", () => {
    for (const { thing, property, hidden } of HIDDEN) {
      const own = rules.find((rule) => rule.selectors.includes(thing) && rule.says.has(property));
      expect(own?.says.get(property), thing).toBe(hidden);
      const showing = rules.filter((rule) => rule.says.has(property) && rule.says.get(property) !== hidden).flatMap((rule) => rule.selectors.filter((selector) => isOn(selector, thing)));
      expect(showing.length, thing).toBeGreaterThan(0);
      expect(showing.filter((selector) => !TOLD.includes(selector)), thing).toEqual([]);
    }
  });

  it("is told it at rest where nothing shows it, and only there", () => {
    expect(BY_ZOOM_AT_REST.toSorted()).toEqual(HIDDEN.map(({ thing }) => thing).toSorted());
    // What is shown is told at every step, by a rule that says more than the one for what is hidden and so comes first.
    expect(BY_ZOOM_AT_REST.filter((selector) => TOLD.includes(selector))).toEqual([]);
    expect(BY_ZOOM_AT_REST.filter((selector) => /[\s>:[]/.test(selector))).toEqual([]);
  });

  it("names only selectors that the stylesheet has, as it has them", () => {
    expect([...TOLD, ...BY_ZOOM_AT_REST].filter((selector) => !written.has(selector))).toEqual([]);
  });

  it("is read nowhere but in the stylesheet and in the runtime's mark for an empty component", () => {
    const root = new URL("../src/", import.meta.url);
    const reading = readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.(css|tsx?)$/.test(file) && readFileSync(new URL(file, root), "utf8").includes("var(--m-zoom"))
      .map((file) => file.replaceAll("\\", "/"));
    expect(reading.toSorted()).toEqual(["client/styles/index.css", "runtime/runtime.ts"]);
    // The runtime's rule is for what it marks, and what is drawn inside a mark takes the zoom from it.
    const runtime = readFileSync(new URL("runtime/runtime.ts", root), "utf8");
    expect(BY_ZOOM_IN_PAGE).toBe("[data-matter-empty]");
    expect(runtime).toContain("> :empty { --m-zoom: inherit; }");
  });
});
