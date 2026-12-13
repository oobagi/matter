import type { Camera, Size } from "./camera.ts";

/**
 * The dot grid behind the canvas.
 *
 * Dots sit on world coordinates, so they move with the canvas when it pans.
 * Their spacing is always a power of two in world units. As the canvas zooms
 * out the dots would crowd together, so every other one fades away; zooming in
 * fades new ones in between. The dots themselves stay the same size on screen.
 */

/** The closest two dots may get on screen, in pixels, before the grid thins out. */
export const MIN_DOT_GAP = 12;
/** The share of the gap range over which a new level of dots fades in. */
const FADE_RANGE = 0.5;
/** Dot radius in screen pixels. */
const DOT_RADIUS = 1;

export interface DotLevel {
  /** Distance between dots, in world units. */
  spacing: number;
  /** 0 to 1. */
  opacity: number;
}

/**
 * The two levels of dots to draw at a zoom level.
 *
 * The coarse level is always fully visible. The fine level has twice as many
 * dots per row and fades in as there is room for it. Every coarse dot is also
 * a fine dot, so the fine level only needs to draw the ones in between.
 */
export function dotLevels(zoom: number): { fine: DotLevel; coarse: DotLevel } {
  // The smallest power of two whose dots are at least MIN_DOT_GAP apart on
  // screen. Never finer than one world unit, which is one pixel of a frame.
  const exponent = Math.max(0, Math.ceil(Math.log2(MIN_DOT_GAP / zoom)));
  const spacing = 2 ** exponent;
  const gap = spacing * zoom;
  const opacity = Math.min(1, Math.max(0, (gap - MIN_DOT_GAP) / (MIN_DOT_GAP * FADE_RANGE)));
  return { fine: { spacing, opacity }, coarse: { spacing: spacing * 2, opacity: 1 } };
}

/**
 * The grid lines that fall inside a stretch of screen.
 *
 * `origin` is where world zero sits on screen, `step` the distance between
 * lines on screen, and `length` the size of the screen along this axis.
 * `margin` widens the stretch so dots half off the edge are still drawn.
 */
export function gridRange(origin: number, step: number, length: number, margin = 0): { first: number; last: number } {
  // Adding zero turns a negative zero into a plain one.
  return {
    first: Math.ceil((-margin - origin) / step) + 0,
    last: Math.floor((length + margin - origin) / step) + 0,
  };
}

export function drawDotGrid(
  context: CanvasRenderingContext2D,
  camera: Camera,
  size: Size,
  pixelRatio: number,
  color: string,
): void {
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, size.width, size.height);
  context.fillStyle = color;

  // The same whole-pixel offset the world layer uses, so dots and frames move together.
  const originX = Math.round(camera.x);
  const originY = Math.round(camera.y);
  // Dots land on whole device pixels so they all look alike.
  const snap = (value: number) => Math.round(value * pixelRatio) / pixelRatio;

  const plot = (level: DotLevel, skipEven: boolean) => {
    if (level.opacity <= 0) return;
    const step = level.spacing * camera.zoom;
    const columns = gridRange(originX, step, size.width, DOT_RADIUS);
    const rows = gridRange(originY, step, size.height, DOT_RADIUS);
    context.globalAlpha = level.opacity;
    context.beginPath();
    for (let row = rows.first; row <= rows.last; row++) {
      const y = snap(originY + row * step);
      for (let column = columns.first; column <= columns.last; column++) {
        if (skipEven && row % 2 === 0 && column % 2 === 0) continue;
        const x = snap(originX + column * step);
        context.moveTo(x + DOT_RADIUS, y);
        context.arc(x, y, DOT_RADIUS, 0, Math.PI * 2);
      }
    }
    context.fill();
  };

  const { fine, coarse } = dotLevels(camera.zoom);
  // Fine dots that share a spot with a coarse dot are left to the coarse pass,
  // so no dot is drawn twice.
  plot(fine, true);
  plot(coarse, false);
  context.globalAlpha = 1;
}
