import { Ellipsis, PanelLeft, PanelLeftClose, Pencil, Plus, Trash2 } from "lucide-react";
import { togglePanel } from "../app/actions.ts";
import { createBoard, deleteBoard, openBoard, renameBoard } from "../app/board.ts";
import { set, useStore } from "../app/store.ts";
import { Collapsed, IconButton, ListRow, Menu, MenuItem, Panel, PanelSection, TextField } from "../ui/index.ts";
import { Components } from "./Components.tsx";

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

/** The boards of this project and its components, down the left side. */
export function LeftPanel({ host }: { host: HTMLElement }) {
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
        <Components host={host} />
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
