import { createRollingClock } from "./rolling-clock";
import { InspectionOverlay } from "./inspection-overlay";
import { DocumentDecryption } from "./document-decryption";
import "./document-decryption.css";
import "./decryption.css";
import { escapeHtml } from "./html";

declare const __AUREEL_META__: {
  name: string;
  version: string;
  githubRepo: string;
  upstreamRepo: string;
  upstreamAuthor: string;
  upstreamLicense: string;
};
import { attachAnalyser, cancelBeatMapPrime, getBeatState, getSmoothAudioTime, getSpectrumBands, primeBeatMap, rampAudioFade, resetSmoothAudioClock, resumeAudio, setAudioFadeImmediate, suspendAudioIfIdle, tickBeat } from "./audio-analyser";
import {
  createDualDeckAudio,
  getAcousticSettings,
  isAcousticToneModified,
  isAnyAcousticActive,
  notifyAcousticTrackChanged,
  onAcousticSettingsChange,
  tickAcousticLoudness,
} from "./audio-dsp";
import { createAcousticPopover } from "./acoustic-popover";
import { attachQueueLongPressReorder } from "./queue-reorder";
import { isTideOverlayActive, prewarmTideOverlay, releaseTideOverlayNow, stepTideOverlay, triggerTideOverlay } from "./tide-overlay";
import { createAccountHub } from "./account-hub";
import {
  bindSourceModsSettingsEvents,
  getEnabledPlatforms,
  getSourceModsState,
  hasAnyOnlineSourceMod,
  initSourceMods,
  isPlatformModEnabled,
  isSourceDisclaimerModalOpen,
  onSourceModsChange,
  openSourceDisclaimerModal,
  renderSourceModsSettingsPane,
} from "./source-mods";
import type { DiscoverGalleryController } from "./discover-gallery";
import { createDiscoverHub, type DiscoverHubController, type DiscoverPlaylistContext } from "./discover-hub";
import { createArtistView, type ArtistViewController } from "./artist-view";
import {
  searchArtists,
  splitArtistNames,
  type ArtistPlatform,
  type ArtistSummary,
} from "./artist-service";
import { createCommentDrawer } from "./comments-drawer";
import {
  formatCommentCount,
  getCachedTrackComments,
  prefetchTrackComments,
} from "./comments-service";
import { initSpecularRim } from "./specular-rim";
import { closeEditContextMenu, installEditContextMenu } from "./edit-context-menu";
import {
  ALT_PLATFORM_QUALITIES,
  PLATFORM_META,
  clearAltAccountTierCache,
  clearAltPlatformQuality,
  clearKugouLikedCaches,
  demoteAltAccountTier,
  detectAltAccountTier,
  ensureKugouUserAuth,
  fetchPlatformCollectionTracks,
  fetchPlatformGuessPool,
  fetchPlatformLikedTracks,
  fetchPlatformRadarPlaylists,
  fetchPlatformRecommendPlaylists,
  fetchPlatformSimilarSongs,
  fetchPlatformToplists,
  getAltPlatformQuality,
  getAltTrackQualityMenu,
  getCachedAltAccountTier,
  getCachedPlaylistCover,
  getKugouTrackById,
  getQqTrackById,
  getSpotifyTrackById,
  hasCheckedAltAccountTier,
  hydrateAuthFromDesktopVault,
  isAltTrackQualityProbed,
  keepAliveAllPlatformSessions,
  kugouFetchCloudPlaylistTracks,
  kugouFetchPersonalFm,
  kugouFetchPlaylistTracks,
  kugouFetchRecommend,
  kugouFetchUserPlaylists,
  kugouResolveAudio,
  kugouSearchSongs,
  loadMultiAuth,
  markPlatformSessionExpired,
  platformOfTrackId,
  prefetchKugouTrackQualities,
  prefetchQqTrackQualities,
  prewarmKugouLikedMeta,
  probeKugouTrackQuality,
  probeQqTrackQuality,
  qqFetchPlaylistTracks,
  qqFetchRecommend,
  qqFetchUserPlaylists,
  qqResolveAudio,
  qqSearchSongs,
  registerKugouTrack,
  registerQqTrack,
  registerSpotifyTrack,
  saveMultiAuth,
  setAltPlatformQuality,
  setKugouFreeListenEnabled,
  spotifyFetchMadeForYou,
  spotifyFetchPlaylistTracks,
  spotifyFetchRadioTracks,
  spotifyFetchRecommend,
  spotifyFetchUserPlaylists,
  spotifyLoginStatus,
  spotifyLogout,
  spotifyResolveAudio,
  spotifySearchSongs,
  syncPlatformLike,
  syncPlatformPlaylistRemove,
  syncSpotifyAccountPremiumRuntime,
  updateAltTrackFeeRuntime,
  type MusicPlatform,
} from "./providers";
import { createImmersiveLyricsController, getTrackLyricOffset, type ImmersiveBgMode } from "./immersive/immersive-lyrics";
import type { CoverColorProfile } from "./immersive/optical-palettes";
import {
  applyLyricStaffPolicy,
  DEFAULT_LYRIC_STAFF_POLICY,
  type LyricStaffPolicy,
} from "./immersive/staff-credits";
import {
  matchingPreset,
  normalizeQuality,
  presetLabels,
  qualityPresets,
  type QualityPreset,
  type RenderQuality,
} from "./render-quality";
import { qualityMarkup, syncQualityUI } from "./quality-settings";
import { superPerformanceQuality, wallpaperQuality } from "./wallpaper-quality";
import "@kitlangton/rolling-number/styles.css";
import "./style.css";
import "./quality-settings.css";
import "./responsive.css";
import { viewportLayout, openingLayout } from "./viewport-layout";
import { assetUrl } from "./asset-url";
import { initPwa, pwaSettingsMarkup } from "./pwa";
import {
  createRollingNumber,
  createRollingText,
} from "@kitlangton/rolling-number";
import { ArchiveScene, clearAllCoverCaches, prewarmArrayCovers } from "./scene";
import { ModelViewer } from "./model-viewer";
import { ContentTransition, SurfaceTransition } from "./ui-transitions";
import { BootSequence } from "./boot";
import { loadBootWebfonts } from "./boot-lettering";
import { setWallCount, wallLength, type ArchiveNavigation } from "./archive-loop";
import {
  emptyQueueState,
  reduce as reduceQueue,
  type QueueOp,
  type QueueState,
} from "./queue-store";
import {
  records,
  categories,
  archiveColumns,
  columnFiles,
  fileLocation,
} from "./data";
import { TerminalAudio } from "./audio";
import { audioSettingsMarkup } from "./audio-settings";
import {
  createMotionPreferences,
  fullMotion,
  motionEnabled,
  motionPresetFor,
  motionSettingsMarkup,
  motionSummary,
  reducedMotion,
  type MotionKey,
  type MotionPreset,
  type StoredMotion,
} from "./motion-preferences";
import { StartupGate } from "./startup";
import {
  isWallpaper,
  wallpaperHost,
  wallpaperFrame,
  type WallpaperProperties,
} from "./wallpaper";
import "./startup.css";
import "./wallpaper.css";
import { Workbench } from "./workbench";
let workbench: Workbench | undefined;
import { ArchivePlayground } from "./archive-playground";
import { ARRAY_OPENING_END, openingShowsDetail } from "./wallpaper-opening";
import { commitUiTheme, paintTheme, themeSettingsMarkup } from "./theme-ui";
let playground: ArchivePlayground | undefined;
import { WallpaperEffects } from "./wallpaper-effects";
import { WallpaperBackground } from "./wallpaper-background";
import { enableGamepad, isGamepadEvent, onInputDevice } from "./gamepad";
let wallpaperEffects: WallpaperEffects | undefined;

const $ = <T extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<T>(selector)!;
import { logo, brandHeading } from "./brand";
import { apiUrl, isLocalTrackId, LOOP_MODES, currentLoop, currentQuality, currentUserId, cycleLoop, setLoopMode, QUALITY_LEVELS, demoteNeteaseAccountTierCache, detectAccountTier, fetchCover, fetchCovers, fetchDailySongs, fetchGuessYouLike, fetchHeartbeat, fetchLikedIds, fetchLikedState, fetchLoginStatusRaw, fetchLyrics, fetchPersonalFm, fetchPlaylistTracks, fetchRadarTracks, fetchRecommendedPlaylists, fetchSongDetails, fetchSongMaxLevels, fetchUserPlaylists, fetchVipInfo, getNeteaseQualityPref, isNeteaseQualityAuto, likeSong, loginProfile, nextLoopFromEnd, probeQualityLevels, qualityIndexValue, qualityLabelOf, removeTrackFromNeteasePlaylist, resolveAudio, resolveHeartbeatContext, resolveNeteaseTargetLevel, setCrossWordSourcePreference, setKrcCrossEnhanceEnabled, setNeteaseQualityPref, setQualityIndex, searchSongs, resolveTrack, type AccountTier, type CrossWordSourcePreference, type LoopMode, type Lrc, type NeteaseQualityPref, type QualityLevel, type QualityProbe, type Track, type UserPlaylist } from "./player";
import {
  closeLocalRematchModal,
  closeLocalVault,
  enqueueBackgroundLocalSmartMatch,
  getLocalLibraryStateCache,
  getLocalTrackMeta,
  hibernateLocalVault,
  initLocalLibraryClient,
  isLocalLibrarySupported,
  isLocalVaultOpen,
  localMetaToTrack,
  openLocalRematchModal,
  openLocalVault,
  refreshLocalLibraryState,
  refreshLocalVaultPlaybackState,
  removeLocalTrackById,
  revealLocalTrackInFolder,
  syncLocalTrackDuration,
  syncLocalVaultLyricLine,
  toggleLocalVault,
} from "./local-library";

// ---- 本机音乐服务：搜索 / 播放（不涉及登录、签名、解密） ----
let songResults: Track[] = [];
/** 当前这首歌实际拿到的音质档位（仅属本曲临时态，切歌第一时间归零，绝不改写全局偏好） */
type ActiveTrackQualityState = {
  trackId: number;
  plat: MusicPlatform;
  prefKey: string;
  prefLabel: string;
  isAutoPref: boolean;
  targetKey: string;
  targetLabel: string;
  actualKey: string;
  actualLabel: string;
  downgraded: boolean;
  trial: boolean;
};
let activeTrackQuality: ActiveTrackQualityState | null = null;
let activeLevelLabel: string | null = null;
const lastAltTierRecheckAt: Partial<Record<"kugou" | "qq", number>> = {};

function clearActiveTrackQuality() {
  activeTrackQuality = null;
  activeLevelLabel = null;
}

function getPlatformQualityPrefInfo(plat: MusicPlatform): { key: string; label: string; isAuto: boolean } {
  if (plat === "netease") {
    const pref = getNeteaseQualityPref();
    if (pref === "auto") return { key: "auto", label: "自动 · 最高可用", isAuto: true };
    const opt = QUALITY_LEVELS.find((o) => o.key === pref);
    return { key: pref, label: opt?.label ?? (qualityLabelOf(pref) ?? pref), isAuto: false };
  }
  const saved = getAltPlatformQuality(plat);
  if (!saved) return { key: "auto", label: "自动 · 最高可用", isAuto: true };
  const opt = ALT_PLATFORM_QUALITIES[plat].find((o) => o.key === saved);
  return { key: saved, label: opt?.label ?? saved, isAuto: false };
}

function qualityLabelForPlatformKey(plat: MusicPlatform, key?: string | null): string | null {
  if (!key) return null;
  if (plat === "netease") return qualityLabelOf(key);
  const opt = ALT_PLATFORM_QUALITIES[plat].find((o) => o.key === key);
  return opt?.label ?? null;
}

function recheckAltAccountTierAsync(plat: "kugou" | "qq") {
  const now = Date.now();
  if (now - (lastAltTierRecheckAt[plat] ?? 0) < 20_000) return;
  lastAltTierRecheckAt[plat] = now;
  const prev = getCachedAltAccountTier(plat);
  void detectAltAccountTier(plat, true).then((next) => {
    if (next !== prev) refreshAltTierViews();
  });
}
let songTimer: number | undefined;
const songAudio = createDualDeckAudio();
songAudio.preload = "auto";
// 必须在任何 src 之前设：跨域音频只有带 CORS 才能进 Web Audio，否则分析器读到全 0
songAudio.crossOrigin = "anonymous";
let pendingCrossfadeSec = 0;
let crossfadedForPlayToken = -1;
/** 临时隐藏底部播放条（节点/逻辑保留）；改回 true 就再次隐藏 */
const HIDE_PLAYER_BAR = false;
/** 播放条收起成迷你条（只有上一首/播放/下一首 + 音量 + 进度） */
const PLAYER_COMPACT_KEY = "rhine-player-compact";
let playerCompact = (() => {
  try {
    return localStorage.getItem(PLAYER_COMPACT_KEY) === "1";
  } catch {
    return false;
  }
})();
/** 用户“想要”的播放状态：play() 的 Promise 可能晚于 pause 生效，靠它兜住这种竞态 */
let playIntent = false;
let nowSong: Track | null = null;
/** 歌曲 id → 封面 URL：切歌/再选中不重复请求，并同步缓存到 sessionStorage */
const COVER_CACHE_KEY = "rhine-cover-cache-v1";
const covers = new Map<number, string>();
try {
  const rawCovers = JSON.parse(sessionStorage.getItem(COVER_CACHE_KEY) ?? "[]");
  if (Array.isArray(rawCovers)) {
    for (const pair of rawCovers) {
      if (Array.isArray(pair) && typeof pair[0] === "number" && typeof pair[1] === "string") {
        covers.set(pair[0], pair[1]);
      }
    }
  }
} catch {
  /* ignore */
}
let coverCacheTimer: number | undefined;
function persistCoverCache() {
  if (coverCacheTimer !== undefined) return;
  coverCacheTimer = window.setTimeout(() => {
    coverCacheTimer = undefined;
    try {
      const entries = [...covers.entries()].slice(-400);
      sessionStorage.setItem(COVER_CACHE_KEY, JSON.stringify(entries));
    } catch {
      /* ignore */
    }
  }, 400);
}
function cacheCover(id: number, url: string | undefined | null) {
  if (!id || !url) return;
  if (covers.get(id) === url) return;
  covers.set(id, url);
  persistCoverCache();
}

/** 最近播放历史（按四平台独立分桶持久化，每平台最多 60 首，支持全部/分平台视图） */
type PlayHistoryTrack = Track & { playedAt?: number };
type PlayHistoryScope = "all" | MusicPlatform;
const PLAY_HISTORY_KEY = "rhine-play-history-v2";
const PLAY_HISTORY_LEGACY_KEY = "rhine-play-history-v1";
const PLAY_HISTORY_BUCKET_CAP = 60;
const PLAY_HISTORY_PLATFORMS: readonly MusicPlatform[] = ["netease", "kugou", "qq", "spotify"];

function createEmptyPlayHistoryBuckets(): Record<MusicPlatform, PlayHistoryTrack[]> {
  return { netease: [], kugou: [], qq: [], spotify: [] };
}

function sanitizeHistoryEntries(raw: unknown): PlayHistoryTrack[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const out: PlayHistoryTrack[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const t = item as PlayHistoryTrack;
    if (typeof t.id !== "number" || !t.name || seen.has(t.id)) continue;
    seen.add(t.id);
    out.push(t);
    if (out.length >= PLAY_HISTORY_BUCKET_CAP) break;
  }
  return out;
}

let playHistoryBuckets: Record<MusicPlatform, PlayHistoryTrack[]> = (() => {
  const buckets = createEmptyPlayHistoryBuckets();
  try {
    const rawV2 = localStorage.getItem(PLAY_HISTORY_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<Record<MusicPlatform, unknown>>;
      for (const p of PLAY_HISTORY_PLATFORMS) {
        buckets[p] = sanitizeHistoryEntries(parsed?.[p]);
      }
      return buckets;
    }
    // 自动无损迁移旧版单数组 rhine-play-history-v1 → 按平台分桶
    const rawV1 = localStorage.getItem(PLAY_HISTORY_LEGACY_KEY);
    if (rawV1) {
      const legacy = sanitizeHistoryEntries(JSON.parse(rawV1));
      const baseTs = Date.now();
      legacy.forEach((item, idx) => {
        const plat = platformOfTrackId(item.id);
        const list = buckets[plat];
        if (list.length < PLAY_HISTORY_BUCKET_CAP && !list.some((x) => x.id === item.id)) {
          list.push({ ...item, playedAt: item.playedAt ?? baseTs - idx * 1000 });
        }
      });
      localStorage.setItem(PLAY_HISTORY_KEY, JSON.stringify(buckets));
    }
  } catch {
    /* ignore */
  }
  return buckets;
})();

let playHistoryFilter: PlayHistoryScope = "all";
/** 最近播放当前渲染的扁平视图缓存（供事件委托按索引精准取曲目） */
let visibleHistoryTracks: PlayHistoryTrack[] = [];

function persistPlayHistory() {
  try {
    localStorage.setItem(PLAY_HISTORY_KEY, JSON.stringify(playHistoryBuckets));
  } catch {
    /* ignore */
  }
}

function totalPlayHistoryCount(): number {
  return PLAY_HISTORY_PLATFORMS.reduce((sum, p) => sum + playHistoryBuckets[p].length, 0);
}

function getPlayHistoryView(scope: PlayHistoryScope = playHistoryFilter): PlayHistoryTrack[] {
  if (scope !== "all") return playHistoryBuckets[scope];
  const merged: PlayHistoryTrack[] = [];
  for (const p of PLAY_HISTORY_PLATFORMS) merged.push(...playHistoryBuckets[p]);
  merged.sort((a, b) => (b.playedAt ?? 0) - (a.playedAt ?? 0));
  return merged;
}

function recordPlayHistory(track: Track) {
  if (!track?.id) return;
  const plat = platformOfTrackId(track.id);
  const entry: PlayHistoryTrack = {
    ...track,
    cover: track.cover ?? covers.get(track.id),
    playedAt: Date.now(),
  };
  playHistoryBuckets[plat] = [
    entry,
    ...playHistoryBuckets[plat].filter((item) => item.id !== track.id),
  ].slice(0, PLAY_HISTORY_BUCKET_CAP);
  persistPlayHistory();
}

function isCrossPlatformTrack(trackId: number): boolean {
  return platformOfTrackId(trackId) !== activePrimaryPlatform();
}

function buildCrossPlatformSearchQuery(track: Track): string {
  const cleanTitle = (track.name || "")
    .replace(/\s*[\(（\[【][^\)）\]】]*(?:feat\.?|ft\.?|live|伴奏|纯音乐|翻自|cover|remix|remaster(?:ed)?|deluxe|explicit|tv\s*size|ver\.?|version|完整版|现场版|原版|dj|edit)[^\)）\]】]*[\)）\]】]/gi, "")
    .replace(/\s+(?:feat\.?|ft\.?)\s+.+$/i, "")
    .trim();
  const primaryArtist = (track.artist || "").split(/[\/、,&]/)[0]?.trim() || "";
  const title = cleanTitle || (track.name || "").trim();
  return primaryArtist ? `${title} ${primaryArtist}` : title;
}

/** 严禁跨平台直接播放：弹出明确提示并直接切到搜索栏在当前主音源实时搜索同名歌曲 */
function redirectCrossPlatformTrackToSearch(track: Track) {
  const srcPlat = platformOfTrackId(track.id);
  const curPlat = activePrimaryPlatform();
  if (srcPlat === curPlat) return;
  const query = buildCrossPlatformSearchQuery(track);
  const srcName = PLATFORM_META[srcPlat].name;
  const curName = PLATFORM_META[curPlat].name;
  notify(`「${track.name}」来自 ${srcName}，不支持跨平台播放，已为您在 ${curName} 搜索同名歌曲`);
  audio.play("ui-tick");
  if (modal !== "search") {
    openModal("search");
  }
  searchQuery = query;
  const input = document.getElementById("archive-search") as HTMLInputElement | null;
  if (input) {
    input.value = query;
    input.focus();
  }
  syncSearchClearButton();
  triggerSpotlightSearch(query, { debounceMs: 0 });
}

function hintCrossPlatformSingleClick(track: Track, rowEl?: HTMLElement | null) {
  const srcPlat = platformOfTrackId(track.id);
  const curPlat = activePrimaryPlatform();
  if (rowEl) {
    const list = rowEl.closest("#search-results");
    list?.querySelectorAll<HTMLElement>(".m-row.kbd-focus").forEach((r) => r.classList.remove("kbd-focus"));
    rowEl.classList.add("kbd-focus");
  }
  audio.play("ui-tick");
  notify(`「${track.name}」来自 ${PLATFORM_META[srcPlat].shortName}，双击或在右侧点「搜同名」即可在 ${PLATFORM_META[curPlat].shortName} 搜索`);
}

let spotlightEmptyTab: "guess" | "history" = "guess";
let openedViaSlashAt = 0;

/* ---- 播放队列：矩阵 40 格 = 队列的一个窗口；不足 40 从第一首循环补 ---- */
type QueueSource = "daily" | "search" | "playlist" | "radar" | "heart" | "roam" | "saved" | "local";
const QUEUE_WINDOW = 40;
let queue: Track[] = [];
/** 当前播放位置（队列下标） */
let queueCursor = 0;
/** 当前 40 格窗口的起点（0 / 40 / 80 …） */
let queueWindow = 0;
let queueSource: QueueSource = "daily";
/** 当前队列对应的歌单 id（心动模式需要它当背景） */
let queuePlaylistId: number | null = null;
/** 本队列会话级播放回退栈（切队列/切平台清空），保障随机播放与跳选后「上一首」精准回退 */
const SESSION_PREV_STACK_MAX = 50;
let sessionPrevStack: number[] = [];
let suppressNextPrevPush = false;

/**
 * 两个唯一权威（索引一律是派生值）：
 * - nowId      正在播放的歌 id
 * - selectedId 用户正在看的那张卡对应的歌 id
 * 第 1 步只做“镜像 + 漂移自检”，不改任何行为；
 * 第 2 步才会让所有队列变更按这两个 id 重新落位。
 */
let nowId: number | null = null;
let selectedId: number | null = null;

const idOfTrack = (track: Track | null | undefined): number | null => track?.id ?? null;
const indexOfId = (id: number | null): number =>
  id === null ? -1 : queue.findIndex((track) => track.id === id);
const currentIndex = (): number => indexOfId(nowId);
const pageStartOf = (index: number): number =>
  index < 0 ? 0 : Math.floor(index / QUEUE_WINDOW) * QUEUE_WINDOW;

/** 把索引镜像进 nowId / selectedId（每个改动游标或选中的地方末尾都要调） */
function syncIdMirrors() {
  nowId = idOfTrack(queue[queueCursor]);
  // 选中是“墙上的格子”：空槽就是 null，绝不回退成正在播放的那首
  selectedId = wallSlots[selected]?.id ?? null;
}

/** 自检：镜像必须与实际游标/选中一致，漂移立刻打印 */
function assertIdSync() {
  const actualNow = idOfTrack(queue[queueCursor]);
  if (nowId !== actualNow) {
    console.warn(`[queue] nowId 漂移: nowId=${nowId} cursor=${queueCursor} actual=${actualNow}`);
  }
  const actualSelected = idOfTrack(trackAtSlot(selected));
  if (actualSelected !== null && selectedId !== actualSelected) {
    console.warn(`[queue] selectedId 漂移: selectedId=${selectedId} slot=${selected} actual=${actualSelected}`);
  }
}

/**
 * P2：新账本接管。
 * dispatch(op) 是唯一允许改队列/游标/选中的入口：
 *   1) 纯函数推进 store；2) 把 store 投影回旧的 queue/Cursor/Window/selected；
 *   3) 重画矩阵。旧变量从此只是投影，不再被单独修改。
 */
let mirrorQueue: QueueState<Track> = emptyQueueState<Track>();

function projectStoreToLegacy() {
  queue = mirrorQueue.tracks.slice();
  const nowIndex =
    mirrorQueue.nowId === null ? -1 : queue.findIndex((track) => track.id === mirrorQueue.nowId);
  queueCursor = nowIndex < 0 ? 0 : nowIndex;
  queueWindow = mirrorQueue.page * QUEUE_WINDOW;
  if (queueWindow > queueCursor) {
    queueWindow = Math.max(0, Math.floor(queueCursor / QUEUE_WINDOW) * QUEUE_WINDOW);
  }
  const selIndex =
    mirrorQueue.selectedId === null ? -1 : queue.findIndex((track) => track.id === mirrorQueue.selectedId);
  const slot = selIndex - queueWindow;
  // 选中的是空槽（selectedId === null）时保留用户当前选中的格子，不回跳
  if (mirrorQueue.selectedId !== null) {
    selected = selIndex >= 0 && slot >= 0 && slot < records.length ? slot : queueSlot();
  }
  nowId = mirrorQueue.nowId;
  selectedId = mirrorQueue.selectedId;
}

function dispatch(op: QueueOp<Track>) {
  const next = reduceQueue(mirrorQueue, op);
  if (next === mirrorQueue) return;
  const previousPageStart = queueWindow;
  mirrorQueue = next;
  projectStoreToLegacy();
  // 只有“队列内容变了”或“换页了”才重画 40 格；单纯选中/播放只是游标变化，
  // 整页重建会让整张图集重新上传，视觉上就是“闪一下、卡片变空”。
  if (op.type === "select" || op.type === "play" || op.type === "setPage") {
    if (queueWindow !== previousPageStart) {
      projectWall();
    } else {
      renderQueuePanel();
      syncPlayerBar();
    }
  } else {
    projectWall();
  }
  traceLine(`op ${op.type} cur=${queueCursor} sel=${selected} page=${queueWindow / QUEUE_WINDOW + 1}/${Math.max(1, Math.ceil(queue.length / QUEUE_WINDOW))}`);
}

/** 临时诊断浮层：只在 URL 带 ?trace 时显示，平时不打扰 */
const TRACE_ON = /(?:^|[?&])trace(?:[=&]|$)/.test(location.search);
let traceBox: HTMLElement | null = null;
const traceLines: string[] = [];
function traceLine(text: string) {
  if (!TRACE_ON) return;
  traceLines.push(`${new Date().toLocaleTimeString("zh-CN", { hour12: false })} ${text}`);
  if (traceLines.length > 6) traceLines.shift();
  if (!traceBox) {
    traceBox = document.createElement("div");
    traceBox.id = "queue-trace";
    traceBox.style.cssText =
      "position:fixed;left:8px;bottom:8px;z-index:9999;pointer-events:none;" +
      "font:10px/1.5 ui-monospace,Consolas,monospace;color:#ffd9a3;background:rgba(20,16,12,.72);" +
      "padding:6px 8px;border-radius:6px;white-space:pre;max-width:60vw;opacity:.92";
    document.body.appendChild(traceBox);
  }
  traceBox.textContent = traceLines.join("\n");
}

const clampNumber = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** 第 i 格对应队列里的哪一首：分页直取，越界就是空槽（不再取模循环） */
const trackAtSlot = (slot: number): Track | null => {
  const index = queueWindow + slot;
  return index >= 0 && index < queue.length ? queue[index] : null;
};

/** 自检：每格要么与队列同一首，要么是空槽；不一致立刻打印 */
function assertQueueSync() {
  for (let slot = 0; slot < records.length; slot += 1) {
    const track = trackAtSlot(slot);
    const record = records[slot];
    if (!record) continue;
    const id = songIdOf(record);
    if (!track) {
      if (id !== null) console.warn(`[queue] MISMATCH slot=${slot} 应为空槽，实际=${record.en}`);
      continue;
    }
    if (id !== track.id) {
      console.warn(`[queue] MISMATCH slot=${slot} record=${record.en}(${id}) queue=${track.name}(${track.id})`);
    }
  }
}

type ArchiveRecord = (typeof records)[number];

/** 单格写入：只有这一处定义“记录长什么样”，避免多处字段口径分叉 */
function writeRecordFromTrack(record: ArchiveRecord, track: Track) {
  record.en = track.name;
  record.title = track.artist;
  record.department = track.album || "—";
  const sec = Math.round(track.duration || 0);
  record.lead = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
  record.abstract =
    `${track.name} · ${track.artist}` +
    (track.album ? ` · 专辑《${track.album}》` : "") +
    ` · 时长 ${record.lead}。`;
  record.source = `http://localhost:3000/song/detail?ids=${track.id}`;
  if (track.cover) covers.set(track.id, track.cover);
}

function writeEmptyRecord(record: ArchiveRecord) {
  record.en = "空槽";
  record.title = "";
  record.department = "—";
  record.lead = "0:00";
  record.abstract = "";
  record.source = "";
}

/**
 * 墙面内容（40 格）——墙上唯一的内容真相。
 * 卡片先“属于”某个槽位，再由槽位决定它显示哪首；坐标只决定画在哪。
 * 只有换队列 / 翻页 / 增删改队列会写它；选中、播放、悬停、相机移动一律不写。
 */
const wallSlots: Array<Track | null> = Array.from({ length: records.length }, () => null);
/** 每格上次投影时的内容指纹：只有指纹变了才重写这一格（避免整墙重画） */
const wallSignatures: string[] = Array.from({ length: records.length }, () => "\u0000unprojected");
const trackSignature = (track: Track | null): string =>
  track
    ? `${track.id}|${track.name}|${track.artist}|${track.album ?? ""}|${track.duration ?? 0}|${track.cover ?? ""}`
    : "";

/**
 * 把当前页投影到墙上。只重写“这一格内容真的变了”的格子；
 * 没有任何格子变化时连图集都不重传。
 */
function projectWall() {
  const prevWallCount = wallLength();
  // 墙的循环长度 = 这一页真的有歌的格数（30 首就 30 格一循环）：空槽不上墙
  let filled = 0;
  while (filled < records.length && trackAtSlot(filled)) filled += 1;
  const nextWallCount = Math.max(1, filled);
  setWallCount(nextWallCount);
  let changed = prevWallCount !== nextWallCount;
  for (let slot = 0; slot < records.length; slot += 1) {
    const track = trackAtSlot(slot);
    const signature = trackSignature(track);
    if (signature === wallSignatures[slot] && wallSlots[slot] === track) continue;
    wallSignatures[slot] = signature;
    wallSlots[slot] = track;
    if (track) writeRecordFromTrack(records[slot], track);
    else writeEmptyRecord(records[slot]);
    changed = true;
  }
  if (changed) pushArrayCovers();
  // 内容重排后，抽出的那张卡跟着它自己的歌走，并同步刷新抽出卡封面贴纸与舞台大标题 HUD
  scene?.retargetSelection(selected);
  if (changed) {
    syncSticker(selected);
    if (ready) updateSelection();
  }
  renderQueuePanel();
  assertQueueSync();
  syncIdMirrors();
  assertIdSync();
}

/** 四平台独立队列快照：切换主音源时隔离保存与恢复，杜绝切平台后点「上一首」跳回旧平台 */
let activePlaylistCtx: DiscoverPlaylistContext | null = null;
const platformQueueSnapshots: Partial<
  Record<
    MusicPlatform,
    {
      tracks: Track[];
      cursor: number;
      source: QueueSource;
      playlistId: number | null;
      playlistCtx: DiscoverPlaylistContext | null;
    }
  >
> = {};

function saveCurrentPlatformQueueSnapshot() {
  if (!queue.length || queueSource === "local" || isLocalTrackId(queue[0].id)) return;
  const plat = platformOfTrackId(queue[0].id);
  const pure = queue.filter((t) => !isLocalTrackId(t.id) && platformOfTrackId(t.id) === plat);
  if (!pure.length) return;
  platformQueueSnapshots[plat] = {
    tracks: pure.slice(),
    cursor: clampNumber(queueCursor, 0, pure.length - 1),
    source: queueSource,
    playlistId: queuePlaylistId,
    playlistCtx: queueSource === "playlist" ? activePlaylistCtx : null,
  };
}

/** 换队列：cursor 指向要播的那首；强制单平台纯净队列，杜绝跨平台混编 */
function setQueue(tracks: Track[], cursor: number, source: QueueSource) {
  if (!tracks.length) return;
  if (source !== "playlist") activePlaylistCtx = null;
  const anchorTrack = tracks[clampNumber(cursor, 0, tracks.length - 1)] ?? tracks[0];
  const anchorIsLocal = source === "local" || isLocalTrackId(anchorTrack.id);
  const anchorPlat = platformOfTrackId(anchorTrack.id);
  const pureTracks = anchorIsLocal
    ? tracks.filter((t) => isLocalTrackId(t.id))
    : tracks.filter((t) => !isLocalTrackId(t.id) && platformOfTrackId(t.id) === anchorPlat);
  const effectiveTracks = pureTracks.length ? pureTracks : tracks.slice();
  const anchoredIdx = effectiveTracks.findIndex((t) => t.id === anchorTrack.id);
  queue = effectiveTracks.slice();
  queueCursor = anchoredIdx >= 0 ? anchoredIdx : clampNumber(cursor, 0, queue.length - 1);
  queueWindow = Math.floor(queueCursor / QUEUE_WINDOW) * QUEUE_WINDOW;
  queueSource = source;
  sessionPrevStack = [];
  suppressNextPrevPush = false;
  for (const track of queue) if (track.cover) covers.set(track.id, track.cover);
  mirrorQueue = reduceQueue(emptyQueueState<Track>(), {
    type: "setQueue",
    tracks: queue,
    nowId: idOfTrack(queue[queueCursor]),
  });
  projectStoreToLegacy();
  projectWall();
  updateSourceNav();
  saveCurrentPlatformQueueSnapshot();
  // 换队列时优先把当前墙面与导航立刻刷新；次要元数据探测延后 120ms，避免切音源帧卡顿
  window.setTimeout(() => void prefetchSongLevels(), 120);
  warmCoverImages(queue, 20);
  // 开机是从 localStorage 直接 setQueue 的，走不到 switchSource，预载必须挂在这里
  if (source === "daily" || source === "radar" || source === "heart" || source === "roam") {
    prefetchOtherSources(source);
  }
}

/** 顶部音源按钮的选中态 + 液态滑动下划线 */
function syncSourceNavIndicator() {
  const nav = document.querySelector<HTMLElement>(".source-nav");
  if (!nav) return;
  let indicator = nav.querySelector<HTMLElement>(".source-nav-indicator");
  if (!indicator) {
    indicator = document.createElement("i");
    indicator.className = "source-nav-indicator";
    indicator.setAttribute("aria-hidden", "true");
    nav.append(indicator);
  }
  const active = nav.querySelector<HTMLElement>('button[aria-pressed="true"]');
  if (!active || active.offsetWidth === 0) {
    indicator.style.opacity = "0";
    return;
  }
  indicator.style.opacity = "1";
  indicator.style.width = `${active.offsetWidth}px`;
  indicator.style.transform = `translate3d(${active.offsetLeft}px, 0, 0)`;
}

function updateSourceNav() {
  const hubOpen = Boolean(discoverHubRef?.isOpen);
  const localOpen = isLocalVaultOpen();
  document.querySelectorAll<HTMLElement>(".source-nav [data-source]").forEach((button) => {
    button.setAttribute("aria-pressed", String(!hubOpen && !localOpen && button.dataset.source === queueSource));
  });
  const playlistsBtn = document.querySelector<HTMLElement>(".source-playlists");
  if (playlistsBtn) {
    // 歌单广场为独立全屏舞台：仅当歌单广场真实打开时才高亮，冷启动或停在 3D 矩阵播放歌单队列时绝不误选中
    playlistsBtn.setAttribute("aria-pressed", String(hubOpen));
  }
  const localBtn = document.querySelector<HTMLElement>("#nav-local");
  if (localBtn) {
    localBtn.setAttribute("aria-pressed", String(localOpen || (!hubOpen && queueSource === "local")));
  }
  requestAnimationFrame(syncSourceNavIndicator);
  // 心动/漫游每次都出新的，按钮就叫“换一批”；每日推荐/雷达一天一份，叫“同步”
  const refresh = document.querySelector<HTMLElement>(".source-refresh");
  if (refresh) {
    // 收藏/歌单/本地队列没有“同步/换一批”的语义，直接收起按钮（点顶栏「本地」即可进入本地磁带柜）
    refresh.hidden = queueSource === "saved" || queueSource === "playlist" || queueSource === "local";
    const batch = queueSource === "heart" || queueSource === "roam";
    const iconEl = refresh.querySelector<HTMLElement>(".source-refresh-icon");
    if (iconEl) iconEl.textContent = "↻";
    const label = refresh.querySelector<HTMLElement>(".source-refresh-label");
    if (label) label.textContent = batch ? "换一批" : "同步";
    refresh.title = batch ? "换一批（丢弃缓存重新生成）" : "同步今日内容";
    refresh.dataset.mode = batch ? "batch" : "sync";
  }
}

/** cursor 挪动后同步窗口；窗口真的换了返回 true（矩阵整组刷新） */
function syncQueueWindow(): boolean {
  if (!queue.length) return false;
  const next = Math.floor(queueCursor / QUEUE_WINDOW) * QUEUE_WINDOW;
  if (next === queueWindow) return false;
  queueWindow = next;
  projectWall();
  return true;
}

/** cursor 落在当前窗口里的第几格 */
const queueSlot = () => clampNumber(queueCursor - queueWindow, 0, records.length - 1);

const QUEUE_SOURCE_LABEL: Record<QueueSource, string> = {
  daily: "每日推荐",
  search: "搜索结果",
  playlist: "歌单",
  radar: "雷达歌单",
  heart: "心动模式",
  roam: "漫游",
  saved: "收藏",
  local: "本地曲库",
};

const fmtTrackTime = (sec: number) => {
  const total = Math.max(0, Math.round(sec || 0));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

function accountTierForTrack(trackId?: number | null): AccountTier {
  if (!trackId || trackId > 0) return accountTier;
  const plat = platformOfTrackId(trackId);
  if (plat === "netease") return accountTier;
  const t = getCachedAltAccountTier(plat);
  if (t === "svip") return "svip";
  if (t === "vip" || t === "premium") return "vip";
  return "none";
}

function effectiveTrackFee(track?: { id?: number; fee?: number } | null): number | undefined {
  if (!track) return undefined;
  if (typeof track.id === "number" && track.id < 0) {
    const plat = platformOfTrackId(track.id);
    if (plat === "kugou") {
      const kg = getKugouTrackById(track.id);
      // 已实测 /privilege/lite 或运行时校准后的权威 fee 优先覆盖旧列表里的脏 fee
      if (kg?.qualitiesProbed && typeof kg.fee === "number") return kg.fee;
      if (typeof track.fee === "number") return track.fee;
      if (kg?.fee === 4) return 4;
      if (kg?.fee === 1 || kg?.isVipTrack) return 1;
      if (kg?.fee === 0) return 0;
      return undefined;
    }
    if (plat === "qq") {
      const qq = getQqTrackById(track.id);
      if (qq?.qualitiesProbed && typeof qq.fee === "number") return qq.fee;
      if (typeof track.fee === "number") return track.fee;
      if (qq?.fee === 4) return 4;
      if (qq?.fee === 1) return 1;
      if (qq?.fee === 0) return 0;
      return undefined;
    }
  }
  if (typeof track.fee === "number") return track.fee;
  return undefined;
}

/** 运行时播放实测双向校准 VIP/付费/免费标记（0=确认免费摘除假标，1=VIP，4=付费专辑）：同步全站状态与持久化并即时刷新 UI */
function markTrackFeeRuntime(trackId: number, fee: number) {
  if (fee !== 0 && fee !== 1 && fee !== 4) return;
  let changed = false;
  if (nowSong?.id === trackId && nowSong.fee !== fee) {
    nowSong = { ...nowSong, fee };
    changed = true;
  }
  let historyChanged = false;
  for (const list of [queue, songResults, guessSongs]) {
    for (let i = 0; i < list.length; i += 1) {
      if (list[i]?.id === trackId && list[i].fee !== fee) {
        list[i] = { ...list[i], fee };
        changed = true;
      }
    }
  }
  for (const p of PLAY_HISTORY_PLATFORMS) {
    const bucket = playHistoryBuckets[p];
    for (let i = 0; i < bucket.length; i += 1) {
      if (bucket[i]?.id === trackId && bucket[i].fee !== fee) {
        bucket[i] = { ...bucket[i], fee };
        changed = true;
        historyChanged = true;
      }
    }
  }
  if (historyChanged) persistPlayHistory();
  for (let i = 0; i < wallSlots.length; i += 1) {
    const s = wallSlots[i];
    if (s?.id === trackId && s.fee !== fee) {
      wallSlots[i] = { ...s, fee };
      changed = true;
    }
  }
  const sm = savedMeta.get(trackId);
  if (sm && sm.fee !== fee) {
    savedMeta.set(trackId, { ...sm, fee });
    persistSaved();
    changed = true;
  }
  if (trackId < 0) updateAltTrackFeeRuntime(trackId, fee);
  if (!changed) return;
  syncPlayerBar();
  applyCalloutBadge();
  renderQueuePanel(true);
  if (mode === "detail") renderDetail(false);
  discoverHubRef?.refreshPlayingState();
  artistViewRef?.refreshPlayingState();
  if (modal === "saved") renderSavedListNow();
  else if (modal === "search") renderResults(false);
}

function isVipOrPaidTrack(track?: { id?: number; fee?: number } | null): boolean {
  if (!track) return false;
  // Spotify 权限为账号级（Premium 全库可播、Free 全库不可流播），优先按当前 Premium 状态判断，不受历史残留 fee 干扰
  if (typeof track.id === "number" && track.id < 0 && platformOfTrackId(track.id) === "spotify") {
    return getCachedAltAccountTier("spotify") !== "premium";
  }
  const fee = effectiveTrackFee(track);
  if (fee === 1 || fee === 4) return true;
  return false;
}

function shouldShowTrack(track?: { id?: number; fee?: number } | null): boolean {
  if (prefs.showVipTracks) return true;
  return !isVipOrPaidTrack(track);
}

function filterTracksByVipPref(tracks: Track[]): { list: Track[]; hiddenCount: number } {
  if (prefs.showVipTracks || !tracks.length) return { list: tracks, hiddenCount: 0 };
  const kept = tracks.filter((t) => shouldShowTrack(t));
  if (!kept.length) {
    return { list: tracks, hiddenCount: 0 };
  }
  return { list: kept, hiddenCount: tracks.length - kept.length };
}

/** 收费信息：全四平台统一简洁标示——VIP 曲目与 Spotify Free 曲目一律显示「VIP」，付费专辑显示「付费」，免费曲目不显示 */
function vipInfo(
  fee?: number,
  tier: AccountTier = accountTier,
  trackPlat?: MusicPlatform,
): { text: string; locked: boolean } | null {
  if (trackPlat === "spotify") {
    return tier === "vip" || tier === "svip" ? null : { text: "VIP", locked: false };
  }
  if (fee === 1) {
    return { text: "VIP", locked: false };
  }
  if (fee === 4) return { text: "付费", locked: false };
  // fee === 8 表示标准音质免费可完整播完（仅高品需 VIP）；不显示标记
  return null;
}

function vipBadge(fee?: number, tierOrTrackId?: AccountTier | number): string {
  const isTrackId = typeof tierOrTrackId === "number";
  const tier = isTrackId ? accountTierForTrack(tierOrTrackId) : (tierOrTrackId ?? accountTier);
  const plat = isTrackId ? platformOfTrackId(tierOrTrackId) : undefined;
  const info = vipInfo(fee, tier, plat);
  return info ? `<span class="vip-tag vip-tag--pill">${info.text}</span>` : "";
}

/** 矩阵里选中卡片的标题旁也显示收费标记（优先读取当前选中/悬停槽位，避免显示上一首播歌的错位标签） */
function applyCalloutBadge(slotIndex = selected) {
  const el = document.getElementById("callout-vip");
  if (!el) return;
  const cur = wallSlots[slotIndex] ?? queue[queueCursor];
  const plat = cur?.id ? platformOfTrackId(cur.id) : undefined;
  const info = vipInfo(effectiveTrackFee(cur), accountTierForTrack(cur?.id), plat);
  if (!info) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  el.textContent = info.text;
  el.classList.toggle("locked", info.locked);
}

/** 上一次渲染的行内容指纹：数据没变就不重建 DOM（按钮不会在指针下被换掉） */
let queueRenderKey = "";
/** 行列表真实重建次数（调试用：验证“数据没变不重建”） */
let queueRenderCount = 0;

/**
 * 队列行的点击一律委托到 #queue-list（这个容器永远不重建）。
 * 逐行 addEventListener 在列表重建后会全部失效，表现为“点一下没反应，再点一下又好了”。
 */
let queueDelegated = false;
let queueReorderActive = false;
let suppressQueueScrollToCurrent = false;
function bindQueueDelegation(list: HTMLOListElement) {
  if (queueDelegated) return;
  queueDelegated = true;
  attachQueueLongPressReorder(list, {
    canDrag: () => queue.length >= 2 && !trackCtxMenu,
    onActiveChange: (active) => {
      queueReorderActive = active;
    },
    onLiftSound: () => audio.play("ui-tick"),
    onStepSound: () => audio.play("ui-tick"),
    onCommit: (from, to) => {
      const moved = queue[from];
      if (!moved || from === to) return;
      suppressQueueScrollToCurrent = true;
      dispatch({ type: "reorder", from, to });
      suppressQueueScrollToCurrent = false;
      flashQueueRow(moved.id);
    },
  });
  list.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const action = target.closest<HTMLButtonElement>("[data-queue-action]");
    if (action) {
      const index = Number(action.dataset.queueIndex);
      const track = queue[index];
      if (!track) return;
      if (action.dataset.queueAction === "play") playQueueRow(index);
      else if (action.dataset.queueAction === "next") {
        dispatch({ type: "moveToNext", id: track.id });
        flashQueueRow(track.id);
      } else if (action.dataset.queueAction === "like") toggleQueueLike(track, action);
      else if (action.dataset.queueAction === "remove") handleQueueRemoveClick(index, action);
      return;
    }
    const row = target.closest<HTMLButtonElement>(".q-main[data-queue-index]");
    if (row) jumpToQueue(Number(row.dataset.queueIndex));
  });
  list.addEventListener("contextmenu", (event) => {
    const target = event.target as HTMLElement;
    const rowEl = target.closest<HTMLElement>(".q-row");
    const mainBtn = rowEl?.querySelector<HTMLButtonElement>(".q-main[data-queue-index]");
    if (!mainBtn) return;
    const index = Number(mainBtn.dataset.queueIndex);
    const track = queue[index];
    if (!track) return;
    event.preventDefault();
    openTrackContextMenu(event, track, {
      queueIndex: index,
      playlistCtx: queueSource === "playlist" ? activePlaylistCtx : null,
    });
  });
}

/** 队列行悬停动作的图标（与播放条同一套 .pb-glyph 尺寸/描边） */
const QUEUE_GLYPH_PLAY =
  '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.4v13.2L18.6 12z"/></svg>';
const QUEUE_GLYPH_NEXT =
  '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M5.2 5.6v12.8L14.6 12z"/><rect x="16" y="5.6" width="2.2" height="12.8" rx="1"/></svg>';
const QUEUE_GLYPH_LIKE =
  '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:1.7"><path d="M12 20.2S4.6 15.6 4.6 10.5A4.2 4.2 0 0 1 12 7.4a4.2 4.2 0 0 1 7.4 3.1c0 5.1-7.4 9.7-7.4 9.7z" stroke-linejoin="round"/></svg>';
/** 已收藏：实心心，比只换颜色明显 */
const QUEUE_GLYPH_LIKE_ON =
  '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.2S4.6 15.6 4.6 10.5A4.2 4.2 0 0 1 12 7.4a4.2 4.2 0 0 1 7.4 3.1c0 5.1-7.4 9.7-7.4 9.7z"/></svg>';
const QUEUE_GLYPH_REMOVE =
  '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round"><path d="M7.5 7.5l9 9M16.5 7.5l-9 9"/></svg>';
const QUEUE_GLYPH_PAUSE =
  '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="5.4" width="3.4" height="13.2" rx="1.1"/><rect x="13.6" y="5.4" width="3.4" height="13.2" rx="1.1"/></svg>';
/** 正在取播放地址时的转圈（和“同步”按钮同一个 keyframes） */
const QUEUE_GLYPH_SPIN =
  '<svg class="pb-glyph q-spin" viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:2"><path d="M12 4.6a7.4 7.4 0 1 1-6.9 4.7" stroke-linecap="round"/></svg>';
/** 播放条收起/展开：一条短横 + 方向箭头，比纯箭头更好认 */
const PB_COLLAPSE_ICON =
  '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:2.1"><path d="M6 9l6 6 6-6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const PB_EXPAND_ICON =
  '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:2.1"><path d="M6 15l6-6 6 6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** 正在解析播放地址的歌曲：那一行的 ▶ 显示转圈，点完立刻有回应 */
let pendingPlayId: number | null = null;
let queuePlaySig = "";

/**
 * 队列行的 ▶ 跟真实播放状态走：转圈（取地址中）/ ⏸（这首正在放）/ ▶。
 * 用户报“点了不知道成功没”，第一步就是让按钮自己变成状态显示。
 */
function syncQueuePlayIcons() {
  const list = document.querySelector<HTMLOListElement>("#queue-list");
  if (!list) return;
  const signature = `${nowSong?.id ?? 0}|${playIntent}|${songAudio.paused}|${Boolean(songAudio.src)}|${pendingPlayId ?? 0}|${queueRenderCount}`;
  if (signature === queuePlaySig) return;
  queuePlaySig = signature;
  const playing = playIntent && !songAudio.paused && Boolean(songAudio.src);
  list.querySelectorAll<HTMLButtonElement>(".q-main[data-queue-index]").forEach((row) => {
    const track = queue[Number(row.dataset.queueIndex)];
    const button = row.parentElement?.querySelector<HTMLButtonElement>('[data-queue-action="play"]');
    if (!track || !button) return;
    const own = nowSong?.id === track.id;
    const state = own && pendingPlayId === track.id ? "loading" : own && playing ? "pause" : "play";
    if (button.dataset.state === state) return;
    button.dataset.state = state;
    button.innerHTML = state === "loading" ? QUEUE_GLYPH_SPIN : state === "pause" ? QUEUE_GLYPH_PAUSE : QUEUE_GLYPH_PLAY;
    button.title = state === "loading" ? "正在获取播放地址…" : state === "pause" ? "暂停" : "播放";
    button.setAttribute("aria-label", button.title);
  });
}

/** 让某一行闪一下：排队/切歌这类“位置变了”的动作给个可见回执 */
function flashQueueRow(id: number) {
  const list = document.querySelector<HTMLOListElement>("#queue-list");
  const index = queue.findIndex((track) => track.id === id);
  if (!list || index < 0) return;
  const row = list.querySelector<HTMLElement>(`.q-main[data-queue-index="${index}"]`)?.closest<HTMLElement>(".q-row");
  if (!row) return;
  row.classList.remove("flash");
  void row.offsetWidth; // 重排一次，动画才能重播
  row.classList.add("flash");
  window.setTimeout(() => row.classList.remove("flash"), 900);
}

function animateRestoreQueueRow(id: number) {
  const list = document.querySelector<HTMLOListElement>("#queue-list");
  const index = queue.findIndex((track) => track.id === id);
  if (!list || index < 0) return;
  const row = list.querySelector<HTMLElement>(`.q-main[data-queue-index="${index}"]`)?.closest<HTMLElement>(".q-row");
  if (!row) return;
  row.classList.remove("is-restoring");
  void row.offsetWidth;
  row.classList.add("is-restoring");
  window.setTimeout(() => row.classList.remove("is-restoring"), 280);
}

/** 播不了（没地址/取地址失败）时把那一行的 ▶ 标红，别只在控制台里说 */
function markQueuePlayFailed(id: number) {
  const list = document.querySelector<HTMLOListElement>("#queue-list");
  const index = queue.findIndex((track) => track.id === id);
  if (!list || index < 0) return;
  const button = list.querySelector<HTMLButtonElement>(`.q-actions [data-queue-index="${index}"][data-queue-action="play"]`);
  if (!button) return;
  button.classList.add("failed");
  button.title = "这首暂时播不了";
  window.setTimeout(() => {
    button.classList.remove("failed");
    syncQueuePlayIcons();
  }, 1600);
}

/** 行上的 ▶：已经在放这首 = 播放/暂停；别的歌 = 切过去播 */
function playQueueRow(index: number) {
  const track = queue[index];
  if (!track) return;
  if (track.id === nowSong?.id && songAudio.src) {
    toggleSongPlay();
    flashQueueRow(track.id);
    return;
  }
  jumpToQueue(index);
  flashQueueRow(track.id);
}

/** 队列侧栏：现在播放 + 完整列表（封面 + 歌名/歌手 + 时长） */
function renderQueuePanel(force = false) {
  syncPlayerBar();
  const panel = document.querySelector<HTMLElement>("#queue-panel");
  const list = document.querySelector<HTMLOListElement>("#queue-list");
  if (!panel || !list) return;
  const source = document.querySelector<HTMLElement>("#queue-source");
  const count = document.querySelector<HTMLElement>("#queue-count");
  if (source) source.textContent = QUEUE_SOURCE_LABEL[queueSource];
  if (count) count.textContent = `${String(queue.length).padStart(2, "0")} 首`;
  const localManageBtn = document.querySelector<HTMLElement>("#queue-local-manage");
  if (localManageBtn) localManageBtn.hidden = queueSource !== "local";
  const footText = document.querySelector<HTMLElement>("#queue-foot-text");
  const footMode = document.querySelector<HTMLElement>("#queue-foot-mode");
  if (footText) footText.textContent = queue.length ? `第 ${queueCursor + 1} / ${queue.length} 首` : "队列为空";
  if (footMode) footMode.textContent = currentLoop();
  if (!panel.classList.contains("open")) return;

  const current = queue[queueCursor];
  const now = document.querySelector<HTMLElement>("#queue-now");
  if (now) {
    const cover = current ? thumbUrl(covers.get(current.id) ?? current.cover, 120) : null;
    if (cover) {
      now.dataset.accentCover = cover;
      const cachedRgb = prefs.albumAccent ? albumColorCache.get(accentCacheKey(cover)) : undefined;
      if (cachedRgb) {
        const tuned = tuneMorandiAccent(cachedRgb).join(", ");
        now.style.setProperty("--row-accent-rgb", tuned);
        now.style.setProperty("--row-accent-color", `rgb(${tuned})`);
        now.dataset.rowAccent = "1";
      } else {
        delete now.dataset.rowAccent;
        now.style.setProperty("--row-accent-rgb", "255, 255, 255");
        now.style.setProperty("--row-accent-color", "rgb(255, 255, 255)");
      }
    } else {
      delete now.dataset.accentCover;
      delete now.dataset.rowAccent;
      now.style.removeProperty("--row-accent-rgb");
      now.style.removeProperty("--row-accent-color");
    }
    now.innerHTML = current
      ? `<span class="q-now-cover">${cover ? `<img src="${escapeHtml(cover)}" alt="" decoding="async" />` : ""}</span>` +
        `<span class="q-now-text"><span class="q-now-label">正在播放</span>` +
        `<strong>${escapeHtml(current.name)}</strong><span>${escapeHtml(current.artist)}</span></span>` +
        `<span class="q-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>` +
        // 纯装饰进度条：不可拖动，只跟播放时钟走
        `<span class="q-now-progress" aria-hidden="true"><i></i></span>`
      : `<span class="q-now-text"><span class="q-now-label">队列为空</span></span>`;
    syncQueueNowProgress();
    hydrateRowCoverAccents(now.parentElement ?? now);
  }

  // 行内容指纹：队列顺序/当前行/收藏数没变就不重建列表，
  // 否则异步回调（补时长、补封面）会在用户按住行按钮的瞬间把节点换掉 → 点击丢失
  const renderKey = `${queueSource}|${queueCursor}|${queue.length}|${likedSetsVersion}|${queue.map((track) => track.id).join(",")}`;
  void ensureQueueDurations();
  if (!force && renderKey === queueRenderKey) return;
  queueRenderKey = renderKey;
  queueRenderCount += 1;

  const upcoming = Math.max(0, queue.length - 1 - queueCursor);
  const ownedPl = queueSource === "playlist" && activePlaylistCtx?.owned ? activePlaylistCtx : null;
  const removeTitle = ownedPl ? `从「${ownedPl.name}」或队列移出` : "从当前队列移出";
  const row = (track: Track, index: number) => {
    const isCurrent = index === queueCursor;
    const cover = thumbUrl(covers.get(track.id) ?? track.cover, 96);
    const liked = isTrackLiked(track.id);
    return (
      `<li class="q-row${isCurrent ? " current" : ""}"${rowAccentAttrs(cover)}>` +
      `<span class="q-row-grip" data-queue-grip="1" title="按住拖动调整顺序" aria-hidden="true">` +
      `<svg width="11" height="14" viewBox="0 0 12 16" fill="currentColor">` +
      `<circle cx="3.6" cy="4.2" r="1.15"/><circle cx="8.4" cy="4.2" r="1.15"/>` +
      `<circle cx="3.6" cy="8" r="1.15"/><circle cx="8.4" cy="8" r="1.15"/>` +
      `<circle cx="3.6" cy="11.8" r="1.15"/><circle cx="8.4" cy="11.8" r="1.15"/>` +
      `</svg></span>` +
      `<button type="button" class="q-main" data-queue-index="${index}">` +
      `<span class="q-cover">${cover ? `<img src="${escapeHtml(cover)}" alt="" draggable="false" loading="lazy" decoding="async" />` : `<span class="q-cover-fallback">♪</span>`}</span>` +
      `<span class="q-info"><span class="q-name-row"><span class="q-name">${escapeHtml(track.name)}</span>${vipBadge(effectiveTrackFee(track), track.id)}</span>` +
      `<span class="q-artist-row"><span class="q-artist">${escapeHtml(track.artist)}</span></span></span>` +
      `<span class="q-time">${fmtTrackTime(track.duration)}</span></button>` +
      `<span class="q-actions">` +
      `<button type="button" class="q-action" data-queue-action="play" data-queue-index="${index}" title="播放" aria-label="播放">${QUEUE_GLYPH_PLAY}</button>` +
      `<button type="button" class="q-action" data-queue-action="next" data-queue-index="${index}" title="下一首播放" aria-label="下一首播放">${QUEUE_GLYPH_NEXT}</button>` +
      `<button type="button" class="q-action${liked ? " on" : ""}" data-queue-action="like" data-queue-index="${index}" title="${liked ? "取消喜欢" : "喜欢"}" aria-label="${liked ? "取消喜欢" : "喜欢"}" aria-pressed="${liked}">${liked ? QUEUE_GLYPH_LIKE_ON : QUEUE_GLYPH_LIKE}</button>` +
      `<button type="button" class="q-action is-remove" data-queue-action="remove" data-queue-index="${index}" title="${escapeHtml(removeTitle)}" aria-label="${escapeHtml(removeTitle)}">${QUEUE_GLYPH_REMOVE}</button>` +
      `</span></li>`
    );
  };

  list.innerHTML =
    queue.map((track, index) => row(track, index)).join("") +
    (upcoming > 0
      ? `<li class="queue-tail"><span>共 ${queue.length} 首</span><span>接下来 ${upcoming} 首</span></li>`
      : "");

  bindQueueDelegation(list);
  syncQueuePlayIcons();
  hydrateRowCoverAccents(list);
  if (!suppressQueueScrollToCurrent) {
    const currentRow = list.querySelector<HTMLElement>(".q-row.current");
    if (currentRow) currentRow.scrollIntoView({ block: "center", inline: "nearest" });
  }
}

/** 补到时长后就地改这一行的时间，不重建列表（重建会丢正在按的按钮） */
function updateQueueRowTime(track: Track) {
  const panel = document.querySelector<HTMLElement>("#queue-panel");
  const list = document.querySelector<HTMLOListElement>("#queue-list");
  if (!panel?.classList.contains("open") || !list || !track.duration) return;
  const index = queue.findIndex((item) => item.id === track.id);
  if (index < 0) return;
  const time = list.querySelector<HTMLElement>(`.q-main[data-queue-index="${index}"] .q-time`);
  if (time) time.textContent = fmtTrackTime(track.duration);
}

/** 只有开场动画完全结束并进入主界面后，才允许呼出左侧播放队列侧边栏 */
function canOpenQueueSidebar(): boolean {
  return started && ready && mode !== "boot";
}

let syncQueueAutoHidePollingFn: (() => void) | null = null;
let syncQuickAutoHidePollingFn: (() => void) | null = null;

function toggleQueuePanel(force?: boolean) {
  const panel = document.querySelector<HTMLElement>("#queue-panel");
  if (!panel) return;
  const open = force === undefined ? !panel.classList.contains("open") : force;
  if (open && !canOpenQueueSidebar()) return;
  panel.classList.toggle("open", open);
  // 面板收起时，把挂在面板里的菜单一起带走，别让它留在场景上
  if (!open && loopMenuAnchor && panel.contains(loopMenuAnchor)) closeLoopMenu();
  if (open) renderQueuePanel(true); // 打开时强制重建：关闭期间的数据变化不会进指纹
  syncQueueAutoHidePollingFn?.();
}

/**
 * 队列行 / 搜索结果 / 收藏页上的红心切换：统一走严格云端收藏（绝不写入本地假收藏）。
 */
function toggleQueueLike(track: Track, button: HTMLElement) {
  void toggleCloudFavorite(track, { button });
}

/** 队列里缺时长的歌（收藏接口不给 dt）：批量补一次，只就地改时间，不重建列表 */
const durationPending = new Set<number>();
async function ensureQueueDurations() {
  const missing = queue.filter((track) => !track.duration && !durationPending.has(track.id));
  if (!missing.length) return;
  for (const track of missing) durationPending.add(track.id);
  for (let index = 0; index < missing.length; index += 50) {
    const batch = missing.slice(index, index + 50);
    try {
      const details = await fetchSongDetails(batch.map((track) => track.id));
      for (const detail of details) {
        const target = batch.find((track) => track.id === detail.id);
        if (!target) continue;
        target.duration = target.duration || detail.duration;
        target.album = target.album || detail.album;
        target.fee = target.fee ?? detail.fee;
        if (!target.cover && detail.cover) covers.set(target.id, detail.cover);
      }
    } catch {
      /* 单批失败不影响其他 */
    }
  }
  const panel = document.querySelector<HTMLElement>("#queue-panel");
  const list = document.querySelector<HTMLOListElement>("#queue-list");
  if (!panel?.classList.contains("open") || !list) return;
  // 只改时间文本：重建列表会把滚动位置拉回当前行，用户正在翻的列表会跳
  list.querySelectorAll<HTMLButtonElement>(".q-main[data-queue-index]").forEach((row) => {
    const track = queue[Number(row.dataset.queueIndex)];
    const time = row.querySelector<HTMLElement>(".q-time");
    if (track?.duration && time) time.textContent = fmtTrackTime(track.duration);
  });
}

/** 左侧边缘抽屉：鼠标靠近可呼出，离开时长按用户自定义设置决定 */
function setupQueueHover() {
  const panel = document.querySelector<HTMLElement>("#queue-panel");
  const handle = document.querySelector<HTMLElement>("#queue-edge");
  if (!panel || !handle) return;
  panel.addEventListener("pointerenter", () => {
    if (!canOpenQueueSidebar()) return;
    toggleQueuePanel(true);
  });
  handle.addEventListener("pointerenter", () => {
    if (!prefs.queueEdgeHover || !canOpenQueueSidebar()) return;
    toggleQueuePanel(true);
  });
  // 实时追踪指针坐标：从屏幕最外侧边界穿过 14px 悬浮缝隙直到面板内缘整片区域视为连续安全区，绝不因鼠标落在缝隙里误触发收起
  let ptrX = Number.NaN;
  let ptrY = Number.NaN;
  window.addEventListener(
    "pointermove",
    (e) => {
      ptrX = e.clientX;
      ptrY = e.clientY;
    },
    { passive: true },
  );
  document.documentElement.addEventListener("pointerleave", (e) => {
    // 鼠标一直贴在最左侧屏幕边界（clientX <= 6）时绝不清空坐标，防止侧边栏反直觉收起
    if (e.clientX <= 6 && e.clientY >= 0 && e.clientY <= window.innerHeight) {
      ptrX = 0;
      ptrY = e.clientY;
      return;
    }
    ptrX = Number.NaN;
    ptrY = Number.NaN;
  });

  const pointerInLeftSafeZone = () => {
    if (!Number.isFinite(ptrX) || !Number.isFinite(ptrY)) return false;
    // 只要指针一直贴在最左侧 16px 边缘，左侧栏永远不收起
    if (ptrX >= 0 && ptrX <= 16) return true;
    const rect = panel.getBoundingClientRect();
    return ptrX >= 0 && ptrX <= rect.right + 2 && ptrY >= rect.top - 8 && ptrY <= rect.bottom + 8;
  };

  let closedAt = 0;
  let autoHideTimer: number | undefined;
  const stopAutoHideTimer = () => {
    if (autoHideTimer !== undefined) {
      window.clearInterval(autoHideTimer);
      autoHideTimer = undefined;
    }
    closedAt = 0;
  };
  const syncAutoHideTimer = () => {
    const shouldPoll =
      !desktopInBackground && panel.classList.contains("open") && prefs.queueAutoHideSec > 0;
    if (!shouldPoll) {
      stopAutoHideTimer();
      return;
    }
    if (autoHideTimer !== undefined) return;
    autoHideTimer = window.setInterval(() => {
      if (desktopInBackground || !panel.classList.contains("open") || prefs.queueAutoHideSec <= 0) {
        stopAutoHideTimer();
        return;
      }
      if (panel.matches(":hover") || handle.matches(":hover") || pointerInLeftSafeZone()) {
        closedAt = 0;
        return;
      }
      // 从面板里打开的循环菜单：仅当指针停留在菜单上或滑块刚切换尚未落位时暂缓收起，移开后正常自动关闭
      if (
        loopMenu &&
        loopMenuAnchor &&
        panel.contains(loopMenuAnchor) &&
        (loopMenu.matches(":hover") || Number(loopMenu.dataset.holdUntil || 0) > performance.now())
      ) {
        closedAt = 0;
        return;
      }
      if (trackCtxMenu || queueReorderActive) {
        closedAt = 0;
        return;
      }
      if (!closedAt) closedAt = performance.now();
      if (performance.now() - closedAt < prefs.queueAutoHideSec * 1000) return;
      stopAutoHideTimer();
      toggleQueuePanel(false);
    }, 80);
  };
  syncQueueAutoHidePollingFn = syncAutoHideTimer;
  panel.addEventListener("pointerenter", () => (closedAt = 0));
  handle.addEventListener("pointerenter", () => (closedAt = 0));
}

/** 每个音源抓到的队列缓存在这里：切回去直接用，不再请求、不再重新下载封面 */
type SourceData = { tracks: Track[]; playlistId: number | null; savedAt?: number };
const SOURCE_CACHE_KEY = "rhine-source-cache-v2";
const SOURCE_CACHE_TTL_MS = 15 * 60_000;
const sourceCache = new Map<string, SourceData>();
const sourceInflight = new Map<string, Promise<SourceData>>();
const warmedCoverUrls = new Set<string>();

try {
  const rawSources = JSON.parse(sessionStorage.getItem(SOURCE_CACHE_KEY) ?? "{}");
  if (rawSources && typeof rawSources === "object") {
    const now = Date.now();
    for (const [k, v] of Object.entries(rawSources as Record<string, SourceData>)) {
      if (v && Array.isArray(v.tracks) && v.tracks.length && (!v.savedAt || now - v.savedAt < SOURCE_CACHE_TTL_MS)) {
        sourceCache.set(k, v);
      }
    }
  }
} catch {
  /* ignore */
}

let sourceCachePersistTimer: number | undefined;
function persistSourceCache() {
  if (sourceCachePersistTimer !== undefined) return;
  sourceCachePersistTimer = window.setTimeout(() => {
    sourceCachePersistTimer = undefined;
    try {
      const payload: Record<string, SourceData> = {};
      for (const [k, v] of sourceCache.entries()) {
        if (k === "daily" || k === "radar" || k === "roam" || k === "heart") {
          payload[k] = { tracks: v.tracks.slice(0, 60), playlistId: v.playlistId, savedAt: v.savedAt ?? Date.now() };
        }
      }
      sessionStorage.setItem(SOURCE_CACHE_KEY, JSON.stringify(payload));
    } catch {
      /* ignore */
    }
  }, 500);
}

/** 通用后台分批预解码图片 URL 进浏览器缓存（每批 4 张，不阻塞主线程与音频） */
function warmImageUrls(rawUrls: Array<string | undefined | null>, size = 96, maxCount = 24) {
  if (size >= 48) preloadCoverAccents(rawUrls, Math.max(maxCount, 28));
  const urls: string[] = [];
  for (const raw of rawUrls) {
    if (urls.length >= maxCount) break;
    if (!raw) continue;
    const sized = thumbUrl(raw, size);
    if (sized && !warmedCoverUrls.has(sized)) {
      if (warmedCoverUrls.size > 240) warmedCoverUrls.clear();
      warmedCoverUrls.add(sized);
      urls.push(sized);
    }
  }
  if (!urls.length) return;
  let offset = 0;
  const pump = () => {
    const chunk = urls.slice(offset, offset + 4);
    offset += 4;
    for (const url of chunk) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.src = url;
    }
    if (offset < urls.length) window.setTimeout(pump, 70);
  };
  window.setTimeout(pump, 40);
}

/** 后台分批预热封面图片：直接把精确匹配的 220px 磁带封面预解码进 3D 图集内存，同时预热 96px 列表缩略图与莫兰迪氛围主色 */
function warmCoverImages(tracks: Track[], maxCount = 40) {
  const urls220: string[] = [];
  const rawList: string[] = [];
  for (const track of tracks) {
    if (urls220.length >= maxCount) break;
    const raw = track.cover ?? covers.get(track.id);
    if (!raw) continue;
    cacheCover(track.id, raw);
    const u220 = thumbUrl(raw, 220);
    if (u220) urls220.push(u220);
    rawList.push(raw);
  }
  if (urls220.length) prewarmArrayCovers(urls220);
  warmImageUrls(rawList, 96, Math.min(maxCount, 24));
  preloadCoverAccents(rawList, maxCount);
}

let sourceRequestId = 0;
/** 同步按钮的最短转圈时长：正好一圈，避免快请求一闪而过、看着像没反应 */
const SOURCE_BUSY_MIN_MS = 900;

const sourceKey = (source: string) => {
  const plat = activePrimaryPlatform();
  return source === "heart" ? `${plat}:heart:${queue[queueCursor]?.id ?? 0}` : `${plat}:${source}`;
};

function getCachedSource(source: string): SourceData | undefined {
  const plat = activePrimaryPlatform();
  return sourceCache.get(sourceKey(source)) ?? sourceCache.get(`${plat}:${source}`);
}

function storeCachedSource(source: string, data: SourceData, targetPlat?: MusicPlatform) {
  const plat = targetPlat ?? activePrimaryPlatform();
  const stamped: SourceData = { ...data, savedAt: Date.now() };
  const key = source === "heart" && !targetPlat ? sourceKey(source) : `${plat}:${source}`;
  sourceCache.set(key, stamped);
  if (source === "heart") sourceCache.set(`${plat}:heart`, stamped);
  persistSourceCache();
  warmCoverImages(data.tracks, Math.min(QUEUE_WINDOW, 16));
}

function clearSourceCacheForPlatform(plat: MusicPlatform) {
  const prefix = `${plat}:`;
  for (const key of [...sourceCache.keys()]) {
    if (key.startsWith(prefix)) sourceCache.delete(key);
  }
  persistSourceCache();
}

const PREWARM_STALE_MS = 15 * 60_000;
const prewarmingPlatforms = new Set<MusicPlatform>();

/** 后台错峰静默预热单个平台的每日推荐 + 前排封面 + VIP 权限，确保切换主音源 0ms 秒开 */
function prewarmPlatformDaily(plat: MusicPlatform, force = false) {
  if (!isPlatformLoggedIn(plat)) return;
  if (plat === "kugou") {
    prewarmKugouLikedMeta();
    void detectAltAccountTier("kugou", force).then(() => refreshAltTierViews());
  } else if (plat === "qq") {
    void detectAltAccountTier("qq", force).then(() => refreshAltTierViews());
  }
  const existing = sourceCache.get(`${plat}:daily`);
  if (!force && existing && existing.tracks.length && existing.savedAt && Date.now() - existing.savedAt < PREWARM_STALE_MS) {
    return;
  }
  if (prewarmingPlatforms.has(plat)) return;
  prewarmingPlatforms.add(plat);
  void (async () => {
    try {
      let tracks: Track[] = [];
      if (plat === "netease") {
        tracks = await fetchDailySongs();
      } else if (plat === "kugou") {
        const items = await kugouFetchRecommend();
        tracks = items.map((k) => ({
          id: k.id,
          name: k.name,
          artist: k.artist,
          album: k.album,
          cover: k.cover,
          duration: k.duration,
          fee: k.fee,
        }));
      } else if (plat === "qq") {
        const items = await qqFetchRecommend();
        tracks = items.map((q) => ({
          id: q.id,
          name: q.name,
          artist: q.artist,
          album: q.album,
          cover: q.cover,
          duration: q.duration,
          fee: q.fee,
        }));
      } else if (plat === "spotify") {
        const items = await spotifyFetchRecommend();
        tracks = items.map((s) => ({
          id: s.id,
          name: s.name,
          artist: s.artist,
          album: s.album,
          cover: s.cover,
          duration: s.duration,
        }));
      }
      if (tracks.length) {
        storeCachedSource("daily", { tracks, playlistId: null }, plat);
      }
    } catch {
      /* 后台预热静默容错 */
    } finally {
      prewarmingPlatforms.delete(plat);
    }
  })();
}

function prewarmAllConnectedPlatforms() {
  // 仅预热当前激活的主音源，其余 3 平台保持 0 模块休眠，切换或打开账号中心时无缝唤醒
  const p = activePrimaryPlatform();
  if (isPlatformLoggedIn(p)) prewarmPlatformDaily(p, false);
}

function setSourceBusy(busy: boolean) {
  const button = document.querySelector<HTMLElement>(".source-refresh");
  if (!button) return;
  button.classList.toggle("busy", busy);
  // 读屏/自动化可读的忙碌态；视觉上的“…”来自 CSS，不额外改文字（会被 updateSourceNav 覆盖）
  button.setAttribute("aria-busy", String(busy));
}

function activePrimaryPlatform(): MusicPlatform {
  return loadMultiAuth().primaryPlatform;
}

/** 只负责取数据，不碰界面（同源并发请求自动合并去重） */
async function loadSource(source: string, reroll = false): Promise<SourceData> {
  const plat = activePrimaryPlatform();
  const inflightKey = `${plat}:${source}:${reroll ? "1" : "0"}`;
  if (!reroll && sourceInflight.has(inflightKey)) {
    return sourceInflight.get(inflightKey)!;
  }
  const task = (async () => {
    if (plat === "kugou") {
      if (source === "radar") {
        const radars = await fetchPlatformRadarPlaylists("kugou");
        if (radars.length) {
          const idx = reroll ? Math.floor(Math.random() * Math.min(radars.length, 6)) : 0;
          const tracks = await kugouFetchPlaylistTracks(radars[idx].id);
          if (tracks.length) {
            return {
              tracks: tracks.map((k) => ({
                id: k.id,
                name: k.name,
                artist: k.artist,
                album: k.album,
                cover: k.cover,
                duration: k.duration,
                fee: k.fee,
              })),
              playlistId: null,
            };
          }
        }
      }
      if (source === "heart") {
        const kgBucket = readSavedBucket("kugou");
        const seedPool = kgBucket.ids.length ? kgBucket.ids : queue.filter((t) => platformOfTrackId(t.id) === "kugou").map((t) => t.id);
        const seedId = seedPool.length ? seedPool[reroll ? Math.floor(Math.random() * seedPool.length) : 0] : null;
        if (seedId) {
          const sims = await fetchPlatformSimilarSongs("kugou", seedId);
          if (sims.length) {
            return {
              tracks: sims.map((k) => ({
                id: k.id,
                name: k.name,
                artist: k.artist,
                album: k.album,
                cover: k.cover,
                duration: k.duration,
                fee: k.fee,
              })),
              playlistId: null,
            };
          }
        }
      }
      if (source === "roam" || source === "heart") {
        const fm = await kugouFetchPersonalFm();
        if (fm.length) {
          return {
            tracks: fm.map((k) => ({
              id: k.id,
              name: k.name,
              artist: k.artist,
              album: k.album,
              cover: k.cover,
              duration: k.duration,
              fee: k.fee,
            })),
            playlistId: null,
          };
        }
      }
      const items = await kugouFetchRecommend();
      if (!items.length) throw new Error("酷狗未返回推荐歌曲，请确认 3012 服务已启动或登录酷狗账号");
      return {
        tracks: items.map((k) => ({
          id: k.id,
          name: k.name,
          artist: k.artist,
          album: k.album,
          cover: k.cover,
          duration: k.duration,
          fee: k.fee,
        })),
        playlistId: null,
      };
    }
    if (plat === "qq") {
      if (source === "radar") {
        const radars = await fetchPlatformRadarPlaylists("qq");
        if (radars.length) {
          const idx = reroll ? Math.floor(Math.random() * Math.min(radars.length, 6)) : 0;
          const tracks = await qqFetchPlaylistTracks(radars[idx].id);
          if (tracks.length) {
            return {
              tracks: tracks.map((q) => ({
                id: q.id,
                name: q.name,
                artist: q.artist,
                album: q.album,
                cover: q.cover,
                duration: q.duration,
                fee: q.fee,
              })),
              playlistId: null,
            };
          }
        }
      }
      if (source === "heart") {
        const qqBucket = readSavedBucket("qq");
        const seedPool = qqBucket.ids.length ? qqBucket.ids : queue.filter((t) => platformOfTrackId(t.id) === "qq").map((t) => t.id);
        const seedId = seedPool.length ? seedPool[reroll ? Math.floor(Math.random() * seedPool.length) : 0] : null;
        if (seedId) {
          const sims = await fetchPlatformSimilarSongs("qq", seedId);
          if (sims.length) {
            return {
              tracks: sims.map((q) => ({
                id: q.id,
                name: q.name,
                artist: q.artist,
                album: q.album,
                cover: q.cover,
                duration: q.duration,
                fee: q.fee,
              })),
              playlistId: null,
            };
          }
        }
      }
      const items = await qqFetchRecommend();
      if (!items.length) throw new Error("QQ 音乐未返回曲目，请确认 3013 服务已启动");
      const mapped = items.map((q) => ({
        id: q.id,
        name: q.name,
        artist: q.artist,
        album: q.album,
        cover: q.cover,
        duration: q.duration,
        fee: q.fee,
      }));
      return {
        tracks: source === "roam" || reroll ? shuffled(mapped) : mapped,
        playlistId: null,
      };
    }
    if (plat === "spotify") {
      if (!isPlatformLoggedIn("spotify")) {
        throw new Error("请先在音源与账号枢纽授权登录 Spotify");
      }
      if (source === "radar") {
        const made = await spotifyFetchMadeForYou(12);
        if (made.length) {
          const idx = reroll ? Math.floor(Math.random() * Math.min(made.length, 6)) : 0;
          const tracks = await spotifyFetchPlaylistTracks(made[idx].id, 80);
          if (tracks.length) {
            return {
              tracks: tracks.map((s) => ({
                id: s.id,
                name: s.name,
                artist: s.artist,
                album: s.album,
                cover: s.cover,
                duration: s.duration,
              })),
              playlistId: null,
            };
          }
        }
      }
      if (source === "heart" || source === "roam") {
        const spBucket = readSavedBucket("spotify");
        const curTrack = queue[queueCursor];
        let seedId: number | null =
          source === "roam" && curTrack && platformOfTrackId(curTrack.id) === "spotify"
            ? curTrack.id
            : null;
        if (!seedId && spBucket.ids.length) {
          seedId = spBucket.ids[reroll ? Math.floor(Math.random() * spBucket.ids.length) : 0];
        }
        if (!seedId) {
          const spInQueue = queue.filter((t) => platformOfTrackId(t.id) === "spotify");
          if (spInQueue.length) seedId = spInQueue[0].id;
        }
        if (seedId) {
          const radio = await spotifyFetchRadioTracks(seedId, 30);
          if (radio.length) {
            return {
              tracks: radio.map((s) => ({
                id: s.id,
                name: s.name,
                artist: s.artist,
                album: s.album,
                cover: s.cover,
                duration: s.duration,
              })),
              playlistId: null,
            };
          }
        }
      }
      const items = await spotifyFetchRecommend();
      if (!items.length) throw new Error("Spotify 未返回曲目，请确认 3014 服务已启动且账号已授权");
      const mapped = items.map((s) => ({
        id: s.id,
        name: s.name,
        artist: s.artist,
        album: s.album,
        cover: s.cover,
        duration: s.duration,
      }));
      return {
        tracks: source === "roam" || reroll ? shuffled(mapped) : mapped,
        playlistId: null,
      };
    }
    if (source === "daily") {
      return { tracks: await fetchDailySongs(), playlistId: null };
    }
    if (source === "radar") {
      const { playlistId, tracks } = await fetchRadarTracks(60);
      return { tracks, playlistId };
    }
    if (source === "roam") {
      if (!localStorage.getItem("cookie")) throw new Error("漫游需要先登录网易云");
      return { tracks: await fetchPersonalFm(), playlistId: null };
    }
    if (source === "heart") {
      if (!localStorage.getItem("cookie")) throw new Error("心动模式需要先登录网易云");
      // 心动模式只支持自己的普通歌单，官方/雷达歌单会返回 400
      const ctx = await resolveHeartbeatContext(queue[queueCursor]?.id, reroll);
      return { tracks: await fetchHeartbeat(ctx.seedId, ctx.playlistId, 8), playlistId: ctx.playlistId };
    }
    throw new Error("未知音源");
  })();
  sourceInflight.set(inflightKey, task);
  try {
    return await task;
  } finally {
    sourceInflight.delete(inflightKey);
  }
}

/** 把一份队列铺到矩阵上（重活延后 1 帧，消除切换瞬间的掉帧卡顿） */
function applySource(source: QueueSource, data: SourceData, options?: { background?: boolean }) {
  if (!data.tracks.length) throw new Error("这个音源没有返回歌曲");
  queuePlaylistId = data.playlistId;
  const { list: filteredTracks } = filterTracksByVipPref(data.tracks);
  if (!filteredTracks.length) throw new Error("这个音源没有可播放曲目");
  const isBackground = Boolean(options?.background);
  if (isBackground && mode === "detail") {
    const curId = nowSong?.id ?? queue[queueCursor]?.id;
    const keepIdx = curId !== undefined ? filteredTracks.findIndex((t) => t.id === curId) : -1;
    if (keepIdx < 0) return;
    setQueue(filteredTracks, keepIdx, source);
    const keepSlot = clampNumber(keepIdx - queueWindow, 0, Math.max(0, records.length - 1));
    selected = keepSlot;
    columnMemory[fileLocation(keepSlot).lane] = keepSlot;
    scene?.select(keepSlot);
    syncSticker(keepSlot);
    updateSelection();
    syncIdMirrors();
    renderDetail();
    window.setTimeout(() => void fillCoversForQueue(), 90);
    return;
  }
  const t0 = performance.now();
  setQueue(filteredTracks, 0, source);
  const t1 = performance.now();
  if (mode === "detail") {
    clearDetailDiscoverTimers();
    detailReturnToDiscover = false;
    syncDetailBackButtonLabel();
    jumpToQueue(0);
    ensureDetailContentVisible(true);
  } else {
    select(0);
  }
  const t2 = performance.now();
  window.setTimeout(() => void fillCoversForQueue(), 90);
  (window as unknown as { __switchTiming?: unknown }).__switchTiming = {
    source,
    setQueue: Math.round(t1 - t0),
    select: Math.round(t2 - t1),
    total: Math.round(t2 - t0),
    tracks: data.tracks.length,
  };
}

const sameTrackList = (a: Track[], b: Track[]) =>
  a.length === b.length && a.every((track, index) => track.id === b[index].id);

// 四个顶部音源并行极速预载：首屏后并发拉取未缓存音源，并把全部 40 张 220px 封面预解码进 3D 图集缓存
const PREFETCH_SOURCES: QueueSource[] = ["daily", "radar", "roam", "heart"];
let prefetchBatchRunning = false;

function prefetchOtherSources(current: string, forceRestart = false) {
  // 已有持久化缓存的音源立刻把 220px 封面送进 3D 图集内存缓存，零等待！
  for (const source of PREFETCH_SOURCES) {
    const hit = getCachedSource(source);
    if (hit) warmCoverImages(hit.tracks, QUEUE_WINDOW);
  }
  if (prefetchBatchRunning && !forceRestart) return;
  const pending = PREFETCH_SOURCES.filter((source) => {
    if (source === current || getCachedSource(source)) return false;
    if ((source === "roam" || source === "heart") && !localStorage.getItem("cookie")) return false;
    return true;
  });
  if (!pending.length) return;
  prefetchBatchRunning = true;
  window.setTimeout(() => {
    void Promise.allSettled(
      pending.map(async (source) => {
        if (getCachedSource(source)) return;
        const data = await loadSource(source);
        if (data.tracks.length) storeCachedSource(source, data);
      }),
    ).finally(() => {
      prefetchBatchRunning = false;
    });
  }, forceRestart ? 120 : 180);
  if (forceRestart) {
    window.setTimeout(() => discoverHubRef?.prefetch(true), 260);
  }
}

/** 鼠标悬停顶部音源按钮即刻预拉数据与封面，点下去 0 等待秒切 */
function bindSourceHoverPrefetch() {
  document.querySelectorAll<HTMLElement>(".source-nav [data-source]").forEach((btn) => {
    btn.addEventListener("pointerenter", () => {
      const src = btn.dataset.source;
      if (!src || src === queueSource) return;
      const existing = getCachedSource(src);
      if (existing) {
        warmCoverImages(existing.tracks, 24);
        return;
      }
      if ((src === "roam" || src === "heart") && !localStorage.getItem("cookie")) return;
      void loadSource(src)
        .then((data) => {
          if (data.tracks.length) storeCachedSource(src, data);
        })
        .catch(() => {
          /* ignore */
        });
    });
  });
}

/** 顶部音源切换：命中缓存直接铺矩阵，刷新才重新请求，全程带清晰切换状态提示 */
async function switchSource(source: string, force = false) {
  if (source === "local") {
    void openLocalVault();
    return;
  }
  if (!isPlatformModEnabled(activePrimaryPlatform())) {
    notify("当前未启用在线音源模组 · 可在「设置 → 音源模组」导入");
    return;
  }
  clearDetailDiscoverTimers();
  if (discoverHubRef?.isOpen) discoverHubRef.close({ silent: true });
  if (isLocalVaultOpen()) closeLocalVault(true);
  if (artistViewRef?.isOpen) artistViewRef.close({ silent: true });
  if (commentDrawer.isOpen) commentDrawer.close();
  if (accountHub.isOpen) accountHub.close();
  const platShort = PLATFORM_META[activePrimaryPlatform()].shortName;
  const label = QUEUE_SOURCE_LABEL[source as QueueSource] ?? source;
  const cached = getCachedSource(source);
  if (cached && !force) {
    try {
      queueSource = source as QueueSource;
      updateSourceNav();
      requestAnimationFrame(() => {
        try {
          applySource(source as QueueSource, cached);
          prefetchOtherSources(source);
          notify(`已切换至【${platShort} · ${label}】· ${cached.tracks.length} 首`);
          // SWR 保鲜：缓存超过 15 分钟时先 0ms 瞬开，后台静默拉取最新列表
          if (cached.savedAt && Date.now() - cached.savedAt > PREWARM_STALE_MS) {
            const curPlat = activePrimaryPlatform();
            void loadSource(source, false)
              .then((fresh) => {
                if (!fresh.tracks.length || activePrimaryPlatform() !== curPlat) return;
                storeCachedSource(source, fresh, curPlat);
                if (queueSource === source && !sameTrackList(cached.tracks, fresh.tracks)) {
                  applySource(source as QueueSource, fresh, { background: true });
                }
              })
              .catch(() => {});
          }
        } catch (error) {
          notify(`切换【${platShort} · ${label}】失败：${error instanceof Error ? error.message : "加载失败"}`);
        }
      });
    } catch (error) {
      notify(`切换【${platShort} · ${label}】失败：${error instanceof Error ? error.message : "加载失败"}`);
    }
    return;
  }
  const requestId = ++sourceRequestId;
  setSourceBusy(true);
  notify(`正在切换至【${platShort} · ${label}】…`);
  const busyStart = performance.now();
  const fetchStart = performance.now();
  try {
    const data = await loadSource(source, force);
    if (requestId !== sourceRequestId) return; // 期间又切了别的音源，丢弃这次结果
    const fetchMs = Math.round(performance.now() - fetchStart);
    if (!data.tracks.length) throw new Error("未返回可播放曲目");
    const wasSync = source === "daily" || source === "radar";
    if (force && wasSync && cached && sameTrackList(cached.tracks, data.tracks)) {
      storeCachedSource(source, data);
      notify(`【${platShort} · ${label}】今日内容没有变化（${data.tracks.length} 首）`);
      return;
    }
    storeCachedSource(source, data);
    applySource(source as QueueSource, data);
    prefetchOtherSources(source);
    (window as unknown as { __lastFetchMs?: number }).__lastFetchMs = fetchMs;
    notify(`已切换至【${platShort} · ${label}】· ${data.tracks.length} 首${force ? "（已更新）" : ""}`);
  } catch (error) {
    if (requestId === sourceRequestId) {
      notify(`切换【${platShort} · ${label}】失败：${error instanceof Error ? error.message : "请检查服务或登录状态"}`);
    }
  } finally {
    if (requestId === sourceRequestId) {
      const remain = Math.max(0, SOURCE_BUSY_MIN_MS - (performance.now() - busyStart));
      if (remain === 0) setSourceBusy(false);
      else window.setTimeout(() => {
        if (requestId === sourceRequestId) setSourceBusy(false);
      }, remain);
    }
  }
}

/** 漫游是“边播边取”：快播到尾部时再要一批，追加到队列末尾 */
let roamLoading = false;
async function maybeExtendRoam() {
  if (queueSource !== "roam" || roamLoading) return;
  const remaining = queue.length - 1 - queueCursor;
  if (remaining > 1) return;
  roamLoading = true;
  const plat = activePrimaryPlatform();
  try {
    let batch: Track[] = [];
    if (plat === "netease") {
      batch = await fetchPersonalFm();
    } else if (plat === "kugou") {
      batch = await kugouFetchPersonalFm();
    } else if (plat === "qq") {
      batch = await qqFetchRecommend();
    } else if (plat === "spotify") {
      batch = await spotifyFetchRecommend();
    }
    if (activePrimaryPlatform() !== plat) return;
    const known = new Set(queue.map((track) => track.id));
    const fresh = batch.filter((track) => !known.has(track.id));
    if (!fresh.length) return;
    for (const track of fresh) if (track.cover) covers.set(track.id, track.cover);
    dispatch({ type: "append", tracks: fresh });
  } catch {
    /* 网络抖动时保持现有队列，下次切歌再试 */
  } finally {
    roamLoading = false;
  }
}

/** 实时定位当前实际在播曲目在 queue 中的真实下标，杜绝过期游标导致上一首算回当前歌 */
function currentQueueAnchorIndex(): number {
  if (!queue.length) return -1;
  if (nowSong) {
    const liveIdx = queue.findIndex((t) => t.id === nowSong!.id);
    if (liveIdx >= 0) return liveIdx;
  }
  return clampNumber(queueCursor, 0, queue.length - 1);
}

/** 统一上一首 / 下一首入口（播放栏 / 媒体键 / 命令面板 / 托盘共用），支持真实回退栈与随机切歌 */
function stepQueueTrack(delta: -1 | 1) {
  if (!queue.length) return;
  if (mode === "detail") scene?.pulseDeckButton(delta < 0 ? "rew" : "ff");
  const anchor = currentQueueAnchorIndex();
  const curId = nowSong?.id ?? queue[anchor]?.id ?? null;

  if (queue.length === 1) {
    suppressNextPrevPush = delta < 0;
    jumpToQueue(0);
    notify("当前队列仅 1 首曲目，已重新开始播放");
    return;
  }

  if (delta < 0) {
    suppressNextPrevPush = true;
    while (sessionPrevStack.length > 0) {
      const prevId = sessionPrevStack.pop()!;
      if (prevId === curId) continue;
      const idx = queue.findIndex((t) => t.id === prevId);
      if (idx >= 0 && idx !== anchor) {
        jumpToQueue(idx);
        return;
      }
    }
    jumpToQueue((anchor - 1 + queue.length) % queue.length);
    return;
  }

  if (currentLoop() === "随机播放") {
    let next = anchor;
    let guard = 0;
    do {
      next = Math.floor(Math.random() * queue.length);
      guard += 1;
    } while (next === anchor && guard < 20);
    if (queueSource === "roam") void maybeExtendRoam();
    jumpToQueue(next);
    return;
  }
  if (queueSource === "roam") void maybeExtendRoam();
  jumpToQueue((anchor + 1) % queue.length);
}

/** 点队列里某一行或上一首/下一首：音频 0ms 切歌，特写视图下执行「下沉归位 → 矩阵横移 → 新带升起」运镜 */
function jumpToQueue(index: number) {
  if (!queue.length) return;
  window.clearTimeout(selectPlayTimer);
  window.clearTimeout(selectPrewarmTimer);
  pendingPlay = null;
  const targetIdx = clampNumber(index, 0, queue.length - 1);
  const target = queue[targetIdx];
  if (!target) return;
  const prevSlot = selected;
  if (mirrorQueue.tracks.findIndex((t) => t.id === target.id) < 0) {
    mirrorQueue = reduceQueue(emptyQueueState<Track>(), {
      type: "setQueue",
      tracks: queue,
      nowId: target.id,
    });
    projectStoreToLegacy();
    projectWall();
  } else {
    dispatch({ type: "play", id: target.id });
  }
  const slot = queueSlot();
  const track = target;

  // 特写模式且底层 3D 真正在前台可见、切到不同磁带时，才走三段式物理退带换带运镜（遮罩/托盘态绝不挂起 .is-swapping）
  const canSwap3D =
    mode === "detail" &&
    slot !== prevSlot &&
    Boolean(scene) &&
    !desktopInBackground &&
    !discoverHubRef?.isOpen &&
    !accountHub.isOpen &&
    !commentDrawer.isOpen &&
    !immersiveLyrics.blocksBackground3D &&
    !(immersiveLyrics.isOpen && immersiveSceneOverride === "archive") &&
    motionActive("detailTransition");

  if (canSwap3D && scene) {
    const detailContent = document.getElementById("detail-content");
    clearDetailSwapGuard();
    detailContent?.classList.add("is-swapping");
    const started = scene.swapDetailTrack(slot, {
      onMidpoint: () => {
        columnMemory[fileLocation(slot).lane] = slot;
        selected = slot;
        activeTab = prefs.defaultDetailTab;
        syncSticker(slot);
        updateSelection();
        if (mode === "detail") renderDetail();
      },
      onRise: () => {
        clearDetailSwapGuard();
        if (mode === "detail" && (!scene || scene.detailVisibility >= 0.85)) {
          ensureDetailContentVisible(true);
        }
      },
    });
    if (started) {
      detailSwapWatchdogTimer = window.setTimeout(() => {
        detailSwapWatchdogTimer = undefined;
        ensureDetailContentVisible(true);
      }, 1350);
      renderQueuePanel();
      syncIdMirrors();
      if (track) void playSong(track);
      return;
    }
    clearDetailSwapGuard();
  }

  clearDetailSwapGuard();
  columnMemory[fileLocation(slot).lane] = slot;
  selected = slot;
  activeTab = prefs.defaultDetailTab;
  scene?.select(slot);
  syncSticker(slot);
  updateSelection();
  // 用户主动从队列换歌也算重新进特写：重新盖一次黑条
  if (mode === "detail") {
    renderDetail();
    ensureDetailContentVisible(false);
  }
  renderQueuePanel();
  syncIdMirrors();
  if (track) void playSong(track);
}

// 调试用：队列状态 / 跳转 / 模拟放完（打包前清理）
(window as unknown as { __beat?: unknown }).__beat = () => getBeatState();
(window as unknown as { __beatTick?: unknown }).__beatTick = (ms: number) => {
  tickBeat(ms, songAudio.currentTime);
  updateBeatHud();
  syncBeatGlow();
  return getBeatState();
};
(window as unknown as { __beatSet?: unknown }).__beatSet = (pulse: number, level: number, active = true) => {
  scene?.setBeat(pulse, level, active);
  return getBeatState();
};
(window as unknown as { __quality?: unknown }).__quality = () => {
  const plat = activeQualityPlatform();
  const songId = currentQualitySongId();
  const prefInfo = getPlatformQualityPrefInfo(plat);
  return {
    plat,
    pref: prefInfo.key,
    prefLabel: prefInfo.label,
    isAuto: prefInfo.isAuto,
    key: activeTrackQuality?.actualKey ?? prefInfo.key,
    label: activeTrackQuality?.actualLabel ?? prefInfo.label,
    index: qualityIndexValue(),
    songId,
    meta: songId ? songMaxLevel.get(songId) ?? null : null,
    activeTrackQuality,
    barLabel: document.querySelector("#pb-quality")?.textContent ?? null,
  };
};

/** ?beat 时左下角显示分析器读数：条形 = 低频能量，闪点 = 拍点（只在调试时出现） */
let beatHud: HTMLElement | null = null;
function updateBeatHud() {
  if (!new URLSearchParams(location.search).has("beat")) return;
  if (!beatHud) {
    beatHud = document.createElement("div");
    beatHud.style.cssText =
      "position:fixed;left:20px;bottom:20px;z-index:9999;font:11px/1.5 ui-monospace,monospace;" +
      "color:rgba(29,26,22,.72);background:rgba(255,255,255,.72);border:1px solid rgba(0,0,0,.12);" +
      "border-radius:8px;padding:8px 10px;pointer-events:none;min-width:150px";
    document.body.append(beatHud);
  }
  const s = getBeatState();
  const bars = Math.round(s.level * 24);
  beatHud.innerHTML =
    `<div>level ${s.level.toFixed(3)} ${"█".repeat(bars)}${"·".repeat(Math.max(0, 24 - bars))}</div>` +
    `<div>pulse ${s.pulse.toFixed(2)} ${s.pulse > 0.6 ? "●" : "○"}  onsets ${s.onsets}  gap ${s.gap.toFixed(2)}s</div>` +
    `<div>${s.mode}${s.mode === "map" ? ` ${s.bpm}bpm / ${s.total}拍` : ""}  ${s.context}</div>`;
}

/** V5 音频联动状态：36 频段频谱缓冲 + 专辑封面取色缓存 + 微粒子爆裂 */
const spectrumBands = new Float32Array(36);
let spectrumDisplayRgb = "155, 114, 71";
let spectrumLightWaveTopRgb = "230, 198, 158";
let spectrumLightWaveRgb = "208, 162, 108";
let spectrumLightWaveBaseRgb = "168, 116, 62";
let spectrumLightWaveCoreRgb = "122, 74, 30";
const albumColorCache = new Map<string, [number, number, number]>();
const albumPaletteCache = new Map<string, CoverColorProfile>();
const ALBUM_COLOR_STORAGE_KEY = "rhine-cover-accents-v1";
const ALBUM_PALETTE_STORAGE_KEY = "rhine-cover-palettes-v3";
const ALBUM_COLOR_MAX_PERSIST = 600;
let albumColorPersistTimer = 0;

function isHex6(v: unknown): v is string {
  return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
}

function loadPersistedAlbumColors() {
  try {
    const raw = localStorage.getItem(ALBUM_COLOR_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === "object") {
        for (const [k, v] of Object.entries(parsed)) {
          if (
            Array.isArray(v) &&
            v.length === 3 &&
            typeof v[0] === "number" &&
            typeof v[1] === "number" &&
            typeof v[2] === "number"
          ) {
            albumColorCache.set(k, [v[0], v[1], v[2]]);
          }
        }
      }
    }
  } catch {
    /* ignore corrupt cache */
  }
  try {
    const rawPal = localStorage.getItem(ALBUM_PALETTE_STORAGE_KEY);
    if (rawPal) {
      const parsedPal = JSON.parse(rawPal) as Record<string, unknown>;
      if (parsedPal && typeof parsedPal === "object") {
        for (const [k, v] of Object.entries(parsedPal)) {
          if (v && typeof v === "object") {
            const p = v as Record<string, unknown>;
            if (isHex6(p.dominant) && isHex6(p.vibrant) && isHex6(p.secondary)) {
              const rawQ = p.quadrants;
              const quadrants =
                Array.isArray(rawQ) && rawQ.length === 4 && rawQ.every(isHex6)
                  ? ([rawQ[0].toLowerCase(), rawQ[1].toLowerCase(), rawQ[2].toLowerCase(), rawQ[3].toLowerCase()] as [
                      string,
                      string,
                      string,
                      string,
                    ])
                  : undefined;
              albumPaletteCache.set(k, {
                dominant: p.dominant.toLowerCase(),
                vibrant: p.vibrant.toLowerCase(),
                secondary: p.secondary.toLowerCase(),
                ...(quadrants ? { quadrants } : {}),
                isMonochrome: Boolean(p.isMonochrome),
              });
            }
          }
        }
      }
    }
  } catch {
    /* ignore corrupt palette cache */
  }
}
loadPersistedAlbumColors();

function schedulePersistAlbumColors() {
  if (albumColorPersistTimer) return;
  albumColorPersistTimer = window.setTimeout(() => {
    albumColorPersistTimer = 0;
    try {
      const entries = [...albumColorCache.entries()];
      const trimmed =
        entries.length > ALBUM_COLOR_MAX_PERSIST
          ? entries.slice(entries.length - ALBUM_COLOR_MAX_PERSIST)
          : entries;
      const obj: Record<string, [number, number, number]> = {};
      for (const [k, v] of trimmed) obj[k] = v;
      localStorage.setItem(ALBUM_COLOR_STORAGE_KEY, JSON.stringify(obj));

      const palEntries = [...albumPaletteCache.entries()];
      const palTrimmed =
        palEntries.length > ALBUM_COLOR_MAX_PERSIST
          ? palEntries.slice(palEntries.length - ALBUM_COLOR_MAX_PERSIST)
          : palEntries;
      const palObj: Record<string, CoverColorProfile> = {};
      for (const [k, v] of palTrimmed) palObj[k] = v;
      localStorage.setItem(ALBUM_PALETTE_STORAGE_KEY, JSON.stringify(palObj));
    } catch {
      /* ignore quota error */
    }
  }, 900);
}
let lastAccentUrl = "";
let lastAccentRgb: [number, number, number] | null = null;
let lastBeatPulseWritten = -1;
let lastBeatLevelWritten = -1;

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

function writeAlbumAccent(rgb: [number, number, number] | null, hasCoverFallback = false) {
  const root = document.documentElement;
  const bar = playerBar;
  if (!prefs.albumAccent) {
    const fallback: [number, number, number] = prefs.colorTheme === "dark" ? [242, 245, 248] : [255, 255, 255];
    spectrumDisplayRgb = fallback.join(", ");
    spectrumLightWaveTopRgb = "232, 204, 168";
    spectrumLightWaveRgb = "210, 168, 116";
    spectrumLightWaveBaseRgb = "172, 124, 72";
    spectrumLightWaveCoreRgb = "126, 82, 38";
    root.style.setProperty("--album-accent", `rgb(${spectrumDisplayRgb})`);
    root.style.setProperty("--album-accent-rgb", spectrumDisplayRgb);
    root.style.setProperty("--album-accent-color", `rgb(${spectrumDisplayRgb})`);
    bar?.classList.remove("has-album-accent");
    return;
  }
  if (!rgb) {
    // 封面主色未加载完成时以柔和纯白兜底，避免突兀跳色或暖棕错色；提色完成后由 CSS @property 650ms 平滑渐变至原色
    const whiteRgb = "255, 255, 255";
    spectrumDisplayRgb = prefs.colorTheme === "dark" ? "238, 242, 246" : "180, 174, 166";
    spectrumLightWaveTopRgb = "232, 204, 168";
    spectrumLightWaveRgb = "210, 168, 116";
    spectrumLightWaveBaseRgb = "172, 124, 72";
    spectrumLightWaveCoreRgb = "126, 82, 38";
    root.style.setProperty("--album-accent", `rgb(${spectrumDisplayRgb})`);
    root.style.setProperty("--album-accent-rgb", whiteRgb);
    root.style.setProperty("--album-accent-color", "rgb(255, 255, 255)");
    bar?.classList.toggle("has-album-accent", hasCoverFallback);
    return;
  }
  const [h, s, l] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
  // 极度克制的莫兰迪低饱和调色：像胶片与纸张自然晕染，绝不出现荧光/粉红廉价感
  const tunedS = Math.min(0.38, Math.max(0.18, s * 0.65));
  const tunedL =
    prefs.colorTheme === "dark"
      ? Math.min(0.64, Math.max(0.5, l))
      : Math.min(0.46, Math.max(0.32, l));
  const tuned = hslToRgb(h, tunedS, tunedL);
  // 亮色模式下 1:1 复现暗色版鲜明的纵向明暗渐变层次：顶浅粉雾 → 中段清亮封面色 → 底部高纯度深彩核（彻底杜绝发灰发脏的黑底）
  const isMono = s < 0.08;
  const waveH = isMono ? 34 / 360 : h;
  const topS = isMono ? 0.36 : Math.min(0.62, Math.max(0.42, s * 0.82));
  const midS = isMono ? 0.42 : Math.min(0.68, Math.max(0.48, s * 0.9));
  const baseS = isMono ? 0.44 : Math.min(0.74, Math.max(0.54, s * 0.96));
  const coreS = isMono ? 0.44 : Math.min(0.78, Math.max(0.58, s * 1.0));
  spectrumLightWaveTopRgb = hslToRgb(waveH, topS, isMono ? 0.78 : Math.min(0.78, Math.max(0.70, l * 0.4 + 0.50))).join(", ");
  spectrumLightWaveRgb = hslToRgb(waveH, midS, isMono ? 0.65 : Math.min(0.66, Math.max(0.58, l * 0.45 + 0.36))).join(", ");
  spectrumLightWaveBaseRgb = hslToRgb(waveH, baseS, isMono ? 0.48 : Math.min(0.48, Math.max(0.40, l * 0.35 + 0.24))).join(", ");
  spectrumLightWaveCoreRgb = hslToRgb(waveH, coreS, isMono ? 0.34 : Math.min(0.33, Math.max(0.26, l * 0.25 + 0.16))).join(", ");
  spectrumDisplayRgb = tuned.join(", ");
  root.style.setProperty("--album-accent", `rgb(${spectrumDisplayRgb})`);
  root.style.setProperty("--album-accent-rgb", spectrumDisplayRgb);
  root.style.setProperty("--album-accent-color", `rgb(${spectrumDisplayRgb})`);
  bar?.classList.add("has-album-accent");
}

const albumColorInflight = new Map<string, Promise<[number, number, number] | null>>();
const albumPaletteInflight = new Map<string, Promise<CoverColorProfile | null>>();

function rgb255ToHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

function hexToRgb255(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, "");
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

function hueCircleDistDeg(a: number, b: number): number {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
}

function tuneMorandiAccent(rgb: [number, number, number], dark = prefs.colorTheme === "dark"): [number, number, number] {
  const [h, s, l] = rgbToHsl(rgb[0], rgb[1], rgb[2]);
  const tunedS = Math.min(0.42, Math.max(0.2, s * 0.68));
  const tunedL = dark ? Math.min(0.64, Math.max(0.5, l)) : Math.min(0.46, Math.max(0.32, l));
  return hslToRgb(h, tunedS, tunedL);
}

function accentCacheKey(url: string): string {
  return url.replace(/^http:\/\//i, "https://").replace(/[?&]param=\d+y\d+/i, "").replace(/[?&]_cors=1/i, "");
}

function accentSampleUrl(rawUrl: string): string {
  if (/^(data:|blob:|\/)/i.test(rawUrl)) return rawUrl;
  const clean = rawUrl.replace(/^http:\/\//i, "https://");
  if (/music\.126\.net/i.test(clean)) {
    const stripped = clean.replace(/([?&])param=\d+y\d+(&?)/i, (_m, p1, p2) => (p2 ? p1 : "")).replace(/[?&]$/, "");
    return `${stripped}${stripped.includes("?") ? "&" : "?"}param=64y64`;
  }
  if (/kugou\.com/i.test(clean) && clean.includes("{size}")) {
    return clean.replace(/\{size\}/gi, "64");
  }
  return clean.includes("_cors=") ? clean : `${clean}${clean.includes("?") ? "&" : "?"}_cors=1`;
}

/** 32x32 色相桶聚类 + 四象限空间采样提色：精准分离主氛围色 / 焦点色 / 副色与左上/右上/左下/右下 4 区域真实封面流光色 */
function sampleCoverPaletteFromImage(img: HTMLImageElement): CoverColorProfile | null {
  try {
    const size = 32;
    const half = size >> 1;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;

    const BINS = 24;
    const domW = new Float64Array(BINS);
    const vibW = new Float64Array(BINS);
    const rSum = new Float64Array(BINS);
    const gSum = new Float64Array(BINS);
    const bSum = new Float64Array(BINS);
    const rgbW = new Float64Array(BINS);

    // 4-quadrant spatial accumulators: 0=TL, 1=TR, 2=BL, 3=BR (chroma-weighted + all-pixel fallback)
    const qChromaR = new Float64Array(4);
    const qChromaG = new Float64Array(4);
    const qChromaB = new Float64Array(4);
    const qChromaW = new Float64Array(4);
    const qAllR = new Float64Array(4);
    const qAllG = new Float64Array(4);
    const qAllB = new Float64Array(4);
    const qAllW = new Float64Array(4);

    let opaqueCount = 0;
    let chromaCount = 0;
    let grayLumSum = 0;
    let totalDomW = 0;
    let totalVibW = 0;

    for (let y = 0; y < size; y += 1) {
      const qRow = y < half ? 0 : 2;
      for (let x = 0; x < size; x += 1) {
        const i = (y * size + x) * 4;
        if (data[i + 3] < 180) continue;
        opaqueCount += 1;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const [h01, sat, lit] = rgbToHsl(r, g, b);
        grayLumSum += lit;

        const qIdx = qRow + (x < half ? 0 : 1);
        qAllR[qIdx] += r;
        qAllG[qIdx] += g;
        qAllB[qIdx] += b;
        qAllW[qIdx] += 1;

        if (sat >= 0.11 && lit >= 0.08 && lit <= 0.93) {
          // Emphasize vivid pixels inside each quadrant so corners retain real color instead of averaging to mud
          const qw = (0.25 + sat * sat * 2.2) * Math.max(0.22, 1 - Math.abs(lit - 0.48) * 1.05);
          qChromaR[qIdx] += r * qw;
          qChromaG[qIdx] += g * qw;
          qChromaB[qIdx] += b * qw;
          qChromaW[qIdx] += qw;
        }

        if (sat < 0.12 || lit < 0.08 || lit > 0.93) continue;
        chromaCount += 1;

        const bin = Math.min(BINS - 1, Math.floor(h01 * BINS) % BINS);
        const midLitBell = Math.max(0.18, 1 - Math.abs(lit - 0.46) * 1.15);
        // Area + pleasant chroma weight for dominant atmosphere
        const dw = (0.32 + sat * 1.18) * midLitBell;
        // High-chroma focal weight for iconic vibrant accent
        const vw = sat * sat * (0.35 + sat * 0.65) * Math.max(0.12, 1 - Math.abs(lit - 0.50) * 1.25);
        domW[bin] += dw;
        vibW[bin] += vw;
        totalDomW += dw;
        totalVibW += vw;

        const cw = dw * 0.55 + vw * 0.85 + 0.02;
        rSum[bin] += r * cw;
        gSum[bin] += g * cw;
        bSum[bin] += b * cw;
        rgbW[bin] += cw;
      }
    }

    if (opaqueCount === 0) return null;

    const buildQuads = (fallbackHex: string, mono: boolean): [string, string, string, string] => {
      const out: string[] = [];
      for (let q = 0; q < 4; q += 1) {
        if (!mono && qChromaW[q] > 1.2) {
          out.push(rgb255ToHex(qChromaR[q] / qChromaW[q], qChromaG[q] / qChromaW[q], qChromaB[q] / qChromaW[q]));
        } else if (qAllW[q] > 0) {
          out.push(rgb255ToHex(qAllR[q] / qAllW[q], qAllG[q] / qAllW[q], qAllB[q] / qAllW[q]));
        } else {
          out.push(fallbackHex);
        }
      }
      return out as [string, string, string, string];
    };

    // Monochrome / B&W / Silver-gelatin cover detection (<6% chromatic pixels)
    if (chromaCount / opaqueCount < 0.06 || totalDomW < 0.4) {
      const avgL = Math.max(0.22, Math.min(0.78, grayLumSum / opaqueCount));
      const domRgb = hslToRgb(0, 0.02, avgL);
      const vibRgb = hslToRgb(0, 0.03, Math.min(0.84, avgL + 0.16));
      const secRgb = hslToRgb(0, 0.02, Math.max(0.26, avgL - 0.12));
      const domHex = rgb255ToHex(domRgb[0], domRgb[1], domRgb[2]);
      return {
        dominant: domHex,
        vibrant: rgb255ToHex(vibRgb[0], vibRgb[1], vibRgb[2]),
        secondary: rgb255ToHex(secRgb[0], secRgb[1], secRgb[2]),
        quadrants: buildQuads(domHex, true),
        isMonochrome: true,
      };
    }

    // Smooth bin scores across immediate neighbors (±15°) so hues straddling a bin edge don't split
    const clusterCentroid = (centerBin: number): { hex: string; hueDeg: number; sat: number; lit: number } => {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sw = 0;
      for (let off = -1; off <= 1; off += 1) {
        const idx = (centerBin + off + BINS) % BINS;
        const k = off === 0 ? 1.0 : 0.45;
        sr += rSum[idx] * k;
        sg += gSum[idx] * k;
        sb += bSum[idx] * k;
        sw += rgbW[idx] * k;
      }
      if (sw <= 1e-4) return { hex: "#c8c2b8", hueDeg: (centerBin + 0.5) * (360 / BINS), sat: 0.1, lit: 0.6 };
      const r = sr / sw;
      const g = sg / sw;
      const b = sb / sw;
      const [h01, s, l] = rgbToHsl(r, g, b);
      return { hex: rgb255ToHex(r, g, b), hueDeg: h01 * 360, sat: s, lit: l };
    };

    const domSmoothed = new Float64Array(BINS);
    const vibSmoothed = new Float64Array(BINS);
    for (let i = 0; i < BINS; i += 1) {
      const prev = (i + BINS - 1) % BINS;
      const next = (i + 1) % BINS;
      domSmoothed[i] = domW[i] + (domW[prev] + domW[next]) * 0.42;
      vibSmoothed[i] = vibW[i] + (vibW[prev] + vibW[next]) * 0.42;
    }

    // 1. Dominant atmosphere cluster
    let bestDomBin = 0;
    for (let i = 1; i < BINS; i += 1) {
      if (domSmoothed[i] > domSmoothed[bestDomBin]) bestDomBin = i;
    }
    const domCluster = clusterCentroid(bestDomBin);

    // 2. Iconic vibrant cluster (guard against tiny 1-pixel outlier specks)
    let bestVibBin = bestDomBin;
    let bestVibScore = -1;
    for (let i = 0; i < BINS; i += 1) {
      if (domSmoothed[i] < totalDomW * 0.025 && vibSmoothed[i] < totalVibW * 0.08) continue;
      if (vibSmoothed[i] > bestVibScore) {
        bestVibScore = vibSmoothed[i];
        bestVibBin = i;
      }
    }
    const vibCluster = clusterCentroid(bestVibBin);

    // 3. Real secondary cluster present on the cover (hue-separated >=42° from vibrant & carrying >=7% share)
    let bestSecBin = -1;
    let bestSecScore = -1;
    for (let i = 0; i < BINS; i += 1) {
      const binHue = (i + 0.5) * (360 / BINS);
      if (hueCircleDistDeg(binHue, vibCluster.hueDeg) < 42) continue;
      const shareDom = domSmoothed[i] / Math.max(1e-4, totalDomW);
      const shareVib = vibSmoothed[i] / Math.max(1e-4, totalVibW);
      if (shareDom < 0.075 && shareVib < 0.085) continue;
      const score = shareDom * 0.55 + shareVib * 0.45;
      if (score > bestSecScore) {
        bestSecScore = score;
        bestSecBin = i;
      }
    }

    let secHex: string;
    if (bestSecBin >= 0) {
      secHex = clusterCentroid(bestSecBin).hex;
    } else if (hueCircleDistDeg(domCluster.hueDeg, vibCluster.hueDeg) >= 24) {
      secHex = domCluster.hex;
    } else {
      // Single-hue cover -> harmonious +26° analogous nuance (NEVER invented opposite blue!)
      const ana = hslToRgb(((domCluster.hueDeg + 26) % 360) / 360, Math.min(0.84, domCluster.sat * 0.90), Math.max(0.32, Math.min(0.68, domCluster.lit)));
      secHex = rgb255ToHex(ana[0], ana[1], ana[2]);
    }

    return {
      dominant: domCluster.hex,
      vibrant: vibCluster.hex,
      secondary: secHex,
      quadrants: buildQuads(domCluster.hex, false),
      isMonochrome: false,
    };
  } catch {
    return null;
  }
}

/** 共享 32x32 封面三色基因提色管线：直连 CORS 采样，失败自动回退本地 /img-proxy 代理，同时填充主色缓存 */
function extractCoverPalette(url: string): Promise<CoverColorProfile | null> {
  const key = accentCacheKey(url);
  const cached = albumPaletteCache.get(key);
  if (cached) return Promise.resolve(cached);
  const inflight = albumPaletteInflight.get(key);
  if (inflight) return inflight;

  const tryLoad = (src: string, useCors: boolean) =>
    new Promise<CoverColorProfile | null>((resolve) => {
      const img = new Image();
      if (useCors) img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.onload = () => resolve(sampleCoverPaletteFromImage(img));
      img.onerror = () => resolve(null);
      img.src = src;
    });

  const p = (async (): Promise<CoverColorProfile | null> => {
    const sampleUrl = accentSampleUrl(url);
    let chosen = await tryLoad(sampleUrl, true);
    if (!chosen && /^https?:\/\//i.test(url)) {
      const cleanForProxy = url.replace(/\{size\}/gi, "120");
      const proxied = `/img-proxy?url=${encodeURIComponent(cleanForProxy)}`;
      chosen = await tryLoad(proxied, false);
    }
    if (chosen) {
      albumPaletteCache.set(key, chosen);
      albumColorCache.set(key, hexToRgb255(chosen.vibrant));
      schedulePersistAlbumColors();
    }
    return chosen;
  })().finally(() => {
    albumPaletteInflight.delete(key);
  });

  albumPaletteInflight.set(key, p);
  return p;
}

/** 共享封面单主色提色入口（复用三色基因管线，供播放条与列表行光效 0 重复解码） */
function extractCoverAccent(url: string): Promise<[number, number, number] | null> {
  const key = accentCacheKey(url);
  const cachedPal = albumPaletteCache.get(key);
  if (cachedPal) return Promise.resolve(hexToRgb255(cachedPal.vibrant));
  const cached = albumColorCache.get(key);
  if (cached) return Promise.resolve(cached);
  const inflight = albumColorInflight.get(key);
  if (inflight) return inflight;

  const p = extractCoverPalette(url)
    .then((pal) => (pal ? hexToRgb255(pal.vibrant) : null))
    .finally(() => {
      albumColorInflight.delete(key);
    });

  albumColorInflight.set(key, p);
  return p;
}

const accentPreloadQueued = new Set<string>();
const accentPreloadQueue: string[] = [];
let accentPreloadActive = 0;
const ACCENT_PRELOAD_CONCURRENCY = 4;

function pumpCoverAccentPreload() {
  while (accentPreloadActive < ACCENT_PRELOAD_CONCURRENCY && accentPreloadQueue.length) {
    const nextUrl = accentPreloadQueue.shift();
    if (!nextUrl) break;
    const key = accentCacheKey(nextUrl);
    if (albumColorCache.has(key)) continue;
    accentPreloadActive += 1;
    void extractCoverAccent(nextUrl).finally(() => {
      accentPreloadActive -= 1;
      pumpCoverAccentPreload();
    });
  }
}

/** 后台静默并发预提封面主色（48px 极小缩略图 + localStorage 持久化），打开侧栏/歌单/喜欢列表 0ms 瞬出光效 */
function preloadCoverAccents(rawUrls: Array<string | undefined | null>, maxCount = 40) {
  if (!prefs.albumAccent) return;
  let added = 0;
  for (const raw of rawUrls) {
    if (added >= maxCount) break;
    if (!raw) continue;
    const key = accentCacheKey(raw);
    if (!key || albumColorCache.has(key) || accentPreloadQueued.has(key)) continue;
    accentPreloadQueued.add(key);
    accentPreloadQueue.push(raw);
    added += 1;
  }
  if (added > 0) pumpCoverAccentPreload();
}

/** 同步拼装行级封面光效 HTML 属性：命中缓存首帧直出原色，未命中先以柔和纯白兜底并在加载后平滑渐变 */
function rowAccentAttrs(rawUrl: string | null | undefined, extraStyle = ""): string {
  const tailStyle = extraStyle ? ` style="${extraStyle}"` : "";
  if (!rawUrl) return tailStyle;
  const escaped = escapeHtml(rawUrl);
  if (!prefs.albumAccent) return ` data-accent-cover="${escaped}"${tailStyle}`;
  const cached = albumColorCache.get(accentCacheKey(rawUrl));
  if (!cached) {
    return ` data-accent-cover="${escaped}" style="--row-accent-rgb:255, 255, 255;--row-accent-color:rgb(255, 255, 255)${extraStyle ? `;${extraStyle}` : ""}"`;
  }
  const tuned = tuneMorandiAccent(cached).join(", ");
  return ` data-accent-cover="${escaped}" data-row-accent="1" style="--row-accent-rgb:${tuned};--row-accent-color:rgb(${tuned})${extraStyle ? `;${extraStyle}` : ""}"`;
}

const rowAccentObserver =
  typeof IntersectionObserver !== "undefined"
    ? new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const el = entry.target as HTMLElement;
            rowAccentObserver?.unobserve(el);
            const url = el.dataset.accentCover;
            if (!url || !prefs.albumAccent) continue;
            void extractCoverAccent(url).then((rgb) => {
              if (!rgb || !el.isConnected || el.dataset.accentCover !== url) return;
              const tuned = tuneMorandiAccent(rgb).join(", ");
              el.style.setProperty("--row-accent-rgb", tuned);
              el.style.setProperty("--row-accent-color", `rgb(${tuned})`);
              el.dataset.rowAccent = "1";
            });
          }
        },
        { rootMargin: "360px 0px" },
      )
    : null;

/** 为容器内带 [data-accent-cover] 的曲目行注入防串色莫兰迪氛围主色（未就绪先纯白兜底，就绪后丝滑渐变为原色） */
function hydrateRowCoverAccents(container: ParentNode | null) {
  if (!container || !prefs.albumAccent) return;
  const targets = container.querySelectorAll<HTMLElement>("[data-accent-cover]");
  let eagerCount = 0;
  for (const el of targets) {
    const url = el.dataset.accentCover;
    if (!url) continue;
    const cached = albumColorCache.get(accentCacheKey(url));
    if (cached) {
      const tuned = tuneMorandiAccent(cached).join(", ");
      el.style.setProperty("--row-accent-rgb", tuned);
      el.style.setProperty("--row-accent-color", `rgb(${tuned})`);
      el.dataset.rowAccent = "1";
    } else if (eagerCount < 16 || !rowAccentObserver) {
      eagerCount += 1;
      void extractCoverAccent(url).then((rgb) => {
        if (!rgb || !el.isConnected || el.dataset.accentCover !== url) return;
        const tuned = tuneMorandiAccent(rgb).join(", ");
        el.style.setProperty("--row-accent-rgb", tuned);
        el.style.setProperty("--row-accent-color", `rgb(${tuned})`);
        el.dataset.rowAccent = "1";
      });
    } else {
      rowAccentObserver.observe(el);
    }
  }
}

function updateAlbumAccentFromCover(url: string | null, trackId: number | null = null) {
  if (!url) {
    lastAccentUrl = "";
    lastAccentRgb = null;
    writeAlbumAccent(null, false);
    immersiveLyrics.setCoverPalette(trackId, null, null);
    return;
  }
  const key = accentCacheKey(url);
  const cachedPal = albumPaletteCache.get(key);
  if (cachedPal) {
    immersiveLyrics.setCoverPalette(trackId, url, cachedPal);
  } else {
    // 即使关闭主界面封面流光，也独立为沉浸歌词「跟随封面」按 trackId 精准提取四象限色彩
    void extractCoverPalette(url).then((pal) => {
      if (pal) immersiveLyrics.setCoverPalette(trackId, url, pal);
    });
  }

  if (!prefs.albumAccent) {
    writeAlbumAccent(null, false);
    return;
  }
  if (url === lastAccentUrl) {
    writeAlbumAccent(lastAccentRgb, true);
    return;
  }
  lastAccentUrl = url;
  const cached = cachedPal ? hexToRgb255(cachedPal.vibrant) : albumColorCache.get(key);
  if (cached) {
    lastAccentRgb = cached;
    writeAlbumAccent(cached, true);
    return;
  }
  // 切歌但新封面未命中提色缓存：先柔和过渡到纯白兜底，提取完成后平滑渐变为封面原色
  lastAccentRgb = null;
  writeAlbumAccent(null, true);
  void extractCoverPalette(url).then((pal) => {
    if (lastAccentUrl !== url) return;
    const chosen = pal ? hexToRgb255(pal.vibrant) : null;
    lastAccentRgb = chosen;
    writeAlbumAccent(chosen, true);
    if (pal) immersiveLyrics.setCoverPalette(trackId, url, pal);
  });
}

/** 喜欢红心点击时的「星尘脉动」微粒爆裂（双层柔光环 + 6 颗不对称暖红/香槟金星尘） */
function spawnHeartBurst(anchor: HTMLElement | null) {
  if (!anchor || motionIsReduced()) return;
  anchor.classList.remove("is-heart-pop", "is-heart-unpop");
  void anchor.offsetWidth;
  anchor.classList.add("is-heart-pop");
  window.setTimeout(() => anchor.classList.remove("is-heart-pop"), 450);

  const rect = anchor.getBoundingClientRect();
  if (!rect.width && !rect.height) return;
  const layer = document.createElement("div");
  layer.className = "heart-burst-layer";
  layer.style.left = `${Math.round(rect.left + rect.width / 2)}px`;
  layer.style.top = `${Math.round(rect.top + rect.height / 2)}px`;
  const ring1 = document.createElement("span");
  ring1.className = "heart-burst-ring";
  const ring2 = document.createElement("span");
  ring2.className = "heart-burst-ring-2";
  layer.append(ring1, ring2);

  const sparks: Array<{ deg: number; dist: number; size: number; color: string; delay: number }> = [
    { deg: -72, dist: 23, size: 4.5, color: "#ef5b4e", delay: 0 },
    { deg: -18, dist: 27, size: 3.5, color: "#e4be86", delay: 25 },
    { deg: 32, dist: 21, size: 4.0, color: "#e04c3e", delay: 10 },
    { deg: 104, dist: 25, size: 3.5, color: "#e8c896", delay: 30 },
    { deg: 162, dist: 24, size: 4.5, color: "#f0685a", delay: 15 },
    { deg: 228, dist: 22, size: 3.5, color: "#e4be86", delay: 20 },
  ];
  for (const s of sparks) {
    const rad = (s.deg * Math.PI) / 180;
    const dot = document.createElement("span");
    dot.className = "heart-burst-spark";
    dot.style.setProperty("--sp-x", `${(Math.cos(rad) * s.dist).toFixed(1)}px`);
    dot.style.setProperty("--sp-y", `${(Math.sin(rad) * s.dist).toFixed(1)}px`);
    dot.style.setProperty("--sp-size", `${s.size}px`);
    dot.style.setProperty("--sp-color", s.color);
    dot.style.setProperty("--sp-delay", `${s.delay}ms`);
    layer.append(dot);
  }
  document.body.append(layer);
  window.setTimeout(() => layer.remove(), 540);
}

function triggerHeartUnpop(anchor: HTMLElement | null) {
  if (!anchor || motionIsReduced()) return;
  anchor.classList.remove("is-heart-pop", "is-heart-unpop");
  void anchor.offsetWidth;
  anchor.classList.add("is-heart-unpop");
  window.setTimeout(() => anchor.classList.remove("is-heart-unpop"), 270);
}

let lastBeatRingEl: HTMLElement | null = null;
let lastBpmDotEl: HTMLElement | null = null;
let lastBeatLyricEl: HTMLElement | null = null;

const waveYsBuf = new Float32Array(56);
let lastWaveCleared = false;

/** 节拍光 + 2D 音频联动（精准写入 0 子节点局部元素，绝不向 :root 广播全树样式重算） */
function syncBeatGlow() {
  // 仅当页面隐藏或被账号中心全屏完全盖住底栏时才彻底休眠；
  // 评论展墙 / 沉浸词幕 / 弹窗期间底部播放栏仍清晰可见，保持底栏声波与拍点环流畅驱动，仅跳过被遮挡的后台特写与 3D 节拍推送
  if (document.hidden || desktopInBackground || accountHub?.isOpen) return;
  const bgCovered =
    modal !== null ||
    commentBlocks3D ||
    Boolean(discoverHubRef?.isOpen) ||
    immersiveLyrics.isOpen;
  const s = getBeatState();
  const isPlaying = Boolean(songAudio.src) && !songAudio.paused;
  const fxEnabled = prefs.audioFx && !motionIsReduced();
  const pulse = fxEnabled && isPlaying ? s.pulse : 0;
  const level = fxEnabled && isPlaying ? s.level : 0;

  const pulseChanged = Math.abs(pulse - lastBeatPulseWritten) > 0.008;
  const ringEl = document.querySelector<HTMLElement>(".pb-beat-ring");
  const bpmDotEl = !bgCovered && mode === "detail" ? document.querySelector<HTMLElement>(".detail-bpm-pill .bpm-dot") : null;
  if (pulseChanged || ringEl !== lastBeatRingEl || bpmDotEl !== lastBpmDotEl) {
    lastBeatPulseWritten = pulse;
    lastBeatRingEl = ringEl;
    lastBpmDotEl = bpmDotEl;
    const pStr = pulse.toFixed(3);
    if (ringEl) ringEl.style.setProperty("--beat-pulse", pStr);
    if (bpmDotEl) bpmDotEl.style.setProperty("--beat-pulse", pStr);
  }

  const levelChanged = Math.abs(level - lastBeatLevelWritten) > 0.008;
  const activeLyricEl =
    !bgCovered && mode === "detail" && activeTab === "lyrics"
      ? document.querySelector<HTMLElement>(".detail-lyrics .lyric-item.active")
      : null;
  if (activeLyricEl !== lastBeatLyricEl && lastBeatLyricEl?.isConnected) {
    lastBeatLyricEl.style.removeProperty("--beat-level");
  }
  if (activeLyricEl && (levelChanged || activeLyricEl !== lastBeatLyricEl)) {
    lastBeatLevelWritten = level;
    lastBeatLyricEl = activeLyricEl;
    activeLyricEl.style.setProperty("--beat-level", level.toFixed(3));
  } else if (!activeLyricEl) {
    lastBeatLyricEl = null;
    if (levelChanged) lastBeatLevelWritten = level;
  }

  // 实时频谱驱动（宽条 + 迷你胶囊实心渐变连续声波 + 侧边栏 4 柱真实 EQ + 特写 BPM 拍点灯）
  if (fxEnabled) {
    const active = getSpectrumBands(spectrumBands, isPlaying);
    if (!active && lastWaveCleared) return;
    lastWaveCleared = !active;
    const drawSolidWaveCanvas = (canvas: HTMLCanvasElement, compactHero: boolean) => {
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight;
      if (cssW <= 20 || cssH <= 4) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pxW = Math.round(cssW * dpr);
      const pxH = Math.round(cssH * dpr);
      if (canvas.width !== pxW || canvas.height !== pxH) {
        canvas.width = pxW;
        canvas.height = pxH;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, pxW, pxH);
      if (!active) return;
      const pts = 56;
      const n = spectrumBands.length;
      const ys = waveYsBuf;
      const padTop = compactHero ? Math.round(pxH * 0.22) : 1 * dpr;
      const baseY = pxH;
      const maxAmp = Math.max(2, baseY - padTop);
      for (let i = 0; i < pts; i += 1) {
        const norm = i / (pts - 1);
        const mirrored = Math.abs(norm * 2 - 1);
        const fIdx = mirrored * (n - 1);
        const lo = Math.floor(fIdx);
        const hi = Math.min(n - 1, lo + 1);
        const frac = fIdx - lo;
        const raw = active ? spectrumBands[lo] * (1 - frac) + spectrumBands[hi] * frac : 0;
        const edgeWindow = Math.pow(Math.sin(norm * Math.PI), compactHero ? 0.32 : 0.5);
        const shaped = compactHero
          ? Math.min(1, 0.14 + Math.pow(raw, 0.78) * 1.12) * edgeWindow
          : Math.min(1, Math.pow(raw, 0.85) * 1.05) * edgeWindow;
        ys[i] = active ? shaped : 0;
      }
      // 三次空间平滑，让实心剪影呈现流动的山脊曲线感
      for (let pass = 0; pass < 3; pass += 1) {
        let prev = ys[0];
        for (let i = 1; i < pts - 1; i += 1) {
          const cur = ys[i];
          ys[i] = prev * 0.25 + cur * 0.5 + ys[i + 1] * 0.25;
          prev = cur;
        }
      }
      const traceSolidWave = () => {
        ctx.beginPath();
        ctx.moveTo(0, baseY);
        ctx.lineTo(0, baseY - ys[0] * maxAmp);
        for (let i = 0; i < pts - 1; i += 1) {
          const x1 = (i / (pts - 1)) * pxW;
          const y1 = baseY - ys[i] * maxAmp;
          const x2 = ((i + 1) / (pts - 1)) * pxW;
          const y2 = baseY - ys[i + 1] * maxAmp;
          ctx.quadraticCurveTo(x1, y1, (x1 + x2) * 0.5, (y1 + y2) * 0.5);
        }
        ctx.lineTo(pxW, baseY - ys[pts - 1] * maxAmp);
        ctx.lineTo(pxW, baseY);
        ctx.closePath();
      };

      const dur = barDuration();
      const progress = dur > 0 ? Math.min(1, Math.max(0, songAudio.currentTime / dur)) : 0;
      const playedX = progress * pxW;
      const dark = document.body.classList.contains("immersive-light-canvas")
        ? false
        : prefs.colorTheme === "dark" ||
          document.body.classList.contains("immersive-dark-canvas");
      const fillZone = (clipX: number, clipW: number, stops: Array<[number, string]>) => {
        if (clipW <= 0) return;
        ctx.save();
        ctx.beginPath();
        ctx.rect(clipX, 0, clipW, pxH);
        ctx.clip();
        const grad = ctx.createLinearGradient(0, padTop, 0, baseY);
        for (const [offset, color] of stops) grad.addColorStop(offset, color);
        traceSolidWave();
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.restore();
      };

      if (compactHero) {
        // 小胶囊常态歌词背景：亮暗同构实心柔和渐变，亮色零黑灰发脏
        const hGrad = ctx.createLinearGradient(0, 0, pxW, 0);
        const rgb = dark ? spectrumDisplayRgb : spectrumLightWaveRgb;
        const peakAlpha = dark ? 0.28 : 0.22;
        const midAlpha = dark ? 0.16 : 0.12;
        hGrad.addColorStop(0, `rgba(${rgb}, 0)`);
        hGrad.addColorStop(0.14, `rgba(${rgb}, ${midAlpha})`);
        hGrad.addColorStop(0.5, `rgba(${rgb}, ${peakAlpha})`);
        hGrad.addColorStop(0.86, `rgba(${rgb}, ${midAlpha})`);
        hGrad.addColorStop(1, `rgba(${rgb}, 0)`);

        ctx.save();
        traceSolidWave();
        ctx.fillStyle = hGrad;
        ctx.fill();

        // 顶部柔和渐隐遮罩：让波峰融进哑光底面，绝不抢上层居中歌词的清晰度
        ctx.globalCompositeOperation = "destination-in";
        const vMask = ctx.createLinearGradient(0, padTop, 0, baseY);
        vMask.addColorStop(0, "rgba(0, 0, 0, 0.08)");
        vMask.addColorStop(0.45, "rgba(0, 0, 0, 0.52)");
        vMask.addColorStop(1, "rgba(0, 0, 0, 0.96)");
        ctx.fillStyle = vMask;
        ctx.fillRect(0, 0, pxW, pxH);
        ctx.restore();
      } else {
        // 亮暗保持完全一致的原版实心渐变层次：顶部通透雾化 → 中段鲜明封面色 → 底部高纯度深彩核（绝不平涂、绝不黑脏）
        fillZone(
          0,
          playedX,
          dark
            ? [
                [0, `rgba(${spectrumDisplayRgb}, 0.26)`],
                [0.48, `rgba(${spectrumDisplayRgb}, 0.52)`],
                [1, "rgba(232, 235, 228, 0.82)"],
              ]
            : [
                [0, `rgba(${spectrumLightWaveTopRgb}, 0.14)`],
                [0.46, `rgba(${spectrumLightWaveRgb}, 0.46)`],
                [0.78, `rgba(${spectrumLightWaveBaseRgb}, 0.72)`],
                [1, `rgba(${spectrumLightWaveCoreRgb}, 0.88)`],
              ],
        );
        fillZone(
          playedX,
          pxW - playedX,
          dark
            ? [
                [0, "rgba(224, 227, 220, 0.04)"],
                [1, "rgba(224, 227, 220, 0.22)"],
              ]
            : [
                [0, `rgba(${spectrumLightWaveTopRgb}, 0.03)`],
                [1, `rgba(${spectrumLightWaveBaseRgb}, 0.24)`],
              ],
        );
      }
    };

    const canvas = document.getElementById("pb-spectrum") as HTMLCanvasElement | null;
    if (canvas && !playerCompact) {
      drawSolidWaveCanvas(canvas, false);
    } else if (
      playerCompact &&
      (document.body.classList.contains("immersive-open") ||
        document.body.classList.contains("bar-lyrics-active"))
    ) {
      const barEl = document.getElementById("player-bar");
      if (barEl?.classList.contains("has-lyric-crown")) {
        let compactCanvas = document.getElementById("pb-compact-spectrum") as HTMLCanvasElement | null;
        if (!compactCanvas) {
          compactCanvas = document.createElement("canvas");
          compactCanvas.className = "pb-compact-spectrum";
          compactCanvas.id = "pb-compact-spectrum";
          compactCanvas.setAttribute("aria-hidden", "true");
          barEl.prepend(compactCanvas);
        }
        drawSolidWaveCanvas(compactCanvas, true);
      }
    }
    const queuePanel = document.getElementById("queue-panel");
    if (queuePanel?.classList.contains("open")) {
      const eqHost = queuePanel.querySelector<HTMLElement>("#queue-now .q-eq");
      if (eqHost) {
        const bars = eqHost.children;
        const picks = [2, 9, 17, 26];
        for (let i = 0; i < bars.length; i += 1) {
          const h = active ? Math.max(0.14, spectrumBands[picks[i]] ?? 0) : 0.14;
          (bars[i] as HTMLElement).style.transform = `scaleY(${h.toFixed(3)})`;
        }
      }
    }
  }

  // 探针用：__beatHold 期间或后台 3D 被全屏浮层遮挡时不推送 3D 场景节拍灯值
  if ((window as unknown as { __beatHold?: boolean }).__beatHold || bgCovered) return;
  if (!prefs.motion.idleWave || !s.ready) {
    scene?.setBeat(0, 0, false);
    return;
  }
  scene?.setBeat(s.pulse, s.level, isPlaying);
}
(window as unknown as { __queue?: unknown }).__queue = {
  state: () => ({
    cursor: queueCursor,
    window: queueWindow,
    length: queue.length,
    slot: queueSlot(),
    nowId,
    selectedId,
    audio: { time: songAudio.currentTime, paused: songAudio.paused, src: Boolean(songAudio.src) },
  }),
  jump: (index: number) => jumpToQueue(index),
  advance: () => advanceAfterEnd(),
  at: (index: number) => queue[index] ?? null,
  indexOf: (id: number) => queue.findIndex((t) => t.id === id),
  dump: (n = 8) => records.slice(0, n).map((r) => r.en),
  /** 墙面 40 格的内容（唯一真相，读 __queue.dump 只是它的文字投影） */
  wall: () => wallSlots.map((track) => track?.name ?? null),
  /** 墙的循环周期 = 当前页真的有歌的格数（空槽不会上墙） */
  wallLength: () => wallLength(),
  /** 队列行列表真实重建次数（调试用） */
  panelRenders: () => queueRenderCount,
  /** 当前选中格 + 它属于哪首歌（空槽为 null） */
  selection: () => ({ slot: selected, id: selectedId, name: wallSlots[selected]?.name ?? null }),
  record: (index: number) => {
    const r = records[index];
    return r ? { en: r.en, title: r.title, source: r.source } : null;
  },
  select: (index: number) => select(index),
  scene: () => scene?.debugSelection() ?? null,
  library: (song: Track, playNow = false) => playTrackFromLibrary(song, playNow),
  pick: (slot: number) => scene?.screenPointOfSlot(slot) ?? null,
};

async function fetchSongSearchResults(query: string): Promise<Track[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  try {
    const plat = activePrimaryPlatform();
    if (!hasAnyOnlineSourceMod() || !isPlatformModEnabled(plat)) {
      const q = trimmed.toLowerCase();
      return getLocalLibraryStateCache()
        .tracks.filter(
          (t) =>
            !t.missing &&
            `${t.name} ${t.artist} ${t.album} ${t.fileName}`.toLowerCase().includes(q),
        )
        .slice(0, 24)
        .map(localMetaToTrack);
    }
    if (plat === "kugou") {
      const kgItems = await kugouSearchSongs(trimmed, 16);
      return kgItems.map((k) => ({
        id: k.id,
        name: k.name,
        artist: k.artist,
        album: k.album,
        cover: k.cover,
        duration: k.duration,
        fee: k.fee,
      }));
    }
    if (plat === "qq") {
      const qqItems = await qqSearchSongs(trimmed, 16);
      return qqItems.map((q) => ({
        id: q.id,
        name: q.name,
        artist: q.artist,
        album: q.album,
        cover: q.cover,
        duration: q.duration,
        fee: q.fee,
      }));
    }
    if (plat === "spotify") {
      const spItems = await spotifySearchSongs(trimmed, 24);
      return spItems.map((s) => ({
        id: s.id,
        name: s.name,
        artist: s.artist,
        album: s.album,
        cover: s.cover,
        duration: s.duration,
      }));
    }
    return await searchSongs(trimmed, 14);
  } catch (error) {
    console.warn("[player] 搜索失败", error);
    return [];
  }
}

async function runSongSearch(query: string) {
  songResults = await fetchSongSearchResults(query);
}


/** 从档案记录的 source 里解析出歌曲 id（兼容网易云正整数与酷狗负整数 ID） */
function songIdOf(record: { source?: string }): number | null {
  const match = /[?&]ids=(-?\d+)/.exec(record.source ?? "");
  return match ? Number(match[1]) : null;
}

/** 后台播放省电状态：窗口最小化/隐藏进托盘时彻底暂停 3D 模型、贴图与动画 */
let desktopInBackground = false;
let pending3DRefreshAfterBg = false;
let desktopLyricsOpen = false;
let desktopLyricsLocked = false;
let pipLyricsWin: Window | null = null;
let discoverHubRef: DiscoverHubController | null = null;
let artistViewRef: ArtistViewController | null = null;

function activeArtistPlatform(): ArtistPlatform {
  const plat = activePrimaryPlatform();
  if (!hasAnyOnlineSourceMod() || !isPlatformModEnabled(plat)) return "local";
  return plat;
}

function platformForTrackArtist(track?: { id?: number } | null): ArtistPlatform {
  if (track?.id && isLocalTrackId(track.id)) return "local";
  return activeArtistPlatform();
}

function renderClickableArtistHtml(artistText: string, plat?: ArtistPlatform): string {
  const names = splitArtistNames(artistText);
  if (!names.length) return escapeHtml(artistText || "未知歌手");
  const platAttr = plat ? ` data-artist-plat="${plat}"` : "";
  return names
    .map(
      (n) =>
        `<span class="artist-link-btn" role="button" tabindex="0" data-open-artist="${escapeHtml(n)}"${platAttr} title="查看 ${escapeHtml(n)} 的全部作品">${escapeHtml(n)}</span>`,
    )
    .join('<span class="artist-link-sep">/</span>');
}

/** 让贴纸立刻显示这一格的歌；空槽退回纸面占位（后台托盘态跳过 3D 贴图上传省资源） */
function syncSticker(index: number) {
  if (desktopInBackground) {
    pending3DRefreshAfterBg = true;
    return;
  }
  const track = wallSlots[index] ?? null;
  if (!track) {
    scene?.setCover(null, "", "");
    return;
  }
  scene?.setCover(covers.get(track.id) ?? track.cover ?? null, track.name, track.artist);
}

/** 阵列里每盘磁带各自的封面（40 条记录 → 一张图集） */
/** 按展示场景分级拉取缩略图并强制升级 HTTPS（仅对网易云 CDN 附加 ?param 尺寸参数，避免破坏酷狗/QQ/Spotify 链接缓存） */
function thumbUrl(url: string | undefined | null, size = 220): string | null {
  if (!url) return null;
  const normalized = url.replace(
    /^http:\/\/([^/]*(?:music\.12[67]\.net|kgimg\.com|qpic\.cn|qlogo\.cn|gtimg\.cn))/i,
    "https://$1",
  );
  if (!/music\.12[67]\.net/i.test(normalized)) return normalized;
  if (/[?&]param=\d+y\d+/i.test(normalized)) {
    return normalized.replace(/([?&]param=)\d+y\d+/i, `$1${size}y${size}`);
  }
  return normalized.includes("?") ? `${normalized}&param=${size}y${size}` : `${normalized}?param=${size}y${size}`;
}

/** 图集上传合并：同一帧内多次请求只上传一次，避免整墙反复重传造成的闪烁 */
let arrayPushQueued = false;
function pushArrayCovers(immediate = false) {
  if (desktopInBackground) {
    pending3DRefreshAfterBg = true;
    return;
  }
  const flush = () => {
    arrayPushQueued = false;
    if (desktopInBackground || !scene) {
      pending3DRefreshAfterBg = true;
      return;
    }
    // 图集按“槽位”排：第 i 张图就是第 i 格的内容，与坐标无关（220px 精准匹配 224px 高磁带贴纸，传输解码提速 ~62%）
    scene?.setArrayCovers(
      wallSlots.map((track) => ({
        url: track ? thumbUrl(covers.get(track.id) ?? track.cover, 220) : null,
        title: track?.name ?? "",
        artist: track?.artist ?? "",
      })),
    );
  };
  if (immediate) {
    flush();
    return;
  }
  if (arrayPushQueued) return;
  arrayPushQueued = true;
  queueMicrotask(flush);
}

/** 队列里缺封面的歌（比如搜索结果）批量补一次（50首/批），再重推图集 */
async function fillCoversForQueue() {
  const missing: number[] = [];
  const localMissing: number[] = [];
  for (const track of queue) {
    if (track.cover) {
      cacheCover(track.id, track.cover);
      continue;
    }
    if (isLocalTrackId(track.id)) {
      localMissing.push(track.id);
      continue;
    }
    if (!covers.has(track.id)) missing.push(track.id);
  }
  if (localMissing.length) {
    enqueueBackgroundLocalSmartMatch(localMissing.slice(0, 12));
  }
  if (!missing.length) {
    return;
  }
  const unique = [...new Set(missing)];
  let added = 0;
  for (let index = 0; index < unique.length; index += 50) {
    try {
      const found = await fetchCovers(unique.slice(index, index + 50));
      for (const [id, url] of found) {
        if (!covers.has(id) || covers.get(id) !== url) added += 1;
        cacheCover(id, url);
      }
    } catch {
      /* 单批失败不影响其他 */
    }
  }
  if (added > 0) {
    pushArrayCovers();
    syncPlayerBar();
    syncMediaSession();
  }
}

/**
 * 启动时把 40 首的封面一次补齐（单批 50 首），之后图集就不再变：
 * 选中/切歌都不重推、不重画，避免整张纹理反复上传导致的"矩阵闪一下"。
 */
async function prefetchCovers() {
  const missing: number[] = [];
  for (const track of wallSlots) {
    if (track && !track.cover && !covers.has(track.id)) missing.push(track.id);
  }
  let added = 0;
  for (let i = 0; i < missing.length; i += 50) {
    const batch = missing.slice(i, i + 50);
    try {
      const found = await fetchCovers(batch);
      for (const [id, url] of found) {
        if (!covers.has(id) || covers.get(id) !== url) added += 1;
        cacheCover(id, url);
      }
    } catch (error) {
      console.warn("[cover] 批量取封面失败", error);
    }
  }
  if (added > 0) {
    pushArrayCovers();
    syncPlayerBar();
    syncMediaSession();
  }
  syncSticker(selected);
}

/** 进入详情即播放：直接播“这一格里的歌”（空槽不播、也不回退到别的歌） */
let hasInteracted = false;
window.addEventListener("pointerdown", () => { hasInteracted = true; }, { once: true });
window.addEventListener("keydown", () => { hasInteracted = true; }, { once: true });

function playRecord(index: number) {
  // 只有用户真正操作过才自动播放：避免页面加载时的初始选中就出声
  if (!hasInteracted) return;
  const total = wallLength();
  const slot = ((index % total) + total) % total;
  const track = wallSlots[slot] ?? null;
  if (!track) return;
  // 同一首歌已经载入（在播或暂停在同一位置）：进出特写不重新起播
  if (nowSong?.id === track.id && songAudio.src && !songAudio.ended) {
    syncDetailPlayButton();
    syncDetailProgress();
    return;
  }
  // 真正开始播这一格：统一走 dispatch 推进账本 nowId，杜绝 queueCursor 与 mirrorQueue 漂移
  if (queue.length && indexOfId(track.id) >= 0) {
    dispatch({ type: "play", id: track.id });
  }
  syncIdMirrors();
  void playSong(track);
}

/** 缺专辑/时长时补一次详情（同一首只请求一次） */
const metaPending = new Set<number>();
async function ensureTrackMeta(track: Track) {
  if (track.album && track.duration) return;
  if (metaPending.has(track.id)) return;
  metaPending.add(track.id);
  try {
    const [detail] = await fetchSongDetails([track.id]);
    if (!detail) return;
    track.album = track.album || detail.album;
    track.duration = track.duration || detail.duration;
    track.fee = track.fee ?? detail.fee;
    // 只走同一条投影：指纹没变就不重写、不重传图集；变了只改这一格
    projectWall();
    if (mode === "detail") renderDetail();
    updateQueueRowTime(track);
    syncPlayerBar();
  } catch {
    /* 取不到就保持原样 */
  } finally {
    metaPending.delete(track.id);
  }
}

/**
 * 从收藏/搜索里点歌：统一“放到当前播放的下一首”。
 * playNow=false 只排队（不打断播放、不改选中）；true 则排好后跳过去播。
 * 已在队列 → 移动过来（总数不变）；不在 → 插入（+1）。
 */
function playTrackFromLibrary(song: Track, playNow = false) {
  if (isCrossPlatformTrack(song.id)) {
    redirectCrossPlatformTrackToSearch(song);
    return;
  }
  const songPlat = platformOfTrackId(song.id);
  const queueHasOtherPlatform =
    queue.length > 0 && platformOfTrackId(queue[0].id) !== songPlat;
  // 严禁跨平台混插队列：若目标歌曲与当前队列不是同一平台，直接重建纯净同平台队列（杜绝点「上一首」跳回旧平台）
  if (!queue.length || queueHasOtherPlatform) {
    setQueue([song], 0, "search");
    if (mode === "detail") {
      clearDetailDiscoverTimers();
      detailReturnToDiscover = false;
      syncDetailBackButtonLabel();
      selected = 0;
      columnMemory[fileLocation(0).lane] = 0;
      scene?.select(0);
      syncSticker(0);
      updateSelection();
      syncIdMirrors();
      renderDetail();
      ensureDetailContentVisible(true);
      renderQueuePanel();
    } else {
      select(0, undefined, { play: false });
    }
    if (playNow) void playSong(song);
    else syncPlayerBar();
    return;
  }
  const existing = queue.findIndex((item) => item.id === song.id);
  if (existing === queueCursor && !playNow) return;
  traceLine(`fav ${song.name} existing=${existing} playNow=${playNow}`);
  const entry = existing >= 0 ? queue[existing] : song;
  if (!entry.cover && song.cover) covers.set(song.id, song.cover);
  // 收藏来的 Track 常常缺时长：插入后补一次详情，队列行不会一直显示 0:00
  if (!entry.duration || !entry.album) void ensureTrackMeta(entry);
  // P2：队列变更只走 dispatch（内部按 id 定位、按 id 去重、自动重画）
  dispatch(
    existing >= 0
      ? { type: "moveToNext", id: song.id }
      : { type: "insertNext", track: song },
  );
  if (playNow) {
    jumpToQueue(indexOfId(song.id));
  } else {
    scene?.select(selected);
    syncSticker(selected);
    updateSelection();
    syncPlayerBar();
  }
  void fillCoversForQueue();
}

/** 搜索命中后：排到下一首并立刻播放（跨平台曲目一律拦截并跳转当前平台搜索） */
function focusSongFromSearch(song: Track) {
  if (isCrossPlatformTrack(song.id)) {
    redirectCrossPlatformTrackToSearch(song);
    return;
  }
  closeModal();
  playTrackFromLibrary(song, true);
}


// 详情面板的进度条与时间（存在才更新；后台托盘态静默跳过 DOM 写入）
function syncDetailProgress() {
  if (desktopInBackground) {
    pending3DRefreshAfterBg = true;
    return;
  }
  syncPlayerBar();
  const seek = document.getElementById("detail-seek") as HTMLInputElement | null;
  const time = document.getElementById("detail-time");
  if (!seek || !time) return;
  const fmt = (v: number) => `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, "0")}`;
  const dur = barDuration();
  const playable = effectiveTrialPlayableSec();
  const smoothCur = !songAudio.paused && !songAudio.ended ? getSmoothAudioTime(songAudio) : songAudio.currentTime;
  const clampedCur = activeTrial.isTrial && playable > 5 ? Math.min(smoothCur, playable) : smoothCur;
  const cur = activeTrial.stoppedAtEnd && playable > 0 ? playable : clampedCur;
  time.textContent = `${fmt(cur)} / ${fmt(dur)}`;
  if (dur > 0) seek.value = String(Math.round(Math.min(1, Math.max(0, cur / dur)) * 1000));
}

// ==== 底部播放条 ====
let playerBar: HTMLElement | null = null;
let barSeeking = false;
let barMuted = false;
/** 最后一次“非零”音量：静音按钮恢复时用它，拖到 0 也算静音 */
let lastAudibleVolume = 0.5;
/** 拖动中的预览位置（0~1），松手才真正 seek */
let seekPreview = 0;

/** 音量曲线：滑杆位置给人看，实际增益是 pos^2.2（低音量区更好调） */
const VOLUME_CURVE = 2.2;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const volumePosToGain = (pos: number) => Math.pow(clamp01(pos), VOLUME_CURVE);
const volumeGainToPos = (gain: number) => Math.pow(clamp01(gain), 1 / VOLUME_CURVE);

/** 统一的音量入口：滑杆、滚轮、静音恢复都走这里；入参是“增益” */
function setBarVolume(next: number) {
  const value = clamp01(next);
  prefs.musicVolume = value;
  songAudio.volume = value;
  if (value <= 0.0005) {
    // 拖到 0 = 静音（图标同步变打叉），不是“音量为 0 但还挂着喇叭”
    barMuted = true;
    songAudio.muted = true;
  } else {
    lastAudibleVolume = value;
    if (barMuted) {
      barMuted = false;
      songAudio.muted = false;
    }
  }
  savePrefs();
  scene?.setDeckVolume(barMuted ? 0 : volumeGainToPos(value));
  syncPlayerBar();
  pushDesktopLyricsAndTray(false);
}

/** 滑杆位置 → 增益 */
function setBarVolumeFromPos(pos: number) {
  setBarVolume(volumePosToGain(pos));
}

const PB_PLAY_ICON =
  '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.4v13.2L18.6 12z"/></svg>';
const PB_PAUSE_ICON =
  '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="5.4" width="3.4" height="13.2" rx="1.1"/><rect x="13.6" y="5.4" width="3.4" height="13.2" rx="1.1"/></svg>';
const PB_PREV_ICON =
  '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true"><rect x="5.4" y="6" width="2.2" height="12" rx="1"/><path d="M18.4 6.2v11.6L9.4 12z"/></svg>';
const PB_NEXT_ICON =
  '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M5.6 6.2v11.6L14.6 12z"/><rect x="16.4" y="6" width="2.2" height="12" rx="1"/></svg>';
const PB_QUEUE_ICON =
  '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round"><path d="M4.5 7h15M4.5 12h15M4.5 17h10"/></svg>';
const PB_FULLSCREEN_ICON =
  '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round"><path d="M8 4.5H4.5V8M16 4.5h3.5V8M8 19.5H4.5V16M16 19.5h3.5V16"/></svg>';
const PB_VOL_ICON =
  '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.4h3.1L11.4 6v12l-4.3-3.4H4z"/><path d="M14.9 8.7a4.6 4.6 0 0 1 0 6.6M17.6 6.2a8 8 0 0 1 0 11.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const PB_MUTE_ICON =
  '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.4h3.1L11.4 6v12l-4.3-3.4H4z"/><path d="M14.8 9.5l5 5M19.8 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

const PB_SLEEP_ICON =
  '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round"><path d="M20.2 14.8A8.2 8.2 0 1 1 9.2 3.8a6.6 6.6 0 0 0 11 11z"/></svg>';
const PB_ACOUSTIC_ICON =
  '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round"><path d="M5 19v-7M5 8V5M12 19v-3M12 12V5M19 19v-9M19 6V5"/><circle cx="5" cy="10" r="1.9"/><circle cx="12" cy="14" r="1.9"/><circle cx="19" cy="8" r="1.9"/></svg>';
const PB_COMMENT_ICON =
  '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round"><path d="M20.5 11.8a7.8 7.8 0 0 1-11.2 7L4 20.2l1.4-4.6a7.8 7.8 0 1 1 15.1-3.8z"/><path d="M9.2 11.5h5.6M9.2 14.4h3.4"/></svg>';
const PB_IMMERSIVE_ICON =
  '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round"><path d="M5 7h10M5 12h14M5 17h8"/><path d="M18.5 14.5l.8 1.8 1.8.8-1.8.8-.8 1.8-.8-1.8-1.8-.8 1.8-.8z" style="fill:currentColor;stroke:none"/></svg>';

const PB_LOOP_ICONS: Record<LoopMode, string> = {
  列表循环:
    '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round"><path d="M17 2.8l3 3-3 3"/><path d="M4 11V8.8a3 3 0 0 1 3-3h13"/><path d="M7 21.2l-3-3 3-3"/><path d="M20 13v2.2a3 3 0 0 1-3 3H4"/></svg>',
  单曲循环:
    '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round"><path d="M17 2.8l3 3-3 3"/><path d="M4 11V8.8a3 3 0 0 1 3-3h13"/><path d="M7 21.2l-3-3 3-3"/><path d="M20 13v2.2a3 3 0 0 1-3 3H4"/><path d="M11.3 10.2l1.2-.8v5.2" stroke-width="1.7"/></svg>',
  随机播放:
    '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round"><path d="M16.5 4h3.5v3.5"/><path d="M4 19l15.5-14.5"/><path d="M16.5 20H20v-3.5"/><path d="M14.5 14.5L19.5 19.5"/><path d="M4 5l5.5 5.2"/></svg>',
  顺序播放:
    '<svg class="pb-glyph" viewBox="0 0 24 24" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round"><path d="M4 7.5h15.5M16.5 4.5l3 3-3 3"/><path d="M4 16.5h15.5M16.5 13.5l3 3-3 3"/></svg>',
};

function ensurePlayerBar(): HTMLElement {
  if (playerBar) return playerBar;
  const bar = document.createElement("footer");
  bar.id = "player-bar";
  bar.className = "sheen-surface";
  bar.innerHTML =
    `<div class="pb-ambient" aria-hidden="true"></div>` +
    `<canvas class="pb-compact-spectrum" id="pb-compact-spectrum" aria-hidden="true"></canvas>` +
    `<div class="pb-compact-peek" id="pb-compact-peek" aria-hidden="true"><strong id="pb-peek-title"></strong><span id="pb-peek-meta"></span></div>` +
    `<div class="pb-lyric-crown" id="pb-lyric-crown" aria-live="polite" hidden>` +
      `<span class="pb-lc-lead"><i class="pb-lc-dot" aria-hidden="true"></i><span class="pb-lc-idx" id="pb-lc-idx"></span></span>` +
      `<span class="pb-lc-cur" id="pb-lc-cur"></span>` +
      `<span class="pb-lc-next" id="pb-lc-next"></span>` +
    `</div>` +
    `<div class="pb-main">` +
    `<div class="pb-now"><button type="button" class="pb-cover" data-action="bar-open" title="查看歌曲详情" aria-label="查看歌曲详情"><img id="pb-cover" alt="" /></button>` +
    `<span class="pb-text"><span class="pb-title-row"><strong id="pb-title">没有正在播放的曲目</strong><span class="vip-tag vip-tag--pill" id="pb-vip" hidden></span></span><span class="pb-artist-row"><span id="pb-artist"></span><span class="pb-source-tag" id="pb-source-tag" hidden></span></span></span></div>` +
    `<div class="pb-transport">` +
    `<button type="button" class="pb-icon" data-action="bar-prev" title="上一首" aria-label="上一首">${PB_PREV_ICON}</button>` +
    `<span class="pb-play-wrap"><span class="pb-beat-ring" aria-hidden="true"></span><button type="button" class="pb-play" data-action="play-song" id="pb-play" aria-label="播放">${PB_PLAY_ICON}</button></span>` +
    `<button type="button" class="pb-icon" data-action="bar-next" title="下一首" aria-label="下一首">${PB_NEXT_ICON}</button>` +
    `</div>` +
    `<div class="pb-extras">` +
    `<button type="button" class="pb-icon pb-like" data-action="bar-like" id="pb-like" title="喜欢" aria-label="喜欢">${QUEUE_GLYPH_LIKE}</button>` +
    `<button type="button" class="pb-icon pb-comment-btn" data-action="bar-comments" id="pb-comment" title="歌曲评论" aria-label="歌曲评论">${PB_COMMENT_ICON}<span class="pb-comment-badge" id="pb-comment-badge" hidden></span></button>` +
    `<button type="button" class="pb-text-btn" data-action="cycle-quality" id="pb-quality" title="切换音质">标准</button>` +
    `<button type="button" class="pb-icon pb-acoustic-btn" data-action="bar-acoustic" id="pb-acoustic" title="声学均衡与音效" aria-label="声学均衡与音效">${PB_ACOUSTIC_ICON}</button>` +
    `<button type="button" class="pb-text-btn pb-dl-btn" data-action="bar-desktop-lyrics" id="pb-desktop-lyrics" aria-pressed="false" aria-haspopup="menu" aria-label="歌词显示选项" title="歌词显示（播放栏歌词 / 桌面歌词）">词</button>` +
    `<button type="button" class="pb-icon pb-loop-btn" data-action="bar-loop" id="pb-loop" title="列表循环" aria-label="播放模式：列表循环">${PB_LOOP_ICONS["列表循环"]}</button>` +
    `<button type="button" class="pb-icon" data-action="bar-queue" title="播放队列 (Q)" aria-label="播放队列">${PB_QUEUE_ICON}</button>` +
    `<span class="pb-vol">` +
    `<button type="button" class="pb-icon" data-action="bar-mute" id="pb-mute" aria-label="静音">${PB_VOL_ICON}</button>` +
    `<span class="pb-vol-pop">` +
    `<span class="pb-vol-val" id="pb-vol-val">50</span>` +
    `<div class="pb-volume" id="pb-volume" role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="100" aria-valuenow="50" aria-label="音量">` +
    `<span class="pb-vol-line"><i id="pb-vol-fill"></i></span>` +
    `<span class="pb-vol-thumb" id="pb-vol-thumb"></span>` +
    `</div>` +
    `</span>` +
    `</span>` +
    `<button type="button" class="pb-icon pb-sleep-btn" data-action="bar-sleep" id="pb-sleep" title="睡眠定时" aria-label="睡眠定时" hidden>${PB_SLEEP_ICON}<span class="pb-sleep-badge" id="pb-sleep-badge" hidden></span></button>` +
    `<button type="button" class="pb-icon pb-compact-toggle" data-action="bar-compact" id="pb-compact" aria-label="收起播放条" title="收起播放条">${PB_COLLAPSE_ICON}</button>` +
    `</div>` +
    `<div class="pb-compact-lyric" id="pb-compact-lyric" aria-hidden="true"><i class="pb-lc-dot" aria-hidden="true"></i><span class="pb-compact-lyric-stack"><span class="pb-compact-lyric-text" id="pb-compact-lyric-text"></span><span class="pb-compact-lyric-trans" id="pb-compact-lyric-trans" hidden></span></span></div>` +
    `</div>` +
    `<div class="pb-bottom">` +
    `<span class="pb-time" id="pb-time">0:00 / 0:00</span>` +
    `<div class="pb-seek" id="pb-seek" role="slider" tabindex="0" aria-label="播放进度" aria-valuemin="0" aria-valuemax="1000" aria-valuenow="0">` +
    `<div class="pb-seek-tip" id="pb-seek-tip" hidden><span class="pb-seek-tip-time">0:00</span><span class="pb-seek-tip-lrc"></span></div>` +
    `<canvas class="pb-spectrum-canvas" id="pb-spectrum" aria-hidden="true"></canvas>` +
    `<span class="pb-seek-line"><i id="pb-seek-fill"></i><em class="pb-seek-trial-cap" id="pb-seek-trial-cap" hidden></em></span>` +
    `<span class="pb-seek-trial-dot" id="pb-seek-trial-dot" hidden aria-hidden="true"></span>` +
    `<span class="pb-seek-thumb-carrier" id="pb-seek-thumb-carrier"><span class="pb-seek-thumb" id="pb-seek-thumb"></span></span>` +
    `</div>` +
    `</div>`;
  // 首次建条：如果上次是迷你态，直接以迷你态出现（不要在用户眼前先铺开再收起）
  const acBtn = bar.querySelector<HTMLElement>("#pb-acoustic");
  if (acBtn) acBtn.classList.toggle("is-tone-active", isAcousticToneModified());
  if (playerCompact) {
    bar.classList.add("compact");
    const toggle = bar.querySelector<HTMLElement>("#pb-compact");
    if (toggle) {
      toggle.innerHTML = PB_EXPAND_ICON;
      toggle.setAttribute("aria-label", "展开播放条");
      toggle.title = "展开播放条";
    }
  }
  document.body.appendChild(bar);

  // 建条时播种：记住最后一次非零音量，并把存下来的音量真正应用到 <audio>
  const storedGain = clamp01(prefs.musicVolume ?? 0.5);
  if (storedGain > 0.02) lastAudibleVolume = storedGain;
  songAudio.volume = storedGain;
  songAudio.muted = barMuted;

  const seek = bar.querySelector<HTMLElement>("#pb-seek");
  if (seek) {
    // 拖动期间只移动“预览位置”，不打断音频；松手才真正 seek
    const seekRatioAt = (clientX: number) => {
      const rect = seek.getBoundingClientRect();
      return Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(1, rect.width)));
    };
    const seekTip = seek.querySelector<HTMLElement>("#pb-seek-tip");
    const seekTipTime = seek.querySelector<HTMLElement>(".pb-seek-tip-time");
    const seekTipLrc = seek.querySelector<HTMLElement>(".pb-seek-tip-lrc");
    const updateSeekTip = (ratio: number) => {
      if (!seekTip || !seekTipTime || !seekTipLrc || playerCompact) return;
      const dur = barDuration();
      if (dur <= 0) {
        seekTip.hidden = true;
        return;
      }
      const sec = ratio * dur;
      const trialPlayable = effectiveTrialPlayableSec();
      const overTrialLimit = activeTrial.isTrial && trialPlayable > 5 && dur > trialPlayable + 3 && sec > trialPlayable + 0.15;
      seekTipTime.textContent = overTrialLimit ? `试听上限 ${fmtTrackTime(trialPlayable)}` : fmtTrackTime(sec);
      const track = nowSong ?? queue[queueCursor];
      let lineText = "";
      if (!overTrialLimit && track?.id) {
        const rawLines = getCachedLyrics(track.id);
        const lines = rawLines ? getFilteredDesktopLyrics(track, rawLines) : undefined;
        const isUntimed = Boolean(lines && lines.length > 0 && lines.every((l) => l.untimed));
        if (lines && lines.length && !isUntimed) {
          for (let i = 0; i < lines.length; i += 1) {
            if (lines[i].t <= sec + 0.18) lineText = lines[i].text;
            else break;
          }
        } else if (rawLines === undefined) {
          void prefetchLyricsSilently(track.id);
        }
      }
      seekTipLrc.textContent = lineText;
      const w = seek.clientWidth || 1;
      const clampedX = Math.max(46, Math.min(w - 46, ratio * w));
      seekTip.style.left = `${clampedX}px`;
      seekTip.hidden = false;
      seekTip.classList.add("visible");
    };
    const hideSeekTip = () => {
      if (!seekTip) return;
      seekTip.classList.remove("visible");
      seekTip.hidden = true;
    };
    let activeSeekPointerId: number | null = null;
    const onWindowSeekMove = (event: PointerEvent) => {
      if (!barSeeking) return;
      if (activeSeekPointerId !== null && event.pointerId !== activeSeekPointerId) return;
      if (event.isTrusted && event.pointerType === "mouse" && (event.buttons & 1) === 0) {
        finishSeek(true);
        return;
      }
      const ratio = seekRatioAt(event.clientX);
      seekPreview = ratio;
      renderSeekPreview(seekPreview);
      updateSeekTip(ratio);
    };
    const onWindowSeekUp = (event: PointerEvent) => {
      if (!barSeeking) return;
      if (activeSeekPointerId !== null && event.pointerId !== activeSeekPointerId) return;
      seekPreview = seekRatioAt(event.clientX);
      renderSeekPreview(seekPreview);
      finishSeek(true);
    };
    const onWindowSeekCancel = (event: PointerEvent) => {
      if (!barSeeking) return;
      if (activeSeekPointerId !== null && event.pointerId !== activeSeekPointerId) return;
      // 窗口底缘/任务栏/悬浮层抢走捕获时保留用户已拖到的位置，绝不回弹回旧进度
      finishSeek(true);
    };
    const onWindowSeekBlur = () => finishSeek(true);
    const onWindowSeekKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        finishSeek(false);
      }
    };
    const finishSeek = (commit: boolean) => {
      if (!barSeeking) return;
      const pointerId = activeSeekPointerId;
      barSeeking = false;
      activeSeekPointerId = null;
      window.removeEventListener("pointermove", onWindowSeekMove, true);
      window.removeEventListener("pointerup", onWindowSeekUp, true);
      window.removeEventListener("pointercancel", onWindowSeekCancel, true);
      window.removeEventListener("blur", onWindowSeekBlur);
      window.removeEventListener("keydown", onWindowSeekKeyDown, true);
      if (pointerId !== null) {
        try {
          if (seek.hasPointerCapture(pointerId)) seek.releasePointerCapture(pointerId);
        } catch {
          /* 忽略释放失败 */
        }
      }
      seek.classList.remove("dragging");
      hideSeekTip();
      if (commit) {
        const dur = barDuration();
        if (dur > 0) seekAudioSafely(seekPreview * dur, { notifyClamp: true, autoResumeOnRecover: true });
      }
      syncBarProgress();
    };
    seek.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      barSeeking = true;
      activeSeekPointerId = event.pointerId;
      seekPreview = seekRatioAt(event.clientX);
      seek.classList.add("dragging");
      try {
        seek.setPointerCapture(event.pointerId);
      } catch {
        /* 捕获失败时由 window 级监听兜底，绝不中断拖拽 */
      }
      window.addEventListener("pointermove", onWindowSeekMove, true);
      window.addEventListener("pointerup", onWindowSeekUp, true);
      window.addEventListener("pointercancel", onWindowSeekCancel, true);
      window.addEventListener("blur", onWindowSeekBlur);
      window.addEventListener("keydown", onWindowSeekKeyDown, true);
      renderSeekPreview(seekPreview);
      updateSeekTip(seekPreview);
    });
    seek.addEventListener("pointermove", (event) => {
      if (barSeeking) return;
      updateSeekTip(seekRatioAt(event.clientX));
    });
    seek.addEventListener("pointerleave", () => {
      if (!barSeeking) hideSeekTip();
    });
    seek.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const dur = barDuration();
      const step = event.shiftKey ? 30 : 5;
      const baseSec = activeTrial.stoppedAtEnd && effectiveTrialPlayableSec() > 0 ? effectiveTrialPlayableSec() : songAudio.currentTime;
      const next = baseSec + (event.key === "ArrowLeft" ? -step : step);
      seekAudioSafely(Math.min(Math.max(0, next), dur || next), { notifyClamp: true });
      syncBarProgress();
    });
  }

  // 竖向自绘音量条：按下即取样 + 捕获指针，拖动期间持续更新
  const volumeSlider = bar.querySelector<HTMLElement>("#pb-volume");
  if (volumeSlider) {
    let dragging = false;
    let activeVolPointerId: number | null = null;
    const posAt = (clientY: number) => {
      const rect = volumeSlider.getBoundingClientRect();
      const usable = Math.max(1, rect.height - 8);
      return clamp01(1 - (clientY - (rect.top + 4)) / usable);
    };
    const onWindowVolMove = (event: PointerEvent) => {
      if (!dragging) return;
      if (activeVolPointerId !== null && event.pointerId !== activeVolPointerId) return;
      setBarVolumeFromPos(posAt(event.clientY));
    };
    const endVolumeDrag = () => {
      if (!dragging) return;
      const pointerId = activeVolPointerId;
      dragging = false;
      activeVolPointerId = null;
      window.removeEventListener("pointermove", onWindowVolMove, true);
      window.removeEventListener("pointerup", endVolumeDrag, true);
      window.removeEventListener("pointercancel", endVolumeDrag, true);
      window.removeEventListener("blur", endVolumeDrag);
      if (pointerId !== null) {
        try {
          if (volumeSlider.hasPointerCapture(pointerId)) volumeSlider.releasePointerCapture(pointerId);
        } catch {
          /* ignore */
        }
      }
      volumeSlider.classList.remove("dragging");
    };
    volumeSlider.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      // 不加这句会把拖动当成选中文字/原生拖拽，出现禁止光标
      event.preventDefault();
      event.stopPropagation();
      dragging = true;
      activeVolPointerId = event.pointerId;
      volumeSlider.classList.add("dragging");
      volumeSlider.focus({ preventScroll: true });
      try {
        volumeSlider.setPointerCapture(event.pointerId);
      } catch {
        /* 捕获失败也能靠 window pointermove 继续 */
      }
      window.addEventListener("pointermove", onWindowVolMove, true);
      window.addEventListener("pointerup", endVolumeDrag, true);
      window.addEventListener("pointercancel", endVolumeDrag, true);
      window.addEventListener("blur", endVolumeDrag);
      setBarVolumeFromPos(posAt(event.clientY));
    });
    volumeSlider.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
      event.preventDefault();
      const step = event.shiftKey ? 0.1 : 0.02;
      const pos = volumeGainToPos(prefs.musicVolume ?? 0.5) + (event.key === "ArrowUp" ? step : -step);
      setBarVolumeFromPos(clamp01(pos));
    });
  }

  // 喇叭上滚轮也按“位置”步进 4%，和拖动/键盘同一套口径
  const volGroup = bar.querySelector<HTMLElement>(".pb-vol");
  volGroup?.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      const step = event.deltaY < 0 ? 0.04 : -0.04;
      setBarVolumeFromPos(clamp01(volumeGainToPos(prefs.musicVolume ?? 0.5) + step));
    },
    { passive: false },
  );

  songAudio.addEventListener("timeupdate", syncPlayerBar);
  songAudio.addEventListener("durationchange", syncPlayerBar);
  songAudio.addEventListener("play", () => {
    resumeAudio();
    syncPlayerBar();
    if (!desktopInBackground) {
      discoverHubRef?.refreshPlayingState();
      refreshLocalVaultPlaybackState();
    }
    syncMediaSession();
    startBarProgressLoop();
  });
  songAudio.addEventListener("playing", () => {
    resumeAudio();
    playIntent = true;
    syncPlayerBar();
    if (!desktopInBackground) {
      discoverHubRef?.refreshPlayingState();
      refreshLocalVaultPlaybackState();
    }
    syncMediaSession();
    startBarProgressLoop();
  });
  songAudio.addEventListener("pause", () => {
    // 任何来源的暂停（系统媒体键、睡眠定时、切源）都视为“不想播”
    playIntent = false;
    syncPlayerBar();
    if (!desktopInBackground) {
      discoverHubRef?.refreshPlayingState();
      refreshLocalVaultPlaybackState();
    }
    syncMediaSession();
    stopBarProgressLoop();
    suspendAudioIfIdle(600);
  });
  songAudio.addEventListener("ended", () => {
    suspendAudioIfIdle(800);
  });

  // 临时隐藏底部播放条：节点和逻辑都保留，只是不显示（改回 false 即可恢复）
  if (HIDE_PLAYER_BAR) {
    bar.classList.add("is-hidden");
    document.body.classList.add("no-player-bar");
  }
  const dlBarBtn = bar.querySelector<HTMLButtonElement>("#pb-desktop-lyrics");
  dlBarBtn?.addEventListener("contextmenu", (event) => {
    if (!desktopLyricsOpen || !desktopLyricsLocked) return;
    event.preventDefault();
    unlockDesktopLyrics();
  });
  playerBar = bar;
  syncDesktopLyricsButtons();
  return bar;
}

function syncCompactInert(bar: HTMLElement, compact: boolean) {
  const now = bar.querySelector<HTMLElement>(".pb-now");
  if (now) now.inert = compact;
  bar.querySelectorAll<HTMLElement>(".pb-extras > *:not(.pb-vol):not(.pb-compact-toggle)").forEach((node) => {
    node.inert = compact;
  });
}

/** 大播放条 ⇄ 迷你条：纯 CSS 丝滑变形，不切 grid/contents、不冻结 3D 渲染 */
function setPlayerCompact(value: boolean) {
  playerCompact = value;
  try {
    localStorage.setItem(PLAYER_COMPACT_KEY, value ? "1" : "0");
  } catch {
    /* 忽略写入失败 */
  }
  const bar = document.querySelector<HTMLElement>("#player-bar");
  if (!bar) return;
  closeAllBarPopovers({ immediate: true });
  bar.classList.toggle("compact", value);
  syncCompactInert(bar, value);
  const toggle = bar.querySelector<HTMLElement>("#pb-compact");
  if (toggle) {
    toggle.innerHTML = value ? PB_EXPAND_ICON : PB_COLLAPSE_ICON;
    const label = value ? "展开播放条" : "收起播放条";
    toggle.setAttribute("aria-label", label);
    toggle.title = label;
  }
  syncPlayerBar();
}

let lastBarTrackId: number | null = null;
let pendingBarCoverUrl = "";
let activePlaybackOrigin: {
  trackId: number;
  trackPlat: MusicPlatform;
  playPlat: MusicPlatform;
  matchedTrack?: Track;
  unlockedBy?: "kugou-concept";
} | null = null;

function syncPlayerBar() {
  if (desktopInBackground) {
    pending3DRefreshAfterBg = true;
    return;
  }
  const bar = ensurePlayerBar();
  const activeTrack = nowSong ?? queue[queueCursor];
  const fallbackRec = !activeTrack && mode === "detail" ? records[selected] : undefined;
  const fallbackId = fallbackRec ? songIdOf(fallbackRec) : null;
  const track: Track | undefined =
    activeTrack ??
    (fallbackRec
      ? {
          id: fallbackId ?? 0,
          name: fallbackRec.en || fallbackRec.title,
          artist: fallbackRec.title,
          album: fallbackRec.department,
          duration: 0,
        }
      : undefined);
  const trackChanged = Boolean(track?.id && track.id !== lastBarTrackId);
  if (track?.id) lastBarTrackId = track.id;

  const cover = track && track.id ? thumbUrl(covers.get(track.id) ?? track.cover, 120) : null;
  const coverEl = bar.querySelector<HTMLImageElement>("#pb-cover");
  if (coverEl) {
    coverEl.decoding = "async";
    if (cover) {
      if (coverEl.src !== cover && pendingBarCoverUrl !== cover) {
        pendingBarCoverUrl = cover;
        // 预解码后再淡入换图，切音源/切歌绝不闪黑或闪白
        const pre = new Image();
        pre.decoding = "async";
        pre.src = cover;
        const commit = () => {
          if (pendingBarCoverUrl !== cover) return;
          coverEl.classList.add("is-fading");
          coverEl.src = cover;
          coverEl.parentElement?.classList.add("has-cover");
          requestAnimationFrame(() => coverEl.classList.remove("is-fading"));
        };
        if (typeof pre.decode === "function") {
          pre.decode().then(commit, commit);
        } else {
          pre.onload = commit;
          pre.onerror = commit;
        }
      } else if (coverEl.src === cover) {
        coverEl.parentElement?.classList.add("has-cover");
      }
    } else if (trackChanged && isLocalTrackId(track?.id)) {
      pendingBarCoverUrl = "";
      coverEl.removeAttribute("src");
      coverEl.parentElement?.classList.remove("has-cover");
    } else if (!coverEl.src) {
      coverEl.parentElement?.classList.remove("has-cover");
    }
  }
  updateAlbumAccentFromCover(track && track.id ? (covers.get(track.id) ?? track.cover ?? null) : null, track?.id ?? null);
  const isPlayingNow = !songAudio.paused && Boolean(songAudio.src);
  bar.classList.toggle("is-playing", isPlayingNow);
  accountHub.syncPlayingReel(isPlayingNow);
  const title = bar.querySelector("#pb-title");
  const nextTitleText = track ? track.name : "没有正在播放的曲目";
  if (title && title.textContent !== nextTitleText) {
    const hadTitle = Boolean(title.textContent && title.textContent !== "没有正在播放的曲目");
    title.textContent = nextTitleText;
    if (hadTitle && track && trackChanged) {
      const textWrap = bar.querySelector<HTMLElement>(".pb-text");
      if (textWrap) {
        textWrap.classList.remove("is-swapping");
        void textWrap.offsetWidth;
        textWrap.classList.add("is-swapping");
      }
    }
  }
  const peekTitle = bar.querySelector("#pb-peek-title");
  if (peekTitle) peekTitle.textContent = track ? track.name : "";
  bar.title = "";
  syncCompactInert(bar, playerCompact);
  const origin =
    track?.id && activePlaybackOrigin && activePlaybackOrigin.trackId === track.id
      ? activePlaybackOrigin
      : null;
  const isKugouConceptUnlocked = origin?.unlockedBy === "kugou-concept";
  const vip = bar.querySelector<HTMLElement>("#pb-vip");
  if (vip) {
    if (track?.id && isLocalTrackId(track.id)) {
      vip.hidden = true;
      vip.textContent = "";
      vip.title = "";
      vip.classList.remove("locked", "is-concept-unlocked");
    } else {
      const plat = track?.id ? platformOfTrackId(track.id) : undefined;
      const info = vipInfo(effectiveTrackFee(track), accountTierForTrack(track?.id), plat);
      if (!info && !isKugouConceptUnlocked) {
        vip.hidden = true;
        vip.textContent = "";
        vip.title = "";
        vip.classList.remove("locked", "is-concept-unlocked");
      } else {
        vip.hidden = false;
        vip.textContent = info?.text ?? "VIP";
        vip.classList.toggle("locked", Boolean(info?.locked) && !isKugouConceptUnlocked);
        vip.classList.toggle("is-concept-unlocked", isKugouConceptUnlocked);
        vip.title = isKugouConceptUnlocked ? "酷狗概念版免费通道已解锁（128k 完整版）" : "";
      }
    }
  }
  const artist = bar.querySelector("#pb-artist");
  if (artist) {
    artist.innerHTML = track ? renderClickableArtistHtml(track.artist, platformForTrackArtist(track)) : "";
  }
  artistViewRef?.refreshPlayingState();
  const sourceTag = bar.querySelector<HTMLElement>("#pb-source-tag");
  if (sourceTag) {
    if (track?.id && isLocalTrackId(track.id)) {
      const lm = getLocalTrackMeta(track.id);
      sourceTag.style.setProperty("--src-accent", "#5d9682");
      sourceTag.classList.remove("is-concept-unlocked");
      sourceTag.title = lm ? `本地原盘直出 · ${lm.format}${lm.sampleRate ? ` ${(lm.sampleRate / 1000).toFixed(1)}kHz` : ""}` : "本地曲库";
      sourceTag.innerHTML = `<i aria-hidden="true"></i><span>本地</span>`;
      sourceTag.hidden = false;
    } else if (track?.id) {
      const trackPlat = origin?.trackPlat ?? platformOfTrackId(track.id);
      const playPlat = origin?.playPlat ?? trackPlat;
      const accent = PLATFORM_META[playPlat].accentHex;
      const labelText = isKugouConceptUnlocked
        ? `${PLATFORM_META[playPlat].shortName} · 概念版`
        : trackPlat !== playPlat
          ? `${PLATFORM_META[trackPlat].shortName} → ${PLATFORM_META[playPlat].shortName}`
          : PLATFORM_META[playPlat].shortName;
      sourceTag.style.setProperty("--src-accent", accent);
      sourceTag.classList.toggle("is-concept-unlocked", isKugouConceptUnlocked);
      sourceTag.title = isKugouConceptUnlocked ? "当前曲目经由酷狗概念版免费通道解锁完整播放" : "";
      sourceTag.innerHTML = `<i aria-hidden="true"></i><span>${escapeHtml(labelText)}</span>`;
      sourceTag.hidden = false;
    } else {
      sourceTag.hidden = true;
      sourceTag.classList.remove("is-concept-unlocked");
      sourceTag.title = "";
    }
  }
  const play = bar.querySelector<HTMLElement>("#pb-play");
  if (play) {
    const nextPlayState = pendingPlayId !== null ? "loading" : songAudio.paused ? "play" : "pause";
    if (play.dataset.playState !== nextPlayState) {
      play.dataset.playState = nextPlayState;
      play.innerHTML =
        nextPlayState === "loading" ? QUEUE_GLYPH_SPIN : nextPlayState === "play" ? PB_PLAY_ICON : PB_PAUSE_ICON;
      play.classList.toggle("is-loading", nextPlayState === "loading");
      play.setAttribute("aria-label", nextPlayState === "loading" ? "正在加载" : nextPlayState === "play" ? "播放" : "暂停");
    }
  }
  const loop = bar.querySelector<HTMLElement>("#pb-loop");
  if (loop) {
    const modeLabel = currentLoop();
    if (loop.dataset.loopIcon !== modeLabel) {
      loop.dataset.loopIcon = modeLabel;
      loop.innerHTML = PB_LOOP_ICONS[modeLabel];
      loop.title = modeLabel;
      loop.setAttribute("aria-label", `播放模式：${modeLabel}`);
    }
  }
  syncCommentBarState(track ?? null);
  const quality = bar.querySelector<HTMLElement>("#pb-quality");
  if (quality) {
    const isLocalBar = Boolean(track?.id && isLocalTrackId(track.id));
    const curPlat = activeQualityPlatform();
    if (isLocalBar && track) {
      const lm = getLocalTrackMeta(track.id);
      quality.textContent = lm?.format || "本地";
      quality.title = `本地原盘直出 · ${lm?.format || "AUDIO"}${lm?.sampleRate ? ` · ${(lm.sampleRate / 1000).toFixed(1)}kHz` : ""}`;
    } else {
      if (activeLevelLabel) {
        quality.textContent = activeLevelLabel;
      } else if (curPlat === "netease") {
        clampNeteaseQualityForTier();
        const target = resolveNeteaseTargetLevel({
          pref: getNeteaseQualityPref(),
          accountTier,
          songMax: songMaxLevel.get(currentQualitySongId() ?? 0) ?? null,
        });
        quality.textContent = qualityLabelOf(target) ?? currentQuality().label;
      } else if (curPlat === "spotify" && getCachedAltAccountTier("spotify") !== "premium") {
        quality.textContent = "标准";
      } else {
        const qTrack = currentQualityTrack(curPlat) ?? track;
        const menuInfo = getAltTrackQualityMenu(curPlat, qTrack?.id ?? null);
        const chosen =
          (menuInfo.activeKey ? menuInfo.entries.find((e) => e.key === menuInfo.activeKey) : null) ??
          menuInfo.highestPlayable ??
          ALT_PLATFORM_QUALITIES[curPlat][ALT_PLATFORM_QUALITIES[curPlat].length - 1];
        quality.textContent = chosen.label;
      }
      if (
        activeTrackQuality &&
        track &&
        activeTrackQuality.trackId === track.id &&
        activeTrackQuality.downgraded &&
        !activeTrackQuality.trial
      ) {
        quality.title = `当前实播：${activeTrackQuality.actualLabel}（本曲最高）· 偏好：${activeTrackQuality.prefLabel}（切歌自动恢复）`;
      } else {
        const prefInfo = getPlatformQualityPrefInfo(curPlat);
        quality.title = `音质：${quality.textContent} · 偏好：${prefInfo.label}（点击切换）`;
      }
    }
  }
  const like = bar.querySelector<HTMLElement>("#pb-like");
  if (like && track && track.id) {
    const matchedId =
      activePlaybackOrigin && activePlaybackOrigin.trackId === track.id
        ? activePlaybackOrigin.matchedTrack?.id
        : undefined;
    const savedNow = isTrackLiked(track.id) || (matchedId ? isTrackLiked(matchedId) : false);
    const nextLikeState = savedNow ? "1" : "0";
    if (like.dataset.likeState !== nextLikeState) {
      const likeTip = savedNow ? "取消喜欢" : "喜欢";
      like.dataset.likeState = nextLikeState;
      like.innerHTML = savedNow ? QUEUE_GLYPH_LIKE_ON : QUEUE_GLYPH_LIKE;
      like.classList.toggle("on", savedNow);
      like.setAttribute("aria-pressed", String(savedNow));
      like.setAttribute("aria-label", likeTip);
      like.dataset.tip = likeTip;
    }
  }
  // 静音图标要同时看两个来源：点了静音 / 音量被拖到 0
  const mutedNow = barMuted || (prefs.musicVolume ?? 0.5) <= 0.0005;
  const mute = bar.querySelector<HTMLElement>("#pb-mute");
  if (mute) {
    const nextMuteState = mutedNow ? "1" : "0";
    if (mute.dataset.muteState !== nextMuteState) {
      mute.dataset.muteState = nextMuteState;
      mute.innerHTML = mutedNow ? PB_MUTE_ICON : PB_VOL_ICON;
      mute.classList.toggle("on", mutedNow);
      mute.setAttribute("aria-label", mutedNow ? "取消静音" : "静音");
    }
  }
  syncSleepBadge();
  syncDetailPlayButton();
  // 自绘音量条：纯 CSS 圆心锚定（--vol-pos），绝不读取 thumb.clientHeight，且仅在值变化时写 DOM，彻底根除呼出后自跳
  const volume = bar.querySelector<HTMLElement>("#pb-volume");
  if (volume) {
    const pos = volumeGainToPos(prefs.musicVolume ?? 0.5);
    const sig = `${pos.toFixed(4)}|${mutedNow ? 1 : 0}`;
    if (volume.dataset.volSig !== sig) {
      volume.dataset.volSig = sig;
      volume.style.setProperty("--vol-pos", pos.toFixed(4));
      const fill = bar.querySelector<HTMLElement>("#pb-vol-fill");
      if (fill) fill.style.transform = `scaleY(${pos})`;
      const pct = Math.round(pos * 100);
      volume.setAttribute("aria-valuenow", String(pct));
      const valEl = bar.querySelector<HTMLElement>("#pb-vol-val");
      if (valEl) valEl.textContent = String(mutedNow ? 0 : pct);
    }
  }
  syncBarProgress();
  bar.classList.toggle("empty", !track);
  // 已经开播但循环没跑起来（例如先播放后建条）：补启动
  if (!songAudio.paused) startBarProgressLoop();
  // 队列行的 ▶ 也跟着播放状态变（有指纹缓存，重复调用很便宜）
  syncQueuePlayIcons();
}

/** 时长：未解锁试听若音频流为短截断片段且已知全曲时长，按全曲时长绘制轨道以准确标出试听圆点；VIP 完整曲目直接用真实音频时长 */
function barDuration(): number {
  const audioDur = Number.isFinite(songAudio.duration) && songAudio.duration > 0 ? songAudio.duration : 0;
  const track = nowSong ?? queue[queueCursor];
  const trackDur = track && track.duration > 0 ? track.duration : 0;
  const knownFullDur = Math.max(activeTrial.fullDurationSec, trackDur);
  if (activeTrial.isTrial && knownFullDur > 15) {
    if (audioDur <= 0 || knownFullDur > audioDur + 5) return knownFullDur;
  }
  if (audioDur > 0) return audioDur;
  return knownFullDur;
}

/** 只刷进度相关的几个节点：播放时由 rAF 每帧驱动高精度锁相时钟 + 纯 GPU 亚像素合成，彻底消除跳格感 */
function syncBarProgress() {
  checkTrialPlaybackEnd();
  if (desktopInBackground) {
    pending3DRefreshAfterBg = true;
    return;
  }
  const bar = playerBar;
  if (!bar) return;
  const dur = barDuration();
  // 拖动中：填充/圆点/时间由预览接管，音频继续照常播放
  if (barSeeking) return;
  const activeTrack = nowSong ?? queue[queueCursor];
  const trialPlayable = effectiveTrialPlayableSec();
  const holdingRecoverSeek =
    pendingSeekHold &&
    pendingSeekHold.token === playToken &&
    performance.now() < pendingSeekHold.until;
  const smoothSec = !songAudio.paused && !songAudio.ended ? getSmoothAudioTime(songAudio) : songAudio.currentTime;
  const clampedSmooth = activeTrial.isTrial && trialPlayable > 5 ? Math.min(smoothSec, trialPlayable) : smoothSec;
  const currentSec = holdingRecoverSeek
    ? pendingSeekHold!.sec
    : !songAudio.src && pendingResume && activeTrack && String(activeTrack.id) === pendingResume.id
      ? pendingResume.position
      : activeTrial.stoppedAtEnd && trialPlayable > 0
        ? trialPlayable
        : clampedSmooth;
  const ratio = Math.min(1, Math.max(0, dur > 0 ? currentSec / dur : 0));
  renderSeek(ratio);
  syncQueueNowProgress(ratio);
  if (mode === "detail" && activeTab === "lyrics") syncDetailLyrics();
}

/** 侧栏“正在播放”卡下方的装饰进度条（不接收指针事件，只画播放进度） */
function syncQueueNowProgress(ratio?: number) {
  const fill = document.querySelector<HTMLElement>("#queue-now .q-now-progress > i");
  if (!fill) return;
  let value = ratio;
  if (value === undefined) {
    const dur = barDuration();
    const trialPlayable = effectiveTrialPlayableSec();
    const smoothSec = !songAudio.paused && !songAudio.ended ? getSmoothAudioTime(songAudio) : songAudio.currentTime;
    const clampedSmooth = activeTrial.isTrial && trialPlayable > 5 ? Math.min(smoothSec, trialPlayable) : smoothSec;
    const cur = activeTrial.stoppedAtEnd && trialPlayable > 0 ? trialPlayable : clampedSmooth;
    value = dur > 0 ? Math.min(1, Math.max(0, cur / dur)) : 0;
  }
  fill.style.transform = `scaleX(${value})`;
}

/** 把 0~1 的位置画到轨道/圆点/时间上（时间合成一条“当前 / 总长”） */
function renderSeek(ratio: number) {
  const bar = playerBar;
  if (!bar) return;
  const seek = bar.querySelector<HTMLElement>("#pb-seek");
  const fill = bar.querySelector<HTMLElement>("#pb-seek-fill");
  const carrier = bar.querySelector<HTMLElement>("#pb-seek-thumb-carrier");
  if (fill) fill.style.transform = `scaleX(${ratio})`;
  if (carrier) {
    // 承载层宽度恒等于轨道 100%，translate3d 百分比严格等于 ratio × 轨道宽：纯 GPU 浮点亚像素滑行、零 Layout、大小面板切换严丝合缝
    carrier.style.transform = `translate3d(${(ratio * 100).toFixed(5)}%, 0, 0)`;
  } else {
    const thumb = bar.querySelector<HTMLElement>("#pb-seek-thumb");
    if (thumb) {
      thumb.style.left = `${(ratio * 100).toFixed(4)}%`;
      thumb.style.transform = "translate3d(0, -50%, 0)";
    }
  }
  if (seek) {
    const now = String(Math.round(ratio * 1000));
    if (seek.getAttribute("aria-valuenow") !== now) seek.setAttribute("aria-valuenow", now);
    const durForDot = barDuration();
    const limitRatio = trialLimitRatio(durForDot);
    const nextTrialKey = limitRatio !== null ? `${(limitRatio * 100).toFixed(4)}%` : "none";
    if (seek.dataset.trialDotKey !== nextTrialKey) {
      seek.dataset.trialDotKey = nextTrialKey;
      const trialDot = bar.querySelector<HTMLElement>("#pb-seek-trial-dot");
      const trialCap = bar.querySelector<HTMLElement>("#pb-seek-trial-cap");
      if (trialDot && trialCap) {
        if (limitRatio !== null) {
          trialDot.style.left = nextTrialKey;
          trialDot.hidden = false;
          trialCap.style.left = nextTrialKey;
          trialCap.hidden = false;
        } else {
          trialDot.hidden = true;
          trialCap.hidden = true;
        }
      }
    }
  }
  const time = bar.querySelector("#pb-time");
  const dur = barDuration();
  if (time) {
    const fmt = (v: number) => `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, "0")}`;
    const text = `${fmt(ratio * dur)} / ${fmt(dur)}`;
    if (time.textContent !== text) time.textContent = text;
    const peekMeta = bar.querySelector("#pb-peek-meta");
    if (peekMeta) {
      const activeTrack = nowSong ?? queue[queueCursor];
      const metaText = activeTrack?.artist ? `${activeTrack.artist} · ${text}` : text;
      if (peekMeta.textContent !== metaText) peekMeta.textContent = metaText;
    }
  }
}

/** 拖动中的预览：只动画面，不 seek，音频继续播 */
function renderSeekPreview(ratio: number) {
  renderSeek(ratio);
}

let barProgressRaf = 0;

function startBarProgressLoop() {
  if (barProgressRaf || desktopInBackground) return;
  const step = () => {
    barProgressRaf = 0;
    if (!playerBar || desktopInBackground) return;
    syncBarProgress();
    if (!songAudio.paused && !desktopInBackground) barProgressRaf = requestAnimationFrame(step);
  };
  barProgressRaf = requestAnimationFrame(step);
}

function stopBarProgressLoop() {
  if (barProgressRaf) cancelAnimationFrame(barProgressRaf);
  barProgressRaf = 0;
  if (!desktopInBackground) syncBarProgress();
}
// 播放/暂停时更新详情面板按钮的文字（只认详情面板里的按钮，别碰播放条）
function syncDetailPlayButton() {
  if (desktopInBackground) {
    pending3DRefreshAfterBg = true;
    return;
  }
  const btn = document.querySelector<HTMLElement>('#detail-play, .detail-player [data-action="play-song"]');
  if (!btn) return;
  const isLoading = pendingPlayId !== null && pendingPlayId === currentSongId();
  const label = isLoading ? "⏳ 加载中…" : songAudio.paused ? "▶ 播放" : "❚❚ 暂停";
  const first = btn.firstChild;
  if (first && first.nodeType === Node.TEXT_NODE) {
    if (first.textContent !== label) first.textContent = label;
  } else {
    btn.insertAdjacentText("afterbegin", label);
  }
}
songAudio.addEventListener("play", () => {
  syncDetailPlayButton();
  pushDesktopLyricsAndTray(true);
});
songAudio.addEventListener("pause", () => {
  syncDetailPlayButton();
  pushDesktopLyricsAndTray(true);
});
songAudio.addEventListener("seeked", () => {
  if (mode === "detail" && activeTab === "lyrics") syncDetailLyrics(true);
  if (!immersiveLyrics.isOpen && immersiveLyrics.barLyricsEnabled) {
    immersiveLyrics.syncBarLyrics(effectiveTrackTime());
  }
  pushDesktopLyricsAndTray(true);
});
songAudio.addEventListener("timeupdate", () => {
  checkTrialPlaybackEnd();
  if (desktopInBackground) {
    // 后台托盘态静默跳过 4Hz 主窗口 DOM 歌词更新，仅在桌面悬浮歌词开启时继续实时推送
    if (desktopLyricsOpen || (pipLyricsWin && !pipLyricsWin.closed)) {
      pushDesktopLyricsAndTray(false);
    }
    return;
  }
  if (mode === "detail" && activeTab === "lyrics") syncDetailLyrics();
  if (!immersiveLyrics.isOpen && immersiveLyrics.barLyricsEnabled) {
    immersiveLyrics.syncBarLyrics(effectiveTrackTime());
  }
  if (isLocalVaultOpen()) {
    const snap = sampleActiveLyricSnapshot();
    syncLocalVaultLyricLine(snap.trackId, snap.lineIndex >= 0 ? snap.current : "");
  }
});

let activeTrialStart = 0;

type ActiveTrialState = {
  isTrial: boolean;
  startSec: number;
  endSec: number;
  playableSec: number;
  fullDurationSec: number;
  streamUrl: string;
  trackId: number;
  stoppedAtEnd: boolean;
  endedToken: number;
  recoverCount: number;
};

const activeTrial: ActiveTrialState = {
  isTrial: false,
  startSec: 0,
  endSec: 0,
  playableSec: 0,
  fullDurationSec: 0,
  streamUrl: "",
  trackId: 0,
  stoppedAtEnd: false,
  endedToken: -1,
  recoverCount: 0,
};

let trialStallTimer: number | undefined;
let lastTrialClampNotifyAt = 0;

function clearTrialStallTimer() {
  if (trialStallTimer !== undefined) {
    window.clearTimeout(trialStallTimer);
    trialStallTimer = undefined;
  }
}

function resetActiveTrial(trackId = 0) {
  clearTrialStallTimer();
  activeTrial.isTrial = false;
  activeTrial.startSec = 0;
  activeTrial.endSec = 0;
  activeTrial.playableSec = 0;
  activeTrial.fullDurationSec = 0;
  activeTrial.streamUrl = "";
  activeTrial.trackId = trackId;
  activeTrial.stoppedAtEnd = false;
  activeTrial.endedToken = -1;
  activeTrial.recoverCount = 0;
  activeTrialStart = 0;
}

function configureActiveTrial(opts: {
  trackId: number;
  isTrial: boolean;
  startSec?: number;
  endSec?: number;
  fullDurationSec?: number;
  streamUrl: string;
}) {
  clearTrialStallTimer();
  activeTrial.isTrial = Boolean(opts.isTrial);
  activeTrial.startSec = activeTrial.isTrial ? Math.max(0, opts.startSec ?? 0) : 0;
  activeTrial.endSec = activeTrial.isTrial ? Math.max(0, opts.endSec ?? 0) : 0;
  activeTrial.playableSec =
    activeTrial.isTrial && activeTrial.endSec > activeTrial.startSec
      ? activeTrial.endSec - activeTrial.startSec
      : 0;
  activeTrial.fullDurationSec =
    Number.isFinite(opts.fullDurationSec) && (opts.fullDurationSec ?? 0) > 0
      ? Number(opts.fullDurationSec)
      : 0;
  activeTrial.streamUrl = opts.streamUrl;
  activeTrial.trackId = opts.trackId;
  activeTrial.stoppedAtEnd = false;
  activeTrial.endedToken = -1;
  activeTrial.recoverCount = 0;
  activeTrialStart = activeTrial.startSec;
}

function currentBufferedEndSec(): number {
  let maxEnd = 0;
  try {
    const buf = songAudio.buffered;
    for (let i = 0; i < buf.length; i += 1) {
      const e = buf.end(i);
      if (Number.isFinite(e) && e > maxEnd) maxEnd = e;
    }
  } catch {
    /* ignore */
  }
  return maxEnd;
}

function effectiveTrialPlayableSec(): number {
  if (!activeTrial.isTrial) return 0;
  if (activeTrial.playableSec > 5) return activeTrial.playableSec;
  const audioDur = Number.isFinite(songAudio.duration) && songAudio.duration > 5 ? songAudio.duration : 0;
  if (audioDur > 5) {
    const fullDur = Math.max(activeTrial.fullDurationSec, (nowSong ?? queue[queueCursor])?.duration ?? 0);
    if ((fullDur > 0 && fullDur > audioDur + 5) || audioDur <= 80) {
      return audioDur;
    }
  }
  return 0;
}

/** 仅未解锁试听且存在明确可试听上限时返回圆点在进度条上的比例；VIP 完整曲目永远返回 null（绝不显示小圆点） */
function trialLimitRatio(dur: number): number | null {
  if (!activeTrial.isTrial || dur <= 5) return null;
  const playable = effectiveTrialPlayableSec();
  if (playable <= 5 || dur <= playable + 3) return null;
  const r = playable / dur;
  return r > 0.02 && r < 0.985 ? r : null;
}

let pendingSeekHold: { token: number; sec: number; until: number } | null = null;

function recoverAudioStreamAt(targetSec: number, shouldPlay: boolean) {
  const url = activeTrial.streamUrl || songAudio.src;
  if (!url || !nowSong) return;
  const trackId = nowSong.id;
  const token = playToken;
  const safeTarget = Math.max(0, targetSec);
  pendingSeekHold = { token, sec: safeTarget, until: performance.now() + 3000 };
  activeTrial.stoppedAtEnd = false;
  clearTrialStallTimer();
  songAudio.pause();
  songAudio.src = url;
  songAudio.load();
  const onMeta = () => {
    if (pendingSeekHold?.token === token) pendingSeekHold = null;
    if (token !== playToken || nowSong?.id !== trackId) return;
    const playable = effectiveTrialPlayableSec();
    const maxT =
      playable > 5
        ? Math.max(0, playable - 0.5)
        : Number.isFinite(songAudio.duration) && songAudio.duration > 0
          ? songAudio.duration
          : safeTarget;
    const clamped = Math.min(safeTarget, maxT);
    try {
      songAudio.currentTime = clamped;
      resetSmoothAudioClock(clamped);
    } catch {
      /* ignore */
    }
    syncBarProgress();
    syncDetailProgress();
    if (shouldPlay) {
      playIntent = true;
      startPlayback();
    }
  };
  songAudio.addEventListener("loadedmetadata", onMeta, { once: true });
}

function seekAudioSafely(
  targetAudioSec: number,
  opts?: { notifyClamp?: boolean; autoResumeOnRecover?: boolean },
) {
  if (!songAudio.src && !activeTrial.streamUrl) {
    const activeTrack = nowSong ?? queue[queueCursor];
    if (activeTrack) {
      const dur = barDuration();
      const clamped = Math.max(0, dur > 0 ? Math.min(dur, targetAudioSec) : targetAudioSec);
      pendingResume = { id: String(activeTrack.id), position: clamped };
      syncBarProgress();
      syncDetailProgress();
    }
    return;
  }
  const playable = effectiveTrialPlayableSec();
  let safeSec = Math.max(0, targetAudioSec);
  if (activeTrial.isTrial && playable > 5 && safeSec >= playable - 0.35) {
    safeSec = Math.max(0, playable - 1.0);
    if (opts?.notifyClamp !== false) {
      const nowMs = Date.now();
      if (nowMs - lastTrialClampNotifyAt > 1100) {
        lastTrialClampNotifyAt = nowMs;
        notify(`当前仅支持试听至 ${fmtTrackTime(playable)}`);
      }
    }
  } else {
    const audioDur = Number.isFinite(songAudio.duration) && songAudio.duration > 0 ? songAudio.duration : 0;
    if (audioDur > 0 && !activeTrial.isTrial) {
      safeSec = Math.min(audioDur, safeSec);
    }
  }

  const wasStoppedAtEnd = activeTrial.stoppedAtEnd;
  activeTrial.stoppedAtEnd = false;
  activeTrial.endedToken = -1;
  clearTrialStallTimer();

  const needsRecover =
    Boolean(songAudio.error) ||
    songAudio.readyState === 0 ||
    (activeTrial.isTrial && (songAudio.ended || wasStoppedAtEnd));

  if (needsRecover) {
    const shouldPlay = playIntent || (Boolean(opts?.autoResumeOnRecover) && wasStoppedAtEnd);
    recoverAudioStreamAt(safeSec, shouldPlay);
    return;
  }

  try {
    pendingSeekHold = null;
    songAudio.currentTime = safeSec;
    resetSmoothAudioClock(safeSec);
  } catch {
    recoverAudioStreamAt(safeSec, playIntent);
    return;
  }
  syncBarProgress();
  syncDetailProgress();
  if (playIntent && songAudio.paused) {
    startPlayback();
  }
}

function handleTrialReachedEnd() {
  if (!activeTrial.isTrial) {
    advanceAfterEnd();
    return;
  }
  if (activeTrial.endedToken === playToken) return;
  activeTrial.endedToken = playToken;
  clearTrialStallTimer();

  if (sleepAfterTrack) {
    advanceAfterEnd();
    return;
  }

  if (prefs.trialAutoNext && queue.length > 1) {
    notify("试听已结束，已切至下一首");
    advanceAfterEnd(true);
    return;
  }

  // 未开启试听自动切歌（或队列仅 1 首）：平稳停靠在试听圆点处，保持随时拖回续播/重播
  activeTrial.stoppedAtEnd = true;
  playIntent = false;
  clearPendingFadeOut();
  songAudio.pause();
  setAudioFadeImmediate(1);
  syncBarProgress();
  syncDetailProgress();
  syncPlayerBar();
  pushPlayback();
  pushDesktopLyricsAndTray(true);
  if (nowSong) scheduleNextTrackPreload(nowSong.id, playToken);
  notify("试听已结束");
}

function checkTrialPlaybackEnd() {
  if (!activeTrial.isTrial || activeTrial.stoppedAtEnd || !playIntent || songAudio.paused) return;
  const playable = effectiveTrialPlayableSec();
  if (playable > 5 && songAudio.currentTime >= playable - 0.22) {
    handleTrialReachedEnd();
  }
}

function scheduleTrialTailWatchdog(immediateIfErrored = false) {
  if (!activeTrial.isTrial || activeTrial.stoppedAtEnd || !playIntent) return;
  const cur = songAudio.currentTime;
  const playable = effectiveTrialPlayableSec();
  const bufEnd = currentBufferedEndSec();
  const nearKnownEnd = playable > 5 && cur >= playable - 1.2;
  const nearTruncatedEof = cur >= 15 && bufEnd > 14 && cur >= bufEnd - 1.2;
  if (!nearKnownEnd && !nearTruncatedEof) return;
  if (immediateIfErrored && songAudio.error) {
    if (activeTrial.playableSec <= 0 && cur >= 15) activeTrial.playableSec = Math.round(cur);
    handleTrialReachedEnd();
    return;
  }
  if (trialStallTimer !== undefined) return;
  const snapCur = cur;
  const snapToken = playToken;
  trialStallTimer = window.setTimeout(() => {
    trialStallTimer = undefined;
    if (snapToken !== playToken || !activeTrial.isTrial || activeTrial.stoppedAtEnd || !playIntent) return;
    if (Math.abs(songAudio.currentTime - snapCur) <= 0.25) {
      if (activeTrial.playableSec <= 0 && snapCur >= 15) {
        activeTrial.playableSec = Math.round(snapCur);
      }
      handleTrialReachedEnd();
    }
  }, 1200);
}

/** 一首放完：按循环模式决定下一首（在特写里也保持在特写；forceNext=true 用于 VIP 试听自动顺切避免死循环） */
function advanceAfterEnd(forceNext = false) {
  if (sleepAfterTrack) {
    clearSleepTimer(false);
    playIntent = false;
    songAudio.pause();
    syncPlayerBar();
    notify("本首播放完毕，已按睡眠定时停止");
    return;
  }
  const loop = currentLoop();
  if (loop === "单曲循环" && !forceNext) {
    songAudio.currentTime = 0;
    startPlayback();
    return;
  }
  if (!queue.length) return;
  let next = queueCursor;
  if (loop === "随机播放") {
    if (queue.length > 1) {
      let guard = 0;
      do {
        next = Math.floor(Math.random() * queue.length);
        guard += 1;
      } while (next === queueCursor && guard < 20);
    }
  } else {
    next = queueCursor + 1;
    if (next >= queue.length) {
      if (loop === "顺序播放") return; // 顺序播到最后一首就停
      next = 0; // 列表循环回到第一首
    }
  }
  if (queueSource === "roam") void maybeExtendRoam();
  jumpToQueue(next);
}
function checkAutoCrossfade() {
  const xfade = getAcousticSettings().crossfadeSec;
  if (xfade <= 0.15) return;
  if (!playIntent || songAudio.paused || !songAudio.src) return;
  if (activeTrial.isTrial || sleepAfterTrack || queue.length <= 1) return;
  const loop = currentLoop();
  if (loop === "单曲循环") return;
  if (loop === "顺序播放" && queueCursor + 1 >= queue.length) return;
  if (crossfadedForPlayToken === playToken) return;
  const dur = songAudio.duration;
  const cur = songAudio.currentTime;
  if (!Number.isFinite(dur) || dur <= xfade + 5 || !Number.isFinite(cur)) return;
  const rem = dur - cur;
  if (rem > 0.12 && rem <= xfade) {
    crossfadedForPlayToken = playToken;
    pendingCrossfadeSec = Math.min(xfade, Math.max(0.4, rem - 0.05));
    advanceAfterEnd(false);
  }
}

songAudio.addEventListener("timeupdate", () => {
  tickAcousticLoudness(performance.now());
  checkAutoCrossfade();
});

songAudio.addEventListener("ended", () => {
  if (activeTrial.isTrial) handleTrialReachedEnd();
  else advanceAfterEnd();
});
songAudio.addEventListener("waiting", () => scheduleTrialTailWatchdog(false));
songAudio.addEventListener("stalled", () => scheduleTrialTailWatchdog(false));
songAudio.addEventListener("loadedmetadata", () => {
  const audioDur = Number.isFinite(songAudio.duration) && songAudio.duration > 0 ? songAudio.duration : 0;
  const curTrack = nowSong;
  if (curTrack && isLocalTrackId(curTrack.id) && audioDur > 1 && curTrack.duration <= 1) {
    curTrack.duration = Math.round(audioDur);
    const qRow = queue.find((t) => t.id === curTrack.id);
    if (qRow) qRow.duration = curTrack.duration;
    void syncLocalTrackDuration(curTrack.id, audioDur);
    renderQueuePanel(true);
  }
  let fullDur = Math.max(activeTrial.fullDurationSec, curTrack?.duration ?? 0);
  if (curTrack && fullDur <= 5) {
    const plat = platformOfTrackId(curTrack.id);
    const altDur =
      plat === "kugou"
        ? getKugouTrackById(curTrack.id)?.duration ?? 0
        : plat === "qq"
          ? getQqTrackById(curTrack.id)?.duration ?? 0
          : 0;
    if (altDur > 5) {
      fullDur = altDur;
      activeTrial.fullDurationSec = altDur;
    }
  }
  if (!activeTrial.isTrial && curTrack) {
    const realDur = fullDur > 15 ? fullDur : audioDur > 65 ? audioDur : 0;
    const effId = effectiveLyricSongId(curTrack.id);
    if (effId && realDur > 15 && lyricCacheMissingDur.has(effId) && !lyricDurReupgradeDone.has(effId)) {
      lyricDurReupgradeDone.add(effId);
      lyricCacheMissingDur.delete(effId);
      const lt = effectiveLyricTrack(curTrack);
      void fetchLyrics(effId, { name: lt.name, artist: lt.artist, album: lt.album || curTrack.album, duration: realDur })
        .then((upgraded) => {
          if (upgraded.some((l) => Boolean(l.words && l.words.length >= 2))) {
            setCachedLyrics(effId, upgraded, true);
            if (nowSong?.id === curTrack.id) {
              syncImmersiveLyricsTrack(false);
              pushDesktopLyricsAndTray(true);
            }
          }
        })
        .catch(() => {});
    }
  }
  if (activeTrial.isTrial) {
    // 若实际试听流本身是短截断文件（<= 80s 且短于全曲），以浏览器实测的精确时长校准可试听上限（如 QQ RS02 60.06s、酷狗试听 60s）
    if (audioDur > 5 && audioDur <= 80 && (fullDur <= 0 || fullDur > audioDur + 3)) {
      activeTrial.playableSec = audioDur;
    } else if (activeTrial.playableSec <= 0 && audioDur > 5 && fullDur > audioDur + 3) {
      activeTrial.playableSec = audioDur;
    }
    // 网易云等平台若旧历史/收藏缺少全曲时长，自动轻量补查一次全曲时长以准确标出试听小圆点
    if (curTrack && curTrack.id > 0 && fullDur <= 5) {
      const tid = curTrack.id;
      void fetchSongDetails([tid])
        .then((list) => {
          const det = list[0];
          if (det && det.duration > 10 && nowSong?.id === tid && activeTrial.isTrial) {
            activeTrial.fullDurationSec = det.duration;
            syncBarProgress();
          }
        })
        .catch(() => {});
    }
  } else if (curTrack && audioDur > 5) {
    const trackPlat = platformOfTrackId(curTrack.id);
    // 兜底防漏检：接口漏标 trial 但实际音频为短截断试听（<= 75s 且全曲 > 120s 且短于全曲 55%）
    if (audioDur <= 75 && fullDur > 120 && audioDur < fullDur * 0.55) {
      activeTrial.isTrial = true;
      activeTrial.playableSec = audioDur;
      activeTrial.fullDurationSec = fullDur;
      activeTrial.trackId = curTrack.id;
      if (trackPlat !== "spotify" && effectiveTrackFee(curTrack) !== 4) {
        markTrackFeeRuntime(curTrack.id, 1);
      }
      syncPlayerBar();
    } else if (
      (trackPlat === "qq" || trackPlat === "kugou") &&
      !isAltTrackQualityProbed(trackPlat, curTrack.id) &&
      accountTierForTrack(curTrack.id) === "none" &&
      effectiveTrackFee(curTrack) === 1 &&
      (audioDur > 75 || (fullDur > 15 && audioDur >= fullDur - 8))
    ) {
      // 仅对未经平台权威探测的旧猜测 VIP 标做摘除；已被 /privilege/lite 或 QQ GetDetail 确认的真 VIP 曲目绝不因账号限免/畅听完整播完而被误删 VIP 标
      markTrackFeeRuntime(curTrack.id, 0);
    }
  }
  syncBarProgress();
});

songAudio.addEventListener("timeupdate", syncDetailProgress);
// 播放进度与启停态交给 3D 场景（驱动卷径、白色六齿轮毂与角落白色导向轮；暂停/缓冲/结束瞬间立即停转）
const pushPlayback = () => {
  if (!scene || desktopInBackground) return;
  const rawDur = Number.isFinite(songAudio.duration) && songAudio.duration > 0 ? songAudio.duration : barDuration();
  const dur = Number.isFinite(rawDur) && rawDur > 0 ? rawDur : 0;
  const playingNow = playIntent && !songAudio.paused && !songAudio.ended && songAudio.readyState >= 2;
  const progress = dur > 0 ? Math.min(1, Math.max(0, songAudio.currentTime / dur)) : 0;
  scene.setPlayback(progress, playingNow, dur);
  scene.setDeckVolume(barMuted || songAudio.muted ? 0 : volumeGainToPos(songAudio.volume));
};
songAudio.addEventListener("timeupdate", pushPlayback);
songAudio.addEventListener("play", pushPlayback);
songAudio.addEventListener("playing", pushPlayback);
songAudio.addEventListener("pause", pushPlayback);
songAudio.addEventListener("ended", pushPlayback);
songAudio.addEventListener("waiting", pushPlayback);
songAudio.addEventListener("stalled", pushPlayback);
songAudio.addEventListener("emptied", pushPlayback);
songAudio.addEventListener("loadedmetadata", pushPlayback);
songAudio.addEventListener("loadedmetadata", syncDetailProgress);
document.addEventListener("input", (event) => {
  const target = event.target as HTMLElement | null;
  if (target?.id !== "detail-seek") return;
  const seek = target as HTMLInputElement;
  const dur = barDuration();
  if (dur > 0) {
    seekAudioSafely((Number(seek.value) / 1000) * dur, { notifyClamp: true, autoResumeOnRecover: true });
  }
});

let playToken = 0;

/* ---- 四平台秒切歌管线：音频 URL 短期缓存 + 单飞去重 + 延迟可取消拍点图 + 下一首后台预解析/静默预缓冲 ---- */
type ResolvedTrackAudio = {
  url: string | null;
  level?: string;
  trial?: boolean;
  trialStart?: number;
  trialEnd?: number;
  fullDuration?: number;
  streamDurationSec?: number;
  qualityKey?: string;
  requestedQualityKey?: string;
  qualityLabel?: string;
  authExpired?: boolean;
  noPreview?: boolean;
  spotifyNeedsPremium?: boolean;
  needsTierRecheck?: boolean;
  unlockedBy?: "kugou-concept";
};

const AUDIO_CACHE_TTL_MS = 8 * 60 * 1000;
const AUDIO_CACHE_MAX_ENTRIES = 60;
const resolvedAudioCache = new Map<string, { value: ResolvedTrackAudio; expiresAt: number }>();
const inflightAudioResolve = new Map<string, Promise<ResolvedTrackAudio>>();

function activeQualityCacheKey(plat: MusicPlatform): string {
  if (plat === "netease") return `${getNeteaseQualityPref()}:${accountTier}`;
  return `${getAltPlatformQuality(plat) ?? "auto"}:${getCachedAltAccountTier(plat)}`;
}

function audioCacheKeyOf(trackId: number, plat = platformOfTrackId(trackId)): string {
  const extra = plat === "kugou" ? `:fl${prefs.kugouFreeListen ? 1 : 0}` : "";
  return `${plat}:${trackId}:${activeQualityCacheKey(plat)}${extra}`;
}

function invalidateResolvedAudioCache(plat?: MusicPlatform, trackId?: number) {
  if (trackId !== undefined) {
    const p = plat ?? platformOfTrackId(trackId);
    const prefix = `${p}:${trackId}:`;
    for (const k of resolvedAudioCache.keys()) {
      if (k.startsWith(prefix)) resolvedAudioCache.delete(k);
    }
    return;
  }
  if (plat) {
    const prefix = `${plat}:`;
    for (const k of resolvedAudioCache.keys()) {
      if (k.startsWith(prefix)) resolvedAudioCache.delete(k);
    }
    return;
  }
  resolvedAudioCache.clear();
}

function putResolvedAudioCache(key: string, value: ResolvedTrackAudio) {
  if (!value.url) return;
  if (resolvedAudioCache.size >= AUDIO_CACHE_MAX_ENTRIES) {
    const oldest = resolvedAudioCache.keys().next().value;
    if (oldest !== undefined) resolvedAudioCache.delete(oldest);
  }
  resolvedAudioCache.set(key, { value, expiresAt: Date.now() + AUDIO_CACHE_TTL_MS });
}

function onAltTrackIndexBackfilled(trackId: number) {
  invalidateEmptyLyricCache(trackId);
  if (nowSong?.id === trackId) {
    syncImmersiveLyricsTrack(true);
  }
  if (mode === "detail" && activeTab === "lyrics" && currentSongId() === trackId) {
    void loadDetailLyrics(trackId);
  }
}

async function resolveTrackAudioForPlatform(track: Track, bypassCache = false): Promise<ResolvedTrackAudio> {
  if (isLocalTrackId(track.id)) {
    const lm = getLocalTrackMeta(track.id);
    return {
      url: `/local/stream/${track.id}`,
      level: "lossless",
      qualityKey: "local",
      requestedQualityKey: "local",
      qualityLabel: lm?.format || "本地",
      trial: false,
      fullDuration: (lm?.duration || track.duration) > 1 ? lm?.duration || track.duration : undefined,
    };
  }
  const trackPlat = platformOfTrackId(track.id);
  const cacheKey = audioCacheKeyOf(track.id, trackPlat);
  if (!bypassCache) {
    const cached = resolvedAudioCache.get(cacheKey);
    if (cached) {
      if (Date.now() < cached.expiresAt && cached.value.url) {
        return cached.value;
      }
      resolvedAudioCache.delete(cacheKey);
    }
    const existing = inflightAudioResolve.get(cacheKey);
    if (existing) return existing;
  }

  const job = (async (): Promise<ResolvedTrackAudio> => {
    const multi = loadMultiAuth();
    const kw = `${track.artist || ""} ${track.name}`.trim();
    if (trackPlat === "kugou") {
      let kgItem = getKugouTrackById(track.id);
      // 兼容旧版会话恢复的队列（重启前未持久化哈希索引）：按歌名+歌手自动回查补全哈希，避免误跳过酷狗直连
      if (!kgItem && kw) {
        const hits = await kugouSearchSongs(kw, 5).catch(() => []);
        const exact =
          hits.find((h) => h.id === track.id) ??
          (track.duration > 5
            ? hits.find((h) => h.duration > 5 && Math.abs(h.duration - track.duration) <= 6)
            : null) ??
          hits[0];
        if (exact) {
          kgItem = { ...exact, id: track.id };
          registerKugouTrack(kgItem);
          onAltTrackIndexBackfilled(track.id);
        }
      }
      if (!kgItem) return { url: null };
      const kgRes = await kugouResolveAudio(kgItem);
      const out: ResolvedTrackAudio = {
        url: kgRes.url,
        level: "kugou",
        trial: kgRes.trial,
        trialStart: kgRes.trialStart,
        trialEnd: kgRes.trialEnd,
        fullDuration: kgRes.fullDuration,
        qualityKey: kgRes.qualityKey,
        requestedQualityKey: kgRes.requestedQualityKey,
        qualityLabel: kgRes.qualityLabel,
        authExpired: kgRes.authExpired,
        noPreview: kgRes.noPreview,
        unlockedBy: kgRes.unlockedBy,
      };
      putResolvedAudioCache(cacheKey, out);
      return out;
    }
    if (trackPlat === "qq") {
      let qqItem = getQqTrackById(track.id);
      if (!qqItem && kw) {
        const hits = await qqSearchSongs(kw, 5).catch(() => []);
        const exact =
          hits.find((h) => h.id === track.id) ??
          (track.duration > 5
            ? hits.find((h) => h.duration > 5 && Math.abs(h.duration - track.duration) <= 6)
            : null) ??
          hits[0];
        if (exact) {
          qqItem = { ...exact, id: track.id };
          registerQqTrack(qqItem);
          onAltTrackIndexBackfilled(track.id);
        }
      }
      if (!qqItem) return { url: null };
      const qqRes = await qqResolveAudio(qqItem);
      if (qqRes.tierDemoted) refreshAltTierViews();
      const out: ResolvedTrackAudio = {
        url: qqRes.url,
        level: "qq",
        trial: qqRes.trial,
        trialStart: qqRes.trialStart,
        trialEnd: qqRes.trialEnd,
        fullDuration: qqRes.fullDuration,
        qualityKey: qqRes.qualityKey,
        requestedQualityKey: qqRes.requestedQualityKey,
        qualityLabel: qqRes.qualityLabel,
        authExpired: qqRes.authExpired,
        noPreview: qqRes.noPreview,
        needsTierRecheck: qqRes.needsTierRecheck,
      };
      putResolvedAudioCache(cacheKey, out);
      return out;
    }
    if (trackPlat === "spotify") {
      let spItem = getSpotifyTrackById(track.id);
      if (!spItem && kw) {
        const hits = await spotifySearchSongs(kw, 5).catch(() => []);
        const exact = hits.find((h) => h.id === track.id) ?? hits[0];
        if (exact) {
          spItem = { ...exact, id: track.id };
          registerSpotifyTrack(spItem);
          onAltTrackIndexBackfilled(track.id);
        }
      }
      if (spItem) {
        const spRes = await spotifyResolveAudio(spItem);
        if (spRes.url) {
          if (syncSpotifyAccountPremiumRuntime(true)) refreshAltTierViews();
          const out: ResolvedTrackAudio = {
            url: spRes.url,
            level: "spotify",
            trial: false,
            fullDuration: spRes.fullDuration,
            qualityKey: spRes.qualityKey,
            requestedQualityKey: spRes.requestedQualityKey,
            qualityLabel: spRes.qualityLabel,
          };
          putResolvedAudioCache(cacheKey, out);
          return out;
        }
        if (spRes.authExpired) return { url: null, authExpired: true };
        if (
          spRes.code === "subscription-required" ||
          spRes.code === "premium-required" ||
          (multi.accounts.spotify.connected && multi.accounts.spotify.premium === false)
        ) {
          if (spRes.code === "subscription-required" || spRes.code === "premium-required") {
            if (syncSpotifyAccountPremiumRuntime(false)) refreshAltTierViews();
          }
          return { url: null, spotifyNeedsPremium: true };
        }
        return { url: null };
      }
      if (multi.accounts.spotify.connected && multi.accounts.spotify.premium === false) {
        return { url: null, spotifyNeedsPremium: true };
      }
      return { url: null };
    }
    const targetLevel = resolveNeteaseTargetLevel({
      pref: getNeteaseQualityPref(),
      accountTier,
      songMax: songMaxLevel.get(track.id) ?? null,
    });
    const neRes = await resolveAudio(track.id, {
      fee: effectiveTrackFee(track),
      accountTier,
      targetLevel,
    });
    const out: ResolvedTrackAudio = {
      url: neRes.url,
      level: neRes.level,
      qualityKey: neRes.level,
      requestedQualityKey: neRes.requestedLevel ?? targetLevel,
      trial: neRes.trial,
      trialStart: neRes.trialStart,
      trialEnd: neRes.trialEnd,
      fullDuration: track.duration > 5 ? track.duration : undefined,
      streamDurationSec: neRes.streamDurationSec,
      authExpired: neRes.authExpired,
    };
    putResolvedAudioCache(cacheKey, out);
    return out;
  })();

  inflightAudioResolve.set(cacheKey, job);
  try {
    return await job;
  } finally {
    if (inflightAudioResolve.get(cacheKey) === job) {
      inflightAudioResolve.delete(cacheKey);
    }
  }
}

let pendingBeatMapTimer: number | undefined;
let pendingBeatMapUrl: string | null = null;
let pendingBeatMapToken = 0;

function cancelScheduledBeatMap() {
  if (pendingBeatMapTimer !== undefined) {
    window.clearTimeout(pendingBeatMapTimer);
    pendingBeatMapTimer = undefined;
  }
  pendingBeatMapUrl = null;
  cancelBeatMapPrime();
}

function scheduleBeatMapAfterPlaying(url: string, token: number) {
  if (pendingBeatMapTimer !== undefined) {
    window.clearTimeout(pendingBeatMapTimer);
    pendingBeatMapTimer = undefined;
  }
  pendingBeatMapUrl = url;
  pendingBeatMapToken = token;
}

let preloadAudioEl: HTMLAudioElement | null = null;
let preloadAudioTrackId: number | null = null;
let preloadAudioTimer: number | undefined;
let preloadedForPlayToken = -1;

function resetAudioPreloader() {
  if (preloadAudioTimer !== undefined) {
    window.clearTimeout(preloadAudioTimer);
    preloadAudioTimer = undefined;
  }
  preloadAudioTrackId = null;
  if (preloadAudioEl) {
    try {
      preloadAudioEl.pause();
      preloadAudioEl.removeAttribute("src");
      preloadAudioEl.load();
    } catch {
      /* ignore */
    }
  }
}

function canPreloadTrackAudio(track: Track | null | undefined): boolean {
  if (!track?.id) return false;
  const plat = platformOfTrackId(track.id);
  if (plat === "spotify") {
    const sp = loadMultiAuth().accounts.spotify;
    if (!sp.connected || sp.premium === false) return false;
  }
  return true;
}

function prewarmTrackForPlayback(track: Track | null | undefined) {
  if (!track?.id) return;
  void prefetchLyricsSilently(track.id);
  warmCoverImages([track], 1);
  if (canPreloadTrackAudio(track)) {
    void resolveTrackAudioForPlatform(track).catch(() => {});
  }
}

let backgroundPreloadLite = false;

function scheduleNextTrackPreload(currentTrackId: number, token: number) {
  if (preloadedForPlayToken === token) return;
  preloadedForPlayToken = token;
  backgroundPreloadLite = false;
  if (preloadAudioTimer !== undefined) {
    window.clearTimeout(preloadAudioTimer);
    preloadAudioTimer = undefined;
  }
  if (queue.length <= 1) return;
  const nextTrack = queue[(queueCursor + 1) % queue.length];
  if (!nextTrack || nextTrack.id === currentTrackId) return;
  preloadAudioTimer = window.setTimeout(() => {
    preloadAudioTimer = undefined;
    if (token !== playToken) return;
    if (!activeTrial.isTrial && !activeTrial.stoppedAtEnd && (songAudio.paused || !playIntent)) return;
    const target = queue[(queueCursor + 1) % queue.length];
    if (!target || target.id === currentTrackId) return;
    // 托盘/全屏休眠后台期间采用轻量化预加载：仅预解析下一首音频 URL（保 0 等待切歌），开着桌面歌词时再预拉下一首歌词，
    // 跳过后台不可见的 3D 封面解码/Canvas 取色、第二条 <audio> 媒体解码器与 next2，彻底消除后台切歌引发的 +40~65MB 运存尖峰
    if (desktopInBackground) {
      backgroundPreloadLite = true;
      if (desktopLyricsOpen || (pipLyricsWin && !pipLyricsWin.closed)) {
        void prefetchLyricsSilently(target.id);
      }
      if (canPreloadTrackAudio(target)) {
        void resolveTrackAudioForPlatform(target).catch(() => {});
      }
      return;
    }
    void prefetchLyricsSilently(target.id);
    warmCoverImages([target], 1);
    if (canPreloadTrackAudio(target)) {
      void resolveTrackAudioForPlatform(target)
        .then((res) => {
          if (token !== playToken || !res.url || desktopInBackground) return;
          if (!activeTrial.isTrial && !activeTrial.stoppedAtEnd && (songAudio.paused || !playIntent)) return;
          if (!preloadAudioEl) {
            preloadAudioEl = document.createElement("audio");
            preloadAudioEl.muted = true;
            preloadAudioEl.volume = 0;
            // metadata 预热连接与音频头即可 0ms 切歌，不再把整首 40 MB 无损提前灌满媒体进程内存
            preloadAudioEl.preload = "metadata";
            preloadAudioEl.crossOrigin = "anonymous";
          }
          if (preloadAudioTrackId === target.id && preloadAudioEl.src === res.url) return;
          preloadAudioTrackId = target.id;
          preloadAudioEl.src = res.url;
          preloadAudioEl.load();
        })
        .catch(() => {});
    }
    // 同步预解析再下一首 URL + 歌词（入 8 分钟内存缓存，连切 2 首试听也零等待）
    if (queue.length > 2) {
      const next2 = queue[(queueCursor + 2) % queue.length];
      if (next2 && next2.id !== currentTrackId && next2.id !== target.id) {
        void prefetchLyricsSilently(next2.id);
        if (canPreloadTrackAudio(next2)) {
          void resolveTrackAudioForPlatform(next2).catch(() => {});
        }
      }
    }
  }, 600);
}

// 首帧真正出声后再排程后台拍点图（+600ms，不与起播抢带宽）与下一首预解析/预缓冲（+600ms）
songAudio.addEventListener("playing", () => {
  clearTrialStallTimer();
  activeTrial.stoppedAtEnd = false;
  const url = pendingBeatMapUrl;
  const token = pendingBeatMapToken;
  if (url && token === playToken && pendingBeatMapTimer === undefined) {
    pendingBeatMapUrl = null;
    pendingBeatMapTimer = window.setTimeout(() => {
      pendingBeatMapTimer = undefined;
      if (token !== playToken || songAudio.paused || songAudio.src !== url) return;
      void primeBeatMap(url);
    }, 600);
  }
  if (nowSong) {
    scheduleNextTrackPreload(nowSong.id, playToken);
  }
});

songAudio.addEventListener("pause", () => {
  if (!activeTrial.isTrial && !activeTrial.stoppedAtEnd && preloadAudioTimer !== undefined) {
    window.clearTimeout(preloadAudioTimer);
    preloadAudioTimer = undefined;
  }
});

songAudio.addEventListener("error", () => {
  if (activeTrial.isTrial && playIntent) {
    scheduleTrialTailWatchdog(true);
  }
  if (nowSong) {
    invalidateResolvedAudioCache(undefined, nowSong.id);
  }
});

/** 起播即把这首歌绑定到队列当前位：统一通过账本推进 nowId，绝不私自篡改 queueCursor */
function bindPlayedTrackToQueue(track: Track) {
  if (!queue.length) return;
  if (queue[queueCursor]?.id === track.id && mirrorQueue.nowId === track.id) return;
  const index = queue.findIndex((item) => item.id === track.id);
  if (index >= 0) {
    if (mirrorQueue.tracks.length !== queue.length || mirrorQueue.tracks[index]?.id !== track.id) {
      mirrorQueue = reduceQueue(emptyQueueState<Track>(), {
        type: "setQueue",
        tracks: queue,
        nowId: track.id,
      });
      projectStoreToLegacy();
      renderQueuePanel();
      syncPlayerBar();
    } else {
      dispatch({ type: "play", id: track.id });
    }
  }
}

let fadeOutTimer: number | undefined;
function clearPendingFadeOut() {
  if (fadeOutTimer !== undefined) {
    window.clearTimeout(fadeOutTimer);
    fadeOutTimer = undefined;
  }
}

async function playSong(track: Track) {
  // 用户选歌 = 想播放；若加载期间点了暂停，playIntent 会被置回 false
  clearPendingFadeOut();
  // 切歌瞬间中止上一首拍点图下载；若目标正好命中已预缓冲的下一首，则保留预热缓存供 <audio> 秒接管
  cancelScheduledBeatMap();
  if (preloadAudioTrackId !== track.id) {
    resetAudioPreloader();
  } else if (preloadAudioTimer !== undefined) {
    window.clearTimeout(preloadAudioTimer);
    preloadAudioTimer = undefined;
  }
  playIntent = true;
  const token = ++playToken;
  const requestedXfade = pendingCrossfadeSec;
  pendingCrossfadeSec = 0;
  const cfgXfade = getAcousticSettings().crossfadeSec;
  const plannedCrossfadeSec =
    requestedXfade > 0.12
      ? requestedXfade
      : !songAudio.paused && songAudio.src && cfgXfade > 0.15
        ? Math.min(0.4, cfgXfade)
        : 0;
  // 若当前正在播上一首且启用了普通渐出（未走双轨交叉淡化），给当前曲目一个短促柔和的切歌微渐出
  if (plannedCrossfadeSec <= 0 && !songAudio.paused && songAudio.src && prefs.fadeOutSec > 0.02) {
    rampAudioFade(0.0001, Math.min(prefs.fadeOutSec, 0.22));
  }
  const prevTrackId = nowSong?.id ?? null;
  if (
    !suppressNextPrevPush &&
    prevTrackId !== null &&
    prevTrackId !== track.id &&
    queue.some((t) => t.id === prevTrackId)
  ) {
    if (sessionPrevStack[sessionPrevStack.length - 1] !== prevTrackId) {
      sessionPrevStack.push(prevTrackId);
      if (sessionPrevStack.length > SESSION_PREV_STACK_MAX) {
        sessionPrevStack.splice(0, sessionPrevStack.length - SESSION_PREV_STACK_MAX);
      }
    }
  }
  suppressNextPrevPush = false;
  // 先把“当前歌”切过去：播放条、贴纸、大标题从这一帧起就是同一首；同时立刻清零上一首单曲实播音质态，绝不残留
  nowSong = track;
  clearActiveTrackQuality();
  resetActiveTrial(track.id);
  recordPlayHistory(track);
  bindPlayedTrackToQueue(track);
  pendingPlayId = track.id;
  // 先同步沉浸歌词当前 trackId，再同步播放栏封面取色，彻底消除切歌瞬间封面色被上一首 URL 拦截的竞态！
  syncImmersiveLyricsTrack(true);
  syncPlayerBar();
  syncMediaSession();
  try {
    // 全四平台原生直连（命中预解析/8分钟缓存时 0ms 直出；否则按平台单次/并发取链）
    const trackPlat = platformOfTrackId(track.id);
    // QQ 的 /song/url 已随包返回 qualities 音质快照，不再并发发重复的 /song/quality 探测抢占连接；仅酷狗按需后台探测
    if (trackPlat === "kugou" && !isAltTrackQualityProbed("kugou", track.id)) {
      void probeKugouTrackQuality(track.id, { name: track.name, artist: track.artist, duration: track.duration }).then((ok) => {
        if (ok) {
          syncPlayerBar();
          applyCalloutBadge();
          renderQueuePanel(true);
          if (qualityMenu) renderQualityMenu();
        }
      });
    }
    const audio = await resolveTrackAudioForPlatform(track);
    if (trackPlat === "qq") {
      applyCalloutBadge();
      renderQueuePanel(true);
      if (qualityMenu) renderQualityMenu();
    }
    const unlockedVia: MusicPlatform | null = null;
    const matchedTrack: Track | undefined = undefined;
    const spotifyNeedsPremium = Boolean(audio.spotifyNeedsPremium);

    if (token !== playToken) return;

    // 全四平台严格原生直连：有试听放试听并提示，登录失效明确提示重新登录，无试听直接提示需 VIP，绝不用其他端口补偿播放
    const url = audio.url;
    if (!url) {
      playIntent = false;
      pendingPlayId = null;
      songAudio.pause();
      markQueuePlayFailed(track.id);
      syncPlayerBar();
      const platName = PLATFORM_META[trackPlat].name;
      const trackFee = effectiveTrackFee(track);
      const latestAcc = loadMultiAuth().accounts[trackPlat];
      if (audio.authExpired || (audio.authExpired !== false && latestAcc?.sessionExpired)) {
        markPlatformSessionExpired(trackPlat, true);
        void refreshLoginLabel();
        notify(`「${platName}」登录已失效，无法播放「${track.name}」，请点击右上角重新登录`);
      } else if (spotifyNeedsPremium) {
        if (syncSpotifyAccountPremiumRuntime(false)) refreshAltTierViews();
        notify(`「${track.name}」需要 Spotify Premium 会员，暂无试听片段`);
      } else if (trackPlat === "kugou" && !prefs.kugouFreeListen && (audio.noPreview || trackFee === 1)) {
        if (trackFee !== 4) markTrackFeeRuntime(track.id, 1);
        notify(`「${track.name}」需要酷狗 VIP 且暂无试听，可在设置中开启「酷狗概念版免费听」`);
      } else if (audio.noPreview || trackFee === 1 || trackFee === 4) {
        if (trackFee !== 4) {
          markTrackFeeRuntime(track.id, 1);
          if (trackPlat === "netease") demoteNeteaseAccountTier();
        }
        notify(`「${track.name}」需要 ${platName} VIP 会员，暂无试听片段`);
      } else {
        notify(`「${track.name}」暂无可用播放地址（可能需登录 ${platName} 或该曲需 VIP 且无试听）`);
      }
      return;
    }
    const resolvedFullDur = audio.fullDuration ?? (track.duration > 5 ? track.duration : 0);
    const resolvedTrialEnd =
      audio.trialEnd && audio.trialEnd > (audio.trialStart ?? 0)
        ? audio.trialEnd
        : audio.trial && audio.streamDurationSec && audio.streamDurationSec > 5
          ? (audio.trialStart ?? 0) + audio.streamDurationSec
          : 0;
    configureActiveTrial({
      trackId: track.id,
      isTrial: Boolean(audio.trial),
      startSec: audio.trialStart,
      endSec: resolvedTrialEnd,
      fullDurationSec: resolvedFullDur,
      streamUrl: url,
    });
    const actualPlayPlat: MusicPlatform = unlockedVia ?? trackPlat;
    activePlaybackOrigin = {
      trackId: track.id,
      trackPlat,
      playPlat: actualPlayPlat,
      ...(matchedTrack ? { matchedTrack } : {}),
      ...(audio.unlockedBy ? { unlockedBy: audio.unlockedBy } : {}),
    };
    if (audio.unlockedBy === "kugou-concept" && track.fee !== 4) {
      markTrackFeeRuntime(track.id, 1);
    }
    const prefInfo = getPlatformQualityPrefInfo(actualPlayPlat);
    const actualKey =
      actualPlayPlat === "netease"
        ? audio.qualityKey || audio.level || "standard"
        : audio.qualityKey || (audio.trial ? "128" : prefInfo.key);
    const actualLabel =
      isLocalTrackId(track.id)
        ? audio.qualityLabel || getLocalTrackMeta(track.id)?.format || "本地"
        : audio.trial
          ? "试听"
          : actualPlayPlat === "netease"
            ? qualityLabelOf(actualKey) || "标准"
          : audio.qualityLabel || qualityLabelForPlatformKey(actualPlayPlat, actualKey) || (actualPlayPlat === "spotify" ? "极高" : "标准");
    const targetKey = audio.requestedQualityKey || actualKey;
    const targetLabel = qualityLabelForPlatformKey(actualPlayPlat, targetKey) || prefInfo.label;
    // 判定是否发生了单曲临时降档（相对用户手动偏好上限，或相对本曲原请求目标档）
    const downgradedFromPref = !audio.trial && !prefInfo.isAuto && actualKey !== prefInfo.key;
    const downgradedFromTarget = !audio.trial && Boolean(targetKey) && actualKey !== targetKey;
    const isDowngraded = downgradedFromPref || downgradedFromTarget;
    activeTrackQuality = {
      trackId: track.id,
      plat: actualPlayPlat,
      prefKey: prefInfo.key,
      prefLabel: prefInfo.label,
      isAutoPref: prefInfo.isAuto,
      targetKey,
      targetLabel,
      actualKey,
      actualLabel,
      downgraded: isDowngraded,
      trial: Boolean(audio.trial),
    };
    activeLevelLabel = actualLabel;
    if (audio.trial) {
      // 播放实测仅能试听：回写单曲 VIP 标，但绝不因单首版权受限曲直接秒杀整号 VIP 缓存，改为向后端异步核验会员状态
      if (track.fee !== 4) {
        markTrackFeeRuntime(track.id, 1);
        if (trackPlat === "netease") {
          demoteNeteaseAccountTier();
        } else if (trackPlat === "qq" || trackPlat === "kugou") {
          recheckAltAccountTierAsync(trackPlat);
        }
      }
      trialNotifiedTrackId = track.id;
      notify(
        track.fee === 4
          ? `「${track.name}」为数字付费专辑曲目，当前播放试听片段`
          : `「${track.name}」需要 ${PLATFORM_META[trackPlat].name} VIP，当前播放试听片段`,
      );
    } else {
      if (audio.needsTierRecheck && (trackPlat === "qq" || trackPlat === "kugou")) {
        recheckAltAccountTierAsync(trackPlat);
      }
      if (downgradedFromPref) {
        notify(`「${prefInfo.label}」本曲暂不支持，已临时以「${actualLabel}」播放（切歌自动恢复）`);
      } else if (downgradedFromTarget && prefInfo.isAuto && actualLabel !== targetLabel) {
        notify(`本曲最高支持「${actualLabel}」，已自动适配`);
      }
    }
    syncPlayerBar();
    if (qualityMenu) renderQualityMenu();
    // 先接线（拿到 AudioContext）再换源；拍点图延后至 playing + 600ms 后台启动，绝不与首帧起播争抢带宽
    notifyAcousticTrackChanged(track.id);
    attachAnalyser(songAudio);
    resumeAudio();
    scheduleBeatMapAfterPlaying(url, token);
    if (plannedCrossfadeSec > 0.12 && playIntent && songAudio.crossfadeToUrl(url, plannedCrossfadeSec)) {
      clearPendingFadeOut();
      setAudioFadeImmediate(1);
      void songAudio.play().catch((err) => {
        const name = err && typeof err === "object" && "name" in err ? String((err as { name?: unknown }).name) : "";
        if (name === "AbortError" || !playIntent) return;
      });
    } else {
      songAudio.cancelCrossfadeTail(0);
      songAudio.src = url;
      // 加载期间用户可能已经点了暂停：那就只准备好地址，不自动出声
      if (playIntent) startPlayback();
      else songAudio.pause();
    }
    pendingPlayId = null;
    syncPlayerBar();
    pushDesktopLyricsAndTray(true);
    // 封面独立取：拿到就刷新贴纸，失败保持纸面占位，绝不阻塞出声（仅网易云正整数 ID 调用网易云详情补封面）
    void (async () => {
      let cover = track.cover ?? covers.get(track.id);
      if (!cover && track.id > 0) {
        cover = await fetchCover(track.id);
        if (!cover) return;
      }
      if (!cover) return;
      cacheCover(track.id, cover);
      if (nowSong?.id === track.id) syncImmersiveLyricsTrack(false);
      if (nowSong?.id !== track.id) return;
      syncPlayerBar();
      syncMediaSession();
      // 共享贴纸画的是“当前选中的那张卡”：只有这一格确实这首歌时才画
      const selectedRecord = records[selected];
      if (!selectedRecord || songIdOf(selectedRecord) !== track.id) return;
      scene?.setCover(cover, track.name, track.artist);
    })();
    // 顺手静默预载队列下一首的歌词与封面，切歌或进沉浸歌词零等待
    if (queue.length > 1) {
      const nextTrack = queue[(queueCursor + 1) % queue.length];
      if (nextTrack && nextTrack.id !== track.id) {
        void prefetchLyricsSilently(nextTrack.id);
        warmCoverImages([nextTrack], 1);
      }
    }
  } catch (error) {
    console.warn("[player] 播放失败", error);
    if (token === playToken) {
      playIntent = false;
      pendingPlayId = null;
      songAudio.pause();
      markQueuePlayFailed(track.id);
      syncPlayerBar();
      notify(`「${track.name}」播放失败`);
    }
  }
}

function startPlayback() {
  clearPendingFadeOut();
  playIntent = true;
  // 若试听停在试听圆点处再点播放，或音频处于报错断流态，自动从有效位置干净恢复
  if (activeTrial.stoppedAtEnd) {
    activeTrial.stoppedAtEnd = false;
    activeTrial.endedToken = -1;
    if (songAudio.error || songAudio.readyState === 0 || songAudio.ended) {
      recoverAudioStreamAt(0, true);
      return;
    }
    try {
      songAudio.currentTime = 0;
    } catch {
      recoverAudioStreamAt(0, true);
      return;
    }
  } else if (songAudio.error && activeTrial.recoverCount < 2 && (activeTrial.streamUrl || songAudio.src)) {
    activeTrial.recoverCount += 1;
    const playable = effectiveTrialPlayableSec();
    const resumeAt = playable > 5 ? Math.min(songAudio.currentTime || 0, Math.max(0, playable - 1.2)) : Math.max(0, songAudio.currentTime || 0);
    recoverAudioStreamAt(resumeAt, true);
    return;
  }
  // 第一次出声时接线：分析器挂在同一颗 <audio> 上，后面节拍光直接读它
  attachAnalyser(songAudio);
  resumeAudio();
  const fadeIn = Math.max(0, Math.min(5, prefs.fadeInSec));
  if (fadeIn > 0.02) {
    if (songAudio.paused) setAudioFadeImmediate(0.0001);
    rampAudioFade(1, fadeIn);
  } else {
    setAudioFadeImmediate(1);
  }
  void songAudio
    .play()
    .then(() => {
      // 加载完成前用户已经点了暂停：把这次“迟到”的播放撤销
      if (!playIntent) {
        songAudio.pause();
        setAudioFadeImmediate(1);
      }
    })
    .catch((err) => {
      const name = err && typeof err === "object" && "name" in err ? String((err as { name?: unknown }).name) : "";
      if (name === "AbortError" || !playIntent) return;
      if (activeTrial.recoverCount < 2 && (songAudio.error || activeTrial.isTrial) && (activeTrial.streamUrl || songAudio.src)) {
        activeTrial.recoverCount += 1;
        const playable = effectiveTrialPlayableSec();
        const resumeAt = playable > 5 ? Math.min(songAudio.currentTime || 0, Math.max(0, playable - 1.2)) : Math.max(0, songAudio.currentTime || 0);
        recoverAudioStreamAt(resumeAt, true);
      }
    });
}

function pausePlayback() {
  clearPendingFadeOut();
  songAudio.cancelCrossfadeTail(150);
  playIntent = false;
  const fadeOut = Math.max(0, Math.min(5, prefs.fadeOutSec));
  if (!songAudio.paused && songAudio.src && fadeOut > 0.02 && rampAudioFade(0.0001, fadeOut)) {
    // 渐出期间先同步 UI 暂停意图，斜坡落零后再真正暂停 <audio> 并复位增益
    pushPlayback();
    syncPlayerBar();
    fadeOutTimer = window.setTimeout(() => {
      fadeOutTimer = undefined;
      if (!playIntent) {
        songAudio.pause();
        setAudioFadeImmediate(1);
        pushPlayback();
        syncPlayerBar();
      }
    }, Math.round(fadeOut * 1000) + 25);
    return;
  }
  songAudio.pause();
  setAudioFadeImmediate(1);
  pushPlayback();
  syncPlayerBar();
}

function toggleSongPlay() {
  if (mode === "detail") scene?.pulseDeckButton("play");
  if (!songAudio.src) {
    // 还没加载任何曲目时，按当前选中的那张卡开始播放
    const cur = records[selected];
    const id = cur ? songIdOf(cur) : null;
    if (id) {
      if (mode === "detail") scene?.setDeckDoorOpen(false);
      void playSong({ id, name: cur.en, artist: cur.title, album: cur.department, duration: 0 });
    }
    return;
  }
  // 用“意图”判断，而不是只看 paused：正在加载时 paused 仍是 true，点两次会又播又停
  if (playIntent || !songAudio.paused) pausePlayback();
  else {
    if (mode === "detail") scene?.setDeckDoorOpen(false);
    startPlayback();
  }
}


$("#stage").innerHTML = `
  <div id="three-scene" class="three-scene"></div>
  <div class="scene-atmosphere archive-atmosphere"><div class="archive-overview-scrim-light" id="archive-overview-scrim-light" aria-hidden="true"></div><div class="archive-overview-scrim-dark" id="archive-overview-scrim-dark" aria-hidden="true"></div><div class="archive-detail-scrim-light" id="archive-detail-scrim-light" aria-hidden="true"></div><div class="archive-detail-scrim-dark" id="archive-detail-scrim-dark" aria-hidden="true"></div></div>
  <div id="boot-background" class="boot-background"><svg viewBox="0 0 1920 1080" preserveAspectRatio="none"><g fill="none" stroke="#fff" stroke-width="3"><path d="M-210 705C-45 705 182 704 247 567C337 377 99 306 4 435S27 680 169 631C309 584 227 314 279 111S568-113 568-113"/><path d="M1560-80C1374 114 1671 168 1601 323S1371 367 1431 480S1692 666 1559 787S1329 886 1498 1130"/><circle cx="1450" cy="648" r="346"/><circle cx="1450" cy="648" r="348"/></g></svg></div>
  <header class="brand">${brandHeading}</header>
  <nav class="system-nav" aria-label="系统导航">
    <button data-action="search"><span class="nav-glyph">⌕</span> 搜索曲目 <span class="key">/</span></button>
    <button data-action="saved" aria-label="查看喜欢" title="我喜欢的音乐">喜欢 <span id="saved-count">00</span></button>
    <button data-action="login" id="login-button" aria-label="音源与账号中心" title="音源与账号中心">登录</button>
    <button class="settings-button" data-action="settings" aria-label="系统设置" title="系统设置"><span class="settings-glyph" aria-hidden="true">◷</span><span class="settings-label">设置</span></button>
  </nav>
  <nav class="source-nav" aria-label="播放来源">
    <button data-action="source" data-source="daily" aria-pressed="false">每日推荐</button>
    <button data-action="source" data-source="radar" aria-pressed="false">雷达歌单</button>
    <button data-action="source" data-source="heart" aria-pressed="false">心动模式</button>
    <button data-action="source" data-source="roam" aria-pressed="false">漫游</button>
    <button type="button" class="source-playlists" data-action="discover-hub" id="nav-discover" aria-pressed="false" title="打开歌单广场 · 我的歌单 / 雷达 / 因你喜欢 / 精选歌单 / 排行榜">歌单广场</button>
    <button type="button" class="source-local" data-action="local-vault" id="nav-local" aria-pressed="false" title="打开本地磁带柜（支持直接拖拽文件夹或音频导入）">本地</button>
    <button type="button" class="source-discover" data-action="discover" hidden aria-hidden="true" title="打开 3D 磁带收纳盒发现馆藏（排行榜 / 推荐歌单 / 雷达）">馆藏发现</button>
    <button class="source-refresh" data-action="refresh-source" title="刷新当前音源" aria-label="刷新当前音源"><span class="source-refresh-icon" aria-hidden="true">↻</span><span class="source-refresh-label">同步</span></button>
  </nav>
  <button id="skip" class="skip" data-action="skip">ENTER SYSTEM <span>↗</span></button>
  <section id="boot" class="boot" aria-label="系统启动">
    <div class="access-text">ACCESS</div>
    <div class="boot-logo">${logo}</div>
    <div class="auth-status"><span>▪</span> <span id="auth-message"></span><i></i></div>
    <div class="scan"><svg viewBox="0 0 1920 1080" aria-hidden="true"><g fill="none" stroke="#080a08" stroke-width="2" stroke-linecap="round"><path/><path stroke="#fff"/><path/><path/><path/><path/><circle class="orbit-dot" r="8" fill="#ed821b" stroke="none"/><circle class="orbit-dot" r="8" fill="#ed821b" stroke="none"/><circle class="scan-core" cx="960" cy="540" r="5" fill="#080a08" stroke="none"/></g></svg><span>PERMISSION </span></div>
    <div class="welcome"><div class="welcome-panel"></div><div class="welcome-heading">WELCOME TO</div><div class="welcome-company"><strong>AUREEL</strong><strong class="welcome-highlight" aria-hidden="true">AUREEL</strong></div><div class="welcome-database">AUDIO TERMINAL</div><div class="welcome-logo">${logo}</div></div>
  </section>
  <svg id="inspection-marks" viewBox="0 0 1920 1080" aria-hidden="true"><path id="inspection-lines"/><g id="inspection-corners"></g><circle id="inspection-point" r="1.8"/></svg>
  <div id="inspection-text" aria-hidden="true">CONFIDENTIALITY:<strong>GENERAL BUSINESS USE</strong></div>
  <section id="archive-ui" class="archive-ui" aria-label="档案选择">
    <div class="archive-callout"><div class="eyebrow">曲目 <span>／</span> <span id="archive-category">机构档案</span></div><button class="file-title" data-action="open"><span id="selected-name">曲目</span><span id="selected-id" hidden>X-<span id="selected-code">001</span></span><span class="file-open">↗</span></button><span id="callout-vip" class="vip-tag vip-tag--pill" hidden></span><div class="callout-rule"><i></i></div><div class="file-summary"><span id="selected-title">胡桃匣</span></div><button class="read-file" data-action="open">播放 <span>→</span></button></div>
    <div id="hover-label" class="hover-label" hidden><span class="hover-prefix">NO.</span><span id="hover-code">001</span><span class="hover-sep">·</span><span id="hover-title"></span></div>
    <div class="archive-counter"><span class="tiny-label">曲目 / 选择</span><div><span id="selected-number">01</span><i>/</i><span class="count-total">12</span></div></div>
    <div class="archive-navigation"><button data-action="prev" aria-label="上一个档案">↑</button><div id="file-ticks" class="file-ticks"></div><button data-action="next" aria-label="下一个档案">↓</button></div>
  </section>
  <section id="detail-ui" class="detail-ui" aria-label="档案内容" hidden>
    <button class="back-button" data-action="back">← <span>ARCHIVE OVERVIEW</span><small>ESC</small></button>
    <div class="object-caption"><span id="object-id">NO.001</span><div>INTERNAL DATABASE</div><small>DRAG TO INSPECT <span>↔</span></small></div>
    <article id="detail-content" class="detail-content"></article>
  </section>
  <aside id="queue-panel" class="queue-panel" aria-label="播放队列">
    <header class="queue-head">
      <div class="queue-head-text"><strong>播放队列</strong></div>
      <button type="button" class="queue-close" data-action="close-queue" aria-label="关闭队列">×</button>
    </header>
    <div id="queue-now" class="queue-now"></div>
    <div class="queue-meta"><span id="queue-source">每日推荐</span><span id="queue-count">00 首</span><button type="button" id="queue-local-manage" class="queue-local-manage" data-action="local-manage" hidden title="添加本地文件夹或导入音频">+ 导入</button></div>
    <ol id="queue-list" class="queue-list"></ol>
    <footer class="queue-foot"><span id="queue-foot-text">共 00 首</span><button type="button" class="queue-foot-btn" id="queue-foot-mode" data-action="bar-loop" title="切换播放顺序">列表循环</button></footer>
  </aside>
  <div id="queue-edge" class="queue-edge" aria-hidden="true"></div>
  <aside id="quick-panel" class="quick-panel" aria-label="快捷控制面板">
    <header class="quick-head">
      <div class="quick-head-title"><strong>快捷控制</strong></div>
      <button type="button" class="settings-close-btn" data-qp-action="close" aria-label="关闭快捷控制" title="关闭">×</button>
    </header>
    <div class="quick-body">
      <section class="qp-section">
        <div class="qp-label">外观主题</div>
        <div class="qp-seg" role="group" aria-label="切换外观主题">
          <span class="qp-seg-slider" aria-hidden="true"></span>
          <button type="button" class="qp-seg-btn" data-qp-theme="light" aria-pressed="false">☀ 暖白沙滩</button>
          <button type="button" class="qp-seg-btn" data-qp-theme="dark" aria-pressed="true">☾ 深海潮水</button>
        </div>
      </section>
      <section class="qp-section">
        <div class="qp-label">歌单广场</div>
        <button type="button" class="qp-stage-cta qp-discover-cta" id="qp-discover-cta" data-qp-action="toggle-discover" aria-pressed="false">
          <span class="qp-stage-star" aria-hidden="true">◎</span>
          <span class="qp-stage-text"><strong>进入歌单广场</strong></span>
          <span class="qp-stage-arrow" aria-hidden="true">↗</span>
        </button>
      </section>
      <section class="qp-section">
        <div class="qp-label">词幕</div>
        <button type="button" class="qp-stage-cta" id="qp-imm-cta" data-qp-imm="toggle" aria-pressed="false">
          <span class="qp-stage-star" aria-hidden="true">✦</span>
          <span class="qp-stage-text"><strong>进入词幕</strong><small id="qp-imm-sub">当前：光膜</small></span>
          <span class="qp-stage-arrow" aria-hidden="true">↗</span>
        </button>
        <div class="qp-imm-grid" role="group" aria-label="词幕背景承载">
          <button type="button" class="qp-imm-chip" data-qp-imm="optical" aria-pressed="true">光膜</button>
          <button type="button" class="qp-imm-chip" data-qp-imm="stage" aria-pressed="false">影院</button>
          <button type="button" class="qp-imm-chip" data-qp-imm="matrix" aria-pressed="false">矩阵</button>
          <button type="button" class="qp-imm-chip" data-qp-imm="detail" aria-pressed="false">特写</button>
          <button type="button" class="qp-imm-chip" data-qp-imm="floating" aria-pressed="false">悬浮</button>
          <button type="button" class="qp-imm-chip qp-imm-chip--studio" data-qp-imm="studio">✦ 外观</button>
        </div>
      </section>
      <section class="qp-section">
        <div class="qp-label">常用开关</div>
        <div class="qp-switch-list">
          <button type="button" class="qp-switch-row" data-qp-action="toggle-bar-lyrics" aria-pressed="false">
            <span class="qp-sw-meta"><strong>播放栏歌词</strong></span>
            <span class="qp-switch-track" aria-hidden="true"><i class="qp-switch-knob"></i></span>
          </button>
          <button type="button" class="qp-switch-row" data-qp-action="toggle-desktop-lyrics" aria-pressed="false">
            <span class="qp-sw-meta"><strong>桌面歌词</strong></span>
            <span class="qp-switch-track" aria-hidden="true"><i class="qp-switch-knob"></i></span>
          </button>
          <button type="button" class="qp-unlock-btn" id="qp-dl-unlock" data-qp-action="unlock-desktop-lyrics" hidden>
            <span>🔓 桌面歌词已锁定 · 点击解锁</span>
          </button>
          <button type="button" class="qp-switch-row" data-qp-toggle="albumAccent" aria-pressed="true">
            <span class="qp-sw-meta"><strong>封面流光</strong></span>
            <span class="qp-switch-track" aria-hidden="true"><i class="qp-switch-knob"></i></span>
          </button>
          <button type="button" class="qp-switch-row" data-qp-toggle="audioFx" aria-pressed="true">
            <span class="qp-sw-meta"><strong>声波律动</strong></span>
            <span class="qp-switch-track" aria-hidden="true"><i class="qp-switch-knob"></i></span>
          </button>
          <button type="button" class="qp-switch-row" data-qp-toggle="sound" aria-pressed="true">
            <span class="qp-sw-meta"><strong>交互提示音</strong></span>
            <span class="qp-switch-track" aria-hidden="true"><i class="qp-switch-knob"></i></span>
          </button>
          <button type="button" class="qp-switch-row" data-qp-toggle="showLyricTranslation" aria-pressed="true">
            <span class="qp-sw-meta"><strong>歌词译文</strong></span>
            <span class="qp-switch-track" aria-hidden="true"><i class="qp-switch-knob"></i></span>
          </button>
          <button type="button" class="qp-switch-row" data-qp-toggle="trialAutoNext" aria-pressed="true">
            <span class="qp-sw-meta"><strong>试听结束自动切歌</strong><small>播至试听终点自动下一首</small></span>
            <span class="qp-switch-track" aria-hidden="true"><i class="qp-switch-knob"></i></span>
          </button>
          <button type="button" class="qp-switch-row" data-qp-toggle="kugouFreeListen" aria-pressed="false">
            <span class="qp-sw-meta"><strong>酷狗概念版免费听</strong><small>关闭后仅播试听</small></span>
            <span class="qp-switch-track" aria-hidden="true"><i class="qp-switch-knob"></i></span>
          </button>
          <button type="button" class="qp-switch-row" data-qp-toggle="minimizeToTray" aria-pressed="true">
            <span class="qp-sw-meta"><strong>托盘后台播放</strong><small>关窗退入托盘、零 3D 省电</small></span>
            <span class="qp-switch-track" aria-hidden="true"><i class="qp-switch-knob"></i></span>
          </button>
          <button type="button" class="qp-switch-row" data-qp-action="toggle-fullscreen" aria-pressed="false">
            <span class="qp-sw-meta"><strong>全屏沉浸窗口</strong><small>快捷键 F11 随时切换</small></span>
            <span class="qp-switch-track" aria-hidden="true"><i class="qp-switch-knob"></i></span>
          </button>
        </div>
      </section>
      <section class="qp-section">
        <div class="qp-label">睡眠定时</div>
        <div class="qp-sleep-grid" role="group" aria-label="睡眠定时">
          <button type="button" class="qp-imm-chip" data-qp-sleep="off" aria-pressed="true">关</button>
          <button type="button" class="qp-imm-chip" data-qp-sleep="15" aria-pressed="false">15m</button>
          <button type="button" class="qp-imm-chip" data-qp-sleep="30" aria-pressed="false">30m</button>
          <button type="button" class="qp-imm-chip" data-qp-sleep="60" aria-pressed="false">60m</button>
          <button type="button" class="qp-imm-chip" data-qp-sleep="after-track" aria-pressed="false">本首</button>
        </div>
      </section>
      <section class="qp-section">
        <div class="qp-label">歌词字号</div>
        <div class="qp-seg qp-seg-3" role="group" aria-label="歌词字号">
          <span class="qp-seg-slider" aria-hidden="true"></span>
          <button type="button" class="qp-seg-btn" data-qp-lyric-scale="compact" aria-pressed="false">紧凑</button>
          <button type="button" class="qp-seg-btn" data-qp-lyric-scale="normal" aria-pressed="true">标准</button>
          <button type="button" class="qp-seg-btn" data-qp-lyric-scale="large" aria-pressed="false">放大</button>
        </div>
      </section>
      <section class="qp-section">
        <div class="qp-label">播放渐入 / 暂停渐出</div>
        <div class="qp-range-group">
          <label class="qp-range-row">
            <span class="qp-range-head"><strong>渐入时间</strong><output id="qp-fade-in-val">0.5s</output></span>
            <input class="qp-range" id="qp-fade-in" data-qp-fade="fadeInSec" type="range" min="0" max="5" step="0.1" value="0.5" aria-label="播放渐入时间" />
          </label>
          <label class="qp-range-row">
            <span class="qp-range-head"><strong>渐出时间</strong><output id="qp-fade-out-val">0.5s</output></span>
            <input class="qp-range" id="qp-fade-out" data-qp-fade="fadeOutSec" type="range" min="0" max="5" step="0.1" value="0.5" aria-label="暂停渐出时间" />
          </label>
        </div>
      </section>
      <section class="qp-section">
        <div class="qp-label">渲染帧率</div>
        <div class="qp-seg qp-seg-3" role="group" aria-label="刷新率">
          <span class="qp-seg-slider" aria-hidden="true"></span>
          <button type="button" class="qp-seg-btn" data-qp-fps="60" aria-pressed="true">60Hz</button>
          <button type="button" class="qp-seg-btn" data-qp-fps="120" aria-pressed="false">120Hz</button>
          <button type="button" class="qp-seg-btn" data-qp-fps="144" aria-pressed="false">144Hz</button>
        </div>
      </section>
    </div>
    <footer class="quick-foot">
      <button type="button" class="qp-foot-btn" data-qp-action="open-settings">打开全部设置 ↗</button>
    </footer>
  </aside>
  <div id="quick-zoom-rail" class="quick-zoom-rail" role="group" aria-label="矩阵视角高度">
    <span class="qz-val" id="qz-val" title="当前矩阵视角倍率">1.00×</span>
    <div class="qz-track-wrap" id="qz-track" role="slider" tabindex="0" aria-label="上下拖动拉远矩阵视角" aria-orientation="vertical" aria-valuemin="1" aria-valuemax="1.75" aria-valuenow="1" title="上下拖动或滚轮拉远视角（双击恢复 1.00×）">
      <div class="qz-track">
        <span class="qz-ticks" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
        <div class="qz-fill" id="qz-fill"></div>
        <div class="qz-thumb" id="qz-thumb"></div>
      </div>
    </div>
    <button type="button" class="qz-reset is-default" id="qz-reset" title="恢复默认最近视角 (1.00×)">1×</button>
  </div>
  <div id="quick-edge" class="quick-edge" aria-hidden="true"></div>
  <div class="powered">POWERED BY <b>AUREEL</b><i></i></div>
  <footer class="system-footer"><span><i class="status-light"></i> 本机曲库${isWallpaper ? '<button type="button" class="three-toggle" data-action="toggle-three" aria-pressed="true" title="卸载三维模型，保留 2D 界面">3D 开启</button>' : ""}</span><span>JOYCE MOORE <i>／</i> <span id="clock">00:00:00</span></span><button data-action="replay" title="重播启动流程">重置视角 ↗</button></footer>
  <div id="pwa-update-notice" class="pwa-update-notice" role="status" hidden><span>新版本已就绪</span><button data-pwa-action="update">更新并重启 ↻</button></div>
  <div id="modal-root"></div><div id="toast" class="toast" role="status"></div>
  <div id="loading" class="loading"><div class="loading-mark">${logo}</div><span>CONNECTING TO INTERNAL DATABASE</span><i></i></div>
`;
// 将播放队列抽屉、右侧快捷控制抽屉、矩阵视角高度标尺、全局弹窗层与轻提示提升挂载至 body 根层，脱离 #stage 的 isolation:isolate 锁层，确保永远浮在发现页(z:48)与沉浸词幕(z:55)之上
const hoistedQueuePanel = document.getElementById("queue-panel");
const hoistedQueueEdge = document.getElementById("queue-edge");
const hoistedQuickPanel = document.getElementById("quick-panel");
const hoistedQuickZoomRail = document.getElementById("quick-zoom-rail");
const hoistedQuickEdge = document.getElementById("quick-edge");
const hoistedModalRoot = document.getElementById("modal-root");
const hoistedToast = document.getElementById("toast");
if (hoistedQueuePanel) document.body.appendChild(hoistedQueuePanel);
if (hoistedQueueEdge) document.body.appendChild(hoistedQueueEdge);
if (hoistedQuickPanel) document.body.appendChild(hoistedQuickPanel);
if (hoistedQuickZoomRail) document.body.appendChild(hoistedQuickZoomRail);
if (hoistedQuickEdge) document.body.appendChild(hoistedQuickEdge);
if (hoistedModalRoot) document.body.appendChild(hoistedModalRoot);
if (hoistedToast) document.body.appendChild(hoistedToast);

/** 磨砂玻璃指针追光微折射（极低开销单委托，只追踪当前悬停的那一块玻璃） */
function initGlassSheen() {
  let activeSurface: HTMLElement | null = null;
  document.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerType !== "mouse" || motionIsReduced()) return;
      const target = event.target as HTMLElement | null;
      const rawSurface = target?.closest<HTMLElement>(".sheen-surface") ?? null;
      const surface = rawSurface?.closest(".settings-modal") ? null : rawSurface;
      if (activeSurface && activeSurface !== surface) {
        activeSurface.classList.remove("is-sheening");
      }
      activeSurface = surface;
      if (!surface) return;
      const rect = surface.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      // 换算到元素本地未缩放 CSS 像素空间，彻底修复 #stage 缩放下光圈相对鼠标偏斜的问题
      const localW = surface.offsetWidth || rect.width;
      const localH = surface.offsetHeight || rect.height;
      const localX = ((event.clientX - rect.left) / rect.width) * localW;
      const localY = ((event.clientY - rect.top) / rect.height) * localH;
      surface.style.setProperty("--sheen-x", `${localX.toFixed(1)}px`);
      surface.style.setProperty("--sheen-y", `${localY.toFixed(1)}px`);
      surface.classList.add("is-sheening");
    },
    { passive: true },
  );
  document.addEventListener("pointerleave", () => {
    activeSurface?.classList.remove("is-sheening");
    activeSurface = null;
  });
}

/* ---- 睡眠定时器状态（置于 syncQuickPanel 前，避免初始化阶段 TDZ） ---- */
let sleepTimerId: number | undefined;
let sleepEndAt = 0;
let sleepAfterTrack = false;
let sleepBadgeInterval: number | undefined;
let activeSleepChoice: 15 | 30 | 60 | 0 = 0;

/** 右侧边缘快捷控制面板：靠下停靠、悬停呼出，所有分段带真实物理液态滑块与拨动开关 */
function syncQuickSegSliders() {
  const panel = document.querySelector<HTMLElement>("#quick-panel");
  if (!panel) return;
  panel.querySelectorAll<HTMLElement>(".qp-seg").forEach((seg) => {
    const slider = seg.querySelector<HTMLElement>(".qp-seg-slider");
    const active = seg.querySelector<HTMLElement>('.qp-seg-btn[aria-pressed="true"]');
    if (!slider || !active) return;
    const w = active.offsetWidth;
    const l = active.offsetLeft;
    if (w > 0) {
      slider.style.width = `${w}px`;
      slider.style.transform = `translate3d(${l}px, 0, 0)`;
      slider.style.opacity = "1";
    }
  });
}

function canShowQuickZoomRail() {
  try {
    if (mode !== "archive") return false;
  } catch {
    return false;
  }
  if (discoverHubRef?.isOpen) return false;
  try {
    if (immersiveLyrics.isOpen) return false;
  } catch {
    /* 初始化阶段尚未构建 immersiveLyrics */
  }
  return true;
}

function syncQuickZoomRail() {
  const rail = document.querySelector<HTMLElement>("#quick-zoom-rail");
  const panel = document.querySelector<HTMLElement>("#quick-panel");
  if (!rail) return;
  const shouldOpen = Boolean(panel?.classList.contains("open")) && canShowQuickZoomRail();
  rail.classList.toggle("open", shouldOpen);
  let z = 1;
  try {
    z = normalizeArchiveZoom(prefs.archiveZoom);
  } catch {
    z = 1;
  }
  const t = Math.max(0, Math.min(1, (z - 1) / 0.75));
  const pct = t * 100;
  rail.classList.toggle("is-zoomed", z > 1.005);
  const valEl = rail.querySelector<HTMLElement>("#qz-val");
  if (valEl) valEl.textContent = `${z.toFixed(2)}×`;
  const fillEl = rail.querySelector<HTMLElement>("#qz-fill");
  if (fillEl) fillEl.style.height = `${pct.toFixed(2)}%`;
  const thumbEl = rail.querySelector<HTMLElement>("#qz-thumb");
  if (thumbEl) thumbEl.style.bottom = `${pct.toFixed(2)}%`;
  const trackEl = rail.querySelector<HTMLElement>("#qz-track");
  if (trackEl) {
    trackEl.setAttribute("aria-valuenow", z.toFixed(2));
    trackEl.setAttribute("aria-valuetext", `${z.toFixed(2)} 倍矩阵视角`);
  }
  const resetBtn = rail.querySelector<HTMLButtonElement>("#qz-reset");
  if (resetBtn) resetBtn.classList.toggle("is-default", z <= 1.005);
}

function toggleQuickPanel(force?: boolean) {
  const panel = document.querySelector<HTMLElement>("#quick-panel");
  if (!panel) return;
  const open = force === undefined ? !panel.classList.contains("open") : force;
  if (open && (!canOpenQueueSidebar() || document.body.classList.contains("imm-studio-open"))) return;
  panel.classList.toggle("open", open);
  syncQuickZoomRail();
  if (open) {
    commentDrawer.close();
    closeTrackCtxMenu();
    syncQuickPanel();
    requestAnimationFrame(syncQuickSegSliders);
  }
  syncQuickAutoHidePollingFn?.();
}

function syncQuickPanel() {
  const panel = document.querySelector<HTMLElement>("#quick-panel");
  if (!panel) return;
  let hasPrefs = false;
  try {
    hasPrefs = Boolean(prefs);
  } catch {
    return;
  }
  if (!hasPrefs) return;
  panel.querySelectorAll<HTMLButtonElement>("[data-qp-theme]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.qpTheme === prefs.colorTheme));
  });
  const toggleMap: Record<string, boolean> = {
    albumAccent: prefs.albumAccent,
    audioFx: prefs.audioFx,
    sound: prefs.sound,
    showLyricTranslation: prefs.showLyricTranslation,
    trialAutoNext: prefs.trialAutoNext,
    kugouFreeListen: prefs.kugouFreeListen,
    minimizeToTray: prefs.minimizeToTray,
  };
  panel.querySelectorAll<HTMLButtonElement>("[data-qp-toggle]").forEach((btn) => {
    const k = btn.dataset.qpToggle ?? "";
    const on = Boolean(toggleMap[k]);
    btn.setAttribute("aria-pressed", String(on));
  });
  const dlBtn = panel.querySelector<HTMLButtonElement>('[data-qp-action="toggle-desktop-lyrics"]');
  if (dlBtn) dlBtn.setAttribute("aria-pressed", String(desktopLyricsOpen));
  const dlUnlockBtn = panel.querySelector<HTMLButtonElement>("#qp-dl-unlock");
  if (dlUnlockBtn) dlUnlockBtn.hidden = !(desktopLyricsOpen && desktopLyricsLocked);
  const fsBtn = panel.querySelector<HTMLButtonElement>('[data-qp-action="toggle-fullscreen"]');
  if (fsBtn) fsBtn.setAttribute("aria-pressed", String(Boolean(document.fullscreenElement)));
  const sleepKey = sleepAfterTrack ? "after-track" : sleepEndAt > Date.now() ? String(activeSleepChoice) : "off";
  panel.querySelectorAll<HTMLButtonElement>("[data-qp-sleep]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.qpSleep === sleepKey));
  });

  panel.querySelectorAll<HTMLButtonElement>("[data-qp-fps]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(Number(btn.dataset.qpFps) === prefs.targetFps));
  });
  panel.querySelectorAll<HTMLButtonElement>("[data-qp-lyric-scale]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.qpLyricScale === prefs.lyricScale));
  });
  const syncFadeRange = (inputId: string, outId: string, val: number) => {
    const input = panel.querySelector<HTMLInputElement>(`#${inputId}`);
    const out = panel.querySelector<HTMLOutputElement>(`#${outId}`);
    const clamped = Math.max(0, Math.min(5, Number.isFinite(val) ? val : 0));
    if (input) {
      input.value = clamped.toFixed(1);
      input.style.setProperty("--qp-pct", `${(clamped / 5) * 100}%`);
    }
    if (out) out.textContent = clamped <= 0.02 ? "关闭" : `${clamped.toFixed(1)}s`;
  };
  syncFadeRange("qp-fade-in", "qp-fade-in-val", prefs.fadeInSec);
  syncFadeRange("qp-fade-out", "qp-fade-out-val", prefs.fadeOutSec);
  let immOpen = false;
  let immMode: ImmersiveBgMode = "optical";
  try {
    immOpen = immersiveLyrics.isOpen;
    immMode = immersiveLyrics.bgMode;
  } catch {
    /* 模块初始化阶段尚未构建 immersiveLyrics，回退默认值 */
  }
  const discCta = panel.querySelector<HTMLButtonElement>("#qp-discover-cta");
  if (discCta) {
    const discOpen = Boolean(discoverHubRef?.isOpen);
    discCta.setAttribute("aria-pressed", String(discOpen));
    const title = discCta.querySelector("strong");
    if (title) title.textContent = discOpen ? "退出歌单广场" : "进入歌单广场";
  }
  const cta = panel.querySelector<HTMLButtonElement>("#qp-imm-cta");
  if (cta) {
    cta.setAttribute("aria-pressed", String(immOpen));
    const title = cta.querySelector("strong");
    if (title) title.textContent = immOpen ? "退出词幕" : "进入词幕";
    const sub = cta.querySelector("#qp-imm-sub");
    const modeLabel: Record<ImmersiveBgMode, string> = {
      optical: "光膜",
      stage: "影院",
      matrix: "矩阵",
      detail: "特写",
      floating: "悬浮",
    };
    if (sub) sub.textContent = `当前：${modeLabel[immMode] ?? "光膜"}`;
  }
  panel.querySelectorAll<HTMLButtonElement>("[data-qp-imm]").forEach((btn) => {
    const v = btn.dataset.qpImm;
    if (v === "optical" || v === "stage" || v === "matrix" || v === "detail" || v === "floating") {
      btn.setAttribute("aria-pressed", String(v === immMode));
    }
  });
  syncDesktopLyricsButtons();
  syncQuickZoomRail();
  requestAnimationFrame(syncQuickSegSliders);
}

function setupQuickPanelHover() {
  const panel = document.querySelector<HTMLElement>("#quick-panel");
  const rail = document.querySelector<HTMLElement>("#quick-zoom-rail");
  const edge = document.querySelector<HTMLElement>("#quick-edge");
  if (!panel || !edge) return;

  let zoomDragging = false;

  panel.addEventListener("pointerenter", () => {
    if (!canOpenQueueSidebar() || modal || document.body.classList.contains("imm-studio-open")) return;
    toggleQuickPanel(true);
  });
  edge.addEventListener("pointerenter", () => {
    if (!prefs.queueEdgeHover || !canOpenQueueSidebar() || modal || document.body.classList.contains("imm-studio-open")) return;
    toggleQuickPanel(true);
  });

  let qPtrX = Number.NaN;
  let qPtrY = Number.NaN;
  window.addEventListener(
    "pointermove",
    (e) => {
      qPtrX = e.clientX;
      qPtrY = e.clientY;
    },
    { passive: true },
  );
  document.documentElement.addEventListener("pointerleave", (e) => {
    // 鼠标一直贴在最右侧屏幕边界（clientX >= innerWidth - 6）时绝不清空坐标，防止侧边栏反直觉收起
    if (e.clientX >= window.innerWidth - 6 && e.clientY >= 0 && e.clientY <= window.innerHeight) {
      qPtrX = window.innerWidth;
      qPtrY = e.clientY;
      return;
    }
    qPtrX = Number.NaN;
    qPtrY = Number.NaN;
  });

  const pointerInRightSafeZone = () => {
    if (zoomDragging) return true;
    if (!Number.isFinite(qPtrX) || !Number.isFinite(qPtrY)) return false;
    // 只要指针一直贴在最右侧 16px 边缘，右侧栏永远不收起
    if (qPtrX >= window.innerWidth - 16 && qPtrX <= window.innerWidth) return true;
    const rect = panel.getBoundingClientRect();
    if (qPtrX >= rect.left - 2 && qPtrX <= window.innerWidth && qPtrY >= rect.top - 8 && qPtrY <= rect.bottom + 8) {
      return true;
    }
    // 包含外挂在右侧栏左侧的竖向视角标尺及其与主面板间的 10px 过渡桥区，鼠标横移拖拽永不误收起
    if (rail && rail.classList.contains("open")) {
      const rRect = rail.getBoundingClientRect();
      if (
        rRect.width > 0 &&
        qPtrX >= rRect.left - 8 &&
        qPtrX <= rect.left + 6 &&
        qPtrY >= rRect.top - 10 &&
        qPtrY <= rRect.bottom + 10
      ) {
        return true;
      }
    }
    return false;
  };

  let leftAt = 0;
  let quickAutoHideTimer: number | undefined;
  const stopQuickAutoHideTimer = () => {
    if (quickAutoHideTimer !== undefined) {
      window.clearInterval(quickAutoHideTimer);
      quickAutoHideTimer = undefined;
    }
    leftAt = 0;
  };
  const syncQuickAutoHideTimer = () => {
    const shouldPoll =
      !desktopInBackground && panel.classList.contains("open") && prefs.queueAutoHideSec > 0;
    if (!shouldPoll) {
      stopQuickAutoHideTimer();
      return;
    }
    if (quickAutoHideTimer !== undefined) return;
    quickAutoHideTimer = window.setInterval(() => {
      if (desktopInBackground || !panel.classList.contains("open") || prefs.queueAutoHideSec <= 0) {
        stopQuickAutoHideTimer();
        return;
      }
      if (
        zoomDragging ||
        panel.matches(":hover") ||
        rail?.matches(":hover") ||
        edge.matches(":hover") ||
        pointerInRightSafeZone()
      ) {
        leftAt = 0;
        return;
      }
      if (!leftAt) leftAt = performance.now();
      if (performance.now() - leftAt < prefs.queueAutoHideSec * 1000) return;
      stopQuickAutoHideTimer();
      toggleQuickPanel(false);
    }, 80);
  };
  syncQuickAutoHidePollingFn = syncQuickAutoHideTimer;
  panel.addEventListener("pointerenter", () => (leftAt = 0));
  rail?.addEventListener("pointerenter", () => (leftAt = 0));
  edge.addEventListener("pointerenter", () => (leftAt = 0));

  if (rail) {
    const trackWrap = rail.querySelector<HTMLElement>("#qz-track");
    const innerTrack = rail.querySelector<HTMLElement>(".qz-track");
    const resetBtn = rail.querySelector<HTMLButtonElement>("#qz-reset");
    const applyArchiveZoom = (nextVal: number, persist: boolean) => {
      const clamped = normalizeArchiveZoom(nextVal);
      if (prefs.archiveZoom !== clamped) {
        prefs.archiveZoom = clamped;
        scene?.setArchiveZoom(clamped);
      } else {
        scene?.setArchiveZoom(clamped);
      }
      syncQuickZoomRail();
      if (persist) savePrefs();
    };
    const clientYToZoom = (clientY: number) => {
      const rect = (innerTrack ?? trackWrap)?.getBoundingClientRect();
      if (!rect || rect.height <= 0) return prefs.archiveZoom;
      const t = Math.max(0, Math.min(1, (rect.bottom - clientY) / rect.height));
      return 1 + t * 0.75;
    };
    trackWrap?.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      zoomDragging = true;
      leftAt = 0;
      rail.classList.add("is-dragging");
      try {
        trackWrap.setPointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
      applyArchiveZoom(clientYToZoom(e.clientY), false);
    });
    trackWrap?.addEventListener("pointermove", (e) => {
      if (!zoomDragging) return;
      leftAt = 0;
      applyArchiveZoom(clientYToZoom(e.clientY), false);
    });
    const finishZoomDrag = (e?: PointerEvent) => {
      if (!zoomDragging) return;
      zoomDragging = false;
      rail.classList.remove("is-dragging");
      if (e && trackWrap?.hasPointerCapture(e.pointerId)) {
        try {
          trackWrap.releasePointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
      }
      savePrefs();
    };
    trackWrap?.addEventListener("pointerup", finishZoomDrag);
    trackWrap?.addEventListener("pointercancel", finishZoomDrag);
    trackWrap?.addEventListener("dblclick", (e) => {
      e.preventDefault();
      if (prefs.archiveZoom > 1.005) {
        audio.play("ui-tick");
        applyArchiveZoom(1, true);
      }
    });
    trackWrap?.addEventListener("keydown", (e) => {
      let next: number | null = null;
      if (e.key === "ArrowUp" || e.key === "ArrowRight") next = prefs.archiveZoom + 0.05;
      else if (e.key === "ArrowDown" || e.key === "ArrowLeft") next = prefs.archiveZoom - 0.05;
      else if (e.key === "Home") next = 1;
      else if (e.key === "End") next = 1.75;
      if (next !== null) {
        e.preventDefault();
        applyArchiveZoom(next, true);
      }
    });
    rail.addEventListener(
      "wheel",
      (e) => {
        if (!rail.classList.contains("open")) return;
        e.preventDefault();
        e.stopPropagation();
        leftAt = 0;
        const delta = e.deltaY < 0 ? 0.05 : -0.05;
        applyArchiveZoom(prefs.archiveZoom + delta, true);
      },
      { passive: false },
    );
    resetBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (prefs.archiveZoom > 1.005) {
        audio.play("ui-tick");
        applyArchiveZoom(1, true);
      }
    });
  }

  panel.addEventListener("click", (e) => {
    const target = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!target) return;

    const action = target.dataset.qpAction;
    if (action === "close") {
      toggleQuickPanel(false);
      return;
    }
    if (action === "toggle-discover") {
      audio.play("ui-tick");
      toggleQuickPanel(false);
      discoverHub.toggle();
      return;
    }
    if (action === "open-settings") {
      toggleQuickPanel(false);
      openModal("settings");
      return;
    }
    if (action === "toggle-bar-lyrics") {
      audio.play("ui-tick");
      toggleBarLyricsMode();
      return;
    }
    if (action === "toggle-desktop-lyrics") {
      audio.play("ui-tick");
      void toggleDesktopLyrics();
      return;
    }
    if (action === "unlock-desktop-lyrics") {
      audio.play("ui-tick");
      unlockDesktopLyrics();
      return;
    }
    if (action === "toggle-fullscreen") {
      audio.play("ui-tick");
      toggleQuickPanel(false);
      const bridge = (window as unknown as { __WALNUT_WINDOW__?: { toggleFullscreen?: () => Promise<void> | void } }).__WALNUT_WINDOW__;
      if (bridge?.toggleFullscreen) {
        void bridge.toggleFullscreen();
      } else if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      } else {
        void document.documentElement.requestFullscreen?.().catch(() => {});
      }
      return;
    }

    const qpSleep = target.dataset.qpSleep;
    if (qpSleep === "off" || qpSleep === "after-track") {
      audio.play("ui-tick");
      setSleepTimer(qpSleep);
      return;
    }
    if (qpSleep === "15" || qpSleep === "30" || qpSleep === "60") {
      audio.play("ui-tick");
      setSleepTimer(Number(qpSleep) as 15 | 30 | 60);
      return;
    }

    const theme = target.dataset.qpTheme;
    if (theme === "light" || theme === "dark") {
      if (prefs.colorTheme !== theme) {
        applyColorThemeFast(theme);
        audio.play("ui-tick");
        notify(theme === "dark" ? "已切换至深海潮水主题" : "已切换至暖白沙滩主题");
      }
      return;
    }

    const imm = target.dataset.qpImm;
    if (imm === "toggle") {
      audio.play("ui-tick");
      toggleQuickPanel(false);
      toggleImmersiveLyrics();
      return;
    }
    if (imm === "studio") {
      audio.play("ui-tick");
      toggleQuickPanel(false);
      syncImmersiveLyricsTrack(true);
      immersiveLyrics.openStudio("backdrop");
      const beat = getBeatState();
      immersiveLyrics.render(effectiveTrackTime(), { level: beat.level, pulse: beat.pulse, vocal: beat.vocal, onsets: beat.onsets });
      return;
    }
    if (imm === "optical" || imm === "stage" || imm === "matrix" || imm === "detail" || imm === "floating") {
      audio.play("ui-tick");
      immersiveLyrics.setBgMode(imm);
      if (!immersiveLyrics.isOpen) {
        toggleQuickPanel(false);
        toggleImmersiveLyrics();
      } else {
        if (imm === "floating") toggleQuickPanel(false);
        syncQuickPanel();
      }
      return;
    }

    const toggleKey = target.dataset.qpToggle;
    if (toggleKey === "albumAccent") {
      prefs.albumAccent = !prefs.albumAccent;
      savePrefs();
      audio.play("ui-tick");
      notify(prefs.albumAccent ? "已开启封面流光" : "已关闭封面流光");
      return;
    }
    if (toggleKey === "audioFx") {
      prefs.audioFx = !prefs.audioFx;
      savePrefs();
      audio.play("ui-tick");
      notify(prefs.audioFx ? "已开启声波律动" : "已关闭声波律动");
      return;
    }
    if (toggleKey === "sound") {
      prefs.sound = !prefs.sound;
      savePrefs();
      notify(prefs.sound ? "已开启交互提示音" : "已关闭交互提示音");
      return;
    }
    if (toggleKey === "showLyricTranslation") {
      prefs.showLyricTranslation = !prefs.showLyricTranslation;
      target.setAttribute("aria-pressed", String(prefs.showLyricTranslation));
      savePrefs();
      audio.play("ui-tick");
      notify(prefs.showLyricTranslation ? "已开启歌词译文" : "已关闭歌词译文");
      return;
    }
    if (toggleKey === "trialAutoNext") {
      prefs.trialAutoNext = !prefs.trialAutoNext;
      savePrefs();
      audio.play("ui-tick");
      notify(prefs.trialAutoNext ? "试听结束将自动切换下一首" : "试听结束将停留在试听圆点处");
      return;
    }
    if (toggleKey === "kugouFreeListen") {
      audio.play("ui-tick");
      applyKugouFreeListenChange(!prefs.kugouFreeListen);
      return;
    }
    if (toggleKey === "minimizeToTray") {
      prefs.minimizeToTray = !prefs.minimizeToTray;
      savePrefs();
      audio.play("ui-tick");
      const bridge = (window as unknown as { __WALNUT_WINDOW__?: { setMinimizeToTray?: (v: boolean) => void } }).__WALNUT_WINDOW__;
      bridge?.setMinimizeToTray?.(prefs.minimizeToTray);
      notify(prefs.minimizeToTray ? "关闭窗口将最小化到托盘后台播放" : "关闭窗口将直接退出程序");
      return;
    }

    const lyricScale = target.dataset.qpLyricScale;
    if (lyricScale === "compact" || lyricScale === "normal" || lyricScale === "large") {
      if (prefs.lyricScale !== lyricScale) {
        prefs.lyricScale = lyricScale;
        savePrefs();
        audio.play("ui-tick");
        syncQuickPanel();
      }
      return;
    }

    const fpsVal = target.dataset.qpFps;
    if (fpsVal) {
      applyTargetFpsPref(Number(fpsVal), "quick");
      audio.play("ui-tick");
    }
  });

  panel.addEventListener("input", (e) => {
    const input = (e.target as HTMLElement).closest<HTMLInputElement>("input[data-qp-fade]");
    if (!input) return;
    const key = input.dataset.qpFade as "fadeInSec" | "fadeOutSec";
    const val = Math.max(0, Math.min(5, Math.round(Number(input.value) * 10) / 10));
    prefs[key] = val;
    input.style.setProperty("--qp-pct", `${(val / 5) * 100}%`);
    const out = panel.querySelector<HTMLOutputElement>(key === "fadeInSec" ? "#qp-fade-in-val" : "#qp-fade-out-val");
    if (out) out.textContent = val <= 0.02 ? "关闭" : `${val.toFixed(1)}s`;
  });
  panel.addEventListener("change", (e) => {
    const input = (e.target as HTMLElement).closest<HTMLInputElement>("input[data-qp-fade]");
    if (!input) return;
    savePrefs();
  });
}

const BAR_POPOVER_ANCHOR_SELECTOR =
  "#pb-quality, #pb-acoustic, #pb-desktop-lyrics, #pb-loop, #player-bar .pb-vol, #pb-sleep";
let hideWalnutTooltip: () => void = () => {};

/** 全局定制胡桃磨砂玻璃悬停提示：接管原生丑陋系统 title 气泡，智能防裁切、丝滑淡入 */
function initWalnutTooltips() {
  if (document.getElementById("walnut-tooltip")) return;
  const tip = document.createElement("div");
  tip.id = "walnut-tooltip";
  tip.className = "walnut-tooltip";
  tip.setAttribute("role", "tooltip");
  tip.setAttribute("aria-hidden", "true");
  document.body.appendChild(tip);

  let activeTarget: HTMLElement | null = null;
  let showTimer: number | null = null;
  let lastHideMs = 0;

  const clearTimer = () => {
    if (showTimer !== null) {
      window.clearTimeout(showTimer);
      showTimer = null;
    }
  };

  const hideTip = () => {
    clearTimer();
    if (tip.classList.contains("is-open")) {
      lastHideMs = performance.now();
    }
    tip.classList.remove("is-open");
    tip.setAttribute("aria-hidden", "true");
    activeTarget = null;
  };
  hideWalnutTooltip = hideTip;

  const readTipText = (el: HTMLElement): string => {
    const freshTitle = el.getAttribute("title");
    if (freshTitle && freshTitle.trim()) {
      el.dataset.tip = freshTitle.trim();
      el.removeAttribute("title");
    }
    return (el.dataset.tip || "").trim();
  };

  const placeTip = (target: HTMLElement, text: string) => {
    tip.textContent = text;
    tip.classList.remove("is-below");
    const rect = target.getBoundingClientRect();
    if (rect.width <= 0 && rect.height <= 0) return;
    const tipRect = tip.getBoundingClientRect();
    const gap = 9;
    let left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(12, Math.min(window.innerWidth - tipRect.width - 12, left));
    let top = rect.top - tipRect.height - gap;
    let below = false;
    if (top < 12) {
      top = rect.bottom + gap;
      below = true;
    }
    if (top + tipRect.height > window.innerHeight - 10) {
      top = Math.max(12, window.innerHeight - tipRect.height - 10);
    }
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
    tip.classList.toggle("is-below", below);
    tip.setAttribute("aria-hidden", "false");
    tip.classList.add("is-open");
  };

  document.addEventListener(
    "pointerover",
    (e) => {
      if (e.pointerType !== "mouse") return;
      const node = (e.target as HTMLElement | null)?.closest<HTMLElement>("[title], [data-tip]");
      if (!node) {
        if (activeTarget) hideTip();
        return;
      }
      const text = readTipText(node);
      if (!text) {
        if (activeTarget) hideTip();
        return;
      }
      const isBarPopoverAnchor = Boolean(node.closest(BAR_POPOVER_ANCHOR_SELECTOR));
      if (isBarPopoverAnchor && hasAnyBarPopoverOpen()) {
        if (activeTarget) hideTip();
        return;
      }
      if (activeTarget === node && tip.classList.contains("is-open")) {
        if (tip.textContent !== text) placeTip(node, text);
        return;
      }
      clearTimer();
      activeTarget = node;
      const warm = performance.now() - lastHideMs < 260;
      const delay = isBarPopoverAnchor ? 460 : warm ? 110 : 380;
      showTimer = window.setTimeout(() => {
        showTimer = null;
        if (activeTarget !== node || !node.isConnected) return;
        if (isBarPopoverAnchor && hasAnyBarPopoverOpen()) return;
        const latest = readTipText(node);
        if (!latest) return;
        placeTip(node, latest);
      }, delay);
    },
    true,
  );

  document.addEventListener(
    "pointerout",
    (e) => {
      if (!activeTarget) return;
      const next = (e.relatedTarget as Node | null);
      if (next && activeTarget.contains(next)) return;
      hideTip();
    },
    true,
  );
  window.addEventListener("pointerdown", hideTip, true);
  window.addEventListener("wheel", hideTip, { passive: true, capture: true });
  window.addEventListener("keydown", hideTip, true);
  window.addEventListener("blur", hideTip);
}

setupQueueHover();
setupQuickPanelHover();
initMenuHover();
updateSourceNav();
bindSourceHoverPrefetch();
initGlassSheen();
initWalnutTooltips();
window.addEventListener("resize", () => requestAnimationFrame(syncSourceNavIndicator), { passive: true });

$("#boot-background").insertAdjacentHTML(
  "beforeend",
  '<div class="boot-white"></div>',
);
const bootSequence = new BootSequence($("#stage"));
$("#viewport").insertAdjacentHTML(
  "beforeend",
  '<button class="mobile-entry" data-action="skip">进入档案 <span>→</span></button>',
);

type Mode = "boot" | "archive" | "detail";
let mode: Mode = "boot",
  selected = 0,
  bootStart = 0,
  lastStep = "",
  ready = false;
const BOOT_SKIP_LOCK_MS = 2800;
let bootSkipUnlockAt = 0;
let bootSkipUnlockTimer: number | null = null;
let bootPrewarmStarted = false;
let desktopInitialLoginPrompted = false;

function isBootSkipLocked() {
  return mode === "boot" && bootSkipUnlockAt > 0 && performance.now() < bootSkipUnlockAt;
}
function syncBootSkipLockUI() {
  const locked = isBootSkipLocked();
  const stageEl = document.querySelector<HTMLElement>("#stage");
  if (stageEl) stageEl.dataset.bootSkipLocked = locked ? "true" : "false";
  const skipBtn = document.querySelector<HTMLButtonElement>("#skip");
  if (skipBtn) {
    skipBtn.disabled = locked;
    skipBtn.setAttribute("aria-hidden", String(locked));
    skipBtn.tabIndex = locked ? -1 : 0;
  }
  const mobileEntry = document.querySelector<HTMLButtonElement>(".mobile-entry");
  if (mobileEntry) {
    mobileEntry.disabled = locked;
    mobileEntry.dataset.bootSkipLocked = locked ? "true" : "false";
    mobileEntry.setAttribute("aria-hidden", String(locked));
    mobileEntry.tabIndex = locked ? -1 : 0;
  }
}
function armBootSkipLock() {
  if (bootSkipUnlockTimer !== null) {
    clearTimeout(bootSkipUnlockTimer);
    bootSkipUnlockTimer = null;
  }
  if (reviewParams.has("time") || reviewParams.has("scene") || reviewParams.get("review") === "1") {
    bootSkipUnlockAt = 0;
    syncBootSkipLockUI();
    return;
  }
  bootSkipUnlockAt = performance.now() + BOOT_SKIP_LOCK_MS;
  syncBootSkipLockUI();
  bootSkipUnlockTimer = window.setTimeout(() => {
    bootSkipUnlockTimer = null;
    bootSkipUnlockAt = 0;
    syncBootSkipLockUI();
  }, BOOT_SKIP_LOCK_MS + 20);
}
function clearBootSkipLock() {
  if (bootSkipUnlockTimer !== null) {
    clearTimeout(bootSkipUnlockTimer);
    bootSkipUnlockTimer = null;
  }
  bootSkipUnlockAt = 0;
  syncBootSkipLockUI();
}
function triggerBootPrewarm() {
  if (bootPrewarmStarted) return;
  bootPrewarmStarted = true;
  // 首帧矩阵上屏后即刻错峰后台预热随身听 3D 机模、Cycles HDRI/AO 与 GPU 双态着色器，彻底消灭首次进特写卡顿
  window.setTimeout(() => scene?.prewarmDetailHardware(), 80);
  window.setTimeout(() => void prefetchCovers(), 240);
  window.setTimeout(() => prewarmAllConnectedPlatforms(), 1200);
}
function isDesktopClient() {
  return (
    Boolean((window as unknown as { __WALNUT_WINDOW__?: unknown }).__WALNUT_WINDOW__) ||
    document.body.classList.contains("is-desktop")
  );
}
function hasAnyPlatformConnected() {
  if (localStorage.getItem("cookie")) return true;
  try {
    const acc = loadMultiAuth().accounts;
    return Boolean(
      acc.netease?.connected ||
        acc.kugou?.connected ||
        acc.qq?.connected ||
        acc.spotify?.connected,
    );
  } catch {
    return false;
  }
}
function maybePromptDesktopLoginAfterBoot() {
  if (desktopInitialLoginPrompted) return;
  if (!isDesktopClient()) return;
  desktopInitialLoginPrompted = true;
  window.setTimeout(() => {
    if (mode === "boot") return;
    void initSourceMods().then((modState) => {
      if (mode === "boot") return;
      if (modState.needsBuiltinConsent) {
        if (isSourceDisclaimerModalOpen()) return;
        openSourceDisclaimerModal({
          mode: "consent",
          onNotify: (msg) => notify(msg),
        });
        return;
      }
      if (!hasAnyOnlineSourceMod()) return;
      if (hasAnyPlatformConnected()) return;
      if (accountHub.isOpen || modal || isSourceDisclaimerModalOpen()) return;
      accountHub.open();
      notify("欢迎使用 Aureel · 请先登录任一音乐平台以同步曲库");
    });
  }, 420);
}
let modal: "search" | "saved" | "settings" | "command" | null = null,
  searchQuery = "",
  filter = "全部档案";
let activeTab = "lyrics";
const reviewParams = new URLSearchParams(location.search);
let frozenTime =
  reviewParams.get("freeze") === "1"
    ? Number(reviewParams.get("time") ?? 0)
    : null;
if (reviewParams.get("review") === "1") {
  $("#stage").dataset.review = "true";
  window.addEventListener("message", (event) => {
    if (
      event.origin !== location.origin ||
      event.source !== window.parent ||
      event.data?.type !== "rhine-review-frame"
    )
      return;
    const t = Number(event.data.time);
    if (!Number.isFinite(t) || t < 0 || t >= 35) return;
    frozenTime = t;
    if (ready && mode !== "boot") setMode("boot");
  });
}
let previousFocus: HTMLElement | null = null;
const detailTransition = new SurfaceTransition(
  $("#detail-ui"),
  undefined,
  180,
  180,
);
const tabTransition = new ContentTransition();
let modalTransition: SurfaceTransition | undefined;
let modalClosing = false;
let modalSiblings: { node: HTMLElement; inert: boolean }[] = [];
let pendingDetailFocus = false;
let bookmarkFeedback: Animation | undefined;
function readLocal<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
}
// 收藏与喜欢按平台独立分桶（netease / kugou / qq / spotify）；老版本单桶数据自动无损迁入 netease 桶
const SAVED_PLATFORMS: readonly MusicPlatform[] = ["netease", "kugou", "qq", "spotify"];
const savedIdsKey = (plat: MusicPlatform) => `rhine-saved-v2:${plat}`;
const savedMetaKey = (plat: MusicPlatform) => `rhine-saved-meta-v2:${plat}`;

type SavedMeta = { name: string; artist: string; cover?: string; fee?: number; album?: string; duration?: number };

function readSavedBucket(plat: MusicPlatform): { ids: number[]; meta: Record<string, SavedMeta> } {
  const hasV2 = localStorage.getItem(savedIdsKey(plat)) !== null;
  if (hasV2) {
    const rawIds = readLocal<unknown[]>(savedIdsKey(plat), []);
    const ids = (Array.isArray(rawIds) ? rawIds : [])
      .map((v) => Number(v))
      .filter((v) => Number.isFinite(v) && v !== 0);
    const meta = readLocal<Record<string, SavedMeta>>(savedMetaKey(plat), {}) ?? {};
    return { ids, meta };
  }
  if (plat === "netease") {
    const legacyIds = (readLocal<unknown[]>("rhine-saved", []) as unknown[])
      .map((v) => Number(v))
      .filter((v) => Number.isFinite(v) && v !== 0);
    const legacyMeta = readLocal<Record<string, SavedMeta>>("rhine-saved-meta", {}) ?? {};
    return { ids: legacyIds, meta: legacyMeta };
  }
  return { ids: [], meta: {} };
}

function writeSavedBucket(plat: MusicPlatform, ids: Iterable<number>, meta: Map<number, SavedMeta> | Record<string, SavedMeta>) {
  try {
    const arr = [...ids];
    const obj = meta instanceof Map ? Object.fromEntries(meta) : meta;
    localStorage.setItem(savedIdsKey(plat), JSON.stringify(arr));
    localStorage.setItem(savedMetaKey(plat), JSON.stringify(obj));
    if (plat === "netease") {
      localStorage.setItem("rhine-saved", JSON.stringify(arr));
      localStorage.setItem("rhine-saved-meta", JSON.stringify(obj));
    }
  } catch {
    /* 隐私模式下写不进去就算了 */
  }
}

// 四平台全量内存红心索引（保证任意平台播歌/切桶时，红心都实时精准高亮）
const likedSets: Record<MusicPlatform, Set<number>> = {
  netease: new Set<number>(readSavedBucket("netease").ids),
  kugou: new Set<number>(readSavedBucket("kugou").ids),
  qq: new Set<number>(readSavedBucket("qq").ids),
  spotify: new Set<number>(readSavedBucket("spotify").ids),
};
let likedSetsVersion = 1;

function isTrackLiked(id: number | null | undefined): boolean {
  if (!id) return false;
  const plat = platformOfTrackId(id);
  return likedSets[plat].has(id);
}

function syncLikedSetMirror(plat: MusicPlatform, ids: Iterable<number>) {
  likedSets[plat].clear();
  for (const id of ids) likedSets[plat].add(id);
  likedSetsVersion += 1;
}

let activeSavedPlatform: MusicPlatform = activePrimaryPlatform();
const initialSavedBucket = readSavedBucket(activeSavedPlatform);

// 当前主音源的活跃收藏集合与元数据映射（切换主音源时自动切桶）
const saved = new Set<number>(initialSavedBucket.ids);
const savedMeta = new Map<number, SavedMeta>(
  Object.entries(initialSavedBucket.meta)
    .map(([key, value]) => [Number(key), value] as [number, SavedMeta])
    .filter(([id]) => Number.isFinite(id)),
);
// 一次性清洗历史遗留的跨平台脏 fee 缓存（QQ/酷狗/Spotify 旧版误判规则写入的假 VIP 标），彻底杜绝重启后复活
(() => {
  const FEE_SANITIZE_FLAG = "aureel_fee_sanitize_v5";
  try {
    if (localStorage.getItem(FEE_SANITIZE_FLAG) === "1") return;
    let histChanged = false;
    for (const p of ["kugou", "qq", "spotify"] as const) {
      const bucket = playHistoryBuckets[p];
      for (let i = 0; i < bucket.length; i += 1) {
        if (bucket[i]?.fee !== undefined) {
          const { fee: _drop, ...rest } = bucket[i];
          bucket[i] = rest;
          histChanged = true;
        }
      }
      const savedBucket = readSavedBucket(p);
      let savedChanged = false;
      for (const k of Object.keys(savedBucket.meta)) {
        if (savedBucket.meta[k]?.fee !== undefined) {
          const { fee: _drop, ...rest } = savedBucket.meta[k];
          savedBucket.meta[k] = rest;
          savedChanged = true;
        }
      }
      if (savedChanged) {
        writeSavedBucket(p, savedBucket.ids, savedBucket.meta);
        if (p === activeSavedPlatform) {
          for (const [id, m] of savedMeta.entries()) {
            if (m.fee !== undefined) {
              const { fee: _drop, ...rest } = m;
              savedMeta.set(id, rest);
            }
          }
        }
      }
    }
    if (histChanged) persistPlayHistory();
    localStorage.setItem(FEE_SANITIZE_FLAG, "1");
  } catch {
    /* ignore */
  }
})();
/** 已经尝试过取封面的歌曲：接口没返回封面时不要每次打开收藏都重试 */
const coverAttempted = new Set<number>();

/** 搜索框为空时的“猜你喜欢”列表 */
let guessSongs: Track[] = [];

function persistSaved() {
  writeSavedBucket(activeSavedPlatform, saved, savedMeta);
}

/** 切换活跃收藏桶（同步顶栏计数、红心状态、播放队列与打开中的收藏弹窗） */
function switchSavedPlatform(nextPlat: MusicPlatform) {
  if (nextPlat === activeSavedPlatform) return;
  persistSaved();
  activeSavedPlatform = nextPlat;
  const bucket = readSavedBucket(nextPlat);
  saved.clear();
  for (const id of bucket.ids) saved.add(id);
  savedMeta.clear();
  for (const [k, v] of Object.entries(bucket.meta)) {
    const id = Number(k);
    if (Number.isFinite(id)) savedMeta.set(id, v);
  }
  const countEl = document.getElementById("saved-count");
  if (countEl) countEl.textContent = String(saved.size).padStart(2, "0");
  refreshSavedUI(isSavedSong(records[selected]));
  renderQueuePanel();
  if (modal === "saved") renderModal();
}
const storedPrefs = readLocal<
  Partial<{
    sound: boolean;
    music: boolean;
    soundVolume: number;
    musicVolume: number;
    reduced: boolean;
    quality: boolean;
    rendering: RenderQuality;
    superPerformance: boolean;
    colorTheme: "light" | "dark";
    themeExplicit?: boolean;
    motion: StoredMotion;
    motionPreset: MotionPreset;
    showLyricTranslation: boolean;
    lyricScale: "compact" | "normal" | "large";
    defaultDetailTab: "lyrics" | "overview";
    queueAutoHideSec: number;
    queueEdgeHover: boolean;
    autoplayOnSelect: boolean;
    showToasts: boolean;
    resumeOnLaunch: boolean;
    albumAccent: boolean;
    audioFx: boolean;
    lyricFocusBlur: boolean;
    lyricMotion: "spring" | "silk" | "crisp";
    lyricStaffPolicy: LyricStaffPolicy;
    krcCrossEnhance: boolean;
    crossWordSource: CrossWordSourcePreference;
    fadeInSec: number;
    fadeOutSec: number;
    targetFps: 30 | 60 | 90 | 120 | 144;
    minimizeToTray: boolean;
    hibernateOnOtherFullscreen: boolean;
    archiveZoom: number;
    showVipTracks: boolean;
    trialAutoNext: boolean;
    kugouFreeListen: boolean;
    autoCheckUpdates: boolean;
  }>
>("rhine-settings", {});
const VALID_HIDE_SECS = [0, 0.1, 0.2, 0.3, 0.6, 1.2] as const;
const normalizeHideSec = (v: unknown): number => {
  const n = Number(v);
  return (VALID_HIDE_SECS as readonly number[]).includes(n) ? n : 0.6;
};
const VALID_TARGET_FPS = [30, 60, 90, 120, 144] as const;
type TargetFps = (typeof VALID_TARGET_FPS)[number];
const normalizeTargetFps = (v: unknown): TargetFps => {
  const n = Number(v);
  return (VALID_TARGET_FPS as readonly number[]).includes(n) ? (n as TargetFps) : 60;
};
const normalizeArchiveZoom = (v: unknown): number => {
  const n = Number(v);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(1.75, Math.round(n * 100) / 100));
};
const initialMotion = createMotionPreferences(
  storedPrefs.motion,
  storedPrefs.reduced ??
    (storedPrefs.motion === undefined
      ? matchMedia("(prefers-reduced-motion: reduce)").matches
      : undefined),
);
const initialMotionPreset = motionPresetFor(initialMotion);
const prefs = {
  sound: storedPrefs.sound ?? true,
  music: storedPrefs.music ?? storedPrefs.sound ?? true,
  soundVolume: storedPrefs.soundVolume ?? 0.55,
  musicVolume: storedPrefs.musicVolume ?? 0.5,
  motion: initialMotion,
  motionPreset: initialMotionPreset,
  quality: storedPrefs.quality ?? true,
  superPerformance: storedPrefs.superPerformance ?? false,
  rendering: normalizeQuality(
    storedPrefs.rendering,
    storedPrefs.quality !== false,
  ),
  // 默认暗色主题（仅当用户显式点过切换按钮保存了 themeExplicit 才沿用亮色，避免旧版自动存下的 light 覆盖新默认值）
  colorTheme: storedPrefs.themeExplicit && storedPrefs.colorTheme === "light" ? "light" : "dark",
  themeExplicit: Boolean(storedPrefs.themeExplicit),
  showLyricTranslation: storedPrefs.showLyricTranslation ?? true,
  lyricScale:
    storedPrefs.lyricScale === "compact" || storedPrefs.lyricScale === "large"
      ? storedPrefs.lyricScale
      : ("normal" as "compact" | "normal" | "large"),
  defaultDetailTab:
    storedPrefs.defaultDetailTab === "overview"
      ? ("overview" as "lyrics" | "overview")
      : ("lyrics" as "lyrics" | "overview"),
  queueAutoHideSec: normalizeHideSec(storedPrefs.queueAutoHideSec),
  queueEdgeHover: storedPrefs.queueEdgeHover ?? true,
  autoplayOnSelect: storedPrefs.autoplayOnSelect ?? true,
  showToasts: storedPrefs.showToasts ?? true,
  resumeOnLaunch: storedPrefs.resumeOnLaunch ?? true,
  albumAccent: storedPrefs.albumAccent ?? true,
  audioFx: storedPrefs.audioFx ?? true,
  lyricFocusBlur: storedPrefs.lyricFocusBlur ?? true,
  lyricMotion:
    storedPrefs.lyricMotion === "silk" || storedPrefs.lyricMotion === "crisp"
      ? storedPrefs.lyricMotion
      : ("spring" as "spring" | "silk" | "crisp"),
  lyricStaffPolicy:
    storedPrefs.lyricStaffPolicy === "hide" || storedPrefs.lyricStaffPolicy === "keep"
      ? storedPrefs.lyricStaffPolicy
      : (DEFAULT_LYRIC_STAFF_POLICY as LyricStaffPolicy),
  krcCrossEnhance: storedPrefs.krcCrossEnhance ?? true,
  crossWordSource:
    storedPrefs.crossWordSource === "kugou" ||
    storedPrefs.crossWordSource === "qq" ||
    storedPrefs.crossWordSource === "netease"
      ? storedPrefs.crossWordSource
      : ("auto" as CrossWordSourcePreference),
  fadeInSec:
    typeof storedPrefs.fadeInSec === "number" && Number.isFinite(storedPrefs.fadeInSec)
      ? Math.max(0, Math.min(5, Math.round(storedPrefs.fadeInSec * 10) / 10))
      : 0.4,
  fadeOutSec:
    typeof storedPrefs.fadeOutSec === "number" && Number.isFinite(storedPrefs.fadeOutSec)
      ? Math.max(0, Math.min(5, Math.round(storedPrefs.fadeOutSec * 10) / 10))
      : 0.4,
  targetFps: normalizeTargetFps(storedPrefs.targetFps),
  minimizeToTray: storedPrefs.minimizeToTray ?? true,
  hibernateOnOtherFullscreen: storedPrefs.hibernateOnOtherFullscreen ?? true,
  archiveZoom: normalizeArchiveZoom(storedPrefs.archiveZoom),
  showVipTracks: storedPrefs.showVipTracks ?? true,
  trialAutoNext: storedPrefs.trialAutoNext ?? true,
  kugouFreeListen: storedPrefs.kugouFreeListen ?? false,
  autoCheckUpdates: storedPrefs.autoCheckUpdates ?? true,
};
setKugouFreeListenEnabled(prefs.kugouFreeListen);
function applyKugouFreeListenChange(enabled: boolean) {
  prefs.kugouFreeListen = Boolean(enabled);
  setKugouFreeListenEnabled(prefs.kugouFreeListen);
  savePrefs();
  invalidateResolvedAudioCache("kugou");
  resetAudioPreloader();
  syncQuickPanel();
  if (modal === "settings") refreshSettingsPane(true);
  notify(
    prefs.kugouFreeListen
      ? "已开启酷狗概念版免费听（非会员可听 128k 完整版）"
      : "已关闭酷狗概念版免费听，VIP 曲目仅播试听",
  );
  if (nowSong && platformOfTrackId(nowSong.id) === "kugou") {
    const curTrack = nowSong;
    const wasPlaying = playIntent && !songAudio.paused;
    void playSong(curTrack).then(() => {
      if (!wasPlaying && nowSong?.id === curTrack.id) {
        pausePlayback();
      }
    });
  }
}
function applyPlayerPrefs() {
  setKugouFreeListenEnabled(prefs.kugouFreeListen);
  setKrcCrossEnhanceEnabled(prefs.krcCrossEnhance);
  setCrossWordSourcePreference(prefs.crossWordSource);
  document.body.dataset.lyricTrans = prefs.showLyricTranslation ? "on" : "off";
  document.body.dataset.lyricBlur = prefs.lyricFocusBlur ? "on" : "off";
  document.body.dataset.lyricMotion = prefs.lyricMotion;
  document.body.dataset.albumAccent = prefs.albumAccent ? "on" : "off";
  if (prefs.albumAccent) hydrateRowCoverAccents(document.body);
  document.querySelectorAll<HTMLElement>("[data-lyric-motion]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.lyricMotion === prefs.lyricMotion));
  });
  const motionPickerEl = document.getElementById("lyric-motion-picker");
  if (motionPickerEl) motionPickerEl.dataset.active = prefs.lyricMotion;
  document.body.dataset.audioFx = prefs.audioFx ? "on" : "off";
  writeAlbumAccent(prefs.albumAccent ? lastAccentRgb : null, Boolean(lastAccentUrl));
  document.body.style.setProperty(
    "--lyric-scale",
    prefs.lyricScale === "compact" ? "0.9" : prefs.lyricScale === "large" ? "1.15" : "1",
  );
  document.body.dataset.queueEdge = prefs.queueEdgeHover ? "on" : "off";
  const transBtn = document.getElementById("detail-trans-toggle");
  if (transBtn) {
    transBtn.setAttribute("aria-pressed", String(prefs.showLyricTranslation));
    transBtn.title = prefs.showLyricTranslation ? "隐藏歌词翻译" : "显示歌词翻译";
  }
  try {
    if (typeof immersiveLyrics !== "undefined") {
      immersiveLyrics.setShowTranslation(prefs.showLyricTranslation, effectiveTrackTime());
    }
    if (typeof mode !== "undefined" && mode === "detail" && activeTab === "lyrics") {
      syncDetailLyrics(true);
    }
    if (typeof pushDesktopLyricsAndTray === "function") {
      pushDesktopLyricsAndTray(true);
    }
  } catch {
    /* 启动初始化阶段尚未创建控制器时忽略 */
  }
}
applyPlayerPrefs();
const motionActive = (key: MotionKey) => motionEnabled(prefs.motion, key);
const motionIsReduced = () =>
  Object.values(prefs.motion).every((value) => !value);
const uiThemeMotion = {
  from: prefs.colorTheme === "dark" ? 1 : 0,
  to: prefs.colorTheme === "dark" ? 1 : 0,
  startMs: -10000,
  durationMs: 1380,
};
function sampleUiTheme(nowMs: number): number {
  const raw = Math.max(0, Math.min(1, (nowMs - uiThemeMotion.startMs) / uiThemeMotion.durationMs));
  const eased = raw * raw * raw * (raw * (raw * 6 - 15) + 10);
  return uiThemeMotion.from + (uiThemeMotion.to - uiThemeMotion.from) * eased;
}
const stageEl = $("#stage");
const overviewScrimLightEl = document.getElementById("archive-overview-scrim-light") as HTMLElement | null;
const overviewScrimDarkEl = document.getElementById("archive-overview-scrim-dark") as HTMLElement | null;
const detailScrimLightEl = document.getElementById("archive-detail-scrim-light") as HTMLElement | null;
const detailScrimDarkEl = document.getElementById("archive-detail-scrim-dark") as HTMLElement | null;
let lastAtmosphereDetail = -1;
let lastAtmosphereBg = -1;
let lastAtmosphereRightBg = -1;
/** 仅在数值变化时更新独立合成层 opacity，互补双层杜绝深色透白；特写右侧按斜向相位 s=0.76 严格对齐海浪方向 */
function syncAtmosphereScrim(detailShade: number, bgAmount: number, detailRightAmount = bgAmount) {
  const d = Math.max(0, Math.min(1, detailShade));
  const a = Math.max(0, Math.min(1, bgAmount));
  const r = Math.max(0, Math.min(1, detailRightAmount));
  const detailChanged = Math.abs(d - lastAtmosphereDetail) > 1e-4;
  const bgChanged = Math.abs(a - lastAtmosphereBg) > 1e-4;
  const rightChanged = Math.abs(r - lastAtmosphereRightBg) > 1e-4;
  if (!detailChanged && !bgChanged && !rightChanged) return;
  if (detailChanged) {
    lastAtmosphereDetail = d;
    stageEl.style.setProperty("--detail-shade", d.toFixed(4));
  }
  lastAtmosphereBg = a;
  lastAtmosphereRightBg = r;
  if (overviewScrimLightEl) overviewScrimLightEl.style.opacity = ((1 - d) * (1 - a)).toFixed(4);
  if (overviewScrimDarkEl) overviewScrimDarkEl.style.opacity = ((1 - d) * a).toFixed(4);
  if (detailScrimLightEl) detailScrimLightEl.style.opacity = (d * (1 - r)).toFixed(4);
  if (detailScrimDarkEl) detailScrimDarkEl.style.opacity = (d * r).toFixed(4);
}
syncAtmosphereScrim(0, prefs.colorTheme === "dark" ? 1 : 0);
let themePersistTimer = 0;
function startUiThemeGlide(dark: boolean, immediate: boolean) {
  const target = dark ? 1 : 0;
  const now = performance.now();
  const dhBackdrop = document.getElementById("dh-tide-backdrop") as HTMLElement | null;
  if (immediate || motionIsReduced()) {
    uiThemeMotion.from = target;
    uiThemeMotion.to = target;
    uiThemeMotion.startMs = now - uiThemeMotion.durationMs;
    if (dhBackdrop) {
      dhBackdrop.style.opacity = "0";
      dhBackdrop.style.display = "none";
    }
    commitUiTheme(dark, false);
    syncAtmosphereScrim(mode === "boot" ? 0 : (scene?.detailVisibility ?? 0), target, target);
    return;
  }
  if (target === uiThemeMotion.to) return;
  uiThemeMotion.from = sampleUiTheme(now);
  uiThemeMotion.to = target;
  uiThemeMotion.startMs = now;
  const inDiscoverHub = Boolean(discoverHubRef?.isOpen);
  if (inDiscoverHub) {
    // 歌单广场直接使用与矩阵/特写完全同一个 z-index:9998 实时清透 WebGL 海浪（绝不走 View Transitions Top Layer），
    // 底层纯 GPU translate3d 超柔斜向底幕仅在波浪切换期间临时 display:block 挂出，平时 display:none 零显存驻留
    const dhSheet = document.getElementById("dh-tide-backdrop-sheet") as HTMLElement | null;
    const W = Math.max(1, window.innerWidth);
    const H = Math.max(1, window.innerHeight);
    const rotDeg = (-Math.atan2(0.48 * W, 0.52 * H) * 180) / Math.PI;
    const spanPx = 1 / Math.hypot(0.52 / W, 0.48 / H);
    const placeSheet = (front: number) => {
      if (!dhSheet) return;
      const shiftPx = (front - 0.5) * spanPx;
      dhSheet.style.transform = `translate(-50%, -50%) rotate(${rotDeg.toFixed(2)}deg) translate3d(${shiftPx.toFixed(1)}px, 0, 0)`;
    };
    if (dhBackdrop && dhSheet) {
      dhBackdrop.style.display = "block";
      placeSheet(dark ? -0.28 : 1.28);
      dhBackdrop.style.opacity = "1";
    }
    triggerTideOverlay(dark, false, prefs.sound, () => commitUiTheme(dark, true), {
      commitAt: 0.48,
      onFrame: (_progress, front) => placeSheet(front),
      onComplete: () => {
        if (dhBackdrop) {
          dhBackdrop.style.opacity = "0";
          dhBackdrop.style.display = "none";
        }
      },
    });
    return;
  }
  // 特写页右侧文案区位于斜向坐标 s≈0.76：涨潮(左下→右上) 0.58 抵达右侧再切暗，退潮(右上→左下) 0.38 先离右侧先切亮
  const commitAt = mode === "detail" ? (dark ? 0.58 : 0.38) : 0.48;
  triggerTideOverlay(dark, false, prefs.sound, () => commitUiTheme(dark, true), { commitAt });
}
/** 专用轻量切主题快通道：第 0 帧零重负载直启海浪与 3D 浪涌，持久化与托盘 IPC 延后空闲执行 */
function applyColorThemeFast(next: "light" | "dark") {
  prefs.colorTheme = next;
  prefs.themeExplicit = true;
  const dark = next === "dark";
  const themeImmediate = !motionActive("surfaceTransitions") || !started;
  const inDiscoverHub = Boolean(discoverHubRef?.isOpen);
  startUiThemeGlide(dark, themeImmediate);
  // 歌单广场全屏盖住 3D 时，后台 3D 场景直接瞬时切到目标配色不空跑隐藏动画
  scene?.setTheme(dark, themeImmediate || inDiscoverHub);
  viewer?.setTheme(dark ? 1 : 0);
  discoverGallery.setTheme(dark);
  immersiveLyrics.syncAppTheme(next, themeImmediate);
  document
    .querySelectorAll<HTMLElement>("[data-color-theme]")
    .forEach((button) =>
      button.setAttribute("aria-pressed", String(button.dataset.colorTheme === next)),
    );
  document
    .querySelectorAll<HTMLElement>("[data-qp-theme]")
    .forEach((button) =>
      button.setAttribute("aria-pressed", String(button.dataset.qpTheme === next)),
    );
  // 移至下一动画帧读取分段滑块布局，彻底消除点击第 0 帧的 Forced Reflow
  requestAnimationFrame(() => {
    syncQuickSegSliders();
    syncSettingsSegSliders(true);
  });
  if (themePersistTimer) window.clearTimeout(themePersistTimer);
  // 推迟至整场 2.10s 海浪及 2.5s 样式清理彻底落定后于空闲帧后台落盘与同步托盘 IPC，杜绝尾波段卡顿
  themePersistTimer = window.setTimeout(() => {
    themePersistTimer = 0;
    const flushPersist = () => {
      try {
        localStorage.setItem("rhine-settings", JSON.stringify(prefs));
      } catch {
        /* ignore */
      }
      if (typeof pushDesktopLyricsAndTray === "function") pushDesktopLyricsAndTray(true);
      syncWallpaperBackground();
    };
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void })
      .requestIdleCallback;
    if (ric) ric(flushPersist, { timeout: 500 });
    else flushPersist();
  }, 2700);
}
paintTheme(prefs.colorTheme === "dark" ? 1 : 0);
prewarmTideOverlay();
// 原生桌面客户端防误选护盾：拦截非输入区 selectstart / dragstart，杜绝双击标题/拖鼠标变“网页作文”
{
  const isSelectableTarget = (node: EventTarget | null): boolean => {
    const el = node instanceof HTMLElement ? node : node instanceof Node ? node.parentElement : null;
    return Boolean(el?.closest('input, textarea, [contenteditable="true"], .allow-select'));
  };
  document.addEventListener(
    "selectstart",
    (ev) => {
      if (!isSelectableTarget(ev.target)) ev.preventDefault();
    },
    true,
  );
  document.addEventListener(
    "dragstart",
    (ev) => {
      if (!isSelectableTarget(ev.target)) ev.preventDefault();
    },
    true,
  );
}
const rollingMotion = {
  // 从 460ms 缩短并关掉运动模糊：切档时文字不再被黑块/模糊遮住那么久
  duration: 170,
  motionBlur: false,
  animated: motionActive("rollingNumbers"),
};
const updateFooterClock = createRollingClock($("#clock"));
const numberOptions = {
  ...rollingMotion,
  locales: "en-US",
  format: { minimumIntegerDigits: 2, useGrouping: false },
};
const fileCounter = createRollingNumber($("#selected-number"), {
  ...numberOptions,
  value: 1,
});
// 分组导航条已移除：滚动数字/文字仍保留对象，绑到游离节点上，读到空节点也不会崩
const columnIndexNode =
  document.querySelector<HTMLElement>("#column-index") ?? document.createElement("span");
const columnCounter = createRollingNumber(columnIndexNode, {
  ...numberOptions,
  value: 3,
});
const codeOptions = {
  ...numberOptions,
  format: { minimumIntegerDigits: 3, useGrouping: false },
  value: 1,
};
const textOptions = {
  ...rollingMotion,
  animated: motionActive("rollingText"),
  transition: "direct" as const,
  stagger: "none" as const,
};
const selectionTitle = createRollingText($("#selected-title"), {
  ...textOptions,
  text: $("#selected-title").textContent ?? "",
});
const columnNameNode =
  document.querySelector<HTMLElement>("#column-name") ?? document.createElement("strong");
const columnTitle = createRollingText(columnNameNode, {
  ...textOptions,
  text: columnNameNode.textContent ?? "",
});
const hoverTitle = createRollingText($("#hover-title"), {
  ...textOptions,
  text: "",
});
const categoryTitle = createRollingText($("#archive-category"), {
  ...textOptions,
  text: $("#archive-category").textContent ?? "",
});
// 密级标签已从界面移除：仍保留滚动对象，绑到游离节点上，update 调用不会崩
const clearanceNode =
  document.querySelector<HTMLElement>("#selected-clearance") ?? document.createElement("span");
const clearanceTitle = createRollingText(clearanceNode, {
  ...textOptions,
  text: clearanceNode.textContent ?? "",
});
const rollingTitles = [
  selectionTitle,
  columnTitle,
  hoverTitle,
  categoryTitle,
  clearanceTitle,
];
const selectedCode = createRollingNumber($("#selected-code"), codeOptions);
const hoverCode = createRollingNumber($("#hover-code"), codeOptions);
const audio = new TerminalAudio();
let musicSuppressed = false;
function configureAudio() {
  audio.configure({ ...prefs, music: prefs.music && !musicSuppressed });
}
configureAudio();
const reviewEntry =
  reviewParams.has("scene") ||
  reviewParams.has("time") ||
  reviewParams.get("review") === "1";
let started = false;
const loading = $("#loading");
// The entry screen uses the actual viewport, including portrait phones; the
// reference animation still uses its calibrated 1920 x 1080 stage.
$("#viewport").append(loading);
$("#stage").inert = true;
$(".mobile-entry").inert = true;
const entry =
  !isWallpaper && !reviewEntry && (prefs.sound || prefs.music)
    ? new StartupGate({
        root: loading,
        unlock: () => audio.unlock(),
        cancel: () => audio.cancelEntry(),
        start: (silent) => completeStartup(silent),
      })
    : undefined;
if (entry) {
  audio.holdForEntry();
  if (prefs.music)
    void audio.prepareMusic().catch(() => {
      /* Entry offers retry. */
    });
}
let audioPreview = false,
  audioPreviewRequest = 0;
let scene: ArchiveScene | undefined;
let threeState: "on" | "closing" | "off" | "loading" = "on";
let resumeCell: { lane: number; row: number } | undefined;
let resumeSelection = -1;
let viewer: ModelViewer | undefined;
const accessLog: { id: string; time: string }[] = [];
const columnMemory = archiveColumns.map((_, lane) => columnFiles(lane)[0]);
function recordAccess() {
  accessLog.unshift({
    id: records[selected].id,
    time: new Date().toLocaleTimeString("en-GB"),
  });
}
function saveAudioPrefs() {
  try {
    localStorage.setItem("rhine-settings", JSON.stringify(prefs));
  } catch {}
  configureAudio();
}
function superPerformanceEnabled() {
  return isWallpaper
    ? wallpaperHost()?.properties.superperformance?.value === true
    : prefs.superPerformance;
}
function effectiveRenderQuality() {
  return superPerformanceEnabled() ? superPerformanceQuality : prefs.rendering;
}
function savePrefs() {
  saveAudioPrefs();
  applyPlayerPrefs();
  syncQueueAutoHidePollingFn?.();
  syncQuickAutoHidePollingFn?.();
  if (!motionActive("rollingText"))
    rollingTitles.forEach((title) => title.finish());
  if (!motionActive("rollingNumbers"))
    [fileCounter, columnCounter, selectedCode, hoverCode].forEach((counter) =>
      counter.finish(),
    );
  if (!motionActive("surfaceTransitions")) {
    detailTransition.finish();
    modalTransition?.finish();
    tabTransition.finish();
    bookmarkFeedback?.cancel();
  }
  scene?.setMotion(prefs.motion);
  const themeImmediate = !motionActive("surfaceTransitions") || !started;
  startUiThemeGlide(prefs.colorTheme === "dark", themeImmediate);
  scene?.setTheme(
    prefs.colorTheme === "dark",
    themeImmediate,
  );
  document
    .querySelectorAll<HTMLElement>("[data-color-theme]")
    .forEach((button) =>
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.colorTheme === prefs.colorTheme),
      ),
    );
  scene?.setSuperPerformance(superPerformanceEnabled());
  viewer?.setSuperPerformance(superPerformanceEnabled());
  scene?.setQuality(effectiveRenderQuality());
  viewer?.setQuality(effectiveRenderQuality());
  viewer?.setMotion(prefs.motion);
  syncQualityUI(prefs.rendering);
  updateQualitySummary();
  syncQuickPanel();
  if (typeof pushDesktopLyricsAndTray === "function") pushDesktopLyricsAndTray(true);
  fileCounter.update({
    animated: motionActive("rollingNumbers") && mode === "archive",
  });
  rollingTitles.forEach((title) =>
    title.update({
      animated: motionActive("rollingText") && mode === "archive",
    }),
  );
  columnCounter.update({
    animated: motionActive("rollingNumbers") && mode === "archive",
  });
  // 大标题显示歌名（独立元素），副行显示歌手
  const nameNode = document.getElementById("selected-name");
  const curRecord = records[selected];
  if (nameNode && curRecord) nameNode.textContent = curRecord.en;
  selectedCode.update({
    animated: motionActive("rollingNumbers") && mode === "archive",
  });
  hoverCode.update({
    animated: motionActive("rollingNumbers") && mode === "archive",
  });
  $("#stage").classList.toggle("reduce-motion", motionIsReduced());
  $("#stage").classList.toggle(
    "reduce-surfaces",
    !motionActive("surfaceTransitions"),
  );
  workbench?.setMotion(prefs.motion);
  updateFooterClock(new Date(), motionActive("rollingNumbers"));
  syncWallpaperBackground();
}
let previousLayout = "";
let finalResizeRafId = 0;
let pendingCommitNotifyMain = false;
let postLayoutMeasureRafId = 0;

function canRender3DNow() {
  return Boolean(
    scene &&
    !desktopInBackground &&
    !document.hidden &&
    !discoverGallery.isOpen &&
    !discoverHubRef?.isOpen &&
    !commentBlocks3D &&
    !accountHub.isOpen &&
    !viewer?.isOpen &&
    !immersiveLyrics.blocksBackground3D,
  );
}

function applyStageLayoutOnly() {
  const stage = $("#stage");
  const viewport = $("#viewport");
  const coarse = matchMedia("(pointer: coarse)").matches;
  const reference =
    reviewParams.has("time") || reviewParams.get("review") === "1";
  const { width, height, scale, kind } =
    mode === "boot" && !reference
      ? openingLayout(viewport.clientWidth, viewport.clientHeight)
      : viewportLayout(
          viewport.clientWidth,
          viewport.clientHeight,
          coarse,
          mode === "boot",
        );
  stage.style.width = `${width}px`;
  stage.style.height = `${height}px`;
  stage.style.transform = `translate(-50%, -50%) scale(${scale})`;
  stage.dataset.layout = kind;
  stage.dataset.touch = String(coarse);
  viewport.dataset.mobileBoot = String(
    mode === "boot" && (coarse || viewport.clientWidth < 1100),
  );
  stage.style.setProperty("--stage-scale", String(scale));
  stage.style.setProperty("--opening-width", `${width}px`);
  stage.style.setProperty("--opening-height", `${height}px`);
  stage.style.setProperty(
    "--opening-scan-scale",
    String(Math.min(1, width / 1920)),
  );
  stage.dataset.openingPortrait = String(width < height);
  // The software keyboard resizes dialogs without recomposing the 3D scene.
  const visible = window.visualViewport;
  const stageTop = (viewport.clientHeight - height * scale) / 2;
  stage.style.setProperty(
    "--modal-top",
    `${Math.max(0, (visible?.offsetTop ?? 0) - stageTop) / scale}px`,
  );
  stage.style.setProperty(
    "--modal-height",
    `${Math.min(height, (visible?.height ?? viewport.clientHeight) / scale)}px`,
  );
  $("#viewport").style.setProperty("--scale", String(scale));
  const marks = document.querySelector("#inspection-marks");
  marks?.setAttribute("viewBox", `0 0 ${width} ${height}`);
  return JSON.stringify([width, height, scale, kind, devicePixelRatio]);
}

function schedulePostLayoutMeasure() {
  if (postLayoutMeasureRafId) return;
  postLayoutMeasureRafId = requestAnimationFrame(() => {
    postLayoutMeasureRafId = 0;
    documentDecryption.refresh();
    if (modal === "settings") {
      syncSettingsNavPill();
      syncSettingsSegSliders(false);
    }
    const tab = document.querySelector<HTMLElement>(
      ".detail-tabs button.active",
    );
    const indicator = document.querySelector<HTMLElement>(".tab-indicator");
    if (tab && indicator)
      indicator.style.transform = `translateX(${tab.offsetLeft}px) scaleX(${tab.offsetWidth})`;
  });
}

/** 唯一合法的 FBO 重建入口：始终在同一个 rAF 内原子完成布局 + resize() + 立即补绘一帧 renderImmediate()，彻底杜绝 WebGL 清零闪黑 */
function commitFinalResizeInRaf(notifyMain = false) {
  if (notifyMain) pendingCommitNotifyMain = true;
  if (finalResizeRafId) return;
  finalResizeRafId = requestAnimationFrame(() => {
    finalResizeRafId = 0;
    const shouldNotify = pendingCommitNotifyMain;
    pendingCommitNotifyMain = false;
    previousLayout = applyStageLayoutOnly();
    scene?.resize();
    viewer?.resize();
    fpsCarryMs = 0;
    if (canRender3DNow()) {
      scene?.renderImmediate();
    }
    updateQualitySummary();
    schedulePostLayoutMeasure();
    if (shouldNotify) {
      // 待浏览器把首帧高清新画面提交到合成器后再淡出预览框并确认圆角合成层，0 跳变、0 黑闪
      requestAnimationFrame(() => {
        requestDesktopCornerRefresh?.();
        (window as unknown as { __WALNUT_WINDOW__?: { notifyResizeCommitDone?: () => void } }).__WALNUT_WINDOW__?.notifyResizeCommitDone?.();
      });
    }
  });
}

function fit(forceFullResize = false) {
  const layoutKey = applyStageLayoutOnly();
  if (layoutKey !== previousLayout || forceFullResize) {
    previousLayout = layoutKey;
    scene?.updateAspectOnly();
    commitFinalResizeInRaf(false);
  } else {
    updateQualitySummary();
  }
  schedulePostLayoutMeasure();
}
// resize 事件同步更新 #stage 尺寸，随后在同一 rAF 原子重建并立即补绘第一帧
window.addEventListener("resize", () => fit(false), { passive: true });
window.visualViewport?.addEventListener("resize", () => fit(false), { passive: true });
window.visualViewport?.addEventListener("scroll", () => fit(false), { passive: true });
matchMedia("(pointer: coarse)").addEventListener("change", () => fit(true));
fit(true);
$("#file-ticks").innerHTML = columnFiles(fileLocation(selected).lane)
  .map((index) => `<button data-select="${index}"></button>`)
  .join("");
const fileTicks = [
  ...$("#file-ticks").querySelectorAll<HTMLButtonElement>("button"),
];

let detailSwapWatchdogTimer: number | undefined;
let detailVisibleFailsafeTimer: number | undefined;
let detailEnteredAt = 0;

function clearDetailSwapGuard() {
  if (detailSwapWatchdogTimer !== undefined) {
    window.clearTimeout(detailSwapWatchdogTimer);
    detailSwapWatchdogTimer = undefined;
  }
  document.getElementById("detail-content")?.classList.remove("is-swapping");
}

function ensureDetailContentVisible(forceOpaque = false) {
  if (mode !== "detail") return;
  const detailUi = document.getElementById("detail-ui");
  const detailContent = document.getElementById("detail-content");
  if (!detailUi || !detailContent) return;
  if (detailUi.hidden) {
    detailUi.hidden = false;
    detailTransition.show(true);
  }
  detailUi.inert = Boolean(modal);
  if (!scene?.isDetailSwapping) {
    clearDetailSwapGuard();
  }
  if (!detailContent.childElementCount && records.length > 0) {
    renderDetail(true);
  }
  const settledLongEnough =
    detailEnteredAt > 0 && performance.now() - detailEnteredAt >= 900;
  const needForce =
    forceOpaque ||
    !scene ||
    (!scene.isDetailSwapping && (scene.detailVisibility >= 0.9 || settledLongEnough));
  if (needForce) {
    detailContent.classList.remove("is-swapping");
    detailContent.style.opacity = "1";
    detailContent.style.translate = "0 0";
    detailContent.inert = false;
    if (forceOpaque) documentDecryption.forceClear();
  }
}

function scheduleDetailVisibleFailsafe() {
  if (detailVisibleFailsafeTimer !== undefined) {
    window.clearTimeout(detailVisibleFailsafeTimer);
  }
  detailVisibleFailsafeTimer = window.setTimeout(() => {
    detailVisibleFailsafeTimer = undefined;
    ensureDetailContentVisible(false);
  }, 950);
}

function setMode(next: Mode) {
  if (workbench?.enabled && next === "detail") next = "archive";
  const previousMode = mode;
  rollingTitles.forEach((title) =>
    title.update({
      animated: motionActive("rollingText") && next === "archive",
    }),
  );
  if (next !== "archive") {
    rollingTitles.forEach((title) => title.finish());
    hoverCode.finish();
    $("#hover-label").hidden = true;
  }
  if (next === "detail" && mode !== "detail") recordAccess();
  mode = next;
  syncWallpaperBackground();
  audio.setScene(next);
  if (next !== "boot" && audioPreview) {
    audioPreview = false;
    audioPreviewRequest++;
    configureAudio();
  }
  $("#stage").dataset.mode = next;
  document.body.dataset.appReady = String(started && ready && next !== "boot");
  if (next === "boot") {
    toggleQueuePanel(false);
    toggleQuickPanel(false);
    closeLoopMenu();
  } else {
    clearBootSkipLock();
    if (started && ready) maybePromptDesktopLoginAfterBoot();
  }
  syncQuickZoomRail();
  workbench?.syncVisibility();
  if (previousMode !== next) fit();
  $("#boot").inert = next !== "boot";
  $("#boot").setAttribute("aria-hidden", String(next !== "boot"));
  $("#archive-ui").inert =
    next !== "archive" || Boolean(modal) || Boolean(workbench?.enabled);
  $("#archive-ui").setAttribute(
    "aria-hidden",
    String(next !== "archive" || Boolean(workbench?.enabled)),
  );
  $(".system-nav").inert = next === "boot" || Boolean(modal);
  $(".system-footer").inert = next === "boot" || Boolean(modal);
  if (next !== "detail" && !discoverHubRef?.isOpen) {
    clearDetailDiscoverTimers();
    if (detailReturnToDiscover) {
      detailReturnToDiscover = false;
      syncDetailBackButtonLabel();
    }
  }
  clearDetailSwapGuard();
  if (next === "detail") {
    detailEnteredAt = performance.now();
    if (previousMode !== "detail" || $("#detail-ui").hidden)
      detailTransition.show(!motionActive("surfaceTransitions"));
  } else if (
    previousMode === "detail" ||
    (next === "boot" && !$("#detail-ui").hidden)
  ) {
    detailEnteredAt = 0;
    if (detailVisibleFailsafeTimer !== undefined) {
      window.clearTimeout(detailVisibleFailsafeTimer);
      detailVisibleFailsafeTimer = undefined;
    }
    pendingDetailFocus = false;
    tabTransition.cancel();
    detailTransition.hide(
      !motionActive("surfaceTransitions") || next === "boot",
    );
    // 离开特写就把正文透明度归零：下次进来重新淡入，黑条才有"盖住再揭开"的过程
    const detailContent = $("#detail-content");
    detailContent.classList.remove("is-swapping");
    detailContent.style.opacity = "0";
    detailContent.style.translate = "0 18px";
    if (!modal && next === "archive")
      $(".read-file").focus({ preventScroll: true });
  }
  $("#detail-ui").inert = next !== "detail" || Boolean(modal);
  const effectiveSceneMode =
    next === "boot"
      ? "hidden"
      : immersiveLyrics.isOpen && immersiveSceneOverride
        ? immersiveSceneOverride
        : next;
  scene?.setMode(effectiveSceneMode);
  if (next !== "boot") {
    bootSequence.reset();
    $("#stage").dataset.boot = "done";
    applyCallout(selected, false);
  }
  syncPlayerBar();
  if (next === "detail" && previousMode !== "detail") {
    // 只有进入特写界面才起播（矩阵界面不自动播放）
    playRecord(selected);
    renderDetail();
    pendingDetailFocus = true;
    scheduleDetailVisibleFailsafe();
    // 进特写时就在后台探测这首歌能用的音质，打开菜单时不用再等
    const qualitySong = queue[queueCursor]?.id;
    if (qualitySong) void loadQualitySupport(qualitySong);
    if (!scene) {
      $("#detail-content").style.opacity = "1";
      $("#detail-content").style.translate = "0 0";
      $("#detail-content").inert = false;
    }
  } else if (next === "detail") {
    ensureDetailContentVisible(false);
    scheduleDetailVisibleFailsafe();
  }
}
function select(index: number, navigation?: ArchiveNavigation, options?: { play?: boolean }) {
  const total = wallLength();
  const slot = ((index % total) + total) % total;
  const track = wallSlots[slot] ?? null;
  selected = slot;
  // 选中只改变“浏览位置”，不动 queueCursor（播放条由 nowSong 决定）
  columnMemory[fileLocation(slot).lane] = slot;
  if (mode === "detail") setMode("archive");
  activeTab = prefs.defaultDetailTab;
  scene?.select(slot, navigation);
  syncSticker(slot);
  updateSelection(navigation);
  const columnMove =
    navigation && "axis" in navigation && navigation.axis === "lane";
  audio.play(
    columnMove ? "column" : "tick",
    columnMove ? navigation.direction * 0.45 : 0,
  );
  syncIdMirrors();
  assertIdSync();
  dispatch({ type: "select", id: selectedId });
  // 记住“点击这一刻看到的是哪首”：延迟起播只播它，绝不回头再读 records
  pendingPlay = track ? { index: slot, track } : null;
  // options.play === false：拖动阵列只是移动焦点，不起播
  if (track && options?.play !== false) scheduleSelectPlay(slot);
  else {
    window.clearTimeout(selectPlayTimer);
    window.clearTimeout(selectPrewarmTimer);
  }
}

let pendingPlay: { index: number; track: Track } | null = null;

/** 选中卡后延迟起播：快速连按方向键时只在最后一张上换歌；同时在 50ms 静默预解析音频+歌词，吃掉 260ms 防抖空窗 */
let selectPlayTimer = 0;
let selectPrewarmTimer = 0;
function scheduleSelectPlay(index: number) {
  window.clearTimeout(selectPlayTimer);
  window.clearTimeout(selectPrewarmTimer);
  selectPrewarmTimer = window.setTimeout(() => {
    if (selected !== index || pendingPlay?.index !== index) return;
    prewarmTrackForPlayback(pendingPlay.track);
  }, 50);
  selectPlayTimer = window.setTimeout(() => {
    if (selected !== index) return;
    if (pendingPlay?.index === index) {
      playPending(pendingPlay.track);
      return;
    }
    playRecord(index);
  }, 260);
}

/** 播放“点击时看到的那首”：即使 records 期间被重建，也按 id 找回并播它 */
function playPending(track: Track) {
  if (!hasInteracted) return;
  const at = indexOfId(track.id);
  console.info(`[queue] click id=${track.id} name=${track.name} at=${at}`);
  traceLine(`click ${track.name} id=${track.id} at=${at} len=${queue.length}`);
  if (at >= 0) dispatch({ type: "play", id: track.id });
  void playSong(track);
}
function stepFile(direction: number) {
  // 沿墙的槽位走：槽位周期 = 这一页的歌数，不会走到空槽
  const total = wallLength();
  for (let step = 1; step <= total; step += 1) {
    const next = ((selected + direction * step) % total + total) % total;
    if (!wallSlots[next]) continue;
    select(next, { axis: "row", direction });
    return;
  }
}
function stepColumn(direction: number) {
  // 走一列 = 槽位 ±8（墙面每一列错开 8 首）
  const total = wallLength();
  const target = ((selected + direction * 8) % total + total) % total;
  if (!wallSlots[target]) return;
  select(target, { axis: "lane", direction });
}
/** 概览大标题区（歌名 / 歌手 / 分类）：选中态与悬停预览共用同一处 */
function applyCallout(index: number, animated: boolean) {
  const record = records[index];
  if (!record) return;
  applyCalloutBadge(index);
  const nameNode = document.getElementById("selected-name");
  if (nameNode) nameNode.textContent = record.en || record.title;
  selectionTitle.update({ text: record.title, animated });
  clearanceTitle.update({ text: record.clearance, animated });
  categoryTitle.update({ text: record.category, animated });
}
function updateSelection(navigation?: ArchiveNavigation) {
  const r = records[selected];
  const { lane } = fileLocation(selected);
  const files = columnFiles(lane);
  // 概览大标题：歌名 / 歌手 / 分类（选档必经此处，r 一定存在）
  applyCallout(selected, motionActive("rollingText") && mode === "archive");
  const direction =
    navigation && "axis" in navigation
      ? navigation.direction > 0
        ? "up"
        : "down"
      : "auto";
  selectedCode.update({
    value: Number(r.id.slice(2)),
    animated: motionActive("rollingNumbers") && mode === "archive",
    direction,
  });
  fileCounter.update({
    value: files.indexOf(selected) + 1,
    animated: motionActive("rollingNumbers") && mode === "archive",
    direction:
      navigation && "axis" in navigation && navigation.axis === "row"
        ? direction
        : "auto",
  });
  $(".count-total").textContent = String(files.length).padStart(2, "0");
  columnCounter.update({
    value: lane + 1,
    animated: motionActive("rollingNumbers") && mode === "archive",
    direction:
      navigation && "axis" in navigation && navigation.axis === "lane"
        ? direction
        : "auto",
  });
  columnTitle.update({
    text: archiveColumns[lane],
    animated: motionActive("rollingText") && mode === "archive",
  });
  fileTicks.forEach((button, slot) => {
    const index = files[slot],
      record = records[index];
    button.dataset.select = String(index);
    button.setAttribute("aria-label", `选择档案 ${record.id} ${record.title}`);
    button.title = `${record.id} · ${record.title}`;
    button.classList.toggle("selected", index === selected);
    button.setAttribute("aria-pressed", String(index === selected));
  });
  $("#saved-count").textContent = String(saved.size).padStart(2, "0");
}
function replayBoot(forcePreview = false) {
  if (!ready) return;
  closeModal(() => replayBootAfterModal(forcePreview));
}
function replayBootAfterModal(forcePreview: boolean) {
  clearBootSkipLock();
  bootStart = performance.now() / 1000 - 1.76;
  frozenTime = null;
  lastStep = "";
  setMode(!motionActive("boot") && !forcePreview ? "archive" : "boot");
  audio.restartBoot();
  scene?.select(0);
  selected = 0;
  updateSelection();
  if (!forcePreview) audio.play("ui-tick");
}
let detailReturnToDiscover = false;
let detailDiscoverDiveTimer = 0;
let detailDiscoverResetTimer = 0;

function clearDetailDiscoverTimers() {
  if (detailDiscoverDiveTimer) {
    window.clearTimeout(detailDiscoverDiveTimer);
    detailDiscoverDiveTimer = 0;
  }
  if (detailDiscoverResetTimer) {
    window.clearTimeout(detailDiscoverResetTimer);
    detailDiscoverResetTimer = 0;
  }
}

function syncDetailToActiveTrack() {
  if (mode !== "detail") return;
  const track = nowSong ?? queue[queueCursor];
  if (!track) {
    ensureDetailContentVisible(true);
    return;
  }
  let index = records.findIndex((record) => songIdOf(record) === track.id);
  if (index < 0) {
    const qIdx = queue.findIndex((t) => t.id === track.id);
    if (qIdx >= 0) {
      queueWindow = Math.floor(qIdx / QUEUE_WINDOW) * QUEUE_WINDOW;
      projectWall();
      index = records.findIndex((record) => songIdOf(record) === track.id);
    }
  }
  if (index >= 0 && index !== selected) {
    selected = index;
    columnMemory[fileLocation(index).lane] = index;
    scene?.select(index);
    syncSticker(index);
    updateSelection();
    syncIdMirrors();
  }
  renderDetail();
  ensureDetailContentVisible(true);
}

function syncDetailBackButtonLabel() {
  const span = document.querySelector<HTMLElement>('.back-button > span');
  if (span) span.textContent = detailReturnToDiscover ? "返回歌单广场" : "ARCHIVE OVERVIEW";
}

function exitDetailView() {
  clearDetailDiscoverTimers();
  if (detailReturnToDiscover) {
    detailReturnToDiscover = false;
    syncDetailBackButtonLabel();
    audio.play("back");
    discoverHubRef?.open({ silent: true, fromDetail: true });
    if (detailDiscoverResetTimer) window.clearTimeout(detailDiscoverResetTimer);
    detailDiscoverResetTimer = window.setTimeout(() => {
      detailDiscoverResetTimer = 0;
      if (discoverHubRef?.isOpen && mode === "detail") {
        setMode("archive");
      }
    }, 340);
    return;
  }
  setMode("archive");
  audio.play("back");
}

function openFile() {
  if (!ready) return;
  // 空槽没有内容可打开：不播、不进详情
  if (!wallSlots[selected]) return;
  closeModal(() => {
    activeTab = prefs.defaultDetailTab;
    setMode("detail");
    audio.play("open");
  });
}
/** 收藏按钮的唯一文案来源：正文 + 右侧提示，不在这两处各写一套 */
function bookmarkMarkup(on: boolean) {
  return on
    ? { titleHtml: '<span class="bm-heart" aria-hidden="true">♥</span>已喜欢', hint: "取消喜欢" }
    : { titleHtml: '<span class="bm-heart" aria-hidden="true">♡</span>喜欢', hint: "加入喜欢" };
}
function currentSongId(): number | null {
  const record = records[selected];
  return record ? songIdOf(record) : null;
}

function isSavedSong(record: (typeof records)[number]): boolean {
  const id = songIdOf(record);
  return id != null && isTrackLiked(id);
}

/** 刷新收藏按钮与计数（true = 已收藏） */
function refreshSavedUI(added: boolean) {
  $("#saved-count").textContent = String(saved.size).padStart(2, "0");
  const button = document.getElementById("detail-bookmark") as HTMLButtonElement | null;
  if (!button) return;
  const mark = bookmarkMarkup(added);
  button.innerHTML = mark.titleHtml;
  button.title = mark.hint;
  button.setAttribute("aria-pressed", String(added));
  bookmarkFeedback?.cancel();
  if (motionActive("surfaceTransitions"))
    bookmarkFeedback = button.animate(
      [{ transform: "scale(0.94)" }, { transform: "scale(1.04)" }, { transform: "scale(1)" }],
      { duration: 240, easing: "cubic-bezier(0.22, 1.4, 0.36, 1)" },
    );
}

/** 判断指定平台是否已建立有效账号登录态 */
function isPlatformLoggedIn(plat: MusicPlatform): boolean {
  if (plat === "netease") return Boolean(localStorage.getItem("cookie"));
  return Boolean(loadMultiAuth().accounts[plat]?.connected);
}

const cloudLikeInflight = new Set<number>();

let likeTargetPopover: HTMLDivElement | null = null;
function closeLikeTargetPopover() {
  if (!likeTargetPopover) return;
  likeTargetPopover.remove();
  likeTargetPopover = null;
  window.removeEventListener("pointerdown", onLikeTargetOutside, true);
  window.removeEventListener("keydown", onLikeTargetEscape, true);
}
function onLikeTargetOutside(e: PointerEvent) {
  if (likeTargetPopover && !likeTargetPopover.contains(e.target as Node)) {
    closeLikeTargetPopover();
  }
}
function onLikeTargetEscape(e: KeyboardEvent) {
  if (e.key === "Escape") closeLikeTargetPopover();
}

/** 跨平台解锁曲目点击红心时的轻确认浮泡：明示将喜欢至解锁发声平台，也允许选回原平台 */
function openLikeTargetPopover(
  anchor: HTMLElement | null,
  origTrack: Track,
  matchedTrack: Track,
  origPlat: MusicPlatform,
  unlockPlat: MusicPlatform,
  opts?: { button?: HTMLElement | null; isBarOrDetail?: boolean },
) {
  closeLikeTargetPopover();
  const unlockMeta = PLATFORM_META[unlockPlat];
  const origMeta = PLATFORM_META[origPlat];
  const unlockLogged = isPlatformLoggedIn(unlockPlat);
  const origLogged = isPlatformLoggedIn(origPlat);

  const pop = document.createElement("div");
  pop.className = "like-target-pop";
  pop.setAttribute("role", "dialog");
  pop.setAttribute("aria-label", "选择喜欢目标平台");
  pop.innerHTML =
    `<div class="ltp-head"><i style="background:${unlockMeta.accentHex}" aria-hidden="true"></i><span>该曲由 <b>${escapeHtml(unlockMeta.name)}</b> 解锁播放</span></div>` +
    `<div class="ltp-sub">点击确认后将同步喜欢至对应平台：</div>` +
    `<div class="ltp-actions">` +
    `<button type="button" class="ltp-btn is-primary" data-ltp="unlock" ${unlockLogged ? "" : 'aria-disabled="true"'}>` +
    `<span>♥ 喜欢到 ${escapeHtml(unlockMeta.shortName)}</span>${unlockLogged ? "" : `<small>未登录</small>`}` +
    `</button>` +
    `<button type="button" class="ltp-btn" data-ltp="orig" ${origLogged ? "" : 'aria-disabled="true"'}>` +
    `<span>仍喜欢到 ${escapeHtml(origMeta.shortName)}</span>${origLogged ? "" : `<small>未登录</small>`}` +
    `</button>` +
    `</div>`;
  document.body.append(pop);
  likeTargetPopover = pop;

  const refEl = anchor ?? document.getElementById("pb-like");
  const rect = refEl?.getBoundingClientRect();
  const popW = pop.offsetWidth || 268;
  const popH = pop.offsetHeight || 118;
  const left = rect
    ? Math.max(14, Math.min(window.innerWidth - popW - 14, rect.left + rect.width / 2 - popW / 2))
    : Math.max(14, window.innerWidth / 2 - popW / 2);
  const top = rect
    ? Math.max(14, rect.top - popH - 12)
    : Math.max(14, window.innerHeight - popH - 120);
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;

  pop.addEventListener("click", (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-ltp]");
    if (!btn) return;
    const choice = btn.dataset.ltp;
    if (choice === "unlock") {
      if (!unlockLogged) {
        notify(`请先登录${unlockMeta.name}账号后再喜欢`);
        return;
      }
      closeLikeTargetPopover();
      void toggleCloudFavorite(matchedTrack, { ...opts, bypassUnlockConfirm: true });
    } else if (choice === "orig") {
      if (!origLogged) {
        notify(`请先登录${origMeta.name}账号后再喜欢`);
        return;
      }
      closeLikeTargetPopover();
      void toggleCloudFavorite(origTrack, { ...opts, bypassUnlockConfirm: true });
    }
  });

  requestAnimationFrame(() => {
    window.addEventListener("pointerdown", onLikeTargetOutside, true);
    window.addEventListener("keydown", onLikeTargetEscape, true);
  });
}

/**
 * 四平台高速云端红心喜欢引擎（0ms 乐观即时响应 + 严格云端失败自动回滚）：
 * - 未登录 0ms 直接拦截，绝不写入本地假收藏；
 * - 跨平台解锁曲目首次点击红心时，先弹轻确认浮泡明示喜欢目标平台；
 * - 已登录点击瞬间 0ms 亮红并触发星尘脉动，同时后台直连云端写入；
 * - 若云端同步失败或异常，立即自动回滚红心、计数与缓存，并诚实提示原因。
 */
async function toggleCloudFavorite(
  track: Track,
  opts?: { button?: HTMLElement | null; isBarOrDetail?: boolean; bypassUnlockConfirm?: boolean },
): Promise<boolean> {
  const id = track.id;
  if (!id) {
    notify("这首没有可喜欢的歌曲");
    return false;
  }
  if (isLocalTrackId(id)) {
    notify("本地曲目暂不支持同步至云端喜欢");
    return false;
  }
  // 跨平台解锁播放曲目：未喜欢时弹出轻确认浮泡；已在解锁平台喜欢时直接取消解锁平台喜欢
  if (
    !opts?.bypassUnlockConfirm &&
    activePlaybackOrigin &&
    activePlaybackOrigin.trackId === id &&
    activePlaybackOrigin.trackPlat !== activePlaybackOrigin.playPlat &&
    activePlaybackOrigin.matchedTrack
  ) {
    const matched = activePlaybackOrigin.matchedTrack;
    const likedOnOrig = isTrackLiked(id);
    const likedOnUnlock = isTrackLiked(matched.id);
    if (likedOnUnlock && !likedOnOrig) {
      return toggleCloudFavorite(matched, { ...opts, bypassUnlockConfirm: true });
    }
    if (!likedOnOrig && !likedOnUnlock) {
      openLikeTargetPopover(
        opts?.button ?? document.getElementById("pb-like"),
        track,
        matched,
        activePlaybackOrigin.trackPlat,
        activePlaybackOrigin.playPlat,
        opts,
      );
      return false;
    }
  }
  const plat = platformOfTrackId(id);
  const platName = PLATFORM_META[plat].name;
  if (!isPlatformLoggedIn(plat)) {
    notify(`请先登录${platName}账号后再喜欢`);
    return false;
  }
  if (cloudLikeInflight.has(id)) return false;
  cloudLikeInflight.add(id);

  const isActiveBucket = plat === activeSavedPlatform;
  const currentlyLiked = isTrackLiked(id);
  const wantLiked = !currentlyLiked;
  const btn = opts?.button ?? null;
  const prevMeta = isActiveBucket ? savedMeta.get(id) : readSavedBucket(plat).meta[String(id)];
  const metaEntry: SavedMeta = {
    name: track.name,
    artist: track.artist,
    album: track.album,
    duration: track.duration,
    cover: covers.get(id) ?? track.cover ?? prevMeta?.cover,
    fee: track.fee ?? prevMeta?.fee,
  };

  const applyLocalState = (likedState: boolean, playFeedback: boolean) => {
    let bucketCount = 0;
    if (likedState) likedSets[plat].add(id);
    else likedSets[plat].delete(id);
    likedSetsVersion += 1;

    if (isActiveBucket) {
      if (likedState) {
        saved.add(id);
        savedMeta.set(id, metaEntry);
      } else {
        saved.delete(id);
        if (prevMeta) savedMeta.set(id, prevMeta);
      }
      persistSaved();
      bucketCount = saved.size;
      const counter = document.getElementById("saved-count");
      if (counter) counter.textContent = String(saved.size).padStart(2, "0");
    } else {
      const bucket = readSavedBucket(plat);
      const set = new Set<number>(bucket.ids);
      const metaObj: Record<string, SavedMeta> = { ...bucket.meta };
      if (likedState) {
        set.add(id);
        metaObj[String(id)] = metaEntry;
      } else {
        set.delete(id);
      }
      writeSavedBucket(plat, set, metaObj);
      bucketCount = set.size;
    }

    const st = loadMultiAuth();
    if (st.accounts[plat]?.connected) {
      st.accounts[plat].likedCount = bucketCount;
      saveMultiAuth(st);
      accountHub.refreshState();
    }

    if (btn && !opts?.isBarOrDetail) {
      btn.classList.toggle("on", likedState);
      btn.innerHTML = likedState ? QUEUE_GLYPH_LIKE_ON : QUEUE_GLYPH_LIKE;
      btn.setAttribute("aria-pressed", String(likedState));
      btn.title = likedState ? "取消喜欢" : "喜欢";
    }
    refreshSavedUI(isSavedSong(records[selected]));
    syncPlayerBar();
    renderQueuePanel();
    discoverHubRef?.refreshPlayingState();
    if (modal === "saved") renderResults();
    if (playFeedback) {
      if (likedState) spawnHeartBurst(btn ?? document.getElementById("pb-like"));
      else triggerHeartUnpop(btn ?? document.getElementById("pb-like"));
      audio.play("confirm");
    }
  };

  // 1) 0ms 乐观即时响应：立刻亮红并播放星尘脉动
  applyLocalState(wantLiked, true);

  // 2) 后台真实云端写入：失败必须严格回滚，绝不保留假喜欢
  try {
    let result: { ok: boolean; error?: string; authRequired?: boolean };
    if (plat === "netease") {
      result = await likeSong(id, wantLiked);
    } else {
      result = await syncPlatformLike(plat, id, wantLiked, { name: track.name, artist: track.artist });
    }

    if (!result.ok) {
      applyLocalState(currentlyLiked, false);
      if (result.authRequired) {
        markPlatformSessionExpired(plat, true);
        void refreshLoginLabel();
      }
      notify(`${platName}${wantLiked ? "喜欢" : "取消喜欢"}同步失败：${result.error || "请检查登录态或网络"}，已还原`);
      return false;
    }
    notify(wantLiked ? `已同步喜欢至 ${platName}` : `已从 ${platName} 取消喜欢`);
    return true;
  } catch (err) {
    applyLocalState(currentlyLiked, false);
    const reason = err instanceof Error ? err.message : "网络异常";
    notify(`${platName}${wantLiked ? "喜欢" : "取消喜欢"}同步失败：${reason}，已还原`);
    return false;
  } finally {
    cloudLikeInflight.delete(id);
  }
}

/** 底部播放条 / 详情页红心切换：统一走严格云端收藏 */
function toggleSaved(button?: HTMLElement | null) {
  const id = currentSongId();
  if (!id) {
    notify("这首没有可收藏的歌曲");
    return;
  }
  const activeTrack =
    (nowSong?.id === id ? nowSong : null) ??
    queue.find((t) => t.id === id) ?? {
      id,
      name: records[selected]?.en ?? `歌曲 ${id}`,
      artist: records[selected]?.title ?? "",
      album: records[selected]?.department ?? "",
      cover: covers.get(id) ?? savedMeta.get(id)?.cover,
      duration: 0,
      fee: savedMeta.get(id)?.fee,
    };
  void toggleCloudFavorite(activeTrack, { button: button ?? null, isBarOrDetail: true });
}

/** 打开某一首时与账号里的真实收藏状态对齐 */
async function syncLikedForCurrent() {
  const id = currentSongId();
  if (!id || id < 0 || !localStorage.getItem("cookie")) return;
  const liked = await fetchLikedState([id]);
  if (!liked.size) return; // 查询失败或没解析出来就不覆盖本地
  const isLiked = liked.has(id);
  if (isLiked === saved.has(id)) return;
  if (isLiked) saved.add(id);
  else saved.delete(id);
  persistSaved();
  refreshSavedUI(isLiked);
}

/** 按平台同步账号「我喜欢的音乐」至对应分桶（四平台统一入口，以云端真实曲库为准） */
let savedSyncing = false;
async function syncLikedForPlatform(plat: MusicPlatform, force = false): Promise<boolean> {
  if (plat === "netease") {
    if (!localStorage.getItem("cookie")) return false;
    const uid = await currentUserId();
    if (!uid) {
      console.warn("[liked] 没取到 userId，可能登录态失效");
      return false;
    }
    const ids = await fetchLikedIds(uid);
    console.info("[liked] 网易云账号喜欢数量", ids.size);
    if (!ids.size) return false;
    syncLikedSetMirror("netease", ids);
    if (activeSavedPlatform === "netease") {
      saved.clear();
      for (const id of ids) saved.add(id);
      persistSaved();
      refreshSavedUI(isSavedSong(records[selected]));
      $("#saved-count").textContent = String(saved.size).padStart(2, "0");
      renderQueuePanel();
      discoverHubRef?.refreshPlayingState();
      if (modal === "saved") renderResults();
    } else {
      const bucket = readSavedBucket("netease");
      writeSavedBucket("netease", ids, bucket.meta);
    }
    return true;
  }

  // 酷狗 / QQ 音乐 / Spotify：拉取该平台云端「我喜欢 / Liked Songs」并覆盖镜像分桶
  if (!isPlatformLoggedIn(plat)) return false;
  if (activeSavedPlatform === plat) savedSyncing = true;
  if (modal === "saved" && activeSavedPlatform === plat) renderSavedListNow();
  try {
    const tracks = await fetchPlatformLikedTracks(plat);
    if (!tracks.length) return false;
    syncLikedSetMirror(plat, tracks.map((t) => t.id));
    const st = loadMultiAuth();
    if (st.accounts[plat]?.connected) {
      st.accounts[plat].likedCount = tracks.length;
      saveMultiAuth(st);
      accountHub.refreshState();
    }
    if (activeSavedPlatform === plat) {
      saved.clear();
      for (const t of tracks) {
        saved.add(t.id);
        savedMeta.set(t.id, {
          name: t.name,
          artist: t.artist,
          album: t.album,
          duration: t.duration,
          cover: t.cover ?? savedMeta.get(t.id)?.cover,
          fee: t.fee ?? savedMeta.get(t.id)?.fee,
        });
      }
      persistSaved();
      refreshSavedUI(isSavedSong(records[selected]));
      $("#saved-count").textContent = String(saved.size).padStart(2, "0");
      renderQueuePanel();
      discoverHubRef?.refreshPlayingState();
      if (modal === "saved" || force) {
        if (modal === "saved") renderSavedListNow();
      }
    } else {
      const bucket = readSavedBucket(plat);
      const set = new Set<number>();
      const metaObj: Record<string, SavedMeta> = { ...bucket.meta };
      for (const t of tracks) {
        set.add(t.id);
        metaObj[String(t.id)] = {
          name: t.name,
          artist: t.artist,
          album: t.album,
          duration: t.duration,
          cover: t.cover ?? metaObj[String(t.id)]?.cover,
          fee: t.fee ?? metaObj[String(t.id)]?.fee,
        };
      }
      writeSavedBucket(plat, set, metaObj);
    }
    return true;
  } catch {
    return false;
  } finally {
    if (activeSavedPlatform === plat) {
      savedSyncing = false;
      if (modal === "saved") renderSavedListNow();
    }
  }
}

async function syncLikedAll(force = false): Promise<boolean> {
  const plat = activePrimaryPlatform();
  if (!isPlatformModEnabled(plat)) return false;
  return syncLikedForPlatform(plat, force);
}
const lyricCache = new Map<number, Lrc[]>();
const lyricCacheEmptyAt = new Map<number, number>();
const lyricCacheMissingDur = new Set<number>();
const lyricDurReupgradeDone = new Set<number>();
const LYRIC_EMPTY_TTL_MS = 20_000;
const lyricPrefetching = new Set<number>();

function getCachedLyrics(songId: number): Lrc[] | undefined {
  const lines = lyricCache.get(songId);
  if (lines === undefined) return undefined;
  if (lines.length === 0) {
    const at = lyricCacheEmptyAt.get(songId) ?? 0;
    if (Date.now() - at > LYRIC_EMPTY_TTL_MS) {
      lyricCache.delete(songId);
      lyricCacheEmptyAt.delete(songId);
      return undefined;
    }
  }
  return lines;
}

function setCachedLyrics(songId: number, lines: Lrc[], hadValidDuration = true) {
  lyricCache.set(songId, lines);
  if (lines.length === 0) {
    lyricCacheEmptyAt.set(songId, Date.now());
    lyricCacheMissingDur.delete(songId);
  } else {
    lyricCacheEmptyAt.delete(songId);
    const hasWord = lines.some((l) => Boolean(l.words && l.words.length >= 2));
    if (!hadValidDuration && !hasWord) {
      lyricCacheMissingDur.add(songId);
    } else {
      lyricCacheMissingDur.delete(songId);
    }
  }
}

function invalidateEmptyLyricCache(songId: number) {
  const existing = lyricCache.get(songId);
  if (existing && existing.length === 0) {
    lyricCache.delete(songId);
    lyricCacheEmptyAt.delete(songId);
  }
}
let lyricRequestId = 0;
let activeLyricIndex = -1;
let lyricScrollRaf = 0;
let lyricScrollVel = 0;
let lyricScrollTarget = 0;
let lyricManualPauseUntil = 0;

/** 自定义 rAF 歌词物理滚动引擎：彻底替代生硬的原生 scrollTo("smooth") */
function cancelLyricScroll() {
  if (lyricScrollRaf) cancelAnimationFrame(lyricScrollRaf);
  lyricScrollRaf = 0;
}

function animateLyricScroll(panel: HTMLElement, targetTop: number, immediate: boolean) {
  const maxScroll = Math.max(0, panel.scrollHeight - panel.clientHeight);
  const clamped = Math.max(0, Math.min(maxScroll, targetTop));
  lyricScrollTarget = clamped;
  if (immediate || motionIsReduced()) {
    cancelLyricScroll();
    lyricScrollVel = 0;
    panel.scrollTop = clamped;
    return;
  }
  const style = prefs.lyricMotion;
  if (style === "spring") {
    // 真实阻尼弹簧物理（欠阻尼轻微回稳，无缝承接连续切句速度）
    if (lyricScrollRaf) return; // 已有弹簧在跑，只更新目标值即可平滑接力
    let lastTs = performance.now();
    let pos = panel.scrollTop;
    const stiffness = 148;
    const damping = 19.5;
    const step = (ts: number) => {
      const dt = Math.min(0.04, Math.max(0.004, (ts - lastTs) / 1000));
      lastTs = ts;
      const force = (lyricScrollTarget - pos) * stiffness;
      lyricScrollVel += (force - lyricScrollVel * damping) * dt;
      pos += lyricScrollVel * dt;
      panel.scrollTop = pos;
      if (Math.abs(lyricScrollTarget - pos) < 0.45 && Math.abs(lyricScrollVel) < 4) {
        panel.scrollTop = lyricScrollTarget;
        lyricScrollVel = 0;
        lyricScrollRaf = 0;
        return;
      }
      lyricScrollRaf = requestAnimationFrame(step);
    };
    lyricScrollRaf = requestAnimationFrame(step);
    return;
  }
  // silk（680ms 柔缓 Quartic）或 crisp（250ms 干脆 Expo-Out）
  cancelLyricScroll();
  lyricScrollVel = 0;
  const startTop = panel.scrollTop;
  const dist = clamped - startTop;
  if (Math.abs(dist) < 0.5) {
    panel.scrollTop = clamped;
    return;
  }
  const duration = style === "silk" ? 680 : 250;
  const startTs = performance.now();
  const step = (ts: number) => {
    const p = Math.min(1, (ts - startTs) / duration);
    const eased =
      style === "silk"
        ? 1 - Math.pow(1 - p, 4)
        : p >= 1
          ? 1
          : 1 - Math.pow(2, -10 * p);
    panel.scrollTop = startTop + dist * eased;
    if (p < 1) {
      lyricScrollRaf = requestAnimationFrame(step);
    } else {
      lyricScrollRaf = 0;
    }
  };
  lyricScrollRaf = requestAnimationFrame(step);
}

/** 真实原曲播放时间（含 VIP 试听片段的 freeTrialInfo.start 起始偏移） */
function effectiveTrackTime(): number {
  return activeTrialStart + getSmoothAudioTime(songAudio);
}
/** 全链路统一歌词对齐时间（含 VIP 试听起始偏移 + 单曲用户微调偏移） */
function effectiveLyricTime(songId?: number | null): number {
  const targetId = songId ?? effectiveLyricSongId(nowSong?.id ?? null);
  return Math.max(0, effectiveTrackTime() + getTrackLyricOffset(targetId));
}

/** 沉浸歌词打开且用户主动选择「矩阵」或「特写」作为动态背景时，记录当前 3D 机位接管状态，防止 mainFrame 把矩阵拉回特写 */
let immersiveSceneOverride: "archive" | "detail" | null = null;

/** 根据歌词动效选择的背景承载（舞台/矩阵/特写）平滑切换底层 3D 机位，绝不打断音乐播放 */
function syncImmersiveBackdropScene(bgMode: ImmersiveBgMode, isOpen: boolean) {
  if (!scene || mode === "boot") {
    immersiveSceneOverride = null;
    return;
  }
  if (!isOpen) {
    immersiveSceneOverride = null;
    scene.setMode(mode);
    return;
  }
  if (bgMode === "matrix") {
    immersiveSceneOverride = "archive";
    scene.setMode("archive");
  } else if (bgMode === "detail") {
    immersiveSceneOverride = "detail";
    scene.setMode("detail");
  } else {
    // 悬停预览矩阵/特写结束回退至光膜/影院/悬浮时，立即恢复用户打开词幕前原本的 3D 视角
    immersiveSceneOverride = null;
    scene.setMode(mode);
  }
}

/** 读取当前曲目的实时歌词行与逐字时间轴（供 EXE 原生 60fps 桌面歌词与浏览器画中画共用） */
function sampleActiveLyricSnapshot(): {
  trackId: number;
  title: string;
  artist: string;
  current: string;
  trans: string;
  next: string;
  playing: boolean;
  dark: boolean;
  lineIndex: number;
  lineStart: number;
  lineEnd: number;
  words: Array<{ t: string; s: number; e: number }> | null;
  audioTime: number;
  sentAt: number;
} {
  const track = nowSong ?? queue[queueCursor] ?? null;
  const playing = !songAudio.paused && Boolean(songAudio.src);
  const title = track?.name ?? "未在播放";
  const artist = track?.artist ?? "";
  const dark = prefs.colorTheme === "dark";
  const sentAt = Date.now();
  if (!track) {
    return {
      trackId: 0,
      title,
      artist,
      current: "AUREEL",
      trans: "",
      next: "选择一首曲目开始播放",
      playing,
      dark,
      lineIndex: -2,
      lineStart: 0,
      lineEnd: 0,
      words: null,
      audioTime: 0,
      sentAt,
    };
  }
  const lyricTrack = effectiveLyricTrack(track);
  const lyricId = lyricTrack.id;
  const audioTime = effectiveLyricTime(lyricId);
  const rawDesktopLines = getCachedLyrics(lyricId);
  const lines = rawDesktopLines
    ? getFilteredDesktopLyrics(lyricTrack, rawDesktopLines)
    : undefined;
  if (!lines || !lines.length || lines.every((l) => l.untimed)) {
    if (rawDesktopLines === undefined) void prefetchLyricsSilently(lyricId);
    const isUntimed = Boolean(lines && lines.length > 0 && lines.every((l) => l.untimed));
    return {
      trackId: track.id,
      title,
      artist,
      current: track.name,
      trans: "",
      next: isUntimed
        ? (track.artist ? `${track.artist} · 纯文本歌词` : "纯文本歌词 · 暂无时间轴")
        : (track.artist || "纯音乐 · 静心欣赏"),
      playing,
      dark,
      lineIndex: -1,
      lineStart: 0,
      lineEnd: 0,
      words: null,
      audioTime,
      sentAt,
    };
  }
  const t = audioTime + 0.06;
  let lo = 0;
  let hi = lines.length - 1;
  let idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].t <= t) {
      idx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  if (idx < 0) {
    return {
      trackId: track.id,
      title,
      artist,
      current: "· · ·",
      trans: "",
      next: lines[0]?.text ?? "",
      playing,
      dark,
      lineIndex: -1,
      lineStart: 0,
      lineEnd: lines[0]?.t ?? 3,
      words: null,
      audioTime,
      sentAt,
    };
  }
  const cur = lines[idx];
  const nxt = lines[idx + 1];
  const dur = Number.isFinite(songAudio.duration) && songAudio.duration > 0 ? songAudio.duration : (track.duration || cur.t + 5);
  const lineStart = cur.t;
  const lineEnd =
    cur.end && cur.end > cur.t + 0.15
      ? cur.end
      : nxt && nxt.t > cur.t + 0.15
        ? nxt.t
        : Math.max(cur.t + 3.2, Math.min(dur, cur.t + 6));
  const words =
    cur.words && cur.words.length > 0
      ? cur.words.map((w) => ({ t: w.text, s: w.startTime, e: w.endTime }))
      : null;
  return {
    trackId: track.id,
    title,
    artist,
    current: cur.text || "· · ·",
    trans: prefs.showLyricTranslation ? (cur.trans ?? "") : "",
    next: nxt?.text ?? "",
    playing,
    dark,
    lineIndex: idx,
    lineStart,
    lineEnd,
    words,
    audioTime,
    sentAt,
  };
}

let lastDesktopLyricsKey = "";
let lastTrayMetaKey = "";
let lastDesktopClockSyncAt = 0;
let lastDesktopAudioTime = 0;
function pushDesktopLyricsAndTray(force = false) {
  const bridge = (window as unknown as {
    __WALNUT_WINDOW__?: {
      updateDesktopLyrics?: (p: ReturnType<typeof sampleActiveLyricSnapshot>) => void;
      updateTrayState?: (p: {
        title: string;
        artist: string;
        playing: boolean;
        desktopLyricsOpen: boolean;
        dark?: boolean;
        volumePos?: number;
        muted?: boolean;
      }) => void;
    };
  }).__WALNUT_WINDOW__;

  const curVolPos = barMuted ? 0 : clamp01(volumeGainToPos(prefs.musicVolume));
  const volSig = `${Math.round(curVolPos * 100)}:${barMuted ? 1 : 0}`;
  const pipOpen = Boolean(pipLyricsWin && !pipLyricsWin.closed);
  const needLyricsStream = desktopLyricsOpen || pipOpen;
  // 后台托盘且未开桌面悬浮歌词/画中画时：避免按句频繁采样并每 3 秒发 IPC 唤醒主进程，仅在曲目/播放态/主题/音量变化时同步托盘状态
  if (desktopInBackground && !needLyricsStream) {
    const activeTrack = nowSong ?? queue[queueCursor];
    const title = activeTrack?.name || "AUREEL";
    const artist = activeTrack?.artist || "";
    const playing = !songAudio.paused && Boolean(songAudio.src);
    const dark = prefs.colorTheme === "dark";
    const metaKey = `${activeTrack?.id ?? 0}|${title}|${artist}|${playing ? 1 : 0}|${dark ? 1 : 0}|0|${volSig}`;
    if (force || metaKey !== lastTrayMetaKey) {
      lastTrayMetaKey = metaKey;
      bridge?.updateTrayState?.({
        title,
        artist,
        playing,
        desktopLyricsOpen: false,
        dark,
        volumePos: curVolPos,
        muted: barMuted,
      });
    }
    return;
  }

  const snap = sampleActiveLyricSnapshot();
  const wordsSig = snap.words ? snap.words.length : 0;
  const key = `${snap.trackId}|${snap.lineIndex}|${wordsSig}|${Math.round(snap.lineStart * 100)}|${Math.round(snap.lineEnd * 100)}|${snap.title}|${snap.current}|${snap.trans}|${snap.next}|${snap.playing ? 1 : 0}|${snap.dark ? 1 : 0}|${desktopLyricsOpen ? 1 : 0}`;
  const metaKey = `${snap.trackId}|${snap.title}|${snap.artist}|${snap.playing ? 1 : 0}|${snap.dark ? 1 : 0}|${desktopLyricsOpen ? 1 : 0}|${volSig}`;
  const now = performance.now();
  const seekJump = Math.abs(snap.audioTime - lastDesktopAudioTime) > 0.45;
  // 桌面歌词自带本地高精度推进时钟：切行/切歌/播停/拖进度 0ms 即推，同句内仅每 12s 校准一次防漂移（后台跨进程唤醒直降 96%）
  const periodicSync = desktopLyricsOpen && (seekJump || (snap.playing && now - lastDesktopClockSyncAt > 12_000));
  const changed = force || key !== lastDesktopLyricsKey;
  const metaChanged = force || metaKey !== lastTrayMetaKey;
  if (!changed && !periodicSync && !metaChanged) return;
  lastDesktopAudioTime = snap.audioTime;
  if (changed) lastDesktopLyricsKey = key;

  if (metaChanged && bridge?.updateTrayState) {
    lastTrayMetaKey = metaKey;
    bridge.updateTrayState({
      title: snap.title,
      artist: snap.artist,
      playing: snap.playing,
      desktopLyricsOpen,
      dark: snap.dark,
      volumePos: curVolPos,
      muted: barMuted,
    });
  }
  if (isLocalVaultOpen()) {
    syncLocalVaultLyricLine(snap.trackId, snap.lineIndex >= 0 ? snap.current : "");
  }
  if (desktopLyricsOpen && bridge?.updateDesktopLyrics) {
    lastDesktopClockSyncAt = now;
    bridge.updateDesktopLyrics(snap);
  }
  if (changed && pipOpen && pipLyricsWin) {
    const curEl = pipLyricsWin.document.getElementById("pip-cur");
    const trEl = pipLyricsWin.document.getElementById("pip-trans");
    const nxtEl = pipLyricsWin.document.getElementById("pip-next");
    if (curEl) curEl.textContent = snap.current;
    if (trEl) {
      trEl.textContent = snap.trans;
      trEl.hidden = !snap.trans;
    }
    if (nxtEl) nxtEl.textContent = snap.next;
  }
}

function toggleBarLyricsMode(force?: boolean) {
  const next = typeof force === "boolean" ? force : !immersiveLyrics.barLyricsEnabled;
  immersiveLyrics.setBarLyricsEnabled(next);
  if (next) {
    syncImmersiveLyricsTrack(true);
    immersiveLyrics.syncBarLyrics(effectiveTrackTime());
  }
  syncDesktopLyricsButtons();
  syncQuickPanel();
  if (lyricsMenu) renderLyricsMenu();
  notify(next ? "已开启播放栏实时歌词" : "已关闭播放栏歌词");
}

function syncDesktopLyricsButtons() {
  let barLyricsOn = false;
  try {
    barLyricsOn = immersiveLyrics.barLyricsEnabled;
  } catch {
    /* 初始化阶段忽略 */
  }
  const anyOn = desktopLyricsOpen || barLyricsOn;
  const barBtn = document.getElementById("pb-desktop-lyrics") as HTMLButtonElement | null;
  if (barBtn) {
    barBtn.setAttribute("aria-pressed", String(anyOn));
    barBtn.classList.toggle("is-on", anyOn);
    barBtn.classList.toggle("is-locked", desktopLyricsOpen && desktopLyricsLocked);
    const activeLabels: string[] = [];
    if (barLyricsOn) activeLabels.push("播放栏歌词");
    if (desktopLyricsOpen) activeLabels.push(desktopLyricsLocked ? "桌面歌词(已锁)" : "桌面歌词");
    barBtn.title = activeLabels.length ? `已开启：${activeLabels.join(" + ")}` : "歌词显示（播放栏歌词 / 桌面歌词）";
  }
  const qpBarBtn = document.querySelector<HTMLButtonElement>('#quick-panel [data-qp-action="toggle-bar-lyrics"]');
  if (qpBarBtn) qpBarBtn.setAttribute("aria-pressed", String(barLyricsOn));
  syncDesktopLyricsPolling();
}

function unlockDesktopLyrics() {
  const bridge = (window as unknown as {
    __WALNUT_WINDOW__?: {
      setDesktopLyricsLocked?: (locked: boolean) => void;
    };
  }).__WALNUT_WINDOW__;
  desktopLyricsLocked = false;
  bridge?.setDesktopLyricsLocked?.(false);
  syncQuickPanel();
  notify("已解锁桌面歌词穿透");
}

async function toggleDesktopLyrics(force?: boolean) {
  const bridge = (window as unknown as {
    __WALNUT_WINDOW__?: {
      toggleDesktopLyrics?: (force?: boolean) => Promise<boolean>;
    };
  }).__WALNUT_WINDOW__;

  if (bridge?.toggleDesktopLyrics) {
    try {
      const next = await bridge.toggleDesktopLyrics(force);
      desktopLyricsOpen = Boolean(next);
      if (!desktopLyricsOpen) desktopLyricsLocked = false;
      syncDesktopLyricsButtons();
      syncQuickPanel();
      if (lyricsMenu) renderLyricsMenu();
      pushDesktopLyricsAndTray(true);
      notify(desktopLyricsOpen ? "已开启桌面歌词（按住歌词可拖动位置，再次点击可关闭）" : "已关闭桌面歌词");
    } catch {
      notify("桌面歌词切换失败");
    }
    return;
  }

  const wantOpen = force === undefined ? !desktopLyricsOpen : force;
  if (!wantOpen) {
    try {
      pipLyricsWin?.close();
    } catch {
      /* ignore */
    }
    pipLyricsWin = null;
    desktopLyricsOpen = false;
    desktopLyricsLocked = false;
    syncDesktopLyricsButtons();
    syncQuickPanel();
    if (lyricsMenu) renderLyricsMenu();
    return;
  }
  const dpip = (window as unknown as { documentPictureInPicture?: { requestWindow: (o: { width: number; height: number }) => Promise<Window> } }).documentPictureInPicture;
  if (!dpip) {
    notify("桌面歌词将在打包后的桌面版 EXE 中以原生透明置顶浮窗运行");
    return;
  }
  try {
    const w = await dpip.requestWindow({ width: 640, height: 126 });
    pipLyricsWin = w;
    desktopLyricsOpen = true;
    w.document.title = "AUREEL · 桌面歌词";
    w.document.head.innerHTML = `<style>body{margin:0;height:100vh;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:4px;padding:10px 20px;box-sizing:border-box;background:#0c1620;color:#f4efe6;font-family:'MiSans','Microsoft YaHei',sans-serif;text-align:center;user-select:none}#pip-cur{font-size:24px;font-weight:700;letter-spacing:.03em;color:#f6e2c2}#pip-trans{font-size:13px;color:rgba(244,239,230,.72)}#pip-next{font-size:12px;color:rgba(244,239,230,.46)}</style>`;
    w.document.body.innerHTML = `<div id="pip-cur"></div><div id="pip-trans" hidden></div><div id="pip-next"></div>`;
    w.addEventListener("pagehide", () => {
      pipLyricsWin = null;
      desktopLyricsOpen = false;
      desktopLyricsLocked = false;
      syncDesktopLyricsButtons();
      syncQuickPanel();
      if (lyricsMenu) renderLyricsMenu();
    });
    syncDesktopLyricsButtons();
    syncQuickPanel();
    if (lyricsMenu) renderLyricsMenu();
    pushDesktopLyricsAndTray(true);
  } catch {
    notify("请先点击页面或使用打包后的 EXE 打开原生透明桌面歌词");
  }
}

let desktopLyricsPollTimer: number | undefined;
function syncDesktopLyricsPolling() {
  const active = desktopLyricsOpen || Boolean(pipLyricsWin && !pipLyricsWin.closed);
  if (active) {
    if (desktopLyricsPollTimer === undefined) {
      desktopLyricsPollTimer = window.setInterval(() => {
        if (desktopLyricsOpen || (pipLyricsWin && !pipLyricsWin.closed)) {
          pushDesktopLyricsAndTray(false);
        } else {
          syncDesktopLyricsPolling();
        }
      }, 240);
    }
  } else if (desktopLyricsPollTimer !== undefined) {
    window.clearInterval(desktopLyricsPollTimer);
    desktopLyricsPollTimer = undefined;
  }
}

const immersiveLyrics = createImmersiveLyricsController({
  onStateChange: (isOpen) => {
    const navBtn = document.getElementById("nav-immersive");
    if (navBtn) navBtn.setAttribute("aria-pressed", String(isOpen));
    syncQuickPanel();
  },
  onBgModeChange: (bgMode, isOpen) => {
    syncImmersiveBackdropScene(bgMode, isOpen);
    syncQuickPanel();
  },
  onStudioOpenChange: (open) => {
    if (open) {
      toggleQuickPanel(false);
      commentDrawer.close();
    }
  },
  onOpenComments: () => {
    const t = nowSong ?? queue[queueCursor] ?? null;
    commentDrawer.toggleForTrack(t);
  },
  onBarLyricsChange: () => {
    syncDesktopLyricsButtons();
    syncQuickPanel();
    if (lyricsMenu) renderLyricsMenu();
  },
  onOffsetChange: () => {
    if (mode === "detail" && activeTab === "lyrics") syncDetailLyrics(true);
    pushDesktopLyricsAndTray(true);
  },
  onManualLyricsApplied: (songId, lines, label) => {
    setCachedLyrics(songId, lines);
    desktopFilteredCache = null;
    syncImmersiveLyricsTrack(false);
    if (mode === "detail" && activeTab === "lyrics" && effectiveLyricSongId(currentSongId()) === songId) {
      $("#tab-panel").innerHTML = lyricsMarkup(currentSongId());
      bindDetailLyricClicks();
      activeLyricIndex = -1;
      syncDetailLyrics(true);
    }
    pushDesktopLyricsAndTray(true);
    notify(`已手动切换歌词：${label}`);
  },
  onManualLyricsReset: (songId) => {
    lyricCache.delete(songId);
    lyricCacheEmptyAt.delete(songId);
    desktopFilteredCache = null;
    syncImmersiveLyricsTrack(true);
    if (mode === "detail" && activeTab === "lyrics" && effectiveLyricSongId(currentSongId()) === songId) {
      void loadDetailLyrics(currentSongId());
    }
    pushDesktopLyricsAndTray(true);
    notify("已恢复自动匹配歌词");
  },
});
immersiveLyrics.setShowTranslation(prefs.showLyricTranslation);
syncQuickPanel();
// 空闲时后台异步预热「光膜」WebGL2 着色器管线，首次打开词幕或悬停预览 0ms 零卡顿
{
  const schedulePrewarm = () => immersiveLyrics.prewarm();
  const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void })
    .requestIdleCallback;
  if (ric) ric(schedulePrewarm, { timeout: 3000 });
  else window.setTimeout(schedulePrewarm, 2000);
}

function resolveTrackLyricMeta(songId: number): { name?: string; artist?: string; album?: string; duration?: number } | undefined {
  const hit =
    (nowSong?.id === songId ? nowSong : null) ??
    queue.find((t) => t.id === songId) ??
    wallSlots.find((t) => t?.id === songId) ??
    null;
  if (!hit) return undefined;
  // 永远优先使用曲库登记的真实全曲时长；绝不用 30s/60s VIP 试听片段的 songAudio.duration 覆盖导致跨源逐字被时长过滤误杀
  const audioDur =
    nowSong?.id === songId && Number.isFinite(songAudio.duration) && songAudio.duration > 65
      ? songAudio.duration
      : 0;
  const dur = hit.duration && hit.duration > 5 ? hit.duration : audioDur;
  return { name: hit.name, artist: hit.artist, album: hit.album, duration: dur };
}

let immersiveLyricReqToken = 0;
function effectiveLyricSongId(songId: number | null): number | null {
  if (!songId) return null;
  if (
    activePlaybackOrigin &&
    activePlaybackOrigin.trackId === songId &&
    activePlaybackOrigin.matchedTrack
  ) {
    return activePlaybackOrigin.matchedTrack.id;
  }
  return songId;
}

function effectiveLyricTrack(track: Track): Track {
  if (
    activePlaybackOrigin &&
    activePlaybackOrigin.trackId === track.id &&
    activePlaybackOrigin.matchedTrack
  ) {
    return activePlaybackOrigin.matchedTrack;
  }
  return track;
}

let desktopFilteredCache: { trackId: number; policy: LyricStaffPolicy; raw: Lrc[]; out: Lrc[] } | null = null;
function getFilteredDesktopLyrics(track: Track, raw: Lrc[]): Lrc[] {
  if (
    desktopFilteredCache &&
    desktopFilteredCache.trackId === track.id &&
    desktopFilteredCache.policy === prefs.lyricStaffPolicy &&
    desktopFilteredCache.raw === raw
  ) {
    return desktopFilteredCache.out;
  }
  const out = applyLyricStaffPolicy(raw, {
    policy: prefs.lyricStaffPolicy,
    meta: { title: track.name, artist: track.artist },
  });
  desktopFilteredCache = { trackId: track.id, policy: prefs.lyricStaffPolicy, raw, out };
  return out;
}

let lastSyncedImmersiveKey = "";
function syncImmersiveLyricsTrack(ensureFetch = false) {
  const track = nowSong ?? wallSlots[selected] ?? queue[queueCursor] ?? null;
  if (!track) {
    if (lastSyncedImmersiveKey !== "") {
      lastSyncedImmersiveKey = "";
      immersiveLyricReqToken += 1;
    }
    immersiveLyrics.setTrack({ track: null, lines: [], coverUrl: null, staffPolicy: prefs.lyricStaffPolicy });
    return;
  }
  const lyricTrack = effectiveLyricTrack(track);
  const lyricId = lyricTrack.id;
  const syncKey = `${track.id}:${lyricId}`;
  // 切到新歌/新词源时立刻推进请求令牌，即便新歌已命中歌词缓存也能即时作废上一首仍在途的异步歌词回调，杜绝“歌不对词”
  if (syncKey !== lastSyncedImmersiveKey) {
    lastSyncedImmersiveKey = syncKey;
    immersiveLyricReqToken += 1;
  }
  const coverUrl = covers.get(track.id) ?? track.cover ?? null;
  const cachedCoverPal = coverUrl ? albumPaletteCache.get(accentCacheKey(coverUrl)) : undefined;
  const catalogDur = lyricTrack.duration || track.duration || 0;
  const audioDur =
    nowSong?.id === track.id && Number.isFinite(songAudio.duration) && songAudio.duration > 65
      ? songAudio.duration
      : 0;
  const duration = catalogDur > 5 ? catalogDur : audioDur;
  const cached = getCachedLyrics(lyricId);
  immersiveLyrics.setTrack({
    track,
    lyricSongId: lyricId,
    lines: cached ?? [],
    coverUrl,
    coverPalette: cachedCoverPal,
    accentHex: cachedCoverPal?.vibrant,
    duration,
    staffPolicy: prefs.lyricStaffPolicy,
    showTranslation: prefs.showLyricTranslation,
  });
  if (coverUrl && !cachedCoverPal) {
    const targetTrackId = track.id;
    void extractCoverPalette(coverUrl).then((pal) => {
      if (pal) immersiveLyrics.setCoverPalette(targetTrackId, coverUrl, pal);
    });
  }
  if (cached === undefined && (ensureFetch || immersiveLyrics.isOpen || immersiveLyrics.barLyricsEnabled)) {
    const req = ++immersiveLyricReqToken;
    const album = lyricTrack.album || track.album || "";
    void fetchLyrics(lyricId, { name: lyricTrack.name, artist: lyricTrack.artist, album, duration }).then((lines) => {
      setCachedLyrics(lyricId, lines, duration > 15);
      if (req !== immersiveLyricReqToken) return;
      const activeTrack = nowSong ?? wallSlots[selected] ?? queue[queueCursor] ?? null;
      if (activeTrack?.id === track.id && effectiveLyricTrack(activeTrack).id === lyricId) {
        const latestCoverUrl = covers.get(track.id) ?? track.cover ?? null;
        const latestPal = latestCoverUrl ? albumPaletteCache.get(accentCacheKey(latestCoverUrl)) : undefined;
        immersiveLyrics.setTrack({
          track,
          lyricSongId: lyricId,
          lines,
          coverUrl: latestCoverUrl,
          coverPalette: latestPal,
          accentHex: latestPal?.vibrant,
          duration: catalogDur > 5 ? catalogDur : (nowSong?.id === track.id && Number.isFinite(songAudio.duration) && songAudio.duration > 65 ? songAudio.duration : 0),
          staffPolicy: prefs.lyricStaffPolicy,
          showTranslation: prefs.showLyricTranslation,
        });
        if (latestCoverUrl && !latestPal) {
          const targetTrackId = track.id;
          void extractCoverPalette(latestCoverUrl).then((pal) => {
            if (pal) immersiveLyrics.setCoverPalette(targetTrackId, latestCoverUrl, pal);
          });
        }
        pushDesktopLyricsAndTray(true);
      }
    });
  }
}

function toggleImmersiveLyrics() {
  if (immersiveLyrics.isOpen) {
    immersiveLyrics.close();
    return;
  }
  syncImmersiveLyricsTrack(true);
  immersiveLyrics.open();
  const beat = getBeatState();
  immersiveLyrics.render(effectiveTrackTime(), { level: beat.level, pulse: beat.pulse, vocal: beat.vocal, onsets: beat.onsets });
}

async function prefetchLyricsSilently(songId: number) {
  if (!songId || getCachedLyrics(songId) !== undefined || lyricPrefetching.has(songId)) return;
  lyricPrefetching.add(songId);
  try {
    const meta = resolveTrackLyricMeta(songId);
    const lines = await fetchLyrics(songId, meta);
    setCachedLyrics(songId, lines, Boolean(meta?.duration && meta.duration > 15));
    if ((immersiveLyrics.isOpen || immersiveLyrics.barLyricsEnabled) && (nowSong?.id ?? currentSongId()) === songId) {
      syncImmersiveLyricsTrack(false);
    }
  } catch {
    /* ignore */
  } finally {
    lyricPrefetching.delete(songId);
  }
}

function resolveDetailFilteredLyrics(songId: number | null): Lrc[] | undefined {
  const effId = effectiveLyricSongId(songId);
  if (!effId) return undefined;
  const raw = getCachedLyrics(effId);
  if (raw === undefined) return undefined;
  if (!raw.length) return [];
  const meta = resolveTrackLyricMeta(effId) ?? resolveTrackLyricMeta(songId ?? effId);
  const trackStub: Track = {
    id: effId,
    name: meta?.name ?? "",
    artist: meta?.artist ?? "",
    album: "",
    duration: meta?.duration ?? 0,
  };
  return getFilteredDesktopLyrics(trackStub, raw);
}

function lyricsMarkup(songId: number | null): string {
  const effId = effectiveLyricSongId(songId);
  if (!effId) {
    return `<div class="detail-lyrics-empty">暂无曲目编号，无法加载歌词。</div>`;
  }
  const lines = resolveDetailFilteredLyrics(songId);
  if (lines === undefined) {
    return `<div class="detail-lyrics-empty">正在加载歌词…</div>`;
  }
  if (!lines.length) {
    return `<div class="detail-lyrics-empty">纯音乐，请静心欣赏。</div>`;
  }
  const isUntimed = lines.every((l) => l.untimed);
  if (isUntimed) {
    return (
      `<div class="detail-lyrics is-untimed" id="detail-lyrics">` +
      `<div class="detail-lyrics-untimed-bar">` +
      `<span>纯文本歌词 · 暂无时间轴，可自由滚动浏览</span>` +
      `<button type="button" class="detail-lyrics-match-btn" data-lyric-match="1">联网换词</button>` +
      `</div>` +
      lines
        .map(
          (line, idx) =>
            `<div class="lyric-item untimed" data-lyric-idx="${idx}">` +
            `<span class="lyric-orig">${escapeHtml(line.text)}</span>` +
            (line.trans ? `<span class="lyric-trans">${escapeHtml(line.trans)}</span>` : "") +
            `</div>`,
        )
        .join("") +
      `</div>`
    );
  }
  return (
    `<div class="detail-lyrics" id="detail-lyrics">` +
    lines
      .map((line, idx) => {
        const hasWords = Boolean(line.words && line.words.length > 0);
        const origHtml = hasWords && line.words
          ? `<span class="lyric-orig has-words">${line.words
              .map(
                (w) =>
                  `<span class="lw" data-ws="${w.startTime.toFixed(3)}" data-we="${w.endTime.toFixed(3)}">${escapeHtml(w.text)}</span>`,
              )
              .join("")}</span>`
          : `<span class="lyric-orig">${escapeHtml(line.text)}</span>`;
        return (
          `<div class="lyric-item" data-lyric-idx="${idx}" data-lyric-t="${line.t}" role="button" tabindex="0">` +
          `${origHtml}` +
          (line.trans ? `<span class="lyric-trans">${escapeHtml(line.trans)}</span>` : "") +
          `<span class="lyric-stamp" aria-hidden="true">▶ ${fmtTrackTime(line.t)}</span>` +
          `</div>`
        );
      })
      .join("") +
    `</div>`
  );
}

async function loadDetailLyrics(songId: number | null) {
  const effId = effectiveLyricSongId(songId);
  if (!songId || !effId) return;
  if (getCachedLyrics(effId) !== undefined) {
    if (mode === "detail" && activeTab === "lyrics" && currentSongId() === songId) {
      $("#tab-panel").innerHTML = lyricsMarkup(songId);
      bindDetailLyricClicks();
      activeLyricIndex = -1;
      syncDetailLyrics(true);
    }
    return;
  }
  const reqId = ++lyricRequestId;
  const matched =
    activePlaybackOrigin && activePlaybackOrigin.trackId === songId ? activePlaybackOrigin.matchedTrack : undefined;
  const meta = matched
    ? { name: matched.name, artist: matched.artist, album: matched.album, duration: matched.duration }
    : resolveTrackLyricMeta(songId);
  const lines = await fetchLyrics(effId, meta);
  setCachedLyrics(effId, lines, Boolean(meta?.duration && meta.duration > 15));
  if ((immersiveLyrics.isOpen || immersiveLyrics.barLyricsEnabled) && effectiveLyricSongId(nowSong?.id ?? currentSongId()) === effId) {
    syncImmersiveLyricsTrack(false);
  }
  pushDesktopLyricsAndTray(true);
  if (reqId !== lyricRequestId) return;
  if (mode === "detail" && activeTab === "lyrics" && currentSongId() === songId) {
    $("#tab-panel").innerHTML = lyricsMarkup(songId);
    bindDetailLyricClicks();
    activeLyricIndex = -1;
    syncDetailLyrics(true);
  }
}

function bindDetailLyricClicks() {
  const host = document.getElementById("detail-lyrics");
  const panel = document.getElementById("tab-panel");
  if (panel && panel.dataset.lyricScrollBound !== "1") {
    panel.dataset.lyricScrollBound = "1";
    const pauseAuto = () => {
      lyricManualPauseUntil = performance.now() + 3500;
      cancelLyricScroll();
      lyricScrollVel = 0;
    };
    panel.addEventListener("wheel", pauseAuto, { passive: true });
    panel.addEventListener("touchstart", pauseAuto, { passive: true });
  }
  if (!host) return;
  const seekToRow = (target: EventTarget | null) => {
    const matchBtn = (target as HTMLElement | null)?.closest<HTMLButtonElement>("[data-lyric-match]");
    if (matchBtn) {
      immersiveLyrics.openMatchPicker();
      return;
    }
    const row = (target as HTMLElement | null)?.closest<HTMLElement>("[data-lyric-t]");
    if (!row) return;
    const t = Number(row.dataset.lyricT);
    if (!Number.isFinite(t)) return;
    lyricManualPauseUntil = 0;
    if (songAudio.src || activeTrial.streamUrl) {
      const lyricId = effectiveLyricSongId(currentSongId());
      const audioTarget = Math.max(0, t - activeTrialStart - getTrackLyricOffset(lyricId));
      seekAudioSafely(audioTarget, { notifyClamp: true, autoResumeOnRecover: true });
      syncDetailLyrics(true);
      pushDesktopLyricsAndTray(true);
    }
  };
  host.addEventListener("click", (event) => seekToRow(event.target));
  host.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      seekToRow(event.target);
    }
  });
}

/** 高刷刷新特写页当前活跃行的逐字扫光进度（仅操作当前 1 行的字节点，<0.05ms） */
function syncDetailLyricWords(nowSec?: number) {
  if (mode !== "detail" || activeTab !== "lyrics" || activeLyricIndex < 0) return;
  const host = document.getElementById("detail-lyrics");
  if (!host) return;
  const activeEl = host.querySelector<HTMLElement>(`.lyric-item[data-lyric-idx="${activeLyricIndex}"]`);
  if (!activeEl) return;
  const wordSpans = activeEl.querySelectorAll<HTMLElement>(".lyric-orig.has-words .lw");
  if (!wordSpans.length) return;
  const songId = effectiveLyricSongId(currentSongId());
  const isPlayingThis = Boolean(songId && effectiveLyricSongId(nowSong?.id ?? null) === songId);
  const now = nowSec ?? (isPlayingThis ? effectiveLyricTime(songId) : 0);
  wordSpans.forEach((span) => {
    const ws = Number(span.dataset.ws);
    const we = Number(span.dataset.we);
    const spanDur = Math.max(0.03, we - ws);
    const pct = now <= ws ? 0 : now >= we ? 100 : Math.min(100, Math.max(0, ((now - ws) / spanDur) * 100));
    span.style.setProperty("--wp", `${pct.toFixed(1)}%`);
  });
}

function syncDetailLyrics(forceScroll = false) {
  const rawSongId = currentSongId();
  const songId = effectiveLyricSongId(rawSongId);
  if (!songId) return;
  const lines = resolveDetailFilteredLyrics(rawSongId);
  if (!lines || !lines.length) return;
  if (lines.every((l) => l.untimed)) return;
  const host = document.getElementById("detail-lyrics");
  if (!host) return;
  const isPlayingThis = effectiveLyricSongId(nowSong?.id ?? null) === songId;
  const now = isPlayingThis ? effectiveLyricTime(songId) : 0;
  let idx = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].t <= now + 0.12) idx = i;
    else break;
  }
  if (idx === activeLyricIndex && !forceScroll) {
    syncDetailLyricWords(now);
    return;
  }
  activeLyricIndex = idx;
  host.querySelectorAll<HTMLElement>(".lyric-item").forEach((el, i) => {
    const isAct = i === idx;
    const isPast = idx >= 0 && i < idx;
    el.classList.toggle("active", isAct);
    el.classList.toggle("past", isPast);
    if (!isAct) {
      el.querySelectorAll<HTMLElement>(".lw").forEach((sp) => {
        sp.style.setProperty("--wp", isPast ? "100%" : "0%");
      });
    }
    if (idx < 0) {
      el.removeAttribute("data-dist");
    } else {
      const dist = Math.abs(i - idx);
      el.dataset.dist = dist === 0 ? "0" : dist === 1 ? "1" : dist === 2 ? "2" : "3";
    }
  });
  syncDetailLyricWords(now);
  if (idx >= 0) {
    const activeEl = host.querySelector<HTMLElement>(`.lyric-item[data-lyric-idx="${idx}"]`);
    const panel = document.getElementById("tab-panel");
    if (activeEl && panel && (forceScroll || performance.now() >= lyricManualPauseUntil)) {
      const targetTop = activeEl.offsetTop - Math.max(24, (panel.clientHeight - activeEl.offsetHeight) * 0.42);
      animateLyricScroll(panel, targetTop, forceScroll);
    }
  }
}

function renderDetail(clearImmediately = false) {
  closeQualityMenu();
  tabTransition.cancel();
  const r = records[selected] ?? records[0];
  if (!r) return;
  if (!scene?.isDetailSwapping) {
    clearDetailSwapGuard();
  }
  const songId = currentSongId();
  const sourceLabel = QUEUE_SOURCE_LABEL[queueSource] ?? "本地曲库";
  $("#object-id").textContent = "NO." + String(selected + 1).padStart(3, "0");
  $("#detail-content").innerHTML = `
  <div class="detail-kicker">
    <span>FILE ${r.id} · ${escapeHtml(sourceLabel)}</span>
    <div class="detail-inline-actions">
      <button type="button" class="solid-button ghost" id="detail-trans-toggle" data-action="toggle-lyric-trans" aria-pressed="${prefs.showLyricTranslation}" title="${prefs.showLyricTranslation ? "隐藏歌词翻译" : "显示歌词翻译"}">译</button>
      <button type="button" class="solid-button ghost" data-action="immersive-placeholder" title="进入词幕 · LYRIC STAGE（舞台 / 矩阵 / 特写 / 悬浮）">✦ 词幕</button>
    </div>
  </div>
  <h2>${escapeHtml(r.en)}</h2><div class="detail-title-cn">${renderClickableArtistHtml(r.title, platformForTrackArtist(wallSlots[selected] ?? queue[queueCursor]))}${vipBadge(effectiveTrackFee(wallSlots[selected] ?? queue[queueCursor]), (wallSlots[selected] ?? queue[queueCursor])?.id)}</div>
  <div class="detail-rule"></div>
  <dl class="metadata"><div><dt>专辑 / ALBUM</dt><dd>${escapeHtml(r.department)}</dd></div><div><dt>时长 / DURATION</dt><dd>${escapeHtml(r.lead)}</dd></div></dl>
  <div class="detail-tabs" role="tablist">
    <button id="tab-lyrics" class="${activeTab === "lyrics" ? "active" : ""}" role="tab" aria-controls="tab-panel" aria-selected="${activeTab === "lyrics"}" data-tab="lyrics">01 <span>实时歌词</span></button>
    <button id="tab-overview" class="${activeTab === "overview" ? "active" : ""}" role="tab" aria-controls="tab-panel" aria-selected="${activeTab === "overview"}" data-tab="overview">02 <span>曲目档案</span></button>
    <div class="lyric-motion-picker" id="lyric-motion-picker" role="group" aria-label="歌词切换曲线" data-active="${prefs.lyricMotion}"${activeTab !== "lyrics" ? " hidden" : ""}>
      <span class="lyric-motion-slider" aria-hidden="true"></span>
      <button type="button" data-lyric-motion="spring" aria-pressed="${prefs.lyricMotion === "spring"}">弹性</button>
      <button type="button" data-lyric-motion="silk" aria-pressed="${prefs.lyricMotion === "silk"}">丝绸</button>
      <button type="button" data-lyric-motion="crisp" aria-pressed="${prefs.lyricMotion === "crisp"}">节拍</button>
    </div>
    <i class="tab-indicator"></i>
  </div>
  <div id="tab-panel" class="tab-panel" role="tabpanel">${activeTab === "lyrics" ? lyricsMarkup(songId) : overview()}</div>
  <div class="detail-footnote"><span>${String(selected + 1).padStart(3, "0")} / ${String(records.length).padStart(3, "0")}</span></div>`;
  $("#detail-content").setAttribute("tabindex", "-1");
  documentDecryption.reset(
    $("#detail-content"),
    clearImmediately || !motionActive("documentReveal") || !scene,
  );
  setTab(activeTab === "overview" ? "overview" : "lyrics", false);
  void syncLikedForCurrent();
  void loadDetailLyrics(songId);
}
function overview() {
  const r = records[selected];
  const quality = activeLevelLabel ?? currentQuality().label;
  return `<div class="panel-label">ARCHIVE RECORD / 曲目档案</div><p>${escapeHtml(r.abstract)}</p><p class="log-note">当前音质档位：${escapeHtml(quality)} · 档案编号 ${escapeHtml(r.id)}</p>`;
}
function setTab(tab: string, sound = true) {
  if (sound && tab === activeTab) return;
  const resolved = tab === "overview" ? "overview" : "lyrics";
  activeTab = resolved;
  document.querySelectorAll("[data-tab]").forEach((b) => {
    const active = (b as HTMLElement).dataset.tab === resolved;
    b.classList.toggle("active", active);
    b.setAttribute("aria-selected", String(active));
    b.setAttribute("tabindex", active ? "0" : "-1");
  });
  const tabButton = document.querySelector<HTMLButtonElement>(`[data-tab="${resolved}"]`);
  const indicator = document.querySelector<HTMLElement>(".tab-indicator");
  if (tabButton && indicator) {
    indicator.style.transition =
      sound && motionActive("surfaceTransitions") ? "" : "none";
    indicator.style.transform = `translateX(${tabButton.offsetLeft}px) scaleX(${tabButton.offsetWidth})`;
  }
  if (tabButton) $("#tab-panel").setAttribute("aria-labelledby", tabButton.id);
  const motionPicker = document.getElementById("lyric-motion-picker");
  if (motionPicker) motionPicker.hidden = resolved !== "lyrics";
  const songId = currentSongId();
  $("#tab-panel").innerHTML = resolved === "lyrics" ? lyricsMarkup(songId) : overview();
  $("#tab-panel").scrollTop = 0;
  if (resolved === "lyrics") {
    bindDetailLyricClicks();
    activeLyricIndex = -1;
    syncDetailLyrics(true);
    void loadDetailLyrics(songId);
  }
  documentDecryption.refresh();
  if (sound) {
    tabTransition.reveal($("#tab-panel"), !motionActive("surfaceTransitions"));
    audio.play("ui-tick");
  }
}
let toastTimer: number | undefined;
function notify(message: string, critical = false) {
  console.info(`[notify] ${message}`);
  if (!message) return;
  const isErrorLike = critical || /失败|未响应|受限|不可用|请先|错误|过期/.test(message);
  if (!isErrorLike && !prefs.showToasts) return;
  let toast = document.getElementById("toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "toast";
    toast.className = "toast";
    toast.setAttribute("role", "status");
    document.body.appendChild(toast);
  } else if (toast.parentElement !== document.body) {
    // 挂到 body 下以脱离 #stage 的 transform scale，保证在所有分辨率下都精准悬浮于播放条上方
    document.body.appendChild(toast);
  }
  toast.classList.remove("has-action");
  toast.textContent = message;
  toast.classList.add("visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.classList.remove("visible");
  }, 1900);
}

/** 带快捷动作按钮（如 5 秒撤销移出）的轻提示 */
function notifyWithAction(message: string, actionLabel: string, onAction: () => void, durationMs = 5000) {
  let toast = document.getElementById("toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "toast";
    toast.className = "toast";
    toast.setAttribute("role", "status");
    document.body.appendChild(toast);
  } else if (toast.parentElement !== document.body) {
    document.body.appendChild(toast);
  }
  toast.innerHTML = `<span>${escapeHtml(message)}</span><button type="button" class="toast-undo-btn">${escapeHtml(actionLabel)}</button>`;
  toast.classList.add("has-action", "visible");
  const btn = toast.querySelector<HTMLButtonElement>(".toast-undo-btn");
  btn?.addEventListener(
    "click",
    () => {
      window.clearTimeout(toastTimer);
      toast?.classList.remove("visible", "has-action");
      onAction();
    },
    { once: true },
  );
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast?.classList.remove("visible", "has-action");
  }, durationMs);
}

/* ---- 四平台评论抽屉 + 单曲右键/移出二选一浮层 + 歌单移出核心 ---- */
let lastCommentCountTrackId: number | null = null;
let commentCountReqSeq = 0;

function updateCommentBarBadge(trackId: number, total: number | null) {
  const cur = nowSong ?? queue[queueCursor] ?? null;
  if (!cur || cur.id !== trackId) return;
  const badge = document.getElementById("pb-comment-badge");
  if (!badge) return;
  const label = total && total > 0 ? formatCommentCount(total) : "";
  if (label) {
    badge.textContent = label;
    badge.hidden = false;
  } else {
    badge.textContent = "";
    badge.hidden = true;
  }
}

let commentBlocks3D = false;
let commentSleepTimer = 0;

const commentDrawer = createCommentDrawer({
  onOpenLogin: (platform) => {
    if (platform === "netease") void openLoginCard();
    else accountHub.open(platform);
  },
  onNotify: (msg, critical) => notify(msg, critical),
  onPlayTick: () => audio.play("ui-tick"),
  onCountUpdated: (trackId, total) => updateCommentBarBadge(trackId, total),
  onStateChange: (isOpen) => {
    const btn = document.getElementById("pb-comment");
    if (btn) {
      btn.classList.toggle("is-active", isOpen);
      btn.setAttribute("aria-pressed", String(isOpen));
    }
    if (commentSleepTimer) {
      window.clearTimeout(commentSleepTimer);
      commentSleepTimer = 0;
    }
    if (isOpen) {
      toggleQuickPanel(false);
      closeTrackCtxMenu();
      closePlaylistsMenu();
      closeQualityMenu();
      closeLoopMenu();
      closeSleepMenu();
      // 待 280ms 淡入动画落地后休眠底层 3D 渲染，静态帧供全屏磨砂借景，GPU 占用直降 85%+
      commentSleepTimer = window.setTimeout(() => {
        commentSleepTimer = 0;
        if (commentDrawer.isOpen) commentBlocks3D = true;
      }, 280);
    } else {
      commentBlocks3D = false;
      markUserInteractive();
    }
  },
});

let commentPrefetchTimer = 0;
let commentSecondaryPrefetchTimer = 0;

function syncCommentBarState(track: Track | null) {
  const btn = document.getElementById("pb-comment");
  const badge = document.getElementById("pb-comment-badge");
  if (btn) {
    btn.classList.toggle("is-active", commentDrawer.isOpen);
    btn.setAttribute("aria-pressed", String(commentDrawer.isOpen));
  }
  if (!track || isLocalTrackId(track.id)) {
    lastCommentCountTrackId = null;
    window.clearTimeout(commentPrefetchTimer);
    window.clearTimeout(commentSecondaryPrefetchTimer);
    if (badge) {
      badge.textContent = "";
      badge.hidden = true;
    }
    return;
  }
  commentDrawer.syncTrackIfOpen(track);
  if (lastCommentCountTrackId === track.id) return;
  lastCommentCountTrackId = track.id;
  window.clearTimeout(commentPrefetchTimer);
  window.clearTimeout(commentSecondaryPrefetchTimer);

  const cachedHot = getCachedTrackComments(track, "hot");
  if (cachedHot) {
    updateCommentBarBadge(track.id, cachedHot.total);
  } else if (badge) {
    badge.textContent = "";
    badge.hidden = true;
  }

  const seq = ++commentCountReqSeq;
  // 错峰 320ms 静默预拉当前曲首屏热评（兼得底栏角标与 0ms 秒开乐评，绝不与音频首帧抢带宽）
  commentPrefetchTimer = window.setTimeout(() => {
    void prefetchTrackComments(track, "hot").then((res) => {
      if (seq !== commentCountReqSeq) return;
      updateCommentBarBadge(track.id, res ? res.total : null);
    });
  }, cachedHot ? 0 : 320);

  // 播满 2.2s 后低优预热当前曲「最新评论」+ 队列下一曲首屏热评
  commentSecondaryPrefetchTimer = window.setTimeout(() => {
    if (seq !== commentCountReqSeq) return;
    void prefetchTrackComments(track, "latest");
    const curIdx = queue.findIndex((t) => t.id === track.id);
    const nextTrack = curIdx >= 0 ? queue[(curIdx + 1) % Math.max(1, queue.length)] : null;
    if (nextTrack && nextTrack.id !== track.id) {
      void prefetchTrackComments(nextTrack, "hot");
    }
  }, 2200);
}

// 悬停底栏评论键或沉浸歌词「乐评」键即刻预热当前曲热评与最新评论
document.addEventListener(
  "pointerenter",
  (ev) => {
    const el = ev.target instanceof HTMLElement ? ev.target : null;
    if (!el) return;
    if (el.id === "pb-comment" || el.id === "imm-comment-btn") {
      const cur = nowSong ?? queue[queueCursor] ?? null;
      if (cur) {
        void prefetchTrackComments(cur, "hot");
        void prefetchTrackComments(cur, "latest");
      }
    }
  },
  true,
);

let trackCtxMenu: HTMLDivElement | null = null;
const CTX_ICO = {
  play: `<svg class="track-ctx-ico" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M5 3.6l7.5 4.4L5 12.4V3.6z"/></svg>`,
  next: `<svg class="track-ctx-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4.5h6.5M3 8h6.5M3 11.5h4.5M11.5 9.5v4M9.5 11.5h4"/></svg>`,
  heartOff: `<svg class="track-ctx-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><path d="M8 13.4S2.5 9.9 2.5 5.8a3 3 0 0 1 5.5-1.7 3 3 0 0 1 5.5 1.7c0 4.1-5.5 7.6-5.5 7.6z"/></svg>`,
  heartOn: `<svg class="track-ctx-ico" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 13.5S2.4 10 2.4 5.8a3.1 3.1 0 0 1 5.6-1.8 3.1 3.1 0 0 1 5.6 1.8C13.6 10 8 13.5 8 13.5z"/></svg>`,
  comment: `<svg class="track-ctx-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3.5h10a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5H7l-3 2v-2H3A1.5 1.5 0 0 1 1.5 11V5A1.5 1.5 0 0 1 3 3.5z"/></svg>`,
  match: `<svg class="track-ctx-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7" cy="7" r="4.2"/><path d="M10.4 10.4L13.5 13.5"/></svg>`,
  folder: `<svg class="track-ctx-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.2 4.8A1.4 1.4 0 0 1 3.6 3.4h2.6l1.3 1.3h4.9a1.4 1.4 0 0 1 1.4 1.4v5.3a1.4 1.4 0 0 1-1.4 1.4H3.6a1.4 1.4 0 0 1-1.4-1.4V4.8Z"/></svg>`,
  remove: `<svg class="track-ctx-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6"/></svg>`,
};
function closeTrackCtxMenu() {
  if (!trackCtxMenu) return;
  trackCtxMenu.remove();
  trackCtxMenu = null;
  window.removeEventListener("pointerdown", onTrackCtxOutside, true);
  window.removeEventListener("scroll", closeTrackCtxMenu, true);
  window.removeEventListener("keydown", onTrackCtxKeydown, true);
}
function onTrackCtxOutside(ev: PointerEvent) {
  if (trackCtxMenu && !trackCtxMenu.contains(ev.target as Node)) closeTrackCtxMenu();
}
function onTrackCtxKeydown(ev: KeyboardEvent) {
  if (ev.key === "Escape" && trackCtxMenu) {
    ev.preventDefault();
    ev.stopImmediatePropagation();
    closeTrackCtxMenu();
  }
}

function mountTrackCtxMenu(
  x: number,
  y: number,
  headerText: string,
  entries: Array<{ label: string; icon?: string; danger?: boolean; sepBefore?: boolean; run: () => void }>,
) {
  closeTrackCtxMenu();
  closeEditContextMenu();
  const menu = document.createElement("div");
  menu.className = "track-ctx-menu";
  menu.setAttribute("role", "menu");
  menu.innerHTML =
    `<div class="track-ctx-head">${escapeHtml(headerText)}</div>` +
    entries
      .map(
        (it, idx) =>
          `${it.sepBefore ? `<div class="track-ctx-sep" role="separator"></div>` : ""}` +
          `<button type="button" class="track-ctx-item${it.danger ? " is-danger" : ""}" role="menuitem" data-ctx-idx="${idx}">${it.icon ?? ""}<span>${escapeHtml(it.label)}</span></button>`,
      )
      .join("");
  document.body.appendChild(menu);
  const rect = menu.getBoundingClientRect();
  const left = Math.max(10, Math.min(window.innerWidth - rect.width - 10, x));
  const top = Math.max(10, Math.min(window.innerHeight - rect.height - 10, y));
  menu.style.left = `${Math.round(left)}px`;
  menu.style.top = `${Math.round(top)}px`;
  trackCtxMenu = menu;
  menu.addEventListener("click", (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-ctx-idx]");
    if (!btn) return;
    const item = entries[Number(btn.dataset.ctxIdx)];
    closeTrackCtxMenu();
    audio.play("ui-tick");
    item?.run();
  });
  window.addEventListener("pointerdown", onTrackCtxOutside, true);
  window.addEventListener("scroll", closeTrackCtxMenu, true);
  window.addEventListener("keydown", onTrackCtxKeydown, true);
}

function isActiveMatrixPlaylist(ctx: DiscoverPlaylistContext): boolean {
  if (ctx.isLikedList && (queueSource === "heart" || activePlaylistCtx?.isLikedList)) return true;
  if (queueSource === "playlist") {
    if (activePlaylistCtx && activePlaylistCtx.platform === ctx.platform) {
      if (activePlaylistCtx.id && ctx.id && String(activePlaylistCtx.id) === String(ctx.id)) return true;
      if (ctx.numericId && activePlaylistCtx.numericId === ctx.numericId) return true;
      if (ctx.listid && activePlaylistCtx.listid === ctx.listid) return true;
    }
    if (
      ctx.platform === "netease" &&
      ctx.numericId &&
      (activePlaylistId === ctx.numericId || queuePlaylistId === ctx.numericId)
    ) {
      return true;
    }
  }
  return false;
}

function pruneTrackFromPlaylistCaches(trackId: number, ctx: DiscoverPlaylistContext) {
  if (ctx.platform === "netease" && ctx.numericId) {
    const hit = playlistTracksCache.get(ctx.numericId);
    if (hit) {
      playlistTracksCache.set(ctx.numericId, {
        tracks: hit.tracks.filter((t) => t.id !== trackId),
        savedAt: hit.savedAt,
      });
    }
  }
  for (const [key, data] of sourceCache.entries()) {
    const matchHeart = ctx.isLikedList && (key === "heart" || key === `${ctx.platform}:heart`);
    const matchPl = Boolean(ctx.numericId && data.playlistId === ctx.numericId);
    if (!matchHeart && !matchPl) continue;
    if (data.tracks.some((t) => t.id === trackId)) {
      sourceCache.set(key, { ...data, tracks: data.tracks.filter((t) => t.id !== trackId) });
    }
  }
  const snap = platformQueueSnapshots[ctx.platform];
  if (snap && snap.tracks.some((t) => t.id === trackId)) {
    const snapMatch =
      (ctx.isLikedList && (snap.source === "heart" || snap.playlistCtx?.isLikedList)) ||
      (snap.source === "playlist" &&
        ((ctx.numericId && snap.playlistId === ctx.numericId) ||
          (snap.playlistCtx &&
            (String(snap.playlistCtx.id) === String(ctx.id) ||
              (ctx.listid && snap.playlistCtx.listid === ctx.listid)))));
    if (snapMatch) {
      snap.tracks = snap.tracks.filter((t) => t.id !== trackId);
      snap.cursor = clampNumber(snap.cursor, 0, Math.max(0, snap.tracks.length - 1));
    }
  }
  discoverHubRef?.prunePlaylistTrack(trackId, ctx);
}

const removingQueueTrackIds = new Set<number>();

/** 仅从当前播放队列移出（带 210ms 丝滑左滑塌缩退场与 5 秒原位展开撤销，100% 同步 3D 磁带矩阵） */
function removeTrackFromQueueOnly(index: number, showUndo = true, animate = true) {
  const removed = queue[index];
  if (!removed || removingQueueTrackIds.has(removed.id)) return;

  const commitRemove = () => {
    removingQueueTrackIds.delete(removed.id);
    const liveIdx = queue.findIndex((t) => t.id === removed.id);
    if (liveIdx < 0) return;
    const plat = platformOfTrackId(removed.id);
    const wasCurrent = nowSong?.id === removed.id;
    const wasPlaying = wasCurrent && playIntent && !songAudio.paused;
    if (pendingPlay?.track.id === removed.id) {
      pendingPlay = null;
      window.clearTimeout(selectPlayTimer);
      window.clearTimeout(selectPrewarmTimer);
    }
    dispatch({ type: "remove", id: removed.id });
    if (queue.length > 0) saveCurrentPlatformQueueSnapshot();
    else delete platformQueueSnapshots[plat];

    if (wasCurrent) {
      if (queue.length > 0) {
        const nextTrack = queue[clampNumber(queueCursor, 0, queue.length - 1)];
        if (nextTrack) {
          nowSong = nextTrack;
          if (wasPlaying) {
            void playSong(nextTrack);
          } else {
            songAudio.pause();
            syncPlayerBar();
          }
        }
      } else {
        playToken += 1;
        playIntent = false;
        songAudio.pause();
        songAudio.removeAttribute("src");
        songAudio.load();
        nowSong = null;
        syncPlayerBar();
      }
    }
    renderQueuePanel(true);

    if (showUndo) {
      notifyWithAction(`已移出《${removed.name}》`, "撤销", () => {
        dispatch({ type: "insertAt", track: removed, index: liveIdx });
        saveCurrentPlatformQueueSnapshot();
        renderQueuePanel(true);
        animateRestoreQueueRow(removed.id);
      });
    }
  };

  const panel = document.querySelector<HTMLElement>("#queue-panel");
  const rowEl =
    animate && panel?.classList.contains("open")
      ? document
          .querySelector<HTMLElement>(`#queue-list .q-main[data-queue-index="${index}"]`)
          ?.closest<HTMLElement>(".q-row") ?? null
      : null;

  if (rowEl) {
    removingQueueTrackIds.add(removed.id);
    rowEl.classList.add("is-removing");
    window.setTimeout(commitRemove, 205);
  } else {
    commitRemove();
  }
}

/** 从四平台用户自建云端歌单真实移出歌曲（失败立即拦截提示，绝不伪造成功） */
async function removeTrackFromOwnedPlaylist(
  track: Track,
  ctx: DiscoverPlaylistContext,
): Promise<boolean> {
  if (!ctx.owned) {
    notify("该歌单非本人自建，无法同步修改云端曲目", true);
    return false;
  }
  if (ctx.isLikedList) {
    if (isTrackLiked(track.id)) {
      const ok = await toggleCloudFavorite(track, { bypassUnlockConfirm: true });
      if (!ok) return false;
    }
    pruneTrackFromPlaylistCaches(track.id, ctx);
    const qIdx = queue.findIndex((t) => t.id === track.id);
    if (qIdx >= 0 && isActiveMatrixPlaylist(ctx)) {
      removeTrackFromQueueOnly(qIdx, false);
    }
    return true;
  }

  let res: { ok: boolean; error?: string; authRequired?: boolean };
  if (ctx.platform === "netease") {
    const pid = ctx.numericId || Number(ctx.id);
    res = await removeTrackFromNeteasePlaylist(pid, track.id);
  } else {
    res = await syncPlatformPlaylistRemove({
      platform: ctx.platform,
      playlistId: ctx.id,
      listid: ctx.listid,
      dirid: ctx.dirid,
      trackId: track.id,
      fallbackMeta: { name: track.name, artist: track.artist },
    });
  }

  if (!res.ok) {
    notify(res.error || `从「${ctx.name}」移出失败`, true);
    if (res.authRequired) {
      if (ctx.platform === "netease") void openLoginCard();
      else accountHub.open(ctx.platform);
    }
    return false;
  }

  // 云端真实移出成功后同步刷新四平台多级缓存与 3D 磁带矩阵队列
  pruneTrackFromPlaylistCaches(track.id, ctx);
  const qIdx = queue.findIndex((t) => t.id === track.id);
  if (qIdx >= 0 && isActiveMatrixPlaylist(ctx)) {
    removeTrackFromQueueOnly(qIdx, false);
  }
  notify(`已从「${ctx.name}」移出《${track.name}》`);
  return true;
}

function handleQueueRemoveClick(index: number, anchor: HTMLElement) {
  const track = queue[index];
  if (!track) return;
  const ctx = queueSource === "playlist" && activePlaylistCtx?.owned ? activePlaylistCtx : null;
  if (!ctx) {
    audio.play("ui-tick");
    removeTrackFromQueueOnly(index, true);
    return;
  }
  const rect = anchor.getBoundingClientRect();
  mountTrackCtxMenu(rect.right - 180, rect.bottom + 6, track.name, [
    {
      label: `从「${ctx.name}」移出`,
      icon: CTX_ICO.remove,
      danger: true,
      run: () => void removeTrackFromOwnedPlaylist(track, ctx),
    },
    {
      label: "仅移出队列",
      icon: CTX_ICO.remove,
      run: () => removeTrackFromQueueOnly(index, true),
    },
  ]);
}

function openTrackContextMenu(
  ev: MouseEvent,
  track: Track,
  opts: { queueIndex?: number; playlistCtx?: DiscoverPlaylistContext | null } = {},
) {
  const isLocal = isLocalTrackId(track.id);
  // 打开右键菜单瞬间提前预热该曲首屏热评，点「查看歌曲乐评」直接 0ms 秒开
  if (!isLocal) void prefetchTrackComments(track, "hot");
  const liked = !isLocal && isTrackLiked(track.id);
  const inQueueIdx =
    typeof opts.queueIndex === "number" ? opts.queueIndex : queue.findIndex((t) => t.id === track.id);
  const entries: Array<{ label: string; icon?: string; danger?: boolean; sepBefore?: boolean; run: () => void }> = [
    {
      label: "立即播放",
      icon: CTX_ICO.play,
      run: () => {
        if (inQueueIdx >= 0) jumpToQueue(inQueueIdx);
        else void playSong(track);
      },
    },
    {
      label: "下一首播放",
      icon: CTX_ICO.next,
      run: () => {
        if (inQueueIdx >= 0) dispatch({ type: "moveToNext", id: track.id });
        else dispatch({ type: "insertNext", track });
        notify(`已加入下一首：《${track.name}》`);
      },
    },
  ];
  if (isLocal) {
    entries.push(
      {
        label: "重新匹配词图",
        icon: CTX_ICO.match,
        sepBefore: true,
        run: () => openLocalRematchModal(track),
      },
      {
        label: "在文件夹中显示",
        icon: CTX_ICO.folder,
        run: () => void revealLocalTrackInFolder(track.id),
      },
      {
        label: "从本地曲库移出",
        icon: CTX_ICO.remove,
        sepBefore: true,
        danger: true,
        run: () => {
          void removeLocalTrackById(track.id).then((st) => {
            if (!st) return;
            if (inQueueIdx >= 0) removeTrackFromQueueOnly(inQueueIdx, false);
            notify(`已从本地曲库移出：《${track.name}》`);
          });
        },
      },
    );
  } else {
    entries.push(
      {
        label: liked ? "取消喜欢" : "加入我喜欢",
        icon: liked ? CTX_ICO.heartOn : CTX_ICO.heartOff,
        run: () => void toggleCloudFavorite(track),
      },
      {
        label: "查看歌曲评论",
        icon: CTX_ICO.comment,
        run: () => commentDrawer.openForTrack(track),
      },
    );
  }
  if (!isLocal && inQueueIdx >= 0) {
    entries.push({
      label: "仅移出队列",
      icon: CTX_ICO.remove,
      sepBefore: true,
      danger: !opts.playlistCtx?.owned,
      run: () => removeTrackFromQueueOnly(inQueueIdx, true),
    });
  }
  if (opts.playlistCtx?.owned) {
    const ctx = opts.playlistCtx;
    entries.push({
      label: `从「${ctx.name}」移出`,
      icon: CTX_ICO.remove,
      sepBefore: inQueueIdx < 0,
      danger: true,
      run: () => void removeTrackFromOwnedPlaylist(track, ctx),
    });
  }
  mountTrackCtxMenu(ev.clientX, ev.clientY, `${track.name} · ${track.artist || ""}`, entries);
}

/* ---- 系统级 Media Session（锁屏/任务栏/键盘媒体键联动） ---- */
let mediaSessionBound = false;
function bindMediaSessionHandlers() {
  if (mediaSessionBound || !("mediaSession" in navigator)) return;
  mediaSessionBound = true;
  const safeSet = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
    try {
      navigator.mediaSession.setActionHandler(action, handler);
    } catch {
      /* 某些浏览器不支持部分 action */
    }
  };
  safeSet("play", () => {
    if (!songAudio.src) toggleSongPlay();
    else startPlayback();
  });
  safeSet("pause", () => pausePlayback());
  safeSet("previoustrack", () => {
    stepQueueTrack(-1);
  });
  safeSet("nexttrack", () => {
    stepQueueTrack(1);
  });
  safeSet("seekbackward", (details) => {
    const offset = details.seekOffset ?? 5;
    songAudio.currentTime = Math.max(0, songAudio.currentTime - offset);
    syncBarProgress();
  });
  safeSet("seekforward", (details) => {
    const offset = details.seekOffset ?? 5;
    const dur = barDuration();
    songAudio.currentTime = Math.min(dur || songAudio.currentTime + offset, songAudio.currentTime + offset);
    syncBarProgress();
  });
  safeSet("seekto", (details) => {
    if (typeof details.seekTime === "number" && Number.isFinite(details.seekTime)) {
      const dur = barDuration();
      songAudio.currentTime = Math.max(0, dur ? Math.min(dur, details.seekTime) : details.seekTime);
      syncBarProgress();
    }
  });
}

function syncMediaSession() {
  if (!("mediaSession" in navigator)) return;
  bindMediaSessionHandlers();
  const track = nowSong ?? queue[queueCursor];
  if (track && typeof MediaMetadata !== "undefined") {
    const rawCover = covers.get(track.id) ?? track.cover;
    const art240 = thumbUrl(rawCover, 240);
    const art512 = thumbUrl(rawCover, 512);
    const artwork: MediaImage[] = [];
    if (art240) artwork.push({ src: art240, sizes: "240x240", type: "image/jpeg" });
    if (art512) artwork.push({ src: art512, sizes: "512x512", type: "image/jpeg" });
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.name,
        artist: track.artist || "未知歌手",
        album: track.album || "AUREEL",
        artwork,
      });
    } catch {
      /* ignore */
    }
  }
  try {
    navigator.mediaSession.playbackState = !songAudio.src ? "none" : songAudio.paused ? "paused" : "playing";
  } catch {
    /* ignore */
  }
}

/* ---- 睡眠定时器浮层引用 ---- */
let sleepMenu: HTMLDivElement | null = null;
let sleepMenuAnchor: HTMLElement | null = null;

function syncSleepBadge() {
  const btn = document.getElementById("pb-sleep");
  const badge = document.getElementById("pb-sleep-badge");
  if (btn && badge) {
    if (sleepAfterTrack) {
      btn.hidden = false;
      btn.classList.add("on");
      badge.hidden = false;
      badge.textContent = "1首";
      btn.title = "睡眠定时：播完本首停止";
    } else if (sleepEndAt > Date.now()) {
      const mins = Math.max(1, Math.ceil((sleepEndAt - Date.now()) / 60000));
      btn.hidden = false;
      btn.classList.add("on");
      badge.hidden = false;
      badge.textContent = `${mins}m`;
      btn.title = `睡眠定时：约 ${mins} 分钟后停止`;
    } else {
      btn.hidden = true;
      btn.classList.remove("on");
      badge.hidden = true;
      badge.textContent = "";
      btn.title = "睡眠定时";
    }
  }
  syncQuickPanel();
}

function clearSleepTimer(announce = true) {
  window.clearTimeout(sleepTimerId);
  window.clearInterval(sleepBadgeInterval);
  sleepTimerId = undefined;
  sleepBadgeInterval = undefined;
  sleepEndAt = 0;
  sleepAfterTrack = false;
  activeSleepChoice = 0;
  syncSleepBadge();
  if (announce) notify("已关闭睡眠定时");
}

function setSleepTimer(option: "off" | "after-track" | 15 | 30 | 60) {
  clearSleepTimer(false);
  if (option === "off") {
    notify("已关闭睡眠定时");
    return;
  }
  if (option === "after-track") {
    sleepAfterTrack = true;
    syncSleepBadge();
    notify("睡眠定时：播完本首后停止");
    return;
  }
  activeSleepChoice = option;
  sleepEndAt = Date.now() + option * 60_000;
  sleepTimerId = window.setTimeout(() => {
    clearSleepTimer(false);
    pausePlayback();
    notify("睡眠定时已到，已暂停播放");
  }, option * 60_000);
  sleepBadgeInterval = window.setInterval(syncSleepBadge, 15_000);
  syncSleepBadge();
  notify(`睡眠定时：${option} 分钟后暂停播放`);
}

/** 统一弹出菜单平滑退场，切换新菜单时传入 immediate=true 立即移除避免 160ms 双浮层重叠 */
function fadeOutPopup(node: HTMLElement | null, immediate = false) {
  if (!node || !node.isConnected) return;
  if (immediate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    node.remove();
    return;
  }
  node.classList.add("is-closing");
  window.setTimeout(() => node.remove(), 160);
}

type BarPopoverId = "quality" | "lyrics" | "loop" | "sleep" | "volume" | "acoustic";
const acousticPopover = createAcousticPopover({
  onBeforeOpen: () => {
    closeAllBarPopovers({ except: "acoustic", immediate: true });
    if (accountHub.isOpen) accountHub.close();
    if (modal) closeModal();
  },
  onTickSound: () => audio.play("ui-tick"),
  onNotify: (msg) => notify(msg),
});
onAcousticSettingsChange((s) => {
  const acBtn = document.getElementById("pb-acoustic");
  if (acBtn) acBtn.classList.toggle("is-tone-active", isAcousticToneModified(s));
});
let volumePopoverOpen = false;
let volumeAutoCloseCleanup: (() => void) | null = null;

function closeVolumePopover(immediate = false) {
  const volGroup = document.querySelector<HTMLElement>("#player-bar .pb-vol");
  volumePopoverOpen = false;
  if (volumeAutoCloseCleanup) {
    volumeAutoCloseCleanup();
    volumeAutoCloseCleanup = null;
  }
  window.removeEventListener("pointerdown", onVolumeOutside, true);
  window.removeEventListener("keydown", onVolumeEscape, true);
  if (!volGroup) return;
  if (immediate) {
    volGroup.classList.add("is-instant-close");
    volGroup.classList.remove("is-open");
    requestAnimationFrame(() => volGroup.classList.remove("is-instant-close"));
  } else {
    volGroup.classList.remove("is-open");
  }
}

function onVolumeOutside(event: PointerEvent) {
  if (!volumePopoverOpen) return;
  const target = event.target as HTMLElement | null;
  if (target && target.closest(".pb-vol")) return;
  closeVolumePopover(false);
}

function onVolumeEscape(event: KeyboardEvent) {
  if (event.key !== "Escape" || !volumePopoverOpen) return;
  event.stopPropagation();
  closeVolumePopover(false);
}

function openVolumePopover(anchor: HTMLElement) {
  const volGroup = anchor.closest<HTMLElement>(".pb-vol") ?? document.querySelector<HTMLElement>("#player-bar .pb-vol");
  const pop = volGroup?.querySelector<HTMLElement>(".pb-vol-pop");
  if (!volGroup || !pop) return;
  if (volumePopoverOpen) return;
  closeAllBarPopovers({ except: "volume", immediate: true });
  volumePopoverOpen = true;
  volGroup.classList.remove("is-instant-close");
  volGroup.classList.add("is-open");

  let closeTimer = 0;
  const stop = () => window.clearTimeout(closeTimer);
  const inRect = (rect: DOMRect, x: number, y: number, pad = 12) =>
    x >= rect.left - pad && x <= rect.right + pad && y >= rect.top - pad && y <= rect.bottom + pad;
  const onMove = (ev: PointerEvent) => {
    if (ev.pointerType !== "mouse" || !volumePopoverOpen) return;
    if (volGroup.querySelector(".pb-volume.dragging")) {
      stop();
      return;
    }
    const aRect = volGroup.getBoundingClientRect();
    const mRect = pop.getBoundingClientRect();
    const x = ev.clientX;
    const y = ev.clientY;
    const bL = Math.min(aRect.left, mRect.left) - 12;
    const bR = Math.max(aRect.right, mRect.right) + 12;
    const bT = Math.min(mRect.bottom, aRect.top) - 8;
    const bB = Math.max(mRect.bottom, aRect.top) + 8;
    const inBridge = x >= bL && x <= bR && y >= bT && y <= bB;
    if (inRect(aRect, x, y) || inRect(mRect, x, y) || inBridge) {
      stop();
      return;
    }
    stop();
    closeTimer = window.setTimeout(() => {
      if (volumePopoverOpen && !volGroup.querySelector(".pb-volume.dragging")) {
        closeVolumePopover(false);
      }
    }, 240);
  };
  const onDocLeave = () => {
    if (!volumePopoverOpen || volGroup.querySelector(".pb-volume.dragging")) return;
    stop();
    closeTimer = window.setTimeout(() => closeVolumePopover(false), 240);
  };
  document.addEventListener("pointermove", onMove, true);
  document.documentElement.addEventListener("pointerleave", onDocLeave);
  volumeAutoCloseCleanup = () => {
    stop();
    document.removeEventListener("pointermove", onMove, true);
    document.documentElement.removeEventListener("pointerleave", onDocLeave);
  };
  window.addEventListener("pointerdown", onVolumeOutside, true);
  window.addEventListener("keydown", onVolumeEscape, true);
}

/** 单中心互斥清理：打开任一播放栏小浮层前立即移除上一个，彻底消除重叠残影 */
function closeAllBarPopovers(opts?: { except?: BarPopoverId; immediate?: boolean }) {
  hideWalnutTooltip();
  const except = opts?.except;
  const imm = Boolean(opts?.immediate);
  if (except !== "quality" && qualityMenu) closeQualityMenu(imm);
  if (except !== "lyrics" && lyricsMenu) closeLyricsMenu(imm);
  if (except !== "loop" && loopMenu) closeLoopMenu(imm);
  if (except !== "sleep" && sleepMenu) closeSleepMenu(imm);
  if (except !== "volume" && volumePopoverOpen) closeVolumePopover(imm);
  if (except !== "acoustic" && acousticPopover.isOpen) acousticPopover.close(imm);
  if (playlistsMenu) closePlaylistsMenu();
}

function hasAnyBarPopoverOpen(): boolean {
  return Boolean(qualityMenu || lyricsMenu || loopMenu || sleepMenu || volumePopoverOpen || acousticPopover.isOpen);
}

/** 统一关闭除指定类别外的所有浮层（确保大弹窗互斥、不叠罗汉） */
function dismissOverlays(except?: "modal" | "account" | "menus" | "discover" | "artist" | "local") {
  if (except !== "menus") {
    closeAllBarPopovers({ immediate: false });
  }
  if (except !== "account" && accountHub.isOpen) {
    accountHub.close();
  }
  if (except !== "discover" && discoverGallery.isOpen) {
    discoverGallery.close();
  }
  if (except !== "discover" && except !== "modal" && discoverHubRef?.isOpen) {
    clearDetailDiscoverTimers();
    discoverHubRef.close({ silent: true });
  }
  if (except !== "local" && except !== "modal" && isLocalVaultOpen()) {
    closeLocalVault(true);
  }
  if (except !== "artist" && artistViewRef?.isOpen) {
    artistViewRef.close({ silent: true });
  }
  if (commentDrawer.isOpen) {
    commentDrawer.close();
  }
  if (except !== "modal" && modal) {
    closeModal();
  }
}

function closeSleepMenu(immediate = false) {
  const prevAnchor = sleepMenuAnchor;
  fadeOutPopup(sleepMenu, immediate);
  sleepMenu = null;
  sleepMenuAnchor = null;
  if (prevAnchor && document.activeElement === prevAnchor) prevAnchor.blur();
  window.removeEventListener("pointerdown", onSleepOutside, true);
  window.removeEventListener("keydown", onSleepEscape, true);
}

function onSleepOutside(event: PointerEvent) {
  if (!sleepMenu) return;
  const target = event.target as HTMLElement | null;
  if (target && (sleepMenu.contains(target) || target.closest('[data-action="bar-sleep"]'))) return;
  closeSleepMenu();
}

function onSleepEscape(event: KeyboardEvent) {
  if (event.key !== "Escape" || !sleepMenu) return;
  event.stopPropagation();
  closeSleepMenu();
}

let lyricsMenu: HTMLDivElement | null = null;
let lyricsMenuAnchor: HTMLElement | null = null;

function positionLyricsMenu(anchor: HTMLElement) {
  if (!lyricsMenu) return;
  const rect = anchor.getBoundingClientRect();
  const barRect = anchor.closest<HTMLElement>("#player-bar")?.getBoundingClientRect();
  const topEdge = barRect ? Math.min(rect.top, barRect.top) : rect.top;
  const centered = rect.left + rect.width / 2 - lyricsMenu.offsetWidth / 2;
  lyricsMenu.style.left = `${Math.max(16, Math.min(window.innerWidth - lyricsMenu.offsetWidth - 16, centered))}px`;
  lyricsMenu.style.top = "auto";
  lyricsMenu.style.bottom = `${Math.max(16, Math.round(window.innerHeight - topEdge + 12))}px`;
}

function closeLyricsMenu(immediate = false) {
  const prevAnchor = lyricsMenuAnchor;
  fadeOutPopup(lyricsMenu, immediate);
  lyricsMenu = null;
  lyricsMenuAnchor = null;
  if (prevAnchor && document.activeElement === prevAnchor) prevAnchor.blur();
  window.removeEventListener("pointerdown", onLyricsOutside, true);
  window.removeEventListener("keydown", onLyricsEscape, true);
}

function onLyricsOutside(event: PointerEvent) {
  const target = event.target as HTMLElement | null;
  if (!lyricsMenu || !target) return;
  if (lyricsMenu.contains(target) || target.closest("#pb-desktop-lyrics")) return;
  closeLyricsMenu();
}

function onLyricsEscape(event: KeyboardEvent) {
  if (event.key !== "Escape" || !lyricsMenu) return;
  event.stopPropagation();
  closeLyricsMenu();
}

function renderLyricsMenu() {
  if (!lyricsMenu) return;
  const barOn = immersiveLyrics.barLyricsEnabled;
  const deskOn = desktopLyricsOpen;
  lyricsMenu.innerHTML =
    `<div class="qm-note">歌词显示模式（可同时开启）</div>` +
    `<button type="button" class="lm-row" role="menuitemcheckbox" aria-checked="${String(barOn)}" data-lm-opt="bar">` +
    `<span class="lm-meta"><strong>播放栏歌词</strong><small>默认界面与迷你胶囊显示眉窗歌词</small></span>` +
    `<span class="lm-pill${barOn ? " is-on" : ""}">${barOn ? "开启" : "关闭"}</span>` +
    `</button>` +
    `<button type="button" class="lm-row" role="menuitemcheckbox" aria-checked="${String(deskOn)}" data-lm-opt="desktop">` +
    `<span class="lm-meta"><strong>桌面悬浮歌词</strong><small>独立置顶透明悬浮词条</small></span>` +
    `<span class="lm-pill${deskOn ? " is-on" : ""}">${deskOn ? "开启" : "关闭"}</span>` +
    `</button>` +
    (deskOn && desktopLyricsLocked
      ? `<button type="button" class="lm-row lm-unlock" data-lm-opt="unlock"><span class="lm-meta"><strong>🔓 解除桌面歌词穿透</strong><small>恢复拖动与缩放控制</small></span></button>`
      : "");
}

function openLyricsMenu(anchor: HTMLElement) {
  if (lyricsMenu) {
    const hoverAt = Number(lyricsMenu.dataset.hoverOpenedAt || 0);
    if (!hoverOpening && lyricsMenuAnchor === anchor && hoverAt > 0 && performance.now() - hoverAt < 500) {
      delete lyricsMenu.dataset.hoverOpenedAt;
      return;
    }
    closeLyricsMenu();
    return;
  }
  closeAllBarPopovers({ except: "lyrics", immediate: true });
  if (accountHub.isOpen) accountHub.close();
  const menu = document.createElement("div");
  menu.className = "lyrics-menu";
  menu.setAttribute("role", "menu");
  document.body.append(menu);
  if (hoverOpening) menu.dataset.hoverOpenedAt = String(performance.now());
  bindMenuAutoClose(menu, anchor, () => closeLyricsMenu(false));
  lyricsMenu = menu;
  lyricsMenuAnchor = anchor;
  renderLyricsMenu();
  positionLyricsMenu(anchor);
  menu.addEventListener("click", (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-lm-opt]");
    if (!btn) return;
    const opt = btn.dataset.lmOpt;
    audio.play("ui-tick");
    if (opt === "bar") {
      toggleBarLyricsMode();
    } else if (opt === "desktop") {
      void toggleDesktopLyrics().then(() => {
        if (lyricsMenu) renderLyricsMenu();
      });
    } else if (opt === "unlock") {
      unlockDesktopLyrics();
      if (lyricsMenu) renderLyricsMenu();
    }
  });
  window.addEventListener("pointerdown", onLyricsOutside, true);
  window.addEventListener("keydown", onLyricsEscape, true);
}

function openSleepMenu(anchor: HTMLElement) {
  if (sleepMenu) {
    const hoverAt = Number(sleepMenu.dataset.hoverOpenedAt || 0);
    if (!hoverOpening && sleepMenuAnchor === anchor && hoverAt > 0 && performance.now() - hoverAt < 500) {
      delete sleepMenu.dataset.hoverOpenedAt;
      return;
    }
    closeSleepMenu();
    return;
  }
  closeAllBarPopovers({ except: "sleep", immediate: true });
  if (accountHub.isOpen) accountHub.close();
  const activeKey = sleepAfterTrack ? "after-track" : sleepEndAt > Date.now() ? "timed" : "off";
  const remainMins = sleepEndAt > Date.now() ? Math.max(1, Math.ceil((sleepEndAt - Date.now()) / 60000)) : 0;
  const items: Array<{ key: string; label: string; hint: string; checked: boolean }> = [
    { key: "off", label: "关闭定时", hint: activeKey === "timed" ? `剩余 ${remainMins} 分钟` : "", checked: activeKey === "off" },
    { key: "15", label: "15 分钟后停止", hint: "", checked: false },
    { key: "30", label: "30 分钟后停止", hint: "", checked: false },
    { key: "60", label: "60 分钟后停止", hint: "", checked: false },
    { key: "after-track", label: "播完本首停止", hint: "当前曲目结束", checked: activeKey === "after-track" },
  ];
  const menu = document.createElement("div");
  menu.className = "quality-menu sleep-menu";
  menu.setAttribute("role", "menu");
  menu.innerHTML = items
    .map(
      (item) =>
        `<button type="button" role="menuitemradio" aria-checked="${item.checked}" data-sleep-opt="${item.key}">` +
        `<span class="qm-label">${item.label}</span>` +
        (item.hint ? `<span class="qm-hint">${item.hint}</span>` : "") +
        `</button>`,
    )
    .join("");
  document.body.append(menu);
  if (hoverOpening) menu.dataset.hoverOpenedAt = String(performance.now());
  bindMenuAutoClose(menu, anchor, () => closeSleepMenu(false));
  const rect = anchor.getBoundingClientRect();
  const barRect = anchor.closest<HTMLElement>("#player-bar")?.getBoundingClientRect();
  const topEdge = barRect ? Math.min(rect.top, barRect.top) : rect.top;
  const centered = rect.left + rect.width / 2 - menu.offsetWidth / 2;
  menu.style.left = `${Math.max(16, Math.min(window.innerWidth - menu.offsetWidth - 16, centered))}px`;
  menu.style.top = `${Math.max(16, topEdge - menu.offsetHeight - 10)}px`;
  sleepMenu = menu;
  sleepMenuAnchor = anchor;
  menu.addEventListener("click", (event) => {
    const btn = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-sleep-opt]");
    if (!btn) return;
    const opt = btn.dataset.sleepOpt;
    if (opt === "off" || opt === "after-track") setSleepTimer(opt);
    else if (opt === "15" || opt === "30" || opt === "60") setSleepTimer(Number(opt) as 15 | 30 | 60);
    closeSleepMenu();
  });
  window.addEventListener("pointerdown", onSleepOutside, true);
  window.addEventListener("keydown", onSleepEscape, true);
}

/* ---- 我的歌单下拉菜单（登录账号创建与收藏的歌单，带本地持久化 SWR 秒开） ---- */
const LS_USER_PLAYLISTS = "walnut_user_playlists_v1";
let playlistsMenu: HTMLDivElement | null = null;
let playlistsMenuAnchor: HTMLElement | null = null;
let cachedUserPlaylists: UserPlaylist[] | null = (() => {
  try {
    if (!localStorage.getItem("cookie")) return null;
    const raw = localStorage.getItem(LS_USER_PLAYLISTS);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length ? (parsed as UserPlaylist[]) : null;
  } catch {
    return null;
  }
})();
let playlistsFreshAt = 0;
let activePlaylistId: number | null = null;

function persistUserPlaylists(list: UserPlaylist[]) {
  try {
    localStorage.setItem(LS_USER_PLAYLISTS, JSON.stringify(list.slice(0, 40)));
  } catch {
    /* ignore */
  }
}
const playlistTracksCache = new Map<number, { tracks: Track[]; savedAt: number }>();
const playlistTracksInflight = new Map<number, Promise<Track[]>>();
const PLAYLIST_CACHE_TTL_MS = 5 * 60 * 1000;

async function getPlaylistTracksCached(plId: number, force = false): Promise<Track[]> {
  const hit = playlistTracksCache.get(plId);
  if (!force && hit && Date.now() - hit.savedAt < PLAYLIST_CACHE_TTL_MS && hit.tracks.length) {
    return hit.tracks;
  }
  const inflight = playlistTracksInflight.get(plId);
  if (!force && inflight) return inflight;
  const task = fetchPlaylistTracks(plId, 0)
    .then((tracks) => {
      if (tracks.length) {
        playlistTracksCache.set(plId, { tracks, savedAt: Date.now() });
        warmCoverImages(tracks, 16);
      }
      return tracks;
    })
    .finally(() => {
      playlistTracksInflight.delete(plId);
    });
  playlistTracksInflight.set(plId, task);
  return task;
}

function closePlaylistsMenu() {
  const prevAnchor = playlistsMenuAnchor;
  fadeOutPopup(playlistsMenu);
  playlistsMenu = null;
  playlistsMenuAnchor = null;
  if (prevAnchor) prevAnchor.setAttribute("aria-expanded", "false");
  window.removeEventListener("pointerdown", onPlaylistsOutside, true);
  window.removeEventListener("keydown", onPlaylistsEscape, true);
}

function onPlaylistsOutside(event: PointerEvent) {
  if (!playlistsMenu) return;
  const target = event.target as HTMLElement | null;
  if (target && (playlistsMenu.contains(target) || target.closest('[data-action="my-playlists"]'))) return;
  closePlaylistsMenu();
}

function onPlaylistsEscape(event: KeyboardEvent) {
  if (event.key !== "Escape" || !playlistsMenu) return;
  event.stopPropagation();
  closePlaylistsMenu();
}

async function openPlaylistsMenu(anchor: HTMLElement) {
  if (playlistsMenu) {
    closePlaylistsMenu();
    return;
  }
  if (accountHub.isOpen) accountHub.close();
  const plat = activePrimaryPlatform();
  if (plat === "kugou" || plat === "qq" || plat === "spotify") {
    const platMeta = PLATFORM_META[plat];
    if ((plat === "kugou" || plat === "spotify") && !isPlatformLoggedIn(plat)) {
      notify(`请先在音源与账号枢纽登录${platMeta.name}`);
      accountHub.open(plat);
      return;
    }
    if (qualityMenu) closeQualityMenu();
    if (loopMenu) closeLoopMenu();
    if (sleepMenu) closeSleepMenu();
    const menu = document.createElement("div");
    menu.className = "playlist-menu";
    menu.setAttribute("role", "menu");
    menu.innerHTML =
      `<div class="playlist-menu-head"><span>${platMeta.shortName}歌单</span><button type="button" class="spotlight-chip-btn" data-pl-refresh>↻ 刷新</button></div>` +
      `<div class="playlist-menu-list"><div class="qm-note">正在加载${platMeta.shortName}歌单…</div></div>`;
    document.body.append(menu);
    const rect = anchor.getBoundingClientRect();
    menu.style.left = `${Math.max(16, Math.min(window.innerWidth - 332, rect.left))}px`;
    menu.style.top = `${Math.round(rect.bottom + 12)}px`;
    playlistsMenu = menu;
    playlistsMenuAnchor = anchor;
    anchor.setAttribute("aria-expanded", "true");
    window.addEventListener("pointerdown", onPlaylistsOutside, true);
    window.addEventListener("keydown", onPlaylistsEscape, true);

    const loadAltLists = async () => {
      const host = menu.querySelector<HTMLElement>(".playlist-menu-list");
      let items: Array<{
        id: string;
        listid?: string;
        dirid?: number;
        owned?: boolean;
        isLikedList?: boolean;
        name: string;
        cover?: string;
        sub: string;
      }> = [];
      if (plat === "kugou") {
        const pls = await kugouFetchUserPlaylists();
        items = pls.map((p) => ({
          id: p.globalCollectionId,
          listid: p.listid,
          owned: p.owned,
          isLikedList: p.isLikedList,
          name: p.name,
          cover: p.cover || getCachedPlaylistCover("kugou", p.listid || p.globalCollectionId),
          sub: `${p.count} 首 · 酷狗`,
        }));
      } else if (plat === "qq") {
        const pls = await qqFetchUserPlaylists();
        items = pls.map((p) => ({
          id: p.id,
          dirid: p.dirid,
          owned: p.owned,
          isLikedList: p.isLikedList,
          name: p.name,
          cover: p.cover,
          sub: p.count ? `${p.count} 首 · ${p.subtitle || "QQ 音乐"}` : p.subtitle || "QQ 音乐",
        }));
      } else {
        const pls = await spotifyFetchUserPlaylists();
        items = pls.map((p) => ({
          id: p.id,
          owned: p.owned,
          name: p.name,
          cover: p.cover,
          sub: p.count ? `${p.count} 首 · ${p.subtitle || "Spotify"}` : p.subtitle || "Spotify",
        }));
      }
      if (!host || playlistsMenu !== menu) return;
      if (!items.length) {
        host.innerHTML = `<div class="qm-note">暂无${platMeta.shortName}歌单</div>`;
        return;
      }
      host.innerHTML = items
        .map(
          (pl) =>
            `<button type="button" class="playlist-menu-item" data-alt-pl-id="${escapeHtml(pl.id)}"${pl.listid ? ` data-alt-listid="${escapeHtml(pl.listid)}"` : ""}${pl.dirid ? ` data-alt-dirid="${pl.dirid}"` : ""}${pl.owned ? ' data-alt-owned="1"' : ""}${pl.isLikedList ? ' data-alt-liked="1"' : ""} data-pl-name="${escapeHtml(pl.name)}"${rowAccentAttrs(pl.cover)}>` +
            `<span class="playlist-menu-cover">${pl.cover ? `<img src="${escapeHtml(pl.cover)}" alt="" loading="lazy" decoding="async" />` : "♪"}</span>` +
            `<span class="playlist-menu-meta"><strong>${escapeHtml(pl.name)}</strong><span>${escapeHtml(pl.sub)}</span></span>` +
            `</button>`,
        )
        .join("");
      hydrateRowCoverAccents(host);
    };
    void loadAltLists();
    menu.addEventListener("click", async (ev) => {
      const target = ev.target as HTMLElement | null;
      if (target?.closest("[data-pl-refresh]")) {
        void loadAltLists();
        return;
      }
      const btn = target?.closest<HTMLElement>("[data-alt-pl-id]");
      if (!btn) return;
      const pid = btn.dataset.altPlId || "";
      const listid = btn.dataset.altListid || "";
      const dirid = Number(btn.dataset.altDirid || 0) || undefined;
      const owned = btn.dataset.altOwned === "1";
      const isLikedList = btn.dataset.altLiked === "1";
      const name = btn.dataset.plName || `${platMeta.shortName}歌单`;
      closePlaylistsMenu();
      const tracks =
        plat === "kugou"
          ? await kugouFetchCloudPlaylistTracks(listid, pid)
          : plat === "qq"
            ? await qqFetchPlaylistTracks(pid)
            : await spotifyFetchPlaylistTracks(pid, 250);
      if (!tracks.length) {
        notify(`「${name}」没有可播放的曲目`);
        return;
      }
      activePlaylistId = null;
      activePlaylistCtx = {
        platform: plat,
        id: pid,
        listid: listid || undefined,
        dirid,
        name,
        owned,
        isLikedList,
      };
      setQueue(
        tracks.map((t) => ({
          id: t.id,
          name: t.name,
          artist: t.artist,
          album: t.album,
          cover: t.cover,
          duration: t.duration,
          fee: "fee" in t ? (t.fee as number | undefined) : undefined,
        })),
        0,
        "playlist",
      );
      select(0);
      notify(`${platMeta.shortName}歌单「${name}」· ${tracks.length} 首`);
    });
    return;
  }
  if (!localStorage.getItem("cookie")) {
    notify("请先扫码登录网易云以查看我的歌单");
    void openLoginCard();
    return;
  }
  if (qualityMenu) closeQualityMenu();
  if (loopMenu) closeLoopMenu();
  if (sleepMenu) closeSleepMenu();
  const menu = document.createElement("div");
  menu.className = "playlist-menu";
  menu.setAttribute("role", "menu");
  menu.innerHTML =
    `<div class="playlist-menu-head"><span>我的歌单</span><button type="button" class="spotlight-chip-btn" data-pl-refresh>↻ 刷新</button></div>` +
    `<div class="playlist-menu-list"><div class="qm-note">正在加载你的歌单…</div></div>`;
  document.body.append(menu);
  const rect = anchor.getBoundingClientRect();
  menu.style.left = `${Math.max(16, Math.min(window.innerWidth - 332, rect.left))}px`;
  menu.style.top = `${Math.round(rect.bottom + 12)}px`;
  playlistsMenu = menu;
  playlistsMenuAnchor = anchor;
  anchor.setAttribute("aria-expanded", "true");
  window.addEventListener("pointerdown", onPlaylistsOutside, true);
  window.addEventListener("keydown", onPlaylistsEscape, true);

  const renderList = (list: UserPlaylist[]) => {
    const host = menu.querySelector<HTMLElement>(".playlist-menu-list");
    if (!host) return;
    if (!list.length) {
      host.innerHTML = `<div class="qm-note">暂无可用歌单</div>`;
      return;
    }
    host.innerHTML = list
      .map((pl) => {
        const pic = thumbUrl(pl.cover, 96);
        const tag = pl.subscribed ? "收藏" : "自建";
        return (
          `<button type="button" class="playlist-menu-item${pl.id === activePlaylistId && queueSource === "playlist" ? " active" : ""}" data-pl-id="${pl.id}" data-pl-name="${escapeHtml(pl.name)}"${rowAccentAttrs(pic)}>` +
          `<span class="playlist-menu-cover">${pic ? `<img src="${escapeHtml(pic)}" alt="" loading="lazy" decoding="async" />` : "♪"}</span>` +
          `<span class="playlist-menu-meta"><strong>${escapeHtml(pl.name)}</strong><span>${pl.trackCount} 首 · ${tag}</span></span>` +
          `</button>`
        );
      })
      .join("");
    hydrateRowCoverAccents(host);
  };

  const loadList = async (force = false) => {
    if (!force && cachedUserPlaylists && cachedUserPlaylists.length) {
      renderList(cachedUserPlaylists);
      // 超过 3 分钟后台静默刷新，绝不遮挡已瞬时呈现的歌单列表
      if (Date.now() - playlistsFreshAt > 3 * 60 * 1000) {
        void (async () => {
          try {
            const uid = await currentUserId();
            if (!uid) return;
            const fresh = await fetchUserPlaylists(uid, 40);
            if (fresh.length) {
              cachedUserPlaylists = fresh;
              playlistsFreshAt = Date.now();
              persistUserPlaylists(fresh);
              warmImageUrls(fresh.map((pl) => pl.cover), 96, 30);
              if (playlistsMenu === menu) renderList(fresh);
            }
          } catch {
            /* ignore */
          }
        })();
      }
      return;
    }
    const host = menu.querySelector<HTMLElement>(".playlist-menu-list");
    if (host) host.innerHTML = `<div class="qm-note">正在加载你的歌单…</div>`;
    try {
      const uid = await currentUserId();
      if (!uid) throw new Error("未获取到账号信息");
      const list = await fetchUserPlaylists(uid, 40);
      cachedUserPlaylists = list;
      playlistsFreshAt = Date.now();
      persistUserPlaylists(list);
      warmImageUrls(list.map((pl) => pl.cover), 96, 30);
      if (playlistsMenu === menu) renderList(list);
    } catch {
      if (host) host.innerHTML = `<div class="qm-note">歌单加载失败，请确认登录态或 3011 服务</div>`;
    }
  };

  menu.addEventListener("pointerover", (event) => {
    const item = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-pl-id]");
    if (!item) return;
    const plId = Number(item.dataset.plId);
    if (!plId || playlistTracksCache.has(plId) || playlistTracksInflight.has(plId)) return;
    void getPlaylistTracksCached(plId).catch(() => {});
  });

  menu.addEventListener("click", (event) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("[data-pl-refresh]")) {
      playlistTracksCache.clear();
      void loadList(true);
      return;
    }
    const item = target?.closest<HTMLElement>("[data-pl-id]");
    if (!item) return;
    const plId = Number(item.dataset.plId);
    const plName = item.dataset.plName ?? "歌单";
    closePlaylistsMenu();
    void (async () => {
      const hit = playlistTracksCache.get(plId);
      if (!hit) notify(`正在载入歌单「${plName}」…`);
      try {
        const tracks = await getPlaylistTracksCached(plId);
        if (!tracks.length) {
          notify(`歌单「${plName}」里还没有歌曲`);
          return;
        }
        const plInfo = cachedUserPlaylists?.find((p) => p.id === plId);
        const plIdx = cachedUserPlaylists?.findIndex((p) => p.id === plId) ?? -1;
        activePlaylistId = plId;
        queuePlaylistId = plId;
        activePlaylistCtx = {
          platform: "netease",
          id: String(plId),
          numericId: plId,
          name: plName,
          owned: plInfo ? !plInfo.subscribed : false,
          isLikedList: Boolean(plInfo && !plInfo.subscribed && (plIdx === 0 || /喜欢的音乐/.test(plName))),
        };
        setQueue(tracks, 0, "playlist");
        select(0);
        void fillCoversForQueue();
        notify(`已载入「${plName}」 · ${tracks.length} 首`);
      } catch {
        notify(`载入歌单「${plName}」失败`);
      }
    })();
  });

  void loadList(false);
}

/* ---- 音质菜单：只列出这首歌真实可用的档位（探测一次，按歌曲缓存） ---- */
let qualityMenu: HTMLDivElement | null = null;
let qualityMenuAnchor: HTMLElement | null = null;
/** songId → 每个档位的实测结果 */
const qualitySupport = new Map<number, Map<QualityLevel, QualityProbe>>();
const qualityProbing = new Set<number>();
/** songId → 服务端给这首歌的最高可播档位（来自 /song/detail，整屏一次拿完） */
const songMaxLevel = new Map<number, { max: string; playable: string }>();

/** 队列或主音源变化时，按当前平台批量预取本屏歌曲的真实可选音质（四平台分流，互不串台） */
async function prefetchSongLevels() {
  const windowTracks = queue.slice(queueWindow, queueWindow + QUEUE_WINDOW);
  if (nowSong?.id && !windowTracks.some((t) => t.id === nowSong!.id)) {
    windowTracks.unshift(nowSong);
  }
  if (!windowTracks.length) return;

  const neMissing = windowTracks
    .filter((t) => t.id > 0 && !songMaxLevel.has(t.id))
    .map((t) => t.id);
  const qqMissing = windowTracks.filter(
    (t) => platformOfTrackId(t.id) === "qq" && !isAltTrackQualityProbed("qq", t.id),
  );
  const kgMissing = windowTracks.filter(
    (t) => platformOfTrackId(t.id) === "kugou" && !isAltTrackQualityProbed("kugou", t.id),
  );

  const jobs: Array<Promise<void>> = [];
  if (neMissing.length) {
    jobs.push(
      fetchSongMaxLevels(neMissing).then((levels) => {
        if (!levels.size) return;
        for (const [id, info] of levels) songMaxLevel.set(id, info);
        applyAutoQuality();
        if (qualityMenu) renderQualityMenu();
      }),
    );
  }
  if (qqMissing.length) {
    jobs.push(
      prefetchQqTrackQualities(qqMissing).then((updated) => {
        if (!updated) return;
        syncPlayerBar();
        applyCalloutBadge();
        renderQueuePanel(true);
        if (qualityMenu) renderQualityMenu();
      }),
    );
  }
  if (kgMissing.length) {
    jobs.push(
      prefetchKugouTrackQualities(kgMissing).then((updated) => {
        if (!updated) return;
        syncPlayerBar();
        applyCalloutBadge();
        renderQueuePanel(true);
        if (qualityMenu) renderQualityMenu();
      }),
    );
  }
  await Promise.allSettled(jobs);
}

/**
 * 自动音质：这首歌「账号真正能播的最高档」是多少就用哪一档。
 * 数据来自 /song/detail 的 max / playable（整屏一次拿完），不额外发请求。
 * 用户手动挑过某一档后就不再自动覆盖（isQualityAuto() 变 false）。
 */
/** 自动音质会选哪一档（按歌曲元数据 + 账号等级算），没有元数据时返回 null */
function autoQualityIndexFor(songId: number | null): number | null {
  if (!songId) return null;
  const meta = songMaxLevel.get(songId);
  if (!meta) return null;
  const target = meta.playable || meta.max;
  let index = QUALITY_LEVELS.findIndex((option) => option.key === target);
  if (index < 0) return null;
  // 服务端给的 max 可能高于账号权限（非会员也会说“可播超清母带”），
  // 所以再按账号等级往下退到第一档真的能用的
  if (accountTier !== "unknown") {
    while (index > 0) {
      const option = QUALITY_LEVELS[index];
      const blocked =
        option.vip === "SVIP" ? accountTier !== "svip" : option.vip === "VIP" ? accountTier === "none" : false;
      if (!blocked) break;
      index -= 1;
    }
  }
  return index;
}

/** 仅在账号权限明确低于用户手动锁定的网易云音质时，优雅退回「自动 · 最高可用」（绝不锁死到低档，也绝不因单曲元数据篡改偏好） */
function clampNeteaseQualityForTier(): boolean {
  if (accountTier === "unknown" || accountTier === "svip") return false;
  const pref = getNeteaseQualityPref();
  if (pref === "auto") return false;
  const option = QUALITY_LEVELS.find((o) => o.key === pref);
  if (!option) return false;
  const blocked =
    option.vip === "SVIP" ? true : option.vip === "VIP" ? accountTier === "none" : false;
  if (!blocked) return false;
  setNeteaseQualityPref("auto");
  return true;
}

function refreshAltTierViews() {
  syncPlayerBar();
  applyCalloutBadge();
  renderQueuePanel(true);
  if (mode === "detail") renderDetail(false);
  if (qualityMenu) renderQualityMenu();
  discoverHubRef?.refreshPlayingState();
  refreshLoginButtonVipOnly();
  accountHub.refreshState();
}

function applyAutoQuality(_songId = currentQualitySongId()) {
  if (accountTier === "unknown") return;
  const clamped = clampNeteaseQualityForTier();
  syncPlayerBar();
  if (mode === "detail") renderDetail(false);
  if (clamped && qualityMenu) renderQualityMenu();
}
/** 账号会员等级：用于歌曲列表 VIP 标记与网易云音质权限钳制 */
let accountTier: AccountTier = "unknown";

/** 网易云运行时试听实测兜底：已登录未失效但 VIP 曲目被限试听/拒播，立即将过期误判回正为非 VIP 并刷新全站视图 */
function demoteNeteaseAccountTier() {
  if (!localStorage.getItem("cookie") || loadMultiAuth().accounts.netease.sessionExpired) return;
  if (accountTier === "none") return;
  accountTier = "none";
  demoteNeteaseAccountTierCache();
  applyAutoQuality();
  applyCalloutBadge();
  renderQueuePanel(true);
  if (mode === "detail") renderDetail(false);
  if (qualityMenu) renderQualityMenu();
  discoverHubRef?.refreshPlayingState();
  refreshLoginButtonVipOnly();
  accountHub.refreshState();
}

function refreshAccountTier(force = false) {
  void detectAccountTier(force).then((result) => {
    accountTier = result.tier;
    // 等级有了之后立刻钳制无权限的高档音质并刷新全部视图
    applyAutoQuality();
    applyCalloutBadge();
    renderQueuePanel(true);
    if (mode === "detail") renderDetail(false);
    if (qualityMenu) renderQualityMenu();
    discoverHubRef?.refreshPlayingState();
    refreshLoginButtonVipOnly();
    accountHub.refreshState();
  });
}

function currentQualityTrack(plat: MusicPlatform = activeQualityPlatform()): Track | null {
  if (nowSong?.id && platformOfTrackId(nowSong.id) === plat) return nowSong;
  const qTrack = queue[queueCursor];
  if (qTrack?.id && platformOfTrackId(qTrack.id) === plat) return qTrack;
  const selId = songIdOf(records[selected]);
  if (selId && platformOfTrackId(selId) === plat) {
    return queue.find((t) => t.id === selId) ?? null;
  }
  return null;
}

function currentQualitySongId(): number | null {
  const track = currentQualityTrack("netease");
  if (track?.id) return track.id;
  const selId = songIdOf(records[selected]);
  return selId && selId > 0 ? selId : null;
}

async function loadQualitySupport(songId: number) {
  if (qualitySupport.has(songId) || qualityProbing.has(songId)) return;
  qualityProbing.add(songId);
  try {
    const probes = await probeQualityLevels(songId);
    const byKey = new Map<QualityLevel, QualityProbe>();
    for (const probe of probes) byKey.set(probe.key, probe);
    qualitySupport.set(songId, byKey);
  } catch {
    /* 探测失败就不隐藏也不锁，保留全部档位 */
  } finally {
    qualityProbing.delete(songId);
    renderQualityMenu();
  }
}

function activeQualityPlatform(): MusicPlatform {
  const isActivelyPlaying = !songAudio.paused && Boolean(songAudio.src) && Boolean(nowSong?.id);
  if (isActivelyPlaying && nowSong?.id) {
    if (activePlaybackOrigin && activePlaybackOrigin.trackId === nowSong.id) {
      return activePlaybackOrigin.playPlat;
    }
    return platformOfTrackId(nowSong.id);
  }
  // 暂停/未播状态下，若已切换主音源而旧歌仍停在另一平台，音质菜单直接跟随新主音源，杜绝跨平台串台
  const primary = activePrimaryPlatform();
  const song = nowSong ?? queue[queueCursor];
  if (song?.id && platformOfTrackId(song.id) === primary) {
    return primary;
  }
  return primary;
}

/** 判定当前登录账号在指定平台上是否已具备对应音质档位的会员权益 */
function hasQualityTierEntitlement(plat: MusicPlatform, vip?: "VIP" | "SVIP" | "Premium"): boolean {
  if (!vip) return true;
  if (plat === "netease") {
    return vip === "SVIP" ? accountTier === "svip" : accountTier === "vip" || accountTier === "svip";
  }
  const altTier = getCachedAltAccountTier(plat);
  if (plat === "spotify") return altTier === "premium";
  if (plat === "kugou") return altTier === "vip" || altTier === "svip";
  return vip === "SVIP" ? altTier === "svip" : altTier === "vip" || altTier === "svip";
}

/** 四平台统一的音质切换成功提示：账号已具备会员或解锁切换时绝不显示误导性的「需 VIP / 需 SVIP / 需 Premium」 */
function formatQualitySwitchToast(
  plat: MusicPlatform,
  label: string,
  hint: string,
  vip?: "VIP" | "SVIP" | "Premium",
): string {
  const platName = PLATFORM_META[plat].shortName;
  const entitled = hasQualityTierEntitlement(plat, vip);
  const detail = hint ? `（${hint}）` : "";
  if (entitled || !vip) return `${platName}音质：${label}${detail}`;
  return `${platName}音质：${label}${detail}`;
}

function renderQualityMenu() {
  if (!qualityMenu) return;
  const plat = activeQualityPlatform();
  if (plat !== "netease") {
    const song = currentQualityTrack(plat);
    const menuInfo = getAltTrackQualityMenu(plat, song?.id ?? null);
    const liveMatchesSong = Boolean(
      activeTrackQuality && song && activeTrackQuality.trackId === song.id && activeTrackQuality.plat === plat,
    );
    const liveKey = liveMatchesSong ? activeTrackQuality!.actualKey : menuInfo.activeKey;
    const liveDowngraded = Boolean(
      (liveMatchesSong && activeTrackQuality!.downgraded && !activeTrackQuality!.trial) || menuInfo.downgradedFromManual,
    );
    const prefInfo = getPlatformQualityPrefInfo(plat);
    qualityMenu.textContent = "";
    const headRow = document.createElement("div");
    headRow.className = "qm-head";
    const head = document.createElement("div");
    head.className = "qm-note";
    head.textContent = `${PLATFORM_META[plat].shortName}音质`;
    const autoBtn = document.createElement("button");
    autoBtn.type = "button";
    autoBtn.className = `qm-auto-btn${menuInfo.isAuto ? " is-auto" : ""}`;
    autoBtn.textContent = menuInfo.isAuto ? "自动最高" : "恢复最高";
    autoBtn.title = menuInfo.isAuto ? "当前已开启：每首歌自动播放最高可用音质" : "切回每首歌自动播放最高可用音质";
    autoBtn.addEventListener("click", () => {
      if (menuInfo.isAuto) return;
      clearAltPlatformQuality(plat);
      invalidateResolvedAudioCache(plat);
      resetAudioPreloader();
      closeQualityMenu();
      syncPlayerBar();
      void reloadAudioAtQuality();
      notify(`${PLATFORM_META[plat].shortName}音质：已恢复每曲最高可用`);
    });
    headRow.append(head, autoBtn);
    qualityMenu.append(headRow);
    if (liveDowngraded && !prefInfo.isAuto) {
      const sub = document.createElement("div");
      sub.className = "qm-subnote";
      sub.textContent = `偏好「${prefInfo.label}」· 切歌自动恢复`;
      qualityMenu.append(sub);
    }
    for (const entry of menuInfo.entries) {
      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute("role", "menuitemradio");
      const isChecked = Boolean(!entry.locked && liveKey && entry.key === liveKey);
      button.setAttribute("aria-checked", String(isChecked));
      if (entry.locked) {
        button.className = "locked";
        button.setAttribute("aria-disabled", "true");
        button.title = entry.lockReason || "需要会员";
      }
      const hintText = entry.locked ? entry.hint : entry.isHighestPlayable ? "最高可用" : entry.hint;
      button.innerHTML =
        `<span class="qm-label">${entry.label}</span>` +
        `<span class="qm-hint">${hintText}</span>` +
        (entry.vip ? `<span class="qm-vip">${entry.vip}</span>` : "");
      button.addEventListener("click", () => {
        if (entry.locked) {
          notify(entry.lockReason || `${PLATFORM_META[plat].shortName}「${entry.label}」需要会员`);
          return;
        }
        setAltPlatformQuality(plat, entry.key);
        invalidateResolvedAudioCache(plat);
        resetAudioPreloader();
        closeQualityMenu();
        void reloadAudioAtQuality();
        notify(formatQualitySwitchToast(plat, entry.label, entry.hint, entry.vip));
      });
      qualityMenu.append(button);
    }
    if (qualityMenuAnchor) positionQualityMenu(qualityMenuAnchor);
    return;
  }
  const songId = currentQualitySongId();
  const support = songId ? qualitySupport.get(songId) : null;
  // 有整屏元数据时直接用，不必再逐档等检测
  const meta = songId ? songMaxLevel.get(songId) : undefined;
  const maxIndex = meta ? QUALITY_LEVELS.findIndex((option) => option.key === meta.max) : -1;
  const playIndex = meta ? QUALITY_LEVELS.findIndex((option) => option.key === meta.playable) : -1;
  if (songId && qualityProbing.has(songId) && !support) {
    qualityMenu.innerHTML = '<div class="qm-note">正在检测这首歌的音质…</div>';
    if (qualityMenuAnchor) positionQualityMenu(qualityMenuAnchor);
    return;
  }
  clampNeteaseQualityForTier();
  const nePref = getNeteaseQualityPref();
  const isAuto = nePref === "auto";
  const prefInfo = getPlatformQualityPrefInfo("netease");
  const liveMatchesSong = Boolean(
    activeTrackQuality && songId && activeTrackQuality.trackId === songId && activeTrackQuality.plat === "netease",
  );
  const effectiveTargetKey = resolveNeteaseTargetLevel({
    pref: nePref,
    accountTier,
    songMax: meta ?? null,
  });
  const liveKey = liveMatchesSong ? activeTrackQuality!.actualKey : effectiveTargetKey;
  const liveDowngraded = Boolean(
    (liveMatchesSong && activeTrackQuality!.downgraded && !activeTrackQuality!.trial) ||
      (!isAuto && liveKey !== nePref),
  );
  qualityMenu.textContent = "";
  const neHeadRow = document.createElement("div");
  neHeadRow.className = "qm-head";
  const neHead = document.createElement("div");
  neHead.className = "qm-note";
  neHead.textContent = "网易云音质";
  const neAutoBtn = document.createElement("button");
  neAutoBtn.type = "button";
  neAutoBtn.className = `qm-auto-btn${isAuto ? " is-auto" : ""}`;
  neAutoBtn.textContent = isAuto ? "自动最高" : "恢复最高";
  neAutoBtn.title = isAuto ? "当前已开启：每首歌自动播放最高可用音质" : "切回每首歌自动播放最高可用音质";
  neAutoBtn.addEventListener("click", () => {
    if (isAuto) return;
    setNeteaseQualityPref("auto");
    invalidateResolvedAudioCache("netease");
    resetAudioPreloader();
    closeQualityMenu();
    syncPlayerBar();
    renderDetail();
    void reloadAudioAtQuality();
    notify("网易云音质：已恢复每曲最高可用");
  });
  neHeadRow.append(neHead, neAutoBtn);
  qualityMenu.append(neHeadRow);
  if (liveDowngraded && !isAuto) {
    const sub = document.createElement("div");
    sub.className = "qm-subnote";
    sub.textContent = `偏好「${prefInfo.label}」· 切歌自动恢复`;
    qualityMenu.append(sub);
  }
  let renderedCount = 0;
  // 统一四平台音质栏顺序：高音质在顶、低音质（标准）在最下面，同时保持 QUALITY_LEVELS 底层升序索引与会员钳制逻辑零变动
  for (let index = QUALITY_LEVELS.length - 1; index >= 0; index -= 1) {
    const option = QUALITY_LEVELS[index];
    const probe = support?.get(option.key);
    // 歌曲根本没有这条流 → 不显示（有元数据时以 metadata 的最高档为准）
    if (maxIndex >= 0) {
      if (index > maxIndex) continue;
    } else if (support && probe && !probe.hasUrl) continue;
    // 账号等级决定 SVIP/VIP 档能不能选：VIP 遇到 SVIP 档一律变灰（不隐藏）
    const locked =
      accountTier === "unknown"
        ? maxIndex >= 0
          ? playIndex >= 0 && index > playIndex
          : Boolean(probe && !probe.playable)
        : option.vip === "SVIP"
          ? accountTier !== "svip"
          : option.vip === "VIP"
            ? accountTier === "none"
            : false;
    const isChecked = !locked && liveKey === option.key;
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("role", "menuitemradio");
    button.setAttribute("aria-checked", String(isChecked));
    if (locked) {
      button.className = "locked";
      button.setAttribute("aria-disabled", "true");
      button.title = option.vip ? `需要网易云 ${option.vip} 会员` : "当前账号暂不支持此音质";
    }
    const hint =
      maxIndex >= 0
        ? locked
          ? option.hint
          : index === maxIndex || index === playIndex
            ? "最高可用"
            : option.hint
        : probe?.downgraded && probe.actual
          ? `实际 ${qualityLabelOf(probe.actual) ?? probe.actual}`
          : probe?.trial
            ? "只能试听"
            : option.hint;
    button.innerHTML =
      `<span class="qm-label">${option.label}</span>` +
      `<span class="qm-hint">${hint}</span>` +
      (option.vip ? `<span class="qm-vip">${option.vip}</span>` : "");
    button.addEventListener("click", () => {
      if (locked) {
        notify(`「${option.label}」需要网易云 ${option.vip || "VIP"} 会员`);
        return;
      }
      setQualityIndex(index);
      invalidateResolvedAudioCache("netease");
      resetAudioPreloader();
      closeQualityMenu();
      renderDetail();
      void reloadAudioAtQuality();
      notify(formatQualitySwitchToast("netease", option.label, option.hint, option.vip));
    });
    qualityMenu!.append(button);
    renderedCount += 1;
  }
  if (renderedCount === 0) {
    qualityMenu.innerHTML = '<div class="qm-note">这首歌没有可用音质</div>';
  }
  if (qualityMenuAnchor) positionQualityMenu(qualityMenuAnchor);
}

function positionQualityMenu(anchor: HTMLElement) {
  if (!qualityMenu) return;
  const rect = anchor.getBoundingClientRect();
  const barRect = anchor.closest<HTMLElement>("#player-bar")?.getBoundingClientRect();
  const topEdge = barRect ? Math.min(rect.top, barRect.top) : rect.top;
  const centered = rect.left + rect.width / 2 - qualityMenu.offsetWidth / 2;
  qualityMenu.style.left = `${Math.max(16, Math.min(window.innerWidth - qualityMenu.offsetWidth - 16, centered))}px`;
  qualityMenu.style.top = `${Math.max(16, topEdge - qualityMenu.offsetHeight - 10)}px`;
}

function closeQualityMenu(immediate = false) {
  const prevAnchor = qualityMenuAnchor;
  fadeOutPopup(qualityMenu, immediate);
  qualityMenu = null;
  qualityMenuAnchor = null;
  if (prevAnchor && document.activeElement === prevAnchor) prevAnchor.blur();
  window.removeEventListener("pointerdown", onQualityOutside, true);
  window.removeEventListener("keydown", onQualityEscape, true);
}

// ==== 循环模式菜单：播放条的循环按钮和音质按钮同一套交互 ====
let loopMenu: HTMLDivElement | null = null;
/** 菜单的锚点：侧栏页脚那颗胶囊打开时，面板要等菜单关掉才允许收起 */
let loopMenuAnchor: HTMLElement | null = null;
/** 这次 open 是不是悬停触发的（悬停弹出后的第一次点击算“确认”，不关闭） */
let hoverOpening = false;

function closeLoopMenu(immediate = false) {
  const prevAnchor = loopMenuAnchor;
  fadeOutPopup(loopMenu, immediate);
  loopMenu = null;
  loopMenuAnchor = null;
  if (prevAnchor && document.activeElement === prevAnchor) prevAnchor.blur();
  window.removeEventListener("pointerdown", onLoopMenuOutside, true);
  window.removeEventListener("keydown", onLoopMenuEscape, true);
}

function onLoopMenuOutside(event: PointerEvent) {
  if (!loopMenu) return;
  const target = event.target as HTMLElement | null;
  if (target && (loopMenu.contains(target) || target.closest('[data-action="bar-loop"]'))) return;
  closeLoopMenu();
}

function onLoopMenuEscape(event: KeyboardEvent) {
  if (event.key !== "Escape" || !loopMenu) return;
  event.stopPropagation();
  closeLoopMenu();
}

const LOOP_MODE_HINTS: Record<LoopMode, string> = {
  列表循环: "循环当前队列",
  单曲循环: "重复当前曲目",
  随机播放: "随机顺序切歌",
  顺序播放: "播完自动停止",
};

function positionPopoverMenu(menu: HTMLElement, anchor: HTMLElement) {
  const rect = anchor.getBoundingClientRect();
  const barRect = anchor.closest<HTMLElement>("#player-bar")?.getBoundingClientRect();
  const topEdge = barRect ? Math.min(rect.top, barRect.top) : rect.top;
  const centered = rect.left + rect.width / 2 - menu.offsetWidth / 2;
  menu.style.left = `${Math.max(16, Math.min(window.innerWidth - menu.offsetWidth - 16, centered))}px`;
  menu.style.top = `${Math.max(16, topEdge - menu.offsetHeight - 10)}px`;
}

function openLoopMenu(anchor: HTMLElement) {
  if (loopMenu) {
    const hoverAt = Number(loopMenu.dataset.hoverOpenedAt || 0);
    if (!hoverOpening && loopMenuAnchor === anchor && hoverAt > 0 && performance.now() - hoverAt < 500) {
      delete loopMenu.dataset.hoverOpenedAt;
      return;
    }
    const prevAnchor = loopMenuAnchor;
    closeLoopMenu(true);
    if (prevAnchor === anchor) return;
  }
  closeAllBarPopovers({ except: "loop", immediate: true });
  if (accountHub.isOpen) accountHub.close();
  const menu = document.createElement("div");
  menu.className = "quality-menu loop-menu is-slider-menu is-no-anim";
  menu.setAttribute("role", "menu");
  menu.innerHTML =
    `<div class="qm-slider-thumb" aria-hidden="true"></div>` +
    LOOP_MODES.map(
      (item) =>
        `<button type="button" role="menuitemradio" aria-checked="${item === currentLoop()}" data-loop="${item}">` +
        `<span class="qm-icon">${PB_LOOP_ICONS[item]}</span>` +
        `<span class="qm-label">${item}</span>` +
        `<span class="qm-hint">${LOOP_MODE_HINTS[item]}</span>` +
        `</button>`,
    ).join("");
  document.body.append(menu);
  if (hoverOpening) menu.dataset.hoverOpenedAt = String(performance.now());
  bindMenuAutoClose(menu, anchor, closeLoopMenu);
  positionPopoverMenu(menu, anchor);
  loopMenu = menu;
  loopMenuAnchor = anchor;

  const thumb = menu.querySelector<HTMLElement>(".qm-slider-thumb");
  let stretchTimer: number | undefined;
  const syncLoopThumb = (targetBtn: HTMLElement | null, withStretch: boolean) => {
    if (!thumb || !targetBtn) return;
    thumb.style.setProperty("--qm-y", `${targetBtn.offsetTop}px`);
    thumb.style.setProperty("--qm-h", `${targetBtn.offsetHeight}px`);
    if (withStretch) {
      thumb.style.setProperty("--qm-sy", "1.08");
      if (stretchTimer !== undefined) window.clearTimeout(stretchTimer);
      stretchTimer = window.setTimeout(() => {
        thumb.style.setProperty("--qm-sy", "1");
      }, 130);
    } else {
      thumb.style.setProperty("--qm-sy", "1");
    }
  };
  syncLoopThumb(menu.querySelector<HTMLElement>('button[aria-checked="true"]'), false);
  requestAnimationFrame(() => {
    requestAnimationFrame(() => menu.classList.remove("is-no-anim"));
  });

  menu.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-loop]");
    if (!button) return;
    const nextMode = button.dataset.loop as LoopMode;
    // 切换后保留 420ms 展示滑块弹跳落位，鼠标停留在菜单上保持打开，移开后自动收起菜单与侧边栏
    delete menu.dataset.pinned;
    menu.dataset.holdUntil = String(performance.now() + 420);
    menu.querySelectorAll<HTMLElement>("[data-loop]").forEach((btn) => {
      btn.setAttribute("aria-checked", String(btn === button));
    });
    syncLoopThumb(button, true);
    audio.play("ui-tick");
    setLoopMode(nextMode);
    syncPlayerBar();
    renderQueuePanel();
    notify(`播放模式：${nextMode}`);
  });
  window.addEventListener("pointerdown", onLoopMenuOutside, true);
  window.addEventListener("keydown", onLoopMenuEscape, true);
}

function onQualityOutside(event: PointerEvent) {
  if (!qualityMenu) return;
  const target = event.target as HTMLElement | null;
  if (
    target &&
    (qualityMenu.contains(target) ||
      target.closest('[data-action="cycle-quality"]') ||
      target.closest('[data-action="settings-quality-menu"]'))
  )
    return;
  closeQualityMenu();
}

function onQualityEscape(event: KeyboardEvent) {
  if (event.key !== "Escape" || !qualityMenu) return;
  event.stopPropagation();
  closeQualityMenu();
}

/** 统一悬停展开：音质 / 词 / 循环 / 音量 / 睡眠（全 5 颗播放栏小按钮 + 侧栏页脚循环胶囊） */
function initMenuHover() {
  const entries: Array<{ selector: string; open: (el: HTMLElement) => void; isOpen: () => boolean }> = [
    { selector: "#pb-quality", open: openQualityMenu, isOpen: () => Boolean(qualityMenu) },
    { selector: "#pb-desktop-lyrics", open: openLyricsMenu, isOpen: () => Boolean(lyricsMenu) },
    { selector: "#pb-loop", open: openLoopMenu, isOpen: () => Boolean(loopMenu) },
    { selector: "#queue-foot-mode", open: openLoopMenu, isOpen: () => Boolean(loopMenu) },
    { selector: "#player-bar .pb-vol", open: openVolumePopover, isOpen: () => volumePopoverOpen },
    { selector: "#pb-sleep", open: openSleepMenu, isOpen: () => Boolean(sleepMenu) },
  ];
  /** 空闲态悬停延时 240ms（防误触且跟手）；已有任意浮层打开时横移相邻按钮 90ms 顺滑秒切 */
  const HOVER_OPEN_DELAY = 240;
  const HOVER_SWITCH_DELAY = 90;
  let hoverTimer = 0;
  const cancelHover = () => {
    window.clearTimeout(hoverTimer);
    hoverTimer = 0;
  };
  document.addEventListener("pointerover", (event) => {
    if (event.pointerType !== "mouse") return;
    const target = event.target as HTMLElement | null;
    if (!target) return;
    for (const entry of entries) {
      const anchor = target.closest<HTMLElement>(entry.selector);
      if (!anchor) continue;
      if (entry.isOpen()) return;
      cancelHover();
      const delay = hasAnyBarPopoverOpen() ? HOVER_SWITCH_DELAY : HOVER_OPEN_DELAY;
      hoverTimer = window.setTimeout(() => {
        hoverTimer = 0;
        hoverOpening = true;
        entry.open(anchor);
        hoverOpening = false;
      }, delay);
      return;
    }
    cancelHover();
  });
  document.addEventListener("pointerout", (event) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    for (const entry of entries) {
      const anchor = target.closest<HTMLElement>(entry.selector);
      if (!anchor) continue;
      const related = event.relatedTarget as HTMLElement | null;
      if (related && anchor.contains(related)) return;
      cancelHover();
      return;
    }
  });
  document.addEventListener("pointerdown", (event) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    if (entries.some((entry) => target.closest(entry.selector))) cancelHover();
  });
}

/** 菜单悬停自动收起：补齐按钮与菜单之间的过渡走廊，移开后平滑收起（支持切换后短暂驻留展示滑块落位） */
function bindMenuAutoClose(menu: HTMLElement, anchor: HTMLElement, close: () => void) {
  let timer = 0;
  const stop = () => window.clearTimeout(timer);
  const schedule = () => {
    stop();
    const holdLeft = Math.max(0, Number(menu.dataset.holdUntil || 0) - performance.now());
    const delay = Math.max(240, Math.ceil(holdLeft));
    timer = window.setTimeout(() => {
      if (menu.isConnected && menu.dataset.pinned !== "1") close();
    }, delay);
  };
  const inRect = (rect: DOMRect, x: number, y: number, pad = 10) =>
    x >= rect.left - pad && x <= rect.right + pad && y >= rect.top - pad && y <= rect.bottom + pad;
  const onMove = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    if (!menu.isConnected) return;
    if (menu.dataset.pinned === "1") {
      stop();
      return;
    }
    const x = event.clientX;
    const y = event.clientY;
    const mRect = menu.getBoundingClientRect();
    const aRect = anchor.getBoundingClientRect();
    const bridgeLeft = Math.min(mRect.left, aRect.left) - 10;
    const bridgeRight = Math.max(mRect.right, aRect.right) + 10;
    const bridgeTop = Math.min(mRect.bottom, aRect.top) - 6;
    const bridgeBottom = Math.max(mRect.bottom, aRect.top) + 6;
    const inBridge = x >= bridgeLeft && x <= bridgeRight && y >= bridgeTop && y <= bridgeBottom;
    if (inRect(mRect, x, y) || inRect(aRect, x, y) || inBridge) {
      stop();
      return;
    }
    schedule();
  };
  const onDocLeave = () => {
    if (!menu.isConnected || menu.dataset.pinned === "1") return;
    schedule();
  };
  document.addEventListener("pointermove", onMove, true);
  document.documentElement.addEventListener("pointerleave", onDocLeave);
  const observer = new MutationObserver(() => {
    if (menu.isConnected) return;
    stop();
    document.removeEventListener("pointermove", onMove, true);
    document.documentElement.removeEventListener("pointerleave", onDocLeave);
    observer.disconnect();
  });
  observer.observe(document.body, { childList: true });
}

function openQualityMenu(anchor: HTMLElement) {
  const curBarTrack = nowSong ?? queue[queueCursor] ?? null;
  if (curBarTrack && isLocalTrackId(curBarTrack.id)) {
    if (!hoverOpening) {
      const lm = getLocalTrackMeta(curBarTrack.id);
      const spec = lm
        ? `${lm.format}${lm.sampleRate ? ` · ${(lm.sampleRate / 1000).toFixed(1)}kHz` : ""}`
        : "本地音频";
      notify(`本地原盘直出 · ${spec}`);
    }
    return;
  }
  if (qualityMenu) {
    const hoverAt = Number(qualityMenu.dataset.hoverOpenedAt || 0);
    if (!hoverOpening && qualityMenuAnchor === anchor && hoverAt > 0 && performance.now() - hoverAt < 500) {
      delete qualityMenu.dataset.hoverOpenedAt;
      return;
    }
    closeQualityMenu();
    return;
  }
  // 同一时间只留一个播放栏浮层：先立即关闭上一个再开新的，零重叠残影
  closeAllBarPopovers({ except: "quality", immediate: true });
  if (accountHub.isOpen) accountHub.close();
  const menu = document.createElement("div");
  menu.className = "quality-menu";
  menu.setAttribute("role", "menu");
  document.body.append(menu);
  if (hoverOpening) menu.dataset.hoverOpenedAt = String(performance.now());
  bindMenuAutoClose(menu, anchor, () => closeQualityMenu(false));
  qualityMenu = menu;
  qualityMenuAnchor = anchor;
  const plat = activeQualityPlatform();
  if (plat !== "netease") {
    const song = currentQualityTrack(plat);
    const needsProbe = Boolean(
      song?.id && (plat === "qq" || plat === "kugou") && !isAltTrackQualityProbed(plat, song.id),
    );
    if (needsProbe) {
      // 与网易云体验一致：未拿到该曲真实音质时先提示检测，避免闪出静态假档位
      menu.innerHTML = '<div class="qm-note">正在检测这首歌可用的音质…</div>';
      positionQualityMenu(anchor);
    } else {
      renderQualityMenu();
    }
    window.addEventListener("pointerdown", onQualityOutside, true);
    window.addEventListener("keydown", onQualityEscape, true);
    const probePromise =
      needsProbe && song?.id
        ? plat === "qq"
          ? probeQqTrackQuality(song.id, { name: song.name, artist: song.artist, duration: song.duration })
          : probeKugouTrackQuality(song.id, { name: song.name, artist: song.artist, duration: song.duration })
        : Promise.resolve(false);
    void Promise.all([probePromise, detectAltAccountTier(plat)]).then(() => {
      refreshAltTierViews();
      if (qualityMenu === menu) renderQualityMenu();
    });
    return;
  }
  const songId = currentQualitySongId();
  const hasMeta = Boolean(songId && songMaxLevel.has(songId));
  if (songId && !hasMeta && !qualitySupport.has(songId)) {
    // 先显示检测提示，避免先闪出一排"其实不可用"的档位
    menu.innerHTML = '<div class="qm-note">正在检测这首歌可用的音质…</div>';
    positionQualityMenu(anchor);
  } else {
    renderQualityMenu();
  }
  window.addEventListener("pointerdown", onQualityOutside, true);
  window.addEventListener("keydown", onQualityEscape, true);
  if (songId && !hasMeta) void loadQualitySupport(songId);
}

/* ---- 网易云扫码登录：二维码走本机服务的 /login/qr，登录态只存在本机浏览器 ---- */
const LS_LOGIN_PROFILE = "walnut_login_profile_v1";
let loginPollTimer: number | undefined;
let cachedLoginProfile: { nickname: string | null; avatarUrl: string | null } | null = (() => {
  try {
    if (!localStorage.getItem("cookie")) return null;
    const raw = localStorage.getItem(LS_LOGIN_PROFILE);
    if (!raw) return null;
    const p = JSON.parse(raw);
    return p && typeof p.nickname === "string"
      ? { nickname: p.nickname, avatarUrl: typeof p.avatarUrl === "string" ? p.avatarUrl : null }
      : null;
  } catch {
    return null;
  }
})();

function persistLoginProfile(profile: { nickname: string | null; avatarUrl: string | null } | null) {
  cachedLoginProfile = profile;
  try {
    if (profile && profile.nickname) {
      localStorage.setItem(LS_LOGIN_PROFILE, JSON.stringify(profile));
      if (profile.avatarUrl) warmImageUrls([profile.avatarUrl], 96, 1);
    } else {
      localStorage.removeItem(LS_LOGIN_PROFILE);
    }
  } catch {
    /* ignore */
  }
}

function onLoginOutside(event: PointerEvent) {
  const card = document.querySelector(".login-card");
  if (!card) return;
  const target = event.target as HTMLElement | null;
  if (target && (card.contains(target) || target.closest("#login-button"))) return;
  closeLoginCard();
}

function onLoginEscape(event: KeyboardEvent) {
  if (event.key !== "Escape") return;
  if (!document.querySelector(".login-card")) return;
  event.stopPropagation();
  closeLoginCard();
}

function closeLoginCard() {
  window.clearInterval(loginPollTimer);
  loginPollTimer = undefined;
  document.querySelector(".login-card")?.remove();
  window.removeEventListener("pointerdown", onLoginOutside, true);
  window.removeEventListener("keydown", onLoginEscape, true);
}

function syncPlatformChipInNav() {
  // 平台归属已与右上角 #login-button 融合为单枚无玻璃纯文本身份入口，清除旧版独立左侧 chip
  document.querySelector(".source-nav .source-platform-chip")?.remove();
}

/** 退出任一平台账号后的统一状态清理：若当前播放/队列归属该平台，立即停止并切回剩余主音源 */
function handlePlatformSignedOut(plat: MusicPlatform) {
  clearSourceCacheForPlatform(plat);
  likedSets[plat].clear();
  likedSetsVersion += 1;
  cachedUserPlaylists = null;
  closePlaylistsMenu();
  closeLikeTargetPopover();

  const playingBelongs =
    (nowSong && platformOfTrackId(nowSong.id) === plat) ||
    (activePlaybackOrigin && (activePlaybackOrigin.trackPlat === plat || activePlaybackOrigin.playPlat === plat));
  const queueBelongs = queue.length > 0 && platformOfTrackId(queue[0].id) === plat;

  if (playingBelongs) {
    playToken += 1;
    playIntent = false;
    pendingPlayId = null;
    songAudio.pause();
    songAudio.removeAttribute("src");
    songAudio.load();
    nowSong = null;
    activePlaybackOrigin = null;
    clearActiveTrackQuality();
  }

  const nextPrimary = activePrimaryPlatform();
  if (activeSavedPlatform === plat) {
    saved.clear();
    savedMeta.clear();
    const countEl = document.getElementById("saved-count");
    if (countEl) countEl.textContent = "00";
  }
  switchSavedPlatform(nextPrimary);
  void refreshLoginLabel();
  syncPlayerBar();
  renderQueuePanel(true);
  discoverHubRef?.prefetch(true);

  if (playingBelongs || queueBelongs) {
    void switchSource("daily", false);
  }
}

const accountHub = createAccountHub({
  isPlaying: () => !songAudio.paused && Boolean(songAudio.src),
  getNeteaseStats: () => ({
    likedCount: likedSets.netease.size,
    playlistCount: cachedUserPlaylists?.length ?? 0,
    tierLabel:
      accountTier === "svip"
        ? "SVIP 会员"
        : accountTier === "vip"
          ? "VIP 会员"
          : accountTier === "none"
            ? "非 VIP 账号"
            : "网易云账号",
  }),
  getAccountTierBadge: (plat) => {
    const ind = resolveAccountVipIndicator(plat);
    if (!ind) return null;
    return {
      label: ind.desc,
      kind: ind.kind === "free" ? "free" : "vip",
    };
  },
  getLikedCount: (plat) => {
    const n = likedSets[plat].size;
    if (n > 0) return n;
    const stored = loadMultiAuth().accounts[plat]?.likedCount;
    return typeof stored === "number" ? stored : null;
  },
  onPlayTickSound: () => audio.play("ui-tick"),
  onSyncNetease: async () => {
    await syncLikedForPlatform("netease", true);
    const uid = await currentUserId();
    if (uid) {
      const fresh = await fetchUserPlaylists(uid, 40);
      if (fresh.length) {
        cachedUserPlaylists = fresh;
        playlistsFreshAt = Date.now();
        persistUserPlaylists(fresh);
      }
    }
    discoverHubRef?.refreshUserPlaylists(true);
    notify("已同步网易云喜欢与歌单");
  },
  onSyncKugou: async () => {
    const [pls] = await Promise.all([kugouFetchUserPlaylists(), syncLikedForPlatform("kugou", true)]);
    const st = loadMultiAuth();
    if (st.accounts.kugou.connected) {
      st.accounts.kugou.playlistCount = pls.length;
      saveMultiAuth(st);
    }
    if (activePrimaryPlatform() === "kugou") {
      sourceCache.clear();
      await switchSource("daily", true);
    }
    discoverHubRef?.refreshUserPlaylists(true);
    notify(`已同步酷狗喜欢与歌单（${pls.length} 个）`);
  },
  onSyncQq: async () => {
    const [pls] = await Promise.all([qqFetchUserPlaylists(), syncLikedForPlatform("qq", true)]);
    const st = loadMultiAuth();
    if (st.accounts.qq.connected) {
      st.accounts.qq.playlistCount = pls.length;
      saveMultiAuth(st);
    }
    if (activePrimaryPlatform() === "qq") {
      sourceCache.clear();
      await switchSource("daily", true);
    }
    discoverHubRef?.refreshUserPlaylists(true);
    notify(`已同步 QQ 音乐喜欢与歌单（${pls.length} 个）`);
  },
  onSyncSpotify: async () => {
    const [pls] = await Promise.all([spotifyFetchUserPlaylists(), syncLikedForPlatform("spotify", true)]);
    const st = loadMultiAuth();
    if (st.accounts.spotify.connected) {
      st.accounts.spotify.playlistCount = pls.length;
      saveMultiAuth(st);
    }
    if (activePrimaryPlatform() === "spotify") {
      sourceCache.clear();
      await switchSource("daily", true);
    }
    discoverHubRef?.refreshUserPlaylists(true);
    notify(`已同步 Spotify 喜欢与歌单（${pls.length} 个）`);
  },
  onNeteaseLoggedIn: async (_cookie, prof) => {
    persistLoginProfile(prof.nickname ? prof : null);
    await refreshLoginLabel();
    clearSourceCacheForPlatform("netease");
    void syncLikedForPlatform("netease", true);
    commentDrawer.refreshAuthState();
    notify(prof.nickname ? `网易云已登录：${prof.nickname}` : "网易云登录成功");
    if (activePrimaryPlatform() === "netease") {
      discoverHubRef?.prefetch(true);
      void switchSource("daily", true);
    } else {
      prewarmPlatformDaily("netease", true);
    }
  },
  onNeteaseSignedOut: () => {
    localStorage.removeItem("cookie");
    localStorage.removeItem(LS_USER_PLAYLISTS);
    persistLoginProfile(null);
    accountTier = "none";
    clampNeteaseQualityForTier();
    handlePlatformSignedOut("netease");
    commentDrawer.refreshAuthState();
    notify("已退出网易云账号");
  },
  onKugouLoggedIn: async (acc) => {
    void refreshLoginLabel();
    prewarmKugouLikedMeta();
    if (prefs.kugouFreeListen) void ensureKugouUserAuth(true);
    void detectAltAccountTier("kugou", true).then(() => refreshAltTierViews());
    void syncLikedForPlatform("kugou", true);
    commentDrawer.refreshAuthState();
    notify(`酷狗已登录：${acc.nickname || "酷狗账号"}`);
    if (activePrimaryPlatform() === "kugou") {
      clearSourceCacheForPlatform("kugou");
      discoverHubRef?.prefetch(true);
      await switchSource("daily", true);
    } else {
      prewarmPlatformDaily("kugou", true);
    }
  },
  onKugouSignedOut: () => {
    clearAltAccountTierCache("kugou");
    clearKugouLikedCaches();
    handlePlatformSignedOut("kugou");
    commentDrawer.refreshAuthState();
    notify("已退出酷狗账号");
  },
  onQqLoggedIn: async (acc) => {
    void refreshLoginLabel();
    void detectAltAccountTier("qq", true).then(() => refreshAltTierViews());
    void syncLikedForPlatform("qq", true);
    commentDrawer.refreshAuthState();
    notify(`QQ 音乐已连接：${acc.nickname || "QQ 音乐账号"}`);
    if (activePrimaryPlatform() === "qq") {
      clearSourceCacheForPlatform("qq");
      discoverHubRef?.prefetch(true);
      await switchSource("daily", true);
    } else {
      prewarmPlatformDaily("qq", true);
    }
  },
  onQqSignedOut: () => {
    clearAltAccountTierCache("qq");
    handlePlatformSignedOut("qq");
    commentDrawer.refreshAuthState();
    notify("已退出 QQ 音乐账号");
  },
  onSpotifyLoggedIn: async (acc) => {
    void refreshLoginLabel();
    void syncLikedForPlatform("spotify", true);
    commentDrawer.refreshAuthState();
    notify(`Spotify 已连接：${acc.nickname || "Spotify 账号"}${acc.premium ? "（Premium）" : "（Free）"}`);
    if (activePrimaryPlatform() === "spotify") {
      clearSourceCacheForPlatform("spotify");
      discoverHubRef?.prefetch(true);
      await switchSource("daily", true);
    } else {
      prewarmPlatformDaily("spotify", true);
    }
  },
  onSpotifySignedOut: () => {
    clearAltAccountTierCache("spotify");
    void spotifyLogout();
    handlePlatformSignedOut("spotify");
    commentDrawer.refreshAuthState();
    notify("已退出 Spotify 账号");
  },
  onPrimaryChanged: (platform) => {
    // 1) 保存切出平台队列快照，立刻彻底停止旧平台音频与预载，严防跨平台声音/队列残留
    saveCurrentPlatformQueueSnapshot();
    playToken += 1;
    playIntent = false;
    pendingPlayId = null;
    clearPendingFadeOut();
    cancelScheduledBeatMap();
    resetAudioPreloader();
    songAudio.pause();
    songAudio.removeAttribute("src");
    songAudio.load();
    nowSong = null;
    activePlaybackOrigin = null;
    clearActiveTrackQuality();
    activeTrialStart = 0;

    // 2) 立即隔离队列：有目标平台快照则 0ms 瞬切还原，否则先清空旧平台残留，杜绝点「上一首」跳回旧平台
    const snap = platformQueueSnapshots[platform];
    const restoredFromSnap = Boolean(
      snap && snap.tracks.length > 0 && platformOfTrackId(snap.tracks[0].id) === platform,
    );
    if (restoredFromSnap && snap) {
      queuePlaylistId = snap.playlistId;
      activePlaylistCtx = snap.playlistCtx ?? null;
      setQueue(snap.tracks, snap.cursor, snap.source);
      select(queueSlot());
    } else {
      mirrorQueue = emptyQueueState<Track>();
      queue = [];
      queueCursor = 0;
      queueWindow = 0;
      nowId = null;
      selectedId = null;
      sessionPrevStack = [];
      suppressNextPrevPush = false;
      queuePlaylistId = null;
      activePlaylistCtx = null;
      wallSlots.fill(null);
      renderQueuePanel(true);
    }
    commentDrawer.refreshAuthState();

    if (platform === "netease") {
      refreshAccountTier(false);
    } else {
      void detectAltAccountTier(platform, false).then(() => refreshAltTierViews());
    }
    void keepAliveAllPlatformSessions(false, "primary").then((expired) => {
      if (expired.length) void refreshLoginLabel();
    });
    cachedUserPlaylists = null;
    closePlaylistsMenu();
    closeQualityMenu();
    switchSavedPlatform(platform);
    // 立即同步「猜你喜欢」分桶至目标主音源，防止搜索页残留旧平台曲目
    guessSongsPlatform = platform;
    guessLoadSeq += 1;
    const cachedGuessPool = guessPools[platform];
    guessSongs = cachedGuessPool.length ? shuffled(cachedGuessPool).slice(0, 12) : [];
    if (modal === "search" && !searchQuery.trim() && spotlightEmptyTab === "guess") {
      if (guessSongs.length) renderResults(true);
      else void loadGuess(true);
    } else if (!cachedGuessPool.length) {
      void fetchGuessPoolForPlatform(platform)
        .then((pool) => {
          if (!pool.length) return;
          guessPools[platform] = pool;
          if (activePrimaryPlatform() === platform && !guessSongs.length) {
            guessSongs = shuffled(pool).slice(0, 12);
            guessSongsPlatform = platform;
            warmImageUrls(guessSongs.map((t) => t.cover), 96, 12);
          }
        })
        .catch(() => {});
    }
    void syncLikedForPlatform(platform, false).then(() => preloadSavedMeta());
    discoverHubRef?.prefetch(false);
    void refreshLoginLabel();
    syncPlayerBar();
    applyCalloutBadge();
    syncImmersiveLyricsTrack(false);
    pushDesktopLyricsAndTray(true);
    notify(`主音源已切换为：${PLATFORM_META[platform].name}`);
    if (!restoredFromSnap) {
      void switchSource("daily", false);
    }
  },
  onNotify: (msg) => notify(msg),
  onOpenModsSettings: () => openModsSettings(),
  onOpen: () => {
    if (mode === "detail") scene?.finishDetailSwap(true);
    dismissOverlays("account");
    audio.play("page-open");
    // 打开账号枢纽时自动后台刷新所有已连接平台的喜欢曲目数、会员等级与会话保活
    void keepAliveAllPlatformSessions(false, "all").then((expired) => {
      if (expired.length) {
        void refreshLoginLabel();
        accountHub.refreshState();
      }
    });
    for (const p of SAVED_PLATFORMS) {
      if (isPlatformLoggedIn(p)) {
        void syncLikedForPlatform(p, false).then(() => accountHub.refreshState());
        if (p === "qq" || p === "kugou") {
          void detectAltAccountTier(p, false).then(() => refreshAltTierViews());
        }
      }
    }
  },
  onClose: () => {
    audio.play("page-close");
    if (mode === "detail") ensureDetailContentVisible(true);
  },
});

// 3D 磁带收纳盒陈列馆总开关（按需动态 import，未打开时零代码与零显存开销）
const DISCOVER_GALLERY_ENABLED = false;
let discoverGalleryInst: DiscoverGalleryController | null = null;
const discoverGallery = {
  get isOpen() {
    return Boolean(discoverGalleryInst?.isOpen);
  },
  setTheme(dark: boolean) {
    discoverGalleryInst?.setTheme(dark);
  },
  close() {
    discoverGalleryInst?.close();
  },
  open() {
    if (discoverGalleryInst) {
      discoverGalleryInst.open();
      return;
    }
    void import("./discover-gallery").then(({ createDiscoverGallery }) => {
      discoverGalleryInst ??= createDiscoverGallery({
        getPrimaryPlatform: () => activePrimaryPlatform(),
        getSeedTrack: () => {
          const t = nowSong ?? queue[queueCursor];
          return t ? { id: t.id, name: t.name, artist: t.artist } : null;
        },
        getTargetFps: () => prefs.targetFps,
        getIsDarkTheme: () => prefs.colorTheme === "dark",
        isLowPower: () => superPerformanceEnabled(),
        onToggleTheme: () => {
          const next = prefs.colorTheme === "dark" ? "light" : "dark";
          applyColorThemeFast(next);
          notify(next === "dark" ? "已切换至暗色黑曜石听音室" : "已切换至亮色暖沙听音室");
        },
        getSpectrumBands: () => {
          const playing = !songAudio.paused && Boolean(songAudio.src);
          return getSpectrumBands(spectrumBands, playing) ? spectrumBands : null;
        },
        isAudioPlaying: () => !songAudio.paused && Boolean(songAudio.src),
        onPlayTick: () => audio.play("ui-tick"),
        onNotify: (msg) => notify(msg),
        onPreviewTrack: (crateTitle, track, platform) => {
          void playSong({
            id: track.id,
            name: track.name,
            artist: track.artist,
            album: track.album,
            cover: track.cover,
            duration: track.duration,
            fee: track.fee,
          });
          notify(`▶ 试听 ${PLATFORM_META[platform].shortName}「${crateTitle}」首曲：${track.name}`);
        },
        onLoadTracks: (title, tracks, platform) => {
          activePlaylistId = null;
          setQueue(
            tracks.map((t) => ({
              id: t.id,
              name: t.name,
              artist: t.artist,
              album: t.album,
              cover: t.cover,
              duration: t.duration,
              fee: t.fee,
            })),
            0,
            "playlist",
          );
          select(0);
          openFile();
          notify(`已将 ${PLATFORM_META[platform].shortName}「${title}」（${tracks.length} 首）载入 3D 磁带墙`);
        },
        onOpen: () => {
          dismissOverlays("discover");
          audio.play("page-open");
        },
        onClose: () => {
          audio.play("page-close");
        },
      });
      discoverGalleryInst.open();
    });
  },
};

const discoverHub = createDiscoverHub({
  getPrimaryPlatform: () => activePrimaryPlatform(),
  isPlatformLoggedIn: (plat) => isPlatformLoggedIn(plat),
  getNeteaseUserPlaylists: async (force = false) => {
    if (!force && cachedUserPlaylists && cachedUserPlaylists.length) {
      if (Date.now() - playlistsFreshAt > 3 * 60 * 1000) {
        void (async () => {
          try {
            const uid = await currentUserId();
            if (!uid) return;
            const fresh = await fetchUserPlaylists(uid, 40);
            if (fresh.length) {
              cachedUserPlaylists = fresh;
              playlistsFreshAt = Date.now();
              persistUserPlaylists(fresh);
            }
          } catch {
            /* ignore */
          }
        })();
      }
      return cachedUserPlaylists;
    }
    const uid = await currentUserId();
    if (!uid) return cachedUserPlaylists ?? [];
    const list = await fetchUserPlaylists(uid, 40);
    if (list.length) {
      cachedUserPlaylists = list;
      playlistsFreshAt = Date.now();
      persistUserPlaylists(list);
    }
    return list;
  },
  onOpenLogin: (plat) => {
    discoverHub.close();
    accountHub.open(plat);
  },
  getSavedSeeds: () => {
    const out: Track[] = [];
    const seen = new Set<number>();
    for (const id of saved) {
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const meta = savedMeta.get(id);
      const qHit = queue.find((t) => t.id === id) ?? wallSlots.find((t) => t?.id === id);
      if (meta || qHit) {
        out.push({
          id,
          name: meta?.name ?? qHit?.name ?? `曲目 ${id}`,
          artist: meta?.artist ?? qHit?.artist ?? "",
          album: meta?.album ?? qHit?.album ?? "",
          duration: meta?.duration ?? qHit?.duration ?? 0,
          cover: meta?.cover ?? covers.get(id) ?? qHit?.cover,
          fee: meta?.fee ?? qHit?.fee,
        });
      }
      if (out.length >= 12) break;
    }
    if (out.length < 4) {
      for (const t of queue) {
        if (!t || !t.id || seen.has(t.id)) continue;
        seen.add(t.id);
        out.push(t);
        if (out.length >= 6) break;
      }
    }
    return out;
  },
  getCurrentTrackId: () => nowSong?.id ?? null,
  isPlaying: () => !songAudio.paused && Boolean(songAudio.src),
  isTrackLiked: (id) => isTrackLiked(id),
  renderVipBadge: (track) => vipBadge(effectiveTrackFee(track), track.id),
  isTrackVisible: (track) => shouldShowTrack(track),
  onPlayTrack: (track, list, label, ctx) => {
    const idx = Math.max(0, list.findIndex((t) => t.id === track.id));
    activePlaylistCtx = ctx ?? null;
    if (list.length > 0) {
      setQueue(list, idx, "playlist");
    }
    void playSong(track);
    notify(`▶ ${label} · ${track.name}`);
  },
  onPlayAll: (tracks, label, playlistId, ctx) => {
    if (!tracks.length) return;
    activePlaylistId = playlistId ?? null;
    activePlaylistCtx = ctx ?? null;
    setQueue(tracks, 0, "playlist");
    void playSong(tracks[0]);
    notify(`▶ 开始播放「${label}」（${tracks.length} 首）`);
  },
  onLoadToWall: (tracks, label, playlistId, ctx) => {
    if (!tracks.length) return;
    activePlaylistId = playlistId ?? null;
    activePlaylistCtx = ctx ?? null;
    setQueue(tracks, 0, "playlist");
    select(0);
    notify(`⊞ 已将「${label}」（${tracks.length} 首）装入 3D 磁带墙`);
  },
  onToggleLike: (track) => {
    void toggleCloudFavorite(track);
  },
  onRemoveFromPlaylist: (track, ctx) => removeTrackFromOwnedPlaylist(track, ctx),
  onOpenComments: (track) => commentDrawer.openForTrack(track),
  onTrackContextMenu: (ev, track, ctx) => openTrackContextMenu(ev, track, { playlistCtx: ctx ?? null }),
  onPlayTick: () => audio.play("ui-tick"),
  onNotify: (msg) => notify(msg),
  onExtractAccent: (url) => extractCoverAccent(url),
  onHydrateRowAccents: (container) => hydrateRowCoverAccents(container),
  onStateChange: (open, silent) => {
    if (open) {
      if (mode === "detail") scene?.finishDetailSwap(true);
      // 点开歌单广场首帧立即让出 3D WebGL 渲染预算，确保 144Hz 丝滑推入
      pauseSceneUntil = Math.max(pauseSceneUntil, performance.now() + 420);
    }
    updateSourceNav();
    syncQuickPanel();
    if (open) {
      dismissOverlays("discover");
      if (immersiveLyrics.isOpen) immersiveLyrics.close();
      toggleQuickPanel(false);
      toggleQueuePanel(false);
      if (!silent) audio.play("page-open");
    } else {
      if (!silent) audio.play("page-close");
      if (mode === "detail") syncDetailToActiveTrack();
    }
  },
});
discoverHubRef = discoverHub;

const artistView = createArtistView({
  playTrack: (track, list) => {
    const idx = Math.max(0, (list ?? [track]).findIndex((t) => t.id === track.id));
    activePlaylistCtx = null;
    if (list && list.length > 0) {
      setQueue(list, idx, "playlist");
    }
    void playSong(track);
  },
  playNext: (track) => {
    playTrackFromLibrary(track, false);
  },
  toggleLike: (track) => toggleCloudFavorite(track),
  isTrackLiked: (id) => isTrackLiked(id),
  getPlayingTrackId: () => nowSong?.id ?? null,
  openComments: (track) => commentDrawer.openForTrack(track),
  shouldShowTrack: (track) => shouldShowTrack(track),
  effectiveTrackFee: (track) => effectiveTrackFee(track),
  vipBadgeHtml: (fee, id) => vipBadge(fee, id),
  getActivePlatform: () => activeArtistPlatform(),
  onReturnToSearch: (q) => {
    openModal("search");
    if (q) {
      const inp = document.getElementById("archive-search") as HTMLInputElement | null;
      if (inp) inp.value = q;
      searchQuery = q;
      syncSearchClearButton();
      triggerSpotlightSearch(q, { debounceMs: 0 });
    }
  },
  onNotify: (msg) => notify(msg),
  extractAvatarAccent: (url) => extractCoverAccent(url),
  onOpenStateChange: (open) => {
    if (open) {
      dismissOverlays("artist");
      if (immersiveLyrics.isOpen) immersiveLyrics.close();
      toggleQuickPanel(false);
      toggleQueuePanel(false);
      pauseSceneUntil = Math.max(pauseSceneUntil, performance.now() + 360);
      audio.play("page-open");
    } else {
      audio.play("page-close");
      if (mode === "detail") syncDetailToActiveTrack();
    }
  },
});
artistViewRef = artistView;
// 发现页悬停预热：每次鼠标移到「歌单广场」即提前预热布局与合成层 + 静默预载数据，按下首帧即满帧丝滑推入
document.getElementById("nav-discover")?.addEventListener("pointerenter", () => discoverHub.prewarmLayer());
document.getElementById("qp-discover-cta")?.addEventListener("pointerenter", () => discoverHub.prewarmLayer());
window.setTimeout(() => triggerBootPrewarm(), 2500);

// 暴露四平台统一发现数据层接口，便于前端展示层随时接入推荐歌单 / 雷达 / 相似推荐 / 排行榜
(window as unknown as { __walnutDiscover?: unknown }).__walnutDiscover = {
  recommendPlaylists: fetchPlatformRecommendPlaylists,
  radarPlaylists: fetchPlatformRadarPlaylists,
  toplists: fetchPlatformToplists,
  collectionTracks: fetchPlatformCollectionTracks,
  similarSongs: fetchPlatformSimilarSongs,
  openGallery: () => {
    if (DISCOVER_GALLERY_ENABLED) discoverGallery.open();
  },
  openArtistByName: (name: string) => artistView.openByName(name),
};

initSpecularRim();
installEditContextMenu();

let lastAuthCacheSig = "";

type NavVipIndicator = { text: string; kind: "svip" | "vip" | "free"; desc: string } | null;

function resolveAccountVipIndicator(plat: MusicPlatform, auth = loadMultiAuth()): NavVipIndicator {
  const acc = auth.accounts[plat];
  const connected =
    plat === "netease"
      ? Boolean(localStorage.getItem("cookie") && (acc.connected || cachedLoginProfile?.nickname))
      : Boolean(acc.connected);
  if (!connected || acc.sessionExpired) return null;
  if (plat === "netease") {
    if (accountTier === "svip") return { text: "SVIP", kind: "svip", desc: "SVIP 会员" };
    if (accountTier === "vip") return { text: "VIP", kind: "vip", desc: "VIP 会员" };
    if (accountTier === "none") return { text: "非VIP", kind: "free", desc: "非 VIP 账号" };
    return null;
  }
  if (plat === "spotify") {
    if (!hasCheckedAltAccountTier("spotify")) return null;
    const t = getCachedAltAccountTier("spotify");
    return t === "premium"
      ? { text: "PRO", kind: "vip", desc: "Spotify Premium" }
      : { text: "Free", kind: "free", desc: "Spotify Free" };
  }
  if (!hasCheckedAltAccountTier(plat)) return null;
  const t = getCachedAltAccountTier(plat);
  if (t === "svip") return { text: "SVIP", kind: "svip", desc: plat === "qq" ? "QQ 音乐 SVIP" : "酷狗 SVIP" };
  if (t === "vip") return { text: "VIP", kind: "vip", desc: plat === "qq" ? "QQ 绿钻 VIP" : "酷狗 VIP" };
  return { text: "非VIP", kind: "free", desc: "非 VIP 账号" };
}

function paintLoginButton(primary: MusicPlatform, nick: string | null, expired = false) {
  const button = document.querySelector<HTMLElement>("#login-button");
  if (!button) return;
  const meta = PLATFORM_META[primary];
  button.style.setProperty("--plat-accent", meta.accentHex);
  const label = nick ? escapeHtml(nick) : "未登录";
  const vip = !expired && nick ? resolveAccountVipIndicator(primary) : null;
  const vipHtml = vip
    ? `<span class="nav-vip is-${vip.kind}" title="${escapeHtml(vip.desc)}">${escapeHtml(vip.text)}</span>`
    : "";
  button.innerHTML =
    `<i class="login-btn-dot" aria-hidden="true"></i>` +
    `<span class="nav-plat">${escapeHtml(meta.shortName)}</span>` +
    `<span class="nav-sep" aria-hidden="true">/</span>` +
    `<span class="nav-name">${label}</span>` +
    vipHtml;
  const statusSuffix = expired ? " · 登录已失效" : vip ? ` · ${vip.desc}` : "";
  button.title = `切换音源与账号中心（当前主音源：${meta.name}${statusSuffix}）`;
}

function paintPureLocalLoginButton() {
  const button = document.querySelector<HTMLElement>("#login-button");
  if (!button) return;
  button.style.setProperty("--plat-accent", "#76a897");
  button.innerHTML =
    `<i class="login-btn-dot" aria-hidden="true"></i>` +
    `<span class="nav-plat">本地</span>` +
    `<span class="nav-sep" aria-hidden="true">/</span>` +
    `<span class="nav-name">音源模组</span>`;
  button.title = "当前处于纯净本地模式 · 点击导入或管理音源模组";
}

function refreshLoginButtonVipOnly() {
  if (!hasAnyOnlineSourceMod()) {
    paintPureLocalLoginButton();
    return;
  }
  const auth = loadMultiAuth();
  const primary = auth.primaryPlatform;
  const meta = PLATFORM_META[primary];
  if (primary === "netease") {
    const acc = auth.accounts.netease;
    const hasCookie = Boolean(localStorage.getItem("cookie"));
    const expired = Boolean(acc.sessionExpired);
    const nick = cachedLoginProfile?.nickname ?? acc.nickname ?? null;
    paintLoginButton("netease", hasCookie ? (expired ? "登录已失效" : nick) : null, expired);
    return;
  }
  const acc = auth.accounts[primary];
  const expired = Boolean(acc.sessionExpired);
  paintLoginButton(
    primary,
    acc.connected ? (expired ? "登录已失效" : (acc.nickname ?? `${meta.shortName}已连`)) : null,
    expired,
  );
}

async function refreshLoginLabel() {
  if (!hasAnyOnlineSourceMod()) {
    paintPureLocalLoginButton();
    syncPlatformChipInNav();
    return;
  }
  const auth = loadMultiAuth();
  const nextAuthSig = [
    localStorage.getItem("cookie") ? "ne1" : "ne0",
    `${auth.accounts.kugou.connected ? 1 : 0}:${auth.accounts.kugou.sessionExpired ? 1 : 0}:${auth.accounts.kugou.uid ?? ""}`,
    `${auth.accounts.qq.connected ? 1 : 0}:${auth.accounts.qq.sessionExpired ? 1 : 0}:${auth.accounts.qq.uid ?? ""}:${(auth.accounts.qq.cookie || "").length}`,
    `${auth.accounts.spotify.connected ? 1 : 0}:${auth.accounts.spotify.sessionExpired ? 1 : 0}:${auth.accounts.spotify.premium ? 1 : 0}`,
  ].join("|");
  if (lastAuthCacheSig && nextAuthSig !== lastAuthCacheSig) {
    invalidateResolvedAudioCache();
    resetAudioPreloader();
  }
  lastAuthCacheSig = nextAuthSig;
  const primary = auth.primaryPlatform;
  const meta = PLATFORM_META[primary];

  const paintBtn = (nick: string | null, expired = false) => {
    paintLoginButton(primary, nick, expired);
  };

  if (primary === "kugou" || primary === "qq" || primary === "spotify") {
    const acc = auth.accounts[primary];
    paintBtn(
      acc.connected
        ? acc.sessionExpired
          ? "登录已失效"
          : (acc.nickname ?? `${meta.shortName}已连`)
        : null,
      Boolean(acc.sessionExpired),
    );
    syncPlatformChipInNav();
    if (primary === "spotify" && isPlatformModEnabled("spotify")) {
      void spotifyLoginStatus().then((st) => {
        if (!st.reachable) return;
        const cur = loadMultiAuth();
        if (st.signedIn) {
          const u = st.user;
          const isPremium = Boolean(u?.premium);
          cur.accounts.spotify = {
            ...cur.accounts.spotify,
            connected: true,
            uid: u?.id || cur.accounts.spotify.uid,
            nickname: u?.nickname || cur.accounts.spotify.nickname || "Spotify 用户",
            avatarUrl: u?.avatarUrl || cur.accounts.spotify.avatarUrl,
            premium: isPremium,
            tierLabel: isPremium ? "Spotify Premium" : "Spotify Free",
            sessionExpired: false,
          };
          saveMultiAuth(cur);
          if (activePrimaryPlatform() === "spotify") paintBtn(cur.accounts.spotify.nickname ?? "Spotify", false);
          accountHub.refreshState();
        } else if (cur.accounts.spotify.connected) {
          markPlatformSessionExpired("spotify", true);
          if (activePrimaryPlatform() === "spotify") paintBtn("登录已失效", true);
          accountHub.refreshState();
        }
      });
    }
    return;
  }

  if (cachedLoginProfile?.nickname) {
    paintBtn(
      auth.accounts.netease.sessionExpired ? "登录已失效" : cachedLoginProfile.nickname,
      Boolean(auth.accounts.netease.sessionExpired),
    );
  }
  if (!isPlatformModEnabled("netease")) {
    paintBtn(null, false);
    syncPlatformChipInNav();
    return;
  }
  const profile = await loginProfile();
  persistLoginProfile(profile.nickname ? profile : null);
  const st = loadMultiAuth();
  const neCookie = localStorage.getItem("cookie");
  if (neCookie && profile.nickname) {
    st.accounts.netease = {
      ...st.accounts.netease,
      connected: true,
      cookie: neCookie,
      nickname: profile.nickname,
      avatarUrl: profile.avatarUrl ?? undefined,
      sessionExpired: false,
    };
    saveMultiAuth(st);
  }
  if (activePrimaryPlatform() === "netease") {
    paintBtn(
      st.accounts.netease.sessionExpired ? "登录已失效" : (profile.nickname ?? null),
      Boolean(st.accounts.netease.sessionExpired),
    );
  }
  syncPlatformChipInNav();
}

function openLoginCard() {
  accountHub.toggle();
}

/** 同步绘制账号卡：已登录（高质感账号卡）/ cookie 失效 / 未登录（二维码 + 状态胶囊） */
function paintLoginCard(
  card: HTMLElement,
  cookie: string | null,
  profile: { nickname: string | null; avatarUrl: string | null } | null,
) {
  const closeButton = `<button type="button" class="login-close" aria-label="关闭">×</button>`;

  if (cookie && profile?.nickname) {
    const tierBadge =
      accountTier === "svip"
        ? '<span class="login-tier svip">SVIP</span>'
        : accountTier === "vip"
          ? '<span class="login-tier vip">VIP</span>'
          : '<span class="login-tier">网易云账号</span>';
    const srcLabel = QUEUE_SOURCE_LABEL[queueSource] ?? "每日推荐";
    const avatarSrc = profile.avatarUrl ? thumbUrl(profile.avatarUrl, 96) : "";
    card.innerHTML =
      `<header><span>账号中心</span>${closeButton}</header>` +
      `<div class="login-user">` +
      `<span class="login-avatar">${avatarSrc ? `<img alt="" src="${escapeHtml(avatarSrc)}" decoding="async" />` : "♪"}</span>` +
      `<div class="login-user-meta"><strong class="login-name">${escapeHtml(profile.nickname)}</strong>${tierBadge}</div>` +
      `</div>` +
      `<div class="login-stats">` +
      `<div class="login-stat"><b>${saved.size}</b><span>已喜欢歌曲</span></div>` +
      `<div class="login-stat"><b>${escapeHtml(srcLabel)}</b><span>当前音源</span></div>` +
      `</div>` +
      `<div class="login-actions">` +
      `<button type="button" class="login-sync">↻ 同步账号喜欢</button>` +
      `<button type="button" class="login-signout">退出登录</button>` +
      `</div>`;
  } else if (cookie && profile === null) {
    card.innerHTML =
      `<header><span>账号中心</span>${closeButton}</header>` +
      `<div class="login-pill">正在验证登录状态…</div>` +
      `<div class="login-actions">` +
      `<button type="button" class="login-retry">重新扫码</button>` +
      `<button type="button" class="login-signout">退出登录</button>` +
      `</div>`;
  } else if (cookie) {
    card.innerHTML =
      `<header><span>账号中心</span>${closeButton}</header>` +
      `<div class="login-pill warn">连接超时 · 无法验证登录态</div>` +
      `<p class="login-note">请确认本机音乐服务（3011 端口）已启动，或重新扫码登录。</p>` +
      `<div class="login-actions">` +
      `<button type="button" class="login-retry">重新扫码</button>` +
      `<button type="button" class="login-signout">退出登录</button>` +
      `</div>`;
  } else {
    card.innerHTML =
      `<header><span>扫码登录网易云</span>${closeButton}</header>` +
      `<div class="login-qr"><span class="login-qr-hint">正在生成二维码…</span></div>` +
      `<div class="login-pill" id="login-state-pill">等待网易云 App 扫码</div>` +
      `<p class="login-note">登录态仅保存在本机浏览器，同步你的每日推荐与喜欢歌单。</p>`;
  }

  card.querySelector(".login-close")?.addEventListener("click", closeLoginCard);
  card.querySelector(".login-sync")?.addEventListener("click", async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    btn.disabled = true;
    btn.textContent = "同步中…";
    await syncLikedAll(true);
    btn.textContent = "✓ 同步完成";
    const statCount = card.querySelector<HTMLElement>(".login-stat b");
    if (statCount) statCount.textContent = String(saved.size);
    window.setTimeout(() => {
      if (btn.isConnected) {
        btn.disabled = false;
        btn.textContent = "↻ 同步账号喜欢";
      }
    }, 1200);
  });
  card.querySelector(".login-signout")?.addEventListener("click", () => {
    localStorage.removeItem("cookie");
    localStorage.removeItem(LS_USER_PLAYLISTS);
    persistLoginProfile(null);
    cachedUserPlaylists = null;
    playlistsFreshAt = 0;
    playlistTracksCache.clear();
    closeLoginCard();
    void refreshLoginLabel();
    notify("已退出登录");
  });
  card.querySelector(".login-retry")?.addEventListener("click", () => {
    localStorage.removeItem("cookie");
    persistLoginProfile(null);
    paintLoginCard(card, null, null);
    void startLoginQr(card);
  });
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 8000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

async function startLoginQr(card: HTMLElement) {
  const qrBox = card.querySelector<HTMLElement>(".login-qr");
  const stateEl = card.querySelector<HTMLElement>("#login-state-pill");
  if (qrBox) qrBox.innerHTML = `<span class="login-qr-hint">正在生成二维码…</span>`;
  if (stateEl) {
    stateEl.className = "login-pill";
    stateEl.textContent = "正在连接本机音乐服务…";
  }
  try {
    const keyResp = await fetchJsonWithTimeout<{ data?: { unikey?: string } }>(
      apiUrl("/login/qr/key", { timestamp: String(Date.now()) }),
      8000,
    );
    const key = keyResp?.data?.unikey;
    if (!key) throw new Error("no key");
    const created = await fetchJsonWithTimeout<{ data?: { qrimg?: string } }>(
      apiUrl("/login/qr/create", { key, qrimg: "true", timestamp: String(Date.now()) }),
      8000,
    );
    const image = created?.data?.qrimg;
    if (!image) throw new Error("no qrimg");
    if (!card.isConnected) return;
    if (qrBox) qrBox.innerHTML = `<img alt="登录二维码" src="${image}" decoding="async" />`;
    if (stateEl) {
      stateEl.className = "login-pill";
      stateEl.textContent = "打开网易云音乐 App 扫一扫";
    }
    window.clearInterval(loginPollTimer);
    loginPollTimer = window.setInterval(() => void pollLoginQr(card, key), 2000);
  } catch {
    if (!card.isConnected) return;
    if (qrBox) {
      qrBox.innerHTML =
        `<div class="login-qr-overlay">` +
        `<span>二维码获取失败或超时</span>` +
        `<button type="button" class="login-qr-refresh">↻ 点击重试</button>` +
        `</div>`;
      qrBox.querySelector(".login-qr-refresh")?.addEventListener("click", () => void startLoginQr(card));
    }
    if (stateEl) {
      stateEl.className = "login-pill warn";
      stateEl.textContent = "本机音乐服务未响应（请检查 3011 端口）";
    }
  }
}

async function pollLoginQr(card: HTMLElement, key: string) {
  const qrBox = card.querySelector<HTMLElement>(".login-qr");
  const stateEl = card.querySelector<HTMLElement>("#login-state-pill");
  try {
    const result = (await fetch(
      apiUrl("/login/qr/check", { key, timestamp: String(Date.now()) }),
    ).then((r) => r.json())) as { code?: number; cookie?: string };
    if (result.code === 800) {
      window.clearInterval(loginPollTimer);
      if (stateEl) {
        stateEl.className = "login-pill warn";
        stateEl.textContent = "二维码已过期";
      }
      if (qrBox && !qrBox.querySelector(".login-qr-overlay")) {
        const overlay = document.createElement("div");
        overlay.className = "login-qr-overlay";
        overlay.innerHTML = `<span>二维码已过期</span><button type="button" class="login-qr-refresh">↻ 刷新二维码</button>`;
        overlay.querySelector(".login-qr-refresh")?.addEventListener("click", () => void startLoginQr(card));
        qrBox.append(overlay);
      }
      return;
    }
    if (result.code === 801) {
      if (stateEl) {
        stateEl.className = "login-pill";
        stateEl.textContent = "打开网易云音乐 App 扫一扫";
      }
      return;
    }
    if (result.code === 802) {
      if (stateEl) {
        stateEl.className = "login-pill ok";
        stateEl.textContent = "已扫码 · 请在手机上确认登录";
      }
      return;
    }
    if (result.code === 803) {
      window.clearInterval(loginPollTimer);
      const cookie = result.cookie ?? "";
      if (cookie) localStorage.setItem("cookie", cookie);
      if (stateEl) {
        stateEl.className = "login-pill ok";
        stateEl.textContent = "✓ 登录成功";
      }
      void refreshLoginLabel();
      void syncLikedAll().then(() => preloadSavedMeta());
      refreshAccountTier(true);
      prefetchOtherSources(queueSource, true);
      scheduleBackgroundPreload(true);
      notify("已登录网易云");
      window.setTimeout(closeLoginCard, 900);
    }
  } catch {
    /* 轮询期间的网络抖动不打断 */
  }
}

/** 切音质后按原位置续播（四平台均支持实时无缝切换；单曲临时降档绝不改写全局偏好） */
async function reloadAudioAtQuality() {
  const song = nowSong;
  if (!song) return;
  const wasPlaying = !songAudio.paused;
  const at = songAudio.currentTime;
  const playPlat =
    activePlaybackOrigin && activePlaybackOrigin.trackId === song.id
      ? activePlaybackOrigin.playPlat
      : platformOfTrackId(song.id);
  invalidateResolvedAudioCache(playPlat, song.id);
  const prefInfo = getPlatformQualityPrefInfo(playPlat);

  if (playPlat !== "netease") {
    let url: string | null = null;
    let label: string | undefined;
    let actualKey: string | undefined;
    let requestedKey: string | undefined;
    let isTrial = false;
    let trialStart = 0;
    let trialEnd = 0;
    let fullDuration = song.duration > 5 ? song.duration : 0;
    let unlockedBy: "kugou-concept" | undefined;
    if (playPlat === "kugou") {
      const item = getKugouTrackById(song.id);
      if (item) {
        const res = await kugouResolveAudio(item);
        url = res.url;
        label = res.qualityLabel;
        actualKey = res.qualityKey;
        requestedKey = res.requestedQualityKey;
        isTrial = Boolean(res.trial);
        trialStart = res.trialStart ?? 0;
        trialEnd = res.trialEnd ?? 0;
        unlockedBy = res.unlockedBy;
        if (res.fullDuration && res.fullDuration > 5) fullDuration = res.fullDuration;
      }
    } else if (playPlat === "qq") {
      const item = getQqTrackById(song.id);
      if (item) {
        const res = await qqResolveAudio(item);
        url = res.url;
        label = res.qualityLabel;
        actualKey = res.qualityKey;
        requestedKey = res.requestedQualityKey;
        isTrial = Boolean(res.trial);
        trialStart = res.trialStart ?? 0;
        trialEnd = res.trialEnd ?? 0;
        if (res.needsTierRecheck) recheckAltAccountTierAsync("qq");
        if (res.fullDuration && res.fullDuration > 5) fullDuration = res.fullDuration;
      }
    } else if (playPlat === "spotify") {
      const item = getSpotifyTrackById(song.id);
      if (item) {
        const res = await spotifyResolveAudio(item);
        url = res.url;
        label = res.qualityLabel;
        actualKey = res.qualityKey;
        requestedKey = res.requestedQualityKey;
        if (res.url && syncSpotifyAccountPremiumRuntime(true)) refreshAltTierViews();
        if (res.fullDuration && res.fullDuration > 5) fullDuration = res.fullDuration;
      }
    }
    if (nowSong?.id !== song.id) return;
    if (!url) {
      notify(`${PLATFORM_META[playPlat].shortName}该档位暂不可用`);
      return;
    }
    if (activePlaybackOrigin && activePlaybackOrigin.trackId === song.id) {
      activePlaybackOrigin = {
        ...activePlaybackOrigin,
        unlockedBy,
      };
    }
    configureActiveTrial({
      trackId: song.id,
      isTrial,
      startSec: trialStart,
      endSec: trialEnd,
      fullDurationSec: fullDuration,
      streamUrl: url,
    });
    const resolvedKey = actualKey || (isTrial ? "128" : prefInfo.key);
    const resolvedLabel = isTrial ? "试听" : label || qualityLabelForPlatformKey(playPlat, resolvedKey) || "标准";
    const targetKey = requestedKey || resolvedKey;
    const downgraded = !isTrial && ((!prefInfo.isAuto && resolvedKey !== prefInfo.key) || resolvedKey !== targetKey);
    activeTrackQuality = {
      trackId: song.id,
      plat: playPlat,
      prefKey: prefInfo.key,
      prefLabel: prefInfo.label,
      isAutoPref: prefInfo.isAuto,
      targetKey,
      targetLabel: qualityLabelForPlatformKey(playPlat, targetKey) || prefInfo.label,
      actualKey: resolvedKey,
      actualLabel: resolvedLabel,
      downgraded,
      trial: isTrial,
    };
    activeLevelLabel = resolvedLabel;
    syncPlayerBar();
    if (isTrial) notify(`「${song.name}」当前档位为试听片段`);
    else if (downgraded && !prefInfo.isAuto) {
      notify(`「${prefInfo.label}」本曲暂不支持，已临时以「${resolvedLabel}」播放（切歌自动恢复）`);
    }
    renderDetail();
    songAudio.src = url;
    songAudio.addEventListener(
      "loadedmetadata",
      () => {
        if (nowSong?.id !== song.id) return;
        const playable = effectiveTrialPlayableSec();
        const maxAt = playable > 5 ? Math.max(0, playable - 1) : (songAudio.duration || at);
        if (at > 0) songAudio.currentTime = Math.min(at, maxAt);
        if (wasPlaying) startPlayback();
      },
      { once: true },
    );
    return;
  }

  const targetLevel = resolveNeteaseTargetLevel({
    pref: getNeteaseQualityPref(),
    accountTier,
    songMax: songMaxLevel.get(song.id) ?? null,
  });
  const audio = await resolveAudio(song.id, {
    fee: effectiveTrackFee(song),
    accountTier,
    targetLevel,
  });
  if (nowSong?.id !== song.id) return;
  if (!audio.url) {
    notify(`「${prefInfo.label}」没有可用地址`);
    return;
  }
  const neTrialEnd =
    audio.trialEnd && audio.trialEnd > (audio.trialStart ?? 0)
      ? audio.trialEnd
      : audio.trial && audio.streamDurationSec && audio.streamDurationSec > 5
        ? (audio.trialStart ?? 0) + audio.streamDurationSec
        : 0;
  configureActiveTrial({
    trackId: song.id,
    isTrial: Boolean(audio.trial),
    startSec: audio.trialStart,
    endSec: neTrialEnd,
    fullDurationSec: song.duration > 5 ? song.duration : 0,
    streamUrl: audio.url,
  });
  const actualKey = audio.level || targetLevel;
  const actualLabel = audio.trial ? "试听" : qualityLabelOf(actualKey) || "标准";
  const reqKey = audio.requestedLevel ?? targetLevel;
  const downgraded = !audio.trial && ((!prefInfo.isAuto && actualKey !== prefInfo.key) || actualKey !== reqKey);
  activeTrackQuality = {
    trackId: song.id,
    plat: "netease",
    prefKey: prefInfo.key,
    prefLabel: prefInfo.label,
    isAutoPref: prefInfo.isAuto,
    targetKey: reqKey,
    targetLabel: qualityLabelOf(reqKey) || prefInfo.label,
    actualKey,
    actualLabel,
    downgraded,
    trial: Boolean(audio.trial),
  };
  activeLevelLabel = actualLabel;
  syncPlayerBar();
  if (audio.trial) notify(`「${prefInfo.label}」需要会员，只播放试听片段`);
  else if (downgraded && !prefInfo.isAuto) {
    notify(`「${prefInfo.label}」本曲暂不支持，已临时以「${actualLabel}」播放（切歌自动恢复）`);
  } else if (downgraded && prefInfo.isAuto) {
    notify(`本曲最高支持「${actualLabel}」，已自动适配`);
  }
  renderDetail();
  songAudio.src = audio.url;
  songAudio.addEventListener(
    "loadedmetadata",
    () => {
      if (nowSong?.id !== song.id) return;
      const playable = effectiveTrialPlayableSec();
      const maxAt = playable > 5 ? Math.max(0, playable - 1) : (songAudio.duration || at);
      if (at > 0) songAudio.currentTime = Math.min(at, maxAt);
      if (wasPlaying) startPlayback();
    },
    { once: true },
  );
}

function openModal(kind: NonNullable<typeof modal>) {
  if (!ready) return;
  dismissOverlays("modal");
  if (!modal) {
    previousFocus = document.activeElement as HTMLElement;
    modalSiblings = [...$("#stage").children]
      .filter(
        (node): node is HTMLElement =>
          node instanceof HTMLElement && node.id !== "modal-root",
      )
      .map((node) => ({ node, inert: node.inert }));
    modalSiblings.forEach(({ node }) => (node.inert = true));
  }
  modalClosing = false;
  modal = kind;
  searchQuery = "";
  searchCommittedQuery = "";
  searchLoading = false;
  searchComposing = false;
  searchSeq += 1;
  window.clearTimeout(songTimer);
  window.clearTimeout(searchSkeletonTimer);
  if (kind === "saved") {
    const primary = activePrimaryPlatform();
    if (activeSavedPlatform !== primary) switchSavedPlatform(primary);
    void syncLikedForPlatform(primary, false);
  }
  if (kind === "search") {
    spotlightSearchScope = "all";
    artistResults = [];
    if (guessSongs.length) preloadCoverAccents(guessSongs.map((t) => covers.get(t.id) ?? t.cover), 16);
    const allHist = getPlayHistoryView("all");
    if (allHist.length) preloadCoverAccents(allHist.map((t) => covers.get(t.id) ?? t.cover), 24);
  }
  filter = "全部档案";
  audio.play("page-open");
  renderModal();
}
function closeModal(afterClose?: () => void) {
  if (!modal) {
    afterClose?.();
    return;
  }
  if (modalClosing) return;
  modalClosing = true;
  searchSeq += 1;
  window.clearTimeout(songTimer);
  window.clearTimeout(searchSkeletonTimer);
  searchLoading = false;
  searchComposing = false;
  closeQualityMenu();
  audio.play("page-close");
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    modal = null;
    modalClosing = false;
    resetSavedVirtualState();
    $("#modal-root").replaceChildren();
    modalTransition = undefined;
    modalSiblings.forEach(({ node, inert }) => (node.inert = inert));
    modalSiblings = [];
    $("#archive-ui").inert = mode !== "archive" || Boolean(workbench?.enabled);
    $("#detail-ui").inert = mode !== "detail";
    previousFocus?.focus({ preventScroll: true });
    afterClose?.();
  };
  modalTransition!.hide(!motionActive("surfaceTransitions"), finish);
  // 兜底：快速收尾，不卡住弹窗切换
  window.setTimeout(finish, 260);
}
const SEARCH_HISTORY_KEY = "rhine-search-history";
const SEARCH_CACHE_TTL_MS = 5 * 60_000;
const SEARCH_CACHE_MAX = 32;
type SpotlightSearchScope = "all" | "songs" | "artists";
const searchResultCache = new Map<string, { at: number; items: Track[] }>();
const artistSearchCache = new Map<string, { at: number; items: ArtistSummary[] }>();
let spotlightSearchScope: SpotlightSearchScope = "all";
let artistResults: ArtistSummary[] = [];
let searchFocusIdx = -1;
let searchLoading = false;
let searchSeq = 0;
let searchCommittedQuery = "";
let searchComposing = false;
let searchSkeletonTimer = 0;
let searchStaggerTimer = 0;

function setSearchBusyUI(busy: boolean, queryLabel?: string) {
  const bar = document.querySelector<HTMLElement>(".spotlight-modal .spotlight-bar");
  const list = document.getElementById("search-results");
  if (bar) bar.classList.toggle("is-loading", busy);
  if (list) list.classList.toggle("is-searching", busy);
  if (busy && queryLabel) {
    const headLabel = document.getElementById("spotlight-head-label");
    if (headLabel) {
      headLabel.hidden = false;
      headLabel.textContent = `搜索结果 · 「${queryLabel}」`;
    }
    const countEl = document.getElementById("result-count");
    if (countEl) countEl.textContent = `正在检索「${queryLabel}」…`;
  }
}

function triggerSearchListStagger(list: HTMLElement | null) {
  if (!list || !motionActive("surfaceTransitions")) return;
  list.classList.remove("is-stagger-enter");
  void list.offsetWidth;
  list.classList.add("is-stagger-enter");
  window.clearTimeout(searchStaggerTimer);
  searchStaggerTimer = window.setTimeout(() => {
    list.classList.remove("is-stagger-enter");
  }, 520);
}

function renderSearchSkeletonRows(count = 6): string {
  return Array.from(
    { length: count },
    () =>
      `<div class="m-row-skeleton" aria-hidden="true">` +
      `<span class="m-skel-cover"></span>` +
      `<span class="m-skel-meta"><span class="m-skel-line is-title"></span><span class="m-skel-line is-sub"></span></span>` +
      `</div>`,
  ).join("");
}

/** 展示搜索/推荐列表前预提首屏 8 首封面氛围主色（限时竞速 280ms，确保列表落位时背景光效已就绪且不拖慢响应） */
async function warmSearchAccents(tracks: Track[], maxWaitMs = 280): Promise<void> {
  if (!tracks.length) return;
  const coverUrls = tracks.map((t) => covers.get(t.id) ?? t.cover).filter((u): u is string => Boolean(u));
  if (!coverUrls.length) return;
  warmImageUrls(coverUrls, 96, 14);
  if (!prefs.albumAccent) return;
  const topUrls = coverUrls.slice(0, 8);
  const missingTop = topUrls.filter((u) => !albumColorCache.has(accentCacheKey(u)));
  preloadCoverAccents(coverUrls.slice(8), 24);
  if (!missingTop.length) return;
  await Promise.race([
    Promise.allSettled(missingTop.map((u) => extractCoverAccent(u))),
    new Promise<void>((resolve) => window.setTimeout(resolve, maxWaitMs)),
  ]);
}

function triggerSpotlightSearch(rawQuery: string, opts: { debounceMs?: number } = {}) {
  const debounceMs = opts.debounceMs ?? 320;
  const trimmed = rawQuery.trim();
  window.clearTimeout(songTimer);
  window.clearTimeout(searchSkeletonTimer);
  const seq = ++searchSeq;

  if (!trimmed) {
    searchLoading = false;
    searchCommittedQuery = "";
    songResults = [];
    artistResults = [];
    setSearchBusyUI(false);
    if (modal === "search") renderResults(true);
    return;
  }

  // 立即更新顶部栏状态（隐藏标签、显示当前关键词），但保留现有列表不清空防闪烁
  renderSearchHistoryBar();
  const tabsEl = document.getElementById("spotlight-tabs");
  const headLabel = document.getElementById("spotlight-head-label");
  const scopeTabsEl = document.getElementById("spotlight-scope-tabs");
  const refreshBtn = document.getElementById("spotlight-refresh");
  const histBar = document.getElementById("history-plat-bar");
  const cpBanner = document.getElementById("cross-plat-banner");
  if (tabsEl) tabsEl.hidden = true;
  if (refreshBtn) refreshBtn.hidden = true;
  if (histBar) histBar.hidden = true;
  if (cpBanner) cpBanner.hidden = true;
  if (scopeTabsEl) scopeTabsEl.hidden = false;
  if (headLabel) {
    headLabel.hidden = false;
    headLabel.textContent = `搜索结果 · 「${trimmed}」`;
  }

  // 同平台同关键词命中近期缓存：0ms 瞬出且免重复网络请求
  const platKey = activeArtistPlatform();
  const cacheKey = `${platKey}::${trimmed.toLowerCase()}`;
  const cached = searchResultCache.get(cacheKey);
  const cachedArtists = artistSearchCache.get(cacheKey);
  if (
    cached &&
    Date.now() - cached.at < SEARCH_CACHE_TTL_MS &&
    cachedArtists &&
    Date.now() - cachedArtists.at < SEARCH_CACHE_TTL_MS
  ) {
    searchLoading = false;
    songResults = cached.items;
    artistResults = cachedArtists.items;
    searchCommittedQuery = trimmed;
    setSearchBusyUI(false);
    void warmSearchAccents(cached.items, 120).then(() => {
      if (seq !== searchSeq || modal !== "search") return;
      renderResults(true);
    });
    return;
  }

  searchLoading = true;
  setSearchBusyUI(true, trimmed);

  // 仅当当前列表完全没有行元素时，延迟 180ms 显示柔和骨架占位，避免快请求一闪而过
  const host = document.getElementById("search-results");
  if (host && !host.querySelector(".m-row") && !host.querySelector(".sp-artist-chip")) {
    searchSkeletonTimer = window.setTimeout(() => {
      if (seq !== searchSeq || !searchLoading || modal !== "search") return;
      const curHost = document.getElementById("search-results");
      if (curHost && !curHost.querySelector(".m-row") && !curHost.querySelector(".sp-artist-chip")) {
        curHost.innerHTML = renderSearchSkeletonRows(6);
      }
    }, 180);
  }

  const execute = async () => {
    const [items, artists] = await Promise.all([
      fetchSongSearchResults(trimmed),
      searchArtists(trimmed, platKey, 12).catch(() => [] as ArtistSummary[]),
    ]);
    if (seq !== searchSeq || modal !== "search") return;
    if (searchResultCache.size >= SEARCH_CACHE_MAX) {
      const oldestKey = searchResultCache.keys().next().value;
      if (oldestKey) searchResultCache.delete(oldestKey);
    }
    if (artistSearchCache.size >= SEARCH_CACHE_MAX) {
      const oldestKey = artistSearchCache.keys().next().value;
      if (oldestKey) artistSearchCache.delete(oldestKey);
    }
    searchResultCache.set(cacheKey, { at: Date.now(), items });
    artistSearchCache.set(cacheKey, { at: Date.now(), items: artists });
    const artistAvatarUrls = artists.slice(0, 4).map((a) => a.avatar).filter((u): u is string => Boolean(u));
    if (artistAvatarUrls.length) warmImageUrls(artistAvatarUrls, 180, 4);
    await warmSearchAccents(items, 280);
    if (seq !== searchSeq || modal !== "search") return;
    window.clearTimeout(searchSkeletonTimer);
    songResults = items;
    artistResults = artists;
    searchCommittedQuery = trimmed;
    searchLoading = false;
    setSearchBusyUI(false);
    renderResults(true);
  };

  if (debounceMs <= 0) {
    void execute();
  } else {
    songTimer = window.setTimeout(() => {
      void execute();
    }, debounceMs);
  }
}

function loadSearchHistory(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SEARCH_HISTORY_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string" && v.trim().length > 0).slice(0, 8) : [];
  } catch {
    return [];
  }
}

function pushSearchHistory(term: string) {
  const clean = term.trim();
  if (!clean) return;
  const next = [clean, ...loadSearchHistory().filter((v) => v !== clean)].slice(0, 8);
  try {
    localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

function clearSearchHistory() {
  try {
    localStorage.removeItem(SEARCH_HISTORY_KEY);
  } catch {
    /* ignore */
  }
  renderSearchHistoryBar();
}

function renderSearchHistoryBar() {
  const host = document.getElementById("search-history-bar");
  if (!host) return;
  const list = loadSearchHistory();
  if (!list.length || searchQuery.trim()) {
    host.hidden = true;
    host.innerHTML = "";
    return;
  }
  host.hidden = false;
  host.innerHTML =
    `<span class="sh-label">最近搜索</span>` +
    `<div class="sh-chips">${list.map((q) => `<button type="button" class="sh-chip" data-history-q="${escapeHtml(q)}">${escapeHtml(q)}</button>`).join("")}</div>` +
    `<button type="button" class="sh-clear" data-action="clear-history" title="清空搜索记录">清空</button>`;
}

function syncSearchClearButton() {
  const btn = document.getElementById("search-clear-btn");
  if (btn) btn.hidden = !searchQuery.trim();
}

function applySearchFocus(nextIdx: number) {
  const rows = [...document.querySelectorAll<HTMLElement>("#search-results .m-row")];
  if (!rows.length) {
    searchFocusIdx = -1;
    return;
  }
  searchFocusIdx = ((nextIdx % rows.length) + rows.length) % rows.length;
  rows.forEach((row, i) => row.classList.toggle("kbd-focus", i === searchFocusIdx));
  rows[searchFocusIdx]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function renderModernTrackRow(
  track: Track,
  index: number,
  kind: "song" | "guess" | "history",
  opts: { showPlatformBadge?: boolean } = {},
): string {
  const artSrc = thumbUrl(track.cover ?? covers.get(track.id), 96) ?? "";
  const art = artSrc
    ? `<img class="m-cover" src="${escapeHtml(artSrc)}" alt="" loading="lazy" decoding="async"/>`
    : `<span class="m-cover m-cover--empty">♪</span>`;
  const liked = isTrackLiked(track.id);
  const playing = nowSong?.id === track.id;
  const trackPlat = platformOfTrackId(track.id);
  const curPlat = activePrimaryPlatform();
  const crossPlat = trackPlat !== curPlat;
  const platMeta = PLATFORM_META[trackPlat];
  const showPlatTag = crossPlat || Boolean(opts.showPlatformBadge);
  const platBadgeHtml = showPlatTag
    ? `<span class="plat-origin-tag" style="--plat-accent:${platMeta.accentHex}" title="来源：${platMeta.name}"><i aria-hidden="true"></i>${platMeta.shortName}</span>`
    : "";
  const artistHtml = renderClickableArtistHtml(track.artist, platformForTrackArtist(track));
  const subHtml = track.album ? `${artistHtml} · ${escapeHtml(track.album)}` : artistHtml;
  const timeText = track.duration > 0 ? fmtTrackTime(track.duration) : "--:--";
  const curName = PLATFORM_META[curPlat].shortName;
  const actionsHtml = crossPlat
    ? `<button type="button" class="q-action is-cross-search" data-m-action="cross-search" data-track-kind="${kind}" data-track-idx="${index}" title="在 ${curName} 搜索同名歌曲" aria-label="在 ${curName} 搜索同名歌曲">⌕ 搜同名</button>` +
      `<button type="button" class="q-action${liked ? " on" : ""}" data-m-action="like" data-track-kind="${kind}" data-track-idx="${index}" title="${liked ? "取消喜欢" : "加入原平台喜欢"}" aria-label="${liked ? "取消喜欢" : "加入原平台喜欢"}">${liked ? QUEUE_GLYPH_LIKE_ON : QUEUE_GLYPH_LIKE}</button>`
    : `<button type="button" class="q-action" data-m-action="play" data-track-kind="${kind}" data-track-idx="${index}" title="立即播放" aria-label="立即播放">${QUEUE_GLYPH_PLAY}</button>` +
      `<button type="button" class="q-action" data-m-action="next" data-track-kind="${kind}" data-track-idx="${index}" title="下一首播放" aria-label="下一首播放">${QUEUE_GLYPH_NEXT}</button>` +
      `<button type="button" class="q-action${liked ? " on" : ""}" data-m-action="like" data-track-kind="${kind}" data-track-idx="${index}" title="${liked ? "取消喜欢" : "加入我喜欢"}" aria-label="${liked ? "取消喜欢" : "加入我喜欢"}">${liked ? QUEUE_GLYPH_LIKE_ON : QUEUE_GLYPH_LIKE}</button>`;
  const extraStyle = crossPlat ? `--row-i:${index};--plat-accent:${platMeta.accentHex}` : `--row-i:${index}`;
  return (
    `<div class="m-row${playing ? " is-playing" : ""}${crossPlat ? " is-cross-platform" : ""}" data-track-kind="${kind}" data-track-idx="${index}"${crossPlat ? ' data-cross-plat="1"' : ""}${rowAccentAttrs(artSrc, extraStyle)}>` +
    `<button type="button" class="m-row-main" data-${kind}="${index}"${crossPlat ? ` data-cross-plat="1" title="来自 ${platMeta.name}，双击在 ${curName} 搜索同名歌曲"` : ""}>` +
    `${art}` +
    `<span class="m-meta">` +
    `<span class="m-title-line"><strong class="m-title">${escapeHtml(track.name)}</strong>${platBadgeHtml}${vipBadge(effectiveTrackFee(track), track.id)}</span>` +
    `<span class="m-sub">${subHtml}</span>` +
    `</span>` +
    `<span class="m-time">${timeText}</span>` +
    `</button>` +
    `<span class="q-actions m-actions">${actionsHtml}</span>` +
    `</div>`
  );
}

function renderSavedHeroCover(): string {
  const pics: string[] = [];
  for (const id of saved) {
    const src = thumbUrl(savedMeta.get(id)?.cover ?? covers.get(id), 180);
    if (src && !pics.includes(src)) pics.push(src);
    if (pics.length >= 4) break;
  }
  if (!pics.length) return `<div class="saved-hero-art is-empty">♥</div>`;
  if (pics.length < 4) {
    return `<div class="saved-hero-art"><img src="${escapeHtml(pics[0])}" alt="" decoding="async" /></div>`;
  }
  return `<div class="saved-hero-art is-grid">${pics.map((u) => `<img src="${escapeHtml(u)}" alt="" decoding="async" />`).join("")}</div>`;
}

/* ---- Ctrl+K 全站极简命令面板 ---- */
type PaletteCommand = {
  id: string;
  icon: string;
  title: string;
  desc: string;
  group: string;
  keywords: string;
  kbd?: string;
  run: () => void;
};
let cmdFocusIdx = 0;

function getPaletteCommands(query: string): PaletteCommand[] {
  const all: PaletteCommand[] = [
    {
      id: "immersive-lyrics",
      icon: "✦",
      title: immersiveLyrics.isOpen ? "退出沉浸式电影歌词" : "打开沉浸式电影歌词",
      desc: "CineType 动态排印舞台 · 逐词/逐行音画联动",
      group: "播放",
      keywords: "immersive lyric cinetype 沉浸 歌词 全屏 动效 电影",
      run: () => {
        closeModal();
        toggleImmersiveLyrics();
      },
    },
    {
      id: "theme-toggle",
      icon: prefs.colorTheme === "dark" ? "☀" : "☾",
      title: prefs.colorTheme === "dark" ? "切换至亮色主题" : "切换至暗色主题",
      desc: "暖白纸感与暗夜玻璃实时过渡",
      group: "外观",
      keywords: "theme dark light 主题 亮色 暗色 夜间 黑色",
      run: () => {
        const next = prefs.colorTheme === "dark" ? "light" : "dark";
        applyColorThemeFast(next);
        notify(next === "dark" ? "已切换至暗色主题" : "已切换至亮色主题");
      },
    },
    {
      id: "play-pause",
      icon: songAudio.paused ? "▶" : "❚❚",
      title: songAudio.paused ? "播放当前曲目" : "暂停播放",
      desc: nowSong ? `${nowSong.name} · ${nowSong.artist}` : "播放选中磁带",
      group: "播放",
      keywords: "play pause 播放 暂停",
      kbd: "Space",
      run: () => toggleSongPlay(),
    },
    {
      id: "next-track",
      icon: "⏭",
      title: "切换下一首",
      desc: "跳至播放队列中的下一首曲目",
      group: "播放",
      keywords: "next 下一首 切歌",
      run: () => {
        stepQueueTrack(1);
      },
    },
    {
      id: "prev-track",
      icon: "⏮",
      title: "切换上一首",
      desc: "返回播放队列中的上一首曲目",
      group: "播放",
      keywords: "prev 上一首",
      run: () => {
        stepQueueTrack(-1);
      },
    },
    {
      id: "toggle-compact",
      icon: playerCompact ? "⤢" : "⤡",
      title: playerCompact ? "展开底部播放条" : "收起底部播放条为迷你胶囊",
      desc: "在完整控制条与极简迷你胶囊之间切换",
      group: "界面",
      keywords: "compact bar 收起 展开 迷你 播放条",
      run: () => setPlayerCompact(!playerCompact),
    },
    {
      id: "toggle-trans",
      icon: "译",
      title: prefs.showLyricTranslation ? "隐藏双语歌词翻译" : "开启双语歌词翻译",
      desc: "特写界面实时生效",
      group: "歌词",
      keywords: "lyrics translation 歌词 翻译 双语",
      run: () => {
        prefs.showLyricTranslation = !prefs.showLyricTranslation;
        savePrefs();
        notify(prefs.showLyricTranslation ? "已开启双语歌词翻译" : "已隐藏歌词翻译");
      },
    },
    {
      id: "toggle-blur",
      icon: "◎",
      title: prefs.lyricFocusBlur ? "关闭歌词景深聚焦" : "开启歌词景深聚焦",
      desc: "当前句锐利突出，远行轻柔虚化（悬停即时清晰）",
      group: "歌词",
      keywords: "lyrics blur focus 歌词 景深 虚化 聚焦",
      run: () => {
        prefs.lyricFocusBlur = !prefs.lyricFocusBlur;
        savePrefs();
        notify(prefs.lyricFocusBlur ? "已开启歌词景深聚焦" : "已关闭歌词景深聚焦");
      },
    },
    {
      id: "lyric-motion-cycle",
      icon: "〰",
      title: `切换歌词曲线（当前：${prefs.lyricMotion === "spring" ? "弹性瀑布" : prefs.lyricMotion === "silk" ? "丝绸缓流" : "干脆节拍"}）`,
      desc: "在弹性瀑布 / 丝绸缓流 / 干脆节拍之间切换",
      group: "歌词",
      keywords: "lyrics motion curve spring silk crisp 歌词 曲线 弹性 丝绸 节拍",
      run: () => {
        const order = ["spring", "silk", "crisp"] as const;
        const labels = { spring: "弹性瀑布", silk: "丝绸缓流", crisp: "干脆节拍" } as const;
        const next = order[(order.indexOf(prefs.lyricMotion) + 1) % order.length];
        prefs.lyricMotion = next;
        savePrefs();
        notify(`歌词切换曲线：${labels[next]}`);
      },
    },
    {
      id: "queue-toggle",
      icon: "≡",
      title: "呼出 / 收起左侧播放队列",
      desc: `当前队列共 ${queue.length} 首曲目`,
      group: "界面",
      keywords: "queue list 队列 列表 侧边栏",
      kbd: "Q",
      run: () => toggleQueuePanel(),
    },
    {
      id: "src-daily",
      icon: "✦",
      title: "切换音源：每日推荐",
      desc: "载入今日个性推荐到 3D 磁带阵列",
      group: "音源",
      keywords: "daily 每日推荐 音源",
      run: () => void switchSource("daily"),
    },
    {
      id: "src-radar",
      icon: "✦",
      title: "切换音源：雷达歌单",
      desc: "载入私人雷达推荐曲目",
      group: "音源",
      keywords: "radar 雷达 音源",
      run: () => void switchSource("radar"),
    },
    {
      id: "src-roam",
      icon: "✦",
      title: "切换音源：漫游（私人 FM）",
      desc: "无限流发现新曲目",
      group: "音源",
      keywords: "roam fm 漫游 音源",
      run: () => void switchSource("roam"),
    },
    {
      id: "src-heart",
      icon: "♥",
      title: "切换音源：心动模式",
      desc: "按当前曲风延展心动队列",
      group: "音源",
      keywords: "heart 心动 音源",
      run: () => void switchSource("heart"),
    },
    {
      id: "loop-single",
      icon: "↻",
      title: "播放模式：单曲循环",
      desc: "重复播放当前曲目",
      group: "模式",
      keywords: "loop single 单曲 循环",
      run: () => {
        setLoopMode("单曲循环");
        syncPlayerBar();
        renderQueuePanel();
        notify("播放模式：单曲循环");
      },
    },
    {
      id: "loop-shuffle",
      icon: "⇄",
      title: "播放模式：随机播放",
      desc: "随机顺序切歌",
      group: "模式",
      keywords: "shuffle random 随机 播放",
      run: () => {
        setLoopMode("随机播放");
        syncPlayerBar();
        renderQueuePanel();
        notify("播放模式：随机播放");
      },
    },
    {
      id: "loop-list",
      icon: "↺",
      title: "播放模式：列表循环",
      desc: "播完自动回到首曲",
      group: "模式",
      keywords: "loop list 列表 循环",
      run: () => {
        setLoopMode("列表循环");
        syncPlayerBar();
        renderQueuePanel();
        notify("播放模式：列表循环");
      },
    },
    {
      id: "sleep-15",
      icon: "☾",
      title: "睡眠定时：15 分钟后停止",
      desc: "到点自动暂停播放",
      group: "定时",
      keywords: "sleep timer 15 睡眠 定时 分钟",
      run: () => setSleepTimer(15),
    },
    {
      id: "sleep-30",
      icon: "☾",
      title: "睡眠定时：30 分钟后停止",
      desc: "到点自动暂停播放",
      group: "定时",
      keywords: "sleep timer 30 睡眠 定时 分钟",
      run: () => setSleepTimer(30),
    },
    {
      id: "sleep-after",
      icon: "☾",
      title: "睡眠定时：播完本首停止",
      desc: "当前曲目结束后自动暂停",
      group: "定时",
      keywords: "sleep after track 播完 停止 定时",
      run: () => setSleepTimer("after-track"),
    },
    {
      id: "sleep-off",
      icon: "×",
      title: "关闭睡眠定时",
      desc: "取消当前倒计时",
      group: "定时",
      keywords: "sleep off cancel 关闭 取消 定时",
      run: () => setSleepTimer("off"),
    },
    {
      id: "open-saved",
      icon: "♥",
      title: "打开我喜欢的音乐",
      desc: `查看全部 ${saved.size} 首收藏曲目`,
      group: "页面",
      keywords: "saved liked 收藏 喜欢",
      run: () => openModal("saved"),
    },
    {
      id: "open-settings",
      icon: "◷",
      title: "打开偏好设置",
      desc: "自定义歌词、侧边栏与画质选项",
      group: "页面",
      keywords: "settings preferences 设置 偏好",
      run: () => openModal("settings"),
    },
  ];
  const q = query.trim().toLowerCase();
  const matched = q
    ? all.filter((item) => `${item.title} ${item.desc} ${item.group} ${item.keywords}`.toLowerCase().includes(q))
    : all;
  if (q) {
    matched.push({
      id: "fallback-search",
      icon: "⌕",
      title: `去曲库搜索「${query.trim()}」`,
      desc: "打开 Spotlight 搜索并查找相关歌曲、歌手或专辑",
      group: "搜索",
      keywords: "",
      kbd: "↵",
      run: () => {
        const term = query.trim();
        openModal("search");
        searchQuery = term;
        const input = document.getElementById("archive-search") as HTMLInputElement | null;
        if (input) input.value = term;
        syncSearchClearButton();
        triggerSpotlightSearch(term, { debounceMs: 0 });
      },
    });
  }
  return matched;
}

let activeCommands: PaletteCommand[] = [];
function renderCommandResults() {
  const host = document.getElementById("cmd-list");
  if (!host) return;
  activeCommands = getPaletteCommands(searchQuery);
  cmdFocusIdx = activeCommands.length ? 0 : -1;
  host.innerHTML = activeCommands
    .map(
      (cmd, idx) =>
        `<button type="button" class="cmd-row${idx === cmdFocusIdx ? " kbd-focus" : ""}" data-cmd-idx="${idx}">` +
        `<span class="cmd-icon" aria-hidden="true">${cmd.icon}</span>` +
        `<span class="cmd-meta"><strong>${escapeHtml(cmd.title)}</strong><span>${escapeHtml(cmd.desc)}</span></span>` +
        `<span class="cmd-group-tag">${escapeHtml(cmd.group)}</span>` +
        (cmd.kbd ? `<span class="cmd-kbd">${escapeHtml(cmd.kbd)}</span>` : "") +
        `</button>`,
    )
    .join("");
  const countEl = document.getElementById("result-count");
  if (countEl) countEl.textContent = `${activeCommands.length} 项可用操作`;
}

function applyCommandFocus(nextIdx: number) {
  const rows = [...document.querySelectorAll<HTMLElement>("#cmd-list .cmd-row")];
  if (!rows.length) {
    cmdFocusIdx = -1;
    return;
  }
  cmdFocusIdx = ((nextIdx % rows.length) + rows.length) % rows.length;
  rows.forEach((row, i) => row.classList.toggle("kbd-focus", i === cmdFocusIdx));
  rows[cmdFocusIdx]?.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function executePaletteCommand(index: number) {
  const cmd = activeCommands[index];
  if (!cmd) return;
  if (cmd.id === "open-saved" || cmd.id === "open-settings" || cmd.id === "fallback-search") {
    cmd.run();
    return;
  }
  closeModal(() => cmd.run());
}

function syncSpotlightTabPill() {
  const tabs = document.getElementById("spotlight-tabs");
  if (!tabs || tabs.hidden) return;
  let pill = tabs.querySelector<HTMLElement>(".spotlight-tab-pill");
  if (!pill) {
    pill = document.createElement("i");
    pill.className = "spotlight-tab-pill";
    pill.setAttribute("aria-hidden", "true");
    tabs.prepend(pill);
  }
  const active = tabs.querySelector<HTMLElement>(".spotlight-tab.active");
  if (!active) return;
  pill.style.width = `${active.offsetWidth}px`;
  pill.style.transform = `translate3d(${active.offsetLeft}px, 0, 0)`;
}

function renderModal() {
  if (!modal) return;
  modalTransition?.dispose();
  searchFocusIdx = -1;
  if (modal === "settings") {
    $("#modal-root").innerHTML =
      `<div class="modal-backdrop"><section class="terminal-modal settings-modal" role="dialog" aria-modal="true" aria-label="设置">${settingsMarkup()}</section></div>`;
    if (settingsTab === "mods") {
      const body = document.getElementById("settings-body");
      if (body) {
        bindSourceModsSettingsEvents(body, {
          onNotify: (msg) => notify(msg),
          onRefresh: () => refreshSettingsPane(true),
        });
      }
    }
    requestAnimationFrame(() => {
      syncSettingsNavPill();
      syncSettingsSegSliders(false);
    });
  } else if (modal === "command") {
    $("#modal-root").innerHTML =
      `<div class="modal-backdrop"><section class="terminal-modal cmd-modal" role="dialog" aria-modal="true" aria-label="命令面板">` +
      `<div class="spotlight-bar">` +
      `<div class="spotlight-input-wrap">` +
      `<span class="spotlight-icon" aria-hidden="true">⌘</span>` +
      `<input id="archive-search" type="search" autocomplete="off" placeholder="输入命令（主题 / 定时 / 音源 / 歌词 / 模式）或直接搜歌…" aria-label="命令面板"/>` +
      `</div>` +
      `<span class="spotlight-bar-sep" aria-hidden="true"></span>` +
      `<button type="button" class="spotlight-dismiss-btn" data-action="close-modal" aria-label="关闭命令面板" title="关闭窗口 (ESC)">ESC</button>` +
      `</div>` +
      `<div id="cmd-list" class="cmd-list"></div>` +
      `<div class="spotlight-foot"><span id="result-count"></span><span class="spotlight-kbd"><kbd>↑</kbd><kbd>↓</kbd> 选择 <kbd>↵</kbd> 执行 <kbd>ESC</kbd> 关闭</span></div>` +
      `</section></div>`;
  } else if (modal === "search") {
    const histTotal = totalPlayHistoryCount();
    const clearGlyph =
      '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 6H9.2a2 2 0 0 0-1.5.7L3 12l4.7 5.3a2 2 0 0 0 1.5.7H21a1.5 1.5 0 0 0 1.5-1.5v-9A1.5 1.5 0 0 0 21 6Z"/><path d="m17 10-4 4m0-4 4 4"/></svg>';
    $("#modal-root").innerHTML =
      `<div class="modal-backdrop"><section class="terminal-modal spotlight-modal" role="dialog" aria-modal="true" aria-label="搜索曲目">` +
      `<div class="spotlight-bar">` +
      `<div class="spotlight-input-wrap">` +
      `<span class="spotlight-icon" aria-hidden="true">⌕</span>` +
      `<input id="archive-search" type="search" autocomplete="off" placeholder="搜索歌曲、歌手或专辑…" aria-label="搜索歌曲、歌手或专辑"/>` +
      `<button type="button" id="search-clear-btn" class="spotlight-clear" data-action="clear-search" aria-label="清空搜索内容" title="清空当前搜索文字" hidden>${clearGlyph}<span>清空</span></button>` +
      `</div>` +
      `<span class="spotlight-bar-sep" aria-hidden="true"></span>` +
      `<button type="button" class="spotlight-dismiss-btn" data-action="close-modal" aria-label="关闭搜索窗口" title="关闭窗口 (ESC)">ESC</button>` +
      `<span class="spotlight-progress" id="spotlight-progress" aria-hidden="true"></span>` +
      `</div>` +
      `<div id="search-history-bar" class="search-history-bar" hidden></div>` +
      `<div class="spotlight-section-head" id="spotlight-head">` +
      `<div class="spotlight-tabs" id="spotlight-tabs" role="tablist">` +
      `<button type="button" class="spotlight-tab${spotlightEmptyTab === "guess" ? " active" : ""}" data-spotlight-tab="guess" role="tab" aria-selected="${spotlightEmptyTab === "guess"}">猜你喜欢</button>` +
      `<button type="button" class="spotlight-tab${spotlightEmptyTab === "history" ? " active" : ""}" data-spotlight-tab="history" role="tab" aria-selected="${spotlightEmptyTab === "history"}">最近播放${histTotal ? ` (${histTotal})` : ""}</button>` +
      `</div>` +
      `<span id="spotlight-head-label" hidden>猜你喜欢</span>` +
      `<div class="sp-scope-tabs" id="spotlight-scope-tabs" role="tablist" aria-label="搜索分类" hidden>` +
      `<button type="button" class="sp-scope-btn active" data-search-scope="all" role="tab" aria-selected="true">综合</button>` +
      `<button type="button" class="sp-scope-btn" data-search-scope="songs" role="tab" aria-selected="false">单曲</button>` +
      `<button type="button" class="sp-scope-btn" data-search-scope="artists" role="tab" aria-selected="false">歌手</button>` +
      `</div>` +
      `<button type="button" class="spotlight-chip-btn" id="spotlight-refresh" data-action="refresh-guess">↻ 换一批</button>` +
      `</div>` +
      `<div id="history-plat-bar" class="history-plat-bar" hidden></div>` +
      `<div id="cross-plat-banner" class="cross-plat-banner" hidden></div>` +
      `<div id="search-results" class="search-results modern-list"></div>` +
      `<div class="spotlight-foot"><span id="result-count"></span><span class="spotlight-kbd"><kbd>↑</kbd><kbd>↓</kbd> 选择 <kbd>↵</kbd> 播放/搜同名 <kbd>ESC</kbd> 关闭</span></div>` +
      `</section></div>`;
  } else {
    const curPlat = activeSavedPlatform;
    const primaryPlat = activePrimaryPlatform();
    const isCrossSaved = curPlat !== primaryPlat;
    const auth = loadMultiAuth();
    const isConnected =
      curPlat === "netease"
        ? Boolean(localStorage.getItem("cookie"))
        : Boolean(auth.accounts[curPlat]?.connected);
    const platName = PLATFORM_META[curPlat].name;
    const primaryName = PLATFORM_META[primaryPlat].name;
    const platPills = SAVED_PLATFORMS.filter((p) => {
      if (p === curPlat || p === primaryPlat) return true;
      if (p === "netease") return Boolean(localStorage.getItem("cookie")) || readSavedBucket("netease").ids.length > 0;
      return Boolean(auth.accounts[p]?.connected) || readSavedBucket(p).ids.length > 0;
    })
      .map((p) => {
        const meta = PLATFORM_META[p];
        const cnt = p === curPlat ? saved.size : readSavedBucket(p).ids.length;
        const isPrimary = p === primaryPlat;
        const curTag = isPrimary ? `<span class="plat-cur-tag">主源</span>` : "";
        return `<button type="button" class="saved-plat-pill${p === curPlat ? " active" : ""}${isPrimary ? " is-primary" : ""}" data-action="switch-saved-plat" data-saved-plat="${p}" style="--plat-accent:${meta.accentHex}"><i aria-hidden="true"></i><span>${meta.shortName}</span>${curTag}<b>${cnt}</b></button>`;
      })
      .join("");
    const crossBannerHtml = isCrossSaved
      ? `<div class="cross-plat-banner" style="--plat-accent:${PLATFORM_META[curPlat].accentHex}"><i class="cp-dot" aria-hidden="true"></i><span>当前主音源为 <strong>${primaryName}</strong> · 正在浏览 <strong>${platName}</strong> 收藏，不可跨端直播，双击曲目或点「搜同名」将在 ${primaryName} 搜索同名歌曲</span></div>`
      : "";
    $("#modal-root").innerHTML =
      `<div class="modal-backdrop"><section class="terminal-modal saved-modal" role="dialog" aria-modal="true" aria-label="我喜欢的音乐">` +
      `<div class="saved-hero">` +
      `<div id="saved-hero-art-slot">${renderSavedHeroCover()}</div>` +
      `<div class="saved-hero-body">` +
      `<div class="saved-hero-kicker">LIKED SONGS · ${isConnected ? `已同步 ${platName}` : `${platName}（未登录）`}${isCrossSaved ? " · 跨平台只读" : ""}</div>` +
      `<h2>我喜欢的音乐</h2>` +
      `<div class="saved-plat-tabs" role="tablist" aria-label="切换平台收藏库">${platPills}</div>` +
      `<div class="saved-hero-actions">` +
      `<button type="button" class="hero-btn primary" data-action="play-all-saved"${isCrossSaved ? ` disabled title="当前主音源为 ${primaryName}，不支持跨端播放全部"` : ""}>▶ 播放全部</button>` +
      `<button type="button" class="hero-btn ghost" data-action="shuffle-saved"${isCrossSaved ? ` disabled title="当前主音源为 ${primaryName}，不支持跨端随机播放"` : ""}>⇄ 随机播放</button>` +
      `<label class="saved-filter-box"><span aria-hidden="true">⌕</span><input id="archive-search" type="search" autocomplete="off" placeholder="筛选歌名或歌手…" aria-label="筛选我喜欢的音乐"/><button type="button" id="search-clear-btn" class="spotlight-clear small" data-action="clear-search" aria-label="清空筛选内容" hidden>清空</button></label>` +
      `</div></div>` +
      `<button type="button" class="settings-close-btn modal-close-pill" data-action="close-modal" aria-label="关闭窗口" title="关闭 (ESC)">×</button>` +
      `</div>` +
      `${crossBannerHtml}` +
      `<div id="search-results" class="search-results modern-list"></div>` +
      `<div class="spotlight-foot"><span id="result-count"></span><span class="spotlight-kbd">${isCrossSaved ? `跨平台收藏不可直接播放 · 双击曲目将在 ${primaryName} 搜索同名歌曲` : "点歌可加入下一首，右侧圆钮支持立即播放与取消喜欢"}</span></div>` +
      `</section></div>`;
  }
  const backdrop = $(".modal-backdrop");
  backdrop.hidden = true;
  modalTransition = new SurfaceTransition(backdrop, $(".terminal-modal"));
  modalTransition.show(!motionActive("surfaceTransitions"));
  if (modal === "settings") updateQualitySummary();
  // 打开收藏时重新同步当前活跃平台的云端喜欢曲库（四平台统一支持）
  if (modal === "saved" && isPlatformLoggedIn(activeSavedPlatform)) {
    savedSyncing = true;
    void syncLikedForPlatform(activeSavedPlatform, true).then((ok) => {
      savedSyncing = false;
      if (modal === "saved") renderResults();
      if (!ok) notify(`${PLATFORM_META[activeSavedPlatform].name}云端喜欢未同步成功，请确认登录态是否有效`);
    });
  }
  if (modal !== "settings") {
    renderResults();
    requestAnimationFrame(() => {
      if (backdrop.isConnected && !modalClosing) $("#archive-search").focus();
    });
  } else
    requestAnimationFrame(() => {
      if (backdrop.isConnected && !modalClosing)
        $('[data-action="close-modal"]').focus();
    });
  $("#modal-root")
    .querySelector(".modal-backdrop")
    ?.addEventListener("click", (e) => {
      if (e.target === e.currentTarget) closeModal();
    });
}
function renderSpotlightArtistCard(a: ArtistSummary, idx: number): string {
  const lazyAttr = idx < 4 ? "" : ' loading="lazy"';
  const avatarHtml = a.avatar
    ? `<img class="sp-artist-avatar" src="${escapeHtml(a.avatar)}" alt=""${lazyAttr} decoding="async" />`
    : `<span class="sp-artist-avatar is-empty">${escapeHtml(a.name.slice(0, 1).toUpperCase())}</span>`;
  const parts = [
    a.musicCount ? `${a.musicCount} 首歌曲` : "",
    a.albumCount ? `${a.albumCount} 张专辑` : "",
    !a.musicCount && !a.albumCount && a.fansText ? a.fansText : "",
  ].filter(Boolean);
  const subText = parts.join(" · ") || "查看全部作品";
  return (
    `<button type="button" class="sp-artist-chip" data-sp-artist-idx="${idx}" title="打开 ${escapeHtml(a.name)} 歌手主页">` +
    avatarHtml +
    `<span class="sp-artist-meta">` +
    `<span class="sp-artist-name">${escapeHtml(a.name)}</span>` +
    `<span class="sp-artist-sub">${escapeHtml(subText)}</span>` +
    `</span>` +
    `<span class="sp-artist-arrow" aria-hidden="true">→</span>` +
    `</button>`
  );
}

function renderResults(animateEnter = false) {
  syncSearchClearButton();
  searchFocusIdx = -1;
  if (modal === "command") {
    renderCommandResults();
    return;
  }
  if (modal === "saved") {
    void renderSaved();
    return;
  }
  if (modal === "search") {
    renderSearchHistoryBar();
    const tabsEl = document.getElementById("spotlight-tabs");
    const headLabel = document.getElementById("spotlight-head-label");
    const scopeTabsEl = document.getElementById("spotlight-scope-tabs");
    const refreshBtn = document.getElementById("spotlight-refresh");
    const histBar = document.getElementById("history-plat-bar");
    const cpBanner = document.getElementById("cross-plat-banner");
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      if (scopeTabsEl) scopeTabsEl.hidden = true;
      const histTotal = totalPlayHistoryCount();
      if (tabsEl) {
        tabsEl.hidden = false;
        tabsEl.querySelectorAll<HTMLElement>("[data-spotlight-tab]").forEach((btn) => {
          const on = btn.dataset.spotlightTab === spotlightEmptyTab;
          btn.classList.toggle("active", on);
          btn.setAttribute("aria-selected", String(on));
          if (btn.dataset.spotlightTab === "history") {
            btn.textContent = histTotal ? `最近播放 (${histTotal})` : "最近播放";
          }
        });
        requestAnimationFrame(syncSpotlightTabPill);
      }
      if (headLabel) headLabel.hidden = true;
      if (spotlightEmptyTab === "history") {
        if (refreshBtn) refreshBtn.hidden = true;
        renderPlayHistory(animateEnter);
        return;
      }
      if (histBar) histBar.hidden = true;
      if (cpBanner) cpBanner.hidden = true;
      if (refreshBtn) refreshBtn.hidden = false;
      if (!guessSongs.length || guessSongsPlatform !== activePrimaryPlatform()) void loadGuess();
      renderGuess(animateEnter);
      return;
    }
    if (histBar) histBar.hidden = true;
    if (cpBanner) cpBanner.hidden = true;
    if (tabsEl) tabsEl.hidden = true;
    if (scopeTabsEl) {
      scopeTabsEl.hidden = false;
      scopeTabsEl.querySelectorAll<HTMLElement>("[data-search-scope]").forEach((btn) => {
        const on = btn.dataset.searchScope === spotlightSearchScope;
        btn.classList.toggle("active", on);
        btn.setAttribute("aria-selected", String(on));
      });
    }
    if (headLabel) {
      headLabel.hidden = false;
      headLabel.textContent = `搜索结果 · 「${trimmed}」`;
    }
    if (refreshBtn) refreshBtn.hidden = true;
    if (searchLoading) {
      // 保留现有列表柔和变暗 + 顶部光条扫描，不抹空 DOM 防止闪烁
      setSearchBusyUI(true, trimmed);
      return;
    }
    const listHost = document.getElementById("search-results");

    if (spotlightSearchScope === "artists") {
      if (!artistResults.length) {
        if (listHost) {
          listHost.innerHTML = `<div class="empty-results"><span>∅</span><strong>没有找到相关歌手</strong><p>换个关键词试试，或切换到「单曲」查看歌曲结果</p><button type="button" data-action="clear-search">清空关键词</button></div>`;
        }
        $("#result-count").textContent = "0 位歌手";
        return;
      }
      if (listHost) {
        listHost.innerHTML = `<div class="sp-artist-grid">${artistResults.map((a, idx) => renderSpotlightArtistCard(a, idx)).join("")}</div>`;
        listHost.scrollTop = 0;
      }
      $("#result-count").textContent = `找到 ${artistResults.length} 位歌手`;
      return;
    }

    const visibleSongs = songResults
      .map((s, i) => ({ s, i }))
      .filter(({ s }) => shouldShowTrack(s));

    const showStrip = spotlightSearchScope === "all" && artistResults.length > 0;
    const stripHtml = showStrip
      ? `<div class="sp-artist-strip">` +
        `<div class="sp-artist-strip-head"><span class="sp-artist-strip-title">相关歌手</span>` +
        (artistResults.length > 3
          ? `<button type="button" class="sp-artist-strip-more" data-search-scope="artists">全部 ${artistResults.length} 位歌手 →</button>`
          : "") +
        `</div>` +
        `<div class="sp-artist-strip-row" data-scroll-edge="start">${artistResults.slice(0, 12).map((a, idx) => renderSpotlightArtistCard(a, idx)).join("")}</div>` +
        `</div>`
      : "";

    if (!songResults.length && !showStrip) {
      if (listHost) {
        listHost.innerHTML = `<div class="empty-results"><span>∅</span><strong>没有找到相关歌曲</strong><p>换个关键词或歌手名试试吧</p><button type="button" data-action="clear-search">清空关键词</button></div>`;
      }
      $("#result-count").textContent = "0 首结果";
      return;
    }
    if (!visibleSongs.length && !showStrip) {
      if (listHost) {
        listHost.innerHTML = `<div class="empty-results"><span>∅</span><strong>搜索结果全为 VIP / 付费歌曲</strong><p>已在「设置 → 播放与歌词」中隐藏 VIP 歌曲，开启显示后即可查看全部 ${songResults.length} 首结果</p></div>`;
      }
      $("#result-count").textContent = `已隐藏 ${songResults.length} 首 VIP`;
      return;
    }
    if (listHost) {
      const songsHtml = visibleSongs.length
        ? visibleSongs.map(({ s, i }) => renderModernTrackRow(s, i, "song")).join("")
        : `<div class="empty-results"><span>∅</span><strong>暂无单曲结果</strong><p>点击上方歌手卡片直接浏览全部作品</p></div>`;
      listHost.innerHTML = `${stripHtml}${songsHtml}`;
      listHost.scrollTop = 0;
      const artistStripRow = listHost.querySelector<HTMLElement>(".sp-artist-strip-row");
      if (artistStripRow) bindHorizontalWheelScroll(artistStripRow);
    }
    bindModernListActions();
    hydrateRowCoverAccents(listHost);
    if (animateEnter) triggerSearchListStagger(listHost);
    const hiddenN = songResults.length - visibleSongs.length;
    const artistCountPrefix = showStrip ? `${artistResults.length} 位歌手 · ` : "";
    $("#result-count").textContent =
      hiddenN > 0
        ? `找到 ${artistCountPrefix}${visibleSongs.length} 首（已隐藏 ${hiddenN} 首 VIP）`
        : `找到 ${artistCountPrefix}${visibleSongs.length} 首曲目`;
    return;
  }
}
const deckVfdBands = new Float32Array(28);

/** 搜索栏等横向卡片列表：悬停滚轮时将竖向滚轮丝滑转为左右横向滚动，并同步左右边缘渐隐状态 */
function bindHorizontalWheelScroll(row: HTMLElement): void {
  let targetX = row.scrollLeft;
  let animRaf = 0;

  const syncEdgeAttr = () => {
    const maxScroll = Math.max(0, row.scrollWidth - row.clientWidth);
    if (maxScroll <= 2) {
      row.dataset.scrollEdge = "none";
    } else if (row.scrollLeft <= 2) {
      row.dataset.scrollEdge = "start";
    } else if (row.scrollLeft >= maxScroll - 2) {
      row.dataset.scrollEdge = "end";
    } else {
      row.dataset.scrollEdge = "mid";
    }
  };

  const stepScroll = () => {
    animRaf = 0;
    const diff = targetX - row.scrollLeft;
    if (Math.abs(diff) <= 0.6) {
      row.scrollLeft = targetX;
      syncEdgeAttr();
      return;
    }
    row.scrollLeft += diff * 0.24;
    syncEdgeAttr();
    animRaf = requestAnimationFrame(stepScroll);
  };

  row.addEventListener("scroll", () => {
    if (!animRaf) targetX = row.scrollLeft;
    syncEdgeAttr();
  }, { passive: true });

  row.addEventListener("wheel", (e: WheelEvent) => {
    const maxScroll = Math.max(0, row.scrollWidth - row.clientWidth);
    if (maxScroll <= 2) return;
    const scale = e.deltaMode === 1 ? 28 : e.deltaMode === 2 ? row.clientWidth * 0.8 : 1;
    const dx = e.deltaX * scale;
    const dy = e.deltaY * scale;
    const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
    if (Math.abs(delta) < 0.01) return;
    e.preventDefault();
    e.stopPropagation();
    if (!animRaf) targetX = row.scrollLeft;
    targetX = Math.max(0, Math.min(maxScroll, targetX + delta * 1.15));
    if (!animRaf) animRaf = requestAnimationFrame(stepScroll);
  }, { passive: false });

  syncEdgeAttr();
  requestAnimationFrame(syncEdgeAttr);
}

function setGuessMode(_on: boolean) { /* Spotlight 模式由 renderResults 统一控制 */ }
function setSavedMode(_on: boolean) { /* 收藏模式由 renderModal 独立结构承载 */ }

/** 四平台分桶「猜你喜欢」候选大池：严格跟随当前主音源，「换一批」随机抽 12 首 */
const guessPools: Record<MusicPlatform, Track[]> = {
  netease: [],
  kugou: [],
  qq: [],
  spotify: [],
};
let guessSongsPlatform: MusicPlatform = activePrimaryPlatform();
let guessLoadSeq = 0;

async function fetchGuessPoolForPlatform(plat: MusicPlatform): Promise<Track[]> {
  if (plat === "netease") {
    return fetchGuessYouLike(50);
  }
  const raw = await fetchPlatformGuessPool(plat, 48);
  return raw.map((d) => ({
    id: d.id,
    name: d.name,
    artist: d.artist,
    album: d.album,
    duration: d.duration,
    cover: d.cover,
    fee: d.fee,
  }));
}

function shuffled<T>(list: T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

async function loadGuess(force = false) {
  const curPlat = activePrimaryPlatform();
  const stalePlatform = guessSongsPlatform !== curPlat;
  if (!force && !stalePlatform && guessSongs.length && platformOfTrackId(guessSongs[0].id) === curPlat) {
    if (modal === "search") renderResults(true);
    return;
  }
  const seq = ++guessLoadSeq;
  const platShort = PLATFORM_META[curPlat].shortName;
  if (modal === "search") {
    const host = document.getElementById("search-results");
    if (!stalePlatform && host?.querySelector(".m-row")) {
      setSearchBusyUI(true);
    } else if (host) {
      host.innerHTML = renderSearchSkeletonRows(6);
    }
    $("#result-count").textContent = `正在挑选 ${platShort} 推荐…`;
  }
  if (!guessPools[curPlat].length || (force && guessPools[curPlat].length < 18)) {
    try {
      const fetched = await fetchGuessPoolForPlatform(curPlat);
      if (fetched.length) guessPools[curPlat] = fetched;
    } catch {
      /* 保留既有池或为空 */
    }
  }
  if (seq !== guessLoadSeq || activePrimaryPlatform() !== curPlat) return;
  const pool = guessPools[curPlat];
  const picked = shuffled(pool).slice(0, 12);
  // 换一批时尽量避开和当前列表完全一样
  if (force && picked.length && guessSongs.length && picked[0]?.id === guessSongs[0]?.id) {
    picked.push(...picked.splice(0, 1));
  }
  await warmSearchAccents(picked, 240);
  if (seq !== guessLoadSeq || activePrimaryPlatform() !== curPlat) return;
  guessSongsPlatform = curPlat;
  guessSongs = picked;
  setSearchBusyUI(false);
  if (modal === "search" && !searchQuery.trim() && spotlightEmptyTab === "guess") renderResults(true);
}

function renderGuess(animateEnter = false) {
  const curPlat = activePrimaryPlatform();
  const platName = PLATFORM_META[curPlat].name;
  const platShort = PLATFORM_META[curPlat].shortName;
  const listHost = document.getElementById("search-results");
  const visible = guessSongsPlatform === curPlat
    ? guessSongs.filter((s) => platformOfTrackId(s.id) === curPlat)
    : [];
  const rows = visible.length
    ? visible.map((s, i) => renderModernTrackRow(s, i, "guess")).join("")
    : `<div class="empty-results"><span>∅</span><strong>暂时没有 ${escapeHtml(platName)} 推荐</strong><p>请确认 ${escapeHtml(platName)} 服务已连接后重试</p><button type="button" data-action="refresh-guess">↻ 重新获取推荐</button></div>`;
  if (listHost) {
    listHost.innerHTML = rows;
    listHost.scrollTop = 0;
  }
  bindModernListActions();
  hydrateRowCoverAccents(listHost);
  if (animateEnter && visible.length) triggerSearchListStagger(listHost);
  $("#result-count").textContent = `${platShort} · 为你推荐 ${visible.length} 首曲目`;
}

function renderPlayHistory(animateEnter = false) {
  const listHost = document.getElementById("search-results");
  const histBar = document.getElementById("history-plat-bar");
  const cpBanner = document.getElementById("cross-plat-banner");
  const curPlat = activePrimaryPlatform();
  const totalCount = totalPlayHistoryCount();

  if (histBar) {
    const auth = loadMultiAuth();
    const visiblePlats = PLAY_HISTORY_PLATFORMS.filter((p) => {
      if (p === curPlat || p === playHistoryFilter) return true;
      if (playHistoryBuckets[p].length > 0) return true;
      return p === "netease" ? Boolean(localStorage.getItem("cookie")) : Boolean(auth.accounts[p]?.connected);
    });
    const allPill =
      `<button type="button" class="saved-plat-pill${playHistoryFilter === "all" ? " active" : ""}" data-history-plat="all" style="--plat-accent:#9b7247">` +
      `<i aria-hidden="true"></i><span>全部平台</span><b>${totalCount}</b></button>`;
    const platPills = visiblePlats
      .map((p) => {
        const meta = PLATFORM_META[p];
        const cnt = playHistoryBuckets[p].length;
        const isPrimary = p === curPlat;
        const curTag = isPrimary ? `<span class="plat-cur-tag">主源</span>` : "";
        return `<button type="button" class="saved-plat-pill${playHistoryFilter === p ? " active" : ""}${isPrimary ? " is-primary" : ""}" data-history-plat="${p}" style="--plat-accent:${meta.accentHex}"><i aria-hidden="true"></i><span>${meta.shortName}</span>${curTag}<b>${cnt}</b></button>`;
      })
      .join("");
    histBar.hidden = false;
    histBar.innerHTML = allPill + platPills;
  }

  const scoped = getPlayHistoryView(playHistoryFilter).filter((s) => shouldShowTrack(s));
  visibleHistoryTracks = scoped;
  const hasCross = scoped.some((s) => platformOfTrackId(s.id) !== curPlat);
  const viewingOtherPlat = playHistoryFilter !== "all" && playHistoryFilter !== curPlat;
  if (cpBanner) {
    if (hasCross || viewingOtherPlat) {
      const accent = viewingOtherPlat ? PLATFORM_META[playHistoryFilter as MusicPlatform].accentHex : PLATFORM_META[curPlat].accentHex;
      cpBanner.style.setProperty("--plat-accent", accent);
      cpBanner.hidden = false;
      cpBanner.innerHTML =
        `<i class="cp-dot" aria-hidden="true"></i>` +
        `<span>当前主音源为 <strong>${PLATFORM_META[curPlat].name}</strong> · 带其他平台徽标的曲目不允许跨端直播，双击或点「搜同名」将在 ${PLATFORM_META[curPlat].name} 搜索同名歌曲</span>`;
    } else {
      cpBanner.hidden = true;
      cpBanner.innerHTML = "";
    }
  }

  const showPlatOnAll = playHistoryFilter === "all";
  const scopeLabel = playHistoryFilter === "all" ? "全部平台" : PLATFORM_META[playHistoryFilter].shortName;
  const rows = scoped.length
    ? scoped.map((s, idx) => renderModernTrackRow(s, idx, "history", { showPlatformBadge: showPlatOnAll })).join("")
    : `<div class="empty-results"><span>◷</span><strong>${scopeLabel}还没有最近播放记录</strong><p>在 ${playHistoryFilter === "all" ? "任意平台" : PLATFORM_META[playHistoryFilter].name} 播放几首曲目后，这里会按平台分桶记录</p></div>`;
  if (listHost) {
    listHost.innerHTML = rows;
    listHost.scrollTop = 0;
  }
  bindModernListActions();
  hydrateRowCoverAccents(listHost);
  if (animateEnter && scoped.length) triggerSearchListStagger(listHost);
  $("#result-count").textContent = `${scopeLabel} 最近播放 ${scoped.length} 首曲目`;
}

function bindModernListActions() {
  const results = document.querySelector<HTMLElement>("#search-results");
  if (!results || results.dataset.modernBound === "1") return;
  results.dataset.modernBound = "1";
  results.addEventListener("click", (event) => {
    const actionBtn = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>("[data-m-action]");
    if (!actionBtn) return;
    event.preventDefault();
    event.stopPropagation();
    const kind = actionBtn.dataset.trackKind;
    const idx = Number(actionBtn.dataset.trackIdx);
    const list = kind === "guess" ? guessSongs : kind === "history" ? visibleHistoryTracks : songResults;
    const track = list[idx];
    if (!track) return;
    const act = actionBtn.dataset.mAction;
    if (act === "cross-search") {
      redirectCrossPlatformTrackToSearch(track);
      return;
    }
    if (act === "play") {
      if (isCrossPlatformTrack(track.id)) {
        redirectCrossPlatformTrackToSearch(track);
        return;
      }
      if (kind === "song" && searchQuery.trim()) pushSearchHistory(searchQuery);
      focusSongFromSearch(track);
    } else if (act === "next") {
      if (isCrossPlatformTrack(track.id)) {
        redirectCrossPlatformTrackToSearch(track);
        return;
      }
      if (kind === "song" && searchQuery.trim()) pushSearchHistory(searchQuery);
      playTrackFromLibrary(track, false);
      actionBtn.classList.add("done");
      window.setTimeout(() => actionBtn.classList.remove("done"), 650);
    } else if (act === "like") {
      toggleQueueLike(track, actionBtn);
    }
  });
  results.addEventListener("dblclick", (event) => {
    const mainBtn = (event.target as HTMLElement | null)?.closest<HTMLElement>(".m-row-main[data-cross-plat='1']");
    if (!mainBtn) return;
    event.preventDefault();
    event.stopPropagation();
    if (mainBtn.dataset.history !== undefined) {
      const track = visibleHistoryTracks[Number(mainBtn.dataset.history)];
      if (track) redirectCrossPlatformTrackToSearch(track);
      return;
    }
    if (mainBtn.dataset.savedId !== undefined) {
      const id = Number(mainBtn.dataset.savedId);
      if (Number.isFinite(id)) redirectCrossPlatformTrackToSearch(savedRowTrack(id));
    }
  });
  results.addEventListener("contextmenu", (event) => {
    const rowEl = (event.target as HTMLElement | null)?.closest<HTMLElement>(".m-row");
    if (!rowEl) return;
    let track: Track | null = null;
    if (rowEl.dataset.rowId) {
      const id = Number(rowEl.dataset.rowId);
      if (Number.isFinite(id)) track = savedRowTrack(id);
    } else if (rowEl.dataset.trackKind && rowEl.dataset.trackIdx !== undefined) {
      const kind = rowEl.dataset.trackKind;
      const idx = Number(rowEl.dataset.trackIdx);
      const list = kind === "guess" ? guessSongs : kind === "history" ? visibleHistoryTracks : songResults;
      track = list[idx] ?? null;
    }
    if (!track) return;
    event.preventDefault();
    openTrackContextMenu(event, track);
  });
}

let savedMetaHydrating = false;

/** 「我喜欢的音乐」轻量虚拟滚动窗口状态：固定 58px 行高 + 2px 间距，恒定仅挂载可视区 + 上下缓冲 ~26 行 */
const SAVED_ROW_HEIGHT = 58;
const SAVED_ROW_GAP = 2;
const SAVED_ROW_STRIDE = SAVED_ROW_HEIGHT + SAVED_ROW_GAP;
const SAVED_VIRTUAL_OVERSCAN = 8;

let savedVisibleIds: number[] = [];
let savedVirtualHost: HTMLElement | null = null;
let savedVirtualSpacer: HTMLElement | null = null;
let savedVirtualSlice: HTMLElement | null = null;
let savedVirtualStart = -1;
let savedVirtualEnd = -1;
let savedVirtualScrollRaf = 0;
let savedLastHeroHtml = "";
let savedLastQuery = "";

function resetSavedVirtualState() {
  if (savedVirtualScrollRaf) {
    cancelAnimationFrame(savedVirtualScrollRaf);
    savedVirtualScrollRaf = 0;
  }
  savedVisibleIds = [];
  savedVirtualHost = null;
  savedVirtualSpacer = null;
  savedVirtualSlice = null;
  savedVirtualStart = -1;
  savedVirtualEnd = -1;
  savedLastHeroHtml = "";
  savedLastQuery = "";
}

function buildSavedRowHtml(id: number, idx: number, primaryPlat: MusicPlatform, primaryShort: string): string {
  const meta = savedMeta.get(id);
  const metaCover = meta?.cover ?? null;
  const cover = metaCover ? thumbUrl(metaCover, 96) : "";
  const local = covers.get(id) ?? null;
  const localCover = !cover && local ? thumbUrl(local, 96) : "";
  const artSrc = cover || localCover || "";
  const art = artSrc
    ? `<img class="m-cover" src="${escapeHtml(artSrc)}" alt="" loading="lazy" decoding="async"/>`
    : `<span class="m-cover m-cover--empty">♪</span>`;
  const track = savedRowTrack(id);
  const trackPlat = platformOfTrackId(id);
  const crossPlat = trackPlat !== primaryPlat;
  const platMeta = PLATFORM_META[trackPlat];
  const playing = nowSong?.id === id;
  const artistHtml = renderClickableArtistHtml(track.artist, platformForTrackArtist(track));
  const subHtml = track.album ? `${artistHtml} · ${escapeHtml(track.album)}` : artistHtml;
  const platBadge = crossPlat
    ? `<span class="plat-origin-tag" style="--plat-accent:${platMeta.accentHex}" title="来源：${platMeta.name}"><i aria-hidden="true"></i>${platMeta.shortName}</span>`
    : "";
  const actionsHtml = crossPlat
    ? `<button type="button" class="q-action is-cross-search" data-saved-action="cross-search" data-saved-id="${id}" title="在 ${primaryShort} 搜索同名歌曲" aria-label="在 ${primaryShort} 搜索同名歌曲">⌕ 搜同名</button>` +
      `<button type="button" class="q-action on" data-saved-action="like" data-saved-id="${id}" title="取消喜欢" aria-label="取消喜欢">${QUEUE_GLYPH_LIKE_ON}</button>`
    : `<button type="button" class="q-action" data-saved-action="play" data-saved-id="${id}" title="立即播放" aria-label="立即播放">${QUEUE_GLYPH_PLAY}</button>` +
      `<button type="button" class="q-action" data-saved-action="next" data-saved-id="${id}" title="下一首播放" aria-label="下一首播放">${QUEUE_GLYPH_NEXT}</button>` +
      `<button type="button" class="q-action on" data-saved-action="like" data-saved-id="${id}" title="取消喜欢" aria-label="取消喜欢">${QUEUE_GLYPH_LIKE_ON}</button>`;
  return (
    `<div class="m-row saved-row${playing ? " is-playing" : ""}${crossPlat ? " is-cross-platform" : ""}" data-row-id="${id}" data-saved-idx="${idx}"${crossPlat ? ' data-cross-plat="1"' : ""}${rowAccentAttrs(artSrc, crossPlat ? `--plat-accent:${platMeta.accentHex}` : undefined)}>` +
    `<button type="button" class="m-row-main" data-saved-id="${id}"${crossPlat ? ` data-cross-plat="1" title="来自 ${platMeta.name}，双击在 ${primaryShort} 搜索同名歌曲"` : ""}>` +
    `${art}` +
    `<span class="m-meta">` +
    `<span class="m-title-line"><strong class="m-title">${escapeHtml(track.name)}</strong>${platBadge}${vipBadge(effectiveTrackFee(track), track.id)}</span>` +
    `<span class="m-sub">${subHtml}</span>` +
    `</span>` +
    `<span class="m-time saved-time">${track.duration ? fmtTrackTime(track.duration) : "--:--"}</span>` +
    `</button>` +
    `<span class="q-actions m-actions saved-actions">${actionsHtml}</span></div>`
  );
}

function renderSavedVirtualSlice(force = false) {
  if (modal !== "saved") return;
  const host = savedVirtualHost;
  const slice = savedVirtualSlice;
  if (!host || !slice || !host.isConnected || !slice.isConnected) return;
  const total = savedVisibleIds.length;
  if (!total) return;

  const viewH = host.clientHeight || 540;
  const scrollTop = host.scrollTop;
  const start = Math.max(0, Math.floor(scrollTop / SAVED_ROW_STRIDE) - SAVED_VIRTUAL_OVERSCAN);
  const count = Math.ceil(viewH / SAVED_ROW_STRIDE) + SAVED_VIRTUAL_OVERSCAN * 2;
  const end = Math.min(total, start + count);
  if (!force && start === savedVirtualStart && end === savedVirtualEnd) return;

  savedVirtualStart = start;
  savedVirtualEnd = end;
  const primaryPlat = activePrimaryPlatform();
  const primaryShort = PLATFORM_META[primaryPlat].shortName;
  slice.style.transform = `translate3d(0, ${start * SAVED_ROW_STRIDE}px, 0)`;
  let html = "";
  for (let i = start; i < end; i += 1) {
    html += buildSavedRowHtml(savedVisibleIds[i], i, primaryPlat, primaryShort);
  }
  slice.innerHTML = html;
  hydrateRowCoverAccents(slice);
}

function syncSavedHeroCoverIfNeeded() {
  const artSlot = document.getElementById("saved-hero-art-slot");
  if (!artSlot) return;
  const nextHeroHtml = renderSavedHeroCover();
  if (nextHeroHtml !== savedLastHeroHtml) {
    savedLastHeroHtml = nextHeroHtml;
    artSlot.innerHTML = nextHeroHtml;
  }
}

/** 后台补齐封面/VIP 后仅就地更新当前视口已挂载行，绝不整表 innerHTML 重建打断悬停 */
function patchMountedSavedRows(updatedIds: Set<number>) {
  if (modal !== "saved" || !updatedIds.size) return;
  syncSavedHeroCoverIfNeeded();
  if (!prefs.showVipTracks) {
    for (const id of updatedIds) {
      if (!shouldShowTrack(savedRowTrack(id))) {
        renderSavedListNow();
        return;
      }
    }
  }
  const slice = savedVirtualSlice;
  if (!slice || !slice.isConnected) return;
  const primaryPlat = activePrimaryPlatform();
  const primaryShort = PLATFORM_META[primaryPlat].shortName;
  const mounted = slice.querySelectorAll<HTMLElement>(".saved-row[data-row-id]");
  let patchedAny = false;
  for (const rowEl of mounted) {
    const id = Number(rowEl.dataset.rowId);
    if (!updatedIds.has(id)) continue;
    const idx = Number(rowEl.dataset.savedIdx ?? 0);
    const tpl = document.createElement("template");
    tpl.innerHTML = buildSavedRowHtml(id, idx, primaryPlat, primaryShort);
    const fresh = tpl.content.firstElementChild;
    if (fresh) {
      rowEl.replaceWith(fresh);
      patchedAny = true;
    }
  }
  if (patchedAny) hydrateRowCoverAccents(slice);
}

/** 后台分批补齐收藏曲目缺失的封面与 VIP 标记，绝不阻塞首帧呈现 */
async function hydrateMissingSavedMeta(ids: number[]) {
  if (savedMetaHydrating) return;
  const missing = ids.filter((id) => {
    if (id <= 0) return false;
    const meta = savedMeta.get(id);
    return (!meta?.cover || meta.fee === undefined) && !coverAttempted.has(id);
  });
  if (!missing.length) return;
  savedMetaHydrating = true;
  let anyUpdated = false;
  try {
    for (let index = 0; index < missing.length; index += 50) {
      const batch = missing.slice(index, index + 50);
      for (const id of batch) coverAttempted.add(id);
      const batchUpdated = new Set<number>();
      try {
        const details = await fetchSongDetails(batch);
        for (const track of details) {
          savedMeta.set(track.id, {
            name: track.name,
            artist: track.artist,
            cover: track.cover ?? savedMeta.get(track.id)?.cover,
            fee: track.fee ?? savedMeta.get(track.id)?.fee,
          });
          batchUpdated.add(track.id);
          anyUpdated = true;
        }
      } catch {
        /* 单批失败忽略 */
      }
      // 每补完一批仅就地 patch 当前视口可见行，避免悬停时整表销毁重建
      if (batchUpdated.size && modal === "saved") {
        persistSaved();
        patchMountedSavedRows(batchUpdated);
      }
    }
  } finally {
    savedMetaHydrating = false;
  }
  if (anyUpdated) {
    persistSaved();
    if (modal === "saved") syncSavedHeroCoverIfNeeded();
  }
}

/** 立即同步绘制「我喜欢的音乐」列表（虚拟窗口恒定 ~26 行 DOM，0ms 首帧呈现） */
function renderSavedListNow() {
  if (modal !== "saved") return;
  syncSavedHeroCoverIfNeeded();
  const listHost = document.getElementById("search-results");
  if (!listHost) return;
  const prevScroll = listHost.scrollTop;

  if (savedSyncing && !saved.size) {
    savedVisibleIds = [];
    savedVirtualSpacer = null;
    savedVirtualSlice = null;
    savedVirtualStart = -1;
    savedVirtualEnd = -1;
    listHost.innerHTML =
      '<div class="empty-results"><span>⌕</span><strong>正在同步账号喜欢…</strong><p>正在拉取你的「我喜欢的音乐」，稍等片刻</p></div>';
    $("#result-count").textContent = "同步中…";
    return;
  }

  const ids = [...saved];
  const query = searchQuery.trim().toLowerCase();
  const queryChanged = query !== savedLastQuery;
  savedLastQuery = query;
  const visible = ids.filter((id) => {
    const track = savedRowTrack(id);
    if (!shouldShowTrack(track)) return false;
    if (!query) return true;
    const meta = savedMeta.get(id);
    return `${meta?.name ?? ""} ${meta?.artist ?? ""} ${id}`.toLowerCase().includes(query);
  });
  const primaryPlat = activePrimaryPlatform();
  const isCrossSaved = activeSavedPlatform !== primaryPlat;
  const hiddenByVip = !query && ids.length > 0 && visible.length === 0 && !prefs.showVipTracks;

  savedVisibleIds = visible;
  savedVirtualHost = listHost;

  if (!visible.length) {
    savedVirtualSpacer = null;
    savedVirtualSlice = null;
    savedVirtualStart = -1;
    savedVirtualEnd = -1;
    listHost.innerHTML = `<div class="empty-results"><span>♡</span><strong>${hiddenByVip ? "喜欢列表均为 VIP / 付费歌曲" : ids.length ? "没有匹配的喜欢歌曲" : "还没有喜欢的歌曲"}</strong><p>${hiddenByVip ? "已在「设置 → 播放与歌词」中关闭显示 VIP 歌曲（收藏并未删除）" : ids.length ? "换个关键词试试吧" : "在播放条或搜索中点亮红心，或登录账号同步云端喜欢歌单"}</p>${ids.length && !hiddenByVip ? '<button type="button" data-action="clear-search">清空筛选</button>' : ""}</div>`;
  } else {
    let spacer = savedVirtualSpacer;
    let slice = savedVirtualSlice;
    if (!spacer || !slice || spacer.parentElement !== listHost || slice.parentElement !== spacer) {
      listHost.innerHTML = '<div class="saved-virtual-spacer"><div class="saved-virtual-slice"></div></div>';
      spacer = listHost.querySelector<HTMLElement>(".saved-virtual-spacer");
      slice = listHost.querySelector<HTMLElement>(".saved-virtual-slice");
      savedVirtualSpacer = spacer;
      savedVirtualSlice = slice;
    }
    const totalHeight = Math.max(0, visible.length * SAVED_ROW_STRIDE - SAVED_ROW_GAP);
    if (spacer) spacer.style.height = `${totalHeight}px`;

    if (listHost.dataset.savedScrollBound !== "1") {
      listHost.dataset.savedScrollBound = "1";
      listHost.addEventListener(
        "scroll",
        () => {
          if (modal !== "saved" || savedVirtualHost !== listHost) return;
          if (savedVirtualScrollRaf) return;
          savedVirtualScrollRaf = requestAnimationFrame(() => {
            savedVirtualScrollRaf = 0;
            renderSavedVirtualSlice(false);
          });
        },
        { passive: true },
      );
    }

    if (queryChanged) {
      listHost.scrollTop = 0;
    } else if (prevScroll > 0) {
      const maxScroll = Math.max(0, totalHeight - (listHost.clientHeight || 540) + 18);
      listHost.scrollTop = Math.min(prevScroll, maxScroll);
    }

    renderSavedVirtualSlice(true);
  }

  bindSavedRowActions();
  void ensureSavedDurations(visible);
  const playAllBtn = document.querySelector<HTMLButtonElement>('[data-action="play-all-saved"]');
  if (playAllBtn) playAllBtn.disabled = isCrossSaved || visible.length === 0;
  const shuffleBtn = document.querySelector<HTMLButtonElement>('[data-action="shuffle-saved"]');
  if (shuffleBtn) shuffleBtn.disabled = isCrossSaved || visible.length === 0;
  $("#result-count").textContent = query
    ? `筛选出 ${visible.length} / ${ids.length} 首喜欢`
    : visible.length < ids.length
      ? `显示 ${visible.length} / ${ids.length} 首喜欢（已隐藏 ${ids.length - visible.length} 首 VIP）`
      : `共 ${ids.length} 首我喜欢的音乐`;
}

const savedFeeRefreshedPlats = new Set<MusicPlatform>();

/** 收藏列表：首帧秒渲染已有数据，缺失封面与 VIP 后台异步补齐（含 QQ/酷狗旧桶自愈） */
async function renderSaved() {
  renderSavedListNow();
  if (saved.size) void hydrateMissingSavedMeta([...saved]);
  if (
    activeSavedPlatform !== "netease" &&
    saved.size > 0 &&
    !savedFeeRefreshedPlats.has(activeSavedPlatform)
  ) {
    const anyHasFee = [...saved].some((id) => typeof savedMeta.get(id)?.fee === "number");
    if (!anyHasFee) {
      savedFeeRefreshedPlats.add(activeSavedPlatform);
      void syncLikedForPlatform(activeSavedPlatform, true);
    }
  }
}

/** 收藏项缺时长（收藏接口不返回 dt）：批量补一次并写回 savedMeta，仅更新当前视口已挂载行 */
const savedDurationPending = new Set<number>();
async function ensureSavedDurations(ids: number[]) {
  const missing = ids.filter((id) => id > 0 && !savedMeta.get(id)?.duration && !savedDurationPending.has(id));
  if (!missing.length) return;
  for (const id of missing) savedDurationPending.add(id);
  for (let index = 0; index < missing.length; index += 50) {
    const batch = missing.slice(index, index + 50);
    try {
      const details = await fetchSongDetails(batch);
      for (const track of details) {
        const prev = savedMeta.get(track.id);
        savedMeta.set(track.id, {
          name: prev?.name ?? track.name,
          artist: prev?.artist ?? track.artist,
          cover: prev?.cover ?? track.cover,
          fee: prev?.fee ?? track.fee,
          album: track.album,
          duration: track.duration,
        });
      }
    } catch {
      /* 单批失败忽略，下次打开再试 */
    }
  }
  persistSaved();
  const host = savedVirtualSlice ?? document.getElementById("search-results");
  host?.querySelectorAll<HTMLElement>(".saved-row .m-row-main[data-saved-id]").forEach((row) => {
    const duration = savedMeta.get(Number(row.dataset.savedId))?.duration;
    const cell = row.querySelector<HTMLElement>(".saved-time");
    if (cell && duration) cell.textContent = fmtTrackTime(duration);
  });
}

/** 收藏列表的一行 -> 可播放的 Track（收藏接口只给名字/歌手/封面） */
function savedRowTrack(id: number): Track {
  const meta = savedMeta.get(id);
  return {
    id,
    name: meta?.name ?? `歌曲 ${id}`,
    artist: meta?.artist ?? "",
    album: meta?.album ?? "",
    duration: meta?.duration ?? 0,
    cover: meta?.cover,
    fee: meta?.fee,
  };
}

/** 收藏行的动作：同平台支持播放 / 下一首 / 取消喜欢；跨平台仅支持「在当前平台搜同名」/ 取消喜欢，双击直达搜索 */
function bindSavedRowActions() {
  const results = document.querySelector<HTMLElement>("#search-results");
  if (!results || results.dataset.actionsBound === "1") return;
  results.dataset.actionsBound = "1";
  results.addEventListener("click", (event) => {
    const action = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-saved-action]");
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    const id = Number(action.dataset.savedId);
    if (!Number.isFinite(id)) return;
    const track = savedRowTrack(id);
    const kind = action.dataset.savedAction;
    if (kind === "cross-search") {
      redirectCrossPlatformTrackToSearch(track);
      return;
    }
    if (kind === "play") {
      if (isCrossPlatformTrack(id)) {
        redirectCrossPlatformTrackToSearch(track);
        return;
      }
      closeModal();
      playTrackFromLibrary(track, true);
    } else if (kind === "next") {
      if (isCrossPlatformTrack(id)) {
        redirectCrossPlatformTrackToSearch(track);
        return;
      }
      playTrackFromLibrary(track, false);
    } else if (kind === "like") {
      toggleQueueLike(track, action);
    }
  });
  results.addEventListener("dblclick", (event) => {
    const mainBtn = (event.target as HTMLElement | null)?.closest<HTMLElement>(".m-row-main[data-saved-id][data-cross-plat='1']");
    if (!mainBtn) return;
    event.preventDefault();
    event.stopPropagation();
    const id = Number(mainBtn.dataset.savedId);
    if (Number.isFinite(id)) redirectCrossPlatformTrackToSearch(savedRowTrack(id));
  });
}

/** 全部播放 / 随机播放：仅允许播放当前主音源的收藏桶，严禁跨平台整单开播 */
async function playAllSaved(shuffle = false) {
  const curPlat = activePrimaryPlatform();
  if (activeSavedPlatform !== curPlat) {
    notify(`当前主音源为 ${PLATFORM_META[curPlat].name}，不支持跨平台播放 ${PLATFORM_META[activeSavedPlatform].name} 收藏（双击曲目可搜同名）`);
    return;
  }
  const ids = shuffle ? shuffled([...saved]) : [...saved];
  if (!ids.length) {
    notify("还没有收藏");
    return;
  }
  notify(`正在准备 ${ids.length} 首收藏…`);
  const missing = ids.filter((id) => !savedMeta.get(id)?.name);
  for (let index = 0; index < missing.length; index += 10) {
    try {
      const details = await fetchSongDetails(missing.slice(index, index + 10));
      for (const track of details) {
        savedMeta.set(track.id, {
          name: track.name,
          artist: track.artist,
          cover: track.cover ?? savedMeta.get(track.id)?.cover,
          fee: track.fee ?? savedMeta.get(track.id)?.fee,
        });
      }
    } catch {
      /* 单批失败忽略 */
    }
  }
  persistSaved();
  const tracks: Track[] = ids.map((id) => {
    const meta = savedMeta.get(id);
    return {
      id,
      name: meta?.name ?? `歌曲 ${id}`,
      artist: meta?.artist ?? "",
      album: meta?.album ?? "",
      duration: meta?.duration ?? 0,
      cover: meta?.cover,
      fee: meta?.fee,
    };
  });
  closeModal(() => {
    setQueue(tracks, 0, "saved");
    if (mode === "detail") {
      clearDetailDiscoverTimers();
      detailReturnToDiscover = false;
      syncDetailBackButtonLabel();
      jumpToQueue(0);
      ensureDetailContentVisible(true);
    } else {
      select(0, undefined, { play: false });
      openFile();
    }
    void fillCoversForQueue();
  });
}

function renderSongBlock() {
  const box = $("#search-results");
  if (!box) return;
  // 放在 #search-results 的兄弟位置：项目自己的检索结果重画时不会把它清掉
  let section = document.getElementById("song-block");
  if (!songResults.length) {
    section?.remove();
    return;
  }
  if (!section) {
    section = document.createElement("div");
    section.id = "song-block";
    box.insertAdjacentElement("afterend", section);
  }
  const html =
    '<div class="result-header"><span>SONG / 歌曲</span><span>ARTIST / 歌手</span><span>PLAY</span></div>' +
    songResults
      .map((t, i) => {
        const dur = `${Math.floor(t.duration / 60)}:${String(Math.floor(t.duration % 60)).padStart(2, "0")}`;
        return `<button class="result-row" data-song="${i}"><span class="result-name"><b>${String(
          i + 1,
        ).padStart(2, "0")}</b><span>${escapeHtml(t.name)}<small>${escapeHtml(
          t.album,
        )}</small></span></span><span>${escapeHtml(t.artist)}</span><span>${dur} <i>▶</i></span></button>`;
      })
      .join("");
  if (section.dataset.html !== String(html.length) + ":" + songResults.length) {
    section.dataset.html = String(html.length) + ":" + songResults.length;
    section.innerHTML = html;
  }
}

/** 启动时用本机服务的歌单填充数组（默认取第一个推荐歌单的前 40 首） */
async function loadDefaultPlaylist() {
  if (!isPlatformModEnabled("netease")) return;
  try {
    const lists = await fetchRecommendedPlaylists(1);
    const first = lists[0];
    if (!first) return;
    songResults = await fetchPlaylistTracks(first.id, 40);
    console.info(`[player] 已载入歌单「${first.name}」共 ${songResults.length} 首`);
  } catch (error) {
    console.warn("[player] 歌单载入失败", error);
  }
}

function updateQualitySummary() {
  const summary = document.querySelector("#quality-summary");
  if (!summary) return;
  if (!scene) {
    summary.textContent = "3D 已关闭 · 三维模型与渲染资源已释放";
    return;
  }
  const canvas = scene.renderer.domElement;
  const metrics = JSON.parse(
    canvas.parentElement?.dataset.renderQuality ?? "{}",
  );
  summary.textContent = `${superPerformanceEnabled() ? "超级性能模式已启用 · 画质设置暂被覆盖，关闭后恢复 · " : ""}实际渲染 ${canvas.width} × ${canvas.height} · ${effectiveRenderQuality().antialias === "smaa" ? "SMAA" : "原始抗锯齿"} · 纹理 ${metrics.anisotropy ?? 1}×${metrics.limited ? " · 已达到缓冲上限" : ""}`;
}
function motionPreferenceNoteMarkup() {
  const preset = prefs.motionPreset;
  const allEnabled = Object.values(prefs.motion).every(Boolean);
  return `<div id="motion-preference-note" class="motion-preference-note"><p>${motionSummary(prefs.motion)}</p><span>预设：${preset === "full" ? "完整动画" : preset === "reduced" ? "减少动画" : "自定义"} · 选择会保存在本站</span>${allEnabled ? "" : '<button data-action="enable-motion">启用完整动画并重播 ↻</button>'}</div>`;
}
/** 音质自检：只读地看账号会员字段与各档位实际返回 */
async function runQualityAudit() {
  const out = document.querySelector<HTMLElement>("#quality-audit-output");
  const button = document.querySelector<HTMLButtonElement>('[data-action="quality-audit"]');
  if (!out) return;
  out.hidden = false;
  out.textContent = "检测中…";
  if (button) button.disabled = true;
  const lines: string[] = [];
  try {
    const status = await fetchLoginStatusRaw();
    const profile = status?.profile ?? null;
    const loggedIn = Boolean(localStorage.getItem("cookie"));
    lines.push(`登录：${loggedIn ? (String(profile?.nickname ?? "") || "已登录（未取到昵称）") : "未登录"}`);
    if (profile) {
      lines.push(`userId：${String(profile.userId ?? "-")}`);
      const fields = ["vipType", "vipLevel", "redVipLevel", "svipType", "vipRights"];
      lines.push(
        "账号字段：" +
          fields
            .map((key) => `${key}=${JSON.stringify(profile[key] ?? null).slice(0, 80)}`)
            .join("  "),
      );
    }
    const tier = await detectAccountTier(true);
    lines.push(`会员等级：${tier.note}（${tier.tier}）`);
    const uid = Number(profile?.userId ?? 0);
    if (uid) {
      const vip = await fetchVipInfo(uid);
      if (vip) {
        const data = ((vip as { data?: Record<string, unknown> }).data ?? vip) as Record<string, unknown>;
        const summary = Object.keys(data)
          .slice(0, 12)
          .map((key) => `${key}=${JSON.stringify(data[key]).slice(0, 48)}`)
          .join("  ");
        lines.push(`vip/info：${summary}`);
      } else {
        lines.push("vip/info：没有返回（登录态可能已失效）");
      }
    }
    const songId = queue[queueCursor]?.id ?? songIdOf(records[selected]) ?? null;
    if (songId) {
      lines.push("", `档位实测（歌曲 ${songId}）：`);
      const probes = await probeQualityLevels(songId);
      for (const probe of probes) {
        const mark = probe.playable ? "✅" : probe.trial ? "⚠️ 试听" : probe.downgraded ? "⚠️ 降级" : "❌";
        const actual = probe.actual ? `实际 ${probe.actual}` : "无返回";
        const br = probe.br ? ` ${Math.round(probe.br / 1000)}k` : "";
        lines.push(`  ${probe.label} ${mark}  ${actual}${br}`);
      }
    } else {
      lines.push("队列里没有歌曲，先播放一首再检测。");
    }
  } catch (error) {
    lines.push(`检测失败：${error instanceof Error ? error.message : String(error)}`);
  } finally {
    out.textContent = lines.join("\n");
    if (button) button.disabled = false;
  }
}

type SettingsTab = "playback" | "interface" | "visual" | "mods" | "data" | "about";

interface DesktopUpdaterBridge {
  getAppMeta?: () => Promise<{
    name?: string;
    version?: string;
    githubRepo?: string;
    upstreamRepo?: string;
    upstreamAuthor?: string;
    upstreamLicense?: string;
    isDesktop?: boolean;
    installDir?: string;
    downloadedInstallerPath?: string;
    downloadedVersion?: string;
    downloadedKind?: "patch" | "setup";
  }>;
  openExternal?: (url: string) => Promise<boolean>;
  checkForUpdates?: (opts?: { repoOverride?: string }) => Promise<{
    ok: boolean;
    status: "available" | "up-to-date" | "ready" | "unconfigured" | "error";
    currentVersion: string;
    latestVersion?: string;
    hasUpdate?: boolean;
    updateKind?: "patch" | "setup";
    releaseName?: string;
    releaseNotes?: string;
    publishedAt?: string;
    releaseUrl?: string;
    downloadUrl?: string;
    fileName?: string;
    fileSize?: number;
    expectedSha256?: string;
    preserveDirs?: string[];
    fallbackDownloadUrl?: string;
    fallbackFileName?: string;
    fallbackFileSize?: number;
    fallbackSha256?: string;
    note?: string;
    error?: string;
  }>;
  downloadUpdate?: (payload: {
    downloadUrl: string;
    latestVersion: string;
    fileName?: string;
    fileSize?: number;
    expectedSha256?: string;
    updateKind?: "patch" | "setup";
    preserveDirs?: string[];
    fallbackDownloadUrl?: string;
    fallbackFileName?: string;
    fallbackFileSize?: number;
    fallbackSha256?: string;
  }) => Promise<{ ok: boolean; cancelled?: boolean; filePath?: string; verified?: boolean; updateKind?: "patch" | "setup"; error?: string }>;
  cancelUpdateDownload?: () => Promise<boolean>;
  installDownloadedUpdate?: () => Promise<{ ok: boolean; updateKind?: "patch" | "setup"; error?: string }>;
  onUpdateProgress?: (
    cb: (payload: {
      phase: "downloading" | "verifying" | "ready" | "error" | "cancelled";
      downloaded: number;
      total: number;
      percent: number;
      speedBps: number;
      source: string;
      updateKind?: "patch" | "setup";
      filePath?: string;
      error?: string;
    }) => void,
  ) => () => void;
}

function getUpdaterBridge(): DesktopUpdaterBridge | null {
  const b = (window as unknown as { __WALNUT_WINDOW__?: DesktopUpdaterBridge }).__WALNUT_WINDOW__;
  return b ?? null;
}

function openExternalUrl(rawUrl: string) {
  const clean = String(rawUrl || "").trim();
  if (!/^https?:\/\//i.test(clean)) return;
  const bridge = getUpdaterBridge();
  if (bridge?.openExternal) {
    void bridge.openExternal(clean);
    return;
  }
  window.open(clean, "_blank", "noopener,noreferrer");
}

function parseSemverClient(raw: string): [number, number, number] {
  const parts = String(raw || "")
    .trim()
    .replace(/^v/i, "")
    .split("-")[0]
    .split(".")
    .map((n) => parseInt(n, 10));
  return [
    Number.isFinite(parts[0]) ? parts[0] : 0,
    Number.isFinite(parts[1]) ? parts[1] : 0,
    Number.isFinite(parts[2]) ? parts[2] : 0,
  ];
}

function isNewerSemverClient(latest: string, current: string): boolean {
  const a = parseSemverClient(latest);
  const b = parseSemverClient(current);
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] > b[i];
  }
  return false;
}

function formatBytesHuman(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

const DEFAULT_AUREEL_META =
  typeof __AUREEL_META__ !== "undefined"
    ? __AUREEL_META__
    : {
        name: "Aureel",
        version: "1.0.0",
        githubRepo: "",
        upstreamRepo: "https://github.com/LBEILC/RhineLabUI",
        upstreamAuthor: "LBEILC",
        upstreamLicense: "MIT License",
      };

const updaterState = {
  version: DEFAULT_AUREEL_META.version || "1.0.0",
  githubRepo: (DEFAULT_AUREEL_META.githubRepo || "").trim(),
  upstreamRepo: DEFAULT_AUREEL_META.upstreamRepo || "https://github.com/LBEILC/RhineLabUI",
  upstreamAuthor: DEFAULT_AUREEL_META.upstreamAuthor || "LBEILC",
  upstreamLicense: DEFAULT_AUREEL_META.upstreamLicense || "MIT License",
  status: "idle" as
    | "idle"
    | "checking"
    | "up-to-date"
    | "available"
    | "downloading"
    | "verifying"
    | "ready"
    | "unconfigured"
    | "error",
  latestVersion: DEFAULT_AUREEL_META.version || "1.0.0",
  releaseName: "",
  releaseNotes: "",
  publishedAt: "",
  releaseUrl: "",
  updateKind: "setup" as "patch" | "setup",
  downloadUrl: "",
  fileName: "",
  fileSize: 0,
  expectedSha256: "",
  preserveDirs: [] as string[],
  fallbackDownloadUrl: "",
  fallbackFileName: "",
  fallbackFileSize: 0,
  fallbackSha256: "",
  percent: 0,
  downloaded: 0,
  total: 0,
  speedBps: 0,
  source: "",
  note: "",
  error: "",
};

const UPDATE_CHECK_STAMP_KEY = "aureel-last-update-check-v1";
const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

function syncUpdateDotIndicators() {
  const hasNew = updaterState.status === "available" || updaterState.status === "ready";
  document.body.dataset.hasUpdate = hasNew ? "1" : "0";
}

function updateAboutProgressDom() {
  if (modal !== "settings" || settingsTab !== "about") return;
  const fill = document.getElementById("about-update-fill");
  const label = document.getElementById("about-update-progress-label");
  if (fill) fill.style.width = `${Math.max(0, Math.min(100, updaterState.percent))}%`;
  if (label) {
    if (updaterState.status === "verifying") {
      label.textContent = "正在校验更新包 SHA-256 完整性…";
    } else if (updaterState.status === "downloading") {
      const doneStr = formatBytesHuman(updaterState.downloaded);
      const totStr = formatBytesHuman(updaterState.total || updaterState.fileSize);
      const spdStr = updaterState.speedBps > 0 ? `${formatBytesHuman(updaterState.speedBps)}/s` : "";
      const kindStr = updaterState.updateKind === "patch" ? "增量包 · " : "";
      const srcStr = updaterState.source ? `${updaterState.source} · ` : "";
      label.textContent = `${kindStr}${srcStr}${updaterState.percent}%${totStr ? ` (${doneStr} / ${totStr})` : doneStr ? ` (${doneStr})` : ""}${spdStr ? ` · ${spdStr}` : ""}`;
    }
  }
}

(() => {
  const bridge = getUpdaterBridge();
  if (!bridge) return;
  bridge.getAppMeta?.().then((meta) => {
    if (!meta) return;
    if (meta.version) updaterState.version = meta.version;
    if (typeof meta.githubRepo === "string") updaterState.githubRepo = meta.githubRepo.trim();
    if (meta.upstreamRepo) updaterState.upstreamRepo = meta.upstreamRepo;
    if (meta.downloadedInstallerPath && meta.downloadedVersion && isNewerSemverClient(meta.downloadedVersion, updaterState.version)) {
      updaterState.latestVersion = meta.downloadedVersion;
      updaterState.updateKind = meta.downloadedKind === "patch" ? "patch" : "setup";
      updaterState.status = "ready";
      updaterState.percent = 100;
      syncUpdateDotIndicators();
    }
    if (modal === "settings" && settingsTab === "about") refreshSettingsPane(true);
  }).catch(() => {});

  bridge.onUpdateProgress?.((p) => {
    const prevKind = updaterState.updateKind;
    if (p.updateKind === "patch" || p.updateKind === "setup") {
      updaterState.updateKind = p.updateKind;
    }
    updaterState.downloaded = p.downloaded || 0;
    updaterState.total = p.total || (updaterState.updateKind === "setup" && prevKind === "patch" ? updaterState.fallbackFileSize : updaterState.fileSize) || 0;
    updaterState.percent = p.percent || 0;
    updaterState.speedBps = p.speedBps || 0;
    updaterState.source = p.source || "";
    if (p.phase === "downloading" || p.phase === "verifying") {
      const prev = updaterState.status;
      updaterState.status = p.phase;
      if ((prev !== p.phase || prevKind !== updaterState.updateKind) && modal === "settings" && settingsTab === "about") refreshSettingsPane(true);
      else updateAboutProgressDom();
    } else if (p.phase === "ready") {
      updaterState.status = "ready";
      updaterState.percent = 100;
      syncUpdateDotIndicators();
      if (modal === "settings" && settingsTab === "about") refreshSettingsPane(true);
      const actionLabel = updaterState.updateKind === "patch" ? "立即重启并更新" : "立即重启并安装";
      notify(`Aureel v${updaterState.latestVersion} 已下载完成，可点击「${actionLabel}」`);
    } else if (p.phase === "cancelled") {
      updaterState.status = "available";
      updaterState.percent = 0;
      if (modal === "settings" && settingsTab === "about") refreshSettingsPane(true);
    } else if (p.phase === "error") {
      updaterState.status = "error";
      updaterState.error = p.error || "下载失败";
      if (modal === "settings" && settingsTab === "about") refreshSettingsPane(true);
    }
  });
})();

async function checkAppUpdates(manual = false) {
  if (updaterState.status === "checking" || updaterState.status === "downloading" || updaterState.status === "verifying") {
    return;
  }
  updaterState.status = "checking";
  updaterState.error = "";
  updaterState.note = "";
  if (modal === "settings" && settingsTab === "about") refreshSettingsPane(true);

  try {
    const bridge = getUpdaterBridge();
    if (bridge?.checkForUpdates) {
      const res = await bridge.checkForUpdates();
      if (!res.ok) {
        updaterState.status = "error";
        updaterState.error = res.error || "检查更新失败";
      } else {
        updaterState.status = res.status;
        updaterState.latestVersion = res.latestVersion || updaterState.version;
        updaterState.updateKind = res.updateKind === "patch" ? "patch" : "setup";
        updaterState.releaseName = res.releaseName || "";
        updaterState.releaseNotes = res.releaseNotes || "";
        updaterState.publishedAt = res.publishedAt || "";
        updaterState.releaseUrl = res.releaseUrl || "";
        updaterState.downloadUrl = res.downloadUrl || "";
        updaterState.fileName = res.fileName || "";
        updaterState.fileSize = res.fileSize || 0;
        updaterState.expectedSha256 = res.expectedSha256 || "";
        updaterState.preserveDirs = Array.isArray(res.preserveDirs) ? res.preserveDirs : [];
        updaterState.fallbackDownloadUrl = res.fallbackDownloadUrl || "";
        updaterState.fallbackFileName = res.fallbackFileName || "";
        updaterState.fallbackFileSize = res.fallbackFileSize || 0;
        updaterState.fallbackSha256 = res.fallbackSha256 || "";
        updaterState.note = res.note || "";
      }
    } else {
      const repo = updaterState.githubRepo.replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").replace(/^\/+|\/+$/g, "");
      if (!repo || !/^[^/\s]+\/[^/\s]+$/.test(repo)) {
        updaterState.status = "unconfigured";
      } else {
        const resp = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
          headers: { Accept: "application/vnd.github+json" },
        });
        if (resp.status === 404) {
          updaterState.status = "up-to-date";
          updaterState.releaseUrl = `https://github.com/${repo}/releases`;
          updaterState.note = "仓库暂未发布 Release";
        } else if (!resp.ok) {
          updaterState.status = "error";
          updaterState.error = `GitHub API 返回 HTTP ${resp.status}`;
        } else {
          const data = (await resp.json()) as {
            tag_name?: string;
            name?: string;
            body?: string;
            published_at?: string;
            html_url?: string;
            assets?: Array<{ name?: string; browser_download_url?: string; size?: number }>;
          };
          const latest = String(data.tag_name || data.name || "").replace(/^v/i, "").trim() || updaterState.version;
          const assets = Array.isArray(data.assets) ? data.assets : [];
          const exe = assets.find((a) => /Aureel-Setup-.*\.exe$/i.test(a.name || "")) || assets.find((a) => /\.exe$/i.test(a.name || ""));
          const hasUpd = isNewerSemverClient(latest, updaterState.version);
          updaterState.status = hasUpd ? "available" : "up-to-date";
          updaterState.latestVersion = latest;
          updaterState.releaseName = String(data.name || `v${latest}`);
          updaterState.releaseNotes = String(data.body || "").trim();
          updaterState.publishedAt = String(data.published_at || "");
          updaterState.releaseUrl = String(data.html_url || `https://github.com/${repo}/releases`);
          updaterState.downloadUrl = exe?.browser_download_url || "";
          updaterState.fileName = exe?.name || "";
          updaterState.fileSize = Number(exe?.size || 0);
        }
      }
    }
    try {
      localStorage.setItem(UPDATE_CHECK_STAMP_KEY, String(Date.now()));
    } catch {}
  } catch (err) {
    updaterState.status = "error";
    updaterState.error = err instanceof Error ? err.message : "网络连接失败";
  }

  syncUpdateDotIndicators();
  if (modal === "settings" && settingsTab === "about") refreshSettingsPane(true);

  if (updaterState.status === "available" || updaterState.status === "ready") {
    notify(`发现新版本 Aureel v${updaterState.latestVersion} · 可在「设置 → 关于与更新」升级`);
  } else if (manual) {
    if (updaterState.status === "up-to-date") notify(`当前已是最新版本 v${updaterState.version}`);
    else if (updaterState.status === "unconfigured") notify("尚未在 app-meta.json 绑定 GitHub 仓库地址");
    else if (updaterState.status === "error") notify(`检查更新失败：${updaterState.error}`);
  }
}

async function downloadAppUpdate() {
  const bridge = getUpdaterBridge();
  if (!bridge?.downloadUpdate || !updaterState.downloadUrl) {
    if (updaterState.releaseUrl) openExternalUrl(updaterState.releaseUrl);
    return;
  }
  updaterState.status = "downloading";
  updaterState.percent = 0;
  updaterState.downloaded = 0;
  updaterState.error = "";
  if (modal === "settings" && settingsTab === "about") refreshSettingsPane(true);
  const res = await bridge.downloadUpdate({
    downloadUrl: updaterState.downloadUrl,
    latestVersion: updaterState.latestVersion,
    fileName: updaterState.fileName,
    fileSize: updaterState.fileSize,
    expectedSha256: updaterState.expectedSha256,
    updateKind: updaterState.updateKind,
    preserveDirs: updaterState.preserveDirs,
    fallbackDownloadUrl: updaterState.fallbackDownloadUrl,
    fallbackFileName: updaterState.fallbackFileName,
    fallbackFileSize: updaterState.fallbackFileSize,
    fallbackSha256: updaterState.fallbackSha256,
  });
  if (!res.ok && !res.cancelled) {
    updaterState.status = "error";
    updaterState.error = res.error || "下载更新失败";
    if (modal === "settings" && settingsTab === "about") refreshSettingsPane(true);
    notify(`更新下载失败：${updaterState.error}`);
  }
}

async function cancelAppUpdateDownload() {
  const bridge = getUpdaterBridge();
  if (bridge?.cancelUpdateDownload) await bridge.cancelUpdateDownload();
  updaterState.status = "available";
  updaterState.percent = 0;
  if (modal === "settings" && settingsTab === "about") refreshSettingsPane(true);
  notify("已取消更新下载");
}

async function installAppUpdate() {
  const bridge = getUpdaterBridge();
  if (!bridge?.installDownloadedUpdate) return;
  const res = await bridge.installDownloadedUpdate();
  if (!res.ok) {
    notify(`无法启动更新：${res.error || "更新包不可用"}`);
  } else {
    notify(res.updateKind === "patch" ? "正在退出并应用增量更新…" : "正在退出并拉起自动升级程序…");
  }
}

// 启动 6.5 秒后静默检查一次新版本（6 小时节流，仅在已绑定 GitHub 仓库且开启自动检查时执行）
window.setTimeout(() => {
  if (!prefs.autoCheckUpdates || !updaterState.githubRepo) return;
  try {
    const last = Number(localStorage.getItem(UPDATE_CHECK_STAMP_KEY) || "0");
    if (Number.isFinite(last) && Date.now() - last < UPDATE_CHECK_INTERVAL_MS) return;
  } catch {}
  void checkAppUpdates(false);
}, 6500);
let settingsTab: SettingsTab = "playback";

function prefSwitchMarkup(key: string, checked: boolean, label: string) {
  return `<label class="pref-switch" aria-label="${label}"><input type="checkbox" data-pref="${key}" ${checked ? "checked" : ""}/><span class="pref-switch-track"></span></label>`;
}

function settingsHeadMarkup(tab: SettingsTab): string {
  if (tab === "playback") {
    return `<h2>播放与歌词</h2><p>自定义首选音质、双语歌词显示与续播习惯，修改即刻生效。</p>`;
  }
  if (tab === "interface") {
    return `<h2>界面与交互</h2><p>调整外观配色、左侧播放队列抽屉行为与操作反馈。</p>`;
  }
  if (tab === "visual") {
    return `<h2>画面与动效</h2><p>平衡 3D 磁带阵列的清晰度、帧率上限与显卡功耗。</p>`;
  }
  if (tab === "mods") {
    return `<h2>音源模组</h2><p>热插拔管理外部音源模组包与自定义订阅源，无需重启即刻生效。</p>`;
  }
  if (tab === "about") {
    return `<h2>关于与更新</h2><p>查看当前版本、检测 GitHub 新版一键升级，以及开源项目致谢与许可说明。</p>`;
  }
  return `<h2>快捷键与数据</h2><p>常用键盘控制速查、本机音乐服务自检与本地缓存清理。</p>`;
}

interface GlobalHotkeysSnapshot {
  enabled: boolean;
  bindings: Record<string, string>;
  status: Record<string, "ok" | "conflict" | "disabled" | "empty">;
}

const HOTKEY_ITEMS: ReadonlyArray<{ action: string; label: string }> = [
  { action: "toggle-play", label: "播放 / 暂停" },
  { action: "prev", label: "上一首" },
  { action: "next", label: "下一首" },
  { action: "vol-up", label: "增大音量" },
  { action: "vol-down", label: "减小音量" },
  { action: "toggle-lyrics", label: "开关桌面歌词" },
  { action: "toggle-lyrics-lock", label: "锁定 / 解锁桌面歌词" },
  { action: "toggle-like", label: "喜欢 / 取消喜欢" },
];

let globalHotkeysSnapshot: GlobalHotkeysSnapshot = {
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
  status: {},
};
let recordingHotkeyAction: string | null = null;

function formatAcceleratorLabel(accel: string): string {
  if (!accel) return "未设置";
  return accel
    .replace(/CommandOrControl/gi, "Ctrl")
    .replace(/\bLeft\b/g, "←")
    .replace(/\bRight\b/g, "→")
    .replace(/\bUp\b/g, "↑")
    .replace(/\bDown\b/g, "↓")
    .replace(/\+/g, " + ");
}

function keyEventToAccelerator(ev: KeyboardEvent): string | null {
  const mods: string[] = [];
  if (ev.ctrlKey || ev.metaKey) mods.push("CommandOrControl");
  if (ev.altKey) mods.push("Alt");
  if (ev.shiftKey) mods.push("Shift");

  const code = ev.code;
  const key = ev.key;
  if (["Control", "Alt", "Shift", "Meta"].includes(key)) return null;

  let mainKey = "";
  if (code === "Space" || key === " ") mainKey = "Space";
  else if (code === "ArrowLeft") mainKey = "Left";
  else if (code === "ArrowRight") mainKey = "Right";
  else if (code === "ArrowUp") mainKey = "Up";
  else if (code === "ArrowDown") mainKey = "Down";
  else if (/^Key([A-Z])$/.test(code)) mainKey = code.slice(3);
  else if (/^Digit([0-9])$/.test(code)) mainKey = code.slice(5);
  else if (/^F([1-9]|1[0-2])$/.test(code)) mainKey = code;
  else if (code === "Minus") mainKey = "-";
  else if (code === "Equal") mainKey = "=";
  else if (code === "BracketLeft") mainKey = "[";
  else if (code === "BracketRight") mainKey = "]";
  else if (code === "Comma") mainKey = ",";
  else if (code === "Period") mainKey = ".";
  else if (code === "Slash") mainKey = "/";
  else if (["MediaPlayPause", "MediaNextTrack", "MediaPreviousTrack", "MediaStop"].includes(key)) mainKey = key;
  else return null;

  const isSingleAllowed = /^F([1-9]|1[0-2])$/.test(mainKey) || mainKey.startsWith("Media");
  if (!mods.length && !isSingleAllowed) return null;
  return [...mods, mainKey].join("+");
}

function globalHotkeysSettingsMarkup(): string {
  if (!isDesktopClient()) return "";
  const st = globalHotkeysSnapshot;
  const rows = HOTKEY_ITEMS.map(({ action, label }) => {
    const accel = st.bindings[action] || "";
    const status = st.status[action] || (st.enabled ? (accel ? "ok" : "empty") : "disabled");
    const isRec = recordingHotkeyAction === action;
    const isConflict = !isRec && st.enabled && status === "conflict";
    const isMuted = !isRec && (!st.enabled || !accel);
    const cls = `hk-keycap${isRec ? " is-recording" : ""}${isConflict ? " is-conflict" : ""}${isMuted ? " is-muted" : ""}`;
    const txt = isRec ? "请按下组合键…" : escapeHtml(formatAcceleratorLabel(accel));
    const badge = isConflict ? `<span class="hk-badge">已被占用</span>` : "";
    return (
      `<div class="pref-row"><div class="pref-meta"><strong>${label}</strong></div>` +
      `<button type="button" class="${cls}" data-hk-record="${action}" title="点击录入新快捷键，Backspace 清除，Esc 取消">${txt}${badge}</button></div>`
    );
  }).join("");

  return (
    `<div class="pref-section-label">全局系统快捷键</div>` +
    `<div class="pref-card">` +
    `<div class="pref-row"><div class="pref-meta"><strong>启用全局快捷键</strong><span>退入托盘或在其他应用全屏时仍可直接切歌与控制音量</span></div>` +
    `<div class="hk-row-actions">` +
    `<button type="button" class="pref-action-btn" data-hk-reset>恢复默认</button>` +
    `<label class="pref-switch" aria-label="启用全局快捷键"><input type="checkbox" data-hk-toggle ${st.enabled ? "checked" : ""}/><span class="pref-switch-track"></span></label>` +
    `</div></div>` +
    rows +
    `</div>`
  );
}

function rerenderHotkeysInSettings() {
  if (modal !== "settings" || settingsTab !== "data") return;
  const b = document.getElementById("settings-body");
  if (!b) return;
  const prev = b.scrollTop;
  b.innerHTML = settingsPaneMarkup("data");
  b.scrollTop = prev;
  requestAnimationFrame(() => syncSettingsSegSliders(true));
}

document.addEventListener("change", (ev) => {
  const input = ev.target as HTMLInputElement | null;
  if (!input || !input.matches("[data-hk-toggle]")) return;
  recordingHotkeyAction = null;
  audio.play("ui-tick");
  const nextEnabled = Boolean(input.checked);
  const winBridge = (window as unknown as {
    __WALNUT_WINDOW__?: {
      updateGlobalHotkeys?: (cfg: { enabled?: boolean; bindings?: Record<string, string> }) => Promise<GlobalHotkeysSnapshot>;
    };
  }).__WALNUT_WINDOW__;
  void winBridge?.updateGlobalHotkeys?.({ enabled: nextEnabled }).then((snap) => {
    if (snap) globalHotkeysSnapshot = snap;
    rerenderHotkeysInSettings();
    notify(nextEnabled ? "已启用全局系统快捷键" : "已关闭全局系统快捷键");
  });
});

document.addEventListener("click", (ev) => {
  const target = ev.target as HTMLElement | null;
  if (!target) return;
  const winBridge = (window as unknown as {
    __WALNUT_WINDOW__?: {
      resetGlobalHotkeys?: () => Promise<GlobalHotkeysSnapshot>;
    };
  }).__WALNUT_WINDOW__;

  const resetBtn = target.closest<HTMLElement>("[data-hk-reset]");
  if (resetBtn) {
    ev.stopPropagation();
    recordingHotkeyAction = null;
    audio.play("confirm");
    void winBridge?.resetGlobalHotkeys?.().then((snap) => {
      if (snap) globalHotkeysSnapshot = snap;
      rerenderHotkeysInSettings();
      notify("全局快捷键已恢复默认");
    });
    return;
  }

  const recBtn = target.closest<HTMLElement>("[data-hk-record]");
  if (recBtn && recBtn.dataset.hkRecord) {
    ev.stopPropagation();
    audio.play("ui-tick");
    const act = recBtn.dataset.hkRecord;
    recordingHotkeyAction = recordingHotkeyAction === act ? null : act;
    rerenderHotkeysInSettings();
    return;
  }

  if (recordingHotkeyAction) {
    recordingHotkeyAction = null;
    rerenderHotkeysInSettings();
  }
});

window.addEventListener(
  "keydown",
  (ev) => {
    if (!recordingHotkeyAction) return;
    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation();
    const act = recordingHotkeyAction;
    const winBridge = (window as unknown as {
      __WALNUT_WINDOW__?: {
        updateGlobalHotkeys?: (cfg: { enabled?: boolean; bindings?: Record<string, string> }) => Promise<GlobalHotkeysSnapshot>;
      };
    }).__WALNUT_WINDOW__;

    if (ev.key === "Escape") {
      recordingHotkeyAction = null;
      rerenderHotkeysInSettings();
      return;
    }
    if (ev.key === "Backspace" || ev.key === "Delete") {
      recordingHotkeyAction = null;
      audio.play("ui-tick");
      void winBridge?.updateGlobalHotkeys?.({ bindings: { [act]: "" } }).then((snap) => {
        if (snap) globalHotkeysSnapshot = snap;
        rerenderHotkeysInSettings();
        notify("已清除该项全局快捷键");
      });
      return;
    }
    const accel = keyEventToAccelerator(ev);
    if (!accel) return;
    recordingHotkeyAction = null;
    audio.play("confirm");
    void winBridge?.updateGlobalHotkeys?.({ enabled: true, bindings: { [act]: accel } }).then((snap) => {
      if (snap) globalHotkeysSnapshot = snap;
      rerenderHotkeysInSettings();
      const conflict = snap?.status?.[act] === "conflict";
      notify(conflict ? `「${formatAcceleratorLabel(accel)}」已被其他软件占用，请换一组按键` : `已绑定全局快捷键 ${formatAcceleratorLabel(accel)}`);
    });
  },
  true,
);

function settingsPaneMarkup(tab: SettingsTab): string {
  if (tab === "mods") {
    return renderSourceModsSettingsPane();
  }
  if (tab === "playback") {
    return (
      `<div class="pref-section-label">音频与曲目</div>` +
      `<div class="pref-card">` +
      `<div class="pref-row"><div class="pref-meta"><strong>显示 VIP / 付费歌曲</strong><span>关闭后自动过滤队列、发现页与搜索中的 VIP 会员及付费曲目（不删除已有收藏）</span></div>${prefSwitchMarkup("showVipTracks", prefs.showVipTracks, "显示 VIP / 付费歌曲")}</div>` +
      `<div class="pref-row"><div class="pref-meta"><strong>试听结束自动切换下一首</strong><span>开启后 VIP 试听片段播至进度条圆点处自动切下一首；关闭则停在圆点处</span></div>${prefSwitchMarkup("trialAutoNext", prefs.trialAutoNext, "试听结束自动切换下一首")}</div>` +
      `<div class="pref-row"><div class="pref-meta"><strong>酷狗概念版免费听</strong><span>酷狗概念版官方功能：开启后非会员可经免费通道播放 128k 完整版；关闭后 VIP 曲目仅播试听片段</span></div>${prefSwitchMarkup("kugouFreeListen", prefs.kugouFreeListen, "酷狗概念版免费听")}</div>` +
      `<div class="pref-row"><div class="pref-meta"><strong>启动时恢复上次队列与进度</strong><span>重新打开页面时自动停在上次听到的曲目与暂停断点</span></div>${prefSwitchMarkup("resumeOnLaunch", prefs.resumeOnLaunch, "启动时恢复上次队列与进度")}</div>` +
      `<div class="pref-row"><div class="pref-meta"><strong>播放渐入时间</strong><span>开始或恢复播放时的柔和音量渐强时长（0.0s 为关闭）</span></div><div class="pref-range-wrap"><input aria-label="播放渐入时间" data-fade="fadeInSec" type="range" min="0" max="5" step="0.1" value="${prefs.fadeInSec.toFixed(1)}"/><output>${prefs.fadeInSec <= 0.02 ? "关闭" : `${prefs.fadeInSec.toFixed(1)}s`}</output></div></div>` +
      `<div class="pref-row"><div class="pref-meta"><strong>暂停渐出时间</strong><span>点击暂停或切歌时的平滑音量淡出时长（0.0s 为关闭）</span></div><div class="pref-range-wrap"><input aria-label="暂停渐出时间" data-fade="fadeOutSec" type="range" min="0" max="5" step="0.1" value="${prefs.fadeOutSec.toFixed(1)}"/><output>${prefs.fadeOutSec <= 0.02 ? "关闭" : `${prefs.fadeOutSec.toFixed(1)}s`}</output></div></div>` +
      `</div>` +
      `<div class="pref-section-label">歌词与特写界面</div>` +
      `<div class="pref-card">` +
      `<div class="pref-row"><div class="pref-meta"><strong>显示双语歌词翻译</strong><span>关闭后仅展示原词；也可在特写页顶部点「译」快速切换</span></div>${prefSwitchMarkup("showLyricTranslation", prefs.showLyricTranslation, "显示双语歌词翻译")}</div>` +
      `<div class="pref-row"><div class="pref-meta"><strong>开场歌曲与制作信息</strong><span>智能模式（默认）：前奏够长则均匀展示作词/作曲表，不够长则整块隐藏</span></div>` +
      `<div class="pref-segmented" role="group" aria-label="开场歌曲与制作信息"><span class="pref-seg-slider" aria-hidden="true"></span>` +
      ([["smart", "智能"], ["hide", "隐藏"], ["keep", "保留"]] as const)
        .map(([val, text]) => `<button type="button" class="pref-seg-btn" data-pref-seg="lyricStaffPolicy" data-val="${val}" aria-pressed="${prefs.lyricStaffPolicy === val}">${text}</button>`)
        .join("") +
      `</div></div>` +
      `<div class="pref-row"><div class="pref-meta"><strong>全平台跨源逐词动效增强</strong><span>本平台仅有逐行 LRC 时自动向其它平台借用真逐字音拍（KRC / QRC / YRC / TTML），经四维防漂移与多语种脚本守卫验收，版本不符自动回退原词</span></div>${prefSwitchMarkup("krcCrossEnhance", prefs.krcCrossEnhance, "跨源逐词动效增强")}</div>` +
      `<div class="pref-row"><div class="pref-meta"><strong>跨源逐字优先源</strong><span>当原平台缺少逐字时优先尝试哪个逐字词库；未命中自动回退其余词库</span></div>` +
      `<div class="pref-segmented" role="group" aria-label="跨源逐字优先源"><span class="pref-seg-slider" aria-hidden="true"></span>` +
      ([["auto", "自动智能"], ["kugou", "酷狗 KRC"], ["qq", "QQ QRC"], ["netease", "网易云/AMLL"]] as const)
        .map(([val, text]) => `<button type="button" class="pref-seg-btn" data-pref-seg="crossWordSource" data-val="${val}" aria-pressed="${prefs.crossWordSource === val}">${text}</button>`)
        .join("") +
      `</div></div>` +
      `<div class="pref-row"><div class="pref-meta"><strong>歌词景深聚焦</strong><span>当前句 100% 锐利、远行轻柔虚化；鼠标移入歌词区瞬间恢复清晰</span></div>${prefSwitchMarkup("lyricFocusBlur", prefs.lyricFocusBlur, "歌词景深聚焦")}</div>` +
      `<div class="pref-row"><div class="pref-meta"><strong>歌词字号</strong><span>平滑缩放实时歌词的原词与译文大小</span></div>` +
      `<div class="pref-segmented" role="group" aria-label="歌词字号"><span class="pref-seg-slider" aria-hidden="true"></span>` +
      ([["compact", "紧凑"], ["normal", "标准"], ["large", "放大"]] as const)
        .map(([val, text]) => `<button type="button" class="pref-seg-btn" data-pref-seg="lyricScale" data-val="${val}" aria-pressed="${prefs.lyricScale === val}">${text}</button>`)
        .join("") +
      `</div></div>` +
      `<div class="pref-row"><div class="pref-meta"><strong>进入特写默认页签</strong><span>打开曲目特写时优先展示实时歌词还是曲目档案</span></div>` +
      `<div class="pref-segmented" role="group" aria-label="进入特写默认页签"><span class="pref-seg-slider" aria-hidden="true"></span>` +
      ([["lyrics", "01 实时歌词"], ["overview", "02 曲目档案"]] as const)
        .map(([val, text]) => `<button type="button" class="pref-seg-btn" data-pref-seg="defaultDetailTab" data-val="${val}" aria-pressed="${prefs.defaultDetailTab === val}">${text}</button>`)
        .join("") +
      `</div></div>` +
      `</div>`
    );
  }
  if (tab === "interface") {
    const dark = prefs.colorTheme === "dark";
    const soundPct = Math.round(prefs.soundVolume * 100);
    return (
      `<div class="pref-section-label">外观与抽屉</div>` +
      `<div class="pref-card">` +
      `<div class="pref-row"><div class="pref-meta"><strong>界面配色 · 潮汐与沙滩</strong><span>涨潮入夜、退潮见沙，3D 磁带阵列随深海浪花逐张起伏过渡</span></div>` +
      `<div class="pref-segmented" role="group" aria-label="界面配色"><span class="pref-seg-slider" aria-hidden="true"></span>` +
      `<button type="button" class="pref-seg-btn" data-color-theme="light" aria-pressed="${!dark}">暖白沙滩</button>` +
      `<button type="button" class="pref-seg-btn" data-color-theme="dark" aria-pressed="${dark}">深海潮水</button>` +
      `</div></div>` +
      `<div class="pref-row"><div class="pref-meta"><strong>专辑封面动态氛围色</strong><span>提取封面主色，轻柔渗透播放条、播放队列与搜索/歌单封面周围</span></div>${prefSwitchMarkup("albumAccent", prefs.albumAccent, "专辑封面动态氛围色")}</div>` +
      `<div class="pref-row"><div class="pref-meta"><strong>音频频谱与鼓点律动</strong><span>启用播放条微频谱声波、播放键鼓点光环、真实 EQ 柱与特写 BPM 灯</span></div>${prefSwitchMarkup("audioFx", prefs.audioFx, "音频频谱与鼓点律动")}</div>` +
      `<div class="pref-row pref-row--stack"><div class="pref-meta"><strong>侧边栏移开鼠标后自动收起</strong><span>呼出左右侧边栏后，鼠标离开多久自动缩回</span></div>` +
      `<div class="pref-segmented" role="group" aria-label="侧边栏自动收起时间"><span class="pref-seg-slider" aria-hidden="true"></span>` +
      ([["0.1", "0.1 秒"], ["0.2", "0.2 秒"], ["0.3", "0.3 秒"], ["0.6", "0.6 秒"], ["1.2", "1.2 秒"], ["0", "手动关闭"]] as const)
        .map(([val, text]) => `<button type="button" class="pref-seg-btn" data-pref-seg="queueAutoHideSec" data-val="${val}" aria-pressed="${String(prefs.queueAutoHideSec) === val}">${text}</button>`)
        .join("") +
      `</div></div>` +
      `<div class="pref-row"><div class="pref-meta"><strong>屏幕左边缘悬停呼出侧边栏</strong><span>关闭后可避免拖拽 3D 阵列左侧时误触，仍可用队列按钮或快捷键 Q 呼出</span></div>${prefSwitchMarkup("queueEdgeHover", prefs.queueEdgeHover, "屏幕左边缘悬停呼出侧边栏")}</div>` +
      `</div>` +
      `<div class="pref-section-label">操作与反馈</div>` +
      `<div class="pref-card">` +
      `<div class="pref-row"><div class="pref-meta"><strong>点击 3D 磁带立即播放</strong><span>关闭后点击磁带仅做选中预览，点「播放」或按回车再出声</span></div>${prefSwitchMarkup("autoplayOnSelect", prefs.autoplayOnSelect, "点击磁带立即播放")}</div>` +
      `<div class="pref-row"><div class="pref-meta"><strong>底部操作微提示</strong><span>控制切音质、调音量、切换模式等轻提示胶囊（错误提醒始终保留）</span></div>${prefSwitchMarkup("showToasts", prefs.showToasts, "底部操作微提示")}</div>` +
      `<div class="pref-row"><div class="pref-meta"><strong>界面交互音效</strong><span>按键点击与切换档案时的轻柔反馈音</span></div>${prefSwitchMarkup("sound", prefs.sound, "界面交互音效")}</div>` +
      `<div class="pref-row"><div class="pref-meta"><strong>交互音效音量</strong><span>独立于音乐音量</span></div><div class="pref-range-wrap"><input aria-label="音效音量" data-volume="soundVolume" type="range" min="0" max="100" step="1" value="${soundPct}"/><output>${soundPct}%</output></div></div>` +
      `</div>`
    );
  }
  if (tab === "visual") {
    const preset = matchingPreset(prefs.rendering);
    const motionPreset = motionPresetFor(prefs.motion);
    return (
      `<div class="pref-section-label">3D 渲染画质</div>` +
      `<div class="pref-card">` +
      (!isWallpaper
        ? `<div class="pref-row"><div class="pref-meta"><strong>超级性能模式</strong><span>一键降低三维渲染负载，保留完整流畅交互</span></div>${prefSwitchMarkup("superPerformance", prefs.superPerformance, "超级性能模式")}</div>`
        : "") +
      (isDesktopClient()
        ? `<div class="pref-row"><div class="pref-meta"><strong>其他应用全屏时自动休眠</strong><span>全屏游戏或视频时暂停 3D 渲染以省内存，切回瞬时恢复</span></div>${prefSwitchMarkup("hibernateOnOtherFullscreen", prefs.hibernateOnOtherFullscreen, "其他应用全屏时自动休眠")}</div>`
        : "") +
      `<div class="pref-row"><div class="pref-meta"><strong>目标渲染帧率</strong><span id="pref-fps-live-hint">${formatFpsLiveHint()}</span></div>` +
      `<div class="pref-segmented" role="group" aria-label="目标渲染帧率"><span class="pref-seg-slider" aria-hidden="true"></span>` +
      VALID_TARGET_FPS.map(
        (v) =>
          `<button type="button" class="pref-seg-btn" data-pref-seg="targetFps" data-val="${v}" aria-pressed="${prefs.targetFps === v}">${v} FPS</button>`,
      ).join("") +
      `</div></div>` +
      `<div class="pref-row"><div class="pref-meta"><strong>画质预设</strong><span>按设备显卡能力快速切换渲染精度</span></div>` +
      `<div class="pref-segmented" role="group" aria-label="画质预设"><span class="pref-seg-slider" aria-hidden="true"></span>` +
      ((Object.keys(presetLabels) as QualityPreset[])
        .map((key) => `<button type="button" class="pref-seg-btn" data-quality-preset-btn="${key}" aria-pressed="${preset === key}">${presetLabels[key]}</button>`)
        .join("")) +
      `</div></div>` +
      `</div>` +
      `<details class="pref-details"><summary>高级图形参数（清晰度 / 抗锯齿 / 阴影 / 景深）</summary><div class="pref-details-body">${qualityMarkup(prefs.rendering).replace('<details class="quality-advanced">', '<details class="quality-advanced" open>')}</div></details>` +
      `<div class="pref-section-label">动效与视角</div>` +
      `<div class="pref-card">` +
      `<div class="pref-row"><div class="pref-meta"><strong>动效模式</strong><span>完整保留阵列起伏与过渡，或切换为减弱动效</span></div>` +
      `<div class="pref-segmented" role="group" aria-label="动效模式"><span class="pref-seg-slider" aria-hidden="true"></span>` +
      `<button type="button" class="pref-seg-btn" data-action="motion-preset" data-preset="full" aria-pressed="${motionPreset === "full"}">完整动效</button>` +
      `<button type="button" class="pref-seg-btn" data-action="motion-preset" data-preset="reduced" aria-pressed="${motionPreset === "reduced"}">减弱动效</button>` +
      `</div></div>` +
      `<div class="pref-row"><div class="pref-meta"><strong>视角与开场动画</strong><span>重置 3D 镜头并重新播放开场过场</span></div><button type="button" class="pref-action-btn" data-action="restart">重置视角 ↻</button></div>` +
      `</div>` +
      `<details class="pref-details"><summary>动效分项开关（开场 / 阵列 / 详情 / 360°）</summary><div class="pref-details-body">${motionSettingsMarkup(prefs.motion, prefs.motionPreset).replace('<details class="motion-advanced">', '<details class="motion-advanced" open>')}</div></details>`
    );
  }
  if (tab === "about") {
    const desktop = isDesktopClient();
    const repoSlug = updaterState.githubRepo
      .replace(/^https?:\/\/github\.com\//i, "")
      .replace(/\.git$/i, "")
      .replace(/^\/+|\/+$/g, "");
    const projectRepoUrl = repoSlug ? `https://github.com/${repoSlug}` : "";
    const releasesUrl = updaterState.releaseUrl || (repoSlug ? `https://github.com/${repoSlug}/releases` : "");
    const upstreamUrl = updaterState.upstreamRepo || "https://github.com/LBEILC/RhineLabUI";
    const kindLabel = updaterState.updateKind === "patch" ? "增量更新" : "完整更新";
    const sizeText = updaterState.fileSize > 0 ? ` ${formatBytesHuman(updaterState.fileSize)}` : "";

    let statusPill = `<span class="about-status-pill">当前版本 v${escapeHtml(updaterState.version)}</span>`;
    let primaryActions = `<button type="button" class="pref-action-btn about-primary-btn" data-action="update-check">检查更新</button>`;
    let progressHtml = "";

    if (updaterState.status === "checking") {
      statusPill = `<span class="about-status-pill is-busy">正在检测新版本…</span>`;
      primaryActions = `<button type="button" class="pref-action-btn" disabled>检查中…</button>`;
    } else if (updaterState.status === "up-to-date") {
      statusPill = `<span class="about-status-pill is-ok">✓ 已是最新版本${updaterState.note ? `（${escapeHtml(updaterState.note)}）` : ""}</span>`;
      primaryActions = `<button type="button" class="pref-action-btn" data-action="update-check">重新检查</button>`;
    } else if (updaterState.status === "available") {
      statusPill = `<span class="about-status-pill is-new">✦ 发现新版本 v${escapeHtml(updaterState.latestVersion)} · ${kindLabel}${escapeHtml(sizeText)}</span>`;
      primaryActions = desktop && updaterState.downloadUrl
        ? `<button type="button" class="pref-action-btn about-primary-btn" data-action="update-download">立即下载更新</button>` +
          (releasesUrl ? `<button type="button" class="pref-action-btn" data-action="open-external" data-url="${escapeHtml(releasesUrl)}">查看 Release</button>` : "")
        : (releasesUrl ? `<button type="button" class="pref-action-btn about-primary-btn" data-action="open-external" data-url="${escapeHtml(releasesUrl)}">前往 GitHub 下载</button>` : "");
    } else if (updaterState.status === "downloading" || updaterState.status === "verifying") {
      statusPill = `<span class="about-status-pill is-busy">${updaterState.status === "verifying" ? "正在校验更新包完整性…" : `正在下载 v${escapeHtml(updaterState.latestVersion)}（${kindLabel}）…`}</span>`;
      primaryActions = `<button type="button" class="pref-action-btn danger" data-action="update-cancel">取消下载</button>`;
      const doneStr = formatBytesHuman(updaterState.downloaded);
      const totStr = formatBytesHuman(updaterState.total || updaterState.fileSize);
      const spdStr = updaterState.speedBps > 0 ? ` · ${formatBytesHuman(updaterState.speedBps)}/s` : "";
      const kindPrefix = updaterState.updateKind === "patch" ? "增量包 · " : "";
      const initLabel =
        updaterState.status === "verifying"
          ? "正在校验更新包 SHA-256 完整性…"
          : `${kindPrefix}${updaterState.source ? `${updaterState.source} · ` : ""}${updaterState.percent}%${totStr ? ` (${doneStr} / ${totStr})` : ""}${spdStr}`;
      progressHtml =
        `<div class="about-progress-wrap">` +
          `<div class="about-progress-track"><div class="about-progress-fill" id="about-update-fill" style="width:${Math.max(0, Math.min(100, updaterState.percent))}%"></div></div>` +
          `<div class="about-progress-label" id="about-update-progress-label">${escapeHtml(initLabel)}</div>` +
        `</div>`;
    } else if (updaterState.status === "ready") {
      statusPill = `<span class="about-status-pill is-ok">✓ 新版本 v${escapeHtml(updaterState.latestVersion)} 已就绪（${kindLabel}已通过校验）</span>`;
      primaryActions = `<button type="button" class="pref-action-btn about-primary-btn" data-action="update-install">${updaterState.updateKind === "patch" ? "立即重启并更新" : "立即重启并安装"}</button>`;
    } else if (updaterState.status === "unconfigured") {
      statusPill = `<span class="about-status-pill">待绑定 GitHub 仓库 · 开源发布后即可一键自动更新</span>`;
      primaryActions = `<button type="button" class="pref-action-btn" data-action="update-check">重新检测</button>`;
    } else if (updaterState.status === "error") {
      statusPill = `<span class="about-status-pill is-err">检查/下载失败：${escapeHtml(updaterState.error || "请稍后重试")}</span>`;
      primaryActions =
        `<button type="button" class="pref-action-btn" data-action="update-check">重试</button>` +
        (releasesUrl ? `<button type="button" class="pref-action-btn" data-action="open-external" data-url="${escapeHtml(releasesUrl)}">浏览器打开 Release</button>` : "");
    }

    const formattedNotes = updaterState.releaseNotes
      ? escapeHtml(updaterState.releaseNotes)
          .replace(/^#{1,6}\s+(.+)$/gm, "<strong>$1</strong>")
          .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
          .replace(/`([^`]+)`/g, "<code>$1</code>")
          .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1")
          .replace(/\r?\n/g, "<br/>")
      : "";
    const notesHtml = formattedNotes
      ? `<details class="pref-details about-notes-details"${updaterState.status === "available" || updaterState.status === "ready" ? " open" : ""}><summary>v${escapeHtml(updaterState.latestVersion)} 更新日志</summary><div class="pref-details-body about-notes-body">${formattedNotes}</div></details>`
      : "";

    return (
      `<div class="about-hero-card">` +
        `<div class="about-hero-top">` +
          `<div class="about-brand-block">` +
            `<div class="about-emblem" aria-hidden="true"><svg class="about-emblem-svg" viewBox="0 0 64 64" fill="none"><rect class="about-emblem-bg" x="2.18" y="2.18" width="59.64" height="59.64" rx="11.01" fill="#111824"/><path d="M 11.77 48.51 L 22.74 21.35 A 9.98 9.98 0 0 1 41.26 21.35 L 52.23 48.51 L 51.17 48.51 A 8.45 8.45 0 0 1 43.33 43.23 L 35.44 23.70 A 3.71 3.71 0 0 0 28.56 23.70 L 20.67 43.23 A 8.45 8.45 0 0 1 12.83 48.51 Z" fill="#ffffff"/><circle cx="32" cy="36.61" r="4.35" fill="#ffffff"/></svg></div>` +
            `<div class="about-brand-meta">` +
              `<div class="about-brand-title"><strong>Aureel</strong><span class="about-ver-badge">v${escapeHtml(updaterState.version)}</span><span class="about-env-badge">${desktop ? "Windows 桌面独立版" : "Web 预览版"}</span></div>` +
              `<p>三维透明磁带阵列 · 多源沉浸声学播放器</p>` +
            `</div>` +
          `</div>` +
          `<div class="about-actions-row">${primaryActions}</div>` +
        `</div>` +
        `<div class="about-status-row">${statusPill}</div>` +
        progressHtml +
      `</div>` +
      notesHtml +
      `<div class="pref-section-label">自动更新设置</div>` +
      `<div class="pref-card">` +
        `<div class="pref-row"><div class="pref-meta"><strong>启动时自动检查 GitHub 新版本</strong><span>后台静默查询最新 Release（每 6 小时最多一次），更新覆盖时自动保留全部登录态与词幕设置</span></div>${prefSwitchMarkup("autoCheckUpdates", prefs.autoCheckUpdates, "启动时自动检查新版本")}</div>` +
        (projectRepoUrl
          ? `<div class="pref-row"><div class="pref-meta"><strong>更新源仓库</strong><span>${escapeHtml(projectRepoUrl)}</span></div><button type="button" class="pref-action-btn" data-action="open-external" data-url="${escapeHtml(releasesUrl || projectRepoUrl)}">打开 Releases ↗</button></div>`
          : `<div class="pref-row"><div class="pref-meta"><strong>更新源仓库</strong><span>尚未绑定（发布至 GitHub 后在 desktop-builder/app-meta.json 填写 githubRepo 即启用）</span></div></div>`) +
      `</div>` +
      `<div class="pref-section-label">致谢与开源溯源 · CREDITS</div>` +
      `<div class="pref-card about-credit-card">` +
        `<div class="about-credit-lead">` +
          `<strong>基于开源项目 LBEILC / RhineLabUI 修改与衍生</strong>` +
          `<p>本软件的三维透明档案盒阵列、开场与解密交互框架修改自公开开源项目 <code>LBEILC/RhineLabUI</code>。依据原仓库的 <strong>MIT License（Copyright © 2026 LBEILC）</strong>，在此完整保留原版权声明并向原作者致以诚挚感谢。</p>` +
        `</div>` +
        `<div class="pref-row">` +
          `<div class="pref-meta"><strong>原项目源码仓库（致谢）</strong><span>${escapeHtml(upstreamUrl)}</span></div>` +
          `<button type="button" class="pref-action-btn" data-action="open-external" data-url="${escapeHtml(upstreamUrl)}">访问原仓库 ↗</button>` +
        `</div>` +
        (projectRepoUrl
          ? `<div class="pref-row"><div class="pref-meta"><strong>本项目开源仓库</strong><span>${escapeHtml(projectRepoUrl)}</span></div><button type="button" class="pref-action-btn" data-action="open-external" data-url="${escapeHtml(projectRepoUrl)}">访问本项目 ↗</button></div>`
          : "") +
      `</div>` +
      `<div class="pref-section-label">免责声明与版权合规</div>` +
      `<div class="pref-card about-disclaimer-card">` +
        `<div class="pref-row">` +
          `<div class="pref-meta"><strong>开源中立播放器与音源模组边界</strong><span>Aureel 本体为免费开源的本地无损播放器与通用音源模组宿主，不存储、不托管、不分发任何版权音频；全部内置与外部音源模组均由用户知情自愿启用并自行承担使用责任，与播放器本体及开发者无关。</span></div>` +
          `<button type="button" class="pref-action-btn" data-action="open-source-disclaimer">查看完整声明</button>` +
        `</div>` +
      `</div>` +
      `<details class="pref-details">` +
        `<summary>开源许可与第三方组件声明</summary>` +
        `<div class="pref-details-body about-license-body">` +
          `<p><strong>上游界面与三维框架：</strong><code>LBEILC/RhineLabUI</code> — MIT License（Copyright (c) 2026 LBEILC），授权涵盖代码、脚本与原创三维资产；原作者声明中排除的第三方版权内容各自遵循原有权利人规定。</p>` +
          `<p><strong>字体与组件许可：</strong>内置小米官方 <code>MiSans</code> 字体（遵循 MiSans 字体许可协议）、<code>@kitlangton/rolling-number</code> 滚动数字组件（MIT），以及 <code>Three.js</code>、<code>PixiJS</code>、<code>Electron</code>、<code>Vite</code> 等开源基础库。</p>` +
          `<p><strong>免责声明：</strong>本项目仅供学习与个人音乐交互体验交流使用，与任何官方游戏或音乐平台无隶属关系。</p>` +
        `</div>` +
      `</details>`
    );
  }
  const searchHistCount = loadSearchHistory().length;
  return (
    globalHotkeysSettingsMarkup() +
    `<div class="pref-section-label">应用内键盘快捷键</div>` +
    `<div class="shortcut-grid">` +
    ([
      ["命令面板", ["Ctrl", "K"]],
      ["播放 / 暂停", ["Space"]],
      ["搜索曲目", ["/"]],
      ["快退 / 快进 5 秒", ["Shift", "←/→"]],
      ["调高 / 调低音量", ["Shift", "↑/↓"]],
      ["静音切换", ["M"]],
      ["喜欢 / 取消喜欢", ["L"]],
      ["呼出 / 收起队列", ["Q"]],
      ["进入曲目特写", ["Enter"]],
      ["浏览 3D 阵列", ["←", "→", "↑", "↓"]],
      ["关闭弹窗 / 返回", ["Esc"]],
    ] as const)
      .map(
        ([label, keys]) =>
          `<div class="shortcut-item"><span>${label}</span><span class="shortcut-keys">${keys.map((k) => `<kbd>${k}</kbd>`).join("")}</span></div>`,
      )
      .join("") +
    `</div>` +
    `<div class="pref-section-label">本地缓存与记录</div>` +
    `<div class="pref-card">` +
    `<div class="pref-row"><div class="pref-meta"><strong>搜索历史</strong><span>当前已保存 ${searchHistCount} 条关键词记录</span></div><button type="button" class="pref-action-btn danger" data-action="settings-clear-search" ${searchHistCount ? "" : "disabled"}>清空</button></div>` +
    `<div class="pref-row"><div class="pref-meta"><strong>最近播放记录</strong><span>当前已按平台分桶保存 ${totalPlayHistoryCount()} 首听歌历史</span></div><button type="button" class="pref-action-btn danger" data-action="settings-clear-history" ${totalPlayHistoryCount() ? "" : "disabled"}>清空</button></div>` +
    `<div class="pref-row"><div class="pref-meta"><strong>封面缓存</strong><span>当前会话已缓存 ${covers.size} 张专辑封面链接</span></div><button type="button" class="pref-action-btn danger" data-action="settings-clear-covers" ${covers.size ? "" : "disabled"}>清空</button></div>` +
    `</div>`
  );
}

function settingsMarkup() {
  const navItems: Array<{ id: SettingsTab; icon: string; label: string }> = [
    { id: "playback", icon: "♪", label: "播放与歌词" },
    { id: "interface", icon: "◫", label: "界面与交互" },
    { id: "visual", icon: "✦", label: "画面与动效" },
    { id: "mods", icon: "⬡", label: "音源模组" },
    { id: "data", icon: "⌘", label: "快捷键与数据" },
    { id: "about", icon: "ⓘ", label: "关于与更新" },
  ];
  return (
    `<aside class="settings-rail" aria-label="设置分组">` +
    `<div class="settings-rail-head"><strong>偏好设置</strong><span>PREFERENCES</span></div>` +
    `<nav class="settings-nav" role="tablist"><i class="settings-nav-pill" aria-hidden="true"></i>` +
    navItems
      .map(
        (item) =>
          `<button type="button" class="settings-nav-btn${settingsTab === item.id ? " active" : ""}" role="tab" aria-selected="${settingsTab === item.id}" data-settings-tab="${item.id}"><span class="settings-nav-icon" aria-hidden="true">${item.icon}</span><span>${item.label}</span></button>`,
      )
      .join("") +
    `</nav>` +
    `<div class="settings-rail-foot"><button type="button" class="settings-reset-btn" data-action="reset-player-prefs">↺ 恢复默认设置</button></div>` +
    `</aside>` +
    `<div class="settings-main">` +
    `<header class="settings-topbar">` +
    `<div class="settings-pane-head" id="settings-pane-head">${settingsHeadMarkup(settingsTab)}</div>` +
    `<button type="button" class="settings-close-btn" data-action="close-modal" aria-label="关闭窗口">×</button>` +
    `</header>` +
    `<div class="settings-body" id="settings-body">${settingsPaneMarkup(settingsTab)}</div>` +
    `</div>`
  );
}

function syncSettingsNavPill() {
  const nav = document.querySelector<HTMLElement>(".settings-nav");
  if (!nav) return;
  const pill = nav.querySelector<HTMLElement>(".settings-nav-pill");
  const active = nav.querySelector<HTMLElement>(".settings-nav-btn.active");
  if (!pill || !active) return;
  pill.style.opacity = "1";
  pill.style.height = `${active.offsetHeight}px`;
  pill.style.transform = `translate3d(0, ${active.offsetTop}px, 0)`;
}

/** 同步设置界面全部 .pref-segmented 的 2D GPU 液态滑块（支持不等宽、窄窗折行与“自定义”无选中态淡隐，首帧 animate=false 零飞入跳动） */
function syncSettingsSegSliders(animate = true) {
  const modalEl = document.querySelector<HTMLElement>(".settings-modal");
  if (!modalEl) return;
  const noMotion = !animate || motionIsReduced();
  modalEl.querySelectorAll<HTMLElement>(".pref-segmented").forEach((seg) => {
    const slider = seg.querySelector<HTMLElement>(".pref-seg-slider");
    if (!slider) return;
    const active = seg.querySelector<HTMLElement>('.pref-seg-btn[aria-pressed="true"]');
    if (!active || active.offsetWidth <= 0) {
      slider.style.opacity = "0";
      return;
    }
    const wasHidden = slider.dataset.ready !== "1" || slider.style.opacity === "0";
    slider.style.transition = noMotion || wasHidden ? "none" : "";
    slider.style.width = `${active.offsetWidth}px`;
    slider.style.height = `${active.offsetHeight}px`;
    slider.style.transform = `translate3d(${active.offsetLeft}px, ${active.offsetTop}px, 0)`;
    slider.style.opacity = "1";
    slider.dataset.ready = "1";
    if (noMotion || wasHidden) {
      void slider.offsetWidth;
      slider.style.transition = "";
    }
  });
}

document.addEventListener(
  "toggle",
  (e) => {
    if (modal !== "settings") return;
    const target = e.target as HTMLElement | null;
    if (target?.classList.contains("pref-details") || target?.classList.contains("motion-advanced")) {
      requestAnimationFrame(() => syncSettingsSegSliders(false));
    }
  },
  true,
);

function refreshSettingsPane(keepScroll = true) {
  if (modal !== "settings") return;
  const head = document.getElementById("settings-pane-head");
  const body = document.getElementById("settings-body");
  const prevScroll = keepScroll && body ? body.scrollTop : 0;
  document.querySelectorAll<HTMLElement>("[data-settings-tab]").forEach((btn) => {
    const active = btn.dataset.settingsTab === settingsTab;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  if (head) head.innerHTML = settingsHeadMarkup(settingsTab);
  if (body) {
    body.innerHTML = settingsPaneMarkup(settingsTab);
    if (keepScroll) body.scrollTop = prevScroll;
  }
  if (settingsTab === "visual") updateQualitySummary();
  if (settingsTab === "mods" && body) {
    bindSourceModsSettingsEvents(body, {
      onNotify: (msg) => notify(msg),
      onRefresh: () => refreshSettingsPane(true),
    });
  }
  if (settingsTab === "data" && isDesktopClient()) {
    const winBridge = (window as unknown as { __WALNUT_WINDOW__?: { getGlobalHotkeys?: () => Promise<GlobalHotkeysSnapshot> } }).__WALNUT_WINDOW__;
    void winBridge?.getGlobalHotkeys?.().then((snap) => {
      if (!snap) return;
      globalHotkeysSnapshot = snap;
      if (modal === "settings" && settingsTab === "data") {
        const b = document.getElementById("settings-body");
        if (b) {
          const prev = b.scrollTop;
          b.innerHTML = settingsPaneMarkup("data");
          b.scrollTop = prev;
          requestAnimationFrame(() => syncSettingsSegSliders(true));
        }
      }
    });
  }
  requestAnimationFrame(() => {
    syncSettingsNavPill();
    syncSettingsSegSliders(false);
  });
}

document.addEventListener("input", (e) => {
  const slider = e.target as HTMLInputElement;
  if (slider.dataset.quality) {
    const output = document.querySelector<HTMLOutputElement>(
      `[data-quality-output="${slider.dataset.quality}"]`,
    );
    if (output) output.value = `${slider.value}%`;
  }
  const volume = e.target as HTMLInputElement;
  if (
    volume.dataset.volume === "musicVolume" ||
    volume.dataset.volume === "soundVolume"
  ) {
    prefs[volume.dataset.volume] = Number(volume.value) / 100;
    volume
      .closest(".pref-range-wrap, label")
      ?.querySelector("output")
      ?.replaceChildren(`${volume.value}%`);
    saveAudioPrefs();
  }
  if (
    volume.dataset.fade === "fadeInSec" ||
    volume.dataset.fade === "fadeOutSec"
  ) {
    const sec = Math.max(0, Math.min(5, Math.round(Number(volume.value) * 10) / 10));
    prefs[volume.dataset.fade] = sec;
    volume
      .closest(".pref-range-wrap, label")
      ?.querySelector("output")
      ?.replaceChildren(sec <= 0.02 ? "关闭" : `${sec.toFixed(1)}s`);
    savePrefs();
  }
  if ((e.target as HTMLElement).id === "archive-search") {
    const inputEl = e.target as HTMLInputElement;
    if (modal === "search" && performance.now() - openedViaSlashAt < 220 && inputEl.value === "/") {
      inputEl.value = "";
      return;
    }
    searchQuery = inputEl.value;
    syncSearchClearButton();
    if (modal === "search") {
      // 中文/日文输入法拼字阶段不触发请求、不闪动列表，等选词上屏后再搜索
      if ((e as InputEvent).isComposing || searchComposing) return;
      triggerSpotlightSearch(searchQuery, { debounceMs: 320 });
    } else {
      renderResults();
    }
  }
});
document.addEventListener("compositionstart", (e) => {
  if ((e.target as HTMLElement | null)?.id === "archive-search") {
    searchComposing = true;
  }
});
document.addEventListener("compositionend", (e) => {
  const target = e.target as HTMLInputElement | null;
  if (target?.id !== "archive-search") return;
  searchComposing = false;
  searchQuery = target.value;
  syncSearchClearButton();
  if (modal === "search") {
    triggerSpotlightSearch(searchQuery, { debounceMs: 220 });
  } else {
    renderResults();
  }
});
document.addEventListener("change", (e) => {
  const el = e.target as HTMLInputElement;
  if (el.id === "pref-audio-quality") {
    const idx = Number(el.value);
    if (Number.isFinite(idx) && idx >= 0 && idx < QUALITY_LEVELS.length) {
      setQualityIndex(idx);
      syncPlayerBar();
      if (nowSong && songAudio.src) void reloadAudioAtQuality();
      notify(`首选音质：${QUALITY_LEVELS[idx].label}`);
    }
    return;
  }
  if (el.id === "quality-preset" && Object.hasOwn(qualityPresets, el.value)) {
    const nextPreset = el.value as QualityPreset;
    prefs.rendering = { ...qualityPresets[nextPreset] };
    savePrefs();
    document.querySelectorAll<HTMLElement>("[data-quality-preset-btn]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.qualityPresetBtn === nextPreset));
    });
    syncSettingsSegSliders(true);
  } else if (el.dataset.quality) {
    const key = el.dataset.quality as keyof RenderQuality;
    prefs.rendering = normalizeQuality({
      ...prefs.rendering,
      [key]: key === "antialias" ? el.value : Number(el.value),
    });
    savePrefs();
    const matched = matchingPreset(prefs.rendering);
    document.querySelectorAll<HTMLElement>("[data-quality-preset-btn]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.qualityPresetBtn === matched));
    });
    syncSettingsSegSliders(true);
  }
  if (el.dataset.pref) {
    const key = el.dataset.pref;
    if (
      key === "sound" ||
      key === "music" ||
      key === "quality" ||
      key === "superPerformance" ||
      key === "showLyricTranslation" ||
      key === "queueEdgeHover" ||
      key === "autoplayOnSelect" ||
      key === "showToasts" ||
      key === "resumeOnLaunch" ||
      key === "albumAccent" ||
      key === "audioFx" ||
      key === "lyricFocusBlur" ||
      key === "krcCrossEnhance" ||
      key === "showVipTracks" ||
      key === "trialAutoNext" ||
      key === "kugouFreeListen" ||
      key === "autoCheckUpdates" ||
      key === "hibernateOnOtherFullscreen"
    )
      prefs[key] = el.checked;
    if (key === "hibernateOnOtherFullscreen") {
      savePrefs();
      const winBridge = (window as unknown as { __WALNUT_WINDOW__?: { setHibernateOnOcclusion?: (v: boolean) => void } }).__WALNUT_WINDOW__;
      winBridge?.setHibernateOnOcclusion?.(prefs.hibernateOnOtherFullscreen);
      notify(prefs.hibernateOnOtherFullscreen ? "已开启：其他应用全屏时自动休眠" : "已关闭：其他应用全屏时保持渲染");
      audio.play("confirm");
      return;
    }
    if (key === "kugouFreeListen") {
      applyKugouFreeListenChange(el.checked);
      audio.play("confirm");
      return;
    }
    if (key === "sound" || key === "music") saveAudioPrefs();
    else savePrefs();
    if (key === "krcCrossEnhance") {
      setKrcCrossEnhanceEnabled(prefs.krcCrossEnhance);
      lyricCache.clear();
      lyricCacheEmptyAt.clear();
      desktopFilteredCache = null;
      if (nowSong) {
        syncImmersiveLyricsTrack(true);
        if (mode === "detail" && activeTab === "lyrics") void loadDetailLyrics(nowSong.id);
      }
      notify(prefs.krcCrossEnhance ? "已开启跨源逐词动效增强（酷狗 KRC 安全锚定）" : "已关闭跨源逐词增强，仅使用当前平台原生歌词");
    }
    if (key === "showVipTracks") {
      discoverHubRef?.refreshPlayingState();
      if (modal === "search") renderResults(false);
      const cachedSrc = getCachedSource(queueSource);
      if (cachedSrc?.tracks?.length) {
        applySource(queueSource, cachedSrc);
      } else {
        renderQueuePanel(true);
      }
      notify(prefs.showVipTracks ? "已显示 VIP / 付费歌曲" : "已隐藏 VIP / 付费歌曲");
    }
    if (key === "showLyricTranslation") {
      notify(prefs.showLyricTranslation ? "已开启歌词译文" : "已关闭歌词译文");
    }
    if (key === "trialAutoNext") {
      notify(prefs.trialAutoNext ? "试听结束将自动切换下一首" : "试听结束将停留在试听圆点处");
    }
    audio.play("confirm");
  }
  if (el.dataset.motion) {
    const key = el.dataset.motion as MotionKey;
    prefs.motion[key] = el.checked;
    prefs.motionPreset = motionPresetFor(prefs.motion);
    savePrefs();
    const mp = motionPresetFor(prefs.motion);
    document.querySelectorAll<HTMLElement>('[data-action="motion-preset"]').forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.preset === mp));
    });
    syncSettingsSegSliders(true);
    notify(
      key === "boot"
        ? "开场设置将在下次重播时生效"
        : el.checked
          ? "已启用此动画"
          : "已关闭此动画",
    );
    audio.play("confirm");
  }
});
document.addEventListener("click", (e) => {
  const themeButton = (e.target as Element).closest<HTMLElement>(
    "[data-color-theme]",
  );
  if (themeButton) {
    const next = themeButton.dataset.colorTheme === "dark" ? "dark" : "light";
    if (prefs.colorTheme !== next) applyColorThemeFast(next);
    return;
  }
  if (!started) return;
  const artistLink = (e.target as Element).closest<HTMLElement>("[data-open-artist]");
  if (artistLink) {
    e.preventDefault();
    e.stopPropagation();
    const artistName = artistLink.dataset.openArtist?.trim();
    const plat = (artistLink.dataset.artistPlat as ArtistPlatform | undefined) || activeArtistPlatform();
    if (artistName) {
      const returnQ = modal === "search" ? searchQuery.trim() || undefined : undefined;
      void artistView.openByName(artistName, { platform: plat, returnToSearchQuery: returnQ });
    }
    return;
  }
  const el = (e.target as Element).closest<HTMLElement>("button");
  if (!el) return;
  if (el.dataset.searchScope === "all" || el.dataset.searchScope === "songs" || el.dataset.searchScope === "artists") {
    if (spotlightSearchScope !== el.dataset.searchScope) {
      spotlightSearchScope = el.dataset.searchScope;
      audio.play("ui-tick");
      if (modal === "search") renderResults(false);
    }
    return;
  }
  if (el.dataset.spArtistIdx !== undefined) {
    const picked = artistResults[Number(el.dataset.spArtistIdx)];
    if (picked) {
      const q = searchQuery.trim();
      if (q) pushSearchHistory(q);
      artistView.open(picked, { returnToSearchQuery: q || undefined });
    }
    return;
  }
  if (el.dataset.spotlightTab === "guess" || el.dataset.spotlightTab === "history") {
    const changed = spotlightEmptyTab !== el.dataset.spotlightTab;
    spotlightEmptyTab = el.dataset.spotlightTab;
    if (modal === "search") renderResults(changed);
    return;
  }
  if (el.dataset.historyPlat) {
    const nextScope = el.dataset.historyPlat as PlayHistoryScope;
    if (nextScope === "all" || PLAY_HISTORY_PLATFORMS.includes(nextScope)) {
      if (playHistoryFilter !== nextScope) {
        playHistoryFilter = nextScope;
        audio.play("ui-tick");
        if (modal === "search" && spotlightEmptyTab === "history") renderPlayHistory(true);
      }
    }
    return;
  }
  if (el.dataset.lyricMotion === "spring" || el.dataset.lyricMotion === "silk" || el.dataset.lyricMotion === "crisp") {
    const labels = { spring: "弹性瀑布", silk: "丝绸缓流", crisp: "干脆节拍" } as const;
    prefs.lyricMotion = el.dataset.lyricMotion;
    savePrefs();
    lyricManualPauseUntil = 0;
    // 即刻触发一次当前行聚焦定位，让用户当场就能感受到新曲线手感
    if (mode === "detail" && activeTab === "lyrics") {
      const panel = document.getElementById("tab-panel");
      const activeEl = document.querySelector<HTMLElement>("#detail-lyrics .lyric-item.active");
      if (panel && activeEl) {
        const targetTop = activeEl.offsetTop - Math.max(24, (panel.clientHeight - activeEl.offsetHeight) * 0.42);
        animateLyricScroll(panel, targetTop, false);
      }
    }
    notify(`歌词曲线：${labels[prefs.lyricMotion]}`);
    audio.play("ui-tick");
    return;
  }
  if (el.dataset.cmdIdx !== undefined) {
    executePaletteCommand(Number(el.dataset.cmdIdx));
    return;
  }
  if (el.dataset.settingsTab) {
    const next = el.dataset.settingsTab as SettingsTab;
    if (next !== settingsTab) {
      settingsTab = next;
      refreshSettingsPane(false);
      audio.play("ui-tick");
    }
    return;
  }
  if (el.dataset.prefSeg) {
    const seg = el.dataset.prefSeg;
    const val = el.dataset.val ?? "";
    if (seg === "lyricScale" && (val === "compact" || val === "normal" || val === "large")) {
      prefs.lyricScale = val;
    } else if (seg === "lyricStaffPolicy" && (val === "smart" || val === "hide" || val === "keep")) {
      prefs.lyricStaffPolicy = val;
      desktopFilteredCache = null;
      syncImmersiveLyricsTrack(false);
      pushDesktopLyricsAndTray(true);
      notify(`开场歌曲/制作信息：${val === "smart" ? "智能（按前奏时长）" : val === "hide" ? "隐藏" : "保留"}`);
    } else if (seg === "crossWordSource" && (val === "auto" || val === "kugou" || val === "qq" || val === "netease")) {
      prefs.crossWordSource = val;
      setCrossWordSourcePreference(val);
      lyricCache.clear();
      lyricCacheEmptyAt.clear();
      desktopFilteredCache = null;
      if (nowSong) {
        syncImmersiveLyricsTrack(true);
        if (mode === "detail" && activeTab === "lyrics") void loadDetailLyrics(nowSong.id);
      }
      const names: Record<CrossWordSourcePreference, string> = {
        auto: "自动智能",
        kugou: "优先酷狗 KRC",
        qq: "优先 QQ QRC",
        netease: "优先网易云 / AMLL",
      };
      notify(`跨源逐字偏好：${names[val]}`);
    } else if (seg === "defaultDetailTab" && (val === "lyrics" || val === "overview")) {
      prefs.defaultDetailTab = val;
    } else if (seg === "queueAutoHideSec") {
      prefs.queueAutoHideSec = normalizeHideSec(val);
    } else if (seg === "targetFps") {
      applyTargetFpsPref(val, "settings");
      el.parentElement?.querySelectorAll<HTMLElement>("[data-pref-seg]").forEach((btn) => {
        btn.setAttribute("aria-pressed", String(btn === el));
      });
      syncSettingsSegSliders(true);
      audio.play("confirm");
      return;
    }
    savePrefs();
    el.parentElement?.querySelectorAll<HTMLElement>("[data-pref-seg]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn === el));
    });
    syncSettingsSegSliders(true);
    audio.play("confirm");
    return;
  }
  if (el.dataset.qualityPresetBtn && Object.hasOwn(qualityPresets, el.dataset.qualityPresetBtn)) {
    const key = el.dataset.qualityPresetBtn as QualityPreset;
    prefs.rendering = { ...qualityPresets[key] };
    savePrefs();
    // 原位同步按钮选中态与下方高级图形参数，让滑块在 性能↔均衡↔精细↔极高 之间丝滑滑动不被 innerHTML 重写打断
    document.querySelectorAll<HTMLElement>("[data-quality-preset-btn]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.qualityPresetBtn === key));
    });
    syncSettingsSegSliders(true);
    audio.play("confirm");
    return;
  }
  if (el.dataset.action === "settings-quality-menu") {
    if (qualityMenu && qualityMenuAnchor === el) {
      closeQualityMenu();
      return;
    }
    if (qualityMenu) closeQualityMenu();
    if (loopMenu) closeLoopMenu();
    if (sleepMenu) closeSleepMenu();
    const menu = document.createElement("div");
    menu.className = "quality-menu";
    menu.setAttribute("role", "menu");
    menu.style.zIndex = "180";
    const nePref = getNeteaseQualityPref();
    const isAuto = nePref === "auto";
    const autoBtn = document.createElement("button");
    autoBtn.type = "button";
    autoBtn.setAttribute("role", "menuitemradio");
    autoBtn.setAttribute("aria-checked", String(isAuto));
    autoBtn.innerHTML = `<span class="qm-label">自动 · 最高可用</span><span class="qm-hint">每曲最高</span>`;
    autoBtn.addEventListener("click", () => {
      setNeteaseQualityPref("auto");
      invalidateResolvedAudioCache("netease");
      resetAudioPreloader();
      closeQualityMenu();
      syncPlayerBar();
      refreshSettingsPane(true);
      if (nowSong && songAudio.src) void reloadAudioAtQuality();
      notify("首选音质：自动 · 最高可用（每曲自动匹配最高档）");
    });
    menu.append(autoBtn);
    const sep = document.createElement("div");
    sep.className = "qm-sep";
    sep.setAttribute("role", "separator");
    menu.append(sep);
    // 设置页音质下拉与播放栏四平台保持一致：高音质在顶、标准在最下面
    for (let idx = QUALITY_LEVELS.length - 1; idx >= 0; idx -= 1) {
      const option = QUALITY_LEVELS[idx];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.setAttribute("role", "menuitemradio");
      btn.setAttribute("aria-checked", String(!isAuto && nePref === option.key));
      btn.innerHTML =
        `<span class="qm-label">${option.label}</span>` +
        `<span class="qm-hint">${option.hint}</span>` +
        (option.vip ? `<span class="qm-vip">${option.vip}</span>` : "");
      btn.addEventListener("click", () => {
        setQualityIndex(idx);
        invalidateResolvedAudioCache("netease");
        resetAudioPreloader();
        closeQualityMenu();
        syncPlayerBar();
        refreshSettingsPane(true);
        if (nowSong && songAudio.src) void reloadAudioAtQuality();
        notify(`首选音质：${option.label}（${option.hint}）`);
      });
      menu.append(btn);
    }
    document.body.append(menu);
    const rect = el.getBoundingClientRect();
    const menuW = menu.offsetWidth || 216;
    const menuH = menu.offsetHeight || 220;
    const left = Math.max(16, Math.min(window.innerWidth - menuW - 16, rect.right - menuW));
    const spaceBelow = window.innerHeight - rect.bottom;
    const top = spaceBelow >= menuH + 16 ? rect.bottom + 8 : Math.max(16, rect.top - menuH - 8);
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
    qualityMenu = menu;
    qualityMenuAnchor = el;
    menu.dataset.pinned = "1";
    window.addEventListener("pointerdown", onQualityOutside, true);
    window.addEventListener("keydown", onQualityEscape, true);
    return;
  }
  if (el.dataset.action === "toggle-lyric-trans") {
    prefs.showLyricTranslation = !prefs.showLyricTranslation;
    savePrefs();
    const curLines = resolveDetailFilteredLyrics(nowSong?.id ?? currentSongId());
    const hasTrans = Boolean(curLines && curLines.some((l) => Boolean(l.trans?.trim())));
    notify(
      prefs.showLyricTranslation
        ? hasTrans
          ? "已开启双语歌词翻译"
          : "已开启歌词翻译（当前曲目暂无外语译文）"
        : "已隐藏歌词翻译",
    );
    return;
  }
  if (el.dataset.action === "settings-clear-search") {
    clearSearchHistory();
    refreshSettingsPane(true);
    notify("已清空搜索历史");
    return;
  }
  if (el.dataset.action === "settings-clear-history") {
    playHistoryBuckets = createEmptyPlayHistoryBuckets();
    visibleHistoryTracks = [];
    try {
      localStorage.removeItem(PLAY_HISTORY_KEY);
      localStorage.removeItem(PLAY_HISTORY_LEGACY_KEY);
    } catch {
      /* ignore */
    }
    refreshSettingsPane(true);
    notify("已清空全部平台最近播放记录");
    return;
  }
  if (el.dataset.action === "open-external") {
    const u = el.dataset.url || "";
    if (u) openExternalUrl(u);
    return;
  }
  if (el.dataset.action === "open-source-disclaimer") {
    openSourceDisclaimerModal({
      mode: "view",
      onNotify: (msg) => notify(msg),
    });
    return;
  }
  if (el.dataset.action === "update-check") {
    void checkAppUpdates(true);
    return;
  }
  if (el.dataset.action === "update-download") {
    void downloadAppUpdate();
    return;
  }
  if (el.dataset.action === "update-cancel") {
    void cancelAppUpdateDownload();
    return;
  }
  if (el.dataset.action === "update-install") {
    void installAppUpdate();
    return;
  }
  if (el.dataset.action === "settings-clear-covers") {
    covers.clear();
    try {
      sessionStorage.removeItem(COVER_CACHE_KEY);
    } catch {
      /* ignore */
    }
    refreshSettingsPane(true);
    notify("已清空会话封面缓存");
    return;
  }
  if (el.dataset.action === "reset-player-prefs") {
    prefs.colorTheme = "dark";
    prefs.themeExplicit = false;
    prefs.showLyricTranslation = true;
    prefs.lyricScale = "normal";
    prefs.defaultDetailTab = "lyrics";
    prefs.queueAutoHideSec = 0.6;
    prefs.queueEdgeHover = true;
    prefs.autoplayOnSelect = true;
    prefs.showToasts = true;
    prefs.resumeOnLaunch = true;
    prefs.albumAccent = true;
    prefs.audioFx = true;
    prefs.lyricFocusBlur = true;
    prefs.showVipTracks = true;
    prefs.trialAutoNext = true;
    prefs.kugouFreeListen = false;
    setKugouFreeListenEnabled(false);
    invalidateResolvedAudioCache("kugou");
    prefs.krcCrossEnhance = true;
    setKrcCrossEnhanceEnabled(true);
    prefs.crossWordSource = "auto";
    setCrossWordSourcePreference("auto");
    prefs.lyricStaffPolicy = DEFAULT_LYRIC_STAFF_POLICY;
    prefs.lyricMotion = "spring";
    prefs.fadeInSec = 0.4;
    prefs.fadeOutSec = 0.4;
    prefs.targetFps = 60;
    prefs.sound = true;
    prefs.soundVolume = 0.55;
    prefs.superPerformance = false;
    prefs.hibernateOnOtherFullscreen = true;
    (window as unknown as { __WALNUT_WINDOW__?: { setHibernateOnOcclusion?: (v: boolean) => void } }).__WALNUT_WINDOW__?.setHibernateOnOcclusion?.(true);
    prefs.motion = fullMotion();
    prefs.motionPreset = "full";
    prefs.rendering = normalizeQuality(qualityPresets.original);
    savePrefs();
    refreshSettingsPane(true);
    notify("已恢复默认播放器设置");
    audio.play("confirm");
    return;
  }
  if (el.dataset.action === "motion-preset") {
    const preset = el.dataset.preset;
    if (preset !== "full" && preset !== "reduced") return;
    prefs.motionPreset = preset;
    prefs.motion = preset === "full" ? fullMotion() : reducedMotion();
    savePrefs();
    // 原位同步动效模式分段滑块与下方分项复选框，丝滑滑动不重载 DOM
    document.querySelectorAll<HTMLInputElement>("[data-motion]").forEach((input) => {
      input.checked = prefs.motion[input.dataset.motion as MotionKey];
    });
    document.querySelectorAll<HTMLElement>('[data-action="motion-preset"]').forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.preset === preset));
    });
    syncSettingsSegSliders(true);
    audio.play("confirm");
    return;
  }
  if (el.dataset.historyQ) {
    const q = el.dataset.historyQ;
    const input = document.getElementById("archive-search") as HTMLInputElement | null;
    if (input) {
      input.value = q;
      input.focus();
    }
    searchQuery = q;
    syncSearchClearButton();
    triggerSpotlightSearch(q, { debounceMs: 0 });
    return;
  }
  if (el.dataset.action === "clear-history") {
    clearSearchHistory();
    return;
  }
  if (el.dataset.action === "clear-search") {
    const input = document.getElementById("archive-search") as HTMLInputElement | null;
    if (input) {
      input.value = "";
      input.focus();
    }
    searchQuery = "";
    syncSearchClearButton();
    if (modal === "search") {
      triggerSpotlightSearch("", { debounceMs: 0 });
    } else {
      searchLoading = false;
      songResults = [];
      renderResults();
    }
    return;
  }
  if (el.dataset.action === "shuffle-saved") {
    void playAllSaved(true);
    return;
  }
  if (el.dataset.savedId) {
    const id = Number(el.dataset.savedId);
    if (isCrossPlatformTrack(id)) {
      hintCrossPlatformSingleClick(savedRowTrack(id), el.closest<HTMLElement>(".m-row"));
      return;
    }
    // 收藏里点歌 = 只排到“当前播放的下一首”，不打断播放、不改变选中。
    // 先改队列再关弹窗：不依赖 closeModal 的动画回调（回调在部分情况下不触发）。
    const existing = queue.findIndex((track) => track.id === id);
    const known = existing >= 0 ? queue[existing] : null;
    closeModal();
    if (known) {
      playTrackFromLibrary(known, false);
      return;
    }
    void fetchSongDetails([id]).then(([track]) => {
      if (track) playTrackFromLibrary(track, false);
    });
    return;
  }
  if (el.dataset.guess) {
    const track = guessSongs[Number(el.dataset.guess)];
    if (track) focusSongFromSearch(track);
    return;
  }
  if (el.dataset.history) {
    const track = visibleHistoryTracks[Number(el.dataset.history)];
    if (!track) return;
    if (isCrossPlatformTrack(track.id)) {
      hintCrossPlatformSingleClick(track, el.closest<HTMLElement>(".m-row"));
      return;
    }
    focusSongFromSearch(track);
    return;
  }
  if (el.dataset.select) {
    select(Number(el.dataset.select));
    return;
  }
  if (el.dataset.result) {
    const index = Number(el.dataset.result);
    closeModal(() => {
      select(index);
      openFile();
    });
    return;
  }
  if (el.dataset.filter) {
    filter = el.dataset.filter;
    document
      .querySelectorAll("[data-filter]")
      .forEach((b) =>
        b.classList.toggle(
          "active",
          (b as HTMLElement).dataset.filter === filter,
        ),
      );
    renderResults();
    return;
  }
  if (el.dataset.tab) {
    setTab(el.dataset.tab);
    return;
  }
  const songRow = el.closest<HTMLElement>("[data-song]");
  if (songRow) {
    const t = songResults[Number(songRow.dataset.song)];
    if (t) {
      if (searchQuery.trim()) pushSearchHistory(searchQuery);
      focusSongFromSearch(t);
    }
    return;
  }
  const action = el.dataset.action;
  if (action === "bar-prev" || action === "bar-next") {
    stepQueueTrack(action === "bar-prev" ? -1 : 1);
    return;
  }
  if (action === "bar-queue") {
    toggleQueuePanel();
    return;
  }
  if (action === "bar-compact") {
    setPlayerCompact(!playerCompact);
    return;
  }
  if (action === "bar-like") {
    toggleSaved(el);
    syncPlayerBar();
    return;
  }
  if (action === "bar-comments") {
    audio.play("ui-tick");
    const targetTrack = nowSong ?? queue[queueCursor] ?? null;
    if (targetTrack && isLocalTrackId(targetTrack.id)) {
      notify("本地曲目暂无云端评论");
      return;
    }
    commentDrawer.toggleForTrack(targetTrack);
    return;
  }
  if (action === "bar-open") {
    // 点播放条封面 = 打开当前这首歌的 3D 特写（支持在歌单广场内直接景深穿透切入，且跨分页自动精准对齐曲目）
    if (isLocalVaultOpen()) closeLocalVault();
    const track = nowSong ?? queue[queueCursor];
    if (!track) return;
    let index = records.findIndex((record) => songIdOf(record) === track.id);
    if (index < 0) {
      const qIdx = queue.findIndex((t) => t.id === track.id);
      if (qIdx >= 0) {
        queueWindow = Math.floor(qIdx / QUEUE_WINDOW) * QUEUE_WINDOW;
        projectWall();
        index = records.findIndex((record) => songIdOf(record) === track.id);
      }
    }
    const fromDiscover = discoverHub.isOpen;
    if (fromDiscover) {
      if (detailDiscoverResetTimer) {
        window.clearTimeout(detailDiscoverResetTimer);
        detailDiscoverResetTimer = 0;
      }
      detailReturnToDiscover = true;
      syncDetailBackButtonLabel();
      if (index >= 0 && index !== selected) {
        selected = index;
        columnMemory[fileLocation(index).lane] = index;
        scene?.select(index);
        syncSticker(index);
        updateSelection();
        syncIdMirrors();
      }
      if (wallSlots[selected]) {
        closeModal(() => {
          activeTab = prefs.defaultDetailTab;
          if (mode === "detail") {
            detailEnteredAt = performance.now();
            scene?.setMode("detail");
            renderDetail();
            detailTransition.show(false);
            ensureDetailContentVisible(true);
            scheduleDetailVisibleFailsafe();
          } else {
            setMode("detail");
          }
          audio.play("open");
        });
      }
      // 黄金 45ms 错峰：先让背后 3D 磁带启动旋正，再将歌单广场幕布景深穿透散开
      if (detailDiscoverDiveTimer) window.clearTimeout(detailDiscoverDiveTimer);
      detailDiscoverDiveTimer = window.setTimeout(() => {
        detailDiscoverDiveTimer = 0;
        if (discoverHub.isOpen) {
          discoverHub.close({ silent: true, transition: "dive" });
        }
      }, 45);
      return;
    }
    detailReturnToDiscover = false;
    syncDetailBackButtonLabel();
    if (index >= 0 && index !== selected) select(index);
    openFile();
    return;
  }
  if (action === "bar-loop") {
    openLoopMenu(el);
    return;
  }
  if (action === "bar-desktop-lyrics") {
    audio.play("ui-tick");
    openLyricsMenu(el);
    return;
  }
  if (action === "bar-sleep") {
    openSleepMenu(el);
    return;
  }
  if (action === "bar-acoustic") {
    audio.play("ui-tick");
    acousticPopover.open(el);
    return;
  }
  if (action === "immersive-placeholder") {
    toggleImmersiveLyrics();
    return;
  }
  if (action === "my-playlists") {
    void openPlaylistsMenu(el);
    return;
  }
  if (action === "discover-hub") {
    clearDetailDiscoverTimers();
    if (isLocalVaultOpen()) closeLocalVault(true);
    detailReturnToDiscover = false;
    syncDetailBackButtonLabel();
    audio.play("ui-tick");
    discoverHub.toggle();
    return;
  }
  if (action === "local-vault") {
    audio.play("ui-tick");
    toggleLocalVault();
    return;
  }
  if (action === "discover") {
    if (isLocalVaultOpen()) closeLocalVault(true);
    detailReturnToDiscover = false;
    syncDetailBackButtonLabel();
    discoverHub.toggle();
    return;
  }
  if (action === "bar-mute") {
    // 在“静音”和“上次音量”之间切换；音量已经是 0 时也当作静音来恢复
    if (barMuted || (prefs.musicVolume ?? 0) <= 0.0005) {
      setBarVolume(lastAudibleVolume > 0.02 ? lastAudibleVolume : 0.5);
    } else {
      lastAudibleVolume = prefs.musicVolume ?? 0.5;
      barMuted = true;
      songAudio.muted = true;
      savePrefs();
      syncPlayerBar();
    }
    return;
  }
  if (action === "source") {
    void switchSource(el.dataset.source ?? "");
    return;
  }
  if (action === "switch-saved-plat") {
    const targetPlat = el.dataset.savedPlat as MusicPlatform | undefined;
    if (targetPlat && SAVED_PLATFORMS.includes(targetPlat)) {
      audio.play("ui-tick");
      switchSavedPlatform(targetPlat);
      void syncLikedForPlatform(targetPlat, false);
    }
    return;
  }
  if (action === "play-all-saved") {
    void playAllSaved();
    return;
  }
  if (action === "quality-audit") {
    void runQualityAudit();
    return;
  }
  if (action === "refresh-guess") {
    void loadGuess(true);
    return;
  }
  if (action === "local-manage") {
    audio.play("ui-tick");
    void openLocalVault();
    return;
  }
  if (action === "refresh-source") {
    if (queueSource === "local") {
      audio.play("ui-tick");
      void openLocalVault();
      return;
    }
    void switchSource(queueSource, true);
    return;
  }
  if (action === "toggle-three") {
    void toggleThree();
    return;
  }
  if (action === "sound-preview") audio.play("confirm");
  if (action === "skip") {
    if (isBootSkipLocked()) return;
    setMode("archive");
    audio.play("confirm");
  }
  if (action === "prev") stepFile(-1);
  if (action === "next") stepFile(1);
  if (action === "column-prev") stepColumn(-1);
  if (action === "column-next") stepColumn(1);
  if (action === "open") openFile();
  if (action === "model-viewer" && mode === "detail" && scene) {
    const activeScene = scene;
    // Safari does not always focus a button when it is tapped. Capture the
    // actual opener so closing the modal reliably restores the right control.
    el.focus({ preventScroll: true });
    viewer ??= new ModelViewer(
      $("#stage"),
      () => {
        audio.setScene(mode);
        audio.play("page-close");
      },
      (sound) => audio.play(sound === "tick" ? "ui-tick" : sound),
    );
    audio.setScene("viewer");
    viewer.setSuperPerformance(superPerformanceEnabled());
    viewer.setQuality(effectiveRenderQuality());
    viewer.setMotion(prefs.motion);
    scene.finishDecryption();
    viewer.open(
      records[selected].id,
      records[selected].title,
      () => activeScene.createAssemblyModel(),
      !motionActive("viewerNavigation"),
    );
    audio.play("page-open");
  }
  if (action === "back") {
    // 退出特写不打断播放（来自歌单广场则原位无缝返回广场，否则回到 3D 磁带墙）
    exitDetailView();
  }
  if (action === "search" || action === "saved" || action === "settings") {
    el.focus({ preventScroll: true });
    openModal(action);
  }
  if (action === "close-modal") closeModal();
  if (action === "play-song") toggleSongPlay();
  if (action === "refresh-daily") {
    void (async () => {
      try {
        const songs = await fetchDailySongs();
        localStorage.setItem("dailySongs", JSON.stringify(songs));
        console.info("[daily] 已保存", songs.length, "首，刷新页面生效");
        const url = new URL(location.href);
        url.searchParams.delete("daily");
        location.replace(url.toString());
      } catch (error) {
        console.warn("[daily] 拉取失败", error);
      }
    })();
  }
  if (action === "login") void openLoginCard();
  if (action === "queue") toggleQueuePanel(true);
  if (action === "close-queue") toggleQueuePanel(false);
  if (action === "cycle-loop") {
    cycleLoop();
    renderDetail();
  }
  if (action === "cycle-quality") {
    openQualityMenu(el);
  }
  if (action === "bookmark") {
    toggleSaved(el);
  }
  if (action === "reset-search") {
    modal = "search";
    searchQuery = "";
    filter = "全部档案";
    renderModal();
  }
  if (action === "replay" || action === "restart") {
    replayBoot();
  }
  if (action === "enable-motion") {
    prefs.motion = fullMotion();
    prefs.motionPreset = "full";
    savePrefs();
    replayBoot();
  }
  if (action === "fullscreen") {
    const winBridge = (
      window as unknown as {
        __WALNUT_WINDOW__?: { toggleFullscreen?: () => Promise<boolean> | void };
      }
    ).__WALNUT_WINDOW__;
    if (winBridge?.toggleFullscreen) {
      void winBridge.toggleFullscreen();
    } else if (document.fullscreenEnabled) {
      if (document.fullscreenElement) void document.exitFullscreen();
      else
        void document.documentElement
          .requestFullscreen()
          .catch(() => notify("请使用浏览器的全屏快捷键 F11"));
    }
  }
});
document.addEventListener("keydown", (e) => {
  if (!started) return;
  if (viewer?.isOpen) return;
  if (playground?.active && !modal) {
    if (e.key === "Escape") {
      e.preventDefault();
      playground.stop();
    } else if (
      [
        "ArrowLeft",
        "ArrowRight",
        "ArrowUp",
        "ArrowDown",
        "Enter",
        "/",
      ].includes(e.key) &&
      !(e.target instanceof HTMLButtonElement)
    )
      e.preventDefault();
    return;
  }
  const typing =
    e.target instanceof HTMLInputElement ||
    e.target instanceof HTMLTextAreaElement ||
    (e.target instanceof HTMLElement && e.target.isContentEditable);
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
    const targetEl = e.target instanceof HTMLElement ? e.target : null;
    if (!typing && !targetEl?.closest(".allow-select")) {
      e.preventDefault();
      return;
    }
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && ready) {
    e.preventDefault();
    if (modal === "command") closeModal();
    else {
      if (mode === "boot") {
        if (isBootSkipLocked()) return;
        setMode("archive");
      }
      openModal("command");
    }
    return;
  }
  if (e.key === "Escape") {
    if (trackCtxMenu) closeTrackCtxMenu();
    else if (playlistsMenu) closePlaylistsMenu();
    else if (qualityMenu) closeQualityMenu();
    else if (loopMenu) closeLoopMenu();
    else if (sleepMenu) closeSleepMenu();
    else if (commentDrawer.isOpen) commentDrawer.close();
    else if (artistViewRef?.isOpen) artistViewRef.handleEscape();
    else if (accountHub.isOpen) accountHub.close();
    else if (modal) closeModal();
    else if (document.querySelector("#quick-panel.open")) toggleQuickPanel(false);
    else if (document.querySelector("#queue-panel.open")) toggleQueuePanel(false);
    else if (discoverHub.isOpen) discoverHub.close();
    else if (immersiveLyrics.isOpen) {
      immersiveLyrics.close();
    } else if (mode === "detail") {
      exitDetailView();
    } else if (mode === "boot" && ready && !isBootSkipLocked()) {
      setMode("archive");
      audio.play("ui-tick");
    }
    return;
  }
  if (modal && e.key === "Tab") {
    const focusables = [
      ...$("#modal-root").querySelectorAll<HTMLElement>(
        'a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),summary,[tabindex="0"]',
      ),
    ];
    const visible = focusables.filter(
      (el) =>
        el.tabIndex >= 0 &&
        !el.matches(":disabled") &&
        el.getClientRects().length > 0,
    );
    const first = visible[0],
      last = visible.at(-1);
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last?.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first?.focus();
    }
    return;
  }
  if (modal === "command" && (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter")) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      applyCommandFocus(cmdFocusIdx + 1);
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      applyCommandFocus(cmdFocusIdx - 1);
      return;
    }
    if (e.key === "Enter" && cmdFocusIdx >= 0) {
      e.preventDefault();
      executePaletteCommand(cmdFocusIdx);
      return;
    }
  }
  if (modal === "search" && (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter")) {
    if (e.isComposing || searchComposing) return;
    const rows = document.querySelectorAll<HTMLElement>("#search-results .m-row");
    if (e.key === "ArrowDown" && rows.length) {
      e.preventDefault();
      applySearchFocus(searchFocusIdx < 0 ? 0 : searchFocusIdx + 1);
      return;
    }
    if (e.key === "ArrowUp" && rows.length) {
      e.preventDefault();
      applySearchFocus(searchFocusIdx < 0 ? rows.length - 1 : searchFocusIdx - 1);
      return;
    }
    if (e.key === "Enter") {
      const trimmed = searchQuery.trim();
      if (trimmed && trimmed !== searchCommittedQuery && searchFocusIdx < 0) {
        e.preventDefault();
        triggerSpotlightSearch(trimmed, { debounceMs: 0 });
        return;
      }
      if (rows.length) {
        const targetRow = rows[searchFocusIdx >= 0 ? searchFocusIdx : 0];
        const mainBtn = targetRow?.querySelector<HTMLButtonElement>(".m-row-main");
        if (mainBtn) {
          e.preventDefault();
          if (mainBtn.dataset.crossPlat === "1" && mainBtn.dataset.history !== undefined) {
            const tr = visibleHistoryTracks[Number(mainBtn.dataset.history)];
            if (tr) redirectCrossPlatformTrackToSearch(tr);
            return;
          }
          mainBtn.click();
          return;
        }
      }
    }
  }
  if (typing || modal || !ready) return;
  const targetEl = e.target instanceof HTMLElement ? e.target : null;
  if (targetEl?.dataset.tab && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
    e.preventDefault();
    const tabs = ["lyrics", "overview"];
    setTab(
      tabs[(tabs.indexOf(activeTab) + 1) % tabs.length],
    );
    $<HTMLButtonElement>(`[data-tab="${activeTab}"]`).focus();
    return;
  }
  if (e.key === "/") {
    e.preventDefault();
    e.stopPropagation();
    if (mode === "boot" && isBootSkipLocked()) return;
    openedViaSlashAt = performance.now();
    if (mode === "boot") setMode("archive");
    openModal("search");
    return;
  }
  if (e.key === "Home" && isGamepadEvent(e) && mode === "archive" && !modal) {
    e.preventDefault();
    openModal("saved");
  }
  // 全局音乐快捷键（输入框/弹窗打开时不拦截，避免冲突）
  if (!e.ctrlKey && !e.metaKey && !e.altKey && mode !== "boot") {
    if (e.code === "Space" || e.key === " ") {
      e.preventDefault();
      toggleSongPlay();
      return;
    }
    if (e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      const dur = barDuration();
      const delta = e.key === "ArrowLeft" ? -5 : 5;
      songAudio.currentTime = Math.min(Math.max(0, songAudio.currentTime + delta), dur || songAudio.currentTime + Math.max(0, delta));
      syncBarProgress();
      notify(delta < 0 ? "快退 5 秒" : "快进 5 秒");
      return;
    }
    if (e.shiftKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      const delta = e.key === "ArrowUp" ? 0.08 : -0.08;
      const nextPos = clamp01(volumeGainToPos(prefs.musicVolume ?? 0.5) + delta);
      setBarVolumeFromPos(nextPos);
      notify(`音量 ${Math.round(nextPos * 100)}%`);
      return;
    }
    if (e.key === "m" || e.key === "M") {
      e.preventDefault();
      if (barMuted || (prefs.musicVolume ?? 0) <= 0.0005) {
        setBarVolume(lastAudibleVolume > 0.02 ? lastAudibleVolume : 0.5);
        notify("已恢复声音");
      } else {
        lastAudibleVolume = prefs.musicVolume ?? 0.5;
        barMuted = true;
        songAudio.muted = true;
        savePrefs();
        syncPlayerBar();
        notify("已静音");
      }
      return;
    }
    if (e.key === "l" || e.key === "L") {
      e.preventDefault();
      toggleSaved();
      syncPlayerBar();
      return;
    }
    if (e.key === "q" || e.key === "Q") {
      e.preventDefault();
      toggleQueuePanel();
      return;
    }
  }
  if (e.key === "ArrowLeft" && mode !== "boot") {
    e.preventDefault();
    stepColumn(-1);
  }
  if (e.key === "ArrowRight" && mode !== "boot") {
    e.preventDefault();
    stepColumn(1);
  }
  if (["ArrowUp", "ArrowDown"].includes(e.key) && mode !== "boot") {
    e.preventDefault();
    stepFile(e.key === "ArrowUp" ? -1 : 1);
  }
  if (e.key === "Enter" && !typing && !modal) {
    // Enter 只做一件事：进特写并播放当前选中的歌；已经在特写里就什么都不做
    e.preventDefault();
    if (mode === "boot") {
      if (!isBootSkipLocked()) setMode("archive");
    } else if (mode === "archive") openFile();
    return;
  }
});

const ease = (t: number) => {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
};
function bootFrame(t: number) {
  if (isWallpaper && !scene && frozenTime === null && t >= 21.9) {
    setMode("archive");
    return undefined;
  }
  if (
    isWallpaper &&
    frozenTime === null &&
    t >= ARRAY_OPENING_END &&
    !openingShowsDetail(
      wallpaperHost()?.properties.openingdetail?.value,
      !!workbench?.enabled,
    )
  ) {
    setMode("archive");
    return undefined;
  }
  audio.updateBoot(t, frozenTime !== null);
  const motion = bootSequence.update(t);
  if (workbench?.enabled && frozenTime === null) {
    const end = openingShowsDetail(
      wallpaperHost()?.properties.openingdetail?.value,
      true,
    )
      ? 35
      : ARRAY_OPENING_END;
    if (t > end - 0.35)
      $(".powered").style.opacity = String(1 - ease((t - end + 0.35) / 0.35));
  }
  let step: string = motion.step;
  if (t >= 22) {
    step = "array";
  }
  if (t >= 25.68) {
    step = "select";
  }
  if (t >= 28.3) {
    step = "inspect";
  }
  if (step !== lastStep) {
    $("#stage").dataset.boot = step;
    lastStep = step;
  }
  $(".file-title").firstChild!.textContent =
    step === "array"
      ? "SELECTING FILES...".slice(0, Math.max(0, Math.floor((t - 21.94) * 18)))
      : "FILE NUMBER: ";
  $("#stage").style.setProperty(
    "--entry-opacity",
    String(ease((t - 21.9) / 0.13)),
  );
  $(".callout-rule").style.transform = `scaleX(${ease((t - 22.08) / 0.9)})`;
  const reveal = ease((t - 22) / 0.4),
    lift = ease((t - 26) / 1.8),
    zoom = 0.55 * ease((t - 27.3) / 1.65) + 0.45 * ease((t - 29.0) / 5.0);
  if (t >= 35) {
    setMode("detail");
    return undefined;
  }
  return { reveal, lift, zoom, time: t };
}

const inspectionOverlay = new InspectionOverlay();
const documentDecryption = new DocumentDecryption();
// A newly opened archive can introduce another font shard. Re-measure its
// redaction lines after font swap while retaining the current reveal progress.
document.fonts.addEventListener("loadingdone", () =>
  documentDecryption.refresh(),
);

let lastTime = 0,
  frameCount = 0,
  frameStart = performance.now(),
  fps = 0;
/** 动态目标渲染帧率（30 / 60 / 90 / 120 / 144 FPS 自选，相位累加器精准控帧） */
let prevRafMs = 0;
let fpsCarryMs = 0;
let detectedRefreshHz = 60;
const rafIntervalSamples: number[] = [];

function formatFpsLiveHint(): string {
  const live = Math.round(fps);
  const hz = detectedRefreshHz;
  const effCap = Math.min(prefs.targetFps, hz);
  const livePart = live > 0 ? `当前实测 ${live} FPS` : `目标 ${effCap} FPS`;
  const capHint = prefs.targetFps > hz ? `（受显示器 ${hz}Hz 刷新率上限约束）` : ` · 显示器 ${hz}Hz`;
  return `${livePart}${capHint}`;
}

function updateFpsLiveHintEl() {
  const el = document.getElementById("pref-fps-live-hint");
  if (!el) return;
  const text = formatFpsLiveHint();
  if (el.textContent !== text) el.textContent = text;
}

function applyTargetFpsPref(val: unknown, source: "quick" | "settings") {
  const nextFps = normalizeTargetFps(val);
  prefs.targetFps = nextFps;
  fpsCarryMs = 0;
  frameCount = 0;
  frameStart = performance.now();
  markUserInteractive();
  savePrefs();
  syncQuickPanel();
  document.querySelectorAll<HTMLElement>('[data-pref-seg="targetFps"]').forEach((btn) => {
    btn.setAttribute("aria-pressed", String(Number(btn.dataset.val) === nextFps));
  });
  if (source === "quick" && modal === "settings") {
    syncSettingsSegSliders(true);
  }
  updateFpsLiveHintEl();
  const hz = detectedRefreshHz;
  notify(
    nextFps > hz
      ? `目标帧率已设为 ${nextFps} FPS（当前屏幕刷新率上限 ${hz}Hz）`
      : `目标渲染帧率已切换为 ${nextFps} FPS`,
  );
}

function sampleDisplayRefreshHz(dtRaf: number) {
  if (rafIntervalSamples.length >= 30 || dtRaf < 3 || dtRaf > 25) return;
  rafIntervalSamples.push(dtRaf);
  if (rafIntervalSamples.length === 12 || rafIntervalSamples.length === 30) {
    const sorted = [...rafIntervalSamples].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const rawHz = 1000 / median;
    const standards = [60, 75, 90, 120, 144, 165, 180, 240];
    let best = Math.round(rawHz);
    for (const s of standards) {
      if (Math.abs(rawHz - s) <= Math.max(3, s * 0.04)) {
        best = s;
        break;
      }
    }
    detectedRefreshHz = Math.max(30, best);
    updateFpsLiveHintEl();
  }
}
/** 播放条收起/展开期间暂停三维更新，把主线程让给过渡动画 */
let pauseSceneUntil = 0;
let mainRafId = 0;
let lastUserActiveMs = performance.now();

function markUserInteractive() {
  lastUserActiveMs = performance.now();
}

for (const evName of ["pointerdown", "pointermove", "wheel", "keydown"] as const) {
  window.addEventListener(evName, markUserInteractive, { passive: true, capture: true });
}

function scheduleMainFrame() {
  if (mainRafId || desktopInBackground) return;
  mainRafId = requestAnimationFrame(frame);
}

function stopMainFrame() {
  if (!mainRafId) return;
  cancelAnimationFrame(mainRafId);
  mainRafId = 0;
}

// 调试探针改为按需读取，彻底消除每秒一次的 400+ 实例遍历与大 JSON DOM 属性写入
(window as unknown as { __rhineDebugStats?: () => unknown }).__rhineDebugStats = () =>
  scene?.getStats() ?? { loaded: false, drawCalls: 0, triangles: 0 };

function frame(ms: number) {
  mainRafId = 0;
  // 托盘后台纯音频省电模式：真正停止 rAF 调度，彻底零唤醒（GPU = 0%，CPU < 0.3%）
  if (desktopInBackground) return;
  const dtRaf = prevRafMs > 0 ? Math.min(100, Math.max(0, ms - prevRafMs)) : 16.67;
  prevRafMs = ms;
  sampleDisplayRefreshHz(dtRaf);

  // 相位累加器精准控帧：
  // - 交互/拖动期间完全尊重用户自选的 prefs.targetFps（移除 60fps 暗锁，高刷屏 90/120/144 FPS 立竿见影；120Hz 选 90 FPS 精准跑 90 FPS 不再塌缩成 60 FPS）
  // - 静息呼吸期（无交互 >3.0s 且非沉浸/海浪）：平滑进入 24 FPS 节能档，任意操作 0ms 瞬醒回满用户目标帧率
  const quietIdlePacing =
    Boolean(scene?.isQuietIdle) &&
    !isTideOverlayActive() &&
    !immersiveLyrics.isOpen &&
    !(commentBlocks3D && !songAudio.paused) &&
    ms - lastUserActiveMs > 3000;
  const effectiveFps = quietIdlePacing ? Math.min(prefs.targetFps, 24) : prefs.targetFps;
  const targetFrameMs = 1000 / effectiveFps;
  let shouldRenderStep = true;
  if (effectiveFps < detectedRefreshHz - 1.5) {
    fpsCarryMs += dtRaf;
    if (fpsCarryMs + 0.6 < targetFrameMs) {
      shouldRenderStep = false;
    } else {
      fpsCarryMs = Math.min(targetFrameMs * 0.5, Math.max(0, fpsCarryMs - targetFrameMs));
    }
  } else {
    fpsCarryMs = 0;
  }

  const hubCovers3D = Boolean(discoverHubRef?.isOpen);
  // 歌单广场全屏盖住 3D 时后台三维休眠，前景 WebGL 海浪与纯 GPU 底幕可直跑显示器原生高刷；
  // 矩阵/特写视图则将 WebGL 海浪锁入下方同一帧率门控内与 3D 阵列严格同拍，杜绝高刷屏上的 3:2 相对抖动
  if (hubCovers3D && isTideOverlayActive()) {
    stepTideOverlay(ms);
  }
  // 沉浸歌词：默认高刷跟拍；若用户主动选择 <60 FPS 省电档（如 30 FPS），同步遵循省电帧率门控
  if (immersiveLyrics.isOpen && !document.hidden) {
    if (prefs.targetFps >= 60 || shouldRenderStep) {
      tickBeat(ms, songAudio.currentTime);
      const beat = getBeatState();
      immersiveLyrics.render(effectiveTrackTime(), { level: beat.level, pulse: beat.pulse, vocal: beat.vocal, onsets: beat.onsets });
    }
  } else if (mode === "detail" && activeTab === "lyrics" && !songAudio.paused && !document.hidden) {
    // 特写页实时切行与逐字扫光（不再受 4Hz timeupdate 滞后）
    if (prefs.targetFps >= 60 || shouldRenderStep) {
      syncDetailLyrics(false);
    }
  }
  if (!shouldRenderStep) {
    scheduleMainFrame();
    return;
  }
  // 界面过渡期间跳过三维/节拍更新：这 0.5 秒里让浏览器专心跑 CSS 过渡
  if (performance.now() < pauseSceneUntil) {
    scheduleMainFrame();
    return;
  }
  tickBeat(ms, songAudio.currentTime);
  updateBeatHud();
  syncBeatGlow();
  if (!wallpaperFrame(ms)) {
    scheduleMainFrame();
    return;
  }
  if (document.hidden || discoverGallery.isOpen) {
    scheduleMainFrame();
    return;
  }
  workbench?.tick();
  const time = ms / 1000;
  // 矩阵/特写视图下与 3D 磁带阵列在同一帧门控与同一垂直同步时间戳同拍步进，零帧率撕裂
  if (!hubCovers3D && isTideOverlayActive()) {
    scene?.syncThemeStart(time);
    stepTideOverlay(ms);
  }
  if (viewer?.isOpen) {
    viewer.setTheme(scene?.themeAmount ?? sampleUiTheme(ms));
  }
  playground?.tick(time);
  const cinema =
    mode === "boot" && ready
      ? bootFrame(frozenTime ?? time - bootStart)
      : undefined;
  if (!hubCovers3D && !commentBlocks3D && !accountHub.isOpen) {
    wallpaperEffects?.update(
      time,
      motionIsReduced(),
      motionActive("pointerParallax"),
    );
  }
  // 歌单广场 / 评论展墙 / 账号中心 / 3D 检视器 / 影院暗幕沉浸歌词全屏覆盖时彻底休眠后台 3D WebGL 渲染；
  // 设置 / 搜索 / 收藏等半透明磨砂弹窗保持背景 3D 矩阵连续呼吸与律动，消除进出暂停卡顿感
  if (
    !hubCovers3D &&
    !commentBlocks3D &&
    !accountHub.isOpen &&
    !viewer?.isOpen &&
    !immersiveLyrics.blocksBackground3D &&
    (!cinema || cinema.time >= 21.9)
  ) {
    if (scene && (mode === "detail" || scene.detailVisibility > 0.05)) {
      const deckPlayingNow = !songAudio.paused && !songAudio.ended;
      const hasRealFft = getSpectrumBands(deckVfdBands, deckPlayingNow);
      const beatNow = getBeatState();
      scene.setDeckSpectrum(deckVfdBands, deckPlayingNow, hasRealFft, beatNow.level, beatNow.pulse);
    }
    scene?.update(time, cinema);
  }
  if (!hubCovers3D && !commentBlocks3D && !accountHub.isOpen) {
    viewer?.update(time);
    if (threeState === "closing" && scene?.presentationHidden) releaseThree();
    playground?.position();
    const immersiveForcesMatrix = immersiveLyrics.isOpen && immersiveSceneOverride === "archive";
    if (scene && mode === "detail" && !immersiveForcesMatrix) {
      if (!scene.isDetailSwapping && !scene.isDetailTargetActive) {
        scene.setMode("detail");
      }
      const detailUiEl = document.getElementById("detail-ui");
      if (detailUiEl?.hidden) detailUiEl.hidden = false;
      const detailContentEl = $("#detail-content");
      documentDecryption.update(
        time,
        scene.decryptionFrame,
        !motionActive("documentReveal"),
      );
      if (!scene.isDetailSwapping && detailContentEl.classList.contains("is-swapping")) {
        clearDetailSwapGuard();
      }
      const vis =
        !scene.isDetailSwapping && detailEnteredAt > 0 && performance.now() - detailEnteredAt >= 950
          ? Math.max(scene.detailVisibility, 1)
          : scene.detailVisibility;
      detailContentEl.style.opacity = String(vis);
      detailContentEl.style.translate = `0 ${(1 - vis) * 18}px`;
      detailContentEl.inert = vis < 0.1;
      if (
        pendingDetailFocus &&
        vis >= 0.1 &&
        !modal &&
        !viewer?.isOpen
      ) {
        detailContentEl.focus({ preventScroll: true });
        pendingDetailFocus = false;
      }
    } else if (scene && mode === "detail" && immersiveForcesMatrix) {
      const detailContentEl = $("#detail-content");
      detailContentEl.style.opacity = "0";
      detailContentEl.inert = true;
    }
    const detailShadeNow = mode === "boot" ? 0 : (scene?.detailVisibility ?? 0);
    const bgThemeNow = scene ? scene.themeAmount : sampleUiTheme(ms);
    const detailRightThemeNow = scene ? scene.sampleThemeAtShore(0.76, time) : bgThemeNow;
    syncAtmosphereScrim(detailShadeNow, bgThemeNow, detailRightThemeNow);
    const currentScene = scene;
    if (currentScene)
      inspectionOverlay.render(
        currentScene.decryptionFrame,
        (x, y) => currentScene.projectCard(x, y),
        Boolean(cinema),
        Boolean(cinema) && motionActive("modelDecryption"),
      );
  }
  if (Math.floor(time) !== lastTime) {
    lastTime = Math.floor(time);
    updateFooterClock(new Date(), motionActive("rollingNumbers"));
  }
  frameCount++;
  if (ms - frameStart > 1000) {
    fps = (frameCount * 1000) / (ms - frameStart);
    frameStart = ms;
    frameCount = 0;
    if (!isTideOverlayActive() && !scene?.themeAnimating) {
      $("#three-scene").dataset.fps = String(Math.round(fps));
    }
    updateFpsLiveHintEl();
  }
  scheduleMainFrame();
}
function bindScene(boundScene: ArchiveScene, cell?: { lane: number; row: number }) {
  boundScene.select(selected, cell ? { cell } : undefined);
  boundScene.setDeckVolume(barMuted || songAudio.muted ? 0 : volumeGainToPos(songAudio.volume));
  boundScene.onDeckAction = (action) => {
    if (mode !== "detail" || modal || viewer?.isOpen) return;
    if (action === "play-toggle") {
      audio.play("ui-tick");
      toggleSongPlay();
    } else if (action === "prev") {
      audio.play("ui-tick");
      stepQueueTrack(-1);
    } else if (action === "next") {
      audio.play("ui-tick");
      stepQueueTrack(1);
    } else if (action === "eject-toggle") {
      audio.play("ui-tick");
      // 物理停止/退带键（■）：首次点击开仓退带并立即暂停；再次点击合仓归位并继续播放
      if (boundScene.isDeckDoorOpen) {
        if (playIntent || !songAudio.paused) pausePlayback();
      } else {
        if (!playIntent && songAudio.paused) toggleSongPlay();
      }
    }
  };
  boundScene.onDeckVolumeChange = (pos) => {
    setBarVolumeFromPos(pos);
  };
  boundScene.onContextRestored = () => {
    if (boundScene.needsContextRemount && !desktopInBackground && scene === boundScene) {
      // Windows 睡眠/驱动重置导致 WebGL2 上下文真正丢失时，自动无感重建完整 3D 渲染管线（防止 EffectComposer/PMREM 空屏）
      scene = undefined;
      try { boundScene.dispose(); } catch { /* ignore */ }
      threeState = "off";
      void remountThreeAfterTray();
      return;
    }
    pushArrayCovers();
    syncSticker(selected);
  };
  boundScene.onSelect = (i, cell, options) => {
    if (mode !== "archive" || modal || viewer?.isOpen) return;
    // 拖着阵列换焦点 ≠ 点了它：同时尊重“点击磁带立即播放”偏好
    select(i, cell ? { cell } : undefined, { play: !options?.drag && prefs.autoplayOnSelect });
  };
  boundScene.onNavigate = (axis, direction) => {
    if (mode !== "archive" || modal || viewer?.isOpen) return;
    if (axis === "lane") stepColumn(direction);
    else stepFile(direction);
  };
  boundScene.onHover = (i) => {
    const label = $("#hover-label");
    if (i === null) {
      label.hidden = true;
      hoverCode.finish();
      hoverTitle.finish();
      // 离开悬停：大标题区回到当前选中的那首
      applyCallout(selected, false);
      return;
    }
    const animated = motionActive("rollingText") && mode === "archive";
    const numbersAnimated =
      motionActive("rollingNumbers") && mode === "archive";
    hoverCode.update({
      value: Number(records[i].id.slice(2)),
      animated: !label.hidden && numbersAnimated,
    });
    hoverTitle.update({
      text: records[i].en || records[i].title,
      animated: !label.hidden && animated,
    });
    label.hidden = false;
    // 悬停预览：大标题区跟着鼠标下那一盘走（不动选中状态）
    applyCallout(i, false);
    // Prepare the first visible value so the next hover can animate immediately.
    hoverCode.update({ animated: numbersAnimated });
    hoverTitle.update({ animated });
  };
}
function syncThreeButton() {
  $("#stage").dataset.threeState = threeState;
  syncWallpaperBackground();
  const button = document.querySelector<HTMLButtonElement>(
    '[data-action="toggle-three"]',
  );
  if (!button) return;
  button.textContent =
    threeState === "loading"
      ? "3D 载入中…"
      : threeState === "closing"
        ? "3D 关闭中…"
        : threeState === "off"
          ? "3D 关闭"
          : "3D 开启";
  button.disabled = threeState === "loading";
  button.setAttribute("aria-pressed", String(threeState === "on"));
  button.title =
    threeState === "off"
      ? "重新载入三维模型"
      : threeState === "closing"
        ? "取消关闭，恢复三维画面"
        : "卸载三维模型，保留 2D 界面";
}
let trayHibernateTimer: number | undefined;
let deepTrayHibernateTimer: number | undefined;
let hibernatedThreeForTray = false;
let trayRestoreToken = 0;
let requestDesktopCornerRefresh: (() => void) | null = null;

function shrinkSpectrumCanvases() {
  for (const id of ["pb-spectrum", "pb-compact-spectrum"]) {
    const el = document.getElementById(id) as HTMLCanvasElement | null;
    if (el && (el.width > 1 || el.height > 1)) {
      el.width = 1;
      el.height = 1;
    }
  }
}

/** 托盘深休眠唤醒后在桌面端无缝重建 3D 磁带阵列并淡入，2D 播放栏 0ms 即显 */
async function remountThreeAfterTray() {
  if (desktopInBackground || !ready || scene || threeState === "loading") return;
  const myToken = ++trayRestoreToken;
  threeState = "loading";
  syncThreeButton();
  let next: ArchiveScene | undefined;
  try {
    next = new ArchiveScene($("#three-scene"));
    next.renderer.domElement.style.opacity = "0";
    next.renderer.domElement.style.transition = "opacity 220ms ease-out";
    next.setTheme(prefs.colorTheme === "dark", true);
    next.setArchiveZoom(prefs.archiveZoom, true);
    await next.load();
    if (desktopInBackground || myToken !== trayRestoreToken) {
      next.dispose();
      threeState = "off";
      hibernatedThreeForTray = true;
      syncThreeButton();
      return;
    }
    next.setQuality(effectiveRenderQuality());
    next.setSuperPerformance(superPerformanceEnabled());
    next.setMode(mode === "detail" ? "detail" : "archive");
    bindScene(next, resumeSelection === selected ? resumeCell : undefined);
    next.revealImmediately();
    scene = next;
    threeState = "on";
    syncThreeButton();
    pending3DRefreshAfterBg = false;
    pushArrayCovers();
    syncSticker(selected);
    syncPlayerBar();
    requestDesktopCornerRefresh?.();
    const mounted = next;
    requestAnimationFrame(() => {
      if (scene === mounted && mounted.renderer.domElement) {
        mounted.renderer.domElement.style.opacity = "1";
      }
    });
    window.setTimeout(() => {
      if (scene === mounted) mounted.prewarmDetailHardware();
    }, 650);
  } catch (error) {
    next?.dispose();
    if (scene === next) scene = undefined;
    threeState = "off";
    hibernatedThreeForTray = true;
    syncThreeButton();
    console.error("[tray-restore] 3D remount failed:", error);
  }
}

(window as unknown as { __aureelPerfStats?: () => unknown; __aureelSetFps?: (v: number) => void; __aureelPlayNow?: () => void }).__aureelPerfStats = () => ({
  threeState,
  hasScene: Boolean(scene),
  traySuspended: Boolean(scene?.isTraySuspended),
  desktopInBackground,
  hibernatedThreeForTray,
  mode,
  targetFps: prefs.targetFps,
  liveFps: Math.round(fps),
  detectedRefreshHz,
  playing: !songAudio.paused && Boolean(songAudio.src),
  audioTime: Number(songAudio.currentTime.toFixed(2)),
  webgl: scene?.getWebglHealth?.() ?? null,
  stats: scene?.getStats?.() ?? null,
});
(window as unknown as { __aureelSetFps?: (v: number) => void }).__aureelSetFps = (v: number) => {
  applyTargetFpsPref(v, "settings");
};
(window as unknown as { __aureelPlayNow?: () => void }).__aureelPlayNow = () => {
  if (songAudio.src || activeTrial.streamUrl) {
    if (songAudio.paused) toggleSongPlay();
  } else if (queue.length) {
    jumpToQueue(queueCursor);
  }
};

function releaseThree() {
  if (!scene) return;
  resumeCell = { ...scene.getStats().selectedCell };
  resumeSelection = selected;
  viewer?.dispose();
  viewer = undefined;
  scene.dispose();
  scene = undefined;
  if (mode === "detail") {
    $("#detail-content").style.opacity = "1";
    $("#detail-content").style.translate = "0 0";
    $("#detail-content").inert = false;
    documentDecryption.reset($("#detail-content"), true);
  }
  threeState = "off";
  syncThreeButton();
  $("#hover-label").hidden = true;
  delete $("#three-scene").dataset.renderQuality;
  updateQualitySummary();
}
async function toggleThree() {
  if (!isWallpaper || !ready || threeState === "loading") return;
  if (threeState === "closing") {
    scene?.setPresentationVisible(true, !motionActive("surfaceTransitions"));
    threeState = "on";
    syncThreeButton();
    return;
  }
  if (scene) {
    playground?.stop();
    threeState = "closing";
    syncThreeButton();
    scene.setPresentationVisible(false, !motionActive("surfaceTransitions"));
    if (!motionActive("surfaceTransitions")) releaseThree();
    return;
  }
  threeState = "loading";
  syncThreeButton();
  let next: ArchiveScene | undefined;
  try {
    next = new ArchiveScene($("#three-scene"));
    next.renderer.domElement.style.opacity = "0";
    next.setPresentationVisible(false, true);
    await next.load();
    next.setMode(mode === "detail" ? "detail" : "archive");
    bindScene(next, resumeSelection === selected ? resumeCell : undefined);
    next.revealImmediately();
    scene = next;
    scene.setTheme(prefs.colorTheme === "dark", true);
    scene.setArchiveZoom(prefs.archiveZoom, true);
    scene.setArchiveCoverage(
      wallpaperHost()?.properties.archivecoverage?.value === "extra",
    );
    savePrefs();
    scene.setPresentationVisible(true, !motionActive("surfaceTransitions"));
    threeState = "on";
    syncThreeButton();
  } catch (error) {
    next?.dispose();
    scene = undefined;
    threeState = "off";
    syncThreeButton();
    notify("三维模型载入失败，请点击 3D 关闭重试。");
    console.error(error);
  }
}

async function start() {
  try {
    if (isWallpaper) await window.rhineWallpaperPropertiesReady;
    if (
      !isWallpaper ||
      wallpaperHost()?.properties.load3donstartup?.value !== false
    ) {
      scene = new ArchiveScene($("#three-scene"));
      scene.setTheme(prefs.colorTheme === "dark", true);
      scene.setArchiveZoom(prefs.archiveZoom, true);
      scene.setArchiveCoverage(
        wallpaperHost()?.properties.archivecoverage?.value === "extra",
      );
    } else {
      threeState = "off";
      syncThreeButton();
    }
    await Promise.all([
      scene?.load(),
      loadBootWebfonts(),
      // With unicode-range faces, preload the opening's actual characters,
      // not every font shard. Other archive text loads on demand.
      document.fonts.load(
        "300 20px MiSans",
        "ACCESS WELCOME TO INTERNAL DATABASE",
      ),
      document.fonts.load(
        "400 20px MiSans",
        "身份信息确认请求已接收开始处理权限验证通过欢迎访问胡桃匣内部资料档案编号保密级别商业区选择档案：0123456789 JOYCE MOORE",
      ),
      document.fonts.load(
        "600 20px MiSans",
        "TAPE ARCHIVE SYSTEM ANALYSIS OS",
      ),
      document.fonts.load(
        "700 20px MiSans",
        "AUREEL WELCOME TO AUDIO TERMINAL",
      ),
    ]);
    if (scene) bindScene(scene);
    // 软件渲染（显卡没参与）时自动切性能画质，避免 CPU 被 3D 渲染吃满
    const gpuName = (window as unknown as { __gpuRenderer?: string }).__gpuRenderer ?? "";
    if (/swiftshader|llvmpipe|software|microsoft basic render/i.test(gpuName)) {
      prefs.rendering = normalizeQuality(qualityPresets.performance);
      scene?.setQuality(effectiveRenderQuality());
      syncQualityUI(prefs.rendering);
      notify("检测到浏览器在用 CPU 渲染（显卡未参与），已自动切到性能画质");
      console.warn("[render] 软件渲染:", gpuName);
    } else if (gpuName) {
      console.info("[render] GPU:", gpuName);
    }
    savePrefs();
    ready = true;
    // 有上次会话时，开机就停在上次听的那盘，而不是第 0 盘
    select((window as unknown as { __resumeSlot?: number }).__resumeSlot ?? 0);
    // 利用开机前 2.8 秒预载锁定期主动错峰预热封面、发现页与多平台曲库
    triggerBootPrewarm();
    if (entry) entry.ready();
    else {
      if (isWallpaper) {
        // CEF allows automatic audio; never block the visual on audio policy or decoding.
        await Promise.race([
          audio.unlock(),
          new Promise((resolve) => setTimeout(resolve, 3000)),
        ]);
      }
      completeStartup(false);
    }
  } catch (error) {
    console.error(error);
    $("#loading").innerHTML =
      '<div class="error-state"><strong>CONNECTION INTERRUPTED</strong><p>三维档案资源未能载入。请确认浏览器已启用硬件加速，然后重新连接。</p><button onclick="location.reload()">RECONNECT →</button></div>';
  }
}
function completeStartup(silent: boolean) {
  if (started || !ready) return;
  started = true;
  (window as unknown as { __debugState?: unknown }).__debugState = () => ({ started, ready, mode });
  if (silent) {
    prefs.sound = false;
    prefs.music = false;
    saveAudioPrefs();
  }
  audio.releaseEntry();
  audio.restartBoot();
  const fade = motionActive("boot") ? 600 : 0;
  bootStart =
    performance.now() / 1000 -
    (reviewParams.has("time") ? Number(reviewParams.get("time")) : 1.76);
  if (!reviewParams.has("time")) bootStart += fade / 1000;
  setMode("boot");
  if (
    reviewParams.get("scene") === "archive" ||
    (!motionActive("boot") && !reviewParams.has("time"))
  )
    setMode("archive");
  if (reviewParams.get("scene") === "detail") setMode("detail");
  if (isWallpaper && wallpaperHost()?.properties.boot?.value === false)
    setMode("archive");
  if (mode === "boot") {
    armBootSkipLock();
    triggerBootPrewarm();
  } else {
    // 直入矩阵/特写时在揭开 loading 遮罩前立即对齐稳态 reveal=1 与首帧完整渲染，彻底杜绝前 2 秒发灰褪色
    scene?.revealImmediately();
    scene?.renderImmediate();
    triggerBootPrewarm();
  }
  $("#stage").inert = false;
  $(".mobile-entry").inert = false;
  loading.classList.add("loaded");
  loading.inert = true;
  setTimeout(() => {
    const restoreFocus =
      loading.contains(document.activeElement) ||
      document.activeElement === document.body;
    loading.remove();
    if (entry && restoreFocus) {
      const skip = $("#skip");
      const target =
        mode === "boot"
          ? skip.getClientRects().length
            ? skip
            : $(".mobile-entry")
          : $(".read-file");
      target.focus({ preventScroll: true });
    }
  }, mode === "boot" ? fade : 0);
  scheduleMainFrame();
  // Do not compete with entry audio/font downloads. Full offline installation
  // begins after startup is complete and remains atomic.
  setTimeout(() => void initPwa(notify), 1500);
}
updateSelection();
const customBackground = isWallpaper
  ? new WallpaperBackground($("#stage"), notify)
  : undefined;
function syncWallpaperBackground(retry = false) {
  customBackground?.update(
    wallpaperHost()?.properties ?? {},
    mode !== "boot" && (threeState === "off" || threeState === "loading"),
    !motionActive("surfaceTransitions"),
    retry,
  );
}
if (isWallpaper) {
  const apply = (properties: WallpaperProperties) => {
    const theme = properties.colortheme?.value;
    if (theme === "light" || theme === "dark") prefs.colorTheme = theme;
    scene?.setArchiveCoverage(
      properties.archivecoverage?.value === "extra" ||
        wallpaperHost()?.properties.archivecoverage?.value === "extra",
    );
    for (const key of ["sound", "music"] as const)
      if (typeof properties[key]?.value === "boolean")
        prefs[key] = properties[key].value as boolean;
    if (typeof properties.reduced?.value === "boolean") {
      prefs.motion = properties.reduced.value ? reducedMotion() : fullMotion();
      prefs.motionPreset = motionPresetFor(prefs.motion);
    }
    for (const key of ["soundVolume", "musicVolume"] as const) {
      const value = properties[key.toLowerCase()]?.value;
      if (typeof value === "number" && Number.isFinite(value))
        prefs[key] = Math.max(0, Math.min(1, value / 100));
    }
    const qualityProperties = { ...wallpaperHost()?.properties, ...properties };
    if (
      Object.keys(properties).some(
        (key) => key === "renderquality" || key.startsWith("quality"),
      )
    )
      prefs.rendering = wallpaperQuality(qualityProperties, prefs.rendering);
    savePrefs();
    if (
      properties.customwallpaperfile ||
      properties.customwallpaper?.value === true
    )
      syncWallpaperBackground(true);
    if (properties.boot?.value === false && started && mode === "boot")
      setMode("archive");
    // Keep an already-open settings surface in sync without replacing focused controls.
    document
      .querySelectorAll<HTMLInputElement>("[data-pref]")
      .forEach((input) => {
        const key = input.dataset.pref as
          "sound" | "music" | "quality" | "superPerformance";
        if (key in prefs) input.checked = prefs[key];
      });
    document
      .querySelectorAll<HTMLInputElement>("[data-motion]")
      .forEach((input) => {
        input.checked = prefs.motion[input.dataset.motion as MotionKey];
      });
    document
      .querySelectorAll<HTMLElement>('[data-action="motion-preset"]')
      .forEach((button) => {
        button.setAttribute(
          "aria-pressed",
          String(button.dataset.preset === prefs.motionPreset),
        );
      });
    const note = document.querySelector("#motion-preference-note");
    if (note) note.outerHTML = motionPreferenceNoteMarkup();
    for (const key of ["soundVolume", "musicVolume"] as const) {
      const input = document.querySelector<HTMLInputElement>(
        `[data-volume="${key}"]`,
      );
      if (input) {
        input.value = String(Math.round(prefs[key] * 100));
        input
          .closest("label")
          ?.querySelector("output")
          ?.replaceChildren(`${input.value}%`);
      }
    }
  };
  window.addEventListener("rhine-wallpaper-properties", (event) =>
    apply((event as CustomEvent<WallpaperProperties>).detail),
  );
  let pausedAt: number | undefined;
  const pause = () => {
    const paused = wallpaperHost()?.paused ?? false;
    if (paused && pausedAt === undefined) pausedAt = performance.now();
    if (!paused && pausedAt !== undefined) {
      if (started && mode === "boot")
        bootStart += (performance.now() - pausedAt) / 1000;
      pausedAt = undefined;
    }
    audio.setHostPaused(paused);
  };
  window.addEventListener("rhine-wallpaper-pause", pause);
  apply(wallpaperHost()?.properties ?? {});
  pause();
}
if (isWallpaper) {
  workbench = new Workbench(
    $("#stage"),
    () => {
      if (ready && mode !== "boot") setMode("archive");
    },
    (lane) => {
      if (ready && !modal) select(columnMemory[lane]);
    },
  );
  workbench.setMotion(prefs.motion);
  playground = new ArchivePlayground(
    $("#stage"),
    () => scene,
    () => ({
      enabled: !!workbench?.enabled && mode === "archive" && ready,
      paused:
        Boolean(modal) ||
        modalClosing ||
        Boolean(wallpaperHost()?.paused) ||
        document.hidden,
      reduced: motionIsReduced(),
    }),
    (value) => {
      musicSuppressed = value;
      configureAudio();
    },
    () => audio.play("tick"),
  );
  wallpaperEffects = new WallpaperEffects($("#stage"), () => scene);
  document.addEventListener("click", (event) => {
    const button = (event.target as Element).closest<HTMLElement>(
      "[data-workbench-mode]",
    );
    if (button)
      closeModal(() => {
        workbench!.setEnabled(button.dataset.workbenchMode === "workbench");
      });
  });
}
function openModsSettings() {
  settingsTab = "mods";
  openModal("settings");
  refreshSettingsPane(false);
}

void start();
let prevEnabledModCount = 0;

function hydrateOnlineSourcesAfterEnable() {
  return hydrateAuthFromDesktopVault().then(() => {
    void refreshLoginLabel();
    const authNow = loadMultiAuth();
    const curPlat = authNow.primaryPlatform;
    if (!isPlatformModEnabled(curPlat)) return;
    if (curPlat === "netease") {
      refreshAccountTier();
    } else if (curPlat === "qq" && authNow.accounts.qq.connected) {
      void detectAltAccountTier("qq", true).then(() => refreshAltTierViews());
    } else if (curPlat === "kugou" && authNow.accounts.kugou.connected) {
      void detectAltAccountTier("kugou", true).then(() => refreshAltTierViews());
    }
    void syncLikedAll().then(() => preloadSavedMeta());
    void loadDefaultPlaylist();
  });
}

// 桌面端先读取已安装音源模组清单，再按已启用模组无损恢复登录态与后台预热（0 模组纯净本地态零 503 报错）
onSourceModsChange((st) => {
  const auth = loadMultiAuth();
  if (st.enabledPlatforms.length > 0 && !st.enabledPlatforms.includes(auth.primaryPlatform)) {
    auth.primaryPlatform = st.enabledPlatforms[0];
    saveMultiAuth(auth);
  }
  const becameOnline = prevEnabledModCount === 0 && st.enabledPlatforms.length > 0;
  prevEnabledModCount = st.enabledPlatforms.length;
  void refreshLoginLabel();
  updateSourceNav();
  if (modal === "settings" && settingsTab === "mods") {
    refreshSettingsPane(true);
  }
  if (becameOnline && started) {
    void hydrateOnlineSourcesAfterEnable();
  }
});

void initSourceMods().then(() => {
  const enabled = getEnabledPlatforms();
  prevEnabledModCount = enabled.length;
  const authInit = loadMultiAuth();
  if (enabled.length > 0 && !enabled.includes(authInit.primaryPlatform)) {
    authInit.primaryPlatform = enabled[0];
    saveMultiAuth(authInit);
  }
  return hydrateAuthFromDesktopVault().then((restored) => {
    void refreshLoginLabel();
    const authNow = loadMultiAuth();
    const curPlat = authNow.primaryPlatform;
    if (isPlatformModEnabled(curPlat)) {
      if (curPlat === "netease") {
        refreshAccountTier();
      } else if (curPlat === "qq" && authNow.accounts.qq.connected) {
        void detectAltAccountTier("qq", true).then(() => refreshAltTierViews());
      } else if (curPlat === "kugou" && authNow.accounts.kugou.connected) {
        void detectAltAccountTier("kugou", true).then(() => refreshAltTierViews());
      }
      void syncLikedAll().then(() => preloadSavedMeta());
      if (restored) {
        void loadDefaultPlaylist();
      }
    }
  });
});
const runSessionKeepAlive = () => {
  if (!isPlatformModEnabled(activePrimaryPlatform())) return;
  void keepAliveAllPlatformSessions(false, "primary").then((expired) => {
    if (expired.length) void refreshLoginLabel();
  });
};
window.setTimeout(runSessionKeepAlive, 3500);
window.setInterval(runSessionKeepAlive, 4 * 60 * 60_000);
enableGamepad();

/** 独立预热「我的收藏」前 50 首元数据与 96px 缩略图，不打断其它预载通道 */
async function preloadSavedMeta() {
  if (!saved.size) return;
  const ids = [...saved];
  const missing = ids
    .filter((id) => {
      if (id <= 0) return false;
      const meta = savedMeta.get(id);
      return (!meta?.cover || meta.fee === undefined) && !coverAttempted.has(id);
    })
    .slice(0, 50);
  if (missing.length) {
    for (const id of missing) coverAttempted.add(id);
    try {
      const details = await fetchSongDetails(missing);
      for (const track of details) {
        savedMeta.set(track.id, {
          name: track.name,
          artist: track.artist,
          cover: track.cover ?? savedMeta.get(track.id)?.cover,
          fee: track.fee ?? savedMeta.get(track.id)?.fee,
        });
      }
      persistSaved();
    } catch {
      /* ignore */
    }
  }
  const savedCovers = ids.slice(0, 16).map((id) => savedMeta.get(id)?.cover ?? covers.get(id));
  warmImageUrls(savedCovers, 96, 16);
  preloadCoverAccents(savedCovers, 16);
}

/**
 * 并行极速后台预载调度器：
 * 启动后 200ms 并发拉取「我的歌单」「猜你喜欢」「前 3 个常用歌单曲目」以及对应 96px/360px 封面，
 * 搭配 localStorage SWR 缓存，点开任意面板与切换音源均实现 0ms 秒出。
 */
let bgPreloadToken = 0;
function scheduleBackgroundPreload(force = false) {
  const token = ++bgPreloadToken;
  // 若本地已有持久化歌单/队列/喜欢封面，立刻送进预解码与主色预提队列（0ms）
  if (cachedUserPlaylists?.length) {
    warmImageUrls(cachedUserPlaylists.map((pl) => pl.cover), 96, 16);
  }
  if (queue.length) {
    preloadCoverAccents(queue.map((t) => covers.get(t.id) ?? t.cover), 24);
  }
  if (saved.size) {
    const initialSavedCovers = [...saved].slice(0, 16).map((id) => savedMeta.get(id)?.cover ?? covers.get(id));
    preloadCoverAccents(initialSavedCovers, 16);
  }

  window.setTimeout(() => {
    if (token !== bgPreloadToken) return;

    // 通道 A：仅主音源为网易云且网易云模组已启用时预拉我的歌单
    if (activePrimaryPlatform() === "netease" && isPlatformModEnabled("netease") && localStorage.getItem("cookie")) {
      void (async () => {
        try {
          const uid = await currentUserId();
          if (!uid || token !== bgPreloadToken) return;
          const list = await fetchUserPlaylists(uid, 40);
          if (list.length && token === bgPreloadToken) {
            cachedUserPlaylists = list;
            playlistsFreshAt = Date.now();
            persistUserPlaylists(list);
            warmImageUrls(list.map((pl) => pl.cover), 96, 16);
          }
        } catch {
          /* ignore */
        }
      })();
    }

    // 通道 B：按当前主音源预热「猜你喜欢」候选池 + 首屏 12 首 96px 封面（仅该平台模组已启用时执行）
    const curGuessPlat = activePrimaryPlatform();
    if (isPlatformModEnabled(curGuessPlat) && (force || !guessPools[curGuessPlat].length)) {
      void (async () => {
        try {
          const pool = await fetchGuessPoolForPlatform(curGuessPlat);
          if (pool.length && token === bgPreloadToken) {
            guessPools[curGuessPlat] = pool;
            if (activePrimaryPlatform() === curGuessPlat && (!guessSongs.length || guessSongsPlatform !== curGuessPlat)) {
              guessSongsPlatform = curGuessPlat;
              guessSongs = shuffled(pool).slice(0, 12);
              warmImageUrls(guessSongs.map((t) => t.cover), 96, 12);
            }
          }
        } catch {
          /* ignore */
        }
      })();
    } else if (guessSongs.length && guessSongsPlatform === curGuessPlat) {
      warmImageUrls(guessSongs.map((t) => t.cover), 96, 12);
    }

    // 通道 C：补热收藏元数据
    void preloadSavedMeta();
  }, force ? 120 : 200);
}
scheduleBackgroundPreload(false);

/** 桌面端无边框大圆角窗口 + 8 向缩放边 + 右上角极简磨砂控制胶囊（3 秒不动鼠标同步隐藏控制栏与鼠标光标） */
function initDesktopWindowChrome() {
  type DesktopBounds = { x: number; y: number; width: number; height: number };
  type DesktopWindowBridge = {
    minimize: () => Promise<void> | void;
    toggleMaximize: () => Promise<void> | void;
    toggleFullscreen?: () => Promise<boolean> | void;
    close: () => Promise<void> | void;
    isMaximized: () => Promise<boolean>;
    isFullScreen?: () => Promise<boolean>;
    getBounds?: () => Promise<DesktopBounds | null>;
    setBounds?: (bounds: DesktopBounds) => Promise<void> | void;
    setBoundsFast?: (bounds: DesktopBounds) => void;
    prewarmResize?: () => void;
    startResize?: (dir: string, screenX?: number, screenY?: number) => void;
    moveResize?: (screenX: number, screenY: number) => void;
    endResize?: (cancelled?: boolean) => void;
    onResizeCommit?: (cb: () => void) => () => void;
    notifyResizeCommitDone?: () => void;
    startDrag?: () => void;
    endDrag?: () => void;
    onMaximizedChange?: (cb: (maxed: boolean) => void) => () => void;
    onCornersRefresh?: (cb: () => void) => () => void;
    setMinimizeToTray?: (enabled: boolean) => void;
    setHibernateOnOcclusion?: (enabled: boolean) => void;
    onOpenAboutUpdate?: (cb: () => void) => () => void;
    toggleDesktopLyrics?: (force?: boolean) => Promise<boolean>;
    isDesktopLyricsOpen?: () => Promise<boolean>;
    setDesktopLyricsLocked?: (locked: boolean) => void;
    onDesktopLyricsChange?: (cb: (open: boolean) => void) => () => void;
    onDesktopLyricsLockChange?: (cb: (locked: boolean) => void) => () => void;
    updateDesktopLyrics?: (payload: unknown) => void;
    updateTrayState?: (payload: unknown) => void;
    getGlobalHotkeys?: () => Promise<GlobalHotkeysSnapshot>;
    updateGlobalHotkeys?: (cfg: { enabled?: boolean; bindings?: Record<string, string> }) => Promise<GlobalHotkeysSnapshot>;
    resetGlobalHotkeys?: () => Promise<GlobalHotkeysSnapshot>;
    onTrayAction?: (cb: (action: string) => void) => () => void;
    onBackgroundModeChange?: (cb: (bg: boolean) => void) => () => void;
    onPrepareRestore?: (cb: (token: number) => void) => () => void;
    notifyRestoreReady?: (token: number) => void;
    onSystemResume?: (cb: () => void) => () => void;
  };
  const bridge = (window as unknown as { __WALNUT_WINDOW__?: DesktopWindowBridge }).__WALNUT_WINDOW__;
  if (!bridge) return;

  document.body.classList.add("is-desktop");
  bridge.setMinimizeToTray?.(prefs.minimizeToTray);
  bridge.setHibernateOnOcclusion?.(prefs.hibernateOnOtherFullscreen);
  bridge.onOpenAboutUpdate?.(() => {
    settingsTab = "about";
    openModal("settings");
    refreshSettingsPane(false);
  });

  bridge.onDesktopLyricsChange?.((open) => {
    desktopLyricsOpen = Boolean(open);
    if (!desktopLyricsOpen) desktopLyricsLocked = false;
    syncDesktopLyricsButtons();
    syncQuickPanel();
    if (lyricsMenu) renderLyricsMenu();
    pushDesktopLyricsAndTray(true);
  });
  bridge.onDesktopLyricsLockChange?.((locked) => {
    desktopLyricsLocked = Boolean(locked);
    syncDesktopLyricsButtons();
    syncQuickPanel();
    if (lyricsMenu) renderLyricsMenu();
  });
  bridge.onTrayAction?.((action) => {
    if (action === "toggle-play") {
      if (songAudio.src || activeTrial.streamUrl) {
        toggleSongPlay();
      } else if (queue.length) {
        jumpToQueue(queueCursor);
      }
      pushDesktopLyricsAndTray(true);
    } else if (action === "prev" && queue.length) {
      stepQueueTrack(-1);
    } else if (action === "next" && queue.length) {
      stepQueueTrack(1);
    } else if (action === "toggle-lyrics") {
      void toggleDesktopLyrics();
    } else if (action.startsWith("set-volume:")) {
      const pos = clamp01(Number(action.slice("set-volume:".length)));
      if (Number.isFinite(pos)) setBarVolumeFromPos(pos);
    } else if (action === "toggle-mute") {
      if (barMuted || prefs.musicVolume <= 0.0005) {
        const restore = lastAudibleVolume > 0.01 ? lastAudibleVolume : 0.5;
        setBarVolume(restore);
      } else {
        barMuted = true;
        songAudio.muted = true;
        syncPlayerBar();
        pushDesktopLyricsAndTray(true);
      }
    } else if (action === "vol-up") {
      const nextPos = clamp01(volumeGainToPos(barMuted ? 0 : prefs.musicVolume) + 0.08);
      setBarVolumeFromPos(nextPos);
      notify(`音量 ${Math.round(nextPos * 100)}%`);
    } else if (action === "vol-down") {
      const nextPos = clamp01(volumeGainToPos(barMuted ? 0 : prefs.musicVolume) - 0.08);
      setBarVolumeFromPos(nextPos);
      notify(nextPos <= 0.005 ? "已静音" : `音量 ${Math.round(nextPos * 100)}%`);
    } else if (action === "toggle-like") {
      const likeBtn = document.getElementById("pb-like");
      toggleSaved(likeBtn ?? undefined);
      syncPlayerBar();
    } else if (action === "exit-desktop-stage") {
      immersiveLyrics.exitDesktopStage();
    } else if (action === "toggle-minimize-tray") {
      prefs.minimizeToTray = !prefs.minimizeToTray;
      savePrefs();
      bridge.setMinimizeToTray?.(prefs.minimizeToTray);
    }
  });
  let wakeInFlight: Promise<void> | null = null;
  let traySnapshotQueueWindow = -1;
  const waitImageDecodeBounded = (img: HTMLImageElement | null, maxMs: number): Promise<void> => {
    if (!img || !img.getAttribute("src")) return Promise.resolve();
    if (img.complete && img.naturalWidth > 0) return Promise.resolve();
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      const t = window.setTimeout(done, maxMs);
      const finish = () => {
        window.clearTimeout(t);
        done();
      };
      if (typeof img.decode === "function") {
        img.decode().then(finish, finish);
      } else {
        img.addEventListener("load", finish, { once: true });
        img.addEventListener("error", finish, { once: true });
      }
    });
  };
  const preloadCoverUrlBounded = (url: string | null, maxMs: number): Promise<void> => {
    if (!url) return Promise.resolve();
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      const t = window.setTimeout(done, maxMs);
      const img = new Image();
      img.crossOrigin = "anonymous";
      const finish = () => {
        window.clearTimeout(t);
        done();
      };
      img.onload = finish;
      img.onerror = finish;
      img.src = url;
    });
  };
  const performBackgroundWake = (): Promise<void> => {
    if (wakeInFlight) return wakeInFlight;
    const run = (async () => {
      if (trayHibernateTimer !== undefined) {
        window.clearTimeout(trayHibernateTimer);
        trayHibernateTimer = undefined;
      }
      if (deepTrayHibernateTimer !== undefined) {
        window.clearTimeout(deepTrayHibernateTimer);
        deepTrayHibernateTimer = undefined;
      }
      markUserInteractive();
      syncQueueAutoHidePollingFn?.();
      syncQuickAutoHidePollingFn?.();
      scheduleMainFrame();
      requestDesktopCornerRefresh?.();
      const crossedQueuePage = traySnapshotQueueWindow >= 0 && queueWindow !== traySnapshotQueueWindow;
      if (hibernatedThreeForTray || scene?.isTraySuspended) {
        hibernatedThreeForTray = false;
        if (scene?.isTraySuspended) {
          await scene.resumeFromTrayAsync({ skipAtlasSnapshot: crossedQueuePage });
          pending3DRefreshAfterBg = false;
          syncPlayerBar();
          const pbImg = document.getElementById("pb-cover") as HTMLImageElement | null;
          if (crossedQueuePage) {
            // 后台已跨 40 首翻页（如唱到第 41 首）：先同步推新页歌名卡面并抢跑封面加载，同时最多等 180ms 让焦点磁带与播放条封面落位后再显窗
            const focusTrack = wallSlots[selected] ?? nowSong;
            const focusUrl = focusTrack ? thumbUrl(covers.get(focusTrack.id) ?? focusTrack.cover, 220) : null;
            pushArrayCovers(true);
            syncSticker(selected);
            await Promise.all([
              waitImageDecodeBounded(pbImg, 45),
              preloadCoverUrlBounded(focusUrl, 180),
            ]);
            scene.ensureFullSizeAndRender();
          } else {
            pushArrayCovers();
            syncSticker(selected);
            await waitImageDecodeBounded(pbImg, 45);
          }
          syncDetailProgress();
          syncDetailPlayButton();
          if (mode === "detail") ensureDetailContentVisible(true);
          discoverHubRef?.refreshPlayingState();
          if (!songAudio.paused) startBarProgressLoop();
          requestDesktopCornerRefresh?.();
        } else if (!scene) {
          syncPlayerBar();
          await remountThreeAfterTray();
        }
      } else if (pending3DRefreshAfterBg) {
        pending3DRefreshAfterBg = false;
        pushArrayCovers(crossedQueuePage);
        syncSticker(selected);
        syncPlayerBar();
        const pbImg = document.getElementById("pb-cover") as HTMLImageElement | null;
        await waitImageDecodeBounded(pbImg, 45);
        syncDetailProgress();
        syncDetailPlayButton();
        discoverHubRef?.refreshPlayingState();
        if (!songAudio.paused) startBarProgressLoop();
      } else {
        syncPlayerBar();
        const pbImg = document.getElementById("pb-cover") as HTMLImageElement | null;
        await waitImageDecodeBounded(pbImg, 45);
        if (!songAudio.paused) startBarProgressLoop();
      }
      if (mode === "detail") ensureDetailContentVisible(true);
      // 回到前台后，若托盘期间仅跑过轻量预加载，立即无缝补回完整前台预载
      if (backgroundPreloadLite && nowSong && !songAudio.paused) {
        backgroundPreloadLite = false;
        preloadedForPlayToken = -1;
        scheduleNextTrackPreload(nowSong.id, playToken);
      }
    })();
    // 修复致命 Promise 引用错位：必须比对 .finally() 返回的 wrapped 本体，否则第 2 次及以后休眠唤醒永久跳过！
    const wrapped = run.finally(() => {
      if (wakeInFlight === wrapped) wakeInFlight = null;
    });
    wakeInFlight = wrapped;
    return wrapped;
  };

  bridge.onPrepareRestore?.((token) => {
    desktopInBackground = false;
    void performBackgroundWake().finally(() => {
      bridge.notifyRestoreReady?.(token);
    });
  });

  bridge.onSystemResume?.(() => {
    if (desktopInBackground) return;
    if (scene?.isTraySuspended || hibernatedThreeForTray) {
      void performBackgroundWake();
      return;
    }
    if (scene && threeState === "on") {
      const health = scene.getWebglHealth();
      if (health.contextLost || scene.needsContextRemount) {
        const dead = scene;
        scene = undefined;
        try { dead.dispose(); } catch { /* ignore */ }
        threeState = "off";
        void remountThreeAfterTray();
      } else {
        scene.ensureFullSizeAndRender();
      }
    } else if (!scene && threeState === "off" && !isWallpaper) {
      void remountThreeAfterTray();
    }
  });

  bridge.onBackgroundModeChange?.((bg) => {
    const nextBg = Boolean(bg);
    if (nextBg === desktopInBackground) return;
    desktopInBackground = nextBg;
    if (desktopInBackground) {
      stopMainFrame();
      stopBarProgressLoop();
      syncQueueAutoHidePollingFn?.();
      syncQuickAutoHidePollingFn?.();
      pushDesktopLyricsAndTray(true);
      trayRestoreToken += 1;
      if (trayHibernateTimer !== undefined) {
        window.clearTimeout(trayHibernateTimer);
      }
      if (deepTrayHibernateTimer !== undefined) {
        window.clearTimeout(deepTrayHibernateTimer);
        deepTrayHibernateTimer = undefined;
      }
      // 阶段一（3s 轻休眠）：编码 180KB WebP 快照，释放全屏 FBO / MSAA / AO / 2048 阴影 / 4 万面特写精模 / 封面解码池 / 全部浮层与副卡座；
      // 阶段二（18s 深休眠）：彻底销毁 WebGL2 上下文与 PMREM 环境贴图以回收 GPU 进程 300MB+ 提交内存，唤醒时 0ms 显窗 + 平滑淡入重建 3D
      trayHibernateTimer = window.setTimeout(() => {
        trayHibernateTimer = undefined;
        if (!desktopInBackground) return;
        const doHibernate = async () => {
          traySnapshotQueueWindow = queueWindow;
          resetAudioPreloader();
          songAudio.releaseStandbyDeck();
          closeAllBarPopovers({ immediate: true });
          acousticPopover.close();
          if (commentDrawer.isOpen) commentDrawer.close();
          hibernateLocalVault();
          if (scene && threeState === "on") {
            playground?.stop();
            await scene.suspendForTray();
            if (!desktopInBackground) return;
            hibernatedThreeForTray = true;
          } else {
            clearAllCoverCaches();
          }
          if (!desktopInBackground) return;
          warmedCoverUrls.clear();
          immersiveLyrics.hibernate?.();
          discoverHubRef?.hibernate?.();
          releaseTideOverlayNow();
          shrinkSpectrumCanvases();
          const nowTs = Date.now();
          for (const [k, v] of resolvedAudioCache.entries()) {
            if (nowTs >= v.expiresAt) resolvedAudioCache.delete(k);
          }
          if (albumColorCache.size > 40) albumColorCache.clear();
          if (albumPaletteCache.size > 24) albumPaletteCache.clear();
          // 清理 Blink 内部图像/字体解码缓存并触发 V8 回收，释放渲染与 GPU 缓存
          (window as unknown as { __WALNUT_WINDOW__?: { purgeCaches?: () => void } }).__WALNUT_WINDOW__?.purgeCaches?.();
          const runGc = (window as unknown as { gc?: () => void }).gc;
          try {
            runGc?.();
          } catch {
            /* ignore */
          }
          window.setTimeout(() => {
            if (!desktopInBackground) return;
            (window as unknown as { __WALNUT_WINDOW__?: { purgeCaches?: () => void } }).__WALNUT_WINDOW__?.purgeCaches?.();
            try {
              runGc?.();
            } catch {
              /* ignore */
            }
          }, 350);
          // 阶段二（持续停在托盘满 18s）：彻底释放 GPU WebGL2 / PMREM / 几何体缓冲，把 GPU 进程提交内存压到极致
          if (deepTrayHibernateTimer !== undefined) window.clearTimeout(deepTrayHibernateTimer);
          deepTrayHibernateTimer = window.setTimeout(() => {
            deepTrayHibernateTimer = undefined;
            if (!desktopInBackground) return;
            if (scene && threeState === "on") {
              const dead = scene;
              scene = undefined;
              threeState = "off";
              hibernatedThreeForTray = true;
              try {
                const gl = dead.renderer.getContext();
                dead.dispose();
                gl.getExtension("WEBGL_lose_context")?.loseContext();
              } catch {
                try {
                  dead.dispose();
                } catch {
                  /* ignore */
                }
              }
              syncThreeButton();
            }
            (window as unknown as { __WALNUT_WINDOW__?: { purgeCaches?: () => void } }).__WALNUT_WINDOW__?.purgeCaches?.();
            try {
              runGc?.();
            } catch {
              /* ignore */
            }
            window.setTimeout(() => {
              if (!desktopInBackground) return;
              (window as unknown as { __WALNUT_WINDOW__?: { purgeCaches?: () => void } }).__WALNUT_WINDOW__?.purgeCaches?.();
              try {
                runGc?.();
              } catch {
                /* ignore */
              }
            }, 350);
          }, 15_000);
        };
        void doHibernate();
      }, 3000);
    } else {
      void performBackgroundWake();
    }
  });

  const dragStrip = document.createElement("div");
  dragStrip.className = "desktop-drag-strip";
  dragStrip.setAttribute("aria-hidden", "true");
  const isSecondaryTopDragTarget = (target: EventTarget | null): boolean => {
    const el = target instanceof HTMLElement ? target : null;
    if (!el) return false;
    if (el.closest("button, a, input, select, textarea, .imm-track-pill, .imm-actions, .dh-nav, .dh-top-right, .dh-platform-pill")) {
      return false;
    }
    return Boolean(el.closest(".imm-hud-drag-gap") || el.closest(".dh-topbar"));
  };
  const bindBreakoutDrag = (captureEl: HTMLElement, ev: PointerEvent) => {
    if (ev.button !== 0 || ev.detail >= 2) return;
    if (!document.body.classList.contains("is-win-maximized")) return;
    if (!bridge.startDrag || !bridge.endDrag) return;
    const pid = ev.pointerId;
    try {
      captureEl.setPointerCapture(pid);
    } catch {
      /* ignore */
    }
    bridge.startDrag();
    const stopDrag = () => {
      bridge.endDrag?.();
      try {
        captureEl.releasePointerCapture(pid);
      } catch {
        /* ignore */
      }
      window.removeEventListener("pointerup", stopDrag, true);
      window.removeEventListener("pointercancel", stopDrag, true);
      window.removeEventListener("blur", stopDrag);
    };
    window.addEventListener("pointerup", stopDrag, true);
    window.addEventListener("pointercancel", stopDrag, true);
    window.addEventListener("blur", stopDrag);
  };
  dragStrip.addEventListener("dblclick", () => void bridge.toggleMaximize());
  // 全屏/最大化态顶栏拖拽超过 6px 自动无缝破出为 26px 圆角窗口并按鼠标横向比例锚定跟手
  dragStrip.addEventListener("pointerdown", (ev) => bindBreakoutDrag(dragStrip, ev));
  // 沉浸顶栏中间空白带与歌单广场顶栏空白区同样支持双击最大化/还原与最大化破出拖窗
  document.addEventListener("dblclick", (ev) => {
    if (isSecondaryTopDragTarget(ev.target)) void bridge.toggleMaximize();
  });
  document.addEventListener("pointerdown", (ev) => {
    if (isSecondaryTopDragTarget(ev.target) && ev.target instanceof HTMLElement) {
      bindBreakoutDrag(ev.target, ev);
    }
  });

  const controls = document.createElement("div");
  controls.className = "desktop-win-controls";
  controls.setAttribute("role", "group");
  controls.setAttribute("aria-label", "窗口控制");
  controls.innerHTML =
    `<button type="button" class="dw-btn dw-min" title="最小化" aria-label="最小化">` +
      `<svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true"><path d="M2.2 6h7.6" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/></svg>` +
    `</button>` +
    `<button type="button" class="dw-btn dw-max" title="最大化" aria-label="最大化">` +
      `<svg class="dw-icon-max" viewBox="0 0 12 12" width="10.5" height="10.5" aria-hidden="true"><rect x="2.2" y="2.2" width="7.6" height="7.6" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>` +
      `<svg class="dw-icon-restore" viewBox="0 0 12 12" width="10.5" height="10.5" aria-hidden="true"><rect x="2" y="3.5" width="6.2" height="6.2" rx="1.3" fill="none" stroke="currentColor" stroke-width="1.25"/><path d="M4.1 3.5V2.9A1.2 1.2 0 0 1 5.3 1.7h3.8a1.2 1.2 0 0 1 1.2 1.2v3.8a1.2 1.2 0 0 1-1.2 1.2h-.6" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/></svg>` +
    `</button>` +
    `<button type="button" class="dw-btn dw-close" title="关闭" aria-label="关闭">` +
      `<svg viewBox="0 0 12 12" width="10.5" height="10.5" aria-hidden="true"><path d="M2.6 2.6l6.8 6.8M9.4 2.6l-6.8 6.8" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/></svg>` +
    `</button>`;

  const minBtn = controls.querySelector<HTMLButtonElement>(".dw-min")!;
  const maxBtn = controls.querySelector<HTMLButtonElement>(".dw-max")!;
  const closeBtn = controls.querySelector<HTMLButtonElement>(".dw-close")!;

  let cornerRepaintRaf = 0;
  let cornerResizeTimer: number | undefined;
  const refreshDesktopCornerClip = () => {
    if (document.body.classList.contains("is-win-maximized")) return;
    if (document.body.classList.contains("is-win-resizing")) return;
    if (document.body.classList.contains("imm-desktop-stage-full")) return;
    const viewportEl = document.getElementById("viewport");
    if (cornerRepaintRaf) cancelAnimationFrame(cornerRepaintRaf);
    // 同步轻推 body 与 #viewport 双层圆角合成缓存，彻底杜绝 WebGL2 DirectComposition 硬件覆盖层击穿露黑角
    document.body.style.clipPath = "inset(0 round 25.9px)";
    if (viewportEl) viewportEl.style.clipPath = "inset(0 round 25.9px)";
    cornerRepaintRaf = requestAnimationFrame(() => {
      cornerRepaintRaf = 0;
      document.body.style.clipPath = "";
      if (viewportEl) viewportEl.style.clipPath = "";
    });
  };
  requestDesktopCornerRefresh = refreshDesktopCornerClip;

  const applyMaxed = (maxed: boolean) => {
    document.body.classList.toggle("is-win-maximized", maxed);
    controls.classList.toggle("is-maximized", maxed);
    maxBtn.title = maxed ? "还原窗口" : "最大化";
    maxBtn.setAttribute("aria-label", maxed ? "还原窗口" : "最大化");
    if (!maxed) {
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
      refreshDesktopCornerClip();
    }
  };

  minBtn.addEventListener("click", () => void bridge.minimize());
  maxBtn.addEventListener("click", () => void bridge.toggleMaximize());
  closeBtn.addEventListener("click", () => void bridge.close());

  void bridge.isMaximized().then(applyMaxed).catch(() => {});
  bridge.onMaximizedChange?.(applyMaxed);
  bridge.onCornersRefresh?.(() => refreshDesktopCornerClip());
  bridge.onResizeCommit?.(() => commitFinalResizeInRaf(true));
  window.addEventListener(
    "resize",
    () => {
      if (document.body.classList.contains("is-win-resizing")) return;
      if (cornerResizeTimer !== undefined) window.clearTimeout(cornerResizeTimer);
      cornerResizeTimer = window.setTimeout(() => {
        cornerResizeTimer = undefined;
        refreshDesktopCornerClip();
      }, 90);
    },
    { passive: true },
  );

  // 透明 26px 大圆角无边框窗口的 8 向 144 FPS 流光预览框缩放（支持从普通态与全屏/最大化态无缝拖出，支持 Esc 取消，松手单次原子高清落位）
  if (bridge.startResize || (bridge.getBounds && (bridge.setBoundsFast || bridge.setBounds))) {
    const dirs = ["n", "s", "e", "w", "ne", "nw", "se", "sw"] as const;
    for (const dir of dirs) {
      const handle = document.createElement("div");
      handle.className = `desktop-resize-handle is-${dir}`;
      handle.setAttribute("aria-hidden", "true");
      handle.addEventListener("pointerenter", () => {
        bridge.prewarmResize?.();
      });
      handle.addEventListener("pointerdown", async (ev) => {
        if (ev.button !== 0) return;
        ev.preventDefault();
        const pid = ev.pointerId;
        try {
          handle.setPointerCapture(pid);
        } catch {
          /* ignore */
        }
        document.body.classList.add("is-win-resizing");

        if (bridge.startResize && bridge.endResize) {
          bridge.startResize(dir, Math.round(ev.screenX), Math.round(ev.screenY));
          let finished = false;
          let moveRaf = 0;
          let pendingX = Math.round(ev.screenX);
          let pendingY = Math.round(ev.screenY);
          const flushMove = () => {
            moveRaf = 0;
            if (finished) return;
            bridge.moveResize?.(pendingX, pendingY);
          };
          const onPointerMove = (mv: PointerEvent) => {
            if (finished) return;
            pendingX = Math.round(mv.screenX);
            pendingY = Math.round(mv.screenY);
            if (!moveRaf) moveRaf = requestAnimationFrame(flushMove);
          };
          const finishDrag = (cancelled: boolean) => {
            if (finished) return;
            finished = true;
            if (moveRaf) {
              cancelAnimationFrame(moveRaf);
              moveRaf = 0;
            }
            document.body.classList.remove("is-win-resizing");
            try {
              handle.releasePointerCapture(pid);
            } catch {
              /* ignore */
            }
            window.removeEventListener("pointermove", onPointerMove, true);
            window.removeEventListener("pointerup", onCommit, true);
            window.removeEventListener("pointercancel", onCancel, true);
            window.removeEventListener("blur", onCommit);
            window.removeEventListener("keydown", onKeyDown, true);
            if (!cancelled) bridge.moveResize?.(pendingX, pendingY);
            bridge.endResize?.(cancelled);
          };
          const onCommit = () => finishDrag(false);
          const onCancel = () => finishDrag(true);
          const onKeyDown = (ke: KeyboardEvent) => {
            if (ke.key === "Escape") {
              ke.preventDefault();
              ke.stopImmediatePropagation();
              finishDrag(true);
            }
          };
          window.addEventListener("pointermove", onPointerMove, true);
          window.addEventListener("pointerup", onCommit, true);
          window.addEventListener("pointercancel", onCancel, true);
          window.addEventListener("blur", onCommit);
          window.addEventListener("keydown", onKeyDown, true);
          return;
        }

        const startBounds = await bridge.getBounds!();
        if (!startBounds) {
          document.body.classList.remove("is-win-resizing");
          return;
        }
        const startX = ev.screenX;
        const startY = ev.screenY;
        let pendingBounds: DesktopBounds | null = null;
        let resizeRaf = 0;

        const commitBounds = () => {
          resizeRaf = 0;
          if (!pendingBounds) return;
          if (bridge.setBoundsFast) bridge.setBoundsFast(pendingBounds);
          else void bridge.setBounds!(pendingBounds);
          pendingBounds = null;
        };

        const onMove = (mv: PointerEvent) => {
          const dx = mv.screenX - startX;
          const dy = mv.screenY - startY;
          let { x, y, width, height } = startBounds;
          if (dir.includes("e")) width = Math.max(960, startBounds.width + dx);
          if (dir.includes("s")) height = Math.max(640, startBounds.height + dy);
          if (dir.includes("w")) {
            const nextW = Math.max(960, startBounds.width - dx);
            x = startBounds.x + (startBounds.width - nextW);
            width = nextW;
          }
          if (dir.includes("n")) {
            const nextH = Math.max(640, startBounds.height - dy);
            y = startBounds.y + (startBounds.height - nextH);
            height = nextH;
          }
          pendingBounds = { x, y, width, height };
          if (!resizeRaf) resizeRaf = requestAnimationFrame(commitBounds);
        };
        const onUp = () => {
          if (resizeRaf) {
            cancelAnimationFrame(resizeRaf);
            commitBounds();
          }
          document.body.classList.remove("is-win-resizing");
          try {
            handle.releasePointerCapture(pid);
          } catch {
            /* ignore */
          }
          window.removeEventListener("pointermove", onMove, true);
          window.removeEventListener("pointerup", onUp, true);
          window.removeEventListener("pointercancel", onUp, true);
          fit(true);
          refreshDesktopCornerClip();
        };
        window.addEventListener("pointermove", onMove, true);
        window.addEventListener("pointerup", onUp, true);
        window.addEventListener("pointercancel", onUp, true);
      });
      document.body.append(handle);
    }
  }

  // 3 秒无鼠标移动自动隐藏窗口控制栏与全局鼠标光标（悬停控制栏本身时保持显示，鼠标一动立即浮现）
  let idleTimer: number | undefined;
  let hoveringControls = false;
  const resetDesktopIdle = () => {
    document.body.classList.remove("desktop-idle");
    if (idleTimer !== undefined) window.clearTimeout(idleTimer);
    if (hoveringControls) return;
    idleTimer = window.setTimeout(() => {
      if (!hoveringControls) document.body.classList.add("desktop-idle");
    }, 3000);
  };
  controls.addEventListener("pointerenter", () => {
    hoveringControls = true;
    resetDesktopIdle();
  });
  controls.addEventListener("pointerleave", () => {
    hoveringControls = false;
    resetDesktopIdle();
  });
  window.addEventListener("pointermove", resetDesktopIdle, { passive: true });
  window.addEventListener("pointerdown", resetDesktopIdle, { passive: true });
  window.addEventListener("wheel", resetDesktopIdle, { passive: true });
  window.addEventListener("keydown", resetDesktopIdle, { passive: true });
  resetDesktopIdle();

  document.body.append(dragStrip, controls);
}
initDesktopWindowChrome();
const ARCHIVE_HINT: Record<"keyboard" | "gamepad", string> = {
  keyboard: `<kbd>←</kbd> <kbd>→</kbd> 切换分组 <span>／</span> <kbd>↑</kbd> <kbd>↓</kbd> 前后曲目 <span>／</span> <kbd>ENTER</kbd> 播放`,
  gamepad: `<kbd>LS</kbd> <kbd>DP</kbd> 切换列 / 前后档案 <span>／</span> <kbd>A</kbd> 读取`,
};
onInputDevice((device) => {
  const hint = document.querySelector(".archive-hint");
  if (hint) hint.innerHTML = ARCHIVE_HINT[device];
});
// Deterministic review controls: the running application, never a video surrogate.
Object.assign(window, {
  rhine: {
    // The review button supplies a real user activation. Preferences stay local to this preview.
    playBootPreview: async (music = false) => {
      if (!ready || !navigator.userActivation.isActive) return false;
      const request = ++audioPreviewRequest;
      audioPreview = true;
      audio.configure({ ...prefs, sound: true, music });
      const unlocked = await audio.unlock();
      if (request !== audioPreviewRequest) return false;
      if (!unlocked) {
        audioPreview = false;
        configureAudio();
        return false;
      }
      replayBoot(true);
      return true;
    },
    seek: (t: number) => {
      setMode("boot");
      bootStart = performance.now() / 1000 - t;
      lastStep = "";
    },
    archive: () => setMode("archive"),
    detail: () => openFile(),
    select: (i: number) => select(i),
    stats: () => ({
      ...scene?.getStats(),
      threeState,
      fps: Math.round(fps),
      mode,
      ready,
      startup: started ? "started" : (entry?.phase ?? "loading"),
      motion: { reduced: motionIsReduced(), preset: prefs.motionPreset },
      bootTime:
        mode === "boot"
          ? started
            ? (frozenTime ?? performance.now() / 1000 - bootStart) + 5
            : 6.76
          : null,
      selected: records[selected].id,
      saved: [...saved],
      audio: audio.stats(),
      wallpaper: isWallpaper ? wallpaperHost() : null,
    }),
  },
});
if (import.meta.hot) import.meta.hot.dispose(() => audio.dispose());

// 测试钩子：?q=关键词 —— 等用户进入系统（第一次按键/点击）后再打开检索并搜索
{
  const q = new URLSearchParams(location.search).get("q");
  if (q) {
    const fire = () => {
      window.setTimeout(() => {
        openModal("search");
        const input = document.getElementById("archive-search") as HTMLInputElement | null;
        if (input) input.value = q;
        searchQuery = q;
        void runSongSearch(q).then(() => { if (modal === "search") renderResults(); });
      }, 600);
      window.removeEventListener("keydown", fire);
      window.removeEventListener("pointerdown", fire);
    };
    window.addEventListener("keydown", fire, { once: true });
    window.addEventListener("pointerdown", fire, { once: true });
  }
}
// 
// ?daily=1：用当前登录态拉取"我的每日推荐"，写入 localStorage 并重载页面
if (new URLSearchParams(location.search).get("daily") === "1") {
  void (async () => {
    try {
      const songs = await fetchDailySongs();
      localStorage.setItem("dailySongs", JSON.stringify(songs));
      console.info("[daily] 已保存", songs.length, "首");
      const url = new URL(location.href);
      url.searchParams.delete("daily");
      location.replace(url.toString());
    } catch (error) {
      console.warn("[daily] 拉取失败", error);
    }
  })();
}

/* ---- 会话恢复：上次的队列 / 当前曲目 / 播放进度（参考 Mineradio 的 session 持久化） ---- */
type SavedSession = {
  source: QueueSource;
  tracks: Track[];
  cursor: number;
  slot: number;
  position: number;
  songId: string | null;
};
const SESSION_KEY = "rhine-session";
let pendingResume: { id: string; position: number } | null = null;
let sessionSaveTimer: number | undefined;

function saveSession(): void {
  try {
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        source: queueSource,
        tracks: queue,
        cursor: queueCursor,
        slot: selected,
        position: Number.isFinite(songAudio.currentTime) ? songAudio.currentTime : 0,
        songId: nowSong ? String(nowSong.id) : null,
      } satisfies SavedSession),
    );
  } catch {
    /* 存不下就算了，不影响播放 */
  }
}
let lastSessionSavedAt = 0;
function scheduleSessionSave(): void {
  // 后台托盘/休眠播放期禁止 4Hz timeupdate 反复序列化整条播放队列写 localStorage（切歌/暂停/退出时仍 100% 落盘）
  if (desktopInBackground || sessionSaveTimer !== undefined) return;
  sessionSaveTimer = window.setTimeout(() => {
    sessionSaveTimer = undefined;
    if (desktopInBackground) return;
    lastSessionSavedAt = performance.now();
    saveSession();
  }, 1500);
}
songAudio.addEventListener("timeupdate", scheduleSessionSave);
songAudio.addEventListener("pause", saveSession);
songAudio.addEventListener("ended", saveSession);
window.addEventListener("beforeunload", saveSession);
// 选歌/切队列不一定触发 timeupdate，前台定时兜底存一次；后台托盘态彻底静默不制造 V8 与存储 IPC 回涨
window.setInterval(() => {
  if (desktopInBackground) return;
  lastSessionSavedAt = performance.now();
  saveSession();
}, 5000);
let trialNotifiedTrackId: number | null = null;
songAudio.addEventListener("loadedmetadata", () => {
  // 全平台通用二次试听校验：原曲 >90s 但实际加载到的音频 <=65s，明确提示并立即回写 VIP 标与账号降权
  if (
    nowSong &&
    !isLocalTrackId(nowSong.id) &&
    trialNotifiedTrackId !== nowSong.id &&
    nowSong.duration > 90 &&
    Number.isFinite(songAudio.duration) &&
    songAudio.duration > 5 &&
    songAudio.duration <= 65
  ) {
    trialNotifiedTrackId = nowSong.id;
    const plat = platformOfTrackId(nowSong.id);
    activeLevelLabel = "试听";
    if (activeTrackQuality && activeTrackQuality.trackId === nowSong.id) {
      activeTrackQuality = { ...activeTrackQuality, trial: true, actualLabel: "试听" };
    }
    if (nowSong.fee !== 4) {
      markTrackFeeRuntime(nowSong.id, 1);
      if (plat === "qq" || plat === "kugou") {
        recheckAltAccountTierAsync(plat);
      }
      syncPlayerBar();
      notify(`「${nowSong.name}」需要 ${PLATFORM_META[plat].name} VIP，当前播放试听片段`);
    } else {
      syncPlayerBar();
      notify(`「${nowSong.name}」为数字付费专辑曲目，当前播放试听片段`);
    }
  }
  if (!pendingResume || String(nowSong?.id) !== pendingResume.id) return;
  const target = Math.min(pendingResume.position, songAudio.duration || pendingResume.position);
  if (target > 1) songAudio.currentTime = target;
  pendingResume = null;
});

/* ==================== 本地无损曲库前端引擎初始化 ==================== */
initLocalLibraryClient({
  onBeforeOpenVault: () => {
    clearDetailDiscoverTimers();
    detailReturnToDiscover = false;
    syncDetailBackButtonLabel();
    dismissOverlays("local");
    if (immersiveLyrics.isOpen) immersiveLyrics.close();
    toggleQuickPanel(false);
    toggleQueuePanel(false);
  },
  onVaultOpenChange: (open) => {
    updateSourceNav();
    if (!open && mode === "detail") syncDetailToActiveTrack();
  },
  onTickSound: () => audio.play("ui-tick"),
  onNotify: (msg) => notify(msg),
  getCurrentPlayingId: () => nowSong?.id ?? null,
  isCurrentlyPlaying: () => Boolean(nowSong && !songAudio.paused),
  getActiveLyricLine: () => {
    const snap = sampleActiveLyricSnapshot();
    return snap.lineIndex >= 0 ? snap.current || "" : "";
  },
  onTogglePlayPause: () => toggleSongPlay(),
  onPlayLocalTrack: (track, list) => {
    const idx = Math.max(0, list.findIndex((t) => t.id === track.id));
    setQueue(list, idx, "local");
    void playSong(track);
  },
  onLoadToWall: (tracks) => {
    if (!tracks.length) return;
    queueSource = "local";
    updateSourceNav();
    applySource("local", { tracks, playlistId: null });
    enqueueBackgroundLocalSmartMatch(tracks.slice(0, 12).map((t) => t.id));
    notify(`已铺上 3D 磁带墙 · ${tracks.length} 盘`);
  },
  onStateChanged: (st) => {
    const localTracks = st.tracks.map(localMetaToTrack);
    if (queueSource === "local") {
      if (localTracks.length) {
        const curId = nowSong?.id ?? queue[queueCursor]?.id;
        const nextIdx = Math.max(0, localTracks.findIndex((t) => t.id === curId));
        setQueue(localTracks, nextIdx, "local");
        const nextSlot = clampNumber(nextIdx - queueWindow, 0, Math.max(0, records.length - 1));
        if (mode === "detail") {
          selected = nextSlot;
          columnMemory[fileLocation(nextSlot).lane] = nextSlot;
          scene?.select(nextSlot);
          syncSticker(nextSlot);
          updateSelection();
          syncIdMirrors();
          renderDetail();
        } else {
          select(nextSlot, undefined, { play: false });
        }
        enqueueBackgroundLocalSmartMatch(localTracks.slice(0, 12).map((t) => t.id));
      } else {
        void switchSource("daily", false);
      }
    }
  },
  onTrackMetaUpdated: (meta, lines) => {
    const updatedCover = meta.coverUrl || undefined;
    if (updatedCover) covers.set(meta.id, updatedCover);
    else covers.delete(meta.id);
    for (const t of queue) {
      if (t.id === meta.id) {
        t.cover = updatedCover;
        if (meta.duration > 1) t.duration = meta.duration;
      }
    }
    if (nowSong && nowSong.id === meta.id) {
      nowSong.cover = updatedCover;
      if (meta.duration > 1) nowSong.duration = meta.duration;
    }
    if (lines !== undefined) {
      setCachedLyrics(meta.id, lines, true);
    }
    pushArrayCovers();
    renderQueuePanel(true);
    syncPlayerBar();
    syncMediaSession();
    if (nowSong?.id === meta.id || currentSongId() === meta.id) {
      syncImmersiveLyricsTrack(false);
      pushDesktopLyricsAndTray(true);
      if (mode === "detail" && activeTab === "lyrics" && currentSongId() === meta.id) {
        $("#tab-panel").innerHTML = lyricsMarkup(meta.id);
        bindDetailLyricClicks();
        activeLyricIndex = -1;
        syncDetailLyrics(true);
      }
    }
  },
});
// 兼容首次从状态恢复：确保本地曲库缓存可用
void getLocalLibraryStateCache;
void closeLocalVault;
void closeLocalRematchModal;
void isLocalLibrarySupported;
void refreshLocalLibraryState;

// 启动时若有"我的每日推荐"缓存，把它作为播放队列（矩阵按 40 格窗口铺开）
{
  let restored = false;
  try {
    const rawSession = prefs.resumeOnLaunch ? localStorage.getItem(SESSION_KEY) : null;
    if (rawSession) {
      const saved = JSON.parse(rawSession) as SavedSession;
      if (Array.isArray(saved.tracks) && saved.tracks.length) {
        const cursor = Math.min(Math.max(0, saved.cursor), saved.tracks.length - 1);
        setQueue(saved.tracks, cursor, saved.source ?? "daily");
        const slot = Number.isFinite(saved.slot) ? saved.slot : cursor;
        // 开机流程会自己 select 一次，这里把恢复的格子交给它，避免中途再跳一下
        (window as unknown as { __resumeSlot?: number }).__resumeSlot = slot;
        select(slot);
        if (saved.position > 1) {
          pendingResume = { id: saved.songId ?? String(saved.tracks[cursor]?.id ?? ""), position: saved.position };
        }
        restored = true;
      }
    }
  } catch (error) {
    console.warn("[session] 恢复失败", error);
  }
  if (restored) console.info("[session] 已恢复上次队列与进度");
  const raw = restored ? null : localStorage.getItem("dailySongs");
  if (raw) {
    try {
      const songs = JSON.parse(raw) as Track[];
      if (Array.isArray(songs) && songs.length) {
        setQueue(songs, 0, "daily");
        console.info("[daily] 队列已载入", songs.length, "首");
      }
    } catch (error) {
      console.warn("[daily] 缓存解析失败", error);
    }
  }
}

void initSourceMods().then(() => loadDefaultPlaylist());
