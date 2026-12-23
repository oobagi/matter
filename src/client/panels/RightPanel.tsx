import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceAround, AlignStartHorizontal, AlignStartVertical, AlignVerticalSpaceAround, PanelRight, PanelRightClose } from "lucide-react";
import { isBox, linkedFrame, NOTE_COLORS, type BoxItem, type ComponentItem, type FrameItem, type Item, type NoteColor, type SectionItem, type TextSize } from "../../shared/board.ts";
import type { Theme } from "../../shared/config.ts";
import { controlValues, startSize, type Control, type DefinitionInfo } from "../../shared/definitions.ts";
import { DEVICE_PRESETS, matchPreset, presetSize } from "../../shared/devices.ts";
import { isHeld, rootOf, slotOf } from "../../shared/tree.ts";
import { useMemo } from "react";
import { align, chooseImage, distribute, patchItems, setPage, togglePanel } from "../app/actions.ts";
import { copyPage, downloadPage } from "../app/export.ts";
import { slotsFor } from "../app/nesting.ts";
import { foldOf } from "../app/sidebar.ts";
import { boardSize } from "../app/sizing.ts";
import { boundsOf } from "../app/items.ts";
import { measure, useStore } from "../app/store.ts";
import { Button, EmptyState, IconButton, NumberField, Panel, PanelSection, Property, SegmentedControl, Select, Swatches, Switch, TextField, usePresence } from "../ui/index.ts";

const COLOR_NAMES: Readonly<Record<NoteColor, string>> = { yellow: "Yellow", pink: "Pink", blue: "Blue", green: "Green", purple: "Purple", gray: "Gray" };
const COLORS = NOTE_COLORS.map((value) => ({ value, label: COLOR_NAMES[value], color: `var(--m-note-${value})` }));
const TEXT_SIZES: readonly { value: TextSize; label: string }[] = [
  { value: "small", label: "S" },
  { value: "medium", label: "M" },
  { value: "large", label: "L" },
  { value: "huge", label: "XL" },
];
const TYPE_NAMES: Readonly<Record<Item["type"], string>> = { note: "Note", text: "Text", image: "Image", section: "Section", frame: "Frame", component: "Component", arrow: "Arrow" };
/** The value the state picker uses for a component that follows its controls. */
const LIVE = "\u0000live";
/** The value the theme picker uses for a section or frame that follows the board. */
const BOARDS = "\u0000board";
/** The value the link picker uses for a component that goes nowhere. */
const NOWHERE = "\u0000none";
const NO_THEMES: readonly Theme[] = [];

function patch<T extends Item>(ids: readonly string[], change: (item: T) => T, merge?: string): void {
  patchItems(ids, (item) => change(item as T), merge);
}

function Layout({ item }: { item: BoxItem }) {
  useStore((state) => state.measured);
  const folded = useStore((state) => state.folded);
  const box = boundsOf(item, measure);
  const ownW = "w" in item ? item.w : undefined;
  const ownH = "h" in item ? item.h : undefined;
  const autoW = item.type === "text" || item.type === "component";
  const autoH = item.type === "component";
  const set = (key: "x" | "y" | "w" | "h") => (value: number | undefined) =>
    patchItems([item.id], (other) => {
      if (value !== undefined) return { ...other, [key]: Math.round(value) } as Item;
      const { [key]: _removed, ...rest } = other as unknown as Record<string, unknown>;
      return rest as unknown as Item;
    });
  return (
    <PanelSection title="Layout" fold={foldOf(folded, "layout")}>
      <Property label="Position">
        <NumberField label="X" lead="X" value={item.x} onChange={set("x")} />
        <NumberField label="Y" lead="Y" value={item.y} onChange={set("y")} />
      </Property>
      <Property label="Size">
        <NumberField label="Width" lead="W" value={autoW ? ownW : box.w} placeholder={autoW ? String(Math.round(box.w)) : ""} min={1} optional={autoW} onChange={set("w")} />
        {item.type !== "text" && <NumberField label="Height" lead="H" value={autoH ? ownH : box.h} placeholder={autoH ? String(Math.round(box.h)) : ""} min={1} optional={autoH} onChange={set("h")} />}
      </Property>
    </PanelSection>
  );
}

