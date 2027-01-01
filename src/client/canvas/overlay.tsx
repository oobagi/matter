import { memo, useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Lock } from "lucide-react";
import { DASHES, fitDashes, headPath } from "../../shared/arrow-look.ts";
import { DEFAULTS, endItem, isBox, itemsById, SIDES, type ArrowItem, type BoxItem, type Item, type Side } from "../../shared/board.ts";
import { definitionsById, type DefinitionInfo } from "../../shared/definitions.ts";
import type { Layout } from "../../shared/layout.ts";
import { words as plainWords } from "../../shared/words.ts";
import { pointAlong, type Route, type Run } from "../../shared/connector.ts";
import { rectToScreen, toScreen, union, type Camera, type Handle, type Rect, type Size } from "../../shared/geometry.ts";
import { groupIn, membersOf } from "../../shared/groups.ts";
import { sideMiddle } from "../../shared/shapes.ts";
import type { Part } from "../../shared/bridge.ts";
import { partAt } from "../../shared/parts.ts";
import type { GapGuide, Guide } from "../../shared/snapping.ts";
import { childrenOf, isHeld } from "../../shared/tree.ts";
import { patchItems } from "../app/actions.ts";
import { isContainer, layoutFor, screenBody } from "../app/layout.ts";
import { layerName } from "../app/layers.ts";
import { partName, partsOf, selectedPart } from "../app/parts.ts";
import { ARROW_GAP, arrowRoute, ATTACHES, boundsOf, boundsOfLine, boxFinder, endsKeeper, handlesFor, hasPlace, lockedIn, routeBetween, unseenIn, type Drawn, type FindBox } from "../app/items.ts";
import { useSizeDrag } from "../app/size.ts";
import { measure, reportSize, useStore } from "../app/store.ts";
import { Words } from "./items.tsx";
import { Sizers } from "./Sizers.tsx";

function boxStyle(rect: Rect) {
  return { left: rect.x, top: rect.y, width: rect.w, height: rect.h };
}

/** How far the line around a group stands clear of what is in it, at any zoom. */
const GROUP_CLEAR = 4;
/** How much room the name of a screen takes over it, at any zoom. The line around a group goes clear of that too. */
const NAME_ROOM = 22;
const CORNERS: readonly Handle[] = ["nw", "ne", "se", "sw"];

