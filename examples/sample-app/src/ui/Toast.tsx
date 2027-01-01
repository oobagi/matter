import { useEffect, useState } from "react";
import { Button } from "./Button";

/** How long a toast stays. */
const STAYS_MS = 4000;

/** Open a popover as it is put on the page. */
function open(element: HTMLDivElement | null) {
  if (element && !element.matches(":popover-open")) element.showPopover();
}

/**
 * A button whose press is answered by a short message at the bottom of the
 * window, which goes by itself. The message is a popover the page opens and
 * shuts itself ("manual"): the browser draws it over everything else, and
 * neither Escape nor a press elsewhere shuts it.
 */
export function ToastButton({ label, message }: { label: string; message: string }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (shown === 0) return;
    const timer = setTimeout(() => setShown(0), STAYS_MS);
    return () => clearTimeout(timer);
  }, [shown]);
  return (
    <>
      <Button onClick={() => setShown(shown + 1)}>{label}</Button>
      {shown > 0 && (
        <div ref={open} popover="manual" role="status" className="inset-auto bottom-4 left-1/2 m-0 -translate-x-1/2 rounded-full border-0 bg-ink px-4 py-2 text-sm whitespace-nowrap text-page shadow-lg">
          {message}
        </div>
      )}
    </>
  );
}
