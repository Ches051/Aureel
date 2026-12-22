import "./immersive-lyrics.css";
import { type StageAudioFrame, type StageLine, type StageTheme } from "./lyric-stage.js";
import {
  clearManualLyricOverride,
  getCachedManualLyricCandidates,
  getManualLyricOverride,
  searchManualLyricCandidates,
  setManualLyricOverride,
  type Lrc,
  type ManualLyricCandidate,
  type Track,
} from "../player";
import {
  applyLyricStaffPolicy,
  DEFAULT_LYRIC_STAFF_POLICY,
  type LyricStaffPolicy,
  type StaffTrackMeta,
} from "./staff-credits";
import {
  DEFAULT_CRAYON_STUDIO_PREFS,
  DEFAULT_FLOATING_PREFS,
  DEFAULT_OPTICAL_PREFS,
  hydrateStudioPrefsFromDisk,
  loadStudioPrefsSync,
  persistStudioPrefs,
  resolveCrayonStudioPrefs,
  resolveFloatingStagePrefs,
  type CrayonColorPresetId,
  type CrayonStudioFontId,
  type CrayonStudioPrefs,
  type FloatingStagePrefs,
  type ImmersiveBgMode,
  type ImmersiveFontId,
  type LyricColorOverrides,
  type OpticalMaterialPrefs,
  type OpticalPaletteId,
  type StudioPrefsV1,
} from "./studio-prefs";
import { CRAYON_FONTS } from "./crayon/crayon-types";
import { ensureCrayonFontLoaded } from "./crayon/crayon-glyph-atlas";
import {
  OPTICAL_PALETTE_LIST,
  normalizeCoverProfile,
  resolveCoverLyricTheme,
  resolveOpticalPalette,
  type CoverColorInput,
  type CoverColorProfile,
} from "./optical-palettes";
import { createOpticalBackdrop, type OpticalBackdropRenderer, type OpticalRippleSlot } from "./optical-backdrop";
import { BACKDROP_REGISTRY, LYRIC_STAGE_REGISTRY, StagePoolManager } from "./stage-registry";
import {
  createFontParticleMorph,
  type FontParticleMorphController,
  type LiveMorphState,
} from "./font-particle-morph";

export type { ImmersiveFontId, ImmersiveBgMode, OpticalPaletteId };
export type FloatingInkMode = "light" | "dark";
export type StudioTabId = "backdrop" | "motion" | "type";

type FontPreset = {
  id: ImmersiveFontId;
  name: string;
  specimen: string;
  label: string;
  loadSpec?: string;
  stack: string;
};

const FONT_PRESETS: FontPreset[] = [
  {
    id: "playfair",
    name: "高定衬线",
    specimen: "Playfair",
    label: "高定衬线 · Playfair",
    loadSpec: '700 48px "Playfair Display"',
    stack: '"Playfair Display", "Georgia", "MiSans", "PingFang SC", serif',
  },
  {
    id: "syne",
    name: "先锋几何",
    specimen: "Syne",
    label: "先锋几何 · Syne",
    loadSpec: '800 48px "Syne"',
    stack: '"Syne", "Montserrat", "MiSans", "PingFang SC", sans-serif',
  },
  {
    id: "cinzel",
    name: "经典银幕",
    specimen: "Cinzel",
    label: "经典银幕 · Cinzel",
    loadSpec: '700 48px "Cinzel"',
    stack: '"Cinzel", "Playfair Display", "MiSans", "PingFang SC", serif',
  },
  {
    id: "montserrat",
    name: "现代几何",
    specimen: "Montserrat",
    label: "现代几何 · Montserrat",
    loadSpec: '800 48px "Montserrat"',
    stack: '"Montserrat", "MiSans", "PingFang SC", sans-serif',
  },
  {
    id: "oswald",
    name: "海报窄体",
    specimen: "Oswald",
    label: "海报窄体 · Oswald",
    loadSpec: '700 48px "Oswald"',
    stack: '"Oswald", "MiSans", "PingFang SC", sans-serif',
  },
  {
    id: "misans",
    name: "原生极简",
    specimen: "MiSans",
    label: "原生极简 · MiSans",
    stack: '"MiSans", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
  },
];

type LyricColorSlotKey = keyof LyricColorOverrides;

const LYRIC_COLOR_SLOTS: ReadonlyArray<{ key: LyricColorSlotKey; shortLabel: string; label: string; hint: string }> = [
  { key: "ink", shortLabel: "主字", label: "主唱歌词", hint: "正文与伴唱主体" },
  { key: "accent", shortLabel: "高光", label: "逐字高光", hint: "演唱聚焦与下划线" },
  { key: "dim", shortLabel: "辅色", label: "译文辅色", hint: "译文与退景词" },
  { key: "watermark", shortLabel: "巨字", label: "背景巨字", hint: "超大建筑感水印" },
  { key: "motif", shortLabel: "图案", label: "动效图案", hint: "光环·音柱·棱镜碎片" },
];

const LYRIC_COLOR_PRESETS: ReadonlyArray<{
  id: string;
  name: string;
  swatches: [string, string, string];
  colors: LyricColorOverrides;
}> = [
  { id: "cover", name: "跟随封面", swatches: ["#3c5278", "#d6a874", "#7c4d66"], colors: {} },
  {
    id: "goldfilm",
    name: "暖金胶片",
    swatches: ["#f8f0df", "#f5c27b", "#a89882"],
    colors: { ink: "#f8f0df", accent: "#f5c27b", dim: "#a89882", watermark: "#d9a96c", motif: "#e8b46d" },
  },
  {
    id: "cyber",
    name: "青紫赛博",
    swatches: ["#eef6ff", "#5ee7ff", "#9b7bff"],
    colors: { ink: "#eef6ff", accent: "#5ee7ff", dim: "#8c93c4", watermark: "#9b7bff", motif: "#4ce2ff" },
  },
  {
    id: "cinnabar",
    name: "朱砂墨韵",
    swatches: ["#1b1714", "#c43e2f", "#b84536"],
    colors: { ink: "#1b1714", accent: "#c43e2f", dim: "#6c5f55", watermark: "#b84536", motif: "#a84434" },
  },
];

const IMM_QUICK_SWATCHES = ["#fbf3e4", "#181a1d", "#f5c27b", "#63e2ff", "#ff9bb5", "#c43e2f"] as const;

const CRAYON_COLOR_PRESETS: ReadonlyArray<{
  id: Exclude<CrayonColorPresetId, "custom">;
  name: string;
  swatches: [string, string, string];
  light: { ink: string; accent: string };
  dark: { ink: string; accent: string };
}> = [
  {
    id: "cobalt-crimson",
    name: "钴蓝·朱红",
    swatches: ["#0e32ff", "#ee1c25", "#f4f8fe"],
    light: { ink: "#0e32ff", accent: "#ee1c25" },
    dark: { ink: "#69a6ff", accent: "#ff636b" },
  },
  {
    id: "cover",
    name: "跟随封面",
    swatches: ["#3c5278", "#d6a874", "#7c4d66"],
    light: { ink: "#0e32ff", accent: "#ee1c25" },
    dark: { ink: "#69a6ff", accent: "#ff636b" },
  },
  {
    id: "cinnabar",
    name: "朱砂墨韵",
    swatches: ["#1e1a18", "#d92b2b", "#f3ede4"],
    light: { ink: "#1e1a18", accent: "#d92b2b" },
    dark: { ink: "#efe8de", accent: "#ff635c" },
  },
  {
    id: "cyber",
    name: "青紫赛博",
    swatches: ["#0077cc", "#8a3ffc", "#eef6ff"],
    light: { ink: "#0077cc", accent: "#8a3ffc" },
    dark: { ink: "#5ee7ff", accent: "#b68cff" },
  },
];

const CRAYON_HW_FONT_META: ReadonlyArray<{
  id: "chillzhuo" | "jason3" | "jason4";
  name: string;
  specimen: string;
  family: string;
}> = [
  { id: "chillzhuo", name: "寒蝉手拙体 · 默认", specimen: "纸上微风与星辰", family: CRAYON_FONTS[0].family },
  { id: "jason3", name: "清松手写 3 号", specimen: "清朗手迹如月", family: CRAYON_FONTS[1].family },
  { id: "jason4", name: "清松手写 4 号", specimen: "温雅墨痕似水", family: CRAYON_FONTS[2].family },
];

const CRAYON_HW_FONT_IDS = new Set<string>(["chillzhuo", "jason3", "jason4"]);

const LS_OFFSETS = "walnut_imm_offsets_v1";
const LS_SUBTITLE = "walnut_imm_subtitle_v1";
const LS_BAR_LYRICS = "aureel_bar_lyrics_v1";

function loadSavedBarLyrics(): boolean {
  try {
    const v = localStorage.getItem(LS_BAR_LYRICS);
    if (v === "1") return true;
    if (v === "0") return false;
    return localStorage.getItem(LS_SUBTITLE) !== "0";
  } catch {
    return true;
  }
}

