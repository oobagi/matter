/** How long the page is out of sight before it lets go of its stream. */
export const HIDDEN_MS = 10 * 60_000;

/**
 * Hear a stream of the server's while the page is looked at. A page that has been out of sight for a while closes
 * it, so a project nobody is looking at can go to sleep, and opens it again when it is shown. `onOpen` is called
 * each time it opens, since what it would have said meanwhile was lost. Returns a way to stop.
 */
export function listenWhileShown(address: string, onData: (data: string) => void, onOpen: () => void): () => void {
  let source: EventSource;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const open = () => {
    source = new EventSource(address);
    source.onopen = onOpen;
    source.onmessage = (message) => onData(String(message.data));
  };
  const look = () => {
    clearTimeout(timer);
    if (document.hidden) timer = setTimeout(() => source.close(), HIDDEN_MS);
    else if (source.readyState !== EventSource.OPEN) {
      // Closed here, or cut off by the server and waiting to try again.
      source.close();
      open();
    }
  };
  open();
  if (document.hidden) look();
  document.addEventListener("visibilitychange", look);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", look);
    source.close();
  };
}
