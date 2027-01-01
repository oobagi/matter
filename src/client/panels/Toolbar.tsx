import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Hand, Image, Monitor, MousePointer2, Play, Plus, Redo2, SquareDashed, StickyNote, Type, Undo2 } from "lucide-react";
import type { Theme } from "../../shared/config.ts";
import { setDraw, setTool, zoomStep, zoomTo } from "../app/actions.ts";
import { redo, setBoardTheme, undo, zoomToFit } from "../app/board.ts";
import { newScreen } from "../app/layout.ts";
import { endPreview, previewName, startPreview } from "../app/preview.ts";
import { SHORTCUT_COLUMNS, shortcutsIn } from "../app/shortcut-list.ts";
import { isNarrow, panelReach } from "../app/sidebar.ts";
import { get, set, useStore, type Tool } from "../app/store.ts";
import { currentBoardTheme } from "../app/themes.ts";
import { Button, IconButton, Kbd, Menu, MenuItem, Popover, SegmentedControl, Separator, type IconType } from "../ui/index.ts";
import { LINE_ICONS, LINE_OPTIONS, SHAPE_ICONS, SHAPE_OPTIONS } from "./kinds.ts";

interface ToolEntry {
  tool: Tool;
  icon: IconType;
  label: string;
  shortcut: string;
}

/** The tools that put one kind of thing down. Shape and Connector each stand for several. */
const NOTE: ToolEntry = { tool: "note", icon: StickyNote, label: "Note", shortcut: "n" };
const TEXT: ToolEntry = { tool: "text", icon: Type, label: "Text", shortcut: "t" };
const SECTION: ToolEntry = { tool: "section", icon: SquareDashed, label: "Section", shortcut: "s" };
const IMAGE: ToolEntry = { tool: "image", icon: Image, label: "Image", shortcut: "i" };
/** The ones that are behind Add on a phone. */
const PLACES: readonly ToolEntry[] = [SECTION, IMAGE];

const stay = () => {};

/**
 * A tool that stands for several kinds: its button shows the kind used last, which is what a press puts down,
 * and while the tool is on the kinds are in a row over it, to pick another. The row goes when the tool does.
 */
function KindTool<T extends string>({ entry, on, kind, kinds, onKind }: { entry: ToolEntry; on: boolean; kind: T; kinds: readonly { value: T; label: string; icon: IconType }[]; onKind: (kind: T) => void }) {
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <IconButton ref={button} size="large" icon={entry.icon} label={entry.label} shortcut={entry.shortcut} pressed={on} onClick={() => setTool(entry.tool)} />
      <Popover open={on} onClose={stay} pinned anchor={button} label={entry.label} size="compact" side="top" align="center" gap={16}>
        <SegmentedControl size="large" label={entry.label} value={kind} options={kinds} onChange={onKind} />
      </Popover>
    </>
  );
}

