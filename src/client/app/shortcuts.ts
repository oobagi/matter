import { addImages, align, bringTo, copyText, deleteSelection, duplicateSelection, nudge, pasteText, select, selectAll, setTool, startEditing, stopEditing, togglePanel, zoomStep, zoomTo, zoomToSelection } from "./actions.ts";
import type { AlignTo } from "./items.ts";
import { redo, undo, zoomToFit } from "./board.ts";
import { get, set, type Tool } from "./store.ts";

const TOOL_KEYS: Readonly<Record<string, Tool>> = { v: "select", h: "hand", n: "note", t: "text", s: "section", f: "frame", a: "arrow" };
/** With Alt held. Read from the key's place on the keyboard, because Alt changes the letter it types. */
const ALIGN_KEYS: Readonly<Record<string, AlignTo>> = { KeyA: "left", KeyD: "right", KeyW: "top", KeyS: "bottom", KeyH: "center", KeyV: "middle" };

/** True when the key is going into a text box, in Matter or in one of the project's components. */
function isTyping(event: Event): boolean {
  const target = event.composedPath()[0];
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
}

/** Ask for pictures from the computer and put them on the board. */
export function pickImages(): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/*";
  input.multiple = true;
  input.addEventListener("change", () => void addImages([...(input.files ?? [])]));
  input.click();
}

export function attachShortcuts(): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (isTyping(event)) return;
    const mod = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    const state = get();
    const handled = () => event.preventDefault();

    if (mod) {
      if (key === "z") return handled(), event.shiftKey ? redo() : undo();
      if (key === "y") return handled(), redo();
      if (key === "a") return handled(), selectAll();
      if (key === "d") return handled(), duplicateSelection();
      if (key === "=" || key === "+") return handled(), zoomStep(1);
      if (key === "-") return handled(), zoomStep(-1);
      if (key === "0") return handled(), zoomTo(1);
      if (key === "\\") return handled(), togglePanel("left");
      return;
    }
    if (event.altKey) {
      const to = ALIGN_KEYS[event.code];
      if (!to) return;
      return handled(), align(to);
    }

    if (event.code === "Space") {
      handled();
      if (!state.spaceHeld) set({ spaceHeld: true });
      return;
    }
    if (event.shiftKey && event.code === "Digit1") return handled(), zoomToFit();
    if (event.shiftKey && event.code === "Digit2") return handled(), zoomToSelection();
    if (event.key === "?") return handled(), set({ help: !state.help });

    switch (key) {
      case "backspace":
      case "delete":
        return handled(), deleteSelection();
      case "escape":
        if (state.editing) stopEditing();
        else if (state.tool !== "select") setTool("select");
        else select([]);
        return;
      case "enter": {
        const only = state.selection.length === 1 ? state.items.find((item) => item.id === state.selection[0]) : undefined;
        if (only && only.type !== "arrow" && only.type !== "image" && only.type !== "component") {
          handled();
          startEditing(only.id);
        }
        return;
      }
      case "arrowleft":
        return handled(), nudge(event.shiftKey ? -10 : -1, 0);
      case "arrowright":
        return handled(), nudge(event.shiftKey ? 10 : 1, 0);
      case "arrowup":
        return handled(), nudge(0, event.shiftKey ? -10 : -1);
      case "arrowdown":
        return handled(), nudge(0, event.shiftKey ? 10 : 1);
      case "]":
        return bringTo("front");
      case "[":
        return bringTo("back");
      case "i":
        return pickImages();
    }
    const tool = event.shiftKey ? undefined : TOOL_KEYS[key];
    if (tool) setTool(tool);
  };

  const onKeyUp = (event: KeyboardEvent) => {
    if (event.code === "Space" && get().spaceHeld) set({ spaceHeld: false });
  };
  const onBlur = () => {
    if (get().spaceHeld) set({ spaceHeld: false });
  };

  /** True when words are selected somewhere, so copy should copy the words. */
  const hasTextSelection = () => (document.getSelection()?.toString() ?? "") !== "";

  const onCopy = (event: ClipboardEvent) => {
    if (isTyping(event) || hasTextSelection()) return;
    const text = copyText();
    if (!text) return;
    event.clipboardData?.setData("text/plain", text);
    event.preventDefault();
    if (event.type === "cut") deleteSelection();
  };

  const onPaste = (event: ClipboardEvent) => {
    if (isTyping(event)) return;
    const data = event.clipboardData;
    if (!data) return;
    const pictures = [...data.files].filter((file) => file.type.startsWith("image/"));
    event.preventDefault();
    if (pictures.length > 0) void addImages(pictures);
    else pasteText(data.getData("text/plain"));
  };

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  document.addEventListener("copy", onCopy);
  document.addEventListener("cut", onCopy);
  document.addEventListener("paste", onPaste);
  return () => {
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onBlur);
    document.removeEventListener("copy", onCopy);
    document.removeEventListener("cut", onCopy);
    document.removeEventListener("paste", onPaste);
  };
}
