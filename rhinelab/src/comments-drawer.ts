// ============================================================================
// 「回声展墙 · Gallery Note Field」四平台乐评控制器
// 职责：
//   - 横向错落纸笺展墙（rAF 临界阻尼滚轮与拖拽惯性 + 居中可拖动快定位滑轨）+ 一键列表双态
//   - 点击任意纸笺展开居中楼中楼聚焦卡（三层楼中楼 0ms 预载 + 复制金句 + 点赞 + 回复 + 删评）
//   - 极简去噪：让版式层级、留白与交互微反馈本身说话
//   - 严守四平台数据源与登录边界（绝不伪造写入成功，Spotify 诚实提示并按需只读浏览）
// ============================================================================

import "./comments-drawer.css";
import { writeAppClipboard } from "./edit-context-menu";
import {
  formatCommentTextForCopy,
  installCommentMediaFallback,
  renderCommentAvatarHtml,
  renderCommentRichHtml,
  renderCommentStickerHtml,
} from "./comment-emoji";
import type { Track } from "./player";
import { isPlatformModEnabled } from "./source-mods";
import { PLATFORM_META, platformOfTrackId, type MusicPlatform } from "./providers";
import {
  deleteTrackComment,
  fetchCommentActorProfile,
  fetchFloorReplies,
  fetchTrackComments,
  formatCommentTime,
  getCachedCommentActorProfile,
  getCachedFloorReplies,
  getCachedTrackComments,
  invalidateCommentActorCache,
  invalidateTrackCommentsCache,
  isCommentPlatformSignedIn,
  maxCommentLength,
  patchCachedCommentDelete,
  patchCachedCommentLike,
  patchCachedCommentPost,
  patchCachedFloorDelete,
  patchCachedFloorReplyPost,
  postTrackComment,
  prefetchFloorReplies,
  prefetchTopFloorReplies,
  prefetchTrackComments,
  resolveCrossPlatformCommentTrack,
  toggleCommentLike,
  type CommentActorProfile,
  type CommentPageResult,
  type CommentSortMode,
  type FloorRepliesResult,
  type UnifiedComment,
} from "./comments-service";

export interface CommentDrawerCallbacks {
  onOpenLogin: (platform: MusicPlatform) => void;
  onNotify: (message: string, critical?: boolean) => void;
  onPlayTick?: () => void;
  onStateChange?: (open: boolean) => void;
  onCountUpdated?: (trackId: number, total: number) => void;
}

export interface CommentDrawerController {
  readonly isOpen: boolean;
  readonly currentTrackId: number | null;
  openForTrack(track: Track): void;
  toggleForTrack(track: Track | null): void;
  syncTrackIfOpen(track: Track | null): void;
  refreshAuthState(): void;
  close(): void;
  dispose(): void;
}

type GalleryViewMode = "gallery" | "list";

