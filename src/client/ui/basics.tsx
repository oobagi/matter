import { useCallback, useEffect, useRef, useState, type ButtonHTMLAttributes, type ComponentType, type ReactNode, type Ref } from "react";
import { shortcutLabel } from "../../shared/platform.ts";
import type { Side } from "./floating.ts";
import { Floating } from "./layer.tsx";

/** What draws an icon at a given size: one of Lucide's, or one of Matter's own from glyphs.tsx. */
export type IconType = ComponentType<{ size?: number; strokeWidth?: number; className?: string; "aria-hidden"?: "true" }>;

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}


export function Kbd({ shortcut }: { shortcut: string }) {
  return <kbd className="m-kbd">{shortcutLabel(shortcut)}</kbd>;
}

/** Sent to the window when the key caps come up over the controls. A tooltip that is open closes: the cap says the key, and the two would lie over each other. */
export const KEYS_SHOWN = "matter:keys-shown";

/**
 * Where the cap for a control's shortcut is drawn while its key is held, by `KeyHints`. `under` is the usual place,
 * on the control's lower edge. `over` is on its upper edge, for a row of buttons with another row right under it.
 * `before` is to its left, for a button at the end of a heading. `end` is inside the right end of a row or a field.
 */
export type KeysAt = "under" | "over" | "before" | "end";

/** How long the pointer rests on something before its tooltip shows. */
const SHOW_DELAY_MS = 450;
/** After one tooltip closes, the next opens at once for this long, so scanning a toolbar is quick. */
const WARM_MS = 400;
let lastHiddenAt = 0;

/** What closes each tooltip that is open or about to be. The rest wait for nothing, so a list with hundreds of buttons listens once and not hundreds of times. */
const upNow = new Set<() => void>();
let listening = false;

/** Have `giveWay` called when the key caps come up. The caps say the key, on the control itself, so a tooltip gives way to them. */
function watchKeys(giveWay: () => void): void {
  upNow.add(giveWay);
  if (listening) return;
  listening = true;
  window.addEventListener(KEYS_SHOWN, () => {
    for (const close of upNow) close();
    upNow.clear();
  });
}

interface TooltipProps {
  label: string;
  shortcut?: string;
  side?: Side;
  /** One element: the control the tooltip names. */
  children: ReactNode;
}

/** A control's name and shortcut, shown when the pointer rests on it. It adds no box of its own. */
export function Tooltip({ label, shortcut, side = "top", children }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLSpanElement>(null);
  const anchor = useRef<Element | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const giveWay = useCallback(() => {
    clearTimeout(timer.current);
    setOpen(false);
  }, []);

  const show = (delay: number) => {
    clearTimeout(timer.current);
    watchKeys(giveWay);
    anchor.current = wrapper.current?.firstElementChild ?? null;
    if (delay <= 0) setOpen(true);
    else timer.current = setTimeout(() => setOpen(true), delay);
  };
  const hide = () => {
    clearTimeout(timer.current);
    upNow.delete(giveWay);
    setOpen((wasOpen) => {
      if (wasOpen) lastHiddenAt = Date.now();
      return false;
    });
  };
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      upNow.delete(giveWay);
    },
    [giveWay],
  );

  return (
    <span
      ref={wrapper}
      style={{ display: "contents" }}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") show(Date.now() - lastHiddenAt < WARM_MS ? 0 : SHOW_DELAY_MS);
      }}
      onPointerLeave={hide}
      onPointerDown={hide}
      onFocus={(event) => {
        if ((event.target as Element).matches(":focus-visible")) show(0);
      }}
      onBlur={hide}
    >
      {children}
      {open && (
        <Floating anchor={anchor} side={side} align="center" gap={8} className="m-ui m-tooltip" role="tooltip">
          {label}
          {shortcut && <Kbd shortcut={shortcut} />}
        </Floating>
      )}
    </span>
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** `primary` is the one main action, in solid ink. `secondary` is a quiet fill. `ghost` has no fill until hovered. */
  variant?: "primary" | "secondary" | "ghost";
  icon?: IconType;
  /** Large is the toolbar's size, 36 px, for a tool that has its word on it. The default is 28 px. */
  size?: "medium" | "large";
  /** What its tooltip says, and the key that does the same. With neither it has no tooltip: its words say what it does. */
  tip?: string;
  /** The key that does the same. It is in the tooltip, and on the button while the key's modifier is held. */
  shortcut?: string;
  ref?: Ref<HTMLButtonElement>;
}

