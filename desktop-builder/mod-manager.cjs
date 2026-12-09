"use strict";

/**
 * Aureel Source Mod Engine (v1)
 *
 * Pure-Node, zero-dependency hot-pluggable music source mod manager:
 * - Stores installed mods under `<userData>/source-mods/<modId>/` (survives app updates)
 * - Pure-Node ZIP extraction with Zip-Slip protection (never spawns PowerShell -> 0 AV heuristics)
 * - Deterministic SHA-256 tamper verification + explicit trust confirmation
 * - Zero-restart hot enable / disable / install / update / uninstall with full `require.cache` eviction
 * - Supports local `.aureel-mod.zip` / `.zip` files, drag-and-drop, direct HTTPS archive URLs,
 *   and user-configured custom JSON subscription registries (zero hardcoded third-party URLs!)
 */

const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");
const zlib = require("node:zlib");
const crypto = require("node:crypto");
const { pathToFileURL } = require("node:url");

const MOD_ID_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const BUILTIN_ADAPTER_ALIASES = Object.freeze({
  netease: "ne",
  kugou: "kg",
  qq: "qq",
  spotify: "sp",
});
const ALIAS_TO_PLATFORM = Object.freeze({
  ne: "netease",
  kg: "kugou",
  qq: "qq",
  sp: "spotify",
});
const VALID_ADAPTERS = new Set(["netease", "kugou", "qq", "spotify", "standard-v1"]);

const MAX_ZIP_BYTES = 180 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 35000;
const MAX_UNCOMPRESSED_TOTAL = 320 * 1024 * 1024;
const MAX_SINGLE_FILE_BYTES = 64 * 1024 * 1024;

function isSafeModId(id) {
  return typeof id === "string" && MOD_ID_RE.test(id);
}

function normalizePlatformKey(raw) {
  const s = String(raw || "").trim().toLowerCase();
  if (ALIAS_TO_PLATFORM[s]) return ALIAS_TO_PLATFORM[s];
  if (BUILTIN_ADAPTER_ALIASES[s]) return s;
  return s;
}

function aliasOfPlatform(plat) {
  return BUILTIN_ADAPTER_ALIASES[plat] || plat;
}

function compareSemver(a, b) {
  const pa = String(a || "0.0.0").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = String(b || "0.0.0").replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d;
  }
  return 0;
}

