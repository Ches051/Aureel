"use strict";

const { contextBridge, ipcRenderer, webFrame, webUtils } = require("electron");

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
  // 144 FPS 透明流光预览框缩放：悬停预热、指针 rAF 驱动脏矩形 Canvas（0 轮询抖动）、松手单次原子落位
  prewarmResize: () => ipcRenderer.send("win:resize-prewarm"),
  startResize: (dir, screenX, screenY) =>
    ipcRenderer.send("win:resize-start", {
      dir: String(dir || ""),
      screenX: Number.isFinite(screenX) ? Math.round(screenX) : undefined,
      screenY: Number.isFinite(screenY) ? Math.round(screenY) : undefined,
    }),
  moveResize: (screenX, screenY) =>
    ipcRenderer.send("win:resize-move", {
      screenX: Math.round(screenX),
      screenY: Math.round(screenY),
    }),
  endResize: (cancelled) => ipcRenderer.send("win:resize-end", Boolean(cancelled)),
  onResizeCommit: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = () => cb();
    ipcRenderer.on("win:resize-commit", listener);
    return () => ipcRenderer.removeListener("win:resize-commit", listener);
  },
  notifyResizeCommitDone: () => ipcRenderer.send("win:resize-commit-done"),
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
  onDesktopStageCursor: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = (_event, payload) => cb(payload);
    ipcRenderer.on("win:desktop-stage-cursor", listener);
    return () => ipcRenderer.removeListener("win:desktop-stage-cursor", listener);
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
  setHibernateOnOcclusion: (enabled) => ipcRenderer.send("win:set-hibernate-on-occlusion", Boolean(enabled)),
  onOpenAboutUpdate: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = () => cb();
    ipcRenderer.on("win:open-about-update", listener);
    return () => ipcRenderer.removeListener("win:open-about-update", listener);
  },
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
  getGlobalHotkeys: () => ipcRenderer.invoke("hotkeys:get"),
  updateGlobalHotkeys: (cfg) => ipcRenderer.invoke("hotkeys:update", cfg),
  resetGlobalHotkeys: () => ipcRenderer.invoke("hotkeys:reset"),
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
  onPrepareRestore: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = (_event, token) => cb(Number(token) || 0);
    ipcRenderer.on("win:prepare-restore", listener);
    return () => ipcRenderer.removeListener("win:prepare-restore", listener);
  },
  notifyRestoreReady: (token) => ipcRenderer.send("win:restore-ready", Number(token) || 0),
  onSystemResume: (cb) => {
    if (typeof cb !== "function") return () => {};
    const listener = () => cb();
    ipcRenderer.on("win:system-resume", listener);
    return () => ipcRenderer.removeListener("win:system-resume", listener);
  },
  purgeCaches: () => {
    try {
      webFrame.clearCache();
    } catch {
      /* ignore */
    }
    try {
      if (typeof globalThis.gc === "function") globalThis.gc();
    } catch {
      /* ignore */
    }
  },
  getPathForFile: (file) => {
    try {
      return webUtils && typeof webUtils.getPathForFile === "function" ? webUtils.getPathForFile(file) || "" : "";
    } catch {
      return "";
    }
  },
  localLib: {
    getState: () => ipcRenderer.invoke("local:get-state"),
    pickFolders: () => ipcRenderer.invoke("local:pick-folders"),
    pickFiles: () => ipcRenderer.invoke("local:pick-files"),
    importPaths: (paths) => ipcRenderer.invoke("local:import-paths", Array.isArray(paths) ? paths : []),
    removeFolder: (folderPath) => ipcRenderer.invoke("local:remove-folder", String(folderPath || "")),
    removeTrack: (id) => ipcRenderer.invoke("local:remove-track", Number(id)),
    rescan: () => ipcRenderer.invoke("local:rescan"),
    pickManualCover: (id) => ipcRenderer.invoke("local:pick-manual-cover", Number(id)),
    pickManualLyrics: (id) => ipcRenderer.invoke("local:pick-manual-lyrics", Number(id)),
    clearMatchedMeta: (id) => ipcRenderer.invoke("local:clear-meta", Number(id)),
    setInstrumental: (id, flag) => ipcRenderer.invoke("local:set-instrumental", Number(id), Boolean(flag)),
    pickRelocateFolder: () => ipcRenderer.invoke("local:pick-relocate-folder"),
    pruneMissing: () => ipcRenderer.invoke("local:prune-missing"),
    revealInFolder: (id) => ipcRenderer.invoke("local:reveal-in-folder", Number(id)),
  },
  mods: {
    getState: () => ipcRenderer.invoke("mods:get-state"),
    rescan: () => ipcRenderer.invoke("mods:rescan"),
    pickFiles: () => ipcRenderer.invoke("mods:pick-files"),
    importPaths: (paths) => ipcRenderer.invoke("mods:import-paths", Array.isArray(paths) ? paths : []),
    importUrl: (payload) => ipcRenderer.invoke("mods:import-url", payload),
    fetchSubscription: (url) => ipcRenderer.invoke("mods:fetch-subscription", String(url || "")),
    removeSubscription: (url) => ipcRenderer.invoke("mods:remove-subscription", String(url || "")),
    setEnabled: (id, enabled) => ipcRenderer.invoke("mods:set-enabled", String(id || ""), Boolean(enabled)),
    respondBuiltinConsent: (accepted) => ipcRenderer.invoke("mods:respond-builtin-consent", Boolean(accepted)),
    uninstall: (id) => ipcRenderer.invoke("mods:uninstall", String(id || "")),
    openFolder: () => ipcRenderer.invoke("mods:open-folder"),
    onChange: (cb) => {
      if (typeof cb !== "function") return () => {};
      const listener = (_event, state) => cb(state);
      ipcRenderer.on("mods:changed", listener);
      return () => ipcRenderer.removeListener("mods:changed", listener);
    },
  },
});
