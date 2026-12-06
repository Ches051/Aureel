"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("__AUREEL_RESIZE_PREVIEW__", {
  onUpdate: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = (_event, payload) => cb(payload);
    ipcRenderer.on("resize-preview:update", listener);
    return () => ipcRenderer.removeListener("resize-preview:update", listener);
  },
});
