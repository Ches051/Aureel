"use strict";

const { app, BrowserWindow, dialog, shell, session, Menu, Tray, Notification, powerMonitor, nativeImage, nativeTheme, ipcMain, screen, clipboard, globalShortcut, net: electronNet } = require("electron");
const http = require("node:http");
const https = require("node:https");
const tls = require("node:tls");
const zlib = require("node:zlib");
const { Readable } = require("node:stream");
tls.DEFAULT_MAX_VERSION = "TLSv1.2";
const net = require("node:net");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const { fork, spawn } = require("node:child_process");
const { createLocalLibraryManager } = require("./local-library.cjs");
const { createSourceModManager } = require("./mod-manager.cjs");
const updaterCore = require("./updater-core.cjs");
let localLibrary = null;
function ensureLocalLibrary() {
  if (!localLibrary) {
    localLibrary = createLocalLibraryManager(app.getPath("userData"));
  }
  return localLibrary;
}
let sourceModManager = null;
function ensureSourceModManager() {
  if (!sourceModManager) {
    sourceModManager = createSourceModManager({
      userDataDir: app.getPath("userData"),
      bundledModsDir: path.join(__dirname, "bundled-mods"),
      netFetch: (input, init) => electronNet.fetch(input, init),
      openExternal: (url) => shell.openExternal(url),
      appMeta: APP_META,
      preferredPorts: reservedPorts,
    });
    sourceModManager.onChange((snap) => {
      try {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send("mods:changed", snap);
        }
      } catch {
        /* ignore */
      }
    });
  }
  return sourceModManager;
}

function loadAppMeta() {
  const defaults = {
    name: "Aureel",
    version: app.getVersion() || "1.0.0",
    githubRepo: "",
    upstreamRepo: "https://github.com/LBEILC/RhineLabUI",
    upstreamAuthor: "LBEILC",
    upstreamLicense: "MIT License",
  };
  try {
    const p = path.join(__dirname, "app-meta.json");
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
      if (parsed && typeof parsed === "object") {
        return {
          ...defaults,
          ...parsed,
          version: String(parsed.version || defaults.version).trim(),
          githubRepo: String(parsed.githubRepo || "").trim(),
          upstreamRepo: String(parsed.upstreamRepo || defaults.upstreamRepo).trim(),
        };
      }
    }
  } catch {}
  return defaults;
}
const APP_META = loadAppMeta();
app.setName("Aureel");
if (process.platform === "win32") {
  app.setAppUserModelId("com.aureel.music");
}

const PREFERRED_WEB_PORT = 15289;
const PREFERRED_API_PORT = 15311;
const PREFERRED_KG_PORT = 15312;
const PREFERRED_QQ_PORT = 15313;
const PREFERRED_QS_PORT = 15314;

// 保存系统代理环境变量（仅透传给需要代理的 Spotify 子服务）；国内音乐接口（网易云/酷狗/QQ）默认直连，避免开 VPN 时拖慢或触发海外 IP 风控
const SAVED_PROXY_ENV = {};
for (const k of ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"]) {
  if (process.env[k]) {
    SAVED_PROXY_ENV[k] = process.env[k];
    delete process.env[k];
  }
}
process.env.NO_PROXY = "127.0.0.1,localhost";
app.commandLine.appendSwitch("proxy-bypass-list", "127.0.0.1;localhost;<local>");
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
// 约束渲染器 V8 老生代与 HTTP 缓存上限，关闭不使用的 Chromium 备用渲染进程/翻译/投屏等子系统
app.commandLine.appendSwitch("js-flags", "--max-old-space-size=256 --optimize-for-size --expose-gc");
app.commandLine.appendSwitch("disk-cache-size", String(96 * 1024 * 1024));
app.commandLine.appendSwitch("disable-features", "SpareRendererForSitePerProcess,BackForwardCache,Translate,OptimizationHints,MediaRouter");
app.commandLine.appendSwitch("renderer-process-limit", "2");

// 单实例锁：重复双击图标时唤醒已有窗口
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  process.exit(0);
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".ogg": "audio/ogg",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".flac": "audio/flac",
  ".m4a": "audio/mp4",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".pdf": "application/pdf",
};

const IMG_PROXY_HOSTS =
  /(^|\.)(music\.126\.net|music\.127\.net|kugou\.com|kgimg\.com|gtimg\.cn|y\.qq\.com|qpic\.cn|qlogo\.cn|imgcache\.qq\.com|scdn\.co|spotifycdn\.com|byteimg\.com|ibyteimg\.com|mzstatic\.com|kuwo\.cn|ytimg\.com|googleusercontent\.com|xiami\.net)$/i;

const KRC_KEY = [64, 71, 97, 119, 94, 50, 116, 71, 81, 54, 49, 45, 206, 210, 110, 105];

function decodeKrcBase64(b64) {
  const buf = Buffer.from(b64, "base64");
  if (buf.length <= 4) return "";
  const dec = Buffer.alloc(buf.length - 4);
  for (let i = 4; i < buf.length; i += 1) {
    dec[i - 4] = buf[i] ^ KRC_KEY[(i - 4) % 16];
  }
  return zlib.inflateSync(dec).toString("utf8");
}

function fetchBuffer(urlStr, timeoutMs = 5000, headers = {}, opts = {}) {
  const redirectsLeft = typeof opts.redirectsLeft === "number" ? opts.redirectsLeft : 5;
  const allowedHostRe = opts.allowedHostRe || null;
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      reject(new Error("Unsupported protocol"));
      return;
    }
    if (allowedHostRe && !allowedHostRe.test(parsed.hostname)) {
      reject(new Error("Disallowed redirect host"));
      return;
    }
    const mod = parsed.protocol === "https:" ? https : http;
    const req = mod.request(
      parsed,
      {
        method: "GET",
        timeout: timeoutMs,
        headers: { "User-Agent": "Mozilla/5.0", ...headers },
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirectsLeft > 0) {
          res.resume();
          const next = new URL(res.headers.location, parsed).toString();
          fetchBuffer(next, timeoutMs, headers, { redirectsLeft: redirectsLeft - 1, allowedHostRe }).then(resolve, reject);
          return;
        }
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () =>
          resolve({
            status: res.statusCode || 502,
            contentType: res.headers["content-type"] || "application/octet-stream",
            body: Buffer.concat(chunks),
          }),
        );
      },
    );
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    req.end();
  });
}

function mimeOf(filePath) {
  return MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream";
}

function isPortAvailable(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.once("error", () => resolve(false));
    srv.listen(port, "127.0.0.1", () => {
      srv.close(() => resolve(true));
    });
  });
}

async function pickPort(preferred, retryCount = 0) {
  for (let i = 0; i <= retryCount; i += 1) {
    if (await isPortAvailable(preferred)) return preferred;
    if (i < retryCount) {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : preferred + 1;
      srv.close(() => resolve(port));
    });
  });
}

// 桌面端独立账号保险箱（存于 %APPDATA%\Aureel\auth-vault.json，完全脱离安装目录与本地端口，覆盖安装/更新/换端口永不丢登录态）
function getAuthVaultPath() {
  const base = path.join(app.getPath("appData"), "Aureel");
  fs.mkdirSync(base, { recursive: true });
  return path.join(base, "auth-vault.json");
}

function readAuthVault() {
  try {
    const file = getAuthVaultPath();
    if (!fs.existsSync(file)) return null;
    const raw = fs.readFileSync(file, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function writeAuthVault(patch) {
  try {
    const prev = readAuthVault() || {};
    const next = { ...prev, ...patch, updatedAt: Date.now() };
    const file = getAuthVaultPath();
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), "utf8");
    fs.renameSync(tmp, file);
    return true;
  } catch {
    return false;
  }
}

// 桌面端独立外观参数保险箱（存于 %APPDATA%\Aureel\studio-prefs.json，覆盖安装/版本更新/换端口永不丢自定义参数）
function getStudioPrefsPath() {
  const base = path.join(app.getPath("appData"), "Aureel");
  fs.mkdirSync(base, { recursive: true });
  return path.join(base, "studio-prefs.json");
}

function readStudioPrefs() {
  try {
    const file = getStudioPrefsPath();
    if (!fs.existsSync(file)) return null;
    const raw = fs.readFileSync(file, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function writeStudioPrefs(data) {
  try {
    if (!data || typeof data !== "object") return false;
    const prev = readStudioPrefs() || {};
    const next = {
      ...prev,
      ...data,
      optical: { ...(prev.optical || {}), ...(data.optical || {}) },
      motionParams: { ...(prev.motionParams || {}), ...(data.motionParams || {}) },
      updatedAt: Number.isFinite(data.updatedAt) && data.updatedAt > 0 ? data.updatedAt : Date.now(),
    };
    const file = getStudioPrefsPath();
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), "utf8");
    fs.renameSync(tmp, file);
    return true;
  } catch {
    return false;
  }
}

let mainWindow = null;
let lyricsWindow = null;
let trayMenuWindow = null;
let trayMenuReady = false;
let trayMenuDestroyTimer = null;
let resizePreviewWindow = null;
let resizePreviewReady = false;
let resizePreviewBounds = null;
let resizePreviewDestroyTimer = null;
let resizePreviewFadeTimer = null;
let resizeCommitHideTimer = null;
let pendingResizePreviewPayload = null;
let tray = null;
let webServer = null;
const inProcessApis = new Map();
const inProcessInflight = new Map();
let spotifyChild = null;
let spotifyReadyPort = 0;
let spotifyInflight = null;
const platformLastUsedAt = new Map();
let idleReaperTimer = null;
const childServers = [];
let reservedPorts = { ne: PREFERRED_API_PORT, kg: PREFERRED_KG_PORT, qq: PREFERRED_QQ_PORT, sp: PREFERRED_QS_PORT };

let isQuitting = false;
let minimizeToTray = true;
let lyricsLocked = false;
let lastLyricPayload = null;
let lyricsDragTimer = null;
let lyricsDragSession = null;
let lyricsResizeSession = null;
let lyricsLockHoverTimer = null;
let lyricsLockHoverVisible = false;
let lyricsLockInteractive = false;
let lyricsLockPillRect = null;
let lyricsLockDwellStartAt = 0;
let qaCursorOverride = null;
const cappedTrayPids = new Set();
let lyricsPosCache = null;
let lyricsColorWindow = null;
let lyricsColorReady = false;
let lyricsColorVisible = false;
let lyricsColorHideTimer = null;
let lyricsColorCleanupTimer = null;
let lyricsColorLastBlurAt = 0;
let lyricsColorState = { customPlayed: "", customUnplayed: "", inkMode: "light" };
let desktopStageActive = false;
let desktopStagePinned = true;
let desktopStageLocked = false;
let desktopStageTempInteractive = false;
let desktopStageCursorTimer = null;
let lastDesktopStageCursorKey = "";
let desktopStageFull = false;
let gameFullscreenShieldActive = false;
let gameGuardTimer = null;
let preStageBounds = null;
let preStageMode = "normal";
let windowViewMode = "normal";
let savedNormalBounds = null;
let preFullscreenMode = "normal";
let suppressBoundsTrack = false;
let suppressBoundsTimer = null;
let maxStateRecheckTimer = null;
let reconcileDebounceTimer = null;
let mainDragTimer = null;
let mainDragSession = null;
let resizeTimer = null;
let resizeSession = null;
let trayState = {
  title: "AUREEL",
  artist: "",
  playing: false,
  desktopLyricsOpen: false,
  dark: true,
  volumePos: 0.72,
  muted: false,
};

let mainTrayGcTimer = null;
let mainTrayFollowupTrimTimer = null;
let mainTrayTrackTrimTimer = null;
let mainTrayTrackFollowupTimer = null;
let mainTrayPeriodicTrimTimer = null;
let lastTrayTrimAt = 0;
let lastBackgroundMode = false;
let hibernateOnOtherFullscreen = true;
let occludedByOtherApp = false;
let occlusionPollTimer = null;
let occlusionCheckInflight = false;
let cachedMainGcFn = null;
let activeUpdateToast = null;

function isMainWindowHiddenOrMinimized() {
  return Boolean(mainWindow && !mainWindow.isDestroyed() && (!mainWindow.isVisible() || mainWindow.isMinimized()));
}

function isMainWindowInBackground() {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  if (!mainWindow.isVisible() || mainWindow.isMinimized()) return true;
  return Boolean(hibernateOnOtherFullscreen && !desktopStageActive && occludedByOtherApp);
}

function stopOcclusionPoll() {
  if (occlusionPollTimer) {
    clearTimeout(occlusionPollTimer);
    occlusionPollTimer = null;
  }
}

function getWindowHwndString(win) {
  if (!win || win.isDestroyed()) return "";
  try {
    const buf = win.getNativeWindowHandle();
    if (!buf || buf.length < 4) return "";
    return buf.length >= 8 ? buf.readBigUInt64LE(0).toString() : String(buf.readUInt32LE(0));
  } catch {
    return "";
  }
}

function getMainWindowHwndString() {
  return getWindowHwndString(mainWindow);
}

function scheduleOcclusionPoll(delayMs = 1800) {
  stopOcclusionPoll();
  if (process.platform !== "win32") return;
  if (!hibernateOnOtherFullscreen || desktopStageActive || isQuitting) return;
  if (!mainWindow || mainWindow.isDestroyed() || isMainWindowHiddenOrMinimized() || mainWindow.isFocused()) return;
  occlusionPollTimer = setTimeout(() => {
    occlusionPollTimer = null;
    runOcclusionProbeOnce();
  }, delayMs);
}

let cachedWinMemAddon = undefined;

/** 懒加载进程内原生 MSVC N-API 模块（0 额外 .exe、0 子进程创建、强制仅操作自身 Aureel.exe 进程树） */
function getWinMemAddon() {
  if (process.platform !== "win32") return null;
  if (cachedWinMemAddon !== undefined) return cachedWinMemAddon;
  const addonPath = path.join(__dirname, "aureel-win-mem.node");
  if (!fs.existsSync(addonPath)) {
    cachedWinMemAddon = null;
    return null;
  }
  try {
    const mod = require(addonPath);
    cachedWinMemAddon = mod && typeof mod.trimOwnProcessTree === "function" ? mod : null;
  } catch {
    cachedWinMemAddon = null;
  }
  return cachedWinMemAddon;
}

function runOcclusionProbeOnce() {
  if (process.platform !== "win32") return;
  if (!hibernateOnOtherFullscreen || desktopStageActive || isQuitting) return;
  if (!mainWindow || mainWindow.isDestroyed() || isMainWindowHiddenOrMinimized() || mainWindow.isFocused()) {
    occludedByOtherApp = false;
    return;
  }
  const addon = getWinMemAddon();
  const hwndStr = getMainWindowHwndString();
  if (!hwndStr || !addon || typeof addon.isOtherAppFullscreen !== "function") return;
  try {
    const isOccluded = Boolean(addon.isOtherAppFullscreen(hwndStr, process.pid));
    const nextOccluded = isOccluded && hibernateOnOtherFullscreen && !desktopStageActive;
    if (nextOccluded !== occludedByOtherApp) {
      occludedByOtherApp = nextOccluded;
      notifyBackgroundMode(isMainWindowInBackground());
    }
  } catch {
    /* ignore */
  }
  if (mainWindow && !mainWindow.isDestroyed() && !isMainWindowHiddenOrMinimized() && !mainWindow.isFocused()) {
    scheduleOcclusionPoll(1800);
  }
}

function ensureWindowsAppUserModelIdRegistered() {
  // v1.2.2: AppUserModelId 注册表项已迁移至安装器一次性写入，运行期不再拉起外部辅助二进制
}

function readUpdateNotifyState() {
  try {
    const file = path.join(app.getPath("userData"), "update-notify-state.json");
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
      if (parsed && typeof parsed === "object") return parsed;
    }
  } catch {
    /* ignore */
  }
  return { lastNotifiedVersion: "" };
}

function writeUpdateNotifyState(lastNotifiedVersion) {
  try {
    const file = path.join(app.getPath("userData"), "update-notify-state.json");
    fs.writeFileSync(file, JSON.stringify({ lastNotifiedVersion: String(lastNotifiedVersion || ""), at: Date.now() }), "utf8");
  } catch {
    /* ignore */
  }
}

function openAboutUpdatePanel() {
  restoreMainWindow();
  setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        mainWindow.webContents.send("win:open-about-update");
      } catch {
        /* ignore */
      }
    }
  }, 80);
}

function extractUpdateSummaryLine(releaseNotes) {
  const lines = String(releaseNotes || "").split(/\r?\n/);
  for (const raw of lines) {
    const cleaned = raw.replace(/^[\s#>*\-•·`]+/, "").replace(/[*`]/g, "").trim();
    if (cleaned.length >= 4) {
      return cleaned.length > 72 ? cleaned.slice(0, 72) + "…" : cleaned;
    }
  }
  return "点击查看新版亮点并一键升级";
}

function showUpdateAvailableNotification({ latestVersion, releaseNotes, force = false }) {
  const ver = String(latestVersion || "").trim();
  if (!ver) return { shown: false, reason: "empty-version" };
  const state = readUpdateNotifyState();
  if (!force && state.lastNotifiedVersion === ver) {
    return { shown: false, reason: "already-notified" };
  }
  if (!force) writeUpdateNotifyState(ver);
  const title = `发现新版本 Aureel v${ver}`;
  const body = extractUpdateSummaryLine(releaseNotes);
  const iconPng = path.join(__dirname, "icon.png");
  const iconIco = path.join(__dirname, "icon.ico");
  const iconPath = fs.existsSync(iconPng) ? iconPng : (fs.existsSync(iconIco) ? iconIco : undefined);

  try {
    if (typeof Notification !== "undefined" && Notification.isSupported()) {
      const notif = new Notification({
        title,
        body,
        icon: iconPath,
        silent: false,
      });
      activeUpdateToast = notif;
      notif.on("click", () => {
        openAboutUpdatePanel();
      });
      notif.on("close", () => {
        if (activeUpdateToast === notif) activeUpdateToast = null;
      });
      notif.show();
      return { shown: true, channel: "toast", title, body };
    }
  } catch {
    /* fallback below */
  }
  try {
    if (tray && !tray.isDestroyed() && typeof tray.displayBalloon === "function") {
      tray.displayBalloon({
        title,
        content: body,
        icon: iconPath ? nativeImage.createFromPath(iconPath) : undefined,
        noSound: false,
      });
      return { shown: true, channel: "balloon", title, body };
    }
  } catch {
    /* ignore */
  }
  return { shown: false, reason: "unsupported" };
}
function triggerMainProcessGc() {
  try {
    if (!cachedMainGcFn) {
      const v8 = require("node:v8");
      const vm = require("node:vm");
      v8.setFlagsFromString("--expose_gc");
      cachedMainGcFn = vm.runInNewContext("gc");
    }
    cachedMainGcFn();
  } catch {
    /* ignore */
  }
}

/** 托盘深休眠时清空已懒加载的内嵌 API 响应缓存（仅清理已加载模块，绝不触发冷加载） */
function clearInProcessApiCaches() {
  const candidates = [
    path.join(__dirname, "api", "node_modules", "@neteasecloudmusicapienhanced", "api", "util", "apicache.js"),
    path.join(__dirname, "kugou_api", "util", "apicache.js"),
  ];
  for (const modPath of candidates) {
    try {
      const resolved = require.resolve(modPath);
      const cached = require.cache[resolved];
      if (cached && cached.exports && typeof cached.exports.clear === "function") {
        cached.exports.clear();
      }
    } catch {
      /* module not loaded yet */
    }
  }
}

/**
 * 分级软工作集均衡器（零锯齿、零体验阉割）：
 * - 通过 Win32 SetProcessWorkingSetSizeEx 软上限模式（HARDWS_MAX_DISABLE）让 Windows 仅按 LRU 平滑淘汰冷页，
 *   保留播歌音频解码与活跃 V8/IPC 热页，彻底告别旧版每 14 秒 EmptyWorkingSet 引发的「10 ↔ 100 MB」锯齿跳动！
 * - mode:
 *   - "settle": 进入深度托盘态时调用，仅对休眠冷进程（GPU/Network/Utility）轻理一次冷页，再为全树挂上分级软上限
 *   - "soft":   稳态维护/后台切歌复核，绝不清空活跃音频进程，仅温和收紧超标冷进程
 */
function getSafeWebContentsPid(win) {
  if (!win || win.isDestroyed() || !win.webContents || win.webContents.isDestroyed()) return 0;
  try {
    return Number(win.webContents.getOSProcessId()) || 0;
  } catch {
    return 0;
  }
}

function hasUncappedTrayProcess() {
  try {
    if (!cappedTrayPids.has(process.pid)) return true;
    for (const m of app.getAppMetrics()) {
      const pid = m && Number(m.pid);
      if (Number.isInteger(pid) && pid > 0 && !cappedTrayPids.has(pid)) return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

function applyTraySoftWorkingSetEquilibrium(mode = "soft") {
  if (process.platform !== "win32") return;
  // 托盘菜单展开交互中绝不干预工作集
  if (trayMenuWindow && !trayMenuWindow.isDestroyed() && trayMenuWindow.isVisible()) return;
  lastTrayTrimAt = Date.now();
  const addon = getWinMemAddon();
  if (!addon || typeof addon.applySoftWorkingSetCaps !== "function") return;

  // 彻底废除 HARDWS_MAX_ENABLE 硬上限！（硬上限会导致 GPU/LyricsTab/Browser 每帧缺页卡顿、托盘呼出迟滞）
  // 改用「全员无硬限（HARDWS_MAX_DISABLE） + 仅在 19.5s 释放 WebGL2 后对真正休眠的冷进程轻理一次冷页」：
  // 保证 60fps 桌面歌词、秒开托盘菜单与后台播歌 100% 原生丝滑，任务管理器内存自然稳在 ~50–95 MB 区间。
  const lyricsAlive = Boolean(lyricsWindow && !lyricsWindow.isDestroyed());
  const lyricsTabPid = getSafeWebContentsPid(lyricsWindow);
  const isSettle = mode === "settle";
  const quads = [];
  const seen = new Set();

  // 主进程（Browser）：永不硬限；绝不清空（保障托盘弹窗、热键与音频代理 0ms 瞬时响应）
  seen.add(process.pid);
  cappedTrayPids.add(process.pid);
  quads.push(process.pid, 0, 0, 0);

  try {
    for (const m of app.getAppMetrics()) {
      const pid = m && Number(m.pid);
      if (!Number.isInteger(pid) || pid <= 0 || seen.has(pid)) continue;
      seen.add(pid);
      cappedTrayPids.add(pid);
      const type = String(m.type || "");
      const svc = String(m.serviceName || "").toLowerCase();
      const wsMB = (m.memory ? Number(m.memory.workingSetSize || 0) : 0) / 1024;

      if (svc.includes("audio")) {
        // 音频解码服务：永不限、永不理，保证听歌 100% 流畅
        quads.push(pid, 0, 0, 0);
      } else if (type === "GPU") {
        // GPU 全程零硬限（保障 144Hz 满帧桌面歌词与托盘透明菜单 12ms 瞬开）；仅无歌词且刚释放完 WebGL2 时轻理一次已废弃显存冷页
        const trimOnce = !lyricsAlive && isSettle && wsMB > 45 ? 1 : 0;
        quads.push(pid, trimOnce ? 8 * 1024 : 0, trimOnce ? 48 * 1024 : 0, trimOnce);
      } else if (type === "Tab") {
        if (lyricsTabPid > 0 && pid === lyricsTabPid) {
          // 桌面歌词渲染进程：全程零硬限、零清理，保持 144Hz 满帧逐字动效
          quads.push(pid, 0, 0, 0);
        } else {
          // 隐藏的主窗口渲染进程（3D 已释放，不可见）：给 32 MB 充裕 LRU 上限（实测播歌 0 抖动，且防止偷偷涨到 65+ MB）
          quads.push(pid, 12 * 1024, 32 * 1024, 2);
        }
      } else {
        // Network / Utility 辅助进程：14 MB 充裕 LRU 上限（流媒体零阻滞，且避免闲置占 32 MB）
        quads.push(pid, 4 * 1024, 14 * 1024, 2);
      }
    }
    addon.applySoftWorkingSetCaps(quads);
  } catch {
    /* ignore */
  }
}

/** 回前台 0.1ms 无损解绑全部工作集上限（零驱逐页面，即刻恢复 144fps 满血内存弹性） */
function releaseTrayWorkingSetCaps() {
  cappedTrayPids.clear();
  if (process.platform !== "win32") return;
  const addon = getWinMemAddon();
  if (!addon || typeof addon.applySoftWorkingSetCaps !== "function") return;
  try {
    // maxKB=0, modeFlag=0 -> 标准用户无权限要求，即时解除 HARDWS_MAX_ENABLE 且零页面驱逐
    const quads = [process.pid, 0, 0, 0];
    const seen = new Set([process.pid]);
    for (const m of app.getAppMetrics()) {
      const pid = m && Number(m.pid);
      if (Number.isInteger(pid) && pid > 0 && !seen.has(pid)) {
        seen.add(pid);
        quads.push(pid, 0, 0, 0);
      }
    }
    addon.applySoftWorkingSetCaps(quads);
  } catch {
    /* ignore */
  }
}

/** 兜底全树整理（仅用于旧版 addon 缺失软上限接口时回退） */
function trimAureelWorkingSets() {
  if (process.platform !== "win32") return;
  lastTrayTrimAt = Date.now();
  const addon = getWinMemAddon();
  if (!addon) return;
  try {
    const pids = [];
    const seen = new Set([process.pid]);
    for (const m of app.getAppMetrics()) {
      const pid = m && Number(m.pid);
      if (Number.isInteger(pid) && pid > 0 && !seen.has(pid)) {
        seen.add(pid);
        pids.push(pid);
      }
    }
    addon.trimOwnProcessTree(pids);
  } catch {
    /* ignore */
  }
}

/** 后台智能节流：只要正在播放音频就绝不节流渲染进程（防止 WebAudio / EQ / 缓冲计时器被限频导致播歌断续）；仅在后台暂停静置时开启节流 */
function syncMainBackgroundThrottling(allowThrottleInBg = true) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const shouldThrottle = Boolean(allowThrottleInBg && isMainWindowInBackground() && !trayState.playing);
  try {
    mainWindow.webContents.setBackgroundThrottling(shouldThrottle);
  } catch {
    /* ignore */
  }
}

function getAppTreeWorkingSetMB() {
  let totalKb = 0;
  try {
    for (const m of app.getAppMetrics()) {
      const ws = m && m.memory ? Number(m.memory.workingSetSize || 0) : 0;
      if (Number.isFinite(ws) && ws > 0) totalKb += ws;
    }
  } catch {
    /* ignore */
  }
  return totalKb / 1024;
}

function destroyIdleAgentSockets() {
  for (const agent of [http.globalAgent, https.globalAgent]) {
    if (!agent || !agent.freeSockets) continue;
    for (const key of Object.keys(agent.freeSockets)) {
      const list = agent.freeSockets[key];
      if (!Array.isArray(list)) continue;
      for (const sock of list) {
        try {
          sock.destroy();
        } catch {
          /* ignore */
        }
      }
    }
  }
}

let mainTrayDeepTrimTimer = null;

function clearTrayHibernateTimers() {
  if (mainTrayGcTimer) {
    clearTimeout(mainTrayGcTimer);
    mainTrayGcTimer = null;
  }
  if (mainTrayFollowupTrimTimer) {
    clearTimeout(mainTrayFollowupTrimTimer);
    mainTrayFollowupTrimTimer = null;
  }
  if (mainTrayDeepTrimTimer) {
    clearTimeout(mainTrayDeepTrimTimer);
    mainTrayDeepTrimTimer = null;
  }
  if (mainTrayTrackTrimTimer) {
    clearTimeout(mainTrayTrackTrimTimer);
    mainTrayTrackTrimTimer = null;
  }
  if (mainTrayTrackFollowupTimer) {
    clearTimeout(mainTrayTrackFollowupTimer);
    mainTrayTrackFollowupTimer = null;
  }
  if (mainTrayPeriodicTrimTimer) {
    clearInterval(mainTrayPeriodicTrimTimer);
    mainTrayPeriodicTrimTimer = null;
  }
}

function schedulePostTrackTrayTrim() {
  if (!isMainWindowInBackground()) return;
  if (mainTrayTrackTrimTimer) clearTimeout(mainTrayTrackTrimTimer);
  if (mainTrayTrackFollowupTimer) clearTimeout(mainTrayTrackFollowupTimer);
  // 后台切歌后 5s 稳态轻检：仅在超过高水位时温和整理超标冷进程，绝不暴力清空正在解码的音频热页
  mainTrayTrackTrimTimer = setTimeout(() => {
    mainTrayTrackTrimTimer = null;
    if (!isMainWindowInBackground()) return;
    clearInProcessApiCaches();
    const lyricsAlive = Boolean(lyricsWindow && !lyricsWindow.isDestroyed());
    const highWaterMB = lyricsAlive ? 235 : 195;
    if (getAppTreeWorkingSetMB() > highWaterMB) {
      triggerMainProcessGc();
      applyTraySoftWorkingSetEquilibrium("soft");
    }
  }, 5500);
}

function notifyBackgroundMode(inBg) {
  const hidden = Boolean(inBg);
  if (hidden && lastBackgroundMode) return;
  lastBackgroundMode = hidden;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("win:background-mode", hidden);
  }
  clearTrayHibernateTimers();
  if (!hidden) {
    syncMainBackgroundThrottling(false);
    releaseTrayWorkingSetCaps();
  }
  if (hidden) {
    destroyResizePreviewWindow();
    destroyLyricsColorWindow();
    if (trayMenuWindow && !trayMenuWindow.isDestroyed() && !trayMenuWindow.isVisible()) {
      scheduleTrayMenuCleanup();
    }
    mainTrayGcTimer = setTimeout(() => {
      mainTrayGcTimer = null;
      if (!isMainWindowInBackground()) return;
      if (trayMenuWindow && !trayMenuWindow.isDestroyed() && !trayMenuWindow.isVisible()) {
        trayMenuWindow.destroy();
        trayMenuWindow = null;
      }
      clearInProcessApiCaches();
      triggerMainProcessGc();
      // 阶段 1（~4.5s）：切入后台暂停态节流并清理已过期接口缓存（绝不强压活跃进程）
      setTimeout(() => {
        if (!isMainWindowInBackground()) return;
        syncMainBackgroundThrottling(true);
      }, 700);
      // 阶段 2（~19.5s，紧随渲染进程 18s 释放 WebGL2 + PMREM 之后）：一次性轻理已释放的冷 3D 页，此后完全无硬限放开运行
      mainTrayDeepTrimTimer = setTimeout(() => {
        mainTrayDeepTrimTimer = null;
        if (!isMainWindowInBackground()) return;
        clearInProcessApiCaches();
        destroyIdleAgentSockets();
        triggerMainProcessGc();
        applyTraySoftWorkingSetEquilibrium("settle");
      }, 15_700);
      // 宽松防泄漏兜底守卫（每 30s 零开销检查）：平时任务管理器 ~50–95 MB 区间内 0 干预、0 锯齿，仅异常超高水位时温和清理隐藏主窗冷页
      mainTrayPeriodicTrimTimer = setInterval(() => {
        if (!isMainWindowInBackground()) {
          clearTrayHibernateTimers();
          return;
        }
        if (trayMenuWindow && !trayMenuWindow.isDestroyed() && trayMenuWindow.isVisible()) return;
        const lyricsAlive = Boolean(lyricsWindow && !lyricsWindow.isDestroyed());
        const highWaterMB = lyricsAlive ? 235 : 195;
        const wsMB = getAppTreeWorkingSetMB();
        if (wsMB > highWaterMB) {
          clearInProcessApiCaches();
          destroyIdleAgentSockets();
          triggerMainProcessGc();
          applyTraySoftWorkingSetEquilibrium("soft");
        }
      }, 30_000);
    }, 3800);
  }
}

function sendTrayAction(action) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("tray:action", action);
  }
}

let restoreHandshakeSeq = 0;
let pendingRestoreResolve = null;
let pendingRestoreTimer = null;

function flushPendingRestoreShow() {
  if (pendingRestoreTimer) {
    clearTimeout(pendingRestoreTimer);
    pendingRestoreTimer = null;
  }
  const fn = pendingRestoreResolve;
  pendingRestoreResolve = null;
  if (typeof fn === "function") fn();
}

ipcMain.on("win:restore-ready", (_event, token) => {
  if (Number(token) === restoreHandshakeSeq) {
    flushPendingRestoreShow();
  }
});

function showAndFocusMainWindowNow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  if (windowViewMode === "normal") {
    try {
      mainWindow.setBackgroundColor("#00000000");
    } catch {
      /* ignore */
    }
  }
  pushWindowMaxState(60);
  // 窗口完全展开后再补一次零开销自检，确保从最小化/系统睡眠恢复后 WebGL 画布绝不停留在 1×1
  setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized()) {
      try { mainWindow.webContents.send("win:system-resume"); } catch { /* ignore */ }
    }
  }, 90);
}

function restoreMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const wasMinimized = mainWindow.isMinimized();
  const needsWarmup = !mainWindow.isVisible() || wasMinimized || lastBackgroundMode;
  // 若是最小化态，先还原原生几何（避免渲染进程在 clientWidth===0 时执行 resize 被早退）
  if (wasMinimized) {
    try { mainWindow.restore(); } catch { /* ignore */ }
  }
  notifyBackgroundMode(false);
  if (!needsWarmup) {
    showAndFocusMainWindowNow();
    return;
  }
  // 托盘零闪烁唤醒握手：窗口显形前先让渲染进程解码 ~180KB WebP 图集并绘制完整首帧（最多等待 120ms 兜底）
  flushPendingRestoreShow();
  const token = ++restoreHandshakeSeq;
  let shown = false;
  const reveal = () => {
    if (shown) return;
    shown = true;
    showAndFocusMainWindowNow();
  };
  pendingRestoreResolve = reveal;
  try {
    mainWindow.webContents.send("win:prepare-restore", token);
  } catch {
    flushPendingRestoreShow();
    return;
  }
  pendingRestoreTimer = setTimeout(() => {
    pendingRestoreTimer = null;
    if (pendingRestoreResolve === reveal) {
      pendingRestoreResolve = null;
      reveal();
    }
  }, 240);
}

function resolveTrayIconImage() {
  const isDarkTaskbar = nativeTheme.shouldUseDarkColors;
  const monoPath = path.join(__dirname, isDarkTaskbar ? "tray-dark.png" : "tray-light.png");
  const icoPath = path.join(__dirname, "icon.ico");
  const pngPath = path.join(__dirname, "icon.png");
  const chosen = fs.existsSync(monoPath)
    ? monoPath
    : fs.existsSync(icoPath)
      ? icoPath
      : fs.existsSync(pngPath)
        ? pngPath
        : "";
  if (!chosen) return nativeImage.createEmpty();
  const img = nativeImage.createFromPath(chosen);
  return img.isEmpty() ? img : img.resize({ width: 16, height: 16, quality: "best" });
}

function pushStateToTrayMenu() {
  if (!trayMenuWindow || trayMenuWindow.isDestroyed()) return;
  const open = Boolean(lyricsWindow && !lyricsWindow.isDestroyed());
  trayMenuWindow.webContents.send("tray-menu:state", {
    title: trayState.title,
    artist: trayState.artist,
    playing: trayState.playing,
    dark: typeof trayState.dark === "boolean" ? trayState.dark : nativeTheme.shouldUseDarkColors,
    volumePos: Number.isFinite(trayState.volumePos) ? trayState.volumePos : 0.72,
    muted: Boolean(trayState.muted),
    desktopLyricsOpen: open,
    lyricsLocked,
    desktopStageActive,
    desktopStageLocked,
    minimizeToTray,
  });
}

function cancelTrayMenuCleanup() {
  if (trayMenuDestroyTimer) {
    clearTimeout(trayMenuDestroyTimer);
    trayMenuDestroyTimer = null;
  }
}

function scheduleTrayMenuCleanup() {
  cancelTrayMenuCleanup();
  trayMenuDestroyTimer = setTimeout(() => {
    trayMenuDestroyTimer = null;
    if (trayMenuWindow && !trayMenuWindow.isDestroyed() && !trayMenuWindow.isVisible()) {
      trayMenuReady = false;
      trayMenuWindow.destroy();
      trayMenuWindow = null;
      // 托盘菜单销毁后若主窗口仍在后台，轻复核软工作集配额（绝不暴力清空音频热页）
      if (isMainWindowInBackground()) {
        setTimeout(() => {
          if (!isMainWindowInBackground()) return;
          triggerMainProcessGc();
          applyTraySoftWorkingSetEquilibrium("soft");
        }, 220);
      }
    }
  }, 1500);
}

function ensureTrayMenuWindow() {
  cancelTrayMenuCleanup();
  if (trayMenuWindow && !trayMenuWindow.isDestroyed()) return trayMenuWindow;
  trayMenuReady = false;
  trayMenuWindow = new BrowserWindow({
    width: 296,
    height: 410,
    frame: false,
    transparent: true,
    hasShadow: false,
    roundedCorners: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    backgroundColor: "#00000000",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "tray-preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  trayMenuWindow.setAlwaysOnTop(true, "pop-up-menu");
  trayMenuWindow.once("ready-to-show", () => {
    trayMenuReady = true;
    pushStateToTrayMenu();
  });
  trayMenuWindow.on("blur", () => {
    if (trayMenuWindow && !trayMenuWindow.isDestroyed() && trayMenuWindow.isVisible()) {
      trayMenuWindow.hide();
    }
    scheduleTrayMenuCleanup();
  });
  trayMenuWindow.on("closed", () => {
    cancelTrayMenuCleanup();
    trayMenuReady = false;
    trayMenuWindow = null;
  });
  trayMenuWindow.loadFile(path.join(__dirname, "tray-menu.html"));
  return trayMenuWindow;
}

let trayMenuShowSeq = 0;

function showCustomTrayMenu() {
  const mySeq = ++trayMenuShowSeq;
  const win = ensureTrayMenuWindow();
  const open = Boolean(lyricsWindow && !lyricsWindow.isDestroyed());
  let extraH = 0;
  if (open && lyricsLocked) extraH += 38;
  if (desktopStageActive) extraH += 38;
  // 与 tray-menu.html .tm-shell inset: 18px 24px 32px 24px 精确对齐，四周留足阴影自然衰减边距，卡片可视宽仍为 248px
  const PAD_TOP = 18;
  const PAD_X = 24;
  const PAD_BOTTOM = 32;
  const height = 382 + extraH;
  const width = 296;
  let cursor = { x: 1000, y: 800 };
  try {
    cursor = screen.getCursorScreenPoint();
  } catch {
    /* headless fallback */
  }
  const disp = screen.getDisplayNearestPoint(cursor);
  const wa = disp.workArea;
  const db = disp.bounds;

  // 让可视卡片底缘自然悬停在托盘鼠标上方约 6px，同时确保整块透明阴影画布不被屏幕边界硬切
  let x = Math.round(cursor.x - width / 2);
  let y = Math.round(cursor.y - height + PAD_BOTTOM - 6);
  if (x + width - PAD_X > wa.x + wa.width - 6) x = wa.x + wa.width - 6 - (width - PAD_X);
  if (x + PAD_X < wa.x + 6) x = wa.x + 6 - PAD_X;
  if (x + width > db.x + db.width) x = db.x + db.width - width;
  if (x < db.x) x = db.x;
  if (y + PAD_TOP < wa.y + 6) y = Math.min(wa.y + wa.height - (height - PAD_BOTTOM) - 6, cursor.y - PAD_TOP + 8);
  if (y + height - PAD_BOTTOM > wa.y + wa.height - 6) y = wa.y + wa.height - 6 - (height - PAD_BOTTOM);
  if (y + height > db.y + db.height) y = db.y + db.height - height;
  if (y < db.y) y = db.y;

  const reveal = () => {
    if (mySeq !== trayMenuShowSeq || !win || win.isDestroyed()) return;
    win.setBounds({ x, y, width, height }, false);
    pushStateToTrayMenu();
    // 延迟一帧等待透明背板首次合成完毕再显露，彻底杜绝 Windows 透明圆角面板黑边方框
    setTimeout(() => {
      if (mySeq !== trayMenuShowSeq || !win || win.isDestroyed()) return;
      win.show();
      win.focus();
    }, 24);
  };
  if (trayMenuReady) {
    reveal();
  } else {
    win.once("ready-to-show", reveal);
  }
}

function hideCustomTrayMenu() {
  trayMenuShowSeq += 1;
  if (trayMenuWindow && !trayMenuWindow.isDestroyed()) {
    try {
      trayMenuWindow.hide();
    } catch {
      /* ignore */
    }
  }
  scheduleTrayMenuCleanup();
}

function rebuildTrayMenu() {
  if (!tray) return;
  const trackHeader = trayState.artist
    ? `${trayState.title} — ${trayState.artist}`
    : trayState.title || "Aureel";
  tray.setToolTip(`Aureel · ${trackHeader}`);
  pushStateToTrayMenu();
}

function createTray() {
  if (tray) return;
  tray = new Tray(resolveTrayIconImage());
  tray.setToolTip("Aureel");
  // 不再开机预创建隐藏的 trayMenuWindow（省去开机常驻的 ~97 MB 独立渲染进程），右键点击托盘时即时按需创建
  tray.on("click", () => {
    hideCustomTrayMenu();
    restoreMainWindow();
  });
  tray.on("double-click", () => {
    hideCustomTrayMenu();
    restoreMainWindow();
  });
  tray.on("right-click", () => {
    showCustomTrayMenu();
  });
  tray.on("balloon-click", () => {
    openAboutUpdatePanel();
  });
  nativeTheme.on("updated", () => {
    if (tray) tray.setImage(resolveTrayIconImage());
    pushStateToTrayMenu();
  });
  rebuildTrayMenu();
}

const LYRICS_MIN_WIDTH = 420;
const LYRICS_MAX_WIDTH = 1280;
const LYRICS_HEIGHT = 152;
const LYRICS_COLOR_WIN_W = 404;
const LYRICS_COLOR_WIN_H = 172;
const LYRICS_COLOR_PAD = 18;

function cancelLyricsColorTimers() {
  if (lyricsColorHideTimer) {
    clearTimeout(lyricsColorHideTimer);
    lyricsColorHideTimer = null;
  }
  if (lyricsColorCleanupTimer) {
    clearTimeout(lyricsColorCleanupTimer);
    lyricsColorCleanupTimer = null;
  }
}

function notifyLyricsColorOpenState(open) {
  if (lyricsWindow && !lyricsWindow.isDestroyed()) {
    try {
      lyricsWindow.webContents.send("lyrics:color-open-state", Boolean(open));
    } catch {
      /* ignore */
    }
  }
}

function destroyLyricsColorWindow() {
  cancelLyricsColorTimers();
  lyricsColorVisible = false;
  lyricsColorReady = false;
  const win = lyricsColorWindow;
  lyricsColorWindow = null;
  if (win && !win.isDestroyed()) {
    try {
      win.destroy();
    } catch {
      try { win.close(); } catch { /* ignore */ }
    }
  }
  notifyLyricsColorOpenState(false);
}

function scheduleLyricsColorCleanup() {
  if (lyricsColorCleanupTimer) {
    clearTimeout(lyricsColorCleanupTimer);
    lyricsColorCleanupTimer = null;
  }
  // 隐藏 15 秒无再次操作自动销毁释放内存；短时间内重复开关保持热态 0ms 丝滑呼出
  lyricsColorCleanupTimer = setTimeout(() => {
    lyricsColorCleanupTimer = null;
    if (lyricsColorVisible) return;
    destroyLyricsColorWindow();
  }, 15000);
}

function computeLyricsColorPlacement() {
  const b = lyricsWindow.getBounds();
  const wa = screen.getDisplayMatching(b).workArea;
  // 可视卡片底缘悬停在歌词顶部微浮岛上方约 6px，零遮挡工具栏与歌词本体
  const aboveY = Math.round(b.y + 2 - (LYRICS_COLOR_WIN_H - LYRICS_COLOR_PAD));
  const canFitAbove = aboveY + LYRICS_COLOR_PAD >= wa.y + 4;
  const side = canFitAbove ? "above" : "below";
  const y = canFitAbove
    ? aboveY
    : Math.round(b.y + b.height - LYRICS_COLOR_PAD + 2);
  let x = Math.round(b.x + (b.width - LYRICS_COLOR_WIN_W) / 2);
  const minX = wa.x + 6 - LYRICS_COLOR_PAD;
  const maxX = wa.x + wa.width - 6 - (LYRICS_COLOR_WIN_W - LYRICS_COLOR_PAD);
  if (x > maxX) x = maxX;
  if (x < minX) x = minX;
  return { x, y, side };
}

function ensureLyricsColorWindow() {
  if (lyricsColorCleanupTimer) {
    clearTimeout(lyricsColorCleanupTimer);
    lyricsColorCleanupTimer = null;
  }
  if (lyricsColorWindow && !lyricsColorWindow.isDestroyed()) return lyricsColorWindow;
  lyricsColorReady = false;
  lyricsColorWindow = new BrowserWindow({
    width: LYRICS_COLOR_WIN_W,
    height: LYRICS_COLOR_WIN_H,
    frame: false,
    transparent: true,
    hasShadow: false,
    roundedCorners: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    backgroundColor: "#00000000",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "lyrics-color-preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      v8CacheOptions: "none",
    },
  });
  lyricsColorWindow.setAlwaysOnTop(true, "screen-saver");
  lyricsColorWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  lyricsColorWindow.once("ready-to-show", () => {
    lyricsColorReady = true;
  });
  lyricsColorWindow.on("blur", () => {
    if (lyricsColorVisible) {
      hideLyricsColorWindow(false, true);
    }
  });
  lyricsColorWindow.on("closed", () => {
    cancelLyricsColorTimers();
    lyricsColorReady = false;
    lyricsColorVisible = false;
    lyricsColorWindow = null;
    notifyLyricsColorOpenState(false);
  });
  lyricsColorWindow.loadFile(path.join(__dirname, "desktop-lyrics-color.html"));
  return lyricsColorWindow;
}

function openLyricsColorWindow(initialState) {
  if (!lyricsWindow || lyricsWindow.isDestroyed() || lyricsLocked) return;
  cancelLyricsColorTimers();
  if (initialState && typeof initialState === "object") {
    lyricsColorState = {
      customPlayed: typeof initialState.customPlayed === "string" ? initialState.customPlayed : lyricsColorState.customPlayed,
      customUnplayed: typeof initialState.customUnplayed === "string" ? initialState.customUnplayed : lyricsColorState.customUnplayed,
      inkMode: initialState.inkMode === "dark" ? "dark" : "light",
    };
  }
  const win = ensureLyricsColorWindow();
  const { x, y, side } = computeLyricsColorPlacement();
  lyricsColorVisible = true;
  notifyLyricsColorOpenState(true);

  const reveal = (coldLaunch) => {
    if (!win || win.isDestroyed() || !lyricsColorVisible) return;
    try {
      win.setPosition(x, y, false);
      win.webContents.send("lyrics-color:sync", { ...lyricsColorState, side });
    } catch {
      /* ignore */
    }
    const delayMs = coldLaunch ? 24 : 8;
    setTimeout(() => {
      if (!win || win.isDestroyed() || !lyricsColorVisible) return;
      try {
        win.show();
        win.focus();
        win.webContents.send("lyrics-color:animate", { open: true, side });
      } catch {
        /* ignore */
      }
    }, delayMs);
  };

  if (lyricsColorReady) {
    reveal(false);
  } else {
    win.once("ready-to-show", () => reveal(true));
  }
}

function hideLyricsColorWindow(immediate = false, fromBlur = false) {
  if (fromBlur) lyricsColorLastBlurAt = Date.now();
  if (lyricsColorHideTimer) {
    clearTimeout(lyricsColorHideTimer);
    lyricsColorHideTimer = null;
  }
  const wasVisible = lyricsColorVisible;
  lyricsColorVisible = false;
  notifyLyricsColorOpenState(false);
  const win = lyricsColorWindow;
  if (!win || win.isDestroyed()) return;
  if (!wasVisible && !win.isVisible()) {
    scheduleLyricsColorCleanup();
    return;
  }
  if (immediate) {
    try {
      win.webContents.send("lyrics-color:animate", { open: false });
      win.hide();
    } catch {
      /* ignore */
    }
    scheduleLyricsColorCleanup();
    return;
  }
  try {
    win.webContents.send("lyrics-color:animate", { open: false });
  } catch {
    /* ignore */
  }
  lyricsColorHideTimer = setTimeout(() => {
    lyricsColorHideTimer = null;
    if (!lyricsColorVisible && win && !win.isDestroyed()) {
      try { win.hide(); } catch { /* ignore */ }
    }
    scheduleLyricsColorCleanup();
  }, 145);
}

function loadSavedLyricsPos() {
  if (lyricsPosCache) return lyricsPosCache;
  try {
    const file = path.join(app.getPath("userData"), "lyrics-pos.json");
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
      if (parsed && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
        const w = Number.isFinite(parsed.width)
          ? Math.max(LYRICS_MIN_WIDTH, Math.min(LYRICS_MAX_WIDTH, Math.round(parsed.width)))
          : null;
        lyricsPosCache = { x: Math.round(parsed.x), y: Math.round(parsed.y), width: w };
        return lyricsPosCache;
      }
    }
  } catch {
    /* ignore */
  }
  return null;
}

function saveLyricsPos(x, y, width) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const clampedW = Number.isFinite(width)
    ? Math.max(LYRICS_MIN_WIDTH, Math.min(LYRICS_MAX_WIDTH, Math.round(width)))
    : (lyricsPosCache?.width || null);
  lyricsPosCache = { x: Math.round(x), y: Math.round(y), width: clampedW };
  try {
    const file = path.join(app.getPath("userData"), "lyrics-pos.json");
    fs.writeFileSync(file, JSON.stringify(lyricsPosCache), "utf8");
  } catch {
    /* ignore */
  }
}

function stopLyricsDrag(persist = true) {
  if (lyricsDragTimer) {
    clearInterval(lyricsDragTimer);
    lyricsDragTimer = null;
  }
  if (persist && lyricsDragSession && lyricsWindow && !lyricsWindow.isDestroyed()) {
    try {
      const b = lyricsWindow.getBounds();
      saveLyricsPos(b.x, b.y, b.width);
    } catch {
      /* ignore */
    }
  }
  lyricsDragSession = null;
}

function stopLyricsResize(persist = true) {
  const session = lyricsResizeSession;
  lyricsResizeSession = null;
  if (!session || !lyricsWindow || lyricsWindow.isDestroyed()) return;
  try {
    lyricsWindow.setResizable(false);
    if (persist) {
      const b = lyricsWindow.getBounds();
      saveLyricsPos(b.x, b.y, b.width);
    }
  } catch {
    /* ignore */
  }
}

function readCursorInteractionState() {
  if (process.env.AUREEL_PERF_TRACE === "1" && qaCursorOverride) {
    return qaCursorOverride;
  }
  if (process.platform === "win32") {
    const addon = getWinMemAddon();
    if (addon && typeof addon.getCursorInteractionState === "function") {
      try {
        const bits = Number(addon.getCursorInteractionState()) || 0;
        return {
          cursorVisible: Boolean(bits & 1),
          anyMouseDown: Boolean(bits & 2),
          altDown: Boolean(bits & 4),
        };
      } catch {
        /* ignore */
      }
    }
  }
  return { cursorVisible: true, anyMouseDown: false, altDown: false };
}

function applyLyricsMousePolicy() {
  if (!lyricsWindow || lyricsWindow.isDestroyed()) return;
  // 锁定态下由顶部微胶囊精确控制是否临时放行；未锁定时仅在全屏游戏且鼠标隐藏态自动保护穿透
  const passThrough = lyricsLocked
    ? !lyricsLockInteractive
    : Boolean(gameFullscreenShieldActive);
  try {
    lyricsWindow.setIgnoreMouseEvents(passThrough);
  } catch {
    /* ignore */
  }
}

function applyDesktopStageMousePolicy() {
  if (!mainWindow || mainWindow.isDestroyed() || !desktopStageActive) return;
  // 全屏/无边框游戏且隐藏系统鼠标时（锁视角游戏）强制 100% OS 穿透；正常桌面态下允许三区智能交互（底栏/顶栏/弹窗永不锁死）
  const passThrough = gameFullscreenShieldActive
    ? true
    : desktopStageLocked
      ? !desktopStageTempInteractive
      : false;
  try {
    // 仅全屏游戏防打扰盾禁用焦点；常规桌面悬浮保持 focusable（WS_EX_TRANSPARENT 已保证中间区穿透不抢焦点），杜绝首击丢失或 ESC 失灵
    mainWindow.setFocusable(!gameFullscreenShieldActive);
    if (passThrough) {
      if (gameFullscreenShieldActive) {
        mainWindow.setIgnoreMouseEvents(true);
      } else {
        mainWindow.setIgnoreMouseEvents(true, { forward: true });
      }
    } else {
      mainWindow.setIgnoreMouseEvents(false);
    }
  } catch {
    /* ignore */
  }
}

function stopDesktopStageCursorWatch() {
  if (desktopStageCursorTimer) {
    clearInterval(desktopStageCursorTimer);
    desktopStageCursorTimer = null;
  }
  lastDesktopStageCursorKey = "";
  if (desktopStageTempInteractive) {
    desktopStageTempInteractive = false;
  }
}

