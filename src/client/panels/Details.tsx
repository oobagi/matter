import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Diamond, TriangleAlert, X } from "lucide-react";
import type { InstanceHandle, InstanceStatus } from "../../shared/bridge.ts";
import type { Theme } from "../../shared/config.ts";
import { controlValues, startSize, type DefinitionInfo } from "../../shared/definitions.ts";
import { fitScale } from "../../shared/geometry.ts";
import { madeOf } from "../../shared/parts.ts";
import { closeDetails, exampleSpan, openDetails } from "../app/details.ts";
import { openMenu, typesWords } from "../app/menu.ts";
import { pageStyle, type PageStyle } from "../app/page-style.ts";
import { NO_THEME, usePaint } from "../app/page-theme.ts";
import { partName } from "../app/parts.ts";
import { startPlacing, type Look } from "../app/place.ts";
import { phrases, readProps, type Prop, type Token } from "../app/props.ts";
import { getRuntime, whenRuntime } from "../app/runtime.ts";
import { panelReach } from "../app/sidebar.ts";
import { drawnWidth, FILL_WIDTH, fillsWidth, INSTANCE_LAYOUT, knownToFill, rememberDrawnWidth, rememberFill, startWidth } from "../app/sizing.ts";
import { useStore } from "../app/store.ts";
import { currentBoardTheme } from "../app/themes.ts";
import { EmptyState, IconButton, ListRow, Property, Scroll, usePresence } from "../ui/index.ts";
import { attachPickUp } from "./pick-up.ts";
import { ControlField } from "./Properties.tsx";

interface ExampleProps {
  host: HTMLElement;
  definition: DefinitionInfo;
  /** The label of the state to show, or undefined for the live component. */
  state: string | undefined;
  /** What names its place among the examples. */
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
 * through a slot. It is never wider than the room there is for it: one
 * whose definition asks for more width than that is drawn at the width it
 * asks for and shrunk to fit, as its tile is, so a screen is shown whole.
 * Nothing here is arranged, so every one takes the pointer and the keyboard
 * as it would in the app: a state that is a closed menu can be opened.
 */
function Example({ host, definition, state, slot, values, theme, page, onChange, onWidth, onDrawn }: ExampleProps) {
  const box = useRef<HTMLDivElement>(null);
  const shown = useRef<HTMLSlotElement>(null);
  const instance = useRef<HTMLDivElement>(undefined);
  const handle = useRef<InstanceHandle>(undefined);
  const [status, setStatus] = useState<InstanceStatus>({ kind: "ok" });
  const [fills, setFills] = useState(() => knownToFill(definition.id, state));
  const declared = startSize(definition, state);
  const width = declared.width ?? (fills ? FILL_WIDTH : undefined);
  // The room there is across the picture it is in, for one that asks for a width: more than the room, and it is shrunk by what it is over.
  const [room, setRoom] = useState(0);
  const scale = declared.width !== undefined && room > 0 ? fitScale({ w: declared.width, h: 1 }, { w: room, h: 1 }) : 1;
  const shrunk = scale < 1;
  // How tall it drew at its own width, for one that is shrunk and asks for no height.
  const [drew, setDrew] = useState(0);
  const props = useMemo(() => ({ component: definition.id, where: "details" as const, ...(state === undefined ? {} : { state }), ...(values ? { values } : {}), ...(theme ? { theme } : {}) }), [definition.id, state, values, theme]);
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

  // Matter's own surfaces reset what a component would inherit from the page, so the page's own text styles are set again around it.
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    for (const [name, value] of Object.entries(page)) element.style.setProperty(name, value);
  }, [page]);

  // The picture's width does not depend on what is in it, so reading it here never feeds back.
  const sized = declared.width !== undefined;
  useLayoutEffect(() => {
    const stage = box.current?.parentElement;
    if (!sized || !stage) return;
    const measure = () => {
      const style = getComputedStyle(stage);
      setRoom(stage.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
    };
    measure();
    const observer = new ResizeObserver(() => flushSync(measure));
    observer.observe(stage);
    return () => observer.disconnect();
  }, [sized]);

  const tall = shrunk && declared.height === undefined;
  useLayoutEffect(() => {
    const element = shown.current;
    if (!tall || !element) return;
    const measure = () => setDrew(element.offsetHeight);
    measure();
    const observer = new ResizeObserver(() => flushSync(measure));
    observer.observe(element);
    return () => observer.disconnect();
  }, [tall]);

  // Shrunk, the box is the size that is seen, and what is in it is the size it asked for, scaled down from the corner.
  const height = declared.height ?? (drew || undefined);
  const boxSize = shrunk ? { width: (declared.width ?? 0) * scale, height: height === undefined ? undefined : height * scale } : { width: width ?? "max-content", height: declared.height };
  const shrink: CSSProperties | undefined = shrunk ? { display: "block", width: declared.width, height: declared.height, transform: `scale(${scale})`, transformOrigin: "0 0" } : undefined;

  return (
    <div ref={box} className="m-example-box" style={boxSize}>
      <slot ref={shown} name={slot} style={shrink} />
      {status.kind !== "ok" && (
        <div className="m-ui m-problem">
          <TriangleAlert size={14} strokeWidth={1.75} aria-hidden="true" />
          {status.message}
        </div>
      )}
    </div>
  );
}

