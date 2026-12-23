import { useEffect, useState } from "react";
import { api } from "./app/api.ts";
import { lastBoard, onServerEvent, openBoard, saveNow } from "./app/board.ts";
import { followAddress, recallDetailsTheme } from "./app/details.ts";
import { NO_THEME, refreshPage, themePortals, watchPage } from "./app/page-theme.ts";
import { startRuntime } from "./app/runtime.ts";
import { recallSidebar } from "./app/sidebar.ts";
import { attachShortcuts } from "./app/shortcuts.ts";
import { get, set, toast, useStore } from "./app/store.ts";
import { currentBoardTheme, viewTheme } from "./app/themes.ts";
import { loadTokens } from "./app/tokens.ts";
import { Canvas } from "./canvas/Canvas.tsx";
import { Placing } from "./canvas/Placing.tsx";
import { Details } from "./panels/Details.tsx";
import { LeftPanel } from "./panels/LeftPanel.tsx";
import { RightPanel } from "./panels/RightPanel.tsx";
import { TokensPanel } from "./panels/TokensPanel.tsx";
import { Dock, type DockFit } from "./panels/Toolbar.tsx";
import { LayerContext, usePresence } from "./ui/index.ts";

async function start(): Promise<void> {
  const info = await api.info();
  set({ info });
  recallDetailsTheme();
  recallSidebar();
  try {
    const panels = JSON.parse(localStorage.getItem("matter:panels") ?? "null") as { left?: unknown; right?: unknown } | null;
    if (panels) set({ panels: { left: panels.left !== false, right: panels.right !== false } });
  } catch {
    // Keep both panels open.
  }
  startRuntime();
  void loadTokens();
  const found = await api.boards();
  const boards = found.length > 0 ? found : [{ id: "untitled", name: "Untitled" }];
  set({ boards });
  const wanted = new URLSearchParams(location.search).get("board") ?? lastBoard();
  await openBoard(boards.find((board) => board.id === wanted)?.id ?? (boards[0]?.id as string));
  api.listen(onServerEvent);
}

/**
 * What Matter takes from the page itself, and gives back to it. A frame and a
 * component's tile are drawn on the page's own background, which the
 * project's stylesheet sets on <body>, in the board's theme. And whatever a
 * component opens on <body> wears the theme of what is in use: the board's,
 * or that of a component's details while they are open.
 */
function usePage(host: HTMLElement): void {
  const status = useStore((state) => state.runtime.status);
  const board = useStore(currentBoardTheme);
  const theme = useStore(viewTheme);
  const page = useStore((state) => state.pageColors[board?.name ?? NO_THEME]);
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
    </div>
  ) : null;
}

export function App({ host }: { host: HTMLElement }) {
  const [layer, setLayer] = useState<HTMLElement | null>(null);
  usePage(host);
  const [dock, setDock] = useState<DockFit>("wide");
  const bare = useStore((state) => state.bare);
  const tokensOpen = useStore((state) => state.tokens.open);
  const tokens = usePresence(tokensOpen ? true : null);
  const boardName = useStore((state) => state.name);
  const componentName = useStore((state) => (state.details === null ? undefined : state.runtime.definitions.find((definition) => definition.id === state.details)?.name));

  // The tab is named after what its address opens: a component whose details are open, or else the board. This is the one place that names it.
  useEffect(() => {
    const name = componentName ?? boardName;
    if (name) document.title = `${name} · Matter`;
  }, [componentName, boardName]);

  useEffect(() => {
    start().catch((error: unknown) => toast(`Matter could not start: ${error instanceof Error ? error.message : String(error)}`));
    const detach = attachShortcuts();
    const unfollow = followAddress();
    const flush = () => void saveNow(true);
    window.addEventListener("beforeunload", flush);
    window.addEventListener("pagehide", flush);
    return () => {
      detach();
      unfollow();
      window.removeEventListener("beforeunload", flush);
      window.removeEventListener("pagehide", flush);
    };
  }, []);

  return (
    <LayerContext value={layer}>
      <Canvas host={host} />
      {/* Put away, it is all still there, only unseen and out of reach, so it comes back exactly as it was. */}
      <div className="m-ui m-chrome" data-dock={dock} data-bare={bare || undefined} inert={bare}>
        <LeftPanel host={host} />
        {/* One panel at a time on the right: the selection's comes back once Tokens has gone. */}
        {!tokens.value && <RightPanel />}
        {tokens.value && <TokensPanel leaving={tokens.leaving} />}
        <Dock onFit={setDock} />
        <Details host={host} />
        <Toast />
      </div>
      <div className="m-ui m-layer" data-bare={bare || undefined} inert={bare} ref={setLayer} />
      <Placing host={host} />
    </LayerContext>
  );
}

// Lets a person or a test read the board from the console.
(window as unknown as Record<string, unknown>).__matter = { get };
