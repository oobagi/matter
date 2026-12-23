import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Columns2, Component, Image, Monitor, Rows2, SquareDashed, StickyNote, Type } from "lucide-react";
import type { Item } from "../../shared/board.ts";
import type { Layout } from "../../shared/layout.ts";
import { dropLayersAt, renameItem, selectLayer } from "../app/actions.ts";
import { containerValues, isContainer, layoutFor } from "../app/layout.ts";
import { canDropLayers, dropTargetAt, layerName, layerRows, layerTree, layerWords, type DropTarget, type Layer } from "../app/layers.ts";
import { takesComponents } from "../app/nesting.ts";
import { foldOf, layerFoldKey, toggleFold } from "../app/sidebar.ts";
import { get, measure, set, useStore } from "../app/store.ts";
import { EmptyState, ListRow, TextField, type IconType } from "../ui/index.ts";
import { LINE_ICONS, SHAPE_ICONS } from "./kinds.ts";

const ICONS: Readonly<Record<Exclude<Item["type"], "shape" | "arrow">, IconType>> = { note: StickyNote, text: Type, image: Image, section: SquareDashed, frame: Monitor, component: Component };

/** A shape and a connector show which kind they are, and a container which way it lays out: two things one under the other, or side by side. */
function iconOf(item: Item, layout: Layout | undefined): IconType {
  if (isContainer(item, layout)) return containerValues(item, layout as Layout).direction === "row" ? Columns2 : Rows2;
  if (item.type === "shape") return SHAPE_ICONS[item.shape];
  if (item.type === "arrow") return LINE_ICONS[item.line ?? "straight"];
  return ICONS[item.type];
}
/** How far the pointer travels before a press on a row counts as a drag. */
const DRAG_THRESHOLD = 3;
/** How far in each level of the list starts, and where the first one does. The stylesheet uses the same two. */
const INDENT = 18;
const LEAD = 18;
/** How far inside a field its icon starts. The field a row is renamed in starts this much before the row's icon, so nothing in the row moves. */
const FIELD_INSET = 8;

interface Drag {
  ids: string[];
  target: DropTarget | undefined;
}

/**
 * What is on the board, as a list: the front-most thing first, and what a
 * section, a frame or a component holds under it. A press picks a thing and brings it into
 * sight, a double press renames it, and a drag moves it in front of or behind
 * its neighbors, or into or out of a section or a frame.
 */
