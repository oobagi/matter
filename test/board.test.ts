import { describe, expect, it } from "vitest";
import { inPaintedOrder, isBoardId, itemsById, linkedFrame, parseBoard, serializeBoard, slugify, type Board, type Item } from "../src/shared/board.ts";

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

  it("reads an image with no picture as an empty place for one, at a size of its own", () => {
    const { board, problems } = parseBoard(`{ "items": [{ "id": "i", "type": "image", "x": 5, "y": 6 }, { "id": "j", "type": "image", "w": 80, "h": 60 }] }`, "x");
    expect(board.items).toEqual([
      { id: "i", type: "image", x: 5, y: 6, w: 360, h: 240 },
      { id: "j", type: "image", x: 0, y: 0, w: 80, h: 60 },
    ]);
    expect(problems).toEqual([]);
    expect(serializeBoard(board)).toContain(`{ "id": "i", "type": "image", "x": 5, "y": 6, "w": 360, "h": 240 }`);
  });

  it("keeps the name a thing was given, and writes it after its type", () => {
    const { board } = parseBoard(`{ "version": 2, "items": [{ "id": "n", "type": "note", "text": "Hi", "name": " Reminder " }, { "id": "f", "type": "frame", "title": "Home", "name": "Other" }, { "id": "a", "type": "arrow", "from": "n", "to": { "x": 900, "y": 0 }, "name": "Next" }] }`, "x");
    expect(board.items[0]).toMatchObject({ id: "n", name: "Reminder" });
    // A section or a frame goes by its title.
    expect(board.items[1]).not.toHaveProperty("name");
    expect(board.items[2]).toMatchObject({ id: "a", name: "Next" });
    expect(serializeBoard(board)).toContain(`{ "id": "n", "type": "note", "name": "Reminder", "x": 0,`);
  });

  it("skips an item it cannot understand and keeps the rest", () => {
    const { board, problems } = parseBoard(`{ "name": "B", "items": [{ "type": "blob" }, 7, { "type": "component" }, { "id": "n", "type": "note" }] }`, "x");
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

  it("reads a note made before notes sized their words as it was, and a new one at its own size", () => {
    const { board } = parseBoard(`{ "items": [{ "id": "old", "type": "note", "text": "Hi" }, { "id": "new", "type": "note", "size": "auto", "text": "Hi" }, { "id": "kept", "type": "note", "w": 300, "h": 180, "size": "large", "text": "Hi" }] }`, "x");
    expect(board.items).toEqual([
      { id: "old", type: "note", x: 0, y: 0, w: 220, h: 220, color: "yellow", text: "Hi" },
      { id: "new", type: "note", x: 0, y: 0, w: 240, h: 240, color: "yellow", size: "auto", text: "Hi" },
      { id: "kept", type: "note", x: 0, y: 0, w: 300, h: 180, color: "yellow", text: "Hi" },
    ]);
    expect(serializeBoard(board)).toContain(`{ "id": "new", "type": "note", "x": 0, "y": 0, "w": 240, "h": 240, "color": "yellow", "size": "auto", "text": "Hi" }`);
  });

  it("reads a shape, fills in what it leaves out, and writes only what it says", () => {
    const text = `{ "items": [
      { "id": "a", "type": "shape", "text": "Start" },
      { "id": "b", "type": "shape", "shape": "diamond", "x": 10, "y": 20, "w": 200, "h": 120, "fill": "blue", "border": "none", "dashed": true, "size": "large", "align": "left", "text": "Sent?" },
      { "id": "c", "type": "shape", "shape": "star", "fill": "red", "border": "ink", "dashed": "yes", "size": "small", "align": "center", "text": "" }
    ] }`;
    const { board, problems } = parseBoard(text, "x");
    expect(problems).toEqual([]);
    expect(board.items).toEqual([
      { id: "a", type: "shape", shape: "rectangle", x: 0, y: 0, w: 176, h: 112, text: "Start" },
      { id: "b", type: "shape", shape: "diamond", x: 10, y: 20, w: 200, h: 120, fill: "blue", border: "none", dashed: true, size: "large", align: "left", text: "Sent?" },
      { id: "c", type: "shape", shape: "rectangle", x: 0, y: 0, w: 176, h: 112, text: "" },
    ]);
    expect(serializeBoard(board)).toContain(`{ "id": "b", "type": "shape", "shape": "diamond", "x": 10, "y": 20, "w": 200, "h": 120, "fill": "blue", "border": "none", "dashed": true, "size": "large", "align": "left", "text": "Sent?" }`);
    expect(parseBoard(serializeBoard(board), "x").board.items).toEqual(board.items);
  });

  it("reads an arrow from before it had a look exactly as it was written", () => {
    const { board } = parseBoard(`{ "items": [{ "id": "n", "type": "note", "text": "" }, { "id": "m", "type": "note", "text": "" }, { "id": "a", "type": "arrow", "from": "n", "to": "m" }] }`, "x");
    expect(board.items[2]).toEqual({ id: "a", type: "arrow", from: "n", to: "m" });
    expect(serializeBoard(board)).toContain(`{ "id": "a", "type": "arrow", "from": "n", "to": "m" }`);
  });

  it("reads how an arrow runs and looks, an end fixed to a side, and writes them back the same", () => {
    const line = `{ "id": "a", "type": "arrow", "from": { "item": "n", "side": "right" }, "to": "m", "line": "elbow", "bend": { "x": 320 }, "fromHead": "dot", "toHead": "triangle", "color": "blue", "thickness": "thick", "dashed": true, "label": "then", "labelAt": 0.25 }`;
    const { board, problems } = parseBoard(`{ "items": [{ "id": "n", "type": "note", "text": "" }, { "id": "m", "type": "note", "text": "" }, ${line}] }`, "x");
    expect(problems).toEqual([]);
    expect(board.items[2]).toEqual({ id: "a", type: "arrow", from: { item: "n", side: "right" }, to: "m", line: "elbow", bend: { x: 320 }, fromHead: "dot", toHead: "triangle", color: "blue", thickness: "thick", dashed: true, label: "then", labelAt: 0.25 });
    expect(serializeBoard(board)).toContain(line);
  });

  it("takes what an arrow says that it does not know, or that says nothing new, as left out", () => {
    const { board } = parseBoard(
      `{ "items": [{ "id": "n", "type": "note", "text": "" }, { "id": "a", "type": "arrow", "from": "n", "to": { "x": 500, "y": 0 }, "line": "wavy", "bend": { "x": 10 }, "fromHead": "none", "toHead": "arrow", "color": "red", "thickness": "regular", "dashed": false, "labelAt": 0.9 }, { "id": "b", "type": "arrow", "from": "n", "to": { "x": 0, "y": 500 }, "line": "curved", "bend": { "y": 10 }, "toHead": "none", "label": "x", "labelAt": 7 }] }`,
      "x",
    );
    expect(board.items[1]).toEqual({ id: "a", type: "arrow", from: "n", to: { x: 500, y: 0 } });
    // Only an elbow has a bend, and words sit somewhere on the line.
    expect(board.items[2]).toEqual({ id: "b", type: "arrow", from: "n", to: { x: 0, y: 500 }, line: "curved", toHead: "none", label: "x", labelAt: 1 });
  });

  it("throws only for text that is not JSON", () => {
    expect(() => parseBoard("{ nope", "x")).toThrow();
    expect(parseBoard("[]", "x").board.items).toEqual([]);
  });
});

