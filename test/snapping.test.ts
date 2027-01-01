import { describe, expect, it } from "vitest";
import { gapGuides, movingEdges, resizeSnapped, snapBox, snapMove, snapResize } from "../src/shared/snapping.ts";

const anchor = { x: 0, y: 0, w: 200, h: 100 };

describe("snapMove", () => {
  it("leaves a box alone when nothing is in reach", () => {
    const result = snapMove({ x: 503.4, y: 790.6, w: 100, h: 100 }, [anchor], 5);
    expect(result).toEqual({ x: 503, y: 791, guides: [] });
  });

  it("leaves a box alone when there are no other boxes", () => {
    expect(snapMove({ x: 12, y: 34, w: 100, h: 100 }, [], 5)).toEqual({ x: 12, y: 34, guides: [] });
  });

  it("snaps a left edge to a left edge and draws a guide through both boxes", () => {
    const result = snapMove({ x: 3, y: 300, w: 120, h: 50 }, [anchor], 5);
    expect(result.x).toBe(0);
    expect(result.y).toBe(300);
    expect(result.guides).toEqual([{ axis: "x", position: 0, start: 0, end: 350 }]);
  });

  it("snaps a left edge to another box's right edge", () => {
    const result = snapMove({ x: 196, y: 300, w: 100, h: 50 }, [anchor], 5);
    expect(result.x).toBe(200);
    expect(result.guides).toEqual([{ axis: "x", position: 200, start: 0, end: 350 }]);
  });

  it("snaps centers together", () => {
    const result = snapMove({ x: 52, y: 300, w: 100, h: 50 }, [anchor], 5);
    expect(result.x).toBe(50);
    expect(result.guides).toEqual([{ axis: "x", position: 100, start: 0, end: 350 }]);
  });

  it("snaps each axis on its own", () => {
    const result = snapMove({ x: 302, y: -3, w: 100, h: 40 }, [anchor], 5);
    expect(result.x).toBe(302);
    expect(result.y).toBe(0);
    expect(result.guides).toEqual([{ axis: "y", position: 0, start: 0, end: 402 }]);
  });

  it("shows every line a box of the same size lines up with", () => {
    const result = snapMove({ x: 2, y: 298, w: 200, h: 100 }, [anchor], 5);
    expect(result.x).toBe(0);
    expect(result.guides.map((guide) => [guide.axis, guide.position])).toEqual([
      ["x", 0],
      ["x", 100],
      ["x", 200],
    ]);
  });

  it("picks the nearest of several candidates", () => {
    const near = { x: 104, y: 500, w: 50, h: 50 };
    const far = { x: 96, y: 800, w: 50, h: 50 };
    const result = snapMove({ x: 101, y: 0, w: 80, h: 80 }, [far, near], 5);
    expect(result.x).toBe(104);
  });

  it("stretches one guide across every box on the same line", () => {
    const below = { x: 0, y: 400, w: 80, h: 60 };
    const result = snapMove({ x: 1, y: 200, w: 60, h: 60 }, [anchor, below], 5);
    expect(result.x).toBe(0);
    expect(result.guides).toEqual([{ axis: "x", position: 0, start: 0, end: 460 }]);
  });

  it("respects the threshold", () => {
    expect(snapMove({ x: 6, y: 300, w: 100, h: 50 }, [anchor], 5).x).toBe(6);
    expect(snapMove({ x: 6, y: 300, w: 100, h: 50 }, [anchor], 10).x).toBe(0);
  });

  it("returns whole numbers when lining up with the middle of an odd-sized box", () => {
    const odd = { x: 0, y: 0, w: 101, h: 101 };
    const result = snapMove({ x: 2, y: 300, w: 100, h: 100 }, [odd], 5);
    expect(Number.isInteger(result.x)).toBe(true);
    expect(Number.isInteger(result.y)).toBe(true);
  });
});

describe("snapResize", () => {
  const frame = { x: 0, y: 300, w: 120, h: 50 };

  it("pulls only the moving edge, so the size changes and the place does not", () => {
    const fromRight = snapResize({ ...frame, w: 197 }, { x: "end" }, [anchor], 5);
    expect(fromRight.rect).toEqual({ x: 0, y: 300, w: 200, h: 50 });
    const fromLeft = snapResize({ ...frame, x: 97, w: 123 }, { x: "start" }, [anchor], 5);
    // The left edge went to the neighbor's center. The right edge stayed at 220.
    expect(fromLeft.rect).toEqual({ x: 100, y: 300, w: 120, h: 50 });
  });

  it("draws a guide through both boxes along the edge that snapped", () => {
    const { guides } = snapResize({ ...frame, w: 197 }, { x: "end" }, [anchor], 5);
    expect(guides).toEqual([{ axis: "x", position: 200, start: 0, end: 350 }]);
  });

  it("leaves edges that are not moving alone, even when they line up", () => {
    // The left edges already line up, but only the bottom edge is moving.
    const { rect, guides } = snapResize({ ...frame, h: 61 }, { y: "end" }, [anchor], 5);
    expect(rect).toEqual({ ...frame, h: 61 });
    expect(guides).toEqual([]);
  });

  it("does nothing with no neighbors or nothing in reach", () => {
    expect(snapResize(frame, { x: "end", y: "end" }, [], 5)).toEqual({ rect: frame, guides: [] });
    expect(snapResize({ ...frame, w: 150 }, { x: "end" }, [anchor], 5).rect.w).toBe(150);
  });
});

