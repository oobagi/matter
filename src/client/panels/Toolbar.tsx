import { Hand, Image, Minus, Monitor, MousePointer2, MoveUpRight, Plus, Redo2, SquareDashed, StickyNote, Type, Undo2, type LucideIcon } from "lucide-react";
import { setTool, zoomStep, zoomTo } from "../app/actions.ts";
import { redo, undo, zoomToFit } from "../app/board.ts";
import { pickImages } from "../app/shortcuts.ts";
import { useStore, type Tool } from "../app/store.ts";
import { Button, IconButton, Menu, MenuItem, Separator } from "../ui/index.ts";

const TOOLS: readonly { tool: Tool; icon: LucideIcon; label: string; shortcut: string }[] = [
  { tool: "note", icon: StickyNote, label: "Note", shortcut: "n" },
  { tool: "text", icon: Type, label: "Text", shortcut: "t" },
  { tool: "section", icon: SquareDashed, label: "Section", shortcut: "s" },
  { tool: "frame", icon: Monitor, label: "Frame", shortcut: "f" },
  { tool: "arrow", icon: MoveUpRight, label: "Arrow", shortcut: "a" },
];

/** The tools, undo and redo, and the zoom, along the bottom of the canvas. */
export function Toolbar() {
  const tool = useStore((state) => state.tool);
  const canUndo = useStore((state) => state.canUndo);
  const canRedo = useStore((state) => state.canRedo);
  const zoom = useStore((state) => state.camera.z);

  return (
    <div className="m-ui m-surface m-toolbar" role="toolbar" aria-label="Tools">
      <IconButton size="large" icon={MousePointer2} label="Select" shortcut="v" pressed={tool === "select"} onClick={() => setTool("select")} />
      <IconButton size="large" icon={Hand} label="Hand" shortcut="h" pressed={tool === "hand"} onClick={() => setTool("hand")} />
      <Separator direction="vertical" />
      {TOOLS.map((entry) => (
        <IconButton key={entry.tool} size="large" icon={entry.icon} label={entry.label} shortcut={entry.shortcut} pressed={tool === entry.tool} onClick={() => setTool(entry.tool)} />
      ))}
      <IconButton size="large" icon={Image} label="Image" shortcut="i" onClick={pickImages} onFocus={(event) => event.currentTarget.blur()} />
      <Separator direction="vertical" />
      <IconButton size="large" icon={Undo2} label="Undo" shortcut="mod+z" disabled={!canUndo} onClick={undo} />
      <IconButton size="large" icon={Redo2} label="Redo" shortcut="mod+shift+z" disabled={!canRedo} onClick={redo} />
      <Separator direction="vertical" />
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
    </div>
  );
}
