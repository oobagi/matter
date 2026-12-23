import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceAround, AlignStartHorizontal, AlignStartVertical, AlignVerticalSpaceAround, Columns2, Info, PanelRight, Rows2, Ungroup } from "lucide-react";
import { isBox, linkedFrame, type BoxItem, type ComponentItem, type FrameItem, type Item, type SectionItem } from "../../shared/board.ts";
import type { Part } from "../../shared/bridge.ts";
import type { Theme } from "../../shared/config.ts";
import { controlValues, startSize, type Control, type DefinitionInfo } from "../../shared/definitions.ts";
import { DEVICE_PRESETS, matchPreset, presetSize } from "../../shared/devices.ts";
import { ACROSS, ALONG, layoutControls, type Layout as LayoutComponent } from "../../shared/layout.ts";
import { partAt, valueName, valueWords } from "../../shared/parts.ts";
import { bodyOf } from "../../shared/pick.ts";
import { childrenOf, isHeld, rootOf, slotOf } from "../../shared/tree.ts";
import { useMemo } from "react";
import { align, chooseImage, distribute, patchItems, setPage, togglePanel } from "../app/actions.ts";
import { openDetails } from "../app/details.ts";
import { copyPage, downloadPage } from "../app/export.ts";
import { containerValues, isContainer, layoutFor, setControl, setLayout, sizingOf, unwrapSelection } from "../app/layout.ts";
import { slotsFor, takesComponents } from "../app/nesting.ts";
import { openPartDetails, partName, partWhere, selectedPart, shapeOf } from "../app/parts.ts";
import { foldOf, PANEL_WIDTHS, setPanelWidth, shownWidth } from "../app/sidebar.ts";
import { boardSize } from "../app/sizing.ts";
import { boundsOf } from "../app/items.ts";
import { measure, useStore } from "../app/store.ts";
import { SizeRows } from "./SizeRows.tsx";
import { AlignmentGrid, Button, EmptyState, IconButton, NumberField, Panel, PanelSection, Property, Scroll, SegmentedControl, Select, Switch, TextField, usePresence } from "../ui/index.ts";

const TYPE_NAMES: Readonly<Record<Item["type"], string>> = { note: "Note", text: "Text", shape: "Shape", image: "Image", section: "Section", frame: "Frame", component: "Component", arrow: "Connector" };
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

/** Where something loose on the board is, and how large. */
function Place({ item }: { item: BoxItem }) {
  useStore((state) => state.measured);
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
    <>
      <Property label="Position">
        <NumberField label="X" lead="X" value={item.x} onChange={set("x")} />
        <NumberField label="Y" lead="Y" value={item.y} onChange={set("y")} />
      </Property>
      <Property label="Size">
        {/* A side the item works out itself shows what it came to. Typing over it sets it, and emptying the field hands it back. */}
        <NumberField label="Width" lead="W" value={autoW ? (ownW ?? Math.round(box.w)) : box.w} min={1} optional={autoW} onChange={set("w")} />
        {item.type !== "text" && <NumberField label="Height" lead="H" value={autoH ? (ownH ?? Math.round(box.h)) : box.h} min={1} optional={autoH} onChange={set("h")} />}
      </Property>
    </>
  );
}

function Layout({ item }: { item: BoxItem }) {
  const folded = useStore((state) => state.folded);
  return (
    <PanelSection title="Layout" fold={foldOf(folded, "layout")}>
      <Place item={item} />
    </PanelSection>
  );
}

const DIRECTIONS = [
  { value: "column", label: "Column", icon: Rows2 },
  { value: "row", label: "Row", icon: Columns2 },
] as const;

/**
 * How a container lays out what it holds, as the project's own layout
 * component can be told: every row sets one of its props, and offers what
 * that prop allows. Under those, how much room the thing takes where it
 * is: its place and size when it is loose on the board, or hug or fill when
 * something holds it. A component in a container has only that last row.
 */
function ComponentLayout({ item, definition, layout, sizing, screen = false }: { item: ComponentItem; definition: DefinitionInfo; layout: LayoutComponent | undefined; sizing: ReturnType<typeof sizingOf>; screen?: boolean }) {
  const folded = useStore((state) => state.folded);
  const holds = useStore((state) => childrenOf(state.items, item.id).length > 0);
  const container = isContainer(item, layout) ? layout : undefined;
  const now = container ? containerValues(item, container) : {};
  const values = controlValues(definition.controls, item.values);
  const direction = now.direction ?? "column";
  const own = (name: string | undefined) => {
    const control = name === undefined ? undefined : definition.controls[name];
    return name !== undefined && control ? <ControlField name={name} control={control} value={values[name]} onChange={(value) => setControl(item.id, name, value)} /> : null;
  };
  const along = ALONG.filter((place) => container?.justify?.values[place] !== undefined);
  const across = ACROSS.filter((place) => container?.align?.values[place] !== undefined);
  return (
    <PanelSection title="Layout" fold={foldOf(folded, "layout")} actions={container && holds && !screen ? <IconButton icon={Ungroup} label="Unwrap" shortcut="alt+shift+a" onClick={unwrapSelection} /> : undefined}>
      {container?.direction && (
        <Property label="Direction">
          <SegmentedControl label="Direction" value={now.direction} options={DIRECTIONS} onChange={(next) => setLayout([item.id], { direction: next })} />
        </Property>
      )}
      {container && along.length + across.length > 0 && (
        <Property label="Align">
          <AlignmentGrid label="Align" direction={direction} justify={along} align={across} value={{ ...(now.justify ? { justify: now.justify } : {}), ...(now.align ? { align: now.align } : {}) }} onChange={(next) => setLayout([item.id], next)} />
        </Property>
      )}
      {container?.gap !== undefined && <Property label="Gap">{own(container.gap)}</Property>}
      {container?.padding !== undefined && <Property label="Padding">{own(container.padding)}</Property>}
      {!isHeld(item) && <Place item={item} />}
      {sizing && !screen && <SizeRows item={item} />}
    </PanelSection>
  );
}