function tickDesktopStageCursorOnce() {
  if (!desktopStageActive || !desktopStageLocked || !mainWindow || mainWindow.isDestroyed() || isQuitting) {
    stopDesktopStageCursorWatch();
    return;
  }
  const { cursorVisible, anyMouseDown } = readCursorInteractionState();
  // 全屏游戏锁视角（隐藏鼠标）→ 立刻归位穿透，绝不打扰游戏准星
  if (gameFullscreenShieldActive || !cursorVisible) {
    if (desktopStageTempInteractive) {
      desktopStageTempInteractive = false;
      applyDesktopStageMousePolicy();
    }
    if (lastDesktopStageCursorKey !== "shield") {
      lastDesktopStageCursorKey = "shield";
      try {
        mainWindow.webContents.send("win:desktop-stage-cursor", { x: -9999, y: -9999, inWin: false, anyMouseDown: false });
      } catch {
        /* ignore */
      }
    }
    return;
  }
  let pt;
  let cb;
  try {
    pt = screen.getCursorScreenPoint();
    cb = mainWindow.getContentBounds();
  } catch {
    return;
  }
  const rx = pt.x - cb.x;
  const ry = pt.y - cb.y;
  const inWin = rx >= 0 && rx <= cb.width && ry >= 0 && ry <= cb.height;
  const key = inWin ? `${rx},${ry},${anyMouseDown ? 1 : 0}` : `out,${anyMouseDown ? 1 : 0}`;
  if (key === lastDesktopStageCursorKey) return;
  lastDesktopStageCursorKey = key;
  try {
    mainWindow.webContents.send("win:desktop-stage-cursor", { x: rx, y: ry, inWin, anyMouseDown });
  } catch {
    /* ignore */
  }
}

function startDesktopStageCursorWatch() {
  stopDesktopStageCursorWatch();
  if (!desktopStageActive || !desktopStageLocked || !mainWindow || mainWindow.isDestroyed() || isQuitting) return;
  desktopStageCursorTimer = setInterval(tickDesktopStageCursorOnce, 55);
  tickDesktopStageCursorOnce();
}

function stopDesktopGameGuard() {
  if (gameGuardTimer) {
    clearInterval(gameGuardTimer);
    gameGuardTimer = null;
  }
  if (gameFullscreenShieldActive) {
    gameFullscreenShieldActive = false;
    applyLyricsMousePolicy();
    applyDesktopStageMousePolicy();
  }
}

function syncDesktopGameGuardOnce() {
  const hasLyrics = Boolean(lyricsWindow && !lyricsWindow.isDestroyed());
  const hasStage = Boolean(desktopStageActive && mainWindow && !mainWindow.isDestroyed());
  if ((!hasLyrics && !hasStage) || isQuitting) {
    stopDesktopGameGuard();
    return;
  }
  if (process.platform !== "win32") return;
  const addon = getWinMemAddon();
  const targetHwnd = getWindowHwndString(hasLyrics ? lyricsWindow : mainWindow);
  const checkFn = addon && typeof addon.isForegroundFullscreenApp === "function" ? addon.isForegroundFullscreenApp : null;
  if (!checkFn) return;
  let nextShield = false;
  try {
    const isGameFullscreen = Boolean(checkFn(targetHwnd, process.pid));
    const { cursorVisible } = readCursorInteractionState();
    // 统一极简规则：全屏/无边框游戏且系统鼠标隐藏（锁视角战斗）时自动启用穿透盾；玩家呼出可见鼠标后即可正常操作不锁死
    nextShield = Boolean(isGameFullscreen && !cursorVisible);
  } catch {
    nextShield = false;
  }
  if (nextShield !== gameFullscreenShieldActive) {
    gameFullscreenShieldActive = nextShield;
    if (nextShield) {
      hideLyricsColorWindow(true, false);
      stopLyricsDrag(false);
      stopLyricsResize(false);
      stopMainDrag();
    }
    applyLyricsMousePolicy();
    applyDesktopStageMousePolicy();
  }
}

function startDesktopGameGuard() {
  if (process.platform !== "win32" || isQuitting) return;
  if (!gameGuardTimer) {
    gameGuardTimer = setInterval(syncDesktopGameGuardOnce, 500);
  }
  syncDesktopGameGuardOnce();
}

function setLyricsLockHoverUi(visible) {
  const next = Boolean(visible);
  if (next === lyricsLockHoverVisible) return;
  lyricsLockHoverVisible = next;
  if (lyricsWindow && !lyricsWindow.isDestroyed()) {
    try {
      lyricsWindow.webContents.send("lyrics:lock-hover", next);
    } catch {
      /* ignore */
    }
  }
}

function setLyricsLockInteractive(interactive) {
  const next = Boolean(interactive);
  if (next === lyricsLockInteractive) return;
  lyricsLockInteractive = next;
  applyLyricsMousePolicy();
}

function stopLyricsLockHoverWatch() {
  if (lyricsLockHoverTimer) {
    clearInterval(lyricsLockHoverTimer);
    lyricsLockHoverTimer = null;
  }
  lyricsLockDwellStartAt = 0;
  setLyricsLockHoverUi(false);
  setLyricsLockInteractive(false);
}

function tickLyricsLockHoverOnce() {
  if (!lyricsLocked || !lyricsWindow || lyricsWindow.isDestroyed() || isQuitting) {
    stopLyricsLockHoverWatch();
    return;
  }
  const { cursorVisible, anyMouseDown } = readCursorInteractionState();
  // 铁律 1：系统鼠标隐藏（FPS/动作游戏锁视角）→ 100% 不触发、永不弹胶囊、纯 OS 穿透
  if (!cursorVisible) {
    lyricsLockDwellStartAt = 0;
    setLyricsLockHoverUi(false);
    setLyricsLockInteractive(false);
    return;
  }

  let pt;
  let b;
  try {
    pt = (process.env.AUREEL_PERF_TRACE === "1" && qaCursorOverride && typeof qaCursorOverride.x === "number" && typeof qaCursorOverride.y === "number")
      ? { x: qaCursorOverride.x, y: qaCursorOverride.y }
      : screen.getCursorScreenPoint();
    b = lyricsWindow.getBounds();
  } catch {
    return;
  }

  const inWin = pt.x >= b.x && pt.x <= b.x + b.width && pt.y >= b.y && pt.y <= b.y + b.height;
  if (!inWin) {
    lyricsLockDwellStartAt = 0;
    setLyricsLockHoverUi(false);
    setLyricsLockInteractive(false);
    return;
  }

  // 铁律 2：按住鼠标左/右/中键拖过歌词时绝不触发胶囊或拦截点击（已在胶囊内按下完成点击除外）
  if (anyMouseDown && !lyricsLockInteractive) {
    lyricsLockDwellStartAt = 0;
    if (lyricsLockHoverVisible) setLyricsLockHoverUi(false);
    return;
  }

  const now = Date.now();
  if (!lyricsLockHoverVisible) {
    if (!lyricsLockDwellStartAt) {
      lyricsLockDwellStartAt = now;
      return;
    }
    // 铁律 3：光标显示且未按键停驻满 260ms，顶部柔滑浮现极小「解锁 | ×」微胶囊
    if (now - lyricsLockDwellStartAt < 260) return;
    setLyricsLockHoverUi(true);
  }

  // 铁律 4：歌词正文区域始终 100% 穿透！仅当光标精准落入顶部微胶囊矩形内才放行点击
  const pr = lyricsLockPillRect && lyricsLockPillRect.width > 20 && lyricsLockPillRect.height > 12
    ? {
        x: b.x + lyricsLockPillRect.x - 4,
        y: b.y + lyricsLockPillRect.y - 4,
        w: lyricsLockPillRect.width + 8,
        h: lyricsLockPillRect.height + 8,
      }
    : {
        x: b.x + Math.round(b.width / 2) - 56,
        y: b.y + 4,
        w: 112,
        h: 38,
      };
  const inPill = pt.x >= pr.x && pt.x <= pr.x + pr.w && pt.y >= pr.y && pt.y <= pr.y + pr.h;
  const allowClick = inPill && (!anyMouseDown || lyricsLockInteractive);
  setLyricsLockInteractive(allowClick);
}

function startLyricsLockHoverWatch() {
  stopLyricsLockHoverWatch();
  if (!lyricsLocked || !lyricsWindow || lyricsWindow.isDestroyed() || isQuitting) return;
  lyricsLockHoverTimer = setInterval(tickLyricsLockHoverOnce, 85);
  tickLyricsLockHoverOnce();
}

function setLyricsLocked(locked) {
  lyricsLocked = Boolean(locked);
  stopLyricsLockHoverWatch();
  if (lyricsLocked) {
    hideLyricsColorWindow(true, false);
    stopLyricsDrag(false);
    stopLyricsResize(false);
  }
  if (lyricsWindow && !lyricsWindow.isDestroyed()) {
    applyLyricsMousePolicy();
    lyricsWindow.webContents.send("lyrics:lock-state", lyricsLocked);
    if (lyricsLocked) startLyricsLockHoverWatch();
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("lyrics:lock-state", lyricsLocked);
  }
  rebuildTrayMenu();
}

function pushVolumeStateToLyrics() {
  if (!lyricsWindow || lyricsWindow.isDestroyed()) return;
  try {
    lyricsWindow.webContents.send("lyrics:volume-state", {
      volumePos: Number.isFinite(Number(trayState.volumePos)) ? trayState.volumePos : 0.72,
      muted: Boolean(trayState.muted),
    });
  } catch {
    /* ignore */
  }
}

function pushLyricsStateToMain() {
  const open = Boolean(lyricsWindow && !lyricsWindow.isDestroyed());
  trayState.desktopLyricsOpen = open;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("lyrics:state", open);
    mainWindow.webContents.send("lyrics:lock-state", open ? lyricsLocked : false);
  }
  rebuildTrayMenu();
}

function closeLyricsWindow(notifyMain = true) {
  destroyLyricsColorWindow();
  stopLyricsDrag(false);
  stopLyricsResize(false);
  stopLyricsLockHoverWatch();
  const win = lyricsWindow;
  lyricsWindow = null;
  lyricsLocked = false;
  if (!desktopStageActive) stopDesktopGameGuard();
  if (win && !win.isDestroyed()) {
    try {
      win.destroy();
    } catch {
      try { win.close(); } catch { /* ignore */ }
    }
  }
  if (notifyMain) pushLyricsStateToMain();
  // 后台托盘下关闭桌面歌词后立即切入后台节流并平滑收敛到无歌词 LRU 上限（零锯齿）
  if (isMainWindowInBackground()) {
    syncMainBackgroundThrottling(true);
    setTimeout(() => {
      if (isMainWindowInBackground()) {
        triggerMainProcessGc();
        applyTraySoftWorkingSetEquilibrium("soft");
      }
    }, 550);
  }
}

function openLyricsWindow() {
  syncMainBackgroundThrottling(false);
  if (lyricsWindow && !lyricsWindow.isDestroyed()) {
    lyricsWindow.showInactive();
    pushLyricsStateToMain();
    return true;
  }
  const wa = screen.getPrimaryDisplay().workArea;
  const savedPos = loadSavedLyricsPos();
  const defaultWidth = Math.min(820, Math.max(560, Math.round(wa.width * 0.46)));
  const width = savedPos?.width
    ? Math.max(LYRICS_MIN_WIDTH, Math.min(LYRICS_MAX_WIDTH, savedPos.width))
    : defaultWidth;
  const height = LYRICS_HEIGHT;
  let x = Math.round(wa.x + (wa.width - width) / 2);
  let y = Math.round(wa.y + wa.height - height - 24);
  if (savedPos) {
    const displays = screen.getAllDisplays();
    const visible = displays.some((d) => {
      const b = d.workArea;
      return savedPos.x + width > b.x + 40 && savedPos.x < b.x + b.width - 40 && savedPos.y + height > b.y + 30 && savedPos.y < b.y + b.height - 30;
    });
    if (visible) {
      x = savedPos.x;
      y = savedPos.y;
    }
  }

  lyricsWindow = new BrowserWindow({
    x,
    y,
    width,
    height,
    minWidth: LYRICS_MIN_WIDTH,
    maxWidth: LYRICS_MAX_WIDTH,
    minHeight: LYRICS_HEIGHT,
    maxHeight: LYRICS_HEIGHT,
    frame: false,
    transparent: true,
    hasShadow: false,
    alwaysOnTop: true,
    focusable: false,
    skipTaskbar: true,
    resizable: false,
    roundedCorners: false,
    backgroundColor: "#00000000",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "lyrics-preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      v8CacheOptions: "none",
      backgroundThrottling: false,
    },
  });

  lyricsWindow.setAlwaysOnTop(true, "screen-saver");
  lyricsWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  try {
    const addon = getWinMemAddon();
    const lHwnd = getWindowHwndString(lyricsWindow);
    if (addon && typeof addon.setNoActivateExStyle === "function" && lHwnd) {
      addon.setNoActivateExStyle(lHwnd);
    }
  } catch {
    /* ignore */
  }

  lyricsWindow.once("ready-to-show", () => {
    if (!lyricsWindow || lyricsWindow.isDestroyed()) return;
    lyricsWindow.showInactive();
    applyLyricsMousePolicy();
    lyricsWindow.webContents.send("lyrics:lock-state", lyricsLocked);
    pushVolumeStateToLyrics();
    if (lyricsLocked) startLyricsLockHoverWatch();
    startDesktopGameGuard();
    if (lastLyricPayload) {
      lyricsWindow.webContents.send("lyrics:update", lastLyricPayload);
    }
    pushLyricsStateToMain();
    // 若在后台托盘态打开桌面歌词，1.8s 后为新派生的歌词渲染进程与 GPU 挂上精准 LRU 上限
    if (isMainWindowInBackground()) {
      setTimeout(() => {
        if (isMainWindowInBackground()) {
          applyTraySoftWorkingSetEquilibrium("settle");
        }
      }, 1800);
    }
  });

  lyricsWindow.on("closed", () => {
    destroyLyricsColorWindow();
    stopLyricsDrag(false);
    stopLyricsResize(false);
    stopLyricsLockHoverWatch();
    lyricsWindow = null;
    lyricsLocked = false;
    if (!desktopStageActive) stopDesktopGameGuard();
    pushLyricsStateToMain();
  });

  lyricsWindow.loadFile(path.join(__dirname, "desktop-lyrics.html"));
  pushLyricsStateToMain();
  return true;
}

function toggleLyricsWindow(force) {
  const isOpen = Boolean(lyricsWindow && !lyricsWindow.isDestroyed());
  const wantOpen = force === undefined ? !isOpen : Boolean(force);
  if (wantOpen) {
    openLyricsWindow();
    return true;
  }
  closeLyricsWindow(true);
  return false;
}

function resolvePrimaryPlatformKey() {
  try {
    const vault = readAuthVault();
    let ma = vault?.multiAuth;
    if (typeof ma === "string" && ma.trim()) {
      try {
        ma = JSON.parse(ma);
      } catch {
        ma = null;
      }
    }
    const raw = String(vault?.primaryPlatform || ma?.primaryPlatform || "").toLowerCase();
    if (raw === "kugou" || raw === "kg") return "kg";
    if (raw === "qq") return "qq";
    if (raw === "spotify" || raw === "sp") return "sp";
  } catch {
    /* ignore */
  }
  return "ne";
}

function hasBundledPlatform(plat) {
  if (plat === "ne") {
    return fs.existsSync(path.join(__dirname, "api", "node_modules", "@neteasecloudmusicapienhanced", "api", "server.js"));
  }
  if (plat === "kg") return fs.existsSync(path.join(__dirname, "kugou_api", "server.js"));
  if (plat === "qq") return fs.existsSync(path.join(__dirname, "qq_api", "app.js"));
  if (plat === "sp") return fs.existsSync(path.join(__dirname, "spotify_api", "app.js"));
  return false;
}

function fallbackExternalPortOf(plat) {
  if (plat === "kg") return 3012;
  if (plat === "qq") return 3013;
  if (plat === "sp") return 3014;
  return reservedPorts.ne;
}

function waitTcpReady(port, timeoutMs = 6000) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve) => {
    const probe = () => {
      if (isQuitting) return resolve(false);
      const sock = net.connect({ host: "127.0.0.1", port });
      let done = false;
      const finish = (ok) => {
        if (done) return;
        done = true;
        try {
          sock.destroy();
        } catch {
          /* ignore */
        }
        if (ok) return resolve(true);
        if (Date.now() >= deadline) return resolve(false);
        setTimeout(probe, 55);
      };
      sock.once("connect", () => finish(true));
      sock.once("error", () => finish(false));
      sock.setTimeout(350, () => finish(false));
    };
    probe();
  });
}

const NCM_SPECIAL_ROUTES = {
  "daily_signin.js": "/daily_signin",
  "fm_trash.js": "/fm_trash",
  "personal_fm.js": "/personal_fm",
};

function waitServerListening(srv, timeoutMs = 6000) {
  if (!srv || srv.listening) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, timeoutMs);
    const onListen = () => {
      cleanup();
      resolve();
    };
    const onErr = (err) => {
      cleanup();
      reject(err);
    };
    const cleanup = () => {
      clearTimeout(timer);
      srv.off?.("listening", onListen);
      srv.off?.("error", onErr);
    };
    srv.once("listening", onListen);
    srv.once("error", onErr);
  });
}

function wrapLazyModuleDefs(defs) {
  return defs.map((def) => {
    let modFn = null;
    const modPath = def.module;
    return {
      identifier: def.identifier,
      route: def.route,
      module: (query, reqFn) => {
        if (!modFn) modFn = require(modPath);
        return modFn(query, reqFn);
      },
    };
  });
}

/** 进程内按需逐路由懒加载国内三平台（彻底消除独立 Electron-Node 子进程 ~100MB 重复开销，且仅 require 实际命中的少量路由） */
async function startNeteaseInProcess(port) {
  const apiPkgDir = path.join(__dirname, "api", "node_modules", "@neteasecloudmusicapienhanced", "api");
  const anonFile = path.resolve(os.tmpdir(), "anonymous_token");
  try {
    if (!fs.existsSync(anonFile)) fs.writeFileSync(anonFile, "", "utf8");
  } catch {
    /* ignore */
  }
  try {
    const generateConfig = require(path.join(apiPkgDir, "generateConfig"));
    await Promise.race([generateConfig(), new Promise((r) => setTimeout(r, 1200))]).catch(() => {});
  } catch (err) {
    console.warn("[desktop] ne generateConfig skipped:", err && err.message);
  }
  const { serveNcmApi, getModulesDefinitions } = require(path.join(apiPkgDir, "server"));
  const rawDefs = await getModulesDefinitions(path.join(apiPkgDir, "module"), NCM_SPECIAL_ROUTES, false);
  const lazyDefs = wrapLazyModuleDefs(rawDefs);
  const appExt = await serveNcmApi({
    port,
    host: "127.0.0.1",
    checkVersion: false,
    moduleDefs: lazyDefs,
  });
  const srv = appExt && appExt.server ? appExt.server : null;
  await waitServerListening(srv);
  return srv;
}

async function startKugouInProcess(port) {
  const kgDir = path.join(__dirname, "kugou_api");
  const prevCwd = process.cwd();
  try {
    process.chdir(kgDir);
    process.env.PORT = String(port);
    process.env.HOST = "127.0.0.1";
    const runtime = require(path.join(kgDir, "util", "runtime"));
    if (runtime && typeof runtime.applyCliOverrides === "function") {
      runtime.applyCliOverrides();
    }
    const { startService, getModulesDefinitions } = require(path.join(kgDir, "server"));
    const rawDefs = await getModulesDefinitions(path.join(kgDir, "module"), {}, false);
    const lazyDefs = wrapLazyModuleDefs(rawDefs);
    const appExt = await startService(lazyDefs);
    const srv = appExt && appExt.service ? appExt.service : null;
    await waitServerListening(srv);
    return srv;
  } finally {
    try {
      process.chdir(prevCwd);
    } catch {
      /* ignore */
    }
  }
}

async function startQqInProcess(port) {
  const qqDir = path.join(__dirname, "qq_api");
  const prevCwd = process.cwd();
  try {
    process.chdir(qqDir);
    const config = require(path.join(qqDir, "bin", "config"));
    global.QQ = process.env.QQ || config.qq;
    global.PORT = port;
    global.useDataStatistics = false;
    config.useDataStatistics = false;
    const qqApp = require(path.join(qqDir, "app"));
    qqApp.set("port", port);
    const srv = http.createServer(qqApp);
    await new Promise((resolve, reject) => {
      srv.once("error", reject);
      srv.listen(port, "127.0.0.1", resolve);
    });
    return srv;
  } finally {
    try {
      process.chdir(prevCwd);
    } catch {
      /* ignore */
    }
  }
}

/** Spotify 进程内按需懒加载：借助 Electron net.fetch 原生自动走系统代理/VPN，省去整份 109 MB 独立子进程开销 */
async function startSpotifyInProcess(port) {
  const spDir = path.join(__dirname, "spotify_api");
  const { createSpotifyApiBridge } = require(path.join(spDir, "spotifyApiBridge.cjs"));
  const dataDir =
    process.env.WALNUT_DATA_DIR ||
    path.join(app.getPath("appData"), "WalnutArchive");
  const stateFile = path.join(dataDir, "spotify-kv.json");

  const loadKv = () => {
    try {
      if (fs.existsSync(stateFile)) return JSON.parse(fs.readFileSync(stateFile, "utf8"));
    } catch {
      /* ignore */
    }
    return {};
  };
  const saveKv = (kvObj) => {
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(stateFile, JSON.stringify(kvObj), "utf8");
    } catch {
      /* ignore */
    }
  };
  const kv = loadKv();
  const store = {
    get: (k) => kv[k],
    set: (k, v) => {
      kv[k] = v;
      saveKv(kv);
    },
    delete: (k) => {
      delete kv[k];
      saveKv(kv);
    },
  };

  const bridge = createSpotifyApiBridge({
    store,
    safeStorage: null,
    fetch: (input, init) => electronNet.fetch(input, init),
    openExternal: (url) => shell.openExternal(url),
    language: () => "zh-CN",
    audioDirectory: () => path.join(dataDir, "spotify-audio"),
    onAudioKept: () => {},
  });

  const readJsonBody = (req) =>
    new Promise((resolve, reject) => {
      const chunks = [];
      let total = 0;
      req.on("data", (c) => {
        total += c.length;
        if (total > 2 * 1024 * 1024) {
          req.destroy();
          reject(new Error("Body too large"));
          return;
        }
        chunks.push(c);
      });
      req.on("end", () => {
        try {
          const raw = Buffer.concat(chunks).toString("utf8").trim();
          resolve(raw ? JSON.parse(raw) : {});
        } catch (e) {
          reject(e);
        }
      });
      req.on("error", reject);
    });

  const srv = http.createServer(async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Range");
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }
    const parsed = new URL(req.url || "/", `http://127.0.0.1:${port}`);
    const pathname = parsed.pathname;

    if (pathname === "/health") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true, service: "walnut-spotify-api" }));
      return;
    }
    if (pathname === "/op" && req.method === "POST") {
      try {
        const body = await readJsonBody(req);
        const result = await bridge.request(body?.operation, body?.params ?? {});
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(result));
      } catch (err) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: false, error: { code: "invalid-response", message: String(err?.message || "Bad request") } }));
      }
      return;
    }
    if (pathname.startsWith("/stream/") && req.method === "GET") {
      try {
        const trackId = pathname.slice("/stream/".length);
        const fakeUrl = `walnut-spotify://audio/${trackId}${parsed.search}`;
        const headers = new Headers();
        if (req.headers.range) headers.set("range", String(req.headers.range));
        const webReq = new Request(fakeUrl, { method: "GET", headers });
        const webRes = await bridge.handleAudioRequest(webReq);
        if (!webRes || webRes.type === "error") {
          res.writeHead(502);
          res.end();
          return;
        }
        const outHeaders = {};
        webRes.headers.forEach((v, k) => {
          outHeaders[k] = v;
        });
        res.writeHead(webRes.status, outHeaders);
        if (!webRes.body) {
          res.end();
          return;
        }
        const nodeStream = Readable.fromWeb(webRes.body);
        req.on("close", () => nodeStream.destroy());
        nodeStream.on("error", () => {
          if (!res.writableEnded) res.end();
        });
        nodeStream.pipe(res);
      } catch {
        if (!res.headersSent) res.writeHead(502);
        res.end();
      }
      return;
    }
    res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: false, error: { code: "unsupported", message: "Not found" } }));
  });

  await new Promise((resolve, reject) => {
    srv.once("error", reject);
    srv.listen(port, "127.0.0.1", resolve);
  });
  return srv;
}

/** 统一按需唤醒入口：优先走已安装的音源模组引擎（零重启热插拔、进程内按需懒加载）；仅开发模式显式指定时允许本地捆绑回退 */
async function ensurePlatformApi(plat) {
  platformLastUsedAt.set(plat, Date.now());
  const modMgr = ensureSourceModManager();
  if (modMgr.findModForPlatform(plat)) {
    return modMgr.ensureModServer(plat);
  }
  if (process.env.AUREEL_DEV_BUNDLED !== "1" || !hasBundledPlatform(plat)) {
    const err = new Error(`音源模组 (${plat}) 未安装或未启用`);
    err.code = "MOD_NOT_INSTALLED";
    err.modId = plat;
    throw err;
  }
  const existing = inProcessApis.get(plat);
  if (existing && existing.server && existing.server.listening) {
    return existing.port;
  }
  const inflight = inProcessInflight.get(plat);
  if (inflight) return inflight;

  const port = reservedPorts[plat] || fallbackExternalPortOf(plat);
  const task = (async () => {
    if (process.env.AUREEL_PERF_TRACE === "1") {
      console.log(`[PERF_TRACE] cold-wake platform=${plat} port=${port}`);
    }
    let srv = null;
    if (plat === "ne") srv = await startNeteaseInProcess(port);
    else if (plat === "kg") srv = await startKugouInProcess(port);
    else if (plat === "qq") srv = await startQqInProcess(port);
    else if (plat === "sp") srv = await startSpotifyInProcess(port);
    else throw new Error(`Unknown platform: ${plat}`);
    inProcessApis.set(plat, { port, server: srv });
    return port;
  })();

  inProcessInflight.set(plat, task);
  try {
    return await task;
  } finally {
    inProcessInflight.delete(plat);
  }
}

function startIdlePlatformReaper() {
  /* 全平台音源已统一模组化按需懒加载，无常驻闲置子进程 */
}

