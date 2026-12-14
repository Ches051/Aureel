// ============================================================================
// 四平台统一歌曲评论服务（网易云 / QQ 音乐 / 酷狗 / Spotify 诚实兜底）
// 职责：
//   - 统一评论数据模型（热评 / 最新 / 楼中楼回复 / 发评 / 回复 / 删评 / 点赞）
//   - 复用四平台现有认证凭据与续签机制，绝不伪造写入成功
//   - 评论总数 5 分钟内存缓存（供播放栏轻量角标预显）
//   - Spotify 曲目诚实标明无原生评论，仅在用户主动点击时检索同名曲只读乐评
// ============================================================================

import { apiUrl, currentUserId, loginProfile, searchSongs, type Track } from "./player";
import { normalizeCommentImageUrl } from "./comment-emoji";
import {
  getKugouTrackById,
  getQqTrackById,
  kgApi,
  kugouSearchSongs,
  loadMultiAuth,
  platformOfTrackId,
  qqApi,
  qqSearchSongs,
  refreshKugouSession,
  refreshQqSession,
  registerKugouTrack,
  registerQqTrack,
  type MusicPlatform,
} from "./providers";

export type CommentSortMode = "hot" | "latest";

export interface UnifiedComment {
  id: string;
  rootId?: string;
  platform: MusicPlatform;
  userName: string;
  avatar?: string;
  userId?: string;
  content: string;
  /** 评论附带贴纸/表情大图（向后兼容，首张图） */
  emoPic?: string;
  /** 评论附带的所有图片/贴纸 URL（支持酷狗多图 / QQ Pic+EmoPic / 网易云附图） */
  images?: string[];
  timeMs: number;
  timeStr?: string;
  ipLocation?: string;
  likeCount: number;
  liked: boolean;
  replyCount: number;
  /** 楼中楼对话指向关系（谁在回复谁） */
  replyToCommentId?: string;
  replyToUserName?: string;
  replyToUserId?: string;
  replyToContent?: string;
  /** 主评自带的内联子回复（QQ GetNewCommentList 随热评附带，楼中楼保底与 0ms 秒出） */
  inlineSubComments?: UnifiedComment[];
  parentPreview?: { userName: string; content: string };
  canDelete: boolean;
  /** 酷狗楼层/点赞/删评所需资源元数据 */
  kgSpecialId?: string;
  kgTid?: string;
  kgMixSongId?: string;
  /** QQ 评论读写与翻页所需元数据 */
  qqSongId?: string;
  qqMid?: string;
  qqSeqNo?: string;
}

export interface CommentActorProfile {
  name: string;
  avatar?: string;
  userId?: string;
}

export interface CommentPageResult {
  ok: boolean;
  platform: MusicPlatform;
  total: number;
  items: UnifiedComment[];
  hasMore: boolean;
  cursor?: string;
  unsupportedReason?: string;
  error?: string;
  meta?: {
    kgSpecialId?: string;
    kgMixSongId?: string;
    qqSongId?: string;
    qqMid?: string;
  };
}

export interface CommentWriteResult {
  ok: boolean;
  error?: string;
  authRequired?: boolean;
  unsupported?: boolean;
  newComment?: UnifiedComment;
}

export interface FloorRepliesResult {
  ok: boolean;
  items: UnifiedComment[];
  total: number;
  hasMore?: boolean;
  cursor?: string;
  error?: string;
}

const COUNT_TTL_MS = 5 * 60 * 1000;
const COUNT_CACHE_MAX = 120;
const PAGE_CACHE_TTL_MS = 3 * 60 * 1000;
const PAGE_CACHE_MAX = 24;
const FLOOR_CACHE_TTL_MS = 3 * 60 * 1000;
const FLOOR_CACHE_MAX = 32;
const ACTOR_CACHE_TTL_MS = 5 * 60 * 1000;

const countCache = new Map<number, { count: number; at: number }>();
const pageCache = new Map<string, { res: CommentPageResult; at: number }>();
const pageInflight = new Map<string, Promise<CommentPageResult>>();
const floorReplyCache = new Map<string, { res: FloorRepliesResult; at: number }>();
const floorReplyInflight = new Map<string, Promise<FloorRepliesResult>>();
const kgSpecialIdByTrack = new Map<number, string>();
const localPostedCommentIds = new Set<string>();
const warmedAvatarUrls = new Set<string>();
let neActorCache: { profile: CommentActorProfile | null; cookieKey: string; at: number } | null = null;
let neActorInflight: Promise<CommentActorProfile | null> | null = null;

function floorCacheKey(trackId: number, platform: MusicPlatform, parentId: string): string {
  return `${platform}:${trackId}:${parentId}`;
}

function setCachedFloorReplies(
  trackId: number,
  parent: UnifiedComment,
  res: FloorRepliesResult,
): void {
  if (!res.ok) return;
  const key = floorCacheKey(trackId, parent.platform, parent.id);
  floorReplyCache.delete(key);
  floorReplyCache.set(key, { res, at: Date.now() });
  if (floorReplyCache.size > FLOOR_CACHE_MAX) {
    const oldest = floorReplyCache.keys().next().value;
    if (oldest) floorReplyCache.delete(oldest);
  }
}

/** 同步 0ms 读取某条主评论的楼中楼回复缓存 */
export function getCachedFloorReplies(
  trackId: number,
  parent: UnifiedComment,
): FloorRepliesResult | null {
  const key = floorCacheKey(trackId, parent.platform, parent.id);
  const hit = floorReplyCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > FLOOR_CACHE_TTL_MS) {
    floorReplyCache.delete(key);
    return null;
  }
  return hit.res;
}

/** 后台静默预拉单条主评论的楼中楼回复（自动去重 + 命中即跳过） */
export async function prefetchFloorReplies(
  track: Track,
  parent: UnifiedComment,
): Promise<FloorRepliesResult | null> {
  if (parent.replyCount <= 0 || parent.platform === "spotify") return null;
  const cached = getCachedFloorReplies(track.id, parent);
  if (cached) return cached;
  try {
    const res = await fetchFloorReplies(track, parent, 1);
    return res.ok ? res : null;
  } catch {
    return null;
  }
}

/** 错峰并发（上限 2）预热前 N 条带回复的热门主评论楼中楼 */
export function prefetchTopFloorReplies(
  track: Track,
  comments: UnifiedComment[],
  maxCount = 3,
): void {
  const candidates = comments
    .filter((c) => c.replyCount > 0 && c.platform !== "spotify" && !getCachedFloorReplies(track.id, c))
    .slice(0, maxCount);
  if (!candidates.length) return;
  let cursor = 0;
  let active = 0;
  const pump = () => {
    while (active < 2 && cursor < candidates.length) {
      const target = candidates[cursor++];
      active += 1;
      window.setTimeout(() => {
        void prefetchFloorReplies(track, target).finally(() => {
          active -= 1;
          pump();
        });
      }, cursor === 1 ? 40 : 150);
    }
  };
  pump();
}

export function patchCachedFloorDelete(
  trackId: number,
  parent: UnifiedComment,
  replyId: string,
): void {
  const key = floorCacheKey(trackId, parent.platform, parent.id);
  const hit = floorReplyCache.get(key);
  if (hit) {
    const before = hit.res.items.length;
    hit.res.items = hit.res.items.filter((it) => it.id !== replyId);
    if (hit.res.items.length < before) {
      hit.res.total = Math.max(0, hit.res.total - 1, hit.res.items.length);
    }
  }
  if (parent.inlineSubComments?.length) {
    parent.inlineSubComments = parent.inlineSubComments.filter((it) => it.id !== replyId);
  }
  for (const sort of ["hot", "latest"] as const) {
    const pHit = pageCache.get(pageCacheKey(trackId, parent.platform, sort));
    if (!pHit) continue;
    const item = pHit.res.items.find((c) => c.id === parent.id);
    if (item) {
      item.replyCount = Math.max(0, item.replyCount - 1);
      if (item.inlineSubComments?.length) {
        item.inlineSubComments = item.inlineSubComments.filter((it) => it.id !== replyId);
      }
    }
    pHit.res.total = Math.max(0, pHit.res.total - 1);
    countCache.set(trackId, { count: pHit.res.total, at: Date.now() });
  }
}

