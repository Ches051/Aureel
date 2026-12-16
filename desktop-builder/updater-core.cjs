"use strict";

const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const https = require("node:https");
const crypto = require("node:crypto");

const DEFAULT_UPDATE_MIRRORS = [
  { id: "edgeone", prefix: "https://edgeone.gh-proxy.com/", label: "国内加速 1" },
  { id: "ghfast", prefix: "https://ghfast.top/", label: "国内加速 2" },
  { id: "ghproxy", prefix: "https://gh-proxy.com/", label: "国内加速 3" },
  { id: "ghproxy-net", prefix: "https://gh-proxy.net/", label: "国内加速 4" },
  { id: "direct", prefix: "", label: "GitHub 直连" },
];

function parseSemverTuple(raw) {
  const clean = String(raw || "").trim().replace(/^v/i, "").split("-")[0];
  const parts = clean.split(".").map((n) => parseInt(n, 10));
  return [
    Number.isFinite(parts[0]) ? parts[0] : 0,
    Number.isFinite(parts[1]) ? parts[1] : 0,
    Number.isFinite(parts[2]) ? parts[2] : 0,
  ];
}

function isNewerSemver(latest, current) {
  const a = parseSemverTuple(latest);
  const b = parseSemverTuple(current);
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

function normalizeRepoSlug(raw) {
  return String(raw || "")
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/^\/+|\/+$/g, "");
}

function buildMirrorUrl(mirror, rawUrl) {
  if (!mirror) return rawUrl;
  if (typeof mirror.resolveUrl === "function") return mirror.resolveUrl(rawUrl);
  const prefix = String(mirror.prefix || "");
  if (!prefix) return rawUrl;
  return `${prefix}${rawUrl}`;
}

function isHtmlContentType(headers) {
  const ct = String((headers && headers["content-type"]) || "").toLowerCase();
  return ct.includes("text/html") || ct.includes("application/xhtml");
}

function parseContentRange(headerValue) {
  const m = String(headerValue || "").trim().match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
  if (!m) return null;
  const start = Number(m[1]);
  const end = Number(m[2]);
  const total = m[3] === "*" ? 0 : Number(m[3]);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  return { start, end, total: Number.isFinite(total) ? total : 0 };
}

function computeFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const rs = fs.createReadStream(filePath);
    rs.on("data", (chunk) => hash.update(chunk));
    rs.on("error", reject);
    rs.on("end", () => resolve(hash.digest("hex")));
  });
}

function fetchHttpText(urlStr, opts = {}, depth = 0) {
  const timeoutMs = Number(opts.timeoutMs) || 8000;
  const userAgent = String(opts.userAgent || "Aureel/1.0.0");
  const accept = String(opts.accept || "application/json, application/vnd.github+json, text/plain, */*");
  const signal = opts.signal || null;

  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) return reject(new Error("ABORTED"));
    if (depth > 5) return reject(new Error("Too many redirects"));

    let u;
    try {
      u = new URL(urlStr);
    } catch (err) {
      return reject(err);
    }
    const mod = u.protocol === "http:" ? http : https;
    let settled = false;
    const finish = (fn, val) => {
      if (settled) return;
      settled = true;
      if (signal && onAbort) {
        try { signal.removeEventListener("abort", onAbort); } catch {}
      }
      fn(val);
    };

    const req = mod.request(
      {
        hostname: u.hostname,
        port: u.port || (u.protocol === "http:" ? 80 : 443),
        path: u.pathname + u.search,
        method: "GET",
        headers: {
          "User-Agent": userAgent,
          Accept: accept,
        },
        timeout: timeoutMs,
      },
      (res) => {
        const status = Number(res.statusCode || 0);
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          try {
            const next = new URL(res.headers.location, urlStr).toString();
            fetchHttpText(next, opts, depth + 1).then(
              (v) => finish(resolve, v),
              (e) => finish(reject, e),
            );
          } catch (e) {
            finish(reject, e);
          }
          return;
        }
        const chunks = [];
        let totalLen = 0;
        const maxBytes = Number(opts.maxBytes) || 2 * 1024 * 1024;
        res.on("data", (c) => {
          totalLen += c.length;
          if (totalLen > maxBytes) {
            req.destroy(new Error("Response too large"));
            return;
          }
          chunks.push(c);
        });
        res.on("end", () => {
          finish(resolve, {
            status,
            headers: res.headers || {},
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
        res.on("error", (err) => finish(reject, err));
      },
    );

    const onAbort = () => {
      try { req.destroy(new Error("ABORTED")); } catch {}
      finish(reject, new Error("ABORTED"));
    };
    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }
    req.on("timeout", () => {
      req.destroy(new Error("Request timeout"));
    });
    req.on("error", (err) => finish(reject, err));
    req.end();
  });
}

