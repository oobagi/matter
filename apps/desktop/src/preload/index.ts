import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import { channels, type AppState, type MatterApi, type MenuCommand } from "../shared/api.ts";

function subscribe<T>(channel: string, listener: (value: T) => void): () => void {
  const handler = (_event: IpcRendererEvent, value: T) => listener(value);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

// Only these named functions reach the page. `ipcRenderer` itself never does.
const api: MatterApi = {
  platform: process.platform,
  getState: () => ipcRenderer.invoke(channels.getState),
  onState: (listener) => subscribe<AppState>(channels.state, listener),
  onMenuCommand: (listener) => subscribe<MenuCommand>(channels.menuCommand, listener),
  pickProject: () => ipcRenderer.invoke(channels.pickProject),
  openRecent: (root) => ipcRenderer.invoke(channels.openRecent, root),
  closeProject: () => ipcRenderer.invoke(channels.closeProject),
  moveFrames: (moves) => ipcRenderer.invoke(channels.moveFrames, moves),
};

contextBridge.exposeInMainWorld("matter", api);
