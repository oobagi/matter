/**
 * A name from code as words: `iconOnly`, `icon_only` and `icon-only` are
 * "Icon only". A run of capitals stays as it is, so `imageURL` is "Image URL".
 * Only what is shown: what is written to the board is the project's own name.
 */
export function words(name: string): string {
  const parts = name
    .replaceAll(/[_\-\s]+/g, " ")
    .replaceAll(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replaceAll(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .trim()
    .split(" ")
    .filter(Boolean)
    .map((part) => (/^[A-Z0-9]{2,}$/.test(part) ? part : part.toLowerCase()));
  const said = parts.join(" ");
  return said === "" ? name : (said[0] as string).toUpperCase() + said.slice(1);
}
