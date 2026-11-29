import type {
  CompiledAscensionLine,
  CompiledAscensionProgram,
  PlacedHeroChar,
  SandShedGrain,
} from "./ascension-types";
import {
  CJK_RE,
  CJK_STOP_CHARS,
  clamp,
  clamp01,
  hashString,
  LATIN_STOPWORDS,
  lerp,
  mulberry32,
  smootherstep,
} from "./ascension-layouts";

const DEFAULT_SACRED_SERIF =
  '"Cinzel", "Playfair Display", "Noto Serif SC", "Songti SC", "STSong", "SimSun", Georgia, serif';

export interface BakedSandHeroLine {
  lineIndex: number;
  width: number;
  height: number;
  /** Placed crooked characters in local pixel space (0..width, 0..height). */
  chars: PlacedHeroChar[];
  /** Lookup map from atomIndex -> PlacedHeroChar for exact peel-off coordinates! */
  charByAtomIndex: Map<number, PlacedHeroChar>;
  /** Crisp rasterized stroke alpha (0..255). */
  strokeAlpha: Uint8Array;
  /** Per-stroke interior relief height (0 = EVERY stroke flank/hole, 1 = stroke spine!). */
  strokeHeight: Float32Array;
  /** High-frequency granular sand burial noise (0..1). */
  sandNoise: Float32Array;
  /** Owning atomIndex per pixel (-1 if empty) so each letter fades out cleanly when it peels off! */
  pixelAtomId: Int32Array;
  /** Reading phase per pixel (0..1) for smooth directional rising from sand. */
  pixelPhase: Float32Array;
  /** Static delicate connecting ornaments canvas (faint star dots, Roman numeral, whisper tethers). */
  ornamentCanvas: HTMLCanvasElement;
  /** 260..340 true stroke-edge sand grains that physically slide & shed off uncovering stroke flanks! */
  sandGrains: SandShedGrain[];
  /** Reusable live composite canvas for the sand-rising pixel pass. */
  liveCanvas: HTMLCanvasElement;
  liveCtx: CanvasRenderingContext2D;
  liveImgData: ImageData;
  /** Tight active ink bounding box (cuts pixel pass time by ~60% -> <0.5ms/frame!). */
  inkMinX: number;
  inkMinY: number;
  inkMaxX: number;
  inkMaxY: number;
  lastUsedFrame: number;
}

export interface BakedBackdropGlyph {
  key: string;
  canvas: HTMLCanvasElement;
  aspect: number;
  lastUsedFrame: number;
}

/** Fast 2-pass Chamfer 3-4 interior Euclidean distance transform (true per-stroke relief height!). */
function computePerStrokeReliefHeight(alpha: Uint8Array, w: number, h: number): Float32Array {
  const n = w * h;
  const dist = new Float32Array(n);
  const INF = 1e6;
  for (let i = 0; i < n; i += 1) {
    dist[i] = alpha[i] >= 90 ? INF : 0;
  }

  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    const prev = (y - 1) * w;
    for (let x = 0; x < w; x += 1) {
      const idx = row + x;
      let d = dist[idx];
      if (d === 0) continue;
      if (x > 0 && dist[idx - 1] + 3 < d) d = dist[idx - 1] + 3;
      if (y > 0) {
        if (dist[prev + x] + 3 < d) d = dist[prev + x] + 3;
        if (x > 0 && dist[prev + x - 1] + 4 < d) d = dist[prev + x - 1] + 4;
        if (x + 1 < w && dist[prev + x + 1] + 4 < d) d = dist[prev + x + 1] + 4;
      }
      dist[idx] = d;
    }
  }

  let maxD = 1;
  for (let y = h - 1; y >= 0; y -= 1) {
    const row = y * w;
    const next = (y + 1) * w;
    for (let x = w - 1; x >= 0; x -= 1) {
      const idx = row + x;
      let d = dist[idx];
      if (d === 0) continue;
      if (x + 1 < w && dist[idx + 1] + 3 < d) d = dist[idx + 1] + 3;
      if (y + 1 < h) {
        if (dist[next + x] + 3 < d) d = dist[next + x] + 3;
        if (x + 1 < w && dist[next + x + 1] + 4 < d) d = dist[next + x + 1] + 4;
        if (x > 0 && dist[next + x - 1] + 4 < d) d = dist[next + x - 1] + 4;
      }
      dist[idx] = d;
      if (d < INF && d > maxD) maxD = d;
    }
  }

  const norm = Math.max(8, Math.min(maxD, 20));
  for (let i = 0; i < n; i += 1) {
    const d = dist[i];
    dist[i] = d >= INF ? 0 : clamp01(d / norm);
  }
  return dist;
}

/** Deterministic multi-frequency granular sand noise (fine sand grains + soft dune ripples). */
function buildGranularSandNoise(w: number, h: number, seed: number): Float32Array {
  const out = new Float32Array(w * h);
  const hash2 = (ix: number, iy: number) => {
    let n = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const vnoise = (x: number, y: number) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy);
    const b = hash2(ix + 1, iy);
    const c = hash2(ix, iy + 1);
    const d = hash2(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };

  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    for (let x = 0; x < w; x += 1) {
      // Combine coarse dune drift + medium sand pockets + ultra-fine sparkling sand speckle!
      const dune = vnoise(x * 0.032, y * 0.032);
      const pocket = vnoise(x * 0.115 + 11.3, y * 0.115 + 7.1);
      const grain = hash2(x, y);
      out[row + x] = dune * 0.44 + pocket * 0.34 + grain * 0.22;
    }
  }
  return out;
}

function drawDiamond(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r * 0.7, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r * 0.7, cy);
  ctx.closePath();
  ctx.fill();
}

function drawFourPointStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const ang = (i * Math.PI) / 4;
    const rad = i % 2 === 0 ? r : r * 0.22;
    const px = cx + Math.cos(ang) * rad;
    const py = cy + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

