import { app, Menu, type MenuItemConstructorOptions } from "electron";
import type { MenuCommand } from "../shared/api.ts";

export interface MenuActions {
  openFolder(): void;
  closeProject(): void;
  send(command: MenuCommand): void;
}

export function installMenu(actions: MenuActions): void {
  const isMac = process.platform === "darwin";
  const isDev = !app.isPackaged;

  const view = (label: string, accelerator: string, command: MenuCommand, register = true): MenuItemConstructorOptions => ({
    label,
    accelerator,
    // Shortcuts without a modifier key are handled in the window, where they
    // can be ignored while someone is typing. The menu only displays them.
    registerAccelerator: register,
    click: () => actions.send(command),
  });

  const template: MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: "appMenu" } as MenuItemConstructorOptions] : []),
    {
      label: "File",
      submenu: [
        { label: "Open Folder…", accelerator: "CmdOrCtrl+O", click: actions.openFolder },
        { label: "Close Project", click: actions.closeProject },
        { type: "separator" },
        isMac ? { role: "close" } : { role: "quit" },
      ],
    },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        view("Zoom In", "CmdOrCtrl+=", "zoom-in"),
        view("Zoom Out", "CmdOrCtrl+-", "zoom-out"),
        view("Zoom to 100%", "CmdOrCtrl+0", "zoom-to-100"),
        view("Zoom to Fit", "Shift+1", "zoom-to-fit", false),
        view("Zoom to Selection", "Shift+2", "zoom-to-selection", false),
        { type: "separator" },
        { role: "togglefullscreen" },
        ...(isDev
          ? ([{ type: "separator" }, { role: "reload" }, { role: "toggleDevTools" }] as MenuItemConstructorOptions[])
          : []),
      ],
    },
    { role: "windowMenu" },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}