/** One of a live component's controls, as the control its type asks for. */
export function ControlField({ name, control, value, onChange }: { name: string; control: Control; value: unknown; onChange: (value: unknown) => void }) {
  switch (control.type) {
    case "select":
      return <Select label={name} value={String(value)} options={control.options.map((option) => ({ value: option, label: option }))} onChange={onChange} />;
    case "toggle":
      return <Switch label={name} checked={Boolean(value)} onChange={onChange} />;
    case "number":
      return <NumberField label={name} value={Number(value)} step={control.step ?? 1} onChange={(next) => onChange(next ?? control.value)} {...(control.min === undefined ? {} : { min: control.min })} {...(control.max === undefined ? {} : { max: control.max })} />;
    case "text":
      return <TextField live label={name} value={String(value ?? "")} onChange={onChange} />;
  }
}

/** Which of its holder's places a held component is in, when the holder has more than one. */
function SlotProperty({ item }: { item: ComponentItem }) {
  const holder = useStore((state) => (item.parent === undefined ? undefined : state.items.find((other) => other.id === item.parent)));
  // Read again when the definitions are, so a slot added to one shows up.
  useStore((state) => state.runtime.definitions);
  const slots = slotsFor(holder) ?? [];
  if (!isHeld(item) || slots.length < 2) return null;
  return (
    <PanelSection>
      <Property label="Slot">
        <Select
          label="Slot"
          value={slotOf(item, slots)}
          options={slots.map((slot) => ({ value: slot, label: slot }))}
          onChange={(next) =>
            patch<ComponentItem>([item.id], (other) => {
              const { slot: _slot, ...rest } = other;
              // The first slot is where one goes when the file names none.
              return next === slots[0] ? rest : { ...rest, slot: next };
            })
          }
        />
      </Property>
    </PanelSection>
  );
}

/** The frame a click on a component goes to under Interact. It is offered once there is another frame to go to. */
function LinkProperty({ item }: { item: ComponentItem }) {
  const items = useStore((state) => state.items);
  const home = rootOf(items, item.id);
  const frames = items.filter((other): other is FrameItem => other.type === "frame" && other.id !== home);
  if (frames.length === 0) return null;
  return (
    <PanelSection>
      <Property label="Link">
        <Select
          label="Link"
          value={linkedFrame(items, item)?.id ?? NOWHERE}
          options={[{ value: NOWHERE, label: "None" }, ...frames.map((frame) => ({ value: frame.id, label: frame.title }))]}
          onChange={(next) =>
            patch<ComponentItem>([item.id], (other) => {
              const { link: _link, ...rest } = other;
              return next === NOWHERE ? rest : { ...rest, link: next };
            })
          }
        />
      </Property>
    </PanelSection>
  );
}

function ComponentProperties({ item, definition }: { item: ComponentItem; definition: DefinitionInfo | undefined }) {
  const folded = useStore((state) => state.folded);
  if (!definition) return <EmptyState>No component has the id "{item.component}".</EmptyState>;
  const values = controlValues(definition.controls, item.values);
  const controls = Object.entries(definition.controls);
  const props = Object.entries(definition.props);
  const states = [...(definition.live ? [{ value: LIVE, label: "Live" }] : []), ...definition.states.map((state) => ({ value: state.label, label: state.label }))];

  const setState = (next: string) =>
    patch<ComponentItem>([item.id], (other) => {
      const { state: _state, w: _w, h: _h, ...rest } = other;
      const to = next === LIVE ? undefined : next;
      // A size the last state started at goes with it; a size the person set stays. One not looked at yet is sized once it has drawn.
      const from = { ...startSize(definition, other.state), ...boardSize(definition, other.state) };
      const start = boardSize(definition, to) ?? {};
      const w = other.w === undefined || other.w === from.w || other.w === from.width ? start.w : other.w;
      const h = other.h === undefined || other.h === from.h || other.h === from.height ? start.h : other.h;
      return { ...rest, ...(to === undefined ? {} : { state: to }), ...(w ? { w } : {}), ...(h ? { h } : {}) };
    });

  return (
    <>
      {definition.about && (
        <PanelSection>
          <p className="m-about">{definition.about}</p>
        </PanelSection>
      )}
      {states.length > 1 && (
        <PanelSection>
          <Property label="State">
            <Select label="State" value={item.state ?? LIVE} options={states} onChange={setState} />
          </Property>
        </PanelSection>
      )}
      <SlotProperty item={item} />
      <LinkProperty item={item} />
      {item.state === undefined && controls.length > 0 && (
        <PanelSection title="Controls" fold={foldOf(folded, "controls")}>
          {controls.map(([name, control]) => (
            <Property key={name} label={name}>
              <ControlField name={name} control={control} value={values[name]} onChange={(value) => patch<ComponentItem>([item.id], (other) => ({ ...other, values: { ...other.values, [name]: value } }), `values:${item.id}:${name}`)} />
            </Property>
          ))}
        </PanelSection>
      )}
      {props.length > 0 && (
        <PanelSection title="Props" fold={foldOf(folded, "props")}>
          <dl className="m-props">
            {props.map(([name, type]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{type}</dd>
              </div>
            ))}
          </dl>
        </PanelSection>
      )}
    </>
  );
}