async function proxyToPlatform(req, res, plat, targetPath) {
  if (process.env.AUREEL_PERF_TRACE === "1") {
    console.log(`[PERF_TRACE] proxy plat=${plat} ${req.method} ${String(targetPath || "").split("?")[0]}`);
  }
  const method = String(req.method || "GET").toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
  const modMgr = ensureSourceModManager();
  const readyAlready = Boolean(modMgr.isModRunning(plat) || inProcessApis.get(plat)?.server?.listening);

  // 冷唤醒期间：有体请求立即完整缓冲（防丢包），无体 GET/HEAD 请求直接走 end()，彻底杜绝 req.pause()+req.pipe() 死锁挂起
  let bufferedBody = null;
  if (!readyAlready && hasBody && !req.readableEnded && !req.complete) {
    bufferedBody = await new Promise((resolve) => {
      const chunks = [];
      let total = 0;
      const done = () => resolve(Buffer.concat(chunks));
      req.on("data", (c) => {
        total += c.length;
        if (total <= 4 * 1024 * 1024) chunks.push(c);
      });
      req.once("end", done);
      req.once("error", () => resolve(Buffer.alloc(0)));
    });
  }

  let apiPort;
  try {
    apiPort = await ensurePlatformApi(plat);
  } catch (err) {
    if (!res.headersSent) {
      const code =
        err &&
        (err.code === "MOD_NOT_INSTALLED" ||
          err.code === "MOD_DISABLED" ||
          err.code === "MOD_TAMPERED" ||
          err.code === "MOD_CONSENT_REQUIRED")
          ? 503
          : 502;
      res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
      res.end(
        JSON.stringify({
          code,
          modRequired: code === 503,
          modReason: err?.code || "UNAVAILABLE",
          modId: err?.modId || plat,
          message: code === 503 ? "Source mod not installed or disabled" : "Embedded API unavailable",
          error: String(err && err.message ? err.message : err),
        }),
      );
    }
    return;
  }
  // 注意：Node 22 的 IncomingMessage 在读取完 POST 请求体后会 autoDestroy（req.destroyed === true），
  // 因此此处只能检查响应流 res 是否已结束/断开，绝不可用 req.destroyed 误杀冷启 POST（如 Spotify /sp/op）！
  if (res.writableEnded || res.destroyed) return;
  const headers = { ...req.headers, host: `127.0.0.1:${apiPort}` };
  if (bufferedBody !== null) {
    delete headers["transfer-encoding"];
    headers["content-length"] = String(bufferedBody.length);
  }
  const proxyReq = http.request(
    {
      hostname: "127.0.0.1",
      port: apiPort,
      path: targetPath,
      method,
      headers,
      timeout: 35000,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res, { end: true });
    },
  );
  proxyReq.on("timeout", () => {
    proxyReq.destroy(new Error("Upstream API timeout"));
  });
  proxyReq.on("error", (err) => {
    if (err && (err.code === "ECONNREFUSED" || err.code === "ECONNRESET")) {
      inProcessApis.delete(plat);
    }
    if (!res.headersSent) {
      res.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ code: 502, message: "Embedded API unavailable", error: String(err.message || err) }));
    }
  });
  res.on("close", () => {
    if (!res.writableEnded) proxyReq.destroy();
  });
  if (!hasBody || req.readableEnded || req.complete) {
    proxyReq.end(bufferedBody && bufferedBody.length ? bufferedBody : undefined);
  } else if (bufferedBody !== null) {
    proxyReq.end(bufferedBody);
  } else {
    req.pipe(proxyReq, { end: true });
  }
}

function serveStaticFile(req, res, absPath) {
  fs.stat(absPath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }

    const total = stat.size;
    const type = mimeOf(absPath);
    const ext = path.extname(absPath).toLowerCase();
    const cacheHeader = ext === ".html" ? "no-cache" : "public, max-age=3600";
    const range = req.headers.range;

    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
      if (m) {
        let start = m[1] === "" ? 0 : Number(m[1]);
        let end = m[2] === "" ? total - 1 : Number(m[2]);
        if (m[1] === "" && m[2] !== "") {
          start = Math.max(0, total - Number(m[2]));
          end = total - 1;
        }
        end = Math.min(end, total - 1);
        if (start >= 0 && start <= end && end < total) {
          res.writeHead(206, {
            "Content-Type": type,
            "Content-Length": String(end - start + 1),
            "Content-Range": `bytes ${start}-${end}/${total}`,
            "Accept-Ranges": "bytes",
            "Cache-Control": cacheHeader,
          });
          fs.createReadStream(absPath, { start, end }).pipe(res);
          return;
        }
      }
    }

    res.writeHead(200, {
      "Content-Type": type,
      "Content-Length": String(total),
      "Accept-Ranges": "bytes",
      "Cache-Control": cacheHeader,
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(absPath).pipe(res);
  });
}

function startWebServer(webPort, ports) {
  const webRoot = path.join(__dirname, "web");
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      const rawUrl = req.url || "/";
      let pathname = "/";
      try {
        pathname = decodeURIComponent(rawUrl.split("?")[0]);
      } catch {
        pathname = rawUrl.split("?")[0] || "/";
      }

      // 0. 性能实测专用诊断接口（仅在 AUREEL_PERF_TRACE=1 测试环境变量显式开启时存在，日常使用不开放）
      if (process.env.AUREEL_PERF_TRACE === "1" && pathname.startsWith("/__perf-test/")) {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        try {
          const urlObj = new URL(rawUrl, "http://127.0.0.1");
          if (pathname === "/__perf-test/tray") {
            const modeParam = (urlObj.searchParams.get("mode") || "state").trim();
            if (modeParam === "hide" && mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.hide();
              notifyBackgroundMode(true);
            } else if (modeParam === "minimize" && mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.minimize();
              notifyBackgroundMode(true);
            } else if (modeParam === "show" && mainWindow && !mainWindow.isDestroyed()) {
              restoreMainWindow();
            }
            res.writeHead(200);
            res.end(JSON.stringify({
              ok: true,
              visible: Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()),
              minimized: Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isMinimized()),
              bounds: mainWindow && !mainWindow.isDestroyed() ? mainWindow.getBounds() : null,
            }));
            return;
          }
          if (pathname === "/__perf-test/settings-visual") {
            const openParam = (urlObj.searchParams.get("open") || "1") === "1";
            const info = mainWindow && !mainWindow.isDestroyed()
              ? await mainWindow.webContents.executeJavaScript(`(async () => {
                  if (${openParam}) {
                    const btn = document.querySelector('#nav-settings, [data-action="open-settings"], button[aria-label*="设置"]');
                    if (btn) btn.click();
                    await new Promise((r) => setTimeout(r, 180));
                    const tab = document.querySelector('[data-settings-tab="visual"]');
                    if (tab) tab.click();
                    await new Promise((r) => setTimeout(r, 220));
                    return { opened: Boolean(document.getElementById('pref-fps-live-hint')), hint: document.getElementById('pref-fps-live-hint')?.textContent || null };
                  } else {
                    const closeBtn = document.querySelector('.modal-close, [data-action="close-modal"]');
                    if (closeBtn) closeBtn.click();
                    return { closed: true };
                  }
                })()`).catch(() => null)
              : null;
            res.writeHead(200);
            res.end(JSON.stringify({ ok: true, info }));
            return;
          }
          if (pathname === "/__perf-test/stats") {
            const rendererStats = mainWindow && !mainWindow.isDestroyed()
              ? await mainWindow.webContents.executeJavaScript("window.__aureelPerfStats ? window.__aureelPerfStats() : null").catch(() => null)
              : null;
            res.writeHead(200);
            res.end(JSON.stringify({
              ok: true,
              visible: Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()),
              bounds: mainWindow && !mainWindow.isDestroyed() ? mainWindow.getBounds() : null,
              renderer: rendererStats,
            }));
            return;
          }
          if (pathname === "/__perf-test/drag-test") {
            const result = mainWindow && !mainWindow.isDestroyed()
              ? await mainWindow.webContents.executeJavaScript(`(async () => {
                  const canvas = document.querySelector('#three-scene canvas');
                  if (!canvas) return { error: 'no-canvas' };
                  const r = canvas.getBoundingClientRect();
                  const cx = r.left + r.width * 0.5;
                  const cy = r.top + r.height * 0.5;
                  const fire = (type, x, y, buttons) => canvas.dispatchEvent(new PointerEvent(type, {
                    bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', button: 0, buttons, clientX: x, clientY: y
                  }));
                  const before = window.__aureelPerfStats ? window.__aureelPerfStats() : null;
                  for (let round = 0; round < 3; round++) {
                    fire('pointerdown', cx, cy, 1);
                    for (let s = 1; s <= 12; s++) {
                      await new Promise(res => setTimeout(res, 12));
                      fire('pointermove', cx - s * 28, cy + (round % 2 === 0 ? -1 : 1) * s * 14, 1);
                    }
                    fire('pointerup', cx - 336, cy, 0);
                    await new Promise(res => setTimeout(res, 180));
                  }
                  const immediatelyAfter = window.__aureelPerfStats ? window.__aureelPerfStats() : null;
                  // 模拟鼠标停留在磁带上不动（之前 hoverLifts.size===0 会永久死锁 quietIdle）
                  fire('pointermove', cx, cy, 0);
                  await new Promise(res => setTimeout(res, 4200));
                  const afterIdle = window.__aureelPerfStats ? window.__aureelPerfStats() : null;
                  return { before, immediatelyAfter, afterIdle };
                })()`).catch((e) => ({ error: String(e) }))
              : { error: "no-window" };
            res.writeHead(200);
            res.end(JSON.stringify({ ok: true, result }));
            return;
          }
          if (pathname === "/__perf-test/tray-menu") {
            const modeParam = (urlObj.searchParams.get("mode") || "open").trim();
            let errMsg = null;
            try {
              if (modeParam === "open") {
                showCustomTrayMenu();
              } else if (modeParam === "close") {
                hideCustomTrayMenu();
              }
            } catch (e) {
              errMsg = e && e.message ? e.message : String(e);
            }
            res.writeHead(200);
            res.end(JSON.stringify({
              ok: !errMsg,
              error: errMsg,
              exists: Boolean(trayMenuWindow && !trayMenuWindow.isDestroyed()),
              visible: Boolean(trayMenuWindow && !trayMenuWindow.isDestroyed() && trayMenuWindow.isVisible()),
              bounds: trayMenuWindow && !trayMenuWindow.isDestroyed() ? trayMenuWindow.getBounds() : null,
            }));
            return;
          }
          if (pathname === "/__perf-test/enter") {
            const actionRes = mainWindow && !mainWindow.isDestroyed()
              ? await mainWindow.webContents.executeJavaScript(`(async () => {
                  const enterBtn = document.querySelector('.entry-start');
                  if (enterBtn && !enterBtn.disabled) enterBtn.click();
                  for (let i = 0; i < 45; i++) {
                    await new Promise(r => setTimeout(r, 200));
                    const st = window.__aureelPerfStats ? window.__aureelPerfStats() : null;
                    if (st && st.mode === 'archive') break;
                    const skipBtn = document.querySelector('#skip, [data-action="skip"]');
                    if (skipBtn && st && st.mode === 'boot') {
                      skipBtn.click();
                    }
                    const backBtn = document.querySelector('.back-button, [data-action="back"]');
                    if (backBtn && st && st.mode === 'detail') {
                      backBtn.click();
                    }
                  }
                  return {
                    clicked: Boolean(enterBtn),
                    hasGc: typeof window.gc === 'function',
                    stats: window.__aureelPerfStats ? window.__aureelPerfStats() : null
                  };
                })()`).catch((e) => ({ error: String(e) }))
              : { error: "no-window" };
            res.writeHead(200);
            res.end(JSON.stringify({ ok: true, result: actionRes }));
            return;
          }
          if (pathname === "/__perf-test/theme") {
            const targetTheme = (urlObj.searchParams.get("value") || "light").trim();
            const resTheme = mainWindow && !mainWindow.isDestroyed()
              ? await mainWindow.webContents.executeJavaScript(`(() => {
                  const isDarkNow = document.documentElement.dataset.darkSurface === 'true';
                  const wantDark = ${JSON.stringify(targetTheme === "dark")};
                  const btn = document.querySelector('[data-action="theme-toggle"], [data-action="toggle-theme"], #pb-theme, button[title*="主题"], button[aria-label*="主题"]');
                  if (btn && isDarkNow !== wantDark) btn.click();
                  return { isDarkNow, wantDark, clicked: Boolean(btn && isDarkNow !== wantDark) };
                })()`).catch(() => null)
              : null;
            res.writeHead(200);
            res.end(JSON.stringify({ ok: true, targetTheme, resTheme }));
            return;
          }
          if (pathname === "/__perf-test/set-fps") {
            const fpsParam = Number(urlObj.searchParams.get("fps") || "60");
            const rFps = mainWindow && !mainWindow.isDestroyed()
              ? await mainWindow.webContents.executeJavaScript(`(() => { window.__aureelSetFps?.(${fpsParam}); return window.__aureelPerfStats?.() ?? null; })()`).catch(() => null)
              : null;
            res.writeHead(200);
            res.end(JSON.stringify({ ok: true, fps: fpsParam, renderer: rFps }));
            return;
          }
          if (pathname === "/__perf-test/play") {
            const rPlay = mainWindow && !mainWindow.isDestroyed()
              ? await mainWindow.webContents.executeJavaScript(`(() => { window.__aureelPlayNow?.(); return window.__aureelPerfStats?.() ?? null; })()`).catch(() => null)
              : null;
            res.writeHead(200);
            res.end(JSON.stringify({ ok: true, renderer: rPlay }));
            return;
          }
          if (pathname === "/__perf-test/resize-stress") {
            if (!mainWindow || mainWindow.isDestroyed()) {
              res.writeHead(404);
              res.end(JSON.stringify({ ok: false }));
              return;
            }
            const orig = mainWindow.getBounds();
            const continuous = urlObj.searchParams.get("continuous") === "1";
            await mainWindow.webContents.executeJavaScript("document.body.classList.add('is-win-resizing')").catch(() => {});
            const t0 = Date.now();
            const steps = continuous
              ? [
                  // 32 步高密度连续拖拽：涵盖向右/下缩小（跨过 1100px 布局阈值）、缩至极限 960×640、放大至 1680×960、左上角位移缩放与回归原尺寸
                  ...Array.from({ length: 10 }, (_, i) => ({ x: orig.x, y: orig.y, width: Math.round(orig.width - (orig.width - 960) * ((i + 1) / 10)), height: Math.round(orig.height - (orig.height - 640) * ((i + 1) / 10)) })),
                  ...Array.from({ length: 10 }, (_, i) => ({ x: orig.x, y: orig.y, width: Math.round(960 + (1680 - 960) * ((i + 1) / 10)), height: Math.round(640 + (960 - 640) * ((i + 1) / 10)) })),
                  ...Array.from({ length: 6 }, (_, i) => ({ x: Math.round(orig.x - 40 * ((i + 1) / 6)), y: Math.round(orig.y - 24 * ((i + 1) / 6)), width: Math.round(1680 - (1680 - 1120) * ((i + 1) / 6)), height: Math.round(960 - (960 - 720) * ((i + 1) / 6)) })),
                  ...Array.from({ length: 6 }, (_, i) => ({ x: Math.round(orig.x - 40 * (1 - (i + 1) / 6)), y: Math.round(orig.y - 24 * (1 - (i + 1) / 6)), width: Math.round(1120 + (orig.width - 1120) * ((i + 1) / 6)), height: Math.round(720 + (orig.height - 720) * ((i + 1) / 6)) })),
                ]
              : [
                  { x: orig.x, y: orig.y, width: 1200, height: 760 },
                  { x: orig.x, y: orig.y, width: 1020, height: 680 },
                  { x: orig.x, y: orig.y, width: 1360, height: 840 },
                  { x: orig.x, y: orig.y, width: 1560, height: 940 },
                  { x: orig.x, y: orig.y, width: orig.width, height: orig.height },
                ];
            const stepDelay = continuous ? 20 : 90;
            for (const s of steps) {
              setMainWindowBoundsAtomic({ x: s.x, y: s.y, width: s.width, height: s.height });
              await new Promise((r) => setTimeout(r, stepDelay));
            }
            await mainWindow.webContents.executeJavaScript("document.body.classList.remove('is-win-resizing'); window.dispatchEvent(new Event('resize'));").catch(() => {});
            await new Promise((r) => setTimeout(r, 250));
            const endBounds = mainWindow.getBounds();
            const rendererStats = await mainWindow.webContents.executeJavaScript("window.__aureelPerfStats ? window.__aureelPerfStats() : null").catch(() => null);
            res.writeHead(200);
            res.end(JSON.stringify({ ok: true, steps: steps.length, elapsedMs: Date.now() - t0, orig, endBounds, renderer: rendererStats }));
            return;
          }
          if (pathname === "/__perf-test/resize-preview-test") {
            if (!mainWindow || mainWindow.isDestroyed()) {
              res.writeHead(404);
              res.end(JSON.stringify({ ok: false }));
              return;
            }
            const orig = mainWindow.getBounds();
            const outOverlay = (urlObj.searchParams.get("outOverlay") || "").trim();
            const targetW = Math.max(960, Number(urlObj.searchParams.get("w") || 1080));
            const targetH = Math.max(640, Number(urlObj.searchParams.get("h") || 700));
            const disp = screen.getDisplayMatching(orig);
            const ob = disp.bounds;
            const win = ensureResizePreviewWindow(ob);
            if (!resizePreviewReady) {
              await new Promise((r) => setTimeout(r, 260));
            }
            const nextRect = { x: orig.x, y: orig.y, width: targetW, height: targetH };
            pushResizePreview({
              visible: true,
              dark: trayState.dark,
              x: nextRect.x - ob.x,
              y: nextRect.y - ob.y,
              w: nextRect.width,
              h: nextRect.height,
              atMinLimit: targetW <= 960 || targetH <= 640,
            });
            await new Promise((r) => setTimeout(r, 180));
            let overlaySize = null;
            if (outOverlay && win && !win.isDestroyed()) {
              const img = await win.webContents.capturePage();
              overlaySize = img.getSize();
              fs.writeFileSync(outOverlay, img.toPNG());
            }
            // 提交单次原子落位缩放
            setMainWindowBoundsAtomic(nextRect);
            savedNormalBounds = { ...nextRect };
            try { mainWindow.setBackgroundColor("#00000000"); } catch {}
            mainWindow.webContents.send("win:resize-commit");
            await new Promise((r) => setTimeout(r, 260));
            hideResizePreviewSmooth();
            await new Promise((r) => setTimeout(r, 150));
            const endBounds = mainWindow.getBounds();
            const rendererStats = await mainWindow.webContents.executeJavaScript("window.__aureelPerfStats ? window.__aureelPerfStats() : null").catch(() => null);
            res.writeHead(200);
            res.end(JSON.stringify({ ok: true, orig, endBounds, overlaySize, renderer: rendererStats }));
            return;
          }
          if (pathname === "/__perf-test/test-update-toast") {
            const ver = (urlObj.searchParams.get("version") || "9.9.9").trim();
            const openAbout = urlObj.searchParams.get("openAbout") === "1";
            const toastRes = showUpdateAvailableNotification({
              latestVersion: ver,
              releaseNotes: "全新桌面悬浮词幕、144Hz 丝滑缩放、托盘零闪烁恢复与全屏智能省电",
              force: true,
            });
            if (openAbout) openAboutUpdatePanel();
            res.writeHead(200);
            res.end(JSON.stringify({ ok: true, toast: toastRes, openedAbout: openAbout }));
            return;
          }
          if (pathname === "/__perf-test/occlusion-state") {
            const simulate = urlObj.searchParams.get("simulate");
            if (simulate === "1" || simulate === "0") {
              occludedByOtherApp = simulate === "1" && hibernateOnOtherFullscreen && !desktopStageActive;
              notifyBackgroundMode(isMainWindowInBackground());
            }
            res.writeHead(200);
            res.end(JSON.stringify({
              ok: true,
              hibernateOnOtherFullscreen,
              occludedByOtherApp,
              lastBackgroundMode,
              inBg: isMainWindowInBackground(),
            }));
            return;
          }
          if (pathname === "/__perf-test/lyrics-capture") {
            const outHover = (urlObj.searchParams.get("outHover") || "").trim();
            const outLocked = (urlObj.searchParams.get("outLocked") || "").trim();
            const resizeTo = Number(urlObj.searchParams.get("resizeTo") || 0);
            openLyricsWindow();
            await new Promise((r) => setTimeout(r, 420));
            if (!lyricsWindow || lyricsWindow.isDestroyed()) {
              res.writeHead(500);
              res.end(JSON.stringify({ ok: false, error: "no lyricsWindow" }));
              return;
            }
            const now = Date.now();
            lyricsWindow.webContents.send("lyrics:update", {
              trackId: 99999,
              lineIndex: 3,
              title: "夜风海岸",
              artist: "Aureel",
              current: "夜风穿过沉睡的海岸线",
              trans: "The night breeze drifts across the quiet shore",
              playing: false,
              audioTime: 10.65,
              sentAt: now,
              lineStart: 10.0,
              lineEnd: 11.4,
              words: [
                { t: "夜风", s: 10.0, e: 10.3 },
                { t: "穿过", s: 10.3, e: 10.55 },
                { t: "沉睡", s: 10.55, e: 10.85 },
                { t: "的海岸线", s: 10.85, e: 11.4 },
              ],
            });
            if (resizeTo >= LYRICS_MIN_WIDTH && resizeTo <= LYRICS_MAX_WIDTH) {
              const b0 = lyricsWindow.getBounds();
              try { lyricsWindow.setResizable(true); } catch {}
              lyricsWindow.setBounds({ x: b0.x, y: b0.y, width: Math.round(resizeTo), height: b0.height }, false);
              try { lyricsWindow.setResizable(false); } catch {}
            }
            await new Promise((r) => setTimeout(r, 160));
            const boundsAfterResize = lyricsWindow.getBounds();
            if (outHover) {
              await lyricsWindow.webContents.executeJavaScript("document.body.classList.add('is-dragging')").catch(() => {});
              await new Promise((r) => setTimeout(r, 220));
              const imgH = await lyricsWindow.webContents.capturePage();
              fs.writeFileSync(outHover, imgH.toPNG());
              await lyricsWindow.webContents.executeJavaScript("document.body.classList.remove('is-dragging')").catch(() => {});
            }
            setLyricsLocked(true);
            await new Promise((r) => setTimeout(r, 140));
            lyricsWindow.webContents.send("lyrics:lock-hover", true);
            await new Promise((r) => setTimeout(r, 240));
            const lockedPillRect = await lyricsWindow.webContents.executeJavaScript(`(() => {
              const r = document.getElementById('dl-lock-pill')?.getBoundingClientRect();
              return r ? { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) } : null;
            })()`).catch(() => null);
            if (outLocked) {
              const imgL = await lyricsWindow.webContents.capturePage();
              fs.writeFileSync(outLocked, imgL.toPNG());
            }
            await lyricsWindow.webContents.executeJavaScript("document.getElementById('dl-lock-close')?.click()").catch(() => {});
            await new Promise((r) => setTimeout(r, 180));
            const closedFromLock = !lyricsWindow || lyricsWindow.isDestroyed();
            res.writeHead(200);
            res.end(JSON.stringify({ ok: true, boundsAfterResize, lockedPillRect, closedFromLock }));
            return;
          }
          if (pathname === "/__perf-test/v120-probe") {
            const action = (urlObj.searchParams.get("action") || "").trim();
            if (!mainWindow || mainWindow.isDestroyed()) {
              res.writeHead(404);
              res.end(JSON.stringify({ ok: false }));
              return;
            }
            if (action === "atlas") {
              const info = await mainWindow.webContents.executeJavaScript("window.__atlasDebug ? window.__atlasDebug() : null").catch(() => null);
              res.writeHead(200);
              res.end(JSON.stringify({ ok: true, atlas: info }));
              return;
            }
            if (action === "wheel") {
              const info = await mainWindow.webContents.executeJavaScript(`(async () => {
                const audio = document.querySelector('audio');
                const canvas = document.querySelector('#stage canvas');
                const beforeSrc = audio ? audio.src : '';
                const beforePaused = audio ? audio.paused : true;
                const beforeName = document.getElementById('selected-name')?.textContent || '';
                if (!canvas) return { ok: false, error: 'no canvas' };
                const r = canvas.getBoundingClientRect();
                for (let i = 0; i < 4; i++) {
                  canvas.dispatchEvent(new WheelEvent('wheel', {
                    deltaY: 120,
                    clientX: r.left + r.width * 0.5,
                    clientY: r.top + r.height * 0.5,
                    bubbles: true,
                    cancelable: true,
                  }));
                  await new Promise((res) => setTimeout(res, 60));
                }
                await new Promise((res) => setTimeout(res, 700));
                const afterSrc = audio ? audio.src : '';
                const afterPaused = audio ? audio.paused : true;
                const afterName = document.getElementById('selected-name')?.textContent || '';
                canvas.dispatchEvent(new WheelEvent('wheel', {
                  deltaY: 120,
                  shiftKey: true,
                  clientX: r.left + r.width * 0.5,
                  clientY: r.top + r.height * 0.5,
                  bubbles: true,
                  cancelable: true,
                }));
                await new Promise((res) => setTimeout(res, 500));
                const afterShiftName = document.getElementById('selected-name')?.textContent || '';
                return {
                  ok: true,
                  beforeName,
                  afterName,
                  afterShiftName,
                  movedFocus: afterName !== beforeName || afterShiftName !== beforeName,
                  audioUnchanged: beforeSrc === afterSrc && beforePaused === afterPaused,
                };
              })()`).catch((e) => ({ ok: false, error: String(e) }));
              res.writeHead(200);
              res.end(JSON.stringify({ ok: true, wheel: info }));
              return;
            }
            if (action === "settings-state") {
              const info = await mainWindow.webContents.executeJavaScript(`(() => {
                const cb = document.querySelector('input[data-pref="hibernateOnOtherFullscreen"]');
                const labels = Array.from(document.querySelectorAll('#settings-body .pref-meta strong')).map((el) => el.textContent);
                const head = document.querySelector('#settings-pane-head h2')?.textContent || '';
                const activeTab = document.querySelector('.settings-nav-btn.active')?.getAttribute('data-settings-tab') || '';
                return { hasToggle: Boolean(cb), checked: Boolean(cb?.checked), labels, head, activeTab };
              })()`).catch(() => null);
              res.writeHead(200);
              res.end(JSON.stringify({ ok: true, settings: info }));
              return;
            }
            if (action === "lyrics-open") {
              openLyricsWindow();
              res.writeHead(200);
              res.end(JSON.stringify({ ok: true, open: Boolean(lyricsWindow && !lyricsWindow.isDestroyed()) }));
              return;
            }
            if (action === "lyrics-close") {
              closeLyricsWindow(true);
              res.writeHead(200);
              res.end(JSON.stringify({ ok: true, open: false }));
              return;
            }
            if (action === "system-resume") {
              notifyBackgroundMode(false);
              try { mainWindow.webContents.send("win:system-resume"); } catch {}
              res.writeHead(200);
              res.end(JSON.stringify({ ok: true }));
              return;
            }
          }
          if (pathname === "/__perf-test/maximize-cycle") {
            if (!mainWindow || mainWindow.isDestroyed()) {
              res.writeHead(404);
              res.end(JSON.stringify({ ok: false }));
              return;
            }
            toggleWindowMaximize();
            await new Promise((r) => setTimeout(r, 260));
            const maxed = isWindowExpanded();
            toggleWindowMaximize();
            await new Promise((r) => setTimeout(r, 320));
            const restored = !isWindowExpanded();
            const bounds = mainWindow.getBounds();
            res.writeHead(200);
            res.end(JSON.stringify({ ok: true, maxed, restored, bounds }));
            return;
          }
          if (pathname === "/__perf-test/capture") {
            const target = (urlObj.searchParams.get("target") || "main").trim();
            const outFile = (urlObj.searchParams.get("out") || "").trim();
            const win = target === "tray" ? trayMenuWindow : target === "lyrics" ? lyricsWindow : mainWindow;
            if (!win || win.isDestroyed()) {
              res.writeHead(404);
              res.end(JSON.stringify({ ok: false, error: "window-not-found" }));
              return;
            }
            const img = await win.webContents.capturePage();
            const size = img.getSize();
            const bmp = img.toBitmap(); // BGRA
            const readPx = (px, py) => {
              const cx = Math.max(0, Math.min(size.width - 1, px));
              const cy = Math.max(0, Math.min(size.height - 1, py));
              const idx = (cy * size.width + cx) * 4;
              return { r: bmp[idx + 2], g: bmp[idx + 1], b: bmp[idx], a: bmp[idx + 3] };
            };
            const corners = {
              TL_0_0: readPx(0, 0),
              TL_3_3: readPx(3, 3),
              TR_outer: readPx(size.width - 4, 3),
              BL_outer: readPx(3, size.height - 4),
              BR_outer: readPx(size.width - 4, size.height - 4),
              CENTER: readPx(Math.floor(size.width / 2), Math.floor(size.height / 2)),
            };
            if (outFile) {
              fs.writeFileSync(outFile, img.toPNG());
            }
            res.writeHead(200);
            res.end(JSON.stringify({ ok: true, size, corners, outFile: outFile || null }));
            return;
          }
          if (pathname === "/__perf-test/mem-guard") {
            if (urlObj.searchParams.has("qaCursorReset")) {
              qaCursorOverride = null;
              tickLyricsLockHoverOnce();
              syncDesktopGameGuardOnce();
            } else if (urlObj.searchParams.has("qaCursorVisible")) {
              const vis = urlObj.searchParams.get("qaCursorVisible") === "1";
              const down = urlObj.searchParams.get("qaMouseDown") === "1";
              const alt = urlObj.searchParams.get("qaAltDown") === "1";
              const rx = urlObj.searchParams.get("qaCursorX");
              const ry = urlObj.searchParams.get("qaCursorY");
              qaCursorOverride = {
                cursorVisible: vis,
                anyMouseDown: down,
                altDown: alt,
                ...(rx !== null && ry !== null ? { x: Number(rx), y: Number(ry) } : {}),
              };
              tickLyricsLockHoverOnce();
              syncDesktopGameGuardOnce();
            }
            if (urlObj.searchParams.get("triggerLockHotkey") === "1") {
              if (lyricsWindow && !lyricsWindow.isDestroyed()) {
                setLyricsLocked(!lyricsLocked);
              }
            }
            if (urlObj.searchParams.get("triggerGuard") === "1") {
              syncDesktopGameGuardOnce();
            }
            const setTheme = urlObj.searchParams.get("trayTheme");
            if (setTheme === "light" || setTheme === "dark") {
              trayState.dark = setTheme === "dark";
              pushStateToTrayMenu();
            }
            const setVol = urlObj.searchParams.get("setTrayVol");
            if (setVol !== null && trayMenuWindow && !trayMenuWindow.isDestroyed()) {
              const v = Math.max(0, Math.min(1, Number(setVol)));
              await trayMenuWindow.webContents.executeJavaScript(`(() => {
                const track = document.getElementById('tm-vol-slider');
                if (!track) return false;
                const r = track.getBoundingClientRect();
                const x = r.left + r.width * ${v};
                const y = r.top + r.height * 0.5;
                track.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, buttons: 1, clientX: x, clientY: y, pointerId: 1 }));
                track.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, buttons: 0, clientX: x, clientY: y, pointerId: 1 }));
                return document.getElementById('tm-vol-pct')?.textContent || '';
              })()`).catch(() => null);
            }
            if (urlObj.searchParams.get("toggleTrayMute") === "1" && trayMenuWindow && !trayMenuWindow.isDestroyed()) {
              await trayMenuWindow.webContents.executeJavaScript(`(() => {
                document.getElementById('tm-vol-mute')?.click();
                return document.getElementById('tm-vol-pct')?.textContent || '';
              })()`).catch(() => null);
            }
            const metrics = app.getAppMetrics().map((m) => ({
              pid: m.pid,
              type: m.type,
              serviceName: m.serviceName || "",
              wsMB: Number((((m.memory && m.memory.workingSetSize) || 0) / 1024).toFixed(2)),
              privMB: Number((((m.memory && m.memory.privateBytes) || 0) / 1024).toFixed(2)),
            }));
            const totalWsMB = Number(metrics.reduce((s, x) => s + x.wsMB, 0).toFixed(2));
            const hasLyrics = Boolean(lyricsWindow && !lyricsWindow.isDestroyed());
            res.writeHead(200);
            res.end(JSON.stringify({
              ok: true,
              totalWsMB,
              metrics,
              mainVisible: Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()),
              inBackground: isMainWindowInBackground(),
              gameFullscreenShieldActive,
              lyricsOpen: hasLyrics,
              lyricsLocked,
              lyricsFocusable: hasLyrics ? lyricsWindow.isFocusable() : null,
              lyricsBounds: hasLyrics ? lyricsWindow.getBounds() : null,
              lyricsLockPillRect,
              lyricsLockHoverVisible,
              lyricsLockInteractive,
              cursorState: readCursorInteractionState(),
              trayState: {
                title: trayState.title,
                artist: trayState.artist,
                playing: trayState.playing,
                dark: typeof trayState.dark === "boolean" ? trayState.dark : nativeTheme.shouldUseDarkColors,
                volumePos: trayState.volumePos,
                muted: trayState.muted,
              },
            }));
            return;
          }
        } catch (err) {
          res.writeHead(500);
          res.end(JSON.stringify({ ok: false, error: err && err.message ? err.message : String(err) }));
          return;
        }
      }

      // 0. 桌面端独立账号保险箱读写端点（仅监听 127.0.0.1 同源访问）
      if (pathname.startsWith("/local/")) {
        const handled = await ensureLocalLibrary().handleHttpRequest(req, res, pathname);
        if (handled) return;
      }
      if (pathname === "/__desktop-auth/load") {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(JSON.stringify({ ok: true, vault: readAuthVault() }));
        return;
      }
      if (pathname === "/__desktop-auth/save" && req.method === "POST") {
        const chunks = [];
        let total = 0;
        req.on("data", (c) => {
          total += c.length;
          if (total <= 512 * 1024) chunks.push(c);
        });
        req.on("end", () => {
          try {
            const payload = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
            const ok = writeAuthVault(payload);
            res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
            res.end(JSON.stringify({ ok }));
          } catch {
            res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
            res.end(JSON.stringify({ ok: false }));
          }
        });
        return;
      }

      if (pathname === "/__desktop-prefs/load") {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(JSON.stringify({ ok: true, prefs: readStudioPrefs() }));
        return;
      }
      if (pathname === "/__desktop-prefs/save" && req.method === "POST") {
        const chunks = [];
        let total = 0;
        req.on("data", (c) => {
          total += c.length;
          if (total <= 256 * 1024) chunks.push(c);
        });
        req.on("end", () => {
          try {
            const payload = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
            const ok = writeStudioPrefs(payload);
            res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
            res.end(JSON.stringify({ ok }));
          } catch {
            res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
            res.end(JSON.stringify({ ok: false }));
          }
        });
        return;
      }

      // 1. 同源封面图片代理（解决酷狗/QQ/汽水部分 CDN 缺少 CORS 头导致 3D 磁带贴图空白）
      if (pathname === "/img-proxy") {
        try {
          const urlObj = new URL(rawUrl, "http://127.0.0.1");
          const target = (urlObj.searchParams.get("url") || "").trim();
          const parsed = new URL(target);
          if ((parsed.protocol !== "https:" && parsed.protocol !== "http:") || !IMG_PROXY_HOSTS.test(parsed.hostname)) {
            res.writeHead(403);
            res.end("Forbidden");
            return;
          }
          const r = await fetchBuffer(
            parsed.toString(),
            5000,
            { Referer: `${parsed.protocol}//${parsed.hostname}/` },
            { allowedHostRe: IMG_PROXY_HOSTS },
          );
          const ok2xx = r.status >= 200 && r.status < 300;
          res.writeHead(r.status, {
            "Content-Type": r.contentType,
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": ok2xx ? "public, max-age=86400" : "no-store",
          });
          res.end(r.body);
        } catch {
          res.writeHead(502);
          res.end();
        }
        return;
      }

      // 2. 酷狗 KRC 逐字歌词代理（与 vite.config.ts 保持一致：支持 hash 精确匹配 + 歌名二次召回）
      if (pathname === "/api-krc") {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        try {
          const urlObj = new URL(rawUrl, "http://127.0.0.1");
          const keyword = (urlObj.searchParams.get("keyword") || "").trim();
          const altKeywordsRaw = (urlObj.searchParams.get("altKeywords") || "").trim();
          const artistHint = (urlObj.searchParams.get("artist") || "").trim();
          const strictArtist = urlObj.searchParams.get("strictArtist") === "1";
          const strictHash = urlObj.searchParams.get("strictHash") === "1";
          const hash = (urlObj.searchParams.get("hash") || "").trim();
          const durMs = Math.max(0, Math.round(Number(urlObj.searchParams.get("duration") || 0)));
          const topN = Math.min(4, Math.max(1, Math.round(Number(urlObj.searchParams.get("top") || 1))));
          if (!keyword && !hash && !altKeywordsRaw) {
            res.end(JSON.stringify({ ok: false }));
            return;
          }
          const normStr = (s) => String(s || "").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "").trim();
          const artistNorm = normStr(artistHint);
          const artistMatches = (singer) => {
            if (!artistNorm) return false;
            const sn = normStr(singer);
            return Boolean(sn && (sn.includes(artistNorm) || artistNorm.includes(sn)));
          };
          const searchKrc = async (kw, h) => {
            try {
              const q =
                `https://krcs.kugou.com/search?ver=1&man=yes&client=mobi` +
                (kw ? `&keyword=${encodeURIComponent(kw)}` : "") +
                (h ? `&hash=${encodeURIComponent(h)}` : "") +
                (durMs > 0 ? `&duration=${durMs}` : "");
              const sRes = await fetchBuffer(q, 3600);
              if (sRes.status < 200 || sRes.status >= 300) return [];
              const sJson = JSON.parse(sRes.body.toString("utf8"));
              return Array.isArray(sJson.candidates) ? sJson.candidates : [];
            } catch {
              return [];
            }
          };
          const pickOrdered = (rawCands) => {
            if (!rawCands.length) return [];
            const fullCands = rawCands.filter((c) => typeof c.duration !== "number" || c.duration >= 60000);
            const krcOnly = fullCands.filter((c) => Number(c.krctype) === 1 || Number(c.krctype) === 2 || c.fmt === "krc");
            let pool = krcOnly.length ? krcOnly : fullCands.length ? fullCands : rawCands;
            if (strictArtist && artistNorm) {
              const matchedByArtist = pool.filter((c) => artistMatches(c.singer));
              if (!matchedByArtist.length) return [];
              pool = matchedByArtist;
            }
            if (durMs > 0) {
              const tight = pool.filter((c) => typeof c.duration === "number" && Math.abs(c.duration - durMs) <= 4500);
              const matched = tight.length
                ? tight
                : pool.filter((c) => typeof c.duration === "number" && Math.abs(c.duration - durMs) <= 20000);
              if (!matched.length && !hash) return [];
              return (matched.length ? matched : pool).slice().sort((a, b) => {
                const am = artistMatches(a.singer) ? 1 : 0;
                const bm = artistMatches(b.singer) ? 1 : 0;
                if (am !== bm) return bm - am;
                const da = Math.abs((a.duration ?? 0) - durMs);
                const db = Math.abs((b.duration ?? 0) - durMs);
                if (Math.abs(da - db) <= 1500) return (b.score ?? 0) - (a.score ?? 0) || da - db;
                return da - db || (b.score ?? 0) - (a.score ?? 0);
              });
            }
            return pool.slice().sort((a, b) => {
              const am = artistMatches(a.singer) ? 1 : 0;
              const bm = artistMatches(b.singer) ? 1 : 0;
              if (am !== bm) return bm - am;
              return (b.score ?? 0) - (a.score ?? 0) || (b.duration ?? 0) - (a.duration ?? 0);
            });
          };
          const kwChain = [];
          if (keyword) kwChain.push(keyword);
          for (const alt of altKeywordsRaw.split("|").map((s) => s.trim()).filter(Boolean)) {
            if (!kwChain.includes(alt)) kwChain.push(alt);
          }
          if (!strictArtist && keyword.includes(" - ")) {
            const titleOnly = keyword.split(" - ").slice(1).join(" - ").trim();
            if (titleOnly && !kwChain.includes(titleOnly)) kwChain.push(titleOnly);
          }
          let ordered = [];
          if (hash) {
            ordered = pickOrdered(await searchKrc(keyword, hash));
          }
          if (!ordered.length && !strictHash) {
            for (const kw of kwChain) {
              const found = pickOrdered(await searchKrc(kw, ""));
              if (found.length) {
                ordered = found;
                break;
              }
            }
          }
          if (!ordered.length) {
            res.end(JSON.stringify({ ok: false }));
            return;
          }
          const dlTargets = ordered.slice(0, Math.max(topN, 2));
          const downloaded = await Promise.all(
            dlTargets.map(async (cand) => {
              try {
                const dUrl = `https://lyrics.kugou.com/download?ver=1&client=pc&id=${encodeURIComponent(cand.id)}&accesskey=${encodeURIComponent(cand.accesskey)}&fmt=krc&charset=utf8`;
                const dRes = await fetchBuffer(dUrl, 3600).catch(() => null);
                if (!dRes || dRes.status < 200 || dRes.status >= 300) return null;
                const dJson = JSON.parse(dRes.body.toString("utf8"));
                if (!dJson.content) return null;
                const decoded =
                  Number(dJson.contenttype) === 0 || dJson.contenttype === undefined
                    ? decodeKrcBase64(dJson.content)
                    : Buffer.from(dJson.content, "base64").toString("utf8");
                if (!decoded) return null;
                return { krc: decoded, song: cand.song || "", singer: cand.singer || "", duration: cand.duration || 0 };
              } catch {
                return null;
              }
            }),
          );
          const validList = downloaded.filter(Boolean).slice(0, topN);
          if (!validList.length) {
            res.end(JSON.stringify({ ok: false }));
            return;
          }
          const first = validList[0];
          res.end(JSON.stringify({ ok: true, krc: first.krc, song: first.song, singer: first.singer, duration: first.duration, candidates: validList }));
        } catch {
          res.end(JSON.stringify({ ok: false }));
        }
        return;
      }

      // 2.5 开放同步词库 LRCLIB 兜底代理（海外/独立/冷门曲目精准同步 LRC）
      if (pathname === "/api-lrclib") {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        try {
          const urlObj = new URL(rawUrl, "http://127.0.0.1");
          const track = (urlObj.searchParams.get("track") || "").trim();
          const artist = (urlObj.searchParams.get("artist") || "").trim();
          const durSec = Math.max(0, Math.round(Number(urlObj.searchParams.get("duration") || 0)));
          if (!track) {
            res.end(JSON.stringify({ ok: false }));
            return;
          }
          const searchUrl =
            `https://lrclib.net/api/search?track_name=${encodeURIComponent(track)}` +
            (artist ? `&artist_name=${encodeURIComponent(artist)}` : "");
          const r = await fetchBuffer(searchUrl, 3200);
          const list = JSON.parse(r.body.toString("utf8"));
          const items = Array.isArray(list) ? list : [];
          const pick = (arr) => {
            const valid = arr.filter((x) => x && !x.instrumental && (x.syncedLyrics || x.plainLyrics));
            if (!valid.length) return null;
            if (durSec > 5) {
              valid.sort((a, b) => {
                const as = a.syncedLyrics ? 0 : 1;
                const bs = b.syncedLyrics ? 0 : 1;
                const ad = Math.abs((Number(a.duration) || durSec) - durSec);
                const bd = Math.abs((Number(b.duration) || durSec) - durSec);
                if (ad <= 6 && bd <= 6 && as !== bs) return as - bs;
                return ad - bd || as - bs;
              });
              const top = valid[0];
              if (Math.abs((Number(top.duration) || durSec) - durSec) <= 12) return top;
              return null;
            }
            return valid.find((x) => x.syncedLyrics) || valid[0];
          };
          const best = pick(items);
          if (!best) {
            res.end(JSON.stringify({ ok: false }));
            return;
          }
          res.end(
            JSON.stringify({
              ok: true,
              syncedLyrics: best.syncedLyrics || "",
              plainLyrics: best.plainLyrics || "",
            }),
          );
        } catch {
          res.end(JSON.stringify({ ok: false }));
        }
        return;
      }

      // 3. 音源模组同源按需懒加载反向代理（支持标准四适配器 + 开放 standard-v1 /mod/<id>/*）
      if (pathname === "/__aureel/mods" && req.method === "GET") {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        res.end(JSON.stringify(ensureSourceModManager().getPublicState()));
        return;
      }
      if (pathname === "/ne" || pathname.startsWith("/ne/")) {
        void proxyToPlatform(req, res, "ne", rawUrl.replace(/^\/ne/, "") || "/");
        return;
      }
      if (pathname === "/kg" || pathname.startsWith("/kg/")) {
        void proxyToPlatform(req, res, "kg", rawUrl.replace(/^\/kg/, "") || "/");
        return;
      }
      if (pathname === "/qq" || pathname.startsWith("/qq/")) {
        void proxyToPlatform(req, res, "qq", rawUrl.replace(/^\/qq/, "") || "/");
        return;
      }
      if (pathname === "/sp" || pathname.startsWith("/sp/")) {
        void proxyToPlatform(req, res, "sp", rawUrl.replace(/^\/sp/, "") || "/");
        return;
      }
      const modRouteMatch = /^\/mod\/([a-z0-9][a-z0-9_-]{0,31})(\/.*)?$/i.exec(pathname);
      if (modRouteMatch) {
        const modId = modRouteMatch[1].toLowerCase();
        const prefixLen = `/mod/${modRouteMatch[1]}`.length;
        void proxyToPlatform(req, res, modId, rawUrl.slice(prefixLen) || "/");
        return;
      }
      if (pathname.startsWith("/login") || pathname === "/qrlogin.html") {
        void proxyToPlatform(req, res, "ne", rawUrl);
        return;
      }

      const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
      const candidate = path.resolve(webRoot, rel);
      if (!candidate.startsWith(webRoot)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }

      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        serveStaticFile(req, res, candidate);
      } else if (!path.extname(rel)) {
        serveStaticFile(req, res, path.join(webRoot, "index.html"));
      } else {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
      }
    });

    server.once("error", reject);
    server.listen(webPort, "127.0.0.1", () => {
      webServer = server;
      resolve(webPort);
    });
  });
}

