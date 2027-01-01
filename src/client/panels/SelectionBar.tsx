import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, Code, Info, SlidersHorizontal, Ungroup } from "lucide-react";
import type { ArrowItem, Item } from "../../shared/board.ts";
import { rectToScreen, type Rect, type Size } from "../../shared/geometry.ts";
import { withMembers } from "../../shared/groups.ts";
import { align, toggleProperties } from "../app/actions.ts";
import { freeArea, rememberCamera } from "../app/board.ts";
import { openDetails } from "../app/details.ts";
import { copyPage, downloadPage } from "../app/export.ts";
import { canGroup, groupSelection, ungroupSelection } from "../app/groups.ts";
import { boundsOf, boundsOfAll, houseOf, isUnit, type AlignTo } from "../app/items.ts";
import { selectedPart } from "../app/parts.ts";
import { gapFor, panToShow, placeBar, placePanel, placePanelNarrow } from "../app/selection-place.ts";
import { isNarrow, propertiesShown } from "../app/sidebar.ts";
import { get, measure, set, useStore } from "../app/store.ts";
import { GroupGlyph } from "../ui/glyphs.tsx";
import { IconButton, Menu, MenuItem, PlainPanel, Scroll, Separator, type IconType } from "../ui/index.ts";
import { Properties } from "./Properties.tsx";
import { Choice, kindOf, StyleControls, type Row } from "./StyleBar.tsx";

/** How far the panel is from the thing it is beside: clear of the dot a connector is drawn from, or close to it. */
const CLEAR_OF_DOTS = 36;
const CLEAR = 12;

const ALIGNS: readonly { to: AlignTo; label: string; icon: IconType; shortcut: string }[] = [
  { to: "left", label: "Align left", icon: AlignStartVertical, shortcut: "alt+a" },
  { to: "center", label: "Align centers", icon: AlignCenterVertical, shortcut: "alt+h" },
  { to: "right", label: "Align right", icon: AlignEndVertical, shortcut: "alt+d" },
  { to: "top", label: "Align top", icon: AlignStartHorizontal, shortcut: "alt+w" },
  { to: "middle", label: "Align middles", icon: AlignCenterHorizontal, shortcut: "alt+v" },
  { to: "bottom", label: "Align bottom", icon: AlignEndHorizontal, shortcut: "alt+s" },
];

/** The screen a thing is in, however far up, or the thing itself when it is one. */
function screenOf(items: readonly Item[], id: string): string | undefined {
  let at = items.find((item) => item.id === id);
  for (let steps = 0; at && at.type !== "frame" && steps < items.length; steps += 1) at = houseOf(items, at.id, measure);
  return at?.type === "frame" ? at.id : undefined;
}

/** The one screen that all of these are in. Nothing when they are not all in one. */
function sharedScreen(items: readonly Item[], picked: readonly Item[]): Item | undefined {
  const first = picked[0] && screenOf(items, picked[0].id);
  if (first === undefined || !picked.every((item) => screenOf(items, item.id) === first)) return undefined;
  return items.find((item) => item.id === first);
}

/** How tall a panel is with nothing in it cut off. */
const wholeHeight = (panel: Element | null): number => panel?.querySelector<HTMLElement>(".m-scroll-content")?.offsetHeight ?? 0;

/**
 * The bar and the panel, for what is selected. Both are read once they are drawn and before they are seen: the bar
 * for how wide it is, and the panel for how tall.
 */
