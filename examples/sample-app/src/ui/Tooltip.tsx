import { useRef, useState, type ReactNode } from "react";

/** How much room the words need over what they are about; with less, they go under it. */
const ROOM = 36;

/** Open a popover as it is put on the page. */
function open(element: HTMLDivElement | null) {
  if (element && !element.matches(":popover-open")) element.showPopover();
}

/**
 * A few words about what is under the pointer, shown over it while the
 * pointer or the keyboard is on it. The words are a popover the page opens
 * and shuts itself ("manual"), placed from the window's corner.
 */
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
      {at && (
        <div
          ref={open}
          popover="manual"
          role="tooltip"
          style={{ left: at.left, top: at.top }}
          className={`pointer-events-none inset-auto m-0 -translate-x-1/2 rounded-md border-0 bg-ink px-2 py-1 text-xs whitespace-nowrap text-page ${at.under ? "" : "-translate-y-full"}`}
        >
          {text}
        </div>
      )}
    </span>
  );
}
