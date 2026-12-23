import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Plus, TriangleAlert, X } from "lucide-react";
import type { InstanceHandle, InstanceStatus } from "../../shared/bridge.ts";
import type { Theme } from "../../shared/config.ts";
import { controlValues, startSize, type DefinitionInfo } from "../../shared/definitions.ts";
import { addFromLibrary, closeLibrary, exampleSpan } from "../app/library.ts";
import { pageStyle, type PageStyle } from "../app/page-style.ts";
import { getRuntime, whenRuntime } from "../app/runtime.ts";
import { drawnWidth, FILL_WIDTH, fillsWidth, INSTANCE_LAYOUT, knownToFill, rememberDrawnWidth, rememberFill, startWidth } from "../app/sizing.ts";
import { useStore } from "../app/store.ts";
import { viewTheme } from "../app/themes.ts";
import { tokensPanelWidth } from "../app/tokens.ts";
import { Button, EmptyState, IconButton, Property } from "../ui/index.ts";
import { ControlField } from "./RightPanel.tsx";

interface ExampleProps {
  host: HTMLElement;
  definition: DefinitionInfo;
  /** The label of the state to show, or undefined for the live component. */
  state: string | undefined;
  /** What names its place among the page's examples. */
  slot: string;
  /** The live component's control values that differ from where its definition starts them. */
  values?: Record<string, unknown>;
  theme: Theme | undefined;
  page: PageStyle;
  /** The live component wrote one of its controls back. */
  onChange?: (patch: Record<string, unknown>) => void;
  /** Called once with how wide it starts, for one whose definition names no width. */
  onWidth?: (width: number) => void;
  /** Called once it has drawn at the width it will keep, or has said why it cannot. */
  onDrawn: () => void;
}

/**
 * One look of a component, running, at the size it would start at on a
 * board. It is drawn the way one on the canvas is: by the project's React,
 * through the project's wrapper, into an element in the page, shown here
 * through a slot. It is never wider than the room the page has for it.
 * Nothing here is arranged, so every one takes the pointer and the keyboard
 * as it would in the app: a state that is a closed menu can be opened.
 */