function Selected({ picked }: { picked: readonly Item[] }) {
  const items = useStore((state) => state.items);
  const camera = useStore((state) => state.camera);
  const definitions = useStore((state) => state.runtime.definitions);
  const narrow = useStore(isNarrow);
  const open = useStore(propertiesShown);
  const part = useStore((state) => state.part !== null && selectedPart(state) !== undefined);
  // Read so all of it is placed again when the window, the left panel or the size of what is selected changes.
  useStore((state) => state.viewport);
  useStore((state) => state.panelOpen);
  useStore((state) => state.panelWidth);
  useStore((state) => state.measured);

  const bar = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const [size, setSize] = useState<Size>({ w: 0, h: 0 });
  const [height, setHeight] = useState(0);
  // The row that is open is for this selection. On the next one it is gone.
  const key = picked.map((item) => item.id).join();
  const [row, setRow] = useState<{ key: string; name: string | null }>({ key, name: null });

  // What is on the bar goes by what is selected, so it is read each time that is drawn.
  // oxlint-disable-next-line react/exhaustive-deps -- it is set only when it has changed, so this ends.
  useLayoutEffect(() => {
    const element = bar.current;
    if (element && (element.offsetWidth !== size.w || element.offsetHeight !== size.h)) setSize({ w: element.offsetWidth, h: element.offsetHeight });
  });
  useLayoutEffect(() => {
    const content = panel.current?.querySelector(".m-scroll-content");
    if (!open || !content) return;
    const read = () => setHeight(wholeHeight(panel.current));
    read();
    const observer = new ResizeObserver(read);
    observer.observe(content);
    return () => observer.disconnect();
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- something else selected starts at the top of a panel of its own.
  }, [open, key]);

  const only = picked.length === 1 ? picked[0] : undefined;
  const bounds = boundsOfAll(picked, measure, items);
  const gap = gapFor(only, part);

  // On a phone the view moves, once, so that the thing and the panel that was just opened for it are both in sight.
  const shownFor = useRef<string>(undefined);
  const placed = bounds !== undefined;
  useLayoutEffect(() => {
    if (!open || !narrow) return void (shownFor.current = undefined);
    const element = bar.current;
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- the reason is with the list below.
    if (!element || !bounds || shownFor.current === key) return;
    shownFor.current = key;
    const { camera: now } = get();
    const by = panToShow({ thing: rectToScreen(now, bounds), bar: { w: element.offsetWidth, h: element.offsetHeight }, gap, area: freeArea(), height: wholeHeight(panel.current) });
    if (by.x === 0 && by.y === 0) return;
    set({ camera: { ...now, x: now.x + by.x, y: now.y + by.y } });
    rememberCamera();
    // oxlint-disable-next-line react/exhaustive-deps -- only as it opens, or as something else is selected: after that the view is the person's to move.
  }, [open, narrow, key, placed]);

  if (!bounds) return null;

  // A group has no look of its own: the controls are for what is in it, when that is all one kind.
  const members = withMembers(items, picked.map((item) => item.id));
  const looks = items.filter((item) => item.type !== "group" && members.has(item.id));
  const kind = kindOf(looks);
  const lines = !only && picked.filter(isUnit).length > 1;
  const groups = !only && canGroup({ items, selection: picked.map((item) => item.id) });
  const properties = only !== undefined && only.type !== "arrow";
  if (!kind && !lines && !groups && !properties) return null;

  const definition = only?.type === "component" && !part ? definitions.find((candidate) => candidate.id === only.component) : undefined;
  const area = freeArea();
  const thing = rectToScreen(camera, bounds);
  const around = narrow ? undefined : sharedScreen(items, picked);
  const screen: Rect | undefined = around && around.type === "frame" ? rectToScreen(camera, boundsOf(around, measure)) : undefined;
  const at = placeBar({ thing, screen, bar: size, gap, area });
  const below = at.at === "under";
  const side = below ? "bottom" : "top";
  const choices: Row = { open: row.key === key ? row.name : null, setOpen: (name) => setRow({ key, name }), below, at: `${Math.round(at.x)} ${Math.round(at.y)}` };
  // The dots are clear of the thing by more than the panel would be.
  const dotted = gap.over >= 40;
  const where = narrow ? placePanelNarrow({ at, bar: size, area, height }) : placePanel({ thing, at, bar: size, clear: dotted ? CLEAR_OF_DOTS : CLEAR, area, height });

  return (
    <>
      <div ref={bar} role="toolbar" aria-label="Selection" className="m-ui m-surface m-stylebar" style={{ left: Math.round(at.x), top: Math.round(at.y), visibility: size.w === 0 ? "hidden" : undefined }}>
        {kind && <StyleControls kind={kind} items={looks} row={choices} />}
        {kind && (lines || groups || properties) && <Separator direction="vertical" />}
        {lines && (
          <Choice row={choices} name="Align" icon={AlignStartVertical}>
            {ALIGNS.map((entry) => (
              <IconButton key={entry.to} icon={entry.icon} label={entry.label} shortcut={entry.shortcut} tooltipSide={side} onClick={() => align(entry.to)} />
            ))}
          </Choice>
        )}
        {groups && <IconButton icon={GroupGlyph} label="Group" shortcut="mod+g" tooltipSide={side} onClick={groupSelection} />}
        {/* What a component is for, its states and its props are in its details, one press away. */}
        {definition && <IconButton icon={Info} label="Details" shortcut="alt+o" tooltipSide={side} onClick={() => openDetails(definition.id)} />}
        {only?.type === "group" && <IconButton icon={Ungroup} label="Ungroup" shortcut="mod+shift+g" tooltipSide={side} onClick={ungroupSelection} />}
        {only?.type === "frame" && only.page === true && (
          <Menu trigger={(props) => <IconButton icon={Code} label="Code" tooltipSide={side} {...props} />}>
            <MenuItem shortcut="alt+x" onSelect={() => void copyPage(only.id)}>
              Copy code
            </MenuItem>
            <MenuItem shortcut="alt+shift+x" onSelect={() => void downloadPage(only.id)}>
              Download code
            </MenuItem>
          </Menu>
        )}
        {properties && <IconButton icon={SlidersHorizontal} label="Properties" shortcut={"alt+\\"} tooltipSide={side} aria-expanded={open} onClick={toggleProperties} />}
      </div>
      {open && only && only.type !== "arrow" && (
        <PlainPanel ref={panel} side="selection" label="Properties" style={{ left: Math.round(where.x), top: Math.round(where.y), height: Math.min(height, Math.round(where.height)), visibility: size.w === 0 || height === 0 ? "hidden" : undefined }}>
          <Scroll key={key}>
            <Properties item={only as Exclude<Item, ArrowItem>} />
          </Scroll>
        </PlainPanel>
      )}
    </>
  );
}

/**
 * What can be done with the selection, in a small bar over it: how it looks, and the few things that are quick. Its
 * last button opens the panel with the rest of it, beside the thing. For what is in a screen, and for a screen, both
 * are outside the screen, so nothing of it is covered. `app/selection-place.ts` says where they go.
 *
 * The bar gives way while the selection is dragged or sized, and while the board is moved, unless the panel is open:
 * then both go along with the thing. It stays while words are typed.
 */
export function SelectionBar() {
  const items = useStore((state) => state.items);
  const selection = useStore((state) => state.selection);
  const hidden = useStore(
    (state) =>
      state.tool !== "select" || state.dragging || (state.overlay.panning && !propertiesShown(state)) || state.overlay.marquee !== null || state.placing !== null || state.offer !== null || state.wording !== null,
  );
  const picked = useMemo(() => {
    const chosen = new Set(selection);
    return items.filter((item) => chosen.has(item.id));
  }, [items, selection]);
  return hidden || picked.length === 0 ? null : <Selected picked={picked} />;
}
