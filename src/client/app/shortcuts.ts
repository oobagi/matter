import { watchEscape } from "./escape.ts";
import { addImages, align, bringTo, chooseImage, copyText, deleteSelection, distribute, duplicateSelection, emptyImage, nextKind, nudge, pasteText, selectAll, selectedUnits, selectionParent, setTool, startEditing, stepBesideSelection, stepInSelection, stepOrder, stepOutSelection, stopEditing, toggleBare, toggleHidden, toggleLocked, togglePanel, toggleProperties, zoomStep, zoomTo, zoomToSelection } from "./actions.ts";
import { openSelectedDetails, partIsReadOnly, selectedPart, selectedPartBox, stepBesidePart, stepIntoPart, stepOutOfPart } from "./parts.ts";
import { groupAround } from "../../shared/groups.ts";
import { IS_MAC } from "../../shared/platform.ts";
import { isHeld } from "../../shared/tree.ts";
import type { AlignTo } from "./items.ts";
import { redo, undo, zoomToFit } from "./board.ts";
import { closeDetails } from "./details.ts";
import { groupSelection, ungroupSelection } from "./groups.ts";
import { codeOfSelection, deleteOpenBoard, duplicateOpenBoard, findComponent, foldSection, foldSelectedLayer, layersKey, goToBoard, goToProperties, goToStyleBar, moveOpenBoard, newBoard, renameOpenBoard, renameSelection, revertUnsavedTokens, saveUnsavedTokens, showTab, stepBoard, switchTheme } from "./keys.ts";
import { openMenuByKey } from "./menu.ts";
import { keyboardIsOn, watchKeyboard } from "./reach.ts";
import { newScreen, unwrapSelection, wrapSelection } from "./layout.ts";
import { startPreview } from "./preview.ts";
import { propertiesShown, setProperties } from "./sidebar.ts";
import { get, selectionFellBack, set, type Tool } from "./store.ts";

const TOOL_KEYS: Readonly<Record<string, Tool>> = { v: "select", h: "hand", n: "note", t: "text", r: "shape", s: "section", a: "arrow", i: "image" };
/** With Alt held. Read from the key's place on the keyboard, because Alt changes the letter it types. */
const ALIGN_KEYS: Readonly<Record<string, AlignTo>> = { KeyA: "left", KeyD: "right", KeyW: "top", KeyS: "bottom", KeyH: "center", KeyV: "middle" };

/** The letter of a key by its place on the keyboard, which Option does not change: `a` for KeyA. */
function letterAt(event: KeyboardEvent): string | undefined {
  return /^Key([A-Z])$/.exec(event.code)?.[1]?.toLowerCase();
}

/**
 * A key pressed with Option, and with Shift or without. Says whether it was
 * one of Matter's. The boards, the panels and the bars are reached this way,
 * since in a browser Command with a letter or a digit is mostly the
 * browser's own.
 */
