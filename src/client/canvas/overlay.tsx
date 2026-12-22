import { isBox, type ArrowItem, type BoxItem, type Item } from "../../shared/board.ts";
import { arrowEnds, rectToScreen, toScreen, union, type Handle, type Point, type Rect } from "../../shared/geometry.ts";
import { boundsOf, handlesFor } from "../app/items.ts";
import { measure, useStore } from "../app/store.ts";

function boxStyle(rect: Rect) {
  return { left: rect.x, top: rect.y, width: rect.w, height: rect.h };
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

function arrowHead(start: Point, end: Point, size: number): string {
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  const wing = (turn: number) => `${end.x - size * Math.cos(angle + turn)},${end.y - size * Math.sin(angle + turn)}`;
  return `M${wing(0.45)} L${end.x},${end.y} L${wing(-0.45)}`;
}

/** The arrows, drawn in the world so they zoom with what they join. */
export function Arrows({ items, selection }: { items: readonly Item[]; selection: ReadonlySet<string> }) {
  useStore((state) => state.measured);
  const boxes = new Map(items.filter(isBox).map((item) => [item.id, item]));
  const arrows = items.filter((item): item is ArrowItem => item.type === "arrow");
  if (arrows.length === 0) return null;
  return (
    <svg className="m-arrows" aria-hidden="true">
      {arrows.map((arrow) => {
        const from = boxes.get(arrow.from);
        const to = boxes.get(arrow.to);
        if (!from || !to) return null;
        const ends = arrowEnds(boundsOf(from, measure), boundsOf(to, measure), 8);
        if (!ends) return null;
        const line = `M${ends.start.x},${ends.start.y} L${ends.end.x},${ends.end.y}`;
        return (
          <g key={arrow.id} className="m-arrow" data-item={arrow.id} data-part="arrow" data-selected={selection.has(arrow.id)}>
            <path className="m-arrow-hit" d={line} />
            <path className="m-arrow-line" d={`${line} ${arrowHead(ends.start, ends.end, 12)}`} />
          </g>
        );
      })}
    </svg>
  );
}

/** Everything drawn over the canvas in screen space: the selection, its grips, and whatever a drag is drawing. */
export function Overlay() {
  const items = useStore((state) => state.items);
  const selection = useStore((state) => state.selection);
  const camera = useStore((state) => state.camera);
  const editing = useStore((state) => state.editing);
  const overlay = useStore((state) => state.overlay);
  const tool = useStore((state) => state.tool);
  useStore((state) => state.measured);

  const chosen = items.filter((item): item is BoxItem => isBox(item) && selection.includes(item.id));
  const rects = chosen.map((item) => rectToScreen(camera, boundsOf(item, measure)));
  const group = union(rects);
  const handles = editing || tool !== "select" ? [] : handlesFor(chosen);
  const withCorners = handles.some((handle) => handle.length === 2);

  const arrowFrom = overlay.arrow ? items.find((item): item is BoxItem => isBox(item) && item.id === overlay.arrow?.from) : undefined;
  const draftArrow =
    overlay.arrow && arrowFrom
      ? (() => {
          const box = rectToScreen(camera, boundsOf(arrowFrom, measure));
          const start = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
          const end = toScreen(camera, overlay.arrow.to);
          return { start, end };
        })()
      : undefined;

  return (
    <div className="m-ui m-overlay">
      {rects.map((rect, index) => (
        <span key={chosen[index]?.id} className="m-outline" data-quiet={chosen.length > 1} style={boxStyle(rect)} />
      ))}
      {group && chosen.length > 1 && <span className="m-outline" style={boxStyle(group)} />}
      {group &&
        handles.map((handle) => {
          const { shape, style } = handleStyle(handle, group, withCorners);
          return <span key={handle} className="m-handle" data-handle={handle} data-shape={shape} style={style} />;
        })}
      {overlay.marquee && <span className="m-marquee" style={boxStyle(overlay.marquee)} />}
      {overlay.draft && <span className="m-draft" style={boxStyle(rectToScreen(camera, overlay.draft))} />}
      {draftArrow && (
        <svg className="m-arrows" aria-hidden="true">
          <path className="m-arrow-line" data-draft="true" d={`M${draftArrow.start.x},${draftArrow.start.y} L${draftArrow.end.x},${draftArrow.end.y} ${arrowHead(draftArrow.start, draftArrow.end, 12)}`} />
        </svg>
      )}
    </div>
  );
}
