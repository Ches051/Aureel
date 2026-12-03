"use strict";

const { app, BrowserWindow, shell, Menu, Tray, nativeImage, nativeTheme, ipcMain, screen, clipboard } = require("electron");
const http = require("node:http");
const https = require("node:https");
const tls = require("node:tls");
const zlib = require("node:zlib");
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
let tray = null;
let webServer = null;
let apiServer = null;
const childServers = [];
const subApiRevivers = new Map();

let isQuitting = false;
let minimizeToTray = true;
let lyricsLocked = false;
let lastLyricPayload = null;
let lyricsDragTimer = null;
let lyricsDragSession = null;
let lyricsPosCache = null;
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

function notifyBackgroundMode(inBg) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("win:background-mode", Boolean(inBg));
  }
}

function sendTrayAction(action) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("tray:action", action);
  }
}

function restoreMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  notifyBackgroundMode(false);
  if (windowViewMode === "normal") {
    try {
      mainWindow.setBackgroundColor("#00000000");
    } catch {
      /* ignore */
    }
  }
  pushWindowMaxState(60);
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

function ensureTrayMenuWindow() {
  if (trayMenuWindow && !trayMenuWindow.isDestroyed()) return trayMenuWindow;
  trayMenuWindow = new BrowserWindow({
    width: 268,
    height: 344,
    frame: false,
    transparent: true,
    hasShadow: false,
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
    },
  });
  trayMenuWindow.setAlwaysOnTop(true, "pop-up-menu");
  trayMenuWindow.on("blur", () => {
    if (trayMenuWindow && !trayMenuWindow.isDestroyed() && trayMenuWindow.isVisible()) {
      trayMenuWindow.hide();
    }
  });
  trayMenuWindow.on("closed", () => {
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
  const height = 340 + extraH;
  const width = 268;
  const cursor = screen.getCursorScreenPoint();
  const wa = screen.getDisplayNearestPoint(cursor).workArea;

  let x = Math.round(cursor.x - width / 2);
  let y = Math.round(cursor.y - height + 4);
  if (x + width > wa.x + wa.width) x = wa.x + wa.width - width - 6;
  if (x < wa.x) x = wa.x + 6;
  if (y < wa.y) y = Math.min(wa.y + wa.height - height - 6, cursor.y + 8);
  if (y + height > wa.y + wa.height) y = wa.y + wa.height - height - 6;

  win.setBounds({ x, y, width, height }, false);
  pushStateToTrayMenu();
  win.show();
  win.focus();
}

function hideCustomTrayMenu() {
  if (trayMenuWindow && !trayMenuWindow.isDestroyed() && trayMenuWindow.isVisible()) {
    trayMenuWindow.hide();
  }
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
  ensureTrayMenuWindow();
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
  nativeTheme.on("updated", () => {
    if (tray) tray.setImage(resolveTrayIconImage());
    pushStateToTrayMenu();
  });
  rebuildTrayMenu();
}

function loadSavedLyricsPos() {
  if (lyricsPosCache) return lyricsPosCache;
  try {
    const file = path.join(app.getPath("userData"), "lyrics-pos.json");
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
      if (parsed && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
        lyricsPosCache = { x: Math.round(parsed.x), y: Math.round(parsed.y) };
        return lyricsPosCache;
      }
    }
  } catch {
    /* ignore */
  }
  return null;
}

function saveLyricsPos(x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  lyricsPosCache = { x: Math.round(x), y: Math.round(y) };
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
      saveLyricsPos(b.x, b.y);
    } catch {
      /* ignore */
    }
  }
  lyricsDragSession = null;
}

