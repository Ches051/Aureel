import { apiUrl, type Track } from "./player";
import {
  kgApi,
  qqApi,
  spQuery,
  spExtractId,
  spBestPic,
  spPlainHtml,
  normalizeKugouCover,
  qqAlbumCover,
  mapRawKugouSong,
  mapRawQqSong,
  mapRawSpotifyTrack,
  type MusicPlatform,
} from "./providers";
import { getLocalLibraryStateCache, localMetaToTrack } from "./local-library";

export type ArtistPlatform = MusicPlatform | "local";

export interface ArtistSummary {
  id: string;
  platform: ArtistPlatform;
  name: string;
  alias?: string;
  avatar?: string;
  musicCount?: number;
  albumCount?: number;
  briefDesc?: string;
  fansText?: string;
  spotifyUri?: string;
  qqMid?: string;
}

export interface ArtistAlbumItem {
  id: string;
  platform: ArtistPlatform;
  name: string;
  cover?: string;
  publishTime?: string;
  trackCount?: number;
  artistName?: string;
  spotifyUri?: string;
  qqMid?: string;
}

export interface ArtistDetailResult {
  artist: ArtistSummary;
  briefDesc: string;
  fansText?: string;
}

export interface ArtistSongsPage {
  items: Track[];
  total: number;
  hasMore: boolean;
  page: number;
  supportsOrderSwitch: boolean;
}

export interface ArtistAlbumsPage {
  items: ArtistAlbumItem[];
  total: number;
  hasMore: boolean;
  page: number;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const searchCache = new Map<string, { at: number; items: ArtistSummary[] }>();
const detailCache = new Map<string, { at: number; data: ArtistDetailResult }>();
const songsPageCache = new Map<string, { at: number; data: ArtistSongsPage }>();
const albumsPageCache = new Map<string, { at: number; data: ArtistAlbumsPage }>();
const albumSongsCache = new Map<string, { at: number; data: { album: ArtistAlbumItem; tracks: Track[] } }>();
const spOverviewCache = new Map<string, { at: number; data: any }>();

const NETEASE_PLACEHOLDER_PIC_RE = /5639395138885805|109951165647004069/;

function normalizeHttps(url?: string): string | undefined {
  const s = String(url || "").trim();
  if (!s) return undefined;
  return s.replace(/^http:\/\//i, "https://");
}

function sizeNeteaseImg(url?: string, px = 200): string | undefined {
  const clean = normalizeHttps(url);
  if (!clean) return undefined;
  if (/music\.126\.net/i.test(clean) && !/[?&]param=/i.test(clean)) {
    return `${clean}${clean.includes("?") ? "&" : "?"}param=${px}y${px}`;
  }
  return clean;
}

function qqSingerAvatar(mid?: string): string | undefined {
  const m = String(mid || "").trim();
  if (!m) return undefined;
  return `https://y.gtimg.cn/music/photo_new/T001R300x300M000${m}.jpg`;
}

function formatPublishDate(raw: unknown): string {
  if (raw === undefined || raw === null || raw === "") return "";
  if (typeof raw === "number" && raw > 1e10) {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }
  }
  const s = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  if (/^\d{4}$/.test(s)) return s;
  return s;
}

function formatFansCount(num?: number): string | undefined {
  const n = Number(num || 0);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  if (n >= 1e8) return `${(n / 1e8).toFixed(1)} 亿`;
  if (n >= 1e4) return `${(n / 1e4).toFixed(1)} 万`;
  return String(Math.round(n));
}

function cleanHighlightTags(text: string): string {
  return String(text || "").replace(/<\/?em>/gi, "").trim();
}

/** 拆解合作歌手字符串（支持 "A / B"、"A、B"、"A feat. B" 等，保护 "AC/DC" 等专有名词） */
export function splitArtistNames(artistText: string): string[] {
  const raw = String(artistText || "").trim();
  if (!raw) return [];
  if (/^(?:未知歌手|本地音乐|Spotify|酷狗曲库|QQ 音乐曲库)$/i.test(raw)) return [];
  // 保护像 AC/DC 这样无空格的极短大写缩写组合
  if (/^[A-Z0-9]{1,3}\/[A-Z0-9]{1,3}$/.test(raw)) return [raw];

  const primaryParts = raw
    .split(/\s*(?:\s+\/\s+|／|、|;|；|\s+feat\.?\s+|\s+ft\.?\s+)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);

  const out: string[] = [];
  for (const part of primaryParts) {
    // 处理无空格斜杠（如 "周杰伦/费玉清"），排除 AC/DC 类短全大写组合
    if (part.includes("/") && !/^[A-Z0-9]{1,3}\/[A-Z0-9]{1,3}$/.test(part)) {
      const sub = part.split("/").map((s) => s.trim()).filter(Boolean);
      for (const s of sub) out.push(s);
    } else if (/[\u4e00-\u9fff],\s*[\u4e00-\u9fff]/.test(part)) {
      const sub = part.split(",").map((s) => s.trim()).filter(Boolean);
      for (const s of sub) out.push(s);
    } else {
      out.push(part);
    }
  }
  return [...new Set(out)].filter(Boolean);
}

async function neFetchJson<T = any>(path: string, params: Record<string, string> = {}, timeoutMs = 9000): Promise<T | null> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(apiUrl(path, params), { credentials: "omit", signal: ctrl.signal });
      if (res.ok) return (await res.json()) as T;
      if (res.status !== 502 && res.status !== 503 && res.status !== 504) return null;
    } catch {
      /* 重试一次 */
    } finally {
      window.clearTimeout(timer);
    }
    if (attempt === 0) await new Promise((r) => window.setTimeout(r, 280));
  }
  return null;
}

