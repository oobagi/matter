import { describe, expect, it } from "vitest";
import { arrowEnds, arrowLine, contains, edgePoint, fitCamera, fitScale, intersects, lineTouches, resizeRect, scaleInto, toScreen, toWorld, union, zoomAt } from "../src/shared/geometry.ts";

describe("camera", () => {
  it("goes from screen to world and back", () => {
    const camera = { x: 100, y: 50, z: 2 };
    expect(toWorld(camera, { x: 300, y: 250 })).toEqual({ x: 100, y: 100 });
    expect(toScreen(camera, { x: 100, y: 100 })).toEqual({ x: 300, y: 250 });
  });

  it("zooms around the pointer", () => {
    const camera = { x: 40, y: -20, z: 1 };
    const anchor = { x: 500, y: 300 };
    const before = toWorld(camera, anchor);
    const zoomed = zoomAt(camera, anchor, 2.5);
    expect(zoomed.z).toBe(2.5);
    expect(toWorld(zoomed, anchor).x).toBeCloseTo(before.x);
    expect(toWorld(zoomed, anchor).y).toBeCloseTo(before.y);
  });

  it("stops at the nearest and farthest zoom", () => {
    expect(zoomAt({ x: 0, y: 0, z: 1 }, { x: 0, y: 0 }, 100).z).toBe(4);
    expect(zoomAt({ x: 0, y: 0, z: 1 }, { x: 0, y: 0 }, 0.0001).z).toBe(0.05);
  });

  it("fits a big board and centers it", () => {
    const camera = fitCamera({ x: 0, y: 0, w: 4000, h: 1000 }, { w: 1200, h: 800 }, 100);
    expect(camera.z).toBe(0.25);
    expect(toScreen(camera, { x: 2000, y: 500 })).toEqual({ x: 600, y: 400 });
  });

  it("goes as far out as a very big board needs, down to 1%", () => {
    const phone = { w: 390, h: 700 };
    const wide = { x: -1000, y: 0, w: 13_000, h: 4000 };
    const camera = fitCamera(wide, phone, 0);
    expect(camera.z).toBeCloseTo(0.03);
    expect(toScreen(camera, { x: -1000, y: 0 }).x).toBeCloseTo(0, 0);
    expect(toScreen(camera, { x: 12_000, y: 0 }).x).toBeCloseTo(390, 0);
    expect(fitCamera({ x: 0, y: 0, w: 1_000_000, h: 10 }, phone).z).toBe(0.01);
  });

  it("only zooms in by hand from further out than a zoom by hand goes", () => {
    const camera = { x: 7, y: 9, z: 0.02 };
    const anchor = { x: 100, y: 100 };
    expect(zoomAt(camera, anchor, 0.015).z).toBe(0.02);
    expect(zoomAt(camera, anchor, 0.015).x).toBeCloseTo(camera.x);
    expect(zoomAt(camera, anchor, 0.03).z).toBe(0.03);
    expect(zoomAt({ ...camera, z: 0.06 }, anchor, 0.02).z).toBe(0.05);
  });

  it("never zooms past 100% to fit something small", () => {
    expect(fitCamera({ x: 0, y: 0, w: 100, h: 100 }, { w: 1200, h: 800 }).z).toBe(1);
  });
});

describe("rectangles", () => {
  it("joins, overlaps and holds", () => {
    expect(union([{ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: 5, w: 10, h: 10 }])).toEqual({ x: 0, y: 0, w: 30, h: 15 });
    expect(union([])).toBeUndefined();
    expect(intersects({ x: 0, y: 0, w: 10, h: 10 }, { x: 9, y: 9, w: 5, h: 5 })).toBe(true);
    expect(intersects({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 5, h: 5 })).toBe(false);
    expect(contains({ x: 0, y: 0, w: 100, h: 100 }, { x: 10, y: 10, w: 90, h: 90 })).toBe(true);
    expect(contains({ x: 0, y: 0, w: 100, h: 100 }, { x: 10, y: 10, w: 91, h: 90 })).toBe(false);
  });

  it("resizes from a corner and keeps the opposite corner still", () => {
    const rect = { x: 100, y: 100, w: 200, h: 100 };
    expect(resizeRect(rect, "se", 50, 20)).toEqual({ x: 100, y: 100, w: 250, h: 120 });
    expect(resizeRect(rect, "nw", 50, 20)).toEqual({ x: 150, y: 120, w: 150, h: 80 });
    expect(resizeRect(rect, "e", 50, 999)).toEqual({ x: 100, y: 100, w: 250, h: 100 });
  });

  it("stops at the smallest size without moving the far side", () => {
    expect(resizeRect({ x: 100, y: 100, w: 200, h: 100 }, "nw", 500, 500, { minW: 40, minH: 30 })).toEqual({ x: 260, y: 170, w: 40, h: 30 });
  });

  it("keeps a picture's shape", () => {
    const next = resizeRect({ x: 0, y: 0, w: 200, h: 100 }, "se", 100, 0, { keepAspect: true });
    expect(next).toEqual({ x: 0, y: 0, w: 300, h: 150 });
    const small = resizeRect({ x: 0, y: 0, w: 200, h: 100 }, "se", -500, -500, { keepAspect: true, minW: 20, minH: 20 });
    expect(small.w / small.h).toBeCloseTo(2);
    expect(small.h).toBe(20);
  });

  it("scales an item along with its group", () => {
    const from = { x: 0, y: 0, w: 100, h: 100 };
    const to = { x: 0, y: 0, w: 200, h: 200 };
    expect(scaleInto({ x: 50, y: 50, w: 20, h: 10 }, from, to)).toEqual({ x: 100, y: 100, w: 40, h: 20 });
  });
});