function validateManifestShape(data) {
  if (!data || typeof data !== "object") return false;
  const ver = String(data.version || "").trim();
  if (!ver || !/^\d+\.\d+\.\d+/.test(ver.replace(/^v/i, ""))) return false;
  const hasSetup = Boolean(data.setup && typeof data.setup.fileName === "string" && data.setup.fileName.trim());
  const hasPatch = Boolean(data.patch && typeof data.patch.fileName === "string" && data.patch.fileName.trim());
  return hasSetup || hasPatch;
}

async function fetchManifestAcrossMirrors(rawManifestUrl, opts = {}) {
  const mirrors = Array.isArray(opts.mirrors) && opts.mirrors.length ? opts.mirrors : DEFAULT_UPDATE_MIRRORS;
  const timeoutMs = Number(opts.timeoutMs) || 6500;
  const userAgent = String(opts.userAgent || "Aureel/1.0.0");
  const controller = new AbortController();

  const tasks = mirrors.map(async (mirror) => {
    const targetUrl = buildMirrorUrl(mirror, rawManifestUrl);
    const res = await fetchHttpText(targetUrl, {
      timeoutMs,
      userAgent,
      accept: "application/json, text/plain, */*",
      signal: controller.signal,
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`HTTP ${res.status}`);
    }
    if (isHtmlContentType(res.headers)) {
      throw new Error("Unexpected HTML response");
    }
    const parsed = JSON.parse(res.body);
    if (!validateManifestShape(parsed)) {
      throw new Error("Invalid update manifest");
    }
    return { manifest: parsed, mirror };
  });

  try {
    const winner = await Promise.any(tasks);
    controller.abort();
    return winner;
  } catch {
    controller.abort();
    return null;
  }
}

async function fetchTextAcrossMirrors(rawUrl, opts = {}) {
  const mirrors = Array.isArray(opts.mirrors) && opts.mirrors.length ? opts.mirrors : DEFAULT_UPDATE_MIRRORS;
  const timeoutMs = Number(opts.timeoutMs) || 6000;
  const userAgent = String(opts.userAgent || "Aureel/1.0.0");
  const controller = new AbortController();

  const tasks = mirrors.map(async (mirror) => {
    const targetUrl = buildMirrorUrl(mirror, rawUrl);
    const res = await fetchHttpText(targetUrl, {
      timeoutMs,
      userAgent,
      accept: "text/plain, */*",
      signal: controller.signal,
    });
    if (res.status < 200 || res.status >= 300) throw new Error(`HTTP ${res.status}`);
    if (isHtmlContentType(res.headers)) throw new Error("Unexpected HTML response");
    return { body: res.body, mirror };
  });

  try {
    const winner = await Promise.any(tasks);
    controller.abort();
    return winner;
  } catch {
    controller.abort();
    return null;
  }
}

