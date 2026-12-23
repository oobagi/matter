import { describe, expect, it } from "vitest";
import { phrases, readProp, readProps, typeTokens, type Token } from "../src/client/app/props.ts";

/** The pieces as `kind:text`, which reads well in a failed test. */
const short = (tokens: readonly Token[]) => tokens.map((token) => `${token.kind}:${token.text}`);
const text = (tokens: readonly Token[]) => tokens.map((token) => token.text).join("");

describe("typeTokens", () => {
  it("reads the types the language has", () => {
    expect(short(typeTokens("string"))).toEqual(["keyword:string"]);
    expect(short(typeTokens("boolean"))).toEqual(["keyword:boolean"]);
    expect(short(typeTokens("function"))).toEqual(["keyword:function"]);
    expect(short(typeTokens("string[]"))).toEqual(["keyword:string", "mark:[]"]);
    expect(short(typeTokens("ReactNode"))).toEqual(["type:ReactNode"]);
  });

  it("reads a list of choices as its values", () => {
    expect(short(typeTokens("primary | secondary | quiet"))).toEqual(["value:primary", "mark: | ", "value:secondary", "mark: | ", "value:quiet"]);
    expect(short(typeTokens("16 | 24 | null"))).toEqual(["number:16", "mark: | ", "number:24", "mark: | ", "keyword:null"]);
    expect(short(typeTokens("Ask first | Off"))).toEqual(["value:Ask first", "mark: | ", "value:Off"]);
    expect(short(typeTokens('"left" | "right"'))).toEqual(["value:left", "mark: | ", "value:right"]);
    expect(short(typeTokens("string | ReactNode"))).toEqual(["keyword:string", "mark: | ", "type:ReactNode"]);
  });

  it("keeps a note after a value apart from it", () => {
    expect(short(typeTokens("sm (16) | md (20)"))).toEqual(["value:sm", "note: (16)", "mark: | ", "value:md", "note: (20)"]);
  });

  it("reads a function, what it is given and what it gives", () => {
    expect(short(typeTokens("(value) => void"))).toEqual(["mark:(", "name:value", "mark:)", "mark: => ", "keyword:void"]);
    expect(short(typeTokens("() => void"))).toEqual(["mark:(", "mark:)", "mark: => ", "keyword:void"]);
    expect(short(typeTokens("(text, how: done | later) => void"))).toEqual(["mark:(", "name:text", "mark:, ", "name:how", "mark:: ", "value:done", "mark: | ", "value:later", "mark:)", "mark: => ", "keyword:void"]);
    expect(short(typeTokens("(close) => menu items"))).toEqual(["mark:(", "name:close", "mark:)", "mark: => ", "words:menu items"]);
    expect(short(typeTokens("({ open, toggle }) => ReactNode"))).toEqual(["mark:(", "mark:{ ", "name:open", "mark:, ", "name:toggle", "mark: }", "mark:)", "mark: => ", "type:ReactNode"]);
  });

  it("reads an object, its keys and the ones that may be left out", () => {
    expect(short(typeTokens("{ id, label, count? }[]"))).toEqual(["mark:{ ", "name:id", "mark:, ", "name:label", "mark:, ", "name:count", "mark:?", "mark: }", "mark:[]"]);
    expect(text(typeTokens("{ label, rows: { id, state?: on | off }[] }[]"))).toBe("{ label, rows: { id, state?: on | off }[] }[]");
  });

  it("writes every type back as it was written", () => {
    for (const type of ["a | b | c", "(value) => void", "{ from, to }", "sm (16) | md (20) | lg (24)", "(id, how: fast | slow) => void", "number[]"]) expect(text(typeTokens(type))).toBe(type);
  });
});

