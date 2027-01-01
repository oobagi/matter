import { describe, expect, it } from "vitest";
import { SHORTCUT_COLUMNS, SHORTCUTS, shortcutsIn } from "../src/client/app/shortcut-list.ts";
import { capPoint, spreadCaps } from "../src/client/ui/keycaps.ts";
import { capLabel, capShows, heldKeys, MODIFIERS, shortcutLabel } from "../src/shared/platform.ts";

const none = { metaKey: false, ctrlKey: false, altKey: false, shiftKey: false };

describe("shortcutLabel", () => {
  it("writes a chord the way a Mac shows it, with Option first and Command last", () => {
    expect(shortcutLabel("mod+shift+z", true)).toBe("⇧⌘Z");
    expect(shortcutLabel("alt+shift+x", true)).toBe("⌥⇧X");
    expect(shortcutLabel("mod+\\", true)).toBe("⌘\\");
    expect(shortcutLabel("v", true)).toBe("V");
  });

  it("writes it in words off a Mac", () => {
    expect(shortcutLabel("mod+shift+z", false)).toBe("Ctrl+Shift+Z");
    expect(shortcutLabel("alt+shift+x", false)).toBe("Alt+Shift+X");
    expect(shortcutLabel("?", false)).toBe("?");
  });

  it("writes the keys that have a sign or a word of their own", () => {
    expect(shortcutLabel("alt+enter", true)).toBe("⌥↵");
    expect(shortcutLabel("alt+enter", false)).toBe("Alt+Enter");
    expect(shortcutLabel("alt+shift+delete", true)).toBe("⌥⇧⌫");
    expect(shortcutLabel("delete", false)).toBe("Del");
    expect(shortcutLabel("escape", true)).toBe("Esc");
    expect(shortcutLabel("alt+up", true)).toBe("⌥↑");
    expect(shortcutLabel("alt+shift+down", false)).toBe("Alt+Shift+↓");
  });

  it("writes a run of keys with the word to, and never with a dash", () => {
    expect(shortcutLabel("alt+1..8", true)).toBe("⌥1 to 8");
    expect(shortcutLabel("alt+shift+1..9", false)).toBe("Alt+Shift+1 to 9");
  });

  it("writes what is done with the pointer as a word", () => {
    expect(shortcutLabel("shift+drag", true)).toBe("⇧Drag");
    expect(shortcutLabel("space+drag", true)).toBe("Space Drag");
    expect(shortcutLabel("double-click", false)).toBe("Double-click");
  });
});

describe("heldKeys", () => {
  it("names Option, and Command on a Mac, with Shift after it", () => {
    expect(heldKeys({ ...none, altKey: true }, true)).toEqual(["alt"]);
    expect(heldKeys({ ...none, metaKey: true }, true)).toEqual(["mod"]);
    expect(heldKeys({ ...none, altKey: true, shiftKey: true }, true)).toEqual(["alt", "shift"]);
    expect(heldKeys({ ...none, metaKey: true, shiftKey: true }, true)).toEqual(["mod", "shift"]);
  });

  it("takes Control for Command off a Mac", () => {
    expect(heldKeys({ ...none, ctrlKey: true }, false)).toEqual(["mod"]);
    expect(heldKeys({ ...none, metaKey: true }, false)).toEqual([]);
  });

  it("names nothing for Shift alone, for Control on a Mac, or for the two that make AltGr", () => {
    expect(heldKeys({ ...none, shiftKey: true }, true)).toEqual([]);
    expect(heldKeys({ ...none, ctrlKey: true }, true)).toEqual([]);
    expect(heldKeys({ ...none, ctrlKey: true, altKey: true }, true)).toEqual([]);
    expect(heldKeys({ ...none, ctrlKey: true, altKey: true }, false)).toEqual([]);
    expect(heldKeys({ ...none, metaKey: true, altKey: true }, true)).toEqual([]);
    expect(heldKeys(none, true)).toEqual([]);
  });
});

