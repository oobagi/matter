import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "./Button";

/**
 * A button that opens a short list of actions under it. The list is drawn on
 * the page's <body> and placed from the window's corner, as most menus are,
 * so nothing the button sits in can cut it off.
 */
export function Menu({ label, items }: { label: string; items: readonly string[] }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);

  useEffect(() => {
    if (!at) return;
    const close = () => setAt(null);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    const onPress = (event: PointerEvent) => {
      if (event.target instanceof Node && (list.current?.contains(event.target) || anchor.current?.contains(event.target))) return;
      close();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPress);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPress);
    };
  }, [at]);

  const toggle = () => {
    const box = anchor.current?.getBoundingClientRect();
    setAt(at || !box ? null : { left: box.left, top: box.bottom + 4 });
  };

  return (
    <span ref={anchor} className="inline-flex">
      <Button kind="secondary" onClick={toggle}>
        {label}
      </Button>
      {at &&
        createPortal(
          <div ref={list} role="menu" aria-label={label} style={at} className="fixed z-50 flex w-48 flex-col rounded-xl bg-card p-1 text-sm text-ink shadow-lg ring-1 ring-line">
            {items.map((item) => (
              <button key={item} type="button" role="menuitem" onClick={() => setAt(null)} className="rounded-lg px-3 py-2 text-left hover:bg-ink/8">
                {item}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </span>
  );
}
