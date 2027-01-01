import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { ChevronRight } from "lucide-react";
import { cx, type IconType } from "./basics.tsx";
import { useRoll } from "./roll.ts";

/** How narrow and how wide a drag of a panel's edge may make it, and what is told the width it asks for. With no width, the usual one. */
export interface PanelEdgeProps {
  min: number;
  max: number;
  onResize: (width: number | undefined) => void;
}

interface PanelProps {
  title: string;
  /** What the header says instead while the panel is rolled up. */
  shutTitle: string;
  /** Rolled up, a panel is only its header, in the same place, with the same buttons in it. */
  open: boolean;
  /** A button before the title, for what is outside the panel: the way out of the project. */
  lead?: ReactNode;
  /** Buttons at the end of the header. The one that rolls the panel up goes last, so it is under the pointer that pressed it either way. */
  actions?: ReactNode;
  /** What stays at the bottom while the rest scrolls, such as the buttons that save what the panel holds. */
  footer?: ReactNode;
  /** How wide it is. */
  width: number;
  /** Its inner edge is dragged to change that width. */
  edge: PanelEdgeProps;
  /** What stays under the header, in a `PanelBar`, and then what scrolls, in a `Scroll`. */
  children: ReactNode;
}

/** The panel that floats over the left side of the canvas. Its button rolls it up into its header and down again, and nothing around it moves. */
export function Panel({ title, shutTitle, open, lead, actions, footer, width, edge, children }: PanelProps) {
  const box = useRoll(open);
  return (
    <section ref={box} className="m-ui m-surface m-panel" data-side="left" data-open={open} aria-label={title} style={{ width }}>
      {open && <PanelEdge width={width} {...edge} />}
      <header className="m-panel-header">
        {lead}
        <h2 className="m-panel-title">
          <span aria-hidden={!open}>{title}</span>
          <span aria-hidden={open}>{shutTitle}</span>
        </h2>
        {actions}
      </header>
      <div className="m-panel-body" inert={!open}>
        {children}
        {footer && <footer className="m-panel-footer">{footer}</footer>}
      </div>
    </section>
  );
}

interface PlainPanelProps {
  /** Which panel it is, for the stylesheet, which says where it goes and how large it is. */
  side: "left" | "selection";
  /** Names it for screen readers. */
  label: string;
  footer?: ReactNode;
  /** Where it goes, when that is not the same from one time to the next. */
  style?: CSSProperties;
  ref?: Ref<HTMLElement>;
  children: ReactNode;
}

/** A panel with no header, which opens from a button right beside it. The button opens it and closes it, so it has none of its own. */
export function PlainPanel({ side, label, footer, style, ref, children }: PlainPanelProps) {
  return (
    <section ref={ref} className="m-ui m-surface m-panel" data-side={side} data-open="true" aria-label={label} style={style}>
      <div className="m-panel-body">
        {children}
        {footer && <footer className="m-panel-footer">{footer}</footer>}
      </div>
    </section>
  );
}

/** How far an arrow key moves a panel's edge. */
const EDGE_STEP = 16;

/**
 * The inner edge of a panel, which is dragged to make the panel wider or narrower. A double click puts it back
 * to its usual width, and with the keyboard on it the arrow keys move it.
 */
