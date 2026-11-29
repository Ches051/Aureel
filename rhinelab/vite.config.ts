import { defineConfig } from "vite";
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { inflateSync } from "node:zlib";

const KRC_KEY = [64, 71, 97, 119, 94, 50, 116, 71, 81, 54, 49, 45, 206, 210, 110, 105];

function decodeKrcBase64(b64: string): string {
  const buf = Buffer.from(b64, "base64");
  if (buf.length <= 4) return "";
  const dec = Buffer.alloc(buf.length - 4);
  for (let i = 4; i < buf.length; i += 1) {
    dec[i - 4] = buf[i] ^ KRC_KEY[(i - 4) % 16];
  }
  return inflateSync(dec).toString("utf8");
}

const IMG_PROXY_HOSTS =
  /(^|\.)(music\.126\.net|music\.127\.net|kugou\.com|kgimg\.com|gtimg\.cn|y\.qq\.com|qpic\.cn|qlogo\.cn|imgcache\.qq\.com|scdn\.co|spotifycdn\.com|byteimg\.com|ibyteimg\.com|mzstatic\.com|kuwo\.cn|ytimg\.com|googleusercontent\.com|xiami\.net)$/i;

function imageProxyPlugin() {
  return {
    name: "music-cover-img-proxy",
    configureServer(server: { middlewares: { use: (path: string, handler: (req: any, res: any) => void) => void } }) {
      server.middlewares.use("/img-proxy", async (req: any, res: any) => {
        try {
          const urlObj = new URL(req.url || "/", "http://127.0.0.1");
          const raw = (urlObj.searchParams.get("url") || "").trim();
          const parsed = new URL(raw);
          if ((parsed.protocol !== "https:" && parsed.protocol !== "http:") || !IMG_PROXY_HOSTS.test(parsed.hostname)) {
            res.statusCode = 403;
            res.end("Forbidden");
            return;
          }
          const upstream = await fetch(parsed.toString(), {
            headers: { "User-Agent": "Mozilla/5.0", Referer: `${parsed.protocol}//${parsed.hostname}/` },
            signal: AbortSignal.timeout(5000),
          });
          if (!upstream.ok) {
            res.statusCode = upstream.status;
            res.end();
            return;
          }
          const buf = Buffer.from(await upstream.arrayBuffer());
          res.setHeader("Content-Type", upstream.headers.get("content-type") || "image/jpeg");
          res.setHeader("Access-Control-Allow-Origin", "*");
          res.setHeader("Cache-Control", "public, max-age=86400");
          res.end(buf);
        } catch {
          res.statusCode = 502;
          res.end();
        }
      });
    },
  };
}

function kugouKrcPlugin() {
  return {
    name: "kugou-krc-proxy",
    configureServer(server: { middlewares: { use: (path: string, handler: (req: any, res: any) => void) => void } }) {
      server.middlewares.use("/api-krc", async (req: any, res: any) => {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        try {
          const urlObj = new URL(req.url || "/", "http://127.0.0.1");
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
          const normStr = (s?: string) => (s || "").toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, "").trim();
          const artistNorm = normStr(artistHint);
          const artistMatches = (singer?: string): boolean => {
            if (!artistNorm) return false;
            const sn = normStr(singer);
            return Boolean(sn && (sn.includes(artistNorm) || artistNorm.includes(sn)));
          };
          type KrcCand = { id: string; accesskey: string; duration?: number; score?: number; song?: string; singer?: string; krctype?: number; fmt?: string };
          const searchKrc = async (kw: string, h: string): Promise<KrcCand[]> => {
            const q =
              `https://krcs.kugou.com/search?ver=1&man=yes&client=mobi` +
              (kw ? `&keyword=${encodeURIComponent(kw)}` : "") +
              (h ? `&hash=${encodeURIComponent(h)}` : "") +
              (durMs > 0 ? `&duration=${durMs}` : "");
            const sRes = await fetch(q, { signal: AbortSignal.timeout(3200) });
            const sJson = (await sRes.json()) as { candidates?: KrcCand[] };
            return Array.isArray(sJson.candidates) ? sJson.candidates : [];
          };
          const pickOrdered = (rawCands: KrcCand[]): KrcCand[] => {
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
              const maxDiff = 20000;
              const tight = pool.filter((c) => typeof c.duration === "number" && Math.abs(c.duration - durMs) <= 4500);
              const matched = tight.length
                ? tight
                : pool.filter((c) => typeof c.duration === "number" && Math.abs(c.duration - durMs) <= maxDiff);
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
          // 阶梯式多关键词召回：strictArtist 模式（中文翻唱/版本曲）严禁剥离歌手用纯歌名搜原版
          const kwChain: string[] = [];
          if (keyword) kwChain.push(keyword);
          for (const alt of altKeywordsRaw.split("|").map((s) => s.trim()).filter(Boolean)) {
            if (!kwChain.includes(alt)) kwChain.push(alt);
          }
          if (!strictArtist && keyword.includes(" - ")) {
            const titleOnly = keyword.split(" - ").slice(1).join(" - ").trim();
            if (titleOnly && !kwChain.includes(titleOnly)) kwChain.push(titleOnly);
          }

          let ordered: KrcCand[] = [];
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
              const dUrl = `https://lyrics.kugou.com/download?ver=1&client=pc&id=${encodeURIComponent(cand.id)}&accesskey=${encodeURIComponent(cand.accesskey)}&fmt=krc&charset=utf8`;
              const dRes = await fetch(dUrl, { signal: AbortSignal.timeout(3200) }).catch(() => null);
              if (!dRes || !dRes.ok) return null;
              const dJson = (await dRes.json().catch(() => ({}))) as { content?: string; contenttype?: number };
              if (!dJson.content) return null;
              const decoded =
                Number(dJson.contenttype) === 0 || dJson.contenttype === undefined
                  ? decodeKrcBase64(dJson.content)
                  : Buffer.from(dJson.content, "base64").toString("utf8");
              if (!decoded) return null;
              return {
                krc: decoded,
                song: cand.song ?? "",
                singer: cand.singer ?? "",
                duration: cand.duration ?? 0,
              };
            }),
          );
          const validList = downloaded.filter((x): x is { krc: string; song: string; singer: string; duration: number } => Boolean(x)).slice(0, topN);
          if (!validList.length) {
            res.end(JSON.stringify({ ok: false }));
            return;
          }
          const first = validList[0];
          res.end(
            JSON.stringify({
              ok: true,
              krc: first.krc,
              song: first.song,
              singer: first.singer,
              duration: first.duration,
              candidates: validList,
            }),
          );
        } catch {
          res.end(JSON.stringify({ ok: false }));
        }
      });
      server.middlewares.use("/api-lrclib", async (req: any, res: any) => {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        try {
          const urlObj = new URL(req.url || "/", "http://127.0.0.1");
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
          const upstream = await fetch(searchUrl, { signal: AbortSignal.timeout(3200) });
          const list = (await upstream.json()) as Array<{
            instrumental?: boolean;
            duration?: number;
            syncedLyrics?: string;
            plainLyrics?: string;
          }>;
          const valid = (Array.isArray(list) ? list : []).filter(
            (x) => x && !x.instrumental && (x.syncedLyrics || x.plainLyrics),
          );
          if (!valid.length) {
            res.end(JSON.stringify({ ok: false }));
            return;
          }
          let best = valid.find((x) => x.syncedLyrics) || valid[0];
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
            if (Math.abs((Number(top.duration) || durSec) - durSec) > 12) {
              res.end(JSON.stringify({ ok: false }));
              return;
            }
            best = top;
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
      });
    },
  };
}

