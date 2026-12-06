"use strict";

const { app, BrowserWindow, shell, Menu, Tray, Notification, powerMonitor, nativeImage, nativeTheme, ipcMain, screen, clipboard, net: electronNet } = require("electron");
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
let desktopStageFull = false;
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

function getMainWindowHwndString() {
  if (!mainWindow || mainWindow.isDestroyed()) return "";
  try {
    const buf = mainWindow.getNativeWindowHandle();
    if (!buf || buf.length < 4) return "";
    return buf.length >= 8 ? buf.readBigUInt64LE(0).toString() : String(buf.readUInt32LE(0));
  } catch {
    return "";
  }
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

function runOcclusionProbeOnce() {
  if (process.platform !== "win32" || occlusionCheckInflight) return;
  if (!hibernateOnOtherFullscreen || desktopStageActive || isQuitting) return;
  if (!mainWindow || mainWindow.isDestroyed() || isMainWindowHiddenOrMinimized() || mainWindow.isFocused()) return;
  const helperPath = path.join(__dirname, "trim-ws.exe");
  const hwndStr = getMainWindowHwndString();
  if (!hwndStr || !fs.existsSync(helperPath)) return;
  occlusionCheckInflight = true;
  try {
    const child = spawn(helperPath, ["--check-occluded", hwndStr, String(process.pid)], {
      windowsHide: true,
      stdio: "ignore",
      detached: false,
    });
    child.on("error", () => {
      occlusionCheckInflight = false;
    });
    child.on("close", (code) => {
      occlusionCheckInflight = false;
      if (!mainWindow || mainWindow.isDestroyed() || isMainWindowHiddenOrMinimized() || mainWindow.isFocused()) {
        occludedByOtherApp = false;
        return;
      }
      const nextOccluded = code === 1 && hibernateOnOtherFullscreen && !desktopStageActive;
      if (nextOccluded !== occludedByOtherApp) {
        occludedByOtherApp = nextOccluded;
        notifyBackgroundMode(isMainWindowInBackground());
      }
      scheduleOcclusionPoll(1800);
    });
  } catch {
    occlusionCheckInflight = false;
  }
}

function ensureWindowsAppUserModelIdRegistered() {
  if (process.platform !== "win32") return;
  const helperPath = path.join(__dirname, "trim-ws.exe");
  if (!fs.existsSync(helperPath)) return;
  const iconPng = path.join(__dirname, "icon.png");
  const iconIco = path.join(__dirname, "icon.ico");
  const iconPath = fs.existsSync(iconPng) ? iconPng : (fs.existsSync(iconIco) ? iconIco : "");
  try {
    const child = spawn(helperPath, ["--register-aumid", "com.aureel.music", "Aureel", iconPath], {
      windowsHide: true,
      stdio: "ignore",
      detached: false,
    });
    child.on("error", () => {});
  } catch {
    /* ignore */
  }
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

/** 托盘深休眠后通知 Windows 内存管理器整理自身进程树的冷工作集页（活跃音频播放页仍留驻内存，零卡顿、恢复瞬醒） */
function trimAureelWorkingSets() {
  if (process.platform !== "win32") return;
  lastTrayTrimAt = Date.now();
  const helperPath = path.join(__dirname, "trim-ws.exe");
  if (!fs.existsSync(helperPath)) return;
  try {
    const pidSet = new Set([String(process.pid)]);
    for (const m of app.getAppMetrics()) {
      if (m && m.pid) pidSet.add(String(m.pid));
    }
    const child = spawn(helperPath, [...pidSet], {
      windowsHide: true,
      stdio: "ignore",
      detached: false,
    });
    child.on("error", () => {});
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

function clearTrayHibernateTimers() {
  if (mainTrayGcTimer) {
    clearTimeout(mainTrayGcTimer);
    mainTrayGcTimer = null;
  }
  if (mainTrayFollowupTrimTimer) {
    clearTimeout(mainTrayFollowupTrimTimer);
    mainTrayFollowupTrimTimer = null;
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
  // 后台切歌后 2.5s 新音频流已稳态起播，立即清理冷页；8s 再轻复核一次压平延迟 GC / 缓冲尾峰
  mainTrayTrackTrimTimer = setTimeout(() => {
    mainTrayTrackTrimTimer = null;
    if (!isMainWindowInBackground()) return;
    clearInProcessApiCaches();
    triggerMainProcessGc();
    trimAureelWorkingSets();
  }, 2500);
  mainTrayTrackFollowupTimer = setTimeout(() => {
    mainTrayTrackFollowupTimer = null;
    if (!isMainWindowInBackground()) return;
    triggerMainProcessGc();
    trimAureelWorkingSets();
  }, 8000);
}

function notifyBackgroundMode(inBg) {
  const hidden = Boolean(inBg);
  if (hidden && lastBackgroundMode) return;
  lastBackgroundMode = hidden;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("win:background-mode", hidden);
  }
  clearTrayHibernateTimers();
  if (hidden) {
    destroyResizePreviewWindow();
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
      // 待渲染进程 3s 休眠 + 350ms 二次 GC 结束后，立即执行 8ms 首次工作集整理
      setTimeout(() => {
        if (!isMainWindowInBackground()) return;
        trimAureelWorkingSets();
      }, 700);
      // 第 15 秒二次静默复核：收尾任何延迟释放的 D3D11 / V8 / 音频解码冷页
      mainTrayFollowupTrimTimer = setTimeout(() => {
        mainTrayFollowupTrimTimer = null;
        if (!isMainWindowInBackground()) return;
        clearInProcessApiCaches();
        triggerMainProcessGc();
        trimAureelWorkingSets();
      }, 11_200);
      // 托盘/全屏长时听歌智能守卫：每 8s 零开销原生采样进程树工作集（不启外部进程），
      // 仅当偶发尖峰越过安全阈值（无桌面歌词 > 72 MB WS / 开桌面歌词 > 108 MB WS）或满 24s 例行周期时才触发 8ms 静默整理
      mainTrayPeriodicTrimTimer = setInterval(() => {
        if (!isMainWindowInBackground()) {
          clearTrayHibernateTimers();
          return;
        }
        const lyricsAlive = Boolean(lyricsWindow && !lyricsWindow.isDestroyed());
        const spikeThresholdMB = lyricsAlive ? 108 : 72;
        const wsMB = getAppTreeWorkingSetMB();
        const dueBaseline = Date.now() - lastTrayTrimAt >= 24_000;
        if (dueBaseline || wsMB > spikeThresholdMB) {
          clearInProcessApiCaches();
          triggerMainProcessGc();
          trimAureelWorkingSets();
        }
      }, 8_000);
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
      // 托盘菜单销毁后若主窗口仍在后台，立即顺手压平菜单拉起的 GPU / 渲染残留页，不再悬停 25s
      if (isMainWindowInBackground()) {
        setTimeout(() => {
          if (!isMainWindowInBackground()) return;
          triggerMainProcessGc();
          trimAureelWorkingSets();
        }, 180);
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
    height: 370,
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

function showCustomTrayMenu() {
  const win = ensureTrayMenuWindow();
  const open = Boolean(lyricsWindow && !lyricsWindow.isDestroyed());
  let extraH = 0;
  if (open && lyricsLocked) extraH += 38;
  if (desktopStageActive) extraH += 38;
  // 与 tray-menu.html .tm-shell inset: 18px 24px 32px 24px 精确对齐，四周留足阴影自然衰减边距，卡片可视宽仍为 248px
  const PAD_TOP = 18;
  const PAD_X = 24;
  const PAD_BOTTOM = 32;
  const height = 370 + extraH;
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
    if (!win || win.isDestroyed()) return;
    win.setBounds({ x, y, width, height }, false);
    pushStateToTrayMenu();
    // 延迟一帧等待透明背板首次合成完毕再显露，彻底杜绝 Windows 透明圆角面板黑边方框
    setTimeout(() => {
      if (!win || win.isDestroyed()) return;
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
  if (trayMenuWindow && !trayMenuWindow.isDestroyed() && trayMenuWindow.isVisible()) {
    trayMenuWindow.hide();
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

function stopLyricsLockHoverWatch() {
  if (lyricsLockHoverTimer) {
    clearInterval(lyricsLockHoverTimer);
    lyricsLockHoverTimer = null;
  }
  if (lyricsLockHoverVisible && lyricsWindow && !lyricsWindow.isDestroyed()) {
    try { lyricsWindow.webContents.send("lyrics:lock-hover", false); } catch { /* ignore */ }
  }
  lyricsLockHoverVisible = false;
  lyricsLockInteractive = false;
}

function startLyricsLockHoverWatch() {
  stopLyricsLockHoverWatch();
  if (!lyricsLocked || !lyricsWindow || lyricsWindow.isDestroyed()) return;
  lyricsLockHoverTimer = setInterval(() => {
    if (!lyricsLocked || !lyricsWindow || lyricsWindow.isDestroyed()) {
      stopLyricsLockHoverWatch();
      return;
    }
    try {
      const pt = screen.getCursorScreenPoint();
      const b = lyricsWindow.getBounds();
      const inBox =
        pt.x >= b.x - 6 &&
        pt.x <= b.x + b.width + 6 &&
        pt.y >= b.y - 6 &&
        pt.y <= b.y + b.height + 6;
      if (inBox !== lyricsLockHoverVisible) {
        lyricsLockHoverVisible = inBox;
        lyricsWindow.webContents.send("lyrics:lock-hover", inBox);
      }
      let inPill = false;
      if (inBox) {
        const pill = lyricsLockPillRect && lyricsLockPillRect.width > 20
          ? lyricsLockPillRect
          : { x: Math.round((b.width - 114) / 2), y: 8, width: 114, height: 30 };
        const px1 = b.x + pill.x - 8;
        const px2 = b.x + pill.x + pill.width + 8;
        const py1 = b.y + pill.y - 8;
        const py2 = b.y + pill.y + pill.height + 8;
        inPill = pt.x >= px1 && pt.x <= px2 && pt.y >= py1 && pt.y <= py2;
      }
      if (inPill !== lyricsLockInteractive) {
        lyricsLockInteractive = inPill;
        lyricsWindow.setIgnoreMouseEvents(!inPill, { forward: true });
      }
    } catch {
      /* ignore */
    }
  }, 90);
}

function setLyricsLocked(locked) {
  lyricsLocked = Boolean(locked);
  if (lyricsLocked) {
    hideLyricsColorWindow(true, false);
    stopLyricsDrag(false);
    stopLyricsResize(false);
  } else {
    stopLyricsLockHoverWatch();
  }
  if (lyricsWindow && !lyricsWindow.isDestroyed()) {
    lyricsWindow.setIgnoreMouseEvents(lyricsLocked, { forward: true });
    lyricsWindow.webContents.send("lyrics:lock-state", lyricsLocked);
    if (lyricsLocked) startLyricsLockHoverWatch();
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("lyrics:lock-state", lyricsLocked);
  }
  rebuildTrayMenu();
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
  if (win && !win.isDestroyed()) {
    try {
      win.destroy();
    } catch {
      try { win.close(); } catch { /* ignore */ }
    }
  }
  if (notifyMain) pushLyricsStateToMain();
  // 后台托盘下关闭桌面歌词后立即整理冷页，让释放出的工作集即刻回落
  if (isMainWindowInBackground()) {
    setTimeout(() => {
      if (isMainWindowInBackground()) {
        triggerMainProcessGc();
        trimAureelWorkingSets();
      }
    }, 450);
  }
}

function openLyricsWindow() {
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

  lyricsWindow.once("ready-to-show", () => {
    if (!lyricsWindow || lyricsWindow.isDestroyed()) return;
    lyricsWindow.showInactive();
    lyricsWindow.setIgnoreMouseEvents(lyricsLocked, { forward: true });
    lyricsWindow.webContents.send("lyrics:lock-state", lyricsLocked);
    if (lyricsLocked) startLyricsLockHoverWatch();
    if (lastLyricPayload) {
      lyricsWindow.webContents.send("lyrics:update", lastLyricPayload);
    }
    pushLyricsStateToMain();
  });

  lyricsWindow.on("closed", () => {
    destroyLyricsColorWindow();
    stopLyricsDrag(false);
    stopLyricsResize(false);
    stopLyricsLockHoverWatch();
    lyricsWindow = null;
    lyricsLocked = false;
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

/** 四平台统一按需唤醒入口：网易云/酷狗/QQ/Spotify 全部进程内按需逐路由懒加载（0 额外子进程） */
async function ensurePlatformApi(plat) {
  platformLastUsedAt.set(plat, Date.now());
  if (!hasBundledPlatform(plat)) {
    return fallbackExternalPortOf(plat);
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
  /* 全四平台已统一进程内懒加载，无额外常驻子进程需要定时回收 */
}

async function proxyToPlatform(req, res, plat, targetPath) {
  if (process.env.AUREEL_PERF_TRACE === "1") {
    console.log(`[PERF_TRACE] proxy plat=${plat} ${req.method} ${String(targetPath || "").split("?")[0]}`);
  }
  const method = String(req.method || "GET").toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
  const readyAlready = Boolean(inProcessApis.get(plat)?.server?.listening);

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
      res.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ code: 502, message: "Embedded API unavailable", error: String(err && err.message ? err.message : err) }));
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
              mainWindow.setBounds({ x: s.x, y: s.y, width: s.width, height: s.height }, false);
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
            mainWindow.setBounds(nextRect, false);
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
            const win = target === "tray" ? trayMenuWindow : mainWindow;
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
        } catch (err) {
          res.writeHead(500);
          res.end(JSON.stringify({ ok: false, error: err && err.message ? err.message : String(err) }));
          return;
        }
      }

      // 0. 桌面端独立账号保险箱读写端点（仅监听 127.0.0.1 同源访问）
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

      // 3. 四平台本地服务同源按需懒加载反向代理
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
    mainWindow.setBounds(target, false);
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
    mainWindow.setBounds({ x: wa.x, y: wa.y, width: wa.width, height: wa.height }, false);
    pushWindowMaxState(60);
    return;
  }

  if (nextMode === "fullscreen") {
    if (windowViewMode !== "fullscreen") preFullscreenMode = windowViewMode;
    beginBoundsSuppression();
    windowViewMode = "fullscreen";
    clearNativeFullscreenAndMaximizeIfAny();
    const fb = disp.bounds;
    mainWindow.setBounds({ x: fb.x, y: fb.y, width: fb.width, height: fb.height }, false);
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
    mainWindow.setBounds({ x, y, width, height }, false);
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
// GitHub Releases Native Auto-Updater (Check · Stream Download · SHA-256 · In-Place Upgrade)
// ============================================================================
const UPDATE_MIRRORS = ["", "https://ghfast.top/", "https://gh-proxy.com/"];
let activeUpdateDownloadReq = null;
let updateDownloadCancelled = false;
let lastDownloadedInstallerPath = "";
let lastDownloadedVersion = "";

function parseSemverTuple(raw) {
  const clean = String(raw || "").trim().replace(/^v/i, "").split("-")[0];
  const parts = clean.split(".").map((n) => parseInt(n, 10));
  return [Number.isFinite(parts[0]) ? parts[0] : 0, Number.isFinite(parts[1]) ? parts[1] : 0, Number.isFinite(parts[2]) ? parts[2] : 0];
}

function isNewerSemver(latest, current) {
  const a = parseSemverTuple(latest);
  const b = parseSemverTuple(current);
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

function sendUpdaterProgress(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.webContents.send("updater:progress", payload);
    } catch {}
  }
}

function fetchHttpsText(urlStr, timeoutMs = 8000, depth = 0) {
  return new Promise((resolve, reject) => {
    if (depth > 5) return reject(new Error("Too many redirects"));
    const u = new URL(urlStr);
    const mod = u.protocol === "http:" ? http : https;
    const req = mod.request(
      {
        hostname: u.hostname,
        port: u.port || (u.protocol === "http:" ? 80 : 443),
        path: u.pathname + u.search,
        method: "GET",
        headers: {
          "User-Agent": `Aureel/${APP_META.version}`,
          Accept: "application/vnd.github+json, text/plain, */*",
        },
        timeout: timeoutMs,
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          const next = new URL(res.headers.location, urlStr).toString();
          fetchHttpsText(next, timeoutMs, depth + 1).then(resolve, reject);
          return;
        }
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          resolve({ status: res.statusCode || 0, body: Buffer.concat(chunks).toString("utf8") });
        });
      },
    );
    req.on("timeout", () => {
      req.destroy(new Error("Request timeout"));
    });
    req.on("error", reject);
    req.end();
  });
}

function streamDownloadToFile(urlStr, destPath, sourceLabel, timeoutMs = 20000, depth = 0) {
  return new Promise((resolve, reject) => {
    if (updateDownloadCancelled) return reject(new Error("CANCELLED"));
    if (depth > 5) return reject(new Error("Too many redirects"));
    const u = new URL(urlStr);
    const mod = u.protocol === "http:" ? http : https;
    const req = mod.request(
      {
        hostname: u.hostname,
        port: u.port || (u.protocol === "http:" ? 80 : 443),
        path: u.pathname + u.search,
        method: "GET",
        headers: {
          "User-Agent": `Aureel/${APP_META.version}`,
          Accept: "application/octet-stream, */*",
        },
        timeout: timeoutMs,
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          const next = new URL(res.headers.location, urlStr).toString();
          streamDownloadToFile(next, destPath, sourceLabel, timeoutMs, depth + 1).then(resolve, reject);
          return;
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          return reject(new Error(`HTTP ${res.statusCode}`));
        }
        const total = parseInt(res.headers["content-length"] || "0", 10) || 0;
        let downloaded = 0;
        const hash = crypto.createHash("sha256");
        const ws = fs.createWriteStream(destPath);
        const startMs = Date.now();
        let lastEmitMs = 0;

        res.on("data", (chunk) => {
          if (updateDownloadCancelled) {
            req.destroy(new Error("CANCELLED"));
            ws.destroy();
            return;
          }
          downloaded += chunk.length;
          hash.update(chunk);
          const now = Date.now();
          if (now - lastEmitMs >= 110) {
            lastEmitMs = now;
            const elapsedSec = Math.max(0.15, (now - startMs) / 1000);
            sendUpdaterProgress({
              phase: "downloading",
              downloaded,
              total,
              percent: total > 0 ? Math.min(99, Math.round((downloaded / total) * 100)) : 0,
              speedBps: Math.round(downloaded / elapsedSec),
              source: sourceLabel,
            });
          }
        });
        res.on("error", (err) => {
          ws.destroy();
          reject(err);
        });
        ws.on("error", reject);
        ws.on("finish", () => {
          if (updateDownloadCancelled) return reject(new Error("CANCELLED"));
          resolve({ downloaded, total, sha256: hash.digest("hex") });
        });
        res.pipe(ws);
      },
    );
    activeUpdateDownloadReq = req;
    req.on("timeout", () => {
      req.destroy(new Error("Download timeout"));
    });
    req.on("error", reject);
    req.end();
  });
}

ipcMain.handle("updater:get-meta", () => ({
  ...APP_META,
  isDesktop: true,
  installDir: path.dirname(process.execPath),
  downloadedInstallerPath: lastDownloadedInstallerPath && fs.existsSync(lastDownloadedInstallerPath) ? lastDownloadedInstallerPath : "",
  downloadedVersion: lastDownloadedVersion,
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
  const repo = String((opts && opts.repoOverride) || APP_META.githubRepo || "").trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").replace(/^\/+|\/+$/g, "");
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
  try {
    const apiUrl = `https://api.github.com/repos/${repo}/releases/latest`;
    const res = await fetchHttpsText(apiUrl, 9000);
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
      return { ok: false, status: "error", currentVersion: APP_META.version, error: `GitHub API 返回 HTTP ${res.status}` };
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
      try {
        const shaRes = await fetchHttpsText(shaAsset.browser_download_url, 6000);
        if (shaRes.status >= 200 && shaRes.status < 300) {
          for (const line of shaRes.body.split(/\r?\n/)) {
            const m = line.trim().match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
            if (m && m[2].trim().toLowerCase() === String(exeAsset.name).toLowerCase()) {
              expectedSha256 = m[1].toLowerCase();
              break;
            }
          }
        }
      } catch {}
    }
    const hasUpdate = isNewerSemver(latestVersion, APP_META.version);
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
      releaseName: String(data.name || `v${latestVersion}`),
      releaseNotes: String(data.body || "").trim(),
      publishedAt: String(data.published_at || ""),
      releaseUrl: String(data.html_url || `https://github.com/${repo}/releases`),
      downloadUrl: exeAsset ? String(exeAsset.browser_download_url || "") : "",
      fileName: exeAsset ? String(exeAsset.name || `Aureel-Setup-v${latestVersion}.exe`) : "",
      fileSize: exeAsset ? Number(exeAsset.size || 0) : 0,
      expectedSha256,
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
  const rawName = String((payload && payload.fileName) || `Aureel-Setup-v${latestVersion || "latest"}.exe`);
  const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, "_");
  if (!/^https?:\/\//i.test(downloadUrl)) {
    return { ok: false, error: "无效的更新下载地址" };
  }

  const updateDir = path.join(os.tmpdir(), "Aureel-Update");
  fs.mkdirSync(updateDir, { recursive: true });
  const destPath = path.join(updateDir, safeName);
  const partPath = `${destPath}.part`;
  updateDownloadCancelled = false;

  let lastErr = null;
  for (let i = 0; i < UPDATE_MIRRORS.length; i += 1) {
    if (updateDownloadCancelled) break;
    const prefix = UPDATE_MIRRORS[i];
    const targetUrl = prefix ? `${prefix}${downloadUrl}` : downloadUrl;
    const label = prefix ? `加速节点 ${i}` : "GitHub 直连";
    try {
      if (fs.existsSync(partPath)) fs.rmSync(partPath, { force: true });
      sendUpdaterProgress({ phase: "downloading", downloaded: 0, total: 0, percent: 0, speedBps: 0, source: label });
      const res = await streamDownloadToFile(targetUrl, partPath, label, 22000);
      activeUpdateDownloadReq = null;

      sendUpdaterProgress({ phase: "verifying", downloaded: res.downloaded, total: res.total || res.downloaded, percent: 99, speedBps: 0, source: label });
      if (expectedSha256 && res.sha256 !== expectedSha256) {
        try { fs.rmSync(partPath, { force: true }); } catch {}
        lastErr = new Error("SHA-256 完整性校验未通过");
        continue;
      }
      if (fs.existsSync(destPath)) fs.rmSync(destPath, { force: true });
      fs.renameSync(partPath, destPath);
      lastDownloadedInstallerPath = destPath;
      lastDownloadedVersion = latestVersion;
      sendUpdaterProgress({ phase: "ready", downloaded: res.downloaded, total: res.downloaded, percent: 100, speedBps: 0, source: label, filePath: destPath });
      return { ok: true, filePath: destPath, sha256: res.sha256, verified: Boolean(expectedSha256) };
    } catch (err) {
      activeUpdateDownloadReq = null;
      try { if (fs.existsSync(partPath)) fs.rmSync(partPath, { force: true }); } catch {}
      if (updateDownloadCancelled || (err && err.message === "CANCELLED")) {
        sendUpdaterProgress({ phase: "cancelled", downloaded: 0, total: 0, percent: 0, speedBps: 0, source: "" });
        return { ok: false, cancelled: true };
      }
      lastErr = err;
    }
  }
  const msg = lastErr && lastErr.message ? String(lastErr.message) : "下载失败";
  sendUpdaterProgress({ phase: "error", downloaded: 0, total: 0, percent: 0, speedBps: 0, source: "", error: msg });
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
    return { ok: false, error: "未找到已下载的安装包" };
  }
  try {
    const installDir = path.dirname(process.execPath);
    const child = spawn(lastDownloadedInstallerPath, ["--update", installDir, "--launch"], {
      detached: true,
      stdio: "ignore",
      windowsHide: false,
    });
    child.unref();
    setTimeout(() => {
      app.quit();
    }, 180);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err && err.message ? String(err.message) : "无法拉起更新安装程序" };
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
  mainWindow.setBounds(targetBounds, false);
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
  if (desktopStageLocked) stopMainDrag();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setIgnoreMouseEvents(desktopStageLocked, { forward: true });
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
          mainWindow.setBounds(curBounds, false);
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
      mainWindow.setBounds({ x: wa.x, y: wa.y, width: wa.width, height: wa.height }, false);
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
  } else {
    stopMainDrag();
    const wasFull = desktopStageActive && desktopStageFull;
    desktopStageActive = false;
    desktopStageFull = false;
    desktopStageLocked = false;
    mainWindow.setIgnoreMouseEvents(false);
    mainWindow.setAlwaysOnTop(false);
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
  mainWindow.setIgnoreMouseEvents(!Boolean(interactive), { forward: true });
});

ipcMain.on("win:drag-start", () => {
  stopMainDrag();
  if (!mainWindow || mainWindow.isDestroyed() || desktopStageLocked) return;
  const startedExpanded = isWindowExpanded();
  const sb = mainWindow.getBounds();
  const sc = screen.getCursorScreenPoint();
  const cursorRatioX = sb.width > 0 ? Math.max(0.12, Math.min(0.88, (sc.x - sb.x) / sb.width)) : 0.5;
  mainDragSession = {
    startedExpanded,
    cursorRatioX,
    sx: sb.x,
    sy: sb.y,
    cx: sc.x,
    cy: sc.y,
    lx: sb.x,
    ly: sb.y,
  };
  mainDragTimer = setInterval(() => {
    if (!mainDragSession || !mainWindow || mainWindow.isDestroyed() || desktopStageLocked) {
      stopMainDrag();
      return;
    }
    const cur = screen.getCursorScreenPoint();
    const dx = cur.x - mainDragSession.cx;
    const dy = cur.y - mainDragSession.cy;
    if (mainDragSession.startedExpanded) {
      // 全屏/最大化态拖顶栏超过 6px 即自动无缝还原为圆角窗并按鼠标横向比例锚定跟手
      if (Math.hypot(dx, dy) < 6) return;
      mainDragSession.startedExpanded = false;
      const getSafeFn = mainWindow.__aureelGetSafeNormalBounds;
      const target = typeof getSafeFn === "function" ? getSafeFn() : { x: 240, y: 120, width: 1440, height: 900 };
      const disp = screen.getDisplayMatching(mainWindow.getBounds());
      const wa = disp.workArea;
      const nx = Math.round(cur.x - target.width * mainDragSession.cursorRatioX);
      const ny = Math.round(Math.max(wa.y, cur.y - 18));
      beginBoundsSuppression();
      windowViewMode = "normal";
      preFullscreenMode = "normal";
      clearNativeFullscreenAndMaximizeIfAny();
      mainWindow.setBounds({ x: nx, y: ny, width: target.width, height: target.height }, false);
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
  } else if (c === "toggle-play" || c === "prev" || c === "next") {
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

ipcMain.on("lyrics:set-locked", (_event, locked) => {
  setLyricsLocked(Boolean(locked));
});

ipcMain.on("lyrics:temp-interactive", (_event, interactive) => {
  if (!lyricsWindow || lyricsWindow.isDestroyed()) return;
  if (!lyricsLocked) return;
  lyricsWindow.setIgnoreMouseEvents(!Boolean(interactive), { forward: true });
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
  trayState = {
    title: String(payload.title || "AUREEL"),
    artist: String(payload.artist || ""),
    playing: Boolean(payload.playing),
    desktopLyricsOpen: Boolean(payload.desktopLyricsOpen),
    dark: payload.dark === undefined ? trayState.dark : Boolean(payload.dark),
  };
  rebuildTrayMenu();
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

  // 四平台统一按需懒加载：开机仅预热当前主音源那 1 个平台（其余 3 平台 0 模块、0 进程常驻，首次访问自动挂起无缝唤醒）
  const primaryPlat = resolvePrimaryPlatformKey();
  void ensurePlatformApi(primaryPlat).catch((err) => {
    console.warn(`[desktop] Primary platform (${primaryPlat}) prewarm deferred:`, err && err.message ? err.message : err);
  });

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
    tray?.destroy();
  } catch {
    /* ignore */
  }
  shutdownServers();
  setTimeout(() => process.exit(0), 600).unref();
});
