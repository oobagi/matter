import { useSyncExternalStore } from "react";
import type { AppState } from "../../../shared/api.ts";

/** A copy of the main process's state. The main process is the one source of truth. */
let state: AppState = { project: { phase: "idle" }, recents: [] };
let started = false;
const listeners = new Set<() => void>();

function set(next: AppState): void {
  state = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  if (!started) {
    started = true;
    window.matter.onState(set);
    void window.matter.getState().then(set);
  }
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAppState(): AppState {
  return useSyncExternalStore(subscribe, () => state);
}
