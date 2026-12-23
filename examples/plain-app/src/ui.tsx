import type { ReactNode } from "react";

interface BoxProps {
  /** Which way what it holds runs. */
  flow?: "down" | "across";
  /** Pixels between the things it holds. */
  room?: number;
  /** Pixels inside its edge. */
  edge?: number;
  /** Where they sit across the flow. */
  cross?: "near" | "mid" | "far" | "wide";
  /** Where they sit along it. */
  main?: "near" | "mid" | "far" | "apart";
  /** Take the room that is left in the box it is in. */
  rest?: boolean;
  /** As wide and as tall as what it is in. */
  whole?: boolean;
  /** Pixels wide. At 0 it has no width of its own. */
  span?: number;
  tone?: "plain" | "sunk" | "raised";
  children?: ReactNode;
}

const CROSS = { near: "flex-start", mid: "center", far: "flex-end", wide: "stretch" };
const MAIN = { near: "flex-start", mid: "center", far: "flex-end", apart: "space-between" };

/** This app's one layout component: a box that runs what it holds down or across. */
export function Box({ flow = "down", room = 8, edge = 0, cross = "wide", main = "near", rest = false, whole = false, span = 0, tone = "plain", children }: BoxProps) {
  const classes = ["box", `box-${tone}`, rest ? "box-rest" : "", whole ? "box-whole" : ""];
  return (
    <div className={classes.filter(Boolean).join(" ")} style={{ flexDirection: flow === "across" ? "row" : "column", gap: room, padding: edge, alignItems: CROSS[cross], justifyContent: MAIN[main], ...(span > 0 ? { width: span, flex: "none" } : {}) }}>
      {children}
    </div>
  );
}

export function Label({ size = "normal", children }: { size?: "small" | "normal" | "large"; children?: ReactNode }) {
  return <span className={`label label-${size}`}>{children}</span>;
}

export function Pill({ strong = false, rest = false, children }: { strong?: boolean; rest?: boolean; children?: ReactNode }) {
  return (
    <button type="button" className={["pill", strong ? "pill-strong" : "", rest ? "pill-rest" : ""].filter(Boolean).join(" ")}>
      {children}
    </button>
  );
}

export function Entry({ title, note }: { title: string; note?: string }) {
  return (
    <div className="entry">
      <span className="entry-title">{title}</span>
      {note ? <span className="entry-note">{note}</span> : null}
    </div>
  );
}
