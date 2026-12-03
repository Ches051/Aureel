"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("__WALNUT_WINDOW__", {
  minimize: () => ipcRenderer.invoke("win:minimize"),
  toggleMaximize: () => ipcRenderer.invoke("win:toggle-maximize"),
  toggleFullscreen: () => ipcRenderer.invoke("win:toggle-fullscreen"),
  close: () => ipcRenderer.invoke("win:close"),
  isMaximized: () => ipcRenderer.invoke("win:is-maximized"),
  isFullScreen: () => ipcRenderer.invoke("win:is-fullscreen"),
  getBounds: () => ipcRenderer.invoke("win:get-bounds"),
  setBounds: (bounds) => ipcRenderer.invoke("win:set-bounds", bounds),
  setBoundsFast: (bounds) => ipcRenderer.send("win:set-bounds-fast", bounds),
  // 主进程原生 DIP 光标追踪缩放：120Hz 同坐标系，零 DPI 漂移与切割感
  startResize: (dir) => ipcRenderer.send("win:resize-start", String(dir || "")),
  endResize: () => ipcRenderer.send("win:resize-end"),
  startDrag: () => ipcRenderer.send("win:drag-start"),
  endDrag: () => ipcRenderer.send("win:drag-end"),
  setDesktopStage: (opts) => ipcRenderer.send("win:desktop-stage", opts),
  setDesktopStageLocked: (locked) => ipcRenderer.send("win:desktop-stage-lock", Boolean(locked)),
  setDesktopStageTempInteractive: (interactive) => ipcRenderer.send("win:desktop-stage-temp-interactive", Boolean(interactive)),
  onDesktopStageLockChange: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = (_event, locked) => cb(Boolean(locked));
    ipcRenderer.on("win:desktop-stage-lock-state", listener);
    return () => ipcRenderer.removeListener("win:desktop-stage-lock-state", listener);
  },
  onMaximizedChange: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = (_event, maxed) => cb(Boolean(maxed));
    ipcRenderer.on("win:maximized", listener);
    return () => ipcRenderer.removeListener("win:maximized", listener);
  },
  onCornersRefresh: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = () => cb();
    ipcRenderer.on("win:corners-refresh", listener);
    return () => ipcRenderer.removeListener("win:corners-refresh", listener);
  },
  setMinimizeToTray: (enabled) => ipcRenderer.send("win:set-minimize-to-tray", Boolean(enabled)),
  toggleDesktopLyrics: (force) => ipcRenderer.invoke("lyrics:toggle", force),
  isDesktopLyricsOpen: () => ipcRenderer.invoke("lyrics:is-open"),
  setDesktopLyricsLocked: (locked) => ipcRenderer.send("lyrics:set-locked", Boolean(locked)),
  onDesktopLyricsChange: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = (_event, open) => cb(Boolean(open));
    ipcRenderer.on("lyrics:state", listener);
    return () => ipcRenderer.removeListener("lyrics:state", listener);
  },
  onDesktopLyricsLockChange: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = (_event, locked) => cb(Boolean(locked));
    ipcRenderer.on("lyrics:lock-state", listener);
    return () => ipcRenderer.removeListener("lyrics:lock-state", listener);
  },
  updateDesktopLyrics: (payload) => ipcRenderer.send("lyrics:push", payload),
  updateTrayState: (payload) => ipcRenderer.send("tray:update-state", payload),
  onTrayAction: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = (_event, action) => cb(String(action || ""));
    ipcRenderer.on("tray:action", listener);
    return () => ipcRenderer.removeListener("tray:action", listener);
  },
  loadStudioPrefs: () => ipcRenderer.invoke("prefs:load-studio"),
  saveStudioPrefs: (data) => ipcRenderer.invoke("prefs:save-studio", data),
  readClipboardText: () => ipcRenderer.invoke("clipboard:read-text"),
  writeClipboardText: (text) => ipcRenderer.invoke("clipboard:write-text", String(text ?? "")),
  getAppMeta: () => ipcRenderer.invoke("updater:get-meta"),
  openExternal: (url) => ipcRenderer.invoke("app:open-external", String(url || "")),
  checkForUpdates: (opts) => ipcRenderer.invoke("updater:check", opts || {}),
  downloadUpdate: (payload) => ipcRenderer.invoke("updater:download", payload || {}),
  cancelUpdateDownload: () => ipcRenderer.invoke("updater:cancel"),
  installDownloadedUpdate: () => ipcRenderer.invoke("updater:install"),
  onUpdateProgress: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = (_event, payload) => cb(payload);
    ipcRenderer.on("updater:progress", listener);
    return () => ipcRenderer.removeListener("updater:progress", listener);
  },
  onBackgroundModeChange: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = (_event, bg) => cb(Boolean(bg));
    ipcRenderer.on("win:background-mode", listener);
    return () => ipcRenderer.removeListener("win:background-mode", listener);
  },
});
