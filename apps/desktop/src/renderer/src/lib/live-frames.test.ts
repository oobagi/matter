import { describe, expect, it } from "vitest";
import { selectLiveFrames } from "./live-frames.ts";

const box = (id: string, x: number, y = 0) => ({ id, x, y, width: 100, height: 100 });
const view = { x: 0, y: 0, width: 400, height: 400 };

describe("selectLiveFrames", () => {
  it("picks frames on screen, nearest the center first", () => {
    const frames = [box("far", 5000), box("edge", 0), box("center", 150, 150)];
    expect(selectLiveFrames(frames, view, [])).toEqual(["center", "edge"]);
  });

  it("includes frames just past the edge", () => {
    expect(selectLiveFrames([box("near", 450)], view, [])).toEqual(["near"]);
    expect(selectLiveFrames([box("beyond", 600)], view, [])).toEqual([]);
  });

  it("respects the limit", () => {
    const frames = [box("a", 0), box("b", 100), box("c", 200), box("d", 300)];
    expect(selectLiveFrames(frames, view, [], 2)).toHaveLength(2);
  });

  it("keeps recently live frames while there is room", () => {
    const frames = [box("here", 150, 150), box("recent", 5000), box("older", 9000)];
    expect(selectLiveFrames(frames, view, ["recent", "older"], 2)).toEqual(["here", "recent"]);
  });

  it("drops remembered frames that no longer exist", () => {
    expect(selectLiveFrames([box("here", 150, 150)], view, ["deleted"])).toEqual(["here"]);
  });
});
