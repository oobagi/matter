import { describe, expect, it } from "vitest";
import { applyTokenChanges, headingOf, isSafeValue, overrideCss, parseTokens, tokenTable } from "../src/shared/tokens.ts";

const SHEET = `/* The app's tokens. */
@theme static {
  /* Surfaces: depth is tone, not shadow. */
  --color-page: #f6f4ee;
  --color-card: #ffffff;

  /* ---- Text and line ---- */
  --color-ink: #17233b;
  --color-line: #17233b26; /* the ink at 15% */

  --font-sans: "Avenir; Next", system-ui;
  --shadow: 0 1px 2px rgb(0 0 0 / 0.1),
    0 4px 8px rgb(0 0 0 / 0.1);
}

:root {
  color-scheme: light;
  --gap: 4px
}

@layer base {
  .dark {
    color-scheme: dark;
    --color-page: #12161c;
    --color-ink: #eef1f5;
  }
}

@media (min-width: 40rem) {
  .dark {
    --gap: 8px;
  }
}
`;

describe("parseTokens", () => {
  const tokens = parseTokens(SHEET);
  const find = (key: string) => tokens.find((token) => token.key === key);

  it("reads every custom property and nothing else", () => {
    expect(tokens.map((token) => token.name)).toEqual(["--color-page", "--color-card", "--color-ink", "--color-line", "--font-sans", "--shadow", "--gap", "--color-page", "--color-ink", "--gap"]);
  });

  it("knows where each value sits in the text", () => {
    for (const token of tokens) expect(SHEET.slice(token.start, token.end)).toBe(token.value);
    expect(find("|--color-page|0")?.value).toBe("#f6f4ee");
  });

  it("keeps a semicolon inside a string, and a value over several lines", () => {
    expect(find("|--font-sans|0")?.value).toBe(`"Avenir; Next", system-ui`);
    expect(find("|--shadow|0")?.value).toBe("0 1px 2px rgb(0 0 0 / 0.1),\n    0 4px 8px rgb(0 0 0 / 0.1)");
  });

  it("reads a value that ends with its block, not a semicolon", () => {
    expect(find("|--gap|0")?.value).toBe("4px");
  });

  it("puts the page's own values in the first column and a selector's in its own", () => {
    expect(find("|--color-page|0")?.context).toEqual(["@theme static"]);
    expect(find("|--gap|0")?.column).toBe("");
    expect(find(".dark|--color-page|0")?.context).toEqual(["@layer base", ".dark"]);
    expect(find("@media (min-width: 40rem) .dark|--gap|0")?.context).toEqual(["@media (min-width: 40rem)", ".dark"]);
  });

  it("heads a group with the comment above it, and takes a same-line comment as a note", () => {
    expect(find("|--color-page|0")?.heading).toBe("Surfaces");
    expect(find("|--color-card|0")?.heading).toBe("Surfaces");
    expect(find("|--color-ink|0")?.heading).toBe("Text and line");
    expect(find("|--font-sans|0")?.heading).toBe("Text and line");
    expect(find("|--color-line|0")?.note).toBe("the ink at 15%");
  });

  it("does not let a comment above a block head the tokens inside it", () => {
    expect(find("|--gap|0")?.heading).toBeUndefined();
    expect(find(".dark|--color-page|0")?.heading).toBeUndefined();
  });

  it("tells two declarations of one name apart", () => {
    const twice = parseTokens(":root { --a: 1; --a: 2; }");
    expect(twice.map((token) => token.key)).toEqual(["|--a|0", "|--a|1"]);
  });

  it("is not thrown by a comment or a string nobody closed", () => {
    expect(parseTokens(":root { --a: 1; /* open").map((token) => token.value)).toEqual(["1"]);
    // The string ends with its line, so the declaration still ends at the next semicolon and the one after it is read.
    expect(parseTokens(`:root { --a: "open\n; --b: 2; }`).map((token) => token.name)).toEqual(["--a", "--b"]);
  });
});

describe("headingOf", () => {
  it("takes the words up to the first period or colon", () => {
    expect(headingOf(" Surfaces: depth is tone. ")).toBe("Surfaces");
    expect(headingOf(" Type. Sizes are in rem. ")).toBe("Type");
    expect(headingOf(" Spacing (4px grid) ")).toBe("Spacing (4px grid)");
  });

  it("drops the rules people draw around a title, and the stars down a block", () => {
    expect(headingOf(" ==== Brand ==== ")).toBe("Brand");
    expect(headingOf("*\n * Shape and type\n ")).toBe("Shape and type");
    expect(headingOf(" ---- ")).toBeUndefined();
  });
});

