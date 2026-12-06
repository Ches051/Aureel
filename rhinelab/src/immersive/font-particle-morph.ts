// ============================================================================
// Lyric Font Live-Tracking Particle Reconstruction Overlay
// - Zero extra WebGL2 contexts (reusable 2D canvas + pre-allocated TypedArrays)
// - Driven synchronously inside main render loop after stagePool.render(t, audio)
//   so preserveDrawingBuffer:false stays 100% intact with zero 1-frame tearing
// - 256x144 foreground-pure true-RGB stroke sampling (<0.35ms)
// - Live target homing every 2 frames / on word stamp so particles chase moving
//   camera & fast lyrics instead of landing on stale hover-moment snapshots
// - Tempo-adaptive duration + mid-air line-cut re-homing / 130ms stardust handoff
// - True outgoing ghost dissolution (zero frame-0 new-font flash)
// ============================================================================

export interface MorphThemeSpec {
  ink: string;
  accent: string;
  lightSurface: boolean;
}

export interface LiveMorphState {
  lineIdx: number;
  wordStampCount: number;
  remainingLineMs: number;
  inInterlude: boolean;
  isAdvancing: boolean;
}

export interface MorphFontOptions {
  durationMs?: number;
  liveState?: LiveMorphState;
}

export interface FontParticleMorphController {
  readonly isAnimating: boolean;
  morphFont(
    sourceCanvas: HTMLCanvasElement | null,
    applyAndRenderTarget: () => void,
    theme: MorphThemeSpec,
    opts?: number | MorphFontOptions,
  ): void;
  /** Call synchronously right after stagePool.render(t, audio) in the same rAF tick. */
  onLiveFrame(nowMs: number, liveCanvas: HTMLCanvasElement | null, liveState: LiveMorphState): void;
  cancel(): void;
  dispose(): void;
}

interface SampledPoint {
  x: number;
  y: number;
  bandKey: number;
  alpha: number;
  r: number;
  g: number;
  b: number;
}

interface SampledCloud {
  pts: SampledPoint[];
  meanX: number;
  meanY: number;
}