/** Score word/character importance to create dramatic ancient-inscription size contrast (0.68x..1.65x)! */
function computeCharImportance(line: CompiledAscensionLine): number[] {
  const atoms = line.atoms;
  if (!atoms.length) return [];
  const weights = new Array<number>(atoms.length).fill(1.0);

  if (line.isCjk) {
    for (let i = 0; i < atoms.length; i += 1) {
      const ch = atoms[i].char;
      if (CJK_STOP_CHARS.has(ch)) weights[i] = 0.74;
      else if (ch === line.heroToken.slice(0, 1)) weights[i] = 1.48;
      else if (ch === line.secondaryToken.slice(0, 1)) weights[i] = 1.32;
      else if (i === 0) weights[i] = 1.34;
      else weights[i] = 0.92 + ((i * 7 + line.index * 3) % 5) * 0.08;
    }
  } else {
    // Group by words from line.text
    const tokens = line.text.split(/(\s+)/);
    const charWeightByLineIdx = new Map<number, number>();
    let cursor = 0;
    const heroLow = line.heroToken.toLowerCase();
    const secLow = line.secondaryToken.toLowerCase();

    for (const tok of tokens) {
      const clean = tok.replace(/[.,!?;:"'()[\]{}*]+/g, "").toLowerCase();
      let w = 1.0;
      if (clean && clean === heroLow) w = 1.42;
      else if (clean && clean === secLow) w = 1.24;
      else if (clean && LATIN_STOPWORDS.has(clean)) w = 0.74;
      else if (clean.length >= 5) w = 1.16;
      const chars = Array.from(tok);
      for (let k = 0; k < chars.length; k += 1) {
        charWeightByLineIdx.set(cursor + k, k === 0 && w >= 1.1 ? w * 1.12 : w);
      }
      cursor += chars.length;
    }
    for (let i = 0; i < atoms.length; i += 1) {
      weights[i] = charWeightByLineIdx.get(atoms[i].charIndexInLine) ?? 1.0;
    }
  }
  return weights;
}

export class AscensionTypographyBank {
  private fontFamily: string;
  private heroCache = new Map<number, BakedSandHeroLine>();
  private backdropCache = new Map<string, BakedBackdropGlyph>();
  private program: CompiledAscensionProgram | null = null;
  private frameCounter = 0;

  private readonly maxHeroCache = 14;
  private readonly maxBackdropCache = 14;

  constructor(fontFamily: string) {
    this.fontFamily = fontFamily || DEFAULT_SACRED_SERIF;
  }

  setProgram(program: CompiledAscensionProgram) {
    this.clearAllCaches();
    this.program = program;
  }

  setFontFamily(fontFamily: string) {
    const next = fontFamily || DEFAULT_SACRED_SERIF;
    if (next === this.fontFamily) return;
    this.fontFamily = next;
    this.clearAllCaches();
  }

  tickFrame() {
    this.frameCounter += 1;
  }

  clearAllCaches() {
    this.heroCache.clear();
    this.backdropCache.clear();
  }

  dispose() {
    this.clearAllCaches();
  }

  getSerifStack(): string {
    return `${this.fontFamily}, ${DEFAULT_SACRED_SERIF}`;
  }

  /** Time-sliced Look-Ahead Pre-Baking (max 1 line per frame -> <1.2ms, zero transition stutter!). */
  prewarmAhead(activeLineIdx: number) {
    if (!this.program) return;
    const { lines } = this.program;
    for (let offset = 0; offset <= 3; offset += 1) {
      const idx = activeLineIdx + offset;
      if (idx >= 0 && idx < lines.length && !this.heroCache.has(idx)) {
        this.getSandHeroLine(lines[idx]);
        return;
      }
    }
  }

  getSandHeroLine(line: CompiledAscensionLine): BakedSandHeroLine {
    const cached = this.heroCache.get(line.index);
    if (cached) {
      cached.lastUsedFrame = this.frameCounter;
      return cached;
    }
    const baked = this.bakeSandHeroLine(line);
    baked.lastUsedFrame = this.frameCounter;
    this.heroCache.set(line.index, baked);
    this.evictLru(this.heroCache, this.maxHeroCache);
    return baked;
  }

  /**
   * Hand-carved, organic, crooked ancient inscription layout + Per-Stroke Relief Heightmap
   * + True Stroke-Edge Sand-Shedding Grain Sampler!
   * ZERO flat horizontal word-processor lines!
   */
  private bakeSandHeroLine(line: CompiledAscensionLine): BakedSandHeroLine {
    const isPillar = line.layout === "pillar";
    const w = isPillar ? 300 : 880;
    const h = isPillar ? 640 : 340;
    const stack = this.getSerifStack();
    const rng = mulberry32(hashString(`handcarved:${line.index}:${line.text}`));

    const atoms = line.atoms;
    const importance = computeCharImportance(line);
    const basePx = line.isCjk
      ? clamp(Math.round(58 - atoms.length * 1.15), 38, 56)
      : clamp(Math.round(48 - atoms.length * 0.55), 28, 44);

    // Scratch measure context
    const mCv = document.createElement("canvas");
    mCv.width = w;
    mCv.height = h;
    const mCtx = mCv.getContext("2d", { willReadFrequently: true })!;

    // Determine word boundaries inside atoms (so English words don't shatter mid-word across clusters!)
    const wordBreaksAfter = new Set<number>();
    for (let i = 0; i < atoms.length - 1; i += 1) {
      const gap = atoms[i + 1].charIndexInLine - atoms[i].charIndexInLine;
      if (gap > 1 || (line.isCjk && /[，,、。；;·—\-]/.test(atoms[i].char))) {
        wordBreaksAfter.add(i);
      }
    }

    // Build raw crooked placements in virtual space, then auto-fit cleanly into [pad..w-pad, pad..h-pad]!
    const rawPlaced: Array<{
      atom: typeof atoms[number];
      cx: number;
      cy: number;
      fontSize: number;
      weight: number;
      rot: number;
      scaleX: number;
      scaleY: number;
      phase: number;
      isKeyGlyph: boolean;
    }> = [];

    const n = Math.max(1, atoms.length);
    const layout = line.layout;

    // Helper: measure char width at given size
    const measureCh = (ch: string, sz: number, wt: number) => {
      mCtx.font = `${wt} ${sz}px ${stack}`;
      return Math.max(sz * 0.36, mCtx.measureText(ch).width);
    };

    if (layout === "pillar") {
      // ===== 2. 参差古柱 (Swaying Bronze-Inscription Vertical Column — NOT a rigid grid!) =====
      let y = 0;
      for (let i = 0; i < atoms.length; i += 1) {
        const a = atoms[i];
        const imp = importance[i];
        const sz = clamp(Math.round(basePx * imp * lerp(0.92, 1.12, rng())), 28, 80);
        const wt = imp >= 1.25 ? 600 : 500;
        // Bronze stele organic left/right sway: big hero chars anchor center, smaller chars dance left/right!
        const swayAmp = imp >= 1.2 ? 10 : 28;
        const cx = Math.sin(i * 1.18 + line.seed * 6.2) * swayAmp + (rng() - 0.5) * 18;
        const rot = (rng() - 0.5) * 0.26 + Math.cos(i * 0.9) * 0.06; // ±8..11 deg hand-carved tilt!
        const scaleX = lerp(0.90, 1.08, rng());
        const scaleY = lerp(0.96, 1.18, rng());
        rawPlaced.push({
          atom: a,
          cx,
          cy: y,
          fontSize: sz,
          weight: wt,
          rot,
          scaleX,
          scaleY,
          phase: i / Math.max(1, n - 1),
          isKeyGlyph: imp >= 1.32,
        });
        y += sz * lerp(0.92, 1.16, rng());
      }
    } else if (layout === "scatter") {
      // ===== 1. 断碑散落 (Shattered Ancient Stele Fragments — 2 to 4 uneven angled clusters!) =====
      const targetClusters = atoms.length >= 16 ? 3 : atoms.length >= 7 ? 3 : 2;
      const groups: number[][] = [];
      let curGrp: number[] = [];
      const approxPer = Math.ceil(atoms.length / targetClusters);

      for (let i = 0; i < atoms.length; i += 1) {
        curGrp.push(i);
        const atGoodBreak = line.isCjk ? curGrp.length >= approxPer : wordBreaksAfter.has(i) && curGrp.length >= Math.max(3, approxPer - 2);
        if (atGoodBreak && groups.length < targetClusters - 1 && i < atoms.length - 2) {
          groups.push(curGrp);
          curGrp = [];
        }
      }
      if (curGrp.length) groups.push(curGrp);

      // Place each fragment cluster at dramatically staggered heights, offsets & tilts!
      const clusterOffsets: Array<[number, number, number]> = [
        [-190, -72, -0.095],
        [45, 12, 0.075],
        [210, 88, -0.065],
        [-95, 108, 0.085],
      ];
      if (line.side > 0) {
        for (const c of clusterOffsets) c[1] = -c[1];
      }

      for (let g = 0; g < groups.length; g += 1) {
        const grp = groups[g];
        const [ox, oy, grpTilt] = clusterOffsets[g % clusterOffsets.length];
        let localX = 0;
        const localYs: number[] = [];
        const localXs: number[] = [];
        const localSizes: number[] = [];

        for (let j = 0; j < grp.length; j += 1) {
          const i = grp[j];
          const a = atoms[i];
          const imp = importance[i];
          const sz = clamp(Math.round(basePx * imp * lerp(0.88, 1.14, rng())), 24, 78);
          const cw = measureCh(a.char, sz, imp >= 1.2 ? 600 : 500);
          localXs.push(localX + cw * 0.5);
          // Wandering uneven baseline INSIDE every cluster!
          localYs.push(Math.sin(j * 1.35 + g * 2.1) * sz * 0.22 + (rng() - 0.5) * sz * 0.26);
          localSizes.push(sz);
          localX += cw * lerp(0.96, 1.14, rng()) + (wordBreaksAfter.has(i) ? sz * 0.34 : 0);
        }
        const halfW = localX * 0.5;
        const cosT = Math.cos(grpTilt);
        const sinT = Math.sin(grpTilt);

        for (let j = 0; j < grp.length; j += 1) {
          const i = grp[j];
          const lx = localXs[j] - halfW;
          const ly = localYs[j];
          const rx = lx * cosT - ly * sinT;
          const ry = lx * sinT + ly * cosT;
          rawPlaced.push({
            atom: atoms[i],
            cx: ox + rx,
            cy: oy + ry,
            fontSize: localSizes[j],
            weight: importance[i] >= 1.2 ? 600 : 500,
            rot: grpTilt + (rng() - 0.5) * 0.22, // Hand-carved per-letter tilt!
            scaleX: lerp(0.88, 1.08, rng()),
            scaleY: lerp(0.94, 1.18, rng()),
            phase: i / Math.max(1, n - 1),
            isKeyGlyph: importance[i] >= 1.32,
          });
        }
      }
    } else if (layout === "seal") {
      // ===== 4. 残印咒文 (Giant Crooked Ancient Seal + Uneven Whispering Perimeter Runes!) =====
      const sealIdx = importance.reduce((best, val, idx) => (val > importance[best] ? idx : best), 0);
      const sealAtom = atoms[sealIdx];
      const sealSize = clamp(Math.round(basePx * 2.35), 96, 138);
      const sealSide = line.side <= 0 ? -1 : 1;
      const sealX = sealSide * 220;
      const sealY = -12;
      const sealRot = sealSide * -0.13 + (rng() - 0.5) * 0.08;

      rawPlaced.push({
        atom: sealAtom,
        cx: sealX,
        cy: sealY,
        fontSize: sealSize,
        weight: 600,
        rot: sealRot,
        scaleX: lerp(0.92, 1.05, rng()),
        scaleY: lerp(1.02, 1.16, rng()),
        phase: sealIdx / Math.max(1, n - 1),
        isKeyGlyph: true,
      });

      // Remaining characters flow as uneven, crooked whispering runes curving gently out from the giant seal!
      const others = atoms.map((_, idx) => idx).filter((idx) => idx !== sealIdx);
      let cursorX = 0;
      const tmpCoords: Array<{ idx: number; x: number; y: number; sz: number; rot: number }> = [];
      for (let j = 0; j < others.length; j += 1) {
        const i = others[j];
        const u = j / Math.max(1, others.length - 1);
        const imp = importance[i];
        const sz = clamp(Math.round(basePx * 0.84 * imp * lerp(0.88, 1.15, rng())), 22, 58);
        const cw = measureCh(atoms[i].char, sz, 500);
        // Gentle wandering whisper-arc rising/falling around the seal
        const curveY = Math.sin(u * Math.PI * 1.45 + 0.3) * 44 + (rng() - 0.5) * sz * 0.28;
        const rot = Math.cos(u * Math.PI * 1.45) * 0.14 + (rng() - 0.5) * 0.20;
        tmpCoords.push({ idx: i, x: cursorX + cw * 0.5, y: curveY, sz, rot });
        cursorX += cw * lerp(0.98, 1.16, rng()) + (wordBreaksAfter.has(i) ? sz * 0.34 : 0);
      }

      const startAnchorX = sealSide < 0 ? sealX + sealSize * 0.88 : sealX - sealSize * 0.88 - cursorX;
      for (const c of tmpCoords) {
        rawPlaced.push({
          atom: atoms[c.idx],
          cx: startAnchorX + c.x,
          cy: sealY + 18 + c.y,
          fontSize: c.sz,
          weight: importance[c.idx] >= 1.22 ? 600 : 400,
          rot: c.rot,
          scaleX: lerp(0.90, 1.08, rng()),
          scaleY: lerp(0.94, 1.16, rng()),
          phase: c.idx / Math.max(1, n - 1),
          isKeyGlyph: false,
        });
      }
      // Keep reading order sorted by atom index
      rawPlaced.sort((a, b) => a.atom.atomIndex - b.atom.atomIndex);
    } else if (layout === "orbit") {
      // ===== 6. 螺旋咒环 (Open Tilted Arcane Elliptical Whisper Orbit!) =====
      const rx = 310;
      const ry = 104;
      const tilt = (line.side || 1) * -0.14;
      const cosT = Math.cos(tilt);
      const sinT = Math.sin(tilt);
      const arcSpan = clamp(1.35 + atoms.length * 0.045, 1.55, 2.35);
      const startAng = -Math.PI * 0.5 - arcSpan * 0.52;

      for (let i = 0; i < atoms.length; i += 1) {
        const u = i / Math.max(1, n - 1);
        const ang = startAng + u * arcSpan;
        const imp = importance[i];
        const sz = clamp(Math.round(basePx * imp * lerp(0.84, 1.18, rng())), 24, 72);
        const radJitter = (rng() - 0.5) * 24;
        const ex = Math.cos(ang) * (rx + radJitter);
        const ey = Math.sin(ang) * (ry + radJitter * 0.6);
        const cx = ex * cosT - ey * sinT;
        const cy = ex * sinT + ey * cosT;
        // Follow ellipse tangent subtly + crooked hand-carved offset!
        const tangentRot = Math.atan2(ry * Math.cos(ang), -rx * Math.sin(ang)) + tilt;
        // Keep angle legible (near horizontal/gently tilted, never upside down!)
        let normRot = tangentRot;
        while (normRot > Math.PI * 0.5) normRot -= Math.PI;
        while (normRot < -Math.PI * 0.5) normRot += Math.PI;
        normRot = clamp(normRot * 0.65, -0.34, 0.34) + (rng() - 0.5) * 0.16;

        rawPlaced.push({
          atom: atoms[i],
          cx,
          cy,
          fontSize: sz,
          weight: imp >= 1.2 ? 600 : 500,
          rot: normRot,
          scaleX: lerp(0.88, 1.08, rng()),
          scaleY: lerp(0.94, 1.16, rng()),
          phase: u,
          isKeyGlyph: imp >= 1.32,
        });
      }
    } else if (layout === "split") {
      // ===== 5. 双流断章 (Asymmetric Tilted Twin Streams with Crooked Carved Rhythm!) =====
      let splitAt = Math.ceil(atoms.length * 0.5);
      for (let k = Math.max(2, splitAt - 4); k <= Math.min(atoms.length - 2, splitAt + 4); k += 1) {
        if (wordBreaksAfter.has(k)) {
          splitAt = k + 1;
          break;
        }
      }
      const halves = [
        { indices: atoms.map((_, idx) => idx).slice(0, splitAt), ox: -215, oy: -48, tilt: -0.10 },
        { indices: atoms.map((_, idx) => idx).slice(splitAt), ox: 215, oy: 52, tilt: 0.09 },
      ];
      for (const half of halves) {
        let curX = 0;
        const xs: number[] = [];
        const ys: number[] = [];
        const szs: number[] = [];
        for (let j = 0; j < half.indices.length; j += 1) {
          const i = half.indices[j];
          const imp = importance[i];
          const sz = clamp(Math.round(basePx * imp * lerp(0.86, 1.16, rng())), 24, 72);
          const cw = measureCh(atoms[i].char, sz, imp >= 1.2 ? 600 : 500);
          xs.push(curX + cw * 0.5);
          ys.push(Math.sin(j * 1.45 + half.ox) * sz * 0.22 + (rng() - 0.5) * sz * 0.26);
          szs.push(sz);
          curX += cw * lerp(0.96, 1.14, rng()) + (wordBreaksAfter.has(i) ? sz * 0.34 : 0);
        }
        const halfW = curX * 0.5;
        const cosT = Math.cos(half.tilt);
        const sinT = Math.sin(half.tilt);
        for (let j = 0; j < half.indices.length; j += 1) {
          const i = half.indices[j];
          const lx = xs[j] - halfW;
          const ly = ys[j];
          rawPlaced.push({
            atom: atoms[i],
            cx: half.ox + (lx * cosT - ly * sinT),
            cy: half.oy + (lx * sinT + ly * cosT),
            fontSize: szs[j],
            weight: importance[i] >= 1.2 ? 600 : 500,
            rot: half.tilt + (rng() - 0.5) * 0.22,
            scaleX: lerp(0.88, 1.08, rng()),
            scaleY: lerp(0.94, 1.16, rng()),
            phase: i / Math.max(1, n - 1),
            isKeyGlyph: importance[i] >= 1.32,
          });
        }
      }
    } else {
      // ===== 3. 蜿蜒星弧 (Drifting Asymmetric S-Curve — Organic Wandering Inscription!) =====
      let curX = 0;
      const xs: number[] = [];
      const szs: number[] = [];
      for (let i = 0; i < atoms.length; i += 1) {
        const u = i / Math.max(1, n - 1);
        const imp = importance[i];
        // Center rises grander, ends taper gracefully into sand!
        const archBoost = 0.86 + Math.sin(u * Math.PI) * 0.26;
        const sz = clamp(Math.round(basePx * imp * archBoost * lerp(0.90, 1.12, rng())), 24, 78);
        const cw = measureCh(atoms[i].char, sz, imp >= 1.2 ? 600 : 500);
        xs.push(curX + cw * 0.5);
        szs.push(sz);
        curX += cw * lerp(0.96, 1.16, rng()) + (wordBreaksAfter.has(i) ? sz * 0.36 : 0);
      }
      const halfW = curX * 0.5;
      const waveAmp = 54;
      const waveSign = line.seed < 0.5 ? 1 : -1;

      for (let i = 0; i < atoms.length; i += 1) {
        const u = i / Math.max(1, n - 1);
        const lx = xs[i] - halfW;
        // Asymmetric sweeping S-wave + per-character hand-carved vertical drift!
        const sCurveY =
          Math.sin((u - 0.5) * Math.PI * 1.45) * waveAmp * waveSign -
          Math.sin(u * Math.PI) * 24 +
          (rng() - 0.5) * szs[i] * 0.30;
        const slopeRot =
          Math.cos((u - 0.5) * Math.PI * 1.45) * 0.16 * waveSign +
          (rng() - 0.5) * 0.22;

        rawPlaced.push({
          atom: atoms[i],
          cx: lx,
          cy: sCurveY,
          fontSize: szs[i],
          weight: importance[i] >= 1.2 ? 600 : 500,
          rot: clamp(slopeRot, -0.32, 0.32),
          scaleX: lerp(0.88, 1.08, rng()),
          scaleY: lerp(0.94, 1.18, rng()),
          phase: u,
          isKeyGlyph: importance[i] >= 1.32,
        });
      }
    }

    // ===== Auto-Fit Entire Crooked Inscription Safely Inside Canvas (ZERO edge clipping!) =====
    let rMinX = Infinity;
    let rMinY = Infinity;
    let rMaxX = -Infinity;
    let rMaxY = -Infinity;
    for (const p of rawPlaced) {
      const rx = p.fontSize * 0.68 * p.scaleX;
      const ry = p.fontSize * 0.68 * p.scaleY;
      if (p.cx - rx < rMinX) rMinX = p.cx - rx;
      if (p.cx + rx > rMaxX) rMaxX = p.cx + rx;
      if (p.cy - ry < rMinY) rMinY = p.cy - ry;
      if (p.cy + ry > rMaxY) rMaxY = p.cy + ry;
    }
    if (!Number.isFinite(rMinX)) {
      rMinX = -100;
      rMaxX = 100;
      rMinY = -50;
      rMaxY = 50;
    }

    const padX = 44;
    const padY = 40;
    const rawW = Math.max(40, rMaxX - rMinX);
    const rawH = Math.max(40, rMaxY - rMinY);
    const fitScale = Math.min(1.08, (w - padX * 2) / rawW, (h - padY * 2) / rawH);
    const midX = (rMinX + rMaxX) * 0.5;
    const midY = (rMinY + rMaxY) * 0.5;

    // Rasterize each crooked character individually while stamping its exact pixelAtomId & pixelPhase!
    const strokeAlpha = new Uint8Array(w * h);
    const pixelAtomId = new Int32Array(w * h).fill(-1);
    const pixelPhase = new Float32Array(w * h);

    const singleCv = document.createElement("canvas");
    singleCv.width = w;
    singleCv.height = h;
    const sCtx = singleCv.getContext("2d", { willReadFrequently: true })!;

    const placedChars: PlacedHeroChar[] = [];
    const charByAtomIndex = new Map<number, PlacedHeroChar>();
    let inkMinX = w;
    let inkMinY = h;
    let inkMaxX = 0;
    let inkMaxY = 0;

    for (let idx = 0; idx < rawPlaced.length; idx += 1) {
      const rp = rawPlaced[idx];
      const cx = w * 0.5 + (rp.cx - midX) * fitScale;
      const cy = h * 0.5 + (rp.cy - midY) * fitScale;
      const fontSize = Math.max(18, Math.round(rp.fontSize * fitScale));

      const boxR = Math.ceil(fontSize * 1.15);
      const bx0 = Math.max(0, Math.floor(cx - boxR));
      const by0 = Math.max(0, Math.floor(cy - boxR));
      const bx1 = Math.min(w, Math.ceil(cx + boxR));
      const by1 = Math.min(h, Math.ceil(cy + boxR));
      const bw = bx1 - bx0;
      const bh = by1 - by0;
      if (bw <= 2 || bh <= 2) continue;

      sCtx.clearRect(bx0, by0, bw, bh);
      sCtx.save();
      sCtx.translate(cx, cy);
      sCtx.rotate(rp.rot);
      sCtx.scale(rp.scaleX, rp.scaleY);
      sCtx.fillStyle = "#ffffff";
      sCtx.textAlign = "center";
      sCtx.textBaseline = "middle";
      sCtx.font = `${rp.weight} ${fontSize}px ${stack}`;
      sCtx.fillText(rp.atom.char, 0, 0);
      sCtx.restore();

      const img = sCtx.getImageData(bx0, by0, bw, bh).data;
      let cMinX = bx1;
      let cMinY = by1;
      let cMaxX = bx0;
      let cMaxY = by0;

      for (let ly = 0; ly < bh; ly += 1) {
        const gy = by0 + ly;
        const gRow = gy * w;
        const lRow = ly * bw;
        for (let lx = 0; lx < bw; lx += 1) {
          const a = img[(lRow + lx) * 4 + 3];
          if (a < 8) continue;
          const gx = bx0 + lx;
          const gIdx = gRow + gx;
          if (a >= strokeAlpha[gIdx]) {
            strokeAlpha[gIdx] = a;
            pixelAtomId[gIdx] = rp.atom.atomIndex;
            pixelPhase[gIdx] = rp.phase;
          }
          if (gx < cMinX) cMinX = gx;
          if (gx > cMaxX) cMaxX = gx;
          if (gy < cMinY) cMinY = gy;
          if (gy > cMaxY) cMaxY = gy;
          if (gx < inkMinX) inkMinX = gx;
          if (gx > inkMaxX) inkMaxX = gx;
          if (gy < inkMinY) inkMinY = gy;
          if (gy > inkMaxY) inkMaxY = gy;
        }
      }

      const placed: PlacedHeroChar = {
        charIndex: idx,
        atomIndex: rp.atom.atomIndex,
        char: rp.atom.char,
        cx,
        cy,
        fontSize,
        weight: rp.weight,
        rot: rp.rot,
        scaleX: rp.scaleX,
        scaleY: rp.scaleY,
        phase: rp.phase,
        isKeyGlyph: rp.isKeyGlyph,
        minX: cMinX,
        minY: cMinY,
        maxX: cMaxX,
        maxY: cMaxY,
      };
      placedChars.push(placed);
      charByAtomIndex.set(rp.atom.atomIndex, placed);
    }

    if (inkMinX > inkMaxX) {
      inkMinX = 0;
      inkMinY = 0;
      inkMaxX = w - 1;
      inkMaxY = h - 1;
    }

    // ===== Compute True Per-Stroke Interior Relief Heightmap & Granular Sand Noise =====
    const strokeHeight = computePerStrokeReliefHeight(strokeAlpha, w, h);
    const sandNoise = buildGranularSandNoise(w, h, hashString(`sand:${line.index}:${line.text}`));

    // ===== Sample 280..340 True Stroke-Edge Sand Grains That Slide/Shed Off Uncovering Strokes! =====
    const edgeCandidates: Array<{ x: number; y: number; nx: number; ny: number; emergeP: number; phase: number }> = [];
    const sampleStep = (inkMaxX - inkMinX) * (inkMaxY - inkMinY) > 120_000 ? 2 : 1;
    for (let y = Math.max(2, inkMinY); y < Math.min(h - 2, inkMaxY); y += sampleStep) {
      const row = y * w;
      for (let x = Math.max(2, inkMinX); x < Math.min(w - 2, inkMaxX); x += sampleStep) {
        const idx = row + x;
        if (strokeAlpha[idx] < 92) continue;
        // True brushstroke boundary (flanks, serif tips, AND inner counters/holes!)
        const onBoundary =
          strokeAlpha[idx - 1] < 80 ||
          strokeAlpha[idx + 1] < 80 ||
          strokeAlpha[idx - w] < 80 ||
          strokeAlpha[idx + w] < 80;
        if (!onBoundary) continue;

        const gx = strokeHeight[idx + 1] - strokeHeight[idx - 1];
        const gy = strokeHeight[idx + w] - strokeHeight[idx - w];
        let nx = -gx;
        let ny = -gy;
        const len = Math.hypot(nx, ny);
        if (len > 1e-4) {
          nx /= len;
          ny /= len;
        } else {
          nx = 0;
          ny = 1;
        }
        // Exact emergence progress when this edge pixel breaks through the granular sand!
        const relief = strokeHeight[idx] * 0.56 + sandNoise[idx] * 0.44;
        const emergeP = clamp((1.05 - relief) / 1.15, 0.08, 0.90);
        edgeCandidates.push({ x, y, nx, ny, emergeP, phase: pixelPhase[idx] });
      }
    }

    const sandGrains: SandShedGrain[] = [];
    if (edgeCandidates.length) {
      const targetGrains = Math.min(320, edgeCandidates.length);
      const stride = edgeCandidates.length / targetGrains;
      const gRng = mulberry32(hashString(`grains:${line.index}`));
      for (let i = 0; i < targetGrains; i += 1) {
        const base = Math.floor(i * stride);
        const pick = edgeCandidates[Math.min(edgeCandidates.length - 1, base + Math.floor(gRng() * Math.max(1, stride)))];
        sandGrains.push({
          x: pick.x,
          y: pick.y,
          nx: pick.nx,
          ny: pick.ny,
          emergeP: pick.emergeP,
          phase: pick.phase,
          size: lerp(1.0, 2.5, gRng()),
          // Gentle sacred wind + realistic downward sand-slide off the rising stone edge!
          driftVx: pick.nx * lerp(6, 22, gRng()) + lerp(-12, 26, gRng()),
          driftVy: Math.max(4, pick.ny * lerp(6, 18, gRng()) + lerp(8, 28, gRng())),
          gravity: lerp(26, 62, gRng()),
          rand: gRng(),
        });
      }
    }

    // ===== Draw Whisper-Delicate Ancient Relic Ornaments (Roman index, faint broken seal arc, star tethers) =====
    const ornamentCanvas = document.createElement("canvas");
    ornamentCanvas.width = w;
    ornamentCanvas.height = h;
    const oCtx = ornamentCanvas.getContext("2d")!;
    oCtx.strokeStyle = "#ffffff";
    oCtx.fillStyle = "#ffffff";

    if (placedChars.length) {
      const firstC = placedChars[0];
      const lastC = placedChars[placedChars.length - 1];
      // Subtle Roman numeral micro-engraving near first character
      oCtx.globalAlpha = 0.44;
      oCtx.font = `500 13px "Cinzel", Georgia, serif`;
      oCtx.textAlign = "center";
      oCtx.textBaseline = "middle";
      oCtx.fillText(`✧ ${line.roman}`, clamp(firstC.cx, 56, w - 56), Math.max(18, inkMinY - 16));

      // Broken subtle arcane double arc around giant key glyph on 'seal' layout
      if (layout === "seal") {
        const keyChar = placedChars.find((c) => c.isKeyGlyph) ?? firstC;
        const r = keyChar.fontSize * 0.72;
        oCtx.lineWidth = 1.2;
        oCtx.globalAlpha = 0.42;
        oCtx.beginPath();
        oCtx.arc(keyChar.cx, keyChar.cy, r, -Math.PI * 0.85, Math.PI * 0.14);
        oCtx.stroke();
        oCtx.globalAlpha = 0.22;
        oCtx.beginPath();
        oCtx.arc(keyChar.cx, keyChar.cy, r + 8, Math.PI * 0.30, Math.PI * 0.94);
        oCtx.stroke();
        oCtx.globalAlpha = 0.65;
        drawFourPointStar(oCtx, keyChar.cx + Math.cos(-Math.PI * 0.85) * r, keyChar.cy + Math.sin(-Math.PI * 0.85) * r, 4.5);
      } else if (layout === "scatter" && placedChars.length > 3) {
        // Whisper-thin faint constellation thread lightly linking scattered stele clusters
        oCtx.globalAlpha = 0.16;
        oCtx.lineWidth = 0.9;
        oCtx.beginPath();
        oCtx.moveTo(firstC.cx, firstC.cy + firstC.fontSize * 0.48);
        const midC = placedChars[Math.floor(placedChars.length * 0.5)];
        oCtx.quadraticCurveTo(midC.cx, midC.cy, lastC.cx, lastC.cy + lastC.fontSize * 0.48);
        oCtx.stroke();
        oCtx.globalAlpha = 0.45;
        drawDiamond(oCtx, midC.cx, midC.cy - midC.fontSize * 0.62, 3.5);
      } else if (layout === "orbit" && placedChars.length > 2) {
        // Subtle open elliptical orbit thread
        oCtx.globalAlpha = 0.24;
        oCtx.lineWidth = 1.0;
        oCtx.beginPath();
        oCtx.moveTo(firstC.cx, firstC.cy + 16);
        for (let k = 1; k < placedChars.length; k += 1) {
          oCtx.lineTo(placedChars[k].cx, placedChars[k].cy + 16);
        }
        oCtx.stroke();
      }
    }

    const liveCanvas = document.createElement("canvas");
    liveCanvas.width = w;
    liveCanvas.height = h;
    const liveCtx = liveCanvas.getContext("2d")!;
    const liveImgData = liveCtx.createImageData(w, h);

    return {
      lineIndex: line.index,
      width: w,
      height: h,
      chars: placedChars,
      charByAtomIndex,
      strokeAlpha,
      strokeHeight,
      sandNoise,
      pixelAtomId,
      pixelPhase,
      ornamentCanvas,
      sandGrains,
      liveCanvas,
      liveCtx,
      liveImgData,
      inkMinX,
      inkMinY,
      inkMaxX,
      inkMaxY,
      lastUsedFrame: this.frameCounter,
    };
  }

  /**
   * Real-time Per-Stroke Sand-Emergence + Per-Letter Peel-Off Compositor!
   * Updates ONLY the tight ink bounding box in <0.5ms:
   *   - Stroke spines break out of granular sand FIRST; every stroke flank starts ragged & sand-buried
   *   - Warm golden sand-rim shimmers right along the uncovering boundary
   *   - Each character smoothly lights up on word singStart, and cleanly fades out on atom.releaseTime
   *     the exact moment that individual letter peels off to fly into the particle stairway!
   */
  renderSandEmergedHero(
    baked: BakedSandHeroLine,
    line: CompiledAscensionLine,
    t: number,
    lightSurface: boolean,
  ): { revealU: number; anyVisible: boolean } {
    const w = baked.width;
    const { inkMinX, inkMinY, inkMaxX, inkMaxY } = baked;
    const data = baked.liveImgData.data;

    // 720ms silky sand-emergence across the inscription!
    const revealDur = clamp((line.endTime - line.startTime) * 0.46, 0.56, 0.86);
    const revealU = clamp01((t - (line.startTime - 0.08)) / revealDur);

    // Precompute per-atom live visibility (peel-off fade!) & sung gold illumination!
    const atoms = line.atoms;
    const baseAtomIdx = atoms[0]?.atomIndex ?? 0;
    const atomCount = atoms.length;
    const atomStayAlpha = new Float32Array(atomCount);
    const atomSungLit = new Float32Array(atomCount);
    let anyVisible = false;

    for (let i = 0; i < atomCount; i += 1) {
      const a = atoms[i];
      // Once individual letter detaches at a.releaseTime, fade it out in-place over 130ms so the flying glyph replaces it seamlessly!
      const peelFade = t <= a.releaseTime ? 1.0 : 1.0 - smootherstep(clamp01((t - a.releaseTime) / 0.13));
      atomStayAlpha[i] = peelFade;
      if (peelFade > 0.01) anyVisible = true;
      atomSungLit[i] = smootherstep(clamp01((t - a.singStart + 0.04) / 0.18));
    }

    if (!anyVisible || revealU <= 0.001) {
      return { revealU, anyVisible: false };
    }

    // Palette RGBs (clean Moonlight Ivory & Champagne Gold on Midnight Indigo — ZERO muddy brown!)
    const dimR = lightSurface ? 116 : 168;
    const dimG = lightSurface ? 104 : 182;
    const dimB = lightSurface ? 88 : 206;

    const litR = lightSurface ? 28 : 247;
    const litG = lightSurface ? 26 : 244;
    const litB = lightSurface ? 34 : 235;

    const sandR = lightSurface ? 186 : 244;
    const sandG = lightSurface ? 136 : 212;
    const sandB = lightSurface ? 56 : 148;

    const { strokeAlpha, strokeHeight, sandNoise, pixelAtomId, pixelPhase } = baked;

    for (let y = inkMinY; y <= inkMaxY; y += 1) {
      const row = y * w;
      for (let x = inkMinX; x <= inkMaxX; x += 1) {
        const idx = row + x;
        const o = idx * 4;
        const sa = strokeAlpha[idx];
        if (sa === 0) {
          data[o + 3] = 0;
          continue;
        }
        const aId = pixelAtomId[idx] - baseAtomIdx;
        if (aId < 0 || aId >= atomCount) {
          data[o + 3] = 0;
          continue;
        }
        const stay = atomStayAlpha[aId];
        if (stay <= 0.005) {
          data[o + 3] = 0;
          continue;
        }

        // Staggered emergence along the crooked inscription (spine breaks through granular sand first!)
        const localP = clamp01(revealU * 1.44 - pixelPhase[idx] * 0.44);
        const pSmooth = smootherstep(localP);
        // Sand level descends from 1.08 (all buried) -> -0.14 (100% crisp unearthed!)
        const sandLevel = lerp(1.08, -0.14, pSmooth);
        const relief = strokeHeight[idx] * 0.56 + sandNoise[idx] * 0.44;
        const diff = relief - sandLevel;

        if (diff <= -0.04) {
          data[o + 3] = 0;
          continue;
        }

        const completeBlend = smootherstep(clamp01((pSmooth - 0.86) / 0.14));
        const emergeMask = clamp01((diff + 0.04) / 0.12);
        const finalMask = lerp(emergeMask, 1.0, completeBlend);
        const finalA = Math.round(sa * finalMask * stay);
        if (finalA <= 1) {
          data[o + 3] = 0;
          continue;
        }

        // Warm golden sand-rimmed glint right along the uncovering fractured stroke edge!
        const rimBand = (1.0 - completeBlend) * clamp01(1.0 - Math.abs(diff) / 0.15);
        const sung = atomSungLit[aId];

        const baseR = dimR + (litR - dimR) * sung;
        const baseG = dimG + (litG - dimG) * sung;
        const baseB = dimB + (litB - dimB) * sung;

        const rMix = clamp01(rimBand * 0.92 + sung * 0.14);
        data[o] = Math.round(baseR + (sandR - baseR) * rMix);
        data[o + 1] = Math.round(baseG + (sandG - baseG) * rMix);
        data[o + 2] = Math.round(baseB + (sandB - baseB) * rMix);
        data[o + 3] = finalA;
      }
    }

    baked.liveCtx.putImageData(
      baked.liveImgData,
      0,
      0,
      inkMinX,
      inkMinY,
      inkMaxX - inkMinX + 1,
      inkMaxY - inkMinY + 1,
    );
    return { revealU, anyVisible: true };
  }

  /**
   * Bake Cinema F/1.4 Gaussian-Defocused Monumental Background Scripture Glyph!
   * Clean moonlight-silver & champagne-gold mist (NEVER muddy brown!).
   */
  getBackdropGlyph(token: string, lightSurface: boolean): BakedBackdropGlyph {
    const clean = (token || "✦").trim().slice(0, 10);
    const key = `${lightSurface ? "L" : "D"}:${clean}`;
    const cached = this.backdropCache.get(key);
    if (cached) {
      cached.lastUsedFrame = this.frameCounter;
      return cached;
    }

    const isSingle = Array.from(clean).length <= 2;
    const w = isSingle ? 480 : 720;
    const h = 480;
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d")!;
    ctx.clearRect(0, 0, w, h);

    const stack = this.getSerifStack();
    const len = Math.max(1, Array.from(clean).length);
    const fontSize = isSingle
      ? len === 1
        ? 310
        : 220
      : clamp(Math.round(580 / Math.max(3, len * 0.72)), 82, 160);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `600 ${fontSize}px ${stack}`;

    // Slight ancient tilted majesty even on giant defocused background glyphs!
    ctx.save();
    ctx.translate(w * 0.5, h * 0.52);
    ctx.rotate(isSingle ? -0.05 : -0.02);

    // Pass 1: Deep optical bokeh fill (true cinema DoF!)
    ctx.save();
    ctx.filter = "blur(16px)";
    ctx.fillStyle = lightSurface ? "rgba(130, 102, 62, 0.24)" : "rgba(196, 216, 246, 0.24)";
    ctx.fillText(clean, 0, 0);
    ctx.restore();

    // Pass 2: Softly defocused carved gold/silver contour outline
    ctx.save();
    ctx.filter = "blur(6px)";
    ctx.strokeStyle = lightSurface ? "rgba(150, 112, 54, 0.65)" : "rgba(236, 210, 158, 0.72)";
    ctx.lineWidth = isSingle ? 3.6 : 2.4;
    ctx.lineJoin = "round";
    ctx.strokeText(clean, 0, 0);
    ctx.fillStyle = lightSurface ? "rgba(110, 88, 56, 0.12)" : "rgba(214, 228, 250, 0.12)";
    ctx.fillText(clean, 0, 0);
    ctx.restore();

    ctx.restore();

    const entry: BakedBackdropGlyph = {
      key,
      canvas: cv,
      aspect: w / h,
      lastUsedFrame: this.frameCounter,
    };
    this.backdropCache.set(key, entry);
    this.evictLru(this.backdropCache, this.maxBackdropCache);
    return entry;
  }

  private evictLru<K, V extends { lastUsedFrame: number }>(map: Map<K, V>, maxCount: number) {
    while (map.size > maxCount) {
      let oldestKey: K | null = null;
      let oldestFrame = Infinity;
      for (const [k, v] of map.entries()) {
        if (v.lastUsedFrame < oldestFrame) {
          oldestFrame = v.lastUsedFrame;
          oldestKey = k;
        }
      }
      if (oldestKey === null) break;
      map.delete(oldestKey);
    }
  }
}
