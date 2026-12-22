import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Search } from "lucide-react";
import type { InstanceHandle } from "../../shared/bridge.ts";
import type { DefinitionInfo } from "../../shared/definitions.ts";
import { fitScale, toWorld } from "../../shared/geometry.ts";
import { addComponent, freeSpot } from "../app/actions.ts";
import { pageStyle, type PageStyle } from "../app/page-style.ts";
import { getRuntime, whenRuntime } from "../app/runtime.ts";
import { get, set, useStore } from "../app/store.ts";
import { EmptyState, GroupLabel, TextField, Tile, Tiles } from "../ui/index.ts";

/** How far a press on a tile travels before it becomes a drag. */
const DRAG_THRESHOLD = 4;
/** Room kept clear around a component in its tile, in pixels. */
const PICTURE_PADDING = 8;
/** How the project's side of a picture is laid out. The same as on the canvas, less the full size: here it takes the size it wants. */
const PICTURE_STYLE = "display:flex;align-items:center;justify-content:center;box-sizing:border-box;position:relative;transform:translate(0)";

/** The state a component starts in, and the width that state asks for: what a click on its tile puts on the board. */
function firstLook(definition: DefinitionInfo): { state: string | undefined; width: number | undefined } {
  const state = definition.live ? undefined : definition.states[0]?.label;
  const width = definition.states.find((candidate) => candidate.label === state)?.width ?? (state === undefined ? definition.width : undefined);
  return { state, width };
}

interface PictureProps {
  definition: DefinitionInfo;
  host: HTMLElement;
  page: PageStyle;
}

/**
 * The component itself, running, shrunk to fit its tile. It is drawn the way
 * one on the canvas is: by the project's React, into an element in the page,
 * shown here through a slot. It is never in use, so it is always `inert`.
 */
function Picture({ definition, host, page }: PictureProps) {
  const stage = useRef<HTMLSpanElement>(null);
  const [seen, setSeen] = useState(false);
  const [scale, setScale] = useState<number>();
  const slot = `matter-tile-${definition.id}`;
  const { state, width } = firstLook(definition);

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
    element.style.cssText = `${PICTURE_STYLE};width:${width ? `${width}px` : "max-content"}`;
    host.append(element);
    let handle: InstanceHandle | undefined;
    const stopWaiting = whenRuntime(() => {
      handle = getRuntime()?.mount(element, { component: definition.id, ...(state === undefined ? {} : { state }) }, { onChange: () => {}, onStatus: () => {} });
    });
    // Its size is its own, whatever it is shrunk to, so reading it does not feed the shrinking.
    const fit = () => {
      const size = { w: element.offsetWidth, h: element.offsetHeight };
      if (size.w === 0 || size.h === 0) return;
      setScale(fitScale(size, { w: box.clientWidth - 2 * PICTURE_PADDING, h: box.clientHeight - 2 * PICTURE_PADDING }));
    };
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    observer.observe(box);
    return () => {
      observer.disconnect();
      stopWaiting();
      handle?.unmount();
      element.remove();
    };
  }, [seen, host, slot, definition.id, state, width]);

  useLayoutEffect(() => {
    const element = stage.current;
    if (!element) return;
    for (const [name, value] of Object.entries(page)) element.style.setProperty(name, value);
  }, [page]);

  return (
    <span ref={stage} className="m-tile-stage" style={{ scale: String(scale ?? 1), opacity: scale === undefined ? 0 : 1 }}>
      <slot name={slot} />
    </span>
  );
}

function ComponentTile({ definition, host, page }: PictureProps) {
  const press = useRef<{ x: number; y: number; dragging: boolean } | undefined>(undefined);

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    press.current = { x: event.clientX, y: event.clientY, dragging: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const start = press.current;
    if (!start) return;
    if (!start.dragging && Math.hypot(event.clientX - start.x, event.clientY - start.y) < DRAG_THRESHOLD) return;
    start.dragging = true;
    set({ dragging: { definition: definition.id, name: definition.name, x: event.clientX, y: event.clientY } });
  };
  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const start = press.current;
    press.current = undefined;
    if (!start) return;
    set({ dragging: null });
    if (!start.dragging) {
      // A click puts it in the middle of the view, or beside what is already there. Its real size is not known until it is drawn.
      return addComponent(definition, freeSpot({ w: definition.width ?? 240, h: 80 }));
    }
    const root = event.currentTarget.getRootNode() as ShadowRoot;
    const canvas = root.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>(".m-canvas");
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    addComponent(definition, toWorld(get().camera, { x: event.clientX - rect.left, y: event.clientY - rect.top }));
  };

  return (
    <Tile label={definition.name} grab onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={() => ((press.current = undefined), set({ dragging: null }))}>
      <Picture definition={definition} host={host} page={page} />
    </Tile>
  );
}

/** The project's components as tiles, each one showing the component itself. A click or a drag puts one on the board. */
export function Components({ host }: { host: HTMLElement }) {
  const info = useStore((state) => state.info);
  const runtime = useStore((state) => state.runtime);
  const [query, setQuery] = useState("");
  // Read once the components have loaded, and again whenever they do: the project's stylesheet arrives with them.
  const page = useMemo<PageStyle>(() => (runtime.status === "loading" ? {} : pageStyle()), [runtime]);

  const groups = useMemo(() => {
    const wanted = query.trim().toLowerCase();
    const found = runtime.definitions.filter((definition) => definition.name.toLowerCase().includes(wanted));
    const byGroup = new Map<string, DefinitionInfo[]>();
    for (const definition of found) byGroup.set(definition.group, [...(byGroup.get(definition.group) ?? []), definition]);
    return [...byGroup];
  }, [runtime.definitions, query]);

  if (info?.configError) return <EmptyState>{info.configError}</EmptyState>;
  if (info && !info.components) return <EmptyState>No components yet. Add a matter.config.ts to show yours.</EmptyState>;
  if (runtime.status === "error" && runtime.definitions.length === 0) return <EmptyState>{runtime.message}</EmptyState>;
  if (runtime.status === "loading") return <EmptyState>Loading components</EmptyState>;

  return (
    <>
      <TextField live icon={Search} label="Find a component" placeholder="Find a component" value={query} onChange={setQuery} />
      {groups.map(([group, definitions]) => (
        <div key={group} role="group" aria-label={group} style={{ display: "contents" }}>
          <GroupLabel>{group}</GroupLabel>
          <Tiles>
            {definitions.map((definition) => (
              <ComponentTile key={definition.id} definition={definition} host={host} page={page} />
            ))}
          </Tiles>
        </div>
      ))}
      {groups.length === 0 && <EmptyState>No components match</EmptyState>}
    </>
  );
}
