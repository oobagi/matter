/**
 * How wide and how tall something in a container is. Every component has
 * both rows: how large it is drawn, which can be typed over, and whether it
 * is Fixed at that, Hugs what is in it, or Fills the room there is. Its
 * component's own named sizes follow those. `app/size.ts` says which of
 * them its own controls are told and which Matter sets itself.
 */
import type { ComponentItem } from "../../shared/board.ts";
import type { SizedSide } from "../../shared/layout.ts";
import { namedSizes, SIZED_SIDES, sizeWords } from "../../shared/size.ts";
import { layoutFor } from "../app/layout.ts";
import { heldSides, setHeldSize, type HeldSide } from "../app/size.ts";
import { measure, useStore } from "../app/store.ts";
import { NumberField, Property, Select } from "../ui/index.ts";

/** The choices that are not one of the control's own values. No value of a control can start like these. */
const FIXED = "\u0000fixed";
const HUG = "\u0000hug";
const FILL = "\u0000fill";

const ROWS: Readonly<Record<SizedSide, { label: string; size: string }>> = { width: { label: "Width", size: "Width in pixels" }, height: { label: "Height", size: "Height in pixels" } };

function SizeRow({ id, held }: { id: string; held: HeldSide }) {
  const { side, now } = held;
  const words = ROWS[side];
  const place = measure(id);
  const drawn = place ? Math.round(side === "width" ? place.w : place.h) : undefined;
  const options = [
    { value: FIXED, label: "Fixed" },
    { value: HUG, label: "Hug" },
    { value: FILL, label: "Fill" },
    ...(held.sizing ? namedSizes(held.sizing) : []).map((name, index) => ({ value: name, label: sizeWords(name), apart: index === 0 })),
  ];
  const value = now.kind === "fixed" ? FIXED : now.kind === "hug" ? HUG : now.kind === "fill" ? FILL : now.value;

  const pick = (next: string) => {
    if (next === HUG) return setHeldSize(id, side, { kind: "hug" });
    if (next === FILL) return setHeldSize(id, side, { kind: "fill" });
    if (next !== FIXED) return setHeldSize(id, side, { kind: "named", value: next });
    // Fixed starts at the size the thing is drawn at, so picking it moves nothing.
    if (drawn !== undefined) setHeldSize(id, side, { kind: "fixed", value: drawn });
  };

  return (
    <Property label={words.label}>
      <NumberField label={words.size} value={now.kind === "fixed" ? now.value : drawn} min={1} onChange={(next) => next !== undefined && setHeldSize(id, side, { kind: "fixed", value: next }, `size:${id}:${side}`)} />
      <Select label={words.label} value={value} options={options} onChange={pick} />
    </Property>
  );
}

/** The Width and Height rows of something a container or a screen holds. */
export function SizeRows({ item }: { item: ComponentItem }) {
  const layout = useStore(layoutFor);
  // What holds it may turn the other way, and it may be drawn at another size: both change what a row says.
  useStore((state) => state.items);
  useStore((state) => state.measured);
  const sides = heldSides(item, layout);
  return sides ? SIZED_SIDES.map((side) => <SizeRow key={side} id={item.id} held={sides[side]} />) : null;
}
