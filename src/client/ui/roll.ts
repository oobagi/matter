import { useLayoutEffect, useRef, type RefObject } from "react";

/** How long a panel takes to roll all the way up or down, in milliseconds. Turned back partway, it takes its share of that. */
const ROLL_MS = 260;
const SHORTEST_MS = 120;

/**
 * Rolls a panel up into its header, and down again, as `open` changes. Only
 * its height moves: its corner, its width and its header stay where they
 * are, and what it holds stays put and is covered from the bottom up.
 * Changed again on the way, it turns back from where it is. Where the
 * stylesheet makes a rolled up panel narrower too, its width goes along.
 *
 * The stylesheet says how tall the panel is each way, by `data-open`. This
 * reads both and moves between them, so nothing has to know the height.
 * Returns the ref for the panel's element.
 */
export function useRoll(open: boolean): RefObject<HTMLElement | null> {
  const box = useRef<HTMLElement>(null);
  const was = useRef(open);
  const motion = useRef<Animation>(undefined);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element || was.current === open) return;
    was.current = open;
    const heightWhen = (state: boolean) => {
      element.setAttribute("data-open", String(state));
      return element.offsetHeight;
    };
    const widthWhen = (state: boolean) => {
      element.setAttribute("data-open", String(state));
      return element.offsetWidth;
    };
    const midway = motion.current?.playState === "running" ? element.offsetHeight : undefined;
    const across = motion.current?.playState === "running" ? element.offsetWidth : undefined;
    motion.current?.cancel();
    const scroller = element.querySelector<HTMLElement>(".m-scroll");
    if (scroller) scroller.style.removeProperty("overflow-y");
    const full = heightWhen(true);
    // Where scrollbars take up room, one that came or went as the panel rolls would wrap its words anew. So one that is not there when it is open is not there on the way.
    if (scroller && scroller.scrollHeight <= scroller.clientHeight) scroller.style.setProperty("overflow-y", "hidden");
    const wide = widthWhen(true);
    const shut = heightWhen(false);
    const slim = widthWhen(false);
    element.setAttribute("data-open", String(open));
    const from = midway ?? (open ? shut : full);
    const to = open ? full : shut;
    const fromWidth = across ?? (open ? slim : wide);
    const toWidth = open ? wide : slim;
    const settle = () => {
      if (open && scroller) scroller.style.removeProperty("overflow-y");
    };
    if (from === to || matchMedia("(prefers-reduced-motion: reduce)").matches) return settle();
    const frames = fromWidth === toWidth ? [{ height: `${from}px` }, { height: `${to}px` }] : [{ height: `${from}px`, width: `${fromWidth}px` }, { height: `${to}px`, width: `${toWidth}px` }];
    const roll = element.animate(frames, {
      duration: Math.max(SHORTEST_MS, (ROLL_MS * Math.abs(to - from)) / Math.max(1, full - shut)),
      easing: getComputedStyle(element).getPropertyValue("--m-ease").trim() || "ease-out",
    });
    motion.current = roll;
    roll.onfinish = settle;
  }, [open]);
  return box;
}
