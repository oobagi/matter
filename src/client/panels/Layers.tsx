import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, type RefObject } from "react";
import { Columns2, Component, Diamond, Eye, EyeOff, Image, Lock, LockOpen, Monitor, Rows2, SquareDashed, StickyNote, Type } from "lucide-react";
import { itemsById, type Item } from "../../shared/board.ts";
import type { Part } from "../../shared/bridge.ts";
import type { DefinitionInfo } from "../../shared/definitions.ts";
import type { Layout } from "../../shared/layout.ts";
import { partRows, RUN_MORE } from "../../shared/parts.ts";
import { isMenuPress } from "../../shared/platform.ts";
import { isHeld } from "../../shared/tree.ts";
import { dropLayersAt, renameItem, selectLayer, selectLayers, toggleHidden, toggleLocked, zoomToItems } from "../app/actions.ts";
import { unseenIn } from "../app/items.ts";
import { containerValues, isContainer, layoutFor, screenBody } from "../app/layout.ts";
import { canDropLayers, dropTargetAt, holdersAbove, looseTargetAt, layerName, layerRows, layerTree, layerWords, rangeOf, shownTree, stillView, type DropTarget, type Layer, type LayerDrop } from "../app/layers.ts";
import { openMenu } from "../app/menu.ts";
import { takesComponents } from "../app/nesting.ts";
import { partDirection, partName, partsKey, pointAtPart, runKey, selectedPart, selectPart, shapeOf, showMoreParts, showPart, toggleParts } from "../app/parts.ts";
import { layerFoldKey, toggleFold } from "../app/sidebar.ts";
import { get, measure, set, useStore } from "../app/store.ts";
import { IconButton, ListRow, TextField, type IconType } from "../ui/index.ts";
import { GroupGlyph } from "../ui/glyphs.tsx";
import { LINE_ICONS, SHAPE_ICONS } from "./kinds.ts";

const ICONS: Readonly<Record<Exclude<Item["type"], "shape" | "arrow">, IconType>> = { note: StickyNote, text: Type, image: Image, section: SquareDashed, frame: Monitor, component: Component, group: GroupGlyph };

/** A shape and a connector show which kind they are, and a container which way it lays out: two things one under the other, or side by side. */
function iconOf(item: Item, layout: Layout | undefined): IconType {
  if (isContainer(item, layout)) return containerValues(item, layout as Layout).direction === "row" ? Columns2 : Rows2;
  if (item.type === "shape") return SHAPE_ICONS[item.shape];
  if (item.type === "arrow") return LINE_ICONS[item.line ?? "straight"];
  return ICONS[item.type];
}
/** What a part's row says after its name: its first words, and for a Row or a Column, the names of what is in it. */
function partWords(part: Part): string | undefined {
  if (partDirection(part) === undefined) return part.says || undefined;
  return [...new Set(part.parts.map(partName))].join(", ") || undefined;
}

/** How far the pointer travels before a press on a row counts as a drag. */
const DRAG_THRESHOLD = 3;
/** How far in each level of the list starts, and where the first one does. The stylesheet uses the same two. */
const INDENT = 18;
const LEAD = 18;
/** How near the top or the bottom of what scrolls the list a dragged row starts it scrolling, and how far it goes each frame at most. */
const SCROLL_EDGE = 32;
const SCROLL_STEP = 14;
/** How far inside a field its icon starts. The field a row is renamed in starts this much before the row's icon, so nothing in the row moves. */
const FIELD_INSET = 8;

interface Drag {
  ids: string[];
  target: DropTarget | undefined;
}

/** True when two moments of a drag look the same in the list. */
function sameDrag(a: Drag | null, b: Drag): boolean {
  const [was, now] = [a?.target, b.target];
  return a?.ids === b.ids && (was === now || (was !== undefined && now !== undefined && was.row === now.row && was.edge === now.edge && was.depth === now.depth));
}

