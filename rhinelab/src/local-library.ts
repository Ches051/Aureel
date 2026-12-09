import "./local-library.css";
import {
  fetchLyrics,
  isInstrumentalRawText,
  isLocalTrackId,
  normalizeFoliaArtistKey,
  parseLocalLyricText,
  registerLocalLyricsResolver,
  scoreFoliaTrackCandidate,
  searchSongs,
  type Lrc,
  type LrcFetchMeta,
  type Track,
} from "./player";
import { handleModFilesDrop, isPlatformModEnabled } from "./source-mods";
import {
  kugouSearchSongs,
  qqSearchSongs,
  registerKugouTrack,
  registerQqTrack,
  type KugouTrackItem,
  type QqTrackItem,
} from "./providers";

export interface LocalTrackMeta {
  id: number;
  name: string;
  artist: string;
  album: string;
  rawAlbum?: string;
  hasEmbeddedTagTitle?: boolean;
  hasEmbeddedTagArtist?: boolean;
  filenameHasDashSep?: boolean;
  duration: number;
  format: string;
  sampleRate: number;
  fileName: string;
  filePath: string;
  missing?: boolean;
  instrumental: boolean;
  manualLock?: boolean;
  hasCover: boolean;
  coverSource?: "manual" | "embedded" | "companion" | "album-folder" | "matched" | "none" | string;
  coverUrl: string;
  hasLyrics: boolean;
  lyricSource?: "manual" | "companion" | "embedded" | "matched" | "none" | string;
  hasLocalEmbeddedOrCompanionCover: boolean;
  hasCompanionOrManualLyrics: boolean;
  matchStatus: "pending" | "matched" | "unmatched" | "instrumental" | string;
  matchedSource: string;
}

export interface LocalLibraryState {
  folders: string[];
  singleFilesCount: number;
  total: number;
  matchedCount: number;
  missingCount?: number;
  tracks: LocalTrackMeta[];
}

interface LocalLibBridge {
  getState: () => Promise<LocalLibraryState>;
  pickFolders: () => Promise<{ canceled?: boolean; added?: number; relinked?: number; total?: number; state: LocalLibraryState }>;
  pickFiles: () => Promise<{ canceled?: boolean; added?: number; relinked?: number; total?: number; state: LocalLibraryState }>;
  importPaths: (paths: string[]) => Promise<{ added?: number; relinked?: number; total?: number; state: LocalLibraryState }>;
  removeFolder: (folderPath: string) => Promise<{ state: LocalLibraryState }>;
  removeTrack: (id: number) => Promise<{ state: LocalLibraryState }>;
  rescan: () => Promise<{ added?: number; relinked?: number; total?: number; missingCount?: number; state: LocalLibraryState }>;
  pickManualCover: (id: number) => Promise<{ canceled?: boolean; track: LocalTrackMeta | null; state?: LocalLibraryState }>;
  pickManualLyrics: (id: number) => Promise<{ canceled?: boolean; track: LocalTrackMeta | null; state?: LocalLibraryState }>;
  clearMatchedMeta: (id: number) => Promise<{ track: LocalTrackMeta | null; state?: LocalLibraryState }>;
  setInstrumental?: (id: number, flag: boolean) => Promise<{ track: LocalTrackMeta | null; state?: LocalLibraryState }>;
  pickRelocateFolder?: () => Promise<{ canceled?: boolean; relinked?: number; added?: number; remainingMissing?: number; state: LocalLibraryState }>;
  pruneMissing?: () => Promise<{ pruned?: number; state: LocalLibraryState }>;
  revealInFolder: (id: number) => Promise<boolean>;
}

interface WindowWithLocalBridge {
  __WALNUT_WINDOW__?: {
    getPathForFile?: (file: File) => string;
    localLib?: LocalLibBridge;
  };
}

export interface LocalMatchCandidate {
  key: string;
  platform: "netease" | "qq" | "kugou";
  platformLabel: string;
  id: number;
  name: string;
  artist: string;
  album: string;
  duration: number;
  coverUrl: string;
  rawKugou?: KugouTrackItem;
  rawQq?: QqTrackItem;
  score: number;
  hasTargetArtist: boolean;
  artOk: boolean;
  titleExact: boolean;
}

export interface LocalLibraryCallbacks {
  onStateChanged: (state: LocalLibraryState, opts?: { switchToLocal?: boolean }) => void;
  onTrackMetaUpdated: (meta: LocalTrackMeta, lines?: Lrc[]) => void;
  onNotify: (msg: string) => void;
  onPlayLocalTrack: (track: Track, list: Track[]) => void;
  onTogglePlayPause?: () => void;
  onLoadToWall: (tracks: Track[]) => void;
  getCurrentPlayingId: () => number | null;
  isCurrentlyPlaying: () => boolean;
  getActiveLyricLine?: () => string;
  onVaultOpenChange?: (open: boolean) => void;
  onBeforeOpenVault?: () => void;
  onTickSound?: () => void;
}

function getBridge(): LocalLibBridge | null {
  return (window as unknown as WindowWithLocalBridge).__WALNUT_WINDOW__?.localLib ?? null;
}

export function isLocalLibrarySupported(): boolean {
  return Boolean(getBridge());
}

const localTrackMap = new Map<number, LocalTrackMeta>();
let latestState: LocalLibraryState = {
  folders: [],
  singleFilesCount: 0,
  total: 0,
  matchedCount: 0,
  missingCount: 0,
  tracks: [],
};
let callbacksRef: LocalLibraryCallbacks | null = null;
const inflightSmartMatch = new Map<number, Promise<{ meta: LocalTrackMeta; lines: Lrc[] } | null>>();
let bgQueueRunning = false;
const bgPendingIds: number[] = [];

function syncLocalStateCache(state: LocalLibraryState | null | undefined): LocalLibraryState {
  if (!state) return latestState;
  latestState = state;
  localTrackMap.clear();
  for (const t of state.tracks || []) {
    localTrackMap.set(t.id, t);
  }
  return latestState;
}

export function getLocalLibraryStateCache(): LocalLibraryState {
  return latestState;
}

export function getLocalTrackMeta(id?: number | null): LocalTrackMeta | null {
  if (!isLocalTrackId(id)) return null;
  return localTrackMap.get(id!) ?? null;
}

export function localMetaToTrack(m: LocalTrackMeta): Track {
  return {
    id: m.id,
    name: m.name,
    artist: m.artist || "未知歌手",
    album: m.album || "本地曲库",
    duration: m.duration || 0,
    cover: m.coverUrl || undefined,
    fee: 0,
  };
}

export async function refreshLocalLibraryState(): Promise<LocalLibraryState> {
  const bridge = getBridge();
  if (!bridge) return latestState;
  try {
    const state = await bridge.getState();
    return syncLocalStateCache(state);
  } catch {
    return latestState;
  }
}

