"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("__WALNUT_LYRICS__", {
  sendAction: (action) => ipcRenderer.send("lyrics:action", String(action || "")),
  setVolume: (pos) => ipcRenderer.send("lyrics:set-volume", Number(pos)),
  setLocked: (locked) => ipcRenderer.send("lyrics:set-locked", Boolean(locked)),
  setTempInteractive: (interactive) => ipcRenderer.send("lyrics:temp-interactive", Boolean(interactive)),
  startDrag: (screenX, screenY) => ipcRenderer.send("lyrics:drag-start", { screenX, screenY }),
  moveDrag: (screenX, screenY) => ipcRenderer.send("lyrics:drag-move", { screenX, screenY }),
  endDrag: () => ipcRenderer.send("lyrics:drag-end"),
  startResize: (edge, screenX) => ipcRenderer.send("lyrics:resize-start", { edge, screenX }),
  moveResize: (screenX) => ipcRenderer.send("lyrics:resize-move", { screenX }),
  endResize: () => ipcRenderer.send("lyrics:resize-end"),
  reportLockPillRect: (rect) => ipcRenderer.send("lyrics:lock-pill-rect", rect),
  toggleColorPanel: (state) => ipcRenderer.send("lyrics:toggle-color-panel", state),
  closeColorPanel: () => ipcRenderer.send("lyrics:close-color-panel"),
  close: () => ipcRenderer.send("lyrics:close"),
  onColorApply: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = (_event, payload) => cb(payload);
    ipcRenderer.on("lyrics:color-apply", listener);
    return () => ipcRenderer.removeListener("lyrics:color-apply", listener);
  },
  onColorOpenState: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = (_event, open) => cb(Boolean(open));
    ipcRenderer.on("lyrics:color-open-state", listener);
    return () => ipcRenderer.removeListener("lyrics:color-open-state", listener);
  },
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
  onLockHover: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = (_event, hovered) => cb(Boolean(hovered));
    ipcRenderer.on("lyrics:lock-hover", listener);
    return () => ipcRenderer.removeListener("lyrics:lock-hover", listener);
  },
  onVolumeState: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = (_event, payload) => cb(payload);
    ipcRenderer.on("lyrics:volume-state", listener);
    return () => ipcRenderer.removeListener("lyrics:volume-state", listener);
  },
});
