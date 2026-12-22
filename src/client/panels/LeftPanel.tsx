import { useMemo, useRef, useState, type PointerEvent } from "react";
import { Ellipsis, PanelLeft, PanelLeftClose, Pencil, Plus, Search, Trash2 } from "lucide-react";
import type { DefinitionInfo } from "../../shared/definitions.ts";
import { toWorld } from "../../shared/geometry.ts";
import { addComponent, togglePanel, viewCenter } from "../app/actions.ts";
import { createBoard, deleteBoard, openBoard, renameBoard } from "../app/board.ts";
import { get, set, useStore } from "../app/store.ts";
import { Collapsed, EmptyState, GroupLabel, IconButton, ListRow, Menu, MenuItem, Panel, PanelSection, TextField } from "../ui/index.ts";

function Boards() {
  const boards = useStore((state) => state.boards);
  const current = useStore((state) => state.boardId);
  const renaming = useStore((state) => state.renaming);
  return boards.map((board) =>
    renaming === board.id ? (
      <TextField
        key={board.id}
        label="Board name"
        value={board.name}
        autoFocus
        onChange={(name) => {
          set({ renaming: null });
          void renameBoard(board.id, name);
        }}
        onCancel={() => set({ renaming: null })}
      />
    ) : (
      <ListRow
        key={board.id}
        selected={board.id === current}
        onClick={() => void openBoard(board.id)}
        onDoubleClick={() => set({ renaming: board.id })}
        end={
          <Menu align="start" trigger={(props) => <IconButton icon={Ellipsis} label="Board options" {...props} />}>
            <MenuItem icon={Pencil} onSelect={() => set({ renaming: board.id })}>
              Rename
            </MenuItem>
            <MenuItem icon={Trash2} danger onSelect={() => void deleteBoard(board.id)}>
              Delete
            </MenuItem>
          </Menu>
        }
      >
        {board.name}
      </ListRow>
    ),
  );
}

/** How far a press on a component row travels before it becomes a drag. */
const DRAG_THRESHOLD = 4;

function ComponentRow({ definition }: { definition: DefinitionInfo }) {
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
      // A click puts it in the middle of the view, a step along from the last one so they do not stack.
      const center = viewCenter();
      const count = get().items.filter((item) => item.type === "component").length % 8;
      return addComponent(definition, { x: center.x - 60 + count * 16, y: center.y - 20 + count * 16 });
    }
    const root = event.currentTarget.getRootNode() as ShadowRoot;
    const under = root.elementFromPoint(event.clientX, event.clientY);
    if (!under?.closest(".m-canvas")) return;
    const canvas = under.closest(".m-canvas") as HTMLElement;
    const rect = canvas.getBoundingClientRect();
    addComponent(definition, toWorld(get().camera, { x: event.clientX - rect.left, y: event.clientY - rect.top }));
  };

  return (
    <ListRow grab onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={() => ((press.current = undefined), set({ dragging: null }))}>
      {definition.name}
    </ListRow>
  );
}

function Components() {
  const info = useStore((state) => state.info);
  const runtime = useStore((state) => state.runtime);
  const [query, setQuery] = useState("");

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
          {definitions.map((definition) => (
            <ComponentRow key={definition.id} definition={definition} />
          ))}
        </div>
      ))}
      {groups.length === 0 && <EmptyState>No components match</EmptyState>}
    </>
  );
}

/** The boards of this project and its components, down the left side. */
export function LeftPanel() {
  const open = useStore((state) => state.panels.left);
  const project = useStore((state) => state.info?.project ?? "");
  const name = useStore((state) => state.name);

  if (!open) {
    return (
      <Collapsed side="left">
        <IconButton icon={PanelLeft} label="Show boards and components" shortcut="mod+\" tooltipSide="bottom" onClick={() => togglePanel("left")} />
        <span className="m-collapsed-title">{name}</span>
      </Collapsed>
    );
  }
  return (
    <Panel side="left" title={project} actions={<IconButton icon={PanelLeftClose} label="Hide panel" shortcut="mod+\" tooltipSide="bottom" onClick={() => togglePanel("left")} />}>
      <PanelSection title="Boards" actions={<IconButton icon={Plus} label="New board" tooltipSide="bottom" onClick={() => void createBoard()} />}>
        <Boards />
      </PanelSection>
      <PanelSection title="Components" fill>
        <Components />
      </PanelSection>
    </Panel>
  );
}

/** The name of a component as it follows the pointer from the panel to the canvas. */
export function DragGhost() {
  const dragging = useStore((state) => state.dragging);
  if (!dragging) return null;
  return (
    <div className="m-ui m-drag-ghost" style={{ left: dragging.x, top: dragging.y }}>
      {dragging.name}
    </div>
  );
}