/** Where the line around a group is on screen: clear of everything in it, a group in it counted by its own line. Nothing, for a group with nothing to show. */
function groupRect(items: readonly Item[], id: string, camera: Camera, find: FindBox): Rect | undefined {
  const around = union(
    membersOf(items, id).flatMap((member): Rect[] => {
      if (member.type === "group") {
        const inner = groupRect(items, member.id, camera, find);
        return inner ? [inner] : [];
      }
      if (member.type === "arrow") {
        const line = arrowRoute(member, find, measure);
        return line ? [rectToScreen(camera, boundsOfLine(line))] : [];
      }
      const rect = rectToScreen(camera, boundsOf(member, measure));
      return [member.type === "frame" ? { x: rect.x, y: rect.y - NAME_ROOM, w: rect.w, h: rect.h + NAME_ROOM } : rect];
    }),
  );
  return around && { x: around.x - GROUP_CLEAR, y: around.y - GROUP_CLEAR, w: around.w + GROUP_CLEAR * 2, h: around.h + GROUP_CLEAR * 2 };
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

/** What stands in for the words of an arrow while there are none yet. */
const LABEL_PLACEHOLDER = "Label";
/** How far around a line its cut is drawn: past what is drawn at its ends, and the band under it when it is selected. */
const CUT_MARGIN = 64;

type Look = Drawn & Partial<Pick<ArrowItem, "color" | "dashed">>;

/** The box a line is cut away in, for the words on it. */
function Cut({ id, line, hole }: { id: string; line: Route; hole: Rect }) {
  const xs = line.flat.map((point) => point.x);
  const ys = line.flat.map((point) => point.y);
  const x = Math.min(...xs, hole.x) - CUT_MARGIN;
  const y = Math.min(...ys, hole.y) - CUT_MARGIN;
  const w = Math.max(...xs, hole.x + hole.w) + CUT_MARGIN - x;
  const h = Math.max(...ys, hole.y + hole.h) + CUT_MARGIN - y;
  return (
    <mask id={id} maskUnits="userSpaceOnUse" x={x} y={y} width={w} height={h}>
      <rect x={x} y={y} width={w} height={h} fill="#fff" />
      <rect x={hole.x} y={hole.y} width={hole.w} height={hole.h} fill="#000" />
    </mask>
  );
}

/** One arrow: what takes the press for it, the band that says it is selected, its line, and what is drawn at each end. `hole` is where its words are. */
function ArrowLine({ id, arrow, line, selected = false, hole }: { id?: string; arrow: Look; line: Route; selected?: boolean; hole?: Rect | undefined }) {
  const cutId = `m-cut-${useId().replace(/[^\w-]/g, "")}`;
  const thickness = arrow.thickness ?? "regular";
  const dashes = arrow.dashed ? fitDashes(line.length, DASHES[thickness]).join(" ") : undefined;
  const heads = [headPath(arrow.fromHead ?? DEFAULTS.arrow.fromHead, line.start, line.startAngle, thickness), headPath(arrow.toHead ?? DEFAULTS.arrow.toHead, line.end, line.endAngle, thickness)];
  const cut = hole ? `url(#${cutId})` : undefined;
  return (
    <g className="m-arrow" data-item={id} data-part={id ? "arrow" : undefined} data-stroke={arrow.color ?? "ink"} data-weight={thickness} data-selected={selected}>
      {hole && <Cut id={cutId} line={line} hole={hole} />}
      {id && <path className="m-arrow-hit" d={line.d} />}
      {id && <path className="m-arrow-band" d={line.d} mask={cut} />}
      <g mask={cut}>
        <path className="m-arrow-line" d={line.d} strokeDasharray={dashes} />
        {/* An open arrow is two strokes of the line itself, and never dashed. The rest are filled. */}
        {heads.map((head, index) => head && <path key={index === 0 ? "from" : "to"} className={head.filled ? "m-arrow-head" : "m-arrow-line"} d={head.d} />)}
      </g>
    </g>
  );
}

/** The words on an arrow, on its line. They are typed where they are, and say how much room they take, so the line can be cut away behind them. */
function ArrowLabel({ arrow, line, editing, z, locked, onSize }: { arrow: ArrowItem; line: Route; editing: boolean; z: number; locked: boolean; onSize: (id: string, size: Size | undefined) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const { at } = pointAlong(line.flat, arrow.labelAt ?? 0.5);
  const id = arrow.id;
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const report = () => onSize(id, { w: element.offsetWidth, h: element.offsetHeight });
    const observer = new ResizeObserver(report);
    observer.observe(element);
    report();
    return () => {
      observer.disconnect();
      onSize(id, undefined);
    };
  }, [id, onSize]);
  return (
    <div ref={ref} className="m-ui m-arrow-label" data-item={id} data-part="tag" data-locked={locked ? "" : undefined} style={{ left: at.x, top: at.y, zIndex: z }}>
      <Words id={id} text={arrow.label ?? ""} editing={editing} placeholder={LABEL_PLACEHOLDER} onChange={(label) => patchItems([id], (item) => (item.type === "arrow" ? { ...item, label } : item), `label:${id}`)} />
    </div>
  );
}

/** Where on the board the words of an arrow are, as the box they fill. */
export function labelBox(arrow: ArrowItem, line: Route, size: Size): Rect {
  const { at } = pointAlong(line.flat, arrow.labelAt ?? 0.5);
  return { x: at.x - size.w / 2, y: at.y - size.h / 2, w: size.w, h: size.h };
}

/**
 * One connector, drawn in the world so it zooms with what it joins, at its
 * own place among the rest: over what is behind it and under what is in
 * front, which `z` says. It asks for its ends itself, and is drawn again
 * only when one of them is somewhere else.
 */
