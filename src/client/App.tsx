import { useEffect, useState } from "react";
import { api } from "./app/api.ts";
import { lastBoard, onServerEvent, openBoard, saveNow } from "./app/board.ts";
import { followAddress, recallLibraryTheme } from "./app/library.ts";
import { NO_THEME, refreshPage, themePortals, watchPage } from "./app/page-theme.ts";
import { startRuntime } from "./app/runtime.ts";
import { attachShortcuts } from "./app/shortcuts.ts";
import { get, set, toast, useStore } from "./app/store.ts";
import { viewTheme } from "./app/themes.ts";
import { loadTokens } from "./app/tokens.ts";
import { Canvas } from "./canvas/Canvas.tsx";
import { DragGhost, LeftPanel } from "./panels/LeftPanel.tsx";
import { Library } from "./panels/Library.tsx";
import { RightPanel } from "./panels/RightPanel.tsx";
import { TokensPanel } from "./panels/TokensPanel.tsx";
import { Toolbar } from "./panels/Toolbar.tsx";
import { LayerContext } from "./ui/index.ts";

async function start(): Promise<void> {
  const info = await api.info();
  set({ info });
  recallLibraryTheme();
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
 * project's stylesheet sets on <body>, in the theme of what is on screen:
 * the board's, or the Library's while it is open. And whatever a component
 * opens on <body> wears that theme.
 */
function usePage(host: HTMLElement): void {
  const status = useStore((state) => state.runtime.status);
  const theme = useStore(viewTheme);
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
    </div>
  ) : null;
}

export function App({ host }: { host: HTMLElement }) {
  const [layer, setLayer] = useState<HTMLElement | null>(null);
  usePage(host);
  const tokensOpen = useStore((state) => state.tokens.open);
  const library = useStore((state) => state.library !== null);
  const boardName = useStore((state) => state.name);
  const pageName = useStore((state) => (state.library === null ? undefined : (state.runtime.definitions.find((definition) => definition.id === state.library)?.name ?? "Library")));

  // The tab is named after what is on screen. This is the one place that names it, so a board that changes behind the Library leaves a page's name alone.
  useEffect(() => {
    const name = pageName ?? boardName;
    if (name) document.title = `${name} · Matter`;
  }, [pageName, boardName]);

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
      {!library && <Canvas host={host} />}
      <div className="m-ui m-chrome">
        {library && <Library host={host} />}
        <LeftPanel host={host} />
        {tokensOpen ? <TokensPanel /> : !library && <RightPanel />}
        <Toolbar />
        <Toast />
        <DragGhost />
      </div>
      <div className="m-ui m-layer" ref={setLayer} />
    </LayerContext>
  );
}

// Lets a person or a test read the board from the console.
(window as unknown as Record<string, unknown>).__matter = { get };
