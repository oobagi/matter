import { app, session, type WebContents } from "electron";

/**
 * Lock the app down. Frames run project code, which Matter treats as
 * untrusted, so everything not needed is switched off:
 *
 * - no new windows and no navigating the editor away from itself
 * - frames may only load pages from the project's own local frame server
 * - no permission prompts (camera, microphone, location and so on)
 * - no `<webview>` tags
 */
export function hardenApp(options: {
  /** URL the editor window itself is allowed to be at. */
  isEditorUrl(url: string): boolean;
  /** Origin frames may load from, when a project is open. */
  frameServerOrigin(): string | undefined;
}): void {
  app.on("web-contents-created", (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: "deny" }));

    contents.on("will-attach-webview", (event) => event.preventDefault());

    contents.on("will-frame-navigate", (event) => {
      if (event.isMainFrame) {
        if (!options.isEditorUrl(event.url)) event.preventDefault();
        return;
      }
      if (!isAllowedFrameUrl(event.url, options.frameServerOrigin())) event.preventDefault();
    });
  });

  app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
  });
}

function isAllowedFrameUrl(url: string, frameServerOrigin: string | undefined): boolean {
  if (url === "about:blank") return true;
  try {
    return frameServerOrigin !== undefined && new URL(url).origin === frameServerOrigin;
  } catch {
    return false;
  }
}

/** True when an IPC message came from the top-level page of the given window, not from a frame. */
export function isFromMainFrame(contents: WebContents, senderFrame: Electron.WebFrameMain | null): boolean {
  return senderFrame !== null && senderFrame === contents.mainFrame;
}
