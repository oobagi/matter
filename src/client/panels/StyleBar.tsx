import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ALargeSmall, TextAlignCenter, TextAlignEnd, TextAlignStart, Type } from "lucide-react";
import { DEFAULTS, HEADS, isBox, type Align, type ArrowItem, type Head, type Item, type Line, type NoteColor, type NoteItem, type SectionItem, type ShapeItem, type TextItem, type TextSize, type Thickness } from "../../shared/board.ts";
import { rectToScreen } from "../../shared/geometry.ts";
import { withMembers } from "../../shared/groups.ts";
import { patchItems, startEditing } from "../app/actions.ts";
import { freeArea } from "../app/board.ts";
import { ATTACHES, boundsOfAll } from "../app/items.ts";
import { measure, useStore } from "../app/store.ts";
import { borderGlyph, DashedGlyph, END_GLYPHS, fillGlyph, LineWeightGlyph, NoColorGlyph, RegularGlyph, SolidGlyph, START_GLYPHS, ThickGlyph, ThinGlyph } from "../ui/glyphs.tsx";
import { IconButton, Popover, SegmentedControl, Separator, Swatches, type IconType } from "../ui/index.ts";
import { LINE_ICONS, LINE_OPTIONS, SHAPE_ICONS, SHAPE_OPTIONS, STRONG_OPTIONS, TINT_OPTIONS } from "./kinds.ts";

/** The bar is this tall, and keeps this far from the window's edge and from an open panel. */
const BAR = 40;
const EDGE = 12;
/** How far it sits from what is selected: past the dots at its sides, close to a section or to several things, and a little off a line. */
const GAP = { dotted: 40, plain: 12, line: 16 } as const;
/** How far from its button a row of choices opens: 8 clear of the bar. */
const ROW_GAP = 14;

const TEXT_SIZES: readonly { value: TextSize; label: string }[] = [
  { value: "small", label: "S" },
  { value: "medium", label: "M" },
  { value: "large", label: "L" },
  { value: "huge", label: "XL" },
];
const ALIGN_ICONS: Readonly<Record<Align, IconType>> = { left: TextAlignStart, center: TextAlignCenter, right: TextAlignEnd };
const ALIGNS: readonly { value: Align; label: string; icon: IconType }[] = [
  { value: "left", label: "Left", icon: TextAlignStart },
  { value: "center", label: "Center", icon: TextAlignCenter },
  { value: "right", label: "Right", icon: TextAlignEnd },
];
const FILLS = [{ value: "none", label: "No fill", none: true }, { value: "paper", label: "White", color: "var(--m-paper)" }, ...TINT_OPTIONS] as const;
const BORDERS = [{ value: "none", label: "No border", none: true }, { value: "ink", label: "Charcoal", color: "var(--m-strong-ink)" }, ...STRONG_OPTIONS] as const;
const LINE_COLORS = [{ value: "ink", label: "Charcoal", color: "var(--m-strong-ink)" }, ...STRONG_OPTIONS] as const;
const THICKNESS: readonly { value: Thickness; label: string; icon: IconType }[] = [
  { value: "thin", label: "Thin", icon: ThinGlyph },
  { value: "regular", label: "Regular", icon: RegularGlyph },
  { value: "thick", label: "Thick", icon: ThickGlyph },
];
const STROKES = [
  { value: "solid", label: "Solid", icon: SolidGlyph },
  { value: "dashed", label: "Dashed", icon: DashedGlyph },
] as const;
const HEAD_NAMES: Readonly<Record<Head, string>> = { none: "None", arrow: "Arrow", triangle: "Triangle", dot: "Dot", diamond: "Diamond" };
const START_HEADS = HEADS.map((value) => ({ value, label: HEAD_NAMES[value], icon: START_GLYPHS[value] }));
const END_HEADS = HEADS.map((value) => ({ value, label: HEAD_NAMES[value], icon: END_GLYPHS[value] }));

type Fill = (typeof FILLS)[number]["value"];
type Stroke = (typeof BORDERS)[number]["value"];
type LineColor = (typeof LINE_COLORS)[number]["value"];

/** The value all of them have, or nothing when they differ. */
function shared<T, V>(items: readonly T[], read: (item: T) => V): V | undefined {
  const first = items[0] && read(items[0]);
  return items.every((item) => read(item) === first) ? first : undefined;
}

