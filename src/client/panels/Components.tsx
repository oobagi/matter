import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { Search } from "lucide-react";
import type { InstanceHandle } from "../../shared/bridge.ts";
import type { Theme } from "../../shared/config.ts";
import { firstState, startSize, type DefinitionInfo } from "../../shared/definitions.ts";
import { fitScale } from "../../shared/geometry.ts";
import type { Direction } from "../../shared/layout.ts";
import { isMenuPress } from "../../shared/platform.ts";
import { openDetails } from "../app/details.ts";
import { layoutFor } from "../app/layout.ts";
import { addByTap, addToBoard, openMenu } from "../app/menu.ts";
import { pageStyle, type PageStyle } from "../app/page-style.ts";
import { usePaint } from "../app/page-theme.ts";
import { cancelPlacing, DRAG_THRESHOLD, dropPlacing, startPlacing, type Look } from "../app/place.ts";
import { getRuntime, whenRuntime } from "../app/runtime.ts";
import { foldOf, isNarrow } from "../app/sidebar.ts";
import { FILL_WIDTH, fillsWidth, INSTANCE_LAYOUT, knownToFill, rememberFill } from "../app/sizing.ts";
import { useStore } from "../app/store.ts";
import { currentBoardTheme } from "../app/themes.ts";
import { EmptyState, PanelBar, PanelSection, Scroll, TextField, Tile, Tiles } from "../ui/index.ts";

/** Room kept clear around a component in its tile, in pixels. */
const PICTURE_PADDING = 8;
/** How far a component is shrunk to show all of it. Past this it is a smudge. */
const SMALLEST_WHOLE = 0.34;
/** One that would be a smudge is shown at this scale instead, from its top left. It is the larger of the two, so a picture never loses only a sliver. */
const CROPPED_SCALE = 0.4;
/** A component wider than this gets a whole row. */
const WIDE_FROM = 200;

/** The state a component starts in, and the size that state asks for: what its tile shows, and what a drag from it puts on the board. */
function firstLook(definition: DefinitionInfo): { state: string | undefined; width: number | undefined; height: number | undefined } {
  const state = firstState(definition);
  const { width, height } = startSize(definition, state);
  return { state, width, height };
}

/**
 * Whether a component gets a whole row. It goes by the widths written in the
 * definition, which are known before anything is drawn, so no tile changes
 * size once it is. With no width of its own, one whose every state is wide counts.
 */
function isWide(definition: DefinitionInfo): boolean {
  const width = firstLook(definition).width ?? Math.min(...definition.states.map((state) => state.width ?? 0));
  return Number.isFinite(width) && width > WIDE_FROM;
}

/** How a picture shows its component: how far it is shrunk, and which sides run out of the picture. */
interface Fit {
  scale: number;
  cropX: boolean;
  cropY: boolean;
}

/** Centered, or where it runs out of the picture, set against the left or the top. */
function fitStyle({ scale, cropX, cropY }: Fit): CSSProperties {
  return {
    scale: String(scale),
    left: cropX ? PICTURE_PADDING : "50%",
    top: cropY ? PICTURE_PADDING : "50%",
    translate: `${cropX ? "0" : "-50%"} ${cropY ? "0" : "-50%"}`,
    transformOrigin: `${cropX ? "left" : "center"} ${cropY ? "top" : "center"}`,
  };
}

interface PictureProps {
  definition: DefinitionInfo;
  host: HTMLElement;
  page: PageStyle;
  /** The board's theme, which the tiles are shown in too. */
  theme: Theme | undefined;
}

/**
 * The component itself, running, shrunk to its tile. It is drawn the way
 * one on the canvas is: by the project's React, into an element in the page,
 * shown here through a slot. It is never in use, so it is always `inert`.
 */