function mapNeteaseSongToTrack(s: any, fallbackCover?: string): Track | null {
  const id = Number(s?.id || 0);
  const name = String(s?.name || "").trim();
  if (!id || !name) return null;
  const arList = Array.isArray(s?.ar) ? s.ar : Array.isArray(s?.artists) ? s.artists : [];
  const artist = arList.map((a: any) => String(a?.name || "").trim()).filter(Boolean).join(" / ") || "未知歌手";
  const album = String(s?.al?.name ?? s?.album?.name ?? "").trim();
  const cover = sizeNeteaseImg(s?.al?.picUrl ?? s?.album?.picUrl ?? fallbackCover, 140);
  const dt = Number(s?.dt ?? s?.duration ?? 0);
  return {
    id,
    name,
    artist,
    album,
    duration: dt > 0 ? dt / 1000 : 0,
    cover,
    fee: typeof s?.fee === "number" ? s.fee : undefined,
  };
}

/** 网易云 /artist/songs 常缺 al.picUrl，单次 /song/detail 批量补全封面与准确 fee */
async function enrichNeteaseMissingCovers(tracks: Track[]): Promise<Track[]> {
  const missingIds = tracks.filter((t) => !t.cover && t.id > 0).map((t) => t.id);
  if (!missingIds.length) return tracks;
  try {
    const res = await neFetchJson<{ songs?: any[] }>("/song/detail", { ids: missingIds.slice(0, 50).join(",") }, 7000);
    const map = new Map<number, { cover?: string; fee?: number; album?: string }>();
    for (const s of res?.songs ?? []) {
      const id = Number(s?.id || 0);
      if (!id) continue;
      map.set(id, {
        cover: sizeNeteaseImg(s?.al?.picUrl, 140),
        fee: typeof s?.fee === "number" ? s.fee : undefined,
        album: String(s?.al?.name || "").trim() || undefined,
      });
    }
    return tracks.map((t) => {
      const patch = map.get(t.id);
      if (!patch) return t;
      return {
        ...t,
        cover: t.cover || patch.cover,
        album: t.album || patch.album || "",
        fee: t.fee !== undefined ? t.fee : patch.fee,
      };
    });
  } catch {
    return tracks;
  }
}

/** 标准化酷狗 /artist/audios 与 /album/songs 的多层结构供 mapRawKugouSong 注册 */
function normalizeKugouArtistRawSong(raw: any, fallbackArtist?: string, fallbackAlbum?: string, fallbackCover?: string): any {
  if (!raw || typeof raw !== "object") return raw;
  const base = raw.base || {};
  const audioInfo = raw.audio_info || {};
  const albumInfo = raw.album_info || {};
  const transParam = raw.trans_param || {};
  const hash =
    raw.hash ||
    raw.Hash ||
    raw.FileHash ||
    audioInfo.hash ||
    audioInfo.hash_128 ||
    audioInfo.hash_320 ||
    audioInfo.hash_flac ||
    raw.deprecated?.hash ||
    "";
  const songname =
    raw.songname ||
    raw.SongName ||
    raw.audio_name ||
    base.audio_name ||
    raw.ori_audio_name ||
    raw.name ||
    raw.filename ||
    "";
  const singername =
    raw.singername ||
    raw.SingerName ||
    raw.author_name ||
    base.author_name ||
    (Array.isArray(raw.authors) ? raw.authors.map((a: any) => a?.author_name).filter(Boolean).join(" / ") : "") ||
    fallbackArtist ||
    "";
  const album_name =
    raw.album_name ||
    raw.AlbumName ||
    albumInfo.album_name ||
    fallbackAlbum ||
    "酷狗曲库";
  const sizable_cover =
    raw.sizable_cover ||
    transParam.union_cover ||
    albumInfo.sizable_cover ||
    raw.cover ||
    raw.img ||
    fallbackCover ||
    "";
  const duration =
    raw.duration ??
    raw.Duration ??
    raw.timelength ??
    raw.timelen ??
    audioInfo.duration ??
    audioInfo.timelength ??
    0;
  return {
    ...raw,
    hash,
    songname: cleanHighlightTags(String(songname)),
    singername: cleanHighlightTags(String(singername)),
    album_name: cleanHighlightTags(String(album_name)),
    album_id: raw.album_id || base.album_id || albumInfo.album_id || "",
    album_audio_id: raw.album_audio_id || base.album_audio_id || raw.mixsongid || "",
    sizable_cover,
    duration,
    audio_info: audioInfo,
    trans_param: transParam,
    privilege: raw.privilege ?? raw.Privilege ?? raw.copyright?.privilege,
    pay_type: raw.pay_type ?? raw.PayType ?? raw.copyright?.pay_type,
  };
}

function kgItemToTrack(k: ReturnType<typeof mapRawKugouSong>): Track | null {
  if (!k) return null;
  return {
    id: k.id,
    name: k.name,
    artist: k.artist,
    album: k.album,
    cover: k.cover,
    duration: k.duration,
    fee: k.fee,
  };
}

function qqItemToTrack(q: ReturnType<typeof mapRawQqSong>): Track | null {
  if (!q) return null;
  return {
    id: q.id,
    name: q.name,
    artist: q.artist,
    album: q.album,
    cover: q.cover,
    duration: q.duration,
    fee: q.fee,
  };
}

