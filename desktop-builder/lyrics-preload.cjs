"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("__WALNUT_LYRICS__", {
  sendAction: (action) => ipcRenderer.send("lyrics:action", String(action || "")),
  setLocked: (locked) => ipcRenderer.send("lyrics:set-locked", Boolean(locked)),
  setTempInteractive: (interactive) => ipcRenderer.send("lyrics:temp-interactive", Boolean(interactive)),
  startDrag: () => ipcRenderer.send("lyrics:drag-start"),
  endDrag: () => ipcRenderer.send("lyrics:drag-end"),
  close: () => ipcRenderer.send("lyrics:close"),
  onUpdate: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = (_event, payload) => cb(payload);
    ipcRenderer.on("lyrics:update", listener);
    return () => ipcRenderer.removeListener("lyrics:update", listener);
  },
  onLockState: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = (_event, locked) => cb(Boolean(locked));
    ipcRenderer.on("lyrics:lock-state", listener);
    return () => ipcRenderer.removeListener("lyrics:lock-state", listener);
  },
});