function isDirWritableWinSafe(dirPath) {
  try {
    if (!dirPath || !fs.existsSync(dirPath)) return false;
    const probe = path.join(dirPath, `.aureel-write-probe-${process.pid}-${Date.now()}.tmp`);
    fs.writeFileSync(probe, "");
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

function selectUpdatePlan({
  manifest,
  repo,
  appMeta,
  runtimeElectronVersion,
  installDir,
  appDir,
  releaseUrlBase,
}) {
  const latestVersion = String(manifest.version || "").replace(/^v/i, "").trim();
  const tagName = `v${latestVersion}`;
  const downloadBase = releaseUrlBase
    ? String(releaseUrlBase).replace(/\/+$/, "")
    : `https://github.com/${repo}/releases/download/${tagName}`;

  const setupMeta = manifest.setup && manifest.setup.fileName ? manifest.setup : null;
  const patchMeta = manifest.patch && manifest.patch.fileName ? manifest.patch : null;

  const setupPlan = setupMeta
    ? {
        updateKind: "setup",
        downloadUrl: `${downloadBase}/${setupMeta.fileName}`,
        fileName: String(setupMeta.fileName),
        fileSize: Number(setupMeta.size || 0),
        expectedSha256: String(setupMeta.sha256 || "").trim().toLowerCase(),
        preserveDirs: [],
      }
    : null;

  let canUsePatch = false;
  let patchSkipReason = "";

  if (!patchMeta || !patchMeta.sha256) {
    patchSkipReason = "no-patch-asset";
  } else if (manifest.requiresFullSetup) {
    patchSkipReason = "requires-full-setup";
  } else {
    const localElectron = String(runtimeElectronVersion || (appMeta && appMeta.electronVersion) || "").trim();
    const remoteElectron = String(manifest.electronVersion || "").trim();
    const preserveDirs = Array.isArray(patchMeta.preserveDirs) ? patchMeta.preserveDirs : ["bundled-mods", "web/fonts"];
    const needsFontsPreserved = preserveDirs.some((d) => String(d || "").replaceAll("\\", "/").toLowerCase() === "web/fonts");
    const localFontsHash = String((appMeta && appMeta.fontsHash) || "").trim();
    const remoteFontsHash = String(manifest.fontsHash || "").trim();
    const updaterExePath = installDir ? path.join(installDir, "Aureel Updater.exe") : "";
    const resourcesDir = installDir ? path.join(installDir, "resources") : "";
    const fontsDir = appDir ? path.join(appDir, "web", "fonts") : "";

    if (!remoteElectron || !localElectron || remoteElectron !== localElectron) {
      patchSkipReason = "electron-mismatch";
    } else if (needsFontsPreserved && (!localFontsHash || !remoteFontsHash || localFontsHash !== remoteFontsHash || !fs.existsSync(fontsDir))) {
      patchSkipReason = "fonts-mismatch";
    } else if (!updaterExePath || !fs.existsSync(updaterExePath)) {
      patchSkipReason = "missing-updater-helper";
    } else if (!isDirWritableWinSafe(resourcesDir)) {
      patchSkipReason = "install-dir-readonly";
    } else {
      canUsePatch = true;
    }
  }

  if (canUsePatch && patchMeta) {
    return {
      updateKind: "patch",
      downloadUrl: `${downloadBase}/${patchMeta.fileName}`,
      fileName: String(patchMeta.fileName),
      fileSize: Number(patchMeta.size || 0),
      expectedSha256: String(patchMeta.sha256 || "").trim().toLowerCase(),
      preserveDirs: Array.isArray(patchMeta.preserveDirs) ? patchMeta.preserveDirs : ["bundled-mods", "web/fonts"],
      fallbackSetup: setupPlan,
      patchSkipReason: "",
    };
  }

  if (setupPlan) {
    return {
      ...setupPlan,
      fallbackSetup: null,
      patchSkipReason,
    };
  }

  return {
    updateKind: "setup",
    downloadUrl: "",
    fileName: "",
    fileSize: 0,
    expectedSha256: "",
    preserveDirs: [],
    fallbackSetup: null,
    patchSkipReason,
  };
}

function probeSingleMirror(urlStr, opts = {}, depth = 0) {
  const timeoutMs = Number(opts.timeoutMs) || 2200;
  const userAgent = String(opts.userAgent || "Aureel/1.0.0");
  const startMs = Date.now();

  return new Promise((resolve) => {
    if (depth > 5) return resolve({ ok: false, rttMs: Infinity });
    let u;
    try {
      u = new URL(urlStr);
    } catch {
      return resolve({ ok: false, rttMs: Infinity });
    }
    const mod = u.protocol === "http:" ? http : https;
    let done = false;
    const finish = (val) => {
      if (done) return;
      done = true;
      resolve(val);
    };

    const req = mod.request(
      {
        hostname: u.hostname,
        port: u.port || (u.protocol === "http:" ? 80 : 443),
        path: u.pathname + u.search,
        method: "GET",
        headers: {
          "User-Agent": userAgent,
          Range: "bytes=0-0",
          Accept: "application/octet-stream, */*",
        },
        timeout: timeoutMs,
      },
      (res) => {
        const status = Number(res.statusCode || 0);
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          try {
            const next = new URL(res.headers.location, urlStr).toString();
            probeSingleMirror(next, { ...opts, timeoutMs: Math.max(400, timeoutMs - (Date.now() - startMs)) }, depth + 1).then(finish);
          } catch {
            finish({ ok: false, rttMs: Infinity });
          }
          return;
        }
        const ok = (status === 200 || status === 206) && !isHtmlContentType(res.headers);
        const supportsRange = status === 206 || String(res.headers["accept-ranges"] || "").toLowerCase().includes("bytes");
        try { req.destroy(); } catch {}
        res.resume();
        finish({ ok, rttMs: ok ? Date.now() - startMs : Infinity, supportsRange });
      },
    );
    req.on("timeout", () => {
      try { req.destroy(); } catch {}
      finish({ ok: false, rttMs: Infinity });
    });
    req.on("error", () => finish({ ok: false, rttMs: Infinity }));
    req.end();
  });
}

async function rankMirrorsBySpeed(rawDownloadUrl, opts = {}) {
  const mirrors = Array.isArray(opts.mirrors) && opts.mirrors.length ? opts.mirrors : DEFAULT_UPDATE_MIRRORS;
  const timeoutMs = Number(opts.probeTimeoutMs) || 2200;
  const userAgent = String(opts.userAgent || "Aureel/1.0.0");

  const results = await Promise.all(
    mirrors.map(async (mirror, index) => {
      const targetUrl = buildMirrorUrl(mirror, rawDownloadUrl);
      const probe = await probeSingleMirror(targetUrl, { timeoutMs, userAgent });
      return { mirror, index, ...probe };
    }),
  );

  results.sort((a, b) => {
    if (a.ok !== b.ok) return a.ok ? -1 : 1;
    if (a.ok && b.ok && a.rttMs !== b.rttMs) return a.rttMs - b.rttMs;
    return a.index - b.index;
  });

  return results.map((r) => r.mirror);
}

function readPartMeta(metaPath) {
  try {
    if (!fs.existsSync(metaPath)) return null;
    const raw = JSON.parse(fs.readFileSync(metaPath, "utf8"));
    return raw && typeof raw === "object" ? raw : null;
  } catch {
    return null;
  }
}

function writePartMeta(metaPath, data) {
  try {
    fs.writeFileSync(metaPath, JSON.stringify(data), "utf8");
  } catch {}
}

function streamDownloadSegment(urlStr, partPath, opts, depth = 0) {
  const {
    resumeFrom = 0,
    expectedSize = 0,
    sourceLabel = "",
    updateKind = "setup",
    userAgent = "Aureel/1.0.0",
    connectTimeoutMs = 12000,
    graceMs = 4000,
    lowSpeedBps = 80 * 1024,
    lowSpeedDurationMs = 6000,
    stallTimeoutMs = 10000,
    isCancelled = () => false,
    onRequest = () => {},
    onProgress = () => {},
  } = opts;

  return new Promise((resolve, reject) => {
    if (isCancelled()) return reject(new Error("CANCELLED"));
    if (depth > 5) return reject(new Error("Too many redirects"));

    let u;
    try {
      u = new URL(urlStr);
    } catch (err) {
      return reject(err);
    }

    const mod = u.protocol === "http:" ? http : https;
    const headers = {
      "User-Agent": userAgent,
      Accept: "application/octet-stream, */*",
    };
    if (resumeFrom > 0) {
      headers.Range = `bytes=${resumeFrom}-`;
    }

    let settled = false;
    let monitorTimer = null;
    let ws = null;
    let reqRef = null;
    let resRef = null;

    const cleanup = () => {
      if (monitorTimer) {
        clearInterval(monitorTimer);
        monitorTimer = null;
      }
      onRequest(null);
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (resRef && ws) {
        try { resRef.unpipe(ws); } catch {}
      }
      if (reqRef) {
        try { reqRef.destroy(); } catch {}
      }
      if (ws && !ws.closed) {
        let finished = false;
        const doneFail = () => {
          if (finished) return;
          finished = true;
          reject(err);
        };
        const guard = setTimeout(doneFail, 600);
        ws.once("close", () => {
          clearTimeout(guard);
          doneFail();
        });
        try { ws.end(); } catch {
          try { ws.destroy(); } catch {}
          clearTimeout(guard);
          doneFail();
        }
      } else {
        reject(err);
      }
    };

    const succeed = (val) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(val);
    };

    const req = mod.request(
      {
        hostname: u.hostname,
        port: u.port || (u.protocol === "http:" ? 80 : 443),
        path: u.pathname + u.search,
        method: "GET",
        headers,
        timeout: connectTimeoutMs,
      },
      (res) => {
        const status = Number(res.statusCode || 0);
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          cleanup();
          try {
            const next = new URL(res.headers.location, urlStr).toString();
            streamDownloadSegment(next, partPath, opts, depth + 1).then(succeed, fail);
          } catch (e) {
            fail(e);
          }
          return;
        }

        if (status === 416 && resumeFrom > 0) {
          res.resume();
          if (expectedSize > 0 && resumeFrom === expectedSize) {
            return succeed({ downloaded: resumeFrom, total: expectedSize, resumed: true });
          }
          return fail(new Error("RANGE_NOT_SATISFIABLE"));
        }

        if (status !== 200 && status !== 206) {
          res.resume();
          return fail(new Error(`HTTP ${status}`));
        }
        if (isHtmlContentType(res.headers)) {
          res.resume();
          return fail(new Error("镜像返回异常网页内容"));
        }

        let startOffset = 0;
        let totalBytes = expectedSize > 0 ? expectedSize : 0;
        const contentLen = parseInt(res.headers["content-length"] || "0", 10) || 0;

        if (resumeFrom > 0 && status === 206) {
          const cr = parseContentRange(res.headers["content-range"]);
          if (!cr || cr.start !== resumeFrom) {
            res.resume();
            return fail(new Error("镜像续传区间不匹配"));
          }
          if (expectedSize > 0 && cr.total > 0 && cr.total !== expectedSize) {
            res.resume();
            return fail(new Error("镜像文件体积与校验清单不符"));
          }
          startOffset = resumeFrom;
          totalBytes = cr.total || (contentLen > 0 ? resumeFrom + contentLen : totalBytes);
        } else {
          // 200 OK: start cleanly from byte 0
          if (expectedSize > 0 && contentLen > 0 && Math.abs(contentLen - expectedSize) > 1024) {
            res.resume();
            return fail(new Error("镜像文件体积与校验清单不符"));
          }
          startOffset = 0;
          totalBytes = contentLen || totalBytes;
        }

        ws = fs.createWriteStream(partPath, { flags: startOffset > 0 ? "a" : "w" });
        resRef = res;
        let downloaded = startOffset;
        const streamStartMs = Date.now();
        let lastDataMs = streamStartMs;
        let lastEmitMs = 0;
        let lowSpeedSinceMs = 0;
        const samples = []; // { t, bytes }
        let streamEndedNormally = false;

        const computeWindowSpeed = (now) => {
          const cutoff = now - 2500;
          while (samples.length > 0 && samples[0].t < cutoff) {
            samples.shift();
          }
          if (samples.length === 0) return 0;
          let sum = 0;
          for (let i = 0; i < samples.length; i += 1) sum += samples[i].bytes;
          const spanSec = Math.max(0.25, (now - Math.max(streamStartMs, cutoff)) / 1000);
          return Math.round(sum / spanSec);
        };

        monitorTimer = setInterval(() => {
          if (settled) return;
          if (isCancelled()) {
            fail(new Error("CANCELLED"));
            return;
          }
          const now = Date.now();
          if (now - lastDataMs >= stallTimeoutMs) {
            fail(new Error("STALL_TIMEOUT"));
            return;
          }
          if (now - streamStartMs >= graceMs) {
            const winSpeed = computeWindowSpeed(now);
            if (winSpeed < lowSpeedBps) {
              if (!lowSpeedSinceMs) lowSpeedSinceMs = now;
              if (now - lowSpeedSinceMs >= lowSpeedDurationMs) {
                fail(new Error("LOW_SPEED"));
                return;
              }
            } else {
              lowSpeedSinceMs = 0;
            }
          }
        }, 250);

        res.on("data", (chunk) => {
          if (settled) return;
          if (isCancelled()) {
            fail(new Error("CANCELLED"));
            return;
          }
          const now = Date.now();
          lastDataMs = now;
          downloaded += chunk.length;
          samples.push({ t: now, bytes: chunk.length });

          if (now - lastEmitMs >= 110) {
            lastEmitMs = now;
            onProgress({
              phase: "downloading",
              downloaded,
              total: totalBytes,
              percent: totalBytes > 0 ? Math.min(99, Math.round((downloaded / totalBytes) * 100)) : 0,
              speedBps: computeWindowSpeed(now),
              source: sourceLabel,
              updateKind,
            });
          }
        });

        res.on("aborted", () => {
          if (!streamEndedNormally) fail(new Error("CONNECTION_ABORTED"));
        });
        res.on("end", () => {
          streamEndedNormally = true;
        });
        res.on("error", (err) => fail(err));
        ws.on("error", (err) => fail(err));
        ws.on("finish", () => {
          if (settled) return;
          if (isCancelled()) return fail(new Error("CANCELLED"));
          if (!streamEndedNormally) return fail(new Error("PREMATURE_CLOSE"));
          if (totalBytes > 0 && downloaded < totalBytes) {
            return fail(new Error("INCOMPLETE_TRANSFER"));
          }
          succeed({ downloaded, total: totalBytes || downloaded, resumed: startOffset > 0 });
        });

        res.pipe(ws);
      },
    );

    reqRef = req;
    onRequest(req);
    req.on("timeout", () => {
      fail(new Error("CONNECT_TIMEOUT"));
    });
    req.on("error", (err) => fail(err));
    req.end();
  });
}

