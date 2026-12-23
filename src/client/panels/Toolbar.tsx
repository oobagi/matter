import { useCallback, useLayoutEffect, useRef } from "react";
import { CircleQuestionMark, Hand, Image, Minus, Monitor, MousePointer2, MoveUpRight, Pencil, Play, Plus, Redo2, SquareDashed, StickyNote, SwatchBook, Type, Undo2, type LucideIcon } from "lucide-react";
import type { Theme } from "../../shared/config.ts";
import { setTool, zoomStep, zoomTo } from "../app/actions.ts";
import { redo, setBoardTheme, undo, zoomToFit } from "../app/board.ts";
import { SHORTCUT_COLUMNS, shortcutsIn } from "../app/shortcut-list.ts";
import { set, useStore, type Tool } from "../app/store.ts";
import { currentBoardTheme } from "../app/themes.ts";
import { toggleTokens } from "../app/tokens.ts";
import { Button, IconButton, Kbd, Menu, MenuItem, Popover, SegmentedControl, Separator } from "../ui/index.ts";
import { ThemeButton } from "./ThemeButton.tsx";

const TOOLS: readonly { tool: Tool; icon: LucideIcon; label: string; shortcut: string }[] = [
  { tool: "note", icon: StickyNote, label: "Note", shortcut: "n" },
  { tool: "text", icon: Type, label: "Text", shortcut: "t" },
  { tool: "section", icon: SquareDashed, label: "Section", shortcut: "s" },
  { tool: "frame", icon: Monitor, label: "Frame", shortcut: "f" },
  { tool: "arrow", icon: MoveUpRight, label: "Arrow", shortcut: "a" },
  { tool: "image", icon: Image, label: "Image", shortcut: "i" },
];

/** What the board is for right now: arranging it, or using the components on it. */
const MODES = [
  { value: "edit", icon: Pencil, label: "Edit", shortcut: "v" },
  { value: "interact", icon: Play, label: "Interact", shortcut: "p" },
] as const;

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

/**
 * What the project's config adds to the view bar: the theme the board is shown
 * in, when it names more than one, and the Tokens panel, when it names a
 * token stylesheet. A project that names neither sees nothing here.
 */
function Project() {
  const themes = useStore((state) => state.info?.themes) ?? NO_THEMES;
  const theme = useStore(currentBoardTheme);
  const hasTokens = useStore((state) => (state.info?.tokens.length ?? 0) > 0);
  const tokensOpen = useStore((state) => state.tokens.open);
  const unsaved = useStore((state) => Object.keys(state.tokens.edits).length > 0);
  if (themes.length < 2 && !hasTokens) return null;
  return (
    <>
      <ThemeButton theme={theme} onPick={setBoardTheme} size="large" side="top" align="end" />
      {hasTokens && <IconButton size="large" icon={SwatchBook} label={unsaved ? "Tokens, with unsaved changes" : "Tokens"} pressed={tokensOpen} data-unsaved={unsaved} onClick={toggleTokens} />}
      <Separator direction="vertical" />
    </>
  );
}

/** How far the left panel reaches from the left edge of the window, with the room kept clear beside it. */
const LEFT_PANEL_REACH = 268;
/** The room kept clear between the two bars, and at both ends of the row they are in. */
const GAP = 8;
const EDGE = 12;

/** How the bars along the bottom fit the window: side by side with the left panel reaching down past them, side by side under it, or one over the other. */
export type DockFit = "wide" | "lifted" | "stacked";

/** Edit or Interact, the tools, and undo and redo, in the middle of the bottom of the canvas. */
function Tools() {
  const tool = useStore((state) => state.tool);
  const mode = tool === "interact" ? "interact" : "edit";
  const canUndo = useStore((state) => state.canUndo);
  const canRedo = useStore((state) => state.canRedo);

  return (
    <div className="m-ui m-surface m-toolbar" data-bar="tools" role="toolbar" aria-label="Tools">
      <SegmentedControl
        size="large"
        label="Mode"
        value={mode}
        options={MODES}
        // Every tool but Interact is part of Edit, so pressing Edit again leaves the tool that is on alone.
        onChange={(next) => next !== mode && setTool(next === "interact" ? "interact" : "select")}
      />
      <Separator direction="vertical" />
      <IconButton size="large" icon={MousePointer2} label="Select" shortcut="v" pressed={tool === "select"} onClick={() => setTool("select")} />
      <IconButton size="large" icon={Hand} label="Hand" shortcut="h" pressed={tool === "hand"} onClick={() => setTool("hand")} />
      <Separator direction="vertical" />
      {TOOLS.map((entry) => (
        <IconButton key={entry.tool} size="large" icon={entry.icon} label={entry.label} shortcut={entry.shortcut} pressed={tool === entry.tool} onClick={() => setTool(entry.tool)} />
      ))}
      <Separator direction="vertical" />
      <IconButton size="large" icon={Undo2} label="Undo" shortcut="mod+z" disabled={!canUndo} onClick={undo} />
      <IconButton size="large" icon={Redo2} label="Redo" shortcut="mod+shift+z" disabled={!canRedo} onClick={redo} />
    </div>
  );
}

/** How the board is looked at, in the bottom right corner: the zoom, the project's themes and tokens, and the shortcuts. */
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
        <MenuItem onSelect={() => zoomTo(0.5)}>Zoom to 50%</MenuItem>
        <MenuItem onSelect={() => zoomTo(2)}>Zoom to 200%</MenuItem>
      </Menu>
      <IconButton size="large" icon={Plus} label="Zoom in" shortcut="mod+=" onClick={() => zoomStep(1)} />
      <Separator direction="vertical" />
      <Project />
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
      onFit(EDGE + before + GAP < LEFT_PANEL_REACH ? "lifted" : "wide");
    };
    const observer = new ResizeObserver(fit);
    for (const watched of [element, tools, view]) observer.observe(watched);
    fit();
    return () => observer.disconnect();
  }, [onFit]);
  return (
    <div ref={dock} className="m-dock">
      <Tools />
      <View />
    </div>
  );
}