/** A button with words on it. For an icon alone, use IconButton. */
export function Button({ variant = "secondary", icon: Icon, size = "medium", tip, shortcut, className, children, type = "button", ref, ...rest }: ButtonProps) {
  const button = (
    <button ref={ref} type={type} className={cx("m-button", className)} data-variant={variant} data-size={size === "large" ? size : undefined} data-keys={shortcut} {...rest}>
      {Icon && <Icon size={size === "large" ? 18 : 14} strokeWidth={1.75} aria-hidden="true" />}
      {children}
    </button>
  );
  if (tip === undefined) return button;
  return (
    <Tooltip label={tip} {...(shortcut ? { shortcut } : {})}>
      {button}
    </Tooltip>
  );
}

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  icon: IconType;
  /** Names the button for the tooltip and for screen readers. */
  label: string;
  shortcut?: string;
  /** Where the cap for its shortcut is drawn. Left out, under it. */
  keysAt?: KeysAt;
  /** Large is the toolbar's size, 36 px. The default is 28 px. */
  size?: "medium" | "large";
  /** A tool that is on. */
  pressed?: boolean;
  tooltipSide?: Side;
  ref?: Ref<HTMLButtonElement>;
}

/** A button that is one icon. Its label shows as a tooltip. */
export function IconButton({ icon: Icon, label, shortcut, keysAt, size = "medium", pressed, tooltipSide = "top", className, type = "button", ref, ...rest }: IconButtonProps) {
  return (
    <Tooltip label={label} side={tooltipSide} {...(shortcut ? { shortcut } : {})}>
      <button ref={ref} type={type} className={cx("m-icon-button", className)} data-size={size} aria-label={label} aria-pressed={pressed} data-keys={shortcut} data-keys-at={shortcut ? keysAt : undefined} {...rest}>
        <Icon size={size === "large" ? 18 : 16} strokeWidth={1.75} aria-hidden="true" />
      </button>
    </Tooltip>
  );
}

export function Separator({ direction = "horizontal" }: { direction?: "horizontal" | "vertical" }) {
  return <span role="separator" className="m-separator" data-direction={direction} />;
}

/** A switch between on and off. */
export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (checked: boolean) => void; label: string }) {
  return <button type="button" role="switch" className="m-switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} />;
}

interface SegmentedProps<T extends string> {
  label: string;
  /** Undefined marks none of them, for a setting several things have different values of. */
  value: T | undefined;
  /** With an icon, a choice shows that alone, and its label and shortcut become its tooltip. */
  options: readonly { value: T; label: string; icon?: IconType; shortcut?: string }[];
  onChange: (value: T) => void;
  /** Large is the toolbar's size, 36 px. The default is 28 px, as wide as what holds it. Compact is 28 px and only as wide as its choices, for a bar. */
  size?: "medium" | "large" | "compact";
  tooltipSide?: Side;
}

/** A few choices side by side, one of them on. */
export function SegmentedControl<T extends string>({ label, value, options, onChange, size = "medium", tooltipSide = "top" }: SegmentedProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="m-segmented" data-size={size}>
      {options.map(({ value: choice, label: name, icon: Icon, shortcut }) => {
        const segment = (
          <button key={choice} type="button" role="radio" className="m-segment" aria-checked={choice === value} aria-label={Icon && name} data-keys={shortcut} onClick={() => onChange(choice)}>
            {Icon ? <Icon size={size === "large" ? 18 : 16} strokeWidth={1.75} aria-hidden="true" /> : name}
          </button>
        );
        if (!Icon) return segment;
        return (
          <Tooltip key={choice} label={name} side={tooltipSide} {...(shortcut ? { shortcut } : {})}>
            {segment}
          </Tooltip>
        );
      })}
    </div>
  );
}

interface SwatchesProps<T extends string> {
  label: string;
  value: T | undefined;
  /** One with `none` is the choice of no color at all, drawn empty with a line across it. */
  options: readonly { value: T; label: string; color?: string; none?: boolean }[];
  onChange: (value: T) => void;
  /** False leaves out the fill behind the row, where what holds it is a surface already: a bar or a popover. */
  tray?: boolean;
  tooltipSide?: Side;
}

/** A row of colors to pick one from. */
export function Swatches<T extends string>({ label, value, options, onChange, tray = true, tooltipSide = "top" }: SwatchesProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="m-swatches" data-tray={tray}>
      {options.map((option) => (
        <Tooltip key={option.value} label={option.label} side={tooltipSide}>
          <button type="button" role="radio" className="m-swatch" aria-checked={option.value === value} aria-label={option.label} data-none={option.none || undefined} style={option.none ? undefined : { background: option.color }} onClick={() => onChange(option.value)} />
        </Tooltip>
      ))}
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="m-empty">{children}</p>;
}

/** A label and its control on one line, for the properties panel. */
export function Property({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="m-property">
      <span className="m-property-label" title={label}>
        {label}
      </span>
      <div className="m-property-control">{children}</div>
    </div>
  );
}