function spItemToTrack(s: ReturnType<typeof mapRawSpotifyTrack>): Track | null {
  if (!s) return null;
  return {
    id: s.id,
    name: s.name,
    artist: s.artist,
    album: s.album,
    cover: s.cover,
    duration: s.duration,
  };
}

async function fetchSpArtistOverviewCached(uri: string): Promise<any | null> {
  const hit = spOverviewCache.get(uri);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data;
  const data = await spQuery<any>("queryArtistOverview", {
    uri,
    locale: "zh-CN",
    includePrerelease: false,
  });
  const union = data?.data?.artistUnion ?? data?.artistUnion ?? null;
  if (union) spOverviewCache.set(uri, { at: Date.now(), data: union });
  return union;
}

/** 规范化歌手名用于匹配排序 */
function normName(s: string): string {
  return String(s || "").trim().toLowerCase().replace(/\s+/g, "");
}

function scoreNameMatch(candidate: string, query: string): number {
  const c = normName(candidate);
  const q = normName(query);
  if (!c || !q) return 0;
  if (c === q) return 100;
  if (c.startsWith(q)) return 75;
  if (c.includes(q)) return 55;
  if (q.includes(c) && c.length >= 2) return 40;
  return 0;
}

/* ===========================
 * 1. 搜索歌手 (4 平台 + 本地)
 * =========================== */
export async function searchArtists(
  keyword: string,
  platform: ArtistPlatform,
  limit = 12,
): Promise<ArtistSummary[]> {
  const q = keyword.trim();
  if (!q && platform !== "local") return [];
  const cacheKey = `${platform}::${q.toLowerCase()}::${limit}`;
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.items;

  let items: ArtistSummary[] = [];
  try {
    if (platform === "local") {
      items = searchLocalArtists(q, limit);
    } else if (platform === "netease") {
      let rawList: any[] = [];
      const res = await neFetchJson<{ result?: { artists?: any[] } }>("/cloudsearch", {
        keywords: q,
        type: "100",
        limit: String(limit),
      });
      rawList = res?.result?.artists ?? [];
      if (!rawList.length) {
        const fb = await neFetchJson<{ result?: { artists?: any[] } }>("/search", {
          keywords: q,
          type: "100",
          limit: String(limit),
        });
        rawList = fb?.result?.artists ?? [];
      }
      items = rawList
        .map((a): ArtistSummary | null => {
          const id = String(a?.id ?? "").trim();
          const name = String(a?.name || "").trim();
          if (!id || !name) return null;
          const img1v1 = normalizeHttps(a?.img1v1Url);
          const pic = normalizeHttps(a?.picUrl);
          const rawAvatar = pic && !NETEASE_PLACEHOLDER_PIC_RE.test(pic)
            ? pic
            : img1v1 && !NETEASE_PLACEHOLDER_PIC_RE.test(img1v1)
              ? img1v1
              : pic || img1v1;
          const avatar = sizeNeteaseImg(rawAvatar, 180);
          const aliasArr: string[] = Array.isArray(a?.alias) ? a.alias : Array.isArray(a?.alia) ? a.alia : [];
          return {
            id,
            platform: "netease",
            name,
            alias: aliasArr.filter(Boolean).slice(0, 2).join(" / ") || undefined,
            avatar,
            musicCount: Number(a?.musicSize || 0) || undefined,
            albumCount: Number(a?.albumSize || 0) || undefined,
          };
        })
        .filter((x): x is ArtistSummary => Boolean(x));
    } else if (platform === "kugou") {
      const res = await kgApi<any>("/search", {
        keywords: q,
        type: "author",
        page: 1,
        pagesize: limit,
      });
      const rawList: any[] = Array.isArray(res?.data?.lists)
        ? res.data.lists
        : Array.isArray(res?.data?.info)
          ? res.data.info
          : Array.isArray(res?.data)
            ? res.data
            : [];
      items = rawList
        .map((a): ArtistSummary | null => {
          const id = String(a?.AuthorId ?? a?.author_id ?? a?.singerid ?? "").trim();
          const name = cleanHighlightTags(String(a?.AuthorName ?? a?.author_name ?? a?.singername ?? ""));
          if (!id || !name) return null;
          const avatar = normalizeKugouCover(a?.Avatar || a?.avatar || a?.sizable_avatar || a?.imgurl);
          return {
            id,
            platform: "kugou",
            name,
            avatar,
            musicCount: Number(a?.AudioCount ?? a?.song_count ?? a?.songcount ?? 0) || undefined,
            albumCount: Number(a?.AlbumCount ?? a?.album_count ?? a?.albumcount ?? 0) || undefined,
            fansText: formatFansCount(Number(a?.FansNum ?? a?.fansnums ?? 0)),
          };
        })
        .filter((x): x is ArtistSummary => Boolean(x));
    } else if (platform === "qq") {
      const res = await qqApi<any>("/search", {
        key: q,
        t: 9,
        pageNo: 1,
        pageSize: limit,
      });
      const rawList: any[] = Array.isArray(res?.data?.list) ? res.data.list : [];
      items = rawList
        .map((a): ArtistSummary | null => {
          const mid = String(a?.singerMID ?? a?.singermid ?? a?.mid ?? "").trim();
          const name = cleanHighlightTags(String(a?.singerName ?? a?.singername ?? a?.name ?? ""));
          if (!mid || !name) return null;
          const pic = normalizeHttps(a?.singerPic || a?.pic) || qqSingerAvatar(mid);
          return {
            id: mid,
            qqMid: mid,
            platform: "qq",
            name,
            avatar: pic,
            musicCount: Number(a?.songNum ?? a?.song_num ?? 0) || undefined,
            albumCount: Number(a?.albumNum ?? a?.album_num ?? 0) || undefined,
          };
        })
        .filter((x): x is ArtistSummary => Boolean(x));
    } else if (platform === "spotify") {
      const res = await spQuery<any>("searchTracks", {
        searchTerm: q,
        offset: 0,
        limit: 25,
        numberOfTopResults: 10,
        includeAudiobooks: false,
        includeArtistHasConcertsField: false,
        includePreReleases: false,
        includeLocalConcertsField: false,
        includeAuthors: false,
      });
      const trackItems: any[] = res?.data?.searchV2?.tracksV2?.items ?? res?.searchV2?.tracksV2?.items ?? [];
      const bucket = new Map<string, { id: string; uri: string; name: string; count: number; score: number }>();
      for (const row of trackItems) {
        const track = row?.item?.data;
        const aRows = [
          ...(track?.artists?.items ?? []),
          ...(track?.firstArtist?.items ?? []),
          ...(track?.otherArtists?.items ?? []),
        ];
        for (const a of aRows) {
          const uri = String(a?.uri || "");
          const id = spExtractId(uri, "artist");
          const name = String(a?.profile?.name || "").trim();
          if (!id || !name) continue;
          const prev = bucket.get(id);
          const sc = scoreNameMatch(name, q);
          if (prev) {
            prev.count += 1;
            prev.score = Math.max(prev.score, sc);
          } else {
            bucket.set(id, { id, uri, name, count: 1, score: sc });
          }
        }
      }
      const ranked = [...bucket.values()]
        .sort((a, b) => (b.score - a.score) || (b.count - a.count))
        .slice(0, Math.min(limit, 6));
      const enriched = await Promise.all(
        ranked.map(async (entry): Promise<ArtistSummary> => {
          const ov = await fetchSpArtistOverviewCached(entry.uri).catch(() => null);
          const avatar = spBestPic(ov?.visuals?.avatarImage?.sources);
          const monthly = Number(ov?.stats?.monthlyListeners || 0);
          const albumTotal =
            Number(ov?.discography?.albums?.totalCount || 0) +
            Number(ov?.discography?.singles?.totalCount || 0);
          return {
            id: entry.id,
            spotifyUri: entry.uri,
            platform: "spotify",
            name: String(ov?.profile?.name || entry.name),
            avatar,
            albumCount: albumTotal || undefined,
            fansText: monthly > 0 ? `${formatFansCount(monthly)} 月听众` : undefined,
          };
        }),
      );
      items = enriched;
    }
  } catch (err) {
    console.warn(`[artist-service] searchArtists(${platform}) 失败`, err);
    items = [];
  }

  if (items.length) {
    searchCache.set(cacheKey, { at: Date.now(), items });
  }
  return items;
}