describe("tokenTable", () => {
  const themes = [
    { name: "Light", class: "" },
    { name: "Dark", class: "dark" },
  ];
  const table = tokenTable(parseTokens(SHEET), themes);

  it("names the columns after the themes, the page's own first", () => {
    expect(table.columns.map((column) => column.label)).toEqual(["Light", "Dark", "@media (min-width: 40rem) .dark"]);
    expect(table.columns[1]?.theme).toEqual(themes[1]);
  });

  it("gives each name one row, under the heading it first has", () => {
    expect(table.groups.map((group) => [group.title, group.rows.map((row) => row.name)])).toEqual([
      ["Surfaces", ["--color-page", "--color-card"]],
      ["Text and line", ["--color-ink", "--color-line", "--font-sans", "--shadow"]],
      ["", ["--gap"]],
    ]);
  });

  it("leaves a cell empty where a column gives no value", () => {
    const page = table.groups[0]?.rows[0];
    expect(page?.cells.map((cell) => cell?.value)).toEqual(["#f6f4ee", "#12161c", undefined]);
    const card = table.groups[0]?.rows[1];
    expect(card?.cells.map((cell) => cell?.value)).toEqual(["#ffffff", undefined, undefined]);
  });

  it("calls the first column Default when no theme is the page's own, and reads other ways to write a theme's selector", () => {
    const other = tokenTable(parseTokens(":root { --a: 1 } html.dark, :where(.dark) { --a: 2 } [data-x] { --a: 3 }"), [{ name: "Dark", class: "dark" }]);
    expect(other.columns.map((column) => column.label)).toEqual(["Default", "Dark", "[data-x]"]);
  });

  it("keeps the note a token has", () => {
    expect(table.groups[1]?.rows[1]?.note).toBe("the ink at 15%");
  });
});

describe("applyTokenChanges", () => {
  it("writes the new values in place and moves nothing else", () => {
    const { text, missing } = applyTokenChanges(SHEET, [
      { key: "|--color-page|0", value: "#fff" },
      { key: ".dark|--color-ink|0", value: "  oklch(0.96 0.01 250)  " },
      { key: "|--gap|0", value: "6px" },
    ]);
    expect(missing).toEqual([]);
    expect(text).toBe(SHEET.replace("--color-page: #f6f4ee;", "--color-page: #fff;").replace("--color-ink: #eef1f5;", "--color-ink: oklch(0.96 0.01 250);").replace("--gap: 4px\n", "--gap: 6px\n"));
  });

  it("keeps the comment after a value", () => {
    const { text } = applyTokenChanges(SHEET, [{ key: "|--color-line|0", value: "#17233b40" }]);
    expect(text).toContain("--color-line: #17233b40; /* the ink at 15% */");
  });

  it("leaves out a token the file no longer has, and a value that would break the file", () => {
    const { text, missing } = applyTokenChanges(SHEET, [
      { key: "|--gone|0", value: "1px" },
      { key: "|--color-card|0", value: "red; } body { display: none" },
      { key: "|--color-ink|0", value: "" },
    ]);
    expect(text).toBe(SHEET);
    expect(missing).toEqual(["|--gone|0", "|--color-card|0", "|--color-ink|0"]);
  });

  it("gives back the same tokens when read again", () => {
    const { text } = applyTokenChanges(SHEET, [{ key: "|--shadow|0", value: "none" }]);
    expect(parseTokens(text).map((token) => token.key)).toEqual(parseTokens(SHEET).map((token) => token.key));
    expect(parseTokens(text).find((token) => token.name === "--shadow")?.value).toBe("none");
  });
});

describe("isSafeValue", () => {
  it("takes what a value can hold", () => {
    for (const value of ["#fff", "1rem", `"Avenir; Next", sans-serif`, "rgb(0 0 0 / 0.1)", "calc((1px + 2px) * 2)", "url(a;b)", "{ a: b }", "1px /* about */", "red !important"]) expect(isSafeValue(value), value).toBe(true);
  });

  it("refuses what would end the declaration or leave something open", () => {
    for (const value of ["", "   ", "red; color: blue", "red }", "calc(1px", "1px)", `"open`, "1px /* open"]) expect(isSafeValue(value), value).toBe(false);
  });
});

describe("overrideCss", () => {
  it("puts each value in the blocks it came from, over the stylesheet's own", () => {
    expect(overrideCss([{ context: ["@layer base", ".dark"], name: "--a", value: "1px" }])).toBe(".dark{--a:1px !important}");
    expect(overrideCss([{ context: ["@media (min-width: 40rem)", ".dark"], name: "--a", value: "1px" }])).toBe("@media (min-width: 40rem){.dark{--a:1px !important}}");
  });

  it("stands in for Tailwind's theme block with the page's root", () => {
    expect(overrideCss([{ context: ["@theme static"], name: "--a", value: "red" }])).toBe(":root,:host{--a:red !important}");
    expect(overrideCss([{ context: [], name: "--a", value: "red !important" }])).toBe(":root{--a:red !important}");
  });
});
