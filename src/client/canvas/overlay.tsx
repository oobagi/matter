import { isBox, type ArrowItem, type BoxItem, type Item } from "../../shared/board.ts";
import { rectToScreen, toScreen, union, type Camera, type Handle, type Point, type Rect } from "../../shared/geometry.ts";
import type { GapGuide, Guide } from "../../shared/snapping.ts";
import { isHeld } from "../../shared/tree.ts";
import { arrowPath, boundsOf, boxFinder, handlesFor, hasPlace } from "../app/items.ts";
import { measure, useStore } from "../app/store.ts";

function boxStyle(rect: Rect) {
  return { left: rect.x, top: rect.y, width: rect.w, height: rect.h };
}

/** The part of a stretch that is a little inside another, so a line there does not run into the outline around it. */
function within(start: number, length: number, from: number, size: number) {
  const inset = Math.min(5, size / 4);
  const first = Math.min(Math.max(start, from + inset), from + size - inset);
  const last = Math.max(Math.min(start + length, from + size - inset), first);
  return { start: first, length: last - first };
}

/** Where a line with no thickness of its own is drawn, inside what would take the drop. How thick it is belongs to the style sheet. */
function lineStyle(rect: Rect, holder: Rect) {
  const across = within(rect.x, rect.w, holder.x, holder.w);
  const down = within(rect.y, rect.h, holder.y, holder.h);
  return { left: across.start, top: down.start, ...(rect.w === 0 ? { height: down.length } : { width: across.length }) };
}

/** Where a grip sits on the selection box, and whether it is a dot or an unseen strip along an edge. */
function handleStyle(handle: Handle, box: Rect, withCorners: boolean) {
  const midX = box.x + box.w / 2;
  const midY = box.y + box.h / 2;
  const right = box.x + box.w;
  const bottom = box.y + box.h;
  if (handle.length === 2) {
    return { shape: "dot", style: { left: handle.includes("w") ? box.x : right, top: handle.includes("n") ? box.y : bottom } };
  }
  // With no corners to grab, as on text, the sides show a dot of their own.
  if (!withCorners) return { shape: "dot", style: { left: handle === "w" ? box.x : handle === "e" ? right : midX, top: handle === "n" ? box.y : handle === "s" ? bottom : midY } };
  const strip = 8;
  if (handle === "n" || handle === "s") return { shape: "strip", style: { left: box.x + 6, top: (handle === "n" ? box.y : bottom) - strip / 2, width: Math.max(0, box.w - 12), height: strip } };
  return { shape: "strip", style: { left: (handle === "w" ? box.x : right) - strip / 2, top: box.y + 6, width: strip, height: Math.max(0, box.h - 12) } };
}

/** A line with its head, as an SVG path. */
function arrowShape(start: Point, end: Point, size: number): string {
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  const wing = (turn: number) => `${end.x - size * Math.cos(angle + turn)},${end.y - size * Math.sin(angle + turn)}`;
  return `M${start.x},${start.y} L${end.x},${end.y} M${wing(0.45)} L${end.x},${end.y} L${wing(-0.45)}`;
}

/** The arrows, drawn in the world so they zoom with what they join. */
export function Arrows({ items, selection }: { items: readonly Item[]; selection: ReadonlySet<string> }) {
  useStore((state) => state.measured);
  const arrows = items.filter((item): item is ArrowItem => item.type === "arrow");
  if (arrows.length === 0) return null;
  const find = boxFinder(items);
  return (
    <svg className="m-arrows" aria-hidden="true">
      {arrows.map((arrow) => {
        const line = arrowPath(arrow, find, measure);
        if (!line) return null;
        return (
          <g key={arrow.id} className="m-arrow" data-item={arrow.id} data-part="arrow" data-selected={selection.has(arrow.id)}>
            <path className="m-arrow-hit" d={`M${line.start.x},${line.start.y} L${line.end.x},${line.end.y}`} />
            <path className="m-arrow-line" d={arrowShape(line.start, line.end, 12)} />
          </g>
        );
      })}
    </svg>
  );
}

function guideStyle(camera: Camera, guide: Guide) {
  const from = guide.start * camera.z + (guide.axis === "x" ? camera.y : camera.x);
  const length = (guide.end - guide.start) * camera.z;
  return guide.axis === "x" ? { left: guide.position * camera.z + camera.x, top: from, height: length } : { top: guide.position * camera.z + camera.y, left: from, width: length };
}

function gapStyle(camera: Camera, gap: GapGuide) {
  const from = gap.start * camera.z + (gap.axis === "x" ? camera.x : camera.y);
  const length = (gap.end - gap.start) * camera.z;
  return gap.axis === "x" ? { left: from, width: length, top: gap.at * camera.z + camera.y } : { top: from, height: length, left: gap.at * camera.z + camera.x };
}

