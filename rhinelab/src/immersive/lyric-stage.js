import * as PIXI from 'pixi.js';

// ============================================================================
// CineType 2.0 — Liquid Kinetic Cinema Lyric Stage (PixiJS 8.22 WebGL)
// - Analytic C2 Steadicam with Arrival Sweep, Exact Analytic Velocity Banking,
//   and Continuous Dolly Drift (zero first-word freeze, always alive & flowing)
// - Sculptural Illuminated Typography: silk-gradient lit glyphs, razor-sharp
//   hollow-stroke shock-echoes, chromatic prism convergence flash, monumental
//   deep-parallax hero watermarks, luminous rim-lit pills & ad-lib glass tags
// - Living Vocal Sustain Wave: per-grapheme luminance crest & buoyant micro-lift
//   synchronized to exact vocal timing across every word's full duration
// - 6 Anti-Essay 2D Spatial Choreographies + 6 Upgraded Stage Graphic Motifs
// - 4 Cinema Cross-Transitions + Volumetric Aurora Spotlights & Stardust Depth
// - 100% deterministic pure function of external time `t`
// ============================================================================

const SHOT_GRAMMARS = [
  'staircase-drop',
  'drumbeat-tower',
  'bento-cluster',
  'call-response-duel',
  'diagonal-climb',
  'constellation-orbit',
  'vertical-pillar',
];

const HORIZONTAL_GRAMMARS = [
  'staircase-drop',
  'drumbeat-tower',
  'bento-cluster',
  'call-response-duel',
  'diagonal-climb',
  'constellation-orbit',
];

const GRAPHIC_MOTIFS = [
  'vinyl-orbit',
  'equalizer-ribbon',
  'kinetic-marquee',
  'prism-shards',
  'pulse-ripples',
  'editorial-grid',
];

const CJK_RE = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/u;
const STICKY_PUNCT_RE = /^[，。！？、；：》」』）】…—,.!?;:)\]}"'’”]+$/u;
const WHITESPACE_RE = /^\s+$/u;

const graphemeSegmenter = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  : null;

const wordSegmenter = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter(undefined, { granularity: 'word' })
  : null;

// --- Deterministic Math, Curves & Color Harmonics ---------------------------

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp01(v) {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function softClamp(v, limit) {
  if (limit <= 0.001) return 0;
  return limit * Math.tanh(v / limit);
}

function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function createRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cubicCoord(p1, p2, u) {
  const inv = 1 - u;
  return 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u;
}

function cubicBezier(x1, y1, x2, y2, x) {
  const target = clamp01(x);
  if (target === 0 || target === 1) return target;
  let lo = 0;
  let hi = 1;
  let u = target;
  for (let i = 0; i < 12; i += 1) {
    const cx = cubicCoord(x1, x2, u);
    if (cx < target) lo = u;
    else hi = u;
    u = (lo + hi) * 0.5;
  }
  return cubicCoord(y1, y2, u);
}

function easeVelvetOut(u) {
  return cubicBezier(0.16, 1, 0.3, 1, u);
}

function easeCinemaOut(u) {
  return cubicBezier(0.22, 1, 0.36, 1, u);
}

function easeBackOut(u, overshoot = 1.65) {
  const t = clamp01(u) - 1;
  const c1 = overshoot;
  const c3 = c1 + 1;
  return 1 + c3 * t * t * t + c1 * t * t;
}

function easeSmoothInOut(u) {
  const t = clamp01(u);
  return t * t * (3 - 2 * t);
}

function easeOutCubic(u) {
  const t = 1 - clamp01(u);
  return 1 - t * t * t;
}

function easeOutQuart(u) {
  const t = 1 - clamp01(u);
  return 1 - t * t * t * t;
}

// Critically-damped impulse: smooth peak at tau, silky exponential decay
function evalDampedKick(dt, tau = 0.07) {
  if (dt <= 0 || dt > tau * 10) return 0;
  const r = dt / tau;
  return r * Math.exp(1 - r);
}

function median(values) {
  if (values.length === 0) return 0.5;
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) * 0.5 : sorted[mid];
}

function parseColorNum(cssColor, fallback = 0xffffff) {
  try {
    return PIXI.Color.shared.setValue(cssColor).toNumber();
  } catch {
    return fallback;
  }
}

function mixHex(c1, c2, ratio) {
  const t = clamp01(ratio);
  const r1 = (c1 >> 16) & 255;
  const g1 = (c1 >> 8) & 255;
  const b1 = c1 & 255;
  const r2 = (c2 >> 16) & 255;
  const g2 = (c2 >> 8) & 255;
  const b2 = c2 & 255;
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const b = Math.round(b1 + (b2 - b1) * t);
  return (r << 16) | (g << 8) | b;
}

function hexToRgbaCss(hex, alpha) {
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const b = hex & 255;
  return `rgba(${r},${g},${b},${clamp01(alpha).toFixed(3)})`;
}

// --- Grapheme & Word Alignment (fullText is sole source) --------------------

function splitGraphemes(text) {
  if (!text) return [];
  if (graphemeSegmenter) {
    const out = [];
    for (const part of graphemeSegmenter.segment(text)) {
      out.push(part.segment);
    }
    return out;
  }
  return Array.from(text);
}

function buildLineGraphemeTimeline(line) {
  const fullText = typeof line.fullText === 'string' ? line.fullText : '';
  const chars = splitGraphemes(fullText);
  const count = chars.length;
  const lineStart = Number.isFinite(line.startTime) ? line.startTime : 0;
  const lineEnd = Number.isFinite(line.endTime) && line.endTime >= lineStart ? line.endTime : lineStart + 0.5;
  const lineDur = Math.max(0.05, lineEnd - lineStart);
  if (count === 0) return [];

  const words = Array.isArray(line.words)
    ? line.words.filter((w) => w && typeof w.text === 'string' && w.text.length > 0)
    : [];

  if (words.length === 0) {
    return chars.map((ch, idx) => ({
      char: ch,
      startTime: lineStart + (lineDur * idx) / count,
      endTime: lineStart + (lineDur * (idx + 1)) / count,
    }));
  }

  const timings = new Array(count).fill(null);
  let cursor = 0;

  for (let wi = 0; wi < words.length; wi += 1) {
    const w = words[wi];
    const wStart = Number.isFinite(w.startTime) ? w.startTime : lineStart;
    const wEnd = Number.isFinite(w.endTime) && w.endTime >= wStart ? w.endTime : wStart + 0.05;
    const wChars = splitGraphemes(w.text).filter((c) => !WHITESPACE_RE.test(c));
    if (wChars.length === 0) continue;

    while (cursor < count && WHITESPACE_RE.test(chars[cursor])) cursor += 1;

    const matched = [];
    let probe = cursor;
    for (let ci = 0; ci < wChars.length && probe < count; ci += 1) {
      const target = wChars[ci].toLowerCase();
      let found = -1;
      const limit = Math.min(count, probe + 6);
      for (let k = probe; k < limit; k += 1) {
        if (chars[k].toLowerCase() === target) {
          found = k;
          break;
        }
      }
      if (found !== -1) {
        matched.push(found);
        probe = found + 1;
      }
    }

    if (matched.length > 0) {
      const span = Math.max(0.02, wEnd - wStart);
      for (let m = 0; m < matched.length; m += 1) {
        const gi = matched[m];
        timings[gi] = {
          char: chars[gi],
          startTime: wStart + (span * m) / matched.length,
          endTime: wStart + (span * (m + 1)) / matched.length,
        };
      }
      cursor = matched[matched.length - 1] + 1;
    }
  }

  let lastValid = -1;
  for (let i = 0; i < count; i += 1) {
    if (timings[i] !== null) {
      if (lastValid < i - 1) {
        const gapStart = lastValid >= 0 ? timings[lastValid].endTime : lineStart;
        const gapEnd = timings[i].startTime;
        const gapCount = i - lastValid - 1;
        const gapSpan = Math.max(0.01, gapEnd - gapStart);
        for (let k = lastValid + 1; k < i; k += 1) {
          const f0 = (k - lastValid - 1) / gapCount;
          const f1 = (k - lastValid) / gapCount;
          timings[k] = {
            char: chars[k],
            startTime: gapStart + gapSpan * f0,
            endTime: Math.max(gapStart + gapSpan * f0 + 0.01, gapStart + gapSpan * f1),
          };
        }
      }
      lastValid = i;
    }
  }

  if (lastValid < count - 1) {
    const tailStart = lastValid >= 0 ? timings[lastValid].endTime : lineStart;
    const tailEnd = Math.max(tailStart + 0.02, lineEnd);
    const tailCount = count - 1 - lastValid;
    for (let k = lastValid + 1; k < count; k += 1) {
      const f0 = (k - lastValid - 1) / tailCount;
      const f1 = (k - lastValid) / tailCount;
      timings[k] = {
        char: chars[k],
        startTime: tailStart + (tailEnd - tailStart) * f0,
        endTime: Math.max(tailStart + (tailEnd - tailStart) * f0 + 0.01, tailStart + (tailEnd - tailStart) * f1),
      };
    }
  }

  return timings;
}

