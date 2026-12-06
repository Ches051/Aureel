// ============================================================================
// Optical Backdrop Engine — Shared WebGL2 Host with Async Shader Pre-Warming
// & Smooth Linear-Space Palette Crossfade (480ms glide on hover/song switch)
// ============================================================================

import { DICHROIC_FRAGMENT_GLSL, FULLSCREEN_VERTEX_GLSL } from "./dichroic-shader";
import { lerpVec3, resolveOpticalPalette, type CoverColorInput, type OpticalPalette, type Vec3 } from "./optical-palettes";
import { DEFAULT_OPTICAL_PREFS, type OpticalMaterialPrefs, type OpticalPaletteId } from "./studio-prefs";

export interface OpticalRippleSlot {
  x: number;
  y: number;
  age: number;
  strength: number;
}

export interface OpticalRenderAudio {
  flowTime?: number;
  level?: number;
  pulse?: number;
  ripples?: OpticalRippleSlot[];
}

export interface OpticalBackdropRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly isWarm: boolean;
  prewarm(): void;
  setSize(width: number, height: number, dpr: number): void;
  setParams(patch: Partial<OpticalMaterialPrefs>): void;
  setPaletteTarget(paletteId: OpticalPaletteId, coverInput?: CoverColorInput, instant?: boolean, lightMode?: boolean): void;
  render(t: number, audio?: OpticalRenderAudio, dtSec?: number): void;
  suspend(): void;
  dispose(): void;
}

interface PaletteBlendState {
  substrate: Vec3;
  midTone: Vec3;
  keyLight: Vec3;
  rimLight: Vec3;
  accent: Vec3;
  coverQuads: [Vec3, Vec3, Vec3, Vec3];
  isLight: number;
  coverFidelity: number;
}

function cloneQuads(q: [Vec3, Vec3, Vec3, Vec3]): [Vec3, Vec3, Vec3, Vec3] {
  return [[...q[0]], [...q[1]], [...q[2]], [...q[3]]];
}

function toBlendState(pal: OpticalPalette): PaletteBlendState {
  return {
    substrate: [...pal.substrate],
    midTone: [...pal.midTone],
    keyLight: [...pal.keyLight],
    rimLight: [...pal.rimLight],
    accent: [...pal.accent],
    coverQuads: cloneQuads(pal.coverQuads),
    isLight: pal.isLight ? 1 : 0,
    coverFidelity: pal.coverFidelity ?? 0,
  };
}

const DICHROIC_UNIFORMS = [
  "uResolution", "uDpr", "uTime", "uFlowTime", "uLevel", "uPulse", "uRipples",
  "uSubstrate", "uMidTone", "uKeyLight", "uRimLight", "uAccent", "uIsLight", "uCoverFidelity",
  "uCoverTL", "uCoverTR", "uCoverBL", "uCoverBR",
  "uSurfaceShape", "uFilmThickness", "uRefractiveIndex", "uIridescence",
  "uContourStrength", "uContourDensity", "uFacetSize", "uFacetSparkle",
  "uBeatUndulation", "uBeatRipple", "uLightSpeed", "uLightExposure",
] as const;

type DichroicUniformName = (typeof DICHROIC_UNIFORMS)[number];

interface ParallelCompileExt {
  readonly COMPLETION_STATUS_KHR: number;
}

