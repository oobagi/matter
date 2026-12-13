import { memo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { Frame } from "@matter/protocol";

/** Pointer travel, in screen pixels, before a press counts as a drag and not a click. */
const DRAG_THRESHOLD = 3;

interface FrameViewProps {
  frame: Frame;
  src: string;
  /** Live frames run their page. Others show a placeholder to save memory. */
  live: boolean;
  selected: boolean;
  getZoom(): number;
  onSelect(id: string): void;
  onMove(id: string, x: number, y: number): void;
}

interface Drag {
  pointerId: number;
  startX: number;
  startY: number;
  /** How far the frame has been dragged, in world units. Null until the press becomes a drag. */
  offset: { x: number; y: number } | null;
}

export const FrameView = memo(function FrameView({
  frame,
  src,
  live,
  selected,
  getZoom,
  onSelect,
  onMove,
}: FrameViewProps) {
  const drag = useRef<Drag | null>(null);
  const [offset, setOffset] = useState<{ x: number; y: number } | null>(null);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    onSelect(frame.id);
    drag.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, offset: null };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;
    if (!current.offset && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    const zoom = getZoom();
    // Kept in the ref as well as in state: the pointer can be released before
    // React has rendered the last move, and the drop must use the true position.
    current.offset = { x: dx / zoom, y: dy / zoom };
    setOffset(current.offset);
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>, commit: boolean) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    drag.current = null;
    setOffset(null);
    if (!commit || !current.offset) return;
    const x = Math.round(frame.x + current.offset.x);
    const y = Math.round(frame.y + current.offset.y);
    // Dropping a frame back where it started is not a move. Nothing to save.
    if (x !== frame.x || y !== frame.y) onMove(frame.id, x, y);
  };

  const x = frame.x + (offset?.x ?? 0);
  const y = frame.y + (offset?.y ?? 0);

  return (
    <div
      className="frame absolute"
      data-frame-id={frame.id}
      data-selected={selected}
      style={{ left: x, top: y, width: frame.width, height: frame.height }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => endDrag(event, true)}
      onPointerCancel={(event) => endDrag(event, false)}
    >
      <div className="frame-label" style={{ maxWidth: `calc(${frame.width}px * var(--zoom, 1))` }}>
        <span className="opacity-70">{frame.group} / </span>
        {frame.name}
      </div>
      <div className="frame-body">
        {live ? (
          <iframe
            // The page is project code. It gets scripts and its own origin, and
            // nothing else: no popups, no top-level navigation, no downloads.
            // Keeping its origin is safe here because the frame server is a
            // different origin from the editor, so the page cannot reach out of
            // its frame. Without it, module scripts and hot reload stop working.
            // oxlint-disable-next-line react/iframe-missing-sandbox
            sandbox="allow-scripts allow-same-origin allow-forms"
            src={src}
            title={`${frame.group} / ${frame.name}`}
            tabIndex={-1}
            // The canvas owns the pointer. Frames become interactive in a later step.
            className="pointer-events-none block size-full border-0"
          />
        ) : (
          <div className="flex size-full items-center justify-center overflow-hidden bg-[#fafafa] text-[#9a9a9a]">
            <span className="truncate px-4" style={{ fontSize: Math.max(12, Math.min(frame.width, frame.height) / 14) }}>
              {frame.name}
            </span>
          </div>
        )}
      </div>
    </div>
  );
});