function Example({ host, definition, state, slot, values, theme, page, onChange, onWidth, onDrawn }: ExampleProps) {
  const box = useRef<HTMLDivElement>(null);
  const instance = useRef<HTMLDivElement>(undefined);
  const handle = useRef<InstanceHandle>(undefined);
  const [status, setStatus] = useState<InstanceStatus>({ kind: "ok" });
  const [fills, setFills] = useState(() => knownToFill(definition.id, state));
  const declared = startSize(definition, state);
  const width = declared.width ?? (fills ? FILL_WIDTH : undefined);
  const props = useMemo(() => ({ component: definition.id, ...(state === undefined ? {} : { state }), ...(values ? { values } : {}), ...(theme ? { theme } : {}) }), [definition.id, state, values, theme]);
  const latest = useRef({ props, onChange, onWidth, onDrawn });
  useLayoutEffect(() => {
    latest.current = { props, onChange, onWidth, onDrawn };
  }, [props, onChange, onWidth, onDrawn]);

  useEffect(() => {
    const element = document.createElement("div");
    element.slot = slot;
    element.style.cssText = `${INSTANCE_LAYOUT};width:100%;height:100%`;
    // The theme's class goes on the element around the component, in the page, where the project's CSS can see it.
    element.className = latest.current.props.theme?.class ?? "";
    instance.current = element;
    host.append(element);
    const stopWaiting = whenRuntime(() => {
      handle.current = getRuntime()?.mount(element, latest.current.props, { onChange: (patch) => latest.current.onChange?.(patch), onStatus: setStatus });
    });
    return () => {
      stopWaiting();
      handle.current?.unmount();
      handle.current = undefined;
      instance.current = undefined;
      element.remove();
    };
  }, [host, slot]);

  useEffect(() => {
    handle.current?.update(props);
    if (instance.current) instance.current.className = props.theme?.class ?? "";
  }, [props]);

  // One that names no width is looked at once it has drawn. If it takes whatever room it is given it has none of its own, so it gets the width it would start at on a board.
  const unknown = declared.width === undefined && fills === undefined;
  useEffect(() => {
    const element = instance.current;
    const frame = box.current;
    if (!unknown || !element || !frame) return;
    let done = false;
    const look = () => {
      if (done) return;
      const found = fillsWidth(element, frame);
      if (found === undefined) return;
      done = true;
      rememberFill(definition.id, state, found);
      // The box gives way to its place on the page, so it is held open for as long as it takes to read the component's own width.
      frame.style.minWidth = "max-content";
      const own = found ? FILL_WIDTH : frame.offsetWidth;
      frame.style.minWidth = "";
      if (!found) rememberDrawnWidth(definition.id, state, own);
      // At once, so it is never on screen in a place that does not fit it.
      flushSync(() => {
        setFills(found);
        latest.current.onWidth?.(own);
      });
    };
    const observer = new ResizeObserver(look);
    observer.observe(element);
    return () => {
      done = true;
      observer.disconnect();
    };
  }, [unknown, definition.id, state]);

  const failed = status.kind !== "ok";
  useEffect(() => {
    const element = instance.current;
    if (failed) return latest.current.onDrawn();
    if (unknown || !element) return;
    const observer = new ResizeObserver(() => {
      if (element.offsetHeight === 0) return;
      observer.disconnect();
      latest.current.onDrawn();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [failed, unknown]);

  // A panel resets what a component would inherit from the page, so the page's own text styles are set again around it.
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    for (const [name, value] of Object.entries(page)) element.style.setProperty(name, value);
  }, [page]);

  return (
    <div ref={box} className="m-example-box" style={{ width: width ?? "max-content", height: declared.height }}>
      <slot name={slot} />
      {status.kind !== "ok" && (
        <div className="m-ui m-problem">
          <TriangleAlert size={14} strokeWidth={1.75} aria-hidden="true" />
          {status.message}
        </div>
      )}
    </div>
  );
}

interface StatesProps {
  definition: DefinitionInfo;
  host: HTMLElement;
  page: PageStyle;
  theme: Theme | undefined;
  onDrawn: () => void;
}

/** One state and, under it, its name and the button that puts it on the board. */
function State({ definition, host, page, theme, onDrawn, label, slot, room }: StatesProps & { label: string; slot: string; room: number }) {
  const [width, setWidth] = useState(() => startWidth(definition, label) ?? drawnWidth(definition.id, label));
  return (
    <figure className="m-example" data-span={exampleSpan(startSize(definition, label).width ?? width, room)}>
      <div className="m-example-stage">
        <Example host={host} definition={definition} state={label} slot={slot} theme={theme} page={page} onWidth={setWidth} onDrawn={onDrawn} />
      </div>
      <figcaption className="m-example-caption">
        <span className="m-example-label">{label}</span>
        <IconButton icon={Plus} label="Add to board" onClick={() => addFromLibrary(definition, label)} />
      </figcaption>
    </figure>
  );
}

/** Every state at once. The grid is measured before anything in it is drawn, and again as the page changes width. */
function States({ definition, ...shared }: StatesProps) {
  const grid = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const element = grid.current;
    if (!element) return;
    const measure = () => setRoom(element.clientWidth);
    measure();
    const observer = new ResizeObserver(() => flushSync(measure));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={grid} className="m-examples">
      {room > 0 && definition.states.map((state, index) => <State key={state.label} {...shared} definition={definition} label={state.label} slot={`matter:library:state:${index}`} room={room} />)}
    </div>
  );
}

interface PageProps {
  definition: DefinitionInfo;
  host: HTMLElement;
  page: PageStyle;
}

/** How long the page waits for the next of its examples to draw, in milliseconds. One that never draws anything holds it up no longer than this. */
const PATIENCE = 300;

/**
 * Whether a page's examples have all drawn. How wide and how tall each one is
 * decides where the rest go, so a page is shown once they are known, and
 * nothing on it moves after that.
 */
function useDrawn(examples: number): [drawn: boolean, onDrawn: () => void] {
  const [count, setCount] = useState(0);
  const [drawn, setDrawn] = useState(false);
  const ready = useStore((state) => state.runtime.status !== "loading");
  if (!drawn && count >= examples) setDrawn(true);
  // Each one that draws starts the wait again.
  useEffect(() => {
    if (drawn || !ready || count >= examples) return;
    const timer = setTimeout(() => setDrawn(true), PATIENCE);
    return () => clearTimeout(timer);
  }, [drawn, ready, count, examples]);
  return [drawn, useCallback(() => setCount((current) => current + 1), [])];
}

