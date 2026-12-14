/**
 * 多平台音源与账号状态管理层（网易云 / 酷狗 / QQ 音乐 / Spotify）
 * 所有凭证仅持久化在本机浏览器 localStorage（walnut_multi_auth_v1）及本机加密会话，零第三方中转。
 */

export type MusicPlatform = "netease" | "kugou" | "qq" | "spotify";

export const PLATFORM_ORDER: readonly MusicPlatform[] = ["netease", "kugou", "qq", "spotify"] as const;

export interface PlatformMeta {
  id: MusicPlatform;
  name: string;
  shortName: string;
  enCode: string;
  /** 莫兰迪低饱和金属釉 RGB（克制高级，绝非廉价高饱和红绿） */
  accentRgb: string;
  accentHex: string;
  tagline: string;
  lyricEngine: string;
  qrAppName: string;
  supportsQr: boolean;
  supportsSms: boolean;
  supportsCookie: boolean;
  supportsOAuth?: boolean;
  /** 定制单色蚀刻 SVG 徽标（内部路径带 class="hub-svg-glint" 支持悬停/选中流光描边） */
  iconSvg: string;
}

export const PLATFORM_META: Record<MusicPlatform, PlatformMeta> = {
  netease: {
    id: "netease",
    name: "网易云音乐",
    shortName: "网易云",
    enCode: "CH-01 · NCM",
    accentRgb: "194, 82, 82",
    accentHex: "#c25252",
    tagline: "同步每日推荐、私人雷达、心动模式、个人歌单与 YRC 逐字轴",
    lyricEngine: "YRC + KRC",
    qrAppName: "网易云音乐 App",
    supportsQr: true,
    supportsSms: false,
    supportsCookie: false,
    iconSvg:
      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
      `<circle class="hub-svg-glint" cx="12" cy="12" r="9"/>` +
      `<path class="hub-svg-glint" d="M12.8 7.4v6.2a2.2 2.2 0 1 1-1.6-2.12"/>` +
      `<path d="M12.8 7.4c2.1.4 3.4 1.85 3.4 3.9"/>` +
      `</svg>`,
  },
  kugou: {
    id: "kugou",
    name: "酷狗音乐",
    shortName: "酷狗",
    enCode: "CH-02 · KUGOU",
    accentRgb: "64, 134, 198",
    accentHex: "#4086c6",
    tagline: "同步个人歌单、每日推荐与全网覆盖最广的 KRC 毫秒级逐字歌词",
    lyricEngine: "KRC 原生逐字",
    qrAppName: "酷狗音乐 App",
    supportsQr: true,
    supportsSms: true,
    supportsCookie: false,
    iconSvg:
      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
      `<path class="hub-svg-glint" d="M6.5 5.5v13"/>` +
      `<path class="hub-svg-glint" d="M16.5 6.2L9.2 12l7.8 6.2"/>` +
      `<path d="M19 9.2v5.6"/>` +
      `</svg>`,
  },
  qq: {
    id: "qq",
    name: "QQ 音乐",
    shortName: "QQ 音乐",
    enCode: "CH-03 · QQM",
    accentRgb: "52, 158, 118",
    accentHex: "#349e76",
    tagline: "同步 QQ 扫码 / Cookie、个人歌单、巅峰榜单、搜索与跨源补齐",
    lyricEngine: "QQ 同步词",
    qrAppName: "手机 QQ",
    supportsQr: true,
    supportsSms: false,
    supportsCookie: true,
    iconSvg:
      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
      `<path class="hub-svg-glint" d="M9.5 17.5V7.6l9-2.1v9.8"/>` +
      `<circle cx="7.2" cy="17.5" r="2.3"/>` +
      `<circle cx="16.2" cy="15.3" r="2.3"/>` +
      `</svg>`,
  },
  spotify: {
    id: "spotify",
    name: "Spotify",
    shortName: "Spotify",
    enCode: "CH-04 · SPOTIFY",
    accentRgb: "46, 178, 96",
    accentHex: "#2eb260",
    tagline: "浏览器一键 OAuth 授权，同步红心曲库、歌单、Made For You、Radio 与原声时间轴词",
    lyricEngine: "Spotify 同步词",
    qrAppName: "浏览器 Spotify 授权",
    supportsQr: false,
    supportsSms: false,
    supportsCookie: false,
    supportsOAuth: true,
    iconSvg:
      `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
      `<circle class="hub-svg-glint" cx="12" cy="12" r="9"/>` +
      `<path class="hub-svg-glint" d="M7.6 9.8c3.1-.9 6.6-.6 9.2.9"/>` +
      `<path d="M8.5 12.8c2.4-.7 5.2-.4 7.3.7"/>` +
      `<path d="M9.4 15.6c1.8-.5 3.9-.3 5.4.5"/>` +
      `</svg>`,
  },
};

export interface PlatformAccount {
  connected: boolean;
  uid?: string;
  nickname?: string;
  avatarUrl?: string;
  tierLabel?: string;
  premium?: boolean;
  token?: string;
  cookie?: string;
  likedCount?: number;
  playlistCount?: number;
  updatedAt?: number;
  lastRefreshedAt?: number;
  sessionExpired?: boolean;
}

export interface MultiAuthState {
  primaryPlatform: MusicPlatform;
  crossPlatformFallback: boolean;
  accounts: Record<MusicPlatform, PlatformAccount>;
}

const LS_MULTI_AUTH = "walnut_multi_auth_v1";

function emptyAccount(): PlatformAccount {
  return { connected: false };
}

export function loadMultiAuth(): MultiAuthState {
  const fallback: MultiAuthState = {
    primaryPlatform: "netease",
    crossPlatformFallback: false,
    accounts: {
      netease: emptyAccount(),
      kugou: emptyAccount(),
      qq: emptyAccount(),
      spotify: emptyAccount(),
    },
  };
  try {
    const raw = localStorage.getItem(LS_MULTI_AUTH);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MultiAuthState> & { accounts?: Record<string, Partial<PlatformAccount>> };
      if (parsed && typeof parsed === "object") {
        const primary =
          parsed.primaryPlatform && PLATFORM_ORDER.includes(parsed.primaryPlatform)
            ? parsed.primaryPlatform
            : "netease";
        const accounts: Record<MusicPlatform, PlatformAccount> = {
          netease: { ...emptyAccount(), ...(parsed.accounts?.netease ?? {}) },
          kugou: { ...emptyAccount(), ...(parsed.accounts?.kugou ?? {}) },
          qq: { ...emptyAccount(), ...(parsed.accounts?.qq ?? {}) },
          spotify: { ...emptyAccount(), ...(parsed.accounts?.spotify ?? {}) },
        };
        return {
          primaryPlatform: primary,
          crossPlatformFallback: false,
          accounts,
        };
      }
    }
  } catch {
    /* ignore */
  }
  return fallback;
}

let authVaultSaveTimer: number | undefined;

/** 将四平台登录态、网易云 cookie 与酷狗 dfid 镜像写入桌面端独立保险箱（覆盖安装/换端口永不丢失） */
export function syncAuthVaultToDesktop() {
  if (typeof window === "undefined") return;
  const isDesk = Boolean((window as unknown as { __WALNUT_WINDOW__?: unknown }).__WALNUT_WINDOW__);
  if (!isDesk) return;
  if (authVaultSaveTimer !== undefined) window.clearTimeout(authVaultSaveTimer);
  authVaultSaveTimer = window.setTimeout(() => {
    authVaultSaveTimer = undefined;
    try {
      const payload = {
        multiAuth: localStorage.getItem(LS_MULTI_AUTH) || "",
        neteaseCookie: localStorage.getItem("cookie") || "",
        kugouDfid: localStorage.getItem(LS_KG_DFID) || "",
      };
      void fetch("/__desktop-auth/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }).catch(() => {});
    } catch {
      /* ignore */
    }
  }, 260);
}

/** 桌面端启动早期从 %APPDATA%\Aureel\auth-vault.json 无损恢复缺失的本地登录态 */
export async function hydrateAuthFromDesktopVault(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const isDesk = Boolean((window as unknown as { __WALNUT_WINDOW__?: unknown }).__WALNUT_WINDOW__);
  if (!isDesk) return false;
  try {
    const res = await fetch("/__desktop-auth/load", { cache: "no-store" });
    if (!res.ok) return false;
    const data = (await res.json()) as {
      ok?: boolean;
      vault?: { multiAuth?: string; neteaseCookie?: string; kugouDfid?: string } | null;
    };
    const vault = data?.vault;
    if (!vault) {
      // 首次从旧版升级：若当前 localStorage 已有登录态，立刻备份一份到保险箱
      if (localStorage.getItem(LS_MULTI_AUTH) || localStorage.getItem("cookie")) {
        syncAuthVaultToDesktop();
      }
      return false;
    }
    let restored = false;
    const curRaw = localStorage.getItem(LS_MULTI_AUTH);
    const hasConnectedInLs = (() => {
      if (!curRaw) return false;
      try {
        const parsed = JSON.parse(curRaw) as MultiAuthState;
        return PLATFORM_ORDER.some((p) => Boolean(parsed?.accounts?.[p]?.connected));
      } catch {
        return false;
      }
    })();
    if (!hasConnectedInLs && vault.multiAuth) {
      localStorage.setItem(LS_MULTI_AUTH, vault.multiAuth);
      restored = true;
    }
    if (!localStorage.getItem("cookie") && vault.neteaseCookie) {
      localStorage.setItem("cookie", vault.neteaseCookie);
      restored = true;
    }
    if (!localStorage.getItem(LS_KG_DFID) && vault.kugouDfid) {
      localStorage.setItem(LS_KG_DFID, vault.kugouDfid);
      cachedKgDfid = vault.kugouDfid;
      restored = true;
    }
    if (!restored && (curRaw || localStorage.getItem("cookie"))) {
      syncAuthVaultToDesktop();
    }
    return restored;
  } catch {
    return false;
  }
}

export function saveMultiAuth(state: MultiAuthState) {
  try {
    localStorage.setItem(LS_MULTI_AUTH, JSON.stringify(state));
  } catch {
    /* ignore */
  }
  syncAuthVaultToDesktop();
}

export function markPlatformSessionExpired(plat: MusicPlatform, expired: boolean) {
  const st = loadMultiAuth();
  const acc = st.accounts[plat];
  if (!acc.connected) return;
  if (Boolean(acc.sessionExpired) === expired) return;
  st.accounts[plat] = { ...acc, sessionExpired: expired };
  saveMultiAuth(st);
}

/* ============================================================================
 * 酷狗音乐客户端适配器（直连本机 /kg -> KuGouMusicApi 3012 端口）
 * ========================================================================== */

export interface KugouTrackItem {
  /** 前端唯一数字 ID（由 hash 派生稳定负整数，与网易云正整数 ID 零冲突） */
  id: number;
  hash: string;
  albumId: string;
  albumAudioId: string;
  fileid?: string;
  name: string;
  artist: string;
  album: string;
  cover?: string;
  duration: number;
  hasHires?: boolean;
  hasFlac?: boolean;
  has320?: boolean;
  has128?: boolean;
  qualitiesProbed?: boolean;
  qualitySizes?: Record<string, number>;
  isVipTrack?: boolean;
  fee?: number;
}

export interface KugouPlaylistItem {
  listid: string;
  globalCollectionId: string;
  name: string;
  count: number;
  cover?: string;
  source?: number;
  owned?: boolean;
  isLikedList?: boolean;
}

/** 将酷狗 32 位 hex hash 映射为稳定的负整数 ID，绝不与网易云正整数 songId 冲突 */
export function kugouHashToId(hash: string): number {
  const h = (hash || "").toUpperCase();
  let acc = 2166136261;
  for (let i = 0; i < h.length; i += 1) {
    acc ^= h.charCodeAt(i);
    acc = Math.imul(acc, 16777619);
  }
  return -((acc >>> 0) % 900000000 + 100000000);
}

const kugouTrackIndex = new Map<number, KugouTrackItem>();
const LS_ALT_TRACK_INDEX = "walnut_alt_track_index_v5";
const LS_ALT_TRACK_INDEX_LEGACY_V4 = "walnut_alt_track_index_v4";
const LS_ALT_TRACK_INDEX_LEGACY_V3 = "walnut_alt_track_index_v3";
const LS_ALT_TRACK_INDEX_LEGACY_V2 = "walnut_alt_track_index_v2";
const LS_ALT_TRACK_INDEX_LEGACY = "walnut_alt_track_index_v1";
let altTrackSaveTimer: number | undefined;
let altTrackHydrated = false;

function schedulePersistAltTrackIndex() {
  if (typeof localStorage === "undefined" || altTrackSaveTimer !== undefined) return;
  altTrackSaveTimer = window.setTimeout(() => {
    altTrackSaveTimer = undefined;
    try {
      const cap = 600;
      const trim = <T,>(m: Map<number, T>) => {
        const arr = [...m.values()];
        return arr.length > cap ? arr.slice(arr.length - cap) : arr;
      };
      localStorage.setItem(
        LS_ALT_TRACK_INDEX,
        JSON.stringify({
          kg: trim(kugouTrackIndex),
          qq: trim(qqTrackIndex),
          sp: trim(spotifyTrackIndex),
        }),
      );
    } catch {
      /* 存储配额不足时静默忽略 */
    }
  }, 450);
}

function hydrateAltTrackIndexOnce() {
  if (altTrackHydrated || typeof localStorage === "undefined") return;
  altTrackHydrated = true;
  const loadPayload = (raw: string | null, stripLegacyFee: boolean): boolean => {
    if (!raw) return false;
    try {
      const parsed = JSON.parse(raw) as {
        kg?: KugouTrackItem[];
        qq?: QqTrackItem[];
        sp?: SpotifyTrackItem[];
      };
      let loaded = false;
      if (Array.isArray(parsed?.kg)) {
        for (const item of parsed.kg) {
          if (item && typeof item.id === "number" && item.hash && !kugouTrackIndex.has(item.id)) {
            kugouTrackIndex.set(
              item.id,
              stripLegacyFee ? { ...item, fee: undefined, isVipTrack: undefined } : item,
            );
            loaded = true;
          }
        }
      }
      if (Array.isArray(parsed?.qq)) {
        for (const item of parsed.qq) {
          if (item && typeof item.id === "number" && item.songmid && !qqTrackIndex.has(item.id)) {
            qqTrackIndex.set(
              item.id,
              stripLegacyFee ? { ...item, fee: undefined } : item,
            );
            loaded = true;
          }
        }
      }
      if (Array.isArray(parsed?.sp)) {
        for (const item of parsed.sp) {
          if (item && typeof item.id === "number" && item.trackId && !spotifyTrackIndex.has(item.id)) {
            spotifyTrackIndex.set(item.id, item);
            loaded = true;
          }
        }
      }
      return loaded;
    } catch {
      return false;
    }
  };
  try {
    loadPayload(localStorage.getItem(LS_ALT_TRACK_INDEX), false);
    for (const legacyKey of [
      LS_ALT_TRACK_INDEX_LEGACY_V4,
      LS_ALT_TRACK_INDEX_LEGACY_V3,
      LS_ALT_TRACK_INDEX_LEGACY_V2,
      LS_ALT_TRACK_INDEX_LEGACY,
    ]) {
      const legacyRaw = localStorage.getItem(legacyKey);
      if (legacyRaw) {
        const migrated = loadPayload(legacyRaw, true);
        localStorage.removeItem(legacyKey);
        if (migrated) schedulePersistAltTrackIndex();
      }
    }
  } catch {
    /* ignore */
  }
}

export function registerKugouTrack(item: KugouTrackItem) {
  hydrateAltTrackIndexOnce();
  kugouTrackIndex.set(item.id, item);
  schedulePersistAltTrackIndex();
}

export function getKugouTrackById(id: number): KugouTrackItem | undefined {
  hydrateAltTrackIndexOnce();
  return kugouTrackIndex.get(id);
}

/** 运行时播放实测双向校准 VIP/付费/免费标记到跨平台曲目索引（支持 0=免费清除假标、1=VIP、4=付费专辑） */
export function updateAltTrackFeeRuntime(trackId: number, fee: number) {
  hydrateAltTrackIndexOnce();
  if (fee !== 0 && fee !== 1 && fee !== 4) return;
  const plat = platformOfTrackId(trackId);
  if (plat === "qq") {
    const cur = qqTrackIndex.get(trackId);
    if (cur && cur.fee !== fee) {
      qqTrackIndex.set(trackId, { ...cur, fee });
      schedulePersistAltTrackIndex();
    }
  } else if (plat === "kugou") {
    const cur = kugouTrackIndex.get(trackId);
    const nextVip = fee === 1 || fee === 4;
    if (cur && (cur.fee !== fee || Boolean(cur.isVipTrack) !== nextVip)) {
      kugouTrackIndex.set(trackId, { ...cur, fee, isVipTrack: nextVip });
      schedulePersistAltTrackIndex();
    }
  }
}

const LS_KG_DFID = "walnut_kugou_dfid_v1";
let cachedKgDfid: string | null = null;
let kgDfidInflight: Promise<string> | null = null;

async function ensureKugouDfid(): Promise<string> {
  if (cachedKgDfid) return cachedKgDfid;
  try {
    const saved = localStorage.getItem(LS_KG_DFID);
    if (saved) {
      cachedKgDfid = saved;
      return saved;
    }
  } catch {
    /* ignore */
  }
  if (kgDfidInflight) return kgDfidInflight;
  kgDfidInflight = (async () => {
    try {
      const res = await fetch("/kg/register/dev");
      if (!res.ok) return "";
      const j = (await res.json()) as { data?: { dfid?: string } };
      const dfid = j?.data?.dfid || "";
      if (dfid) {
        cachedKgDfid = dfid;
        try {
          localStorage.setItem(LS_KG_DFID, dfid);
        } catch {
          /* ignore */
        }
        syncAuthVaultToDesktop();
      }
      return dfid;
    } catch {
      return "";
    } finally {
      kgDfidInflight = null;
    }
  })();
  return kgDfidInflight;
}

function kugouCookieParam(dfid = ""): string {
  const st = loadMultiAuth();
  const acc = st.accounts.kugou;
  const parts: string[] = [];
  if (acc.connected) {
    const raw = (acc.cookie || "")
      .trim()
      .replace(/;\s+/g, ";")
      .replace(/^;+|;+$/g, "");
    if (raw) parts.push(raw);
    if (acc.token && !/(?:^|;)token=/.test(raw)) parts.push(`token=${acc.token}`);
    if (acc.uid && !/(?:^|;)userid=/.test(raw)) parts.push(`userid=${acc.uid}`);
  }
  const joined = parts.join(";");
  if (dfid && !/(?:^|;)dfid=/.test(joined)) {
    return joined ? `${joined};dfid=${dfid}` : `dfid=${dfid}`;
  }
  return joined;
}

export async function kgApi<T = any>(
  path: string,
  params: Record<string, string | number> = {},
  needDfid = false,
): Promise<T | null> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v) !== "") q.set(k, String(v));
  }
  const st = loadMultiAuth();
  const acc = st.accounts.kugou;
  if (needDfid && acc.connected) {
    if (acc.uid && !q.has("userid")) q.set("userid", acc.uid);
    if (acc.token && !q.has("token")) q.set("token", acc.token);
  }
  const dfid = needDfid ? await ensureKugouDfid() : cachedKgDfid || "";
  const ck = kugouCookieParam(dfid);
  if (ck && !q.has("cookie")) q.set("cookie", ck);
  const url = `/kg${path}${q.toString() ? `?${q.toString()}` : ""}`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(url, { credentials: "include" });
      // _kugou_api 所有业务错误（如 20010 过期 / 20003 已收藏 / 验证码错）均返回 HTTP 502 + JSON，必须解析其 body
      if (!res.ok && res.status !== 502) return null;
      const body = (await res.json()) as T & { code?: number; message?: string };
      // 本地内嵌酷狗服务偶发重启窗口（proxyToApi 返回 Embedded API unavailable）时自动退避重试一次
      if (attempt === 0 && res.status === 502 && body && body.code === 502 && body.message === "Embedded API unavailable") {
        await new Promise((r) => window.setTimeout(r, 750));
        continue;
      }
      return body;
    } catch {
      if (attempt === 0) {
        await new Promise((r) => window.setTimeout(r, 750));
        continue;
      }
      return null;
    }
  }
  return null;
}

export async function kugouQrStart(): Promise<{ key: string; qrimg: string } | null> {
  const keyRes = await kgApi<{ data?: { qrcode?: string; qrcode_img?: string }; qrcode?: string }>("/login/qr/key", {
    timestamp: Date.now(),
  });
  const key = keyRes?.data?.qrcode || keyRes?.qrcode || "";
  if (!key) return null;
  let qrimg = keyRes?.data?.qrcode_img || "";
  if (!qrimg) {
    const imgRes = await kgApi<{ data?: { base64?: string; url?: string } }>("/login/qr/create", {
      key,
      qrimg: "true",
      timestamp: Date.now(),
    });
    qrimg = imgRes?.data?.base64 || "";
  }
  if (!qrimg) return null;
  return { key, qrimg };
}

export type KugouQrStatus =
  | { state: "waiting" }
  | { state: "scanned"; nickname?: string; pic?: string }
  | { state: "expired" }
  | { state: "success"; token: string; userid: string; nickname: string; avatarUrl: string; cookie: string };

export async function kugouQrCheck(key: string): Promise<KugouQrStatus> {
  const res = await kgApi<{
    data?: {
      status?: number;
      token?: string;
      userid?: string | number;
      nickname?: string;
      pic?: string;
    };
    cookie?: string;
  }>("/login/qr/check", { key, timestamp: Date.now() });
  const d = res?.data;
  if (!d) return { state: "waiting" };
  if (d.status === 0) return { state: "expired" };
  if (d.status === 2) return { state: "scanned", nickname: d.nickname, pic: d.pic };
  if (d.status === 4 && d.token && d.userid) {
    const uid = String(d.userid);
    const cookie = (res?.cookie || `token=${d.token};userid=${uid}`).replace(/;\s+/g, ";");
    return {
      state: "success",
      token: d.token,
      userid: uid,
      nickname: d.nickname || `酷狗用户 ${uid.slice(-4)}`,
      avatarUrl: (d.pic || "").replace(/\{size\}/gi, "240").replace(/^http:\/\//i, "https://"),
      cookie,
    };
  }
  return { state: "waiting" };
}

export async function kugouSendCaptcha(mobile: string): Promise<{ ok: boolean; msg?: string }> {
  const res = await kgApi<{ status?: number; error_msg?: string; data?: unknown }>("/captcha/sent", {
    mobile,
    timestamp: Date.now(),
  });
  if (res && res.status === 1) return { ok: true };
  return { ok: false, msg: res?.error_msg || "验证码发送失败，请稍后重试" };
}

export async function kugouLoginCellphone(
  mobile: string,
  code: string,
): Promise<{ ok: boolean; account?: PlatformAccount; msg?: string }> {
  const res = await kgApi<{
    status?: number;
    error_msg?: string;
    data?: { token?: string; userid?: string | number; nickname?: string; pic?: string; is_vip?: number };
    cookie?: string;
  }>("/login/cellphone", { mobile, code, timestamp: Date.now() });
  const d = res?.data;
  if (res?.status === 1 && d?.token && d?.userid) {
    const uid = String(d.userid);
    return {
      ok: true,
      account: {
        connected: true,
        uid,
        token: d.token,
        cookie: (res.cookie || `token=${d.token};userid=${uid}`).replace(/;\s+/g, ";"),
        nickname: d.nickname || `酷狗用户 ${uid.slice(-4)}`,
        avatarUrl: (d.pic || "").replace(/\{size\}/gi, "240").replace(/^http:\/\//i, "https://"),
        tierLabel: d.is_vip ? "酷狗 VIP" : "酷狗账号",
        updatedAt: Date.now(),
      },
    };
  }
  return { ok: false, msg: res?.error_msg || "验证码错误或已过期" };
}

export function normalizeKugouCover(raw?: string): string | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  let s = raw.trim();
  if (!s) return undefined;
  // 过滤酷狗内置系统歌单的无意义占位图路径
  if (/\/soft\/collection\/default\b|default_cover|no_pic/i.test(s)) return undefined;
  if (s.startsWith("//")) {
    s = `https:${s}`;
  } else if (!/^https?:\/\//i.test(s)) {
    if (/^stdmusic\//i.test(s)) {
      const rest = s.replace(/^stdmusic\//i, "");
      s = /^(\{size\}|\d{2,4})\//i.test(rest)
        ? `https://imgessl.kugou.com/stdmusic/${rest}`
        : `https://imgessl.kugou.com/stdmusic/400/${rest}`;
    } else if (/^custom\//i.test(s)) {
      s = `https://c1.kgimg.com/${s}`;
    } else {
      return undefined;
    }
  }
  s = s.replace(/\{size\}/gi, "400");
  // 统一升级酷狗官方 SSL 图床域名，规避 https://imge.kugou.com 偶发加载失败
  s = s.replace(/^https?:\/\/imge\.kugou\.com\//i, "https://imgessl.kugou.com/");
  return s.replace(/^http:\/\//i, "https://");
}

export function mapRawKugouSong(raw: any): KugouTrackItem | null {
  const hash = String(
    raw?.hash ||
      raw?.Hash ||
      raw?.FileHash ||
      raw?.deprecated?.hash ||
      raw?.audio_info?.hash ||
      raw?.HQFileHash ||
      raw?.SQFileHash ||
      "",
  ).trim();
  if (!hash) return null;
  let name = String(raw?.songname || raw?.SongName || raw?.ori_audio_name || raw?.name || raw?.filename || "").trim();
  let artist = String(raw?.singername || raw?.SingerName || raw?.author_name || "").trim();
  if (!artist && name.includes(" - ")) {
    const parts = name.split(" - ");
    artist = parts[0].trim();
    name = parts.slice(1).join(" - ").trim();
  }
  if (!name) return null;
  const album = String(
    raw?.album_name || raw?.AlbumName || raw?.album_info?.album_name || raw?.remark || "酷狗曲库",
  ).trim();
  const durRaw = Number(
    raw?.duration ||
      raw?.Duration ||
      raw?.audio_info?.duration ||
      raw?.deprecated?.duration ||
      raw?.timelength ||
      raw?.timelen ||
      raw?.time_length ||
      0,
  );
  const duration = durRaw > 1200 ? durRaw / 1000 : durRaw;
  const cover = normalizeKugouCover(
    raw?.sizable_cover || raw?.trans_param?.union_cover || raw?.Image || raw?.img || raw?.cover,
  );
  const rawFileId = raw?.fileid ?? raw?.FileID ?? raw?.file_id;
  const hiresSize = Number(raw?.filesize_high || raw?.audio_info?.filesize_high || 0);
  const flacSize = Number(raw?.filesize_flac || raw?.audio_info?.filesize_flac || raw?.sqfilesize || 0);
  const hqSize = Number(raw?.filesize_320 || raw?.audio_info?.filesize_320 || raw?.hqfilesize || 0);
  const stdSize = Number(raw?.filesize || raw?.filesize_128 || raw?.audio_info?.filesize || raw?.FileSize || 0);
  const hasHires = Boolean(raw?.hash_high || raw?.audio_info?.hash_high || hiresSize > 0);
  const hasFlac = Boolean(raw?.SQFileHash || raw?.sq_hash || raw?.hash_flac || raw?.audio_info?.hash_flac || flacSize > 0);
  const has320 = Boolean(raw?.HQFileHash || raw?.hq_hash || raw?.hash_320 || raw?.audio_info?.hash_320 || hqSize > 0 || hasFlac);
  const hasRawQualityFields =
    hasHires ||
    hasFlac ||
    has320 ||
    stdSize > 0 ||
    raw?.audio_info !== undefined ||
    raw?.SQFileHash !== undefined ||
    raw?.HQFileHash !== undefined ||
    raw?.sqfilesize !== undefined ||
    raw?.hqfilesize !== undefined;
  // 严格按酷狗主档位权限判定 VIP（同时兼容搜索大驼峰 Privilege/PayType 与歌单小写 privilege/pay_type）：
  // 1) 严禁使用 trans_param.pay_block_tpl===1（全站 100% 歌曲含免费歌均带该 UI 模板字段，会导致全站假 VIP）；
  // 2) 严禁用 pay_type_320 / fail_process_320 兜底（128k 免费、仅 320k 需 VIP 的曲目不属于全曲 VIP）。
  const rawPriv = raw?.Privilege ?? raw?.privilege ?? raw?.privilege2;
  const rawPayType = raw?.PayType ?? raw?.pay_type;
  const rawFailProc = raw?.FailProcess ?? raw?.fail_process;
  const hasExplicitAuthFields =
    rawPriv !== undefined ||
    rawPayType !== undefined ||
    rawFailProc !== undefined ||
    raw?.trans_param?.musicpack_advance !== undefined ||
    raw?.is_vip !== undefined;
  const priv = Number(rawPriv ?? 0);
  const payType = Number(rawPayType ?? 0);
  const failProc = Number(rawFailProc ?? 0);
  const pkgPrice = Number(raw?.PkgPrice ?? raw?.pkg_price ?? raw?.price ?? 0);
  const musicpackAdv = Number(raw?.trans_param?.musicpack_advance ?? 0);
  const isPaidAlbum = pkgPrice > 0 && priv === 10 && payType === 3 && musicpackAdv === 0;
  // 酷狗实测规律：Privilege === 8 仅表示下载/高品收费，128k 可免费完整播完；真正受限的是 Privilege >= 10
  const isVip =
    priv >= 10 ||
    Number(raw?.is_vip ?? 0) === 1 ||
    (musicpackAdv === 1 && (rawPriv === undefined || priv >= 10));
  const id = kugouHashToId(hash);
  const prev = getKugouTrackById(id);
  const qualitySizes: Record<string, number> = {};
  if (hiresSize > 0) qualitySizes.hires = hiresSize;
  if (flacSize > 0) qualitySizes.flac = flacSize;
  if (hqSize > 0) qualitySizes.high = hqSize;
  if (stdSize > 0) qualitySizes["128"] = stdSize;
  const item: KugouTrackItem = {
    id,
    hash,
    albumId: String(raw?.album_id || raw?.AlbumID || prev?.albumId || ""),
    albumAudioId: String(raw?.album_audio_id || raw?.mixsongid || prev?.albumAudioId || ""),
    fileid: rawFileId !== undefined && rawFileId !== null && String(rawFileId) !== "" ? String(rawFileId) : prev?.fileid,
    name,
    artist: artist || "未知歌手",
    album,
    cover: cover || prev?.cover,
    duration: Number.isFinite(duration) && duration > 0 ? duration : prev?.duration ?? 0,
    ...(prev?.qualitiesProbed
      ? {
          qualitiesProbed: true,
          hasHires: prev.hasHires,
          hasFlac: prev.hasFlac,
          has320: prev.has320,
          has128: prev.has128,
          qualitySizes: prev.qualitySizes,
        }
      : hasRawQualityFields
        ? {
            hasHires,
            hasFlac,
            has320,
            has128: true,
            ...(Object.keys(qualitySizes).length ? { qualitySizes } : {}),
          }
        : {}),
    ...(isPaidAlbum
      ? { isVipTrack: true, fee: 4 }
      : isVip
        ? { isVipTrack: true, fee: 1 }
        : hasExplicitAuthFields
          ? { isVipTrack: false, fee: 0 }
          : prev?.fee !== undefined
            ? { isVipTrack: prev.isVipTrack, fee: prev.fee }
            : {}),
  };
  registerKugouTrack(item);
  return item;
}

/** 酷狗「我喜欢」歌单引用缓存 + 专属 HASH→fileid 行号映射（对齐 Folia 防误删设计） */
let kugouLikedRefCache: { uid: string; listid: string; globalCollectionId: string } | null = null;
const kugouLikedRowIds = new Map<string, string>();

let kugouUserAuthCache: { uid: string; auth: string; at: number } | null = null;
let kugouUserAuthInflight: Promise<string> | null = null;

export function clearKugouLikedCaches() {
  kugouLikedRefCache = null;
  kugouLikedRowIds.clear();
  kugouUserAuthCache = null;
  kugouUserAuthInflight = null;
}

/** 酷狗概念版免费听前置鉴权（/user/verify 换取用户级 auth="xxx:xxx"，按 uid 缓存 10 分钟） */
export async function ensureKugouUserAuth(force = false): Promise<string> {
  const acc = loadMultiAuth().accounts.kugou;
  if (!acc.connected || !acc.uid || !acc.token) {
    kugouUserAuthCache = null;
    return "";
  }
  const uid = String(acc.uid);
  if (!force && kugouUserAuthCache && kugouUserAuthCache.uid === uid && Date.now() - kugouUserAuthCache.at < 10 * 60_000) {
    return kugouUserAuthCache.auth;
  }
  if (!force && kugouUserAuthInflight) return kugouUserAuthInflight;
  kugouUserAuthInflight = (async () => {
    try {
      const res = await kgApi<{ status?: number; data?: { valid?: number; auth?: string } }>(
        "/user/verify",
        { timestamp: Date.now() },
        true,
      );
      const auth = String(res?.data?.auth || "").trim();
      if (auth) {
        kugouUserAuthCache = { uid, auth, at: Date.now() };
        return auth;
      }
      return "";
    } catch {
      return "";
    } finally {
      kugouUserAuthInflight = null;
    }
  })();
  return kugouUserAuthInflight;
}

export async function kugouFetchRecommend(): Promise<KugouTrackItem[]> {
  const st = loadMultiAuth();
  if (st.accounts.kugou.connected) {
    const rec = await kgApi<{ data?: { song_list?: any[] } }>("/everyday/recommend", {}, true);
    const list = rec?.data?.song_list;
    if (Array.isArray(list) && list.length) {
      return list.map(mapRawKugouSong).filter((x): x is KugouTrackItem => Boolean(x));
    }
  }
  const rank = await kgApi<{ data?: { songlist?: any[]; info?: any[] } }>("/rank/audio", {
    rankid: 8888,
    pagesize: 30,
  });
  const topList = rank?.data?.songlist || rank?.data?.info || [];
  if (Array.isArray(topList) && topList.length) {
    return topList.slice(0, 30).map(mapRawKugouSong).filter((x): x is KugouTrackItem => Boolean(x));
  }
  return [];
}

export async function kugouFetchPersonalFm(): Promise<KugouTrackItem[]> {
  const res = await kgApi<{ data?: any[] | { song_list?: any[]; list?: any[] } }>(
    "/personal/fm",
    { timestamp: Date.now() },
    true,
  );
  const rawList = Array.isArray(res?.data) ? res.data : res?.data?.song_list || res?.data?.list || [];
  const mapped = rawList.map(mapRawKugouSong).filter((x): x is KugouTrackItem => Boolean(x));
  return mapped.length ? mapped : kugouFetchRecommend();
}

const PLAYLIST_COVER_CACHE_KEY = "aureel-pl-cover-cache-v1";
let playlistCoverCacheMem: Record<string, string> | null = null;

function loadPlaylistCoverCache(): Record<string, string> {
  if (playlistCoverCacheMem) return playlistCoverCacheMem;
  try {
    const raw = localStorage.getItem(PLAYLIST_COVER_CACHE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, string>) : {};
    playlistCoverCacheMem = parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    playlistCoverCacheMem = {};
  }
  return playlistCoverCacheMem;
}

export function getCachedPlaylistCover(platform: MusicPlatform, key: string): string | undefined {
  if (!key) return undefined;
  return loadPlaylistCoverCache()[`${platform}:${key}`] || undefined;
}

export function saveCachedPlaylistCover(platform: MusicPlatform, key: string, cover?: string): void {
  if (!key || !cover) return;
  const map = loadPlaylistCoverCache();
  const cacheKey = `${platform}:${key}`;
  if (map[cacheKey] === cover) return;
  map[cacheKey] = cover;
  try {
    const entries = Object.entries(map);
    const trimmed = entries.length > 240 ? Object.fromEntries(entries.slice(-240)) : map;
    playlistCoverCacheMem = trimmed;
    localStorage.setItem(PLAYLIST_COVER_CACHE_KEY, JSON.stringify(trimmed));
  } catch {
    /* ignore */
  }
}

export async function kugouFetchUserPlaylists(): Promise<KugouPlaylistItem[]> {
  const res = await kgApi<{ data?: { info?: any[] } }>(
    "/user/playlist",
    { page: 1, pagesize: 50, timestamp: Date.now() },
    true,
  );
  const info = res?.data?.info;
  if (!Array.isArray(info)) return [];
  return info
    .filter((p) => p && (p.listid || p.global_collection_id) && Number(p.source) !== 2)
    .map((p) => {
      const listid = String(p.listid ?? p.list_id ?? "");
      const globalCollectionId = String(p.global_collection_id ?? "");
      const cacheKey = listid || globalCollectionId;
      const directCover = normalizeKugouCover(
        p.pic || p.img || p.imgurl || p.union_cover || p.cover || p.list_create_pic,
      );
      if (directCover && cacheKey) saveCachedPlaylistCover("kugou", cacheKey, directCover);
      const name = String(p.name || p.listname || "酷狗歌单");
      const srcNum = typeof p.source === "number" ? p.source : Number(p.source || 0) || undefined;
      const isLikedList = listid === "2" || /^(我喜欢|我喜欢的音乐|默认收藏)$/.test(name.trim());
      // 酷狗 source: 1=自建 / 2=收藏他人（前面已过滤 source===2），且有 listid 才可编辑
      const owned = Boolean(listid) && srcNum !== 2;
      return {
        listid,
        globalCollectionId,
        name,
        count: Number(p.count || 0),
        cover: directCover || (cacheKey ? getCachedPlaylistCover("kugou", cacheKey) : undefined),
        source: srcNum,
        owned,
        isLikedList,
      };
    });
}

export async function kugouFindLikedPlaylist(forceRefresh = false): Promise<{ listid: string; globalCollectionId: string } | null> {
  const acc = loadMultiAuth().accounts.kugou;
  if (!acc.connected) return null;
  const uid = String(acc.uid || "");
  if (!forceRefresh && kugouLikedRefCache && kugouLikedRefCache.uid === uid) {
    return { listid: kugouLikedRefCache.listid, globalCollectionId: kugouLikedRefCache.globalCollectionId };
  }
  const pls = await kugouFetchUserPlaylists();
  const fav =
    pls.find((p) => p.listid === "2") ||
    pls.find((p) => /^(我喜欢|我喜欢的音乐|默认收藏)$/.test(p.name.trim())) ||
    pls.find((p) => /我喜欢|默认收藏/.test(p.name)) ||
    null;
  if (!fav?.listid && !fav?.globalCollectionId) return null;
  kugouLikedRefCache = { uid, listid: fav.listid, globalCollectionId: fav.globalCollectionId };
  return { listid: fav.listid, globalCollectionId: fav.globalCollectionId };
}

export interface AltQualityOption {
  key: string;
  label: string;
  hint: string;
  vip?: "VIP" | "SVIP" | "Premium";
}

export interface AltQualityMenuEntry extends AltQualityOption {
  locked: boolean;
  lockReason?: string;
  active: boolean;
  isHighestPlayable?: boolean;
}

export const ALT_PLATFORM_QUALITIES: Record<Exclude<MusicPlatform, "netease">, readonly AltQualityOption[]> = {
  kugou: [
    { key: "hires", label: "Hi-Res", hint: "24bit", vip: "VIP" },
    { key: "flac", label: "无损", hint: "FLAC", vip: "VIP" },
    { key: "high", label: "极高", hint: "320k", vip: "VIP" },
    { key: "128", label: "标准", hint: "128k" },
  ],
  qq: [
    { key: "master", label: "臻品母带", hint: "Master", vip: "SVIP" },
    { key: "hires", label: "Hi-Res", hint: "24bit", vip: "SVIP" },
    { key: "flac", label: "无损", hint: "FLAC", vip: "VIP" },
    { key: "320", label: "极高", hint: "320k", vip: "VIP" },
    { key: "128", label: "标准", hint: "128k" },
    { key: "m4a", label: "流畅", hint: "M4A" },
  ],
  spotify: [
    { key: "very_high", label: "极高", hint: "320k OGG", vip: "Premium" },
    { key: "high", label: "高品", hint: "160k OGG", vip: "Premium" },
    { key: "normal", label: "标准", hint: "96k OGG", vip: "Premium" },
  ],
};

export type AltAccountTier = "svip" | "vip" | "premium" | "none";

const altTierCache: Partial<Record<Exclude<MusicPlatform, "netease">, { tier: AltAccountTier; at: number }>> = {};

function clearLockedAltQualityPref(plat: Exclude<MusicPlatform, "netease">, tier: AltAccountTier) {
  const saved = getAltPlatformQuality(plat);
  if (!saved) return;
  const opt = ALT_PLATFORM_QUALITIES[plat].find((o) => o.key === saved);
  if (!opt?.vip) return;
  const allowed =
    plat === "spotify"
      ? tier === "premium"
      : opt.vip === "SVIP"
        ? tier === "svip"
        : tier === "vip" || tier === "svip";
  if (!allowed) {
    try {
      localStorage.removeItem(`${ALT_QUALITY_LS_PREFIX}${plat}`);
    } catch {
      /* ignore */
    }
  }
}

export function clearAltAccountTierCache(plat?: Exclude<MusicPlatform, "netease">) {
  if (plat) {
    delete altTierCache[plat];
    clearLockedAltQualityPref(plat, "none");
    return;
  }
  delete altTierCache.kugou;
  delete altTierCache.qq;
  delete altTierCache.spotify;
}

export function hasCheckedAltAccountTier(plat: Exclude<MusicPlatform, "netease">): boolean {
  if (plat === "spotify") {
    const acc = loadMultiAuth().accounts.spotify;
    return acc.connected && typeof acc.premium === "boolean";
  }
  return Boolean(altTierCache[plat]);
}

export function getCachedAltAccountTier(plat: Exclude<MusicPlatform, "netease">): AltAccountTier {
  if (plat === "spotify") {
    const acc = loadMultiAuth().accounts.spotify;
    return acc.connected && acc.premium ? "premium" : "none";
  }
  // Fail-Closed：本次会话尚未收到后端实测会员等级前，绝不盲信持久化里的旧 tierLabel 预解锁 VIP 音质
  const hit = altTierCache[plat];
  return hit ? hit.tier : "none";
}

/** 运行时实测确认当前账号无会员权限（如仅拿到试听流或被降级到 128k），立即降权并清洗本地缓存 */
export function demoteAltAccountTier(plat: "kugou" | "qq"): boolean {
  const prev = altTierCache[plat]?.tier;
  const label = loadMultiAuth().accounts[plat]?.tierLabel || "";
  const hadVipLabel = /vip|绿钻|会员|超级|黑钻/i.test(label);
  altTierCache[plat] = { tier: "none", at: Date.now() };
  syncAltTierLabel(plat, "none");
  clearLockedAltQualityPref(plat, "none");
  return (prev !== undefined && prev !== "none") || hadVipLabel;
}

/** 运行时播放实测双向校准 Spotify 账号 Premium 状态（成功出流即扶正 Premium，明确 subscription-required 即回正 Free） */
export function syncSpotifyAccountPremiumRuntime(isPremium: boolean): boolean {
  const st = loadMultiAuth();
  const acc = st.accounts.spotify;
  if (!acc.connected) return false;
  const nextLabel = isPremium ? "Spotify Premium" : "Spotify Free";
  const changed = acc.premium !== isPremium || acc.tierLabel !== nextLabel;
  if (!changed) return false;
  st.accounts.spotify = {
    ...acc,
    premium: isPremium,
    tierLabel: nextLabel,
  };
  saveMultiAuth(st);
  if (!isPremium) clearLockedAltQualityPref("spotify", "none");
  return true;
}

function parseEpochSeconds(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v) && v > 0) {
    return v > 1e11 ? Math.floor(v / 1000) : Math.floor(v);
  }
  if (typeof v === "string" && v.trim()) {
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) return n > 1e11 ? Math.floor(n / 1000) : Math.floor(n);
    const ts = Date.parse(v.replace(/-/g, "/"));
    if (Number.isFinite(ts) && ts > 0) return Math.floor(ts / 1000);
  }
  return 0;
}

