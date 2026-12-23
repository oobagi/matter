import { useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties } from "react";
import { PLAY_ATTRIBUTE } from "../../shared/bridge.ts";
import type { Theme } from "../../shared/config.ts";
import { rootOf } from "../../shared/tree.ts";
import { paintOrder } from "../app/items.ts";
import { keptTrees } from "../app/nesting.ts";
import { measure, set, useStore } from "../app/store.ts";
import { boardTheme, themeFinder } from "../app/themes.ts";
import { drawDotGrid } from "./dot-grid.ts";
import { attachGestures } from "./gestures.ts";
import { ItemView } from "./items.tsx";
import { Arrows, Overlay } from "./overlay.tsx";
import { WordEditor } from "./WordEditor.tsx";

/** The dots behind the board, painted again whenever the view moves. */
function Grid() {
  const ref = useRef<HTMLCanvasElement>(null);
  const camera = useStore((state) => state.camera);
  const viewport = useStore((state) => state.viewport);

  useLayoutEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context || viewport.w === 0 || viewport.h === 0) return;
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(viewport.w * ratio);
    const height = Math.round(viewport.h * ratio);
    // Setting the size clears the picture, so it is only set when it changes.
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    drawDotGrid(context, camera, viewport, ratio, getComputedStyle(canvas).getPropertyValue("--m-dot").trim() || "rgba(20, 20, 15, 0.2)");
  }, [camera, viewport]);

  return <canvas ref={ref} className="m-grid" aria-hidden="true" />;
}

const NO_THEMES: readonly Theme[] = [];

/** The board itself: the world of items, and the selection drawn over it. */
export function Canvas({ host }: { host: HTMLElement }) {
  const ref = useRef<HTMLDivElement>(null);
  const items = useStore((state) => state.items);
  const selection = useStore((state) => state.selection);
  const editing = useStore((state) => state.editing);
  const wording = useStore((state) => state.wording);
  const camera = useStore((state) => state.camera);
  const tool = useStore((state) => state.tool);
  const spaceHeld = useStore((state) => state.spaceHeld);
  const panning = useStore((state) => state.overlay.panning);
  const placing = useStore((state) => state.placing !== null);
  const details = useStore((state) => state.details !== null);
  const themes = useStore((state) => state.info?.themes) ?? NO_THEMES;
  const themeName = useStore((state) => state.theme);
  // What a section or frame holds goes by sizes read from the screen, so each item's theme is asked for again when one changes.
  useStore((state) => (themes.length > 0 ? state.measured : 0));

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

  // The page is told when the board is under Interact, so a linked component can show the pointer a link does.
  useEffect(() => {
    host.toggleAttribute(PLAY_ATTRIBUTE, tool === "interact");
    return () => host.removeAttribute(PLAY_ATTRIBUTE);
  }, [host, tool]);

  const chosen = useMemo(() => new Set(selection), [selection]);
  const ordered = useMemo(() => paintOrder(items), [items]);
  const held = useMemo(() => keptTrees(items), [items]);
  // Something held that is open for use opens all of what it is in: one tree is drawn together.
  // One whose words are being typed where they are is not in use: the typing is Matter's, over it.
  const inUse = useMemo(() => (editing === null || wording !== null ? null : rootOf(items, editing)), [items, editing, wording]);
  const themeOf = useMemo(() => themeFinder(items, themes, boardTheme(themes, themeName), measure), [items, themes, themeName]);

  const world = { transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.z})`, "--m-zoom": camera.z } as CSSProperties;
  // A sheet over the board takes the pointer for the tools that never touch an item. Interact has none: the components are what it is for.
  // While a component is being placed it takes every press, so nothing under the pointer lights up as if it would be picked.
  // Under a component's details the board is only looked at: a drag moves the view, and nothing on it takes a press.
  const capture = spaceHeld || tool === "hand" ? (panning ? "grabbing" : "grab") : placing ? "place" : details ? (panning ? "grabbing" : "look") : tool === "interact" ? (panning ? "grabbing" : undefined) : tool === "text" ? "text" : tool !== "select" ? "crosshair" : undefined;

  return (
    <div ref={ref} className="m-canvas" data-tool={tool}>
      <Grid />
      <div className="m-world" style={world}>
        {ordered.map((item) => (
          <ItemView key={item.id} item={item} selected={chosen.has(item.id)} editing={editing === item.id} using={inUse === item.id} host={host} theme={themeOf(item)} held={held.get(item.id)} />
        ))}
        <Arrows items={items} selection={chosen} />
        {editing !== null && wording !== null && <WordEditor key={`${editing} ${wording.control} ${wording.x} ${wording.y}`} id={editing} wording={wording} host={host} canvas={ref} />}
      </div>
      <Overlay />
      {capture && <div className="m-ui m-capture" data-cursor={capture} />}
    </div>
  );
}
