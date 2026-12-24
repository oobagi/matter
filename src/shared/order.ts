/** The order things are listed in, and where a dragged one goes. */

/**
 * Where a row is once it has been moved to stand before the row that is at
 * `gap` now, or after the last one when `gap` is the count of them.
 * Undefined when that is where it already is, so nothing would move.
 */
export function placeAfterMove(from: number, gap: number, count: number): number | undefined {
  const to = Math.max(0, Math.min(count - 1, gap > from ? gap - 1 : gap));
  return to === from ? undefined : to;
}

/** A list with the one at `from` put at `to`, the place it has once it is there. */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length) return [...list];
  const rest = list.filter((_, index) => index !== from);
  const at = Math.max(0, Math.min(rest.length, to));
  return [...rest.slice(0, at), list[from] as T, ...rest.slice(at)];
}
