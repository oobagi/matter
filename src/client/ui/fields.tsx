import { useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type Ref } from "react";
import type { IconType } from "./basics.tsx";

interface TextFieldProps {
  value: string;
  /** Called on every keystroke when `live` or `search`, or else once the field is left or Enter is pressed. */
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  icon?: IconType;
  /** Send every keystroke, for a control that redraws as you type. Escape puts back what the field held when it was entered. */
  live?: boolean;
  /** A search field: every keystroke is sent, and Escape empties it. */
  search?: boolean;
  autoFocus?: boolean;
  /** Called when the field is left without a change, or Escape is pressed. */
  onCancel?: () => void;
  /** The key that puts the keyboard in the field. Its cap is drawn at the end of the field while the key's modifier is held. */
  shortcut?: string;
  ref?: Ref<HTMLInputElement>;
}

/** One line of text. */
export function TextField({ value, onChange, label, placeholder, icon: Icon, live = false, search = false, autoFocus = false, onCancel, shortcut, ref }: TextFieldProps) {
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  const cancelled = useRef(false);
  const entered = useRef(value);
  const sends = live || search;
  // When the value changes from outside, the draft starts over from it.
  if (seen !== value) {
    setSeen(value);
    setDraft(value);
  }

  const commit = () => {
    if (cancelled.current) {
      cancelled.current = false;
      return;
    }
    if (!sends && draft !== value) {
      onChange(draft);
      // A value that is kept comes back as `value`. One that is refused leaves the field showing what still holds.
      setDraft(value);
    } else onCancel?.();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") event.currentTarget.blur();
    if (event.key === "Escape") {
      cancelled.current = true;
      setDraft(value);
      if (search) onChange("");
      else if (live && value !== entered.current) onChange(entered.current);
      onCancel?.();
      event.currentTarget.blur();
    }
    event.stopPropagation();
  };

  return (
    <label className="m-field" data-keys={shortcut} data-keys-at={shortcut ? "end" : undefined}>
      {Icon && <Icon size={14} strokeWidth={1.75} aria-hidden="true" className="m-field-lead" />}
      <input
        ref={ref}
        type="text"
        aria-label={label}
        placeholder={placeholder}
        value={sends ? value : draft}
        autoFocus={autoFocus}
        spellCheck={false}
        onFocus={(event) => {
          entered.current = value;
          if (autoFocus) event.currentTarget.select();
        }}
        onChange={(event) => (sends ? onChange(event.target.value) : setDraft(event.target.value))}
        onBlur={commit}
        onKeyDown={onKeyDown}
      />
    </label>
  );
}

interface ColorFieldProps {
  label: string;
  /** The value as it is written, which can be typed over. */
  value: string;
  /** The color the value comes to, written any way CSS allows. It paints the swatch. */
  color: string;
  /** The same color as `#rrggbb`, which is where the picker starts. */
  hex: string;
  onChange: (value: string) => void;
  /** A color chosen in the picker, as `#rrggbb`. Called again and again while it is dragged. */
  onPick: (hex: string) => void;
}

/** A color: one field that holds a swatch, which opens the picker, and the value to type. */
export function ColorField({ label, value, color, hex, onChange, onPick }: ColorFieldProps) {
  return (
    <span className="m-field m-color-field">
      <label className="m-color-swatch" style={{ "--m-swatch": color } as CSSProperties}>
        <input type="color" aria-label={`Pick ${label}`} value={hex} onChange={(event) => onPick(event.target.value)} />
      </label>
      <TextField label={label} value={value} onChange={onChange} />
    </span>
  );
}

interface NumberFieldProps {
  /** Undefined shows the placeholder, for a size the item works out itself. */
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  label: string;
  /** A letter or two shown before the number, such as X or W. */
  lead?: ReactNode;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: number;
  /** True when the field may be emptied, which sends undefined. */
  optional?: boolean;
}

function clamp(value: number, min?: number, max?: number): number {
  return Math.min(max ?? Infinity, Math.max(min ?? -Infinity, value));
}

/** A number you type or step with the arrow keys. */
export function NumberField({ value, onChange, label, lead, placeholder, min, max, step = 1, optional = false }: NumberFieldProps) {
  const shown = value === undefined ? "" : String(Math.round(value * 100) / 100);
  const [draft, setDraft] = useState(shown);
  const [seen, setSeen] = useState(shown);
  if (seen !== shown) {
    setSeen(shown);
    setDraft(shown);
  }

  const commit = (text: string) => {
    if (text.trim() === "") {
      if (optional) onChange(undefined);
      else setDraft(shown);
      return;
    }
    const parsed = Number(text);
    if (!Number.isFinite(parsed)) return setDraft(shown);
    const next = clamp(parsed, min, max);
    if (next !== value) onChange(next);
    setDraft(String(next));
  };

  return (
    <label className="m-field">
      {lead !== undefined && <span className="m-field-lead">{lead}</span>}
      <input
        type="text"
        inputMode="decimal"
        aria-label={label}
        placeholder={placeholder}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => draft !== shown && commit(draft)}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") {
            setDraft(shown);
            event.currentTarget.blur();
          }
          if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            const by = (event.key === "ArrowUp" ? step : -step) * (event.shiftKey ? 10 : 1);
            commit(String((Number(draft) || 0) + by));
          }
          event.stopPropagation();
        }}
      />
    </label>
  );
}
