import { describe, expect, it } from "vitest";
import { fitDashes, HEAD_SIZES, headPath, headTrim } from "../src/shared/arrow-look.ts";
import { facingSide, nearestAlong, pointAlong, route, type Place, type RouteOptions } from "../src/shared/connector.ts";
import { endRoom, heightFor, outlinePoint, shapePath, sideMiddle, sideRoom } from "../src/shared/shapes.ts";
import { arrowLine, type Point, type Rect } from "../src/shared/geometry.ts";

const A: Rect = { x: 0, y: 0, w: 100, h: 60 };
const options = (line: RouteOptions["line"], more: Partial<RouteOptions> = {}): RouteOptions => ({ line, gap: 8, stub: 20, radius: 0, ...more });
const corners = (from: Place, to: Place, more: Partial<RouteOptions> = {}): Point[] => route(from, to, options("elbow", more))?.flat ?? [];
/** True when every stretch of a line runs straight across or straight up and down. */
const square = (points: readonly Point[]) => points.every((point, index) => index === 0 || point.x === (points[index - 1] as Point).x || point.y === (points[index - 1] as Point).y);

describe("a straight line", () => {
  it("runs between two boxes exactly as an arrow always has", () => {
    const to: Rect = { x: 300, y: 200, w: 80, h: 80 };
    const was = arrowLine(A, to, 8);
    const now = route({ rect: A }, { rect: to }, options("straight"));
    expect(now?.start).toEqual(was?.start);
    expect(now?.end).toEqual(was?.end);
  });

  it("runs from a box to a point exactly as an arrow always has", () => {
    const was = arrowLine(A, { x: 300, y: 10 }, 8);
    const now = route({ rect: A }, { x: 300, y: 10 }, options("straight"));
    expect(now?.start).toEqual(was?.start);
    expect(now?.end).toEqual(was?.end);
  });

  it("is not drawn from a point inside the box at its other end, or between boxes one over the other", () => {
    expect(route({ x: 50, y: 30 }, { rect: A }, options("straight"))).toBeUndefined();
    expect(route({ rect: A }, { rect: { x: 10, y: 10, w: 100, h: 60 } }, options("straight"))).toBeUndefined();
    expect(route({ x: 5, y: 5 }, { x: 5, y: 5 }, options("straight"))).toBeUndefined();
  });

  it("leaves a fixed side from its middle", () => {
    const line = route({ rect: A, side: "bottom" }, { x: 400, y: 300 }, options("straight"));
    expect(line?.start).toEqual({ x: 50, y: 68 });
    expect(line?.end).toEqual({ x: 400, y: 300 });
  });

  it("stops short of its ends by what is asked, with the points where they were", () => {
    const line = route({ x: 0, y: 0 }, { x: 100, y: 0 }, options("straight", { trimStart: 10, trimEnd: 20 }));
    expect(line?.flat).toEqual([
      { x: 10, y: 0 },
      { x: 80, y: 0 },
    ]);
    expect(line?.end).toEqual({ x: 100, y: 0 });
    expect(line?.endAngle).toBe(0);
    expect(line?.startAngle).toBe(Math.PI);
  });

  it("is cut at the edge of an oval and of a diamond, not at the box around it", () => {
    const box: Rect = { x: 0, y: 0, w: 200, h: 100 };
    const corner = { x: 300, y: 150 };
    const onBox = outlinePoint(box, corner, 0);
    const onOval = outlinePoint(box, corner, 0, "ellipse");
    const onDiamond = outlinePoint(box, corner, 0, "diamond");
    expect(onBox).toEqual({ x: 200, y: 100 });
    expect(((onOval.x - 100) / 100) ** 2 + ((onOval.y - 50) / 50) ** 2).toBeCloseTo(1);
    expect(Math.abs(onDiamond.x - 100) / 100 + Math.abs(onDiamond.y - 50) / 50).toBeCloseTo(1);
  });
});