interface StageProps {
  host: HTMLElement;
  definition: DefinitionInfo;
  /** What is picked up from it: one state, or the live component with its controls as they are. */
  look: Look;
  live?: boolean;
  paint: CSSProperties | undefined;
  children: ReactNode;
}

/**
 * The picture of one look of a component, on the page's own background. It
 * is picked up for the board by dragging it there (`pick-up.ts`), or with
 * Enter while the keyboard is on it: it then starts in the middle of the
 * window, and Enter again puts it down. A press that goes nowhere is the
 * component's own.
 */
function Stage({ host, definition, look, live, paint, children }: StageProps) {
  const stage = useRef<HTMLDivElement>(null);
  const latest = useRef({ definition, look });
  useLayoutEffect(() => {
    latest.current = { definition, look };
  }, [definition, look]);
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    // A right-click on the picture opens its menu. The component is drawn by the project, so this is a plain listener, as the ones that pick it up are.
    const onMenu = (event: MouseEvent) => {
      if (event.shiftKey || typesWords(event.composedPath()[0])) return;
      event.preventDefault();
      const { definition: shown, look: as } = latest.current;
      openMenu({ x: event.clientX, y: event.clientY }, { kind: "component", definition: shown.id, state: as.state, values: as.values, details: true });
    };
    element.addEventListener("contextmenu", onMenu);
    const detach = attachPickUp(element, host, (at) => startPlacing(latest.current.definition, latest.current.look, at, true));
    return () => {
      element.removeEventListener("contextmenu", onMenu);
      detach();
    };
  }, [host]);

  // Picked up with the keyboard and then given up, the keyboard is back on the picture it left.
  const placing = useStore((state) => state.placing !== null);
  const left = useRef(false);
  useEffect(() => {
    if (placing || !left.current) return;
    left.current = false;
    stage.current?.focus({ preventScroll: true });
  }, [placing]);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // A key pressed in the component is the component's.
    if (event.key !== "Enter" || event.target !== event.currentTarget) return;
    event.preventDefault();
    left.current = true;
    startPlacing(definition, look, { x: window.innerWidth / 2, y: window.innerHeight / 2 });
  };

  const name = look.state === undefined ? definition.name : `${definition.name}, ${look.state}`;
  return (
    <div ref={stage} role="group" tabIndex={0} aria-label={`${name}. Drag it to the board, or press Enter to pick it up.`} className="m-example-stage" data-live={live} style={paint} onKeyDown={onKeyDown}>
      {children}
    </div>
  );
}

/** The names the examples are shown through: the live one, and each state. */
const LIVE_SLOT = "matter:details:live";
const stateSlot = (index: number): string => `matter:details:state:${index}`;

interface StatesProps {
  definition: DefinitionInfo;
  host: HTMLElement;
  page: PageStyle;
  theme: Theme | undefined;
  onDrawn: () => void;
}

/** One state and, under it, its name. */
function State({ definition, host, page, theme, onDrawn, label, slot, room }: StatesProps & { label: string; slot: string; room: number }) {
  const [width, setWidth] = useState(() => startWidth(definition, label) ?? drawnWidth(definition.id, label));
  const paint = usePaint(definition.background, theme);
  const look = useMemo<Look>(() => ({ state: label }), [label]);
  return (
    <figure className="m-example" data-span={exampleSpan(startSize(definition, label).width ?? width, room)}>
      <Stage host={host} definition={definition} look={look} paint={paint}>
        <Example host={host} definition={definition} state={label} slot={slot} theme={theme} page={page} onWidth={setWidth} onDrawn={onDrawn} />
      </Stage>
      <figcaption className="m-example-label">{label}</figcaption>
    </figure>
  );
}

/** Every state at once. The grid is measured before anything in it is drawn, and again as it changes width. */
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
      {room > 0 && definition.states.map((state, index) => <State key={state.label} {...shared} definition={definition} label={state.label} slot={stateSlot(index)} room={room} />)}
    </div>
  );
}

