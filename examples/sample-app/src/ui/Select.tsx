import { useRef } from "react";

/**
 * A choice of one from a list. The list is the browser's own popover, which
 * is drawn over everything else on the page, and is placed under the button
 * when it opens.
 */
export function Select({ label, options, value, onChange }: { label: string; options: readonly string[]; value: string; onChange: (value: string) => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  // The browser shuts an open list on any press outside it, the button included. A click that began on an open list has done its work by then.
  const wasOpen = useRef(false);

  const open = () => {
    const box = button.current?.getBoundingClientRect();
    const element = list.current;
    if (!box || !element || wasOpen.current) return;
    element.style.left = `${box.left}px`;
    element.style.top = `${box.bottom + 4}px`;
    element.style.minWidth = `${box.width}px`;
    element.showPopover();
  };

  return (
    <div className="inline-flex flex-col gap-1 text-sm">
      <span className="text-ink/65">{label}</span>
      <button ref={button} type="button" aria-haspopup="listbox" aria-label={`${label}: ${value}`} onPointerDown={() => (wasOpen.current = list.current?.matches(":popover-open") === true)} onClick={open} className="inline-flex h-9 min-w-40 items-center justify-between gap-3 rounded-lg bg-card px-3 text-ink ring-1 ring-line">
        {value}
        <span aria-hidden="true" className="text-ink/50">
          ▾
        </span>
      </button>
      <div ref={list} popover="auto" role="listbox" aria-label={label} className="inset-auto m-0 flex-col rounded-xl border-0 bg-card p-1 text-sm text-ink shadow-lg ring-1 ring-line open:flex">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            role="option"
            aria-selected={option === value}
            onClick={() => {
              onChange(option);
              list.current?.hidePopover();
            }}
            className="rounded-lg px-3 py-2 text-left hover:bg-ink/8 aria-selected:font-semibold"
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}
