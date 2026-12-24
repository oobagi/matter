import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceAround, AlignStartHorizontal, AlignStartVertical, AlignVerticalSpaceAround, Info, PanelRight, Ungroup } from "lucide-react";
import { isBox, linkedFrame, type BoxItem, type ComponentItem, type FrameItem, type GroupItem, type Item, type SectionItem } from "../../shared/board.ts";
import type { Part } from "../../shared/bridge.ts";
import type { Theme } from "../../shared/config.ts";
import { controlValues, startSize, type Control, type DefinitionInfo } from "../../shared/definitions.ts";
import { DEVICE_PRESETS, matchPreset, presetSize } from "../../shared/devices.ts";
import { ACROSS, ALONG, layoutControls, type Layout as LayoutComponent } from "../../shared/layout.ts";
import { partAt, valueName, valueWords } from "../../shared/parts.ts";
import { bodyOf } from "../../shared/pick.ts";
import { childrenOf, isHeld, rootOf, slotOf, type HeldItem } from "../../shared/tree.ts";
import { SIZED_SIDES } from "../../shared/size.ts";
import { words } from "../../shared/words.ts";
import { useMemo, type ReactNode } from "react";
import { align, chooseImage, distribute, patchItems, renameItem, togglePanel } from "../app/actions.ts";
import { change as changeBoard } from "../app/board.ts";
import { openDetails } from "../app/details.ts";
import { canGroup, groupSelection, ungroupSelection } from "../app/groups.ts";
import { copyPage, downloadPage } from "../app/export.ts";
import { addLayout, containerValues, isContainer, layerTitle, layoutFor, setControl, setLayout, sizingOf, unwrapSelection } from "../app/layout.ts";
import { slotsFor, takesComponents } from "../app/nesting.ts";
import { openPartDetails, partName, partWhere, selectedPart, shapeOf } from "../app/parts.ts";
import { foldOf, PANEL_WIDTHS, setPanelWidth, shownWidth } from "../app/sidebar.ts";
import { sizesOf } from "../app/size.ts";
import { boardSize } from "../app/sizing.ts";
import { boundsOf, boundsOfAll, isUnit, moveBy, withCarried } from "../app/items.ts";
import { measure, useStore } from "../app/store.ts";
import { GroupGlyph } from "../ui/glyphs.tsx";
import { SizeRows } from "./SizeRows.tsx";
import { AlignmentGrid, Button, EmptyState, IconButton, NumberField, Panel, PanelSection, Property, Scroll, SegmentedControl, Select, Switch, TextField, usePresence } from "../ui/index.ts";

const TYPE_NAMES: Readonly<Record<Item["type"], string>> = { note: "Note", text: "Text", shape: "Shape", image: "Image", section: "Section", frame: "Screen", component: "Component", arrow: "Connector", group: "Group" };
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
  return (value: number | undefined) =>
    patchItems([id], (other) => {
      if (value !== undefined) return { ...other, [key]: Math.round(value) } as Item;
      const { [key]: _removed, ...rest } = other as unknown as Record<string, unknown>;
      return rest as unknown as Item;
    });
}

/** How large something loose on the board is. A side it works out itself shows what it came to: typing over it sets it, and emptying the field hands it back. */
function LooseSize({ item, device }: { item: BoxItem; device?: ReactNode }) {
  useStore((state) => state.measured);
  const folded = useStore((state) => state.folded);
  const box = boundsOf(item, measure);
  const ownW = "w" in item ? item.w : undefined;
  const ownH = "h" in item ? item.h : undefined;
  const autoW = item.type === "text" || item.type === "component";
  const autoH = item.type === "component";
  return (
    <PanelSection title="Size" fold={foldOf(folded, "size")}>
      {device}
      <Property label="Width">
        <NumberField label="Width" value={autoW ? (ownW ?? Math.round(box.w)) : box.w} min={1} optional={autoW} onChange={setNumber(item.id, "w")} />
      </Property>
      {item.type !== "text" && (
        <Property label="Height">
          <NumberField label="Height" value={autoH ? (ownH ?? Math.round(box.h)) : box.h} min={1} optional={autoH} onChange={setNumber(item.id, "h")} />
        </Property>
      )}
    </PanelSection>
  );
}

