import { useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import type { LucideIcon } from "lucide-react";

interface TextFieldProps {
  value: string;
  /** Called on every keystroke when `live`, or else once the field is left or Enter is pressed. */
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  icon?: LucideIcon;
  /** Send every keystroke, for a search field or a control that redraws as you type. */
  live?: boolean;
  autoFocus?: boolean;
  /** Called when the field is left without a change, or Escape is pressed. */
  onCancel?: () => void;
  ref?: Ref<HTMLInputElement>;
}

/** One line of text. */
export function TextField({ value, onChange, label, placeholder, icon: Icon, live = false, autoFocus = false, onCancel, ref }: TextFieldProps) {
  const [draft, setDraft] = useState(value);
  const [seen, setSeen] = useState(value);
  const cancelled = useRef(false);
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
    if (!live && draft !== value) onChange(draft);
    else onCancel?.();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") event.currentTarget.blur();
    if (event.key === "Escape") {
      cancelled.current = true;
      setDraft(value);
      if (live) onChange("");
      onCancel?.();
      event.currentTarget.blur();
    }
    event.stopPropagation();
  };

  return (
    <label className="m-field">
      {Icon && <Icon size={14} strokeWidth={1.75} aria-hidden="true" className="m-field-lead" />}
      <input
        ref={ref}
        type="text"
        aria-label={label}
        placeholder={placeholder}
        value={live ? value : draft}
        autoFocus={autoFocus}
        spellCheck={false}
        onFocus={(event) => autoFocus && event.currentTarget.select()}
        onChange={(event) => (live ? onChange(event.target.value) : setDraft(event.target.value))}
        onBlur={commit}
        onKeyDown={onKeyDown}
      />
    </label>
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