function setLyricsLocked(locked) {
  lyricsLocked = Boolean(locked);
  if (lyricsLocked) stopLyricsDrag(false);
  if (lyricsWindow && !lyricsWindow.isDestroyed()) {
    lyricsWindow.setIgnoreMouseEvents(lyricsLocked, { forward: true });
    lyricsWindow.webContents.send("lyrics:lock-state", lyricsLocked);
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
  stopLyricsDrag(false);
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
}

function openLyricsWindow() {
  if (lyricsWindow && !lyricsWindow.isDestroyed()) {
    lyricsWindow.showInactive();
    pushLyricsStateToMain();
    return true;
  }
  const wa = screen.getPrimaryDisplay().workArea;
  const width = Math.min(820, Math.max(540, Math.round(wa.width * 0.48)));
  const height = 128;
  let x = Math.round(wa.x + (wa.width - width) / 2);
  let y = Math.round(wa.y + wa.height - height - 28);
  const savedPos = loadSavedLyricsPos();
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
    minWidth: 380,
    minHeight: 88,
    frame: false,
    transparent: true,
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    backgroundColor: "#00000000",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "lyrics-preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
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
    if (lastLyricPayload) {
      lyricsWindow.webContents.send("lyrics:update", lastLyricPayload);
    }
    pushLyricsStateToMain();
  });

  lyricsWindow.on("closed", () => {
    stopLyricsDrag(false);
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

async function startEmbeddedNcmApi(apiPort) {
  const tmpDir = os.tmpdir();
  const anonFile = path.resolve(tmpDir, "anonymous_token");
  try {
    if (!fs.existsSync(anonFile)) fs.writeFileSync(anonFile, "", "utf-8");
  } catch {
    /* ignore */
  }

  const apiPkgDir = path.join(__dirname, "api", "node_modules", "@neteasecloudmusicapienhanced", "api");
  try {
    const generateConfig = require(path.join(apiPkgDir, "generateConfig"));
    await Promise.race([generateConfig(), new Promise((r) => setTimeout(r, 3500))]).catch(() => {});
  } catch (err) {
    console.warn("[desktop] generateConfig skipped:", err && err.message);
  }

  const { serveNcmApi } = require(path.join(apiPkgDir, "server"));
  const appExt = await serveNcmApi({
    port: apiPort,
    host: "127.0.0.1",
    checkVersion: false,
  });
  apiServer = appExt && appExt.server ? appExt.server : null;
  return apiPort;
}

/** 若打包目录内嵌了酷狗 / QQ / Spotify 本地服务，则自动拉起子进程并提供同源代理 */
async function startOptionalSubApi(relDir, entryFile, preferredPort, fallbackExternalPort, extraEnv = {}, inheritProxy = false) {
  const fullDir = path.join(__dirname, relDir);
  const fullEntry = path.join(fullDir, entryFile);
  if (!fs.existsSync(fullEntry)) {
    return fallbackExternalPort;
  }
  const port = await pickPort(preferredPort);
  try {
    const childEnv = {
      ...process.env,
      ...(inheritProxy ? SAVED_PROXY_ENV : { NO_PROXY: "*" }),
      ...extraEnv,
      PORT: String(port),
    };
    if (!inheritProxy) {
      for (const k of ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"]) {
        delete childEnv[k];
      }
    }
    delete childEnv.NODE_OPTIONS;
    let currentChild = null;
    let spawnedAt = 0;
    let rapidCrashes = 0;
    let restartTimer = null;
    const BACKOFF_MS = [1000, 2000, 4000, 6000, 8000];
    const spawnSub = () => {
      if (isQuitting || currentChild) return;
      if (restartTimer) {
        clearTimeout(restartTimer);
        restartTimer = null;
      }
      spawnedAt = Date.now();
      const child = fork(fullEntry, [], {
        cwd: fullDir,
        env: childEnv,
        stdio: "ignore",
      });
      currentChild = child;
      childServers.push(child);
      child.on("exit", (code, signal) => {
        if (currentChild === child) currentChild = null;
        const idx = childServers.indexOf(child);
        if (idx >= 0) childServers.splice(idx, 1);
        if (isQuitting) return;
        const aliveMs = Date.now() - spawnedAt;
        if (aliveMs >= 60_000) rapidCrashes = 0;
        if (code || signal) {
          rapidCrashes += 1;
          if (rapidCrashes <= BACKOFF_MS.length) {
            const delay = BACKOFF_MS[Math.min(rapidCrashes - 1, BACKOFF_MS.length - 1)];
            console.warn(
              `[desktop] Sub-API ${relDir} exited (code=${code}, signal=${signal}), restarting in ${delay}ms (attempt ${rapidCrashes}/${BACKOFF_MS.length})...`,
            );
            restartTimer = setTimeout(() => {
              restartTimer = null;
              if (!isQuitting) spawnSub();
            }, delay);
          } else {
            console.error(`[desktop] Sub-API ${relDir} crashed ${rapidCrashes} times rapidly; paused until next request.`);
          }
        }
      });
      child.on("error", (err) => {
        console.warn(`[desktop] Sub-API ${relDir} error:`, err?.message || err);
      });
    };
    subApiRevivers.set(port, () => {
      if (isQuitting || currentChild || restartTimer) return;
      rapidCrashes = 0;
      console.warn(`[desktop] Lazy-reviving Sub-API ${relDir} on port ${port}...`);
      spawnSub();
    });
    spawnSub();
    return port;
  } catch {
    return fallbackExternalPort;
  }
}

function proxyToApi(req, res, apiPort, targetPath) {
  const headers = { ...req.headers, host: `127.0.0.1:${apiPort}` };
  const proxyReq = http.request(
    {
      hostname: "127.0.0.1",
      port: apiPort,
      path: targetPath,
      method: req.method,
      headers,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res, { end: true });
    },
  );
  proxyReq.on("error", (err) => {
    if (err && (err.code === "ECONNREFUSED" || err.code === "ECONNRESET")) {
      const revive = subApiRevivers.get(apiPort);
      if (typeof revive === "function") revive();
    }
    if (!res.headersSent) {
      res.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ code: 502, message: "Embedded API unavailable", error: String(err.message || err) }));
    }
  });
  res.on("close", () => {
    if (!res.writableEnded) proxyReq.destroy();
  });
  req.pipe(proxyReq, { end: true });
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

      // 3. 四平台本地服务同源反向代理
      if (pathname === "/ne" || pathname.startsWith("/ne/")) {
        proxyToApi(req, res, ports.ne, rawUrl.replace(/^\/ne/, "") || "/");
        return;
      }
      if (pathname === "/kg" || pathname.startsWith("/kg/")) {
        proxyToApi(req, res, ports.kg, rawUrl.replace(/^\/kg/, "") || "/");
        return;
      }
      if (pathname === "/qq" || pathname.startsWith("/qq/")) {
        proxyToApi(req, res, ports.qq, rawUrl.replace(/^\/qq/, "") || "/");
        return;
      }
      if (pathname === "/sp" || pathname.startsWith("/sp/")) {
        proxyToApi(req, res, ports.sp, rawUrl.replace(/^\/sp/, "") || "/");
        return;
      }
      if (pathname.startsWith("/login") || pathname === "/qrlogin.html") {
        proxyToApi(req, res, ports.ne, rawUrl);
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
    if (mainWindow.isMinimized()) return;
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
    if (reconcileDebounceTimer) clearTimeout(reconcileDebounceTimer);
    reconcileDebounceTimer = setTimeout(() => {
      reconcileDebounceTimer = null;
      reconcileWindowModeFromBounds(false);
    }, 45);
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

  // 最小化 / 隐藏进托盘时通知渲染进程彻底暂停 3D 模型与视觉渲染，仅保留纯音频解码
  mainWindow.on("minimize", () => notifyBackgroundMode(true));
  mainWindow.on("hide", () => notifyBackgroundMode(true));
  mainWindow.on("restore", () => {
    notifyBackgroundMode(false);
    if (windowViewMode === "normal" && mainWindow && !mainWindow.isDestroyed()) {
      try {
        mainWindow.setBackgroundColor("#00000000");
      } catch {
        /* ignore */
      }
    }
    pushWindowMaxState(60);
  });
  mainWindow.on("show", () => {
    notifyBackgroundMode(false);
    captureNormalBoundsIfNormal();
    pushWindowMaxState(40);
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
    mainWindow = null;
  });

  mainWindow.loadURL(url);
}

