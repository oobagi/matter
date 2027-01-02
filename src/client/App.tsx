import { useEffect, useState } from "react";
import { api } from "./app/api.ts";
import { catchUp, keepCamera, lastBoard, onServerEvent, openBoard, saveNow, undo } from "./app/board.ts";
import { followAddress } from "./app/details.ts";
import { holdBackMenu } from "./app/menu.ts";
import { NO_THEME, refreshPage, themePortals, watchPage } from "./app/page-theme.ts";
import { startRuntime } from "./app/runtime.ts";
import { isSmallScreen } from "../shared/narrow.ts";
import { isNarrow, recallSidebar, underFinger } from "./app/sidebar.ts";
import { attachShortcuts } from "./app/shortcuts.ts";
import { get, set, takeToastUndo, toast, useStore } from "./app/store.ts";
import { currentBoardTheme } from "./app/themes.ts";
import { loadTokens } from "./app/tokens.ts";
import { immersed } from "./app/preview.ts";
import { Canvas } from "./canvas/Canvas.tsx";
import { Placing } from "./canvas/Placing.tsx";
import { Details } from "./panels/Details.tsx";
import { KeyHints } from "./panels/KeyHints.tsx";
import { LeftPanel } from "./panels/LeftPanel.tsx";
import { Menus } from "./panels/Menus.tsx";
import { Offer } from "./panels/Offer.tsx";
import { SelectionBar } from "./panels/SelectionBar.tsx";
import { Dock, Leave, type DockFit } from "./panels/Toolbar.tsx";
import { TopLine } from "./panels/TopLine.tsx";
import { Button, LayerContext } from "./ui/index.ts";

async function start(): Promise<void> {
  const info = await api.info();
  set({ info });
  recallSidebar();
  // On a phone, held either way, the board comes first: the panel starts put away, however it was left.
  if (underFinger() && isSmallScreen({ w: window.innerWidth, h: window.innerHeight })) set({ panelOpen: false });
  else {
    try {
      const panels = JSON.parse(localStorage.getItem("matter:panels") ?? "null") as { left?: unknown } | null;
      if (panels) set({ panelOpen: panels.left !== false });
    } catch {
      // Keep the panel open.
    }
  }
  startRuntime();
  void loadTokens();
  const found = await api.boards();
  const boards = found.length > 0 ? found : [{ id: "untitled", name: "Untitled" }];
  set({ boards });
  const wanted = new URLSearchParams(location.search).get("board") ?? lastBoard();
  await openBoard(boards.find((board) => board.id === wanted)?.id ?? (boards[0]?.id as string));
  api.listen(onServerEvent, () => void catchUp());
}

/**
 * What Matter takes from the page itself, and gives back to it. A frame and a
 * component's tile are drawn on the page's own background, which the
 * project's stylesheet sets on <body>, in the board's theme. And whatever a
 * component opens on <body> wears that theme too.
 */
function usePage(host: HTMLElement): void {
  const status = useStore((state) => state.runtime.status);
  const theme = useStore(currentBoardTheme);
  const page = useStore((state) => state.pageColors[theme?.name ?? NO_THEME]);
  useEffect(() => watchPage(), []);
  useEffect(() => {
    // The stylesheet arrives with the components, so it is read once they have loaded.
    if (status !== "loading") refreshPage();
  }, [status]);
  useEffect(() => {
    if (page) host.style.setProperty("--m-page", page);
  }, [host, page]);
  useEffect(() => themePortals(theme), [theme]);
}

function Toast() {
  const message = useStore((state) => state.toast);
  return message ? (
    <div key={message.id} role="status" className="m-ui m-toast">
      {message.text}
      {message.undo && (
        <Button variant="ghost" onClick={() => (takeToastUndo() ?? undo)()}>
          Undo
        </Button>
      )}
    </div>
  ) : null;
}

export function App({ host }: { host: HTMLElement }) {
  const [layer, setLayer] = useState<HTMLElement | null>(null);
  usePage(host);
  const [dock, setDock] = useState<DockFit>("wide");
  const bare = useStore((state) => state.bare);
  const narrow = useStore(isNarrow);
  const previewing = useStore((state) => (state.tool !== "interact" ? undefined : immersed(state) ? "screen" : "board"));
  const boardName = useStore((state) => state.name);
  const componentName = useStore((state) => (state.details === null ? undefined : state.runtime.definitions.find((definition) => definition.id === state.details)?.name));

  // The tab is named after what its address opens: a component whose details are open, or else the board. This is the one place that names it.
  useEffect(() => {
    const name = componentName ?? boardName;
    if (name) document.title = `${name} · Matter`;
  }, [componentName, boardName]);

  useEffect(() => {
    start().catch((error: unknown) => toast(`Matter could not start: ${error instanceof Error ? error.message : String(error)}`));
    const detach = attachShortcuts(host);
    const unfollow = followAddress();
    // After everything in Matter has heard a right-click, so what opened a menu of its own has said so.
    const root = host.shadowRoot;
    root?.addEventListener("contextmenu", holdBackMenu as EventListener);
    // The page is going away: the board is saved, and the view it was left on is written down with it.
    const flush = () => {
      keepCamera();
      void saveNow(true);
    };
    window.addEventListener("beforeunload", flush);
    window.addEventListener("pagehide", flush);
    return () => {
      detach();
      unfollow();
      root?.removeEventListener("contextmenu", holdBackMenu as EventListener);
      window.removeEventListener("beforeunload", flush);
      window.removeEventListener("pagehide", flush);
    };
  }, [host]);

  return (
    <LayerContext value={layer}>
      <Canvas host={host} />
      {/* Put away, it is all still there, only unseen and out of reach, so it comes back exactly as it was. */}
      <div className="m-ui m-chrome" data-dock={dock} data-bare={bare || undefined} data-preview={previewing} inert={bare}>
        {/* First, so the panels lie over them. */}
        <SelectionBar />
        <Offer />
        <LeftPanel host={host} />
        {narrow && <TopLine />}
        <Dock onFit={setDock} />
        {previewing === "screen" && <Leave />}
        <Details host={host} />
        <Toast />
      </div>
      <div className="m-ui m-layer" data-bare={bare || undefined} inert={bare} ref={setLayer} />
      <KeyHints />
      <Menus />
      <Placing host={host} />
    </LayerContext>
  );
}

// Lets a person or a test read the board from the console.
(window as unknown as Record<string, unknown>).__matter = { get };