function sha256Buffer(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function computeModDigest(modDir, manifestObj) {
  const h = crypto.createHash("sha256");
  const entryRel = String(manifestObj?.entry || "entry.cjs").replaceAll("\\", "/");
  const manifestPath = path.join(modDir, "manifest.json");
  const entryPath = path.resolve(modDir, entryRel);

  const addFile = (label, filePath) => {
    if (!fs.existsSync(filePath)) return;
    const st = fs.statSync(filePath);
    if (!st.isFile()) return;
    h.update(`FILE:${label}:${st.size}\n`);
    h.update(fs.readFileSync(filePath));
    h.update("\n");
  };

  addFile("manifest.json", manifestPath);
  if (entryPath.startsWith(path.resolve(modDir))) {
    addFile(entryRel, entryPath);
  }

  // Also include top-level files (excluding huge node_modules trees) so tamper checks stay <15ms
  try {
    const entries = fs
      .readdirSync(modDir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const ent of entries) {
      if (ent.name === "node_modules" || ent.name === "manifest.json" || ent.name === entryRel) continue;
      const abs = path.join(modDir, ent.name);
      if (ent.isFile() && /\.(js|cjs|mjs|json)$/i.test(ent.name)) {
        addFile(ent.name, abs);
      } else if (ent.isDirectory()) {
        h.update(`DIR:${ent.name}\n`);
      }
    }
  } catch {
    /* ignore */
  }
  return h.digest("hex");
}

function validateManifest(raw) {
  if (!raw || typeof raw !== "object") {
    throw new Error("manifest.json 格式无效");
  }
  const schemaVersion = Number(raw.schemaVersion || 1);
  if (schemaVersion !== 1) {
    throw new Error(`不支持的模组协议版本 schemaVersion=${schemaVersion}`);
  }
  const id = String(raw.id || "").trim().toLowerCase();
  if (!isSafeModId(id)) {
    throw new Error(`非法模组 ID "${id}"（仅允许小写字母、数字、-、_）`);
  }
  const name = String(raw.name || "").trim();
  if (!name) throw new Error("manifest.json 缺少 name 字段");
  const adapter = String(raw.adapter || "standard-v1").trim().toLowerCase();
  if (!VALID_ADAPTERS.has(adapter)) {
    throw new Error(`不支持的适配器类型 adapter="${adapter}"`);
  }
  const entry = String(raw.entry || "entry.cjs").trim().replaceAll("\\", "/");
  if (!entry || entry.startsWith("/") || entry.includes("..")) {
    throw new Error(`非法入口路径 entry="${entry}"`);
  }
  const defaultPrefix = BUILTIN_ADAPTER_ALIASES[adapter]
    ? `/${BUILTIN_ADAPTER_ALIASES[adapter]}`
    : `/mod/${id}`;
  const routePrefix = String(raw.routePrefix || defaultPrefix).trim();
  if (!routePrefix.startsWith("/") || routePrefix.includes("..")) {
    throw new Error(`非法路由前缀 routePrefix="${routePrefix}"`);
  }
  const capabilities = Array.isArray(raw.capabilities)
    ? raw.capabilities.map((c) => String(c || "").trim()).filter(Boolean)
    : [];

  return {
    schemaVersion: 1,
    id,
    name: name.slice(0, 48),
    shortName: String(raw.shortName || name).trim().slice(0, 20),
    version: String(raw.version || "1.0.0").trim().slice(0, 32),
    author: String(raw.author || "Community").trim().slice(0, 48),
    description: String(raw.description || "").trim().slice(0, 200),
    adapter,
    routePrefix,
    accentRgb: String(raw.accentRgb || "144, 203, 183").trim().slice(0, 32),
    entry,
    capabilities,
    minAppVersion: String(raw.minAppVersion || "1.3.0").trim().slice(0, 32),
  };
}

/**
 * Pure-Node ZIP archive parser & Zip-Slip-proof extractor.
 * Supports Store (0) & Deflate (8), UTF-8 filenames, and automatic single-root unwrapping.
 */
function parseZipEntries(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 22) {
    throw new Error("无效的模组压缩包（文件损坏或过小）");
  }
  if (buf.length > MAX_ZIP_BYTES) {
    throw new Error(`模组包体积超过上限 (${Math.round(MAX_ZIP_BYTES / 1048576)}MB)`);
  }

  // Locate End of Central Directory (EOCD: 0x06054b50)
  const minOff = Math.max(0, buf.length - 65557);
  let eocdOff = -1;
  for (let i = buf.length - 22; i >= minOff; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      const commentLen = buf.readUInt16LE(i + 20);
      if (i + 22 + commentLen === buf.length) {
        eocdOff = i;
        break;
      }
    }
  }
  if (eocdOff < 0) {
    throw new Error("不是合法的 ZIP / .aureel-mod.zip 压缩包");
  }

  const totalEntries = buf.readUInt16LE(eocdOff + 10);
  const cdSize = buf.readUInt32LE(eocdOff + 12);
  const cdOffset = buf.readUInt32LE(eocdOff + 16);

  if (totalEntries === 0 || totalEntries > MAX_ZIP_ENTRIES) {
    throw new Error(`模组包内文件数量异常 (${totalEntries})`);
  }
  if (cdOffset + cdSize > buf.length) {
    throw new Error("模组压缩包目录结构损坏");
  }

  const entries = [];
  let cursor = cdOffset;
  let totalUncompressed = 0;

  for (let i = 0; i < totalEntries; i++) {
    if (cursor + 46 > buf.length || buf.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error("ZIP 中央目录头损坏");
    }
    const flags = buf.readUInt16LE(cursor + 8);
    const method = buf.readUInt16LE(cursor + 10);
    const compSize = buf.readUInt32LE(cursor + 20);
    const uncompSize = buf.readUInt32LE(cursor + 24);
    const nameLen = buf.readUInt16LE(cursor + 28);
    const extraLen = buf.readUInt16LE(cursor + 30);
    const commentLen = buf.readUInt16LE(cursor + 32);
    const localHeaderOff = buf.readUInt32LE(cursor + 42);

    const nameBytes = buf.subarray(cursor + 46, cursor + 46 + nameLen);
    const isUtf8 = (flags & 0x0800) !== 0;
    const rawName = nameBytes.toString(isUtf8 ? "utf8" : "utf8").replaceAll("\\", "/");
    cursor += 46 + nameLen + extraLen + commentLen;

    if (!rawName || rawName.startsWith("/") || /^[a-zA-Z]:/.test(rawName)) {
      throw new Error(`模组包包含非法绝对路径: ${rawName}`);
    }
    const parts = rawName.split("/").filter((p) => p.length > 0);
    if (parts.some((p) => p === ".." || p === ".")) {
      throw new Error(`检测到不安全的路径穿越条目: ${rawName}`);
    }

    const isDir = rawName.endsWith("/");
    if (!isDir) {
      if (uncompSize > MAX_SINGLE_FILE_BYTES) {
        throw new Error(`模组包内单文件过大: ${rawName}`);
      }
      totalUncompressed += uncompSize;
      if (totalUncompressed > MAX_UNCOMPRESSED_TOTAL) {
        throw new Error("模组包解压总体积超过安全上限");
      }
    }

    entries.push({
      name: parts.join("/"),
      isDir,
      method,
      compSize,
      uncompSize,
      localHeaderOff,
    });
  }

  return entries;
}

