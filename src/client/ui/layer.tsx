import { createContext, useContext, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { placeFloating, pointBox, type Align, type Side } from "./floating.ts";

/** The element menus and tooltips are drawn in, above everything else in Matter's shadow root. */
export const LayerContext = createContext<HTMLElement | null>(null);

interface FloatingProps {
  /** The thing it opens from. */
  anchor?: RefObject<Element | null>;
  /** A point of the window it opens at, in place of an anchor, as a menu at the pointer does. */
  at?: { x: number; y: number } | undefined;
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
  /** Written on it as `data-pinned`: it is part of what is on screen for as long as its tool is, and not something opened over it. */
  pinned?: boolean | undefined;
  children: ReactNode;
  ref?: RefObject<HTMLDivElement | null>;
}

/** A box placed next to an anchor, or at a point, and kept inside the window. */
export function Floating({ anchor, at, side = "bottom", align = "start", gap = 6, className, role, label, size, follow, pinned, children, ref }: FloatingProps) {
  const layer = useContext(LayerContext);
  const own = useRef<HTMLDivElement>(null);
  const box = ref ?? own;
  const [style, setStyle] = useState<CSSProperties>({ left: 0, top: 0, visibility: "hidden" });

  const atX = at?.x;
  const atY = at?.y;
  useLayoutEffect(() => {
    const target = anchor?.current;
    const floating = box.current;
    const point = atX === undefined || atY === undefined ? undefined : pointBox(atX, atY);
    if (!layer || !(target || point) || !floating) return;
    const place = () => {
      const rect = point ?? (target as Element).getBoundingClientRect();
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
  }, [anchor, atX, atY, box, side, align, gap, layer, follow]);

  if (!layer) return null;
  return createPortal(
    <div ref={box} role={role} aria-label={label} className={className} data-size={size} data-pinned={pinned || undefined} style={style}>
      {children}
    </div>,
    layer,
  );
}
