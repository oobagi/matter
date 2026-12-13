import { statSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { app, BrowserWindow, dialog, ipcMain, nativeTheme } from "electron";
import { commands } from "@matter/protocol";
import { z } from "zod";
import { channels, type ActionResult, type AppState, type MenuCommand } from "../shared/api.ts";
import { AppController } from "./app-controller.ts";
import { installMenu } from "./menu.ts";
import { Recents } from "./recents.ts";
import { hardenApp, isFromMainFrame } from "./security.ts";
// Built as its own file and run in a separate process. See src/host/index.ts.
// The `?modulePath` suffix is resolved by electron-vite, which the linter cannot follow.
// oxlint-disable-next-line import/default
import hostModulePath from "../host/index.ts?modulePath";

// Lets tests run against a throwaway profile instead of the real one.
if (process.env.MATTER_USER_DATA_DIR) {
  app.setPath("userData", path.resolve(process.env.MATTER_USER_DATA_DIR));
}

const devServerUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL;
const rendererFile = path.join(import.meta.dirname, "../renderer/index.html");
const preloadFile = path.join(import.meta.dirname, "../preload/index.cjs");

let window: BrowserWindow | undefined;
let controller: AppController | undefined;

function isEditorUrl(url: string): boolean {
  try {
    if (devServerUrl) return new URL(url).origin === new URL(devServerUrl).origin;
    return new URL(url).href.split(/[?#]/)[0] === pathToFileURL(rendererFile).href;
  } catch {
    return false;
  }
}

hardenApp({
  isEditorUrl,
  frameServerOrigin: () => controller?.frameServerOrigin,
});

function createWindow(): BrowserWindow {
  const created = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 720,
    minHeight: 480,
    show: false,
    title: "Matter",
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#1e1e1e" : "#f5f5f5",
    ...(process.platform === "darwin"
      ? { titleBarStyle: "hiddenInset" as const, trafficLightPosition: { x: 16, y: 16 } }
      : {}),
    webPreferences: {
      preload: preloadFile,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: false,
    },
  });

  created.once("ready-to-show", () => created.show());
  created.on("closed", () => {
    if (window === created) window = undefined;
  });

  if (devServerUrl) void created.loadURL(devServerUrl);
  else void created.loadFile(rendererFile);
  return created;
}

function sendToWindow(channel: string, payload: AppState | MenuCommand): void {
  if (window && !window.isDestroyed()) window.webContents.send(channel, payload);
}

async function pickProject(): Promise<void> {
  if (!window || !controller) return;
  const result = await dialog.showOpenDialog(window, {
    title: "Open a project folder",
    buttonLabel: "Open",
    properties: ["openDirectory"],
  });
  const root = result.filePaths[0];
  if (!result.canceled && root) await controller.openProject(root);
}

/** A folder passed on the command line, as in `matter ./my-app`. */
function projectFromArguments(argv: readonly string[]): string | undefined {
  const candidates = [process.env.MATTER_OPEN_PROJECT, ...argv.slice(app.isPackaged ? 1 : 2)];
  for (const candidate of candidates) {
    if (!candidate || candidate.startsWith("-")) continue;
    const resolved = path.resolve(candidate);
    // `electron .` passes the app's own folder as an argument. That is not a project.
    if (resolved === path.resolve(app.getAppPath())) continue;
    try {
      if (statSync(resolved).isDirectory()) return resolved;
    } catch {
      // Not a path. Ignore it.
    }
  }
  return undefined;
}

/** Register an IPC handler that refuses anything not sent by the editor page itself. */
function handle<Args extends unknown[], Result>(
  channel: string,
  handler: (...args: Args) => Result | Promise<Result>,
  fallback: Result,
): void {
  ipcMain.handle(channel, (event, ...args) => {
    const fromEditor =
      window !== undefined &&
      isFromMainFrame(window.webContents, event.senderFrame) &&
      isEditorUrl(event.senderFrame?.url ?? "");
    return fromEditor ? handler(...(args as Args)) : fallback;
  });
}

function registerIpc(appController: AppController): void {
  handle(channels.getState, () => appController.state, appController.state);
  handle(channels.pickProject, () => pickProject(), undefined);
  handle(channels.closeProject, () => appController.closeProject(), undefined);
  handle(
    channels.openRecent,
    (root: unknown) => {
      const parsed = z.string().min(1).safeParse(root);
      return parsed.success ? appController.openRecent(parsed.data) : undefined;
    },
    undefined,
  );
  handle<[unknown], ActionResult>(
    channels.moveFrames,
    (moves) => {
      const parsed = commands["canvas.moveFrames"].params.safeParse({ moves });
      if (!parsed.success) return { ok: false, message: "Invalid move." };
      return appController.moveFrames(parsed.data.moves);
    },
    { ok: false, message: "Not allowed." },
  );
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", (_event, argv) => {
    if (window) {
      if (window.isMinimized()) window.restore();
      window.focus();
    }
    const root = projectFromArguments(argv);
    if (root) void controller?.openProject(root);
  });

  void app.whenReady().then(async () => {
    const recents = new Recents(app.getPath("userData"));
    await recents.load();

    controller = new AppController({
      hostModulePath,
      recents,
      onState: (state) => sendToWindow(channels.state, state),
    });
    const appController = controller;

    registerIpc(appController);
    installMenu({
      openFolder: () => void pickProject(),
      closeProject: () => void appController.closeProject(),
      send: (command) => sendToWindow(channels.menuCommand, command),
    });

    window = createWindow();

    const root = projectFromArguments(process.argv);
    if (root) void appController.openProject(root);

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) window = createWindow();
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });

  app.on("will-quit", () => controller?.dispose());
}
