import type { ReactNode } from "react";

// The space steps this app uses between and around things. A screen is built from these and nothing in between.
const GAPS = { none: "gap-0", small: "gap-2", medium: "gap-4", large: "gap-8" };
const PADDINGS = { none: "p-0", small: "p-2", medium: "p-4", large: "p-8" };
const ALIGNS = { stretch: "items-stretch", start: "items-start", center: "items-center", end: "items-end" };
const JUSTIFIES = { start: "justify-start", center: "justify-center", end: "justify-end", between: "justify-between" };
const SURFACES = { none: "", page: "bg-page", card: "rounded-card bg-card ring-1 ring-line" };
// The widths a column of a screen has: a rail of links, and a list beside what is open. Left to itself it is as wide as what it holds, or as what it is in lets it be.
const WIDTHS = { auto: "", rail: "w-52 shrink-0", list: "w-80 shrink-0" };

export type Space = keyof typeof GAPS;

interface StackProps {
  direction?: "column" | "row";
  gap?: Space;
  padding?: Space;
  align?: keyof typeof ALIGNS;
  justify?: keyof typeof JUSTIFIES;
  surface?: keyof typeof SURFACES;
  width?: keyof typeof WIDTHS;
  /** Take the room that is left in the stack it is in. */
  grow?: boolean;
  /** As wide and as tall as what it is in. */
  fill?: boolean;
  children?: ReactNode;
}

/** Lays its children out one after the other, down or across. Every screen is stacks inside stacks. */
export function Stack({ direction = "column", gap = "medium", padding = "none", align = "stretch", justify = "start", surface = "none", width = "auto", grow = false, fill = false, children }: StackProps) {
  const classes = ["flex", direction === "row" ? "flex-row" : "flex-col", GAPS[gap], PADDINGS[padding], ALIGNS[align], JUSTIFIES[justify], SURFACES[surface], WIDTHS[width], grow ? "min-h-0 min-w-0 flex-1" : "", fill ? "size-full" : ""];
  return <div className={classes.filter(Boolean).join(" ")}>{children}</div>;
}
