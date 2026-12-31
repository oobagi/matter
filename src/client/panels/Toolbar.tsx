import { useCallback, useLayoutEffect, useRef } from "react";
import { CircleQuestionMark, Hand, Image, Minus, Monitor, MousePointer2, Play, Plus, Redo2, SquareDashed, StickyNote, Type, Undo2 } from "lucide-react";
import type { Theme } from "../../shared/config.ts";
import { setDraw, setTool, zoomStep, zoomTo } from "../app/actions.ts";
import { redo, setBoardTheme, undo, zoomToFit } from "../app/board.ts";
import { newScreen } from "../app/layout.ts";
import { endPreview, previewName, startPreview } from "../app/preview.ts";
import { SHORTCUT_COLUMNS, shortcutsIn } from "../app/shortcut-list.ts";
import { isNarrow, panelReach } from "../app/sidebar.ts";
import { set, useStore, type Tool } from "../app/store.ts";
import { currentBoardTheme } from "../app/themes.ts";
import { Button, IconButton, Kbd, Menu, MenuItem, Popover, SegmentedControl, Separator, type IconType } from "../ui/index.ts";
import { LINE_ICONS, LINE_OPTIONS, SHAPE_ICONS, SHAPE_OPTIONS } from "./kinds.ts";
import { ThemeButton } from "./ThemeButton.tsx";

interface ToolEntry {
  tool: Tool;
  icon: IconType;
  label: string;
  shortcut: string;
}

/** The tools that put one kind of thing down on the board around a screen. Shape and Connector, which come between these, each stand for several. */
const WRITING: readonly ToolEntry[] = [
  { tool: "note", icon: StickyNote, label: "Note", shortcut: "n" },
  { tool: "text", icon: Type, label: "Text", shortcut: "t" },
];
const PLACES: readonly ToolEntry[] = [
  { tool: "section", icon: SquareDashed, label: "Section", shortcut: "s" },
  { tool: "image", icon: Image, label: "Image", shortcut: "i" },
];

const stay = () => {};

/**
 * A tool that stands for several kinds: its button shows the kind used last, which is what a press puts down,
 * and while the tool is on the kinds are in a row over it, to pick another. The row goes when the tool does.
 */
function KindTool<T extends string>({ entry, on, kind, kinds, onKind }: { entry: ToolEntry; on: boolean; kind: T; kinds: readonly { value: T; label: string; icon: IconType }[]; onKind: (kind: T) => void }) {
  const button = useRef<HTMLButtonElement>(null);
  // In a narrow window the view bar is over the tools, and the kinds go over that.
  const narrow = useStore(isNarrow);
  return (
    <>
      <IconButton ref={button} size="large" icon={entry.icon} label={entry.label} shortcut={entry.shortcut} pressed={on} onClick={() => setTool(entry.tool)} />
      <Popover open={on} onClose={stay} pinned anchor={button} label={entry.label} size="compact" side="top" align="center" gap={narrow ? 72 : 16}>
        <SegmentedControl size="large" label={entry.label} value={kind} options={kinds} onChange={onKind} />
      </Popover>
    </>
  );
}

/** The question mark at the end of the view bar, and the sheet of shortcuts it opens. The `?` key opens it too. */
function Help() {
  const open = useStore((state) => state.help);
  const button = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => set({ help: false }), []);
  return (
    <>
      <IconButton ref={button} size="large" icon={CircleQuestionMark} label="Shortcuts" shortcut="?" pressed={open} aria-haspopup="dialog" onClick={() => set({ help: !open })} />
      <Popover open={open} onClose={close} anchor={button} label="Shortcuts" side="top" align="end" className="m-help">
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
    </>
  );
}

const NO_THEMES: readonly Theme[] = [];

/** The theme the board is shown in, in a project whose config names more than one. Any other project sees nothing here. */
function BoardTheme() {
  const themes = useStore((state) => state.info?.themes) ?? NO_THEMES;
  const theme = useStore(currentBoardTheme);
  if (themes.length < 2) return null;
  return (
    <>
      <ThemeButton theme={theme} onPick={setBoardTheme} size="large" side="top" align="end" shortcut="alt+m" />
      <Separator direction="vertical" />
    </>
  );
}

/** The room kept clear between the two bars, and at both ends of the row they are in. */
const GAP = 8;
const EDGE = 12;

/** How the bars along the bottom fit the window: side by side with the left panel reaching down past them, side by side under it, or one over the other. */
export type DockFit = "wide" | "lifted" | "stacked";

/**
 * The tools, in the middle of the bottom of the canvas. Two of them have their word on them, since they are what a
 * screen is made and tried with: Screen makes one at a press, and Preview runs it. The rest are for the board around
 * a screen. In a window too narrow for the bar the two words go, and their tooltips still say them. In Preview the bar is only the way back, with the name of the screen that is shown.
 */