function searchLocalArtists(keyword: string, limit: number): ArtistSummary[] {
  const q = keyword.trim().toLowerCase();
  const tracks = getLocalLibraryStateCache().tracks.filter((t) => !t.missing);
  const byArtist = new Map<string, { name: string; count: number; albums: Set<string>; cover?: string }>();
  for (const t of tracks) {
    const names = splitArtistNames(t.artist);
    const effectiveNames = names.length ? names : [t.artist || "本地艺术家"];
    for (const name of effectiveNames) {
      const key = normName(name);
      if (!key) continue;
      if (q && !name.toLowerCase().includes(q)) continue;
      const cur = byArtist.get(key);
      if (cur) {
        cur.count += 1;
        if (t.album) cur.albums.add(t.album);
        if (!cur.cover && t.coverUrl) cur.cover = t.coverUrl;
      } else {
        const albums = new Set<string>();
        if (t.album) albums.add(t.album);
        byArtist.set(key, { name, count: 1, albums, cover: t.coverUrl });
      }
    }
  }
  return [...byArtist.values()]
    .sort((a, b) => (scoreNameMatch(b.name, keyword) - scoreNameMatch(a.name, keyword)) || (b.count - a.count))
    .slice(0, limit)
    .map((entry) => ({
      id: entry.name,
      platform: "local",
      name: entry.name,
      avatar: entry.cover,
      musicCount: entry.count,
      albumCount: entry.albums.size || 1,
    }));
}

/** 根据点击的歌手名，在指定平台快速定位最佳匹配的歌手 */
export async function resolveArtistByName(
  name: string,
  platform: ArtistPlatform,
): Promise<ArtistSummary | null> {
  const clean = name.trim();
  if (!clean) return null;
  const results = await searchArtists(clean, platform, 8);
  if (!results.length) return null;
  const exact = results.find((a) => normName(a.name) === normName(clean));
  if (exact) return exact;
  const ranked = [...results].sort((a, b) => scoreNameMatch(b.name, clean) - scoreNameMatch(a.name, clean));
  return ranked[0] ?? null;
}

/* ===========================
 * 2. 歌手详情
 * =========================== */
