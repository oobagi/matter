import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { PLAY_ATTRIBUTE } from "../../shared/bridge.ts";
import type { Theme } from "../../shared/config.ts";
import { Image as ImageIcon } from "lucide-react";
import { DEFAULTS } from "../../shared/board.ts";
import { toWorld } from "../../shared/geometry.ts";
import { isPutTool } from "../app/actions.ts";
import { boxFinder, footprint, lockedIn, paintOrder, unseenIn } from "../app/items.ts";
import { keptTrees } from "../app/nesting.ts";
import { attachParts, redrawn } from "../app/parts.ts";
import { withPlayed } from "../app/play.ts";
import { previewed } from "../app/preview.ts";
import { measure, set, useStore } from "../app/store.ts";
import { boardTheme, themeFinder } from "../app/themes.ts";
import { drawDotGrid } from "./dot-grid.ts";
import { attachGestures } from "./gestures.ts";
import { ItemView, shapeLook, ShapeOutline } from "./items.tsx";
import { ArrowView, DraftArrow, Overlay } from "./overlay.tsx";
import { WordEditor } from "./WordEditor.tsx";
import { tellZoom } from "./zoom.ts";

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

/** Say on each thing drawn in the world how far forward it is painted. */
function stack(world: HTMLElement | null, depth: ReadonlyMap<string, number>): void {
  for (const child of world?.children ?? []) {
    if (!(child instanceof HTMLElement) || child.dataset.item === undefined) continue;
    const z = String(depth.get(child.dataset.item) ?? "");
    if (child.style.zIndex !== z) child.style.zIndex = z;
  }
}

/** Say on each thing drawn in the world whether it is locked: a press goes through what is, to whatever is behind it. */
function mark(world: HTMLElement | null, locked: ReadonlySet<string>): void {
  for (const child of world?.children ?? []) {
    // A connector says so itself: it is drawn in a layer of its own, which has no name.
    const id = child instanceof HTMLElement && child.classList.contains("m-item") ? child.dataset.item : undefined;
    if (id !== undefined) child.toggleAttribute("data-locked", locked.has(id));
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
  const zooming = useStore((state) => state.zooming);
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
  // Over something in a group a press picks the group, so the thing under the pointer shows no line of its own.
  const overGroup = useStore((state) => state.hovered !== null && state.items.some((item) => item.id === state.hovered && item.type === "group"));
  // What a section or frame holds goes by sizes read from the screen, so the order things are painted in, and each item's theme, are asked for again when one changes.
  useStore((state) => state.measured);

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
  // The order things are painted in is worked out once for the board as it stands, whoever asks, and is the same list until the board or a size changes.
  const ordered = paintOrder(items, measure);
  const lifted = useStore((state) => state.lifted);
  // How far forward each thing is painted, from 1 at the back. What is being dragged is over everything until it is let go: it changes hands only then.
  const depth = useMemo(() => {
    const order = lifted ? [...ordered.filter((item) => !lifted.has(item.id)), ...ordered.filter((item) => lifted.has(item.id))] : ordered;
    return new Map(order.map((item, index) => [item.id, index + 1]));
  }, [ordered, lifted]);
  // In the page everything stays in the order it was first drawn in, and says what it is painted over with a number.
  // An element that is moved in the page starts over: a screen under Preview loads again, a list scrolled in a component goes back to its top. So nothing is ever moved.
  const [seen] = useState(() => new Map<string, number>());
  // What is hidden is not drawn, and neither is what it holds. In a layout it is left out, so it takes no room there.
  const unseen = unseenIn(items, measure);
  const drawn = useMemo(() => (unseen.size === 0 ? shown : shown.filter((item) => !unseen.has(item.id))), [shown, unseen]);
  const locked = lockedIn(items, measure);
  const inPage = useMemo(() => {
    for (const id of depth.keys()) if (!seen.has(id)) seen.set(id, seen.size);
    return drawn.filter((item) => depth.has(item.id)).toSorted((a, b) => (seen.get(a.id) ?? 0) - (seen.get(b.id) ?? 0));
  }, [drawn, depth, seen]);
  // The number is put on what is drawn here, and not handed to each item, so a change of order draws none of them again.
  // oxlint-disable-next-line react/exhaustive-effect-dependencies -- a component that is run again is drawn again, and needs its number again.
  useLayoutEffect(() => stack(board.current, depth), [depth, runs]);
  // oxlint-disable-next-line react/exhaustive-effect-dependencies -- what is drawn again, or for the first time, is marked again.
  useLayoutEffect(() => mark(board.current, locked), [locked, runs, inPage]);
  const find = useMemo(() => boxFinder(items), [items]);
  const held = useMemo(() => keptTrees(drawn), [drawn]);
  // Preview shows one screen and nothing else. The rest stays as it is drawn, unseen, so going back to editing is at once.
  const only = useMemo(() => (tool === "interact" ? previewed({ items, preview }) : undefined), [tool, items, preview]);
  const themeOf = useMemo(() => themeFinder(items, themes, boardTheme(themes, themeName), measure), [items, themes, themeName]);

  // The zoom is not put on the board for everything to inherit: what is drawn by it is told, in the same turn as the board is scaled.
  useLayoutEffect(() => tellZoom(camera.z, board.current), [camera.z]);
  const world: CSSProperties = { transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.z})` };
  // A sheet over the board takes the pointer for the tools that never touch an item. Interact has none: the components are what it is for.
  // While a component is being placed it takes every press, so nothing under the pointer lights up as if it would be picked.
  // Under a component's details the board is only looked at: a drag moves the view, and nothing on it takes a press.
  const capture = spaceHeld || tool === "hand" ? (panning ? "grabbing" : "grab") : placing ? "place" : details ? (panning ? "grabbing" : "look") : tool === "interact" ? (panning ? "grabbing" : undefined) : tool === "text" ? "text" : tool !== "select" ? "crosshair" : undefined;

  return (
    <div ref={ref} className="m-canvas" data-tool={tool} data-over-group={overGroup || undefined} data-preview={tool !== "interact" ? undefined : only ? "true" : "board"} data-looking={looking || undefined} data-taken={taken || undefined}>
      <Grid />
      <div ref={board} className="m-world" data-zooming={zooming || undefined} style={world}>
        {inPage.map((item) =>
          item.type === "group" ? null : item.type === "arrow" ? (
            <ArrowView key={item.id} arrow={item} find={find} selected={chosen.has(item.id)} editing={editing === item.id} z={depth.get(item.id) ?? 0} locked={locked.has(item.id)} />
          ) : (
            <ItemView key={`${item.id} ${runs[item.id] ?? 0}`} item={item} selected={chosen.has(item.id)} editing={editing === item.id} previewed={only?.has(item.id) === true} host={host} theme={themeOf(item)} held={held.get(item.id)} />
          ),
        )}
        <DraftArrow find={find} />
        <Footprint />
        {editing !== null && wording !== null && <WordEditor key={`${editing} ${wording.control} ${wording.x} ${wording.y}`} id={editing} wording={wording} host={host} canvas={ref} />}
      </div>
      <Overlay />
      {capture && <div className="m-ui m-capture" data-cursor={capture} />}
    </div>
  );
}