describe("the order of a board", () => {
  const file = (version: string) => `{ ${version}"items": [{ "id": "n1", "type": "note" }, { "id": "a", "type": "arrow", "from": "n1", "to": "n2" }, { "id": "f1", "type": "frame", "title": "One" }, { "id": "s", "type": "section", "title": "S" }, { "id": "n2", "type": "note" }, { "id": "f2", "type": "frame", "title": "Two" }] }`;
  const order = (text: string) => parseBoard(text, "x").board.items.map((item) => item.id);

  it("is the order of the file, which is the order things are painted in", () => {
    expect(order(file('"version": 2, '))).toEqual(["n1", "a", "f1", "s", "n2", "f2"]);
  });

  it("is put the way version 1 painted, for a file from then: sections, frames, the rest, connectors", () => {
    expect(order(file('"version": 1, '))).toEqual(["s", "f1", "f2", "n1", "n2", "a"]);
    // A file that names no version is from then too.
    expect(order(file(""))).toEqual(["s", "f1", "f2", "n1", "n2", "a"]);
  });

  it("is written as it is read, so a board from version 1 is sorted only once", () => {
    const { board } = parseBoard(file('"version": 1, '), "x");
    expect(board.version).toBe(2);
    const text = serializeBoard(board);
    expect(text).toContain('"version": 2');
    expect(order(text)).toEqual(["s", "f1", "f2", "n1", "n2", "a"]);
    // Moved since, it stays where it was put.
    const moved = serializeBoard({ ...board, items: board.items.toReversed() });
    expect(order(moved)).toEqual(["a", "n2", "n1", "f2", "f1", "s"]);
  });

  it("keeps things of one kind in the order they had", () => {
    const notes: Item[] = [
      { id: "b", type: "note", x: 0, y: 0, w: 10, h: 10, color: "yellow", text: "" },
      { id: "a", type: "note", x: 0, y: 0, w: 10, h: 10, color: "yellow", text: "" },
    ];
    expect(inPaintedOrder(notes)).toEqual(notes);
  });
});