export const ArrowView = memo(function ArrowView({ arrow, selected, editing, z, locked = false }: { arrow: ArrowItem; selected: boolean; editing: boolean; z: number; locked?: boolean }) {
  const [endsOf] = useState(endsKeeper);
  const ends = useStore((state) => endsOf(arrow, state.items, state.measured, measure));
  // How much room its words take, known as soon as they are laid out, so the line is never seen running through them.
  const [size, setSize] = useState<Size | undefined>(undefined);
  const onSize = useCallback((id: string, next: Size | undefined) => {
    reportSize(id, next);
    setSize((before) => (next && before?.w === next.w && before.h === next.h ? before : next));
  }, []);
  const line = useMemo(() => routeBetween(arrow, ends), [arrow, ends]);
  if (!line) return null;
  const worded = arrow.label !== undefined || editing;
  return (
    <>
      <svg className="m-arrows" aria-hidden="true" data-locked={locked ? "" : undefined} style={{ zIndex: z }}>
        <ArrowLine id={arrow.id} arrow={arrow} line={line} selected={selected} hole={worded && size ? labelBox(arrow, line, size) : undefined} />
      </svg>
      {worded && <ArrowLabel arrow={arrow} line={line} editing={editing} z={z} locked={locked} onSize={onSize} />}
    </>
  );
});

/** The connector being drawn, over everything. */
export function DraftArrow({ find }: { find: FindBox }) {
  useStore((state) => state.measured);
  const draft = useStore((state) => state.overlay.arrow);
  const line = draft ? arrowRoute(draft, find, measure) : undefined;
  if (!draft || !line) return null;
  return (
    <svg className="m-arrows" data-draft="true" aria-hidden="true">
      <ArrowLine arrow={draft} line={line} />
    </svg>
  );
}

/** How far outside each side of what is selected the dot an arrow is drawn from sits, on screen: clear of the corner dots, and of the name over a component and the size under it. */
const DOT_OFFSET = 18;
const DOT_OVER_NAME = 36;
const DOT_UNDER_SIZE = 40;
const DOT_ICONS = { top: ArrowUp, right: ArrowRight, bottom: ArrowDown, left: ArrowLeft } as const;

function dotStyle(box: Rect, side: Side, item: BoxItem, sized: boolean) {
  const midX = box.x + box.w / 2;
  const midY = box.y + box.h / 2;
  switch (side) {
    case "top":
      return { left: midX, top: box.y - (item.type === "component" ? DOT_OVER_NAME : DOT_OFFSET) };
    case "bottom":
      return { left: midX, top: box.y + box.h + (sized ? DOT_UNDER_SIZE : DOT_OFFSET) };
    case "left":
      return { left: box.x - DOT_OFFSET, top: midY };
    case "right":
      return { left: box.x + box.w + DOT_OFFSET, top: midY };
  }
}

/** How long a stretch of an elbow must be, on screen, to show the bar it is moved by, and how much of one must be left clear beside the words on it. */
const BEND_ROOM = 48;
const BEND_BESIDE = 34;
/** How far past the point of a line the dot at its end sits, on screen, so it never covers what is drawn there. */
const END_PAST = 8;