/**
 * A screen's own layout. The one container that fills a screen is the screen's body: a click on it picks
 * the screen, so how it lays out what it holds is set here, as the screen's.
 */
function ScreenLayout({ page }: { page: FrameItem }) {
  const layout = useStore(layoutFor);
  const body = useStore((state) => {
    const id = bodyOf(state.items, page.id, takesComponents);
    const found = id === undefined ? undefined : state.items.find((item) => item.id === id);
    return found?.type === "component" ? found : undefined;
  });
  const definition = useStore((state) => (body ? state.runtime.definitions.find((candidate) => candidate.id === body.component) : undefined));
  if (!body || !definition || !isContainer(body, layout)) return null;
  return <ComponentLayout item={body} definition={definition} layout={layout} sizing={undefined} screen />;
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
  const layout = useStore(layoutFor);
  if (!definition) return <EmptyState>No component has the id "{item.component}".</EmptyState>;
  const values = controlValues(definition.controls, item.values);
  // A container, and anything that says how much room it takes in one, has its layout first. What that sets is not listed again under Controls.
  const container = isContainer(item, layout) ? layout : undefined;
  const sizing = sizingOf(item, layout);
  const laidOut = container !== undefined || sizing !== undefined;
  const shown = new Set([...(container ? layoutControls(container, definition.controls) : []), ...(sizing?.controls ?? [])]);
  const controls = Object.entries(definition.controls).filter(([name]) => !shown.has(name));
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
      {laidOut && <ComponentLayout item={item} definition={definition} layout={layout} sizing={sizing} />}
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
      {!laidOut && !isHeld(item) && <Layout item={item} />}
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
    // How a note, a text and a shape look is set on the bar over them.
    case "note":
    case "text":
    case "shape":
      return null;
    case "section":
      return (
        <PanelSection>
          <Property label="Name">
            <TextField label="Name" value={item.title} onChange={(title) => title.trim() && patch<typeof item>([item.id], (other) => ({ ...other, title: title.trim() }))} />
          </Property>
          <ThemeProperty item={item} />
        </PanelSection>
      );
    case "frame": {
      const preset = matchPreset(item);
      const options = [...DEVICE_PRESETS.map((device) => ({ value: device.id, label: device.name })), ...(preset ? [] : [{ value: "custom", label: "Custom" }])];
      return (
        <>
          <PanelSection>
            <Property label="Name">
              <TextField label="Name" value={item.title} onChange={(title) => title.trim() && patch<typeof item>([item.id], (other) => ({ ...other, title: title.trim() }))} />
            </Property>
            <Property label="Device">
              <Select
                label="Device"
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
            {/* A page stays a page: turned back into a plain frame it would drop everything it holds onto the board, out of its layout. */}
            {item.page !== true && (
              <Property label="Page">
                <Switch label="Page" checked={false} onChange={() => setPage(item.id, true)} />
              </Property>
            )}
            {item.page === true && (
              <Property label="Export">
                <Button onClick={() => void copyPage(item.id)}>Copy</Button>
                <Button onClick={() => void downloadPage(item.id)}>Download</Button>
              </Property>
            )}
          </PanelSection>
          {item.page === true && <ScreenLayout page={item} />}
        </>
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
  const picked = useMemo(() => items.filter((item): item is BoxItem => isBox(item) && selection.includes(item.id)), [items, selection]);
  // What was last selected is kept for a moment after it is let go, so the panel is seen going.
  const shown = usePresence(picked.length > 0 ? picked : null);

  const chosen = shown.value;
  if (!chosen) return null;

  const only = chosen.length === 1 ? chosen[0] : undefined;
  // What something else holds is laid out by that: it has no place or size of its own to set, and nothing to line up.
  const free = chosen.filter((item) => !isHeld(item));
  const definition = only?.type === "component" ? definitions.find((candidate) => candidate.id === only.component) : undefined;
  // With a part of the component selected, the panel is the part's: its name, and what there is to read about it.
  const looking = only ? selectedPart({ selection, part }) : undefined;
  const looked = looking && looking.item === only?.id ? partAt(shapeOf(looking.item), looking.path) : undefined;
  const title = looked ? partName(looked) : only ? (only.type === "component" ? (definition?.name ?? "Component") : TYPE_NAMES[only.type]) : `${chosen.length} items`;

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
          {definition && !looked && <IconButton icon={Info} label="Details" tooltipSide="bottom" onClick={() => openDetails(definition.id)} />}
          <IconButton icon={PanelRight} label={open ? "Hide properties" : "Show properties"} tooltipSide="bottom" onClick={() => togglePanel("right")} />
        </>
      }
    >
      <Scroll>
        {only && looking && looked ? (
          <PartProperties item={only.id} path={looking.path} part={looked} />
        ) : only ? (
          <>
            <ItemProperties item={only} />
            {/* A component says where its own layout goes: first, for a container. */}
            {only.type !== "component" && !isHeld(only) && <Layout item={only} />}
          </>
        ) : (
          free.length > 1 && <Arrange count={free.length} />
        )}
      </Scroll>
    </Panel>
  );
}
