import { describe, expect, it } from "vitest";
import { formatLike, fromHex, parseRgb, toHex, toHsl, toOklch } from "../src/shared/color.ts";

describe("parseRgb", () => {
  it("reads the ways a browser writes a color back", () => {
    expect(parseRgb("rgb(15, 118, 110)")).toEqual({ r: 15, g: 118, b: 110, a: 1 });
    expect(parseRgb("rgba(23, 35, 59, 0.15)")).toEqual({ r: 23, g: 35, b: 59, a: 0.15 });
    expect(parseRgb("rgb(23 35 59 / 50%)")).toEqual({ r: 23, g: 35, b: 59, a: 0.5 });
    expect(parseRgb("color(srgb 1 0.5 0 / 0.25)")).toEqual({ r: 255, g: 128, b: 0, a: 0.25 });
  });

  it("does not read what is no sRGB color", () => {
    expect(parseRgb("oklch(0.7 0.1 200)")).toBeUndefined();
    expect(parseRgb("color(display-p3 1 0 0)")).toBeUndefined();
    expect(parseRgb("1rem")).toBeUndefined();
  });
});

describe("hex", () => {
  it("goes there and back", () => {
    expect(toHex({ r: 15, g: 118, b: 110 })).toBe("#0f766e");
    expect(fromHex("#0F766E")).toEqual({ r: 15, g: 118, b: 110 });
    expect(fromHex("#fff")).toBeUndefined();
  });
});

describe("toHsl and toOklch", () => {
  it("match the values the color spaces give", () => {
    const red = toHsl({ r: 255, g: 0, b: 0 });
    expect([red.h, red.s, red.l]).toEqual([0, 100, 50]);
    const teal = toHsl({ r: 15, g: 118, b: 110 });
    expect(Math.round(teal.h)).toBe(175);
    expect(Math.round(teal.s)).toBe(77);
    expect(Math.round(teal.l)).toBe(26);

    const white = toOklch({ r: 255, g: 255, b: 255 });
    expect(white.l).toBeCloseTo(1, 3);
    expect(white.c).toBeCloseTo(0, 3);
    expect(white.h).toBe(0);
    const pure = toOklch({ r: 255, g: 0, b: 0 });
    expect(pure.l).toBeCloseTo(0.628, 3);
    expect(pure.c).toBeCloseTo(0.2577, 3);
    expect(pure.h).toBeCloseTo(29.23, 1);
  });
});

describe("formatLike", () => {
  const color = { r: 255, g: 136, b: 0, a: 1 };
  const faint = { ...color, a: 0.15 };

  it("keeps hex in hex, with the case the file used", () => {
    expect(formatLike("#0f766e", color)).toBe("#ff8800");
    expect(formatLike("#0F766E", color)).toBe("#FF8800");
    expect(formatLike("#17233b26", faint)).toBe("#ff880026");
  });

  it("keeps rgb, hsl and oklch as they were written", () => {
    expect(formatLike("rgb(1, 2, 3)", color)).toBe("rgb(255, 136, 0)");
    expect(formatLike("rgba(1, 2, 3, 0.5)", faint)).toBe("rgba(255, 136, 0, 0.15)");
    expect(formatLike("rgb(1 2 3)", faint)).toBe("rgb(255 136 0 / 0.15)");
    expect(formatLike("hsl(10 20% 30%)", color)).toBe("hsl(32 100% 50%)");
    expect(formatLike("hsl(10, 20%, 30%)", faint)).toBe("hsla(32, 100%, 50%, 0.15)");
    expect(formatLike("oklch(0.5 0.1 200)", { r: 255, g: 0, b: 0, a: 1 })).toBe("oklch(0.628 0.258 29.2)");
    expect(formatLike("oklch(50% 0.1 200)", { r: 255, g: 0, b: 0, a: 0.5 })).toBe("oklch(62.8% 0.258 29.2 / 0.5)");
  });

  it("writes hex for anything else", () => {
    expect(formatLike("rebeccapurple", color)).toBe("#ff8800");
    expect(formatLike("var(--brand)", faint)).toBe("#ff880026");
  });
});
