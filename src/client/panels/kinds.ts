/** The kinds of shape and of line, with the name and the icon each goes by wherever one is picked. */
import { Circle, Cylinder, Diamond, Square, Squircle } from "lucide-react";
import { LINES, NOTE_COLORS, SHAPES, type Line, type NoteColor, type ShapeKind } from "../../shared/board.ts";
import { SHAPE_NAMES } from "../app/layers.ts";
import { CurvedLineGlyph, ElbowLineGlyph, ParallelogramGlyph, StraightLineGlyph } from "../ui/glyphs.tsx";
import type { IconType } from "../ui/index.ts";

export const SHAPE_ICONS: Readonly<Record<ShapeKind, IconType>> = { rectangle: Square, rounded: Squircle, ellipse: Circle, diamond: Diamond, parallelogram: ParallelogramGlyph, cylinder: Cylinder };
export const SHAPE_OPTIONS = SHAPES.map((value) => ({ value, label: SHAPE_NAMES[value], icon: SHAPE_ICONS[value] }));

export const LINE_NAMES: Readonly<Record<Line, string>> = { straight: "Straight", elbow: "Elbow", curved: "Curved" };
export const LINE_ICONS: Readonly<Record<Line, IconType>> = { straight: StraightLineGlyph, elbow: ElbowLineGlyph, curved: CurvedLineGlyph };
export const LINE_OPTIONS = LINES.map((value) => ({ value, label: LINE_NAMES[value], icon: LINE_ICONS[value] }));

export const COLOR_NAMES: Readonly<Record<NoteColor, string>> = { yellow: "Yellow", pink: "Pink", blue: "Blue", green: "Green", purple: "Purple", gray: "Gray" };
/** The six colors a note, a section or the inside of a shape is tinted with. */
export const TINT_OPTIONS = NOTE_COLORS.map((value) => ({ value, label: COLOR_NAMES[value], color: `var(--m-note-${value})` }));
/** The same six, strong enough for a line. */
export const STRONG_OPTIONS = NOTE_COLORS.map((value) => ({ value, label: COLOR_NAMES[value], color: `var(--m-strong-${value})` }));