/** The theme a section or frame shows what it holds in, so two themes can sit side by side on one board. */
function ThemeProperty({ item }: { item: SectionItem | FrameItem }) {
  const themes = useStore((state) => state.info?.themes) ?? NO_THEMES;
  if (themes.length < 2) return null;
  const options = [{ value: BOARDS, label: "Same as board" }, ...themes.map((theme) => ({ value: theme.name, label: theme.name }))];
  return (
    <Property label="Theme">
      <Select
        label="Theme"
        value={themes.some((theme) => theme.name === item.theme) ? (item.theme as string) : BOARDS}
        options={options}
        onChange={(next) =>
          patch<SectionItem | FrameItem>([item.id], (other) => {
            const { theme: _theme, ...rest } = other;
            return next === BOARDS ? rest : { ...rest, theme: next };
          })
        }
      />
    </Property>
  );
}

function ItemProperties({ item }: { item: BoxItem }) {
  const definition = useStore((state) => (item.type === "component" ? state.runtime.definitions.find((candidate) => candidate.id === item.component) : undefined));
  switch (item.type) {
    case "note":
      return (
        <PanelSection>
          <Property label="Color">
            <Swatches label="Color" value={item.color} options={COLORS} onChange={(color) => patch<typeof item>([item.id], (other) => ({ ...other, color }))} />
          </Property>
        </PanelSection>
      );
    case "text":
      return (
        <PanelSection>
          <Property label="Size">
            <SegmentedControl label="Size" value={item.size} options={TEXT_SIZES} onChange={(size) => patch<typeof item>([item.id], (other) => ({ ...other, size }))} />
          </Property>
        </PanelSection>
      );
    case "section":
      return (
        <PanelSection>
          <Property label="Name">
            <TextField label="Name" value={item.title} onChange={(title) => title.trim() && patch<typeof item>([item.id], (other) => ({ ...other, title: title.trim() }))} />
          </Property>
          <Property label="Color">
            <Swatches label="Color" value={item.color} options={COLORS} onChange={(color) => patch<typeof item>([item.id], (other) => ({ ...other, color }))} />
          </Property>
          <ThemeProperty item={item} />
        </PanelSection>
      );
    case "frame": {
      const preset = matchPreset(item);
      const options = [...DEVICE_PRESETS.map((device) => ({ value: device.id, label: device.name })), ...(preset ? [] : [{ value: "custom", label: "Custom" }])];
      return (
        <PanelSection>
          <Property label="Name">
            <TextField label="Name" value={item.title} onChange={(title) => title.trim() && patch<typeof item>([item.id], (other) => ({ ...other, title: title.trim() }))} />
          </Property>
          <Property label="Screen">
            <Select
              label="Screen"
              value={preset?.id ?? "custom"}
              options={options}
              onChange={(id) => {
                const device = DEVICE_PRESETS.find((candidate) => candidate.id === id);
                // A frame still named after its screen is renamed with it. A name the person gave stays.
                if (device) patch<typeof item>([item.id], (other) => ({ ...other, ...presetSize(device, other), title: DEVICE_PRESETS.some((candidate) => candidate.name === other.title) ? device.name : other.title }));
              }}
            />
          </Property>
          <ThemeProperty item={item} />
          <Property label="Page">
            <Switch label="Page" checked={item.page === true} onChange={(page) => setPage(item.id, page)} />
          </Property>
          {item.page === true && (
            <Property label="Export">
              <Button onClick={() => void copyPage(item.id)}>Copy</Button>
              <Button onClick={() => void downloadPage(item.id)}>Download</Button>
            </Property>
          )}
        </PanelSection>
      );
    }
    case "component":
      return <ComponentProperties item={item} definition={definition} />;
    case "image":
      // An empty one waits for its picture.
      if (item.src !== undefined) return null;
      return (
        <PanelSection>
          <Property label="Image">
            <Button onClick={() => chooseImage(item.id)}>Choose image</Button>
          </Property>
        </PanelSection>
      );
  }
}

