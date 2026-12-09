/**
 * 本机音乐服务胶水层（只做前端调用）。
 * 默认接口：http://localhost:3000（可用 ?api= 覆盖）
 * 不包含登录、签名、解密；接口由用户本机服务提供。
 */
import {
  getKugouTrackById,
  getQqTrackById,
  getSpotifyTrackById,
  kugouFetchKrcLyric,
  kugouSearchSongs,
  platformOfTrackId,
  qqFetchLyric,
  qqSearchSongs,
  registerKugouTrack,
  registerQqTrack,
  registerSpotifyTrack,
  spotifyFetchLyric,
  spotifySearchSongs,
} from "./providers";

export type LoginState = { hasCookie: boolean; nickname: string | null };

export type LoginProfile = { nickname: string | null; avatarUrl: string | null };

/** 头像 + 昵称：登录卡片和顶部按钮共用；拿不到就返回空 */
export async function loginProfile(): Promise<LoginProfile> {
  const cookie = localStorage.getItem("cookie");
  if (!cookie) return { nickname: null, avatarUrl: null };
  try {
    const data = await api<{
      data?: { profile?: { nickname?: string; avatarUrl?: string } | null };
    }>("/login/status", { timestamp: String(Date.now()) });
    const profile = data?.data?.profile;
    return { nickname: profile?.nickname ?? null, avatarUrl: profile?.avatarUrl ?? null };
  } catch {
    return { nickname: null, avatarUrl: null };
  }
}

/** 只读登录状态：cookie 是否存在 + 服务是否认得它。不做任何登录动作。 */
export async function loginState(): Promise<LoginState> {
  const cookie = localStorage.getItem("cookie");
  if (!cookie) return { hasCookie: false, nickname: null };
  try {
    const data = await api<{ data?: { profile?: { nickname?: string } | null } }>("/login/status", {
      timestamp: String(Date.now()),
    });
    return { hasCookie: true, nickname: data?.data?.profile?.nickname ?? null };
  } catch {
    return { hasCookie: true, nickname: null };
  }
}

export type Track = {
  id: number;
  name: string;
  artist: string;
  album: string;
  duration: number;
  cover?: string;
  /** 收费类型：1=VIP 4=付费专辑 8=低音质免费 */
  fee?: number;
};

export type LrcWord = { text: string; startTime: number; endTime: number };
export type LrcTimingSource = "yrc" | "ttml" | "qrc" | "krc" | "klyric" | "lrc";
export type LrcFetchMeta = { name?: string; artist?: string; album?: string; duration?: number; bypassManualOverride?: boolean };
export type Lrc = {
  t: number;
  end?: number;
  text: string;
  trans?: string;
  words?: LrcWord[];
  timingSource?: LrcTimingSource;
  /** 标记该行来自无时间戳纯文本降级估算 */
  untimed?: boolean;
};

// 默认走同源代理 /ne（vite 转发到本机 3000），这样登录态 cookie 会自动带上
/**
 * API 基地址，优先级：`?api=` 参数 > Electron preload 注入的 `window.__API_BASE__` > 同源 `/ne` 代理。
 * 打包成桌面应用后没有 Vite 代理，由主进程起服务并把绝对地址注入进来。
 */
declare global {
  interface Window {
    __API_BASE__?: string;
  }
}
const injectedBase = typeof window === "undefined" ? undefined : window.__API_BASE__;
const API = new URLSearchParams(location.search).get("api") || injectedBase || "/ne";

const COOKIE_ATTR_RE = /^(max-age|expires|path|domain|samesite|httponly|secure|priority)$/i;

/** 清洗网易云原始 Set-Cookie 串：剥离重复的 Max-Age/Expires/Path 属性，只保留有效键值对，避免 4KB+ 超长 URL 触发代理/TLS 断连 */
export function compactNeteaseCookie(raw: string | null): string {
  if (!raw) return "";
  const kv = new Map<string, string>();
  for (const part of raw.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!key || COOKIE_ATTR_RE.test(key)) continue;
    if (!val && kv.has(key)) continue;
    kv.set(key, val);
  }
  const out: string[] = [];
  for (const [k, v] of kv) {
    if (v) out.push(`${k}=${v}`);
  }
  return out.join("; ");
}

/** 拼出带登录 cookie 的完整接口地址；登录二维码这类裸 fetch 也走这里 */
export function apiUrl(path: string, params: Record<string, string> = {}): string {
  const url = new URL(API + path, location.origin);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  // 登录态来自扫码登录后写入的 localStorage.cookie（清洗冗余属性，防止超长请求头/URL 引发 502）
  const cookie = compactNeteaseCookie(localStorage.getItem("cookie"));
  if (cookie) url.searchParams.set("cookie", cookie);
  return url.toString();
}

async function api<T>(path: string, params: Record<string, string>, timeoutMs = 8500): Promise<T> {
  let lastErr: unknown;
  // 针对偶发 TLS 握手断连（HTTP 502/503/504）自动静默重试最多 2 次
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(apiUrl(path, params), { credentials: "omit", signal: controller.signal });
      if (res.ok) return (await res.json()) as T;
      lastErr = new Error(`${path} → HTTP ${res.status}`);
      if (res.status !== 502 && res.status !== 503 && res.status !== 504) {
        throw lastErr;
      }
    } catch (err) {
      lastErr = err;
      if (err instanceof Error && /HTTP (4\d\d|500)/.test(err.message)) throw err;
    } finally {
      window.clearTimeout(timer);
    }
    if (attempt < 2) {
      await new Promise((r) => window.setTimeout(r, 320 * (attempt + 1)));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(`${path} → 请求失败`);
}

export async function searchSongs(keywords: string, limit = 30): Promise<Track[]> {
  // 优先走 /cloudsearch：一次直接带回真实专辑封面 (al.picUrl)、fee 与时长
  let songs: any[] = [];
  try {
    const data = await api<{ result?: { songs?: any[] } }>("/cloudsearch", {
      keywords,
      limit: String(limit),
      type: "1",
    });
    songs = data?.result?.songs ?? [];
  } catch {
    songs = [];
  }
  if (!songs.length) {
    const fallback = await api<{ result?: { songs?: any[] } }>("/search", {
      keywords,
      limit: String(limit),
    });
    songs = fallback?.result?.songs ?? [];
  }
  return songs.map((s) => ({
    id: s.id,
    name: s.name,
    artist: (s.ar ?? s.artists ?? []).map((a: { name: string }) => a.name).join(" / "),
    album: s.al?.name ?? s.album?.name ?? "",
    duration: (s.dt ?? s.duration ?? 0) / 1000,
    cover: s.al?.picUrl ?? s.album?.picUrl ?? undefined,
    fee: typeof s.fee === "number" ? s.fee : undefined,
  }));
}


// ---- 播放设置：音质 / 循环模式 ----
/** 网易云真实的音质档位（对应 /song/url/v1 的 level 参数） */
export type QualityLevel = "standard" | "higher" | "exhigh" | "lossless" | "hires" | "jymaster" | "jyeffect";

export type QualityOption = {
  key: QualityLevel;
  label: string;
  hint: string;
  /** 该档位需要会员时标注 */
  vip?: "VIP" | "SVIP";
};

export const QUALITY_LEVELS: readonly QualityOption[] = [
  { key: "standard", label: "标准", hint: "128k" },
  { key: "higher", label: "较高", hint: "192k" },
  { key: "exhigh", label: "极高", hint: "320k" },
  { key: "lossless", label: "无损", hint: "FLAC", vip: "VIP" },
  { key: "hires", label: "Hi-Res", hint: "24bit", vip: "SVIP" },
  { key: "jymaster", label: "超清母带", hint: "Master", vip: "SVIP" },
] as const;

export type LoopMode = "列表循环" | "单曲循环" | "随机播放" | "顺序播放";export const LOOP_MODES: LoopMode[] = ["列表循环", "单曲循环", "随机播放", "顺序播放"];

export type NeteaseQualityPref = "auto" | QualityLevel;

const QUALITY_STORAGE_KEY = "rhine-quality";
const QUALITY_PREF_V2_KEY = "rhine-quality-v2";

function readNeteaseQualityPref(): NeteaseQualityPref {
  try {
    const savedV2 = localStorage.getItem(QUALITY_PREF_V2_KEY);
    if (savedV2 === "auto") return "auto";
    if (savedV2 && QUALITY_LEVELS.some((option) => option.key === savedV2)) {
      return savedV2 as QualityLevel;
    }
  } catch {
    /* 隐私模式下 localStorage 可能不可用 */
  }
  // 首次迁移至 v2：默认启用「自动 · 最高可用」，洗清旧版单曲降级误写进 rhine-quality 的低档残留
  return "auto";
}

function indexForQualityKey(key: QualityLevel): number {
  const index = QUALITY_LEVELS.findIndex((option) => option.key === key);
  return index >= 0 ? index : 2;
}

let neteaseQualityPref: NeteaseQualityPref = readNeteaseQualityPref();
let qualityIndex = neteaseQualityPref === "auto" ? 2 : indexForQualityKey(neteaseQualityPref);
let loopIndex = 0; // 默认列表循环

export const getNeteaseQualityPref = (): NeteaseQualityPref => neteaseQualityPref;
export const isNeteaseQualityAuto = (): boolean => neteaseQualityPref === "auto";

export function setNeteaseQualityPref(pref: NeteaseQualityPref): NeteaseQualityPref {
  const normalized: NeteaseQualityPref =
    pref === "auto" || QUALITY_LEVELS.some((o) => o.key === pref) ? pref : "auto";
  neteaseQualityPref = normalized;
  if (normalized !== "auto") {
    qualityIndex = indexForQualityKey(normalized);
  }
  try {
    localStorage.setItem(QUALITY_PREF_V2_KEY, normalized);
    if (normalized === "auto") {
      localStorage.removeItem(QUALITY_STORAGE_KEY);
    } else {
      localStorage.setItem(QUALITY_STORAGE_KEY, normalized);
    }
  } catch {
    /* 忽略写入失败 */
  }
  return neteaseQualityPref;
}

/** 网易云单曲目标音质计算：绝不覆写持久偏好，每次切歌按「偏好上限 ∩ 本曲最高可用 ∩ 账号权限上限」实时计算 */
export function resolveNeteaseTargetLevel(opts: {
  pref?: NeteaseQualityPref;
  accountTier?: AccountTier;
  songMax?: { max: string; playable: string } | null;
}): QualityLevel {
  const pref = opts.pref ?? neteaseQualityPref;
  const tier = opts.accountTier ?? "unknown";
  const tierCapIdx =
    tier === "svip"
      ? QUALITY_LEVELS.length - 1
      : tier === "vip"
        ? indexForQualityKey("lossless")
        : tier === "none"
          ? indexForQualityKey("exhigh")
          : QUALITY_LEVELS.length - 1;

  let desiredIdx = pref === "auto" ? tierCapIdx : indexForQualityKey(pref);
  if (tier !== "unknown") {
    desiredIdx = Math.min(desiredIdx, tierCapIdx);
  }

  const songTarget = opts.songMax?.playable || opts.songMax?.max;
  if (songTarget) {
    let songIdx = QUALITY_LEVELS.findIndex((o) => o.key === songTarget);
    if (songIdx < 0 && (songTarget === "jyeffect" || songTarget === "sky")) {
      songIdx = indexForQualityKey("hires");
    }
    if (songIdx >= 0) {
      desiredIdx = Math.min(desiredIdx, songIdx);
    }
  }

  return QUALITY_LEVELS[Math.max(0, Math.min(QUALITY_LEVELS.length - 1, desiredIdx))].key;
}

export const currentQuality = () => QUALITY_LEVELS[qualityIndex];
export const qualityIndexValue = () => qualityIndex;

export function setQualityIndex(index: number): QualityOption {
  const clamped = Math.max(0, Math.min(QUALITY_LEVELS.length - 1, index));
  qualityIndex = clamped;
  setNeteaseQualityPref(QUALITY_LEVELS[clamped].key);
  return QUALITY_LEVELS[clamped];
}

export const currentLoop = (): LoopMode => LOOP_MODES[loopIndex];

export function cycleQuality(): string {
  const next = setQualityIndex((qualityIndex + 1) % QUALITY_LEVELS.length);
  return next.label;
}

export function cycleLoop(): LoopMode {
  loopIndex = (loopIndex + 1) % LOOP_MODES.length;
  return LOOP_MODES[loopIndex];
}

/** 直接指定循环模式（播放条的循环菜单用） */
export function setLoopMode(mode: LoopMode): LoopMode {
  const index = LOOP_MODES.indexOf(mode);
  if (index >= 0) loopIndex = index;
  return currentLoop();
}

export const nextLoopFromEnd = (): LoopMode => LOOP_MODES[loopIndex];

/** 接口实际返回的档位名（可能比请求的低，例如母带回落成沉浸环绕） */
const LEVEL_LABELS: Record<string, string> = {
  standard: "标准",
  higher: "较高",
  exhigh: "极高",
  lossless: "无损",
  hires: "Hi-Res",
  jymaster: "超清母带",
  jyeffect: "沉浸环绕",
  sky: "沉浸音效",
};

export const qualityLabelOf = (level?: string): string | null =>
  level ? (LEVEL_LABELS[level] ?? level) : null;

export type ResolvedAudio = {
  url: string | null;
  /** 本次发起请求的目标档位 */
  requestedLevel?: QualityLevel;
  /** 服务端实际返回的档位（可能低于请求，例如 jymaster 回落成 hires/lossless/jyeffect） */
  level?: string;
  /** 只是试听片段（该档位需要会员） */
  trial?: boolean;
  /** 试听片段在原曲中的起始秒数（来自 freeTrialInfo.start，用于精准对齐歌词时间轴） */
  trialStart?: number;
  /** 试听片段在原曲中的结束秒数（来自 freeTrialInfo.end，用于进度条试听上限圆点与防越界卡死） */
  trialEnd?: number;
  /** 服务端上报的实际流时长（秒，辅助检测缺失 freeTrialInfo 的截断试听流） */
  streamDurationSec?: number;
  br?: number;
  /** 明确检测到当前平台登录已失效 */
  authExpired?: boolean;
};

/** 老接口的 br 映射：新版本机服务没有 /song/url/v1 时退回这里 */
const LEGACY_BR: Record<QualityLevel, number> = {
  standard: 128000,
  higher: 192000,
  exhigh: 320000,
  lossless: 999000,
  hires: 1999000,
  jymaster: 1999000,
  jyeffect: 1999000,
};

/** 服务端在某个档位没给完整文件时，按这个顺序往下找 */
const FALLBACK_ORDER: QualityLevel[] = ["exhigh", "higher", "standard"];

export function extractTrialRange(info: unknown): { start: number; end: number } {
  if (!info || typeof info !== "object") return { start: 0, end: 0 };
  const rawStart = Number((info as { start?: unknown }).start);
  const rawEnd = Number((info as { end?: unknown }).end);
  const start = Number.isFinite(rawStart) && rawStart > 0 ? rawStart : 0;
  const end = Number.isFinite(rawEnd) && rawEnd > start ? rawEnd : 0;
  return { start, end };
}

/** 仅当 freeTrialInfo 含有效试听窗口（end > start）时判定为试听，避免空对象 `{}` / `{start:0,end:0}` 误把完整流标成试听 */
export function isNeteaseTrialPayload(info: unknown, range = extractTrialRange(info)): boolean {
  if (range.end > range.start) return true;
  if (!info || typeof info !== "object") return false;
  const rawEnd = Number((info as { end?: unknown }).end);
  return Number.isFinite(rawEnd) && rawEnd > 0;
}

function extractTrialStart(info: unknown): number {
  return extractTrialRange(info).start;
}

async function requestLevelV1(id: number, key: QualityLevel): Promise<ResolvedAudio | null> {
  try {
    const data = await api<{
      data?: Array<{ url: string | null; br?: number; level?: string; time?: number; freeTrialInfo?: unknown }>;
    }>("/song/url/v1", {
      id: String(id),
      level: key,
    });
    const item = data?.data?.[0];
    if (!item?.url) return null;
    const range = extractTrialRange(item.freeTrialInfo);
    const isTrial = isNeteaseTrialPayload(item.freeTrialInfo, range);
    const streamDurationSec = Number(item.time) > 0 ? Number(item.time) / 1000 : 0;
    return {
      url: item.url,
      level: item.level ?? key,
      trial: isTrial,
      ...(range.start > 0 ? { trialStart: range.start } : {}),
      ...(range.end > range.start ? { trialEnd: range.end } : {}),
      ...(streamDurationSec > 0 ? { streamDurationSec } : {}),
      br: item.br,
    };
  } catch {
    return null;
  }
}

/**
 * 取播放地址（秒切歌 + 完整逐档向下兜底）：
 * 1) 按本曲目标档位 targetLevel 请求一次，拿到非试听完整流立刻返回（1 RTT）；
 * 2) 若首档返回 trial=true 或无地址，并行探测 targetLevel 以下全部低档（jymaster→hires→lossless→exhigh→higher→standard，绝不跨级跳过 hires/lossless/higher），1 RTT 取最高可用完整流；
 * 3) 永不改写全局用户音质偏好。
 */
export async function resolveAudio(
  id: number,
  hint?: { fee?: number; accountTier?: "none" | "vip" | "svip" | "unknown"; targetLevel?: QualityLevel },
): Promise<ResolvedAudio> {
  const directStandardForTrial = hint?.fee === 1 && hint?.accountTier === "none";
  const requested: QualityLevel = directStandardForTrial
    ? "standard"
    : hint?.targetLevel ??
      resolveNeteaseTargetLevel({
        pref: neteaseQualityPref,
        accountTier: hint?.accountTier ?? "unknown",
      });
  const requestedIdx = Math.max(0, QUALITY_LEVELS.findIndex((o) => o.key === requested));
  const first = await requestLevelV1(id, requested);
  if (first && !first.trial) return { ...first, requestedLevel: requested };

  const lowerKeys: QualityLevel[] = [];
  for (let index = requestedIdx - 1; index >= 0; index -= 1) {
    lowerKeys.push(QUALITY_LEVELS[index].key);
  }

  if (first?.trial) {
    if (requested === "standard" || directStandardForTrial || hint?.fee === 4) {
      return { ...first, requestedLevel: requested };
    }
    if (lowerKeys.length > 0) {
      const results = await Promise.all(lowerKeys.map((k) => requestLevelV1(id, k)));
      const fullHit = results.find((r) => r && !r.trial);
      if (fullHit) return { ...fullHit, requestedLevel: requested };
    }
    return { ...first, requestedLevel: requested };
  }

  // 首档无地址：并行探测目标档以下全部可用低档（最多 5 档，1 RTT 收敛，绝不跳过 Hi-Res/无损/较高）
  if (lowerKeys.length > 0) {
    const results = await Promise.all(lowerKeys.map((k) => requestLevelV1(id, k)));
    const fullHit = results.find((r) => r && !r.trial);
    if (fullHit) return { ...fullHit, requestedLevel: requested };
    const trialHit = results.find((r) => r && r.url);
    if (trialHit) return { ...trialHit, requestedLevel: requested };
  }
  // 老接口兜底（本机服务版本较旧时）
  try {
    const legacy = await api<{
      data?: Array<{ url: string | null; br?: number; time?: number; freeTrialInfo?: unknown }>;
    }>("/song/url", {
      id: String(id),
      br: String(LEGACY_BR[requested]),
    });
    const item = legacy?.data?.[0];
    const range = extractTrialRange(item?.freeTrialInfo);
    const isTrial = isNeteaseTrialPayload(item?.freeTrialInfo, range);
    const streamDurationSec = Number(item?.time) > 0 ? Number(item!.time) / 1000 : 0;
    if (item?.url) {
      return {
        url: item.url,
        requestedLevel: requested,
        level: requested,
        trial: isTrial,
        ...(range.start > 0 ? { trialStart: range.start } : {}),
        ...(range.end > range.start ? { trialEnd: range.end } : {}),
        ...(streamDurationSec > 0 ? { streamDurationSec } : {}),
        br: item.br,
      };
    }
  } catch {
    /* ignore */
  }
  // 无可用地址且本地有网易云登录态：轻量校验 /login/status 区分“登录已失效”与“版权受限”
  if (localStorage.getItem("cookie")) {
    const st = await fetchLoginStatusRaw();
    if (st && !st.profile) {
      return { url: null, requestedLevel: requested, authExpired: true };
    }
  }
  return { url: null, requestedLevel: requested };
}

export async function resolveUrlOnly(id: number): Promise<string | null> {
  return (await resolveAudio(id)).url;
}

/* ---- 音质自检：只读查询账号权限与各档位实际返回，不含 cookie 内容 ---- */

export type QualityProbe = {
  key: QualityLevel;
  label: string;
  /** 服务端有没有返回播放地址 */
  hasUrl: boolean;
  /** 能拿到完整文件，且服务端没有降级 */
  playable: boolean;
  /** 服务端实际返回的档位名 */
  actual?: string;
  /** 服务端把请求档降级了 */
  downgraded: boolean;
  trial: boolean;
  br?: number;
};

export async function fetchLoginStatusRaw(): Promise<{
  profile?: Record<string, unknown> | null;
  account?: Record<string, unknown> | null;
} | null> {
  try {
    const data = await api<{ data?: { profile?: Record<string, unknown> | null; account?: Record<string, unknown> | null } }>(
      "/login/status",
      { timestamp: String(Date.now()) },
    );
    return data?.data ?? null;
  } catch {
    return null;
  }
}

export async function fetchVipInfo(uid: number): Promise<Record<string, unknown> | null> {
  try {
    return await api<Record<string, unknown>>("/vip/info", {
      uid: String(uid),
      timestamp: String(Date.now()),
    });
  } catch {
    return null;
  }
}

/** 批量取每首歌的音质上限：max=这首歌支持的最高档，playable=当前账号实际能播的最高档 */
export async function fetchSongMaxLevels(
  ids: number[],
): Promise<Map<number, { max: string; playable: string }>> {
  const result = new Map<number, { max: string; playable: string }>();
  const unique = [...new Set(ids.filter((id) => Number.isFinite(id) && id > 0))];
  if (!unique.length) return result;
  try {
    const data = await api<{
      privileges?: Array<{ id?: number; playMaxBrLevel?: string; maxBrLevel?: string }>;
    }>("/song/detail", { ids: unique.join(",") });
    for (const p of data?.privileges ?? []) {
      const max = p.maxBrLevel;
      const playable = p.playMaxBrLevel || max;
      if (p.id && max && playable) result.set(Number(p.id), { max, playable });
    }
  } catch {
    /* 拿不到就交回逐档探测 */
  }
  return result;
}

/** 逐个档位请求一次，看服务端到底给不给完整文件 */
export async function probeQualityLevels(id: number): Promise<QualityProbe[]> {
  const results: QualityProbe[] = [];
  for (const option of QUALITY_LEVELS) {
    const attempt = await requestLevelV1(id, option.key);
    const actual = attempt?.level;
    const downgraded = Boolean(actual && actual !== option.key);
    results.push({
      key: option.key,
      label: option.label,
      hasUrl: Boolean(attempt?.url),
      playable: Boolean(attempt?.url) && !attempt?.trial && !downgraded,
      actual,
      downgraded,
      trial: Boolean(attempt?.trial),
      br: attempt?.br,
    });
  }
  return results;
}

/* ---- 账号会员等级：决定哪些会员档能出现在菜单里 ---- */

export type AccountTier = "none" | "vip" | "svip" | "unknown";

let cachedAccountTier: { tier: AccountTier; note: string; at: number } | null = null;

function normalizeExpireMs(raw: unknown): number {
  const n = Number(raw ?? 0);
  if (!Number.isFinite(n) || n <= 0) return 0;
  // 兼容 10 位秒时间戳与 13 位毫秒时间戳
  return n < 1e11 ? n * 1000 : n;
}

function packageActive(pkg: unknown): boolean {
  if (!pkg || typeof pkg !== "object") return false;
  const record = pkg as Record<string, unknown>;
  // 网易云明确返回 rights === false 时，无论历史等级字段如何均无有效权益
  if (record.rights === false) return false;
  const expireMs = normalizeExpireMs(
    record.expireTime ?? record.expire_time ?? record.endTime ?? record.end_time,
  );
  // Fail-Closed：必须具备明确的未来到期时间，绝不把 expireTime=0 或已过期的历史套餐判为有效会员
  if (expireMs <= Date.now()) return false;
  if (record.rights === true) return true;
  const rawLevel = record.vipLevel ?? record.level ?? record.vipCode ?? record.vipType ?? record.status;
  if (rawLevel === undefined || rawLevel === null) return true;
  const level = Number(rawLevel);
  return Number.isFinite(level) && level > 0;
}

export function demoteNeteaseAccountTierCache(): void {
  cachedAccountTier = { tier: "none", note: "无会员", at: Date.now() };
}

/**
 * 判断账号是 无会员 / VIP / SVIP。
 * 严格依据 /vip/info 真实套餐的未过期权益判定（彻底排除历史残留的 vipType / redVipLevel 字段）；
 * 接口不可达时返回 unknown，避免误报。
 */
export async function detectAccountTier(force = false): Promise<{ tier: AccountTier; note: string }> {
  if (!force && cachedAccountTier && Date.now() - cachedAccountTier.at < 5 * 60 * 1000) {
    return { tier: cachedAccountTier.tier, note: cachedAccountTier.note };
  }
  let tier: AccountTier = "unknown";
  let note = "未登录";
  if (localStorage.getItem("cookie")) {
    const status = await fetchLoginStatusRaw();
    const profile = (status?.profile ?? {}) as Record<string, unknown>;
    const uid = Number(profile.userId ?? 0);
    if (!uid) {
      tier = "none";
      note = "登录态无效";
    } else {
      const vipInfo = await fetchVipInfo(uid);
      const data = ((vipInfo as { data?: Record<string, unknown> } | null)?.data ?? vipInfo ?? {}) as Record<string, unknown>;
      const hasVipPayload = Boolean(vipInfo) && Object.keys(data).length > 0;
      const isSvip =
        packageActive(data.redplus) ||
        packageActive(data.redPlus) ||
        packageActive(data.svip);
      const isVip =
        isSvip ||
        packageActive(data.associator) ||
        packageActive(data.musicPackage);
      if (isSvip) {
        tier = "svip";
        note = "SVIP";
      } else if (isVip) {
        tier = "vip";
        note = "VIP";
      } else if (hasVipPayload) {
        tier = "none";
        note = "无会员";
      } else {
        tier = "unknown";
        note = "会员信息读取失败";
      }
    }
  } else {
    tier = "none";
  }
  cachedAccountTier = { tier, note, at: Date.now() };
  return { tier, note };
}

/** 只取封面（播放仍走 resolveUrlOnly，不为了封面向播放链路加一次等待） */
export async function fetchCover(id: number): Promise<string | undefined> {
  try {
    const detail = await api<{ songs?: any[] }>("/song/detail", { ids: String(id) });
    return (detail?.songs?.[0]?.al?.picUrl as string | undefined) ?? undefined;
  } catch {
    return undefined;
  }
}

/** 批量取封面：/song/detail?ids=a,b,c（一次 ≤10 首，启动时把整张图集补齐） */
export async function fetchCovers(ids: number[]): Promise<Map<number, string>> {
  const out = new Map<number, string>();
  if (!ids.length) return out;
  try {
    const detail = await api<{ songs?: any[] }>("/song/detail", { ids: ids.join(",") });
    for (const song of detail?.songs ?? []) {
      const url = song?.al?.picUrl as string | undefined;
      if (url && typeof song.id === "number") out.set(song.id, url);
    }
  } catch {
    return out;
  }
  return out;
}

export async function resolveTrack(track: Track): Promise<{ url: string | null; cover?: string; duration?: number }> {
  const detail = await api<{ songs?: any[] }>("/song/detail", { ids: String(track.id) });
  const s = detail?.songs?.[0];
  const cover = s?.al?.picUrl as string | undefined;
  const duration = s?.dt ? s.dt / 1000 : undefined;
  const audio = await resolveAudio(track.id);
  return { url: audio.url, cover, duration };
}

const CREDIT_LINE_RE =
  /^(?:(?:作词|作曲|编曲|制作人?|词|曲|演唱|歌手|混音|母带|录音|吉他|贝斯|鼓|弦乐|和声|统筹|出品|监制|翻译|译词|校对|OP|SP)\s*[:：]|(?:Lyrics|Composed|Music|Produced|Arranged|Mixed|Mastered|Recorded|Vocals?|Written|Performed|Translated|Translation|Guitar|Bass|Drums|Strings|Piano|Synthesizer)(?:\s+by)?\s*[:：])/i;
const HAS_CJK_RE = /[\u4e00-\u9fff]/;
const HAS_KANA_RE = /[\u3040-\u30ff]/;
const HAS_HANGUL_RE = /[\uac00-\ud7af]/;
const HAS_LATIN_RE = /[A-Za-z]{2,}/;
const LYRIC_META_TAG_ONLY_RE = /^\[(?:language|id|hash|sign|total|qq|by|ti|ar|al|offset|kana|ver):[^\]]*\]$/i;
const LYRIC_NOTE_PLACEHOLDER_RE = /^[♪♫♩♬\s]+$/;

/** 解码四平台歌词文本中残留的 HTML/XML 实体（含二次转义如 &amp;apos;） */
export function decodeLyricHtmlEntities(raw: string): string {
  if (!raw || !raw.includes("&")) return raw;
  let text = raw;
  for (let pass = 0; pass < 2 && text.includes("&"); pass += 1) {
    const next = text
      .replace(/&amp;(?=(?:#\d+|#x[0-9a-fA-F]+|apos|quot|lt|gt|nbsp|amp);)/gi, "&")
      .replace(/&#x([0-9a-fA-F]+);/gi, (_, hex: string) => {
        const cp = parseInt(hex, 16);
        return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
      })
      .replace(/&#(\d+);/g, (_, dec: string) => {
        const cp = parseInt(dec, 10);
        return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
      })
      .replace(/&apos;/gi, "'")
      .replace(/&quot;/gi, '"')
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&");
    if (next === text) break;
    text = next;
  }
  return text;
}

/** 拆解网易云结构化 JSON 歌词行：{"t":11000,"c":[{"tx":"作词: "},{"tx":"freezepain","li":"..."}]} */
function parseNeteaseJsonCreditLine(raw: string): { t?: number; text: string } | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    const obj = JSON.parse(trimmed) as { t?: unknown; c?: unknown };
    if (obj && typeof obj === "object" && Array.isArray(obj.c)) {
      const joined = obj.c
        .map((seg) =>
          seg && typeof seg === "object" && typeof (seg as { tx?: unknown }).tx === "string"
            ? (seg as { tx: string }).tx
            : "",
        )
        .join("");
      const text = decodeLyricHtmlEntities(joined)
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFEFF]/g, "")
        .trim();
      const tMs = typeof obj.t === "number" && Number.isFinite(obj.t) ? obj.t : undefined;
      return {
        ...(tMs !== undefined ? { t: Math.max(0, tMs / 1000) } : {}),
        text,
      };
    }
  } catch {
    /* 截断或非法 JSON 制作信息行绝不原样渲染到界面 */
  }
  if (/^\{\s*"(?:t|c|tx|li|or)"/i.test(trimmed)) {
    return { text: "" };
  }
  return null;
}

/** 全四平台歌词统一净化：拆解网易云 JSON 制作信息、解码 HTML/XML 实体、剥离酷狗残余标签与无效占位符 */
export function decodeStructuredLyricText(raw: string): string {
  if (!raw) return "";
  let s = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFEFF]/g, "")
    .trim();
  if (!s) return "";
  if (LYRIC_META_TAG_ONLY_RE.test(s)) return "";
  const jsonLine = parseNeteaseJsonCreditLine(s);
  if (jsonLine) {
    s = jsonLine.text;
  } else {
    s = s.replace(/<\d+,\d+(?:,\d+)?>/g, "");
    s = decodeLyricHtmlEntities(s).trim();
  }
  if (!s || LYRIC_META_TAG_ONLY_RE.test(s) || LYRIC_NOTE_PLACEHOLDER_RE.test(s)) {
    return "";
  }
  return s;
}

