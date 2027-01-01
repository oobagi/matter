import { linkedFrame, type BoxItem, type ComponentItem, type FrameItem, type GroupItem, type Item, type SectionItem } from "../../shared/board.ts";
import type { Part } from "../../shared/bridge.ts";
import type { Theme } from "../../shared/config.ts";
import { controlValues, startSize, type Control, type DefinitionInfo } from "../../shared/definitions.ts";
import { DEVICE_PRESETS, matchPreset, presetSize } from "../../shared/devices.ts";
import { partAt, valueName, valueWords } from "../../shared/parts.ts";
import { isHeld, rootOf } from "../../shared/tree.ts";
import { words } from "../../shared/words.ts";
import { memo, type ReactNode } from "react";
import { chooseImage, patchItems, renameItem, setNumber as setItemNumber } from "../app/actions.ts";
import { openPartDetails, partWhere, selectedPart, shapeOf } from "../app/parts.ts";
import { foldOf } from "../app/sidebar.ts";
import { boardSize } from "../app/sizing.ts";
import { boundsOf, boundsOfAll } from "../app/items.ts";
import { measure, useStore } from "../app/store.ts";
import { Button, EmptyState, NumberField, PanelSection, Property, Select, Switch, TextField } from "../ui/index.ts";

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

/** Take a number an item has away, or set it. */
function setNumber(id: string, key: "x" | "y" | "w" | "h") {
  return (value: number | undefined) => setItemNumber(id, key, value);
}

/** How large something loose on the board is. A side it works out itself shows what it came to: typing over it sets it, and emptying the field hands it back. */
function LooseSizeRows({ item }: { item: BoxItem }) {
  useStore((state) => state.measured);
  const box = boundsOf(item, measure);
  const ownW = "w" in item ? item.w : undefined;
  const ownH = "h" in item ? item.h : undefined;
  const autoW = item.type === "text" || item.type === "component";
  const autoH = item.type === "component";
  return (
    <>
      <Property label="Width">
        <NumberField label="Width" value={autoW ? (ownW ?? Math.round(box.w)) : box.w} min={1} optional={autoW} onChange={setNumber(item.id, "w")} />
      </Property>
      {item.type !== "text" && (
        <Property label="Height">
          <NumberField label="Height" value={autoH ? (ownH ?? Math.round(box.h)) : box.h} min={1} optional={autoH} onChange={setNumber(item.id, "h")} />
        </Property>
      )}
    </>
  );
}

/** Where something loose on the board is. It comes last, since it is dragged far more often than it is typed. */
function PositionRow({ item }: { item: BoxItem }) {
  return (
    <Property label="Position">
      <NumberField label="X" lead="X" value={item.x} onChange={setNumber(item.id, "x")} />
      <NumberField label="Y" lead="Y" value={item.y} onChange={setNumber(item.id, "y")} />
    </Property>
  );
}

/** Size and position, under a name of their own, for something with other rows over them. */
function LooseSize({ item, device }: { item: BoxItem; device?: ReactNode }) {
  const folded = useStore((state) => state.folded);
  return (
    <PanelSection title="Size" fold={foldOf(folded, "size")}>
      {device}
      <LooseSizeRows item={item} />
    </PanelSection>
  );
}

function Position({ item }: { item: BoxItem }) {
  return (
    <PanelSection>
      <PositionRow item={item} />
    </PanelSection>
  );
}

/** A group: what it is called, and where its top left corner is. It has no size or look of its own, and moving it moves everything in it. */
function GroupProperties({ item }: { item: GroupItem }) {
  const items = useStore((state) => state.items);
  useStore((state) => state.measured);
  const box = boundsOfAll([item], measure, items);
  const moveTo = (axis: "x" | "y") => (value: number | undefined) => {
    if (value !== undefined && box) setItemNumber(item.id, axis, value);
  };
  return (
    <>
      <PanelSection>
        <Property label="Name">
          {/* With no name of its own it goes by what it is, and an empty field hands the name back. */}
          <TextField label="Name" value={item.name ?? "Group"} onChange={(name) => renameItem(item.id, name)} />
        </Property>
      </PanelSection>
      {box && (
        <PanelSection>
          <Property label="Position">
            <NumberField label="X" lead="X" value={Math.round(box.x)} onChange={moveTo("x")} />
            <NumberField label="Y" lead="Y" value={Math.round(box.y)} onChange={moveTo("y")} />
          </Property>
        </PanelSection>
      )}
    </>
  );
}

