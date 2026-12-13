import { describe, expect, it } from "vitest";
import { snapMove } from "./snapping.ts";

const anchor = { x: 0, y: 0, width: 200, height: 100 };

describe("snapMove", () => {
  it("leaves a frame alone when nothing is in reach", () => {
    const result = snapMove({ x: 503.4, y: 790.6, width: 100, height: 100 }, [anchor], 5);
    expect(result).toEqual({ x: 503, y: 791, guides: [] });
  });

  it("leaves a frame alone when there are no other frames", () => {
    expect(snapMove({ x: 12, y: 34, width: 100, height: 100 }, [], 5)).toEqual({ x: 12, y: 34, guides: [] });
  });

  it("snaps a left edge to a left edge and draws a guide through both frames", () => {
    const result = snapMove({ x: 3, y: 300, width: 120, height: 50 }, [anchor], 5);
    expect(result.x).toBe(0);
    expect(result.y).toBe(300);
    expect(result.guides).toEqual([{ axis: "x", position: 0, start: 0, end: 350 }]);
  });

  it("snaps a left edge to another frame's right edge", () => {
    const result = snapMove({ x: 196, y: 300, width: 100, height: 50 }, [anchor], 5);
    expect(result.x).toBe(200);
    expect(result.guides).toEqual([{ axis: "x", position: 200, start: 0, end: 350 }]);
  });

  it("snaps centers together", () => {
    const result = snapMove({ x: 52, y: 300, width: 100, height: 50 }, [anchor], 5);
    expect(result.x).toBe(50);
    expect(result.guides).toEqual([{ axis: "x", position: 100, start: 0, end: 350 }]);
  });

  it("snaps each axis on its own", () => {
    const result = snapMove({ x: 302, y: -3, width: 100, height: 40 }, [anchor], 5);
    expect(result.x).toBe(302);
    expect(result.y).toBe(0);
    expect(result.guides).toEqual([{ axis: "y", position: 0, start: 0, end: 402 }]);
  });

  it("shows every line a frame of the same size lines up with", () => {
    const result = snapMove({ x: 2, y: 298, width: 200, height: 100 }, [anchor], 5);
    expect(result.x).toBe(0);
    expect(result.guides.map((guide) => [guide.axis, guide.position])).toEqual([
      ["x", 0],
      ["x", 100],
      ["x", 200],
    ]);
  });

  it("picks the nearest of several candidates", () => {
    const near = { x: 104, y: 500, width: 50, height: 50 };
    const far = { x: 96, y: 800, width: 50, height: 50 };
    const result = snapMove({ x: 101, y: 0, width: 80, height: 80 }, [far, near], 5);
    expect(result.x).toBe(104);
  });

  it("stretches one guide across every frame on the same line", () => {
    const below = { x: 0, y: 400, width: 80, height: 60 };
    const result = snapMove({ x: 1, y: 200, width: 60, height: 60 }, [anchor, below], 5);
    expect(result.x).toBe(0);
    expect(result.guides).toEqual([{ axis: "x", position: 0, start: 0, end: 460 }]);
  });

  it("respects the threshold", () => {
    expect(snapMove({ x: 6, y: 300, width: 100, height: 50 }, [anchor], 5).x).toBe(6);
    expect(snapMove({ x: 6, y: 300, width: 100, height: 50 }, [anchor], 10).x).toBe(0);
  });

  it("returns whole numbers when lining up with the middle of an odd-sized frame", () => {
    const odd = { x: 0, y: 0, width: 101, height: 101 };
    const result = snapMove({ x: 2, y: 300, width: 100, height: 100 }, [odd], 5);
    expect(Number.isInteger(result.x)).toBe(true);
    expect(Number.isInteger(result.y)).toBe(true);
  });
});