/** Everything a definition says about one component: what it is for, the live component with its controls, every state side by side, and its props. */
function Page({ definition, host, page }: PageProps) {
  const theme = useStore(viewTheme);
  // Only what was changed here is kept, so a default that changes in the definition still comes through.
  const [own, setOwn] = useState<Record<string, unknown>>({});
  const values = useMemo(() => controlValues(definition.controls, own), [definition.controls, own]);
  const controls = Object.entries(definition.controls);
  const props = Object.entries(definition.props);
  const [drawn, onDrawn] = useDrawn(definition.states.length + (definition.live ? 1 : 0));
  const change = (patch: Record<string, unknown>) => setOwn((current) => ({ ...current, ...patch }));

  return (
    <div className="m-library-body" data-drawn={drawn}>
      {definition.about && <p className="m-library-about">{definition.about}</p>}
      {definition.live && (
        <section className="m-library-section" aria-label="Live">
          <div className="m-library-heading">
            <h2>Live</h2>
            <Button icon={Plus} onClick={() => addFromLibrary(definition, undefined, own)}>
              Add to board
            </Button>
          </div>
          <div className="m-playground">
            <div className="m-example-stage" data-live="true">
              <Example host={host} definition={definition} state={undefined} slot="matter:library:live" values={own} theme={theme} page={page} onChange={change} onDrawn={onDrawn} />
            </div>
            {controls.length > 0 && (
              <div className="m-playground-controls">
                {controls.map(([name, control]) => (
                  <Property key={name} label={name}>
                    <ControlField name={name} control={control} value={values[name]} onChange={(value) => change({ [name]: value })} />
                  </Property>
                ))}
              </div>
            )}
          </div>
        </section>
      )}
      {definition.states.length > 0 && (
        <section className="m-library-section" aria-label="States">
          <div className="m-library-heading">
            <h2>States</h2>
          </div>
          <States definition={definition} host={host} page={page} theme={theme} onDrawn={onDrawn} />
        </section>
      )}
      {props.length > 0 && (
        <section className="m-library-section" aria-label="Props">
          <div className="m-library-heading">
            <h2>Props</h2>
          </div>
          <dl className="m-library-props">
            {props.map(([name, type]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{type}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}

/** The page gives up room to the Tokens panel until it is this narrow. In a smaller window the panel lies over it, as it does over a board. */
const NARROWEST = 344;

/**
 * The Library: one component's page, where the board would be. It is made
 * from the component's definition every time, so there is nothing to keep up
 * to date, and it changes as the definitions file does.
 */
export function Library({ host }: { host: HTMLElement }) {
  const id = useStore((state) => state.library);
  const runtime = useStore((state) => state.runtime);
  const leftOpen = useStore((state) => state.panels.left);
  const tokensOpen = useStore((state) => state.tokens.open);
  // The Tokens panel is as wide as its files need, so the page makes room again when they are read.
  useStore((state) => state.tokens.files);
  // Read once the components have loaded, and again whenever they do: the project's stylesheet arrives with them.
  const page = useMemo<PageStyle>(() => (runtime.status === "loading" ? {} : pageStyle()), [runtime]);
  const definition = runtime.definitions.find((candidate) => candidate.id === id);
  const waiting = runtime.status === "loading";
  const left = leftOpen ? 272 : 12;

  return (
    <section className="m-ui m-surface m-library" aria-label="Library" style={{ left, top: leftOpen ? 12 : 64, right: tokensOpen ? `max(12px, min(${tokensPanelWidth() + 24}px, 100% - ${left + NARROWEST}px))` : 12 }}>
      <header className="m-library-header">
        <h1 className="m-library-title">{definition?.name}</h1>
        <IconButton icon={X} label="Back to the board" tooltipSide="bottom" onClick={closeLibrary} />
      </header>
      {definition ? <Page key={definition.id} definition={definition} host={host} page={page} /> : !waiting && <EmptyState>No component has the id "{id}".</EmptyState>}
    </section>
  );
}
