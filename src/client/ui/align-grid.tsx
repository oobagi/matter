import { AlignHorizontalSpaceBetween, AlignVerticalSpaceBetween, StretchHorizontal, StretchVertical } from "lucide-react";
import type { KeyboardEvent } from "react";
import { IconButton, Tooltip } from "./basics.tsx";

/** The three places along one way of a container: its start, its middle and its end. */
const SPOTS = ["start", "center", "end"] as const;
type Spot = (typeof SPOTS)[number];
type Justify = Spot | "between";
type Align = Spot | "stretch";

interface AlignmentGridProps {
  label: string;
  /** Which way what the container holds runs. It turns the bars, and says which way of the grid is which. */
  direction: "row" | "column";
  /** What may be chosen along the way they run. A place that is left out has no dot and takes no press. With none, that way is left alone. */
  justify: readonly Justify[];
  /** The same, across it. */
  align: readonly Align[];
  /** What is chosen now. A way that holds something with no place here is left out, and nothing shows as chosen. */
  value: { justify?: Justify; align?: Align };
  /** Only what a press changes. */
  onChange: (next: { justify?: Justify; align?: Align }) => void;
}

interface Cell {
  justify: Spot | undefined;
  align: Spot | undefined;
  /** Where it is in the grid, from 1. */
  row: number;
  column: number;
  name: string;
}

const DOWN: Readonly<Record<Spot, string>> = { start: "Top", center: "Middle", end: "Bottom" };
const OVER: Readonly<Record<Spot, string>> = { start: "Left", center: "Center", end: "Right" };

/** The line of the grid a place is on. A way with nothing to choose is its first line. */
function at(spot: Spot | undefined): number {
  return spot === undefined ? 1 : SPOTS.indexOf(spot) + 1;
}

/** What a place is called: "Top left", "Top", "Center". With one way to choose, only that way is said. */
function nameOf(down: Spot | undefined, over: Spot | undefined): string {
  if (down === undefined) return over === undefined ? "Center" : OVER[over];
  if (over === undefined) return DOWN[down];
  if (down === "center") return OVER[over];
  if (over === "center") return DOWN[down];
  return `${DOWN[down]} ${OVER[over].toLowerCase()}`;
}

function spots(allowed: readonly string[]): Spot[] {
  return SPOTS.filter((spot) => allowed.includes(spot));
}

/**
 * Where what a container holds sits in it, as nine places to choose one
 * from, and two buttons at the end for the two that are not a place: spread
 * apart, and stretched across. The chosen place, and the one under the
 * pointer, show three bars, set the way the things in the container are.
 * Spread apart, a whole line of three is one choice. Stretched, the bars run
 * the whole way across, and a press on any place chooses it instead. The
 * arrow keys go from place to place.
 */
export function AlignmentGrid({ label, direction, justify, align, value, onChange }: AlignmentGridProps) {
  const row = direction === "row";
  const along = spots(justify);
  const across = spots(align);
  // A button is for a way that can also be a place: with one value alone there is nothing to go back to.
  const canSpread = justify.includes("between") && along.length > 0;
  const canStretch = align.includes("stretch") && across.length > 0;
  const between = value.justify === "between";
  const stretch = value.align === "stretch";

  const alongSpots: readonly (Spot | undefined)[] = between || along.length === 0 ? [undefined] : along;
  const acrossSpots: readonly (Spot | undefined)[] = across.length === 0 ? [undefined] : across;
  const cells: Cell[] = acrossSpots.flatMap((a) =>
    alongSpots.map((j) => ({
      justify: j,
      align: a,
      row: row ? at(a) : at(j),
      column: row ? at(j) : at(a),
      name: row ? nameOf(a, j) : nameOf(j, a),
    })),
  );
  if (along.length === 0 && across.length === 0) return null;

  const onLine = (cell: Cell) => cell.justify === undefined || cell.justify === value.justify;
  const chosen = (cell: Cell) => !stretch && onLine(cell) && (cell.align === undefined || cell.align === value.align);
  // Under the bars of a stretch: the line they run along, or every place when they are spread apart too.
  const under = (cell: Cell) => stretch && onLine(cell);
  const first = cells.find(chosen) ?? cells.find(under) ?? cells[0];

  /** Where a cell is drawn: one place, or a whole line when things are spread apart. */
  const area = (cell: Cell) => {
    if (!between) return `${cell.row} / ${cell.column}`;
    return row ? `${cell.row} / 1 / ${cell.row + 1} / -1` : `1 / ${cell.column} / -1 / ${cell.column + 1}`;
  };
  const line = at(SPOTS.find((spot) => spot === value.justify));
  const bars = between ? "1 / 1 / -1 / -1" : row ? `1 / ${line} / -1 / ${line + 1}` : `${line} / 1 / ${line + 1} / -1`;

  const choose = (cell: Cell) => {
    if (cell.justify !== undefined || cell.align !== undefined) onChange({ ...(cell.justify === undefined ? {} : { justify: cell.justify }), ...(cell.align === undefined ? {} : { align: cell.align }) });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[event.key];
    const from = event.target instanceof HTMLElement ? cells[Number(event.target.dataset.cell)] : undefined;
    if (!step || !from) return;
    // The arrows are this control's here, and go no further: the board would nudge what is selected.
    event.preventDefault();
    event.stopPropagation();
    const [down = 0, over = 0] = step;
    // The next place that way: the nearest one further along, on the same line when there is one.
    const ahead = cells
      .map((cell, index) => ({ cell, index, forward: down !== 0 ? (cell.row - from.row) * down : (cell.column - from.column) * over, aside: down !== 0 ? Math.abs(cell.column - from.column) : Math.abs(cell.row - from.row) }))
      .filter((entry) => entry.forward > 0 && (!between || entry.aside === 0))
      .toSorted((a, b) => a.aside - b.aside || a.forward - b.forward)[0];
    if (!ahead) return;
    event.currentTarget.querySelector<HTMLElement>(`[data-cell="${ahead.index}"]`)?.focus();
    choose(ahead.cell);
  };

  return (
    <>
      <div role="radiogroup" aria-label={label} className="m-align-grid" data-direction={direction} data-between={between} onKeyDown={onKeyDown}>
        {cells.map((cell, index) => (
          <Tooltip key={`${cell.align}:${cell.justify}`} label={cell.name}>
            <button
              type="button"
              role="radio"
              className="m-align-cell"
              data-cell={index}
              data-across={cell.align}
              data-under={under(cell) || undefined}
              aria-checked={chosen(cell)}
              aria-label={cell.name}
              tabIndex={cell === first ? 0 : -1}
              style={{ gridArea: area(cell) }}
              onClick={() => choose(cell)}
            >
              <span className="m-align-bars">
                <span />
                <span />
                <span />
              </span>
            </button>
          </Tooltip>
        ))}
        {stretch && (
          <span className="m-align-stretch" style={{ gridArea: bars }}>
            <span />
            <span />
            <span />
          </span>
        )}
      </div>
      {(canSpread || canStretch) && (
        <div className="m-align-more">
          {canSpread && <IconButton icon={row ? AlignHorizontalSpaceBetween : AlignVerticalSpaceBetween} label="Space between" pressed={between} onClick={() => onChange({ justify: between ? along[0] : "between" })} />}
          {canStretch && <IconButton icon={row ? StretchVertical : StretchHorizontal} label="Stretch" pressed={stretch} onClick={() => onChange({ align: stretch ? across[0] : "stretch" })} />}
        </div>
      )}
    </>
  );
}
