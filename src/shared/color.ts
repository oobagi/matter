/**
 * Colors as numbers, for the color picker in the Tokens panel. A browser
 * reads any color a stylesheet can write; these functions turn what it read
 * into the picker's format and back into the format the token was written in.
 */

/** A color in sRGB: red, green and blue from 0 to 255, and how solid it is from 0 to 1. */
export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** A number with at most `digits` after the point, and no zeros it does not need. */
function short(value: number, digits: number): string {
  return String(Number(value.toFixed(digits)));
}

/**
 * Read a color the way a browser writes one back: `rgb(1, 2, 3)`,
 * `rgba(1, 2, 3, 0.5)` or `color(srgb 0.1 0.2 0.3 / 0.5)`. Anything else,
 * such as a color in another color space, is not read here.
 */
export function parseRgb(text: string): Rgba | undefined {
  const legacy = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i.exec(text.trim());
  const modern = legacy ? null : /^color\(\s*srgb\s+([\d.e-]+)\s+([\d.e-]+)\s+([\d.e-]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/i.exec(text.trim());
  const match = legacy ?? modern;
  if (!match) return undefined;
  const scale = modern ? 255 : 1;
  const [r, g, b] = [match[1], match[2], match[3]].map((part) => clamp(Math.round(Number(part) * scale), 0, 255)) as [number, number, number];
  const alpha = match[4];
  const a = alpha === undefined ? 1 : clamp(alpha.endsWith("%") ? Number(alpha.slice(0, -1)) / 100 : Number(alpha), 0, 1);
  return [r, g, b, a].every(Number.isFinite) ? { r, g, b, a } : undefined;
}

function pair(value: number): string {
  return clamp(Math.round(value), 0, 255).toString(16).padStart(2, "0");
}

/** `#rrggbb`, which is all a browser's color picker takes. How solid the color is has no place in it. */
export function toHex(color: Pick<Rgba, "r" | "g" | "b">): string {
  return `#${pair(color.r)}${pair(color.g)}${pair(color.b)}`;
}

export function fromHex(hex: string): Pick<Rgba, "r" | "g" | "b"> | undefined {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!match) return undefined;
  return { r: Number.parseInt(match[1] as string, 16), g: Number.parseInt(match[2] as string, 16), b: Number.parseInt(match[3] as string, 16) };
}

/** Hue in degrees, saturation and lightness from 0 to 100. */
export function toHsl({ r, g, b }: Pick<Rgba, "r" | "g" | "b">): { h: number; s: number; l: number } {
  const [red, green, blue] = [r / 255, g / 255, b / 255];
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const l = (max + min) / 2;
  const spread = max - min;
  if (spread === 0) return { h: 0, s: 0, l: l * 100 };
  const s = spread / (1 - Math.abs(2 * l - 1));
  const h = max === red ? ((green - blue) / spread) % 6 : max === green ? (blue - red) / spread + 2 : (red - green) / spread + 4;
  return { h: (h * 60 + 360) % 360, s: s * 100, l: l * 100 };
}

/** Lightness from 0 to 1, chroma, and hue in degrees, in the OKLCH color space. */
export function toOklch({ r, g, b }: Pick<Rgba, "r" | "g" | "b">): { l: number; c: number; h: number } {
  const linear = (channel: number) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const [red, green, blue] = [linear(r), linear(g), linear(b)];
  const long = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const medium = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const shortCone = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
  const l = 0.2104542553 * long + 0.793617785 * medium - 0.0040720468 * shortCone;
  const a = 1.9779984951 * long - 2.428592205 * medium + 0.4505937099 * shortCone;
  const bAxis = 0.0259040371 * long + 0.7827717662 * medium - 0.808675766 * shortCone;
  const c = Math.hypot(a, bAxis);
  // A gray has no hue to speak of; 0 reads better than the noise the arithmetic leaves.
  return { l, c, h: c < 0.0001 ? 0 : (Math.atan2(bAxis, a) * 180) / Math.PI + (bAxis < 0 ? 360 : 0) };
}

/**
 * Write `color` the way `original` was written, so a stylesheet in hex stays
 * in hex and one in OKLCH stays in OKLCH. Hex, `rgb()`, `hsl()` and
 * `oklch()` are kept, with commas where the original had them. Anything
 * else, a named color or a `var()` say, becomes hex.
 */
export function formatLike(original: string, color: Rgba): string {
  const like = original.trim();
  const solid = color.a >= 1;
  const alpha = short(color.a, 2);
  const commas = like.includes(",");
  if (/^rgba?\(/i.test(like)) {
    const { r, g, b } = color;
    if (commas) return solid ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
    return `rgb(${r} ${g} ${b}${solid ? "" : ` / ${alpha}`})`;
  }
  if (/^hsla?\(/i.test(like)) {
    const { h, s, l } = toHsl(color);
    const parts = [short(h, 0), `${short(s, 0)}%`, `${short(l, 0)}%`];
    if (commas) return solid ? `hsl(${parts.join(", ")})` : `hsla(${parts.join(", ")}, ${alpha})`;
    return `hsl(${parts.join(" ")}${solid ? "" : ` / ${alpha}`})`;
  }
  if (/^oklch\(/i.test(like)) {
    const { l, c, h } = toOklch(color);
    const lightness = /^oklch\(\s*[\d.]+%/i.test(like) ? `${short(l * 100, 1)}%` : short(l, 3);
    return `oklch(${lightness} ${short(c, 3)} ${short(h, 1)}${solid ? "" : ` / ${alpha}`})`;
  }
  const hex = `${toHex(color)}${solid ? "" : pair(color.a * 255)}`;
  return /^#(?=.*[A-F])[0-9A-F]+$/.test(like) ? hex.toUpperCase() : hex;
}