function Picture({ definition, host, page, theme }: PictureProps) {
  const stage = useRef<HTMLSpanElement>(null);
  const instance = useRef<HTMLDivElement>(undefined);
  const handle = useRef<InstanceHandle>(undefined);
  const [seen, setSeen] = useState(false);
  const [fit, setFit] = useState<Fit>();
  const slot = `matter-tile-${definition.id}`;
  const { state, width, height } = firstLook(definition);
  const props = useMemo(() => ({ component: definition.id, where: "tile" as const, ...(state === undefined ? {} : { state }), ...(theme ? { theme } : {}) }), [definition.id, state, theme]);
  const latest = useRef(props);
  useLayoutEffect(() => {
    latest.current = props;
  }, [props]);

  // Drawn once it has been scrolled near: a long list does not start every component at once.
  useEffect(() => {
    const box = stage.current?.parentElement;
    if (!box || seen) return;
    const observer = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && setSeen(true), { rootMargin: "240px" });
    observer.observe(box);
    return () => observer.disconnect();
  }, [seen]);

  useEffect(() => {
    const box = stage.current?.parentElement;
    if (!seen || !box) return;
    const element = document.createElement("div");
    element.slot = slot;
    element.inert = true;
    // The size its definition asks for, or else its own. One that takes the room it is given gets the width it would start at on a board.
    const filled = width === undefined && knownToFill(definition.id, state);
    element.style.cssText = `${INSTANCE_LAYOUT};width:${width || filled ? `${width ?? FILL_WIDTH}px` : "max-content"}${height ? `;height:${height}px` : ""}`;
    element.className = latest.current.theme?.class ?? "";
    instance.current = element;
    host.append(element);
    const stopWaiting = whenRuntime(() => {
      handle.current = getRuntime()?.mount(element, latest.current, { onChange: () => {}, onStatus: () => {} });
    });
    let looked = width !== undefined || filled !== undefined;
    // Its size is its own, whatever it is shrunk to, so reading it does not feed the shrinking.
    const measure = () => {
      if (!looked) {
        const fills = fillsWidth(element, element);
        if (fills !== undefined) {
          looked = true;
          rememberFill(definition.id, state, fills);
          if (fills) element.style.width = `${FILL_WIDTH}px`;
        }
      }
      const size = { w: element.offsetWidth, h: element.offsetHeight };
      if (size.w === 0 || size.h === 0) return;
      const room = { w: box.clientWidth - 2 * PICTURE_PADDING, h: box.clientHeight - 2 * PICTURE_PADDING };
      const whole = fitScale(size, room);
      // A screen is always shown whole: it is a picture of the screen, not of one corner of it.
      const scale = definition.screen || whole >= SMALLEST_WHOLE ? whole : CROPPED_SCALE;
      // Half a pixel over is rounding, not a component too big for its picture.
      setFit({ scale, cropX: size.w * scale > room.w + 0.5, cropY: size.h * scale > room.h + 0.5 });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(box);
    return () => {
      observer.disconnect();
      stopWaiting();
      handle.current?.unmount();
      handle.current = undefined;
      instance.current = undefined;
      element.remove();
    };
  }, [seen, host, slot, definition.id, definition.screen, state, width, height]);

  useEffect(() => {
    handle.current?.update(props);
    if (instance.current) instance.current.className = props.theme?.class ?? "";
  }, [props]);

  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return;
    for (const [name, value] of Object.entries(page)) element.style.setProperty(name, value);
  }, [page]);

  return (
    <span ref={stage} className="m-tile-stage" style={fit ? fitStyle(fit) : { opacity: 0 }}>
      <slot name={slot} />
    </span>
  );
}

/** The two ways a layout component runs, each of which has a tile of its own. */
const DIRECTIONS: readonly { way: Direction; name: string }[] = [
  { way: "row", name: "Row" },
  { way: "column", name: "Column" },
];

/**
 * One component as a tile. With `way` it is the project's layout component
 * running that way, under the name Row or Column and with a picture of
 * Matter's own: `values` is what its direction control is given.
 */
