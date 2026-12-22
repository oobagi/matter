/** Asking the browser what color a value is. It knows every way a stylesheet can write one, and what each `var()` comes to on this page. */
import { parseRgb, type Rgba } from "../../shared/color.ts";
import { PROBE_ATTRIBUTE } from "./page-theme.ts";

/** A token's value as a color: the way the browser writes it, for painting a swatch, and as numbers, for the picker. */
export interface Resolved {
  css: string;
  rgba: Rgba;
}

/** Words that are valid for any property and name no color of their own. */
const NOT_A_COLOR = /^(?:initial|inherit|unset|revert|revert-layer|currentcolor)$/i;

let pixel: CanvasRenderingContext2D | null | undefined;

/** A color the browser wrote in a way `parseRgb` does not read, painted onto one pixel and read back. */
function paint(css: string): Rgba | undefined {
  pixel ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!pixel) return undefined;
  pixel.clearRect(0, 0, 1, 1);
  pixel.fillStyle = css;
  pixel.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0, a = 0] = pixel.getImageData(0, 0, 1, 1).data;
  return { r, g, b, a: Math.round((a / 255) * 100) / 100 };
}

/**
 * Which of `values` are colors, and what color each comes to inside an
 * element with the class `className`. One that is no color comes back
 * undefined.
 *
 * Each is set as the text color of an element of its own. A value that is
 * not a color leaves that element with its parent's color, so the parent is
 * given two colors in turn: whatever follows it from one to the other was
 * not a color.
 */
export function resolveColors(values: readonly string[], className: string): (Resolved | undefined)[] {
  const parent = document.createElement("div");
  parent.setAttribute(PROBE_ATTRIBUTE, "");
  parent.className = className;
  parent.style.display = "none";
  const probes = values.map((value) => {
    const probe = document.createElement("span");
    if (!NOT_A_COLOR.test(value.trim())) probe.style.setProperty("color", value);
    parent.append(probe);
    return probe;
  });
  document.body.append(parent);
  const read = () => probes.map((probe) => getComputedStyle(probe).color);
  parent.style.color = "rgb(1, 2, 3)";
  const first = read();
  parent.style.color = "rgb(3, 2, 1)";
  const second = read();
  parent.remove();
  return first.map((css, index) => {
    if (css !== second[index]) return undefined;
    const rgba = parseRgb(css) ?? paint(css);
    return rgba ? { css, rgba } : undefined;
  });
}