/** Everything drawn over the canvas in screen space: the selection, its grips, and whatever a drag is drawing. */
export function Overlay() {
  const items = useStore((state) => state.items);
  const selection = useStore((state) => state.selection);
  const camera = useStore((state) => state.camera);
  const editing = useStore((state) => state.editing);
  const overlay = useStore((state) => state.overlay);
  const tool = useStore((state) => state.tool);
  const placing = useStore((state) => state.placing !== null);
  const hovered = useStore((state) => state.hovered);
  useStore((state) => state.measured);

  const find = boxFinder(items);
  const screenBox = (item: BoxItem) => rectToScreen(camera, boundsOf(item, measure));
  // While a component is being placed, the line around it is the only one: it is what will be selected next.
  // Something held that has not been drawn has no box to put a line around.
  const chosen = placing ? [] : items.filter((item): item is BoxItem => isBox(item) && selection.includes(item.id) && hasPlace(item, measure));
  const rects = chosen.map(screenBox);
  const group = union(rects);
  // While something would take what is dragged, the grips, the size and the name tag give way to the marks that show where it goes.
  const taking = overlay.taking;
  const quiet = editing !== null || tool !== "select";
  const handles = quiet || taking ? [] : handlesFor(chosen);
  const withCorners = handles.some((handle) => handle.length === 2);
  // A size is worth reading on things that are sized by hand: not on a note or a line of text.
  const sized = !quiet && !taking && chosen.length > 0 && chosen.every((item) => item.type !== "note" && item.type !== "text" && !isHeld(item)) ? union(chosen.map((item) => boundsOf(item, measure))) : undefined;

  // One arrow chosen on its own shows its two ends, to be dragged somewhere else.
  const only = selection.length === 1 && !placing ? items.find((item): item is ArrowItem => item.type === "arrow" && item.id === selection[0]) : undefined;
  const ends = only && !quiet ? arrowPath(only, find, measure) : undefined;
  const targets = overlay.targets.flatMap((id) => {
    const item = find(id);
    return item && hasPlace(item, measure) ? [{ id, rect: screenBox(item) }] : [];
  });
  // Where a dragged component would go among what is there: a line across, or down, between its neighbors.
  const line = overlay.drop ? rectToScreen(camera, overlay.drop) : undefined;
  const draft = overlay.arrow ? arrowPath(overlay.arrow, find, measure) : undefined;
  // The thing the pointer is over in the Layers list, unless it is already marked as selected.
  const over = hovered !== null && !selection.includes(hovered) ? find(hovered) : undefined;
  const pointed = over && hasPlace(over, measure) ? over : undefined;

  return (
    <div className="m-ui m-overlay" data-taking={taking || undefined}>
      {rects.map((rect, index) => (
        <span key={chosen[index]?.id} className="m-outline" data-quiet={chosen.length > 1} style={boxStyle(rect)} />
      ))}
      {group && chosen.length > 1 && <span className="m-outline" style={boxStyle(group)} />}
      {pointed && <span className="m-outline" data-pointed="true" data-kind={pointed.type} style={boxStyle(screenBox(pointed))} />}
      {targets.map((target) => (
        <span key={target.id} className="m-outline" data-target={taking ? "drop" : "true"} style={boxStyle(target.rect)} />
      ))}
      {line && <span className="m-drop-line" data-axis={line.w === 0 ? "x" : "y"} style={lineStyle(line, targets[0]?.rect ?? line)} />}
      {overlay.guides.map((guide) => (
        <span key={`${guide.axis}:${guide.position}`} className="m-guide" data-axis={guide.axis} style={guideStyle(camera, guide)} />
      ))}
      {overlay.gaps.map((gap) => (
        <span key={`${gap.axis}:${gap.start}:${gap.end}`} className="m-gap" data-axis={gap.axis} style={gapStyle(camera, gap)} />
      ))}
      {group &&
        handles.map((handle) => {
          const { shape, style } = handleStyle(handle, group, withCorners);
          return <span key={handle} className="m-handle" data-handle={handle} data-shape={shape} style={style} />;
        })}
      {group && sized && (
        <span className="m-size" style={{ left: group.x + group.w / 2, top: group.y + group.h }}>
          {Math.round(sized.w)} × {Math.round(sized.h)}
        </span>
      )}
      {ends &&
        (["from", "to"] as const).map((end) => {
          const at = toScreen(camera, end === "from" ? ends.start : ends.end);
          return <span key={end} className="m-end" data-end={end} data-attached={typeof only?.[end] === "string"} style={{ left: at.x, top: at.y }} />;
        })}
      {overlay.marquee && <span className="m-marquee" style={boxStyle(overlay.marquee)} />}
      {overlay.draft && <span className="m-draft" data-landing={tool === "select" || undefined} style={boxStyle(rectToScreen(camera, overlay.draft))} />}
      {draft && (
        <svg className="m-arrows" aria-hidden="true">
          <path className="m-arrow-line" data-draft="true" d={arrowShape(toScreen(camera, draft.start), toScreen(camera, draft.end), 12)} />
        </svg>
      )}
    </div>
  );
}