function extractZipSecure(buf, destDir) {
  const entries = parseZipEntries(buf);

  // Detect single top-level wrapper folder (e.g. `netease-mod/manifest.json`)
  let stripPrefix = "";
  const hasRootManifest = entries.some((e) => !e.isDir && e.name === "manifest.json");
  if (!hasRootManifest) {
    const manifestEntry = entries.find((e) => !e.isDir && e.name.endsWith("/manifest.json") && e.name.split("/").length === 2);
    if (manifestEntry) {
      stripPrefix = manifestEntry.name.slice(0, manifestEntry.name.indexOf("/") + 1);
    }
  }

  const rootResolved = path.resolve(destDir);
  fs.mkdirSync(rootResolved, { recursive: true });

  for (const ent of entries) {
    let rel = ent.name;
    if (stripPrefix) {
      if (!rel.startsWith(stripPrefix)) continue;
      rel = rel.slice(stripPrefix.length);
    }
    if (!rel) continue;

    const targetPath = path.resolve(rootResolved, rel);
    if (targetPath !== rootResolved && !targetPath.startsWith(rootResolved + path.sep)) {
      throw new Error(`拦截越界路径: ${rel}`);
    }

    if (ent.isDir) {
      fs.mkdirSync(targetPath, { recursive: true });
      continue;
    }

    const lh = ent.localHeaderOff;
    if (lh + 30 > buf.length || buf.readUInt32LE(lh) !== 0x04034b50) {
      throw new Error(`ZIP 本地文件头损坏: ${rel}`);
    }
    const lNameLen = buf.readUInt16LE(lh + 26);
    const lExtraLen = buf.readUInt16LE(lh + 28);
    const dataStart = lh + 30 + lNameLen + lExtraLen;
    const dataEnd = dataStart + ent.compSize;
    if (dataEnd > buf.length) {
      throw new Error(`ZIP 文件数据截断: ${rel}`);
    }

    const compressed = buf.subarray(dataStart, dataEnd);
    let outBuf;
    if (ent.method === 0) {
      outBuf = compressed;
    } else if (ent.method === 8) {
      outBuf = zlib.inflateRawSync(compressed);
    } else {
      throw new Error(`不支持的 ZIP 压缩算法 (${ent.method}): ${rel}`);
    }

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, outBuf);
  }
}

function measureDirSizeBytes(dirPath) {
  let total = 0;
  try {
    const stack = [dirPath];
    while (stack.length) {
      const cur = stack.pop();
      const ents = fs.readdirSync(cur, { withFileTypes: true });
      for (const e of ents) {
        const fp = path.join(cur, e.name);
        if (e.isDirectory()) stack.push(fp);
        else if (e.isFile()) {
          try {
            total += fs.statSync(fp).size;
          } catch {
            /* ignore */
          }
        }
      }
    }
  } catch {
    /* ignore */
  }
  return total;
}

function evictRequireCacheUnder(dirPath) {
  const prefix = path.resolve(dirPath).toLowerCase() + path.sep;
  for (const key of Object.keys(require.cache)) {
    if (key.toLowerCase().startsWith(prefix)) {
      delete require.cache[key];
    }
  }
}

function pickFreePort(preferredPort) {
  const tryPort = (port) =>
    new Promise((resolve) => {
      const srv = net.createServer();
      srv.unref();
      srv.once("error", () => resolve(0));
      srv.listen(port, "127.0.0.1", () => {
        const addr = srv.address();
        const picked = addr && typeof addr === "object" ? addr.port : 0;
        srv.close(() => resolve(picked));
      });
    });

  return (async () => {
    if (preferredPort > 0) {
      const p = await tryPort(preferredPort);
      if (p) return p;
    }
    const ephem = await tryPort(0);
    if (!ephem) throw new Error("无法为音源模组分配本地端口");
    return ephem;
  })();
}