export async function fetchArtistDetail(artist: ArtistSummary): Promise<ArtistDetailResult> {
  const cacheKey = `${artist.platform}::${artist.id}`;
  const hit = detailCache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data;

  let result: ArtistDetailResult = {
    artist: { ...artist },
    briefDesc: artist.briefDesc || "",
    fansText: artist.fansText,
  };

  try {
    if (artist.platform === "local") {
      const tracks = getLocalTracksForArtist(artist.name);
      const albums = new Set(tracks.map((t) => t.album || "未分专辑"));
      const cover = artist.avatar || tracks.find((t) => t.cover)?.cover;
      result = {
        artist: {
          ...artist,
          avatar: cover,
          musicCount: tracks.length,
          albumCount: albums.size,
        },
        briefDesc: `本机曲库中已收录 ${tracks.length} 首曲目，归属 ${albums.size} 张专辑。`,
      };
    } else if (artist.platform === "netease") {
      const res = await neFetchJson<{ data?: { artist?: any } }>("/artist/detail", { id: artist.id });
      const info = res?.data?.artist;
      if (info) {
        const avatar = sizeNeteaseImg(info.avatar || info.cover, 360) || artist.avatar;
        const aliasArr: string[] = Array.isArray(info.alias) ? info.alias : [];
        result = {
          artist: {
            ...artist,
            name: String(info.name || artist.name),
            alias: aliasArr.filter(Boolean).slice(0, 2).join(" / ") || artist.alias,
            avatar,
            musicCount: Number(info.musicSize || artist.musicCount || 0) || undefined,
            albumCount: Number(info.albumSize || artist.albumCount || 0) || undefined,
          },
          briefDesc: String(info.briefDesc || "").trim(),
        };
      }
    } else if (artist.platform === "kugou") {
      const res = await kgApi<any>("/artist/detail", { id: artist.id });
      const d = res?.data ?? {};
      const avatar = normalizeKugouCover(d?.sizable_avatar || d?.avatar) || artist.avatar;
      result = {
        artist: {
          ...artist,
          name: String(d?.author_name || artist.name),
          avatar,
          musicCount: Number(d?.song_count || artist.musicCount || 0) || undefined,
          albumCount: Number(d?.album_count || artist.albumCount || 0) || undefined,
          fansText: formatFansCount(Number(d?.fansnums || 0)) || artist.fansText,
        },
        briefDesc: String(d?.long_intro || d?.intro || "").trim(),
        fansText: formatFansCount(Number(d?.fansnums || 0)) || artist.fansText,
      };
    } else if (artist.platform === "qq") {
      const mid = artist.qqMid || artist.id;
      const res = await qqApi<any>("/singer/songs", { singermid: mid, num: 1, page: 1 });
      const d = res?.data ?? {};
      const info = d?.singer ?? {};
      const avatar = qqSingerAvatar(mid) || artist.avatar;
      result = {
        artist: {
          ...artist,
          qqMid: mid,
          name: String(info?.name || artist.name),
          avatar,
          musicCount: Number(d?.total || artist.musicCount || 0) || undefined,
          fansText: formatFansCount(Number(info?.fans || 0)) || artist.fansText,
        },
        briefDesc: String(d?.desc || "").trim(),
        fansText: formatFansCount(Number(info?.fans || 0)) || artist.fansText,
      };
    } else if (artist.platform === "spotify") {
      const uri = artist.spotifyUri || `spotify:artist:${artist.id}`;
      const ov = await fetchSpArtistOverviewCached(uri);
      if (ov) {
        const avatar = spBestPic(ov?.visuals?.avatarImage?.sources) || artist.avatar;
        const monthly = Number(ov?.stats?.monthlyListeners || 0);
        const albumTotal =
          Number(ov?.discography?.albums?.totalCount || 0) +
          Number(ov?.discography?.singles?.totalCount || 0);
        const fansText = monthly > 0 ? `${formatFansCount(monthly)} 月听众` : artist.fansText;
        result = {
          artist: {
            ...artist,
            spotifyUri: uri,
            name: String(ov?.profile?.name || artist.name),
            avatar,
            albumCount: albumTotal || artist.albumCount,
            fansText,
          },
          briefDesc: spPlainHtml(ov?.profile?.biography?.text || ""),
          fansText,
        };
      }
    }
  } catch (err) {
    console.warn(`[artist-service] fetchArtistDetail(${artist.platform}) 失败`, err);
  }

  detailCache.set(cacheKey, { at: Date.now(), data: result });
  return result;
}

/* ===========================
 * 3. 歌手全部歌曲 (分页 + 排序)
 * =========================== */
function getLocalTracksForArtist(artistName: string): Track[] {
  const target = normName(artistName);
  const all = getLocalLibraryStateCache().tracks.filter((t) => !t.missing);
  return all
    .filter((t) => {
      const names = splitArtistNames(t.artist);
      if (names.length) return names.some((n) => normName(n) === target);
      return normName(t.artist || "本地艺术家") === target;
    })
    .map(localMetaToTrack);
}

