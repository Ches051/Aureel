import "./artist-view.css";
import type { Track } from "./player";
import {
  fetchAlbumSongs,
  fetchArtistAlbumsPage,
  fetchArtistDetail,
  fetchArtistSongsPage,
  resolveArtistByName,
  type ArtistAlbumItem,
  type ArtistPlatform,
  type ArtistSummary,
} from "./artist-service";

export interface ArtistViewDeps {
  playTrack: (track: Track, queue?: Track[]) => void | Promise<void>;
  playNext: (track: Track) => void;
  toggleLike: (track: Track) => void | Promise<unknown>;
  isTrackLiked: (trackId: number) => boolean;
  getPlayingTrackId: () => number | null;
  openComments: (track: Track) => void;
  shouldShowTrack: (track: Track) => boolean;
  effectiveTrackFee: (track: Track) => number | undefined;
  vipBadgeHtml: (fee: number | undefined, trackId: number) => string;
  getActivePlatform: () => ArtistPlatform;
  onReturnToSearch: (query: string) => void;
  onNotify: (msg: string) => void;
  onOpenStateChange?: (open: boolean) => void;
  extractAvatarAccent?: (url: string) => Promise<[number, number, number] | null>;
}

export interface ArtistViewController {
  readonly isOpen: boolean;
  open: (artist: ArtistSummary, opts?: { returnToSearchQuery?: string }) => void;
  openByName: (
    artistName: string,
    opts?: { platform?: ArtistPlatform; returnToSearchQuery?: string },
  ) => Promise<void>;
  close: (opts?: { silent?: boolean }) => void;
  refreshPlayingState: () => void;
  handleEscape: () => boolean;
}

const PLAT_META: Record<ArtistPlatform, { label: string; color: string }> = {
  netease: { label: "网易云", color: "#e64a45" },
  kugou: { label: "酷狗", color: "#2d8cf0" },
  qq: { label: "QQ 音乐", color: "#19b978" },
  spotify: { label: "Spotify", color: "#1db954" },
  local: { label: "本地曲库", color: "#b68854" },
};

const ICON_PLAY =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5L8 5.5z"/></svg>';
const ICON_NEXT =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
const ICON_LIKE =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.5s-7.5-4.7-9.2-9.2C1.6 8 3.6 5 6.8 5c1.9 0 3.5 1 5.2 2.9C13.7 6 15.3 5 17.2 5c3.2 0 5.2 3 4 6.3-1.7 4.5-9.2 9.2-9.2 9.2z"/></svg>';
const ICON_LIKE_ON =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 20.5s-7.5-4.7-9.2-9.2C1.6 8 3.6 5 6.8 5c1.9 0 3.5 1 5.2 2.9C13.7 6 15.3 5 17.2 5c3.2 0 5.2 3 4 6.3-1.7 4.5-9.2 9.2-9.2 9.2z"/></svg>';
const ICON_COMMENT =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>';