/** One of a live component's controls, as the control its type asks for. Its name and its choices are the project's, shown as words. */
export function ControlField({ name, control, value, onChange }: { name: string; control: Control; value: unknown; onChange: (value: unknown) => void }) {
  const label = words(name);
  switch (control.type) {
    case "select":
      return <Select label={label} value={String(value)} options={control.options.map((option) => ({ value: option, label: words(option) }))} onChange={onChange} />;
    case "toggle":
      return <Switch label={label} checked={Boolean(value)} onChange={onChange} />;
    case "number":
      return <NumberField label={label} value={Number(value)} step={control.step ?? 1} onChange={(next) => onChange(next ?? control.value)} {...(control.min === undefined ? {} : { min: control.min })} {...(control.max === undefined ? {} : { max: control.max })} />;
    case "text":
      return <TextField live label={label} value={String(value ?? "")} onChange={onChange} />;
  }
}

/** The rows for some of a component's controls, each named in words. */
function ControlRows({ item, controls, values }: { item: ComponentItem; controls: readonly (readonly [string, Control])[]; values: Record<string, unknown> }) {
  return controls.map(([name, control]) => (
    <Property key={name} label={words(name)}>
      <ControlField name={name} control={control} value={values[name]} onChange={(value) => patch<ComponentItem>([item.id], (other) => ({ ...other, values: { ...other.values, [name]: value } }), `values:${item.id}:${name}`)} />
    </Property>
  ));
}

/** The screen a click on a component goes to in Preview. */
function LinkProperty({ item, screens }: { item: ComponentItem; screens: readonly FrameItem[] }) {
  const items = useStore((state) => state.items);
  return (
    <Property label="Link to">
      <Select
        label="Link to"
        value={linkedFrame(items, item)?.id ?? NOWHERE}
        options={[{ value: NOWHERE, label: "None" }, ...screens.map((frame) => ({ value: frame.id, label: frame.title }))]}
        onChange={(next) =>
          patch<ComponentItem>([item.id], (other) => {
            const { link: _link, ...rest } = other;
            return next === NOWHERE ? rest : { ...rest, link: next };
          })
        }
      />
    </Property>
  );
}

/**
 * A component, in one order whatever it is: what it says, how large it is,
 * and last where it is. A part with nothing in it is not there.
 */
function ComponentProperties({ item, definition }: { item: ComponentItem; definition: DefinitionInfo | undefined }) {
  const items = useStore((state) => state.items);
  // What holds it may turn the other way, and it may be drawn at another size: both change which sides can be set.
  useStore((state) => state.measured);
  const loading = useStore((state) => state.runtime.status === "loading");
  if (!definition) return loading ? null : <EmptyState>No component has the id "{item.component}".</EmptyState>;
  const values = controlValues(definition.controls, item.values);
  const rest = item.state === undefined ? Object.entries(definition.controls) : [];
  // The words come first: they are what is changed most.
  const own = [...rest.filter(([, control]) => control.type === "text"), ...rest.filter(([, control]) => control.type !== "text")];
  const states = [...(definition.live ? [{ value: LIVE, label: "Live" }] : []), ...definition.states.map((state) => ({ value: state.label, label: words(state.label) }))];
  const home = rootOf(items, item.id);
  const screens = items.filter((other): other is FrameItem => other.type === "frame" && other.id !== home);

  const setState = (next: string) =>
    patch<ComponentItem>([item.id], (other) => {
      const { state: _state, w: _w, h: _h, ...kept } = other;
      const to = next === LIVE ? undefined : next;
      // A size the last state started at goes with it; a size the person set stays. One not looked at yet is sized once it has drawn.
      const from = { ...startSize(definition, other.state), ...boardSize(definition, other.state) };
      const start = boardSize(definition, to) ?? {};
      const w = other.w === undefined || other.w === from.w || other.w === from.width ? start.w : other.w;
      const h = other.h === undefined || other.h === from.h || other.h === from.height ? start.h : other.h;
      return { ...kept, ...(to === undefined ? {} : { state: to }), ...(w ? { w } : {}), ...(h ? { h } : {}) };
    });

  return (
    <>
      {(own.length > 0 || states.length > 1 || screens.length > 0) && (
        <PanelSection>
          <ControlRows item={item} controls={own} values={values} />
          {states.length > 1 && (
            <Property label="State">
              <Select label="State" value={item.state ?? LIVE} options={states} onChange={setState} />
            </Property>
          )}
          {screens.length > 0 && <LinkProperty item={item} screens={screens} />}
        </PanelSection>
      )}
      {!isHeld(item) && <LooseSize item={item} />}
      {!isHeld(item) && <Position item={item} />}
    </>
  );
}