function syncAltTierLabel(plat: "kugou" | "qq", tier: AltAccountTier) {
  const st = loadMultiAuth();
  const acc = st.accounts[plat];
  if (!acc.connected) return;
  const nextLabel =
    plat === "kugou"
      ? tier === "vip" || tier === "svip"
        ? "酷狗 VIP"
        : "酷狗账号"
      : tier === "svip"
        ? "QQ 音乐 SVIP"
        : tier === "vip"
          ? "QQ 绿钻 VIP"
          : "QQ 音乐账号";
  if (acc.tierLabel !== nextLabel) {
    st.accounts[plat] = { ...acc, tierLabel: nextLabel };
    saveMultiAuth(st);
  }
}

export async function detectAltAccountTier(plat: Exclude<MusicPlatform, "netease">, force = false): Promise<AltAccountTier> {
  if (plat === "spotify") {
    const t = getCachedAltAccountTier("spotify");
    clearLockedAltQualityPref("spotify", t);
    return t;
  }
  const hit = altTierCache[plat];
  if (!force && hit && Date.now() - hit.at < 10 * 60_000) return hit.tier;

  if (plat === "kugou") {
    const acc = loadMultiAuth().accounts.kugou;
    if (!acc.connected) {
      altTierCache.kugou = { tier: "none", at: Date.now() };
      clearLockedAltQualityPref("kugou", "none");
      return "none";
    }
    const res = await kgApi<{
      data?: {
        is_vip?: number;
        vip_type?: number;
        m_type?: number;
        vip_end_time?: string | number;
        m_end_time?: string | number;
        busi_vip?: Array<{ is_vip?: number; vip_type?: number; product_type?: string; vip_end_time?: string | number; end_time?: string | number }>;
      };
    }>("/user/vip/detail", { timestamp: Date.now() }, true);
    const d = res?.data;
    const nowSec = Math.floor(Date.now() / 1000);
    const mainEnd = Math.max(
      parseEpochSeconds(d?.vip_end_time),
      parseEpochSeconds(d?.m_end_time),
    );
    // 严格到期校验：必须有明确的未来到期时间，绝不把已过期（end<=now 或 0）的历史 vip_type 判为有效 VIP
    const mainActive =
      mainEnd > nowSec &&
      (Number(d?.is_vip || 0) === 1 || Number(d?.vip_type || 0) > 0 || Number(d?.m_type || 0) > 0);
    const busiActive = Boolean(
      Array.isArray(d?.busi_vip) &&
        d.busi_vip.some((b) => {
          if (Number(b?.is_vip || 0) !== 1 && Number(b?.vip_type || 0) <= 0) return false;
          const bEnd = parseEpochSeconds(b?.vip_end_time ?? b?.end_time);
          return bEnd > nowSec;
        }),
    );
    let tier: AltAccountTier = mainActive || busiActive ? "vip" : "none";
    if (tier === "none") {
      // 标准版酷狗会员有时仅出现在 /user/detail（get_my_info）而非 concept 通道：同样要求 is_vip===1 且未过期
      const detail = await kgApi<{
        data?: {
          is_vip?: number;
          vip_type?: number;
          m_type?: number;
          vip_end_time?: string | number;
          m_end_time?: string | number;
        };
      }>(
        "/user/detail",
        { timestamp: Date.now() },
        true,
      ).catch(() => null);
      const u = detail?.data;
      const detailEnd = Math.max(
        parseEpochSeconds(u?.vip_end_time),
        parseEpochSeconds(u?.m_end_time),
      );
      if (Number(u?.is_vip || 0) === 1 && (detailEnd > nowSec || (detailEnd === 0 && !u?.vip_end_time && !u?.m_end_time))) {
        tier = "vip";
      }
    }
    altTierCache.kugou = { tier, at: Date.now() };
    syncAltTierLabel("kugou", tier);
    clearLockedAltQualityPref("kugou", tier);
    return tier;
  }

  // QQ 音乐绿钻/超级会员精准探测：走后端 /user/vip 严格过滤灰态占位图标，绝不误判普通用户为 VIP
  const uin = qqUinFromAuth();
  if (!uin) {
    altTierCache.qq = { tier: "none", at: Date.now() };
    clearLockedAltQualityPref("qq", "none");
    return "none";
  }
  const res = await qqApi<{
    result?: number;
    data?: { tier?: string; isVip?: boolean; isSvip?: boolean; avatarUrl?: string };
  }>("/user/vip", {
    id: uin,
  });
  let tier: AltAccountTier = "none";
  if (res?.result === 100 && res.data) {
    if (res.data.tier === "svip" || res.data.isSvip === true) tier = "svip";
    else if (res.data.tier === "vip" || res.data.isVip === true) tier = "vip";
    const remoteAvatar = typeof res.data.avatarUrl === "string" ? res.data.avatarUrl.trim().replace(/^http:\/\//i, "https://") : "";
    if (remoteAvatar) {
      const curAuth = loadMultiAuth();
      if (curAuth.accounts.qq.connected && curAuth.accounts.qq.avatarUrl !== remoteAvatar) {
        curAuth.accounts.qq = { ...curAuth.accounts.qq, avatarUrl: remoteAvatar };
        saveMultiAuth(curAuth);
      }
    }
  }
  altTierCache.qq = { tier, at: Date.now() };
  syncAltTierLabel("qq", tier);
  clearLockedAltQualityPref("qq", tier);
  return tier;
}

const ALT_QUALITY_LS_PREFIX = "aureel-alt-quality:";

/** 读取用户手动选定的非网易云音质；未手动指定时返回 null（底层默认策略：自动选当前账号支持的最高音质） */
export function getAltPlatformQuality(plat: Exclude<MusicPlatform, "netease">): string | null {
  const opts = ALT_PLATFORM_QUALITIES[plat];
  try {
    const saved = localStorage.getItem(`${ALT_QUALITY_LS_PREFIX}${plat}`);
    if (saved && saved !== "auto" && opts.some((o) => o.key === saved)) return saved;
  } catch {
    /* ignore */
  }
  return null;
}

export function setAltPlatformQuality(plat: Exclude<MusicPlatform, "netease">, key: string): AltQualityOption {
  const opts = ALT_PLATFORM_QUALITIES[plat];
  const chosen = opts.find((o) => o.key === key) ?? opts[opts.length - 1];
  try {
    localStorage.setItem(`${ALT_QUALITY_LS_PREFIX}${plat}`, chosen.key);
  } catch {
    /* ignore */
  }
  return chosen;
}

/** 切回「自动 · 最高可用」模式（每首歌自动选当前账号允许的最高支持音质） */
export function clearAltPlatformQuality(plat: Exclude<MusicPlatform, "netease">): void {
  try {
    localStorage.removeItem(`${ALT_QUALITY_LS_PREFIX}${plat}`);
  } catch {
    /* ignore */
  }
}

function formatQualityBytes(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)}G`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)}M`;
  return `${Math.max(1, Math.round(bytes / 1024))}K`;
}

