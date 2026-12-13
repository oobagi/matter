import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type Ref,
} from "react";
import type { ProjectSnapshot } from "@matter/protocol";
import {
  boundsOf,
  contains,
  fitRect,
  formatZoom,
  intersects,
  nextZoomStop,
  panBy,
  visibleRect,
  wheelZoom,
  zoomAt,
  type Camera,
  type Point,
  type Size,
} from "../lib/camera.ts";
import { drawDotGrid } from "../lib/dot-grid.ts";
import { selectLiveFrames } from "../lib/live-frames.ts";
import { snapMove, type Guide } from "../lib/snapping.ts";
import { FrameView } from "./FrameView.tsx";
import { Toolbar, toolForKey, type Tool } from "./Toolbar.tsx";
import { ZoomMenu, type ZoomActions } from "./ZoomMenu.tsx";

/** How long the camera must rest before the canvas decides which frames to run. */
const SETTLE_DELAY_MS = 120;
/** Wheel events that report lines instead of pixels are scaled by this. */
const PIXELS_PER_LINE = 16;
/** How close, in screen pixels, a dragged frame must come to another before it snaps into line. */
const SNAP_DISTANCE = 6;

export interface CanvasHandle {
  /** Bring a frame into view if any part of it is off screen. */
  revealFrame(id: string): void;
  zoomToFrame(id: string): void;
}

interface CanvasProps {
  ref: Ref<CanvasHandle>;
  snapshot: ProjectSnapshot;
  selectedId: string | null;
  onSelect(id: string | null): void;
}

/** The camera at rest, and the frames chosen to run for it. */
interface View {
  camera: Camera;
  size: Size;
  liveOrder: string[];
}

function centerOf(size: Size): Point {
  return { x: size.width / 2, y: size.height / 2 };
}

/** A position the person just dropped a frame at, shown until the host confirms it. */
interface PendingMove extends Point {
  token: number;
}

/** A frame being dragged: where it sits right now and what it is lined up with. */
interface ActiveDrag extends Point {
  id: string;
  guides: Guide[];
}

