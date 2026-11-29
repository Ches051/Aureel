import type {
  LyricStage,
  LyricStageStyleMeta,
  StageAudioFrame,
  StageLine,
  StageOptions,
  StageTheme,
} from "../lyric-stage.js";
import {
  ALL_ASCENSION_FORMS,
  blendStepRect2D,
  clamp,
  clamp01,
  compileAscensionProgram,
  easeVelvetFlight,
  evaluateAutoActState,
  evaluateClimbProgress,
  evaluateInterludeWeight,
  get2DStepRect,
  getApertureAnchor2D,
  getBackdropGlyphAnchors2D,
  getForegroundSafeAnchor2D,
  lerp,
  MORPH_DURATION_SEC,
  mulberry32,
  smootherstep,
} from "./ascension-layouts";
import { AscensionTypographyBank } from "./ascension-typography";
import {
  DEFAULT_ASCENSION_PARAMS,
  type AscensionFormId,
  type AscensionFormSetting,
  type AscensionMotionParams,
  type CompiledAscensionLine,
  type CompiledAscensionProgram,
  type CompiledGlyphAtom,
  type StepRect2D,
} from "./ascension-types";

export const ASCENSION_STAGE_STYLE: LyricStageStyleMeta = {
  id: "ascension",
  name: "登神长阶",
  enName: "ASCENSION STEPS",
  description: "圣沙浮现歪斜古铭文 · 逐字母飞入虚幻粒子长阶 · 星沙书道长河重组",
};

export interface AscensionLyricStage extends LyricStage {
  setMotionParams(patch: Partial<AscensionMotionParams>): void;
  getMotionParams(): AscensionMotionParams;
  getDebugState(): {
    activeForm: AscensionFormId;
    fromForm: AscensionFormId;
    morphU: number;
    climb: number;
    activeLineIndex: number;
    activeLayout: string;
    totalSteps: number;
    actsCount: number;
    interludeWeight: number;
    flyingAtoms: number;
    landedAtoms: number;
  };
}

interface StepParticleSpec {
  /** Normalized horizontal coordinate across the dreamy step cloud (-0.5..+0.5). */
  u: number;
  /** Normalized vertical coordinate (0 = luminous crest, +1 = dreamy trailing stardust mist below). */
  v: number;
  size: number;
  phase: number;
  driftAmp: number;
  driftSpeed: number;
  tint: 0 | 1 | 2; // 0 = moon-silver, 1 = champagne gold, 2 = pure ivory spark
}

interface AmbientMote {
  nx: number;
  ny: number;
  speed: number;
  size: number;
  phase: number;
  isBokeh: boolean;
}

/** Pre-bake soft glowing radial particle stamp sprites for ultra-fast creamy rendering (<1ms for 3,000 particles!). */
function makeGlowSprite(innerRgba: string, midRgba: string, outerRgba: string, px = 32): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = px;
  cv.height = px;
  const ctx = cv.getContext("2d")!;
  const half = px * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, innerRgba);
  grad.addColorStop(0.28, midRgba);
  grad.addColorStop(0.65, outerRgba);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, px, px);
  return cv;
}

function makeBokehSprite(colorRgba: string, rimRgba: string, px = 64): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = px;
  cv.height = px;
  const ctx = cv.getContext("2d")!;
  const half = px * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, colorRgba);
  grad.addColorStop(0.68, rimRgba);
  grad.addColorStop(0.92, "rgba(0,0,0,0)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, px, px);
  return cv;
}

const PARTICLES_PER_STEP = 148;
const STEP_BEHIND_COUNT = 8;
const STEP_AHEAD_COUNT = 13; // 22 dreamy particle steps visible simultaneously