/** 检查指定非网易云单曲是否已取得真实可用音质元数据 */
export function isAltTrackQualityProbed(
  plat: Exclude<MusicPlatform, "netease">,
  trackId: number | null,
): boolean {
  if (plat === "spotify") return true;
  if (!trackId) return false;
  if (plat === "qq") {
    return Boolean(getQqTrackById(trackId)?.qualitiesProbed);
  }
  return Boolean(getKugouTrackById(trackId)?.qualitiesProbed);
}

/** 计算指定平台某首歌曲的真实音质菜单（只显示该曲真实存在的档位，账号不支持的 VIP/SVIP/Premium 保留显示并置灰锁死） */
export function getAltTrackQualityMenu(
  plat: Exclude<MusicPlatform, "netease">,
  trackId: number | null,
): {
  entries: AltQualityMenuEntry[];
  highestPlayable: AltQualityOption | null;
  activeKey: string | null;
  manualKey: string | null;
  isAuto: boolean;
  downgradedFromManual: boolean;
  probed: boolean;
} {
  const tier = getCachedAltAccountTier(plat);
  const manualKey = getAltPlatformQuality(plat);
  const baseOpts = ALT_PLATFORM_QUALITIES[plat];

  let supported: AltQualityOption[] = [...baseOpts];
  let sizes: Record<string, number> | undefined;
  let probed = plat === "spotify";

  if (plat === "kugou" && trackId) {
    const item = getKugouTrackById(trackId);
    const hasMeta = Boolean(
      item && (item.qualitiesProbed || item.hasHires !== undefined || item.hasFlac !== undefined || item.has320 !== undefined),
    );
    probed = Boolean(item?.qualitiesProbed);
    sizes = item?.qualitySizes;
    if (hasMeta && item) {
      const filtered = baseOpts.filter((o) => {
        if (o.key === "hires") return Boolean(item.hasHires);
        if (o.key === "flac") return Boolean(item.hasFlac);
        if (o.key === "high") return Boolean(item.has320);
        if (o.key === "128") return item.has128 !== false;
        return true;
      });
      supported = filtered.length ? filtered : [baseOpts[baseOpts.length - 1]];
    }
  } else if (plat === "qq" && trackId) {
    const item = getQqTrackById(trackId);
    const hasMeta = Boolean(
      item &&
        (item.qualitiesProbed ||
          item.hasMaster !== undefined ||
          item.hasHires !== undefined ||
          item.hasFlac !== undefined ||
          item.has320 !== undefined ||
          item.has128 !== undefined ||
          item.hasM4a !== undefined),
    );
    probed = Boolean(item?.qualitiesProbed);
    sizes = item?.qualitySizes;
    if (hasMeta && item) {
      const filtered = baseOpts.filter((o) => {
        if (o.key === "master") return Boolean(item.hasMaster);
        if (o.key === "hires") return Boolean(item.hasHires);
        if (o.key === "flac") return Boolean(item.hasFlac);
        if (o.key === "320") return Boolean(item.has320);
        if (o.key === "128") return item.has128 !== false;
        if (o.key === "m4a") return item.hasM4a !== false;
        return true;
      });
      supported = filtered.length ? filtered : baseOpts.filter((o) => o.key === "128" || o.key === "m4a");
    }
  }

  const isLocked = (o: AltQualityOption): { locked: boolean; reason?: string } => {
    if (!o.vip) return { locked: false };
    if (plat === "spotify") {
      return tier === "premium"
        ? { locked: false }
        : { locked: true, reason: "直连播放需要 Spotify Premium 会员" };
    }
    if (plat === "kugou") {
      return tier === "vip" || tier === "svip"
        ? { locked: false }
        : { locked: true, reason: "需要酷狗音乐 VIP 会员" };
    }
    if (o.vip === "SVIP") {
      return tier === "svip"
        ? { locked: false }
        : { locked: true, reason: "需要 QQ 音乐超级会员（SVIP）" };
    }
    return tier === "vip" || tier === "svip"
      ? { locked: false }
      : { locked: true, reason: "需要 QQ 音乐绿钻 VIP 会员" };
  };

  const withLock = supported.map((o) => {
    const lock = isLocked(o);
    const szText = formatQualityBytes(sizes?.[o.key]);
    const hint = szText ? `${o.hint} · ${szText}` : o.hint;
    return { ...o, hint, locked: lock.locked, lockReason: lock.reason };
  });
  const highestPlayable = withLock.find((o) => !o.locked) ?? null;
  let chosenEntry: (typeof withLock)[number] | null = null;
  if (manualKey) {
    const manualRank = baseOpts.findIndex((o) => o.key === manualKey);
    if (manualRank >= 0) {
      // 优先精确命中用户偏好档；若本曲无该档，严格向下阶梯取最接近的低档（绝不反向升级、绝不改写 localStorage）
      chosenEntry =
        withLock.find((o) => {
          if (o.locked) return false;
          const rank = baseOpts.findIndex((b) => b.key === o.key);
          return rank >= manualRank;
        }) ?? highestPlayable;
    }
  }
  if (!chosenEntry) chosenEntry = highestPlayable;
  const activeKey = chosenEntry?.key ?? null;

  const entries: AltQualityMenuEntry[] = withLock.map((o) => ({
    ...o,
    active: Boolean(activeKey && o.key === activeKey),
    isHighestPlayable: Boolean(highestPlayable && o.key === highestPlayable.key),
  }));
  return {
    entries,
    highestPlayable,
    activeKey,
    manualKey,
    isAuto: manualKey === null,
    downgradedFromManual: Boolean(manualKey && activeKey && activeKey !== manualKey),
    probed,
  };
}

/** 后台静默预热酷狗「我喜欢」歌单 ID 与行号映射，确保点击喜欢/取消喜欢零串行延迟 */
export function prewarmKugouLikedMeta(): void {
  if (!loadMultiAuth().accounts.kugou.connected) return;
  void kugouFindLikedPlaylist(false).then((ref) => {
    if (ref?.listid && kugouLikedRowIds.size === 0) {
      void kugouFetchCloudPlaylistTracks(ref.listid, ref.globalCollectionId, true);
    }
  });
}

const kugouPlaylistRowIds = new Map<string, Map<string, string>>();