function buildLineSegments(line) {
  const fullText = typeof line.fullText === 'string' ? line.fullText : '';
  if (!fullText.trim()) return [];
  const timeline = buildLineGraphemeTimeline(line);

  const gRanges = [];
  let offset = 0;
  for (let i = 0; i < timeline.length; i += 1) {
    const len = timeline[i].char.length;
    gRanges.push({ start: offset, end: offset + len });
    offset += len;
  }

  const rawParts = [];
  if (wordSegmenter) {
    for (const seg of wordSegmenter.segment(fullText)) {
      rawParts.push({
        text: seg.segment,
        startOffset: seg.index,
        endOffset: seg.index + seg.segment.length,
        isWordLike: Boolean(seg.isWordLike),
      });
    }
  } else {
    for (const m of fullText.matchAll(/\S+|\s+/gu)) {
      rawParts.push({
        text: m[0],
        startOffset: m.index,
        endOffset: m.index + m[0].length,
        isWordLike: !WHITESPACE_RE.test(m[0]),
      });
    }
  }

  const merged = [];
  for (let i = 0; i < rawParts.length; i += 1) {
    const p = rawParts[i];
    const prev = merged.length > 0 ? merged[merged.length - 1] : null;
    const next = i + 1 < rawParts.length ? rawParts[i + 1] : null;
    const isJoiner = p.text === "'" || p.text === '’' || p.text === '-';

    if (prev && isJoiner && prev.isWordLike && next && next.isWordLike) {
      prev.text += p.text + next.text;
      prev.endOffset = next.endOffset;
      i += 1;
      continue;
    }

    if (prev && !p.isWordLike && !WHITESPACE_RE.test(p.text) && STICKY_PUNCT_RE.test(p.text)) {
      prev.text += p.text;
      prev.endOffset = p.endOffset;
      continue;
    }

    if (!p.isWordLike && /^[(\[（《「『【"'‘“]+$/u.test(p.text) && next && next.isWordLike) {
      merged.push({
        text: p.text + next.text,
        startOffset: p.startOffset,
        endOffset: next.endOffset,
        isWordLike: true,
      });
      i += 1;
      continue;
    }

    merged.push({ ...p });
  }

  let inParen = false;
  const segments = [];
  for (let i = 0; i < merged.length; i += 1) {
    const part = merged[i];
    if (WHITESPACE_RE.test(part.text)) continue;
    if (part.text.startsWith('(') || part.text.startsWith('（')) inParen = true;
    const isAdLib = inParen;
    if (part.text.endsWith(')') || part.text.endsWith('）')) inParen = false;

    const graphemes = [];
    for (let g = 0; g < gRanges.length; g += 1) {
      if (gRanges[g].end > part.startOffset && gRanges[g].start < part.endOffset) {
        graphemes.push(timeline[g]);
      }
    }
    if (graphemes.length === 0) continue;
    segments.push({
      text: part.text,
      startTime: graphemes[0].startTime,
      endTime: graphemes[graphemes.length - 1].endTime,
      graphemes,
      isWordLike: part.isWordLike,
      isAdLib,
      endsClause: /[,;!?，。！？；：)]$/u.test(part.text),
    });
  }

  if (segments.length > 10 && CJK_RE.test(fullText)) {
    const grouped = [];
    let acc = null;
    for (let i = 0; i < segments.length; i += 1) {
      const s = segments[i];
      if (!acc) {
        acc = { ...s, graphemes: s.graphemes.slice() };
      } else if (acc.graphemes.length + s.graphemes.length <= 4 && !acc.endsClause) {
        acc.text += s.text;
        acc.endTime = Math.max(acc.endTime, s.endTime);
        acc.graphemes.push(...s.graphemes);
        acc.endsClause = s.endsClause;
      } else {
        grouped.push(acc);
        acc = { ...s, graphemes: s.graphemes.slice() };
      }
    }
    if (acc) grouped.push(acc);
    return grouped;
  }

  return segments;
}

// --- Deterministic Program, Roles & Rotating Playful Motifs -----------------

function scoreWordImportance(seg) {
  if (seg.isAdLib) return -50;
  const clean = seg.text.replace(/[^\p{L}\p{N}]/gu, '');
  const len = clean.length;
  const dur = Math.max(0, seg.endTime - seg.startTime);
  const stopWords = /^(the|and|for|that|this|with|you|are|all|but|not|can|was|his|her|its|off|out|too)$/i;
  const stopPenalty = stopWords.test(clean) ? -32 : 0;
  return Math.min(len, 10) * 14 + Math.min(2.4, dur) * 26 + (len >= 5 ? 18 : 0) + stopPenalty;
}

function assignLineRoles(segments) {
  if (segments.length === 0) return [];
  let heroIdx = 0;
  let best = -Infinity;
  for (let i = 0; i < segments.length; i += 1) {
    const sc = scoreWordImportance(segments[i]);
    if (sc > best) {
      best = sc;
      heroIdx = i;
    }
  }

  let semiIdx = -1;
  if (segments.length >= 4) {
    let bestSemi = -Infinity;
    for (let i = 0; i < segments.length; i += 1) {
      if (Math.abs(i - heroIdx) < 2) continue;
      if (segments[i].graphemes.length < 2 || segments[i].isAdLib) continue;
      const sc = scoreWordImportance(segments[i]);
      if (sc > bestSemi && sc >= best * 0.42) {
        bestSemi = sc;
        semiIdx = i;
      }
    }
  }

  return segments.map((s, idx) => (
    s.isAdLib ? 'adlib' : idx === heroIdx ? 'hero' : idx === semiIdx ? 'semi-hero' : 'support'
  ));
}

function compileProgram(rawLines) {
  const validLines = (Array.isArray(rawLines) ? rawLines : [])
    .filter((l) => l && typeof l.fullText === 'string' && l.fullText.trim().length > 0 && Number.isFinite(l.startTime))
    .map((line, idx) => ({
      sourceIndex: idx,
      startTime: line.startTime,
      endTime: Number.isFinite(line.endTime) && line.endTime > line.startTime ? line.endTime : line.startTime + 2.4,
      fullText: line.fullText,
      words: line.words,
      isWordSynced: Boolean(line.isWordSynced ?? (Array.isArray(line.words) && line.words.length > 0)),
    }))
    .sort((a, b) => a.startTime - b.startTime);

  if (validLines.length === 0) {
    return { seed: 0, firstStart: Infinity, lastEnd: -Infinity, shots: [] };
  }

  const compiledLines = validLines.map((line, i) => ({
    sourceIndex: i,
    line,
    segments: buildLineSegments(line),
  }));

  const gaps = [];
  for (let i = 1; i < compiledLines.length; i += 1) {
    const g = compiledLines[i].line.startTime - compiledLines[i - 1].line.endTime;
    if (g > 0) gaps.push(g);
  }
  const gapThreshold = clamp(median(gaps) * 2.3, 1.3, 3.4);
  const songSeed = hashSeed(compiledLines.map((l) => `${l.line.startTime.toFixed(2)}:${l.line.fullText}`).join('|'));

  const groups = [];
  let cur = [];
  let curStart = 0;
  let curWords = 0;

  for (let i = 0; i < compiledLines.length; i += 1) {
    const cl = compiledLines[i];
    const prev = i > 0 ? compiledLines[i - 1] : null;
    const gap = prev ? cl.line.startTime - prev.line.endTime : 0;
    const wc = cl.segments.length;
    const isLong = cl.line.fullText.length >= 44 || wc >= 10;
    const isShortPunch = cl.line.fullText.length <= 24 && wc <= 5;

    const shouldSplit =
      cur.length === 0 ||
      !cl.line.isWordSynced ||
      (cur.length > 0 && !cur[0].line.isWordSynced) ||
      gap >= gapThreshold ||
      isLong ||
      cur[0].line.fullText.length >= 44 ||
      (isShortPunch && cur.length >= 1 && cur[0].line.fullText.length > 30) ||
      cur.length >= 2 ||
      curWords + wc > 16 ||
      cl.line.endTime - curStart > 6.2;

    if (shouldSplit) {
      if (cur.length > 0) groups.push(cur);
      cur = [cl];
      curStart = cl.line.startTime;
      curWords = wc;
    } else {
      cur.push(cl);
      curWords += wc;
    }
  }
  if (cur.length > 0) groups.push(cur);

  // Pre-count normalized line texts across the song so repeated chorus/hook lines automatically escalate flair!
  const lineRepeatCounts = new Map();
  for (let i = 0; i < compiledLines.length; i += 1) {
    const k = compiledLines[i].line.fullText.trim().toLowerCase();
    if (k.length >= 4) {
      lineRepeatCounts.set(k, (lineRepeatCounts.get(k) || 0) + 1);
    }
  }

  let prevGrammar = null;
  let prevMotif = null;

  const shots = groups.map((linesInShot, idx) => {
    const totalChars = linesInShot.reduce((s, l) => s + l.line.fullText.length, 0);
    const totalWords = linesInShot.reduce((s, l) => s + l.segments.length, 0);
    const hasCommaOrCallResp = linesInShot.length === 2 || linesInShot.some((l) => /[,;!?，。！？(（]/.test(l.line.fullText));
    const shotSeed = hashSeed(`${songSeed}:shot:${idx}:${linesInShot[0].line.fullText}`);

    // Tastefully intersperse a single 90-deg vertical Hero accent word inside horizontal compositions (~1 in 4 shots)
    const wantVerticalAccent = prevGrammar !== 'vertical-pillar' && idx >= 1 && (idx % 4 === 2) && totalWords >= 4 && totalWords <= 14;

    let grammar;
    if (wantVerticalAccent) {
      grammar = 'vertical-pillar';
    } else {
      let candidates;
      if (linesInShot.length === 1 && totalWords <= 6) {
        candidates = ['drumbeat-tower', 'bento-cluster', 'diagonal-climb', 'constellation-orbit'];
      } else if (hasCommaOrCallResp && totalWords >= 6) {
        candidates = ['call-response-duel', 'bento-cluster', 'constellation-orbit', 'staircase-drop'];
      } else if (totalChars >= 42) {
        candidates = ['staircase-drop', 'diagonal-climb', 'constellation-orbit', 'call-response-duel'];
      } else {
        candidates = HORIZONTAL_GRAMMARS;
      }
      const cStart = shotSeed % candidates.length;
      grammar = candidates[cStart];
      if (grammar === prevGrammar) {
        grammar = candidates[(cStart + 1) % candidates.length];
      }
    }
    prevGrammar = grammar;

    const motifStart = (shotSeed >>> 5) % GRAPHIC_MOTIFS.length;
    let motif = GRAPHIC_MOTIFS[motifStart];
    if (motif === prevMotif) {
      motif = GRAPHIC_MOTIFS[(motifStart + 1) % GRAPHIC_MOTIFS.length];
    }
    prevMotif = motif;

    const CONTINUOUS_GAP_MAX = 4.8;
    const startTime = linesInShot[0].line.startTime;
    const contentEndTime = linesInShot[linesInShot.length - 1].line.endTime;
    const nextShotStart = idx + 1 < groups.length ? groups[idx + 1][0].line.startTime : contentEndTime;
    const gapAfter = nextShotStart - contentEndTime;
    const interludeTail = Math.min(1.45, Math.max(0.35, gapAfter - 0.14));
    const endTime = idx + 1 < groups.length
      ? (gapAfter <= CONTINUOUS_GAP_MAX ? nextShotStart : contentEndTime + interludeTail)
      : contentEndTime + 1.25;

    // Continuous Long-Hold Theatrical Stage score (0 = normal cadence, 1 = short-text long-sustain)
    const shotDur = Math.max(0.2, endTime - startTime);
    const secPerWord = shotDur / Math.max(1, totalWords);
    const durScore = clamp01((shotDur - 2.3) / 2.2);
    const sparseScore = Math.max(
      clamp01((5 - totalWords) / 3),
      clamp01((secPerWord - 0.72) / 0.85),
    );
    const holdIntensity = clamp01(durScore * sparseScore);

    // 3-Tier Rhythm-Gated Theatrical Flair Strength (Lv.1 Verse ~0.46, Lv.2 Chorus/Hook ~0.66, Lv.3 Long-Hold ~0.92+)
    const isRepeatedHook = linesInShot.some((l) => (lineRepeatCounts.get(l.line.fullText.trim().toLowerCase()) || 0) >= 2);
    const hasImpactPunct = linesInShot.some((l) => /[!?！？—-]/.test(l.line.fullText));
    const isChorusOrHook = isRepeatedHook || hasImpactPunct || totalWords <= 4 || secPerWord >= 0.45;
    const baseFlair = isChorusOrHook ? 0.64 : 0.46;
    const flairStrength = clamp(Math.max(baseFlair + holdIntensity * 0.36, holdIntensity), 0.40, 1.0);

    const isWordSynced = linesInShot.some((l) => Boolean(l.line.isWordSynced));

    return {
      index: idx,
      id: `shot-${idx}`,
      seed: shotSeed,
      grammar,
      motif,
      totalWords,
      isWordSynced,
      holdIntensity,
      flairStrength,
      startTime,
      contentEndTime,
      endTime,
      hasNextCut: idx + 1 < groups.length && gapAfter <= CONTINUOUS_GAP_MAX,
      hasPrevCut: idx > 0 && (startTime - groups[idx - 1][groups[idx - 1].length - 1].line.endTime) <= CONTINUOUS_GAP_MAX,
      lines: linesInShot,
    };
  });

  return {
    seed: songSeed,
    firstStart: compiledLines[0].line.startTime,
    lastEnd: shots[shots.length - 1].endTime,
    shots,
  };
}

// --- Pre-Baked Cinema Optical & Volumetric Textures (Created Once) ----------

function createAnamorphicFlareTexture() {
  const w = 512;
  const h = 84;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Smooth horizontal falloff hitting zero well before boundaries (zero hard-edge clip!)
  const hGrad = ctx.createLinearGradient(0, h * 0.5, w, h * 0.5);
  hGrad.addColorStop(0, 'rgba(255,255,255,0)');
  hGrad.addColorStop(0.12, 'rgba(255,255,255,0.03)');
  hGrad.addColorStop(0.28, 'rgba(255,255,255,0.20)');
  hGrad.addColorStop(0.44, 'rgba(255,255,255,0.68)');
  hGrad.addColorStop(0.5, 'rgba(255,255,255,1)');
  hGrad.addColorStop(0.56, 'rgba(255,255,255,0.68)');
  hGrad.addColorStop(0.72, 'rgba(255,255,255,0.20)');
  hGrad.addColorStop(0.88, 'rgba(255,255,255,0.03)');
  hGrad.addColorStop(1, 'rgba(255,255,255,0)');

  const vGrad = ctx.createLinearGradient(0, 0, 0, h);
  vGrad.addColorStop(0, 'rgba(255,255,255,0)');
  vGrad.addColorStop(0.28, 'rgba(255,255,255,0.16)');
  vGrad.addColorStop(0.45, 'rgba(255,255,255,0.72)');
  vGrad.addColorStop(0.5, 'rgba(255,255,255,1)');
  vGrad.addColorStop(0.55, 'rgba(255,255,255,0.72)');
  vGrad.addColorStop(0.72, 'rgba(255,255,255,0.16)');
  vGrad.addColorStop(1, 'rgba(255,255,255,0)');

  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, w, h);

  ctx.globalCompositeOperation = 'lighter';
  const coreGrad = ctx.createLinearGradient(w * 0.16, h * 0.5, w * 0.84, h * 0.5);
  coreGrad.addColorStop(0, 'rgba(255,255,255,0)');
  coreGrad.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  coreGrad.addColorStop(0.5, 'rgba(255,255,255,0.95)');
  coreGrad.addColorStop(0.65, 'rgba(255,255,255,0.35)');
  coreGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = coreGrad;
  ctx.fillRect(w * 0.16, h * 0.5 - 1.6, w * 0.68, 3.2);

  return new PIXI.Texture({ source: new PIXI.CanvasSource({ resource: canvas, resolution: 1, antialias: true }) });
}

function createAuroraOrbTexture() {
  const sz = 256;
  const canvas = document.createElement('canvas');
  canvas.width = sz;
  canvas.height = sz;
  const ctx = canvas.getContext('2d');
  const cx = sz * 0.5;
  const grad = ctx.createRadialGradient(cx, cx, 4, cx, cx, cx - 2);
  grad.addColorStop(0, 'rgba(255,255,255,0.92)');
  grad.addColorStop(0.24, 'rgba(255,255,255,0.52)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.16)');
  grad.addColorStop(0.82, 'rgba(255,255,255,0.03)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, sz, sz);
  return new PIXI.Texture({ source: new PIXI.CanvasSource({ resource: canvas, resolution: 1, antialias: true }) });
}

function createBokehOrbTexture() {
  const sz = 64;
  const canvas = document.createElement('canvas');
  canvas.width = sz;
  canvas.height = sz;
  const ctx = canvas.getContext('2d');
  const cx = sz * 0.5;
  const grad = ctx.createRadialGradient(cx, cx, 1, cx, cx, cx - 3);
  grad.addColorStop(0, 'rgba(255,255,255,0.95)');
  grad.addColorStop(0.42, 'rgba(255,255,255,0.48)');
  grad.addColorStop(0.76, 'rgba(255,255,255,0.22)');
  grad.addColorStop(0.90, 'rgba(255,255,255,0.06)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, sz, sz);
  return new PIXI.Texture({ source: new PIXI.CanvasSource({ resource: canvas, resolution: 1, antialias: true }) });
}

function createMoteTexture() {
  const sz = 64;
  const canvas = document.createElement('canvas');
  canvas.width = sz;
  canvas.height = sz;
  const ctx = canvas.getContext('2d');
  const cx = sz * 0.5;
  const grad = ctx.createRadialGradient(cx, cx, 1, cx, cx, cx - 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.28, 'rgba(255,255,255,0.94)');
  grad.addColorStop(0.55, 'rgba(255,255,255,0.42)');
  grad.addColorStop(0.82, 'rgba(255,255,255,0.10)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, sz, sz);
  return new PIXI.Texture({ source: new PIXI.CanvasSource({ resource: canvas, resolution: 1, antialias: true }) });
}

function createStreakTexture() {
  const w = 128;
  const h = 16;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, h * 0.5, w, h * 0.5);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.32, 'rgba(255,255,255,0.38)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.96)');
  grad.addColorStop(0.68, 'rgba(255,255,255,0.38)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, h * 0.5 - 1.5, w, 3);
  return new PIXI.Texture({ source: new PIXI.CanvasSource({ resource: canvas, resolution: 1, antialias: true }) });
}

function createStarSparkTexture() {
  const sz = 64;
  const canvas = document.createElement('canvas');
  canvas.width = sz;
  canvas.height = sz;
  const ctx = canvas.getContext('2d');
  const cx = sz * 0.5;
  // Soft center bloom
  const glow = ctx.createRadialGradient(cx, cx, 1, cx, cx, cx * 0.55);
  glow.addColorStop(0, 'rgba(255,255,255,0.85)');
  glow.addColorStop(0.45, 'rgba(255,255,255,0.22)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, sz, sz);
  // Crisp 4-point diamond star
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(cx, 2);
  ctx.quadraticCurveTo(cx, cx, sz - 2, cx);
  ctx.quadraticCurveTo(cx, cx, cx, sz - 2);
  ctx.quadraticCurveTo(cx, cx, 2, cx);
  ctx.quadraticCurveTo(cx, cx, cx, 2);
  ctx.closePath();
  ctx.fill();
  return new PIXI.Texture({ source: new PIXI.CanvasSource({ resource: canvas, resolution: 1, antialias: true }) });
}

function createRingTexture() {
  const sz = 180;
  const canvas = document.createElement('canvas');
  canvas.width = sz;
  canvas.height = sz;
  const ctx = canvas.getContext('2d');
  const cx = sz * 0.5;
  const r = cx - 10;
  // Subtle halo ring + razor-crisp core ring
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 6.5;
  ctx.beginPath();
  ctx.arc(cx, cx, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.arc(cx, cx, r, 0, Math.PI * 2);
  ctx.stroke();
  return new PIXI.Texture({ source: new PIXI.CanvasSource({ resource: canvas, resolution: 1, antialias: true }) });
}

function createSpotlightBeamTexture() {
  const w = 240;
  const h = 680;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const data = img.data;
  const cx = w * 0.5;

  for (let y = 0; y < h; y += 1) {
    const vy = y / (h - 1);
    // Volumetric theater cone anchored at top lamp nozzle (anchor = 0.5, 0.04) widening smoothly down to stage floor
    const halfWidth = w * (0.085 + vy * 0.405);
    const topFade = easeSmoothInOut(clamp01(vy / 0.055));
    const botFade = easeSmoothInOut(clamp01((1 - vy) / 0.22));
    const axialFalloff = 1 - vy * 0.34;
    const vEnv = topFade * botFade * axialFalloff;
    for (let x = 0; x < w; x += 1) {
      const dx = Math.abs(x - cx) / halfWidth;
      if (dx >= 1) continue;
      const hCore = Math.cos(dx * Math.PI * 0.5);
      const nozzleBoost = vy < 0.14 ? (1 - vy / 0.14) * 0.25 * Math.pow(hCore, 3) : 0;
      const val = (Math.pow(hCore, 1.9) + nozzleBoost) * vEnv;
      const idx = (y * w + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = Math.round(clamp(val * 255, 0, 255));
    }
  }
  ctx.putImageData(img, 0, 0);
  return new PIXI.Texture({ source: new PIXI.CanvasSource({ resource: canvas, resolution: 1, antialias: true }) });
}

function createOpaqueBackdropTexture(width, height, themeColors) {
  const bw = Math.max(16, Math.round(width * 0.5));
  const bh = Math.max(16, Math.round(height * 0.5));
  const canvas = document.createElement('canvas');
  canvas.width = bw;
  canvas.height = bh;
  const ctx = canvas.getContext('2d');

  // Deep midnight cinema stage with subtle rich radial vignette
  const centerTone = mixHex(0x110e18, themeColors.accent, 0.14);
  const midTone = mixHex(0x090811, themeColors.accent, 0.05);

  const grad = ctx.createRadialGradient(bw * 0.5, bh * 0.45, bw * 0.04, bw * 0.5, bh * 0.5, bw * 0.80);
  grad.addColorStop(0, hexToRgbaCss(centerTone, 1));
  grad.addColorStop(0.48, hexToRgbaCss(midTone, 1));
  grad.addColorStop(1, 'rgb(4,4,8)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, bw, bh);

  // Subtle deterministic cinema film grain (eliminates gradient banding)
  const img = ctx.getImageData(0, 0, bw, bh);
  const data = img.data;
  let s = (bw * 73856093 ^ bh * 19349663 ^ themeColors.accent) >>> 0;
  for (let i = 0; i < data.length; i += 4) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const n = ((s >>> 24) / 255 - 0.5) * 8;
    data[i] = clamp(data[i] + n, 0, 255);
    data[i + 1] = clamp(data[i + 1] + n, 0, 255);
    data[i + 2] = clamp(data[i + 2] + n, 0, 255);
  }
  ctx.putImageData(img, 0, 0);

  return new PIXI.Texture({ source: new PIXI.CanvasSource({ resource: canvas, resolution: 1, antialias: true }) });
}

// --- Reference-Counted LRU Glyph Texture Cache (Solid / Lit / Outline / Glow)

function createGlyphCache(getFontFamily, getDpr) {
  const MAX_TEXTURES = 420;
  const entries = new Map();
  const measureCache = new Map();
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = 4;
  measureCanvas.height = 4;
  const measureCtx = measureCanvas.getContext('2d');

  function fontSpec(weight, size, italic) {
    return `${italic ? 'italic ' : ''}${weight} ${size}px ${getFontFamily()}`;
  }

  function measure(text, weight, size, italic = false) {
    const key = `${italic ? 'I' : 'N'}|${weight}|${Math.round(size * 2)}|${text}`;
    const hit = measureCache.get(key);
    if (hit !== undefined) return hit;
    measureCtx.font = fontSpec(weight, size, italic);
    const w = Math.max(size * 0.18, measureCtx.measureText(text).width);
    if (measureCache.size > 14000) measureCache.clear();
    measureCache.set(key, w);
    return w;
  }

  function evictUnreferenced() {
    if (entries.size < MAX_TEXTURES) return;
    for (const [k, entry] of entries) {
      if (entries.size < MAX_TEXTURES) break;
      if (entry.refs <= 0) {
        entries.delete(k);
        entry.texture.destroy(true);
      }
    }
  }

  // style: 'solid' | 'lit' | 'outline' | 'glow' (true 2-pass Gaussian conformal glyph bloom, zero BlurFilter rect clipping!)
  function acquireTexture(char, weight, rawSize, italic = false, style = 'solid') {
    const isGlow = style === 'glow';
    const bucketSize = isGlow
      ? clamp(Math.round(rawSize / 8) * 8, 16, 168)
      : clamp(Math.round(rawSize / 4) * 4, 16, 176);
    const dpr = clamp(getDpr(), 1, 2);
    const bakeRes = isGlow ? 0.5 : dpr;
    const key = `${style}|${italic ? 'I' : 'N'}|${weight}|${bucketSize}|${bakeRes.toFixed(2)}|${char}`;
    const cached = entries.get(key);
    if (cached) {
      entries.delete(key);
      entries.set(key, cached);
      cached.refs += 1;
      return { key, texture: cached.texture, scaleFactor: (rawSize / bucketSize) / bakeRes };
    }

    evictUnreferenced();

    const glowR = isGlow ? clamp(bucketSize * 0.24, 6, 26) : 0;
    const pad = isGlow
      ? Math.ceil(glowR * 2.5 + bucketSize * 0.22) + 8
      : Math.ceil(bucketSize * 0.26) + 5;
    measureCtx.font = fontSpec(weight, bucketSize, italic);
    const textW = Math.max(bucketSize * 0.24, measureCtx.measureText(char).width);
    const cssW = Math.ceil(textW + pad * 2);
    const cssH = Math.ceil(bucketSize * 1.42 + pad * 2);

    const canvas = document.createElement('canvas');
    const pxW = Math.max(2, Math.round(cssW * bakeRes));
    const pxH = Math.max(2, Math.round(cssH * bakeRes));
    canvas.width = pxW;
    canvas.height = pxH;
    const ctx = canvas.getContext('2d');
    ctx.scale(bakeRes, bakeRes);
    ctx.font = fontSpec(weight, bucketSize, italic);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const cx = (pxW / bakeRes) * 0.5;
    const cy = (pxH / bakeRes) * 0.52;

    if (style === 'outline') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = clamp(bucketSize * 0.025, 1.25, 3.2);
      ctx.lineJoin = 'round';
      ctx.strokeText(char, cx, cy);
    } else if (style === 'glow') {
      // Silky 2-pass true Gaussian optical halo conforming strictly to letter contours (zero rectangular bounds!)
      ctx.filter = `blur(${(glowR * 0.95).toFixed(1)}px)`;
      ctx.fillStyle = 'rgba(255,255,255,0.62)';
      ctx.fillText(char, cx, cy);
      ctx.filter = `blur(${(glowR * 0.36).toFixed(1)}px)`;
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.fillText(char, cx, cy);
      ctx.filter = 'none';
    } else if (style === 'lit') {
      // Sculptural top-lit silk gradient baked in pure neutral luminance (tints cleanly!)
      const g = ctx.createLinearGradient(0, cy - bucketSize * 0.52, 0, cy + bucketSize * 0.54);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.42, '#f9f8f5');
      g.addColorStop(0.76, '#dad6cf');
      g.addColorStop(1, '#c3beb5');
      ctx.fillStyle = g;
      ctx.fillText(char, cx, cy);
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.fillText(char, cx, cy);
    }

    // Pass resolution: 1 to CanvasSource and fold 1/bakeRes into scaleFactor.
    // Avoids PixiJS 8 CanvasSource.resizeCanvas() wiping the canvas on IEEE-754 (px / res) * res !== px!
    const texture = new PIXI.Texture({
      source: new PIXI.CanvasSource({ resource: canvas, resolution: 1, antialias: true }),
    });
    entries.set(key, { texture, refs: 1 });
    return { key, texture, scaleFactor: (rawSize / bucketSize) / bakeRes };
  }

  function releaseKeys(keys) {
    for (let i = 0; i < keys.length; i += 1) {
      const entry = entries.get(keys[i]);
      if (entry && entry.refs > 0) entry.refs -= 1;
    }
    evictUnreferenced();
  }

  function clearAll() {
    for (const entry of entries.values()) {
      entry.texture.destroy(true);
    }
    entries.clear();
    measureCache.clear();
  }

  function getTextureSource(key) {
    return entries.get(key)?.texture?.source ?? null;
  }

  return { measure, acquireTexture, releaseKeys, clearAll, getTextureSource };
}

// --- Analytic 3rd-Order Critically-Damped Steadicam (Position + Exact Velocity) ---
// Closed-form step response S3(u) = 1 - (1 + u + 0.5*u^2) * exp(-u)
// Exact analytic derivative  S3'(u) = 0.5 * u^2 * exp(-u)
// Position, velocity, and acceleration are all C2-continuous everywhere!

function evalS3PosAndVel(omega, dt) {
  if (dt <= 0) return { f: 0, df: 0 };
  const u = omega * dt;
  if (u >= 16) return { f: 1, df: 0 };
  const e = Math.exp(-u);
  const f = 1 - (1 + u + 0.5 * u * u) * e;
  const df = 0.5 * omega * u * u * e;
  return { f, df };
}

function evalAnalyticCamera(plan, t) {
  let x = plan.x0;
  let y = plan.y0;
  let z = plan.z0;
  let vx = 0;
  let vy = 0;
  let vz = 0;
  const steps = plan.steps;
  for (let i = 0; i < steps.length; i += 1) {
    const st = steps[i];
    const dt = t - st.triggerTime;
    if (dt <= 0) continue;
    const { f, df } = evalS3PosAndVel(st.omega, dt);
    x += st.dx * f;
    y += st.dy * f;
    z += st.dz * f;
    vx += st.dx * df;
    vy += st.dy * df;
    vz += st.dz * df;
  }

  // Continuous cinema dolly-in & Steadicam flow drift so the frame NEVER freezes
  const elapsed = Math.max(0, t - plan.startTime);
  const dollyCurve = 1 - Math.exp(-elapsed * 0.58);
  let driftZoom = 1 + plan.dollyGain * dollyCurve + Math.sin(elapsed * 1.05 + plan.phase) * 0.010;
  let driftX = Math.sin(elapsed * 0.72 + plan.phase) * plan.driftAmpX + plan.flowDirX * dollyCurve * plan.flowSpanX;
  let driftY = Math.cos(elapsed * 0.56 + plan.phase * 1.3) * plan.driftAmpY + plan.flowDirY * dollyCurve * plan.flowSpanY;

  const expDecay = Math.exp(-elapsed * 0.58) * 0.58;
  vx += Math.cos(elapsed * 0.72 + plan.phase) * plan.driftAmpX * 0.72 + plan.flowDirX * expDecay * plan.flowSpanX;
  vy += -Math.sin(elapsed * 0.56 + plan.phase * 1.3) * plan.driftAmpY * 0.56 + plan.flowDirY * expDecay * plan.flowSpanY;

  // Three-Act Non-Saturating Long-Hold Cinema Camera Arc (keeps 3-8s sparse shots continuously evolving!)
  if (plan.holdIntensity > 0.01 && plan.duration > 0.2) {
    const hi = plan.holdIntensity;
    const invDur = 1 / plan.duration;
    const u = clamp01(elapsed * invDur);
    const arcP = easeSmoothInOut(u);
    const dArcDu = 6 * u * (1 - u);
    const holdZoom = 1 + hi * plan.holdZoomSign * ((arcP - 0.5) * 0.22);
    driftZoom *= holdZoom;

    const craneX = Math.sin(u * Math.PI * 1.25 + plan.phase * 0.2) * plan.holdArcX * hi;
    const craneY = Math.sin(u * Math.PI * 2.0) * plan.holdArcY * hi;
    driftX += craneX;
    driftY += craneY;

    vx += Math.cos(u * Math.PI * 1.25 + plan.phase * 0.2) * (Math.PI * 1.25 * invDur) * plan.holdArcX * hi;
    vy += Math.cos(u * Math.PI * 2.0) * (Math.PI * 2.0 * invDur) * plan.holdArcY * hi;
    vz += hi * plan.holdZoomSign * 0.22 * dArcDu * invDur;
  }

  return {
    x: x + driftX,
    y: y + driftY,
    z: z * driftZoom,
    vx,
    vy,
    vz,
  };
}

// --- 6 Non-Essay 2D Spatial Choreographies (Anti-Word-Processor Layouts) ----

function splitIntoPhraseChunks(wordBoxes, maxPerChunk, splitBeforeHero) {
  const chunks = [];
  let cur = [];
  for (let i = 0; i < wordBoxes.length; i += 1) {
    const b = wordBoxes[i];
    const prev = cur.length > 0 ? cur[cur.length - 1] : null;
    const lineChanged = prev && prev.lineIdx !== b.lineIdx;
    const prevEndedClause = prev && prev.seg.endsClause;
    const heroBreak = splitBeforeHero && cur.length > 0 && (b.isHero || prev.isHero);
    const adLibBreak = prev && prev.isAdLib !== b.isAdLib;
    const capReached = cur.length >= maxPerChunk;

    if (cur.length > 0 && (lineChanged || prevEndedClause || heroBreak || adLibBreak || capReached)) {
      chunks.push(cur);
      cur = [b];
    } else {
      cur.push(b);
    }
  }
  if (cur.length > 0) chunks.push(cur);
  return chunks;
}

function measureChunkMetrics(items, gapX, vertical = false) {
  let w = 0;
  let h = 0;
  for (let i = 0; i < items.length; i += 1) {
    w += items[i].width + (i > 0 ? gapX : 0);
    if (items[i].height > h) h = items[i].height;
  }
  return {
    items,
    width: w,
    height: h,
    effW: vertical ? h : w,
    effH: vertical ? w : h,
    vertical,
    cx: 0,
    cy: 0,
    lineIdx: items[0].lineIdx,
    hasHero: items.some((x) => x.isHero),
  };
}

function resolveChunkCollisions(chunks, padX, padY) {
  for (let iter = 0; iter < 14; iter += 1) {
    let moved = false;
    for (let i = 0; i < chunks.length; i += 1) {
      for (let j = i + 1; j < chunks.length; j += 1) {
        const a = chunks[i];
        const b = chunks[j];
        const dx = b.cx - a.cx;
        const dy = b.cy - a.cy;
        const needX = (a.effW + b.effW) * 0.5 + padX;
        const needY = (a.effH + b.effH) * 0.5 + padY;
        const penX = needX - Math.abs(dx);
        const penY = needY - Math.abs(dy);
        if (penX > 0 && penY > 0) {
          moved = true;
          if (penY <= penX) {
            const sign = dy >= 0 ? 1 : -1;
            const shift = penY * 0.52;
            a.cy -= sign * shift;
            b.cy += sign * shift;
          } else {
            const sign = dx >= 0 ? 1 : -1;
            const shift = penX * 0.52;
            a.cx -= sign * shift;
            b.cx += sign * shift;
          }
        }
      }
    }
    if (!moved) break;
  }
}

function layoutHorizontalShot(shot, safeW, safeH, glyphCache) {
  const compactMode = safeW < 460 || safeH < 240;
  const grammar = compactMode ? 'drumbeat-tower' : shot.grammar;

  const allWords = [];
  for (let li = 0; li < shot.lines.length; li += 1) {
    const segs = shot.lines[li].segments;
    const roles = assignLineRoles(segs);
    for (let si = 0; si < segs.length; si += 1) {
      allWords.push({
        lineIdx: li,
        localIdx: si,
        seg: segs[si],
        role: roles[si],
        isHero: roles[si] === 'hero',
        isSemiHero: roles[si] === 'semi-hero',
        isAdLib: roles[si] === 'adlib',
      });
    }
  }
  if (allWords.length === 0) {
    return { rows: [], bounds: { minX: 0, maxX: 0, minY: 0, maxY: 0 }, grammar, guideData: null, compactMode };
  }

  const totalWords = allWords.length;
  const baseFont = clamp(
    Math.min(safeW / Math.max(9.2, totalWords * 1.05), safeH * 0.128),
    compactMode ? 15 : 23,
    compactMode ? 30 : 50,
  );

  let pillAssigned = false;

  const wordBoxes = allWords.map((w, idx) => {
    const isFirstWord = idx === 0;
    let scale = 1.0;
    if (compactMode) {
      scale = w.isHero ? 1.44 : w.isSemiHero ? 1.16 : w.isAdLib ? 0.85 : 1.0;
    } else if (w.isAdLib) {
      scale = 0.86;
    } else if (grammar === 'bento-cluster' || grammar === 'constellation-orbit') {
      scale = w.isHero ? 3.05 : w.isSemiHero ? 1.50 : 1.06;
    } else if (grammar === 'drumbeat-tower') {
      scale = w.isHero ? 2.95 : w.isSemiHero ? 1.55 : 1.08;
    } else if (grammar === 'vertical-pillar') {
      scale = w.isHero ? 2.12 : w.isSemiHero ? 1.48 : 1.06;
    } else {
      scale = w.isHero ? 2.68 : w.isSemiHero ? 1.48 : 1.06;
    }

    const canBracket = !compactMode && !pillAssigned && (
      (w.isSemiHero && w.seg.graphemes.length >= 2 && w.seg.graphemes.length <= 9 && (shot.seed % 2 === 0)) ||
      (w.isHero && w.seg.graphemes.length <= 6 && grammar !== 'constellation-orbit' && (shot.seed % 3 === 1))
    );
    const isPill = Boolean(canBracket);
    if (isPill) pillAssigned = true;

    const italic = w.isAdLib;
    const weight = w.isHero ? 900 : (w.isSemiHero || isPill) ? 800 : 600;
    const fontSize = baseFont * scale;
    const letterTight = w.isHero ? 0.95 : 1.0;
    const textWidth = w.seg.graphemes.reduce(
      (sum, g) => sum + Math.max(fontSize * 0.22, glyphCache.measure(g.char, weight, fontSize, italic) * letterTight),
      0,
    );
    const pillPadX = isPill ? clamp(fontSize * 0.22, 8, 18) : (w.isAdLib ? clamp(fontSize * 0.16, 5, 11) : 0);
    const width = Math.max(fontSize * 0.55, textWidth) + pillPadX * 2;
    const height = fontSize * (isPill ? 1.18 : 1.14);

    // 5 crisp, cohesive kinetic reveal styles (editorial brackets replace bulky capsules!)
    let revealKind = 'kinetic-glide';
    if (w.isAdLib) {
      revealKind = 'adlib-float';
    } else if (w.isHero) {
      revealKind = 'cinema-slam';
    } else if (w.isSemiHero || isPill) {
      revealKind = ((shot.seed + idx) % 2 === 0) ? 'ribbon-curtain' : 'card-unfold';
    } else if (!isFirstWord && w.seg.graphemes.length <= 4 && ((shot.seed + idx) % 3 === 0)) {
      revealKind = 'card-unfold';
    } else if (w.seg.graphemes.length <= 4 && /[!?,]/.test(w.seg.text)) {
      revealKind = 'elastic-pop';
    }

    return {
      idx,
      isFirstWord,
      ...w,
      isPill,
      pillPadX,
      italic,
      revealKind,
      weight,
      fontSize,
      width,
      height,
      x: 0,
      y: 0,
      angle: 0,
      rowIdx: 0,
    };
  });

  const snap = wordBoxes.map((b) => ({ fontSize: b.fontSize, width: b.width, height: b.height, pillPadX: b.pillPadX }));
  const usableW = safeW * 0.86;
  const usableH = safeH * 0.82;
  const dirSign = (shot.seed % 2 === 0) ? 1 : -1;

  function applyGlobalScale(gs) {
    for (let i = 0; i < wordBoxes.length; i += 1) {
      wordBoxes[i].fontSize = snap[i].fontSize * gs;
      wordBoxes[i].width = snap[i].width * gs;
      wordBoxes[i].height = snap[i].height * gs;
      wordBoxes[i].pillPadX = snap[i].pillPadX * gs;
    }
  }

  function choreographChunks(gs) {
    const gapX = clamp(baseFont * gs * 0.40, 9, 30);
    const padX = clamp(baseFont * gs * 0.55, 14, 38);
    const padY = clamp(baseFont * gs * 0.45, 14, 34);

    let rawChunks;
    let chunks;
    let guideData = null;

    if (compactMode) {
      rawChunks = splitIntoPhraseChunks(wordBoxes, 5, false);
      chunks = rawChunks.map((items) => measureChunkMetrics(items, gapX));
      let y = 0;
      for (let i = 0; i < chunks.length; i += 1) {
        chunks[i].cx = 0;
        chunks[i].cy = y + chunks[i].height * 0.5;
        y += chunks[i].height + padY * 0.7;
      }
    } else if (grammar === 'staircase-drop') {
      rawChunks = splitIntoPhraseChunks(wordBoxes, 3, true);
      chunks = rawChunks.map((items) => measureChunkMetrics(items, gapX));
      let curX = -usableW * 0.24 * dirSign;
      let curY = 0;
      let stepDir = dirSign;
      for (let i = 0; i < chunks.length; i += 1) {
        const ch = chunks[i];
        if (i === 0) {
          ch.cx = curX;
          ch.cy = curY;
        } else {
          const prev = chunks[i - 1];
          const candX = prev.cx + stepDir * (prev.width * 0.34 + ch.width * 0.28 + padX * 0.6);
          if (Math.abs(candX) + ch.width * 0.5 > usableW * 0.48 || (i >= 3 && i % 3 === 0)) {
            stepDir = -stepDir;
          }
          ch.cx = prev.cx + stepDir * (prev.width * 0.28 + ch.width * 0.24 + padX * 0.5);
          ch.cy = prev.cy + (prev.height + ch.height) * 0.5 + padY * 0.85;
        }
      }
      resolveChunkCollisions(chunks, padX * 0.8, padY * 0.75);
      guideData = {
        kind: 'staircase',
        points: chunks.map((c) => ({ x: c.cx, y: c.cy })),
      };
    } else if (grammar === 'drumbeat-tower') {
      rawChunks = splitIntoPhraseChunks(wordBoxes, 2, true);
      chunks = rawChunks.map((items) => measureChunkMetrics(items, gapX));
      let y = 0;
      for (let i = 0; i < chunks.length; i += 1) {
        const ch = chunks[i];
        const sway = (i % 2 === 0 ? -1 : 1) * dirSign * Math.min(safeW * 0.06, ch.hasHero ? 0 : 42 * gs);
        ch.cx = sway;
        ch.cy = y + ch.height * 0.5;
        y += ch.height + padY * 0.85;
      }
      resolveChunkCollisions(chunks, padX * 0.7, padY * 0.75);
      guideData = { kind: 'tower' };
    } else if (grammar === 'bento-cluster') {
      rawChunks = splitIntoPhraseChunks(wordBoxes, 3, true);
      chunks = rawChunks.map((items) => measureChunkMetrics(items, gapX));
      const heroChunkIdx = Math.max(0, chunks.findIndex((c) => c.hasHero));
      const heroCh = chunks[heroChunkIdx];
      const before = chunks.slice(0, heroChunkIdx);
      const after = chunks.slice(heroChunkIdx + 1);

      const heroSide = dirSign;
      heroCh.cx = heroSide * (heroCh.width * 0.22 + padX);
      heroCh.cy = 0;

      if (before.length > 0) {
        let stackH = 0;
        let maxBW = 0;
        for (let i = 0; i < before.length; i += 1) {
          stackH += before[i].height + (i > 0 ? padY * 0.7 : 0);
          if (before[i].width > maxBW) maxBW = before[i].width;
        }
        const colX = heroCh.cx - heroSide * (heroCh.width * 0.5 + maxBW * 0.5 + padX * 1.15);
        let y = -stackH * 0.5;
        for (let i = 0; i < before.length; i += 1) {
          before[i].cx = colX + heroSide * ((maxBW - before[i].width) * 0.5);
          before[i].cy = y + before[i].height * 0.5;
          y += before[i].height + padY * 0.7;
        }
      }

      if (after.length > 0) {
        let curY = heroCh.cy + heroCh.height * 0.5 + padY * 0.95;
        for (let i = 0; i < after.length; i += 1) {
          const ch = after[i];
          const sideOffset = (i % 2 === 0 ? 1 : -0.6) * heroSide * (ch.width * 0.14);
          ch.cx = heroCh.cx - heroSide * (heroCh.width * 0.12) + sideOffset;
          ch.cy = curY + ch.height * 0.5;
          curY += ch.height + padY * 0.72;
        }
      }

      resolveChunkCollisions(chunks, padX, padY * 0.85);
      const divX = heroCh.cx - heroSide * (heroCh.width * 0.5 + padX * 0.55);
      guideData = { kind: 'bento', dividerX: divX };
    } else if (grammar === 'call-response-duel') {
      rawChunks = splitIntoPhraseChunks(wordBoxes, 3, false);
      chunks = rawChunks.map((items) => measureChunkMetrics(items, gapX));

      let splitIdx = chunks.findIndex((c) => c.lineIdx > 0);
      if (splitIdx <= 0) splitIdx = Math.max(1, Math.ceil(chunks.length * 0.5));

      const leftWing = chunks.slice(0, splitIdx);
      const rightWing = chunks.slice(splitIdx);
      const spineGap = Math.max(36, padX * 1.35);

      let ly = 0;
      for (let i = 0; i < leftWing.length; i += 1) {
        const ch = leftWing[i];
        ch.cx = -(spineGap * 0.5 + ch.width * 0.5);
        ch.cy = ly + ch.height * 0.5;
        ly += ch.height + padY * 0.8;
      }
      let ry = Math.min(ly * 0.35, 58 * gs);
      for (let i = 0; i < rightWing.length; i += 1) {
        const ch = rightWing[i];
        ch.cx = spineGap * 0.5 + ch.width * 0.5;
        ch.cy = ry + ch.height * 0.5;
        ry += ch.height + padY * 0.8;
      }
      resolveChunkCollisions(chunks, padX * 0.9, padY * 0.8);
      guideData = { kind: 'duel', spineX: 0 };
    } else if (grammar === 'diagonal-climb') {
      rawChunks = splitIntoPhraseChunks(wordBoxes, 3, true);
      chunks = rawChunks.map((items) => measureChunkMetrics(items, gapX));
      const count = chunks.length;
      const climbUp = dirSign > 0;
      const totalSpanX = Math.min(usableW * 0.68, count * 175 * gs);
      const totalSpanY = Math.min(usableH * 0.64, count * 90 * gs);

      for (let i = 0; i < count; i += 1) {
        const frac = count <= 1 ? 0 : (i / (count - 1) - 0.5);
        chunks[i].cx = frac * totalSpanX;
        chunks[i].cy = (climbUp ? -frac : frac) * totalSpanY;
      }
      resolveChunkCollisions(chunks, padX, padY * 0.85);
      guideData = {
        kind: 'diagonal',
        x0: chunks[0].cx,
        y0: chunks[0].cy,
        x1: chunks[chunks.length - 1].cx,
        y1: chunks[chunks.length - 1].cy,
      };
    } else if (grammar === 'vertical-pillar') {
      // 7. Vertical Architectural Pillar: Hero stands towering at -90deg while flanking phrases stack horizontally!
      rawChunks = splitIntoPhraseChunks(wordBoxes, 3, true);
      const heroIdx = Math.max(0, rawChunks.findIndex((items) => items.some((x) => x.isHero)));
      chunks = rawChunks.map((items, ci) => measureChunkMetrics(items, gapX, ci === heroIdx));
      const heroCh = chunks[heroIdx];
      const before = chunks.slice(0, heroIdx);
      const after = chunks.slice(heroIdx + 1);
      const heroSide = dirSign; // +1 vertical monolith on right, -1 on left

      heroCh.cx = heroSide * (heroCh.effW * 0.36 + padX * 0.9);
      heroCh.cy = 0;

      // Stack horizontal `before` chunks cleanly on the opposite side facing the vertical Hero spine
      if (before.length > 0) {
        let stackH = 0;
        let maxBW = 0;
        for (let i = 0; i < before.length; i += 1) {
          stackH += before[i].effH + (i > 0 ? padY * 0.72 : 0);
          if (before[i].effW > maxBW) maxBW = before[i].effW;
        }
        const colX = heroCh.cx - heroSide * (heroCh.effW * 0.5 + maxBW * 0.5 + padX * 1.35);
        let y = -stackH * 0.5;
        for (let i = 0; i < before.length; i += 1) {
          before[i].cx = colX + heroSide * ((maxBW - before[i].effW) * 0.5);
          before[i].cy = y + before[i].effH * 0.5;
          y += before[i].effH + padY * 0.72;
        }
      }

      // Place horizontal `after` chunks crisply on the far side of the vertical pillar (or below if same side)
      if (after.length > 0) {
        let stackH = 0;
        let maxAW = 0;
        for (let i = 0; i < after.length; i += 1) {
          stackH += after[i].effH + (i > 0 ? padY * 0.72 : 0);
          if (after[i].effW > maxAW) maxAW = after[i].effW;
        }
        const colX = heroCh.cx + heroSide * (heroCh.effW * 0.5 + maxAW * 0.5 + padX * 1.25);
        let y = -stackH * 0.42;
        for (let i = 0; i < after.length; i += 1) {
          after[i].cx = colX - heroSide * ((maxAW - after[i].effW) * 0.5);
          after[i].cy = y + after[i].effH * 0.5;
          y += after[i].effH + padY * 0.72;
        }
      }

      resolveChunkCollisions(chunks, padX * 0.9, padY * 0.85);
      const spineX = heroCh.cx - heroSide * (heroCh.effW * 0.5 + padX * 0.58);
      guideData = {
        kind: 'vertical-pillar',
        spineX,
        topY: heroCh.cy - heroCh.effH * 0.52,
        botY: heroCh.cy + heroCh.effH * 0.52,
      };
    } else {
      rawChunks = splitIntoPhraseChunks(wordBoxes, 3, true);
      chunks = rawChunks.map((items) => measureChunkMetrics(items, gapX));
      const heroChunkIdx = Math.max(0, chunks.findIndex((c) => c.hasHero));
      const heroCh = chunks[heroChunkIdx];
      heroCh.cx = 0;
      heroCh.cy = 0;

      const satellites = chunks.filter((_, i) => i !== heroChunkIdx);
      const orbitSlots = dirSign > 0
        ? [
          { sx: -0.92, sy: -1.02 },
          { sx:  0.92, sy: -0.94 },
          { sx:  0.96, sy:  1.02 },
          { sx: -0.92, sy:  1.02 },
          { sx:  0.00, sy:  1.40 },
          { sx:  0.00, sy: -1.40 },
        ]
        : [
          { sx:  0.92, sy: -1.02 },
          { sx: -0.92, sy: -0.94 },
          { sx: -0.96, sy:  1.02 },
          { sx:  0.92, sy:  1.02 },
          { sx:  0.00, sy:  1.40 },
          { sx:  0.00, sy: -1.40 },
        ];

      for (let i = 0; i < satellites.length; i += 1) {
        const sat = satellites[i];
        const slot = orbitSlots[i % orbitSlots.length];
        const rx = heroCh.width * 0.5 + sat.width * 0.42 + padX * 1.1;
        const ry = heroCh.height * 0.5 + sat.height * 0.55 + padY * 1.12;
        sat.cx = slot.sx * rx * 0.72;
        sat.cy = slot.sy * ry * 0.84;
      }
      resolveChunkCollisions(chunks, padX, padY * 0.9);
      guideData = {
        kind: 'constellation',
        heroX: heroCh.cx,
        heroY: heroCh.cy,
        satellites: satellites.map((s) => ({ x: s.cx, y: s.cy })),
      };
    }

    const rows = [];
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (let ci = 0; ci < chunks.length; ci += 1) {
      const ch = chunks[ci];
      if (ch.vertical) {
        // Rotated +90deg clockwise: words read naturally top-to-bottom along vertical axis!
        const startY = ch.cy - ch.width * 0.5;
        let wy = startY;
        for (let wi = 0; wi < ch.items.length; wi += 1) {
          const b = ch.items[wi];
          b.rowIdx = ci;
          b.angle = Math.PI * 0.5;
          b.x = ch.cx;
          b.y = wy + b.width * 0.5;
          wy += b.width + gapX;

          minX = Math.min(minX, b.x - b.height * 0.5);
          maxX = Math.max(maxX, b.x + b.height * 0.5);
          minY = Math.min(minY, b.y - b.width * 0.5);
          maxY = Math.max(maxY, b.y + b.width * 0.5);
        }
        rows.push({
          items: ch.items,
          lineIdx: ch.lineIdx,
          vertical: true,
          width: ch.effW,
          height: ch.effH,
          minX: ch.cx - ch.effW * 0.5,
          maxX: ch.cx + ch.effW * 0.5,
          topY: ch.cy - ch.effH * 0.5,
          bottomY: ch.cy + ch.effH * 0.5,
          centerY: ch.cy,
        });
      } else {
        const topY = ch.cy - ch.height * 0.5;
        const bottomY = ch.cy + ch.height * 0.5;
        const baselineY = topY + ch.height * 0.84;
        const startX = ch.cx - ch.width * 0.5;

        let wx = startX;
        for (let wi = 0; wi < ch.items.length; wi += 1) {
          const b = ch.items[wi];
          b.rowIdx = ci;
          b.angle = 0;
          b.x = wx + b.width * 0.5;
          b.y = baselineY - b.height * 0.34;
          wx += b.width + gapX;

          minX = Math.min(minX, b.x - b.width * 0.5);
          maxX = Math.max(maxX, b.x + b.width * 0.5);
          minY = Math.min(minY, b.y - b.height * 0.5);
          maxY = Math.max(maxY, b.y + b.height * 0.5);
        }

        rows.push({
          items: ch.items,
          lineIdx: ch.lineIdx,
          vertical: false,
          width: ch.width,
          height: ch.height,
          minX: startX,
          maxX: startX + ch.width,
          topY,
          bottomY,
          centerY: ch.cy,
        });
      }
    }

    const cxShift = (minX + maxX) * 0.5;
    const cyShift = (minY + maxY) * 0.5;
    for (const b of wordBoxes) {
      b.x -= cxShift;
      b.y -= cyShift;
    }
    for (const r of rows) {
      r.minX -= cxShift;
      r.maxX -= cxShift;
      r.topY -= cyShift;
      r.bottomY -= cyShift;
      r.centerY -= cyShift;
    }
    if (guideData) {
      if (guideData.points) {
        guideData.points = guideData.points.map((p) => ({ x: p.x - cxShift, y: p.y - cyShift }));
      }
      if (typeof guideData.dividerX === 'number') guideData.dividerX -= cxShift;
      if (typeof guideData.spineX === 'number') guideData.spineX -= cxShift;
      if (typeof guideData.topY === 'number') {
        guideData.topY -= cyShift;
        guideData.botY -= cyShift;
      }
      if (guideData.columns) {
        guideData.columns = guideData.columns.map((c) => ({
          x: c.x - cxShift,
          topY: c.topY - cyShift,
          botY: c.botY - cyShift,
        }));
      }
      if (typeof guideData.x0 === 'number') {
        guideData.x0 -= cxShift;
        guideData.y0 -= cyShift;
        guideData.x1 -= cxShift;
        guideData.y1 -= cyShift;
      }
      if (typeof guideData.heroX === 'number') {
        guideData.heroX -= cxShift;
        guideData.heroY -= cyShift;
        guideData.satellites = guideData.satellites.map((p) => ({ x: p.x - cxShift, y: p.y - cyShift }));
      }
    }

    return {
      rows,
      guideData,
      bounds: {
        minX: minX - cxShift,
        maxX: maxX - cxShift,
        minY: minY - cyShift,
        maxY: maxY - cyShift,
      },
    };
  }

  let result = null;
  const scales = [1.0, 0.9, 0.82, 0.74, 0.66, 0.58, 0.5, 0.42, 0.34];
  let fitted = false;
  for (let si = 0; si < scales.length; si += 1) {
    const gs = scales[si];
    applyGlobalScale(gs);
    result = choreographChunks(gs);
    const bw = result.bounds.maxX - result.bounds.minX;
    const bh = result.bounds.maxY - result.bounds.minY;
    if (bw <= usableW + 1 && bh <= usableH + 1) {
      fitted = true;
      break;
    }
  }

  if (!fitted && result) {
    const bw = Math.max(1, result.bounds.maxX - result.bounds.minX);
    const bh = Math.max(1, result.bounds.maxY - result.bounds.minY);
    const em = Math.min(usableW / bw, usableH / bh) * 0.96;
    if (em < 1) {
      for (const b of wordBoxes) {
        b.x *= em;
        b.y *= em;
        b.fontSize *= em;
        b.width *= em;
        b.height *= em;
        b.pillPadX *= em;
      }
      for (const r of result.rows) {
        r.minX *= em;
        r.maxX *= em;
        r.topY *= em;
        r.bottomY *= em;
        r.centerY *= em;
        r.height *= em;
        r.width *= em;
      }
      if (result.guideData) {
        const gd = result.guideData;
        if (gd.points) gd.points = gd.points.map((p) => ({ x: p.x * em, y: p.y * em }));
        if (typeof gd.dividerX === 'number') gd.dividerX *= em;
        if (typeof gd.spineX === 'number') gd.spineX *= em;
        if (typeof gd.topY === 'number') { gd.topY *= em; gd.botY *= em; }
        if (gd.columns) {
          gd.columns = gd.columns.map((c) => ({ x: c.x * em, topY: c.topY * em, botY: c.botY * em }));
        }
        if (typeof gd.x0 === 'number') { gd.x0 *= em; gd.y0 *= em; gd.x1 *= em; gd.y1 *= em; }
        if (typeof gd.heroX === 'number') {
          gd.heroX *= em;
          gd.heroY *= em;
          gd.satellites = gd.satellites.map((p) => ({ x: p.x * em, y: p.y * em }));
        }
      }
      result.bounds.minX *= em;
      result.bounds.maxX *= em;
      result.bounds.minY *= em;
      result.bounds.maxY *= em;
    }
  }

  return {
    rows: result.rows,
    bounds: result.bounds,
    guideData: result.guideData,
    grammar,
    compactMode,
  };
}

// --- 6 Upgraded Stage Graphic Motifs + Monumental Hollow Hero Watermark -----

function resolveThemeSnapshot(raw) {
  const ink = raw.ink;
  const accent = raw.accent;
  const dim = raw.dim;
  const hasCustomWm = raw.watermark !== null ? 1 : 0;
  const hasCustomMotif = raw.motif !== null ? 1 : 0;
  return {
    ink,
    accent,
    dim,
    wmSolid: hasCustomWm ? raw.watermark : mixHex(accent, ink, 0.24),
    wmOutline: hasCustomWm ? raw.watermark : accent,
    motifResolved: hasCustomMotif ? raw.motif : accent,
    hasCustomWm,
    hasCustomMotif,
    lightMix: raw.lightSurface ? 1 : 0,
  };
}

function computeThemePalette(tc) {
  const lm = clamp01(typeof tc.lightMix === 'number' ? tc.lightMix : (tc.lightSurface ? 1 : 0));
  const hasCustomWm = typeof tc.hasCustomWm === 'number' ? tc.hasCustomWm : (tc.watermark !== null ? 1 : 0);
  const hasCustomMotif = typeof tc.hasCustomMotif === 'number' ? tc.hasCustomMotif : (tc.motif !== null ? 1 : 0);
  const motif = typeof tc.motifResolved === 'number' ? tc.motifResolved : (tc.motif !== null ? tc.motif : tc.accent);
  const wmSolid = typeof tc.wmSolid === 'number' ? tc.wmSolid : (tc.watermark !== null ? tc.watermark : mixHex(tc.accent, tc.ink, 0.24));
  const wmOutline = typeof tc.wmOutline === 'number' ? tc.wmOutline : (tc.watermark !== null ? tc.watermark : tc.accent);
  const accentSoft = mixHex(motif, tc.ink, 0.35);
  // Honor cover-derived motif & accent hues faithfully instead of hard-mixing neon cyan/blue!
  const prismCool = mixHex(mixHex(motif, tc.ink, 0.22), mixHex(motif, 0xffffff, 0.28), hasCustomMotif);
  const prismCyan = mixHex(mixHex(motif, tc.accent, 0.34), mixHex(motif, tc.ink, 0.36), lm);
  const prismRose = mixHex(mixHex(tc.accent, motif, 0.28), mixHex(tc.accent, tc.ink, 0.32), lm);
  const goldTint = mixHex(tc.accent, 0xfff3dc, 0.32);
  const cyanTint = mixHex(tc.accent, motif, 0.56);
  const roseTint = mixHex(tc.accent, mixHex(motif, 0xffffff, 0.22), 0.42);
  const accentLite = mixHex(tc.accent, 0xffffff, 0.25);
  const accentBright = mixHex(tc.accent, 0xffffff, 0.55);
  const accentHot = mixHex(tc.accent, 0xffffff, 0.62);
  const accentWarm = mixHex(tc.accent, 0xfff6ea, 0.34);
  const accentSoftGlow = mixHex(tc.accent, 0xffffff, 0.35);
  const accentInk = mixHex(tc.ink, tc.accent, 0.42);
  const haloHero = mixHex(mixHex(tc.accent, 0xffffff, 0.44), 0xf4eee4, lm);
  const haloSemi = mixHex(mixHex(tc.accent, 0xffffff, 0.28), 0xf4eee4, lm);
  const haloAdLib = mixHex(mixHex(tc.accent, 0xffffff, 0.34), 0xf4eee4, lm);
  const haloSupport = mixHex(mixHex(tc.ink, tc.accent, 0.30), 0xf4eee4, lm);
  const echoHero = mixHex(mixHex(tc.accent, 0xffffff, 0.35), tc.accent, lm);
  const gridTick = mixHex(tc.ink, motif, hasCustomMotif);
  const marqueeGlyph = mixHex(tc.ink, wmSolid, hasCustomWm);
  const peakColor = mixHex(0xffffff, 0x0a0d12, lm);
  const auroraWarm = mixHex(tc.accent, 0xffe2b8, 0.20);
  const auroraRose = mixHex(tc.accent, motif, 0.42);
  const auroraIndigo = mixHex(motif, wmSolid, 0.48);
  const bokehCool = mixHex(mixHex(motif, tc.ink, 0.18), mixHex(motif, 0xffffff, 0.28), hasCustomMotif);
  const veilWarm = mixHex(tc.accent, 0xfff4e0, 0.36);
  return {
    lm,
    hasCustomWm,
    ink: tc.ink,
    accent: tc.accent,
    dim: tc.dim,
    motif,
    wmSolid,
    wmOutline,
    accentSoft,
    prismCool,
    prismCyan,
    prismRose,
    goldTint,
    cyanTint,
    roseTint,
    accentLite,
    accentBright,
    accentHot,
    accentWarm,
    accentSoftGlow,
    accentInk,
    haloHero,
    haloSemi,
    haloAdLib,
    haloSupport,
    echoHero,
    gridTick,
    marqueeGlyph,
    peakColor,
    auroraWarm,
    auroraRose,
    auroraIndigo,
    bokehCool,
    veilWarm,
    useNormalBlend: lm > 0.5,
  };
}

function applyTintBindings(bindings, pal) {
  if (!bindings) return;
  for (let i = 0; i < bindings.length; i += 1) {
    const b = bindings[i];
    if (!b.obj || b.obj.destroyed) continue;
    if (b.role) {
      const col = pal[b.role];
      if (typeof col === 'number') b.obj.tint = col;
    }
    if (b.swapBlend) {
      b.obj.blendMode = pal.useNormalBlend ? 'normal' : 'add';
    }
  }
}

function buildShotGraphicMotif(shot, layout, safeW, safeH, themeColors, glyphCache, sharedTextures, acquiredKeys, tintBindings) {
  const container = new PIXI.Container();
  if (layout.compactMode) {
    return { container, update() {} };
  }

  const rng = createRng(shot.seed ^ 0x7f4a7c15);
  const motif = shot.motif;
  const pal = computeThemePalette(themeColors);
  const bindTint = (obj, role, swapBlend = false) => {
    if (role && typeof pal[role] === 'number') obj.tint = pal[role];
    if (swapBlend) obj.blendMode = pal.useNormalBlend ? 'normal' : 'add';
    if (tintBindings) tintBindings.push({ obj, role, swapBlend });
    return obj;
  };

  // ==========================================================================
  // 4 Calm Architectural Backdrop Typography Templates (All Have Words · Zero Chaos!)
  //   - Template 0 ('velvet-silhouette'): Giant Soft Solid Velvet Emboss Silhouette (zero stroke lines!)
  //   - Template 1 ('corner-monogram'): Locked Opposite-Corner 210px Initial Monogram + Keyword Plate
  //   - Template 2 ('margin-hairline'): Single-Layer Hairline Outline in Opposite Horizontal Margin
  //   - Template 3 ('book-spine-vertical'): Side-Margin +90° Book-Spine Vertical Stamp
  // Strictly obeys the 3 Restraint Laws: zero chaotic motion, ultra-low contrast (alpha <= 8.5%),
  // single clean layer, and automatic negative-space placement opposite the foreground Hero word.
  // ==========================================================================
  const watermarkHolder = new PIXI.Container();
  container.addChild(watermarkHolder);

  let heroItem = null;
  for (let ri = 0; ri < layout.rows.length; ri += 1) {
    for (let wi = 0; wi < layout.rows[ri].items.length; wi += 1) {
      const it = layout.rows[ri].items[wi];
      if (it.isHero || !heroItem) heroItem = it;
    }
  }
  const heroX = heroItem ? heroItem.x : 0;
  const heroY = heroItem ? heroItem.y : 0;

  const heroSeg = heroItem?.seg || shot.lines[0]?.segments.reduce(
    (best, s) => (scoreWordImportance(s) > scoreWordImportance(best) ? s : best),
    shot.lines[0]?.segments[0],
  );
  const wmWord = (heroSeg?.text || '').replace(/[^\p{L}\p{N}]/gu, '').toUpperCase();
  const wmDriftDir = (shot.seed % 2 === 0) ? 1 : -1;
  const oppSignX = heroX > 18 ? -1 : heroX < -18 ? 1 : wmDriftDir;
  const oppSignY = heroY > 12 ? -1 : heroY < -12 ? 1 : -wmDriftDir;

  // Deterministic 4-template rotation (0, 1, 2, 3 — adjacent shots never share a template)
  //   Template 0 ('velvet-silhouette'): Giant Soft Solid Velvet Emboss Silhouette in opposite space
  //   Template 1 ('letterbox-horizon'): Top Solid + Bottom Outline Wide-Tracked Cinema Letterbox Borders (y = ±31% safeH)
  //   Template 2 ('margin-hairline'): Single-Layer Giant Hairline Outline in opposite horizontal space
  //   Template 3 ('book-spine-vertical'): Far Left/Right Book-Spine +90° Vertical Stamp
  const wmTemplate = shot.index % 4;
  const wmGlyphs = [];
  const wmSubGlyphs = [];
  let baseWmX = 0;
  let baseWmY = 0;
  let topBandCont = null;
  let botBandCont = null;

  if (wmWord.length >= 2 && wmWord.length <= 14) {
    const wmChars = splitGraphemes(wmWord);
    const n = wmChars.length;

    if (wmTemplate === 1) {
      // ----------------------------------------------------------------------
      // TEMPLATE 1: 'letterbox-horizon' (宽银幕上下天际线虚实对称画幅字)
      // - Top Horizon Band (y = -safeH * 0.31): Wide-tracked Soft Velvet Solid Silhouette
      // - Bottom Horizon Band (y = +safeH * 0.31): Wide-tracked Clean Hairline Outline
      // Sits strictly along the top & bottom letterbox margins, leaving center stage 100% open!
      // ----------------------------------------------------------------------
      topBandCont = new PIXI.Container();
      botBandCont = new PIXI.Container();
      const bandY = clamp(safeH * 0.31, 145, 215);
      topBandCont.position.set(0, -bandY);
      botBandCont.position.set(0, bandY);
      watermarkHolder.addChild(topBandCont, botBandCont);

      const bandSize = clamp(Math.min(safeW / Math.max(4.5, n * 0.88), safeH * 0.16), 44, 86);
      const bAdvs = wmChars.map((ch) => Math.max(bandSize * 0.38, glyphCache.measure(ch, 900, bandSize, false) * 1.36));
      const bTotalW = bAdvs.reduce((s, a) => s + a, 0);
      let bcx = -bTotalW * 0.5;

      for (let i = 0; i < n; i += 1) {
        const relX = bcx + bAdvs[i] * 0.5;
        const frac = n > 1 ? i / (n - 1) : 0.5;

        const topRes = glyphCache.acquireTexture(wmChars[i], 900, bandSize, false, 'solid');
        acquiredKeys.push(topRes.key);
        const topSp = new PIXI.Sprite(topRes.texture);
        topSp.anchor.set(0.5);
        topSp.scale.set(topRes.scaleFactor);
        bindTint(topSp, 'wmSolid');
        topSp.position.set(relX, 0);
        topBandCont.addChild(topSp);
        wmGlyphs.push({ sp: topSp, relX, scaleFactor: topRes.scaleFactor, frac });

        const botRes = glyphCache.acquireTexture(wmChars[i], 900, bandSize, false, 'outline');
        acquiredKeys.push(botRes.key);
        const botSp = new PIXI.Sprite(botRes.texture);
        botSp.anchor.set(0.5);
        botSp.scale.set(botRes.scaleFactor);
        bindTint(botSp, 'wmOutline');
        botSp.position.set(relX, 0);
        botBandCont.addChild(botSp);
        wmSubGlyphs.push({ sp: botSp, relX, scaleFactor: botRes.scaleFactor, frac });

        bcx += bAdvs[i];
      }
    } else {
      // Templates 0, 2, 3: Full keyword rendered as soft solid silhouette (0) or clean hairline outline (2, 3)
      const texStyle = wmTemplate === 0 ? 'solid' : 'outline';
      const sizeMul = wmTemplate === 3 ? 0.32 : (wmTemplate === 0 ? 0.44 : 0.38);
      const wmSize = clamp(Math.min(safeW / Math.max(3.3, n * 0.63), safeH * sizeMul), 68, 184);
      const advs = wmChars.map((ch) => Math.max(wmSize * 0.28, glyphCache.measure(ch, 900, wmSize, false) * 1.05));
      const totalW = advs.reduce((s, a) => s + a, 0);
      let cx = -totalW * 0.5;

      for (let i = 0; i < n; i += 1) {
        const res = glyphCache.acquireTexture(wmChars[i], 900, wmSize, false, texStyle);
        acquiredKeys.push(res.key);
        const sp = new PIXI.Sprite(res.texture);
        sp.anchor.set(0.5);
        sp.scale.set(res.scaleFactor);
        bindTint(sp, wmTemplate === 0 ? 'wmSolid' : 'wmOutline');
        const relX = cx + advs[i] * 0.5;
        sp.position.set(relX, 0);
        watermarkHolder.addChild(sp);
        wmGlyphs.push({
          sp,
          relX,
          scaleFactor: res.scaleFactor,
          frac: n > 1 ? i / (n - 1) : 0.5,
        });
        cx += advs[i];
      }

      if (wmTemplate === 0) {
        // TEMPLATE 0: 'velvet-silhouette' (巨幅丝绒压花实心暗纹 — zero outline strokes, tucked in opposite vertical space)
        baseWmX = oppSignX * safeW * 0.05;
        baseWmY = oppSignY * clamp(safeH * 0.17, 78, 128);
        watermarkHolder.rotation = 0;
      } else if (wmTemplate === 2) {
        // TEMPLATE 2: 'margin-hairline' (对侧留白带单层极细镂空巨字)
        baseWmX = 0;
        baseWmY = oppSignY * clamp(safeH * 0.21, 95, 152);
        watermarkHolder.rotation = 0;
      } else {
        // TEMPLATE 3: 'book-spine-vertical' (左右书脊边栏 +90° 竖排巨印 — strictly in far side margin!)
        baseWmX = oppSignX * clamp(safeW * 0.37, 275, 445);
        baseWmY = 0;
        watermarkHolder.rotation = Math.PI * 0.5;
      }
      watermarkHolder.position.set(baseWmX, baseWmY);
    }
  }

  function updateWatermark(elapsed, progress, audioLevel, kick) {
    if (wmGlyphs.length === 0) return;
    const hi = shot.holdIntensity || 0;
    const enter = easeCinemaOut(clamp01(progress / 0.28));

    const customWmMix = typeof themeColors.hasCustomWm === 'number'
      ? themeColors.hasCustomWm
      : (themeColors.watermark !== null ? 1 : 0);
    const wmBoost = 1 + customWmMix * 0.55;

    if (wmTemplate === 1 && topBandCont && botBandCont) {
      // Template 1 ('letterbox-horizon'): Top solid band & bottom outline band glide calmly along the frame borders
      const trackExpand = 1 + progress * 0.08;
      const slideX = wmDriftDir * (-16 + elapsed * 7.0);
      topBandCont.position.x = slideX;
      botBandCont.position.x = -slideX;
      const topAlpha = enter * (0.044 + hi * 0.012 + audioLevel * 0.014) * wmBoost;
      const botAlpha = enter * (0.064 + hi * 0.015 + audioLevel * 0.020 + kick * 0.014) * wmBoost;
      const topCap = 0.072 + customWmMix * (0.14 - 0.072);
      const botCap = 0.105 + customWmMix * (0.20 - 0.105);
      for (let i = 0; i < wmGlyphs.length; i += 1) {
        const tg = wmGlyphs[i];
        const bg = wmSubGlyphs[i];
        tg.sp.position.x = tg.relX * trackExpand;
        tg.sp.alpha = clamp(topAlpha, 0, topCap);
        bg.sp.position.x = bg.relX * trackExpand;
        bg.sp.alpha = clamp(botAlpha, 0, botCap);
      }
      return;
    }

    // Templates 0, 2, 3: Calm, poised drift (<= 8 px/s) + gentle +8% tracking settle
    const trackExpand = 1 + progress * (0.08 + hi * 0.05);
    if (wmTemplate === 3) {
      watermarkHolder.position.set(baseWmX, baseWmY + wmDriftDir * (-16 + elapsed * 7.5));
    } else {
      watermarkHolder.position.set(baseWmX + wmDriftDir * (-18 + elapsed * 8.0), baseWmY);
    }

    const sc = 0.96 + enter * 0.04 + progress * (0.035 + hi * 0.03);
    watermarkHolder.scale.set(sc);

    // Soft velvet silhouette (Template 0) sits at 4.5% emboss opacity; Hairline outlines (2, 3) sit at 6.8%
    const targetAlpha = (wmTemplate === 0
      ? enter * (0.044 + hi * 0.012 + audioLevel * 0.015)
      : enter * (0.066 + hi * 0.016 + audioLevel * 0.022 + kick * 0.015)) * wmBoost;
    const sheenPos = -0.20 + progress * 1.40;
    const cap = wmTemplate === 0
      ? (0.072 + customWmMix * (0.14 - 0.072))
      : (0.115 + customWmMix * (0.22 - 0.115));

    for (let i = 0; i < wmGlyphs.length; i += 1) {
      const g = wmGlyphs[i];
      g.sp.position.x = g.relX * trackExpand;
      const dist = g.frac - sheenPos;
      const sheen = Math.exp(-(dist * dist) / 0.11);
      g.sp.alpha = clamp(targetAlpha * (0.88 + sheen * 0.45), 0, cap);
    }
  }

  if (motif === 'vinyl-orbit') {
    const pivot = new PIXI.Container();
    const ox = (rng() > 0.5 ? 1 : -1) * safeW * 0.22;
    const oy = (rng() - 0.5) * safeH * 0.14;
    pivot.position.set(ox, oy);

    const outerR = Math.min(safeW, safeH) * (0.30 + rng() * 0.07);
    const midR = outerR * 0.78;
    const innerR = outerR * 0.56;

    const outerPivot = new PIXI.Container();
    const ringOuterA = new PIXI.Graphics();
    ringOuterA.arc(0, 0, outerR, 0.12, Math.PI * 0.92).stroke({ color: 0xffffff, width: 1.8, alpha: 0.44 });
    bindTint(ringOuterA, 'motif');
    const ringOuterB = new PIXI.Graphics();
    ringOuterB.arc(0, 0, outerR, Math.PI * 1.15, Math.PI * 1.88).stroke({ color: 0xffffff, width: 1.3, alpha: 0.30 });
    bindTint(ringOuterB, 'prismCool');

    const satX = Math.cos(0.12) * outerR;
    const satY = Math.sin(0.12) * outerR;
    const satGlow = new PIXI.Sprite(sharedTextures.bokeh);
    satGlow.anchor.set(0.5);
    satGlow.blendMode = 'add';
    bindTint(satGlow, 'motif');
    satGlow.width = 28;
    satGlow.height = 28;
    satGlow.position.set(satX, satY);

    const satCore = new PIXI.Sprite(sharedTextures.mote);
    satCore.anchor.set(0.5);
    bindTint(satCore, 'peakColor');
    satCore.width = 11;
    satCore.height = 11;
    satCore.alpha = 0.92;
    satCore.position.set(satX, satY);

    outerPivot.addChild(ringOuterA, ringOuterB, satGlow, satCore);

    const ringMid = new PIXI.Graphics();
    for (let i = 0; i < 8; i += 1) {
      const a0 = (i / 8) * Math.PI * 2;
      ringMid.arc(0, 0, midR, a0, a0 + 0.34).stroke({ color: 0xffffff, width: 1.1, alpha: 0.24 });
    }
    bindTint(ringMid, 'accentSoft');

    const ringInner = new PIXI.Graphics();
    ringInner.arc(0, 0, innerR, 0, Math.PI * 1.45).stroke({ color: 0xffffff, width: 1.4, alpha: 0.34 });
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2;
      const r0 = innerR - 4;
      const r1 = innerR + (i % 4 === 0 ? 8 : 3.5);
      ringInner.moveTo(Math.cos(a) * r0, Math.sin(a) * r0)
        .lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    }
    ringInner.stroke({ color: 0xffffff, width: 1.1, alpha: 0.32 });
    bindTint(ringInner, 'motif');

    pivot.addChild(outerPivot, ringMid, ringInner);
    container.addChild(pivot);

    return {
      container,
      update(elapsed, progress, audioLevel, audioPulse, kick) {
        updateWatermark(elapsed, progress, audioLevel, kick);
        const enter = easeVelvetOut(clamp01(progress / 0.22));
        outerPivot.rotation = elapsed * 0.34;
        ringMid.rotation = -elapsed * 0.18;
        ringInner.rotation = -elapsed * 0.56;
        const sc = (0.82 + enter * 0.18) * (1 + kick * 0.08 + audioPulse * 0.06);
        pivot.scale.set(sc);
        pivot.alpha = enter * (0.84 + audioLevel * 0.16);
      },
    };
  }

  if (motif === 'equalizer-ribbon') {
    // Sculptural 24-bar mirrored cinema spectrum with glowing peak caps & horizon line
    const barCount = 24;
    const bars = [];
    const totalW = Math.min(safeW * 0.54, 460);
    const barSpacing = totalW / barCount;
    const yBase = clamp(layout.bounds.maxY + Math.min(44, safeH * 0.075), -safeH * 0.32, safeH * 0.37);
    const barHolder = new PIXI.Container();
    barHolder.position.set(-totalW * 0.5, yBase);

    const rail = new PIXI.Graphics();
    rail.moveTo(-12, 0).lineTo(totalW + 12, 0).stroke({ color: 0xffffff, width: 1.2, alpha: 0.36 });
    bindTint(rail, 'motif');
    barHolder.addChild(rail);

    for (let i = 0; i < barCount; i += 1) {
      const bx = i * barSpacing + barSpacing * 0.5;
      const isKey = i % 4 === 0;
      const colRole = isKey ? 'peakColor' : (i % 3 === 0 ? 'prismCool' : 'motif');
      const upper = new PIXI.Graphics();
      upper.roundRect(-2.2, -34, 4.4, 34, 2.2).fill({ color: 0xffffff, alpha: isKey ? 0.78 : 0.62 });
      bindTint(upper, colRole);
      upper.position.set(bx, -2);

      const mirror = new PIXI.Graphics();
      mirror.roundRect(-2.0, 0, 4.0, 14, 2.0).fill({ color: 0xffffff, alpha: 0.24 });
      bindTint(mirror, colRole);
      mirror.position.set(bx, 2);

      const cap = new PIXI.Graphics();
      cap.roundRect(-2.6, -2.5, 5.2, 2.5, 1.2).fill({ color: 0xffffff, alpha: 0.88 });
      bindTint(cap, 'peakColor');
      cap.position.set(bx, -8);

      barHolder.addChild(upper, mirror, cap);
      const centerBell = 1 - Math.abs((i / (barCount - 1)) - 0.5) * 1.1;
      bars.push({
        upper,
        mirror,
        cap,
        freq: 3.4 + (i % 6) * 0.92,
        phase: i * 0.48 + rng() * 2,
        bell: clamp(centerBell, 0.35, 1.0),
      });
    }
    container.addChild(barHolder);

    return {
      container,
      update(elapsed, progress, audioLevel, audioPulse, kick) {
        updateWatermark(elapsed, progress, audioLevel, kick);
        const enter = easeVelvetOut(clamp01(progress / 0.20));
        barHolder.alpha = enter * 0.92;
        for (let i = 0; i < bars.length; i += 1) {
          const b = bars[i];
          const wave = 0.24 + 0.76 * Math.pow(0.5 + 0.5 * Math.sin(elapsed * b.freq + b.phase), 1.4);
          const hScale = clamp(wave * b.bell * (0.62 + audioLevel * 0.65 + audioPulse * 0.55 + kick * 0.55), 0.16, 1.75) * enter;
          b.upper.scale.set(1, hScale);
          b.mirror.scale.set(1, hScale * 0.85);
          b.cap.position.y = -4 - hScale * 35;
        }
      },
    };
  }

  if (motif === 'kinetic-marquee') {
    const tickerWord = wmWord || 'RHYTHM';
    const tickerText = `${tickerWord}  ✦  `.repeat(8);
    const fontSize = clamp(safeH * 0.028, 13, 20);
    const topBand = new PIXI.Container();
    const botBand = new PIXI.Container();
    const ySpan = safeH * 0.41;
    topBand.position.set(0, -ySpan);
    botBand.position.set(0, ySpan);

    const borderGfx = new PIXI.Graphics();
    borderGfx
      .moveTo(-safeW * 0.44, -ySpan + fontSize * 0.78).lineTo(safeW * 0.44, -ySpan + fontSize * 0.78)
      .moveTo(-safeW * 0.44, ySpan - fontSize * 0.78).lineTo(safeW * 0.44, ySpan - fontSize * 0.78)
      .stroke({ color: 0xffffff, width: 1, alpha: 0.22 });
    bindTint(borderGfx, 'motif');
    container.addChild(borderGfx);

    function fillStrip(target) {
      const chars = splitGraphemes(tickerText);
      let x = -safeW * 0.85;
      for (let i = 0; i < chars.length; i += 1) {
        const ch = chars[i];
        const adv = Math.max(fontSize * 0.26, glyphCache.measure(ch, 700, fontSize, false) * 1.18);
        if (!WHITESPACE_RE.test(ch)) {
          const res = glyphCache.acquireTexture(ch, 700, fontSize, false, 'solid');
          acquiredKeys.push(res.key);
          const sp = new PIXI.Sprite(res.texture);
          sp.anchor.set(0.5);
          sp.scale.set(res.scaleFactor);
          bindTint(sp, ch === '✦' ? 'motif' : 'marqueeGlyph');
          sp.position.set(x + adv * 0.5, 0);
          target.addChild(sp);
        }
        x += adv;
      }
      return Math.max(120, x + safeW * 0.85);
    }

    const spanW = fillStrip(topBand);
    fillStrip(botBand);
    container.addChild(topBand, botBand);

    return {
      container,
      update(elapsed, progress, audioLevel, _audioPulse, kick) {
        updateWatermark(elapsed, progress, audioLevel, kick);
        const enter = easeVelvetOut(clamp01(progress / 0.22));
        const shift = (elapsed * 62) % (spanW * 0.25);
        topBand.position.x = -shift;
        botBand.position.x = shift - spanW * 0.12;
        const a = enter * (0.20 + audioLevel * 0.09);
        topBand.alpha = a;
        botBand.alpha = a;
        borderGfx.alpha = enter;
      },
    };
  }

  if (motif === 'prism-shards') {
    const shards = [];
    for (let i = 0; i < 10; i += 1) {
      const holder = new PIXI.Container();
      const g = new PIXI.Graphics();
      const sz = 8 + rng() * 16;
      const colRole = i % 4 === 0 ? 'peakColor' : i % 3 === 0 ? 'prismCool' : i % 2 === 0 ? 'motif' : 'accentSoft';
      const shapeType = i % 4;
      if (shapeType === 0) {
        g.moveTo(0, -sz).lineTo(sz * 0.88, sz * 0.72).lineTo(-sz * 0.88, sz * 0.72).closePath()
          .fill({ color: 0xffffff, alpha: 0.12 })
          .stroke({ color: 0xffffff, width: 1.6, alpha: 0.58 });
      } else if (shapeType === 1) {
        g.roundRect(-sz * 1.15, -sz * 0.34, sz * 2.3, sz * 0.68, sz * 0.34)
          .fill({ color: 0xffffff, alpha: 0.10 })
          .stroke({ color: 0xffffff, width: 1.4, alpha: 0.48 });
      } else if (shapeType === 2) {
        g.circle(0, 0, sz * 0.76).stroke({ color: 0xffffff, width: 1.6, alpha: 0.52 });
        g.circle(0, 0, sz * 0.22).fill({ color: 0xffffff, alpha: 0.65 });
      } else {
        g.moveTo(0, -sz * 0.72).lineTo(sz * 0.72, 0).lineTo(0, sz * 0.72).lineTo(-sz * 0.72, 0).closePath()
          .fill({ color: 0xffffff, alpha: 0.44 });
      }
      bindTint(g, colRole);
      holder.addChild(g);
      const bx = (rng() - 0.5) * safeW * 0.84;
      const by = (rng() - 0.5) * safeH * 0.72;
      holder.position.set(bx, by);
      container.addChild(holder);
      shards.push({
        node: holder,
        bx,
        by,
        vx: (rng() - 0.5) * 34,
        vy: (rng() - 0.5) * 26,
        rotSpeed: (rng() - 0.5) * 1.35,
        phase: rng() * Math.PI * 2,
      });
    }

    return {
      container,
      update(elapsed, progress, audioLevel, audioPulse, kick) {
        updateWatermark(elapsed, progress, audioLevel, kick);
        const enter = easeVelvetOut(clamp01(progress / 0.24));
        for (let i = 0; i < shards.length; i += 1) {
          const s = shards[i];
          s.node.position.set(
            s.bx + Math.sin(elapsed * 0.78 + s.phase) * s.vx,
            s.by + Math.cos(elapsed * 0.62 + s.phase) * s.vy,
          );
          s.node.rotation = elapsed * s.rotSpeed + s.phase;
          s.node.scale.set((0.76 + enter * 0.24) * (1 + kick * 0.18 + audioPulse * 0.12));
          s.node.alpha = enter * (0.68 + 0.32 * Math.sin(elapsed * 1.6 + s.phase) + audioLevel * 0.16);
        }
      },
    };
  }

  if (motif === 'pulse-ripples') {
    const rings = [];
    const stars = [];
    const rx = (rng() - 0.5) * safeW * 0.20;
    const ry = (rng() - 0.5) * safeH * 0.14;
    for (let i = 0; i < 4; i += 1) {
      const sp = new PIXI.Sprite(sharedTextures.ring);
      sp.anchor.set(0.5);
      sp.blendMode = 'add';
      bindTint(sp, i === 0 ? 'peakColor' : i === 2 ? 'prismCool' : 'motif');
      sp.position.set(rx, ry);
      container.addChild(sp);
      rings.push({ sprite: sp, delay: i * 0.44, period: 1.76 });
    }
    for (let i = 0; i < 4; i += 1) {
      const st = new PIXI.Sprite(sharedTextures.star);
      st.anchor.set(0.5);
      st.blendMode = 'add';
      bindTint(st, i % 2 === 0 ? 'peakColor' : 'motif');
      const sx = (rng() - 0.5) * safeW * 0.74;
      const sy = (rng() - 0.5) * safeH * 0.62;
      st.position.set(sx, sy);
      container.addChild(st);
      stars.push({ sprite: st, phase: rng() * Math.PI * 2, speed: 1.8 + rng() * 1.4 });
    }
    return {
      container,
      update(elapsed, progress, audioLevel, audioPulse, kick) {
        updateWatermark(elapsed, progress, audioLevel, kick);
        const enter = easeVelvetOut(clamp01(progress / 0.20));
        for (let i = 0; i < rings.length; i += 1) {
          const r = rings[i];
          const cyc = ((elapsed + r.delay) % r.period) / r.period;
          const ease = easeOutCubic(cyc);
          const sc = (0.36 + ease * 2.55) * (1 + audioPulse * 0.14 + kick * 0.10);
          r.sprite.scale.set(sc);
          r.sprite.alpha = enter * (1 - cyc) * (1 - cyc) * (0.44 + audioLevel * 0.24);
        }
        for (let i = 0; i < stars.length; i += 1) {
          const s = stars[i];
          const twinkle = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(elapsed * s.speed + s.phase), 2);
          s.sprite.scale.set(0.18 + twinkle * 0.20 + kick * 0.12);
          s.sprite.rotation = elapsed * 0.7 + s.phase;
          s.sprite.alpha = enter * twinkle * 0.78;
        }
      },
    };
  }

  // motif === 'editorial-grid': Precision cinema telemetry rails + luminous progress beam
  const gridRails = new PIXI.Graphics();
  const topY = -safeH * 0.39;
  const botY = safeH * 0.39;
  const railW = safeW * 0.40;
  gridRails
    .moveTo(-railW, topY).lineTo(railW, topY)
    .moveTo(-railW, botY).lineTo(railW, botY)
    .stroke({ color: 0xffffff, width: 1.2, alpha: 0.28 });
  bindTint(gridRails, 'motif');

  const gridTicks = new PIXI.Graphics();
  for (let i = -6; i <= 6; i += 1) {
    const tx = (i / 6) * railW;
    const h = i % 3 === 0 ? 6 : 3;
    gridTicks.moveTo(tx, topY - h).lineTo(tx, topY + h);
    gridTicks.moveTo(tx, botY - h).lineTo(tx, botY + h);
  }
  gridTicks.stroke({ color: 0xffffff, width: 1, alpha: 0.22 });
  bindTint(gridTicks, 'gridTick');

  const topFill = new PIXI.Graphics();
  topFill.rect(0, -1, railW * 2, 2).fill({ color: 0xffffff, alpha: 0.65 });
  bindTint(topFill, 'motif');
  topFill.position.set(-railW, topY);

  const topPip = new PIXI.Graphics();
  topPip.roundRect(-16, -2.5, 32, 5, 2.5).fill({ color: 0xffffff, alpha: 0.90 });
  bindTint(topPip, 'peakColor');
  topPip.position.set(-railW, topY);

  const botPip = new PIXI.Graphics();
  botPip.circle(0, 0, 4).fill({ color: 0xffffff, alpha: 0.85 });
  bindTint(botPip, 'prismCool');
  botPip.position.set(railW, botY);

  container.addChild(gridRails, gridTicks, topFill, topPip, botPip);

  return {
    container,
    update(elapsed, progress, audioLevel, _audioPulse, kick) {
      updateWatermark(elapsed, progress, audioLevel, kick);
      const enter = easeVelvetOut(clamp01(progress / 0.20));
      container.alpha = enter * (0.88 + audioLevel * 0.12);
      const u = clamp01(progress);
      topFill.scale.set(Math.max(0.001, u), 1);
      topPip.position.x = -railW + u * railW * 2;
      botPip.position.x = railW - u * railW * 2;
    },
  };
}

// --- Pre-Baked Editorial Anchor Builder (Zero Per-Frame Graphics.clear!) ----

function buildEditorialAnchor(layout, themeColors, tintBindings) {
  const root = new PIXI.Container();
  const { guideData, bounds, compactMode } = layout;
  if (compactMode || !guideData) {
    return { container: root, update() {} };
  }
  const pal = computeThemePalette(themeColors);
  const bindTint = (obj, role) => {
    if (role && typeof pal[role] === 'number') obj.tint = pal[role];
    if (tintBindings) tintBindings.push({ obj, role, swapBlend: false });
    return obj;
  };

  if (guideData.kind === 'constellation' && guideData.satellites && guideData.satellites.length > 0) {
    const g = new PIXI.Graphics();
    const hx = guideData.heroX;
    const hy = guideData.heroY;
    for (let i = 0; i < guideData.satellites.length; i += 1) {
      const sat = guideData.satellites[i];
      const midX = (hx + sat.x) * 0.5 + (sat.y - hy) * 0.14;
      const midY = (hy + sat.y) * 0.5 - (sat.x - hx) * 0.14;
      g.moveTo(hx, hy).quadraticCurveTo(midX, midY, sat.x, sat.y);
    }
    g.stroke({ color: 0xffffff, width: 1.2, alpha: 0.24 });
    bindTint(g, 'accent');
    root.addChild(g);
    return {
      container: root,
      update(progress) {
        const enter = easeVelvetOut(clamp01(progress / 0.24));
        root.visible = enter > 0.01;
        root.alpha = enter;
      },
    };
  }

  if (guideData.kind === 'staircase' && guideData.points && guideData.points.length >= 2) {
    const g = new PIXI.Graphics();
    const pts = guideData.points;
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) {
      g.lineTo(pts[i].x, pts[i].y);
    }
    g.stroke({ color: 0xffffff, width: 1.2, alpha: 0.20 });
    for (let i = 0; i < pts.length; i += 1) {
      g.circle(pts[i].x, pts[i].y, 2.6).fill({ color: 0xffffff, alpha: 0.36 });
    }
    bindTint(g, 'accent');
    root.addChild(g);
    return {
      container: root,
      update(progress) {
        const enter = easeVelvetOut(clamp01(progress / 0.24));
        root.visible = enter > 0.01;
        root.alpha = enter;
      },
    };
  }

  if (guideData.kind === 'duel') {
    const sx = guideData.spineX;
    const halfH = Math.max(85, (bounds.maxY - bounds.minY) * 0.56);
    const baseLine = new PIXI.Graphics();
    baseLine.moveTo(0, -halfH).lineTo(0, halfH).stroke({ color: 0xffffff, width: 1.6, alpha: 0.44 });
    bindTint(baseLine, 'accent');
    baseLine.position.set(sx, 0);

    const litLine = new PIXI.Graphics();
    litLine.rect(-1, 0, 2, halfH * 2).fill({ color: 0xffffff, alpha: 0.72 });
    bindTint(litLine, 'peakColor');
    litLine.position.set(sx, -halfH);

    const tip = new PIXI.Graphics();
    tip.circle(0, 0, 3.8).fill({ color: 0xffffff, alpha: 0.92 });
    bindTint(tip, 'peakColor');
    tip.position.set(sx, -halfH);

    root.addChild(baseLine, litLine, tip);
    return {
      container: root,
      update(progress) {
        const enter = easeVelvetOut(clamp01(progress / 0.22));
        root.visible = enter > 0.01;
        root.alpha = enter;
        baseLine.scale.set(1, Math.max(0.001, enter));
        const p = clamp01(progress);
        litLine.scale.set(1, Math.max(0.001, p * enter));
        tip.position.y = -halfH + halfH * 2 * p * enter;
      },
    };
  }

  if (guideData.kind === 'bento') {
    const dx = guideData.dividerX;
    const topY = bounds.minY;
    const fullH = Math.max(60, bounds.maxY - bounds.minY);
    const rail = new PIXI.Graphics();
    rail.rect(-1, 0, 2, fullH).fill({ color: 0xffffff, alpha: 0.55 });
    bindTint(rail, 'accent');
    rail.position.set(dx, topY);
    root.addChild(rail);

    const ticks = [];
    for (let i = 0; i < 4; i += 1) {
      const tk = new PIXI.Graphics();
      tk.roundRect(-18, -1, 18, 2, 1).fill({ color: 0xffffff, alpha: 0.65 });
      bindTint(tk, i === 0 ? 'peakColor' : 'accent');
      tk.position.set(dx - 6, topY + 8 + i * 9);
      root.addChild(tk);
      ticks.push(tk);
    }
    return {
      container: root,
      update(progress, audioLevel) {
        const enter = easeVelvetOut(clamp01(progress / 0.22));
        root.visible = enter > 0.01;
        root.alpha = enter;
        rail.scale.set(1, Math.max(0.001, enter));
        for (let i = 0; i < ticks.length; i += 1) {
          const energy = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(progress * 18.0 + i * 1.4)) + audioLevel * 0.4;
          ticks[i].scale.set(clamp(energy, 0.25, 1.25) * enter, 1);
        }
      },
    };
  }

  if (guideData.kind === 'diagonal') {
    const { x0, y0, x1, y1 } = guideData;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.max(10, Math.hypot(dx, dy));
    const ang = Math.atan2(dy, dx);

    const track = new PIXI.Graphics();
    track.rect(0, -0.75, len, 1.5).fill({ color: 0xffffff, alpha: 0.30 });
    bindTint(track, 'accent');
    track.position.set(x0, y0);
    track.rotation = ang;

    const tip = new PIXI.Graphics();
    tip.circle(0, 0, 3.8).fill({ color: 0xffffff, alpha: 0.85 });
    bindTint(tip, 'peakColor');
    tip.position.set(x0, y0);

    root.addChild(track, tip);
    return {
      container: root,
      update(progress) {
        const enter = easeVelvetOut(clamp01(progress / 0.22));
        root.visible = enter > 0.01;
        root.alpha = enter;
        track.scale.set(Math.max(0.001, enter), 1);
        const p = clamp01(progress);
        tip.position.set(x0 + dx * p, y0 + dy * p);
      },
    };
  }

  if (guideData.kind === 'vertical-pillar') {
    const sx = guideData.spineX;
    const topY = Math.min(bounds.minY, guideData.topY);
    const botY = Math.max(bounds.maxY, guideData.botY);
    const fullH = Math.max(80, botY - topY);

    const rail = new PIXI.Graphics();
    rail.rect(-1.1, 0, 2.2, fullH).fill({ color: 0xffffff, alpha: 0.56 });
    bindTint(rail, 'accent');
    rail.position.set(sx, topY);

    const lit = new PIXI.Graphics();
    lit.rect(-1.1, 0, 2.2, fullH).fill({ color: 0xffffff, alpha: 0.78 });
    bindTint(lit, 'peakColor');
    lit.position.set(sx, topY);

    const tip = new PIXI.Graphics();
    tip.circle(0, 0, 4).fill({ color: 0xffffff, alpha: 0.94 });
    bindTint(tip, 'peakColor');
    tip.position.set(sx, topY);

    root.addChild(rail, lit, tip);
    return {
      container: root,
      update(progress) {
        const enter = easeVelvetOut(clamp01(progress / 0.22));
        root.visible = enter > 0.01;
        root.alpha = enter;
        rail.scale.set(1, Math.max(0.001, enter));
        const p = clamp01(progress);
        lit.scale.set(1, Math.max(0.001, p * enter));
        tip.position.y = topY + fullH * p * enter;
      },
    };
  }

  if (guideData.kind === 'vertical-columns' && guideData.columns && guideData.columns.length > 0) {
    const g = new PIXI.Graphics();
    for (let i = 0; i < guideData.columns.length; i += 1) {
      const c = guideData.columns[i];
      g.moveTo(c.x, c.topY).lineTo(c.x, c.botY);
    }
    g.stroke({ color: 0xffffff, width: 1.2, alpha: 0.28 });
    bindTint(g, 'accent');
    const firstCol = guideData.columns[0];
    const lastCol = guideData.columns[guideData.columns.length - 1];
    const runner = new PIXI.Graphics();
    runner.circle(0, 0, 3.8).fill({ color: 0xffffff, alpha: 0.88 });
    bindTint(runner, 'peakColor');
    runner.position.set(firstCol.x, bounds.maxY + 14);
    const botTrack = new PIXI.Graphics();
    botTrack.moveTo(firstCol.x, bounds.maxY + 14).lineTo(lastCol.x, bounds.maxY + 14)
      .stroke({ color: 0xffffff, width: 1.2, alpha: 0.34 });
    bindTint(botTrack, 'accent');
    root.addChild(g, botTrack, runner);
    return {
      container: root,
      update(progress) {
        const enter = easeVelvetOut(clamp01(progress / 0.22));
        root.visible = enter > 0.01;
        root.alpha = enter;
        const p = clamp01(progress);
        runner.position.x = firstCol.x + (lastCol.x - firstCol.x) * p;
      },
    };
  }

  // tower
  const rx = bounds.minX - 24;
  const topY = bounds.minY;
  const fullH = Math.max(60, bounds.maxY - bounds.minY);
  const rail = new PIXI.Graphics();
  rail.rect(-0.85, 0, 1.7, fullH).fill({ color: 0xffffff, alpha: 0.42 });
  bindTint(rail, 'accent');
  rail.position.set(rx, topY);

  const tip = new PIXI.Graphics();
  tip.circle(0, 0, 3.5).fill({ color: 0xffffff, alpha: 0.88 });
  bindTint(tip, 'peakColor');
  tip.position.set(rx, topY);

  root.addChild(rail, tip);
  return {
    container: root,
    update(progress) {
      const enter = easeVelvetOut(clamp01(progress / 0.22));
      root.visible = enter > 0.01;
      root.alpha = enter;
      rail.scale.set(1, Math.max(0.001, enter));
      tip.position.y = topY + fullH * clamp01(progress) * enter;
    },
  };
}

// --- Shot View Builder ------------------------------------------------------

function buildShotView(shot, safeW, safeH, themeColors, glyphCache, sharedTextures) {
  const layout = layoutHorizontalShot(shot, safeW, safeH, glyphCache);
  const container = new PIXI.Container();
  const acquiredKeys = [];

  function grabGlyphTex(char, weight, rawSize, italic, style = 'solid') {
    const res = glyphCache.acquireTexture(char, weight, rawSize, italic, style);
    acquiredKeys.push(res.key);
    return res;
  }

  const pal = computeThemePalette(themeColors);
  const tintBindings = [];
  const bindTint = (obj, role, swapBlend = false) => {
    if (role && typeof pal[role] === 'number') obj.tint = pal[role];
    if (swapBlend) obj.blendMode = pal.useNormalBlend ? 'normal' : 'add';
    tintBindings.push({ obj, role, swapBlend });
    return obj;
  };

  // Layer stack inside shot:
  // motifLayer -> flareLayer -> editorialLayer -> echoLayer -> haloLayer -> prismLayer -> rowsContainer -> ribbonLayer -> fxLayer
  const motifLayer = new PIXI.Container();
  const flareLayer = new PIXI.Container();
  const editorialLayer = new PIXI.Container();
  const echoLayer = new PIXI.Container();
  const haloLayer = new PIXI.Container();
  const prismLayer = new PIXI.Container();
  const rowsContainer = new PIXI.Container();
  const ribbonLayer = new PIXI.Container();
  const fxLayer = new PIXI.Container();

  haloLayer.blendMode = 'normal';
  haloLayer.alpha = 0.68;

  const motifView = buildShotGraphicMotif(shot, layout, safeW, safeH, themeColors, glyphCache, sharedTextures, acquiredKeys, tintBindings);
  motifLayer.addChild(motifView.container);

  const anchorView = buildEditorialAnchor(layout, themeColors, tintBindings);
  editorialLayer.addChild(anchorView.container);

  container.addChild(
    motifLayer,
    flareLayer,
    editorialLayer,
    echoLayer,
    haloLayer,
    prismLayer,
    rowsContainer,
    ribbonLayer,
    fxLayer,
  );

  const heroFlares = [];
  const wordViews = [];
  const heroOnsetTimes = [];
  const rawCamKeyframes = [];
  const guideKeyframes = [];
  const impactFx = [];
  const holdTheaterLayer = new PIXI.Container();
  container.addChildAt(holdTheaterLayer, container.getChildIndex(echoLayer));

  const darkInkOnPill = 0x0d0a08;
  const shotDirSign = (shot.seed % 2 === 0) ? 1 : -1;
  const shotHold = layout.compactMode ? 0 : (shot.holdIntensity || 0);
  const shotFlair = layout.compactMode ? 0 : Math.max(shot.flairStrength || 0.46, shotHold);

  for (let ri = 0; ri < layout.rows.length; ri += 1) {
    const row = layout.rows[ri];
    const rowContainer = new PIXI.Container();
    const rowHaloContainer = new PIXI.Container();

    rowsContainer.addChild(rowContainer);
    haloLayer.addChild(rowHaloContainer);

    for (let wi = 0; wi < row.items.length; wi += 1) {
      const wb = row.items[wi];
      const seg = wb.seg;
      const chars = seg.graphemes;
      const letterTight = wb.isHero ? 0.95 : 1.0;
      const wordAngle = wb.angle || 0;
      const isRotated = Math.abs(wordAngle) > 0.001;
      const cosA = Math.cos(wordAngle);
      const sinA = Math.sin(wordAngle);

      // Balanced Steadicam framing zoom using true rotated screen box
      const screenW = isRotated ? wb.height : wb.width;
      const screenH = isRotated ? wb.width : wb.height;
      const fitWordZoom = Math.min(
        (safeW * 0.78) / Math.max(80, screenW),
        (safeH * 0.72) / Math.max(40, screenH),
      );
      const prefZoom = layout.compactMode
        ? 1.0
        : wb.isHero ? 1.04 : (wb.isSemiHero || wb.isPill) ? 1.08 : 1.10;
      const targetZ = layout.compactMode ? 1.0 : clamp(Math.min(prefZoom, fitWordZoom), 0.84, 1.12);

      const advances = chars.map((g) => Math.max(wb.fontSize * 0.22, glyphCache.measure(g.char, wb.weight, wb.fontSize, wb.italic) * letterTight));
      const totalAdv = advances.reduce((s, a) => s + a, 0);
      let cursor = -totalAdv * 0.5;

      const wordSpan = Math.max(0.08, seg.endTime - seg.startTime);
      const isLongWordHold = !layout.compactMode && (wordSpan >= 1.15 || (shotHold >= 0.28 && (wb.isHero || wb.isFirstWord || wordSpan >= 0.85)));
      // When a multi-character CJK word/chunk carries distinct per-character timestamps,
      // strictly reveal each character at its own g.startTime (never pop unsung chars early!)
      const hasPerCharCjkTiming = chars.length >= 2
        && CJK_RE.test(seg.text)
        && (chars[chars.length - 1].startTime - chars[0].startTime) >= 0.14;
      const useGroupReveal = wb.isAdLib || (!hasPerCharCjkTiming && wb.revealKind === 'elastic-pop');

      // Pre-compute each character's localX center so we can build true syllable/hyphen beat groups
      const charLocalCenters = [];
      let scanCursor = -totalAdv * 0.5;
      for (let gi = 0; gi < chars.length; gi += 1) {
        const adv = advances[gi];
        charLocalCenters.push(scanCursor + adv * 0.5);
        scanCursor += adv;
      }

      // Build rhythmic syllable groups for hyphenated compound words (even in regular lines >= 0.48s, e.g. "man-child")
      // as well as long-sustained multi-syllable chants ("Oh-oh-oh", "na-na-na-na-na")
      const syllableGroups = [];
      const hasHyphenBeats = !layout.compactMode && !useGroupReveal && wordSpan >= 0.48 && chars.length >= 3 && /-/.test(seg.text);
      if (hasHyphenBeats) {
        let sStart = 0;
        for (let gi = 0; gi < chars.length; gi += 1) {
          const isHyphenEnd = chars[gi].char === '-' && gi < chars.length - 1;
          const isLastChar = gi === chars.length - 1;
          if (isHyphenEnd || isLastChar) {
            const sEnd = gi;
            const c0 = charLocalCenters[sStart];
            const c1 = charLocalCenters[sEnd];
            const sylLocalX = (c0 + c1) * 0.5;
            const sylW = Math.max(wb.fontSize * 0.8, Math.abs(c1 - c0) + advances[sEnd]);
            const frac0 = syllableGroups.length;
            const rawStart = chars[sStart].startTime;
            const rawEnd = chars[sEnd].endTime;
            syllableGroups.push({
              sStart,
              sEnd,
              startTime: rawStart,
              endTime: Math.max(rawStart + 0.12, rawEnd),
              localX: sylLocalX,
              worldX: wb.x + sylLocalX * cosA,
              worldY: wb.y + sylLocalX * sinA,
              width: sylW,
              idx: frac0,
            });
            sStart = gi + 1;
          }
        }
        // Pace hyphenated syllable beats across the active vocal attack window
        // so all syllables pop in rhythmically with distinct beat cadence!
        if (syllableGroups.length >= 2) {
          const attackSpan = isLongWordHold
            ? Math.min(wordSpan * 0.52, 1.48)
            : Math.min(wordSpan * 0.60, 0.54);
          const stepSpan = attackSpan / syllableGroups.length;
          for (let si = 0; si < syllableGroups.length; si += 1) {
            syllableGroups[si].startTime = seg.startTime + si * stepSpan;
            syllableGroups[si].endTime = seg.startTime + (si + 1) * stepSpan + 0.14;
          }
        }
      }

      if (syllableGroups.length >= 2) {
        // Stage 1 Macro Close-Up Camera + Guide Comet hopping syllable-by-syllable!
        const macroZ = clamp(targetZ * (1.15 + shotHold * 0.14), 0.90, 1.38);
        for (let si = 0; si < syllableGroups.length; si += 1) {
          const sg = syllableGroups[si];
          guideKeyframes.push({
            t: sg.startTime,
            endT: sg.endTime,
            x: sg.worldX,
            y: sg.worldY,
            w: isRotated ? screenW : sg.width,
            h: isRotated ? sg.width : screenH,
            z: macroZ,
            rowIdx: ri,
          });
          // Push camera tracking steps on first, middle, and final syllable beats
          if (si === 0 || si === Math.floor(syllableGroups.length * 0.5) || si === syllableGroups.length - 1) {
            rawCamKeyframes.push({
              t: sg.startTime,
              endT: sg.endTime,
              x: sg.worldX,
              y: sg.worldY,
              w: isRotated ? screenW : sg.width,
              h: isRotated ? sg.width : screenH,
              z: si === 0 ? macroZ : clamp(macroZ * 0.96, 0.88, 1.32),
              rowIdx: ri,
            });
          }
        }
      } else {
        const stage1Z = (shotHold >= 0.30 && !layout.compactMode)
          ? clamp(targetZ * (1.14 + shotHold * 0.12), 0.88, 1.34)
          : targetZ;
        const leadShift = (shotHold >= 0.30 && !layout.compactMode && wb.width > 120)
          ? -wb.width * 0.14
          : 0;
        rawCamKeyframes.push({
          t: seg.startTime,
          endT: seg.endTime,
          x: wb.x + leadShift * cosA,
          y: wb.y + leadShift * sinA,
          w: screenW,
          h: screenH,
          z: stage1Z,
          rowIdx: ri,
        });
        guideKeyframes.push({
          t: seg.startTime,
          endT: seg.endTime,
          x: wb.x,
          y: wb.y,
          w: screenW,
          h: screenH,
          z: stage1Z,
          rowIdx: ri,
        });
        // If single long non-hyphenated word lasts >= 1.8s, add an intra-word pan keyframe to its trailing half
        if (hasPerCharCjkTiming && !layout.compactMode && wordSpan >= 0.9 && chars.length >= 2) {
          // Pan cinema camera smoothly across multi-char CJK blocks in sync with each character's actual timing
          const lastCharX = charLocalCenters[chars.length - 1];
          const trailT = chars[chars.length - 1].startTime;
          if (trailT > seg.startTime + 0.25) {
            rawCamKeyframes.push({
              t: trailT,
              endT: seg.endTime,
              x: wb.x + lastCharX * cosA,
              y: wb.y + lastCharX * sinA,
              w: screenW,
              h: screenH,
              z: clamp(stage1Z * 0.97, 0.86, 1.28),
              rowIdx: ri,
            });
          }
        } else if (shotHold >= 0.30 && !layout.compactMode && wordSpan >= 1.8 && wb.width > 110) {
          const midT = seg.startTime + wordSpan * 0.36;
          const trailShift = wb.width * 0.16;
          rawCamKeyframes.push({
            t: midT,
            endT: seg.endTime,
            x: wb.x + trailShift * cosA,
            y: wb.y + trailShift * sinA,
            w: screenW,
            h: screenH,
            z: clamp(stage1Z * 0.95, 0.86, 1.28),
            rowIdx: ri,
          });
        }
      }

      // Per-word pivot containers for 90-degree vertical words (cleanly keeps all per-glyph motion in local space!)
      let wordPivot = null;
      let wordHaloPivot = null;
      if (isRotated && !useGroupReveal) {
        wordPivot = new PIXI.Container();
        wordPivot.position.set(wb.x, wb.y);
        wordPivot.rotation = wordAngle;
        rowContainer.addChild(wordPivot);

        wordHaloPivot = new PIXI.Container();
        wordHaloPivot.position.set(wb.x, wb.y);
        wordHaloPivot.rotation = wordAngle;
        rowHaloContainer.addChild(wordHaloPivot);
      }

      // Sleek editorial bracket frame (replaces bulky opaque 3D pill!)
      let bracketGfx = null;
      if (!layout.compactMode && wb.isPill) {
        const bw = wb.width;
        const bh = wb.height * 0.88;
        const arm = clamp(bh * 0.28, 7, 16);
        const hw = bw * 0.5;
        const hh = bh * 0.5;
        bracketGfx = new PIXI.Graphics();
        bracketGfx.rect(-hw, -hh, bw, bh).fill({ color: 0xffffff, alpha: 0.055 });
        bracketGfx
          .moveTo(-hw, -hh + arm).lineTo(-hw, -hh).lineTo(-hw + arm, -hh)
          .moveTo(hw - arm, -hh).lineTo(hw, -hh).lineTo(hw, -hh + arm)
          .moveTo(-hw, hh - arm).lineTo(-hw, hh).lineTo(-hw + arm, hh)
          .moveTo(hw - arm, hh).lineTo(hw, hh).lineTo(hw, hh - arm)
          .stroke({ color: 0xffffff, width: 1.5, alpha: 0.78 });
        bindTint(bracketGfx, 'accentLite');
        bracketGfx.position.set(wb.x, wb.y);
        bracketGfx.rotation = wordAngle;
        bracketGfx.visible = false;
        editorialLayer.addChild(bracketGfx);
      }

      // Subtle floating group for ad-lib whisper or tiny elastic pop words (no chunky capsule!)
      let wordGroup = null;
      if (useGroupReveal) {
        wordGroup = new PIXI.Container();
        wordGroup.position.set(wb.x, wb.y);
        wordGroup.rotation = wordAngle;
        wordGroup.visible = false;
        rowContainer.addChild(wordGroup);

        if (wb.isAdLib) {
          const bw = wb.width;
          const bh = wb.height * 0.76;
          const tick = clamp(bh * 0.26, 4, 9);
          const adGfx = new PIXI.Graphics();
          adGfx
            .moveTo(-bw * 0.5 + tick, -bh * 0.5).lineTo(-bw * 0.5, -bh * 0.5).lineTo(-bw * 0.5, bh * 0.5).lineTo(-bw * 0.5 + tick, bh * 0.5)
            .moveTo(bw * 0.5 - tick, -bh * 0.5).lineTo(bw * 0.5, -bh * 0.5).lineTo(bw * 0.5, bh * 0.5).lineTo(bw * 0.5 - tick, bh * 0.5)
            .stroke({ color: 0xffffff, width: 1.1, alpha: 0.52 });
          bindTint(adGfx, 'accent');
          wordGroup.addChild(adGfx);
        }
      }

      // Hollow-stroke shock-echo group for Hero, Semi-Hero, and First words
      // (disabled on staggered multi-char CJK blocks so unsung trailing chars never ghost-flash early)
      let echoGroup = null;
      const wantEcho = !layout.compactMode && !wb.isAdLib && !hasPerCharCjkTiming && (wb.isHero || wb.isFirstWord || wb.isSemiHero);
      if (wantEcho) {
        echoGroup = new PIXI.Container();
        echoGroup.position.set(wb.x, wb.y);
        echoGroup.rotation = wordAngle;
        echoGroup.visible = false;
        echoLayer.addChild(echoGroup);
      }

      // Chromatic prism convergence pairs for Hero & First words
      let prismGroupA = null;
      let prismGroupB = null;
      const wantPrism = !layout.compactMode && !wb.isAdLib && !hasPerCharCjkTiming && (wb.isHero || wb.isFirstWord);
      if (wantPrism) {
        prismGroupA = new PIXI.Container();
        prismGroupB = new PIXI.Container();
        prismGroupA.position.set(wb.x, wb.y);
        prismGroupB.position.set(wb.x, wb.y);
        prismGroupA.rotation = wordAngle;
        prismGroupB.rotation = wordAngle;
        prismGroupA.visible = false;
        prismGroupB.visible = false;
        prismLayer.addChild(prismGroupA, prismGroupB);
      }

      const glyphStyle = (wb.isHero || wb.isSemiHero || wb.isFirstWord || wb.isPill) ? 'lit' : 'solid';
      const glyphs = [];

      const preLead = wb.isFirstWord ? 0.048 : 0.056;
      // Tightly cap letter-wave spread even on long-held words so all letters land crisply on the vocal attack,
      // while the sustained breathing/shimmer carries the long note after arrival!
      const maxWaveSpan = isLongWordHold
        ? Math.min(clamp(wordSpan * 0.14, 0.08, 0.16), wordSpan * 0.35)
        : wb.isFirstWord
          ? Math.min(0.14, wordSpan * 0.42)
          : Math.min(0.11, wordSpan * 0.38);

      // Map each character index to its syllable group if multi-syllable beat mode is active
      let charSylMap = null;
      if (syllableGroups.length >= 2) {
        charSylMap = new Array(chars.length);
        for (let si = 0; si < syllableGroups.length; si += 1) {
          const sg = syllableGroups[si];
          for (let k = sg.sStart; k <= sg.sEnd; k += 1) {
            charSylMap[k] = {
              sylIdx: si,
              sylCount: syllableGroups.length,
              inSylIdx: k - sg.sStart,
              inSylLen: Math.max(1, sg.sEnd - sg.sStart + 1),
              sylStart: sg.startTime,
              sylEnd: sg.endTime,
            };
          }
        }
      }

      for (let gi = 0; gi < chars.length; gi += 1) {
        const g = chars[gi];
        const adv = advances[gi];
        const localX = cursor + adv * 0.5;
        cursor += adv;

        const worldBaseX = wb.x + localX * cosA;
        const worldBaseY = wb.y + localX * sinA;
        const baseX = wordPivot ? localX : worldBaseX;
        const baseY = wordPivot ? 0 : worldBaseY;

        const baked = grabGlyphTex(g.char, wb.weight, wb.fontSize, wb.italic, glyphStyle);
        const core = new PIXI.Sprite(baked.texture);
        core.anchor.set(0.5);
        core.visible = false;

        if (wordGroup) {
          core.position.set(localX, 0);
          core.scale.set(baked.scaleFactor);
          wordGroup.addChild(core);
        } else if (wordPivot) {
          wordPivot.addChild(core);
        } else {
          rowContainer.addChild(core);
        }

        const glowBaked = grabGlyphTex(g.char, wb.weight, wb.fontSize, wb.italic, 'glow');
        const halo = new PIXI.Sprite(glowBaked.texture);
        halo.anchor.set(0.5);
        const haloRole = wb.isHero
          ? 'haloHero'
          : (wb.isSemiHero || wb.isPill)
            ? 'haloSemi'
            : wb.isAdLib
              ? 'haloAdLib'
              : 'haloSupport';
        bindTint(halo, haloRole, true);
        halo.visible = false;
        if (wordHaloPivot) {
          wordHaloPivot.addChild(halo);
        } else {
          halo.rotation = wordAngle;
          rowHaloContainer.addChild(halo);
        }

        if (echoGroup) {
          const outTex = grabGlyphTex(g.char, wb.weight, wb.fontSize, wb.italic, 'outline');
          const esp = new PIXI.Sprite(outTex.texture);
          esp.anchor.set(0.5);
          esp.position.set(localX, 0);
          esp.scale.set(outTex.scaleFactor);
          bindTint(esp, wb.isHero ? 'echoHero' : 'accent', true);
          echoGroup.addChild(esp);
        }

        if (prismGroupA && prismGroupB) {
          const spA = new PIXI.Sprite(baked.texture);
          spA.anchor.set(0.5);
          spA.position.set(localX, 0);
          spA.scale.set(baked.scaleFactor);
          bindTint(spA, 'prismCyan', true);
          prismGroupA.addChild(spA);

          const spB = new PIXI.Sprite(baked.texture);
          spB.anchor.set(0.5);
          spB.position.set(localX, 0);
          spB.scale.set(baked.scaleFactor);
          bindTint(spB, 'prismRose', true);
          prismGroupB.addChild(spB);
        }

        const charFrac = chars.length > 1 ? gi / (chars.length - 1) : 0.5;
        const charWaveOffset = chars.length > 1 ? maxWaveSpan * charFrac : 0;
        const sylInfo = charSylMap ? charSylMap[gi] : null;
        const appearTime = sylInfo
          ? (sylInfo.sylIdx === 0 ? seg.startTime - preLead : sylInfo.sylStart - 0.044) + sylInfo.inSylIdx * 0.020
          : hasPerCharCjkTiming
            ? g.startTime - (gi === 0 ? preLead : 0.046)
            : seg.startTime - preLead + charWaveOffset;
        const gStart = sylInfo ? sylInfo.sylStart : g.startTime;
        const gEnd = sylInfo ? sylInfo.sylEnd : g.endTime;

        glyphs.push({
          core,
          halo,
          scaleFactor: baked.scaleFactor,
          haloScaleFactor: glowBaked.scaleFactor,
          baseX,
          baseY,
          worldBaseX,
          worldBaseY,
          relCenterX: localX,
          charFrac,
          gStart,
          gEnd,
          appearTime,
          sylIdx: sylInfo ? sylInfo.sylIdx : 0,
          sylCount: sylInfo ? sylInfo.sylCount : 1,
        });
      }

      // Add per-syllable impact rings & star sparks for multi-syllable long words (s >= 1)
      if (!layout.compactMode && syllableGroups.length >= 2) {
        for (let si = 1; si < syllableGroups.length; si += 1) {
          const sg = syllableGroups[si];
          heroOnsetTimes.push(sg.startTime);

          const sRing = new PIXI.Sprite(sharedTextures.ring);
          sRing.anchor.set(0.5);
          sRing.blendMode = 'add';
          bindTint(sRing, wb.isHero ? 'accent' : 'prismCyan');
          sRing.position.set(sg.worldX, sg.worldY);
          sRing.visible = false;
          fxLayer.addChild(sRing);

          const sStar = new PIXI.Sprite(sharedTextures.star);
          sStar.anchor.set(0.5);
          sStar.blendMode = 'add';
          bindTint(sStar, 'peakColor');
          const syOff = -wb.height * 0.34;
          sStar.position.set(sg.worldX - syOff * sinA, sg.worldY + syOff * cosA);
          sStar.visible = false;
          fxLayer.addChild(sStar);

          impactFx.push({
            ring: sRing,
            star: sStar,
            isHero: wb.isHero,
            startTime: sg.startTime,
            maxRingScale: clamp(sg.width / 82, 0.58, 1.45),
          });
        }
      }

      // Luminous kinetic streak along baseline (automatically rotates vertical for 90-deg words!)
      let slitSprite = null;
      if (!layout.compactMode && !useGroupReveal && (wb.isHero || wb.isSemiHero || wb.isFirstWord)) {
        slitSprite = new PIXI.Sprite(sharedTextures.flare);
        slitSprite.anchor.set(0.5);
        slitSprite.blendMode = 'add';
        bindTint(slitSprite, wb.isHero ? 'accentHot' : 'accent');
        const bOff = wb.height * 0.44;
        slitSprite.position.set(wb.x - bOff * sinA, wb.y + bOff * cosA);
        slitSprite.rotation = wordAngle;
        slitSprite.visible = false;
        fxLayer.addChild(slitSprite);
      }

      // Animated glowing accent underline + gliding progress pip on long-hold hero words
      let underlineGfx = null;
      let underlinePip = null;
      if (!layout.compactMode && !wb.isPill && (wb.isHero || wb.isSemiHero)) {
        underlineGfx = new PIXI.Graphics();
        const barH = wb.isHero ? 3.5 : 2.2;
        underlineGfx.roundRect(0, 0, wb.width, barH, barH * 0.5).fill({ color: 0xffffff, alpha: 0.92 });
        bindTint(underlineGfx, 'accent');
        const lx = -wb.width * 0.5;
        const ly = wb.height * 0.46;
        underlineGfx.position.set(wb.x + lx * cosA - ly * sinA, wb.y + lx * sinA + ly * cosA);
        underlineGfx.rotation = wordAngle;
        underlineGfx.scale.set(0.001, 1);
        underlineGfx.visible = false;
        editorialLayer.addChild(underlineGfx);

        if (wb.isHero && (shot.holdIntensity || 0) > 0.18) {
          underlinePip = new PIXI.Sprite(sharedTextures.mote);
          underlinePip.anchor.set(0.5);
          underlinePip.blendMode = 'add';
          bindTint(underlinePip, 'peakColor');
          underlinePip.width = 16;
          underlinePip.height = 16;
          underlinePip.visible = false;
          fxLayer.addChild(underlinePip);
        }
      }

      // Anamorphic Flare + Acoustic Shockwave + 4-Point Diamond Star Sparks
      if (!layout.compactMode && (wb.isHero || wb.isFirstWord)) {
        if (wb.isHero) heroOnsetTimes.push(seg.startTime);

        if (wb.isHero) {
          const flare = new PIXI.Sprite(sharedTextures.flare);
          flare.anchor.set(0.5);
          flare.blendMode = 'add';
          bindTint(flare, 'accentWarm');
          flare.position.set(wb.x, wb.y);
          flare.rotation = wordAngle;
          flare.visible = false;
          flareLayer.addChild(flare);
          heroFlares.push({
            sprite: flare,
            wordIdx: wordViews.length,
            startTime: seg.startTime,
            targetW: clamp(wb.width * 1.95, safeW * 0.30, safeW * 0.68),
            targetH: clamp(wb.height * 0.78, 28, 90),
          });
        }

        const ringSp = new PIXI.Sprite(sharedTextures.ring);
        ringSp.anchor.set(0.5);
        ringSp.blendMode = 'add';
        bindTint(ringSp, wb.isHero ? 'accent' : 'prismCyan');
        ringSp.position.set(wb.x, wb.y);
        ringSp.visible = false;
        fxLayer.addChild(ringSp);

        const starSp = new PIXI.Sprite(sharedTextures.star);
        starSp.anchor.set(0.5);
        starSp.blendMode = 'add';
        bindTint(starSp, 'peakColor');
        const slx = wb.width * 0.5 + 8;
        const sly = -wb.height * 0.38;
        starSp.position.set(wb.x + slx * cosA - sly * sinA, wb.y + slx * sinA + sly * cosA);
        starSp.visible = false;
        fxLayer.addChild(starSp);

        impactFx.push({
          ring: ringSp,
          star: starSp,
          isHero: wb.isHero,
          startTime: seg.startTime,
          maxRingScale: clamp(wb.width / (wb.isHero ? 78 : 115), 0.75, wb.isHero ? 2.6 : 1.55),
        });
      }

      // Luminous Accent Curtain Wipe for semi-hero ribbon-curtain words
      let ribbon = null;
      if (!layout.compactMode && wb.revealKind === 'ribbon-curtain' && !wb.isPill && chars.length >= 2) {
        const ribGfx = new PIXI.Graphics();
        const padX = clamp(wb.fontSize * 0.16, 6, 16);
        const padY = clamp(wb.fontSize * 0.08, 3, 9);
        const fullW = wb.width + padX * 2;
        const fullH = wb.height * 0.92 + padY * 2;
        ribGfx.roundRect(0, 0, fullW, fullH, 6)
          .fill({ color: 0xffffff, alpha: 0.94 });
        bindTint(ribGfx, 'accentLite');
        const lx = -wb.width * 0.5 - padX;
        const ly = -wb.height * 0.46 - padY;
        const startX = wb.x + lx * cosA - ly * sinA;
        const startY = wb.y + lx * sinA + ly * cosA;
        ribGfx.position.set(startX, startY);
        ribGfx.rotation = wordAngle;
        ribGfx.visible = false;
        ribbonLayer.addChild(ribGfx);
        ribbon = {
          gfx: ribGfx,
          startX,
          startY,
          cosA,
          sinA,
          fullW,
          startTime: seg.startTime - 0.02,
          duration: 0.38,
        };
      }

      const entryDir = (wb.idx % 2 === 0 ? 1 : -1) * shotDirSign;
      const lineMeta = shot.lines[wb.lineIdx]?.line;
      const wordLineStart = lineMeta ? lineMeta.startTime : shot.startTime;
      const wordIsSynced = Boolean(lineMeta ? lineMeta.isWordSynced : shot.isWordSynced);

      wordViews.push({
        lineIdx: wb.lineIdx,
        rowIdx: ri,
        lineStart: wordLineStart,
        isWordSynced: wordIsSynced,
        wordIndexInShot: wb.idx,
        isFirstWord: wb.isFirstWord,
        isHero: wb.isHero,
        isSemiHero: wb.isSemiHero,
        isPill: wb.isPill,
        isAdLib: wb.isAdLib,
        revealKind: wb.revealKind,
        wordAngle,
        cosA,
        sinA,
        bracketGfx,
        wordGroup,
        echoGroup,
        prismGroupA,
        prismGroupB,
        centerX: wb.x,
        centerY: wb.y,
        startTime: seg.startTime,
        endTime: seg.endTime,
        wordSpan,
        fontSize: wb.fontSize,
        width: wb.width,
        height: wb.height,
        entryDir,
        glyphs,
        slitSprite,
        underlineGfx,
        underlinePip,
        ribbon,
      });
    }
  }

  // ==========================================================================
  // Compile Analytic C2 Steadicam Plan WITH Arrival Sweep (Fixes First-Word Freeze!)
  // ==========================================================================
  rawCamKeyframes.sort((a, b) => a.t - b.t);
  const b = layout.bounds;
  const bcx = (b.minX + b.maxX) * 0.5;
  const bcy = (b.minY + b.maxY) * 0.5;
  const fullFitZoom = layout.compactMode
    ? 1.0
    : clamp(Math.min((safeW * 0.86) / Math.max(1, b.maxX - b.minX), (safeH * 0.82) / Math.max(1, b.maxY - b.minY)), 0.68, 1.04);

  // Blend 70% toward exact active word + 30% toward composition center so hero & sculpture stay comfortably framed
  function focusPoint(kf) {
    if (layout.compactMode) return { x: kf.x, y: kf.y, z: kf.z };
    return {
      x: kf.x * 0.70 + bcx * 0.30,
      y: kf.y * 0.70 + bcy * 0.30,
      z: kf.z,
    };
  }

  const firstTarget = rawCamKeyframes.length > 0
    ? focusPoint(rawCamKeyframes[0])
    : { x: bcx, y: bcy, z: fullFitZoom };

  // Determine natural flow vector from word 0 -> word 1 (or toward composition center)
  let flowDx = 1;
  let flowDy = 0;
  if (rawCamKeyframes.length >= 2) {
    const d01x = rawCamKeyframes[1].x - rawCamKeyframes[0].x;
    const d01y = rawCamKeyframes[1].y - rawCamKeyframes[0].y;
    const dLen = Math.hypot(d01x, d01y);
    if (dLen > 12) {
      flowDx = d01x / dLen;
      flowDy = d01y / dLen;
    }
  } else {
    flowDx = shotDirSign;
    flowDy = -0.25;
  }

  // Arrival Sweep Step 0: Camera enters with live cinema glide into word 0!
  const arriveOffsetX = layout.compactMode ? 0 : -flowDx * clamp(safeW * 0.068, 36, 86);
  const arriveOffsetY = layout.compactMode ? 0 : (-flowDy * clamp(safeH * 0.045, 18, 38) + 22);
  const arriveZoomDelta = layout.compactMode ? 0 : ((shot.index % 2 === 0) ? -0.14 : 0.13);

  const cameraPlan = {
    startTime: shot.startTime,
    duration: Math.max(0.2, shot.endTime - shot.startTime),
    holdIntensity: layout.compactMode ? 0 : (shot.holdIntensity || 0),
    holdZoomSign: (shot.index % 2 === 0) ? 1 : -1,
    holdArcX: layout.compactMode ? 0 : clamp(safeW * 0.042, 26, 56) * shotDirSign,
    holdArcY: layout.compactMode ? 0 : clamp(safeH * 0.028, 14, 28),
    phase: (shot.seed % 628) * 0.01,
    dollyGain: layout.compactMode ? 0.0 : 0.042,
    driftAmpX: layout.compactMode ? 2.0 : clamp(safeW * 0.011, 8, 16),
    driftAmpY: layout.compactMode ? 1.4 : clamp(safeH * 0.012, 6, 11),
    flowDirX: flowDx,
    flowDirY: flowDy,
    flowSpanX: layout.compactMode ? 0 : clamp(safeW * 0.022, 14, 30),
    flowSpanY: layout.compactMode ? 0 : clamp(safeH * 0.018, 10, 20),
    x0: firstTarget.x + arriveOffsetX,
    y0: firstTarget.y + arriveOffsetY,
    z0: Math.max(0.76, firstTarget.z + arriveZoomDelta),
    steps: [],
  };

  // Step 0 triggers 0.06s before shot start so velocity is ALREADY crisp & alive on frame 1!
  if (!layout.compactMode) {
    cameraPlan.steps.push({
      triggerTime: shot.startTime - 0.06,
      omega: 4.1,
      dx: -arriveOffsetX,
      dy: -arriveOffsetY,
      dz: firstTarget.z - cameraPlan.z0,
    });
  }

  let prevF = firstTarget;
  for (let i = 1; i < rawCamKeyframes.length; i += 1) {
    const prevRaw = rawCamKeyframes[i - 1];
    const currRaw = rawCamKeyframes[i];
    const currF = focusPoint(currRaw);
    const dx = currF.x - prevF.x;
    const dy = currF.y - prevF.y;
    const isSpatialSweep = currRaw.rowIdx !== prevRaw.rowIdx || Math.hypot(dx, dy) > 155;
    const omega = isSpatialSweep ? 5.6 : 8.2;
    const lead = isSpatialSweep ? 0.14 : 0.065;
    cameraPlan.steps.push({
      triggerTime: currRaw.t - lead,
      omega,
      dx,
      dy,
      dz: currF.z - prevF.z,
    });
    prevF = currF;
  }

  // Wide poster showcase pullback + Director's In-Shot Stage 2 Cut / Phrase-Tail Micro-Drop!
  const heroWordView = wordViews.find((w) => w.isHero) || wordViews[wordViews.length - 1] || null;
  let holdStageCutTime = heroWordView
    ? heroWordView.startTime
    : (shot.startTime + Math.max(0.45, (shot.endTime - shot.startTime) * 0.48));

  if (!layout.compactMode) {
    const shotDur = Math.max(0.2, shot.endTime - shot.startTime);
    if (shotHold >= 0.25 && shotDur >= 2.2) {
      // Lv.3 Long-Hold Stage 2 Director Wide Reveal Cut: Pull back from Stage 1 Macro Close-Up to Grand Wide Poster Stage!
      const lastKfT = rawCamKeyframes.length > 0 ? rawCamKeyframes[rawCamKeyframes.length - 1].t : shot.startTime;
      holdStageCutTime = clamp(
        Math.max(shot.startTime + shotDur * 0.52, lastKfT + 0.12),
        shot.startTime + 1.05,
        shot.endTime - 1.15,
      );
      const widePosterZoom = clamp(fullFitZoom * (0.93 - shotHold * 0.04), 0.66, 1.00);
      cameraPlan.steps.push({
        triggerTime: holdStageCutTime,
        omega: 4.5,
        dx: bcx - prevF.x,
        dy: bcy - prevF.y,
        dz: widePosterZoom - prevF.z,
      });
      prevF = { x: bcx, y: bcy, z: widePosterZoom };
      heroOnsetTimes.push(holdStageCutTime);
    } else if (rawCamKeyframes.length >= 1) {
      // Lv.1 & Lv.2 Normal/Chorus Phrase-Tail Micro-Drop: When the last word sustains >= 0.42s before the cut,
      // glide back into a poised full-composition poster framing and fire a subtle tail climax!
      const last = rawCamKeyframes[rawCamKeyframes.length - 1];
      const tailHoldSpan = shot.endTime - last.t;
      if (tailHoldSpan >= 0.55) {
        const tailCutT = clamp(last.t + Math.min(0.28, tailHoldSpan * 0.35), shot.startTime + 0.40, shot.endTime - 0.28);
        const posterZoom = clamp(fullFitZoom * (0.97 - (shotFlair - 0.40) * 0.06), 0.74, 1.02);
        cameraPlan.steps.push({
          triggerTime: tailCutT,
          omega: 4.2,
          dx: bcx - prevF.x,
          dy: bcy - prevF.y,
          dz: posterZoom - prevF.z,
        });
        prevF = { x: bcx, y: bcy, z: posterZoom };
        if (!heroWordView) holdStageCutTime = tailCutT;
      }
    }
  }

  // ==========================================================================
  // Director's Multi-Beat Theatrical Stage (3 Rotating Variations Across ALL Shots!)
  //   Variation 0 ('echo-cascade'): Symmetric Hollow-Outline Acoustic Wings / 4-Tier Cascade
  //   Variation 1 ('spotlight-sweep'): Volumetric Theatre Spotlight Beams + Live Glyph Refraction
  //   Variation 2 ('wireframe-aperture'): 3D Parallax Holographic Wireframe Twin + Anamorphic Cinema Rails
  // Rhythm-Gated by `shotFlair` (Lv.1 Hero-Focused, Lv.2 Chorus Accent, Lv.3 Full Theatrical Hold).
  // 100% pure deterministic function of (t, audio) using pre-baked sprite batches.
  // ==========================================================================
  const holdTheaterView = (() => {
    if (layout.compactMode) {
      return {
        variation: -1,
        cutTime: holdStageCutTime,
        update() { return { beamActive: false, beamX: 0, beamRadius: 0, stage2P: 0 }; },
      };
    }

    const isFullHold = shotHold >= 0.25;
    const isChorusFlair = shotFlair >= 0.58;
    const variation = shot.index % 3;
    const stageW = Math.max(240, b.maxX - b.minX);
    const stageH = Math.max(110, b.maxY - b.minY);
    // Subtle Stage 2 / Hero Climax Anamorphic Flash at composition center
    const cutFlare = new PIXI.Sprite(sharedTextures.flare);
    cutFlare.anchor.set(0.5);
    cutFlare.blendMode = 'add';
    bindTint(cutFlare, 'goldTint');
    cutFlare.position.set(bcx, bcy);
    cutFlare.visible = false;
    flareLayer.addChild(cutFlare);

    function evalCutFlare(t, audioPulse) {
      const dt = t - holdStageCutTime;
      const flareDur = isFullHold ? 1.03 : 0.68;
      if (dt > -0.06 && dt < flareDur - 0.06) {
        const p = (dt + 0.06) / flareDur;
        const env = Math.sin(clamp01(p) * Math.PI) * Math.pow(1 - clamp01(p), 0.75);
        cutFlare.visible = env > 0.015;
        cutFlare.width = safeW * (0.48 + p * 0.52);
        cutFlare.height = clamp(stageH * (isFullHold ? 0.45 : 0.32), 34, 105) * (0.65 + env * 0.50 + audioPulse * 0.2);
        cutFlare.alpha = env * (isFullHold ? 0.42 : 0.24) * shotFlair;
      } else {
        cutFlare.visible = false;
      }
    }

    if (variation === 0) {
      // ----------------------------------------------------------------------
      // VARIATION 0: 'echo-cascade' (主词声波叠影翼 / 立体叠影声波瀑布)
      // - Lv.1/Lv.2 Normal & Chorus shots: Focused ±1 (or ±2 on short hooks) hollow-outline
      //   wings exclusively on the Hero word so adjacent rows stay 100% clean & legible!
      // - Lv.3 Long-Hold shots: Full 4-tier symmetric cascade across Hero & main words.
      // ----------------------------------------------------------------------
      const allTierSpecs = [
        { sign: -1, rank: 1, role: 'goldTint', alphaBase: isFullHold ? 0.44 : 0.38, scaleMul: 0.985 },
        { sign: 1, rank: 1, role: isFullHold ? 'goldTint' : 'cyanTint', alphaBase: isFullHold ? 0.44 : 0.36, scaleMul: 0.985 },
        { sign: -1, rank: 2, role: 'cyanTint', alphaBase: 0.28, scaleMul: 0.965 },
        { sign: 1, rank: 2, role: 'roseTint', alphaBase: 0.28, scaleMul: 0.965 },
      ];
      const useFourTiers = isFullHold || (isChorusFlair && shot.totalWords <= 3);
      const tierSpecs = useFourTiers ? allTierSpecs : allTierSpecs.slice(0, 2);
      const cascadeWords = [];

      for (let wi = 0; wi < wordViews.length; wi += 1) {
        const wv = wordViews[wi];
        if (wv.isAdLib) continue;
        if (isFullHold) {
          if (!wv.isHero && !wv.isSemiHero && !wv.isFirstWord && wordViews.length > 2) continue;
        } else {
          // In regular multi-word lines, focus the echo wings strictly on the Hero word!
          if (!wv.isHero && !(isChorusFlair && wordViews.length <= 2 && wv.isFirstWord)) continue;
        }

        // Normal vector perpendicular to the word's baseline
        const normX = -wv.sinA;
        const normY = wv.cosA;
        const tiers = [];

        for (let ti = 0; ti < tierSpecs.length; ti += 1) {
          const ts = tierSpecs[ti];
          const tCont = new PIXI.Container();
          tCont.position.set(wv.centerX, wv.centerY);
          tCont.rotation = wv.wordAngle;
          tCont.visible = false;
          holdTheaterLayer.addChild(tCont);

          const sprites = [];
          for (let gi = 0; gi < wv.glyphs.length; gi += 1) {
            const gl = wv.glyphs[gi];
            const gChar = layout.rows[wv.rowIdx].items.find((it) => Math.abs(it.x - wv.centerX) < 1 && Math.abs(it.y - wv.centerY) < 1)?.seg.graphemes[gi]?.char || 'o';
            const outBaked = grabGlyphTex(gChar, wv.isHero ? 800 : 700, wv.fontSize, false, 'outline');
            const sp = new PIXI.Sprite(outBaked.texture);
            sp.anchor.set(0.5);
            bindTint(sp, ts.role, true);
            sp.position.set(gl.relCenterX, 0);
            sp.scale.set(outBaked.scaleFactor * ts.scaleMul);
            sp.visible = false;
            tCont.addChild(sp);
            sprites.push({
              sp,
              baseScale: outBaked.scaleFactor * ts.scaleMul,
              relX: gl.relCenterX,
              charFrac: gl.charFrac,
              appearTime: gl.appearTime,
            });
          }
          tiers.push({
            container: tCont,
            sign: ts.sign,
            rank: ts.rank,
            alphaBase: ts.alphaBase,
            sprites,
          });
        }

        const nextWordT = wi + 1 < wordViews.length ? wordViews[wi + 1].startTime : null;
        cascadeWords.push({
          wv,
          nextWordT,
          normX,
          normY,
          stepDist: isFullHold
            ? clamp(wv.height * 0.54, 24, 56)
            : clamp(wv.height * (isChorusFlair ? 0.42 : 0.34), 16, 38),
          tiers,
        });
      }

      return {
        variation,
        cutTime: holdStageCutTime,
        update(t, elapsed, audioLevel, audioPulse, heroKick, evalFeather) {
          evalCutFlare(t, audioPulse);
          const stage2P = easeCinemaOut(clamp01((t - (holdStageCutTime - (isFullHold ? 0.45 : 0.15))) / (isFullHold ? 0.85 : 0.45)));
          const earlyEnv = easeSmoothInOut(clamp01(elapsed / 0.38));

          for (let ci = 0; ci < cascadeWords.length; ci += 1) {
            const cw = cascadeWords[ci];
            const wv = cw.wv;
            if (t < wv.startTime - 0.02) {
              for (let ti = 0; ti < cw.tiers.length; ti += 1) cw.tiers[ti].container.visible = false;
              continue;
            }
            const wElapsed = Math.max(0, t - wv.startTime);
            const wordUnfold = easeCinemaOut(clamp01(wElapsed / (isFullHold ? 0.55 : 0.36)));
            const wordPastP = cw.nextWordT !== null
              ? easeSmoothInOut(clamp01((t - (cw.nextWordT - 0.04)) / 0.45))
              : 0;
            // Keep theatrical echo wings rich & alive across the whole shot (only a subtle 18% settle after Hero finishes!)
            const pastWingFade = 1 - wordPastP * 0.18;
            const regularSettle = isFullHold ? 1.0 : (0.76 + 0.24 * Math.exp(-Math.max(0, wElapsed - 0.35) * 0.70));
            const expand = wordUnfold * (0.42 + 0.58 * stage2P + heroKick * 0.22 + audioPulse * 0.18) * regularSettle;

            for (let ti = 0; ti < cw.tiers.length; ti += 1) {
              const tr = cw.tiers[ti];
              const breathAmp = (isFullHold ? (6 + 7 * stage2P) : (4.0 + 4.0 * stage2P)) * (1 - wordPastP * 0.22);
              const breath = Math.sin(t * 2.7 - tr.rank * 0.85 + tr.sign * 0.6) * breathAmp;
              const dist = tr.sign * (tr.rank * cw.stepDist * expand + breath);
              const shear = Math.cos(t * 2.0 + tr.sign * 1.1) * (isFullHold ? 7 : 5.0) * tr.rank * expand;
              const tx = wv.centerX + cw.normX * dist + wv.cosA * shear;
              const ty = wv.centerY + cw.normY * dist + wv.sinA * shear;
              const ef = evalFeather(tx, ty);
              const tierAlpha = earlyEnv * tr.alphaBase * regularSettle * pastWingFade * (0.52 + 0.48 * stage2P + audioLevel * 0.22 + heroKick * 0.22) * ef * shotFlair;

              tr.container.visible = tierAlpha > 0.015;
              if (!tr.container.visible) continue;
              tr.container.position.set(tx, ty);
              tr.container.alpha = clamp(tierAlpha, 0, isFullHold ? 0.80 : 0.68);

              for (let gi = 0; gi < tr.sprites.length; gi += 1) {
                const gs = tr.sprites[gi];
                const gDt = t - (gs.appearTime + tr.rank * 0.035);
                if (gDt <= 0) {
                  gs.sp.visible = false;
                  continue;
                }
                gs.sp.visible = true;
                const gp = easeCinemaOut(clamp01(gDt / 0.30));
                const waveY = Math.sin(t * 4.0 - gs.charFrac * 4.2 - tr.rank * 0.7) * (isFullHold ? (3.5 + 4.5 * stage2P) : 3.2) * (1 - wordPastP * 0.25);
                gs.sp.position.set(gs.relX * (1 + stage2P * (isFullHold ? 0.06 : 0.035) * tr.rank), waveY);
                const sc = gs.baseScale * (0.88 + 0.12 * gp + audioPulse * 0.05);
                gs.sp.scale.set(sc);
                gs.sp.alpha = gp;
              }
            }
          }
          return { beamActive: false, beamX: 0, beamRadius: 0, stage2P };
        },
      };
    }

    if (variation === 1) {
      // ----------------------------------------------------------------------
      // VARIATION 1: 'spotlight-sweep' (顶部多机位单句锁定锚点 · 连续摇臂追光灯)
      // - Picks 1 of 5 overhead truss anchor positions along the top of the stage
      //   deterministically via `shot.seed` (Top-Left, Mid-Left, Center, Mid-Right, Top-Right).
      // - LOCKED ANCHOR RULE: Once chosen for this shot, `(rigOriginX, rigOriginY)` NEVER
      //   changes until the shot finishes! The beam pivots around its top nozzle `(0.5, 0.04)`
      //   strictly by rotating `beamMain.rotation` along a smooth C-infinity pendulum arc!
      // ----------------------------------------------------------------------
      const TOP_RIG_SLOTS = [-0.46, -0.23, 0.0, 0.23, 0.46];
      const mainSlotIdx = shot.seed % TOP_RIG_SLOTS.length;
      const subSlotIdx = (mainSlotIdx + 2 + ((shot.seed >>> 4) % 2)) % TOP_RIG_SLOTS.length;
      const rigOriginX = bcx + TOP_RIG_SLOTS[mainSlotIdx] * stageW;
      // Mount the spotlight truss high at the stage ceiling so the cone always streams down from the top edge (never floating mid-screen!)
      const rigOriginY = Math.min(b.minY - safeH * 0.54, bcy - safeH * 0.64);
      const subOriginX = bcx + TOP_RIG_SLOTS[subSlotIdx] * stageW;
      const subOriginY = rigOriginY;

      const beamMain = new PIXI.Sprite(sharedTextures.spotlight);
      beamMain.anchor.set(0.5, 0.02);
      beamMain.position.set(rigOriginX, rigOriginY);
      beamMain.blendMode = 'add';
      bindTint(beamMain, 'goldTint');
      beamMain.visible = false;

      const beamSub = new PIXI.Sprite(sharedTextures.spotlight);
      beamSub.anchor.set(0.5, 0.02);
      beamSub.position.set(subOriginX, subOriginY);
      beamSub.blendMode = 'add';
      bindTint(beamSub, 'cyanTint');
      beamSub.visible = false;

      const floorGlint = new PIXI.Sprite(sharedTextures.flare);
      floorGlint.anchor.set(0.5);
      floorGlint.blendMode = 'add';
      floorGlint.tint = 0xffffff;
      floorGlint.visible = false;

      const floorStar = new PIXI.Sprite(sharedTextures.star);
      floorStar.anchor.set(0.5);
      floorStar.blendMode = 'add';
      bindTint(floorStar, 'goldTint');
      floorStar.visible = false;

      holdTheaterLayer.addChild(beamSub, beamMain, floorGlint, floorStar);

      const sweepSpan = Math.max(safeW * 0.28, stageW * 0.54);
      const beamRadius = clamp(stageW * (isFullHold ? 0.21 : 0.18), 90, 180);
      const dyTruss = Math.max(220, bcy - rigOriginY);

      return {
        variation,
        cutTime: holdStageCutTime,
        update(t, elapsed, audioLevel, audioPulse, heroKick) {
          evalCutFlare(t, audioPulse);
          const stage2P = easeCinemaOut(clamp01((t - (holdStageCutTime - 0.35)) / 0.75));
          const shotRemain = Math.max(0, shot.endTime - t);
          const enterEnv = easeSmoothInOut(clamp01(elapsed / 0.38));
          const exitEnv = easeSmoothInOut(clamp01(shotRemain / 0.28));
          const env = enterEnv * exitEnv * shotFlair;

          // Smooth C-infinity sinusoidal aim trajectory along the lyric stage (ZERO discrete jumps!)
          const sweepSpeed = isFullHold ? 1.08 : 1.26;
          const sweepPhase = elapsed * sweepSpeed + (shot.seed % 11) * 0.48;
          const aimX = bcx + Math.sin(sweepPhase) * sweepSpan;
          const subAimX = bcx + Math.cos(sweepPhase * 0.78 + 1.5) * (sweepSpan * 0.82);

          // Pure angular rotation around the LOCKED top truss anchors (rigOriginX, rigOriginY)
          const dxMain = aimX - rigOriginX;
          const mainRot = Math.atan2(-dxMain, dyTruss);
          const distMain = Math.hypot(dxMain, dyTruss);

          const dxSub = subAimX - subOriginX;
          const subRot = Math.atan2(-dxSub, dyTruss);
          const distSub = Math.hypot(dxSub, dyTruss);

          const alphaGain = isFullHold ? 1.0 : (isChorusFlair ? 0.84 : 0.70);
          const mainAlpha = env * alphaGain * (0.25 + 0.20 * stage2P + audioLevel * 0.12 + heroKick * 0.14);
          const subAlpha = env * alphaGain * (isFullHold ? 1.0 : 0.60) * (0.14 + 0.15 * stage2P + audioPulse * 0.12);

          beamMain.visible = mainAlpha > 0.015;
          beamMain.rotation = mainRot;
          beamMain.width = beamRadius * (2.45 + stage2P * 0.45 + audioPulse * 0.24);
          beamMain.height = Math.max(safeH * 1.45, distMain * 1.72);
          beamMain.alpha = clamp(mainAlpha, 0, isFullHold ? 0.54 : 0.42);

          beamSub.visible = subAlpha > 0.015;
          beamSub.rotation = subRot;
          beamSub.width = beamRadius * (1.90 + stage2P * 0.34);
          beamSub.height = Math.max(safeH * 1.38, distSub * 1.68);
          beamSub.alpha = clamp(subAlpha, 0, isFullHold ? 0.38 : 0.25);

          // Smooth floor glint where the rotating beam axis intersects the lyric centerline (aimX, bcy)
          floorGlint.visible = mainAlpha > 0.02;
          floorGlint.position.set(aimX, bcy + stageH * 0.16);
          floorGlint.width = beamRadius * (1.75 + audioPulse * 0.38);
          floorGlint.height = (isFullHold ? 28 : 19) + stage2P * 14 + heroKick * 12;
          floorGlint.alpha = clamp(mainAlpha * 0.82, 0, 0.45);

          floorStar.visible = mainAlpha > 0.02;
          floorStar.position.set(aimX, bcy - stageH * 0.14);
          const stSize = (isFullHold ? 24 : 18) + stage2P * 10 + audioPulse * 8;
          floorStar.width = stSize;
          floorStar.height = stSize;
          floorStar.rotation = elapsed * 1.4;
          floorStar.alpha = clamp(mainAlpha * 1.12, 0, 0.68);

          return {
            beamActive: mainAlpha > 0.015,
            beamX: aimX,
            beamRadius,
            stage2P,
          };
        },
      };
    }

    // ------------------------------------------------------------------------
    // VARIATION 2: 'wireframe-aperture' (主词 3D 视差全息双生线框 + 变形宽银幕微画幅轨)
    // - Lv.1/Lv.2 Normal & Chorus shots: Crisp gold/cyan 3D parallax wireframe twins
    //   behind the Hero & Semi-Hero words (plus widescreen light-rails on chorus/hooks).
    // - Lv.3 Long-Hold shots: Full-stage 3D wireframe twin across all words + cinema rails.
    // ------------------------------------------------------------------------
    const wireFront = new PIXI.Container();
    const wireBack = new PIXI.Container();
    wireFront.visible = false;
    wireBack.visible = false;
    holdTheaterLayer.addChild(wireBack, wireFront);

    const wireGlyphs = [];
    for (let ri = 0; ri < layout.rows.length; ri += 1) {
      const row = layout.rows[ri];
      for (let wi = 0; wi < row.items.length; wi += 1) {
        const wb = row.items[wi];
        if (wb.isAdLib) continue;
        // In regular dense lines, keep 3D wireframe focused on Hero, Semi-Hero, or short 1-3 word lines
        if (!isFullHold && !wb.isHero && !wb.isSemiHero && shot.totalWords > 3) continue;
        const wvIdx = wordViews.findIndex((w) => Math.abs(w.centerX - wb.x) < 1 && Math.abs(w.centerY - wb.y) < 1);
        if (wvIdx < 0) continue;
        const wv = wordViews[wvIdx];
        const nextWordT = wvIdx + 1 < wordViews.length ? wordViews[wvIdx + 1].startTime : null;
        const chars = wb.seg.graphemes;
        for (let gi = 0; gi < wv.glyphs.length; gi += 1) {
          const gl = wv.glyphs[gi];
          const ch = chars[gi]?.char || 'o';
          const outBaked = grabGlyphTex(ch, wb.weight, wb.fontSize, wb.italic, 'outline');

          const spF = new PIXI.Sprite(outBaked.texture);
          spF.anchor.set(0.5);
          bindTint(spF, 'goldTint', true);
          spF.position.set(gl.worldBaseX, gl.worldBaseY);
          spF.rotation = wv.wordAngle;
          spF.scale.set(outBaked.scaleFactor);
          spF.visible = false;
          wireFront.addChild(spF);

          const spB = new PIXI.Sprite(outBaked.texture);
          spB.anchor.set(0.5);
          bindTint(spB, 'cyanTint', true);
          spB.position.set(gl.worldBaseX, gl.worldBaseY);
          spB.rotation = wv.wordAngle;
          spB.scale.set(outBaked.scaleFactor);
          spB.visible = false;
          wireBack.addChild(spB);

          wireGlyphs.push({
            spF,
            spB,
            wx: gl.worldBaseX,
            wy: gl.worldBaseY,
            baseScale: outBaked.scaleFactor,
            appearTime: gl.appearTime,
            nextWordT,
            charFrac: gl.charFrac,
          });
        }
      }
    }

    // Top & Bottom Anamorphic Cinema Aperture Light-Rails (enabled on Long-Hold & Lv.2 Chorus/Hook shots)
    const showApertureRails = isFullHold || isChorusFlair;
    const railTop = new PIXI.Sprite(sharedTextures.streak);
    const railBot = new PIXI.Sprite(sharedTextures.streak);
    const reticleTop = new PIXI.Sprite(sharedTextures.star);
    const reticleBot = new PIXI.Sprite(sharedTextures.star);
    for (const r of [railTop, railBot]) {
      r.anchor.set(0.5);
      r.blendMode = 'add';
      bindTint(r, 'goldTint');
      r.visible = false;
      holdTheaterLayer.addChild(r);
    }
    for (const st of [reticleTop, reticleBot]) {
      st.anchor.set(0.5);
      st.blendMode = 'add';
      st.tint = 0xffffff;
      st.visible = false;
      holdTheaterLayer.addChild(st);
    }

    const railW = clamp(stageW * 1.15, safeW * 0.48, safeW * 0.86);
    const railHalfH = clamp(stageH * 0.60 + 32, 92, safeH * 0.37);

    return {
      variation,
      cutTime: holdStageCutTime,
      update(t, elapsed, audioLevel, audioPulse, heroKick, evalFeather) {
        evalCutFlare(t, audioPulse);
        const stage2P = easeCinemaOut(clamp01((t - (holdStageCutTime - (isFullHold ? 0.45 : 0.18))) / (isFullHold ? 0.85 : 0.48)));
        const env = easeSmoothInOut(clamp01(elapsed / 0.36)) * shotFlair;

        // 3D Orbital Parallax separation between solid text and dual wireframe twins
        const maxDx = isFullHold ? 24 : (isChorusFlair ? 15 : 11);
        const maxDy = isFullHold ? 15 : (isChorusFlair ? 9.5 : 7);
        const sepAmp = (0.42 + 0.58 * stage2P + heroKick * 0.28 + audioPulse * 0.22) * shotFlair;
        const dxF = Math.cos(elapsed * 1.85) * maxDx * sepAmp;
        const dyF = Math.sin(elapsed * 2.30) * maxDy * sepAmp;
        const dxB = -dxF * 0.82;
        const dyB = -dyF * 0.82;

        const wfAlpha = env * (0.36 + 0.36 * stage2P + audioLevel * 0.18 + heroKick * 0.16);
        wireFront.visible = wfAlpha > 0.015;
        wireBack.visible = wfAlpha > 0.015;

        if (wireFront.visible) {
          wireFront.alpha = clamp(wfAlpha, 0, isFullHold ? 0.78 : 0.62);
          wireBack.alpha = clamp(wfAlpha * 0.78, 0, isFullHold ? 0.58 : 0.46);
          for (let i = 0; i < wireGlyphs.length; i += 1) {
            const wg = wireGlyphs[i];
            const dt = t - (wg.appearTime + 0.03);
            if (dt <= 0) {
              wg.spF.visible = false;
              wg.spB.visible = false;
              continue;
            }
            const ef = evalFeather(wg.wx, wg.wy);
            if (ef <= 0.01) {
              wg.spF.visible = false;
              wg.spB.visible = false;
              continue;
            }
            wg.spF.visible = true;
            wg.spB.visible = true;
            const gp = easeCinemaOut(clamp01(dt / 0.28));
            const wgPastP = wg.nextWordT !== null
              ? easeSmoothInOut(clamp01((t - (wg.nextWordT - 0.04)) / 0.45))
              : 0;
            // Keep 3D wireframe twin vivid & sculptural (only a gentle 20% settle after word finishes)
            const pastWireFade = 1 - wgPastP * 0.20;
            const pastSepScale = 1 - wgPastP * 0.18;
            const wave = Math.sin(t * 3.4 - wg.charFrac * 3.6) * (isFullHold ? 5.0 : 3.5) * sepAmp * pastSepScale;
            wg.spF.position.set(wg.wx + dxF * pastSepScale, wg.wy + dyF * pastSepScale + wave);
            wg.spB.position.set(wg.wx + dxB * pastSepScale, wg.wy + dyB * pastSepScale - wave * 0.7);
            const scF = wg.baseScale * (1.025 + 0.045 * stage2P * pastSepScale + audioPulse * 0.03);
            const scB = wg.baseScale * (0.965 - 0.025 * stage2P * pastSepScale);
            wg.spF.scale.set(scF);
            wg.spB.scale.set(scB);
            wg.spF.alpha = gp * ef * pastWireFade;
            wg.spB.alpha = gp * ef * pastWireFade;
          }
        }

        // Anamorphic Cinema Aperture Light-Rails glide in on Long-Hold & Chorus/Hook shots
        if (showApertureRails) {
          const railGain = isFullHold ? 1.0 : 0.72;
          const railAlpha = env * railGain * (0.24 + 0.58 * stage2P + audioPulse * 0.16);
          const topY = bcy - railHalfH;
          const botY = bcy + railHalfH;
          const efTop = evalFeather(bcx, topY);
          const efBot = evalFeather(bcx, botY);

          railTop.visible = railAlpha * efTop > 0.015;
          railBot.visible = railAlpha * efBot > 0.015;
          const slideX = (1 - stage2P) * 70;
          railTop.position.set(bcx - slideX, topY);
          railBot.position.set(bcx + slideX, botY);
          railTop.width = railW * (0.45 + 0.55 * stage2P);
          railBot.width = railW * (0.45 + 0.55 * stage2P);
          railTop.height = isFullHold ? 18 : 14;
          railBot.height = isFullHold ? 18 : 14;
          railTop.alpha = clamp(railAlpha * efTop, 0, isFullHold ? 0.85 : 0.62);
          railBot.alpha = clamp(railAlpha * efBot, 0, isFullHold ? 0.85 : 0.62);

          const retOffset = Math.sin(elapsed * 1.45) * (railW * 0.36 * stage2P);
          reticleTop.visible = railTop.visible;
          reticleBot.visible = railBot.visible;
          reticleTop.position.set(bcx + retOffset, topY);
          reticleBot.position.set(bcx - retOffset, botY);
          const rSz = (isFullHold ? 22 : 17) + stage2P * 8 + audioPulse * 7;
          reticleTop.width = rSz;
          reticleTop.height = rSz;
          reticleBot.width = rSz;
          reticleBot.height = rSz;
          reticleTop.rotation = elapsed * 1.2;
          reticleBot.rotation = -elapsed * 1.2;
          reticleTop.alpha = railTop.alpha;
          reticleBot.alpha = railBot.alpha;
        } else {
          railTop.visible = false;
          railBot.visible = false;
          reticleTop.visible = false;
          reticleBot.visible = false;
        }

        return { beamActive: false, beamX: 0, beamRadius: 0, stage2P };
      },
    };
  })();

  // ==========================================================================
  // Luminous Magnetic Focal Guide Particles (Clearly Visible, Luxury Minimal!)
  // - Lead Guiding Comet (bright pinpoint star + soft golden halo)
  // - Curved Silk Filament Beam (8 tapered streak segments along Bezier arc!)
  // - 14 Crisp Magnetic Pearl Motes streaming gracefully into each new word/syllable
  // 100% analytic pure function of `t` (zero clutter, zero noisy confetti).
  // ==========================================================================
  const guideParticleView = (() => {
    const holder = new PIXI.Container();
    const activeGuideKfs = guideKeyframes.length > 0 ? guideKeyframes : rawCamKeyframes;
    if (layout.compactMode || activeGuideKfs.length === 0) {
      return { update() {} };
    }
    fxLayer.addChild(holder);

    const kfs = activeGuideKfs;
    const rng = createRng(shot.seed ^ 0x3c6ef372);
    const entryStartX = kfs[0].x - flowDx * clamp(safeW * 0.14, 90, 175);
    const entryStartY = kfs[0].y - flowDy * clamp(safeH * 0.10, 44, 92) - 44;

    function evalGuidePos(st) {
      const first = kfs[0];
      const introStart = first.t - 0.20;
      const introEnd = first.t + 0.18;
      if (st <= introEnd) {
        const u = easeCinemaOut(clamp01((st - introStart) / Math.max(0.08, introEnd - introStart)));
        const inv = 1 - u;
        const cpx = (entryStartX + first.x) * 0.5 - flowDy * 46;
        const cpy = (entryStartY + first.y) * 0.5 + flowDx * 34 - 30;
        const x = inv * inv * entryStartX + 2 * inv * u * cpx + u * u * first.x;
        const y = inv * inv * entryStartY + 2 * inv * u * cpy + u * u * first.y;
        return { x, y, rx: first.w * 0.46, ry: first.h * 0.56, moving: Math.max(0.35, 1 - u * 0.65) };
      }

      let idx = 0;
      for (let i = 1; i < kfs.length; i += 1) {
        if (st >= kfs[i].t - 0.20) idx = i;
        else break;
      }

      const curr = kfs[idx];
      if (idx > 0) {
        const prev = kfs[idx - 1];
        const flyStart = curr.t - 0.20;
        const flyEnd = curr.t + 0.12;
        if (st < flyEnd) {
          const u = easeCinemaOut(clamp01((st - flyStart) / Math.max(0.06, flyEnd - flyStart)));
          const inv = 1 - u;
          const dx = curr.x - prev.x;
          const dy = curr.y - prev.y;
          const dist = Math.hypot(dx, dy);
          const bowSign = (idx % 2 === 0) ? 1 : -1;
          const bow = clamp(dist * 0.28, 22, 84) * bowSign;
          const nx = dist > 1 ? (-dy / dist) : 0;
          const ny = dist > 1 ? (dx / dist) : -1;
          const cpx = (prev.x + curr.x) * 0.5 + nx * bow;
          const cpy = (prev.y + curr.y) * 0.5 + ny * bow;
          const x = inv * inv * prev.x + 2 * inv * u * cpx + u * u * curr.x;
          const y = inv * inv * prev.y + 2 * inv * u * cpy + u * u * curr.y;
          const rx = prev.w * 0.44 * inv + curr.w * 0.46 * u;
          const ry = prev.h * 0.54 * inv + curr.h * 0.56 * u;
          return { x, y, rx, ry, moving: Math.sin(u * Math.PI) };
        }
      }

      // Smooth perimeter glide -> seamlessly expands into elegant Figure-8 Lissajous Star-Trail during long holds!
      const holdDt = st - curr.t;
      const isLongHold = (shot.holdIntensity || 0) > 0.14 || holdDt > 0.85;
      const roamBlend = isLongHold ? easeSmoothInOut(clamp01((holdDt - 0.30) / 0.85)) : 0;

      const tightAng = holdDt * 1.95 + idx * 1.8;
      const tightX = curr.x + Math.cos(tightAng) * (curr.w * 0.42 + 12);
      const tightY = curr.y + Math.sin(tightAng) * (curr.h * 0.48 + 10);

      if (roamBlend <= 0.001) {
        return { x: tightX, y: tightY, rx: curr.w * 0.46, ry: curr.h * 0.56, moving: 0.22 };
      }

      const lissAng = holdDt * 1.28 + idx * 1.4;
      const lissRx = Math.max(curr.w * 0.64, safeW * 0.24);
      const lissRy = Math.max(curr.h * 0.92, safeH * 0.17);
      const lissX = curr.x + Math.sin(lissAng) * lissRx;
      const lissY = curr.y + Math.sin(lissAng * 2.0) * lissRy * 0.62;

      const x = tightX + (lissX - tightX) * roamBlend;
      const y = tightY + (lissY - tightY) * roamBlend;
      return {
        x,
        y,
        rx: curr.w * (0.46 + roamBlend * 0.22),
        ry: curr.h * (0.56 + roamBlend * 0.24),
        moving: 0.22 + roamBlend * 0.48,
      };
    }

    // 1. Curved Luminous Silk Ribbon (8 pre-baked streak segments connecting 9 trail points)
    const TRAIL_PTS = 9;
    const ribbonSegs = [];
    for (let k = 0; k < TRAIL_PTS - 1; k += 1) {
      const segSp = new PIXI.Sprite(sharedTextures.streak);
      segSp.anchor.set(0.5);
      segSp.blendMode = 'add';
      bindTint(segSp, k < 3 ? 'accentBright' : 'accent');
      segSp.visible = false;
      holder.addChild(segSp);
      ribbonSegs.push({
        sprite: segSp,
        thickness: clamp(6.5 - k * 0.65, 2.0, 6.5),
        fade: Math.pow(1 - k / (TRAIL_PTS - 1), 1.25),
      });
    }

    // 2. Lead Comet Aura + Crisp Pinpoint Core + 7 Graded Luminous Tail Pearls
    const headHalo = new PIXI.Sprite(sharedTextures.mote);
    headHalo.anchor.set(0.5);
    headHalo.blendMode = 'add';
    bindTint(headHalo, 'accentSoftGlow');
    headHalo.visible = false;
    holder.addChild(headHalo);

    const trailNodes = [];
    for (let k = 0; k < TRAIL_PTS; k += 1) {
      const isHead = k === 0;
      const sp = new PIXI.Sprite(isHead ? sharedTextures.star : sharedTextures.mote);
      sp.anchor.set(0.5);
      sp.blendMode = 'add';
      bindTint(sp, isHead ? 'peakColor' : (k <= 3 ? 'accentBright' : 'accent'));
      const sz = isHead ? 24 : clamp(15 - k * 1.4, 4.5, 14);
      sp.width = sz;
      sp.height = sz;
      sp.visible = false;
      holder.addChild(sp);
      trailNodes.push({
        sprite: sp,
        lag: k * 0.025,
        baseSize: sz,
        isHead,
        fade: Math.pow(1 - k / TRAIL_PTS, 1.3),
      });
    }

    // 3. 14 Crisp Magnetic Pearl Motes streaming gracefully into the newly emerging word
    const motes = [];
    const MOTE_COUNT = 14;
    for (let i = 0; i < MOTE_COUNT; i += 1) {
      const isMicroStar = i % 4 === 0;
      const sp = new PIXI.Sprite(isMicroStar ? sharedTextures.star : sharedTextures.mote);
      sp.anchor.set(0.5);
      sp.blendMode = 'add';
      bindTint(sp, i % 3 === 0 ? 'peakColor' : (i % 2 === 0 ? 'accentInk' : 'accentLite'));
      const sz = isMicroStar ? (11 + rng() * 5) : (7.5 + rng() * 6.5);
      sp.width = sz;
      sp.height = sz;
      sp.visible = false;
      holder.addChild(sp);
      motes.push({
        sprite: sp,
        baseSize: sz,
        isMicroStar,
        lag: 0.030 + (i / MOTE_COUNT) * 0.145,
        angle0: (i / MOTE_COUNT) * Math.PI * 2 + rng() * 0.45,
        orbitSpeed: (i % 2 === 0 ? 1 : -1) * (1.05 + rng() * 0.75),
        radScale: 0.75 + rng() * 0.55,
        phase: rng() * Math.PI * 2,
      });
    }

    const sampledPts = new Array(TRAIL_PTS);

    return {
      update(t, elapsed, audioLevel, audioPulse, kick, evalFeather) {
        const enter = easeCinemaOut(clamp01((elapsed + 0.03) / 0.20));
        if (enter <= 0.01) {
          holder.visible = false;
          return;
        }
        holder.visible = true;

        for (let k = 0; k < TRAIL_PTS; k += 1) {
          sampledPts[k] = evalGuidePos(t - trailNodes[k].lag);
        }

        // Update luminous silk filament segments between consecutive trail points
        for (let k = 0; k < ribbonSegs.length; k += 1) {
          const rs = ribbonSegs[k];
          const p0 = sampledPts[k];
          const p1 = sampledPts[k + 1];
          const dx = p1.x - p0.x;
          const dy = p1.y - p0.y;
          const len = Math.hypot(dx, dy);
          const mx = (p0.x + p1.x) * 0.5;
          const my = (p0.y + p1.y) * 0.5;
          const ef = evalFeather(mx, my);
          const segEnergy = clamp((len / 28) * (0.45 + p0.moving * 0.75), 0.18, 1.0);
          const a = enter * rs.fade * segEnergy * 0.72 * ef;
          rs.sprite.visible = len > 2 && a > 0.015;
          if (rs.sprite.visible) {
            rs.sprite.position.set(mx, my);
            rs.sprite.rotation = Math.atan2(dy, dx);
            rs.sprite.width = len * 1.48;
            rs.sprite.height = rs.thickness * (0.85 + p0.moving * 0.35);
            rs.sprite.alpha = a;
          }
        }

        // Update Lead Comet Head Halo + Core + Trail Pearls
        const headPos = sampledPts[0];
        const headEf = evalFeather(headPos.x, headPos.y);
        const headHaloA = enter * (0.42 + headPos.moving * 0.36 + audioPulse * 0.18 + kick * 0.16) * headEf;
        headHalo.visible = headHaloA > 0.015;
        headHalo.position.set(headPos.x, headPos.y);
        const hhSize = 38 * (0.88 + headPos.moving * 0.32 + audioPulse * 0.16);
        headHalo.width = hhSize;
        headHalo.height = hhSize;
        headHalo.alpha = clamp(headHaloA, 0, 0.88);

        for (let k = 0; k < trailNodes.length; k += 1) {
          const tn = trailNodes[k];
          const pos = sampledPts[k];
          const ef = evalFeather(pos.x, pos.y);
          const energy = 0.62 + pos.moving * 0.45 + audioPulse * 0.18 + kick * 0.18;
          const a = enter * tn.fade * clamp(energy * (tn.isHead ? 0.96 : 0.72), 0, 0.96) * ef;
          tn.sprite.visible = a > 0.015;
          tn.sprite.position.set(pos.x, pos.y);
          const sc = 0.88 + pos.moving * 0.34 + audioPulse * 0.14;
          tn.sprite.width = tn.baseSize * sc;
          tn.sprite.height = tn.baseSize * sc;
          if (tn.isHead) tn.sprite.rotation = elapsed * 1.5;
          tn.sprite.alpha = a;
        }

        // Update 14 Magnetic Pearl Motes streaming gracefully toward the emerging word
        for (let i = 0; i < motes.length; i += 1) {
          const m = motes[i];
          const anchor = evalGuidePos(t - m.lag);
          const ang = m.angle0 + elapsed * m.orbitSpeed;
          const spread = 1 - anchor.moving * 0.56;
          const ox = Math.cos(ang) * (anchor.rx * 0.86 + 22) * m.radScale * spread;
          const oy = Math.sin(ang) * (anchor.ry * 0.86 + 18) * m.radScale * spread;
          const mx = anchor.x + ox;
          const my = anchor.y + oy;
          const ef = evalFeather(mx, my);
          const twinkle = 0.58 + 0.42 * Math.sin(elapsed * 2.5 + m.phase);
          const a = enter * twinkle * clamp(0.46 + anchor.moving * 0.44 + audioLevel * 0.16 + kick * 0.16, 0, 0.92) * ef;
          m.sprite.visible = a > 0.015;
          m.sprite.position.set(mx, my);
          const sc = 0.86 + twinkle * 0.28 + anchor.moving * 0.22 + audioPulse * 0.14;
          m.sprite.width = m.baseSize * sc;
          m.sprite.height = m.baseSize * sc;
          if (m.isMicroStar) m.sprite.rotation = elapsed * 0.95 + m.phase;
          m.sprite.alpha = a;
        }
      },
    };
  })();

  container.visible = false;

  return {
    shot,
    layout,
    container,
    motifLayer,
    haloLayer,
    motifView,
    anchorView,
    holdTheaterView,
    guideParticleView,
    heroFlares,
    impactFx,
    heroOnsetTimes,
    cameraPlan,
    wordViews,
    acquiredKeys,
    tintBindings,
    lastThemeVersion: -1,
    destroy() {
      this.haloLayer.filters = null;
      this.container.destroy({ children: true, texture: false });
      glyphCache.releaseKeys(acquiredKeys);
    },
  };
}

// --- Main Exported Factory: createLyricStage --------------------------------

export const LYRIC_STAGE_STYLE = {
  id: 'cinetype',
  name: '影院流光',
  enName: 'CineType',
  description: '电影动态排印 · 丝绸微光与磁吸流光粒子',
};

export function createLyricStage(host, opts) {
  if (!host || typeof host.appendChild !== 'function') {
    throw new Error('createLyricStage requires a valid HTMLElement host.');
  }

  let width = Math.max(1, Math.round(opts?.width ?? 1280));
  let height = Math.max(1, Math.round(opts?.height ?? 720));
  let dpr = clamp(Number(opts?.dpr) || 1, 1, 2);
  let transparent = Boolean(opts?.transparent);
  let lyricScale = clamp(Number(opts?.lyricScale) || 1.0, 0.75, 1.5);
  let bakedGlyphScale = lyricScale;
  let debug = Boolean(opts?.debug);
  let fontFamily = typeof opts?.fontFamily === 'string' && opts.fontFamily.trim()
    ? opts.fontFamily
    : 'sans-serif';
  let safe = normalizeSafe(opts?.safe);

  const theme = {
    ink: opts?.theme?.ink || '#f7efe2',
    accent: opts?.theme?.accent || '#f3c088',
    dim: opts?.theme?.dim || '#8a8278',
    watermark: opts?.theme?.watermark || '',
    motif: opts?.theme?.motif || '',
  };

  const themeColors = {
    ink: parseColorNum(theme.ink, 0xf7efe2),
    accent: parseColorNum(theme.accent, 0xf3c088),
    dim: parseColorNum(theme.dim, 0x8a8278),
    watermark: theme.watermark ? parseColorNum(theme.watermark, 0xf3c088) : null,
    motif: theme.motif ? parseColorNum(theme.motif, 0xf3c088) : null,
    lightSurface: Boolean(opts?.theme?.lightSurface),
    lightMix: opts?.theme?.lightSurface ? 1 : 0,
    wmSolid: 0xf3c088,
    wmOutline: 0xf3c088,
    motifResolved: 0xf3c088,
    hasCustomWm: 0,
    hasCustomMotif: 0,
  };
  Object.assign(themeColors, resolveThemeSnapshot(themeColors));
  let themeFrom = resolveThemeSnapshot(themeColors);
  let themeTargetRaw = {
    ink: themeColors.ink,
    accent: themeColors.accent,
    dim: themeColors.dim,
    watermark: themeColors.watermark,
    motif: themeColors.motif,
    lightSurface: themeColors.lightSurface,
  };
  let themeTarget = resolveThemeSnapshot(themeTargetRaw);
  let themeTweenActive = false;
  let themeTweenStartMs = 0;
  let themeTweenDurMs = 0;
  let themeVersion = 1;
  let currentPalette = computeThemePalette(themeColors);
  let depthTintBindings = [];

  function normalizeSafe(raw) {
    const x0 = clamp(Number.isFinite(raw?.x0) ? raw.x0 : 0.05, 0, 0.45);
    const y0 = clamp(Number.isFinite(raw?.y0) ? raw.y0 : 0.06, 0, 0.45);
    const x1 = clamp(Number.isFinite(raw?.x1) ? raw.x1 : 0.95, x0 + 0.1, 1);
    const y1 = clamp(Number.isFinite(raw?.y1) ? raw.y1 : 0.94, y0 + 0.1, 1);
    return { x0, y0, x1, y1 };
  }

  function getSafePixels() {
    const x0 = width * safe.x0;
    const y0 = height * safe.y0;
    const x1 = width * safe.x1;
    const y1 = height * safe.y1;
    return {
      x0,
      y0,
      x1,
      y1,
      w: Math.max(40, x1 - x0),
      h: Math.max(40, y1 - y0),
      cx: (x0 + x1) * 0.5,
      cy: (y0 + y1) * 0.5,
    };
  }

  const wrapper = document.createElement('div');
  wrapper.style.position = 'relative';
  wrapper.style.width = '100%';
  wrapper.style.height = '100%';
  wrapper.style.overflow = 'hidden';
  wrapper.style.pointerEvents = 'none';

  const canvas = document.createElement('canvas');
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  canvas.style.pointerEvents = 'none';
  wrapper.appendChild(canvas);
  host.appendChild(wrapper);

  const glyphCache = createGlyphCache(() => fontFamily, () => Math.min(2, dpr * Math.max(1, bakedGlyphScale)));

  let disposed = false;
  let rendererReady = false;
  let renderer = null;
  let stage = null;

  let backdropSprite = null;
  let backdropTexture = null;
  let farPlane = null;
  let auroraOrbs = [];
  let viewfinderGfx = null;

  let sceneRoot = null;
  let safeMaskGfx = null;

  let fgBokehPlane = null;
  let bokehParticles = [];
  let stardustStreaks = [];
  let transVeilSprite = null;

  let idleRoot = null;
  let idleLabelSprite = null;
  let idleGfx = null;

  let debugRoot = null;
  let debugSafeGfx = null;
  let debugTextNode = null;

  let sharedTextures = { flare: null, aurora: null, bokeh: null, mote: null, streak: null, star: null, ring: null, spotlight: null };

  let program = compileProgram([]);
  let currentLinesRef = [];
  const shotViewCache = new Map();
  const MAX_CACHED_SHOTS = 12;
  const LOOKAHEAD_SHOTS = 4;
  const GPU_UPLOADS_PER_SLICE = 4;
  let lastRenderArgs = null;

  // 代际令牌 + 受守卫前瞻预载队列：任何换歌/换词/改尺寸/改字体/改外观操作都会立刻推进 programGen 并取消全部旧预载，绝对零串歌
  let programGen = 0;
  let preloadPaused = false;
  let preloadTimer = 0;
  let preloadIsIdle = false;
  let preloadAnchorIdx = 0;
  let lastInCross = false;
  const pendingGpuUploads = [];
  const uploadedSources = new WeakSet();

  function cancelPreload() {
    if (preloadTimer) {
      if (preloadIsIdle && typeof window !== 'undefined' && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(preloadTimer);
      } else {
        clearTimeout(preloadTimer);
      }
      preloadTimer = 0;
      preloadIsIdle = false;
    }
    pendingGpuUploads.length = 0;
  }

  function clearShotViews() {
    for (const view of shotViewCache.values()) {
      if (sceneRoot && view.container.parent === sceneRoot) {
        sceneRoot.removeChild(view.container);
      }
      view.destroy();
    }
    shotViewCache.clear();
  }

  function invalidateProgramAndViews() {
    programGen += 1;
    cancelPreload();
    clearShotViews();
  }

  function rebuildBackdropAndDepthPlanes() {
    if (!stage || disposed) return;
    const sp = getSafePixels();

    if (backdropTexture) {
      backdropTexture.destroy(true);
      backdropTexture = null;
    }
    // 影院暗幕统一交由外层 CSS .imm-backdrop 执行 480ms GPU 电影幕布溶转，WebGL 舞台自身始终保持通透零硬切
    if (backdropSprite) backdropSprite.visible = false;

    farPlane.removeChildren();
    auroraOrbs = [];
    depthTintBindings = [];
    const bindDepthTint = (obj, role) => {
      if (role && typeof currentPalette[role] === 'number') obj.tint = currentPalette[role];
      depthTintBindings.push({ obj, role, swapBlend: false });
      return obj;
    };

    if (!transparent) {
      // Sculptural 3-point cinema volumetric spotlights (replaces flat static stripes!)
      const specs = [
        { xFrac: 0.28, yFrac: 0.34, role: 'auroraWarm', wMul: 0.88, hMul: 0.78, baseAlpha: 0.18, speedX: 0.23, speedY: 0.17, phase: 0.4 },
        { xFrac: 0.74, yFrac: 0.62, role: 'auroraRose', wMul: 0.82, hMul: 0.74, baseAlpha: 0.15, speedX: 0.19, speedY: 0.25, phase: 2.3 },
        { xFrac: 0.52, yFrac: 0.76, role: 'auroraIndigo', wMul: 0.96, hMul: 0.68, baseAlpha: 0.16, speedX: 0.16, speedY: 0.21, phase: 4.4 },
      ];
      for (const s of specs) {
        const orb = new PIXI.Sprite(sharedTextures.aurora);
        orb.anchor.set(0.5);
        orb.blendMode = 'add';
        bindDepthTint(orb, s.role);
        orb.width = width * s.wMul;
        orb.height = height * s.hMul;
        farPlane.addChild(orb);
        auroraOrbs.push({ sprite: orb, ...s });
      }
    }

    // Precision cinema viewfinder corner brackets (A24 editorial touch)
    viewfinderGfx = new PIXI.Graphics();
    const tick = 14;
    const lineAlpha = transparent ? 0.10 : 0.20;
    viewfinderGfx
      .moveTo(sp.x0, sp.y0 + tick).lineTo(sp.x0, sp.y0).lineTo(sp.x0 + tick, sp.y0)
      .moveTo(sp.x1 - tick, sp.y0).lineTo(sp.x1, sp.y0).lineTo(sp.x1, sp.y0 + tick)
      .moveTo(sp.x0, sp.y1 - tick).lineTo(sp.x0, sp.y1).lineTo(sp.x0 + tick, sp.y1)
      .moveTo(sp.x1 - tick, sp.y1).lineTo(sp.x1, sp.y1).lineTo(sp.x1, sp.y1 - tick)
      .stroke({ color: 0xffffff, width: 1.1, alpha: lineAlpha });
    bindDepthTint(viewfinderGfx, 'motif');
    farPlane.addChild(viewfinderGfx);

    fgBokehPlane.removeChildren();
    bokehParticles = [];
    stardustStreaks = [];
    const rng = createRng(0x51a7c0de ^ width ^ (height << 8));
    const count = width < 520 ? 5 : 14;
    for (let i = 0; i < count; i += 1) {
      const orb = new PIXI.Sprite(sharedTextures.bokeh);
      orb.anchor.set(0.5);
      orb.blendMode = 'add';
      const isLarge = i < 4;
      const size = isLarge ? (30 + rng() * 44) : (6 + rng() * 14);
      orb.width = size;
      orb.height = size;
      bindDepthTint(orb, i % 4 === 0 ? 'bokehCool' : i % 3 === 0 ? 'peakColor' : 'motif');
      fgBokehPlane.addChild(orb);
      bokehParticles.push({
        sprite: orb,
        baseX: sp.x0 + rng() * sp.w,
        baseY: sp.y0 + rng() * sp.h,
        driftSpeedX: (rng() - 0.5) * 18,
        driftSpeedY: -(5 + rng() * 12),
        parallax: isLarge ? 1.65 : 1.35,
        phase: rng() * Math.PI * 2,
        baseAlpha: (isLarge ? 0.085 : 0.20) * (transparent ? 0.55 : 1.0),
      });
    }

    // Velocity-reactive micro stardust light streaks
    const streakCount = width < 520 ? 0 : 8;
    for (let i = 0; i < streakCount; i += 1) {
      const st = new PIXI.Sprite(sharedTextures.streak);
      st.anchor.set(0.5);
      st.blendMode = 'add';
      bindDepthTint(st, i % 2 === 0 ? 'motif' : 'peakColor');
      const baseLen = 22 + rng() * 44;
      st.width = baseLen;
      st.height = 3 + rng() * 2.5;
      fgBokehPlane.addChild(st);
      stardustStreaks.push({
        sprite: st,
        baseLen,
        baseX: sp.x0 + rng() * sp.w,
        baseY: sp.y0 + rng() * sp.h,
        driftX: (rng() - 0.5) * 28,
        driftY: -(8 + rng() * 16),
        phase: rng() * Math.PI * 2,
        baseAlpha: (0.14 + rng() * 0.14) * (transparent ? 0.55 : 1.0),
      });
    }

    // Optical cinema light-veil bridging shot-to-shot transitions seamlessly!
    transVeilSprite = new PIXI.Sprite(sharedTextures.flare);
    transVeilSprite.anchor.set(0.5);
    transVeilSprite.blendMode = 'add';
    bindDepthTint(transVeilSprite, 'veilWarm');
    transVeilSprite.visible = false;
    fgBokehPlane.addChild(transVeilSprite);
  }

  function updateSafeMaskAndFilters() {
    if (!rendererReady || disposed) return;
    const sp = getSafePixels();
    if (safeMaskGfx) {
      safeMaskGfx.clear();
      safeMaskGfx.rect(sp.x0, sp.y0, sp.w, sp.h).fill({ color: 0xffffff, alpha: 1 });
    }
    if (debugSafeGfx) {
      debugSafeGfx.clear();
      if (debug) {
        debugSafeGfx.rect(sp.x0, sp.y0, sp.w, sp.h).stroke({ color: themeColors.accent, width: 1, alpha: 0.45 });
      }
    }
  }

  function rebuildIdleLabel() {
    if (!idleRoot || disposed) return;
    if (idleLabelSprite) {
      idleRoot.removeChild(idleLabelSprite);
      idleLabelSprite.destroy({ texture: true });
      idleLabelSprite = null;
    }
    const c = document.createElement('canvas');
    const fs = clamp(Math.min(width, height) * 0.022, 12, 18);
    const cssW = 240;
    const cssH = 44;
    const pxW = Math.max(2, Math.round(cssW * dpr));
    const pxH = Math.max(2, Math.round(cssH * dpr));
    c.width = pxW;
    c.height = pxH;
    const ctx = c.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.font = `600 ${fs}px ${fontFamily}`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N O   L Y R I C', (pxW / dpr) * 0.5, (pxH / dpr) * 0.5);

    const tex = new PIXI.Texture({
      source: new PIXI.CanvasSource({ resource: c, resolution: 1, antialias: true }),
    });
    idleLabelSprite = new PIXI.Sprite(tex);
    idleLabelSprite.anchor.set(0.5);
    idleLabelSprite.scale.set(1 / dpr);
    idleLabelSprite.tint = themeColors.dim;
    idleRoot.addChild(idleLabelSprite);
  }

  function enqueueShotGpuUploads(view) {
    if (!view || !Array.isArray(view.acquiredKeys)) return;
    const seen = new Set();
    for (let i = 0; i < view.acquiredKeys.length; i += 1) {
      const k = view.acquiredKeys[i];
      if (seen.has(k)) continue;
      seen.add(k);
      const src = glyphCache.getTextureSource(k);
      if (src && !src.destroyed && !uploadedSources.has(src)) {
        pendingGpuUploads.push(src);
      }
    }
  }

  function ensureShotView(shot, protectedAnchorIdx = preloadAnchorIdx) {
    const existing = shotViewCache.get(shot.index);
    if (existing) {
      shotViewCache.delete(shot.index);
      shotViewCache.set(shot.index, existing);
      return existing;
    }

    if (shotViewCache.size >= MAX_CACHED_SHOTS) {
      const keepMin = protectedAnchorIdx - 1;
      const keepMax = protectedAnchorIdx + LOOKAHEAD_SHOTS;
      let evictKey;
      for (const k of shotViewCache.keys()) {
        if (k < keepMin || k > keepMax) {
          evictKey = k;
          break;
        }
      }
      if (evictKey === undefined) {
        for (const k of shotViewCache.keys()) {
          if (k !== shot.index) {
            evictKey = k;
            break;
          }
        }
      }
      if (evictKey !== undefined) {
        const oldestView = shotViewCache.get(evictKey);
        shotViewCache.delete(evictKey);
        if (oldestView) {
          if (sceneRoot && oldestView.container.parent === sceneRoot) {
            sceneRoot.removeChild(oldestView.container);
          }
          oldestView.destroy();
        }
      }
    }

    const sp = getSafePixels();
    const view = buildShotView(shot, sp.w, sp.h, themeColors, glyphCache, sharedTextures);
    view.container.visible = false;
    view.container.zIndex = shot.index;
    sceneRoot.addChild(view.container);
    shotViewCache.set(shot.index, view);
    return view;
  }

  function findNextUncachedLookaheadShot() {
    const shots = program.shots;
    if (!shots.length) return null;
    const start = clamp(preloadAnchorIdx, 0, shots.length - 1);
    const end = Math.min(shots.length - 1, start + LOOKAHEAD_SHOTS);
    for (let idx = start; idx <= end; idx += 1) {
      if (!shotViewCache.has(shots[idx].index)) return shots[idx];
    }
    return null;
  }

  function runPreloadSlice(expectedGen, deadline) {
    preloadTimer = 0;
    preloadIsIdle = false;
    if (disposed || !rendererReady || preloadPaused || expectedGen !== programGen) return;

    // 切句交叠转场帧内不抢占主线程，转场结束后立即继续静默预热
    if (lastInCross) {
      preloadTimer = setTimeout(() => runPreloadSlice(expectedGen, null), 42);
      preloadIsIdle = false;
      return;
    }

    // 1) 细水长流分批预上传 GPU 纹理（每片最多 4 张，100% 消除切句当帧 texImage2D 尖峰）
    let uploaded = 0;
    while (pendingGpuUploads.length > 0 && uploaded < GPU_UPLOADS_PER_SLICE) {
      const src = pendingGpuUploads.shift();
      if (!src || src.destroyed || uploadedSources.has(src)) continue;
      try {
        if (renderer?.texture && typeof renderer.texture.initSource === 'function') {
          renderer.texture.initSource(src);
        }
        uploadedSources.add(src);
        uploaded += 1;
      } catch {
        /* 跳过已失效纹理源，不影响主渲染 */
      }
    }

    // 2) 空闲时间充裕且本轮纹理上传已排空时，每次最多预构建 1 个未来镜头（保持 100% 原画质与 0 掉帧）
    const hasBudget = !deadline || typeof deadline.timeRemaining !== 'function' || deadline.timeRemaining() >= 6 || deadline.didTimeout;
    if (pendingGpuUploads.length === 0 && hasBudget) {
      const nextShot = findNextUncachedLookaheadShot();
      if (nextShot) {
        const view = ensureShotView(nextShot, preloadAnchorIdx);
        enqueueShotGpuUploads(view);
      }
    }

    if (pendingGpuUploads.length > 0 || findNextUncachedLookaheadShot()) {
      schedulePreload(expectedGen);
    }
  }

  function schedulePreload(expectedGen = programGen) {
    if (disposed || !rendererReady || preloadPaused || preloadTimer || expectedGen !== programGen) return;
    if (pendingGpuUploads.length === 0 && !findNextUncachedLookaheadShot()) return;
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      preloadIsIdle = true;
      preloadTimer = window.requestIdleCallback((dl) => runPreloadSlice(expectedGen, dl), { timeout: 140 });
    } else {
      preloadIsIdle = false;
      preloadTimer = setTimeout(() => runPreloadSlice(expectedGen, null), 24);
    }
  }

  // Live Vocal-Band Sustain State (keeps long held notes alive in real-time when audio.vocal stays active)
  let prevFrameT = -1;
  let liveHoldShotIdx = -1;
  let liveHoldEnd = 0;
  let liveSustainEnv = 0;
  let trackedShotIdx = -1;
  let shotPeakVocal = 0;

  function resetLiveSustain() {
    prevFrameT = -1;
    liveHoldShotIdx = -1;
    liveHoldEnd = 0;
    liveSustainEnv = 0;
    trackedShotIdx = -1;
    shotPeakVocal = 0;
  }

  function findCandidateShot(t) {
    const shots = program.shots;
    if (shots.length === 0) return null;
    if (t < program.firstStart) return null;
    let lo = 0;
    let hi = shots.length - 1;
    let best = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (shots[mid].startTime <= t) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return best >= 0 ? shots[best] : null;
  }

  function findActiveShot(t) {
    const cand = findCandidateShot(t);
    if (!cand) return null;
    return t < cand.endTime ? cand : null;
  }

  function updateDepthPlanes(t, camShiftX, camShiftY, camVx, camVy, audioLevel, audioPulse) {
    // Far volumetric aurora spotlights: 0.38x organic orbital parallax
    for (let i = 0; i < auroraOrbs.length; i += 1) {
      const a = auroraOrbs[i];
      const wx = Math.sin(t * a.speedX + a.phase);
      const wy = Math.cos(t * a.speedY + a.phase);
      a.sprite.position.set(
        width * a.xFrac - camShiftX * 0.38 + wx * width * 0.10,
        height * a.yFrac - camShiftY * 0.38 + wy * height * 0.08,
      );
      const breathe = 1 + 0.08 * Math.sin(t * 0.55 + a.phase) + audioPulse * 0.10;
      a.sprite.width = width * a.wMul * breathe;
      a.sprite.height = height * a.hMul * breathe;
      a.sprite.alpha = a.baseAlpha * (0.82 + 0.18 * wx + audioLevel * 0.35 + audioPulse * 0.25);
    }

    // Foreground bokeh plane: 1.35x-1.65x dimensional parallax
    for (let i = 0; i < bokehParticles.length; i += 1) {
      const p = bokehParticles[i];
      const rawX = p.baseX + t * p.driftSpeedX - camShiftX * p.parallax + Math.sin(t * 0.48 + p.phase) * 16;
      const rawY = p.baseY + t * p.driftSpeedY - camShiftY * p.parallax + Math.cos(t * 0.40 + p.phase) * 12;
      const wx = ((rawX % (width + 90)) + (width + 90)) % (width + 90) - 45;
      const wy = ((rawY % (height + 90)) + (height + 90)) % (height + 90) - 45;
      p.sprite.position.set(wx, wy);
      p.sprite.alpha = p.baseAlpha * (0.68 + 0.32 * Math.sin(t * 1.1 + p.phase) + audioLevel * 0.28 + audioPulse * 0.18);
    }

    // Velocity-reactive stardust light streaks (lean & elongate with Steadicam speed!)
    const speedMag = Math.hypot(camVx, camVy);
    const speedBoost = clamp(speedMag / 520, 0, 1.8);
    const velAngle = speedMag > 24 ? Math.atan2(-camVy, -camVx) : -0.35;
    for (let i = 0; i < stardustStreaks.length; i += 1) {
      const s = stardustStreaks[i];
      const rawX = s.baseX + t * s.driftX - camShiftX * 1.85;
      const rawY = s.baseY + t * s.driftY - camShiftY * 1.85;
      const wx = ((rawX % (width + 120)) + (width + 120)) % (width + 120) - 60;
      const wy = ((rawY % (height + 120)) + (height + 120)) % (height + 120) - 60;
      s.sprite.position.set(wx, wy);
      s.sprite.rotation = velAngle + Math.sin(s.phase) * 0.14;
      s.sprite.width = s.baseLen * (0.65 + speedBoost * 1.15 + audioPulse * 0.35);
      const twinkle = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * 1.6 + s.phase));
      s.sprite.alpha = s.baseAlpha * twinkle * (0.55 + speedBoost * 0.85 + audioLevel * 0.25);
    }
  }

  function syncDepthPlaneTints() {
    currentPalette = computeThemePalette(themeColors);
    applyTintBindings(depthTintBindings, currentPalette);
    if (idleLabelSprite && !idleLabelSprite.destroyed) {
      idleLabelSprite.tint = themeColors.dim;
    }
  }

  function stepThemeTween(nowMs) {
    if (!themeTweenActive) return;
    const raw = themeTweenDurMs > 0 ? clamp01((nowMs - themeTweenStartMs) / themeTweenDurMs) : 1;
    // Exact C2 smootherstep curve matching optical-backdrop.ts & CSS --imm-theme-ease!
    const u = raw * raw * raw * (raw * (raw * 6 - 15) + 10);
    themeColors.ink = mixHex(themeFrom.ink, themeTarget.ink, u);
    themeColors.accent = mixHex(themeFrom.accent, themeTarget.accent, u);
    themeColors.dim = mixHex(themeFrom.dim, themeTarget.dim, u);
    themeColors.wmSolid = mixHex(themeFrom.wmSolid, themeTarget.wmSolid, u);
    themeColors.wmOutline = mixHex(themeFrom.wmOutline, themeTarget.wmOutline, u);
    themeColors.motifResolved = mixHex(themeFrom.motifResolved, themeTarget.motifResolved, u);
    themeColors.hasCustomWm = themeFrom.hasCustomWm + (themeTarget.hasCustomWm - themeFrom.hasCustomWm) * u;
    themeColors.hasCustomMotif = themeFrom.hasCustomMotif + (themeTarget.hasCustomMotif - themeFrom.hasCustomMotif) * u;
    themeColors.lightMix = themeFrom.lightMix + (themeTarget.lightMix - themeFrom.lightMix) * u;
    themeColors.lightSurface = themeColors.lightMix >= 0.5;
    themeColors.watermark = themeTargetRaw.watermark;
    themeColors.motif = themeTargetRaw.motif;
    themeVersion += 1;
    syncDepthPlaneTints();
    if (raw >= 1) {
      themeTweenActive = false;
    }
  }

  function renderIdleState(t, isEmptyLines, audioLevel, audioPulse) {
    const sp = getSafePixels();
    idleRoot.visible = true;
    const breath = 0.5 + 0.5 * Math.sin(t * 1.45);

    if (idleLabelSprite) {
      idleLabelSprite.visible = isEmptyLines;
      idleLabelSprite.position.set(sp.cx, sp.cy);
      idleLabelSprite.tint = themeColors.dim;
      idleLabelSprite.alpha = 0.62 + breath * 0.22;
    }

    idleGfx.clear();
    const halfLine = clamp(sp.w * 0.07, 28, 84) * (0.86 + breath * 0.16 + audioPulse * 0.16);
    const yOff = isEmptyLines ? 24 : 0;
    const alpha = (isEmptyLines ? 0.42 : 0.34) + breath * 0.16 + audioLevel * 0.12;
    idleGfx
      .moveTo(sp.cx - halfLine, sp.cy + yOff)
      .lineTo(sp.cx + halfLine, sp.cy + yOff)
      .stroke({ color: themeColors.accent, width: 1.3, alpha });

    // Subtle breathing outer orbital ring when waiting before intro / after outro
    if (!isEmptyLines) {
      const ringR = 14 + breath * 6 + audioPulse * 5;
      idleGfx.circle(sp.cx, sp.cy, ringR).stroke({ color: themeColors.accent, width: 1, alpha: (0.18 + breath * 0.14) });
    }

    const r = 3.6 + breath * 1.2;
    idleGfx
      .moveTo(sp.cx, sp.cy + yOff - r)
      .lineTo(sp.cx + r, sp.cy + yOff)
      .lineTo(sp.cx, sp.cy + yOff + r)
      .lineTo(sp.cx - r, sp.cy + yOff)
      .closePath()
      .fill({ color: isEmptyLines ? themeColors.dim : currentPalette.peakColor, alpha: alpha + 0.22 });
  }

  function drawFrameInternal(t, audio) {
    if (!rendererReady || disposed) return;
    stepThemeTween(performance.now());
    const safeT = Number.isFinite(t) ? t : 0;
    const audioLevel = clamp01(audio?.level ?? 0);
    const audioPulse = clamp01(audio?.pulse ?? 0);
    const audioVocal = clamp01(audio?.vocal ?? 0);

    for (const v of shotViewCache.values()) {
      v.container.visible = false;
    }

    // Reset live vocal sustain cleanly on seek / jump / track restart
    if (prevFrameT >= 0 && (Math.abs(safeT - prevFrameT) > 0.65 || safeT < prevFrameT - 0.05)) {
      resetLiveSustain();
    }
    const frameDt = prevFrameT >= 0 ? Math.max(0, Math.min(0.12, safeT - prevFrameT)) : 0;
    prevFrameT = safeT;

    const candShot = findCandidateShot(safeT);
    if (candShot && candShot.index !== trackedShotIdx) {
      trackedShotIdx = candShot.index;
      shotPeakVocal = audioVocal;
      if (liveHoldShotIdx !== candShot.index) {
        liveHoldShotIdx = -1;
        liveHoldEnd = 0;
      }
    } else if (candShot && safeT <= candShot.contentEndTime + 0.15) {
      if (audioVocal > shotPeakVocal) shotPeakVocal = audioVocal;
    }

    // Real-Time Vocal-Band Sustain Extension:
    // When entering an interlude / song tail and the singer is STILL holding a note in 300Hz-3.4kHz,
    // gracefully extend the active shot's runway ahead of safeT so it breathes & resonates until the voice fades.
    if (candShot && !candShot.hasNextCut) {
      const nextCand = candShot.index + 1 < program.shots.length ? program.shots[candShot.index + 1] : null;
      const maxAllowedEnd = nextCand
        ? Math.min(candShot.endTime + 4.2, nextCand.startTime - 0.25)
        : candShot.endTime + 4.2;
      const alreadyHolding = liveHoldShotIdx === candShot.index;
      const engageThresh = Math.max(0.16, shotPeakVocal * 0.52);
      const keepThresh = Math.max(0.11, shotPeakVocal * 0.40);
      const vocalSustaining = audioVocal >= (alreadyHolding ? keepThresh : engageThresh);

      if (frameDt > 0.0005 && safeT >= candShot.contentEndTime - 0.25 && safeT < maxAllowedEnd) {
        if (vocalSustaining && (alreadyHolding || safeT <= candShot.endTime - 0.08)) {
          liveHoldShotIdx = candShot.index;
          liveHoldEnd = Math.min(maxAllowedEnd, Math.max(liveHoldEnd, candShot.endTime, safeT + 0.95));
          liveSustainEnv = clamp01(liveSustainEnv + frameDt * 2.6);
        } else if (alreadyHolding) {
          // Singer released the note: keep liveHoldEnd parked (~0.95s ahead) so graceful dissolve glides out naturally
          liveSustainEnv = Math.max(0, liveSustainEnv - frameDt * 1.4);
        } else {
          liveSustainEnv = Math.max(0, liveSustainEnv - frameDt * 2.2);
        }
      } else if (!alreadyHolding) {
        liveSustainEnv = Math.max(0, liveSustainEnv - Math.max(0.016, frameDt) * 2.2);
      }
    } else {
      liveSustainEnv = Math.max(0, liveSustainEnv - Math.max(0.016, frameDt) * 2.8);
    }

    const activeEffectiveEnd = candShot
      ? (liveHoldShotIdx === candShot.index ? Math.max(candShot.endTime, liveHoldEnd) : candShot.endTime)
      : 0;
    const activeShot = candShot && safeT < activeEffectiveEnd ? candShot : null;
    if (!activeShot && liveHoldShotIdx >= 0) {
      liveHoldShotIdx = -1;
      liveHoldEnd = 0;
      liveSustainEnv = 0;
    }

    const isEmptyLines = program.shots.length === 0;

    if (!activeShot) {
      lastInCross = false;
      if (transVeilSprite) transVeilSprite.visible = false;
      sceneRoot.alpha = 1;
      updateDepthPlanes(
        safeT,
        Math.sin(safeT * 0.25) * 24,
        Math.cos(safeT * 0.20) * 14,
        Math.cos(safeT * 0.25) * 18,
        -Math.sin(safeT * 0.20) * 12,
        audioLevel,
        audioPulse,
      );
      renderIdleState(safeT, isEmptyLines, audioLevel, audioPulse);
      if (debug && debugTextNode) {
        debugTextNode.text = `${isEmptyLines ? 'EMPTY' : 'IDLE'} | t=${safeT.toFixed(2)}s | ${width}x${height}@${dpr}`;
      }
      renderer.render(stage);
      // 前奏/间奏等待期间提前预载接下来的 4 句镜头与 GPU 纹理，开唱首句直接 0ms 满帧起飞
      if (!isEmptyLines) {
        const upcomingIdx = candShot ? Math.min(program.shots.length - 1, candShot.index + 1) : 0;
        preloadAnchorIdx = upcomingIdx;
        schedulePreload(programGen);
      }
      return;
    }

    idleRoot.visible = false;
    const sp = getSafePixels();

    function updateSingleShotView(view, shot, transOffsetX, transOffsetY, transScaleMul, transRotDelta, transAlpha, effectiveEndTime = shot.endTime, liveSustainBoost = 0) {
      if (view.lastThemeVersion !== themeVersion) {
        applyTintBindings(view.tintBindings, currentPalette);
        view.lastThemeVersion = themeVersion;
      }
      const b = view.layout.bounds;
      const bcx = (b.minX + b.maxX) * 0.5;
      const bcy = (b.minY + b.maxY) * 0.5;
      const shotDur = Math.max(0.12, effectiveEndTime - shot.startTime);
      const elapsed = Math.max(0, safeT - shot.startTime);
      const linearP = clamp01(elapsed / shotDur);

      const cam = evalAnalyticCamera(view.cameraPlan, safeT);

      let heroKick = 0;
      for (let i = 0; i < view.heroOnsetTimes.length; i += 1) {
        const k = evalDampedKick(safeT - view.heroOnsetTimes[i], 0.078);
        if (k > heroKick) heroKick = k;
      }
      const lensKick = heroKick * 0.036 + audioPulse * 0.032;
      const shotW = Math.max(1, b.maxX - b.minX);
      const maxFitScale = (sp.w * 0.96) / Math.max(1, shotW * Math.max(0.45, cam.z));
      const effLyricScale = lyricScale > 1.0 ? Math.min(lyricScale, Math.max(1.06, maxFitScale)) : lyricScale;
      const finalScale = cam.z * (1 + lensKick) * transScaleMul * effLyricScale;

      const posX = sp.cx + transOffsetX;
      const posY = sp.cy + transOffsetY;

      // Expressive velocity-coupled cinema gimbal banking + slow horizon evolution on long-hold shots!
      const velBank = view.layout.compactMode ? 0 : softClamp(-cam.vx * 0.000105, 0.038);
      const relX = (cam.x - bcx) / Math.max(160, sp.w * 0.5);
      const holdRoll = (shot.holdIntensity || 0) * Math.sin(linearP * Math.PI * 1.4 + shot.seed) * 0.022;
      const camRot = (view.layout.compactMode
        ? 0
        : clamp(velBank - relX * 0.016 + holdRoll + Math.sin(safeT * 0.62 + shot.seed) * 0.005, -0.052, 0.052)) + transRotDelta;

      view.container.visible = transAlpha > 0.01;
      view.container.alpha = transAlpha;
      view.container.pivot.set(cam.x, cam.y);
      view.container.position.set(posX, posY);
      view.container.scale.set(finalScale);
      view.container.rotation = camRot;
      // Motif & monumental hero watermark ride at 0.52x parallax for vivid 3D spatial depth
      view.motifLayer.position.set(cam.x * 0.52, cam.y * 0.52);

      view.haloLayer.alpha = clamp(0.66 + audioLevel * 0.14 + audioPulse * 0.12 + heroKick * 0.08, 0.56, 0.88);
      view.motifView.update(elapsed, linearP, audioLevel, audioPulse, heroKick);
      view.anchorView.update(linearP, audioLevel);

      // Per-character smooth screen-edge feathering (NEVER hides or flickers a whole large word!)
      const cosR = Math.cos(camRot);
      const sinR = Math.sin(camRot);
      function evalPointFeather(wx, wy) {
        const rx = (wx - cam.x) * finalScale;
        const ry = (wy - cam.y) * finalScale;
        const sx = posX + rx * cosR - ry * sinR;
        const sy = posY + rx * sinR + ry * cosR;
        const minMargin = Math.min(sx - sp.x0, sp.x1 - sx, sy - sp.y0, sp.y1 - sy);
        if (minMargin >= 26) return 1;
        if (minMargin <= -24) return 0;
        return easeSmoothInOut(clamp01((minMargin + 24) / 50));
      }

      // Minimalist magnetic focal light-motes guiding the eye smoothly into each emerging word/syllable
      view.guideParticleView.update(safeT, elapsed, audioLevel, audioPulse, heroKick, evalPointFeather);

      // Director's Multi-Beat Long-Hold Theatrical Stage (Echo Cascade / Spotlight Sweep / 3D Wireframe Aperture)
      const theaterState = view.holdTheaterView
        ? view.holdTheaterView.update(safeT, elapsed, audioLevel, audioPulse, heroKick, evalPointFeather)
        : { beamActive: false, beamX: 0, beamRadius: 0, stage2P: 0 };

      // Identify the latest word that has started emerging so earlier sung words can gently yield the spotlight
      let latestActiveIdx = 0;
      for (let k = 1; k < view.wordViews.length; k += 1) {
        if (safeT >= view.wordViews[k].startTime - 0.03) latestActiveIdx = k;
      }

      // Hero Anamorphic Horizontal/Vertical Lens Flares (stays warm & present, only softening 28% after Hero finishes)
      for (let i = 0; i < view.heroFlares.length; i += 1) {
        const fl = view.heroFlares[i];
        const dt = safeT - fl.startTime;
        if (dt < -0.05) {
          fl.sprite.visible = false;
          continue;
        }
        const hasNewerAfterHero = fl.wordIdx + 1 < view.wordViews.length;
        const heroNextT = hasNewerAfterHero ? view.wordViews[fl.wordIdx + 1].startTime : shot.endTime;
        const heroPastP = hasNewerAfterHero
          ? easeSmoothInOut(clamp01((safeT - (heroNextT - 0.04)) / 0.45))
          : 0;
        const pastFlareMul = 1 - heroPastP * 0.28;
        const rise = easeVelvetOut(clamp01((dt + 0.05) / 0.24));
        const kick = evalDampedKick(dt, 0.14);
        const steady = (0.20 + audioLevel * 0.12 + audioPulse * 0.16) * pastFlareMul;
        const alpha = clamp(rise * (steady + kick * 0.34), 0, 0.62);
        fl.sprite.visible = alpha > 0.015;
        fl.sprite.width = fl.targetW * (0.58 + rise * 0.38 + kick * 0.14 + audioPulse * 0.10) * (1 - heroPastP * 0.10);
        fl.sprite.height = fl.targetH * (0.72 + kick * 0.24 + audioPulse * 0.14) * (1 - heroPastP * 0.10);
        fl.sprite.alpha = alpha;
      }

      // Refined Acoustic Halo Rings & Crisp Pinpoint Star Glints
      for (let i = 0; i < view.impactFx.length; i += 1) {
        const fx = view.impactFx[i];
        const dt = safeT - fx.startTime;
        const dur = fx.isHero ? 0.64 : 0.48;
        if (dt > 0 && dt < dur) {
          const p = dt / dur;
          const e = easeOutCubic(p);
          fx.ring.visible = true;
          fx.ring.scale.set(0.28 + e * fx.maxRingScale * 0.76);
          fx.ring.alpha = (1 - p) * (1 - p) * (fx.isHero ? 0.26 : 0.16);

          const spNorm = clamp01(dt / 0.48);
          const starEnv = spNorm < 0.24 ? spNorm / 0.24 : 1 - (spNorm - 0.24) / 0.76;
          fx.star.visible = starEnv > 0.02;
          fx.star.scale.set((fx.isHero ? 0.22 : 0.16) * starEnv + 0.06);
          fx.star.rotation = spNorm * Math.PI * 0.60;
          fx.star.alpha = starEnv * (fx.isHero ? 0.64 : 0.46);
        } else {
          fx.ring.visible = false;
          fx.star.visible = false;
        }
      }

      // Sculptural Luminance Hierarchy (continuous lightMix 0..1 ensures 0-snap dark <-> Quartz morph!):
      const lm = currentPalette.lm;
      const haloBlendDip = 1 - 0.52 * Math.sin(lm * Math.PI);
      const haloSurfaceMul = (1.0 + (0.56 - 1.0) * lm) * haloBlendDip;
      const peakWhite = currentPalette.peakColor;
      const heroHot = mixHex(
        mixHex(themeColors.accent, 0xffffff, 0.56),
        mixHex(themeColors.accent, 0x0a0d12, 0.34),
        lm,
      );
      const heroSettled = mixHex(
        mixHex(themeColors.accent, 0xffffff, 0.28),
        themeColors.accent,
        lm,
      );
      const semiSettled = mixHex(
        mixHex(themeColors.accent, 0xffffff, 0.16),
        mixHex(themeColors.accent, themeColors.ink, 0.44),
        lm,
      );
      const supportSettled = themeColors.ink;
      const pastHeroWarm = mixHex(
        mixHex(themeColors.accent, themeColors.ink, 0.24),
        mixHex(themeColors.accent, themeColors.dim, 0.36),
        lm,
      );
      const pastSupportWarm = mixHex(
        mixHex(themeColors.ink, themeColors.dim, 0.22),
        themeColors.dim,
        lm,
      );

      for (let wi = 0; wi < view.wordViews.length; wi += 1) {
        const wv = view.wordViews[wi];
        const wordElapsed = safeT - wv.startTime;
        const hasNewerWord = wi + 1 < view.wordViews.length;
        const nextWordT = hasNewerWord ? view.wordViews[wi + 1].startTime : effectiveEndTime;
        const holdSpan = Math.max(wv.wordSpan, nextWordT - wv.startTime);
        const wordHold = clamp01((holdSpan - 1.1) / 1.8);
        const liveTailBoost = !hasNewerWord ? liveSustainBoost : 0;
        const holdStrength = clamp01(Math.max(wordHold, (shot.holdIntensity || 0) * 0.9, liveTailBoost * 0.85));
        const isActiveWord = wordElapsed >= -0.02 && safeT <= Math.max(wv.endTime + 0.24, nextWordT);
        const sustainP = clamp01(wordElapsed / Math.max(0.16, holdSpan));

        // Gentle focus handoff curve (0 while active word, 1 after next word takes over)
        const pastP = hasNewerWord
          ? easeSmoothInOut(clamp01((safeT - (nextWordT - 0.04)) / 0.42))
          : 0;
        const wordsBehind = Math.max(0, latestActiveIdx - wi);
        const depthRecede = hasNewerWord ? clamp01((wordsBehind - 1) * 0.20) * pastP : 0;

        // Smooth bell envelope over active vocal hold (boosts the currently sung word + live vocal sustain!)
        const baseHoldGlow = isActiveWord
          ? Math.sin(clamp01((safeT - wv.startTime + 0.02) / (holdSpan + 0.26)) * Math.PI) * (1 - pastP * 0.50)
          : 0;
        const activeHoldGlow = clamp01(Math.max(baseHoldGlow, liveTailBoost * (0.55 + audioVocal * 0.45)));

        // Delicate Hollow-Stroke Whisper-Echo (+ Periodic Resonance Ripples during Long Holds!)
        if (wv.echoGroup) {
          const eDt = safeT - wv.startTime;
          const eDur = wv.isHero ? 0.46 : 0.36;
          if (eDt > 0 && eDt < eDur) {
            const ep = eDt / eDur;
            const ee = easeOutQuart(ep);
            wv.echoGroup.visible = true;
            wv.echoGroup.scale.set(1.0 + ee * (wv.isHero ? 0.20 : 0.14));
            wv.echoGroup.position.set(wv.centerX, wv.centerY - ee * (wv.isHero ? 5 : 3));
            wv.echoGroup.alpha = (1 - ep) * (1 - ep) * (wv.isHero ? 0.28 : 0.18);
          } else if (holdStrength > 0.22 && (wv.isHero || wv.isFirstWord || !hasNewerWord) && eDt >= 1.25 && safeT < effectiveEndTime - 0.18) {
            const repPeriod = 1.55;
            const repDur = 0.68;
            const cycDt = (eDt - 1.25) % repPeriod;
            if (cycDt < repDur) {
              const ep = cycDt / repDur;
              const ee = easeOutQuart(ep);
              wv.echoGroup.visible = true;
              wv.echoGroup.scale.set(1.0 + ee * 0.19);
              wv.echoGroup.position.set(wv.centerX, wv.centerY - ee * 4);
              wv.echoGroup.alpha = Math.sin(ep * Math.PI) * (1 - ep * 0.5) * 0.20 * holdStrength * (1 - pastP * 0.45);
            } else {
              wv.echoGroup.visible = false;
            }
          } else {
            wv.echoGroup.visible = false;
          }
        }

        // Subtle Cinema Lens Micro-Dispersion
        if (wv.prismGroupA && wv.prismGroupB) {
          const pDt = safeT - wv.startTime;
          const pDur = wv.isHero ? 0.26 : 0.22;
          if (pDt > 0 && pDt < pDur) {
            const pp = pDt / pDur;
            const decay = (1 - pp) * (1 - pp);
            const spreadX = (wv.isHero ? 4.5 : 2.8) * decay * wv.entryDir;
            const spreadY = (wv.isHero ? 1.8 : 1.2) * decay;
            const pScale = 1 + (wv.isHero ? 0.045 : 0.028) * decay;
            wv.prismGroupA.visible = true;
            wv.prismGroupB.visible = true;
            wv.prismGroupA.position.set(wv.centerX - spreadX, wv.centerY - spreadY);
            wv.prismGroupB.position.set(wv.centerX + spreadX, wv.centerY + spreadY);
            wv.prismGroupA.scale.set(pScale);
            wv.prismGroupB.scale.set(pScale);
            wv.prismGroupA.alpha = decay * (wv.isHero ? 0.24 : 0.16);
            wv.prismGroupB.alpha = decay * (wv.isHero ? 0.20 : 0.14);
          } else {
            wv.prismGroupA.visible = false;
            wv.prismGroupB.visible = false;
          }
        }

        // Baseline Kinetic Light Streak
        if (wv.slitSprite) {
          const slitDt = safeT - (wv.startTime - (wv.isFirstWord ? 0.015 : 0.045));
          const slitDur = Math.max(0.42, Math.min(0.68, wv.wordSpan * 1.0));
          if (slitDt > 0 && slitDt < slitDur) {
            const spNorm = slitDt / slitDur;
            const expand = easeVelvetOut(clamp01(spNorm / 0.34));
            const fade = 1 - easeSmoothInOut(clamp01((spNorm - 0.38) / 0.62));
            wv.slitSprite.visible = fade > 0.02;
            wv.slitSprite.width = wv.width * (0.40 + expand * 1.05);
            wv.slitSprite.height = clamp(wv.height * 0.14, 4, 12) * (0.5 + fade * 0.5);
            wv.slitSprite.alpha = fade * 0.46;
          } else {
            wv.slitSprite.visible = false;
          }
        }

        // Animated Accent Underline Sweep (stays crisp & visible)
        if (wv.underlineGfx) {
          const uDt = safeT - wv.startTime;
          if (uDt > 0) {
            const uProg = easeCinemaOut(clamp01(uDt / Math.max(0.32, wv.wordSpan * 0.95)));
            wv.underlineGfx.visible = true;
            wv.underlineGfx.scale.set(Math.max(0.001, uProg), 1);
            wv.underlineGfx.alpha = (0.86 + activeHoldGlow * 0.14) * (1 - pastP * 0.18);
            if (wv.underlinePip) {
              const pipP = clamp01(uDt / Math.max(0.5, holdSpan));
              const lx = (-0.5 + pipP) * wv.width;
              const ly = wv.height * 0.46 + 1.5;
              const px = wv.centerX + lx * wv.cosA - ly * wv.sinA;
              const py = wv.centerY + lx * wv.sinA + ly * wv.cosA;
              const pef = evalPointFeather(px, py) * (1 - pastP * 0.35);
              wv.underlinePip.visible = pef > 0.02;
              wv.underlinePip.position.set(px, py);
              const pSc = 14 + audioPulse * 6 + Math.sin(safeT * 3.0) * 2.5;
              wv.underlinePip.width = pSc;
              wv.underlinePip.height = pSc;
              wv.underlinePip.alpha = (0.68 + audioLevel * 0.26) * pef;
            }
          } else {
            wv.underlineGfx.visible = false;
            if (wv.underlinePip) wv.underlinePip.visible = false;
          }
        }

        // Luminous Accent Curtain Wipe
        if (wv.ribbon) {
          const rDt = safeT - wv.ribbon.startTime;
          if (rDt > 0 && rDt < wv.ribbon.duration) {
            const rp = rDt / wv.ribbon.duration;
            wv.ribbon.gfx.visible = true;
            if (rp <= 0.42) {
              const f = easeVelvetOut(rp / 0.42);
              wv.ribbon.gfx.position.set(wv.ribbon.startX, wv.ribbon.startY);
              wv.ribbon.gfx.scale.set(Math.max(0.001, f), 1);
              wv.ribbon.gfx.alpha = 0.96;
            } else {
              const f = easeVelvetOut((rp - 0.42) / 0.58);
              const rem = Math.max(0.001, 1 - f);
              const advance = wv.ribbon.fullW * f;
              wv.ribbon.gfx.position.set(
                wv.ribbon.startX + advance * wv.ribbon.cosA,
                wv.ribbon.startY + advance * wv.ribbon.sinA,
              );
              wv.ribbon.gfx.scale.set(rem, 1);
              wv.ribbon.gfx.alpha = (1 - f * 0.35) * 0.96;
            }
          } else {
            wv.ribbon.gfx.visible = false;
          }
        }

        // Sleek Architectural Cinema Corner Brackets
        if (wv.bracketGfx) {
          const bDt = safeT - wv.startTime;
          if (bDt > -0.02) {
            const bp = easeCinemaOut(clamp01((bDt + 0.02) / 0.30));
            wv.bracketGfx.visible = true;
            wv.bracketGfx.scale.set(1.14 - bp * 0.14, 0.88 + bp * 0.12);
            wv.bracketGfx.alpha = bp * (0.78 + activeHoldGlow * 0.22) * (1 - pastP * 0.22);
          } else {
            wv.bracketGfx.visible = false;
          }
        }

        // Group Reveal: Ad-Lib Whisper Brackets or Tiny Elastic Pop (hidden until sung!)
        if (wv.wordGroup) {
          const dt = safeT - (wv.startTime - 0.045);
          if (dt < 0) {
            wv.wordGroup.visible = false;
            for (let gi = 0; gi < wv.glyphs.length; gi += 1) {
              if (wv.glyphs[gi].halo) wv.glyphs[gi].halo.visible = false;
            }
            continue;
          }
          const popDur = wv.isFirstWord ? clamp(wv.wordSpan * 0.55, 0.20, 0.28) : 0.22;
          const popP = clamp01(dt / popDur);
          const popScale = easeBackOut(popP, 1.38);
          const liveScale = popScale * (1 + activeHoldGlow * 0.048 + audioPulse * (isActiveWord ? 0.026 : 0)) * (1 - pastP * 0.018);
          const floatY = Math.sin(dt * 3.0 + wi) * (wv.isAdLib ? 2.8 : 1.2) * clamp01(dt / 0.24) * (1 - pastP * 0.35);
          const slideInX = (1 - easeCinemaOut(popP)) * -18 * wv.entryDir;

          wv.wordGroup.visible = true;
          wv.wordGroup.position.set(wv.centerX + slideInX * wv.cosA, wv.centerY + slideInX * wv.sinA + floatY);
          wv.wordGroup.scale.set(Math.max(0.01, liveScale));
          wv.wordGroup.rotation = wv.wordAngle;
          const groupEdge = evalPointFeather(wv.centerX, wv.centerY);
          const groupPastAlpha = clamp(1 - pastP * 0.16 - depthRecede * 0.06, 0.78, 1.0);
          wv.wordGroup.alpha = (0.20 + clamp01(dt / 0.07) * 0.80) * groupPastAlpha * groupEdge;

          const baseGroupTint = wv.isAdLib
            ? heroSettled
            : supportSettled;
          const groupTint = pastP > 0.01
            ? mixHex(baseGroupTint, pastSupportWarm, clamp01(pastP * 0.45))
            : baseGroupTint;
          for (let gi = 0; gi < wv.glyphs.length; gi += 1) {
            const gl = wv.glyphs[gi];
            gl.core.visible = true;
            gl.core.tint = groupTint;
            gl.core.alpha = 1;
            if (gl.halo) {
              gl.halo.visible = true;
              gl.halo.position.set(gl.worldBaseX + slideInX * wv.cosA, gl.worldBaseY + slideInX * wv.sinA + floatY);
              gl.halo.scale.set(gl.haloScaleFactor * Math.max(0.01, liveScale));
              gl.halo.alpha = (0.48 + activeHoldGlow * 0.30) * (1 - pastP * 0.42) * groupEdge * haloSurfaceMul;
            }
          }
          continue;
        }

        // MV Kinetic Word-by-Word Reveal (Hidden until exact syllable onset, crisp 0.16–0.24s attack + living long-note sustain!)
        const entryDur = wv.isHero
          ? clamp(wv.wordSpan * 0.46, 0.18, 0.24)
          : wv.isFirstWord
            ? clamp(wv.wordSpan * 0.46, 0.17, 0.23)
            : clamp(wv.wordSpan * 0.42, 0.15, 0.22);

        const trackSettle = easeCinemaOut(clamp01(wordElapsed / Math.max(0.32, wv.wordSpan * 0.75)));
        const roomRatio = clamp((sp.w * 0.84 - wv.width) / (sp.w * 0.45), 0.18, 1.0);
        const holdTrackExpand = holdStrength * roomRatio * easeSmoothInOut(clamp01(Math.max(0, wordElapsed) / Math.max(2.0, holdSpan))) * (wv.isHero ? 0.12 : 0.08);
        const continuousExpand = clamp01(Math.max(0, wordElapsed) / 3.8) * roomRatio * (wv.isHero ? 0.040 : wv.isFirstWord ? 0.028 : 0.012) + holdTrackExpand;
        const trackMult = wv.isHero
          ? (1 + (1 - trackSettle) * 0.18 * roomRatio + continuousExpand)
          : wv.isFirstWord
            ? (1 + (1 - trackSettle) * 0.11 * roomRatio + continuousExpand)
            : (1 + (1 - trackSettle) * 0.05 * roomRatio + continuousExpand);

        const sheenWindow = Math.max(0.55, Math.min(0.95, wv.wordSpan * 1.15));
        let sheenPhase = -1;
        if (holdStrength > 0.18 && wordElapsed > 0.12) {
          const cyc = (wordElapsed - 0.12) % 1.35;
          sheenPhase = cyc / 0.72;
        } else if ((wv.isHero || wv.isFirstWord) && wordElapsed > 0.10) {
          sheenPhase = (wordElapsed - 0.10) / sheenWindow;
        }

        for (let gi = 0; gi < wv.glyphs.length; gi += 1) {
          const gl = wv.glyphs[gi];
          const effAppear = (wi === 0 && gi === 0) ? Math.min(gl.appearTime, shot.startTime + 0.01) : gl.appearTime;
          const dt = safeT - effAppear;
          if (dt < 0) {
            gl.core.visible = false;
            if (gl.halo) gl.halo.visible = false;
            continue;
          }

          const normP = clamp01(dt / entryDur);
          const p = easeCinemaOut(normP);
          const invP = 1 - p;

          const sylPastP = (gl.sylCount > 1 && gl.sylIdx < gl.sylCount - 1)
            ? easeSmoothInOut(clamp01((safeT - gl.gEnd) / 0.28))
            : 0;
          const effPastP = Math.max(pastP, sylPastP * 0.35);

          const gCenter = (gl.gStart + gl.gEnd) * 0.5;
          const gWidth = Math.max(0.11, (gl.gEnd - gl.gStart) * 1.55);
          const gDist = (safeT - gCenter) / gWidth;
          const vocalCrest = (Math.abs(gDist) < 2.6 ? Math.exp(-(gDist * gDist)) : 0) * (1 - pastP * 0.55);

          let offX = 0;
          let offY = 0;
          let scaleX = 1;
          let scaleY = 1;
          let skewX = 0;
          let alpha = 1;

          if (wv.revealKind === 'cinema-slam') {
            const slam = 1 + invP * invP * 0.26;
            const settleBump = Math.sin(normP * Math.PI) * 0.022;
            scaleX = slam + settleBump;
            scaleY = slam + settleBump;
            offY = invP * wv.height * 0.18;
            skewX = -invP * 0.10 * wv.entryDir;
            alpha = clamp01(dt / 0.075);
          } else if (wv.revealKind === 'card-unfold') {
            const unfold = easeBackOut(normP, 1.30);
            scaleX = 0.92 + p * 0.08;
            scaleY = Math.max(0.08, unfold);
            offY = invP * wv.height * 0.20;
            skewX = invP * 0.18 * wv.entryDir;
            alpha = clamp01(dt / 0.07);
          } else if (wv.revealKind === 'ribbon-curtain') {
            offY = invP * wv.height * 0.14;
            scaleX = 0.95 + p * 0.05;
            scaleY = 0.95 + p * 0.05;
            alpha = clamp01(dt / 0.08);
          } else {
            offX = -invP * clamp(wv.fontSize * 0.42, 10, 26) * wv.entryDir;
            offY = invP * clamp(wv.height * 0.26, 8, 22);
            const pop = 0.88 + p * 0.12 + Math.sin(normP * Math.PI) * 0.025;
            scaleX = pop;
            scaleY = pop;
            skewX = -invP * 0.20 * wv.entryDir;
            alpha = clamp01(dt / 0.075);
          }

          const focusHoldMul = 1 - pastP * 0.35;
          const holdWave = holdStrength > 0.12 && wordElapsed > 0.22
            ? Math.sin(safeT * 2.4 - gl.charFrac * 3.2 + wi) * clamp(wv.fontSize * 0.065, 2.2, 5.0) * holdStrength * focusHoldMul
            : 0;
          let beamHit = 0;
          if (theaterState.beamActive && theaterState.beamRadius > 10) {
            const bDist = (gl.worldBaseX - theaterState.beamX) / theaterState.beamRadius;
            if (Math.abs(bDist) < 2.2) {
              const beamPower = Math.max(holdStrength, (shot.flairStrength || 0.46) * 0.85) * (1 - pastP * 0.45);
              beamHit = Math.exp(-(bDist * bDist) * 1.85) * beamPower;
            }
          }
          const isSingingChar = safeT >= gl.gStart - 0.02 && safeT <= gl.gEnd + 0.08;
          const liveLiftY = -vocalCrest * clamp(wv.fontSize * 0.095, 2.8, 7.2) - activeHoldGlow * 2.8 - beamHit * 4.8 - (isSingingChar ? audioVocal * 2.8 : 0) + holdWave;
          const holdBreathScale = holdStrength * Math.sin(safeT * 1.9 + gl.charFrac * 1.8) * 0.024 * focusHoldMul;
          const pastDepthScale = 1 + activeHoldGlow * 0.036 - pastP * 0.018;
          const liveSwell = (1 + vocalCrest * 0.062 + activeHoldGlow * 0.034 + beamHit * 0.10 + (isSingingChar ? audioVocal * 0.032 : 0) + holdBreathScale) * pastDepthScale;

          const gx = gl.baseX + gl.relCenterX * (trackMult - 1) + offX;
          const gy = gl.baseY + offY + liveLiftY;
          const finalSx = gl.scaleFactor * scaleX * liveSwell;
          const finalSy = gl.scaleFactor * scaleY * liveSwell;

          const flashDecay = easeOutCubic(clamp01(dt / 0.30));
          const settledColor = wv.isHero ? heroSettled : wv.isSemiHero ? semiSettled : supportSettled;
          let tint = mixHex(peakWhite, settledColor, flashDecay);

          if (vocalCrest > 0.02) {
            const crestTarget = wv.isHero ? peakWhite : heroHot;
            tint = mixHex(tint, crestTarget, vocalCrest * 0.72);
          }
          if (beamHit > 0.02) {
            const beamDark = pastP > 0.5 ? heroHot : 0xffffff;
            const beamLight = pastP > 0.5 ? heroSettled : heroHot;
            const beamTarget = mixHex(beamDark, beamLight, lm);
            tint = mixHex(tint, beamTarget, clamp01(beamHit * (0.82 + (0.62 - 0.82) * lm)));
          }
          if (sheenPhase > -0.35 && sheenPhase < 1.35) {
            const dist = gl.charFrac - sheenPhase;
            const sheen = Math.exp(-(dist * dist) / 0.065) * (1 - pastP * 0.55);
            if (sheen > 0.02) {
              const sheenAmt = (wv.isHero || wv.isFirstWord) ? (0.70 + (0.52 - 0.70) * lm) : (0.42 * holdStrength);
              tint = mixHex(tint, mixHex(0xffffff, heroHot, lm), sheen * sheenAmt);
            }
          }
          if (effPastP > 0.01 && !wv.isHero) {
            const warmTarget = wv.isSemiHero ? pastHeroWarm : pastSupportWarm;
            tint = mixHex(tint, warmTarget, clamp01(effPastP * 0.38 + depthRecede * 0.14));
          }

          const gEdgeFade = evalPointFeather(gl.worldBaseX, gl.worldBaseY);
          const pastAlphaMul = wv.isHero
            ? clamp(1 - pastP * 0.08, 0.90, 1.0)
            : wv.isSemiHero
              ? clamp(1 - pastP * 0.12 - depthRecede * 0.04, 0.84, 1.0)
              : clamp(1 - pastP * 0.18 - depthRecede * 0.06, 0.78, 1.0);

          gl.core.visible = gEdgeFade > 0.01;
          gl.core.position.set(gx, gy);
          gl.core.scale.set(finalSx, finalSy);
          gl.core.skew.set(skewX, 0);
          gl.core.tint = tint;
          gl.core.alpha = (0.20 + alpha * 0.80) * pastAlphaMul * gEdgeFade;

          if (gl.halo) {
            gl.halo.visible = gEdgeFade > 0.01;
            gl.halo.position.set(gx, gy);
            const hSx = gl.haloScaleFactor * scaleX * liveSwell * (1 + beamHit * 0.14 + activeHoldGlow * 0.08);
            const hSy = gl.haloScaleFactor * scaleY * liveSwell * (1 + beamHit * 0.14 + activeHoldGlow * 0.08);
            gl.halo.scale.set(hSx, hSy);
            gl.halo.skew.set(skewX, 0);
            const baseHalo = wv.isHero ? 0.74 : wv.isSemiHero ? 0.62 : wv.isFirstWord ? 0.58 : 0.48;
            const holdHaloPulse = holdStrength * focusHoldMul * (0.12 * (0.5 + 0.5 * Math.sin(safeT * 2.1 - gl.charFrac * 2.4)) + audioPulse * 0.14);
            const haloPastMul = wv.isHero
              ? (1 - pastP * 0.24)
              : (1 - pastP * 0.38) * (1 - sylPastP * 0.20);
            gl.halo.alpha = (0.24 + alpha * 0.76) * clamp(baseHalo * (1 - p * 0.10) + vocalCrest * 0.38 + activeHoldGlow * 0.24 + holdHaloPulse + beamHit * 0.42, 0, 1) * haloPastMul * gEdgeFade * haloSurfaceMul;
          }
        }
      }

      return {
        camShiftX: (cam.x - bcx) * finalScale,
        camShiftY: (cam.y - bcy) * finalScale,
        camVx: cam.vx * finalScale,
        camVy: cam.vy * finalScale,
        finalScale,
      };
    }

    // ========================================================================
    // Silky C1-Continuous Pre-Cut + Match-Cut Cinema Transitions!
    // Outgoing shot begins releasing tension PRE_OUT (0.16s) BEFORE the cut
    // and completes its glide smoothly over POST_OUT (0.46s) AFTER the cut,
    // bound together by a subtle optical anamorphic light-veil sweep.
    //   0: Velvet Depth Push-Through
    //   1: Directional Momentum Whip-Glide
    //   2: Vertical Cinema Crane Lift
    //   3: Graceful Pivot Turn
    // ========================================================================
    const PRE_OUT = 0.12;
    const POST_OUT = 0.42;
    const TOTAL_OUT = PRE_OUT + POST_OUT;
    const PRE_FRAC = PRE_OUT / TOTAL_OUT;

    function evalExitTransform(u, transKind, dir) {
      const cu = clamp01(u);
      const e = easeSmoothInOut(cu);
      // 两段无缝接力：切点前保留 ≥86% 亮度，切点后与新句互补平滑淡出，杜绝两句之间闪空屏
      const fade = cu <= PRE_FRAC
        ? 1 - 0.14 * easeSmoothInOut(cu / PRE_FRAC)
        : 0.86 * Math.pow(1 - clamp01((cu - PRE_FRAC) / (1 - PRE_FRAC)), 1.45);
      if (transKind === 0) {
        return { ox: 0, oy: -e * sp.h * 0.08, scale: 1 + e * 0.22, rot: dir * e * 0.026, alpha: fade };
      }
      if (transKind === 1) {
        return { ox: -dir * e * sp.w * 0.26, oy: -e * sp.h * 0.03, scale: 1 - e * 0.05, rot: -dir * e * 0.030, alpha: fade };
      }
      if (transKind === 2) {
        return { ox: 0, oy: -e * sp.h * 0.22, scale: 1 - e * 0.08, rot: 0, alpha: fade };
      }
      return { ox: -dir * e * sp.w * 0.16, oy: -e * sp.h * 0.13, scale: 1 - e * 0.11, rot: dir * e * 0.044, alpha: fade };
    }

    preloadAnchorIdx = activeShot.index;
    const view = ensureShotView(activeShot, activeShot.index);

    const timeSinceStart = safeT - activeShot.startTime;
    const prevShot = activeShot.index > 0 ? program.shots[activeShot.index - 1] : null;
    const nextShot = activeShot.index + 1 < program.shots.length ? program.shots[activeShot.index + 1] : null;
    const inCross = prevShot && activeShot.hasPrevCut && timeSinceStart >= 0 && timeSinceStart < POST_OUT;
    lastInCross = Boolean(inCross);

    let inOx = 0;
    let inOy = 0;
    let inScale = 1;
    let inRot = 0;
    let inAlpha = 1;
    let veilEnergy = 0;
    let veilProgress = 0.5;
    let veilDir = 1;
    let veilVert = false;

    if (inCross) {
      const p = clamp01(timeSinceStart / POST_OUT);
      const eIn = easeCinemaOut(p);
      const outU = clamp01((PRE_OUT + timeSinceStart) / TOTAL_OUT);
      const transKind = activeShot.index % 4;
      const dir = (activeShot.seed % 2 === 0) ? 1 : -1;

      const outT = evalExitTransform(outU, transKind, dir);
      const prevView = ensureShotView(prevShot);
      updateSingleShotView(prevView, prevShot, outT.ox, outT.oy, outT.scale, outT.rot, outT.alpha);

      // 立即 0.28 起显并在 0.16s 内满亮，与退场句 0.86->0 叠加形成零空帧过渡
      inAlpha = 0.28 + 0.72 * easeCinemaOut(clamp01(timeSinceStart / 0.16));
      if (transKind === 0) {
        inScale = 0.88 + eIn * 0.12;
        inOy = (1 - eIn) * sp.h * 0.05;
        inRot = -dir * (1 - eIn) * 0.020;
      } else if (transKind === 1) {
        inOx = dir * (1 - eIn) * sp.w * 0.20;
        inOy = (1 - eIn) * sp.h * 0.02;
        inScale = 0.96 + eIn * 0.04;
        inRot = dir * (1 - eIn) * 0.022;
      } else if (transKind === 2) {
        inOy = (1 - eIn) * sp.h * 0.16;
        inScale = 0.94 + eIn * 0.06;
        veilVert = true;
      } else {
        inOx = dir * (1 - eIn) * sp.w * 0.14;
        inOy = (1 - eIn) * sp.h * 0.11;
        inScale = 0.91 + eIn * 0.09;
        inRot = -dir * (1 - eIn) * 0.032;
      }

      veilDir = dir;
      veilProgress = clamp01((PRE_OUT + timeSinceStart) / (PRE_OUT + 0.32));
      veilEnergy = Math.sin(veilProgress * Math.PI);
    } else if (timeSinceStart < 0.28) {
      // Opening shot / post-break silky cinema push-in entry
      const p = clamp01(timeSinceStart / 0.28);
      const e = easeCinemaOut(p);
      const dir = (activeShot.seed % 2 === 0) ? 1 : -1;
      inScale = 0.90 + e * 0.10;
      inOy = (1 - e) * sp.h * 0.030;
      inRot = -dir * (1 - e) * 0.016;
      inAlpha = 0.24 + 0.76 * easeCinemaOut(clamp01(timeSinceStart / 0.16));
    }

    // Pre-cut anticipation on activeShot when approaching the next cut (seamless C1 handoff!)
    const timeLeft = activeEffectiveEnd - safeT;
    if (activeShot.hasNextCut && nextShot && timeLeft >= 0 && timeLeft < PRE_OUT) {
      const preU = clamp01((PRE_OUT - timeLeft) / TOTAL_OUT);
      const nextKind = nextShot.index % 4;
      const nextDir = (nextShot.seed % 2 === 0) ? 1 : -1;
      const preT = evalExitTransform(preU, nextKind, nextDir);
      inOx += preT.ox;
      inOy += preT.oy;
      inScale *= preT.scale;
      inRot += preT.rot;
      inAlpha *= preT.alpha;

      veilDir = nextDir;
      veilVert = nextKind === 2;
      veilProgress = clamp01((PRE_OUT - timeLeft) / (PRE_OUT + 0.34));
      veilEnergy = Math.max(veilEnergy, Math.sin(veilProgress * Math.PI));
    } else if (!activeShot.hasNextCut && timeLeft < 0.95) {
      // Silky cinematic outro dissolve when vocal sustain finishes into an interlude or end of song
      const f = 1 - clamp01(timeLeft / 0.95);
      const e = easeSmoothInOut(f);
      inOy -= e * sp.h * 0.025;
      inScale *= (1 + e * 0.08);
      inAlpha *= (1 - e);
    }

    // Subtle luminous anamorphic light-veil bridging shot transitions optically
    if (transVeilSprite) {
      const veilAlpha = veilEnergy * (transparent ? 0.12 : 0.24);
      transVeilSprite.visible = veilAlpha > 0.01;
      if (transVeilSprite.visible) {
        const sweep = (veilProgress - 0.5) * 2;
        if (veilVert) {
          transVeilSprite.position.set(sp.cx, sp.cy - sweep * sp.h * 0.24);
          transVeilSprite.rotation = 0;
          transVeilSprite.width = sp.w * 1.15;
          transVeilSprite.height = sp.h * 0.24;
        } else {
          transVeilSprite.position.set(sp.cx - veilDir * sweep * sp.w * 0.26, sp.cy);
          transVeilSprite.rotation = veilDir * 0.06;
          transVeilSprite.width = sp.w * 1.18;
          transVeilSprite.height = sp.h * 0.22;
        }
        transVeilSprite.alpha = veilAlpha;
      }
    }

    sceneRoot.alpha = 1;
    const camStats = updateSingleShotView(
      view,
      activeShot,
      inOx,
      inOy,
      inScale,
      inRot,
      inAlpha,
      activeEffectiveEnd,
      liveSustainEnv,
    );
    updateDepthPlanes(safeT, camStats.camShiftX, camStats.camShiftY, camStats.camVx, camStats.camVy, audioLevel, audioPulse);

    if (debug && debugTextNode) {
      debugTextNode.text = `shot#${activeShot.index} [${activeShot.grammar} + ${activeShot.motif}] z=${camStats.finalScale.toFixed(2)} | t=${safeT.toFixed(2)}s`;
    }

    renderer.render(stage);
    schedulePreload(programGen);
  }

  const ready = (async () => {
    if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
    if (disposed) return;

    renderer = new PIXI.WebGLRenderer();
    await renderer.init({
      canvas,
      width,
      height,
      resolution: Math.min(1.5, dpr),
      autoDensity: false,
      backgroundAlpha: 0,
      antialias: true,
      // 关闭 preserveDrawingBuffer 恢复 DXGI 零拷贝交换链翻转，零画质折损同时省去每帧全屏显存拷贝
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });

    if (disposed) {
      renderer.destroy();
      renderer = null;
      return;
    }

    sharedTextures.flare = createAnamorphicFlareTexture();
    sharedTextures.aurora = createAuroraOrbTexture();
    sharedTextures.bokeh = createBokehOrbTexture();
    sharedTextures.mote = createMoteTexture();
    sharedTextures.streak = createStreakTexture();
    sharedTextures.star = createStarSparkTexture();
    sharedTextures.ring = createRingTexture();
    sharedTextures.spotlight = createSpotlightBeamTexture();

    stage = new PIXI.Container();
    farPlane = new PIXI.Container();
    sceneRoot = new PIXI.Container();
    sceneRoot.sortableChildren = true;
    fgBokehPlane = new PIXI.Container();
    idleRoot = new PIXI.Container();
    debugRoot = new PIXI.Container();

    safeMaskGfx = new PIXI.Graphics();
    sceneRoot.mask = safeMaskGfx;

    idleGfx = new PIXI.Graphics();
    idleRoot.addChild(idleGfx);

    debugSafeGfx = new PIXI.Graphics();
    debugRoot.addChild(debugSafeGfx);
    if (debug) {
      debugTextNode = new PIXI.Text({
        text: '',
        style: new PIXI.TextStyle({
          fontFamily,
          fontSize: 12,
          fill: theme.accent,
        }),
      });
      debugTextNode.position.set(12, 10);
      debugRoot.addChild(debugTextNode);
    }

    stage.addChild(farPlane, safeMaskGfx, sceneRoot, fgBokehPlane, idleRoot, debugRoot);

    rendererReady = true;
    rebuildBackdropAndDepthPlanes();
    rebuildIdleLabel();
    updateSafeMaskAndFilters();

    if (lastRenderArgs) {
      drawFrameInternal(lastRenderArgs.t, lastRenderArgs.audio);
    } else {
      renderer.render(stage);
    }
    if (!preloadPaused && program.shots.length > 0) {
      schedulePreload(programGen);
    }
  })();

  // Auto-refresh glyph textures if any late-arriving webfont finishes downloading after cold start
  const onFontsLoaded = () => {
    if (disposed || !rendererReady || !renderer) return;
    invalidateProgramAndViews();
    glyphCache.clearAll();
    rebuildIdleLabel();
    if (lastRenderArgs) {
      drawFrameInternal(lastRenderArgs.t, lastRenderArgs.audio);
    }
  };
  if (typeof document !== 'undefined' && document.fonts && typeof document.fonts.addEventListener === 'function') {
    document.fonts.addEventListener('loadingdone', onFontsLoaded);
  }

  return {
    ready,

    setLines(lines, preload = true) {
      if (disposed) return;
      const nextLines = Array.isArray(lines) ? lines : [];
      if (nextLines === currentLinesRef && program.shots.length > 0 && nextLines.length > 0) {
        if (preload && !preloadPaused) schedulePreload(programGen);
        return;
      }
      currentLinesRef = nextLines;
      resetLiveSustain();
      invalidateProgramAndViews();
      program = compileProgram(nextLines);
      preloadAnchorIdx = 0;
      if (preload && !preloadPaused && program.shots.length > 0) {
        schedulePreload(programGen);
      }
    },

    render(t, audio) {
      if (disposed) return;
      lastRenderArgs = { t, audio };
      if (!rendererReady) return;
      drawFrameInternal(t, audio);
    },

    setSize(nextW, nextH, nextDpr) {
      if (disposed) return;
      const w = Math.max(1, Math.round(nextW));
      const h = Math.max(1, Math.round(nextH));
      const d = clamp(Number(nextDpr) || 1, 1, 2);
      const dprChanged = Math.abs(d - dpr) > 0.001;
      if (w === width && h === height && !dprChanged) return;

      width = w;
      height = h;
      dpr = d;

      invalidateProgramAndViews();
      if (dprChanged) {
        glyphCache.clearAll();
      }
      if (rendererReady && renderer) {
        renderer.resize(width, height, dpr);
        rebuildBackdropAndDepthPlanes();
        rebuildIdleLabel();
        updateSafeMaskAndFilters();
        if (lastRenderArgs) {
          drawFrameInternal(lastRenderArgs.t, lastRenderArgs.audio);
        }
      }
    },

    setFontFamily(nextFont) {
      if (disposed) return;
      const f = typeof nextFont === 'string' && nextFont.trim() ? nextFont.trim() : 'sans-serif';
      if (f === fontFamily) return;
      fontFamily = f;
      invalidateProgramAndViews();
      glyphCache.clearAll();
      if (debugTextNode) {
        debugTextNode.style.fontFamily = fontFamily;
      }
      if (rendererReady && renderer) {
        rebuildIdleLabel();
        if (lastRenderArgs) {
          drawFrameInternal(lastRenderArgs.t, lastRenderArgs.audio);
        }
      }
    },

    setAppearance(appearance) {
      if (disposed || !appearance) return;
      let changed = false;
      let needsRebuild = false;
      let needsGlyphRebake = false;
      if (typeof appearance.transparent === 'boolean' && appearance.transparent !== transparent) {
        transparent = appearance.transparent;
        changed = true;
        needsRebuild = true;
      }
      if (typeof appearance.lyricScale === 'number' && Number.isFinite(appearance.lyricScale)) {
        const nextScale = clamp(appearance.lyricScale, 0.75, 1.5);
        if (Math.abs(nextScale - lyricScale) > 0.001) {
          lyricScale = nextScale;
          changed = true;
        }
        if (!appearance.liveScalePreview && Math.abs(lyricScale - bakedGlyphScale) > 0.02) {
          bakedGlyphScale = lyricScale;
          needsGlyphRebake = true;
          needsRebuild = true;
          changed = true;
        }
      }
      if (appearance.theme) {
        const nextInk = parseColorNum(appearance.theme.ink, themeTargetRaw.ink);
        const nextAccent = parseColorNum(appearance.theme.accent, themeTargetRaw.accent);
        const nextDim = parseColorNum(appearance.theme.dim, themeTargetRaw.dim);
        const nextWatermark = appearance.theme.watermark
          ? parseColorNum(appearance.theme.watermark, nextAccent)
          : null;
        const nextMotif = appearance.theme.motif
          ? parseColorNum(appearance.theme.motif, nextAccent)
          : null;
        const nextLight = Boolean(appearance.theme.lightSurface);
        const themeDiff =
          nextInk !== themeTargetRaw.ink ||
          nextAccent !== themeTargetRaw.accent ||
          nextDim !== themeTargetRaw.dim ||
          nextWatermark !== themeTargetRaw.watermark ||
          nextMotif !== themeTargetRaw.motif ||
          nextLight !== themeTargetRaw.lightSurface;

        if (themeDiff || (themeTweenActive && appearance.themeTransitionMs === 0)) {
          const transitionMs =
            typeof appearance.themeTransitionMs === 'number' && Number.isFinite(appearance.themeTransitionMs)
              ? Math.max(0, appearance.themeTransitionMs)
              : 0;
          // Snapshot current live interpolated colors so mid-flight palette sweeps bend smoothly with ZERO snap!
          if (themeTweenActive) {
            stepThemeTween(performance.now());
          }
          themeFrom = {
            ink: themeColors.ink,
            accent: themeColors.accent,
            dim: themeColors.dim,
            wmSolid: themeColors.wmSolid,
            wmOutline: themeColors.wmOutline,
            motifResolved: themeColors.motifResolved,
            hasCustomWm: themeColors.hasCustomWm,
            hasCustomMotif: themeColors.hasCustomMotif,
            lightMix: themeColors.lightMix,
          };
          themeTargetRaw = {
            ink: nextInk,
            accent: nextAccent,
            dim: nextDim,
            watermark: nextWatermark,
            motif: nextMotif,
            lightSurface: nextLight,
          };
          themeTarget = resolveThemeSnapshot(themeTargetRaw);

          if (transitionMs > 16 && rendererReady && renderer) {
            themeTweenActive = true;
            themeTweenStartMs = performance.now();
            themeTweenDurMs = transitionMs;
          } else {
            themeTweenActive = false;
            themeColors.ink = themeTarget.ink;
            themeColors.accent = themeTarget.accent;
            themeColors.dim = themeTarget.dim;
            themeColors.wmSolid = themeTarget.wmSolid;
            themeColors.wmOutline = themeTarget.wmOutline;
            themeColors.motifResolved = themeTarget.motifResolved;
            themeColors.hasCustomWm = themeTarget.hasCustomWm;
            themeColors.hasCustomMotif = themeTarget.hasCustomMotif;
            themeColors.lightMix = themeTarget.lightMix;
            themeColors.lightSurface = nextLight;
            themeColors.watermark = nextWatermark;
            themeColors.motif = nextMotif;
            themeVersion += 1;
            syncDepthPlaneTints();
          }
          changed = true;
          // ZERO shot-view rebuild on pure theme color changes! All GPU tints glide live in-place!
        }
      }
      if (!changed) return;
      if (needsGlyphRebake) {
        glyphCache.clearAll();
      }
      if (needsRebuild) {
        invalidateProgramAndViews();
      }
      if (rendererReady && renderer) {
        if (needsRebuild) {
          rebuildBackdropAndDepthPlanes();
          rebuildIdleLabel();
        }
        if (lastRenderArgs) {
          drawFrameInternal(lastRenderArgs.t, lastRenderArgs.audio);
        }
      }
    },

    setPreloadPaused(paused) {
      if (disposed) return;
      const next = Boolean(paused);
      if (next === preloadPaused) return;
      preloadPaused = next;
      if (preloadPaused) {
        cancelPreload();
      } else if (program.shots.length > 0) {
        schedulePreload(programGen);
      }
    },

    getPreloadStats() {
      return {
        programGen,
        cachedShots: shotViewCache.size,
        pendingUploads: pendingGpuUploads.length,
        preloadPaused,
      };
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      if (typeof document !== 'undefined' && document.fonts && typeof document.fonts.removeEventListener === 'function') {
        document.fonts.removeEventListener('loadingdone', onFontsLoaded);
      }
      lastRenderArgs = null;
      invalidateProgramAndViews();
      glyphCache.clearAll();

      if (backdropTexture) {
        backdropTexture.destroy(true);
        backdropTexture = null;
      }
      for (const k of ['flare', 'aurora', 'bokeh', 'mote', 'streak', 'star', 'ring', 'spotlight']) {
        if (sharedTextures[k]) {
          sharedTextures[k].destroy(true);
          sharedTextures[k] = null;
        }
      }
      if (stage) {
        stage.destroy({ children: true, texture: true });
        stage = null;
      }
      if (renderer) {
        const gl = renderer.gl;
        renderer.destroy();
        if (gl && typeof gl.getExtension === 'function') {
          const loseExt = gl.getExtension('WEBGL_lose_context');
          if (loseExt) loseExt.loseContext();
        }
        renderer = null;
      }
      rendererReady = false;
      if (wrapper.parentNode) {
        wrapper.parentNode.removeChild(wrapper);
      }
    },
  };
}
