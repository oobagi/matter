import { useCallback, useRef, useState } from "react";
import type { ProjectSnapshot } from "@matter/protocol";
import { Canvas, type CanvasHandle } from "./components/Canvas.tsx";
import { Sidebar } from "./components/Sidebar.tsx";
import { Welcome } from "./components/Welcome.tsx";
import { useAppState } from "./lib/app-state.ts";

export function App() {
  const { project, recents } = useAppState();

  if (project.phase !== "open") {
    return <Welcome project={project} recents={recents} />;
  }
  // Keyed by project, so opening another one starts with a fresh selection and camera.
  return <ProjectView key={project.snapshot.root} snapshot={project.snapshot} />;
}

function ProjectView({ snapshot }: { snapshot: ProjectSnapshot }) {
  const canvas = useRef<CanvasHandle>(null);
  const [selection, setSelection] = useState<string | null>(null);

  // A selected frame can disappear, for example when its file is deleted.
  const selectedId = selection !== null && snapshot.frames.some((frame) => frame.id === selection) ? selection : null;

  const revealFrame = useCallback((id: string) => {
    setSelection(id);
    canvas.current?.revealFrame(id);
  }, []);

  const focusFrame = useCallback((id: string) => {
    setSelection(id);
    canvas.current?.zoomToFrame(id);
  }, []);

  return (
    <div className="flex h-full">
      <Sidebar snapshot={snapshot} selectedId={selectedId} onSelect={revealFrame} onFocus={focusFrame} />
      <Canvas ref={canvas} snapshot={snapshot} selectedId={selectedId} onSelect={setSelection} />
    </div>
  );
}