function ComponentTile({ definition, host, page, theme, open, way, values }: PictureProps & { open: boolean; way?: { way: Direction; name: string }; values?: Record<string, unknown> }) {
  const press = useRef<{ x: number; y: number; dragging: boolean } | undefined>(undefined);
  /** The press that just ended was a drag, so the click that follows it opens nothing. */
  const dragged = useRef(false);
  /** How it goes on the board: the way its tile shows it. */
  const look: Look = way ? { state: undefined, values } : { state: firstState(definition) };

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || isMenuPress(event)) return;
    dragged.current = false;
    // On a phone a finger scrolls the tiles, and a tap adds one.
    if (event.pointerType === "touch" && isNarrow()) return;
    press.current ={ x: event.clientX, y: event.clientY, dragging: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const start = press.current;
    if (!start || start.dragging || Math.hypot(event.clientX - start.x, event.clientY - start.y) < DRAG_THRESHOLD) return;
    start.dragging = true;
    dragged.current = true;
    // Dragged, it is picked up the way its tile shows it, and follows the pointer from here.
    startPlacing(definition, look, { x: event.clientX, y: event.clientY }, true);
  };
  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const start = press.current;
    press.current = undefined;
    if (!start?.dragging) return;
    // Let go over the board, it goes down there. Anywhere else, it is given up.
    const root = event.currentTarget.getRootNode() as ShadowRoot;
    dropPlacing(root.elementFromPoint(event.clientX, event.clientY)?.closest(".m-canvas"), { x: event.clientX, y: event.clientY }, event.metaKey || event.ctrlKey);
  };
  const onPointerCancel = () => {
    if (press.current?.dragging) cancelPlacing();
    press.current = undefined;
  };
  // A click, or Enter with the keyboard on the tile, opens what there is to know about the component. On a phone, where a tile cannot be dragged to the board, a tap adds it, and its details open from the bar over it.
  const onClick = (event: MouseEvent) => {
    if (dragged.current) return void (dragged.current = false);
    if (isMenuPress(event)) return;
    if (isNarrow()) return addByTap(definition.id, look);
    openDetails(definition.id);
  };
  /** With the keyboard on the tile, Shift Enter puts the component on the board the way the tile shows it. Enter alone presses the tile. */
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || !event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    event.stopPropagation();
    addToBoard(definition.id, look);
  };
  /** A right-click opens the tile's menu: the component goes on the board the way the tile shows it. With Shift the browser's own menu opens. */
  const onContextMenu = (event: MouseEvent) => {
    if (event.shiftKey) return;
    event.preventDefault();
    openMenu({ x: event.clientX, y: event.clientY }, { kind: "component", definition: definition.id, state: way ? undefined : firstState(definition), ...(way ? { values } : {}), details: false });
  };

  const paint = usePaint(definition.background, theme);

  if (way) {
    return (
      <Tile label={way.name} grab own current={open} aria-haspopup="dialog" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel} onClick={onClick} onKeyDown={onKeyDown} onContextMenu={onContextMenu}>
        <span className="m-tile-bars" data-direction={way.way}>
          <span />
          <span />
          <span />
        </span>
      </Tile>
    );
  }

  return (
    <Tile label={definition.name} grab wide={isWide(definition)} current={open} paint={paint} aria-haspopup="dialog" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerCancel} onClick={onClick} onKeyDown={onKeyDown} onContextMenu={onContextMenu}>
      <Picture definition={definition} host={host} page={page} theme={theme} />
    </Tile>
  );
}