describe("snapBox", () => {
  const left = { x: 0, y: 0, w: 100, h: 100 };
  const right = { x: 400, y: 0, w: 100, h: 100 };

  it("lines up like snapMove when an edge is in reach", () => {
    const result = snapBox({ x: 3, y: 300, w: 120, h: 50 }, [anchor], 5);
    expect(result).toMatchObject({ x: 0, y: 300, guides: [{ axis: "x", position: 0, start: 0, end: 350 }] });
  });

  it("drops a box halfway between two neighbors and marks the two equal gaps", () => {
    // The middle of the room between them is x 210 for a box 80 wide. No edge or center is in reach there on x.
    const result = snapBox({ x: 207, y: 13, w: 80, h: 60 }, [left, right], 5);
    expect(result.x).toBe(210);
    expect(result.y).toBe(13);
    expect(result.gaps).toEqual([
      { axis: "x", start: 100, end: 210, at: 43 },
      { axis: "x", start: 290, end: 400, at: 43 },
    ]);
  });

  it("puts a box one more equal step along from two neighbors", () => {
    const first = { x: 0, y: 0, w: 100, h: 100 };
    const second = { x: 140, y: 0, w: 100, h: 100 };
    // 40 apart, so the third goes 40 past the second, at 280.
    const result = snapBox({ x: 283, y: 21, w: 60, h: 60 }, [first, second], 5);
    expect(result.x).toBe(280);
    expect(result.gaps.map((gap) => [gap.start, gap.end])).toEqual([
      [100, 140],
      [240, 280],
    ]);
    // And the same on the other side.
    expect(snapBox({ x: -98, y: 21, w: 60, h: 60 }, [first, second], 5).x).toBe(-100);
  });

  it("spaces boxes down a column the same way", () => {
    const top = { x: 0, y: 0, w: 100, h: 100 };
    const bottom = { x: 0, y: 300, w: 100, h: 100 };
    const result = snapBox({ x: 13, y: 158, w: 60, h: 80 }, [top, bottom], 5);
    expect(result.y).toBe(160);
    expect(result.gaps.map((gap) => [gap.axis, gap.start, gap.end])).toEqual([
      ["y", 100, 160],
      ["y", 240, 300],
    ]);
  });

  it("ignores neighbors the box is not beside", () => {
    // Far below both, so there is no row to space it in.
    expect(snapBox({ x: 207, y: 500, w: 80, h: 60 }, [left, right], 5)).toMatchObject({ x: 207, gaps: [] });
  });

  it("prefers lining up to spacing when both are in reach", () => {
    const above = { x: 212, y: -300, w: 80, h: 60 };
    const result = snapBox({ x: 211, y: 13, w: 80, h: 60 }, [left, right, above], 5);
    expect(result.x).toBe(212);
  });

  it("stays put with nothing in reach", () => {
    expect(snapBox({ x: 150.4, y: 13.6, w: 80, h: 60 }, [left, right], 5)).toEqual({ x: 150, y: 14, guides: [], gaps: [] });
  });
});

describe("gapGuides", () => {
  it("marks nothing for a box whose gaps differ", () => {
    expect(gapGuides({ x: 150, y: 0, w: 80, h: 60 }, [{ x: 0, y: 0, w: 100, h: 100 }, { x: 400, y: 0, w: 100, h: 100 }])).toEqual([]);
  });
});

describe("resizeSnapped", () => {
  const start = { x: 0, y: 300, w: 120, h: 50 };

  it("says which edges each grip moves", () => {
    expect(movingEdges("se")).toEqual({ x: "end", y: "end" });
    expect(movingEdges("w")).toEqual({ x: "start" });
    expect(movingEdges("n")).toEqual({ y: "start" });
  });

  it("pulls the dragged edge onto a neighbor and gives the drag that gets it there", () => {
    const result = resizeSnapped(start, "e", 77, 0, [anchor], 5);
    expect(result.rect).toEqual({ x: 0, y: 300, w: 200, h: 50 });
    expect(result.dx).toBe(80);
    expect(result.guides).toEqual([{ axis: "x", position: 200, start: 0, end: 350 }]);
  });

  it("moves only the dragged edge when the left one snaps", () => {
    const result = resizeSnapped({ x: 90, y: 300, w: 130, h: 50 }, "w", 7, 0, [anchor], 5);
    expect(result.rect).toEqual({ x: 100, y: 300, w: 120, h: 50 });
  });

  it("does not snap while the shape is kept", () => {
    const result = resizeSnapped(start, "se", 77, 0, [anchor], 5, { keepAspect: true });
    expect(result.dx).toBe(77);
    expect(result.guides).toEqual([]);
  });

  it("shows no guide when a size limit stops the edge short of the line", () => {
    const narrow = { x: 150, y: 300, w: 100, h: 50 };
    // The right edge is dragged left toward the neighbor's edge at 200, but the box may not get narrower than 80.
    const result = resizeSnapped(narrow, "e", -48, 0, [anchor], 5, { minW: 80 });
    expect(result.rect.w).toBe(80);
    expect(result.guides).toEqual([]);
  });
});
