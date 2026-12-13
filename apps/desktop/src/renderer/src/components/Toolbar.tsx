import { Hand, MousePointer2, type LucideIcon } from "lucide-react";

/** What a press on the canvas does. */
export type Tool = "move" | "hand";

const TOOLS: { id: Tool; label: string; shortcut: string; icon: LucideIcon }[] = [
  { id: "move", label: "Move", shortcut: "V", icon: MousePointer2 },
  { id: "hand", label: "Hand", shortcut: "H", icon: Hand },
];

/** The key that picks a tool, or undefined if the key is not a tool shortcut. */
export function toolForKey(key: string): Tool | undefined {
  return TOOLS.find((tool) => tool.shortcut === key.toUpperCase())?.id;
}

interface ToolbarProps {
  tool: Tool;
  onChange(tool: Tool): void;
}

export function Toolbar({ tool, onChange }: ToolbarProps) {
  return (
    <div
      role="toolbar"
      aria-label="Tools"
      data-canvas-control
      className="absolute bottom-3 left-1/2 flex -translate-x-1/2 cursor-default gap-1 rounded-xl border border-line bg-panel p-1 shadow-lg"
      // Keep presses here from reaching the canvas, where they would clear the selection.
      onPointerDown={(event) => event.stopPropagation()}
    >
      {TOOLS.map(({ id, label, shortcut, icon: Icon }) => (
        <button
          key={id}
          type="button"
          aria-label={label}
          aria-pressed={tool === id}
          title={`${label} (${shortcut})`}
          onClick={() => onChange(id)}
          className="flex size-8 items-center justify-center rounded-lg outline-none hover:bg-hover focus-visible:ring-1 focus-visible:ring-accent aria-pressed:bg-accent aria-pressed:text-white"
        >
          <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