/** 酷狗云歌单曲目拉取（全量自动分页，上限 3000 首）：私密云歌单优先走 /playlist/track/all/new，公开歌单回退 /playlist/track/all */
export async function kugouFetchCloudPlaylistTracks(
  listid?: string,
  globalCollectionId?: string,
  recordLikedRows = false,
): Promise<KugouTrackItem[]> {
  const PAGE_SIZE = 300;
  const MAX_PAGES = 10;
  const all: KugouTrackItem[] = [];
  const seen = new Set<string>();

  const pushRows = (rows: any[]) => {
    let added = 0;
    for (const raw of rows) {
      const mapped = mapRawKugouSong(raw);
      if (!mapped) continue;
      const key = `${mapped.hash.toUpperCase()}:${mapped.fileid ?? ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      all.push(mapped);
      added += 1;
    }
    return added;
  };

  const ts = recordLikedRows ? Date.now() : 0;
  if (listid) {
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const resNew = await kgApi<{ data?: { songs?: any[]; info?: any[]; list?: any[]; count?: number } }>(
        "/playlist/track/all/new",
        { listid, page, pagesize: PAGE_SIZE, ...(ts ? { timestamp: ts } : {}) },
        true,
      );
      const rows = resNew?.data?.songs || resNew?.data?.info || resNew?.data?.list || [];
      if (!Array.isArray(rows) || !rows.length) break;
      const added = pushRows(rows);
      if (rows.length < PAGE_SIZE || added === 0) break;
    }
  }
  if (!all.length && globalCollectionId) {
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const resOld = await kgApi<{ data?: { songs?: any[]; info?: any[]; list?: any[]; count?: number } }>(
        "/playlist/track/all",
        { id: globalCollectionId, page, pagesize: PAGE_SIZE, ...(ts ? { timestamp: ts } : {}) },
        true,
      );
      const rows = resOld?.data?.songs || resOld?.data?.info || resOld?.data?.list || [];
      if (!Array.isArray(rows) || !rows.length) break;
      const added = pushRows(rows);
      if (rows.length < PAGE_SIZE || added === 0) break;
    }
  }
  if (listid && all.length) {
    const rowMap = new Map<string, string>();
    for (const t of all) {
      if (t.fileid) rowMap.set(t.hash.toUpperCase(), t.fileid);
    }
    kugouPlaylistRowIds.set(String(listid), rowMap);
  }
  if (recordLikedRows && all.length) {
    kugouLikedRowIds.clear();
    for (const t of all) {
      if (t.fileid) kugouLikedRowIds.set(t.hash.toUpperCase(), t.fileid);
    }
  }
  return all;
}

export async function kugouFetchPlaylistTracks(globalCollectionId: string, listid?: string): Promise<KugouTrackItem[]> {
  return kugouFetchCloudPlaylistTracks(listid, globalCollectionId, false);
}

/** 极轻单页取酷狗云歌单首曲封面（仅 pagesize=5）：专治「我喜欢 / 默认收藏」等系统歌单 pic 为空的问题 */
export async function kugouFetchPlaylistFirstCover(
  listid?: string,
  globalCollectionId?: string,
): Promise<string | undefined> {
  const cacheKey = listid || globalCollectionId || "";
  const pickCover = (rows: any[]): string | undefined => {
    if (!Array.isArray(rows)) return undefined;
    for (const raw of rows) {
      const mapped = mapRawKugouSong(raw);
      if (mapped?.cover) return mapped.cover;
    }
    return undefined;
  };
  let found: string | undefined;
  if (listid) {
    const resNew = await kgApi<{ data?: { songs?: any[]; info?: any[]; list?: any[] } }>(
      "/playlist/track/all/new",
      { listid, page: 1, pagesize: 5 },
      true,
    ).catch(() => null);
    found = pickCover(resNew?.data?.songs || resNew?.data?.info || resNew?.data?.list || []);
  }
  if (!found && globalCollectionId) {
    const resOld = await kgApi<{ data?: { songs?: any[]; info?: any[]; list?: any[] } }>(
      "/playlist/track/all",
      { id: globalCollectionId, page: 1, pagesize: 5 },
      true,
    ).catch(() => null);
    found = pickCover(resOld?.data?.songs || resOld?.data?.info || resOld?.data?.list || []);
  }
  if (found && cacheKey) saveCachedPlaylistCover("kugou", cacheKey, found);
  return found;
}

export async function kugouLikeSong(
  trackId: number,
  liked: boolean,
  fallbackMeta?: { name?: string; artist?: string },
  allowRefreshRetry = true,
): Promise<{ ok: boolean; error?: string; authRequired?: boolean }> {
  const acc = loadMultiAuth().accounts.kugou;
  if (!acc.connected) return { ok: false, authRequired: true, error: "请先登录酷狗音乐账号" };
  let item = getKugouTrackById(trackId);
  if (!item?.hash && fallbackMeta?.name) {
    const kw = `${fallbackMeta.name} ${fallbackMeta.artist || ""}`.trim();
    const hits = await kugouSearchSongs(kw, 5).catch(() => []);
    const hit = hits.find((h) => h.id === trackId) ?? hits[0];
    if (hit?.hash) {
      item = { ...hit, id: trackId };
      registerKugouTrack(item);
    }
  }
  if (!item?.hash) return { ok: false, error: "缺少酷狗歌曲哈希，无法同步云端收藏" };
  const ref = await kugouFindLikedPlaylist(false);
  if (!ref?.listid) return { ok: false, error: "未找到酷狗「我喜欢」歌单" };
  const hashUpper = item.hash.toUpperCase();

  if (liked) {
    const safeName = `${item.artist ? `${item.artist} - ` : ""}${item.name}`.replace(/[,|]/g, " ");
    const dataStr = `${safeName}|${hashUpper}|${Number(item.albumId) || 0}|${Number(item.albumAudioId) || 0}`;
    const res = await kgApi<{ status?: number; error_code?: number; errcode?: number; error?: string; data?: Array<{ fileid?: string | number }> }>(
      "/playlist/tracks/add",
      { listid: ref.listid, data: dataStr },
      true,
    );
    const code = Number(res?.error_code ?? res?.errcode ?? (res?.status === 1 ? 0 : -1));
    const ok = Boolean(res && (res.status === 1 || code === 0 || code === 20003));
    if (!ok) {
      if (allowRefreshRetry && (code === 20010 || code === 20001 || code === 301)) {
        const r = await refreshKugouSession();
        if (r === "ok") return kugouLikeSong(trackId, liked, fallbackMeta, false);
        if (r === "expired") return { ok: false, authRequired: true, error: "酷狗登录态已失效，请重新登录" };
      }
      return {
        ok: false,
        error: res ? `酷狗云端写入失败(${code}${res.error ? `: ${res.error}` : ""})` : "酷狗接口无响应或网络超时",
      };
    }
    const newFid = res?.data?.[0]?.fileid;
    if (newFid !== undefined && newFid !== null && String(newFid) !== "") {
      kugouLikedRowIds.set(hashUpper, String(newFid));
    } else {
      kugouLikedRowIds.delete(hashUpper);
      void kugouFetchCloudPlaylistTracks(ref.listid, ref.globalCollectionId, true);
    }
    return { ok: true };
  }

  let fileid = kugouLikedRowIds.get(hashUpper);
  if (!fileid) {
    const fresh = await kugouFetchCloudPlaylistTracks(ref.listid, ref.globalCollectionId, true);
    const hit = fresh.find((t) => t.hash.toUpperCase() === hashUpper);
    fileid = hit?.fileid;
    if (!hit) return { ok: true };
  }
  if (!fileid) return { ok: false, error: "未定位到该曲在酷狗「我喜欢」中的行号，取消收藏失败" };
  const res = await kgApi<{ status?: number; error_code?: number; errcode?: number; error?: string }>(
    "/playlist/tracks/del",
    { listid: ref.listid, fileids: fileid },
    true,
  );
  const code = Number(res?.error_code ?? res?.errcode ?? (res?.status === 1 ? 0 : -1));
  const ok = Boolean(res && (res.status === 1 || code === 0));
  if (!ok) {
    if (allowRefreshRetry && (code === 20010 || code === 20001 || code === 301)) {
      const r = await refreshKugouSession();
      if (r === "ok") return kugouLikeSong(trackId, liked, fallbackMeta, false);
      if (r === "expired") return { ok: false, authRequired: true, error: "酷狗登录态已失效，请重新登录" };
    }
    return {
      ok: false,
      error: res ? `酷狗云端取消失败(${code}${res.error ? `: ${res.error}` : ""})` : "酷狗接口无响应或网络超时",
    };
  }
  kugouLikedRowIds.delete(hashUpper);
  return { ok: true };
}

export async function kugouSearchSongs(keywords: string, limit = 24): Promise<KugouTrackItem[]> {
  const res = await kgApi<{ data?: { lists?: any[]; info?: any[] } }>("/search", {
    keywords,
    pagesize: limit,
    page: 1,
  });
  let lists = res?.data?.lists || res?.data?.info || [];
  // 借鉴 Folia kugouProvider：过期登录态带凭据搜索可能被上游静默返回空清单或 502，立即匿名重试一次保证搜歌不瘫痪
  if ((!Array.isArray(lists) || !lists.length) && loadMultiAuth().accounts.kugou.connected) {
    try {
      const q = new URLSearchParams({
        keywords,
        pagesize: String(limit),
        page: "1",
        noCookie: "1",
        cookie: "dfid=-",
        timestamp: String(Date.now()),
      });
      const anonRes = await fetch(`/kg/search?${q.toString()}`, { credentials: "omit" });
      if (anonRes.ok) {
        const anonJson = (await anonRes.json().catch(() => null)) as { data?: { lists?: any[]; info?: any[] } } | null;
        lists = anonJson?.data?.lists || anonJson?.data?.info || [];
      }
      void refreshKugouSession();
    } catch {
      /* ignore */
    }
  }
  if (!Array.isArray(lists)) return [];
  return lists.map(mapRawKugouSong).filter((x): x is KugouTrackItem => Boolean(x));
}

/** 通过本机内置 _kugou_api 官方 Android 协议精确拉取 KRC 逐字歌词 */
export async function kugouFetchKrcLyric(opts: {
  hash?: string;
  albumAudioId?: string;
  keyword?: string;
  durationMs?: number;
  artist?: string;
  songName?: string;
}): Promise<string | null> {
  const hash = (opts.hash || "").trim();
  const albumAudioId = (opts.albumAudioId || "").trim();
  const keyword = (opts.keyword || "").trim();
  const durMs = opts.durationMs && opts.durationMs > 5000 ? Math.round(opts.durationMs) : 0;
  if (!hash && !keyword) return null;

  const normHint = (s?: string) =>
    (s || "")
      .toLowerCase()
      .replace(/[\s\p{P}\p{S}]+/gu, "")
      .trim();
  const targetArtistTokens = (opts.artist || "")
    .split(/[\/、,&]/)
    .map((s) => normHint(s.replace(/[\(（\[【][^\)）\]】]*[\)）\]】]/g, "")))
    .filter((s) => s.length >= 2);
  const artistScoreOf = (candSinger?: string): number => {
    if (!targetArtistTokens.length || !candSinger) return 0;
    const cs = normHint(candSinger);
    if (!cs) return 0;
    return targetArtistTokens.some((tok) => cs.includes(tok) || tok.includes(cs)) ? 1 : 0;
  };

  type KgLyricCand = {
    id?: string;
    accesskey?: string;
    duration?: number;
    score?: number;
    krctype?: number;
    fmt?: string;
    song?: string;
    singer?: string;
  };
  const runSearch = async (kw: string, h: string, aid: string): Promise<KgLyricCand[]> => {
    const res = await kgApi<{ candidates?: KgLyricCand[] }>(
      "/search/lyric",
      {
        ...(kw ? { keywords: kw } : {}),
        ...(h ? { hash: h } : {}),
        ...(aid ? { album_audio_id: aid } : {}),
        ...(durMs > 0 ? { duration: durMs } : {}),
        man: "no",
      },
      false,
    );
    return Array.isArray(res?.candidates) ? res!.candidates! : [];
  };

  // 严格保护：传了精确 hash 时绝不降级成无 hash 模糊关键词搜索（防止中文翻唱拉回韩文原版）
  const cands = await runSearch(keyword, hash, albumAudioId);
  if (!cands.length) return null;

  const fullCands = cands.filter((c) => typeof c.duration !== "number" || c.duration >= 60000);
  const krcOnly = fullCands.filter((c) => Number(c.krctype) === 1 || Number(c.krctype) === 2 || c.fmt === "krc");
  const pool = krcOnly.length ? krcOnly : fullCands.length ? fullCands : cands;
  let best = pool[0];
  if (durMs > 0) {
    const tight = pool.filter((c) => typeof c.duration === "number" && Math.abs(c.duration - durMs) <= 3500);
    const loose = tight.length
      ? tight
      : pool.filter((c) => typeof c.duration === "number" && Math.abs(c.duration - durMs) <= 12000);
    const chosen = (loose.length ? loose : pool).slice();
    chosen.sort((a, b) => {
      const am = artistScoreOf(a.singer);
      const bm = artistScoreOf(b.singer);
      if (am !== bm) return bm - am;
      return (
        Math.abs((a.duration ?? 0) - durMs) - Math.abs((b.duration ?? 0) - durMs) ||
        (b.score ?? 0) - (a.score ?? 0)
      );
    });
    best = chosen[0];
  } else {
    const sorted = pool.slice().sort((a, b) => {
      const am = artistScoreOf(a.singer);
      const bm = artistScoreOf(b.singer);
      if (am !== bm) return bm - am;
      return (b.score ?? 0) - (a.score ?? 0);
    });
    best = sorted[0];
  }
  if (!best?.id || !best?.accesskey) return null;

  const dl = await kgApi<{ decodeContent?: string; content?: string }>(
    "/lyric",
    {
      id: best.id,
      accesskey: best.accesskey,
      fmt: "krc",
      decode: "true",
    },
    false,
  );
  const text = (dl?.decodeContent || "").trim();
  return text || null;
}

export type SessionRefreshOutcome = "ok" | "expired" | "network" | "skip";

function upsertCookiePair(cookie: string, key: string, val: string): string {
  const clean = (cookie || "")
    .trim()
    .replace(/;\s+/g, ";")
    .replace(/^;+|;+$/g, "");
  const re = new RegExp(`(^|;)${key}=[^;]*`, "i");
  if (re.test(clean)) return clean.replace(re, `$1${key}=${val}`);
  return clean ? `${clean};${key}=${val}` : `${key}=${val}`;
}

/** 酷狗登录态静默续签（调用内置 /kg/login/token 延长 token 有效期并检测是否彻底失效） */
export async function refreshKugouSession(): Promise<SessionRefreshOutcome> {
  const st = loadMultiAuth();
  const acc = st.accounts.kugou;
  if (!acc.connected || !acc.token || !acc.uid) return "skip";
  try {
    const dfid = await ensureKugouDfid();
    const ck = kugouCookieParam(dfid);
    const q = new URLSearchParams({
      token: acc.token,
      userid: acc.uid,
      timestamp: String(Date.now()),
    });
    if (ck) q.set("cookie", ck);
    const res = await fetch(`/kg/login/token?${q.toString()}`, { credentials: "include" });
    if (res.status >= 500 && res.status !== 502) return "network";
    const json = (await res.json().catch(() => null)) as {
      status?: number;
      error_code?: number;
      errcode?: number;
      data?: { token?: string; userid?: string | number; vip_type?: number; vip_token?: string };
    } | null;
    if (!json) return "network";
    if (json.status === 1 && json.data?.token) {
      const nextToken = String(json.data.token);
      const nextUid = String(json.data.userid || acc.uid);
      let nextCookie = upsertCookiePair(acc.cookie || "", "token", nextToken);
      nextCookie = upsertCookiePair(nextCookie, "userid", nextUid);
      if (json.data.vip_token) nextCookie = upsertCookiePair(nextCookie, "vip_token", String(json.data.vip_token));
      const cur = loadMultiAuth();
      cur.accounts.kugou = {
        ...cur.accounts.kugou,
        connected: true,
        token: nextToken,
        uid: nextUid,
        cookie: nextCookie,
        sessionExpired: false,
        lastRefreshedAt: Date.now(),
      };
      saveMultiAuth(cur);
      return "ok";
    }
    const errCode = Number(json.error_code ?? json.errcode ?? 0);
    if (json.status === 0 || errCode === 20010 || errCode === 20006 || errCode === 401) {
      markPlatformSessionExpired("kugou", true);
      return "expired";
    }
    return "network";
  } catch {
    return "network";
  }
}

/** 酷狗概念版官方免费听（/song/url/auth/merge 128k 通道）独立开关：默认关闭，由用户在设置/快捷面板自主决定 */
let kugouFreeListenEnabled = false;

export function setKugouFreeListenEnabled(enabled: boolean): void {
  kugouFreeListenEnabled = Boolean(enabled);
  const st = loadMultiAuth();
  if (kugouFreeListenEnabled && st.primaryPlatform === "kugou" && st.accounts.kugou.connected) {
    void ensureKugouUserAuth(false);
  }
}

export function isKugouFreeListenEnabled(): boolean {
  return kugouFreeListenEnabled;
}

export interface KugouUrlRawLike {
  status?: number;
  priv_status?: number;
  timeLength?: number;
  timelength?: number;
  fileSize?: number;
  filesize?: number;
  bitRate?: number;
  bitrate?: number;
  is_free_part?: number;
  hash_offset?: {
    start_ms?: number;
    end_ms?: number;
    start_byte?: number;
    end_byte?: number;
    clip_hash?: string;
    offset_hash?: string;
  };
  url?: string[] | string;
  backupUrl?: string[];
  data?: {
    url?: string[] | string;
    backupUrl?: string[];
    priv_status?: number;
    timeLength?: number;
    timelength?: number;
    fileSize?: number;
    filesize?: number;
    bitRate?: number;
    bitrate?: number;
    is_free_part?: number;
    hash_offset?: {
      start_ms?: number;
      end_ms?: number;
      start_byte?: number;
      end_byte?: number;
      clip_hash?: string;
      offset_hash?: string;
    };
  };
}

/**
 * 权威解析酷狗 /song/url 与 /song/url/auth/merge 返回的试听窗口：
 * 实测 9/9 酷狗响应确认：VIP 试听不带 is_free_part，且 timeLength/fileSize 均为全曲值；
 * 真实试听标记位于 hash_offset（start_ms / end_ms / end_byte）、priv_status === 0 及 URL `/yp/p_{start}_{end}/`。
 */
export function parseKugouResolvedPayload(
  res: KugouUrlRawLike | null | undefined,
  url: string,
  itemDuration: number,
  label: string,
  requestedKey?: string,
): {
  url: string;
  trial: boolean;
  trialStart?: number;
  trialEnd?: number;
  fullDuration?: number;
  qualityKey: string;
  qualityLabel: string;
} {
  const parseSec = (val: unknown): number => {
    const n = Number(val || 0);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return n > 1200 ? n / 1000 : n;
  };
  const estimateSec = (bytesRaw: unknown, brRaw: unknown): number => {
    const bytes = Number(bytesRaw || 0);
    if (!Number.isFinite(bytes) || bytes < 10_000) return 0;
    const br = Number(brRaw || 0);
    const bps = Number.isFinite(br) && br > 0 ? (br < 1000 ? br * 1000 : br) : 128_000;
    return (bytes * 8) / Math.max(32_000, bps);
  };

  const rawLen = res?.timeLength ?? res?.timelength ?? res?.data?.timeLength ?? res?.data?.timelength;
  const rawFileSize = res?.fileSize ?? res?.filesize ?? res?.data?.fileSize ?? res?.data?.filesize;
  const rawBitRate = res?.bitRate ?? res?.bitrate ?? res?.data?.bitRate ?? res?.data?.bitrate;
  const freePartFlag = res?.is_free_part ?? res?.data?.is_free_part;
  const privStatus = res?.priv_status ?? res?.data?.priv_status;
  const ho = res?.hash_offset ?? res?.data?.hash_offset;

  const clipSec = parseSec(rawLen);
  const fileSize = Number(rawFileSize || 0);
  const estSec = estimateSec(fileSize, rawBitRate);
  const effectiveFullDur = itemDuration > 5 ? itemDuration : clipSec > 90 ? clipSec : 0;

  const hoStartMs = Number(ho?.start_ms || 0);
  const hoEndMs = Number(ho?.end_ms || 0);
  const hoStartByte = Number(ho?.start_byte || 0);
  const hoEndByte = Number(ho?.end_byte || 0);
  const hoStartSec = Number.isFinite(hoStartMs) && hoStartMs > 0 ? hoStartMs / 1000 : 0;
  const hoEndSec = Number.isFinite(hoEndMs) && hoEndMs > 0 ? hoEndMs / 1000 : 0;

  const ypMatch = /\/yp\/p_(\d+)_(\d+)\//i.exec(url);
  const urlStartByte = ypMatch ? Number(ypMatch[1]) : 0;
  const urlEndByte = ypMatch ? Number(ypMatch[2]) : 0;
  const hasYpClipUrl = Boolean(ypMatch);

  const hasOffsetRange =
    hoEndSec > hoStartSec + 5 && (effectiveFullDur <= 0 || hoEndSec < effectiveFullDur - 5);
  const hasOffsetByteClip =
    Number.isFinite(hoEndByte) && hoEndByte > 10_000 && fileSize > 0 && hoEndByte < fileSize * 0.82;
  const isUnprivZero = privStatus !== undefined && privStatus !== null && Number(privStatus) === 0;

  const isShortClip =
    clipSec > 5 &&
    clipSec <= 80 &&
    (effectiveFullDur <= 0 || effectiveFullDur > 90 || clipSec < effectiveFullDur * 0.68);
  const isShortFile =
    estSec > 5 &&
    estSec <= 80 &&
    (effectiveFullDur > 90 || (effectiveFullDur > 0 && estSec < effectiveFullDur * 0.68));

  const trial =
    hasOffsetRange ||
    hasYpClipUrl ||
    (isUnprivZero && hasOffsetByteClip) ||
    Number(freePartFlag) === 1 ||
    isShortClip ||
    isShortFile;

  // 实测酷狗 VIP 试听（含《七里香》《Cruel Summer》等 start_ms > 0 曲目）：
  // 当 start_byte === 0 且 URL 为 /yp/p_0_{endByte}/ 时，MP3 物理上从原曲 0:00 前奏起播至 end_ms（endByte ≈ end_ms * br / 8），
  // hash_offset.start_ms 仅为客户端高潮跳转参考，绝非音频流起点！
  // 只有当上游真正返回非零字节切片，或文件总字节仅对应 (end_ms - start_ms) 时，才启用 trialStart = hoStartSec。
  const hasPhysicalNonZeroStartByte =
    (Number.isFinite(hoStartByte) && hoStartByte > 4096) ||
    (Number.isFinite(urlStartByte) && urlStartByte > 4096);
  const deliveredBytes =
    urlEndByte > urlStartByte
      ? urlEndByte - urlStartByte
      : hoEndByte > Math.max(0, hoStartByte)
        ? hoEndByte - Math.max(0, hoStartByte)
        : 0;
  const deliveredEstSec = estimateSec(deliveredBytes, rawBitRate);
  const isPreTrimmedToChorusWindow =
    hasOffsetRange &&
    hoStartSec > 5 &&
    deliveredEstSec > 5 &&
    deliveredEstSec < hoEndSec - 12 &&
    Math.abs(deliveredEstSec - (hoEndSec - hoStartSec)) <= 12;

  const trialStart =
    trial && hasOffsetRange && (hasPhysicalNonZeroStartByte || isPreTrimmedToChorusWindow)
      ? hoStartSec
      : 0;

  let safeTrialEnd = 0;
  if (trial) {
    if (hasOffsetRange) {
      safeTrialEnd = hoEndSec;
    } else if (deliveredEstSec > 5 && (!effectiveFullDur || deliveredEstSec < effectiveFullDur - 5)) {
      safeTrialEnd = trialStart + Math.round(deliveredEstSec);
    } else if (hasOffsetByteClip) {
      const byteEst = Math.round(estimateSec(hoEndByte, rawBitRate));
      if (byteEst > 5 && (!effectiveFullDur || byteEst < effectiveFullDur - 5)) {
        safeTrialEnd = trialStart + byteEst;
      }
    } else if (clipSec > 5 && clipSec <= 80 && (!effectiveFullDur || clipSec < effectiveFullDur - 10)) {
      safeTrialEnd = clipSec;
    } else if (estSec > 5 && estSec <= 80 && (!effectiveFullDur || estSec < effectiveFullDur - 10)) {
      safeTrialEnd = Math.round(estSec);
    }
  }

  const inferredDefaultKey =
    requestedKey ??
    (label === "Hi-Res" ? "hires" : label === "无损" ? "flac" : label === "极高" ? "high" : "128");
  let actualKey = inferredDefaultKey;
  let actualLabel = label;
  if (!trial) {
    const extRaw = String((res as { extName?: unknown; data?: { extName?: unknown } })?.extName ?? (res as { data?: { extName?: unknown } })?.data?.extName ?? "").toLowerCase();
    const isMp3Url = /\.mp3(?:\?|$)/i.test(url) || extRaw === "mp3";
    const brVal = Number(rawBitRate || 0);
    const kbps = Number.isFinite(brVal) && brVal > 0 ? (brVal > 10000 ? Math.round(brVal / 1000) : Math.round(brVal)) : 0;
    if ((inferredDefaultKey === "hires" || inferredDefaultKey === "flac") && isMp3Url) {
      if (kbps >= 240) {
        actualKey = "high";
        actualLabel = "极高";
      } else if (kbps > 0) {
        actualKey = "128";
        actualLabel = "标准";
      }
    } else if (inferredDefaultKey === "high" && kbps > 0 && kbps <= 160) {
      actualKey = "128";
      actualLabel = "标准";
    }
  }

  return {
    url,
    trial,
    ...(trial ? { trialStart } : {}),
    ...(trial && safeTrialEnd > trialStart + 5 ? { trialEnd: safeTrialEnd } : {}),
    ...(effectiveFullDur > 5 ? { fullDuration: effectiveFullDur } : {}),
    qualityKey: trial ? "128" : actualKey,
    qualityLabel: trial ? "试听" : actualLabel,
  };
}

export async function kugouResolveAudio(
  item: KugouTrackItem,
  preferredQuality?: string,
  allowRefreshRetry = true,
): Promise<{
  url: string | null;
  trial?: boolean;
  trialStart?: number;
  trialEnd?: number;
  fullDuration?: number;
  qualityKey?: string;
  requestedQualityKey?: string;
  qualityLabel?: string;
  authExpired?: boolean;
  noPreview?: boolean;
  unlockedBy?: "kugou-concept";
}> {
  const menu = getAltTrackQualityMenu("kugou", item.id);
  const tierNow = getCachedAltAccountTier("kugou");
  const prefRaw = preferredQuality ?? menu.activeKey ?? (tierNow === "none" ? "128" : "flac");
  const pref = prefRaw === "320" ? "high" : prefRaw;
  const hasQualityMeta = item.qualitiesProbed || item.hasFlac !== undefined || item.has320 !== undefined;
  let chain: Array<{ q: string; key: string; label: string }>;
  if (pref === "128") {
    chain = [{ q: "128", key: "128", label: "标准" }];
  } else if (pref === "high") {
    chain = [
      ...(!hasQualityMeta || item.has320 !== false ? [{ q: "320", key: "high", label: "极高" }] : []),
      { q: "128", key: "128", label: "标准" },
    ];
  } else if (pref === "hires") {
    chain = [
      ...(item.hasHires !== false ? [{ q: "high", key: "hires", label: "Hi-Res" }] : []),
      ...(item.hasFlac !== false ? [{ q: "flac", key: "flac", label: "无损" }] : []),
      ...(!hasQualityMeta || item.has320 !== false ? [{ q: "320", key: "high", label: "极高" }] : []),
      { q: "128", key: "128", label: "标准" },
    ];
  } else if (hasQualityMeta && !item.hasFlac) {
    chain = [
      ...(item.has320 !== false ? [{ q: "320", key: "high", label: "极高" }] : []),
      { q: "128", key: "128", label: "标准" },
    ];
  } else {
    chain = [
      { q: "flac", key: "flac", label: "无损" },
      { q: "320", key: "high", label: "极高" },
      { q: "128", key: "128", label: "标准" },
    ];
  }
  const isPlayableStreamUrl = (u: string | null | undefined): u is string => {
    if (!u || !/^https?:\/\//i.test(u)) return false;
    // 严禁把酷狗加密专有格式 .kgm / .vpr / .kgg 塞给浏览器 <audio>
    return !/\.(?:kgm|kgma|vpr|kgg)(?:\?|$)/i.test(u);
  };
  const fetchStep = async (step: { q: string; key: string; label: string }, omitAlbumIds = false) => {
    const res = await kgApi<KugouUrlRawLike>(
      "/song/url",
      {
        hash: item.hash,
        quality: step.q,
        ...(!omitAlbumIds && item.albumId ? { album_id: item.albumId } : {}),
        ...(!omitAlbumIds && item.albumAudioId ? { album_audio_id: item.albumAudioId } : {}),
        free_part: 1,
        timestamp: Date.now(),
      },
      true,
    );
    const candidates = [
      ...(Array.isArray(res?.url) ? res.url : typeof res?.url === "string" ? [res.url] : []),
      ...(Array.isArray(res?.backupUrl) ? res.backupUrl : []),
      ...(Array.isArray(res?.data?.url) ? res.data.url : typeof res?.data?.url === "string" ? [res.data.url] : []),
      ...(Array.isArray(res?.data?.backupUrl) ? res.data.backupUrl : []),
    ];
    const direct = candidates.find(isPlayableStreamUrl) ?? null;
    if (!direct) return null;
    return {
      ...parseKugouResolvedPayload(res, direct, item.duration, step.label, step.key),
      requestedQualityKey: pref,
    };
  };
  const fetchAuthMerge = async () => {
    try {
      const userAuth = await ensureKugouUserAuth(false);
      const authRes = await kgApi<KugouUrlRawLike>(
        "/song/url/auth/merge",
        {
          hash: item.hash,
          quality: "128",
          ...(userAuth ? { auth: userAuth } : {}),
          ...(item.albumId ? { album_id: item.albumId } : {}),
          ...(item.albumAudioId ? { album_audio_id: item.albumAudioId } : {}),
          timestamp: Date.now(),
        },
        true,
      );
      const authCands = [
        ...(Array.isArray(authRes?.url) ? authRes.url : typeof authRes?.url === "string" ? [authRes.url] : []),
        ...(Array.isArray(authRes?.backupUrl) ? authRes.backupUrl : []),
        ...(Array.isArray(authRes?.data?.url) ? authRes.data.url : typeof authRes?.data?.url === "string" ? [authRes.data.url] : []),
        ...(Array.isArray(authRes?.data?.backupUrl) ? authRes.data.backupUrl : []),
      ];
      const authUrl = authCands.find(isPlayableStreamUrl) ?? null;
      if (!authUrl) return null;
      return {
        ...parseKugouResolvedPayload(authRes, authUrl, item.duration, "标准", "128"),
        requestedQualityKey: pref,
      };
    } catch {
      return null;
    }
  };

  const allowFreeListen = kugouFreeListenEnabled;
  const kugouConnected = loadMultiAuth().accounts.kugou.connected;
  const raceAuthMergeInParallel =
    allowFreeListen && kugouConnected && tierNow === "none" && item.fee !== 0;

  const [primaryResults, parallelAuthMerge] = await Promise.all([
    Promise.all(chain.map((step) => fetchStep(step, false))),
    raceAuthMergeInParallel ? fetchAuthMerge() : Promise.resolve(null),
  ]);
  // 优先采用主通道真实完整流（免费曲或真 VIP 账号，绝不误标概念版解锁）
  const primaryFull = primaryResults.find((r) => r && !r.trial) ?? null;
  if (primaryFull) return primaryFull;
  // 仅当主通道未出完整流、而由概念版 /song/url/auth/merge 解锁完整版时标记 unlockedBy: "kugou-concept"
  if (parallelAuthMerge && !parallelAuthMerge.trial) {
    return { ...parallelAuthMerge, unlockedBy: "kugou-concept" };
  }
  let bestTrial = primaryResults.find((r) => r && r.url) ?? parallelAuthMerge ?? null;

  // 若带 album_id/album_audio_id 没拿到任何可用流，按纯 hash 重试一次（绕开搜歌结果自带脏专辑 ID）
  if (!bestTrial && (item.albumId || item.albumAudioId)) {
    const hashOnly = await fetchStep(chain[chain.length - 1], true);
    if (hashOnly && !hashOnly.trial) return hashOnly;
    if (hashOnly) bestTrial = hashOnly;
  }

  // 仅当用户主动开启「酷狗概念版免费听」且主通道仅返回试听/无链时，走官方 /song/url/auth/merge 128k 通道
  if (allowFreeListen && kugouConnected && !raceAuthMergeInParallel) {
    const authHit = await fetchAuthMerge();
    if (authHit && !authHit.trial) {
      return { ...authHit, unlockedBy: "kugou-concept" };
    }
    if (authHit && !bestTrial) bestTrial = authHit;
  }

  // 若真实 VIP 账号在非数字付费专辑曲目上拿到了试听或无链，或免费曲无链时，静默续签 token 重试一次；
  // 非会员播已知 VIP 曲（尤其关闭免费听仅试听时）绝不无意义递归刷新 token
  const shouldRefreshBeforeTrial =
    allowRefreshRetry &&
    kugouConnected &&
    ((tierNow !== "none" && item.fee !== 4) || (!bestTrial && item.fee !== 1 && item.fee !== 4));
  if (shouldRefreshBeforeTrial) {
    const refreshed = await refreshKugouSession();
    if (refreshed === "ok") {
      return kugouResolveAudio(item, preferredQuality, false);
    }
    if (refreshed === "expired" && !bestTrial) {
      return { url: null, authExpired: true };
    }
  }
  if (bestTrial) return bestTrial;
  if (item.fee === 1 || item.fee === 4) {
    return { url: null, noPreview: true };
  }
  return { url: null };
}

/* ============================================================================
 * 四平台曲目 ID 分片判定（零冲突：网易云 >0 | 酷狗 -1e8..-9.99e8 | QQ -1e9..-1.99e9 | Spotify -2e9..-2.99e9）
 * ========================================================================== */

function fnv1a32(input: string): number {
  let acc = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    acc ^= input.charCodeAt(i);
    acc = Math.imul(acc, 16777619);
  }
  return acc >>> 0;
}

export function platformOfTrackId(id: number): MusicPlatform {
  if (id > 0) return "netease";
  if (id <= -2_000_000_000) return "spotify";
  if (id <= -1_000_000_000) return "qq";
  return "kugou";
}

/* ============================================================================
 * QQ 音乐客户端适配器（直连本机 /qq -> QQMusicApi 3013 端口）
 * ========================================================================== */

export interface QqTrackItem {
  /** 前端唯一数字 ID（-1_000_000_000 ~ -1_899_999_999） */
  id: number;
  songmid: string;
  songid?: number;
  albumMid?: string;
  name: string;
  artist: string;
  album: string;
  cover?: string;
  duration: number;
  fee?: number;
  hasMaster?: boolean;
  hasHires?: boolean;
  hasFlac?: boolean;
  has320?: boolean;
  has128?: boolean;
  hasM4a?: boolean;
  qualitiesProbed?: boolean;
  qualitySizes?: Record<string, number>;
}

export interface QqPlaylistItem {
  id: string;
  dirid?: number;
  name: string;
  count: number;
  cover?: string;
  subtitle?: string;
  owned?: boolean;
  isLikedList?: boolean;
}

export function qqMidToId(songmid: string): number {
  return -(1_000_000_000 + (fnv1a32(`qq:${songmid}`) % 900_000_000));
}

const qqTrackIndex = new Map<number, QqTrackItem>();

export function registerQqTrack(item: QqTrackItem) {
  hydrateAltTrackIndexOnce();
  qqTrackIndex.set(item.id, item);
  schedulePersistAltTrackIndex();
}

export function getQqTrackById(id: number): QqTrackItem | undefined {
  hydrateAltTrackIndexOnce();
  return qqTrackIndex.get(id);
}

function qqCookieString(): string {
  const acc = loadMultiAuth().accounts.qq;
  return acc.connected && acc.cookie ? acc.cookie.trim() : "";
}

function qqUinFromAuth(): string {
  const acc = loadMultiAuth().accounts.qq;
  if (acc.uid) return acc.uid.replace(/\D/g, "");
  const ck = qqCookieString();
  const m = ck.match(/(?:^|;\s*)(?:uin|wxuin)=[oO]?(\d+)/);
  return m ? m[1] : "";
}

export async function qqApi<T = any>(
  path: string,
  params: Record<string, string | number> = {},
): Promise<T | null> {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v) !== "") q.set(k, String(v));
  }
  const ck = qqCookieString();
  const headers: Record<string, string> = {};
  if (ck) headers["X-QQ-Cookie"] = ck;
  const url = `/qq${path}${q.toString() ? `?${q.toString()}` : ""}`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 12000);
    try {
      const res = await fetch(url, { headers, credentials: "omit", cache: "no-store", signal: ctrl.signal });
      if (res.ok) return (await res.json()) as T;
      if (res.status !== 502 && res.status !== 503 && res.status !== 504) return null;
    } catch {
      /* 瞬时超时或连接中断时重试一次 */
    } finally {
      window.clearTimeout(timer);
    }
    if (attempt === 0) await new Promise((r) => window.setTimeout(r, 320));
  }
  return null;
}

export async function qqQrStart(): Promise<{ qrsig: string; qrimg: string } | null> {
  const res = await qqApi<{ result?: number; data?: { qrsig?: string; qrimg?: string } }>("/login/qr/create", {
    t: Date.now(),
  });
  if (res?.result === 100 && res.data?.qrsig && res.data?.qrimg) {
    return { qrsig: res.data.qrsig, qrimg: res.data.qrimg };
  }
  return null;
}

export type QqQrStatus =
  | { state: "waiting" }
  | { state: "scanned"; nickname?: string }
  | { state: "expired" }
  | { state: "error"; msg?: string }
  | { state: "success"; uin: string; nickname: string; avatarUrl?: string; cookie: string; musickey?: string };

export async function qqQrCheck(qrsig: string): Promise<QqQrStatus> {
  const res = await qqApi<{
    result?: number;
    data?: { status?: string; msg?: string; uin?: string; nickname?: string; avatarUrl?: string; cookie?: string; musickey?: string };
  }>("/login/qr/check", { qrsig, t: Date.now() });
  const d = res?.data;
  if (!d) return { state: "waiting" };
  if (d.status === "expired") return { state: "expired" };
  if (d.status === "error") return { state: "error", msg: d.msg || "QQ 扫码登录换票失败，请重试" };
  if (d.status === "scanned") return { state: "scanned", nickname: d.nickname };
  if (d.status === "success" && d.cookie) {
    const uin = d.uin || "";
    const rawAvatar = typeof d.avatarUrl === "string" ? d.avatarUrl.trim().replace(/^http:\/\//i, "https://") : "";
    const isWechat = /(?:^|;\s*)login_type=1\b/i.test(d.cookie) || (d.musickey || "").startsWith("W_X");
    const avatarUrl =
      rawAvatar || (!isWechat && /^\d{5,}$/.test(uin.replace(/\D/g, "")) ? `https://q1.qlogo.cn/g?b=qq&nk=${uin.replace(/\D/g, "")}&s=640` : undefined);
    return {
      state: "success",
      uin,
      nickname: d.nickname || (uin ? `QQ 音乐 ${uin.slice(-4)}` : "QQ 音乐用户"),
      ...(avatarUrl ? { avatarUrl } : {}),
      cookie: d.cookie,
      musickey: d.musickey,
    };
  }
  return { state: "waiting" };
}

export function qqAlbumCover(albumMid?: string): string | undefined {
  const m = (albumMid || "").trim();
  if (!m || m === "00000000000000") return undefined;
  return `https://y.gtimg.cn/music/photo_new/T002R300x300M000${m}.jpg`;
}

export function mapRawQqSong(raw: any): QqTrackItem | null {
  const mid = String(raw?.mid || raw?.songmid || raw?.songMid || "").trim();
  if (!mid) return null;
  const name = String(raw?.name || raw?.title || raw?.songname || "").trim();
  if (!name) return null;
  const singers = Array.isArray(raw?.singer) ? raw.singer : [];
  const artist =
    singers
      .map((s: any) => String(s?.name || s?.title || "").trim())
      .filter(Boolean)
      .join(" / ") ||
    String(raw?.singerName || "未知歌手");
  const albumMid = String(raw?.album?.mid || raw?.albummid || raw?.albumMid || "").trim();
  const album = String(raw?.album?.name || raw?.album?.title || raw?.albumname || "QQ 音乐曲库").trim();
  const dur = Number(raw?.interval || raw?.duration || 0);
  const p = raw?.pay ?? {};
  const payPlay = Number(p.pay_play ?? p.payplay ?? raw?.payplay ?? 0);
  const payMonth = Number(p.pay_month ?? p.paymonth ?? p.paytrackmouth ?? p.paytrackmonth ?? 0);
  const payAlbum = Number(p.pay_album ?? p.payalbum ?? 0);
  const priceAlbum = Number(p.price_album ?? p.payalbumprice ?? 0);
  const actionSwitch = Number(raw?.action?.switch ?? 0);
  const rawVip = Number(raw?.is_vip ?? raw?.vip ?? 0);
  const f = raw?.file ?? {};
  const isPaidAlbum = payPlay === 0 && payMonth === 0 && (payAlbum >= 1 || priceAlbum > 0);
  // QQ 现代接口实测规律（17/17 零误差）：pay_month/msgpay 仅表示下载/绿钻扩展，免费可播权限位是 (action.switch & 2) === 2
  const isVipSong =
    payPlay >= 1 ||
    (actionSwitch > 0 ? (actionSwitch & 2) === 0 : rawVip >= 1);
  const sizeNew = Array.isArray(f.size_new) ? f.size_new : [];
  const sizeMaster = Number(sizeNew[0] ?? 0) || 0;
  const sizeHires = Number(f.size_hires ?? raw?.sizehires ?? 0) || 0;
  const sizeFlac = Number(f.size_flac ?? raw?.sizeflac ?? 0) || 0;
  const size320 = Number(f.size_320mp3 ?? raw?.size320 ?? 0) || 0;
  const size128 = Number(f.size_128mp3 ?? raw?.size128 ?? 0) || 0;
  const sizeM4a = Number(f.size_96aac ?? f.size_48aac ?? 0) || 0;
  const hasFileInfo =
    sizeMaster > 0 || sizeHires > 0 || sizeFlac > 0 || size320 > 0 || size128 > 0 || sizeM4a > 0;
  const id = qqMidToId(mid);
  const prev = getQqTrackById(id);
  const qualitySizes: Record<string, number> = {};
  if (sizeMaster > 0) qualitySizes.master = sizeMaster;
  if (sizeHires > 0) qualitySizes.hires = sizeHires;
  if (sizeFlac > 0) qualitySizes.flac = sizeFlac;
  if (size320 > 0) qualitySizes["320"] = size320;
  if (size128 > 0) qualitySizes["128"] = size128;
  if (sizeM4a > 0) qualitySizes.m4a = sizeM4a;
  const rawCover = (raw?.cover || qqAlbumCover(albumMid) || prev?.cover || "").replace(/^http:\/\//i, "https://");
  const item: QqTrackItem = {
    id,
    songmid: mid,
    songid: Number(raw?.id || raw?.songid || 0) || prev?.songid,
    albumMid: albumMid || prev?.albumMid,
    name,
    artist,
    album,
    cover: rawCover || undefined,
    duration: Number.isFinite(dur) && dur > 0 ? dur : prev?.duration ?? 0,
    fee: isPaidAlbum ? 4 : isVipSong ? 1 : actionSwitch > 0 || raw?.pay ? 0 : prev?.fee,
    ...(hasFileInfo
      ? {
          qualitiesProbed: true,
          hasMaster: sizeMaster > 0,
          hasHires: sizeHires > 0,
          hasFlac: sizeFlac > 0,
          has320: size320 > 0,
          has128: size128 > 0,
          hasM4a: sizeM4a > 0,
          qualitySizes,
        }
      : prev?.qualitiesProbed
        ? {
            qualitiesProbed: true,
            hasMaster: prev.hasMaster,
            hasHires: prev.hasHires,
            hasFlac: prev.hasFlac,
            has320: prev.has320,
            has128: prev.has128,
            hasM4a: prev.hasM4a,
            qualitySizes: prev.qualitySizes,
          }
        : {}),
  };
  registerQqTrack(item);
  return item;
}

export async function qqSearchSongs(keywords: string, limit = 16): Promise<QqTrackItem[]> {
  const res = await qqApi<{ result?: number; data?: { list?: any[] } }>("/search", {
    key: keywords,
    pageSize: limit,
    pageNo: 1,
    t: 0,
  });
  const list = res?.data?.list;
  if (!Array.isArray(list)) return [];
  return list.map(mapRawQqSong).filter((x): x is QqTrackItem => Boolean(x));
}

export async function qqFetchRecommend(): Promise<QqTrackItem[]> {
  if (qqCookieString()) {
    const daily = await qqApi<{ result?: number; data?: { songlist?: any[] } }>("/recommend/daily");
    const dl = daily?.data?.songlist;
    if (Array.isArray(dl) && dl.length) {
      return dl.slice(0, 30).map(mapRawQqSong).filter((x): x is QqTrackItem => Boolean(x));
    }
  }
  for (const topId of [4, 26]) {
    const top = await qqApi<{ result?: number; data?: { list?: any[] } }>("/top", {
      id: topId,
      pageSize: 30,
    });
    const list = top?.data?.list;
    if (Array.isArray(list) && list.length) {
      return list.slice(0, 30).map(mapRawQqSong).filter((x): x is QqTrackItem => Boolean(x));
    }
  }
  return [];
}

export async function qqFetchUserPlaylists(): Promise<QqPlaylistItem[]> {
  const uin = qqUinFromAuth();
  if (uin) {
    const [created, collected] = await Promise.all([
      qqApi<{ result?: number; data?: { list?: any[] } }>("/user/songlist", { id: uin }),
      qqApi<{ result?: number; data?: { list?: any[] } }>("/user/collect/songlist", { id: uin }),
    ]);
    const createdList = (created?.data?.list ?? []).map((p) => ({ ...p, __owned: true }));
    const collectedList = (collected?.data?.list ?? []).map((p) => ({ ...p, __owned: false }));
    const merged = [...createdList, ...collectedList];
    const mapped = merged
      .filter((p) => p && (p.tid || p.dissid || p.id))
      .map((p) => {
        const dirid = Number(p.dirid ?? p.dirId ?? 0) || undefined;
        const name = String(p.diss_name || p.dissname || p.title || "QQ 歌单");
        const isLikedList = dirid === 201 || /^我喜欢/.test(name.trim());
        const owned = Boolean(p.__owned && dirid);
        return {
          id: String(p.tid || p.dissid || p.id),
          dirid,
          name,
          count: Number(p.song_cnt || p.songnum || p.song_count || 0),
          cover: p.diss_cover || p.logo || p.picurl || undefined,
          subtitle: p.nickname ? `by ${p.nickname}` : owned ? "自建 · QQ 音乐" : "收藏 · QQ 音乐",
          owned,
          isLikedList,
        };
      });
    if (mapped.length) return mapped;
  }
  // 游客或无个人歌单时，返回 QQ 精选推荐歌单
  const rec = await qqApi<{ result?: number; data?: { list?: any[] } }>("/recommend/playlist/u");
  const list = rec?.data?.list ?? [];
  return list
    .filter((p) => p && (p.content_id || p.tid))
    .map((p) => ({
      id: String(p.content_id || p.tid),
      name: String(p.title || "QQ 推荐歌单"),
      count: Number(p.song_cnt || 0),
      cover: p.cover || undefined,
      subtitle: p.username ? `推荐 · ${p.username}` : "QQ 推荐歌单",
    }));
}

export async function qqFetchPlaylistTracks(disstid: string): Promise<QqTrackItem[]> {
  const res = await qqApi<{ result?: number; data?: { songlist?: any[] } }>("/songlist", { id: disstid });
  const list = res?.data?.songlist;
  if (!Array.isArray(list)) return [];
  return list.slice(0, 3000).map(mapRawQqSong).filter((x): x is QqTrackItem => Boolean(x));
}

/** QQ 音乐登录态静默续签与活性校验（走官方 LoginServer.Login + GetLoginUserInfo 零误杀） */
export async function refreshQqSession(): Promise<SessionRefreshOutcome> {
  const st = loadMultiAuth();
  const acc = st.accounts.qq;
  if (!acc.connected || !acc.cookie) return "skip";
  try {
    const res = await qqApi<{
      result?: number;
      missingKey?: boolean;
      data?: {
        musickey?: string;
        refresh_key?: string;
        refresh_token?: string;
        access_token?: string;
        openid?: string;
        unionid?: string;
        login_type?: number;
        musickeyCreateTime?: number;
        expired_in?: number;
        alive?: boolean;
        refreshed?: boolean;
        avatarUrl?: string;
      };
      errMsg?: string;
    }>("/user/refresh", {
      _: Date.now(),
    });
    if (!res) return "network";
    if (res.result === 100) {
      let nextCookie = acc.cookie;
      const d = res.data;
      if (d?.musickey) {
        nextCookie = upsertCookiePair(nextCookie, "qqmusic_key", d.musickey);
        nextCookie = upsertCookiePair(nextCookie, "qm_keyst", d.musickey);
      }
      if (d?.login_type === 1 || d?.login_type === 2) {
        nextCookie = upsertCookiePair(nextCookie, "login_type", String(d.login_type));
      }
      if (d?.refresh_key) {
        nextCookie = upsertCookiePair(nextCookie, "refresh_key", d.refresh_key);
      }
      if (d?.refresh_token) {
        nextCookie = upsertCookiePair(nextCookie, "refresh_token", d.refresh_token);
      }
      if (d?.access_token) {
        nextCookie = upsertCookiePair(nextCookie, "access_token", d.access_token);
      }
      if (d?.openid) {
        nextCookie = upsertCookiePair(nextCookie, "openid", d.openid);
      }
      if (d?.unionid) {
        nextCookie = upsertCookiePair(nextCookie, "unionid", d.unionid);
      }
      if (d?.musickeyCreateTime) {
        nextCookie = upsertCookiePair(nextCookie, "musickeyCreateTime", String(d.musickeyCreateTime));
      }
      if (d?.expired_in) {
        nextCookie = upsertCookiePair(nextCookie, "expired_in", String(d.expired_in));
      }
      const cur = loadMultiAuth();
      const refreshedAvatar =
        typeof d?.avatarUrl === "string" && d.avatarUrl.trim()
          ? d.avatarUrl.trim().replace(/^http:\/\//i, "https://")
          : "";
      cur.accounts.qq = {
        ...cur.accounts.qq,
        connected: true,
        ...(d?.musickey ? { token: d.musickey } : {}),
        ...(refreshedAvatar ? { avatarUrl: refreshedAvatar } : {}),
        cookie: nextCookie,
        sessionExpired: false,
        lastRefreshedAt: Date.now(),
      };
      saveMultiAuth(cur);
      return "ok";
    }
    if (res.result === 301) {
      markPlatformSessionExpired("qq", true);
      return "expired";
    }
    return "network";
  } catch {
    return "network";
  }
}

interface QqQualitySnapshot {
  id?: number;
  duration?: number;
  trialStart?: number;
  trialEnd?: number;
  sizeMaster?: number;
  sizeHires?: number;
  sizeFlac?: number;
  size320?: number;
  size128?: number;
  sizeM4a?: number;
  hasMaster?: boolean;
  hasHires?: boolean;
  hasFlac?: boolean;
  has320?: boolean;
  has128?: boolean;
  hasM4a?: boolean;
  isVip?: boolean;
  isPaidAlbum?: boolean;
}

function applyQqQualitySnapshot(trackId: number, snap: QqQualitySnapshot) {
  const cur = getQqTrackById(trackId);
  if (!cur) return;
  const qualitySizes: Record<string, number> = { ...(cur.qualitySizes ?? {}) };
  if (snap.sizeMaster && snap.sizeMaster > 0) qualitySizes.master = snap.sizeMaster;
  if (snap.sizeHires && snap.sizeHires > 0) qualitySizes.hires = snap.sizeHires;
  if (snap.sizeFlac && snap.sizeFlac > 0) qualitySizes.flac = snap.sizeFlac;
  if (snap.size320 && snap.size320 > 0) qualitySizes["320"] = snap.size320;
  if (snap.size128 && snap.size128 > 0) qualitySizes["128"] = snap.size128;
  if (snap.sizeM4a && snap.sizeM4a > 0) qualitySizes.m4a = snap.sizeM4a;
  const hasAuthFee = snap.isPaidAlbum !== undefined || snap.isVip !== undefined;
  registerQqTrack({
    ...cur,
    ...(snap.id && snap.id > 0 && !cur.songid ? { songid: snap.id } : {}),
    ...(snap.duration && snap.duration > 0 ? { duration: snap.duration } : {}),
    qualitiesProbed: true,
    hasMaster: Boolean(snap.hasMaster ?? (snap.sizeMaster || 0) > 0),
    hasHires: Boolean(snap.hasHires ?? (snap.sizeHires || 0) > 0),
    hasFlac: Boolean(snap.hasFlac ?? (snap.sizeFlac || 0) > 0),
    has320: Boolean(snap.has320 ?? (snap.size320 || 0) > 0),
    has128: Boolean(snap.has128 ?? (snap.size128 || 0) > 0),
    hasM4a: Boolean(snap.hasM4a ?? (snap.sizeM4a || 0) > 0),
    ...(Object.keys(qualitySizes).length ? { qualitySizes } : {}),
    ...(hasAuthFee
      ? { fee: snap.isPaidAlbum ? 4 : snap.isVip ? 1 : 0 }
      : {}),
  });
}

const qqQualityProbeInflight = new Map<number, Promise<boolean>>();

/** 按需提取单首 QQ 音乐歌曲的真实可选音质（缺索引时同平台原生回查 songmid，走 10 分钟缓存 /song/quality） */
export async function probeQqTrackQuality(
  trackId: number,
  fallbackMeta?: { name?: string; artist?: string; duration?: number },
): Promise<boolean> {
  if (!trackId) return false;
  const existing = getQqTrackById(trackId);
  if (existing?.qualitiesProbed) return true;
  const inflight = qqQualityProbeInflight.get(trackId);
  if (inflight) return inflight;
  const job = (async () => {
    let item = existing;
    if (!item?.songmid && fallbackMeta?.name) {
      const kw = `${fallbackMeta.artist || ""} ${fallbackMeta.name}`.trim();
      const hits = await qqSearchSongs(kw, 5).catch(() => []);
      const exact =
        hits.find((h) => h.id === trackId) ??
        (fallbackMeta.duration && fallbackMeta.duration > 5
          ? hits.find((h) => h.duration > 5 && Math.abs(h.duration - fallbackMeta.duration!) <= 6)
          : null) ??
        hits[0];
      if (exact?.songmid) {
        item = { ...exact, id: trackId };
        registerQqTrack(item);
        if (item.qualitiesProbed) return true;
      }
    }
    if (!item?.songmid) return false;
    const res = await qqApi<{ result?: number; data?: Record<string, QqQualitySnapshot> }>("/song/quality", {
      songmid: item.songmid,
    });
    const snap = res?.result === 100 ? res.data?.[item.songmid] : undefined;
    if (!snap) return false;
    applyQqQualitySnapshot(trackId, snap);
    return true;
  })().finally(() => {
    qqQualityProbeInflight.delete(trackId);
  });
  qqQualityProbeInflight.set(trackId, job);
  return job;
}

/** 批量预取当前屏 QQ 曲目真实可选音质（单次请求最多 20 首） */
export async function prefetchQqTrackQualities(
  tracks: Array<{ id: number; name?: string; artist?: string; duration?: number }>,
): Promise<boolean> {
  const byMid = new Map<string, number>();
  const missingIndex: Array<{ id: number; name?: string; artist?: string; duration?: number }> = [];
  for (const t of tracks) {
    if (!t?.id || platformOfTrackId(t.id) !== "qq") continue;
    const item = getQqTrackById(t.id);
    if (item?.qualitiesProbed) continue;
    if (item?.songmid) {
      if (!byMid.has(item.songmid) && byMid.size < 20) byMid.set(item.songmid, t.id);
    } else if (t.name && missingIndex.length < 3) {
      missingIndex.push(t);
    }
  }
  let updated = false;
  if (byMid.size > 0) {
    const res = await qqApi<{ result?: number; data?: Record<string, QqQualitySnapshot> }>("/song/quality", {
      songmid: [...byMid.keys()].join(","),
    });
    if (res?.result === 100 && res.data) {
      for (const [mid, tid] of byMid.entries()) {
        const snap = res.data[mid];
        if (snap) {
          applyQqQualitySnapshot(tid, snap);
          updated = true;
        }
      }
    }
  }
  if (missingIndex.length) {
    const settled = await Promise.all(missingIndex.map((t) => probeQqTrackQuality(t.id, t)));
    if (settled.some(Boolean)) updated = true;
  }
  return updated;
}

const kugouQualityProbeInflight = new Map<number, Promise<boolean>>();

interface KugouPrivQualityItem {
  quality?: string;
  exists?: boolean;
  size?: number;
  privilege?: number;
  pay_type?: number;
  need_vip?: boolean;
  obtainable?: boolean;
  free_listen?: boolean;
}

type KugouPrivRow = {
  hash?: string;
  qualities?: KugouPrivQualityItem[];
  list?: KugouPrivQualityItem[];
  album_id?: string;
  album_audio_id?: string;
};

function applyKugouPrivilegeEntry(trackId: number, entry: KugouPrivRow) {
  const cur = getKugouTrackById(trackId);
  const items = Array.isArray(entry.qualities) ? entry.qualities : Array.isArray(entry.list) ? entry.list : null;
  if (!cur || !items) return;
  const byQ = new Map<string, KugouPrivQualityItem>();
  for (const q of items) {
    if (q?.quality) byQ.set(q.quality, q);
  }
  const q128 = byQ.get("128");
  const hasHires = Boolean(byQ.get("high")?.exists);
  const hasFlac = Boolean(byQ.get("flac")?.exists);
  const has320 = Boolean(byQ.get("320")?.exists);
  const has128 = q128 ? Boolean(q128.exists) : true;
  const qualitySizes: Record<string, number> = { ...(cur.qualitySizes ?? {}) };
  if (hasHires && (byQ.get("high")?.size || 0) > 0) qualitySizes.hires = Number(byQ.get("high")!.size);
  if (hasFlac && (byQ.get("flac")?.size || 0) > 0) qualitySizes.flac = Number(byQ.get("flac")!.size);
  if (has320 && (byQ.get("320")?.size || 0) > 0) qualitySizes.high = Number(byQ.get("320")!.size);
  if (has128 && (q128?.size || 0) > 0) qualitySizes["128"] = Number(q128!.size);
  const q128Priv = Number(q128?.privilege ?? -1);
  const q128PayType = Number(q128?.pay_type ?? -1);
  // 128k 实测规律：obtainable=true / free_listen=true / privilege=0 / (privilege=8 && pay_type=0) 均可免 VIP 完整播放
  const probedFree = Boolean(
    q128?.exists &&
      (q128.obtainable === true ||
        q128.free_listen === true ||
        q128Priv === 0 ||
        (q128Priv === 8 && q128PayType === 0)),
  );
  const probedVip = Boolean(
    q128?.exists &&
      !probedFree &&
      (q128Priv >= 10 || (q128PayType === 3 && q128.need_vip === true && q128Priv !== 8)),
  );
  registerKugouTrack({
    ...cur,
    ...(entry.album_id && !cur.albumId ? { albumId: String(entry.album_id) } : {}),
    ...(entry.album_audio_id && !cur.albumAudioId ? { albumAudioId: String(entry.album_audio_id) } : {}),
    qualitiesProbed: true,
    hasHires,
    hasFlac,
    has320,
    has128,
    ...(Object.keys(qualitySizes).length ? { qualitySizes } : {}),
    ...(probedFree
      ? { isVipTrack: false, fee: 0 }
      : probedVip && cur.fee !== 4
        ? { isVipTrack: true, fee: 1 }
        : {}),
  });
}

/** 按需调用酷狗 /privilege/lite 获取单曲真实可选音质（Hi-Res / FLAC / 320k / 128k 与真实文件大小） */
export async function probeKugouTrackQuality(
  trackId: number,
  fallbackMeta?: { name?: string; artist?: string; duration?: number },
): Promise<boolean> {
  if (!trackId) return false;
  const existing = getKugouTrackById(trackId);
  if (existing?.qualitiesProbed) return true;
  const inflight = kugouQualityProbeInflight.get(trackId);
  if (inflight) return inflight;
  const job = (async () => {
    let item = existing;
    if (!item?.hash && fallbackMeta?.name) {
      const kw = `${fallbackMeta.artist || ""} ${fallbackMeta.name}`.trim();
      const hits = await kugouSearchSongs(kw, 5).catch(() => []);
      const exact =
        hits.find((h) => h.id === trackId) ??
        (fallbackMeta.duration && fallbackMeta.duration > 5
          ? hits.find((h) => h.duration > 5 && Math.abs(h.duration - fallbackMeta.duration!) <= 6)
          : null) ??
        hits[0];
      if (exact?.hash) {
        item = { ...exact, id: trackId };
        registerKugouTrack(item);
      }
    }
    if (!item?.hash) return false;
    const res = await kgApi<{
      status?: number;
      quality_vip?: KugouPrivRow[];
      data?: KugouPrivRow[];
    }>(
      "/privilege/lite",
      {
        hash: item.hash,
        ...(item.albumId ? { album_id: item.albumId } : {}),
        qualities: "128,320,flac,high",
      },
      true,
    );
    const list = Array.isArray(res?.quality_vip) ? res.quality_vip : Array.isArray(res?.data) ? res.data : [];
    const hit = list.find((d) => String(d?.hash || "").toUpperCase() === item!.hash.toUpperCase()) ?? list[0];
    if (!(hit?.qualities?.length || hit?.list?.length)) return false;
    applyKugouPrivilegeEntry(trackId, hit);
    return true;
  })().finally(() => {
    kugouQualityProbeInflight.delete(trackId);
  });
  kugouQualityProbeInflight.set(trackId, job);
  return job;
}

/** 批量预取当前屏酷狗曲目真实可选音质（单次 /privilege/lite 最多 15 首） */
export async function prefetchKugouTrackQualities(
  tracks: Array<{ id: number; name?: string; artist?: string; duration?: number }>,
): Promise<boolean> {
  const items: KugouTrackItem[] = [];
  const seen = new Set<string>();
  for (const t of tracks) {
    if (!t?.id || platformOfTrackId(t.id) !== "kugou") continue;
    const item = getKugouTrackById(t.id);
    if (!item?.hash || item.qualitiesProbed) continue;
    const key = item.hash.toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(item);
    if (items.length >= 15) break;
  }
  if (!items.length) return false;
  const res = await kgApi<{
    status?: number;
    quality_vip?: KugouPrivRow[];
    data?: KugouPrivRow[];
  }>(
    "/privilege/lite",
    {
      hash: items.map((i) => i.hash).join(","),
      album_id: items.map((i) => i.albumId || "0").join(","),
      qualities: "128,320,flac,high",
    },
    true,
  );
  const rows = Array.isArray(res?.quality_vip) ? res.quality_vip : Array.isArray(res?.data) ? res.data : [];
  if (!rows.length) return false;
  const idByHash = new Map<string, number>();
  for (const it of items) idByHash.set(it.hash.toUpperCase(), it.id);
  let updated = false;
  for (const row of rows) {
    const tid = idByHash.get(String(row?.hash || "").toUpperCase());
    if (tid !== undefined && (row?.qualities?.length || row?.list?.length)) {
      applyKugouPrivilegeEntry(tid, row);
      updated = true;
    }
  }
  return updated;
}

export async function qqResolveAudio(
  item: QqTrackItem,
  preferredQuality?: string,
  allowRefreshRetry = true,
): Promise<{
  url: string | null;
  trial?: boolean;
  trialStart?: number;
  trialEnd?: number;
  fullDuration?: number;
  qualityKey?: string;
  requestedQualityKey?: string;
  qualityLabel?: string;
  authExpired?: boolean;
  noPreview?: boolean;
  tierDemoted?: boolean;
  needsTierRecheck?: boolean;
}> {
  const menu = getAltTrackQualityMenu("qq", item.id);
  const tierNow = getCachedAltAccountTier("qq");
  const pref = preferredQuality ?? menu.activeKey ?? (tierNow === "none" ? "128" : "flac");
  // 单次请求直连 _qq_api /song/url?type=auto：原生支持 master/hires/flac/320/128/m4a，无完整版时自动回退原生 RS02 试听，并顺带返回单曲真实音质快照
  const res = await qqApi<{
    result?: number;
    data?: string;
    trial?: boolean;
    trialStart?: number;
    trialEnd?: number;
    fullDuration?: number;
    quality?: string;
    requestedQuality?: string;
    qualityLabel?: string;
    noPreview?: boolean;
    qualities?: QqQualitySnapshot;
  }>("/song/url", {
    id: item.songmid,
    type: "auto",
    preferred: pref,
    preview: 1,
  });
  if (res?.qualities) {
    applyQqQualitySnapshot(item.id, res.qualities);
  }
  if (res?.result === 100 && typeof res.data === "string" && res.data.startsWith("http")) {
    const trial = Boolean(res.trial);
    const snap = res.qualities;
    const isPaidAlbum = item.fee === 4 || Boolean(snap?.isPaidAlbum);
    // 若真实 VIP/SVIP 账号在非付费数字专辑上拿到了试听片段，先校验刷新登录态重试一次再定论，防过期票据误降权 VIP
    if (trial && !isPaidAlbum && tierNow !== "none" && allowRefreshRetry && loadMultiAuth().accounts.qq.connected) {
      const prevCookie = loadMultiAuth().accounts.qq.cookie || "";
      const refreshed = await refreshQqSession();
      if (refreshed === "ok") {
        const nextCookie = loadMultiAuth().accounts.qq.cookie || "";
        if (nextCookie && nextCookie !== prevCookie) {
          return qqResolveAudio(item, preferredQuality, false);
        }
      }
    }
    if (!trial && loadMultiAuth().accounts.qq.sessionExpired) {
      markPlatformSessionExpired("qq", false);
    }
    const requestedVipQuality = pref === "flac" || pref === "320";
    const trackHasRequestedVip = Boolean(
      snap && ((pref === "flac" && snap.hasFlac) || (pref === "320" && snap.has320)),
    );
    const downgradedToFree = res.quality === "128" || res.quality === "m4a";
    // 单曲缺源/版权特殊/SVIP 档降落到 VIP 档绝不直接秒杀整号绿钻/SVIP 缓存，改为通知上层异步核验 /user/vip
    const needsTierRecheck = Boolean(
      !isPaidAlbum &&
        tierNow !== "none" &&
        (trial || (requestedVipQuality && trackHasRequestedVip && downgradedToFree)),
    );
    const actualKey = res.quality || (trial ? "128" : pref);
    const label = res.qualityLabel || (trial ? "试听" : "标准");
    // QQ RS02 试听片段实测始终从 0:00 起播，绝不使用 b_30s 偏移歌词
    const trialEnd = Number(res.trialEnd ?? snap?.trialEnd ?? 0);
    const fullDuration = Number(res.fullDuration ?? snap?.duration ?? item.duration ?? 0);
    return {
      url: res.data,
      trial,
      ...(trial ? { trialStart: 0 } : {}),
      ...(trial && trialEnd > 5 ? { trialEnd } : {}),
      ...(fullDuration > 5 ? { fullDuration } : {}),
      qualityKey: actualKey,
      requestedQualityKey: pref,
      qualityLabel: label,
      ...(needsTierRecheck ? { needsTierRecheck: true } : {}),
    };
  }
  const noPreview = Boolean(res?.noPreview);
  // 非会员曲目已明确无试听片段（sizeTry===0），直接速返，不再无意义串行刷新 QQ 会话
  if (noPreview && tierNow === "none") {
    return { url: null, noPreview: true };
  }
  // 无可用地址且 QQ 已登录：当场校验登录态（有新 musickey 才重试，确认 301 才报 authExpired，VIP 无试听曲目不误报）
  if (allowRefreshRetry && loadMultiAuth().accounts.qq.connected) {
    const prevCookie = loadMultiAuth().accounts.qq.cookie || "";
    const refreshed = await refreshQqSession();
    if (refreshed === "ok") {
      const nextCookie = loadMultiAuth().accounts.qq.cookie || "";
      if (nextCookie && nextCookie !== prevCookie) {
        return qqResolveAudio(item, preferredQuality, false);
      }
      return { url: null, authExpired: false, ...(noPreview ? { noPreview: true } : {}) };
    }
    if (refreshed === "expired") {
      return { url: null, authExpired: true };
    }
  }
  return { url: null, ...(noPreview ? { noPreview: true } : {}) };
}

export async function qqFetchLyric(
  songmid: string,
  songid?: number,
  meta?: { songName?: string; singerName?: string; albumName?: string; interval?: number },
): Promise<{ qrc?: string; lyric?: string; trans?: string } | null> {
  const res = await qqApi<{ result?: number; data?: { qrc?: string; lyric?: string; trans?: string } }>("/lyric", {
    songmid,
    ...(songid && songid > 0 ? { songid } : {}),
    ...(meta?.songName ? { songName: meta.songName } : {}),
    ...(meta?.singerName ? { singerName: meta.singerName } : {}),
    ...(meta?.albumName ? { albumName: meta.albumName } : {}),
    ...(meta?.interval && meta.interval > 0 ? { interval: Math.floor(meta.interval) } : {}),
  });
  if (res?.result !== 100 || !res.data) return null;
  const qrc = typeof res.data.qrc === "string" && res.data.qrc.trim() ? res.data.qrc : undefined;
  const lyric = typeof res.data.lyric === "string" && res.data.lyric.trim() ? res.data.lyric : undefined;
  const trans = typeof res.data.trans === "string" && res.data.trans.trim() ? res.data.trans : undefined;
  if (!qrc && !lyric) return null;
  return { qrc, lyric, trans };
}

export async function qqLikeSong(
  trackId: number,
  liked: boolean,
  fallbackMeta?: { name?: string; artist?: string },
  allowRefreshRetry = true,
): Promise<{ ok: boolean; error?: string; authRequired?: boolean }> {
  const acc = loadMultiAuth().accounts.qq;
  if (!acc.connected && !qqUinFromAuth()) return { ok: false, authRequired: true, error: "请先登录 QQ 音乐账号" };
  let item = getQqTrackById(trackId);
  if (!item?.songmid && fallbackMeta?.name) {
    const kw = `${fallbackMeta.name} ${fallbackMeta.artist || ""}`.trim();
    const hits = await qqSearchSongs(kw, 5).catch(() => []);
    const hit = hits.find((h) => h.id === trackId) ?? hits[0];
    if (hit?.songmid) {
      item = { ...hit, id: trackId };
      registerQqTrack(item);
    }
  }
  if (!item?.songmid) return { ok: false, error: "缺少 QQ 音乐歌曲标识，无法同步云端收藏" };
  const dirid = 201;
  const endpoint = liked ? "/songlist/add" : "/songlist/remove";
  const res = await qqApi<{ result?: number; errMsg?: string }>(endpoint, {
    ...(liked
      ? { mid: item.songmid, ...(item.songid ? { songid: String(item.songid) } : {}) }
      : { ...(item.songid ? { id: String(item.songid) } : {}), mid: item.songmid }),
    dirid,
    _: Date.now(),
  });
  if (res?.result === 100) return { ok: true };
  if (res?.result === 301) {
    if (allowRefreshRetry) {
      const refreshed = await refreshQqSession();
      if (refreshed === "ok") {
        return qqLikeSong(trackId, liked, fallbackMeta, false);
      }
      if (refreshed === "expired") {
        return { ok: false, authRequired: true, error: "QQ 音乐登录已失效，请重新登录" };
      }
    }
    return { ok: false, authRequired: true, error: res.errMsg || "QQ 音乐登录已失效，请重新登录" };
  }
  if (!res || res.result === 503) {
    return { ok: false, error: res?.errMsg || "QQ 音乐网络超时，请检查网络连接" };
  }
  return {
    ok: false,
    error: res.errMsg || (liked ? "QQ 音乐云端写入「我喜欢」失败" : "QQ 音乐云端取消「我喜欢」失败"),
  };
}

/* ============================================================================
 * Spotify 客户端适配器（直连本机 /sp -> walnut-spotify-api 3014 端口）
 * ========================================================================== */

export interface SpotifyTrackItem {
  /** 前端唯一数字 ID（-2_000_000_000 ~ -2_899_999_999） */
  id: number;
  trackId: string;
  name: string;
  artist: string;
  album: string;
  cover?: string;
  duration: number;
}

export interface SpotifyPlaylistItem {
  id: string;
  name: string;
  count: number;
  cover?: string;
  subtitle?: string;
  owned?: boolean;
}

export interface SpotifyUserStatus {
  signedIn: boolean;
  user?: {
    id: string;
    nickname: string;
    avatarUrl?: string;
    premium?: boolean;
  } | null;
}

export function spotifyIdToNum(trackId: string): number {
  return -(2_000_000_000 + (fnv1a32(`sp:${trackId}`) % 900_000_000));
}

const spotifyTrackIndex = new Map<number, SpotifyTrackItem>();

export function registerSpotifyTrack(item: SpotifyTrackItem) {
  hydrateAltTrackIndexOnce();
  spotifyTrackIndex.set(item.id, item);
  schedulePersistAltTrackIndex();
}

export function getSpotifyTrackById(id: number): SpotifyTrackItem | undefined {
  hydrateAltTrackIndexOnce();
  return spotifyTrackIndex.get(id);
}

type SpotifyOpResponse<T = any> =
  | { ok: true; data: T }
  | { ok: false; error?: { code?: string; message?: string; reason?: string } };

async function spOp<T = any>(operation: string, params: Record<string, unknown> = {}): Promise<SpotifyOpResponse<T>> {
  try {
    const res = await fetch("/sp/op", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operation, params }),
      credentials: "omit",
    });
    if (!res.ok) return { ok: false, error: { code: "network", message: `Spotify 本机服务异常 (${res.status})` } };
    return (await res.json()) as SpotifyOpResponse<T>;
  } catch {
    return { ok: false, error: { code: "network", message: "无法连接本机 Spotify 服务 (3014)" } };
  }
}