describe("capShows", () => {
  it("shows with Option every key that has Option in it, with Shift or without, and every plain key", () => {
    for (const keys of ["alt+c", "alt+1", "alt+\\", "alt+enter", "alt+shift+x", "alt+shift+1", "v", "f", "p", "/", "?"]) expect(capShows(keys, ["alt"]), keys).toBe(true);
  });

  it("leaves out with Option what has no Option in it and is not a plain key", () => {
    for (const keys of ["shift+a", "shift+1", "mod+z", "mod+shift+z", "mod+g"]) expect(capShows(keys, ["alt"]), keys).toBe(false);
  });

  it("narrows to the keys that use both when Shift is held as well", () => {
    for (const keys of ["alt+shift+x", "alt+shift+h", "alt+shift+1", "alt+shift+a", "?"]) expect(capShows(keys, ["alt", "shift"]), keys).toBe(true);
    for (const keys of ["alt+c", "alt+x", "v", "/", "shift+a", "mod+shift+z"]) expect(capShows(keys, ["alt", "shift"]), keys).toBe(false);
  });

  it("shows with Command every key that has Command in it, and no other", () => {
    for (const keys of ["mod+z", "mod+shift+z", "mod+s", "mod+g", "mod+shift+g", "mod+=", "mod+shift+\\"]) expect(capShows(keys, ["mod"]), keys).toBe(true);
    for (const keys of ["alt+c", "v", "?", "alt+shift+x", "shift+1"]) expect(capShows(keys, ["mod"]), keys).toBe(false);
  });

  it("narrows Command to the keys that use Shift too when both are held", () => {
    for (const keys of ["mod+shift+z", "mod+shift+g", "mod+shift+\\"]) expect(capShows(keys, ["mod", "shift"]), keys).toBe(true);
    for (const keys of ["mod+z", "mod+s", "mod+g", "mod+="]) expect(capShows(keys, ["mod", "shift"]), keys).toBe(false);
  });

  it("shows nothing with no key held", () => {
    expect(capShows("v", [])).toBe(false);
    expect(capShows("alt+c", [])).toBe(false);
  });
});

describe("capLabel", () => {
  it("writes the whole chord on a Mac", () => {
    expect(capLabel("alt+shift+h", ["alt", "shift"], true)).toBe("⌥⇧H");
    expect(capLabel("v", ["alt"], true)).toBe("V");
    expect(capLabel("mod+s", ["mod"], true)).toBe("⌘S");
  });

  it("leaves the held keys out elsewhere, where their names are long", () => {
    expect(capLabel("alt+a", ["alt"], false)).toBe("A");
    expect(capLabel("alt+shift+h", ["alt", "shift"], false)).toBe("H");
    expect(capLabel("alt+enter", ["alt"], false)).toBe("Enter");
    expect(capLabel("mod+shift+z", ["mod"], false)).toBe("Shift+Z");
    expect(capLabel("v", ["alt"], false)).toBe("V");
    expect(capLabel("?", ["alt", "shift"], false)).toBe("?");
  });
});

describe("capPoint", () => {
  const box = { left: 100, top: 40, right: 128, bottom: 68 };

  it("laps a cap 5 over the lower edge of its control, in the middle of it", () => {
    expect(capPoint("under", box, 16)).toEqual({ x: 114, y: 71 });
  });

  it("measures a tab from the lower edge of its track", () => {
    expect(capPoint("under", box, 24, { left: 90, top: 38, right: 300, bottom: 70 })).toEqual({ x: 114, y: 73 });
  });

  it("laps it 6 over the upper edge when asked", () => {
    expect(capPoint("over", box, 24)).toEqual({ x: 114, y: 38 });
  });

  it("keeps 6 clear to the left of a button, and past a heading's mark", () => {
    expect(capPoint("before", box, 24)).toEqual({ x: 82, y: 54 });
    expect(capPoint("after", box, 36)).toEqual({ x: 152, y: 54 });
  });

  it("is 6 inside the right end of a row or a field", () => {
    expect(capPoint("end", { left: 8, top: 100, right: 268, bottom: 124 }, 24)).toEqual({ x: 250, y: 112 });
  });
});

