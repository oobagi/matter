import { useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties } from "react";
import { PLAY_ATTRIBUTE } from "../../shared/bridge.ts";
import type { Theme } from "../../shared/config.ts";
import { Image as ImageIcon } from "lucide-react";
import { DEFAULTS } from "../../shared/board.ts";
import { toWorld } from "../../shared/geometry.ts";
import { isPutTool } from "../app/actions.ts";
import { footprint, paintOrder } from "../app/items.ts";
import { keptTrees } from "../app/nesting.ts";
import { attachParts, redrawn } from "../app/parts.ts";
import { withPlayed } from "../app/play.ts";
import { previewed } from "../app/preview.ts";
import { measure, set, useStore } from "../app/store.ts";
import { boardTheme, themeFinder } from "../app/themes.ts";
import { drawDotGrid } from "./dot-grid.ts";
import { attachGestures } from "./gestures.ts";
import { ItemView, shapeLook, ShapeOutline } from "./items.tsx";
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

/**
 * What the tool that is picked would put down with a click, where it would
 * go: the thing itself at its usual size, faint, with its middle under the
 * pointer. It is there before the press, and gives way to the box a drag draws.
 */
function Footprint() {
  const tool = useStore((state) => state.tool);
  const pointer = useStore((state) => state.pointer);
  const camera = useStore((state) => state.camera);
  const drawing = useStore((state) => state.overlay.draft !== null);
  // A new note takes the color of the last one, so its footprint does too.
  const color = useStore((state) => state.items.findLast((item) => item.type === "note")?.color ?? DEFAULTS.note.color);
  const shape = useStore((state) => state.draw.shape);
  if (!pointer || drawing || !isPutTool(tool)) return null;
  const box = footprint(tool, toWorld(camera, pointer));
  const at = { left: box.x, top: box.y };
  const sized = { ...at, width: box.w, height: box.h };
  switch (tool) {
    case "note":
      return <div className="m-ui m-item m-note m-footprint" data-color={color} style={sized} />;
    case "shape": {
      const look = shapeLook({ shape }, box);
      return (
        <div className="m-ui m-item m-shape m-footprint" {...look} style={{ ...look.style, ...at }}>
          <ShapeOutline kind={shape} size={box} />
        </div>
      );
    }
    case "text":
      return (
        <div className="m-ui m-item m-text m-footprint" data-size={DEFAULTS.text.size} data-fixed="false" style={{ ...at, width: "max-content" }}>
          <div className="m-words">Text</div>
        </div>
      );
    case "image":
      return (
        <div className="m-ui m-item m-image m-footprint" data-empty="true" style={sized}>
          <ImageIcon size={20} strokeWidth={1.5} aria-hidden="true" className="m-image-mark" />
        </div>
      );
    case "section":
      return (
        <div className="m-ui m-item m-section m-footprint" data-color={DEFAULTS.section.color} style={sized}>
          <div className="m-title">Section</div>
        </div>
      );
  }
}

/** The board itself: the world of items, and the selection drawn over it. */
export function Canvas({ host }: { host: HTMLElement }) {
  const ref = useRef<HTMLDivElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const items = useStore((state) => state.items);
  const selection = useStore((state) => state.selection);
  const editing = useStore((state) => state.editing);
  const wording = useStore((state) => state.wording);
  const preview = useStore((state) => state.preview);
  const camera = useStore((state) => state.camera);
  const tool = useStore((state) => state.tool);
  const spaceHeld = useStore((state) => state.spaceHeld);
  const panning = useStore((state) => state.overlay.panning);
  const placing = useStore((state) => state.placing !== null);
  // Components dragged on the board, while something would take them: they step out of the way of the line that shows where.
  const taken = useStore((state) => state.dragging && state.overlay.taking);
  const details = useStore((state) => state.details !== null);
  const themes = useStore((state) => state.info?.themes) ?? NO_THEMES;
  const themeName = useStore((state) => state.theme);
  const played = useStore((state) => state.played);
  const runs = useStore((state) => state.runs);
  // A part of a component is selected or pointed at: its purple line is the only one the component shows.
  const looking = useStore((state) => state.part !== null || state.overPart !== null);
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

  // What the project's components draw is watched, so the parts read from it are read again when it changes.
  useEffect(() => (board.current ? attachParts(host, board.current) : undefined), [host]);
  // Nothing is read while the board is in use, so it is read once that ends.
  useEffect(() => {
    if (tool !== "interact") redrawn();
  }, [tool]);

  // The page is told when the board is under Interact, so a linked component can show the pointer a link does.
  useEffect(() => {
    host.toggleAttribute(PLAY_ATTRIBUTE, tool === "interact");
    return () => host.removeAttribute(PLAY_ATTRIBUTE);
  }, [host, tool]);

  const chosen = useMemo(() => new Set(selection), [selection]);
  // Under Interact the components are shown with what they said while they were used, which is kept beside the board and not on it.
  const shown = useMemo(() => withPlayed(items, played), [items, played]);
  const ordered = useMemo(() => paintOrder(shown), [shown]);
  const held = useMemo(() => keptTrees(shown), [shown]);
  // Preview shows one screen and nothing else. The rest stays as it is drawn, unseen, so going back to editing is at once.
  const only = useMemo(() => (tool === "interact" ? previewed({ items, preview }) : undefined), [tool, items, preview]);
  const themeOf = useMemo(() => themeFinder(items, themes, boardTheme(themes, themeName), measure), [items, themes, themeName]);

  const world = { transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.z})`, "--m-zoom": camera.z } as CSSProperties;
  // A sheet over the board takes the pointer for the tools that never touch an item. Interact has none: the components are what it is for.
  // While a component is being placed it takes every press, so nothing under the pointer lights up as if it would be picked.
  // Under a component's details the board is only looked at: a drag moves the view, and nothing on it takes a press.
  const capture = spaceHeld || tool === "hand" ? (panning ? "grabbing" : "grab") : placing ? "place" : details ? (panning ? "grabbing" : "look") : tool === "interact" ? (panning ? "grabbing" : undefined) : tool === "text" ? "text" : tool !== "select" ? "crosshair" : undefined;

  return (
    <div ref={ref} className="m-canvas" data-tool={tool} data-preview={tool !== "interact" ? undefined : only ? "true" : "board"} data-looking={looking || undefined} data-taken={taken || undefined}>
      <Grid />
      <div ref={board} className="m-world" style={world}>
        {ordered.map((item) => (
          <ItemView key={`${item.id} ${runs[item.id] ?? 0}`} item={item} selected={chosen.has(item.id)} editing={editing === item.id} previewed={only?.has(item.id) === true} host={host} theme={themeOf(item)} held={held.get(item.id)} />
        ))}
        <Arrows items={items} selection={chosen} editing={editing} />
        <Footprint />
        {editing !== null && wording !== null && <WordEditor key={`${editing} ${wording.control} ${wording.x} ${wording.y}`} id={editing} wording={wording} host={host} canvas={ref} />}
      </div>
      <Overlay />
      {capture && <div className="m-ui m-capture" data-cursor={capture} />}
    </div>
  );
}