describe("the side a line leaves a box by", () => {
  it("is the one toward what is beside it, over it or under it", () => {
    expect(facingSide(A, { x: 300, y: 10, w: 50, h: 50 }, true)).toBe("right");
    expect(facingSide(A, { x: -300, y: 10, w: 50, h: 50 }, true)).toBe("left");
    expect(facingSide(A, { x: 20, y: 300, w: 50, h: 50 }, true)).toBe("bottom");
    expect(facingSide(A, { x: 20, y: -300, w: 50, h: 50 }, true)).toBe("top");
  });

  it("off a corner, is up or down for the first box and sideways for the second, so the line turns once", () => {
    const other: Rect = { x: 300, y: 300, w: 50, h: 50 };
    expect(facingSide(A, other, true)).toBe("bottom");
    expect(facingSide(other, A, false)).toBe("left");
    const line = corners({ rect: A }, { rect: other });
    expect(line).toEqual([
      { x: 50, y: 68 },
      { x: 50, y: 325 },
      { x: 292, y: 325 },
    ]);
  });
});

describe("a line in right angles", () => {
  it("between two sides that face each other goes out, across half way, and in", () => {
    const to: Rect = { x: 300, y: 200, w: 100, h: 60 };
    expect(corners({ rect: A, side: "right" }, { rect: to, side: "left" })).toEqual([
      { x: 108, y: 30 },
      { x: 200, y: 30 },
      { x: 200, y: 230 },
      { x: 292, y: 230 },
    ]);
  });

  it("is one straight stretch between two sides level with each other", () => {
    const to: Rect = { x: 300, y: 0, w: 100, h: 60 };
    expect(corners({ rect: A, side: "right" }, { rect: to, side: "left" })).toEqual([
      { x: 108, y: 30 },
      { x: 292, y: 30 },
    ]);
  });

  it("goes around when the side it is going to faces away", () => {
    const to: Rect = { x: -300, y: 200, w: 100, h: 60 };
    const line = corners({ rect: A, side: "right" }, { rect: to, side: "left" });
    expect(square(line)).toBe(true);
    expect(line[0]).toEqual({ x: 108, y: 30 });
    expect(line[1]).toEqual({ x: 128, y: 30 });
    expect(line.at(-2)).toEqual({ x: -328, y: 230 });
    expect(line.at(-1)).toEqual({ x: -308, y: 230 });
    // Between the two boxes, which have room between them.
    expect(line[2]?.y).toBe(130);
  });

  it("goes out past both when its two sides face the same way", () => {
    const to: Rect = { x: 300, y: 200, w: 100, h: 60 };
    expect(corners({ rect: A, side: "right" }, { rect: to, side: "right" })).toEqual([
      { x: 108, y: 30 },
      { x: 428, y: 30 },
      { x: 428, y: 230 },
      { x: 408, y: 230 },
    ]);
  });

  it("turns once between a side and one across from it", () => {
    const to: Rect = { x: 300, y: 200, w: 100, h: 60 };
    expect(corners({ rect: A, side: "right" }, { rect: to, side: "top" })).toEqual([
      { x: 108, y: 30 },
      { x: 350, y: 30 },
      { x: 350, y: 192 },
    ]);
  });

  it("never doubles back over a side, wherever the other end is", () => {
    for (const side of ["top", "right", "bottom", "left"] as const) {
      for (const other of ["top", "right", "bottom", "left"] as const) {
        for (const [x, y] of [
          [300, 200],
          [-300, 200],
          [300, -200],
          [-300, -200],
          [40, 200],
          [300, 10],
        ] as const) {
          const line = corners({ rect: A, side }, { rect: { x, y, w: 100, h: 60 }, side: other });
          expect(square(line), `${side} to ${other} at ${x},${y}`).toBe(true);
          expect(line.length, `${side} to ${other} at ${x},${y}`).toBeGreaterThanOrEqual(2);
          expect(line.length, `${side} to ${other} at ${x},${y}`).toBeLessThanOrEqual(6);
        }
      }
    }
  });

  it("to a point ahead of a side goes out, across and on to it", () => {
    expect(corners({ rect: A, side: "right" }, { x: 308, y: 130 })).toEqual([
      { x: 108, y: 30 },
      { x: 218, y: 30 },
      { x: 218, y: 130 },
      { x: 308, y: 130 },
    ]);
  });

  it("to a point off to one side turns once", () => {
    expect(corners({ rect: A, side: "right" }, { x: 160, y: 300 })).toEqual([
      { x: 108, y: 30 },
      { x: 160, y: 30 },
      { x: 160, y: 300 },
    ]);
  });

  it("between two points goes the long way first", () => {
    expect(corners({ x: 0, y: 0 }, { x: 200, y: 50 })).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 50 },
      { x: 200, y: 50 },
    ]);
    expect(corners({ x: 0, y: 0 }, { x: 50, y: 200 })).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 100 },
      { x: 50, y: 100 },
      { x: 50, y: 200 },
    ]);
  });

  it("runs where a stretch of it was put by hand", () => {
    const to: Rect = { x: 300, y: 200, w: 100, h: 60 };
    expect(corners({ rect: A, side: "right" }, { rect: to, side: "left" }, { bend: { x: 150 } })).toEqual([
      { x: 108, y: 30 },
      { x: 150, y: 30 },
      { x: 150, y: 230 },
      { x: 292, y: 230 },
    ]);
    expect(corners({ rect: A, side: "right" }, { rect: to, side: "left" }, { bend: { y: 400 } })).toEqual([
      { x: 108, y: 30 },
      { x: 128, y: 30 },
      { x: 128, y: 400 },
      { x: 272, y: 400 },
      { x: 272, y: 230 },
      { x: 292, y: 230 },
    ]);
  });

  it("lets a stretch put where it would double back over a side go", () => {
    const to: Rect = { x: 300, y: 200, w: 100, h: 60 };
    const own = corners({ rect: A, side: "right" }, { rect: to, side: "left" });
    expect(corners({ rect: A, side: "right" }, { rect: to, side: "left" }, { bend: { x: 40 } })).toEqual(own);
    expect(corners({ rect: A, side: "right" }, { rect: to, side: "left" }, { bend: { x: 500 } })).toEqual(own);
  });

  it("names the stretches that can be moved, and which way each moves", () => {
    const to: Rect = { x: 300, y: 200, w: 100, h: 60 };
    const line = route({ rect: A, side: "right" }, { rect: to, side: "left" }, options("elbow"));
    expect(line?.runs.map((run) => [run.axis, run.at])).toEqual([
      ["y", { x: 154, y: 30 }],
      ["x", { x: 200, y: 130 }],
      ["y", { x: 246, y: 230 }],
    ]);
  });

  it("rounds its corners without leaving its ends", () => {
    const to: Rect = { x: 300, y: 200, w: 100, h: 60 };
    const line = route({ rect: A, side: "right" }, { rect: to, side: "left" }, options("elbow", { radius: 12 }));
    expect(line?.d).toBe("M108,30 L188,30 Q200,30 200,42 L200,218 Q200,230 212,230 L292,230");
    expect(line?.flat[0]).toEqual({ x: 108, y: 30 });
    expect(line?.flat.at(-1)).toEqual({ x: 292, y: 230 });
    expect(line?.endAngle).toBe(0);
    expect(line?.startAngle).toBe(Math.PI);
  });
});

