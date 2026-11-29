import type { StageLine } from "../lyric-stage.js";
import type {
  AscensionFormId,
  CompiledAscensionLine,
  CompiledAscensionProgram,
  CompiledGlyphAtom,
  CompiledGrandAct,
  InvocationLayoutId,
  StepRect2D,
} from "./ascension-types";

export const ALL_ASCENSION_FORMS: readonly AscensionFormId[] = [
  "sanctum",
  "colonnade",
  "cloister",
  "relics",
  "helix",
];

export const ASCENSION_FORM_META: Record<
  AscensionFormId,
  { name: string; enName: string; hint: string }
> = {
  sanctum: { name: "圣殿斜阶", enName: "DIAGONAL SANCTUM", hint: "左下至右上虚幻星沙斜升长阶" },
  colonnade: { name: "天穹正阶", enName: "FRONTAL CATHEDRAL", hint: "居中对称星沙神阶直抵圣门" },
  cloister: { name: "折返圣阶", enName: "ESCHER SWITCHBACK", hint: "之字回廊层叠粒子长阶" },
  relics: { name: "云海浮阶", enName: "FLOATING RELICS", hint: "空灵悬浮星沙孤阶与垂丝" },
  helix: { name: "星塔盘阶", enName: "GRAPHIC SPIRAL", hint: "平面双曲线盘旋星沙圣塔" },
};

export const MORPH_DURATION_SEC = 3.2;

/**
 * Each dreamy star-sand step naturally holds ~14.5 visual width units of crooked interlaced letters
 * (~14-20 CJK characters OR ~24-34 Latin letters -> adaptive to real lyric length:
 * short line fills ~35% of a step, mid line fills ~65-80%, long line spans a full step & steps up!).
 */
const STEP_VISUAL_CAPACITY = 14.5;

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** C2-continuous quintic smoothstep: zero velocity & zero acceleration at endpoints. */
export function smootherstep(u: number): number {
  const t = clamp01(u);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function easeExpoOut(u: number): number {
  const t = clamp01(u);
  return t >= 1 ? 1 : 1 - Math.pow(2, -8.8 * t);
}

/** Zero-initial-velocity velvety departure & arrival curve for flying letters. */
export function easeVelvetFlight(u: number): number {
  const t = clamp01(u);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) * 0.5;
}

export function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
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

export function toRoman(n: number): string {
  const num = Math.max(1, Math.min(399, Math.floor(n)));
  const vals = [100, 90, 50, 40, 10, 9, 5, 4, 1];
  const syms = ["C", "XC", "L", "XL", "X", "IX", "V", "IV", "I"];
  let rem = num;
  let out = "";
  for (let i = 0; i < vals.length; i += 1) {
    while (rem >= vals[i]) {
      out += syms[i];
      rem -= vals[i];
    }
  }
  return out;
}

export const CJK_RE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
const CJK_CHAR_RE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g;