function createWindow(url) {
  Menu.setApplicationMenu(null);

  const iconPath = path.join(__dirname, "icon.ico");
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    frame: false,
    transparent: true,
    hasShadow: false,
    // 禁用 Windows 原生边框抢占（WM_NCHITTEST），确保四边与四角 100% 统一走 144Hz 流光预览框单次原子落位缩放
    resizable: false,
    // 必须保持 roundedCorners: true，配合 #viewport contain: layout paint + clip-path 防止 WebGL2 DirectComposition 硬件覆盖层击穿圆角露黑框
    roundedCorners: true,
    title: "AUREEL",
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: "#00000000",
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });

  const rectMatches = (a, b, tol = 4) =>
    Boolean(
      a &&
        b &&
        Math.abs(a.x - b.x) <= tol &&
        Math.abs(a.y - b.y) <= tol &&
        Math.abs(a.width - b.width) <= tol &&
        Math.abs(a.height - b.height) <= tol,
    );

  const sendCornersRefresh = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("win:corners-refresh");
    }
  };

  const reconcileWindowModeFromBounds = (fromResizeEnd = false) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (suppressBoundsTrack || desktopStageFull) return;
    if (!mainWindow.isVisible() || mainWindow.isMinimized()) return;
    const b = mainWindow.getBounds();
    if (!b || b.width < 200 || b.height < 200) return;
    const disp = screen.getDisplayMatching(b);
    const matchesFull = rectMatches(b, disp.bounds, 4);
    const matchesMax = rectMatches(b, disp.workArea, 4);

    if (matchesFull && (windowViewMode === "fullscreen" || mainWindow.isFullScreen())) {
      if (windowViewMode !== "fullscreen") {
        windowViewMode = "fullscreen";
        pushWindowMaxState(0);
      }
      return;
    }
    if (matchesMax && !matchesFull && (windowViewMode === "maximized" || mainWindow.isMaximized())) {
      if (windowViewMode !== "maximized") {
        windowViewMode = "maximized";
        pushWindowMaxState(0);
      }
      return;
    }
    if (!matchesFull && !matchesMax) {
      const wasExpanded = windowViewMode !== "normal";
      windowViewMode = "normal";
      preFullscreenMode = "normal";
      if (b.width >= 960 && b.height >= 640) {
        savedNormalBounds = {
          x: Math.round(b.x),
          y: Math.round(b.y),
          width: Math.round(b.width),
          height: Math.round(b.height),
        };
      }
      if (wasExpanded || fromResizeEnd) {
        if (wasExpanded) clearNativeFullscreenAndMaximizeIfAny();
        try {
          mainWindow.setBackgroundColor("#00000000");
        } catch {
          /* ignore */
        }
        pushWindowMaxState(60);
        sendCornersRefresh();
      }
    }
  };

  const scheduleReconcileBounds = () => {
    // 正在通过原生拖拽边缩放窗口时跳过中间态频繁重设背景/圆角，待 win:resize-end 一次性收敛
    if (resizeSession) return;
    if (reconcileDebounceTimer) clearTimeout(reconcileDebounceTimer);
    reconcileDebounceTimer = setTimeout(() => {
      reconcileDebounceTimer = null;
      if (!resizeSession) reconcileWindowModeFromBounds(false);
    }, 60);
  };

  const captureNormalBoundsIfNormal = () => {
    reconcileWindowModeFromBounds(false);
  };

  const getSafeNormalBounds = () => {
    if (savedNormalBounds && savedNormalBounds.width >= 960 && savedNormalBounds.height >= 640) {
      return { ...savedNormalBounds };
    }
    const disp = mainWindow && !mainWindow.isDestroyed()
      ? screen.getDisplayMatching(mainWindow.getBounds())
      : screen.getPrimaryDisplay();
    const wa = disp.workArea;
    const width = Math.min(1440, Math.max(960, wa.width - 80));
    const height = Math.min(900, Math.max(640, wa.height - 80));
    return {
      x: Math.round(wa.x + (wa.width - width) / 2),
      y: Math.round(wa.y + (wa.height - height) / 2),
      width: Math.round(width),
      height: Math.round(height),
    };
  };

  const syncFromNativeState = (sourceEv) => {
    if (!mainWindow || mainWindow.isDestroyed() || suppressBoundsTrack) return;
    if (sourceEv === "maximize") {
      windowViewMode = "maximized";
      pushWindowMaxState(0);
      return;
    }
    if (sourceEv === "enter-full-screen" || sourceEv === "enter-html-full-screen") {
      if (windowViewMode !== "fullscreen") preFullscreenMode = windowViewMode;
      windowViewMode = "fullscreen";
      pushWindowMaxState(0);
      return;
    }
    if (sourceEv === "unmaximize" || sourceEv === "leave-full-screen" || sourceEv === "leave-html-full-screen") {
      windowViewMode = "normal";
      preFullscreenMode = "normal";
      try {
        mainWindow.setBackgroundColor("#00000000");
      } catch {
        /* ignore */
      }
      mainWindow.webContents
        .executeJavaScript("if (document.fullscreenElement) document.exitFullscreen().catch(()=>{});", true)
        .catch(() => {});
      pushWindowMaxState(60);
      sendCornersRefresh();
    }
  };

  mainWindow.on("maximize", () => syncFromNativeState("maximize"));
  mainWindow.on("unmaximize", () => syncFromNativeState("unmaximize"));
  mainWindow.on("enter-full-screen", () => syncFromNativeState("enter-full-screen"));
  mainWindow.on("leave-full-screen", () => syncFromNativeState("leave-full-screen"));
  mainWindow.on("enter-html-full-screen", () => syncFromNativeState("enter-html-full-screen"));
  mainWindow.on("leave-html-full-screen", () => syncFromNativeState("leave-html-full-screen"));
  mainWindow.on("resize", scheduleReconcileBounds);
  mainWindow.on("move", scheduleReconcileBounds);
  mainWindow.on("moved", () => reconcileWindowModeFromBounds(false));
  mainWindow.on("resized", () => reconcileWindowModeFromBounds(true));

  mainWindow.__aureelReconcileBounds = reconcileWindowModeFromBounds;
  mainWindow.__aureelSendCornersRefresh = sendCornersRefresh;

  // 最小化 / 隐藏进托盘默认休眠（无需开关）；失焦时按用户设置检测其他应用全屏或完全遮挡并自动休眠
  mainWindow.on("minimize", () => {
    stopOcclusionPoll();
    occludedByOtherApp = false;
    notifyBackgroundMode(true);
  });
  mainWindow.on("hide", () => {
    stopOcclusionPoll();
    occludedByOtherApp = false;
    notifyBackgroundMode(true);
  });
  mainWindow.on("restore", () => {
    stopOcclusionPoll();
    occludedByOtherApp = false;
    notifyBackgroundMode(false);
    if (windowViewMode === "normal" && mainWindow && !mainWindow.isDestroyed()) {
      try {
        mainWindow.setBackgroundColor("#00000000");
      } catch {
        /* ignore */
      }
    }
    pushWindowMaxState(60);
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized()) {
        try { mainWindow.webContents.send("win:system-resume"); } catch { /* ignore */ }
      }
    }, 90);
  });
  mainWindow.on("show", () => {
    stopOcclusionPoll();
    occludedByOtherApp = false;
    notifyBackgroundMode(false);
    captureNormalBoundsIfNormal();
    pushWindowMaxState(40);
    updateTaskbarThumbarButtons(true);
  });
  mainWindow.on("focus", () => {
    stopOcclusionPoll();
    if (occludedByOtherApp || lastBackgroundMode) {
      occludedByOtherApp = false;
      notifyBackgroundMode(false);
    }
  });
  mainWindow.on("blur", () => {
    if (!resizeSession) destroyResizePreviewWindow();
    if (hibernateOnOtherFullscreen && !desktopStageActive && !isMainWindowHiddenOrMinimized()) {
      scheduleOcclusionPoll(600);
    }
  });

  mainWindow.on("close", (event) => {
    if (minimizeToTray && !isQuitting) {
      event.preventDefault();
      mainWindow.hide();
      notifyBackgroundMode(true);
      return;
    }
    // 关闭退入托盘时必须一并销毁隐藏托盘窗并彻底退出，防止残留僵尸主进程与 4 个子服务
    isQuitting = true;
    destroyResizePreviewWindow();
    closeLyricsWindow(false);
    if (trayMenuWindow && !trayMenuWindow.isDestroyed()) {
      trayMenuWindow.destroy();
      trayMenuWindow = null;
    }
    if (tray && !tray.isDestroyed()) {
      tray.destroy();
      tray = null;
    }
    app.quit();
  });

  mainWindow.once("ready-to-show", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      captureNormalBoundsIfNormal();
      updateTaskbarThumbarButtons(true);
    }
  });

  mainWindow.webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") return;
    if (input.key === "F11") {
      event.preventDefault();
      toggleWindowFullscreen();
    } else if (input.key === "F12" || (input.control && input.shift && input.key.toLowerCase() === "i")) {
      event.preventDefault();
      mainWindow.webContents.toggleDevTools();
    } else if (input.control && input.key.toLowerCase() === "r") {
      event.preventDefault();
      mainWindow.webContents.reload();
    }
  });

  mainWindow.__aureelCaptureNormalBounds = captureNormalBoundsIfNormal;
  mainWindow.__aureelGetSafeNormalBounds = getSafeNormalBounds;

  mainWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    if (targetUrl.startsWith("http://127.0.0.1:") || targetUrl.startsWith("http://localhost:")) {
      return { action: "allow" };
    }
    shell.openExternal(targetUrl).catch(() => {});
    return { action: "deny" };
  });

  mainWindow.on("closed", () => {
    lastBackgroundMode = false;
    clearTrayHibernateTimers();
    mainWindow = null;
  });

  mainWindow.loadURL(url);
}