describe("a curved line", () => {
  it("leaves each side straight out", () => {
    const to: Rect = { x: 300, y: 200, w: 100, h: 60 };
    const line = route({ rect: A, side: "right" }, { rect: to, side: "left" }, options("curved"));
    expect(line?.d.startsWith("M108,30 C")).toBe(true);
    expect(line?.d.endsWith(" 292,230")).toBe(true);
    expect(line?.endAngle).toBeCloseTo(0);
    expect(Math.abs(line?.startAngle ?? 0)).toBeCloseTo(Math.PI);
    // Its second point is straight out from the side it left.
    expect(line?.flat[1]?.y).toBeLessThan(32);
    expect(line?.flat[1]?.x).toBeGreaterThan(108);
  });
});

describe("a place along a line", () => {
  const flat = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
  ];
  it("is found by how far along it is", () => {
    expect(pointAlong(flat, 0.25).at).toEqual({ x: 50, y: 0 });
    expect(pointAlong(flat, 0.75)).toEqual({ at: { x: 100, y: 50 }, angle: Math.PI / 2 });
    expect(pointAlong(flat, 2).at).toEqual({ x: 100, y: 100 });
  });
  it("is found from a point near it", () => {
    expect(nearestAlong(flat, { x: 50, y: 12 })).toEqual({ part: 0.25, distance: 12 });
    expect(nearestAlong(flat, { x: 130, y: 50 })).toEqual({ part: 0.75, distance: 30 });
  });
});