/** 判断是否外语原词（英/日/韩等，区别于纯中文译文） */
function isForeignSourceLine(text: string): boolean {
  if (HAS_KANA_RE.test(text) || HAS_HANGUL_RE.test(text)) return true;
  if (HAS_LATIN_RE.test(text) && !HAS_CJK_RE.test(text)) return true;
  return false;
}

/** 判断是否中文行（含汉字，不含日文假名与韩文） */
function isChineseTranslationLine(text: string): boolean {
  return HAS_CJK_RE.test(text) && !HAS_KANA_RE.test(text) && !HAS_HANGUL_RE.test(text);
}

const CHINESE_COVER_TITLE_RE =
  /(?:中文版|国语版|粤语版|中文翻唱|国语翻唱|粤语翻唱|中文填词|中文词|汉语版|中文改编|华语版|翻自|翻唱)/i;
const COVER_OR_VERSION_TITLE_RE =
  /(?:中文版|国语版|粤语版|中文翻唱|国语翻唱|粤语翻唱|中文填词|中文词|汉语版|中文改编|华语版|翻自|翻唱|\bcover\b|\bremix\b|\blive\b|现场版|伴奏|纯音乐|instrumental|off\s*vocal|karaoke|\bver\.?\b|\bversion\b|改编|填词|dj版?)/i;

export function isChineseCoverTitle(title?: string): boolean {
  return CHINESE_COVER_TITLE_RE.test(title || "");
}

export function hasCoverOrVersionMarker(title?: string): boolean {
  return COVER_OR_VERSION_TITLE_RE.test(title || "");
}

export type LyricScriptProfile = {
  total: number;
  hanCount: number;
  hangulCount: number;
  kanaCount: number;
  latinOnlyCount: number;
  eastAsianCount: number;
  hanLines: number;
  hangulLines: number;
  kanaLines: number;
  latinOnlyLines: number;
  eaHanRatio: number;
  eaHangulRatio: number;
  eaKanaRatio: number;
};

/** 按行级统计四维脚本分布（避免英文字符数天然偏多导致中英混唱歌被误判为纯英文） */
export function analyzeLyricScriptProfile(lines: Lrc[]): LyricScriptProfile {
  let total = 0;
  let hanCount = 0;
  let hangulCount = 0;
  let kanaCount = 0;
  let latinOnlyCount = 0;
  let eastAsianCount = 0;
  for (const l of lines) {
    const t = (l.text || "").trim();
    if (t.length < 2 || CREDIT_LINE_RE.test(t)) continue;
    total += 1;
    const hasHangul = HAS_HANGUL_RE.test(t);
    const hasKana = HAS_KANA_RE.test(t);
    const hasCjk = HAS_CJK_RE.test(t);
    const hasLatin = HAS_LATIN_RE.test(t);
    const isHan = hasCjk && !hasKana && !hasHangul;
    if (isHan) hanCount += 1;
    if (hasHangul) hangulCount += 1;
    if (hasKana) kanaCount += 1;
    if (isHan || hasHangul || hasKana) {
      eastAsianCount += 1;
    } else if (hasLatin) {
      latinOnlyCount += 1;
    }
  }
  const safeTotal = Math.max(1, total);
  const safeEa = Math.max(1, eastAsianCount);
  return {
    total,
    hanCount,
    hangulCount,
    kanaCount,
    latinOnlyCount,
    eastAsianCount,
    hanLines: hanCount / safeTotal,
    hangulLines: hangulCount / safeTotal,
    kanaLines: kanaCount / safeTotal,
    latinOnlyLines: latinOnlyCount / safeTotal,
    eaHanRatio: eastAsianCount > 0 ? hanCount / safeEa : 0,
    eaHangulRatio: eastAsianCount > 0 ? hangulCount / safeEa : 0,
    eaKanaRatio: eastAsianCount > 0 ? kanaCount / safeEa : 0,
  };
}

/**
 * 东亚互斥脚本替代冲突检测（完整兼容「一句中文一句英文」中英混唱与中韩对唱，不假设单一语种）：
 * - 英文视为跨语种公共脚本，不用于排斥中文/韩文/日文；
 * - 仅当原生明确存在某东亚脚本而缺失另一脚本，候选却丢失原脚本并凭空替换成另一东亚脚本时才一票否决。
 */
export function hasScriptReplacementConflict(nativeLines: Lrc[], candLines: Lrc[]): boolean {
  const n = analyzeLyricScriptProfile(nativeLines);
  const c = analyzeLyricScriptProfile(candLines);
  if (n.total < 3 || c.total < 3) return false;

  // 原生有明显中文行且无韩/日文，候选丢失中文并冒出明显韩文或日文假名
  if (n.hanCount >= 3 && n.hanLines >= 0.12 && n.hangulLines < 0.05 && n.kanaLines < 0.05) {
    const candHasForeignEa =
      (c.hangulCount >= 3 && c.hangulLines >= 0.12) || (c.kanaCount >= 3 && c.kanaLines >= 0.12);
    if (candHasForeignEa && c.hanLines < n.hanLines * 0.5) return true;
  }

  // 反向：原生有明显韩文行且无中文，候选丢失韩文并冒出明显中文（防原版韩语歌错配中文翻唱）
  if (n.hangulCount >= 3 && n.hangulLines >= 0.12 && n.hanLines < 0.05) {
    if (c.hanCount >= 3 && c.hanLines >= 0.12 && c.hangulLines < n.hangulLines * 0.5) return true;
  }

  // 反向：原生有明显日文假名行且无中文，候选丢失假名并冒出明显中文
  if (n.kanaCount >= 3 && n.kanaLines >= 0.12 && n.hanLines < 0.05) {
    if (c.hanCount >= 3 && c.hanLines >= 0.12 && c.kanaLines < n.kanaLines * 0.5) return true;
  }

  return false;
}

/** 检测明确标注中文翻唱/中文版的曲目是否被源平台错挂了韩/日文原版词（剥离纯英文行后仅考察东亚唱段） */
export function isWrongForeignLyricForChineseCover(lines: Lrc[], title?: string): boolean {
  if (!isChineseCoverTitle(title) || lines.length < 4) return false;
  const p = analyzeLyricScriptProfile(lines);
  return p.eastAsianCount >= 4 && p.eaHanRatio < 0.05 && p.eaHangulRatio + p.eaKanaRatio >= 0.6;
}

/** 拆解同一行内嵌的“外语原词 / 中文翻译”或“外语原词（中文翻译）”写法（若逐字轴证明右侧是顺序演唱则不拆） */
function splitInlineBilingual(text: string, words?: LrcWord[]): { text: string; trans?: string } {
  const rightHasSungWords = (left: string, right: string): boolean => {
    if (!words || words.length < 3) return false;
    const leftCleanLen = [...left.replace(/\s+/g, "")].length;
    const rightCleanLen = [...right.replace(/\s+/g, "")].length;
    if (leftCleanLen < 1 || rightCleanLen < 2) return false;
    let acc = 0;
    let leftEnd = 0;
    let rightStart = Infinity;
    let rightEnd = 0;
    let rightWordTokens = 0;
    for (const w of words) {
      const pieceLen = [...w.text.replace(/\s+/g, "")].length;
      if (!pieceLen) continue;
      if (acc < leftCleanLen) {
        leftEnd = Math.max(leftEnd, w.endTime);
      } else {
        rightWordTokens += 1;
        rightStart = Math.min(rightStart, w.startTime);
        rightEnd = Math.max(rightEnd, w.endTime);
      }
      acc += pieceLen;
    }
    const lineStart = words[0].startTime;
    const lineSpan = Math.max(0.1, words[words.length - 1].endTime - lineStart);
    const rightSpan = Number.isFinite(rightStart) ? Math.max(0, rightEnd - rightStart) : 0;
    // 若右侧中文段有 >=2 个顺序递进逐字词元且占用 >=22% 行时长，说明是中英混唱而非静态译文
    return rightWordTokens >= 2 && rightStart >= leftEnd - 0.15 && rightSpan >= lineSpan * 0.22;
  };

  const m = text.match(/^(.+?)\s*(?:\/|｜|\||　+)\s*(.+)$/);
  if (m) {
    const left = m[1].trim();
    const right = m[2].trim();
    if (left && right && isForeignSourceLine(left) && isChineseTranslationLine(right)) {
      if (!rightHasSungWords(left, right)) {
        return { text: left, trans: right };
      }
    }
  }
  const pm = text.match(/^(.+?)\s*[（(]([^()（）]{2,})[）)]\s*$/);
  if (pm) {
    const left = pm[1].trim();
    const inner = pm[2].trim();
    if (
      left &&
      inner &&
      isForeignSourceLine(left) &&
      isChineseTranslationLine(inner) &&
      /[\u4e00-\u9fff]{2,}/.test(inner) &&
      !rightHasSungWords(left, inner)
    ) {
      return { text: left, trans: inner };
    }
  }
  return { text };
}

/** 行内翻译剥离后，同步裁切逐字 words 尾段译文词元，确保动效逐字与纯净原词严格一致 */
function trimWordsToPrefix(words: LrcWord[] | undefined, keptText: string): LrcWord[] | undefined {
  if (!words || !words.length) return words;
  const target = keptText.replace(/\s+/g, "");
  if (!target) return words;
  const kept: LrcWord[] = [];
  let acc = "";
  for (const w of words) {
    const piece = w.text.replace(/\s+/g, "");
    if (!piece) {
      if (kept.length) kept[kept.length - 1] = { ...kept[kept.length - 1], text: kept[kept.length - 1].text + w.text };
      continue;
    }
    if (acc.length >= target.length) break;
    if (target.startsWith(acc + piece)) {
      kept.push({ ...w });
      acc += piece;
      continue;
    }
    // 单个 word 跨过了分隔符（如 "love/爱"）
    const remain = target.slice(acc.length);
    if (remain && piece.startsWith(remain)) {
      const cutIdx = w.text.indexOf(remain);
      const sliced = cutIdx >= 0 ? w.text.slice(0, cutIdx + remain.length) : remain;
      if (sliced.trim()) kept.push({ ...w, text: sliced });
      acc = target;
      break;
    }
    break;
  }
  return kept.length ? kept : undefined;
}

/**
 * 全四平台（QQ / 酷狗 / 网易云 / Spotify）全格式统一双语分离（吸收 Folia 严格同时间戳原则）：
 * 1. 清除 "//" 占位行；
 * 2. 剥离同行内嵌静态译文（若右侧中文带顺序逐字唱轴则完整保留主轴）；
 * 3. 严格区分「同时间戳伴生译文」与「真实中英交替唱词」——彻底禁止 3.8s 跨时间吞并中文句，
 *    且对中文翻唱/带逐字轴中文行禁止同时间戳倒置给韩/日文，根治中英混唱吞中文与中文翻唱出韩文。
 */
export function separateEmbeddedTranslations(
  lines: Lrc[],
  hasSeparateTrans = false,
  opts?: { title?: string; artist?: string },
): Lrc[] {
  const cleaned = lines.filter((l) => {
    const s = l.text.trim();
    return Boolean(s) && s !== "//";
  });
  if (!cleaned.length) return [];

  const coverCn = isChineseCoverTitle(opts?.title);
  const singing = cleaned.filter((l) => !CREDIT_LINE_RE.test(l.text.trim()));
  let cnCount = 0;
  let foreignCount = 0;
  let standaloneCnCount = 0;
  let consecutiveCnPairs = 0;
  let cnWithRealWords = 0;
  let alternatingPairs = 0;

  for (let i = 0; i < singing.length; i += 1) {
    const cur = singing[i];
    const prev = i > 0 ? singing[i - 1] : null;
    const gap = prev ? cur.t - prev.t : Number.POSITIVE_INFINITY;
    const curCn = isChineseTranslationLine(cur.text);
    const curForeign = isForeignSourceLine(cur.text);
    if (curCn) {
      cnCount += 1;
      if ((cur.words?.length ?? 0) >= 2) cnWithRealWords += 1;
      if (!prev || gap > 0.35 || (cur.words?.length ?? 0) >= 2) standaloneCnCount += 1;
      if (prev && isChineseTranslationLine(prev.text) && gap > 0.35) consecutiveCnPairs += 1;
    }
    if (curForeign) foreignCount += 1;
    if (prev && isForeignSourceLine(prev.text) && curCn) {
      alternatingPairs += 1;
    }
  }

  // 中文歌 / 中英交替混唱歌 / 含独立逐字唱轴的中文句：严禁跨时间把中文吞成上一句英文的翻译！
  const isBilingualOrChineseSong =
    coverCn ||
    cnWithRealWords > 0 ||
    consecutiveCnPairs >= 1 ||
    (singing.length >= 4 && standaloneCnCount / singing.length >= 0.18);

  // 仅在“无独立译文轨 + 非中英混唱 + 全曲严格 1:1 外语/中文交替占比 >= 70%”时才允许极窄时间窗配对
  const strictLegacyAlternatingTrans =
    !hasSeparateTrans &&
    !isBilingualOrChineseSong &&
    singing.length >= 6 &&
    alternatingPairs >= 3 &&
    alternatingPairs * 2 >= singing.length * 0.7;

  const out: Lrc[] = [];
  for (const raw of cleaned) {
    const prev = out[out.length - 1];
    const dt = prev ? raw.t - prev.t : Number.POSITIVE_INFINITY;
    const rawHasRealWords = (raw.words?.length ?? 0) >= 2;
    const prevHasRealWords = (prev?.words?.length ?? 0) >= 2;
    const afterPrevEnd = Boolean(prev && typeof prev.end === "number" && raw.t >= prev.end - 0.12);
    const canPair = Boolean(
      prev &&
        !prev.trans &&
        raw.text.trim() !== prev.text.trim() &&
        !CREDIT_LINE_RE.test(prev.text) &&
        !CREDIT_LINE_RE.test(raw.text),
    );
    const sameStamp = canPair && Math.abs(dt) <= 0.18;

    // 同时间戳且前行为中文、后行为外语：
    // 仅当不是中文翻唱、中文行无逐字唱轴、且歌曲整体以外语为主（或外语行带逐字轴）时才交换；
    // 否则保留中文为主轴、把同时间戳外语参考放进 prev.trans，防止中文翻唱被反杀成韩文！
    if (sameStamp && isChineseTranslationLine(prev.text) && isForeignSourceLine(raw.text)) {
      const shouldPreferForeign =
        !coverCn &&
        !prevHasRealWords &&
        (rawHasRealWords || (foreignCount >= cnCount * 0.6 && !isBilingualOrChineseSong));
      if (shouldPreferForeign) {
        out[out.length - 1] = {
          ...raw,
          trans: prev.text.trim(),
        };
      } else if (!rawHasRealWords) {
        prev.trans = raw.text.trim();
      } else {
        out.push({ ...raw });
      }
      continue;
    }

    // 标准同时间戳伴生译文（当前行不能自带独立逐字唱轴）
    if (sameStamp && !rawHasRealWords) {
      prev.trans = raw.text.trim();
      continue;
    }

    // 极少数老式单轨非同时间戳外语+中文交替翻译（严格窄窗 <=0.65s + 未越过前句句尾 + 无逐字轴）
    const legacyNarrowPair =
      strictLegacyAlternatingTrans &&
      canPair &&
      !rawHasRealWords &&
      !afterPrevEnd &&
      isForeignSourceLine(prev.text) &&
      isChineseTranslationLine(raw.text) &&
      dt >= -0.18 &&
      dt <= 0.65;

    if (legacyNarrowPair) {
      prev.trans = raw.text.trim();
      continue;
    }

    const split = splitInlineBilingual(raw.text, raw.words);
    if (split.trans && split.text !== raw.text) {
      const nextWords = trimWordsToPrefix(raw.words, split.text);
      const lastWordEnd = nextWords && nextWords.length ? nextWords[nextWords.length - 1].endTime : raw.end;
      out.push({
        ...raw,
        text: split.text,
        trans: raw.trans || split.trans,
        ...(nextWords ? { words: nextWords, end: lastWordEnd ?? raw.end } : {}),
      });
    } else {
      out.push({ ...raw });
    }
  }
  return out;
}

export function isCreditLyricLine(text: string): boolean {
  return CREDIT_LINE_RE.test(text.trim());
}

export const LOCAL_TRACK_ID_BASE = 8_000_000_000;

export function isLocalTrackId(id?: number | null): boolean {
  return typeof id === "number" && Number.isFinite(id) && id >= LOCAL_TRACK_ID_BASE;
}

type LocalLyricsResolver = (id: number, meta?: LrcFetchMeta) => Promise<Lrc[]>;
let localLyricsResolver: LocalLyricsResolver | null = null;

export function registerLocalLyricsResolver(fn: LocalLyricsResolver | null) {
  localLyricsResolver = fn;
}

/** 供本地无损曲库复用的统一歌词解析器（TTML / KRC / YRC / KLRC / LRC / 伴生译文分离） */
export function parseLocalLyricText(
  raw: string,
  format = "lrc",
  opts?: { title?: string; artist?: string; duration?: number },
): Lrc[] {
  const text = (raw || "").trim();
  if (!text) return [];
  const fmt = (format || "lrc").toLowerCase();
  const sepOpts = { title: opts?.title, artist: opts?.artist };

  if (fmt === "ttml" || text.includes("<tt") || text.includes("<p ")) {
    const ttml = parseTtmlRaw(text);
    if (ttml.length >= 1) return separateEmbeddedTranslations(ttml, false, sepOpts);
  }
  if (fmt === "krc") {
    const krc = parseKugouKrcRaw(text);
    if (krc.length >= 1) return separateEmbeddedTranslations(krc, false, sepOpts);
  }
  if (fmt === "yrc") {
    const yrc = parseYrcRaw(text);
    if (yrc.length >= 1) return separateEmbeddedTranslations(yrc, false, sepOpts);
  }
  const asYrc = parseYrcRaw(text);
  if (asYrc.length >= 2) return separateEmbeddedTranslations(asYrc, false, sepOpts);
  const asKrc = parseKugouKrcRaw(text);
  if (asKrc.length >= 2) return separateEmbeddedTranslations(asKrc, false, sepOpts);
  const asKlyric = parseKlyricRaw(text);
  if (asKlyric.length >= 2) return separateEmbeddedTranslations(asKlyric, false, sepOpts);
  const parsed = parseLrcOrPlain(text, opts?.duration);
  return parsed.length ? separateEmbeddedTranslations(parsed, false, sepOpts) : [];
}

export async function fetchLyrics(id: number, meta?: LrcFetchMeta): Promise<Lrc[]> {
  try {
    if (isLocalTrackId(id)) {
      return localLyricsResolver ? await localLyricsResolver(id, meta) : [];
    }
    if (!meta?.bypassManualOverride) {
      const manual = getManualLyricOverride(id);
      if (manual && manual.lines.length >= 2) {
        return manual.lines;
      }
    }
    // 非网易云曲目（负整数 ID：酷狗 / QQ / Spotify）：严格遵守“原生无词即纯音乐，绝不跨端口补词”
    // 但若旧会话缓存/歌单丢失了本平台索引（songmid/hash/trackId），先走同平台原生搜索自愈补全索引
    if (id < 0) {
      const plat = platformOfTrackId(id);
      const kw = `${meta?.artist || ""} ${meta?.name || ""}`.trim();
      const targetKey = normalizeMatchKeyPreserveVersion(meta?.name || "");
      const targetCleanKey = normalizeMatchKey(meta?.name || "");
      const targetArtists = extractLyricArtistCandidates(meta?.artist || "").map((a) => normalizeMatchKey(a)).filter(Boolean);
      const coverTrack = hasCoverOrVersionMarker(meta?.name);
      const pickSamePlatformHit = <T extends { id: number; name: string; artist?: string; duration: number }>(hits: T[]): T | undefined => {
        if (!hits.length) return undefined;
        const byId = hits.find((h) => h.id === id);
        if (byId) return byId;
        const scored = hits
          .map((h) => {
            const hVerKey = normalizeMatchKeyPreserveVersion(h.name);
            const hCleanKey = normalizeMatchKey(h.name);
            const titleExact = Boolean(targetKey && hVerKey === targetKey);
            const titleOk =
              titleExact ||
              Boolean(targetCleanKey && hCleanKey && (hCleanKey === targetCleanKey || hCleanKey.includes(targetCleanKey) || targetCleanKey.includes(hCleanKey)));
            if (!titleOk) return null;
            const hArt = normalizeMatchKey(h.artist || "");
            const artMatch =
              !targetArtists.length ||
              targetArtists.some((ak) => Boolean(hArt && (hArt.includes(ak) || ak.includes(hArt))));
            if (targetArtists.length && coverTrack && !artMatch) return null;
            const durDiff =
              meta?.duration && meta.duration > 5 && h.duration > 5 ? Math.abs(h.duration - meta.duration) : 0;
            if (meta?.duration && meta.duration > 5 && h.duration > 5 && durDiff > 8) return null;
            if (targetArtists.length && !artMatch && (!titleExact || durDiff > 4)) return null;
            return { hit: h, score: (titleExact ? 12 : 6) + (artMatch ? 10 : 0) - durDiff * 0.6 };
          })
          .filter((x): x is { hit: T; score: number } => Boolean(x))
          .sort((a, b) => b.score - a.score);
        // 绝不盲目兜底 hits[0]（防止中文翻唱丢失索引后误抓最热门的韩文原版）
        return scored[0]?.hit;
      };
      if (plat === "spotify") {
        let sp = getSpotifyTrackById(id);
        if (!sp?.trackId && kw) {
          const hits = await spotifySearchSongs(kw, 5).catch(() => []);
          const exact = pickSamePlatformHit(hits);
          if (exact?.trackId) {
            sp = { ...exact, id };
            registerSpotifyTrack(sp);
          }
        }
        if (!sp?.trackId) return [];
        const raw = await spotifyFetchLyric(sp.trackId);
        if (!raw || isInstrumentalRawText(raw)) return [];
        const spMeta: LrcFetchMeta = {
          name: meta?.name || sp.name,
          artist: meta?.artist || sp.artist,
          album: meta?.album || sp.album,
          duration: (sp.duration && sp.duration > 5 ? sp.duration : meta?.duration) || 0,
        };
        let parsed = separateEmbeddedTranslations(parseLrcOrPlain(raw, sp.duration || meta?.duration), false, {
          title: spMeta.name,
          artist: spMeta.artist,
        });
        if (parsed.length < 2) return [];
        if (isWrongForeignLyricForChineseCover(parsed, spMeta.name)) {
          const healed = await tryHealChineseCoverLyrics(id, spMeta);
          if (healed) return healed;
        }
        const enhanced = await upgradeNativeLrcCrossPlatform("spotify", id, parsed, spMeta);
        let spOut = enhanced ?? parsed;
        if (!enhanced && parsed.some((l) => l.untimed)) {
          const rescued = await rescueTimedLyricsCrossPlatform("spotify", id, parsed, spMeta);
          if (rescued) spOut = rescued;
        }
        return await enrichForeignLyricsWithTranslation("spotify", id, spOut, spMeta);
      }
      if (plat === "kugou") {
        let kgTrack = getKugouTrackById(id);
        if (!kgTrack?.hash && kw) {
          const hits = await kugouSearchSongs(kw, 5).catch(() => []);
          const exact = pickSamePlatformHit(hits);
          if (exact?.hash) {
            kgTrack = { ...exact, id };
            registerKugouTrack(kgTrack);
          }
        }
        if (!kgTrack?.hash) return [];
        const kgMeta: LrcFetchMeta = {
          name: meta?.name || kgTrack.name,
          artist: meta?.artist || kgTrack.artist,
          album: meta?.album || kgTrack.album,
          duration: (kgTrack.duration && kgTrack.duration > 5 ? kgTrack.duration : meta?.duration) || 0,
        };
        // 仅凭酷狗精确 hash 查本曲原生歌词（兼容 KRC 逐字 + [language] 原生译文与原生 LRC，绝不把纯音乐错配成有人声）
        const krcByHash = await fetchKugouNativeByHash(
          id,
          kgMeta,
          kgTrack.hash,
          kgTrack.albumAudioId || "",
        );
        const separated = separateEmbeddedTranslations(krcByHash, false, {
          title: kgMeta.name,
          artist: kgMeta.artist,
        });
        if (separated.length < 2) return [];
        if (isWrongForeignLyricForChineseCover(separated, kgMeta.name)) {
          const healed = await tryHealChineseCoverLyrics(id, kgMeta);
          if (healed) return healed;
        }
        let kgOut = separated;
        if (!isRealWordSynced(separated)) {
          // 原生仅拿到普通 LRC 或整行单 token 伪逐字 → 走统一跨源逐字增强（AMLL / 酷狗同曲 KRC / QQ QRC / 网易云 YRC）
          const enhanced = await upgradeNativeLrcCrossPlatform("kugou", id, separated, kgMeta);
          if (enhanced) {
            kgOut = enhanced;
          } else if (separated.some((l) => l.untimed)) {
            const rescued = await rescueTimedLyricsCrossPlatform("kugou", id, separated, kgMeta);
            if (rescued) kgOut = rescued;
          }
        }
        return await enrichForeignLyricsWithTranslation("kugou", id, kgOut, kgMeta);
      }
      if (plat === "qq") {
        let qq = getQqTrackById(id);
        if (!qq?.songmid && kw) {
          const hits = await qqSearchSongs(kw, 5).catch(() => []);
          const exact = pickSamePlatformHit(hits);
          if (exact?.songmid) {
            qq = { ...exact, id };
            registerQqTrack(qq);
          }
        }
        if (!qq?.songmid) return [];
        const qqLyric = await qqFetchLyric(qq.songmid, qq.songid, {
          songName: meta?.name || qq.name,
          singerName: meta?.artist || qq.artist,
          albumName: qq.album,
          interval: Math.round((qq.duration && qq.duration > 5 ? qq.duration : meta?.duration) || 0),
        });
        if (!qqLyric) return [];
        const hasQrc = Boolean(qqLyric.qrc && !isInstrumentalRawText(qqLyric.qrc));
        const hasLrc = Boolean(qqLyric.lyric && !isInstrumentalRawText(qqLyric.lyric));
        if (!hasQrc && !hasLrc) return [];
        const hasSepTrans = Boolean(qqLyric.trans && qqLyric.trans.trim().length > 0);
        const qqMeta: LrcFetchMeta = {
          name: meta?.name || qq.name,
          artist: meta?.artist || qq.artist,
          album: meta?.album || qq.album,
          duration: (qq.duration && qq.duration > 5 ? qq.duration : meta?.duration) || 0,
        };
        const sepOpts = { title: qqMeta.name, artist: qqMeta.artist };
        // 1. 优先使用 QQ 原生真逐字 QRC（校验非整行单 token 伪逐字）
        let parsedQrc: Lrc[] = [];
        if (hasQrc && qqLyric.qrc) {
          parsedQrc = separateEmbeddedTranslations(parseQqQrcRaw(qqLyric.qrc), hasSepTrans, sepOpts);
          if (parsedQrc.length >= 2 && isWrongForeignLyricForChineseCover(parsedQrc, qqMeta.name)) {
            const healed = await tryHealChineseCoverLyrics(id, qqMeta);
            if (healed) return healed;
          }
          if (parsedQrc.length >= 2 && isRealWordSynced(parsedQrc)) {
            attachTransLrc(parsedQrc, qqLyric.trans);
            return await enrichForeignLyricsWithTranslation("qq", id, parsedQrc, qqMeta);
          }
        }
        // 2. 该曲无 QRC 或仅伪逐字 → 以 QQ 原生 LRC/QRC 为骨架走统一跨源逐字增强（AMLL / 酷狗 KRC / 网易云 YRC）
        const baseLines =
          hasLrc && qqLyric.lyric
            ? separateEmbeddedTranslations(parseLrcOrPlain(qqLyric.lyric, qqMeta.duration), hasSepTrans, sepOpts)
            : parsedQrc;
        if (baseLines.length < 2) return [];
        if (isWrongForeignLyricForChineseCover(baseLines, qqMeta.name)) {
          const healed = await tryHealChineseCoverLyrics(id, qqMeta);
          if (healed) return healed;
        }
        const enhanced = await upgradeNativeLrcCrossPlatform("qq", id, baseLines, qqMeta, {
          hasSepTrans,
          qqSongMid: qq.songmid,
          qqSongId: qq.songid,
        });
        let finalLines = enhanced ?? baseLines;
        if (!enhanced && baseLines.some((l) => l.untimed)) {
          const rescued = await rescueTimedLyricsCrossPlatform("qq", id, baseLines, qqMeta);
          if (rescued) finalLines = rescued;
        }
        attachTransLrc(finalLines, qqLyric.trans);
        return await enrichForeignLyricsWithTranslation("qq", id, finalLines, qqMeta);
      }
      return [];
    }
    // 网易云全源对称逐字引擎：严格以网易云原生是否有词为准（无词直接返回 [] 显示纯音乐，绝不跨端口补词）
    // 1. 网易云原生真 YRC  2. 统一跨源逐字（AMLL TTML / 酷狗 KRC Top-3 / 本机 QQ QRC）  3. 网易云 KLYRIC / LRC
    type LyricResp = {
      nolyric?: boolean;
      uncollected?: boolean;
      lrc?: { lyric?: string };
      tlyric?: { lyric?: string };
      ytlrc?: { lyric?: string };
      yrc?: { lyric?: string };
      klyric?: { lyric?: string };
    };
    let data: LyricResp | null = null;
    try {
      data = await api<LyricResp>("/lyric/new", { id: String(id) });
    } catch {
      data = null;
    }
    if (!data || (!data.yrc?.lyric && !data.klyric?.lyric && !data.lrc?.lyric)) {
      data = await api<LyricResp>("/lyric", { id: String(id) });
    }
    if (isInstrumentalNeteaseResp(data)) return [];

    const sepOpts = { title: meta?.name, artist: meta?.artist };
    const rawYrc = parseYrcRaw(data?.yrc?.lyric ?? "");
    const rawKlyric = rawYrc.length >= 2 ? [] : parseKlyricRaw(data?.klyric?.lyric ?? "");
    // 借鉴 Folia：网易云有 YRC 时优先挂载与 YRC 时间轴严格对齐的 ytlrc；若 ytlrc 有效唱句不足 2 行则自动回退 tlyric
    const ytlrcRaw = rawYrc.length >= 2 && data?.ytlrc?.lyric ? data.ytlrc.lyric : "";
    const tlyricRaw = data?.tlyric?.lyric ?? "";
    const ytlrcCount = ytlrcRaw
      ? parseLrcRaw(ytlrcRaw).filter((l) => {
          const s = l.text.trim();
          return Boolean(s) && s !== "//" && !CREDIT_LINE_RE.test(s);
        }).length
      : 0;
    const preferredTransRaw = ytlrcCount >= 2 ? ytlrcRaw : tlyricRaw || ytlrcRaw;
    const rawTrans = parseLrcRaw(preferredTransRaw);
    const rawOrig = parseLrcRaw(data?.lrc?.lyric ?? "");

    const hasSepTrans = rawTrans.length > 0;
    const neMeta: LrcFetchMeta | undefined = meta?.name
      ? {
          name: meta.name,
          artist: meta.artist,
          album: meta.album,
          duration: meta.duration && meta.duration > 15 ? meta.duration : undefined,
        }
      : undefined;

    // 原生没有任何带时间轴人声歌词时，先确认是否确有纯文本人声歌词（绝不给纯音乐补词）；
    // 若确有纯文本歌词，则拿剥离署名后的纯文本作核验骨架去跨平台取真同步/逐字歌词，不再直接返回均分假时间戳！
    if (rawYrc.length < 2 && rawKlyric.length < 2 && rawOrig.length < 2) {
      const plain = parsePlainLyricsFallback(data?.lrc?.lyric ?? "", meta?.duration);
      if (plain.length < 2) return [];
      const cleanPlain = separateEmbeddedTranslations(plain, false, sepOpts);
      if (neMeta) {
        if (isWrongForeignLyricForChineseCover(cleanPlain, neMeta.name)) {
          const healed = await tryHealChineseCoverLyrics(id, neMeta);
          if (healed) return healed;
        }
        const upgradedPlain = await upgradeNativeLrcCrossPlatform("netease", id, cleanPlain, neMeta, { hasSepTrans });
        if (upgradedPlain) {
          if (rawTrans.length) attachTransLrc(upgradedPlain, (data?.ytlrc?.lyric || data?.tlyric?.lyric) ?? "");
          return upgradedPlain;
        }
        const rescuedPlain = await rescueTimedLyricsCrossPlatform("netease", id, cleanPlain, neMeta);
        if (rescuedPlain) {
          if (rawTrans.length) attachTransLrc(rescuedPlain, (data?.ytlrc?.lyric || data?.tlyric?.lyric) ?? "");
          return rescuedPlain;
        }
      }
      return cleanPlain;
    }

    let merged: Lrc[] = [];
    if (rawYrc.length >= 2 && isRealWordSynced(rawYrc)) {
      merged = rawYrc;
    } else if (rawOrig.length >= 2 || rawYrc.length >= 2) {
      // 先对原生骨架做内嵌双语剥离，避免外文双语行失配；严禁拿估算尾奏时长硬卡酷狗/QQ
      const rawSkeleton: Lrc[] = (rawOrig.length >= 2 ? rawOrig : rawYrc).map((l) => ({
        t: l.t,
        ...(typeof l.end === "number" ? { end: l.end } : {}),
        text: l.text,
        timingSource: "lrc" as const,
      }));
      const cleanSkeleton = separateEmbeddedTranslations(rawSkeleton, hasSepTrans, sepOpts);
      if (neMeta && isWrongForeignLyricForChineseCover(cleanSkeleton, neMeta.name)) {
        const healed = await tryHealChineseCoverLyrics(id, neMeta);
        if (healed) return healed;
      }
      const upgraded = await upgradeNativeLrcCrossPlatform("netease", id, cleanSkeleton, neMeta, { hasSepTrans });
      if (upgraded) {
        merged = upgraded;
      } else if (rawKlyric.length >= 2 && isRealWordSynced(rawKlyric)) {
        merged = rawKlyric;
      } else if (rawYrc.length >= 2) {
        merged = rawYrc;
      }
    } else if (rawKlyric.length >= 2) {
      merged = rawKlyric;
    }
    if (!merged.length) {
      merged = rawOrig.map((item) => ({
        t: item.t,
        ...(typeof item.end === "number" ? { end: item.end } : {}),
        text: item.text,
        timingSource: "lrc" as const,
      }));
    }

    // 1. 全格式统一剥离内嵌/同时间戳双语译文至 line.trans，彻底防止译文漏入动效舞台且绝不吞中英混唱中文句
    merged = separateEmbeddedTranslations(merged, rawTrans.length > 0, sepOpts);

    // 若网易云原生 YRC/KLYRIC 自身对中文翻唱挂错了纯韩/日文词，尝试带翻唱歌手名精准自愈
    if (neMeta && isWrongForeignLyricForChineseCover(merged, neMeta.name)) {
      const healed = await tryHealChineseCoverLyrics(id, neMeta);
      if (healed) return healed;
    }

    // 2. 再把独立的 ytlrc/tlyric 翻译按 1 对 1 最近时间戳（≤0.95s，兼容 LRC/QRC）挂到对应非制作人员原词上
    if (preferredTransRaw && merged.length) {
      attachTransLrc(merged, preferredTransRaw);
    }
    if (!merged.length) {
      const plain = parsePlainLyricsFallback(data?.lrc?.lyric ?? "", meta?.duration);
      if (plain.length >= 2) {
        const cleanPlain = separateEmbeddedTranslations(plain, false, sepOpts);
        return await enrichForeignLyricsWithTranslation("netease", id, cleanPlain, neMeta);
      }
    }
    return await enrichForeignLyricsWithTranslation("netease", id, merged, neMeta);
  } catch {
    return [];
  }
}