/** What a row does. The list hands every row the same one, so a row is drawn again only for what it shows. */
interface Acts {
  onPointerDown: (id: string, event: PointerEvent<HTMLButtonElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerCancel: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  onContextMenu: (id: string, event: MouseEvent) => void;
  onClick: (id: string, event: MouseEvent<HTMLButtonElement>) => void;
}

/** What a layer's row says: worked out from the board once, and not each time something else about the list changes. */
interface Said {
  name: string;
  note: string | undefined;
  icon: IconType;
}

/** Says what each layer's row says, for the board as it stands, and works each out the first time it is asked. */
function sayer(items: readonly Item[], definitions: readonly DefinitionInfo[], layout: Layout | undefined): (layer: Layer) => Said {
  const said = new Map<string, Said>();
  return (layer) => {
    const { item, children } = layer;
    const before = said.get(item.id);
    if (before) return before;
    // A row or a column says what is in it, each kind once, and so does a group, which leaves out its connectors. One that was given a name goes by that alone.
    const lists = isContainer(item, layout) || item.type === "group";
    const inside = () => children.filter((child) => (item.type === "group" ? child.item.type !== "arrow" : isHeld(child.item))).map((child) => layerName(child.item, definitions, items, layout));
    const says = { name: layerName(item, definitions, items, layout), icon: iconOf(item, layout), note: lists ? (item.name ? undefined : [...new Set(inside())].join(", ") || undefined) : layerWords(item, definitions) };
    said.set(item.id, says);
    return says;
  };
}

interface LayerRowProps extends Said {
  id: string;
  depth: number;
  locked: boolean;
  hidden: boolean;
  selected: boolean;
  /** It is the one thing selected: its keys are drawn on its row. */
  own: boolean;
  within: boolean;
  unseen: boolean;
  moving: boolean;
  /** Where on the row the mark of a drop is, and how far in it starts. */
  drop: DropTarget["edge"] | undefined;
  dropDepth: number | undefined;
  /** What its mark folds: the layers under it, or the parts it draws. */
  folds: "layers" | "parts" | undefined;
  open: boolean;
  acts: RefObject<Acts>;
}

/** One layer's row. Everything it is given is a plain value or never changes, so of a thousand rows only the ones that look different are drawn again. */
const LayerRow = memo(function LayerRow({ id, name, note, icon, depth, locked, hidden, selected, own, within, unseen, moving, drop, dropDepth, folds, open, acts }: LayerRowProps) {
  // The padlock and the eye are out of sight until the pointer has been over the row, so until then they are not made.
  const [met, setMet] = useState(false);
  const withEnd = met || selected || locked || hidden;
  return (
    <div
      className="m-list-row"
      data-layer={id}
      data-drop={drop}
      data-moving={moving}
      data-within={within || undefined}
      data-unseen={unseen || undefined}
      style={dropDepth === undefined ? undefined : ({ "--m-drop-at": `${LEAD + dropDepth * INDENT}px` } as never)}
      onPointerOver={() => setMet(true)}
      onContextMenu={(event) => acts.current.onContextMenu(id, event)}
    >
      <ListRow
        grab
        depth={depth}
        icon={icon}
        note={note}
        selected={selected}
        // The one thing selected is renamed here, by its key.
        shortcut={own ? "alt+enter" : undefined}
        {...(folds ? { fold: { open, onToggle: () => (folds === "layers" ? toggleFold(layerFoldKey(id)) : toggleParts(partsKey(id))) } } : {})}
        onPointerDown={(event) => acts.current.onPointerDown(id, event)}
        onPointerMove={(event) => acts.current.onPointerMove(event)}
        onPointerUp={(event) => acts.current.onPointerUp(event)}
        onPointerCancel={() => acts.current.onPointerCancel()}
        onKeyDown={(event) => acts.current.onKeyDown(event)}
        onPointerEnter={() => set({ hovered: id })}
        onPointerLeave={() => get().hovered === id && set({ hovered: null })}
        onClick={(event) => acts.current.onClick(id, event)}
        onDoubleClick={(event) => {
          // On the icon, and before it, the board zooms to the thing. On the name, the name is typed over.
          const mark = event.currentTarget.querySelector(".m-row-icon");
          if (mark && event.clientX <= mark.getBoundingClientRect().right + 3) zoomToItems([id]);
          else set({ naming: id });
        }}
        // The padlock and the eye stay in sight on a row that is locked or hidden.
        endKept={locked || hidden}
        end={
          withEnd && (
            <>
              <IconButton icon={locked ? Lock : LockOpen} label={locked ? "Unlock" : "Lock"} data-on={locked} shortcut={own ? "mod+shift+l" : undefined} keysAt="over" tabIndex={-1} onClick={() => toggleLocked(actOn(id))} />
              <IconButton icon={hidden ? EyeOff : Eye} label={hidden ? "Show" : "Hide"} data-on={hidden} shortcut={own ? "mod+shift+h" : undefined} keysAt="over" tabIndex={-1} onClick={() => toggleHidden(actOn(id))} />
            </>
          )
        }
      >
        {name}
      </ListRow>
    </div>
  );
});

/** What a row's padlock and eye act on: everything selected when the row is, and otherwise the row alone. */
function actOn(id: string): readonly string[] {
  const { selection } = get();
  return selection.includes(id) ? selection : [id];
}

interface PartRowProps extends Said {
  item: string;
  /** Its place among the parts of the component, one step for each level, with dots between. */
  at: string;
  depth: number;
  selected: boolean;
  within: boolean;
  folds: boolean;
  open: boolean;
}

const pathAt = (at: string): number[] => at.split(".").map(Number);

/** The row of one part of a component. A press picks the part, and a right-click opens the menu that is the part's. */
const PartRow = memo(function PartRow({ item, at, name, note, icon, depth, selected, within, folds, open }: PartRowProps) {
  const key = partsKey(item, pathAt(at));
  const onContextMenu = (event: MouseEvent) => {
    if (event.shiftKey) return;
    event.preventDefault();
    const path = pathAt(at);
    if (!selectPart(item, path)) return;
    showPart(item, path);
    openMenu({ x: event.clientX, y: event.clientY }, { kind: "part" });
  };
  return (
    <div className="m-list-row" data-part-row={key} data-within={within || undefined} onContextMenu={onContextMenu}>
      <ListRow
        locked
        depth={depth}
        icon={icon}
        note={note}
        selected={selected}
        {...(folds ? { fold: { open, onToggle: () => toggleParts(key) } } : {})}
        onPointerEnter={() => pointAtPart(item, pathAt(at))}
        onPointerLeave={() => pointAtPart(null)}
        onClick={() => {
          const path = pathAt(at);
          if (selectPart(item, path)) showPart(item, path);
        }}
      >
        {name}
      </ListRow>
    </div>
  );
});

/**
 * What is on the board, as a list: the front-most thing first, and what a
 * section, a frame or a component holds under it. A press picks a thing and
 * changes nothing else: with Shift every row from the one picked last to this
 * one, and with Command or Control this one more, or one fewer. A double
 * press on a row's icon zooms to the thing, and one on its name renames it. A
 * drag moves a row in front of or behind its neighbors, or into or out of a
 * section or a frame, and moves nothing on the board. At the end of a row are
 * a padlock and an eye, which lock the thing and hide it. Under a component
 * are the parts it draws, shut to start with. Those are only looked at: a
 * press picks one, and nothing renames or moves it. An empty board has an
 * empty list.
 */
export function Layers() {
  const [viewOf] = useState(stillView);
  // The parts of a component are read from what the project drew, and `drawn` in here goes up when that changes, so they are read again.
  const { boardId, items, selection, part: trail, measured } = useStore(viewOf);
  const definitions = useStore((state) => state.runtime.definitions);
  const folded = useStore((state) => state.folded);
  const layout = useStore(layoutFor);
  const partsOpen = useStore((state) => state.partsOpen);
  const looking = selectedPart({ selection, part: trail });
  const { tree, sayOf } = useMemo(
    () => ({ tree: shownTree(layerTree(items, measure, takesComponents), (screen) => screenBody(items, screen, layout)), sayOf: sayer(items, definitions, layout) }),
    // oxlint-disable-next-line react/memo-dependencies, react/exhaustive-deps -- what a section or a frame holds goes by sizes read from the screen, so the list is read again when one changes.
    [items, layout, measured, definitions],
  );
  // oxlint-disable-next-line react/memo-dependencies, react/exhaustive-deps -- how a layer is folded is kept by the board it is on.
  const rows = useMemo(() => layerRows(tree, (id) => folded[layerFoldKey(id)] === true), [tree, folded, boardId]);
  /** Where in the list each layer's row is. */
  const rowOf = useMemo(() => new Map(rows.map((row, index) => [row.item.id, index])), [rows]);
  const allComponents = (ids: readonly string[]) => {
    const now = itemsById(get().items);
    return ids.every((id) => now.get(id)?.type === "component");
  };
  /** A drop as the board has it: components let go on a screen, or among what its layout holds, go into the row or column that fills it. Let go among what floats over the screen, they float over it too. */
  const onBoard = (drop: LayerDrop, ids: readonly string[]): LayerDrop => {
    const now = get().items;
    const byId = itemsById(now);
    const holder = drop.parent === null ? undefined : byId.get(drop.parent);
    const body = holder ? screenBody(now, holder, layout) : undefined;
    const before = drop.before === null ? undefined : byId.get(drop.before);
    return body !== undefined && (before === undefined || isHeld(before)) && allComponents(ids) ? { ...drop, parent: body } : drop;
  };
  const renaming = useStore((state) => state.naming);
  const setRenaming = (naming: string | null) => set({ naming });
  const [drag, setDrag] = useState<Drag | null>(null);
  const list = useRef<HTMLDivElement>(null);
  /** The row a Shift click picks from: the one last picked without Shift. */
  const anchor = useRef<string | null>(null);
  /** A click on a row picks it. With Shift, the rows from the last one picked to it. With Command or Control, it joins what is picked or leaves it. */
  const pick = (id: string, event: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }) => {
    const one = event.metaKey || event.ctrlKey;
    if (event.shiftKey && !one) {
      const listed = (layer: string | null | undefined) => layer !== null && layer !== undefined && rowOf.has(layer);
      const from = listed(anchor.current) ? anchor.current : get().selection.findLast(listed);
      const run = from === null || from === undefined ? [] : rangeOf(rows, from, id);
      if (run.length > 0) return selectLayers(run);
    }
    anchor.current = id;
    selectLayer(id, one);
  };
  // A row under a selected one is marked as going with it. Rows are listed with what holds them first.
  const picked = new Set(looking ? selection.filter((id) => id !== looking.item) : selection);
  const within = new Set<string>();
  for (const layer of rows) if (layer.parent !== null && (picked.has(layer.parent) || within.has(layer.parent))) within.add(layer.item.id);
  const unseen = unseenIn(items, measure);
  /** The press on a row that is still down. `ids` are the layers it is dragging, once it has gone far enough to be a drag. */
  const press = useRef<{ id: string; x: number; y: number; ids: string[] | undefined; givenUp: boolean } | undefined>(undefined);
  /** The press that just ended was a drag, so the click that follows it picks nothing. */
  const dragged = useRef(false);

