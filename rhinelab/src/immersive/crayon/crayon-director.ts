import type { StageLine, StageWord } from "../lyric-stage.js";
import type {
  CrayonCameraKnot,
  CrayonEntranceKind,
  CrayonGlyphUnit,
  CrayonInkRole,
  CrayonPhrase,
  CrayonProgram,
  CrayonRippleEvent,
} from "./crayon-types";

// ============================================================================
// Pure deterministic math helpers
// ============================================================================
export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-6, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function easeOutCubic(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u;
}

export function easeOutQuart(t: number): number {
  const u = 1 - clamp01(t);
  return 1 - u * u * u * u;
}

export function hashString32(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ============================================================================
// Script & credit classification
// ============================================================================
const RE_HAN = /\p{Script=Han}/u;
const RE_KANA = /[\u3040-\u30ff\u31f0-\u31ff]/;
const RE_CJK_ANY = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
const RE_STICKY_PUNCT = /^[，。！？、：；…?!,.;:）】》」』"'~～・·ーっゃゅょッャュョ]+$/u;
const RE_EXCLAIM_OR_Q = /[？?！!]/;
const RE_KANA_PARTICLE = /^[はがをにでとのへもやからまでよわね]$/;
const RE_CREDIT_LINE =
  /^\s*(作词|作曲|编曲|混音|母带|制作人|监制|和声|吉他|贝斯|鼓|弦乐|录音|出品|发行|策划|统筹|文案|封面|曲绘|词|曲|唱|演唱|原唱|翻唱|SP|OP|Lyrics|Composed|Arranged|Mixed|Mastered|Produced|Vocal)\s*[:：\/]/i;
const RE_PURE_INSTRUMENTAL = /^\s*(纯音乐|演奏|instrumental|music\s*only|暂无歌词)/i;

function isCreditOrMetaLine(text: string, lineIndex: number): boolean {
  const s = text.trim();
  if (!s) return true;
  if (RE_PURE_INSTRUMENTAL.test(s)) return true;
  if (lineIndex <= 5 && RE_CREDIT_LINE.test(s)) return true;
  if (/^\s*[-—~·•.。]{2,}\s*$/.test(s)) return true;
  return false;
}

function splitGraphemes(text: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    return Array.from(seg.segment(text), (x) => x.segment);
  }
  return Array.from(text);
}

// ============================================================================
// Offscreen text width measurement (cached per font family)
// ============================================================================
let measureCtx: CanvasRenderingContext2D | null = null;
const widthCache = new Map<string, number>();

function getMeasureCtx(): CanvasRenderingContext2D | null {
  if (measureCtx) return measureCtx;
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 4;
  c.height = 4;
  measureCtx = c.getContext("2d");
  return measureCtx;
}

export function clearDirectorMeasureCache(): void {
  widthCache.clear();
}

function measureCharAdvanceRatio(char: string, fontFamily: string): number {
  if (char === " " || char === "\u3000") return char === "\u3000" ? 0.62 : 0.34;
  const key = `${fontFamily}|${char}`;
  const hit = widthCache.get(key);
  if (hit !== undefined) return hit;

  const ctx = getMeasureCtx();
  let ratio = RE_CJK_ANY.test(char) ? 0.96 : 0.56;
  if (ctx) {
    ctx.font = `400 100px "${fontFamily}", sans-serif`;
    const w = ctx.measureText(char).width;
    if (Number.isFinite(w) && w > 4) {
      ratio = clamp(w / 100, 0.24, 1.32);
    }
  }
  if (widthCache.size > 4096) widthCache.clear();
  widthCache.set(key, ratio);
  return ratio;
}

// ============================================================================
// Word timing synthesis & sticky punctuation normalization
// ============================================================================
interface TimedToken {
  text: string;
  startTime: number;
  endTime: number;
  isSpace: boolean;
}

function tokenizeForTiming(lineText: string): string[] {
  const out: string[] = [];
  const chars = splitGraphemes(lineText);
  let latinBuf = "";

  const flushLatin = () => {
    if (latinBuf) {
      out.push(latinBuf);
      latinBuf = "";
    }
  };

  for (const ch of chars) {
    if (/\s/.test(ch)) {
      flushLatin();
      if (out.length && out[out.length - 1] !== " ") out.push(" ");
    } else if (RE_CJK_ANY.test(ch) || RE_STICKY_PUNCT.test(ch)) {
      flushLatin();
      out.push(ch);
    } else {
      latinBuf += ch;
    }
  }
  flushLatin();
  return out;
}

function buildTimedTokens(line: StageLine): TimedToken[] {
  const start = Math.max(0, line.startTime);
  const rawEnd = Math.max(start + 0.35, line.endTime);
  const dur = Math.min(rawEnd - start, Math.max(1.4, line.fullText.length * 0.48 + 1.8));
  const end = start + dur;

  let raw: TimedToken[] = [];
  if (line.words && line.words.length > 0) {
    for (const w of line.words) {
      const txt = w.text ?? "";
      if (!txt) continue;
      const ws = Number.isFinite(w.startTime) ? w.startTime : start;
      const we = Number.isFinite(w.endTime) && w.endTime > ws ? w.endTime : ws + 0.14;
      if (/^\s+$/.test(txt)) {
        raw.push({ text: " ", startTime: ws, endTime: we, isSpace: true });
      } else {
        const hasLeadSpace = /^\s/.test(txt);
        const hasTrailSpace = /\s$/.test(txt);
        const core = txt.trim();
        if (hasLeadSpace && raw.length > 0 && !raw[raw.length - 1].isSpace) {
          raw.push({ text: " ", startTime: ws, endTime: ws + 0.005, isSpace: true });
        }
        if (core) {
          const coreEnd = hasTrailSpace ? Math.max(ws + 0.04, we - 0.01) : we;
          raw.push({ text: core, startTime: ws, endTime: coreEnd, isSpace: false });
        }
        if (hasTrailSpace) {
          raw.push({ text: " ", startTime: Math.max(ws + 0.04, we - 0.01), endTime: we, isSpace: true });
        }
      }
    }
  }

  if (!raw.length) {
    const pieces = tokenizeForTiming(line.fullText.trim());
    const weights = pieces.map((p) => {
      if (p === " ") return 0.12;
      if (RE_STICKY_PUNCT.test(p)) return 0.18;
      if (RE_CJK_ANY.test(p)) return 1.0;
      return 1.0 + p.length * 0.14;
    });
    const totalW = weights.reduce((a, b) => a + b, 0) || 1;
    let cursor = start;
    const span = dur * 0.92;
    for (let i = 0; i < pieces.length; i += 1) {
      const piece = pieces[i];
      const slice = Math.max(0.055, (span * weights[i]) / totalW);
      const t0 = cursor;
      const t1 = Math.min(end, t0 + slice);
      raw.push({ text: piece, startTime: t0, endTime: Math.max(t0 + 0.04, t1), isSpace: piece === " " });
      cursor = t1;
    }
  }

  // Merge trailing sticky punctuation & intra-word hyphens ("blue" + "-" + "eyed") cleanly
  const merged: TimedToken[] = [];
  for (const tok of raw) {
    const prev = merged.length > 0 ? merged[merged.length - 1] : null;
    if (
      !tok.isSpace &&
      prev &&
      !prev.isSpace &&
      ((RE_STICKY_PUNCT.test(tok.text) && !/^[ーっゃゅょッャュョ]+$/.test(tok.text)) ||
        tok.text === "-" ||
        prev.text.endsWith("-"))
    ) {
      prev.text += tok.text;
      prev.endTime = Math.max(prev.endTime, tok.endTime);
    } else {
      merged.push({ ...tok });
    }
  }
  return merged;
}

// ============================================================================
// Breath-Phrase Slicer: splits long essay lines into cinematic 3-9 char phrases
// ============================================================================
interface RawPhraseDraft {
  tokens: TimedToken[];
  text: string;
  startTime: number;
  endTime: number;
  gapBefore: number;
}

function visibleCharCount(tokens: TimedToken[]): number {
  let n = 0;
  for (const t of tokens) {
    if (t.isSpace) continue;
    for (const ch of splitGraphemes(t.text)) {
      if (!RE_STICKY_PUNCT.test(ch) && !/\s/.test(ch)) n += 1;
    }
  }
  return n;
}

function nonSpaceWordCount(tokens: TimedToken[]): number {
  let n = 0;
  for (const t of tokens) if (!t.isSpace) n += 1;
  return n;
}

function sliceLineIntoBreathPhrases(
  tokens: TimedToken[],
  gapBeforeLine: number,
): RawPhraseDraft[] {
  const clean = tokens.filter((t, i) => !(t.isSpace && (i === 0 || i === tokens.length - 1)));
  if (!clean.length) return [];

  const fullText = clean.map((t) => t.text).join("").trim();
  const isCjk = RE_CJK_ANY.test(fullText);
  const visLen = visibleCharCount(clean);
  const wordLen = nonSpaceWordCount(clean);

  const maxChunk = isCjk ? 10 : 7;
  const needSplit = isCjk ? visLen > maxChunk : wordLen > maxChunk;

  // Also split on clear mid-line vocal breath pauses (>= 0.58s) or explicit commas/breaks
  // while refusing to orphan ultra-short (< 0.68s) shards on rapid rap/R&B lines!
  const splitPoints: number[] = [];
  let lastSegStart = clean[0].startTime;
  const lineEnd = clean[clean.length - 1].endTime;
  for (let i = 1; i < clean.length; i += 1) {
    const prev = clean[i - 1];
    const cur = clean[i];
    if (prev.isSpace) continue;
    const gap = cur.startTime - prev.endTime;
    const endsWithPausePunct = /[，,、；;。！？?!]$/.test(prev.text);
    const leftDur = prev.endTime - lastSegStart;
    const rightDur = lineEnd - cur.startTime;
    if (
      (gap >= 0.58 || (endsWithPausePunct && i >= 2 && clean.length - i >= 2)) &&
      leftDur >= 0.68 &&
      rightDur >= 0.68
    ) {
      splitPoints.push(i);
      lastSegStart = cur.startTime;
    }
  }

  let groups: TimedToken[][] = [];
  if (splitPoints.length > 0) {
    let startIdx = 0;
    for (const sp of splitPoints) {
      const seg = clean.slice(startIdx, sp).filter((t, idx, arr) => !(t.isSpace && (idx === 0 || idx === arr.length - 1)));
      if (seg.length) groups.push(seg);
      startIdx = sp;
    }
    const tail = clean.slice(startIdx).filter((t, idx, arr) => !(t.isSpace && (idx === 0 || idx === arr.length - 1)));
    if (tail.length) groups.push(tail);
  } else {
    groups = [clean];
  }

  // Second pass: softly bisect any remaining oversized group (> limit) without stranding ultra-short shards
  const finalGroups: TimedToken[][] = [];
  for (const g of groups) {
    const gText = g.map((t) => t.text).join("").trim();
    const gCjk = RE_CJK_ANY.test(gText);
    const gMetric = gCjk ? visibleCharCount(g) : nonSpaceWordCount(g);
    const gDur = Math.max(0.2, g[g.length - 1].endTime - g[0].startTime);
    const limit = gCjk ? 11 : 8;
    if ((!needSplit && gMetric <= limit) || gMetric <= limit || g.length < 4 || gDur < 1.45) {
      finalGroups.push(g);
      continue;
    }
    const maxPartsByTime = Math.max(1, Math.floor(gDur / 0.85));
    const parts = Math.min(maxPartsByTime, Math.max(2, Math.ceil(gMetric / (gCjk ? 7 : 5))));
    if (parts <= 1) {
      finalGroups.push(g);
      continue;
    }
    let cursor = 0;
    for (let p = 0; p < parts; p += 1) {
      const targetEnd = p === parts - 1 ? g.length : Math.round(((p + 1) * g.length) / parts);
      let cut = clamp(targetEnd, cursor + 2, Math.max(cursor + 2, g.length - (parts - 1 - p) * 2));
      // Prefer cutting right at a space boundary or largest local gap within ±2 tokens
      if (p < parts - 1) {
        let bestCut = cut;
        let bestScore = -1e9;
        for (let c = Math.max(cursor + 2, cut - 2); c <= Math.min(g.length - 2, cut + 2); c += 1) {
          const prev = g[c - 1];
          const next = g[c];
          const gap = next.startTime - prev.endTime;
          const sc = (prev.isSpace || next.isSpace ? 0.85 : 0) + gap * 2.0 - Math.abs(c - cut) * 0.14;
          if (sc > bestScore) {
            bestScore = sc;
            bestCut = c;
          }
        }
        cut = bestCut;
      }
      const slice = g.slice(cursor, cut).filter((t, idx, arr) => !(t.isSpace && (idx === 0 || idx === arr.length - 1)));
      if (slice.length) finalGroups.push(slice);
      cursor = cut;
    }
  }

  return finalGroups.map((g, gi) => {
    const startTime = g[0].startTime;
    const endTime = Math.max(startTime + 0.3, g[g.length - 1].endTime);
    const prevEnd = gi > 0 ? finalGroups[gi - 1][finalGroups[gi - 1].length - 1].endTime : 0;
    const gapBefore = gi === 0 ? gapBeforeLine : Math.max(0, startTime - prevEnd);
    return {
      tokens: g,
      text: g.map((t) => t.text).join("").trim(),
      startTime,
      endTime,
      gapBefore,
    };
  });
}

// ============================================================================
// Collision-Aware Anchor Planner (100% Universal — ZERO Hardcoded Song Slots!)
// ============================================================================
interface AnchorCandidate {
  x: number;
  y: number;
}

const STAGE_ANCHORS: readonly AnchorCandidate[] = [
  { x: 0.50, y: 0.49 }, // Center focal
  { x: 0.49, y: 0.39 }, // Upper-center (classic "私は" opening spot)
  { x: 0.50, y: 0.59 }, // Lower-center
  { x: 0.39, y: 0.52 }, // Mid-left
  { x: 0.61, y: 0.50 }, // Mid-right
  { x: 0.41, y: 0.60 }, // Lower-left
  { x: 0.59, y: 0.59 }, // Lower-right
  { x: 0.42, y: 0.40 }, // Upper-left
  { x: 0.58, y: 0.40 }, // Upper-right
  { x: 0.45, y: 0.54 }, // Slight-left lower
  { x: 0.55, y: 0.44 }, // Slight-right upper
];

const REF_W = 1920;
const REF_H = 1080;
const FIT_LADDER = [1.0, 0.92, 0.84, 0.76, 0.68, 0.60, 0.52];

/** Matches crayon-stage.ts AE 2.5D projection constants so collision prediction is exact. */
export const CRAYON_FOCAL_DEPTH = 3.15;
export const CRAYON_RECEDE_LIFT_Y = 0.032; // Subtle upward memory lift per depth unit (normalized H)

function rectOverlapRatio(
  ax0: number, ay0: number, ax1: number, ay1: number,
  bx0: number, by0: number, bx1: number, by1: number,
): number {
  const ox = Math.max(0, Math.min(ax1, bx1) - Math.max(ax0, bx0));
  const oy = Math.max(0, Math.min(ay1, by1) - Math.max(ay0, by0));
  const inter = ox * oy;
  if (inter <= 0) return 0;
  const areaA = Math.max(1e-6, (ax1 - ax0) * (ay1 - ay0));
  const areaB = Math.max(1e-6, (bx1 - bx0) * (by1 - by0));
  return inter / Math.min(areaA, areaB);
}

// ============================================================================
// Main Universal Compiler
// ============================================================================
export function compileCrayonProgram(
  lines: StageLine[],
  fontFamily: string,
): CrayonProgram {
  const validLines = lines
    .filter((l, idx) => !l.untimed && !isCreditOrMetaLine(l.fullText, idx))
    .slice()
    .sort((a, b) => a.startTime - b.startTime);

  if (!validLines.length) {
    return {
      phrases: [],
      cameraKnots: [],
      ripples: buildDropletRipples([], 60, 0x1a2b3c4d),
      totalDuration: 60,
      songSeed: 0x1a2b3c4d,
      isPureInstrumental: true,
    };
  }

  const songSeed = hashString32(
    validLines.slice(0, 10).map((l) => l.fullText.trim()).join("|") || "aureel-crayon-v3",
  );

  // 1. Expand all lines into natural breath phrases
  const drafts: RawPhraseDraft[] = [];
  for (let i = 0; i < validLines.length; i += 1) {
    const line = validLines[i];
    const prevEnd = i > 0 ? validLines[i - 1].endTime : 0;
    const gapBefore = i === 0 ? 0 : Math.max(0, line.startTime - prevEnd);
    const tokens = buildTimedTokens(line);
    const sliced = sliceLineIntoBreathPhrases(tokens, gapBefore);
    for (const d of sliced) drafts.push(d);
  }

  if (!drafts.length) {
    return {
      phrases: [],
      cameraKnots: [],
      ripples: buildDropletRipples([], 60, songSeed),
      totalDuration: 60,
      songSeed,
      isPureInstrumental: true,
    };
  }

  // Ensure monotonic non-negative start times
  for (let i = 1; i < drafts.length; i += 1) {
    if (drafts[i].startTime < drafts[i - 1].startTime + 0.08) {
      drafts[i].startTime = drafts[i - 1].startTime + 0.08;
      if (drafts[i].endTime < drafts[i].startTime + 0.25) {
        drafts[i].endTime = drafts[i].startTime + 0.25;
      }
    }
  }

  // 2. Compile each phrase: entrance mode, ink role, handwritten typography, collision-free XY, monotonic Z
  const phrases: CrayonPhrase[] = [];
  let currentInk: CrayonInkRole = "primary";
  let inkRunCount = 0;
  let prevLineSlopeSign = 1;

  for (let pi = 0; pi < drafts.length; pi += 1) {
    const draft = drafts[pi];
    const phraseSeed = hashString32(`${songSeed}:${pi}:${draft.text}`);
    const rng = mulberry32(phraseSeed);
    const isCjk = RE_CJK_ANY.test(draft.text);
    const visChars = visibleCharCount(draft.tokens);
    const wordsCount = nonSpaceWordCount(draft.tokens);

    // Entrance grammar:
    // - Short words / short phrases -> "stroke" (geodesic topological crayon draw-on!)
    // - Longer phrases -> "rise" (per-char bottom-up float + transparent -> opaque!)
    const entrance: CrayonEntranceKind = isCjk
      ? visChars <= 4
        ? "stroke"
        : "rise"
      : wordsCount <= 2 && visChars <= 10
        ? "stroke"
        : "rise";

    // Emotional dual-ink alternation (Cobalt Blue <-> Vermilion Red)
    if (pi > 0) {
      const hasEmotionPunct = RE_EXCLAIM_OR_Q.test(draft.text);
      const prevHadEmotionPunct = RE_EXCLAIM_OR_Q.test(drafts[pi - 1].text);
      const prevWasShortReply = phrases[pi - 1]?.entrance === "stroke";
      const hadAccentEarlier = phrases.some((p) => p.inkRole === "accent");
      const longBreath = draft.gapBefore >= 1.15;
      const runExceeded = inkRunCount >= (currentInk === "primary" ? (hadAccentEarlier ? 2 : 4) : 2);
      const contrastAfterAccent =
        currentInk === "accent" && (entrance === "stroke" || prevHadEmotionPunct || draft.gapBefore >= 0.65);

      if (hasEmotionPunct && currentInk === "primary") {
        currentInk = "accent";
        inkRunCount = 0;
      } else if (contrastAfterAccent) {
        currentInk = "primary";
        inkRunCount = 0;
      } else if (hadAccentEarlier && currentInk === "primary" && prevWasShortReply && entrance === "rise") {
        // Dialogue rhythm: after red -> short blue reply ("私は") -> switch back to red climax ("あなたの心臓で")!
        currentInk = "accent";
        inkRunCount = 0;
      } else if (longBreath && inkRunCount >= 2) {
        currentInk = currentInk === "primary" ? "accent" : "primary";
        inkRunCount = 0;
      } else if (runExceeded) {
        currentInk = currentInk === "primary" ? "accent" : "primary";
        inkRunCount = 0;
      }
    }
    inkRunCount += 1;

    // Base typography scale at 1080p reference viewport:
    // Rich Japanese PV presence (~1.28x larger) while preserving >=65% clean breathing space
    const basePx =
      entrance === "stroke"
        ? isCjk
          ? clamp(134 - visChars * 7, 98, 128)
          : clamp(114 - visChars * 3.0, 84, 112)
        : isCjk
          ? clamp(108 - visChars * 2.6, 80, 100)
          : clamp(92 - visChars * 1.1, 64, 88);

    // Pick a subtle hero word index for Latin multi-word phrases
    let latinHeroIdx = -1;
    if (!isCjk && draft.tokens.length >= 2) {
      let bestScore = -1;
      for (let ti = 0; ti < draft.tokens.length; ti += 1) {
        const t = draft.tokens[ti];
        if (t.isSpace) continue;
        const sc = t.text.length * 1.2 + Math.min(1.5, t.endTime - t.startTime) * 4;
        if (sc > bestScore) {
          bestScore = sc;
          latinHeroIdx = ti;
        }
      }
    }

    // Expand tokens into per-grapheme units with natural handwriting size/tilt/baseline rhythm
    const rawGlyphs: Array<{
      char: string;
      tokenIndex: number;
      startTime: number;
      endTime: number;
      scaleMult: number;
      isSpace: boolean;
      rotRad: number;
      yJitterFrac: number;
      kernJitter: number;
      seed: number;
    }> = [];

    for (let ti = 0; ti < draft.tokens.length; ti += 1) {
      const tok = draft.tokens[ti];
      const gs = splitGraphemes(tok.text);
      const tokDur = Math.max(0.08, tok.endTime - tok.startTime);
      const step = tokDur / Math.max(1, gs.length);

      for (let gi = 0; gi < gs.length; gi += 1) {
        const ch = gs[gi];
        const isSpace = tok.isSpace || /^\s+$/.test(ch);
        const gStart = tok.startTime + gi * step;
        const gEnd = Math.max(gStart + 0.06, gStart + step);

        let scaleMult = 1.0;
        if (!isSpace) {
          const pressureVar = (rng() - 0.5) * 0.08; // ±4% organic crayon hand-pressure rhythm
          if (RE_HAN.test(ch)) {
            // Natural Kanji/Hanzi visual dominance like real Japanese handwriting
            scaleMult = 1.14 + rng() * 0.10 + pressureVar * 0.5;
          } else if (RE_KANA_PARTICLE.test(ch)) {
            scaleMult = 0.84 + rng() * 0.08;
          } else if (RE_KANA.test(ch)) {
            scaleMult = 0.91 + rng() * 0.09 + pressureVar * 0.5;
          } else if (RE_EXCLAIM_OR_Q.test(ch)) {
            scaleMult = 1.10 + rng() * 0.07;
          } else if (ti === latinHeroIdx) {
            scaleMult = 1.12 + rng() * 0.06;
          } else {
            scaleMult = 0.95 + rng() * 0.07 + pressureVar * 0.45;
          }
        }

        rawGlyphs.push({
          char: isSpace ? " " : ch,
          tokenIndex: ti,
          startTime: gStart,
          endTime: gEnd,
          scaleMult,
          isSpace,
          rotRad: 0,
          yJitterFrac: 0,
          kernJitter: isSpace ? 0 : clamp((rng() - 0.5) * 0.09, -0.04, 0.06),
          seed: Math.floor(rng() * 100000),
        });
      }
    }

    // Uniform Global Fit Ladder: shrink entire phrase proportionally if wider than 66% of 1920px
    const maxPhraseW = REF_W * 0.66;
    let fitScale = 1.0;
    let measuredW = 0;
    let maxFontPx = basePx;

    for (const candidateScale of FIT_LADDER) {
      let totalW = 0;
      let peakH = 0;
      for (const rg of rawGlyphs) {
        const fp = basePx * candidateScale * rg.scaleMult;
        const adv = fp * (measureCharAdvanceRatio(rg.char, fontFamily) + (rg.isSpace ? 0 : 0.03 + rg.kernJitter));
        totalW += adv;
        if (!rg.isSpace && fp > peakH) peakH = fp;
      }
      fitScale = candidateScale;
      measuredW = totalW;
      maxFontPx = peakH || basePx * candidateScale;
      if (totalW <= maxPhraseW) break;
    }

    // Ultra-subtle unlined-paper slant (±0.45°..1.05° — NO rainbow arch, NO zigzag!)
    const lineSlopeSign = pi === 0 ? (rng() < 0.5 ? -1 : 1) : -prevLineSlopeSign * (rng() < 0.78 ? 1 : -1);
    prevLineSlopeSign = lineSlopeSign;
    const widthSlopeDamp = clamp(720 / Math.max(420, measuredW), 0.58, 1.0);
    const lineSlopeRad = lineSlopeSign * ((0.45 + rng() * 0.60) * (Math.PI / 180)) * widthSlopeDamp;

    // Pre-measure horizontal center of each multi-letter token so intra-word wrist slant pivots cleanly
    const tokenCounts = new Map<number, number>();
    const tokenBounds = new Map<number, { minX: number; maxX: number }>();
    {
      let scanX = -measuredW * 0.5;
      for (const rg of rawGlyphs) {
        const fp = basePx * fitScale * rg.scaleMult;
        const adv = fp * (measureCharAdvanceRatio(rg.char, fontFamily) + (rg.isSpace ? 0 : 0.03 + rg.kernJitter));
        const cx = scanX + adv * 0.5;
        if (!rg.isSpace) {
          tokenCounts.set(rg.tokenIndex, (tokenCounts.get(rg.tokenIndex) ?? 0) + 1);
          const b = tokenBounds.get(rg.tokenIndex);
          if (!b) tokenBounds.set(rg.tokenIndex, { minX: cx, maxX: cx });
          else {
            if (cx < b.minX) b.minX = cx;
            if (cx > b.maxX) b.maxX = cx;
          }
        }
        scanX += adv;
      }
    }

    interface WordDrift {
      sx: number;
      sy: number;
      curve: number;
      delay: number;
      depthBias: number;
      spin: number;
      speed: number;
      swayPhase: number;
      swayFreq: number;
      baseYOffsetPx: number;
      wordTiltRad: number;
      wordMidX: number;
    }
    const wordDrifts = new Map<number, WordDrift>();

    const glyphs: CrayonGlyphUnit[] = [];
    const halfPhraseW = Math.max(70, measuredW * 0.5);
    const totalVis = Math.max(1, rawGlyphs.filter((g) => !g.isSpace).length);
    let visIndex = 0;
    let penX = -measuredW * 0.5;
    // Gentle correlated random-walk baseline (avoids artificial up-down zigzag!)
    let smoothWalkY = 0;
    for (const rg of rawGlyphs) {
      const fp = basePx * fitScale * rg.scaleMult;
      const adv = fp * (measureCharAdvanceRatio(rg.char, fontFamily) + (rg.isSpace ? 0 : 0.03 + rg.kernJitter));
      const localX = penX + adv * 0.5;
      const nx = clamp(localX / halfPhraseW, -1, 1);
      const visFrac = totalVis > 1 ? visIndex / (totalVis - 1) : 0.5;
      if (!rg.isSpace) visIndex += 1;

      const baseLineY = localX * Math.tan(lineSlopeRad);

      const isMultiLetterWord = !rg.isSpace && (tokenCounts.get(rg.tokenIndex) ?? 1) >= 2 && !RE_CJK_ANY.test(rg.char);
      const isEmotionPunct = !rg.isSpace && RE_EXCLAIM_OR_Q.test(rg.char);
      let scatterX: number;
      let scatterY: number;
      let scatterCurve: number;
      let releaseDelay: number;
      let depthBias: number;
      let scatterSpin: number;
      let scatterSpeed: number;
      let swayPhase: number;
      let swayFreq: number;
      let localY = baseLineY;
      let rotRad = lineSlopeRad;

      if (isMultiLetterWord) {
        let wd = wordDrifts.get(rg.tokenIndex);
        if (!wd) {
          const curveSignW = (rg.tokenIndex % 2 === 0 ? 1 : -1) * (rng() < 0.72 ? 1 : -1);
          const tb = tokenBounds.get(rg.tokenIndex);
          const wordMidX = tb ? (tb.minX + tb.maxX) * 0.5 : localX;
          wd = {
            sx: (nx * (0.76 + rng() * 0.42) + (rng() - 0.5) * 0.72) * 165,
            sy: (0.18 + (rng() - 0.36) * 1.15) * 150,
            curve: curveSignW * (0.34 + rng() * 0.48),
            delay: visFrac * 0.22 + rng() * 0.12,
            depthBias: (rng() - 0.56) * 0.22,
            spin: (rng() - 0.5) * 0.34,
            speed: 0.78 + rng() * 0.42,
            swayPhase: rng() * Math.PI * 2,
            swayFreq: 0.46 + rng() * 0.30,
            // Calm subtle word baseline nudge (±3.8% height) & tiny wrist slant (±1.4°)
            baseYOffsetPx: (rng() - 0.5) * 0.075 * maxFontPx,
            wordTiltRad: (rng() - 0.5) * 0.048,
            wordMidX,
          };
          wordDrifts.set(rg.tokenIndex, wd);
        }
        const intraWordSlopeY = (localX - wd.wordMidX) * Math.tan(wd.wordTiltRad);
        const intraJitterY = (rng() - 0.5) * 0.036 * fp; // ±1.8% whisper micro-life
        const intraTiltRad = (rng() - 0.5) * 0.030; // ±0.85° whisper tilt
        localY = baseLineY + wd.baseYOffsetPx + intraWordSlopeY + intraJitterY;
        rotRad = lineSlopeRad * 0.7 + wd.wordTiltRad + intraTiltRad;

        scatterX = wd.sx + (rng() - 0.5) * 44;
        scatterY = wd.sy + (rng() - 0.5) * 38;
        scatterCurve = wd.curve + (rng() - 0.5) * 0.18;
        releaseDelay = wd.delay + rng() * 0.06;
        depthBias = wd.depthBias + (rng() - 0.5) * 0.05;
        scatterSpin = wd.spin + (rng() - 0.5) * 0.12;
        scatterSpeed = wd.speed * (0.94 + rng() * 0.12);
        swayPhase = wd.swayPhase + (rng() - 0.5) * 0.35;
        swayFreq = wd.swayFreq;
      } else {
        // CJK: calm, smooth hand-drawn whisper (±4.2% baseline walk, ±2.4° tilt — NEVER drunk zigzag!)
        smoothWalkY = clamp(smoothWalkY * 0.55 + (rng() - 0.5) * 0.068, -0.052, 0.052);
        const charMicroY = (rng() - 0.5) * 0.042 * fp;
        const charTiltRad = (rng() - 0.5) * 0.084; // ±2.4° calm organic tilt
        localY = baseLineY + smoothWalkY * fp + charMicroY;
        rotRad = lineSlopeRad * 0.75 + charTiltRad;

        scatterX = (nx * (0.78 + rng() * 0.45) + (rng() - 0.5) * 0.88) * 168;
        scatterY = (0.20 + (rng() - 0.36) * 1.18) * 155;
        const curveSignC = (visIndex % 2 === 0 ? 1 : -1) * (rng() < 0.72 ? 1 : -1);
        scatterCurve = curveSignC * (0.34 + rng() * 0.52);
        releaseDelay = visFrac * 0.24 + rng() * 0.14;
        depthBias = (rng() - 0.56) * 0.24;
        scatterSpin = (rng() - 0.5) * 0.42;
        scatterSpeed = 0.76 + rng() * 0.48;
        swayPhase = rng() * Math.PI * 2;
        swayFreq = 0.48 + rng() * 0.34;
      }

      if (isEmotionPunct) {
        // Gentle expressive hint on ? / ! (+2.5°)
        localY -= fp * 0.025;
        rotRad += 0.042;
      }

      glyphs.push({
        char: rg.char,
        startTime: rg.startTime,
        endTime: rg.endTime,
        localX,
        localY: rg.isSpace ? 0 : localY,
        fontPx: fp,
        advancePx: adv,
        rotRad: rg.isSpace ? 0 : clamp(rotRad, -0.085, 0.085),
        scatterX,
        scatterY,
        scatterCurve,
        releaseDelay,
        depthBias,
        scatterSpin,
        scatterSpeed,
        swayPhase,
        swayFreq,
        isSpace: rg.isSpace,
        seed: rg.seed,
      });
      penX += adv;
    }

    // Re-center vertical mean around 0 and capture full crooked vertical span for collision avoidance & FBO bounds
    let minLocalY = Infinity;
    let maxLocalY = -Infinity;
    let sumLocalY = 0;
    let visCountY = 0;
    for (const g of glyphs) {
      if (g.isSpace) continue;
      sumLocalY += g.localY;
      visCountY += 1;
    }
    const meanLocalY = visCountY > 0 ? sumLocalY / visCountY : 0;
    for (const g of glyphs) {
      if (g.isSpace) continue;
      g.localY -= meanLocalY;
      if (g.localY < minLocalY) minLocalY = g.localY;
      if (g.localY > maxLocalY) maxLocalY = g.localY;
    }
    const ySpanExtra = Number.isFinite(minLocalY) ? Math.max(0, maxLocalY - minLocalY) : 0;

    const phraseW = Math.max(80, measuredW);
    const phraseH = Math.max(56, maxFontPx * 1.18 + ySpanExtra);

    // Collision-aware XY selection against projected previous 3 phrases
    const normHalfW = (phraseW / REF_W) * 0.5;
    const normHalfH = (phraseH / REF_H) * 0.5;
    const minX = Math.max(0.16, normHalfW + 0.08);
    const maxX = Math.min(0.84, 1 - normHalfW - 0.08);
    const minY = Math.max(0.20, normHalfH + 0.10);
    const maxY = Math.min(0.80, 1 - normHalfH - 0.10);

    let bestAnchor = { x: 0.5, y: 0.49 };
    if (pi === 0) {
      // Opening phrase lands cleanly near center-upper like a handwritten title breath
      bestAnchor = {
        x: clamp(0.50 + (rng() - 0.5) * 0.04, minX, maxX),
        y: clamp(entrance === "stroke" ? 0.46 : 0.49, minY, maxY),
      };
    } else {
      let bestCost = 1e9;
      for (let ai = 0; ai < STAGE_ANCHORS.length; ai += 1) {
        const cand = STAGE_ANCHORS[ai];
        const cx = clamp(cand.x + (rng() - 0.5) * 0.03, minX, maxX);
        const cy = clamp(cand.y + (rng() - 0.5) * 0.025, minY, maxY);

        const ax0 = cx - normHalfW - 0.015;
        const ax1 = cx + normHalfW + 0.015;
        const ay0 = cy - normHalfH - 0.02;
        const ay1 = cy + normHalfH + 0.02;

        let cost = 0;
        // Evaluate projected rects of the previous 3 phrases when focusZ = pi
        const lookback = Math.min(3, phrases.length);
        for (let b = 1; b <= lookback; b += 1) {
          const prev = phrases[phrases.length - b];
          const persp = CRAYON_FOCAL_DEPTH / (CRAYON_FOCAL_DEPTH + b);
          const projCx = 0.5 + (prev.anchorX - 0.5) * persp;
          const projCy = 0.5 + (prev.anchorY - 0.5) * persp - CRAYON_RECEDE_LIFT_Y * Math.min(2.6, b);
          const pHalfW = ((prev.widthPx / REF_W) * 0.5) * persp;
          const pHalfH = ((prev.heightPx / REF_H) * 0.5) * persp;

          const ov = rectOverlapRatio(
            ax0, ay0, ax1, ay1,
            projCx - pHalfW, projCy - pHalfH, projCx + pHalfW, projCy + pHalfH,
          );
          const weight = b === 1 ? 26.0 : b === 2 ? 9.0 : 3.2;
          cost += ov * weight;

          if (b === 1) {
            // Avoid sitting right on top of the previous anchor center
            const dist = Math.hypot(cx - projCx, cy - projCy);
            if (dist < 0.11) cost += (0.11 - dist) * 55;
            // Reward gentle vertical/diagonal separation so memory peeks behind cleanly
            if (Math.abs(cy - projCy) < 0.065) cost += 3.5;
          }
        }

        // Gentle gravitational pull toward comfortable central composition zone
        cost += Math.hypot((cx - 0.5) * 1.15, (cy - 0.5) * 1.35) * 2.2;
        // Tiny deterministic variation
        cost += rng() * 0.45;

        if (cost < bestCost) {
          bestCost = cost;
          bestAnchor = { x: cx, y: cy };
        }
      }
    }

    // Compute exact settled time
    const lastVisible = [...glyphs].reverse().find((g) => !g.isSpace) ?? glyphs[glyphs.length - 1];
    const settledAt =
      entrance === "stroke"
        ? Math.max(draft.endTime, (lastVisible?.endTime ?? draft.endTime) + 0.12)
        : Math.max(draft.endTime, (lastVisible?.startTime ?? draft.endTime) + 0.36);

    phrases.push({
      id: pi,
      z: pi * 1.0, // Strictly unique monotonic Z!
      text: draft.text,
      startTime: draft.startTime,
      endTime: draft.endTime,
      settledAt,
      entrance,
      inkRole: currentInk,
      anchorX: bestAnchor.x,
      anchorY: bestAnchor.y,
      widthPx: phraseW,
      heightPx: phraseH,
      glyphs,
      seed: phraseSeed,
    });
  }

  const last = phrases[phrases.length - 1];
  const totalDuration = (last?.endTime ?? 0) + 4.0;
  const cameraKnots = buildContinuousCameraSpline(phrases);
  const ripples = buildDropletRipples(phrases, totalDuration, songSeed);
  return {
    phrases,
    cameraKnots,
    ripples,
    totalDuration,
    songSeed,
    isPureInstrumental: false,
  };
}

// ============================================================================
// Deterministic Water-Surface Droplet Ripple Timeline (100% Seek-Safe!)
// Spawns organic droplets both on vocal phrase arrivals (in surrounding calm
// water, never stamped right over a letter) and on serene ambient rain cadence.
// ============================================================================
function buildDropletRipples(
  phrases: CrayonPhrase[],
  totalDuration: number,
  songSeed: number,
): CrayonRippleEvent[] {
  const rng = mulberry32((songSeed ^ 0x51a7c9e3) >>> 0);
  const out: CrayonRippleEvent[] = [];
  const recentPts: Array<[number, number]> = [];

  const pickSeparatedPoint = (anchorX: number, anchorY: number, nearAnchor: boolean): [number, number] => {
    let bestPt: [number, number] = [0.28, 0.34];
    let bestMinDist = -1;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      let cx: number;
      let cy: number;
      if (nearAnchor) {
        const ang = rng() * Math.PI * 2;
        const radX = 0.14 + rng() * 0.22;
        const radY = 0.15 + rng() * 0.20;
        cx = clamp(anchorX + Math.cos(ang) * radX, 0.12, 0.88);
        cy = clamp(anchorY + Math.sin(ang) * radY, 0.14, 0.86);
      } else {
        cx = 0.12 + rng() * 0.76;
        cy = 0.14 + rng() * 0.72;
      }
      let minD = 99;
      for (const [rx, ry] of recentPts) {
        const d = Math.hypot((cx - rx) * 1.35, cy - ry);
        if (d < minD) minD = d;
      }
      if (minD > bestMinDist) {
        bestMinDist = minD;
        bestPt = [cx, cy];
      }
      if (minD >= 0.28) break;
    }
    recentPts.push(bestPt);
    if (recentPts.length > 3) recentPts.shift();
    return bestPt;
  };

  // 1. Vocal-coupled droplets: land in calm water around phrase arrivals & ink mood shifts
  let lastVocalDropT = -99;
  for (let i = 0; i < phrases.length; i += 1) {
    const p = phrases[i];
    const inkChanged = i > 0 && phrases[i - 1].inkRole !== p.inkRole;
    const isFeatured = i === 0 || p.entrance === "stroke" || inkChanged || rng() < 0.76;
    if (!isFeatured || p.startTime - lastVocalDropT < 0.72) continue;
    lastVocalDropT = p.startTime;
    const [cx, cy] = pickSeparatedPoint(p.anchorX, p.anchorY, true);
    out.push({
      spawnTime: Math.max(0.02, p.startTime + (i === 0 ? 0.03 : 0.06)),
      cx,
      cy,
      speed: 0.145 + rng() * 0.045,
      life: 3.5 + rng() * 1.1,
      strength: inkChanged ? 1.12 : 0.88 + rng() * 0.24,
    });
  }

  // 2. Serene ambient rain droplets across open water so 3-5 ripples gently coexist & interfere
  let t = 0.25;
  const maxT = Math.max(12, totalDuration);
  while (t < maxT) {
    const tooClose = out.some((r) => Math.abs(r.spawnTime - t) < 0.36);
    if (!tooClose) {
      const [cx, cy] = pickSeparatedPoint(0.5, 0.5, false);
      out.push({
        spawnTime: t,
        cx,
        cy,
        speed: 0.13 + rng() * 0.045,
        life: 3.4 + rng() * 1.15,
        strength: 0.76 + rng() * 0.26,
      });
    }
    t += 0.92 + rng() * 0.62;
  }

  out.sort((a, b) => a.spawnTime - b.spawnTime);
  return out;
}