/** 解析网易云逐字 YRC 歌词：支持 2/3 参数元组、词内含括号、绝对/相对词时间自动识别 */
function parseYrcRaw(raw: string): Lrc[] {
  if (!raw) return [];
  const out: Lrc[] = [];
  const lineRe = /^\[(\d+),(\d+)\](.*)$/;
  // 只匹配时间元组本身，随后按相邻元组切片取词，避免歌词里自带 "(Ooh)" 等括号被截断
  const tupleRe = /\((\d+),(\d+)(?:,\d+)?\)/g;
  for (const rawLine of raw.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("{")) continue;
    const m = lineRe.exec(trimmed);
    if (!m) continue;
    const lineStartMs = Number(m[1]);
    const lineDurMs = Math.max(150, Number(m[2]));
    const lineStart = lineStartMs / 1000;
    const lineEnd = (lineStartMs + lineDurMs) / 1000;
    const body = m[3];

    const tokens = [...body.matchAll(tupleRe)];
    if (!tokens.length) continue;

    // 自动判定词起始值是“相对行首毫秒”还是“绝对毫秒”
    const firstVal = Number(tokens[0][1]);
    const isRelative = lineStartMs >= 1500 && firstVal < lineStartMs * 0.5 && firstVal <= lineDurMs + 500;

    const words: LrcWord[] = [];
    let full = "";
    let prevStart = lineStart;
    let maxWordEnd = lineStart;
    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      const textStart = (tok.index ?? 0) + tok[0].length;
      const textEnd = i + 1 < tokens.length ? (tokens[i + 1].index ?? body.length) : body.length;
      const wText = decodeLyricHtmlEntities(body.slice(textStart, textEnd));
      if (!wText) continue;

      const rawStartMs = Number(tok[1]);
      const rawDurMs = Math.max(20, Number(tok[2]));
      const absStart = (isRelative ? lineStartMs + rawStartMs : rawStartMs) / 1000;
      // 严禁拿 prevEnd 覆盖 absStart：网易云真实 YRC 常有前后字轻微叠音，强推 prevEnd 会把整行后面的字越推越晚！
      const startTime = Math.max(prevStart, absStart);
      const endTime = Math.max(startTime + 0.02, Math.min(lineEnd + 0.4, absStart + rawDurMs / 1000));
      full += wText;
      if (wText.trim().length > 0) {
        words.push({ text: wText, startTime, endTime });
        prevStart = startTime;
        if (endTime > maxWordEnd) maxWordEnd = endTime;
      }
    }
    const cleanText = decodeStructuredLyricText(full);
    if (!cleanText) continue;
    out.push({
      t: lineStart,
      end: Math.max(lineEnd, maxWordEnd),
      text: cleanText,
      timingSource: "yrc",
      ...(words.length ? { words } : {}),
    });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** 兼容网易云 klyric 逐字卡拉OK格式：[mm:ss.xx](offsetMs,durMs)词 或 [startMs,durMs](0,durMs)词 */
function parseKlyricRaw(raw: string): Lrc[] {
  if (!raw) return [];
  const asYrc = parseYrcRaw(raw);
  if (asYrc.length >= 2) return asYrc;

  const out: Lrc[] = [];
  const lrcHeaderRe = /^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\](.*)$/;
  const tupleRe = /\((\d+),(\d+)(?:,\d+)?\)/g;
  for (const rawLine of raw.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const hm = lrcHeaderRe.exec(trimmed);
    if (!hm) continue;
    const msRaw = hm[3] || "0";
    const frac = Number(msRaw) / (msRaw.length === 3 ? 1000 : msRaw.length === 2 ? 100 : 10);
    const lineStart = Number(hm[1]) * 60 + Number(hm[2]) + frac;
    const body = hm[4];
    const tokens = [...body.matchAll(tupleRe)];
    if (!tokens.length) continue;

    const words: LrcWord[] = [];
    let full = "";
    let cursor = lineStart;
    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      const textStart = (tok.index ?? 0) + tok[0].length;
      const textEnd = i + 1 < tokens.length ? (tokens[i + 1].index ?? body.length) : body.length;
      const wText = decodeLyricHtmlEntities(body.slice(textStart, textEnd));
      if (!wText) continue;
      const a = Number(tok[1]) / 1000;
      const dur = Math.max(0.02, Number(tok[2]) / 1000);
      // klyric 的首参数常为 0（按累计时长推进）或相对行首偏移
      const startTime = a > 0 ? Math.max(cursor, lineStart + a) : cursor;
      const endTime = startTime + dur;
      full += wText;
      if (wText.trim().length > 0) {
        words.push({ text: wText, startTime, endTime });
      }
      cursor = endTime;
    }
    const cleanText = decodeStructuredLyricText(full);
    if (!cleanText || !words.length) continue;
    out.push({
      t: lineStart,
      end: Math.max(lineStart + 0.25, cursor),
      text: cleanText,
      timingSource: "klyric",
      words,
    });
  }
  return out.sort((a, b) => a.t - b.t);
}

const amllTtmlCache = new Map<string, Lrc[]>();

function parseTtmlClock(raw: string | null): number | null {
  if (!raw) return null;
  const s = raw.trim();
  if (!s) return null;
  if (/^\d+(?:\.\d+)?s$/i.test(s)) return parseFloat(s);
  const parts = s.split(":");
  if (parts.length === 3) {
    const h = Number(parts[0]);
    const m = Number(parts[1]);
    const sec = Number(parts[2]);
    if (Number.isFinite(h) && Number.isFinite(m) && Number.isFinite(sec)) return h * 3600 + m * 60 + sec;
  } else if (parts.length === 2) {
    const m = Number(parts[0]);
    const sec = Number(parts[1]);
    if (Number.isFinite(m) && Number.isFinite(sec)) return m * 60 + sec;
  } else {
    const sec = Number(s);
    if (Number.isFinite(sec)) return sec;
  }
  return null;
}

/** 解析 Apple Music / AMLL 标准 TTML 毫秒级逐字歌词 */
function parseTtmlRaw(xml: string): Lrc[] {
  if (!xml || !xml.includes("<p")) return [];
  try {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    if (doc.querySelector("parsererror")) return [];
    const out: Lrc[] = [];
    const paragraphs = Array.from(doc.getElementsByTagName("p"));
    let wordTimedLines = 0;

    for (const p of paragraphs) {
      const pBegin = parseTtmlClock(p.getAttribute("begin"));
      const pEnd = parseTtmlClock(p.getAttribute("end"));
      if (pBegin === null) continue;

      const words: LrcWord[] = [];
      let full = "";
      let trans = "";

      for (const child of Array.from(p.childNodes)) {
        if (child.nodeType === Node.TEXT_NODE) {
          const txt = child.textContent ?? "";
          if (txt) full += txt;
          continue;
        }
        if (child.nodeType !== Node.ELEMENT_NODE) continue;
        const el = child as Element;
        if (el.localName !== "span") continue;
        const role = (el.getAttribute("ttm:role") || el.getAttribute("role") || "").toLowerCase();
        if (role === "x-translation") {
          const tText = decodeStructuredLyricText(el.textContent ?? "");
          if (tText) trans = trans ? `${trans} ${tText}` : tText;
          continue;
        }
        if (role === "x-roman" || role === "x-bg") continue;

        const wText = decodeLyricHtmlEntities(el.textContent ?? "");
        const wBegin = parseTtmlClock(el.getAttribute("begin"));
        const wEnd = parseTtmlClock(el.getAttribute("end"));
        if (!wText) continue;
        full += wText;
        if (wBegin !== null && wText.trim().length > 0) {
          const startTime = Math.max(0, wBegin);
          const endTime = wEnd !== null && wEnd > startTime ? wEnd : startTime + 0.18;
          words.push({ text: wText, startTime, endTime });
        }
      }

      const cleanText = decodeStructuredLyricText(full.replace(/\s+/g, " "));
      if (!cleanText) continue;
      if (words.length >= 1) wordTimedLines += 1;
      const lastWordEnd = words.length ? words[words.length - 1].endTime : pBegin + 0.5;
      const lineEnd = pEnd !== null && pEnd > pBegin ? Math.max(pEnd, lastWordEnd) : lastWordEnd;
      out.push({
        t: pBegin,
        end: lineEnd,
        text: cleanText,
        ...(trans ? { trans } : {}),
        timingSource: "ttml",
        ...(words.length ? { words } : {}),
      });
    }
    return wordTimedLines >= 2 ? out.sort((a, b) => a.t - b.t) : [];
  } catch {
    return [];
  }
}

/** 跨平台逐字二级兜底：优先查官方 api.amll.dev（支持网易云 ID + QQ mid/songid），失败再回退 jsDelivr CDN */
const AMLL_TTML_CACHE_MAX = 36;
function setAmllTtmlCache(key: string, val: Lrc[]): void {
  if (amllTtmlCache.has(key)) amllTtmlCache.delete(key);
  amllTtmlCache.set(key, val);
  while (amllTtmlCache.size > AMLL_TTML_CACHE_MAX) {
    const oldest = amllTtmlCache.keys().next().value;
    if (oldest === undefined) break;
    amllTtmlCache.delete(oldest);
  }
}

async function fetchAmllTtml(
  id: number | string,
  platform: "ncm" | "qq" = "ncm",
): Promise<Lrc[]> {
  const idStr = String(id ?? "").trim();
  if (!idStr || (platform === "ncm" && Number(idStr) <= 0)) return [];
  const cacheKey = `${platform}:${idStr}`;
  const cached = amllTtmlCache.get(cacheKey);
  if (cached !== undefined) {
    amllTtmlCache.delete(cacheKey);
    amllTtmlCache.set(cacheKey, cached);
    return cached;
  }

  const queryParam = platform === "qq" ? "qqMusicId" : "ncmMusicId";
  const apiUrlStr = `https://api.amll.dev/v1/lyrics/get?${queryParam}=${encodeURIComponent(idStr)}`;
  let confirmedNotFound = false;
  {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 3500);
    try {
      const res = await fetch(apiUrlStr, { credentials: "omit", signal: ctrl.signal });
      if (res.status === 404) {
        confirmedNotFound = true;
      } else if (res.ok) {
        const json = (await res.json()) as { status?: number; data?: { lyrics?: string | null } | null };
        const ttml = json?.status === 200 ? json.data?.lyrics : null;
        if (ttml && /<tt(?:\s|>)/i.test(ttml)) {
          const parsed = parseTtmlRaw(ttml);
          setAmllTtmlCache(cacheKey, parsed);
          return parsed;
        }
        if (json?.status === 404) confirmedNotFound = true;
      }
    } catch {
      /* 官方 API 不可达时降级到 jsDelivr CDN */
    } finally {
      window.clearTimeout(timer);
    }
  }
  if (confirmedNotFound) {
    setAmllTtmlCache(cacheKey, []);
    return [];
  }

  const folder = platform === "qq" ? "qq-lyrics" : "ncm-lyrics";
  const urls = [
    `https://cdn.jsdelivr.net/gh/amll-dev/amll-ttml-db@main/${folder}/${encodeURIComponent(idStr)}.ttml`,
    `https://fastly.jsdelivr.net/gh/amll-dev/amll-ttml-db@main/${folder}/${encodeURIComponent(idStr)}.ttml`,
  ];
  for (const url of urls) {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 2600);
    try {
      const res = await fetch(url, { credentials: "omit", signal: ctrl.signal });
      if (res.status === 404) {
        setAmllTtmlCache(cacheKey, []);
        return [];
      }
      if (!res.ok) continue;
      const xml = await res.text();
      const parsed = parseTtmlRaw(xml);
      setAmllTtmlCache(cacheKey, parsed);
      return parsed;
    } catch {
      /* 尝试下一条镜像线路 */
    } finally {
      window.clearTimeout(timer);
    }
  }
  return [];
}

type WordCandidate = {
  lines: Lrc[];
  durationSec?: number;
  source?: LrcTimingSource;
  highConfidenceIdentity?: boolean;
  exactPlatformId?: boolean;
  label?: string;
};
const amllSearchCache = new Map<string, { candidates: WordCandidate[]; at: number }>();
const kugouKrcCandCache = new Map<string, { candidates: WordCandidate[]; at: number }>();
const qqQrcCrossCache = new Map<string, { candidates: WordCandidate[]; at: number }>();
const neteaseWordCrossCache = new Map<string, { candidates: WordCandidate[]; at: number }>();
const KRC_EMPTY_TTL_MS = 60_000;

/** 跨平台按歌名+歌手检索官方 AMLL TTML DB（补齐重发专辑/单曲版 ID 差异导致直查 ID 404 的热门曲目） */
async function fetchAmllSearchCandidates(meta: LrcFetchMeta): Promise<WordCandidate[]> {
  const cleanName = cleanLyricTitle(meta.name || "");
  const versionedName = normalizeTitlePreserveVersion(meta.name || "");
  if (!cleanName && !versionedName) return [];
  const coverTrack = hasCoverOrVersionMarker(meta.name);
  const title = coverTrack && versionedName ? versionedName : cleanName || versionedName;
  const artists = extractLyricArtistCandidates(meta.artist || "");
  const primaryArtist = artists[0] || "";
  const cacheKey = `${title.toLowerCase()}|${primaryArtist.toLowerCase()}|${coverTrack ? "c" : "n"}`;
  const cached = amllSearchCache.get(cacheKey);
  if (cached && (cached.candidates.length > 0 || Date.now() - cached.at < KRC_EMPTY_TTL_MS)) {
    return cached.candidates;
  }

  type AmllSongItem = {
    musicNames?: string[];
    artistNames?: string[];
    albumNames?: string[];
    ncmMusicIds?: string[];
    qqMusicIds?: string[];
  };
  const searchOnce = async (mName: string, aName: string): Promise<AmllSongItem[]> => {
    const qs = new URLSearchParams({ musicName: mName, pageSize: "25" });
    if (aName) qs.set("artistName", aName);
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 3400);
    try {
      const res = await fetch(`https://api.amll.dev/v1/lyrics/search?${qs}`, {
        credentials: "omit",
        signal: ctrl.signal,
      });
      if (!res.ok) return [];
      const json = (await res.json()) as { status?: number; data?: { items?: AmllSongItem[] } | null };
      return json?.status === 200 && Array.isArray(json.data?.items) ? json.data.items : [];
    } catch {
      return [];
    } finally {
      window.clearTimeout(timer);
    }
  };

  try {
    let items = await searchOnce(title, primaryArtist);
    if (!items.length && cleanName && cleanName !== title && primaryArtist) {
      items = await searchOnce(cleanName, primaryArtist);
    }
    if (!items.length) {
      const simpTitle = toSimplifiedSearchText(title);
      const simpArtist = toSimplifiedSearchText(primaryArtist);
      if (simpTitle !== title || simpArtist !== primaryArtist) {
        items = await searchOnce(simpTitle, simpArtist);
      }
    }
    if (!items.length && primaryArtist && !coverTrack) {
      items = await searchOnce(cleanName || title, "");
    }
    if (!items.length) {
      amllSearchCache.set(cacheKey, { candidates: [], at: Date.now() });
      return [];
    }

    const targetVerKey = normalizeMatchKeyPreserveVersion(meta.name || "");
    const targetKey = normalizeMatchKey(meta.name || "");
    const artistKeys = artists.map((a) => normalizeMatchKey(a)).filter(Boolean);
    const targetAlbumKey = normalizeAlbumMatchKey(meta.album);
    const scored = items
      .map((item) => {
        const names = Array.isArray(item.musicNames) ? item.musicNames : [];
        const artNames = Array.isArray(item.artistNames) ? item.artistNames : [];
        const albNames = Array.isArray(item.albumNames) ? item.albumNames : [];
        let titleExact = false;
        let titleOk = false;
        for (const nm of names) {
          const nVer = normalizeMatchKeyPreserveVersion(nm);
          const nClean = normalizeMatchKey(nm);
          if (targetVerKey && nVer === targetVerKey) {
            titleExact = true;
            titleOk = true;
            break;
          }
          if (targetKey && nClean && (nClean === targetKey || nClean.includes(targetKey) || targetKey.includes(nClean))) {
            titleOk = true;
          }
        }
        if (!titleOk) return null;
        const artOk =
          !artistKeys.length ||
          artNames.some((an) => {
            const ak = normalizeMatchKey(an);
            return Boolean(ak && artistKeys.some((k) => ak.includes(k) || k.includes(ak)));
          });
        const albumOk = Boolean(targetAlbumKey && albNames.some((al) => isReliableAlbumMatch(targetAlbumKey, al)));
        const reliableIdentity = artOk || (!coverTrack && albumOk);
        if (artistKeys.length && coverTrack && !artOk) return null;
        if (artistKeys.length && !reliableIdentity && !titleExact) return null;
        const ncmId = item.ncmMusicIds?.find((v) => /^\d+$/.test(String(v)));
        const qqId = item.qqMusicIds?.find((v) => String(v).trim().length > 0);
        if (!ncmId && !qqId) return null;
        const score = (titleExact ? 50 : 34) + (artOk ? 35 : 0) + (albumOk ? 22 : 0);
        return { item, ncmId, qqId, artOk, albumOk, reliableIdentity, titleExact, score, label: `${names[0] || title} - ${artNames[0] || primaryArtist}` };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    const out: WordCandidate[] = [];
    const fetched = await Promise.all(
      scored.map(async (entry) => {
        const lines = entry.ncmId
          ? await fetchAmllTtml(entry.ncmId, "ncm")
          : entry.qqId
            ? await fetchAmllTtml(entry.qqId, "qq")
            : [];
        if (lines.length >= 2 && isRealWordSynced(lines)) {
          return {
            lines,
            source: "ttml" as const,
            highConfidenceIdentity: entry.reliableIdentity && entry.titleExact,
            label: `AMLL · ${entry.label}`,
          };
        }
        return null;
      }),
    );
    for (const f of fetched) if (f) out.push(f);
    amllSearchCache.set(cacheKey, { candidates: out, at: Date.now() });
    return out;
  } catch {
    return [];
  }
}

export type CrossWordSourcePreference = "auto" | "kugou" | "qq" | "netease";

let krcCrossEnhanceEnabled = true;
let crossWordSourcePref: CrossWordSourcePreference = "auto";

export function setKrcCrossEnhanceEnabled(enabled: boolean): void {
  krcCrossEnhanceEnabled = Boolean(enabled);
}

export function isKrcCrossEnhanceEnabled(): boolean {
  return krcCrossEnhanceEnabled;
}

export function setCrossWordSourcePreference(pref: CrossWordSourcePreference): void {
  crossWordSourcePref = pref === "kugou" || pref === "qq" || pref === "netease" ? pref : "auto";
}

export function getCrossWordSourcePreference(): CrossWordSourcePreference {
  return crossWordSourcePref;
}

/** 检测歌词是否拥有真正的逐字/逐词时间轴（拦截每行只有 1 个整句 token 的伪逐字） */
export function isRealWordSynced(lines: Lrc[]): boolean {
  if (!lines.length) return false;
  let singing = 0;
  let realWordLines = 0;
  for (const line of lines) {
    const t = line.text.trim();
    if (t.length < 2 || CREDIT_LINE_RE.test(t)) continue;
    singing += 1;
    const wCount = line.words?.length ?? 0;
    if (wCount >= 2 || (wCount === 1 && [...t.replace(/\s+/g, "")].length <= 2)) {
      realWordLines += 1;
    }
  }
  if (singing === 0) return false;
  return realWordLines >= Math.min(3, singing) && realWordLines / singing >= 0.5;
}

/** 解码酷狗 KRC 头部 [language:<base64>] 中的官方句级中文译文（type===1，严格排除 type===0 音译/罗马音） */
function parseKugouKrcLanguageTrans(normalized: string): string[] {
  const m = /\[language:([A-Za-z0-9+/=_\-\s]+)\]/i.exec(normalized);
  if (!m?.[1]) return [];
  try {
    const cleanB64 = m[1].replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
    const padded = cleanB64.length % 4 === 0 ? cleanB64 : cleanB64 + "=".repeat(4 - (cleanB64.length % 4));
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    const jsonText = new TextDecoder("utf-8").decode(bytes);
    const parsed = JSON.parse(jsonText) as {
      content?: Array<{ type?: number; lyricContent?: unknown[] }>;
    };
    const list = Array.isArray(parsed?.content) ? parsed.content : [];
    const transTrack = list.find((c) => Number(c?.type) === 1 && Array.isArray(c?.lyricContent));
    if (!transTrack?.lyricContent) return [];
    return transTrack.lyricContent.map((row) => {
      const joined = Array.isArray(row) ? row.map((seg) => String(seg ?? "")).join("") : String(row ?? "");
      const clean = decodeStructuredLyricText(joined);
      return clean === "//" ? "" : clean;
    });
  } catch {
    return [];
  }
}

/** 解析酷狗解密后的 KRC 逐字歌词：[lineStartMs,lineDurMs]<wordOffsetMs,wordDurMs,0>字，并同步提取 [language] 官方中文译文 */
export function parseKugouKrcRaw(raw: string): Lrc[] {
  if (!raw) return [];
  const normalized = raw.replace(/^\uFEFF/, "");
  let offsetSec = 0;
  const offMatch = /\[offset:\s*([+-]?\d+)\s*\]/i.exec(normalized);
  if (offMatch) {
    const ms = Number(offMatch[1]);
    if (Number.isFinite(ms) && Math.abs(ms) <= 15000) offsetSec = ms / 1000;
  }
  const langTrans = parseKugouKrcLanguageTrans(normalized);
  const out: Lrc[] = [];
  const lineRe = /^\[(\d+),(\d+)\](.*)$/;
  const wordRe = /<(\d+),(\d+)(?:,\d+)?>/g;
  // 严格按原始 [start,dur] 行序对齐 lyricContent[rawLineIdx]，绝不因跳过空行/无 token 行而错位！
  let rawLineIdx = -1;

  for (const rawLine of normalized.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const m = lineRe.exec(trimmed);
    if (!m) continue;
    rawLineIdx += 1;
    const lineStartMs = Number(m[1]);
    const lineDurMs = Math.max(120, Number(m[2]));
    const lineStart = Math.max(0, lineStartMs / 1000 - offsetSec);
    const lineEnd = Math.max(lineStart + 0.12, (lineStartMs + lineDurMs) / 1000 - offsetSec);
    const body = m[3];
    const tokens = [...body.matchAll(wordRe)];
    if (!tokens.length) continue;

    const words: LrcWord[] = [];
    let full = "";
    let prevStart = lineStart;
    let maxEnd = lineStart;
    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      const textStart = (tok.index ?? 0) + tok[0].length;
      const textEnd = i + 1 < tokens.length ? (tokens[i + 1].index ?? body.length) : body.length;
      const wText = decodeLyricHtmlEntities(body.slice(textStart, textEnd));
      if (!wText) continue;
      const relMs = Number(tok[1]);
      const durMs = Math.max(20, Number(tok[2]));
      const absStart = Math.max(0, (lineStartMs + relMs) / 1000 - offsetSec);
      const startTime = Math.max(prevStart, absStart);
      const endTime = Math.max(startTime + 0.02, absStart + durMs / 1000);
      full += wText;
      if (wText.trim().length > 0) {
        words.push({ text: wText, startTime, endTime });
        prevStart = startTime;
        if (endTime > maxEnd) maxEnd = endTime;
      }
    }
    const cleanText = decodeStructuredLyricText(full);
    if (!cleanText || !words.length) continue;
    const rawTr = rawLineIdx >= 0 && rawLineIdx < langTrans.length ? langTrans[rawLineIdx] : "";
    const trans =
      rawTr && rawTr !== cleanText && !CREDIT_LINE_RE.test(cleanText) && !CREDIT_LINE_RE.test(rawTr)
        ? rawTr
        : undefined;
    out.push({
      t: lineStart,
      end: Math.max(lineEnd, maxEnd),
      text: cleanText,
      ...(trans ? { trans } : {}),
      timingSource: "krc",
      words,
    });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** 解析 QQ 音乐原生 QRC 逐字歌词：[lineStartMs,lineDurMs]字(wordStartMs,wordDurMs)... */
function parseQqQrcRaw(raw: string): Lrc[] {
  if (!raw) return [];
  const normalized = raw.replace(/^\uFEFF/, "");
  let offsetSec = 0;
  const offMatch = /\[offset:\s*([+-]?\d+)\s*\]/i.exec(normalized);
  if (offMatch) {
    const ms = Number(offMatch[1]);
    if (Number.isFinite(ms) && Math.abs(ms) <= 15000) offsetSec = ms / 1000;
  }
  const out: Lrc[] = [];
  const lineRe = /^\[(\d+),(\d+)\](.*)$/;
  const wordTupleRe = /\((\d+),(\d+)(?:,\d+)?\)/g;

  for (const rawLine of normalized.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const m = lineRe.exec(trimmed);
    if (!m) continue;
    const lineStartMs = Number(m[1]);
    const lineDurMs = Math.max(120, Number(m[2]));
    const lineStart = Math.max(0, lineStartMs / 1000 - offsetSec);
    const lineEnd = Math.max(lineStart + 0.12, (lineStartMs + lineDurMs) / 1000 - offsetSec);
    const body = m[3];
    const tokens = [...body.matchAll(wordTupleRe)];
    if (!tokens.length) continue;

    // QQ QRC 词时间戳通常为绝对毫秒，但也兼容少数相对行首毫秒格式
    const firstStartVal = Number(tokens[0][1]);
    const isRelative =
      lineStartMs >= 1500 &&
      firstStartVal < lineStartMs * 0.5 &&
      firstStartVal <= lineDurMs + 500;

    const words: LrcWord[] = [];
    let full = "";
    let prevSliceEnd = 0;
    let prevStart = lineStart;
    let maxEnd = lineStart;

    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      const tokIndex = tok.index ?? 0;
      const wText = decodeLyricHtmlEntities(body.slice(prevSliceEnd, tokIndex));
      prevSliceEnd = tokIndex + tok[0].length;
      if (!wText) continue;

      const rawStartMs = Number(tok[1]);
      const durMs = Math.max(20, Number(tok[2]));
      const absStartMs = isRelative ? lineStartMs + rawStartMs : rawStartMs;
      const absStart = Math.max(0, absStartMs / 1000 - offsetSec);
      const startTime = Math.max(prevStart, absStart);
      const endTime = Math.max(startTime + 0.02, absStart + durMs / 1000);
      full += wText;

      if (wText.trim().length > 0) {
        words.push({ text: wText, startTime, endTime });
        prevStart = startTime;
        if (endTime > maxEnd) maxEnd = endTime;
      } else if (words.length > 0) {
        // 保留英文/混排词间空格，避免逐字渲染时单词粘连
        words[words.length - 1].text += wText;
      }
    }

    const cleanText = decodeStructuredLyricText(full);
    if (!cleanText || !words.length) continue;
    out.push({
      t: lineStart,
      end: Math.max(lineEnd, maxEnd),
      text: cleanText,
      timingSource: "qrc",
      words,
    });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** 同时兼容标准 LRC ([mm:ss.xx]) 与 QQ QRC 毫秒格式 ([startMs,durMs]译文) 的译文解析器 */
function parseTransTimeline(rawTransText: string): { t: number; text: string }[] {
  const fromLrc = parseLrcRaw(rawTransText)
    .map((x) => ({ t: x.t, text: x.text.trim() }))
    .filter((x) => Boolean(x.text) && x.text !== "//");

  const normalized = rawTransText.replace(/^\uFEFF/, "");
  let offsetSec = 0;
  const offMatch = /\[offset:\s*([+-]?\d+)\s*\]/i.exec(normalized);
  if (offMatch) {
    const ms = Number(offMatch[1]);
    if (Number.isFinite(ms) && Math.abs(ms) <= 15000) offsetSec = ms / 1000;
  }
  const fromQrc: { t: number; text: string }[] = [];
  const qrcLineRe = /^\[(\d+),(\d+)\](.*)$/;
  for (const rawLine of normalized.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const m = qrcLineRe.exec(trimmed);
    if (!m) continue;
    const startSec = Math.max(0, Number(m[1]) / 1000 - offsetSec);
    const cleaned = decodeStructuredLyricText(m[3].replace(/\(\d+,\d+(?:,\d+)?\)/g, ""));
    if (!cleaned || cleaned === "//") continue;
    fromQrc.push({ t: startSec, text: cleaned });
  }
  fromQrc.sort((a, b) => a.t - b.t);
  return fromQrc.length > fromLrc.length ? fromQrc : fromLrc;
}

/** 将 LRC/QRC 译文按最近时间戳（≤0.95s）一对一挂载到逐字/逐行歌词上（自动跳过 QQ 占位符 "//"） */
export function attachTransLrc(lines: Lrc[], rawTransText?: string) {
  if (!rawTransText || !lines.length) return;
  const rawTrans = parseTransTimeline(rawTransText);
  if (!rawTrans.length) return;
  const usedTrans = new Set<number>();
  for (const line of lines) {
    if (line.trans || CREDIT_LINE_RE.test(line.text)) continue;
    let bestIdx = -1;
    let bestDiff = 0.96;
    for (let k = 0; k < rawTrans.length; k += 1) {
      if (usedTrans.has(k)) continue;
      const diff = Math.abs(rawTrans[k].t - line.t);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = k;
      }
      if (rawTrans[k].t > line.t + 0.95) break;
    }
    if (bestIdx >= 0 && rawTrans[bestIdx].text !== line.text && !CREDIT_LINE_RE.test(rawTrans[bestIdx].text)) {
      usedTrans.add(bestIdx);
      line.trans = rawTrans[bestIdx].text;
    }
  }
}

// 常用繁→简映射（空格分隔严格 2 字对，消除港台繁体与日文汉字在跨源匹配与搜索词中的差异，绝不改动原平台显示字形）
const TRAD_TO_SIMP_PAIRS =
  "愛爱 說说 時时 們们 這这 個个 來来 為为 過过 還还 經经 讓让 給给 樣样 問问 間间 會会 動动 發发 覺觉 聽听 夢梦 淚泪 涙泪 願愿 遠远 歡欢 憶忆 飛飞 離离 聲声 塵尘 傷伤 擁拥 戀恋 錯错 難难 輕轻 歲岁 邊边 裡里 裏里 雲云 風风 藍蓝 紅红 畫画 誰谁 該该 認认 寫写 滿满 溫温 燈灯 點点 變变 進进 選选 總总 卻却 應应 關关 開开 門门 頭头 臉脸 獨独 靜静 轉转 輪轮 迴回 紀纪 紙纸 細细 終终 結结 絕绝 緊紧 練练 續续 繼继 網网 義义 習习 聯联 興兴 舊旧 萬万 葉叶 蒼苍 處处 號号 見见 視视 親亲 試试 詩诗 話话 語语 誠诚 調调 談谈 請请 論论 謝谢 證证 記记 許许 訴诉 詞词 誤误 講讲 謠谣 識识 讀读 譯译 護护 讚赞 貝贝 負负 財财 責责 貴贵 買买 費费 貼贴 賞赏 賽赛 贊赞 贈赠 贏赢 趕赶 躍跃 車车 軌轨 軟软 載载 輩辈 轟轰 辭辞 達达 違违 連连 週周 運运 遊游 遙遥 適适 遺遗 邁迈 鄰邻 鄉乡 釋释 鐘钟 鎖锁 鏡镜 長长 閃闪 閉闭 閒闲 聞闻 闊阔 隊队 陽阳 陰阴 陣阵 階阶 際际 隨随 隱隐 隻只 雙双 電电 霧雾 靈灵 響响 頁页 頂顶 項项 順顺 須须 頓顿 領领 頻频 題题 額额 顏颜 類类 顧顾 顯显 飯饭 飲饮 飾饰 餘余 館馆 馬马 駐驻 駕驾 駿骏 騎骑 騙骗 驅驱 驕骄 驗验 驚惊 驛驿 體体 髮发 鬧闹 鬱郁 魚鱼 鮮鲜 鳥鸟 鳴鸣 鳳凤 鴉鸦 鴻鸿 鶴鹤 鷹鹰 麗丽 麥麦 麵面 麼么 黃黄 黨党 齊齐 齒齿 齡龄 龍龙 龜龟 與与 無无 從从 後后 著着 帶带 螢萤 蟲虫 蟬蝉 當当 實实 對对 將将 專专 尋寻 導导 層层 屬属 島岛 嶺岭 廣广 慶庆 廢废 張张 強强 彈弹 歸归 徵征 態态 懷怀 懸悬 戰战 戶户 執执 揚扬 換换 損损 搖摇 擺摆 擾扰 攜携 攝摄 敵敌 數数 斷断 暫暂 曉晓 曆历 書书 東东 極极 構构 標标 樹树 橋桥 機机 氣气 決决 淺浅 漸渐 潔洁 漢汉 漲涨 濃浓 澤泽 濟济 濤涛 濕湿 濱滨 滅灭 燒烧 營营 燦灿 爍烁 爛烂 爭争 猶犹 獻献 現现 環环 產产 畢毕 異异 瘋疯 療疗 盡尽 監监 盤盘 眾众 睜睁 確确 碼码 礙碍 禮礼 禱祷 種种 稱称 穩稳 窮穷 競竞 筆笔 築筑 簡简 節节 範范 籠笼 籤签 糧粮 約约 納纳 純纯 紛纷 組组 統统 絲丝 綁绑 維维 綠绿 線线 緣缘 緩缓 編编 縫缝 縮缩 縱纵 織织 繞绕 繪绘 纏缠 纖纤 罰罚 羅罗 聰聪 職职 肅肃 勝胜 脫脱 脹胀 腳脚 臨临 舉举 艱艰 豔艳 華华 蓋盖 蓮莲 藝艺 藥药 蘇苏 蘭兰 虛虚 虧亏 補补 裝装 製制 複复 襲袭 規规 覓觅 覽览 觀观 觸触 計计 訊讯 討讨 訓训 託托 詳详 課课 誼谊 諒谅 諦谛 謎谜 謊谎 謹谨 譜谱 議议 譽誉 師师 國国 學学 樂乐 櫻樱 寶宝 團团 鐵铁 銀银 鋼钢 錄录 鍵键 陸陆 雜杂 飄飘 鯨鲸";
const TRAD_TO_SIMP_MAP = new Map<string, string>();
for (const pair of TRAD_TO_SIMP_PAIRS.split(" ")) {
  if (pair.length === 2) TRAD_TO_SIMP_MAP.set(pair[0], pair[1]);
}

/** 繁/日汉字 → 简体转换（专用于跨平台歌词检索关键词归一化，如「米津玄師」→「米津玄师」，绝不改动展示文案） */
export function toSimplifiedSearchText(raw: string): string {
  if (!raw) return "";
  let out = "";
  for (const ch of raw) {
    out += TRAD_TO_SIMP_MAP.get(ch) ?? ch;
  }
  return out;
}

// 对唱人名前缀（如「男：」「女：」「合：」「许嵩：」「何曼婷：」），匹配时剥离但展示层保持原平台字形
const DUET_PREFIX_RE = /^[\u4e00-\u9fffA-Za-z0-9·]{1,6}\s*[：:]\s*(?=\S{2,})/;

function stripDuetSpeakerPrefix(s: string): string {
  const trimmed = (s || "").trim();
  if (CREDIT_LINE_RE.test(trimmed)) return trimmed;
  return trimmed.replace(DUET_PREFIX_RE, "");
}

function normLyricForMatch(s: string): string {
  let base = stripDuetSpeakerPrefix(s);
  // 剥离括号内的伴唱/和声短标注（如 (Ooh) / (合) / （女）），仅当括号外仍有正文时生效
  const strippedParen = base.replace(/\s*[\(（][^)）]{1,18}[)）]\s*/g, " ").trim();
  if (strippedParen.replace(/[\s\p{P}\p{S}]+/gu, "").length >= 2) {
    base = strippedParen;
  }
  const cleaned = base
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, "")
    .trim();
  let out = "";
  for (const ch of cleaned) {
    out += TRAD_TO_SIMP_MAP.get(ch) ?? ch;
  }
  return out;
}