export function Layers() {
  const items = useStore((state) => state.items);
  const selection = useStore((state) => state.selection);
  const definitions = useStore((state) => state.runtime.definitions);
  const folded = useStore((state) => state.folded);
  const layout = useStore(layoutFor);
  // What a section or a frame holds goes by sizes read from the screen, so the list is read again when one changes.
  useStore((state) => state.measured);
  const rows = layerRows(layerTree(items, measure, takesComponents), (id) => folded[layerFoldKey(id)] === true);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const list = useRef<HTMLDivElement>(null);
  /** The press on a row that is still down. `ids` are the layers it is dragging, once it has gone far enough to be a drag. */
  const press = useRef<{ id: string; x: number; y: number; ids: string[] | undefined; givenUp: boolean } | undefined>(undefined);
  /** The press that just ended was a drag, so the click that follows it picks nothing. */
  const dragged = useRef(false);

  // What is picked on the board is shown here: whatever holds it is opened, and its row is brought into sight.
  const last = selection.at(-1);
  useEffect(() => {
    if (last === undefined) return;
    const all = layerRows(layerTree(get().items, measure, takesComponents));
    for (let parent = all.find((row) => row.item.id === last)?.parent ?? null; parent !== null; parent = all.find((row) => row.item.id === parent)?.parent ?? null) {
      if (get().folded[layerFoldKey(parent)]) toggleFold(layerFoldKey(parent), false);
    }
    const frame = requestAnimationFrame(() => list.current?.querySelector(`[data-layer="${CSS.escape(last)}"]`)?.scrollIntoView({ block: "nearest" }));
    return () => cancelAnimationFrame(frame);
  }, [last]);

  // The pointer may leave the list without leaving a row, when the list is taken away under it.
  useEffect(() => () => set({ hovered: null }), []);

  /** Where the pointer would let go: the row it is over, how far down that row, and how far in. */
  const targetAt = (event: { clientX: number; clientY: number }, ids: readonly string[]): DropTarget | undefined => {
    const elements = [...(list.current?.querySelectorAll<HTMLElement>("[data-layer]") ?? [])];
    if (elements.length === 0) return undefined;
    let index = elements.findIndex((element) => event.clientY < element.getBoundingClientRect().bottom);
    if (index === -1) index = elements.length - 1;
    const box = (elements[index] as HTMLElement).getBoundingClientRect();
    const part = Math.max(0, Math.min(1, (event.clientY - box.top) / box.height));
    const depth = Math.max(0, Math.floor((event.clientX - box.left - LEAD) / INDENT));
    const target = dropTargetAt(rows, index, part, depth);
    return target && canDropLayers(get().items, new Set(ids), target.drop, measure, takesComponents) ? target : undefined;
  };

  const onPointerDown = (id: string) => (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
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
      const picked = get().selection;
      start.ids = picked.includes(start.id) ? rows.filter((row) => picked.includes(row.item.id)).map((row) => row.item.id) : [start.id];
    }
    setDrag({ ids: start.ids, target: targetAt(event, start.ids) });
  };
  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const start = press.current;
    press.current = undefined;
    if (!start?.ids || start.givenUp) return;
    const target = targetAt(event, start.ids);
    setDrag(null);
    if (target) dropLayersAt(start.ids, target.drop);
  };
  const onPointerCancel = () => {
    press.current = undefined;
    setDrag(null);
  };
  /** Escape gives a drag up: nothing moves, and the row stays where it was until the button is let go. */
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const start = press.current;
    if (event.key !== "Escape" || !start?.ids || start.givenUp) return;
    event.stopPropagation();
    event.preventDefault();
    start.givenUp = true;
    setDrag(null);
  };

  if (rows.length === 0) return <EmptyState>Nothing on this board yet</EmptyState>;

  const row = (layer: Layer) => {
    const { item, depth } = layer;
    const name = layerName(item, definitions, items);
    if (renaming === item.id) {
      return (
        <div key={item.id} className="m-row-edit" data-layer={item.id} style={{ paddingLeft: LEAD - FIELD_INSET + depth * INDENT }}>
          <TextField
            label="Name"
            icon={iconOf(item, layout)}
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
    const index = rows.indexOf(layer);
    const mark = drag?.target?.row === index ? drag.target : undefined;
    return (
      <div key={item.id} className="m-layer-row" data-layer={item.id} data-drop={mark?.edge} data-moving={drag?.ids.includes(item.id) ?? false} style={mark ? { "--m-drop-depth": mark.depth } as never : undefined}>
        <ListRow
          grab
          depth={depth}
          icon={iconOf(item, layout)}
          // A container goes by the way it lays out and the name it was given.
          note={isContainer(item, layout) ? undefined : layerWords(item, definitions)}
          selected={selection.includes(item.id)}
          {...(layer.children.length > 0 ? { fold: foldOf(folded, layerFoldKey(item.id)) } : {})}
          onPointerDown={onPointerDown(item.id)}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onKeyDown={onKeyDown}
          onPointerEnter={() => set({ hovered: item.id })}
          onPointerLeave={() => get().hovered === item.id && set({ hovered: null })}
          onClick={(event) => {
            if (dragged.current) return void (dragged.current = false);
            selectLayer(item.id, event.shiftKey || event.metaKey || event.ctrlKey);
          }}
          onDoubleClick={() => setRenaming(item.id)}
        >
          {name}
        </ListRow>
      </div>
    );
  };

  return (
    <div ref={list} className="m-layers" role="list" aria-label="Layers" data-dragging={drag !== null}>
      {rows.map(row)}
    </div>
  );
}
