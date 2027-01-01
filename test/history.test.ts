import { describe, expect, it } from "vitest";
import { History } from "../src/client/app/history.ts";

describe("History", () => {
  it("undoes and redoes", () => {
    const history = new History<string>();
    history.record("a");
    history.record("b");
    expect(history.undo("c")).toBe("b");
    expect(history.undo("b")).toBe("a");
    expect(history.undo("a")).toBeUndefined();
    expect(history.redo("a")).toBe("b");
    expect(history.redo("b")).toBe("c");
    expect(history.canRedo).toBe(false);
  });

  it("forgets what was undone once something new happens", () => {
    const history = new History<string>();
    history.record("a");
    history.undo("b");
    history.record("a");
    expect(history.canRedo).toBe(false);
  });

  it("counts changes with the same key, close together, as one step", () => {
    const history = new History<string>();
    history.record("", "typing", 1000);
    history.record("h", "typing", 1100);
    history.record("he", "typing", 1200);
    expect(history.undo("hel")).toBe("");
    expect(history.canUndo).toBe(false);
  });

  it("starts a new step after a pause, another key, or a seal", () => {
    const history = new History<string>();
    history.record("a", "typing", 1000);
    history.record("b", "typing", 5000);
    history.record("c", "nudge", 5010);
    history.seal();
    history.record("d", "nudge", 5020);
    expect([history.undo("e"), history.undo("d"), history.undo("c"), history.undo("b")]).toEqual(["d", "c", "b", "a"]);
  });

  it("keeps only so many steps", () => {
    const history = new History<number>(3);
    for (let step = 0; step < 10; step += 1) history.record(step);
    expect([history.undo(10), history.undo(9), history.undo(8), history.undo(7)]).toEqual([9, 8, 7, undefined]);
  });
});
