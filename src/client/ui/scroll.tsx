import { useLayoutEffect, useRef, type ReactNode } from "react";
import { cx } from "./basics.tsx";

/** How far something must be hidden past an edge before that edge has faded all the way, in pixels. The fade is as deep, in the stylesheet. */
const REACH = 24;

/**
 * The part of a panel that scrolls. What runs past the top or the bottom
 * fades out there, under what is pinned above it or below it, so nothing is
 * cut off at a line. An edge with nothing past it is sharp, and it fades in
 * with the first pixels of a scroll.
 */
export function Scroll({ className, children, ...rest }: { className?: string; children: ReactNode; "data-drawn"?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element || !content.current) return;
    const update = () => {
      const above = Math.min(1, Math.max(0, element.scrollTop) / REACH);
      const hidden = element.scrollHeight - element.clientHeight - element.scrollTop;
      // Less than a pixel is rounding.
      const below = hidden < 1 ? 0 : Math.min(1, hidden / REACH);
      element.style.setProperty("--m-above", String(above));
      element.style.setProperty("--m-below", String(below));
      element.toggleAttribute("data-faded", above > 0 || below > 0);
    };
    const observer = new ResizeObserver(update);
    observer.observe(element);
    observer.observe(content.current);
    element.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", update);
    };
  }, []);
  return (
    <div ref={box} className={cx("m-scroll", className)} {...rest}>
      <div ref={content} className="m-scroll-content">
        {children}
      </div>
    </div>
  );
}
