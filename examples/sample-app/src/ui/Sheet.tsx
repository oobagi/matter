import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button } from "./Button";

/** A button that opens a panel down the right side of the window, over a shade that covers the rest of it. */
export function Sheet({ label, title, children }: { label: string; title: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <>
      <Button kind="secondary" onClick={() => setOpen(true)}>
        {label}
      </Button>
      {open &&
        createPortal(
          <div role="dialog" aria-modal="true" aria-label={title} className="fixed top-0 left-0 z-50 h-screen w-screen bg-black/40" onClick={() => setOpen(false)}>
            <aside className="absolute top-0 right-0 flex h-full w-80 max-w-full flex-col gap-3 bg-card p-5 text-ink shadow-xl" onClick={(event) => event.stopPropagation()}>
              <h3 className="text-lg font-semibold">{title}</h3>
              {children}
              <div className="mt-auto flex justify-end">
                <Button kind="quiet" onClick={() => setOpen(false)}>
                  Close
                </Button>
              </div>
            </aside>
          </div>,
          document.body,
        )}
    </>
  );
}
