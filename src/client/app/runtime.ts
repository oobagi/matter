/** Matter's side of the bridge to the project's components. */
import { PATHS, RUNTIME_EVENT, RUNTIME_KEY, type MatterRuntime } from "../../shared/bridge.ts";
import { here } from "./base.ts";
import { sizeComponents } from "./board.ts";
import { forgetFills } from "./sizing.ts";
import { get, set } from "./store.ts";

let runtime: MatterRuntime | undefined;
const waiting = new Set<() => void>();

export function getRuntime(): MatterRuntime | undefined {
  return runtime;
}

/** Call back once the runtime is on the page. Returns a way to stop waiting. */
export function whenRuntime(callback: () => void): () => void {
  if (runtime) {
    callback();
    return () => {};
  }
  waiting.add(callback);
  return () => waiting.delete(callback);
}

function adopt(): void {
  const found = (window as unknown as Record<string, MatterRuntime | undefined>)[RUNTIME_KEY];
  if (!found || found === runtime) return;
  runtime = found;
  const sync = () => {
    // The definitions were read again, and any component may draw differently now.
    forgetFills();
    set({ runtime: found.snapshot() });
    // A component that came without a size can be given its definition's now.
    sizeComponents();
  };
  found.subscribe(sync);
  sync();
  for (const callback of waiting) callback();
  waiting.clear();
}

/** Load the project's definitions. The project's own Vite builds and serves this module. */
export function startRuntime(): void {
  if (!get().info?.components) {
    set({ runtime: { status: "ready", definitions: [] } });
    return;
  }
  window.addEventListener(RUNTIME_EVENT, adopt);
  const script = document.createElement("script");
  script.type = "module";
  script.src = here(PATHS.entry);
  script.addEventListener("error", () => set({ runtime: { status: "error", message: "The project's components could not be loaded. The browser console has the details.", definitions: [] } }));
  document.head.append(script);
  adopt();
}
