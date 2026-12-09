/**
 * SOUND ATLAS · 声景志 — 全屏破格非对称 2D 音乐探索舞台
 * - 左 42% 常驻无框黑胶试听展台 + 原位完整曲目清单（零二级弹窗）
 * - 右 58% 反规矩排印流：微倾黑胶雷达堆 / 旋转红心种子胶囊 / 无框画报拼贴 / 72px 巨型轮廓数字榜带 / 风格文字墙
 */
import "./discover-hub.css";
import {
  currentUserId,
  fetchCuratedPlaylists,
  fetchDailySongs,
  fetchGuessYouLike,
  fetchPlaylistTracks,
  fetchRadarPlaylists,
  fetchSimilarSongs,
  fetchToplistsDetail,
  fetchUserPlaylists,
  type DiscoverChart,
  type DiscoverPlaylist,
  type Track,
  type UserPlaylist,
} from "./player";
import { isPlatformModEnabled } from "./source-mods";
import {
  PLATFORM_META,
  fetchPlatformCollectionTracks,
  fetchPlatformDailyTracks,
  fetchPlatformGuessPool,
  fetchPlatformRadarPlaylists,
  fetchPlatformRecommendPlaylists,
  fetchPlatformSimilarSongs,
  fetchPlatformToplists,
  getCachedPlaylistCover,
  kugouFetchCloudPlaylistTracks,
  kugouFetchPlaylistFirstCover,
  kugouFetchUserPlaylists,
  platformOfTrackId,
  qqFetchUserPlaylists,
  saveCachedPlaylistCover,
  spotifyFetchUserPlaylists,
  type MusicPlatform,
} from "./providers";

export interface DiscoverPlaylistContext {
  platform: MusicPlatform;
  id: string;
  numericId?: number;
  listid?: string;
  dirid?: number;
  name: string;
  owned: boolean;
  isLikedList?: boolean;
}

export interface DiscoverHubCallbacks {
  getPrimaryPlatform?: () => MusicPlatform;
  isPlatformLoggedIn?: (plat: MusicPlatform) => boolean;
  getNeteaseUserPlaylists?: (force?: boolean) => Promise<UserPlaylist[]>;
  onOpenLogin?: (plat: MusicPlatform) => void;
  getSavedSeeds: () => Track[];
  getCurrentTrackId: () => number | null;
  isPlaying: () => boolean;
  isTrackLiked: (id: number) => boolean;
  renderVipBadge?: (track: Track) => string;
  isTrackVisible?: (track: Track) => boolean;
  onPlayTrack: (track: Track, list: Track[], sourceLabel: string, ctx?: DiscoverPlaylistContext | null) => void;
  onPlayAll: (tracks: Track[], sourceLabel: string, playlistId?: number, ctx?: DiscoverPlaylistContext | null) => void;
  onLoadToWall: (tracks: Track[], sourceLabel: string, playlistId?: number, ctx?: DiscoverPlaylistContext | null) => void;
  onToggleLike: (track: Track) => void;
  onRemoveFromPlaylist?: (track: Track, ctx: DiscoverPlaylistContext) => Promise<boolean>;
  onOpenComments?: (track: Track) => void;
  onTrackContextMenu?: (ev: MouseEvent, track: Track, ctx?: DiscoverPlaylistContext | null) => void;
  onQueueNext?: (track: Track) => void;
  onPlayTick?: () => void;
  onNotify?: (msg: string) => void;
  onExtractAccent?: (coverUrl: string) => Promise<[number, number, number] | null>;
  onHydrateRowAccents?: (container: ParentNode | null) => void;
  onStateChange?: (open: boolean, silent?: boolean) => void;
}

export interface DiscoverHubController {
  readonly isOpen: boolean;
  open(opts?: { silent?: boolean; fromDetail?: boolean }): void;
  close(opts?: { silent?: boolean; transition?: "default" | "dive" }): void;
  toggle(): void;
  prewarmLayer(): void;
  hibernate(): void;
  prefetch(force?: boolean): void;
  refreshUserPlaylists(force?: boolean): void;
  refreshPlayingState(): void;
  prunePlaylistTrack(trackId: number, ctx?: DiscoverPlaylistContext | null): void;
  dispose(): void;
}

type HubPlaylist = DiscoverPlaylist & {
  rawId?: string;
  listid?: string;
  dirid?: number;
  owned?: boolean;
  isLikedList?: boolean;
  platform?: MusicPlatform;
  isUserPlaylist?: boolean;
};
type HubChart = DiscoverChart & { rawId?: string; platform?: MusicPlatform };

type ActiveDeck = {
  id: string;
  playlistId?: number;
  rawId?: string;
  listid?: string;
  dirid?: number;
  owned?: boolean;
  isLikedList?: boolean;
  isUserPlaylist?: boolean;
  kind?: "playlist" | "toplist";
  platform?: MusicPlatform;
  tag: string;
  title: string;
  desc: string;
  cover?: string;
  tracks: Track[];
  loading: boolean;
};

type EchoTrack = Track & { reason: string };

const VINYL_SVG = `<svg viewBox="0 0 200 200" aria-hidden="true">
  <defs>
    <radialGradient id="dh-v-sheen" cx="35%" cy="28%" r="72%">
      <stop offset="0%" stop-color="#4e5c6b"/>
      <stop offset="28%" stop-color="#222c37"/>
      <stop offset="68%" stop-color="#121820"/>
      <stop offset="100%" stop-color="#2a3644"/>
    </radialGradient>
    <linearGradient id="dh-v-glint" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="rgba(235,244,255,0.26)"/>
      <stop offset="32%" stop-color="rgba(235,244,255,0.02)"/>
      <stop offset="68%" stop-color="rgba(235,244,255,0.02)"/>
      <stop offset="100%" stop-color="rgba(235,244,255,0.22)"/>
    </linearGradient>
  </defs>
  <circle cx="100" cy="100" r="98" fill="url(#dh-v-sheen)" stroke="rgba(218,234,250,0.34)" stroke-width="1.6"/>
  <circle cx="100" cy="100" r="96" fill="url(#dh-v-glint)"/>
  <circle cx="100" cy="100" r="85" fill="none" stroke="rgba(225,238,252,0.14)" stroke-width="1"/>
  <circle cx="100" cy="100" r="73" fill="none" stroke="rgba(225,238,252,0.12)" stroke-width="1"/>
  <circle cx="100" cy="100" r="61" fill="none" stroke="rgba(225,238,252,0.14)" stroke-width="1"/>
  <circle cx="100" cy="100" r="49" fill="none" stroke="rgba(225,238,252,0.15)" stroke-width="1"/>
  <circle cx="100" cy="100" r="33" fill="#e0b97f"/>
  <circle cx="100" cy="100" r="27" fill="none" stroke="rgba(16,22,30,0.38)" stroke-width="1"/>
  <circle cx="100" cy="100" r="6" fill="#0b121b"/>
</svg>`;