function shutdownServers() {
  cancelTrayMenuCleanup();
  if (idleReaperTimer) {
    clearInterval(idleReaperTimer);
    idleReaperTimer = null;
  }
  for (const child of childServers) {
    try {
      child.kill();
    } catch {
      /* ignore */
    }
  }
  childServers.length = 0;
  spotifyChild = null;
  spotifyReadyPort = 0;
  if (sourceModManager) {
    try {
      void sourceModManager.stopAllMods();
    } catch {
      /* ignore */
    }
  }
  for (const { server } of inProcessApis.values()) {
    try {
      if (server) {
        if (typeof server.closeAllConnections === "function") server.closeAllConnections();
        server.close();
      }
    } catch {
      /* ignore */
    }
  }
  inProcessApis.clear();
  inProcessInflight.clear();
  try {
    if (webServer) {
      if (typeof webServer.closeAllConnections === "function") webServer.closeAllConnections();
      webServer.close();
      webServer = null;
    }
  } catch {
    /* ignore */
  }
}

function isWindowExpanded() {
  if (windowViewMode === "maximized" || windowViewMode === "fullscreen") return true;
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  return mainWindow.isMaximized() || mainWindow.isFullScreen();
}

function pushWindowMaxState(recheckDelayMs = 0) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const expanded = isWindowExpanded();
  mainWindow.webContents.send("win:maximized", expanded);
  if (maxStateRecheckTimer) {
    clearTimeout(maxStateRecheckTimer);
    maxStateRecheckTimer = null;
  }
  if (recheckDelayMs > 0) {
    maxStateRecheckTimer = setTimeout(() => {
      maxStateRecheckTimer = null;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("win:maximized", isWindowExpanded());
      }
    }, recheckDelayMs);
  }
}

function setMainWindowBoundsAtomic(bounds) {
  if (!mainWindow || mainWindow.isDestroyed() || !bounds) return;
  try {
    mainWindow.setResizable(true);
  } catch {
    /* ignore */
  }
  mainWindow.setBounds(bounds, false);
  try {
    mainWindow.setResizable(false);
  } catch {
    /* ignore */
  }
}

function beginBoundsSuppression() {
  suppressBoundsTrack = true;
  if (suppressBoundsTimer) clearTimeout(suppressBoundsTimer);
  suppressBoundsTimer = setTimeout(() => {
    suppressBoundsTimer = null;
    suppressBoundsTrack = false;
  }, 150);
}

function clearNativeFullscreenAndMaximizeIfAny() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents
    .executeJavaScript("if (document.fullscreenElement) document.exitFullscreen().catch(()=>{});", true)
    .catch(() => {});
  try {
    if (mainWindow.isFullScreen()) mainWindow.setFullScreen(false);
  } catch {
    /* ignore */
  }
  try {
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
  } catch {
    /* ignore */
  }
}

function applyWindowViewMode(nextMode) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  stopNativeResize();
  stopMainDrag();

  const captureFn = mainWindow.__aureelCaptureNormalBounds;
  const getSafeFn = mainWindow.__aureelGetSafeNormalBounds;

  if (nextMode === "normal") {
    beginBoundsSuppression();
    windowViewMode = "normal";
    preFullscreenMode = "normal";
    clearNativeFullscreenAndMaximizeIfAny();
    const target = typeof getSafeFn === "function" ? getSafeFn() : { x: 240, y: 120, width: 1440, height: 900 };
    setMainWindowBoundsAtomic(target);
    try {
      mainWindow.setBackgroundColor("#00000000");
    } catch {
      /* ignore */
    }
    pushWindowMaxState(60);
    return;
  }

  if (typeof captureFn === "function") captureFn();
  const disp = screen.getDisplayMatching(mainWindow.getBounds());

  if (nextMode === "maximized") {
    beginBoundsSuppression();
    windowViewMode = "maximized";
    preFullscreenMode = "maximized";
    clearNativeFullscreenAndMaximizeIfAny();
    const wa = disp.workArea;
    setMainWindowBoundsAtomic({ x: wa.x, y: wa.y, width: wa.width, height: wa.height });
    pushWindowMaxState(60);
    return;
  }

  if (nextMode === "fullscreen") {
    if (windowViewMode !== "fullscreen") preFullscreenMode = windowViewMode;
    beginBoundsSuppression();
    windowViewMode = "fullscreen";
    clearNativeFullscreenAndMaximizeIfAny();
    const fb = disp.bounds;
    setMainWindowBoundsAtomic({ x: fb.x, y: fb.y, width: fb.width, height: fb.height });
    pushWindowMaxState(60);
  }
}

function toggleWindowMaximize() {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  if (isWindowExpanded()) {
    applyWindowViewMode("normal");
    return false;
  }
  applyWindowViewMode("maximized");
  return true;
}

function toggleWindowFullscreen() {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  if (windowViewMode === "fullscreen" || mainWindow.isFullScreen()) {
    applyWindowViewMode(preFullscreenMode === "maximized" ? "maximized" : "normal");
    return false;
  }
  applyWindowViewMode("fullscreen");
  return true;
}

function applyBoundsSafe(bounds) {
  if (!mainWindow || mainWindow.isDestroyed() || !bounds) return;
  if (isWindowExpanded()) return;
  const x = Math.round(Number(bounds.x));
  const y = Math.round(Number(bounds.y));
  const width = Math.max(960, Math.round(Number(bounds.width)));
  const height = Math.max(640, Math.round(Number(bounds.height)));
  if (Number.isFinite(x) && Number.isFinite(y)) {
    setMainWindowBoundsAtomic({ x, y, width, height });
    savedNormalBounds = { x, y, width, height };
  }
}

ipcMain.handle("win:minimize", () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.minimize();
});

ipcMain.handle("win:toggle-maximize", () => toggleWindowMaximize());

ipcMain.handle("win:toggle-fullscreen", () => toggleWindowFullscreen());

ipcMain.handle("win:close", () => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
});

ipcMain.handle("win:is-maximized", () => isWindowExpanded());

ipcMain.handle("win:is-fullscreen", () => windowViewMode === "fullscreen");

ipcMain.handle("win:get-bounds", () => {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  return mainWindow.getBounds();
});

ipcMain.handle("win:set-bounds", (_event, bounds) => {
  applyBoundsSafe(bounds);
});

ipcMain.handle("prefs:load-studio", () => readStudioPrefs());
ipcMain.handle("prefs:save-studio", (_event, data) => writeStudioPrefs(data));
ipcMain.handle("clipboard:read-text", () => {
  try {
    return clipboard.readText() || "";
  } catch {
    return "";
  }
});
ipcMain.handle("clipboard:write-text", (_event, text) => {
  try {
    clipboard.writeText(String(text ?? ""));
    return true;
  } catch {
    return false;
  }
});

// ============================================================================
// GitHub Releases Native Auto-Updater (Manifest Race · Patch/Setup · Mirror Probe · Circuit Breaker · Range Resume · SHA-256)
// ============================================================================
let activeUpdateDownloadReq = null;
let updateDownloadCancelled = false;
let lastDownloadedInstallerPath = "";
let lastDownloadedVersion = "";
let lastDownloadedKind = "setup";
let lastDownloadedPreserveDirs = ["bundled-mods", "web/fonts"];

function cleanupStaleUpdateArtifacts() {
  try {
    const resourcesDir = path.join(path.dirname(process.execPath), "resources");
    for (const stale of ["app.__backup__", "app.__staging__"]) {
      const full = path.join(resourcesDir, stale);
      if (fs.existsSync(full)) {
        fs.rmSync(full, { recursive: true, force: true });
      }
    }
  } catch {}
  try {
    const updateDir = path.join(os.tmpdir(), "Aureel-Update");
    if (fs.existsSync(updateDir)) {
      const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
      for (const name of fs.readdirSync(updateDir)) {
        const p = path.join(updateDir, name);
        try {
          const st = fs.statSync(p);
          if (st.isFile() && st.mtimeMs < cutoff) fs.rmSync(p, { force: true });
        } catch {}
      }
    }
  } catch {}
}

function sendUpdaterProgress(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.webContents.send("updater:progress", payload);
    } catch {}
  }
}

ipcMain.handle("updater:get-meta", () => ({
  ...APP_META,
  isDesktop: true,
  electronVersion: process.versions.electron || APP_META.electronVersion || "",
  installDir: path.dirname(process.execPath),
  downloadedInstallerPath: lastDownloadedInstallerPath && fs.existsSync(lastDownloadedInstallerPath) ? lastDownloadedInstallerPath : "",
  downloadedVersion: lastDownloadedVersion,
  downloadedKind: lastDownloadedKind,
}));