export async function spQuery<T = any>(name: string, variables: Record<string, unknown> = {}): Promise<T | null> {
  const res = await spOp<T>("query", { name, variables });
  return res.ok ? res.data : null;
}

export function spExtractId(uri: unknown, kind: "track" | "playlist" | "album" | "artist"): string {
  if (typeof uri !== "string") return "";
  const m = new RegExp(`^spotify:(?:user:[^:]+:)?${kind}:([0-9A-Za-z]{22})$`).exec(uri);
  return m ? m[1] : "";
}

export function spBestPic(sources?: Array<{ url?: string; width?: number | null }>): string | undefined {
  if (!Array.isArray(sources)) return undefined;
  let best: { url?: string; width?: number | null } | null = null;
  for (const s of sources) {
    if (s?.url && (!best || (s.width ?? 0) > (best.width ?? 0))) best = s;
  }
  return best?.url;
}

export function spPlainHtml(raw?: string): string {
  return String(raw || "")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|#x27|#39);/g, (_m, k: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#x27": "'", "#39": "'" })[k] ?? "");
}

export function mapRawSpotifyTrack(raw: any, fallbackUri?: string): SpotifyTrackItem | null {
  if (!raw || (raw.__typename && raw.__typename !== "Track")) return null;
  const trackId = spExtractId(raw.uri || fallbackUri, "track");
  const name = String(raw.name || "").trim();
  if (!trackId || !name) return null;
  const artistRows = [
    ...(raw.artists?.items ?? []),
    ...(raw.firstArtist?.items ?? []),
    ...(raw.otherArtists?.items ?? []),
  ];
  const artists = [...new Set(artistRows.map((a: any) => String(a?.profile?.name || "").trim()).filter(Boolean))];
  const album = String(raw.albumOfTrack?.name || "").trim();
  const cover = spBestPic(raw.albumOfTrack?.coverArt?.sources);
  const ms = Number(raw.duration?.totalMilliseconds ?? raw.trackDuration?.totalMilliseconds ?? 0);
  const item: SpotifyTrackItem = {
    id: spotifyIdToNum(trackId),
    trackId,
    name,
    artist: artists.join(" / ") || "Spotify",
    album,
    cover,
    duration: Number.isFinite(ms) && ms > 0 ? ms / 1000 : 0,
  };
  registerSpotifyTrack(item);
  return item;
}