function Tools() {
  const tool = useStore((state) => state.tool);
  const canUndo = useStore((state) => state.canUndo);
  const canRedo = useStore((state) => state.canRedo);
  const draw = useStore((state) => state.draw);
  const previewing = useStore(previewName);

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

  return (
    <div className="m-ui m-surface m-toolbar m-tools" data-bar="tools" role="toolbar" aria-label="Tools">
      <IconButton size="large" icon={MousePointer2} label="Select" shortcut="v" pressed={tool === "select"} onClick={() => setTool("select")} />
      <IconButton size="large" icon={Hand} label="Hand" shortcut="h" pressed={tool === "hand"} onClick={() => setTool("hand")} />
      <Separator direction="vertical" />
      {/* In a narrow window the tools are in two rows, and Screen leads the second: the two whose kinds open over them stay in the first. */}
      <Button variant="ghost" size="large" icon={Monitor} tip="New screen" shortcut="f" aria-label="Screen" data-row="second" onClick={newScreen}>
        <span className="m-toolbar-word">Screen</span>
      </Button>
      <Separator direction="vertical" />
      {WRITING.map((entry) => (
        <IconButton key={entry.tool} size="large" icon={entry.icon} label={entry.label} shortcut={entry.shortcut} pressed={tool === entry.tool} onClick={() => setTool(entry.tool)} />
      ))}
      <KindTool entry={{ tool: "shape", icon: SHAPE_ICONS[draw.shape], label: "Shape", shortcut: "r" }} on={tool === "shape"} kind={draw.shape} kinds={SHAPE_OPTIONS} onKind={(shape) => setDraw({ shape })} />
      <KindTool entry={{ tool: "arrow", icon: LINE_ICONS[draw.line], label: "Connector", shortcut: "a" }} on={tool === "arrow"} kind={draw.line} kinds={LINE_OPTIONS} onKind={(line) => setDraw({ line })} />
      {PLACES.map((entry) => (
        <IconButton key={entry.tool} size="large" icon={entry.icon} label={entry.label} shortcut={entry.shortcut} pressed={tool === entry.tool} data-row="second-after" onClick={() => setTool(entry.tool)} />
      ))}
      <Separator direction="vertical" />
      <IconButton size="large" icon={Undo2} label="Undo" shortcut="mod+z" disabled={!canUndo} data-row="second-after" onClick={undo} />
      <IconButton size="large" icon={Redo2} label="Redo" shortcut="mod+shift+z" disabled={!canRedo} data-row="second-after" onClick={redo} />
      <Separator direction="vertical" />
      <Button variant="secondary" size="large" icon={Play} tip="Preview" shortcut="p" aria-label="Preview" data-row="second-after" onClick={() => startPreview()}>
        <span className="m-toolbar-word">Preview</span>
      </Button>
    </div>
  );
}

/** How the board is looked at, in the bottom right corner: the zoom, the project's themes, and the shortcuts. */
function View() {
  const zoom = useStore((state) => state.camera.z);
  return (
    <div className="m-ui m-surface m-toolbar" data-bar="view" role="toolbar" aria-label="View">
      <IconButton size="large" icon={Minus} label="Zoom out" shortcut="mod+-" onClick={() => zoomStep(-1)} />
      <Menu
        side="top"
        align="center"
        trigger={(props) => (
          <Button variant="ghost" className="m-zoom-value" aria-label="Zoom" {...props}>
            {Math.round(zoom * 100)}%
          </Button>
        )}
      >
        <MenuItem shortcut="shift+1" onSelect={() => zoomToFit()}>
          Zoom to fit
        </MenuItem>
        <MenuItem shortcut="mod+0" onSelect={() => zoomTo(1)}>
          Zoom to 100%
        </MenuItem>
        <MenuItem shortcut="shift+3" onSelect={() => zoomTo(0.5)}>
          Zoom to 50%
        </MenuItem>
        <MenuItem shortcut="shift+4" onSelect={() => zoomTo(2)}>
          Zoom to 200%
        </MenuItem>
      </Menu>
      <IconButton size="large" icon={Plus} label="Zoom in" shortcut="mod+=" onClick={() => zoomStep(1)} />
      <Separator direction="vertical" />
      <BoardTheme />
      <Help />
    </div>
  );
}

/**
 * The two bars along the bottom of the canvas. The tools sit in the middle of
 * the window while there is room, and move over before they would touch the
 * view bar. `onFit` is told how they fit, so the panels can end above them
 * in a window too narrow for the left panel to reach down beside the tools,
 * and above both rows in one too narrow for the two bars side by side.
 */
export function Dock({ onFit }: { onFit: (fit: DockFit) => void }) {
  const dock = useRef<HTMLDivElement>(null);
  const reach = useStore((state) => panelReach("left", state));
  useLayoutEffect(() => {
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
  }, [onFit, reach]);
  return (
    <div ref={dock} className="m-dock">
      <Tools />
      <View />
    </div>
  );
}