/** Where something loose on the board is. It comes last, since it is dragged far more often than it is typed. */
function Position({ item }: { item: BoxItem }) {
  return (
    <PanelSection>
      <Property label="Position">
        <NumberField label="X" lead="X" value={item.x} onChange={setNumber(item.id, "x")} />
        <NumberField label="Y" lead="Y" value={item.y} onChange={setNumber(item.id, "y")} />
      </Property>
    </PanelSection>
  );
}

/** A group: what it is called, and where its top left corner is. It has no size or look of its own, and moving it moves everything in it. */
function GroupProperties({ item }: { item: GroupItem }) {
  const items = useStore((state) => state.items);
  useStore((state) => state.measured);
  const box = boundsOfAll([item], measure, items);
  const moveTo = (axis: "x" | "y") => (value: number | undefined) => {
    if (value === undefined || !box) return;
    const by = Math.round(value) - Math.round(box[axis]);
    if (by !== 0) changeBoard((list) => moveBy(list, list, withCarried(list, [item.id], measure), axis === "x" ? by : 0, axis === "y" ? by : 0));
  };
  return (
    <>
      <PanelSection>
        <Property label="Name">
          {/* With no name of its own it goes by what it is, and an empty field hands the name back. */}
          <TextField label="Name" value={item.name ?? TYPE_NAMES.group} onChange={(name) => renameItem(item.id, name)} />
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

const DIRECTIONS = [
  { value: "row", label: "Row" },
  { value: "column", label: "Column" },
] as const;

/**
 * How a row or a column lays out what it holds, as the project's own layout
 * component can be told: every row sets one of its props, and offers what
 * that prop allows. For a screen these are the settings of the one row or
 * column that fills it, which is the screen's own layout.
 */
function ContainerLayout({ item, definition, layout, screen = false }: { item: ComponentItem; definition: DefinitionInfo; layout: LayoutComponent; screen?: boolean }) {
  const folded = useStore((state) => state.folded);
  const holds = useStore((state) => childrenOf(state.items, item.id).length > 0);
  const now = containerValues(item, layout);
  const values = controlValues(definition.controls, item.values);
  const direction = now.direction ?? "column";
  const own = (name: string | undefined) => {
    const control = name === undefined ? undefined : definition.controls[name];
    return name !== undefined && control ? <ControlField name={name} control={control} value={values[name]} onChange={(value) => setControl(item.id, name, value)} /> : null;
  };
  const along = ALONG.filter((place) => layout.justify?.values[place] !== undefined);
  const across = ACROSS.filter((place) => layout.align?.values[place] !== undefined);
  return (
    <PanelSection title="Layout" fold={foldOf(folded, "layout")} actions={holds && !screen ? <IconButton icon={Ungroup} label="Unwrap" shortcut="alt+shift+a" keysAt="before" onClick={unwrapSelection} /> : undefined}>
      {layout.direction && (
        <Property label="Direction">
          <SegmentedControl label="Direction" value={now.direction} options={DIRECTIONS} onChange={(next) => setLayout([item.id], { direction: next })} />
        </Property>
      )}
      {along.length + across.length > 0 && (
        <Property label="Align">
          <AlignmentGrid label="Align" direction={direction} justify={along} align={across} value={{ ...(now.justify ? { justify: now.justify } : {}), ...(now.align ? { align: now.align } : {}) }} onChange={(next) => setLayout([item.id], next)} />
        </Property>
      )}
      {layout.gap !== undefined && <Property label="Gap">{own(layout.gap)}</Property>}
      {layout.padding !== undefined && <Property label="Padding">{own(layout.padding)}</Property>}
    </PanelSection>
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

/** What a slot is called: the project's name as words, and "Main" for what goes between a component's tags. */
const slotWords = (slot: string): string => (slot === "children" ? "Main" : words(slot));

/** Which of its holder's places a held component is in, when the holder has more than one. */
function SlotProperty({ item, slots }: { item: HeldItem; slots: readonly string[] }) {
  return (
    <Property label="Slot">
      <Select
        label="Slot"
        value={slotOf(item, slots)}
        options={slots.map((slot) => ({ value: slot, label: slotWords(slot) }))}
        onChange={(next) =>
          patch<ComponentItem>([item.id], (other) => {
            const { slot: _slot, ...rest } = other;
            // The first slot is where one goes when the file names none.
            return next === slots[0] ? rest : { ...rest, slot: next };
          })
        }
      />
    </Property>
  );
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
 * A component, in one order whatever it is: what it says, how it lays out
 * what it holds, how large it is, how it looks, and last where it is.
 * A part with nothing in it is not there.
 */
function ComponentProperties({ item, definition }: { item: ComponentItem; definition: DefinitionInfo | undefined }) {
  const folded = useStore((state) => state.folded);
  const layout = useStore(layoutFor);
  const items = useStore((state) => state.items);
  // What holds it may turn the other way, and it may be drawn at another size: both change which sides can be set.
  useStore((state) => state.measured);
  if (!definition) return <EmptyState>No component has the id "{item.component}".</EmptyState>;
  const values = controlValues(definition.controls, item.values);
  const container = isContainer(item, layout) ? layout : undefined;
  const sizing = sizingOf(item, layout);
  // What Layout and Size set is not listed again. A row or column's own controls for its size are for the Size rows where it is held, and are never Style.
  const sizes = container ? [container.grow, container.fill, container.width?.control, container.height?.control].filter((name): name is string => name !== undefined) : [];
  const shown = new Set([...(container ? layoutControls(container, definition.controls) : []), ...sizes, ...(sizing?.controls ?? [])]);
  const rest = item.state === undefined ? Object.entries(definition.controls).filter(([name]) => !shown.has(name)) : [];
  // The words come first: they are what is changed most.
  const own = [...rest.filter(([, control]) => control.type === "text"), ...rest.filter(([, control]) => control.type !== "text")];
  const states = [...(definition.live ? [{ value: LIVE, label: "Live" }] : []), ...definition.states.map((state) => ({ value: state.label, label: words(state.label) }))];
  const holder = item.parent === undefined ? undefined : items.find((other) => other.id === item.parent);
  const slots = isHeld(item) ? (slotsFor(holder) ?? []) : [];
  const home = rootOf(items, item.id);
  const screens = items.filter((other): other is FrameItem => other.type === "frame" && other.id !== home);
  const sides = sizesOf(item, layout);
  const sized = SIZED_SIDES.some((side) => sides[side] !== undefined);
  const says = container ? [] : own;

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
      {(says.length > 0 || states.length > 1 || slots.length > 1 || screens.length > 0) && (
        <PanelSection>
          <ControlRows item={item} controls={says} values={values} />
          {states.length > 1 && (
            <Property label="State">
              <Select label="State" value={item.state ?? LIVE} options={states} onChange={setState} />
            </Property>
          )}
          {isHeld(item) && slots.length > 1 && <SlotProperty item={item} slots={slots} />}
          {screens.length > 0 && <LinkProperty item={item} screens={screens} />}
        </PanelSection>
      )}
      {container && <ContainerLayout item={item} definition={definition} layout={container} />}
      {isHeld(item) ? (
        sized && (
          <PanelSection title="Size" fold={foldOf(folded, "size")}>
            <SizeRows item={item} />
          </PanelSection>
        )
      ) : (
        <LooseSize item={item} />
      )}
      {container && own.length > 0 && (
        <PanelSection title="Style" fold={foldOf(folded, "style")}>
          <ControlRows item={item} controls={own} values={values} />
        </PanelSection>
      )}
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

function NameProperty({ item }: { item: SectionItem | FrameItem }) {
  return (
    <Property label="Name">
      <TextField label="Name" value={item.title} onChange={(title) => title.trim() && patch<typeof item>([item.id], (other) => ({ ...other, title: title.trim() }))} />
    </Property>
  );
}

/**
 * A screen. Its layout is that of the one row or column that fills it, which is never a thing of its own to pick.
 * A screen from before that, with no such row or column, has one way to get it.
 */
function ScreenProperties({ item }: { item: FrameItem }) {
  const layout = useStore(layoutFor);
  const folded = useStore((state) => state.folded);
  const body = useStore((state) => {
    const id = bodyOf(state.items, item.id, takesComponents);
    const found = id === undefined ? undefined : state.items.find((other) => other.id === id);
    return found?.type === "component" ? found : undefined;
  });
  const definition = useStore((state) => (body ? state.runtime.definitions.find((candidate) => candidate.id === body.component) : undefined));
  const laidOut = body !== undefined && definition !== undefined && isContainer(body, layout) && layout !== undefined;
  const preset = matchPreset(item);
  const options = [...DEVICE_PRESETS.map((device) => ({ value: device.id, label: device.name })), ...(preset ? [] : [{ value: "custom", label: "Custom" }])];
  // What the screen's row or column has besides its layout and its size, such as the color behind everything.
  const set = laidOut ? new Set([...layoutControls(layout, definition.controls), ...(sizingOf(body, layout)?.controls ?? [])]) : undefined;
  const style = laidOut && set ? Object.entries(definition.controls).filter(([name]) => !set.has(name)) : [];
  return (
    <>
      <PanelSection>
        <NameProperty item={item} />
        <ThemeProperty item={item} />
        {layout && !laidOut && (
          <Property label="Layout">
            <Button onClick={() => addLayout(item.id)}>Add</Button>
          </Property>
        )}
      </PanelSection>
      {laidOut && <ContainerLayout item={body} definition={definition} layout={layout} screen />}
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
      {laidOut && style.length > 0 && (
        <PanelSection title="Style" fold={foldOf(folded, "style")}>
          <ControlRows item={body} controls={style} values={controlValues(definition.controls, body.values)} />
        </PanelSection>
      )}
      {item.page === true && (
        <PanelSection>
          <Property label="Code">
            <Button shortcut="alt+x" onClick={() => void copyPage(item.id)}>
              Copy
            </Button>
            <Button shortcut="alt+shift+x" onClick={() => void downloadPage(item.id)}>
              Download
            </Button>
          </Property>
        </PanelSection>
      )}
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
        <>
          <LooseSize item={item} />
          <Position item={item} />
        </>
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
        <>
          {/* An empty one waits for its picture. */}
          {item.src === undefined && (
            <PanelSection>
              <Property label="Image">
                <Button onClick={() => chooseImage(item.id)}>Choose image</Button>
              </Property>
            </PanelSection>
          )}
          <LooseSize item={item} />
          <Position item={item} />
        </>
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

/** Lining several items up with each other, and spacing three or more evenly. */
function Arrange({ count }: { count: number }) {
  const folded = useStore((state) => state.folded);
  // Things that can be kept together have the way to do it here, where they are lined up.
  const groups = useStore((state) => canGroup(state));
  // With the row that spaces things right under this one, the keys of these are shown over them, clear of it.
  const at = count > 2 ? ({ keysAt: "over" } as const) : {};
  return (
    <PanelSection title="Arrange" fold={foldOf(folded, "arrange")} actions={groups ? <IconButton icon={GroupGlyph} label="Group" shortcut="mod+g" keysAt="before" onClick={groupSelection} /> : undefined}>
      <Property label="Align">
        <IconButton icon={AlignStartVertical} label="Align left" shortcut="alt+a" {...at} onClick={() => align("left")} />
        <IconButton icon={AlignCenterVertical} label="Align centers" shortcut="alt+h" {...at} onClick={() => align("center")} />
        <IconButton icon={AlignEndVertical} label="Align right" shortcut="alt+d" {...at} onClick={() => align("right")} />
        <IconButton icon={AlignStartHorizontal} label="Align top" shortcut="alt+w" {...at} onClick={() => align("top")} />
        <IconButton icon={AlignCenterHorizontal} label="Align middles" shortcut="alt+v" {...at} onClick={() => align("middle")} />
        <IconButton icon={AlignEndHorizontal} label="Align bottom" shortcut="alt+s" {...at} onClick={() => align("bottom")} />
      </Property>
      {count > 2 && (
        <Property label="Space">
          <IconButton icon={AlignHorizontalSpaceAround} label="Space evenly across" shortcut="alt+shift+h" onClick={() => distribute("x")} />
          <IconButton icon={AlignVerticalSpaceAround} label="Space evenly down" shortcut="alt+shift+v" onClick={() => distribute("y")} />
        </Property>
      )}
    </PanelSection>
  );
}

/** What can be changed about the selection, down the right side. It shows only while something is selected. Rolled up, it still says what that is. */
export function RightPanel() {
  const open = useStore((state) => state.panels.right);
  const width = useStore((state) => shownWidth(state, "right"));
  const items = useStore((state) => state.items);
  const selection = useStore((state) => state.selection);
  const definitions = useStore((state) => state.runtime.definitions);
  const part = useStore((state) => state.part);
  // A part is read from what the project drew, so it is read again when that changes.
  useStore((state) => state.drawn);
  const picked = useMemo(() => items.filter((item): item is BoxItem | GroupItem => (isBox(item) || item.type === "group") && selection.includes(item.id)), [items, selection]);
  // What was last selected is kept for a moment after it is let go, so the panel is seen going.
  const shown = usePresence(picked.length > 0 ? picked : null);

  const chosen = shown.value;
  if (!chosen) return null;

  const only = chosen.length === 1 ? chosen[0] : undefined;
  // What something else holds is laid out by that: it has no place or size of its own to set, and nothing to line up.
  const free = chosen.filter(isUnit);
  const definition = only?.type === "component" ? definitions.find((candidate) => candidate.id === only.component) : undefined;
  // With a part of the component selected, the panel is the part's: its name, and what there is to read about it.
  const looking = only ? selectedPart({ selection, part }) : undefined;
  const looked = looking && looking.item === only?.id ? partAt(shapeOf(looking.item), looking.path) : undefined;
  // A row or a column goes by that word, and not by the name of the project's layout component.
  const title = looked ? partName(looked) : only ? (only.type === "component" ? (layerTitle(only) ?? definition?.name ?? "Component") : TYPE_NAMES[only.type]) : `${chosen.length} items`;

  return (
    <Panel
      side="right"
      title={title}
      open={open}
      leaving={shown.leaving}
      width={width}
      edge={{ min: PANEL_WIDTHS.right.min, max: PANEL_WIDTHS.right.max, onResize: (next) => setPanelWidth("right", next) }}
      actions={
        <>
          {/* What a component is for, its states and its props are in its details, one press away. */}
          {definition && !looked && <IconButton icon={Info} label="Details" shortcut="alt+o" tooltipSide="bottom" onClick={() => openDetails(definition.id)} />}
          {only?.type === "group" && <IconButton icon={Ungroup} label="Ungroup" shortcut="mod+shift+g" tooltipSide="bottom" onClick={ungroupSelection} />}
          <IconButton icon={PanelRight} label={open ? "Hide properties" : "Show properties"} shortcut={"alt+\\"} tooltipSide="bottom" onClick={() => togglePanel("right")} />
        </>
      }
    >
      <Scroll>
        {only && looking && looked ? (
          <PartProperties item={only.id} path={looking.path} part={looked} />
        ) : only ? (
          only.type === "group" ? (
            <GroupProperties item={only} />
          ) : (
            <ItemProperties item={only} />
          )
        ) : (
          free.length > 1 && <Arrange count={free.length} />
        )}
      </Scroll>
    </Panel>
  );
}