export function createOpticalBackdrop(
  host: HTMLElement,
  opts: {
    width?: number;
    height?: number;
    dpr?: number;
    params?: Partial<OpticalMaterialPrefs>;
    coverHex?: CoverColorInput;
    lightMode?: boolean;
  } = {},
): OpticalBackdropRenderer {
  const canvas = document.createElement("canvas");
  canvas.style.position = "absolute";
  canvas.style.inset = "0";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";
  canvas.style.pointerEvents = "none";
  host.appendChild(canvas);

  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: false,
    powerPreference: "high-performance",
  });

  if (!gl) {
    throw new Error("[OpticalBackdrop] WebGL2 is unavailable");
  }

  const parallelExt = gl.getExtension("KHR_parallel_shader_compile") as ParallelCompileExt | null;
  const vao = gl.createVertexArray();
  const rippleBuffer = new Float32Array(16);

  const clampOpticalDpr = (raw: number) => Math.min(1.0, Math.max(0.75, (Number(raw) || 1) * 0.67));
  let width = Math.max(1, Number(opts.width) || 1280);
  let height = Math.max(1, Number(opts.height) || 720);
  let dpr = clampOpticalDpr(opts.dpr ?? 1);
  let suspended = false;
  let params: OpticalMaterialPrefs = { ...DEFAULT_OPTICAL_PREFS, ...(opts.params ?? {}) };
  let disposed = false;

  const initPal = resolveOpticalPalette(params.paletteId, opts.coverHex, Boolean(opts.lightMode));
  const currentBlend: PaletteBlendState = toBlendState(initPal);
  let fromBlend: PaletteBlendState = toBlendState(initPal);
  let targetBlend: PaletteBlendState = toBlendState(initPal);
  let blending = false;
  let blendElapsedSec = 0;
  let blendDurationSec = 0.92;

  // Shared single-context program entry (extensible registry for future WebGL backdrops)
  let program: WebGLProgram | null = null;
  let locations: Record<DichroicUniformName, WebGLUniformLocation | null> | null = null;
  let programLinked = false;
  let warmedDraw = false;
  let pendingVs: WebGLShader | null = null;
  let pendingFs: WebGLShader | null = null;

  function startAsyncCompile() {
    if (program || disposed) return;
    const vs = gl!.createShader(gl!.VERTEX_SHADER)!;
    gl!.shaderSource(vs, FULLSCREEN_VERTEX_GLSL);
    gl!.compileShader(vs);

    const fs = gl!.createShader(gl!.FRAGMENT_SHADER)!;
    gl!.shaderSource(fs, DICHROIC_FRAGMENT_GLSL);
    gl!.compileShader(fs);

    const prog = gl!.createProgram()!;
    gl!.attachShader(prog, vs);
    gl!.attachShader(prog, fs);
    gl!.linkProgram(prog);

    pendingVs = vs;
    pendingFs = fs;
    program = prog;
  }

  function finalizeProgramIfReady(forceBlock: boolean): boolean {
    if (programLinked && locations) return true;
    if (!program) startAsyncCompile();
    if (!program) return false;

    if (!forceBlock && parallelExt) {
      const done = gl!.getProgramParameter(program, parallelExt.COMPLETION_STATUS_KHR);
      if (!done) return false;
    }

    if (!gl!.getProgramParameter(program, gl!.LINK_STATUS)) {
      const info = gl!.getProgramInfoLog(program) || "Unknown link error";
      if (pendingVs) gl!.deleteShader(pendingVs);
      if (pendingFs) gl!.deleteShader(pendingFs);
      gl!.deleteProgram(program);
      program = null;
      pendingVs = null;
      pendingFs = null;
      throw new Error(`[OpticalBackdrop] GLSL link error: ${info}`);
    }

    if (pendingVs) {
      gl!.deleteShader(pendingVs);
      pendingVs = null;
    }
    if (pendingFs) {
      gl!.deleteShader(pendingFs);
      pendingFs = null;
    }

    const loc = {} as Record<DichroicUniformName, WebGLUniformLocation | null>;
    for (const name of DICHROIC_UNIFORMS) {
      loc[name] = gl!.getUniformLocation(program, name);
    }
    locations = loc;
    programLinked = true;
    return true;
  }

  function applySize() {
    const bw = Math.max(1, Math.round(width * dpr));
    const bh = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    gl!.viewport(0, 0, bw, bh);
  }

  applySize();
  // Kick off async compilation immediately without blocking the main thread!
  startAsyncCompile();

  function packRipples(ripples?: OpticalRippleSlot[]) {
    rippleBuffer.fill(0);
    if (!Array.isArray(ripples)) return;
    const count = Math.min(4, ripples.length);
    for (let i = 0; i < count; i += 1) {
      const r = ripples[i];
      if (!r) continue;
      const o = i * 4;
      rippleBuffer[o] = Number.isFinite(r.x) ? r.x : 0;
      rippleBuffer[o + 1] = Number.isFinite(r.y) ? r.y : 0;
      rippleBuffer[o + 2] = Number.isFinite(r.age) ? r.age : -1;
      rippleBuffer[o + 3] = Number.isFinite(r.strength) ? Math.min(1.5, Math.max(0, r.strength)) : 0;
    }
  }

  function lerpPerceptualVec3(a: Vec3, b: Vec3, t: number): Vec3 {
    // Interpolate in perceptual sRGB gamma space so dark->daylight rises gently without a blinding early flash!
    const invG = 1 / 2.2;
    const out: Vec3 = [0, 0, 0];
    for (let i = 0; i < 3; i += 1) {
      const pa = Math.pow(Math.max(0, a[i]), invG);
      const pb = Math.pow(Math.max(0, b[i]), invG);
      const pm = pa + (pb - pa) * t;
      out[i] = Math.pow(Math.max(0, pm), 2.2);
    }
    return out;
  }

  function smootherstep(x: number): number {
    const t = Math.max(0, Math.min(1, x));
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  function stepPaletteBlend(dtSec: number) {
    if (!blending) return;
    blendElapsedSec += Math.max(0.004, Math.min(0.06, dtSec));
    const raw = blendDurationSec > 0 ? Math.min(1, blendElapsedSec / blendDurationSec) : 1;
    const ease = smootherstep(raw);

    currentBlend.substrate = lerpPerceptualVec3(fromBlend.substrate, targetBlend.substrate, ease);
    currentBlend.midTone = lerpPerceptualVec3(fromBlend.midTone, targetBlend.midTone, ease);
    currentBlend.keyLight = lerpPerceptualVec3(fromBlend.keyLight, targetBlend.keyLight, ease);
    currentBlend.rimLight = lerpPerceptualVec3(fromBlend.rimLight, targetBlend.rimLight, ease);
    currentBlend.accent = lerpPerceptualVec3(fromBlend.accent, targetBlend.accent, ease);
    currentBlend.coverQuads = [
      lerpPerceptualVec3(fromBlend.coverQuads[0], targetBlend.coverQuads[0], ease),
      lerpPerceptualVec3(fromBlend.coverQuads[1], targetBlend.coverQuads[1], ease),
      lerpPerceptualVec3(fromBlend.coverQuads[2], targetBlend.coverQuads[2], ease),
      lerpPerceptualVec3(fromBlend.coverQuads[3], targetBlend.coverQuads[3], ease),
    ];
    currentBlend.isLight = fromBlend.isLight + (targetBlend.isLight - fromBlend.isLight) * ease;
    currentBlend.coverFidelity = fromBlend.coverFidelity + (targetBlend.coverFidelity - fromBlend.coverFidelity) * ease;

    if (raw >= 1) {
      currentBlend.substrate = [...targetBlend.substrate];
      currentBlend.midTone = [...targetBlend.midTone];
      currentBlend.keyLight = [...targetBlend.keyLight];
      currentBlend.rimLight = [...targetBlend.rimLight];
      currentBlend.accent = [...targetBlend.accent];
      currentBlend.coverQuads = cloneQuads(targetBlend.coverQuads);
      currentBlend.isLight = targetBlend.isLight;
      currentBlend.coverFidelity = targetBlend.coverFidelity;
      blending = false;
    }
  }

  function render(t: number, audio?: OpticalRenderAudio, dtSec = 0.016) {
    if (disposed) return;
    if (suspended) {
      suspended = false;
      applySize();
    }
    if (!finalizeProgramIfReady(true) || !program || !locations) return;

    stepPaletteBlend(dtSec);

    const safeT = Number.isFinite(t) ? t : 0;
    const flowTime = audio && Number.isFinite(audio.flowTime) ? audio.flowTime! : safeT * params.lightSpeed;
    const level = audio && Number.isFinite(audio.level) ? Math.min(1, Math.max(0, audio.level!)) : 0;
    const pulse = audio && Number.isFinite(audio.pulse) ? Math.min(1.5, Math.max(0, audio.pulse!)) : 0;
    packRipples(audio?.ripples);

    gl!.bindVertexArray(vao);
    gl!.useProgram(program);
    gl!.uniform2f(locations.uResolution, canvas.width, canvas.height);
    gl!.uniform1f(locations.uDpr, dpr);
    gl!.uniform1f(locations.uTime, safeT);
    gl!.uniform1f(locations.uFlowTime, flowTime);
    gl!.uniform1f(locations.uLevel, level);
    gl!.uniform1f(locations.uPulse, pulse);
    gl!.uniform4fv(locations.uRipples, rippleBuffer);
    gl!.uniform3fv(locations.uSubstrate, currentBlend.substrate);
    gl!.uniform3fv(locations.uMidTone, currentBlend.midTone);
    gl!.uniform3fv(locations.uKeyLight, currentBlend.keyLight);
    gl!.uniform3fv(locations.uRimLight, currentBlend.rimLight);
    gl!.uniform3fv(locations.uAccent, currentBlend.accent);
    gl!.uniform1f(locations.uIsLight, currentBlend.isLight);
    gl!.uniform1f(locations.uCoverFidelity, currentBlend.coverFidelity);
    gl!.uniform3fv(locations.uCoverTL, currentBlend.coverQuads[0]);
    gl!.uniform3fv(locations.uCoverTR, currentBlend.coverQuads[1]);
    gl!.uniform3fv(locations.uCoverBL, currentBlend.coverQuads[2]);
    gl!.uniform3fv(locations.uCoverBR, currentBlend.coverQuads[3]);
    gl!.uniform1f(locations.uSurfaceShape, params.surfaceShape);
    gl!.uniform1f(locations.uFilmThickness, params.filmThickness);
    gl!.uniform1f(locations.uRefractiveIndex, params.refractiveIndex);
    gl!.uniform1f(locations.uIridescence, params.iridescence);
    gl!.uniform1f(locations.uContourStrength, params.contourStrength);
    gl!.uniform1f(locations.uContourDensity, params.contourDensity);
    gl!.uniform1f(locations.uFacetSize, params.facetSize);
    gl!.uniform1f(locations.uFacetSparkle, params.facetSparkle);
    gl!.uniform1f(locations.uBeatUndulation, params.beatUndulation);
    gl!.uniform1f(locations.uBeatRipple, params.beatRipple);
    gl!.uniform1f(locations.uLightSpeed, params.lightSpeed);
    gl!.uniform1f(locations.uLightExposure, params.lightExposure);

    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
    gl!.bindVertexArray(null);
    warmedDraw = true;
  }

  return {
    canvas,
    get isWarm() {
      return programLinked && warmedDraw;
    },
    prewarm() {
      if (disposed || warmedDraw) return;
      if (!finalizeProgramIfReady(false)) return;
      // 1x1 warm-up draw warms driver pipeline state with virtually zero fill cost!
      gl!.viewport(0, 0, 1, 1);
      render(0.5, { flowTime: 0.5, level: 0, pulse: 0, ripples: [] }, 0.016);
      gl!.viewport(0, 0, canvas.width, canvas.height);
    },
    setSize(nextW: number, nextH: number, nextDpr: number) {
      if (disposed) return;
      suspended = false;
      width = Math.max(1, Number(nextW) || width);
      height = Math.max(1, Number(nextH) || height);
      dpr = clampOpticalDpr(nextDpr || dpr);
      applySize();
    },
    suspend() {
      if (disposed || suspended) return;
      suspended = true;
      if (canvas.width !== 1 || canvas.height !== 1) {
        canvas.width = 1;
        canvas.height = 1;
        gl!.viewport(0, 0, 1, 1);
      }
    },
    setParams(patch: Partial<OpticalMaterialPrefs>) {
      params = { ...params, ...patch };
    },
    setPaletteTarget(paletteId: OpticalPaletteId, coverInput?: CoverColorInput, instant = false, lightMode = false) {
      const nextPal = resolveOpticalPalette(paletteId, coverInput, lightMode);
      const nextTarget = toBlendState(nextPal);
      if (instant) {
        fromBlend = {
          substrate: [...nextTarget.substrate],
          midTone: [...nextTarget.midTone],
          keyLight: [...nextTarget.keyLight],
          rimLight: [...nextTarget.rimLight],
          accent: [...nextTarget.accent],
          coverQuads: cloneQuads(nextTarget.coverQuads),
          isLight: nextTarget.isLight,
          coverFidelity: nextTarget.coverFidelity,
        };
        targetBlend = nextTarget;
        currentBlend.substrate = [...targetBlend.substrate];
        currentBlend.midTone = [...targetBlend.midTone];
        currentBlend.keyLight = [...targetBlend.keyLight];
        currentBlend.rimLight = [...targetBlend.rimLight];
        currentBlend.accent = [...targetBlend.accent];
        currentBlend.coverQuads = cloneQuads(targetBlend.coverQuads);
        currentBlend.isLight = targetBlend.isLight;
        currentBlend.coverFidelity = targetBlend.coverFidelity;
        blendElapsedSec = 0;
        blending = false;
      } else {
        fromBlend = {
          substrate: [...currentBlend.substrate],
          midTone: [...currentBlend.midTone],
          keyLight: [...currentBlend.keyLight],
          rimLight: [...currentBlend.rimLight],
          accent: [...currentBlend.accent],
          coverQuads: cloneQuads(currentBlend.coverQuads),
          isLight: currentBlend.isLight,
          coverFidelity: currentBlend.coverFidelity,
        };
        targetBlend = nextTarget;
        const lumFlip = Math.abs(targetBlend.isLight - fromBlend.isLight) > 0.25;
        blendDurationSec = lumFlip ? 1.05 : 0.76;
        blendElapsedSec = 0;
        blending = true;
      }
    },
    render,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (pendingVs) gl!.deleteShader(pendingVs);
      if (pendingFs) gl!.deleteShader(pendingFs);
      if (program) gl!.deleteProgram(program);
      if (vao) gl!.deleteVertexArray(vao);
      const lose = gl!.getExtension("WEBGL_lose_context");
      if (lose) lose.loseContext();
      if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    },
  };
}