function esc(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtDur(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return "--:--";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function dedupeTracks(list: Track[]): Track[] {
  const seen = new Set<number>();
  const out: Track[] = [];
  for (const t of list) {
    if (seen.has(t.id)) continue;
    seen.add(t.id);
    out.push(t);
  }
  return out;
}

function shuffleCopy<T>(list: T[]): T[] {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function createArtistView(deps: ArtistViewDeps): ArtistViewController {
  let root: HTMLDivElement | null = null;
  let openState = false;
  let sessionSeq = 0;

  let artist: ArtistSummary | null = null;
  let briefDesc = "";
  let fansText: string | undefined;
  let bioExpanded = false;
  let returnToSearchQuery: string | undefined;

  let tab: "songs" | "albums" = "songs";
  let order: "hot" | "time" = "hot";
  let supportsOrderSwitch = false;
  let filterText = "";

  let songs: Track[] = [];
  let songsTotal = 0;
  let songsPage = 0;
  let songsHasMore = false;
  let songsLoading = false;

  let albums: ArtistAlbumItem[] = [];
  let albumsTotal = 0;
  let albumsPage = 0;
  let albumsHasMore = false;
  let albumsLoading = false;
  let albumsLoadedOnce = false;

  let activeAlbum: ArtistAlbumItem | null = null;
  let albumTracks: Track[] = [];
  let albumLoading = false;
  let savedArtistScrollTop = 0;

  let resolvingName = "";
  let notFoundName = "";

  function ensureRoot(): HTMLDivElement {
    if (root) return root;
    const el = document.createElement("div");
    el.id = "artist-view-root";
    el.className = "av-backdrop";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-label", "歌手主页");
    el.innerHTML = `<section class="av-sheet"><div class="av-ambient" aria-hidden="true"></div><div class="av-topbar" data-av-topbar></div><div class="av-hero" data-av-hero></div><div class="av-toolbar" data-av-toolbar></div><div class="av-body" data-av-body></div></section>`;
    document.body.appendChild(el);

    el.addEventListener("click", (e) => {
      if (e.target === el) {
        close();
        return;
      }
      const target = e.target as HTMLElement | null;
      if (!target) return;

      const closeBtn = target.closest<HTMLElement>("[data-av-close]");
      if (closeBtn) {
        close();
        return;
      }

      const backSearchBtn = target.closest<HTMLElement>("[data-av-back-search]");
      if (backSearchBtn) {
        const q = returnToSearchQuery || "";
        close({ silent: true });
        deps.onReturnToSearch(q);
        return;
      }

      const backArtistBtn = target.closest<HTMLElement>("[data-av-back-artist]");
      if (backArtistBtn) {
        exitAlbumView();
        return;
      }

      const searchFallbackBtn = target.closest<HTMLElement>("[data-av-search-fallback]");
      if (searchFallbackBtn) {
        const q = searchFallbackBtn.dataset.avSearchFallback || notFoundName || "";
        close({ silent: true });
        deps.onReturnToSearch(q);
        return;
      }

      const bioBtn = target.closest<HTMLElement>("[data-av-bio-toggle]");
      if (bioBtn) {
        bioExpanded = !bioExpanded;
        renderHero();
        return;
      }

      const playAllBtn = target.closest<HTMLElement>("[data-av-play-all]");
      if (playAllBtn) {
        const visible = getCurrentVisibleTracks();
        if (visible.length) {
          void deps.playTrack(visible[0], visible);
          renderBody();
        }
        return;
      }

      const shuffleBtn = target.closest<HTMLElement>("[data-av-shuffle]");
      if (shuffleBtn) {
        const visible = getCurrentVisibleTracks();
        if (visible.length) {
          const sh = shuffleCopy(visible);
          void deps.playTrack(sh[0], sh);
          renderBody();
        }
        return;
      }

      const clearFilterBtn = target.closest<HTMLElement>("[data-av-clear-filter]");
      if (clearFilterBtn) {
        filterText = "";
        const input = root?.querySelector<HTMLInputElement>("[data-av-filter-input]");
        if (input) input.value = "";
        renderHeroFilterClear();
        renderBody();
        return;
      }

      const tabBtn = target.closest<HTMLElement>("[data-av-tab]");
      if (tabBtn) {
        const nextTab = tabBtn.dataset.avTab === "albums" ? "albums" : "songs";
        if (nextTab !== tab) {
          tab = nextTab;
          renderToolbar();
          renderHero();
          renderBody();
          if (tab === "albums" && !albumsLoadedOnce && !albumsLoading) {
            void loadAlbumsPage(1);
          }
        }
        return;
      }

      const orderBtn = target.closest<HTMLElement>("[data-av-order]");
      if (orderBtn) {
        const nextOrder = orderBtn.dataset.avOrder === "time" ? "time" : "hot";
        if (nextOrder !== order) {
          order = nextOrder;
          songs = [];
          songsPage = 0;
          songsHasMore = false;
          renderToolbar();
          void loadSongsPage(1);
        }
        return;
      }

      const loadMoreBtn = target.closest<HTMLElement>("[data-av-load-more]");
      if (loadMoreBtn) {
        if (tab === "songs" && !activeAlbum && songsHasMore && !songsLoading) {
          void loadSongsPage(songsPage + 1);
        } else if (tab === "albums" && !activeAlbum && albumsHasMore && !albumsLoading) {
          void loadAlbumsPage(albumsPage + 1);
        }
        return;
      }

      const albumCard = target.closest<HTMLElement>("[data-av-album-idx]");
      if (albumCard) {
        const idx = Number(albumCard.dataset.avAlbumIdx);
        const item = albums[idx];
        if (item) void enterAlbumView(item);
        return;
      }

      const actBtn = target.closest<HTMLElement>("[data-av-track-action]");
      if (actBtn) {
        e.stopPropagation();
        const action = actBtn.dataset.avTrackAction;
        const tid = Number(actBtn.dataset.avTrackId);
        const visible = getCurrentVisibleTracks();
        const track = visible.find((t) => t.id === tid);
        if (!track) return;
        if (action === "play") {
          void deps.playTrack(track, visible);
          renderBody();
        } else if (action === "next") {
          deps.playNext(track);
        } else if (action === "like") {
          void Promise.resolve(deps.toggleLike(track)).then(() => refreshPlayingState());
        } else if (action === "comment") {
          deps.openComments(track);
        }
        return;
      }

      const trackRow = target.closest<HTMLElement>("[data-av-track-row]");
      if (trackRow) {
        const tid = Number(trackRow.dataset.avTrackRow);
        const visible = getCurrentVisibleTracks();
        const track = visible.find((t) => t.id === tid);
        if (track) {
          void deps.playTrack(track, visible);
          renderBody();
        }
      }
    });

    el.addEventListener("input", (e) => {
      const target = e.target as HTMLInputElement | null;
      if (target?.matches("[data-av-filter-input]")) {
        filterText = target.value;
        renderHeroFilterClear();
        renderBody();
      }
    });

    const bodyEl = el.querySelector<HTMLElement>("[data-av-body]");
    bodyEl?.addEventListener(
      "scroll",
      () => {
        if (!bodyEl || activeAlbum) return;
        const remain = bodyEl.scrollHeight - bodyEl.scrollTop - bodyEl.clientHeight;
        if (remain > 180) return;
        if (tab === "songs" && songsHasMore && !songsLoading && !filterText.trim()) {
          void loadSongsPage(songsPage + 1);
        } else if (tab === "albums" && albumsHasMore && !albumsLoading) {
          void loadAlbumsPage(albumsPage + 1);
        }
      },
      { passive: true },
    );

    root = el;
    return el;
  }

  function applyAmbientFromUrl(url?: string) {
    const el = ensureRoot();
    if (!url || !deps.extractAvatarAccent) {
      el.style.removeProperty("--av-glow-rgb");
      return;
    }
    const seq = sessionSeq;
    void deps
      .extractAvatarAccent(url)
      .then((rgb) => {
        if (seq !== sessionSeq || !rgb || !root) return;
        root.style.setProperty("--av-glow-rgb", `${rgb[0]}, ${rgb[1]}, ${rgb[2]}`);
      })
      .catch(() => {
        /* 保持默认柔和微光 */
      });
  }

  function getCurrentVisibleTracks(): Track[] {
    const raw = activeAlbum ? albumTracks : songs;
    const allowed = raw.filter((t) => deps.shouldShowTrack(t));
    const q = filterText.trim().toLowerCase();
    if (!q) return allowed;
    return allowed.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q),
    );
  }

  function renderHeroFilterClear() {
    const btn = root?.querySelector<HTMLElement>("[data-av-clear-filter]");
    if (btn) btn.hidden = !filterText.trim();
  }

  function renderTopbar() {
    const host = root?.querySelector<HTMLElement>("[data-av-topbar]");
    if (!host) return;
    const plat: ArtistPlatform = activeAlbum?.platform || artist?.platform || deps.getActivePlatform();
    const meta = PLAT_META[plat] || PLAT_META.netease;
    let navHtml = "";
    if (activeAlbum) {
      navHtml = `<button type="button" class="av-nav-btn" data-av-back-artist>← 返回歌手</button>`;
    } else if (returnToSearchQuery !== undefined) {
      navHtml = `<button type="button" class="av-nav-btn" data-av-back-search>← 返回搜索</button>`;
    }
    host.innerHTML =
      `<div class="av-topbar-left">` +
      navHtml +
      `<span class="av-plat-pill" style="--plat-accent:${meta.color}"><i aria-hidden="true"></i>${esc(meta.label)}</span>` +
      `</div>` +
      `<button type="button" class="av-close-btn" data-av-close aria-label="关闭歌手主页" title="关闭 (ESC)">×</button>`;
  }

  function renderHero() {
    const host = root?.querySelector<HTMLElement>("[data-av-hero]");
    if (!host) return;

    if (resolvingName) {
      host.innerHTML =
        `<div class="av-avatar-wrap"><span class="av-avatar-fallback">${esc(resolvingName.slice(0, 1).toUpperCase())}</span></div>` +
        `<div class="av-hero-info">` +
        `<div class="av-title-row"><h2 class="av-name">${esc(resolvingName)}</h2></div>` +
        `<div class="av-stats">正在定位歌手主页与全部作品…</div>` +
        `</div>`;
      return;
    }

    if (notFoundName || !artist) {
      host.innerHTML =
        `<div class="av-avatar-wrap"><span class="av-avatar-fallback">♪</span></div>` +
        `<div class="av-hero-info">` +
        `<div class="av-title-row"><h2 class="av-name">${esc(notFoundName || "未找到歌手")}</h2></div>` +
        `<div class="av-stats">当前音源暂未匹配到该歌手档案</div>` +
        `</div>`;
      return;
    }

    if (activeAlbum) {
      const cover = activeAlbum.cover || artist.avatar;
      const statsParts = [
        activeAlbum.artistName || artist.name,
        activeAlbum.publishTime ? `发行于 ${activeAlbum.publishTime}` : "",
        albumTracks.length ? `${albumTracks.length} 首曲目` : activeAlbum.trackCount ? `${activeAlbum.trackCount} 首曲目` : "",
      ].filter(Boolean);
      const visibleCount = getCurrentVisibleTracks().length;
      host.innerHTML =
        `<div class="av-avatar-wrap is-album">` +
        (cover
          ? `<img src="${esc(cover)}" alt="" decoding="async" />`
          : `<span class="av-avatar-fallback">◉</span>`) +
        `</div>` +
        `<div class="av-hero-info">` +
        `<div class="av-title-row"><h2 class="av-name" title="${esc(activeAlbum.name)}">${esc(activeAlbum.name)}</h2></div>` +
        `<div class="av-stats">${statsParts.map((p) => `<span>${esc(p)}</span>`).join('<span class="av-dot">·</span>')}</div>` +
        `<div class="av-actions">` +
        `<button type="button" class="av-btn primary" data-av-play-all${visibleCount ? "" : " disabled"}>▶ 播放整张专辑</button>` +
        `<button type="button" class="av-btn ghost" data-av-shuffle${visibleCount ? "" : " disabled"}>⇄ 随机播放</button>` +
        `<label class="av-filter-box"><span class="av-filter-ic" aria-hidden="true">⌕</span><input type="text" data-av-filter-input value="${esc(filterText)}" placeholder="筛选专辑内曲目…" aria-label="筛选专辑内曲目" /><button type="button" class="av-filter-clear" data-av-clear-filter${filterText.trim() ? "" : " hidden"} aria-label="清空筛选">×</button></label>` +
        `</div>` +
        `</div>`;
      return;
    }

    const totalSongsNum = Math.max(songsTotal, artist.musicCount || 0, songs.length);
    const totalAlbumsNum = Math.max(albumsTotal, artist.albumCount || 0, albums.length);
    const statsParts = [
      totalSongsNum > 0 ? `${totalSongsNum} 首歌曲` : "",
      totalAlbumsNum > 0 ? `${totalAlbumsNum} 张专辑` : "",
      fansText ? (fansText.includes("月听众") ? fansText : `${fansText} 粉丝`) : "",
    ].filter(Boolean);
    const bioClean = briefDesc.replace(/\s+/g, " ").trim();
    const visibleSongsCount = getCurrentVisibleTracks().length;
    const showFilter = tab === "songs";

    host.innerHTML =
      `<div class="av-avatar-wrap">` +
      (artist.avatar
        ? `<img src="${esc(artist.avatar)}" alt="" decoding="async" />`
        : `<span class="av-avatar-fallback">${esc(artist.name.slice(0, 1).toUpperCase())}</span>`) +
      `</div>` +
      `<div class="av-hero-info">` +
      `<div class="av-title-row">` +
      `<h2 class="av-name" title="${esc(artist.name)}">${esc(artist.name)}</h2>` +
      (artist.alias ? `<span class="av-alias" title="${esc(artist.alias)}">${esc(artist.alias)}</span>` : "") +
      `</div>` +
      (statsParts.length
        ? `<div class="av-stats">${statsParts.map((p) => `<span>${esc(p)}</span>`).join('<span class="av-dot">·</span>')}</div>`
        : "") +
      (bioClean
        ? `<div class="av-bio-wrap${bioExpanded ? " is-expanded" : ""}"><p class="av-bio-text">${esc(bioClean)}</p>${bioClean.length > 42 ? `<button type="button" class="av-bio-toggle" data-av-bio-toggle>${bioExpanded ? "收起" : "展开"}</button>` : ""}</div>`
        : "") +
      `<div class="av-actions">` +
      `<button type="button" class="av-btn primary" data-av-play-all${visibleSongsCount ? "" : " disabled"}>▶ 播放全部</button>` +
      `<button type="button" class="av-btn ghost" data-av-shuffle${visibleSongsCount ? "" : " disabled"}>⇄ 随机播放</button>` +
      (showFilter
        ? `<label class="av-filter-box"><span class="av-filter-ic" aria-hidden="true">⌕</span><input type="text" data-av-filter-input value="${esc(filterText)}" placeholder="筛选歌名或专辑…" aria-label="筛选已加载歌曲" /><button type="button" class="av-filter-clear" data-av-clear-filter${filterText.trim() ? "" : " hidden"} aria-label="清空筛选">×</button></label>`
        : "") +
      `</div>` +
      `</div>`;
  }

  function syncTabThumb() {
    const tabsEl = root?.querySelector<HTMLElement>(".av-tabs");
    const thumb = tabsEl?.querySelector<HTMLElement>(".av-tab-thumb");
    const activeBtn = tabsEl?.querySelector<HTMLElement>(".av-tab-btn.active");
    if (!tabsEl || !thumb || !activeBtn) return;
    thumb.style.width = `${activeBtn.offsetWidth}px`;
    thumb.style.transform = `translateX(${activeBtn.offsetLeft - 3}px)`;
  }

  function renderToolbar() {
    const host = root?.querySelector<HTMLElement>("[data-av-toolbar]");
    if (!host) return;
    if (resolvingName || notFoundName || !artist) {
      host.hidden = true;
      host.innerHTML = "";
      return;
    }
    host.hidden = false;
    if (activeAlbum) {
      const visible = getCurrentVisibleTracks();
      host.innerHTML =
        `<span class="av-toolbar-meta">专辑曲目列表 · 共 ${visible.length} 首</span>` +
        `<span class="av-toolbar-meta">${activeAlbum.publishTime ? esc(activeAlbum.publishTime) : ""}</span>`;
      return;
    }

    const orderHtml =
      tab === "songs" && supportsOrderSwitch
        ? `<div class="av-order-group" role="group" aria-label="排序方式">` +
          `<button type="button" class="av-order-btn${order === "hot" ? " active" : ""}" data-av-order="hot">热门</button>` +
          `<button type="button" class="av-order-btn${order === "time" ? " active" : ""}" data-av-order="time">最新</button>` +
          `</div>`
        : `<span class="av-toolbar-meta">${tab === "songs" ? (songs.length ? `已载入 ${songs.length} 首` : "") : albums.length ? `已载入 ${albums.length} 张` : ""}</span>`;

    host.innerHTML =
      `<div class="av-tabs" role="tablist">` +
      `<span class="av-tab-thumb" aria-hidden="true"></span>` +
      `<button type="button" class="av-tab-btn${tab === "songs" ? " active" : ""}" data-av-tab="songs" role="tab" aria-selected="${tab === "songs"}">全部歌曲</button>` +
      `<button type="button" class="av-tab-btn${tab === "albums" ? " active" : ""}" data-av-tab="albums" role="tab" aria-selected="${tab === "albums"}">专辑</button>` +
      `</div>` +
      orderHtml;

    requestAnimationFrame(syncTabThumb);
  }

  function renderTrackRowsHtml(list: Track[]): string {
    const playingId = deps.getPlayingTrackId();
    return list
      .map((t, i) => {
        const isPlaying = playingId === t.id;
        const liked = deps.isTrackLiked(t.id);
        const fee = deps.effectiveTrackFee(t);
        const badge = deps.vipBadgeHtml(fee, t.id);
        const sub = [t.artist, t.album].filter(Boolean).join(" · ");
        return (
          `<div class="av-track-row${isPlaying ? " is-playing" : ""}" data-av-track-row="${t.id}">` +
          `<span class="av-track-idx">${isPlaying ? "♪" : i + 1}</span>` +
          (t.cover
            ? `<img class="av-track-cover" src="${esc(t.cover)}" alt="" loading="lazy" decoding="async" />`
            : `<span class="av-track-cover is-empty">♪</span>`) +
          `<div class="av-track-meta">` +
          `<div class="av-track-title-line"><span class="av-track-title" title="${esc(t.name)}">${esc(t.name)}</span>${badge}</div>` +
          `<div class="av-track-sub" title="${esc(sub)}">${esc(sub || artist?.name || "")}</div>` +
          `</div>` +
          `<span class="av-track-time">${fmtDur(t.duration)}</span>` +
          `<div class="av-track-actions">` +
          `<button type="button" class="av-act-btn" data-av-track-action="play" data-av-track-id="${t.id}" title="立即播放" aria-label="立即播放">${ICON_PLAY}</button>` +
          `<button type="button" class="av-act-btn" data-av-track-action="next" data-av-track-id="${t.id}" title="下一首播放" aria-label="下一首播放">${ICON_NEXT}</button>` +
          `<button type="button" class="av-act-btn${liked ? " on" : ""}" data-av-track-action="like" data-av-track-id="${t.id}" title="${liked ? "取消喜欢" : "加入我喜欢"}" aria-label="${liked ? "取消喜欢" : "加入我喜欢"}">${liked ? ICON_LIKE_ON : ICON_LIKE}</button>` +
          `<button type="button" class="av-act-btn" data-av-track-action="comment" data-av-track-id="${t.id}" title="查看乐评" aria-label="查看乐评">${ICON_COMMENT}</button>` +
          `</div>` +
          `</div>`
        );
      })
      .join("");
  }

  function renderBody() {
    const host = root?.querySelector<HTMLElement>("[data-av-body]");
    if (!host) return;

    if (resolvingName) {
      host.innerHTML = Array.from({ length: 6 }, () => `<div class="av-skel-row"></div>`).join("");
      return;
    }

    if (notFoundName || !artist) {
      host.innerHTML =
        `<div class="av-empty">` +
        `<strong>未找到「${esc(notFoundName)}」的歌手主页</strong>` +
        `<p>当前音源暂无匹配的独立歌手档案，可以尝试直接搜索相关歌曲。</p>` +
        `<button type="button" class="av-load-more-btn" data-av-search-fallback="${esc(notFoundName)}">在搜索中查找「${esc(notFoundName)}」</button>` +
        `</div>`;
      return;
    }

    if (activeAlbum) {
      if (albumLoading && !albumTracks.length) {
        host.innerHTML = Array.from({ length: 6 }, () => `<div class="av-skel-row"></div>`).join("");
        return;
      }
      const visible = getCurrentVisibleTracks();
      if (!visible.length) {
        host.innerHTML =
          `<div class="av-empty">` +
          `<strong>${filterText.trim() ? "没有匹配的专辑曲目" : "暂无可展示曲目"}</strong>` +
          `<p>${filterText.trim() ? "试试清空右侧筛选关键词" : "该专辑可能暂未收录曲目或已被 VIP 过滤设置隐藏"}</p>` +
          `</div>`;
        return;
      }
      host.innerHTML = `<div class="av-track-list">${renderTrackRowsHtml(visible)}</div>`;
      return;
    }

    if (tab === "albums") {
      if (albumsLoading && !albums.length) {
        host.innerHTML = Array.from({ length: 5 }, () => `<div class="av-skel-row"></div>`).join("");
        return;
      }
      if (!albums.length) {
        host.innerHTML = `<div class="av-empty"><strong>暂无专辑记录</strong><p>当前音源暂未返回该歌手的发行专辑。</p></div>`;
        return;
      }
      const gridHtml = albums
        .map((alb, idx) => {
          const metaParts = [alb.publishTime ? alb.publishTime.slice(0, 4) : "", alb.trackCount ? `${alb.trackCount} 首` : ""].filter(Boolean);
          return (
            `<button type="button" class="av-album-card" data-av-album-idx="${idx}">` +
            `<div class="av-album-cover-wrap">` +
            (alb.cover
              ? `<img src="${esc(alb.cover)}" alt="" loading="lazy" decoding="async" />`
              : `<span class="av-album-cover-empty">◉</span>`) +
            `<span class="av-album-hover-badge" aria-hidden="true">▶</span>` +
            `</div>` +
            `<div class="av-album-name" title="${esc(alb.name)}">${esc(alb.name)}</div>` +
            `<div class="av-album-sub">${esc(metaParts.join(" · ") || "查看曲目")}</div>` +
            `</button>`
          );
        })
        .join("");

      const footHtml = albumsHasMore
        ? `<div class="av-load-more-wrap"><button type="button" class="av-load-more-btn" data-av-load-more${albumsLoading ? " disabled" : ""}>${albumsLoading ? "正在加载更多专辑…" : `加载更多专辑（已载入 ${albums.length}${albumsTotal > albums.length ? ` / 共 ${albumsTotal} 张` : " 张"}）`}</button></div>`
        : `<div class="av-load-more-wrap"><span class="av-end-note">已展示全部 ${albums.length} 张专辑</span></div>`;

      host.innerHTML = `<div class="av-album-grid">${gridHtml}</div>${footHtml}`;
      return;
    }

    // tab === "songs"
    if (songsLoading && !songs.length) {
      host.innerHTML = Array.from({ length: 7 }, () => `<div class="av-skel-row"></div>`).join("");
      return;
    }
    const visible = getCurrentVisibleTracks();
    const vipHiddenCount = songs.length - songs.filter((t) => deps.shouldShowTrack(t)).length;
    if (!visible.length) {
      host.innerHTML =
        `<div class="av-empty">` +
        `<strong>${filterText.trim() ? "当前已加载歌曲中无匹配项" : songs.length && vipHiddenCount === songs.length ? "当前页全为 VIP / 付费歌曲" : "暂无歌曲记录"}</strong>` +
        `<p>${filterText.trim() ? "可清空筛选，或先加载更多歌曲后再筛选" : vipHiddenCount > 0 ? `已按设置隐藏 ${vipHiddenCount} 首 VIP 曲目` : "当前音源暂未返回该歌手的单曲列表"}</p>` +
        (songsHasMore && !songsLoading
          ? `<button type="button" class="av-load-more-btn" data-av-load-more>继续加载下一页</button>`
          : "") +
        `</div>`;
      return;
    }

    const totalHint = songsTotal > songs.length ? ` / 共 ${songsTotal} 首` : " 首";
    const footHtml = filterText.trim()
      ? `<div class="av-load-more-wrap"><span class="av-end-note">筛选命中 ${visible.length} 首（基于已载入的 ${songs.length} 首）</span></div>`
      : songsHasMore
        ? `<div class="av-load-more-wrap">` +
          `<button type="button" class="av-load-more-btn" data-av-load-more${songsLoading ? " disabled" : ""}>${songsLoading ? "正在加载更多作品…" : `加载更多（已载入 ${songs.length}${totalHint}）`}</button>` +
          (vipHiddenCount > 0 ? `<span class="av-end-note">已按设置隐藏 ${vipHiddenCount} 首 VIP 曲目</span>` : "") +
          `</div>`
        : `<div class="av-load-more-wrap"><span class="av-end-note">已展示全部 ${visible.length} 首作品${vipHiddenCount > 0 ? `（另有 ${vipHiddenCount} 首 VIP 已隐藏）` : ""}</span></div>`;

    host.innerHTML = `<div class="av-track-list">${renderTrackRowsHtml(visible)}</div>${footHtml}`;
  }

  async function loadSongsPage(page: number) {
    if (!artist) return;
    const seq = sessionSeq;
    const reqOrder = order;
    songsLoading = true;
    renderBody();
    const res = await fetchArtistSongsPage(artist, { order: reqOrder, page });
    if (seq !== sessionSeq || order !== reqOrder) return;
    songsLoading = false;
    supportsOrderSwitch = res.supportsOrderSwitch;
    songsPage = page;
    songs = page === 1 ? dedupeTracks(res.items) : dedupeTracks([...songs, ...res.items]);
    songsTotal = Math.max(res.total || 0, songs.length);
    songsHasMore = res.hasMore && res.items.length > 0;
    renderHero();
    renderToolbar();
    renderBody();
  }

  async function loadAlbumsPage(page: number) {
    if (!artist) return;
    const seq = sessionSeq;
    albumsLoading = true;
    renderBody();
    const res = await fetchArtistAlbumsPage(artist, { page });
    if (seq !== sessionSeq) return;
    albumsLoading = false;
    albumsLoadedOnce = true;
    albumsPage = page;
    const seen = new Set(page === 1 ? [] : albums.map((a) => a.id));
    const merged = page === 1 ? [] : [...albums];
    for (const item of res.items) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        merged.push(item);
      }
    }
    albums = merged;
    albumsTotal = Math.max(res.total || 0, albums.length);
    albumsHasMore = res.hasMore && res.items.length > 0;
    renderHero();
    renderToolbar();
    renderBody();
  }

  async function enterAlbumView(item: ArtistAlbumItem) {
    const bodyEl = root?.querySelector<HTMLElement>("[data-av-body]");
    savedArtistScrollTop = bodyEl?.scrollTop || 0;
    activeAlbum = item;
    albumTracks = [];
    albumLoading = true;
    filterText = "";
    const seq = sessionSeq;
    renderTopbar();
    renderHero();
    renderToolbar();
    renderBody();
    applyAmbientFromUrl(item.cover || artist?.avatar);

    const res = await fetchAlbumSongs(item);
    if (seq !== sessionSeq || activeAlbum?.id !== item.id) return;
    activeAlbum = res.album;
    albumTracks = res.tracks;
    albumLoading = false;
    renderHero();
    renderToolbar();
    renderBody();
    if (bodyEl) bodyEl.scrollTop = 0;
  }

  function exitAlbumView() {
    if (!activeAlbum) return;
    activeAlbum = null;
    albumTracks = [];
    albumLoading = false;
    filterText = "";
    renderTopbar();
    renderHero();
    renderToolbar();
    renderBody();
    applyAmbientFromUrl(artist?.avatar);
    const bodyEl = root?.querySelector<HTMLElement>("[data-av-body]");
    if (bodyEl) {
      requestAnimationFrame(() => {
        bodyEl.scrollTop = savedArtistScrollTop;
      });
    }
  }

  function resetStateForOpen(opts?: { returnToSearchQuery?: string }) {
    sessionSeq += 1;
    briefDesc = "";
    fansText = undefined;
    bioExpanded = false;
    returnToSearchQuery = opts?.returnToSearchQuery;
    tab = "songs";
    order = "hot";
    supportsOrderSwitch = false;
    filterText = "";
    songs = [];
    songsTotal = 0;
    songsPage = 0;
    songsHasMore = false;
    songsLoading = false;
    albums = [];
    albumsTotal = 0;
    albumsPage = 0;
    albumsHasMore = false;
    albumsLoading = false;
    albumsLoadedOnce = false;
    activeAlbum = null;
    albumTracks = [];
    albumLoading = false;
    savedArtistScrollTop = 0;
    resolvingName = "";
    notFoundName = "";
  }

  function showOverlay() {
    const el = ensureRoot();
    const wasOpen = openState;
    openState = true;
    el.classList.add("open");
    if (!wasOpen) deps.onOpenStateChange?.(true);
  }

  function open(targetArtist: ArtistSummary, opts?: { returnToSearchQuery?: string }) {
    resetStateForOpen(opts);
    artist = { ...targetArtist };
    briefDesc = targetArtist.briefDesc || "";
    fansText = targetArtist.fansText;
    supportsOrderSwitch = targetArtist.platform === "netease" || targetArtist.platform === "kugou";
    const seq = sessionSeq;

    showOverlay();
    renderTopbar();
    renderHero();
    renderToolbar();
    renderBody();
    applyAmbientFromUrl(targetArtist.avatar);
    const bodyEl = root?.querySelector<HTMLElement>("[data-av-body]");
    if (bodyEl) bodyEl.scrollTop = 0;

    void fetchArtistDetail(targetArtist).then((detail) => {
      if (seq !== sessionSeq) return;
      artist = { ...artist, ...detail.artist };
      briefDesc = detail.briefDesc || briefDesc;
      fansText = detail.fansText || fansText;
      renderHero();
      if (detail.artist.avatar && detail.artist.avatar !== targetArtist.avatar) {
        applyAmbientFromUrl(detail.artist.avatar);
      }
    });

    void loadSongsPage(1);
  }

  async function openByName(
    artistName: string,
    opts?: { platform?: ArtistPlatform; returnToSearchQuery?: string },
  ) {
    const clean = artistName.trim();
    if (!clean) return;
    const plat = opts?.platform || deps.getActivePlatform();
    resetStateForOpen(opts);
    artist = null;
    resolvingName = clean;
    const seq = sessionSeq;

    showOverlay();
    renderTopbar();
    renderHero();
    renderToolbar();
    renderBody();

    const found = await resolveArtistByName(clean, plat);
    if (seq !== sessionSeq) return;
    resolvingName = "";
    if (!found) {
      notFoundName = clean;
      renderTopbar();
      renderHero();
      renderToolbar();
      renderBody();
      return;
    }
    open(found, opts);
  }

  function close(opts?: { silent?: boolean }) {
    if (!openState) return;
    sessionSeq += 1;
    openState = false;
    root?.classList.remove("open");
    if (!opts?.silent) deps.onOpenStateChange?.(false);
  }

  function refreshPlayingState() {
    if (!openState || !root) return;
    const playingId = deps.getPlayingTrackId();
    root.querySelectorAll<HTMLElement>("[data-av-track-row]").forEach((row) => {
      const tid = Number(row.dataset.avTrackRow);
      const isPlaying = playingId === tid;
      row.classList.toggle("is-playing", isPlaying);
      const idxEl = row.querySelector<HTMLElement>(".av-track-idx");
      if (idxEl) {
        if (isPlaying) idxEl.textContent = "♪";
      }
      const likeBtn = row.querySelector<HTMLElement>('[data-av-track-action="like"]');
      if (likeBtn) {
        const liked = deps.isTrackLiked(tid);
        likeBtn.classList.toggle("on", liked);
        likeBtn.innerHTML = liked ? ICON_LIKE_ON : ICON_LIKE;
        likeBtn.title = liked ? "取消喜欢" : "加入我喜欢";
      }
    });
  }

  function handleEscape(): boolean {
    if (!openState) return false;
    if (activeAlbum) {
      exitAlbumView();
      return true;
    }
    close();
    return true;
  }

  return {
    get isOpen() {
      return openState;
    },
    open,
    openByName,
    close,
    refreshPlayingState,
    handleEscape,
  };
}