describe("arrows", () => {
  it("leaves a box where the line to the target crosses its edge", () => {
    expect(edgePoint({ x: 0, y: 0, w: 100, h: 100 }, { x: 500, y: 50 })).toEqual({ x: 100, y: 50 });
    expect(edgePoint({ x: 0, y: 0, w: 100, h: 100 }, { x: 50, y: -500 }, 10)).toEqual({ x: 50, y: -10 });
  });

  it("runs between two boxes and gives up when they overlap", () => {
    const ends = arrowEnds({ x: 0, y: 0, w: 100, h: 100 }, { x: 300, y: 0, w: 100, h: 100 }, 5);
    expect(ends).toEqual({ start: { x: 105, y: 50 }, end: { x: 295, y: 50 } });
    expect(arrowEnds({ x: 0, y: 0, w: 100, h: 100 }, { x: 50, y: 0, w: 100, h: 100 }, 5)).toBeUndefined();
  });
});

describe("arrows with loose ends", () => {
  const box = { x: 0, y: 0, w: 100, h: 100 };

  it("joins two points as they are", () => {
    expect(arrowLine({ x: 10, y: 20 }, { x: 300, y: 40 })).toEqual({ start: { x: 10, y: 20 }, end: { x: 300, y: 40 } });
  });

  it("stops at the edge of a box and reaches a point", () => {
    expect(arrowLine(box, { x: 300, y: 50 }, 5)).toEqual({ start: { x: 105, y: 50 }, end: { x: 300, y: 50 } });
    expect(arrowLine({ x: 300, y: 50 }, box, 5)).toEqual({ start: { x: 300, y: 50 }, end: { x: 105, y: 50 } });
  });

  it("joins two boxes edge to edge", () => {
    expect(arrowLine(box, { x: 300, y: 0, w: 100, h: 100 }, 5)).toEqual({ start: { x: 105, y: 50 }, end: { x: 295, y: 50 } });
  });

  it("draws nothing for a point inside the box at the other end, or two points in one place", () => {
    expect(arrowLine(box, { x: 50, y: 50 })).toBeUndefined();
    expect(arrowLine({ x: 102, y: 50 }, box, 5)).toBeUndefined();
    expect(arrowLine({ x: 7, y: 7 }, { x: 7, y: 7 })).toBeUndefined();
  });
});

describe("lineTouches", () => {
  const area = { x: 0, y: 0, w: 100, h: 100 };

  it("is true for a line that starts, ends or passes inside", () => {
    expect(lineTouches(area, { x: 50, y: 50 }, { x: 500, y: 500 })).toBe(true);
    expect(lineTouches(area, { x: -50, y: 50 }, { x: 150, y: 50 })).toBe(true);
    expect(lineTouches(area, { x: -20, y: 60 }, { x: 60, y: -20 })).toBe(true);
  });

  it("is false for a line that passes by", () => {
    expect(lineTouches(area, { x: -50, y: -10 }, { x: 150, y: -10 })).toBe(false);
    expect(lineTouches(area, { x: 120, y: 0 }, { x: 200, y: 300 })).toBe(false);
  });
});

describe("fitScale", () => {
  it("shrinks by the side that needs it most", () => {
    expect(fitScale({ w: 400, h: 100 }, { w: 100, h: 60 })).toBe(0.25);
    expect(fitScale({ w: 100, h: 300 }, { w: 100, h: 60 })).toBe(0.2);
  });

  it("never enlarges what already fits", () => {
    expect(fitScale({ w: 40, h: 20 }, { w: 100, h: 60 })).toBe(1);
  });

  it("leaves a thing with no size alone, and gives nothing a box with no room", () => {
    expect(fitScale({ w: 0, h: 20 }, { w: 100, h: 60 })).toBe(1);
    expect(fitScale({ w: 40, h: 20 }, { w: -16, h: 60 })).toBe(0);
  });
});