/** Where the bar that moves a stretch of an elbow goes, on screen: its middle, or the middle of the longer part beside the words on it. Nothing when there is no room. */
function bendAt(camera: Camera, run: Run, words: Rect | undefined): { x: number; y: number } | undefined {
  const length = run.length * camera.z;
  if (length < BEND_ROOM) return undefined;
  const middle = toScreen(camera, run.at);
  if (!words) return middle;
  // A run that goes up and down lies along y, and one that goes across along x.
  const along = run.axis === "x" ? "y" : "x";
  const across = run.axis;
  const size = along === "x" ? "w" : "h";
  const thick = across === "x" ? "w" : "h";
  const box = rectToScreen(camera, words);
  if (middle[across] < box[across] || middle[across] > box[across] + box[thick]) return middle;
  const from = middle[along] - length / 2;
  const to = middle[along] + length / 2;
  if (box[along] >= to || box[along] + box[size] <= from) return middle;
  const before = box[along] - from;
  const after = to - (box[along] + box[size]);
  if (Math.max(before, after) < BEND_BESIDE) return undefined;
  return { ...middle, [along]: before >= after ? from + before / 2 : to - after / 2 };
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

/** How much of the window a name tag needs over what it names. With less, it goes inside the corner. */
const TAG_ROOM = 20;

/** A part of a component: the purple line of what is only looked at, and its name on the corner. The one selected has a lock before its name. */
function PartMark({ look, part, camera }: { look: "part" | "over"; part: Part; camera: Camera }) {
  if (!part.box) return null;
  const rect = rectToScreen(camera, part.box);
  return (
    <>
      <span className="m-outline" data-look={look} style={boxStyle(rect)} />
      <span className="m-drop-name" data-look={look} data-inside={rect.y < TAG_ROOM || undefined} style={{ left: rect.x, top: rect.y }}>
        {look === "part" && <Lock size={10} strokeWidth={2} aria-hidden="true" />}
        {partName(part)}
      </span>
    </>
  );
}

/**
 * What the thing that would take a dragged component goes by. A screen by
 * its name, also where it is the row or column filling it that takes the
 * component. A row or column by that word. Any other component by its name,
 * with the slot where it has more than one: "Card, Footer".
 */
function takerName(items: readonly Item[], id: string, slot: string | null, definitions: readonly DefinitionInfo[], layout: Layout | undefined): string | undefined {
  const byId = itemsById(items);
  const item = byId.get(id);
  if (!item) return undefined;
  const holder = isHeld(item) ? byId.get(item.parent) : undefined;
  if (holder?.type === "frame" && screenBody(items, holder, layout) === id) return holder.title;
  const name = layerName(item, definitions, items, layout);
  const slots = item.type === "component" ? (definitionsById(definitions).get(item.component)?.slots ?? []) : [];
  const into = slot ?? slots[0];
  return slots.length > 1 && into !== undefined ? `${name}, ${into === "children" ? "Main" : plainWords(into)}` : name;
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
  const dragging = useStore((state) => state.dragging);
  const offering = useStore((state) => state.offer !== null);
  const layout = useStore(layoutFor);
  const definitions = useStore((state) => state.runtime.definitions);
  // While an edge between two things is dragged, the line is around the one being sized, and what is selected shows nothing of its own.
  const sizing = useSizeDrag() !== null;
  const part = useStore((state) => state.part);
  const overPart = useStore((state) => state.overPart);
  useStore((state) => state.measured);
  // The parts are read from what the project drew, so they are read again when that changes.
  useStore((state) => state.drawn);

  const find = boxFinder(items);
  const screenBox = (item: BoxItem) => rectToScreen(camera, boundsOf(item, measure));
  // While a component is being placed, the line around it is the only one: it is what will be selected next.
  // Something held that has not been drawn has no box to put a line around.
  // What is hidden is not on the board, so it has no line there either, though it is selected in the list.
  const unseen = unseenIn(items, measure);
  const picked = useMemo(() => new Set(selection), [selection]);
  const chosen = placing || sizing ? [] : items.filter((item): item is BoxItem => isBox(item) && picked.has(item.id) && !unseen.has(item.id) && hasPlace(item, measure));
  const rects = chosen.map(screenBox);
  // A selected group has one line around it all, and what is in it has none of its own.
  const groups =
    placing || sizing
      ? []
      : items.flatMap((item) => {
          const rect = item.type === "group" && picked.has(item.id) && !unseen.has(item.id) ? groupRect(items, item.id, camera, find) : undefined;
          return rect ? [{ id: item.id, rect }] : [];
        });
  const several = chosen.length + groups.length > 1;
  const group = union([...rects, ...groups.map((entry) => entry.rect)]);
  // The group the person is in shows its edge, around whatever in it is selected.
  const inside = placing || sizing ? undefined : groupIn(items, selection);
  const edge = inside === undefined ? undefined : groupRect(items, inside, camera, find);
  // While something would take what is dragged, the grips, the size and the name tag give way to the marks that show where it goes.
  const taking = overlay.taking;
  // A part of a component is looked at and never changed: the component around it has a dashed purple line, and nothing to drag.
  const looking = placing || sizing ? undefined : selectedPart({ selection, part });
  const looked = looking ? partAt(partsOf(looking.item), looking.path) : undefined;
  const pointedPart = overPart && !placing && !dragging && !(looking?.item === overPart.item && looking.path.length === overPart.path.length && looking.path.every((index, level) => index === overPart.path[level])) ? partAt(partsOf(overPart.item), overPart.path) : undefined;
  // What is locked is not moved or sized on the board: selected in the list, it has its line and nothing to drag.
  const locked = lockedIn(items, measure);
  const fixed = selection.some((id) => locked.has(id));
  const quiet = editing !== null || tool !== "select" || looking !== undefined || fixed;
  const handles = quiet || taking ? [] : groups.length > 0 ? (chosen.some(isHeld) ? [] : CORNERS) : handlesFor(chosen);
  const withCorners = handles.some((handle) => handle.length === 2);
  // A size is worth reading on things that are sized by hand: not on a note, a shape or a line of text.
  const sized = !quiet && !taking && groups.length === 0 && chosen.length > 0 && chosen.every((item) => item.type !== "note" && item.type !== "text" && item.type !== "shape" && !isHeld(item)) ? union(chosen.map((item) => boundsOf(item, measure))) : undefined;

  // One arrow chosen on its own shows its two ends, to be dragged somewhere else, and the stretches of it that can be moved.
  const only = selection.length === 1 && !placing ? items.find((item): item is ArrowItem => item.type === "arrow" && item.id === selection[0]) : undefined;
  const ends = only && !quiet ? arrowRoute(only, find, measure) : undefined;
  const words = only?.label !== undefined && ends ? measure(only.id) : undefined;
  // One thing chosen on its own that an arrow can attach to shows a dot outside each side, to draw one from. The one an arrow is being drawn out of stays, pressed.
  // Not what something else holds: around it are its neighbors in the page, and a dot there would lie on one of them and take its presses.
  const drawing = overlay.arrow && typeof overlay.arrow.from === "object" && "side" in overlay.arrow.from ? overlay.arrow.from : undefined;
  const source = chosen.length === 1 && selection.length === 1 && !quiet && !taking && !dragging && !offering && ATTACHES.has((chosen[0] as BoxItem).type) && !isHeld(chosen[0] as BoxItem) ? (chosen[0] as BoxItem) : undefined;
  // The item an arrow end is over, with the middle of each side marked to attach to.
  const aimed = overlay.sides ? find(overlay.sides.id) : undefined;
  const aimedBox = aimed && hasPlace(aimed, measure) ? boundsOf(aimed, measure) : undefined;
  const targets = overlay.targets.flatMap((id) => {
    const item = find(id);
    return item && hasPlace(item, measure) ? [{ id, rect: screenBox(item) }] : [];
  });
  // What would take a dragged component has its name on its corner.
  const taken = taking ? targets[0] : undefined;
  const taker = taken ? takerName(items, taken.id, overlay.slot, definitions, layout) : undefined;
  // Where a dragged component would go among what is there: a line across, or down, between its neighbors.
  const line = overlay.drop ? rectToScreen(camera, overlay.drop) : undefined;
  // One container chosen on its own shows what it lays out: a dashed line around each thing straight in it, which shows its gap and its padding too.
  // A screen's layout is its own, so a screen shows what the row or column that fills it lays out.
  const only1 = chosen.length === 1 && selection.length === 1 && !dragging && !taking && !looking ? chosen[0] : undefined;
  const lays = only1 === undefined ? undefined : isContainer(only1, layout) ? only1.id : screenBody(items, only1, layout);
  const laid = lays === undefined ? [] : childrenOf(items, lays).filter((item) => hasPlace(item, measure));
  // The thing the pointer is over in the Layers list, unless it is already marked as selected.
  const over = hovered !== null && !selection.includes(hovered) ? find(hovered) : undefined;
  const pointed = over && hasPlace(over, measure) ? over : undefined;
  // A group the pointer is over, there or on the board, when a press would pick it.
  const pointedGroup = hovered !== null && !picked.has(hovered) && itemsById(items).get(hovered)?.type === "group" ? groupRect(items, hovered, camera, find) : undefined;

  // Preview draws no line, tag or grip of any kind: what is shown is the screen as the app would show it.
  if (tool === "interact") return null;

  return (
    <div className="m-ui m-overlay" data-taking={taking || undefined}>
      {laid.map((item) => (
        <span key={item.id} className="m-outline" data-part="held" style={boxStyle(screenBox(item))} />
      ))}
      {rects.map((rect, index) => (
        <span key={chosen[index]?.id} className="m-outline" data-quiet={several} data-look={looking ? "around" : undefined} data-lifts={chosen[index]?.type === "component" || undefined} style={boxStyle(rect)} />
      ))}
      {edge && <span className="m-outline" data-part="group" data-inside="true" style={boxStyle(edge)} />}
      {groups.map((entry) => (
        <span key={entry.id} className="m-outline" data-part="group" data-quiet={several} style={boxStyle(entry.rect)} />
      ))}
      {pointedPart && <PartMark look="over" part={pointedPart} camera={camera} />}
      {looked && <PartMark look="part" part={looked} camera={camera} />}
      {group && several && <span className="m-outline" data-lifts={(groups.length === 0 && chosen.every((item) => item.type === "component")) || undefined} style={boxStyle(group)} />}
      {pointed && <span className="m-outline" data-pointed="true" data-kind={pointed.type} style={boxStyle(screenBox(pointed))} />}
      {pointedGroup && <span className="m-outline" data-part="group" data-pointed="true" style={boxStyle(pointedGroup)} />}
      {targets.map((target) => (
        <span key={target.id} className="m-outline" data-target={taking ? "drop" : "true"} style={boxStyle(target.rect)} />
      ))}
      {taker && taken && (
        <span className="m-drop-name" data-inside={taken.rect.y < TAG_ROOM || undefined} style={{ left: taken.rect.x, top: taken.rect.y }}>
          {taker}
        </span>
      )}
      {line && <span className="m-drop-line" data-axis={line.w === 0 ? "x" : "y"} style={lineStyle(line, targets[0]?.rect ?? line)} />}
      {overlay.guides.map((guide) => (
        <span key={`${guide.axis}:${guide.position}`} className="m-guide" data-axis={guide.axis} style={guideStyle(camera, guide)} />
      ))}
      {overlay.gaps.map((gap) => (
        <span key={`${gap.axis}:${gap.start}:${gap.end}`} className="m-gap" data-axis={gap.axis} style={gapStyle(camera, gap)} />
      ))}
      <Sizers />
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
      {source &&
        group &&
        SIDES.map((side) => {
          const Icon = DOT_ICONS[side];
          // While an arrow is drawn out of one, the others give way to it.
          if (drawing && (drawing.item !== source.id || drawing.side !== side)) return null;
          return (
            <span key={side} className="m-side-dot" data-dot={side} data-pressed={drawing ? "true" : undefined} style={dotStyle(group, side, source, sized !== undefined)}>
              <Icon size={14} strokeWidth={2} aria-hidden="true" />
            </span>
          );
        })}
      {aimed &&
        aimedBox &&
        SIDES.map((side) => {
          const at = toScreen(camera, sideMiddle(aimedBox, side, aimed.type === "shape" ? aimed.shape : undefined));
          return <span key={side} className="m-side-mark" data-on={overlay.sides?.side === side} style={{ left: at.x, top: at.y }} />;
        })}
      {ends &&
        only &&
        !dragging &&
        ends.runs.map((run, index) => {
          const at = bendAt(camera, run, words && labelBox(only, ends, words));
          // The bar lies along the stretch it moves: `data-run` is the way it moves, and `data-axis` the way it lies.
          return at && <span key={`${run.axis}:${index}`} className="m-bend" data-run={run.axis} data-axis={run.axis === "x" ? "y" : "x"} style={{ left: at.x, top: at.y }} />;
        })}
      {ends &&
        only &&
        (["from", "to"] as const).map((end) => {
          const attached = endItem(only[end]) !== undefined;
          const tip = toScreen(camera, end === "from" ? ends.start : ends.end);
          const angle = end === "from" ? ends.startAngle : ends.endAngle;
          // On the outline it is attached to, or a little past the point of an end left on the board.
          const past = attached ? Math.min(ARROW_GAP * camera.z, END_PAST) : END_PAST;
          return <span key={end} className="m-end" data-end={end} data-attached={attached} style={{ left: tip.x + Math.cos(angle) * past, top: tip.y + Math.sin(angle) * past }} />;
        })}
      {overlay.marquee && <span className="m-marquee" style={boxStyle(overlay.marquee)} />}
      {overlay.draft && <span className="m-draft" data-landing={tool === "select" || undefined} style={boxStyle(rectToScreen(camera, overlay.draft))} />}
    </div>
  );
}
