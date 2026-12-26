import type { Point } from "../../shared/geometry.ts";
import { bringTo, deleteSelection, duplicateSelection, selectAll, toggleHidden, toggleLocked, zoomTo } from "../app/actions.ts";
import { deleteBoard, duplicateBoard, zoomToFit } from "../app/board.ts";
import { openDetails } from "../app/details.ts";
import { groupSelection, ungroupSelection } from "../app/groups.ts";
import { copyPage, downloadPage } from "../app/export.ts";
import { addLayout, currentLayout, unwrapSelection, wrapSelection } from "../app/layout.ts";
import { layerName } from "../app/layers.ts";
import { addToBoard, canPaste, closeMenu, copySelection, listedFor, pasteFromMenu, renameSelected } from "../app/menu.ts";
import { openSelectedDetails } from "../app/parts.ts";
import { startPreview } from "../app/preview.ts";
import { get, set, useStore, type MenuFor, type State } from "../app/store.ts";
import { ContextMenu, MenuGroup, MenuGroups, MenuItem } from "../ui/index.ts";

/** What can be done with what is selected. On a row in Layers, Paste goes to the middle of the view, as the key does; on the board it goes where the pointer was. */
function ThingItems({ at }: { at?: Point }) {
  const { items, selection } = get();
  const inLayers = at === undefined;
  const listed = listedFor(items, selection, currentLayout(), inLayers);
  const { preview, code, rename } = listed;
  // Add layout is what Wrap does to an older frame, so the two are never listed together.
  const layOut = listed.wrap ? undefined : listed.addLayout;
  // Each says what it would do: with all of what is selected locked already, or hidden, it takes that off.
  const picked = items.filter((item) => selection.includes(item.id));
  const locked = picked.length > 0 && picked.every((item) => item.locked === true);
  const hidden = picked.length > 0 && picked.every((item) => item.hidden === true);
  return (
    <MenuGroups>
      <MenuGroup>
        {preview !== undefined && (
          <MenuItem shortcut="p" onSelect={() => startPreview(preview)}>
            Preview
          </MenuItem>
        )}
      </MenuGroup>
      <MenuGroup>
        <MenuItem shortcut="mod+x" onSelect={() => void copySelection(true)}>
          Cut
        </MenuItem>
        <MenuItem shortcut="mod+c" onSelect={() => void copySelection()}>
          Copy
        </MenuItem>
        {canPaste() && inLayers && (
          <MenuItem shortcut="mod+v" onSelect={() => void pasteFromMenu()}>
            Paste
          </MenuItem>
        )}
        {canPaste() && !inLayers && <MenuItem onSelect={() => void pasteFromMenu(at)}>Paste here</MenuItem>}
        <MenuItem shortcut="mod+d" onSelect={duplicateSelection}>
          Duplicate
        </MenuItem>
      </MenuGroup>
      <MenuGroup>
        {listed.order && (
          <MenuItem shortcut="]" onSelect={() => bringTo("front")}>
            Bring to front
          </MenuItem>
        )}
        {listed.order && (
          <MenuItem shortcut="[" onSelect={() => bringTo("back")}>
            Send to back
          </MenuItem>
        )}
      </MenuGroup>
      <MenuGroup>
        {listed.group && (
          <MenuItem shortcut="mod+g" onSelect={groupSelection}>
            Group
          </MenuItem>
        )}
        {listed.ungroup && (
          <MenuItem shortcut="mod+shift+g" onSelect={ungroupSelection}>
            Ungroup
          </MenuItem>
        )}
        {listed.wrap && (
          <MenuItem shortcut="shift+a" onSelect={wrapSelection}>
            Wrap
          </MenuItem>
        )}
        {listed.unwrap && (
          <MenuItem shortcut="alt+shift+a" onSelect={unwrapSelection}>
            Unwrap
          </MenuItem>
        )}
        {layOut !== undefined && (
          <MenuItem shortcut="shift+a" onSelect={() => addLayout(layOut)}>
            Add layout
          </MenuItem>
        )}
      </MenuGroup>
      <MenuGroup>
        <MenuItem shortcut="mod+shift+l" onSelect={() => toggleLocked()}>
          {locked ? "Unlock" : "Lock"}
        </MenuItem>
        <MenuItem shortcut="mod+shift+h" onSelect={() => toggleHidden()}>
          {hidden ? "Show" : "Hide"}
        </MenuItem>
      </MenuGroup>
      <MenuGroup>
        {code !== undefined && (
          <MenuItem shortcut="alt+x" onSelect={() => void copyPage(code)}>
            Copy code
          </MenuItem>
        )}
        {code !== undefined && (
          <MenuItem shortcut="alt+shift+x" onSelect={() => void downloadPage(code)}>
            Download code
          </MenuItem>
        )}
      </MenuGroup>
      <MenuGroup>
        {rename !== undefined && (
          <MenuItem shortcut="alt+enter" onSelect={() => renameSelected(rename, inLayers)}>
            Rename
          </MenuItem>
        )}
        {listed.details && (
          <MenuItem shortcut="alt+o" onSelect={openSelectedDetails}>
            Details
          </MenuItem>
        )}
      </MenuGroup>
      <MenuGroup>
        <MenuItem danger shortcut="delete" onSelect={deleteSelection}>
          Delete
        </MenuItem>
      </MenuGroup>
    </MenuGroups>
  );
}