function mapRawSpotifyPlaylist(raw: any): SpotifyPlaylistItem | null {
  if (!raw || (raw.__typename && raw.__typename !== "Playlist")) return null;
  const id = spExtractId(raw.uri, "playlist");
  const name = String(raw.name || "").trim();
  if (!id || !name) return null;
  const cover = spBestPic(raw.images?.items?.[0]?.sources);
  const desc = spPlainHtml(raw.description);
  const owner = String(raw.ownerV2?.data?.name || "").trim();
  const ownerUsername = String(raw.ownerV2?.data?.username || raw.ownerV2?.data?.id || "").trim().toLowerCase();
  const curSpUid = String(loadMultiAuth().accounts.spotify.uid || "").trim().toLowerCase();
  const owned = Boolean(
    raw.currentUserCapabilities?.canAdministratePermissions === true ||
      (curSpUid && ownerUsername && curSpUid === ownerUsername),
  );
  return {
    id,
    name,
    count: Number(raw.content?.totalCount || 0),
    cover,
    subtitle: desc || (owner && owner !== "Spotify" ? `by ${owner}` : "Spotify"),
    owned,
  };
}

export async function spotifyLoginStart(): Promise<{ key: string; expiresInMs: number; authUrl?: string } | null> {
  const res = await spOp<{ key: string; expiresInMs: number; authUrl?: string }>("login_start");
  if (!res.ok || !res.data?.key) return null;
  await spOp("login_open", { key: res.data.key });
  return res.data;
}

export async function spotifyLoginCheck(key: string): Promise<{
  state: "waiting" | "approved" | "expired" | "error";
  user?: { id: string; nickname: string; avatarUrl?: string; premium?: boolean };
  message?: string;
}> {
  const res = await spOp<any>("login_check", { key });
  if (!res.ok) return { state: "error", message: res.error?.message || "Spotify 授权检查失败" };
  const raw = res.data ?? { state: "waiting" };
  // 后端 spotifyApiBridge.cjs 成功时返回 state: "confirmed"，统一映射为 "approved" 并补全 user 信息
  if (raw.state === "confirmed" || raw.state === "approved") {
    let user = raw.user;
    if (!user) {
      const st = await spotifyLoginStatus(false);
      if (st.signedIn && st.user) user = st.user;
    }
    return { state: "approved", user };
  }
  return raw;
}

