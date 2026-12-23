/** The kinds of shape and of line, with the name and the icon each goes by wherever one is picked. */
import { Circle, Cylinder, Diamond, Frame, Monitor, Rows2, Square, Squircle } from "lucide-react";
import { LINES, NOTE_COLORS, SHAPES, type Line, type NoteColor, type ShapeKind } from "../../shared/board.ts";
import { SHAPE_NAMES } from "../app/layers.ts";
import type { FrameKind } from "../app/store.ts";
import { CurvedLineGlyph, ElbowLineGlyph, ParallelogramGlyph, StraightLineGlyph } from "../ui/glyphs.tsx";
import type { IconType } from "../ui/index.ts";

export const SHAPE_ICONS: Readonly<Record<ShapeKind, IconType>> = { rectangle: Square, rounded: Squircle, ellipse: Circle, diamond: Diamond, parallelogram: ParallelogramGlyph, cylinder: Cylinder };
export const SHAPE_OPTIONS = SHAPES.map((value) => ({ value, label: SHAPE_NAMES[value], icon: SHAPE_ICONS[value] }));

export const LINE_NAMES: Readonly<Record<Line, string>> = { straight: "Straight", elbow: "Elbow", curved: "Curved" };
export const LINE_ICONS: Readonly<Record<Line, IconType>> = { straight: StraightLineGlyph, elbow: ElbowLineGlyph, curved: CurvedLineGlyph };
export const LINE_OPTIONS = LINES.map((value) => ({ value, label: LINE_NAMES[value], icon: LINE_ICONS[value] }));

/** What the Frame tool makes in a project that has named its layout component: a screen ready to build in, a plain frame to sketch in, or a container to build with. */
export const FRAME_ICONS: Readonly<Record<FrameKind, IconType>> = { screen: Monitor, frame: Frame, container: Rows2 };
export const FRAME_OPTIONS = [
  { value: "screen", label: "Screen", icon: Monitor },
  { value: "frame", label: "Frame", icon: Frame },
  { value: "container", label: "Container", icon: Rows2 },
] as const satisfies readonly { value: FrameKind; label: string; icon: IconType }[];

export const COLOR_NAMES: Readonly<Record<NoteColor, string>> = { yellow: "Yellow", pink: "Pink", blue: "Blue", green: "Green", purple: "Purple", gray: "Gray" };
/** The six colors a note, a section or the inside of a shape is tinted with. */
export const TINT_OPTIONS = NOTE_COLORS.map((value) => ({ value, label: COLOR_NAMES[value], color: `var(--m-note-${value})` }));
/** The same six, strong enough for a line. */
export const STRONG_OPTIONS = NOTE_COLORS.map((value) => ({ value, label: COLOR_NAMES[value], color: `var(--m-strong-${value})` }));