function lyricTextSimilarity(normA: string, normB: string): number {
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;
  const lenA = normA.length;
  const lenB = normB.length;
  const minLen = Math.min(lenA, lenB);
  const maxLen = Math.max(lenA, lenB);
  if (minLen / maxLen < 0.6) return 0;
  if (minLen <= 2) {
    let common = 0;
    const bag = new Map<string, number>();
    for (const c of normA) bag.set(c, (bag.get(c) ?? 0) + 1);
    for (const c of normB) {
      const n = bag.get(c) ?? 0;
      if (n > 0) {
        common += 1;
        bag.set(c, n - 1);
      }
    }
    return (2 * common) / (lenA + lenB);
  }
  const bigrams = new Map<string, number>();
  for (let i = 0; i < lenA - 1; i += 1) {
    const bg = normA.slice(i, i + 2);
    bigrams.set(bg, (bigrams.get(bg) ?? 0) + 1);
  }
  let inter = 0;
  for (let i = 0; i < lenB - 1; i += 1) {
    const bg = normB.slice(i, i + 2);
    const n = bigrams.get(bg) ?? 0;
    if (n > 0) {
      inter += 1;
      bigrams.set(bg, n - 1);
    }
  }
  return (2 * inter) / (lenA - 1 + (lenB - 1));
}

/** 整首歌跨断句文本一致性校验（免疫 1→3 拆行、标点差异与伴唱插入，同时校验中文字符子集召回） */
export function wholeSongLyricSimilarity(nativeLines: Lrc[], candLines: Lrc[]): number {
  const collectNorm = (lines: Lrc[]): string => {
    const parts: string[] = [];
    for (const l of lines) {
      const t = (l.text || "").trim();
      if (t.length < 2 || CREDIT_LINE_RE.test(t)) continue;
      const n = normLyricForMatch(t);
      if (n.length >= 2) parts.push(n);
    }
    return parts.join("");
  };
  const concatA = collectNorm(nativeLines);
  const concatB = collectNorm(candLines);
  if (concatA.length < 12 || concatB.length < 12) return 0;

  // 若原生词包含大量汉字，校验汉字子集召回率 >= 0.65，防止纯英文副歌撑高整首相似度
  const hanA = concatA.replace(/[^\u4e00-\u9fff]/g, "");
  if (hanA.length >= 20) {
    const hanB = concatB.replace(/[^\u4e00-\u9fff]/g, "");
    if (hanB.length < hanA.length * 0.45) return 0;
    const bag = new Map<string, number>();
    for (const ch of hanB) bag.set(ch, (bag.get(ch) ?? 0) + 1);
    let hit = 0;
    for (const ch of hanA) {
      const cnt = bag.get(ch) ?? 0;
      if (cnt > 0) {
        hit += 1;
        bag.set(ch, cnt - 1);
      }
    }
    if (hit / hanA.length < 0.65) return 0;
  }

  const bigrams = new Map<string, number>();
  for (let i = 0; i < concatA.length - 1; i += 1) {
    const bg = concatA.slice(i, i + 2);
    bigrams.set(bg, (bigrams.get(bg) ?? 0) + 1);
  }
  let inter = 0;
  for (let i = 0; i < concatB.length - 1; i += 1) {
    const bg = concatB.slice(i, i + 2);
    const cnt = bigrams.get(bg) ?? 0;
    if (cnt > 0) {
      inter += 1;
      bigrams.set(bg, cnt - 1);
    }
  }
  return (2 * inter) / (concatA.length - 1 + (concatB.length - 1));
}

function medianOf(sortedNums: number[]): number {
  if (!sortedNums.length) return 0;
  const mid = sortedNums.length >> 1;
  return sortedNums.length % 2 === 1
    ? sortedNums[mid]
    : (sortedNums[mid - 1] + sortedNums[mid]) / 2;
}

/**
 * 若原生文本与 KRC 文本仅存在简繁/大小写差异（去空白字符数相同），
 * 将 KRC 毫秒逐字时间轴无缝映射回原生文本字形，避免繁体歌被替换成简体字。
 */
function projectWordTimingsToNativeText(
  nativeText: string,
  krcWords: LrcWord[],
  lineStart: number,
  kStart: number,
  scale: number,
  maxEnd: number,
): LrcWord[] {
  const projected = krcWords.map((w) => {
    const st = Math.max(0, lineStart + (w.startTime - kStart) * scale);
    const et = Math.max(st + 0.02, Math.min(maxEnd, lineStart + (w.endTime - kStart) * scale));
    return { text: w.text, startTime: st, endTime: et };
  });
  const krcCompact = [...krcWords.map((w) => w.text).join("").replace(/\s+/g, "")];
  const nativeChars = [...nativeText];
  const nativeNonSpaceCount = nativeChars.filter((c) => !/\s/.test(c)).length;
  if (nativeNonSpaceCount !== krcCompact.length || nativeNonSpaceCount === 0) {
    return projected;
  }
  // 按非空白字符位置一一还原原生字形（保留原生空格位置）
  let cursor = 0;
  const remapped: LrcWord[] = [];
  for (let wi = 0; wi < projected.length; wi += 1) {
    const pw = projected[wi];
    const needNonSpace = [...pw.text].filter((c) => !/\s/.test(c)).length;
    if (needNonSpace === 0) {
      // 纯空白 token：直接顺延消费原文本空格
      let chunk = "";
      while (cursor < nativeChars.length && /\s/.test(nativeChars[cursor])) {
        chunk += nativeChars[cursor];
        cursor += 1;
      }
      if (chunk) remapped.push({ ...pw, text: chunk });
      continue;
    }
    let chunk = "";
    let taken = 0;
    // 先带上紧邻的前导空格（仅首个词后）
    while (remapped.length > 0 && cursor < nativeChars.length && /\s/.test(nativeChars[cursor])) {
      chunk += nativeChars[cursor];
      cursor += 1;
    }
    while (cursor < nativeChars.length && taken < needNonSpace) {
      const ch = nativeChars[cursor];
      chunk += ch;
      if (!/\s/.test(ch)) taken += 1;
      cursor += 1;
    }
    if (wi === projected.length - 1) {
      while (cursor < nativeChars.length) {
        chunk += nativeChars[cursor];
        cursor += 1;
      }
    }
    if (chunk) remapped.push({ ...pw, text: chunk });
  }
  return remapped.length ? remapped : projected;
}

/** 若候选逐字行带对唱人名前缀（如「许嵩：」）而原平台行没有，则跳过前缀对应的前导词 token */
function stripDuetWordsPrefixIfNeeded(baseText: string, candText: string, candWords: LrcWord[]): LrcWord[] {
  if (DUET_PREFIX_RE.test(baseText.trim())) return candWords;
  const m = DUET_PREFIX_RE.exec(candText.trim());
  if (!m) return candWords;
  const dropNonSpace = [...m[0].replace(/\s+/g, "")].length;
  if (dropNonSpace <= 0) return candWords;
  let skipped = 0;
  const out: LrcWord[] = [];
  for (const w of candWords) {
    if (skipped >= dropNonSpace) {
      out.push(w);
      continue;
    }
    const chars = [...w.text];
    let cutIdx = 0;
    while (cutIdx < chars.length && skipped < dropNonSpace) {
      if (!/\s/.test(chars[cutIdx])) skipped += 1;
      cutIdx += 1;
    }
    while (cutIdx < chars.length && /\s/.test(chars[cutIdx])) cutIdx += 1;
    const rest = chars.slice(cutIdx).join("");
    if (rest.trim()) {
      out.push({ ...w, text: rest });
    }
  }
  return out.length ? out : candWords;
}

/** 按非空白字符数将一条逐字 words 数组精准切分为前半句与后半句（用于 2↔1 跨平台分句对齐） */
function splitWordsAtNonSpaceCount(words: LrcWord[], splitCount: number): [LrcWord[], LrcWord[]] | null {
  if (!words.length || splitCount <= 0) return null;
  const partA: LrcWord[] = [];
  const partB: LrcWord[] = [];
  let taken = 0;
  for (const w of words) {
    if (taken >= splitCount) {
      partB.push(w);
      continue;
    }
    const chars = [...w.text];
    const wNonSpace = chars.filter((c) => !/\s/.test(c)).length;
    if (taken + wNonSpace <= splitCount) {
      partA.push(w);
      taken += wNonSpace;
    } else {
      // 词内切分：按字比例切开时间轴
      const need = splitCount - taken;
      let cut = 0;
      let cnt = 0;
      while (cut < chars.length && cnt < need) {
        if (!/\s/.test(chars[cut])) cnt += 1;
        cut += 1;
      }
      const leftText = chars.slice(0, cut).join("");
      const rightText = chars.slice(cut).join("");
      const ratio = wNonSpace > 0 ? need / wNonSpace : 0.5;
      const midT = w.startTime + Math.max(0.02, (w.endTime - w.startTime) * ratio);
      if (leftText.trim()) partA.push({ text: leftText, startTime: w.startTime, endTime: Math.min(w.endTime, midT) });
      if (rightText.trim()) partB.push({ text: rightText, startTime: Math.max(w.startTime, midT), endTime: Math.max(w.endTime, midT + 0.02) });
      taken = splitCount;
    }
  }
  return partA.length && partB.length ? [partA, partB] : null;
}

/**
 * 通用零错乱跨平台逐词增强引擎（支持 KRC / QRC / YRC / TTML 任意逐字源 → 原生 LRC 逐行锚定投影，
 * 完整支持 1↔1、1→2 合并双句、2→1 拆分双句 跨平台断句差异）：
 * 1. 四维数学验收：时长差 <= 22s（宽容同版尾奏静音差）、单调匹配率 >= 52%（>=4 句）、|medianDelta| <= 4.0s、
 *    残差 P80 <= 0.45s 且前后半段漂移差 <= 0.65s；任一不达标立刻返回 null（绝不返回错位歌词）。
 * 2. 逐行锚定投影：以当前播放平台原生 LRC 的每一行文本与时间戳为铁打骨架，仅把对应逐字行的内部相对字拍投到该行，
 *    从数学上杜绝多句、漏句、串词和间奏后整段漂移，同时保留原平台繁简字形与译文。
 */
/** 将整组逐字歌词平移固定偏移量（秒）并尽量回挂原生译文 */
function adoptWordLinesDirectly(
  nativeLines: Lrc[],
  wordLines: Lrc[],
  sourceTag: LrcTimingSource,
  shiftSec: number,
): Lrc[] {
  const applyShift = Math.abs(shiftSec) >= 0.12 && Math.abs(shiftSec) <= 4.0 ? shiftSec : 0;
  const nativeWithTrans = nativeLines.filter((l) => Boolean(l.trans?.trim()));
  const usedTrans = new Set<number>();
  const nativeNorms = nativeWithTrans.map((l) => normLyricForMatch(l.text));

  return wordLines.map((line) => {
    const nextT = Math.max(0, Math.round((line.t + applyShift) * 1000) / 1000);
    const nextEnd =
      typeof line.end === "number"
        ? Math.max(nextT + 0.08, Math.round((line.end + applyShift) * 1000) / 1000)
        : undefined;
    const nextWords = line.words?.map((w) => {
      const st = Math.max(0, Math.round((w.startTime + applyShift) * 1000) / 1000);
      const et = Math.max(st + 0.02, Math.round((w.endTime + applyShift) * 1000) / 1000);
      return { text: w.text, startTime: st, endTime: et };
    });
    let trans = line.trans;
    if (!trans && nativeWithTrans.length && !CREDIT_LINE_RE.test(line.text.trim())) {
      const candNorm = normLyricForMatch(line.text);
      let bestIdx = -1;
      let bestScore = 0;
      for (let i = 0; i < nativeWithTrans.length; i += 1) {
        if (usedTrans.has(i)) continue;
        const tDiff = Math.abs(nativeWithTrans[i].t - nextT);
        const sim = candNorm && nativeNorms[i] ? lyricTextSimilarity(candNorm, nativeNorms[i]) : 0;
        const score = sim >= 0.72 ? sim * 10 - Math.min(tDiff, 3) : tDiff <= 1.1 ? 3 - tDiff : 0;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0 && bestScore >= 2.0) {
        usedTrans.add(bestIdx);
        trans = nativeWithTrans[bestIdx].trans;
      }
    }
    return {
      ...line,
      t: nextT,
      ...(nextEnd !== undefined ? { end: nextEnd } : {}),
      ...(nextWords ? { words: nextWords } : {}),
      ...(trans ? { trans } : {}),
      timingSource: sourceTag,
      untimed: false,
    };
  });
}

/**
 * 通用零错乱跨平台逐词增强引擎（双阶段混合架构：Stage A 原生锚定投影 + Stage B 高置信度录音室整套逐字直采）：
 * - Stage A：保留原平台行骨架与译文，放宽残差/漂移容忍（P80<=0.78s, drift<=1.0s, |medianDelta|<=6.0s, coverage>=45%）；
 * - Stage B（对标 Folia）：当原平台 LRC 为无时间戳纯文本、时间戳粗糙或跨平台 1→3 拆句导致 Stage A 未过时，
 *   经 5 重安全门禁（高置信身份 + 紧时长差 + 整首文本相似度>=0.68 + 脚本冲突拦截 + 非 Live 漂移校验）后直接采用该逐字版本并自动补偿前奏偏移与保留原译文。
 */
export function enhanceLrcWithWordSource(
  nativeLines: Lrc[],
  wordLines: Lrc[],
  sourceTag: LrcTimingSource = "krc",
  opts?: {
    trackDurationSec?: number;
    candidateDurationSec?: number;
    krcDurationSec?: number;
    highConfidenceIdentity?: boolean;
    exactPlatformId?: boolean;
    allowDirectAdopt?: boolean;
  },
): Lrc[] | null {
  if (!nativeLines.length || !wordLines.length) return null;

  // 门禁 0A：东亚互斥脚本替代冲突拦截（完整兼容中英混唱/中韩对唱，拦截中文翻唱撞上韩/日文原版）
  if (hasScriptReplacementConflict(nativeLines, wordLines)) {
    return null;
  }

  // 门禁 0B：若双方均知准确全曲时长（>15s，调用方已单独过滤试听音频流）且相差超过 22s，直接拒收（防 TV Size / 剪辑版）
  const trackDur = opts?.trackDurationSec ?? 0;
  const candDur = opts?.candidateDurationSec ?? opts?.krcDurationSec ?? 0;
  if (trackDur > 15 && candDur > 15 && Math.abs(candDur - trackDur) > 22) {
    return null;
  }

  const nativeUntimed = nativeLines.some((l) => l.untimed);

  type IndexedLine = { idx: number; line: Lrc; norm: string };
  const validNative: IndexedLine[] = [];
  for (let i = 0; i < nativeLines.length; i += 1) {
    const t = nativeLines[i].text.trim();
    if (t.length < 2 || CREDIT_LINE_RE.test(t)) continue;
    const norm = normLyricForMatch(t);
    if (norm.length >= 2) validNative.push({ idx: i, line: nativeLines[i], norm });
  }
  const validCand: IndexedLine[] = [];
  for (let j = 0; j < wordLines.length; j += 1) {
    const line = wordLines[j];
    const t = line.text.trim();
    if (t.length < 2 || CREDIT_LINE_RE.test(t) || !line.words?.length) continue;
    const norm = normLyricForMatch(t);
    if (norm.length >= 2) validCand.push({ idx: j, line, norm });
  }
  if (validNative.length < 3 || validCand.length < 3) return null;

  type AlignedPair = {
    nativeIdx: number;
    candT: number;
    candEnd?: number;
    words: LrcWord[];
    candTrans?: string;
    delta: number;
    sim: number;
  };
  let anchorPairs: AlignedPair[] = [];
  let anchorMedian = 0;
  let anchorHalfDrift = 0;

  // ====== Stage A：原生带时间轴 LRC 逐行锚定投影 ======
  if (!nativeUntimed) {
    const candByNorm = new Map<string, number[]>();
    const pushCandKey = (key: string, t: number) => {
      const arr = candByNorm.get(key) ?? [];
      arr.push(t);
      candByNorm.set(key, arr);
    };
    for (let j = 0; j < validCand.length; j += 1) {
      pushCandKey(validCand[j].norm, validCand[j].line.t);
      if (j + 1 < validCand.length && validCand[j + 1].line.t - validCand[j].line.t <= 14) {
        pushCandKey(validCand[j].norm + validCand[j + 1].norm, validCand[j].line.t);
      }
    }
    const coarseDeltas: number[] = [];
    const sampleNative = (key: string, nt: number) => {
      const stamps = candByNorm.get(key);
      if (!stamps || !stamps.length) return;
      let best = Infinity;
      for (const kt of stamps) {
        const d = nt - kt;
        if (Math.abs(d) < Math.abs(best)) best = d;
      }
      if (Math.abs(best) <= 7.0) coarseDeltas.push(best);
    };
    for (let i = 0; i < validNative.length; i += 1) {
      sampleNative(validNative[i].norm, validNative[i].line.t);
      if (i + 1 < validNative.length && validNative[i + 1].line.t - validNative[i].line.t <= 14) {
        sampleNative(validNative[i].norm + validNative[i + 1].norm, validNative[i].line.t);
      }
    }
    if (coarseDeltas.length < 3) {
      for (let i = 0; i < validNative.length; i += 1) {
        const n = validNative[i];
        let bestSim = 0.74;
        let bestDelta = Infinity;
        for (let j = 0; j < validCand.length; j += 1) {
          const k = validCand[j];
          const d = n.line.t - k.line.t;
          if (Math.abs(d) > 7.0) continue;
          const sim1 = lyricTextSimilarity(n.norm, k.norm);
          if (sim1 > bestSim || (sim1 >= bestSim && Math.abs(d) < Math.abs(bestDelta))) {
            bestSim = sim1;
            bestDelta = d;
          }
          if (j + 1 < validCand.length && validCand[j + 1].line.t - k.line.t <= 14) {
            const sim12 = lyricTextSimilarity(n.norm, k.norm + validCand[j + 1].norm);
            if (sim12 > bestSim || (sim12 >= bestSim && Math.abs(d) < Math.abs(bestDelta))) {
              bestSim = sim12;
              bestDelta = d;
            }
          }
        }
        if (Number.isFinite(bestDelta)) coarseDeltas.push(bestDelta);
      }
    }

    if (coarseDeltas.length >= 3) {
      coarseDeltas.sort((a, b) => a - b);
      const roughDelta = medianOf(coarseDeltas);
      if (Math.abs(roughDelta) <= 6.0) {
        const pairs: AlignedPair[] = [];
        let kCursor = 0;
        for (let ni = 0; ni < validNative.length; ni += 1) {
          const n = validNative[ni];
          const nNext = ni + 1 < validNative.length && validNative[ni + 1].line.t - n.line.t <= 14 ? validNative[ni + 1] : null;
          type MatchChoice = { mode: "1to1" | "1to2" | "2to1"; j: number; score: number; sim: number; delta: number };
          let best: MatchChoice | null = null;
          const scanLimit = Math.min(validCand.length, kCursor + 14);
          for (let j = kCursor; j < scanLimit; j += 1) {
            const k = validCand[j];
            const delta = n.line.t - k.line.t;
            const resid = Math.abs(delta - roughDelta);
            if (resid > 2.2) continue;
            const skipPen = (j - kCursor) * 0.14;

            const sim11 = lyricTextSimilarity(n.norm, k.norm);
            if (sim11 >= 0.72) {
              const score = sim11 * 10 - resid * 2.2 - skipPen;
              if (!best || score > best.score) best = { mode: "1to1", j, score, sim: sim11, delta };
            }
            if (j + 1 < validCand.length && validCand[j + 1].line.t - k.line.t <= 14) {
              const sim12 = lyricTextSimilarity(n.norm, k.norm + validCand[j + 1].norm);
              if (sim12 >= 0.74) {
                const score = sim12 * 10.2 - resid * 2.2 - skipPen;
                if (!best || score > best.score) best = { mode: "1to2", j, score, sim: sim12, delta };
              }
            }
            if (nNext) {
              const sim21 = lyricTextSimilarity(n.norm + nNext.norm, k.norm);
              if (sim21 >= 0.74) {
                const score = sim21 * 10.2 - resid * 2.2 - skipPen;
                if (!best || score > best.score) best = { mode: "2to1", j, score, sim: sim21, delta };
              }
            }
          }
          if (!best) continue;
          const kLine = validCand[best.j].line;
          if (best.mode === "1to1") {
            const words = stripDuetWordsPrefixIfNeeded(n.line.text, kLine.text, kLine.words ?? []);
            if (words.length) {
              pairs.push({
                nativeIdx: n.idx,
                candT: kLine.t,
                candEnd: kLine.end,
                words,
                candTrans: kLine.trans,
                delta: best.delta,
                sim: best.sim,
              });
            }
            kCursor = best.j + 1;
          } else if (best.mode === "1to2") {
            const kLine2 = validCand[best.j + 1].line;
            const w1 = stripDuetWordsPrefixIfNeeded(n.line.text, kLine.text, kLine.words ?? []);
            const w2 = stripDuetWordsPrefixIfNeeded(n.line.text, kLine2.text, kLine2.words ?? []);
            const mergedWords = [...w1, ...w2];
            const mergedTrans = [kLine.trans, kLine2.trans].filter(Boolean).join(" ").trim() || undefined;
            if (mergedWords.length) {
              pairs.push({
                nativeIdx: n.idx,
                candT: kLine.t,
                candEnd: kLine2.end ?? mergedWords[mergedWords.length - 1].endTime,
                words: mergedWords,
                candTrans: mergedTrans,
                delta: best.delta,
                sim: best.sim,
              });
            }
            kCursor = best.j + 2;
          } else if (best.mode === "2to1" && nNext) {
            const cleanWords = stripDuetWordsPrefixIfNeeded(n.line.text, kLine.text, kLine.words ?? []);
            const nonSpaceA = [...n.line.text].filter((c) => !/\s/.test(c)).length;
            const split = splitWordsAtNonSpaceCount(cleanWords, nonSpaceA);
            if (split) {
              const [wordsA, wordsB] = split;
              const candTA = wordsA[0].startTime;
              const candTB = wordsB[0].startTime;
              pairs.push({
                nativeIdx: n.idx,
                candT: candTA,
                candEnd: wordsA[wordsA.length - 1].endTime,
                words: wordsA,
                candTrans: kLine.trans,
                delta: n.line.t - candTA,
                sim: best.sim,
              });
              pairs.push({
                nativeIdx: nNext.idx,
                candT: candTB,
                candEnd: wordsB[wordsB.length - 1].endTime,
                words: wordsB,
                delta: nNext.line.t - candTB,
                sim: best.sim,
              });
              ni += 1;
            }
            kCursor = best.j + 1;
          }
        }

        anchorPairs = pairs;
        if (pairs.length >= 3) {
          const deltasSorted = pairs.map((p) => p.delta).sort((a, b) => a - b);
          anchorMedian = medianOf(deltasSorted);
          if (pairs.length >= 6) {
            const mid = pairs.length >> 1;
            const firstMed = medianOf(pairs.slice(0, mid).map((p) => p.delta).sort((a, b) => a - b));
            const secondMed = medianOf(pairs.slice(mid).map((p) => p.delta).sort((a, b) => a - b));
            anchorHalfDrift = Math.abs(secondMed - firstMed);
          }
        }

        const matchedCount = pairs.length;
        const coverage = matchedCount / validNative.length;
        const passCount =
          (matchedCount >= 4 && coverage >= 0.45) ||
          (validNative.length <= 5 && matchedCount >= 3 && coverage >= 0.6);

        let passHanSubset = true;
        const nativeHanLines = validNative.filter((v) => isChineseTranslationLine(v.line.text));
        if (nativeHanLines.length >= 3 && nativeHanLines.length / validNative.length >= 0.12) {
          const matchedNativeSet = new Set(pairs.map((p) => p.nativeIdx));
          const hanMatched = nativeHanLines.filter((v) => matchedNativeSet.has(v.idx)).length;
          if (hanMatched / nativeHanLines.length < 0.4) passHanSubset = false;
        }

        const absResids = pairs.map((p) => Math.abs(p.delta - anchorMedian)).sort((a, b) => a - b);
        const p80Resid = absResids.length ? absResids[Math.floor((absResids.length - 1) * 0.8)] : Infinity;

        if (
          passCount &&
          passHanSubset &&
          Math.abs(anchorMedian) <= 6.0 &&
          p80Resid <= 0.78 &&
          anchorHalfDrift <= 1.0
        ) {
          const pairByNative = new Map<number, AlignedPair>();
          for (const p of pairs) pairByNative.set(p.nativeIdx, p);

          let upgradedLines = 0;
          const result = nativeLines.map((base, idx) => {
            const pair = pairByNative.get(idx);
            if (!pair || !pair.words.length) return { ...base };
            if (Math.abs(pair.delta - anchorMedian) > 1.1) return { ...base };

            const kWords = pair.words;
            const kStart = kWords[0].startTime;
            const kEnd = Math.max(
              kStart + 0.15,
              typeof pair.candEnd === "number" ? pair.candEnd : kWords[kWords.length - 1].endTime,
            );
            const kSpan = Math.max(0.15, kEnd - kStart);

            let nextNativeT = base.t + Math.max(kSpan + 0.4, 8);
            for (let nIdx = idx + 1; nIdx < nativeLines.length; nIdx += 1) {
              if (nativeLines[nIdx].t > base.t + 0.18) {
                nextNativeT = nativeLines[nIdx].t;
                break;
              }
            }

            const shiftedCandStart = Math.max(0, pair.candT + anchorMedian);
            const lineStart = Math.abs(shiftedCandStart - base.t) <= 0.4 ? shiftedCandStart : base.t;
            let maxEnd = Math.max(lineStart + 0.18, nextNativeT - 0.02);
            if (typeof base.end === "number" && base.end > lineStart + 0.18) {
              maxEnd = Math.min(maxEnd, base.end + 0.25);
            }
            const maxSpan = Math.max(0.16, maxEnd - lineStart);
            const scale = kSpan <= maxSpan ? 1 : maxSpan / kSpan;

            const projectedWords = projectWordTimingsToNativeText(
              base.text,
              kWords,
              lineStart,
              kStart,
              scale,
              maxEnd,
            );
            if (!projectedWords.length) return { ...base };
            upgradedLines += 1;
            const endTime = projectedWords[projectedWords.length - 1].endTime;
            const inheritedTrans = base.trans || pair.candTrans;
            return {
              ...base,
              t: lineStart,
              end: endTime,
              ...(inheritedTrans ? { trans: inheritedTrans } : {}),
              timingSource: sourceTag,
              words: projectedWords,
            };
          });

          if (upgradedLines >= 3) return result;
        }
      }
    }
  }

  // ====== Stage B：高置信度录音室整套逐字直接采纳（5 重安全门禁，补齐 1→3 拆句/粗糙 LRC/纯文本场景） ======
  if (opts?.allowDirectAdopt === false) return null;
  const exactId = Boolean(opts?.exactPlatformId);
  const highIdentity = Boolean(opts?.highConfidenceIdentity || exactId);
  if (!highIdentity) return null;

  // 门禁 2：紧时长校验（精确平台 ID 放宽至 5s，其余严格 <= 3.5s；非纯文本且非精确 ID 必须双方都有真实曲目时长 > 15s）
  const hasBothDur = trackDur > 15 && candDur > 15;
  if (hasBothDur) {
    const maxDiff = exactId ? 5.0 : 3.5;
    if (Math.abs(candDur - trackDur) > maxDiff) return null;
  } else if (!exactId && !nativeUntimed) {
    return null;
  }

  // 门禁 3：若已采集到足够锚点且前后半段发生明显 Live/剪辑漂移（>1.5s），绝不直采
  if (!nativeUntimed && anchorPairs.length >= 6 && anchorHalfDrift > 1.5) {
    return null;
  }

  // 门禁 4：整首跨断句词袋相似度 >= 0.68（内含汉字子集召回校验）
  const wholeSim = wholeSongLyricSimilarity(nativeLines, wordLines);
  if (wholeSim < 0.68) return null;

  // 门禁 5：直采并自动叠加已验证偏移量、保留原生译文
  const shiftSec =
    !nativeUntimed && anchorPairs.length >= 3 && anchorHalfDrift <= 1.2 && Math.abs(anchorMedian) <= 4.0
      ? anchorMedian
      : 0;
  return adoptWordLinesDirectly(nativeLines, wordLines, sourceTag, shiftSec);
}

