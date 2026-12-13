import type { Frame, ProjectSnapshot } from "@matter/protocol";

interface SidebarProps {
  snapshot: ProjectSnapshot;
  selectedId: string | null;
  /** Single click: select, and bring into view if it is off screen. */
  onSelect(id: string): void;
  /** Double click: zoom to the frame. */
  onFocus(id: string): void;
}

export function Sidebar({ snapshot, selectedId, onSelect, onFocus }: SidebarProps) {
  const groups = groupFrames(snapshot.frames);
  const isMac = window.matter.platform === "darwin";

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-line bg-panel">
      {/* Doubles as the title bar. On macOS it leaves room for the window buttons. */}
      <header className={`window-drag flex h-12 shrink-0 items-center px-4 ${isMac ? "pl-[84px]" : ""}`}>
        <span className="truncate font-semibold" title={snapshot.root}>
          {snapshot.name}
        </span>
      </header>

      <nav className="min-h-0 flex-1 overflow-y-auto border-t border-line px-2 py-2" aria-label="Frames">
        {groups.length === 0 && <p className="px-2 py-1 text-muted">No frames yet.</p>}
        {groups.map(([group, frames]) => (
          <section key={group} className="mb-2">
            <h2 className="flex h-7 items-center px-2 text-[11px] font-medium text-muted">{group}</h2>
            <ul>
              {frames.map((frame) => {
                const selected = frame.id === selectedId;
                return (
                  <li key={frame.id}>
                    <button
                      type="button"
                      aria-current={selected ? "true" : undefined}
                      onClick={() => onSelect(frame.id)}
                      onDoubleClick={() => onFocus(frame.id)}
                      className={`flex h-7 w-full items-center gap-2 rounded-md px-2 text-left outline-none focus-visible:ring-1 focus-visible:ring-accent ${
                        selected ? "bg-accent-soft" : "hover:bg-hover"
                      }`}
                    >
                      <FrameIcon />
                      <span className="min-w-0 flex-1 truncate">{frame.name}</span>
                      <span className="shrink-0 text-[11px] tabular-nums text-muted">
                        {frame.width}×{frame.height}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </nav>

      {snapshot.problems.length > 0 && (
        <section className="max-h-40 shrink-0 overflow-y-auto border-t border-line p-3" aria-label="Problems">
          <h2 className="mb-1 text-[11px] font-medium text-danger">
            {snapshot.problems.length === 1 ? "1 problem" : `${snapshot.problems.length} problems`}
          </h2>
          <ul className="space-y-2">
            {snapshot.problems.map((problem, index) => (
              <li key={`${problem.file}:${index}`} className="select-text">
                <p className="truncate font-medium" title={problem.file}>
                  {problem.file}
                </p>
                <p className="break-words text-muted">{problem.message}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  );
}

function groupFrames(frames: readonly Frame[]): [string, Frame[]][] {
  const groups = new Map<string, Frame[]>();
  for (const frame of frames) {
    const list = groups.get(frame.group);
    if (list) list.push(frame);
    else groups.set(frame.group, [frame]);
  }
  return [...groups];
}

function FrameIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true" className="shrink-0 text-muted">
      <path d="M3.5 1v10M8.5 1v10M1 3.5h10M1 8.5h10" stroke="currentColor" strokeLinecap="round" />
    </svg>
  );
}