const HEART_OFF_SVG = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round" aria-hidden="true"><path d="M8 13.4S2.4 9.9 2.4 5.8a3.1 3.1 0 0 1 5.6-1.8 3.1 3.1 0 0 1 5.6 1.8c0 4.1-5.6 7.6-5.6 7.6z"/></svg>`;
const HEART_ON_SVG = `<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 13.5S2.3 9.9 2.3 5.7a3.2 3.2 0 0 1 5.7-1.9 3.2 3.2 0 0 1 5.7 1.9c0 4.2-5.7 7.8-5.7 7.8z"/></svg>`;
const REPLY_ICO_SVG = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3.5h10a1.5 1.5 0 0 1 1.5 1.5v5.8A1.5 1.5 0 0 1 13 12.3H7.2L4.2 14v-1.7H3A1.5 1.5 0 0 1 1.5 10.8V5A1.5 1.5 0 0 1 3 3.5z"/></svg>`;
const WALL_VIEW_SVG = `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="1.5" y="2" width="5.5" height="7" rx="1.4"/><rect x="9" y="2" width="5.5" height="4.5" rx="1.4"/><rect x="9" y="8.5" width="5.5" height="5.5" rx="1.4"/><rect x="1.5" y="11" width="5.5" height="3" rx="1.2"/></svg>`;
const LIST_VIEW_SVG = `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M2.5 4h11M2.5 8h11M2.5 12h7.5"/></svg>`;
const REFRESH_SVG = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.3-3.4M13 2.8v2.7h-2.7"/></svg>`;
const CLOSE_SVG = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>`;

function esc(s: string): string {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtLike(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 10000) return `${(n / 10000).toFixed(1).replace(/\.0$/, "")}w`;
  return n.toLocaleString("zh-CN");
}

function renderAvatar(c: UnifiedComment, extraClass = ""): string {
  return renderCommentAvatarHtml(c.userName, c.avatar, extraClass);
}

function renderAuthorMeta(c: UnifiedComment): string {
  const timeTxt = formatCommentTime(c.timeMs, c.timeStr);
  const sub = [timeTxt, c.ipLocation].filter(Boolean).join(" · ");
  return (
    `<div class="eg-author">` +
      renderAvatar(c) +
      `<div class="eg-author-txt">` +
        `<span class="eg-name">${esc(c.userName)}</span>` +
        `<span class="eg-time">${esc(sub || "刚刚")}</span>` +
      `</div>` +
    `</div>`
  );
}

const GENERIC_USER_NAMES = new Set(["网易云用户", "QQ 音乐用户", "酷狗用户", "音乐用户"]);

function isSameAuthor(a: UnifiedComment, b: UnifiedComment): boolean {
  if (a.userId && b.userId) return a.userId === b.userId;
  return Boolean(a.userName && b.userName && a.userName === b.userName && !GENERIC_USER_NAMES.has(a.userName));
}

/** 判定楼中楼子回复是否指向楼内其他评论者（而非直接回复楼主） */
function isNestedSubReply(reply: UnifiedComment, root: UnifiedComment): boolean {
  if (!reply.replyToUserName) return false;
  if (reply.replyToCommentId && reply.replyToCommentId === root.id) return false;
  if (reply.replyToCommentId && reply.replyToCommentId !== root.id) return true;
  if (reply.replyToUserId && root.userId && reply.replyToUserId === root.userId) return false;
  return reply.replyToUserName !== root.userName;
}

export function createCommentDrawer(cb: CommentDrawerCallbacks): CommentDrawerController {
  const root = document.createElement("aside");
  root.id = "comment-drawer";
  root.className = "comment-drawer";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "歌曲评论");
  root.setAttribute("aria-hidden", "true");

  root.innerHTML =
    `<header class="eg-header">` +
      `<div class="eg-track">` +
        `<span class="eg-cover" id="cd-cover">♪</span>` +
        `<div class="eg-meta">` +
          `<div class="eg-title-line">` +
            `<span class="eg-song" id="cd-title">歌曲评论</span>` +
            `<span class="eg-count" id="cd-total"></span>` +
          `</div>` +
          `<div class="eg-sub">` +
            `<span class="eg-artist" id="cd-artist"></span>` +
            `<span class="eg-plat-dot" id="cd-plat-pill"><i></i><b></b></span>` +
          `</div>` +
        `</div>` +
      `</div>` +
      `<div class="eg-center-ctl" id="cd-toolbar">` +
        `<div class="eg-seg" id="cd-sort-seg" data-pos="0">` +
          `<span class="eg-seg-thumb" aria-hidden="true"></span>` +
          `<button type="button" class="eg-seg-btn active" data-cd-sort="hot">精彩热评</button>` +
          `<button type="button" class="eg-seg-btn" data-cd-sort="latest">最新评论</button>` +
        `</div>` +
        `<div class="eg-seg" id="cd-view-seg" data-pos="0">` +
          `<span class="eg-seg-thumb" aria-hidden="true"></span>` +
          `<button type="button" class="eg-seg-btn is-view active" data-cd-view="gallery">${WALL_VIEW_SVG}<span>展墙</span></button>` +
          `<button type="button" class="eg-seg-btn is-view" data-cd-view="list">${LIST_VIEW_SVG}<span>列表</span></button>` +
        `</div>` +
      `</div>` +
      `<div class="eg-right-ctl">` +
        `<button type="button" class="eg-icon-btn" id="cd-refresh" title="刷新" aria-label="刷新">${REFRESH_SVG}</button>` +
        `<button type="button" class="eg-icon-btn is-close" id="cd-close" title="关闭" aria-label="关闭">${CLOSE_SVG}</button>` +
      `</div>` +
    `</header>` +
    `<div class="eg-cross-bar" id="cd-cross-banner" hidden>` +
      `<span id="cd-cross-text"></span>` +
      `<button type="button" class="eg-cross-back" id="cd-cross-back">返回</button>` +
    `</div>` +
    `<div class="eg-stage-wrap">` +
      `<section class="eg-stage" id="cd-wall-stage" aria-label="评论展墙">` +
        `<div class="eg-horizon" aria-hidden="true"></div>` +
        `<div class="eg-track-flow" id="cd-wall-flow"></div>` +
      `</section>` +
      `<section class="eg-list-stage" id="cd-list-stage" hidden aria-label="评论列表">` +
        `<div class="eg-list-inner" id="cd-list-inner"></div>` +
      `</section>` +
      `<div class="eg-center-state" id="cd-center-state" hidden></div>` +
    `</div>` +
    `<div class="eg-focus-backdrop" id="cd-focus-backdrop">` +
      `<aside class="eg-focus-modal" id="cd-focus-modal" role="dialog" aria-label="回复详情"></aside>` +
    `</div>` +
    `<div class="eg-lightbox" id="cd-lightbox" role="dialog" aria-modal="true" aria-label="图片预览" aria-hidden="true">` +
      `<button type="button" class="eg-icon-btn is-close eg-lb-close" id="cd-lb-close" title="关闭" aria-label="关闭">${CLOSE_SVG}</button>` +
      `<div class="eg-lb-stage" id="cd-lb-stage">` +
        `<img class="eg-lb-img" id="cd-lb-img" alt="" draggable="false" referrerpolicy="no-referrer" />` +
        `<div class="eg-lb-error" aria-hidden="true">图片加载失败</div>` +
      `</div>` +
      `<div class="eg-lb-bar-wrap">` +
        `<div class="eg-lb-bar" id="cd-lb-bar">` +
          `<button type="button" class="eg-lb-btn" data-lb-zoom="out" title="缩小" aria-label="缩小">−</button>` +
          `<button type="button" class="eg-lb-pct" data-lb-zoom="reset" id="cd-lb-pct" title="重置缩放">100%</button>` +
          `<button type="button" class="eg-lb-btn" data-lb-zoom="in" title="放大" aria-label="放大">+</button>` +
          `<span class="eg-lb-nav" id="cd-lb-nav" hidden>` +
            `<span class="eg-lb-sep" aria-hidden="true"></span>` +
            `<button type="button" class="eg-lb-btn" data-lb-step="-1" title="上一张" aria-label="上一张">‹</button>` +
            `<span class="eg-lb-idx" id="cd-lb-idx">1 / 1</span>` +
            `<button type="button" class="eg-lb-btn" data-lb-step="1" title="下一张" aria-label="下一张">›</button>` +
          `</span>` +
        `</div>` +
      `</div>` +
    `</div>` +
    `<footer class="eg-dock-row" id="cd-composer">` +
      `<div class="eg-scrub-wrap" id="cd-scrub" role="slider" aria-label="横向滚动定位" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" tabindex="0">` +
        `<div class="eg-scrub-track" id="cd-scrub-track">` +
          `<span class="eg-scrub-thumb" id="cd-scrub-thumb"></span>` +
        `</div>` +
      `</div>` +
      `<div class="eg-composer-pill" id="cd-composer-pill">` +
        `<div class="eg-composer-main">` +
          `<div class="eg-composer-actor-inline" id="cd-actor-inline"></div>` +
          `<textarea class="eg-composer-input" id="cd-input" rows="1" placeholder="写点什么…"></textarea>` +
          `<button type="button" class="eg-composer-send" id="cd-send" disabled>发送</button>` +
        `</div>` +
        `<div class="eg-composer-sub">` +
          `<div class="eg-actor-chip" id="cd-actor-sub"></div>` +
          `<span id="cd-char-count">0 / 140</span>` +
        `</div>` +
      `</div>` +
      `<div class="eg-login-pill" id="cd-login-pill" hidden>` +
        `<span id="cd-login-tip">登录后即可发表评论</span>` +
        `<button type="button" class="eg-composer-send" id="cd-login-btn">立即登录</button>` +
      `</div>` +
    `</footer>`;

  document.body.appendChild(root);
  const disposeMediaFallback = installCommentMediaFallback(root);

  const coverEl = root.querySelector<HTMLElement>("#cd-cover")!;
  const titleEl = root.querySelector<HTMLElement>("#cd-title")!;
  const artistEl = root.querySelector<HTMLElement>("#cd-artist")!;
  const platPillEl = root.querySelector<HTMLElement>("#cd-plat-pill")!;
  const totalEl = root.querySelector<HTMLElement>("#cd-total")!;
  const toolbarEl = root.querySelector<HTMLElement>("#cd-toolbar")!;
  const sortSegEl = root.querySelector<HTMLElement>("#cd-sort-seg")!;
  const viewSegEl = root.querySelector<HTMLElement>("#cd-view-seg")!;
  const refreshBtn = root.querySelector<HTMLButtonElement>("#cd-refresh")!;
  const closeBtn = root.querySelector<HTMLButtonElement>("#cd-close")!;
  const crossBannerEl = root.querySelector<HTMLElement>("#cd-cross-banner")!;
  const crossTextEl = root.querySelector<HTMLElement>("#cd-cross-text")!;
  const crossBackBtn = root.querySelector<HTMLButtonElement>("#cd-cross-back")!;
  const wallStageEl = root.querySelector<HTMLElement>("#cd-wall-stage")!;
  const wallFlowEl = root.querySelector<HTMLElement>("#cd-wall-flow")!;
  const listStageEl = root.querySelector<HTMLElement>("#cd-list-stage")!;
  const listInnerEl = root.querySelector<HTMLElement>("#cd-list-inner")!;
  const centerStateEl = root.querySelector<HTMLElement>("#cd-center-state")!;
  const focusBackdropEl = root.querySelector<HTMLElement>("#cd-focus-backdrop")!;
  const focusModalEl = root.querySelector<HTMLElement>("#cd-focus-modal")!;
  const lightboxEl = root.querySelector<HTMLElement>("#cd-lightbox")!;
  const lbCloseEl = root.querySelector<HTMLButtonElement>("#cd-lb-close")!;
  const lbStageEl = root.querySelector<HTMLElement>("#cd-lb-stage")!;
  const lbImgEl = root.querySelector<HTMLImageElement>("#cd-lb-img")!;
  const lbBarEl = root.querySelector<HTMLElement>("#cd-lb-bar")!;
  const lbPctEl = root.querySelector<HTMLButtonElement>("#cd-lb-pct")!;
  const lbNavEl = root.querySelector<HTMLElement>("#cd-lb-nav")!;
  const lbIdxEl = root.querySelector<HTMLElement>("#cd-lb-idx")!;
  const lbZoomOutBtn = lbBarEl.querySelector<HTMLButtonElement>('[data-lb-zoom="out"]')!;
  const lbZoomInBtn = lbBarEl.querySelector<HTMLButtonElement>('[data-lb-zoom="in"]')!;
  const dockRowEl = root.querySelector<HTMLElement>("#cd-composer")!;
  const scrubWrapEl = root.querySelector<HTMLElement>("#cd-scrub")!;
  const scrubTrackEl = root.querySelector<HTMLElement>("#cd-scrub-track")!;
  const scrubThumbEl = root.querySelector<HTMLElement>("#cd-scrub-thumb")!;
  const composerPillEl = root.querySelector<HTMLElement>("#cd-composer-pill")!;
  const actorInlineEl = root.querySelector<HTMLElement>("#cd-actor-inline")!;
  const actorSubEl = root.querySelector<HTMLElement>("#cd-actor-sub")!;
  const loginPillEl = root.querySelector<HTMLElement>("#cd-login-pill")!;
  const loginTipEl = root.querySelector<HTMLElement>("#cd-login-tip")!;
  const loginBtn = root.querySelector<HTMLButtonElement>("#cd-login-btn")!;
  const inputEl = root.querySelector<HTMLTextAreaElement>("#cd-input")!;
  const sendBtn = root.querySelector<HTMLButtonElement>("#cd-send")!;
  const charCountEl = root.querySelector<HTMLElement>("#cd-char-count")!;

  let isOpen = false;
  let sourceTrack: Track | null = null;
  let activeTrack: Track | null = null;
  let activePlatform: MusicPlatform = "netease";
  let isCrossReadOnly = false;
  let sortMode: CommentSortMode = "hot";
  let viewMode: GalleryViewMode = "gallery";
  let page = 1;
  let cursor: string | undefined;
  let hasMore = false;
  let totalCount = 0;
  let comments: UnifiedComment[] = [];
  let pageMeta: CommentPageResult["meta"] | undefined;
  let isLoading = false;
  let isLoadingMore = false;
  let isPosting = false;
  let reqSeq = 0;
  let justPostedId: string | null = null;
  let pendingDeleteKey: string | null = null;
  let pendingDeleteTimer = 0;
  const deletingKeys = new Set<string>();

  function clearPendingDelete(rerender = false) {
    if (pendingDeleteTimer) {
      window.clearTimeout(pendingDeleteTimer);
      pendingDeleteTimer = 0;
    }
    if (!pendingDeleteKey) return;
    pendingDeleteKey = null;
    if (rerender) {
      renderBody();
    }
  }

  function armPendingDelete(key: string) {
    if (pendingDeleteTimer) window.clearTimeout(pendingDeleteTimer);
    pendingDeleteKey = key;
    pendingDeleteTimer = window.setTimeout(() => {
      pendingDeleteTimer = 0;
      if (pendingDeleteKey === key) {
        pendingDeleteKey = null;
        renderBody();
      }
    }, 3500);
    renderBody();
  }

  function renderDeleteBtnHtml(
    key: string,
    dataAttr: string,
    id: string,
    extraCls = "",
  ): string {
    const busy = deletingKeys.has(key);
    const armed = !busy && pendingDeleteKey === key;
    const cls = ["eg-del-btn", extraCls, armed ? "is-confirm" : "", busy ? "is-busy" : ""].filter(Boolean).join(" ");
    const label = busy ? "删除中…" : armed ? "确认删除" : "删除";
    return `<button type="button" class="${cls}" ${dataAttr}="${esc(id)}"${busy ? " disabled" : ""}>${label}</button>`;
  }

  // 聚焦展开楼中楼状态
  type FloorEntry = {
    loading: boolean;
    loadingMore?: boolean;
    items: UnifiedComment[];
    total: number;
    page: number;
    cursor?: string;
    hasMore: boolean;
    error?: string;
  };
  let focusedCommentId: string | null = null;
  let focusReplyTarget: UnifiedComment | null = null;
  let focusComposerExpanded = false;
  let isPostingFocusReply = false;
  let actorProfile: CommentActorProfile | null = null;
  let actorProfilePlat: MusicPlatform | null = null;
  const floorState = new Map<string, FloorEntry>();

  function syncActorProfile(plat: MusicPlatform, force = false) {
    if (!isCommentPlatformSignedIn(plat)) {
      actorProfile = null;
      actorProfilePlat = plat;
      return;
    }
    const cached = getCachedCommentActorProfile(plat);
    if (cached) {
      actorProfile = cached;
      actorProfilePlat = plat;
    } else if (actorProfilePlat !== plat) {
      actorProfile = null;
      actorProfilePlat = plat;
    }
    if (plat === "netease" && (force || !cached)) {
      void fetchCommentActorProfile("netease", force).then((prof) => {
        if (activePlatform !== "netease") return;
        actorProfile = prof;
        actorProfilePlat = "netease";
        if (isOpen) {
          renderComposer();
          if (focusedCommentId) {
            const chip = focusModalEl.querySelector<HTMLElement>(".eg-focus-foot-left .eg-actor-chip");
            if (chip && document.activeElement?.id === "eg-focus-input") {
              const nm = prof?.name || PLATFORM_META.netease.shortName;
              chip.innerHTML =
                renderCommentAvatarHtml(nm, prof?.avatar, "is-mini-av") +
                `<span class="eg-actor-chip-name">${esc(nm)}</span>`;
            } else {
              renderFocusModal();
            }
          }
        }
      });
    }
  }

  // ============================================================================
  // rAF 临界阻尼横向物理引擎 + 可拖动快定位滑轨
  // ============================================================================
  let scrollCurrent = 0;
  let scrollTarget = 0;
  let scrollRafId = 0;
  let scrollLastTs = 0;

  let isDraggingWall = false;
  let dragStartX = 0;
  let dragStartScroll = 0;
  let dragLastX = 0;
  let dragLastTs = 0;
  let dragVelocityX = 0;
  let dragMovedPx = 0;

  let isScrubbing = false;
  let scrubGrabOffset = 0;

  function maxWallScroll(): number {
    return Math.max(0, wallStageEl.scrollWidth - wallStageEl.clientWidth);
  }

  function clampScroll(v: number): number {
    return Math.max(0, Math.min(maxWallScroll(), v));
  }

  function updateScrubThumb(pos = scrollCurrent) {
    const isSpotifyNative = activePlatform === "spotify" && !isCrossReadOnly;
    const maxScroll = maxWallScroll();
    const showScrub = viewMode === "gallery" && !isSpotifyNative && comments.length > 0 && maxScroll > 8;
    scrubWrapEl.hidden = !showScrub;
    if (!showScrub) return;

    const trackW = scrubTrackEl.clientWidth || 300;
    const ratio = wallStageEl.clientWidth / Math.max(1, wallStageEl.scrollWidth);
    const thumbW = Math.max(38, Math.min(trackW * 0.72, Math.round(trackW * ratio)));
    const progress = maxScroll > 0 ? Math.max(0, Math.min(1, pos / maxScroll)) : 0;
    const offsetPx = progress * Math.max(0, trackW - thumbW);
    scrubThumbEl.style.width = `${thumbW}px`;
    scrubThumbEl.style.transform = `translate3d(${offsetPx.toFixed(1)}px, 0, 0)`;
    scrubWrapEl.setAttribute("aria-valuenow", String(Math.round(progress * 100)));
  }

  function maybeAutoLoadMore(pos: number) {
    if (hasMore && !isLoadingMore && pos + wallStageEl.clientWidth >= wallStageEl.scrollWidth - 280) {
      void loadPage(false);
    }
  }

  function stopScrollLoop() {
    if (scrollRafId) {
      cancelAnimationFrame(scrollRafId);
      scrollRafId = 0;
    }
  }

  function stepScrollLoop(now: number) {
    const dt = scrollLastTs > 0 ? Math.min(0.05, Math.max(0.001, (now - scrollLastTs) / 1000)) : 1 / 60;
    scrollLastTs = now;
    scrollTarget = clampScroll(scrollTarget);

    // 临界阻尼指数收敛：丝滑减速、干脆停稳、零弹簧回弹
    const alpha = 1 - Math.exp(-10.8 * dt);
    const diff = scrollTarget - scrollCurrent;
    if (Math.abs(diff) < 0.35) {
      scrollCurrent = scrollTarget;
      wallStageEl.scrollLeft = scrollCurrent;
      updateScrubThumb(scrollCurrent);
      maybeAutoLoadMore(scrollCurrent);
      scrollRafId = 0;
      return;
    }

    scrollCurrent += diff * alpha;
    wallStageEl.scrollLeft = scrollCurrent;
    updateScrubThumb(scrollCurrent);
    maybeAutoLoadMore(scrollCurrent);
    scrollRafId = requestAnimationFrame(stepScrollLoop);
  }

  function kickScrollLoop() {
    if (scrollRafId) return;
    scrollLastTs = performance.now();
    scrollRafId = requestAnimationFrame(stepScrollLoop);
  }

  function setScrollImmediate(pos: number) {
    stopScrollLoop();
    scrollCurrent = clampScroll(pos);
    scrollTarget = scrollCurrent;
    wallStageEl.scrollLeft = scrollCurrent;
    updateScrubThumb(scrollCurrent);
    maybeAutoLoadMore(scrollCurrent);
  }

  function scrollToSmooth(pos: number) {
    scrollTarget = clampScroll(pos);
    kickScrollLoop();
  }

  function scrubPointerToScroll(clientX: number, immediate: boolean) {
    const rect = scrubTrackEl.getBoundingClientRect();
    if (rect.width <= 0) return;
    const thumbW = scrubThumbEl.offsetWidth || 48;
    const travel = Math.max(1, rect.width - thumbW);
    const left = Math.max(0, Math.min(travel, clientX - rect.left - scrubGrabOffset));
    const ratio = left / travel;
    const dest = ratio * maxWallScroll();
    if (immediate) setScrollImmediate(dest);
    else scrollToSmooth(dest);
  }

  function renderHeader() {
    const t = sourceTrack;
    if (!t) return;
    titleEl.textContent = t.name || "歌曲评论";
    artistEl.textContent = t.artist || "";
    if (t.cover) {
      coverEl.innerHTML = `<img src="${esc(t.cover)}" alt="" />`;
    } else {
      coverEl.textContent = "♪";
    }
    const plat = activePlatform;
    const meta = PLATFORM_META[plat];
    platPillEl.dataset.plat = plat;
    const labelEl = platPillEl.querySelector("b");
    if (labelEl) labelEl.textContent = meta.shortName;

    totalEl.textContent = totalCount > 0 ? totalCount.toLocaleString("zh-CN") : "";

    if (isCrossReadOnly) {
      crossBannerEl.hidden = false;
      crossTextEl.textContent = `只读 · ${meta.name}同名曲乐评`;
    } else {
      crossBannerEl.hidden = true;
    }

    const isSpotifyNative = plat === "spotify" && !isCrossReadOnly;
    toolbarEl.hidden = isSpotifyNative;
    sortSegEl.dataset.pos = sortMode === "hot" ? "0" : "1";
    sortSegEl.querySelectorAll<HTMLButtonElement>("[data-cd-sort]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.cdSort === sortMode);
    });
    viewSegEl.dataset.pos = viewMode === "gallery" ? "0" : "1";
    viewSegEl.querySelectorAll<HTMLButtonElement>("[data-cd-view]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.cdView === viewMode);
    });
  }

  function renderComposer() {
    const isSpotifyNative = activePlatform === "spotify" && !isCrossReadOnly;
    if (isSpotifyNative) {
      dockRowEl.hidden = true;
      return;
    }
    dockRowEl.hidden = false;
    if (isCrossReadOnly) {
      composerPillEl.hidden = true;
      loginPillEl.hidden = true;
      return;
    }
    const signedIn = isCommentPlatformSignedIn(activePlatform);
    const platName = PLATFORM_META[activePlatform].shortName;
    if (!signedIn) {
      composerPillEl.hidden = true;
      loginPillEl.hidden = false;
      loginTipEl.textContent = `登录 ${platName} 后可发表评论`;
      return;
    }
    loginPillEl.hidden = true;
    composerPillEl.hidden = false;
    syncActorProfile(activePlatform);
    const actor = actorProfilePlat === activePlatform ? actorProfile : getCachedCommentActorProfile(activePlatform);
    const displayName = actor?.name || PLATFORM_META[activePlatform].shortName;
    actorInlineEl.innerHTML =
      renderCommentAvatarHtml(displayName, actor?.avatar, "is-composer-av") +
      `<span class="eg-actor-inline-name" title="${esc(displayName)}">${esc(displayName)}</span>`;
    actorSubEl.innerHTML =
      renderCommentAvatarHtml(displayName, actor?.avatar, "is-mini-av") +
      `<span class="eg-actor-chip-name">${esc(displayName)}</span>`;
    const maxLen = maxCommentLength(activePlatform);
    inputEl.maxLength = maxLen;
    charCountEl.textContent = `${inputEl.value.length} / ${maxLen}`;
    sendBtn.disabled = isPosting || !inputEl.value.trim();
    sendBtn.textContent = isPosting ? "发送中…" : "发送";
  }

  function commentMediaOf(c: UnifiedComment): string | string[] | undefined {
    return c.images?.length ? c.images : c.emoPic;
  }

  function renderNoteCard(c: UnifiedComment, variant: "hero" | "sub-hero" | "mid" | "slip", extraClass = ""): string {
    const isHero = variant === "hero" || variant === "sub-hero";
    const cls = [
      "eg-card",
      isHero ? "is-hero" : variant === "mid" ? "is-mid" : "is-slip",
      variant === "sub-hero" ? "is-sub-hero" : "",
      extraClass,
      justPostedId === c.id ? "is-just-posted" : "",
    ]
      .filter(Boolean)
      .join(" ");

    const quoteHtml = c.parentPreview
      ? `<div class="eg-quote"><strong>@${esc(c.parentPreview.userName)}</strong>${renderCommentRichHtml(c.parentPreview.content, undefined, { inlineOnly: true })}</div>`
      : "";

    const replyChip =
      c.replyCount > 0
        ? `<span class="eg-reply-chip">${REPLY_ICO_SVG}<span>${c.replyCount}</span></span>`
        : "";

    const stickerHtml = renderCommentStickerHtml(commentMediaOf(c));
    const cardDelBtn =
      c.canDelete && !isCrossReadOnly ? renderDeleteBtnHtml(`top:${c.id}`, "data-cd-del", c.id, "eg-card-del-btn") : "";
    return (
      `<article class="${cls}" data-eg-card="${esc(c.id)}">` +
        (c.content ? `<div class="eg-body">${renderCommentRichHtml(c.content, undefined, { inlineOnly: true })}</div>` : "") +
        stickerHtml +
        quoteHtml +
        `<div class="eg-foot">` +
          renderAuthorMeta(c) +
          `<div class="eg-acts">` +
            cardDelBtn +
            `<button type="button" class="eg-like${c.liked ? " on" : ""}" data-cd-like="${esc(c.id)}" aria-label="点赞">${c.liked ? HEART_ON_SVG : HEART_OFF_SVG}<span>${fmtLike(c.likeCount)}</span></button>` +
            replyChip +
          `</div>` +
        `</div>` +
      `</article>`
    );
  }

  function buildGalleryColumns(list: UnifiedComment[]): string {
    if (!list.length) return "";
    const cols: string[] = [];
    let i = 0;
    let colIdx = 0;

    const first = list[0];
    if (list.length >= 2 && list[1].content.length <= 42 && !list[1].parentPreview && !list[1].emoPic) {
      cols.push(
        `<div class="eg-col shift-up">` +
          renderNoteCard(first, "hero") +
          renderNoteCard(list[1], "slip", "tilt-r is-pair-under-hero") +
        `</div>`,
      );
      i = 2;
    } else {
      cols.push(`<div class="eg-col shift-up">${renderNoteCard(first, "hero")}</div>`);
      i = 1;
    }
    colIdx = 1;

    while (i < list.length) {
      const shift = colIdx % 2 === 1 ? "shift-down" : "shift-up";
      const cur = list[i];
      if (colIdx % 3 === 0 && cur.content.length <= 72 && !cur.parentPreview) {
        cols.push(`<div class="eg-col ${shift}">${renderNoteCard(cur, "sub-hero")}</div>`);
        i += 1;
        colIdx += 1;
        continue;
      }

      const next = list[i + 1];
      if (!next) {
        cols.push(`<div class="eg-col ${shift}">${renderNoteCard(cur, "mid")}</div>`);
        i += 1;
        colIdx += 1;
        break;
      }

      const swapOrder = colIdx % 2 === 0;
      const topCard = swapOrder
        ? renderNoteCard(cur, "slip", "tilt-r")
        : renderNoteCard(cur, "mid");
      const botCard = swapOrder
        ? renderNoteCard(next, "mid")
        : renderNoteCard(next, "slip", "tilt-l");
      cols.push(`<div class="eg-col ${shift}">${topCard}${botCard}</div>`);
      i += 2;
      colIdx += 1;
    }

    if (hasMore) {
      cols.push(
        `<div class="eg-more-col">` +
          `<button type="button" class="eg-more-card" data-cd-more ${isLoadingMore ? "disabled" : ""}>` +
            `<span>${isLoadingMore ? "加载中…" : "加载更多"}</span>` +
            `<span style="font-size:18px;opacity:0.62">${isLoadingMore ? "…" : "→"}</span>` +
          `</button>` +
        `</div>`,
      );
    }

    return cols.join("");
  }

  function renderListView(list: UnifiedComment[]): string {
    const rows = list.map((c, idx) => {
      const quoteHtml = c.parentPreview
        ? `<div class="eg-quote"><strong>@${esc(c.parentPreview.userName)}</strong>${renderCommentRichHtml(c.parentPreview.content, undefined, { inlineOnly: true })}</div>`
        : "";
      const replyChip =
        c.replyCount > 0 ? `<span class="eg-reply-chip">${REPLY_ICO_SVG}<span>${c.replyCount}</span></span>` : "";
      const rowDelBtn =
        c.canDelete && !isCrossReadOnly ? renderDeleteBtnHtml(`top:${c.id}`, "data-cd-del", c.id, "eg-card-del-btn") : "";
      return (
        `<article class="eg-list-row${idx === 0 && sortMode === "hot" ? " is-top" : ""}" data-eg-card="${esc(c.id)}">` +
          `<div class="eg-list-body">${renderCommentRichHtml(c.content, commentMediaOf(c))}</div>` +
          quoteHtml +
          `<div class="eg-foot">` +
            renderAuthorMeta(c) +
            `<div class="eg-acts">` +
              rowDelBtn +
              `<button type="button" class="eg-like${c.liked ? " on" : ""}" data-cd-like="${esc(c.id)}" aria-label="点赞">${c.liked ? HEART_ON_SVG : HEART_OFF_SVG}<span>${fmtLike(c.likeCount)}</span></button>` +
              replyChip +
            `</div>` +
          `</div>` +
        `</article>`
      );
    });
    if (hasMore) {
      rows.push(
        `<button type="button" class="eg-list-more" data-cd-more ${isLoadingMore ? "disabled" : ""}>${
          isLoadingMore ? "加载中…" : "加载更多"
        }</button>`,
      );
    }
    return rows.join("");
  }

  function renderBody(errorMsg?: string, unsupportedReason?: string) {
    renderHeader();
    renderComposer();

    if (unsupportedReason) {
      wallStageEl.hidden = true;
      listStageEl.hidden = true;
      scrubWrapEl.hidden = true;
      centerStateEl.hidden = false;
      const crossOpts: Array<["netease" | "qq" | "kugou", string]> = [
        ["netease", "网易云"],
        ["qq", "QQ 音乐"],
        ["kugou", "酷狗"],
      ];
      const crossButtons = crossOpts
        .filter(([p]) => isPlatformModEnabled(p))
        .map(([p, label]) => `<button type="button" class="eg-pick-btn" data-cd-cross="${p}">${label}</button>`)
        .join("");
      centerStateEl.innerHTML =
        `<div class="eg-state-card">` +
          `<div class="eg-state-title">Spotify 暂不提供单曲评论</div>` +
          `<div class="eg-state-desc">${crossButtons ? "可查看其他已启用音源的同名曲乐评" : "可在「设置 → 音源模组」启用更多平台查看同名曲乐评"}</div>` +
          (crossButtons ? `<div class="eg-spotify-picks">${crossButtons}</div>` : "") +
        `</div>`;
      return;
    }

    if (isLoading && !comments.length) {
      centerStateEl.hidden = true;
      listStageEl.hidden = true;
      scrubWrapEl.hidden = true;
      wallStageEl.hidden = false;
      wallFlowEl.innerHTML =
        `<div class="eg-col shift-up"><div class="eg-skel-card" style="width:400px;height:210px"><div class="eg-skel-line" style="width:94%;height:18px"></div><div class="eg-skel-line" style="width:76%;height:18px"></div><div class="eg-skel-line" style="width:52%;margin-top:auto"></div></div></div>` +
        `<div class="eg-col shift-down"><div class="eg-skel-card" style="width:312px;height:160px"><div class="eg-skel-line" style="width:88%"></div><div class="eg-skel-line" style="width:68%"></div><div class="eg-skel-line" style="width:42%;margin-top:auto"></div></div><div class="eg-skel-card" style="width:268px;height:126px"><div class="eg-skel-line" style="width:82%"></div><div class="eg-skel-line" style="width:48%;margin-top:auto"></div></div></div>` +
        `<div class="eg-col shift-up"><div class="eg-skel-card" style="width:268px;height:126px"><div class="eg-skel-line" style="width:78%"></div><div class="eg-skel-line" style="width:46%;margin-top:auto"></div></div><div class="eg-skel-card" style="width:312px;height:164px"><div class="eg-skel-line" style="width:90%"></div><div class="eg-skel-line" style="width:72%"></div><div class="eg-skel-line" style="width:44%;margin-top:auto"></div></div></div>`;
      return;
    }

    if (errorMsg && !comments.length) {
      wallStageEl.hidden = true;
      listStageEl.hidden = true;
      scrubWrapEl.hidden = true;
      centerStateEl.hidden = false;
      centerStateEl.innerHTML =
        `<div class="eg-state-card">` +
          `<div class="eg-state-title">加载失败</div>` +
          `<div class="eg-state-desc">${esc(errorMsg)}</div>` +
          `<button type="button" class="eg-pick-btn" data-cd-retry>重试</button>` +
        `</div>`;
      return;
    }

    if (!comments.length) {
      wallStageEl.hidden = true;
      listStageEl.hidden = true;
      scrubWrapEl.hidden = true;
      centerStateEl.hidden = false;
      centerStateEl.innerHTML =
        `<div class="eg-state-card">` +
          `<div class="eg-state-title">暂无评论</div>` +
        `</div>`;
      return;
    }

    centerStateEl.hidden = true;
    if (viewMode === "gallery") {
      listStageEl.hidden = true;
      wallStageEl.hidden = false;
      wallFlowEl.innerHTML = buildGalleryColumns(comments);
      requestAnimationFrame(() => updateScrubThumb(scrollCurrent));
    } else {
      wallStageEl.hidden = true;
      scrubWrapEl.hidden = true;
      listStageEl.hidden = false;
      listInnerEl.innerHTML = renderListView(comments);
    }

    if (focusedCommentId) renderFocusModal();
  }

  function renderFocusModal() {
    const c = focusedCommentId ? comments.find((it) => it.id === focusedCommentId) : null;
    if (!c) {
      focusedCommentId = null;
      focusReplyTarget = null;
      focusComposerExpanded = false;
      root.classList.remove("is-focused");
      return;
    }
    root.classList.add("is-focused");

    // 重绘前保留楼中楼滚动位置与输入框草稿/光标，分页续载绝不回跳顶部！
    const prevScrollEl = focusModalEl.querySelector<HTMLElement>(".eg-thread-scroll");
    const prevScrollTop = prevScrollEl && prevScrollEl.dataset.commentId === c.id ? prevScrollEl.scrollTop : 0;
    const prevInput = focusModalEl.querySelector<HTMLTextAreaElement>("#eg-focus-input");
    const prevDraft = prevInput?.value ?? "";
    const wasInputFocused = document.activeElement === prevInput;
    const selStart = wasInputFocused ? (prevInput?.selectionStart ?? prevDraft.length) : null;
    const selEnd = wasInputFocused ? (prevInput?.selectionEnd ?? prevDraft.length) : null;

    const floor = floorState.get(c.id);
    const signedIn = !isCrossReadOnly && isCommentPlatformSignedIn(activePlatform);
    const maxLen = maxCommentLength(activePlatform);
    const platName = PLATFORM_META[activePlatform].shortName;

    if (focusReplyTarget && !(floor?.items || []).some((it) => it.id === focusReplyTarget!.id)) {
      focusReplyTarget = null;
    }

    const totalReplies = Math.max(c.replyCount, floor?.total ?? 0, floor?.items.length ?? 0);

    let threadHtml = "";
    if (floor?.loading) {
      threadHtml = `<div class="eg-reply-empty">加载中…</div>`;
    } else if (floor?.error && !(floor.items.length > 0)) {
      threadHtml = `<div class="eg-reply-empty">${esc(floor.error)}</div>`;
    } else if (floor?.items.length) {
      const loadMoreHtml = floor.hasMore
        ? `<button type="button" class="eg-floor-more" data-floor-more${floor.loadingMore ? " disabled" : ""}>` +
            (floor.loadingMore
              ? "加载更多回复…"
              : totalReplies > floor.items.length
                ? `展开更多回复 · ${floor.items.length} / ${totalReplies}`
                : "展开更多回复") +
          `</button>`
        : "";
      threadHtml =
        `<div class="eg-thread-list">` +
        floor.items
          .map((r) => {
            const isOp = isSameAuthor(r, c);
            const nested = isNestedSubReply(r, c);
            const isTarget = focusReplyTarget?.id === r.id;
            const timeSub = [formatCommentTime(r.timeMs, r.timeStr), r.ipLocation].filter(Boolean).join(" · ");
            const cleanReplyQuote =
              r.replyToContent && r.replyToContent !== "已删除" && r.replyToContent !== c.content
                ? r.replyToContent
                : "";
            const subQuoteHtml = nested && cleanReplyQuote
              ? `<div class="eg-sub-quote">${renderCommentRichHtml(cleanReplyQuote, undefined, { inlineOnly: true })}</div>`
              : "";
            return (
              `<div class="eg-reply-item${isTarget ? " is-reply-target" : ""}" data-eg-sub-id="${esc(r.id)}">` +
                renderAvatar(r, "is-sub-av") +
                `<div class="eg-reply-main">` +
                  `<div class="eg-reply-meta">` +
                    `<div class="eg-reply-who">` +
                      `<strong class="eg-reply-author">${esc(r.userName)}</strong>` +
                      (isOp ? `<span class="eg-op-tag">楼主</span>` : "") +
                      (nested
                        ? `<span class="eg-reply-arrow" aria-hidden="true">▸</span>` +
                          `<span class="eg-reply-to">@${esc(r.replyToUserName!)}</span>`
                        : "") +
                    `</div>` +
                    `<div class="eg-reply-right">` +
                      (timeSub ? `<span class="eg-reply-time">${esc(timeSub)}</span>` : "") +
                      (r.canDelete && !isCrossReadOnly
                        ? renderDeleteBtnHtml(`sub:${c.id}:${r.id}`, "data-cd-del-sub", r.id, "eg-sub-del-btn")
                        : "") +
                      (!isCrossReadOnly
                        ? `<button type="button" class="eg-sub-reply-btn" data-reply-sub="${esc(r.id)}" title="回复 @${esc(r.userName)}">回复</button>`
                        : "") +
                    `</div>` +
                  `</div>` +
                  subQuoteHtml +
                  `<div class="eg-reply-body">${renderCommentRichHtml(r.content, commentMediaOf(r))}</div>` +
                `</div>` +
              `</div>`
            );
          })
          .join("") +
        `</div>` +
        loadMoreHtml;
    } else {
      threadHtml = `<div class="eg-reply-empty">暂无回复</div>`;
    }

    const activeTarget = focusReplyTarget || c;
    const actor = actorProfilePlat === activePlatform ? actorProfile : getCachedCommentActorProfile(activePlatform);
    const actorName = actor?.name || PLATFORM_META[activePlatform].shortName;
    const expanded = Boolean(focusComposerExpanded || focusReplyTarget || prevDraft.trim() || wasInputFocused);
    const sendDisabled = isPostingFocusReply || !prevDraft.trim();
    const sendLabel = isPostingFocusReply ? "发送中…" : "回复";

    const composerSection = isCrossReadOnly
      ? ""
      : signedIn
        ? `<div class="eg-focus-composer${expanded ? " is-expanded" : ""}" id="eg-focus-composer">` +
            `<div class="eg-focus-main">` +
              `<span class="eg-focus-av-inline" title="${esc(actorName)}">${renderCommentAvatarHtml(actorName, actor?.avatar, "is-focus-av")}</span>` +
              `<textarea id="eg-focus-input" rows="1" maxlength="${maxLen}" placeholder="回复 @${esc(activeTarget.userName)}…">${esc(prevDraft)}</textarea>` +
              `<button type="button" class="eg-composer-send is-sm eg-focus-send-inline" id="eg-focus-send-inline"${sendDisabled ? " disabled" : ""}>${sendLabel}</button>` +
            `</div>` +
            `<div class="eg-focus-sub">` +
              `<div class="eg-focus-foot-left">` +
                `<div class="eg-actor-chip">` +
                  renderCommentAvatarHtml(actorName, actor?.avatar, "is-mini-av") +
                  `<span class="eg-actor-chip-name">${esc(actorName)}</span>` +
                `</div>` +
                (focusReplyTarget
                  ? `<span class="eg-target-chip"><span>▸ @${esc(focusReplyTarget.userName)}</span><button type="button" class="eg-target-chip-x" data-focus-clear-target title="取消指定回复" aria-label="取消指定回复">×</button></span>`
                  : "") +
              `</div>` +
              `<div class="eg-focus-foot-right">` +
                `<span id="eg-focus-count">${prevDraft.length} / ${maxLen}</span>` +
                `<button type="button" class="eg-composer-send is-sm" id="eg-focus-send"${sendDisabled ? " disabled" : ""}>${sendLabel}</button>` +
              `</div>` +
            `</div>` +
          `</div>`
        : `<div class="eg-focus-composer is-login-pill">` +
            `<div class="eg-focus-login-row">` +
              `<span>登录 ${esc(platName)} 后可回复</span>` +
              `<button type="button" class="eg-composer-send is-sm" data-focus-login>立即登录</button>` +
            `</div>` +
          `</div>`;

    focusModalEl.innerHTML =
      `<div class="eg-focus-top">` +
        renderAuthorMeta(c) +
        `<button type="button" class="eg-icon-btn is-close" style="width:28px;height:28px" data-focus-close title="关闭" aria-label="关闭">${CLOSE_SVG}</button>` +
      `</div>` +
      `<div class="eg-focus-quote">${renderCommentRichHtml(c.content, commentMediaOf(c))}</div>` +
      (c.parentPreview
        ? `<div class="eg-quote"><strong>@${esc(c.parentPreview.userName)}</strong>${renderCommentRichHtml(c.parentPreview.content, undefined, { inlineOnly: true })}</div>`
        : "") +
      `<div class="eg-focus-actions">` +
        `<div class="eg-thread-head">${totalReplies > 0 ? `${totalReplies} 条回复` : "回复"}</div>` +
        `<div class="eg-acts">` +
          `<button type="button" class="eg-copy-btn" data-focus-copy>复制</button>` +
          (c.canDelete && !isCrossReadOnly ? renderDeleteBtnHtml(`top:${c.id}`, "data-cd-del", c.id) : "") +
          `<button type="button" class="eg-like${c.liked ? " on" : ""}" data-cd-like="${esc(c.id)}" aria-label="点赞">${c.liked ? HEART_ON_SVG : HEART_OFF_SVG}<span>${fmtLike(c.likeCount)}</span></button>` +
        `</div>` +
      `</div>` +
      `<div class="eg-thread-scroll" data-comment-id="${esc(c.id)}">${threadHtml}</div>` +
      composerSection;

    const nextScrollEl = focusModalEl.querySelector<HTMLElement>(".eg-thread-scroll");
    if (nextScrollEl && prevScrollTop > 0) {
      nextScrollEl.scrollTop = prevScrollTop;
    }
    if (wasInputFocused) {
      const nextInput = focusModalEl.querySelector<HTMLTextAreaElement>("#eg-focus-input");
      if (nextInput) {
        nextInput.focus({ preventScroll: true });
        if (selStart !== null && selEnd !== null) {
          try {
            nextInput.setSelectionRange(selStart, selEnd);
          } catch {
            /* ignore */
          }
        }
      }
    }
  }

  function applyFloorResult(commentId: string, res: FloorRepliesResult, append = false) {
    const existing = floorState.get(commentId);
    if (append && existing) {
      if (!res.ok) {
        floorState.set(commentId, { ...existing, loadingMore: false });
        if (focusedCommentId === commentId) renderFocusModal();
        return;
      }
      const seen = new Set(existing.items.map((it) => it.id));
      const merged = existing.items.slice();
      let added = 0;
      for (const it of res.items) {
        if (!seen.has(it.id)) {
          seen.add(it.id);
          merged.push(it);
          added += 1;
        }
      }
      floorState.set(commentId, {
        loading: false,
        loadingMore: false,
        items: merged,
        total: Math.max(existing.total, res.total, merged.length),
        page: existing.page + 1,
        cursor: res.cursor ?? existing.cursor,
        hasMore: added > 0 && Boolean(res.hasMore),
      });
      if (focusedCommentId === commentId) renderFocusModal();
      return;
    }

    // 首屏：若远端楼中楼为空但本地已有主评内联子回复，保留已有子回复避免闪空
    if (res.items.length === 0 && existing && existing.items.length > 0) {
      floorState.set(commentId, { ...existing, loading: false, loadingMore: false, hasMore: false });
      if (focusedCommentId === commentId) renderFocusModal();
      return;
    }
    floorState.set(commentId, {
      loading: false,
      loadingMore: false,
      items: res.items,
      total: Math.max(res.total, res.items.length),
      page: 1,
      cursor: res.cursor,
      hasMore: Boolean(res.hasMore),
      error: res.ok ? undefined : res.error,
    });
    if (focusedCommentId === commentId) renderFocusModal();
  }

  async function loadMoreFloorReplies(commentId: string) {
    if (!activeTrack) return;
    const c = comments.find((it) => it.id === commentId);
    const entry = floorState.get(commentId);
    if (!c || !entry || entry.loading || entry.loadingMore || !entry.hasMore) return;
    entry.loadingMore = true;
    const btn = focusModalEl.querySelector<HTMLButtonElement>("[data-floor-more]");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "加载更多回复…";
    }
    const res = await fetchFloorReplies(activeTrack, c, entry.page + 1, false, entry.cursor);
    applyFloorResult(commentId, res, true);
  }

  function openFocusedComment(commentId: string) {
    const c = comments.find((it) => it.id === commentId);
    if (!c || !activeTrack) return;
    cb.onPlayTick?.();
    focusedCommentId = c.id;
    focusReplyTarget = null;
    focusComposerExpanded = false;
    syncActorProfile(activePlatform);

    // 1. 若当前会话已加载过此楼层（含多页结果），直接 0ms 复用！
    const existing = floorState.get(c.id);
    if (existing && !existing.loading) {
      renderFocusModal();
      return;
    }

    // 2. 同步 0ms 命中楼中楼预载缓存！
    const cached = getCachedFloorReplies(activeTrack.id, c);
    if (cached) {
      floorState.set(c.id, {
        loading: false,
        loadingMore: false,
        items: cached.items,
        total: Math.max(cached.total, cached.items.length),
        page: 1,
        cursor: cached.cursor,
        hasMore: Boolean(cached.hasMore),
        error: cached.ok ? undefined : cached.error,
      });
      renderFocusModal();
      return;
    }

    // 3. 若主评自带内联子回复（如 QQ GetNewCommentList SubComments），立即 0ms 预览并无缝后台拉取全量楼中楼（无论是否登录！）
    if (c.inlineSubComments?.length) {
      floorState.set(c.id, {
        loading: false,
        loadingMore: false,
        items: c.inlineSubComments,
        total: Math.max(c.replyCount, c.inlineSubComments.length),
        page: 1,
        hasMore: false,
      });
      renderFocusModal();
      if (c.replyCount > c.inlineSubComments.length) {
        const targetTrack = activeTrack;
        void fetchFloorReplies(targetTrack, c).then((res) => applyFloorResult(c.id, res, false));
      }
      return;
    }

    if (c.replyCount > 0) {
      floorState.set(c.id, {
        loading: true,
        loadingMore: false,
        items: [],
        total: c.replyCount,
        page: 0,
        hasMore: false,
      });
      renderFocusModal();
      const targetTrack = activeTrack;
      void fetchFloorReplies(targetTrack, c).then((res) => applyFloorResult(c.id, res, false));
    } else {
      renderFocusModal();
    }
  }

  function closeFocusedComment() {
    if (!focusedCommentId) return;
    focusedCommentId = null;
    focusReplyTarget = null;
    focusComposerExpanded = false;
    root.classList.remove("is-focused");
  }

  // ============================================================================
  // 评论配图放大灯箱（0ms 复用缩略图缓存 + 滚轮缩放 + 拖拽平移 + 多图切换）
  // ============================================================================
  type LightboxItem = { src: string; origSrc: string };
  const LB_MIN_SCALE = 0.5;
  const LB_MAX_SCALE = 4.0;
  let isLightboxOpen = false;
  let lbImages: LightboxItem[] = [];
  let lbIndex = 0;
  let lbScale = 1;
  let lbTx = 0;
  let lbTy = 0;
  let lbDragging = false;
  let lbDragMoved = false;
  let lbDragStartX = 0;
  let lbDragStartY = 0;
  let lbDragOriginX = 0;
  let lbDragOriginY = 0;

  function applyLightboxTransform() {
    if (lbScale <= 1.02) {
      lbTx = 0;
      lbTy = 0;
    } else {
      const stageW = lbStageEl.clientWidth || window.innerWidth;
      const stageH = lbStageEl.clientHeight || window.innerHeight;
      const baseW = lbImgEl.offsetWidth || stageW * 0.6;
      const baseH = lbImgEl.offsetHeight || stageH * 0.6;
      const maxPanX = Math.max(0, (baseW * lbScale - stageW * 0.35) * 0.5 + 80);
      const maxPanY = Math.max(0, (baseH * lbScale - stageH * 0.35) * 0.5 + 80);
      lbTx = Math.max(-maxPanX, Math.min(maxPanX, lbTx));
      lbTy = Math.max(-maxPanY, Math.min(maxPanY, lbTy));
    }
    lbImgEl.style.transform = `translate3d(${lbTx.toFixed(1)}px, ${lbTy.toFixed(1)}px, 0) scale(${lbScale.toFixed(3)})`;
    lbPctEl.textContent = `${Math.round(lbScale * 100)}%`;
    lbStageEl.classList.toggle("is-zoomed", lbScale > 1.02);
    lbZoomOutBtn.disabled = lbScale <= LB_MIN_SCALE + 0.01;
    lbZoomInBtn.disabled = lbScale >= LB_MAX_SCALE - 0.01;
  }

  function setLightboxScale(rawScale: number, anchorClientX?: number, anchorClientY?: number) {
    const prev = lbScale;
    const next = Math.max(LB_MIN_SCALE, Math.min(LB_MAX_SCALE, rawScale));
    if (Math.abs(next - prev) < 0.002) return;
    if (next <= 1.02) {
      lbScale = next;
      lbTx = 0;
      lbTy = 0;
    } else if (anchorClientX != null && anchorClientY != null) {
      const rect = lbStageEl.getBoundingClientRect();
      const dx = anchorClientX - (rect.left + rect.width / 2);
      const dy = anchorClientY - (rect.top + rect.height / 2);
      const imgX = (dx - lbTx) / prev;
      const imgY = (dy - lbTy) / prev;
      lbScale = next;
      lbTx = dx - imgX * next;
      lbTy = dy - imgY * next;
    } else {
      lbScale = next;
    }
    applyLightboxTransform();
  }

  function renderLightboxImage() {
    if (!lbImages.length) return;
    lbIndex = ((lbIndex % lbImages.length) + lbImages.length) % lbImages.length;
    const item = lbImages[lbIndex];
    lbScale = 1;
    lbTx = 0;
    lbTy = 0;
    lbDragging = false;
    lbDragMoved = false;
    lbStageEl.classList.remove("is-error", "is-dragging");
    if (item.src.startsWith("/img-proxy")) {
      lbImgEl.dataset.proxied = "1";
    } else {
      delete lbImgEl.dataset.proxied;
    }
    lbImgEl.dataset.origSrc = item.origSrc;
    lbImgEl.src = item.src;
    if (lbImgEl.complete && lbImgEl.naturalWidth > 0) {
      lbStageEl.classList.remove("is-loading", "is-error");
    } else {
      lbStageEl.classList.add("is-loading");
    }
    const multi = lbImages.length > 1;
    lbNavEl.hidden = !multi;
    if (multi) {
      lbIdxEl.textContent = `${lbIndex + 1} / ${lbImages.length}`;
    }
    applyLightboxTransform();
  }

  function openLightbox(items: LightboxItem[], startIdx = 0) {
    if (!items.length) return;
    cb.onPlayTick?.();
    lbImages = items;
    lbIndex = startIdx;
    isLightboxOpen = true;
    renderLightboxImage();
    root.classList.add("is-lightbox-open");
    lightboxEl.setAttribute("aria-hidden", "false");
  }

  function openLightboxFromImg(imgEl: HTMLImageElement) {
    const wrap = imgEl.closest(".eg-sticker-wrap");
    const siblings = wrap
      ? Array.from(wrap.querySelectorAll<HTMLImageElement>(".eg-sticker-img"))
      : [imgEl];
    const items: LightboxItem[] = [];
    let startIdx = 0;
    for (const node of siblings) {
      const current = node.currentSrc || node.getAttribute("src") || "";
      const orig = node.dataset.origSrc || current;
      if (!current && !orig) continue;
      if (node === imgEl) startIdx = items.length;
      items.push({ src: current || orig, origSrc: orig || current });
    }
    if (items.length) openLightbox(items, startIdx);
  }

  function stepLightbox(delta: number) {
    if (!isLightboxOpen || lbImages.length <= 1) return;
    cb.onPlayTick?.();
    lbIndex += delta;
    renderLightboxImage();
  }

  function closeLightbox(silent = false) {
    if (!isLightboxOpen) return;
    if (!silent) cb.onPlayTick?.();
    isLightboxOpen = false;
    lbDragging = false;
    lbDragMoved = false;
    root.classList.remove("is-lightbox-open");
    lightboxEl.setAttribute("aria-hidden", "true");
    lbStageEl.classList.remove("is-zoomed", "is-dragging", "is-loading", "is-error");
  }

  function applyPageResult(res: CommentPageResult, reset: boolean) {
    if (res.unsupportedReason) {
      comments = [];
      totalCount = 0;
      hasMore = false;
      renderBody(undefined, res.unsupportedReason);
      return;
    }
    if (!res.ok) {
      if (reset) {
        comments = [];
        renderBody(res.error || "加载评论失败");
      } else {
        cb.onNotify(res.error || "加载更多失败", true);
        renderBody();
      }
      return;
    }
    totalCount = res.total;
    hasMore = res.hasMore;
    cursor = res.cursor;
    pageMeta = res.meta ?? pageMeta;
    if (reset) {
      comments = res.items.slice();
      setScrollImmediate(0);
      listStageEl.scrollTop = 0;
    } else {
      const seen = new Set(comments.map((c) => c.id));
      let added = 0;
      for (const it of res.items) {
        if (!seen.has(it.id)) {
          seen.add(it.id);
          comments.push(it);
          added += 1;
        }
      }
      if (added === 0) hasMore = false;
    }
    if (sourceTrack && !isCrossReadOnly) {
      cb.onCountUpdated?.(sourceTrack.id, totalCount);
    }
    renderBody();
    // 展墙首屏落位后自动错峰预热前 3 条热门主评楼中楼（点开直接 0ms 出内容！）
    if (reset && activeTrack && comments.length) {
      prefetchTopFloorReplies(activeTrack, comments, 3);
    }
  }

  async function loadPage(reset: boolean, forceRefresh = false) {
    if (!activeTrack) return;
    const mySeq = ++reqSeq;
    const targetTrack = activeTrack;
    const targetPlat = activePlatform;

    if (reset) {
      page = 1;
      cursor = undefined;
      pageMeta = undefined;
      justPostedId = null;
      closeLightbox(true);
      closeFocusedComment();
      floorState.clear();

      if (!forceRefresh) {
        const cached = getCachedTrackComments(targetTrack, sortMode, targetPlat);
        if (cached) {
          isLoading = false;
          isLoadingMore = false;
          refreshBtn.classList.remove("is-spinning");
          applyPageResult(cached, true);
          void prefetchTrackComments(targetTrack, sortMode === "hot" ? "latest" : "hot", targetPlat);
          return;
        }
      } else {
        invalidateTrackCommentsCache(targetTrack.id, targetPlat);
      }

      isLoading = true;
      comments = [];
      refreshBtn.classList.add("is-spinning");
      renderBody();
    } else {
      if (isLoadingMore || !hasMore) return;
      isLoadingMore = true;
      page += 1;
      renderBody();
    }

    const res = await fetchTrackComments(targetTrack, {
      sort: sortMode,
      page,
      pageSize: 20,
      cursor: reset ? undefined : cursor,
      platformOverride: targetPlat,
      force: forceRefresh,
    });
    if (mySeq !== reqSeq) return;

    isLoading = false;
    isLoadingMore = false;
    refreshBtn.classList.remove("is-spinning");
    applyPageResult(res, reset);

    if (reset && res.ok && !res.unsupportedReason) {
      void prefetchTrackComments(targetTrack, sortMode === "hot" ? "latest" : "hot", targetPlat);
    }
  }

  async function handleLike(commentId: string) {
    if (!activeTrack || isCrossReadOnly) {
      if (isCrossReadOnly) cb.onNotify("跨平台同名曲乐评仅支持只读浏览");
      return;
    }
    const c = comments.find((it) => it.id === commentId);
    if (!c) return;
    if (!isCommentPlatformSignedIn(activePlatform)) {
      cb.onNotify(`请先登录 ${PLATFORM_META[activePlatform].shortName}`, true);
      cb.onOpenLogin(activePlatform);
      return;
    }
    const prevLiked = c.liked;
    const prevCount = c.likeCount;
    const nextLiked = !prevLiked;
    c.liked = nextLiked;
    c.likeCount = Math.max(0, prevCount + (nextLiked ? 1 : -1));
    cb.onPlayTick?.();
    renderBody();

    const res = await toggleCommentLike(activeTrack, c, nextLiked);
    if (!res.ok) {
      c.liked = prevLiked;
      c.likeCount = prevCount;
      renderBody();
      cb.onNotify(res.error || "点赞失败", true);
      if (res.authRequired) cb.onOpenLogin(activePlatform);
      return;
    }
    patchCachedCommentLike(activeTrack.id, activePlatform, c.id, c.liked, c.likeCount);
  }

  async function handleDelete(commentId: string) {
    if (!activeTrack || isCrossReadOnly) return;
    const c = comments.find((it) => it.id === commentId);
    if (!c || !c.canDelete) return;
    const key = `top:${commentId}`;
    if (deletingKeys.has(key)) return;
    if (pendingDeleteKey !== key) {
      cb.onPlayTick?.();
      armPendingDelete(key);
      return;
    }
    clearPendingDelete(false);
    deletingKeys.add(key);
    renderBody();
    const res = await deleteTrackComment(activeTrack, c);
    deletingKeys.delete(key);
    if (!res.ok) {
      renderBody();
      cb.onNotify(res.error || "删除失败", true);
      if (res.authRequired) cb.onOpenLogin(activePlatform);
      return;
    }
    comments = comments.filter((it) => it.id !== commentId);
    totalCount = Math.max(0, totalCount - 1);
    patchCachedCommentDelete(activeTrack.id, activePlatform, commentId);
    if (focusedCommentId === commentId) closeFocusedComment();
    if (sourceTrack) cb.onCountUpdated?.(sourceTrack.id, totalCount);
    cb.onNotify("已删除评论");
    renderBody();
  }

  async function handleDeleteSubReply(parentId: string, replyId: string) {
    if (!activeTrack || isCrossReadOnly) return;
    const parent = comments.find((it) => it.id === parentId);
    const floor = floorState.get(parentId);
    const reply = floor?.items.find((it) => it.id === replyId);
    if (!parent || !floor || !reply || !reply.canDelete) return;
    const key = `sub:${parentId}:${replyId}`;
    if (deletingKeys.has(key)) return;
    if (pendingDeleteKey !== key) {
      cb.onPlayTick?.();
      armPendingDelete(key);
      return;
    }
    clearPendingDelete(false);
    deletingKeys.add(key);
    renderFocusModal();
    const replyPayload: UnifiedComment = {
      ...reply,
      rootId: reply.rootId || parent.rootId || parent.id,
      kgSpecialId: reply.kgSpecialId || parent.kgSpecialId,
      kgMixSongId: reply.kgMixSongId || parent.kgMixSongId,
      kgTid: reply.kgTid && reply.kgTid !== reply.id ? reply.kgTid : parent.kgTid || parent.id,
      qqSongId: reply.qqSongId || parent.qqSongId,
      qqMid: reply.qqMid || parent.qqMid,
    };
    const res = await deleteTrackComment(activeTrack, replyPayload);
    deletingKeys.delete(key);
    if (!res.ok) {
      renderFocusModal();
      cb.onNotify(res.error || "删除回复失败", true);
      if (res.authRequired) cb.onOpenLogin(activePlatform);
      return;
    }
    floor.items = floor.items.filter((it) => it.id !== replyId);
    floor.total = Math.max(0, floor.total - 1, floor.items.length);
    parent.replyCount = Math.max(0, parent.replyCount - 1);
    totalCount = Math.max(0, totalCount - 1);
    patchCachedFloorDelete(activeTrack.id, parent, replyId);
    if (focusReplyTarget?.id === replyId) focusReplyTarget = null;
    if (sourceTrack) cb.onCountUpdated?.(sourceTrack.id, totalCount);
    cb.onNotify("已删除回复");
    renderBody();
  }

  async function handlePostTopLevel() {
    if (!activeTrack || isPosting || isCrossReadOnly) return;
    const text = inputEl.value.trim();
    if (!text) return;
    if (!isCommentPlatformSignedIn(activePlatform)) {
      cb.onOpenLogin(activePlatform);
      return;
    }
    isPosting = true;
    renderComposer();
    const res = await postTrackComment(activeTrack, { content: text, meta: pageMeta });
    isPosting = false;
    if (!res.ok) {
      renderComposer();
      cb.onNotify(res.error || "发送失败", true);
      if (res.authRequired) cb.onOpenLogin(activePlatform);
      return;
    }
    inputEl.value = "";
    composerPillEl.classList.remove("is-expanded");
    totalCount += 1;
    if (sourceTrack) cb.onCountUpdated?.(sourceTrack.id, totalCount);
    patchCachedCommentPost(activeTrack.id, activePlatform, res.newComment);

    if (res.newComment) {
      justPostedId = res.newComment.id;
      if (sortMode === "latest") {
        comments = [res.newComment, ...comments.filter((it) => it.id !== res.newComment!.id)];
      } else {
        sortMode = "latest";
        const latestCached = getCachedTrackComments(activeTrack, "latest", activePlatform);
        if (latestCached) {
          comments = latestCached.items.slice();
          totalCount = latestCached.total;
        } else {
          comments = [res.newComment, ...comments];
        }
      }
      renderBody();
      scrollToSmooth(0);
    } else {
      sortMode = "latest";
      await loadPage(true, true);
    }
    cb.onNotify("评论已发布");
  }

  async function handlePostFocusReply() {
    if (!activeTrack || !focusedCommentId || isPostingFocusReply || isCrossReadOnly) return;
    const parent = comments.find((it) => it.id === focusedCommentId);
    const ta = focusModalEl.querySelector<HTMLTextAreaElement>("#eg-focus-input");
    const text = ta?.value.trim() || "";
    if (!parent || !text) return;
    if (!isCommentPlatformSignedIn(activePlatform)) {
      cb.onOpenLogin(activePlatform);
      return;
    }
    const target = focusReplyTarget || parent;
    isPostingFocusReply = true;
    renderFocusModal();
    const res = await postTrackComment(activeTrack, { content: text, replyTo: target, meta: pageMeta });
    isPostingFocusReply = false;
    if (!res.ok) {
      renderFocusModal();
      cb.onNotify(res.error || "回复失败", true);
      if (res.authRequired) cb.onOpenLogin(activePlatform);
      return;
    }
    parent.replyCount += 1;
    totalCount += 1;
    if (sourceTrack) cb.onCountUpdated?.(sourceTrack.id, totalCount);
    patchCachedFloorReplyPost(activeTrack.id, parent, res.newComment);
    if (ta) ta.value = "";
    focusReplyTarget = null;
    focusComposerExpanded = false;
    const existing = floorState.get(parent.id);
    if (res.newComment) {
      const nextItems = existing ? [...existing.items, res.newComment] : [res.newComment];
      floorState.set(parent.id, {
        loading: false,
        loadingMore: false,
        items: nextItems,
        total: Math.max(parent.replyCount, existing?.total ?? 0, nextItems.length),
        page: existing?.page ?? 1,
        cursor: existing?.cursor,
        hasMore: existing?.hasMore ?? false,
      });
    }
    renderBody();
    renderFocusModal();
    cb.onNotify(`已回复 @${target.userName}`);
  }

  async function handleCrossPlatformPick(targetPlat: "netease" | "qq" | "kugou") {
    if (!sourceTrack) return;
    cb.onPlayTick?.();
    isLoading = true;
    centerStateEl.hidden = false;
    centerStateEl.innerHTML =
      `<div class="eg-state-card"><div class="eg-state-title">正在查找 ${esc(PLATFORM_META[targetPlat].name)}…</div></div>`;
    const matched = await resolveCrossPlatformCommentTrack(sourceTrack, targetPlat);
    if (!matched) {
      isLoading = false;
      cb.onNotify(`未在 ${PLATFORM_META[targetPlat].name} 找到同名歌曲`, true);
      renderBody(undefined, "Spotify 暂不提供单曲评论");
      return;
    }
    activeTrack = matched;
    activePlatform = targetPlat;
    isCrossReadOnly = true;
    sortMode = "hot";
    await loadPage(true);
  }

  function handleCopyQuote(c: UnifiedComment) {
    const songName = sourceTrack?.name || activeTrack?.name || "";
    const cleanText = formatCommentTextForCopy(c.content);
    const formatted = `「${cleanText}」—— 《${songName}》· ${c.userName}`;
    void writeAppClipboard(formatted).then((ok) => {
      cb.onNotify(ok ? "已复制" : "复制失败", !ok);
    });
  }

  // ---- 事件绑定 ----
  closeBtn.addEventListener("click", () => {
    cb.onPlayTick?.();
    controller.close();
  });

  refreshBtn.addEventListener("click", () => {
    cb.onPlayTick?.();
    void loadPage(true, true);
  });

  crossBackBtn.addEventListener("click", () => {
    if (!sourceTrack) return;
    cb.onPlayTick?.();
    activeTrack = sourceTrack;
    activePlatform = platformOfTrackId(sourceTrack.id);
    isCrossReadOnly = false;
    void loadPage(true);
  });

  sortSegEl.addEventListener("click", (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-cd-sort]");
    if (!btn) return;
    const next = btn.dataset.cdSort as CommentSortMode;
    if (next === sortMode) return;
    cb.onPlayTick?.();
    sortMode = next;
    void loadPage(true);
  });

  sortSegEl.addEventListener(
    "pointerenter",
    (ev) => {
      const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-cd-sort]");
      if (!btn || !activeTrack) return;
      const targetSort = btn.dataset.cdSort as CommentSortMode;
      if (targetSort !== sortMode) {
        void prefetchTrackComments(activeTrack, targetSort, activePlatform);
      }
    },
    true,
  );

  viewSegEl.addEventListener("click", (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-cd-view]");
    if (!btn) return;
    const next = btn.dataset.cdView as GalleryViewMode;
    if (next === viewMode) return;
    cb.onPlayTick?.();
    viewMode = next;
    renderBody();
  });

  // 1. 滚轮 → 临界阻尼平滑横向滚动（零顿挫、零弹簧晃）
  wallStageEl.addEventListener(
    "wheel",
    (ev) => {
      if (viewMode !== "gallery" || focusedCommentId || isLightboxOpen) return;
      const rawDelta = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY;
      if (Math.abs(rawDelta) < 0.5) return;
      ev.preventDefault();
      ev.stopPropagation();

      let step = rawDelta;
      if (ev.deltaMode === 1) step = rawDelta * 38;
      else if (ev.deltaMode === 2) step = rawDelta * wallStageEl.clientWidth * 0.7;
      else if (Math.abs(rawDelta) >= 48) step = rawDelta * 1.65; // Windows 离散滚轮每格丝滑推进
      else step = rawDelta * 1.15; // 触控板连续微滑动

      if (!scrollRafId) {
        scrollCurrent = wallStageEl.scrollLeft;
        scrollTarget = scrollCurrent;
      }
      scrollTarget = clampScroll(scrollTarget + step);
      kickScrollLoop();
    },
    { passive: false },
  );

  // 2. 展墙拖拽漫游 + 松手惯性滑行
  wallStageEl.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || viewMode !== "gallery") return;
    if ((ev.target as HTMLElement).closest("button, textarea, input")) return;
    stopScrollLoop();
    scrollCurrent = wallStageEl.scrollLeft;
    scrollTarget = scrollCurrent;
    isDraggingWall = true;
    dragStartX = ev.clientX;
    dragStartScroll = scrollCurrent;
    dragLastX = ev.clientX;
    dragLastTs = performance.now();
    dragVelocityX = 0;
    dragMovedPx = 0;
    wallStageEl.classList.add("is-dragging");
  });
  window.addEventListener("pointermove", (ev) => {
    if (!isDraggingWall) return;
    const now = performance.now();
    const dxTotal = ev.clientX - dragStartX;
    const dxStep = ev.clientX - dragLastX;
    const dt = Math.max(0.004, (now - dragLastTs) / 1000);
    dragVelocityX = dragVelocityX * 0.6 + (dxStep / dt) * 0.4;
    dragLastX = ev.clientX;
    dragLastTs = now;
    dragMovedPx = Math.max(dragMovedPx, Math.abs(dxTotal));
    setScrollImmediate(dragStartScroll - dxTotal);
  });
  window.addEventListener("pointerup", () => {
    if (!isDraggingWall) return;
    isDraggingWall = false;
    wallStageEl.classList.remove("is-dragging");
    if (Math.abs(dragVelocityX) > 65) {
      scrollToSmooth(scrollCurrent - dragVelocityX * 0.22);
    }
  });

  // 3. 居中可拖动快定位滑轨（点轨阻尼跳 / 按住 1:1 高速拖拽定位）
  scrubWrapEl.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || viewMode !== "gallery") return;
    ev.preventDefault();
    ev.stopPropagation();
    const thumbRect = scrubThumbEl.getBoundingClientRect();
    const hitThumb = ev.clientX >= thumbRect.left && ev.clientX <= thumbRect.right;
    scrubGrabOffset = hitThumb ? ev.clientX - thumbRect.left : thumbRect.width / 2;
    isScrubbing = true;
    scrubWrapEl.classList.add("is-scrubbing");
    scrubWrapEl.setPointerCapture(ev.pointerId);
    scrubPointerToScroll(ev.clientX, hitThumb);
  });
  scrubWrapEl.addEventListener("pointermove", (ev) => {
    if (!isScrubbing) return;
    scrubPointerToScroll(ev.clientX, true);
  });
  const endScrub = (ev: PointerEvent) => {
    if (!isScrubbing) return;
    isScrubbing = false;
    scrubWrapEl.classList.remove("is-scrubbing");
    try {
      scrubWrapEl.releasePointerCapture(ev.pointerId);
    } catch {
      /* ignore */
    }
  };
  scrubWrapEl.addEventListener("pointerup", endScrub);
  scrubWrapEl.addEventListener("pointercancel", endScrub);

  // 窗口缩放时重算滑块比例
  const onResize = () => {
    if (isOpen && viewMode === "gallery") updateScrubThumb(scrollCurrent);
  };
  window.addEventListener("resize", onResize);

  // 4. 悬停任意纸笺或列表行即刻静默预热楼中楼（吃掉 200-400ms 悬停到点击空窗）
  const onCardHoverPrefetch = (ev: PointerEvent) => {
    if (!activeTrack) return;
    const card = (ev.target as HTMLElement)?.closest<HTMLElement>("[data-eg-card]");
    const id = card?.dataset.egCard;
    if (!id) return;
    const c = comments.find((it) => it.id === id);
    if (c && c.replyCount > 0) {
      void prefetchFloorReplies(activeTrack, c);
    }
  };
  wallStageEl.addEventListener("pointerenter", onCardHoverPrefetch, true);
  listStageEl.addEventListener("pointerenter", onCardHoverPrefetch, true);

  // 展墙 / 列表 / 空态点击委派
  const handleContentClick = (ev: MouseEvent) => {
    const el = ev.target as HTMLElement;
    const likeBtn = el.closest<HTMLButtonElement>("[data-cd-like]");
    if (likeBtn) {
      ev.stopPropagation();
      void handleLike(likeBtn.dataset.cdLike!);
      return;
    }
    const delBtn = el.closest<HTMLButtonElement>("[data-cd-del]");
    if (delBtn) {
      ev.stopPropagation();
      void handleDelete(delBtn.dataset.cdDel!);
      return;
    }
    const moreBtn = el.closest<HTMLButtonElement>("[data-cd-more]");
    if (moreBtn) {
      ev.stopPropagation();
      void loadPage(false);
      return;
    }
    const retryBtn = el.closest<HTMLButtonElement>("[data-cd-retry]");
    if (retryBtn) {
      ev.stopPropagation();
      void loadPage(true, true);
      return;
    }
    const crossBtn = el.closest<HTMLButtonElement>("[data-cd-cross]");
    if (crossBtn) {
      ev.stopPropagation();
      const targetPlat = crossBtn.dataset.cdCross as "netease" | "qq" | "kugou";
      void handleCrossPlatformPick(targetPlat);
      return;
    }
    if (dragMovedPx > 6) {
      dragMovedPx = 0;
      return;
    }
    const imgEl = el.closest<HTMLImageElement>(".eg-sticker-img");
    if (imgEl) {
      ev.stopPropagation();
      openLightboxFromImg(imgEl);
      return;
    }
    const card = el.closest<HTMLElement>("[data-eg-card]");
    if (card?.dataset.egCard) {
      openFocusedComment(card.dataset.egCard);
    }
  };
  wallStageEl.addEventListener("click", handleContentClick);
  listStageEl.addEventListener("click", handleContentClick);
  centerStateEl.addEventListener("click", handleContentClick);
  // 列表视图滚底自动续载更多评论
  listStageEl.addEventListener(
    "scroll",
    () => {
      if (viewMode !== "list" || !hasMore || isLoadingMore) return;
      if (listStageEl.scrollTop + listStageEl.clientHeight >= listStageEl.scrollHeight - 160) {
        void loadPage(false);
      }
    },
    { passive: true },
  );

  // 聚焦卡事件
  focusBackdropEl.addEventListener("click", (ev) => {
    if (ev.target === focusBackdropEl) {
      cb.onPlayTick?.();
      closeFocusedComment();
    }
  });
  focusModalEl.addEventListener("click", (ev) => {
    const el = ev.target as HTMLElement;
    const imgEl = el.closest<HTMLImageElement>(".eg-sticker-img");
    if (imgEl) {
      ev.stopPropagation();
      openLightboxFromImg(imgEl);
      return;
    }
    if (el.closest("[data-focus-close]")) {
      cb.onPlayTick?.();
      closeFocusedComment();
      return;
    }
    if (el.closest("[data-focus-copy]")) {
      const c = focusedCommentId ? comments.find((it) => it.id === focusedCommentId) : null;
      if (c) handleCopyQuote(c);
      return;
    }
    if (el.closest("[data-focus-login]")) {
      cb.onOpenLogin(activePlatform);
      return;
    }
    if (el.closest("[data-floor-more]")) {
      if (focusedCommentId) void loadMoreFloorReplies(focusedCommentId);
      return;
    }
    if (el.closest("[data-focus-clear-target]")) {
      focusReplyTarget = null;
      renderFocusModal();
      focusModalEl.querySelector<HTMLTextAreaElement>("#eg-focus-input")?.focus();
      return;
    }
    const delSubBtn = el.closest<HTMLButtonElement>("[data-cd-del-sub]");
    if (delSubBtn && focusedCommentId) {
      ev.stopPropagation();
      void handleDeleteSubReply(focusedCommentId, delSubBtn.dataset.cdDelSub!);
      return;
    }
    const subReplyBtn = el.closest<HTMLElement>("[data-reply-sub]");
    const subRow = !subReplyBtn ? el.closest<HTMLElement>("[data-eg-sub-id]") : null;
    const pickedSubId = subReplyBtn?.dataset.replySub || subRow?.dataset.egSubId;
    if (pickedSubId && focusedCommentId && !isCrossReadOnly) {
      const floor = floorState.get(focusedCommentId);
      const subItem = floor?.items.find((it) => it.id === pickedSubId) || null;
      if (subItem) {
        cb.onPlayTick?.();
        const togglingOff = focusReplyTarget?.id === subItem.id && !subReplyBtn;
        focusReplyTarget = togglingOff ? null : subItem;
        focusComposerExpanded = !togglingOff;
        renderFocusModal();
        if (!togglingOff) {
          focusModalEl.querySelector<HTMLTextAreaElement>("#eg-focus-input")?.focus();
        }
      }
      return;
    }
    const likeBtn = el.closest<HTMLButtonElement>("[data-cd-like]");
    if (likeBtn) {
      void handleLike(likeBtn.dataset.cdLike!);
      return;
    }
    const delBtn = el.closest<HTMLButtonElement>("[data-cd-del]");
    if (delBtn) {
      void handleDelete(delBtn.dataset.cdDel!);
      return;
    }
    if (el.closest("#eg-focus-send") || el.closest("#eg-focus-send-inline")) {
      void handlePostFocusReply();
    }
  });
  // 楼中楼滚动至底部自动续载下一页（支持网易云 / QQ / 酷狗全量浏览）
  focusModalEl.addEventListener(
    "scroll",
    (ev) => {
      if (!focusedCommentId) return;
      const sc = ev.target as HTMLElement | null;
      if (!sc || !sc.classList.contains("eg-thread-scroll")) return;
      if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 96) {
        void loadMoreFloorReplies(focusedCommentId);
      }
    },
    true,
  );
  // 轻量化呼吸式回复胶囊：聚焦展开、清空失焦自动收起
  focusModalEl.addEventListener("focusin", (ev) => {
    const ta = (ev.target as HTMLElement).closest<HTMLTextAreaElement>("#eg-focus-input");
    if (!ta) return;
    focusComposerExpanded = true;
    focusModalEl.querySelector("#eg-focus-composer")?.classList.add("is-expanded");
  });
  focusModalEl.addEventListener("focusout", (ev) => {
    const ta = (ev.target as HTMLElement).closest<HTMLTextAreaElement>("#eg-focus-input");
    if (!ta) return;
    window.setTimeout(() => {
      const curTa = focusModalEl.querySelector<HTMLTextAreaElement>("#eg-focus-input");
      const curSend = focusModalEl.querySelector<HTMLButtonElement>("#eg-focus-send");
      const curClear = focusModalEl.querySelector<HTMLButtonElement>("[data-focus-clear-target]");
      if (
        curTa &&
        !curTa.value.trim() &&
        !focusReplyTarget &&
        document.activeElement !== curTa &&
        document.activeElement !== curSend &&
        document.activeElement !== curClear
      ) {
        focusComposerExpanded = false;
        focusModalEl.querySelector("#eg-focus-composer")?.classList.remove("is-expanded");
      }
    }, 120);
  });
  focusModalEl.addEventListener("input", (ev) => {
    const ta = (ev.target as HTMLElement).closest<HTMLTextAreaElement>("#eg-focus-input");
    if (!ta) return;
    const maxLen = maxCommentLength(activePlatform);
    const cnt = focusModalEl.querySelector<HTMLElement>("#eg-focus-count");
    if (cnt) cnt.textContent = `${ta.value.length} / ${maxLen}`;
    const disabled = isPostingFocusReply || !ta.value.trim();
    const btn = focusModalEl.querySelector<HTMLButtonElement>("#eg-focus-send");
    if (btn) btn.disabled = disabled;
    const inlineBtn = focusModalEl.querySelector<HTMLButtonElement>("#eg-focus-send-inline");
    if (inlineBtn) inlineBtn.disabled = disabled;
  });
  focusModalEl.addEventListener("keydown", (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key === "Enter") {
      ev.preventDefault();
      void handlePostFocusReply();
    }
  });

  // 底部呼吸式写评胶囊
  inputEl.addEventListener("focus", () => {
    composerPillEl.classList.add("is-expanded");
  });
  inputEl.addEventListener("blur", () => {
    window.setTimeout(() => {
      if (!inputEl.value.trim() && document.activeElement !== inputEl && document.activeElement !== sendBtn) {
        composerPillEl.classList.remove("is-expanded");
      }
    }, 120);
  });
  inputEl.addEventListener("input", () => {
    renderComposer();
  });
  inputEl.addEventListener("keydown", (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key === "Enter") {
      ev.preventDefault();
      void handlePostTopLevel();
    }
  });
  sendBtn.addEventListener("click", () => {
    void handlePostTopLevel();
  });
  loginBtn.addEventListener("click", () => {
    cb.onOpenLogin(activePlatform);
  });

  // 评论配图放大灯箱交互（滚轮锚点缩放 / 双击 100%↔220% / 放大后拖拽平移 / 点遮罩关闭）
  lbCloseEl.addEventListener("click", (ev) => {
    ev.stopPropagation();
    closeLightbox();
  });
  lightboxEl.addEventListener("click", (ev) => {
    if (lbDragMoved) {
      lbDragMoved = false;
      return;
    }
    const target = ev.target as HTMLElement;
    if (target.closest("#cd-lb-bar") || target.closest("#cd-lb-img")) return;
    closeLightbox();
  });
  lbImgEl.addEventListener("dblclick", (ev) => {
    ev.stopPropagation();
    setLightboxScale(lbScale > 1.15 ? 1 : 2.2, ev.clientX, ev.clientY);
  });
  lbImgEl.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || lbScale <= 1.02) return;
    ev.preventDefault();
    ev.stopPropagation();
    lbDragging = true;
    lbDragMoved = false;
    lbDragStartX = ev.clientX;
    lbDragStartY = ev.clientY;
    lbDragOriginX = lbTx;
    lbDragOriginY = lbTy;
    lbStageEl.classList.add("is-dragging");
    try {
      lbImgEl.setPointerCapture(ev.pointerId);
    } catch {
      /* ignore */
    }
  });
  lbImgEl.addEventListener("pointermove", (ev) => {
    if (!lbDragging) return;
    const dx = ev.clientX - lbDragStartX;
    const dy = ev.clientY - lbDragStartY;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) lbDragMoved = true;
    lbTx = lbDragOriginX + dx;
    lbTy = lbDragOriginY + dy;
    applyLightboxTransform();
  });
  const endLbDrag = (ev: PointerEvent) => {
    if (!lbDragging) return;
    lbDragging = false;
    lbStageEl.classList.remove("is-dragging");
    try {
      lbImgEl.releasePointerCapture(ev.pointerId);
    } catch {
      /* ignore */
    }
    if (lbDragMoved) {
      window.setTimeout(() => {
        lbDragMoved = false;
      }, 40);
    }
  };
  lbImgEl.addEventListener("pointerup", endLbDrag);
  lbImgEl.addEventListener("pointercancel", endLbDrag);
  lightboxEl.addEventListener(
    "wheel",
    (ev) => {
      if (!isLightboxOpen) return;
      ev.preventDefault();
      ev.stopPropagation();
      const factor =
        Math.abs(ev.deltaY) < 24
          ? Math.exp(-ev.deltaY * 0.0055)
          : ev.deltaY < 0
            ? 1.16
            : 1 / 1.16;
      setLightboxScale(lbScale * factor, ev.clientX, ev.clientY);
    },
    { passive: false },
  );
  lbBarEl.addEventListener("click", (ev) => {
    ev.stopPropagation();
    const target = ev.target as HTMLElement;
    const zoomBtn = target.closest<HTMLButtonElement>("[data-lb-zoom]");
    if (zoomBtn) {
      const action = zoomBtn.dataset.lbZoom;
      if (action === "out") setLightboxScale(lbScale / 1.25);
      else if (action === "in") setLightboxScale(lbScale * 1.25);
      else if (action === "reset") setLightboxScale(1);
      return;
    }
    const stepBtn = target.closest<HTMLButtonElement>("[data-lb-step]");
    if (stepBtn) {
      stepLightbox(Number(stepBtn.dataset.lbStep || 0));
    }
  });

  // 键盘控制：Escape 分层关闭 + 灯箱切图缩放 + ←/→ 阻尼横向浏览
  const onKeydown = (ev: KeyboardEvent) => {
    if (!isOpen) return;
    if (ev.key === "Escape") {
      if (document.querySelector(".track-ctx-menu")) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (isLightboxOpen) closeLightbox();
      else if (focusedCommentId) closeFocusedComment();
      else controller.close();
      return;
    }
    if (isLightboxOpen) {
      if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") {
        ev.preventDefault();
        ev.stopPropagation();
        stepLightbox(ev.key === "ArrowRight" ? 1 : -1);
      } else if (ev.key === "+" || ev.key === "=") {
        ev.preventDefault();
        ev.stopPropagation();
        setLightboxScale(lbScale * 1.25);
      } else if (ev.key === "-" || ev.key === "_") {
        ev.preventDefault();
        ev.stopPropagation();
        setLightboxScale(lbScale / 1.25);
      } else if (ev.key === "0") {
        ev.preventDefault();
        ev.stopPropagation();
        setLightboxScale(1);
      }
      return;
    }
    if ((ev.key === "ArrowLeft" || ev.key === "ArrowRight") && viewMode === "gallery" && !focusedCommentId) {
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === "TEXTAREA" || target.tagName === "INPUT" || target.isContentEditable)) return;
      ev.preventDefault();
      ev.stopPropagation();
      scrollToSmooth(scrollTarget + (ev.key === "ArrowRight" ? 360 : -360));
    }
  };
  window.addEventListener("keydown", onKeydown, true);

  const controller: CommentDrawerController = {
    get isOpen() {
      return isOpen;
    },
    get currentTrackId() {
      return sourceTrack?.id ?? null;
    },
    openForTrack(track: Track) {
      const sameTrack = sourceTrack?.id === track.id && !isCrossReadOnly;
      sourceTrack = track;
      if (!sameTrack) {
        activeTrack = track;
        activePlatform = platformOfTrackId(track.id);
        isCrossReadOnly = false;
        sortMode = "hot";
      }
      if (!isOpen) {
        isOpen = true;
        root.classList.add("open");
        root.setAttribute("aria-hidden", "false");
        document.body.classList.add("comments-gallery-open");
        cb.onStateChange?.(true);
      }
      if (!sameTrack || !comments.length) {
        void loadPage(true);
      } else {
        renderHeader();
        renderComposer();
        requestAnimationFrame(() => updateScrubThumb(scrollCurrent));
      }
    },
    toggleForTrack(track: Track | null) {
      if (!track) {
        cb.onNotify("请先选择一首歌曲");
        return;
      }
      if (isOpen && sourceTrack?.id === track.id) {
        controller.close();
      } else {
        controller.openForTrack(track);
      }
    },
    syncTrackIfOpen(track: Track | null) {
      if (!isOpen || !track || sourceTrack?.id === track.id) return;
      root.classList.add("is-swapping");
      window.setTimeout(() => {
        if (!isOpen) return;
        controller.openForTrack(track);
        requestAnimationFrame(() => root.classList.remove("is-swapping"));
      }, 130);
    },
    refreshAuthState() {
      invalidateCommentActorCache();
      syncActorProfile(activePlatform, true);
      if (!isOpen) return;
      renderComposer();
      if (focusedCommentId) renderFocusModal();
    },
    close() {
      if (!isOpen) return;
      stopScrollLoop();
      closeLightbox(true);
      closeFocusedComment();
      isOpen = false;
      root.classList.remove("open", "is-swapping");
      root.setAttribute("aria-hidden", "true");
      document.body.classList.remove("comments-gallery-open");
      cb.onStateChange?.(false);
    },
    dispose() {
      stopScrollLoop();
      disposeMediaFallback();
      window.removeEventListener("keydown", onKeydown, true);
      window.removeEventListener("resize", onResize);
      document.body.classList.remove("comments-gallery-open");
      root.remove();
    },
  };

  return controller;
}