/** The project's components as tiles, each one showing the component itself. A click opens a component's details, and a drag puts it on the board. */
export function Components({ host }: { host: HTMLElement }) {
  const info = useStore((state) => state.info);
  const runtime = useStore((state) => state.runtime);
  const theme = useStore(currentBoardTheme);
  const details = useStore((state) => state.details);
  const folded = useStore((state) => state.folded);
  const layout = useStore(layoutFor);
  const [query, setQuery] = useState("");
  const searching = query.trim() !== "";
  // Read once the components have loaded, and again whenever they do: the project's stylesheet arrives with them.
  const page = useMemo<PageStyle>(() => (runtime.status === "loading" ? {} : pageStyle()), [runtime]);

  // The layout component is two tiles, Row and Column, which come first. Its own tile is left out, since those two are it.
  const direction = layout?.direction;
  const container = direction ? runtime.definitions.find((definition) => definition.id === layout.component) : undefined;

  const groups = useMemo(() => {
    const wanted = query.trim().toLowerCase();
    const found = runtime.definitions.filter((definition) => definition !== container && definition.name.toLowerCase().includes(wanted));
    const byGroup = new Map<string, DefinitionInfo[]>();
    for (const definition of found) byGroup.set(definition.group, [...(byGroup.get(definition.group) ?? []), definition]);
    // The screens that are files come first, the app's own before the drafts: they are what the components are for.
    const rank = (definitions: readonly DefinitionInfo[]) => (definitions[0]?.screen === "app" ? 0 : definitions[0]?.screen === "draft" ? 1 : 2);
    // Wide ones go after the rest of their group, so a row is never left half empty in the middle of it.
    return [...byGroup].map(([group, definitions]) => [group, definitions.toSorted((a, b) => Number(isWide(a)) - Number(isWide(b)))] as const).toSorted((a, b) => rank(a[1]) - rank(b[1]));
  }, [runtime.definitions, container, query]);

  // Found by their own names, and by the name of the component they are.
  const ways = useMemo(() => {
    if (!container) return [];
    const wanted = query.trim().toLowerCase();
    return container.name.toLowerCase().includes(wanted) ? DIRECTIONS : DIRECTIONS.filter((way) => way.name.toLowerCase().includes(wanted));
  }, [container, query]);
  // A group of the project's own with that name is the same section, after the two.
  const beside = container ? groups.find(([group]) => group.toLowerCase() === "layout") : undefined;
  const rest = beside ? groups.filter((group) => group !== beside) : groups;

  const missing = info?.configError ?? (info && !info.components ? "No components yet. Add a matter.config.ts to show yours." : runtime.status === "error" && runtime.definitions.length === 0 ? runtime.message : runtime.status === "loading" ? "Loading components" : undefined);
  if (missing !== undefined) {
    return (
      <Scroll>
        <EmptyState>{missing}</EmptyState>
      </Scroll>
    );
  }

  const section = ([group, definitions]: (typeof groups)[number]) => {
    // A group that is folded shut still shows what a search finds in it.
    const fold = { ...foldOf(folded, `group:${group}`), ...(searching ? { open: true } : {}) };
    return (
      <PanelSection key={group} title={group} fold={fold}>
        <Tiles>
          {definitions.map((definition) => (
            <ComponentTile key={definition.id} definition={definition} host={host} page={page} theme={theme} open={details === definition.id} />
          ))}
        </Tiles>
      </PanelSection>
    );
  };

  return (
    <>
      <PanelBar>
        <TextField search icon={Search} label="Find a component" placeholder="Find a component" shortcut="/" value={query} onChange={setQuery} />
      </PanelBar>
      <Scroll>
        {rest.filter(([, definitions]) => definitions[0]?.screen).map(section)}
        {container && direction && (ways.length > 0 || beside) && (
          <PanelSection title="Layout" fold={{ ...foldOf(folded, `group:${beside?.[0] ?? "Layout"}`), ...(searching ? { open: true } : {}) }}>
            <Tiles>
              {ways.map((way) => (
                <ComponentTile key={way.way} definition={container} host={host} page={page} theme={theme} open={details === container.id} way={way} values={{ [direction.control]: direction[way.way] }} />
              ))}
              {beside?.[1].map((definition) => (
                <ComponentTile key={definition.id} definition={definition} host={host} page={page} theme={theme} open={details === definition.id} />
              ))}
            </Tiles>
          </PanelSection>
        )}
        {rest.filter(([, definitions]) => !definitions[0]?.screen).map(section)}
        {groups.length === 0 && ways.length === 0 && <EmptyState>No components match</EmptyState>}
      </Scroll>
    </>
  );
}