function PanelEdge({ width, min, max, onResize }: PanelEdgeProps & { width: number }) {
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ x: number; width: number } | undefined>(undefined);
  return (
    <div
      className="m-panel-edge"
      role="separator"
      aria-orientation="vertical"
      aria-label="Panel width"
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      data-dragging={dragging}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        // It takes the keyboard, so Escape can give the drag up.
        event.currentTarget.focus({ preventScroll: true });
        start.current = { x: event.clientX, width };
        setDragging(true);
      }}
      onPointerMove={(event) => {
        if (start.current) onResize(start.current.width + event.clientX - start.current.x);
      }}
      onPointerUp={() => {
        start.current = undefined;
        setDragging(false);
      }}
      onPointerCancel={() => {
        start.current = undefined;
        setDragging(false);
      }}
      onDoubleClick={() => onResize(undefined)}
      onKeyDown={(event) => {
        // Escape gives a drag up: the panel is as wide as it was.
        if (event.key === "Escape" && start.current) {
          event.preventDefault();
          event.stopPropagation();
          onResize(start.current.width);
          start.current = undefined;
          setDragging(false);
          return;
        }
        const step = event.key === "ArrowRight" ? EDGE_STEP : event.key === "ArrowLeft" ? -EDGE_STEP : 0;
        if (step === 0) return;
        // The arrows are the board's everywhere else, where they nudge what is selected.
        event.preventDefault();
        event.stopPropagation();
        onResize(width + step);
      }}
    />
  );
}

/** What stays in place while the rest of a panel scrolls under it: its tabs, a search field, the names of columns. */
export function PanelBar({ children }: { children: ReactNode }) {
  return <div className="m-panel-bar">{children}</div>;
}

/** What makes a part of a panel one that folds shut: whether it is open now, and what a press on its name does. */
export interface Folding {
  open: boolean;
  onToggle: () => void;
}

/** The name over a part of a panel. Given `fold`, it is a button that folds that part shut and opens it again. */
function Heading({ title, fold }: { title: string; fold: Folding | undefined }) {
  if (!fold) {
    return (
      <span className="m-heading">
        <span className="m-heading-name">{title}</span>
      </span>
    );
  }
  return (
    <button type="button" className="m-heading m-fold" aria-expanded={fold.open} onClick={fold.onToggle}>
      <span className="m-heading-name">{title}</span>
      <ChevronRight size={12} strokeWidth={2} aria-hidden="true" className="m-fold-mark" />
    </button>
  );
}

interface PanelSectionProps {
  title?: string;
  actions?: ReactNode;
  /** Given with a title, the section folds shut under it. */
  fold?: Folding;
  children: ReactNode;
}

export function PanelSection({ title, actions, fold, children }: PanelSectionProps) {
  const open = !title || !fold || fold.open;
  return (
    <div className="m-panel-section" data-named={title !== undefined}>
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
  /** A tab that is `marked` carries a dot: something in it is waiting. `note` says what, for a screen reader. */
  options: readonly { value: T; label: string; marked?: boolean; note?: string; shortcut?: string }[];
  onChange: (value: T) => void;
}

/** The few things one panel can show, side by side across its whole width. A white pill marks the one that is on, and slides to the next. The arrow keys go from one to the next. */
export function Tabs<T extends string>({ label, value, options, onChange }: TabsProps<T>) {
  const list = useRef<HTMLDivElement>(null);
  // The pill is laid over the tab that is on, before the first paint and whenever a tab changes size.
  useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    const place = () => {
      const on = element.querySelector<HTMLElement>("[aria-selected='true']");
      element.style.setProperty("--m-tab-at", `${on?.offsetLeft ?? 0}px`);
      element.style.setProperty("--m-tab-width", `${on?.offsetWidth ?? 0}px`);
    };
    place();
    const observer = new ResizeObserver(place);
    // One that comes or goes changes the size of the others.
    for (const watched of [element, ...element.children]) observer.observe(watched);
    return () => observer.disconnect();
  }, [value]);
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
    <div ref={list} role="tablist" aria-label={label} className="m-tabs" onKeyDown={onKeyDown}>
      <span className="m-tab-pill" />
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          className="m-tab"
          data-tab={option.value}
          data-marked={option.marked ?? false}
          data-keys={option.shortcut}
          aria-label={option.marked && option.note ? `${option.label}, ${option.note}` : undefined}
          aria-selected={option.value === value}
          tabIndex={option.value === value ? 0 : -1}
          onClick={() => onChange(option.value)}
        >
          <span className="m-tab-label">{option.label}</span>
        </button>
      ))}
    </div>
  );
}

