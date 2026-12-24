/** True on a Mac, an iPhone or an iPad, where the Command key does what Control does elsewhere. */
export const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** True when the key that goes with a shortcut on this machine is down: Command on a Mac, Control elsewhere. */
export function modKey(event: { metaKey: boolean; ctrlKey: boolean }): boolean {
  return IS_MAC ? event.metaKey : event.ctrlKey;
}

/** True for a press that asks for a menu and picks nothing up: the right button, and on a Mac a click with Control held. */
export function isMenuPress(event: { button: number; ctrlKey: boolean }): boolean {
  return event.button === 2 || (IS_MAC && event.ctrlKey && event.button === 0);
}

const MODIFIERS = ["mod", "alt", "shift"];

/**
 * Write a shortcut the way this computer shows it: `mod+shift+z` is ⇧⌘Z on a Mac and Ctrl+Shift+Z elsewhere.
 * What is done with the pointer is written the same way, as a word: `shift+drag`.
 */
export function shortcutLabel(shortcut: string): string {
  const keys = shortcut.split("+");
  const name = keys
    .filter((key) => !MODIFIERS.includes(key))
    .map((key) => (key.length === 1 ? key.toUpperCase() : key === "delete" ? (IS_MAC ? "⌫" : "Del") : (key[0]?.toUpperCase() ?? "") + key.slice(1)))
    .join(" ");
  if (IS_MAC) return `${keys.includes("alt") ? "⌥" : ""}${keys.includes("shift") ? "⇧" : ""}${keys.includes("mod") ? "⌘" : ""}${name}`;
  return [keys.includes("mod") ? "Ctrl" : "", keys.includes("alt") ? "Alt" : "", keys.includes("shift") ? "Shift" : "", name].filter(Boolean).join("+");
}