/** 向后兼容导出别名 */
export function enhanceLrcWithKugouKrc(
  nativeLines: Lrc[],
  krcLines: Lrc[],
  opts?: { trackDurationSec?: number; krcDurationSec?: number; highConfidenceIdentity?: boolean },
): Lrc[] | null {
  return enhanceLrcWithWordSource(nativeLines, krcLines, "krc", opts);
}

function cleanLyricTitle(raw: string): string {
  return (raw || "")
    .replace(/\s*[\(（\[【][^\)）\]】]*(?:feat\.?|ft\.?|with\s+|live|伴奏|纯音乐|翻自|cover|remix|remaster(?:ed)?|deluxe|explicit|tv\s*size|ver\.?|version|完整版|现场版|原版|dj|edit|mono|stereo|acoustic)[^\)）\]】]*[\)）\]】]/gi, "")
    .replace(/\s*[-–—]\s*(?:(?:19|20)\d{2}\s+)?(?:remaster(?:ed)?(?:\s+\d{4})?|deluxe|single\s*version|radio\s*edit|live|explicit|acoustic|from\s+.+).*$/i, "")
    .replace(/\s+(?:feat\.?|ft\.?)\s+.+$/i, "")
    .replace(/[《》]/g, "")
    .trim();
}

/** 借鉴 Folia matchScore.ts：保留括号内的版本/翻唱/语种标识（仅剔除 feat 等合唱标注），防止翻唱匹配原版 */
function normalizeTitlePreserveVersion(raw: string): string {
  return (raw || "")
    .replace(/\s*[\(（\[【]\s*(?:feat|featuring|ft)\.?\s+[^\)）\]】]+[\)）\]】]/gi, "")
    .replace(/\s+(?:feat|featuring|ft)\.?\s+.+$/i, "")
    .replace(/[\(（\[【]([^\)）\]】]+)[\)）\]】]/g, (full, inner: string) =>
      COVER_OR_VERSION_TITLE_RE.test(inner) ? full : "",
    )
    .replace(/[《》]/g, "")
    .trim();
}

/** 对标 Folia splitArtistsForMatch：拆分全部合唱歌手与括号别名（不再丢弃第 2 位及以后的合唱歌手） */
function extractLyricArtistCandidates(raw: string): string[] {
  const parts = (raw || "")
    .split(/\s*(?:[\/、,&]|feat\.?|ft\.?|featuring|与)\s*/iu)
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length) return [];
  const out: string[] = [];
  const pushUnique = (v: string) => {
    const t = v.trim();
    if (t && !out.includes(t)) out.push(t);
  };
  for (const part of parts) {
    const main = part.replace(/\s*[\(（\[【][^\)）\]】]*[\)）\]】]/g, "").trim();
    if (main) pushUnique(main);
    for (const m of part.matchAll(/[\(（\[【]([^\)）\]】]+)[\)）\]】]/g)) {
      const alias = (m[1] || "").trim();
      if (alias) pushUnique(alias);
    }
    if (!main) pushUnique(part);
  }
  return out;
}

function cleanLyricArtist(raw: string): string {
  return extractLyricArtistCandidates(raw)[0] || "";
}

function normalizeMatchKey(raw: string): string {
  return toSimplifiedSearchText(cleanLyricTitle(raw))
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, "");
}

function normalizeMatchKeyPreserveVersion(raw: string): string {
  return toSimplifiedSearchText(normalizeTitlePreserveVersion(raw))
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, "");
}

/** 对标 Folia matchScore.ts 专辑名归一化与第二身份匹配（忽略 Unknown Album / 单字噪声） */
function normalizeAlbumMatchKey(raw?: string): string {
  const trimmed = (raw || "").trim();
  if (!trimmed || /^unknown\s*album$/i.test(trimmed)) return "";
  const key = normalizeMatchKeyPreserveVersion(trimmed);
  return key.length >= 2 ? key : "";
}

function isReliableAlbumMatch(targetAlbumKey: string, candAlbum?: string): boolean {
  if (!targetAlbumKey) return false;
  const candKey = normalizeAlbumMatchKey(candAlbum);
  if (!candKey) return false;
  if (candKey === targetAlbumKey) return true;
  if (candKey.includes(targetAlbumKey) || targetAlbumKey.includes(candKey)) {
    return Math.min(candKey.length, targetAlbumKey.length) / Math.max(candKey.length, targetAlbumKey.length) >= 0.65;
  }
  return false;
}

/** 借鉴 Folia 分段时长倍率（用于跨源候选曲目身份评分；>15s 允许真实短歌/Phonk 参与时长精确比对） */
export function durationMatchMultiplier(targetSec: number, candSec: number): number {
  if (!(targetSec > 15 && candSec > 15)) return 0.92;
  const diff = Math.abs(targetSec - candSec);
  if (diff <= 2) return 1;
  if (diff <= 5) return 0.94;
  if (diff <= 10) return 0.72;
  if (diff <= 22) return 0.42;
  return 0;
}

export interface FoliaMatchTarget {
  name: string;
  artist?: string;
  album?: string;
  duration?: number;
}

export interface FoliaMatchCandidate {
  name: string;
  artist?: string;
  album?: string;
  duration?: number;
}

export interface FoliaMatchScoreResult {
  score: number;
  titleExact: boolean;
  artOk: boolean;
  albumOk: boolean;
  durMult: number;
  durDiffSec: number | null;
  hasTargetArtist: boolean;
  rejectedReason?: string;
}

const FOLIA_CAND_NOISE_VERSION_RE =
  /(?:\bdj\b|\bremix\b|伴奏|纯音乐|instrumental|off\s*vocal|karaoke|翻唱|\bcover\b)/i;

/**
 * 统一 Folia 风格多维连续打分引擎（本地曲库与跨平台歌词同源）：
 * 总分 = (标题分[46] + 歌手分[32] + 专辑分[22]) × 分段时长倍率；
 * 无歌手裸文件需精确标题(46) + 精确时长≤2s(+24) 且由调用方校验与次优不同歌手分差 >=12 防重名歧义。
 */
export function scoreFoliaTrackCandidate(
  target: FoliaMatchTarget,
  cand: FoliaMatchCandidate,
): FoliaMatchScoreResult {
  const targetName = (target.name || "").trim();
  const candName = (cand.name || "").trim();
  const targetVerKey = normalizeMatchKeyPreserveVersion(targetName);
  const targetKey = normalizeMatchKey(targetName);
  const hVerKey = normalizeMatchKeyPreserveVersion(candName);
  const hk = normalizeMatchKey(candName);

  const rawTargetArt = (target.artist || "").trim();
  const cleanTargetArt =
    rawTargetArt && !/^(?:未知歌手|unknown\s*artist)$/i.test(rawTargetArt) ? rawTargetArt : "";
  const targetArtists = extractLyricArtistCandidates(cleanTargetArt);
  const artistKeys = targetArtists.map((a) => normalizeMatchKey(a)).filter(Boolean);
  const hasTargetArtist = artistKeys.length > 0;

  const rawTargetAlb = (target.album || "").trim();
  const cleanTargetAlb = rawTargetAlb === "本地曲库" ? "" : rawTargetAlb;
  const targetAlbumKey = normalizeAlbumMatchKey(cleanTargetAlb);

  const reject = (reason: string): FoliaMatchScoreResult => ({
    score: 0,
    titleExact: false,
    artOk: false,
    albumOk: false,
    durMult: 0,
    durDiffSec: null,
    hasTargetArtist,
    rejectedReason: reason,
  });

  if (!targetKey || !hk) return reject("empty-title");

  const coverTrack = hasCoverOrVersionMarker(targetName);
  if (!coverTrack && hasCoverOrVersionMarker(candName) && FOLIA_CAND_NOISE_VERSION_RE.test(candName)) {
    return reject("version-mismatch");
  }

  const titleExact = Boolean(targetVerKey && hVerKey === targetVerKey);
  let titleScore = 0;
  if (titleExact) {
    titleScore = 46;
  } else if (hk === targetKey) {
    titleScore = 38;
  } else if (
    targetKey.length >= 2 &&
    hk.length >= 2 &&
    (hk.includes(targetKey) || targetKey.includes(hk)) &&
    Math.min(hk.length, targetKey.length) / Math.max(hk.length, targetKey.length) >= 0.65
  ) {
    titleScore = 26;
  } else {
    return reject("title-mismatch");
  }

  const targetDur = target.duration && target.duration > 15 ? target.duration : 0;
  const candDur = cand.duration && cand.duration > 15 ? cand.duration : 0;
  const durDiffSec = targetDur > 15 && candDur > 15 ? Math.abs(targetDur - candDur) : null;
  const durMult = durDiffSec !== null ? durationMatchMultiplier(targetDur, candDur) : 0.85;
  if (durMult <= 0) return reject("duration-mismatch");

  const candArtists = extractLyricArtistCandidates(cand.artist || "");
  const candArtKeys = candArtists.map((a) => normalizeMatchKey(a)).filter(Boolean);
  const candArtJoined = normalizeMatchKey(cand.artist || "");
  const artOk =
    hasTargetArtist &&
    artistKeys.some(
      (ak) =>
        candArtKeys.some((ck) => ck === ak || (ck.length >= 2 && ak.length >= 2 && (ck.includes(ak) || ak.includes(ck)))) ||
        Boolean(candArtJoined && ak.length >= 2 && (candArtJoined.includes(ak) || ak.includes(candArtJoined))),
    );

  const albumOk = Boolean(targetAlbumKey && isReliableAlbumMatch(targetAlbumKey, cand.album));

  if (hasTargetArtist && coverTrack && !artOk) {
    return reject("cover-artist-mismatch");
  }

  let rawScore = titleScore + (albumOk ? 22 : 0);
  if (hasTargetArtist) {
    rawScore += artOk ? 32 : 0;
  } else if (titleExact && durDiffSec !== null && durDiffSec <= 2) {
    // 无歌手裸文件：仅精确标题(46) + 精确时长≤2s(+24)=70，再经调用方多歌手分差校验放行
    rawScore += 24;
  }

  const score = Math.round(rawScore * durMult * 10) / 10;
  return {
    score,
    titleExact,
    artOk,
    albumOk,
    durMult,
    durDiffSec,
    hasTargetArtist,
  };
}

export function normalizeFoliaArtistKey(artist?: string): string {
  const first = extractLyricArtistCandidates(artist || "")[0] || "";
  return normalizeMatchKey(first);
}

export function isInstrumentalRawText(raw: string): boolean {
  const trimmed = (raw || "").trim();
  if (!trimmed) return false;
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.replace(/\[[^\]]*\]/g, "").trim())
    .filter(Boolean);
  if (lines.length <= 2 && lines.some((l) => /纯音乐|请欣赏|没有填词|无歌词|instrumental/i.test(l))) {
    return true;
  }
  return false;
}

function isInstrumentalNeteaseResp(
  data: { nolyric?: boolean; lrc?: { lyric?: string }; yrc?: { lyric?: string } } | null,
): boolean {
  if (!data) return false;
  if (data.nolyric) return true;
  if (data.yrc?.lyric) return false;
  return isInstrumentalRawText(data.lrc?.lyric || "");
}

const PLAIN_STAFF_LINE_RE =
  /^(?:(?:作词|填词|作曲|词|曲|编曲|制作人?|配唱制作人?|配唱|演唱|歌手|原唱|翻唱|主唱|人声|和声编写|和声|合音|伴唱|吉他|木吉他|电吉他|贝斯|贝司|鼓|架子鼓|打击乐|钢琴|键盘|合成器|弦乐编写|弦乐监制|弦乐团|弦乐|大提琴|小提琴|管乐|录音师|录音棚|录音室|录音|混音师|混音棚|混音室|混音|母带工程|母带师|母带|人声后期|人声编辑|音频编辑|修音|监制|总监制|出品人|联合出品|出品|发行|策划|总策划|企划|统筹|艺人统筹|制作统筹|项目总统筹|视觉统筹|音乐总监|制作总监|总监|宣传|宣发|营销|媒介|运营|战略|顾问|设计|平面设计|视觉|封面|单曲封面|海报|画师|美工|题字|视频|歌词字幕|鸣谢|特别鸣谢|工作室|版权|音乐版权|授权|专辑|歌曲|歌名|翻译|译词|校对|OP|SP|ISRC)(?:\s*[/、&+,，·・和]\s*[\u4e00-\u9fffA-Za-z]+)*\s*[:：]|(?:Lyrics|Composed|Music|Produced|Arranged|Mixed|Mastered|Recorded|Vocals?|Written|Performed|Translated|Translation|Guitar|Bass|Drums|Strings|Piano|Synthesizer|Executive\s+Producer|Producer|Arranger|Composer|Lyricist|Engineer|Studio|Publisher|Label|Copyright)(?:\s+by)?\s*[:：\s])/i;
const PLAIN_COLON_STAFF_RE = /^[^:：，。！？；…!?]{1,42}[:：]\s*\S/;

/** 剥离无时间戳纯文本歌词开头的制作人员/歌名信息块，避免均分时间戳时歌曲信息霸占前半首歌 */
function stripLeadingPlainStaffLines(lines: string[]): string[] {
  let idx = 0;
  let skippedHeaders = 0;
  // 跳过开头最多 2 行「歌名 - 歌手」标题头（仅当后面紧跟职衔行才一起吃掉）
  let probe = 0;
  while (probe < Math.min(lines.length, 3) && !PLAIN_STAFF_LINE_RE.test(lines[probe])) {
    if (lines[probe].length <= 64 && /\s[-–—]\s/.test(lines[probe]) && !/[。！？!?]$/.test(lines[probe])) {
      probe += 1;
    } else {
      break;
    }
  }
  if (probe < lines.length && PLAIN_STAFF_LINE_RE.test(lines[probe])) {
    skippedHeaders = probe;
    idx = probe;
  }
  let dictHits = 0;
  let trailingColon = 0;
  while (idx < lines.length) {
    const s = lines[idx];
    if (PLAIN_STAFF_LINE_RE.test(s) || /(?:版权所有|著作权归|未经.{0,12}许可|歌词贡献者)/i.test(s)) {
      dictHits += 1;
      trailingColon = 0;
      idx += 1;
      continue;
    }
    if (dictHits >= 2 && PLAIN_COLON_STAFF_RE.test(s)) {
      trailingColon += 1;
      idx += 1;
      continue;
    }
    break;
  }
  // 回退块尾孤立的 1 条冒号句（如「他说：我爱你」）
  if (trailingColon === 1) idx -= 1;
  if (dictHits >= 1 && idx - skippedHeaders >= 1) {
    const body = lines.slice(idx);
    if (body.length >= 2) return body;
  }
  return lines;
}

export function parsePlainLyricsFallback(raw: string, durationSec?: number): Lrc[] {
  if (!raw || parseLrcRaw(raw).length >= 2) return [];
  const rawLines = raw
    .split(/\r?\n/)
    .map((l) => {
      const cleaned = l
        .replace(/^\s*\[[a-zA-Z]+:[^\]]*\]/, "")
        .replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, "")
        .trim();
      return decodeStructuredLyricText(cleaned);
    })
    .filter((l) => l.length > 0 && !/纯音乐|请欣赏|无歌词|暂无歌词/i.test(l));
  if (rawLines.length < 2) return [];
  const stripped = stripLeadingPlainStaffLines(rawLines);
  const lines = stripped.length >= 2 ? stripped : rawLines;
  const total = durationSec && durationSec > 15 ? durationSec : Math.max(60, lines.length * 4);
  const startPad = Math.min(8, total * 0.05);
  const usable = Math.max(12, total - startPad - 4);
  const step = usable / lines.length;
  return lines.map((text, idx) => ({
    t: Math.round((startPad + idx * step) * 100) / 100,
    text,
    timingSource: "lrc" as const,
    untimed: true,
  }));
}

function parseLrcOrPlain(raw: string, durationSec?: number): Lrc[] {
  const timed = parseLrcRaw(raw);
  if (timed.length >= 2) return timed;
  return parsePlainLyricsFallback(raw, durationSec);
}

const PLAIN_SECTION_MARKER_RE =
  /^[\[\(（【]?\s*(?:verse|chorus|pre-?chorus|post-?chorus|bridge|outro|intro|hook|refrain|interlude|solo|rap|drop|coda|主歌|副歌|桥段|间奏|尾声|前奏|引子|合唱|合|男|女|独唱)(?:\s*[0-9一二三四五六七八九十]+)?\s*[\]\)）】:：]?\s*$/i;

/**
 * 纯文本无轴歌词的跨平台带轴 LRC 验收门禁：
 * - 清洗 [Verse]/[Chorus]/主歌/副歌 等结构标签后再比对；
 * - 兼容“纯文本省略重复副歌、带轴 LRC 展开 3 次副歌”导致的 Dice 系数偏低问题（结合去重二元组覆盖率）；
 * - 严守东亚互斥脚本冲突（防中文翻唱配到韩/日原版）与时长校验（<= 6.5s）。
 */
export function verifyPlainTextTimedMatch(
  plainSkeleton: Lrc[],
  candLines: Lrc[],
  opts?: {
    trackDurationSec?: number;
    candidateDurationSec?: number;
    highConfidenceIdentity?: boolean;
  },
): boolean {
  if (candLines.length < 3 || candLines.some((l) => l.untimed)) return false;
  const cleanFilter = (lines: Lrc[]) =>
    lines.filter((l) => {
      const t = (l.text || "").trim();
      return t.length >= 2 && !CREDIT_LINE_RE.test(t) && !PLAIN_SECTION_MARKER_RE.test(t);
    });
  const cleanPlain = cleanFilter(plainSkeleton);
  const cleanCand = cleanFilter(candLines);
  if (cleanPlain.length < 3 || cleanCand.length < 3) return false;
  if (hasScriptReplacementConflict(cleanPlain, cleanCand)) return false;

  const trackDur = opts?.trackDurationSec ?? 0;
  const candDur = opts?.candidateDurationSec ?? 0;
  if (trackDur > 15 && candDur > 15 && Math.abs(candDur - trackDur) > 6.5) return false;

  const wholeSim = wholeSongLyricSimilarity(cleanPlain, cleanCand);
  const strictMin = opts?.highConfidenceIdentity ? 0.54 : 0.62;
  if (wholeSim >= strictMin) return true;

  // 去重二元组召回率（专治纯文本少写重复副歌但每个唱段逐字一致的场景）
  const concatA = cleanPlain.map((l) => normLyricForMatch(l.text)).filter((s) => s.length >= 2).join("");
  const concatB = cleanCand.map((l) => normLyricForMatch(l.text)).filter((s) => s.length >= 2).join("");
  if (concatA.length < 14 || concatB.length < 14) return false;
  const hanA = concatA.replace(/[^\u4e00-\u9fff]/g, "");
  if (hanA.length >= 16) {
    const hanBSet = new Set(concatB.replace(/[^\u4e00-\u9fff]/g, ""));
    let hanHit = 0;
    for (const ch of hanA) if (hanBSet.has(ch)) hanHit += 1;
    if (hanHit / hanA.length < 0.62) return false;
  }
  const setA = new Set<string>();
  for (let i = 0; i < concatA.length - 1; i += 1) setA.add(concatA.slice(i, i + 2));
  const setB = new Set<string>();
  for (let i = 0; i < concatB.length - 1; i += 1) setB.add(concatB.slice(i, i + 2));
  const [smaller, larger] = setA.size <= setB.size ? [setA, setB] : [setB, setA];
  if (smaller.size < 8) return false;
  let overlap = 0;
  for (const bg of smaller) if (larger.has(bg)) overlap += 1;
  const uniqueRecall = overlap / smaller.size;
  return uniqueRecall >= (opts?.highConfidenceIdentity ? 0.62 : 0.72) && wholeSim >= 0.4;
}

/**
 * 无轴纯文本曲目的全平台真带轴歌词救援（对标 Folia）：
 * 原平台仅有纯文本且逐字增强未命中时，并行检索 QQ（QRC+LRC）、酷狗（KRC+LRC）、网易云同曲其他专辑（YRC+LRC）与 LRCLIB，
 * 经 verifyPlainTextTimedMatch 文本与脚本双重核验后直接替换成真实时间轴歌词。
 */
