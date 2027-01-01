import { Ellipsis, Plus } from "lucide-react";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Button, IconButton, LayerContext, Menu, MenuItem, Popover, TextField, Tile, Tiles } from "../client/ui/index.ts";
import type { HubState, ProjectState } from "../shared/hub.ts";
import { addProject, boardAddress, boardText, forgetProject, makeBoard, projectAddress, stopProject, useHub } from "./hub.ts";
import { boardMap, type BoardMap } from "./map.ts";

const STATE_WORDS: Record<ProjectState["state"], string> = { asleep: "Asleep", waking: "Starting", awake: "Running", failed: "Could not start" };

const megabytes = (bytes: number | undefined): string | undefined => (bytes === undefined ? undefined : `${Math.round(bytes / 1_048_576)} MB`);
const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const timeOf = (iso: string | undefined): string | undefined => (iso ? clock.format(new Date(iso)) : undefined);
/** A folder as it is said aloud: what is under the user's own folder starts with `~`. */
const folder = (root: string): string => root.replace(/^\/(?:Users|home)\/[^/]+(?=\/|$)/, "~");
const listed = (facts: (string | undefined | false)[]): string => facts.filter(Boolean).join(" · ");

/** Go to a board, or open it beside this page when the press asks for that. */
function open(address: string, event: MouseEvent): void {
  if (event.metaKey || event.ctrlKey) window.open(address, "_blank", "noopener");
  else location.assign(address);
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

function Project({ project }: { project: ProjectState }) {
  const [problem, setProblem] = useState("");
  const told = (work: Promise<unknown>) => void work.then(() => setProblem("")).catch((error: unknown) => setProblem(error instanceof Error ? error.message : String(error)));
  const awake = project.state === "awake";
  const facts = !project.exists
    ? "Its folder is gone"
    : project.state === "failed"
      ? project.error
      : awake && listed([megabytes(project.memory), project.windows !== undefined && `${project.windows} ${project.windows === 1 ? "window" : "windows"}`, project.sleepsAt && `sleeps at ${timeOf(project.sleepsAt)}`]);
  return (
    <section className="m-home-project" aria-label={project.name}>
      <div className="m-home-head">
        <a className="m-home-name" href={projectAddress(project.id)}>
          {project.name}
        </a>
        <span className="m-home-state" data-state={project.state}>
          {STATE_WORDS[project.state]}
        </span>
        <span className="m-home-facts">{facts}</span>
        <span className="m-home-actions">
          {awake && (
            <Button variant="ghost" onClick={() => told(stopProject(project.id))}>
              Stop
            </Button>
          )}
          <Button icon={Plus} disabled={!project.exists} onClick={(event) => told(makeBoard(project.id).then((board) => open(boardAddress(project.id, board.id), event)))}>
            New board
          </Button>
          <Menu align="end" trigger={(props) => <IconButton icon={Ellipsis} label="More" {...props} />}>
            <MenuItem danger onSelect={() => told(forgetProject(project.id))}>
              Remove from Matter
            </MenuItem>
          </Menu>
        </span>
      </div>
      <p className="m-home-where">{folder(project.root)}</p>
      {problem && <p className="m-home-problem">{problem}</p>}
      {project.boards.length > 0 && (
        <Tiles>
          {project.boards.map((board) => (
            <Tile key={board.id} label={board.name} own onClick={(event) => open(boardAddress(project.id, board.id), event)}>
              <Picture key={board.modified} project={project.id} board={board.id} />
            </Tile>
          ))}
        </Tiles>
      )}
    </section>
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
      <Button ref={button} icon={Plus} aria-expanded={isOpen} onClick={() => setOpen((was) => !was)}>
        Add project
      </Button>
      <Popover open={isOpen} onClose={close} anchor={button} label="Add project" side="bottom" align="end" gap={6} className="m-home-add">
        <TextField ref={field} label="Folder" placeholder="Full path of its folder" value={typed} onChange={add} />
        {problem && <p className="m-home-problem">{problem}</p>}
      </Popover>
    </>
  );
}

/** Matter servers on this machine that the hub did not start: each was started by hand, on a port of its own. */
function Others({ others }: { others: HubState["others"] }) {
  return (
    <section className="m-home-project" aria-label="Started by hand">
      <div className="m-home-head">
        <h2 className="m-home-title">Started by hand</h2>
      </div>
      {others.map((other) => (
        <div key={other.pid} className="m-home-head">
          <a className="m-home-name" href={other.url}>
            {other.project || folder(other.root)}
          </a>
          <span className="m-home-state" data-state="awake">
            Running
          </span>
          <span className="m-home-facts">{listed([`port ${other.port}`, megabytes(other.memory), `since ${timeOf(other.startedAt)}`, folder(other.root)])}</span>
        </div>
      ))}
    </section>
  );
}

export function Home() {
  const state = useHub();
  const [layer, setLayer] = useState<HTMLElement | null>(null);
  return (
    <LayerContext value={layer}>
      <div className="m-ui m-home">
        <div className="m-home-page">
          <header className="m-home-top">
            <h1 className="m-home-word">Matter</h1>
            <AddProject />
          </header>
          {state?.projects.map((project) => (
            <Project key={project.id} project={project} />
          ))}
          {state && state.others.length > 0 && <Others others={state.others} />}
          {state && <p className="m-home-foot">{listed([`Hub on port ${state.hub.port}`, megabytes(state.hub.memory), `since ${timeOf(state.hub.startedAt)}`, `Matter ${state.hub.version}`])}</p>}
        </div>
      </div>
      <div className="m-ui m-layer" ref={setLayer} />
    </LayerContext>
  );
}