  // What is picked on the board is shown here: whatever holds it is opened, and its row is brought into sight.
  const last = selection.at(-1);
  useEffect(() => {
    if (last === undefined) return;
    for (const holder of holdersAbove(get().items, last, measure)) if (get().folded[layerFoldKey(holder)]) toggleFold(layerFoldKey(holder), false);
    const frame = requestAnimationFrame(() => list.current?.querySelector(`[data-layer="${CSS.escape(last)}"]`)?.scrollIntoView({ block: "nearest" }));
    return () => cancelAnimationFrame(frame);
  }, [last]);

  /** The layer whose row has the keyboard. A row that is taken away, or moved, loses the keyboard without a word, so this still names it then. */
  const ring = useRef<string | null>(null);
  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      ring.current = target instanceof HTMLElement && target.matches(".m-row-label") ? (target.closest<HTMLElement>("[data-layer]")?.dataset.layer ?? null) : null;
    };
    const onFocusOut = () => {
      const left = ring.current;
      // A row that is taken away is said to lose the keyboard too. What follows the selection hears of it first, and then the row is let go.
      queueMicrotask(() => {
        if (ring.current === left) ring.current = null;
      });
    };
    element.addEventListener("focusin", onFocusIn);
    element.addEventListener("focusout", onFocusOut);
    return () => {
      element.removeEventListener("focusin", onFocusIn);
      element.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  // The keyboard follows what is selected while it is in the list. When the row it is on is grouped, taken out of
  // its group, cut or deleted, it goes to the first row that is selected now, and to the board when none is.
  const before = useRef(selection);
  useEffect(() => {
    const was = before.current;
    before.current = selection;
    const id = ring.current;
    const element = list.current;
    if (id === null || !element || selection.includes(id)) return;
    const labelOf = (layer: string) => element.querySelector<HTMLElement>(`[data-layer="${CSS.escape(layer)}"] .m-row-label`);
    const own = labelOf(id);
    const still = own !== null && (element.getRootNode() as ShadowRoot).activeElement === own;
    // A row the keyboard was only walked to with Tab, and that was never the selected one, keeps it.
    if (still && !was.includes(id)) return;
    const next = [...element.querySelectorAll<HTMLElement>("[data-layer]")].map((row) => row.dataset.layer ?? "").find((layer) => selection.includes(layer));
    const label = next === undefined ? null : labelOf(next);
    ring.current = null;
    if (label) label.focus({ preventScroll: true });
    else if (still) own.blur();
  }, [selection]);

  // A part that is picked is shown here too: the rows down to it are opened as it is picked, and its row is brought into sight.
  const lookedAt = looking ? partsKey(looking.item, looking.path) : undefined;
  const lookedIn = looking?.item;
  useEffect(() => {
    if (lookedAt === undefined || lookedIn === undefined) return;
    if (get().folded[layerFoldKey(lookedIn)]) toggleFold(layerFoldKey(lookedIn), false);
    const frame = requestAnimationFrame(() => list.current?.querySelector(`[data-part-row="${CSS.escape(lookedAt)}"]`)?.scrollIntoView({ block: "nearest" }));
    return () => cancelAnimationFrame(frame);
  }, [lookedAt, lookedIn]);

  // The pointer may leave the list without leaving a row, when the list is taken away under it.
  useEffect(
    () => () => {
      set({ hovered: null });
      pointAtPart(null);
    },
    [],
  );

  /** Where the pointer would let go: the row it is over, how far down that row, and how far in. */
  const targetAt = (event: { clientX: number; clientY: number }, ids: readonly string[]): DropTarget | undefined => {
    const elements = [...(list.current?.querySelectorAll<HTMLElement>("[data-layer]") ?? [])];
    if (elements.length === 0) return undefined;
    let index = elements.findIndex((element) => event.clientY < element.getBoundingClientRect().bottom);
    if (index === -1) index = elements.length - 1;
    const box = (elements[index] as HTMLElement).getBoundingClientRect();
    const part = Math.max(0, Math.min(1, (event.clientY - box.top) / box.height));
    const depth = Math.max(0, Math.floor((event.clientX - box.left - LEAD) / INDENT));
    const at = dropTargetAt(rows, index, part, depth);
    // Anything but a component stays loose, and loose things have no place among what a layout holds.
    const target = at && !allComponents(ids) ? looseTargetAt(rows, at) : at;
    return target && canDropLayers(get().items, new Set(ids), onBoard(target.drop, ids), measure, takesComponents) ? target : undefined;
  };

  // A dragged row held near the top or the bottom of what scrolls the list scrolls it, faster the nearer the edge, and the mark follows.
  const scrolling = useRef<{ frame: number; x: number; y: number } | undefined>(undefined);
  const aim = useRef(targetAt);
  useEffect(() => {
    aim.current = targetAt;
  });
  /** Show where the drag is now. Most moves are over the same place in the same row, and draw nothing. */
  const showDrag = (next: Drag) => setDrag((was) => (sameDrag(was, next) ? was : next));
  const stopScroll = () => {
    if (scrolling.current) cancelAnimationFrame(scrolling.current.frame);
    scrolling.current = undefined;
  };
  const scrollNear = (x: number, y: number) => {
    if (scrolling.current) return void Object.assign(scrolling.current, { x, y });
    let scroller = list.current?.parentElement ?? null;
    while (scroller && !/auto|scroll/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    if (!scroller) return;
    const box = scroller;
    const step = () => {
      const at = scrolling.current;
      const start = press.current;
      if (!live.current || !at || !start?.ids || start.givenUp) return stopScroll();
      const view = box.getBoundingClientRect();
      const past = at.y < view.top + SCROLL_EDGE ? at.y - (view.top + SCROLL_EDGE) : at.y > view.bottom - SCROLL_EDGE ? at.y - (view.bottom - SCROLL_EDGE) : 0;
      if (past !== 0) {
        const was = box.scrollTop;
        box.scrollTop += Math.sign(past) * Math.min(SCROLL_STEP, Math.ceil(Math.abs(past) / 2));
        if (box.scrollTop !== was) showDrag({ ids: start.ids, target: aim.current({ clientX: at.x, clientY: at.y }, start.ids) });
      }
      at.frame = requestAnimationFrame(step);
    };
    scrolling.current = { frame: requestAnimationFrame(step), x, y };
  };
  // The loop stops itself once the list is gone.
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  const onPointerDown = (id: string, event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || isMenuPress(event)) return;
    dragged.current = false;
    press.current = { id, x: event.clientX, y: event.clientY, ids: undefined, givenUp: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const start = press.current;
    if (!start || start.givenUp) return;
    if (!start.ids) {
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < DRAG_THRESHOLD) return;
      dragged.current = true;
      // A row that is one of several picked takes them all along, in the order they are listed.
      const chosen = new Set(get().selection);
      start.ids = chosen.has(start.id) ? rows.filter((row) => chosen.has(row.item.id)).map((row) => row.item.id) : [start.id];
    }
    showDrag({ ids: start.ids, target: targetAt(event, start.ids) });
    scrollNear(event.clientX, event.clientY);
  };
  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const start = press.current;
    press.current = undefined;
    stopScroll();
    if (!start?.ids || start.givenUp) return;
    const target = targetAt(event, start.ids);
    setDrag(null);
    if (target) dropLayersAt(start.ids, onBoard(target.drop, start.ids));
  };
  const onPointerCancel = () => {
    press.current = undefined;
    stopScroll();
    setDrag(null);
  };
  /** Escape gives a drag up: nothing moves, and the row stays where it was until the button is let go. */
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const start = press.current;
    if (event.key !== "Escape" || !start?.ids || start.givenUp) return;
    event.stopPropagation();
    event.preventDefault();
    start.givenUp = true;
    stopScroll();
    setDrag(null);
  };
  /**
   * A right-click on a row picks what a click on it would, and opens the menu for what is selected. A row that is
   * selected already stays selected, with everything selected beside it. With Shift the browser's own menu opens.
   */
  const onContextMenu = (id: string, event: MouseEvent) => {
    if (event.shiftKey) return;
    event.preventDefault();
    const now = get();
    // Picking it again lets go of a part of it that was being looked at.
    if (!now.selection.includes(id) || now.part !== null) selectLayer(id);
    openMenu({ x: event.clientX, y: event.clientY }, { kind: "layers" });
  };
  const onClick = (id: string, event: MouseEvent<HTMLButtonElement>) => {
    if (dragged.current) return void (dragged.current = false);
    if (isMenuPress(event)) return;
    pick(id, event);
  };
  // The rows are handed this one object for good, and what is in it is always from the last time the list was drawn.
  const now: Acts = { onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onKeyDown, onContextMenu, onClick };
  const acts = useRef(now);
  useLayoutEffect(() => {
    acts.current = now;
  });

  const moving = new Set(drag?.ids);
  const markedRow = drag?.target && rows[drag.target.row]?.item.id;

  const row = (layer: Layer) => {
    const { item, depth } = layer;
    const { name, note, icon } = sayOf(layer);
    if (renaming === item.id) {
      return (
        <div key={item.id} className="m-row-edit" data-layer={item.id} style={{ paddingLeft: LEAD - FIELD_INSET + depth * INDENT }}>
          <TextField
            label="Name"
            icon={icon}
            value={name}
            autoFocus
            onChange={(next) => {
              setRenaming(null);
              renameItem(item.id, next);
            }}
            onCancel={() => setRenaming(null)}
          />
        </div>
      );
    }
    const mark = markedRow === item.id ? drag?.target : undefined;
    const shutLayers = folded[layerFoldKey(item.id)] === true;
    // A component that holds nothing put there folds the parts it draws, which start shut. One that does shows them after what it holds.
    const parts = item.type === "component" ? shapeOf(item.id) : [];
    const ownParts = parts.length > 0 && layer.children.length === 0;
    const folds = layer.children.length > 0 ? "layers" : ownParts ? "parts" : undefined;
    return (
      <LayerRow
        key={item.id}
        id={item.id}
        name={name}
        note={note}
        icon={icon}
        depth={depth}
        locked={item.locked === true}
        hidden={item.hidden === true}
        // With one of its parts selected, the part's row is the one that is marked.
        selected={picked.has(item.id)}
        own={selection.length === 1 && picked.has(item.id)}
        within={within.has(item.id)}
        unseen={unseen.has(item.id)}
        moving={moving.has(item.id)}
        drop={mark?.edge}
        dropDepth={mark?.depth}
        folds={folds}
        open={folds === "layers" ? !shutLayers : folds === "parts" && partsOpen[partsKey(item.id)] !== undefined}
        acts={acts}
      />
    );
  };

  /** The rows for the parts in one holder: a component, or one of its parts. */
  const partList = (item: string, parts: readonly Part[], base: readonly number[], depth: number): ReactNode[] => {
    const chosen = looking?.item === item ? looking.path : undefined;
    const holder = partsKey(item, base);
    // The selected part, or the part it is in, shows whatever a long run would cut.
    const keep = chosen && chosen.length > base.length && base.every((index, level) => index === chosen[level]) ? chosen[base.length] : undefined;
    return partRows(parts, (run) => partsOpen[runKey(holder, run)] ?? 0, keep).flatMap((entry) => {
      if (entry.kind === "more") {
        return [
          <div key={runKey(holder, entry.run)} className="m-list-row">
            <ListRow more depth={depth} onClick={() => showMoreParts(runKey(holder, entry.run), RUN_MORE)}>
              {entry.count} more
            </ListRow>
          </div>,
        ];
      }
      const path = [...base, entry.index];
      const key = partsKey(item, path);
      const open = partsOpen[key] !== undefined;
      const direction = partDirection(entry.part);
      return [
        <PartRow
          key={key}
          item={item}
          at={path.join(".")}
          name={partName(entry.part)}
          note={partWords(entry.part)}
          icon={direction === undefined ? Diamond : direction === "row" ? Columns2 : Rows2}
          depth={depth}
          selected={chosen !== undefined && chosen.length === path.length && path.every((index, level) => index === chosen[level])}
          within={picked.has(item) || within.has(item)}
          folds={entry.part.parts.length > 0}
          open={open}
        />,
        ...(open ? partList(item, entry.part.parts, path, depth + 1) : []),
      ];
    });
  };

  /** A layer's row, the rows of what it holds, and the rows of the parts it draws. */
  const branch = (layer: Layer): ReactNode[] => {
    const id = layer.item.id;
    const parts = layer.item.type === "component" ? shapeOf(id) : [];
    const shut = folded[layerFoldKey(id)] === true;
    const held = layer.children.length > 0;
    const showParts = parts.length > 0 && (held ? !shut : partsOpen[partsKey(id)] !== undefined);
    return [row(layer), ...(shut ? [] : layer.children.flatMap(branch)), ...(showParts ? partList(id, parts, [], layer.depth + 1) : [])];
  };

  return (
    <div ref={list} className="m-list" role="list" aria-label="Layers" data-dragging={drag !== null}>
      {tree.flatMap(branch)}
    </div>
  );
}