export async function spotifyLoginCancel(key?: string): Promise<void> {
  await spOp("login_cancel", key ? { key } : {});
}

export async function spotifyLoginStatus(verify = false): Promise<SpotifyUserStatus & { reachable?: boolean }> {
  const res = await spOp<any>("login_status", verify ? { verify: true } : {});
  if (!res.ok) return { signedIn: false, user: null, reachable: false };
  const d = res.data;
  if (!d) return { signedIn: false, user: null, reachable: true };
  // 兼容 spotifyApiBridge.cjs 返回的扁平对象 { id, nickname, avatarUrl, vipType, premium } 与嵌套对象 { signedIn, user }
  if (typeof d.signedIn === "boolean") {
    return { signedIn: d.signedIn, user: d.user ?? null, reachable: true };
  }
  const user = {
    id: String(d.id || ""),
    nickname: String(d.nickname || "Spotify 用户"),
    avatarUrl: typeof d.avatarUrl === "string" ? d.avatarUrl : undefined,
    premium: Boolean(d.premium ?? Number(d.vipType || 0) > 0),
  };
  return { signedIn: Boolean(user.id), user: user.id ? user : null, reachable: true };
}

export async function spotifyLogout(): Promise<void> {
  await spOp("logout");
}

export async function spotifyFetchUserPlaylists(): Promise<SpotifyPlaylistItem[]> {
  const data = await spQuery<any>("libraryV3", {
    filters: ["Playlists"],
    order: null,
    textFilter: "",
    features: [],
    limit: 50,
    offset: 0,
    flatten: true,
    expandedFolders: [],
    folderUri: null,
    includeFoldersWhenFlattening: true,
  });
  const rows = data?.me?.libraryV3?.items ?? [];
  return rows.map((r: any) => mapRawSpotifyPlaylist(r?.item?.data)).filter((x: any): x is SpotifyPlaylistItem => Boolean(x));
}

export async function spotifyFetchPlaylistTracks(playlistId: string, maxTracks = 3000): Promise<SpotifyTrackItem[]> {
  const out: SpotifyTrackItem[] = [];
  const seen = new Set<string>();
  const PAGE = 100;
  for (let offset = 0; offset < maxTracks; offset += PAGE) {
    const data = await spQuery<any>("fetchPlaylist", {
      uri: `spotify:playlist:${playlistId}`,
      offset,
      limit: Math.min(PAGE, maxTracks - offset),
      enableWatchFeedEntrypoint: false,
    });
    const content = data?.playlistV2?.content;
    const rows = Array.isArray(content?.items) ? content.items : [];
    for (const row of rows) {
      const mapped = mapRawSpotifyTrack(row?.itemV2?.data);
      if (!mapped || seen.has(mapped.trackId)) continue;
      seen.add(mapped.trackId);
      out.push(mapped);
    }
    const total = Number(content?.totalCount ?? 0);
    if (rows.length < PAGE || (total > 0 && offset + rows.length >= total)) break;
  }
  return out;
}

export async function spotifyFetchLikedTracks(maxTracks = 3000): Promise<SpotifyTrackItem[]> {
  const out: SpotifyTrackItem[] = [];
  const seen = new Set<string>();
  const PAGE = 200;
  for (let offset = 0; offset < maxTracks; offset += PAGE) {
    const data = await spQuery<any>("fetchLibraryTracks", {
      offset,
      limit: Math.min(PAGE, maxTracks - offset),
    });
    const tracks = data?.me?.library?.tracks;
    const rows = Array.isArray(tracks?.items) ? tracks.items : [];
    for (const row of rows) {
      const mapped = mapRawSpotifyTrack(row?.track?.data, row?.track?._uri);
      if (!mapped || seen.has(mapped.trackId)) continue;
      seen.add(mapped.trackId);
      out.push(mapped);
    }
    const total = Number(tracks?.totalCount ?? 0);
    if (rows.length < PAGE || (total > 0 && offset + rows.length >= total)) break;
  }
  return out;
}

export async function spotifyLikeSong(
  trackId: number,
  liked: boolean,
  fallbackMeta?: { name?: string; artist?: string },
): Promise<{ ok: boolean; error?: string; authRequired?: boolean }> {
  const acc = loadMultiAuth().accounts.spotify;
  if (!acc.connected) return { ok: false, authRequired: true, error: "请先登录 Spotify 账号" };
  let item = getSpotifyTrackById(trackId);
  if (!item?.trackId && fallbackMeta?.name) {
    const kw = `${fallbackMeta.name} ${fallbackMeta.artist || ""}`.trim();
    const hits = await spotifySearchSongs(kw, 5).catch(() => []);
    const hit = hits.find((h) => h.id === trackId) ?? hits[0];
    if (hit?.trackId) {
      item = { ...hit, id: trackId };
      registerSpotifyTrack(item);
    }
  }
  if (!item?.trackId) return { ok: false, error: "缺少 Spotify 曲目 URI，无法同步云端收藏" };
  const res = await spOp<boolean>("library", {
    uri: `spotify:track:${item.trackId}`,
    saved: liked,
  });
  if (res.ok) return { ok: true };
  if (res.error?.code === "auth-required") {
    markPlatformSessionExpired("spotify", true);
    return { ok: false, authRequired: true, error: "Spotify 登录已过期，请重新授权" };
  }
  return { ok: false, error: res.error?.message || "Spotify 云端收藏同步失败（请确认代理连接正常）" };
}

export async function spotifySearchSongs(keywords: string, limit = 24): Promise<SpotifyTrackItem[]> {
  const q = keywords.trim();
  if (!q) return [];
  const data = await spQuery<any>("searchTracks", {
    searchTerm: q,
    offset: 0,
    limit: Math.min(limit, 50),
    includePreReleases: false,
    numberOfTopResults: 20,
    includeAudiobooks: false,
    includeAuthors: false,
  });
  const rows = data?.searchV2?.tracksV2?.items ?? [];
  return rows.map((r: any) => mapRawSpotifyTrack(r?.item?.data)).filter((x: any): x is SpotifyTrackItem => Boolean(x));
}

const SP_MADE_FOR_YOU_URI = "spotify:page:0JQ5DAt0tbjZptfcdMSKl3";
const SP_CHARTS_PAGE_URI = "spotify:page:0JQ5DAudkNjCgYMM0TZXDw";

function spExtractPlaylistsFromSections(sections: any[], limit = 18): SpotifyPlaylistItem[] {
  const out: SpotifyPlaylistItem[] = [];
  const seen = new Set<string>();
  for (const sec of sections ?? []) {
    for (const card of sec?.sectionItems?.items ?? []) {
      const pl = mapRawSpotifyPlaylist(card?.content?.data);
      if (!pl || seen.has(pl.id)) continue;
      seen.add(pl.id);
      out.push(pl);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

export async function spotifyFetchMadeForYou(limit = 12): Promise<SpotifyPlaylistItem[]> {
  const data = await spQuery<any>("browsePage", {
    uri: SP_MADE_FOR_YOU_URI,
    pagePagination: { offset: 0, limit: 20 },
    sectionPagination: { offset: 0, limit: 15 },
    browseEndUserIntegration: "INTEGRATION_WEB_PLAYER",
    includeEpisodeContentRatingsV2: true,
  });
  return spExtractPlaylistsFromSections(data?.browse?.sections?.items ?? [], limit);
}

export async function spotifyFetchHomePlaylists(limit = 18): Promise<SpotifyPlaylistItem[]> {
  const data = await spQuery<any>("home", {
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Shanghai",
    sp_t: "",
  });
  return spExtractPlaylistsFromSections(data?.home?.sectionContainer?.sections?.items ?? [], limit);
}

export async function spotifyFetchCharts(limit = 16): Promise<SpotifyPlaylistItem[]> {
  const data = await spQuery<any>("browsePage", {
    uri: SP_CHARTS_PAGE_URI,
    pagePagination: { offset: 0, limit: 20 },
    sectionPagination: { offset: 0, limit: 15 },
    browseEndUserIntegration: "INTEGRATION_WEB_PLAYER",
    includeEpisodeContentRatingsV2: true,
  });
  const list = spExtractPlaylistsFromSections(data?.browse?.sections?.items ?? [], limit);
  if (list.length) return list;
  return spotifyFetchHomePlaylists(limit);
}

export async function spotifyFetchRadioTracks(seedTrackId: number, limit = 30): Promise<SpotifyTrackItem[]> {
  const item = getSpotifyTrackById(seedTrackId);
  if (!item?.trackId) return [];
  const res = await spOp<{ uri?: string } | null>("radio", { id: item.trackId });
  const pid = spExtractId(res.ok ? res.data?.uri : "", "playlist");
  if (!pid) return [];
  return spotifyFetchPlaylistTracks(pid, limit);
}

let spMadeCache: { items: SpotifyPlaylistItem[]; at: number } | null = null;

export async function spotifyFetchRecommend(): Promise<SpotifyTrackItem[]> {
  const made =
    spMadeCache && Date.now() - spMadeCache.at < 15 * 60_000
      ? spMadeCache.items
      : await spotifyFetchMadeForYou(4);
  if (made.length) spMadeCache = { items: made, at: Date.now() };
  for (const pl of made) {
    const tracks = await spotifyFetchPlaylistTracks(pl.id, 36);
    if (tracks.length) return tracks;
  }
  const home = await spotifyFetchHomePlaylists(4);
  for (const pl of home) {
    const tracks = await spotifyFetchPlaylistTracks(pl.id, 36);
    if (tracks.length) return tracks;
  }
  return spotifyFetchLikedTracks(36);
}

export function parseSpotifyFormatQuality(
  format: string | undefined,
  fallbackKey: string,
): { key: string; label: string } {
  const fmt = String(format || "").toUpperCase();
  if (/320|256/.test(fmt)) return { key: "very_high", label: "极高" };
  if (/160/.test(fmt)) return { key: "high", label: "高品" };
  if (/96|128/.test(fmt)) return { key: "normal", label: "标准" };
  const labelMap: Record<string, string> = { very_high: "极高", high: "高品", normal: "标准" };
  return { key: fallbackKey, label: labelMap[fallbackKey] ?? "极高" };
}

export async function spotifyResolveAudio(
  item: SpotifyTrackItem,
  preferredQuality?: string,
): Promise<{
  url: string | null;
  qualityKey?: string;
  requestedQualityKey?: string;
  qualityLabel?: string;
  code?: string;
  message?: string;
  authExpired?: boolean;
  premiumConfirmed?: boolean;
  fullDuration?: number;
}> {
  const pref = preferredQuality ?? getAltPlatformQuality("spotify") ?? "very_high";
  const order = ["very_high", "high", "normal"];
  const startIdx = Math.max(0, order.indexOf(pref));
  const chain = order.slice(startIdx);

  let lastCode: string | undefined;
  let lastMessage: string | undefined;
  for (let i = 0; i < chain.length; i += 1) {
    const stepKey = chain[i];
    const res = await spOp<{ url: string; format: string; premiumConfirmed?: boolean }>("audio", {
      id: item.trackId,
      quality: stepKey,
    });
    if (res.ok) {
      if (res.data?.url) {
        const parsed = parseSpotifyFormatQuality(res.data.format, stepKey);
        return {
          url: res.data.url,
          qualityKey: parsed.key,
          requestedQualityKey: pref,
          qualityLabel: parsed.label,
          ...(res.data.premiumConfirmed ? { premiumConfirmed: true } : {}),
          ...(item.duration > 5 ? { fullDuration: item.duration } : {}),
        };
      }
      return { url: null, requestedQualityKey: pref };
    }
    lastCode = res.error?.code;
    lastMessage = res.error?.message;
    // 仅在某档明确 not-playable 时尝试下一低档（单曲临时降级，绝不改写全局偏好）
    if (lastCode === "not-playable" && i + 1 < chain.length) {
      continue;
    }
    break;
  }

  const authExpired =
    loadMultiAuth().accounts.spotify.connected &&
    /not[-_]?signed|unauth|expired|login|auth/i.test(`${lastCode || ""} ${lastMessage || ""}`);
  if (authExpired) markPlatformSessionExpired("spotify", true);
  return {
    url: null,
    requestedQualityKey: pref,
    code: lastCode,
    message: lastMessage,
    ...(authExpired ? { authExpired: true } : {}),
  };
}

/** 网易云登录态静默续签（调用 /ne/login/refresh 延长 MUSIC_U 有效期） */
export async function refreshNeteaseSession(): Promise<SessionRefreshOutcome> {
  const cookie = localStorage.getItem("cookie");
  if (!cookie) return "skip";
  try {
    const q = new URLSearchParams({ cookie, timestamp: String(Date.now()) });
    const res = await fetch(`/ne/login/refresh?${q.toString()}`, { credentials: "include" });
    if (!res.ok && res.status >= 500) return "network";
    const json = (await res.json().catch(() => null)) as { code?: number; cookie?: string } | null;
    if (!json) return "network";
    if (json.code === 200) {
      if (json.cookie && typeof json.cookie === "string" && json.cookie.includes("MUSIC_U=")) {
        localStorage.setItem("cookie", json.cookie);
      }
      const cur = loadMultiAuth();
      cur.accounts.netease = {
        ...cur.accounts.netease,
        connected: true,
        cookie: localStorage.getItem("cookie") || cookie,
        sessionExpired: false,
        lastRefreshedAt: Date.now(),
      };
      saveMultiAuth(cur);
      return "ok";
    }
    if (json.code === 301 || json.code === 302) {
      markPlatformSessionExpired("netease", true);
      return "expired";
    }
    return "network";
  } catch {
    return "network";
  }
}

const KEEP_ALIVE_MIN_GAP_MS = 2 * 60 * 60_000;
let keepAliveInflight: Promise<MusicPlatform[]> | null = null;

/** 四平台静默保活续签：开机默认仅保活当前主音源（scope="primary"），避免唤醒未使用的 3 个平台服务；打开账号中心时传 "all" */
export async function keepAliveAllPlatformSessions(
  force = false,
  scope: "primary" | "all" = "primary",
): Promise<MusicPlatform[]> {
  if (keepAliveInflight) return keepAliveInflight;
  keepAliveInflight = (async () => {
    const expiredPlats: MusicPlatform[] = [];
    const st = loadMultiAuth();
    const now = Date.now();
    const needsRefresh = (p: MusicPlatform) => {
      if (scope === "primary" && p !== st.primaryPlatform) return false;
      const acc = st.accounts[p];
      if (!acc.connected && !(p === "netease" && localStorage.getItem("cookie"))) return false;
      if (force || acc.sessionExpired) return true;
      return !acc.lastRefreshedAt || now - acc.lastRefreshedAt >= KEEP_ALIVE_MIN_GAP_MS;
    };
    const jobs: Array<Promise<void>> = [];
    if (needsRefresh("netease")) {
      jobs.push(
        refreshNeteaseSession().then((r) => {
          if (r === "expired") expiredPlats.push("netease");
        }),
      );
    }
    if (needsRefresh("kugou")) {
      jobs.push(
        refreshKugouSession().then((r) => {
          if (r === "expired") expiredPlats.push("kugou");
        }),
      );
    }
    if (needsRefresh("qq")) {
      jobs.push(
        refreshQqSession().then((r) => {
          if (r === "expired") expiredPlats.push("qq");
        }),
      );
    }
    if (needsRefresh("spotify")) {
      jobs.push(
        spotifyLoginStatus(true).then((sp) => {
          if (!sp.reachable) return;
          const cur = loadMultiAuth();
          if (sp.signedIn) {
            const u = sp.user;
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
              lastRefreshedAt: Date.now(),
            };
            saveMultiAuth(cur);
          } else if (cur.accounts.spotify.connected) {
            markPlatformSessionExpired("spotify", true);
            expiredPlats.push("spotify");
          }
        }),
      );
    }
    await Promise.allSettled(jobs);
    return expiredPlats;
  })().finally(() => {
    keepAliveInflight = null;
  });
  return keepAliveInflight;
}

export async function spotifyFetchLyric(trackId: string): Promise<string | null> {
  const res = await spOp<{ timed?: boolean; lines?: Array<{ startMs: number; words: string }> } | null>("lyrics", {
    id: trackId,
  });
  if (!res.ok || !res.data?.lines?.length) return null;
  const fmtTs = (ms: number) => {
    const sec = Math.max(0, ms) / 1000;
    const m = Math.floor(sec / 60);
    const s = (sec % 60).toFixed(2).padStart(5, "0");
    return `[${String(m).padStart(2, "0")}:${s}]`;
  };
  return res.data.lines
    .map((l) => (res.data?.timed ? `${fmtTs(l.startMs)}${l.words}` : l.words))
    .join("\n");
}

/** 统一非网易云平台云端红心写回入口（严禁静默本地假收藏） */
export async function syncPlatformLike(
  platform: Exclude<MusicPlatform, "netease">,
  trackId: number,
  liked: boolean,
  fallbackMeta?: { name?: string; artist?: string },
): Promise<{ ok: boolean; error?: string; authRequired?: boolean }> {
  if (platform === "kugou") return kugouLikeSong(trackId, liked, fallbackMeta);
  if (platform === "qq") return qqLikeSong(trackId, liked, fallbackMeta);
  return spotifyLikeSong(trackId, liked, fallbackMeta);
}

/** 酷狗自建歌单移出曲目（真实云端同步，失败绝不假成功） */
export async function kugouRemoveFromPlaylist(
  listid: string,
  globalCollectionId: string | undefined,
  trackId: number,
  fallbackMeta?: { name?: string; artist?: string },
  allowRefreshRetry = true,
): Promise<{ ok: boolean; error?: string; authRequired?: boolean }> {
  const acc = loadMultiAuth().accounts.kugou;
  if (!acc.connected) return { ok: false, authRequired: true, error: "请先登录酷狗音乐账号" };
  if (!listid) return { ok: false, error: "缺少酷狗歌单 listid，无法移出" };

  let item = getKugouTrackById(trackId);
  if (!item?.hash && fallbackMeta?.name) {
    const kw = `${fallbackMeta.name} ${fallbackMeta.artist || ""}`.trim();
    const hits = await kugouSearchSongs(kw, 5).catch(() => []);
    const hit = hits.find((h) => h.id === trackId) ?? hits[0];
    if (hit?.hash) {
      item = { ...hit, id: trackId };
      registerKugouTrack(item);
    }
  }
  if (!item?.hash) return { ok: false, error: "缺少酷狗歌曲哈希，无法定位歌单行号" };
  const hashUpper = item.hash.toUpperCase();

  let fileid = kugouPlaylistRowIds.get(String(listid))?.get(hashUpper);
  if (!fileid) {
    const fresh = await kugouFetchCloudPlaylistTracks(listid, globalCollectionId, false);
    const hit = fresh.find((t) => t.hash.toUpperCase() === hashUpper);
    fileid = hit?.fileid;
    if (!hit) return { ok: true };
  }
  if (!fileid) return { ok: false, error: "未定位到该曲在酷狗歌单中的行号，移出失败" };

  const res = await kgApi<{ status?: number; error_code?: number; errcode?: number; error?: string }>(
    "/playlist/tracks/del",
    { listid, fileids: fileid },
    true,
  );
  const code = Number(res?.error_code ?? res?.errcode ?? (res?.status === 1 ? 0 : -1));
  const ok = Boolean(res && (res.status === 1 || code === 0));
  if (!ok) {
    if (allowRefreshRetry && (code === 20010 || code === 20001 || code === 301)) {
      const r = await refreshKugouSession();
      if (r === "ok") return kugouRemoveFromPlaylist(listid, globalCollectionId, trackId, fallbackMeta, false);
      if (r === "expired") return { ok: false, authRequired: true, error: "酷狗登录态已失效，请重新登录" };
    }
    return {
      ok: false,
      error: res ? `酷狗歌单移出失败(${code}${res.error ? `: ${res.error}` : ""})` : "酷狗接口无响应或网络超时",
    };
  }
  kugouPlaylistRowIds.get(String(listid))?.delete(hashUpper);
  return { ok: true };
}

/** QQ 音乐自建歌单移出曲目（走真实 QIMEI + Android musicu 双通道） */
export async function qqRemoveFromPlaylist(
  dirid: number,
  trackId: number,
  fallbackMeta?: { name?: string; artist?: string },
  allowRefreshRetry = true,
): Promise<{ ok: boolean; error?: string; authRequired?: boolean }> {
  const acc = loadMultiAuth().accounts.qq;
  if (!acc.connected && !qqUinFromAuth()) return { ok: false, authRequired: true, error: "请先登录 QQ 音乐账号" };
  if (!Number.isFinite(dirid) || dirid <= 0) return { ok: false, error: "该 QQ 歌单缺少 dirid，不支持云端编辑" };

  let item = getQqTrackById(trackId);
  if (!item?.songmid && fallbackMeta?.name) {
    const kw = `${fallbackMeta.name} ${fallbackMeta.artist || ""}`.trim();
    const hits = await qqSearchSongs(kw, 5).catch(() => []);
    const hit = hits.find((h) => h.id === trackId) ?? hits[0];
    if (hit?.songmid) {
      item = { ...hit, id: trackId };
      registerQqTrack(item);
    }
  }
  if (!item?.songmid) return { ok: false, error: "缺少 QQ 音乐歌曲标识，无法移出歌单" };

  const res = await qqApi<{ result?: number; errMsg?: string }>("/songlist/remove", {
    ...(item.songid ? { id: String(item.songid) } : {}),
    mid: item.songmid,
    dirid,
    _: Date.now(),
  });
  if (res?.result === 100) return { ok: true };
  if (res?.result === 301) {
    if (allowRefreshRetry) {
      const refreshed = await refreshQqSession();
      if (refreshed === "ok") return qqRemoveFromPlaylist(dirid, trackId, fallbackMeta, false);
      if (refreshed === "expired") return { ok: false, authRequired: true, error: "QQ 音乐登录已失效，请重新登录" };
    }
    return { ok: false, authRequired: true, error: res.errMsg || "QQ 音乐登录已失效，请重新登录" };
  }
  return { ok: false, error: res?.errMsg || "QQ 音乐云端移出歌单失败" };
}

/** Spotify 自建歌单移出曲目（走本机 GraphQL removeFromPlaylist） */
export async function spotifyRemoveFromPlaylist(
  playlistId: string,
  trackId: number,
  fallbackMeta?: { name?: string; artist?: string },
): Promise<{ ok: boolean; error?: string; authRequired?: boolean }> {
  const acc = loadMultiAuth().accounts.spotify;
  if (!acc.connected) return { ok: false, authRequired: true, error: "请先登录 Spotify 账号" };
  if (!playlistId) return { ok: false, error: "缺少 Spotify 歌单 ID" };

  let item = getSpotifyTrackById(trackId);
  if (!item?.trackId && fallbackMeta?.name) {
    const kw = `${fallbackMeta.name} ${fallbackMeta.artist || ""}`.trim();
    const hits = await spotifySearchSongs(kw, 5).catch(() => []);
    const hit = hits.find((h) => h.id === trackId) ?? hits[0];
    if (hit?.trackId) {
      item = { ...hit, id: trackId };
      registerSpotifyTrack(item);
    }
  }
  if (!item?.trackId) return { ok: false, error: "缺少 Spotify 曲目 URI，无法移出歌单" };

  const res = await spOp<boolean>("playlist_edit", {
    id: playlistId,
    action: "remove",
    tracks: [item.trackId],
  });
  if (res.ok) return { ok: true };
  if (res.error?.code === "auth-required") {
    markPlatformSessionExpired("spotify", true);
    return { ok: false, authRequired: true, error: "Spotify 登录已过期，请重新授权" };
  }
  return { ok: false, error: res.error?.message || "Spotify 云端歌单移出失败（可能非本人可编辑歌单）" };
}

/** 统一非网易云自建歌单移出入口 */
export async function syncPlatformPlaylistRemove(opts: {
  platform: Exclude<MusicPlatform, "netease">;
  playlistId: string;
  listid?: string;
  dirid?: number;
  trackId: number;
  fallbackMeta?: { name?: string; artist?: string };
}): Promise<{ ok: boolean; error?: string; authRequired?: boolean }> {
  if (opts.platform === "kugou") {
    return kugouRemoveFromPlaylist(opts.listid || "", opts.playlistId, opts.trackId, opts.fallbackMeta);
  }
  if (opts.platform === "qq") {
    return qqRemoveFromPlaylist(opts.dirid ?? 0, opts.trackId, opts.fallbackMeta);
  }
  return spotifyRemoveFromPlaylist(opts.playlistId, opts.trackId, opts.fallbackMeta);
}

/* ============================================================================
 * 四平台统一「发现音乐」数据接入层（推荐歌单 / 雷达歌单 / 相似推荐 / 排行榜）
 * 独立于具体 UI 形态，后续任意卡片/抽屉/3D 书架展示方案均可直接复用
 * ========================================================================== */

export interface DiscoverTrack {
  id: number;
  platform: MusicPlatform;
  name: string;
  artist: string;
  album: string;
  cover?: string;
  duration: number;
  fee?: number;
}

export interface DiscoverPlaylist {
  platform: MusicPlatform;
  id: string;
  name: string;
  cover?: string;
  trackCount?: number;
  subtitle?: string;
  tag?: string;
}

export interface DiscoverToplist {
  platform: MusicPlatform;
  id: string;
  name: string;
  cover?: string;
  updateText?: string;
  previewTracks: Array<{ name: string; artist: string }>;
}

function compactNeCookie(raw: string | null): string {
  if (!raw) return "";
  const skip = /^(max-age|expires|path|domain|samesite|httponly|secure|priority)$/i;
  const kv = new Map<string, string>();
  for (const part of raw.split(";")) {
    const s = part.trim();
    const eq = s.indexOf("=");
    if (eq <= 0) continue;
    const k = s.slice(0, eq).trim();
    const v = s.slice(eq + 1).trim();
    if (!k || skip.test(k) || (!v && kv.has(k))) continue;
    kv.set(k, v);
  }
  return [...kv.entries()].filter(([, v]) => Boolean(v)).map(([k, v]) => `${k}=${v}`).join("; ");
}

async function neRaw<T = any>(path: string, params: Record<string, string> = {}): Promise<T | null> {
  const q = new URLSearchParams(params);
  const ck = compactNeCookie(localStorage.getItem("cookie"));
  if (ck && !q.has("cookie")) q.set("cookie", ck);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(`/ne${path}${q.toString() ? `?${q.toString()}` : ""}`, { credentials: "omit" });
      if (res.ok) return (await res.json()) as T;
      if (res.status !== 502 && res.status !== 503 && res.status !== 504) return null;
    } catch {
      /* retry once on transient TLS drop */
    }
    if (attempt === 0) await new Promise((r) => window.setTimeout(r, 320));
  }
  return null;
}