/** Lining several items up with each other, and spacing three or more evenly. */
function Arrange({ count }: { count: number }) {
  const folded = useStore((state) => state.folded);
  return (
    <PanelSection title="Arrange" fold={foldOf(folded, "arrange")}>
      <Property label="Align">
        <IconButton icon={AlignStartVertical} label="Align left" shortcut="alt+a" onClick={() => align("left")} />
        <IconButton icon={AlignCenterVertical} label="Align centers" shortcut="alt+h" onClick={() => align("center")} />
        <IconButton icon={AlignEndVertical} label="Align right" shortcut="alt+d" onClick={() => align("right")} />
        <IconButton icon={AlignStartHorizontal} label="Align top" shortcut="alt+w" onClick={() => align("top")} />
        <IconButton icon={AlignCenterHorizontal} label="Align middles" shortcut="alt+v" onClick={() => align("middle")} />
        <IconButton icon={AlignEndHorizontal} label="Align bottom" shortcut="alt+s" onClick={() => align("bottom")} />
      </Property>
      {count > 2 && (
        <Property label="Space">
          <IconButton icon={AlignHorizontalSpaceAround} label="Space evenly across" onClick={() => distribute("x")} />
          <IconButton icon={AlignVerticalSpaceAround} label="Space evenly down" onClick={() => distribute("y")} />
        </Property>
      )}
    </PanelSection>
  );
}

/** What can be changed about the selection, down the right side. It shows only while something is selected. */
export function RightPanel() {
  const open = useStore((state) => state.panels.right);
  const items = useStore((state) => state.items);
  const selection = useStore((state) => state.selection);
  const definitions = useStore((state) => state.runtime.definitions);
  const picked = useMemo(() => items.filter((item): item is BoxItem => isBox(item) && selection.includes(item.id)), [items, selection]);
  // What was last selected is kept for a moment after it is let go, so the panel is seen going.
  const shown = usePresence(open && picked.length > 0 ? picked : null);

  if (!open) {
    return (
      <div className="m-ui m-surface m-collapsed" data-side="right">
        <IconButton icon={PanelRight} label="Show properties" tooltipSide="bottom" onClick={() => togglePanel("right")} />
      </div>
    );
  }
  const chosen = shown.value;
  if (!chosen) return null;

  const only = chosen.length === 1 ? chosen[0] : undefined;
  // What something else holds is laid out by that: it has no place or size of its own to set, and nothing to line up.
  const free = chosen.filter((item) => !isHeld(item));
  const title = only ? (only.type === "component" ? (definitions.find((definition) => definition.id === only.component)?.name ?? "Component") : TYPE_NAMES[only.type]) : `${chosen.length} items`;
  const allNotes = chosen.every((item) => item.type === "note" || item.type === "section");

  return (
    <Panel side="right" title={title} leaving={shown.leaving} actions={<IconButton icon={PanelRightClose} label="Hide properties" tooltipSide="bottom" onClick={() => togglePanel("right")} />}>
      {only ? (
        <>
          <ItemProperties item={only} />
          {!isHeld(only) && <Layout item={only} />}
        </>
      ) : (
        <>
          {free.length > 1 && <Arrange count={free.length} />}
          {allNotes && (
          <PanelSection>
            <Property label="Color">
              <Swatches
                label="Color"
                value={chosen.every((item) => "color" in item && item.color === (chosen[0] as { color?: NoteColor }).color) ? (chosen[0] as { color: NoteColor }).color : undefined}
                options={COLORS}
                onChange={(color) =>
                  patchItems(
                    chosen.map((item) => item.id),
                    (item) => (item.type === "note" || item.type === "section" ? { ...item, color } : item),
                  )
                }
              />
            </Property>
          </PanelSection>
          )}
        </>
      )}
    </Panel>
  );
}
