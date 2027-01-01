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

/** The keys held with another key, as a shortcut is written: `mod` is Command on a Mac and Control elsewhere, `alt` is Option on a Mac. */
export const MODIFIERS: readonly string[] = ["mod", "alt", "shift"];

/** The keys that are written with a sign or a short word of their own. */
const KEY_NAMES: Readonly<Record<string, readonly [mac: string, other: string]>> = {
  delete: ["⌫", "Del"],
  enter: ["↵", "Enter"],
  escape: ["Esc", "Esc"],
  esc: ["Esc", "Esc"],
  up: ["↑", "↑"],
  down: ["↓", "↓"],
};

/** One key as it is written: a letter in capitals, a named key by its sign or word, and `1..8` as "1 to 8". */
function keyName(key: string, mac: boolean): string {
  const named = KEY_NAMES[key];
  if (named) return named[mac ? 0 : 1];
  if (key.includes("..")) return key.replace("..", " to ");
  return key.length === 1 ? key.toUpperCase() : (key[0]?.toUpperCase() ?? "") + key.slice(1);
}

/**
 * Write a shortcut the way this computer shows it: `mod+shift+z` is ⇧⌘Z on a Mac and Ctrl+Shift+Z elsewhere.
 * What is done with the pointer is written the same way, as a word: `shift+drag`.
 */
export function shortcutLabel(shortcut: string, mac: boolean = IS_MAC): string {
  const keys = shortcut.split("+");
  const name = keys
    .filter((key) => !MODIFIERS.includes(key))
    .map((key) => keyName(key, mac))
    .join(" ");
  if (mac) return `${keys.includes("alt") ? "⌥" : ""}${keys.includes("shift") ? "⇧" : ""}${keys.includes("mod") ? "⌘" : ""}${name}`;
  return [keys.includes("mod") ? "Ctrl" : "", keys.includes("alt") ? "Alt" : "", keys.includes("shift") ? "Shift" : "", name].filter(Boolean).join("+");
}

/**
 * What the cap on a control says while `held` is down. A Mac writes the whole chord, which is short there.
 * Elsewhere the held keys are left out, since their names are long and the hand is on them already: with Alt
 * down, Alt+Shift+H is written Shift+H.
 */
export function capLabel(shortcut: string, held: readonly string[], mac: boolean = IS_MAC): string {
  if (mac) return shortcutLabel(shortcut, true);
  return shortcutLabel(
    shortcut
      .split("+")
      .filter((key) => !held.includes(key))
      .join("+"),
    false,
  );
}

/** The keys held down, as a shortcut names them. Control and Alt together are AltGr on many keyboards, which types a letter and is nobody's shortcut. */
export function heldKeys(event: { metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }, mac: boolean = IS_MAC): string[] {
  const mod = mac ? event.metaKey : event.ctrlKey;
  if (mod && event.altKey) return [];
  // Control on a Mac is no shortcut's key, and nothing is shown for it.
  if (mac && event.ctrlKey) return [];
  if (!mod && !event.altKey) return [];
  return [mod ? "mod" : "alt", ...(event.shiftKey ? ["shift"] : [])];
}

/**
 * True when the cap for `shortcut` shows while `held` is down. Option shows every shortcut that has Option in it
 * and every plain key, since Option with a plain key does what the key alone does. Command shows every one that
 * has Command in it. Shift as well narrows either to the ones that use both. `?` is typed with Shift, so it is
 * shown with Option whether Shift is down or not.
 */
export function capShows(shortcut: string, held: readonly string[]): boolean {
  if (held.length === 0) return false;
  const keys = shortcut.split("+");
  const mods = keys.filter((key) => MODIFIERS.includes(key));
  if (held.includes("mod")) return mods.includes("mod") && !mods.includes("alt") && (!held.includes("shift") || mods.includes("shift"));
  if (mods.includes("mod")) return false;
  if (shortcut === "?") return true;
  if (held.includes("shift")) return mods.includes("alt") && mods.includes("shift");
  return mods.includes("alt") || mods.length === 0;
}
