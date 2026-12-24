import { watchEscape } from "./escape.ts";
import { addImages, align, bringTo, chooseImage, copyText, deleteSelection, duplicateSelection, emptyImage, nudge, pasteText, selectAll, setTool, startEditing, stepBesideSelection, stepInSelection, stepOutSelection, stopEditing, toggleBare, togglePanel, zoomStep, zoomTo, zoomToSelection } from "./actions.ts";
import { openSelectedDetails, partIsReadOnly, selectedPart, selectedPartBox, stepBesidePart, stepIntoPart, stepOutOfPart } from "./parts.ts";
import { groupAround } from "../../shared/groups.ts";
import { isHeld } from "../../shared/tree.ts";
import type { AlignTo } from "./items.ts";
import { redo, undo, zoomToFit } from "./board.ts";
import { closeDetails } from "./details.ts";
import { groupSelection, ungroupSelection } from "./groups.ts";
import { openMenuByKey } from "./menu.ts";
import { newScreen, unwrapSelection, wrapSelection } from "./layout.ts";
import { startPreview } from "./preview.ts";
import { get, selectionFellBack, set, type Tool } from "./store.ts";

const TOOL_KEYS: Readonly<Record<string, Tool>> = { v: "select", h: "hand", n: "note", t: "text", r: "shape", s: "section", a: "arrow", i: "image" };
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
 * True while the components have the board, which is in Preview. The keys
 * that change the board are off then, so a Delete meant for a text box
 * cannot take an item with it.
 */
function componentsInUse(): boolean {
  return get().tool === "interact";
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
  else if (event.code === "Digit2") {
    // To the part that is being looked at, when one is.
    const part = selectedPartBox();
    if (part) zoomToFit(part);
    else zoomToSelection();
  } else return false;
  event.preventDefault();
  return true;
}

/** Space is held to drag the view. */
function holdSpace(event: KeyboardEvent): void {
  event.preventDefault();
  if (!get().spaceHeld) set({ spaceHeld: true });
}

/**
 * The Menu key, and Shift F10, open the menu a right-click would. With the keyboard on a row or a tile it is that
 * one's, opened at the middle of it. With the keyboard on the board it is the menu for what is selected.
 */
function menuKey(event: KeyboardEvent, host: HTMLElement): void {
  const target = event.composedPath()[0];
  const canvas = host.shadowRoot?.querySelector(".m-canvas");
  if (onBoard(event)) {
    if (canvas) openMenuByKey(canvas);
    return;
  }
  if (!(target instanceof Element)) return;
  // What the keyboard is on hears it as it hears a right-click on its middle.
  const box = target.getBoundingClientRect();
  target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, composed: true, cancelable: true, clientX: Math.round(box.left + box.width / 2), clientY: Math.round(box.top + box.height / 2) }));
}