export function createAscensionStage(
  host: HTMLElement,
  opts: StageOptions,
): AscensionLyricStage {
  let width = Math.max(320, Math.round(opts.width || 1280));
  let height = Math.max(240, Math.round(opts.height || 720));
  let dpr = Math.min(2, Math.max(1, opts.dpr || window.devicePixelRatio || 1));
  let transparent = Boolean(opts.transparent);
  let lyricScale = clamp(opts.lyricScale ?? 1.0, 0.75, 1.5);
  let theme: StageTheme = { ...opts.theme };
  let params: AscensionMotionParams = { ...DEFAULT_ASCENSION_PARAMS };
  let preloadPaused = false;
  let disposed = false;

  const canvas = document.createElement("canvas");
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  host.innerHTML = "";
  host.appendChild(canvas);

  const ctx = canvas.getContext("2d", { alpha: true })!;
  const typography = new AscensionTypographyBank(opts.fontFamily);

  // Pre-baked ultra-soft luminous star-sand sprites (Dark Midnight Sanctuary & Warm Alabaster Cathedral!)
  const darkSprites = [
    makeGlowSprite("rgba(225,238,255,0.95)", "rgba(182,210,248,0.48)", "rgba(140,180,240,0.08)", 32), // Moon-silver
    makeGlowSprite("rgba(255,244,218,0.96)", "rgba(238,204,142,0.52)", "rgba(218,174,104,0.10)", 32), // Champagne gold
    makeGlowSprite("rgba(255,252,245,1.00)", "rgba(248,236,210,0.58)", "rgba(225,204,165,0.10)", 32), // Pure ivory spark
  ];
  const lightSprites = [
    makeGlowSprite("rgba(138,104,56,0.85)", "rgba(162,124,68,0.38)", "rgba(176,138,80,0.06)", 32),
    makeGlowSprite("rgba(182,130,52,0.90)", "rgba(196,148,74,0.44)", "rgba(206,162,88,0.08)", 32),
    makeGlowSprite("rgba(86,66,44,0.82)", "rgba(128,98,62,0.34)", "rgba(156,124,80,0.05)", 32),
  ];
  const darkBokeh = makeBokehSprite("rgba(235,214,174,0.14)", "rgba(204,220,248,0.08)", 64);
  const lightBokeh = makeBokehSprite("rgba(186,142,74,0.12)", "rgba(166,126,64,0.06)", 64);

  // Deterministic star-sand particle cloud templates (8 varied cyclic templates so no two steps look identical!)
  const stepCloudTemplates: StepParticleSpec[][] = [];
  for (let tpl = 0; tpl < 8; tpl += 1) {
    const rng = mulberry32(41091 + tpl * 7919);
    const arr: StepParticleSpec[] = [];
    for (let i = 0; i < PARTICLES_PER_STEP; i += 1) {
      // Soft Gaussian-like horizontal bell so ends feather organically into mist (ZERO rectangular cutoff!)
      const uRaw = (rng() + rng() + rng()) / 3 - 0.5;
      const u = clamp(uRaw * 1.18, -0.52, 0.52);
      // 62% form the ethereal shimmering crest & upper cloud; 38% trail delicately below as misty stardust!
      const isCrest = i < PARTICLES_PER_STEP * 0.62;
      const v = isCrest
        ? (rng() - 0.42) * 0.36
        : Math.pow(rng(), 1.35) * 1.25 - 0.1;
      const size = isCrest ? lerp(2.2, 5.4, rng()) : lerp(1.8, 4.4, rng());
      const tint = (rng() < 0.48 ? 0 : rng() < 0.84 ? 1 : 2) as 0 | 1 | 2;
      arr.push({
        u,
        v,
        size,
        phase: rng() * Math.PI * 2,
        driftAmp: lerp(1.2, 4.8, rng()),
        driftSpeed: lerp(0.55, 1.45, rng()),
        tint,
      });
    }
    stepCloudTemplates.push(arr);
  }

  // Ambient ascending sacred motes + 10 soft corner Bokeh discs
  const ambientMotes: AmbientMote[] = [];
  const ambRng = mulberry32(88317);
  for (let i = 0; i < 115; i += 1) {
    const isBokeh = i >= 105;
    ambientMotes.push({
      nx: isBokeh ? (i % 2 === 0 ? lerp(0.03, 0.16, ambRng()) : lerp(0.84, 0.97, ambRng())) : ambRng(),
      ny: ambRng(),
      speed: isBokeh ? lerp(0.008, 0.015, ambRng()) : lerp(0.012, 0.032, ambRng()),
      size: isBokeh ? lerp(26, 54, ambRng()) : lerp(2.2, 5.6, ambRng()),
      phase: ambRng() * Math.PI * 2,
      isBokeh,
    });
  }

  // Runtime state
  let program: CompiledAscensionProgram = compileAscensionProgram([]);
  let lastRenderTime = 0;
  let smoothAudioLevel = 0;
  let smoothAudioPulse = 0;
  let smoothClimax = 0;
  let lastActiveForm: AscensionFormId = "sanctum";

  let manualMorph: {
    fromForm: AscensionFormId;
    toForm: AscensionFormId;
    startT: number;
    duration: number;
  } | null = null;

  const debugState = {
    activeForm: "sanctum" as AscensionFormId,
    fromForm: "sanctum" as AscensionFormId,
    morphU: 1,
    climb: 0,
    activeLineIndex: -1,
    activeLayout: "idle",
    totalSteps: 1,
    actsCount: 1,
    interludeWeight: 0,
    flyingAtoms: 0,
    landedAtoms: 0,
  };

  /** Compute exact screen-space (x, y) of a hero foreground inscription box. */
  function computeHeroScreenBox(
    line: CompiledAscensionLine,
    bakedW: number,
    bakedH: number,
    form: AscensionFormId,
  ): { x: number; y: number; drawW: number; drawH: number; scale: number } {
    const anchor = getForegroundSafeAnchor2D(line.layout, line.side, form);
    const maxW = width * anchor.maxW * lyricScale;
    const maxH = height * anchor.maxH * lyricScale;
    const scale = Math.min(maxW / bakedW, maxH / bakedH);
    const drawW = bakedW * scale;
    const drawH = bakedH * scale;
    const cx = clamp(width * anchor.nx, drawW * 0.5 + 24, width - drawW * 0.5 - 24);
    const cy = clamp(height * anchor.ny, drawH * 0.5 + 24, height - drawH * 0.5 - 24);
    return { x: cx - drawW * 0.5, y: cy - drawH * 0.5, drawW, drawH, scale };
  }

  /** Compute exact screen-space landing position of an atomic glyph on its target step! */
  function getAtomStepScreenPos(
    atom: CompiledGlyphAtom,
    rect: StepRect2D,
  ): { x: number; y: number; fontSize: number; rot: number } {
    const lx = (atom.slotU - 0.5) * rect.width * 0.90;
    const ly = atom.weaveV * rect.height * 0.88 + rect.height * 0.14;
    const cosA = Math.cos(rect.angle);
    const sinA = Math.sin(rect.angle);
    const x = rect.cx + lx * cosA - ly * sinA;
    const y = rect.y + lx * sinA + ly * cosA;
    const baseStepFont = (atom.isCjk ? 25 : 21) * clamp(rect.scale, 0.36, 1.24) * lyricScale;
    return {
      x,
      y,
      fontSize: clamp(baseStepFont * atom.scaleJitter, 9, 44),
      rot: rect.angle + atom.rotJitter,
    };
  }

  /** Layer 1 & 2: Clean Midnight-Indigo / Warm Alabaster Sky + Soft Volumetric Moonlight God Rays + Broken Astrolabe + Ornaments */
  function drawSanctuaryAtmosphere(
    t: number,
    form: AscensionFormId,
    lightSurface: boolean,
    sacred: number,
  ) {
    const W = width;
    const H = height;
    const ap = getApertureAnchor2D(form);
    const apX = W * (ap.x + Math.sin(t * 0.11) * 0.015);
    const apY = H * (ap.y + Math.cos(t * 0.14) * 0.012);
    const climaxBoost = 1 + smoothClimax * 0.22 + smoothAudioLevel * 0.12;

    // 1. Deep Nocturnal Indigo-Black Sky OR Morning Alabaster Sky (ZERO muddy brown!)
    if (!transparent) {
      const skyGrad = ctx.createLinearGradient(0, 0, 0, H);
      if (lightSurface) {
        skyGrad.addColorStop(0, "#f9f5ec");
        skyGrad.addColorStop(0.55, "#f2eadc");
        skyGrad.addColorStop(1, "#e8decb");
      } else {
        skyGrad.addColorStop(0, "#040712");
        skyGrad.addColorStop(0.48, "#091022");
        skyGrad.addColorStop(1, "#05070f");
      }
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, W, H);
    }

    // 2. Soft Celestial Moonlight-Gold Aperture Aura (broad, velvety, never clipped pure white!)
    ctx.save();
    ctx.globalCompositeOperation = lightSurface ? "source-over" : "screen";
    const auraR = Math.max(W, H) * 0.56;
    const aura = ctx.createRadialGradient(apX, apY, 0, apX, apY, auraR);
    if (lightSurface) {
      aura.addColorStop(0, `rgba(255, 249, 232, ${0.72 * sacred})`);
      aura.addColorStop(0.32, `rgba(232, 200, 140, ${0.22 * sacred})`);
      aura.addColorStop(0.7, "rgba(232, 200, 140, 0.04)");
      aura.addColorStop(1, "rgba(232, 200, 140, 0)");
    } else {
      aura.addColorStop(0, `rgba(238, 224, 198, ${0.24 * sacred * climaxBoost})`);
      aura.addColorStop(0.24, `rgba(176, 204, 244, ${0.14 * sacred * climaxBoost})`);
      aura.addColorStop(0.55, `rgba(116, 146, 204, ${0.05 * sacred})`);
      aura.addColorStop(1, "rgba(20, 30, 56, 0)");
    }
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, W, H);

    // 3. Broad Velvety Diagonal Volumetric God Rays originating cleanly ABOVE viewport (ZERO pointy cone!)
    const rayTopX = apX + (ap.x > 0.55 ? W * 0.14 : -W * 0.04);
    const rayTopY = -H * 0.36;
    const rayCount = 6;
    for (let i = 0; i < rayCount; i += 1) {
      const frac = (i / (rayCount - 1)) - 0.5;
      const sway = Math.sin(t * (0.14 + i * 0.025) + i * 1.9) * 0.06;
      const ang = (ap.x > 0.55 ? 0.32 : 0.0) + frac * 0.62 + sway;
      const rayLen = Math.hypot(W, H) * 1.25;
      const halfSpread = W * (0.045 + (i % 3) * 0.022);
      const intensity = (0.042 + 0.022 * Math.sin(t * 0.32 + i * 2.3)) * sacred * climaxBoost;

      ctx.save();
      ctx.translate(rayTopX, rayTopY);
      ctx.rotate(ang);
      const rg = ctx.createLinearGradient(0, 0, 0, rayLen);
      if (lightSurface) {
        rg.addColorStop(0, "rgba(222, 182, 108, 0)");
        rg.addColorStop(0.28, `rgba(222, 182, 108, ${intensity * 1.5})`);
        rg.addColorStop(0.78, `rgba(222, 182, 108, ${intensity * 0.55})`);
        rg.addColorStop(1, "rgba(222, 182, 108, 0)");
      } else {
        const isWarm = i % 2 === 0;
        const rgb = isWarm ? "238, 214, 168" : "188, 214, 250";
        rg.addColorStop(0, `rgba(${rgb}, 0)`);
        rg.addColorStop(0.26, `rgba(${rgb}, ${intensity})`);
        rg.addColorStop(0.76, `rgba(${rgb}, ${intensity * 0.38})`);
        rg.addColorStop(1, `rgba(${rgb}, 0)`);
      }
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(-halfSpread * 0.38, 0);
      ctx.lineTo(halfSpread * 0.38, 0);
      ctx.lineTo(halfSpread * 2.2, rayLen);
      ctx.lineTo(-halfSpread * 2.2, rayLen);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // 4. Broken Anti-Aliased Celestial Astrolabe (1/3 open gap + 12-house micro ticks)
    const astroR = Math.min(W, H) * (0.165 + smoothAudioPulse * 0.004);
    ctx.save();
    ctx.translate(apX, apY);
    const strokeMain = lightSurface
      ? `rgba(154, 114, 52, ${0.34 * sacred})`
      : `rgba(232, 208, 164, ${0.30 * sacred})`;
    const strokeSub = lightSurface
      ? `rgba(154, 114, 52, ${0.18 * sacred})`
      : `rgba(190, 214, 248, ${0.19 * sacred})`;

    // Outer broken arc
    ctx.lineWidth = 1.05;
    ctx.strokeStyle = strokeMain;
    const rot1 = t * 0.022;
    ctx.beginPath();
    ctx.arc(0, 0, astroR, rot1 + 0.35, rot1 + Math.PI * 1.62);
    ctx.stroke();

    // Mid counter-rotating broken arc
    ctx.lineWidth = 0.85;
    ctx.strokeStyle = strokeSub;
    const rot2 = -t * 0.03 + 1.1;
    ctx.beginPath();
    ctx.arc(0, 0, astroR * 0.78, rot2 + 0.5, rot2 + Math.PI * 1.54);
    ctx.stroke();

    // Subtle inner climax arc
    if (smoothClimax > 0.04) {
      ctx.strokeStyle = lightSurface
        ? `rgba(176, 128, 52, ${0.28 * smoothClimax * sacred})`
        : `rgba(242, 214, 158, ${0.26 * smoothClimax * sacred})`;
      ctx.beginPath();
      ctx.arc(0, 0, astroR * 0.56, rot1 * 1.4, rot1 * 1.4 + Math.PI * 1.38);
      ctx.stroke();
    }

    // 12-house ultra-fine radial ticks
    ctx.strokeStyle = strokeSub;
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 12; i += 1) {
      const a = rot1 + (i / 12) * Math.PI * 2;
      const r0 = astroR + 2;
      const r1 = astroR + (i % 3 === 0 ? 10 : 5);
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
      ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
      ctx.stroke();
    }
    ctx.restore();

    // 5. Vertical Ethereal Plumb-Lines (0.75px feathered gold/silver silk threads + ascending diamond beads)
    const plumbXs = [0.09, 0.91];
    ctx.save();
    for (let i = 0; i < plumbXs.length; i += 1) {
      const px = W * plumbXs[i];
      const grad = ctx.createLinearGradient(0, H * 0.06, 0, H * 0.94);
      const col = lightSurface ? "154, 114, 52" : "206, 222, 248";
      grad.addColorStop(0, `rgba(${col}, 0)`);
      grad.addColorStop(0.24, `rgba(${col}, ${0.14 * sacred})`);
      grad.addColorStop(0.76, `rgba(${col}, ${0.14 * sacred})`);
      grad.addColorStop(1, `rgba(${col}, 0)`);
      ctx.strokeStyle = grad;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(px, H * 0.06);
      ctx.lineTo(px, H * 0.94);
      ctx.stroke();

      // Ascending tiny diamond light bead
      const beadProg = (t * (0.025 + i * 0.008) + i * 0.41) % 1;
      const by = lerp(H * 0.88, H * 0.12, beadProg);
      const bAlpha = Math.sin(beadProg * Math.PI) * 0.45 * sacred;
      ctx.fillStyle = lightSurface ? `rgba(176,126,52,${bAlpha})` : `rgba(242,218,172,${bAlpha})`;
      ctx.beginPath();
      ctx.moveTo(px, by - 4);
      ctx.lineTo(px + 2.6, by);
      ctx.lineTo(px, by + 4);
      ctx.lineTo(px - 2.6, by);
      ctx.closePath();
      ctx.fill();
    }

    // 6. Ultra-faint Peripheral Phantom Cathedral Arch Ribs (outer flanks ONLY — center 100% open!)
    if (form === "sanctum" || form === "colonnade" || form === "cloister") {
      ctx.lineWidth = 1.0;
      ctx.strokeStyle = lightSurface
        ? `rgba(154, 114, 52, ${0.09 * sacred})`
        : `rgba(198, 218, 248, ${0.08 * sacred})`;
      ctx.beginPath();
      ctx.arc(W * 0.72, H * 0.92, Math.max(W, H) * 0.78, Math.PI * 1.04, Math.PI * 1.38);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(W * 0.28, H * 0.92, Math.max(W, H) * 0.78, -Math.PI * 0.38, -Math.PI * 0.04);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Layer 3: Cinema F/1.4 Gaussian-Defocused Monumental Background Glyphs (catching moonlight god rays!) */
  function drawBackdropGlyphs(
    t: number,
    form: AscensionFormId,
    latestStartedIdx: number,
    climb: number,
    lightSurface: boolean,
    isMorphing: boolean,
    morphU: number,
  ) {
    if (params.backdropGlyphs <= 0.01 || latestStartedIdx < 0) return;
    const { lines } = program;
    const pairIdx = Math.floor(latestStartedIdx / 2) * 2;
    const l0 = lines[pairIdx];
    const l1 = pairIdx + 1 < lines.length ? lines[pairIdx + 1] : null;
    if (!l0) return;

    const tokens = [l0.heroToken, l0.secondaryToken || l1?.heroToken || ""];
    const anchors = getBackdropGlyphAnchors2D(form);
    const pairStart = l0.startTime;
    const pairEnd = (l1?.endTime ?? l0.endTime) + 2.4;
    const fadeIn = smootherstep(clamp01((t - pairStart + 0.4) / 1.2));
    const fadeOut = 1 - smootherstep(clamp01((t - (pairEnd - 1.3)) / 1.3));
    const baseOp = (lightSurface ? 0.28 : 0.30) * params.backdropGlyphs * fadeIn * fadeOut;
    const morphDim = isMorphing ? 1 - Math.sin(morphU * Math.PI) * 0.35 : 1;
    const alpha = baseOp * morphDim;
    if (alpha < 0.005) return;

    ctx.save();
    ctx.globalCompositeOperation = lightSurface ? "source-over" : "screen";
    for (let i = 0; i < 2; i += 1) {
      const tok = tokens[i];
      if (!tok) continue;
      const baked = typography.getBackdropGlyph(tok, lightSurface);
      const a = anchors[i] ?? anchors[0];
      const drawH = height * a.scale;
      const drawW = drawH * baked.aspect;
      // Serene deep parallax drift + subtle sunbeam breath
      const sunPulse = 0.84 + 0.16 * Math.sin(t * 0.55 + i * 2.1);
      const px = width * a.nx + Math.sin(t * 0.14 + i * 2.0) * 14;
      const py = height * a.ny - ((climb * 7) % 36) + 12;
      ctx.globalAlpha = alpha * sunPulse;
      ctx.drawImage(baked.canvas, px - drawW * 0.5, py - drawH * 0.5, drawW, drawH);
    }
    ctx.restore();
  }

  /**
   * Layer 4: THE DREAMY STAR-SAND PARTICLE STAIRWAY (ZERO HARD LINES! ZERO 3D BOXES!)
   * - Unfilled steps: ethereal, gently breathing clouds of floating star-sand particles
   * - Filled steps: crooked, overlapping, semi-veiled letters visibly embedded INSIDE the star-sand cloud,
   *   physically condensing & warming surrounding stardust particles around every landed letter!
   */
  function drawParticleStairway(
    t: number,
    fromForm: AscensionFormId,
    toForm: AscensionFormId,
    morphU: number,
    climb: number,
    lightSurface: boolean,
  ): { landedCount: number; stepRects: Map<number, StepRect2D> } {
    const isMorphing = fromForm !== toForm && morphU > 0.001 && morphU < 0.999;
    const anchorStep = Math.floor(Math.max(2.0, climb));
    const minStep = Math.max(0, anchorStep - STEP_BEHIND_COUNT);
    const maxStep = anchorStep + STEP_AHEAD_COUNT;

    const stepRects = new Map<number, StepRect2D>();
    const ordered: Array<{ stepIdx: number; rect: StepRect2D }> = [];

    for (let s = minStep; s <= maxStep; s += 1) {
      const rA = get2DStepRect(fromForm, s, climb, width, height, t);
      const rB = get2DStepRect(toForm, s, climb, width, height, t);
      const rect = isMorphing ? blendStepRect2D(rA, rB, morphU) : rB;
      stepRects.set(s, rect);
      if (rect.alpha > 0.015) {
        ordered.push({ stepIdx: s, rect });
      }
    }

    // Depth sort (distant horizon & spiral back-pass draw first, near foreground draws on top!)
    ordered.sort((a, b) => a.rect.zOrder - b.rect.zOrder);

    const sprites = lightSurface ? lightSprites : darkSprites;
    const serifStack = typography.getSerifStack();
    const veil = params.veilSoftness;
    const sacred = params.sacredLight;
    // During 3.2s constellation morph, smoothly hide static steps as the swirling star-sand river takes over!
    const staticStepVisibility = isMorphing ? 1 - smootherstep(Math.sin(morphU * Math.PI)) * 0.90 : 1;

    let totalLanded = 0;

    for (const { stepIdx, rect } of ordered) {
      const stepAlpha = rect.alpha * staticStepVisibility;
      if (stepAlpha < 0.012) continue;

      const atomsOnStep = program.stepAtoms.get(stepIdx) ?? [];
      // Collect landed atoms on this step + fill ratio
      const landedAtoms: CompiledGlyphAtom[] = [];
      let newestLandingAge = 99;
      for (const a of atomsOnStep) {
        if (t >= a.landTime - 0.14) {
          landedAtoms.push(a);
          const age = t - a.landTime;
          if (age >= -0.14 && age < newestLandingAge) newestLandingAge = age;
        }
      }
      totalLanded += landedAtoms.length;
      const fillRatio = clamp01(landedAtoms.length / 18);

      ctx.save();
      ctx.translate(rect.cx, rect.y);
      ctx.rotate(rect.angle);

      // 4A. Subtle Vertical Silk Plumb Thread (for Floating Relics / Cloister Landings)
      if (rect.silkThread > 0.05) {
        const threadH = height * 0.22 * rect.scale;
        const tg = ctx.createLinearGradient(0, -threadH, 0, threadH * 0.7);
        const col = lightSurface ? "154, 114, 52" : "196, 218, 248";
        tg.addColorStop(0, `rgba(${col}, 0)`);
        tg.addColorStop(0.5, `rgba(${col}, ${0.14 * rect.silkThread * stepAlpha * sacred})`);
        tg.addColorStop(1, `rgba(${col}, 0)`);
        ctx.strokeStyle = tg;
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        ctx.moveTo(0, -threadH);
        ctx.lineTo(0, threadH * 0.7);
        ctx.stroke();
      }

      // 4B. Ethereal Dreamy Star-Sand Mist Wash (ZERO hard rectangle border! Pure feathered ellipse cloud!)
      ctx.save();
      ctx.globalCompositeOperation = lightSurface ? "source-over" : "screen";
      ctx.scale(1, Math.max(0.18, rect.height / Math.max(24, rect.width * 0.55)));
      const mistR = rect.width * 0.56;
      const mist = ctx.createRadialGradient(0, 0, 0, 0, 0, mistR);
      const mistBoost = lerp(0.55, 1.35, fillRatio);
      if (lightSurface) {
        mist.addColorStop(0, `rgba(202, 160, 92, ${0.14 * mistBoost * stepAlpha * sacred})`);
        mist.addColorStop(0.55, `rgba(186, 146, 86, ${0.06 * mistBoost * stepAlpha * sacred})`);
        mist.addColorStop(1, "rgba(186, 146, 86, 0)");
      } else {
        const r = Math.round(lerp(168, 232, fillRatio));
        const g = Math.round(lerp(198, 206, fillRatio));
        const b = Math.round(lerp(244, 154, fillRatio));
        mist.addColorStop(0, `rgba(${r},${g},${b}, ${0.12 * mistBoost * stepAlpha * sacred})`);
        mist.addColorStop(0.52, `rgba(${r},${g},${b}, ${0.048 * mistBoost * stepAlpha * sacred})`);
        mist.addColorStop(1, `rgba(${r},${g},${b}, 0)`);
      }
      ctx.fillStyle = mist;
      ctx.beginPath();
      ctx.arc(0, 0, mistR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 4C. 148 Dreamy Breathing Star-Sand Particles Forming the Intangible Step Silhouette!
      // Particles physically condense & warm toward champagne gold right around landed letters!
      const tpl = stepCloudTemplates[stepIdx % stepCloudTemplates.length];
      ctx.save();
      ctx.globalCompositeOperation = lightSurface ? "source-over" : "lighter";

      for (let i = 0; i < tpl.length; i += 1) {
        const pt = tpl[i];
        let px = pt.u * rect.width;
        let py = pt.v * rect.height;

        // Gentle breathing wave drift so the step feels ethereal & alive
        px += Math.sin(t * pt.driftSpeed + pt.phase) * pt.driftAmp * rect.scale;
        py += Math.cos(t * pt.driftSpeed * 0.8 + pt.phase * 1.3) * pt.driftAmp * 0.65 * rect.scale;

        // Check proximity to any landed letter on this step -> condense & warm stardust around letters!
        let nearLetter = 0;
        if (landedAtoms.length > 0) {
          const pU = pt.u + 0.5;
          for (let li = 0; li < landedAtoms.length; li += 1) {
            const dU = Math.abs(pU - landedAtoms[li].slotU);
            if (dU < 0.09) {
              const pull = 1 - dU / 0.09;
              if (pull > nearLetter) nearLetter = pull;
            }
          }
          // Pull condensing sand gently closer to the step crest when filled!
          py *= lerp(1.0, 0.72, nearLetter * 0.65);
        }

        const twinkle = 0.62 + 0.38 * Math.sin(t * (1.2 + pt.driftSpeed * 0.8) + pt.phase);
        const pAlpha =
          stepAlpha *
          twinkle *
          sacred *
          lerp(0.24, 0.74, clamp01(fillRatio * 0.55 + nearLetter * 0.75)) *
          (pt.v < 0.25 ? 1.15 : 0.65);
        if (pAlpha < 0.015) continue;

        const sz = pt.size * clamp(rect.scale, 0.42, 1.25) * lerp(0.95, 1.32, nearLetter);
        const spriteIdx = nearLetter > 0.35 ? 1 : pt.tint;
        ctx.globalAlpha = clamp(pAlpha, 0, 0.92);
        ctx.drawImage(sprites[spriteIdx], px - sz, py - sz, sz * 2, sz * 2);
      }
      ctx.restore();

      // 4D. CROOKED, OVERLAPPING, SEMI-VEILED LETTERS EMBEDDED DIRECTLY INSIDE THE STAR-SAND STEP!
      if (landedAtoms.length > 0) {
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (let i = 0; i < landedAtoms.length; i += 1) {
          const atom = landedAtoms[i];
          const landU = smootherstep(clamp01((t - (atom.landTime - 0.14)) / 0.26));
          const flashAge = t - atom.landTime;
          const landFlash = flashAge >= -0.05 && flashAge < 0.72 ? Math.exp(-Math.max(0, flashAge) * 5.0) : 0;

          const lx = (atom.slotU - 0.5) * rect.width * 0.90;
          const ly = atom.weaveV * rect.height * 0.88 + rect.height * 0.14;
          const fontSize = clamp(
            (atom.isCjk ? 25 : 21) * clamp(rect.scale, 0.36, 1.24) * lyricScale * atom.scaleJitter,
            9,
            44,
          );

          // Depth layer opacity (deep veiled echo vs luminous crest) modulated by user veilSoftness!
          const layerOp = atom.layer === 0 ? 0.34 : atom.layer === 1 ? 0.58 : 0.82;
          const finalAlpha = stepAlpha * landU * lerp(layerOp * 1.12, layerOp * 0.76, veil);
          if (finalAlpha < 0.015) continue;

          ctx.save();
          ctx.translate(lx, ly);
          ctx.rotate(atom.rotJitter);

          // Soft veiled stardust halo around the crooked embedded letter (creates the dreamy half-blurred inscription look!)
          ctx.font = `${atom.layer === 2 ? 600 : 500} ${Math.round(fontSize)}px ${serifStack}`;
          if (veil > 0.2 && fontSize >= 12) {
            ctx.shadowColor = lightSurface
              ? `rgba(176, 128, 54, ${0.42 * veil})`
              : `rgba(236, 206, 150, ${0.55 * veil + landFlash * 0.35})`;
            ctx.shadowBlur = lerp(2, 12, veil) * clamp(rect.scale, 0.4, 1.2) + landFlash * 8;
          }

          if (lightSurface) {
            ctx.fillStyle =
              landFlash > 0.1
                ? `rgba(182, 122, 36, ${clamp(finalAlpha + landFlash * 0.4, 0, 0.95)})`
                : `rgba(42, 34, 26, ${finalAlpha * 0.88})`;
          } else {
            const warm = atom.layer === 2 || landFlash > 0.1;
            ctx.fillStyle = warm
              ? `rgba(248, 232, 198, ${clamp(finalAlpha + landFlash * 0.35, 0, 0.96)})`
              : `rgba(206, 222, 246, ${finalAlpha * 0.84})`;
          }
          ctx.fillText(atom.char, 0, 0);

          // Tiny delicate landing consecration star-sand spark right on arrival!
          if (landFlash > 0.06) {
            ctx.shadowBlur = 0;
            ctx.globalCompositeOperation = lightSurface ? "source-over" : "lighter";
            const sparkR = (10 + (1 - landFlash) * 18) * clamp(rect.scale, 0.4, 1.2);
            ctx.globalAlpha = landFlash * 0.72 * stepAlpha;
            ctx.drawImage(sprites[1], -sparkR, -sparkR, sparkR * 2, sparkR * 2);
          }
          ctx.restore();
        }
      }

      ctx.restore();
    }

    return { landedCount: totalLanded, stepRects };
  }

  /**
   * Layer 5: UNMISTAKABLE INDIVIDUAL LETTER-BY-LETTER FLIGHT STREAM!
   * Every single letter detaches from its EXACT crooked pixel inside the foreground inscription,
   * glides along a silky 0-initial-velocity curved Bézier arc trailing golden sand motes,
   * and lands right inside its target star-sand particle step!
   */
  function drawFlyingLetterStream(
    t: number,
    activeForm: AscensionFormId,
    stepRects: Map<number, StepRect2D>,
    climb: number,
    lightSurface: boolean,
  ): number {
    const sprites = lightSurface ? lightSprites : darkSprites;
    const serifStack = typography.getSerifStack();
    let flyingCount = 0;

    // Inspect only lines within potential flight window
    const { lines } = program;
    for (let li = 0; li < lines.length; li += 1) {
      const line = lines[li];
      if (t < line.startTime || t > line.endTime + 3.2) continue;

      const baked = typography.getSandHeroLine(line);
      const box = computeHeroScreenBox(line, baked.width, baked.height, activeForm);

      for (let ai = 0; ai < line.atoms.length; ai += 1) {
        const atom = line.atoms[ai];
        if (t < atom.releaseTime || t > atom.landTime) continue;

        const placed = baked.charByAtomIndex.get(atom.atomIndex);
        if (!placed) continue;

        const flightU = clamp01((t - atom.releaseTime) / Math.max(0.2, atom.flightDur));
        const ease = easeVelvetFlight(flightU);
        const inv = 1 - ease;

        // Exact pixel where this crooked letter JUST stood in the foreground inscription!
        const sx = box.x + placed.cx * box.scale;
        const sy = box.y + placed.cy * box.scale;
        const sSize = placed.fontSize * box.scale;
        const sRot = placed.rot;

        // Exact destination slot inside the growing star-sand particle step!
        const dstRect =
          stepRects.get(atom.stepIndex) ??
          get2DStepRect(activeForm, atom.stepIndex, climb, width, height, t);
        const dst = getAtomStepScreenPos(atom, dstRect);

        // Graceful swooping Bézier control point with subtle side drift so letters flow like living silk!
        const midX = (sx + dst.x) * 0.5 + (atom.seed - 0.5) * width * 0.16;
        const midY = Math.min(sy, dst.y) - height * (0.04 + atom.seed * 0.08);

        const evalArc = (u: number) => {
          const e = easeVelvetFlight(u);
          const k = 1 - e;
          return {
            x: k * k * sx + 2 * k * e * midX + e * e * dst.x,
            y: k * k * sy + 2 * k * e * midY + e * e * dst.y,
          };
        };

        const cur = evalArc(flightU);
        const curSize = lerp(sSize, dst.fontSize, smootherstep(flightU));
        const curRot = lerp(sRot, dst.rot, smootherstep(flightU)) + Math.sin(flightU * Math.PI) * (atom.seed - 0.5) * 0.45;
        // Gentle fade into embedded step during final 140ms
        const fadeOut = 1 - smootherstep(clamp01((flightU - 0.84) / 0.16));
        const alpha = fadeOut * 0.96;
        if (alpha < 0.02) continue;

        flyingCount += 1;

        // 1. Delicate 6-grain golden star-sand trail following behind the flying letter!
        ctx.save();
        ctx.globalCompositeOperation = lightSurface ? "source-over" : "lighter";
        for (let tr = 1; tr <= 6; tr += 1) {
          const tu = flightU - tr * 0.036;
          if (tu <= 0) continue;
          const tp = evalArc(tu);
          const jx = Math.sin(atom.seed * 40 + tr * 3.1) * tr * 1.4;
          const jy = Math.cos(atom.seed * 27 + tr * 2.3) * tr * 1.2 + tr * 0.9;
          const tSize = lerp(5.2, 1.8, tr / 6);
          ctx.globalAlpha = (1 - tr / 7) * 0.46 * alpha;
          ctx.drawImage(sprites[tr <= 2 ? 1 : 0], tp.x + jx - tSize, tp.y + jy - tSize, tSize * 2, tSize * 2);
        }
        ctx.restore();

        // 2. The Luminous Flying Letter Itself!
        ctx.save();
        ctx.translate(cur.x, cur.y);
        ctx.rotate(curRot);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `600 ${Math.max(10, Math.round(curSize))}px ${serifStack}`;
        ctx.shadowColor = lightSurface ? "rgba(186, 134, 48, 0.45)" : "rgba(242, 212, 152, 0.72)";
        ctx.shadowBlur = 10;
        ctx.fillStyle = lightSurface
          ? `rgba(128, 86, 28, ${alpha})`
          : `rgba(254, 244, 222, ${alpha})`;
        ctx.fillText(atom.char, 0, 0);
        ctx.restore();
      }
    }
    return flyingCount;
  }

  /**
   * Layer 6: ACTIVE FOREGROUND CROOKED ANCIENT INSCRIPTION RISING OUT OF LUMINOUS SAND!
   * - Every stroke spine breaks through fine granular sand first while every stroke flank is ragged/buried
   * - 260..320 fine glowing sand grains visibly slide & cascade downward/sideways off uncovering stroke flanks!
   * - Zero essay rows; 6 hand-carved crooked relic compositions!
   */
  function drawForegroundSandInscriptions(
    t: number,
    activeForm: AscensionFormId,
    latestStartedIdx: number,
    lightSurface: boolean,
  ): { activeLineIndex: number; activeLayout: string } {
    const { lines } = program;
    const sprites = lightSurface ? lightSprites : darkSprites;
    let activeLineIndex = -1;
    let activeLayout = "idle";

    for (let i = Math.max(0, latestStartedIdx - 2); i <= Math.min(lines.length - 1, latestStartedIdx + 1); i += 1) {
      const line = lines[i];
      const lastRelease = line.atoms[line.atoms.length - 1]?.releaseTime ?? line.endTime + 0.4;
      if (t < line.startTime - 0.08 || t > lastRelease + 0.25) continue;

      if (t >= line.startTime - 0.08 && t <= line.endTime + 0.15) {
        activeLineIndex = i;
        activeLayout = line.layout;
      }

      const baked = typography.getSandHeroLine(line);
      const { revealU, anyVisible } = typography.renderSandEmergedHero(baked, line, t, lightSurface);
      if (!anyVisible) continue;

      const box = computeHeroScreenBox(line, baked.width, baked.height, activeForm);

      // Subtle emerging sand-mist veil right where the crooked inscription surfaces (fades gently as it rises out!)
      const bedAlpha = Math.sin(clamp01(revealU) * Math.PI) * 0.24 * params.sacredLight;
      if (bedAlpha > 0.008) {
        ctx.save();
        ctx.globalCompositeOperation = lightSurface ? "source-over" : "screen";
        const bx = box.x + box.drawW * 0.5;
        const by = box.y + box.drawH * 0.56;
        const br = Math.max(box.drawW, box.drawH) * 0.54;
        const bg = ctx.createRadialGradient(bx, by, 0, bx, by, br);
        if (lightSurface) {
          bg.addColorStop(0, `rgba(214, 174, 108, ${bedAlpha})`);
          bg.addColorStop(1, "rgba(214, 174, 108, 0)");
        } else {
          bg.addColorStop(0, `rgba(236, 206, 152, ${bedAlpha})`);
          bg.addColorStop(0.55, `rgba(182, 208, 246, ${bedAlpha * 0.4})`);
          bg.addColorStop(1, "rgba(20, 30, 56, 0)");
        }
        ctx.fillStyle = bg;
        ctx.fillRect(box.x - 40, box.y - 30, box.drawW + 80, box.drawH + 60);
        ctx.restore();
      }

      // Faint hand-carved ancient ornaments (Roman index, broken seal arcs, constellation whisper tether)
      const ornAlpha =
        smootherstep(clamp01((revealU - 0.16) / 0.55)) *
        (1 - smootherstep(clamp01((t - (line.endTime + 0.05)) / 0.45))) *
        (lightSurface ? 0.55 : 0.65);
      if (ornAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = ornAlpha;
        ctx.drawImage(baked.ornamentCanvas, box.x, box.y, box.drawW, box.drawH);
        ctx.restore();
      }

      // Draw the Per-Stroke Sand-Emerged Crooked Inscription itself!
      ctx.save();
      ctx.shadowColor = lightSurface ? "rgba(186, 134, 52, 0.18)" : "rgba(238, 212, 162, 0.32)";
      ctx.shadowBlur = 8;
      ctx.drawImage(baked.liveCanvas, box.x, box.y, box.drawW, box.drawH);
      ctx.restore();

      // ===== SAND-SHEDDING GRAINS CASCADING OFF EVERY UNCOVERING STROKE FLANK! =====
      const revealDur = clamp((line.endTime - line.startTime) * 0.46, 0.56, 0.86);
      const elapsedLine = t - (line.startTime - 0.08);
      if (elapsedLine > 0 && elapsedLine < revealDur + 1.15) {
        ctx.save();
        ctx.globalCompositeOperation = lightSurface ? "source-over" : "lighter";
        for (let g = 0; g < baked.sandGrains.length; g += 1) {
          const gr = baked.sandGrains[g];
          // Exact timestamp when this stroke flank breaks free of the sand!
          const breakTime = ((gr.emergeP + gr.phase * 0.44) / 1.44) * revealDur;
          const age = elapsedLine - breakTime;
          if (age < -0.10 || age > 0.92) continue;

          let gx = box.x + gr.x * box.scale;
          let gy = box.y + gr.y * box.scale;
          let gAlpha = 0;

          if (age < 0) {
            // Shimmering clinging grain right before the stroke breaks through the sand!
            const pre = clamp01(1 + age / 0.10);
            gAlpha = pre * 0.52;
          } else {
            // Physically slides & cascades downward/sideways off the newly uncovered stroke edge!
            const slideU = clamp01(age / 0.92);
            const push = 1 - Math.exp(-age * 4.2);
            gx += (gr.nx * 5.0 * push + gr.driftVx * age) * box.scale;
            gy += (gr.ny * 4.0 * push + gr.driftVy * age + 0.5 * gr.gravity * age * age) * box.scale;
            gAlpha = (1 - smootherstep(slideU)) * 0.88;
          }

          if (gAlpha < 0.02) continue;
          const sz = gr.size * clamp(box.scale * 1.4, 0.8, 1.8);
          ctx.globalAlpha = gAlpha;
          ctx.drawImage(sprites[gr.rand < 0.68 ? 1 : 2], gx - sz, gy - sz, sz * 2, sz * 2);
        }
        ctx.restore();
      }
    }

    return { activeLineIndex, activeLayout };
  }

  /**
   * Layer 7: 3.2s WORD, BRUSH-STROKE & STAR-SAND CONSTELLATION MORPH!
   * Preserves 100% of every landed letter & climb progress while swirling both
   * the glowing star-sand particles AND the real woven letters/strokes smoothly from Form A -> Form B!
   */
  function drawConstellationMorph(
    t: number,
    fromForm: AscensionFormId,
    toForm: AscensionFormId,
    morphU: number,
    climb: number,
    lightSurface: boolean,
  ) {
    const anchorStep = Math.floor(Math.max(2.0, climb));
    const minStep = Math.max(0, anchorStep - STEP_BEHIND_COUNT);
    const maxStep = anchorStep + STEP_AHEAD_COUNT;
    const sprites = lightSurface ? lightSprites : darkSprites;
    const serifStack = typography.getSerifStack();
    const env = Math.sin(morphU * Math.PI);
    const globalOp = clamp01(env * 1.38);
    if (globalOp < 0.01) return;

    // 1. Swirling Star-Sand Particle River across all visible steps!
    ctx.save();
    ctx.globalCompositeOperation = lightSurface ? "source-over" : "lighter";
    for (let s = minStep; s <= maxStep; s += 1) {
      const rA = get2DStepRect(fromForm, s, climb, width, height, t);
      const rB = get2DStepRect(toForm, s, climb, width, height, t);
      const stepDelay = clamp(((s - minStep) / 22) * 0.24, 0, 0.24);
      const localU = clamp01((morphU - stepDelay) / Math.max(0.2, 1 - stepDelay));
      const uEase = smootherstep(localU);
      const arcEnv = Math.sin(localU * Math.PI);
      const tpl = stepCloudTemplates[s % stepCloudTemplates.length];

      // Sample 44 particles per step for a creamy, luminous sweeping river of stardust
      for (let i = 0; i < tpl.length; i += 3) {
        const pt = tpl[i];
        const sx = rA.cx + pt.u * rA.width;
        const sy = rA.y + pt.v * rA.height;
        const ex = rB.cx + pt.u * rB.width;
        const ey = rB.y + pt.v * rB.height;
        const swirlAng = pt.phase + localU * 2.6;
        const swirlR = (38 + (i % 7) * 18) * arcEnv;
        const px = lerp(sx, ex, uEase) + Math.cos(swirlAng) * swirlR;
        const py = lerp(sy, ey, uEase) + Math.sin(swirlAng) * swirlR * 0.55 - arcEnv * 28;
        const sz = pt.size * 1.15;
        ctx.globalAlpha = globalOp * arcEnv * 0.55 * Math.max(rA.alpha, rB.alpha);
        ctx.drawImage(sprites[pt.tint], px - sz, py - sz, sz * 2, sz * 2);
      }
    }
    ctx.restore();

    // 2. Real Landed Words & Crooked Calligraphic Letters Swirling Across Into Their Preserved Form B Slots!
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let s = minStep; s <= maxStep; s += 1) {
      const atoms = program.stepAtoms.get(s);
      if (!atoms || !atoms.length) continue;
      const rA = get2DStepRect(fromForm, s, climb, width, height, t);
      const rB = get2DStepRect(toForm, s, climb, width, height, t);
      const stepDelay = clamp(((s - minStep) / 22) * 0.24, 0, 0.24);

      for (let i = 0; i < atoms.length; i += 1) {
        const atom = atoms[i];
        if (t < atom.landTime) continue; // Only already-woven letters swirl!
        const localU = clamp01((morphU - stepDelay - atom.seed * 0.08) / Math.max(0.2, 0.92 - stepDelay));
        const uEase = smootherstep(localU);
        const arcEnv = Math.sin(localU * Math.PI);

        const pA = getAtomStepScreenPos(atom, rA);
        const pB = getAtomStepScreenPos(atom, rB);
        const ang = atom.seed * Math.PI * 2 + localU * 2.2;
        const rad = lerp(26, 96, atom.seed) * arcEnv;
        const cx = lerp(pA.x, pB.x, uEase) + Math.cos(ang) * rad;
        const cy = lerp(pA.y, pB.y, uEase) + Math.sin(ang) * rad * 0.52 - arcEnv * 36;
        const rot = lerp(pA.rot, pB.rot, uEase) + (atom.seed - 0.5) * 1.1 * arcEnv;
        const sz = lerp(pA.fontSize, pB.fontSize, uEase) * (0.95 + 0.22 * arcEnv);
        const alpha = arcEnv * globalOp * 0.85 * Math.max(rA.alpha, rB.alpha);
        if (alpha < 0.02) continue;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.font = `500 ${Math.max(10, Math.round(sz))}px ${serifStack}`;
        ctx.shadowColor = lightSurface ? "rgba(176,126,48,0.4)" : "rgba(238,210,152,0.65)";
        ctx.shadowBlur = 8;
        ctx.fillStyle = lightSurface
          ? `rgba(72, 52, 28, ${alpha})`
          : `rgba(246, 232, 200, ${alpha})`;
        ctx.fillText(atom.char, 0, 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  /** Layer 8: Ambient Ascending Sacred Motes & Foreground Corner Large-Aperture Bokeh */
  function drawAmbientMotes(t: number, lightSurface: boolean, sacred: number) {
    const sprites = lightSurface ? lightSprites : darkSprites;
    const bokeh = lightSurface ? lightBokeh : darkBokeh;
    ctx.save();
    ctx.globalCompositeOperation = lightSurface ? "source-over" : "lighter";

    for (let i = 0; i < ambientMotes.length; i += 1) {
      const m = ambientMotes[i];
      const rise = (1 - ((m.ny + t * m.speed) % 1) + 1) % 1;
      const px = width * m.nx + Math.sin(t * 0.35 + m.phase) * (m.isBokeh ? 18 : 12);
      const py = height * rise;
      const env = Math.sin(rise * Math.PI);
      const tw = 0.65 + 0.35 * Math.sin(t * 1.5 + m.phase * 2.1);

      if (m.isBokeh) {
        ctx.globalAlpha = env * 0.58 * sacred;
        ctx.drawImage(bokeh, px - m.size, py - m.size, m.size * 2, m.size * 2);
      } else {
        ctx.globalAlpha = env * tw * 0.42 * sacred;
        const sz = m.size * (1 + smoothAudioLevel * 0.16);
        ctx.drawImage(sprites[i % 2], px - sz, py - sz, sz * 2, sz * 2);
      }
    }
    ctx.restore();
  }

  function render(t: number, audio?: StageAudioFrame) {
    if (disposed) return;
    const timeSec = Math.max(0, Number.isFinite(t) ? t : 0);
    lastRenderTime = timeSec;
    typography.tickFrame();

    // Smooth real-time audio energy
    const rawLevel = clamp01(audio?.level ?? 0);
    const rawPulse = clamp01(audio?.pulse ?? 0);
    const rawVocal = clamp01(audio?.vocal ?? rawLevel * 0.8);
    smoothAudioLevel = lerp(smoothAudioLevel, rawLevel, 0.14);
    smoothAudioPulse = lerp(smoothAudioPulse, rawPulse, 0.22);
    const climaxTarget = clamp01((smoothAudioLevel * 0.75 + rawVocal * 0.35 - 0.35) * 1.9);
    smoothClimax = lerp(smoothClimax, climaxTarget, 0.06);

    const climb = evaluateClimbProgress(program, timeSec);
    const interludeWeight = evaluateInterludeWeight(program, timeSec);
    const lightSurface = Boolean(theme.lightSurface);

    // Resolve Active Form & 3.2s Constellation Morph State (100% preserving all filled letters & climb!)
    let fromForm: AscensionFormId = "sanctum";
    let toForm: AscensionFormId = "sanctum";
    let morphU = 1;

    if (params.form === "auto") {
      manualMorph = null;
      const autoState = evaluateAutoActState(program, timeSec);
      fromForm = autoState.fromForm;
      toForm = autoState.toForm;
      morphU = autoState.morphU;
    } else if (manualMorph) {
      const dt = Math.abs(timeSec - manualMorph.startT);
      const u = clamp01(dt / manualMorph.duration);
      if (u >= 1) {
        fromForm = manualMorph.toForm;
        toForm = manualMorph.toForm;
        morphU = 1;
        manualMorph = null;
      } else {
        fromForm = manualMorph.fromForm;
        toForm = manualMorph.toForm;
        morphU = u;
      }
    } else {
      fromForm = params.form;
      toForm = params.form;
      morphU = 1;
    }
    lastActiveForm = toForm;
    const isMorphing = fromForm !== toForm && morphU > 0.001 && morphU < 0.999;

    // Locate latest started line for look-ahead prewarm & background giant glyphs
    let latestStartedIdx = -1;
    const { lines } = program;
    for (let i = 0; i < lines.length; i += 1) {
      if (lines[i].startTime <= timeSec + 0.22) latestStartedIdx = i;
      else break;
    }
    if (!preloadPaused && latestStartedIdx >= 0) {
      typography.prewarmAhead(latestStartedIdx);
    }

    // Begin clean DPR-scaled 2D frame
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Pass 1 & 2: Clean Sanctuary Sky + Moonlight God Rays + Broken Astrolabe + Plumb-Lines
    drawSanctuaryAtmosphere(timeSec, toForm, lightSurface, params.sacredLight);

    // Pass 3: Cinema F/1.4 Gaussian-Defocused Monumental Background Glyphs
    drawBackdropGlyphs(timeSec, toForm, latestStartedIdx, climb, lightSurface, isMorphing, morphU);

    // Pass 4: Dreamy Star-Sand Particle Stairway + Embedded Crooked Ancient Letters
    const { landedCount, stepRects } = drawParticleStairway(
      timeSec,
      fromForm,
      toForm,
      morphU,
      climb,
      lightSurface,
    );

    // Pass 5: 3.2s Star-Sand & Real Calligraphic Word/Stroke Constellation Morph (during form switch!)
    if (isMorphing) {
      drawConstellationMorph(timeSec, fromForm, toForm, morphU, climb, lightSurface);
    }

    // Pass 6: Unmistakable Individual Letter-by-Letter Flight Stream into the Growing Particle Step!
    const flyingCount = drawFlyingLetterStream(timeSec, toForm, stepRects, climb, lightSurface);

    // Pass 7: Crooked Hand-Carved Foreground Inscriptions Rising Out of Granular Sand + Shedding Sand Grains!
    const { activeLineIndex, activeLayout } = drawForegroundSandInscriptions(
      timeSec,
      toForm,
      latestStartedIdx,
      lightSurface,
    );

    // Pass 8: Ambient Ascending Sacred Motes & Foreground Corner Cinema Bokeh
    drawAmbientMotes(timeSec, lightSurface, params.sacredLight);

    ctx.restore();

    debugState.activeForm = toForm;
    debugState.fromForm = fromForm;
    debugState.morphU = morphU;
    debugState.climb = climb;
    debugState.activeLineIndex = activeLineIndex;
    debugState.activeLayout = activeLayout;
    debugState.totalSteps = program.totalSteps;
    debugState.actsCount = program.acts.length;
    debugState.interludeWeight = interludeWeight;
    debugState.flyingAtoms = flyingCount;
    debugState.landedAtoms = landedCount;
  }

  return {
    ready: Promise.resolve(),

    setLines(nextLines: StageLine[], preload = true) {
      program = compileAscensionProgram(nextLines);
      typography.setProgram(program);
      manualMorph = null;
      if (preload && !preloadPaused && program.lines.length > 0) {
        typography.getSandHeroLine(program.lines[0]);
      }
    },

    render,

    setSize(nextW: number, nextH: number, nextDpr: number) {
      width = Math.max(320, Math.round(nextW || 1280));
      height = Math.max(240, Math.round(nextH || 720));
      dpr = Math.min(2, Math.max(1, nextDpr || window.devicePixelRatio || 1));
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    },

    setFontFamily(fontFamily: string) {
      typography.setFontFamily(fontFamily);
    },

    setAppearance(patch) {
      if (typeof patch.transparent === "boolean") transparent = patch.transparent;
      if (patch.theme) theme = { ...theme, ...patch.theme };
      if (typeof patch.lyricScale === "number") lyricScale = clamp(patch.lyricScale, 0.75, 1.5);
    },

    setMotionParams(patch: Partial<AscensionMotionParams>) {
      const prevSetting = params.form;
      if (patch.form && (patch.form === "auto" || ALL_ASCENSION_FORMS.includes(patch.form))) {
        const nextFormSetting: AscensionFormSetting = patch.form;
        if (nextFormSetting !== prevSetting && nextFormSetting !== "auto") {
          if (lastActiveForm !== nextFormSetting) {
            manualMorph = {
              fromForm: lastActiveForm,
              toForm: nextFormSetting,
              startT: lastRenderTime,
              duration: MORPH_DURATION_SEC,
            };
          }
        } else if (nextFormSetting === "auto") {
          manualMorph = null;
        }
        params.form = nextFormSetting;
      }
      if (typeof patch.sacredLight === "number" && Number.isFinite(patch.sacredLight)) {
        params.sacredLight = clamp(patch.sacredLight, 0.2, 1.4);
      }
      if (typeof patch.backdropGlyphs === "number" && Number.isFinite(patch.backdropGlyphs)) {
        params.backdropGlyphs = clamp(patch.backdropGlyphs, 0, 1.5);
      }
      if (typeof patch.veilSoftness === "number" && Number.isFinite(patch.veilSoftness)) {
        params.veilSoftness = clamp(patch.veilSoftness, 0.15, 0.9);
      }
    },

    getMotionParams() {
      return { ...params };
    },

    getDebugState() {
      return { ...debugState };
    },

    setPreloadPaused(paused: boolean) {
      preloadPaused = Boolean(paused);
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      typography.dispose();
      canvas.remove();
    },
  };
}