export async function fetchArtistSongsPage(
  artist: ArtistSummary,
  opts: { order?: "hot" | "time"; page?: number; pageSize?: number } = {},
): Promise<ArtistSongsPage> {
  const order = opts.order === "time" ? "time" : "hot";
  const page = Math.max(1, opts.page || 1);
  const pageSize = opts.pageSize || (artist.platform === "netease" ? 50 : 30);
  const supportsOrderSwitch = artist.platform === "netease" || artist.platform === "kugou";
  const cacheKey = `${artist.platform}::${artist.id}::${order}::${page}::${pageSize}`;
  const hit = songsPageCache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data;

  let result: ArtistSongsPage = { items: [], total: 0, hasMore: false, page, supportsOrderSwitch };

  try {
    if (artist.platform === "local") {
      const all = getLocalTracksForArtist(artist.name);
      const start = (page - 1) * pageSize;
      const slice = all.slice(start, start + pageSize);
      result = {
        items: slice,
        total: all.length,
        hasMore: start + slice.length < all.length,
        page,
        supportsOrderSwitch: false,
      };
    } else if (artist.platform === "netease") {
      const offset = (page - 1) * pageSize;
      const res = await neFetchJson<{ songs?: any[]; total?: number; more?: boolean }>("/artist/songs", {
        id: artist.id,
        order,
        limit: String(pageSize),
        offset: String(offset),
      });
      let rawSongs = Array.isArray(res?.songs) ? res.songs : [];
      // 兜底：若 /artist/songs 第 1 页无数据，回退 /artists 热门 50 首
      if (!rawSongs.length && page === 1) {
        const fb = await neFetchJson<{ hotSongs?: any[] }>("/artists", { id: artist.id });
        rawSongs = Array.isArray(fb?.hotSongs) ? fb.hotSongs : [];
      }
      let mapped = rawSongs
        .map((s) => mapNeteaseSongToTrack(s))
        .filter((x): x is Track => Boolean(x));
      mapped = await enrichNeteaseMissingCovers(mapped);
      const total = Number(res?.total || artist.musicCount || mapped.length);
      const hasMore = Boolean(res?.more) && mapped.length > 0 && offset + mapped.length < total;
      result = { items: mapped, total, hasMore, page, supportsOrderSwitch: true };
    } else if (artist.platform === "kugou") {
      const res = await kgApi<any>("/artist/audios", {
        id: artist.id,
        sort: order === "time" ? "new" : "hot",
        page,
        pagesize: pageSize,
      });
      const rawList: any[] = Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res?.data?.lists)
          ? res.data.lists
          : Array.isArray(res?.data?.audios)
            ? res.data.audios
            : [];
      const mapped = rawList
        .map((raw) => kgItemToTrack(mapRawKugouSong(normalizeKugouArtistRawSong(raw, artist.name))))
        .filter((x): x is Track => Boolean(x));
      const total = Number(res?.total || res?.data?.total || artist.musicCount || 0);
      const hasMore = mapped.length >= Math.min(pageSize, 15) && (total === 0 || page * pageSize < total);
      result = {
        items: mapped,
        total: total || (page - 1) * pageSize + mapped.length,
        hasMore,
        page,
        supportsOrderSwitch: true,
      };
    } else if (artist.platform === "qq") {
      const mid = artist.qqMid || artist.id;
      const res = await qqApi<any>("/singer/songs", {
        singermid: mid,
        num: pageSize,
        page,
      });
      const rawList: any[] = Array.isArray(res?.data?.list) ? res.data.list : [];
      const mapped = rawList
        .map((raw) => qqItemToTrack(mapRawQqSong(raw)))
        .filter((x): x is Track => Boolean(x));
      const total = Number(res?.data?.total || artist.musicCount || mapped.length);
      const hasMore = mapped.length > 0 && (page - 1) * pageSize + mapped.length < total;
      result = { items: mapped, total, hasMore, page, supportsOrderSwitch: false };
    } else if (artist.platform === "spotify") {
      const uri = artist.spotifyUri || `spotify:artist:${artist.id}`;
      if (page === 1) {
        const ov = await fetchSpArtistOverviewCached(uri);
        const topItems: any[] = ov?.discography?.topTracks?.items ?? [];
        const mapped = topItems
          .map((row: any) => spItemToTrack(mapRawSpotifyTrack(row?.track)))
          .filter((x): x is Track => Boolean(x));
        const totalAlbums =
          Number(ov?.discography?.albums?.totalCount || 0) +
          Number(ov?.discography?.singles?.totalCount || 0);
        result = {
          items: mapped,
          total: mapped.length,
          hasMore: totalAlbums > 0,
          page: 1,
          supportsOrderSwitch: false,
        };
      } else {
        // 第 2 页起按发行专辑分页拉取真实完整曲目，真正突破 Top 10 限制
        const releasePageOffset = (page - 2) * 3;
        const disc = await spQuery<any>("queryArtistDiscographyAll", {
          uri,
          offset: releasePageOffset,
          limit: 3,
        });
        const allBlock = disc?.data?.artistUnion?.discography?.all ?? disc?.artistUnion?.discography?.all;
        const releaseNodes: any[] = (allBlock?.items ?? []).flatMap((g: any) => g?.releases?.items ?? []);
        const totalReleases = Number(allBlock?.totalCount || 0);
        const trackLists = await Promise.all(
          releaseNodes.map(async (rel) => {
            const albumUri = String(rel?.uri || "");
            if (!albumUri) return [];
            const alb = await fetchAlbumSongs({
              id: spExtractId(albumUri, "album"),
              spotifyUri: albumUri,
              platform: "spotify",
              name: String(rel?.name || ""),
              cover: spBestPic(rel?.coverArt?.sources),
            });
            return alb.tracks;
          }),
        );
        const flat = trackLists.flat();
        const hasMore = releaseNodes.length > 0 && releasePageOffset + releaseNodes.length < totalReleases;
        result = {
          items: flat,
          total: flat.length,
          hasMore,
          page,
          supportsOrderSwitch: false,
        };
      }
    }
  } catch (err) {
    console.warn(`[artist-service] fetchArtistSongsPage(${artist.platform}, p=${page}) 失败`, err);
  }

  if (result.items.length || page === 1) {
    songsPageCache.set(cacheKey, { at: Date.now(), data: result });
  }
  return result;
}

/* ===========================
 * 4. 歌手专辑列表
 * =========================== */
