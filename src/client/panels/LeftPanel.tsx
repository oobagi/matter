import { Ellipsis, PanelLeft, PanelLeftClose, Pencil, Plus, Trash2 } from "lucide-react";
import { togglePanel } from "../app/actions.ts";
import { createBoard, deleteBoard, openBoard, renameBoard } from "../app/board.ts";
import { closeDetails } from "../app/details.ts";
import { foldOf, setLeftTab, toggleFold } from "../app/sidebar.ts";
import { set, useStore } from "../app/store.ts";
import { Collapsed, IconButton, ListRow, Menu, MenuItem, Panel, PanelSection, Tabs, TextField, usePresence } from "../ui/index.ts";
import { Components } from "./Components.tsx";
import { Layers } from "./Layers.tsx";

const TABS = [
  { value: "layers", label: "Layers" },
  { value: "components", label: "Components" },
] as const;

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
        onClick={() => {
          // A board is what was asked for, so a component's details give way to it.
          closeDetails();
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

/**
 * Down the left side, on two tabs. Layers has the project's boards and what
 * is on the one that is open. Components has the project's components.
 */
export function LeftPanel({ host }: { host: HTMLElement }) {
  const open = useStore((state) => state.panels.left);
  const project = useStore((state) => state.info?.project ?? "");
  const name = useStore((state) => state.name);
  const tab = useStore((state) => state.leftTab);
  const folded = useStore((state) => state.folded);
  const shown = usePresence(open ? true : null);

  return (
    <>
      {!open && (
        <Collapsed side="left">
          <IconButton icon={PanelLeft} label="Show layers and components" shortcut="mod+\" tooltipSide="bottom" onClick={() => togglePanel("left")} />
          <span className="m-collapsed-title">{name}</span>
        </Collapsed>
      )}
      {shown.value && (
        <Panel
          side="left"
          title={project}
          leaving={shown.leaving}
          actions={<IconButton icon={PanelLeftClose} label="Hide panel" shortcut="mod+\" tooltipSide="bottom" onClick={() => togglePanel("left")} />}
          bar={<Tabs label="Show" value={tab} options={TABS} onChange={setLeftTab} />}
        >
          {tab === "layers" ? (
            <>
              <PanelSection
                title="Boards"
                fold={foldOf(folded, "boards")}
                actions={
                  <IconButton
                    icon={Plus}
                    label="New board"
                    tooltipSide="bottom"
                    onClick={() => {
                      // The new board shows in the list, so the list is opened for it.
                      toggleFold("boards", false);
                      void createBoard();
                    }}
                  />
                }
              >
                <Boards />
              </PanelSection>
              <PanelSection title="Layers" fill fold={foldOf(folded, "layers")}>
                <Layers />
              </PanelSection>
            </>
          ) : (
            <PanelSection fill>
              <Components host={host} />
            </PanelSection>
          )}
        </Panel>
      )}
    </>
  );
}
