/** Matter's own icons, for what Lucide has none for: the kinds of line, what is drawn at an end, and a color shown on a button. Each is drawn like one of Lucide's. */
import type { ReactNode } from "react";
import type { IconType } from "./basics.tsx";

function glyph(children: ReactNode): IconType {
  return function Glyph({ size = 16, strokeWidth = 1.75, className }) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
        {children}
      </svg>
    );
  };
}

/** Matter's own mark, in its own colors on every background. It is the way home, and the name over the home page. */
export const MarkGlyph: IconType = function Mark({ size = 16, className }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#1d1d1b" />
      <rect x="8" y="8" width="9" height="9" rx="2" fill="#ffe680" />
      <rect x="15" y="15" width="9" height="9" rx="2" fill="#bcdcff" />
    </svg>
  );
};

/** The same icon, facing the other way: for the start of a line. */
function mirrored(children: ReactNode): IconType {
  return glyph(<g transform="matrix(-1 0 0 1 24 0)">{children}</g>);
}

export const ParallelogramGlyph = glyph(<path d="M8.6 5h11.2a1.2 1.2 0 0 1 1.14 1.58l-3.6 11.4A1.5 1.5 0 0 1 15.9 19H4.2a1.2 1.2 0 0 1-1.14-1.58l3.6-11.4A1.5 1.5 0 0 1 8.6 5z" />);

/** A group: four corners around one thing. Lucide's own closes up at the size of a row in Layers. */
export const GroupGlyph = glyph(
  <>
    <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8" />
    <path d="M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8" />
    <path d="M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16" />
    <path d="M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" />
    <rect x="8.5" y="8.5" width="7" height="7" rx="1.5" />
  </>,
);

export const StraightLineGlyph = glyph(
  <>
    <path d="M4 20 20 4" />
    <path d="M13 4h7v7" />
  </>,
);
export const ElbowLineGlyph = glyph(
  <>
    <path d="M3 19h6a3 3 0 0 0 3-3V8a3 3 0 0 1 3-3h6" />
    <path d="m18 2 3 3-3 3" />
  </>,
);
export const CurvedLineGlyph = glyph(
  <>
    <path d="M3 19c11 0 7-14 18-14" />
    <path d="m18 2 3 3-3 3" />
  </>,
);

const END_NONE = <path d="M3 12h18" />;
const END_ARROW = (
  <>
    <path d="M3 12h18" />
    <path d="m15 6 6 6-6 6" />
  </>
);
const END_TRIANGLE = (
  <>
    <path d="M3 12h9" />
    <path d="m12 7 9 5-9 5z" fill="currentColor" />
  </>
);
const END_DOT = (
  <>
    <path d="M3 12h10" />
    <circle cx="17" cy="12" r="4" fill="currentColor" />
  </>
);
const END_DIAMOND = (
  <>
    <path d="M3 12h8" />
    <path d="m11 12 5-5 5 5-5 5z" fill="currentColor" />
  </>
);

/** What is drawn at the end of a line, and the same at its start. */
export const END_GLYPHS = { none: glyph(END_NONE), arrow: glyph(END_ARROW), triangle: glyph(END_TRIANGLE), dot: glyph(END_DOT), diamond: glyph(END_DIAMOND) } as const;
export const START_GLYPHS = { none: mirrored(END_NONE), arrow: mirrored(END_ARROW), triangle: mirrored(END_TRIANGLE), dot: mirrored(END_DOT), diamond: mirrored(END_DIAMOND) } as const;

/** The button that opens how thick a line is and whether it is dashed. */
export const LineWeightGlyph = glyph(
  <>
    <path d="M4 5h16" strokeWidth="1.75" />
    <path d="M4 11h16" strokeWidth="3" />
    <path d="M5 18.5h14" strokeWidth="5" />
  </>,
);
export const ThinGlyph = glyph(<path d="M3 12h18" strokeWidth="1.75" />);
export const RegularGlyph = glyph(<path d="M3 12h18" strokeWidth="3.5" />);
export const ThickGlyph = glyph(<path d="M4 12h16" strokeWidth="6" />);
export const SolidGlyph = glyph(<path d="M3 12h18" />);
export const DashedGlyph = glyph(
  <>
    <path d="M3 12h3.5" />
    <path d="M10.25 12h3.5" />
    <path d="M17.5 12H21" />
  </>,
);

/** No color at all: an empty ring with a line across it. */
export const NoColorGlyph = glyph(
  <>
    <circle cx="12" cy="12" r="10" />
    <path d="M5 19 19 5" />
  </>,
);

const marks = new Map<string, IconType>();

function mark(key: string, draw: () => ReactNode): IconType {
  let made = marks.get(key);
  if (!made) {
    made = function Mark({ size = 16, className }) {
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          {draw()}
        </svg>
      );
    };
    marks.set(key, made);
  }
  return made;
}

/** A color a thing is filled with, as a button's icon. */
export function fillGlyph(color: string): IconType {
  return mark(`fill ${color}`, () => <circle cx="12" cy="12" r="11.25" style={{ fill: color }} stroke="rgba(20,20,15,0.22)" strokeWidth="1.5" />);
}

/** The color of a border, and whether it is dashed, as a button's icon. */
export function borderGlyph(color: string, dashed: boolean): IconType {
  return mark(`border ${color} ${dashed}`, () => <circle cx="12" cy="12" r="9.75" style={{ stroke: color }} strokeWidth="4.5" strokeDasharray={dashed ? "6.2 4.01" : undefined} />);
}
