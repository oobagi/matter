import { Clock, Folder, Plus } from "lucide-react";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { MarkGlyph } from "../client/ui/glyphs.tsx";
import { Button, cx, IconButton, LayerContext, ListRow, Menu, MenuItem, PanelSection, Popover, TextField, Tile, Tiles, type IconType } from "../client/ui/index.ts";
import type { BoardSummary, ProjectState, ProjectStatus } from "../shared/hub.ts";
import { addProject, boardAddress, boardText, iconAddress, makeBoard, otherIconAddress, stopProject, useHub } from "./hub.ts";
import { boardMap, type BoardMap } from "./map.ts";

const STATE_WORDS: Record<ProjectStatus, string> = { asleep: "Asleep", waking: "Starting", awake: "Running", failed: "Could not start" };

const megabytes = (bytes: number | undefined): string | undefined => (bytes === undefined ? undefined : `${Math.round(bytes / 1_048_576)} MB`);
/** A folder as it is said aloud: what is under the user's own folder starts with `~`. */
const folder = (root: string): string => root.replace(/^\/(?:Users|home)\/[^/]+(?=\/|$)/, "~");
const listed = (facts: (string | undefined | false)[]): string => facts.filter(Boolean).join(" · ");

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
const SPANS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31_536_000],
  ["month", 2_592_000],
  ["week", 604_800],
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
];
/** How long ago something was, in the biggest unit that has one whole of it. */
function ago(iso: string): string {
  const seconds = (Date.parse(iso) - Date.now()) / 1000;
  for (const [unit, size] of SPANS) if (Math.abs(seconds) >= size) return relative.format(Math.round(seconds / size), unit);
  return "Just now";
}

/** The mark of what a project is doing: filled in its state's color while it runs, a ring while it is asleep. */
function StateDot({ state, size = 14 }: { state: ProjectStatus; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" className="m-home-dot" data-state={state} aria-hidden="true">
      <circle cx="7" cy="7" r="3" />
    </svg>
  );
}

/** A project on its row: the icon it has for itself, or a folder when it has none, with what it is doing on the corner. */
function ProjectMark({ src, state, size = 14, className }: { src: string | undefined; state: ProjectStatus; size?: number | undefined; className?: string | undefined }) {
  return (
    <span className={cx("m-home-mark", className)} style={{ width: size, height: size }} aria-hidden="true">
      {src ? <img className="m-home-face" src={src} alt="" width={size} height={size} draggable={false} /> : <Folder className="m-home-face" size={size} strokeWidth={1.75} />}
      <span className="m-home-status" data-state={state} />
    </span>
  );
}
const marks = new Map<string, IconType>();
/** The same as the icon of a row. A row is handed a component, so there is one for each picture in each state, made once and kept. */
function mark(src: string | undefined, state: ProjectStatus): IconType {
  const key = `${state} ${src ?? ""}`;
  let made = marks.get(key);
  if (!made) {
    made = function Mark({ size, className }) {
      return <ProjectMark src={src} state={state} size={size} className={className} />;
    };
    marks.set(key, made);
  }
  return made;
}

/** Go to a board, or open it beside this page when the press asks for that. */
function open(address: string, event?: MouseEvent): void {
  if (event && (event.metaKey || event.ctrlKey)) window.open(address, "_blank", "noopener");
  else location.assign(address);
}

/** Which project the page shows, by its id. It is the address's hash, so Back and a reload keep it. Empty is every project. */
const hashed = () => decodeURIComponent(location.hash.slice(1));
function useShown(): [string, (id: string) => void] {
  const [shown, setShown] = useState(hashed);
  useEffect(() => {
    const follow = () => setShown(hashed());
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);
  return [
    shown,
    (id) => {
      location.hash = id;
    },
  ];
}

/** The picture of a board on its tile. It is keyed by when the file was written, so it is drawn again when that changes. */
function Picture({ project, board }: { project: string; board: string }) {
  const [map, setMap] = useState<BoardMap>();
  useEffect(() => {
    let wanted = true;
    void boardText(project, board)
      .then((text) => wanted && setMap(boardMap(text)))
      .catch(() => {});
    return () => {
      wanted = false;
    };
  }, [project, board]);
  if (!map) return null;
  const { view } = map;
  return (
    <svg className="m-home-map" viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} aria-hidden="true">
      {map.boxes.map((box, index) => (
        <rect key={index} x={box.x} y={box.y} width={box.w} height={box.h} rx={view.w / 240} data-kind={box.kind} style={box.color ? { fill: `var(--m-note-${box.color})` } : undefined} />
      ))}
    </svg>
  );
}

