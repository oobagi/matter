import { useEffect, useRef, useState, type RefObject } from "react";

export interface ZoomActions {
  zoomIn(): void;
  zoomOut(): void;
  zoomToFit(): void;
  zoomTo100(): void;
  zoomToSelection(): void;
}

interface ZoomMenuProps {
  /** The canvas writes the current percentage straight into this element while zooming. */
  labelRef: RefObject<HTMLSpanElement | null>;
  actions: ZoomActions;
  hasSelection: boolean;
}

export function ZoomMenu({ labelRef, actions, hasSelection }: ZoomMenuProps) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const modifier = window.matter.platform === "darwin" ? "⌘" : "Ctrl+";

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const items: { label: string; shortcut: string; run(): void; disabled?: boolean }[] = [
    { label: "Zoom in", shortcut: `${modifier}+`, run: actions.zoomIn },
    { label: "Zoom out", shortcut: `${modifier}−`, run: actions.zoomOut },
    { label: "Zoom to fit", shortcut: "⇧1", run: actions.zoomToFit },
    { label: "Zoom to selection", shortcut: "⇧2", run: actions.zoomToSelection, disabled: !hasSelection },
    { label: "Zoom to 100%", shortcut: `${modifier}0`, run: actions.zoomTo100 },
  ];

  return (
    <div
      ref={container}
      className="absolute right-3 top-3 cursor-default"
      data-canvas-control
      // Keep presses here from reaching the canvas, where they would clear the selection.
      onPointerDown={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Zoom"
        onClick={() => setOpen((value) => !value)}
        className="flex h-8 items-center gap-1 rounded-md border border-line bg-panel pl-2.5 pr-1.5 tabular-nums outline-none hover:bg-hover focus-visible:ring-1 focus-visible:ring-accent"
      >
        <span ref={labelRef}>100%</span>
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="text-muted">
          <path d="M3 4.5 6 7.5 9 4.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <div role="menu" className="absolute right-0 mt-1 w-52 rounded-lg border border-line bg-panel p-1 shadow-lg">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                item.run();
                setOpen(false);
              }}
              className="flex h-7 w-full items-center justify-between rounded px-2 text-left outline-none hover:bg-hover focus-visible:bg-hover disabled:opacity-40 disabled:hover:bg-transparent"
            >
              <span>{item.label}</span>
              <span className="text-[11px] text-muted">{item.shortcut}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
