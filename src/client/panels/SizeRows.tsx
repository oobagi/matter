/**
 * How wide and how tall something in a container is, as its own component
 * can be told: a row for each side that can be set. They write the same
 * controls a drag of the edge beside it does (`canvas/Sizers.tsx`), so the
 * two follow each other.
 */
import type { ComponentItem } from "../../shared/board.ts";
import type { SizedSide } from "../../shared/layout.ts";
import { canFill, canHug, namedSizes, SIZED_SIDES, sizeWords, stepped } from "../../shared/size.ts";
import { layoutFor } from "../app/layout.ts";
import { setSize, sizesOf, type SideSize } from "../app/size.ts";
import { measure, useStore } from "../app/store.ts";
import { NumberField, Property, SegmentedControl, Select } from "../ui/index.ts";

/** The choices that are not one of the control's own values. No value of a control can start like these. */
const HUG = "\u0000hug";
const FILL = "\u0000fill";
const FIXED = "\u0000fixed";

const ROWS: Readonly<Record<SizedSide, { label: string; fixed: string }>> = { width: { label: "Width", fixed: "Fixed width" }, height: { label: "Height", fixed: "Fixed height" } };

function SizeRow({ id, sizing }: { id: string; sizing: SideSize }) {
  const { side, now } = sizing;
  const words = ROWS[side];
  const spec = sizing.size?.spec;
  const number = spec?.type === "number" ? spec : undefined;
  const hug = sizing.size?.hug;
  const options = [
    ...(canHug(sizing) ? [{ value: HUG, label: "Hug" }] : []),
    ...(canFill(sizing) ? [{ value: FILL, label: "Fill" }] : []),
    ...namedSizes(sizing).map((name) => ({ value: name, label: sizeWords(name) })),
    ...(number ? [{ value: FIXED, label: "Fixed" }] : []),
  ];
  const value = now.kind === "hug" ? HUG : now.kind === "fill" ? FILL : now.kind === "fixed" ? FIXED : now.value;

  const pick = (next: string) => {
    if (next === HUG) return setSize(id, side, { kind: "hug" });
    if (next === FILL) return setSize(id, side, { kind: "fill" });
    if (next !== FIXED) return setSize(id, side, { kind: "named", value: next });
    if (!number) return;
    // A size typed from here on starts at the size the thing is drawn at, so picking Fixed moves nothing much.
    const drawn = measure(id);
    setSize(id, side, { kind: "fixed", value: stepped(number, (side === "width" ? drawn?.w : drawn?.h) ?? number.value, typeof hug === "number" ? hug : undefined) });
  };

  const typed = number && now.kind === "fixed" && (
    <NumberField
      label={words.fixed}
      value={now.value}
      step={number.step ?? 1}
      onChange={(next) => next !== undefined && setSize(id, side, { kind: "fixed", value: next }, `size:${id}:${side}`)}
      {...(number.min === undefined ? {} : { min: number.min })}
      {...(number.max === undefined ? {} : { max: number.max })}
    />
  );

  // A number that can be nothing else is only the number.
  if (options.length === 1 && number) return <Property label={words.label}>{typed}</Property>;
  const two = options.length === 2 && options[0]?.value === HUG && options[1]?.value === FILL;
  return (
    <Property label={words.label}>
      {typed}
      {two ? <SegmentedControl label={words.label} value={value} options={options} onChange={pick} /> : <Select label={words.label} value={value} options={options} onChange={pick} />}
    </Property>
  );
}

/** The Width and Height rows of something a container or a screen holds. A side its component cannot be told anything about has no row. */
export function SizeRows({ item }: { item: ComponentItem }) {
  const layout = useStore(layoutFor);
  // What holds it may turn the other way, and it may be drawn at another size: both change what a row says.
  useStore((state) => state.items);
  useStore((state) => state.measured);
  const sides = sizesOf(item, layout);
  return SIZED_SIDES.map((side) => {
    const sizing = sides[side];
    return sizing ? <SizeRow key={side} id={item.id} sizing={sizing} /> : null;
  });
}