function optionKey(event: KeyboardEvent, root: ParentNode): boolean {
  const digit = /^Digit([1-9])$/.exec(event.code)?.[1];
  if (event.shiftKey) {
    // The sections of the panels fold by their number, counted down the left panel and then the properties.
    if (digit) return foldSection(root, Number(digit)), true;
    switch (event.code) {
      case "KeyX":
        return codeOfSelection(true), true;
      case "KeyH":
        return void (partIsReadOnly() || distribute("x")), true;
      case "KeyV":
        return void (partIsReadOnly() || distribute("y")), true;
      case "KeyL":
        return foldSelectedLayer(root), true;
      case "Enter":
      case "NumpadEnter":
        return renameOpenBoard(), true;
      case "KeyB":
        return duplicateOpenBoard(), true;
      case "ArrowUp":
        return moveOpenBoard(-1), true;
      case "ArrowDown":
        return moveOpenBoard(1), true;
      case "Backspace":
      case "Delete":
        return deleteOpenBoard(), true;
    }
    return false;
  }
  // The first eight boards by their number, and the last one on 9.
  if (digit) return goToBoard(digit === "9" ? "last" : Number(digit) - 1), true;
  switch (event.code) {
    case "ArrowUp":
      return stepBoard(-1), true;
    case "ArrowDown":
      return stepBoard(1), true;
    case "KeyB":
      return newBoard(), true;
    case "KeyC":
      return showTab("components"), true;
    case "KeyL":
      // With Layers in sight already, its layers are folded shut.
      return layersKey(), true;
    case "KeyK":
      return showTab("tokens"), true;
    case "Backslash":
      return toggleProperties(), true;
    case "KeyE":
      return goToProperties(root), true;
    case "KeyY":
      return goToStyleBar(root), true;
    case "Enter":
    case "NumpadEnter":
      return void (partIsReadOnly() || renameSelection()), true;
    case "KeyX":
      return codeOfSelection(false), true;
    case "KeyO":
      // What there is to know about the selected component, or about the component a selected part is one of.
      return openSelectedDetails();
    case "KeyM":
      return switchTheme(root), true;
    case "KeyZ":
      return revertUnsavedTokens(), true;
    case "BracketRight":
      return void (partIsReadOnly() || stepOrder("forward")), true;
    case "BracketLeft":
      return void (partIsReadOnly() || stepOrder("backward")), true;
  }
  // With two or more things selected the letters line them up. With fewer, Option A, S, H and V are the tools those letters are.
  const to = ALIGN_KEYS[event.code];
  if (to && selectedUnits() >= 2) return void (partIsReadOnly() || align(to)), true;
  return false;
}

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
    if (event.altKey) return false;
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
  } else if (event.code === "Digit3" && !componentsInUse()) zoomTo(0.5);
  else if (event.code === "Digit4" && !componentsInUse()) zoomTo(2);
  else return false;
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
  const root = host.shadowRoot as ShadowRoot;
  const unwatch = watchKeyboard(root);
  // What a component on the board itself does with an Escape in Preview is watched as it is for a screen in its own frame.
  const escapes = watchEscape(window);
  const beforeEscape = (event: KeyboardEvent) => {
    if (event.key === "Escape" && componentsInUse()) escapes.before();
  };
  /**
   * Command S writes the tokens that were changed. A board saves itself, so the browser's own Save has nothing to
   * add here. It is heard before anything else, since a field keeps the keys typed in it to itself.
   */
  const onSaveKey = (event: KeyboardEvent) => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "s") return;
    // In Preview, and inside one of the project's components, the key is not Matter's.
    if (componentsInUse() || inComponent(event)) return;
    event.preventDefault();
    const target = event.composedPath()[0];
    // A value still being typed in a panel is taken first, as leaving its field takes it.
    if (isTyping(event) && target instanceof HTMLElement && target.closest(".m-panel")) target.blur();
    saveUnsavedTokens();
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
      if (mod && event.code === "Backslash") return handled(), event.shiftKey ? togglePanel() : toggleBare();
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
    const target = event.composedPath()[0];
    if (isTyping(event)) return;
    // Any other key pressed inside a component in use is the component's.
    if (inside) return;

    // The control the keyboard was taken to, with Tab or with a key that goes to a panel. Enter and Space press it, and Escape leaves it.
    const onControl = keyboardIsOn(target);

    if (viewKey(event)) return;
    if (mod) {
      // Control with Alt is AltGr on many keyboards, which types a letter. No shortcut uses both.
      if (event.altKey) return;
      if (key === "z") return handled(), event.shiftKey ? redo() : undo();
      if (key === "y") return handled(), redo();
      if (key === "a") return inUse ? undefined : (handled(), selectAll());
      if (key === "d") return inUse ? undefined : (handled(), partIsReadOnly() || duplicateSelection());
      // Command G keeps what is selected together, and with Shift takes a selected group apart. With nothing selected the key is the browser's own.
      if (key === "g" && !inUse && state.selection.length > 0) return handled(), partIsReadOnly() || (event.shiftKey ? ungroupSelection() : groupSelection());
      if (event.code === "Backslash") return handled(), event.shiftKey ? togglePanel() : toggleBare();
      // Shift Command L locks what is selected and Shift Command H hides it, as in Figma, and the same key takes that off again. With nothing selected the key is the browser's own.
      if (event.shiftKey && (key === "l" || key === "h") && !inUse && state.selection.length > 0) return handled(), partIsReadOnly() || (key === "l" ? toggleLocked() : toggleHidden());
      // Command Delete takes a section away and leaves what is in it. On anything else it is Delete.
      if ((key === "backspace" || key === "delete") && !inUse && !onControl) return handled(), partIsReadOnly() || selectionFellBack() || deleteSelection(true);
      return;
    }
    // Shift A wraps what is selected in a container, and with Option takes the container away again.
    if (event.shiftKey && event.code === "KeyA") return inUse ? undefined : (handled(), partIsReadOnly() || (event.altKey ? unwrapSelection() : wrapSelection()));
    // The list of shortcuts is part of what Command \\ puts away, so asking for it brings everything back. Option changes what Shift / types, so it is read by its place too.
    const asksHelp = event.key === "?" || (event.altKey && event.shiftKey && event.code === "Slash");
    if (event.altKey) {
      // In Preview the keys with Option are off, as every key that changes the board is.
      if (inUse) return;
      if (optionKey(event, root)) return handled();
      if (asksHelp) return handled(), set({ help: !state.help, bare: false });
      // Option with a plain key does what the key alone does: a tool, a screen, Preview, and the field that finds a component.
      if (event.shiftKey) return;
    }

    if (event.code === "Space") return onControl ? undefined : holdSpace(event);
    if (asksHelp) return handled(), set({ help: !state.help, bare: false });

    // With Option held the letter is read by the key's place, since Option changes what it types.
    const letter = event.altKey ? letterAt(event) : key;
    const tool = event.shiftKey || letter === undefined ? undefined : TOOL_KEYS[letter];
    /** A tool's key picks the tool. Pressed again, Shape goes to the next shape and Connector to the next kind of line. */
    const pick = (next: Tool) => (next === get().tool && (next === "shape" || next === "arrow") ? nextKind(next) : setTool(next));
    // With the components in use, the only keys left are the ones that pick another tool, which ends Preview.
    if (inUse) return tool ? setTool(tool) : undefined;
    // P tries the board, and F makes a screen at once.
    if (!event.shiftKey && (letter === "p" || letter === "f")) {
      if (event.altKey) handled();
      return letter === "p" ? startPreview() : newScreen();
    }
    // The slash puts the keyboard in the field that finds a component.
    if (!event.shiftKey && event.code === "Slash") return handled(), findComponent(root);
    if (event.altKey) {
      if (!tool) return;
      handled();
      return pick(tool);
    }

    switch (key) {
      case "backspace":
      case "delete":
        handled();
        // A part is its component's to draw. And when the part that was selected has just gone away by itself, the key was meant for it: the component left selected stays.
        if (partIsReadOnly() || selectionFellBack()) return;
        return deleteSelection();
      case "escape":
        // From a control the keyboard was taken to, Escape comes back to the board and changes nothing on it.
        if (onControl && target instanceof HTMLElement) return target.blur();
        if (state.editing) stopEditing();
        else if (state.tool !== "select") setTool("select");
        // The properties close before anything is let go of, so the first Escape leaves the thing selected.
        else if (propertiesShown(state)) setProperties(false);
        // Out of the selection one level at a time: from a part to its component, to what holds it, then to the page, then to nothing.
        else if (!stepOutOfPart()) stepOutSelection();
        return;
      case "tab":
        // Tab walks the things beside the selected one, but only while the keyboard is on the board. From a button or a field it moves on to the next control, as it does everywhere.
        if (onBoard(event) && (stepBesidePart(event.shiftKey) || stepBesideSelection(event.shiftKey))) handled();
        return;
      case "enter": {
        // On a control the keyboard was taken to, Enter presses the control.
        if (onControl) return;
        const only = state.selection.length === 1 ? state.items.find((item) => item.id === state.selection[0]) : undefined;
        // Shift Enter goes out to what holds the selection, and Enter on something that holds others goes in to the first of them, as in Figma.
        if (event.shiftKey) {
          if (stepOutOfPart()) return handled();
          if (!(only && isHeld(only)) && groupAround(state.items, state.selection) === undefined && selectionParent() === undefined) return;
          handled();
          return stepOutSelection(true);
        }
        // On a group it goes in, to the one in front.
        if (only?.type === "group") {
          handled();
          stepInSelection();
          return;
        }
        // On a section or a screen with something in it, it goes in. An empty one is named.
        if ((only?.type === "section" || only?.type === "frame") && stepInSelection()) return handled();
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
    }
    // The brackets are read by their place: on many keyboards they are typed with Option, which is a shortcut of its own here.
    if (!event.shiftKey && event.code === "BracketRight") return void (partIsReadOnly() || bringTo("front"));
    if (!event.shiftKey && event.code === "BracketLeft") return void (partIsReadOnly() || bringTo("back"));
    if (tool) pick(tool);
  };

  const onKeyUp = (event: KeyboardEvent) => {
    if (event.code === "Space" && get().spaceHeld) set({ spaceHeld: false });
    // Off a Mac, letting go of Alt puts the keyboard on the browser's menu. Alt is held here for the key caps and the shortcuts, so that is stopped.
    if (!IS_MAC && event.key === "Alt" && !isTyping(event) && !inComponent(event)) event.preventDefault();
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
  window.addEventListener("keydown", onSaveKey, true);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  document.addEventListener("copy", onCopy);
  document.addEventListener("cut", onCopy);
  document.addEventListener("paste", onPaste);
  return () => {
    unwatch();
    escapes.stop();
    window.removeEventListener("keydown", beforeEscape, true);
    window.removeEventListener("keydown", onSaveKey, true);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onBlur);
    document.removeEventListener("copy", onCopy);
    document.removeEventListener("cut", onCopy);
    document.removeEventListener("paste", onPaste);
  };
}
