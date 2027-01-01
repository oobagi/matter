/**
 * The shortcuts worth showing to a person, as data: what each one does, and
 * its keys. The shortcuts sheet lists them. Nothing here listens for a key;
 * the handlers live in `app/shortcuts.ts` and `canvas/gestures.ts`. See
 * `shortcutLabel` in `shared/platform.ts` for how keys are written (`mod` is
 * Command on a Mac and Ctrl elsewhere, `alt` is Option on a Mac). What is
 * done with the pointer is written the same way, as a word.
 */
export interface Shortcut {
  /** What it does, in a few plain words. Where one line covers two or three shortcuts, each in turn. */
  label: string;
  /** Its keys. Where one line covers two or three shortcuts, each one's, with a comma between. `1..8` is every key from 1 to 8. */
  keys: string;
  group: ShortcutGroup;
}

export type ShortcutGroup = "Tools" | "Screens" | "Components" | "Tokens" | "Edit" | "Arrange" | "Panels" | "Boards" | "View";

/** The groups, in the order to show them, in four columns. */
export const SHORTCUT_COLUMNS: readonly (readonly ShortcutGroup[])[] = [["Tools", "Screens", "Components", "Tokens"], ["Edit"], ["Arrange", "Panels"], ["Boards", "View"]];

export const SHORTCUTS: readonly Shortcut[] = [
  { group: "Tools", label: "Select", keys: "v" },
  { group: "Tools", label: "Hand", keys: "h" },
  { group: "Tools", label: "New screen", keys: "f" },
  { group: "Tools", label: "Note", keys: "n" },
  { group: "Tools", label: "Text", keys: "t" },
  { group: "Tools", label: "Shape, then the next shape", keys: "r" },
  { group: "Tools", label: "Connector, then the next kind", keys: "a" },
  { group: "Tools", label: "Section", keys: "s" },
  { group: "Tools", label: "Image", keys: "i" },
  { group: "Screens", label: "Preview", keys: "p" },
  { group: "Screens", label: "Copy code", keys: "alt+x" },
  { group: "Screens", label: "Download code", keys: "alt+shift+x" },
  { group: "Components", label: "Find", keys: "/" },
  { group: "Components", label: "Details", keys: "alt+o" },
  { group: "Components", label: "Add a tile to the board", keys: "shift+enter" },
  { group: "Tokens", label: "Save, revert", keys: "mod+s,alt+z" },
  { group: "Edit", label: "Undo, redo", keys: "mod+z,mod+shift+z" },
  { group: "Edit", label: "Cut, copy, paste", keys: "mod+x,mod+c,mod+v" },
  { group: "Edit", label: "Duplicate", keys: "mod+d" },
  { group: "Edit", label: "Delete", keys: "delete" },
  { group: "Edit", label: "Delete a section, keep what is in it", keys: "mod+delete" },
  { group: "Edit", label: "Select all", keys: "mod+a" },
  { group: "Edit", label: "Add to the selection", keys: "shift+click" },
  { group: "Edit", label: "Pick the deepest thing", keys: "mod+click" },
  { group: "Edit", label: "Type in a note", keys: "enter" },
  { group: "Edit", label: "Go into what is selected", keys: "enter,double-click" },
  { group: "Edit", label: "Go out to what holds it", keys: "shift+enter,escape" },
  { group: "Edit", label: "The next one beside it", keys: "tab" },
  { group: "Edit", label: "Rename", keys: "alt+enter" },
  { group: "Edit", label: "Lock, hide", keys: "mod+shift+l,mod+shift+h" },
  { group: "Edit", label: "Go to the selection's bar", keys: "alt+y" },
  { group: "Edit", label: "Go to its properties", keys: "alt+e" },
  { group: "Edit", label: "Give up a drag", keys: "escape" },
  { group: "Arrange", label: "Nudge, or move along a row", keys: "arrows" },
  { group: "Arrange", label: "Nudge by 10", keys: "shift+arrows" },
  { group: "Arrange", label: "Drag straight", keys: "shift+drag" },
  { group: "Arrange", label: "Drag without snapping", keys: "mod+drag" },
  { group: "Arrange", label: "Align left, right", keys: "alt+a,alt+d" },
  { group: "Arrange", label: "Align top, bottom", keys: "alt+w,alt+s" },
  { group: "Arrange", label: "Align centers, middles", keys: "alt+h,alt+v" },
  { group: "Arrange", label: "Space evenly across, down", keys: "alt+shift+h,alt+shift+v" },
  { group: "Arrange", label: "Group, ungroup", keys: "mod+g,mod+shift+g" },
  { group: "Arrange", label: "Wrap, unwrap", keys: "shift+a,alt+shift+a" },
  { group: "Arrange", label: "Bring to front, send to back", keys: "],[" },
  { group: "Arrange", label: "Bring forward, send backward", keys: "alt+],alt+[" },
  { group: "Panels", label: "Everything but the board", keys: "mod+\\" },
  { group: "Panels", label: "Left panel, properties", keys: "mod+shift+\\,alt+\\" },
  { group: "Panels", label: "Components, layers, tokens", keys: "alt+c,alt+l,alt+k" },
  { group: "Panels", label: "Fold a section", keys: "alt+shift+1..9" },
  { group: "Panels", label: "Fold the selected layer", keys: "alt+shift+l" },
  { group: "Panels", label: "Collapse layers, in Layers", keys: "alt+l" },
  { group: "Boards", label: "Go to a board", keys: "alt+1..8" },
  { group: "Boards", label: "Go to the last board", keys: "alt+9" },
  { group: "Boards", label: "Previous, next", keys: "alt+up,alt+down" },
  { group: "Boards", label: "New", keys: "alt+b" },
  { group: "Boards", label: "Rename", keys: "alt+shift+enter" },
  { group: "Boards", label: "Duplicate", keys: "alt+shift+b" },
  { group: "Boards", label: "Move up, down", keys: "alt+shift+up,alt+shift+down" },
  { group: "Boards", label: "Delete", keys: "alt+shift+delete" },
  { group: "View", label: "Pan", keys: "space+drag" },
  { group: "View", label: "Zoom", keys: "mod+scroll" },
  { group: "View", label: "Zoom in, out", keys: "mod+=,mod+-" },
  { group: "View", label: "Zoom to fit, to the selection", keys: "shift+1,shift+2" },
  { group: "View", label: "Zoom to 50%, 100%, 200%", keys: "shift+3,mod+0,shift+4" },
  { group: "View", label: "Theme", keys: "alt+m" },
  { group: "View", label: "Shortcuts", keys: "?" },
];

/** The shortcuts of one group, in the order they are listed. */
export function shortcutsIn(group: ShortcutGroup): readonly Shortcut[] {
  return SHORTCUTS.filter((shortcut) => shortcut.group === group);
}