async function rescueTimedLyricsCrossPlatform(
  plat: "netease" | "qq" | "kugou" | "spotify",
  id: number,
  plainSkeleton: Lrc[],
  meta?: LrcFetchMeta,
): Promise<Lrc[] | null> {
  if (!meta?.name || plainSkeleton.length < 3) return null;
  const sepOpts = { title: meta.name, artist: meta.artist };
  const trackDur = meta.duration && meta.duration > 15 ? meta.duration : undefined;

  const cleanName = cleanLyricTitle(meta.name || "");
  const versionedName = normalizeTitlePreserveVersion(meta.name || "");
  const coverTrack = hasCoverOrVersionMarker(meta.name);
  const title = coverTrack && versionedName ? versionedName : cleanName || versionedName;
  if (!title) return null;
  const simpTitle = toSimplifiedSearchText(title);
  const artists = extractLyricArtistCandidates(meta.artist || "");
  const primaryArtist = artists[0] || "";
  const simpArtist = toSimplifiedSearchText(primaryArtist);
  const targetVerKey = normalizeMatchKeyPreserveVersion(toSimplifiedSearchText(meta.name || ""));
  const targetKey = normalizeMatchKey(toSimplifiedSearchText(meta.name || ""));
  const artistKeys = artists.map((a) => normalizeMatchKey(toSimplifiedSearchText(a))).filter(Boolean);
  const durSec = trackDur ?? 0;

  type TimedCand = {
    lines: Lrc[];
    durationSec?: number;
    highConfidenceIdentity: boolean;
    wordSynced: boolean;
    label: string;
    source: LrcTimingSource;
  };

  const fetchQqTimed = async (): Promise<TimedCand[]> => {
    try {
      const q = simpArtist ? `${simpTitle} ${simpArtist}` : simpTitle;
      let hits = await qqSearchSongs(q, 6).catch(() => []);
      if (!hits.length && simpArtist && !coverTrack) hits = await qqSearchSongs(simpTitle, 6).catch(() => []);
      const scored = hits
        .map((h) => {
          const hVerKey = normalizeMatchKeyPreserveVersion(toSimplifiedSearchText(h.name || ""));
          const hk = normalizeMatchKey(toSimplifiedSearchText(h.name || ""));
          const titleExact = Boolean(targetVerKey && hVerKey === targetVerKey);
          const titleOk = titleExact || Boolean(targetKey && hk && (hk === targetKey || hk.includes(targetKey) || targetKey.includes(hk)));
          if (!titleOk) return null;
          const durMult = durationMatchMultiplier(durSec, h.duration);
          if (durMult <= 0) return null;
          const hArt = normalizeMatchKey(toSimplifiedSearchText(h.artist || ""));
          const artOk = !artistKeys.length || artistKeys.some((ak) => Boolean(hArt && (hArt.includes(ak) || ak.includes(hArt))));
          if (artistKeys.length && coverTrack && !artOk) return null;
          if (artistKeys.length && !artOk && !titleExact) return null;
          return { hit: h, artOk, titleExact, score: ((titleExact ? 45 : 30) + (artOk ? 30 : 0)) * durMult };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .sort((a, b) => b.score - a.score)
        .slice(0, 2);
      const out: TimedCand[] = [];
      const fetched = await Promise.all(
        scored.map(async ({ hit, artOk, titleExact }) => {
          const r = await qqFetchLyric(hit.songmid, hit.songid, {
            songName: hit.name,
            singerName: hit.artist,
            albumName: hit.album,
            interval: Math.round(hit.duration || 0),
          }).catch(() => null);
          if (!r) return [] as TimedCand[];
          const list: TimedCand[] = [];
          const highConf = artOk && (titleExact || normalizeMatchKey(toSimplifiedSearchText(hit.name || "")) === targetKey);
          if (r.qrc && !isInstrumentalRawText(r.qrc)) {
            const qrc = parseQqQrcRaw(r.qrc);
            if (qrc.length >= 3) {
              if (r.trans) attachTransLrc(qrc, r.trans);
              list.push({
                lines: qrc,
                durationSec: hit.duration > 10 ? hit.duration : undefined,
                highConfidenceIdentity: highConf,
                wordSynced: isRealWordSynced(qrc),
                label: `QQ 音乐 · ${hit.name}`,
                source: isRealWordSynced(qrc) ? "qrc" : "lrc",
              });
            }
          }
          if (r.lyric && !isInstrumentalRawText(r.lyric)) {
            const lrc = parseLrcRaw(r.lyric).map((x) => ({ ...x, timingSource: "lrc" as const }));
            if (lrc.length >= 3) {
              if (r.trans) attachTransLrc(lrc, r.trans);
              list.push({
                lines: lrc,
                durationSec: hit.duration > 10 ? hit.duration : undefined,
                highConfidenceIdentity: highConf,
                wordSynced: false,
                label: `QQ LRC · ${hit.name}`,
                source: "lrc",
              });
            }
          }
          return list;
        }),
      );
      for (const g of fetched) out.push(...g);
      return out;
    } catch {
      return [];
    }
  };

  const fetchKugouTimed = async (): Promise<TimedCand[]> => {
    try {
      const q = simpArtist ? `${simpTitle} ${simpArtist}` : simpTitle;
      let hits = await kugouSearchSongs(q, 6).catch(() => []);
      if (!hits.length && simpArtist && !coverTrack) hits = await kugouSearchSongs(simpTitle, 6).catch(() => []);
      const scored = hits
        .map((h) => {
          if (!h.hash) return null;
          const hVerKey = normalizeMatchKeyPreserveVersion(toSimplifiedSearchText(h.name || ""));
          const hk = normalizeMatchKey(toSimplifiedSearchText(h.name || ""));
          const titleExact = Boolean(targetVerKey && hVerKey === targetVerKey);
          const titleOk = titleExact || Boolean(targetKey && hk && (hk === targetKey || hk.includes(targetKey) || targetKey.includes(hk)));
          if (!titleOk) return null;
          const durMult = durationMatchMultiplier(durSec, h.duration);
          if (durMult <= 0) return null;
          const hArt = normalizeMatchKey(toSimplifiedSearchText(h.artist || ""));
          const artOk = !artistKeys.length || artistKeys.some((ak) => Boolean(hArt && (hArt.includes(ak) || ak.includes(hArt))));
          if (artistKeys.length && coverTrack && !artOk) return null;
          if (artistKeys.length && !artOk && !titleExact) return null;
          return { hit: h, artOk, titleExact, score: ((titleExact ? 45 : 30) + (artOk ? 30 : 0)) * durMult };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .sort((a, b) => b.score - a.score)
        .slice(0, 2);
      const out: TimedCand[] = [];
      const fetched = await Promise.all(
        scored.map(async ({ hit, artOk, titleExact }) => {
          const raw = await kugouFetchKrcLyric({
            hash: hit.hash,
            albumAudioId: hit.albumAudioId || "",
            keyword: "",
            durationMs: hit.duration > 10 ? Math.round(hit.duration * 1000) : 0,
            artist: hit.artist || primaryArtist,
            songName: hit.name || title,
          }).catch(() => null);
          if (!raw || isInstrumentalRawText(raw)) return null;
          const highConf = artOk && (titleExact || normalizeMatchKey(toSimplifiedSearchText(hit.name || "")) === targetKey);
          const asKrc = parseKugouKrcRaw(raw);
          if (asKrc.length >= 3) {
            return {
              lines: asKrc,
              durationSec: hit.duration > 10 ? hit.duration : undefined,
              highConfidenceIdentity: highConf,
              wordSynced: isRealWordSynced(asKrc),
              label: `酷狗 · ${hit.name}`,
              source: (isRealWordSynced(asKrc) ? "krc" : "lrc") as LrcTimingSource,
            };
          }
          const asLrc = parseLrcRaw(raw).map((x) => ({ ...x, timingSource: "lrc" as const }));
          if (asLrc.length >= 3) {
            return {
              lines: asLrc,
              durationSec: hit.duration > 10 ? hit.duration : undefined,
              highConfidenceIdentity: highConf,
              wordSynced: false,
              label: `酷狗 LRC · ${hit.name}`,
              source: "lrc" as LrcTimingSource,
            };
          }
          return null;
        }),
      );
      for (const f of fetched) if (f) out.push(f);
      return out;
    } catch {
      return [];
    }
  };

  const fetchNeteaseTimed = async (): Promise<TimedCand[]> => {
    try {
      const q = primaryArtist ? `${title} ${primaryArtist}` : title;
      const search = await api<{
        result?: { songs?: Array<{ id: number; name?: string; dt?: number; ar?: Array<{ name?: string }> }> };
      }>("/cloudsearch", { keywords: q, type: "1", limit: "6" });
      const songs = (search?.result?.songs ?? []).filter((s) => !(plat === "netease" && s.id === id));
      const scored = songs
        .map((s) => {
          const sVerKey = normalizeMatchKeyPreserveVersion(toSimplifiedSearchText(s.name || ""));
          const sk = normalizeMatchKey(toSimplifiedSearchText(s.name || ""));
          const titleExact = Boolean(targetVerKey && sVerKey === targetVerKey);
          const titleOk = titleExact || Boolean(targetKey && sk && (sk === targetKey || sk.includes(targetKey) || targetKey.includes(sk)));
          if (!titleOk) return null;
          const sDur = (s.dt || 0) / 1000;
          const durMult = durationMatchMultiplier(durSec, sDur);
          if (durMult <= 0) return null;
          const artOk =
            !artistKeys.length ||
            (s.ar ?? []).some((a) => {
              const ak = normalizeMatchKey(toSimplifiedSearchText(a.name || ""));
              return Boolean(ak && artistKeys.some((k) => ak.includes(k) || k.includes(ak)));
            });
          if (artistKeys.length && coverTrack && !artOk) return null;
          if (artistKeys.length && !artOk && !titleExact) return null;
          return { id: s.id, name: s.name || title, dur: sDur, artOk, titleExact, score: ((titleExact ? 45 : 30) + (artOk ? 30 : 0)) * durMult };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .sort((a, b) => b.score - a.score)
        .slice(0, 2);
      const out: TimedCand[] = [];
      const fetched = await Promise.all(
        scored.map(async (item) => {
          const lyr = await api<{ yrc?: { lyric?: string }; lrc?: { lyric?: string }; tlyric?: { lyric?: string }; ytlrc?: { lyric?: string } }>(
            "/lyric/new",
            { id: String(item.id) },
          ).catch(() => null);
          if (!lyr) return [] as TimedCand[];
          const list: TimedCand[] = [];
          const highConf = item.artOk && item.titleExact;
          const yrc = parseYrcRaw(lyr.yrc?.lyric ?? "");
          if (yrc.length >= 3 && isRealWordSynced(yrc)) {
            if (lyr.ytlrc?.lyric || lyr.tlyric?.lyric) attachTransLrc(yrc, (lyr.ytlrc?.lyric || lyr.tlyric?.lyric) ?? "");
            list.push({
              lines: yrc,
              durationSec: item.dur > 10 ? item.dur : undefined,
              highConfidenceIdentity: highConf,
              wordSynced: true,
              label: `网易云 YRC · ${item.name}`,
              source: "yrc",
            });
          }
          const lrc = parseLrcRaw(lyr.lrc?.lyric ?? "").map((x) => ({ ...x, timingSource: "lrc" as const }));
          if (lrc.length >= 3) {
            if (lyr.tlyric?.lyric) attachTransLrc(lrc, lyr.tlyric.lyric);
            list.push({
              lines: lrc,
              durationSec: item.dur > 10 ? item.dur : undefined,
              highConfidenceIdentity: highConf,
              wordSynced: false,
              label: `网易云 LRC · ${item.name}`,
              source: "lrc",
            });
          }
          return list;
        }),
      );
      for (const g of fetched) out.push(...g);
      return out;
    } catch {
      return [];
    }
  };

  const [qqList, kgList, neList, lrclibLines] = await Promise.all([
    fetchQqTimed(),
    fetchKugouTimed(),
    fetchNeteaseTimed(),
    fetchLrclibLyrics(meta).catch(() => [] as Lrc[]),
  ]);

  const pool: TimedCand[] = [...qqList, ...kgList, ...neList];
  if (lrclibLines.length >= 3 && !lrclibLines.some((l) => l.untimed)) {
    pool.push({
      lines: lrclibLines,
      durationSec: trackDur,
      highConfidenceIdentity: true,
      wordSynced: false,
      label: `LRCLIB · ${meta.name}`,
      source: "lrc",
    });
  }
  pool.sort(
    (a, b) =>
      Number(b.wordSynced) - Number(a.wordSynced) ||
      Number(b.highConfidenceIdentity) - Number(a.highConfidenceIdentity) ||
      b.lines.length - a.lines.length,
  );

  for (const cand of pool) {
    const cleaned = separateEmbeddedTranslations(cand.lines, false, sepOpts);
    if (
      verifyPlainTextTimedMatch(plainSkeleton, cleaned, {
        trackDurationSec: trackDur,
        candidateDurationSec: cand.durationSec,
        highConfidenceIdentity: cand.highConfidenceIdentity,
      })
    ) {
      return cleaned.map((l) => ({ ...l, untimed: false }));
    }
  }
  return null;
}

/** 纯文本歌词的 LRCLIB 真时间轴同步兜底 */
export async function tryVerifiedLrclibFallback(plainSkeleton: Lrc[], meta?: LrcFetchMeta): Promise<Lrc[] | null> {
  if (!meta?.name) return null;
  const lrclib = await fetchLrclibLyrics(meta).catch(() => [] as Lrc[]);
  if (lrclib.length < 2 || lrclib.some((l) => l.untimed)) return null;
  if (!verifyPlainTextTimedMatch(plainSkeleton, lrclib, { trackDurationSec: meta.duration, highConfidenceIdentity: true })) {
    return null;
  }
  return separateEmbeddedTranslations(lrclib, false, { title: meta.name, artist: meta.artist });
}

async function fetchNeteaseCrossSearchLyrics(meta: LrcFetchMeta): Promise<Lrc[]> {
  const title = cleanLyricTitle(meta.name || "");
  if (!title) return [];
  const artist = cleanLyricArtist(meta.artist || "");
  const query = artist ? `${title} ${artist}` : title;
  const targetKey = normalizeMatchKey(title);
  const durSec = meta.duration && meta.duration > 5 ? meta.duration : 0;
  try {
    const search = await api<{
      result?: {
        songs?: Array<{
          id: number;
          name?: string;
          dt?: number;
          ar?: Array<{ name?: string }>;
        }>;
      };
    }>("/cloudsearch", { keywords: query, type: "1", limit: "6" });
    const songs = search?.result?.songs ?? [];
    if (!songs.length) return [];
    const scored = songs
      .map((s) => {
        const sKey = normalizeMatchKey(s.name || "");
        const titleOk =
          Boolean(targetKey && sKey) &&
          (sKey === targetKey || sKey.includes(targetKey) || targetKey.includes(sKey));
        if (!titleOk) return null;
        const sDur = (s.dt || 0) / 1000;
        const durDiff = durSec > 5 && sDur > 5 ? Math.abs(sDur - durSec) : 0;
        if (durSec > 5 && sDur > 5 && durDiff > 12) return null;
        const artistMatch =
          artist &&
          (s.ar ?? []).some((a) =>
            normalizeMatchKey(a.name || "").includes(normalizeMatchKey(artist)),
          );
        return {
          id: s.id,
          score: (sKey === targetKey ? 10 : 5) + (artistMatch ? 6 : 0) - durDiff * 0.5,
        };
      })
      .filter((x): x is { id: number; score: number } => Boolean(x))
      .sort((a, b) => b.score - a.score);
    if (!scored.length) return [];
    return await fetchLyrics(scored[0].id, meta);
  } catch {
    return [];
  }
}

async function fetchLrclibLyrics(meta: LrcFetchMeta): Promise<Lrc[]> {
  const track = cleanLyricTitle(meta.name || "");
  if (!track) return [];
  const artist = cleanLyricArtist(meta.artist || "");
  const durSec = meta.duration && meta.duration > 5 ? Math.round(meta.duration) : 0;
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 3200);
  try {
    const url =
      `/api-lrclib?track=${encodeURIComponent(track)}` +
      (artist ? `&artist=${encodeURIComponent(artist)}` : "") +
      (durSec > 0 ? `&duration=${durSec}` : "");
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      ok?: boolean;
      syncedLyrics?: string;
      plainLyrics?: string;
    };
    if (!data.ok) return [];
    if (data.syncedLyrics) {
      const parsed = parseLrcRaw(data.syncedLyrics);
      if (parsed.length >= 2) return parsed;
    }
    if (data.plainLyrics) {
      return parsePlainLyricsFallback(data.plainLyrics, meta.duration);
    }
    return [];
  } catch {
    return [];
  } finally {
    window.clearTimeout(timer);
  }
}

/** 酷狗本平台精确 hash 拉取原生歌词（兼容 KRC 逐字与原生 LRC，严格传歌手辅助多候选排序，绝不降级全库搜原版） */
async function fetchKugouNativeByHash(
  id: number,
  meta: LrcFetchMeta,
  hash: string,
  albumAudioId = "",
): Promise<Lrc[]> {
  if (!hash) return [];
  const durMs = meta.duration && meta.duration > 15 ? Math.round(meta.duration * 1000) : 0;
  const primaryArtist = cleanLyricArtist(meta.artist || "");
  const parseAnyKugouText = (rawText: string): Lrc[] => {
    if (!rawText || isInstrumentalRawText(rawText)) return [];
    const asKrc = parseKugouKrcRaw(rawText);
    if (asKrc.length >= 2) return asKrc;
    return parseLrcOrPlain(rawText, meta.duration);
  };
  try {
    const official = await kugouFetchKrcLyric({
      hash,
      albumAudioId,
      keyword: "",
      durationMs: durMs,
      artist: meta.artist || "",
      songName: meta.name || "",
    });
    if (official) {
      const parsed = parseAnyKugouText(official);
      if (parsed.length >= 2) return parsed;
    }
  } catch {
    /* 降级走本地 /api-krc 精确 hash */
  }
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 3400);
  try {
    const res = await fetch(
      `/api-krc?hash=${encodeURIComponent(hash)}` +
        (durMs > 0 ? `&duration=${durMs}` : "") +
        (primaryArtist ? `&artist=${encodeURIComponent(primaryArtist)}` : "") +
        `&strictHash=1`,
      { signal: ctrl.signal },
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { ok?: boolean; krc?: string };
    return data.ok && data.krc ? parseAnyKugouText(data.krc) : [];
  } catch {
    return [];
  } finally {
    window.clearTimeout(timer);
  }
}

/** 跨平台拉取酷狗 KRC 候选（两步法：优先走本机酷狗曲库搜精确 hash 拉录音室完整 KRC，不足再补 /api-krc 关键词直查） */
async function fetchKugouKrcCandidates(id: number, meta: LrcFetchMeta): Promise<WordCandidate[]> {
  const cleanName = cleanLyricTitle(meta.name || "");
  const versionedName = normalizeTitlePreserveVersion(meta.name || "");
  if (!cleanName && !versionedName) return [];
  const coverTrack = hasCoverOrVersionMarker(meta.name);
  const searchTitle = coverTrack && versionedName ? versionedName : cleanName || versionedName;
  const simpTitle = toSimplifiedSearchText(searchTitle);
  const simpClean = toSimplifiedSearchText(cleanName || searchTitle);
  const artists = extractLyricArtistCandidates(meta.artist || "");
  const primaryArtist = artists[0] || "";
  const simpArtist = toSimplifiedSearchText(primaryArtist);
  const keyword = simpArtist ? `${simpArtist} - ${simpTitle}` : simpTitle;
  const altList: string[] = [];
  const origKw = primaryArtist ? `${primaryArtist} - ${searchTitle}` : searchTitle;
  if (origKw && origKw !== keyword) altList.push(origKw);
  if (coverTrack && simpClean && simpClean !== simpTitle && simpArtist) {
    altList.push(`${simpArtist} - ${simpClean}`);
  }
  for (const a of artists.slice(1)) {
    const sa = toSimplifiedSearchText(a);
    altList.push(`${sa} - ${simpTitle}`);
    if (coverTrack && simpClean && simpClean !== simpTitle) {
      altList.push(`${sa} - ${simpClean}`);
    }
  }
  // 只有非翻唱普通原曲才允许无歌手纯歌名回退；中文翻唱/版本曲严禁丢歌手搜原版！
  if (primaryArtist && !coverTrack) {
    altList.push(simpClean);
    if (cleanName && cleanName !== simpClean) altList.push(cleanName);
  }
  const durSec = meta.duration && meta.duration > 15 ? meta.duration : 0;
  const durMs = durSec > 0 ? Math.round(durSec * 1000) : 0;
  const cacheKey = `${id}:${keyword}:${coverTrack ? "c" : "n"}:${Math.round(durMs / 5000)}`;
  const cached = kugouKrcCandCache.get(cacheKey);
  if (cached && (cached.candidates.length > 0 || Date.now() - cached.at < KRC_EMPTY_TTL_MS)) {
    return cached.candidates;
  }

  const out: WordCandidate[] = [];
  const seenKeys = new Set<string>();
  const pushUnique = (cand: WordCandidate) => {
    const sig = `${cand.lines.length}:${Math.round((cand.lines[0]?.t ?? 0) * 10)}:${cand.lines[0]?.text.slice(0, 12) ?? ""}`;
    if (seenKeys.has(sig)) return;
    seenKeys.add(sig);
    out.push(cand);
  };

  // 第 1 步（对标 Folia）：先查酷狗曲库拿完整录音室版 hash + albumAudioId，绕过 krcs.kugou.com 搜抖音片段的顽疾
  try {
    const catalogQuery = simpArtist ? `${simpTitle} ${simpArtist}` : simpTitle;
    let catalogHits = await kugouSearchSongs(catalogQuery, 10).catch(() => []);
    if (!catalogHits.length && origKw !== keyword) {
      const origQ = primaryArtist ? `${searchTitle} ${primaryArtist}` : searchTitle;
      catalogHits = await kugouSearchSongs(origQ, 10).catch(() => []);
    }
    if (!catalogHits.length && simpArtist && !coverTrack) {
      catalogHits = await kugouSearchSongs(simpClean, 10).catch(() => []);
    }
    const targetVerKey = normalizeMatchKeyPreserveVersion(meta.name || "");
    const targetKey = normalizeMatchKey(meta.name || "");
    const artistKeys = artists.map((a) => normalizeMatchKey(a)).filter(Boolean);
    const targetAlbumKey = normalizeAlbumMatchKey(meta.album);
    const scoredHits = catalogHits
      .map((h) => {
        if (!h.hash) return null;
        if (!coverTrack && hasCoverOrVersionMarker(h.name) && /\b(?:dj|remix|伴奏|纯音乐|instrumental|off\s*vocal|karaoke|翻唱|cover)\b/i.test(h.name || "")) {
          return null;
        }
        const hVerKey = normalizeMatchKeyPreserveVersion(h.name || "");
        const hk = normalizeMatchKey(h.name || "");
        const titleExact = Boolean(targetVerKey && hVerKey === targetVerKey);
        const titleOk =
          titleExact ||
          Boolean(targetKey && hk && (hk === targetKey || hk.includes(targetKey) || targetKey.includes(hk)));
        if (!titleOk) return null;
        const durMult = durationMatchMultiplier(durSec, h.duration);
        if (durMult <= 0) return null;
        const hArt = normalizeMatchKey(h.artist || "");
        const artOk =
          !artistKeys.length || artistKeys.some((ak) => Boolean(hArt && (hArt.includes(ak) || ak.includes(hArt))));
        const albumOk = Boolean(targetAlbumKey && isReliableAlbumMatch(targetAlbumKey, h.album));
        const reliableIdentity = artOk || (!coverTrack && albumOk);
        if (artistKeys.length && coverTrack && !artOk) return null;
        if (artistKeys.length && !reliableIdentity && (!titleExact || (durSec > 15 && h.duration > 15 && Math.abs(h.duration - durSec) > 4))) {
          return null;
        }
        const rawScore = (titleExact ? 46 : hk === targetKey ? 38 : 26) + (artOk ? 32 : 0) + (albumOk ? 22 : 0);
        return { hit: h, artOk, reliableIdentity, titleExact, score: rawScore * durMult };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    if (scoredHits.length) {
      const fetchedByHash = await Promise.all(
        scoredHits.map(async ({ hit, reliableIdentity, titleExact }) => {
          const hitDurMs = hit.duration > 10 ? Math.round(hit.duration * 1000) : durMs;
          let rawKrc = await kugouFetchKrcLyric({
            hash: hit.hash,
            albumAudioId: hit.albumAudioId || "",
            keyword: "",
            durationMs: hitDurMs,
            artist: hit.artist || primaryArtist,
            songName: hit.name || searchTitle,
          }).catch(() => null);
          if (!rawKrc) {
            const ctrl = new AbortController();
            const t = window.setTimeout(() => ctrl.abort(), 3000);
            try {
              const r = await fetch(
                `/api-krc?hash=${encodeURIComponent(hit.hash)}&strictHash=1` +
                  (hitDurMs > 0 ? `&duration=${hitDurMs}` : ""),
                { signal: ctrl.signal },
              );
              if (r.ok) {
                const j = (await r.json()) as { ok?: boolean; krc?: string };
                if (j.ok && j.krc) rawKrc = j.krc;
              }
            } catch {
              /* ignore */
            } finally {
              window.clearTimeout(t);
            }
          }
          if (!rawKrc || isInstrumentalRawText(rawKrc)) return null;
          const parsed = parseKugouKrcRaw(rawKrc);
          if (parsed.length < 2 || !isRealWordSynced(parsed)) return null;
          return {
            lines: parsed,
            durationSec: hit.duration > 10 ? hit.duration : undefined,
            source: "krc" as const,
            highConfidenceIdentity: reliableIdentity && (titleExact || normalizeMatchKey(hit.name || "") === targetKey),
            label: `酷狗 KRC · ${hit.name} - ${hit.artist}`,
          };
        }),
      );
      for (const f of fetchedByHash) if (f) pushUnique(f);
    }
  } catch {
    /* 曲库服务不可用时回退 /api-krc 关键词直查 */
  }

  // 第 2 步：若曲库 hash 未凑够 2 个候选，再走 /api-krc 关键词检索兜底
  if (out.length < 2) {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 4000);
    try {
      const q =
        `/api-krc?keyword=${encodeURIComponent(keyword)}&top=3` +
        (altList.length ? `&altKeywords=${encodeURIComponent(altList.join("|"))}` : "") +
        (simpArtist ? `&artist=${encodeURIComponent(simpArtist)}` : "") +
        (coverTrack && primaryArtist ? `&strictArtist=1` : "") +
        (durMs > 0 ? `&duration=${durMs}` : "");
      const res = await fetch(q, { signal: ctrl.signal });
      if (res.ok) {
        const data = (await res.json()) as {
          ok?: boolean;
          krc?: string;
          duration?: number;
          candidates?: Array<{ krc?: string; duration?: number; singer?: string; song?: string }>;
        };
        const rawItems =
          Array.isArray(data.candidates) && data.candidates.length
            ? data.candidates
            : data.ok && data.krc
              ? [{ krc: data.krc, duration: data.duration }]
              : [];
        const targetKey = normalizeMatchKey(toSimplifiedSearchText(meta.name || ""));
        const artistKeys = artists.map((a) => normalizeMatchKey(toSimplifiedSearchText(a))).filter(Boolean);
        for (const item of rawItems) {
          if (!item?.krc || isInstrumentalRawText(item.krc)) continue;
          const parsed = parseKugouKrcRaw(item.krc);
          if (parsed.length >= 2 && isRealWordSynced(parsed)) {
            const dSec = typeof item.duration === "number" && item.duration > 1000 ? item.duration / 1000 : undefined;
            const cSong = normalizeMatchKey(toSimplifiedSearchText(item.song || ""));
            const cArt = normalizeMatchKey(toSimplifiedSearchText(item.singer || ""));
            const titleOk = Boolean(targetKey && cSong && (cSong === targetKey || cSong.includes(targetKey) || targetKey.includes(cSong)));
            const artOk = !artistKeys.length || artistKeys.some((ak) => Boolean(cArt && (cArt.includes(ak) || ak.includes(cArt))));
            pushUnique({
              lines: parsed,
              durationSec: dSec,
              source: "krc",
              highConfidenceIdentity: titleOk && artOk,
              label: `酷狗 KRC · ${item.song || searchTitle}${item.singer ? ` - ${item.singer}` : ""}`,
            });
          }
        }
      }
    } catch {
      /* ignore */
    } finally {
      window.clearTimeout(timer);
    }
  }

  kugouKrcCandCache.set(cacheKey, { candidates: out, at: Date.now() });
  return out;
}

/** 跨平台拉取本机 QQ 音乐 QRC 逐字候选（引入 Folia 风格版本保留 + 歌手/专辑硬校验 + 分段时长倍率 + 简繁归一） */
async function fetchQqQrcCrossCandidates(meta: LrcFetchMeta, excludeSongMid?: string): Promise<WordCandidate[]> {
  const cleanName = cleanLyricTitle(meta.name || "");
  const versionedName = normalizeTitlePreserveVersion(meta.name || "");
  if (!cleanName && !versionedName) return [];
  const coverTrack = hasCoverOrVersionMarker(meta.name);
  const title = coverTrack && versionedName ? versionedName : cleanName || versionedName;
  const simpTitle = toSimplifiedSearchText(title);
  const artists = extractLyricArtistCandidates(meta.artist || "");
  const primaryArtist = artists[0] || "";
  const simpArtist = toSimplifiedSearchText(primaryArtist);
  const durSec = meta.duration && meta.duration > 15 ? meta.duration : 0;
  const cacheKey = `${simpTitle.toLowerCase()}|${simpArtist.toLowerCase()}|${coverTrack ? "c" : "n"}|${Math.round(durSec / 5)}|${excludeSongMid || ""}`;
  const cached = qqQrcCrossCache.get(cacheKey);
  if (cached && (cached.candidates.length > 0 || Date.now() - cached.at < KRC_EMPTY_TTL_MS)) {
    return cached.candidates;
  }
  try {
    const query = simpArtist ? `${simpTitle} ${simpArtist}` : simpTitle;
    let hits = await qqSearchSongs(query, 10).catch(() => []);
    if (!hits.length && (simpTitle !== title || simpArtist !== primaryArtist)) {
      const origQ = primaryArtist ? `${title} ${primaryArtist}` : title;
      hits = await qqSearchSongs(origQ, 10).catch(() => []);
    }
    if (!hits.length && simpArtist && !coverTrack) {
      hits = await qqSearchSongs(toSimplifiedSearchText(cleanName || title), 10).catch(() => []);
    }
    const targetVerKey = normalizeMatchKeyPreserveVersion(meta.name || "");
    const targetKey = normalizeMatchKey(meta.name || "");
    const artistKeys = artists.map((a) => normalizeMatchKey(a)).filter(Boolean);
    const targetAlbumKey = normalizeAlbumMatchKey(meta.album);
    const scored = hits
      .map((h) => {
        if (excludeSongMid && h.songmid === excludeSongMid) return null;
        if (!coverTrack && hasCoverOrVersionMarker(h.name) && /\b(?:dj|remix|伴奏|纯音乐|instrumental|off\s*vocal|karaoke|翻唱|cover)\b/i.test(h.name || "")) {
          return null;
        }
        const hVerKey = normalizeMatchKeyPreserveVersion(h.name || "");
        const hk = normalizeMatchKey(h.name || "");
        const titleExact = Boolean(targetVerKey && hVerKey === targetVerKey);
        const titleOk =
          titleExact ||
          Boolean(targetKey && hk && (hk === targetKey || hk.includes(targetKey) || targetKey.includes(hk)));
        if (!titleOk) return null;
        const durMult = durationMatchMultiplier(durSec, h.duration);
        if (durMult <= 0) return null;
        const hArt = normalizeMatchKey(h.artist || "");
        const artOk =
          !artistKeys.length || artistKeys.some((ak) => Boolean(hArt && (hArt.includes(ak) || ak.includes(hArt))));
        const albumOk = Boolean(targetAlbumKey && isReliableAlbumMatch(targetAlbumKey, h.album));
        const reliableIdentity = artOk || (!coverTrack && albumOk);
        if (artistKeys.length && coverTrack && !artOk) return null;
        if (artistKeys.length && !reliableIdentity && (!titleExact || (durSec > 15 && h.duration > 15 && Math.abs(h.duration - durSec) > 4))) {
          return null;
        }
        const rawScore = (titleExact ? 45 : hk === targetKey ? 38 : 26) + (artOk ? 30 : 0) + (albumOk ? 22 : 0);
        return { hit: h, artOk, reliableIdentity, titleExact, score: rawScore * durMult };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
    if (!scored.length) {
      qqQrcCrossCache.set(cacheKey, { candidates: [], at: Date.now() });
      return [];
    }
    const lyricResList = await Promise.all(
      scored.map(async ({ hit, reliableIdentity, titleExact }) => {
        const r = await qqFetchLyric(hit.songmid, hit.songid, {
          songName: hit.name,
          singerName: hit.artist,
          albumName: hit.album,
          interval: Math.round(hit.duration || 0),
        }).catch(() => null);
        if (!r?.qrc || isInstrumentalRawText(r.qrc)) return null;
        const parsed = parseQqQrcRaw(r.qrc);
        if (parsed.length < 2 || !isRealWordSynced(parsed)) return null;
        if (r.trans) attachTransLrc(parsed, r.trans);
        return {
          lines: parsed,
          durationSec: hit.duration > 10 ? hit.duration : undefined,
          source: "qrc" as const,
          highConfidenceIdentity: reliableIdentity && (titleExact || normalizeMatchKey(hit.name || "") === targetKey),
          label: `QQ QRC · ${hit.name} - ${hit.artist}`,
        };
      }),
    );
    const out = lyricResList.filter((x): x is NonNullable<typeof x> => Boolean(x));
    qqQrcCrossCache.set(cacheKey, { candidates: out, at: Date.now() });
    return out;
  } catch {
    return [];
  }
}

/** 跨平台拉取本机网易云 YRC + AMLL TTML 逐字候选（引入 Folia 风格版本保留 + 歌手/专辑硬校验 + 分段时长倍率） */
async function fetchNeteaseWordCrossCandidates(meta: LrcFetchMeta, excludeId?: number): Promise<WordCandidate[]> {
  const cleanName = cleanLyricTitle(meta.name || "");
  const versionedName = normalizeTitlePreserveVersion(meta.name || "");
  if (!cleanName && !versionedName) return [];
  const coverTrack = hasCoverOrVersionMarker(meta.name);
  const title = coverTrack && versionedName ? versionedName : cleanName || versionedName;
  const artists = extractLyricArtistCandidates(meta.artist || "");
  const primaryArtist = artists[0] || "";
  const durSec = meta.duration && meta.duration > 15 ? meta.duration : 0;
  const cacheKey = `${title.toLowerCase()}|${primaryArtist.toLowerCase()}|${coverTrack ? "c" : "n"}|${Math.round(durSec / 5)}|${excludeId || 0}`;
  const cached = neteaseWordCrossCache.get(cacheKey);
  if (cached && (cached.candidates.length > 0 || Date.now() - cached.at < KRC_EMPTY_TTL_MS)) {
    return cached.candidates;
  }
  try {
    const query = primaryArtist ? `${title} ${primaryArtist}` : title;
    const search = await api<{
      result?: { songs?: Array<{ id: number; name?: string; dt?: number; ar?: Array<{ name?: string }>; al?: { name?: string } }> };
    }>("/cloudsearch", { keywords: query, type: "1", limit: "10" });
    const songs = search?.result?.songs ?? [];
    const targetVerKey = normalizeMatchKeyPreserveVersion(meta.name || "");
    const targetKey = normalizeMatchKey(meta.name || "");
    const artistKeys = artists.map((a) => normalizeMatchKey(a)).filter(Boolean);
    const targetAlbumKey = normalizeAlbumMatchKey(meta.album);
    const scored = songs
      .map((s) => {
        if (excludeId && s.id === excludeId) return null;
        if (!coverTrack && hasCoverOrVersionMarker(s.name) && /\b(?:dj|remix|伴奏|纯音乐|instrumental|off\s*vocal|karaoke|翻唱|cover)\b/i.test(s.name || "")) {
          return null;
        }
        const sVerKey = normalizeMatchKeyPreserveVersion(s.name || "");
        const sk = normalizeMatchKey(s.name || "");
        const titleExact = Boolean(targetVerKey && sVerKey === targetVerKey);
        const titleOk =
          titleExact ||
          Boolean(targetKey && sk && (sk === targetKey || sk.includes(targetKey) || targetKey.includes(sk)));
        if (!titleOk) return null;
        const sDur = (s.dt || 0) / 1000;
        const durMult = durationMatchMultiplier(durSec, sDur);
        if (durMult <= 0) return null;
        const artMatch =
          !artistKeys.length ||
          (s.ar ?? []).some((a) => {
            const ak = normalizeMatchKey(a.name || "");
            return Boolean(ak && artistKeys.some((k) => ak.includes(k) || k.includes(ak)));
          });
        const albumOk = Boolean(targetAlbumKey && isReliableAlbumMatch(targetAlbumKey, s.al?.name));
        const reliableIdentity = artMatch || (!coverTrack && albumOk);
        if (artistKeys.length && coverTrack && !artMatch) return null;
        if (artistKeys.length && !reliableIdentity && (!titleExact || (durSec > 15 && sDur > 15 && Math.abs(sDur - durSec) > 4))) {
          return null;
        }
        const rawScore = (titleExact ? 45 : sk === targetKey ? 38 : 26) + (artMatch ? 30 : 0) + (albumOk ? 22 : 0);
        return {
          id: s.id,
          name: s.name || title,
          artist: (s.ar ?? []).map((a) => a.name).filter(Boolean).join(" / "),
          dur: sDur,
          artMatch,
          reliableIdentity,
          titleExact,
          score: rawScore * durMult,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
    if (!scored.length) {
      neteaseWordCrossCache.set(cacheKey, { candidates: [], at: Date.now() });
      return [];
    }
    const out: WordCandidate[] = [];
    const fetched = await Promise.all(
      scored.map(async (item) => {
        const [lyr, ttml] = await Promise.all([
          api<{ yrc?: { lyric?: string }; ytlrc?: { lyric?: string }; tlyric?: { lyric?: string } }>("/lyric/new", { id: String(item.id) }).catch(() => null),
          fetchAmllTtml(item.id, "ncm").catch(() => [] as Lrc[]),
        ]);
        const list: WordCandidate[] = [];
        const highConf = item.reliableIdentity && item.titleExact;
        if (ttml.length >= 2 && isRealWordSynced(ttml)) {
          list.push({
            lines: ttml,
            durationSec: item.dur > 10 ? item.dur : undefined,
            source: "ttml",
            highConfidenceIdentity: highConf,
            label: `AMLL · ${item.name} - ${item.artist}`,
          });
        }
        const yrc = parseYrcRaw(lyr?.yrc?.lyric ?? "");
        if (yrc.length >= 2 && isRealWordSynced(yrc)) {
          const transRaw = lyr?.ytlrc?.lyric || lyr?.tlyric?.lyric || "";
          if (transRaw) attachTransLrc(yrc, transRaw);
          list.push({
            lines: yrc,
            durationSec: item.dur > 10 ? item.dur : undefined,
            source: "yrc",
            highConfidenceIdentity: highConf,
            label: `网易云 YRC · ${item.name} - ${item.artist}`,
          });
        }
        return list;
      }),
    );
    for (const group of fetched) out.push(...group);
    neteaseWordCrossCache.set(cacheKey, { candidates: out, at: Date.now() });
    return out;
  } catch {
    return [];
  }
}

/**
 * 明确标注中文翻唱/中文版但原平台自身挂错韩/日文词时的精准自愈：
 * 严格要求命中翻唱歌手、时长误差 <= 8s、且返回的东亚唱段以中文为主（han >= 60%, hangul < 8%），绝不乱配。
 */
async function tryHealChineseCoverLyrics(id: number, meta: LrcFetchMeta): Promise<Lrc[] | null> {
  if (!meta.name || !isChineseCoverTitle(meta.name)) return null;
  const artists = extractLyricArtistCandidates(meta.artist || "");
  if (!artists.length) return null;
  const durSec = meta.duration && meta.duration > 15 ? meta.duration : 0;
  const sepOpts = { title: meta.name, artist: meta.artist };

  const acceptHealed = (lines: Lrc[], candDurSec?: number): Lrc[] | null => {
    const cleaned = separateEmbeddedTranslations(lines, false, sepOpts);
    if (cleaned.length < 4) return null;
    if (durSec > 15 && candDurSec && candDurSec > 15 && Math.abs(candDurSec - durSec) > 8) return null;
    const p = analyzeLyricScriptProfile(cleaned);
    if (p.eastAsianCount >= 4 && p.eaHanRatio >= 0.6 && p.eaHangulRatio < 0.08) {
      return cleaned;
    }
    return null;
  };

  // 1) 优先酷狗 KRC（带 strictArtist=1，天然支持大量中文翻唱逐字）
  const kgCands = await fetchKugouKrcCandidates(id, meta).catch(() => [] as WordCandidate[]);
  for (const c of kgCands) {
    const ok = acceptHealed(c.lines, c.durationSec);
    if (ok) return ok;
  }
  // 2) 其次 QQ 音乐严格歌手+中文版检索（兼容 QRC 与 LRC）
  const qqCands = await fetchQqQrcCrossCandidates(meta).catch(() => [] as WordCandidate[]);
  for (const c of qqCands) {
    const ok = acceptHealed(c.lines, c.durationSec);
    if (ok) return ok;
  }
  // 3) 最后网易云严格歌手+中文版检索
  const neCands = await fetchNeteaseWordCrossCandidates(meta).catch(() => [] as WordCandidate[]);
  for (const c of neCands) {
    const ok = acceptHealed(c.lines, c.durationSec);
    if (ok) return ok;
  }
  return null;
}

/**
 * 全四平台对称跨源逐字增强总调度器（网易云 / QQ 音乐 / 酷狗音乐 / Spotify 全部受益）：
 * - 严格前提：调用方已确认本平台原生有歌词但缺少真逐字轴（绝不给纯音乐补词）；
 * - 全部跨源候选（含 AMLL TTML）均须通过 enhanceLrcWithWordSource 四维防漂移 + 脚本分布一致性验收；
 * - 支持 Folia 风格用户首选逐字源偏好（auto / kugou / qq / netease）。
 */
async function upgradeNativeLrcCrossPlatform(
  plat: "netease" | "qq" | "kugou" | "spotify",
  id: number,
  nativeLines: Lrc[],
  meta?: LrcFetchMeta,
  opts?: { hasSepTrans?: boolean; qqSongMid?: string; qqSongId?: number },
): Promise<Lrc[] | null> {
  if (!krcCrossEnhanceEnabled || !meta?.name || nativeLines.length < 2) return null;
  const hasSepTrans = Boolean(opts?.hasSepTrans);
  const trackDur = meta.duration && meta.duration > 15 ? meta.duration : undefined;
  const sepOpts = { title: meta.name, artist: meta.artist };

  const tryCandidates = (cands: WordCandidate[], fallbackSource: LrcTimingSource): Lrc[] | null => {
    for (const c of cands) {
      if (!c.lines?.length) continue;
      const cleaned = separateEmbeddedTranslations(c.lines, hasSepTrans, sepOpts);
      const tag = c.source ?? fallbackSource;
      const upgraded = enhanceLrcWithWordSource(nativeLines, cleaned, tag, {
        trackDurationSec: trackDur,
        candidateDurationSec: c.durationSec,
        highConfidenceIdentity: c.highConfidenceIdentity,
        exactPlatformId: c.exactPlatformId,
        allowDirectAdopt: true,
      });
      if (upgraded) return upgraded;
    }
    return null;
  };

  type CrossSlot = "amll" | "kugou" | "qq" | "netease";
  const defaultOrder: Record<typeof plat, CrossSlot[]> = {
    netease: ["amll", "kugou", "qq", "netease"],
    qq: ["amll", "kugou", "netease", "qq"],
    kugou: ["amll", "kugou", "qq", "netease"],
    spotify: ["amll", "netease", "kugou", "qq"],
  };
  let order = [...defaultOrder[plat]];
  if (crossWordSourcePref !== "auto") {
    const preferredSlots: CrossSlot[] =
      crossWordSourcePref === "netease"
        ? plat === "netease"
          ? ["amll"]
          : ["netease", "amll"]
        : crossWordSourcePref === "qq"
          ? plat === "qq"
            ? ["amll"]
            : ["qq"]
          : ["kugou"];
    order = [...preferredSlots, ...order.filter((s) => !preferredSlots.includes(s))];
  }

  const fetchSlot = async (slot: CrossSlot): Promise<{ cands: WordCandidate[]; fallback: LrcTimingSource }> => {
    if (slot === "amll") {
      const cands: WordCandidate[] = [];
      if (plat === "netease" && id > 0) {
        const direct = await fetchAmllTtml(id, "ncm");
        if (direct.length >= 2 && isRealWordSynced(direct)) {
          cands.push({ lines: direct, source: "ttml", exactPlatformId: true, highConfidenceIdentity: true, label: "AMLL 官方直查" });
        }
      } else if (plat === "qq") {
        const idsToTry = [opts?.qqSongMid, opts?.qqSongId && opts.qqSongId > 0 ? String(opts.qqSongId) : ""].filter(
          (v): v is string => Boolean(v && v.trim()),
        );
        for (const qid of idsToTry) {
          const direct = await fetchAmllTtml(qid, "qq");
          if (direct.length >= 2 && isRealWordSynced(direct)) {
            cands.push({ lines: direct, source: "ttml", exactPlatformId: true, highConfidenceIdentity: true, label: "AMLL 官方直查" });
            break;
          }
        }
      }
      if (!cands.length) {
        const searched = await fetchAmllSearchCandidates(meta);
        cands.push(...searched);
      }
      return { cands, fallback: "ttml" };
    }
    if (slot === "kugou") {
      return { cands: await fetchKugouKrcCandidates(id, meta), fallback: "krc" };
    }
    if (slot === "qq") {
      return { cands: await fetchQqQrcCrossCandidates(meta, plat === "qq" ? opts?.qqSongMid : undefined), fallback: "qrc" };
    }
    return { cands: await fetchNeteaseWordCrossCandidates(meta, plat === "netease" ? id : undefined), fallback: "yrc" };
  };

  // 并行竞速前 2 个最高优先源（降低延迟），再严格按优先级顺序验收，未命中则接力剩余源
  const firstWave = order.slice(0, 2);
  const waveResults = await Promise.all(firstWave.map((slot) => fetchSlot(slot)));
  for (const res of waveResults) {
    const hit = tryCandidates(res.cands, res.fallback);
    if (hit) return hit;
  }
  for (const slot of order.slice(2)) {
    const res = await fetchSlot(slot);
    const hit = tryCandidates(res.cands, res.fallback);
    if (hit) return hit;
  }
  return null;
}

// ---------- 按曲目手动匹配与持久化覆盖（供沉浸页「换词」使用） ----------
const MANUAL_LYRIC_STORAGE_KEY = "walnut_manual_lyric_v1";
const MAX_MANUAL_LYRIC_ENTRIES = 50;

export type ManualLyricOverride = {
  label: string;
  source: LrcTimingSource;
  lines: Lrc[];
  savedAt: number;
};

export type ManualLyricCandidate = {
  key: string;
  label: string;
  source: LrcTimingSource;
  wordSynced: boolean;
  lineCount: number;
  durationSec?: number;
  preview: string;
  lines: Lrc[];
};

function readManualLyricStore(): Record<string, ManualLyricOverride> {
  try {
    const raw = localStorage.getItem(MANUAL_LYRIC_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, ManualLyricOverride>) : {};
  } catch {
    return {};
  }
}

export function getManualLyricOverride(songId: number): ManualLyricOverride | null {
  if (!Number.isFinite(songId) || songId === 0) return null;
  const entry = readManualLyricStore()[String(songId)];
  return entry && Array.isArray(entry.lines) && entry.lines.length >= 2 ? entry : null;
}

export function setManualLyricOverride(songId: number, entry: Omit<ManualLyricOverride, "savedAt">): void {
  if (!Number.isFinite(songId) || songId === 0 || !entry.lines?.length) return;
  try {
    const store = readManualLyricStore();
    store[String(songId)] = { ...entry, savedAt: Date.now() };
    const keys = Object.keys(store);
    if (keys.length > MAX_MANUAL_LYRIC_ENTRIES) {
      keys
        .sort((a, b) => (store[a]?.savedAt ?? 0) - (store[b]?.savedAt ?? 0))
        .slice(0, keys.length - MAX_MANUAL_LYRIC_ENTRIES)
        .forEach((k) => delete store[k]);
    }
    localStorage.setItem(MANUAL_LYRIC_STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* localStorage 配额不足时忽略 */
  }
}

export function clearManualLyricOverride(songId: number): void {
  if (!Number.isFinite(songId) || songId === 0) return;
  try {
    const store = readManualLyricStore();
    if (String(songId) in store) {
      delete store[String(songId)];
      localStorage.setItem(MANUAL_LYRIC_STORAGE_KEY, JSON.stringify(store));
    }
  } catch {
    /* ignore */
  }
}

/**
 * 5 重数学门禁跨平台外语译文对齐器（绝不盲按时间戳/歌名乱贴）：
 * - 门禁 3：候选必须自带成对 (原词, 译文) 且整首原词词袋相似度 >= 0.72；
 * - 门禁 4：用原词文本相似度 >= 0.76 锚定求出中位数前奏时间偏移 medianDelta，校验防变速漂移 halfDrift <= 0.8s 与覆盖率 >= 48%（>=4 句）；
 * - 门禁 5：单调一对一挂载，仅同时满足「原词相似 >= 0.72」且「补偿后时间残差 <= 0.92s」才写入 line.trans，单句失配宁可留空绝不串行。
 */
export function alignCrossPlatformTranslations(nativeLines: Lrc[], candLines: Lrc[]): number {
  if (nativeLines.length < 2 || candLines.length < 2) return 0;
  const candTransCount = candLines.filter((l) => Boolean(l.trans?.trim()) && !CREDIT_LINE_RE.test(l.text.trim())).length;
  if (candTransCount < 2) return 0;

  // 门禁 3：双方外语原词必须属于同一首歌同一版本
  if (wholeSongLyricSimilarity(nativeLines, candLines) < 0.72) return 0;

  const validNative = nativeLines
    .map((line, idx) => ({ idx, line, norm: normLyricForMatch(line.text) }))
    .filter((x) => !CREDIT_LINE_RE.test(x.line.text.trim()) && x.norm.length >= 2);
  const validCand = candLines
    .map((line, idx) => ({ idx, line, norm: normLyricForMatch(line.text) }))
    .filter((x) => !CREDIT_LINE_RE.test(x.line.text.trim()) && x.norm.length >= 2);
  if (validNative.length < 2 || validCand.length < 2) return 0;

  const nativeUntimed = nativeLines.every((l) => l.untimed);
  const candUntimed = candLines.every((l) => l.untimed);

  let medianDelta = 0;
  if (!nativeUntimed && !candUntimed) {
    // 门禁 4：高置信文本锚点计算固定前奏时间偏移 & 检验前后半段防变速漂移
    const anchors: Array<{ nIdx: number; delta: number }> = [];
    let cCursor = 0;
    for (const n of validNative) {
      let bestJ = -1;
      let bestSim = 0.75;
      const limit = Math.min(validCand.length, cCursor + 18);
      for (let j = cCursor; j < limit; j += 1) {
        const sim = lyricTextSimilarity(n.norm, validCand[j].norm);
        if (sim > bestSim) {
          bestSim = sim;
          bestJ = j;
        }
      }
      if (bestJ >= 0) {
        anchors.push({ nIdx: n.idx, delta: n.line.t - validCand[bestJ].line.t });
        cCursor = bestJ + 1;
      }
    }
    const minAnchors = Math.min(4, validNative.length);
    if (anchors.length < minAnchors || anchors.length / validNative.length < 0.48) return 0;
    const sortedDeltas = anchors.map((a) => a.delta).sort((a, b) => a - b);
    medianDelta = medianOf(sortedDeltas);
    if (Math.abs(medianDelta) > 10) return 0;
    if (anchors.length >= 6) {
      const mid = anchors.length >> 1;
      const d1 = medianOf(anchors.slice(0, mid).map((a) => a.delta).sort((a, b) => a - b));
      const d2 = medianOf(anchors.slice(mid).map((a) => a.delta).sort((a, b) => a - b));
      if (Math.abs(d2 - d1) > 0.8) return 0;
    }
  }

  // 门禁 5：单调一对一双锁挂载（原词文本相似 + 偏移补偿后时间残差双校验）
  let attached = 0;
  let scanCursor = 0;
  for (const n of validNative) {
    if (n.line.trans?.trim()) continue;
    let bestJ = -1;
    let bestScore = 0;
    const scanEnd = Math.min(validCand.length, scanCursor + 14);
    for (let j = scanCursor; j < scanEnd; j += 1) {
      const c = validCand[j];
      const tr = c.line.trans?.trim();
      if (!tr || tr === n.line.text.trim()) continue;
      const sim = lyricTextSimilarity(n.norm, c.norm);
      if (nativeUntimed || candUntimed) {
        if (sim < 0.82) continue;
        const score = sim * 10 - (j - scanCursor) * 0.12;
        if (score > bestScore) {
          bestScore = score;
          bestJ = j;
        }
      } else {
        if (sim < 0.72) continue;
        const resid = Math.abs(n.line.t - c.line.t - medianDelta);
        if (resid > 0.92) continue;
        const score = sim * 10 - resid * 2.5 - (j - scanCursor) * 0.1;
        if (score > bestScore) {
          bestScore = score;
          bestJ = j;
        }
      }
    }
    if (bestJ >= 0) {
      const chosen = validCand[bestJ].line.trans?.trim();
      if (chosen) {
        n.line.trans = chosen;
        attached += 1;
      }
      scanCursor = bestJ + 1;
    }
  }
  return attached;
}

const foreignTransCache = new Map<string, Lrc[][]>();

/** 全四平台外语歌缺译文自动跨源补全（中文歌与原生已有译文 0 请求跳过，严格 5 重门禁防错行） */
async function enrichForeignLyricsWithTranslation(
  plat: "netease" | "qq" | "kugou" | "spotify",
  id: number,
  lines: Lrc[],
  meta?: LrcFetchMeta,
): Promise<Lrc[]> {
  if (!lines.length || !meta?.name) return lines;
  // 门禁 1A：原生已有译文（>=2 句）直接保留，绝不额外请求或覆盖
  const existingTrans = lines.filter((l) => Boolean(l.trans?.trim()) && !CREDIT_LINE_RE.test(l.text.trim())).length;
  if (existingTrans >= 2) return lines;

  // 门禁 1B：纯中文歌直接 0 请求跳过，仅对明确外语歌（英/日/韩等）补译文
  const singing = lines.filter((l) => l.text.trim().length >= 2 && !CREDIT_LINE_RE.test(l.text.trim()));
  if (singing.length < 3) return lines;
  let hanLines = 0;
  let foreignLines = 0;
  for (const l of singing) {
    if (isChineseTranslationLine(l.text)) hanLines += 1;
    if (isForeignSourceLine(l.text)) foreignLines += 1;
  }
  if (hanLines / singing.length >= 0.25 || foreignLines < 3) return lines;

  const cleanName = cleanLyricTitle(meta.name || "");
  const versionedName = normalizeTitlePreserveVersion(meta.name || "");
  const coverTrack = hasCoverOrVersionMarker(meta.name);
  const searchTitle = coverTrack && versionedName ? versionedName : cleanName || versionedName;
  if (!searchTitle) return lines;
  const artists = extractLyricArtistCandidates(meta.artist || "");
  const primaryArtist = artists[0] || "";
  const durSec = meta.duration && meta.duration > 15 ? meta.duration : 0;
  const cacheKey = `${plat}:${searchTitle.toLowerCase()}|${primaryArtist.toLowerCase()}|${Math.round(durSec / 5)}`;

  const tryApplyPool = (pool: Lrc[][]): boolean => {
    for (const cand of pool) {
      if (alignCrossPlatformTranslations(lines, cand) >= 2) return true;
    }
    return false;
  };

  const cachedPool = foreignTransCache.get(cacheKey);
  if (cachedPool) {
    tryApplyPool(cachedPool);
    return lines;
  }

  const targetVerKey = normalizeMatchKeyPreserveVersion(toSimplifiedSearchText(meta.name || ""));
  const targetKey = normalizeMatchKey(toSimplifiedSearchText(meta.name || ""));
  const artistKeys = artists.map((a) => normalizeMatchKey(toSimplifiedSearchText(a))).filter(Boolean);
  const identityOk = (candName: string, candArtist: string, candDurSec: number): boolean => {
    const cVer = normalizeMatchKeyPreserveVersion(toSimplifiedSearchText(candName || ""));
    const cClean = normalizeMatchKey(toSimplifiedSearchText(candName || ""));
    const titleExact = Boolean(targetVerKey && cVer === targetVerKey);
    const titleOk =
      titleExact ||
      Boolean(targetKey && cClean && (cClean === targetKey || cClean.includes(targetKey) || targetKey.includes(cClean)));
    if (!titleOk) return false;
    if (durSec > 65 && candDurSec > 65 && Math.abs(candDurSec - durSec) > 8) return false;
    const cArt = normalizeMatchKey(toSimplifiedSearchText(candArtist || ""));
    const artOk = !artistKeys.length || artistKeys.some((ak) => Boolean(cArt && (cArt.includes(ak) || ak.includes(cArt))));
    if (artistKeys.length && !artOk) return false;
    return true;
  };

  const query = primaryArtist ? `${searchTitle} ${primaryArtist}` : searchTitle;
  const fetchNeTrans = async (): Promise<Lrc[][]> => {
    if (plat === "netease") return [];
    const search = await api<{
      result?: { songs?: Array<{ id: number; name?: string; dt?: number; ar?: Array<{ name?: string }> }> };
    }>("/cloudsearch", { keywords: query, type: "1", limit: "5" }, 4000).catch(() => null);
    const hits = (search?.result?.songs ?? [])
      .filter((s) => identityOk(s.name || "", (s.ar ?? []).map((a) => a.name).join(" "), (s.dt || 0) / 1000))
      .slice(0, 2);
    const out: Lrc[][] = [];
    await Promise.all(
      hits.map(async (s) => {
        const lyr = await api<{
          lrc?: { lyric?: string };
          yrc?: { lyric?: string };
          tlyric?: { lyric?: string };
          ytlrc?: { lyric?: string };
        }>("/lyric/new", { id: String(s.id) }, 4000).catch(() => null);
        const transRaw = lyr?.ytlrc?.lyric || lyr?.tlyric?.lyric || "";
        if (!transRaw.trim()) return;
        const base =
          lyr?.lrc?.lyric && !isInstrumentalRawText(lyr.lrc.lyric)
            ? parseLrcRaw(lyr.lrc.lyric).map((x) => ({ ...x, timingSource: "lrc" as const }))
            : parseYrcRaw(lyr?.yrc?.lyric ?? "");
        if (base.length < 2) return;
        const clean = separateEmbeddedTranslations(base, true, { title: s.name, artist: primaryArtist });
        attachTransLrc(clean, transRaw);
        if (clean.some((l) => Boolean(l.trans))) out.push(clean);
      }),
    );
    return out;
  };

  const fetchQqTrans = async (): Promise<Lrc[][]> => {
    if (plat === "qq") return [];
    const hits = (await qqSearchSongs(toSimplifiedSearchText(query), 4).catch(() => []))
      .filter((h) => identityOk(h.name, h.artist, h.duration))
      .slice(0, 2);
    const out: Lrc[][] = [];
    await Promise.all(
      hits.map(async (h) => {
        const r = await qqFetchLyric(h.songmid, h.songid, {
          songName: h.name,
          singerName: h.artist,
          albumName: h.album,
          interval: Math.round(h.duration || 0),
        }).catch(() => null);
        if (!r?.trans?.trim()) return;
        const base = r.lyric && !isInstrumentalRawText(r.lyric)
          ? parseLrcRaw(r.lyric).map((x) => ({ ...x, timingSource: "lrc" as const }))
          : r.qrc
            ? parseQqQrcRaw(r.qrc)
            : [];
        if (base.length < 2) return;
        const clean = separateEmbeddedTranslations(base, true, { title: h.name, artist: h.artist });
        attachTransLrc(clean, r.trans);
        if (clean.some((l) => Boolean(l.trans))) out.push(clean);
      }),
    );
    return out;
  };

  const fetchKgTrans = async (): Promise<Lrc[][]> => {
    if (plat === "kugou") return [];
    const cands = await fetchKugouKrcCandidates(id || 1, meta).catch(() => [] as WordCandidate[]);
    return cands.map((c) => c.lines).filter((arr) => arr.some((l) => Boolean(l.trans)));
  };

  try {
    const [nePool, qqPool, kgPool] = await Promise.all([
      withTimeout(fetchNeTrans(), 3200, [] as Lrc[][]),
      withTimeout(fetchQqTrans(), 3200, [] as Lrc[][]),
      withTimeout(fetchKgTrans(), 3200, [] as Lrc[][]),
    ]);
    const pool = [...nePool, ...qqPool, ...kgPool];
    while (foreignTransCache.size >= 30) {
      const firstKey = foreignTransCache.keys().next().value;
      if (firstKey) foreignTransCache.delete(firstKey);
      else break;
    }
    foreignTransCache.set(cacheKey, pool);
    tryApplyPool(pool);
  } catch {
    /* 译文补全失败绝不影响原词显示 */
  }
  return lines;
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallback);
      }
    }, ms);
    promise
      .then((val) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(val);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(fallback);
        }
      });
  });
}

const MANUAL_LYRIC_CACHE_TTL_MS = 15 * 60_000;
const MANUAL_LYRIC_CACHE_MAX = 40;
const manualLyricSearchCache = new Map<string, { items: ManualLyricCandidate[]; at: number }>();
const manualLyricInflight = new Map<
  string,
  {
    promise: Promise<ManualLyricCandidate[]>;
    latest: ManualLyricCandidate[];
    listeners: Set<(items: ManualLyricCandidate[], done: boolean) => void>;
  }
>();

function manualLyricCacheKey(songId: number, meta: LrcFetchMeta, customQuery?: string): string {
  const q = (customQuery || "").trim();
  const base = q || `${meta.name || ""}|${meta.artist || ""}`.trim();
  return `${songId}:${base.toLowerCase()}`;
}

export function getCachedManualLyricCandidates(
  songId: number,
  meta: LrcFetchMeta,
  customQuery?: string,
): ManualLyricCandidate[] | null {
  const key = manualLyricCacheKey(songId, meta, customQuery);
  const hit = manualLyricSearchCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > MANUAL_LYRIC_CACHE_TTL_MS) {
    manualLyricSearchCache.delete(key);
    return null;
  }
  return hit.items;
}

/**
 * 并发流式拉取多平台候选歌词（AMLL / 酷狗 KRC / QQ / 网易云 / LRCLIB）：
 * - 按 (songId, query) 缓存 15 分钟 + inflight 合并：同一首歌重复打开「换词」0ms 秒出；
 * - 打破 Promise.all 木桶效应：国内快源（0.2~0.35s）先返回立即通过 onProgress 渲染，不死等海外源 8 秒超时；
 * - 单次合并 QQ / 网易云检索同时产出逐字与逐行（+译文）候选，请求总数砍半。
 */
export async function searchManualLyricCandidates(
  songId: number,
  meta: LrcFetchMeta,
  customQuery?: string,
  opts?: {
    force?: boolean;
    onProgress?: (items: ManualLyricCandidate[], done: boolean) => void;
  },
): Promise<ManualLyricCandidate[]> {
  const q = (customQuery || "").trim();
  const effectiveMeta: LrcFetchMeta = q
    ? { name: q, artist: "", duration: meta.duration }
    : { name: meta.name, artist: meta.artist, duration: meta.duration };
  if (!effectiveMeta.name) {
    opts?.onProgress?.([], true);
    return [];
  }

  const cacheKey = manualLyricCacheKey(songId, meta, customQuery);
  if (!opts?.force) {
    const cached = getCachedManualLyricCandidates(songId, meta, customQuery);
    if (cached) {
      opts?.onProgress?.(cached, true);
      return cached;
    }
    const existing = manualLyricInflight.get(cacheKey);
    if (existing) {
      if (opts?.onProgress) {
        existing.listeners.add(opts.onProgress);
        if (existing.latest.length) opts.onProgress(existing.latest, false);
      }
      return existing.promise;
    }
  }

  const listeners = new Set<(items: ManualLyricCandidate[], done: boolean) => void>();
  if (opts?.onProgress) listeners.add(opts.onProgress);

  const sepOpts = { title: effectiveMeta.name, artist: effectiveMeta.artist };
  const qStr = effectiveMeta.artist ? `${effectiveMeta.name} ${effectiveMeta.artist}` : effectiveMeta.name;

  const out: ManualLyricCandidate[] = [];
  const seen = new Set<string>();
  const add = (label: string, source: LrcTimingSource, rawLines: Lrc[], durationSec?: number) => {
    const cleaned = separateEmbeddedTranslations(rawLines, false, sepOpts);
    if (cleaned.length < 2) return false;
    const singing = cleaned.filter((l) => !CREDIT_LINE_RE.test(l.text.trim()));
    const preview = (singing[0]?.text || cleaned[0]?.text || "").slice(0, 36);
    const key = `${source}:${cleaned.length}:${Math.round((singing[0]?.t ?? 0) * 10)}:${preview}`;
    if (seen.has(key)) return false;
    seen.add(key);
    out.push({
      key,
      label,
      source,
      wordSynced: isRealWordSynced(cleaned),
      lineCount: cleaned.length,
      durationSec,
      preview,
      lines: cleaned,
    });
    return true;
  };
  const snapshot = (): ManualLyricCandidate[] =>
    [...out].sort((a, b) => {
      const aUntimed = a.lines.every((l) => l.untimed) ? 1 : 0;
      const bUntimed = b.lines.every((l) => l.untimed) ? 1 : 0;
      if (aUntimed !== bUntimed) return aUntimed - bUntimed;
      return Number(b.wordSynced) - Number(a.wordSynced) || b.lineCount - a.lineCount;
    });

  const entry: {
    promise: Promise<ManualLyricCandidate[]>;
    latest: ManualLyricCandidate[];
    listeners: Set<(items: ManualLyricCandidate[], done: boolean) => void>;
  } = {
    promise: Promise.resolve([]),
    latest: [],
    listeners,
  };

  const emitProgress = (done: boolean) => {
    const snap = snapshot();
    entry.latest = snap;
    for (const cb of entry.listeners) {
      try {
        cb(snap, done);
      } catch {
        /* ignore */
      }
    }
  };

  // 单次 QQ 检索同时产出 QRC 逐字 + LRC 逐行（均附带译文），彻底消灭双倍请求
  const runQqCombined = async () => {
    const hits = await qqSearchSongs(toSimplifiedSearchText(qStr), 3).catch(() => []);
    let changed = false;
    await Promise.all(
      hits.slice(0, 2).map(async (h) => {
        const r = await qqFetchLyric(h.songmid, h.songid, {
          songName: h.name,
          singerName: h.artist,
          albumName: h.album,
          interval: Math.round(h.duration || 0),
        }).catch(() => null);
        if (!r) return;
        const dur = h.duration > 10 ? h.duration : undefined;
        let gotWord = false;
        if (r.qrc && !isInstrumentalRawText(r.qrc)) {
          const qrcLines = parseQqQrcRaw(r.qrc);
          if (qrcLines.length >= 2 && isRealWordSynced(qrcLines)) {
            if (r.trans) attachTransLrc(qrcLines, r.trans);
            if (add(`QQ QRC · ${h.name} - ${h.artist}`, "qrc", qrcLines, dur)) {
              gotWord = true;
              changed = true;
            }
          }
        }
        if (!gotWord && r.lyric && !isInstrumentalRawText(r.lyric)) {
          const lrcLines = parseLrcRaw(r.lyric).map((x) => ({ ...x, timingSource: "lrc" as const }));
          if (lrcLines.length >= 2) {
            if (r.trans) attachTransLrc(lrcLines, r.trans);
            if (add(`QQ 同步 · ${h.name} - ${h.artist}`, "lrc", lrcLines, dur)) changed = true;
          } else {
            const plainLines = parsePlainLyricsFallback(r.lyric, dur);
            if (plainLines.length >= 2) {
              if (add(`QQ 纯文本 · ${h.name} - ${h.artist}`, "lrc", plainLines, dur)) changed = true;
            }
          }
        }
      }),
    );
    if (changed) emitProgress(false);
  };

  // 单次网易云检索同时产出 YRC 逐字 + LRC 逐行（均附带 ytlrc/tlyric 译文）
  const runNeteaseCombined = async () => {
    const search = await api<{
      result?: { songs?: Array<{ id: number; name?: string; dt?: number; ar?: Array<{ name?: string }> }> };
    }>("/cloudsearch", { keywords: qStr, type: "1", limit: "3" }, 4500).catch(() => null);
    let changed = false;
    await Promise.all(
      (search?.result?.songs ?? []).slice(0, 2).map(async (s) => {
        const lyr = await api<{
          yrc?: { lyric?: string };
          lrc?: { lyric?: string };
          ytlrc?: { lyric?: string };
          tlyric?: { lyric?: string };
        }>("/lyric/new", { id: String(s.id) }, 4500).catch(() => null);
        if (!lyr) return;
        const art = (s.ar ?? []).map((a) => a.name).filter(Boolean).join(" / ");
        const dur = s.dt ? s.dt / 1000 : undefined;
        const transRaw = lyr.ytlrc?.lyric || lyr.tlyric?.lyric || "";
        let gotWord = false;
        const yrc = parseYrcRaw(lyr.yrc?.lyric ?? "");
        if (yrc.length >= 2 && isRealWordSynced(yrc)) {
          if (transRaw) attachTransLrc(yrc, transRaw);
          if (add(`网易云 YRC · ${s.name || effectiveMeta.name}${art ? ` - ${art}` : ""}`, "yrc", yrc, dur)) {
            gotWord = true;
            changed = true;
          }
        }
        if (!gotWord && lyr.lrc?.lyric && !isInstrumentalRawText(lyr.lrc.lyric)) {
          const lrc = parseLrcRaw(lyr.lrc.lyric).map((x) => ({ ...x, timingSource: "lrc" as const }));
          if (lrc.length >= 2) {
            if (transRaw) attachTransLrc(lrc, transRaw);
            if (add(`网易云同步 · ${s.name || effectiveMeta.name}${art ? ` - ${art}` : ""}`, "lrc", lrc, dur)) changed = true;
          } else {
            const plain = parsePlainLyricsFallback(lyr.lrc.lyric, dur);
            if (plain.length >= 2) {
              if (add(`网易云纯文本 · ${s.name || effectiveMeta.name}${art ? ` - ${art}` : ""}`, "lrc", plain, dur)) changed = true;
            }
          }
        }
      }),
    );
    if (changed) emitProgress(false);
  };

  const runKugou = async () => {
    const cands = await fetchKugouKrcCandidates(songId || 1, effectiveMeta).catch(() => [] as WordCandidate[]);
    let changed = false;
    for (const c of cands) {
      if (add(c.label || "酷狗 KRC 逐字", c.source ?? "krc", c.lines, c.durationSec)) changed = true;
    }
    if (changed) emitProgress(false);
  };

  const runAmll = async () => {
    const [direct, searched] = await Promise.all([
      !q && songId > 0 ? withTimeout(fetchAmllTtml(songId, "ncm"), 2400, [] as Lrc[]) : Promise.resolve([] as Lrc[]),
      withTimeout(fetchAmllSearchCandidates(effectiveMeta), 2400, [] as WordCandidate[]),
    ]);
    let changed = false;
    if (direct.length >= 2 && add("AMLL 官方库 (直配)", "ttml", direct, meta.duration)) changed = true;
    for (const c of searched) {
      if (add(c.label || "AMLL 官方库", c.source ?? "ttml", c.lines, c.durationSec)) changed = true;
    }
    if (changed) emitProgress(false);
  };

  const runLrclib = async () => {
    const lines = await withTimeout(fetchLrclibLyrics(effectiveMeta), 2400, [] as Lrc[]);
    if (lines.length >= 2 && !lines.some((l) => l.untimed)) {
      if (add(`LRCLIB 同步 · ${effectiveMeta.name}`, "lrc", lines, meta.duration)) emitProgress(false);
    }
  };

  entry.promise = Promise.allSettled([
    runNeteaseCombined(),
    runKugou(),
    runQqCombined(),
    runAmll(),
    runLrclib(),
  ]).then(() => {
    const finalItems = snapshot();
    if (manualLyricSearchCache.size >= MANUAL_LYRIC_CACHE_MAX) {
      const oldest = manualLyricSearchCache.keys().next().value;
      if (oldest) manualLyricSearchCache.delete(oldest);
    }
    manualLyricSearchCache.set(cacheKey, { items: finalItems, at: Date.now() });
    manualLyricInflight.delete(cacheKey);
    emitProgress(true);
    return finalItems;
  });

  manualLyricInflight.set(cacheKey, entry);
  return entry.promise;
}

function isCreditOrOpeningHeaderLine(text: string, tSec?: number): boolean {
  if (!text) return true;
  if (CREDIT_LINE_RE.test(text) || PLAIN_STAFF_LINE_RE.test(text)) return true;
  if (/(?:版权所有|著作权归|未经.{0,12}许可|歌词贡献者)/i.test(text)) return true;
  if ((tSec === undefined || tSec <= 10) && text.length <= 64 && /\s[-–—]\s/.test(text) && !/[。！？!?]$/.test(text)) {
    return true;
  }
  return false;
}

export function parseLrcRaw(raw: string): { t: number; end?: number; text: string }[] {
  const entries: { t: number; text: string; fromJson?: boolean }[] = [];
  let untimedPlainCount = 0;
  // 解析 LRC 标准头部 [offset:±ms]（正值表示歌词整体提前，即时间戳减小）
  let offsetSec = 0;
  const offsetMatch = /\[offset:\s*([+-]?\d+)\s*\]/i.exec(raw);
  if (offsetMatch) {
    const ms = Number(offsetMatch[1]);
    if (Number.isFinite(ms) && Math.abs(ms) <= 15000) offsetSec = ms / 1000;
  }
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    // 兼容网易云无方括号的独立结构化 JSON 制作信息行：{"t":0,"c":[{"tx":"作词: "},{"tx":"..."}]}
    if (trimmed.startsWith("{")) {
      const parsedJson = parseNeteaseJsonCreditLine(trimmed);
      if (parsedJson && parsedJson.text && parsedJson.t !== undefined) {
        entries.push({ t: Math.max(0, parsedJson.t - offsetSec), text: parsedJson.text, fromJson: true });
      }
      continue;
    }
    const matches = [...line.matchAll(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g)];
    if (!matches.length) {
      if (
        !LYRIC_META_TAG_ONLY_RE.test(trimmed) &&
        !CREDIT_LINE_RE.test(trimmed) &&
        !PLAIN_STAFF_LINE_RE.test(trimmed) &&
        !/(?:版权所有|著作权归|未经.{0,12}许可|歌词贡献者)/i.test(trimmed)
      ) {
        untimedPlainCount += 1;
      }
      continue;
    }
    const rawBody = line.replace(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g, "").trim();
    const text = decodeStructuredLyricText(rawBody);
    for (const m of matches) {
      const msRaw = m[3] || "0";
      const frac = Number(msRaw) / (msRaw.length === 3 ? 1000 : msRaw.length === 2 ? 100 : 10);
      const t = Math.max(0, Number(m[1]) * 60 + Number(m[2]) + frac - offsetSec);
      entries.push({ t, text });
    }
  }
  entries.sort((a, b) => a.t - b.t);

  // 保留空时间戳行（如 [01:13.64]）作为上一句的精确句尾结束标记（过滤 <0.9s 的异常近邻空标签）
  const out: { t: number; end?: number; text: string }[] = [];
  let timedNonCreditCount = 0;
  let maxTimedSec = 0;
  for (const e of entries) {
    if (!e.text) {
      const prev = out[out.length - 1];
      if (prev && prev.end === undefined && e.t - prev.t >= 0.9) {
        prev.end = e.t;
      }
      continue;
    }
    if (!e.fromJson && !isCreditOrOpeningHeaderLine(e.text, e.t)) timedNonCreditCount += 1;
    if (e.t > maxTimedSec) maxTimedSec = e.t;
    out.push({ t: e.t, text: e.text });
  }
  // 拦截畸形假带轴文件（避免“只留开头歌曲信息、吞掉后面几十行纯文本歌词”）：
  // 1) 全部时间戳死锁在 <=0.1s；
  // 2) 无时间戳正文 >=4 行且（有效带轴非署名行 <3，或无轴正文占压倒多数，或全部时间戳挤在开场 <=10s 内）；
  // 3) 带轴行全为歌曲/制作头而存在无时间戳正文。
  if (out.length >= 2 && out.every((item) => item.t <= 0.1)) {
    return [];
  }
  if (
    untimedPlainCount >= 4 &&
    (timedNonCreditCount < 3 || untimedPlainCount > timedNonCreditCount * 1.5 || maxTimedSec <= 10)
  ) {
    return [];
  }
  if (untimedPlainCount >= 2 && out.length > 0 && timedNonCreditCount === 0) {
    return [];
  }
  return out;
}

export async function fetchDailySongs(): Promise<Track[]> {
  // 走同源 /ne 代理，并自动带上 localStorage.cookie（登录态）
  const data = await api<{ data?: { dailySongs?: any[] } }>("/recommend/songs", {
    timestamp: String(Date.now()),
  });
  const songs = data?.data?.dailySongs ?? [];
  return songs.map((s) => ({
    id: s.id,
    name: s.name,
    artist: (s.ar ?? s.artists ?? []).map((a: { name: string }) => a.name).join(" / "),
    album: s.al?.name ?? s.album?.name ?? "",
    duration: (s.dt ?? s.duration ?? 0) / 1000,
    cover: s.al?.picUrl,
    fee: typeof s.fee === "number" ? s.fee : undefined,
  }));
}

export async function fetchRecommendedPlaylists(limit = 1): Promise<Array<{ id: number; name: string; cover?: string; count?: number }>> {
  const data = await api<{ result?: any[] }>("/personalized", { limit: String(limit) });
  return (data?.result ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    cover: p.picUrl,
    count: p.trackCount,
  }));
}