export function Canvas({ ref, snapshot, selectedId, onSelect }: CanvasProps) {
  const container = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLCanvasElement>(null);
  const zoomLabel = useRef<HTMLSpanElement>(null);

  // The camera lives in a ref and is painted straight to the DOM. Panning and
  // zooming fire far more often than React should re-render.
  const camera = useRef<Camera>({ x: 0, y: 0, zoom: 1 });
  const size = useRef<Size>({ width: 0, height: 0 });
  const paintRequest = useRef(0);
  const settleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const fitted = useRef(false);
  /** The dot color, read from CSS once and again whenever the color scheme changes. */
  const dotColor = useRef<string | null>(null);
  const pan = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const moveToken = useRef(0);

  /** The camera once it has come to rest. Drives which frames are live. */
  const [view, setView] = useState<View | null>(null);
  const [pending, setPending] = useState<Record<string, PendingMove>>({});
  const [drag, setDrag] = useState<ActiveDrag | null>(null);
  // Also kept in a ref: the pointer can be released before React has rendered
  // the last move, and the drop must use the true position.
  const dragRef = useRef<ActiveDrag | null>(null);
  const [tool, setTool] = useState<Tool>("move");
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [panning, setPanning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Frames where they rest: saved positions, plus drops the host has not confirmed yet. */
  const placed = useMemo(
    () =>
      snapshot.frames.map((frame) => {
        const move = pending[frame.id];
        return move ? { ...frame, x: move.x, y: move.y } : frame;
      }),
    [snapshot.frames, pending],
  );
  /** Frames as drawn: the one being dragged follows the pointer. */
  const frames = useMemo(
    () => (drag ? placed.map((frame) => (frame.id === drag.id ? { ...frame, x: drag.x, y: drag.y } : frame)) : placed),
    [placed, drag],
  );
  // Callbacks read the latest frames from here without being rebuilt on every change.
  const placedRef = useRef(placed);
  const framesRef = useRef(frames);
  useEffect(() => {
    placedRef.current = placed;
    framesRef.current = frames;
  }, [placed, frames]);

  /** Record where the camera came to rest and pick the frames to run there. */
  const settle = useCallback(() => {
    world.current?.removeAttribute("data-moving");
    setView((previous) => ({
      camera: camera.current,
      size: size.current,
      liveOrder: selectLiveFrames(
        framesRef.current,
        visibleRect(camera.current, size.current),
        previous?.liveOrder ?? [],
      ),
    }));
  }, []);

  const paint = useCallback(() => {
    paintRequest.current = 0;
    const { x, y, zoom } = camera.current;
    if (world.current) {
      // Whole pixels keep text in frames sharp.
      world.current.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) scale(${zoom})`;
    }
    container.current?.style.setProperty("--zoom", String(zoom));
    if (zoomLabel.current) zoomLabel.current.textContent = formatZoom(zoom);

    const canvas = grid.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || !container.current) return;
    // Sized in device pixels so dots are sharp on high density screens. Checked
    // on every paint, which also covers the window moving to another screen.
    const pixelRatio = window.devicePixelRatio || 1;
    const width = Math.round(size.current.width * pixelRatio);
    const height = Math.round(size.current.height * pixelRatio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    dotColor.current ??= getComputedStyle(container.current).getPropertyValue("--dot").trim();
    drawDotGrid(context, camera.current, size.current, pixelRatio, dotColor.current);
  }, []);

  const applyCamera = useCallback(
    (next: Camera) => {
      camera.current = next;
      if (!paintRequest.current) paintRequest.current = requestAnimationFrame(paint);
      world.current?.setAttribute("data-moving", "true");
      clearTimeout(settleTimer.current);
      settleTimer.current = setTimeout(settle, SETTLE_DELAY_MS);
    },
    [paint, settle],
  );

  const zoomToFit = useCallback(() => {
    const bounds = boundsOf(framesRef.current);
    if (bounds) applyCamera(fitRect(bounds, size.current));
  }, [applyCamera]);

  const zoomToFrame = useCallback(
    (id: string) => {
      const frame = framesRef.current.find((item) => item.id === id);
      if (frame) applyCamera(fitRect(frame, size.current));
    },
    [applyCamera],
  );

  const actions: ZoomActions = useMemo(
    () => ({
      zoomIn: () =>
        applyCamera(zoomAt(camera.current, centerOf(size.current), nextZoomStop(camera.current.zoom, 1))),
      zoomOut: () =>
        applyCamera(zoomAt(camera.current, centerOf(size.current), nextZoomStop(camera.current.zoom, -1))),
      zoomTo100: () => applyCamera(zoomAt(camera.current, centerOf(size.current), 1)),
      zoomToFit,
      zoomToSelection: () => (selectedId ? zoomToFrame(selectedId) : zoomToFit()),
    }),
    [applyCamera, zoomToFit, zoomToFrame, selectedId],
  );
  const actionsRef = useRef(actions);
  useEffect(() => {
    actionsRef.current = actions;
  }, [actions]);

  useImperativeHandle(
    ref,
    () => ({
      zoomToFrame,
      revealFrame(id) {
        const frame = framesRef.current.find((item) => item.id === id);
        if (frame && !contains(visibleRect(camera.current, size.current), frame)) zoomToFrame(id);
      },
    }),
    [zoomToFrame],
  );

  // Track the canvas size, and fit everything the first time it is known.
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      size.current = { width: entry.contentRect.width, height: entry.contentRect.height };
      if (!fitted.current && size.current.width > 0 && size.current.height > 0) {
        fitted.current = true;
        const bounds = boundsOf(framesRef.current);
        if (bounds) camera.current = fitRect(bounds, size.current);
      }
      // Right away, not on the next animation frame: resizing clears the dot grid.
      paint();
      settle();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [paint, settle]);

  // The dot grid is drawn by hand, so it has to be told when light and dark switch.
  useEffect(() => {
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      dotColor.current = null;
      paint();
    };
    scheme.addEventListener("change", onChange);
    return () => scheme.removeEventListener("change", onChange);
  }, [paint]);

  // Wheel and pinch. Registered by hand because React's wheel listener is
  // passive and could not stop the page from scrolling or zooming itself.
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const scale = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? PIXELS_PER_LINE : 1;
      const bounds = element.getBoundingClientRect();
      if (event.ctrlKey || event.metaKey) {
        // Trackpad pinch arrives as a wheel event with ctrlKey set.
        const anchor = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
        applyCamera(zoomAt(camera.current, anchor, wheelZoom(camera.current.zoom, event.deltaY * scale)));
        return;
      }
      let dx = event.deltaX * scale;
      let dy = event.deltaY * scale;
      if (event.shiftKey && dx === 0) [dx, dy] = [dy, 0];
      applyCamera(panBy(camera.current, -dx, -dy));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [applyCamera]);

  // Keyboard shortcuts and menu commands.
  useEffect(() => {
    const isTyping = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      (target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA");

    const onKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event.target)) return;
      if (event.code === "Space") {
        event.preventDefault();
        setSpaceHeld(true);
        return;
      }
      if (event.key === "Escape") {
        onSelect(null);
        return;
      }
      if (event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) {
        if (event.code === "Digit1") actionsRef.current.zoomToFit();
        else if (event.code === "Digit2") actionsRef.current.zoomToSelection();
        else if (event.code === "Digit0") actionsRef.current.zoomTo100();
        else return;
        event.preventDefault();
        return;
      }
      if (!event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const next = toolForKey(event.key);
        if (next) setTool(next);
      }
    };
    const releaseSpace = () => setSpaceHeld(false);
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") releaseSpace();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", releaseSpace);
    const stopMenu = window.matter.onMenuCommand((command) => {
      const run = actionsRef.current;
      if (command === "zoom-in") run.zoomIn();
      else if (command === "zoom-out") run.zoomOut();
      else if (command === "zoom-to-100") run.zoomTo100();
      else if (command === "zoom-to-fit") run.zoomToFit();
      else run.zoomToSelection();
    });
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", releaseSpace);
      stopMenu();
    };
  }, [onSelect]);

  useEffect(
    () => () => {
      cancelAnimationFrame(paintRequest.current);
      clearTimeout(settleTimer.current);
    },
    [],
  );

  // Which frames run. Recomputed here as well as on settle, so frames that
  // were just added, moved or removed are accounted for right away.
  const live = useMemo(
    () =>
      new Set(view ? selectLiveFrames(frames, visibleRect(view.camera, view.size), view.liveOrder) : []),
    [frames, view],
  );

  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(null), 6000);
    return () => clearTimeout(timer);
  }, [error]);

  // Panning: drag with the hand tool, hold Space and drag, or drag with the
  // middle mouse button. Handled in the capture phase so it wins over selecting
  // or dragging a frame.
  const handActive = tool === "hand" || spaceHeld;
  const onPointerDownCapture = (event: ReactPointerEvent<HTMLDivElement>) => {
    const wantsPan = event.button === 1 || (event.button === 0 && handActive);
    // Presses on the controls floating over the canvas are theirs, not a pan.
    if (!wantsPan || (event.target as Element).closest("[data-canvas-control]")) return;
    event.stopPropagation();
    event.preventDefault();
    pan.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
    setPanning(true);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const current = pan.current;
    if (!current || current.pointerId !== event.pointerId) return;
    applyCamera(panBy(camera.current, event.clientX - current.x, event.clientY - current.y));
    current.x = event.clientX;
    current.y = event.clientY;
  };

  const endPan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (pan.current?.pointerId !== event.pointerId) return;
    pan.current = null;
    setPanning(false);
  };

  let cursor = "default";
  if (panning) cursor = "grabbing";
  else if (handActive) cursor = "grab";

  const getZoom = useCallback(() => camera.current.zoom, []);

  const moveFrame = useCallback((id: string, x: number, y: number) => {
    const token = ++moveToken.current;
    setPending((current) => ({ ...current, [id]: { x, y, token } }));
    void window.matter.moveFrames([{ frameId: id, x, y }]).then((result) => {
      // Only clear this move. A newer move of the same frame may be on its way.
      setPending((current) => {
        if (current[id]?.token !== token) return current;
        const { [id]: _done, ...rest } = current;
        return rest;
      });
      setError(result.ok ? null : result.message);
    });
  }, []);

  const dragFrame = useCallback((id: string, x: number, y: number) => {
    const frame = placedRef.current.find((item) => item.id === id);
    if (!frame) return;
    // Line up with what the person can see, not with frames far off screen.
    const visible = visibleRect(camera.current, size.current);
    const others = placedRef.current.filter((item) => item.id !== id && intersects(item, visible));
    const snapped = snapMove(
      { x, y, width: frame.width, height: frame.height },
      others,
      SNAP_DISTANCE / camera.current.zoom,
    );
    const next = { id, ...snapped };
    dragRef.current = next;
    setDrag(next);
  }, []);

  const endDrag = useCallback(
    (id: string, commit: boolean) => {
      const current = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (!commit || current?.id !== id) return;
      const frame = placedRef.current.find((item) => item.id === id);
      // Dropping a frame back where it started is not a move. Nothing to save.
      if (frame && (frame.x !== current.x || frame.y !== current.y)) moveFrame(id, current.x, current.y);
    },
    [moveFrame],
  );

  return (
    <div
      ref={container}
      className="relative min-w-0 flex-1 touch-none overflow-hidden bg-canvas"
      style={{ cursor }}
      data-testid="canvas"
      onPointerDownCapture={onPointerDownCapture}
      onPointerDown={(event) => {
        if (event.button === 0) onSelect(null);
      }}
      onPointerMove={onPointerMove}
      onPointerUp={endPan}
      onPointerCancel={endPan}
      // Stops the middle button from starting the browser's own auto-scroll.
      onMouseDown={(event) => {
        if (event.button === 1) event.preventDefault();
      }}
    >
      <canvas ref={grid} className="pointer-events-none absolute inset-0 size-full" aria-hidden="true" />

      <div ref={world} className="canvas-world">
        {frames.map((frame) => (
          <FrameView
            key={frame.id}
            frame={frame}
            src={snapshot.frameServerOrigin + frame.path}
            live={live.has(frame.id)}
            selected={frame.id === selectedId}
            getZoom={getZoom}
            onSelect={onSelect}
            onDrag={dragFrame}
            onDragEnd={endDrag}
          />
        ))}
        {drag?.guides.map((guide) => (
          <div
            key={`${guide.axis}:${guide.position}`}
            className="guide"
            data-axis={guide.axis}
            style={
              guide.axis === "x"
                ? { left: guide.position, top: guide.start, height: guide.end - guide.start }
                : { top: guide.position, left: guide.start, width: guide.end - guide.start }
            }
          />
        ))}
      </div>

      {frames.length === 0 && <EmptyProject />}

      <ZoomMenu labelRef={zoomLabel} actions={actions} hasSelection={selectedId !== null} />
      <Toolbar tool={tool} onChange={setTool} />

      {error && (
        <div
          role="alert"
          className="absolute bottom-16 left-1/2 max-w-md -translate-x-1/2 select-text rounded-md border border-line bg-panel px-3 py-2 shadow-lg"
        >
          {error}
        </div>
      )}
    </div>
  );
}

const EXAMPLE_FRAMES_FILE = `import { App } from "../../src/App";

export const Desktop = {
  viewport: { width: 1280, height: 800 },
  render: () => <App />,
};`;

function EmptyProject() {
  return (
    <div className="absolute inset-0 flex items-center justify-center p-8">
      <div className="w-full max-w-md">
        <h2 className="text-[13px] font-semibold">No frames yet</h2>
        <p className="mt-1 text-muted">
          A frame is a screen or component Matter shows on the canvas. Add a file such as{" "}
          <code className="select-text font-mono text-[11px] text-fg">matter/frames/app.frames.tsx</code>:
        </p>
        <pre className="mt-3 select-text overflow-x-auto rounded-md border border-line bg-panel p-3 font-mono text-[11px] leading-[18px]">
          {EXAMPLE_FRAMES_FILE}
        </pre>
        <p className="mt-3 text-muted">It appears here as soon as you save.</p>
      </div>
    </div>
  );
}