// Keep Blender's stable source/export paths, while production URLs identify
// exact bytes and can be cached without revalidation across deployments.
const models = ["archive-cassette", "archive-assembly"].map(name => {
  const source = readFileSync(`public/assets/${name}.glb`);
  const hash = createHash("sha256").update(source).digest("hex").slice(0,16);
  return { key:`assets/${name}.glb`, fileName:`assets/${name}.${hash}.glb`, source };
});
const hasNovecento = ["Normal", "DemiBold", "Bold"].every(weight =>
  existsSync(`public/fonts/novecento/webFonts/NovecentoSansWide${weight}/font.woff2`),
);
const appMeta = (() => {
  const fallback = {
    name: "Aureel",
    version: "1.0.0",
    githubRepo: "",
    upstreamRepo: "https://github.com/LBEILC/RhineLabUI",
    upstreamAuthor: "LBEILC",
    upstreamLicense: "MIT License",
  };
  try {
    if (existsSync("../desktop-builder/app-meta.json")) {
      return { ...fallback, ...JSON.parse(readFileSync("../desktop-builder/app-meta.json", "utf8")) };
    }
  } catch {
    /* ignore */
  }
  return fallback;
})();
export default defineConfig(({ mode }) => ({
  // Windows：编辑器原子写会生成 .xxxx.tmpdir 临时目录，chokidar 会 EBUSY 崩服务
  server: {
    watch: { ignored: ["**/.*.tmpdir/**", "**/*.tmp"] },
    // 本机音乐服务：同源代理，登录态 cookie 才能带上（跨源 + credentials 会被 CORS 拒）
    proxy: {
      // 登录页本身（/login/qr 等绝对路径）也需要同源，登录态 cookie 才会落在 5289 上
      // 本机音乐服务跑在 3011（3000 常被其他程序占用）
      "/login": { target: "http://localhost:3011", changeOrigin: true },
      // 登录页也放到同源：它把登录态写进 localStorage，必须和应用同源才能共用
      "/qrlogin.html": { target: "http://localhost:3011", changeOrigin: true },
      "/ne": {
        target: "http://localhost:3011",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/ne/, ""),
      },
      "/kg": {
        target: "http://localhost:3012",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/kg/, ""),
      },
      "/qq": {
        target: "http://localhost:3013",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/qq/, ""),
      },
      "/sp": {
        target: "http://localhost:3014",
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/sp/, ""),
      },
    },
  },
  base: mode === "wallpaper" ? "./" : "/",
  define: {
    __RHINE_MODELS__: JSON.stringify(Object.fromEntries(models.map(model => [model.key,model.fileName]))),
    __RHINE_NOVECENTO__: JSON.stringify(hasNovecento),
    __AUREEL_META__: JSON.stringify(appMeta),
  },
  plugins: [kugouKrcPlugin(), imageProxyPlugin(), {
    name: "versioned-model-assets", apply: "build",
    buildStart() { for (const model of models) this.emitFile({type:"asset",fileName:model.fileName,source:model.source}); },
  }, ...(mode === "wallpaper" ? [{
    name: "wallpaper-host",
    transformIndexHtml(html: string) {
      return { html: html.replace(/\s*<link rel="manifest"[^>]*>/, ""), tags: [{
        tag: "script", children: readFileSync("wallpaper/host.js", "utf8"), injectTo: "head-prepend" as const,
      }] };
    },
  }] : [])],
}));