export async function fetchArtistAlbumsPage(
  artist: ArtistSummary,
  opts: { page?: number; pageSize?: number } = {},
): Promise<ArtistAlbumsPage> {
  const page = Math.max(1, opts.page || 1);
  const pageSize = opts.pageSize || 24;
  const cacheKey = `${artist.platform}::${artist.id}::${page}::${pageSize}`;
  const hit = albumsPageCache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data;

  let result: ArtistAlbumsPage = { items: [], total: 0, hasMore: false, page };

  try {
    if (artist.platform === "local") {
      const tracks = getLocalTracksForArtist(artist.name);
      const map = new Map<string, ArtistAlbumItem>();
      for (const t of tracks) {
        const albumName = t.album?.trim() || "未分专辑";
        const key = `${artist.name}::${albumName}`;
        const cur = map.get(key);
        if (cur) {
          cur.trackCount = (cur.trackCount || 0) + 1;
          if (!cur.cover && t.cover) cur.cover = t.cover;
        } else {
          map.set(key, {
            id: key,
            platform: "local",
            name: albumName,
            cover: t.cover,
            trackCount: 1,
            artistName: artist.name,
          });
        }
      }
      const all = [...map.values()];
      result = { items: all, total: all.length, hasMore: false, page: 1 };
    } else if (artist.platform === "netease") {
      const offset = (page - 1) * pageSize;
      const res = await neFetchJson<{ hotAlbums?: any[]; more?: boolean; artist?: { albumSize?: number } }>(
        "/artist/album",
        { id: artist.id, limit: String(pageSize), offset: String(offset) },
      );
      const rawList = Array.isArray(res?.hotAlbums) ? res.hotAlbums : [];
      const items: ArtistAlbumItem[] = rawList
        .map((a): ArtistAlbumItem | null => {
          const id = String(a?.id ?? "").trim();
          const name = String(a?.name || "").trim();
          if (!id || !name) return null;
          return {
            id,
            platform: "netease",
            name,
            cover: sizeNeteaseImg(a?.picUrl || a?.blurPicUrl, 360),
            publishTime: formatPublishDate(a?.publishTime),
            trackCount: Number(a?.size || 0) || undefined,
            artistName: String(a?.artist?.name || artist.name),
          };
        })
        .filter((x): x is ArtistAlbumItem => Boolean(x));
      const total = Number(res?.artist?.albumSize || artist.albumCount || items.length);
      result = { items, total, hasMore: Boolean(res?.more) && items.length > 0, page };
    } else if (artist.platform === "kugou") {
      const res = await kgApi<any>("/artist/albums", {
        id: artist.id,
        page,
        pagesize: pageSize,
        sort: "new",
      });
      const rawList: any[] = Array.isArray(res?.data)
        ? res.data
        : Array.isArray(res?.data?.lists)
          ? res.data.lists
          : Array.isArray(res?.data?.albums)
            ? res.data.albums
            : [];
      const items: ArtistAlbumItem[] = rawList
        .map((a): ArtistAlbumItem | null => {
          const id = String(a?.album_id ?? a?.albumid ?? a?.id ?? "").trim();
          const name = cleanHighlightTags(String(a?.album_name ?? a?.albumname ?? a?.name ?? ""));
          if (!id || !name) return null;
          return {
            id,
            platform: "kugou",
            name,
            cover: normalizeKugouCover(a?.sizable_cover || a?.img || a?.cover),
            publishTime: formatPublishDate(a?.publish_date || a?.publishtime),
            trackCount: Number(a?.song_count ?? a?.audio_count ?? a?.songcount ?? 0) || undefined,
            artistName: String(a?.author_name || artist.name),
          };
        })
        .filter((x): x is ArtistAlbumItem => Boolean(x));
      const total = Number(res?.total || res?.data?.total || artist.albumCount || items.length);
      result = {
        items,
        total,
        hasMore: items.length >= Math.min(pageSize, 12) && (total === 0 || page * pageSize < total),
        page,
      };
    } else if (artist.platform === "qq") {
      const mid = artist.qqMid || artist.id;
      const res = await qqApi<any>("/singer/album", {
        singermid: mid,
        pageNo: page,
        pageSize,
      });
      const rawList: any[] = Array.isArray(res?.data?.list) ? res.data.list : [];
      const items: ArtistAlbumItem[] = rawList
        .map((a): ArtistAlbumItem | null => {
          const albumMid = String(a?.album_mid ?? a?.albumMID ?? a?.mid ?? "").trim();
          const name = String(a?.album_name ?? a?.albumName ?? a?.name ?? "").trim();
          if (!albumMid || !name) return null;
          return {
            id: albumMid,
            qqMid: albumMid,
            platform: "qq",
            name,
            cover: qqAlbumCover(albumMid),
            publishTime: formatPublishDate(a?.pub_time ?? a?.pubTime),
            trackCount: Number(a?.song_count ?? a?.total_num ?? 0) || undefined,
            artistName: String(a?.singer_name ?? artist.name),
          };
        })
        .filter((x): x is ArtistAlbumItem => Boolean(x));
      const total = Number(res?.data?.total || artist.albumCount || items.length);
      result = {
        items,
        total,
        hasMore: items.length > 0 && (page - 1) * pageSize + items.length < total,
        page,
      };
    } else if (artist.platform === "spotify") {
      const uri = artist.spotifyUri || `spotify:artist:${artist.id}`;
      const offset = (page - 1) * pageSize;
      const disc = await spQuery<any>("queryArtistDiscographyAll", {
        uri,
        offset,
        limit: pageSize,
      });
      const allBlock = disc?.data?.artistUnion?.discography?.all ?? disc?.artistUnion?.discography?.all;
      const releaseNodes: any[] = (allBlock?.items ?? []).flatMap((g: any) => g?.releases?.items ?? []);
      const items: ArtistAlbumItem[] = releaseNodes
        .map((rel): ArtistAlbumItem | null => {
          const aUri = String(rel?.uri || "");
          const id = spExtractId(aUri, "album");
          const name = String(rel?.name || "").trim();
          if (!id || !name) return null;
          const dateObj = rel?.date;
          const pub = dateObj?.isoString
            ? formatPublishDate(dateObj.isoString)
            : dateObj?.year
              ? String(dateObj.year)
              : "";
          return {
            id,
            spotifyUri: aUri,
            platform: "spotify",
            name,
            cover: spBestPic(rel?.coverArt?.sources),
            publishTime: pub,
            trackCount: Number(rel?.tracks?.totalCount || 0) || undefined,
            artistName: artist.name,
          };
        })
        .filter((x): x is ArtistAlbumItem => Boolean(x));
      const total = Number(allBlock?.totalCount || items.length);
      result = {
        items,
        total,
        hasMore: items.length > 0 && offset + items.length < total,
        page,
      };
    }
  } catch (err) {
    console.warn(`[artist-service] fetchArtistAlbumsPage(${artist.platform}) 失败`, err);
  }

  albumsPageCache.set(cacheKey, { at: Date.now(), data: result });
  return result;
}