/** The theme a section or a screen shows what it holds in, so two themes can sit side by side on one board. */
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

function NameProperty({ item }: { item: SectionItem }) {
  return (
    <Property label="Name">
      <TextField label="Name" value={item.title} onChange={(title) => title.trim() && patch<SectionItem>([item.id], (other) => ({ ...other, title: title.trim() }))} />
    </Property>
  );
}

/** A screen: its theme, its device and its size. Its name is typed over the screen itself. */
function ScreenProperties({ item }: { item: FrameItem }) {
  const preset = matchPreset(item);
  const options = [...DEVICE_PRESETS.map((device) => ({ value: device.id, label: device.name })), ...(preset ? [] : [{ value: "custom", label: "Custom" }])];
  const themed = useStore((state) => (state.info?.themes.length ?? 0) > 1);
  return (
    <>
      {themed && (
        <PanelSection>
          <ThemeProperty item={item} />
        </PanelSection>
      )}
      <LooseSize
        item={item}
        device={
          <Property label="Device">
            <Select
              label="Device"
              value={preset?.id ?? "custom"}
              options={options}
              onChange={(id) => {
                const device = DEVICE_PRESETS.find((candidate) => candidate.id === id);
                // A screen still named after its device is renamed with it. A name the person gave stays.
                if (device) patch<FrameItem>([item.id], (other) => ({ ...other, ...presetSize(device, other), title: DEVICE_PRESETS.some((candidate) => candidate.name === other.title) ? device.name : other.title }));
              }}
            />
          </Property>
        }
      />
      <Position item={item} />
    </>
  );
}

function ItemProperties({ item }: { item: BoxItem }) {
  const definition = useStore((state) => (item.type === "component" ? state.runtime.definitions.find((candidate) => candidate.id === item.component) : undefined));
  switch (item.type) {
    // How a note, a text and a shape look is set on the bar over them.
    case "note":
    case "text":
    case "shape":
      return (
        <PanelSection>
          <LooseSizeRows item={item} />
          <PositionRow item={item} />
        </PanelSection>
      );
    case "section":
      return (
        <>
          <PanelSection>
            <NameProperty item={item} />
            <ThemeProperty item={item} />
          </PanelSection>
          <LooseSize item={item} />
          <Position item={item} />
        </>
      );
    case "frame":
      return <ScreenProperties item={item} />;
    case "component":
      return <ComponentProperties item={item} definition={definition} />;
    case "image":
      return (
        <PanelSection>
          {/* An empty one waits for its picture. */}
          {item.src === undefined && (
            <Property label="Image">
              <Button onClick={() => chooseImage(item.id)}>Choose image</Button>
            </Property>
          )}
          <LooseSizeRows item={item} />
          <PositionRow item={item} />
        </PanelSection>
      );
  }
}

/**
 * A part of a component: what it is part of, the values it was given, and the way to its own component. All of it is
 * read and none of it is set: a part is changed in the project's code. The values are plain words, with no box around them.
 */
function PartProperties({ item, path, part }: { item: string; path: readonly number[]; part: Part }) {
  const controls = useStore((state) => state.runtime.definitions.find((candidate) => candidate.id === part.component)?.controls);
  return (
    <PanelSection>
      <Property label="Part of">
        <span className="m-property-value">{partWhere(item, path)}</span>
      </Property>
      {part.values.map(({ name, value }) => {
        const control = controls?.[name];
        const said = valueWords(value, control?.type === "select" ? control.options : []);
        return (
          said !== "" && (
            <Property key={name} label={valueName(name, value)}>
              <span className="m-property-value">{said}</span>
            </Property>
          )
        );
      })}
      <Property label="Component">
        <Button onClick={() => openPartDetails(part.component)}>Details</Button>
      </Property>
    </PanelSection>
  );
}

/**
 * What can be changed about the one thing selected, a row for each. It is the inside of the panel that opens from the
 * bar over it (`SelectionBar.tsx`). With a part of a component selected, it is what there is to read about the part.
 */
export const Properties = memo(function Properties({ item }: { item: BoxItem | GroupItem }) {
  const selection = useStore((state) => state.selection);
  const part = useStore((state) => state.part);
  // A part is read from what the project drew, so it is read again when that changes.
  useStore((state) => state.drawn);
  const looking = selectedPart({ selection, part });
  const looked = looking?.item === item.id ? partAt(shapeOf(looking.item), looking.path) : undefined;
  if (looking && looked) return <PartProperties item={item.id} path={looking.path} part={looked} />;
  return item.type === "group" ? <GroupProperties item={item} /> : <ItemProperties item={item} />;
});
