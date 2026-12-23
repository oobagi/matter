import { useEffect, useRef, type ButtonHTMLAttributes, type MouseEvent, type ReactNode, type Ref } from "react";
import { cx } from "./basics.tsx";

interface PanelProps {
  side: "left" | "right";
  title: string;
  /** Buttons at the end of the header, such as the one that folds the panel away. */
  actions?: ReactNode;
  /** What stays at the bottom while the rest scrolls, such as the buttons that save what the panel holds. */
  footer?: ReactNode;
  /** In pixels, for a panel that needs more room than the usual 248. */
  width?: number;
  children: ReactNode;
}

/** A panel that floats over one side of the canvas. */
export function Panel({ side, title, actions, footer, width, children }: PanelProps) {
  return (
    <section className="m-ui m-surface m-panel" data-side={side} aria-label={title} style={width ? { width } : undefined}>
      <header className="m-panel-header">
        <h2 className="m-panel-title">{title}</h2>
        {actions}
      </header>
      <div className="m-panel-body">{children}</div>
      {footer && <footer className="m-panel-footer">{footer}</footer>}
    </section>
  );
}

interface PanelSectionProps {
  title?: string;
  actions?: ReactNode;
  /** Take the room that is left, and scroll inside it. */
  fill?: boolean;
  children: ReactNode;
}

export function PanelSection({ title, actions, fill = false, children }: PanelSectionProps) {
  return (
    <div className="m-panel-section" data-fill={fill}>
      {title && (
        <div className="m-panel-section-header">
          <span>{title}</span>
          {actions}
        </div>
      )}
      {children}
    </div>
  );
}

/** What a folded panel leaves behind: the button that brings it back, and maybe a title. */
export function Collapsed({ side, children }: { side: "left" | "right"; children: ReactNode }) {
  return (
    <div className="m-ui m-surface m-collapsed" data-side={side}>
      {children}
    </div>
  );
}

interface ListRowProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  selected?: boolean;
  /** Shown at the end of the row while the pointer is over it. */
  end?: ReactNode;
  /** True for a row that can be dragged somewhere. */
  grab?: boolean;
  children: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

/** One row of a list: a board, a component. The row is a button; `end` holds its other actions. */
export function ListRow({ selected = false, end, grab = false, className, children, ref, ...rest }: ListRowProps) {
  return (
    <div className={cx("m-row", className)} data-selected={selected} data-grab={grab}>
      <button ref={ref} type="button" className="m-row-label" aria-current={selected || undefined} {...rest}>
        {children}
      </button>
      {end && <span className="m-row-end">{end}</span>}
    </div>
  );
}

interface TileProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  /** The name under the picture. */
  label: string;
  /** True for a tile that can be dragged somewhere. */
  grab?: boolean;
  /** True for a picture that needs the whole row. */
  wide?: boolean;
  /** Where the tile goes, for one that is a link to a page. Left out, the tile is a button. */
  href?: string;
  /** Called when a link tile is followed. */
  onFollow?: (event: MouseEvent<HTMLAnchorElement>) => void;
  /** True for the link tile of the page that is showing. */
  current?: boolean;
  /** The picture. */
  children: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

/** One tile of a grid: a picture with its name under it. The tile is a button, or a link when it has somewhere to go. */
export function Tile({ label, grab = false, wide = false, href, onFollow, current = false, className, children, ref, ...rest }: TileProps) {
  const link = useRef<HTMLAnchorElement>(null);
  // The tile of the page that is showing stays in sight as the pages are gone through.
  useEffect(() => {
    if (current) link.current?.scrollIntoView({ block: "nearest" });
  }, [current]);
  if (href !== undefined) {
    return (
      <a ref={link} href={href} className={cx("m-tile", className)} data-wide={wide} aria-current={current ? "page" : undefined} draggable={false} onClick={onFollow}>
        <span className="m-tile-picture">{children}</span>
        <span className="m-tile-label">{label}</span>
      </a>
    );
  }
  return (
    <button ref={ref} type="button" className={cx("m-tile", className)} data-grab={grab} data-wide={wide} {...rest}>
      <span className="m-tile-picture">{children}</span>
      <span className="m-tile-label">{label}</span>
    </button>
  );
}

/** Tiles side by side, two to a row, or one where a tile is wide. */
export function Tiles({ children }: { children: ReactNode }) {
  return <div className="m-tiles">{children}</div>;
}

export function GroupLabel({ children }: { children: ReactNode }) {
  return <span className="m-group-label">{children}</span>;
}
