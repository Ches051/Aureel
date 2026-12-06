"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("__WALNUT_LYRICS_COLOR__", {
  sendChange: (payload) => ipcRenderer.send("lyrics-color:change", payload),
  requestClose: () => ipcRenderer.send("lyrics-color:close"),
  onSync: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = (_event, state) => cb(state);
    ipcRenderer.on("lyrics-color:sync", listener);
    return () => ipcRenderer.removeListener("lyrics-color:sync", listener);
  },
  onAnimate: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = (_event, cmd) => cb(cmd);
    ipcRenderer.on("lyrics-color:animate", listener);
    return () => ipcRenderer.removeListener("lyrics-color:animate", listener);
  },
});
