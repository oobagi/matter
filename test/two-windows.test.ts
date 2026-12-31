import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, WINDOW_ID } from "../src/client/app/api.ts";
import { beginGesture, catchUp, change, endGesture, onServerEvent, saveNow } from "../src/client/app/board.ts";
import { get, set } from "../src/client/app/store.ts";
import { parseBoard, serializeBoard, type Item } from "../src/shared/board.ts";

const note = (id: string, text = ""): Item => ({ id, type: "note", x: 0, y: 0, w: 100, h: 100, color: "yellow", text });
const text = (...items: Item[]) => serializeBoard({ version: 2, name: "Plan", items });
const ids = () => get().items.map((item) => item.id);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** What the board's file holds, on the server. */
let file = "";
const read = vi.spyOn(api, "read").mockImplementation(async () => file);
const write = vi.spyOn(api, "write").mockImplementation(async (_id, next) => {
  file = next;
  return new Response();
});
/** Another window saves the board, and this one is told. */
const saveElsewhere = (next: string) => {
  file = next;
  onServerEvent({ type: "saved", id: "plan", by: "another" });
};

describe("a board open in two windows", () => {
  beforeEach(async () => {
    await saveNow();
    file = text(note("a"));
    set({ boardId: "plan", name: "Plan", items: [note("a")], selection: [] });
    onServerEvent({ type: "board", id: "plan", text: file });
    read.mockClear();
    write.mockClear();
  });

  it("shows what the other one saved, and keeps the selection and the view", async () => {
    const camera = { x: 5, y: 6, z: 0.5 };
    set({ selection: ["a"], camera });
    saveElsewhere(text(note("a"), note("b")));
    await settle();
    expect(ids()).toEqual(["a", "b"]);
    expect(get().selection).toEqual(["a"]);
    expect(get().camera).toBe(camera);
    await saveNow();
    expect(write).not.toHaveBeenCalled();
  });

  it("does not read what it saved itself, or another board", async () => {
    onServerEvent({ type: "saved", id: "plan", by: WINDOW_ID });
    onServerEvent({ type: "saved", id: "other", by: "another" });
    await settle();
    expect(read).not.toHaveBeenCalled();
  });

  it("keeps a change of its own that is not saved yet", async () => {
    change((items) => [...items, note("mine")]);
    saveElsewhere(text(note("a"), note("theirs")));
    await settle();
    expect(ids()).toEqual(["a", "mine"]);
    await saveNow();
    await settle();
    expect(ids()).toEqual(["a", "mine"]);
    expect(parseBoard(file, "").board.items.map((item) => item.id)).toEqual(["a", "mine"]);
  });

  it("keeps a change made while the board was being read", async () => {
    saveElsewhere(text(note("a"), note("theirs")));
    change((items) => [...items, note("mine")]);
    await settle();
    expect(ids()).toEqual(["a", "mine"]);
    await saveNow();
  });

  it("reads after its own save when the other one's came last", async () => {
    change((items) => [...items, note("mine")]);
    write.mockImplementationOnce(async () => {
      // The other window saves over it before this one hears back.
      saveElsewhere(text(note("a"), note("theirs")));
      return new Response();
    });
    await saveNow();
    await settle();
    expect(ids()).toEqual(["a", "theirs"]);
  });

  it("waits for a drag to end", async () => {
    beginGesture();
    saveElsewhere(text(note("a"), note("b")));
    await settle();
    expect(ids()).toEqual(["a"]);
    endGesture();
    await settle();
    expect(ids()).toEqual(["a", "b"]);
  });

  it("reads the board when the stream opens again", async () => {
    file = text(note("a"), note("while-asleep"));
    await catchUp();
    expect(ids()).toEqual(["a", "while-asleep"]);
  });
});
