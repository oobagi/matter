import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AT_REST, BY_ZOOM_IN_PAGE, IN_THING, ON_THING, SEEN } from "../src/client/canvas/zoom.ts";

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
const readsZoom = (rule: Rule) => [...rule.says.values()].some((value) => value.includes("var(--m-zoom"));

/** The last part of a selector, which is what the rule draws on, as the classes it names. `:is(.a, .b)` names both. */
function drawnOn(selector: string): string[] {
  const last = selector.split(/\s*>\s*|\s+(?![^()]*\))/).at(-1) ?? "";
  return (last.replace(/:has\((?:[^()]|\([^()]*\))*\)/g, "").match(/\.[\w-]+/g) ?? []).filter((name, index, all) => all.indexOf(name) === index);
}

/** The class each reader is known by: the last one in its selector. */
const className = (selector: string) => selector.match(/\.[\w-]+(?!.*\.[\w-]+)/)?.[0] ?? selector;
const READERS = new Set([...SEEN, ...AT_REST, ...ON_THING, ...IN_THING].map(className));

describe("what is drawn by the zoom", () => {
  it("is something the zoom is written on, rule for rule", () => {
    const reading = rules.filter(readsZoom);
    expect(reading.length).toBeGreaterThan(8);
    // A rule that takes the number from the element it is on, as the line around what is being placed does, needs no telling.
    const untold = reading
      .filter((rule) => rule.says.get("--m-zoom") !== "inherit")
      .flatMap((rule) => rule.selectors.filter((selector) => drawnOn(selector).length === 0 || drawnOn(selector).some((name) => !READERS.has(name))));
    expect(untold).toEqual([]);
  });

  it("names nothing the stylesheet does not draw by the zoom", () => {
    const drawn = new Set(rules.filter(readsZoom).flatMap((rule) => rule.selectors.flatMap(drawnOn)));
    expect([...READERS].filter((name) => !drawn.has(name))).toEqual([]);
  });

  it("tells a thing that is pointed at or selected, and what reads the zoom straight inside one", () => {
    // What is told only then must be shown only then: each of its rules speaks of the pointer or of what is selected.
    const late = new Set([...ON_THING, ...IN_THING].map(className).filter((name) => !AT_REST.map(className).includes(name)));
    const always = rules.filter(readsZoom).flatMap((rule) => rule.selectors.filter((selector) => drawnOn(selector).some((name) => late.has(name)) && !/:hover|data-selected/.test(selector)));
    // A component's name tag and the band behind a connector read the zoom while nothing shows them: they are hidden until a rule that speaks of the pointer or of what is selected shows them.
    expect(always.toSorted()).toEqual([".m-arrow-band", ".m-component-label"]);
    for (const [thing, property, hidden] of [[".m-component-label", "opacity", "0"], [".m-arrow-band", "stroke", "none"]] as const) {
      expect(rules.find((rule) => rule.selectors.includes(thing) && rule.says.has(property))?.says.get(property), thing).toBe(hidden);
    }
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