/** Set `key` on a copy of `item`, or take it off when `value` is what leaving it out means. */
function put<T extends Item, K extends keyof T>(item: T, key: K, value: T[K] | undefined): T {
  const { [key]: _old, ...rest } = item;
  return (value === undefined ? rest : { ...rest, [key]: value }) as T;
}

interface Row {
  /** The row of choices that is open, by the name of its button. */
  open: string | null;
  setOpen: (name: string | null) => void;
  /** The bar is under what is selected, so its rows open under it. */
  below: boolean;
  /** Where the bar is, so an open row moves with it. */
  at: string;
}

/** One button of the bar and the row of choices it opens. The row stays after a choice, to try another; opening a different one closes it. */
function Choice({ row, name, icon, children }: { row: Row; name: string; icon: IconType; children: ReactNode }) {
  const button = useRef<HTMLButtonElement>(null);
  const open = row.open === name;
  return (
    <>
      <IconButton ref={button} icon={icon} label={name} pressed={open} aria-haspopup="dialog" tooltipSide={row.below ? "bottom" : "top"} onClick={() => row.setOpen(open ? null : name)} />
      <Popover open={open} onClose={() => row.setOpen(null)} anchor={button} label={name} size="compact" side={row.below ? "bottom" : "top"} align="center" gap={ROW_GAP} follow={row.at}>
        {children}
      </Popover>
    </>
  );
}

function TintBar({ items, side }: { items: readonly (NoteItem | SectionItem)[]; side: "top" | "bottom" }) {
  const ids = items.map((item) => item.id);
  return <Swatches label="Color" tray={false} tooltipSide={side} value={shared(items, (item) => item.color)} options={TINT_OPTIONS} onChange={(color: NoteColor) => patchItems(ids, (item) => (item.type === "note" || item.type === "section" ? { ...item, color } : item), `color:${ids.join()}`)} />;
}

function TextBar({ items, side }: { items: readonly TextItem[]; side: "top" | "bottom" }) {
  const ids = items.map((item) => item.id);
  return <SegmentedControl size="compact" label="Text size" tooltipSide={side} value={shared(items, (item) => item.size)} options={TEXT_SIZES} onChange={(size) => patchItems(ids, (item) => (item.type === "text" ? { ...item, size } : item))} />;
}

function ShapeBar({ items, row }: { items: readonly ShapeItem[]; row: Row }) {
  const ids = items.map((item) => item.id);
  const first = items[0] as ShapeItem;
  const side = row.below ? "bottom" : "top";
  const change = (patch: (item: ShapeItem) => ShapeItem, merge?: string) => patchItems(ids, (item) => (item.type === "shape" ? patch(item) : item), merge && `${merge}:${ids.join()}`);
  const fillOf = (item: ShapeItem): Fill => item.fill ?? "paper";
  const borderOf = (item: ShapeItem): Stroke => item.border ?? "ink";
  const sizeOf = (item: ShapeItem) => item.size ?? DEFAULTS.shape.size;
  const alignOf = (item: ShapeItem): Align => item.align ?? "center";
  const fill = fillOf(first);
  const border = borderOf(first);
  return (
    <>
      <Choice row={row} name="Shape" icon={SHAPE_ICONS[first.shape]}>
        <SegmentedControl size="compact" label="Shape" tooltipSide={side} value={shared(items, (item) => item.shape)} options={SHAPE_OPTIONS} onChange={(shape) => change((item) => ({ ...item, shape }))} />
      </Choice>
      <Separator direction="vertical" />
      <Choice row={row} name="Fill" icon={fill === "none" ? NoColorGlyph : fillGlyph(fill === "paper" ? "var(--m-paper)" : `var(--m-note-${fill})`)}>
        <Swatches label="Fill" tray={false} tooltipSide={side} value={shared(items, fillOf)} options={FILLS} onChange={(value) => change((item) => put(item, "fill", value === "paper" ? undefined : value), "fill")} />
      </Choice>
      <Choice row={row} name="Border" icon={border === "none" ? NoColorGlyph : borderGlyph(`var(--m-strong-${border})`, first.dashed === true)}>
        <Swatches label="Border" tray={false} tooltipSide={side} value={shared(items, borderOf)} options={BORDERS} onChange={(value) => change((item) => put(item, "border", value === "ink" ? undefined : value), "border")} />
        <Separator direction="vertical" />
        <SegmentedControl size="compact" label="Border line" tooltipSide={side} value={shared(items, (item) => (item.dashed ? "dashed" : "solid"))} options={STROKES} onChange={(value) => change((item) => put(item, "dashed", value === "dashed" ? true : undefined))} />
      </Choice>
      <Separator direction="vertical" />
      <Choice row={row} name="Text size" icon={ALargeSmall}>
        <SegmentedControl size="compact" label="Text size" tooltipSide={side} value={shared(items, sizeOf)} options={TEXT_SIZES} onChange={(value) => change((item) => put(item, "size", value === DEFAULTS.shape.size ? undefined : value))} />
      </Choice>
      <Choice row={row} name="Alignment" icon={ALIGN_ICONS[alignOf(first)]}>
        <SegmentedControl size="compact" label="Alignment" tooltipSide={side} value={shared(items, alignOf)} options={ALIGNS} onChange={(value) => change((item) => put(item, "align", value === "center" ? undefined : value))} />
      </Choice>
    </>
  );
}