/** The component's name, and the button that closes its details. */
function Header({ name }: { name: string | undefined }) {
  return (
    <header className="m-details-header">
      <h1 className="m-panel-title">{name}</h1>
      <IconButton icon={X} label="Close" shortcut="escape" tooltipSide="bottom" onClick={closeDetails} />
    </header>
  );
}

/** One prop: its name and its type as code, with what it is when left out written after the type, and what it is for in plain text. */
function PropRow({ prop }: { prop: Prop }) {
  const type: readonly Token[] = prop.default ? [...prop.type, { kind: "mark", text: " = " }, prop.default] : prop.type;
  return (
    <div>
      <dt>
        {prop.name}
        {prop.optional && <span data-kind="mark">?</span>}
      </dt>
      {type.length > 0 && (
        <dd className="m-prop-type">
          {phrases(type).map((phrase, index) => (
            <Fragment key={index}>
              {index > 0 && " "}
              <span data-whole={phrase.whole}>
                {phrase.tokens.map((token, at) => (
                  <span key={at} data-kind={token.kind}>
                    {token.text}
                  </span>
                ))}
              </span>
            </Fragment>
          ))}
        </dd>
      )}
      {prop.about && <dd className="m-prop-about">{prop.about}</dd>}
    </div>
  );
}

/**
 * What a component is made of: one row for each kind of the project's components it draws itself, with what each of
 * that kind says. A press goes to that component's details. It is read from the live example, and from the first
 * state when there is no live one, so it is whatever the component draws right now. With none, there is no section.
 */
function MadeOf({ definition, host }: { definition: DefinitionInfo; host: HTMLElement }) {
  // Read again whenever what the project drew changes.
  useStore((state) => state.drawn);
  const example = host.querySelector(`:scope > [slot="${definition.live ? LIVE_SLOT : stateSlot(0)}"]`);
  const runtime = getRuntime();
  const parts = example instanceof HTMLElement && typeof runtime?.parts === "function" ? runtime.parts(example, undefined, true) : [];
  const kinds = madeOf(parts);
  if (kinds.length === 0) return null;
  return (
    <section className="m-details-section" aria-label="Made of">
      <h2 className="m-details-heading">Made of</h2>
      <div role="list">
        {kinds.map((kind) => {
          const first = parts.find((part) => part.component === kind.component);
          return (
            <ListRow key={kind.component} locked icon={Diamond} note={kind.says.join(", ") || undefined} onClick={() => openDetails(kind.component)}>
              {first ? partName(first) : kind.component}
            </ListRow>
          );
        })}
      </div>
    </section>
  );
}

interface PageProps {
  definition: DefinitionInfo;
  host: HTMLElement;
  page: PageStyle;
  /** Called once everything in it has drawn. */
  onReady: () => void;
}

/** How long the details wait for the next of their examples to draw, in milliseconds. One that never draws anything holds them up no longer than this. */
const PATIENCE = 300;

/**
 * Whether a component's examples have all drawn. How wide and how tall each
 * one is decides where the rest go, so they are shown once they are known,
 * and nothing moves after that.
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

/**
 * Everything a definition says about one component: the live component, what
 * it is for, its controls, every state side by side, and its props. Each
 * picture is dragged to the board: the live one goes down as its controls
 * have it, and a state as that state.
 */
