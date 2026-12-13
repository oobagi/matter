import { memo, useRef, type PointerEvent as ReactPointerEvent } from "react";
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
  /** The pointer is dragging the frame and wants its top left corner here, in world units. */
  onDrag(id: string, x: number, y: number): void;
  /** The drag is over. `commit` is false when it was cancelled and the frame should go back. */
  onDragEnd(id: string, commit: boolean): void;
}

interface Press {
  pointerId: number;
  startX: number;
  startY: number;
  /** Where the frame was when the press began. */
  originX: number;
  originY: number;
  /** False until the pointer has moved far enough to count as a drag. */
  dragging: boolean;
}

export const FrameView = memo(function FrameView({
  frame,
  src,
  live,
  selected,
  getZoom,
  onSelect,
  onDrag,
  onDragEnd,
}: FrameViewProps) {
  // The canvas decides where a dragged frame sits, because that depends on the
  // frames around it. This only turns pointer travel into a wanted position.
  const press = useRef<Press | null>(null);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    onSelect(frame.id);
    press.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: frame.x,
      originY: frame.y,
      dragging: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = press.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;
    if (!current.dragging && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    current.dragging = true;
    const zoom = getZoom();
    onDrag(frame.id, current.originX + dx / zoom, current.originY + dy / zoom);
  };

  const endPress = (event: ReactPointerEvent<HTMLDivElement>, commit: boolean) => {
    const current = press.current;
    if (!current || current.pointerId !== event.pointerId) return;
    press.current = null;
    if (current.dragging) onDragEnd(frame.id, commit);
  };

  return (
    <div
      className="frame absolute"
      data-frame-id={frame.id}
      data-selected={selected}
      style={{ left: frame.x, top: frame.y, width: frame.width, height: frame.height }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(event) => endPress(event, true)}
      onPointerCancel={(event) => endPress(event, false)}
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