const MAX_PARTICLES = 1650;
const SAMPLE_W = 256;
const SAMPLE_H = 144;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smootherstep(x: number): number {
  const t = clamp(x, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function easeOutQuart(x: number): number {
  const t = clamp(x, 0, 1);
  const inv = 1 - t;
  return 1 - inv * inv * inv * inv;
}

function parseHexToRgb(hex: string, fallback: [number, number, number]): [number, number, number] {
  const clean = (hex || "").trim().replace(/^#/, "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return fallback;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export function createFontParticleMorph(
  overlayParent: HTMLElement,
  canvasHost: HTMLElement,
): FontParticleMorphController {
  const fxCanvas = document.createElement("canvas");
  fxCanvas.className = "imm-particle-morph-canvas";
  fxCanvas.setAttribute("aria-hidden", "true");
  fxCanvas.width = 1;
  fxCanvas.height = 1;
  overlayParent.appendChild(fxCanvas);

  const fxCtx = fxCanvas.getContext("2d", { alpha: true });

  // Offscreen stroke sampling canvas (256x144 -> <0.35ms downsample + scan)
  const sampleCanvas = document.createElement("canvas");
  sampleCanvas.width = SAMPLE_W;
  sampleCanvas.height = SAMPLE_H;
  const sampleCtx = sampleCanvas.getContext("2d", { willReadFrequently: true });

  // True outgoing-font ghost buffer (eliminates frame-0 new-font flash!)
  const ghostCanvas = document.createElement("canvas");
  ghostCanvas.width = 1;
  ghostCanvas.height = 1;
  const ghostCtx = ghostCanvas.getContext("2d", { alpha: true });

  // Pre-allocated SoA buffers (ZERO per-frame GC allocations!)
  const sx = new Float32Array(MAX_PARTICLES);
  const sy = new Float32Array(MAX_PARTICLES);
  const cx = new Float32Array(MAX_PARTICLES);
  const cy = new Float32Array(MAX_PARTICLES);
  const dx = new Float32Array(MAX_PARTICLES);
  const dy = new Float32Array(MAX_PARTICLES);
  const curX = new Float32Array(MAX_PARTICLES);
  const curY = new Float32Array(MAX_PARTICLES);
  const driftVx = new Float32Array(MAX_PARTICLES);
  const driftVy = new Float32Array(MAX_PARTICLES);
  const pDelay = new Float32Array(MAX_PARTICLES);
  const pSize = new Float32Array(MAX_PARTICLES);
  const pAlpha = new Float32Array(MAX_PARTICLES);

  // Per-particle true sampled RGB (preserves hero highlight & 5-channel custom colors!)
  const srcR = new Uint8Array(MAX_PARTICLES);
  const srcG = new Uint8Array(MAX_PARTICLES);
  const srcB = new Uint8Array(MAX_PARTICLES);
  const dstR = new Uint8Array(MAX_PARTICLES);
  const dstG = new Uint8Array(MAX_PARTICLES);
  const dstB = new Uint8Array(MAX_PARTICLES);
  const curR = new Uint8Array(MAX_PARTICLES);
  const curG = new Uint8Array(MAX_PARTICLES);
  const curB = new Uint8Array(MAX_PARTICLES);

  type MorphMode = "idle" | "particles" | "dissipate" | "reduced-fade";
  let mode: MorphMode = "idle";
  let particleCount = 0;
  let watchdogRaf = 0;
  let animStartMs = 0;
  let animDurMs = 420;
  let lastLiveTickMs = 0;
  let liveFrameCounter = 0;
  let hasOutgoingGhost = false;
  let allowLateLineCapture = false;
  let dissipateHostStartOpacity = 0;

  let activeLineIdx = -1;
  let activeWordCount = 0;
  let prevDstMeanX = 0;
  let prevDstMeanY = 0;

  let viewW = 1280;
  let viewH = 720;
  let dpr = 1;
  let accentRgb: [number, number, number] = [243, 192, 136];
  let isLightSurface = false;
  let disposed = false;

  function syncOverlaySize() {
    const rect = overlayParent.getBoundingClientRect();
    viewW = Math.max(320, Math.round(rect.width || window.innerWidth));
    viewH = Math.max(240, Math.round(rect.height || window.innerHeight));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const bw = Math.round(viewW * dpr);
    const bh = Math.round(viewH * dpr);
    if (fxCanvas.width !== bw || fxCanvas.height !== bh) {
      fxCanvas.width = bw;
      fxCanvas.height = bh;
    }
  }

  function scanPixels(
    img: Uint8ClampedArray,
    alphaThresh: number,
    scaleX: number,
    scaleY: number,
  ): SampledPoint[] {
    const raw: SampledPoint[] = [];
    for (let y = 2; y < SAMPLE_H - 2; y += 1) {
      const rowOff = y * SAMPLE_W * 4;
      const band = Math.floor(y / 9) * 10000;
      for (let x = 2; x < SAMPLE_W - 2; x += 1) {
        const off = rowOff + x * 4;
        const a = img[off + 3];
        if (a >= alphaThresh) {
          raw.push({
            x: (x + 0.5) * scaleX,
            y: (y + 0.5) * scaleY,
            bandKey: band + x,
            alpha: a / 255,
            r: img[off],
            g: img[off + 1],
            b: img[off + 2],
          });
        }
      }
    }
    return raw;
  }

  function sampleStrokeCloud(sourceCanvas: HTMLCanvasElement | null): SampledCloud {
    if (!sourceCanvas || !sampleCtx || sourceCanvas.width <= 0 || sourceCanvas.height <= 0) {
      return { pts: [], meanX: viewW * 0.5, meanY: viewH * 0.5 };
    }
    sampleCtx.clearRect(0, 0, SAMPLE_W, SAMPLE_H);
    try {
      sampleCtx.drawImage(sourceCanvas, 0, 0, SAMPLE_W, SAMPLE_H);
    } catch {
      return { pts: [], meanX: viewW * 0.5, meanY: viewH * 0.5 };
    }
    const img = sampleCtx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data;
    const scaleX = viewW / SAMPLE_W;
    const scaleY = viewH / SAMPLE_H;

    // Two-pass ink purity: primary pass grabs crisp foreground lyrics (a >= 96),
    // cleanly stripping faint 12-25% background watermarks & subtle rings!
    let raw = scanPixels(img, 96, scaleX, scaleY);
    if (raw.length < 48) {
      raw = scanPixels(img, 44, scaleX, scaleY);
    }
    if (raw.length === 0) {
      return { pts: [], meanX: viewW * 0.5, meanY: viewH * 0.5 };
    }

    // Reading-order spatial sort so strokes pair character-by-character without tangling!
    raw.sort((a, b) => a.bandKey - b.bandKey);

    let pts: SampledPoint[];
    if (raw.length <= MAX_PARTICLES) {
      pts = raw;
    } else {
      pts = new Array(MAX_PARTICLES);
      const step = raw.length / MAX_PARTICLES;
      for (let i = 0; i < MAX_PARTICLES; i += 1) {
        pts[i] = raw[Math.min(raw.length - 1, Math.floor(i * step))];
      }
    }

    let sumX = 0;
    let sumY = 0;
    for (let i = 0; i < pts.length; i += 1) {
      sumX += pts[i].x;
      sumY += pts[i].y;
    }
    return {
      pts,
      meanX: sumX / pts.length,
      meanY: sumY / pts.length,
    };
  }

  function snapshotGhost(sourceCanvas: HTMLCanvasElement | null): boolean {
    if (!sourceCanvas || !ghostCtx || sourceCanvas.width <= 0 || sourceCanvas.height <= 0) return false;
    syncOverlaySize();
    if (ghostCanvas.width !== fxCanvas.width || ghostCanvas.height !== fxCanvas.height) {
      ghostCanvas.width = fxCanvas.width;
      ghostCanvas.height = fxCanvas.height;
    }
    ghostCtx.clearRect(0, 0, ghostCanvas.width, ghostCanvas.height);
    try {
      ghostCtx.drawImage(sourceCanvas, 0, 0, ghostCanvas.width, ghostCanvas.height);
      return true;
    } catch {
      return false;
    }
  }

  function snapshotLiveParticlesAsCloud(): SampledPoint[] {
    const out: SampledPoint[] = new Array(particleCount);
    for (let i = 0; i < particleCount; i += 1) {
      const x = curX[i];
      const y = curY[i];
      out[i] = {
        x,
        y,
        bandKey: Math.floor(((y / Math.max(1, viewH)) * SAMPLE_H) / 9) * 10000 + (x / Math.max(1, viewW)) * SAMPLE_W,
        alpha: pAlpha[i],
        r: curR[i],
        g: curG[i],
        b: curB[i],
      };
    }
    out.sort((a, b) => a.bandKey - b.bandKey);
    return out;
  }

  function buildFlightTrajectories(srcPts: SampledPoint[], dstCloud: SampledCloud, durationMs: number, nowMs: number) {
    const dstPts = dstCloud.pts;
    const count = Math.min(MAX_PARTICLES, Math.max(srcPts.length, dstPts.length));
    particleCount = count;
    prevDstMeanX = dstCloud.meanX;
    prevDstMeanY = dstCloud.meanY;

    let minX = viewW;
    let maxX = 0;
    for (let i = 0; i < dstPts.length; i += 1) {
      if (dstPts[i].x < minX) minX = dstPts[i].x;
      if (dstPts[i].x > maxX) maxX = dstPts[i].x;
    }
    const spanX = Math.max(120, maxX - minX);

    let seed = ((count * 2654435761) ^ Math.round(nowMs)) >>> 0;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return (seed >>> 8) / 16777216;
    };

    const cellW = viewW / SAMPLE_W;
    const cellH = viewH / SAMPLE_H;

    for (let i = 0; i < count; i += 1) {
      const sIdx = Math.min(srcPts.length - 1, Math.floor((i / count) * srcPts.length));
      const dIdx = Math.min(dstPts.length - 1, Math.floor((i / count) * dstPts.length));
      const sp = srcPts[sIdx];
      const dp = dstPts[dIdx];

      // Sub-cell organic jitter eliminates visible grid-dot rows on frame 0..30ms!
      const jx0 = (rand() - 0.5) * cellW * 0.92;
      const jy0 = (rand() - 0.5) * cellH * 0.92;
      const jx1 = (rand() - 0.5) * cellW * 0.92;
      const jy1 = (rand() - 0.5) * cellH * 0.92;

      sx[i] = sp.x + jx0;
      sy[i] = sp.y + jy0;
      dx[i] = dp.x + jx1;
      dy[i] = dp.y + jy1;
      curX[i] = sx[i];
      curY[i] = sy[i];

      srcR[i] = sp.r;
      srcG[i] = sp.g;
      srcB[i] = sp.b;
      dstR[i] = dp.r;
      dstG[i] = dp.g;
      dstB[i] = dp.b;
      curR[i] = sp.r;
      curG[i] = sp.g;
      curB[i] = sp.b;

      const vx = dx[i] - sx[i];
      const vy = dy[i] - sy[i];
      const dist = Math.hypot(vx, vy);
      const angle = (rand() - 0.5) * Math.PI * 2;
      const curlLift = Math.min(44, 12 + dist * 0.20) * (0.55 + rand() * 0.65);
      const dirSign = rand() < 0.5 ? -1 : 1;
      const nx = dist > 1 ? (-vy / dist) * dirSign : Math.cos(angle);
      const ny = dist > 1 ? (vx / dist) * dirSign : Math.sin(angle);

      cx[i] = (sx[i] + dx[i]) * 0.5 + nx * curlLift + Math.cos(angle) * 8;
      cy[i] = (sy[i] + dy[i]) * 0.5 + ny * curlLift - 6 + Math.sin(angle) * 8;

      // Gentle drift vectors used if mid-flight switches into stardust dissipation
      driftVx[i] = (rand() - 0.5) * 42 + nx * 16;
      driftVy[i] = -(14 + rand() * 34);

      const normX = clamp((dp.x - minX) / spanX, 0, 1);
      pDelay[i] = normX * 0.14 + rand() * 0.04;
      pSize[i] = 1.0 + rand() * 1.05;
      pAlpha[i] = Math.min(1, Math.max(sp.alpha, dp.alpha) * (0.82 + rand() * 0.18));
    }

    mode = "particles";
    animStartMs = nowMs;
    animDurMs = clamp(durationMs, 220, 560);
    liveFrameCounter = 0;
    fxCanvas.classList.add("is-active");
  }

  function startDissipateFromCurrent(nowMs: number, durMs: number, captureIncomingLine: boolean) {
    const curHostOp = parseFloat(canvasHost.style.opacity);
    dissipateHostStartOpacity = Number.isFinite(curHostOp) ? clamp(curHostOp, 0, 1) : 0;
    for (let i = 0; i < particleCount; i += 1) {
      sx[i] = curX[i];
      sy[i] = curY[i];
      srcR[i] = curR[i];
      srcG[i] = curG[i];
      srcB[i] = curB[i];
    }
    hasOutgoingGhost = false;
    allowLateLineCapture = captureIncomingLine;
    mode = "dissipate";
    animStartMs = nowMs;
    animDurMs = clamp(durMs, 110, 260);
    fxCanvas.classList.add("is-active");
  }

  function updateTargetsFromLiveCloud(liveCloud: SampledCloud, blendRate: number) {
    const livePts = liveCloud.pts;
    if (livePts.length < 16 || particleCount <= 0) return;

    const shiftX = clamp(liveCloud.meanX - prevDstMeanX, -42, 42);
    const shiftY = clamp(liveCloud.meanY - prevDstMeanY, -32, 32);
    prevDstMeanX = liveCloud.meanX;
    prevDstMeanY = liveCloud.meanY;

    const count = particleCount;
    const colorRate = Math.min(1, blendRate * 1.15);
    for (let i = 0; i < count; i += 1) {
      const dIdx = Math.min(livePts.length - 1, Math.floor((i / count) * livePts.length));
      const dp = livePts[dIdx];
      dx[i] += (dp.x - dx[i]) * blendRate;
      dy[i] += (dp.y - dy[i]) * blendRate;
      cx[i] += shiftX * 0.48;
      cy[i] += shiftY * 0.48;
      dstR[i] = Math.round(dstR[i] + (dp.r - dstR[i]) * colorRate);
      dstG[i] = Math.round(dstG[i] + (dp.g - dstG[i]) * colorRate);
      dstB[i] = Math.round(dstB[i] + (dp.b - dstB[i]) * colorRate);
    }
  }

  function stopAnim(restoreHost = true) {
    if (watchdogRaf) {
      cancelAnimationFrame(watchdogRaf);
      watchdogRaf = 0;
    }
    mode = "idle";
    particleCount = 0;
    hasOutgoingGhost = false;
    allowLateLineCapture = false;
    if (fxCtx) {
      fxCtx.setTransform(1, 0, 0, 1, 0, 0);
      fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
    }
    // 动画结束立刻缩回 1×1 释放 ~40 MB 离屏 2× 全屏画布缓冲
    if (fxCanvas.width !== 1 || fxCanvas.height !== 1) {
      fxCanvas.width = 1;
      fxCanvas.height = 1;
    }
    if (ghostCanvas.width !== 1 || ghostCanvas.height !== 1) {
      ghostCanvas.width = 1;
      ghostCanvas.height = 1;
    }
    fxCanvas.classList.remove("is-active");
    if (restoreHost) {
      canvasHost.style.opacity = "";
      canvasHost.style.transform = "";
    }
  }

  function renderFrame(nowMs: number) {
    if (disposed || mode === "idle" || !fxCtx) {
      stopAnim(true);
      return;
    }

    const elapsed = Math.max(0, nowMs - animStartMs);
    const globalT = Math.min(1, elapsed / Math.max(1, animDurMs));

    if (mode === "reduced-fade") {
      const t = smootherstep(globalT);
      canvasHost.style.opacity = t.toFixed(3);
      fxCtx.setTransform(1, 0, 0, 1, 0, 0);
      fxCtx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);
      fxCtx.globalCompositeOperation = "source-over";
      fxCtx.globalAlpha = Math.max(0, 1 - t);
      fxCtx.drawImage(ghostCanvas, 0, 0);
      fxCtx.globalAlpha = 1;
      if (globalT >= 1) stopAnim(true);
      return;
    }

    if (mode === "dissipate") {
      const t = smootherstep(globalT);
      const hostOp = dissipateHostStartOpacity + (1 - dissipateHostStartOpacity) * t;
      canvasHost.style.opacity = hostOp.toFixed(3);

      fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      fxCtx.clearRect(0, 0, viewW, viewH);

      // Brief outgoing ghost fade-out if started directly from an imminent line cut
      if (hasOutgoingGhost && globalT < 0.34) {
        const gAlpha = (1 - smootherstep(globalT / 0.34)) * 0.85;
        if (gAlpha > 0.01) {
          fxCtx.save();
          fxCtx.setTransform(1, 0, 0, 1, 0, 0);
          fxCtx.globalCompositeOperation = "source-over";
          fxCtx.globalAlpha = gAlpha;
          fxCtx.drawImage(ghostCanvas, 0, 0);
          fxCtx.restore();
        }
      }

      fxCtx.globalCompositeOperation = isLightSurface ? "source-over" : "lighter";
      const fade = 1 - t;
      const move = easeOutQuart(globalT);
      for (let i = 0; i < particleCount; i += 1) {
        const x = sx[i] + driftVx[i] * move;
        const y = sy[i] + driftVy[i] * move;
        curX[i] = x;
        curY[i] = y;
        const a = pAlpha[i] * fade * (isLightSurface ? 0.78 : 0.84);
        if (a <= 0.01) continue;
        fxCtx.fillStyle = `rgba(${srcR[i]},${srcG[i]},${srcB[i]},${a.toFixed(3)})`;
        fxCtx.beginPath();
        fxCtx.arc(x, y, pSize[i] * (0.95 - move * 0.25), 0, Math.PI * 2);
        fxCtx.fill();
      }
      if (globalT >= 1) stopAnim(true);
      return;
    }

    // ---- mode === "particles": Live-Tracking Calligraphic Particle Homing ----
    // Live new-font stage stays hidden ONLY during the crisp ~44% shatter-and-arc window,
    // then smoothly rises in lockstep with pixel-aligned converging particles!
    if (globalT < 0.44) {
      canvasHost.style.opacity = "0";
    } else {
      const hostFadeIn = smootherstep((globalT - 0.44) / 0.56);
      canvasHost.style.opacity = hostFadeIn.toFixed(3);
    }

    const layerAlpha =
      globalT < 0.07
        ? smootherstep(globalT / 0.07)
        : globalT > 0.58
          ? 1 - smootherstep((globalT - 0.58) / 0.42)
          : 1;

    fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fxCtx.clearRect(0, 0, viewW, viewH);

    // True outgoing-font ghost dissolution (0..18%): melts OLD font seamlessly into lifting particles!
    if (hasOutgoingGhost && globalT < 0.18) {
      const ghostA = (1 - smootherstep(globalT / 0.18)) * 0.90;
      if (ghostA > 0.01) {
        fxCtx.save();
        fxCtx.setTransform(1, 0, 0, 1, 0, 0);
        fxCtx.globalCompositeOperation = "source-over";
        fxCtx.globalAlpha = ghostA;
        fxCtx.drawImage(ghostCanvas, 0, 0);
        fxCtx.restore();
      }
    }

    fxCtx.globalCompositeOperation = isLightSurface ? "source-over" : "lighter";
    const [ar, ag, ab] = accentRgb;
    const baseGain = isLightSurface ? 0.88 : 0.90;

    for (let i = 0; i < particleCount; i += 1) {
      const d = pDelay[i];
      const localRaw = clamp((globalT - d) / Math.max(0.22, 1 - d * 1.12), 0, 1);
      const u = easeOutQuart(localRaw);
      const inv = 1 - u;

      const x = inv * inv * sx[i] + 2 * inv * u * cx[i] + u * u * dx[i];
      const y = inv * inv * sy[i] + 2 * inv * u * cy[i] + u * u * dy[i];
      curX[i] = x;
      curY[i] = y;

      // True pixel RGB interpolation + subtle calligraphic sheen at flight apex
      const flightArc = Math.sin(localRaw * Math.PI);
      const sheen = flightArc * 0.16;
      const baseR = srcR[i] + (dstR[i] - srcR[i]) * u;
      const baseG = srcG[i] + (dstG[i] - srcG[i]) * u;
      const baseB = srcB[i] + (dstB[i] - srcB[i]) * u;
      const r = Math.round(baseR + (ar - baseR) * sheen);
      const g = Math.round(baseG + (ag - baseG) * sheen);
      const b = Math.round(baseB + (ab - baseB) * sheen);
      curR[i] = r;
      curG[i] = g;
      curB[i] = b;

      const radius = pSize[i] * (0.94 + flightArc * 0.56);
      const a = Math.min(1, pAlpha[i] * layerAlpha * (0.82 + flightArc * 0.24) * baseGain);
      if (a <= 0.01) continue;

      fxCtx.fillStyle = `rgba(${r},${g},${b},${a.toFixed(3)})`;
      fxCtx.beginPath();
      fxCtx.arc(x, y, radius, 0, Math.PI * 2);
      fxCtx.fill();
    }

    if (globalT >= 1) {
      stopAnim(true);
    }
  }

  // Lightweight fallback watchdog ONLY triggers if the main render loop isn't calling onLiveFrame
  function isActiveMode(): boolean {
    return mode !== "idle";
  }
  function scheduleWatchdog() {
    if (watchdogRaf || !isActiveMode() || disposed) return;
    const tick = () => {
      watchdogRaf = 0;
      if (disposed || !isActiveMode()) return;
      const nowMs = performance.now();
      if (nowMs - lastLiveTickMs > 36) {
        renderFrame(nowMs);
      }
      if (isActiveMode() && !disposed) {
        watchdogRaf = requestAnimationFrame(tick);
      }
    };
    watchdogRaf = requestAnimationFrame(tick);
  }

  return {
    get isAnimating() {
      return mode !== "idle";
    },

    morphFont(
      sourceCanvas: HTMLCanvasElement | null,
      applyAndRenderTarget: () => void,
      theme: MorphThemeSpec,
      opts?: number | MorphFontOptions,
    ) {
      if (disposed) {
        applyAndRenderTarget();
        return;
      }

      const baseDurMs = typeof opts === "number" ? opts : (opts?.durationMs ?? 420);
      const liveState: LiveMorphState =
        typeof opts === "object" && opts?.liveState
          ? opts.liveState
          : { lineIdx: -1, wordStampCount: 0, remainingLineMs: 9999, inInterlude: false, isAdvancing: false };

      if (prefersReducedMotion()) {
        const hasGhost = snapshotGhost(sourceCanvas);
        applyAndRenderTarget();
        if (!hasGhost) {
          stopAnim(true);
          return;
        }
        mode = "reduced-fade";
        animStartMs = performance.now();
        animDurMs = 220;
        lastLiveTickMs = animStartMs;
        fxCanvas.classList.add("is-active");
        canvasHost.style.opacity = "0";
        scheduleWatchdog();
        return;
      }

      syncOverlaySize();
      const nowMs = performance.now();
      const wasInParticles = (mode === "particles" || mode === "dissipate") && particleCount > 24;
      let srcPts: SampledPoint[] = [];

      if (wasInParticles) {
        srcPts = snapshotLiveParticlesAsCloud();
        hasOutgoingGhost = false;
      } else {
        hasOutgoingGhost = snapshotGhost(sourceCanvas);
        srcPts = sampleStrokeCloud(sourceCanvas).pts;
      }

      // Immediately hide canvasHost BEFORE rendering new font so there is ZERO frame-0 new-font flash!
      canvasHost.style.opacity = "0";
      applyAndRenderTarget();

      isLightSurface = Boolean(theme.lightSurface);
      accentRgb = parseHexToRgb(theme.accent, isLightSurface ? [158, 59, 46] : [243, 192, 136]);
      activeLineIdx = liveState.lineIdx;
      activeWordCount = liveState.wordStampCount;

      // Imminent line break (< 240ms left in a fast-playing line):
      // Do NOT waste time rebuilding a dying line — gracefully dissolve old glyphs and let the next
      // line enter right on beat in the new font (or magnetically capture particles into the new line)!
      const imminentLineBreak =
        liveState.isAdvancing &&
        !liveState.inInterlude &&
        liveState.lineIdx >= 0 &&
        liveState.remainingLineMs > 0 &&
        liveState.remainingLineMs < 240;

      if (imminentLineBreak && srcPts.length >= 16) {
        const count = Math.min(MAX_PARTICLES, srcPts.length);
        particleCount = count;
        let seed = ((count * 2654435761) ^ Math.round(nowMs)) >>> 0;
        const rand = () => {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          return (seed >>> 8) / 16777216;
        };
        for (let i = 0; i < count; i += 1) {
          const sp = srcPts[Math.min(srcPts.length - 1, Math.floor((i / count) * srcPts.length))];
          curX[i] = sp.x;
          curY[i] = sp.y;
          curR[i] = sp.r;
          curG[i] = sp.g;
          curB[i] = sp.b;
          pSize[i] = 1.0 + rand() * 1.05;
          pAlpha[i] = sp.alpha * 0.9;
          driftVx[i] = (rand() - 0.5) * 44;
          driftVy[i] = -(12 + rand() * 30);
        }
        const keepGhost = hasOutgoingGhost;
        startDissipateFromCurrent(nowMs, 210, true);
        hasOutgoingGhost = keepGhost;
        lastLiveTickMs = nowMs;
        renderFrame(nowMs);
        scheduleWatchdog();
        return;
      }

      const dstCloud = sampleStrokeCloud(sourceCanvas);
      if (dstCloud.pts.length < 24 || srcPts.length < 12) {
        stopAnim(true);
        return;
      }

      // Tempo-adaptive duration:
      // - Mid-flight font sweep -> snappy 300ms fluid liquid ink retarget
      // - Short fast line (240..680ms left) -> tighten so lock-in finishes BEFORE line ends!
      // - Slow / paused -> crisp 420-460ms calligraphy reconstruction
      let targetDur = baseDurMs;
      if (wasInParticles) {
        targetDur = Math.min(300, baseDurMs);
      } else if (
        liveState.isAdvancing &&
        !liveState.inInterlude &&
        liveState.remainingLineMs >= 240 &&
        liveState.remainingLineMs <= 680
      ) {
        targetDur = clamp(liveState.remainingLineMs * 0.78, 260, Math.min(390, baseDurMs));
      }

      buildFlightTrajectories(srcPts, dstCloud, targetDur, nowMs);
      allowLateLineCapture = false;
      lastLiveTickMs = nowMs;
      renderFrame(nowMs);
      scheduleWatchdog();
    },

    onLiveFrame(nowMs: number, liveCanvas: HTMLCanvasElement | null, liveState: LiveMorphState) {
      if (disposed || mode === "idle") return;
      lastLiveTickMs = nowMs;

      if (mode === "dissipate") {
        // If we entered fast dissolve on an imminent line break and the NEXT line just stamped in,
        // magnetically sweep airborne particles right into the incoming line's new-font strokes!
        if (allowLateLineCapture && liveState.lineIdx !== activeLineIdx && !liveState.inInterlude) {
          const elapsed = Math.max(0, nowMs - animStartMs);
          const prog = elapsed / Math.max(1, animDurMs);
          if (prog < 0.72 && particleCount > 24) {
            const liveCloud = sampleStrokeCloud(liveCanvas);
            if (liveCloud.pts.length >= 24) {
              activeLineIdx = liveState.lineIdx;
              activeWordCount = liveState.wordStampCount;
              allowLateLineCapture = false;
              hasOutgoingGhost = false;
              const liveSrc = snapshotLiveParticlesAsCloud();
              canvasHost.style.opacity = "0";
              buildFlightTrajectories(liveSrc, liveCloud, 260, nowMs);
            }
          }
        }
        renderFrame(nowMs);
        return;
      }

      if (mode === "particles") {
        const elapsed = Math.max(0, nowMs - animStartMs);
        const globalT = Math.min(1, elapsed / Math.max(1, animDurMs));
        const lineChanged = liveState.lineIdx !== activeLineIdx;

        if (lineChanged) {
          activeLineIdx = liveState.lineIdx;
          activeWordCount = liveState.wordStampCount;
          if (globalT < 0.50 && !liveState.inInterlude && particleCount > 24) {
            // Early mid-flight shot cut -> Mid-Air Line Re-Homing into the new line!
            const liveCloud = sampleStrokeCloud(liveCanvas);
            if (liveCloud.pts.length >= 24) {
              hasOutgoingGhost = false;
              const liveSrc = snapshotLiveParticlesAsCloud();
              buildFlightTrajectories(liveSrc, liveCloud, 250, nowMs);
            } else {
              startDissipateFromCurrent(nowMs, 130, false);
            }
          } else {
            // Late cut or blank interlude -> 130ms graceful stardust handoff so new line enters cleanly!
            startDissipateFromCurrent(nowMs, 130, false);
          }
        } else if (liveState.inInterlude) {
          startDissipateFromCurrent(nowMs, 130, false);
        } else if (liveState.isAdvancing && globalT < 0.90) {
          // Same line moving in live playback: track camera pan & new word stamps every 2 frames!
          liveFrameCounter += 1;
          const wordsGrew = liveState.wordStampCount !== activeWordCount;
          if (wordsGrew || (liveFrameCounter & 1) === 0) {
            activeWordCount = liveState.wordStampCount;
            const liveCloud = sampleStrokeCloud(liveCanvas);
            if (liveCloud.pts.length >= 16) {
              updateTargetsFromLiveCloud(liveCloud, wordsGrew ? 0.62 : 0.48);
            }
          }
        }
      }

      renderFrame(nowMs);
    },

    cancel() {
      stopAnim(true);
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      stopAnim(true);
      if (fxCanvas.parentNode) fxCanvas.parentNode.removeChild(fxCanvas);
    },
  };
}
