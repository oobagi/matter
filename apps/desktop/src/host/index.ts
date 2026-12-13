/**
 * Entry point of the host process.
 *
 * The host runs outside the main process on purpose. It runs the opened
 * project's own build tooling, which can be slow or can crash, and neither
 * should ever freeze or take down the app window.
 */
import { createHost } from "@matter/host";

const port = process.parentPort;

const host = createHost({
  emit: (event) => port.postMessage(event),
});

port.on("message", (message) => {
  void host.handle(message.data).then((response) => {
    if (response) port.postMessage(response);
  });
});

process.on("uncaughtException", (error) => {
  // A plugin in the opened project threw outside of a request. Log it and
  // keep serving, the same way a dev server would.
  console.error("[matter host]", error);
});

process.on("unhandledRejection", (reason) => {
  console.error("[matter host]", reason);
});