describe("a dashed line", () => {
  it("is stretched to start and end on a dash", () => {
    const [ink, gap] = fitDashes(100, [6, 7]);
    const count = Math.round((100 + 7) / 13);
    expect(count * ink + (count - 1) * gap).toBeCloseTo(100, 0);
    expect(ink / gap).toBeCloseTo(6 / 7, 1);
  });
  it("goes around an outline in whole dashes", () => {
    const [ink, gap] = fitDashes(220, [5, 6], true);
    expect(220 / (ink + gap)).toBeCloseTo(Math.round(220 / (ink + gap)), 1);
  });
  it("is left alone on a line with no length", () => {
    expect(fitDashes(0, [6, 7])).toEqual([6, 7]);
  });
});

describe("what is drawn at an end", () => {
  it("is nothing for none, open for an arrow and filled for the rest", () => {
    const tip = { x: 100, y: 50 };
    expect(headPath("none", tip, 0, "regular")).toBeUndefined();
    expect(headPath("arrow", tip, 0, "regular")?.filled).toBe(false);
    for (const head of ["triangle", "dot", "diamond"] as const) expect(headPath(head, tip, 0, "regular")?.filled, head).toBe(true);
  });
  it("comes to its point at the tip and lies behind it", () => {
    for (const head of ["arrow", "triangle", "dot", "diamond"] as const) {
      const d = headPath(head, { x: 100, y: 50 }, 0, "thick")?.d ?? "";
      // The points it goes through: an arc's two radii are a pair of numbers too, and are not one of them.
      const xs = [...d.replace(/A\S+ 0 1 0 /g, "L").matchAll(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)].map((match) => Number(match[1]));
      expect(Math.max(...xs), head).toBeLessThanOrEqual(100);
      expect(Math.min(...xs), head).toBeGreaterThanOrEqual(100 - HEAD_SIZES.thick[head]);
    }
  });
  it("stops the line behind a filled end, and not behind an open one", () => {
    expect(headTrim("none", "regular")).toBe(0);
    expect(headTrim("arrow", "thick")).toBe(0);
    expect(headTrim("triangle", "regular")).toBeGreaterThan(headTrim("dot", "regular"));
    expect(headTrim("dot", "regular")).toBe(HEAD_SIZES.regular.dot / 2);
  });
});

describe("a shape", () => {
  it("has its sides' middles on its outline", () => {
    const box: Rect = { x: 10, y: 20, w: 200, h: 100 };
    expect(sideMiddle(box, "top")).toEqual({ x: 110, y: 20 });
    expect(sideMiddle(box, "right")).toEqual({ x: 210, y: 70 });
    expect(sideMiddle(box, "left", "parallelogram").x).toBeGreaterThan(10);
    expect(sideMiddle(box, "right", "parallelogram").x).toBeLessThan(210);
  });
  it("is drawn wholly inside its box", () => {
    for (const kind of ["rectangle", "rounded", "ellipse", "diamond", "parallelogram", "cylinder"] as const) {
      const { outline } = shapePath(kind, { w: 160, h: 90 }, 1);
      const numbers = [...outline.matchAll(/-?\d+(\.\d+)?/g)].map((match) => Number(match[0]));
      expect(Math.min(...numbers), kind).toBeGreaterThanOrEqual(0);
      expect(Math.max(...numbers), kind).toBeLessThanOrEqual(160);
      expect(sideRoom(kind, 160) * 2, kind).toBeLessThan(160);
      expect(heightFor(kind, 160, 20), kind).toBeGreaterThan(20);
      // A shape just tall enough for its words leaves them all the room they need.
      const tall = heightFor(kind, 160, 40);
      const room = endRoom(kind, { w: 160, h: tall });
      expect(tall - room.top - room.bottom, kind).toBeGreaterThanOrEqual(39);
    }
  });
});
