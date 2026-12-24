import { describe, expect, it } from "vitest";
import { moved, placeAfterMove } from "../src/shared/order.ts";

describe("placeAfterMove", () => {
  it("is nowhere new for the gaps on both sides of the row itself", () => {
    expect(placeAfterMove(1, 1, 4)).toBeUndefined();
    expect(placeAfterMove(1, 2, 4)).toBeUndefined();
  });

  it("counts the row out of the way when it moves down", () => {
    expect(placeAfterMove(0, 2, 4)).toBe(1);
    expect(placeAfterMove(0, 4, 4)).toBe(3);
    expect(placeAfterMove(3, 0, 4)).toBe(0);
    expect(placeAfterMove(2, 1, 4)).toBe(1);
  });

  it("stays inside the list", () => {
    expect(placeAfterMove(0, 99, 3)).toBe(2);
    expect(placeAfterMove(2, -5, 3)).toBe(0);
  });
});

describe("moved", () => {
  it("puts one at the place it is to have", () => {
    expect(moved(["a", "b", "c", "d"], 0, 2)).toEqual(["a", "b", "c", "d"].toSpliced(0, 1).toSpliced(2, 0, "a"));
    expect(moved(["a", "b", "c", "d"], 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(moved(["a", "b", "c"], 1, 99)).toEqual(["a", "c", "b"]);
  });

  it("leaves the list as it is for a place that is not in it", () => {
    expect(moved(["a", "b"], 5, 0)).toEqual(["a", "b"]);
  });
});
