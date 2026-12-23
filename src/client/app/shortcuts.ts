import { addImages, align, bringTo, chooseImage, componentInUse, copyText, deleteSelection, duplicateSelection, emptyImage, nudge, pasteText, selectAll, setTool, startEditing, stepBesideSelection, stepInSelection, stepOutSelection, stopEditing, toggleBare, togglePanel, zoomStep, zoomTo, zoomToSelection } from "./actions.ts";
import { isHeld } from "../../shared/tree.ts";
import type { AlignTo } from "./items.ts";
import { redo, undo, zoomToFit } from "./board.ts";
import { closeDetails } from "./details.ts";
import { pickFrameTool, unwrapSelection, wrapSelection } from "./layout.ts";
import { get, set, type Tool } from "./store.ts";

const TOOL_KEYS: Readonly<Record<string, Tool>> = { v: "select", h: "hand", p: "interact", n: "note", t: "text", r: "shape", s: "section", f: "frame", a: "arrow", i: "image" };
/** With Alt held. Read from the key's place on the keyboard, because Alt changes the letter it types. */
const ALIGN_KEYS: Readonly<Record<string, AlignTo>> = { KeyA: "left", KeyD: "right", KeyW: "top", KeyS: "bottom", KeyH: "center", KeyV: "middle" };

/** True when the key is going into a text box, in Matter or in one of the project's components. */
function isTyping(event: Event): boolean {
  const target = event.composedPath()[0];
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
}

/** True when the keyboard is on the board itself, and not on a button, a tab or a field of Matter's. */
function onBoard(event: Event): boolean {
  const target = event.composedPath()[0];
  if (!(target instanceof Element) || target === document.body || target === document.documentElement) return true;
  return target.closest("button, a, input, select, textarea, [tabindex], [role]") === null;
}

/** True when the key was pressed with the keyboard inside one of the project's components, not in Matter and not on the bare page. */
function inComponent(event: Event): boolean {
  const target = event.composedPath()[0];
  return target instanceof Element && target !== document.body && target !== document.documentElement && target.getRootNode() === document;
}

/**
 * True while the components have the board: under the Interact tool, or
 * with one component open for use. The keys that change the board are off
 * then, so a Delete meant for a text box cannot take an item with it.
 */
function componentsInUse(): boolean {
  return get().tool === "interact" || componentInUse() !== undefined;
}

/**
 * The keys that move the view and change nothing on the board. They work
 * under a component's details too. Says whether the key was one of them.
 */
function viewKey(event: KeyboardEvent): boolean {
  const key = event.key.toLowerCase();
  if (event.metaKey || event.ctrlKey) {
    if (key === "=" || key === "+") zoomStep(1);
    else if (key === "-") zoomStep(-1);
    else if (key === "0") zoomTo(1);
    else return false;
  } else if (event.altKey || !event.shiftKey) return false;
  else if (event.code === "Digit1") zoomToFit();
  else if (event.code === "Digit2") zoomToSelection();
  else return false;
  event.preventDefault();
  return true;
}

/** Space is held to drag the view. */
function holdSpace(event: KeyboardEvent): void {
  event.preventDefault();
  if (!get().spaceHeld) set({ spaceHeld: true });
}

/** Pick a tool by its key. The Frame tool makes what was last picked for it, which may be a container that rides the pointer. */
function pick(tool: Tool): void {
  if (tool === "frame") pickFrameTool();
  else setTool(tool);
}

