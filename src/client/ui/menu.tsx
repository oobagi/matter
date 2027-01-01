import { Children, createContext, Fragment, isValidElement, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Kbd, Separator, type IconType } from "./basics.tsx";
import type { Align, Side } from "./floating.ts";
import { Floating } from "./layer.tsx";

const MenuContext = createContext<() => void>(() => {});

interface MenuListProps {
  /** The box the list is drawn in. */
  box: RefObject<HTMLDivElement | null>;
  /** A press on this is its own and does not close the menu: the button it opened from. */
  spare?: RefObject<Element | null>;
  /** True for a menu at the pointer: the wheel, or a look away from the window, closes it. */
  alone?: boolean;
  /** It closes. With `back` an item was chosen, or it was left by Escape or Tab, and the keyboard goes back to where it was. A press elsewhere takes the keyboard with it. */
  onClose: (back: boolean) => void;
  children: ReactNode;
}

/** What is inside a menu: its items, the arrow keys that walk them, and what closes it. Menu and ContextMenu both draw it. */
function MenuList({ box, spare, alone = false, onClose, children }: MenuListProps) {
  const latest = useRef(onClose);
  useEffect(() => {
    latest.current = onClose;
  }, [onClose]);

  useEffect(() => {
    // It takes the keyboard once it is placed: until then it is not yet seen, and nothing unseen can.
    const frame = requestAnimationFrame(() => {
      const first = box.current?.querySelector<HTMLElement>("[aria-checked='true']") ?? box.current?.querySelector<HTMLElement>("[role^='menuitem']");
      first?.focus({ preventScroll: true });
    });
    const outside = (event: Event) => {
      const path = event.composedPath();
      return box.current !== null && !path.includes(box.current) && !(spare?.current && path.includes(spare.current));
    };
    const onPointerDown = (event: PointerEvent) => {
      if (outside(event)) latest.current(false);
    };
    const onWheel = (event: WheelEvent) => {
      if (outside(event)) latest.current(false);
    };
    const onBlur = () => latest.current(false);
    // The window hears presses on the canvas and in the project's components alike.
    window.addEventListener("pointerdown", onPointerDown, true);
    if (alone) {
      window.addEventListener("wheel", onWheel, true);
      window.addEventListener("blur", onBlur);
    }
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("wheel", onWheel, true);
      window.removeEventListener("blur", onBlur);
    };
  }, [box, spare, alone]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    const items = [...(box.current?.querySelectorAll<HTMLElement>("[role^='menuitem']") ?? [])];
    const root = box.current?.getRootNode() as ShadowRoot | Document | undefined;
    const at = items.indexOf(root?.activeElement as HTMLElement);
    if (event.key === "ArrowDown") items[(at + 1) % items.length]?.focus();
    else if (event.key === "ArrowUp") items[(at - 1 + items.length) % items.length]?.focus();
    else if (event.key === "Escape" || event.key === "Tab") onClose(true);
    else {
      // Enter and Space press the item the keyboard is on, and no key is the board's while a menu has the keyboard.
      event.stopPropagation();
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <MenuContext value={() => onClose(true)}>
      <div style={{ display: "contents" }} onKeyDown={onKeyDown}>
        {children}
      </div>
    </MenuContext>
  );
}

interface TriggerProps {
  ref: RefObject<HTMLButtonElement | null>;
  onClick: () => void;
  "aria-expanded": boolean;
  "aria-haspopup": "menu";
}

interface MenuProps {
  /** Draws the button that opens the menu. Spread the props onto it. */
  trigger: (props: TriggerProps) => ReactNode;
  side?: Side;
  align?: Align;
  /** What it lines up with, when that is the bar the button is in and not the button itself. */
  anchor?: RefObject<Element | null>;
  /** How far from that it opens. */
  gap?: number;
  children: ReactNode;
}

/** A list of actions that opens from a button. */
export function Menu({ trigger, side = "bottom", align = "start", anchor, gap = 6, children }: MenuProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const close = (back: boolean) => {
    setOpen(false);
    if (back) button.current?.focus();
  };

  return (
    <>
      {trigger({ ref: button, onClick: () => setOpen((was) => !was), "aria-expanded": open, "aria-haspopup": "menu" })}
      {open && (
        <Floating anchor={anchor ?? button} side={side} align={align} gap={gap} className="m-ui m-surface m-menu" role="menu" ref={list}>
          <MenuList box={list} spare={button} onClose={close}>
            {children}
          </MenuList>
        </Floating>
      )}
    </>
  );
}

/** What has the keyboard, looked for through every shadow root. */
function activeElement(): HTMLElement | null {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active instanceof HTMLElement ? active : null;
}

interface ContextMenuProps {
  /** Where the pointer was, as a point of the window. */
  at: { x: number; y: number };
  onClose: () => void;
  /** What it is a menu for, for screen readers. */
  label: string;
  children: ReactNode;
}

/**
 * A list of actions for the thing under the pointer, opened there by a
 * right-click. It has no icons, and its keys are at the right. Whoever opens
 * it keeps only one open at a time.
 */