describe("spreadCaps", () => {
  const edges = (caps: readonly { x: number; y: number; width: number }[], across: readonly number[]) => caps.map((cap, index) => [(across[index] as number) - cap.width / 2, (across[index] as number) + cap.width / 2] as const);

  it("leaves caps that do not touch where they wanted to be", () => {
    const caps = [
      { x: 100, y: 50, width: 16 },
      { x: 160, y: 50, width: 16 },
    ];
    expect(spreadCaps(caps, 1280)).toEqual([100, 160]);
  });

  it("moves two that would touch 2 apart, about the middle of where they wanted to be", () => {
    const caps = [
      { x: 100, y: 50, width: 24 },
      { x: 110, y: 50, width: 24 },
    ];
    const [first, second] = edges(caps, spreadCaps(caps, 1280));
    expect((second?.[0] ?? 0) - (first?.[1] ?? 0)).toBe(2);
    expect(((first?.[0] ?? 0) + (second?.[1] ?? 0)) / 2).toBe(105);
  });

  it("spreads a whole row of them, in their order, none touching", () => {
    const caps = [0, 1, 2, 3, 4, 5].map((index) => ({ x: 200 + index * 28, y: 300, width: 36 }));
    const across = spreadCaps(caps, 1280);
    const boxes = edges(caps, across);
    for (let index = 1; index < boxes.length; index++) expect((boxes[index]?.[0] ?? 0) - (boxes[index - 1]?.[1] ?? 0)).toBe(2);
    expect(across).toEqual(across.toSorted((a, b) => a - b));
  });

  it("leaves caps on different lines alone", () => {
    const caps = [
      { x: 100, y: 50, width: 24 },
      { x: 104, y: 80, width: 24 },
    ];
    expect(spreadCaps(caps, 1280)).toEqual([100, 104]);
  });

  it("keeps 4 from the window's edge", () => {
    const caps = [
      { x: 1276, y: 700, width: 24 },
      { x: 2, y: 700, width: 16 },
    ];
    const [right, left] = edges(caps, spreadCaps(caps, 1280));
    expect(right?.[1]).toBe(1276);
    expect(left?.[0]).toBe(4);
  });

  it("puts the left edge of every cap on a whole pixel", () => {
    const caps = [{ x: 100.3, y: 50, width: 24.6 }];
    const [box] = edges(caps, spreadCaps(caps, 1280));
    expect(Number.isInteger(Math.round((box?.[0] ?? 0) * 1000) / 1000)).toBe(true);
  });
});

describe("the shortcuts sheet", () => {
  const chords = SHORTCUTS.flatMap((shortcut) => shortcut.keys.split(",").map((keys) => ({ shortcut, keys })));

  it("shows every group once, in four columns", () => {
    const shown = SHORTCUT_COLUMNS.flat();
    expect(SHORTCUT_COLUMNS).toHaveLength(4);
    expect(new Set(shown).size).toBe(shown.length);
    expect(new Set(SHORTCUTS.map((shortcut) => shortcut.group))).toEqual(new Set(shown));
  });

  it("fits the tallest column in the height the sheet has", () => {
    // A line is 24 high, a group's name 20, and groups are 12 apart. The sheet is 500 inside.
    const heights = SHORTCUT_COLUMNS.map((groups) => groups.reduce((sum, group) => sum + 20 + shortcutsIn(group).length * 24, 0) + (groups.length - 1) * 12);
    expect(Math.max(...heights)).toBeLessThanOrEqual(500);
  });

  it("names each thing once in its group", () => {
    for (const group of SHORTCUT_COLUMNS.flat()) {
      const labels = shortcutsIn(group).map((shortcut) => shortcut.label);
      expect(new Set(labels).size, group).toBe(labels.length);
    }
  });

  it("gives each key to one thing, but for Enter and Escape, which go by what is selected, and Option L, which goes by what is open", () => {
    const shared = new Set(["enter", "escape", "shift+enter", "alt+l"]);
    const seen = new Map<string, string>();
    for (const { shortcut, keys } of chords) {
      if (shared.has(keys)) continue;
      expect(seen.get(keys), `${keys} is ${seen.get(keys)} and ${shortcut.label}`).toBeUndefined();
      seen.set(keys, shortcut.label);
    }
  });

  it("writes every chord with its modifiers first, and one key after them", () => {
    for (const { keys } of chords) {
      const parts = keys.split("+");
      const mods = parts.filter((part) => MODIFIERS.includes(part));
      expect(parts.slice(0, mods.length), keys).toEqual(mods);
      expect(parts.length - mods.length, keys).toBeLessThanOrEqual(2);
      expect(keys, keys).toBe(keys.trim());
    }
  });

  it("uses Command with Option nowhere, since the two are AltGr on many keyboards", () => {
    for (const { keys } of chords) expect(keys.includes("mod") && keys.includes("alt"), keys).toBe(false);
  });

  it("writes no dash for a run of keys", () => {
    for (const mac of [true, false]) for (const { keys } of chords) expect(shortcutLabel(keys, mac)).not.toMatch(/[\u2013\u2014]/);
  });
});