export function attachShortcuts(): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    const mod = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    const state = get();
    const handled = () => event.preventDefault();
    // With a component's details open the board under them is only looked at: the keys that move the view work, and the ones that change it are off. A key pressed in a component there is the component's.
    // With a component on its way to the board the details are out of its way, and the keys are the board's again.
    if (state.details !== null && state.placing === null) {
      const target = event.composedPath()[0];
      if (key === "escape") {
        // A component that used the key itself, to shut a menu, say, keeps it.
        if (event.defaultPrevented) return;
        // The first Escape leaves what is being typed in or used, and the next one closes the details.
        if ((isTyping(event) || inComponent(event)) && target instanceof HTMLElement) return target.blur();
        return handled(), closeDetails();
      }
      if (isTyping(event) || inComponent(event)) return;
      if (mod && event.code === "Backslash") return handled(), event.shiftKey ? togglePanel("left") : toggleBare();
      if (viewKey(event)) return;
      if (mod || event.altKey) return;
      // Space is the board's while the pointer is over it. Anywhere else it presses the button the keyboard is on.
      if (event.code === "Space") return state.overBoard ? holdSpace(event) : undefined;
      if (!event.shiftKey && (key === "h" || key === "v")) setTool(TOOL_KEYS[key] as Tool);
      return;
    }
    const inUse = componentsInUse();
    const inside = inUse && inComponent(event);

    if (inUse && key === "escape") {
      // A component that used the key itself, to shut a menu, say, keeps it.
      if (event.defaultPrevented) return;
      // The one open component is left at once, as a note is.
      if (state.tool !== "interact") return stopEditing();
      // Under Interact, the first Escape gives the keyboard back to the board, and the next one goes back to Select.
      if (inside && document.activeElement instanceof HTMLElement) return document.activeElement.blur();
      return setTool("select");
    }
    if (isTyping(event)) return;
    // Any other key pressed inside a component in use is the component's.
    if (inside) return;

    if (viewKey(event)) return;
    if (mod) {
      if (key === "z") return handled(), event.shiftKey ? redo() : undo();
      if (key === "y") return handled(), redo();
      if (key === "a") return inUse ? undefined : (handled(), selectAll());
      if (key === "d") return inUse ? undefined : (handled(), duplicateSelection());
      if (event.code === "Backslash") return handled(), event.shiftKey ? togglePanel("left") : toggleBare();
      return;
    }
    // Shift A wraps what is selected in a container, and with Option takes the container away again.
    if (event.shiftKey && event.code === "KeyA") return inUse ? undefined : (handled(), event.altKey ? unwrapSelection() : wrapSelection());
    if (event.altKey) {
      const to = ALIGN_KEYS[event.code];
      if (!to || inUse) return;
      return handled(), align(to);
    }

    if (event.code === "Space") return holdSpace(event);
    // The list of shortcuts is part of what Command \\ puts away, so asking for it brings everything back.
    if (event.key === "?") return handled(), set({ help: !state.help, bare: false });

    const tool = event.shiftKey ? undefined : TOOL_KEYS[key];
    // With the components in use, the only keys left are the ones that pick another tool.
    if (inUse) return tool ? pick(tool) : undefined;

    switch (key) {
      case "backspace":
      case "delete":
        return handled(), deleteSelection();
      case "escape":
        if (state.editing) stopEditing();
        else if (state.tool !== "select") setTool("select");
        // Out of the selection one level at a time: to what holds it, then to the page, then to nothing.
        else stepOutSelection();
        return;
      case "tab":
        // Tab walks the things beside the selected one, but only while the keyboard is on the board. From a button or a field it moves on to the next control, as it does everywhere.
        if (onBoard(event) && stepBesideSelection(event.shiftKey)) handled();
        return;
      case "enter": {
        const only = state.selection.length === 1 ? state.items.find((item) => item.id === state.selection[0]) : undefined;
        // Shift Enter goes out to what holds the selection, and Enter on something that holds others goes in to the first of them, as in Figma.
        if (event.shiftKey) {
          if (!only || !isHeld(only)) return;
          handled();
          return stepOutSelection();
        }
        if (only?.type === "component" && stepInSelection()) return handled();
        if (only && emptyImage(only.id)) {
          handled();
          chooseImage(only.id);
        } else if (only && only.type !== "image") {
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
    }
    if (tool) pick(tool);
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
    if (get().details !== null || isTyping(event) || hasTextSelection() || componentsInUse()) return;
    const text = copyText();
    if (!text) return;
    event.clipboardData?.setData("text/plain", text);
    event.preventDefault();
    if (event.type === "cut") deleteSelection();
  };

  const onPaste = (event: ClipboardEvent) => {
    if (get().details !== null || isTyping(event) || componentsInUse()) return;
    const data = event.clipboardData;
    if (!data) return;
    const pictures = [...data.files].filter((file) => file.type.startsWith("image/"));
    event.preventDefault();
    // With one empty image selected, a pasted picture goes into it.
    if (pictures.length > 0) void addImages(pictures, undefined, get().selection.length === 1 ? get().selection[0] : undefined);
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