export function ContextMenu({ at, onClose, label, children }: ContextMenuProps) {
  const list = useRef<HTMLDivElement>(null);
  /** What had the keyboard, which gets it back when the menu is left with Escape or an item is chosen. */
  const before = useRef<HTMLElement | null>(null);
  useEffect(() => {
    before.current = activeElement();
  }, []);
  const close = (back: boolean) => {
    onClose();
    if (back && before.current?.isConnected) before.current.focus({ preventScroll: true });
  };
  return (
    <Floating at={at} side="bottom" align="start" gap={2} className="m-ui m-surface m-menu" role="menu" label={label} ref={list}>
      <MenuList box={list} alone onClose={close}>
        {children}
      </MenuList>
    </Floating>
  );
}

/** One group of a menu's items, for `MenuGroups`. What cannot be done is not listed: leave it out, or give `false` for it. */
export function MenuGroup({ children }: { children?: ReactNode }) {
  return children;
}

/**
 * The items of a menu in groups, with a line between one group and the
 * next. A group with nothing listed in it is left out, and its line with
 * it, so a line never has nothing on one side.
 */
export function MenuGroups({ children }: { children: ReactNode }) {
  const groups = Children.toArray(children)
    .map((group) => (isValidElement<{ children?: ReactNode }>(group) ? Children.toArray(group.props.children) : []))
    .filter((items) => items.length > 0);
  return groups.map((items, index) => (
    <Fragment key={index}>
      {index > 0 && <Separator direction="horizontal" />}
      {items}
    </Fragment>
  ));
}

interface PopoverProps {
  open: boolean;
  onClose: () => void;
  /** The button it opens from. A press on it is left to the button. */
  anchor: RefObject<HTMLElement | null>;
  label: string;
  side?: Side;
  align?: Align;
  /** Compact is one row of choices, as tall as a bar. */
  size?: "compact";
  /** How far from its button it opens. */
  gap?: number;
  /** Pinned, it stays for as long as `open` says: a press elsewhere and Escape leave it be. */
  pinned?: boolean;
  /** Where its button is, said in any way, when the button can move while this is open. */
  follow?: string;
  className?: string;
  children: ReactNode;
}

/** A box of anything that opens from a button, and closes on Escape or a press elsewhere. */
export function Popover({ open, onClose, anchor, label, side = "top", align = "center", size, gap = 10, pinned = false, follow, className, children }: PopoverProps) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || pinned) return;
    const onPointerDown = (event: PointerEvent) => {
      const path = event.composedPath();
      if (box.current && !path.includes(box.current) && anchor.current && !path.includes(anchor.current)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open, pinned, onClose, anchor]);

  if (!open) return null;
  return (
    <Floating anchor={anchor} side={side} align={align} gap={gap} className={`m-ui m-surface m-popover${className ? ` ${className}` : ""}`} role="dialog" label={label} size={size} follow={follow} pinned={pinned} ref={box}>
      {children}
    </Floating>
  );
}

interface MenuItemProps {
  onSelect: () => void;
  icon?: IconType;
  shortcut?: string;
  danger?: boolean;
  /** Set for a choice in a list of choices; true draws the check. */
  checked?: boolean;
  /** True for an action in a menu that has choices too: it keeps the room of the check, so all the names line up. */
  indent?: boolean;
  children: ReactNode;
}

export function MenuItem({ onSelect, icon: Icon, shortcut, danger = false, checked, indent = false, children }: MenuItemProps) {
  const close = useContext(MenuContext);
  return (
    <button
      type="button"
      role={checked === undefined ? "menuitem" : "menuitemradio"}
      aria-checked={checked}
      className="m-menu-item"
      data-danger={danger}
      onClick={() => {
        close();
        onSelect();
      }}
    >
      {(checked !== undefined || indent) && <span className="m-menu-check">{checked && <Check size={14} strokeWidth={2} aria-hidden="true" />}</span>}
      {Icon && <Icon size={14} strokeWidth={1.75} aria-hidden="true" />}
      <span className="m-menu-label">{children}</span>
      {shortcut && <Kbd shortcut={shortcut} />}
    </button>
  );
}

interface SelectProps<T extends string> {
  label: string;
  value: T;
  /** `apart` puts a line before an option, where another kind of choice starts. */
  options: readonly { value: T; label: string; apart?: boolean }[];
  onChange: (value: T) => void;
}

/** Pick one from a list that opens. */
export function Select<T extends string>({ label, value, options, onChange }: SelectProps<T>) {
  const current = options.find((option) => option.value === value);
  return (
    <Menu
      align="end"
      trigger={(props) => (
        <button type="button" className="m-select" aria-label={label} {...props}>
          <span className="m-select-value">{current?.label ?? value}</span>
          <ChevronsUpDown size={12} strokeWidth={1.75} aria-hidden="true" />
        </button>
      )}
    >
      {options.map((option) => (
        <Fragment key={option.value}>
          {option.apart && <Separator />}
          <MenuItem checked={option.value === value} onSelect={() => onChange(option.value)}>
            {option.label}
          </MenuItem>
        </Fragment>
      ))}
    </Menu>
  );
}
