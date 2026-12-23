import { createContext, useContext, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { placeFloating, type Align, type Side } from "./floating.ts";

/** The element menus and tooltips are drawn in, above everything else in Matter's shadow root. */
export const LayerContext = createContext<HTMLElement | null>(null);

interface FloatingProps {
  anchor: RefObject<Element | null>;
  side?: Side;
  align?: Align;
  gap?: number;
  className: string;
  role?: string;
  /** Names it for screen readers, when it has no heading of its own. */
  label?: string;
  /** Written on it as `data-size`, for the style sheet. */
  size?: string | undefined;
  /** Where the anchor is, said in any way, when it can move while this is open: it is placed again whenever this changes. */
  follow?: string | undefined;
  children: ReactNode;
  ref?: RefObject<HTMLDivElement | null>;
}

/** A box placed next to an anchor and kept inside the window. */
export function Floating({ anchor, side = "bottom", align = "start", gap = 6, className, role, label, size, follow, children, ref }: FloatingProps) {
  const layer = useContext(LayerContext);
  const own = useRef<HTMLDivElement>(null);
  const box = ref ?? own;
  const [style, setStyle] = useState<CSSProperties>({ left: 0, top: 0, visibility: "hidden" });

  useLayoutEffect(() => {
    const target = anchor.current;
    const floating = box.current;
    if (!layer || !target || !floating) return;
    const place = () => {
      const rect = target.getBoundingClientRect();
      const placed = placeFloating(
        { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        { width: floating.offsetWidth, height: floating.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
        { side, align, gap },
      );
      setStyle({ left: placed.left, top: placed.top });
    };
    place();
    // Its contents may change size while it is open, so it is placed again when they do.
    const observer = new ResizeObserver(place);
    observer.observe(floating);
    return () => observer.disconnect();
  }, [anchor, box, side, align, gap, layer, follow]);

  if (!layer) return null;
  return createPortal(
    <div ref={box} role={role} aria-label={label} className={className} data-size={size} style={style}>
      {children}
    </div>,
    layer,
  );
}