/** The sheet of shortcuts, over the view bar. Its menu opens it, and so does the `?` key. */
function Help({ bar }: { bar: RefObject<HTMLElement | null> }) {
  const open = useStore((state) => state.help);
  const close = useCallback(() => set({ help: false }), []);
  return (
    <Popover open={open} onClose={close} anchor={bar} label="Shortcuts" side="top" align="end" className="m-help">
      {SHORTCUT_COLUMNS.map((groups) => (
        <div key={groups.join()} className="m-help-column">
          {groups.map((group) => (
            <section key={group} aria-label={group}>
              <h3 className="m-help-title">{group}</h3>
              <dl>
                {shortcutsIn(group).map((shortcut) => (
                  <div key={shortcut.label} className="m-help-row">
                    <dt>{shortcut.label}</dt>
                    <dd>
                      {shortcut.keys.split(",").map((keys) => (
                        <Kbd key={keys} shortcut={keys} />
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      ))}
    </Popover>
  );
}

const NO_THEMES: readonly Theme[] = [];

/** The room kept clear between the two bars, and at both ends of the row they are in. */
const GAP = 8;
const EDGE = 12;

/** How the bars along the bottom fit the window: side by side with the left panel reaching down past them, side by side under it, or one over the other. */
export type DockFit = "wide" | "lifted" | "stacked";

/** What is put down whole, behind one button on a phone, where the row has no room for all of it: a screen, a section, a picture. The button is on while one of its tools is. */
function Add({ tool }: { tool: Tool }) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const pick = (what: () => void) => () => {
    close();
    what();
  };
  return (
    <>
      <IconButton ref={button} size="large" icon={Plus} label="Add" pressed={PLACES.some((entry) => entry.tool === tool)} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(!open)} />
      <Popover open={open} onClose={close} anchor={button} label="Add" size="compact" side="top" align="center">
        <IconButton size="large" icon={Monitor} label="Screen" onClick={pick(newScreen)} />
        {PLACES.map((entry) => (
          <IconButton key={entry.tool} size="large" icon={entry.icon} label={entry.label} onClick={pick(() => setTool(entry.tool))} />
        ))}
      </Popover>
    </>
  );
}

/**
 * The tools, in the middle of the bottom of the canvas, every one an icon: how the board is picked and moved, the
 * places things go, and what is put on the board around them. Screen makes one at a press. On a phone one finger
 * already moves the board, so Hand is not here, and what is put down whole is behind Add. In Preview the bar is only
 * the way back, with the name of the screen that is shown.
 */
function Tools() {
  const tool = useStore((state) => state.tool);
  const draw = useStore((state) => state.draw);
  const previewing = useStore(previewName);
  const narrow = useStore(isNarrow);

  if (tool === "interact") {
    return (
      <div className="m-ui m-surface m-toolbar" data-bar="tools" role="toolbar" aria-label="Preview">
        {previewing !== undefined && <span className="m-toolbar-name">{previewing}</span>}
        <Button variant="primary" size="large" onClick={endPreview}>
          Back to editing
          <Kbd shortcut="esc" />
        </Button>
      </div>
    );
  }

  const button = (entry: ToolEntry) => <IconButton size="large" icon={entry.icon} label={entry.label} shortcut={entry.shortcut} pressed={tool === entry.tool} onClick={() => setTool(entry.tool)} />;

  return (
    <div className="m-ui m-surface m-toolbar" data-bar="tools" role="toolbar" aria-label="Tools">
      <IconButton size="large" icon={MousePointer2} label="Select" shortcut="v" pressed={tool === "select"} onClick={() => setTool("select")} />
      {!narrow && (
        <>
          <IconButton size="large" icon={Hand} label="Hand" shortcut="h" pressed={tool === "hand"} onClick={() => setTool("hand")} />
          <Separator direction="vertical" />
          <IconButton size="large" icon={Monitor} label="Screen" shortcut="f" onClick={newScreen} />
          {button(SECTION)}
          <Separator direction="vertical" />
        </>
      )}
      {button(NOTE)}
      {button(TEXT)}
      <KindTool entry={{ tool: "shape", icon: SHAPE_ICONS[draw.shape], label: "Shape", shortcut: "r" }} on={tool === "shape"} kind={draw.shape} kinds={SHAPE_OPTIONS} onKind={(shape) => setDraw({ shape })} />
      <KindTool entry={{ tool: "arrow", icon: LINE_ICONS[draw.line], label: "Connector", shortcut: "a" }} on={tool === "arrow"} kind={draw.line} kinds={LINE_OPTIONS} onKind={(line) => setDraw({ line })} />
      {narrow ? <Add tool={tool} /> : button(IMAGE)}
    </div>
  );
}

/**
 * The one menu of the view, which the percent opens: how far in the board is, the project's themes, and the
 * shortcuts. Each of these is here and nowhere else. On a phone two fingers zoom and there are no keys, so it is
 * shorter there, and it opens under the bar.
 */
function ViewMenu({ bar, narrow }: { bar: RefObject<HTMLElement | null>; narrow: boolean }) {
  const zoom = useStore((state) => state.camera.z);
  const themes = useStore((state) => state.info?.themes) ?? NO_THEMES;
  const theme = useStore(currentBoardTheme);
  const percent = `${Math.round(zoom * 100)}%`;
  const item = (label: string, shortcut: string, onSelect: () => void) => (
    <MenuItem indent {...(narrow ? {} : { shortcut })} onSelect={onSelect}>
      {label}
    </MenuItem>
  );
  return (
    <Menu
      anchor={bar}
      side={narrow ? "bottom" : "top"}
      align="end"
      gap={4}
      trigger={(props) => (
        <Button variant="ghost" size="large" className="m-zoom-value" aria-label={`View, ${percent}`} {...props}>
          {percent}
        </Button>
      )}
    >
      {!narrow && item("Zoom in", "mod+=", () => zoomStep(1))}
      {!narrow && item("Zoom out", "mod+-", () => zoomStep(-1))}
      {item("Zoom to fit", "shift+1", () => zoomToFit())}
      {item("100%", "mod+0", () => zoomTo(1))}
      {!narrow && item("50%", "shift+3", () => zoomTo(0.5))}
      {!narrow && item("200%", "shift+4", () => zoomTo(2))}
      {/* A project with one theme has nothing to choose. */}
      {themes.length > 1 && <Separator direction="horizontal" />}
      {themes.length > 1 &&
        themes.map((choice) => (
          <MenuItem key={choice.name} checked={choice === theme} onSelect={() => setBoardTheme(choice.name)}>
            {choice.name}
          </MenuItem>
        ))}
      {!narrow && <Separator direction="horizontal" />}
      {!narrow && item("Shortcuts", "?", () => set({ help: true }))}
    </Menu>
  );
}

/** Back and forward, how the board is looked at, and Preview: in the bottom right corner, and on a phone at the top right. In Preview only the percent is left. */
export function View() {
  const bar = useRef<HTMLDivElement>(null);
  const canUndo = useStore((state) => state.canUndo);
  const canRedo = useStore((state) => state.canRedo);
  const previewing = useStore((state) => state.tool === "interact");
  const narrow = useStore(isNarrow);
  return (
    <div
      ref={bar}
      className="m-ui m-surface m-toolbar"
      data-bar="view"
      role="toolbar"
      aria-label="View"
      // The sheet of shortcuts opens from this bar, so a press on the bar would leave it open. One in the sheet itself comes by here too, and does.
      onPointerDownCapture={(event) => {
        if (get().help && event.currentTarget.contains(event.target as Node)) set({ help: false });
      }}
    >
      {!previewing && (
        <>
          <IconButton size="large" icon={Undo2} label="Undo" shortcut="mod+z" disabled={!canUndo} onClick={undo} />
          <IconButton size="large" icon={Redo2} label="Redo" shortcut="mod+shift+z" disabled={!canRedo} onClick={redo} />
          <Separator direction="vertical" />
        </>
      )}
      <ViewMenu bar={bar} narrow={narrow} />
      {!previewing && (
        <>
          <Separator direction="vertical" />
          <IconButton size="large" icon={Play} label="Preview" shortcut="p" onClick={() => startPreview()} />
        </>
      )}
      <Help bar={bar} />
    </div>
  );
}

/**
 * The bars along the bottom of the canvas: the tools, and the view bar in
 * the corner. The tools sit in the middle of the window while there is room,
 * and move over before they would touch the view bar. `onFit` is told how
 * they fit, so the left panel can end above them in a window too narrow for
 * it to reach down beside the tools, and above both rows in one too narrow
 * for the two bars side by side. On a phone the tools have the bottom to
 * themselves, and the view bar is in the line at the top (`TopLine.tsx`).
 */
export function Dock({ onFit }: { onFit: (fit: DockFit) => void }) {
  const dock = useRef<HTMLDivElement>(null);
  const reach = useStore(panelReach);
  const narrow = useStore(isNarrow);
  useLayoutEffect(() => {
    if (narrow) return onFit("wide");
    const element = dock.current;
    const [tools, view] = element ? [...element.children] : [];
    if (!element || !(tools instanceof HTMLElement) || !(view instanceof HTMLElement)) return;
    const fit = () => {
      // How wide each bar is does not depend on how they fit, so reading them here never feeds back.
      const room = element.offsetWidth;
      if (room < tools.scrollWidth + GAP + view.offsetWidth) return onFit("stacked");
      const share = (room - tools.offsetWidth - 2 * GAP) / 2;
      const before = share >= view.offsetWidth ? share : room - tools.offsetWidth - view.offsetWidth - 2 * GAP;
      onFit(EDGE + before + GAP < reach ? "lifted" : "wide");
    };
    const observer = new ResizeObserver(fit);
    for (const watched of [element, tools, view]) observer.observe(watched);
    fit();
    return () => observer.disconnect();
  }, [onFit, reach, narrow]);
  return (
    <div ref={dock} className="m-dock">
      <Tools />
      {!narrow && <View />}
    </div>
  );
}