export function patchCachedFloorReplyPost(
  trackId: number,
  parent: UnifiedComment,
  newReply?: UnifiedComment,
): void {
  const key = floorCacheKey(trackId, parent.platform, parent.id);
  const hit = floorReplyCache.get(key);
  if (hit) {
    if (newReply && !hit.res.items.some((it) => it.id === newReply.id)) {
      hit.res.items = [...hit.res.items, newReply];
    }
    hit.res.total = Math.max(hit.res.total + 1, parent.replyCount, hit.res.items.length);
  } else if (newReply) {
    setCachedFloorReplies(trackId, parent, {
      ok: true,
      items: [newReply],
      total: Math.max(1, parent.replyCount),
    });
  }
  for (const sort of ["hot", "latest"] as const) {
    const pHit = pageCache.get(pageCacheKey(trackId, parent.platform, sort));
    if (!pHit) continue;
    const item = pHit.res.items.find((c) => c.id === parent.id);
    if (item) item.replyCount = Math.max(item.replyCount, parent.replyCount);
    pHit.res.total += 1;
    countCache.set(trackId, { count: pHit.res.total, at: Date.now() });
  }
}

function pageCacheKey(trackId: number, platform: MusicPlatform, sort: CommentSortMode): string {
  return `${platform}:${trackId}:${sort}`;
}

function warmCommentAvatars(items: UnifiedComment[]): void {
  if (typeof Image === "undefined" || !items.length) return;
  let warmed = 0;
  for (const item of items) {
    const url = item.avatar;
    if (!url || warmedAvatarUrls.has(url)) continue;
    warmedAvatarUrls.add(url);
    if (warmedAvatarUrls.size > 400) {
      const oldest = warmedAvatarUrls.values().next().value;
      if (oldest) warmedAvatarUrls.delete(oldest);
    }
    const img = new Image();
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    img.src = url;
    warmed += 1;
    if (warmed >= 10) break;
  }
}

function setCachedPage(
  trackId: number,
  platform: MusicPlatform,
  sort: CommentSortMode,
  res: CommentPageResult,
): void {
  if (!res.ok) return;
  const key = pageCacheKey(trackId, platform, sort);
  pageCache.delete(key);
  pageCache.set(key, { res, at: Date.now() });
  if (pageCache.size > PAGE_CACHE_MAX) {
    const oldest = pageCache.keys().next().value;
    if (oldest) pageCache.delete(oldest);
  }
  if (res.total >= 0) {
    countCache.delete(trackId);
    countCache.set(trackId, { count: res.total, at: Date.now() });
    if (countCache.size > COUNT_CACHE_MAX) {
      const oldest = countCache.keys().next().value;
      if (oldest !== undefined) countCache.delete(oldest);
    }
  }
  if (warmedAvatarUrls.size > 200) warmedAvatarUrls.clear();
  warmCommentAvatars(res.items);
}

/** 同步 0ms 读取首屏评论缓存（用于点开即出，零骨架屏闪烁） */
export function getCachedTrackComments(
  track: Track,
  sort: CommentSortMode = "hot",
  platformOverride?: MusicPlatform,
): CommentPageResult | null {
  const platform = platformOverride ?? platformOfTrackId(track.id);
  if (platform === "spotify") return null;
  const key = pageCacheKey(track.id, platform, sort);
  const hit = pageCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > PAGE_CACHE_TTL_MS) {
    pageCache.delete(key);
    return null;
  }
  return hit.res;
}

/** 后台静默预载某曲首屏评论（自动去重 + 同步填充评论总数角标 + 预解码头像 + 顺带预热前 2 条热门楼中楼） */
export async function prefetchTrackComments(
  track: Track,
  sort: CommentSortMode = "hot",
  platformOverride?: MusicPlatform,
): Promise<CommentPageResult | null> {
  const platform = platformOverride ?? platformOfTrackId(track.id);
  if (platform === "spotify") return null;
  const cached = getCachedTrackComments(track, sort, platform);
  if (cached) {
    if (sort === "hot" && cached.items.length) {
      prefetchTopFloorReplies(track, cached.items, 2);
    }
    return cached;
  }
  try {
    const res = await fetchTrackComments(track, { sort, page: 1, pageSize: 20, platformOverride: platform });
    if (res.ok && sort === "hot" && res.items.length) {
      window.setTimeout(() => prefetchTopFloorReplies(track, res.items, 2), 320);
    }
    return res.ok ? res : null;
  } catch {
    return null;
  }
}

export function invalidateTrackCommentsCache(trackId: number, platform?: MusicPlatform): void {
  for (const key of Array.from(pageCache.keys())) {
    if (platform) {
      if (key.startsWith(`${platform}:${trackId}:`)) pageCache.delete(key);
    } else if (key.includes(`:${trackId}:`)) {
      pageCache.delete(key);
    }
  }
}

export function patchCachedCommentLike(
  trackId: number,
  platform: MusicPlatform,
  commentId: string,
  liked: boolean,
  likeCount: number,
): void {
  for (const sort of ["hot", "latest"] as const) {
    const hit = pageCache.get(pageCacheKey(trackId, platform, sort));
    if (!hit) continue;
    const item = hit.res.items.find((c) => c.id === commentId);
    if (item) {
      item.liked = liked;
      item.likeCount = likeCount;
    }
  }
}

export function patchCachedCommentDelete(
  trackId: number,
  platform: MusicPlatform,
  commentId: string,
): void {
  for (const sort of ["hot", "latest"] as const) {
    const hit = pageCache.get(pageCacheKey(trackId, platform, sort));
    if (!hit) continue;
    const before = hit.res.items.length;
    hit.res.items = hit.res.items.filter((c) => c.id !== commentId);
    if (hit.res.items.length < before) {
      hit.res.total = Math.max(0, hit.res.total - 1);
      countCache.set(trackId, { count: hit.res.total, at: Date.now() });
    }
  }
}

export function patchCachedCommentPost(
  trackId: number,
  platform: MusicPlatform,
  newComment?: UnifiedComment,
): void {
  for (const sort of ["hot", "latest"] as const) {
    const hit = pageCache.get(pageCacheKey(trackId, platform, sort));
    if (!hit) continue;
    hit.res.total += 1;
    countCache.set(trackId, { count: hit.res.total, at: Date.now() });
    if (sort === "latest" && newComment && !hit.res.items.some((c) => c.id === newComment.id)) {
      hit.res.items = [newComment, ...hit.res.items];
    }
  }
}

export function formatCommentCount(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n >= 100000) return `${Math.floor(n / 10000)}w`;
  if (n >= 10000) return `${(n / 10000).toFixed(1).replace(/\.0$/, "")}w`;
  if (n >= 1000) return "999+";
  return String(Math.floor(n));
}