// ============================================================================
// C1 Continuous-Velocity Camera Z Spline (Fritsch-Carlson Monotone Hermite)
// Works identically across fast songs, slow ballads, and mixed CJK/Latin tracks:
// NEVER inserts stall-and-lurch mid-phrase knots on slow ballads!
// ============================================================================
function buildContinuousCameraSpline(phrases: CrayonPhrase[]): CrayonCameraKnot[] {
  if (!phrases.length) return [];

  // Estimate song's natural vocal cadence (z/sec) so long instrumental gaps cruise gently
  const first = phrases[0];
  const lastP = phrases[phrases.length - 1];
  const totalVocalSpan = Math.max(1.0, lastP.startTime - first.startTime);
  const avgCadence = phrases.length > 1 ? clamp((phrases.length - 1) / totalVocalSpan, 0.26, 0.85) : 0.45;

  // Build clean monotone (t, z) anchor points: one knot per phrase arrival at z_k - 0.14
  const pts: Array<{ t: number; z: number }> = [];
  pts.push({ t: Math.max(0, first.startTime - 0.65), z: -0.14 - Math.min(0.65, first.startTime) * avgCadence * 0.55 - 0.08 });

  for (let i = 0; i < phrases.length; i += 1) {
    const p = phrases[i];
    const next = i + 1 < phrases.length ? phrases[i + 1] : null;
    const birthZ = p.z - 0.14;
    if (p.startTime > pts[pts.length - 1].t + 0.02) {
      pts.push({ t: p.startTime, z: birthZ });
    } else {
      pts[pts.length - 1].z = Math.max(pts[pts.length - 1].z, birthZ);
    }

    // ONLY insert a smooth bridge knot during genuinely long instrumental silences (>= 3.0s),
    // with velocity-matched Z so camera NEVER stalls and NEVER surges at phrase transitions!
    if (next) {
      const gapToNext = next.startTime - p.endTime;
      if (gapToNext >= 3.0) {
        const nextBirthZ = next.z - 0.14;
        const spanDt = next.startTime - p.startTime;
        const midT = p.endTime + Math.min(2.0, gapToNext * 0.42);
        const frac = clamp((midT - p.startTime) / Math.max(0.1, spanDt), 0.25, 0.72);
        // Slightly front-loaded gentle settle (at most +12% over linear pace -> zero lurch!)
        const midZ = birthZ + (nextBirthZ - birthZ) * Math.min(0.76, frac + 0.08);
        if (midT > pts[pts.length - 1].t + 0.25 && midT < next.startTime - 0.6) {
          pts.push({ t: midT, z: midZ });
        }
      }
    }
  }

  // Smooth outro cruise tail matching the song's own cadence (never abruptly speeds up or freezes!)
  const outroDt = Math.max(2.6, Math.min(4.8, 1.45 / avgCadence));
  const outroT = Math.max(pts[pts.length - 1].t + 1.2, lastP.endTime + outroDt);
  const tailDt = outroT - pts[pts.length - 1].t;
  pts.push({ t: outroT, z: pts[pts.length - 1].z + clamp(tailDt * avgCadence * 0.78, 1.15, 1.85) });

  // Compute Fritsch-Carlson monotone Hermite tangents (C1 smooth, strictly monotone, 0 overshoot!)
  const n = pts.length;
  const secants = new Array<number>(Math.max(1, n - 1)).fill(0);
  for (let i = 0; i < n - 1; i += 1) {
    const dt = Math.max(0.08, pts[i + 1].t - pts[i].t);
    secants[i] = Math.max(0.08, (pts[i + 1].z - pts[i].z) / dt);
  }

  const slopes = new Array<number>(n).fill(0);
  slopes[0] = secants[0];
  slopes[n - 1] = secants[n - 2] ?? secants[0];
  for (let i = 1; i < n - 1; i += 1) {
    const s0 = secants[i - 1];
    const s1 = secants[i];
    // Weighted harmonic mean gives silky C1 velocity continuity across fast <-> slow tempo shifts!
    slopes[i] = (2 * s0 * s1) / Math.max(1e-5, s0 + s1);
  }

  // Tighter Fritsch-Carlson smoothness clamp (mag <= 2.35 prevents mid-segment cubic bell spikes!)
  for (let i = 0; i < n - 1; i += 1) {
    const s = secants[i];
    const a = slopes[i] / s;
    const b = slopes[i + 1] / s;
    const mag = Math.hypot(a, b);
    if (mag > 2.35) {
      const tau = 2.35 / mag;
      slopes[i] = tau * a * s;
      slopes[i + 1] = tau * b * s;
    }
  }

  return pts.map((pt, i) => ({ t: pt.t, z: pt.z, slope: slopes[i] }));
}

export function evalCameraSplineZ(knots: readonly CrayonCameraKnot[], t: number): number {
  const n = knots.length;
  if (n === 0) return 0;
  if (t <= knots[0].t) {
    return knots[0].z + (t - knots[0].t) * Math.min(0.25, knots[0].slope);
  }
  const last = knots[n - 1];
  if (t >= last.t) {
    return last.z + (t - last.t) * Math.min(0.32, last.slope);
  }
  // Binary search segment [lo, lo + 1]
  let lo = 0;
  let hi = n - 2;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (knots[mid + 1].t <= t) lo = mid + 1;
    else if (knots[mid].t > t) hi = mid - 1;
    else {
      lo = mid;
      break;
    }
  }
  const k0 = knots[lo];
  const k1 = knots[lo + 1];
  const dt = Math.max(1e-5, k1.t - k0.t);
  const u = clamp01((t - k0.t) / dt);
  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  return h00 * k0.z + h10 * dt * k0.slope + h01 * k1.z + h11 * dt * k1.slope;
}
