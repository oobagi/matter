import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "./Button";

/** How long a toast stays. */
const STAYS_MS = 4000;

/** A button whose press is answered by a short message at the bottom of the window, which goes by itself. */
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
      {shown > 0 &&
        createPortal(
          <div role="status" className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-sm whitespace-nowrap text-page shadow-lg">
            {message}
          </div>,
          document.body,
        )}
    </>
  );
}