export async function syncLocalTrackDuration(id: number, durationSec: number): Promise<void> {
  if (!isLocalTrackId(id) || !Number.isFinite(durationSec) || durationSec <= 1) return;
  const cur = localTrackMap.get(id);
  if (!cur || cur.duration > 1) return;
  const rounded = Math.round(durationSec);
  cur.duration = rounded;
  try {
    const res = await fetch(`/local/meta-cache/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ duration: rounded }),
    });
    if (res.ok) {
      const json = (await res.json()) as { track?: LocalTrackMeta };
      if (json.track) {
        localTrackMap.set(id, json.track);
        const idx = latestState.tracks.findIndex((t) => t.id === id);
        if (idx >= 0) latestState.tracks[idx] = json.track;
        if (isLocalVaultOpen()) renderVault();
        // 补出真实时长后，若仍处于待匹配态则触发一次 Folia 严苛打分匹配
        if (!json.track.manualLock && !json.track.instrumental && json.track.matchStatus === "pending") {
          enqueueBackgroundLocalSmartMatch([id]);
        }
      }
    }
  } catch {
    /* ignore */
  }
}

export async function revealLocalTrackInFolder(id: number): Promise<boolean> {
  const bridge = getBridge();
  if (!bridge || !isLocalTrackId(id)) return false;
  return bridge.revealInFolder(id).catch(() => false);
}

export async function removeLocalTrackById(id: number): Promise<LocalLibraryState | null> {
  const bridge = getBridge();
  if (!bridge || !isLocalTrackId(id)) return null;
  try {
    const res = await bridge.removeTrack(id);
    const st = syncLocalStateCache(res.state);
    callbacksRef?.onStateChanged(st);
    if (isLocalVaultOpen()) renderVault();
    return st;
  } catch {
    return null;
  }
}

/* ==================== Folia-Style Multi-Signal Continuous Track Matcher ==================== */

const FOLIA_AUTO_MATCH_MIN = 68;
const FOLIA_ARTISTLESS_MARGIN = 12;

const LYRIC_CREDIT_RE =
  /^(?:作词|填词|作曲|编曲|制作人?|混音|母带|录音|演唱|原唱|吉他|贝斯|鼓|钢琴|和声|监制|出品|发行|策划|版权|OP|SP|Lyrics|Composed|Music|Produced|Arranged|Mixed|Mastered)\s*[:：]/i;

function upgradeHighResCover(plat: "netease" | "qq" | "kugou", raw: string | undefined): string {
  const u = (raw || "").trim();
  if (!u) return "";
  if (plat === "netease") {
    const clean = u.replace(/^http:\/\//i, "https://").replace(/\?param=\d+y\d+$/i, "");
    return `${clean}?param=800y800`;
  }
  if (plat === "qq") {
    return u.replace(/^http:\/\//i, "https://").replace(/T002R\d+x\d+M000/i, "T002R800x800M000");
  }
  return u.replace(/^http:\/\//i, "https://").replace(/\{size\}/gi, "400");
}

function validateMatchedLyricsTimeline(lines: Lrc[], localDurationSec: number): boolean {
  if (!lines.length) return false;
  const rawJoined = lines.map((l) => l.text || "").join("\n");
  if (isInstrumentalRawText(rawJoined)) return false;
  const singing = lines.filter((l) => {
    const t = (l.text || "").trim();
    return t.length >= 1 && !LYRIC_CREDIT_RE.test(t) && !/纯音乐|请欣赏|暂无歌词|无歌词/i.test(t);
  });
  if (singing.length < 2) return false;
  if (localDurationSec > 15) {
    const maxTs = singing.reduce((m, l) => Math.max(m, Number.isFinite(l.t) ? l.t : 0), 0);
    if (maxTs > localDurationSec + 10) return false;
  }
  return true;
}

export async function searchLocalMatchCandidates(
  query: string,
  refTrack?: { name: string; artist: string; album?: string; duration: number },
): Promise<LocalMatchCandidate[]> {
  const kw = query.trim();
  if (!kw) return [];

  const [neRes, qqRes, kgRes] = await Promise.all([
    isPlatformModEnabled("netease") ? searchSongs(kw, 10).catch(() => [] as Track[]) : Promise.resolve([] as Track[]),
    isPlatformModEnabled("qq") ? qqSearchSongs(kw, 8).catch(() => [] as QqTrackItem[]) : Promise.resolve([] as QqTrackItem[]),
    isPlatformModEnabled("kugou") ? kugouSearchSongs(kw, 8).catch(() => [] as KugouTrackItem[]) : Promise.resolve([] as KugouTrackItem[]),
  ]);

  const out: LocalMatchCandidate[] = [];
  const seen = new Set<string>();

  const pushCand = (c: Omit<LocalMatchCandidate, "score" | "hasTargetArtist" | "artOk" | "titleExact">) => {
    const dedup = `${c.platform}:${c.id}`;
    if (seen.has(dedup)) return;
    seen.add(dedup);
    if (refTrack) {
      const scored = scoreFoliaTrackCandidate(refTrack, c);
      out.push({
        ...c,
        score: scored.score,
        hasTargetArtist: scored.hasTargetArtist,
        artOk: scored.artOk,
        titleExact: scored.titleExact,
      });
    } else {
      out.push({
        ...c,
        score: 0,
        hasTargetArtist: false,
        artOk: false,
        titleExact: false,
      });
    }
  };

  for (const t of neRes) {
    pushCand({
      key: `ne:${t.id}`,
      platform: "netease",
      platformLabel: "网易云",
      id: t.id,
      name: t.name,
      artist: t.artist || "未知歌手",
      album: t.album || "",
      duration: t.duration || 0,
      coverUrl: upgradeHighResCover("netease", t.cover),
    });
  }
  for (const q of qqRes) {
    pushCand({
      key: `qq:${q.id}`,
      platform: "qq",
      platformLabel: "QQ",
      id: q.id,
      name: q.name,
      artist: q.artist || "未知歌手",
      album: q.album || "",
      duration: q.duration || 0,
      coverUrl: upgradeHighResCover("qq", q.cover),
      rawQq: q,
    });
  }
  for (const k of kgRes) {
    pushCand({
      key: `kg:${k.id}`,
      platform: "kugou",
      platformLabel: "酷狗",
      id: k.id,
      name: k.name,
      artist: k.artist || "未知歌手",
      album: k.album || "",
      duration: k.duration || 0,
      coverUrl: upgradeHighResCover("kugou", k.cover),
      rawKugou: k,
    });
  }

  if (refTrack) {
    out.sort((a, b) => b.score - a.score);
  }
  return out.slice(0, 24);
}

async function fetchCandidateLyrics(cand: LocalMatchCandidate): Promise<Lrc[]> {
  if (cand.platform === "kugou" && cand.rawKugou) {
    registerKugouTrack(cand.rawKugou);
  } else if (cand.platform === "qq" && cand.rawQq) {
    registerQqTrack(cand.rawQq);
  }
  return fetchLyrics(cand.id, {
    name: cand.name,
    artist: cand.artist,
    album: cand.album,
    duration: cand.duration > 5 ? cand.duration : undefined,
    bypassManualOverride: true,
  }).catch(() => []);
}

export async function applyCandidateToLocalTrack(
  localId: number,
  cand: LocalMatchCandidate,
  opts: { forceManualOverride?: boolean; needCover?: boolean; needLyrics?: boolean } = {},
): Promise<{ meta: LocalTrackMeta; lines: Lrc[] } | null> {
  const local = localTrackMap.get(localId);
  if (!local) return null;

  const needCover = opts.forceManualOverride || opts.needCover !== false;
  const needLyrics = opts.forceManualOverride || opts.needLyrics !== false;
  const lines = needLyrics ? await fetchCandidateLyrics(cand) : [];

  const body: Record<string, unknown> = {
    matchStatus: "matched",
    matchedSource: `${cand.platformLabel} · ${cand.name}`,
    forceManualOverride: Boolean(opts.forceManualOverride),
  };
  if (needCover && cand.coverUrl) {
    body.coverUrl = cand.coverUrl;
  }
  if (needLyrics && lines.length >= 1) {
    body.lyricsPayload = {
      source: cand.platform,
      songName: cand.name,
      artist: cand.artist,
      lines,
    };
  }
  if (local.duration <= 0 && cand.duration > 5) {
    body.duration = Math.round(cand.duration);
  }

  try {
    const res = await fetch(`/local/meta-cache/${localId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { ok?: boolean; track?: LocalTrackMeta };
    if (!json.ok || !json.track) return null;
    localTrackMap.set(localId, json.track);
    const idx = latestState.tracks.findIndex((t) => t.id === localId);
    if (idx >= 0) latestState.tracks[idx] = json.track;
    latestState.matchedCount = latestState.tracks.filter((t) => t.hasCover || t.hasLyrics).length;
    callbacksRef?.onTrackMetaUpdated(json.track, lines.length ? lines : undefined);
    if (isLocalVaultOpen()) renderVault();
    return { meta: json.track, lines };
  } catch {
    return null;
  }
}

function selectConfidentBestCandidate(cands: LocalMatchCandidate[]): LocalMatchCandidate | null {
  const passing = cands.filter((c) => c.score >= FOLIA_AUTO_MATCH_MIN);
  if (!passing.length) return null;
  const best = passing[0];
  if (!best.hasTargetArtist) {
    // 无歌手裸文件防重名歧义：检查是否存在不同歌手竞争对手，分差不足 12 分直接放弃不瞎猜
    const bestArtKey = normalizeFoliaArtistKey(best.artist);
    const rival = cands.find((c) => {
      if (c === best) return false;
      const ck = normalizeFoliaArtistKey(c.artist);
      return Boolean(ck && bestArtKey && ck !== bestArtKey);
    });
    if (rival && best.score - rival.score < FOLIA_ARTISTLESS_MARGIN) {
      return null;
    }
  }
  return best;
}

export async function smartMatchLocalTrack(
  localId: number,
  opts: { force?: boolean } = {},
): Promise<{ meta: LocalTrackMeta; lines: Lrc[] } | null> {
  const local = localTrackMap.get(localId);
  if (!local || local.missing) return null;

  // 用户手动锁定主权：绝不擅自覆写
  if (local.manualLock && !opts.force) {
    return null;
  }

  // 后端未解析出时长时先暂缓自动匹配，等待 <audio> 补齐真实时长再打分
  if (!opts.force && (!local.duration || local.duration <= 1)) {
    return null;
  }

  const needCover = !local.hasLocalEmbeddedOrCompanionCover && !local.hasCover;
  const needLyrics = !local.instrumental && !local.hasCompanionOrManualLyrics && !local.hasLyrics;
  if (!opts.force && !needCover && !needLyrics) {
    return null;
  }
  if (!opts.force && (local.matchStatus === "matched" || local.matchStatus === "unmatched")) {
    return null;
  }

  const existing = inflightSmartMatch.get(localId);
  if (existing) return existing;

  const job = (async (): Promise<{ meta: LocalTrackMeta; lines: Lrc[] } | null> => {
    const artistHint = local.artist && local.artist !== "未知歌手" ? local.artist : "";
    const albumHint = local.rawAlbum || (local.album && local.album !== "本地曲库" ? local.album : "");
    const query = artistHint ? `${local.name} ${artistHint}` : local.name;

    let cands = await searchLocalMatchCandidates(query, {
      name: local.name,
      artist: local.artist,
      album: albumHint,
      duration: local.duration,
    });
    let best = selectConfidentBestCandidate(cands);

    // 针对无内嵌标签的 `A - B` 文件名：若按 `歌手 - 歌名` 零过线，安全反试 `歌名 - 歌手`
    if (
      !best &&
      !local.hasEmbeddedTagTitle &&
      !local.hasEmbeddedTagArtist &&
      local.filenameHasDashSep &&
      artistHint
    ) {
      const reversedCands = await searchLocalMatchCandidates(`${artistHint} ${local.name}`, {
        name: artistHint,
        artist: local.name,
        album: albumHint,
        duration: local.duration,
      });
      const revBest = selectConfidentBestCandidate(reversedCands);
      if (revBest) {
        cands = reversedCands;
        best = revBest;
      }
    }

    if (!best) {
      await fetch(`/local/meta-cache/${localId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ matchStatus: "unmatched" }),
      })
        .then(async (r) => {
          if (!r.ok) return;
          const j = (await r.json()) as { track?: LocalTrackMeta };
          if (j.track) {
            localTrackMap.set(localId, j.track);
            const idx = latestState.tracks.findIndex((t) => t.id === localId);
            if (idx >= 0) latestState.tracks[idx] = j.track;
          }
        })
        .catch(() => {});
      return null;
    }

    let chosen = best;
    let lines: Lrc[] = [];
    if (needLyrics) {
      const rawLines = await fetchCandidateLyrics(best);
      if (validateMatchedLyricsTimeline(rawLines, local.duration)) {
        lines = rawLines;
      } else {
        // 词图同源锁：只允许从同歌手 + 时长差 <= 3s 且同样 >=68 分的跨平台同曲补齐歌词
        const bestArtKey = normalizeFoliaArtistKey(best.artist);
        const sameSongPeers = cands.filter((c) => {
          if (c === best || c.score < FOLIA_AUTO_MATCH_MIN) return false;
          const ck = normalizeFoliaArtistKey(c.artist);
          const sameArt = Boolean(bestArtKey && ck && (ck === bestArtKey || ck.includes(bestArtKey) || bestArtKey.includes(ck)));
          const durOk = !(best.duration > 15 && c.duration > 15) || Math.abs(best.duration - c.duration) <= 3;
          return sameArt && durOk;
        });
        for (const peer of sameSongPeers.slice(0, 2)) {
          const altLines = await fetchCandidateLyrics(peer);
          if (validateMatchedLyricsTimeline(altLines, local.duration)) {
            lines = altLines;
            if (!chosen.coverUrl && peer.coverUrl) chosen = peer;
            break;
          }
        }
      }
    }

    const body: Record<string, unknown> = {
      matchStatus: "matched",
      matchedSource: `${chosen.platformLabel} · ${chosen.name}`,
    };
    if (needCover && chosen.coverUrl) {
      body.coverUrl = chosen.coverUrl;
    }
    if (needLyrics && lines.length >= 2) {
      body.lyricsPayload = {
        source: chosen.platform,
        songName: chosen.name,
        artist: chosen.artist,
        lines,
      };
    }

    try {
      const res = await fetch(`/local/meta-cache/${localId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) return null;
      const json = (await res.json()) as { ok?: boolean; track?: LocalTrackMeta };
      if (!json.ok || !json.track) return null;
      localTrackMap.set(localId, json.track);
      const idx = latestState.tracks.findIndex((t) => t.id === localId);
      if (idx >= 0) latestState.tracks[idx] = json.track;
      latestState.matchedCount = latestState.tracks.filter((t) => t.hasCover || t.hasLyrics).length;
      callbacksRef?.onTrackMetaUpdated(json.track, lines.length ? lines : undefined);
      if (isLocalVaultOpen()) renderVault();
      return { meta: json.track, lines };
    } catch {
      return null;
    }
  })();

  inflightSmartMatch.set(localId, job);
  try {
    return await job;
  } finally {
    if (inflightSmartMatch.get(localId) === job) {
      inflightSmartMatch.delete(localId);
    }
  }
}

export function enqueueBackgroundLocalSmartMatch(ids: number[]) {
  for (const id of ids) {
    const m = localTrackMap.get(id);
    if (!m || m.missing || m.manualLock) continue;
    if (!m.duration || m.duration <= 1) continue;
    if (m.matchStatus !== "pending") continue;
    const needCover = !m.hasLocalEmbeddedOrCompanionCover && !m.hasCover;
    const needLyrics = !m.instrumental && !m.hasCompanionOrManualLyrics && !m.hasLyrics;
    if (!needCover && !needLyrics) continue;
    if (!bgPendingIds.includes(id)) bgPendingIds.push(id);
  }
  if (bgQueueRunning || !bgPendingIds.length) return;
  bgQueueRunning = true;

  const runWorker = async () => {
    while (bgPendingIds.length) {
      const id = bgPendingIds.shift()!;
      await smartMatchLocalTrack(id).catch(() => null);
      await new Promise((r) => window.setTimeout(r, 220));
    }
  };

  void Promise.all([runWorker(), runWorker()]).finally(() => {
    bgQueueRunning = false;
  });
}

async function resolveLocalLyricsFromDiskOrSmartMatch(id: number, meta?: LrcFetchMeta): Promise<Lrc[]> {
  let local = localTrackMap.get(id);
  if (!local) {
    await refreshLocalLibraryState();
    local = localTrackMap.get(id);
  }
  if (!local) return [];

  try {
    const res = await fetch(`/local/lyrics/${id}`, { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as {
        source?: string;
        format?: string;
        text?: string;
        payload?: { lines?: Lrc[] };
      };
      if (data.source === "matched" && Array.isArray(data.payload?.lines) && data.payload!.lines.length) {
        return data.payload!.lines;
      }
      if (data.text && data.text.trim()) {
        const parsed = parseLocalLyricText(data.text, data.format || "lrc", {
          title: local.name || meta?.name,
          artist: local.artist || meta?.artist,
          duration: local.duration || meta?.duration,
        });
        if (parsed.length) return parsed;
      }
    }
  } catch {
    /* ignore */
  }

  if (local.instrumental || local.manualLock) return [];

  const matched = await smartMatchLocalTrack(id).catch(() => null);
  if (matched?.lines && matched.lines.length) {
    return matched.lines;
  }
  return [];
}

/* ==================== Helpers & Placeholder Color Swatches ==================== */

const LOSSLESS_FORMATS = new Set(["FLAC", "WAV", "ALAC", "AIFF", "APE", "DSF"]);

const SWATCHES: Array<{ accent: string; darkPair: [string, string]; lightPair: [string, string] }> = [
  { accent: "#c79a63", darkPair: ["#392c21", "#191c23"], lightPair: ["#e7d9c7", "#d9c6b0"] },
  { accent: "#6da895", darkPair: ["#1d3430", "#141d25"], lightPair: ["#d2e0da", "#bed3ca"] },
  { accent: "#7c9ec2", darkPair: ["#1e2d3f", "#141a24"], lightPair: ["#d4dfe9", "#c0d0df"] },
  { accent: "#ba7f8e", darkPair: ["#36222c", "#181a22"], lightPair: ["#e5d4d9", "#d6bfc6"] },
  { accent: "#9e9078", darkPair: ["#2e2921", "#171a1f"], lightPair: ["#e0dad0", "#cfc6b8"] },
  { accent: "#7ea8a2", darkPair: ["#1f3233", "#151d24"], lightPair: ["#d3e1df", "#bfd3d0"] },
  { accent: "#c98b63", darkPair: ["#3a271f", "#181b21"], lightPair: ["#e8d6ca", "#d9c1b0"] },
  { accent: "#8d96b8", darkPair: ["#25273a", "#151822"], lightPair: ["#d8dbe6", "#c6cade"] },
];

function swatchOf(track: LocalTrackMeta) {
  const seed = `${track.album || ""}|${track.artist || ""}|${track.name}`;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return SWATCHES[Math.abs(h) % SWATCHES.length];
}

function accentOf(track: LocalTrackMeta): string {
  return swatchOf(track).accent;
}

function isLosslessMeta(m: LocalTrackMeta): boolean {
  return LOSSLESS_FORMATS.has((m.format || "").toUpperCase());
}

function formatGradeClass(fmt: string): string {
  const f = (fmt || "").toUpperCase();
  if (f === "FLAC") return "lv-grade--flac";
  if (f === "WAV") return "lv-grade--wav";
  return "lv-grade--std";
}

function fmtSampleRate(sr: number): string {
  if (!sr || sr <= 0) return "";
  const khz = sr / 1000;
  return Number.isInteger(khz) ? `${khz}k` : `${khz.toFixed(1)}k`;
}

function escHtml(s: string): string {
  return (s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtDur(sec?: number): string {
  const n = Number(sec);
  if (!Number.isFinite(n) || n <= 0) return "--:--";
  const m = Math.floor(n / 60);
  const s = Math.floor(n % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function basenameOf(p: string): string {
  const clean = (p || "").replace(/[\\/]+$/, "");
  const parts = clean.split(/[\\/]/);
  return parts[parts.length - 1] || clean;
}

function normFolderPrefix(p: string): string {
  const s = (p || "").replace(/\\/g, "/").toLowerCase().replace(/\/+$/, "");
  return `${s}/`;
}

function trackBelongsToFolder(track: LocalTrackMeta, folder: string): boolean {
  const tp = (track.filePath || "").replace(/\\/g, "/").toLowerCase();
  return tp.startsWith(normFolderPrefix(folder));
}

function timeAwareHeaderLabel(): string {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return "晨间私藏";
  if (h >= 12 && h < 18) return "午后私藏";
  if (h >= 18 && h < 22) return "傍晚私藏";
  return "深夜私藏";
}

function provenanceTextOf(track: LocalTrackMeta): string {
  const cMap: Record<string, string> = {
    manual: "手动封面",
    embedded: "内嵌封面",
    companion: "同名封面",
    "album-folder": "专辑目录图",
    matched: "已匹配封面",
    none: "纯色占位",
  };
  const lMap: Record<string, string> = {
    manual: "手动歌词",
    companion: "同名歌词",
    embedded: "内嵌歌词",
    matched: "已匹配歌词",
    none: track.instrumental ? "纯音乐" : "暂无歌词",
  };
  const cLabel = cMap[track.coverSource || "none"] || "纯色占位";
  const lLabel = lMap[track.lyricSource || "none"] || (track.instrumental ? "纯音乐" : "暂无歌词");
  return `${cLabel} · ${lLabel}`;
}

/* ==================== Crisp Icons & High-Craft SVG Vinyl ==================== */

const ICO_BACK = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M9.75 3.5L5.25 8l4.5 4.5"/></svg>`;
const ICO_FOLDER = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6.5A2.5 2.5 0 0 1 5.5 4H9l2 2.5h7.5A2.5 2.5 0 0 1 21 9v8.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/></svg>`;
const ICO_NOTE = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`;
const ICO_SCAN = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>`;
const ICO_PLAY = `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M8.5 5.4v13.2L19.1 12z"/></svg>`;
const ICO_PAUSE = `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><rect x="6.8" y="5.4" width="3.7" height="13.2" rx="1.1"/><rect x="13.5" y="5.4" width="3.7" height="13.2" rx="1.1"/></svg>`;
const ICO_WALL = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="7" height="7" rx="1.6"/><rect x="14" y="4" width="7" height="7" rx="1.6"/><rect x="3" y="13" width="7" height="7" rx="1.6"/><rect x="14" y="13" width="7" height="7" rx="1.6"/></svg>`;
const ICO_MATCH = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>`;
const ICO_REMOVE = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M7 7l10 10M17 7L7 17"/></svg>`;
const ICO_PLUS = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`;

/**
 * 精雕双层 SVG 实体黑胶：
 * - 旋转层 (.lv-disc-rotor)：深曜石盘体 + 14 道精细音轨微纹 + 死蜡区 + 同步专辑封面中心圆标 + 金属中轴孔
 * - 空间固定高光层 (.lv-disc-sheen)：不随唱片旋转的双锥丝绸反光与机械外倒角亮边，还原真实顶灯光感
 */
const VINYL_ROTOR_SVG = `
<svg class="lv-disc-rotor-svg" viewBox="0 0 220 220" aria-hidden="true">
  <defs>
    <radialGradient id="lv-vinyl-body" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#0b0d12"/>
      <stop offset="32%" stop-color="#131720"/>
      <stop offset="62%" stop-color="#0d1118"/>
      <stop offset="88%" stop-color="#181e28"/>
      <stop offset="96%" stop-color="#0a0d12"/>
      <stop offset="100%" stop-color="#2a3340"/>
    </radialGradient>
    <clipPath id="lv-label-clip">
      <circle cx="110" cy="110" r="35"/>
    </clipPath>
    <radialGradient id="lv-spindle-ring" cx="35%" cy="30%" r="70%">
      <stop offset="0%" stop-color="#eef3fa"/>
      <stop offset="55%" stop-color="#8b97a8"/>
      <stop offset="100%" stop-color="#3c4450"/>
    </radialGradient>
  </defs>
  <circle cx="110" cy="110" r="108" fill="url(#lv-vinyl-body)" stroke="rgba(230,240,255,0.22)" stroke-width="1.2"/>
  <circle cx="110" cy="110" r="103" fill="none" stroke="rgba(255,255,255,0.06)" stroke-width="0.9"/>
  <circle cx="110" cy="110" r="97.5" fill="none" stroke="rgba(255,255,255,0.09)" stroke-width="0.7"/>
  <circle cx="110" cy="110" r="92.5" fill="none" stroke="rgba(255,255,255,0.055)" stroke-width="0.65"/>
  <circle cx="110" cy="110" r="87" fill="none" stroke="rgba(255,255,255,0.095)" stroke-width="0.75"/>
  <circle cx="110" cy="110" r="81.5" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="0.65"/>
  <circle cx="110" cy="110" r="76" fill="none" stroke="rgba(255,255,255,0.09)" stroke-width="0.75"/>
  <circle cx="110" cy="110" r="70.5" fill="none" stroke="rgba(255,255,255,0.055)" stroke-width="0.65"/>
  <circle cx="110" cy="110" r="65" fill="none" stroke="rgba(255,255,255,0.10)" stroke-width="0.8"/>
  <circle cx="110" cy="110" r="59.5" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="0.65"/>
  <circle cx="110" cy="110" r="54" fill="none" stroke="rgba(255,255,255,0.085)" stroke-width="0.75"/>
  <circle cx="110" cy="110" r="48.5" fill="none" stroke="rgba(255,255,255,0.045)" stroke-width="0.65"/>
  <!-- 内圈留白死蜡槽（Run-out Groove） -->
  <circle cx="110" cy="110" r="43" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="0.9"/>
  <circle cx="110" cy="110" r="37.5" fill="none" stroke="rgba(0,0,0,0.65)" stroke-width="2.2"/>
  <!-- 中心彩印圆标（自动同步当前封套或主色） -->
  <circle class="lv-disc-label-bg" cx="110" cy="110" r="35" fill="var(--hero-accent, #76a897)"/>
  <image class="lv-disc-label-img" data-lv-disc-img x="75" y="75" width="70" height="70" preserveAspectRatio="xMidYMid slice" clip-path="url(#lv-label-clip)" href="" opacity="0"/>
  <circle cx="110" cy="110" r="35" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="1"/>
  <circle cx="110" cy="110" r="29" fill="none" stroke="rgba(0,0,0,0.24)" stroke-width="0.8"/>
  <!-- 金属中轴与空心孔 -->
  <circle cx="110" cy="110" r="9" fill="url(#lv-spindle-ring)"/>
  <circle cx="110" cy="110" r="5.2" fill="#0c1016"/>
</svg>`;

const VINYL_SHEEN_SVG = `
<svg class="lv-disc-sheen-svg" viewBox="0 0 220 220" aria-hidden="true">
  <defs>
    <linearGradient id="lv-sheen-a" x1="12%" y1="8%" x2="88%" y2="92%">
      <stop offset="0%" stop-color="rgba(255,255,255,0.26)"/>
      <stop offset="22%" stop-color="rgba(255,255,255,0.03)"/>
      <stop offset="50%" stop-color="rgba(255,255,255,0)"/>
      <stop offset="78%" stop-color="rgba(255,255,255,0.03)"/>
      <stop offset="100%" stop-color="rgba(255,255,255,0.19)"/>
    </linearGradient>
    <linearGradient id="lv-sheen-b" x1="88%" y1="16%" x2="12%" y2="84%">
      <stop offset="0%" stop-color="rgba(215,232,255,0.14)"/>
      <stop offset="30%" stop-color="rgba(215,232,255,0)"/>
      <stop offset="70%" stop-color="rgba(215,232,255,0)"/>
      <stop offset="100%" stop-color="rgba(255,236,210,0.12)"/>
    </linearGradient>
  </defs>
  <circle cx="110" cy="110" r="107" fill="url(#lv-sheen-a)"/>
  <circle cx="110" cy="110" r="107" fill="url(#lv-sheen-b)"/>
  <circle cx="110" cy="110" r="107.4" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="0.9"/>
</svg>`;

/* ==================== 1. Full-Bleed Airy Listening Room & FLIP Sleeve Flight ==================== */

let vaultEl: HTMLElement | null = null;
let vaultOpen = false;
let vaultBusy = false;
let activeFolderFilter = "__all__";
let losslessOnly = false;
let searchQuery = "";
let importMenuOpen = false;
let freshImportIds = new Set<number>();

// Persistent hero stage state (ZERO innerHTML wipe on play/pause!)
let heroRenderedTrackId: number | null = null;
let heroRenderedCoverUrl = "";
let heroMountedPopulated = false;
let lastObservedPlayingId: number | null = null;
let liveLyricTrackId: number | null = null;
let liveLyricText = "";

// Active Inverse GPU FLIP Sleeve Flight handle
let activeFlightEl: HTMLElement | null = null;
let activeFlightAnim: Animation | null = null;
let activeFlightGhostEl: HTMLElement | null = null;
let activeFlightGhostAnim: Animation | null = null;
let activeFlightMidTimer: number | null = null;
let activeFlightVinylTimer: number | null = null;
let flightInProgress = false;

export function isLocalVaultOpen(): boolean {
  return vaultOpen;
}

function getFilteredTracks(): LocalTrackMeta[] {
  const q = searchQuery.trim().toLowerCase();
  const folders = latestState.folders;
  return latestState.tracks.filter((t) => {
    if (activeFolderFilter === "__single__") {
      if (folders.some((f) => trackBelongsToFolder(t, f))) return false;
    } else if (activeFolderFilter !== "__all__") {
      if (!trackBelongsToFolder(t, activeFolderFilter)) return false;
    }
    if (losslessOnly && !isLosslessMeta(t)) return false;
    if (q) {
      const hay = `${t.name} ${t.artist} ${t.album} ${t.format} ${t.fileName}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function resolveHeroTrack(filtered: LocalTrackMeta[]): LocalTrackMeta | null {
  const playingId = callbacksRef?.getCurrentPlayingId?.() ?? null;
  if (playingId && isLocalTrackId(playingId)) {
    const cur = localTrackMap.get(playingId);
    if (cur) return cur;
  }
  if (heroRenderedTrackId !== null) {
    const keep = filtered.find((t) => t.id === heroRenderedTrackId) ?? localTrackMap.get(heroRenderedTrackId);
    if (keep) return keep;
  }
  return filtered.find((t) => !t.missing) ?? filtered[0] ?? latestState.tracks[0] ?? null;
}

function buildPosterArtMarkup(track: LocalTrackMeta, compact = false): string {
  if (track.coverUrl) {
    return `<img class="${compact ? "lv-row-img" : "lv-sleeve-img"}" src="${escHtml(track.coverUrl)}" alt="" draggable="false" />`;
  }
  const sw = swatchOf(track);
  const glyph = escHtml((track.name || "♪").trim().slice(0, 1));
  const sr = fmtSampleRate(track.sampleRate);
  if (compact) {
    return `
      <span class="lv-mini-poster" style="--p-d1:${sw.darkPair[0]};--p-d2:${sw.darkPair[1]};--p-l1:${sw.lightPair[0]};--p-l2:${sw.lightPair[1]};">
        <span>${glyph}</span>
      </span>
    `;
  }
  return `
    <div class="lv-poster" style="--p-d1:${sw.darkPair[0]};--p-d2:${sw.darkPair[1]};--p-l1:${sw.lightPair[0]};--p-l2:${sw.lightPair[1]};">
      <span class="lv-poster-watermark" aria-hidden="true">${glyph}</span>
      <div class="lv-poster-top">
        <span>${escHtml(track.format || "AUDIO")}${sr ? ` · ${escHtml(sr)}` : ""}</span>
      </div>
      <div class="lv-poster-bottom">
        <div class="lv-poster-title">${escHtml(track.name)}</div>
        <div class="lv-poster-artist">${escHtml(track.artist || "未知歌手")}</div>
      </div>
    </div>
  `;
}

function cancelActiveSleeveFlight() {
  if (activeFlightMidTimer !== null) {
    window.clearTimeout(activeFlightMidTimer);
    activeFlightMidTimer = null;
  }
  if (activeFlightVinylTimer !== null) {
    window.clearTimeout(activeFlightVinylTimer);
    activeFlightVinylTimer = null;
  }
  if (activeFlightAnim) {
    try {
      activeFlightAnim.cancel();
    } catch {
      /* ignore */
    }
    activeFlightAnim = null;
  }
  if (activeFlightGhostAnim) {
    try {
      activeFlightGhostAnim.cancel();
    } catch {
      /* ignore */
    }
    activeFlightGhostAnim = null;
  }
  if (activeFlightEl) {
    activeFlightEl.remove();
    activeFlightEl = null;
  }
  if (activeFlightGhostEl) {
    activeFlightGhostEl.remove();
    activeFlightGhostEl = null;
  }
  flightInProgress = false;
  const sleeve = vaultEl?.querySelector<HTMLElement>("[data-lv-hero-sleeve]");
  if (sleeve) {
    sleeve.style.opacity = "";
    sleeve.classList.remove("is-receding");
  }
  const playBtn = vaultEl?.querySelector<HTMLElement>("[data-lv-hero-play]");
  if (playBtn) playBtn.classList.remove("is-flight-hidden");
}

function ensurePersistentHeroScaffold(heroHost: HTMLElement) {
  if (heroMountedPopulated && heroHost.querySelector("[data-lv-hero-inner]")) return;
  heroHost.innerHTML = `
    <div class="lv-hero-inner" data-lv-hero-inner>
      <div class="lv-sleeve-wrap" data-lv-sleeve-wrap>
        <div class="lv-sleeve-aura" aria-hidden="true"></div>
        <div class="lv-disc" data-lv-disc aria-hidden="true">
          <div class="lv-disc-rotor">${VINYL_ROTOR_SVG}</div>
          <div class="lv-disc-sheen">${VINYL_SHEEN_SVG}</div>
        </div>
        <div class="lv-sleeve" data-lv-hero-sleeve role="button" tabindex="0" aria-label="播放或暂停当前曲目">
          <div class="lv-sleeve-art" data-lv-hero-art></div>
          <button type="button" class="lv-hero-play-btn" data-lv-hero-play aria-label="播放" title="播放">
            <span class="lv-play-ico lv-play-ico--play" aria-hidden="true">${ICO_PLAY}</span>
            <span class="lv-play-ico lv-play-ico--pause" aria-hidden="true">${ICO_PAUSE}</span>
          </button>
        </div>
      </div>

      <div class="lv-hero-copy" data-lv-hero-copy>
        <h2 class="lv-hero-title" data-lv-hero-title></h2>
        <div class="lv-hero-sub" data-lv-hero-sub></div>
        <div class="lv-hero-lyric" data-lv-hero-lyric aria-live="polite"></div>
        <div class="lv-hero-tags">
          <span class="lv-grade" data-lv-hero-grade></span>
          <span class="lv-prov-label" data-lv-hero-prov></span>
          <button type="button" class="lv-link-btn" data-lv-rematch="">词图 ↗</button>
        </div>
      </div>
    </div>
  `;
  heroMountedPopulated = true;
}

function patchHeroDomInPlace(
  track: LocalTrackMeta,
  opts: { isThisPlaying: boolean; delayVinyl?: boolean; animateCopy?: boolean },
) {
  if (!vaultEl) return;
  const heroHost = vaultEl.querySelector<HTMLElement>("[data-lv-hero]");
  const ambient = vaultEl.querySelector<HTMLElement>("[data-lv-ambient]");
  if (!heroHost) return;

  ensurePersistentHeroScaffold(heroHost);
  const inner = heroHost.querySelector<HTMLElement>("[data-lv-hero-inner]");
  const wrap = heroHost.querySelector<HTMLElement>("[data-lv-sleeve-wrap]");
  const sleeve = heroHost.querySelector<HTMLElement>("[data-lv-hero-sleeve]");
  const artHost = heroHost.querySelector<HTMLElement>("[data-lv-hero-art]");
  const playBtn = heroHost.querySelector<HTMLButtonElement>("[data-lv-hero-play]");
  const discImg = heroHost.querySelector<SVGImageElement>("[data-lv-disc-img]");
  const titleEl = heroHost.querySelector<HTMLElement>("[data-lv-hero-title]");
  const subEl = heroHost.querySelector<HTMLElement>("[data-lv-hero-sub]");
  const lyricEl = heroHost.querySelector<HTMLElement>("[data-lv-hero-lyric]");
  const gradeEl = heroHost.querySelector<HTMLElement>("[data-lv-hero-grade]");
  const provEl = heroHost.querySelector<HTMLElement>("[data-lv-hero-prov]");
  const rematchBtn = heroHost.querySelector<HTMLButtonElement>("[data-lv-rematch]");
  const copyEl = heroHost.querySelector<HTMLElement>("[data-lv-hero-copy]");

  const accent = accentOf(track);
  if (ambient) ambient.style.setProperty("--lv-accent", accent);
  if (inner) inner.style.setProperty("--hero-accent", accent);

  const trackChanged = heroRenderedTrackId !== track.id;
  const coverChanged = heroRenderedCoverUrl !== (track.coverUrl || "");
  if (trackChanged || coverChanged) {
    if (artHost) artHost.innerHTML = buildPosterArtMarkup(track, false);
    if (discImg) {
      if (track.coverUrl) {
        discImg.setAttribute("href", track.coverUrl);
        discImg.setAttribute("opacity", "1");
      } else {
        discImg.setAttribute("href", "");
        discImg.setAttribute("opacity", "0");
      }
    }
    heroRenderedTrackId = track.id;
    heroRenderedCoverUrl = track.coverUrl || "";
  }

  if (sleeve) {
    sleeve.dataset.lvHeroTrack = String(track.id);
    sleeve.classList.toggle("is-missing", Boolean(track.missing));
  }
  if (playBtn) {
    playBtn.dataset.lvHeroPlay = String(track.id);
    playBtn.classList.toggle("is-playing", opts.isThisPlaying);
    playBtn.title = opts.isThisPlaying ? `暂停《${track.name}》` : `播放《${track.name}》`;
    playBtn.setAttribute("aria-label", opts.isThisPlaying ? "暂停" : "播放");
    playBtn.disabled = Boolean(track.missing);
  }

  if (titleEl) {
    titleEl.textContent = track.name;
    titleEl.title = track.name;
  }
  if (subEl) {
    const sub = `${track.artist || "未知歌手"}${track.album && track.album !== "本地曲库" ? ` · ${track.album}` : ""}`;
    subEl.textContent = sub;
    subEl.title = sub;
  }
  if (gradeEl) {
    const sr = fmtSampleRate(track.sampleRate);
    gradeEl.textContent = `${track.format || "AUDIO"}${sr ? ` · ${sr}Hz` : ""}`;
    gradeEl.className = `lv-grade ${formatGradeClass(track.format)}`;
  }
  if (provEl) {
    provEl.textContent = track.missing ? "文件已移动" : provenanceTextOf(track);
    provEl.classList.toggle("is-missing", Boolean(track.missing));
  }
  if (rematchBtn) {
    rematchBtn.dataset.lvRematch = String(track.id);
    rematchBtn.textContent = track.hasLyrics || track.hasCover ? "更换词图 ↗" : "匹配词图 ↗";
  }

  // 实时 1 行同步歌词（仅在有真实唱词且非纯音乐时柔和呈现；忽略标题兜底与占位点）
  if (lyricEl) {
    const playingId = callbacksRef?.getCurrentPlayingId?.() ?? null;
    const rawLine =
      playingId === track.id && track.hasLyrics && !track.instrumental
        ? liveLyricTrackId === track.id && liveLyricText
          ? liveLyricText
          : callbacksRef?.getActiveLyricLine?.() || ""
        : "";
    const trimmed = rawLine.trim();
    const valid =
      Boolean(trimmed) &&
      trimmed !== track.name &&
      !/^[·.\s…]+$/.test(trimmed) &&
      !/^纯音乐/.test(trimmed);
    const nextText = valid ? trimmed : "";
    if (lyricEl.textContent !== nextText) {
      lyricEl.textContent = nextText;
    }
    lyricEl.classList.toggle("is-visible", Boolean(nextText));
  }

  if (opts.animateCopy && copyEl) {
    copyEl.classList.remove("is-entering");
    void copyEl.offsetWidth;
    copyEl.classList.add("is-entering");
  }

  // 关键：绝不重建 .lv-disc，仅就地切换 .is-playing 类，保证 560ms 丝滑滑出与原地停转收回！
  if (wrap) {
    if (opts.delayVinyl && opts.isThisPlaying) {
      wrap.classList.remove("is-playing");
      if (activeFlightVinylTimer !== null) window.clearTimeout(activeFlightVinylTimer);
      activeFlightVinylTimer = window.setTimeout(() => {
        activeFlightVinylTimer = null;
        const stillPlaying =
          callbacksRef?.getCurrentPlayingId?.() === track.id && Boolean(callbacksRef?.isCurrentlyPlaying?.());
        if (stillPlaying && heroRenderedTrackId === track.id) {
          wrap.classList.add("is-playing");
        }
      }, 65);
    } else if (!flightInProgress) {
      wrap.classList.toggle("is-playing", opts.isThisPlaying);
    }
  }
}

/**
 * 招牌左右物理动效联动：Inverse GPU FLIP 实体封套跨屏飞跃上盘
 * - 原生 256×256 高清图层以 scale(0.19 → 1) 反向起飞，全程 100% 锐利不糊、纯 GPU 合成零重排；
 * - 旧黑胶先收回封套，新封套沿极克制微弧 (-22px) 丝滑飞入左槽，零像素错位交棒后黑胶优雅探出起转。
 */
function launchSleeveFlight(sourceSleeveEl: HTMLElement | null, track: LocalTrackMeta, willPlay: boolean) {
  if (!vaultEl) return;
  cancelActiveSleeveFlight();

  const heroHost = vaultEl.querySelector<HTMLElement>("[data-lv-hero]");
  if (!heroHost) return;
  ensurePersistentHeroScaffold(heroHost);

  const destSleeve = heroHost.querySelector<HTMLElement>("[data-lv-hero-sleeve]");
  const wrap = heroHost.querySelector<HTMLElement>("[data-lv-sleeve-wrap]");
  const artHost = heroHost.querySelector<HTMLElement>("[data-lv-hero-art]");
  const playBtn = heroHost.querySelector<HTMLElement>("[data-lv-hero-play]");
  if (!destSleeve || !wrap) {
    patchHeroDomInPlace(track, { isThisPlaying: willPlay, animateCopy: true });
    return;
  }

  // 1) 旧黑胶先平滑收回封套，保留旧封面作为底层水墨淡退幽灵层（彻底消除左侧 1 帧空洞）
  wrap.classList.remove("is-playing");
  const prevArtHtml = heroRenderedTrackId !== null && heroRenderedTrackId !== track.id ? artHost?.innerHTML || "" : "";

  const toRect = destSleeve.getBoundingClientRect();
  const fromRect = sourceSleeveEl ? sourceSleeveEl.getBoundingClientRect() : null;
  const deckCol = vaultEl.querySelector<HTMLElement>(".lv-deck-col");
  const deckRect = deckCol?.getBoundingClientRect();

  // 检查起点是否在可视区内；若目标行滚出了视口，优雅退化为从右侧边缘轻盈滑入
  const validSource =
    fromRect &&
    fromRect.width > 12 &&
    fromRect.height > 12 &&
    (!deckRect || (fromRect.bottom > deckRect.top - 24 && fromRect.top < deckRect.bottom + 24));

  if (!toRect.width || !toRect.height) {
    patchHeroDomInPlace(track, { isThisPlaying: willPlay, animateCopy: true });
    return;
  }

  flightInProgress = true;
  if (playBtn) playBtn.classList.add("is-flight-hidden");

  // 底层放置旧封面幽灵层：以 240ms 纯 GPU 柔和微缩淡隐，新封套从上方飞越覆合
  if (prevArtHtml) {
    const ghost = document.createElement("div");
    ghost.className = "lv-sleeve-ghost";
    ghost.innerHTML = prevArtHtml;
    wrap.appendChild(ghost);
    activeFlightGhostEl = ghost;
    activeFlightGhostAnim = ghost.animate(
      [
        { transform: "translate3d(0, 0, 0) scale(1)", opacity: 1 },
        { transform: "translate3d(0, 2px, 0) scale(0.95)", opacity: 0 },
      ],
      { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" },
    );
    activeFlightGhostAnim.onfinish = () => {
      if (activeFlightGhostEl === ghost) {
        ghost.remove();
        activeFlightGhostEl = null;
        activeFlightGhostAnim = null;
      }
    };
  }

  // 在底层先把目标封套图片换好但隐身（旧幽灵层承接视觉连续性），避免双影
  if (artHost) artHost.innerHTML = buildPosterArtMarkup(track, false);
  const discImg = heroHost.querySelector<SVGImageElement>("[data-lv-disc-img]");
  if (discImg) {
    if (track.coverUrl) {
      discImg.setAttribute("href", track.coverUrl);
      discImg.setAttribute("opacity", "1");
    } else {
      discImg.setAttribute("href", "");
      discImg.setAttribute("opacity", "0");
    }
  }
  heroRenderedTrackId = track.id;
  heroRenderedCoverUrl = track.coverUrl || "";
  destSleeve.style.opacity = "0";

  // 构造原生目标尺寸 (256px) 的高清纯 GPU 飞行封套层（锁死 border-radius 与静态投影，零 CPU 重绘）
  const flyer = document.createElement("div");
  flyer.className = "lv-flight-sleeve";
  flyer.style.left = `${toRect.left}px`;
  flyer.style.top = `${toRect.top}px`;
  flyer.style.width = `${toRect.width}px`;
  flyer.style.height = `${toRect.height}px`;
  flyer.innerHTML = buildPosterArtMarkup(track, false);
  document.body.appendChild(flyer);
  activeFlightEl = flyer;

  let dx = 160;
  let dy = 10;
  let scale0 = 0.62;
  let arcLift = -10;

  if (validSource && fromRect) {
    dx = fromRect.left + fromRect.width / 2 - (toRect.left + toRect.width / 2);
    dy = fromRect.top + fromRect.height / 2 - (toRect.top + toRect.height / 2);
    scale0 = Math.max(0.16, Math.min(0.86, fromRect.width / toRect.width));
    arcLift = -16;
  }

  // 16 采样点连续平滑二次贝塞尔轨迹（easeOutQuint + sin(πp) 柔和微弧，纯 transform + opacity 合成）
  const STEPS = 16;
  const keyframes: Keyframe[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    const p = 1 - Math.pow(1 - t, 5);
    const x = dx * (1 - p);
    const y = dy * (1 - p) + Math.sin(Math.PI * p) * arcLift;
    const sc = scale0 + (1 - scale0) * p;
    const op = t < 0.14 ? 0.88 + 0.12 * (t / 0.14) : 1;
    keyframes.push({
      transform: `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${sc.toFixed(4)})`,
      opacity: Number(op.toFixed(3)),
      offset: t,
    });
  }

  const duration = validSource ? 420 : 300;
  const anim = flyer.animate(keyframes, {
    duration,
    easing: "linear",
    fill: "forwards",
  });
  activeFlightAnim = anim;

  // 多阶段交叠：飞行至 45% 时提前平滑切换氛围光与歌名/歌词文案，消除落位后迟滞感
  let midSwapped = false;
  activeFlightMidTimer = window.setTimeout(() => {
    activeFlightMidTimer = null;
    if (activeFlightEl !== flyer) return;
    midSwapped = true;
    patchHeroDomInPlace(track, { isThisPlaying: false, animateCopy: true });
  }, Math.round(duration * 0.45));

  const completeHandoff = () => {
    if (activeFlightEl !== flyer) return;
    if (activeFlightMidTimer !== null) {
      window.clearTimeout(activeFlightMidTimer);
      activeFlightMidTimer = null;
    }
    flightInProgress = false;
    activeFlightAnim = null;
    activeFlightEl = null;
    if (activeFlightGhostEl) {
      activeFlightGhostEl.remove();
      activeFlightGhostEl = null;
      activeFlightGhostAnim = null;
    }
    // 同帧无像素差交棒：恢复主封套可见，移除飞行层，右下角播放键轻柔淡入
    destSleeve.style.opacity = "";
    flyer.remove();
    const isNowPlaying =
      willPlay &&
      (callbacksRef?.getCurrentPlayingId?.() === track.id || callbacksRef?.isCurrentlyPlaying?.() !== false);
    patchHeroDomInPlace(track, {
      isThisPlaying: isNowPlaying,
      delayVinyl: isNowPlaying,
      animateCopy: !midSwapped,
    });
    if (playBtn) {
      window.requestAnimationFrame(() => playBtn.classList.remove("is-flight-hidden"));
    }
  };

  anim.onfinish = completeHandoff;
  anim.oncancel = () => {
    if (activeFlightEl === flyer) {
      flyer.remove();
      activeFlightEl = null;
      flightInProgress = false;
      destSleeve.style.opacity = "";
      if (playBtn) playBtn.classList.remove("is-flight-hidden");
    }
  };
}

function updateHeroStage(filtered: LocalTrackMeta[], opts: { triggerFlightFromId?: number | null } = {}) {
  if (!vaultEl) return;
  const heroHost = vaultEl.querySelector<HTMLElement>("[data-lv-hero]");
  const ambient = vaultEl.querySelector<HTMLElement>("[data-lv-ambient]");
  if (!heroHost) return;

  const track = resolveHeroTrack(filtered);
  if (!track) {
    cancelActiveSleeveFlight();
    heroMountedPopulated = false;
    heroRenderedTrackId = null;
    heroRenderedCoverUrl = "";
    if (ambient) ambient.style.setProperty("--lv-accent", "#76a897");
    heroHost.innerHTML = `
      <div class="lv-hero-empty">
        <div class="lv-sleeve-wrap">
          <div class="lv-sleeve lv-sleeve--blank">
            <div class="lv-poster lv-poster--empty">
              <div class="lv-poster-top"><span>LOCAL</span></div>
              <div class="lv-poster-bottom">
                <div class="lv-poster-title">本地无损曲库</div>
                <div class="lv-poster-artist">拖入文件夹或音频即刻收录</div>
              </div>
            </div>
          </div>
        </div>
        <div class="lv-hero-copy">
          <h2 class="lv-hero-title">尚未导入曲目</h2>
          <div class="lv-hero-sub">支持 FLAC · WAV · MP3 · M4A · OGG · OPUS</div>
        </div>
      </div>
    `;
    return;
  }

  const playingId = callbacksRef?.getCurrentPlayingId?.() ?? null;
  const isPlaying = Boolean(callbacksRef?.isCurrentlyPlaying?.());
  const isThisPlaying = playingId === track.id && isPlaying;

  if (opts.triggerFlightFromId && opts.triggerFlightFromId === track.id && heroRenderedTrackId !== track.id) {
    const srcEl = vaultEl.querySelector<HTMLElement>(`[data-lv-row-id="${track.id}"] .lv-row-sleeve`);
    launchSleeveFlight(srcEl, track, isThisPlaying || playingId === track.id);
    return;
  }

  if (flightInProgress) return;
  patchHeroDomInPlace(track, { isThisPlaying });
}

function setImportMenuOpen(open: boolean) {
  importMenuOpen = open;
  if (!vaultEl) return;
  const menu = vaultEl.querySelector<HTMLElement>("[data-lv-import-menu]");
  const trigger = vaultEl.querySelector<HTMLElement>("[data-lv-import-toggle]");
  if (menu) {
    menu.classList.toggle("is-open", open);
    menu.setAttribute("aria-hidden", String(!open));
  }
  if (trigger) trigger.setAttribute("aria-expanded", String(open));
}

function buildTrackRowHtml(
  t: LocalTrackMeta,
  idx: number,
  playingId: number | null,
  isPlaying: boolean,
): string {
  const isCur = playingId === t.id;
  const isCurPlaying = isCur && isPlaying;
  const accent = accentOf(t);
  const gradeCls = formatGradeClass(t.format);
  const entering = freshImportIds.has(t.id);
  const delayStyle = entering ? `--enter-delay: ${Math.min(idx, 16) * 18}ms;` : "";
  const subText = `${t.artist || "未知歌手"}${t.album && t.album !== "本地曲库" ? ` · ${t.album}` : ""}`;

  return `
    <div class="lv-row${isCur ? " is-current" : ""}${isCurPlaying ? " is-playing" : ""}${t.missing ? " is-missing" : ""}${entering ? " is-entering" : ""}"
         data-lv-row-id="${t.id}"
         style="--row-accent: ${accent}; ${delayStyle}">
      <button type="button" class="lv-row-main" data-lv-play="${t.id}" ${t.missing ? `title="原路径文件已移动：${escHtml(t.filePath)}"` : ""}>
        <span class="lv-row-art-wrap">
          <span class="lv-row-disc-peek" aria-hidden="true"></span>
          <span class="lv-row-sleeve">
            ${buildPosterArtMarkup(t, true)}
            <span class="lv-row-play-badge" aria-hidden="true">${
              isCurPlaying ? `<span class="lv-eq-bars"><i></i><i></i><i></i></span>` : ICO_PLAY
            }</span>
          </span>
        </span>
        <span class="lv-row-text">
          <span class="lv-row-title-line">
            <span class="lv-row-title">${escHtml(t.name)}</span>
            ${t.missing ? `<span class="lv-missing-pill">路径已变更</span>` : ""}
          </span>
          <span class="lv-row-sub">${escHtml(subText)}</span>
        </span>
        <span class="lv-row-meta">
          <span class="lv-grade ${gradeCls}">${escHtml(t.format || "AUDIO")}</span>
          <span class="lv-row-dur">${fmtDur(t.duration)}</span>
        </span>
      </button>
      <span class="lv-row-acts">
        <button type="button" class="lv-row-act-btn" data-lv-rematch="${t.id}" title="匹配或更换词图" aria-label="匹配词图">${ICO_MATCH}</button>
        <button type="button" class="lv-row-act-btn" data-lv-reveal="${t.id}" title="在文件夹中显示" aria-label="在文件夹中显示">${ICO_FOLDER}</button>
        <button type="button" class="lv-row-act-btn is-danger" data-lv-remove="${t.id}" title="从本地曲库移出" aria-label="移出">${ICO_REMOVE}</button>
      </span>
    </div>
  `;
}

function renderVault() {
  if (!vaultEl) return;
  const st = latestState;

  if (
    activeFolderFilter !== "__all__" &&
    activeFolderFilter !== "__single__" &&
    !st.folders.includes(activeFolderFilter)
  ) {
    activeFolderFilter = "__all__";
  }

  const filtered = getFilteredTracks();
  const totalCount = st.total;
  const shownCount = filtered.length;
  const missingCount = st.missingCount ?? st.tracks.filter((t) => t.missing).length;

  // Time-aware quiet header (e.g., 深夜私藏 · 6 首)
  const headingEl = vaultEl.querySelector<HTMLElement>("[data-lv-heading]");
  if (headingEl) {
    headingEl.innerHTML =
      `<span>${timeAwareHeaderLabel()}</span>` +
      (totalCount > 0 ? `<span class="lv-heading-sep">·</span><span class="lv-heading-count">${totalCount} 首</span>` : "");
  }

  // Missing-file soft banner (only appears when files were moved/renamed outside watched dirs)
  const missingBanner = vaultEl.querySelector<HTMLElement>("[data-lv-missing-banner]");
  if (missingBanner) {
    if (missingCount > 0) {
      missingBanner.hidden = false;
      missingBanner.innerHTML = `
        <span class="lv-missing-msg">有 <strong>${missingCount}</strong> 首本地文件已移动或改名（词图缓存已为你保留）</span>
        <span class="lv-missing-acts">
          <button type="button" class="lv-btn lv-btn-accent lv-btn-xs" data-lv-relocate>重新定位文件夹</button>
          <button type="button" class="lv-btn lv-btn-xs" data-lv-prune-missing>清理失效项</button>
        </span>
      `;
    } else {
      missingBanner.hidden = true;
      missingBanner.innerHTML = "";
    }
  }

  const playableFiltered = filtered.filter((t) => !t.missing);
  const playAllBtn = vaultEl.querySelector<HTMLButtonElement>("[data-lv-play-all]");
  const toWallBtn = vaultEl.querySelector<HTMLButtonElement>("[data-lv-to-wall]");
  const playingId = callbacksRef?.getCurrentPlayingId?.() ?? null;
  const isPlaying = Boolean(callbacksRef?.isCurrentlyPlaying?.());
  const isPlayingLocalHere = Boolean(playingId && isLocalTrackId(playingId) && isPlaying);
  if (playAllBtn) {
    playAllBtn.disabled = playableFiltered.length === 0 || vaultBusy;
    playAllBtn.innerHTML = isPlayingLocalHere ? `${ICO_PAUSE}<span>暂停播放</span>` : `${ICO_PLAY}<span>播放全部</span>`;
  }
  if (toWallBtn) toWallBtn.disabled = playableFiltered.length === 0 || vaultBusy;

  // Persistent Hero Stage (no innerHTML wipe!)
  updateHeroStage(filtered);

  // Top folder tabs
  const tabsHost = vaultEl.querySelector<HTMLElement>("[data-lv-folder-tabs]");
  if (tabsHost) {
    const tabs: string[] = [
      `<button type="button" class="lv-tab${activeFolderFilter === "__all__" ? " is-active" : ""}" data-lv-folder="__all__">全部<span>${totalCount}</span></button>`,
    ];
    for (const folder of st.folders) {
      const cnt = st.tracks.filter((t) => trackBelongsToFolder(t, folder)).length;
      const act = activeFolderFilter === folder;
      tabs.push(
        `<div class="lv-tab-wrap${act ? " is-active" : ""}">` +
          `<button type="button" class="lv-tab${act ? " is-active" : ""}" data-lv-folder="${escHtml(folder)}" title="${escHtml(folder)}">${escHtml(basenameOf(folder))}<span>${cnt}</span></button>` +
          `<button type="button" class="lv-tab-rm" data-lv-rm-folder="${escHtml(folder)}" title="移除该文件夹" aria-label="移除该文件夹">×</button>` +
          `</div>`,
      );
    }
    const orphanCount = st.tracks.filter((t) => !st.folders.some((f) => trackBelongsToFolder(t, f))).length;
    if (orphanCount > 0 && st.folders.length > 0) {
      tabs.push(
        `<button type="button" class="lv-tab${activeFolderFilter === "__single__" ? " is-active" : ""}" data-lv-folder="__single__">单曲<span>${orphanCount}</span></button>`,
      );
    }
    tabsHost.innerHTML = tabs.join("");
  }

  const losslessToggle = vaultEl.querySelector<HTMLButtonElement>("[data-lv-lossless-toggle]");
  if (losslessToggle) {
    losslessToggle.classList.toggle("is-active", losslessOnly);
    losslessToggle.setAttribute("aria-pressed", String(losslessOnly));
  }

  // Right Airy Single-Column Breathing Tracklist
  const rackHost = vaultEl.querySelector<HTMLElement>("[data-lv-rack]");
  if (!rackHost) return;

  if (totalCount === 0) {
    rackHost.innerHTML = `
      <div class="lv-empty-stage">
        <div class="lv-empty-heading">把音乐文件夹或音频文件拖入窗口</div>
        <div class="lv-empty-formats">FLAC · WAV · MP3 · M4A · AAC · OGG · OPUS</div>
        <div class="lv-empty-ctas">
          <button type="button" class="lv-btn lv-btn-accent" data-lv-io="pick-folders">${ICO_FOLDER}<span>添加文件夹</span></button>
          <button type="button" class="lv-btn" data-lv-io="pick-files">${ICO_NOTE}<span>导入音频</span></button>
        </div>
      </div>
    `;
    return;
  }

  if (shownCount === 0) {
    rackHost.innerHTML = `
      <div class="lv-empty-filter">
        <div>当前筛选条件下没有匹配的本地曲目</div>
        <button type="button" class="lv-btn" data-lv-clear-filter>查看全部 ${totalCount} 首</button>
      </div>
    `;
    return;
  }

  rackHost.innerHTML = `<div class="lv-track-list">${filtered
    .map((t, i) => buildTrackRowHtml(t, i, playingId, isPlaying))
    .join("")}</div>`;

  if (freshImportIds.size) {
    window.setTimeout(() => freshImportIds.clear(), 550);
  }
}

export function syncLocalVaultLyricLine(trackId: number | null, lineText: string) {
  liveLyricTrackId = trackId;
  liveLyricText = lineText || "";
  if (!vaultOpen || !vaultEl || !trackId || heroRenderedTrackId !== trackId) return;
  const track = localTrackMap.get(trackId);
  const lyricEl = vaultEl.querySelector<HTMLElement>("[data-lv-hero-lyric]");
  if (!lyricEl) return;
  const trimmed = track?.hasLyrics && !track?.instrumental ? (lineText || "").trim() : "";
  const valid =
    Boolean(trimmed) &&
    trimmed !== (track?.name || "") &&
    !/^[·.\s…]+$/.test(trimmed) &&
    !/^纯音乐/.test(trimmed);
  const nextText = valid ? trimmed : "";
  if (lyricEl.textContent !== nextText) {
    lyricEl.textContent = nextText;
  }
  lyricEl.classList.toggle("is-visible", Boolean(nextText));
}

export function refreshLocalVaultPlaybackState() {
  if (!vaultOpen || !vaultEl) return;
  const playingId = callbacksRef?.getCurrentPlayingId?.() ?? null;
  const isPlaying = Boolean(callbacksRef?.isCurrentlyPlaying?.());
  const switchedToAnotherLocal = Boolean(
    playingId && isLocalTrackId(playingId) && playingId !== lastObservedPlayingId,
  );
  if (playingId) lastObservedPlayingId = playingId;

  vaultEl.querySelectorAll<HTMLElement>(".lv-row").forEach((row) => {
    const id = Number(row.dataset.lvRowId || 0);
    const isCur = playingId === id;
    const isCurPlaying = isCur && isPlaying;
    row.classList.toggle("is-current", isCur);
    row.classList.toggle("is-playing", isCurPlaying);
    const badge = row.querySelector<HTMLElement>(".lv-row-play-badge");
    if (badge) {
      badge.innerHTML = isCurPlaying ? `<span class="lv-eq-bars"><i></i><i></i><i></i></span>` : ICO_PLAY;
    }
  });

  const playAllBtn = vaultEl.querySelector<HTMLButtonElement>("[data-lv-play-all]");
  if (playAllBtn && !playAllBtn.disabled) {
    const isPlayingLocalHere = Boolean(playingId && isLocalTrackId(playingId) && isPlaying);
    playAllBtn.innerHTML = isPlayingLocalHere ? `${ICO_PAUSE}<span>暂停播放</span>` : `${ICO_PLAY}<span>播放全部</span>`;
  }

  updateHeroStage(getFilteredTracks(), {
    triggerFlightFromId: switchedToAnotherLocal ? playingId : null,
  });
}

/** 供后台托盘休眠调用：清掉未打开状态的列表 DOM 与图片位图，节省内存 */
export function hibernateLocalVault() {
  cancelActiveSleeveFlight();
  if (vaultOpen) closeLocalVault(true);
  closeLocalRematchModal();
  if (vaultEl) {
    const rack = vaultEl.querySelector<HTMLElement>("[data-lv-rack]");
    const hero = vaultEl.querySelector<HTMLElement>("[data-lv-hero]");
    if (rack) rack.innerHTML = "";
    if (hero) hero.innerHTML = "";
  }
  if (rematchEl) {
    const list = rematchEl.querySelector<HTMLElement>("[data-rm-list]");
    if (list) list.innerHTML = "";
  }
  rematchCandidates = [];
  heroMountedPopulated = false;
  heroRenderedTrackId = null;
  heroRenderedCoverUrl = "";
}

function ensureVaultDom(): HTMLElement {
  if (vaultEl) return vaultEl;
  const el = document.createElement("section");
  el.id = "local-hub";
  el.className = "local-hub";
  el.setAttribute("aria-label", "本地曲库");
  el.setAttribute("aria-hidden", "true");
  el.hidden = true;

  el.innerHTML = `
    <div class="lv-ambient" data-lv-ambient aria-hidden="true"></div>

    <header class="lv-global-bar">
      <div class="lv-bar-left">
        <button type="button" class="lv-back-btn" data-lv-close title="返回 3D 磁带矩阵 (Esc)">${ICO_BACK}<span>返回</span></button>
        <div class="lv-heading" data-lv-heading></div>
      </div>
      <div class="lv-bar-right">
        <div class="lv-folder-tabs" data-lv-folder-tabs></div>
        <div class="lv-tools">
          <div class="lv-search-wrap">
            <span class="lv-search-ico" aria-hidden="true">${ICO_MATCH}</span>
            <input type="text" class="lv-search-input" data-lv-search placeholder="搜索曲目…" autocomplete="off" spellcheck="false" />
          </div>
          <button type="button" class="lv-chip-btn" data-lv-lossless-toggle aria-pressed="false" title="仅显示无损格式">无损</button>
          <div class="lv-import-anchor">
            <button type="button" class="lv-chip-btn lv-chip-btn--import" data-lv-import-toggle aria-haspopup="menu" aria-expanded="false">${ICO_PLUS}<span>导入</span></button>
            <div class="lv-import-menu" data-lv-import-menu role="menu" aria-hidden="true">
              <button type="button" class="lv-menu-item" role="menuitem" data-lv-io="pick-folders">${ICO_FOLDER}<span>添加文件夹</span></button>
              <button type="button" class="lv-menu-item" role="menuitem" data-lv-io="pick-files">${ICO_NOTE}<span>导入音频文件</span></button>
              <button type="button" class="lv-menu-item" role="menuitem" data-lv-io="rescan">${ICO_SCAN}<span>重新扫描曲库</span></button>
            </div>
          </div>
        </div>
      </div>
    </header>

    <div class="lv-missing-banner" data-lv-missing-banner hidden></div>

    <div class="lv-workspace">
      <aside class="lv-hero-col">
        <div class="lv-hero-slot" data-lv-hero></div>
        <div class="lv-hero-footer">
          <div class="lv-cta-pair">
            <button type="button" class="lv-btn lv-btn-accent" data-lv-play-all>${ICO_PLAY}<span>播放全部</span></button>
            <button type="button" class="lv-btn" data-lv-to-wall title="将当前本地曲目铺上主界面 3D 磁带矩阵">${ICO_WALL}<span>铺上 3D 墙</span></button>
          </div>
        </div>
      </aside>

      <div class="lv-deck-col">
        <div class="lv-rack-scroll" data-lv-rack></div>
      </div>
    </div>
  `;

  const searchInp = el.querySelector<HTMLInputElement>("[data-lv-search]");
  searchInp?.addEventListener("input", () => {
    searchQuery = searchInp.value || "";
    renderVault();
  });

  const handlePlayOrToggleTrack = (trackId: number, sourceSleeveEl: HTMLElement | null) => {
    const meta = localTrackMap.get(trackId);
    if (!meta) return;
    if (meta.missing) {
      callbacksRef?.onNotify("原路径文件已移动，请点击上方「重新定位文件夹」自动认回");
      return;
    }
    callbacksRef?.onTickSound?.();
    const playingId = callbacksRef?.getCurrentPlayingId?.() ?? null;
    if (playingId === trackId && callbacksRef?.onTogglePlayPause) {
      callbacksRef.onTogglePlayPause();
      refreshLocalVaultPlaybackState();
      return;
    }
    const playable = getFilteredTracks()
      .filter((t) => !t.missing)
      .map(localMetaToTrack);
    const track = playable.find((t) => t.id === trackId) ?? localMetaToTrack(meta);
    lastObservedPlayingId = track.id;
    if (heroRenderedTrackId !== track.id) {
      launchSleeveFlight(sourceSleeveEl, meta, true);
    }
    callbacksRef?.onPlayLocalTrack(track, playable.length ? playable : [track]);
    refreshLocalVaultPlaybackState();
  };

  el.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;

    if (importMenuOpen && !target.closest(".lv-import-anchor")) {
      setImportMenuOpen(false);
    }

    if (target.closest("[data-lv-import-toggle]")) {
      callbacksRef?.onTickSound?.();
      setImportMenuOpen(!importMenuOpen);
      return;
    }

    if (target.closest("[data-lv-close]")) {
      callbacksRef?.onTickSound?.();
      closeLocalVault();
      return;
    }

    if (target.closest("[data-lv-clear-filter]")) {
      activeFolderFilter = "__all__";
      losslessOnly = false;
      searchQuery = "";
      if (searchInp) searchInp.value = "";
      renderVault();
      return;
    }

    if (target.closest("[data-lv-lossless-toggle]")) {
      callbacksRef?.onTickSound?.();
      losslessOnly = !losslessOnly;
      renderVault();
      return;
    }

    if (target.closest("[data-lv-relocate]")) {
      const bridge = getBridge();
      if (!bridge?.pickRelocateFolder || vaultBusy) return;
      callbacksRef?.onTickSound?.();
      vaultBusy = true;
      renderVault();
      void bridge
        .pickRelocateFolder()
        .then((res) => {
          if (res.canceled) return;
          const st = syncLocalStateCache(res.state);
          callbacksRef?.onStateChanged(st);
          const relinked = Number(res.relinked || 0);
          const added = Number(res.added || 0);
          if (relinked > 0) {
            callbacksRef?.onNotify(`已按指纹自动认回 ${relinked} 首曲目，原词图完整保留`);
          } else if (added > 0) {
            callbacksRef?.onNotify(`已导入 ${added} 首曲目`);
          } else {
            callbacksRef?.onNotify("该文件夹中未找到匹配的失联音频");
          }
        })
        .finally(() => {
          vaultBusy = false;
          renderVault();
        });
      return;
    }

    if (target.closest("[data-lv-prune-missing]")) {
      const bridge = getBridge();
      if (!bridge?.pruneMissing || vaultBusy) return;
      callbacksRef?.onTickSound?.();
      vaultBusy = true;
      void bridge
        .pruneMissing()
        .then((res) => {
          const st = syncLocalStateCache(res.state);
          callbacksRef?.onStateChanged(st);
          callbacksRef?.onNotify(`已清理 ${res.pruned || 0} 条失效记录`);
        })
        .finally(() => {
          vaultBusy = false;
          renderVault();
        });
      return;
    }

    const rmFolderBtn = target.closest<HTMLElement>("[data-lv-rm-folder]");
    if (rmFolderBtn) {
      const folder = rmFolderBtn.dataset.lvRmFolder || "";
      const bridge = getBridge();
      if (!bridge || !folder || vaultBusy) return;
      callbacksRef?.onTickSound?.();
      vaultBusy = true;
      renderVault();
      void bridge
        .removeFolder(folder)
        .then((res) => {
          const st = syncLocalStateCache(res.state);
          callbacksRef?.onStateChanged(st);
          callbacksRef?.onNotify("已移除本地文件夹");
        })
        .finally(() => {
          vaultBusy = false;
          renderVault();
        });
      return;
    }

    const folderBtn = target.closest<HTMLElement>("[data-lv-folder]");
    if (folderBtn) {
      callbacksRef?.onTickSound?.();
      activeFolderFilter = folderBtn.dataset.lvFolder || "__all__";
      renderVault();
      return;
    }

    const ioBtn = target.closest<HTMLElement>("[data-lv-io]");
    if (ioBtn && !vaultBusy) {
      const act = ioBtn.dataset.lvIo;
      setImportMenuOpen(false);
      const bridge = getBridge();
      if (!bridge) {
        callbacksRef?.onNotify("本地曲库仅在桌面客户端中可用");
        return;
      }
      callbacksRef?.onTickSound?.();
      const prevIds = new Set(latestState.tracks.map((t) => t.id));
      vaultBusy = true;
      renderVault();
      const task =
        act === "pick-folders"
          ? bridge.pickFolders()
          : act === "pick-files"
            ? bridge.pickFiles()
            : bridge.rescan();
      void task
        .then((res) => {
          const st = syncLocalStateCache(res.state);
          if ("canceled" in res && res.canceled) return;
          freshImportIds = new Set(st.tracks.filter((t) => !prevIds.has(t.id)).map((t) => t.id));
          const added = Number(res.added || 0);
          const relinked = Number(res.relinked || 0);
          callbacksRef?.onStateChanged(st);
          enqueueBackgroundLocalSmartMatch(st.tracks.slice(0, 16).map((t) => t.id));
          if (relinked > 0) {
            callbacksRef?.onNotify(`已自动认回 ${relinked} 首移动曲目${added > 0 ? `，新增 ${added} 首` : ""}`);
          } else if (act === "rescan") {
            callbacksRef?.onNotify(`本地曲库扫描完成 · 共 ${st.total} 首`);
          } else if (added > 0) {
            callbacksRef?.onNotify(`已导入 ${added} 首本地曲目 · 共 ${st.total} 首`);
          } else {
            callbacksRef?.onNotify(`未发现新增音频 · 共 ${st.total} 首`);
          }
        })
        .finally(() => {
          vaultBusy = false;
          renderVault();
        });
      return;
    }

    if (target.closest("[data-lv-play-all]")) {
      const playingId = callbacksRef?.getCurrentPlayingId?.() ?? null;
      const isPlaying = Boolean(callbacksRef?.isCurrentlyPlaying?.());
      if (playingId && isLocalTrackId(playingId) && isPlaying && callbacksRef?.onTogglePlayPause) {
        callbacksRef.onTickSound?.();
        callbacksRef.onTogglePlayPause();
        refreshLocalVaultPlaybackState();
        return;
      }
      const playable = getFilteredTracks().filter((t) => !t.missing);
      if (!playable.length) return;
      const first = playable[0];
      const srcEl = el.querySelector<HTMLElement>(`[data-lv-row-id="${first.id}"] .lv-row-sleeve`);
      handlePlayOrToggleTrack(first.id, srcEl);
      return;
    }

    if (target.closest("[data-lv-to-wall]")) {
      const list = getFilteredTracks()
        .filter((t) => !t.missing)
        .map(localMetaToTrack);
      if (!list.length) return;
      callbacksRef?.onTickSound?.();
      closeLocalVault();
      callbacksRef?.onLoadToWall(list);
      return;
    }

    const rematchBtn = target.closest<HTMLElement>("[data-lv-rematch]");
    if (rematchBtn) {
      const id = Number(rematchBtn.dataset.lvRematch || 0);
      const m = localTrackMap.get(id);
      if (m) {
        callbacksRef?.onTickSound?.();
        openLocalRematchModal(localMetaToTrack(m));
      }
      return;
    }

    const revealBtn = target.closest<HTMLElement>("[data-lv-reveal]");
    if (revealBtn) {
      const id = Number(revealBtn.dataset.lvReveal || 0);
      if (id) void revealLocalTrackInFolder(id);
      return;
    }

    const removeBtn = target.closest<HTMLElement>("[data-lv-remove]");
    if (removeBtn) {
      const id = Number(removeBtn.dataset.lvRemove || 0);
      const m = localTrackMap.get(id);
      if (id && m) {
        callbacksRef?.onTickSound?.();
        void removeLocalTrackById(id).then(() => {
          callbacksRef?.onNotify(`已从本地曲库移出：《${m.name}》`);
        });
      }
      return;
    }

    const heroPlay = target.closest<HTMLElement>("[data-lv-hero-play]");
    if (heroPlay) {
      e.stopPropagation();
      const id = Number(heroPlay.dataset.lvHeroPlay || 0);
      if (id) handlePlayOrToggleTrack(id, null);
      return;
    }

    const heroSleeve = target.closest<HTMLElement>("[data-lv-hero-sleeve]");
    if (heroSleeve) {
      const id = Number(heroSleeve.dataset.lvHeroTrack || 0);
      if (id) handlePlayOrToggleTrack(id, null);
      return;
    }

    const playRow = target.closest<HTMLElement>("[data-lv-play]");
    if (playRow) {
      const id = Number(playRow.dataset.lvPlay || 0);
      const srcEl = playRow.querySelector<HTMLElement>(".lv-row-sleeve");
      if (id) handlePlayOrToggleTrack(id, srcEl);
    }
  });

  // 关键修复：挂载在 .desktop-win-controls 之前，确保右上角最小化/最大化/关闭永远位于最顶层且 100% 命中
  const winControls = document.querySelector(".desktop-win-controls");
  if (winControls && winControls.parentNode === document.body) {
    document.body.insertBefore(el, winControls);
  } else {
    document.body.appendChild(el);
  }
  vaultEl = el;
  return el;
}

export async function openLocalVault() {
  if (!isLocalLibrarySupported()) {
    callbacksRef?.onNotify("本地曲库仅在桌面客户端中可用");
    return;
  }
  callbacksRef?.onBeforeOpenVault?.();
  const el = ensureVaultDom();
  await refreshLocalLibraryState();
  setImportMenuOpen(false);
  if (!vaultOpen) {
    vaultOpen = true;
    el.hidden = false;
    document.body.classList.add("local-hub-open");
    renderVault();
    requestAnimationFrame(() => {
      el.classList.add("is-open");
      el.setAttribute("aria-hidden", "false");
    });
    callbacksRef?.onVaultOpenChange?.(true);
  } else {
    renderVault();
  }
  if (latestState.tracks.length) {
    enqueueBackgroundLocalSmartMatch(latestState.tracks.slice(0, 16).map((t) => t.id));
  }
}

export function closeLocalVault(silent = false) {
  if (!vaultOpen || !vaultEl) return;
  cancelActiveSleeveFlight();
  vaultOpen = false;
  setImportMenuOpen(false);
  closeLocalRematchModal();
  vaultEl.classList.remove("is-open");
  vaultEl.setAttribute("aria-hidden", "true");
  document.body.classList.remove("local-hub-open");
  const ref = vaultEl;
  window.setTimeout(() => {
    if (!vaultOpen && ref) ref.hidden = true;
  }, 220);
  if (!silent) callbacksRef?.onVaultOpenChange?.(false);
}

export function toggleLocalVault() {
  if (vaultOpen) closeLocalVault();
  else void openLocalVault();
}

export const openLocalManagerModal = openLocalVault;
export const closeLocalManagerModal = closeLocalVault;

/* ==================== 2. Right-Side Glass Rematch Drawer ==================== */

let rematchEl: HTMLElement | null = null;
let rematchTrackId = 0;
let rematchSearchToken = 0;
let rematchCandidates: LocalMatchCandidate[] = [];

export function isLocalRematchOpen(): boolean {
  return Boolean(rematchEl && rematchEl.classList.contains("is-open"));
}

export function closeLocalRematchModal() {
  if (!rematchEl) return;
  rematchEl.classList.remove("is-open");
  rematchEl.setAttribute("aria-hidden", "true");
}

function renderRematchList(state: "loading" | "ready", errorText = "") {
  if (!rematchEl) return;
  const list = rematchEl.querySelector<HTMLElement>("[data-rm-list]");
  if (!list) return;
  if (state === "loading") {
    list.innerHTML = `<div class="rm-state">正在检索网易云 · QQ · 酷狗词图候选…</div>`;
    return;
  }
  if (errorText) {
    list.innerHTML = `<div class="rm-state">${escHtml(errorText)}</div>`;
    return;
  }
  if (!rematchCandidates.length) {
    list.innerHTML = `<div class="rm-state">未找到匹配结果，可简化歌名或手动绑定本地词图</div>`;
    return;
  }
  list.innerHTML = rematchCandidates
    .map(
      (c, idx) => `
      <button type="button" class="rm-row" data-rm-pick="${idx}">
        <span class="rm-thumb">${
          c.coverUrl ? `<img src="${escHtml(c.coverUrl)}" alt="" loading="lazy" />` : `<span class="rm-thumb-ph">♪</span>`
        }</span>
        <span class="rm-meta">
          <span class="rm-name">${escHtml(c.name)}</span>
          <span class="rm-sub">${escHtml(c.artist)}${c.album ? ` · ${escHtml(c.album)}` : ""}</span>
        </span>
        <span class="rm-right">
          <span class="rm-plat rm-plat--${c.platform}">${escHtml(c.platformLabel)}</span>
          <span class="rm-dur">${c.score > 0 ? `${Math.round(c.score)}分 · ` : ""}${fmtDur(c.duration)}</span>
        </span>
      </button>
    `,
    )
    .join("");
}

async function runRematchSearch(query: string) {
  const token = ++rematchSearchToken;
  const local = localTrackMap.get(rematchTrackId);
  renderRematchList("loading");
  try {
    const hits = await searchLocalMatchCandidates(
      query,
      local
        ? {
            name: local.name,
            artist: local.artist,
            album: local.rawAlbum || local.album,
            duration: local.duration,
          }
        : undefined,
    );
    if (token !== rematchSearchToken) return;
    rematchCandidates = hits;
    renderRematchList("ready");
  } catch {
    if (token !== rematchSearchToken) return;
    rematchCandidates = [];
    renderRematchList("ready", "检索失败，请检查网络连接");
  }
}

function ensureRematchDrawer(): HTMLElement {
  if (rematchEl) return rematchEl;
  const wrap = document.createElement("div");
  wrap.className = "rm-drawer-shell";
  wrap.id = "local-rematch-modal";
  wrap.setAttribute("aria-hidden", "true");
  wrap.innerHTML = `
    <div class="rm-drawer-scrim" data-rm-close></div>
    <aside class="rm-drawer" role="dialog" aria-modal="false" aria-label="重新匹配词图">
      <header class="rm-head">
        <div class="rm-title-group">
          <strong>匹配词图</strong>
          <span class="rm-track-label" data-rm-track-label></span>
          <span class="rm-prov-line" data-rm-prov-line></span>
        </div>
        <button type="button" class="rm-close" data-rm-close aria-label="关闭" title="关闭">×</button>
      </header>
      <form class="rm-search-bar" data-rm-form>
        <input type="text" class="rm-input" data-rm-input placeholder="输入歌名或歌手检索…" autocomplete="off" spellcheck="false" />
        <button type="submit" class="lv-btn lv-btn-accent lv-btn-sm">检索</button>
      </form>
      <div class="rm-list" data-rm-list></div>
      <footer class="rm-foot">
        <div class="rm-foot-actions">
          <button type="button" class="lv-btn lv-btn-sm" data-rm-local="lyrics">本地歌词</button>
          <button type="button" class="lv-btn lv-btn-sm" data-rm-local="cover">本地封面</button>
          <button type="button" class="lv-btn lv-btn-sm" data-rm-local="inst" data-rm-inst-btn>设为纯音乐</button>
          <button type="button" class="lv-btn lv-btn-sm" data-rm-local="clear">清除误配</button>
          <button type="button" class="lv-btn lv-btn-sm" data-rm-local="reveal">定位文件</button>
        </div>
      </footer>
    </aside>
  `;

  const form = wrap.querySelector<HTMLFormElement>("[data-rm-form]");
  const input = wrap.querySelector<HTMLInputElement>("[data-rm-input]");
  form?.addEventListener("submit", (e) => {
    e.preventDefault();
    void runRematchSearch(input?.value || "");
  });

  wrap.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    if (target.closest("[data-rm-close]")) {
      closeLocalRematchModal();
      return;
    }

    const pickBtn = target.closest<HTMLButtonElement>("[data-rm-pick]");
    if (pickBtn) {
      const idx = Number(pickBtn.dataset.rmPick);
      const cand = rematchCandidates[idx];
      if (!cand || !rematchTrackId) return;
      pickBtn.disabled = true;
      pickBtn.classList.add("is-applying");
      callbacksRef?.onNotify(`正在获取《${cand.name}》逐字歌词与高清封面…`);
      void applyCandidateToLocalTrack(rematchTrackId, cand, { forceManualOverride: true })
        .then((res) => {
          if (res) {
            const hasWord = res.lines.some((l) => Boolean(l.words && l.words.length >= 2));
            callbacksRef?.onNotify(
              `已更新词图：《${res.meta.name}》${hasWord ? "（逐字歌词）" : res.lines.length ? "（同步歌词）" : ""}`,
            );
            closeLocalRematchModal();
          } else {
            callbacksRef?.onNotify("保存词图失败，请稍后重试");
          }
        })
        .finally(() => {
          pickBtn.disabled = false;
          pickBtn.classList.remove("is-applying");
        });
      return;
    }

    const localAct = target.closest<HTMLElement>("[data-rm-local]")?.dataset.rmLocal;
    if (!localAct || !rematchTrackId) return;
    const bridge = getBridge();
    if (!bridge) return;

    if (localAct === "reveal") {
      void bridge.revealInFolder(rematchTrackId);
      return;
    }
    if (localAct === "cover") {
      void bridge.pickManualCover(rematchTrackId).then((res) => {
        if (!res.canceled && res.track) {
          if (res.state) syncLocalStateCache(res.state);
          else localTrackMap.set(res.track.id, res.track);
          callbacksRef?.onTrackMetaUpdated(res.track);
          if (isLocalVaultOpen()) renderVault();
          callbacksRef?.onNotify("已替换为本地封面并锁定");
          closeLocalRematchModal();
        }
      });
      return;
    }
    if (localAct === "lyrics") {
      void bridge.pickManualLyrics(rematchTrackId).then(async (res) => {
        if (!res.canceled && res.track) {
          if (res.state) syncLocalStateCache(res.state);
          else localTrackMap.set(res.track.id, res.track);
          const lines = await resolveLocalLyricsFromDiskOrSmartMatch(res.track.id);
          callbacksRef?.onTrackMetaUpdated(res.track, lines);
          if (isLocalVaultOpen()) renderVault();
          callbacksRef?.onNotify("已绑定本地歌词文件并锁定");
          closeLocalRematchModal();
        }
      });
      return;
    }
    if (localAct === "inst" && bridge.setInstrumental) {
      const cur = localTrackMap.get(rematchTrackId);
      const nextFlag = !cur?.instrumental;
      void bridge.setInstrumental(rematchTrackId, nextFlag).then((res) => {
        if (res.track) {
          if (res.state) syncLocalStateCache(res.state);
          else localTrackMap.set(res.track.id, res.track);
          callbacksRef?.onTrackMetaUpdated(res.track, nextFlag ? [] : undefined);
          if (isLocalVaultOpen()) renderVault();
          callbacksRef?.onNotify(nextFlag ? "已标记为纯音乐（后续不再自动配词）" : "已取消纯音乐标记");
          closeLocalRematchModal();
        }
      });
      return;
    }
    if (localAct === "clear") {
      void bridge.clearMatchedMeta(rematchTrackId).then((res) => {
        if (res.track) {
          if (res.state) syncLocalStateCache(res.state);
          else localTrackMap.set(res.track.id, res.track);
          callbacksRef?.onTrackMetaUpdated(res.track, []);
          if (isLocalVaultOpen()) renderVault();
          callbacksRef?.onNotify("已清除误配并恢复音频原标签");
          closeLocalRematchModal();
        }
      });
    }
  });

  document.body.appendChild(wrap);
  rematchEl = wrap;
  return wrap;
}

export function openLocalRematchModal(track: Track) {
  if (!isLocalTrackId(track.id)) return;
  const el = ensureRematchDrawer();
  rematchTrackId = track.id;
  const meta = localTrackMap.get(track.id);
  const labelEl = el.querySelector<HTMLElement>("[data-rm-track-label]");
  if (labelEl) {
    labelEl.textContent = `${track.name}${meta?.format ? ` · ${meta.format}` : ""}`;
  }
  const provEl = el.querySelector<HTMLElement>("[data-rm-prov-line]");
  if (provEl && meta) {
    provEl.textContent = `${provenanceTextOf(meta)}${meta.manualLock ? " · 已手动锁定" : ""}`;
  }
  const instBtn = el.querySelector<HTMLButtonElement>("[data-rm-inst-btn]");
  if (instBtn) {
    instBtn.textContent = meta?.instrumental ? "取消纯音乐" : "设为纯音乐";
  }
  const input = el.querySelector<HTMLInputElement>("[data-rm-input]");
  const artistPart = track.artist && track.artist !== "未知歌手" ? ` ${track.artist}` : "";
  const initQuery = `${track.name}${artistPart}`.trim();
  if (input) input.value = initQuery;
  el.classList.add("is-open");
  el.setAttribute("aria-hidden", "false");
  void runRematchSearch(initQuery);
}

/* ==================== 3. Global OS File Drag-and-Drop Overlay ==================== */

let dropBound = false;
let dropOverlayEl: HTMLElement | null = null;
let dragDepth = 0;

function hasFileDrag(e: DragEvent): boolean {
  const dt = e.dataTransfer;
  if (!dt) return false;
  if (dt.types && Array.from(dt.types).includes("Files")) return true;
  return Boolean(dt.files && dt.files.length > 0);
}

function ensureDropOverlay(): HTMLElement {
  if (dropOverlayEl) return dropOverlayEl;
  const el = document.createElement("div");
  el.id = "local-drop-overlay";
  el.className = "local-drop-overlay";
  el.setAttribute("aria-hidden", "true");
  el.innerHTML = `
    <div class="local-drop-card">
      <div class="local-drop-ico" aria-hidden="true">${ICO_NOTE}</div>
      <div class="local-drop-title" data-drop-title>松开即可导入本地曲库或音源模组</div>
      <div class="local-drop-sub" data-drop-sub>FLAC · WAV · MP3 · M4A · OGG · .aureel-mod.zip</div>
    </div>
  `;
  document.body.appendChild(el);
  dropOverlayEl = el;
  return el;
}

function setDropOverlayVisible(show: boolean) {
  const el = ensureDropOverlay();
  el.classList.toggle("is-visible", show);
  el.setAttribute("aria-hidden", String(!show));
}

function bindGlobalFileDrop() {
  if (dropBound) return;
  dropBound = true;

  window.addEventListener("dragenter", (e) => {
    if (!isLocalLibrarySupported() || !hasFileDrag(e)) return;
    e.preventDefault();
    dragDepth += 1;
    setDropOverlayVisible(true);
  });

  window.addEventListener("dragover", (e) => {
    if (!isLocalLibrarySupported() || !hasFileDrag(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
  });

  window.addEventListener("dragleave", (e) => {
    if (dragDepth <= 0) return;
    if (!e.relatedTarget || (e.relatedTarget as Node).nodeName === "HTML") {
      dragDepth = 0;
      setDropOverlayVisible(false);
    } else {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) setDropOverlayVisible(false);
    }
  });

  window.addEventListener("drop", (e) => {
    const hadFiles = hasFileDrag(e);
    dragDepth = 0;
    setDropOverlayVisible(false);
    if (!isLocalLibrarySupported() || !hadFiles) return;
    e.preventDefault();
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (!files.length) return;
    const winBridge = (window as unknown as WindowWithLocalBridge).__WALNUT_WINDOW__;
    const paths: string[] = [];
    for (const f of files) {
      const p = winBridge?.getPathForFile?.(f) || ((f as unknown as { path?: string }).path || "");
      if (p) paths.push(p);
    }
    if (!paths.length) return;
    const modZipPaths = paths.filter((p) => /\.zip$/i.test(p));
    const audioOrDirPaths = paths.filter((p) => !/\.zip$/i.test(p));
    if (modZipPaths.length) {
      void handleModFilesDrop(modZipPaths, (msg) => callbacksRef?.onNotify(msg));
    }
    if (!audioOrDirPaths.length) return;
    const bridge = getBridge();
    if (!bridge) return;
    const prevIds = new Set(latestState.tracks.map((t) => t.id));
    callbacksRef?.onNotify("正在扫描拖入的本地音频…");
    void bridge.importPaths(audioOrDirPaths).then((res) => {
      const st = syncLocalStateCache(res.state);
      freshImportIds = new Set(st.tracks.filter((t) => !prevIds.has(t.id)).map((t) => t.id));
      const added = Number(res.added || 0);
      const relinked = Number(res.relinked || 0);
      callbacksRef?.onStateChanged(st);
      if (st.total > 0) {
        void openLocalVault();
        enqueueBackgroundLocalSmartMatch(st.tracks.slice(0, 16).map((t) => t.id));
      }
      if (relinked > 0) {
        callbacksRef?.onNotify(`已按指纹自动认回 ${relinked} 首移动曲目${added > 0 ? `，新增 ${added} 首` : ""}`);
      } else if (added > 0) {
        callbacksRef?.onNotify(`已导入 ${added} 首本地曲目 · 共 ${st.total} 首`);
      } else if (st.total > 0) {
        callbacksRef?.onNotify(`未发现新增音频 · 本地曲库共 ${st.total} 首`);
      } else {
        callbacksRef?.onNotify("未找到支持的音频格式（FLAC/WAV/MP3/M4A/OGG）");
      }
    });
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (isLocalRematchOpen()) {
        e.stopPropagation();
        closeLocalRematchModal();
      } else if (importMenuOpen) {
        e.stopPropagation();
        setImportMenuOpen(false);
      } else if (isLocalVaultOpen()) {
        e.stopPropagation();
        closeLocalVault();
      }
    }
  });
}

/* ==================== Init ==================== */

export function initLocalLibraryClient(callbacks: LocalLibraryCallbacks) {
  callbacksRef = callbacks;
  registerLocalLyricsResolver((id, meta) => resolveLocalLyricsFromDiskOrSmartMatch(id, meta));
  bindGlobalFileDrop();
  if (isLocalLibrarySupported()) {
    void refreshLocalLibraryState();
  }
}
