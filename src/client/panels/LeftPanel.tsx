import { Ellipsis, PanelLeft, Pencil, Plus, Trash2 } from "lucide-react";
import { togglePanel } from "../app/actions.ts";
import { createBoard, deleteBoard, openBoard, renameBoard } from "../app/board.ts";
import { closeDetails } from "../app/details.ts";
import { foldOf, PANEL_WIDTHS, setLeftTab, setPanelWidth, shownWidth, toggleFold } from "../app/sidebar.ts";
import { set, useStore, type LeftTab } from "../app/store.ts";
import { revertTokens, saveTokens } from "../app/tokens.ts";
import { Button, IconButton, ListRow, Menu, MenuItem, Panel, PanelBar, PanelSection, Scroll, Tabs, TextField } from "../ui/index.ts";
import { Components } from "./Components.tsx";
import { Layers } from "./Layers.tsx";
import { Tokens } from "./Tokens.tsx";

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

/** Layers: the project's boards, and under them what is on the open one. */
function LayersTab() {
  const folded = useStore((state) => state.folded);
  return (
    <Scroll>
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
      <PanelSection title="Layers" fold={foldOf(folded, "layers")}>
        <Layers />
      </PanelSection>
    </Scroll>
  );
}

/** Unsaved changes to tokens, and the buttons that write them or drop them. They are at the bottom of the panel on every tab, so what is unsaved is never out of sight. */
function UnsavedTokens({ count }: { count: number }) {
  const saving = useStore((state) => state.tokens.saving);
  return (
    <>
      <span className="m-unsaved" role="status">
        {count === 1 ? "1 unsaved token" : `${count} unsaved tokens`}
      </span>
      <Button variant="ghost" disabled={saving} onClick={revertTokens}>
        Revert
      </Button>
      <Button variant="primary" disabled={saving} onClick={() => void saveTokens()}>
        Save
      </Button>
    </>
  );
}

/**
 * Down the left side, on three tabs. Components has the project's components,
 * which is where a screen is built from, so it comes first. Layers has the
 * project's boards and what is on the one that is open. Tokens has its design
 * tokens, in a project whose config names a stylesheet of them.
 */
export function LeftPanel({ host }: { host: HTMLElement }) {
  const open = useStore((state) => state.panels.left);
  const info = useStore((state) => state.info);
  const name = useStore((state) => state.name);
  const wanted = useStore((state) => state.leftTab);
  const unsaved = useStore((state) => Object.keys(state.tokens.edits).length);
  const width = useStore((state) => shownWidth(state, "left"));
  const hasTokens = (info?.tokens.length ?? 0) > 0;
  const tab = wanted === "tokens" && !hasTokens ? "components" : wanted;
  const tabs: readonly { value: LeftTab; label: string; marked?: boolean; note?: string }[] = [
    { value: "components", label: "Components" },
    { value: "layers", label: "Layers" },
    ...(hasTokens ? [{ value: "tokens" as const, label: "Tokens", marked: unsaved > 0, note: "with unsaved changes" }] : []),
  ];

  return (
    <Panel
      side="left"
      title={info?.project ?? ""}
      shutTitle={name}
      open={open}
      width={width}
      edge={{ min: PANEL_WIDTHS.left.min, max: PANEL_WIDTHS.left.max, onResize: (next) => setPanelWidth("left", next) }}
      actions={<IconButton icon={PanelLeft} label={open ? "Hide panel" : unsaved > 0 ? "Show panel, with unsaved tokens" : "Show panel"} shortcut="mod+shift+\\" tooltipSide="bottom" data-unsaved={!open && unsaved > 0} onClick={() => togglePanel("left")} />}
      {...(unsaved > 0 ? { footer: <UnsavedTokens count={unsaved} /> } : {})}
    >
      <PanelBar>{info && <Tabs label="Show" value={tab} options={tabs} onChange={setLeftTab} />}</PanelBar>
      {tab === "layers" ? <LayersTab /> : tab === "components" ? <Components host={host} /> : <Tokens />}
    </Panel>
  );
}
