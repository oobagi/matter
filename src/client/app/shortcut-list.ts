/**
 * The shortcuts worth showing to a person, as data: what each one does, and
 * its keys. The shortcuts sheet lists them. Nothing here listens for a key;
 * the handlers live in `app/shortcuts.ts` and `canvas/gestures.ts`. See
 * `shortcutLabel` in `ui/basics.tsx` for how keys are written (`mod` is
 * Command on a Mac and Ctrl elsewhere). What is done with the pointer is
 * written the same way, as a word.
 */
export interface Shortcut {
  /** What it does, in a few plain words. */
  label: string;
  /** Its keys. Where one line covers two shortcuts, both, with a comma between. */
  keys: string;
  group: ShortcutGroup;
}

export type ShortcutGroup = "Tools" | "Edit" | "Arrange" | "View";

/** The groups, in the order to show them, in two columns. */
export const SHORTCUT_COLUMNS: readonly (readonly ShortcutGroup[])[] = [
  ["Tools", "Arrange"],
  ["Edit", "View"],
];

export const SHORTCUTS: readonly Shortcut[] = [
  { group: "Tools", label: "Select", keys: "v" },
  { group: "Tools", label: "Hand", keys: "h" },
  { group: "Tools", label: "New screen", keys: "f" },
  { group: "Tools", label: "Note", keys: "n" },
  { group: "Tools", label: "Text", keys: "t" },
  { group: "Tools", label: "Shape", keys: "r" },
  { group: "Tools", label: "Connector", keys: "a" },
  { group: "Tools", label: "Section", keys: "s" },
  { group: "Tools", label: "Image", keys: "i" },
  { group: "Tools", label: "Preview", keys: "p" },
  { group: "Edit", label: "Type in a note", keys: "enter" },
  { group: "Edit", label: "Go into what is selected, or a component", keys: "enter, double-click" },
  { group: "Edit", label: "Go out to what holds it", keys: "shift+enter, escape" },
  { group: "Edit", label: "The next one beside it", keys: "tab" },
  { group: "Edit", label: "Pick the deepest thing", keys: "mod+click" },
  { group: "Edit", label: "Add to the selection", keys: "shift+click" },
  { group: "Edit", label: "Component details", keys: "alt+o" },
  { group: "Edit", label: "Select all", keys: "mod+a" },
  { group: "Edit", label: "Duplicate", keys: "mod+d" },
  { group: "Edit", label: "Delete", keys: "delete" },
  { group: "Edit", label: "Undo", keys: "mod+z" },
  { group: "Edit", label: "Redo", keys: "mod+shift+z" },
  { group: "Edit", label: "Give up a drag", keys: "escape" },
  { group: "Arrange", label: "Nudge, or move along a row or column", keys: "arrows" },
  { group: "Arrange", label: "Nudge by 10", keys: "shift+arrows" },
  { group: "Arrange", label: "Drag straight", keys: "shift+drag" },
  { group: "Arrange", label: "Drag without snapping", keys: "mod+drag" },
  { group: "Arrange", label: "Align left, right", keys: "alt+a,alt+d" },
  { group: "Arrange", label: "Align top, bottom", keys: "alt+w,alt+s" },
  { group: "Arrange", label: "Align centers, middles", keys: "alt+h,alt+v" },
  { group: "Arrange", label: "Group", keys: "mod+g" },
  { group: "Arrange", label: "Ungroup", keys: "mod+shift+g" },
  { group: "Arrange", label: "Wrap", keys: "shift+a" },
  { group: "Arrange", label: "Unwrap", keys: "alt+shift+a" },
  { group: "Arrange", label: "Bring to front", keys: "]" },
  { group: "Arrange", label: "Send to back", keys: "[" },
  { group: "View", label: "Pan", keys: "space+drag" },
  { group: "View", label: "Zoom", keys: "mod+scroll" },
  { group: "View", label: "Zoom in", keys: "mod+=" },
  { group: "View", label: "Zoom out", keys: "mod+-" },
  { group: "View", label: "Zoom to 100%", keys: "mod+0" },
  { group: "View", label: "Zoom to fit", keys: "shift+1" },
  { group: "View", label: "Zoom to selection", keys: "shift+2" },
  { group: "View", label: "Hide or show everything but the board", keys: "mod+\\" },
  { group: "View", label: "Hide or show the left panel", keys: "mod+shift+\\" },
  { group: "View", label: "Shortcuts", keys: "?" },
];

/** The shortcuts of one group, in the order they are listed. */
export function shortcutsIn(group: ShortcutGroup): readonly Shortcut[] {
  return SHORTCUTS.filter((shortcut) => shortcut.group === group);
}