function createSourceModManager(opts) {
  const userDataDir = path.resolve(opts.userDataDir);
  const modsRoot = path.join(userDataDir, "source-mods");
  const bundledModsDir = opts.bundledModsDir ? path.resolve(opts.bundledModsDir) : "";
  const registryFile = path.join(modsRoot, "registry.json");
  const subscriptionsFile = path.join(modsRoot, "subscriptions.json");
  const netFetch = opts.netFetch;
  const openExternal = opts.openExternal;
  const appMeta = opts.appMeta || { name: "Aureel", version: "1.3.0" };
  const preferredPorts = opts.preferredPorts || { ne: 15311, kg: 15312, qq: 15313, sp: 15314 };
  const onChangeListeners = new Set();

  // modId -> { manifest, dir, digest, sizeBytes, builtin, hasUserOverride }
  const discovered = new Map();
  // modId -> { manifest, dir, digest, sizeBytes } (read-only bundled copies)
  const bundledCatalog = new Map();
  // modId -> { port, server, dispose, startedAt }
  const running = new Map();
  // modId -> Promise<number>
  const inflight = new Map();

  const BUILTIN_CONSENT_VERSION = "v1";
  let registry = { mods: {}, builtinConsent: null };
  let subscriptions = [];

  function isBuiltinConsentAccepted() {
    if (process.env.AUREEL_AUTO_APPROVE_MODS === "1") return true;
    return Boolean(registry.builtinConsent && registry.builtinConsent.accepted === true);
  }

  function ensureDirs() {
    fs.mkdirSync(modsRoot, { recursive: true });
  }

  function loadJsonFile(filePath, fallback) {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch {
      /* ignore */
    }
    return fallback;
  }

  function saveJsonAtomic(filePath, data) {
    ensureDirs();
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
    fs.renameSync(tmp, filePath);
  }

  function loadStateFromDisk() {
    ensureDirs();
    const reg = loadJsonFile(registryFile, { mods: {}, builtinConsent: null });
    registry = {
      mods: reg && typeof reg.mods === "object" && reg.mods ? reg.mods : {},
      builtinConsent:
        reg && typeof reg.builtinConsent === "object" && reg.builtinConsent
          ? reg.builtinConsent
          : null,
    };
    const subs = loadJsonFile(subscriptionsFile, []);
    subscriptions = Array.isArray(subs) ? subs : [];
    rescanInstalledMods();
  }

  function persistRegistry() {
    saveJsonAtomic(registryFile, registry);
  }

  function persistSubscriptions() {
    saveJsonAtomic(subscriptionsFile, subscriptions);
  }

  function scanDirectoryMods(rootDir, isBuiltin) {
    if (!rootDir || !fs.existsSync(rootDir)) return;
    let dirEntries = [];
    try {
      dirEntries = fs.readdirSync(rootDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of dirEntries) {
      if (!ent.isDirectory() || ent.name.startsWith(".") || ent.name.startsWith("_")) continue;
      if (!isSafeModId(ent.name)) continue;
      const modDir = path.join(rootDir, ent.name);
      const manifestPath = path.join(modDir, "manifest.json");
      if (!fs.existsSync(manifestPath)) continue;
      try {
        const raw = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
        const manifest = validateManifest(raw);
        if (manifest.id !== ent.name) continue;
        const entryAbs = path.resolve(modDir, manifest.entry);
        if (!entryAbs.startsWith(path.resolve(modDir)) || !fs.existsSync(entryAbs)) continue;
        const digest = computeModDigest(modDir, manifest);
        const sizeBytes = measureDirSizeBytes(modDir);
        if (isBuiltin) {
          bundledCatalog.set(manifest.id, { manifest, dir: modDir, digest, sizeBytes });
          discovered.set(manifest.id, {
            manifest,
            dir: modDir,
            digest,
            sizeBytes,
            builtin: true,
            hasUserOverride: false,
          });
        } else {
          const hadBuiltin = bundledCatalog.has(manifest.id);
          discovered.set(manifest.id, {
            manifest,
            dir: modDir,
            digest,
            sizeBytes,
            builtin: false,
            hasUserOverride: hadBuiltin,
          });
        }
      } catch (err) {
        console.warn(`[mod-manager] skipped invalid mod "${ent.name}":`, err && err.message);
      }
    }
  }

  function rescanInstalledMods() {
    ensureDirs();
    discovered.clear();
    bundledCatalog.clear();
    // 1. 先扫安装包内置音源模组（默认启用、免弹窗，类似 Folia builtinSources）
    scanDirectoryMods(bundledModsDir, true);
    // 2. 再扫用户目录音源模组（同 id 优先热覆盖内置模组，支持单源热更新与外部扩展）
    scanDirectoryMods(modsRoot, false);
  }

  function getModStatus(modId) {
    const item = discovered.get(modId);
    if (!item) return "missing";
    const rec = registry.mods[modId];
    if (item.builtin) {
      if (!isBuiltinConsentAccepted()) return "consent-required";
      if (rec && rec.enabled === false) return "disabled";
      return running.has(modId) ? "running" : "idle";
    }
    if (!rec || !rec.enabled) return "disabled";
    if (!rec.trustedDigest || rec.trustedDigest !== item.digest) return "tampered";
    if (running.has(modId)) return "running";
    return "idle";
  }

  function getPublicState() {
    const mods = [];
    for (const [id, item] of discovered.entries()) {
      const rec = registry.mods[id] || {};
      const status = getModStatus(id);
      mods.push({
        ...item.manifest,
        builtin: Boolean(item.builtin),
        hasUserOverride: Boolean(item.hasUserOverride),
        enabled: status === "idle" || status === "running",
        status,
        trusted: item.builtin ? true : Boolean(rec.trustedDigest && rec.trustedDigest === item.digest),
        digestShort: item.digest.slice(0, 12),
        sizeBytes: item.sizeBytes,
        installedAt: Number(rec.installedAt || 0),
        source: item.builtin ? "builtin" : String(rec.source || "local"),
        sourceUrl: item.builtin ? "" : String(rec.sourceUrl || ""),
        port: running.get(id)?.port || 0,
      });
    }
    const order = { netease: 0, kugou: 1, qq: 2, spotify: 3 };
    mods.sort((a, b) => {
      const oa = a.adapter in order ? order[a.adapter] : 50;
      const ob = b.adapter in order ? order[b.adapter] : 50;
      if (oa !== ob) return oa - ob;
      return a.name.localeCompare(b.name, "zh-CN");
    });

    const enabledPlatforms = [];
    for (const m of mods) {
      if (m.enabled && m.adapter !== "standard-v1" && !enabledPlatforms.includes(m.adapter)) {
        enabledPlatforms.push(m.adapter);
      }
    }

    const hasBundledMods = bundledCatalog.size > 0;
    const builtinConsentAccepted = isBuiltinConsentAccepted();
    const builtinConsentDeclined = Boolean(
      registry.builtinConsent && registry.builtinConsent.declined === true && !builtinConsentAccepted,
    );
    const builtinConsentUpdatedAt = Number(registry.builtinConsent?.updatedAt || 0);
    const needsBuiltinConsent = hasBundledMods && !builtinConsentAccepted && !builtinConsentDeclined;

    return {
      modsRoot,
      mods,
      enabledPlatforms,
      subscriptions: subscriptions.map((s) => ({ ...s })),
      hasBundledMods,
      builtinConsentAccepted,
      builtinConsentDeclined,
      builtinConsentUpdatedAt,
      needsBuiltinConsent,
    };
  }

  function emitChanged() {
    const snap = getPublicState();
    for (const fn of onChangeListeners) {
      try {
        fn(snap);
      } catch {
        /* ignore */
      }
    }
  }

  function onChange(cb) {
    if (typeof cb !== "function") return () => {};
    onChangeListeners.add(cb);
    return () => onChangeListeners.delete(cb);
  }

  function findModForPlatform(platOrId) {
    const norm = normalizePlatformKey(platOrId);
    // 1. Direct id match
    if (discovered.has(norm)) return discovered.get(norm);
    // 2. Adapter match (e.g. "ne" -> "netease")
    for (const item of discovered.values()) {
      if (item.manifest.adapter === norm) return item;
    }
    return null;
  }

  function isPlatformEnabled(platOrId) {
    const item = findModForPlatform(platOrId);
    if (!item) return false;
    const st = getModStatus(item.manifest.id);
    return st === "idle" || st === "running";
  }

  function isModRunning(platOrId) {
    const item = findModForPlatform(platOrId);
    if (!item) return false;
    const rt = running.get(item.manifest.id);
    return Boolean(rt && rt.server && rt.server.listening);
  }

  async function stopMod(modId) {
    const rt = running.get(modId);
    running.delete(modId);
    inflight.delete(modId);
    if (rt) {
      try {
        if (typeof rt.dispose === "function") await Promise.resolve(rt.dispose());
      } catch {
        /* ignore */
      }
      try {
        if (rt.server) {
          if (typeof rt.server.closeAllConnections === "function") rt.server.closeAllConnections();
          await new Promise((resolve) => {
            try {
              rt.server.close(() => resolve());
            } catch {
              resolve();
            }
          });
        }
      } catch {
        /* ignore */
      }
    }
    const item = discovered.get(modId);
    if (item) {
      evictRequireCacheUnder(item.dir);
    }
  }

  async function stopAllMods() {
    const ids = Array.from(running.keys());
    await Promise.all(ids.map((id) => stopMod(id)));
  }

  async function ensureModServer(platOrId) {
    const item = findModForPlatform(platOrId);
    if (!item) {
      const err = new Error(`音源模组「${platOrId}」尚未安装`);
      err.code = "MOD_NOT_INSTALLED";
      err.modId = normalizePlatformKey(platOrId);
      throw err;
    }
    const modId = item.manifest.id;
    const status = getModStatus(modId);
    if (status === "consent-required") {
      const err = new Error(`内置音源模组「${item.manifest.name}」需先确认使用协议与免责声明后启用`);
      err.code = "MOD_CONSENT_REQUIRED";
      err.modId = modId;
      throw err;
    }
    if (status === "disabled") {
      const err = new Error(`音源模组「${item.manifest.name}」已停用`);
      err.code = "MOD_DISABLED";
      err.modId = modId;
      throw err;
    }
    if (status === "tampered") {
      const err = new Error(`音源模组「${item.manifest.name}」文件已变动，需重新信任确认`);
      err.code = "MOD_TAMPERED";
      err.modId = modId;
      throw err;
    }

    const existing = running.get(modId);
    if (existing && existing.server && existing.server.listening) {
      return existing.port;
    }
    const pending = inflight.get(modId);
    if (pending) return pending;

    const alias = aliasOfPlatform(item.manifest.adapter);
    const preferred = preferredPorts[alias] || 0;

    const task = (async () => {
      const port = await pickFreePort(preferred);
      const entryAbs = path.resolve(item.dir, item.manifest.entry);
      const modExports = require(entryAbs);
      const startFn = typeof modExports === "function" ? modExports : modExports?.start;
      if (typeof startFn !== "function") {
        throw new Error(`模组 ${modId} 的入口文件未导出 start() 函数`);
      }
      const modDataDir = path.join(userDataDir, "mod-data", modId);
      fs.mkdirSync(modDataDir, { recursive: true });
      const res = await startFn({
        port,
        host: "127.0.0.1",
        modDir: item.dir,
        dataDir: modDataDir,
        userDataDir,
        netFetch,
        openExternal,
        appMeta,
        manifest: { ...item.manifest },
      });
      const srv = res && res.server ? res.server : res;
      const dispose = res && typeof res.dispose === "function" ? res.dispose : null;
      if (!srv || typeof srv.listen !== "function") {
        throw new Error(`模组 ${modId} 未返回有效的 HTTP Server`);
      }
      running.set(modId, { port, server: srv, dispose, startedAt: Date.now() });
      emitChanged();
      return port;
    })();

    inflight.set(modId, task);
    try {
      return await task;
    } finally {
      inflight.delete(modId);
    }
  }

  async function installFromZipBuffer(zipBuf, meta = {}) {
    ensureDirs();
    const expectedSha = String(meta.expectedSha256 || "").trim().toLowerCase();
    if (expectedSha) {
      const actual = sha256Buffer(zipBuf).toLowerCase();
      if (actual !== expectedSha) {
        throw new Error("模组压缩包 SHA-256 校验不匹配，已拒绝安装");
      }
    }

    const stageDir = path.join(modsRoot, `._stage_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`);
    try {
      extractZipSecure(zipBuf, stageDir);
      const manifestPath = path.join(stageDir, "manifest.json");
      if (!fs.existsSync(manifestPath)) {
        throw new Error("模组包根目录缺少 manifest.json");
      }
      const rawManifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      const manifest = validateManifest(rawManifest);
      const entryAbs = path.resolve(stageDir, manifest.entry);
      if (!entryAbs.startsWith(path.resolve(stageDir)) || !fs.existsSync(entryAbs)) {
        throw new Error(`模组包缺少入口文件 ${manifest.entry}`);
      }

      const targetDir = path.join(modsRoot, manifest.id);
      if (running.has(manifest.id)) {
        await stopMod(manifest.id);
      }
      evictRequireCacheUnder(targetDir);
      if (fs.existsSync(targetDir)) {
        fs.rmSync(targetDir, { recursive: true, force: true });
      }
      fs.renameSync(stageDir, targetDir);

      const digest = computeModDigest(targetDir, manifest);
      const sizeBytes = measureDirSizeBytes(targetDir);
      discovered.set(manifest.id, {
        manifest,
        dir: targetDir,
        digest,
        sizeBytes,
        builtin: false,
        hasUserOverride: bundledCatalog.has(manifest.id),
      });

      const autoEnable = meta.enable !== false;
      registry.mods[manifest.id] = {
        id: manifest.id,
        enabled: autoEnable,
        trustedDigest: autoEnable ? digest : "",
        installedAt: Date.now(),
        source: String(meta.source || "local"),
        sourceUrl: String(meta.sourceUrl || ""),
      };
      persistRegistry();
      emitChanged();

      return {
        ok: true,
        mod: getPublicState().mods.find((m) => m.id === manifest.id) || null,
        state: getPublicState(),
      };
    } finally {
      try {
        if (fs.existsSync(stageDir)) fs.rmSync(stageDir, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
  }

  async function importFromFiles(filePaths, optsInstall = {}) {
    const installed = [];
    const errors = [];
    for (const fp of Array.isArray(filePaths) ? filePaths : []) {
      const abs = String(fp || "").trim();
      if (!abs) continue;
      try {
        if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
          throw new Error("文件不存在");
        }
        const buf = fs.readFileSync(abs);
        const r = await installFromZipBuffer(buf, {
          source: "local",
          enable: optsInstall.enable !== false,
        });
        if (r.mod) installed.push(r.mod);
      } catch (err) {
        errors.push({ file: path.basename(abs), message: String(err?.message || err) });
      }
    }
    return {
      ok: errors.length === 0 && installed.length > 0,
      installed,
      errors,
      state: getPublicState(),
    };
  }

  async function fetchRawBytes(rawUrl) {
    const u = new URL(String(rawUrl || "").trim());
    if (u.protocol === "file:") {
      const fp = decodeURIComponent(u.pathname.replace(/^\/([a-zA-Z]:)/, "$1"));
      return { buf: fs.readFileSync(fp), contentType: fp.endsWith(".json") ? "application/json" : "application/zip" };
    }
    if (u.protocol !== "https:" && u.protocol !== "http:") {
      throw new Error("仅支持 https://、http:// 或本地 file:// 链接");
    }
    const res = await netFetch(u.toString(), { redirect: "follow" });
    if (!res.ok) throw new Error(`下载失败 (HTTP ${res.status})`);
    const ab = await res.arrayBuffer();
    return {
      buf: Buffer.from(ab),
      contentType: String(res.headers.get("content-type") || ""),
    };
  }

  function resolveItemDownloadUrl(baseUrl, relOrAbs) {
    const raw = String(relOrAbs || "").trim();
    if (!raw) return "";
    if (/^(https?|file):\/\//i.test(raw)) return raw;
    try {
      return new URL(raw, baseUrl).toString();
    } catch {
      return raw;
    }
  }

  async function fetchSubscription(rawUrl) {
    const urlStr = String(rawUrl || "").trim();
    const { buf } = await fetchRawBytes(urlStr);
    const parsed = JSON.parse(buf.toString("utf8"));
    if (!parsed || !Array.isArray(parsed.mods)) {
      throw new Error("订阅链接返回的不是有效的 Aureel 模组清单（缺少 mods 数组）");
    }
    const subName = String(parsed.name || new URL(urlStr).hostname || "自定义模组订阅").trim().slice(0, 48);
    const items = [];
    for (const raw of parsed.mods) {
      try {
        const id = String(raw.id || "").trim().toLowerCase();
        if (!isSafeModId(id)) continue;
        const downloadUrl = resolveItemDownloadUrl(urlStr, raw.downloadUrl || raw.url || "");
        if (!downloadUrl) continue;
        const installed = discovered.get(id);
        const version = String(raw.version || "1.0.0").trim();
        let installState = "available";
        if (installed) {
          installState = compareSemver(version, installed.manifest.version) > 0 ? "update" : "installed";
        }
        items.push({
          id,
          name: String(raw.name || id).trim().slice(0, 48),
          shortName: String(raw.shortName || raw.name || id).trim().slice(0, 20),
          version,
          installedVersion: installed ? installed.manifest.version : "",
          author: String(raw.author || "Community").trim().slice(0, 48),
          description: String(raw.description || "").trim().slice(0, 200),
          adapter: String(raw.adapter || "standard-v1").trim().toLowerCase(),
          accentRgb: String(raw.accentRgb || "144, 203, 183").trim(),
          capabilities: Array.isArray(raw.capabilities) ? raw.capabilities.map(String) : [],
          downloadUrl,
          sha256: String(raw.sha256 || "").trim(),
          sizeBytes: Number(raw.sizeBytes || 0),
          installState,
        });
      } catch {
        /* skip malformed item */
      }
    }

    // Upsert subscription URL
    const existingIdx = subscriptions.findIndex((s) => s.url === urlStr);
    const subEntry = {
      url: urlStr,
      name: subName,
      updatedAt: String(parsed.updatedAt || new Date().toISOString().slice(0, 10)),
      count: items.length,
      lastFetchedAt: Date.now(),
    };
    if (existingIdx >= 0) subscriptions[existingIdx] = subEntry;
    else subscriptions.unshift(subEntry);
    persistSubscriptions();
    emitChanged();

    return { ok: true, subscription: subEntry, items, state: getPublicState() };
  }

  async function importFromUrl(rawUrl, optsInstall = {}) {
    const urlStr = String(rawUrl || "").trim();
    if (!urlStr) throw new Error("请输入模组包链接或订阅 JSON 链接");
    const { buf, contentType } = await fetchRawBytes(urlStr);

    // Auto-detect JSON subscription registry vs ZIP mod archive
    const looksJson =
      /\.json(\?.*)?$/i.test(urlStr) ||
      /json/i.test(contentType) ||
      (buf.length > 2 && buf[0] === 0x7b);
    if (looksJson && !(buf.length >= 2 && buf[0] === 0x50 && buf[1] === 0x4b)) {
      const sub = await fetchSubscription(urlStr);
      return { kind: "subscription", ...sub };
    }

    const res = await installFromZipBuffer(buf, {
      source: optsInstall.source || "url",
      sourceUrl: urlStr,
      expectedSha256: optsInstall.expectedSha256 || "",
      enable: optsInstall.enable !== false,
    });
    return { kind: "mod", ...res };
  }

  function removeSubscription(rawUrl) {
    const urlStr = String(rawUrl || "").trim();
    subscriptions = subscriptions.filter((s) => s.url !== urlStr);
    persistSubscriptions();
    emitChanged();
    return { ok: true, state: getPublicState() };
  }

  async function setEnabled(modId, enabled, optsEnable = {}) {
    const item = discovered.get(modId);
    if (!item) throw new Error(`未找到模组 ${modId}`);
    const nextEnabled = Boolean(enabled);
    if (!nextEnabled) {
      await stopMod(modId);
      registry.mods[modId] = {
        ...(registry.mods[modId] || { id: modId }),
        enabled: false,
      };
      persistRegistry();
      emitChanged();
      return { ok: true, state: getPublicState() };
    }

    // 内置音源模组需先经用户知情同意；已同意后开关不再重复弹窗
    if (item.builtin) {
      if (!isBuiltinConsentAccepted()) {
        return {
          ok: false,
          needsBuiltinConsent: true,
          mod: { ...item.manifest },
          state: getPublicState(),
        };
      }
      registry.mods[modId] = {
        ...(registry.mods[modId] || { id: modId }),
        id: modId,
        enabled: true,
      };
      persistRegistry();
      emitChanged();
      return { ok: true, state: getPublicState() };
    }

    // Recompute current digest to guard against tampering
    const currentDigest = computeModDigest(item.dir, item.manifest);
    item.digest = currentDigest;
    const prevRec = registry.mods[modId] || {};
    const alreadyTrusted = Boolean(prevRec.trustedDigest && prevRec.trustedDigest === currentDigest);
    if (!alreadyTrusted && !optsEnable.confirmed) {
      return {
        ok: false,
        needsConfirm: true,
        mod: { ...item.manifest, digestShort: currentDigest.slice(0, 12) },
        state: getPublicState(),
      };
    }

    registry.mods[modId] = {
      ...prevRec,
      id: modId,
      enabled: true,
      trustedDigest: currentDigest,
      confirmedAt: Date.now(),
    };
    persistRegistry();
    emitChanged();
    return { ok: true, state: getPublicState() };
  }

  async function uninstallMod(modId) {
    await stopMod(modId);
    const userModDir = path.join(modsRoot, modId);
    delete registry.mods[modId];
    persistRegistry();
    if (isSafeModId(modId) && fs.existsSync(userModDir)) {
      try {
        fs.rmSync(userModDir, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
    // 若安装包自带同名内置模组，删除用户覆盖版后无缝回退至内置版
    const bundled = bundledCatalog.get(modId);
    if (bundled) {
      discovered.set(modId, {
        ...bundled,
        builtin: true,
        hasUserOverride: false,
      });
    } else {
      discovered.delete(modId);
    }
    emitChanged();
    return { ok: true, revertedToBuiltin: Boolean(bundled), state: getPublicState() };
  }

  async function respondBuiltinConsent(accepted) {
    const nextAccepted = Boolean(accepted);
    registry.builtinConsent = {
      accepted: nextAccepted,
      declined: !nextAccepted,
      version: BUILTIN_CONSENT_VERSION,
      updatedAt: Date.now(),
    };
    if (!nextAccepted) {
      const stopIds = [];
      for (const [id, item] of discovered.entries()) {
        if (item.builtin && running.has(id)) stopIds.push(id);
      }
      await Promise.all(stopIds.map((id) => stopMod(id)));
    }
    persistRegistry();
    emitChanged();
    return { ok: true, accepted: nextAccepted, state: getPublicState() };
  }

  loadStateFromDisk();

  return {
    modsRoot,
    getPublicState,
    rescanInstalledMods,
    onChange,
    findModForPlatform,
    isPlatformEnabled,
    isModRunning,
    isBuiltinConsentAccepted,
    respondBuiltinConsent,
    ensureModServer,
    stopMod,
    stopAllMods,
    importFromFiles,
    importFromUrl,
    fetchSubscription,
    removeSubscription,
    setEnabled,
    uninstallMod,
    // Helper for unit testing
    _extractZipSecure: extractZipSecure,
  };
}

module.exports = {
  createSourceModManager,
  validateManifest,
  parseZipEntries,
  extractZipSecure,
  normalizePlatformKey,
  aliasOfPlatform,
};
