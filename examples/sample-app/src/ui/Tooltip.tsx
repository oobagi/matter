import { useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** How much room the words need over what they are about; with less, they go under it. */
const ROOM = 36;

/** A few words about what is under the pointer, shown over it while the pointer or the keyboard is on it. */
export function Tooltip({ text, children }: { text: string; children: ReactNode }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [at, setAt] = useState<{ left: number; top: number; under: boolean } | null>(null);
  const show = () => {
    const box = anchor.current?.getBoundingClientRect();
    if (!box) return;
    const under = box.top < ROOM;
    setAt({ left: box.left + box.width / 2, top: under ? box.bottom + 6 : box.top - 6, under });
  };
  const hide = () => setAt(null);
  return (
    <span ref={anchor} className="inline-flex" onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>
      {children}
      {at &&
        createPortal(
          <div
            role="tooltip"
            style={{ left: at.left, top: at.top }}
            className={`pointer-events-none fixed z-50 -translate-x-1/2 rounded-md bg-ink px-2 py-1 text-xs whitespace-nowrap text-page ${at.under ? "" : "-translate-y-full"}`}
          >
            {text}
          </div>,
          document.body,
        )}
    </span>
  );
}