export function charVisualUnit(ch: string): number {
  if (/\s/.test(ch)) return 0.32;
  if (CJK_RE.test(ch)) return 1.0;
  if (/[.,:;!'"`|]/.test(ch)) return 0.28;
  return 0.54;
}

export function measureVisualWidth(text: string): number {
  let w = 0;
  for (const ch of text) w += charVisualUnit(ch);
  return Math.max(1.2, w);
}

export function isCjkDominant(text: string): boolean {
  const matches = text.match(CJK_CHAR_RE);
  if (!matches) return false;
  const nonSpace = text.replace(/\s+/g, "").length || 1;
  return matches.length / nonSpace >= 0.35;
}

export const LATIN_STOPWORDS = new Set([
  "the", "a", "an", "and", "or", "but", "to", "of", "in", "on", "at", "for", "with", "by",
  "is", "am", "are", "was", "were", "be", "my", "your", "you", "me", "i", "we", "they", "it",
  "that", "this", "just", "like", "so", "if", "do", "dont", "don't", "im", "i'm", "it's",
  "got", "get", "all", "up", "out", "no", "not", "too", "from", "when", "what", "how", "yeah", "oh",
]);

export const CJK_STOP_CHARS = new Set([
  "的", "了", "在", "是", "我", "你", "他", "她", "它", "们", "这", "那", "就", "都", "也", "和",
  "与", "而", "着", "过", "把", "被", "让", "给", "到", "对", "很", "吗", "呢", "啊", "吧", "呀",
  "の", "に", "は", "を", "が", "て", "で", "と", "も", "へ", "や",
]);

function extractHeroTokens(text: string, isCjk: boolean, seed: number): [string, string] {
  const clean = text.replace(/[.,!?;:"'()[\]{}—–…·~*]+/g, " ").trim();
  if (!clean) return ["✦", ""];
  if (isCjk) {
    const chars = Array.from(clean.replace(/\s+/g, "")).filter((c) => CJK_RE.test(c));
    const meaningful = chars.filter((c) => !CJK_STOP_CHARS.has(c));
    const pool = meaningful.length ? meaningful : chars;
    if (!pool.length) return [clean.slice(0, 1), ""];
    const primary = pool[Math.floor(seed * Math.min(pool.length, 4)) % pool.length];
    const secondaryPool = pool.filter((c) => c !== primary);
    const secondary = secondaryPool.length
      ? secondaryPool[Math.floor(((seed * 7.3) % 1) * secondaryPool.length)]
      : "";
    return [primary, secondary];
  }
  const words = clean.split(/\s+/).filter((w) => w.length >= 2 && !/^\*+$/.test(w));
  const scored = words
    .map((w, idx) => {
      const low = w.toLowerCase();
      let score = w.length;
      if (LATIN_STOPWORDS.has(low)) score *= 0.22;
      if (idx === 0 || idx === words.length - 1) score *= 1.18;
      return { w, score };
    })
    .sort((a, b) => b.score - a.score);
  const first = scored[0]?.w ?? words[0] ?? clean.slice(0, 4);
  const second = scored.find((s) => s.w.toLowerCase() !== first.toLowerCase())?.w ?? "";
  return [first.toUpperCase(), second.toUpperCase()];
}

function splitLineInTwo(text: string, isCjk: boolean): [string, string] {
  const trimmed = text.trim();
  if (!trimmed) return ["", ""];
  const mid = trimmed.length / 2;
  const punctMatches = [...trimmed.matchAll(/[,，、;；·—\-\s]+/g)];
  if (punctMatches.length) {
    let bestIdx = -1;
    let bestDist = Infinity;
    for (const m of punctMatches) {
      const pos = (m.index ?? 0) + m[0].length;
      if (pos < 2 || pos > trimmed.length - 2) continue;
      const d = Math.abs(pos - mid);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = pos;
      }
    }
    if (bestIdx > 0 && bestDist < trimmed.length * 0.34) {
      return [trimmed.slice(0, bestIdx).trim(), trimmed.slice(bestIdx).trim()];
    }
  }
  if (isCjk) {
    const chars = Array.from(trimmed);
    const cut = Math.ceil(chars.length * 0.52);
    return [chars.slice(0, cut).join(""), chars.slice(cut).join("")];
  }
  const words = trimmed.split(/\s+/);
  if (words.length >= 2) {
    const cut = Math.ceil(words.length * 0.5);
    return [words.slice(0, cut).join(" "), words.slice(cut).join(" ")];
  }
  const half = Math.ceil(trimmed.length / 2);
  return [trimmed.slice(0, half), trimmed.slice(half)];
}

/**
 * Deterministic Length-Aware, Language-Aware, No-Consecutive-Repeat Director
 * picking among the 6 non-rigid hand-carved ancient inscription layouts!
 */
function pickInvocationLayout(
  text: string,
  visualWidth: number,
  isCjk: boolean,
  prevLayout: InvocationLayoutId | null,
  prevPrevLayout: InvocationLayoutId | null,
  rng: () => number,
): InvocationLayoutId {
  const charsCount = Array.from(text.replace(/\s+/g, "")).length;
  const candidates: Array<{ id: InvocationLayoutId; weight: number }> = [
    { id: "scatter", weight: 1.45 }, // Shattered Stele fragments — most iconic non-essay look!
    { id: "scurve", weight: 1.35 },  // Wandering celestial S-curve
    { id: "seal", weight: charsCount >= 3 && charsCount <= 28 ? 1.3 : 0.6 },
    { id: "orbit", weight: visualWidth <= 18 ? 1.2 : 0.5 },
  ];

  if (isCjk && charsCount >= 3 && charsCount <= 14) {
    candidates.push({ id: "pillar", weight: 1.45 }); // Irregular bronze-inscription pillar
  }
  if (visualWidth >= 7.5) {
    candidates.push({ id: "split", weight: 1.15 }); // Split chant drift
  }

  const filtered = candidates
    .filter((c) => c.id !== prevLayout)
    .map((c) => ({
      id: c.id,
      weight: c.id === prevPrevLayout ? c.weight * 0.35 : c.weight,
    }));

  const pool = filtered.length ? filtered : candidates;
  const sum = pool.reduce((acc, c) => acc + c.weight, 0);
  let roll = rng() * sum;
  for (const c of pool) {
    roll -= c.weight;
    if (roll <= 0) return c.id;
  }
  return pool[0].id;
}

export function compileAscensionProgram(rawLines: StageLine[]): CompiledAscensionProgram {
  const validLines = rawLines
    .filter((l) => !l.untimed && (l.fullText || "").trim().length > 0)
    .slice()
    .sort((a, b) => a.startTime - b.startTime);

  const sig = validLines
    .slice(0, 12)
    .map((l) => `${Math.round(l.startTime * 10)}:${l.fullText.slice(0, 16)}`)
    .join("|");
  const songSeed = hashString(sig || "ascension-sand-v3");
  const rng = mulberry32(songSeed);

  const lines: CompiledAscensionLine[] = [];
  const allAtoms: CompiledGlyphAtom[] = [];
  const stepAtoms = new Map<number, CompiledGlyphAtom[]>();

  let curStep = 0;
  let curVisualFill = 0;
  let prevLayout: InvocationLayoutId | null = null;
  let prevPrevLayout: InvocationLayoutId | null = null;
  let lastSide: -1 | 1 = rng() < 0.5 ? -1 : 1;

  for (let i = 0; i < validLines.length; i += 1) {
    const raw = validLines[i];
    const text = raw.fullText.trim();
    const trans = (raw.trans ?? "").trim();
    const startTime = Math.max(0, Number(raw.startTime) || 0);
    const nextStart = i + 1 < validLines.length ? validLines[i + 1].startTime : startTime + 4.5;
    const rawEnd = Number(raw.endTime) || startTime + 3.0;
    const endTime = Math.max(startTime + 0.65, Math.min(rawEnd, nextStart + 0.12));

    const visualWidth = measureVisualWidth(text);
    const isCjk = isCjkDominant(text);
    const lineSeed = rng();

    const layout = pickInvocationLayout(text, visualWidth, isCjk, prevLayout, prevPrevLayout, rng);
    prevPrevLayout = prevLayout;
    prevLayout = layout;

    let side: -1 | 0 | 1 = 0;
    if (layout === "pillar" || layout === "seal" || layout === "scatter") {
      lastSide = lastSide === -1 ? 1 : -1;
      side = lastSide;
    }

    const [heroToken, secondaryToken] = extractHeroTokens(text, isCjk, lineSeed);
    const parts = splitLineInTwo(text, isCjk);

    // Per-character authentic timing: each word's letters detach smoothly 0.24s AFTER that word finishes singing!
    const chars = Array.from(text);
    const charSingStart = new Float32Array(chars.length);
    const charRelease = new Float32Array(chars.length);

    if (raw.words && raw.words.length > 0) {
      let cIdx = 0;
      for (const w of raw.words) {
        const wChars = Array.from(w.text || "");
        const wt0 = Math.max(startTime, Number(w.startTime) || startTime);
        const wt1 = Math.max(wt0 + 0.06, Number(w.endTime) || endTime);
        const wLen = Math.max(1, wChars.length);
        for (let k = 0; k < wChars.length && cIdx < chars.length; k += 1, cIdx += 1) {
          const frac = k / wLen;
          charSingStart[cIdx] = lerp(wt0, wt1, frac * 0.72);
          // 0.24s gleaming hold after word ends, then silky 34ms letter-by-letter cascade into the particle stairway!
          charRelease[cIdx] = wt1 + 0.24 + k * 0.034;
        }
      }
      for (; cIdx < chars.length; cIdx += 1) {
        charSingStart[cIdx] = lerp(startTime, endTime, cIdx / Math.max(1, chars.length));
        charRelease[cIdx] = endTime + 0.20 + (cIdx % 6) * 0.034;
      }
    } else {
      const dur = Math.max(0.5, endTime - startTime);
      for (let k = 0; k < chars.length; k += 1) {
        const frac = k / Math.max(1, chars.length);
        charSingStart[k] = startTime + frac * dur * 0.84;
        charRelease[k] = startTime + frac * dur + 0.36;
      }
    }

    const climbAtStart = curStep + curVisualFill / STEP_VISUAL_CAPACITY;
    const lineAtoms: CompiledGlyphAtom[] = [];

    for (let k = 0; k < chars.length; k += 1) {
      const ch = chars[k];
      if (/\s/.test(ch)) {
        curVisualFill += 0.26;
        if (curVisualFill >= STEP_VISUAL_CAPACITY) {
          curStep += 1;
          curVisualFill = 0;
        }
        continue;
      }
      const unit = charVisualUnit(ch);
      if (curVisualFill + unit * 0.45 > STEP_VISUAL_CAPACITY) {
        curStep += 1;
        curVisualFill = 0;
      }

      const rawU = (curVisualFill + unit * 0.5) / STEP_VISUAL_CAPACITY;
      const fillDir = curStep % 2 === 0 ? rawU : 1 - rawU;
      const slotU = clamp(lerp(0.06, 0.94, fillDir) + (rng() - 0.5) * 0.025, 0.04, 0.96);

      // Crooked, overlapping multi-tier inscription weave inside the dreamy star-sand step cloud!
      const bandRow = ((k + i * 2) % 3) - 1;
      const weaveV = clamp(bandRow * 0.26 + (rng() - 0.5) * 0.18, -0.40, 0.40);
      const layer = ((k + i) % 3) as 0 | 1 | 2;
      const flightDur = lerp(0.86, 1.18, rng());
      const releaseTime = charRelease[k];

      const atom: CompiledGlyphAtom = {
        atomIndex: allAtoms.length,
        lineIndex: i,
        charIndexInLine: k,
        char: ch,
        isCjk: CJK_RE.test(ch),
        singStart: charSingStart[k],
        releaseTime,
        flightDur,
        landTime: releaseTime + flightDur,
        stepIndex: curStep,
        slotU,
        weaveV,
        scaleJitter: lerp(0.76, 1.38, rng()),
        rotJitter: (rng() - 0.5) * 0.38, // ±11 deg organic ancient carved tilt inside the particle step!
        layer,
        seed: rng(),
      };

      allAtoms.push(atom);
      lineAtoms.push(atom);
      let arr = stepAtoms.get(curStep);
      if (!arr) {
        arr = [];
        stepAtoms.set(curStep, arr);
      }
      arr.push(atom);

      // Tight overlapping weave (~72% advance => rich interwoven ancient script inside star-sand cloud!)
      curVisualFill += unit * 0.72;
    }

    curVisualFill += 0.55;
    if (curVisualFill >= STEP_VISUAL_CAPACITY * 0.94) {
      curStep += 1;
      curVisualFill = 0;
    }

    const climbAtEnd = curStep + curVisualFill / STEP_VISUAL_CAPACITY;

    lines.push({
      index: i,
      raw,
      text,
      trans,
      startTime,
      endTime,
      visualWidth,
      isCjk,
      layout,
      side,
      heroToken,
      secondaryToken,
      parts,
      atoms: lineAtoms,
      climbAtStart,
      climbAtEnd,
      roman: toRoman(i + 1),
      seed: lineSeed,
    });
  }

  // ===== Restrained Grand-Act Form Choreography (1-3 transitions max over full song!) =====
  const duration = lines.length ? lines[lines.length - 1].endTime + 8 : 180;
  const formOrder: AscensionFormId[] = ["sanctum"];
  const restForms: AscensionFormId[] = ["colonnade", "cloister", "relics", "helix"];
  for (let i = restForms.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [restForms[i], restForms[j]] = [restForms[j], restForms[i]];
  }
  formOrder.push(...restForms);

  const acts: CompiledGrandAct[] = [
    { actIndex: 0, form: formOrder[0], morphStartTime: -999, morphDuration: MORPH_DURATION_SEC, startLineIndex: 0 },
  ];

  let lastActTime = lines[0]?.startTime ?? 0;
  let lastActLineIdx = 0;
  for (let i = 1; i < lines.length - 6; i += 1) {
    if (acts.length >= 4) break;
    const prev = lines[i - 1];
    const cur = lines[i];
    const gap = cur.startTime - prev.endTime;
    const elapsed = cur.startTime - lastActTime;
    const lineDelta = i - lastActLineIdx;

    const isBigInterlude = gap >= 4.8 && elapsed >= 52 && lineDelta >= 12;
    const isMajorMilestone = elapsed >= 68 && lineDelta >= 16 && gap >= 1.2;
    if (isBigInterlude || isMajorMilestone) {
      const morphStart = isBigInterlude ? prev.endTime + Math.min(1.2, gap * 0.25) : cur.startTime - 0.6;
      acts.push({
        actIndex: acts.length,
        form: formOrder[acts.length % formOrder.length],
        morphStartTime: Math.max(0, morphStart),
        morphDuration: MORPH_DURATION_SEC,
        startLineIndex: i,
      });
      lastActTime = cur.startTime;
      lastActLineIdx = i;
    }
  }

  return {
    songSeed,
    lines,
    allAtoms,
    acts,
    totalSteps: Math.max(curStep + 1, 1),
    stepAtoms,
    duration,
  };
}

export function evaluateClimbProgress(program: CompiledAscensionProgram, t: number): number {
  const { lines } = program;
  if (!lines.length) return Math.max(0, t * 0.16);
  if (t <= lines[0].startTime) {
    const pre = clamp01(t / Math.max(1, lines[0].startTime));
    return -0.6 + smootherstep(pre) * 0.6;
  }
  let lo = 0;
  let hi = lines.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (lines[mid].startTime <= t) lo = mid;
    else hi = mid - 1;
  }
  const cur = lines[lo];
  const next = lo + 1 < lines.length ? lines[lo + 1] : null;
  if (t <= cur.endTime + 0.8) {
    const u = clamp01((t - cur.startTime) / Math.max(0.25, cur.endTime + 0.8 - cur.startTime));
    return lerp(cur.climbAtStart, cur.climbAtEnd, smootherstep(u));
  }
  if (!next) {
    return cur.climbAtEnd + Math.min(1.5, Math.max(0, t - (cur.endTime + 0.8)) * 0.05);
  }
  const gapU = clamp01((t - (cur.endTime + 0.8)) / Math.max(0.2, next.startTime - (cur.endTime + 0.8)));
  return lerp(cur.climbAtEnd, next.climbAtStart, smootherstep(gapU));
}

export function evaluateAutoActState(
  program: CompiledAscensionProgram,
  t: number,
): { fromForm: AscensionFormId; toForm: AscensionFormId; morphU: number; actIndex: number } {
  const { acts } = program;
  if (!acts.length) return { fromForm: "sanctum", toForm: "sanctum", morphU: 1, actIndex: 0 };
  let activeIdx = 0;
  for (let i = 1; i < acts.length; i += 1) {
    if (t >= acts[i].morphStartTime) activeIdx = i;
    else break;
  }
  const curAct = acts[activeIdx];
  if (activeIdx === 0) return { fromForm: curAct.form, toForm: curAct.form, morphU: 1, actIndex: 0 };
  const prevAct = acts[activeIdx - 1];
  const u = clamp01((t - curAct.morphStartTime) / Math.max(0.5, curAct.morphDuration));
  return { fromForm: prevAct.form, toForm: curAct.form, morphU: u, actIndex: activeIdx };
}

export function evaluateInterludeWeight(program: CompiledAscensionProgram, t: number): number {
  const { lines } = program;
  if (!lines.length) return 1;
  if (t < lines[0].startTime - 1.2) return clamp01((lines[0].startTime - 1.2 - t) / 2.0);
  for (let i = 0; i < lines.length; i += 1) {
    const l = lines[i];
    if (t >= l.startTime - 0.6 && t <= l.endTime + 1.4) return 0;
    const next = lines[i + 1];
    if (next && t > l.endTime + 1.4 && t < next.startTime - 0.8) {
      const gap = next.startTime - l.endTime;
      if (gap < 3.8) return 0;
      const enter = clamp01((t - (l.endTime + 1.4)) / 1.4);
      const exit = clamp01((next.startTime - 0.8 - t) / 1.1);
      return smootherstep(Math.min(enter, exit));
    }
  }
  const last = lines[lines.length - 1];
  if (t > last.endTime + 1.6) return smootherstep(clamp01((t - (last.endTime + 1.6)) / 2.2));
  return 0;
}

/**
 * Pure 2D Dreamy Star-Sand Particle Stairway Silhouette Geometry (ZERO cheap 3D boxes!).
 * Active filling frontier sits cleanly around rel = 0 (lower-mid focal zone), so:
 *   - rel ∈ [-7 .. 0]: ALREADY-FILLED glowing star-sand steps full of crooked woven letters!
 *   - rel ∈ [+1 .. +13]: ETHEREAL UNFILLED dreamy star-sand particle clouds rising into heaven!
 */
export function get2DStepRect(
  form: AscensionFormId,
  stepIdx: number,
  climb: number,
  W: number,
  H: number,
  t: number,
): StepRect2D {
  const anchorClimb = Math.max(2.0, climb);
  const rel = stepIdx - anchorClimb;
  const breathY = Math.sin(t * 0.28) * H * 0.005;

  const horizonT = clamp((rel + 6.5) / 19.5, 0, 1.35);
  const scale = clamp(Math.pow(0.92, rel + 2.0), 0.24, 1.32);
  const bottomFade = smootherstep(clamp01((rel + 8.6) / 2.4));
  const topFade = Math.exp(-Math.max(0, rel - 3.5) * 0.155);
  const baseAlpha = bottomFade * topFade;

  switch (form) {
    case "sanctum": {
      // Diagonal Sanctum: bottom-left -> upper-right Celestial Aperture (leaves vast open upper-left sky!)
      const prog = (rel + 5.8) / 17.5;
      const curveX = prog - 0.07 * Math.sin(prog * Math.PI);
      const cx = lerp(W * 0.28, W * 0.74, curveX);
      const y = lerp(H * 0.93, H * 0.21, Math.pow(clamp(prog, -0.25, 1.3), 0.90)) + breathY;
      const width = W * 0.36 * clamp(scale, 0.26, 1.24);
      const height = H * 0.076 * clamp(scale, 0.30, 1.20);
      return { cx, y, width, height, angle: -0.025, scale, alpha: baseAlpha, zOrder: -rel, silkThread: 0 };
    }

    case "colonnade": {
      // Symmetrical Frontal Cathedral Star-Sand Steps ascending straight up to the upper Astrolabe Gate!
      const prog = (rel + 5.8) / 17.5;
      const y = lerp(H * 0.94, H * 0.27, Math.pow(clamp(prog, -0.25, 1.3), 0.87)) + breathY;
      const width = W * 0.54 * clamp(Math.pow(0.895, rel + 2.6), 0.18, 1.30);
      const height = H * 0.068 * clamp(scale, 0.28, 1.18);
      return {
        cx: W * 0.50 + Math.sin(t * 0.16 + stepIdx * 0.06) * W * 0.004,
        y,
        width,
        height,
        angle: 0,
        scale,
        alpha: baseAlpha,
        zOrder: -rel,
        silkThread: 0,
      };
    }

    case "cloister": {
      // Monument Valley / Escher Switchback Particle Flights!
      const flightLen = 5;
      const flightIdx = Math.floor(stepIdx / flightLen);
      const inFlight = stepIdx - flightIdx * flightLen;
      const dir = flightIdx % 2 === 0 ? 1 : -1;
      const uF = inFlight / (flightLen - 1);
      const prog = (rel + 5.8) / 18.0;
      const spanW = W * 0.25 * clamp(scale, 0.32, 1.04);
      const cx = W * 0.50 + dir * (uF - 0.5) * spanW * 1.48;
      const y = lerp(H * 0.93, H * 0.20, Math.pow(clamp(prog, -0.25, 1.3), 0.92)) + breathY;
      const width = W * 0.29 * clamp(scale, 0.26, 1.15);
      const height = H * 0.066 * clamp(scale, 0.28, 1.15);
      return {
        cx,
        y,
        width,
        height,
        angle: -dir * 0.022,
        scale,
        alpha: baseAlpha,
        zOrder: -rel,
        silkThread: inFlight === 0 ? 0.5 : 0.12,
      };
    }

    case "relics": {
      // Floating Sky Relics: staggered dreamy star-sand islands suspended by whisper-thin vertical silk threads!
      const prog = (rel + 5.8) / 17.5;
      const hoverFloat = Math.sin(t * 0.8 + stepIdx * 1.17) * H * 0.008;
      const sWave = Math.sin(stepIdx * 0.62) * W * 0.22 * clamp(scale, 0.34, 1.05);
      const cx = W * 0.50 + sWave + (stepIdx % 2 === 0 ? -1 : 1) * W * 0.03;
      const y = lerp(H * 0.92, H * 0.20, Math.pow(clamp(prog, -0.25, 1.3), 0.91)) + hoverFloat + breathY;
      const width = W * 0.29 * clamp(scale, 0.26, 1.16);
      const height = H * 0.064 * clamp(scale, 0.28, 1.14);
      return {
        cx,
        y,
        width,
        height,
        angle: Math.cos(stepIdx * 0.62) * 0.03,
        scale,
        alpha: baseAlpha,
        zOrder: -rel,
        silkThread: 0.78,
      };
    }

    case "helix": {
      // Pure 2D Graphic Helix Ribbon winding smoothly around central luminous sky-axis!
      const prog = (rel + 5.8) / 18.0;
      const theta = stepIdx * 0.48 + t * 0.08;
      const orbitX = Math.sin(theta);
      const depthCos = Math.cos(theta);
      const radiusX = W * 0.22 * clamp(0.45 + 0.55 * (1 - horizonT * 0.55), 0.25, 1.0);
      const cx = W * 0.50 + orbitX * radiusX;
      const y = lerp(H * 0.93, H * 0.18, Math.pow(clamp(prog, -0.25, 1.3), 0.93)) + depthCos * H * 0.018 + breathY;
      const frontFactor = 0.5 + 0.5 * depthCos;
      const width = W * 0.27 * clamp(scale, 0.24, 1.14) * lerp(0.74, 1.06, frontFactor);
      const height = H * 0.062 * clamp(scale, 0.28, 1.14) * lerp(0.78, 1.04, frontFactor);
      return {
        cx,
        y,
        width,
        height,
        angle: -depthCos * 0.025 * Math.sign(orbitX || 1),
        scale: scale * lerp(0.78, 1.04, frontFactor),
        alpha: baseAlpha * lerp(0.28, 1.0, frontFactor),
        zOrder: depthCos * 10 - rel * 0.1,
        silkThread: 0.18,
      };
    }
  }
}

export function blendStepRect2D(a: StepRect2D, b: StepRect2D, u: number): StepRect2D {
  const t = smootherstep(u);
  return {
    cx: lerp(a.cx, b.cx, t),
    y: lerp(a.y, b.y, t),
    width: lerp(a.width, b.width, t),
    height: lerp(a.height, b.height, t),
    angle: lerp(a.angle, b.angle, t),
    scale: lerp(a.scale, b.scale, t),
    alpha: lerp(a.alpha, b.alpha, t),
    zOrder: lerp(a.zOrder, b.zOrder, t),
    silkThread: lerp(a.silkThread, b.silkThread, t),
  };
}

export function getApertureAnchor2D(form: AscensionFormId): { x: number; y: number } {
  switch (form) {
    case "sanctum":
      return { x: 0.74, y: 0.19 };
    case "colonnade":
      return { x: 0.50, y: 0.20 };
    case "cloister":
      return { x: 0.50, y: 0.18 };
    case "relics":
      return { x: 0.52, y: 0.18 };
    case "helix":
      return { x: 0.50, y: 0.17 };
  }
}

/** Form-aware Foreground Hero Inscription anchor strictly in open negative space away from the stairway! */
export function getForegroundSafeAnchor2D(
  layout: InvocationLayoutId,
  side: -1 | 0 | 1,
  form: AscensionFormId,
): { nx: number; ny: number; maxW: number; maxH: number } {
  const isDiagonal = form === "sanctum";
  switch (layout) {
    case "pillar":
      return {
        nx: isDiagonal ? 0.19 : side < 0 ? 0.17 : 0.83,
        ny: 0.43,
        maxW: 0.24,
        maxH: 0.58,
      };
    case "scatter":
      return {
        nx: isDiagonal ? 0.35 : 0.50 + side * 0.04,
        ny: isDiagonal ? 0.31 : 0.27,
        maxW: 0.62,
        maxH: 0.34,
      };
    case "scurve":
      return {
        nx: isDiagonal ? 0.36 : 0.50,
        ny: isDiagonal ? 0.29 : 0.25,
        maxW: 0.64,
        maxH: 0.30,
      };
    case "seal":
      return {
        nx: isDiagonal ? 0.33 : 0.50 + side * 0.06,
        ny: isDiagonal ? 0.31 : 0.27,
        maxW: 0.60,
        maxH: 0.34,
      };
    case "orbit":
      return {
        nx: isDiagonal ? 0.36 : 0.50,
        ny: isDiagonal ? 0.30 : 0.26,
        maxW: 0.62,
        maxH: 0.32,
      };
    case "split":
      return {
        nx: 0.50,
        ny: 0.30,
        maxW: 0.84,
        maxH: 0.32,
      };
  }
}

export function getBackdropGlyphAnchors2D(
  form: AscensionFormId,
): Array<{ nx: number; ny: number; scale: number }> {
  switch (form) {
    case "sanctum":
      return [
        { nx: 0.20, ny: 0.34, scale: 0.56 },
        { nx: 0.84, ny: 0.64, scale: 0.48 },
      ];
    case "colonnade":
      return [
        { nx: 0.15, ny: 0.36, scale: 0.52 },
        { nx: 0.85, ny: 0.48, scale: 0.48 },
      ];
    case "cloister":
      return [
        { nx: 0.15, ny: 0.30, scale: 0.50 },
        { nx: 0.85, ny: 0.56, scale: 0.48 },
      ];
    case "relics":
      return [
        { nx: 0.16, ny: 0.30, scale: 0.52 },
        { nx: 0.84, ny: 0.56, scale: 0.46 },
      ];
    case "helix":
      return [
        { nx: 0.16, ny: 0.32, scale: 0.52 },
        { nx: 0.84, ny: 0.54, scale: 0.48 },
      ];
  }
}