describe("readProp", () => {
  it("takes the type before the colon and the rest as what it is for", () => {
    const prop = readProp("disabled", "boolean: dimmed, and does nothing");
    expect(short(prop.type)).toEqual(["keyword:boolean"]);
    expect(prop.about).toBe("dimmed, and does nothing");
    expect(prop.optional).toBe(false);
  });

  it("reads a line that is only a type", () => {
    const prop = readProp("kind", "primary | secondary");
    expect(text(prop.type)).toBe("primary | secondary");
    expect(prop.about).toBeUndefined();
  });

  it("reads a line that is only words as what it is for", () => {
    expect(readProp("children", "the label")).toEqual({ name: "children", optional: false, type: [], about: "the label" });
    expect(readProp("value", "a number, or a list of them for a stack")).toEqual({ name: "value", optional: false, type: [], about: "a number, or a list of them for a stack" });
  });

  it("takes a word or two before a colon as the type", () => {
    const prop = readProp("icon", "icon name: shown before the label");
    expect(short(prop.type)).toEqual(["words:icon name"]);
    expect(prop.about).toBe("shown before the label");
  });

  it("takes the words after a type and a comma as what it is for", () => {
    const prop = readProp("due", "string, as written: tomorrow, next week");
    expect(short(prop.type)).toEqual(["keyword:string"]);
    expect(prop.about).toBe("as written: tomorrow, next week");
    expect(readProp("width", "number, or a list of them")).toEqual({ name: "width", optional: false, type: [{ kind: "keyword", text: "number" }], about: "or a list of them" });
  });

  it("leaves a sentence with a colon in it whole", () => {
    const prop = readProp("field", "how it changes: one of a few kinds, with its value");
    expect(prop.type).toEqual([]);
    expect(prop.about).toBe("how it changes: one of a few kinds, with its value");
  });

  it("does not cut at a colon inside brackets", () => {
    const prop = readProp("onSend", "(text, how: done | later) => void");
    expect(text(prop.type)).toBe("(text, how: done | later) => void");
    expect(prop.about).toBeUndefined();
    expect(readProp("range", "{ from, to }: two dates").about).toBe("two dates");
  });

  it("reads a default written after the type", () => {
    const prop = readProp("kind", "primary | secondary = primary: which one it is");
    expect(text(prop.type)).toBe("primary | secondary");
    expect(prop.default).toEqual({ kind: "value", text: "primary" });
    expect(prop.about).toBe("which one it is");
    expect(readProp("busy", "boolean = false").default).toEqual({ kind: "keyword", text: "false" });
    expect(readProp("size", "16 | 24 = 16").default).toEqual({ kind: "number", text: "16" });
    expect(readProp("busy", "boolean").default).toBeUndefined();
  });

  it("takes a ? after the name as optional", () => {
    expect(readProp("icon?", "string")).toMatchObject({ name: "icon", optional: true });
    expect(readProp("?", "string")).toMatchObject({ name: "?", optional: false });
  });

  it("copes with a line that is empty", () => {
    expect(readProp("x", "")).toEqual({ name: "x", optional: false, type: [] });
  });
});

describe("readProps", () => {
  it("keeps the order they were written in", () => {
    expect(readProps({ b: "string", a: "number" }).map((prop) => prop.name)).toEqual(["b", "a"]);
  });
});

describe("phrases", () => {
  const lines = (type: string) => phrases(typeTokens(type)).map((phrase) => text(phrase.tokens));

  it("keeps a value with the | before it and the note after it", () => {
    expect(lines("sm (16) | md (20) | Ask first")).toEqual(["sm (16)", "| md (20)", "| Ask first"]);
  });

  it("breaks an object after a comma and inside its brackets", () => {
    expect(lines("{ id, rows: { name, count? }[] }[]")).toEqual(["{", "id,", "rows: {", "name,", "count?", "}[]", "}[]"]);
    expect(lines("(text, how) => void")).toEqual(["(text,", "how)", "=> void"]);
  });

  it("lets one that is too long for a line break inside", () => {
    expect(phrases(typeTokens("on | a value that goes on for longer than a line")).map((phrase) => phrase.whole)).toEqual([true, false]);
  });

  it("gives back the same text, joined with a space", () => {
    for (const type of ["a | b | c", "string", "{}", "({ open, toggle }) => ReactNode", "{ label, rows: { id, state?: on | off }[] }[]"]) expect(lines(type).join(" ")).toBe(type);
  });
});
