"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("__WALNUT_TRAY_MENU__", {
  command: (cmd) => ipcRenderer.send("tray-menu:cmd", String(cmd || "")),
  setVolume: (pos) => ipcRenderer.send("tray-menu:set-volume", Number(pos)),
  toggleMute: () => ipcRenderer.send("tray-menu:toggle-mute"),
  hide: () => ipcRenderer.send("tray-menu:hide"),
  onState: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = (_event, state) => cb(state);
    ipcRenderer.on("tray-menu:state", listener);
    return () => ipcRenderer.removeListener("tray-menu:state", listener);
  },
});
