import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import { paintOrder } from "../app/items.ts";
import { set, useStore } from "../app/store.ts";
import { attachGestures } from "./gestures.ts";
import { ItemView } from "./items.tsx";
import { Arrows, Overlay } from "./overlay.tsx";

const GRID = 24;

/** The board itself: the world of items, and the selection drawn over it. */
export function Canvas({ host }: { host: HTMLElement }) {
  const ref = useRef<HTMLDivElement>(null);
  const items = useStore((state) => state.items);
  const selection = useStore((state) => state.selection);
  const editing = useStore((state) => state.editing);
  const camera = useStore((state) => state.camera);
  const tool = useStore((state) => state.tool);
  const spaceHeld = useStore((state) => state.spaceHeld);
  const panning = useStore((state) => state.overlay.panning);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => set({ viewport: { w: canvas.clientWidth, h: canvas.clientHeight } }));
    observer.observe(canvas);
    set({ viewport: { w: canvas.clientWidth, h: canvas.clientHeight } });
    const detach = attachGestures(canvas);
    return () => {
      observer.disconnect();
      detach();
    };
  }, []);

  const chosen = useMemo(() => new Set(selection), [selection]);
  const ordered = useMemo(() => paintOrder(items), [items]);

  // The dots thin out as the board zooms out, and go once they would be noise.
  const step = GRID * camera.z * (camera.z < 0.5 ? 4 : 1);
  const grid = { "--m-grid": `${step}px`, "--m-grid-x": `${camera.x}px`, "--m-grid-y": `${camera.y}px` } as CSSProperties;
  const world = { transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.z})`, "--m-zoom": camera.z } as CSSProperties;
  const capture = spaceHeld || tool === "hand" ? (panning ? "grabbing" : "grab") : tool === "text" ? "text" : tool !== "select" ? "crosshair" : undefined;

  return (
    <div ref={ref} className="m-canvas" data-tool={tool} data-dots={camera.z >= 0.2} style={grid}>
      <div className="m-world" style={world}>
        {ordered.map((item) => (
          <ItemView key={item.id} item={item} selected={chosen.has(item.id)} editing={editing === item.id} host={host} />
        ))}
        <Arrows items={items} selection={chosen} />
      </div>
      <Overlay />
      {capture && <div className="m-ui m-capture" data-cursor={capture} />}
    </div>
  );
}