export function formatCommentTime(timeMs: number, fallbackStr?: string): string {
  if (timeMs > 0) {
    const diff = Date.now() - timeMs;
    if (diff < 60_000) return "刚刚";
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
    if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
    const d = new Date(timeMs);
    const now = new Date();
    const pad = (v: number) => String(v).padStart(2, "0");
    if (d.getFullYear() === now.getFullYear()) {
      return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  return fallbackStr || "";
}

export function maxCommentLength(platform: MusicPlatform): number {
  return platform === "netease" ? 140 : 300;
}

export function isCommentPlatformSignedIn(platform: MusicPlatform): boolean {
  if (platform === "netease") return Boolean(localStorage.getItem("cookie"));
  const acc = loadMultiAuth().accounts[platform];
  return Boolean(acc?.connected && !acc.sessionExpired);
}

export function invalidateCommentActorCache(platform?: MusicPlatform): void {
  if (!platform || platform === "netease") {
    neActorCache = null;
    neActorInflight = null;
  }
}

/** 同步读取当前平台已登录发评人的头像与昵称（0ms 渲染写评胶囊，不阻塞 UI） */
export function getCachedCommentActorProfile(platform: MusicPlatform): CommentActorProfile | null {
  if (!isCommentPlatformSignedIn(platform)) return null;
  if (platform === "netease") {
    const cookieKey = (localStorage.getItem("cookie") || "").slice(0, 48);
    if (neActorCache && neActorCache.cookieKey === cookieKey && Date.now() - neActorCache.at < ACTOR_CACHE_TTL_MS) {
      return neActorCache.profile;
    }
    const stored = loadMultiAuth().accounts.netease;
    if (stored?.nickname) {
      return {
        name: stored.nickname,
        avatar: normalizeCommentImageUrl(stored.avatarUrl),
        userId: stored.uid ? String(stored.uid) : undefined,
      };
    }
    return null;
  }
  const acc = loadMultiAuth().accounts[platform];
  if (!acc?.connected || acc.sessionExpired) return null;
  return {
    name: acc.nickname || (platform === "qq" ? "QQ 音乐用户" : platform === "kugou" ? "酷狗用户" : "音乐用户"),
    avatar: normalizeCommentImageUrl(acc.avatarUrl),
    userId: acc.uid ? String(acc.uid) : undefined,
  };
}

/** 异步拉取当前平台发评人档案（网易云自动调 /login/status 刷新并缓存 5 分钟） */
export async function fetchCommentActorProfile(
  platform: MusicPlatform,
  force = false,
): Promise<CommentActorProfile | null> {
  if (!isCommentPlatformSignedIn(platform)) return null;
  if (platform !== "netease") return getCachedCommentActorProfile(platform);

  const cookieKey = (localStorage.getItem("cookie") || "").slice(0, 48);
  if (!force && neActorCache && neActorCache.cookieKey === cookieKey && Date.now() - neActorCache.at < ACTOR_CACHE_TTL_MS) {
    return neActorCache.profile;
  }
  if (!force && neActorInflight) return neActorInflight;

  const task = (async (): Promise<CommentActorProfile | null> => {
    try {
      const [prof, uid] = await Promise.all([
        loginProfile().catch(() => ({ nickname: null, avatarUrl: null })),
        currentUserId().catch(() => null),
      ]);
      const stored = loadMultiAuth().accounts.netease;
      const name = prof?.nickname || stored?.nickname || "网易云用户";
      const avatar = normalizeCommentImageUrl(prof?.avatarUrl || stored?.avatarUrl);
      const profile: CommentActorProfile = {
        name,
        avatar,
        userId: uid ? String(uid) : stored?.uid ? String(stored.uid) : undefined,
      };
      neActorCache = { profile, cookieKey, at: Date.now() };
      return profile;
    } catch {
      return getCachedCommentActorProfile("netease");
    }
  })().finally(() => {
    neActorInflight = null;
  });

  neActorInflight = task;
  return task;
}

async function neFetch<T = any>(path: string, params: Record<string, string>, timeoutMs = 8500): Promise<T | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(apiUrl(path, params), { credentials: "omit", signal: controller.signal });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

function collectCommentImages(sources: unknown[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const pushOne = (v: unknown) => {
    if (out.length >= 9) return;
    if (typeof v === "string") {
      const u = normalizeCommentImageUrl(v);
      if (u && !seen.has(u)) {
        seen.add(u);
        out.push(u);
      }
    } else if (v && typeof v === "object") {
      const obj = v as Record<string, any>;
      if (obj.errorCode && Number(obj.errorCode) !== 0) return;
      if (obj.chked === 0) return;
      const u = normalizeCommentImageUrl(obj.url || obj.Url || obj.pic || obj.Pic || obj.picUrl || obj.src);
      if (u && !seen.has(u)) {
        seen.add(u);
        out.push(u);
      }
    }
  };
  for (const src of sources) {
    if (!src) continue;
    if (Array.isArray(src)) {
      for (const item of src) pushOne(item);
    } else {
      pushOne(src);
    }
  }
  return out;
}

function mapNeteaseComment(raw: any, selfUid: number | null): UnifiedComment | null {
  if (!raw || typeof raw !== "object") return null;
  const id = String(raw.commentId ?? "");
  if (!id) return null;
  const user = raw.user || {};
  const uid = user.userId ? String(user.userId) : "";
  const replied = Array.isArray(raw.beReplied) ? raw.beReplied[0] : null;
  const replyToCommentId = replied?.beRepliedCommentId ? String(replied.beRepliedCommentId) : undefined;
  const replyToUserName = replied?.user?.nickname ? String(replied.user.nickname) : undefined;
  const replyToUserId = replied?.user?.userId ? String(replied.user.userId) : undefined;
  const replyToContent = replied?.content ? String(replied.content).trim() : undefined;
  const parentPreview =
    replied && replyToContent
      ? {
          userName: replyToUserName || "原评论",
          content: replyToContent,
        }
      : undefined;
  const replyCount = Number(raw.showFloorComment?.replyCount ?? raw.replyCount ?? 0) || 0;
  const images = collectCommentImages([
    raw.picUrl,
    raw.pic_url,
    raw.expressionUrl,
    raw.images,
    raw.pics,
  ]);
  return {
    id,
    rootId: raw.parentCommentId ? String(raw.parentCommentId) : id,
    platform: "netease",
    userName: String(user.nickname || "网易云用户"),
    avatar: normalizeCommentImageUrl(user.avatarUrl),
    userId: uid || undefined,
    content: String(raw.content || "").trim(),
    emoPic: images[0],
    images: images.length ? images : undefined,
    timeMs: Number(raw.time || 0) || 0,
    timeStr: typeof raw.timeStr === "string" ? raw.timeStr : undefined,
    ipLocation: typeof raw.ipLocation?.location === "string" ? raw.ipLocation.location : undefined,
    likeCount: Number(raw.likedCount ?? 0) || 0,
    liked: Boolean(raw.liked),
    replyCount,
    replyToCommentId,
    replyToUserName,
    replyToUserId,
    replyToContent,
    parentPreview,
    canDelete: Boolean(raw.owner || localPostedCommentIds.has(id) || (selfUid && uid && String(selfUid) === uid)),
  };
}

interface QqSelfIdentity {
  uin: string;
  uid: string;
}

function getQqSelfIdentity(): QqSelfIdentity {
  try {
    const acc = loadMultiAuth().accounts.qq;
    if (!acc?.connected) return { uin: "", uid: "" };
    const uinMatch = String(acc.cookie || "").match(/(?:^|;\s*)(?:uin|p_uin)=o?0*(\d+)/i);
    const cookieUin = uinMatch ? uinMatch[1] : "";
    const uidStr = String(acc.uid || "").replace(/^o?0*/, "").trim();
    return {
      uin: cookieUin || (/^\d+$/.test(uidStr) ? uidStr : ""),
      uid: String(acc.uid || "").trim(),
    };
  } catch {
    return { uin: "", uid: "" };
  }
}

function mapQqComment(raw: any, qqSongId: string, qqMid: string, selfQq?: QqSelfIdentity): UnifiedComment | null {
  if (!raw || typeof raw !== "object") return null;
  const id = String(raw.commentid ?? raw.CmId ?? "");
  if (!id) return null;
  const content = String(raw.rootcommentcontent ?? raw.Content ?? raw.middlecommentcontent?.[0]?.subcommentcontent ?? "").trim();
  const images = collectCommentImages([
    raw.images,
    raw.Pics,
    raw.pic_url,
    raw.Pic,
    raw.emo_pic,
    raw.EmoPic,
  ]);
  const emoPic = images[0];
  if (!content && !emoPic) return null;

  const midArr = Array.isArray(raw.middlecommentcontent) ? raw.middlecommentcontent : [];
  const midParent = midArr[0];
  const replyToCommentId = String(raw.reply_to_id || midParent?.subcommentid || "").trim() || undefined;
  const replyToUserName = String(raw.reply_to_nick || midParent?.replyednick || "").trim() || undefined;
  const replyToUserId = String(raw.reply_to_uin || "").trim() || undefined;
  const replyToContent = String(raw.reply_to_content || (raw.rootcommentcontent ? midParent?.subcommentcontent : "") || "").trim() || undefined;

  const parentPreview =
    replyToUserName && replyToContent && raw.rootcommentcontent
      ? { userName: replyToUserName, content: replyToContent }
      : undefined;

  const tSec = Number(raw.time ?? raw.PubTime ?? 0) || 0;
  const timeMs = tSec > 1e12 ? tSec : tSec > 0 ? tSec * 1000 : 0;
  const avatar = normalizeCommentImageUrl(raw.avatarurl ?? raw.Avatar);
  const rawUin = String(raw.uin ?? raw.Uin ?? "").replace(/^o?0*/, "").trim();
  const userId = String(raw.encrypt_uin ?? raw.EncryptUin ?? raw.uin ?? "").trim() || undefined;

  const rawSubs = Array.isArray(raw.subcomments) ? raw.subcomments : [];
  const inlineSubComments = rawSubs
    .map((s: any) => mapQqComment(s, qqSongId, qqMid, selfQq))
    .filter((x: UnifiedComment | null): x is UnifiedComment => Boolean(x));

  const replyCount =
    Number(raw.subcommentnum ?? raw.ReplyCnt ?? raw.SubCommentNum ?? inlineSubComments.length ?? 0) || 0;

  const isSelfQq = Boolean(
    raw.is_own ||
      raw.IsMine ||
      localPostedCommentIds.has(id) ||
      (selfQq?.uin && rawUin && selfQq.uin === rawUin) ||
      (selfQq?.uid && userId && selfQq.uid === userId),
  );

  return {
    id,
    rootId: String(raw.rootcommentid || id),
    platform: "qq",
    userName: String(raw.nick || raw.Nick || "QQ 音乐用户"),
    avatar,
    userId,
    content,
    emoPic,
    images: images.length ? images : undefined,
    timeMs,
    ipLocation: typeof raw.location === "string" && raw.location ? raw.location : undefined,
    likeCount: Number(raw.praisenum ?? raw.PraiseNum ?? 0) || 0,
    liked: Number(raw.ispraise ?? raw.IsPraised ?? 0) === 1,
    replyCount: Math.max(replyCount, inlineSubComments.length),
    replyToCommentId,
    replyToUserName,
    replyToUserId,
    replyToContent,
    inlineSubComments: inlineSubComments.length ? inlineSubComments : undefined,
    parentPreview,
    canDelete: isSelfQq,
    qqSongId,
    qqMid,
    qqSeqNo: raw.seqno ? String(raw.seqno) : undefined,
  };
}

function parseKugouTime(raw: any): { ms: number; str?: string } {
  const s = String(raw || "").trim();
  if (!s) return { ms: 0 };
  if (/^\d{10}$/.test(s)) return { ms: Number(s) * 1000 };
  if (/^\d{13}$/.test(s)) return { ms: Number(s) };
  const parsed = Date.parse(s.replace(/-/g, "/"));
  return Number.isFinite(parsed) ? { ms: parsed, str: s } : { ms: 0, str: s };
}

/**
 * 解析酷狗评论/楼中楼末尾内联的 `//@昵称:被引用原句` 语法（6 重防误伤）：
 *   - 排除 URL 中的 `://@`（要求 `//@` 前一位不是 `:`）
 *   - 昵称限制 1~40 字且不含换行，按首个半角/全角冒号拆分；异常格式安全保留原文
 *   - 多层套娃 `//@A:foo//@B:bar` 仅截取最直接一层引文 `"foo"`
 */
export function parseKugouInlineReply(rawContent: string): {
  body: string;
  replyToUserName?: string;
  replyToContent?: string;
  hasInlineReply: boolean;
} {
  const text = String(rawContent || "").trim();
  if (!text) return { body: "", hasInlineReply: false };

  const findNextReplyMarker = (str: string, from: number): number => {
    let cursor = from;
    while (cursor < str.length) {
      const idx = str.indexOf("//@", cursor);
      if (idx < 0) return -1;
      if (idx > 0 && str[idx - 1] === ":") {
        cursor = idx + 3;
        continue;
      }
      return idx;
    }
    return -1;
  };

  const atIdx = findNextReplyMarker(text, 0);
  if (atIdx < 0) return { body: text, hasInlineReply: false };

  const afterAt = text.slice(atIdx + 3);
  const nextAtIdx = findNextReplyMarker(afterAt, 0);
  const firstSegment = nextAtIdx >= 0 ? afterAt.slice(0, nextAtIdx) : afterAt;
  const match = firstSegment.match(/^([^:：\r\n]{1,40})[:：]([\s\S]*)$/);
  if (!match) {
    return { body: text, hasInlineReply: false };
  }

  const nick = match[1].trim();
  if (!nick) return { body: text, hasInlineReply: false };

  return {
    body: text.slice(0, atIdx).trim(),
    replyToUserName: nick,
    replyToContent: match[2].trim() || undefined,
    hasInlineReply: true,
  };
}

function extractKugouImages(raw: any): string[] {
  return collectCommentImages([raw?.images, raw?.emo_pic, raw?.pic_url]);
}

function mapKugouComment(
  raw: any,
  specialId: string,
  mixsongid: string,
  selfUid: string,
): UnifiedComment | null {
  if (!raw || typeof raw !== "object") return null;
  const id = String(raw.id ?? raw.cid ?? "");
  if (!id) return null;

  const rawText = String(raw.content || "").trim();
  const images = extractKugouImages(raw);
  const emoPic = images[0];
  const parsed = parseKugouInlineReply(rawText);
  const content = parsed.hasInlineReply ? parsed.body || (emoPic ? "" : rawText) : rawText;
  if (!content && !emoPic) return null;

  const { ms, str } = parseKugouTime(raw.addtime || raw.create_time);
  const uid = raw.user_id && String(raw.user_id) !== "0" ? String(raw.user_id) : "";
  const avatar = normalizeCommentImageUrl(raw.user_pic || raw.avatar || raw.pic);
  const likeObj = raw.like || {};
  const likeCount = Number(likeObj.count ?? raw.like_count ?? raw.praise_num ?? 0) || 0;
  const liked = Number(likeObj.is_like ?? raw.is_like ?? 0) === 1;

  const rootId = String(raw.tid || id);
  const isFloorReply = Number(raw.is_reply) === 1 || (Boolean(raw.tid) && String(raw.tid) !== id);
  const rawPid = String(raw.reply_id ?? raw.pid ?? raw.pcomment_id ?? "").trim();
  const pidNum = /^\d+$/.test(rawPid) ? Number(rawPid) : -1;
  const hasNonZeroPid = Boolean(rawPid && rawPid !== "0" && (pidNum > 0 || pidNum < 0));
  const isDirectToRoot = isFloorReply && (!hasNonZeroPid || rawPid === rootId);

  const structReplyName =
    String(raw.reply_user_name ?? raw.puser_name ?? raw.to_user_name ?? raw.reply_nickname ?? "").trim() || undefined;
  const rawReplyUid = String(raw.reply_user_id ?? raw.puser_id ?? raw.to_user_id ?? "").trim();
  const structReplyUid = rawReplyUid && rawReplyUid !== "0" ? rawReplyUid : undefined;
  const structReplyContent = String(raw.reply_content ?? raw.pcontent ?? raw.to_content ?? "").trim() || undefined;

  let replyToCommentId: string | undefined;
  let replyToUserName: string | undefined;
  let replyToUserId: string | undefined;
  let replyToContent: string | undefined;
  let parentPreview: { userName: string; content: string } | undefined;

  if (isDirectToRoot) {
    // 酷狗楼中楼 pid=0 直接回复楼主：剥离末尾重复的 //@楼主:主评原文，且即便是楼主改名也不误标 ▸ @旧名
    replyToCommentId = rootId;
  } else if (isFloorReply) {
    // 酷狗楼中楼 pid>0 回复楼内某条子回复：与网易云 / QQ 100% 统一渲染为 A ▸ @B + 单行竖线引文
    replyToCommentId = rawPid;
    replyToUserName = structReplyName || parsed.replyToUserName;
    replyToUserId = structReplyUid;
    replyToContent = structReplyContent || parsed.replyToContent;
  } else {
    // 主评流（如最新评）若偶发带 //@ 引文：统一转为卡片 .eg-quote
    replyToCommentId = hasNonZeroPid ? rawPid : undefined;
    replyToUserName = structReplyName || parsed.replyToUserName;
    replyToUserId = structReplyUid;
    replyToContent = structReplyContent || parsed.replyToContent;
    if (replyToUserName && replyToContent) {
      parentPreview = { userName: replyToUserName, content: replyToContent };
    }
  }

  return {
    id,
    rootId,
    platform: "kugou",
    userName: String(raw.user_name || raw.nickname || raw.nick || "酷狗用户"),
    avatar,
    userId: uid || undefined,
    content,
    emoPic,
    images: images.length ? images : undefined,
    timeMs: ms,
    timeStr: str,
    ipLocation: typeof raw.location === "string" && raw.location ? raw.location : undefined,
    likeCount,
    liked,
    replyCount: Number(raw.reply_num ?? 0) || 0,
    replyToCommentId,
    replyToUserName,
    replyToUserId,
    replyToContent,
    parentPreview,
    canDelete: Boolean(localPostedCommentIds.has(id) || (selfUid && uid && selfUid === uid)),
    kgSpecialId: specialId || String(raw.special_child_id || ""),
    kgTid: rootId,
    kgMixSongId: mixsongid,
  };
}

async function resolveQqTarget(track: Track): Promise<{ songid: string; songmid: string } | null> {
  let item = getQqTrackById(track.id);
  if (!item?.songmid && track.name) {
    const hits = await qqSearchSongs(`${track.name} ${track.artist || ""}`.trim(), 5).catch(() => []);
    const hit = hits.find((h) => h.id === track.id) ?? hits[0];
    if (hit?.songmid) {
      item = { ...hit, id: track.id };
      registerQqTrack(item);
    }
  }
  if (!item?.songmid && !item?.songid) return null;
  return {
    songid: item.songid ? String(item.songid) : "",
    songmid: item.songmid || "",
  };
}

async function resolveKugouTarget(track: Track): Promise<{ mixsongid: string; name: string } | null> {
  let item = getKugouTrackById(track.id);
  if (!item?.albumAudioId && track.name) {
    const hits = await kugouSearchSongs(`${track.name} ${track.artist || ""}`.trim(), 5).catch(() => []);
    const hit = hits.find((h) => h.id === track.id) ?? hits[0];
    if (hit?.albumAudioId) {
      item = { ...hit, id: track.id };
      registerKugouTrack(item);
    }
  }
  if (!item?.albumAudioId) return null;
  return { mixsongid: String(item.albumAudioId), name: `${track.artist ? `${track.artist} - ` : ""}${track.name}` };
}

/** 轻量预取歌曲总评论数：直接复用首屏热评预载，一次请求同时点亮底栏角标与 0ms 秒开乐评 */
export async function fetchTrackCommentCount(track: Track): Promise<number | null> {
  const hit = countCache.get(track.id);
  if (hit && Date.now() - hit.at < COUNT_TTL_MS) return hit.count;
  const plat = platformOfTrackId(track.id);
  if (plat === "spotify") return null;

  const cachedHot = getCachedTrackComments(track, "hot", plat);
  if (cachedHot) return cachedHot.total;

  const prefetched = await prefetchTrackComments(track, "hot", plat);
  if (prefetched && Number.isFinite(prefetched.total)) return prefetched.total;
  return countCache.get(track.id)?.count ?? null;
}

/** 分页读取歌曲评论（支持热评 / 最新切换，首屏自动走 3 分钟 LRU 缓存 + 并发去重） */
export async function fetchTrackComments(
  track: Track,
  opts: {
    sort: CommentSortMode;
    page: number;
    pageSize?: number;
    cursor?: string;
    platformOverride?: MusicPlatform;
    force?: boolean;
  },
): Promise<CommentPageResult> {
  const platform = opts.platformOverride ?? platformOfTrackId(track.id);
  const page = Math.max(1, opts.page || 1);
  const pageSize = opts.pageSize ?? 20;

  if (platform === "spotify") {
    return {
      ok: true,
      platform: "spotify",
      total: 0,
      items: [],
      hasMore: false,
      unsupportedReason: "Spotify 官方未对音乐曲目开放评论区",
    };
  }

  const isFirstPage = page === 1 && !opts.cursor;
  const cacheKey = pageCacheKey(track.id, platform, opts.sort);
  if (isFirstPage && !opts.force) {
    const cached = getCachedTrackComments(track, opts.sort, platform);
    if (cached) return cached;
    const inflight = pageInflight.get(cacheKey);
    if (inflight) return inflight;
  }

  const runFetch = async (): Promise<CommentPageResult> => {
    if (platform === "netease") {
      const selfUid = localStorage.getItem("cookie") ? await currentUserId().catch(() => null) : null;
      const sortType = opts.sort === "hot" ? "2" : "3";
      const params: Record<string, string> = {
        type: "0",
        id: String(track.id),
        pageNo: String(page),
        pageSize: String(pageSize),
        sortType,
      };
      if (opts.sort === "latest" && opts.cursor) params.cursor = opts.cursor;
      const res = await neFetch<{
        code?: number;
        data?: { comments?: any[]; totalCount?: number; hasMore?: boolean; cursor?: string };
      }>("/comment/new", params);

      if (res?.data && Array.isArray(res.data.comments)) {
        const items = res.data.comments.map((c) => mapNeteaseComment(c, selfUid)).filter((x): x is UnifiedComment => Boolean(x));
        const total = Number(res.data.totalCount ?? items.length) || 0;
        const result: CommentPageResult = {
          ok: true,
          platform: "netease",
          total,
          items,
          hasMore: Boolean(res.data.hasMore) && items.length > 0,
          cursor: res.data.cursor ? String(res.data.cursor) : undefined,
        };
        if (isFirstPage) setCachedPage(track.id, "netease", opts.sort, result);
        else countCache.set(track.id, { count: total, at: Date.now() });
        return result;
      }

      // 兜底旧接口 /comment/music
      const legacy = await neFetch<{
        code?: number;
        total?: number;
        more?: boolean;
        hotComments?: any[];
        comments?: any[];
      }>("/comment/music", {
        id: String(track.id),
        limit: String(pageSize),
        offset: String((page - 1) * pageSize),
      });
      if (legacy && (Array.isArray(legacy.comments) || Array.isArray(legacy.hotComments))) {
        const rawList = opts.sort === "hot" && page === 1 && legacy.hotComments?.length ? legacy.hotComments : legacy.comments || [];
        const items = rawList.map((c) => mapNeteaseComment(c, selfUid)).filter((x): x is UnifiedComment => Boolean(x));
        const total = Number(legacy.total ?? items.length) || 0;
        const result: CommentPageResult = {
          ok: true,
          platform: "netease",
          total,
          items,
          hasMore: opts.sort === "hot" ? false : Boolean(legacy.more),
        };
        if (isFirstPage) setCachedPage(track.id, "netease", opts.sort, result);
        else countCache.set(track.id, { count: total, at: Date.now() });
        return result;
      }
      return { ok: false, platform: "netease", total: 0, items: [], hasMore: false, error: "拉取网易云评论失败，请稍后重试" };
    }

    if (platform === "qq") {
      const target = await resolveQqTarget(track);
      if (!target) {
        return { ok: false, platform: "qq", total: 0, items: [], hasMore: false, error: "缺少 QQ 音乐歌曲标识，无法读取评论" };
      }
      const res = await qqApi<{
        result?: number;
        errMsg?: string;
        data?: {
          songId?: string;
          comment?: { commenttotal?: number; commentlist?: any[] };
          hotComment?: { commenttotal?: number; commentlist?: any[] };
        };
      }>("/comment", {
        ...(target.songid ? { id: target.songid } : {}),
        ...(target.songmid ? { mid: target.songmid } : {}),
        pageNo: page,
        pageSize,
        type: opts.sort === "hot" ? 1 : 0,
        biztype: 1,
        ...(opts.cursor ? { lastCommentId: opts.cursor } : {}),
      });
      if (!res || res.result !== 100 || !res.data) {
        return { ok: false, platform: "qq", total: 0, items: [], hasMore: false, error: res?.errMsg || "拉取 QQ 音乐评论失败" };
      }
      const resolvedSongId = String(res.data.songId || target.songid || "");
      const selfQq = getQqSelfIdentity();
      const hotRaw = Array.isArray(res.data.hotComment?.commentlist) ? res.data.hotComment!.commentlist : [];
      const latestRaw = Array.isArray(res.data.comment?.commentlist) ? res.data.comment!.commentlist : [];
      const hotItems = (hotRaw.length ? hotRaw : latestRaw)
        .map((c) => mapQqComment(c, resolvedSongId, target.songmid, selfQq))
        .filter((x): x is UnifiedComment => Boolean(x));
      const latestItems = latestRaw
        .map((c) => mapQqComment(c, resolvedSongId, target.songmid, selfQq))
        .filter((x): x is UnifiedComment => Boolean(x));
      const total = Number(res.data.comment?.commenttotal ?? res.data.hotComment?.commenttotal ?? Math.max(hotItems.length, latestItems.length)) || 0;
      const meta = { qqSongId: resolvedSongId, qqMid: target.songmid };

      if (isFirstPage) {
        const lastLatest = latestItems[latestItems.length - 1];
        const hotResult: CommentPageResult = {
          ok: true,
          platform: "qq",
          total,
          items: hotItems,
          // QQ 首屏已聚合 CommentList2 + CommentList3 全量精选热评（常为 15~30 条），避免未登录 H5 cmd=6 重复翻页
          hasMore: false,
          meta,
        };
        const latestResult: CommentPageResult = {
          ok: true,
          platform: "qq",
          total,
          items: latestItems,
          hasMore: latestItems.length >= Math.min(pageSize, 10) && total > latestItems.length,
          cursor: lastLatest?.qqSeqNo || lastLatest?.id,
          meta,
        };
        if (hotItems.length) setCachedPage(track.id, "qq", "hot", hotResult);
        if (latestItems.length) setCachedPage(track.id, "qq", "latest", latestResult);
        if (!hotItems.length && !latestItems.length) {
          setCachedPage(track.id, "qq", opts.sort, opts.sort === "hot" ? hotResult : latestResult);
        }
        return opts.sort === "hot" ? hotResult : latestResult;
      }

      const items = opts.sort === "hot" ? hotItems : latestItems;
      const lastItem = items[items.length - 1];
      countCache.set(track.id, { count: total, at: Date.now() });
      return {
        ok: true,
        platform: "qq",
        total,
        items,
        hasMore: opts.sort === "latest" && items.length >= Math.min(pageSize, 10),
        cursor: lastItem?.qqSeqNo || lastItem?.id,
        meta,
      };
    }

    // 酷狗音乐（热评走 /mcomment/v1/cmtlist 热度排序，最新评走 m.comment.service 时间倒序通道，各自独立分页与缓存！）
    const kgTarget = await resolveKugouTarget(track);
    if (!kgTarget) {
      return { ok: false, platform: "kugou", total: 0, items: [], hasMore: false, error: "缺少酷狗歌曲 mixsongid，无法读取评论" };
    }
    const selfUid = String(loadMultiAuth().accounts.kugou.uid || "");
    const knownSpecialId = kgSpecialIdByTrack.get(track.id) || "";
    const res = await kgApi<{
      status?: number;
      err_code?: number;
      count?: number;
      childrenid?: string | number;
      hotlist?: any[];
      weight_list?: any[];
      list?: any[];
    }>("/comment/music", {
      mixsongid: kgTarget.mixsongid,
      page,
      pagesize: pageSize,
      sort: opts.sort === "latest" ? "latest" : "hot",
      ...(knownSpecialId ? { special_id: knownSpecialId } : {}),
    });
    if (!res) {
      return { ok: false, platform: "kugou", total: 0, items: [], hasMore: false, error: "酷狗评论接口无响应，请稍后重试" };
    }
    const specialId = String(
      res.childrenid ?? res.list?.[0]?.special_child_id ?? res.weight_list?.[0]?.special_child_id ?? knownSpecialId ?? "",
    );
    if (specialId) kgSpecialIdByTrack.set(track.id, specialId);

    const rawList =
      opts.sort === "hot" && Array.isArray(res.weight_list) && res.weight_list.length
        ? res.weight_list
        : Array.isArray(res.list)
          ? res.list
          : [];
    const items = rawList
      .map((c) => mapKugouComment(c, specialId, kgTarget.mixsongid, selfUid))
      .filter((x): x is UnifiedComment => Boolean(x));
    const total = Number(res.count ?? items.length) || 0;
    const meta = { kgSpecialId: specialId, kgMixSongId: kgTarget.mixsongid };
    const hasMore = items.length >= Math.min(pageSize, 10) && (total <= 0 || page * pageSize < total);

    const result: CommentPageResult = {
      ok: true,
      platform: "kugou",
      total,
      items,
      hasMore,
      meta,
    };
    if (isFirstPage) setCachedPage(track.id, "kugou", opts.sort, result);
    else countCache.set(track.id, { count: total, at: Date.now() });
    return result;
  };

  if (isFirstPage) {
    const p = runFetch().finally(() => {
      if (pageInflight.get(cacheKey) === p) pageInflight.delete(cacheKey);
    });
    pageInflight.set(cacheKey, p);
    return p;
  }
  return runFetch();
}

/** 读取楼中楼子回复（首屏自动走 3 分钟 LRU 缓存 + 并发去重，三平台均支持完整分页续载） */
export async function fetchFloorReplies(
  track: Track,
  parent: UnifiedComment,
  page = 1,
  force = false,
  cursor?: string,
): Promise<FloorRepliesResult> {
  const plat = parent.platform;
  const isFirst = page === 1 && !cursor;
  const cacheKey = floorCacheKey(track.id, plat, parent.id);

  if (isFirst && !force) {
    const cached = getCachedFloorReplies(track.id, parent);
    if (cached) return cached;
    const inflight = floorReplyInflight.get(cacheKey);
    if (inflight) return inflight;
  }

  const runFetch = async (): Promise<FloorRepliesResult> => {
    if (plat === "netease") {
      const selfUid = localStorage.getItem("cookie") ? await currentUserId().catch(() => null) : null;
      const params: Record<string, string> = {
        parentCommentId: parent.id,
        id: String(track.id),
        type: "0",
        limit: "20",
      };
      if (cursor) params.time = cursor;
      const res = await neFetch<{
        data?: { comments?: any[]; totalCount?: number; hasMore?: boolean; time?: number | string };
      }>("/comment/floor", params);
      const list = res?.data?.comments || [];
      const items = list.map((c) => mapNeteaseComment(c, selfUid)).filter((x): x is UnifiedComment => Boolean(x));
      const total = Math.max(Number(res?.data?.totalCount ?? 0), parent.replyCount, items.length);
      const rawNextTime =
        Number(res?.data?.time || 0) > 0
          ? Number(res!.data!.time)
          : items.length
            ? items[items.length - 1].timeMs
            : 0;
      const nextCursor = rawNextTime > 0 ? String(rawNextTime) : undefined;
      const hasMore =
        typeof res?.data?.hasMore === "boolean"
          ? res.data.hasMore && items.length > 0
          : items.length >= 20 && Boolean(nextCursor);
      const result: FloorRepliesResult = {
        ok: Boolean(res?.data),
        items,
        total,
        hasMore,
        cursor: nextCursor,
        error: res?.data ? undefined : "拉取楼中楼回复失败",
      };
      if (isFirst && result.ok) setCachedFloorReplies(track.id, parent, result);
      return result;
    }
    if (plat === "qq") {
      const pageSize = 20;
      const res = await qqApi<{
        result?: number;
        data?: { total?: number; nextSeq?: string; hasMore?: boolean; list?: any[] };
      }>("/comment/floor", {
        ...(parent.qqSongId ? { id: parent.qqSongId } : {}),
        ...(parent.qqMid ? { mid: parent.qqMid } : {}),
        rootId: parent.rootId || parent.id,
        pageNo: page,
        pageSize,
        ...(cursor ? { lastSeq: cursor } : {}),
      });
      const list = Array.isArray(res?.data?.list) ? res!.data!.list : [];
      const selfQq = getQqSelfIdentity();
      const mapped = list
        .map((c) => mapQqComment(c, parent.qqSongId || "", parent.qqMid || "", selfQq))
        .filter((x): x is UnifiedComment => Boolean(x));
      // 若 QQ 楼中楼接口极端受限返回空，无痕回退主评随附的 inlineSubComments，绝不空白
      const usedFallbackInline = mapped.length === 0 && isFirst && Boolean(parent.inlineSubComments?.length);
      const effectiveItems = usedFallbackInline ? parent.inlineSubComments! : mapped;
      const ok = Boolean(res?.result === 100) || effectiveItems.length > 0;
      const total = Math.max(Number(res?.data?.total ?? 0), parent.replyCount, effectiveItems.length);
      const nextCursor = res?.data?.nextSeq || (mapped.length ? mapped[mapped.length - 1].qqSeqNo : undefined) || undefined;
      const hasMore = usedFallbackInline
        ? false
        : typeof res?.data?.hasMore === "boolean"
          ? res.data.hasMore && mapped.length > 0
          : mapped.length >= Math.min(pageSize, 10) && (total <= 0 || page * pageSize < total);
      const result: FloorRepliesResult = {
        ok,
        items: effectiveItems,
        total,
        hasMore,
        cursor: nextCursor,
      };
      if (isFirst && result.ok) setCachedFloorReplies(track.id, parent, result);
      return result;
    }
    if (plat === "kugou") {
      if (!parent.kgSpecialId) return { ok: false, items: [], total: 0, hasMore: false, error: "缺少酷狗楼层资源 ID" };
      const selfUid = String(loadMultiAuth().accounts.kugou.uid || "");
      const pageSize = 20;
      const res = await kgApi<{ list?: any[]; count?: number }>("/comment/floor", {
        special_id: parent.kgSpecialId,
        tid: parent.kgTid || parent.id,
        ...(parent.kgMixSongId ? { mixsongid: parent.kgMixSongId } : {}),
        page,
        pagesize: pageSize,
      });
      const list = Array.isArray(res?.list) ? res.list : [];
      const items = list
        .map((c) => mapKugouComment(c, parent.kgSpecialId || "", parent.kgMixSongId || "", selfUid))
        .filter((x): x is UnifiedComment => Boolean(x));
      const total = Math.max(Number(res?.count ?? 0), parent.replyCount, items.length);
      const hasMore = items.length >= Math.min(pageSize, 10) && (total <= 0 || page * pageSize < total);
      const result: FloorRepliesResult = {
        ok: Boolean(res),
        items,
        total,
        hasMore,
      };
      if (isFirst && result.ok) setCachedFloorReplies(track.id, parent, result);
      return result;
    }
    return { ok: false, items: [], total: 0, hasMore: false };
  };

  if (isFirst) {
    const p = runFetch().finally(() => {
      if (floorReplyInflight.get(cacheKey) === p) floorReplyInflight.delete(cacheKey);
    });
    floorReplyInflight.set(cacheKey, p);
    return p;
  }
  return runFetch();
}

/** 发表评论或回复评论（严格校验上游写回，绝不伪造成功） */
export async function postTrackComment(
  track: Track,
  opts: {
    content: string;
    replyTo?: UnifiedComment | null;
    meta?: CommentPageResult["meta"];
    platformOverride?: MusicPlatform;
  },
  allowRefreshRetry = true,
): Promise<CommentWriteResult> {
  const plat = opts.platformOverride ?? platformOfTrackId(track.id);
  const text = opts.content.trim();
  if (!text) return { ok: false, error: "请输入评论内容" };
  const limit = maxCommentLength(plat);
  if (text.length > limit) return { ok: false, error: `评论字数超出上限（最多 ${limit} 字）` };

  if (plat === "spotify") {
    return { ok: false, unsupported: true, error: "Spotify 曲目不支持发表原生评论" };
  }
  if (!isCommentPlatformSignedIn(plat)) {
    return { ok: false, authRequired: true, error: "请先登录对应平台账号后再发表评论" };
  }

  if (plat === "netease") {
    const isReply = Boolean(opts.replyTo?.id);
    const params: Record<string, string> = {
      t: isReply ? "2" : "1",
      type: "0",
      id: String(track.id),
      content: text,
      timestamp: String(Date.now()),
    };
    if (isReply && opts.replyTo) params.commentId = opts.replyTo.id;
    const res = await neFetch<{ code?: number; message?: string; msg?: string; comment?: any }>("/comment", params);
    if (!res) return { ok: false, error: "网易云接口无响应，发送失败" };
    if (res.code === 301) return { ok: false, authRequired: true, error: "网易云登录已失效，请重新登录" };
    if (res.code === 200) {
      const [selfUid, actor] = await Promise.all([
        currentUserId().catch(() => null),
        fetchCommentActorProfile("netease").catch(() => null),
      ]);
      const mapped = res.comment ? mapNeteaseComment(res.comment, selfUid) : null;
      const newComment: UnifiedComment = mapped
        ? {
            ...mapped,
            userName: mapped.userName || actor?.name || "网易云用户",
            avatar: mapped.avatar || actor?.avatar,
            replyToCommentId: mapped.replyToCommentId || opts.replyTo?.id,
            replyToUserName: mapped.replyToUserName || opts.replyTo?.userName,
            replyToUserId: mapped.replyToUserId || opts.replyTo?.userId,
            replyToContent: mapped.replyToContent || opts.replyTo?.content,
          }
        : {
            id: `local-ne-${Date.now()}`,
            rootId: opts.replyTo?.rootId || opts.replyTo?.id,
            platform: "netease",
            userName: actor?.name || "网易云用户",
            avatar: actor?.avatar,
            userId: actor?.userId || (selfUid ? String(selfUid) : undefined),
            content: text,
            timeMs: Date.now(),
            likeCount: 0,
            liked: false,
            replyCount: 0,
            replyToCommentId: opts.replyTo?.id,
            replyToUserName: opts.replyTo?.userName,
            replyToUserId: opts.replyTo?.userId,
            replyToContent: opts.replyTo?.content,
            canDelete: true,
          };
      if (newComment.id && !newComment.id.startsWith("local-")) {
        localPostedCommentIds.add(newComment.id);
      }
      return { ok: true, newComment };
    }
    return { ok: false, error: res.message || res.msg || `网易云发表评论失败(${res.code ?? "err"})` };
  }

  if (plat === "qq") {
    const target = opts.meta?.qqSongId || opts.meta?.qqMid
      ? { songid: opts.meta.qqSongId || "", songmid: opts.meta.qqMid || "" }
      : await resolveQqTarget(track);
    if (!target) return { ok: false, error: "无法解析 QQ 音乐歌曲 ID" };
    const res = await qqApi<{ result?: number; errMsg?: string; data?: { newCommentId?: string } }>("/comment/send", {
      ...(target.songid ? { id: target.songid } : {}),
      ...(target.songmid ? { mid: target.songmid } : {}),
      biztype: 1,
      content: text,
      ...(opts.replyTo?.id ? { replyId: opts.replyTo.id, rootId: opts.replyTo.rootId || opts.replyTo.id } : {}),
    });
    if (res?.result === 100) {
      const actor = getCachedCommentActorProfile("qq");
      const newId = String(res.data?.newCommentId || `local-qq-${Date.now()}`);
      const newComment: UnifiedComment = {
        id: newId,
        rootId: opts.replyTo?.rootId || opts.replyTo?.id || newId,
        platform: "qq",
        userName: actor?.name || "QQ 音乐用户",
        avatar: actor?.avatar,
        userId: actor?.userId,
        content: text,
        timeMs: Date.now(),
        likeCount: 0,
        liked: false,
        replyCount: 0,
        replyToCommentId: opts.replyTo?.id,
        replyToUserName: opts.replyTo?.userName,
        replyToUserId: opts.replyTo?.userId,
        replyToContent: opts.replyTo?.content,
        canDelete: true,
        qqSongId: target.songid,
        qqMid: target.songmid,
      };
      if (newComment.id && !newComment.id.startsWith("local-")) {
        localPostedCommentIds.add(newComment.id);
      }
      return { ok: true, newComment };
    }
    if (res?.result === 301) {
      if (allowRefreshRetry) {
        const refreshed = await refreshQqSession();
        if (refreshed === "ok") return postTrackComment(track, opts, false);
      }
      return { ok: false, authRequired: true, error: res.errMsg || "QQ 音乐登录已失效，请重新扫码登录" };
    }
    return { ok: false, error: res?.errMsg || "QQ 音乐发送评论失败" };
  }

  // 酷狗音乐
  const kgTarget = opts.meta?.kgMixSongId
    ? { mixsongid: opts.meta.kgMixSongId, name: `${track.artist ? `${track.artist} - ` : ""}${track.name}` }
    : await resolveKugouTarget(track);
  if (!kgTarget) return { ok: false, error: "缺少酷狗 mixsongid，无法发表评论" };

  const isReply = Boolean(opts.replyTo?.id);
  const kgTid = opts.replyTo?.kgTid || opts.replyTo?.rootId || opts.replyTo?.id || "";
  const isReplyingToRoot = Boolean(isReply && opts.replyTo && opts.replyTo.id === kgTid);
  const endpoint = isReply ? "/comment/floor/send" : "/comment/music/send";
  const params: Record<string, string | number> = isReply
    ? {
        special_id: opts.replyTo?.kgSpecialId || opts.meta?.kgSpecialId || "",
        tid: kgTid,
        pid: isReplyingToRoot ? 0 : opts.replyTo?.id || 0,
        is_t: isReplyingToRoot ? 1 : 0,
        ...(!isReplyingToRoot && opts.replyTo?.userName
          ? {
              reply_user_name: opts.replyTo.userName,
              reply_content: opts.replyTo.content || "",
            }
          : {}),
        content: text,
        name: kgTarget.name,
        mixsongid: kgTarget.mixsongid,
      }
    : {
        mixsongid: kgTarget.mixsongid,
        ...(opts.meta?.kgSpecialId ? { special_id: opts.meta.kgSpecialId } : {}),
        content: text,
        name: kgTarget.name,
      };
  const res = await kgApi<{
    status?: number;
    err_code?: number;
    error_code?: number;
    msg?: string;
    error?: string;
    id?: string | number;
    cid?: string | number;
    data?: { id?: string | number; cid?: string | number; comment_id?: string | number };
  }>(
    endpoint,
    params,
    true,
  );
  const code = Number(res?.err_code ?? res?.error_code ?? (res?.status === 1 ? 0 : -1));
  if (res && (res.status === 1 || code === 0)) {
    const actor = getCachedCommentActorProfile("kugou");
    const remoteKgId = String(res.data?.id ?? res.data?.cid ?? res.data?.comment_id ?? res.id ?? res.cid ?? "").trim();
    const newId = remoteKgId || `local-kg-${Date.now()}`;
    if (remoteKgId) localPostedCommentIds.add(remoteKgId);
    const newComment: UnifiedComment = {
      id: newId,
      rootId: kgTid || newId,
      platform: "kugou",
      userName: actor?.name || "酷狗用户",
      avatar: actor?.avatar,
      userId: actor?.userId,
      content: text,
      timeMs: Date.now(),
      likeCount: 0,
      liked: false,
      replyCount: 0,
      replyToCommentId: isReply ? (isReplyingToRoot ? kgTid : opts.replyTo?.id) : undefined,
      replyToUserName: isReply && !isReplyingToRoot ? opts.replyTo?.userName : undefined,
      replyToUserId: isReply && !isReplyingToRoot ? opts.replyTo?.userId : undefined,
      replyToContent: isReply && !isReplyingToRoot ? opts.replyTo?.content : undefined,
      canDelete: true,
      kgSpecialId: opts.replyTo?.kgSpecialId || opts.meta?.kgSpecialId || "",
      kgTid: kgTid || newId,
      kgMixSongId: kgTarget.mixsongid,
    };
    return { ok: true, newComment };
  }
  if (allowRefreshRetry && (code === 20010 || code === 20001 || code === 301)) {
    const r = await refreshKugouSession();
    if (r === "ok") return postTrackComment(track, opts, false);
    if (r === "expired") return { ok: false, authRequired: true, error: "酷狗登录态已失效，请重新登录" };
  }
  return { ok: false, error: res?.msg || res?.error || `酷狗发送评论失败(${code})` };
}

/** 点赞 / 取消点赞评论（真实云端写入，失败自动回滚不造假） */
export async function toggleCommentLike(
  track: Track,
  comment: UnifiedComment,
  nextLiked: boolean,
  allowRefreshRetry = true,
): Promise<CommentWriteResult> {
  const plat = comment.platform;
  if (plat === "spotify") return { ok: false, unsupported: true, error: "Spotify 无歌曲评论" };
  if (!isCommentPlatformSignedIn(plat)) {
    return { ok: false, authRequired: true, error: "请先登录对应平台账号后再点赞" };
  }

  if (plat === "netease") {
    const res = await neFetch<{ code?: number; message?: string; msg?: string }>("/comment/like", {
      id: String(track.id),
      cid: comment.id,
      t: nextLiked ? "1" : "0",
      type: "0",
      timestamp: String(Date.now()),
    });
    if (res?.code === 200) return { ok: true };
    if (res?.code === 301) return { ok: false, authRequired: true, error: "网易云登录已失效，请重新登录" };
    return { ok: false, error: res?.message || res?.msg || "网易云点赞失败" };
  }

  if (plat === "qq") {
    const res = await qqApi<{ result?: number; errMsg?: string }>("/comment/like", {
      id: comment.id,
      type: nextLiked ? 1 : 2,
      ...(comment.qqSongId ? { songId: comment.qqSongId } : {}),
      ...(comment.qqMid ? { mid: comment.qqMid } : {}),
      biztype: 1,
    });
    if (res?.result === 100) return { ok: true };
    if (res?.result === 301) {
      if (allowRefreshRetry) {
        const refreshed = await refreshQqSession();
        if (refreshed === "ok") return toggleCommentLike(track, comment, nextLiked, false);
      }
      return { ok: false, authRequired: true, error: res.errMsg || "QQ 音乐登录已失效，请重新登录" };
    }
    return { ok: false, error: res?.errMsg || "QQ 音乐评论点赞失败" };
  }

  // 酷狗音乐
  const res = await kgApi<{ status?: number; err_code?: number; error_code?: number; msg?: string; error?: string }>(
    "/comment/music/like",
    {
      cid: comment.id,
      action: nextLiked ? 1 : 0,
      ...(comment.kgSpecialId ? { special_id: comment.kgSpecialId } : {}),
      ...(comment.kgMixSongId ? { mixsongid: comment.kgMixSongId } : {}),
      ...(comment.kgTid ? { tid: comment.kgTid } : {}),
    },
    true,
  );
  const code = Number(res?.err_code ?? res?.error_code ?? (res?.status === 1 ? 0 : -1));
  if (res && (res.status === 1 || code === 0)) return { ok: true };
  if (allowRefreshRetry && (code === 20010 || code === 20001 || code === 301)) {
    const r = await refreshKugouSession();
    if (r === "ok") return toggleCommentLike(track, comment, nextLiked, false);
    if (r === "expired") return { ok: false, authRequired: true, error: "酷狗登录态已失效，请重新登录" };
  }
  return { ok: false, error: res?.msg || res?.error || "酷狗暂不支持或风控拦截了该评论点赞" };
}

/** 删除自己发表的评论 */
export async function deleteTrackComment(
  track: Track,
  comment: UnifiedComment,
  allowRefreshRetry = true,
): Promise<CommentWriteResult> {
  const plat = comment.platform;
  if (!isCommentPlatformSignedIn(plat)) {
    return { ok: false, authRequired: true, error: "请先登录对应平台账号" };
  }
  if (!comment.id || comment.id.startsWith("local-")) {
    return { ok: false, error: "评论正在云端同步中，请点右上角刷新后再删除" };
  }
  if (plat === "netease") {
    const res = await neFetch<{ code?: number; message?: string }>("/comment", {
      t: "0",
      type: "0",
      id: String(track.id),
      commentId: comment.id,
      timestamp: String(Date.now()),
    });
    if (res?.code === 200) {
      localPostedCommentIds.delete(comment.id);
      return { ok: true };
    }
    if (res?.code === 301) return { ok: false, authRequired: true, error: "网易云登录已失效" };
    return { ok: false, error: res?.message || "删除网易云评论失败" };
  }
  if (plat === "qq") {
    const res = await qqApi<{ result?: number; errMsg?: string }>("/comment/del", {
      id: comment.id,
      ...(comment.qqSongId ? { songId: comment.qqSongId } : {}),
      ...(comment.qqMid ? { mid: comment.qqMid } : {}),
      biztype: 1,
    });
    if (res?.result === 100) {
      localPostedCommentIds.delete(comment.id);
      return { ok: true };
    }
    if (res?.result === 301 && allowRefreshRetry) {
      const refreshed = await refreshQqSession();
      if (refreshed === "ok") return deleteTrackComment(track, comment, false);
    }
    return { ok: false, error: res?.errMsg || "删除 QQ 评论失败" };
  }
  if (plat === "kugou") {
    const floorTid =
      comment.kgTid && comment.kgTid !== comment.id
        ? comment.kgTid
        : comment.rootId && comment.rootId !== comment.id
          ? comment.rootId
          : "";
    const res = await kgApi<{ status?: number; err_code?: number; error_code?: number; msg?: string }>(
      "/comment/music/del",
      {
        cid: comment.id,
        ...(comment.kgSpecialId ? { special_id: comment.kgSpecialId } : {}),
        ...(comment.kgMixSongId ? { mixsongid: comment.kgMixSongId } : {}),
        ...(floorTid ? { tid: floorTid } : {}),
      },
      true,
    );
    const code = Number(res?.err_code ?? res?.error_code ?? (res?.status === 1 ? 0 : -1));
    if (res && (res.status === 1 || code === 0)) {
      localPostedCommentIds.delete(comment.id);
      return { ok: true };
    }
    if (allowRefreshRetry && (code === 20010 || code === 20001 || code === 301)) {
      const r = await refreshKugouSession();
      if (r === "ok") return deleteTrackComment(track, comment, false);
    }
    return { ok: false, error: res?.msg || "删除酷狗评论失败" };
  }
  return { ok: false, unsupported: true, error: "该平台不支持删除评论" };
}

/**
 * 仅在用户于 Spotify 评论界面主动点击按钮时调用：
 * 检索同名曲在网易云 / QQ / 酷狗的对应 Track，供用户只读浏览同名乐评（清晰标明来源，绝不静默跨平台）。
 */
export async function resolveCrossPlatformCommentTrack(
  sourceTrack: Track,
  targetPlatform: "netease" | "qq" | "kugou",
): Promise<Track | null> {
  const kw = `${sourceTrack.name} ${sourceTrack.artist || ""}`.trim();
  if (!kw) return null;
  try {
    if (targetPlatform === "netease") {
      const hits = await searchSongs(kw, 5);
      return hits[0] ?? null;
    }
    if (targetPlatform === "qq") {
      const hits = await qqSearchSongs(kw, 5);
      const h = hits[0];
      return h ? { id: h.id, name: h.name, artist: h.artist, album: h.album, cover: h.cover, duration: h.duration } : null;
    }
    const hits = await kugouSearchSongs(kw, 5);
    const h = hits[0];
    return h ? { id: h.id, name: h.name, artist: h.artist, album: h.album, cover: h.cover, duration: h.duration } : null;
  } catch {
    return null;
  }
}