function loadTrackOffsets(): Record<string, number> {
  try {
    const raw = localStorage.getItem(LS_OFFSETS);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

/** 读取单曲持久化歌词时间轴偏移（秒），供沉浸歌词、特写歌词、播放栏歌词、桌面浮窗全链路统一消费 */
export function getTrackLyricOffset(songId: number | null | undefined): number {
  if (typeof songId !== "number" || !Number.isFinite(songId) || songId === 0) return 0;
  const v = loadTrackOffsets()[String(songId)];
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

function saveTrackOffset(songId: number, offsetSec: number) {
  try {
    const map = loadTrackOffsets();
    const key = String(songId);
    if (Math.abs(offsetSec) < 0.01) delete map[key];
    else map[key] = Math.round(offsetSec * 10) / 10;
    const keys = Object.keys(map);
    if (keys.length > 120) delete map[keys[0]];
    localStorage.setItem(LS_OFFSETS, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

const LS_FLOAT_INK = "walnut_imm_float_ink_v1";
const LS_FLOAT_BG_ALPHA = "walnut_imm_float_bg_alpha_v1";
const LS_FLOAT_TEXT_ALPHA = "walnut_imm_float_text_alpha_v1";
const LS_FLOAT_PINNED = "walnut_imm_float_pinned_v1";

function loadSavedFloatInk(): FloatingInkMode {
  try {
    return localStorage.getItem(LS_FLOAT_INK) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function loadSavedFloatNum(key: string, fallback: number, min: number, max: number): number {
  try {
    const raw = localStorage.getItem(key);
    if (raw !== null) {
      const n = Number(raw);
      if (Number.isFinite(n)) return Math.max(min, Math.min(max, n));
    }
  } catch {
    /* ignore */
  }
  return fallback;
}

function loadSavedFloatPinned(): boolean {
  try {
    return localStorage.getItem(LS_FLOAT_PINNED) !== "0";
  } catch {
    return true;
  }
}

type SyntheticToken = {
  text: string;
  isCjk: boolean;
  /** 本词/字在整句时间分配中的音乐权重（含气口空格、标点停顿与拖音尾韵权重） */
  weight: number;
};

const CJK_CHAR_RE = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/;
const KANA_CHAR_RE = /[\u3040-\u30ff]/;
const HANGUL_CHAR_RE = /[\uac00-\ud7af]/;
const PAUSE_PUNCT_RE = /[,，、;；:：!?！？]/;
const SUSTAIN_PUNCT_RE = /[…—~～]/;

type WordSegmenterLike = {
  segment(input: string): Iterable<{ segment: string; isWordLike?: boolean }>;
};

let zhWordSegmenter: WordSegmenterLike | null | undefined;
let jaWordSegmenter: WordSegmenterLike | null | undefined;
let koWordSegmenter: WordSegmenterLike | null | undefined;

function getCjkSegmenter(sample: string): WordSegmenterLike | null {
  const Ctor = (Intl as unknown as { Segmenter?: new (locale: string, opts: { granularity: "word" }) => WordSegmenterLike }).Segmenter;
  if (typeof Ctor !== "function") return null;
  if (KANA_CHAR_RE.test(sample)) {
    if (jaWordSegmenter === undefined) {
      try { jaWordSegmenter = new Ctor("ja", { granularity: "word" }); } catch { jaWordSegmenter = null; }
    }
    return jaWordSegmenter;
  }
  if (HANGUL_CHAR_RE.test(sample)) {
    if (koWordSegmenter === undefined) {
      try { koWordSegmenter = new Ctor("ko", { granularity: "word" }); } catch { koWordSegmenter = null; }
    }
    return koWordSegmenter;
  }
  if (zhWordSegmenter === undefined) {
    try { zhWordSegmenter = new Ctor("zh-CN", { granularity: "word" }); } catch { zhWordSegmenter = null; }
  }
  return zhWordSegmenter;
}

/** 将纯 CJK 连续段用 Chromium 原生 Intl.Segmenter 拆为语义词组（对标 Folia 自然词感，超长词组均衡拆分 ≤4 字） */
function segmentCjkRun(run: string): string[] {
  const segmenter = getCjkSegmenter(run);
  if (!segmenter) {
    return Array.from(run);
  }
  const pieces: string[] = [];
  for (const item of segmenter.segment(run)) {
    const seg = item.segment;
    if (!seg) continue;
    const chars = Array.from(seg);
    if (chars.length <= 4) {
      pieces.push(seg);
    } else {
      // 超长成语/专有名词拆成均衡的 2~3 字词块，防止一次蹦出半句话
      const step = chars.length === 5 ? 2 : 3;
      for (let i = 0; i < chars.length; i += step) {
        const rest = chars.length - i;
        if (rest === 4) {
          pieces.push(chars.slice(i, i + 2).join(""), chars.slice(i + 2).join(""));
          break;
        }
        pieces.push(chars.slice(i, i + step).join(""));
      }
    }
  }
  return pieces.length ? pieces : Array.from(run);
}

/**
 * 将行级 LRC 文本按语义拆分为「CJK 自然词组 / 拉丁整词」并计算音乐节拍权重（对标 Folia 语义分词）：
 * - 中文/日文/韩文通过 Intl.Segmenter 按词组出现，权重按字数/音节等比计入，保证语速拟合精准不抢拍；
 * - 中文句内单空格（半句气口）+1.15 权重，双空格/逗号 +1.95 权重，确保后半句等待换气再出现；
 * - 省略号/波浪/破折号（如「啊……」）赋予高拖音权重；
 * - 尾词附带自然尾韵权重，随整首歌真实语速等比缩放，绝不死写固定时长导致慢歌抢拍！
 */
function tokenizeLrcLine(text: string): SyntheticToken[] {
  const tokens: SyntheticToken[] = [];
  const re = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]+|[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*|\s+|[^\s]/gu;
  let m: RegExpExecArray | null;
  let pendingSpaceLen = 0;
  while ((m = re.exec(text)) !== null) {
    const seg = m[0];
    if (/^\s+$/.test(seg)) {
      pendingSpaceLen += seg.length;
      continue;
    }
    const isCjk = CJK_CHAR_RE.test(seg);
    const isLatin = !isCjk && /^[\p{L}\p{N}'’-]+$/u.test(seg);

    // 若前一个词和当前词之间有空白且涉及中文（半句停顿如「看指尖拨响蝴蝶  扇动一场离别」），把换气停顿权重加到前一个尾词上
    if (pendingSpaceLen > 0 && tokens.length > 0 && (tokens[tokens.length - 1].isCjk || isCjk)) {
      tokens[tokens.length - 1].weight += pendingSpaceLen >= 2 ? 1.95 : 1.15;
    }
    pendingSpaceLen = 0;

    if (isCjk) {
      const words = segmentCjkRun(seg);
      for (const word of words) {
        const charCount = Array.from(word).length;
        tokens.push({ text: word, isCjk: true, weight: Math.max(1.0, charCount) });
      }
    } else if (isLatin) {
      const latinWeight = 1.15 + Math.min(1.0, Math.max(0, seg.length - 4) * 0.14);
      tokens.push({ text: seg, isCjk: false, weight: latinWeight });
    } else if (tokens.length > 0) {
      tokens[tokens.length - 1].text += seg;
      if (SUSTAIN_PUNCT_RE.test(seg)) tokens[tokens.length - 1].weight += 1.8;
      else if (PAUSE_PUNCT_RE.test(seg)) tokens[tokens.length - 1].weight += 1.6;
    } else {
      tokens.push({ text: seg, isCjk: false, weight: 1.0 });
    }
  }
  if (tokens.length > 0) {
    // 句尾词自然拖音尾韵权重（按全句真实节奏等比分配，不提前抢跑）
    tokens[tokens.length - 1].weight += 0.85;
  }
  return tokens;
}

/** 按整首歌行距分布的 30% 低分位估算真实发声语速（剥离慢歌句间换气与间奏，防止吐字被拖慢） */
function estimateSongMedianPace(clean: Lrc[]): number {
  const paces: number[] = [];
  for (let i = 0; i < clean.length - 1; i += 1) {
    const cur = clean[i];
    if (cur.words && cur.words.length > 0) continue;
    const next = clean[i + 1];
    const endRef = typeof cur.end === "number" && cur.end > cur.t + 0.5 ? Math.min(cur.end, next.t) : next.t;
    const gap = endRef - cur.t;
    if (gap < 1.0 || gap > 14.0) continue;
    const tokens = tokenizeLrcLine(cur.text.trim());
    const totalW = tokens.reduce((s, tk) => s + tk.weight, 0);
    if (totalW < 3) continue;
    const pace = gap / totalW;
    if (pace >= 0.15 && pace <= 1.25) paces.push(pace);
  }
  if (!paces.length) return 0.36;
  paces.sort((a, b) => a - b);
  const p30 = paces[Math.floor((paces.length - 1) * 0.30)];
  return Math.max(0.22, Math.min(0.46, p30 * 0.88));
}

/** 将播放器 Lrc[]（含可选网易云 YRC / QQ QRC / 酷狗 KRC 逐字时间戳）转换为 CineType StageLine[]（纯原文，按 Folia staffCredits 管线处理开场歌曲/制作信息） */
export function lrcToStageLines(
  lines: Lrc[],
  durationSec = 0,
  opts?: { staffPolicy?: LyricStaffPolicy; meta?: StaffTrackMeta },
): StageLine[] {
  const clean = applyLyricStaffPolicy(lines, {
    policy: opts?.staffPolicy ?? DEFAULT_LYRIC_STAFF_POLICY,
    meta: opts?.meta,
  });
  if (!clean.length) return [];

  const songSecPerUnit = estimateSongMedianPace(clean);
  const out: StageLine[] = [];

  for (let i = 0; i < clean.length; i += 1) {
    const cur = clean[i];
    const next = clean[i + 1];
    const fullText = cur.text.trim();
    const startTime = Math.max(0, cur.t);
    const hasWords = Boolean(cur.words && cur.words.length > 0);

    if (hasWords && cur.words && typeof cur.end === "number" && cur.end > startTime + 0.08) {
      // 逐字 YRC/KLYRIC 拥有精确句尾；若尾字本身为长拖音（>=0.72s）且句后有空拍，附赠 ~0.35s 混响余韵
      const baseEnd = next ? Math.min(cur.end, Math.max(startTime + 0.25, next.t + 0.05)) : cur.end;
      const mappedWords = cur.words.map((w) => ({
        text: w.text,
        startTime: w.startTime,
        endTime: w.endTime,
      }));
      let endTime = Math.max(startTime + 0.2, baseEnd);
      const lastW = mappedWords[mappedWords.length - 1];
      if (lastW) {
        const lastDur = lastW.endTime - lastW.startTime;
        const gapAfter = next ? next.t - endTime : 2.0;
        if (lastDur >= 0.72 && gapAfter > 0.45) {
          const reverbTail = Math.min(0.35, gapAfter - 0.16);
          if (reverbTail > 0.04) {
            endTime += reverbTail;
            lastW.endTime = Math.max(lastW.endTime, endTime);
          }
        }
      }
      out.push({
        startTime,
        endTime,
        fullText,
        ...(cur.trans ? { trans: cur.trans } : {}),
        ...(cur.untimed ? { untimed: true } : {}),
        words: mappedWords,
        isWordSynced: true,
      });
      continue;
    }

    // 纯行级 LRC（罕见冷门曲目，四源均无逐字轴时）：
    // 仍生成贴合真实人声语速的逐词切分（30% 低分位语速 + 多余长音/留白顺延给句尾字），保持“一个词一个词动态出现”的 MV 动效！
    const tokens = tokenizeLrcLine(fullText);
    const totalWeight = Math.max(1, tokens.reduce((s, tk) => s + tk.weight, 0));
    const nextGap = next && next.t > startTime + 0.1 ? next.t - startTime : 0;
    const hasExplicitEnd = typeof cur.end === "number" && cur.end > startTime + 0.45;
    const explicitSpan = hasExplicitEnd ? cur.end! - startTime : 0;

    let lineSpan: number;
    if (hasExplicitEnd) {
      const cap = nextGap > 0 ? Math.max(0.28, nextGap - 0.12) : explicitSpan;
      lineSpan = Math.min(cap, explicitSpan);
    } else if (nextGap > 0) {
      const maxAllowed = Math.max(0.28, nextGap - 0.12);
      const naturalSpan = totalWeight * songSecPerUnit;
      const interludeCap = Math.max(12.5, naturalSpan * 1.85);
      lineSpan = maxAllowed > interludeCap ? Math.min(maxAllowed, naturalSpan + 2.4) : maxAllowed;
    } else if (durationSec > startTime + 0.4) {
      lineSpan = Math.min(durationSec - startTime, Math.max(3.5, totalWeight * songSecPerUnit + 1.8));
    } else {
      lineSpan = Math.max(3.0, totalWeight * songSecPerUnit + 1.5);
    }

    const vocalNatural = totalWeight * songSecPerUnit;
    const vocalSpan = Math.min(lineSpan, Math.max(0.35, vocalNatural));
    const tailHoldExtra = Math.max(0, lineSpan - vocalSpan);
    const words: { text: string; startTime: number; endTime: number }[] = [];
    let cursor = startTime;
    for (let ti = 0; ti < tokens.length; ti += 1) {
      const tk = tokens[ti];
      const baseDur = Math.max(0.06, vocalSpan * (tk.weight / totalWeight));
      const isLast = ti === tokens.length - 1;
      const wEnd = isLast ? startTime + lineSpan : cursor + baseDur;
      const clampedEnd = isLast
        ? Math.max(cursor + baseDur, startTime + vocalSpan + Math.min(tailHoldExtra, 3.2))
        : wEnd;
      words.push({ text: tk.text, startTime: cursor, endTime: Math.max(cursor + 0.05, clampedEnd) });
      cursor = wEnd;
    }

    out.push({
      startTime,
      endTime: Math.max(startTime + 0.25, startTime + lineSpan),
      fullText,
      ...(cur.trans ? { trans: cur.trans } : {}),
      ...(cur.untimed ? { untimed: true } : {}),
      isWordSynced: false,
      ...(words.length ? { words } : {}),
    });
  }
  return out;
}

export interface ImmersiveLyricsController {
  readonly isOpen: boolean;
  readonly isStudioOpen: boolean;
  readonly bgMode: ImmersiveBgMode;
  readonly barLyricsEnabled: boolean;
  /** 当处于不透明背景模式（光膜 / 影院 / 悬浮）时为 true，主循环可安全休眠后台 3D WebGL 省电 */
  readonly blocksBackground3D: boolean;
  open(): void;
  close(): void;
  toggle(): void;
  prewarm(): void;
  openStudio(tab?: StudioTabId): void;
  setBgMode(mode: ImmersiveBgMode): void;
  setBarLyricsEnabled(enabled: boolean): void;
  setShowTranslation(enabled: boolean, liveTimeSec?: number): void;
  syncBarLyrics(timeSec: number): void;
  syncAppTheme(theme: "light" | "dark", instant?: boolean): void;
  openMatchPicker(): void;
  exitDesktopStage(): void;
  setCoverPalette(trackId: number | null, coverUrl: string | null, palette: CoverColorProfile | null): void;
  setTrack(opts: {
    track: Track | null;
    lyricSongId?: number | null;
    lines: Lrc[];
    coverUrl: string | null;
    accentHex?: string;
    coverPalette?: CoverColorProfile | null;
    duration?: number;
    staffPolicy?: LyricStaffPolicy;
    showTranslation?: boolean;
  }): void;
  render(timeSec: number, audio?: StageAudioFrame): void;
  /** 托盘深休眠时释放光膜/Pixi 舞台 WebGL 上下文，下次打开沉浸歌词自动重建 */
  hibernate(): void;
  dispose(): void;
}

export interface ImmersiveLyricsHooks {
  onStateChange?: (open: boolean, bgMode: ImmersiveBgMode) => void;
  onBgModeChange?: (bgMode: ImmersiveBgMode, open: boolean, isPreview?: boolean) => void;
  onStudioOpenChange?: (open: boolean) => void;
  onBarLyricsChange?: (enabled: boolean) => void;
  onOffsetChange?: (songId: number, offsetSec: number) => void;
  onManualLyricsApplied?: (songId: number, lines: Lrc[], label: string) => void;
  onManualLyricsReset?: (songId: number) => void;
  onOpenComments?: () => void;
}

export function createImmersiveLyricsController(
  hooksOrCallback?: ((open: boolean) => void) | ImmersiveLyricsHooks,
): ImmersiveLyricsController {
  const hooks: ImmersiveLyricsHooks =
    typeof hooksOrCallback === "function"
      ? { onStateChange: (open) => hooksOrCallback(open) }
      : (hooksOrCallback ?? {});
  let openState = false;
  let studioPrefs: StudioPrefsV1 = loadStudioPrefsSync();
  let previewBgMode: ImmersiveBgMode | null = null;
  let previewPaletteId: OpticalPaletteId | null = null;
  let previewFontId: ImmersiveFontId | null = null;
  let previewCrayonFontId: CrayonStudioFontId | null = null;
  let appliedFontId: ImmersiveFontId = studioPrefs.fontId;
  let crayonHwFontsWarmed = false;
  let studioOpen = false;
  let studioTab: StudioTabId = "backdrop";
  let appThemeOverride: "light" | "dark" | null = null;
  function isAppLightTheme(): boolean {
    if (appThemeOverride !== null) return appThemeOverride === "light";
    return document.documentElement.dataset.darkSurface !== "true";
  }
  let fontsWarmedAll = false;

  let barLyricsEnabled = loadSavedBarLyrics();
  document.body.classList.toggle("bar-lyrics-active", barLyricsEnabled);
  const isCrownEnabled = () => barLyricsEnabled;
  let floatInk: FloatingInkMode = loadSavedFloatInk();
  if (!studioPrefs.floating) {
    const legacyDim = loadSavedFloatNum(LS_FLOAT_BG_ALPHA, DEFAULT_FLOATING_PREFS.dimAlpha, 0, 0.9);
    const legacyText = loadSavedFloatNum(LS_FLOAT_TEXT_ALPHA, DEFAULT_FLOATING_PREFS.textAlpha, 0.35, 1);
    if (legacyDim !== DEFAULT_FLOATING_PREFS.dimAlpha || legacyText !== DEFAULT_FLOATING_PREFS.textAlpha) {
      studioPrefs.floating = {
        ...DEFAULT_FLOATING_PREFS,
        dimAlpha: legacyDim,
        textAlpha: legacyText,
      };
    }
  }
  function getFloatingPrefs(): FloatingStagePrefs {
    return resolveFloatingStagePrefs(studioPrefs);
  }
  function updateFloatingPrefs(patch: Partial<FloatingStagePrefs>, immediate = false): FloatingStagePrefs {
    const next = resolveFloatingStagePrefs({
      ...studioPrefs,
      floating: { ...getFloatingPrefs(), ...patch },
    });
    studioPrefs.floating = next;
    try {
      localStorage.setItem(LS_FLOAT_BG_ALPHA, next.dimAlpha.toFixed(2));
      localStorage.setItem(LS_FLOAT_TEXT_ALPHA, next.textAlpha.toFixed(2));
    } catch {
      /* ignore */
    }
    persistStudioPrefs(studioPrefs, immediate);
    return next;
  }
  let floatPinned = loadSavedFloatPinned();
  let floatFull = false;
  let floatLocked = false;
  let floatTopRevealed = false;
  let floatTempInteractive = false;
  let floatDragging = false;
  const setFloatTempInteractive = (on: boolean) => {
    if (floatTempInteractive !== on) {
      floatTempInteractive = on;
      const bridge = (window as unknown as {
        __WALNUT_WINDOW__?: { setDesktopStageTempInteractive?: (v: boolean) => void };
      }).__WALNUT_WINDOW__;
      bridge?.setDesktopStageTempInteractive?.(on);
    }
  };

  let stagePool: StagePoolManager | null = null;
  let opticalBackdrop: OpticalBackdropRenderer | null = null;
  let opticalFadeKeepAliveUntil = 0;
  let stageLines: StageLine[] = [];
  let hasWordTiming = false;
  let isUntimedTrack = false;
  let currentTrack: Track | null = null;
  let currentSongId: number | null = null;
  let currentLyricSongId: number | null = null;
  let currentDuration = 0;
  let showTranslation = true;
  let userOffsetSec = 0;
  let currentCoverUrl: string | null = null;
  let currentCoverPalette: CoverColorProfile | null = null;
  let currentAccent = "#c8c2b8";
  function effectiveCoverInput(): CoverColorInput {
    return currentCoverPalette ?? currentAccent;
  }
  function coverPaletteSig(pal: CoverColorProfile | null): string {
    if (!pal) return "";
    const q = pal.quadrants ? pal.quadrants.join(",") : "";
    return `${pal.dominant}|${pal.vibrant}|${pal.secondary}|${q}|${pal.isMonochrome ? 1 : 0}`;
  }
  function normalizeCoverUrlKey(url: string | null): string {
    if (!url) return "";
    return url.replace(/^http:\/\//i, "https://").replace(/[?&]param=\d+y\d+/i, "").replace(/[?&]_cors=1/i, "");
  }
  let lastTimeSec = 0;
  let lastAudio: StageAudioFrame = { level: 0, pulse: 0 };
  let lastSubKey = "";
  let matchMenuOpen = false;
  let matchReqSeq = 0;
  let resizeObserver: ResizeObserver | null = null;
  let hudIdleTimer: number | undefined;
  let closeCleanupTimer: number | undefined;
  let scaleRebakeTimer: number | undefined;

  // Optical Motion Driver (smooth dt integration + 4-slot acoustic wave packet pool)
  const RIPPLE_ORIGINS: ReadonlyArray<[number, number]> = [
    [0.06, -0.04],
    [-0.22, 0.12],
    [0.24, -0.14],
    [-0.10, -0.16],
  ];
  const opticalRipples: OpticalRippleSlot[] = Array.from({ length: 4 }, () => ({ x: 0, y: 0, age: 99, strength: 0 }));
  let rippleSlotCursor = 0;
  let rippleOriginCursor = 0;
  let opticalFlowClock = 4.2;
  let opticalLastTickMs = 0;
  let opticalBeatSwell = 0;
  let opticalManualPulse = 0;
  let opticalLastOnsetCount = -1;
  let opticalOnsetCooldown = 0;

  function triggerOpticalBeat(strength = 1.05) {
    const preset = RIPPLE_ORIGINS[rippleOriginCursor % RIPPLE_ORIGINS.length];
    rippleOriginCursor += 1;
    const slot = opticalRipples[rippleSlotCursor];
    rippleSlotCursor = (rippleSlotCursor + 1) % opticalRipples.length;
    slot.x = preset[0];
    slot.y = preset[1];
    slot.age = 0;
    slot.strength = Math.min(1.4, Math.max(0.25, strength));
    opticalManualPulse = Math.max(opticalManualPulse, Math.min(1.25, strength));
    opticalBeatSwell = Math.max(opticalBeatSwell, Math.min(1.25, strength));
    opticalOnsetCooldown = 0.21;
  }

  function stepOpticalDriver(nowMs: number, audio: StageAudioFrame): number {
    const dt = opticalLastTickMs > 0 ? Math.min(0.05, Math.max(0.001, (nowMs - opticalLastTickMs) / 1000)) : 0.016;
    opticalLastTickMs = nowMs;

    const level = Math.min(1, Math.max(0, Number(audio.level) || 0));
    const pulse = Math.min(1.5, Math.max(0, Number(audio.pulse) || 0));
    const onsets = typeof audio.onsets === "number" && Number.isFinite(audio.onsets) ? audio.onsets : -1;

    opticalOnsetCooldown = Math.max(0, opticalOnsetCooldown - dt);
    if (onsets >= 0) {
      if (opticalLastOnsetCount >= 0 && onsets > opticalLastOnsetCount && opticalOnsetCooldown <= 0) {
        triggerOpticalBeat(0.75 + Math.min(0.55, pulse * 0.45 + level * 0.22));
      }
      opticalLastOnsetCount = onsets;
    } else if (pulse > 0.72 && opticalOnsetCooldown <= 0) {
      triggerOpticalBeat(0.68 + pulse * 0.35);
    }

    opticalManualPulse *= Math.exp(-dt / 0.34);
    const rawSwell = Math.min(1.3, Math.max(opticalManualPulse, pulse * 0.96 + Math.max(0, level - 0.32) * 0.35));
    const swellCoeff = rawSwell > opticalBeatSwell ? 1 - Math.exp(-dt / 0.028) : 1 - Math.exp(-dt / 0.36);
    opticalBeatSwell += (rawSwell - opticalBeatSwell) * swellCoeff;

    for (let i = 0; i < opticalRipples.length; i += 1) {
      if (opticalRipples[i].age < 3.0) opticalRipples[i].age += dt;
    }

    const baseSpeed = studioPrefs.optical.lightSpeed;
    const boost = studioPrefs.optical.audioFlowBoost;
    const flowAccel = 1.0 + (level * 0.35 + opticalBeatSwell * 0.55) * boost;
    opticalFlowClock += dt * baseSpeed * flowAccel;
    return dt;
  }

  function effectiveBgMode(): ImmersiveBgMode {
    return previewBgMode ?? studioPrefs.bgMode;
  }

  function effectivePaletteId(): OpticalPaletteId {
    return previewPaletteId ?? studioPrefs.optical.paletteId;
  }

  /** 最终送入动效引擎的对齐时间 = 高精度锁相时钟 + 单曲用户微调（时钟已补偿 outputLatency，仅保留 15ms 视觉跟手） */
  function alignedStageTime(rawSec: number): number {
    const leadSec = hasWordTiming ? 0.015 : 0.03;
    return Math.max(0, rawSec + leadSec + userOffsetSec);
  }

  const overlay = document.createElement("section");
  overlay.id = "immersive-lyrics";
  overlay.className = "imm-overlay";
  overlay.setAttribute("aria-label", "沉浸式电影歌词");
  overlay.hidden = true;
  overlay.style.setProperty("--imm-lyric-scale", studioPrefs.lyricScale.toFixed(2));

  const waterBgCardHtml =
    `<button type="button" class="imm-bg-card" data-bg-card="water" aria-pressed="false" hidden>` +
      `<span class="imm-bg-thumb">` +
        `<span class="imm-bg-preview-tag" aria-hidden="true">预览</span>` +
        `<span class="imm-bg-check" aria-hidden="true">✓</span>` +
      `</span>` +
      `<span class="imm-bg-card-meta"><strong>水面</strong><small>物理水波折射</small></span>` +
    `</button>`;

  const bgCardsHtml =
    waterBgCardHtml +
    BACKDROP_REGISTRY.map(
      (b) =>
        `<button type="button" class="imm-bg-card" data-bg-card="${b.id}" aria-pressed="${String(studioPrefs.bgMode === b.id)}">` +
          `<span class="imm-bg-thumb"${b.previewCss ? ` style="background:${b.previewCss}"` : ""}>` +
            `<span class="imm-bg-preview-tag" aria-hidden="true">预览</span>` +
            `<span class="imm-bg-check" aria-hidden="true">✓</span>` +
          `</span>` +
          `<span class="imm-bg-card-meta"><strong>${b.name}</strong><small>${b.subtitle}</small></span>` +
        `</button>`,
    ).join("");

  const paletteItemsHtml = OPTICAL_PALETTE_LIST.map((p) => {
    if (p.id === "cover") {
      return (
        `<button type="button" class="imm-pal-chip is-cover-card" data-opt-palette="cover" aria-pressed="${String(studioPrefs.optical.paletteId === "cover")}">` +
          `<span class="imm-pal-dot" data-pal-dot="cover" style="background:${p.swatchCss}"></span>` +
          `<span class="imm-pal-copy">` +
            `<span class="imm-pal-title-row"><strong>跟随封面</strong><em class="imm-pal-mode-badge" data-cover-mode-badge>${isAppLightTheme() ? "水彩浅底" : "流光暗底"}</em></span>` +
            `<span class="imm-pal-desc">随专辑主色自适应，并随播放器主题切换明暗</span>` +
          `</span>` +
        `</button>`
      );
    }
    return (
      `<button type="button" class="imm-pal-chip" data-opt-palette="${p.id}" aria-pressed="${String(studioPrefs.optical.paletteId === p.id)}">` +
        `<span class="imm-pal-dot" data-pal-dot="${p.id}" style="background:${p.swatchCss}"></span>` +
        `<span>${p.name}</span>` +
      `</button>`
    );
  }).join("");

  const motionCardsHtml = LYRIC_STAGE_REGISTRY.map(
    (m) =>
      `<button type="button" class="imm-motion-card" data-motion-id="${m.id}" aria-pressed="${String(studioPrefs.motionStyleId === m.id)}">` +
        `<span class="imm-motion-card-top"><strong>${m.name}</strong><span class="imm-motion-tag">${m.enName}</span></span>` +
        `<small>${m.description}</small>` +
      `</button>`,
  ).join("");

  const crayonHwFontCardsHtml = CRAYON_HW_FONT_META.map(
    (f) =>
      `<button type="button" class="imm-font-card is-crayon-hw" role="menuitemradio" data-font-id="${f.id}" aria-checked="false">` +
        `<span class="imm-font-card-main">` +
          `<span class="imm-font-card-name">${f.name}</span>` +
          `<span class="imm-font-card-spec" style="font-family:'${f.family}', 'MiSans', sans-serif">${f.specimen}</span>` +
        `</span>` +
        `<span class="imm-font-card-right">` +
          `<span class="imm-font-preview-tag" aria-hidden="true">预览</span>` +
          `<span class="imm-font-check" aria-hidden="true">✓</span>` +
        `</span>` +
      `</button>`,
  ).join("");

  const fontCardsHtml = FONT_PRESETS.map(
    (p) =>
      `<button type="button" class="imm-font-card" role="menuitemradio" data-font-id="${p.id}" aria-checked="${String(p.id === studioPrefs.fontId)}">` +
        `<span class="imm-font-card-main">` +
          `<span class="imm-font-card-name">${p.name}</span>` +
          `<span class="imm-font-card-spec" style="font-family:${p.stack.replace(/"/g, "'")}">${p.specimen}</span>` +
        `</span>` +
        `<span class="imm-font-card-right">` +
          `<span class="imm-font-preview-tag" aria-hidden="true">预览</span>` +
          `<span class="imm-font-check" aria-hidden="true">✓</span>` +
        `</span>` +
      `</button>`,
  ).join("");

  const hasDesktopBridge = () =>
    Boolean(
      (window as unknown as { __WALNUT_WINDOW__?: { setDesktopStage?: unknown } }).__WALNUT_WINDOW__?.setDesktopStage,
    );

  const colorPresetsHtml = LYRIC_COLOR_PRESETS.map((p) => {
    const triad =
      p.id === "cover"
        ? `<span class="imm-preset-orb is-cover-orb" data-color-cover-dot></span>`
        : `<span class="imm-preset-triad" aria-hidden="true">` +
            p.swatches.map((hex) => `<i style="background:${hex}"></i>`).join("") +
          `</span>`;
    return (
      `<button type="button" class="imm-color-preset-card${p.id === "cover" ? " is-cover-preset" : ""}" data-color-preset="${p.id}" aria-pressed="false">` +
        triad +
        `<span class="imm-preset-name">${p.name}</span>` +
      `</button>`
    );
  }).join("");

  const crayonColorPresetsHtml = CRAYON_COLOR_PRESETS.map((p) => {
    const triad =
      p.id === "cover"
        ? `<span class="imm-preset-orb is-cover-orb" data-crayon-cover-dot></span>`
        : `<span class="imm-preset-triad" aria-hidden="true">` +
            p.swatches.map((hex) => `<i style="background:${hex}"></i>`).join("") +
          `</span>`;
    return (
      `<button type="button" class="imm-color-preset-card${p.id === "cover" ? " is-cover-preset" : ""}" data-crayon-color-preset="${p.id}" aria-pressed="false">` +
        triad +
        `<span class="imm-preset-name">${p.name}</span>` +
      `</button>`
    );
  }).join("");

  const colorSlotsHtml = LYRIC_COLOR_SLOTS.map(
    (s) =>
      `<button type="button" class="imm-color-well" data-color-slot="${s.key}" aria-expanded="false" title="${s.label} · ${s.hint}">` +
        `<span class="imm-well-orb-wrap">` +
          `<span class="imm-well-orb" data-color-dot="${s.key}"></span>` +
          `<i class="imm-well-custom-pip" aria-hidden="true"></i>` +
        `</span>` +
        `<span class="imm-well-name">${s.shortLabel}</span>` +
      `</button>`,
  ).join("");

  const quickSwatchesHtml = IMM_QUICK_SWATCHES.map(
    (hex) => `<button type="button" class="imm-hsv-qdot" data-hsv-quick="${hex}" style="background:${hex}" aria-label="快捷颜色 ${hex}"></button>`,
  ).join("");

  const optInit = studioPrefs.optical;
  const floatInit = getFloatingPrefs();

  overlay.innerHTML =
    `<div class="imm-backdrop"><div class="imm-cover-glow" id="imm-cover-glow"></div></div>` +
    `<div class="imm-optical-host" id="imm-optical-host" aria-hidden="true"></div>` +
    `<div class="imm-float-veil" id="imm-float-veil" aria-hidden="true"></div>` +
    `<div class="imm-canvas-host" id="imm-canvas-host"></div>` +
    `<div class="imm-untimed-view" id="imm-untimed-view" hidden>` +
      `<div class="imm-untimed-banner">` +
        `<span class="imm-untimed-pill">纯文本歌词 · 上下滑动浏览</span>` +
        `<button type="button" class="imm-untimed-match-btn" id="imm-untimed-match-btn">联网换词</button>` +
      `</div>` +
      `<div class="imm-untimed-scroll" id="imm-untimed-scroll" tabindex="0" aria-label="纯文本歌词阅读区"></div>` +
    `</div>` +
    `<button type="button" class="imm-float-unlock-pill" id="imm-float-unlock" aria-label="解除桌面悬浮穿透">🔓 解除穿透</button>` +
    `<header class="imm-hud">` +
      `<div class="imm-track-pill" id="imm-track-pill">` +
        `<span class="imm-thumb-fallback" id="imm-thumb-fallback" aria-hidden="true"><i></i></span>` +
        `<img class="imm-thumb" id="imm-thumb" alt="" hidden />` +
        `<div class="imm-meta">` +
          `<div class="imm-title" id="imm-title">未在播放</div>` +
          `<div class="imm-sub"><span id="imm-artist">待选曲目</span><span class="imm-mode-tag" id="imm-mode-tag" hidden>LRC</span></div>` +
        `</div>` +
      `</div>` +
      `<div class="imm-hud-drag-gap" id="imm-hud-drag-gap" aria-hidden="true"></div>` +
      `<div class="imm-actions">` +
        `<div class="imm-offset-group" title="单曲歌词时轴微调（每次 ±0.1 秒：偏早点 −，偏晚点 +，点中间归零）">` +
          `<button type="button" class="imm-offset-btn" id="imm-off-minus" aria-label="歌词延后 0.1 秒">−</button>` +
          `<button type="button" class="imm-offset-val" id="imm-off-reset" title="点击归零">0.0s</button>` +
          `<button type="button" class="imm-offset-btn" id="imm-off-plus" aria-label="歌词提前 0.1 秒">+</button>` +
        `</div>` +
        `<span class="imm-sep" aria-hidden="true"></span>` +
        `<div class="imm-match-picker">` +
          `<button type="button" class="imm-btn" id="imm-match-trigger" aria-haspopup="dialog" aria-expanded="false" title="手动搜索并切换其他平台逐字/同步歌词">换词</button>` +
          `<div class="imm-match-menu" id="imm-match-menu" role="dialog" aria-label="手动匹配歌词" hidden>` +
            `<form class="imm-match-form" id="imm-match-form">` +
              `<input type="search" class="imm-match-input" id="imm-match-input" placeholder="输入歌名 / 歌手手动搜词…" autocomplete="off" />` +
              `<button type="submit" class="imm-match-go">搜词</button>` +
            `</form>` +
            `<div class="imm-match-head">` +
              `<span class="imm-match-status" id="imm-match-status">正在搜索全平台候选歌词…</span>` +
              `<button type="button" class="imm-match-reset" id="imm-match-reset" hidden>恢复自动</button>` +
            `</div>` +
            `<div class="imm-match-list" id="imm-match-list"></div>` +
          `</div>` +
        `</div>` +
        `<button type="button" class="imm-btn" id="imm-comment-btn" title="查看歌曲评论">乐评</button>` +
        `<button type="button" class="imm-btn imm-sub-btn" id="imm-sub-toggle" aria-pressed="${String(barLyricsEnabled)}" title="显示或隐藏底部播放栏歌词"><i class="imm-btn-dot" aria-hidden="true"></i>字幕</button>` +
        `<button type="button" class="imm-btn imm-studio-trigger" id="imm-studio-trigger" aria-haspopup="dialog" aria-expanded="false" title="打开词幕外观工坊（背景 · 动效 · 字体）">` +
          `<span class="imm-studio-star" aria-hidden="true">✦</span>` +
          `<span>外观</span>` +
        `</button>` +
        `<span class="imm-sep" aria-hidden="true"></span>` +
        `<button type="button" class="imm-btn imm-btn-close" id="imm-close-btn" title="退出词幕 (ESC)" aria-label="退出词幕">×</button>` +
      `</div>` +
    `</header>` +
    `<aside class="imm-studio-drawer" id="imm-studio-drawer" role="dialog" aria-label="词幕外观工坊" hidden>` +
      `<div class="imm-studio-head">` +
        `<div class="imm-studio-title"><strong>词幕外观</strong><span>STAGE STUDIO</span></div>` +
        `<button type="button" class="imm-studio-close" id="imm-studio-close" aria-label="关闭外观工坊">×</button>` +
      `</div>` +
      `<div class="imm-studio-tabs" id="imm-studio-tabs" role="tablist" aria-label="外观工坊分页">` +
        `<span class="imm-studio-tab-slider" id="imm-studio-tab-slider" aria-hidden="true"></span>` +
        `<button type="button" class="imm-studio-tab" role="tab" data-studio-tab="backdrop" aria-selected="true">背景</button>` +
        `<button type="button" class="imm-studio-tab" role="tab" data-studio-tab="motion" aria-selected="false">动效</button>` +
        `<button type="button" class="imm-studio-tab" role="tab" data-studio-tab="type" aria-selected="false">字体</button>` +
      `</div>` +
      `<div class="imm-studio-body">` +
        `<section class="imm-studio-pane" id="imm-pane-backdrop" data-studio-pane="backdrop">` +
          `<div class="imm-st-label-row"><span class="imm-st-label">背景材质 · 悬停可实时预览</span></div>` +
          `<div class="imm-bg-grid" id="imm-bg-grid">${bgCardsHtml}</div>` +
          `<div class="imm-float-studio-panel" id="imm-float-studio-panel" hidden>` +
            `<div class="imm-st-label-row">` +
              `<span class="imm-st-label">悬浮画布调校 · FLOATING</span>` +
              `<button type="button" class="imm-st-mini-btn" id="imm-float-reset" title="恢复桌面悬浮默认参数">恢复默认</button>` +
            `</div>` +
            `<div class="imm-opt-sliders">` +
              `<label class="imm-st-slider" title="为整个透明悬浮窗口铺上一层中性暗幕（0% 为纯透桌面，90% 为近黑影院幕）"><span>桌面压暗 <output data-float-out="dimAlpha">${Math.round(floatInit.dimAlpha * 100)}%</output></span><input type="range" data-float-key="dimAlpha" min="0" max="90" step="1" value="${Math.round(floatInit.dimAlpha * 100)}" /></label>` +
              `<label class="imm-st-slider" title="仅沿窗口四周柔和压暗形成电影暗角，中央桌面保持通透"><span>四周暗角 <output data-float-out="vignette">${Math.round(floatInit.vignette * 100)}%</output></span><input type="range" data-float-key="vignette" min="0" max="100" step="1" value="${Math.round(floatInit.vignette * 100)}" /></label>` +
              `<label class="imm-st-slider" title="仅调节底部小胶囊底板透明度，歌词与图标始终清晰；悬停会自动微亮便于操作"><span>小胶囊底透 <output data-float-out="barAlpha">${Math.round(floatInit.barAlpha * 100)}%</output></span><input type="range" data-float-key="barAlpha" min="0" max="100" step="1" value="${Math.round(floatInit.barAlpha * 100)}" /></label>` +
              `<label class="imm-st-slider" title="调节桌面悬浮歌词整体不透明度"><span>歌词不透明 <output data-float-out="textAlpha">${Math.round(floatInit.textAlpha * 100)}%</output></span><input type="range" data-float-key="textAlpha" min="35" max="100" step="1" value="${Math.round(floatInit.textAlpha * 100)}" /></label>` +
            `</div>` +
          `</div>` +
          `<div class="imm-opt-pal-block" id="imm-opt-pal-block">` +
            `<div class="imm-st-label-row">` +
              `<span class="imm-st-label">光膜调校 · OPTIC FILM</span>` +
              `<div class="imm-st-mini-actions">` +
                `<button type="button" class="imm-st-mini-btn" id="imm-opt-beat" title="模拟敲击一拍鼓点，观察膜面起伏与等高丝纹显影">试拍</button>` +
                `<button type="button" class="imm-st-mini-btn" id="imm-opt-reset" title="恢复光膜出厂默认参数">恢复默认</button>` +
              `</div>` +
            `</div>` +
            `<div class="imm-pal-grid" id="imm-pal-grid">${paletteItemsHtml}</div>` +
          `</div>` +
          `<div class="imm-color-studio" id="imm-color-studio">` +
            `<div class="imm-st-label-row">` +
              `<span class="imm-st-label">歌词色彩 · PALETTE</span>` +
              `<button type="button" class="imm-st-mini-btn imm-color-restore-btn" id="imm-color-reset" title="全部恢复跟随当前封面配色" hidden>↺ 还原</button>` +
            `</div>` +
            `<div class="imm-color-presets" id="imm-color-presets">${colorPresetsHtml}</div>` +
            `<div class="imm-color-presets" id="imm-crayon-color-presets" hidden>${crayonColorPresetsHtml}</div>` +
            `<div class="imm-color-dock" id="imm-color-slots" role="group" aria-label="词幕部位选色">${colorSlotsHtml}</div>` +
            `<div class="imm-hsv-drawer" id="imm-hsv-drawer" aria-hidden="true">` +
              `<div class="imm-hsv-drawer-inner">` +
                `<div class="imm-hsv-card" id="imm-hsv-card">` +
                  `<div class="imm-hsv-head">` +
                    `<span class="imm-hsv-title" id="imm-hsv-title">主唱歌词</span>` +
                    `<div class="imm-hsv-head-ops">` +
                      `<button type="button" class="imm-hsv-slot-reset" id="imm-hsv-slot-reset" hidden>↺ 跟随封面</button>` +
                      `<button type="button" class="imm-hsv-close" id="imm-hsv-close" aria-label="收回调色板">×</button>` +
                    `</div>` +
                  `</div>` +
                  `<div class="imm-hsv-sv" id="imm-hsv-sv">` +
                    `<canvas class="imm-hsv-sv-canvas" id="imm-hsv-sv-canvas" width="280" height="140"></canvas>` +
                    `<span class="imm-hsv-sv-knob" id="imm-hsv-sv-knob"></span>` +
                  `</div>` +
                  `<div class="imm-hsv-hue" id="imm-hsv-hue">` +
                    `<span class="imm-hsv-hue-thumb" id="imm-hsv-hue-thumb"></span>` +
                  `</div>` +
                  `<div class="imm-hsv-foot">` +
                    `<span class="imm-hsv-preview" id="imm-hsv-preview"></span>` +
                    `<input type="text" class="imm-hsv-hex" id="imm-hsv-hex" maxlength="7" spellcheck="false" autocomplete="off" aria-label="HEX 色值" />` +
                    `<div class="imm-hsv-quicks" id="imm-hsv-quicks">${quickSwatchesHtml}</div>` +
                  `</div>` +
                `</div>` +
              `</div>` +
            `</div>` +
          `</div>` +
          `<div class="imm-opt-panel" id="imm-opt-panel">` +
            `<div class="imm-opt-shape-seg" id="imm-opt-shape-seg" role="group" aria-label="镀膜流态">` +
              `<button type="button" class="imm-opt-shape-btn" data-opt-shape="0" aria-pressed="${String(optInit.surfaceShape === 0)}">流丝镀膜</button>` +
              `<button type="button" class="imm-opt-shape-btn" data-opt-shape="1" aria-pressed="${String(optInit.surfaceShape === 1)}">非球面透镜</button>` +
              `<button type="button" class="imm-opt-shape-btn" data-opt-shape="2" aria-pressed="${String(optInit.surfaceShape === 2)}">柱面棱镜</button>` +
            `</div>` +
            `<div class="imm-opt-sliders">` +
              `<label class="imm-st-slider"><span>等高丝纹显影 <output data-opt-out="contourStrength">${optInit.contourStrength.toFixed(2)}</output></span><input type="range" data-opt-key="contourStrength" min="0" max="1.4" step="0.02" value="${optInit.contourStrength}" /></label>` +
              `<label class="imm-st-slider"><span>镀膜干涉色度 <output data-opt-out="iridescence">${optInit.iridescence.toFixed(2)}</output></span><input type="range" data-opt-key="iridescence" min="0" max="1" step="0.02" value="${optInit.iridescence}" /></label>` +
              `<div class="imm-st-slider-block">` +
                `<label class="imm-st-slider"><span>流丝基础速度 <output data-opt-out="lightSpeed">${optInit.lightSpeed.toFixed(2)}×</output></span><input type="range" data-opt-key="lightSpeed" min="0" max="2" step="0.05" value="${optInit.lightSpeed}" /></label>` +
                `<div class="imm-speed-chips" id="imm-speed-chips">` +
                  `<button type="button" class="imm-chip-pill" data-opt-speed="0.25">0.25×</button>` +
                  `<button type="button" class="imm-chip-pill" data-opt-speed="0.60">0.60×</button>` +
                  `<button type="button" class="imm-chip-pill" data-opt-speed="1.00">1.0×</button>` +
                  `<button type="button" class="imm-chip-pill" data-opt-speed="1.50">1.5×</button>` +
                `</div>` +
              `</div>` +
              `<label class="imm-st-slider"><span>光场曝光强度 <output data-opt-out="lightExposure">${optInit.lightExposure.toFixed(2)}</output></span><input type="range" data-opt-key="lightExposure" min="0.4" max="1.7" step="0.02" value="${optInit.lightExposure}" /></label>` +
              `<label class="imm-st-slider"><span>鼓点曲面起伏 <output data-opt-out="beatUndulation">${optInit.beatUndulation.toFixed(2)}</output></span><input type="range" data-opt-key="beatUndulation" min="0" max="1.6" step="0.05" value="${optInit.beatUndulation}" /></label>` +
              `<label class="imm-st-slider"><span>声压波浪涟漪 <output data-opt-out="beatRipple">${optInit.beatRipple.toFixed(2)}</output></span><input type="range" data-opt-key="beatRipple" min="0" max="1.5" step="0.05" value="${optInit.beatRipple}" /></label>` +
            `</div>` +
            `<div class="imm-opt-adv-section">` +
              `<div class="imm-opt-adv-head"><span>光学高级微调</span><span class="imm-opt-adv-hint">密度 · 膜厚 · 微晶 · 联动</span></div>` +
              `<div class="imm-opt-sliders imm-opt-adv-body">` +
                `<label class="imm-st-slider"><span>等高丝纹密度 <output data-opt-out="contourDensity">${Math.round(optInit.contourDensity)}</output></span><input type="range" data-opt-key="contourDensity" min="8" max="36" step="1" value="${optInit.contourDensity}" /></label>` +
                `<label class="imm-st-slider"><span>薄膜厚度 <output data-opt-out="filmThickness">${Math.round(optInit.filmThickness)} nm</output></span><input type="range" data-opt-key="filmThickness" min="280" max="740" step="5" value="${optInit.filmThickness}" /></label>` +
                `<label class="imm-st-slider"><span>磨砂微晶粒度 <output data-opt-out="facetSize">${optInit.facetSize.toFixed(1)} px</output></span><input type="range" data-opt-key="facetSize" min="2.2" max="7.5" step="0.1" value="${optInit.facetSize}" /></label>` +
                `<label class="imm-st-slider"><span>微晶星芒强度 <output data-opt-out="facetSparkle">${optInit.facetSparkle.toFixed(2)}</output></span><input type="range" data-opt-key="facetSparkle" min="0" max="1.4" step="0.02" value="${optInit.facetSparkle}" /></label>` +
                `<label class="imm-st-slider"><span>播歌联动加速 <output data-opt-out="audioFlowBoost">${optInit.audioFlowBoost.toFixed(2)}</output></span><input type="range" data-opt-key="audioFlowBoost" min="0" max="1.5" step="0.05" value="${optInit.audioFlowBoost}" /></label>` +
              `</div>` +
            `</div>` +
          `</div>` +
          `<div class="imm-bg-note" id="imm-bg-note" hidden>当前为封面柔焦暗幕 / 3D 透视承载；悬停上方「光膜」卡片即可实时预览流动暗房光学镀膜。</div>` +
        `</section>` +
        `<section class="imm-studio-pane" id="imm-pane-motion" data-studio-pane="motion" hidden>` +
          `<div class="imm-st-label-row"><span class="imm-st-label">歌词动效风格 · MOTION STYLE</span></div>` +
          `<div class="imm-motion-grid" id="imm-motion-grid">${motionCardsHtml}</div>` +
          `<div class="imm-st-divider"></div>` +
          `<div class="imm-st-label-row">` +
            `<span class="imm-st-label">自定义画面比例 · SCALE</span>` +
            `<button type="button" class="imm-st-mini-btn" id="imm-scale-reset">还原 100%</button>` +
          `</div>` +
          `<div class="imm-st-slider-block">` +
            `<label class="imm-st-slider"><span>歌词动效缩放 <output id="imm-scale-out">${Math.round(studioPrefs.lyricScale * 100)}%</output></span><input type="range" id="imm-scale-range" min="75" max="150" step="1" value="${Math.round(studioPrefs.lyricScale * 100)}" /></label>` +
            `<div class="imm-speed-chips" id="imm-scale-chips">` +
              `<button type="button" class="imm-chip-pill" data-lyric-scale="0.85">85%</button>` +
              `<button type="button" class="imm-chip-pill" data-lyric-scale="1.00">100%</button>` +
              `<button type="button" class="imm-chip-pill" data-lyric-scale="1.20">120%</button>` +
              `<button type="button" class="imm-chip-pill" data-lyric-scale="1.35">135%</button>` +
            `</div>` +
          `</div>` +
          `<div class="imm-crayon-motion-panel" id="imm-crayon-motion-panel" hidden>` +
            `<div class="imm-st-label-row">` +
              `<span class="imm-st-label">蜡笔舞台调校 · CRAYON</span>` +
              `<button type="button" class="imm-st-mini-btn" id="imm-crayon-reset">恢复默认</button>` +
            `</div>` +
            `<div class="imm-opt-sliders">` +
              `<label class="imm-st-slider"><span>水波折射 <output data-crayon-out="rippleStrength">1.00</output></span><input type="range" data-crayon-key="rippleStrength" min="0" max="1.8" step="0.05" value="1.0" /></label>` +
              `<label class="imm-st-slider"><span>水底散开 <output data-crayon-out="scatterStrength">1.00</output></span><input type="range" data-crayon-key="scatterStrength" min="0" max="1.8" step="0.05" value="1.0" /></label>` +
              `<label class="imm-st-slider"><span>蜡笔毛边 <output data-crayon-out="waxRoughness">1.00</output></span><input type="range" data-crayon-key="waxRoughness" min="0.35" max="1.8" step="0.05" value="1.0" /></label>` +
              `<label class="imm-st-slider"><span>光学景深 <output data-crayon-out="dofStrength">1.00</output></span><input type="range" data-crayon-key="dofStrength" min="0.35" max="1.8" step="0.05" value="1.0" /></label>` +
            `</div>` +
          `</div>` +
        `</section>` +
        `<section class="imm-studio-pane" id="imm-pane-type" data-studio-pane="type" hidden>` +
          `<div class="imm-st-label-row"><span class="imm-st-label" id="imm-type-label">歌词字体 · 悬停粒子重构预览</span></div>` +
          `<div class="imm-crayon-font-section" id="imm-crayon-font-section" role="menu" aria-label="手写蜡笔字体" hidden>${crayonHwFontCardsHtml}</div>` +
          `<div class="imm-crayon-font-divider" id="imm-crayon-font-divider" hidden><span>印刷字体</span></div>` +
          `<div class="imm-font-list" id="imm-font-list" role="menu" aria-label="歌词字体风格">${fontCardsHtml}</div>` +
        `</section>` +
      `</div>` +
    `</aside>` +
    `<div class="imm-float-bar" id="imm-float-bar" aria-label="透明桌面悬浮调节">` +
      `<span class="imm-float-grip" id="imm-float-grip" title="按住此处或歌词空白处拖动位置">⋮⋮ 拖动</span>` +
      `<span class="imm-sep" aria-hidden="true"></span>` +
      `<div class="imm-ink-seg" role="group" aria-label="壁纸适配字色">` +
        `<button type="button" class="imm-ink-btn" data-float-ink="light" aria-pressed="${String(floatInk === "light")}" title="纯白发光排印（适配深色 / 暗调壁纸）">○ 白字</button>` +
        `<button type="button" class="imm-ink-btn" data-float-ink="dark" aria-pressed="${String(floatInk === "dark")}" title="印刷碳黑排印（适配浅色 / 亮白壁纸）">● 黑字</button>` +
      `</div>` +
      `<span class="imm-sep" aria-hidden="true"></span>` +
      `<button type="button" class="imm-btn" id="imm-float-tune" aria-pressed="false" title="在右侧外观工坊调校桌面压暗、四周暗角与小胶囊底透">调光</button>` +
      `<span class="imm-sep imm-float-desk-only" aria-hidden="true"></span>` +
      `<button type="button" class="imm-btn imm-float-desk-only" id="imm-float-pin" aria-pressed="${String(floatPinned)}" title="切换始终置顶于桌面窗口之上">置顶</button>` +
      `<button type="button" class="imm-btn imm-float-desk-only" id="imm-float-full" aria-pressed="false" title="一键铺满桌面工作区 / 还原原尺寸">铺满</button>` +
      `<button type="button" class="imm-btn imm-float-desk-only" id="imm-float-lock" title="锁定鼠标穿透（移至顶部边缘可随时呼出并解锁）">🔒 穿透</button>` +
    `</div>`;

  document.body.appendChild(overlay);

  const coverGlowEl = overlay.querySelector<HTMLElement>("#imm-cover-glow")!;
  const opticalHost = overlay.querySelector<HTMLElement>("#imm-optical-host")!;
  const canvasHost = overlay.querySelector<HTMLElement>("#imm-canvas-host")!;
  const untimedViewEl = overlay.querySelector<HTMLElement>("#imm-untimed-view")!;
  const untimedScrollEl = overlay.querySelector<HTMLElement>("#imm-untimed-scroll")!;
  const untimedMatchBtn = overlay.querySelector<HTMLButtonElement>("#imm-untimed-match-btn")!;
  const offsetGroupEl = overlay.querySelector<HTMLElement>(".imm-offset-group");
  untimedScrollEl.addEventListener(
    "scroll",
    () => {
      untimedViewEl.classList.toggle("is-scrolled", untimedScrollEl.scrollTop > 32);
    },
    { passive: true },
  );
  const floatUnlockBtn = overlay.querySelector<HTMLButtonElement>("#imm-float-unlock")!;
  const floatBarEl = overlay.querySelector<HTMLElement>("#imm-float-bar")!;
  const floatGripEl = overlay.querySelector<HTMLElement>("#imm-float-grip")!;
  const floatTuneBtn = overlay.querySelector<HTMLButtonElement>("#imm-float-tune")!;
  const floatStudioPanelEl = overlay.querySelector<HTMLElement>("#imm-float-studio-panel")!;
  const floatResetBtn = overlay.querySelector<HTMLButtonElement>("#imm-float-reset")!;
  const floatPinBtn = overlay.querySelector<HTMLButtonElement>("#imm-float-pin")!;
  const floatFullBtn = overlay.querySelector<HTMLButtonElement>("#imm-float-full")!;
  const floatLockBtn = overlay.querySelector<HTMLButtonElement>("#imm-float-lock")!;
  const thumbFallbackEl = overlay.querySelector<HTMLElement>("#imm-thumb-fallback")!;
  const thumbEl = overlay.querySelector<HTMLImageElement>("#imm-thumb")!;
  const titleEl = overlay.querySelector<HTMLElement>("#imm-title")!;
  const artistEl = overlay.querySelector<HTMLElement>("#imm-artist")!;
  const modeTagEl = overlay.querySelector<HTMLElement>("#imm-mode-tag")!;
  const matchTrigger = overlay.querySelector<HTMLButtonElement>("#imm-match-trigger")!;
  const matchMenu = overlay.querySelector<HTMLElement>("#imm-match-menu")!;
  const matchForm = overlay.querySelector<HTMLFormElement>("#imm-match-form")!;
  const matchInput = overlay.querySelector<HTMLInputElement>("#imm-match-input")!;
  const matchStatusEl = overlay.querySelector<HTMLElement>("#imm-match-status")!;
  const matchResetBtn = overlay.querySelector<HTMLButtonElement>("#imm-match-reset")!;
  const matchListEl = overlay.querySelector<HTMLElement>("#imm-match-list")!;
  const subToggleBtn = overlay.querySelector<HTMLButtonElement>("#imm-sub-toggle")!;
  const commentBtn = overlay.querySelector<HTMLButtonElement>("#imm-comment-btn");
  commentBtn?.addEventListener("click", () => {
    if (studioOpen) setStudioOpen(false);
    hooks.onOpenComments?.();
  });
  const studioTrigger = overlay.querySelector<HTMLButtonElement>("#imm-studio-trigger")!;
  const studioDrawer = overlay.querySelector<HTMLElement>("#imm-studio-drawer")!;
  const studioCloseBtn = overlay.querySelector<HTMLButtonElement>("#imm-studio-close")!;
  const studioTabsEl = overlay.querySelector<HTMLElement>("#imm-studio-tabs")!;
  const studioTabSlider = overlay.querySelector<HTMLElement>("#imm-studio-tab-slider")!;
  const bgGridEl = overlay.querySelector<HTMLElement>("#imm-bg-grid")!;
  const optPalBlockEl = overlay.querySelector<HTMLElement>("#imm-opt-pal-block")!;
  const optPanelEl = overlay.querySelector<HTMLElement>("#imm-opt-panel")!;
  const bgNoteEl = overlay.querySelector<HTMLElement>("#imm-bg-note")!;
  const palGridEl = overlay.querySelector<HTMLElement>("#imm-pal-grid")!;
  const colorPresetsEl = overlay.querySelector<HTMLElement>("#imm-color-presets")!;
  const crayonColorPresetsEl = overlay.querySelector<HTMLElement>("#imm-crayon-color-presets")!;
  const colorSlotsEl = overlay.querySelector<HTMLElement>("#imm-color-slots")!;
  const colorResetBtn = overlay.querySelector<HTMLButtonElement>("#imm-color-reset")!;
  const crayonMotionPanelEl = overlay.querySelector<HTMLElement>("#imm-crayon-motion-panel")!;
  const crayonResetBtn = overlay.querySelector<HTMLButtonElement>("#imm-crayon-reset")!;
  const typeLabelEl = overlay.querySelector<HTMLElement>("#imm-type-label")!;
  const crayonFontSectionEl = overlay.querySelector<HTMLElement>("#imm-crayon-font-section")!;
  const crayonFontDividerEl = overlay.querySelector<HTMLElement>("#imm-crayon-font-divider")!;
  const hsvDrawerEl = overlay.querySelector<HTMLElement>("#imm-hsv-drawer")!;
  const hsvTitleEl = overlay.querySelector<HTMLElement>("#imm-hsv-title")!;
  const hsvSlotResetBtn = overlay.querySelector<HTMLButtonElement>("#imm-hsv-slot-reset")!;
  const hsvCloseBtn = overlay.querySelector<HTMLButtonElement>("#imm-hsv-close")!;
  const hsvSvBoxEl = overlay.querySelector<HTMLElement>("#imm-hsv-sv")!;
  const hsvSvCanvas = overlay.querySelector<HTMLCanvasElement>("#imm-hsv-sv-canvas")!;
  const hsvSvCtx = hsvSvCanvas.getContext("2d");
  const hsvSvKnobEl = overlay.querySelector<HTMLElement>("#imm-hsv-sv-knob")!;
  const hsvHueBarEl = overlay.querySelector<HTMLElement>("#imm-hsv-hue")!;
  const hsvHueThumbEl = overlay.querySelector<HTMLElement>("#imm-hsv-hue-thumb")!;
  const hsvPreviewEl = overlay.querySelector<HTMLElement>("#imm-hsv-preview")!;
  const hsvHexInput = overlay.querySelector<HTMLInputElement>("#imm-hsv-hex")!;
  const hsvQuicksEl = overlay.querySelector<HTMLElement>("#imm-hsv-quicks")!;
  let activeColorSlot: LyricColorSlotKey | null = null;
  let activeSlotHsv = { h: 36, s: 0.35, v: 0.96 };
  const resolvedSlotHexMap: Record<LyricColorSlotKey, string> = {
    ink: "#f8f0df",
    accent: "#f5c27b",
    dim: "#a89882",
    watermark: "#d9a96c",
    motif: "#e8b46d",
  };

  function immHexToRgb(hex: string): [number, number, number] | null {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function immRgbToHex(r: number, g: number, b: number): string {
    return "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
  }
  function immRgbToHsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
    const rn = r / 255, gn = g / 255, bn = b / 255;
    const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn), d = max - min;
    let h = 0;
    if (d > 1e-6) {
      if (max === rn) h = ((gn - bn) / d) % 6;
      else if (max === gn) h = (bn - rn) / d + 2;
      else h = (rn - gn) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return { h, s: max <= 1e-6 ? 0 : d / max, v: max };
  }
  function immHsvToRgb(h: number, s: number, v: number): [number, number, number] {
    const hh = ((h % 360) + 360) % 360;
    const c = v * s;
    const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
    const m = v - c;
    let rn = 0, gn = 0, bn = 0;
    if (hh < 60) { rn = c; gn = x; }
    else if (hh < 120) { rn = x; gn = c; }
    else if (hh < 180) { gn = c; bn = x; }
    else if (hh < 240) { gn = x; bn = c; }
    else if (hh < 300) { rn = x; bn = c; }
    else { rn = c; bn = x; }
    return [Math.round((rn + m) * 255), Math.round((gn + m) * 255), Math.round((bn + m) * 255)];
  }
  function isCrayonMotionActive(): boolean {
    return studioPrefs.motionStyleId === "crayon";
  }

  function getCrayonPrefs(): CrayonStudioPrefs {
    return resolveCrayonStudioPrefs(studioPrefs);
  }

  function updateCrayonPrefs(patch: Partial<CrayonStudioPrefs>, persistNow: boolean): CrayonStudioPrefs {
    const next: CrayonStudioPrefs = { ...getCrayonPrefs(), ...patch };
    if ("ink" in patch && !patch.ink) delete next.ink;
    if ("accent" in patch && !patch.accent) delete next.accent;
    studioPrefs.motionParams = {
      ...studioPrefs.motionParams,
      crayon: { ...next },
    };
    persistStudioPrefs(studioPrefs, persistNow);
    return next;
  }

  function resolveCrayonDisplayHexes(lightSurface: boolean): { ink: string; accent: string } {
    const cp = getCrayonPrefs();
    const def = lightSurface ? CRAYON_COLOR_PRESETS[0].light : CRAYON_COLOR_PRESETS[0].dark;
    if (cp.palettePreset === "cobalt-crimson") return { ...def };
    if (cp.palettePreset === "cover") {
      const smart = buildSmartStageTheme(lightSurface);
      const rawAccent = smart.accent;
      const rgb = immHexToRgb(rawAccent);
      if (!rgb) return { ...def };
      const hsv = immRgbToHsv(rgb[0], rgb[1], rgb[2]);
      const pRgb = immHsvToRgb(hsv.h, Math.max(hsv.s, 0.65), lightSurface ? Math.min(0.68, Math.max(0.36, hsv.v)) : Math.max(0.82, hsv.v));
      const cRgb = immHsvToRgb((hsv.h + 158) % 360, Math.max(hsv.s, 0.68), lightSurface ? 0.72 : 0.92);
      return { ink: immRgbToHex(pRgb[0], pRgb[1], pRgb[2]), accent: immRgbToHex(cRgb[0], cRgb[1], cRgb[2]) };
    }
    const preset = CRAYON_COLOR_PRESETS.find((p) => p.id === cp.palettePreset);
    if (preset) {
      const pair = lightSurface ? preset.light : preset.dark;
      return { ink: cp.ink ?? pair.ink, accent: cp.accent ?? pair.accent };
    }
    return { ink: cp.ink ?? def.ink, accent: cp.accent ?? def.accent };
  }

  function pushCrayonParamsToStage(overrideFontId?: CrayonStudioFontId) {
    if (!stagePool) return;
    const cp = getCrayonPrefs();
    const effFont = overrideFontId ?? previewCrayonFontId ?? cp.fontId;
    const isHw = CRAYON_HW_FONT_IDS.has(effFont);
    if (!isHw) {
      const preset = getFontPreset(effFont as ImmersiveFontId);
      void warmFont(preset).then(() => {
        if (!stagePool) return;
        stagePool.setFontFamily(preset.stack);
        if (openState && isCrayonMotionActive() && !isUntimedTrack) {
          stagePool.render(alignedStageTime(lastTimeSec), lastAudio);
        }
      });
      stagePool.setFontFamily(preset.stack);
    }
    const paletteMode =
      cp.palettePreset === "cobalt-crimson"
        ? "cobalt-crimson"
        : cp.palettePreset === "cover"
          ? "cover"
          : "custom";
    stagePool.setMotionParams("crayon", {
      fontId: isHw ? effFont : "custom",
      paletteMode,
      waxRoughness: cp.waxRoughness,
      dofStrength: cp.dofStrength,
      scatterStrength: cp.scatterStrength,
      rippleStrength: cp.rippleStrength,
    });
  }

  function warmCrayonHwFonts() {
    if (crayonHwFontsWarmed) return;
    crayonHwFontsWarmed = true;
    void Promise.all([
      ensureCrayonFontLoaded("chillzhuo"),
      ensureCrayonFontLoaded("jason3"),
      ensureCrayonFontLoaded("jason4"),
    ]).catch(() => {});
  }

  function paintImmHsvPicker() {
    if (!activeColorSlot) return;
    const isCrayon = isCrayonMotionActive();
    const slotMeta = LYRIC_COLOR_SLOTS.find((s) => s.key === activeColorSlot);
    const cp = isCrayon ? getCrayonPrefs() : null;
    const customHex = isCrayon
      ? activeColorSlot === "ink"
        ? cp?.ink
        : activeColorSlot === "accent"
          ? cp?.accent
          : undefined
      : studioPrefs.lyricColors[activeColorSlot];
    const hex = resolvedSlotHexMap[activeColorSlot] || "#f8f0df";
    if (isCrayon) {
      hsvTitleEl.textContent = activeColorSlot === "ink" ? "主色墨" : "交替色";
      hsvSlotResetBtn.textContent = "↺ 恢复默认";
      hsvSlotResetBtn.hidden = !customHex && cp?.palettePreset === "cobalt-crimson";
    } else {
      if (slotMeta) hsvTitleEl.textContent = slotMeta.label;
      hsvSlotResetBtn.textContent = "↺ 跟随封面";
      hsvSlotResetBtn.hidden = !customHex;
    }
    if (hsvSvCtx) {
      const w = hsvSvCanvas.width;
      const h = hsvSvCanvas.height;
      const [hr, hg, hb] = immHsvToRgb(activeSlotHsv.h, 1, 1);
      hsvSvCtx.fillStyle = `rgb(${hr},${hg},${hb})`;
      hsvSvCtx.fillRect(0, 0, w, h);
      const gw = hsvSvCtx.createLinearGradient(0, 0, w, 0);
      gw.addColorStop(0, "rgba(255,255,255,1)");
      gw.addColorStop(1, "rgba(255,255,255,0)");
      hsvSvCtx.fillStyle = gw;
      hsvSvCtx.fillRect(0, 0, w, h);
      const gb = hsvSvCtx.createLinearGradient(0, 0, 0, h);
      gb.addColorStop(0, "rgba(0,0,0,0)");
      gb.addColorStop(1, "rgba(0,0,0,1)");
      hsvSvCtx.fillStyle = gb;
      hsvSvCtx.fillRect(0, 0, w, h);
    }
    const sClamped = Math.max(0, Math.min(1, activeSlotHsv.s));
    const vClamped = Math.max(0, Math.min(1, activeSlotHsv.v));
    hsvSvKnobEl.style.left = `${(sClamped * 100).toFixed(1)}%`;
    hsvSvKnobEl.style.top = `${((1 - vClamped) * 100).toFixed(1)}%`;
    hsvSvKnobEl.style.background = hex;
    const [hr, hg, hb] = immHsvToRgb(activeSlotHsv.h, 1, 1);
    hsvHueThumbEl.style.left = `${((activeSlotHsv.h / 360) * 100).toFixed(1)}%`;
    hsvHueThumbEl.style.background = `rgb(${hr},${hg},${hb})`;
    hsvPreviewEl.style.background = hex;
    if (document.activeElement !== hsvHexInput) {
      hsvHexInput.value = hex.toUpperCase();
    }
  }
  function setActiveColorSlot(slot: LyricColorSlotKey | null) {
    activeColorSlot = slot;
    const isOpen = slot !== null;
    hsvDrawerEl.classList.toggle("is-open", isOpen);
    hsvDrawerEl.setAttribute("aria-hidden", String(!isOpen));
    colorSlotsEl.querySelectorAll<HTMLButtonElement>("[data-color-slot]").forEach((btn) => {
      const hit = btn.dataset.colorSlot === slot;
      btn.classList.toggle("is-editing", hit);
      btn.setAttribute("aria-expanded", String(hit));
    });
    if (slot) {
      const rgb = immHexToRgb(resolvedSlotHexMap[slot]) ?? [248, 240, 223];
      const next = immRgbToHsv(rgb[0], rgb[1], rgb[2]);
      if (next.s > 0.01) activeSlotHsv.h = next.h;
      activeSlotHsv.s = next.s;
      activeSlotHsv.v = next.v;
      paintImmHsvPicker();
    }
  }
  const optShapeSegEl = overlay.querySelector<HTMLElement>("#imm-opt-shape-seg")!;
  const optBeatBtn = overlay.querySelector<HTMLButtonElement>("#imm-opt-beat")!;
  const optResetBtn = overlay.querySelector<HTMLButtonElement>("#imm-opt-reset")!;
  const speedChipsEl = overlay.querySelector<HTMLElement>("#imm-speed-chips")!;
  const motionGridEl = overlay.querySelector<HTMLElement>("#imm-motion-grid")!;
  const scaleRange = overlay.querySelector<HTMLInputElement>("#imm-scale-range")!;
  const scaleOut = overlay.querySelector<HTMLOutputElement>("#imm-scale-out")!;
  const scaleChipsEl = overlay.querySelector<HTMLElement>("#imm-scale-chips")!;
  const scaleResetBtn = overlay.querySelector<HTMLButtonElement>("#imm-scale-reset")!;
  const fontListEl = overlay.querySelector<HTMLElement>("#imm-font-list")!;
  const closeBtn = overlay.querySelector<HTMLButtonElement>("#imm-close-btn")!;

  function syncStudioTabSlider() {
    const active = studioTabsEl.querySelector<HTMLElement>('[data-studio-tab][aria-selected="true"]');
    if (!active || !studioTabSlider) return;
    const w = active.offsetWidth;
    const l = active.offsetLeft;
    if (w > 0) {
      studioTabSlider.style.width = `${w}px`;
      studioTabSlider.style.transform = `translateX(${l}px)`;
      studioTabSlider.style.opacity = "1";
    }
  }
  const offMinusBtn = overlay.querySelector<HTMLButtonElement>("#imm-off-minus")!;
  const offResetBtn = overlay.querySelector<HTMLButtonElement>("#imm-off-reset")!;
  const offPlusBtn = overlay.querySelector<HTMLButtonElement>("#imm-off-plus")!;

  let marqueeRaf = 0;
  let barClassObserver: MutationObserver | null = null;
  let lastBarCompactClass: boolean | null = null;

  function measureLyricMarquee(viewport: HTMLElement | null) {
    if (!viewport) return;
    const track = viewport.querySelector<HTMLElement>(".pb-lyric-track");
    if (!track) return;
    viewport.classList.remove("is-marquee");
    viewport.style.removeProperty("--marquee-dist");
    viewport.style.removeProperty("--marquee-dur");
    const isIdle =
      viewport.closest(".pb-lyric-crown, .pb-compact-lyric")?.classList.contains("is-idle") ?? false;
    if (isIdle || !track.textContent) return;
    const vpW = viewport.clientWidth;
    const trackW = track.scrollWidth;
    const overflow = trackW - vpW;
    if (vpW > 24 && overflow > 4) {
      const dist = Math.ceil(overflow + 14);
      // 约 38px/s 匀速滑行 + 首尾阅读驻留（首停 0.55s + 尾停 0.65s），单程至少 3.2s
      const dur = Math.max(3.2, dist / 38 + 1.2);
      viewport.style.setProperty("--marquee-dist", `${dist}px`);
      viewport.style.setProperty("--marquee-dur", `${dur.toFixed(2)}s`);
      void viewport.offsetWidth;
      viewport.classList.add("is-marquee");
    }
  }

  function scheduleMarqueeMeasure() {
    if (marqueeRaf) cancelAnimationFrame(marqueeRaf);
    marqueeRaf = requestAnimationFrame(() => {
      marqueeRaf = 0;
      if (!isCrownEnabled()) return;
      measureLyricMarquee(document.getElementById("pb-lc-cur"));
      measureLyricMarquee(document.getElementById("pb-compact-lyric-text"));
    });
  }

  function ensureBarClassObserver(bar: HTMLElement | null) {
    if (!bar || barClassObserver) return;
    lastBarCompactClass = bar.classList.contains("compact");
    barClassObserver = new MutationObserver(() => {
      const compactNow = bar.classList.contains("compact");
      if (compactNow !== lastBarCompactClass) {
        lastBarCompactClass = compactNow;
        // 等待播放条展开/收起宽度动画稳定后立刻重测歌词溢出，无需等下一句歌词
        window.setTimeout(scheduleMarqueeMeasure, 240);
      }
    });
    barClassObserver.observe(bar, { attributes: true, attributeFilter: ["class"] });
  }

  window.addEventListener("resize", () => {
    if (isCrownEnabled()) scheduleMarqueeMeasure();
  });

  /** 将歌词写入可横向平滑滚动的内轨，并在超出容器宽度时自动开启跑马灯 */
  function setLyricWithMarquee(viewport: HTMLElement, text: string, isIdle: boolean) {
    let track = viewport.querySelector<HTMLElement>(".pb-lyric-track");
    if (!track) {
      viewport.textContent = "";
      track = document.createElement("span");
      track.className = "pb-lyric-track";
      viewport.appendChild(track);
    }
    track.textContent = text;
    if (isIdle || !text) {
      viewport.classList.remove("is-marquee");
      viewport.style.removeProperty("--marquee-dist");
      viewport.style.removeProperty("--marquee-dur");
      return;
    }
    measureLyricMarquee(viewport);
  }

  function hideCrownBar() {
    const bar = document.getElementById("player-bar");
    const crown = document.getElementById("pb-lyric-crown");
    const compactText = document.getElementById("pb-compact-lyric-text");
    if (crown) crown.hidden = true;
    if (compactText) {
      compactText.textContent = "";
      compactText.classList.remove("is-marquee");
    }
    bar?.classList.remove("has-lyric-crown");
    lastSubKey = "";
  }

  function syncUntimedReaderAppearance(lightSurface = isLightSurfaceNow()) {
    const preset = getFontPreset(appliedFontId);
    untimedScrollEl.style.fontFamily = preset.stack;
    const theme = buildStageTheme(lightSurface);
    untimedViewEl.style.setProperty("--imm-untimed-ink", theme.ink);
    untimedViewEl.style.setProperty("--imm-untimed-dim", theme.dim);
    untimedViewEl.style.setProperty("--imm-untimed-accent", theme.accent);
  }

  function renderUntimedStaticView(resetScroll = false) {
    const showStatic = isUntimedTrack && stageLines.length > 0;
    overlay.classList.toggle("is-untimed", showStatic);
    canvasHost.hidden = showStatic;
    untimedViewEl.hidden = !showStatic;
    if (offsetGroupEl) {
      offsetGroupEl.title = showStatic
        ? "纯文本歌词无时间轴，无需时轴偏移"
        : "单曲歌词时轴微调（每次 ±0.1 秒：偏早点 −，偏晚点 +，点中间归零）";
    }
    if (!showStatic) {
      untimedScrollEl.textContent = "";
      untimedViewEl.classList.remove("is-scrolled");
      return;
    }
    syncUntimedReaderAppearance();
    const frag = document.createDocumentFragment();
    for (const line of stageLines) {
      const item = document.createElement("div");
      item.className = "imm-untimed-line";
      const orig = document.createElement("div");
      orig.className = "imm-untimed-orig";
      orig.textContent = line.fullText;
      item.appendChild(orig);
      if (showTranslation && line.trans) {
        const tr = document.createElement("div");
        tr.className = "imm-untimed-trans";
        tr.textContent = line.trans;
        item.appendChild(tr);
      }
      frag.appendChild(item);
    }
    untimedScrollEl.textContent = "";
    untimedScrollEl.appendChild(frag);
    if (resetScroll) {
      untimedScrollEl.scrollTop = 0;
      untimedViewEl.classList.remove("is-scrolled");
    }
  }

  function applyBarLyricsEnabled(next: boolean, notifyHost = true) {
    barLyricsEnabled = Boolean(next);
    try {
      localStorage.setItem(LS_BAR_LYRICS, barLyricsEnabled ? "1" : "0");
      localStorage.setItem(LS_SUBTITLE, barLyricsEnabled ? "1" : "0");
    } catch {
      /* ignore */
    }
    document.body.classList.toggle("bar-lyrics-active", barLyricsEnabled);
    subToggleBtn.setAttribute("aria-pressed", String(barLyricsEnabled));
    if (barLyricsEnabled && stageLines.length) {
      updateSubtitleDock(alignedStageTime(lastTimeSec), true);
    } else {
      hideCrownBar();
    }
    if (notifyHost) hooks.onBarLyricsChange?.(barLyricsEnabled);
  }

  /** 同步更新播放条内嵌歌词（宽条：瘦身顶部极薄眉窗；迷你胶囊：直接内嵌居中歌词，悬停切回控件） */
  function updateSubtitleDock(tSec: number, force = false) {
    if (!stageLines.length || !isCrownEnabled()) {
      hideCrownBar();
      return;
    }

    let curText = "";
    let curTrans = "";
    let nextText = "";
    let isIdle = false;
    let lineTag = "";
    let idx = -1;

    if (isUntimedTrack) {
      isIdle = true;
      lineTag = "TXT";
      const firstLine = stageLines.find((l) => l.fullText.trim().length > 0);
      curText = firstLine?.fullText || currentTrack?.name || "纯文本歌词";
      nextText = firstLine ? "纯文本歌词 · 点击展开自由滑动查看全文" : "纯文本歌词 · 暂无时间轴";
    } else {
      // 二分查找当前已开始的最后一句
      let lo = 0;
      let hi = stageLines.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (stageLines[mid].startTime <= tSec) {
          idx = mid;
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }

      if (idx < 0) {
        isIdle = true;
        curText = "· · ·";
        nextText = stageLines[0]?.fullText ?? "";
        lineTag = "00";
      } else {
        const cur = stageLines[idx];
        const next = stageLines[idx + 1];
        lineTag = String(idx + 1).padStart(2, "0");
        const inInterlude = Boolean(next && tSec > cur.endTime + 1.8 && next.startTime - tSec > 1.2);
        if (inInterlude) {
          isIdle = true;
          curText = "· · ·";
          nextText = next.fullText;
        } else {
          curText = cur.fullText;
          curTrans = showTranslation && cur.trans ? cur.trans : "";
          nextText = curTrans || (next?.fullText ?? "");
        }
      }
    }

    const key = `${isUntimedTrack ? "u" : idx}|${isIdle ? 1 : 0}|${curText}|${curTrans}|${nextText}`;
    if (!force && key === lastSubKey) return;
    lastSubKey = key;

    // 1. 驱动宽播放条顶部极薄歌词眉窗（译文仅在播放栏/特写/桌面歌词展示，绝不进入 WebGL 动效舞台）
    const bar = document.getElementById("player-bar");
    const crown = document.getElementById("pb-lyric-crown");
    const lcIdx = document.getElementById("pb-lc-idx");
    const lcCur = document.getElementById("pb-lc-cur");
    const lcNext = document.getElementById("pb-lc-next");
    if (crown && lcCur) {
      crown.hidden = false;
      bar?.classList.add("has-lyric-crown");
      crown.classList.toggle("is-idle", isIdle);
      if (lcIdx) lcIdx.textContent = lineTag;
      setLyricWithMarquee(lcCur, curText, isIdle);
      lcCur.classList.remove("is-rolling");
      void lcCur.offsetWidth;
      lcCur.classList.add("is-rolling");
      if (lcNext) {
        lcNext.classList.toggle("is-trans", Boolean(!isIdle && curTrans));
        if (nextText) {
          lcNext.textContent = nextText;
          lcNext.hidden = false;
        } else {
          lcNext.textContent = "";
          lcNext.hidden = true;
        }
      }
    }

    // 2. 驱动迷你胶囊内部居中歌词（开启译文且有中文翻译时呈紧凑双行排布，绝不溢出 52px 胶囊）
    let compactWrap = document.getElementById("pb-compact-lyric");
    let compactText = document.getElementById("pb-compact-lyric-text");
    let compactTrans = document.getElementById("pb-compact-lyric-trans");
    if (!compactWrap && bar) {
      const pbMain = bar.querySelector(".pb-main");
      if (pbMain) {
        compactWrap = document.createElement("div");
        compactWrap.className = "pb-compact-lyric";
        compactWrap.id = "pb-compact-lyric";
        compactWrap.setAttribute("aria-hidden", "true");
        compactWrap.innerHTML =
          `<i class="pb-lc-dot" aria-hidden="true"></i>` +
          `<span class="pb-compact-lyric-stack">` +
          `<span class="pb-compact-lyric-text" id="pb-compact-lyric-text"></span>` +
          `<span class="pb-compact-lyric-trans" id="pb-compact-lyric-trans" hidden></span>` +
          `</span>`;
        pbMain.appendChild(compactWrap);
        compactText = compactWrap.querySelector("#pb-compact-lyric-text");
        compactTrans = compactWrap.querySelector("#pb-compact-lyric-trans");
      }
    } else if (compactWrap && compactText && !compactTrans) {
      const stack = document.createElement("span");
      stack.className = "pb-compact-lyric-stack";
      compactText.replaceWith(stack);
      stack.appendChild(compactText);
      const trEl = document.createElement("span");
      trEl.className = "pb-compact-lyric-trans";
      trEl.id = "pb-compact-lyric-trans";
      trEl.hidden = true;
      stack.appendChild(trEl);
      compactTrans = trEl;
    }
    if (compactWrap && compactText) {
      const showCompactTrans = Boolean(!isIdle && curTrans);
      compactWrap.classList.toggle("is-idle", isIdle);
      compactWrap.classList.toggle("has-trans", showCompactTrans);
      setLyricWithMarquee(compactText, curText, isIdle);
      compactText.classList.remove("is-rolling");
      void compactText.offsetWidth;
      compactText.classList.add("is-rolling");
      if (compactTrans) {
        compactTrans.textContent = showCompactTrans ? curTrans : "";
        compactTrans.hidden = !showCompactTrans;
      }
    }
    ensureBarClassObserver(bar);
    scheduleMarqueeMeasure();
  }

  function formatOpticalVal(key: string, value: number): string {
    if (key === "filmThickness") return `${Math.round(value)} nm`;
    if (key === "contourDensity") return `${Math.round(value)}`;
    if (key === "facetSize") return `${value.toFixed(1)} px`;
    if (key === "lightSpeed") return `${value.toFixed(2)}×`;
    return value.toFixed(2);
  }

  function warmRemainingFontsIdle() {
    if (fontsWarmedAll) return;
    fontsWarmedAll = true;
    const queue = FONT_PRESETS.filter((p) => p.id !== studioPrefs.fontId && p.loadSpec);
    const step = () => {
      const next = queue.shift();
      if (!next) return;
      void warmFont(next).finally(() => {
        if (!queue.length) return;
        const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void })
          .requestIdleCallback;
        if (ric) ric(step, { timeout: 1200 });
        else window.setTimeout(step, 80);
      });
    };
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void })
      .requestIdleCallback;
    if (ric) ric(step, { timeout: 800 });
    else window.setTimeout(step, 60);
  }

  function syncStudioUiFromPrefs() {
    const isCrayon = isCrayonMotionActive();
    const cp = getCrayonPrefs();
    studioDrawer.classList.toggle("is-crayon-mode", isCrayon);

    bgGridEl.querySelectorAll<HTMLButtonElement>("[data-bg-card]").forEach((btn) => {
      const id = btn.dataset.bgCard || "";
      if (id === "water") {
        btn.hidden = !isCrayon;
        const pressed = isCrayon && isOpaqueBgMode(studioPrefs.bgMode);
        const previewing = isCrayon && Boolean(previewBgMode && isOpaqueBgMode(previewBgMode) && !isOpaqueBgMode(studioPrefs.bgMode));
        btn.setAttribute("aria-pressed", String(pressed));
        btn.classList.toggle("is-previewing", previewing);
        return;
      }
      if (id === "optical" || id === "stage") {
        btn.hidden = isCrayon;
      }
      const modeId = id as ImmersiveBgMode;
      btn.setAttribute("aria-pressed", String(modeId === studioPrefs.bgMode));
      btn.classList.toggle("is-previewing", Boolean(previewBgMode && previewBgMode === modeId && modeId !== studioPrefs.bgMode));
    });

    const showOptPanel = !isCrayon && studioPrefs.bgMode === "optical";
    const showFloatPanel = studioPrefs.bgMode === "floating";
    floatStudioPanelEl.hidden = !showFloatPanel;
    optPalBlockEl.hidden = !showOptPanel;
    optPanelEl.hidden = !showOptPanel;
    bgNoteEl.hidden = isCrayon || showOptPanel || showFloatPanel;
    if (showFloatPanel) {
      const fp = getFloatingPrefs();
      floatStudioPanelEl.querySelectorAll<HTMLInputElement>("input[data-float-key]").forEach((input) => {
        const key = input.dataset.floatKey as keyof FloatingStagePrefs;
        const pctVal = Math.round(fp[key] * 100);
        input.value = String(pctVal);
        const out = floatStudioPanelEl.querySelector<HTMLElement>(`output[data-float-out="${key}"]`);
        if (out) out.textContent = `${pctVal}%`;
      });
    }

    const appLight = isAppLightTheme();
    const coverPal = resolveOpticalPalette("cover", effectiveCoverInput(), appLight);
    const coverDot = palGridEl.querySelector<HTMLElement>('[data-pal-dot="cover"]');
    if (coverDot) coverDot.style.background = coverPal.swatchCss;
    const colorCoverDot = colorPresetsEl.querySelector<HTMLElement>("[data-color-cover-dot]");
    if (colorCoverDot) colorCoverDot.style.background = coverPal.swatchCss;
    const crayonCoverDot = crayonColorPresetsEl.querySelector<HTMLElement>("[data-crayon-cover-dot]");
    if (crayonCoverDot) crayonCoverDot.style.background = coverPal.swatchCss;
    const coverBadge = palGridEl.querySelector<HTMLElement>("[data-cover-mode-badge]");
    if (coverBadge) coverBadge.textContent = appLight ? "水彩浅底" : "流光暗底";

    colorPresetsEl.hidden = isCrayon;
    crayonColorPresetsEl.hidden = !isCrayon;

    const lightSurface = isLightSurfaceNow();
    if (isCrayon) {
      if (activeColorSlot && activeColorSlot !== "ink" && activeColorSlot !== "accent") {
        setActiveColorSlot(null);
      }
      const hasCustom = cp.palettePreset !== "cobalt-crimson" || Boolean(cp.ink || cp.accent);
      colorResetBtn.hidden = !hasCustom;
      colorResetBtn.classList.toggle("is-active", hasCustom);
      crayonColorPresetsEl.querySelectorAll<HTMLButtonElement>("[data-crayon-color-preset]").forEach((btn) => {
        const pid = btn.dataset.crayonColorPreset || "";
        btn.setAttribute("aria-pressed", String(pid === cp.palettePreset && !cp.ink && !cp.accent));
      });
      const resolvedCrayon = resolveCrayonDisplayHexes(lightSurface);
      for (const slot of LYRIC_COLOR_SLOTS) {
        const well = colorSlotsEl.querySelector<HTMLButtonElement>(`[data-color-slot="${slot.key}"]`);
        const dot = colorSlotsEl.querySelector<HTMLElement>(`[data-color-dot="${slot.key}"]`);
        const nameEl = well?.querySelector<HTMLElement>(".imm-well-name");
        const visible = slot.key === "ink" || slot.key === "accent";
        if (well) well.hidden = !visible;
        if (!visible) continue;
        const label = slot.key === "ink" ? "主色墨" : "交替色";
        const customHex = slot.key === "ink" ? cp.ink : cp.accent;
        const safeHex = slot.key === "ink" ? resolvedCrayon.ink : resolvedCrayon.accent;
        resolvedSlotHexMap[slot.key] = safeHex;
        if (nameEl) nameEl.textContent = label;
        if (well) {
          well.classList.toggle("is-custom", Boolean(customHex));
          well.title = customHex ? `${label} · ${safeHex.toUpperCase()}` : `${label} · ${safeHex.toUpperCase()}`;
        }
        if (dot) dot.style.background = safeHex;
      }
    } else {
      // Sync 5-Channel Compact Swatch Dock & inline bespoke HSV studio with resolved live cover-following colors
      const smartBase = buildSmartStageTheme(lightSurface);
      const ov = studioPrefs.lyricColors;
      const hasAnyCustomColor = LYRIC_COLOR_SLOTS.some((s) => Boolean(ov[s.key]));
      colorResetBtn.hidden = !hasAnyCustomColor;
      colorResetBtn.classList.toggle("is-active", hasAnyCustomColor);

      colorPresetsEl.querySelectorAll<HTMLButtonElement>("[data-color-preset]").forEach((btn) => {
        const pid = btn.dataset.colorPreset || "";
        const preset = LYRIC_COLOR_PRESETS.find((p) => p.id === pid);
        if (!preset) return;
        const matches =
          pid === "cover"
            ? !hasAnyCustomColor
            : LYRIC_COLOR_SLOTS.every((s) => (ov[s.key] || "") === (preset.colors[s.key] || ""));
        btn.setAttribute("aria-pressed", String(matches));
      });

      for (const slot of LYRIC_COLOR_SLOTS) {
        const customHex = ov[slot.key];
        const resolvedHex =
          customHex ??
          (slot.key === "ink"
            ? smartBase.ink
            : slot.key === "dim"
              ? smartBase.dim
              : slot.key === "watermark"
                ? (smartBase.watermark ?? smartBase.accent)
                : slot.key === "motif"
                  ? (smartBase.motif ?? smartBase.accent)
                  : smartBase.accent);
        const safeHex = /^#[0-9a-fA-F]{6}$/.test(resolvedHex) ? resolvedHex.toLowerCase() : "#d8d2c8";
        resolvedSlotHexMap[slot.key] = safeHex;
        const well = colorSlotsEl.querySelector<HTMLButtonElement>(`[data-color-slot="${slot.key}"]`);
        const dot = colorSlotsEl.querySelector<HTMLElement>(`[data-color-dot="${slot.key}"]`);
        const nameEl = well?.querySelector<HTMLElement>(".imm-well-name");
        if (well) {
          well.hidden = false;
          well.classList.toggle("is-custom", Boolean(customHex));
          well.title = customHex ? `${slot.label} · ${safeHex.toUpperCase()}` : `${slot.label} · 跟随封面`;
        }
        if (nameEl) nameEl.textContent = slot.shortLabel;
        if (dot) dot.style.background = safeHex;
      }
    }
    if (activeColorSlot) {
      paintImmHsvPicker();
    }

    palGridEl.querySelectorAll<HTMLButtonElement>("[data-opt-palette]").forEach((btn) => {
      const pid = btn.dataset.optPalette as OpticalPaletteId;
      btn.setAttribute("aria-pressed", String(pid === studioPrefs.optical.paletteId));
      btn.classList.toggle("is-previewing", Boolean(previewPaletteId && previewPaletteId === pid && pid !== studioPrefs.optical.paletteId));
    });

    optShapeSegEl.querySelectorAll<HTMLButtonElement>("[data-opt-shape]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(Number(btn.dataset.optShape) === studioPrefs.optical.surfaceShape));
    });

    optPanelEl.querySelectorAll<HTMLInputElement>("input[data-opt-key]").forEach((input) => {
      const key = input.dataset.optKey as keyof OpticalMaterialPrefs;
      const val = Number(studioPrefs.optical[key]);
      if (Number.isFinite(val)) {
        input.value = String(val);
        const out = optPanelEl.querySelector<HTMLElement>(`output[data-opt-out="${String(key)}"]`);
        if (out) out.textContent = formatOpticalVal(String(key), val);
      }
    });

    speedChipsEl.querySelectorAll<HTMLButtonElement>("[data-opt-speed]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(Math.abs(Number(btn.dataset.optSpeed) - studioPrefs.optical.lightSpeed) < 0.025));
    });

    motionGridEl.querySelectorAll<HTMLButtonElement>("[data-motion-id]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.motionId === studioPrefs.motionStyleId));
    });

    crayonMotionPanelEl.hidden = !isCrayon;
    if (isCrayon) {
      crayonMotionPanelEl.querySelectorAll<HTMLInputElement>("input[data-crayon-key]").forEach((input) => {
        const key = input.dataset.crayonKey as keyof Pick<
          CrayonStudioPrefs,
          "rippleStrength" | "scatterStrength" | "waxRoughness" | "dofStrength"
        >;
        const val = cp[key];
        if (typeof val === "number" && Number.isFinite(val)) {
          input.value = String(val);
          const out = crayonMotionPanelEl.querySelector<HTMLElement>(`output[data-crayon-out="${key}"]`);
          if (out) out.textContent = val.toFixed(2);
        }
      });
    }

    const pct = Math.round(studioPrefs.lyricScale * 100);
    scaleRange.value = String(pct);
    scaleOut.textContent = `${pct}%`;
    overlay.style.setProperty("--imm-lyric-scale", studioPrefs.lyricScale.toFixed(2));
    scaleChipsEl.querySelectorAll<HTMLButtonElement>("[data-lyric-scale]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(Math.abs(Number(btn.dataset.lyricScale) - studioPrefs.lyricScale) < 0.015));
    });

    crayonFontSectionEl.hidden = !isCrayon;
    crayonFontDividerEl.hidden = !isCrayon;
    typeLabelEl.textContent = isCrayon ? "手写与印刷字体 · 点击即刻换字" : "歌词字体 · 悬停粒子重构预览";

    crayonFontSectionEl.querySelectorAll<HTMLButtonElement>("[data-font-id]").forEach((btn) => {
      const fid = btn.dataset.fontId as CrayonStudioFontId;
      btn.setAttribute("aria-checked", String(isCrayon && fid === cp.fontId));
      btn.classList.toggle("is-previewing", Boolean(isCrayon && previewCrayonFontId && previewCrayonFontId === fid && fid !== cp.fontId));
    });

    fontListEl.querySelectorAll<HTMLButtonElement>("[data-font-id]").forEach((btn) => {
      const fid = btn.dataset.fontId as ImmersiveFontId;
      if (isCrayon) {
        btn.setAttribute("aria-checked", String(fid === cp.fontId));
        btn.classList.toggle("is-previewing", Boolean(previewCrayonFontId && previewCrayonFontId === fid && fid !== cp.fontId));
      } else {
        btn.setAttribute("aria-checked", String(fid === studioPrefs.fontId));
        btn.classList.toggle("is-previewing", Boolean(previewFontId && previewFontId === fid && fid !== studioPrefs.fontId));
      }
    });
  }

  function setStudioTab(next: StudioTabId) {
    if (studioTab !== next) {
      clearBgHoverPreview(true);
      clearPaletteHoverPreview();
      clearFontHoverPreview(true);
    }
    studioTab = next;
    floatTuneBtn.setAttribute("aria-pressed", String(studioOpen && studioTab === "backdrop"));
    studioTabsEl.querySelectorAll<HTMLButtonElement>("[data-studio-tab]").forEach((btn) => {
      btn.setAttribute("aria-selected", String(btn.dataset.studioTab === next));
    });
    studioDrawer.querySelectorAll<HTMLElement>("[data-studio-pane]").forEach((pane) => {
      pane.hidden = pane.dataset.studioPane !== next;
    });
    requestAnimationFrame(syncStudioTabSlider);
    if (next === "type") {
      warmRemainingFontsIdle();
      if (isCrayonMotionActive()) warmCrayonHwFonts();
    }
  }

  function setStudioOpen(next: boolean, tab?: StudioTabId) {
    if (tab) setStudioTab(tab);
    studioOpen = next;
    if (next && matchMenuOpen) setMatchMenuOpen(false);
    document.body.classList.toggle("imm-studio-open", openState && next);
    studioTrigger.setAttribute("aria-expanded", String(next));
    studioTrigger.setAttribute("aria-pressed", String(next));
    floatTuneBtn.setAttribute("aria-pressed", String(next && studioTab === "backdrop"));
    studioDrawer.hidden = !next;
    studioDrawer.classList.toggle("is-open", next);
    if (next && openState && isFloatingMode() && floatLocked) {
      floatTopRevealed = true;
      document.body.classList.add("imm-float-top-reveal");
      setFloatTempInteractive(true);
    }
    hooks.onStudioOpenChange?.(openState && next);
    if (next) {
      overlay.classList.remove("is-hud-idle");
      if (hudIdleTimer !== undefined) window.clearTimeout(hudIdleTimer);
      syncStudioUiFromPrefs();
      requestAnimationFrame(syncStudioTabSlider);
      // Proactively prewarm optical shader (skip when Crayon opaque water is active!) & offline fonts
      if (!isCrayonPaperStageActive()) prewarmOpticalBackdrop();
      warmRemainingFontsIdle();
      if (isCrayonMotionActive()) warmCrayonHwFonts();
    } else {
      clearBgHoverPreview(true);
      clearPaletteHoverPreview();
      clearFontHoverPreview(true);
      bumpHudVisibility();
    }
  }

  let activeMatchCandidates: ManualLyricCandidate[] = [];

  function syncMatchTriggerBadge() {
    const lyricId = currentLyricSongId ?? currentSongId;
    const manual = lyricId ? getManualLyricOverride(lyricId) : null;
    matchTrigger.setAttribute("aria-pressed", String(Boolean(manual)));
    matchResetBtn.hidden = !manual;
  }

  function renderMatchCandidates(items: ManualLyricCandidate[]) {
    activeMatchCandidates = items;
    matchListEl.innerHTML = "";
    if (!items.length) {
      const empty = document.createElement("div");
      empty.className = "imm-match-empty";
      empty.textContent = "未搜到其他候选词，可修改上方歌名/歌手重新检索";
      matchListEl.appendChild(empty);
      return;
    }
    const frag = document.createDocumentFragment();
    items.forEach((cand, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "imm-match-item";
      btn.dataset.candIdx = String(idx);
      const durStr = cand.durationSec && cand.durationSec > 10
        ? `${Math.floor(cand.durationSec / 60)}:${String(Math.round(cand.durationSec % 60)).padStart(2, "0")}`
        : "";
      const top = document.createElement("span");
      top.className = "imm-match-item-top";
      const nameEl = document.createElement("span");
      nameEl.className = "imm-match-item-label";
      nameEl.textContent = cand.label;
      const badge = document.createElement("span");
      badge.className = `imm-match-badge${cand.wordSynced ? " is-word" : ""}`;
      badge.textContent = cand.wordSynced ? "逐字" : "逐行";
      top.append(nameEl, badge);
      const sub = document.createElement("span");
      sub.className = "imm-match-item-sub";
      sub.textContent = [durStr, `${cand.lineCount}行`, cand.preview].filter(Boolean).join(" · ");
      btn.append(top, sub);
      frag.appendChild(btn);
    });
    matchListEl.appendChild(frag);
  }

  async function runManualLyricSearch(customQuery?: string, force = false) {
    const lyricId = currentLyricSongId ?? currentSongId;
    if (!lyricId || !currentTrack) {
      matchStatusEl.textContent = "当前没有正在播放的曲目";
      renderMatchCandidates([]);
      return;
    }
    const meta = {
      name: currentTrack.name,
      artist: currentTrack.artist,
      duration: currentDuration || currentTrack.duration,
    };
    const seq = ++matchReqSeq;
    // 同歌同词命中 15 分钟缓存：0ms 秒出列表，彻底消除重复打开重新等待
    if (!force) {
      const cached = getCachedManualLyricCandidates(lyricId, meta, customQuery);
      if (cached) {
        matchStatusEl.textContent = cached.length
          ? `已加载 ${cached.length} 个候选歌词（点击立即切换）`
          : "未找到匹配候选（可改关键词重新检索）";
        renderMatchCandidates(cached);
        return;
      }
    }

    matchStatusEl.textContent = "正在检索国内快源（网易云 / 酷狗 / QQ）…";
    matchListEl.innerHTML = "";
    const items = await searchManualLyricCandidates(lyricId, meta, customQuery, {
      force,
      onProgress: (partial, done) => {
        if (seq !== matchReqSeq) return;
        if (!done) {
          if (partial.length) {
            matchStatusEl.textContent = `已找到 ${partial.length} 个候选（点击立即切换）· 正在补充 AMLL / LRCLIB…`;
            renderMatchCandidates(partial);
          }
          return;
        }
        matchStatusEl.textContent = partial.length
          ? `共找到 ${partial.length} 个候选歌词（点击立即切换）`
          : "未找到匹配候选";
        renderMatchCandidates(partial);
      },
    }).catch(() => [] as ManualLyricCandidate[]);
    if (seq !== matchReqSeq) return;
    if (!matchListEl.children.length) {
      matchStatusEl.textContent = items.length ? `共找到 ${items.length} 个候选歌词（点击立即切换）` : "未找到匹配候选";
      renderMatchCandidates(items);
    }
  }

  function prewarmManualMatchCandidates() {
    const lyricId = currentLyricSongId ?? currentSongId;
    if (!lyricId || !currentTrack) return;
    const meta = {
      name: currentTrack.name,
      artist: currentTrack.artist,
      duration: currentDuration || currentTrack.duration,
    };
    if (getCachedManualLyricCandidates(lyricId, meta)) return;
    void searchManualLyricCandidates(lyricId, meta).catch(() => {});
  }

  function setMatchMenuOpen(next: boolean) {
    matchMenuOpen = next;
    if (next && studioOpen) setStudioOpen(false);
    matchTrigger.setAttribute("aria-expanded", String(next));
    matchMenu.hidden = !next;
    matchMenu.classList.toggle("is-open", next);
    syncMatchTriggerBadge();
    if (next) {
      overlay.classList.remove("is-hud-idle");
      if (hudIdleTimer !== undefined) window.clearTimeout(hudIdleTimer);
      if (currentTrack && !matchInput.value.trim()) {
        matchInput.value = `${currentTrack.name} ${currentTrack.artist}`.trim();
      }
      const typed = matchInput.value.trim();
      const defaultQuery = currentTrack ? `${currentTrack.name} ${currentTrack.artist}`.trim() : "";
      const customQuery = typed && typed !== defaultQuery ? typed : undefined;
      void runManualLyricSearch(customQuery, false);
    } else {
      bumpHudVisibility();
    }
  }

  matchTrigger.addEventListener("pointerenter", () => prewarmManualMatchCandidates(), { passive: true });
  matchTrigger.addEventListener("click", (e) => {
    e.stopPropagation();
    setMatchMenuOpen(!matchMenuOpen);
  });

  matchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    void runManualLyricSearch(matchInput.value.trim(), true);
  });

  matchListEl.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>(".imm-match-item");
    if (!btn) return;
    const idx = Number(btn.dataset.candIdx);
    const cand = activeMatchCandidates[idx];
    const lyricId = currentLyricSongId ?? currentSongId;
    if (!cand || !lyricId) return;
    setManualLyricOverride(lyricId, { label: cand.label, source: cand.source, lines: cand.lines });
    syncMatchTriggerBadge();
    setMatchMenuOpen(false);
    hooks.onManualLyricsApplied?.(lyricId, cand.lines, cand.label);
  });

  matchResetBtn.addEventListener("click", () => {
    const lyricId = currentLyricSongId ?? currentSongId;
    if (!lyricId) return;
    clearManualLyricOverride(lyricId);
    syncMatchTriggerBadge();
    setMatchMenuOpen(false);
    hooks.onManualLyricsReset?.(lyricId);
  });

  function syncOffsetReadout() {
    const rounded = Math.round(userOffsetSec * 10) / 10;
    offResetBtn.textContent = rounded > 0 ? `+${rounded.toFixed(1)}s` : `${rounded.toFixed(1)}s`;
    offResetBtn.classList.toggle("is-shifted", Math.abs(rounded) >= 0.05);
  }

  function nudgeOffset(delta: number, reset = false) {
    userOffsetSec = reset ? 0 : Math.max(-6, Math.min(6, Math.round((userOffsetSec + delta) * 10) / 10));
    const offsetKeyId = currentLyricSongId ?? currentSongId;
    if (offsetKeyId !== null) {
      saveTrackOffset(offsetKeyId, userOffsetSec);
      if (currentSongId !== null && currentSongId !== offsetKeyId) saveTrackOffset(currentSongId, userOffsetSec);
      hooks.onOffsetChange?.(offsetKeyId, userOffsetSec);
    }
    syncOffsetReadout();
    bumpHudVisibility();
    if (openState && stagePool?.activeStage && !isUntimedTrack) {
      const t = alignedStageTime(lastTimeSec);
      stagePool.render(t, lastAudio);
      updateSubtitleDock(t, true);
    } else if (barLyricsEnabled) {
      updateSubtitleDock(alignedStageTime(lastTimeSec), true);
    }
  }

  offMinusBtn.addEventListener("click", () => nudgeOffset(-0.1));
  offPlusBtn.addEventListener("click", () => nudgeOffset(+0.1));
  offResetBtn.addEventListener("click", () => nudgeOffset(0, true));

  function getFontPreset(id: ImmersiveFontId): FontPreset {
    return FONT_PRESETS.find((p) => p.id === id) ?? FONT_PRESETS[0];
  }

  function warmFont(preset: FontPreset): Promise<void> {
    if (!preset.loadSpec || !document.fonts?.load) return Promise.resolve();
    return document.fonts
      .load(preset.loadSpec)
      .then(() => undefined)
      .catch(() => undefined);
  }

  function bumpHudVisibility() {
    overlay.classList.remove("is-hud-idle");
    if (hudIdleTimer !== undefined) window.clearTimeout(hudIdleTimer);
    if (!openState) return;
    hudIdleTimer = window.setTimeout(() => {
      if (openState && !studioOpen && !matchMenuOpen) {
        overlay.classList.add("is-hud-idle");
      }
    }, 3000);
  }

  function isOpaqueBgMode(mode: ImmersiveBgMode): boolean {
    return mode === "optical" || mode === "stage";
  }

  function isTransparentBg(): boolean {
    return !isOpaqueBgMode(effectiveBgMode());
  }

  function isFloatingMode(): boolean {
    return studioPrefs.bgMode === "floating";
  }

  function isCrayonPaperStageActive(): boolean {
    return studioPrefs.motionStyleId === "crayon" && isOpaqueBgMode(effectiveBgMode());
  }

  function isLightSurfaceNow(): boolean {
    if (isCrayonPaperStageActive()) return isAppLightTheme();
    const effMode = effectiveBgMode();
    if (effMode === "optical") {
      return resolveOpticalPalette(effectivePaletteId(), effectiveCoverInput(), isAppLightTheme()).isLight;
    }
    if (effMode === "floating") return floatInk === "dark";
    if (effMode === "stage") return false;
    return isAppLightTheme();
  }

  let lastMountedLightSurface = false;
  let lastAppliedStageThemeKey = "";
  let backdropBlocks3D = isOpaqueBgMode(studioPrefs.bgMode) || studioPrefs.bgMode === "floating";
  let block3DTimer: number | undefined;
  let previewIntentTimer: number | undefined;
  let previewLeaveTimer: number | undefined;
  let fontPreviewIntentTimer: number | undefined;
  let fontPreviewLeaveTimer: number | undefined;
  let fontMorphSeq = 0;
  let wake3DRafA = 0;
  let wake3DRafB = 0;
  let lastObservedPlayTimeSec = -1;
  let lastTimeAdvanceMs = 0;
  const particleMorph: FontParticleMorphController = createFontParticleMorph(overlay, canvasHost);

  function getLiveLyricState(tSec: number, nowMs = performance.now()): LiveMorphState {
    const isAdvancing = nowMs - lastTimeAdvanceMs < 180;
    const n = stageLines.length;
    if (n === 0 || isUntimedTrack) {
      return { lineIdx: -1, wordStampCount: 0, remainingLineMs: 9999, inInterlude: true, isAdvancing };
    }
    let lo = 0;
    let hi = n - 1;
    let idx = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (stageLines[mid].startTime <= tSec) {
        idx = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (idx < 0) {
      return { lineIdx: -1, wordStampCount: 0, remainingLineMs: 9999, inInterlude: true, isAdvancing };
    }
    const cur = stageLines[idx];
    const next = stageLines[idx + 1];
    const inInterlude = Boolean(
      (next && tSec > cur.endTime + 1.4 && next.startTime - tSec > 0.6) ||
        (!next && tSec > cur.endTime + 2.2),
    );
    const remainingLineMs = tSec < cur.endTime ? Math.max(0, (cur.endTime - tSec) * 1000) : 0;
    let wordStampCount = 0;
    if (cur.words && cur.words.length > 0) {
      for (let i = 0; i < cur.words.length; i += 1) {
        if (cur.words[i].startTime <= tSec + 0.04) wordStampCount += 1;
      }
    } else if (!inInterlude) {
      wordStampCount = 1;
    }
    return {
      lineIdx: idx,
      wordStampCount,
      remainingLineMs,
      inInterlude,
      isAdvancing,
    };
  }

  function ensureOpticalBackdrop(): OpticalBackdropRenderer | null {
    if (opticalBackdrop) return opticalBackdrop;
    try {
      const w = Math.max(320, window.innerWidth);
      const h = Math.max(240, window.innerHeight);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      opticalBackdrop = createOpticalBackdrop(opticalHost, {
        width: w,
        height: h,
        dpr,
        params: studioPrefs.optical,
        coverHex: effectiveCoverInput(),
        lightMode: isAppLightTheme(),
      });
      return opticalBackdrop;
    } catch {
      return null;
    }
  }

  function prewarmOpticalBackdrop() {
    const ob = ensureOpticalBackdrop();
    if (!ob) return;
    ob.prewarm();
    if (!ob.isWarm) {
      window.setTimeout(() => {
        opticalBackdrop?.prewarm();
      }, 60);
    }
  }

  function destroyOpticalBackdrop() {
    if (!opticalBackdrop) return;
    try {
      opticalBackdrop.dispose();
    } catch {
      /* ignore */
    }
    opticalBackdrop = null;
    opticalHost.innerHTML = "";
  }

  function syncFloatVisualVars() {
    const fp = getFloatingPrefs();
    const floatingActive = openState && isFloatingMode();
    const effectiveBgAlpha = floatLocked ? fp.dimAlpha : Math.max(0.012, fp.dimAlpha);
    overlay.style.setProperty("--imm-float-bg-alpha", effectiveBgAlpha.toFixed(3));
    overlay.style.setProperty("--imm-float-vignette", fp.vignette.toFixed(3));
    overlay.style.setProperty("--imm-float-text-alpha", fp.textAlpha.toFixed(2));
    document.documentElement.style.setProperty("--imm-float-bar-alpha", fp.barAlpha.toFixed(3));
    document.body.classList.toggle("imm-float-bar-ghost", floatingActive && fp.barAlpha < 0.55);
    document.body.classList.toggle("imm-float-bar-clear", floatingActive && fp.barAlpha < 0.35);
    floatStudioPanelEl.querySelectorAll<HTMLInputElement>("input[data-float-key]").forEach((input) => {
      const key = input.dataset.floatKey as keyof FloatingStagePrefs;
      const pctVal = Math.round(fp[key] * 100);
      input.value = String(pctVal);
      const out = floatStudioPanelEl.querySelector<HTMLElement>(`output[data-float-out="${key}"]`);
      if (out) out.textContent = `${pctVal}%`;
    });
    floatBarEl.querySelectorAll<HTMLButtonElement>("[data-float-ink]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.floatInk === floatInk));
    });
    floatTuneBtn.setAttribute("aria-pressed", String(studioOpen && studioTab === "backdrop"));
    floatPinBtn.setAttribute("aria-pressed", String(floatPinned));
    floatFullBtn.setAttribute("aria-pressed", String(floatFull));
    floatFullBtn.textContent = floatFull ? "还原" : "铺满";
    floatLockBtn.setAttribute("aria-pressed", String(floatLocked));
    floatLockBtn.textContent = floatLocked ? "🔓 解锁" : "🔒 穿透";
    floatLockBtn.title = floatLocked
      ? "当前已穿透中央歌词区 · 点此解除穿透"
      : "锁定中央歌词区鼠标穿透（底部播放栏永不穿透，移至顶部边缘可随时呼出顶栏与退出键）";
    overlay.classList.toggle("has-desktop-bridge", hasDesktopBridge());
  }

  function syncElectronDesktopStage(explicitFull?: boolean) {
    const active = openState && isFloatingMode();
    const bridge = (window as unknown as {
      __WALNUT_WINDOW__?: {
        setDesktopStage?: (opts: { active: boolean; pinned?: boolean; full?: boolean }) => void;
      };
    }).__WALNUT_WINDOW__;
    if (!active) {
      floatLocked = false;
      floatTempInteractive = false;
      floatFull = false;
      document.body.classList.remove("imm-desktop-stage-locked", "imm-float-show-unlock", "imm-float-top-reveal");
    }
    bridge?.setDesktopStage?.({
      active,
      pinned: floatPinned,
      ...(explicitFull !== undefined ? { full: explicitFull } : {}),
    });
  }

  function buildSmartStageTheme(lightSurface: boolean): StageTheme {
    const effMode = effectiveBgMode();
    // 词幕「跟随封面」字色独立于背景模式生效：无论光膜跟随封面、固定色域、3D 透视还是桌面悬浮，全部 5 槽位都鲜明跟随当前专辑封面！
    return resolveCoverLyricTheme(effectiveCoverInput(), lightSurface, effMode === "floating");
  }

  function buildStageTheme(lightSurface: boolean): StageTheme {
    const base = buildSmartStageTheme(lightSurface);
    if (isCrayonMotionActive()) {
      const cp = getCrayonPrefs();
      if (cp.palettePreset === "cover") {
        return {
          ...base,
          lightSurface,
        };
      }
      const pair = resolveCrayonDisplayHexes(lightSurface);
      return {
        ...base,
        ink: pair.ink,
        accent: pair.accent,
        lightSurface,
      };
    }
    const ov = studioPrefs.lyricColors;
    const wm = ov.watermark ?? base.watermark;
    const mf = ov.motif ?? base.motif;
    return {
      ink: ov.ink ?? base.ink,
      accent: ov.accent ?? base.accent,
      dim: ov.dim ?? base.dim,
      ...(wm ? { watermark: wm } : {}),
      ...(mf ? { motif: mf } : {}),
      lightSurface: base.lightSurface,
    };
  }

  function applyStageAppearanceInPlace(liveScalePreview = false, smoothThemeDissolve: boolean | number = true) {
    const prevLightSurface = lastMountedLightSurface;
    const lightSurface = isLightSurfaceNow();
    lastMountedLightSurface = lightSurface;
    overlay.classList.toggle("is-light-surface", openState && lightSurface);
    const effMode = effectiveBgMode();
    const opaqueBg = isOpaqueBgMode(effMode);
    const darkCanvas = openState && opaqueBg && !lightSurface;
    const lightCanvas = openState && opaqueBg && lightSurface;
    document.body.classList.toggle("immersive-dark-canvas", darkCanvas);
    document.body.classList.toggle("immersive-light-canvas", lightCanvas);
    syncUntimedReaderAppearance(lightSurface);
    if (stagePool) {
      const nextTheme = buildStageTheme(lightSurface);
      const nextThemeKey = `${nextTheme.ink}|${nextTheme.accent}|${nextTheme.dim}|${nextTheme.watermark ?? ""}|${nextTheme.motif ?? ""}|${nextTheme.lightSurface}`;
      const themeChanged = Boolean(lastAppliedStageThemeKey && lastAppliedStageThemeKey !== nextThemeKey);
      lastAppliedStageThemeKey = nextThemeKey;

      // Native zero-ghost GPU color interpolation inside lyric-stage.js!
      // Synchronized 1:1 with optical silk backdrop & CSS glass (1120ms dark<->light, 880ms dark<->dark, 480ms presets, 0ms live color drag).
      const themeTransitionMs =
        openState && !liveScalePreview && !isUntimedTrack && themeChanged && smoothThemeDissolve !== false
          ? typeof smoothThemeDissolve === "number"
            ? Math.max(0, smoothThemeDissolve)
            : prevLightSurface !== lightSurface
              ? 1120
              : 880
          : 0;

      stagePool.setAppearance({
        transparent: !isCrayonPaperStageActive(),
        theme: nextTheme,
        lyricScale: studioPrefs.lyricScale,
        liveScalePreview,
        themeTransitionMs,
      });
      if (openState && !isUntimedTrack) {
        stagePool.render(alignedStageTime(lastTimeSec), lastAudio);
      }
    }
  }

  function syncBodyClasses() {
    const effMode = effectiveBgMode();
    const transparent = !isOpaqueBgMode(effMode);
    const floatingCommitted = openState && isFloatingMode();
    const floatingPreviewOnly = Boolean(openState && previewBgMode === "floating" && studioPrefs.bgMode !== "floating");
    const peek3D = Boolean(openState && (effMode === "matrix" || effMode === "detail"));
    const lightSurface = openState && isLightSurfaceNow();
    const darkCanvas = openState && !transparent && !lightSurface;
    const lightCanvas = openState && !transparent && lightSurface;

    document.body.classList.toggle("immersive-open", openState);
    document.body.classList.toggle("immersive-dark-canvas", darkCanvas);
    document.body.classList.toggle("immersive-light-canvas", lightCanvas);
    document.body.classList.toggle("imm-desktop-stage", floatingCommitted);
    document.body.classList.toggle("imm-desktop-stage-preview", floatingPreviewOnly);
    document.body.classList.toggle("imm-desktop-stage-full", floatingCommitted && floatFull);
    document.body.classList.toggle("imm-peek-3d", peek3D);
    document.body.classList.toggle("imm-studio-open", openState && studioOpen);
    overlay.classList.toggle("is-transparent", transparent);
    overlay.classList.toggle("is-floating", floatingCommitted);
    overlay.classList.toggle("is-preview-floating", floatingPreviewOnly);
    overlay.classList.toggle("is-light-surface", lightSurface);
    overlay.dataset.bgMode = effMode;
    syncFloatVisualVars();
    syncStudioUiFromPrefs();
  }

  function schedule3DSleepIfOpaque() {
    if (block3DTimer !== undefined) {
      window.clearTimeout(block3DTimer);
      block3DTimer = undefined;
    }
    const effMode = effectiveBgMode();
    if (effMode === "floating") {
      backdropBlocks3D = true;
    } else if (effMode === "matrix" || effMode === "detail") {
      backdropBlocks3D = false;
    } else {
      block3DTimer = window.setTimeout(() => {
        const cur = effectiveBgMode();
        if (openState && (isOpaqueBgMode(cur) || cur === "floating")) backdropBlocks3D = true;
        block3DTimer = undefined;
      }, 460);
    }
  }

  function cancelWake3DRafs() {
    if (wake3DRafA) cancelAnimationFrame(wake3DRafA);
    if (wake3DRafB) cancelAnimationFrame(wake3DRafB);
    wake3DRafA = 0;
    wake3DRafB = 0;
  }

  function applyEffectiveVisualMode(prevEff: ImmersiveBgMode, nextEff: ImmersiveBgMode, notify3D: boolean) {
    cancelWake3DRafs();
    if (prevEff === "optical" && nextEff !== "optical") {
      opticalFadeKeepAliveUntil = performance.now() + 520;
    }
    if (nextEff === "optical" && !isCrayonMotionActive()) {
      const ob = ensureOpticalBackdrop();
      if (ob) {
        ob.setParams(studioPrefs.optical);
        ob.setPaletteTarget(effectivePaletteId(), effectiveCoverInput(), !openState, isAppLightTheme());
        ob.render(lastTimeSec, {
          flowTime: opticalFlowClock,
          level: lastAudio.level,
          pulse: opticalBeatSwell,
          ripples: opticalRipples,
        }, 0.016);
      }
    } else if (isCrayonPaperStageActive()) {
      opticalBackdrop?.suspend();
    }

    const isPreviewing = previewBgMode !== null;
    const needs3DWake = (nextEff === "matrix" || nextEff === "detail") && backdropBlocks3D;
    if (needs3DWake) {
      // 2-frame lead Three.js wakeup behind the curtain -> ZERO first-frame hitch!
      if (block3DTimer !== undefined) {
        window.clearTimeout(block3DTimer);
        block3DTimer = undefined;
      }
      backdropBlocks3D = false;
      if (notify3D) hooks.onBgModeChange?.(nextEff, openState, isPreviewing);
      wake3DRafA = requestAnimationFrame(() => {
        wake3DRafA = 0;
        wake3DRafB = requestAnimationFrame(() => {
          wake3DRafB = 0;
          if (!openState || effectiveBgMode() !== nextEff) return;
          syncBodyClasses();
          if (openState) applyStageAppearanceInPlace();
        });
      });
      return;
    }

    if (notify3D) {
      hooks.onBgModeChange?.(nextEff, openState, isPreviewing);
    }
    schedule3DSleepIfOpaque();
    syncBodyClasses();
    if (openState) applyStageAppearanceInPlace();
  }

  function clearBgHoverPreview(immediate = false) {
    if (previewIntentTimer !== undefined) {
      window.clearTimeout(previewIntentTimer);
      previewIntentTimer = undefined;
    }
    if (previewLeaveTimer !== undefined) {
      window.clearTimeout(previewLeaveTimer);
      previewLeaveTimer = undefined;
    }
    const doRevert = () => {
      cancelWake3DRafs();
      if (previewBgMode === null) return;
      const prevEff = effectiveBgMode();
      previewBgMode = null;
      const nextEff = effectiveBgMode();
      applyEffectiveVisualMode(prevEff, nextEff, true);
    };
    if (immediate) doRevert();
    else previewLeaveTimer = window.setTimeout(doRevert, 90);
  }

  function clearPaletteHoverPreview() {
    if (previewPaletteId === null) return;
    previewPaletteId = null;
    if (opticalBackdrop) {
      opticalBackdrop.setPaletteTarget(studioPrefs.optical.paletteId, effectiveCoverInput(), false, isAppLightTheme());
    }
    syncStudioUiFromPrefs();
    if (openState && effectiveBgMode() === "optical") {
      applyStageAppearanceInPlace();
    }
  }

  function applyFontWithMorph(targetId: ImmersiveFontId, animate = true, baseDurationMs = 420) {
    if (targetId === appliedFontId) return;
    const preset = getFontPreset(targetId);
    const seq = ++fontMorphSeq;
    void warmFont(preset).then(() => {
      if (seq !== fontMorphSeq) return;
      if (targetId === appliedFontId) return;
      const untimedScroll = overlay.querySelector<HTMLElement>("#imm-untimed-scroll");
      if (untimedScroll) untimedScroll.style.fontFamily = preset.stack;

      if (!stagePool || !openState || isUntimedTrack) {
        appliedFontId = targetId;
        stagePool?.setFontFamily(preset.stack);
        return;
      }

      if (!animate) {
        appliedFontId = targetId;
        stagePool.setFontFamily(preset.stack);
        stagePool.render(alignedStageTime(lastTimeSec), lastAudio);
        return;
      }

      // Synchronously flush outgoing font framebuffer, then run live-tracking tempo-adaptive particle reconstruction!
      const nowMs = performance.now();
      const tNow = alignedStageTime(lastTimeSec);
      stagePool.render(tNow, lastAudio);
      const srcCanvas = stagePool.getActiveCanvas();
      const lightSurface = isLightSurfaceNow();
      const theme = buildStageTheme(lightSurface);
      particleMorph.morphFont(
        srcCanvas,
        () => {
          appliedFontId = targetId;
          if (!stagePool) return;
          stagePool.setFontFamily(preset.stack);
          stagePool.render(alignedStageTime(lastTimeSec), lastAudio);
        },
        {
          ink: theme.ink,
          accent: theme.accent,
          lightSurface: Boolean(theme.lightSurface),
        },
        {
          durationMs: baseDurationMs,
          liveState: getLiveLyricState(tNow, nowMs),
        },
      );
    });
  }

  function clearFontHoverPreview(immediate = false) {
    if (fontPreviewIntentTimer !== undefined) {
      window.clearTimeout(fontPreviewIntentTimer);
      fontPreviewIntentTimer = undefined;
    }
    if (fontPreviewLeaveTimer !== undefined) {
      window.clearTimeout(fontPreviewLeaveTimer);
      fontPreviewLeaveTimer = undefined;
    }
    const doRevert = () => {
      if (isCrayonMotionActive()) {
        if (previewCrayonFontId === null) return;
        previewCrayonFontId = null;
        syncStudioUiFromPrefs();
        pushCrayonParamsToStage();
        if (openState && !isUntimedTrack) {
          stagePool?.render(alignedStageTime(lastTimeSec), lastAudio);
        }
        return;
      }
      if (previewFontId === null && appliedFontId === studioPrefs.fontId) return;
      previewFontId = null;
      syncStudioUiFromPrefs();
      applyFontWithMorph(studioPrefs.fontId, true);
    };
    if (immediate) doRevert();
    else fontPreviewLeaveTimer = window.setTimeout(doRevert, 90);
  }

  const STAGE_WARM_TTL_MS = 15_000;
  let warmDisposeTimer: number | undefined;
  let opticalLastRenderMs = 0;
  let lastStageTrackKey = "";
  let lastStageRawLinesRef: Lrc[] | null = null;

  // 应用空闲时提前预热用户保存的词幕字体
  {
    const runFontPrewarm = () => {
      void warmFont(getFontPreset(studioPrefs.fontId));
    };
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void })
      .requestIdleCallback;
    if (ric) ric(runFontPrewarm, { timeout: 2500 });
    else window.setTimeout(runFontPrewarm, 1200);
  }

  function destroyStage() {
    if (warmDisposeTimer !== undefined) {
      window.clearTimeout(warmDisposeTimer);
      warmDisposeTimer = undefined;
    }
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
    if (stagePool) {
      stagePool.disposeAll();
      stagePool = null;
    }
    destroyOpticalBackdrop();
  }

  function mountStage() {
    destroyStage();
    const w = Math.max(320, window.innerWidth);
    const h = Math.max(240, window.innerHeight);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const preset = getFontPreset(studioPrefs.fontId);

    const lightSurface = isLightSurfaceNow();
    lastMountedLightSurface = lightSurface;
    overlay.classList.toggle("is-light-surface", openState && lightSurface);

    if (effectiveBgMode() === "optical" && !isCrayonMotionActive()) {
      const ob = ensureOpticalBackdrop();
      if (ob) {
        ob.setSize(w, h, dpr);
        ob.setParams(studioPrefs.optical);
        ob.setPaletteTarget(effectivePaletteId(), effectiveCoverInput(), true, isAppLightTheme());
        ob.render(lastTimeSec, {
          flowTime: opticalFlowClock,
          level: lastAudio.level,
          pulse: opticalBeatSwell,
          ripples: opticalRipples,
        }, 0.016);
      }
    }

    const initTheme = buildStageTheme(lightSurface);
    lastAppliedStageThemeKey = `${initTheme.ink}|${initTheme.accent}|${initTheme.dim}|${initTheme.watermark ?? ""}|${initTheme.motif ?? ""}|${initTheme.lightSurface}`;
    appliedFontId = studioPrefs.fontId;

    stagePool = new StagePoolManager(
      canvasHost,
      {
        width: w,
        height: h,
        dpr,
        theme: initTheme,
        fontFamily: preset.stack,
        transparent: !isCrayonPaperStageActive(),
        lyricScale: studioPrefs.lyricScale,
      },
      studioPrefs.motionStyleId,
    );
    pushCrayonParamsToStage();
    stagePool.setLines(isUntimedTrack ? [] : stageLines, true);
    const initT = alignedStageTime(lastTimeSec);
    stagePool.ensureActiveMounted(initT, lastAudio);
    updateSubtitleDock(initT, true);

    void warmFont(preset).then(() => {
      if (stagePool) {
        stagePool.setFontFamily(preset.stack);
        if (openState && !isUntimedTrack) {
          stagePool.render(alignedStageTime(lastTimeSec), lastAudio);
        }
      }
    });

    resizeObserver = new ResizeObserver(() => {
      particleMorph.cancel();
      const nw = Math.max(320, window.innerWidth);
      const nh = Math.max(240, window.innerHeight);
      const ndpr = Math.min(2, window.devicePixelRatio || 1);
      opticalBackdrop?.setSize(nw, nh, ndpr);
      if (stagePool) {
        stagePool.setSize(nw, nh, ndpr);
        if (openState && !isUntimedTrack) {
          stagePool.render(alignedStageTime(lastTimeSec), lastAudio);
        }
      }
    });
    resizeObserver.observe(overlay);
  }

  // ===== Studio Drawer Interactions =====
  studioTrigger.addEventListener("click", (e) => {
    e.stopPropagation();
    setStudioOpen(!studioOpen);
  });

  studioCloseBtn.addEventListener("click", () => setStudioOpen(false));

  studioTabsEl.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-studio-tab]");
    const next = btn?.dataset.studioTab as StudioTabId | undefined;
    if (!next) return;
    setStudioTab(next);
  });

  // Tab 1: Background gallery cards (hover live preview -> leave smooth revert -> click commit!)
  bgGridEl.addEventListener("pointerover", (e) => {
    if (e.pointerType !== "mouse") return;
    const card = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-bg-card]");
    if (!card || card.hidden) return;
    const rawTarget = card.dataset.bgCard || "";
    const target = (rawTarget === "water" ? "optical" : rawTarget) as ImmersiveBgMode;
    if (previewLeaveTimer !== undefined) {
      window.clearTimeout(previewLeaveTimer);
      previewLeaveTimer = undefined;
    }
    // Immediate background prewarm (skip optical prewarm when Crayon water is active!)
    if (target === "optical" && !isCrayonMotionActive()) prewarmOpticalBackdrop();
    if (target === effectiveBgMode()) return;

    if (previewIntentTimer !== undefined) window.clearTimeout(previewIntentTimer);
    previewIntentTimer = window.setTimeout(() => {
      previewIntentTimer = undefined;
      if (!studioOpen || !openState) return;
      const prevEff = effectiveBgMode();
      previewBgMode = target === studioPrefs.bgMode ? null : target;
      const nextEff = effectiveBgMode();
      if (prevEff !== nextEff) {
        applyEffectiveVisualMode(prevEff, nextEff, true);
      }
    }, 110);
  });

  bgGridEl.addEventListener("pointerleave", (e) => {
    if (e.pointerType !== "mouse") return;
    clearBgHoverPreview(false);
  });

  bgGridEl.addEventListener("click", (e) => {
    const card = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-bg-card]");
    if (!card || card.hidden) return;
    const rawNext = card.dataset.bgCard || "";
    if (!rawNext) return;
    const next = (rawNext === "water" ? "optical" : rawNext) as ImmersiveBgMode;
    applyBgMode(next);
  });

  // Tab 1: Optical palette swatches (hover live 480ms glide + lyric contrast preview!)
  palGridEl.addEventListener("pointerover", (e) => {
    if (e.pointerType !== "mouse" || studioPrefs.bgMode !== "optical") return;
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-opt-palette]");
    const pid = btn?.dataset.optPalette as OpticalPaletteId | undefined;
    if (!pid || pid === effectivePaletteId()) return;
    previewPaletteId = pid === studioPrefs.optical.paletteId ? null : pid;
    opticalBackdrop?.setPaletteTarget(effectivePaletteId(), effectiveCoverInput(), false, isAppLightTheme());
    syncStudioUiFromPrefs();
    if (openState) applyStageAppearanceInPlace();
  });

  palGridEl.addEventListener("pointerleave", (e) => {
    if (e.pointerType !== "mouse") return;
    clearPaletteHoverPreview();
  });

  palGridEl.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-opt-palette]");
    const pid = btn?.dataset.optPalette as OpticalPaletteId | undefined;
    if (!pid) return;
    previewPaletteId = null;
    studioPrefs.optical.paletteId = pid;
    opticalBackdrop?.setPaletteTarget(pid, effectiveCoverInput(), false, isAppLightTheme());
    persistStudioPrefs(studioPrefs, true);
    syncStudioUiFromPrefs();
    if (openState) applyStageAppearanceInPlace();
  });

  optShapeSegEl.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-opt-shape]");
    if (!btn) return;
    const raw = Number(btn.dataset.optShape);
    studioPrefs.optical.surfaceShape = (raw === 1 ? 1 : raw === 2 ? 2 : 0) as 0 | 1 | 2;
    opticalBackdrop?.setParams({ surfaceShape: studioPrefs.optical.surfaceShape });
    persistStudioPrefs(studioPrefs, true);
    syncStudioUiFromPrefs();
  });

  optPanelEl.querySelectorAll<HTMLInputElement>("input[data-opt-key]").forEach((input) => {
    const key = input.dataset.optKey as keyof OpticalMaterialPrefs;
    input.addEventListener("input", () => {
      const val = Number(input.value);
      if (!Number.isFinite(val)) return;
      (studioPrefs.optical as Record<string, unknown>)[key] = val;
      opticalBackdrop?.setParams({ [key]: val } as Partial<OpticalMaterialPrefs>);
      const out = optPanelEl.querySelector<HTMLElement>(`output[data-opt-out="${String(key)}"]`);
      if (out) out.textContent = formatOpticalVal(String(key), val);
      if (key === "lightSpeed") {
        speedChipsEl.querySelectorAll<HTMLButtonElement>("[data-opt-speed]").forEach((btn) => {
          btn.setAttribute("aria-pressed", String(Math.abs(Number(btn.dataset.optSpeed) - val) < 0.025));
        });
      }
      persistStudioPrefs(studioPrefs, false);
    });
    input.addEventListener("change", () => {
      persistStudioPrefs(studioPrefs, true);
    });
  });

  speedChipsEl.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-opt-speed]");
    if (!btn) return;
    const v = Number(btn.dataset.optSpeed);
    if (!Number.isFinite(v)) return;
    studioPrefs.optical.lightSpeed = v;
    opticalBackdrop?.setParams({ lightSpeed: v });
    persistStudioPrefs(studioPrefs, true);
    syncStudioUiFromPrefs();
  });

  optBeatBtn.addEventListener("click", () => {
    triggerOpticalBeat(1.18);
    optBeatBtn.classList.add("is-pulse");
    window.setTimeout(() => optBeatBtn.classList.remove("is-pulse"), 220);
  });

  optResetBtn.addEventListener("click", () => {
    previewPaletteId = null;
    studioPrefs.optical = { ...DEFAULT_OPTICAL_PREFS };
    opticalBackdrop?.setParams(studioPrefs.optical);
    opticalBackdrop?.setPaletteTarget(studioPrefs.optical.paletteId, effectiveCoverInput(), false, isAppLightTheme());
    persistStudioPrefs(studioPrefs, true);
    syncStudioUiFromPrefs();
    if (openState && effectiveBgMode() === "optical") applyStageAppearanceInPlace();
  });

  // Tab 2: Motion style registry (hover prewarm + zero-flash atomic switch) & Hi-DPI Lyric Scale!
  motionGridEl.addEventListener("pointerenter", (e) => {
    const card = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-motion-id]");
    const id = card?.dataset.motionId;
    if (id && stagePool && id !== stagePool.currentStyleId) {
      void stagePool.prewarm(id, alignedStageTime(lastTimeSec), lastAudio);
    }
  }, true);

  motionGridEl.addEventListener("click", (e) => {
    const card = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-motion-id]");
    const id = card?.dataset.motionId;
    if (!id || id === studioPrefs.motionStyleId) return;
    previewCrayonFontId = null;
    studioPrefs.motionStyleId = id;
    persistStudioPrefs(studioPrefs, true);
    if (id === "crayon") {
      warmCrayonHwFonts();
      if (isOpaqueBgMode(effectiveBgMode())) opticalBackdrop?.suspend();
    } else if (effectiveBgMode() === "optical") {
      prewarmOpticalBackdrop();
    }
    syncStudioUiFromPrefs();
    syncBodyClasses();
    if (stagePool) {
      pushCrayonParamsToStage();
      void stagePool.switchStyle(id, () => alignedStageTime(lastTimeSec), () => lastAudio).then(() => {
        pushCrayonParamsToStage();
        if (id !== "crayon") {
          stagePool?.setFontFamily(getFontPreset(studioPrefs.fontId).stack);
        }
        applyStageAppearanceInPlace(false);
        syncBodyClasses();
      });
    }
  });

  // Tab 2 (Crayon): 4 real-time native crayon stage sliders + reset
  crayonMotionPanelEl.querySelectorAll<HTMLInputElement>("input[data-crayon-key]").forEach((input) => {
    const key = input.dataset.crayonKey as keyof Pick<
      CrayonStudioPrefs,
      "rippleStrength" | "scatterStrength" | "waxRoughness" | "dofStrength"
    >;
    input.addEventListener("input", () => {
      const val = Number(input.value);
      if (!Number.isFinite(val)) return;
      updateCrayonPrefs({ [key]: val }, false);
      const out = crayonMotionPanelEl.querySelector<HTMLElement>(`output[data-crayon-out="${key}"]`);
      if (out) out.textContent = val.toFixed(2);
      pushCrayonParamsToStage();
      if (openState && !isUntimedTrack) {
        stagePool?.render(alignedStageTime(lastTimeSec), lastAudio);
      }
    });
    input.addEventListener("change", () => {
      persistStudioPrefs(studioPrefs, true);
    });
  });

  crayonResetBtn.addEventListener("click", () => {
    updateCrayonPrefs(
      {
        rippleStrength: DEFAULT_CRAYON_STUDIO_PREFS.rippleStrength,
        scatterStrength: DEFAULT_CRAYON_STUDIO_PREFS.scatterStrength,
        waxRoughness: DEFAULT_CRAYON_STUDIO_PREFS.waxRoughness,
        dofStrength: DEFAULT_CRAYON_STUDIO_PREFS.dofStrength,
      },
      true,
    );
    pushCrayonParamsToStage();
    syncStudioUiFromPrefs();
    if (openState && !isUntimedTrack) {
      stagePool?.render(alignedStageTime(lastTimeSec), lastAudio);
    }
  });

  function applyLyricScale(nextScale: number, commitRebake: boolean) {
    const clamped = Math.round(Math.min(1.5, Math.max(0.75, nextScale)) * 100) / 100;
    studioPrefs.lyricScale = clamped;
    syncStudioUiFromPrefs();
    if (scaleRebakeTimer !== undefined) {
      window.clearTimeout(scaleRebakeTimer);
      scaleRebakeTimer = undefined;
    }
    if (commitRebake) {
      applyStageAppearanceInPlace(false);
      persistStudioPrefs(studioPrefs, true);
    } else {
      // 120fps instant camera preview while dragging, followed by Hi-DPI glyph rebake!
      applyStageAppearanceInPlace(true);
      persistStudioPrefs(studioPrefs, false);
      scaleRebakeTimer = window.setTimeout(() => {
        scaleRebakeTimer = undefined;
        applyStageAppearanceInPlace(false);
      }, 190);
    }
  }

  scaleRange.addEventListener("input", () => {
    applyLyricScale(Number(scaleRange.value) / 100, false);
  });
  scaleRange.addEventListener("change", () => {
    applyLyricScale(Number(scaleRange.value) / 100, true);
  });
  scaleChipsEl.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-lyric-scale]");
    if (!btn) return;
    applyLyricScale(Number(btn.dataset.lyricScale), true);
  });
  scaleResetBtn.addEventListener("click", () => applyLyricScale(1.0, true));

  // 5-Channel (CineType) / 2-Channel (Crayon) Compact Swatch Dock + Inline Bespoke 2D HSV Studio (60fps live tint)
  function commitActiveSlotHex(hex: string, persistNow: boolean) {
    if (!activeColorSlot || !/^#[0-9a-f]{6}$/i.test(hex)) return;
    const norm = hex.toLowerCase();
    if (isCrayonMotionActive()) {
      if (activeColorSlot !== "ink" && activeColorSlot !== "accent") return;
      const resolved = resolveCrayonDisplayHexes(isLightSurfaceNow());
      const patch: Partial<CrayonStudioPrefs> = {
        palettePreset: "custom",
        ink: activeColorSlot === "ink" ? norm : resolved.ink,
        accent: activeColorSlot === "accent" ? norm : resolved.accent,
      };
      updateCrayonPrefs(patch, persistNow);
      resolvedSlotHexMap[activeColorSlot] = norm;
      pushCrayonParamsToStage();
      syncStudioUiFromPrefs();
      if (openState) applyStageAppearanceInPlace(false, 0);
      return;
    }
    studioPrefs.lyricColors[activeColorSlot] = norm;
    resolvedSlotHexMap[activeColorSlot] = norm;
    persistStudioPrefs(studioPrefs, persistNow);
    syncStudioUiFromPrefs();
    if (openState) applyStageAppearanceInPlace(false, persistNow ? 220 : false);
  }

  crayonColorPresetsEl.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-crayon-color-preset]");
    const pid = btn?.dataset.crayonColorPreset as CrayonColorPresetId | undefined;
    if (!pid) return;
    updateCrayonPrefs({ palettePreset: pid, ink: undefined, accent: undefined }, true);
    pushCrayonParamsToStage();
    syncStudioUiFromPrefs();
    if (activeColorSlot) setActiveColorSlot(activeColorSlot);
    if (openState) applyStageAppearanceInPlace(false, 0);
  });

  colorPresetsEl.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-color-preset]");
    const pid = btn?.dataset.colorPreset;
    if (!pid) return;
    const preset = LYRIC_COLOR_PRESETS.find((p) => p.id === pid);
    if (!preset) return;
    studioPrefs.lyricColors = { ...preset.colors };
    persistStudioPrefs(studioPrefs, true);
    syncStudioUiFromPrefs();
    if (activeColorSlot) setActiveColorSlot(activeColorSlot);
    if (openState) applyStageAppearanceInPlace(false, 480);
  });

  colorResetBtn.addEventListener("click", () => {
    if (isCrayonMotionActive()) {
      updateCrayonPrefs({ palettePreset: "cobalt-crimson", ink: undefined, accent: undefined }, true);
      pushCrayonParamsToStage();
      syncStudioUiFromPrefs();
      if (activeColorSlot) setActiveColorSlot(activeColorSlot);
      if (openState) applyStageAppearanceInPlace(false, 0);
      return;
    }
    if (!LYRIC_COLOR_SLOTS.some((s) => Boolean(studioPrefs.lyricColors[s.key]))) return;
    studioPrefs.lyricColors = {};
    persistStudioPrefs(studioPrefs, true);
    syncStudioUiFromPrefs();
    if (activeColorSlot) setActiveColorSlot(activeColorSlot);
    if (openState) applyStageAppearanceInPlace(false, 480);
  });

  colorSlotsEl.addEventListener("click", (e) => {
    const well = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-color-slot]");
    const slotKey = well?.dataset.colorSlot as LyricColorSlotKey | undefined;
    if (!slotKey || well?.hidden) return;
    setActiveColorSlot(activeColorSlot === slotKey ? null : slotKey);
  });

  hsvCloseBtn.addEventListener("click", () => setActiveColorSlot(null));

  hsvSlotResetBtn.addEventListener("click", () => {
    if (!activeColorSlot) return;
    if (isCrayonMotionActive()) {
      const def = isLightSurfaceNow() ? CRAYON_COLOR_PRESETS[0].light : CRAYON_COLOR_PRESETS[0].dark;
      const cp = getCrayonPrefs();
      const otherKey = activeColorSlot === "ink" ? "accent" : "ink";
      const hasOtherCustom = Boolean(cp[otherKey]);
      if (!hasOtherCustom) {
        updateCrayonPrefs({ palettePreset: "cobalt-crimson", ink: undefined, accent: undefined }, true);
      } else {
        updateCrayonPrefs({ [activeColorSlot]: def[activeColorSlot as "ink" | "accent"] }, true);
      }
      pushCrayonParamsToStage();
      syncStudioUiFromPrefs();
      setActiveColorSlot(activeColorSlot);
      if (openState) applyStageAppearanceInPlace(false, 0);
      return;
    }
    if (!studioPrefs.lyricColors[activeColorSlot]) return;
    delete studioPrefs.lyricColors[activeColorSlot];
    persistStudioPrefs(studioPrefs, true);
    syncStudioUiFromPrefs();
    setActiveColorSlot(activeColorSlot);
    if (openState) applyStageAppearanceInPlace(false, 420);
  });

  const applyImmSvPointer = (e: PointerEvent, persistNow: boolean) => {
    const r = hsvSvBoxEl.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    activeSlotHsv.s = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    activeSlotHsv.v = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height));
    const [cr, cg, cb] = immHsvToRgb(activeSlotHsv.h, activeSlotHsv.s, activeSlotHsv.v);
    commitActiveSlotHex(immRgbToHex(cr, cg, cb), persistNow);
  };
  hsvSvBoxEl.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !activeColorSlot) return;
    e.preventDefault();
    try { hsvSvBoxEl.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    applyImmSvPointer(e, false);
  });
  hsvSvBoxEl.addEventListener("pointermove", (e) => {
    if (e.buttons !== 1 || !activeColorSlot) return;
    applyImmSvPointer(e, false);
  });
  hsvSvBoxEl.addEventListener("pointerup", () => {
    if (activeColorSlot) persistStudioPrefs(studioPrefs, true);
  });

  const applyImmHuePointer = (e: PointerEvent, persistNow: boolean) => {
    const r = hsvHueBarEl.getBoundingClientRect();
    if (r.width <= 0) return;
    activeSlotHsv.h = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * 359.5;
    if (activeSlotHsv.s < 0.08) activeSlotHsv.s = 0.65;
    if (activeSlotHsv.v < 0.14) activeSlotHsv.v = 0.90;
    const [cr, cg, cb] = immHsvToRgb(activeSlotHsv.h, activeSlotHsv.s, activeSlotHsv.v);
    commitActiveSlotHex(immRgbToHex(cr, cg, cb), persistNow);
  };
  hsvHueBarEl.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !activeColorSlot) return;
    e.preventDefault();
    try { hsvHueBarEl.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    applyImmHuePointer(e, false);
  });
  hsvHueBarEl.addEventListener("pointermove", (e) => {
    if (e.buttons !== 1 || !activeColorSlot) return;
    applyImmHuePointer(e, false);
  });
  hsvHueBarEl.addEventListener("pointerup", () => {
    if (activeColorSlot) persistStudioPrefs(studioPrefs, true);
  });

  hsvHexInput.addEventListener("input", () => {
    const raw = hsvHexInput.value.trim();
    const norm = raw.startsWith("#") ? raw : "#" + raw;
    if (!/^#[0-9a-f]{6}$/i.test(norm) || !activeColorSlot) return;
    const rgb = immHexToRgb(norm);
    if (rgb) {
      const next = immRgbToHsv(rgb[0], rgb[1], rgb[2]);
      if (next.s > 0.01) activeSlotHsv.h = next.h;
      activeSlotHsv.s = next.s;
      activeSlotHsv.v = next.v;
    }
    commitActiveSlotHex(norm, true);
  });

  hsvQuicksEl.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-hsv-quick]");
    const hex = btn?.dataset.hsvQuick;
    if (!hex || !activeColorSlot) return;
    const rgb = immHexToRgb(hex);
    if (rgb) {
      const next = immRgbToHsv(rgb[0], rgb[1], rgb[2]);
      if (next.s > 0.01) activeSlotHsv.h = next.h;
      activeSlotHsv.s = next.s;
      activeSlotHsv.v = next.v;
    }
    commitActiveSlotHex(hex, true);
  });

  // Tab 3: Film Typography picker — CineType particle morph / Crayon clean direct live switch (3 handwritten + 6 editorial)
  function handleCrayonFontHover(nextId: CrayonStudioFontId) {
    if (fontPreviewLeaveTimer !== undefined) {
      window.clearTimeout(fontPreviewLeaveTimer);
      fontPreviewLeaveTimer = undefined;
    }
    const cur = previewCrayonFontId ?? getCrayonPrefs().fontId;
    if (nextId === cur) return;
    if (fontPreviewIntentTimer !== undefined) window.clearTimeout(fontPreviewIntentTimer);
    fontPreviewIntentTimer = window.setTimeout(() => {
      fontPreviewIntentTimer = undefined;
      if (!studioOpen || !openState || studioTab !== "type" || !isCrayonMotionActive()) return;
      previewCrayonFontId = nextId === getCrayonPrefs().fontId ? null : nextId;
      syncStudioUiFromPrefs();
      pushCrayonParamsToStage(nextId);
      if (openState && !isUntimedTrack) {
        stagePool?.render(alignedStageTime(lastTimeSec), lastAudio);
      }
    }, 65);
  }

  function handleCrayonFontClick(nextId: CrayonStudioFontId) {
    if (fontPreviewIntentTimer !== undefined) {
      window.clearTimeout(fontPreviewIntentTimer);
      fontPreviewIntentTimer = undefined;
    }
    if (fontPreviewLeaveTimer !== undefined) {
      window.clearTimeout(fontPreviewLeaveTimer);
      fontPreviewLeaveTimer = undefined;
    }
    previewCrayonFontId = null;
    updateCrayonPrefs({ fontId: nextId }, true);
    pushCrayonParamsToStage(nextId);
    syncStudioUiFromPrefs();
    if (openState && !isUntimedTrack) {
      stagePool?.render(alignedStageTime(lastTimeSec), lastAudio);
    }
  }

  crayonFontSectionEl.addEventListener("pointerover", (e) => {
    if (e.pointerType !== "mouse" || !isCrayonMotionActive()) return;
    const item = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-font-id]");
    const nextId = item?.dataset.fontId as CrayonStudioFontId | undefined;
    if (nextId) handleCrayonFontHover(nextId);
  });
  crayonFontSectionEl.addEventListener("pointerleave", (e) => {
    if (e.pointerType !== "mouse") return;
    clearFontHoverPreview(false);
  });
  crayonFontSectionEl.addEventListener("click", (e) => {
    const item = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-font-id]");
    const nextId = item?.dataset.fontId as CrayonStudioFontId | undefined;
    if (nextId && isCrayonMotionActive()) handleCrayonFontClick(nextId);
  });

  fontListEl.addEventListener("pointerover", (e) => {
    if (e.pointerType !== "mouse") return;
    const item = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-font-id]");
    const nextId = item?.dataset.fontId as ImmersiveFontId | undefined;
    if (!nextId) return;
    if (isCrayonMotionActive()) {
      handleCrayonFontHover(nextId);
      return;
    }
    if (fontPreviewLeaveTimer !== undefined) {
      window.clearTimeout(fontPreviewLeaveTimer);
      fontPreviewLeaveTimer = undefined;
    }
    if (nextId === (previewFontId ?? studioPrefs.fontId)) return;
    if (fontPreviewIntentTimer !== undefined) window.clearTimeout(fontPreviewIntentTimer);
    fontPreviewIntentTimer = window.setTimeout(() => {
      fontPreviewIntentTimer = undefined;
      if (!studioOpen || !openState || studioTab !== "type") return;
      previewFontId = nextId === studioPrefs.fontId ? null : nextId;
      syncStudioUiFromPrefs();
      applyFontWithMorph(nextId, true, 420);
    }, 65);
  });

  fontListEl.addEventListener("pointerleave", (e) => {
    if (e.pointerType !== "mouse") return;
    clearFontHoverPreview(false);
  });

  fontListEl.addEventListener("click", (e) => {
    const item = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-font-id]");
    const nextId = item?.dataset.fontId as ImmersiveFontId | undefined;
    if (!nextId) return;
    if (isCrayonMotionActive()) {
      handleCrayonFontClick(nextId);
      return;
    }
    if (fontPreviewIntentTimer !== undefined) {
      window.clearTimeout(fontPreviewIntentTimer);
      fontPreviewIntentTimer = undefined;
    }
    if (fontPreviewLeaveTimer !== undefined) {
      window.clearTimeout(fontPreviewLeaveTimer);
      fontPreviewLeaveTimer = undefined;
    }
    const changed = nextId !== studioPrefs.fontId;
    studioPrefs.fontId = nextId;
    previewFontId = null;
    if (changed) persistStudioPrefs(studioPrefs, true);
    syncStudioUiFromPrefs();
    // If already showing this font from hover preview, commit cleanly with ZERO redundant shatter!
    if (appliedFontId !== nextId) {
      applyFontWithMorph(nextId, true, 460);
    }
  });

  // Safety guard: reliably clear dangling hover previews if pointer flicks out or window blurs!
  const onPreviewGuardPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || !openState) return;
    const x = e.clientX;
    const y = e.clientY;
    if (previewBgMode !== null) {
      const r = bgGridEl.getBoundingClientRect();
      if (r.width <= 0 || x < r.left - 8 || x > r.right + 8 || y < r.top - 8 || y > r.bottom + 8) {
        if (previewLeaveTimer === undefined) clearBgHoverPreview(false);
      }
    }
    if (previewPaletteId !== null) {
      const r = palGridEl.getBoundingClientRect();
      if (r.width <= 0 || x < r.left - 8 || x > r.right + 8 || y < r.top - 8 || y > r.bottom + 8) {
        clearPaletteHoverPreview();
      }
    }
    if (previewFontId !== null || previewCrayonFontId !== null) {
      const r1 = fontListEl.getBoundingClientRect();
      const r2 = crayonFontSectionEl.hidden ? null : crayonFontSectionEl.getBoundingClientRect();
      const inR1 = r1.width > 0 && x >= r1.left - 8 && x <= r1.right + 8 && y >= r1.top - 8 && y <= r1.bottom + 8;
      const inR2 = Boolean(r2 && r2.width > 0 && x >= r2.left - 8 && x <= r2.right + 8 && y >= r2.top - 8 && y <= r2.bottom + 8);
      if (!inR1 && !inR2) {
        if (fontPreviewLeaveTimer === undefined) clearFontHoverPreview(false);
      }
    }
  };
  window.addEventListener("pointermove", onPreviewGuardPointerMove, { passive: true });
  window.addEventListener("blur", () => {
    if (!openState) return;
    clearBgHoverPreview(true);
    clearPaletteHoverPreview();
    clearFontHoverPreview(true);
  });

  // Layer-3 Desktop Disk Vault Hydration on boot (restores prefs across updates/port changes!)
  void hydrateStudioPrefsFromDisk(studioPrefs, (hydrated) => {
    studioPrefs = hydrated;
    appliedFontId = studioPrefs.fontId;
    opticalBackdrop?.setParams(studioPrefs.optical);
    opticalBackdrop?.setPaletteTarget(studioPrefs.optical.paletteId, effectiveCoverInput(), true, isAppLightTheme());
    pushCrayonParamsToStage();
    syncBodyClasses();
    if (openState) {
      if (!isCrayonMotionActive()) {
        const preset = getFontPreset(studioPrefs.fontId);
        stagePool?.setFontFamily(preset.stack);
      }
      applyStageAppearanceInPlace(false, false);
    }
  });

  const onOutsidePointerDown = (e: PointerEvent) => {
    const target = e.target as Node | null;
    if (
      studioOpen &&
      (!target || (!studioDrawer.contains(target) && !studioTrigger.contains(target) && !floatTuneBtn.contains(target)))
    ) {
      setStudioOpen(false);
    }
    if (matchMenuOpen && (!target || (!matchMenu.contains(target) && !matchTrigger.contains(target)))) {
      setMatchMenuOpen(false);
    }
  };
  window.addEventListener("pointerdown", onOutsidePointerDown, true);

  const onOverlayKeyDown = (e: KeyboardEvent) => {
    if (!openState || e.key !== "Escape") return;
    if (studioOpen) {
      e.stopPropagation();
      setStudioOpen(false);
    } else if (matchMenuOpen) {
      e.stopPropagation();
      setMatchMenuOpen(false);
    }
  };
  window.addEventListener("keydown", onOverlayKeyDown, true);

  untimedMatchBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    setMatchMenuOpen(true);
    bumpHudVisibility();
  });

  subToggleBtn.addEventListener("click", () => {
    applyBarLyricsEnabled(!barLyricsEnabled, true);
    bumpHudVisibility();
  });

  function applyBgMode(next: ImmersiveBgMode) {
    if (previewIntentTimer !== undefined) {
      window.clearTimeout(previewIntentTimer);
      previewIntentTimer = undefined;
    }
    if (previewLeaveTimer !== undefined) {
      window.clearTimeout(previewLeaveTimer);
      previewLeaveTimer = undefined;
    }
    cancelWake3DRafs();
    const prevEff = effectiveBgMode();
    const changedCommitted = next !== studioPrefs.bgMode;
    studioPrefs.bgMode = next;
    previewBgMode = null;
    if (changedCommitted) {
      persistStudioPrefs(studioPrefs, true);
    }
    if (next === "floating" && studioOpen) {
      setStudioOpen(false);
    }
    if (openState) syncElectronDesktopStage();
    applyEffectiveVisualMode(prevEff, next, true);
    if (next === "floating" && openState && hasDesktopBridge()) {
      // Auto-enable 3-zone smart click-through on entering Desktop Floating mode (bottom bar & top edge stay interactive!)
      applyFloatLocked(true);
    }
    bumpHudVisibility();
  }

  // ===== 透明桌面悬浮微控栏交互：白字/黑字切换、背板/字透滑块、拖动、置顶、铺满、防锁死穿透 =====
  floatBarEl.addEventListener("click", (e) => {
    const inkBtn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-float-ink]");
    if (inkBtn) {
      const nextInk = inkBtn.dataset.floatInk === "dark" ? "dark" : "light";
      if (floatInk !== nextInk) {
        floatInk = nextInk;
        try {
          localStorage.setItem(LS_FLOAT_INK, floatInk);
        } catch {
          /* ignore */
        }
        syncBodyClasses();
        applyStageAppearanceInPlace();
      }
      bumpHudVisibility();
      return;
    }
  });

  floatTuneBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const shouldOpen = !studioOpen || studioTab !== "backdrop";
    setStudioOpen(shouldOpen, "backdrop");
    bumpHudVisibility();
  });

  floatStudioPanelEl.querySelectorAll<HTMLInputElement>("input[data-float-key]").forEach((input) => {
    const key = input.dataset.floatKey as keyof FloatingStagePrefs;
    input.addEventListener("input", () => {
      const pct = Number(input.value);
      if (!Number.isFinite(pct)) return;
      updateFloatingPrefs({ [key]: pct / 100 }, false);
      syncFloatVisualVars();
    });
    input.addEventListener("change", () => {
      persistStudioPrefs(studioPrefs, true);
    });
  });

  floatResetBtn.addEventListener("click", () => {
    updateFloatingPrefs({ ...DEFAULT_FLOATING_PREFS }, true);
    syncFloatVisualVars();
  });

  floatPinBtn.addEventListener("click", () => {
    floatPinned = !floatPinned;
    try {
      localStorage.setItem(LS_FLOAT_PINNED, floatPinned ? "1" : "0");
    } catch {
      /* ignore */
    }
    syncFloatVisualVars();
    syncElectronDesktopStage();
    bumpHudVisibility();
  });

  floatFullBtn.addEventListener("click", () => {
    floatFull = !floatFull;
    syncBodyClasses();
    syncElectronDesktopStage(floatFull);
    bumpHudVisibility();
  });

  const applyFloatLocked = (locked: boolean) => {
    floatLocked = locked;
    if (!floatLocked) {
      floatTopRevealed = false;
      setFloatTempInteractive(false);
      document.body.classList.remove("imm-desktop-stage-locked", "imm-float-show-unlock", "imm-float-top-reveal");
    } else {
      document.body.classList.add("imm-desktop-stage-locked");
      floatTopRevealed = false;
      document.body.classList.remove("imm-float-top-reveal");
    }
    syncFloatVisualVars();
    const bridge = (window as unknown as {
      __WALNUT_WINDOW__?: { setDesktopStageLocked?: (v: boolean) => void };
    }).__WALNUT_WINDOW__;
    bridge?.setDesktopStageLocked?.(floatLocked);
    if (!floatLocked) bumpHudVisibility();
  };

  floatLockBtn.addEventListener("click", () => {
    if (!openState || !isFloatingMode()) return;
    applyFloatLocked(!floatLocked);
  });

  floatUnlockBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    applyFloatLocked(false);
  });

  const desktopBridge = (window as unknown as {
    __WALNUT_WINDOW__?: {
      startDrag?: () => void;
      endDrag?: () => void;
      onDesktopStageLockChange?: (cb: (locked: boolean) => void) => () => void;
      onDesktopStageCursor?: (cb: (p: { x: number; y: number; inWin: boolean; anyMouseDown: boolean }) => void) => () => void;
    };
  }).__WALNUT_WINDOW__;

  const offDesktopStageLockChange = desktopBridge?.onDesktopStageLockChange?.((locked) => {
    floatLocked = Boolean(locked);
    document.body.classList.toggle("imm-desktop-stage-locked", floatLocked);
    if (!floatLocked) {
      floatTopRevealed = false;
      floatTempInteractive = false;
      document.body.classList.remove("imm-float-show-unlock", "imm-float-top-reveal");
    }
    syncFloatVisualVars();
  });

  const startFloatDrag = (e: MouseEvent) => {
    if (e.button !== 0 || !openState || !isFloatingMode()) return;
    if ((e.target as HTMLElement | null)?.closest("button, input, label, .imm-font-menu")) return;
    e.preventDefault();
    e.stopPropagation();
    if (floatFull) {
      floatFull = false;
      syncBodyClasses();
    }
    floatDragging = true;
    if (floatLocked) {
      floatTopRevealed = true;
      document.body.classList.add("imm-float-top-reveal");
      setFloatTempInteractive(true);
    }
    overlay.classList.add("is-float-dragging");
    desktopBridge?.startDrag?.();
  };
  const endFloatDrag = () => {
    if (!floatDragging) return;
    floatDragging = false;
    overlay.classList.remove("is-float-dragging");
    desktopBridge?.endDrag?.();
  };
  // 顶部栏拖动（无论是否锁定穿透或最大化/铺满，按住「⋮⋮ 拖动」均可直接拖走窗口）
  floatGripEl.addEventListener("mousedown", startFloatDrag);
  window.addEventListener("mouseup", endFloatDrag);
  window.addEventListener("blur", endFloatDrag);

  // 三区智能穿透检测（主进程 OS 光标 + 渲染层 mousemove 双保险）：
  // 中央歌词区 100% 穿透；底部播放栏（及音量/音质/循环/睡眠弹窗）永不穿透；顶部边缘随时滑出完整顶栏与退出/解除穿透按钮
  const hitRect = (el: Element | null, x: number, y: number, pad = 12): boolean => {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    return x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
  };

  const evaluateFloatCursorZones = (x: number, y: number, inWin = true, anyMouseDown = false) => {
    if (!openState || !isFloatingMode() || !floatLocked) return;

    // 正在通过「⋮⋮ 拖动」搬移悬浮窗口时，锁定顶栏可见与交互态；一旦系统松开鼠标键即刻收尾，绝不粘滞
    if (floatDragging) {
      if (!anyMouseDown) {
        endFloatDrag();
      } else {
        floatTopRevealed = true;
        document.body.classList.add("imm-float-top-reveal");
        setFloatTempInteractive(true);
        return;
      }
    }

    // 正在拖动底部播放条进度/音量滑块时，全程保持窗口可交互，绝不因指针移出窄胶囊或视口底缘触发穿透断流
    const bar = document.getElementById("player-bar");
    if (bar?.querySelector(".pb-seek.dragging, .pb-volume.dragging")) {
      setFloatTempInteractive(true);
      return;
    }

    // 在底层其他软件中按住左/右键拖过透明歌词区时，绝不中途抢走焦点或弹出顶栏
    if (anyMouseDown && !floatTempInteractive) {
      if (floatTopRevealed && !studioOpen && !matchMenuOpen) {
        floatTopRevealed = false;
        document.body.classList.remove("imm-float-top-reveal");
      }
      setFloatTempInteractive(false);
      return;
    }

    if (!inWin) {
      if (!studioOpen && !matchMenuOpen) {
        floatTopRevealed = false;
        document.body.classList.remove("imm-float-top-reveal");
        setFloatTempInteractive(false);
      }
      return;
    }

    // 1) 顶部热区：移至顶部 44px 呼出完整顶栏（退出× / 外观 / 解除穿透 / 白黑字 / 背板 / 字透），展开后在 160px 内或悬停抽屉持续保持
    const inStudioDrawer = studioOpen && hitRect(studioDrawer, x, y, 16);
    const inMatchPopup = matchMenuOpen && hitRect(matchMenu, x, y, 16);
    if (!floatTopRevealed) {
      if (y <= 44 || inStudioDrawer || inMatchPopup) floatTopRevealed = true;
    } else {
      const inTopZone =
        y <= 160 ||
        inStudioDrawer ||
        inMatchPopup ||
        hitRect(floatBarEl, x, y, 14) ||
        hitRect(document.querySelector(".desktop-win-controls"), x, y, 14);
      if (!inTopZone) floatTopRevealed = false;
    }
    document.body.classList.toggle("imm-float-top-reveal", floatTopRevealed);

    // 2) 底部播放栏区（永不穿透）+ 音量弹窗及各类快捷菜单
    const volPopOpen = bar?.querySelector(".pb-vol.is-open .pb-vol-pop, .pb-vol:has(.pb-volume.dragging) .pb-vol-pop") ?? null;
    const inBottomBar =
      hitRect(bar, x, y, 14) ||
      hitRect(volPopOpen, x, y, 14) ||
      hitRect(document.querySelector(".quality-menu:not(.is-closing)"), x, y, 12) ||
      hitRect(document.querySelector(".lyrics-menu:not(.is-closing)"), x, y, 12) ||
      hitRect(document.querySelector(".loop-menu:not(.is-closing)"), x, y, 12) ||
      hitRect(document.querySelector(".sleep-menu:not(.is-closing)"), x, y, 12);

    // 3) 任何打开的居中模态窗（设置 / 音源协议等）也绝不穿透锁死
    const activeModal = document.querySelector(".modal-backdrop:not([hidden]) .terminal-modal, .source-consent-card");
    const inModal = hitRect(activeModal, x, y, 16);

    setFloatTempInteractive(floatTopRevealed || inBottomBar || inStudioDrawer || inMatchPopup || inModal);
  };

  const onFloatWindowMouseMove = (e: MouseEvent) => {
    evaluateFloatCursorZones(e.clientX, e.clientY, true, e.buttons !== 0);
  };
  window.addEventListener("mousemove", onFloatWindowMouseMove, { passive: true });

  const offDesktopStageCursor = desktopBridge?.onDesktopStageCursor?.((p) => {
    if (!p || typeof p.x !== "number" || typeof p.y !== "number") return;
    evaluateFloatCursorZones(p.x, p.y, Boolean(p.inWin), Boolean(p.anyMouseDown));
  });

  closeBtn.addEventListener("click", () => controller.close());

  const onWindowMove = () => {
    if (openState && !floatLocked) bumpHudVisibility();
  };
  window.addEventListener("pointermove", onWindowMove, { passive: true });

  // 监听主站亮/暗主题切换：若正在「矩阵/特写」透视模式，原位零闪烁同步深墨印刷 / 暗底发光色板
  const surfaceThemeObserver = new MutationObserver(() => {
    if (!openState || !isTransparentBg() || isFloatingMode()) return;
    const nextLight = isLightSurfaceNow();
    if (nextLight !== lastMountedLightSurface) {
      syncBodyClasses();
      applyStageAppearanceInPlace();
    }
  });
  surfaceThemeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-dark-surface"],
  });

  function applyAppThemeChange(instant = false) {
    const appLight = isAppLightTheme();
    if (opticalBackdrop && effectivePaletteId() === "cover") {
      opticalBackdrop.setPaletteTarget("cover", effectiveCoverInput(), instant || !openState, appLight);
    }
    syncBodyClasses();
    if (openState) {
      applyStageAppearanceInPlace(false, instant ? 0 : 1120);
    }
  }

  let lastObservedDarkAttr = document.documentElement.dataset.darkSurface;
  const appThemeObserver = new MutationObserver(() => {
    const cur = document.documentElement.dataset.darkSurface;
    if (cur === lastObservedDarkAttr) return;
    lastObservedDarkAttr = cur;
    appThemeOverride = cur === "true" ? "dark" : "light";
    applyAppThemeChange(false);
  });
  appThemeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-dark-surface"],
  });

  const controller: ImmersiveLyricsController = {
    get isOpen() {
      return openState;
    },
    get isStudioOpen() {
      return openState && studioOpen;
    },
    get bgMode() {
      return studioPrefs.bgMode;
    },
    get barLyricsEnabled() {
      return barLyricsEnabled;
    },
    prewarm() {
      // 仅预热词幕字体，不在打开沉浸页前提前创建空闲 WebGL2 上下文（节省开机显存与 gpu-process 提交）
      void warmFont(getFontPreset(studioPrefs.fontId));
    },
    openStudio(tab?: StudioTabId) {
      if (!openState) controller.open();
      setStudioOpen(true, tab);
    },
    setBarLyricsEnabled(enabled: boolean) {
      applyBarLyricsEnabled(enabled, false);
    },
    setShowTranslation(enabled: boolean, liveTimeSec?: number) {
      showTranslation = Boolean(enabled);
      if (typeof liveTimeSec === "number" && Number.isFinite(liveTimeSec) && liveTimeSec >= 0) {
        lastTimeSec = liveTimeSec;
      }
      lastSubKey = "";
      if (isUntimedTrack) renderUntimedStaticView(false);
      updateSubtitleDock(alignedStageTime(lastTimeSec), true);
    },
    syncBarLyrics(timeSec: number) {
      lastTimeSec = Number.isFinite(timeSec) ? timeSec : 0;
      if (openState || !barLyricsEnabled) return;
      updateSubtitleDock(alignedStageTime(lastTimeSec));
    },
    syncAppTheme(theme: "light" | "dark", instant = false) {
      if (appThemeOverride === theme && lastObservedDarkAttr === (theme === "dark" ? "true" : "false")) {
        return;
      }
      appThemeOverride = theme;
      lastObservedDarkAttr = theme === "dark" ? "true" : "false";
      applyAppThemeChange(instant);
    },
    openMatchPicker() {
      if (!openState) controller.open();
      setMatchMenuOpen(true);
      bumpHudVisibility();
    },
    get blocksBackground3D() {
      return openState && backdropBlocks3D;
    },
    setBgMode(mode: ImmersiveBgMode) {
      applyBgMode(mode);
    },
    exitDesktopStage() {
      if (studioPrefs.bgMode === "floating") {
        applyBgMode("optical");
      }
      if (openState) {
        controller.close();
      } else {
        syncElectronDesktopStage();
      }
    },
    open() {
      if (openState) return;
      if (closeCleanupTimer !== undefined) {
        window.clearTimeout(closeCleanupTimer);
        closeCleanupTimer = undefined;
      }
      if (warmDisposeTimer !== undefined) {
        window.clearTimeout(warmDisposeTimer);
        warmDisposeTimer = undefined;
      }
      if (block3DTimer !== undefined) {
        window.clearTimeout(block3DTimer);
        block3DTimer = undefined;
      }
      openState = true;
      previewBgMode = null;
      previewPaletteId = null;
      previewFontId = null;
      appliedFontId = studioPrefs.fontId;
      opticalLastTickMs = performance.now();
      backdropBlocks3D = isOpaqueBgMode(studioPrefs.bgMode) || studioPrefs.bgMode === "floating";
      overlay.hidden = false;
      syncBodyClasses();
      syncElectronDesktopStage();
      hooks.onBgModeChange?.(studioPrefs.bgMode, true, false);
      if (studioPrefs.bgMode === "floating" && hasDesktopBridge()) {
        applyFloatLocked(true);
      }
      if (stagePool) {
        const w = Math.max(320, window.innerWidth);
        const h = Math.max(240, window.innerHeight);
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        if (studioPrefs.bgMode === "optical" && !isCrayonMotionActive()) {
          const ob = ensureOpticalBackdrop();
          if (ob) {
            ob.setSize(w, h, dpr);
            ob.setParams(studioPrefs.optical);
            ob.setPaletteTarget(studioPrefs.optical.paletteId, effectiveCoverInput(), true, isAppLightTheme());
            ob.render(lastTimeSec, {
              flowTime: opticalFlowClock,
              level: lastAudio.level,
              pulse: opticalBeatSwell,
              ripples: opticalRipples,
            }, 0.016);
          }
        }
        stagePool.setSize(w, h, dpr);
        pushCrayonParamsToStage();
        const lightSurface = isLightSurfaceNow();
        lastMountedLightSurface = lightSurface;
        const initTheme = buildStageTheme(lightSurface);
        lastAppliedStageThemeKey = `${initTheme.ink}|${initTheme.accent}|${initTheme.dim}|${initTheme.watermark ?? ""}|${initTheme.motif ?? ""}|${initTheme.lightSurface}`;
        overlay.classList.toggle("is-light-surface", lightSurface);
        stagePool.setAppearance({
          transparent: !isCrayonPaperStageActive(),
          theme: initTheme,
          lyricScale: studioPrefs.lyricScale,
        });
        stagePool.setLines(isUntimedTrack ? [] : stageLines, true);
        const initT = alignedStageTime(lastTimeSec);
        stagePool.ensureActiveMounted(initT, lastAudio);
        updateSubtitleDock(initT, true);
      } else {
        mountStage();
      }
      requestAnimationFrame(() => {
        if (openState) {
          overlay.classList.add("is-open");
        }
      });
      bumpHudVisibility();
      hooks.onStateChange?.(true, studioPrefs.bgMode);
    },
    close() {
      if (!openState) return;
      if (studioOpen) setStudioOpen(false);
      if (matchMenuOpen) setMatchMenuOpen(false);
      clearBgHoverPreview(true);
      clearPaletteHoverPreview();
      clearFontHoverPreview(true);
      particleMorph.cancel();
      cancelWake3DRafs();
      endFloatDrag();
      openState = false;
      stagePool?.pauseAll();
      if (barLyricsEnabled && stageLines.length) {
        updateSubtitleDock(alignedStageTime(lastTimeSec), true);
      } else {
        hideCrownBar();
      }
      overlay.classList.remove("is-open");
      overlay.classList.remove("is-hud-idle");
      if (hudIdleTimer !== undefined) {
        window.clearTimeout(hudIdleTimer);
        hudIdleTimer = undefined;
      }
      syncBodyClasses();
      syncElectronDesktopStage();
      hooks.onBgModeChange?.(studioPrefs.bgMode, false, false);
      hooks.onStateChange?.(false, studioPrefs.bgMode);
      closeCleanupTimer = window.setTimeout(() => {
        if (!openState) {
          overlay.hidden = true;
          // 淡出完成后立刻缩回光膜缓冲至 1×1，第一时间归还显存而不必苦等 15s TTL
          opticalBackdrop?.suspend();
        }
        closeCleanupTimer = undefined;
      }, 340);
      if (warmDisposeTimer !== undefined) window.clearTimeout(warmDisposeTimer);
      warmDisposeTimer = window.setTimeout(() => {
        warmDisposeTimer = undefined;
        if (!openState) destroyStage();
      }, STAGE_WARM_TTL_MS);
    },
    toggle() {
      if (openState) controller.close();
      else controller.open();
    },
    setCoverPalette(trackId: number | null, coverUrl: string | null, palette: CoverColorProfile | null) {
      // 按 trackId 精准归属校验：彻底消除切歌顺序竞态与跨平台封面尺寸 URL 差异导致的漏刷新！
      if (trackId !== null && currentSongId !== null && trackId !== currentSongId) return;
      if (trackId === null && coverUrl && currentCoverUrl && normalizeCoverUrlKey(coverUrl) !== normalizeCoverUrlKey(currentCoverUrl)) return;
      if (coverUrl && (!currentCoverUrl || normalizeCoverUrlKey(coverUrl) !== normalizeCoverUrlKey(currentCoverUrl))) {
        currentCoverUrl = coverUrl;
        thumbEl.src = coverUrl;
        thumbEl.hidden = false;
        thumbFallbackEl.hidden = true;
        coverGlowEl.style.backgroundImage = `url("${coverUrl.replace(/"/g, '\\"')}")`;
        coverGlowEl.style.opacity = "0.56";
      }
      const prevSig = coverPaletteSig(currentCoverPalette);
      const nextPal = palette ? normalizeCoverProfile(palette) : null;
      const nextSig = coverPaletteSig(nextPal);
      if (nextSig === prevSig) return;
      currentCoverPalette = nextPal;
      if (nextPal) currentAccent = nextPal.vibrant;
      if (effectivePaletteId() === "cover") {
        opticalBackdrop?.setPaletteTarget("cover", effectiveCoverInput(), !openState, isAppLightTheme());
      }
      syncStudioUiFromPrefs();
      if (openState) applyStageAppearanceInPlace(false, 760);
    },
    setTrack({ track, lyricSongId, lines, coverUrl, accentHex, coverPalette, duration, staffPolicy, showTranslation: showTransOpt }) {
      const coverChanged = coverUrl !== currentCoverUrl;
      currentCoverUrl = coverUrl;
      const prevPalSig = coverPaletteSig(currentCoverPalette);
      if (coverPalette) {
        currentCoverPalette = normalizeCoverProfile(coverPalette);
        currentAccent = currentCoverPalette.vibrant;
      } else if (accentHex) {
        currentCoverPalette = normalizeCoverProfile(accentHex);
        currentAccent = currentCoverPalette.vibrant;
      } else if (!coverUrl) {
        currentCoverPalette = null;
        currentAccent = "#c8c2b8";
      }
      const accentChanged = coverPaletteSig(currentCoverPalette) !== prevPalSig || coverChanged;
      if (typeof showTransOpt === "boolean") showTranslation = showTransOpt;
      currentTrack = track;
      currentDuration = duration ?? track?.duration ?? 0;
      const nextId = track?.id ?? null;
      const nextLyricId = lyricSongId ?? nextId;
      const trackChanged = nextId !== currentSongId || nextLyricId !== currentLyricSongId;
      if (trackChanged) {
        currentSongId = nextId;
        currentLyricSongId = nextLyricId;
        matchInput.value = track ? `${track.name} ${track.artist}`.trim() : "";
        const savedMap = loadTrackOffsets();
        const savedOff =
          (nextLyricId !== null && typeof savedMap[String(nextLyricId)] === "number" ? savedMap[String(nextLyricId)] : undefined) ??
          (nextId !== null && typeof savedMap[String(nextId)] === "number" ? savedMap[String(nextId)] : 0);
        userOffsetSec = savedOff;
        syncOffsetReadout();
        syncMatchTriggerBadge();
      }

      if (accentChanged || trackChanged) {
        if (effectivePaletteId() === "cover") {
          opticalBackdrop?.setPaletteTarget("cover", effectiveCoverInput(), !openState, isAppLightTheme());
        }
        syncStudioUiFromPrefs();
        if (openState) applyStageAppearanceInPlace();
      }

      const effPolicy = staffPolicy ?? DEFAULT_LYRIC_STAFF_POLICY;
      const durBucket = Math.round(currentDuration);
      const firstLine = lines[0];
      const lastLine = lines[lines.length - 1];
      const nextStageKey = `${nextId ?? ""}|${nextLyricId ?? ""}|${lines.length}|${firstLine?.t ?? ""}|${firstLine?.text ?? ""}|${lastLine?.t ?? ""}|${lastLine?.text ?? ""}|${effPolicy}|${durBucket}`;
      const sameStageContent =
        !trackChanged &&
        lines === lastStageRawLinesRef &&
        nextStageKey === lastStageTrackKey;

      if (!sameStageContent) {
        lastStageRawLinesRef = lines;
        lastStageTrackKey = nextStageKey;
        stageLines = lrcToStageLines(lines, duration ?? track?.duration ?? 0, {
          staffPolicy: effPolicy,
          meta: track ? { title: track.name, artist: track.artist } : undefined,
        });
        const wordLines = lines.filter((l) => Boolean(l.words && l.words.length > 0));
        const isUntimed = lines.length > 0 && lines.every((l) => l.untimed);
        isUntimedTrack = isUntimed;
        hasWordTiming = !isUntimed && wordLines.length > 0;
        let timingSource: string = "lrc";
        if (hasWordTiming) {
          const counts = new Map<string, number>();
          for (const l of wordLines) {
            const src = l.timingSource && l.timingSource !== "lrc" ? l.timingSource : "yrc";
            counts.set(src, (counts.get(src) ?? 0) + 1);
          }
          let bestSrc = "yrc";
          let bestCnt = -1;
          for (const [src, cnt] of counts.entries()) {
            if (cnt > bestCnt) {
              bestCnt = cnt;
              bestSrc = src;
            }
          }
          timingSource = bestSrc;
        } else {
          timingSource = lines.find((l) => l.timingSource)?.timingSource ?? "lrc";
        }
        if (stageLines.length > 0) {
          modeTagEl.hidden = false;
          modeTagEl.textContent =
            isUntimed
              ? "纯文本"
              : timingSource === "ttml"
                ? "TTML 逐字"
                : timingSource === "yrc"
                  ? "YRC 逐字"
                  : timingSource === "qrc"
                    ? "QRC 逐字"
                    : timingSource === "krc" || timingSource === "klyric"
                      ? "KRC 逐字"
                      : "LRC 逐行";
        } else {
          modeTagEl.hidden = true;
        }
      }

      titleEl.textContent = track?.name || "未在播放";
      artistEl.textContent = track?.artist || "待选曲目";

      if (coverUrl) {
        thumbEl.src = coverUrl;
        thumbEl.hidden = false;
        thumbFallbackEl.hidden = true;
        coverGlowEl.style.backgroundImage = `url("${coverUrl.replace(/"/g, '\\"')}")`;
        coverGlowEl.style.opacity = "0.56";
      } else {
        thumbEl.hidden = true;
        thumbFallbackEl.hidden = false;
        coverGlowEl.style.backgroundImage = "none";
        coverGlowEl.style.opacity = "0";
      }

      if (!sameStageContent) {
        renderUntimedStaticView(trackChanged);
        if (stagePool) {
          if (!isUntimedTrack) {
            stagePool.setLines(stageLines, openState);
            if (openState) {
              const t = alignedStageTime(lastTimeSec);
              stagePool.render(t, lastAudio);
              updateSubtitleDock(t, true);
            } else if (barLyricsEnabled && stageLines.length) {
              lastSubKey = "";
              updateSubtitleDock(alignedStageTime(lastTimeSec), true);
            }
          } else {
            stagePool.setLines([], false);
          }
        } else if (barLyricsEnabled && stageLines.length) {
          lastSubKey = "";
          updateSubtitleDock(alignedStageTime(lastTimeSec), true);
        } else {
          lastSubKey = "";
          hideCrownBar();
        }
      }
    },
    render(timeSec: number, audio?: StageAudioFrame) {
      const nextTime = Number.isFinite(timeSec) ? timeSec : 0;
      const nowMs = performance.now();
      if (Math.abs(nextTime - lastObservedPlayTimeSec) > 0.0005) {
        lastObservedPlayTimeSec = nextTime;
        lastTimeAdvanceMs = nowMs;
      }
      lastTimeSec = nextTime;
      if (audio) lastAudio = audio;

      if (openState && !isCrayonPaperStageActive() && (effectiveBgMode() === "optical" || nowMs < opticalFadeKeepAliveUntil)) {
        // 光膜缓慢流丝锁顶 60 FPS，避免 120/144Hz 高刷屏翻倍重绘背景；前景 PixiJS 歌词仍享满帧高刷
        if (nowMs - opticalLastRenderMs >= 15.2) {
          opticalLastRenderMs = nowMs;
          const dt = stepOpticalDriver(nowMs, lastAudio);
          const ob = ensureOpticalBackdrop();
          ob?.render(
            lastTimeSec,
            {
              flowTime: opticalFlowClock,
              level: lastAudio.level,
              pulse: opticalBeatSwell,
              ripples: opticalRipples,
            },
            dt,
          );
        }
      } else {
        opticalLastTickMs = nowMs;
        opticalLastRenderMs = 0;
      }

      if (isUntimedTrack) {
        if (barLyricsEnabled) updateSubtitleDock(alignedStageTime(lastTimeSec));
        return;
      }
      if (!openState || !stagePool) {
        if (barLyricsEnabled) updateSubtitleDock(alignedStageTime(lastTimeSec));
        return;
      }
      const t = alignedStageTime(lastTimeSec);
      stagePool.render(t, lastAudio);
      if (particleMorph.isAnimating) {
        // Same-tick synchronous readback right after WebGL draw (preserveDrawingBuffer:false safe + zero tearing!)
        particleMorph.onLiveFrame(nowMs, stagePool.getActiveCanvas(), getLiveLyricState(t, nowMs));
      }
      updateSubtitleDock(t);
    },
    hibernate() {
      if (openState) return;
      if (closeCleanupTimer !== undefined) {
        window.clearTimeout(closeCleanupTimer);
        closeCleanupTimer = undefined;
      }
      particleMorph.cancel();
      destroyStage();
    },
    dispose() {
      if (closeCleanupTimer !== undefined) {
        window.clearTimeout(closeCleanupTimer);
        closeCleanupTimer = undefined;
      }
      if (scaleRebakeTimer !== undefined) {
        window.clearTimeout(scaleRebakeTimer);
        scaleRebakeTimer = undefined;
      }
      clearBgHoverPreview(true);
      clearPaletteHoverPreview();
      clearFontHoverPreview(true);
      particleMorph.dispose();
      cancelWake3DRafs();
      window.removeEventListener("pointermove", onPreviewGuardPointerMove);
      window.removeEventListener("pointermove", onWindowMove);
      window.removeEventListener("mousemove", onFloatWindowMouseMove);
      window.removeEventListener("pointerdown", onOutsidePointerDown, true);
      window.removeEventListener("keydown", onOverlayKeyDown, true);
      offDesktopStageLockChange?.();
      offDesktopStageCursor?.();
      appThemeObserver.disconnect();
      destroyStage();
      hideCrownBar();
      overlay.remove();
    },
  };

  return controller;
}