export async function fetchPlaylistTracks(playlistId: number, limit = 40, offset = 0): Promise<Track[]> {
  // limit <= 0 表示拉取歌单完整曲目（按 500 首/页自动分页，上限 3000 首）
  if (limit <= 0) {
    const PAGE = 500;
    const MAX_TOTAL = 3000;
    const all: Track[] = [];
    const seen = new Set<number>();
    for (let off = offset; off < offset + MAX_TOTAL; off += PAGE) {
      const data = await api<{ songs?: any[] }>("/playlist/track/all", {
        id: String(playlistId),
        limit: String(PAGE),
        offset: String(off),
      });
      const songs = data?.songs ?? [];
      for (const s of songs) {
        if (!s?.id || seen.has(s.id)) continue;
        seen.add(s.id);
        all.push(mapApiSong(s));
      }
      if (songs.length < PAGE) break;
    }
    return all;
  }
  const data = await api<{ songs?: any[] }>("/playlist/track/all", {
    id: String(playlistId),
    limit: String(limit),
    offset: String(offset),
  });
  return (data?.songs ?? []).map(mapApiSong);
}

/** 各类推荐接口的歌曲字段不完全一样，统一成 Track */
function mapApiSong(s: any): Track {
  return {
    id: s.id,
    name: s.name,
    artist: (s.ar ?? s.artists ?? []).map((a: { name: string }) => a.name).join(" / "),
    album: s.al?.name ?? s.album?.name ?? "",
    duration: (s.dt ?? s.duration ?? 0) / 1000,
    cover: s.al?.picUrl ?? s.album?.picUrl,
    // 1=黑胶VIP 4=付费专辑 8=低音质免费（其余为免费）
    fee: typeof s.fee === "number" ? s.fee : undefined,
  };
}

