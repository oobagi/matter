import { useEffect, useRef, type ButtonHTMLAttributes, type CSSProperties, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { cx } from "./basics.tsx";

interface PanelProps {
  side: "left" | "right";
  title: string;
  /** Buttons at the end of the header, such as the one that folds the panel away. */
  actions?: ReactNode;
  /** What sits under the header and stays there while the rest scrolls, such as the panel's tabs. */
  bar?: ReactNode;
  /** True while the panel is on its way out: it is drawn going, and takes no press. See `usePresence`. */
  leaving?: boolean;
  /** What stays at the bottom while the rest scrolls, such as the buttons that save what the panel holds. */
  footer?: ReactNode;
  /** In pixels, for a panel that needs more room than the usual 248. */
  width?: number;
  children: ReactNode;
}

/** A panel that floats over one side of the canvas. It comes in from its side as it opens, and goes back the same way. */
export function Panel({ side, title, actions, bar, leaving = false, footer, width, children }: PanelProps) {
  return (
    <section className="m-ui m-surface m-panel" data-side={side} data-leaving={leaving} inert={leaving} aria-label={title} style={width ? { width } : undefined}>
      <header className="m-panel-header">
        <h2 className="m-panel-title">{title}</h2>
        {actions}
      </header>
      {bar && <div className="m-panel-bar">{bar}</div>}
      <div className="m-panel-body">{children}</div>
      {footer && <footer className="m-panel-footer">{footer}</footer>}
    </section>
  );
}

/** What makes a part of a panel one that folds shut: whether it is open now, and what a press on its name does. */
export interface Folding {
  open: boolean;
  onToggle: () => void;
}

/** The name over a part of a panel. Given `fold`, it is a button that folds that part shut and opens it again. */
function Heading({ title, fold }: { title: string; fold: Folding | undefined }) {
  if (!fold) return <span className="m-heading">{title}</span>;
  return (
    <button type="button" className="m-heading m-fold" aria-expanded={fold.open} onClick={fold.onToggle}>
      <ChevronRight size={12} strokeWidth={2} aria-hidden="true" className="m-fold-mark" />
      {title}
    </button>
  );
}

interface PanelSectionProps {
  title?: string;
  actions?: ReactNode;
  /** Take the room that is left, and scroll inside it. */
  fill?: boolean;
  /** Given with a title, the section folds shut under it. */
  fold?: Folding;
  children: ReactNode;
}

export function PanelSection({ title, actions, fill = false, fold, children }: PanelSectionProps) {
  const open = !title || !fold || fold.open;
  return (
    <div className="m-panel-section" data-fill={fill && open} data-folded={!open}>
      {title && (
        <div className="m-panel-section-header">
          <Heading title={title} fold={fold} />
          {actions}
        </div>
      )}
      {open && children}
    </div>
  );
}

interface TabsProps<T extends string> {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}

/** The few things one panel can show, side by side, one of them on. The arrow keys go from one to the next. */
export function Tabs<T extends string>({ label, value, options, onChange }: TabsProps<T>) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step === 0) return;
    const at = options.findIndex((option) => option.value === value);
    const next = options[(at + step + options.length) % options.length];
    if (!next) return;
    event.preventDefault();
    event.stopPropagation();
    onChange(next.value);
    (event.currentTarget.querySelector(`[data-tab="${next.value}"]`) as HTMLElement | null)?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className="m-tabs" onKeyDown={onKeyDown}>
      {options.map((option) => (
        <button key={option.value} type="button" role="tab" className="m-tab" data-tab={option.value} aria-selected={option.value === value} tabIndex={option.value === value ? 0 : -1} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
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
  /** What kind of thing the row is, shown before its name. */
  icon?: LucideIcon;
  /** In a list with rows inside rows, how many rows this one is inside. Given, the row keeps room for the mark that folds it. */
  depth?: number;
  /** Given, the row holds other rows and folds them shut. */
  fold?: Folding;
  children: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

/** One row of a list: a board, a layer. The row is a button; `end` holds its other actions. */
export function ListRow({ selected = false, end, grab = false, icon: Icon, depth, fold, className, children, ref, ...rest }: ListRowProps) {
  return (
    <div className={cx("m-row", className)} data-selected={selected} data-grab={grab} data-tree={depth !== undefined} style={depth ? ({ "--m-depth": depth } as CSSProperties) : undefined}>
      {fold ? (
        <button type="button" className="m-row-fold m-fold" aria-expanded={fold.open} aria-label={fold.open ? "Fold" : "Unfold"} tabIndex={-1} onClick={fold.onToggle}>
          <ChevronRight size={12} strokeWidth={2} aria-hidden="true" className="m-fold-mark" />
        </button>
      ) : (
        depth !== undefined && <span className="m-row-fold" />
      )}
      <button ref={ref} type="button" className="m-row-label" aria-current={selected || undefined} {...rest}>
        {Icon && <Icon size={14} strokeWidth={1.75} aria-hidden="true" className="m-row-icon" />}
        <span className="m-row-name">{children}</span>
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
  /** True for the tile of the thing that is open. */
  current?: boolean;
  /** What the picture is painted with, when it is not the page's own color. */
  paint?: CSSProperties | undefined;
  /** The picture. */
  children: ReactNode;
}

/** One tile of a grid: a picture with its name under it. The tile is a button. */
export function Tile({ label, grab = false, wide = false, current = false, paint, className, children, ...rest }: TileProps) {
  const button = useRef<HTMLButtonElement>(null);
  // The tile of what is open is brought into sight when it is wholly out of it, as after a link or the Back button. One that was just pressed stays under the pointer.
  useEffect(() => {
    const tile = button.current;
    if (!current || !tile) return;
    let scroller = tile.parentElement;
    while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    if (!scroller) return;
    const view = scroller.getBoundingClientRect();
    const box = tile.getBoundingClientRect();
    if (box.bottom <= view.top || box.top >= view.bottom) tile.scrollIntoView({ block: "nearest" });
  }, [current]);
  return (
    <button ref={button} type="button" className={cx("m-tile", className)} data-grab={grab} data-wide={wide} aria-current={current ? "true" : undefined} {...rest}>
      <span className="m-tile-picture" style={paint}>
        {children}
      </span>
      <span className="m-tile-label">{label}</span>
    </button>
  );
}

/** Tiles side by side, two to a row, or one where a tile is wide. */
export function Tiles({ children }: { children: ReactNode }) {
  return <div className="m-tiles">{children}</div>;
}

/** The name over a group in a list. Given `fold`, it is a button that folds the group shut and opens it again. */
export function GroupLabel({ children, fold }: { children: string; fold?: Folding }) {
  return (
    <span className="m-group-label">
      <Heading title={children} fold={fold} />
    </span>
  );
}
