import { describe, expect, it } from "vitest";
import { componentIn, exampleSpan, libraryHref } from "../src/client/app/library.ts";
import { viewTheme } from "../src/client/app/themes.ts";

describe("componentIn", () => {
  it("reads the component an address asks for", () => {
    expect(componentIn("?component=button")).toBe("button");
    expect(componentIn("?board=inbox&component=reply-box")).toBe("reply-box");
  });

  it("is null when the address asks for a board", () => {
    expect(componentIn("")).toBeNull();
    expect(componentIn("?board=inbox")).toBeNull();
    expect(componentIn("?component=")).toBeNull();
  });
});

describe("libraryHref", () => {
  const from = "http://127.0.0.1:5300/?board=inbox#top";

  it("adds the component and keeps the rest of the address", () => {
    expect(libraryHref("button", from)).toBe("/?board=inbox&component=button#top");
    expect(libraryHref("button", "http://127.0.0.1:5300/")).toBe("/?component=button");
  });

  it("goes from one page to another", () => {
    expect(libraryHref("card", "http://127.0.0.1:5300/?board=inbox&component=button")).toBe("/?board=inbox&component=card");
  });

  it("takes the component away for the board", () => {
    expect(libraryHref(null, "http://127.0.0.1:5300/?board=inbox&component=button")).toBe("/?board=inbox");
    expect(libraryHref(null, "http://127.0.0.1:5300/?component=button")).toBe("/");
  });

  it("reads back what it wrote", () => {
    const href = libraryHref("item, two lines", from);
    expect(componentIn(new URL(href, from).search)).toBe("item, two lines");
  });
});

describe("exampleSpan", () => {
  it("gives one column to an example that names no width", () => {
    expect(exampleSpan(undefined)).toBe(1);
  });

  it("gives one column to what fits in one", () => {
    expect(exampleSpan(120)).toBe(1);
    expect(exampleSpan(208)).toBe(1);
  });

  it("gives two columns to what fits in two", () => {
    expect(exampleSpan(209)).toBe(2);
    expect(exampleSpan(460)).toBe(2);
  });

  it("gives the whole row to anything wider", () => {
    expect(exampleSpan(461)).toBe("row");
    expect(exampleSpan(1440)).toBe("row");
  });

  it("goes by how wide the columns are in the room there is", () => {
    // Four columns in 1200 are 291 wide each.
    expect(exampleSpan(250, 1200)).toBe(1);
    expect(exampleSpan(300, 1200)).toBe(2);
    expect(exampleSpan(562, 1200)).toBe(2);
    expect(exampleSpan(563, 1200)).toBe("row");
  });

  it("uses two columns only as half of a row of four", () => {
    // Three columns: two of them would leave the third empty at the end of every row.
    expect(exampleSpan(200, 744)).toBe(1);
    expect(exampleSpan(300, 744)).toBe("row");
    // One column.
    expect(exampleSpan(200, 240)).toBe(1);
    expect(exampleSpan(400, 240)).toBe("row");
  });
});

describe("viewTheme", () => {
  const light = { name: "Light", class: "" };
  const dark = { name: "Dark", class: "dark" };
  const info = { project: "app", components: true, dir: "matter/boards", themes: [light, dark], tokens: [] };

  it("is the board's theme on a board", () => {
    expect(viewTheme({ info, theme: "Dark", library: null, libraryTheme: null })).toEqual(dark);
    expect(viewTheme({ info, theme: null, library: null, libraryTheme: "Dark" })).toEqual(light);
  });

  it("is the Library's own theme on a component's page", () => {
    expect(viewTheme({ info, theme: null, library: "button", libraryTheme: "Dark" })).toEqual(dark);
    expect(viewTheme({ info, theme: "Dark", library: "button", libraryTheme: null })).toEqual(light);
  });

  it("is nothing in a project with no themes", () => {
    expect(viewTheme({ info: { ...info, themes: [] }, theme: null, library: "button", libraryTheme: "Dark" })).toBeUndefined();
    expect(viewTheme({ info: null, theme: null, library: null, libraryTheme: null })).toBeUndefined();
  });
});
