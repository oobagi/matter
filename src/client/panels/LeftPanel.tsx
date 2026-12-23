import { Ellipsis, LibraryBig, PanelLeft, PanelLeftClose, Pencil, Plus, Trash2 } from "lucide-react";
import { togglePanel } from "../app/actions.ts";
import { createBoard, deleteBoard, openBoard, renameBoard } from "../app/board.ts";
import { closeLibrary, openLibrary } from "../app/library.ts";
import { set, useStore } from "../app/store.ts";
import { Collapsed, IconButton, ListRow, Menu, MenuItem, Panel, PanelSection, TextField } from "../ui/index.ts";
import { Components } from "./Components.tsx";

function Boards() {
  const boards = useStore((state) => state.boards);
  const current = useStore((state) => state.boardId);
  const renaming = useStore((state) => state.renaming);
  const library = useStore((state) => state.library !== null);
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
        selected={board.id === current && !library}
        onClick={() => {
          // From the Library, the board that is open is one step back, with nothing to read again.
          if (library && board.id === current) return closeLibrary();
          closeLibrary();
          void openBoard(board.id);
        }}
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
  const library = useStore((state) => state.library !== null);
  const hasComponents = useStore((state) => state.runtime.definitions.length > 0);

  if (!open) {
    return (
      <Collapsed side="left">
        <IconButton icon={PanelLeft} label="Show boards and components" shortcut="mod+\" tooltipSide="bottom" onClick={() => togglePanel("left")} />
        {/* The board's name, while the board is what is showing. */}
        {!library && <span className="m-collapsed-title">{name}</span>}
      </Collapsed>
    );
  }
  return (
    <Panel side="left" title={project} actions={<IconButton icon={PanelLeftClose} label="Hide panel" shortcut="mod+\" tooltipSide="bottom" onClick={() => togglePanel("left")} />}>
      <PanelSection title="Boards" actions={<IconButton icon={Plus} label="New board" tooltipSide="bottom" onClick={() => void createBoard()} />}>
        <Boards />
      </PanelSection>
      <PanelSection title="Components" fill actions={hasComponents && <IconButton icon={LibraryBig} label="Library" tooltipSide="bottom" pressed={library} onClick={() => (library ? closeLibrary() : openLibrary())} />}>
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