function mapNeDiscoverTrack(s: any): DiscoverTrack {
  return {
    id: Number(s.id),
    platform: "netease",
    name: String(s.name || ""),
    artist: (s.ar ?? s.artists ?? []).map((a: any) => a?.name).filter(Boolean).join(" / ") || "未知歌手",
    album: String(s.al?.name ?? s.album?.name ?? ""),
    cover: s.al?.picUrl ?? s.album?.picUrl ?? undefined,
    duration: Number(s.dt ?? s.duration ?? 0) / 1000,
    fee: typeof s.fee === "number" ? s.fee : undefined,
  };
}

/** 1. 四平台「推荐歌单」 */
export async function fetchPlatformRecommendPlaylists(platform: MusicPlatform): Promise<DiscoverPlaylist[]> {
  if (platform === "netease") {
    if (localStorage.getItem("cookie")) {
      const rec = await neRaw<{ recommend?: any[] }>("/recommend/resource", { timestamp: String(Date.now()) });
      if (Array.isArray(rec?.recommend) && rec.recommend.length) {
        return rec.recommend.slice(0, 18).map((p) => ({
          platform: "netease",
          id: String(p.id),
          name: String(p.name || "推荐歌单"),
          cover: p.picUrl || undefined,
          trackCount: Number(p.trackCount || 0) || undefined,
          subtitle: p.copywriter || undefined,
          tag: "个性推荐",
        }));
      }
    }
    const pers = await neRaw<{ result?: any[] }>("/personalized", { limit: "18" });
    return (pers?.result ?? []).map((p) => ({
      platform: "netease",
      id: String(p.id),
      name: String(p.name || "精选歌单"),
      cover: p.picUrl || undefined,
      trackCount: Number(p.trackCount || 0) || undefined,
      subtitle: p.copywriter || undefined,
      tag: "精选",
    }));
  }
  if (platform === "kugou") {
    const res = await kgApi<{ data?: { special_list?: any[]; info?: any[] } }>("/top/playlist", {
      category_id: 0,
      pagesize: 18,
    });
    const list = res?.data?.special_list || res?.data?.info || [];
    return list
      .filter((p) => p && (p.global_collection_id || p.specialid))
      .map((p) => ({
        platform: "kugou",
        id: String(p.global_collection_id || p.specialid),
        name: String(p.specialname || p.name || "酷狗精选歌单"),
        cover: normalizeKugouCover(p.imgurl || p.pic),
        trackCount: Number(p.songcount || p.count || 0) || undefined,
        subtitle: p.intro || p.username || undefined,
        tag: "酷狗精选",
      }));
  }
  if (platform === "qq") {
    const res = await qqApi<{ result?: number; data?: { list?: any[] } }>("/recommend/playlist/u");
    return (res?.data?.list ?? [])
      .filter((p) => p && (p.content_id || p.tid))
      .map((p) => ({
        platform: "qq",
        id: String(p.content_id || p.tid),
        name: String(p.title || "QQ 推荐歌单"),
        cover: p.cover ? String(p.cover).replace(/^http:\/\//i, "https://") : undefined,
        subtitle: p.username ? `by ${p.username}` : undefined,
        tag: "QQ 精选",
      }));
  }
  const sp = await spotifyFetchHomePlaylists(18);
  return sp.map((p) => ({
    platform: "spotify",
    id: p.id,
    name: p.name,
    cover: p.cover,
    trackCount: p.count || undefined,
    subtitle: p.subtitle,
    tag: "Spotify 精选",
  }));
}

/** 2. 四平台「雷达歌单 / 专属电台」 */
export async function fetchPlatformRadarPlaylists(platform: MusicPlatform): Promise<DiscoverPlaylist[]> {
  if (platform === "netease") {
    const home = await neRaw<{ data?: { blocks?: any[] } }>("/homepage/block/page", {
      refresh: "false",
      timestamp: String(Date.now()),
    });
    const block = (home?.data?.blocks ?? []).find((b) => b.blockCode === "HOMEPAGE_BLOCK_MGC_PLAYLIST");
    const out: DiscoverPlaylist[] = [];
    for (const c of block?.creatives ?? []) {
      const r = c?.resources?.[0];
      const id = r?.resourceId || c?.creativeId;
      if (!id) continue;
      out.push({
        platform: "netease",
        id: String(id),
        name: String(r?.uiElement?.mainTitle?.title || c?.uiElement?.mainTitle?.title || "私人雷达"),
        cover: r?.uiElement?.image?.imageUrl || c?.uiElement?.image?.imageUrl || undefined,
        subtitle: r?.uiElement?.subTitle?.title || "专属雷达歌单",
        tag: "雷达",
      });
    }
    return out;
  }
  if (platform === "kugou") {
    const res = await kgApi<{ data?: { info?: any[]; list?: any[] } }>("/theme/playlist", {}, true);
    const list = res?.data?.info || res?.data?.list || [];
    return list
      .slice(0, 12)
      .map((p): DiscoverPlaylist => {
        const gcid = String(p.global_collection_id || "").trim();
        const themeId = String(p.id || p.theme_id || "").trim();
        return {
          platform: "kugou",
          id: gcid || (themeId ? `theme:${themeId}` : ""),
          name: String(p.name || p.title || "酷狗主题雷达"),
          cover: normalizeKugouCover(p.pic || p.img),
          subtitle: p.desc || "AI 主题歌单",
          tag: "雷达",
        };
      })
      .filter((p) => Boolean(p.id));
  }
  if (platform === "qq") {
    const res = await qqApi<{ result?: number; data?: { list?: any[] } }>("/recommend/playlist", {
      id: 3317,
      pageSize: 12,
    });
    return (res?.data?.list ?? [])
      .filter((p) => p && (p.tid || p.dissid))
      .map((p) => ({
        platform: "qq",
        id: String(p.tid || p.dissid),
        name: String(p.title || "QQ 官方雷达"),
        cover: p.cover_url_medium || p.cover_url_small || undefined,
        trackCount: Number(p.song_ids?.length || 0) || undefined,
        subtitle: "官方严选",
        tag: "雷达",
      }));
  }
  const sp = await spotifyFetchMadeForYou(10);
  return sp.map((p) => ({
    platform: "spotify",
    id: p.id,
    name: p.name,
    cover: p.cover,
    trackCount: p.count || undefined,
    subtitle: p.subtitle || "Made For You",
    tag: "雷达",
  }));
}

/** 3. 四平台「各大排行榜列表」（带前 3 首预览） */
export async function fetchPlatformToplists(platform: MusicPlatform): Promise<DiscoverToplist[]> {
  if (platform === "netease") {
    const res = await neRaw<{ list?: any[] }>("/toplist/detail");
    return (res?.list ?? []).slice(0, 24).map((b) => ({
      platform: "netease",
      id: String(b.id),
      name: String(b.name || "榜单"),
      cover: b.coverImgUrl || undefined,
      updateText: b.updateFrequency || undefined,
      previewTracks: Array.isArray(b.tracks)
        ? b.tracks.slice(0, 3).map((t: any) => ({ name: String(t.first || ""), artist: String(t.second || "") }))
        : [],
    }));
  }
  if (platform === "kugou") {
    const res = await kgApi<{ data?: { info?: any[] } }>("/rank/list");
    return (res?.data?.info ?? [])
      .filter((r) => r && r.rankid)
      .slice(0, 24)
      .map((r) => ({
        platform: "kugou",
        id: String(r.rankid),
        name: String(r.rankname || "酷狗榜单"),
        cover: normalizeKugouCover(r.imgurl || r.banner7url),
        updateText: r.update_frequency || undefined,
        previewTracks: Array.isArray(r.songinfo)
          ? r.songinfo.slice(0, 3).map((s: any) => {
              const raw = String(s?.songname || "");
              const parts = raw.split(" - ");
              return parts.length >= 2
                ? { artist: parts[0].trim(), name: parts.slice(1).join(" - ").trim() }
                : { name: raw, artist: "" };
            })
          : [],
      }));
  }
  if (platform === "qq") {
    const res = await qqApi<{ result?: number; data?: Array<{ title?: string; list?: any[] }> }>("/top/category", {
      showDetail: 1,
    });
    const out: DiscoverToplist[] = [];
    for (const grp of res?.data ?? []) {
      for (const t of grp.list ?? []) {
        if (!t?.topId) continue;
        out.push({
          platform: "qq",
          id: String(t.topId),
          name: String(t.label || "QQ 榜单"),
          cover: t.picUrl || undefined,
          updateText: t.updateTime || undefined,
          previewTracks: Array.isArray(t.song)
            ? t.song.slice(0, 3).map((s: any) => ({
                name: String(s.title || ""),
                artist: String(s.singerName || ""),
              }))
            : [],
        });
      }
    }
    return out.slice(0, 24);
  }
  const sp = await spotifyFetchCharts(16);
  return sp.map((p) => ({
    platform: "spotify",
    id: p.id,
    name: p.name,
    cover: p.cover,
    updateText: "Spotify 榜单",
    previewTracks: [],
  }));
}

/** 4. 统一拉取任意平台「歌单 / 榜单」完整曲目 */
export async function fetchPlatformCollectionTracks(
  platform: MusicPlatform,
  id: string,
  kind: "playlist" | "toplist" = "playlist",
): Promise<DiscoverTrack[]> {
  if (platform === "netease") {
    const PAGE = 500;
    const MAX_TOTAL = 3000;
    const all: DiscoverTrack[] = [];
    const seen = new Set<number>();
    for (let offset = 0; offset < MAX_TOTAL; offset += PAGE) {
      const res = await neRaw<{ songs?: any[] }>("/playlist/track/all", {
        id,
        limit: String(PAGE),
        offset: String(offset),
      });
      const rows = res?.songs ?? [];
      for (const s of rows) {
        if (!s?.id || seen.has(s.id)) continue;
        seen.add(s.id);
        all.push(mapNeDiscoverTrack(s));
      }
      if (rows.length < PAGE) break;
    }
    return all;
  }
  if (platform === "kugou") {
    if (kind === "toplist") {
      const rank = await kgApi<{ data?: { songlist?: any[]; info?: any[] } }>("/rank/audio", {
        rankid: id,
        pagesize: 100,
      });
      const list = rank?.data?.songlist || rank?.data?.info || [];
      return list
        .map(mapRawKugouSong)
        .filter((x): x is KugouTrackItem => Boolean(x))
        .map((k) => ({ ...k, platform: "kugou" }));
    }
    if (id.startsWith("theme:")) {
      const themeId = id.slice("theme:".length);
      const res = await kgApi<{ data?: { song_list?: any[]; info?: any[]; list?: any[] } }>(
        "/theme/playlist/track",
        { theme_id: themeId },
        true,
      );
      const list = res?.data?.song_list || res?.data?.info || res?.data?.list || [];
      return (Array.isArray(list) ? list : [])
        .map(mapRawKugouSong)
        .filter((x): x is KugouTrackItem => Boolean(x))
        .map((k) => ({ ...k, platform: "kugou" }));
    }
    const items = await kugouFetchPlaylistTracks(id);
    return items.map((k) => ({ ...k, platform: "kugou" }));
  }
  if (platform === "qq") {
    if (kind === "toplist") {
      const res = await qqApi<{ result?: number; data?: { list?: any[] } }>("/top", { id, pageSize: 100 });
      return (res?.data?.list ?? [])
        .map(mapRawQqSong)
        .filter((x): x is QqTrackItem => Boolean(x))
        .map((q) => ({ ...q, platform: "qq" }));
    }
    const items = await qqFetchPlaylistTracks(id);
    return items.map((q) => ({ ...q, platform: "qq" }));
  }
  const items = await spotifyFetchPlaylistTracks(id);
  return items.map((s) => ({ ...s, platform: "spotify" }));
}

/** 6. 拉取非网易云平台账号的「我喜欢 / 默认收藏」云端曲目 */
export async function fetchPlatformLikedTracks(platform: MusicPlatform): Promise<DiscoverTrack[]> {
  if (platform === "netease") return [];
  if (platform === "kugou") {
    if (!loadMultiAuth().accounts.kugou.connected) return [];
    const ref = await kugouFindLikedPlaylist(true);
    if (!ref) return [];
    const tracks = await kugouFetchCloudPlaylistTracks(ref.listid, ref.globalCollectionId, true);
    return tracks.map((k) => ({ ...k, platform: "kugou" }));
  }
  if (platform === "qq") {
    const auth = loadMultiAuth().accounts.qq;
    const uin = qqUinFromAuth();
    if ((!auth.connected && !uin) || !uin) return [];
    // 严格只从本人创建的歌单中定位「我喜欢」(dirid=201)，绝不把游客推荐歌单误当作喜欢列表
    const created = await qqApi<{ result?: number; data?: { list?: any[] } }>("/user/songlist", { id: uin });
    const list = Array.isArray(created?.data?.list) ? created.data.list : [];
    const fav = list.find((p) => Number(p?.dirid) === 201) || list.find((p) => /我喜欢|喜欢/i.test(String(p?.diss_name || p?.dissname || "")));
    const favTid = String(fav?.tid || fav?.dissid || fav?.id || "");
    if (!favTid) return [];
    const tracks = await qqFetchPlaylistTracks(favTid);
    return tracks.map((q) => ({ ...q, platform: "qq" }));
  }
  if (!loadMultiAuth().accounts.spotify.connected) return [];
  const tracks = await spotifyFetchLikedTracks(3000);
  return tracks.map((s) => ({ ...s, platform: "spotify" }));
}

/** 7. 四平台每日推荐曲目流（供发现页「因你喜欢」无种子回退使用） */
export async function fetchPlatformDailyTracks(platform: MusicPlatform): Promise<DiscoverTrack[]> {
  if (platform === "kugou") {
    return (await kugouFetchRecommend()).map((k) => ({ ...k, platform: "kugou" }));
  }
  if (platform === "qq") {
    return (await qqFetchRecommend()).map((q) => ({ ...q, platform: "qq" }));
  }
  if (platform === "spotify") {
    return (await spotifyFetchRecommend()).map((s) => ({ ...s, platform: "spotify" }));
  }
  return [];
}

/** 8. 四平台「猜你喜欢」候选大池（供搜索空态与发现页兜底使用，自动合并扩充保证「换一批」有新歌） */
export async function fetchPlatformGuessPool(platform: MusicPlatform, targetSize = 48): Promise<DiscoverTrack[]> {
  const out: DiscoverTrack[] = [];
  const seen = new Set<number>();
  const pushAll = (items: Array<Omit<DiscoverTrack, "platform"> | DiscoverTrack>) => {
    for (const item of items) {
      if (!item?.id || seen.has(item.id)) continue;
      seen.add(item.id);
      out.push({ ...item, platform });
      if (out.length >= targetSize) break;
    }
  };

  if (platform === "kugou") {
    const [rec, fm] = await Promise.all([
      kugouFetchRecommend().catch(() => [] as KugouTrackItem[]),
      kugouFetchPersonalFm().catch(() => [] as KugouTrackItem[]),
    ]);
    pushAll(rec);
    pushAll(fm);
    if (out.length < 24) {
      const radars = await fetchPlatformRadarPlaylists("kugou").catch(() => [] as DiscoverPlaylist[]);
      if (radars[0]?.id) {
        const extra = await kugouFetchPlaylistTracks(radars[0].id).catch(() => [] as KugouTrackItem[]);
        pushAll(extra);
      }
    }
    return out;
  }

  if (platform === "qq") {
    const [rec, radars] = await Promise.all([
      qqFetchRecommend().catch(() => [] as QqTrackItem[]),
      fetchPlatformRadarPlaylists("qq").catch(() => [] as DiscoverPlaylist[]),
    ]);
    pushAll(rec);
    if (out.length < 24 && radars.length) {
      const pick = radars[Math.floor(Math.random() * Math.min(radars.length, 4))];
      if (pick?.id) {
        const extra = await qqFetchPlaylistTracks(pick.id).catch(() => [] as QqTrackItem[]);
        pushAll(extra);
      }
    }
    return out;
  }

  if (platform === "spotify") {
    const [rec, radars] = await Promise.all([
      spotifyFetchRecommend().catch(() => [] as SpotifyTrackItem[]),
      fetchPlatformRadarPlaylists("spotify").catch(() => [] as DiscoverPlaylist[]),
    ]);
    pushAll(rec);
    if (out.length < 24 && radars.length) {
      const pick = radars[Math.floor(Math.random() * Math.min(radars.length, 4))];
      if (pick?.id) {
        const extra = await spotifyFetchPlaylistTracks(pick.id, 40).catch(() => [] as SpotifyTrackItem[]);
        pushAll(extra);
      }
    }
    return out;
  }

  return out;
}

/** 5. 四平台「根据喜爱/当前歌曲推荐相似曲目」 */
export async function fetchPlatformSimilarSongs(
  platform: MusicPlatform,
  seedTrackId: number,
): Promise<DiscoverTrack[]> {
  if (platform === "netease" && seedTrackId > 0) {
    const res = await neRaw<{ songs?: any[] }>("/simi/song", { id: String(seedTrackId) });
    return (res?.songs ?? []).map(mapNeDiscoverTrack);
  }
  if (platform === "kugou") {
    const kg = getKugouTrackById(seedTrackId);
    const fmRes = await kgApi<{ data?: any[] | { song_list?: any[]; list?: any[] } }>(
      "/personal/fm",
      {
        ...(kg?.hash ? { hash: kg.hash } : {}),
        timestamp: Date.now(),
      },
      true,
    );
    const rawFm = Array.isArray(fmRes?.data)
      ? fmRes.data
      : fmRes?.data?.song_list || fmRes?.data?.list || [];
    const fmMapped = (Array.isArray(rawFm) ? rawFm : [])
      .map(mapRawKugouSong)
      .filter((x): x is KugouTrackItem => x !== null && x.id !== seedTrackId);
    if (fmMapped.length) {
      return fmMapped.slice(0, 15).map((k) => ({ ...k, platform: "kugou" }));
    }
    return (await kugouFetchRecommend()).slice(0, 15).map((k) => ({ ...k, platform: "kugou" }));
  }
  if (platform === "qq") {
    const qq = getQqTrackById(seedTrackId);
    if (qq?.songid) {
      const res = await qqApi<{ result?: number; data?: any[] }>("/song/similar", { id: qq.songid });
      const list = Array.isArray(res?.data) ? res.data : [];
      if (list.length) {
        return list
          .map(mapRawQqSong)
          .filter((x): x is QqTrackItem => Boolean(x))
          .map((q) => ({ ...q, platform: "qq" }));
      }
    }
    return (await qqFetchRecommend()).slice(0, 15).map((q) => ({ ...q, platform: "qq" }));
  }
  const radio = await spotifyFetchRadioTracks(seedTrackId, 18);
  if (radio.length) return radio.map((s) => ({ ...s, platform: "spotify" }));
  return (await spotifyFetchRecommend()).slice(0, 15).map((s) => ({ ...s, platform: "spotify" }));
}
