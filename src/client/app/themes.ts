/** Which theme each thing on a board is shown in. */
import type { BoxItem, Item } from "../../shared/board.ts";
import { toOklch, type Rgba } from "../../shared/color.ts";
import type { Theme } from "../../shared/config.ts";
import { contains, type Rect } from "../../shared/geometry.ts";
import { boundsOf, type Measure } from "./items.ts";
import type { State } from "./store.ts";

/** The theme a board is in: the one its file names, or else the project's first. */
export function boardTheme(themes: readonly Theme[], name: string | null | undefined): Theme | undefined {
  return themes.find((theme) => theme.name === name) ?? themes[0];
}

/** The theme of the board that is open. */
export function currentBoardTheme(state: Pick<State, "info" | "theme">): Theme | undefined {
  return boardTheme(state.info?.themes ?? [], state.theme);
}

/** The theme a component's details are shown in: the one last picked there, or else the board's. */
export function detailsTheme(state: Pick<State, "info" | "theme" | "detailsTheme">): Theme | undefined {
  return state.info?.themes.find((theme) => theme.name === state.detailsTheme) ?? currentBoardTheme(state);
}

/** The theme of what is in use: the details' while they are open, or else the board's. */
export function viewTheme(state: Pick<State, "info" | "theme" | "details" | "detailsTheme">): Theme | undefined {
  return state.details === null ? currentBoardTheme(state) : detailsTheme(state);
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
 * one, or that of the smallest section or frame naming one that wholly holds
 * it, or else the board's. A name no theme has counts as no name.
 */
export function themeFinder(items: readonly Item[], themes: readonly Theme[], board: Theme | undefined, measure: Measure): (item: BoxItem) => Theme | undefined {
  const named = (item: Item) => (item.type === "section" || item.type === "frame") && item.theme !== undefined ? themes.find((theme) => theme.name === item.theme) : undefined;
  const holders: { id: string; rect: Rect; theme: Theme }[] = [];
  for (const item of items) {
    const theme = named(item);
    if (theme && (item.type === "section" || item.type === "frame")) holders.push({ id: item.id, rect: boundsOf(item, measure), theme });
  }
  holders.sort((a, b) => a.rect.w * a.rect.h - b.rect.w * b.rect.h);
  if (holders.length === 0) return () => board;
  return (item) => {
    const own = named(item);
    if (own) return own;
    const box = boundsOf(item, measure);
    return holders.find((holder) => holder.id !== item.id && contains(holder.rect, box))?.theme ?? board;
  };
}