function Page({ definition, host, page, onReady }: PageProps) {
  const theme = useStore(currentBoardTheme);
  // Only what was changed here is kept, so a default that changes in the definition still comes through.
  const [own, setOwn] = useState<Record<string, unknown>>({});
  const values = useMemo(() => controlValues(definition.controls, own), [definition.controls, own]);
  const controls = Object.entries(definition.controls);
  const props = useMemo(() => readProps(definition.props), [definition.props]);
  const [drawn, onDrawn] = useDrawn(definition.states.length + (definition.live ? 1 : 0));
  const change = (patch: Record<string, unknown>) => setOwn((current) => ({ ...current, ...patch }));
  const paint = usePaint(definition.background, theme);
  const look = useMemo<Look>(() => ({ state: undefined, values: own }), [own]);
  // Before the next paint, so the details are never on screen at a height they will not keep.
  useLayoutEffect(() => {
    if (drawn) onReady();
  }, [drawn, onReady]);

  return (
    <>
      <Header name={definition.name} />
      <Scroll className="m-details-body" data-drawn={drawn}>
        {definition.live && (
          <Stage host={host} definition={definition} look={look} live paint={paint}>
            <Example host={host} definition={definition} state={undefined} slot={LIVE_SLOT} values={own} theme={theme} page={page} onChange={change} onDrawn={onDrawn} />
          </Stage>
        )}
        {definition.about && <p className="m-details-about">{definition.about}</p>}
        {definition.live && controls.length > 0 && (
          <div className="m-details-controls">
            {controls.map(([name, control]) => (
              <Property key={name} label={name}>
                <ControlField name={name} control={control} value={values[name]} onChange={(value) => change({ [name]: value })} />
              </Property>
            ))}
          </div>
        )}
        {definition.states.length > 0 && (
          <section className="m-details-section" aria-label="States">
            <h2 className="m-details-heading">States</h2>
            <States definition={definition} host={host} page={page} theme={theme} onDrawn={onDrawn} />
          </section>
        )}
        <MadeOf definition={definition} host={host} />
        {props.length > 0 && (
          <section className="m-details-section" aria-label="Props">
            <h2 className="m-details-heading">Props</h2>
            <dl className="m-details-props">
              {props.map((prop) => (
                <PropRow key={prop.name} prop={prop} />
              ))}
            </dl>
          </section>
        )}
      </Scroll>
    </>
  );
}

/**
 * A component's details, open beside the panel its tile is in, over the
 * board: the live component with its controls, what it is for, every state,
 * and its props. They are made from the component's definition every time,
 * so there is nothing to keep up to date, and they change as the definitions
 * file does. The board under them can still be moved about, and a press on
 * it, or Escape, closes them. While a component rides the pointer they are
 * out of its way, with everything in them kept: put down, it closes them,
 * and given up, it brings them back as they were.
 */
function Sheet({ host, id, leaving }: { host: HTMLElement; id: string; leaving: boolean }) {
  const sheet = useRef<HTMLElement>(null);
  const runtime = useStore((state) => state.runtime);
  const theme = useStore(currentBoardTheme);
  const away = useStore((state) => state.placing !== null);
  // An example sits on the page's background in the board's theme, as a tile does.
  const pageColor = useStore((state) => state.pageColors[theme?.name ?? NO_THEME]);
  // Read once the components have loaded, and again whenever they do: the project's stylesheet arrives with them.
  const page = useMemo<PageStyle>(() => (runtime.status === "loading" ? {} : pageStyle()), [runtime]);
  const definition = runtime.definitions.find((candidate) => candidate.id === id);
  const waiting = runtime.status === "loading";
  // The left panel rolled up still has its header there, so the details stay put as it is.
  const left = useStore(panelReach);

  /** The component whose details have drawn, and whether any have since these opened. */
  const [readyId, setReadyId] = useState<string>();
  const ready = definition ? readyId === id : !waiting;
  const shown = ready || readyId !== undefined;
  const onReady = useCallback(() => setReadyId(id), [id]);

  // The keyboard goes into the details as they open, so Tab starts there.
  useEffect(() => sheet.current?.focus({ preventScroll: true }), []);

  // They are as tall as what they hold. From one component to the next they keep the height they had until the next has drawn, so they change size once and never fold up in between.
  const height = useRef(0);
  useLayoutEffect(() => {
    const element = sheet.current;
    if (!element) return;
    element.style.height = ready || height.current === 0 ? "" : `${height.current}px`;
    if (!ready) return;
    const observer = new ResizeObserver(() => (height.current = element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, [ready]);

  return (
    <>
      {/* Only a shade. The board under it still takes the pointer, to be moved about or to close these (canvas/gestures.ts). */}
      <div className="m-ui m-details-scrim" data-leaving={leaving || away} />
      <section
        ref={sheet}
        role="dialog"
        tabIndex={-1}
        className="m-ui m-surface m-details"
        aria-label={definition?.name ?? id}
        data-shown={shown}
        data-leaving={leaving || away}
        inert={leaving || away}
        style={{ "--m-details-left": `${left}px`,...(pageColor ? { "--m-page": pageColor } : {}) } as CSSProperties}
      >
        {definition ? (
          <Page key={definition.id} definition={definition} host={host} page={page} onReady={onReady} />
        ) : (
          <>
            <Header name={undefined} />
            {!waiting && <EmptyState>No component has the id "{id}".</EmptyState>}
          </>
        )}
      </section>
    </>
  );
}

export function Details({ host }: { host: HTMLElement }) {
  const id = useStore((state) => state.details);
  // The last component is kept for a moment after they close, so they are seen going.
  const shown = usePresence(id);
  return shown.value === null ? null : <Sheet host={host} id={shown.value} leaving={shown.leaving} />;
}
