/** Which theme each thing on a board is shown in. */
import type { BoxItem, Item } from "../../shared/board.ts";
import { toOklch, type Rgba } from "../../shared/color.ts";
import type { Theme } from "../../shared/config.ts";
import { isHeld } from "../../shared/tree.ts";
import { holdersOf, type Measure } from "./items.ts";
import type { State } from "./store.ts";

/** The theme a board is in: the one its file names, or else the project's first. */
export function boardTheme(themes: readonly Theme[], name: string | null | undefined): Theme | undefined {
  return themes.find((theme) => theme.name === name) ?? themes[0];
}

/** The theme of the board that is open. All of Matter is shown in it: the board, the tiles and a component's details. */
export function currentBoardTheme(state: Pick<State, "info" | "theme">): Theme | undefined {
  return boardTheme(state.info?.themes ?? [], state.theme);
}

/**
 * The theme one press goes to. A project with two themes has a button that
 * goes from one to the other, so there is one. With more, no single press
 * could say where it leads, and the button opens the list.
 */
export function otherTheme(themes: readonly Theme[], current: Theme | undefined): Theme | undefined {
  return themes.length === 2 ? themes.find((theme) => theme !== current) : undefined;
}

/** True when a page of this color is a dark one. Its theme is shown by a moon, and a light one by a sun. */
export function readsDark(color: Pick<Rgba, "r" | "g" | "b">): boolean {
  return toOklch(color).l < 0.55;
}

/**
 * Finds the theme of a box: its own when it is a section or frame that names
 * one, or that of the nearest section or frame it is in that names one, or
 * else the board's. A name no theme has counts as no name.
 */
export function themeFinder(items: readonly Item[], themes: readonly Theme[], board: Theme | undefined, measure: Measure): (item: BoxItem) => Theme | undefined {
  const named = (item: Item) => (item.type === "section" || item.type === "frame") && item.theme !== undefined ? themes.find((theme) => theme.name === item.theme) : undefined;
  if (!items.some(named)) return () => board;
  const byId = new Map(items.map((item) => [item.id, item]));
  const holders = holdersOf(items, measure);
  const found = new Map<string, Theme | undefined>();
  const themeOf = (item: Item): Theme | undefined => {
    if (found.has(item.id)) return found.get(item.id);
    // Set first, so a ring in a broken file ends at the board's.
    found.set(item.id, board);
    const up = byId.get((isHeld(item) ? item.parent : holders.get(item.id)) ?? "");
    const theme = named(item) ?? (up ? themeOf(up) : board);
    found.set(item.id, theme);
    return theme;
  };
  return themeOf;
}
