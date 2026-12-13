import { describe, expect, it } from "vitest";
import {
  boundsOf,
  contains,
  fitRect,
  intersects,
  MAX_ZOOM,
  MIN_ZOOM,
  nextZoomStop,
  screenToWorld,
  visibleRect,
  wheelZoom,
  zoomAt,
} from "./camera.ts";

describe("zoomAt", () => {
  it("keeps the world point under the cursor fixed", () => {
    const camera = { x: 40, y: -20, zoom: 0.5 };
    const cursor = { x: 300, y: 200 };
    const before = screenToWorld(camera, cursor);
    const after = screenToWorld(zoomAt(camera, cursor, 2), cursor);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("clamps to the zoom range", () => {
    expect(zoomAt({ x: 0, y: 0, zoom: 1 }, { x: 0, y: 0 }, 1000).zoom).toBe(MAX_ZOOM);
    expect(zoomAt({ x: 0, y: 0, zoom: 1 }, { x: 0, y: 0 }, 0).zoom).toBe(MIN_ZOOM);
  });
});

describe("wheelZoom", () => {
  it("zooms in when scrolling up and out when scrolling down", () => {
    expect(wheelZoom(1, -10)).toBeGreaterThan(1);
    expect(wheelZoom(1, 10)).toBeLessThan(1);
  });

  it("is reversible", () => {
    expect(wheelZoom(wheelZoom(0.7, 25), -25)).toBeCloseTo(0.7);
  });
});

describe("nextZoomStop", () => {
  it("steps through the stops", () => {
    expect(nextZoomStop(1, 1)).toBe(2);
    expect(nextZoomStop(1, -1)).toBe(0.5);
    expect(nextZoomStop(0.6, 1)).toBe(1);
    expect(nextZoomStop(0.6, -1)).toBe(0.5);
  });

  it("stops at the ends", () => {
    expect(nextZoomStop(MAX_ZOOM, 1)).toBe(MAX_ZOOM);
    expect(nextZoomStop(MIN_ZOOM, -1)).toBe(MIN_ZOOM);
  });
});

describe("fitRect", () => {
  it("centers the rectangle and never zooms past the maximum", () => {
    const camera = fitRect({ x: 100, y: 100, width: 200, height: 100 }, { width: 1000, height: 800 });
    expect(camera.zoom).toBe(1);
    const visible = visibleRect(camera, { width: 1000, height: 800 });
    expect(visible.x + visible.width / 2).toBeCloseTo(200);
    expect(visible.y + visible.height / 2).toBeCloseTo(150);
  });

  it("zooms out to show something larger than the viewport", () => {
    const rect = { x: 0, y: 0, width: 4000, height: 1000 };
    const viewport = { width: 1000, height: 800 };
    const camera = fitRect(rect, viewport, { padding: 100 });
    expect(camera.zoom).toBeCloseTo(0.2);
    expect(contains(visibleRect(camera, viewport), rect)).toBe(true);
  });
});

describe("rect helpers", () => {
  it("finds the bounds of several rectangles", () => {
    expect(
      boundsOf([
        { x: 0, y: 0, width: 10, height: 10 },
        { x: -5, y: 20, width: 10, height: 10 },
      ]),
    ).toEqual({ x: -5, y: 0, width: 15, height: 30 });
    expect(boundsOf([])).toBeUndefined();
  });

  it("tests overlap, not just touching edges", () => {
    const a = { x: 0, y: 0, width: 10, height: 10 };
    expect(intersects(a, { x: 5, y: 5, width: 10, height: 10 })).toBe(true);
    expect(intersects(a, { x: 10, y: 0, width: 10, height: 10 })).toBe(false);
  });
});