interface ListRowProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  selected?: boolean;
  /** Shown at the end of the row while the pointer is over it. */
  end?: ReactNode;
  /** True for a row whose end stays in sight without the pointer: something in it is on. */
  endKept?: boolean;
  /** True for a row that can be dragged somewhere. */
  grab?: boolean;
  /** What kind of thing the row is, shown before its name. */
  icon?: IconType;
  /** A few quieter words after the name, which tell this row from others of the same name. They are cut short before the name is. */
  note?: string | undefined;
  /** In a list with rows inside rows, how many rows this one is inside. Given, the row keeps room for the mark that folds it. */
  depth?: number;
  /** Given, the row holds other rows and folds them shut. */
  fold?: Folding;
  /** True for a part of a component, which is looked at and never changed. */
  locked?: boolean;
  /** True for the row that stands for the rest of a long run of rows. */
  more?: boolean;
  /** True while a right-click menu is open for the row, which stays filled for as long. */
  menu?: boolean;
  /** The key that does what the row is for. Its cap is drawn at the end of the row while the key's modifier is held. */
  shortcut?: string | undefined;
  children: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

/** One row of a list: a board, a layer. The row is a button; `end` holds its other actions. */
export function ListRow({ selected = false, end, endKept = false, grab = false, icon: Icon, note, depth, fold, locked = false, more = false, menu = false, shortcut, className, children, ref, ...rest }: ListRowProps) {
  return (
    <div className={cx("m-row", className)} data-selected={selected} data-grab={grab} data-tree={depth !== undefined} data-part={locked || undefined} data-more={more || undefined} data-menu={menu || undefined} data-end-kept={endKept || undefined} style={depth ? ({ "--m-depth": depth } as CSSProperties) : undefined}>
      {fold ? (
        <button type="button" className="m-row-fold m-fold" aria-expanded={fold.open} aria-label={fold.open ? "Fold" : "Unfold"} tabIndex={-1} onClick={fold.onToggle}>
          <ChevronRight size={12} strokeWidth={2} aria-hidden="true" className="m-fold-mark" />
        </button>
      ) : (
        depth !== undefined && <span className="m-row-fold" />
      )}
      <button ref={ref} type="button" className="m-row-label" aria-current={selected || undefined} data-keys={shortcut} data-keys-at={shortcut ? "end" : undefined} {...rest}>
        {Icon && <Icon size={14} strokeWidth={1.75} aria-hidden="true" className="m-row-icon" />}
        <span className="m-row-name">{children}</span>
        {note && <span className="m-row-note">{note}</span>}
      </button>
      {end && <span className="m-row-end">{end}</span>}
    </div>
  );
}

interface TileProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  /** The name under the picture. */
  label: string;
  /** A few quieter words under the name: whose it is, or when it was last changed. */
  note?: string | undefined;
  /** True for a tile that can be dragged somewhere. */
  grab?: boolean;
  /** True for a picture that needs the whole row. */
  wide?: boolean;
  /** True for the tile of the thing that is open. */
  current?: boolean;
  /** What the picture is painted with, when it is not the page's own color. */
  paint?: CSSProperties | undefined;
  /** True for a picture Matter draws itself, which is on Matter's own background in every theme. */
  own?: boolean;
  /** The picture. */
  children: ReactNode;
}

/** One tile of a grid: a picture with its name under it. The tile is a button. */
export function Tile({ label, note, grab = false, wide = false, current = false, paint, own = false, className, children, ...rest }: TileProps) {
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
      <span className="m-tile-picture" data-own={own || undefined} style={paint}>
        {children}
      </span>
      <span className="m-tile-label">{label}</span>
      {note && <span className="m-tile-note">{note}</span>}
    </button>
  );
}

/** Tiles side by side, two to a row, or one where a tile is wide. */
export function Tiles({ children }: { children: ReactNode }) {
  return <div className="m-tiles">{children}</div>;
}
