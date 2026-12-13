import type { MatterApi } from "../../shared/api.ts";

declare global {
  interface Window {
    /** The bridge to the main process, defined in the preload script. */
    readonly matter: MatterApi;
  }
}