function esc(s: string | undefined | null): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtDur(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return "--:--";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function fmtPlayCount(n?: number): string {
  if (!n || n <= 0) return "";
  if (n >= 1e8) return `${(n / 1e8).toFixed(1)} 亿播放`;
  if (n >= 1e4) return `${(n / 1e4).toFixed(1)} 万播放`;
  return `${n} 播放`;
}

/** 歌单广场全板块统一缩略图尺寸表（预载与渲染 100% URL 像素级对齐，杜绝 CDN 缓存未命中） */
export const DISCOVER_COVER_SIZES = {
  stageHero: 500,
  stageTrack: 160,
  zineHero: 680,
  zineWide: 600,
  zinePolaroid: 480,
  zineTall: 520,
  zineStrip: 280,
  zineFilm: 520,
  radar: 400,
  mine: 360,
  seed: 80,
  echo: 160,
  chartFlagship: 320,
  chartTypo: 96,
} as const;

const COVER_SIZES = DISCOVER_COVER_SIZES;

function thumb(url?: string, size = 300): string {
  if (!url) return "";
  const clean = url.replace(/^http:\/\//i, "https://");
  if (/music\.12[67]\.net/i.test(clean) && !/[?&]param=/i.test(clean)) {
    return `${clean}${clean.includes("?") ? "&" : "?"}param=${size}y${size}`;
  }
  return clean;
}

function timeEditionHeader(): { code: string; mood: string; stampPeriod: string; stampDate: string; stampGlyph: string } {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const stampDate = `${months[d.getMonth()]} ${dd}`;
  const h = d.getHours();
  if (h < 6) {
    return { code: `ISSUE NO.${mm}${dd}`, mood: "LATE NIGHT FREQUENCY · 深夜频率", stampPeriod: "LATE NIGHT", stampDate, stampGlyph: "☾" };
  }
  if (h < 11) {
    return { code: `ISSUE NO.${mm}${dd}`, mood: "MORNING TAPE · 晨间磁带", stampPeriod: "MORNING TAPE", stampDate, stampGlyph: "☀" };
  }
  if (h < 17) {
    return { code: `ISSUE NO.${mm}${dd}`, mood: "AFTERNOON DRIFT · 午后漫游", stampPeriod: "AFTERNOON DRIFT", stampDate, stampGlyph: "◐" };
  }
  if (h < 21) {
    return { code: `ISSUE NO.${mm}${dd}`, mood: "GOLDEN HOUR · 落日声景", stampPeriod: "GOLDEN HOUR", stampDate, stampGlyph: "✧" };
  }
  return { code: `ISSUE NO.${mm}${dd}`, mood: "NIGHT ARCHIVE · 夜间档案", stampPeriod: "NIGHT ARCHIVE", stampDate, stampGlyph: "☾" };
}

const LINER_NOTES: string[] = [
  "把此刻的空气，压进 33⅓ 转的温热纹路里。",
  "一段好旋律，能让静止的房间泛起微光。",
  "唱针落下的三秒空白，是给情绪预留的呼吸。",
  "有些声音不必记住名字，听见就会回到某个夜晚。",
  "把喧嚣留在门外，这一面磁带只属于你自己。",
  "缓慢旋转的不是唱片，是今天悄悄松弛下来的时间。",
  "在失真的边缘里，藏着比高清更温柔的质感。",
  "偶尔不需要算法懂你，只需要一首刚好接住心事的歌。",
  "窗外车流如潮，耳机里是一座恒温的木质档案室。",
  "等副歌响起的那一秒，所有未完成的事都可以先放一放。",
];

function fmtTotalRuntime(tracks: Track[]): string {
  const totalSec = tracks.reduce((sum, t) => sum + (Number.isFinite(t.duration) && t.duration > 0 ? t.duration : 0), 0);
  if (totalSec <= 0) return "--:--";
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = Math.floor(totalSec % 60);
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function createDiscoverHub(cb: DiscoverHubCallbacks): DiscoverHubController {
  const root = document.createElement("section");
  root.id = "discover-hub";
  root.className = "discover-hub";
  root.setAttribute("aria-label", "歌单广场 · SOUND ATLAS");
  root.hidden = true;

  const edition = timeEditionHeader();
  root.innerHTML =
    `<div class="dh-tide-backdrop" id="dh-tide-backdrop" aria-hidden="true"><div class="dh-tide-backdrop-sheet" id="dh-tide-backdrop-sheet"></div></div>` +
    `<div class="dh-ambient" aria-hidden="true"><div class="dh-ambient-layer" id="dh-ambient-base"></div><div class="dh-ambient-layer is-top" id="dh-ambient-top"></div></div>` +
    `<div class="dh-watermark" id="dh-watermark" aria-hidden="true">SOUND ATLAS</div>` +
    `<aside class="dh-stage" id="dh-stage">` +
      `<div class="dh-stage-topbar">` +
        `<button type="button" class="dh-back-btn" id="dh-close" aria-label="返回 3D 磁带矩阵" title="返回 3D 磁带矩阵 (ESC)">` +
          `<svg class="dh-back-ico" viewBox="0 0 16 16" width="14" height="14" fill="none" aria-hidden="true"><path d="M9.75 3.5L5.25 8l4.5 4.5" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/></svg>` +
          `<span>返回</span>` +
        `</button>` +
      `</div>` +
      `<div class="dh-vinyl-hero">` +
        `<div class="dh-sleeve-wrap" id="dh-sleeve-wrap" title="播放整张专辑">` +
          `<div class="dh-vinyl-disc" aria-hidden="true">${VINYL_SVG}</div>` +
          `<div class="dh-sleeve"><img id="dh-stage-cover" alt="" /></div>` +
        `</div>` +
        `<div class="dh-stage-meta">` +
          `<span class="dh-stage-tag" id="dh-stage-tag">PLAYLIST</span>` +
          `<h2 class="dh-stage-title" id="dh-stage-title">正在载入…</h2>` +
          `<p class="dh-stage-desc" id="dh-stage-desc" hidden></p>` +
          `<div class="dh-stage-actions">` +
            `<button type="button" class="dh-btn-primary" id="dh-play-all">▶ 整张开播</button>` +
          `</div>` +
        `</div>` +
      `</div>` +
      `<div class="dh-stage-list-head">` +
        `<span class="dh-stage-count" id="dh-stage-count">00 TRACKS</span>` +
        `<label class="dh-filter-field">` +
          `<span class="dh-filter-icon" aria-hidden="true">⌕</span>` +
          `<input type="search" class="dh-stage-filter" id="dh-stage-filter" placeholder="筛选本单曲目…" aria-label="筛选本单曲目" />` +
          `<span class="dh-filter-glow" aria-hidden="true"></span>` +
        `</label>` +
      `</div>` +
      `<div class="dh-stage-tracks-wrap">` +
        `<div class="dh-stage-tracks" id="dh-stage-tracks"></div>` +
        `<div class="dh-stage-tracks-veil" aria-hidden="true"></div>` +
      `</div>` +
      `<footer class="dh-stage-footer" aria-label="黑胶档案铭牌">` +
        `<div class="dh-liner-notes">` +
          `<div class="dh-liner-meta">` +
            `<span class="dh-liner-led" aria-hidden="true"></span>` +
            `<span>33⅓ RPM · STEREO</span>` +
            `<i aria-hidden="true">·</i>` +
            `<span id="dh-liner-runtime">TOTAL --:--</span>` +
            `<i aria-hidden="true">·</i>` +
            `<span id="dh-liner-cat">CAT. ${edition.code.replace("ISSUE NO.", "WA-")}</span>` +
          `</div>` +
          `<button type="button" class="dh-liner-quote" id="dh-liner-quote" title="点击切换一句黑胶内页情绪笺">${esc(LINER_NOTES[new Date().getHours() % LINER_NOTES.length])}</button>` +
        `</div>` +
      `</footer>` +
    `</aside>` +
    `<main class="dh-wall">` +
      `<header class="dh-topbar">` +
        `<div class="dh-issue">` +
          `<div class="dh-issue-row">` +
            `<span class="dh-issue-code">${edition.code}</span>` +
            `<span class="dh-platform-pill" id="dh-platform-pill"><i aria-hidden="true"></i><span>网易云</span></span>` +
            `<span class="dh-issue-sep" aria-hidden="true">·</span>` +
            `<span class="dh-issue-mood">${edition.mood}</span>` +
          `</div>` +
        `</div>` +
        `<nav class="dh-nav" id="dh-nav" aria-label="歌单广场频道">` +
          `<span class="dh-nav-slider" id="dh-nav-slider" aria-hidden="true"></span>` +
          `<button type="button" class="dh-nav-btn" data-dh-jump="dh-sec-zine" aria-current="true">精选志</button>` +
          `<button type="button" class="dh-nav-btn" data-dh-jump="dh-sec-radar">雷达</button>` +
          `<button type="button" class="dh-nav-btn" data-dh-jump="dh-sec-mine">我的歌单</button>` +
          `<button type="button" class="dh-nav-btn" data-dh-jump="dh-sec-echo">因你喜欢</button>` +
          `<button type="button" class="dh-nav-btn" data-dh-jump="dh-sec-charts">排行榜</button>` +
        `</nav>` +
        `<div class="dh-top-right">` +
          `<button type="button" class="dh-blindbox-btn" id="dh-blindbox" title="随机盲抽一首雷达或相似宝藏曲目立即起播">✦ 盲盒试听</button>` +
        `</div>` +
      `</header>` +
      `<div class="dh-wall-scroll" id="dh-wall-scroll">` +
        `<section class="dh-section" id="dh-sec-zine">` +
          `<div class="dh-sec-head">` +
            `<div class="dh-sec-title-wrap"><h3 class="dh-sec-title">精选画报歌单</h3></div>` +
            `<button type="button" class="dh-sec-action" id="dh-refresh-all">↻ 刷新全馆</button>` +
          `</div>` +
          `<div class="dh-zine-grid" id="dh-zine-grid"><div class="dh-empty">正在载入…</div></div>` +
        `</section>` +
        `<section class="dh-section" id="dh-sec-radar">` +
          `<div class="dh-sec-head">` +
            `<div class="dh-sec-title-wrap"><h3 class="dh-sec-title">雷达唱片架</h3></div>` +
          `</div>` +
          `<div class="dh-radar-shelf" id="dh-radar-shelf"><div class="dh-empty">正在载入…</div></div>` +
        `</section>` +
        `<section class="dh-section" id="dh-sec-mine">` +
          `<div class="dh-sec-head">` +
            `<div class="dh-sec-title-wrap"><h3 class="dh-sec-title">我的歌单</h3></div>` +
            `<div class="dh-sec-controls">` +
              `<div class="dh-mine-filters" id="dh-mine-filters" hidden></div>` +
              `<button type="button" class="dh-sec-action" id="dh-mine-refresh">↻ 刷新</button>` +
            `</div>` +
          `</div>` +
          `<div class="dh-mine-grid" id="dh-mine-grid"><div class="dh-empty">正在载入…</div></div>` +
        `</section>` +
        `<section class="dh-section" id="dh-sec-echo">` +
          `<div class="dh-sec-head">` +
            `<div class="dh-sec-title-wrap"><h3 class="dh-sec-title">因你喜欢</h3></div>` +
            `<button type="button" class="dh-sec-action" id="dh-echo-shuffle">↻ 换一批</button>` +
          `</div>` +
          `<div class="dh-seed-strip" id="dh-seed-strip"></div>` +
          `<div class="dh-echo-grid" id="dh-echo-grid"><div class="dh-empty">正在载入…</div></div>` +
        `</section>` +
        `<section class="dh-section" id="dh-sec-charts">` +
          `<div class="dh-sec-head">` +
            `<div class="dh-sec-title-wrap"><h3 class="dh-sec-title">官方排行榜单</h3></div>` +
          `</div>` +
          `<div class="dh-chart-ribbons" id="dh-chart-ribbons"><div class="dh-empty">正在载入…</div></div>` +
          `<div class="dh-typo-label">全球与风格分榜</div>` +
          `<div class="dh-typo-wall" id="dh-typo-wall"></div>` +
        `</section>` +
      `</div>` +
    `</main>`;

  document.body.appendChild(root);

  const stageEl = root.querySelector<HTMLElement>("#dh-stage")!;
  const watermarkEl = root.querySelector<HTMLElement>("#dh-watermark")!;
  const stageCoverEl = root.querySelector<HTMLImageElement>("#dh-stage-cover")!;
  const stageTagEl = root.querySelector<HTMLElement>("#dh-stage-tag")!;
  const stageTitleEl = root.querySelector<HTMLElement>("#dh-stage-title")!;
  const stageDescEl = root.querySelector<HTMLElement>("#dh-stage-desc")!;
  const stageCountEl = root.querySelector<HTMLElement>("#dh-stage-count")!;
  const stageFilterEl = root.querySelector<HTMLInputElement>("#dh-stage-filter")!;
  const stageTracksEl = root.querySelector<HTMLElement>("#dh-stage-tracks")!;
  const linerRuntimeEl = root.querySelector<HTMLElement>("#dh-liner-runtime")!;
  const linerCatEl = root.querySelector<HTMLElement>("#dh-liner-cat")!;
  const linerQuoteEl = root.querySelector<HTMLButtonElement>("#dh-liner-quote")!;
  const platformPillEl = root.querySelector<HTMLElement>("#dh-platform-pill")!;
  let linerIdx = new Date().getHours() % LINER_NOTES.length;
  let quoteSwapTimer: number | undefined;
  let deckSwapTimer: number | undefined;
  let inFlightLoad: Promise<void> | null = null;
  let loadedPlatform: MusicPlatform | null = null;
  const wallScrollEl = root.querySelector<HTMLElement>("#dh-wall-scroll")!;
  const navSliderEl = root.querySelector<HTMLElement>("#dh-nav-slider")!;
  const mineFiltersEl = root.querySelector<HTMLElement>("#dh-mine-filters")!;
  const mineGridEl = root.querySelector<HTMLElement>("#dh-mine-grid")!;
  const radarShelfEl = root.querySelector<HTMLElement>("#dh-radar-shelf")!;
  const seedStripEl = root.querySelector<HTMLElement>("#dh-seed-strip")!;
  const echoGridEl = root.querySelector<HTMLElement>("#dh-echo-grid")!;
  const zineGridEl = root.querySelector<HTMLElement>("#dh-zine-grid")!;
  const chartRibbonsEl = root.querySelector<HTMLElement>("#dh-chart-ribbons")!;
  const typoWallEl = root.querySelector<HTMLElement>("#dh-typo-wall")!;

  let openState = false;
  let loadedOnce = false;
  let closeTimer: number | undefined;
  let openRaf1: number | undefined;
  let openRaf2: number | undefined;
  let transitionEndTimer: number | undefined;
  let prewarmClearTimer: number | undefined;
  let openingTransitionActive = false;
  let pendingTransitionRender = false;
  let lastStageRenderSig = "";
  let lastEchoRenderSig = "";
  let deckReqToken = 0;
  let echoReqToken = 0;
  let myPlaylistsReqToken = 0;
  let accentToken = 0;
  let userSelectedDeck = false;
  let myPlaylistsFilter: "all" | "created" | "subscribed" = "all";

  let myPlaylists: HubPlaylist[] = [];
  let myPlaylistsLoaded = false;
  let myPlaylistsExpanded = false;
  let radars: HubPlaylist[] = [];
  let curated: HubPlaylist[] = [];
  let charts: HubChart[] = [];
  let seeds: Track[] = [];
  let activeSeedId: number | "all" = "all";
  let echoTracks: EchoTrack[] = [];
  const playlistTracksCache = new Map<string, Track[]>();
  const simiCache = new Map<string, Track[]>();

  const currentPlatform = (): MusicPlatform => cb.getPrimaryPlatform?.() ?? "netease";

  const syncPlatformPill = (plat: MusicPlatform) => {
    const meta = PLATFORM_META[plat];
    platformPillEl.style.setProperty("--dh-plat-color", meta.accentHex);
    const label = platformPillEl.querySelector("span");
    if (label) label.textContent = meta.name;
  };
  syncPlatformPill(currentPlatform());

  let activeDeck: ActiveDeck = {
    id: "",
    tag: "RADAR",
    title: "SOUND ATLAS",
    desc: "",
    tracks: [],
    loading: false,
  };

  const ambientBaseEl = root.querySelector<HTMLElement>("#dh-ambient-base")!;
  const ambientTopEl = root.querySelector<HTMLElement>("#dh-ambient-top")!;
  let ambientFadeTimer: number | undefined;
  let prewarmFetchTimer: number | undefined;
  let currentAmbientColor = "rgb(255, 255, 255)";
  let pendingAmbientColor: string | null = null;
  type PendingRenderKey = "stage" | "echo" | "mine" | "radars" | "seeds" | "zine" | "charts" | "warm";
  const pendingRenderKeys = new Set<PendingRenderKey>();

  const commitAmbientColor = (color: string) => {
    if (color === currentAmbientColor) return;
    if (openingTransitionActive) {
      pendingAmbientColor = color;
      return;
    }
    pendingAmbientColor = null;
    if (ambientFadeTimer !== undefined) {
      window.clearTimeout(ambientFadeTimer);
      ambientFadeTimer = undefined;
    }
    ambientTopEl.style.transition = "none";
    ambientTopEl.style.opacity = "0";
    ambientTopEl.style.setProperty("--dh-layer-color", color);
    requestAnimationFrame(() => {
      if (openingTransitionActive) {
        pendingAmbientColor = color;
        return;
      }
      ambientTopEl.style.transition = "";
      ambientTopEl.style.opacity = "1";
      ambientFadeTimer = window.setTimeout(() => {
        ambientFadeTimer = undefined;
        currentAmbientColor = color;
        ambientBaseEl.style.setProperty("--dh-layer-color", color);
        ambientTopEl.style.transition = "none";
        ambientTopEl.style.opacity = "0";
      }, 500);
    });
  };

  function applyStageAccent(coverUrl?: string) {
    const req = ++accentToken;
    if (!coverUrl || !cb.onExtractAccent) {
      commitAmbientColor("rgb(255, 255, 255)");
      return;
    }
    void cb.onExtractAccent(coverUrl).then((rgb) => {
      if (req !== accentToken || !rgb) return;
      commitAmbientColor(`rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`);
    });
  }

  function renderStageTracks() {
    if (openingTransitionActive) {
      pendingRenderKeys.add("stage");
      return;
    }
    const q = stageFilterEl.value.trim().toLowerCase();
    const curId = cb.getCurrentTrackId();
    const playingNow = cb.isPlaying();
    const deckHasPlaying = Boolean(curId && activeDeck.tracks.some((t) => t.id === curId) && playingNow);
    stageEl.classList.toggle("is-deck-playing", deckHasPlaying);

    if (activeDeck.loading) {
      lastStageRenderSig = "";
      stageCountEl.textContent = "LOADING…";
      stageTracksEl.innerHTML = `<div class="dh-empty">正在拉取唱片曲目清单…</div>`;
      return;
    }

    const visibleBase = cb.isTrackVisible
      ? activeDeck.tracks.filter((t) => cb.isTrackVisible!(t))
      : activeDeck.tracks;
    const filtered = q
      ? visibleBase.filter(
          (t) =>
            t.name.toLowerCase().includes(q) ||
            t.artist.toLowerCase().includes(q) ||
            (t.album || "").toLowerCase().includes(q),
        )
      : visibleBase;

    stageCountEl.textContent = `${String(filtered.length).padStart(2, "0")} / ${String(activeDeck.tracks.length).padStart(2, "0")} TRACKS`;
    linerRuntimeEl.textContent = `TOTAL ${fmtTotalRuntime(visibleBase)}`;
    if (activeDeck.playlistId) {
      linerCatEl.textContent = `CAT. WA-${String(activeDeck.playlistId).slice(-4)}`;
    } else {
      linerCatEl.textContent = `CAT. ${edition.code.replace("ISSUE NO.", "WA-")}`;
    }
    if (!filtered.length) {
      lastStageRenderSig = "";
      const hiddenAllVip = !q && activeDeck.tracks.length > 0 && visibleBase.length === 0;
      stageTracksEl.innerHTML = `<div class="dh-empty">${q ? "未匹配到相关曲目" : hiddenAllVip ? "当前清单全为 VIP/付费曲目（已在设置中隐藏）" : "暂无曲目数据"}</div>`;
      return;
    }

    const canRemove = Boolean(activeDeck.owned && activeDeck.isUserPlaylist && cb.onRemoveFromPlaylist);
    const stageSig = `${activeDeck.id}|${q}|${canRemove ? 1 : 0}|${filtered.map((t) => `${t.id}:${t.fee ?? 0}:${t.cover ?? ""}`).join(",")}`;
    // 列表结构未变时仅 O(1) 原地同步播放态与红心态，杜绝点开广场首帧整块 innerHTML 重建卡顿
    if (stageSig === lastStageRenderSig && stageTracksEl.childElementCount === filtered.length) {
      stageTracksEl.querySelectorAll<HTMLElement>(".dh-track-row[data-deck-track]").forEach((row) => {
        const id = Number(row.dataset.deckTrack);
        row.classList.toggle("is-playing", id === curId);
        const likeBtn = row.querySelector<HTMLButtonElement>("[data-dh-like]");
        if (likeBtn) {
          const liked = cb.isTrackLiked(id);
          likeBtn.classList.toggle("is-liked", liked);
          likeBtn.textContent = liked ? "♥" : "♡";
          likeBtn.title = liked ? "取消收藏" : "红心收藏";
        }
      });
      return;
    }
    lastStageRenderSig = stageSig;

    stageTracksEl.innerHTML = filtered
      .map((t, idx) => {
        const isPlay = t.id === curId;
        const liked = cb.isTrackLiked(t.id);
        const art = thumb(t.cover, COVER_SIZES.stageTrack);
        const vipHtml = cb.renderVipBadge
          ? cb.renderVipBadge(t)
          : t.fee === 1
            ? `<span class="vip-tag vip-tag--pill">VIP</span>`
            : t.fee === 4
              ? `<span class="vip-tag vip-tag--pill">付费</span>`
              : "";
        return (
          `<div class="dh-track-row${isPlay ? " is-playing" : ""}${canRemove ? " has-remove" : ""}" data-deck-track="${t.id}"${art ? ` data-accent-cover="${esc(art)}"` : ""}>` +
            `<span class="dh-track-num">${String(idx + 1).padStart(2, "0")}</span>` +
            `<span class="dh-track-art">${art ? `<img src="${esc(art)}" alt="" loading="${idx < 8 ? "eager" : "lazy"}" decoding="async" />` : ""}</span>` +
            `<span class="dh-track-info">` +
              `<span class="dh-track-name">${esc(t.name)}${vipHtml}</span>` +
              `<span class="dh-track-sub">${esc(t.artist || "未知歌手")}${t.album ? ` · ${esc(t.album)}` : ""}</span>` +
            `</span>` +
            `<span class="dh-track-ops">` +
              `<button type="button" class="dh-mini-op${liked ? " is-liked" : ""}" data-dh-like="${t.id}" title="${liked ? "取消收藏" : "红心收藏"}">${liked ? "♥" : "♡"}</button>` +
              (canRemove
                ? `<button type="button" class="dh-mini-op is-remove" data-dh-remove="${t.id}" title="${activeDeck.isLikedList ? "移出我喜欢的音乐" : "从歌单移出（同步云端）"}" aria-label="从歌单移出">×</button>`
                : "") +
              `<span class="dh-track-dur">${fmtDur(t.duration)}</span>` +
            `</span>` +
          `</div>`
        );
      })
      .join("");
    cb.onHydrateRowAccents?.(stageTracksEl);
  }

  function renderStageHeader() {
    stageTagEl.textContent = activeDeck.tag;
    stageTitleEl.textContent = activeDeck.title;
    const descTxt = (activeDeck.desc || "").trim();
    stageDescEl.textContent = descTxt;
    stageDescEl.hidden = !descTxt;
    watermarkEl.textContent = activeDeck.tag.replace(/[^A-Z0-9\s]/gi, "").trim() || "SOUND ATLAS";
    const coverSrc = thumb(activeDeck.cover || activeDeck.tracks[0]?.cover, COVER_SIZES.stageHero);
    if (coverSrc) {
      stageCoverEl.src = coverSrc;
      applyStageAccent(coverSrc);
    } else {
      stageCoverEl.removeAttribute("src");
      applyStageAccent(undefined);
    }
    root.querySelectorAll<HTMLElement>("[data-dh-deck-id]").forEach((el) => {
      el.classList.toggle("is-selected", el.dataset.dhDeckId === activeDeck.id);
    });
  }

  async function selectPlaylistDeck(meta: {
    id: string;
    playlistId: number;
    rawId?: string;
    listid?: string;
    dirid?: number;
    owned?: boolean;
    isLikedList?: boolean;
    isUserPlaylist?: boolean;
    kind?: "playlist" | "toplist";
    platform?: MusicPlatform;
    tag: string;
    title: string;
    desc: string;
    cover?: string;
  }) {
    const req = ++deckReqToken;
    const isDeckChange = Boolean(activeDeck.id && activeDeck.id !== meta.id);
    stageFilterEl.value = "";
    const plat = meta.platform ?? currentPlatform();
    const kind = meta.kind ?? "playlist";
    const key = `${plat}:${kind}:${meta.isUserPlaylist ? `mine:${meta.listid || ""}:` : ""}${meta.rawId || meta.playlistId}`;
    const cached = playlistTracksCache.get(key);
    activeDeck = {
      ...meta,
      platform: plat,
      kind,
      tracks: cached ?? [],
      loading: !cached,
    };
    if (isDeckChange) {
      stageEl.classList.remove("is-deck-swapping");
      void stageEl.offsetWidth;
      stageEl.classList.add("is-deck-swapping");
      window.clearTimeout(deckSwapTimer);
      deckSwapTimer = window.setTimeout(() => {
        stageEl.classList.remove("is-deck-swapping");
      }, 280);
    }
    renderStageHeader();
    renderStageTracks();
    if (cached) return;

    try {
      let tracks: Track[] = [];
      if (plat === "netease") {
        tracks = await fetchPlaylistTracks(meta.playlistId, 0);
      } else if (plat === "kugou" && meta.isUserPlaylist) {
        const items = await kugouFetchCloudPlaylistTracks(meta.listid || "", meta.rawId || "");
        tracks = items.map((t) => ({
          id: t.id,
          name: t.name,
          artist: t.artist,
          album: t.album,
          duration: t.duration,
          cover: t.cover,
          fee: t.fee,
        }));
      } else {
        const items = await fetchPlatformCollectionTracks(plat, meta.rawId || String(meta.playlistId), kind);
        tracks = items.map((t) => ({
          id: t.id,
          name: t.name,
          artist: t.artist,
          album: t.album,
          duration: t.duration,
          cover: t.cover,
          fee: t.fee,
        }));
      }
      if (tracks.length > 0) {
        playlistTracksCache.delete(key);
        playlistTracksCache.set(key, tracks);
        if (playlistTracksCache.size > 16) {
          const oldest = playlistTracksCache.keys().next().value;
          if (oldest) playlistTracksCache.delete(oldest);
        }
      }
      if (req !== deckReqToken) return;
      activeDeck.tracks = tracks;
      activeDeck.loading = false;
      const firstTrackCover = tracks.find((t) => Boolean(t.cover))?.cover;
      if (!activeDeck.cover && firstTrackCover) {
        activeDeck.cover = firstTrackCover;
        renderStageHeader();
        // 同步回写对应个人歌单封套与缓存，解决点击进左侧展台后右侧卡片仍是占位符的问题
        if (meta.isUserPlaylist) {
          const hit = myPlaylists.find((p) => `mine-${p.rawId || p.id}` === meta.id);
          if (hit && !hit.cover) {
            hit.cover = firstTrackCover;
            const cacheKey = hit.listid || hit.rawId || String(hit.id);
            saveCachedPlaylistCover(plat, cacheKey, firstTrackCover);
            patchMineCardCover(meta.id, firstTrackCover);
          }
        }
      }
      renderStageTracks();
      prewarmImageUrls(
        [
          thumb(activeDeck.cover || firstTrackCover, COVER_SIZES.stageHero),
          ...tracks.slice(0, 8).map((t) => thumb(t.cover, COVER_SIZES.stageTrack)),
        ],
        false,
      );
    } catch {
      if (req !== deckReqToken) return;
      activeDeck.loading = false;
      renderStageTracks();
    }
  }

  function emblemHtmlForPlaylist(name: string): string {
    const isLiked = /我喜欢|喜欢/.test(name);
    const glyph = isLiked ? "♥" : "♪";
    const kicker = isLiked ? "FAVORITE" : "ARCHIVE";
    return (
      `<span class="dh-crate-emblem${isLiked ? " is-liked" : ""}" aria-hidden="true">` +
        `<span class="dh-crate-emblem-ring"></span>` +
        `<span class="dh-crate-emblem-glyph">${glyph}</span>` +
        `<span class="dh-crate-emblem-kicker">${kicker}</span>` +
      `</span>`
    );
  }

  function patchMineCardCover(deckId: string, rawCover: string) {
    const cover = thumb(rawCover, COVER_SIZES.mine);
    if (!cover) return;
    const card = Array.from(mineGridEl.querySelectorAll<HTMLElement>(".dh-crate-card")).find(
      (el) => el.dataset.dhDeckId === deckId,
    );
    if (!card) return;
    const sleeve = card.querySelector<HTMLElement>(".dh-crate-sleeve");
    if (!sleeve) return;
    card.dataset.accentCover = cover;
    sleeve.classList.remove("is-emblem-cover");
    const existingImg = sleeve.querySelector<HTMLImageElement>("img");
    if (existingImg) {
      if (existingImg.src !== cover) existingImg.src = cover;
    } else {
      sleeve.querySelector(".dh-crate-emblem, .dh-crate-fallback")?.remove();
      const img = document.createElement("img");
      img.src = cover;
      img.alt = "";
      img.loading = "eager";
      img.decoding = "async";
      sleeve.prepend(img);
    }
    cb.onHydrateRowAccents?.(card);
  }

  async function hydrateMissingPlaylistCovers(req: number, plat: MusicPlatform) {
    if (plat !== "kugou") return;
    const targets = myPlaylists.filter(
      (pl) => !pl.cover && ((pl.trackCount ?? 0) > 0 || /我喜欢|默认收藏/.test(pl.name)),
    );
    if (!targets.length) return;
    let cursor = 0;
    const worker = async () => {
      while (cursor < targets.length) {
        if (req !== myPlaylistsReqToken || currentPlatform() !== plat) return;
        const pl = targets[cursor++];
        const cover = await kugouFetchPlaylistFirstCover(pl.listid, pl.rawId).catch(() => undefined);
        if (!cover || req !== myPlaylistsReqToken || currentPlatform() !== plat) continue;
        pl.cover = cover;
        const deckId = `mine-${pl.rawId || pl.id}`;
        prewarmImageUrls([thumb(cover, COVER_SIZES.mine)], true);
        patchMineCardCover(deckId, cover);
        if (activeDeck.id === deckId && !activeDeck.cover) {
          activeDeck.cover = cover;
          renderStageHeader();
        }
      }
    };
    const concurrency = Math.min(3, targets.length);
    await Promise.all(Array.from({ length: concurrency }, () => worker()));
  }

  function renderMyPlaylists() {
    if (openingTransitionActive) {
      pendingRenderKeys.add("mine");
      return;
    }
    const plat = currentPlatform();
    const loggedIn = cb.isPlatformLoggedIn
      ? cb.isPlatformLoggedIn(plat)
      : plat === "netease"
        ? Boolean(localStorage.getItem("cookie"))
        : true;
    if (!loggedIn) {
      mineFiltersEl.hidden = true;
      const meta = PLATFORM_META[plat];
      mineGridEl.innerHTML =
        `<div class="dh-mine-login">` +
          `<div class="dh-mine-login-emblem" aria-hidden="true">${VINYL_SVG}</div>` +
          `<div class="dh-mine-login-text">` +
            `<span class="dh-mine-login-kicker">PERSONAL ARCHIVE · ${esc(meta.shortName)}</span>` +
            `<strong>登录 ${esc(meta.name)} 同步你的私人唱片匣</strong>` +
            `<span>自建与收藏歌单将在本区排列，点击任意封套即可在左侧展台展开全部具体歌曲</span>` +
          `</div>` +
          `<button type="button" class="dh-btn-primary dh-btn-sm" data-dh-login>去登录 ${esc(meta.shortName)}</button>` +
        `</div>`;
      return;
    }
    if (!myPlaylistsLoaded) {
      mineFiltersEl.hidden = true;
      mineGridEl.innerHTML = `<div class="dh-empty">正在读取你的${esc(PLATFORM_META[plat].shortName)}歌单…</div>`;
      return;
    }
    if (!myPlaylists.length) {
      mineFiltersEl.hidden = true;
      mineGridEl.innerHTML = `<div class="dh-empty">暂无${esc(PLATFORM_META[plat].shortName)}个人歌单</div>`;
      return;
    }

    const indexedAll = myPlaylists.map((pl, origIdx) => ({ pl, origIdx }));
    const hasCreated = indexedAll.some(({ pl }) => pl.tag === "自建");
    const hasSubscribed = indexedAll.some(({ pl }) => pl.tag === "收藏");
    if (hasCreated && hasSubscribed) {
      const createdCount = indexedAll.filter(({ pl }) => pl.tag === "自建").length;
      const subCount = indexedAll.filter(({ pl }) => pl.tag === "收藏").length;
      mineFiltersEl.hidden = false;
      mineFiltersEl.innerHTML = (
        [
          ["all", `全部 ${indexedAll.length}`],
          ["created", `自建 ${createdCount}`],
          ["subscribed", `收藏 ${subCount}`],
        ] as const
      )
        .map(
          ([k, txt]) =>
            `<button type="button" class="dh-mine-filter-btn" data-mine-filter="${k}" aria-pressed="${String(myPlaylistsFilter === k)}">${txt}</button>`,
        )
        .join("");
    } else {
      mineFiltersEl.hidden = true;
      myPlaylistsFilter = "all";
    }

    const filtered =
      myPlaylistsFilter === "created"
        ? indexedAll.filter(({ pl }) => pl.tag === "自建")
        : myPlaylistsFilter === "subscribed"
          ? indexedAll.filter(({ pl }) => pl.tag === "收藏")
          : indexedAll;

    const COLLAPSED_MAX = 8;
    const shown = myPlaylistsExpanded ? filtered : filtered.slice(0, COLLAPSED_MAX);
    const cards = shown
      .map(({ pl, origIdx }, dispIdx) => {
        const deckId = `mine-${pl.rawId || pl.id}`;
        const cover = thumb(pl.cover, COVER_SIZES.mine);
        const isSelected = activeDeck.id === deckId;
        const badgeText = pl.tag || `${PLATFORM_META[plat].shortName}`;
        const countLabel = pl.trackCount ? `${pl.trackCount} 首` : "个人歌单";
        const delayMs = myPlaylistsExpanded && dispIdx >= COLLAPSED_MAX ? Math.min(260, (dispIdx - COLLAPSED_MAX) * 32) : 0;
        return (
          `<article class="dh-crate-card${isSelected ? " is-selected" : ""}${delayMs > 0 ? " is-entering" : ""}" data-dh-deck-id="${esc(deckId)}" data-mine-idx="${origIdx}" role="button" tabindex="0"${cover ? ` data-accent-cover="${esc(cover)}"` : ""}${delayMs > 0 ? ` style="--crate-delay:${delayMs}ms"` : ""}>` +
            `<span class="dh-crate-glow" aria-hidden="true"></span>` +
            `<div class="dh-crate-stage">` +
              `<span class="dh-crate-disc" aria-hidden="true"></span>` +
              `<div class="dh-crate-sleeve${cover ? "" : " is-emblem-cover"}">` +
                `${cover ? `<img src="${esc(cover)}" alt="" loading="${dispIdx < 8 ? "eager" : "lazy"}" decoding="async" />` : emblemHtmlForPlaylist(pl.name)}` +
                `<span class="dh-crate-sheen" aria-hidden="true"></span>` +
                `<span class="dh-crate-badge"><span class="dh-crate-badge-idle">${esc(badgeText)}</span><span class="dh-crate-badge-live"><i class="dh-crate-live-dot" aria-hidden="true"></i>展台检视</span></span>` +
                `<button type="button" class="dh-crate-play" data-mine-play="${origIdx}" title="立即播放整张歌单" aria-label="播放 ${esc(pl.name)}">▶</button>` +
              `</div>` +
            `</div>` +
            `<div class="dh-crate-meta">` +
              `<strong class="dh-crate-name">${esc(pl.name)}</strong>` +
              `<span class="dh-crate-sub">${esc(countLabel)}</span>` +
            `</div>` +
          `</article>`
        );
      })
      .join("");
    const moreBtn =
      filtered.length > COLLAPSED_MAX
        ? `<div class="dh-mine-more-wrap"><button type="button" class="dh-mine-more" data-mine-expand>${myPlaylistsExpanded ? "收起部分歌单 ▴" : `展开全部 ${filtered.length} 张歌单 ▾`}</button></div>`
        : "";
    mineGridEl.innerHTML = `<div class="dh-crate-grid">${cards}</div>${moreBtn}`;
    cb.onHydrateRowAccents?.(mineGridEl);
  }

  async function loadMyPlaylists(force = false) {
    const req = ++myPlaylistsReqToken;
    const plat = currentPlatform();
    const loggedIn = cb.isPlatformLoggedIn
      ? cb.isPlatformLoggedIn(plat)
      : plat === "netease"
        ? Boolean(localStorage.getItem("cookie"))
        : true;
    if (!loggedIn) {
      myPlaylists = [];
      myPlaylistsLoaded = true;
      renderMyPlaylists();
      return;
    }
    if (force) {
      myPlaylistsLoaded = false;
      renderMyPlaylists();
    }
    try {
      let next: HubPlaylist[] = [];
      if (plat === "netease") {
        let list: UserPlaylist[] = [];
        if (cb.getNeteaseUserPlaylists) {
          list = await cb.getNeteaseUserPlaylists(force);
        } else {
          const uid = await currentUserId();
          if (uid) list = await fetchUserPlaylists(uid, 40);
        }
        next = list.map((p, idx) => ({
          id: p.id,
          platform: "netease" as const,
          isUserPlaylist: true,
          owned: !p.subscribed,
          isLikedList: !p.subscribed && (idx === 0 || /喜欢的音乐/.test(p.name)),
          name: p.name,
          cover: p.cover,
          trackCount: p.trackCount,
          tag: p.subscribed ? "收藏" : "自建",
          desc: `${p.trackCount} 首 · ${p.subscribed ? "收藏歌单" : "自建歌单"}`,
        }));
      } else if (plat === "kugou") {
        const list = await kugouFetchUserPlaylists();
        next = list.map((p) => ({
          id: hashStringId(p.globalCollectionId || p.listid || p.name),
          rawId: p.globalCollectionId,
          listid: p.listid,
          owned: Boolean(p.owned),
          isLikedList: Boolean(p.isLikedList),
          platform: "kugou" as const,
          isUserPlaylist: true,
          name: p.name,
          cover: p.cover,
          trackCount: p.count,
          tag: p.owned ? "自建" : "酷狗歌单",
          desc: `${p.count} 首 · 酷狗云歌单`,
        }));
      } else if (plat === "qq") {
        const list = await qqFetchUserPlaylists();
        next = list.map((p) => ({
          id: hashStringId(p.id),
          rawId: p.id,
          dirid: p.dirid,
          owned: Boolean(p.owned),
          isLikedList: Boolean(p.isLikedList),
          platform: "qq" as const,
          isUserPlaylist: true,
          name: p.name,
          cover: p.cover,
          trackCount: p.count,
          tag: p.owned ? "自建" : "收藏",
          desc: p.count ? `${p.count} 首 · ${p.subtitle || "QQ 音乐歌单"}` : p.subtitle || "QQ 音乐歌单",
        }));
      } else {
        const list = await spotifyFetchUserPlaylists();
        next = list.map((p) => ({
          id: hashStringId(p.id),
          rawId: p.id,
          owned: Boolean(p.owned),
          platform: "spotify" as const,
          isUserPlaylist: true,
          name: p.name,
          cover: p.cover,
          trackCount: p.count,
          tag: p.owned ? "自建" : "收藏",
          desc: p.count ? `${p.count} 首 · ${p.subtitle || "Spotify 歌单"}` : p.subtitle || "Spotify 歌单",
        }));
      }
      if (req !== myPlaylistsReqToken || currentPlatform() !== plat) return;
      for (const pl of next) {
        if (!pl.cover) {
          const cacheKey = pl.listid || pl.rawId || String(pl.id);
          pl.cover = getCachedPlaylistCover(plat, cacheKey);
        }
      }
      myPlaylists = next;
      myPlaylistsLoaded = true;
      renderMyPlaylists();
      prewarmImageUrls(
        myPlaylists.slice(0, 8).map((p) => thumb(p.cover, COVER_SIZES.mine)),
        true,
      );
      void hydrateMissingPlaylistCovers(req, plat);
      if (!userSelectedDeck && !activeDeck.id && myPlaylists[0]) {
        const m0 = myPlaylists[0];
        void selectPlaylistDeck({
          id: `mine-${m0.rawId || m0.id}`,
          playlistId: m0.id,
          rawId: m0.rawId,
          listid: m0.listid,
          dirid: m0.dirid,
          owned: m0.owned,
          isLikedList: m0.isLikedList,
          isUserPlaylist: true,
          kind: "playlist",
          platform: plat,
          tag: m0.tag || "MY PLAYLIST",
          title: m0.name,
          desc: m0.desc || "我的个人歌单",
          cover: m0.cover,
        });
      }
    } catch {
      if (req !== myPlaylistsReqToken || currentPlatform() !== plat) return;
      myPlaylistsLoaded = true;
      renderMyPlaylists();
    }
  }

  function renderRadars() {
    if (openingTransitionActive) {
      pendingRenderKeys.add("radars");
      return;
    }
    const tilts = ["-2.3deg", "1.5deg", "-1.3deg", "2.1deg", "-1.7deg", "1.4deg"];
    const yOffs = ["0px", "8px", "-3px", "10px", "2px", "6px"];
    if (!radars.length) {
      radarShelfEl.innerHTML = `<div class="dh-empty">未获取到雷达歌单，请检查登录或稍后刷新</div>`;
      return;
    }
    radarShelfEl.innerHTML = radars
      .slice(0, 6)
      .map((item, i) => {
        const deckId = `radar-${item.id}`;
        const cover = thumb(item.cover, COVER_SIZES.radar);
        return (
          `<button type="button" class="dh-radar-card${activeDeck.id === deckId ? " is-selected" : ""}" data-dh-deck-id="${deckId}" data-radar-idx="${i}" style="--y-off:${yOffs[i % yOffs.length]}">` +
            `<div class="dh-radar-art-wrap">` +
              `<span class="dh-radar-disc" aria-hidden="true"></span>` +
              `<div class="dh-radar-cover">` +
                `${cover ? `<img src="${esc(cover)}" alt="" loading="eager" decoding="async" />` : ""}` +
              `</div>` +
            `</div>` +
            `<span class="dh-radar-name">${esc(item.name)}</span>` +
            `<span class="dh-radar-tag">${esc(item.tag || fmtPlayCount(item.playCount) || "每日更新")}</span>` +
          `</button>`
        );
      })
      .join("");
  }

  function renderSeeds() {
    if (openingTransitionActive) {
      pendingRenderKeys.add("seeds");
      return;
    }
    const items = seeds.slice(0, 5);
    const pills: string[] = [
      `<button type="button" class="dh-seed-pill" data-dh-seed="all" aria-pressed="${String(activeSeedId === "all")}">` +
        `<span class="dh-seed-disc" aria-hidden="true"></span><span>全部灵感</span>` +
      `</button>`,
    ];
    for (const s of items) {
      const art = thumb(s.cover, COVER_SIZES.seed);
      pills.push(
        `<button type="button" class="dh-seed-pill" data-dh-seed="${s.id}" aria-pressed="${String(activeSeedId === s.id)}" title="顺着《${esc(s.name)}》挖掘相似宝藏歌曲">` +
          `<span class="dh-seed-disc">${art ? `<img src="${esc(art)}" alt="" />` : ""}</span>` +
          `<span>${esc(s.name.length > 10 ? s.name.slice(0, 10) + "…" : s.name)}</span>` +
        `</button>`,
      );
    }
    seedStripEl.innerHTML = pills.join("");
  }

  function renderEchoTracks() {
    if (openingTransitionActive) {
      pendingRenderKeys.add("echo");
      return;
    }
    const curId = cb.getCurrentTrackId();
    if (!echoTracks.length) {
      lastEchoRenderSig = "";
      echoGridEl.innerHTML = `<div class="dh-empty">正在寻找与你同频的宝藏曲目…</div>`;
      return;
    }
    const indexedEcho = echoTracks
      .slice(0, 10)
      .map((t, idx) => ({ t, idx }))
      .filter(({ t }) => (cb.isTrackVisible ? cb.isTrackVisible(t) : true));
    if (!indexedEcho.length) {
      lastEchoRenderSig = "";
      echoGridEl.innerHTML = `<div class="dh-empty">当前推荐全为 VIP/付费曲目（已在设置中隐藏）</div>`;
      return;
    }
    const echoSig = indexedEcho.map(({ t, idx }) => `${idx}:${t.id}:${t.fee ?? 0}:${t.cover ?? ""}`).join(",");
    if (echoSig === lastEchoRenderSig && echoGridEl.childElementCount === indexedEcho.length) {
      echoGridEl.querySelectorAll<HTMLElement>(".dh-track-row[data-echo-idx]").forEach((row) => {
        const idx = Number(row.dataset.echoIdx);
        const t = echoTracks[idx];
        if (!t) return;
        row.classList.toggle("is-playing", t.id === curId);
        const likeBtn = row.querySelector<HTMLButtonElement>("[data-echo-like]");
        if (likeBtn) {
          const liked = cb.isTrackLiked(t.id);
          likeBtn.classList.toggle("is-liked", liked);
          likeBtn.textContent = liked ? "♥" : "♡";
          likeBtn.title = liked ? "取消收藏" : "红心收藏";
        }
      });
      return;
    }
    lastEchoRenderSig = echoSig;
    echoGridEl.innerHTML = indexedEcho
      .map(({ t, idx }, displayIdx) => {
        const isPlay = t.id === curId;
        const liked = cb.isTrackLiked(t.id);
        const art = thumb(t.cover, COVER_SIZES.echo);
        const vipHtml = cb.renderVipBadge
          ? cb.renderVipBadge(t)
          : t.fee === 1
            ? `<span class="vip-tag vip-tag--pill">VIP</span>`
            : t.fee === 4
              ? `<span class="vip-tag vip-tag--pill">付费</span>`
              : "";
        return (
          `<div class="dh-track-row${isPlay ? " is-playing" : ""}" data-echo-idx="${idx}"${art ? ` data-accent-cover="${esc(art)}"` : ""}>` +
            `<span class="dh-track-num">${String(displayIdx + 1).padStart(2, "0")}</span>` +
            `<span class="dh-track-art">${art ? `<img src="${esc(art)}" alt="" loading="lazy" decoding="async" />` : ""}</span>` +
            `<span class="dh-track-info">` +
              `<span class="dh-track-name">${esc(t.name)}${vipHtml}</span>` +
              `<span class="dh-track-sub"><span class="dh-reason-chip">${esc(t.reason)}</span><span>${esc(t.artist)}</span></span>` +
            `</span>` +
            `<span class="dh-track-ops">` +
              `<button type="button" class="dh-mini-op${liked ? " is-liked" : ""}" data-echo-like="${idx}" title="${liked ? "取消收藏" : "红心收藏"}">${liked ? "♥" : "♡"}</button>` +
              `<span class="dh-track-dur">${fmtDur(t.duration)}</span>` +
            `</span>` +
          `</div>`
        );
      })
      .join("");
    cb.onHydrateRowAccents?.(echoGridEl);
  }

  async function loadEchoForSeed(seedId: number | "all", forceRefresh = false) {
    const req = ++echoReqToken;
    const plat = currentPlatform();
    activeSeedId = seedId;
    renderSeeds();
    lastEchoRenderSig = "";
    echoGridEl.innerHTML = `<div class="dh-empty">正在调谐 ${esc(PLATFORM_META[plat].shortName)} 听歌 DNA…</div>`;

    const seen = new Set<number>();
    const out: EchoTrack[] = [];
    const pushTrack = (t: Track, reason: string) => {
      if (!t?.id || seen.has(t.id)) return;
      seen.add(t.id);
      out.push({ ...t, reason });
    };

    const fetchSimiForPlat = async (id: number, limit: number): Promise<Track[]> => {
      if (plat === "netease") return fetchSimilarSongs(id, limit);
      const list = await fetchPlatformSimilarSongs(plat, id);
      return list.slice(0, limit).map((t) => ({
        id: t.id,
        name: t.name,
        artist: t.artist,
        album: t.album,
        duration: t.duration,
        cover: t.cover,
        fee: t.fee,
      }));
    };

    const fetchDailyForPlat = async (): Promise<Track[]> => {
      if (plat === "netease") return fetchDailySongs();
      const list = await fetchPlatformDailyTracks(plat);
      return list.map((t) => ({
        id: t.id,
        name: t.name,
        artist: t.artist,
        album: t.album,
        duration: t.duration,
        cover: t.cover,
        fee: t.fee,
      }));
    };

    try {
      if (seedId !== "all") {
        const seedTrack = seeds.find((s) => s.id === seedId);
        const cacheKey = `${plat}:${seedId}`;
        let simi = !forceRefresh ? simiCache.get(cacheKey) : undefined;
        if (!simi) {
          simi = await fetchSimiForPlat(seedId, 10);
          simiCache.delete(cacheKey);
          simiCache.set(cacheKey, simi);
          if (simiCache.size > 16) {
            const oldest = simiCache.keys().next().value;
            if (oldest) simiCache.delete(oldest);
          }
        }
        const label = seedTrack ? `似《${seedTrack.name.slice(0, 8)}》` : "同频共振";
        for (const t of simi) pushTrack(t, label);
      } else {
        const pool = [...seeds].sort(() => Math.random() - 0.5).slice(0, 2);
        const jobs = pool.map(async (s) => {
          const cacheKey = `${plat}:${s.id}`;
          let simi = !forceRefresh ? simiCache.get(cacheKey) : undefined;
          if (!simi) {
            simi = await fetchSimiForPlat(s.id, 6);
            simiCache.delete(cacheKey);
            simiCache.set(cacheKey, simi);
            if (simiCache.size > 16) {
              const oldest = simiCache.keys().next().value;
              if (oldest) simiCache.delete(oldest);
            }
          }
          return { seed: s, list: simi };
        });
        const [simiRes, dailyRes] = await Promise.all([
          Promise.allSettled(jobs),
          fetchDailyForPlat().catch(() => [] as Track[]),
        ]);
        for (const r of simiRes) {
          if (r.status !== "fulfilled") continue;
          const tag = `似《${r.value.seed.name.slice(0, 8)}》`;
          for (const t of r.value.list) pushTrack(t, tag);
        }
        for (const t of dailyRes.slice(0, 12)) {
          if (out.length >= 10) break;
          pushTrack(t, `${PLATFORM_META[plat].shortName}推荐`);
        }
      }

      if (out.length < 6) {
        const fallback: Track[] =
          plat === "netease"
            ? await fetchGuessYouLike(10).catch(() => [] as Track[])
            : (await fetchPlatformGuessPool(plat, 16).catch(() => [])).map((d) => ({
                id: d.id,
                name: d.name,
                artist: d.artist,
                album: d.album,
                duration: d.duration,
                cover: d.cover,
                fee: d.fee,
              }));
        const fallbackTag = plat === "netease" ? "新歌风向" : `${PLATFORM_META[plat].shortName}精选`;
        for (const t of fallback) {
          if (out.length >= 10) break;
          pushTrack(t, fallbackTag);
        }
      }
    } catch {
      /* ignore */
    }
    if (req !== echoReqToken || currentPlatform() !== plat) return;
    echoTracks = out;
    renderEchoTracks();
    prewarmImageUrls(
      echoTracks.slice(0, 10).map((t) => thumb(t.cover, COVER_SIZES.echo)),
      false,
    );
  }

  function renderZine() {
    if (openingTransitionActive) {
      pendingRenderKeys.add("zine");
      return;
    }
    if (!curated.length) {
      zineGridEl.innerHTML = `<div class="dh-empty">暂无推荐歌单</div>`;
      return;
    }
    const items = curated.slice(0, 11);
    const metaOf = (pl: DiscoverPlaylist) =>
      [pl.tag, fmtPlayCount(pl.playCount), pl.trackCount ? `${pl.trackCount} 首` : ""].filter(Boolean).join(" · ") || "精选歌单";

    const parts: string[] = [];

    // 第一幕：左图右文无遮挡跨页杂志特辑（第 1 张高颜值主编特荐，绝不用单调雷达字卡占位）
    const p0 = items[0];
    if (p0) {
      const deckId = `zine-${p0.id}`;
      const cover = thumb(p0.cover, COVER_SIZES.zineHero);
      const plays = fmtPlayCount(p0.playCount);
      const descText =
        p0.desc && p0.desc.trim() && p0.desc.trim() !== p0.name.trim()
          ? p0.desc.trim()
          : "编辑部精选整张耐听辑 · 点击即可载入左侧黑胶展台试听";
      const statsItems = [
        plays ? `<span>${esc(plays)}</span>` : "",
        p0.trackCount ? `<span>${p0.trackCount} 首曲目</span>` : "",
      ].filter(Boolean);
      parts.push(
        `<article class="dh-zine-spread${activeDeck.id === deckId ? " is-selected" : ""}" data-dh-deck-id="${deckId}" data-zine-idx="0"${cover ? ` data-accent-cover="${esc(cover)}"` : ""}>` +
          `<div class="dh-spread-media">` +
            `${cover ? `<img src="${esc(cover)}" alt="" loading="eager" fetchpriority="high" decoding="async" />` : ""}` +
            `${plays ? `<span class="dh-spread-plays">${esc(plays)}</span>` : ""}` +
          `</div>` +
          `<div class="dh-spread-body">` +
            `<div class="dh-spread-kicker-row">` +
              `<span class="dh-spread-kicker">EDITOR'S PICK · 主编特荐</span>` +
              `${p0.tag ? `<span class="dh-spread-pill">${esc(p0.tag)}</span>` : ""}` +
            `</div>` +
            `<h4 class="dh-spread-title">${esc(p0.name)}</h4>` +
            `<p class="dh-spread-desc">${esc(descText)}</p>` +
            `${statsItems.length ? `<div class="dh-spread-stats">${statsItems.join('<i aria-hidden="true">·</i>')}</div>` : ""}` +
            `<div class="dh-spread-actions">` +
              `<button type="button" class="dh-btn-primary dh-btn-sm" data-zine-play="0">▶ 立即开播</button>` +
              `<span class="dh-spread-inspect">检视曲目 →</span>` +
            `</div>` +
          `</div>` +
        `</article>`,
      );
    }

    // 第二幕：12 列非对称黄金拼贴（第 2~6 张：宽幅电影框 + 拍立得留白卡 + 高挑 3:4 竖报 + 双叠流光横条）
    const p1 = items[1];
    const p2 = items[2];
    const p3 = items[3];
    const p4 = items[4];
    const p5 = items[5];
    if (p1 || p2 || p3 || p4 || p5) {
      const collageCells: string[] = [];
      if (p1) {
        const deckId = `zine-${p1.id}`;
        const cover = thumb(p1.cover, COVER_SIZES.zineWide);
        collageCells.push(
          `<button type="button" class="dh-zc dh-zc-wide${activeDeck.id === deckId ? " is-selected" : ""}" data-dh-deck-id="${deckId}" data-zine-idx="1">` +
            `${cover ? `<img src="${esc(cover)}" alt="" loading="eager" decoding="async" />` : ""}` +
            `<span class="dh-zc-scrim" aria-hidden="true"></span>` +
            `<span class="dh-zc-glass-cap"><strong>${esc(p1.name)}</strong><span>${esc(metaOf(p1))}</span></span>` +
          `</button>`,
        );
      }
      if (p2) {
        const deckId = `zine-${p2.id}`;
        const cover = thumb(p2.cover, COVER_SIZES.zinePolaroid);
        collageCells.push(
          `<button type="button" class="dh-zc dh-zc-polaroid${activeDeck.id === deckId ? " is-selected" : ""}" data-dh-deck-id="${deckId}" data-zine-idx="2">` +
            `<span class="dh-polaroid-art">${cover ? `<img src="${esc(cover)}" alt="" loading="eager" decoding="async" />` : ""}</span>` +
            `<span class="dh-polaroid-cap"><strong>${esc(p2.name)}</strong><span>${esc(metaOf(p2))}</span></span>` +
          `</button>`,
        );
      }
      if (p3) {
        const deckId = `zine-${p3.id}`;
        const cover = thumb(p3.cover, COVER_SIZES.zineTall);
        collageCells.push(
          `<button type="button" class="dh-zc dh-zc-tall${activeDeck.id === deckId ? " is-selected" : ""}" data-dh-deck-id="${deckId}" data-zine-idx="3">` +
            `${cover ? `<img src="${esc(cover)}" alt="" loading="eager" decoding="async" />` : ""}` +
            `<span class="dh-zc-scrim" aria-hidden="true"></span>` +
            `<span class="dh-zc-tall-cap"><strong>${esc(p3.name)}</strong><span>${esc(metaOf(p3))}</span></span>` +
          `</button>`,
        );
      }
      if (p4 || p5) {
        const strips = [
          p4 ? { pl: p4, idx: 4 } : null,
          p5 ? { pl: p5, idx: 5 } : null,
        ]
          .filter((x): x is { pl: DiscoverPlaylist; idx: number } => Boolean(x))
          .map(({ pl, idx }) => {
            const deckId = `zine-${pl.id}`;
            const cover = thumb(pl.cover, COVER_SIZES.zineStrip);
            return (
              `<button type="button" class="dh-zc dh-zc-strip${activeDeck.id === deckId ? " is-selected" : ""}" data-dh-deck-id="${deckId}" data-zine-idx="${idx}"${cover ? ` data-accent-cover="${esc(cover)}"` : ""}>` +
                `<span class="dh-strip-art">${cover ? `<img src="${esc(cover)}" alt="" loading="eager" decoding="async" />` : ""}</span>` +
                `<span class="dh-strip-info">` +
                  `<span class="dh-strip-tag">${esc(pl.tag || "精选歌单")}</span>` +
                  `<strong>${esc(pl.name)}</strong>` +
                  `<span>${esc(fmtPlayCount(pl.playCount) || (pl.trackCount ? `${pl.trackCount} 首曲目` : "点击检视完整歌单"))}</span>` +
                `</span>` +
                `<span class="dh-strip-arrow" aria-hidden="true">↗</span>` +
              `</button>`
            );
          })
          .join("");
        collageCells.push(`<div class="dh-zc-stack">${strips}</div>`);
      }
      parts.push(`<div class="dh-zine-collage">${collageCells.join("")}</div>`);
    }

    // 第三幕：可交互手风琴竖幅胶片画廊（第 7~11 张，悬停丝滑横向舒展 2.8x）
    const filmItems = items.slice(6, 11);
    if (filmItems.length) {
      const slices = filmItems
        .map((pl, offset) => {
          const idx = offset + 6;
          const deckId = `zine-${pl.id}`;
          const cover = thumb(pl.cover, COVER_SIZES.zineFilm);
          const shortTitle = pl.name.length > 10 ? pl.name.slice(0, 10) + "…" : pl.name;
          return (
            `<button type="button" class="dh-film-slice${activeDeck.id === deckId ? " is-selected" : ""}" data-dh-deck-id="${deckId}" data-zine-idx="${idx}">` +
              `${cover ? `<img src="${esc(cover)}" alt="" loading="eager" decoding="async" />` : ""}` +
              `<span class="dh-film-scrim" aria-hidden="true"></span>` +
              `<span class="dh-film-spine">${esc(shortTitle)}</span>` +
              `<span class="dh-film-detail">` +
                `<strong>${esc(pl.name)}</strong>` +
                `<span>${esc(metaOf(pl))}</span>` +
              `</span>` +
              `<span class="dh-film-play" data-zine-play="${idx}" title="立即播放整张歌单">▶</span>` +
            `</button>`
          );
        })
        .join("");
      parts.push(`<div class="dh-zine-filmstrip">${slices}</div>`);
    }

    zineGridEl.innerHTML = parts.join("");
    cb.onHydrateRowAccents?.(zineGridEl);
  }

  function renderCharts() {
    if (openingTransitionActive) {
      pendingRenderKeys.add("charts");
      return;
    }
    if (!charts.length) {
      chartRibbonsEl.innerHTML = `<div class="dh-empty">暂无排行榜数据</div>`;
      typoWallEl.innerHTML = "";
      return;
    }
    const flagship = charts.slice(0, 4);
    const others = charts.slice(4, 22);

    chartRibbonsEl.innerHTML = flagship
      .map((ch, idx) => {
        const deckId = `chart-${ch.id}`;
        const cover = thumb(ch.cover, COVER_SIZES.chartFlagship);
        const top3Html = ch.previewTracks.length
          ? ch.previewTracks
              .map((p, i) => `<span><b>0${i + 1}</b>${esc(p.first)}${p.second ? ` — ${esc(p.second)}` : ""}</span>`)
              .join("")
          : `<span>${esc(ch.description || "官方实时热门榜单 · 点击展开完整曲目")}</span>`;
        return (
          `<button type="button" class="dh-chart-ribbon${activeDeck.id === deckId ? " is-selected" : ""}" data-dh-deck-id="${deckId}" data-chart-idx="${idx}"${cover ? ` data-accent-cover="${esc(cover)}"` : ""}>` +
            `<span class="dh-chart-art">${cover ? `<img src="${esc(cover)}" alt="" loading="eager" decoding="async" />` : ""}</span>` +
            `<span class="dh-chart-mid">` +
              `<span class="dh-chart-title-row"><strong>${esc(ch.name)}</strong><span>${esc(ch.updateFrequency || "每日更新")}</span></span>` +
              `<span class="dh-chart-top3">${top3Html}</span>` +
            `</span>` +
            `<span class="dh-chart-num">查看 ↗</span>` +
          `</button>`
        );
      })
      .join("");
    cb.onHydrateRowAccents?.(chartRibbonsEl);

    typoWallEl.innerHTML = others
      .map((ch, offset) => {
        const idx = offset + 4;
        const deckId = `chart-${ch.id}`;
        const cover = thumb(ch.cover, COVER_SIZES.chartTypo);
        return (
          `<button type="button" class="dh-typo-item${activeDeck.id === deckId ? " is-selected" : ""}" data-dh-deck-id="${deckId}" data-chart-idx="${idx}" title="${esc(ch.updateFrequency || "官方分榜")} · 点击在左栏展开完整榜单">` +
            `${cover ? `<img src="${esc(cover)}" alt="" loading="lazy" decoding="async" />` : ""}` +
            `<span>${esc(ch.name)}</span><i>↗</i>` +
          `</button>`
        );
      })
      .join("");
  }

  const discoverCacheKey = (plat: MusicPlatform) => `walnut-discover-cache-v2:${plat}`;
  const DISCOVER_CACHE_TTL_MS = 10 * 60 * 1000;

  function hashStringId(raw: string): number {
    const asNum = Number(raw);
    if (Number.isSafeInteger(asNum) && asNum > 0) return asNum;
    let h = 2166136261;
    for (let i = 0; i < raw.length; i += 1) {
      h ^= raw.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h) + 1;
  }

  const WARM_IMAGE_CACHE_MAX = 96;
  const warmedImageCache = new Map<string, HTMLImageElement>();
  let warmP1Timer: number | undefined;

  function clearWarmedImages() {
    if (warmP1Timer !== undefined) {
      window.clearTimeout(warmP1Timer);
      warmP1Timer = undefined;
    }
    warmedImageCache.clear();
  }

  function prewarmImageUrls(urls: Array<string | undefined | null>, highPriority = false) {
    for (const raw of urls) {
      const u = (raw || "").trim();
      if (!u || warmedImageCache.has(u)) continue;
      if (warmedImageCache.size >= WARM_IMAGE_CACHE_MAX) {
        const oldest = warmedImageCache.keys().next().value;
        if (oldest) warmedImageCache.delete(oldest);
      }
      const img = new Image();
      img.decoding = "async";
      if (highPriority) {
        try {
          (img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = "high";
        } catch {
          /* ignore */
        }
      }
      img.src = u;
      warmedImageCache.set(u, img);
      if (typeof img.decode === "function") {
        img.decode().catch(() => {});
      }
    }
  }

  function warmDiscoverCovers() {
    if (openingTransitionActive) {
      pendingRenderKeys.add("warm");
      return;
    }
    const p0: string[] = [];
    const heroCover = activeDeck.cover || curated[0]?.cover || radars[0]?.cover || myPlaylists[0]?.cover;
    if (heroCover) p0.push(thumb(heroCover, COVER_SIZES.stageHero));
    const zineSizes = [
      COVER_SIZES.zineHero,
      COVER_SIZES.zineWide,
      COVER_SIZES.zinePolaroid,
      COVER_SIZES.zineTall,
      COVER_SIZES.zineStrip,
      COVER_SIZES.zineStrip,
    ];
    curated.slice(0, 6).forEach((c, idx) => {
      if (c?.cover) p0.push(thumb(c.cover, zineSizes[idx] ?? COVER_SIZES.zineFilm));
    });
    for (const r of radars.slice(0, 6)) if (r.cover) p0.push(thumb(r.cover, COVER_SIZES.radar));
    for (const m of myPlaylists.slice(0, 8)) if (m.cover) p0.push(thumb(m.cover, COVER_SIZES.mine));
    prewarmImageUrls(p0, true);

    if (warmP1Timer !== undefined) window.clearTimeout(warmP1Timer);
    warmP1Timer = window.setTimeout(() => {
      warmP1Timer = undefined;
      const p1: string[] = [];
      for (const c of curated.slice(6, 11)) if (c.cover) p1.push(thumb(c.cover, COVER_SIZES.zineFilm));
      for (const ch of charts.slice(0, 4)) if (ch.cover) p1.push(thumb(ch.cover, COVER_SIZES.chartFlagship));
      for (const t of echoTracks.slice(0, 10)) if (t.cover) p1.push(thumb(t.cover, COVER_SIZES.echo));
      for (const t of activeDeck.tracks.slice(0, 8)) if (t.cover) p1.push(thumb(t.cover, COVER_SIZES.stageTrack));
      for (const ch of charts.slice(4, 16)) if (ch.cover) p1.push(thumb(ch.cover, COVER_SIZES.chartTypo));
      prewarmImageUrls(p1, false);
    }, 160);
  }

  function hydrateInitialDeck(plat: MusicPlatform) {
    if (userSelectedDeck && activeDeck.platform === plat && activeDeck.id) return;
    const firstZine = curated[0];
    if (firstZine) {
      void selectPlaylistDeck({
        id: `zine-${firstZine.id}`,
        playlistId: firstZine.id,
        rawId: firstZine.rawId,
        kind: "playlist",
        platform: plat,
        tag: firstZine.tag || "CURATED",
        title: firstZine.name,
        desc: firstZine.desc || fmtPlayCount(firstZine.playCount) || "编辑部精选歌单",
        cover: firstZine.cover,
      });
      return;
    }
    const firstRadar = radars[0];
    if (firstRadar) {
      void selectPlaylistDeck({
        id: `radar-${firstRadar.id}`,
        playlistId: firstRadar.id,
        rawId: firstRadar.rawId,
        kind: "playlist",
        platform: plat,
        tag: firstRadar.tag || "RADAR",
        title: firstRadar.name,
        desc: firstRadar.desc || fmtPlayCount(firstRadar.playCount) || "每日更新 · 为你精选的声景频道",
        cover: firstRadar.cover,
      });
      return;
    }
    const firstMine = myPlaylists[0];
    if (firstMine) {
      void selectPlaylistDeck({
        id: `mine-${firstMine.rawId || firstMine.id}`,
        playlistId: firstMine.id,
        rawId: firstMine.rawId,
        listid: firstMine.listid,
        isUserPlaylist: true,
        kind: "playlist",
        platform: plat,
        tag: firstMine.tag || "MY PLAYLIST",
        title: firstMine.name,
        desc: firstMine.desc || "我的个人歌单",
        cover: firstMine.cover,
      });
    } else if (charts[0]) {
      const c0 = charts[0];
      void selectPlaylistDeck({
        id: `chart-${c0.id}`,
        playlistId: c0.id,
        rawId: c0.rawId,
        kind: "toplist",
        platform: plat,
        tag: c0.updateFrequency || "CHART",
        title: c0.name,
        desc: c0.description || "官方实时排行榜",
        cover: c0.cover,
      });
    }
  }

  function tryHydrateDiscoverCache(plat: MusicPlatform): boolean {
    try {
      const raw = sessionStorage.getItem(discoverCacheKey(plat));
      if (!raw) return false;
      const parsed = JSON.parse(raw) as {
        ts?: number;
        radars?: HubPlaylist[];
        curated?: HubPlaylist[];
        charts?: HubChart[];
      };
      if (!parsed?.ts || Date.now() - parsed.ts > DISCOVER_CACHE_TTL_MS) return false;
      if (!Array.isArray(parsed.radars) || !Array.isArray(parsed.curated) || !Array.isArray(parsed.charts)) return false;
      if (!parsed.radars.length && !parsed.curated.length && !parsed.charts.length) return false;
      radars = parsed.radars;
      curated = parsed.curated;
      charts = parsed.charts;
      renderRadars();
      renderZine();
      renderCharts();
      warmDiscoverCovers();
      hydrateInitialDeck(plat);
      return true;
    } catch {
      return false;
    }
  }

  async function loadAllData(force = false) {
    const plat = currentPlatform();
    const platformSwitched = loadedPlatform !== null && loadedPlatform !== plat;
    syncPlatformPill(plat);
    if (platformSwitched) {
      clearWarmedImages();
      loadedOnce = false;
      userSelectedDeck = false;
      myPlaylistsExpanded = false;
      myPlaylistsFilter = "all";
      myPlaylistsLoaded = false;
      myPlaylists = [];
      activeSeedId = "all";
      inFlightLoad = null;
      radars = [];
      curated = [];
      charts = [];
      echoTracks = [];
      activeDeck = {
        id: "",
        tag: "PLAYLIST",
        title: "歌单广场",
        desc: "",
        tracks: [],
        loading: false,
      };
    }
    if (!isPlatformModEnabled(plat)) {
      loadedOnce = false;
      loadedPlatform = plat;
      radars = [];
      curated = [];
      charts = [];
      echoTracks = [];
      myPlaylists = [];
      renderStageTracks();
      renderEchoTracks();
      return;
    }
    if (!force && inFlightLoad) return inFlightLoad;
    if (loadedOnce && !force && !platformSwitched) return;
    loadedOnce = true;
    loadedPlatform = plat;

    const run = (async () => {
      // 仅保留属于当前主音源的红心种子歌
      seeds = cb
        .getSavedSeeds()
        .filter((t) => t && platformOfTrackId(t.id) === plat)
        .slice(0, 12);
      renderSeeds();

      const mineTask = loadMyPlaylists(force || platformSwitched);
      const echoTask = loadEchoForSeed(activeSeedId, force || platformSwitched);
      if (!force && tryHydrateDiscoverCache(plat)) {
        await Promise.allSettled([mineTask, echoTask]);
        return;
      }

      const isRadarLike = (pl: HubPlaylist) =>
        /雷达|私人定制|每日推荐|猜你喜欢/i.test(pl.name);

      const scoreEditorialHero = (pl: HubPlaylist) => {
        let score = 0;
        if (pl.cover) score += 20;
        if (pl.tag === "编辑精选" || /精选/.test(pl.tag || "")) score += 20;
        if (pl.desc && pl.desc.trim().length >= 6 && pl.desc.trim() !== pl.name.trim()) score += 24;
        if (pl.name.length >= 6 && pl.name.length <= 28) score += 12;
        if ((pl.playCount ?? 0) >= 1_000_000) score += 10;
        if ((pl.trackCount ?? 0) >= 20) score += 6;
        if (/榜单|飙升|热歌|新歌榜|排行榜|官方|VIP|私人/i.test(pl.name)) score -= 45;
        return score;
      };

      let rawRadars: HubPlaylist[] = [];
      let rawCurated: HubPlaylist[] = [];
      let nextCharts: HubChart[] = [];

      if (plat === "netease") {
        const [radarRes, curatedRes, chartsRes] = await Promise.allSettled([
          fetchRadarPlaylists(),
          fetchCuratedPlaylists(24),
          fetchToplistsDetail(),
        ]);
        rawCurated = curatedRes.status === "fulfilled" ? curatedRes.value.map((p) => ({ ...p, platform: "netease" as const })) : [];
        rawRadars = radarRes.status === "fulfilled" ? radarRes.value.map((p) => ({ ...p, platform: "netease" as const })) : [];
        nextCharts = chartsRes.status === "fulfilled" ? chartsRes.value.map((c) => ({ ...c, platform: "netease" as const })) : [];
      } else {
        const [radarRes, curatedRes, chartsRes] = await Promise.allSettled([
          fetchPlatformRadarPlaylists(plat),
          fetchPlatformRecommendPlaylists(plat),
          fetchPlatformToplists(plat),
        ]);
        if (radarRes.status === "fulfilled") {
          rawRadars = radarRes.value.map((p) => ({
            id: hashStringId(p.id),
            rawId: p.id,
            platform: plat,
            name: p.name,
            cover: p.cover,
            trackCount: p.trackCount,
            tag: p.tag || "雷达",
            desc: p.subtitle,
          }));
        }
        if (curatedRes.status === "fulfilled") {
          rawCurated = curatedRes.value.map((p) => ({
            id: hashStringId(p.id),
            rawId: p.id,
            platform: plat,
            name: p.name,
            cover: p.cover,
            trackCount: p.trackCount,
            tag: p.tag || `${PLATFORM_META[plat].shortName}精选`,
            desc: p.subtitle,
          }));
        }
        if (chartsRes.status === "fulfilled") {
          nextCharts = chartsRes.value.map((c) => ({
            id: hashStringId(c.id),
            rawId: c.id,
            platform: plat,
            name: c.name,
            cover: c.cover,
            updateFrequency: c.updateText || "实时更新",
            previewTracks: c.previewTracks.map((t) => ({ first: t.name, second: t.artist })),
          }));
        }
      }

      if (currentPlatform() !== plat) return;

      // 雷达系歌单统一归位顶部「雷达唱片架」，不再重复占用精选画报开篇
      const mergedRadars: HubPlaylist[] = [];
      const radarIds = new Set<string>();
      const keyOf = (p: HubPlaylist) => p.rawId || String(p.id);
      for (const item of rawRadars) {
        const k = keyOf(item);
        if (radarIds.has(k)) continue;
        radarIds.add(k);
        mergedRadars.push(item);
      }
      for (const item of rawCurated) {
        const k = keyOf(item);
        if (!isRadarLike(item) || radarIds.has(k)) continue;
        radarIds.add(k);
        if (/私人雷达/i.test(item.name)) {
          mergedRadars.unshift({ ...item, tag: item.tag || "私人雷达" });
        } else {
          mergedRadars.push({ ...item, tag: item.tag || "风向雷达" });
        }
      }
      radars = mergedRadars.length > 0
        ? mergedRadars
        : rawCurated.slice(0, 5).map((p) => ({ ...p, tag: "风向雷达" }));
      const finalRadarKeys = new Set(radars.map(keyOf));

      const filteredCurated = rawCurated.filter(
        (p) => !finalRadarKeys.has(keyOf(p)) && !isRadarLike(p),
      );
      const zinePool = filteredCurated.length >= 4 ? [...filteredCurated] : [...rawCurated];
      if (zinePool.length > 1) {
        let bestIdx = 0;
        let bestScore = scoreEditorialHero(zinePool[0]);
        for (let i = 1; i < zinePool.length; i++) {
          const s = scoreEditorialHero(zinePool[i]);
          if (s > bestScore) {
            bestScore = s;
            bestIdx = i;
          }
        }
        if (bestIdx > 0) {
          const [hero] = zinePool.splice(bestIdx, 1);
          zinePool.unshift(hero);
        }
      }
      curated = zinePool;
      charts = nextCharts;

      renderRadars();
      renderZine();
      renderCharts();
      warmDiscoverCovers();
      hydrateInitialDeck(plat);

      if (radars.length || curated.length || charts.length) {
        try {
          sessionStorage.setItem(
            discoverCacheKey(plat),
            JSON.stringify({ ts: Date.now(), radars, curated, charts }),
          );
        } catch {
          /* quota ignore */
        }
      }
      await Promise.allSettled([mineTask, echoTask]);
    })().finally(() => {
      if (inFlightLoad === run) inFlightLoad = null;
    });

    inFlightLoad = run;
    return run;
  }

  // ===== 事件绑定 =====
  root.querySelector<HTMLButtonElement>("#dh-close")!.addEventListener("click", () => {
    cb.onPlayTick?.();
    controller.close();
  });

  root.querySelector<HTMLButtonElement>("#dh-mine-refresh")!.addEventListener("click", () => {
    cb.onPlayTick?.();
    for (const k of [...playlistTracksCache.keys()]) {
      if (k.includes(":mine:")) playlistTracksCache.delete(k);
    }
    void loadMyPlaylists(true);
    cb.onNotify?.("正在刷新我的歌单…");
  });

  root.querySelector<HTMLButtonElement>("#dh-refresh-all")!.addEventListener("click", () => {
    cb.onPlayTick?.();
    playlistTracksCache.clear();
    simiCache.clear();
    void loadAllData(true);
    cb.onNotify?.("正在刷新歌单广场全部内容…");
  });

  root.querySelector<HTMLButtonElement>("#dh-echo-shuffle")!.addEventListener("click", () => {
    cb.onPlayTick?.();
    void loadEchoForSeed(activeSeedId, true);
  });

  // ✦ 盲盒试听：随机从当前黑胶台或相似灵感池抽一首立即起播（尊重隐藏 VIP 过滤器）
  root.querySelector<HTMLButtonElement>("#dh-blindbox")!.addEventListener("click", () => {
    cb.onPlayTick?.();
    const rawPool: Track[] = [...echoTracks, ...activeDeck.tracks];
    const pool = cb.isTrackVisible ? rawPool.filter((t) => cb.isTrackVisible!(t)) : rawPool;
    if (!pool.length) {
      cb.onNotify?.(rawPool.length ? "当前池内均为已过滤曲目，可关闭隐藏 VIP 后再试" : "正在载入声景池，请稍候再抽盲盒");
      return;
    }
    const pick = pool[Math.floor(Math.random() * pool.length)];
    cb.onPlayTrack(pick, pool, "声景盲盒");
    cb.onNotify?.(`✦ 盲盒命中《${pick.name}》— ${pick.artist}`);
    renderStageTracks();
    renderEchoTracks();
  });

  const buildActiveDeckContext = (): DiscoverPlaylistContext | null => {
    if (!activeDeck.id || activeDeck.kind === "toplist") return null;
    const plat = activeDeck.platform ?? currentPlatform();
    const pid = activeDeck.rawId || (activeDeck.playlistId ? String(activeDeck.playlistId) : "");
    if (!pid) return null;
    return {
      platform: plat,
      id: pid,
      numericId: activeDeck.playlistId,
      listid: activeDeck.listid,
      dirid: activeDeck.dirid,
      name: activeDeck.title,
      owned: Boolean(activeDeck.owned && activeDeck.isUserPlaylist),
      isLikedList: Boolean(activeDeck.isLikedList),
    };
  };

  const playWholeDeck = () => {
    if (!activeDeck.tracks.length) return;
    cb.onPlayTick?.();
    cb.onPlayAll(activeDeck.tracks, activeDeck.title, activeDeck.playlistId, buildActiveDeckContext());
    renderStageTracks();
  };
  root.querySelector<HTMLButtonElement>("#dh-play-all")!.addEventListener("click", playWholeDeck);
  root.querySelector<HTMLElement>("#dh-sleeve-wrap")!.addEventListener("click", playWholeDeck);

  stageFilterEl.addEventListener("input", renderStageTracks);

  linerQuoteEl.addEventListener("click", () => {
    cb.onPlayTick?.();
    linerIdx = (linerIdx + 1) % LINER_NOTES.length;
    linerQuoteEl.classList.add("is-fading");
    window.clearTimeout(quoteSwapTimer);
    quoteSwapTimer = window.setTimeout(() => {
      linerQuoteEl.textContent = LINER_NOTES[linerIdx];
      linerQuoteEl.classList.remove("is-fading");
    }, 150);
  });

  // 顶栏频道物理滑块：单滑块丝滑 translateX 过渡 + 点击平滑滚动期间锁定 scroll-spy 杜绝回跳闪烁
  let navScrollLockUntil = 0;
  let currentNavId = "dh-sec-zine";

  const syncNavSlider = (instant = false) => {
    const active = root.querySelector<HTMLElement>('.dh-nav-btn[aria-current="true"]');
    if (!active || !navSliderEl) return;
    if (instant) navSliderEl.style.transition = "none";
    const w = active.offsetWidth;
    const l = active.offsetLeft;
    if (w > 0) {
      navSliderEl.style.width = `${w}px`;
      navSliderEl.style.transform = `translateX(${l}px)`;
      navSliderEl.style.opacity = "1";
    }
    if (instant) {
      void navSliderEl.offsetWidth;
      navSliderEl.style.transition = "";
    }
  };

  const setActiveNav = (targetId: string) => {
    if (currentNavId === targetId) return;
    currentNavId = targetId;
    root.querySelectorAll<HTMLButtonElement>("[data-dh-jump]").forEach((b) => {
      b.setAttribute("aria-current", String(b.dataset.dhJump === targetId));
    });
    syncNavSlider(false);
  };

  root.querySelectorAll<HTMLButtonElement>("[data-dh-jump]").forEach((btn) => {
    btn.addEventListener("click", () => {
      cb.onPlayTick?.();
      const targetId = btn.dataset.dhJump || "";
      navScrollLockUntil = performance.now() + 680;
      setActiveNav(targetId);
      const sec = root.querySelector<HTMLElement>(`#${targetId}`);
      if (sec) sec.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });

  // 滚动同步顶栏高亮频道（顺序：精选志 → 雷达 → 我的歌单 → 因你喜欢 → 排行榜）
  wallScrollEl.addEventListener(
    "scroll",
    () => {
      if (performance.now() < navScrollLockUntil) return;
      const ids = ["dh-sec-zine", "dh-sec-radar", "dh-sec-mine", "dh-sec-echo", "dh-sec-charts"];
      // 滚到最底部时自动选中最后一个「排行榜」
      const nearBottom =
        wallScrollEl.scrollTop + wallScrollEl.clientHeight >= wallScrollEl.scrollHeight - 24;
      let activeId = nearBottom ? ids[ids.length - 1] : ids[0];
      if (!nearBottom) {
        const top = wallScrollEl.scrollTop + 110;
        for (const id of ids) {
          const el = root.querySelector<HTMLElement>(`#${id}`);
          if (el && el.offsetTop <= top) activeId = id;
        }
      }
      setActiveNav(activeId);
    },
    { passive: true },
  );

  window.addEventListener("resize", () => {
    if (openState) syncNavSlider(true);
  }, { passive: true });

  mineFiltersEl.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-mine-filter]");
    if (!btn) return;
    const next = btn.dataset.mineFilter as "all" | "created" | "subscribed";
    if (next === myPlaylistsFilter) return;
    cb.onPlayTick?.();
    myPlaylistsFilter = next;
    myPlaylistsExpanded = false;
    renderMyPlaylists();
  });

  // 我的歌单点击 → 立即在左侧展台展开该歌单的具体歌曲（也支持快捷「▶」一键整单开播）
  const openMineDeckByIndex = (idx: number, autoPlay = false) => {
    const pl = myPlaylists[idx];
    if (!pl) return;
    userSelectedDeck = true;
    cb.onPlayTick?.();
    const deckId = `mine-${pl.rawId || pl.id}`;
    const p = selectPlaylistDeck({
      id: deckId,
      playlistId: pl.id,
      rawId: pl.rawId,
      listid: pl.listid,
      dirid: pl.dirid,
      owned: pl.owned,
      isLikedList: pl.isLikedList,
      isUserPlaylist: true,
      platform: pl.platform ?? currentPlatform(),
      kind: "playlist",
      tag: pl.tag || "MY PLAYLIST",
      title: pl.name,
      desc: pl.desc || "我的个人歌单",
      cover: pl.cover,
    });
    if (autoPlay) {
      void p.then(() => {
        if (activeDeck.id === deckId && activeDeck.tracks.length) {
          cb.onPlayAll(activeDeck.tracks, activeDeck.title, pl.id, buildActiveDeckContext());
          renderStageTracks();
        }
      });
    }
  };
  mineGridEl.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    if (target.closest("[data-dh-login]")) {
      cb.onPlayTick?.();
      cb.onOpenLogin?.(currentPlatform());
      return;
    }
    if (target.closest("[data-mine-expand]")) {
      cb.onPlayTick?.();
      myPlaylistsExpanded = !myPlaylistsExpanded;
      renderMyPlaylists();
      return;
    }
    const playBtn = target.closest<HTMLElement>("[data-mine-play]");
    if (playBtn) {
      e.stopPropagation();
      openMineDeckByIndex(Number(playBtn.dataset.minePlay), true);
      return;
    }
    const card = target.closest<HTMLElement>("[data-mine-idx]");
    if (!card) return;
    openMineDeckByIndex(Number(card.dataset.mineIdx), false);
  });
  mineGridEl.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const card = (e.target as HTMLElement).closest<HTMLElement>("[data-mine-idx]");
    if (!card || (e.target as HTMLElement).closest("[data-mine-play]")) return;
    e.preventDefault();
    openMineDeckByIndex(Number(card.dataset.mineIdx), false);
  });
  // 极端 CDN 异常或外链失联时，优雅切换为实底实体封套，绝不展示浏览器原生裂图图标
  mineGridEl.addEventListener(
    "error",
    (e) => {
      const img = e.target;
      if (!(img instanceof HTMLImageElement)) return;
      const sleeve = img.closest<HTMLElement>(".dh-crate-sleeve");
      const card = img.closest<HTMLElement>(".dh-crate-card");
      if (!sleeve) return;
      img.remove();
      sleeve.classList.add("is-emblem-cover");
      if (!sleeve.querySelector(".dh-crate-emblem")) {
        const name = card?.querySelector(".dh-crate-name")?.textContent || "";
        sleeve.insertAdjacentHTML("afterbegin", emblemHtmlForPlaylist(name));
      }
    },
    true,
  );

  // 雷达点击 → 送入左半屏黑胶台
  radarShelfEl.addEventListener("click", (e) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>("[data-radar-idx]");
    if (!card) return;
    const item = radars[Number(card.dataset.radarIdx)];
    if (!item) return;
    userSelectedDeck = true;
    cb.onPlayTick?.();
    void selectPlaylistDeck({
      id: `radar-${item.id}`,
      playlistId: item.id,
      rawId: item.rawId,
      platform: item.platform ?? currentPlatform(),
      kind: "playlist",
      tag: item.tag || "RADAR",
      title: item.name,
      desc: item.desc || fmtPlayCount(item.playCount) || "雷达专属频段",
      cover: item.cover,
    });
  });

  // 红心种子胶囊点击
  seedStripEl.addEventListener("click", (e) => {
    const pill = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-dh-seed]");
    if (!pill) return;
    cb.onPlayTick?.();
    const raw = pill.dataset.dhSeed;
    void loadEchoForSeed(raw === "all" ? "all" : Number(raw), false);
  });

  // 因你喜欢曲目行点击 / 收藏
  echoGridEl.addEventListener("click", (e) => {
    const likeBtn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-echo-like]");
    if (likeBtn) {
      e.stopPropagation();
      const t = echoTracks[Number(likeBtn.dataset.echoLike)];
      if (t) {
        cb.onToggleLike(t);
        renderEchoTracks();
        renderStageTracks();
      }
      return;
    }
    const row = (e.target as HTMLElement).closest<HTMLElement>("[data-echo-idx]");
    if (!row) return;
    const t = echoTracks[Number(row.dataset.echoIdx)];
    if (!t) return;
    cb.onPlayTick?.();
    cb.onPlayTrack(t, echoTracks, "因你喜欢");
    renderEchoTracks();
    renderStageTracks();
  });

  // 精选画报歌单点击 → 支持一键直播或送入左半屏黑胶台
  zineGridEl.addEventListener("click", (e) => {
    const playTrigger = (e.target as HTMLElement).closest<HTMLElement>("[data-zine-play]");
    if (playTrigger) {
      e.stopPropagation();
      const pl = curated[Number(playTrigger.dataset.zinePlay)];
      if (!pl) return;
      userSelectedDeck = true;
      cb.onPlayTick?.();
      void selectPlaylistDeck({
        id: `zine-${pl.id}`,
        playlistId: pl.id,
        rawId: pl.rawId,
        platform: pl.platform ?? currentPlatform(),
        kind: "playlist",
        tag: pl.tag || "CURATED",
        title: pl.name,
        desc: pl.desc || fmtPlayCount(pl.playCount) || "编辑精选歌单",
        cover: pl.cover,
      }).then(() => {
        if (activeDeck.playlistId === pl.id && activeDeck.tracks.length) {
          cb.onPlayAll(activeDeck.tracks, activeDeck.title, pl.id);
          renderStageTracks();
        }
      });
      return;
    }
    const card = (e.target as HTMLElement).closest<HTMLElement>("[data-zine-idx]");
    if (!card) return;
    const pl = curated[Number(card.dataset.zineIdx)];
    if (!pl) return;
    userSelectedDeck = true;
    cb.onPlayTick?.();
    void selectPlaylistDeck({
      id: `zine-${pl.id}`,
      playlistId: pl.id,
      rawId: pl.rawId,
      platform: pl.platform ?? currentPlatform(),
      kind: "playlist",
      tag: pl.tag || "CURATED",
      title: pl.name,
      desc: pl.desc || fmtPlayCount(pl.playCount) || "编辑精选歌单",
      cover: pl.cover,
    });
  });

  // 排行榜海报带 & 风格文字墙点击 → 送入左半屏黑胶台
  const onChartClick = (e: Event) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>("[data-chart-idx]");
    if (!card) return;
    const ch = charts[Number(card.dataset.chartIdx)];
    if (!ch) return;
    userSelectedDeck = true;
    cb.onPlayTick?.();
    void selectPlaylistDeck({
      id: `chart-${ch.id}`,
      playlistId: ch.id,
      rawId: ch.rawId,
      platform: ch.platform ?? currentPlatform(),
      kind: "toplist",
      tag: ch.updateFrequency || "OFFICIAL CHART",
      title: ch.name,
      desc: ch.description || "官方实时热门榜单",
      cover: ch.cover,
    });
  };
  chartRibbonsEl.addEventListener("click", onChartClick);
  typoWallEl.addEventListener("click", onChartClick);

  // 左半屏黑胶台曲目列表点击 / 收藏 / 移出歌单
  stageTracksEl.addEventListener("click", (e) => {
    const removeBtn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-dh-remove]");
    if (removeBtn) {
      e.stopPropagation();
      const id = Number(removeBtn.dataset.dhRemove);
      const t = activeDeck.tracks.find((item) => item.id === id);
      const ctx = buildActiveDeckContext();
      if (t && ctx && ctx.owned && cb.onRemoveFromPlaylist) {
        removeBtn.disabled = true;
        void cb.onRemoveFromPlaylist(t, ctx).then((ok) => {
          if (ok && activeDeck.id) {
            const rowEl = removeBtn.closest<HTMLElement>(".dh-track-row");
            const finalize = () => {
              activeDeck.tracks = activeDeck.tracks.filter((item) => item.id !== id);
              const plat = activeDeck.platform ?? currentPlatform();
              const key = `${plat}:${activeDeck.kind ?? "playlist"}:${activeDeck.isUserPlaylist ? `mine:${activeDeck.listid || ""}:` : ""}${activeDeck.rawId || activeDeck.playlistId}`;
              playlistTracksCache.set(key, activeDeck.tracks.slice());
              renderStageTracks();
            };
            if (rowEl) {
              rowEl.classList.add("is-removing");
              window.setTimeout(finalize, 205);
            } else {
              finalize();
            }
          } else {
            removeBtn.disabled = false;
          }
        });
      }
      return;
    }
    const likeBtn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-dh-like]");
    if (likeBtn) {
      e.stopPropagation();
      const id = Number(likeBtn.dataset.dhLike);
      const t = activeDeck.tracks.find((item) => item.id === id);
      if (t) {
        cb.onToggleLike(t);
        renderStageTracks();
        renderEchoTracks();
      }
      return;
    }
    const row = (e.target as HTMLElement).closest<HTMLElement>("[data-deck-track]");
    if (!row) return;
    const id = Number(row.dataset.deckTrack);
    const t = activeDeck.tracks.find((item) => item.id === id);
    if (!t) return;
    cb.onPlayTick?.();
    cb.onPlayTrack(t, activeDeck.tracks, activeDeck.title, buildActiveDeckContext());
    renderStageTracks();
    renderEchoTracks();
  });

  stageTracksEl.addEventListener("contextmenu", (e) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>("[data-deck-track]");
    if (!row || !cb.onTrackContextMenu) return;
    const id = Number(row.dataset.deckTrack);
    const t = activeDeck.tracks.find((item) => item.id === id);
    if (!t) return;
    e.preventDefault();
    cb.onTrackContextMenu(e, t, buildActiveDeckContext());
  });

  const controller: DiscoverHubController = {
    get isOpen() {
      return openState;
    },
    open(opts?: { silent?: boolean; fromDetail?: boolean }) {
      if (openState) return;
      if (closeTimer !== undefined) {
        window.clearTimeout(closeTimer);
        closeTimer = undefined;
      }
      if (openRaf1 !== undefined) {
        cancelAnimationFrame(openRaf1);
        openRaf1 = undefined;
      }
      if (openRaf2 !== undefined) {
        cancelAnimationFrame(openRaf2);
        openRaf2 = undefined;
      }
      if (transitionEndTimer !== undefined) {
        window.clearTimeout(transitionEndTimer);
        transitionEndTimer = undefined;
      }
      if (prewarmClearTimer !== undefined) {
        window.clearTimeout(prewarmClearTimer);
        prewarmClearTimer = undefined;
      }
      if (prewarmFetchTimer !== undefined) {
        window.clearTimeout(prewarmFetchTimer);
        prewarmFetchTimer = undefined;
      }
      const alreadyLaidOut = !root.hidden;
      openState = true;
      openingTransitionActive = false;
      pendingTransitionRender = false;
      pendingRenderKeys.clear();
      root.classList.remove("is-diving-to-detail");
      root.classList.remove("is-prewarmed");
      root.classList.add("is-transitioning");
      if (opts?.fromDetail) root.classList.add("is-returning-from-detail");
      else root.classList.remove("is-returning-from-detail");
      // 优先通知外层暂停 3D WebGL 渲染，让出主线程与 GPU 帧预算
      cb.onStateChange?.(true, Boolean(opts?.silent));
      // 预载命中时 0 innerHTML 重建，仅原地同步当前播放/喜欢高亮
      renderStageTracks();
      renderEchoTracks();
      // 全量入场渲染闸门：整个 360ms 双拍推入期内屏蔽全部异步列表重建/像素取色/封面解码，彻底杜绝中途掉帧
      openingTransitionActive = true;
      root.hidden = false;
      document.body.classList.add("discover-hub-open");
      const flushQueuedRenders = () => {
        if (!openState || openingTransitionActive) return;
        const keys = [...pendingRenderKeys];
        pendingRenderKeys.clear();
        pendingTransitionRender = false;
        // 分两帧落盘：先画首屏可见的左展台 + 精选志 + 雷达，次帧再落折叠区，零卡顿
        if (keys.includes("stage")) renderStageTracks();
        if (keys.includes("zine")) renderZine();
        if (keys.includes("radars")) renderRadars();
        if (pendingAmbientColor) {
          const c = pendingAmbientColor;
          pendingAmbientColor = null;
          commitAmbientColor(c);
        }
        const deferred = keys.filter((k) => k === "mine" || k === "seeds" || k === "echo" || k === "charts" || k === "warm");
        if (deferred.length) {
          requestAnimationFrame(() => {
            if (!openState || openingTransitionActive) return;
            if (deferred.includes("mine")) renderMyPlaylists();
            if (deferred.includes("seeds")) renderSeeds();
            if (deferred.includes("echo")) renderEchoTracks();
            if (deferred.includes("charts")) renderCharts();
            if (deferred.includes("warm")) warmDiscoverCovers();
          });
        }
      };
      const startGlide = () => {
        if (!openState) return;
        root.classList.remove("is-returning-from-detail");
        root.classList.add("is-open");
        transitionEndTimer = window.setTimeout(() => {
          transitionEndTimer = undefined;
          openingTransitionActive = false;
          root.classList.remove("is-transitioning");
          flushQueuedRenders();
          if (!loadedOnce || loadedPlatform !== currentPlatform()) {
            void loadAllData(false);
          }
        }, 410);
      };
      if (alreadyLaidOut) {
        // 已由悬停预热或同会话缓存在布局树中：单帧直接交给 GPU 合成器双拍丝滑推入
        openRaf1 = requestAnimationFrame(() => {
          openRaf1 = undefined;
          startGlide();
        });
      } else {
        // 冷启动无悬停直开（如快捷键）：双 rAF 分离首帧布局/滑块测量与次帧 GPU 合成推入
        openRaf1 = requestAnimationFrame(() => {
          openRaf1 = undefined;
          if (!openState) return;
          syncNavSlider(true);
          openRaf2 = requestAnimationFrame(() => {
            openRaf2 = undefined;
            startGlide();
          });
        });
      }
    },
    close(opts?: { silent?: boolean; transition?: "default" | "dive" }) {
      if (!openState) return;
      openState = false;
      openingTransitionActive = false;
      pendingTransitionRender = false;
      pendingRenderKeys.clear();
      if (openRaf1 !== undefined) {
        cancelAnimationFrame(openRaf1);
        openRaf1 = undefined;
      }
      if (openRaf2 !== undefined) {
        cancelAnimationFrame(openRaf2);
        openRaf2 = undefined;
      }
      if (transitionEndTimer !== undefined) {
        window.clearTimeout(transitionEndTimer);
        transitionEndTimer = undefined;
      }
      const isDive = opts?.transition === "dive";
      root.classList.remove("is-returning-from-detail");
      root.classList.remove("is-prewarmed");
      root.classList.add("is-transitioning");
      if (isDive) root.classList.add("is-diving-to-detail");
      else root.classList.remove("is-diving-to-detail");
      root.classList.remove("is-open");
      document.body.classList.remove("discover-hub-open");
      cb.onStateChange?.(false, Boolean(opts?.silent));
      closeTimer = window.setTimeout(() => {
        if (!openState) {
          // 前台关闭保留 visibility: hidden 布局缓存并撤掉 will-change（零 GPU 层驻留），再次点开秒进无卡顿；退入托盘由 hibernate() 彻底 display: none 回收
          root.classList.remove("is-diving-to-detail");
          root.classList.remove("is-transitioning");
        }
        closeTimer = undefined;
      }, isDive ? 380 : 250);
    },
    toggle() {
      if (openState) controller.close();
      else controller.open();
    },
    prewarmLayer() {
      if (openState) return;
      if (prewarmClearTimer !== undefined) {
        window.clearTimeout(prewarmClearTimer);
      }
      const wasHidden = root.hidden;
      root.hidden = false;
      root.classList.add("is-prewarmed");
      if (wasHidden) {
        requestAnimationFrame(() => {
          if (!openState && !root.hidden) syncNavSlider(true);
        });
      }
      // 悬停超过 220ms 才异步预拉数据（避免刚悬停 100ms 就立刻点击时，网络响应在入场过渡中途撞车）
      if (!loadedOnce || loadedPlatform !== currentPlatform()) {
        if (prewarmFetchTimer !== undefined) window.clearTimeout(prewarmFetchTimer);
        prewarmFetchTimer = window.setTimeout(() => {
          prewarmFetchTimer = undefined;
          if (!openingTransitionActive) controller.prefetch(false);
        }, 220);
      }
      prewarmClearTimer = window.setTimeout(() => {
        prewarmClearTimer = undefined;
        if (!openState) root.classList.remove("is-prewarmed");
      }, 3000);
    },
    hibernate() {
      if (prewarmClearTimer !== undefined) {
        window.clearTimeout(prewarmClearTimer);
        prewarmClearTimer = undefined;
      }
      if (prewarmFetchTimer !== undefined) {
        window.clearTimeout(prewarmFetchTimer);
        prewarmFetchTimer = undefined;
      }
      const tideBackdrop = document.getElementById("dh-tide-backdrop") as HTMLElement | null;
      if (tideBackdrop) {
        tideBackdrop.style.opacity = "0";
        tideBackdrop.style.display = "none";
      }
      if (openState) return;
      root.classList.remove("is-prewarmed");
      root.classList.remove("is-transitioning");
      root.hidden = true;
    },
    prefetch(force = false) {
      if (force) {
        try {
          sessionStorage.removeItem(discoverCacheKey(currentPlatform()));
        } catch {
          /* ignore */
        }
      }
      void loadAllData(force);
    },
    refreshUserPlaylists(force = false) {
      void loadMyPlaylists(force);
    },
    refreshPlayingState() {
      if (!openState) return;
      renderStageTracks();
      renderEchoTracks();
    },
    prunePlaylistTrack(trackId: number, ctx?: DiscoverPlaylistContext | null) {
      for (const [key, list] of playlistTracksCache.entries()) {
        if (!list.some((item) => item.id === trackId)) continue;
        if (ctx) {
          const matchesPlat = key.startsWith(`${ctx.platform}:`);
          const matchesId =
            (ctx.id && key.includes(String(ctx.id))) ||
            (ctx.numericId && key.includes(String(ctx.numericId))) ||
            (ctx.listid && key.includes(String(ctx.listid))) ||
            Boolean(ctx.isLikedList);
          if (!matchesPlat || !matchesId) continue;
        }
        playlistTracksCache.set(
          key,
          list.filter((item) => item.id !== trackId),
        );
      }
      if (activeDeck.tracks.some((item) => item.id === trackId)) {
        const deckMatches =
          !ctx ||
          (activeDeck.platform === ctx.platform &&
            (String(activeDeck.rawId ?? activeDeck.playlistId ?? "") === String(ctx.id) ||
              (ctx.numericId && activeDeck.playlistId === ctx.numericId) ||
              (ctx.listid && activeDeck.listid === ctx.listid) ||
              Boolean(ctx.isLikedList && activeDeck.isLikedList)));
        if (deckMatches) {
          activeDeck.tracks = activeDeck.tracks.filter((item) => item.id !== trackId);
          if (openState) renderStageTracks();
        }
      }
    },
    dispose() {
      clearWarmedImages();
      root.remove();
    },
  };

  return controller;
}