function ConnectorBar({ items, row }: { items: readonly ArrowItem[]; row: Row }) {
  const ids = items.map((item) => item.id);
  const first = items[0] as ArrowItem;
  const side = row.below ? "bottom" : "top";
  const change = (patch: (item: ArrowItem) => ArrowItem, merge?: string) => patchItems(ids, (item) => (item.type === "arrow" ? patch(item) : item), merge && `${merge}:${ids.join()}`);
  const colorOf = (item: ArrowItem): LineColor => item.color ?? "ink";
  const thicknessOf = (item: ArrowItem): Thickness => item.thickness ?? "regular";
  const lineOf = (item: ArrowItem): Line => item.line ?? "straight";
  const fromOf = (item: ArrowItem): Head => item.fromHead ?? "none";
  const toOf = (item: ArrowItem): Head => item.toHead ?? "arrow";
  /** A line that is no longer an elbow has no bend to keep. */
  const setLine = (item: ArrowItem, line: Line): ArrowItem => {
    const { bend: _bend, ...rest } = item;
    return put(line === "elbow" ? item : (rest as ArrowItem), "line", line === "straight" ? undefined : line);
  };
  return (
    <>
      <Choice row={row} name="Color" icon={fillGlyph(`var(--m-strong-${colorOf(first)})`)}>
        <Swatches label="Color" tray={false} tooltipSide={side} value={shared(items, colorOf)} options={LINE_COLORS} onChange={(value) => change((item) => put(item, "color", value === "ink" ? undefined : value), "color")} />
      </Choice>
      <Choice row={row} name="Line" icon={LineWeightGlyph}>
        <SegmentedControl size="compact" label="Thickness" tooltipSide={side} value={shared(items, thicknessOf)} options={THICKNESS} onChange={(value) => change((item) => put(item, "thickness", value === "regular" ? undefined : value))} />
        <Separator direction="vertical" />
        <SegmentedControl size="compact" label="Line" tooltipSide={side} value={shared(items, (item) => (item.dashed ? "dashed" : "solid"))} options={STROKES} onChange={(value) => change((item) => put(item, "dashed", value === "dashed" ? true : undefined))} />
      </Choice>
      <Separator direction="vertical" />
      {/* It opens the words for typing, where they are or in the middle of the line. With several lines picked there is no one place to type. */}
      {items.length === 1 && <IconButton icon={Type} label="Label" tooltipSide={side} onClick={() => startEditing(first.id)} />}
      {items.length === 1 && <Separator direction="vertical" />}
      <Choice row={row} name="Start" icon={START_GLYPHS[fromOf(first)]}>
        <SegmentedControl size="compact" label="Start" tooltipSide={side} value={shared(items, fromOf)} options={START_HEADS} onChange={(value) => change((item) => put(item, "fromHead", value === "none" ? undefined : value))} />
      </Choice>
      <Choice row={row} name="Line kind" icon={LINE_ICONS[lineOf(first)]}>
        <SegmentedControl size="compact" label="Line kind" tooltipSide={side} value={shared(items, lineOf)} options={LINE_OPTIONS} onChange={(value) => change((item) => setLine(item, value))} />
      </Choice>
      <Choice row={row} name="End" icon={END_GLYPHS[toOf(first)]}>
        <SegmentedControl size="compact" label="End" tooltipSide={side} value={shared(items, toOf)} options={END_HEADS} onChange={(value) => change((item) => put(item, "toHead", value === "arrow" ? undefined : value))} />
      </Choice>
    </>
  );
}