export function attachShortcuts(host: HTMLElement): () => void {
  // What a component on the board itself does with an Escape in Preview is watched as it is for a screen in its own frame.
  const escapes = watchEscape(window);
  const beforeEscape = (event: KeyboardEvent) => {
    if (event.key === "Escape" && componentsInUse()) escapes.before();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const mod = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    const state = get();
    const handled = () => event.preventDefault();
    if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
      // In Preview, where words are typed and inside a component, the key is not Matter's.
      if (componentsInUse() || isTyping(event) || inComponent(event)) return;
      return handled(), menuKey(event, host);
    }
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
      // One Escape goes back to editing, from a field or a button as much as from the board. A component that used the key itself, to shut a menu, say, keeps it.
      return escapes.after(event, (used) => {
        if (!used && get().tool === "interact") setTool("select");
      });
    }
    if (isTyping(event)) return;
    // Any other key pressed inside a component in use is the component's.
    if (inside) return;

    if (viewKey(event)) return;
    if (mod) {
      if (key === "z") return handled(), event.shiftKey ? redo() : undo();
      if (key === "y") return handled(), redo();
      if (key === "a") return inUse ? undefined : (handled(), selectAll());
      if (key === "d") return inUse ? undefined : (handled(), partIsReadOnly() || duplicateSelection());
      // Command G keeps what is selected together, and with Shift takes a selected group apart. With nothing selected the key is the browser's own.
      if (key === "g" && !inUse && state.selection.length > 0) return handled(), partIsReadOnly() || (event.shiftKey ? ungroupSelection() : groupSelection());
      if (event.code === "Backslash") return handled(), event.shiftKey ? togglePanel("left") : toggleBare();
      return;
    }
    // Shift A wraps what is selected in a container, and with Option takes the container away again.
    if (event.shiftKey && event.code === "KeyA") return inUse ? undefined : (handled(), partIsReadOnly() || (event.altKey ? unwrapSelection() : wrapSelection()));
    if (event.altKey) {
      // Option O opens what there is to know about the selected component, or about the component a selected part is one of.
      if (event.code === "KeyO" && !event.shiftKey && !inUse) return openSelectedDetails() ? handled() : undefined;
      const to = ALIGN_KEYS[event.code];
      if (!to || inUse) return;
      return handled(), partIsReadOnly() || align(to);
    }

    if (event.code === "Space") return holdSpace(event);
    // The list of shortcuts is part of what Command \\ puts away, so asking for it brings everything back.
    if (event.key === "?") return handled(), set({ help: !state.help, bare: false });

    const tool = event.shiftKey ? undefined : TOOL_KEYS[key];
    // With the components in use, the only keys left are the ones that pick another tool, which ends Preview.
    if (inUse) return tool ? setTool(tool) : undefined;
    // P tries the board, and F makes a screen at once.
    if (!event.shiftKey && key === "p") return startPreview();
    if (!event.shiftKey && key === "f") return newScreen();

    switch (key) {
      case "backspace":
      case "delete":
        handled();
        // A part is its component's to draw. And when the part that was selected has just gone away by itself, the key was meant for it: the component left selected stays.
        if (partIsReadOnly() || selectionFellBack()) return;
        return deleteSelection();
      case "escape":
        if (state.editing) stopEditing();
        else if (state.tool !== "select") setTool("select");
        // Out of the selection one level at a time: from a part to its component, to what holds it, then to the page, then to nothing.
        else if (!stepOutOfPart()) stepOutSelection();
        return;
      case "tab":
        // Tab walks the things beside the selected one, but only while the keyboard is on the board. From a button or a field it moves on to the next control, as it does everywhere.
        if (onBoard(event) && (stepBesidePart(event.shiftKey) || stepBesideSelection(event.shiftKey))) handled();
        return;
      case "enter": {
        const only = state.selection.length === 1 ? state.items.find((item) => item.id === state.selection[0]) : undefined;
        // Shift Enter goes out to what holds the selection, and Enter on something that holds others goes in to the first of them, as in Figma.
        if (event.shiftKey) {
          if (stepOutOfPart()) return handled();
          if (!(only && isHeld(only)) && groupAround(state.items, state.selection) === undefined) return;
          handled();
          return stepOutSelection();
        }
        // On a group it goes in, to the one in front.
        if (only?.type === "group") {
          handled();
          stepInSelection();
          return;
        }
        // On a component it goes in: to the first thing put in it, or else to the first part it draws. One with neither stays as it is: a component is used under Interact.
        if (only?.type === "component") {
          if ((selectedPart() === undefined && stepInSelection()) || stepIntoPart()) handled();
          return;
        }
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
        return handled(), partIsReadOnly() || nudge(event.shiftKey ? -10 : -1, 0);
      case "arrowright":
        return handled(), partIsReadOnly() || nudge(event.shiftKey ? 10 : 1, 0);
      case "arrowup":
        return handled(), partIsReadOnly() || nudge(0, event.shiftKey ? -10 : -1);
      case "arrowdown":
        return handled(), partIsReadOnly() || nudge(0, event.shiftKey ? 10 : 1);
      case "]":
        return void (partIsReadOnly() || bringTo("front"));
      case "[":
        return void (partIsReadOnly() || bringTo("back"));
    }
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
    if (get().details !== null || isTyping(event) || hasTextSelection() || componentsInUse()) return;
    // A part is not on the board to be copied or cut from it.
    if (partIsReadOnly()) return event.preventDefault();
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

  window.addEventListener("keydown", beforeEscape, true);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  document.addEventListener("copy", onCopy);
  document.addEventListener("cut", onCopy);
  document.addEventListener("paste", onPaste);
  return () => {
    escapes.stop();
    window.removeEventListener("keydown", beforeEscape, true);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onBlur);
    document.removeEventListener("copy", onCopy);
    document.removeEventListener("cut", onCopy);
    document.removeEventListener("paste", onPaste);
  };
}
