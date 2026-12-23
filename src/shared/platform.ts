/** True on a Mac, an iPhone or an iPad, where the Command key does what Control does elsewhere. */
export const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

/** True when the key that goes with a shortcut on this machine is down: Command on a Mac, Control elsewhere. */
export function modKey(event: { metaKey: boolean; ctrlKey: boolean }): boolean {
  return IS_MAC ? event.metaKey : event.ctrlKey;
}