type Kind = "tint" | "text" | "shape" | "connector";

/** Which bar a selection gets: one for things that share the same settings, and none for a mix or for what has no look to set here. */
function kindOf(items: readonly Item[]): Kind | undefined {
  if (items.length === 0) return undefined;
  if (items.every((item) => item.type === "note" || item.type === "section")) return "tint";
  if (items.every((item) => item.type === "text")) return "text";
  if (items.every((item) => item.type === "shape")) return "shape";
  if (items.every((item) => item.type === "arrow")) return "connector";
  return undefined;
}

function Bar({ kind, chosen }: { kind: Kind; chosen: readonly Item[] }) {
  const items = useStore((state) => state.items);
  const camera = useStore((state) => state.camera);
  // Read so the bar is placed again when the window, a panel or the size of what is selected changes.
  useStore((state) => state.viewport);
  useStore((state) => state.panels);
  useStore((state) => state.measured);
  // How wide the bar is, which it must know to stay inside the window: read once it is drawn, and before it is seen.
  const [bar, setBar] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const [open, setOpen] = useState<string | null>(null);

  useLayoutEffect(() => {
    if (!bar) return;
    const read = () => setWidth(bar.offsetWidth);
    read();
    const observer = new ResizeObserver(read);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [bar]);

  const bounds = boundsOfAll(chosen, measure, items);
  if (!bounds) return null;
  const box = rectToScreen(camera, bounds);
  const only = chosen.length === 1 ? chosen[0] : undefined;
  const gap = kind === "connector" ? GAP.line : only && isBox(only) && ATTACHES.has(only.type) ? GAP.dotted : GAP.plain;
  const area = freeArea();
  // Over what is selected; under it when there is no room over it; and when there is none there either, at the top of the window, over the thing itself.
  const above = box.y - gap - BAR;
  const under = box.y + box.h + gap;
  const below = above < EDGE && under + BAR <= area.h - EDGE;
  const top = above >= EDGE ? above : below ? under : EDGE;
  const left = Math.max(area.x + EDGE, Math.min(box.x + box.w / 2 - width / 2, area.x + area.w - EDGE - width));
  const side = below ? "bottom" : "top";
  const row: Row = { open, setOpen, below, at: `${Math.round(left)} ${Math.round(top)}` };

  return (
    <div ref={setBar} role="toolbar" aria-label="Style" className="m-ui m-surface m-stylebar" data-kind={kind} style={{ left: Math.round(left), top: Math.round(top), visibility: width === 0 ? "hidden" : undefined }}>
      {kind === "tint" && <TintBar items={chosen as (NoteItem | SectionItem)[]} side={side} />}
      {kind === "text" && <TextBar items={chosen as TextItem[]} side={side} />}
      {kind === "shape" && <ShapeBar items={chosen as ShapeItem[]} row={row} />}
      {kind === "connector" && <ConnectorBar items={chosen as ArrowItem[]} row={row} />}
    </div>
  );
}

/**
 * How what is selected looks, in a small bar over it: the color of a note or a section, the size of a line of text,
 * and everything about a shape or a connector. It is the one place these are set. It gives way while the
 * selection is dragged or sized and while the board is moved, and stays while words are typed.
 */
export function StyleBar() {
  const items = useStore((state) => state.items);
  const selection = useStore((state) => state.selection);
  const hidden = useStore((state) => state.tool !== "select" || state.dragging || state.overlay.panning || state.overlay.marquee !== null || state.placing !== null || state.offer !== null || state.wording !== null);
  if (hidden || selection.length === 0) return null;
  // A group has no look of its own: the bar is for what is in it, when that is all one kind.
  const picked = withMembers(items, selection);
  const chosen = items.filter((item) => item.type !== "group" && picked.has(item.id));
  const kind = kindOf(chosen);
  if (!kind) return null;
  // A new selection is a new bar: whatever row was open on the last one is gone.
  return <Bar key={selection.join()} kind={kind} chosen={chosen} />;
}