async function downloadWithSmartFailover({
  downloadUrl,
  destPath,
  fileName,
  latestVersion,
  expectedSha256 = "",
  expectedSize = 0,
  updateKind = "setup",
  mirrors = DEFAULT_UPDATE_MIRRORS,
  userAgent = "Aureel/1.0.0",
  skipProbe = false,
  probeTimeoutMs = 2200,
  connectTimeoutMs = 12000,
  graceMs = 4000,
  lowSpeedBps = 80 * 1024,
  lowSpeedDurationMs = 6000,
  stallTimeoutMs = 10000,
  isCancelled = () => false,
  onRequest = () => {},
  onProgress = () => {},
}) {
  const cleanExpectedSha = String(expectedSha256 || "").trim().toLowerCase();
  const partPath = `${destPath}.part`;
  const metaPath = `${destPath}.meta.json`;
  fs.mkdirSync(path.dirname(destPath), { recursive: true });

  // Validate existing .part compatibility before attempting resume
  const existingMeta = readPartMeta(metaPath);
  const metaMatches =
    existingMeta &&
    existingMeta.version === latestVersion &&
    existingMeta.fileName === fileName &&
    (!cleanExpectedSha || existingMeta.expectedSha256 === cleanExpectedSha);

  if (!metaMatches) {
    try { if (fs.existsSync(partPath)) fs.rmSync(partPath, { force: true }); } catch {}
    writePartMeta(metaPath, {
      version: latestVersion,
      fileName,
      expectedSha256: cleanExpectedSha,
      expectedSize: Number(expectedSize || 0),
      updatedAt: Date.now(),
    });
  }

  // Fast path: already downloaded full .part from an earlier interrupted attempt
  if (fs.existsSync(partPath) && expectedSize > 0) {
    const curSize = fs.statSync(partPath).size;
    if (curSize === expectedSize) {
      onProgress({
        phase: "verifying",
        downloaded: curSize,
        total: curSize,
        percent: 99,
        speedBps: 0,
        source: "本地缓存",
        updateKind,
      });
      const actualSha = await computeFileSha256(partPath);
      if (!cleanExpectedSha || actualSha === cleanExpectedSha) {
        if (fs.existsSync(destPath)) fs.rmSync(destPath, { force: true });
        fs.renameSync(partPath, destPath);
        try { if (fs.existsSync(metaPath)) fs.rmSync(metaPath, { force: true }); } catch {}
        return { ok: true, filePath: destPath, sha256: actualSha, downloaded: curSize, verified: Boolean(cleanExpectedSha), source: "本地缓存" };
      }
      try { fs.rmSync(partPath, { force: true }); } catch {}
    } else if (curSize > expectedSize) {
      try { fs.rmSync(partPath, { force: true }); } catch {}
    }
  }

  const orderedMirrors = skipProbe
    ? mirrors.slice()
    : await rankMirrorsBySpeed(downloadUrl, { mirrors, probeTimeoutMs, userAgent });

  let lastErr = null;
  const switchEvents = [];

  for (let i = 0; i < orderedMirrors.length; i += 1) {
    if (isCancelled()) return { ok: false, cancelled: true };
    const mirror = orderedMirrors[i];
    const targetUrl = buildMirrorUrl(mirror, downloadUrl);
    const label = mirror.label || (mirror.prefix ? `加速节点 ${i + 1}` : "GitHub 直连");

    let resumeFrom = 0;
    if (fs.existsSync(partPath)) {
      const sz = fs.statSync(partPath).size;
      if (expectedSize > 0 && sz > expectedSize) {
        try { fs.rmSync(partPath, { force: true }); } catch {}
      } else if (sz > 0) {
        resumeFrom = sz;
      }
    }

    onProgress({
      phase: "downloading",
      downloaded: resumeFrom,
      total: expectedSize,
      percent: expectedSize > 0 ? Math.min(99, Math.round((resumeFrom / expectedSize) * 100)) : 0,
      speedBps: 0,
      source: label,
      updateKind,
    });

    try {
      const res = await streamDownloadSegment(targetUrl, partPath, {
        resumeFrom,
        expectedSize,
        sourceLabel: label,
        updateKind,
        userAgent,
        connectTimeoutMs,
        graceMs,
        lowSpeedBps,
        lowSpeedDurationMs,
        stallTimeoutMs,
        isCancelled,
        onRequest,
        onProgress,
      });

      onProgress({
        phase: "verifying",
        downloaded: res.downloaded,
        total: res.total || res.downloaded,
        percent: 99,
        speedBps: 0,
        source: label,
        updateKind,
      });

      const actualSha = await computeFileSha256(partPath);
      if (cleanExpectedSha && actualSha !== cleanExpectedSha) {
        try { fs.rmSync(partPath, { force: true }); } catch {}
        lastErr = new Error("SHA-256 完整性校验未通过");
        switchEvents.push({ mirrorId: mirror.id, reason: "SHA256_MISMATCH" });
        continue;
      }

      if (fs.existsSync(destPath)) fs.rmSync(destPath, { force: true });
      fs.renameSync(partPath, destPath);
      try { if (fs.existsSync(metaPath)) fs.rmSync(metaPath, { force: true }); } catch {}

      return {
        ok: true,
        filePath: destPath,
        sha256: actualSha,
        downloaded: res.downloaded,
        verified: Boolean(cleanExpectedSha),
        source: label,
        switchEvents,
      };
    } catch (err) {
      if (isCancelled() || (err && err.message === "CANCELLED")) {
        return { ok: false, cancelled: true, switchEvents };
      }
      const reason = err && err.message ? String(err.message) : "DOWNLOAD_FAILED";
      switchEvents.push({ mirrorId: mirror.id, reason });
      if (reason === "RANGE_NOT_SATISFIABLE") {
        try { if (fs.existsSync(partPath)) fs.rmSync(partPath, { force: true }); } catch {}
      }
      lastErr = err;
    }
  }

  return {
    ok: false,
    error: lastErr && lastErr.message ? String(lastErr.message) : "下载失败",
    switchEvents,
  };
}

module.exports = {
  DEFAULT_UPDATE_MIRRORS,
  parseSemverTuple,
  isNewerSemver,
  normalizeRepoSlug,
  buildMirrorUrl,
  computeFileSha256,
  fetchHttpText,
  fetchManifestAcrossMirrors,
  fetchTextAcrossMirrors,
  isDirWritableWinSafe,
  selectUpdatePlan,
  probeSingleMirror,
  rankMirrorsBySpeed,
  downloadWithSmartFailover,
};