describe("serializeBoard", () => {
  const board: Board = {
    version: 2,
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
        '  "version": 2,',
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

  it("writes the board's theme after its name, and a frame's or section's after its title", () => {
    const themed: Board = {
      version: 2,
      name: "Sides",
      theme: "Dark",
      items: [
        { id: "f", type: "frame", x: 0, y: 0, w: 300, h: 200, title: "Light side", theme: "Light" },
        { id: "s", type: "section", x: 400, y: 0, w: 300, h: 200, title: "Same as board", color: "gray" },
        { id: "c", type: "component", x: 10, y: 10, w: 480, h: 160, component: "composer" },
      ],
    };
    const text = serializeBoard(themed);
    expect(text).toBe(
      [
        "{",
        '  "version": 2,',
        '  "name": "Sides",',
        '  "theme": "Dark",',
        '  "items": [',
        '    { "id": "f", "type": "frame", "x": 0, "y": 0, "w": 300, "h": 200, "title": "Light side", "theme": "Light" },',
        '    { "id": "s", "type": "section", "x": 400, "y": 0, "w": 300, "h": 200, "color": "gray", "title": "Same as board" },',
        '    { "id": "c", "type": "component", "x": 10, "y": 10, "w": 480, "h": 160, "component": "composer" }',
        "  ]",
        "}",
        "",
      ].join("\n"),
    );
    const { board: again, problems } = parseBoard(text, "x");
    expect(problems).toEqual([]);
    expect(again).toEqual(themed);
  });

  it("reads no theme from a board, frame or section that names none, or names something that is not text", () => {
    const { board: read } = parseBoard(`{ "theme": 7, "items": [{ "id": "f", "type": "frame", "theme": "" }, { "id": "n", "type": "note", "theme": "Dark" }] }`, "x");
    expect(read.theme).toBeUndefined();
    expect(read.items[0]).not.toHaveProperty("theme");
    expect(read.items[1]).not.toHaveProperty("theme");
  });

  it("writes an empty board", () => {
    expect(serializeBoard({ version: 2, name: "New", items: [] })).toBe('{\n  "version": 2,\n  "name": "New",\n  "items": []\n}\n');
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

describe("pages and what is held", () => {
  const file = `{ "items": [
    { "id": "f", "type": "frame", "title": "Home", "page": true },
    { "id": "s", "type": "component", "parent": "f", "component": "stack", "x": 40, "y": 50, "w": 300, "h": 200 },
    { "id": "b", "type": "component", "parent": " s ", "slot": " footer ", "component": "button" }
  ] }`;

  it("reads a page, and what each component is in", () => {
    const { board, problems } = parseBoard(file, "x");
    expect(problems).toEqual([]);
    expect(board.items[0]).toMatchObject({ id: "f", type: "frame", page: true });
    // Something held is as large as it is drawn there, so a size in the file is dropped.
    expect(board.items[1]).toEqual({ id: "s", type: "component", parent: "f", x: 40, y: 50, component: "stack" });
    expect(board.items[2]).toEqual({ id: "b", type: "component", parent: "s", slot: "footer", x: 0, y: 0, component: "button" });
  });

  it("writes what is held with no place or size, and a page after its title", () => {
    const text = serializeBoard(parseBoard(file, "x").board);
    expect(text).toContain(`"title": "Home", "page": true }`);
    expect(text).toContain(`{ "id": "s", "type": "component", "parent": "f", "component": "stack" }`);
    expect(text).toContain(`{ "id": "b", "type": "component", "parent": "s", "slot": "footer", "component": "button" }`);
    // Written and read again, it is the same file.
    expect(serializeBoard(parseBoard(text, "x").board)).toBe(text);
  });

  it("keeps a frame a frame unless it says it is a page", () => {
    const { board } = parseBoard(`{ "items": [{ "id": "f", "type": "frame", "page": false }, { "id": "g", "type": "frame", "page": "yes" }, { "id": "n", "type": "note", "page": true }] }`, "x");
    for (const item of board.items) expect(item).not.toHaveProperty("page");
  });

  it("only lets a component be in something, and keeps the order they are written in", () => {
    const { board, problems } = parseBoard(`{ "items": [{ "id": "f", "type": "frame", "page": true }, { "id": "n", "type": "note", "parent": "f" }, { "id": "b", "type": "component", "parent": "f", "component": "button" }, { "id": "a", "type": "component", "parent": "f", "component": "button" }] }`, "x");
    expect(problems).toEqual([]);
    expect(board.items[1]).not.toHaveProperty("parent");
    expect(board.items.slice(2).map((item) => item.id)).toEqual(["b", "a"]);
  });

  it("puts on the board what names something that cannot hold it", () => {
    const { board, problems } = parseBoard(
      `{ "items": [
        { "id": "plain", "type": "frame" },
        { "id": "n", "type": "note" },
        { "id": "gone", "type": "component", "parent": "nope", "slot": "side", "x": 5, "y": 6, "component": "button" },
        { "id": "framed", "type": "component", "parent": "plain", "component": "button" },
        { "id": "noted", "type": "component", "parent": "n", "component": "button" }
      ] }`,
      "x",
    );
    expect(board.items[2]).toEqual({ id: "gone", type: "component", x: 5, y: 6, component: "button" });
    expect(board.items[3]).not.toHaveProperty("parent");
    expect(board.items[4]).not.toHaveProperty("parent");
    expect(problems).toEqual([
      `"gone" was put on the board on its own: "nope" is not a page or a component on this board.`,
      `"framed" was put on the board on its own: "plain" is not a page or a component on this board.`,
      `"noted" was put on the board on its own: "n" is not a page or a component on this board.`,
    ]);
  });

  it("puts on the board what is inside itself", () => {
    const { board, problems } = parseBoard(
      `{ "items": [
        { "id": "a", "type": "component", "parent": "b", "component": "stack" },
        { "id": "b", "type": "component", "parent": "a", "component": "stack" },
        { "id": "self", "type": "component", "parent": "self", "component": "stack" },
        { "id": "top", "type": "component", "component": "stack" },
        { "id": "in", "type": "component", "parent": "top", "component": "button" }
      ] }`,
      "x",
    );
    for (const id of ["a", "b", "self"]) expect(board.items.find((item) => item.id === id)).not.toHaveProperty("parent");
    expect(board.items[4]).toMatchObject({ id: "in", parent: "top" });
    expect(problems).toHaveLength(3);
    expect(problems[0]).toBe(`"a" was put on the board on its own: it is inside itself.`);
  });
});

describe("itemsById", () => {
  const note = (id: string, x = 0): Item => ({ id, type: "note", x, y: 0, w: 100, h: 100, color: "yellow", text: id });

  it("is made once for a list, however often it is asked for", () => {
    const items = [note("a"), note("b")];
    const byId = itemsById(items);
    expect(byId.get("b")).toBe(items[1]);
    expect(byId.get("gone")).toBeUndefined();
    expect(itemsById(items)).toBe(byId);
  });

  it("is made again for the list a change leaves, and the one before keeps its own", () => {
    const before = [note("a"), note("b")];
    const first = itemsById(before);
    const after = before.map((item) => (item.id === "b" ? note("b", 40) : item)).concat(note("c"));
    const second = itemsById(after);
    expect(second).not.toBe(first);
    expect(second.get("b")).toBe(after[1]);
    expect(second.get("c")).toBe(after[2]);
    expect(first.get("b")).toBe(before[1]);
    expect(first.has("c")).toBe(false);
  });
});

describe("links", () => {
  const file = `{ "items": [
    { "id": "home", "type": "frame", "title": "Home", "page": true },
    { "id": "next", "type": "frame", "title": "Next" },
    { "id": "go", "type": "component", "parent": "home", "component": "button", "link": " next " },
    { "id": "lost", "type": "component", "component": "button", "link": "gone" },
    { "id": "self", "type": "component", "component": "button", "link": "go" },
    { "id": "plain", "type": "component", "component": "button" }
  ] }`;

  it("reads a link to a frame on the board, and writes it after the values", () => {
    const { board } = parseBoard(file, "x");
    expect(board.items[2]).toMatchObject({ id: "go", link: "next" });
    expect(linkedFrame(board.items, board.items[2])?.title).toBe("Next");
    expect(linkedFrame(board.items, board.items[5])).toBeUndefined();
    expect(serializeBoard(board)).toContain(`{ "id": "go", "type": "component", "parent": "home", "component": "button", "link": "next" }`);
  });

  it("drops a link to anything that is not a frame on the board, and says so", () => {
    const { board, problems } = parseBoard(file, "x");
    expect(board.items[3]).not.toHaveProperty("link");
    expect(board.items[4]).not.toHaveProperty("link");
    expect(problems).toEqual([`The link on "lost" was dropped: "gone" is not a frame on this board.`, `The link on "self" was dropped: "go" is not a frame on this board.`]);
  });
});