/** What can be done with a board: the list its row opens on a right-click, and from its button. */
export function BoardItems({ id }: { id: string }) {
  // The keys act on the open board, so they are shown on its list alone.
  const open = useStore((state) => state.boardId === id);
  const keys = (shortcut: string) => (open ? { shortcut } : {});
  return (
    <MenuGroups>
      <MenuGroup>
        <MenuItem {...keys("alt+shift+enter")} onSelect={() => set({ renaming: id })}>
          Rename
        </MenuItem>
        <MenuItem {...keys("alt+shift+b")} onSelect={() => void duplicateBoard(id)}>
          Duplicate
        </MenuItem>
      </MenuGroup>
      <MenuGroup>
        <MenuItem danger {...keys("alt+shift+delete")} onSelect={() => void deleteBoard(id)}>
          Delete
        </MenuItem>
      </MenuGroup>
    </MenuGroups>
  );
}

function Items({ on }: { on: MenuFor }) {
  switch (on.kind) {
    case "things":
      return <ThingItems at={on.at} />;
    case "layers":
      return <ThingItems />;
    case "part":
      // A part is its component's to draw. All there is to do with one is to read about it.
      return (
        <MenuItem shortcut="alt+o" onSelect={openSelectedDetails}>
          Details
        </MenuItem>
      );
    case "canvas":
      return (
        <MenuGroups>
          <MenuGroup>{canPaste() && <MenuItem onSelect={() => void pasteFromMenu(on.at)}>Paste here</MenuItem>}</MenuGroup>
          <MenuGroup>
            <MenuItem shortcut="mod+a" onSelect={selectAll}>
              Select all
            </MenuItem>
          </MenuGroup>
          <MenuGroup>
            <MenuItem shortcut="shift+1" onSelect={() => zoomToFit()}>
              Zoom to fit
            </MenuItem>
            <MenuItem shortcut="mod+0" onSelect={() => zoomTo(1)}>
              Zoom to 100%
            </MenuItem>
          </MenuGroup>
        </MenuGroups>
      );
    case "board":
      return <BoardItems id={on.id} />;
    case "component": {
      const look = { state: on.state, values: on.values };
      // From a picture in its details it goes down as that picture shows it. The details are open already, so they are not offered.
      return (
        <>
          {/* The keys are a tile's, with the keyboard on it. */}
          <MenuItem {...(on.details ? {} : { shortcut: "shift+enter" })} onSelect={() => addToBoard(on.definition, look)}>
            Add to board
          </MenuItem>
          {!on.details && (
            <MenuItem shortcut="enter" onSelect={() => openDetails(on.definition)}>
              Details
            </MenuItem>
          )}
        </>
      );
    }
  }
}

/** What a menu is a menu for, said to a screen reader. */
function labelOf(state: Pick<State, "items" | "selection" | "boards" | "runtime">, on: MenuFor): string {
  const { items, selection, boards, runtime } = state;
  switch (on.kind) {
    case "things":
    case "layers": {
      const picked = items.filter((item) => selection.includes(item.id));
      const only = picked.length === 1 ? picked[0] : undefined;
      return only ? layerName(only, runtime.definitions, items, currentLayout()) : `${picked.length} things`;
    }
    case "part":
      return "Part";
    case "canvas":
      return "Board";
    case "board":
      return boards.find((board) => board.id === on.id)?.name ?? "Board";
    case "component":
      return runtime.definitions.find((definition) => definition.id === on.definition)?.name ?? "Component";
  }
}

/** The menu a right-click opened, at the pointer. There is one for the whole of Matter, so only one is ever open. */
export function Menus() {
  const menu = useStore((state) => state.menu);
  if (!menu) return null;
  return (
    <ContextMenu key={menu.id} at={menu} onClose={closeMenu} label={labelOf(get(), menu.on)}>
      <Items on={menu.on} />
    </ContextMenu>
  );
}
