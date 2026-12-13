import type { ProjectState, RecentProject } from "../../../shared/api.ts";

interface WelcomeProps {
  project: Exclude<ProjectState, { phase: "open" }>;
  recents: RecentProject[];
}

/** Shown whenever no project is open: first launch, while one is starting, or after a failure. */
export function Welcome({ project, recents }: WelcomeProps) {
  const opening = project.phase === "opening";

  return (
    <div className="window-drag flex h-full items-center justify-center bg-canvas p-8">
      <div className="window-no-drag w-full max-w-[320px]">
        <div className="mb-5 size-8 rounded-lg bg-fg" aria-hidden="true" />
        <h1 className="text-[15px] font-semibold leading-5">Matter</h1>

        {opening ? (
          <p className="mt-1 text-muted" role="status">
            Starting {project.name}…
          </p>
        ) : (
          <p className="mt-1 text-muted">Open a React project to see its frames on a canvas.</p>
        )}

        {project.phase === "failed" && (
          <div className="mt-4 rounded-md border border-line bg-panel p-3" role="alert">
            <p className="font-medium">Could not open {project.name}</p>
            <p className="mt-1 select-text break-words text-muted">{project.message}</p>
          </div>
        )}

        <button
          type="button"
          disabled={opening}
          onClick={() => void window.matter.pickProject()}
          className="mt-5 h-8 w-full rounded-md bg-accent px-3 font-medium text-white outline-none hover:brightness-95 focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-50"
        >
          Open folder…
        </button>

        {recents.length > 0 && (
          <div className="mt-6">
            <h2 className="mb-1 text-[11px] font-medium text-muted">Recent</h2>
            <ul>
              {recents.map((recent) => (
                <li key={recent.root}>
                  <button
                    type="button"
                    disabled={opening}
                    onClick={() => void window.matter.openRecent(recent.root)}
                    title={recent.root}
                    className="-mx-2 flex h-8 w-[calc(100%+16px)] items-center gap-2 rounded-md px-2 text-left outline-none hover:bg-hover focus-visible:bg-hover disabled:opacity-50"
                  >
                    <span className="shrink-0 font-medium">{recent.name}</span>
                    <span className="min-w-0 flex-1 truncate text-right text-[11px] text-muted [direction:rtl]">
                      {recent.root}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
