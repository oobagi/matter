import { describe, expect, it } from "vitest";
import { componentIn, detailsHref, exampleSpan } from "../src/client/app/details.ts";
import { placedAt } from "../src/client/app/place.ts";
import { currentBoardTheme, detailsTheme, viewTheme } from "../src/client/app/themes.ts";

describe("componentIn", () => {
  it("reads the component an address asks for", () => {
    expect(componentIn("?component=button")).toBe("button");
    expect(componentIn("?board=inbox&component=reply-box")).toBe("reply-box");
  });

  it("is null when the address asks for the board alone", () => {
    expect(componentIn("")).toBeNull();
    expect(componentIn("?board=inbox")).toBeNull();
    expect(componentIn("?component=")).toBeNull();
  });
});

describe("detailsHref", () => {
  const from = "http://127.0.0.1:5300/?board=inbox#top";

  it("adds the component and keeps the rest of the address", () => {
    expect(detailsHref("button", from)).toBe("/?board=inbox&component=button#top");
    expect(detailsHref("button", "http://127.0.0.1:5300/")).toBe("/?component=button");
  });

  it("goes from one component to another", () => {
    expect(detailsHref("card", "http://127.0.0.1:5300/?board=inbox&component=button")).toBe("/?board=inbox&component=card");
  });

  it("takes the component away for the board alone", () => {
    expect(detailsHref(null, "http://127.0.0.1:5300/?board=inbox&component=button")).toBe("/?board=inbox");
    expect(detailsHref(null, "http://127.0.0.1:5300/?component=button")).toBe("/");
  });

  it("reads back what it wrote", () => {
    const href = detailsHref("item, two lines", from);
    expect(componentIn(new URL(href, from).search)).toBe("item, two lines");
  });
});

describe("exampleSpan", () => {
  it("gives one column to an example that names no width", () => {
    expect(exampleSpan(undefined)).toBe(1);
  });

  it("gives one column to what fits in one", () => {
    expect(exampleSpan(96)).toBe(1);
    expect(exampleSpan(144)).toBe(1);
  });

  it("gives two columns to what fits in two", () => {
    expect(exampleSpan(145)).toBe(2);
    expect(exampleSpan(332)).toBe(2);
  });

  it("gives the whole row to anything wider", () => {
    expect(exampleSpan(333)).toBe("row");
    expect(exampleSpan(1440)).toBe("row");
  });

  it("goes by how wide the columns are in the room there is", () => {
    // Four columns in 752, the details at their full width, are 179 wide each.
    expect(exampleSpan(147, 752)).toBe(1);
    expect(exampleSpan(148, 752)).toBe(2);
    expect(exampleSpan(338, 752)).toBe(2);
    expect(exampleSpan(339, 752)).toBe("row");
  });

  it("uses two columns only as half of a row of four", () => {
    // Three columns: two of them would leave the third empty at the end of every row.
    expect(exampleSpan(140, 604)).toBe(1);
    expect(exampleSpan(300, 604)).toBe("row");
    // One column.
    expect(exampleSpan(140, 240)).toBe(1);
    expect(exampleSpan(400, 240)).toBe("row");
  });
});

describe("placedAt", () => {
  const origin = { x: 0, y: 0 };

  it("puts the middle of the box under the pointer", () => {
    expect(placedAt({ x: 500, y: 300 }, origin, { x: 0, y: 0, z: 1 }, { w: 200, h: 100 })).toEqual({ x: 400, y: 250 });
  });

  it("goes by where the board has been moved and zoomed to", () => {
    // The pointer is over the board's point (200, 100), and the box keeps its own size whatever the zoom.
    expect(placedAt({ x: 500, y: 300 }, origin, { x: 100, y: 100, z: 2 }, { w: 200, h: 100 })).toEqual({ x: 100, y: 50 });
    expect(placedAt({ x: 500, y: 300 }, origin, { x: 0, y: 0, z: 0.5 }, { w: 200, h: 100 })).toEqual({ x: 900, y: 550 });
  });

  it("counts from the canvas's own corner", () => {
    expect(placedAt({ x: 500, y: 300 }, { x: 100, y: 50 }, { x: 0, y: 0, z: 1 }, { w: 200, h: 100 })).toEqual({ x: 300, y: 200 });
  });

  it("lands on whole pixels", () => {
    expect(placedAt({ x: 500, y: 300 }, origin, { x: 0, y: 0, z: 1 }, { w: 81, h: 33 })).toEqual({ x: 460, y: 284 });
  });
});

describe("themes of the board and of details", () => {
  const light = { name: "Light", class: "" };
  const dark = { name: "Dark", class: "dark" };
  const info = { project: "app", components: true, dir: "matter/boards", themes: [light, dark], tokens: [] };

  it("gives the board the theme its file names, or else the project's first", () => {
    expect(currentBoardTheme({ info, theme: "Dark" })).toEqual(dark);
    expect(currentBoardTheme({ info, theme: null })).toEqual(light);
  });

  it("shows details in the theme last picked there", () => {
    expect(detailsTheme({ info, theme: null, detailsTheme: "Dark" })).toEqual(dark);
    expect(detailsTheme({ info, theme: "Dark", detailsTheme: "Light" })).toEqual(light);
  });

  it("shows details in the board's theme until one is picked", () => {
    expect(detailsTheme({ info, theme: "Dark", detailsTheme: null })).toEqual(dark);
    expect(detailsTheme({ info, theme: null, detailsTheme: "Sepia" })).toEqual(light);
  });

  it("takes the theme of what is in use", () => {
    expect(viewTheme({ info, theme: "Dark", details: null, detailsTheme: "Light" })).toEqual(dark);
    expect(viewTheme({ info, theme: "Dark", details: "button", detailsTheme: "Light" })).toEqual(light);
  });

  it("is nothing in a project with no themes", () => {
    expect(viewTheme({ info: { ...info, themes: [] }, theme: null, details: "button", detailsTheme: "Dark" })).toBeUndefined();
    expect(viewTheme({ info: null, theme: null, details: null, detailsTheme: null })).toBeUndefined();
  });
});