/* ===========================
 * 5. 专辑完整曲目列表
 * =========================== */
export async function fetchAlbumSongs(
  album: ArtistAlbumItem,
): Promise<{ album: ArtistAlbumItem; tracks: Track[] }> {
  const cacheKey = `${album.platform}::${album.id}`;
  const hit = albumSongsCache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.data;

  let enrichedAlbum: ArtistAlbumItem = { ...album };
  let tracks: Track[] = [];

  try {
    if (album.platform === "local") {
      const [artistName, albumName] = album.id.split("::");
      const all = getLocalTracksForArtist(artistName || album.artistName || "");
      tracks = all.filter((t) => (t.album?.trim() || "未分专辑") === (albumName || album.name));
    } else if (album.platform === "netease") {
      const res = await neFetchJson<{ album?: any; songs?: any[] }>("/album", { id: album.id });
      const albCover = sizeNeteaseImg(res?.album?.picUrl, 360) || album.cover;
      if (res?.album) {
        enrichedAlbum = {
          ...album,
          name: String(res.album.name || album.name),
          cover: albCover,
          publishTime: formatPublishDate(res.album.publishTime) || album.publishTime,
          trackCount: Number(res.album.size || res.songs?.length || album.trackCount || 0) || undefined,
          artistName: String(res.album.artist?.name || album.artistName || ""),
        };
      }
      tracks = (Array.isArray(res?.songs) ? res.songs : [])
        .map((s) => mapNeteaseSongToTrack(s, albCover))
        .filter((x): x is Track => Boolean(x));
    } else if (album.platform === "kugou") {
      const res = await kgApi<any>("/album/songs", { id: album.id, page: 1, pagesize: 100 });
      const rawList: any[] = Array.isArray(res?.data?.songs)
        ? res.data.songs
        : Array.isArray(res?.data?.lists)
          ? res.data.lists
          : Array.isArray(res?.data?.info)
            ? res.data.info
            : Array.isArray(res?.data)
              ? res.data
              : [];
      tracks = rawList
        .map((raw) =>
          kgItemToTrack(
            mapRawKugouSong(normalizeKugouArtistRawSong(raw, album.artistName, album.name, album.cover)),
          ),
        )
        .filter((x): x is Track => Boolean(x));
      enrichedAlbum.trackCount = tracks.length || album.trackCount;
    } else if (album.platform === "qq") {
      const mid = album.qqMid || album.id;
      const res = await qqApi<any>("/album/songs", { albummid: mid });
      const rawList: any[] = Array.isArray(res?.data?.list) ? res.data.list : [];
      tracks = rawList
        .map((raw) => qqItemToTrack(mapRawQqSong(raw)))
        .filter((x): x is Track => Boolean(x));
      enrichedAlbum.trackCount = Number(res?.data?.total || tracks.length || album.trackCount || 0) || undefined;
    } else if (album.platform === "spotify") {
      const uri = album.spotifyUri || `spotify:album:${album.id}`;
      const res = await spQuery<any>("getAlbum", {
        uri,
        locale: "zh-CN",
        offset: 0,
        limit: 100,
      });
      const albUnion = res?.data?.albumUnion ?? res?.albumUnion;
      const albCover = spBestPic(albUnion?.coverArt?.sources) || album.cover;
      const albName = String(albUnion?.name || album.name);
      const rawItems: any[] = albUnion?.tracksV2?.items ?? albUnion?.tracks?.items ?? [];
      tracks = rawItems
        .map((row: any) => {
          const rawTrack = row?.track;
          if (!rawTrack) return null;
          // Spotify getAlbum 的子曲目不含 albumOfTrack，补注入专辑封面和专辑名
          const patched = {
            ...rawTrack,
            __typename: "Track",
            albumOfTrack: rawTrack.albumOfTrack ?? {
              name: albName,
              coverArt: albCover ? { sources: [{ url: albCover, width: 640 }] } : undefined,
            },
          };
          return spItemToTrack(mapRawSpotifyTrack(patched));
        })
        .filter((x): x is Track => Boolean(x));
      enrichedAlbum = {
        ...album,
        name: albName,
        cover: albCover,
        trackCount: tracks.length || album.trackCount,
      };
    }
  } catch (err) {
    console.warn(`[artist-service] fetchAlbumSongs(${album.platform}) 失败`, err);
  }

  const out = { album: enrichedAlbum, tracks };
  albumSongsCache.set(cacheKey, { at: Date.now(), data: out });
  return out;
}
