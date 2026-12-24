import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Ellipsis, PanelLeft, Plus } from "lucide-react";
import { togglePanel } from "../app/actions.ts";
import { placeAfterMove } from "../../shared/order.ts";
import { createBoard, deleteBoard, duplicateBoard, moveBoard, openBoard, renameBoard } from "../app/board.ts";
import { closeDetails } from "../app/details.ts";
import { foldOf, PANEL_WIDTHS, setLeftTab, setPanelWidth, shownWidth } from "../app/sidebar.ts";
import { get, set, useStore, type LeftTab } from "../app/store.ts";
import { revertTokens, saveTokens } from "../app/tokens.ts";
import { Button, IconButton, ListRow, Menu, MenuItem, Panel, PanelBar, PanelSection, Scroll, Separator, Tabs, TextField } from "../ui/index.ts";
import { Components } from "./Components.tsx";
import { Layers } from "./Layers.tsx";
import { Tokens } from "./Tokens.tsx";

/** How far the pointer travels before a press on a board counts as a drag. The same as in Layers. */
const DRAG_THRESHOLD = 3;

/**
 * The project's boards, in the order they were put in. A click opens one, a
 * double click renames it, and a drag moves it to another place in the list.
 */
function Boards() {
  const boards = useStore((state) => state.boards);
  const current = useStore((state) => state.boardId);
  const renaming = useStore((state) => state.renaming);
  const list = useRef<HTMLDivElement>(null);
  /** The board being dragged, and the board it would go before: the count of them for after the last. Undefined where letting go would move nothing. */
  const [drag, setDrag] = useState<{ id: string; gap: number | undefined } | null>(null);
  /** The press on a row that is still down. */
  const press = useRef<{ id: string; x: number; y: number; moving: boolean; givenUp: boolean } | undefined>(undefined);
  /** The press that just ended was a drag, so the click that follows it opens nothing. */
  const dragged = useRef(false);

  /** The board the pointer would let go before, by which half of a row it is over. */
  const gapAt = (id: string, y: number): number | undefined => {
    const rows = [...(list.current?.querySelectorAll<HTMLElement>("[data-board]") ?? [])];
    const from = rows.findIndex((row) => row.dataset.board === id);
    if (from === -1) return undefined;
    const over = rows.findIndex((row) => {
      const box = row.getBoundingClientRect();
      return y < box.top + box.height / 2;
    });
    const gap = over === -1 ? rows.length : over;
    return placeAfterMove(from, gap, rows.length) === undefined ? undefined : gap;
  };

  const onPointerDown = (id: string) => (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    dragged.current = false;
    press.current = { id, x: event.clientX, y: event.clientY, moving: false, givenUp: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const start = press.current;
    if (!start || start.givenUp) return;
    if (!start.moving) {
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < DRAG_THRESHOLD) return;
      start.moving = true;
      dragged.current = true;
    }
    setDrag({ id: start.id, gap: gapAt(start.id, event.clientY) });
  };
  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const start = press.current;
    press.current = undefined;
    if (!start?.moving || start.givenUp) return;
    const gap = gapAt(start.id, event.clientY);
    setDrag(null);
    const from = get().boards.findIndex((board) => board.id === start.id);
    const to = gap === undefined ? undefined : placeAfterMove(from, gap, get().boards.length);
    if (to !== undefined) void moveBoard(start.id, to);
  };
  const onPointerCancel = () => {
    press.current = undefined;
    setDrag(null);
  };
  /** Escape gives a drag up: nothing moves, and the row stays where it was until the button is let go. */
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const start = press.current;
    if (event.key !== "Escape" || !start?.moving || start.givenUp) return;
    event.stopPropagation();
    event.preventDefault();
    start.givenUp = true;
    setDrag(null);
  };

  return (
    <div ref={list} className="m-list" role="list" aria-label="Boards" data-dragging={drag !== null}>
      {boards.map((board, index) =>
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
          <div key={board.id} className="m-list-row" data-board={board.id} data-moving={drag?.id === board.id} data-drop={drag?.gap === index ? "above" : drag?.gap === boards.length && index === boards.length - 1 ? "below" : undefined}>
            <ListRow
              grab
              selected={board.id === current}
              onPointerDown={onPointerDown(board.id)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancel}
              onKeyDown={onKeyDown}
              onClick={() => {
                if (dragged.current) return void (dragged.current = false);
                // A board is what was asked for, so a component's details give way to it.
                closeDetails();
                void openBoard(board.id);
              }}
              onDoubleClick={() => set({ renaming: board.id })}
              end={
                <Menu align="start" trigger={(props) => <IconButton icon={Ellipsis} label="Board options" {...props} />}>
                  <MenuItem onSelect={() => set({ renaming: board.id })}>Rename</MenuItem>
                  <MenuItem onSelect={() => void duplicateBoard(board.id)}>Duplicate</MenuItem>
                  <Separator direction="horizontal" />
                  <MenuItem danger onSelect={() => void deleteBoard(board.id)}>
                    Delete
                  </MenuItem>
                </Menu>
              }
            >
              {board.name}
            </ListRow>
          </div>
        ),
      )}
    </div>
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
            onClick={() => void createBoard()}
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