export type DiscoverPlaylist = {
  id: number;
  name: string;
  cover?: string;
  trackCount?: number;
  playCount?: number;
  tag?: string;
  desc?: string;
};

export type DiscoverChart = {
  id: number;
  name: string;
  cover?: string;
  updateFrequency?: string;
  description?: string;
  playCount?: number;
  previewTracks: Array<{ first: string; second: string }>;
};

/** 完整雷达歌单家族：从首页 HOMEPAGE_BLOCK_MGC_PLAYLIST 一次提取私人/时光/宝藏/神秘/乐迷雷达 */
export async function fetchRadarPlaylists(): Promise<DiscoverPlaylist[]> {
  const out: DiscoverPlaylist[] = [];
  const seen = new Set<number>();
  try {
    const home = await api<{
      data?: {
        blocks?: Array<{
          blockCode?: string;
          creatives?: Array<{
            uiElement?: { mainTitle?: { title?: string }; subTitle?: { title?: string }; image?: { imageUrl?: string }; labelTexts?: string[] };
            resources?: Array<{
              resourceId?: string | number;
              uiElement?: {
                mainTitle?: { title?: string };
                subTitle?: { title?: string };
                image?: { imageUrl?: string };
                labelTexts?: string[];
              };
              resourceExtInfo?: { playCount?: number };
            }>;
          }>;
        }>;
      };
    }>("/homepage/block/page", { refresh: "false", timestamp: String(Date.now()) });

    const block = (home?.data?.blocks ?? []).find((b) => b.blockCode === "HOMEPAGE_BLOCK_MGC_PLAYLIST");
    for (const creative of block?.creatives ?? []) {
      for (const res of creative.resources ?? []) {
        const id = Number(res.resourceId);
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const ui = res.uiElement ?? creative.uiElement;
        const name = String(ui?.mainTitle?.title || "私人雷达");
        const sub = String(ui?.subTitle?.title || ui?.labelTexts?.[0] || "每日雷达");
        const cover = ui?.image?.imageUrl ? String(ui.image.imageUrl).replace(/^http:\/\//i, "https://") : undefined;
        out.push({
          id,
          name,
          cover,
          playCount: Number(res.resourceExtInfo?.playCount ?? 0) || undefined,
          tag: sub,
          desc: sub,
        });
      }
    }
  } catch {
    /* ignore */
  }
  return out;
}

/** 融合个人每日推荐歌单（/recommend/resource）与精选歌单（/personalized） */
export async function fetchCuratedPlaylists(limit = 16): Promise<DiscoverPlaylist[]> {
  const out: DiscoverPlaylist[] = [];
  const seen = new Set<number>();
  const [personalRes, publicRes] = await Promise.allSettled([
    api<{ recommend?: any[] }>("/recommend/resource", { timestamp: String(Date.now()) }),
    api<{ result?: any[] }>("/personalized", { limit: String(limit) }),
  ]);
  if (personalRes.status === "fulfilled") {
    for (const p of personalRes.value?.recommend ?? []) {
      const id = Number(p?.id);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        name: String(p.name ?? "推荐歌单"),
        cover: p.picUrl ? String(p.picUrl).replace(/^http:\/\//i, "https://") : undefined,
        trackCount: Number(p.trackCount ?? 0) || undefined,
        playCount: Number(p.playcount ?? p.playCount ?? 0) || undefined,
        tag: "私人定制",
        desc: String(p.copywriter ?? p.creator?.nickname ?? ""),
      });
    }
  }
  if (publicRes.status === "fulfilled") {
    for (const p of publicRes.value?.result ?? []) {
      const id = Number(p?.id);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        name: String(p.name ?? "精选歌单"),
        cover: p.picUrl ? String(p.picUrl).replace(/^http:\/\//i, "https://") : undefined,
        trackCount: Number(p.trackCount ?? 0) || undefined,
        playCount: Number(p.playCount ?? 0) || undefined,
        tag: "编辑精选",
        desc: String(p.copywriter ?? ""),
      });
    }
  }
  return out.slice(0, Math.max(limit, 16));
}

/** 根据你喜欢的某一首歌拉取相似宝藏歌曲（/simi/song） */
export async function fetchSimilarSongs(songId: number, limit = 10): Promise<Track[]> {
  if (!songId || songId < 0) return [];
  try {
    const data = await api<{ songs?: any[] }>("/simi/song", {
      id: String(songId),
      timestamp: String(Date.now()),
    });
    return (data?.songs ?? []).slice(0, limit).map(mapApiSong);
  } catch {
    return [];
  }
}

/** 官方排行榜全览（含每个榜的实时 Top 3 预览曲目与更新频率） */
export async function fetchToplistsDetail(): Promise<DiscoverChart[]> {
  const data = await api<{ list?: any[] }>("/toplist/detail", { timestamp: String(Date.now()) });
  return (data?.list ?? [])
    .filter((item) => item && Number(item.id) > 0)
    .map((item) => ({
      id: Number(item.id),
      name: String(item.name ?? "官方榜单"),
      cover: item.coverImgUrl ? String(item.coverImgUrl).replace(/^http:\/\//i, "https://") : undefined,
      updateFrequency: String(item.updateFrequency ?? "每日更新"),
      description: String(item.description ?? ""),
      playCount: Number(item.playCount ?? 0) || undefined,
      previewTracks: Array.isArray(item.tracks)
        ? item.tracks
            .slice(0, 3)
            .map((t: any) => ({ first: String(t?.first ?? ""), second: String(t?.second ?? "") }))
            .filter((t: { first: string }) => Boolean(t.first))
        : [],
    }));
}

/** 雷达歌单：首页 block 里的 HOMEPAGE_BLOCK_MGC_PLAYLIST，每天更新 */
export async function fetchRadarTracks(limit = 60): Promise<{ playlistId: number; tracks: Track[] }> {
  const home = await api<{
    data?: {
      blocks?: Array<{
        blockCode?: string;
        creatives?: Array<{ resources?: Array<{ resourceId?: string | number }> }>;
      }>;
    };
  }>("/homepage/block/page", { refresh: "false", timestamp: String(Date.now()) });
  const block = (home?.data?.blocks ?? []).find((b) => b.blockCode === "HOMEPAGE_BLOCK_MGC_PLAYLIST");
  const id = block?.creatives?.[0]?.resources?.[0]?.resourceId;
  if (!id) throw new Error("没有找到雷达歌单");
  const playlistId = Number(id);
  return { playlistId, tracks: await fetchPlaylistTracks(playlistId, limit) };
}

/** 私人 FM（漫游）：每次返回一小批，需要登录才有真正的轮换 */
export async function fetchPersonalFm(): Promise<Track[]> {
  const data = await api<{ data?: any[] }>("/personal_fm", { timestamp: String(Date.now()) });
  return (data?.data ?? []).map(mapApiSong);
}

/** 猜你喜欢：搜索框还没输入时展示的推荐歌曲（不需要登录） */
export async function fetchGuessYouLike(limit = 12): Promise<Track[]> {
  const data = await api<{ result?: any[] }>("/personalized/newsong", {
    limit: String(limit),
    timestamp: String(Date.now()),
  });
  return (data?.result ?? []).map((item: any) => mapApiSong(item?.song ?? item));
}

export type UserPlaylist = {
  id: number;
  name: string;
  cover?: string;
  trackCount: number;
  subscribed: boolean;
};

/** 获取登录用户的自建歌单与收藏歌单 */
export async function fetchUserPlaylists(uid: number, limit = 40): Promise<UserPlaylist[]> {
  const data = await api<{ playlist?: any[] }>("/user/playlist", {
    uid: String(uid),
    limit: String(limit),
    timestamp: String(Date.now()),
  });
  return (data?.playlist ?? [])
    .filter((p) => p && typeof p.id === "number")
    .map((p) => ({
      id: p.id,
      name: String(p.name ?? "未命名歌单"),
      cover: p.coverImgUrl ?? undefined,
      trackCount: Number(p.trackCount ?? 0),
      subscribed: Boolean(p.subscribed),
    }));
}

/** 批量取歌曲详情（拿名字/歌手，用于收藏列表补全） */
export async function fetchSongDetails(ids: number[]): Promise<Track[]> {
  if (!ids.length) return [];
  const data = await api<{ songs?: any[] }>("/song/detail", { ids: ids.join(",") });
  return (data?.songs ?? []).map((song: any) => mapApiSong(song));
}

/** 收藏（红心）：写入/移除网易云「我喜欢的音乐」，需要登录（带瞬时重试与 301 失效识别） */
export async function likeSong(
  id: number,
  like: boolean,
): Promise<{ ok: boolean; error?: string; authRequired?: boolean }> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const data = await api<{ code?: number; message?: string; msg?: string }>("/like", {
        id: String(id),
        like: String(like),
        timestamp: String(Date.now()),
      });
      if (data?.code === 200) return { ok: true };
      if (data?.code === 301) {
        return { ok: false, authRequired: true, error: "网易云登录已失效，请重新登录" };
      }
      return { ok: false, error: data?.message || data?.msg || `网易云接口返回失败(${data?.code ?? "unknown"})` };
    } catch (err) {
      if (attempt === 0) {
        await new Promise((r) => window.setTimeout(r, 320));
        continue;
      }
      return { ok: false, error: err instanceof Error ? err.message : "网易云网络超时" };
    }
  }
  return { ok: false, error: "网易云接口无响应" };
}

/** 从网易云自建歌单移出歌曲（真实同步云端，失败绝不假成功） */
export async function removeTrackFromNeteasePlaylist(
  playlistId: number,
  trackId: number,
): Promise<{ ok: boolean; error?: string; authRequired?: boolean }> {
  if (!Number.isFinite(playlistId) || playlistId <= 0 || !Number.isFinite(trackId) || trackId <= 0) {
    return { ok: false, error: "缺少有效的网易云歌单或歌曲 ID" };
  }
  try {
    const data = await api<{ status?: number; body?: { code?: number; message?: string }; code?: number; message?: string; msg?: string }>(
      "/playlist/tracks",
      {
        op: "del",
        pid: String(playlistId),
        tracks: String(trackId),
        timestamp: String(Date.now()),
      },
    );
    const code = Number(data?.body?.code ?? data?.code ?? data?.status ?? -1);
    if (code === 200) return { ok: true };
    if (code === 301) {
      return { ok: false, authRequired: true, error: "网易云登录态已失效，请重新登录" };
    }
    return {
      ok: false,
      error: data?.body?.message || data?.message || data?.msg || `网易云歌单移出失败(${code})`,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "网易云网络超时" };
  }
}

/** 查这些歌在账号里是否已收藏（返回已收藏的 id 集合） */
export async function fetchLikedState(ids: number[]): Promise<Set<number>> {
  const out = new Set<number>();
  if (!ids.length) return out;
  try {
    const data = await api<Record<string, unknown>>("/song/like/check", {
      ids: ids.join(","),
      timestamp: String(Date.now()),
    });
    const collect = (value: unknown) => {
      if (!Array.isArray(value)) return;
      for (const item of value) {
        if (typeof item === "number") out.add(item);
        else if (item && typeof item === "object" && "id" in item) {
          const raw = Number((item as { id?: number }).id);
          if (Number.isFinite(raw)) out.add(raw);
        }
      }
    };
    const root = data as {
      data?: unknown;
      liked?: unknown;
      songs?: unknown;
      ids?: unknown;
    };
    collect(root.liked);
    collect(root.songs);
    collect(root.ids);
    collect(root.data);
    if (root.data && typeof root.data === "object") {
      const inner = root.data as { liked?: unknown; songs?: unknown; ids?: unknown };
      collect(inner.liked);
      collect(inner.songs);
      collect(inner.ids);
    }
  } catch {
    /* 查询失败就按“未知”处理，不覆盖本地状态 */
  }
  return out;
}

/** 账号「我喜欢的音乐」全量 id（可选，用于收藏列表） */
export async function fetchLikedIds(uid: number): Promise<Set<number>> {
  try {
    const data = await api<{ ids?: Array<number | string> }>("/likelist", {
      uid: String(uid),
      timestamp: String(Date.now()),
    });
    return new Set(
      (data?.ids ?? []).map((value) => Number(value)).filter((value) => Number.isFinite(value)),
    );
  } catch {
    return new Set();
  }
}

/** 当前登录用户的 id（没有登录返回 null） */
export async function currentUserId(): Promise<number | null> {
  try {
    const data = await api<{ data?: { profile?: { userId?: number } | null } }>("/login/status", {
      timestamp: String(Date.now()),
    });
    return data?.data?.profile?.userId ?? null;
  } catch {
    return null;
  }
}

export type HeartbeatContext = { playlistId: number; seedId: number };

/**
 * 心动模式只认“自己的普通歌单”（官方/雷达/推荐歌单会返回 400 不支持该歌单类型）。
 * 这里取登录用户的歌单，优先「我喜欢的音乐」，再从里面挑种子歌。
 */
export async function resolveHeartbeatContext(preferredSongId?: number, reroll = false): Promise<HeartbeatContext> {
  const status = await api<{ data?: { profile?: { userId?: number } | null } }>("/login/status", {
    timestamp: String(Date.now()),
  });
  const uid = status?.data?.profile?.userId;
  if (!uid) throw new Error("心动模式需要先登录网易云");
  const lists = await api<{
    playlist?: Array<{ id: number; name: string; subscribed?: boolean; specialType?: number }>;
  }>("/user/playlist", { uid: String(uid), limit: "50", timestamp: String(Date.now()) });
  const all = lists?.playlist ?? [];
  const mine = all.filter((item) => !item.subscribed);
  const target = mine.find((item) => item.specialType === 5) ?? mine[0] ?? all[0];
  if (!target) throw new Error("心动模式需要一个你自己的歌单");
  const tracks = await fetchPlaylistTracks(target.id, 50);
  if (!tracks.length) throw new Error(`歌单「${target.name}」是空的，换一个再试`);
  // 换一批时随机挑一首当种子，否则优先用当前播放的这首
  const preferred = tracks.find((track) => track.id === preferredSongId);
  const seed = !reroll && preferred ? preferred : tracks[Math.floor(Math.random() * tracks.length)];
  return { playlistId: target.id, seedId: seed.id };
}


export async function fetchHeartbeat(songId: number, playlistId: number, count = 8): Promise<Track[]> {
  const data = (await api<Record<string, unknown>>("/playmode/intelligence/list", {
    id: String(songId),
    pid: String(playlistId),
    sid: String(songId),
    count: String(count),
    timestamp: String(Date.now()),
  })) as {
    code?: number;
    message?: string;
    msg?: string;
    data?: unknown;
    songs?: unknown;
  };
  const raw = data?.data;
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { data?: unknown })?.data)
      ? ((raw as { data: unknown[] }).data)
      : Array.isArray(data?.songs)
        ? (data.songs as unknown[])
        : [];
  if (!list.length) {
    const code = data?.code ?? "?";
    const message = data?.message ?? data?.msg ?? "";
    console.warn("[heart] 心动模式返回空", code, message, JSON.stringify(data).slice(0, 400));
    throw new Error(`心动模式没有返回歌曲（code=${code}${message ? ` ${message}` : ""}）`);
  }
  return list.map((item: any) => mapApiSong(item?.songInfo ?? item?.song ?? item));
}

const fmt = (sec: number) => {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  return Math.floor(sec / 60) + ":" + String(Math.floor(sec % 60)).padStart(2, "0");
};

/** 底部播放条：独立挂到 body，不改动项目原有布局 */
export function initPlayer(): void {
  if (document.getElementById("local-player")) return;

  const audio = new Audio();
  audio.crossOrigin = "anonymous";
  audio.preload = "auto";

  const root = document.createElement("div");
  root.id = "local-player";
  root.style.cssText = [
    "position:fixed",
    "left:50%",
    "bottom:18px",
    "transform:translateX(-50%)",
    "width:min(880px, calc(100vw - 36px))",
    "z-index:60",
    "background:rgba(30,25,21,0.94)",
    "border:1px solid rgba(240,228,208,0.16)",
    "border-radius:12px",
    "padding:10px 12px",
    "color:#f0e4d0",
    "font:13px/1.4 -apple-system,'Segoe UI','Microsoft YaHei',sans-serif",
    "box-shadow:0 12px 40px rgba(0,0,0,0.35)",
    "display:grid",
    "grid-template-columns:1fr auto",
    "gap:8px 12px",
    "align-items:center",
  ].join(";");
  root.innerHTML = `
    <div style="display:flex;gap:8px;align-items:center;min-width:0">
      <input id="lp-q" placeholder="搜索歌曲（Enter），来自本地接口" autocomplete="off"
        style="flex:1;min-width:0;background:#120f0c;color:#f0e4d0;border:1px solid rgba(240,228,208,0.18);
               border-radius:8px;padding:6px 10px;font-size:13px;outline:none" />
      <span id="lp-count" style="color:#9b8a72;font-size:12px;white-space:nowrap"></span>
    </div>
    <div style="display:flex;gap:6px;align-items:center">
      <button id="lp-prev" style="width:34px;height:28px;border-radius:7px;background:#120f0c;color:#f0e4d0;
        border:1px solid rgba(240,228,208,0.18);cursor:pointer">⏮</button>
      <button id="lp-play" style="width:64px;height:28px;border-radius:7px;background:#f5b86a;color:#241a0c;
        border:0;font-weight:700;cursor:pointer">播放</button>
      <button id="lp-next" style="width:34px;height:28px;border-radius:7px;background:#120f0c;color:#f0e4d0;
        border:1px solid rgba(240,228,208,0.18);cursor:pointer">⏭</button>
    </div>
    <div style="grid-column:1/-1;display:flex;gap:10px;align-items:center;min-width:0">
      <span id="lp-title" style="color:#9b8a72;font-size:12px;white-space:nowrap;overflow:hidden;
        text-overflow:ellipsis;max-width:38%">未播放</span>
      <input id="lp-seek" type="range" min="0" max="1000" value="0"
        style="flex:1;accent-color:#f5b86a;height:3px" />
      <span id="lp-time" style="color:#9b8a72;font-size:12px;font-variant-numeric:tabular-nums">0:00</span>
    </div>
  `;
  document.body.appendChild(root);

  const $ = <T extends HTMLElement>(id: string) => root.querySelector<T>("#" + id)!;
  const q = $<HTMLInputElement>("lp-q");
  const count = $("lp-count");
  const title = $("lp-title");
  const seek = $<HTMLInputElement>("lp-seek");
  const time = $("lp-time");

  let tracks: Track[] = [];
  let index = -1;
  let dragging = false;

  async function doSearch() {
    const keywords = q.value.trim();
    if (!keywords) return;
    count.textContent = "搜索中…";
    try {
      tracks = await searchSongs(keywords);
      count.textContent = tracks.length ? `${tracks.length} 首` : "无结果";
      if (tracks.length) await play(0);
    } catch (err) {
      count.textContent = "接口未连接";
      console.warn("[player] 搜索失败：", err);
    }
  }

  async function play(i: number) {
    if (i < 0 || i >= tracks.length) return;
    index = i;
    const t = tracks[i];
    title.textContent = `${t.name} — ${t.artist}`;
    try {
      const { url, duration } = await resolveTrack(t);
      if (!url) {
        title.textContent = `${t.name} — 无可用播放地址（需在本机服务登录）`;
        return;
      }
      audio.src = url;
      void audio.play();
      if (duration) time.textContent = "0:00 / " + fmt(duration);
    } catch (err) {
      console.warn("[player] 取播放地址失败：", err);
    }
  }

  $("lp-play").onclick = () => {
    if (!audio.src) { void play(index < 0 ? 0 : index); return; }
    if (audio.paused) void audio.play();
    else audio.pause();
  };
  $("lp-prev").onclick = () => void play(index - 1);
  $("lp-next").onclick = () => void play(index + 1);
  q.addEventListener("keydown", (e) => { if (e.key === "Enter") void doSearch(); });

  audio.addEventListener("play", () => { $("lp-play").textContent = "暂停"; });
  audio.addEventListener("pause", () => { $("lp-play").textContent = "播放"; });
  audio.addEventListener("timeupdate", () => {
    time.textContent = fmt(audio.currentTime) + (audio.duration ? " / " + fmt(audio.duration) : "");
    if (!dragging && audio.duration) {
      seek.value = String(Math.round((audio.currentTime / audio.duration) * 1000));
    }
  });
  audio.addEventListener("ended", () => void play(index + 1));
  seek.addEventListener("input", () => { dragging = true; });
  seek.addEventListener("change", () => {
    dragging = false;
    if (audio.duration) audio.currentTime = (Number(seek.value) / 1000) * audio.duration;
  });
}

// 启动时打印一次登录状态，便于在控制台确认（不做任何登录动作）
void loginState().then((state) => {
  const cookie = localStorage.getItem("cookie");
  console.info(
    "[login] 启动检查 → cookie:",
    cookie ? "有（" + cookie.length + " 字符）" : "无",
    "| 服务识别:",
    state.nickname ?? (state.hasCookie ? "cookie 未被识别" : "未登录"),
  );
});