ipcMain.handle("app:open-external", async (_event, rawUrl) => {
  const s = String(rawUrl || "").trim();
  if (!/^https?:\/\//i.test(s)) return false;
  try {
    await shell.openExternal(s);
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle("updater:check", async (_event, opts) => {
  const repo = updaterCore.normalizeRepoSlug((opts && opts.repoOverride) || APP_META.githubRepo || "");
  if (!repo || !/^[^/\s]+\/[^/\s]+$/.test(repo)) {
    return {
      ok: true,
      status: "unconfigured",
      currentVersion: APP_META.version,
      latestVersion: APP_META.version,
      hasUpdate: false,
      releaseUrl: "",
    };
  }

  const userAgent = `Aureel/${APP_META.version}`;
  const installDir = path.dirname(process.execPath);

  try {
    // 1) 优先并发竞速拉取静态 update-manifest.json（全国内镜像直达，0 GitHub API 限流）
    const manifestUrl = `https://github.com/${repo}/releases/latest/download/update-manifest.json`;
    const manifestHit = await updaterCore.fetchManifestAcrossMirrors(manifestUrl, {
      timeoutMs: 6500,
      userAgent,
    });

    if (manifestHit && manifestHit.manifest) {
      const manifest = manifestHit.manifest;
      const latestVersion = String(manifest.version || "").replace(/^v/i, "").trim() || APP_META.version;
      const hasUpdate = updaterCore.isNewerSemver(latestVersion, APP_META.version);
      const plan = updaterCore.selectUpdatePlan({
        manifest,
        repo,
        appMeta: APP_META,
        runtimeElectronVersion: process.versions.electron || "",
        installDir,
        appDir: __dirname,
      });

      let releaseNotes = String(manifest.releaseNotes || "").trim();
      let publishedAt = String(manifest.publishedAt || "");
      let releaseName = `v${latestVersion}`;
      const releaseUrl = `https://github.com/${repo}/releases/tag/v${latestVersion}`;

      // 若清单内未附更新日志且发现新版本，做一次 2.5s 静默补充（失败或限流完全不影响主流程）
      if (hasUpdate && !releaseNotes) {
        try {
          const tagApi = await updaterCore.fetchHttpText(
            `https://api.github.com/repos/${repo}/releases/tags/v${latestVersion}`,
            { timeoutMs: 2500, userAgent },
          );
          if (tagApi.status >= 200 && tagApi.status < 300) {
            const tagData = JSON.parse(tagApi.body);
            if (tagData && tagData.body) releaseNotes = String(tagData.body).trim();
            if (tagData && tagData.name) releaseName = String(tagData.name);
            if (tagData && tagData.published_at && !publishedAt) publishedAt = String(tagData.published_at);
          }
        } catch {}
      }

      const alreadyDownloaded =
        hasUpdate &&
        lastDownloadedVersion === latestVersion &&
        lastDownloadedInstallerPath &&
        fs.existsSync(lastDownloadedInstallerPath);

      if (hasUpdate && !(opts && opts.suppressSystemNotify)) {
        showUpdateAvailableNotification({ latestVersion, releaseNotes });
      }

      return {
        ok: true,
        status: hasUpdate ? (alreadyDownloaded ? "ready" : "available") : "up-to-date",
        currentVersion: APP_META.version,
        latestVersion,
        hasUpdate,
        updateKind: alreadyDownloaded ? lastDownloadedKind : plan.updateKind,
        releaseName,
        releaseNotes,
        publishedAt,
        releaseUrl,
        downloadUrl: plan.downloadUrl,
        fileName: plan.fileName,
        fileSize: plan.fileSize,
        expectedSha256: plan.expectedSha256,
        preserveDirs: plan.preserveDirs,
        fallbackDownloadUrl: plan.fallbackSetup ? plan.fallbackSetup.downloadUrl : "",
        fallbackFileName: plan.fallbackSetup ? plan.fallbackSetup.fileName : "",
        fallbackFileSize: plan.fallbackSetup ? plan.fallbackSetup.fileSize : 0,
        fallbackSha256: plan.fallbackSetup ? plan.fallbackSetup.expectedSha256 : "",
      };
    }

    // 2) 向后兼容旧版 Release（尚未包含 update-manifest.json）：回退 GitHub Releases API + 镜像竞速拉取 SHA256SUMS.txt
    const apiUrl = `https://api.github.com/repos/${repo}/releases/latest`;
    const res = await updaterCore.fetchHttpText(apiUrl, { timeoutMs: 9000, userAgent });
    if (res.status === 404) {
      return {
        ok: true,
        status: "up-to-date",
        currentVersion: APP_META.version,
        latestVersion: APP_META.version,
        hasUpdate: false,
        releaseUrl: `https://github.com/${repo}/releases`,
        note: "仓库暂未发布 Release",
      };
    }
    if (res.status < 200 || res.status >= 300) {
      return { ok: false, status: "error", currentVersion: APP_META.version, error: `检查更新失败（HTTP ${res.status}）` };
    }
    const data = JSON.parse(res.body);
    const latestVersion = String(data.tag_name || data.name || "").replace(/^v/i, "").trim() || APP_META.version;
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const exeAsset =
      assets.find((a) => /Aureel-Setup-.*\.exe$/i.test(String(a.name || ""))) ||
      assets.find((a) => /\.exe$/i.test(String(a.name || ""))) ||
      null;
    const shaAsset = assets.find((a) => /SHA256SUMS/i.test(String(a.name || ""))) || null;
    let expectedSha256 = "";
    if (shaAsset && shaAsset.browser_download_url && exeAsset) {
      const shaHit = await updaterCore.fetchTextAcrossMirrors(shaAsset.browser_download_url, {
        timeoutMs: 6000,
        userAgent,
      });
      if (shaHit && shaHit.body) {
        for (const line of shaHit.body.split(/\r?\n/)) {
          const m = line.trim().match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
          if (m && m[2].trim().toLowerCase() === String(exeAsset.name).toLowerCase()) {
            expectedSha256 = m[1].toLowerCase();
            break;
          }
        }
      }
    }
    const hasUpdate = updaterCore.isNewerSemver(latestVersion, APP_META.version);
    const alreadyDownloaded =
      hasUpdate &&
      lastDownloadedVersion === latestVersion &&
      lastDownloadedInstallerPath &&
      fs.existsSync(lastDownloadedInstallerPath);
    if (hasUpdate && !(opts && opts.suppressSystemNotify)) {
      showUpdateAvailableNotification({
        latestVersion,
        releaseNotes: String(data.body || "").trim(),
      });
    }
    return {
      ok: true,
      status: hasUpdate ? (alreadyDownloaded ? "ready" : "available") : "up-to-date",
      currentVersion: APP_META.version,
      latestVersion,
      hasUpdate,
      updateKind: "setup",
      releaseName: String(data.name || `v${latestVersion}`),
      releaseNotes: String(data.body || "").trim(),
      publishedAt: String(data.published_at || ""),
      releaseUrl: String(data.html_url || `https://github.com/${repo}/releases`),
      downloadUrl: exeAsset ? String(exeAsset.browser_download_url || "") : "",
      fileName: exeAsset ? String(exeAsset.name || `Aureel-Setup-v${latestVersion}.exe`) : "",
      fileSize: exeAsset ? Number(exeAsset.size || 0) : 0,
      expectedSha256,
      preserveDirs: [],
      fallbackDownloadUrl: "",
      fallbackFileName: "",
      fallbackFileSize: 0,
      fallbackSha256: "",
    };
  } catch (err) {
    return {
      ok: false,
      status: "error",
      currentVersion: APP_META.version,
      error: err && err.message ? String(err.message) : "检查更新失败，请检查网络连接",
    };
  }
});

ipcMain.handle("updater:download", async (_event, payload) => {
  const downloadUrl = String((payload && payload.downloadUrl) || "").trim();
  const latestVersion = String((payload && payload.latestVersion) || "").trim();
  const expectedSha256 = String((payload && payload.expectedSha256) || "").trim().toLowerCase();
  const expectedSize = Number((payload && payload.fileSize) || 0) || 0;
  const requestedKind = payload && payload.updateKind === "patch" ? "patch" : "setup";
  const preserveDirs = Array.isArray(payload && payload.preserveDirs) && payload.preserveDirs.length
    ? payload.preserveDirs.map((s) => String(s || "").trim()).filter(Boolean)
    : ["bundled-mods", "web/fonts"];
  const rawName = String(
    (payload && payload.fileName) ||
      (requestedKind === "patch" ? `Aureel-Patch-v${latestVersion || "latest"}.zip` : `Aureel-Setup-v${latestVersion || "latest"}.exe`),
  );
  const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, "_");
  if (!/^https?:\/\//i.test(downloadUrl)) {
    return { ok: false, error: "无效的更新下载地址" };
  }

  const updateDir = path.join(os.tmpdir(), "Aureel-Update");
  fs.mkdirSync(updateDir, { recursive: true });
  const destPath = path.join(updateDir, safeName);
  updateDownloadCancelled = false;
  const userAgent = `Aureel/${APP_META.version}`;

  const runDownload = (target) =>
    updaterCore.downloadWithSmartFailover({
      downloadUrl: target.downloadUrl,
      destPath: target.destPath,
      fileName: target.fileName,
      latestVersion,
      expectedSha256: target.expectedSha256,
      expectedSize: target.expectedSize,
      updateKind: target.updateKind,
      userAgent,
      isCancelled: () => updateDownloadCancelled,
      onRequest: (req) => {
        activeUpdateDownloadReq = req;
      },
      onProgress: (p) => sendUpdaterProgress(p),
    });

  let effectiveKind = requestedKind;
  let result = await runDownload({
    downloadUrl,
    destPath,
    fileName: safeName,
    expectedSha256,
    expectedSize,
    updateKind: requestedKind,
  });

  // 增量包若全节点失败，且具备完整安装器地址，则自动无缝回退完整安装包
  const fallbackUrl = String((payload && payload.fallbackDownloadUrl) || "").trim();
  if (!result.ok && !result.cancelled && requestedKind === "patch" && /^https?:\/\//i.test(fallbackUrl)) {
    const fbRawName = String((payload && payload.fallbackFileName) || `Aureel-Setup-v${latestVersion || "latest"}.exe`);
    const fbSafeName = fbRawName.replace(/[^a-zA-Z0-9._-]/g, "_");
    effectiveKind = "setup";
    result = await runDownload({
      downloadUrl: fallbackUrl,
      destPath: path.join(updateDir, fbSafeName),
      fileName: fbSafeName,
      expectedSha256: String((payload && payload.fallbackSha256) || "").trim().toLowerCase(),
      expectedSize: Number((payload && payload.fallbackFileSize) || 0) || 0,
      updateKind: "setup",
    });
  }

  activeUpdateDownloadReq = null;

  if (result.cancelled || updateDownloadCancelled) {
    sendUpdaterProgress({ phase: "cancelled", downloaded: 0, total: 0, percent: 0, speedBps: 0, source: "", updateKind: effectiveKind });
    return { ok: false, cancelled: true };
  }

  if (result.ok) {
    lastDownloadedInstallerPath = result.filePath;
    lastDownloadedVersion = latestVersion;
    lastDownloadedKind = effectiveKind;
    lastDownloadedPreserveDirs = effectiveKind === "patch" ? preserveDirs : [];
    sendUpdaterProgress({
      phase: "ready",
      downloaded: result.downloaded,
      total: result.downloaded,
      percent: 100,
      speedBps: 0,
      source: result.source || "",
      updateKind: effectiveKind,
      filePath: result.filePath,
    });
    return {
      ok: true,
      filePath: result.filePath,
      sha256: result.sha256,
      verified: result.verified,
      updateKind: effectiveKind,
    };
  }

  const msg = result.error ? String(result.error) : "下载失败";
  sendUpdaterProgress({ phase: "error", downloaded: 0, total: 0, percent: 0, speedBps: 0, source: "", updateKind: effectiveKind, error: msg });
  return { ok: false, error: msg };
});

ipcMain.handle("updater:cancel", () => {
  updateDownloadCancelled = true;
  if (activeUpdateDownloadReq) {
    try { activeUpdateDownloadReq.destroy(new Error("CANCELLED")); } catch {}
    activeUpdateDownloadReq = null;
  }
  return true;
});

ipcMain.handle("updater:install", () => {
  if (!lastDownloadedInstallerPath || !fs.existsSync(lastDownloadedInstallerPath)) {
    return { ok: false, error: "未找到已下载的更新包" };
  }
  try {
    const installDir = path.dirname(process.execPath);
    if (lastDownloadedKind === "patch") {
      const helperSrc = path.join(installDir, "Aureel Updater.exe");
      if (!fs.existsSync(helperSrc)) {
        return { ok: false, error: "缺少增量更新组件，请前往 Release 下载完整安装包" };
      }
      const tempDir = path.join(os.tmpdir(), "Aureel-Update");
      fs.mkdirSync(tempDir, { recursive: true });
      const helperTmp = path.join(tempDir, `Aureel-Updater-${Date.now()}.exe`);
      fs.copyFileSync(helperSrc, helperTmp);
      const args = [
        "--apply-patch",
        lastDownloadedInstallerPath,
        "--install-dir",
        installDir,
        "--version",
        lastDownloadedVersion || APP_META.version,
        "--pid",
        String(process.pid),
        "--preserve",
        lastDownloadedPreserveDirs.join(","),
        "--launch",
      ];
      const child = spawn(helperTmp, args, {
        detached: true,
        stdio: "ignore",
        windowsHide: false,
      });
      child.unref();
      setTimeout(() => {
        app.quit();
      }, 180);
      return { ok: true, updateKind: "patch" };
    }

    const child = spawn(lastDownloadedInstallerPath, ["--update", installDir, "--launch"], {
      detached: true,
      stdio: "ignore",
      windowsHide: false,
    });
    child.unref();
    setTimeout(() => {
      app.quit();
    }, 180);
    return { ok: true, updateKind: "setup" };
  } catch (err) {
    return { ok: false, error: err && err.message ? String(err.message) : "无法拉起更新程序" };
  }
});

function stopNativeResize() {
  if (resizeTimer) {
    clearInterval(resizeTimer);
    resizeTimer = null;
  }
  resizeSession = null;
}

ipcMain.on("win:set-bounds-fast", (_event, bounds) => {
  applyBoundsSafe(bounds);
});

function cancelResizePreviewTimers() {
  if (resizePreviewDestroyTimer) {
    clearTimeout(resizePreviewDestroyTimer);
    resizePreviewDestroyTimer = null;
  }
  if (resizePreviewFadeTimer) {
    clearTimeout(resizePreviewFadeTimer);
    resizePreviewFadeTimer = null;
  }
  if (resizeCommitHideTimer) {
    clearTimeout(resizeCommitHideTimer);
    resizeCommitHideTimer = null;
  }
}

function destroyResizePreviewWindow() {
  cancelResizePreviewTimers();
  pendingResizePreviewPayload = null;
  resizePreviewReady = false;
  resizePreviewBounds = null;
  if (resizePreviewWindow && !resizePreviewWindow.isDestroyed()) {
    try {
      resizePreviewWindow.destroy();
    } catch {
      /* ignore */
    }
  }
  resizePreviewWindow = null;
}

function scheduleResizePreviewCleanup(delayMs = 4000) {
  if (resizePreviewDestroyTimer) clearTimeout(resizePreviewDestroyTimer);
  resizePreviewDestroyTimer = setTimeout(() => {
    resizePreviewDestroyTimer = null;
    if (!resizeSession && resizePreviewWindow && !resizePreviewWindow.isDestroyed() && !resizePreviewWindow.isVisible()) {
      destroyResizePreviewWindow();
    }
  }, delayMs);
}

function ensureResizePreviewWindow(overlayBounds) {
  if (resizePreviewDestroyTimer) {
    clearTimeout(resizePreviewDestroyTimer);
    resizePreviewDestroyTimer = null;
  }
  if (resizePreviewFadeTimer) {
    clearTimeout(resizePreviewFadeTimer);
    resizePreviewFadeTimer = null;
  }
  if (resizePreviewWindow && !resizePreviewWindow.isDestroyed()) {
    const b = resizePreviewBounds;
    if (!b || b.x !== overlayBounds.x || b.y !== overlayBounds.y || b.width !== overlayBounds.width || b.height !== overlayBounds.height) {
      resizePreviewBounds = { ...overlayBounds };
      resizePreviewWindow.setBounds(overlayBounds, false);
    }
    return resizePreviewWindow;
  }
  resizePreviewReady = false;
  resizePreviewBounds = { ...overlayBounds };
  const win = new BrowserWindow({
    x: overlayBounds.x,
    y: overlayBounds.y,
    width: overlayBounds.width,
    height: overlayBounds.height,
    frame: false,
    transparent: true,
    hasShadow: false,
    roundedCorners: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "resize-preview-preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  win.setIgnoreMouseEvents(true);
  win.setAlwaysOnTop(true, "screen-saver");
  win.webContents.once("did-finish-load", () => {
    resizePreviewReady = true;
    if (win.isDestroyed()) return;
    if (pendingResizePreviewPayload) {
      try {
        win.webContents.send("resize-preview:update", pendingResizePreviewPayload);
      } catch {
        /* ignore */
      }
      if (pendingResizePreviewPayload.visible && !win.isVisible()) {
        win.showInactive();
      }
    }
  });
  win.on("closed", () => {
    if (resizePreviewWindow === win) {
      resizePreviewWindow = null;
      resizePreviewReady = false;
      resizePreviewBounds = null;
    }
  });
  win.loadFile(path.join(__dirname, "resize-preview.html"));
  resizePreviewWindow = win;
  return win;
}

function pushResizePreview(payload) {
  pendingResizePreviewPayload = payload;
  if (!resizePreviewWindow || resizePreviewWindow.isDestroyed()) return;
  if (!resizePreviewReady) return;
  try {
    resizePreviewWindow.webContents.send("resize-preview:update", payload);
  } catch {
    /* ignore */
  }
  if (payload.visible && !resizePreviewWindow.isVisible()) {
    resizePreviewWindow.setAlwaysOnTop(true, "screen-saver");
    resizePreviewWindow.showInactive();
  }
}

function hideResizePreviewSmooth() {
  if (resizeCommitHideTimer) {
    clearTimeout(resizeCommitHideTimer);
    resizeCommitHideTimer = null;
  }
  if (resizePreviewFadeTimer) {
    clearTimeout(resizePreviewFadeTimer);
    resizePreviewFadeTimer = null;
  }
  pendingResizePreviewPayload = null;
  if (!resizePreviewWindow || resizePreviewWindow.isDestroyed()) return;
  if (resizePreviewReady && resizePreviewWindow.isVisible()) {
    try {
      resizePreviewWindow.webContents.send("resize-preview:update", { visible: false });
    } catch {
      /* ignore */
    }
    resizePreviewFadeTimer = setTimeout(() => {
      resizePreviewFadeTimer = null;
      if (!resizeSession && resizePreviewWindow && !resizePreviewWindow.isDestroyed() && resizePreviewWindow.isVisible()) {
        resizePreviewWindow.hide();
      }
      scheduleResizePreviewCleanup(15000);
    }, 24);
  } else {
    if (resizePreviewWindow.isVisible()) resizePreviewWindow.hide();
    scheduleResizePreviewCleanup(15000);
  }
}

function stepPreviewResize(pointerX, pointerY) {
  if (!resizeSession || !mainWindow || mainWindow.isDestroyed()) {
    stopNativeResize();
    hideResizePreviewSmooth();
    return;
  }
  let curX = pointerX;
  let curY = pointerY;
  if (!Number.isFinite(curX) || !Number.isFinite(curY)) {
    const cur = screen.getCursorScreenPoint();
    curX = cur.x;
    curY = cur.y;
  }
  const dx = curX - resizeSession.startCursor.x;
  const dy = curY - resizeSession.startCursor.y;
  if (!resizeSession.hasMoved && Math.abs(dx) < 2 && Math.abs(dy) < 2) {
    return;
  }
  resizeSession.hasMoved = true;

  const sb = resizeSession.startBounds;
  const wa = resizeSession.workArea;
  const ob = resizeSession.overlayBounds;
  const d = resizeSession.dir;
  let x = sb.x;
  let y = sb.y;
  let width = sb.width;
  let height = sb.height;
  let atMinLimit = false;

  if (d.includes("e")) {
    const rawW = sb.width + dx;
    if (rawW <= 960) atMinLimit = true;
    width = Math.max(960, Math.min(ob.x + ob.width - x, rawW));
  }
  if (d.includes("s")) {
    const rawH = sb.height + dy;
    if (rawH <= 640) atMinLimit = true;
    height = Math.max(640, Math.min(ob.y + ob.height - y, rawH));
  }
  if (d.includes("w")) {
    const rawW = sb.width - dx;
    if (rawW <= 960) atMinLimit = true;
    const maxW = sb.x + sb.width - ob.x;
    const nextW = Math.max(960, Math.min(maxW, rawW));
    x = sb.x + (sb.width - nextW);
    width = nextW;
  }
  if (d.includes("n")) {
    const rawH = sb.height - dy;
    if (rawH <= 640) atMinLimit = true;
    const minTop = Math.max(ob.y, wa.y);
    const maxH = sb.y + sb.height - minTop;
    const nextH = Math.max(640, Math.min(maxH, rawH));
    y = sb.y + (sb.height - nextH);
    height = nextH;
  }

  x = Math.round(x);
  y = Math.round(y);
  width = Math.round(width);
  height = Math.round(height);
  if (
    x === resizeSession.lastX &&
    y === resizeSession.lastY &&
    width === resizeSession.lastW &&
    height === resizeSession.lastH &&
    resizeSession.shownOverlay
  ) {
    return;
  }
  resizeSession.lastX = x;
  resizeSession.lastY = y;
  resizeSession.lastW = width;
  resizeSession.lastH = height;
  resizeSession.shownOverlay = true;
  // 拖拽全程 0 次主窗口 setBounds：由渲染进程 144Hz pointermove+rAF 直驱低延迟脏矩形 Canvas
  pushResizePreview({
    visible: true,
    dark: trayState.dark,
    x: x - ob.x,
    y: y - ob.y,
    w: width,
    h: height,
    atMinLimit,
  });
}

ipcMain.on("win:resize-prewarm", () => {
  if (resizeSession || !mainWindow || mainWindow.isDestroyed() || isMainWindowInBackground()) return;
  try {
    const disp = screen.getDisplayMatching(mainWindow.getBounds());
    ensureResizePreviewWindow({ ...disp.bounds });
    scheduleResizePreviewCleanup(4000);
  } catch {
    /* ignore */
  }
});

ipcMain.on("win:resize-start", (_event, raw) => {
  stopNativeResize();
  if (resizeCommitHideTimer) {
    clearTimeout(resizeCommitHideTimer);
    resizeCommitHideTimer = null;
  }
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const dir = typeof raw === "string" ? raw : String(raw?.dir || "");
  const hasPointer = typeof raw === "object" && raw !== null && Number.isFinite(raw.screenX) && Number.isFinite(raw.screenY);
  const startedExpanded = isWindowExpanded();
  const startBounds = mainWindow.getBounds();
  const fallbackCursor = screen.getCursorScreenPoint();
  const startCursor = hasPointer
    ? { x: Math.round(raw.screenX), y: Math.round(raw.screenY) }
    : fallbackCursor;
  const disp = screen.getDisplayMatching(startBounds);
  const overlayBounds = { ...disp.bounds };
  const workArea = { ...disp.workArea };
  ensureResizePreviewWindow(overlayBounds);
  resizeSession = {
    dir,
    startedExpanded,
    startBounds,
    startCursor,
    overlayBounds,
    workArea,
    lastW: startBounds.width,
    lastH: startBounds.height,
    lastX: startBounds.x,
    lastY: startBounds.y,
    hasMoved: false,
    shownOverlay: false,
  };
  // 优先由渲染进程原生 144Hz pointermove+rAF 推送 win:resize-move（彻底消除 Windows 15.625ms 定时器节拍抖动）；
  // 仅在旧式纯字符串调用时退化为轮询兜底
  if (!hasPointer) {
    resizeTimer = setInterval(() => stepPreviewResize(), 8);
  }
});

ipcMain.on("win:resize-move", (_event, payload) => {
  if (!resizeSession || !payload) return;
  stepPreviewResize(payload.screenX, payload.screenY);
});

ipcMain.on("win:resize-end", (_event, cancelled) => {
  const session = resizeSession;
  stopNativeResize();
  if (!session || !mainWindow || mainWindow.isDestroyed()) {
    hideResizePreviewSmooth();
    return;
  }
  const sb = session.startBounds;
  const changed =
    !cancelled &&
    session.hasMoved &&
    (session.lastX !== sb.x ||
      session.lastY !== sb.y ||
      session.lastW !== sb.width ||
      session.lastH !== sb.height);

  if (!changed) {
    hideResizePreviewSmooth();
    return;
  }

  const targetBounds = {
    x: session.lastX,
    y: session.lastY,
    width: session.lastW,
    height: session.lastH,
  };
  if (session.startedExpanded) {
    windowViewMode = "normal";
    preFullscreenMode = "normal";
    clearNativeFullscreenAndMaximizeIfAny();
    pushWindowMaxState(0);
  }
  try {
    mainWindow.setBackgroundColor("#00000000");
  } catch {
    /* ignore */
  }
  // 松手仅执行 1 次原子 setBounds，并通知渲染进程同帧完成高清重绘后再淡出预览框（全程 0 闪黑、0 跳变）
  savedNormalBounds = { ...targetBounds };
  setMainWindowBoundsAtomic(targetBounds);
  const reconcileFn = mainWindow.__aureelReconcileBounds;
  if (typeof reconcileFn === "function") reconcileFn(true);
  mainWindow.webContents.send("win:resize-commit");
  if (resizeCommitHideTimer) clearTimeout(resizeCommitHideTimer);
  resizeCommitHideTimer = setTimeout(() => {
    resizeCommitHideTimer = null;
    hideResizePreviewSmooth();
    if (mainWindow && !mainWindow.isDestroyed()) {
      const refreshFn = mainWindow.__aureelSendCornersRefresh;
      if (typeof refreshFn === "function") refreshFn();
    }
  }, 150);
});

ipcMain.on("win:resize-commit-done", () => {
  hideResizePreviewSmooth();
  if (mainWindow && !mainWindow.isDestroyed()) {
    const refreshFn = mainWindow.__aureelSendCornersRefresh;
    if (typeof refreshFn === "function") refreshFn();
  }
});

function stopMainDrag() {
  if (mainDragTimer) {
    clearInterval(mainDragTimer);
    mainDragTimer = null;
  }
  mainDragSession = null;
}

function setDesktopStageLocked(locked) {
  desktopStageLocked = Boolean(locked) && desktopStageActive;
  stopDesktopStageCursorWatch();
  if (desktopStageLocked) stopMainDrag();
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (desktopStageActive) {
      applyDesktopStageMousePolicy();
      if (desktopStageLocked) startDesktopStageCursorWatch();
    } else {
      try {
        mainWindow.setFocusable(true);
        mainWindow.setIgnoreMouseEvents(false);
      } catch {
        /* ignore */
      }
    }
    mainWindow.webContents.send("win:desktop-stage-lock-state", desktopStageLocked);
  }
  rebuildTrayMenu();
}

function applyDesktopStage(opts) {
  if (!mainWindow || mainWindow.isDestroyed() || !opts || typeof opts !== "object") return;
  const wantActive = Boolean(opts.active);
  if (opts.pinned !== undefined) desktopStagePinned = Boolean(opts.pinned);

  if (wantActive) {
    stopOcclusionPoll();
    if (occludedByOtherApp) {
      occludedByOtherApp = false;
      notifyBackgroundMode(isMainWindowInBackground());
    }
    if (!desktopStageActive) {
      desktopStageActive = true;
      desktopStageFull = false;
      preStageBounds = null;
      preStageMode = "normal";
    }
    // 强制重申透明底色并解除可能阻断 DWM Alpha 合成的原生最大化/全屏态（保持原尺寸不跳窗）
    try {
      const curBounds = mainWindow.getBounds();
      if (mainWindow.isFullScreen() || mainWindow.isMaximized()) {
        beginBoundsSuppression();
        clearNativeFullscreenAndMaximizeIfAny();
        if (curBounds && curBounds.width >= 640 && curBounds.height >= 400) {
          setMainWindowBoundsAtomic(curBounds);
        }
      }
      mainWindow.setBackgroundColor("#00000000");
    } catch {
      /* ignore */
    }
    // 严格保持用户当前调整好的窗口尺寸与位置，不强行重置 bounds
    mainWindow.setAlwaysOnTop(desktopStagePinned, desktopStagePinned ? "screen-saver" : "normal");
    if (opts.full === true && !desktopStageFull) {
      preStageMode = windowViewMode;
      preStageBounds = windowViewMode === "normal" ? mainWindow.getBounds() : null;
      desktopStageFull = true;
      beginBoundsSuppression();
      clearNativeFullscreenAndMaximizeIfAny();
      const disp = screen.getDisplayMatching(mainWindow.getBounds());
      const wa = disp.workArea;
      setMainWindowBoundsAtomic({ x: wa.x, y: wa.y, width: wa.width, height: wa.height });
      try {
        mainWindow.setBackgroundColor("#00000000");
      } catch {
        /* ignore */
      }
    } else if (opts.full === false && desktopStageFull) {
      desktopStageFull = false;
      if (preStageMode === "fullscreen" || preStageMode === "maximized") {
        applyWindowViewMode(preStageMode);
      } else if (preStageBounds) {
        savedNormalBounds = { ...preStageBounds };
        applyWindowViewMode("normal");
      } else {
        applyWindowViewMode("normal");
      }
      preStageBounds = null;
      preStageMode = "normal";
    }
    applyDesktopStageMousePolicy();
    startDesktopGameGuard();
  } else {
    stopMainDrag();
    stopDesktopStageCursorWatch();
    const wasFull = desktopStageActive && desktopStageFull;
    desktopStageActive = false;
    desktopStageFull = false;
    desktopStageLocked = false;
    desktopStageTempInteractive = false;
    try {
      mainWindow.setFocusable(true);
      mainWindow.setIgnoreMouseEvents(false);
    } catch {
      /* ignore */
    }
    mainWindow.setAlwaysOnTop(false);
    if (!lyricsWindow || lyricsWindow.isDestroyed()) stopDesktopGameGuard();
    mainWindow.webContents.send("win:desktop-stage-lock-state", false);
    // 仅当退出前手动点过「铺满」时才还原铺满前的尺寸；否则 100% 保留用户当前窗口大小与位置
    if (wasFull) {
      if (preStageMode === "fullscreen" || preStageMode === "maximized") {
        applyWindowViewMode(preStageMode);
      } else if (preStageBounds) {
        savedNormalBounds = { ...preStageBounds };
        applyWindowViewMode("normal");
      } else {
        applyWindowViewMode("normal");
      }
    }
    preStageBounds = null;
    preStageMode = "normal";
  }
  rebuildTrayMenu();
}

ipcMain.on("win:desktop-stage", (_event, opts) => {
  applyDesktopStage(opts);
});

ipcMain.on("win:desktop-stage-lock", (_event, locked) => {
  setDesktopStageLocked(Boolean(locked));
});

ipcMain.on("win:desktop-stage-temp-interactive", (_event, interactive) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!desktopStageActive || !desktopStageLocked) return;
  const next = !gameFullscreenShieldActive && Boolean(interactive);
  if (next === desktopStageTempInteractive) return;
  desktopStageTempInteractive = next;
  applyDesktopStageMousePolicy();
});

ipcMain.on("win:drag-start", () => {
  stopMainDrag();
  if (!mainWindow || mainWindow.isDestroyed() || gameFullscreenShieldActive) return;
  if (desktopStageActive && desktopStageLocked && !desktopStageTempInteractive) {
    desktopStageTempInteractive = true;
    applyDesktopStageMousePolicy();
  }
  const startedExpanded = isWindowExpanded() || desktopStageFull;
  const sb = mainWindow.getBounds();
  const sc = screen.getCursorScreenPoint();
  const cursorRatioX = sb.width > 0 ? Math.max(0.12, Math.min(0.88, (sc.x - sb.x) / sb.width)) : 0.5;
  const cursorOffY = Math.max(18, Math.min(140, sc.y - sb.y));
  mainDragSession = {
    startedExpanded,
    cursorRatioX,
    cursorOffY,
    sx: sb.x,
    sy: sb.y,
    cx: sc.x,
    cy: sc.y,
    lx: sb.x,
    ly: sb.y,
    startedAt: Date.now(),
    releaseTicks: 0,
  };
  mainDragTimer = setInterval(() => {
    if (!mainDragSession || !mainWindow || mainWindow.isDestroyed() || gameFullscreenShieldActive) {
      stopMainDrag();
      return;
    }
    if (Date.now() - mainDragSession.startedAt > 60) {
      const { anyMouseDown } = readCursorInteractionState();
      if (!anyMouseDown) {
        mainDragSession.releaseTicks += 1;
        if (mainDragSession.releaseTicks >= 2) {
          stopMainDrag();
          const reconcileFn = mainWindow.__aureelReconcileBounds;
          if (typeof reconcileFn === "function") reconcileFn(false);
          return;
        }
      } else {
        mainDragSession.releaseTicks = 0;
      }
    }
    const cur = screen.getCursorScreenPoint();
    const dx = cur.x - mainDragSession.cx;
    const dy = cur.y - mainDragSession.cy;
    if (mainDragSession.startedExpanded) {
      // 全屏/最大化/铺满态拖顶栏超过 6px 即自动无缝还原为圆角窗并按鼠标横向比例锚定跟手
      if (Math.hypot(dx, dy) < 6) return;
      mainDragSession.startedExpanded = false;
      desktopStageFull = false;
      const getSafeFn = mainWindow.__aureelGetSafeNormalBounds;
      const target = typeof getSafeFn === "function" ? getSafeFn() : { x: 240, y: 120, width: 1440, height: 900 };
      const disp = screen.getDisplayMatching(mainWindow.getBounds());
      const wa = disp.workArea;
      const nx = Math.round(cur.x - target.width * mainDragSession.cursorRatioX);
      const ny = Math.round(Math.max(wa.y, cur.y - (mainDragSession.cursorOffY || 18)));
      beginBoundsSuppression();
      windowViewMode = "normal";
      preFullscreenMode = "normal";
      clearNativeFullscreenAndMaximizeIfAny();
      setMainWindowBoundsAtomic({ x: nx, y: ny, width: target.width, height: target.height });
      try {
        mainWindow.setBackgroundColor("#00000000");
      } catch {
        /* ignore */
      }
      savedNormalBounds = { x: nx, y: ny, width: target.width, height: target.height };
      pushWindowMaxState(60);
      const refreshFn = mainWindow.__aureelSendCornersRefresh;
      if (typeof refreshFn === "function") refreshFn();
      mainDragSession.sx = nx;
      mainDragSession.sy = ny;
      mainDragSession.cx = cur.x;
      mainDragSession.cy = cur.y;
      mainDragSession.lx = nx;
      mainDragSession.ly = ny;
      return;
    }
    const nx = Math.round(mainDragSession.sx + dx);
    const ny = Math.round(mainDragSession.sy + dy);
    if (nx === mainDragSession.lx && ny === mainDragSession.ly) return;
    mainDragSession.lx = nx;
    mainDragSession.ly = ny;
    mainWindow.setPosition(nx, ny, false);
  }, 8);
});

ipcMain.on("win:drag-end", () => {
  stopMainDrag();
  if (mainWindow && !mainWindow.isDestroyed()) {
    const reconcileFn = mainWindow.__aureelReconcileBounds;
    if (typeof reconcileFn === "function") reconcileFn(false);
  }
});

ipcMain.on("tray-menu:hide", () => {
  hideCustomTrayMenu();
});

ipcMain.on("tray-menu:cmd", (_event, cmd) => {
  const c = String(cmd || "");
  if (c === "show") {
    hideCustomTrayMenu();
    if (desktopStageActive) {
      applyDesktopStage({ active: false });
      sendTrayAction("exit-desktop-stage");
    }
    restoreMainWindow();
  } else if (c === "exit-desktop-stage") {
    hideCustomTrayMenu();
    applyDesktopStage({ active: false });
    sendTrayAction("exit-desktop-stage");
    restoreMainWindow();
  } else if (c === "toggle-play" || c === "prev" || c === "next" || c === "toggle-mute") {
    sendTrayAction(c);
  } else if (c === "toggle-lyrics") {
    toggleLyricsWindow();
    pushStateToTrayMenu();
  } else if (c === "unlock-lyrics") {
    setLyricsLocked(false);
    pushStateToTrayMenu();
  } else if (c === "toggle-minimize-tray") {
    minimizeToTray = !minimizeToTray;
    sendTrayAction("toggle-minimize-tray");
    pushStateToTrayMenu();
  } else if (c === "quit") {
    hideCustomTrayMenu();
    isQuitting = true;
    closeLyricsWindow(false);
    if (trayMenuWindow && !trayMenuWindow.isDestroyed()) trayMenuWindow.destroy();
  destroyLyricsColorWindow();
    shutdownServers();
    app.quit();
  }
});

ipcMain.on("tray-menu:set-volume", (_event, pos) => {
  const clamped = Math.max(0, Math.min(1, Number(pos)));
  if (!Number.isFinite(clamped)) return;
  trayState.volumePos = clamped;
  trayState.muted = clamped <= 0.032;
  pushVolumeStateToLyrics();
  sendTrayAction(`set-volume:${clamped.toFixed(4)}`);
});

ipcMain.on("tray-menu:toggle-mute", () => {
  sendTrayAction("toggle-mute");
});

ipcMain.on("win:set-minimize-to-tray", (_event, enabled) => {
  minimizeToTray = Boolean(enabled);
  rebuildTrayMenu();
});

ipcMain.on("win:set-hibernate-on-occlusion", (_event, enabled) => {
  hibernateOnOtherFullscreen = Boolean(enabled);
  if (!hibernateOnOtherFullscreen) {
    stopOcclusionPoll();
    if (occludedByOtherApp) {
      occludedByOtherApp = false;
      notifyBackgroundMode(isMainWindowInBackground());
    }
  } else if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isFocused() && !isMainWindowHiddenOrMinimized() && !desktopStageActive) {
    scheduleOcclusionPoll(600);
  }
});

ipcMain.handle("lyrics:toggle", (_event, force) => toggleLyricsWindow(force));
ipcMain.handle("lyrics:is-open", () => Boolean(lyricsWindow && !lyricsWindow.isDestroyed()));

ipcMain.on("lyrics:push", (_event, payload) => {
  lastLyricPayload = payload;
  if (lyricsWindow && !lyricsWindow.isDestroyed()) {
    lyricsWindow.webContents.send("lyrics:update", payload);
  }
});

ipcMain.on("lyrics:action", (_event, action) => {
  sendTrayAction(String(action || ""));
});

ipcMain.on("lyrics:set-volume", (_event, pos) => {
  const clamped = Math.max(0, Math.min(1, Number(pos)));
  if (!Number.isFinite(clamped)) return;
  trayState.volumePos = clamped;
  trayState.muted = clamped <= 0.032;
  pushStateToTrayMenu();
  sendTrayAction(`set-volume:${clamped.toFixed(4)}`);
});

ipcMain.on("lyrics:set-locked", (_event, locked) => {
  setLyricsLocked(Boolean(locked));
});

ipcMain.on("lyrics:temp-interactive", (_event, interactive) => {
  if (!lyricsWindow || lyricsWindow.isDestroyed()) return;
  if (!lyricsLocked) return;
  setLyricsLockInteractive(Boolean(interactive));
});

ipcMain.on("lyrics:lock-pill-rect", (_event, rect) => {
  if (!rect || typeof rect !== "object") return;
  const w = Math.round(Number(rect.width) || 0);
  const h = Math.round(Number(rect.height) || 0);
  if (w > 20 && h > 12) {
    lyricsLockPillRect = {
      x: Math.round(Number(rect.x) || 0),
      y: Math.round(Number(rect.y) || 0),
      width: w,
      height: h,
    };
  }
});

function applyLyricsMagneticPosition(rawX, rawY, width, height) {
  const disp = screen.getDisplayNearestPoint({ x: Math.round(rawX + width / 2), y: Math.round(rawY + height / 2) });
  const wa = disp.workArea;
  const SNAP = 14;
  let nx = Math.round(rawX);
  let ny = Math.round(rawY);
  const centerX = Math.round(wa.x + (wa.width - width) / 2);
  if (Math.abs(nx - centerX) <= SNAP) nx = centerX;
  else if (Math.abs(nx - wa.x) <= SNAP) nx = wa.x;
  else if (Math.abs(nx + width - (wa.x + wa.width)) <= SNAP) nx = wa.x + wa.width - width;
  if (Math.abs(ny - wa.y) <= SNAP) ny = wa.y;
  else if (Math.abs(ny + height - (wa.y + wa.height)) <= SNAP) ny = wa.y + wa.height - height;
  return { nx, ny };
}

ipcMain.on("lyrics:drag-start", (_event, payload) => {
  hideLyricsColorWindow(true, false);
  stopLyricsDrag(false);
  stopLyricsResize(false);
  if (!lyricsWindow || lyricsWindow.isDestroyed() || lyricsLocked) return;
  const startBounds = lyricsWindow.getBounds();
  const cur = screen.getCursorScreenPoint();
  const cx = Number.isFinite(payload?.screenX) ? Math.round(payload.screenX) : cur.x;
  const cy = Number.isFinite(payload?.screenY) ? Math.round(payload.screenY) : cur.y;
  lyricsDragSession = {
    startX: startBounds.x,
    startY: startBounds.y,
    width: startBounds.width,
    height: startBounds.height,
    cursorX: cx,
    cursorY: cy,
    lastX: startBounds.x,
    lastY: startBounds.y,
  };
});

ipcMain.on("lyrics:drag-move", (_event, payload) => {
  if (!lyricsDragSession || !lyricsWindow || lyricsWindow.isDestroyed() || lyricsLocked) return;
  const cur = screen.getCursorScreenPoint();
  const cx = Number.isFinite(payload?.screenX) ? Math.round(payload.screenX) : cur.x;
  const cy = Number.isFinite(payload?.screenY) ? Math.round(payload.screenY) : cur.y;
  const rawX = lyricsDragSession.startX + (cx - lyricsDragSession.cursorX);
  const rawY = lyricsDragSession.startY + (cy - lyricsDragSession.cursorY);
  const { nx, ny } = applyLyricsMagneticPosition(rawX, rawY, lyricsDragSession.width, lyricsDragSession.height);
  if (nx === lyricsDragSession.lastX && ny === lyricsDragSession.lastY) return;
  lyricsDragSession.lastX = nx;
  lyricsDragSession.lastY = ny;
  lyricsWindow.setPosition(nx, ny, false);
});

ipcMain.on("lyrics:drag-end", () => {
  stopLyricsDrag(true);
});

ipcMain.on("lyrics:resize-start", (_event, payload) => {
  hideLyricsColorWindow(true, false);
  stopLyricsDrag(false);
  stopLyricsResize(false);
  if (!lyricsWindow || lyricsWindow.isDestroyed() || lyricsLocked) return;
  const edge = payload?.edge === "left" ? "left" : "right";
  const b = lyricsWindow.getBounds();
  const cur = screen.getCursorScreenPoint();
  const cx = Number.isFinite(payload?.screenX) ? Math.round(payload.screenX) : cur.x;
  try { lyricsWindow.setResizable(true); } catch { /* ignore */ }
  lyricsResizeSession = {
    edge,
    startX: b.x,
    startY: b.y,
    startW: b.width,
    height: b.height,
    cursorX: cx,
    lastX: b.x,
    lastW: b.width,
  };
});

ipcMain.on("lyrics:resize-move", (_event, payload) => {
  if (!lyricsResizeSession || !lyricsWindow || lyricsWindow.isDestroyed() || lyricsLocked) return;
  const cur = screen.getCursorScreenPoint();
  const cx = Number.isFinite(payload?.screenX) ? Math.round(payload.screenX) : cur.x;
  const dx = cx - lyricsResizeSession.cursorX;
  let nx = lyricsResizeSession.startX;
  let nw = lyricsResizeSession.startW;
  if (lyricsResizeSession.edge === "right") {
    nw = Math.max(LYRICS_MIN_WIDTH, Math.min(LYRICS_MAX_WIDTH, Math.round(lyricsResizeSession.startW + dx)));
  } else {
    const rightEdge = lyricsResizeSession.startX + lyricsResizeSession.startW;
    nw = Math.max(LYRICS_MIN_WIDTH, Math.min(LYRICS_MAX_WIDTH, Math.round(lyricsResizeSession.startW - dx)));
    nx = rightEdge - nw;
  }
  if (nx === lyricsResizeSession.lastX && nw === lyricsResizeSession.lastW) return;
  lyricsResizeSession.lastX = nx;
  lyricsResizeSession.lastW = nw;
  lyricsWindow.setBounds({ x: nx, y: lyricsResizeSession.startY, width: nw, height: lyricsResizeSession.height }, false);
});

ipcMain.on("lyrics:resize-end", () => {
  stopLyricsResize(true);
});

ipcMain.on("lyrics:toggle-color-panel", (_event, initialState) => {
  // 点击 #dl-color 关闭时，Windows 会先触发调色子窗 blur 再触发按钮 click，280ms 防抖避免闪关又闪开
  if (lyricsColorVisible || Date.now() - lyricsColorLastBlurAt < 280) {
    lyricsColorLastBlurAt = 0;
    hideLyricsColorWindow(false, false);
    return;
  }
  openLyricsColorWindow(initialState);
});

ipcMain.on("lyrics:close-color-panel", () => {
  hideLyricsColorWindow(false, false);
});

ipcMain.on("lyrics-color:change", (_event, payload) => {
  if (!payload || typeof payload !== "object") return;
  lyricsColorState = {
    customPlayed: typeof payload.customPlayed === "string" ? payload.customPlayed : "",
    customUnplayed: typeof payload.customUnplayed === "string" ? payload.customUnplayed : "",
    inkMode: payload.inkMode === "dark" ? "dark" : "light",
  };
  if (lyricsWindow && !lyricsWindow.isDestroyed()) {
    try {
      lyricsWindow.webContents.send("lyrics:color-apply", payload);
    } catch {
      /* ignore */
    }
  }
});

ipcMain.on("lyrics-color:close", () => {
  hideLyricsColorWindow(false, false);
});

ipcMain.on("lyrics:close", () => {
  closeLyricsWindow(true);
});

ipcMain.on("tray:update-state", (_event, payload) => {
  if (!payload || typeof payload !== "object") return;
  const prevTitle = trayState.title;
  const prevArtist = trayState.artist;
  const prevPlaying = trayState.playing;
  const prevVolumePos = trayState.volumePos;
  const prevMuted = trayState.muted;
  trayState = {
    title: String(payload.title || "AUREEL"),
    artist: String(payload.artist || ""),
    playing: Boolean(payload.playing),
    desktopLyricsOpen: Boolean(payload.desktopLyricsOpen),
    dark: payload.dark === undefined ? trayState.dark : Boolean(payload.dark),
    volumePos: Number.isFinite(Number(payload.volumePos))
      ? Math.max(0, Math.min(1, Number(payload.volumePos)))
      : trayState.volumePos,
    muted: payload.muted === undefined ? trayState.muted : Boolean(payload.muted),
  };
  rebuildTrayMenu();
  if (Math.abs(trayState.volumePos - prevVolumePos) > 0.002 || trayState.muted !== prevMuted) {
    pushVolumeStateToLyrics();
  }
  if (trayState.playing !== prevPlaying) {
    updateTaskbarThumbarButtons(false);
    if (isMainWindowInBackground()) syncMainBackgroundThrottling(true);
  }
  // 托盘后台自动切歌加载完新曲目后，延迟 6s 静默复整理冷页，防止后台连听多首歌后工作集缓慢回涨
  if (
    isMainWindowInBackground() &&
    (trayState.title !== prevTitle || trayState.artist !== prevArtist)
  ) {
    schedulePostTrackTrayTrim();
  }
});

app.on("second-instance", () => {
  restoreMainWindow();
});

app.whenReady().then(async () => {
  setTimeout(cleanupStaleUpdateArtifacts, 4000);
  ensureLocalLibrary();
  const modMgr = ensureSourceModManager();
  const [apiPort, kgPort, qqPort, spPort, webPort] = await Promise.all([
    pickPort(PREFERRED_API_PORT, 3),
    pickPort(PREFERRED_KG_PORT, 3),
    pickPort(PREFERRED_QQ_PORT, 3),
    pickPort(PREFERRED_QS_PORT, 3),
    pickPort(PREFERRED_WEB_PORT, 5),
  ]);
  reservedPorts = { ne: apiPort, kg: kgPort, qq: qqPort, sp: spPort };

  await startWebServer(webPort, reservedPorts);
  startIdlePlatformReaper();

  // 仅当当前主音源模组已安装且启用时按需预热（0 模组纯净本地态下零预热、零报错）
  const primaryPlat = resolvePrimaryPlatformKey();
  if (modMgr.isPlatformEnabled(primaryPlat) || (process.env.AUREEL_DEV_BUNDLED === "1" && hasBundledPlatform(primaryPlat))) {
    void ensurePlatformApi(primaryPlat).catch((err) => {
      console.warn(`[desktop] Primary platform (${primaryPlat}) prewarm deferred:`, err && err.message ? err.message : err);
    });
  }

  const url = `http://127.0.0.1:${webPort}/`;
  if (process.env.WALNUT_SMOKE_CHECK === "1") {
    console.log("SMOKE_URL=" + url);
    console.log("SMOKE_API_PORT=" + apiPort);
    const errors = [];
    const probeWin = new BrowserWindow({
      width: 1280,
      height: 800,
      show: false,
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    probeWin.webContents.on("console-message", (_ev, level, message) => {
      if (level >= 3) errors.push(String(message || ""));
    });
    probeWin.webContents.on("render-process-gone", (_ev, details) => {
      errors.push("render-process-gone:" + JSON.stringify(details));
    });
    probeWin.webContents.once("did-finish-load", () => {
      setTimeout(async () => {
        try {
          const dom = await probeWin.webContents.executeJavaScript(`(() => ({
            hasControls: Boolean(document.querySelector(".desktop-win-controls")),
            hasQuickPanel: Boolean(document.querySelector("#quick-panel")),
            hasTooltip: Boolean(document.querySelector("#walnut-tooltip")),
            hasStage: Boolean(document.querySelector("#stage")),
            bodyTextLen: (document.body.innerText || "").trim().length
          }))()`);
          console.log("SMOKE_DOM=" + JSON.stringify(dom));
          console.log("SMOKE_ERRORS=" + JSON.stringify(errors));
          const ok = dom.hasControls && dom.hasQuickPanel && dom.hasTooltip && dom.hasStage && errors.length === 0;
          try { probeWin.destroy(); } catch {}
          isQuitting = true;
          shutdownServers();
          app.exit(ok ? 0 : 1);
        } catch (err) {
          console.error("SMOKE_PROBE_FAIL=" + (err && err.message));
          isQuitting = true;
          shutdownServers();
          app.exit(1);
        }
      }, 2200);
    });
    probeWin.loadURL(url);
    return;
  }

  ensureWindowsAppUserModelIdRegistered();
  createTray();
  createWindow(url);
  applyGlobalHotkeys();

  // 监听 Windows 系统睡眠/锁屏唤醒：若驱动重置了 D3D11 上下文或画布停留在 1×1，自动触发无感自愈
  const handleOsWake = () => {
    setTimeout(() => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      if (mainWindow.isVisible() && !mainWindow.isMinimized()) {
        stopOcclusionPoll();
        occludedByOtherApp = false;
        notifyBackgroundMode(false);
        try { mainWindow.webContents.send("win:system-resume"); } catch { /* ignore */ }
      }
    }, 360);
  };
  try {
    powerMonitor.on("resume", handleOsWake);
    powerMonitor.on("unlock-screen", handleOsWake);
  } catch {
    /* ignore */
  }
});

app.on("before-quit", () => {
  isQuitting = true;
  stopOcclusionPoll();
  stopNativeResize();
  destroyResizePreviewWindow();
  stopMainDrag();
  stopLyricsDrag(false);
  stopLyricsResize(false);
  stopLyricsLockHoverWatch();
  stopDesktopStageCursorWatch();
  closeLyricsWindow(false);
  if (trayMenuWindow && !trayMenuWindow.isDestroyed()) trayMenuWindow.destroy();
  destroyLyricsColorWindow();
});

app.on("window-all-closed", () => {
  if (minimizeToTray && !isQuitting && tray) return;
  shutdownServers();
  app.quit();
});

app.on("will-quit", () => {
  try {
    globalShortcut.unregisterAll();
  } catch {
    /* ignore */
  }
  try {
    tray?.destroy();
  } catch {
    /* ignore */
  }
  shutdownServers();
  setTimeout(() => process.exit(0), 600).unref();
});

/* ---------------- Windows 任务栏缩略图播控按钮（ThumbarButtons） ---------------- */
const THUMBAR_CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function encodeMiniPngRgba(w, h, rgba) {
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) c = THUMBAR_CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, "ascii");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y += 1) {
    const off = y * (w * 4 + 1);
    raw[off] = 0;
    rgba.copy(raw, off + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 6 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const thumbarIconCache = new Map();
function getThumbarIcon(kind) {
  if (thumbarIconCache.has(kind)) return thumbarIconCache.get(kind);
  const size = 24;
  const rgba = Buffer.alloc(size * size * 4);
  const ss = 3;
  const inv = 1 / (ss * ss);
  const hit = (u, v) => {
    if (kind === "play") {
      if (u < -0.22 || u > 0.34) return false;
      const t = (u + 0.22) / 0.56;
      return Math.abs(v) <= (1 - t) * 0.36;
    }
    if (kind === "pause") {
      return Math.abs(v) <= 0.34 && ((u >= -0.26 && u <= -0.08) || (u >= 0.08 && u <= 0.26));
    }
    if (kind === "prev") {
      if (Math.abs(v) <= 0.32 && u >= -0.32 && u <= -0.21) return true;
      if (u < -0.17 || u > 0.30) return false;
      const t = (0.30 - u) / 0.47;
      return Math.abs(v) <= (1 - t) * 0.32;
    }
    if (kind === "next") {
      if (Math.abs(v) <= 0.32 && u >= 0.21 && u <= 0.32) return true;
      if (u < -0.30 || u > 0.17) return false;
      const t = (u + 0.30) / 0.47;
      return Math.abs(v) <= (1 - t) * 0.32;
    }
    return false;
  };
  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      let acc = 0;
      for (let sy = 0; sy < ss; sy += 1) {
        for (let sx = 0; sx < ss; sx += 1) {
          const u = (px + (sx + 0.5) / ss) / size - 0.5;
          const v = (py + (sy + 0.5) / ss) / size - 0.5;
          if (hit(u, v)) acc += 1;
        }
      }
      if (acc > 0) {
        const idx = (py * size + px) * 4;
        rgba[idx] = 246;
        rgba[idx + 1] = 248;
        rgba[idx + 2] = 252;
        rgba[idx + 3] = Math.round(acc * inv * 245);
      }
    }
  }
  const img = nativeImage.createFromBuffer(encodeMiniPngRgba(size, size, rgba));
  thumbarIconCache.set(kind, img);
  return img;
}

