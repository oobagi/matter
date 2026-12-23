import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { Kbd, type IconType } from "./basics.tsx";
import type { Align, Side } from "./floating.ts";
import { Floating } from "./layer.tsx";

const MenuContext = createContext<() => void>(() => {});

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
  children: ReactNode;
}

/** A list of actions that opens from a button. */
export function Menu({ trigger, side = "bottom", align = "start", children }: MenuProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    const first = list.current?.querySelector<HTMLElement>("[aria-checked='true']") ?? list.current?.querySelector<HTMLElement>("[role^='menuitem']");
    first?.focus({ preventScroll: true });
    const onPointerDown = (event: PointerEvent) => {
      const path = event.composedPath();
      if (list.current && !path.includes(list.current) && button.current && !path.includes(button.current)) setOpen(false);
    };
    // The window hears presses on the canvas and in the project's components alike.
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [open]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    const items = [...(list.current?.querySelectorAll<HTMLElement>("[role^='menuitem']") ?? [])];
    const root = list.current?.getRootNode() as ShadowRoot | Document | undefined;
    const at = items.indexOf(root?.activeElement as HTMLElement);
    if (event.key === "ArrowDown") items[(at + 1) % items.length]?.focus();
    else if (event.key === "ArrowUp") items[(at - 1 + items.length) % items.length]?.focus();
    else if (event.key === "Escape" || event.key === "Tab") {
      setOpen(false);
      button.current?.focus();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <>
      {trigger({ ref: button, onClick: () => setOpen((was) => !was), "aria-expanded": open, "aria-haspopup": "menu" })}
      {open && (
        <Floating anchor={button} side={side} align={align} className="m-ui m-surface m-menu" role="menu" ref={list}>
          <MenuContext value={close}>
            <div style={{ display: "contents" }} onKeyDown={onKeyDown}>
              {children}
            </div>
          </MenuContext>
        </Floating>
      )}
    </>
  );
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
    <Floating anchor={anchor} side={side} align={align} gap={gap} className={`m-ui m-surface m-popover${className ? ` ${className}` : ""}`} role="dialog" label={label} size={size} follow={follow} ref={box}>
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
  children: ReactNode;
}

export function MenuItem({ onSelect, icon: Icon, shortcut, danger = false, checked, children }: MenuItemProps) {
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
      {checked !== undefined && <span className="m-menu-check">{checked && <Check size={14} strokeWidth={2} aria-hidden="true" />}</span>}
      {Icon && <Icon size={14} strokeWidth={1.75} aria-hidden="true" />}
      <span className="m-menu-label">{children}</span>
      {shortcut && <Kbd shortcut={shortcut} />}
    </button>
  );
}

interface SelectProps<T extends string> {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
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
        <MenuItem key={option.value} checked={option.value === value} onSelect={() => onChange(option.value)}>
          {option.label}
        </MenuItem>
      ))}
    </Menu>
  );
}
