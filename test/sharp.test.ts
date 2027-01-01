import { describe, expect, it } from "vitest";
import { levelFor, nextLevel } from "../src/client/canvas/sharp.ts";

describe("the level a board is laid out at", () => {
  it("is 1 up to 100%, and the next whole number above that, up to 4", () => {
    expect([0.05, 0.5, 1].map(levelFor)).toEqual([1, 1, 1]);
    expect([1.01, 1.5, 2].map(levelFor)).toEqual([2, 2, 2]);
    expect([2.01, 3].map(levelFor)).toEqual([3, 3]);
    expect([3.01, 4].map(levelFor)).toEqual([4, 4]);
  });

  it("is what the zoom calls for once the zoom rests", () => {
    expect(nextLevel(1, 2.5, true)).toBe(3);
    expect(nextLevel(4, 0.8, true)).toBe(1);
    expect(nextLevel(2, 2, true)).toBe(2);
  });

  it("never goes up while the zoom is under way", () => {
    expect(nextLevel(1, 3.7, false)).toBe(1);
    expect(nextLevel(2, 3.7, false)).toBe(2);
  });

  it("goes down under way only once the board is more than twice too large", () => {
    expect(nextLevel(4, 2.2, false)).toBe(4);
    expect(nextLevel(4, 1.9, false)).toBe(2);
    expect(nextLevel(3, 1.6, false)).toBe(3);
    expect(nextLevel(3, 1.4, false)).toBe(2);
    expect(nextLevel(2, 1.2, false)).toBe(2);
    expect(nextLevel(2, 0.9, false)).toBe(1);
  });
});
