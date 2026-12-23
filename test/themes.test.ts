import { describe, expect, it } from "vitest";
import { boardTheme, otherTheme, readsDark, themeFinder } from "../src/client/app/themes.ts";
import type { BoxItem, Item } from "../src/shared/board.ts";
import { readThemes } from "../src/shared/config.ts";

const light = { name: "Light", class: "" };
const dark = { name: "Dark", class: "dark" };
const themes = [light, dark];
const none = () => undefined;
const component = (id: string, x: number, y: number): BoxItem => ({ id, type: "component", x, y, w: 100, component: "button" });

describe("boardTheme", () => {
  it("is the one the board names, or else the first", () => {
    expect(boardTheme(themes, "Dark")).toBe(dark);
    expect(boardTheme(themes, undefined)).toBe(light);
    expect(boardTheme(themes, "Gone")).toBe(light);
    expect(boardTheme([], "Dark")).toBeUndefined();
  });
});

describe("otherTheme", () => {
  it("is the one a press goes to when there are two", () => {
    expect(otherTheme(themes, light)).toBe(dark);
    expect(otherTheme(themes, dark)).toBe(light);
  });

  it("is none with one theme, or with more than two", () => {
    const sepia = { name: "Sepia", class: "sepia" };
    expect(otherTheme([light], light)).toBeUndefined();
    expect(otherTheme([light, dark, sepia], light)).toBeUndefined();
    expect(otherTheme([], undefined)).toBeUndefined();
  });
});

describe("readsDark", () => {
  it("tells a dark page from a light one", () => {
    expect(readsDark({ r: 255, g: 255, b: 255 })).toBe(false);
    expect(readsDark({ r: 244, g: 243, b: 238 })).toBe(false);
    expect(readsDark({ r: 0, g: 0, b: 0 })).toBe(true);
    expect(readsDark({ r: 23, g: 26, b: 33 })).toBe(true);
    expect(readsDark({ r: 20, g: 40, b: 90 })).toBe(true);
  });
});

describe("themeFinder", () => {
  const frame: BoxItem = { id: "f", type: "frame", x: 0, y: 0, w: 400, h: 400, title: "F", theme: "Dark" };
  const inner: BoxItem = { id: "s", type: "section", x: 20, y: 20, w: 200, h: 200, color: "gray", title: "S", theme: "Light" };
  const plain: BoxItem = { id: "p", type: "frame", x: 1000, y: 0, w: 300, h: 300, title: "P" };
  const items: Item[] = [frame, inner, plain, component("in-frame", 250, 250), component("in-section", 40, 40), component("out", 600, 0), component("straddles", 350, 350), component("in-plain", 1050, 50)];
  const themeOf = themeFinder(items, themes, light, none);
  const find = (id: string) => themeOf(items.find((item) => item.id === id) as BoxItem);

  it("gives a frame or section its own theme", () => {
    expect(find("f")).toBe(dark);
    expect(find("s")).toBe(light);
  });

  it("gives what a themed frame wholly holds that frame's theme, the smallest first", () => {
    expect(find("in-frame")).toBe(dark);
    expect(find("in-section")).toBe(light);
  });

  it("leaves the rest in the board's theme", () => {
    expect(find("out")).toBe(light);
    expect(find("straddles")).toBe(light);
    expect(find("in-plain")).toBe(light);
    expect(find("p")).toBe(light);
    expect(themeFinder(items, themes, dark, none)(plain)).toBe(dark);
  });

  it("takes a name no theme has as no name", () => {
    const lost: BoxItem = { ...frame, theme: "Sepia" };
    const all: Item[] = [lost, component("c", 10, 10)];
    expect(themeFinder(all, themes, light, none)(lost)).toBe(light);
    expect(themeFinder(all, themes, light, none)(all[1] as BoxItem)).toBe(light);
  });
});

describe("readThemes", () => {
  it("keeps what is a theme and drops the rest", () => {
    expect(readThemes([{ name: " Light ", class: "" }, { name: "Dark", class: " dark " }, { name: "Dark", class: "other" }, { class: "nameless" }, { name: "" }, null, "text", { name: "Plain" }])).toEqual([
      { name: "Light", class: "" },
      { name: "Dark", class: "dark" },
      { name: "Plain", class: "" },
    ]);
    expect(readThemes(undefined)).toEqual([]);
    expect(readThemes({ name: "Light" })).toEqual([]);
  });
});
