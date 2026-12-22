import { describe, expect, it } from "vitest";
import { isBoardId, parseBoard, serializeBoard, slugify, type Board } from "../src/shared/board.ts";

describe("parseBoard", () => {
  it("fills in what a hand-written item leaves out", () => {
    const { board, problems } = parseBoard(`{ "items": [{ "id": "a", "type": "note", "text": "Hi" }] }`, "Fallback");
    expect(problems).toEqual([]);
    expect(board.name).toBe("Fallback");
    expect(board.items).toEqual([{ id: "a", type: "note", x: 0, y: 0, w: 220, h: 220, color: "yellow", text: "Hi" }]);
  });

  it("leaves out a size that the item works out itself", () => {
    const { board } = parseBoard(`{ "items": [{ "id": "t", "type": "text", "text": "Hi" }, { "id": "c", "type": "component", "component": "button" }, { "id": "i", "type": "image", "src": "assets/a.png" }] }`, "x");
    expect(board.items[0]).toEqual({ id: "t", type: "text", x: 0, y: 0, size: "medium", text: "Hi" });
    expect(board.items[1]).toEqual({ id: "c", type: "component", x: 0, y: 0, component: "button" });
    expect(board.items[2]).toEqual({ id: "i", type: "image", x: 0, y: 0, src: "assets/a.png" });
  });

  it("skips an item it cannot understand and keeps the rest", () => {
    const { board, problems } = parseBoard(`{ "name": "B", "items": [{ "type": "blob" }, 7, { "type": "image" }, { "id": "n", "type": "note" }] }`, "x");
    expect(board.items.map((item) => item.id)).toEqual(["n"]);
    expect(problems).toHaveLength(3);
  });

  it("gives an id to an item without one, and a new id to a repeat", () => {
    const { board, problems } = parseBoard(`{ "items": [{ "type": "note" }, { "id": "a", "type": "note" }, { "id": "a", "type": "text" }] }`, "x");
    const ids = board.items.map((item) => item.id);
    expect(new Set(ids).size).toBe(3);
    expect(ids[0]).toMatch(/^note-/);
    expect(ids[2]).toMatch(/^text-/);
    expect(problems).toHaveLength(1);
  });

  it("drops an arrow whose ends are missing", () => {
    const { board, problems } = parseBoard(`{ "items": [{ "id": "a", "type": "note" }, { "id": "b", "type": "note" }, { "id": "ok", "type": "arrow", "from": "a", "to": "b" }, { "id": "bad", "type": "arrow", "from": "a", "to": "gone" }, { "id": "self", "type": "arrow", "from": "a", "to": "a" }] }`, "x");
    expect(board.items.filter((item) => item.type === "arrow").map((item) => item.id)).toEqual(["ok"]);
    expect(problems).toHaveLength(2);
  });

  it("reads an arrow end left at a point, and writes it back the same", () => {
    const text = `{ "items": [{ "id": "a", "type": "note" }, { "id": "loose", "type": "arrow", "from": { "x": 10.004, "y": -20 }, "to": "a" }, { "id": "free", "type": "arrow", "from": { "x": 0, "y": 0 }, "to": { "x": 300, "y": 40 } }] }`;
    const { board, problems } = parseBoard(text, "x");
    expect(problems).toEqual([]);
    expect(board.items[1]).toEqual({ id: "loose", type: "arrow", from: { x: 10, y: -20 }, to: "a" });
    expect(board.items[2]).toEqual({ id: "free", type: "arrow", from: { x: 0, y: 0 }, to: { x: 300, y: 40 } });
    const written = serializeBoard(board);
    expect(written).toContain('{ "id": "loose", "type": "arrow", "from": { "x": 10, "y": -20 }, "to": "a" }');
    expect(parseBoard(written, "x").board).toEqual(board);
  });

  it("drops an arrow with an end that is neither an item nor a point, or with both ends in one place", () => {
    const { board, problems } = parseBoard(`{ "items": [{ "id": "half", "type": "arrow", "from": { "x": 1 }, "to": { "x": 5, "y": 5 } }, { "id": "none", "type": "arrow", "from": 7, "to": { "x": 5, "y": 5 } }, { "id": "dot", "type": "arrow", "from": { "x": 5, "y": 5 }, "to": { "x": 5, "y": 5 } }] }`, "x");
    expect(board.items).toEqual([]);
    expect(problems).toHaveLength(3);
  });

  it("falls back to a color and a size it knows", () => {
    const { board } = parseBoard(`{ "items": [{ "id": "a", "type": "note", "color": "teal", "w": -4 }, { "id": "t", "type": "text", "size": "giant" }] }`, "x");
    expect(board.items[0]).toMatchObject({ color: "yellow", w: 220 });
    expect(board.items[1]).toMatchObject({ size: "medium" });
  });

  it("throws only for text that is not JSON", () => {
    expect(() => parseBoard("{ nope", "x")).toThrow();
    expect(parseBoard("[]", "x").board.items).toEqual([]);
  });
});

describe("serializeBoard", () => {
  const board: Board = {
    version: 1,
    name: "Inbox",
    items: [
      { id: "n", type: "note", x: 10, y: 20, w: 220, h: 220, color: "blue", text: 'Say "hi"\nTwice' },
      { id: "c", type: "component", x: 0, y: 0, component: "button", values: { label: "Send", busy: true } },
      { id: "a", type: "arrow", from: "n", to: "c" },
    ],
  };

  it("writes one item per line with keys in a fixed order", () => {
    expect(serializeBoard(board)).toBe(
      [
        "{",
        '  "version": 1,',
        '  "name": "Inbox",',
        '  "items": [',
        '    { "id": "n", "type": "note", "x": 10, "y": 20, "w": 220, "h": 220, "color": "blue", "text": "Say \\"hi\\"\\nTwice" },',
        '    { "id": "c", "type": "component", "x": 0, "y": 0, "component": "button", "values": { "label": "Send", "busy": true } },',
        '    { "id": "a", "type": "arrow", "from": "n", "to": "c" }',
        "  ]",
        "}",
        "",
      ].join("\n"),
    );
  });

  it("reads back what it wrote", () => {
    const { board: again, problems } = parseBoard(serializeBoard(board), "x");
    expect(problems).toEqual([]);
    expect(again).toEqual(board);
    expect(serializeBoard(again)).toBe(serializeBoard(board));
  });

  it("writes an empty board", () => {
    expect(serializeBoard({ version: 1, name: "New", items: [] })).toBe('{\n  "version": 1,\n  "name": "New",\n  "items": []\n}\n');
  });
});

describe("names", () => {
  it("makes a file name from a board name", () => {
    expect(slugify("Inbox AI draft")).toBe("inbox-ai-draft");
    expect(slugify("  Café & Crème!  ")).toBe("cafe-creme");
    expect(slugify("???")).toBe("board");
  });

  it("knows a board id from a path", () => {
    expect(isBoardId("inbox-ai-draft")).toBe(true);
    expect(isBoardId("../secrets")).toBe(false);
    expect(isBoardId("")).toBe(false);
  });
});
