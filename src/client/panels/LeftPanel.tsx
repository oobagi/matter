import { useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { ChevronsDownUp, Ellipsis, PanelLeft, Plus } from "lucide-react";
import { togglePanel } from "../app/actions.ts";
import { HOME } from "../app/base.ts";
import { placeAfterMove } from "../../shared/order.ts";
import { isMenuPress } from "../../shared/platform.ts";
import { createBoard, moveBoard, openBoard, renameBoard } from "../app/board.ts";
import { closeDetails } from "../app/details.ts";
import { collapseLayers } from "../app/keys.ts";
import { openMenu } from "../app/menu.ts";
import { foldOf, isNarrow, PANEL_WIDTH, setLeftTab, setPanelWidth, shownWidth } from "../app/sidebar.ts";
import { get, set, useStore, type LeftTab } from "../app/store.ts";
import { revertTokens, saveTokens } from "../app/tokens.ts";
import { MarkGlyph } from "../ui/glyphs.tsx";
import { Button, IconButton, ListRow, Menu, Panel, PanelBar, PanelSection, PlainPanel, Scroll, Tabs, TextField, type IconType } from "../ui/index.ts";
import { Components } from "./Components.tsx";
import { Layers } from "./Layers.tsx";
import { BoardItems } from "./Menus.tsx";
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
  /** The board a right-click menu is open for. */
  const menuFor = useStore((state) => (state.menu?.on.kind === "board" ? state.menu.on.id : undefined));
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
    if (event.button !== 0 || isMenuPress(event)) return;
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
  /** A right-click on a board's row opens its menu, and does not open the board. With Shift the browser's own menu opens. */
  const onContextMenu = (id: string) => (event: MouseEvent) => {
    if (event.shiftKey) return;
    event.preventDefault();
    openMenu({ x: event.clientX, y: event.clientY }, { kind: "board", id });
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
          <div key={board.id} className="m-list-row" data-board={board.id} data-moving={drag?.id === board.id} data-drop={drag?.gap === index ? "above" : drag?.gap === boards.length && index === boards.length - 1 ? "below" : undefined} onContextMenu={onContextMenu(board.id)}>
            <ListRow
              grab
              selected={board.id === current}
              menu={menuFor === board.id}
              // The first eight go by their number, and the last one by 9 when there are more.
              shortcut={index < 8 ? `alt+${index + 1}` : index === boards.length - 1 ? "alt+9" : undefined}
              onPointerDown={onPointerDown(board.id)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerCancel}
              onKeyDown={onKeyDown}
              onClick={(event) => {
                if (dragged.current) return void (dragged.current = false);
                if (isMenuPress(event)) return;
                // A board is what was asked for, so a component's details give way to it.
                closeDetails();
                void openBoard(board.id);
              }}
              onDoubleClick={() => set({ renaming: board.id })}
              end={
                <Menu align="start" trigger={(props) => <IconButton icon={Ellipsis} label="Board options" {...props} />}>
                  <BoardItems id={board.id} />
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

/** Matter's mark a little larger than an icon, so it reads as the mark and not as one more tool. */
const HomeMark: IconType = () => <MarkGlyph size={18} />;

/** The way back to the hub's home page, where every project is. There is none on a page that is not under a hub. */
function HomeButton() {
  if (HOME === undefined) return null;
  const home = HOME;
  return (
    <IconButton
      icon={HomeMark}
      label="Home"
      tooltipSide="bottom"
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey) window.open(home, "_blank", "noopener");
        else location.assign(home);
      }}
    />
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
            shortcut="alt+b"
            keysAt="before"
            tooltipSide="bottom"
            onClick={() => void createBoard()}
          />
        }
      >
        <Boards />
      </PanelSection>
      <PanelSection
        title="Layers"
        fold={foldOf(folded, "layers")}
        // Folds every layer shut but the way down to what is selected. Option L does it too, once this tab is the one in sight.
        actions={<IconButton icon={ChevronsDownUp} label="Collapse layers" shortcut="alt+l" keysAt="before" tooltipSide="bottom" onClick={collapseLayers} />}
      >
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
      <Button variant="ghost" shortcut="alt+z" disabled={saving} onClick={revertTokens}>
        Revert
      </Button>
      <Button variant="primary" shortcut="mod+s" disabled={saving} onClick={() => void saveTokens()}>
        Save
      </Button>
    </>
  );
}

/**
 * Down the left side, on three tabs. Layers has the project's boards and what
 * is on the one that is open, which is where a board opens, so it comes first.
 * Components has the project's components, which is where a screen is built
 * from. Tokens has its design tokens, in a project whose config names a
 * stylesheet of them.
 */
export function LeftPanel({ host }: { host: HTMLElement }) {
  const open = useStore((state) => state.panelOpen);
  const info = useStore((state) => state.info);
  const name = useStore((state) => state.name);
  const wanted = useStore((state) => state.leftTab);
  const unsaved = useStore((state) => Object.keys(state.tokens.edits).length);
  const width = useStore(shownWidth);
  const narrow = useStore(isNarrow);
  const details = useStore((state) => state.details !== null);
  const hasTokens = (info?.tokens.length ?? 0) > 0;
  const tab = wanted === "tokens" && !hasTokens ? "components" : wanted;
  const tabs: readonly { value: LeftTab; label: string; marked?: boolean; note?: string; shortcut?: string }[] = [
    // Once Layers is in sight its key folds the layers, and is drawn on the button that does.
    { value: "layers", label: "Layers", ...(open && tab === "layers" ? {} : { shortcut: "alt+l" }) },
    { value: "components", label: "Components", shortcut: "alt+c" },
    ...(hasTokens ? [{ value: "tokens" as const, label: "Tokens", marked: unsaved > 0, note: "with unsaved changes", shortcut: "alt+k" }] : []),
  ];

  const footer = unsaved > 0 ? { footer: <UnsavedTokens count={unsaved} /> } : {};
  const inside = (
    <>
      <PanelBar>
        {/* A phone's panel has no header, so the way home is beside its tabs. */}
        {narrow && <HomeButton />}
        {info && <Tabs label="Show" value={tab} options={tabs} onChange={setLeftTab} />}
      </PanelBar>
      {tab === "layers" ? <LayersTab /> : tab === "components" ? <Components host={host} /> : <Tokens />}
    </>
  );

  // On a phone it drops down from the board's name, which shows it and hides it, so it is there only while it is open. A component's details lie in the same place, and it is back once they close.
  if (narrow) {
    return open && !details ? (
      <PlainPanel side="left" label={info?.project ?? ""} {...footer}>
        {inside}
      </PlainPanel>
    ) : null;
  }
  return (
    <Panel
      title={info?.project ?? ""}
      shutTitle={name}
      open={open}
      width={width}
      edge={{ min: PANEL_WIDTH.min, max: PANEL_WIDTH.max, onResize: setPanelWidth }}
      lead={<HomeButton />}
      actions={<IconButton icon={PanelLeft} label={open ? "Hide panel" : unsaved > 0 ? "Show panel, with unsaved tokens" : "Show panel"} shortcut={"mod+shift+\\"} tooltipSide="bottom" data-unsaved={!open && unsaved > 0} onClick={togglePanel} />}
      {...footer}
    >
      {inside}
    </Panel>
  );
}