/** The button that adds a project, by the full path of its folder: a page cannot be shown where a folder is. */
function AddProject() {
  const [isOpen, setOpen] = useState(false);
  const [problem, setProblem] = useState("");
  // What was typed, kept so that a path the hub says no to is still there to be put right.
  const [typed, setTyped] = useState("");
  const button = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  // The box is not seen until it has been placed, and what is not seen cannot take the keyboard: so it is given it a frame later.
  useEffect(() => {
    if (!isOpen) return;
    const frame = requestAnimationFrame(() => field.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [isOpen]);
  const close = () => {
    setOpen(false);
    setProblem("");
    setTyped("");
  };
  const add = (root: string) => {
    setTyped(root);
    if (!root.trim()) return;
    void addProject(root.trim())
      .then(close)
      .catch((error: unknown) => setProblem(error instanceof Error ? error.message : String(error)));
  };
  return (
    <>
      <IconButton ref={button} icon={Plus} label="Add project" aria-expanded={isOpen} onClick={() => setOpen((was) => !was)} />
      <Popover open={isOpen} onClose={close} anchor={button} label="Add project" side="bottom" align="start" gap={6} className="m-home-add">
        <TextField ref={field} label="Folder" placeholder="Full path of its folder" value={typed} onChange={add} />
        {problem && <p className="m-home-problem">{problem}</p>}
      </Popover>
    </>
  );
}

export function Home() {
  const state = useHub();
  const [layer, setLayer] = useState<HTMLElement | null>(null);
  const [shownId, show] = useShown();
  const [problem, setProblem] = useState("");
  const told = (work: Promise<unknown>) => void work.then(() => setProblem("")).catch((error: unknown) => setProblem(error instanceof Error ? error.message : String(error)));

  const projects = state?.projects ?? [];
  const shown = projects.find((project) => project.id === shownId);
  const makeIn = (project: ProjectState, event?: MouseEvent) => told(makeBoard(project.id).then((board) => open(boardAddress(project.id, board.id), event)));

  // Every board there is, the one changed last first; or one project's, in the order it keeps them in.
  const boards: { project: ProjectState; board: BoardSummary }[] = shown
    ? shown.boards.map((board) => ({ project: shown, board }))
    : projects.flatMap((project) => project.boards.map((board) => ({ project, board }))).toSorted((a, b) => b.board.modified.localeCompare(a.board.modified));
  // A new board needs a project to be in. With one project there is nothing to ask.
  const only = projects.length === 1 ? projects[0] : undefined;
  const said = shown && listed([STATE_WORDS[shown.state], megabytes(shown.memory), !!shown.windows && `${shown.windows} ${shown.windows === 1 ? "window" : "windows"}`]);

  return (
    <LayerContext value={layer}>
      <div className="m-ui m-home">
        <nav className="m-home-side" aria-label="Projects">
          <div className="m-home-brand">
            <MarkGlyph size={20} />
            Matter
          </div>
          <PanelSection>
            <ListRow icon={Clock} selected={!shown} onClick={() => show("")}>
              Recents
            </ListRow>
          </PanelSection>
          <PanelSection title="Projects" actions={<AddProject />}>
            {projects.map((project) => (
              <ListRow key={project.id} icon={mark(project.icon === undefined ? undefined : iconAddress(project.id, project.icon), project.state)} selected={shown?.id === project.id} note={megabytes(project.memory)} onClick={() => show(project.id)}>
                {project.name}
              </ListRow>
            ))}
          </PanelSection>
          {state && state.others.length > 0 && (
            <PanelSection title="Started by hand">
              {state.others.map((other) => (
                <ListRow key={other.pid} icon={mark(other.icon === undefined ? undefined : otherIconAddress(other.pid, other.icon), "awake")} note={`port ${other.port}`} onClick={(event) => open(other.url, event)}>
                  {other.project || folder(other.root)}
                </ListRow>
              ))}
            </PanelSection>
          )}
          {state && <p className="m-home-foot">{listed([`Hub on port ${state.hub.port}`, megabytes(state.hub.memory)])}</p>}
        </nav>
        <main className="m-home-main">
          <header className="m-home-top">
            <div className="m-home-heading">
              <div className="m-home-line">
                <h1 className="m-home-title">{shown ? shown.name : "Recents"}</h1>
                {shown && (
                  <span className="m-home-state">
                    <StateDot state={shown.state} />
                    {said}
                  </span>
                )}
              </div>
              {shown && <p className="m-home-where">{folder(shown.root)}</p>}
            </div>
            <span className="m-home-actions">
              {shown?.state === "awake" && (
                <Button variant="ghost" onClick={() => told(stopProject(shown.id))}>
                  Stop
                </Button>
              )}
              {shown ? (
                <Button variant="primary" icon={Plus} onClick={(event) => makeIn(shown, event)}>
                  New board
                </Button>
              ) : only ? (
                <Button variant="primary" icon={Plus} onClick={(event) => makeIn(only, event)}>
                  New board
                </Button>
              ) : (
                projects.length > 1 && (
                  <Menu
                    align="end"
                    trigger={(props) => (
                      <Button variant="primary" icon={Plus} {...props}>
                        New board
                      </Button>
                    )}
                  >
                    {projects.map((project) => (
                      <MenuItem key={project.id} onSelect={() => makeIn(project)}>
                        {project.name}
                      </MenuItem>
                    ))}
                  </Menu>
                )
              )}
            </span>
          </header>
          <div className="m-home-body">
            {(problem || shown?.error) && <p className="m-home-problem">{problem || shown?.error}</p>}
            <Tiles>
              {boards.map(({ project, board }) => (
                <Tile key={`${project.id}/${board.id}`} label={board.name} note={shown ? ago(board.modified) : listed([project.name, ago(board.modified)])} own onClick={(event) => open(boardAddress(project.id, board.id), event)}>
                  <Picture key={board.modified} project={project.id} board={board.id} />
                </Tile>
              ))}
              {shown && boards.length === 0 && (
                <Tile label="New board" own className="m-home-new" onClick={(event) => makeIn(shown, event)}>
                  <Plus size={20} strokeWidth={1.75} aria-hidden="true" />
                </Tile>
              )}
            </Tiles>
          </div>
        </main>
      </div>
      <div className="m-ui m-layer" ref={setLayer} />
    </LayerContext>
  );
}