let lastThumbarPlaying = null;
function updateTaskbarThumbarButtons(force = false) {
  if (process.platform !== "win32") return;
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!force && lastThumbarPlaying === trayState.playing) return;
  lastThumbarPlaying = trayState.playing;
  try {
    mainWindow.setThumbarButtons([
      {
        tooltip: "上一首",
        icon: getThumbarIcon("prev"),
        click: () => sendTrayAction("prev"),
      },
      {
        tooltip: trayState.playing ? "暂停" : "播放",
        icon: getThumbarIcon(trayState.playing ? "pause" : "play"),
        click: () => sendTrayAction("toggle-play"),
      },
      {
        tooltip: "下一首",
        icon: getThumbarIcon("next"),
        click: () => sendTrayAction("next"),
      },
    ]);
  } catch {
    /* ignore */
  }
}

/* ---------------- 全局系统快捷键（globalShortcut + 冲突检测 + 持久化） ---------------- */
const DEFAULT_GLOBAL_HOTKEYS = {
  enabled: true,
  bindings: {
    "toggle-play": "CommandOrControl+Alt+Space",
    prev: "CommandOrControl+Alt+Left",
    next: "CommandOrControl+Alt+Right",
    "vol-up": "CommandOrControl+Alt+Up",
    "vol-down": "CommandOrControl+Alt+Down",
    "toggle-lyrics": "CommandOrControl+Alt+L",
    "toggle-lyrics-lock": "CommandOrControl+Alt+E",
    "toggle-like": "CommandOrControl+Alt+H",
  },
};
const VALID_HOTKEY_ACTIONS = Object.keys(DEFAULT_GLOBAL_HOTKEYS.bindings);

let globalHotkeysState = {
  enabled: DEFAULT_GLOBAL_HOTKEYS.enabled,
  bindings: { ...DEFAULT_GLOBAL_HOTKEYS.bindings },
  status: {},
};

function getGlobalHotkeysFilePath() {
  return path.join(app.getPath("userData"), "global-hotkeys.json");
}

function readGlobalHotkeysConfig() {
  const cfg = {
    enabled: DEFAULT_GLOBAL_HOTKEYS.enabled,
    bindings: { ...DEFAULT_GLOBAL_HOTKEYS.bindings },
  };
  try {
    const file = getGlobalHotkeysFilePath();
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
      if (parsed && typeof parsed === "object") {
        if (typeof parsed.enabled === "boolean") cfg.enabled = parsed.enabled;
        if (parsed.bindings && typeof parsed.bindings === "object") {
          for (const act of VALID_HOTKEY_ACTIONS) {
            if (typeof parsed.bindings[act] === "string") {
              cfg.bindings[act] = parsed.bindings[act].trim();
            }
          }
        }
      }
    }
  } catch {
    /* ignore */
  }
  return cfg;
}

function writeGlobalHotkeysConfig(cfg) {
  try {
    const file = getGlobalHotkeysFilePath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ enabled: cfg.enabled, bindings: cfg.bindings }, null, 2), "utf8");
  } catch {
    /* ignore */
  }
}

function applyGlobalHotkeys(overrideCfg = null) {
  const cfg = overrideCfg || readGlobalHotkeysConfig();
  try {
    globalShortcut.unregisterAll();
  } catch {
    /* ignore */
  }
  const status = {};
  for (const act of VALID_HOTKEY_ACTIONS) {
    const accel = String(cfg.bindings[act] || "").trim();
    if (!cfg.enabled) {
      status[act] = "disabled";
      continue;
    }
    if (!accel) {
      status[act] = "empty";
      continue;
    }
    try {
      const ok = globalShortcut.register(accel, () => {
        if (act === "toggle-lyrics-lock") {
          if (lyricsWindow && !lyricsWindow.isDestroyed()) {
            setLyricsLocked(!lyricsLocked);
          } else if (desktopStageActive) {
            setDesktopStageLocked(!desktopStageLocked);
          }
          return;
        }
        sendTrayAction(act);
      });
      status[act] = ok ? "ok" : "conflict";
    } catch {
      status[act] = "conflict";
    }
  }
  globalHotkeysState = {
    enabled: Boolean(cfg.enabled),
    bindings: { ...cfg.bindings },
    status,
  };
  return globalHotkeysState;
}

ipcMain.handle("hotkeys:get", () => globalHotkeysState);

ipcMain.handle("hotkeys:update", (_event, payload) => {
  const cur = readGlobalHotkeysConfig();
  const next = {
    enabled: typeof payload?.enabled === "boolean" ? payload.enabled : cur.enabled,
    bindings: { ...cur.bindings },
  };
  if (payload?.bindings && typeof payload.bindings === "object") {
    for (const act of VALID_HOTKEY_ACTIONS) {
      if (typeof payload.bindings[act] === "string") {
        next.bindings[act] = payload.bindings[act].trim();
      }
    }
  }
  writeGlobalHotkeysConfig(next);
  return applyGlobalHotkeys(next);
});

ipcMain.handle("hotkeys:reset", () => {
  const next = {
    enabled: true,
    bindings: { ...DEFAULT_GLOBAL_HOTKEYS.bindings },
  };
  writeGlobalHotkeysConfig(next);
  return applyGlobalHotkeys(next);
});

/* ==================== 本地无损曲库 IPC 桥接 ==================== */
ipcMain.handle("local:get-state", () => ensureLocalLibrary().getPublicState());

ipcMain.handle("local:pick-folders", async () => {
  const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const res = await dialog.showOpenDialog(parent, {
    title: "添加本地音乐文件夹",
    properties: ["openDirectory", "multiSelections"],
  });
  if (res.canceled || !res.filePaths.length) {
    return { canceled: true, added: 0, state: ensureLocalLibrary().getPublicState() };
  }
  return { canceled: false, ...ensureLocalLibrary().importPaths(res.filePaths) };
});

ipcMain.handle("local:pick-files", async () => {
  const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const res = await dialog.showOpenDialog(parent, {
    title: "导入本地音乐文件",
    properties: ["openFile", "multiSelections"],
    filters: [
      { name: "无损与音频文件", extensions: ["flac", "wav", "mp3", "m4a", "aac", "ogg", "opus"] },
    ],
  });
  if (res.canceled || !res.filePaths.length) {
    return { canceled: true, added: 0, state: ensureLocalLibrary().getPublicState() };
  }
  return { canceled: false, ...ensureLocalLibrary().importPaths(res.filePaths) };
});

ipcMain.handle("local:import-paths", (_event, paths) => ensureLocalLibrary().importPaths(paths));
ipcMain.handle("local:remove-folder", (_event, folderPath) => ensureLocalLibrary().removeFolder(String(folderPath || "")));
ipcMain.handle("local:remove-track", (_event, id) => ensureLocalLibrary().removeTrack(Number(id)));
ipcMain.handle("local:rescan", () => ensureLocalLibrary().rescanAll());

ipcMain.handle("local:pick-manual-cover", async (_event, id) => {
  const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const res = await dialog.showOpenDialog(parent, {
    title: "选择本地专辑封面图",
    properties: ["openFile"],
    filters: [{ name: "图片文件", extensions: ["jpg", "jpeg", "png", "webp"] }],
  });
  if (res.canceled || !res.filePaths[0]) return { canceled: true, track: null };
  const track = ensureLocalLibrary().bindManualCover(Number(id), res.filePaths[0]);
  return { canceled: false, track, state: ensureLocalLibrary().getPublicState() };
});

ipcMain.handle("local:pick-manual-lyrics", async (_event, id) => {
  const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const res = await dialog.showOpenDialog(parent, {
    title: "选择本地歌词文件",
    properties: ["openFile"],
    filters: [{ name: "歌词文件", extensions: ["lrc", "krc", "yrc", "ttml"] }],
  });
  if (res.canceled || !res.filePaths[0]) return { canceled: true, track: null };
  const track = ensureLocalLibrary().bindManualLyrics(Number(id), res.filePaths[0]);
  return { canceled: false, track, state: ensureLocalLibrary().getPublicState() };
});

ipcMain.handle("local:clear-meta", (_event, id) => {
  const track = ensureLocalLibrary().clearMatchedMeta(Number(id));
  return { track, state: ensureLocalLibrary().getPublicState() };
});

ipcMain.handle("local:set-instrumental", (_event, id, flag) => {
  const track = ensureLocalLibrary().setManualInstrumental(Number(id), Boolean(flag));
  return { track, state: ensureLocalLibrary().getPublicState() };
});

ipcMain.handle("local:pick-relocate-folder", async () => {
  const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const res = await dialog.showOpenDialog(parent, {
    title: "重新定位移动后的音乐文件夹",
    properties: ["openDirectory"],
  });
  if (res.canceled || !res.filePaths[0]) {
    return { canceled: true, relinked: 0, added: 0, state: ensureLocalLibrary().getPublicState() };
  }
  return { canceled: false, ...ensureLocalLibrary().relocateFolder(res.filePaths[0]) };
});

ipcMain.handle("local:prune-missing", () => ensureLocalLibrary().pruneMissing());

ipcMain.handle("local:reveal-in-folder", (_event, id) => {
  const fp = ensureLocalLibrary().getTrackFilePath(Number(id));
  if (fp && fs.existsSync(fp)) {
    shell.showItemInFolder(fp);
    return true;
  }
  return false;
});

/* ==================== 音源模组引擎 IPC 桥接 ==================== */
async function confirmExternalModTrust(title, detail) {
  if (process.env.AUREEL_AUTO_APPROVE_MODS === "1") return true;
  const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const res = await dialog.showMessageBox(parent, {
    type: "warning",
    buttons: ["信任并启用", "取消"],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
    title: title || "确认启用外部音源模组",
    message: title || "确认启用外部音源模组？",
    detail:
      detail ||
      "音源模组为外部扩展代码，启用后将在本机运行以提供在线检索与播放服务。\n\n请仅安装你信任来源的 .aureel-mod.zip 模组包；软件已记录 SHA-256 校验摘要，若文件被篡改将自动拦截。",
  });
  return res.response === 0;
}

ipcMain.handle("mods:get-state", () => ensureSourceModManager().getPublicState());

ipcMain.handle("mods:respond-builtin-consent", async (_event, accepted) => {
  try {
    return await ensureSourceModManager().respondBuiltinConsent(Boolean(accepted));
  } catch (err) {
    return { ok: false, message: String(err?.message || err), state: ensureSourceModManager().getPublicState() };
  }
});

ipcMain.handle("mods:rescan", () => {
  const mgr = ensureSourceModManager();
  mgr.rescanInstalledMods();
  return mgr.getPublicState();
});

ipcMain.handle("mods:pick-files", async () => {
  const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
  const res = await dialog.showOpenDialog(parent, {
    title: "导入音源模组包 (.aureel-mod.zip)",
    properties: ["openFile", "multiSelections"],
    filters: [
      { name: "Aureel 音源模组包", extensions: ["zip"] },
    ],
  });
  if (res.canceled || !res.filePaths.length) {
    return { canceled: true, installed: [], errors: [], state: ensureSourceModManager().getPublicState() };
  }
  const names = res.filePaths.map((p) => path.basename(p)).join("\n");
  const ok = await confirmExternalModTrust(
    `安装并启用 ${res.filePaths.length} 个音源模组？`,
    `即将导入以下外部音源模组包：\n${names}\n\n启用后将在本机运行，并绑定 SHA-256 完整性校验。`,
  );
  if (!ok) {
    return { canceled: true, installed: [], errors: [], state: ensureSourceModManager().getPublicState() };
  }
  return ensureSourceModManager().importFromFiles(res.filePaths, { enable: true });
});

ipcMain.handle("mods:import-paths", async (_event, paths) => {
  const list = (Array.isArray(paths) ? paths : []).filter((p) => /\.zip$/i.test(String(p || "")));
  if (!list.length) {
    return { ok: false, canceled: true, installed: [], errors: [], state: ensureSourceModManager().getPublicState() };
  }
  const names = list.map((p) => path.basename(String(p))).join("\n");
  const ok = await confirmExternalModTrust(
    `安装并启用 ${list.length} 个音源模组？`,
    `即将导入以下外部音源模组包：\n${names}\n\n启用后将在本机运行，并绑定 SHA-256 完整性校验。`,
  );
  if (!ok) {
    return { ok: false, canceled: true, installed: [], errors: [], state: ensureSourceModManager().getPublicState() };
  }
  return ensureSourceModManager().importFromFiles(list, { enable: true });
});

ipcMain.handle("mods:import-url", async (_event, payload) => {
  const rawUrl = typeof payload === "string" ? payload : String(payload?.url || "");
  const expectedSha256 = typeof payload === "object" && payload ? String(payload.sha256 || "") : "";
  const isLikelyZip = /\.zip(\?.*)?$/i.test(rawUrl) || Boolean(payload?.isDirectMod);
  if (isLikelyZip) {
    const label = typeof payload === "object" && payload?.name ? String(payload.name) : rawUrl;
    const ok = await confirmExternalModTrust(
      `安装并启用外部音源模组？`,
      `来源：${label}\n\n请确认该模组包来自你信任的发布源，安装后将校验完整性并立即热加载。`,
    );
    if (!ok) {
      return { ok: false, canceled: true, state: ensureSourceModManager().getPublicState() };
    }
  }
  try {
    return await ensureSourceModManager().importFromUrl(rawUrl, {
      expectedSha256,
      source: payload?.source || "url",
      enable: true,
    });
  } catch (err) {
    return { ok: false, message: String(err?.message || err), state: ensureSourceModManager().getPublicState() };
  }
});

ipcMain.handle("mods:fetch-subscription", async (_event, url) => {
  try {
    return await ensureSourceModManager().fetchSubscription(String(url || ""));
  } catch (err) {
    return { ok: false, message: String(err?.message || err), items: [], state: ensureSourceModManager().getPublicState() };
  }
});

ipcMain.handle("mods:remove-subscription", (_event, url) => {
  return ensureSourceModManager().removeSubscription(String(url || ""));
});

ipcMain.handle("mods:set-enabled", async (_event, id, enabled) => {
  const mgr = ensureSourceModManager();
  try {
    const res = await mgr.setEnabled(String(id || ""), Boolean(enabled), { confirmed: false });
    if (res && res.needsConfirm) {
      const ok = await confirmExternalModTrust(
        `重新信任并启用「${res.mod?.name || id}」？`,
        `模组摘要：${res.mod?.digestShort || ""}\n\n检测到该模组尚未经过信任确认或文件已更新，确认信任后将立即热启用。`,
      );
      if (!ok) return { ok: false, canceled: true, state: mgr.getPublicState() };
      return mgr.setEnabled(String(id || ""), true, { confirmed: true });
    }
    return res;
  } catch (err) {
    return { ok: false, message: String(err?.message || err), state: mgr.getPublicState() };
  }
});

ipcMain.handle("mods:uninstall", async (_event, id) => {
  try {
    return await ensureSourceModManager().uninstallMod(String(id || ""));
  } catch (err) {
    return { ok: false, message: String(err?.message || err), state: ensureSourceModManager().getPublicState() };
  }
});

ipcMain.handle("mods:open-folder", () => {
  const dir = ensureSourceModManager().modsRoot;
  fs.mkdirSync(dir, { recursive: true });
  return shell.openPath(dir);
});