function shutdownServers() {
  for (const child of childServers) {
    try {
      child.kill();
    } catch {
      /* ignore */
    }
  }
  childServers.length = 0;
  subApiRevivers.clear();
  try {
    if (webServer) {
      if (typeof webServer.closeAllConnections === "function") webServer.closeAllConnections();
      webServer.close();
      webServer = null;
    }
  } catch {
    /* ignore */
  }
  try {
    if (apiServer) {
      if (typeof apiServer.closeAllConnections === "function") apiServer.closeAllConnections();
      apiServer.close();
      apiServer = null;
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

ipcMain.on("win:resize-start", (_event, dir) => {
  stopNativeResize();
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const startedExpanded = isWindowExpanded();
  const startBounds = mainWindow.getBounds();
  const startCursor = screen.getCursorScreenPoint();
  resizeSession = {
    dir: String(dir || ""),
    startedExpanded,
    startBounds,
    startCursor,
    lastW: startBounds.width,
    lastH: startBounds.height,
    lastX: startBounds.x,
    lastY: startBounds.y,
  };
  // 120Hz 主进程原生 DIP 坐标系追踪：支持从全屏/最大化直接拖任意边无缝破出并实时恢复 26px 圆角
  resizeTimer = setInterval(() => {
    if (!resizeSession || !mainWindow || mainWindow.isDestroyed()) {
      stopNativeResize();
      return;
    }
    const cur = screen.getCursorScreenPoint();
    const dx = cur.x - resizeSession.startCursor.x;
    const dy = cur.y - resizeSession.startCursor.y;
    const sb = resizeSession.startBounds;
    const d = resizeSession.dir;
    let x = sb.x;
    let y = sb.y;
    let width = sb.width;
    let height = sb.height;

    if (d.includes("e")) width = Math.max(960, sb.width + dx);
    if (d.includes("s")) height = Math.max(640, sb.height + dy);
    if (d.includes("w")) {
      const nextW = Math.max(960, sb.width - dx);
      x = sb.x + (sb.width - nextW);
      width = nextW;
    }
    if (d.includes("n")) {
      const nextH = Math.max(640, sb.height - dy);
      y = sb.y + (sb.height - nextH);
      height = nextH;
    }
    if (
      x === resizeSession.lastX &&
      y === resizeSession.lastY &&
      width === resizeSession.lastW &&
      height === resizeSession.lastH
    ) {
      return;
    }
    if (resizeSession.startedExpanded) {
      resizeSession.startedExpanded = false;
      windowViewMode = "normal";
      preFullscreenMode = "normal";
      clearNativeFullscreenAndMaximizeIfAny();
      try {
        mainWindow.setBackgroundColor("#00000000");
      } catch {
        /* ignore */
      }
      pushWindowMaxState(0);
    }
    resizeSession.lastX = x;
    resizeSession.lastY = y;
    resizeSession.lastW = width;
    resizeSession.lastH = height;
    mainWindow.setBounds({ x, y, width, height }, false);
  }, 8);
});

ipcMain.on("win:resize-end", () => {
  stopNativeResize();
  if (mainWindow && !mainWindow.isDestroyed()) {
    const reconcileFn = mainWindow.__aureelReconcileBounds;
    if (typeof reconcileFn === "function") reconcileFn(true);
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
    shutdownServers();
    app.quit();
  }
});

ipcMain.on("win:set-minimize-to-tray", (_event, enabled) => {
  minimizeToTray = Boolean(enabled);
  rebuildTrayMenu();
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

ipcMain.on("lyrics:drag-start", () => {
  stopLyricsDrag(false);
  if (!lyricsWindow || lyricsWindow.isDestroyed() || lyricsLocked) return;
  const startBounds = lyricsWindow.getBounds();
  const startCursor = screen.getCursorScreenPoint();
  lyricsDragSession = {
    startX: startBounds.x,
    startY: startBounds.y,
    cursorX: startCursor.x,
    cursorY: startCursor.y,
    lastX: startBounds.x,
    lastY: startBounds.y,
  };
  lyricsDragTimer = setInterval(() => {
    if (!lyricsDragSession || !lyricsWindow || lyricsWindow.isDestroyed() || lyricsLocked) {
      stopLyricsDrag(false);
      return;
    }
    const cur = screen.getCursorScreenPoint();
    const nx = Math.round(lyricsDragSession.startX + (cur.x - lyricsDragSession.cursorX));
    const ny = Math.round(lyricsDragSession.startY + (cur.y - lyricsDragSession.cursorY));
    if (nx === lyricsDragSession.lastX && ny === lyricsDragSession.lastY) return;
    lyricsDragSession.lastX = nx;
    lyricsDragSession.lastY = ny;
    lyricsWindow.setPosition(nx, ny, false);
  }, 8);
});

ipcMain.on("lyrics:drag-end", () => {
  stopLyricsDrag(true);
});

ipcMain.on("lyrics:close", () => {
  closeLyricsWindow(true);
});

ipcMain.on("tray:update-state", (_event, payload) => {
  if (!payload || typeof payload !== "object") return;
  trayState = {
    title: String(payload.title || "AUREEL"),
    artist: String(payload.artist || ""),
    playing: Boolean(payload.playing),
    desktopLyricsOpen: Boolean(payload.desktopLyricsOpen),
    dark: payload.dark === undefined ? trayState.dark : Boolean(payload.dark),
  };
  rebuildTrayMenu();
});

app.on("second-instance", () => {
  restoreMainWindow();
});

app.whenReady().then(async () => {
  const apiPort = await pickPort(PREFERRED_API_PORT, 3);
  const webPort = await pickPort(PREFERRED_WEB_PORT, 5);

  const [kgPort, qqPort, spPort] = await Promise.all([
    // 保持标准版酷狗协议（appid=1005），确保与用户扫码登录的 token/dfid 及播歌/收藏签名完全一致
    startOptionalSubApi("kugou_api", "app.js", PREFERRED_KG_PORT, 3012, {}, false),
    startOptionalSubApi("qq_api", path.join("bin", "www"), PREFERRED_QQ_PORT, 3013, {}, false),
    startOptionalSubApi("spotify_api", "app.js", PREFERRED_QS_PORT, 3014, {}, true),
    startEmbeddedNcmApi(apiPort).catch((err) => {
      console.error("[desktop] Embedded API failed to start:", err);
    }),
  ]);

  await startWebServer(webPort, { ne: apiPort, kg: kgPort, qq: qqPort, sp: spPort });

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

  createTray();
  createWindow(url);
});

app.on("before-quit", () => {
  isQuitting = true;
  stopNativeResize();
  stopMainDrag();
  stopLyricsDrag(false);
  closeLyricsWindow(false);
  if (trayMenuWindow && !trayMenuWindow.isDestroyed()) trayMenuWindow.destroy();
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
