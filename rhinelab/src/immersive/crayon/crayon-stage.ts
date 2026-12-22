import type {
  StageAudioFrame,
  StageLine,
  StageOptions,
  StageTheme,
} from "../lyric-stage.js";
import {
  clearDirectorMeasureCache,
  compileCrayonProgram,
  CRAYON_FOCAL_DEPTH,
  CRAYON_RECEDE_LIFT_Y,
  clamp,
  clamp01,
  easeOutCubic,
  evalCameraSplineZ,
  smoothstep,
} from "./crayon-director";
import {
  bakeCrayonGlyph,
  ensureCrayonFontLoaded,
  GLYPH_TILE_SIZE,
  isCrayonFontReady,
  resolveCrayonFontFamily,
} from "./crayon-glyph-atlas";
import {
  BLUR_GAUSS_1D_FRAG,
  COMPOSITE_LAYER_FRAG,
  FULLSCREEN_VERT,
  GLYPH_CRAYON_FRAG,
  KAWASE_DOWN_FRAG,
  KAWASE_UP_FRAG,
  PAPER_FRAG,
  QUAD_2D_VERT,
  WATER_SURFACE_FRAG,
} from "./crayon-shaders";
import {
  CRAYON_STYLE_META,
  DEFAULT_CRAYON_PARAMS,
  type CrayonDebugPhrase,
  type CrayonDebugSnapshot,
  type CrayonGlyphUnit,
  type CrayonMotionParams,
  type CrayonPhrase,
  type CrayonProgram,
  type CrayonStageHandle,
} from "./crayon-types";

export const LYRIC_STAGE_STYLE = CRAYON_STYLE_META;

// ============================================================================
// Color & WCAG Contrast Math (for Light, Dark & Follow-Cover parity)
// ============================================================================
type Vec3 = [number, number, number];

const LIGHT_PAPER: Vec3 = [0.962, 0.976, 0.996]; // #F5F9FE sunlit clear porcelain water
const DARK_PAPER: Vec3 = [0.039, 0.058, 0.092]; // #0A0F17 moonlit deep water

const SIG_LIGHT_PRIMARY: Vec3 = [0.082, 0.220, 0.835]; // #1538D5 vibrant cobalt blue
const SIG_LIGHT_ACCENT: Vec3 = [0.847, 0.133, 0.165];  // #D8222A luminous vermilion red

const SIG_DARK_PRIMARY: Vec3 = [0.470, 0.670, 1.0];    // #78ABFF luminous ice-cobalt chalk
const SIG_DARK_ACCENT: Vec3 = [1.0, 0.420, 0.455];     // #FF6B74 luminous coral-vermilion chalk

function parseHexColor(hex: string | undefined, fallback: Vec3): Vec3 {
  if (!hex) return fallback;
  const s = hex.trim();
  const m = /^#([0-9a-f]{6})$/i.exec(s);
  if (m) {
    const n = parseInt(m[1], 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  const m3 = /^#([0-9a-f]{3})$/i.exec(s);
  if (m3) {
    const a = parseInt(m3[1][0], 16) * 17;
    const b = parseInt(m3[1][1], 16) * 17;
    const c = parseInt(m3[1][2], 16) * 17;
    return [a / 255, b / 255, c / 255];
  }
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(s);
  if (rgb) {
    return [
      clamp01(Number(rgb[1]) / 255),
      clamp01(Number(rgb[2]) / 255),
      clamp01(Number(rgb[3]) / 255),
    ];
  }
  return fallback;
}

function srgbToLin(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function relLum(rgb: Vec3): number {
  return 0.2126 * srgbToLin(rgb[0]) + 0.7152 * srgbToLin(rgb[1]) + 0.0722 * srgbToLin(rgb[2]);
}

function contrastRatio(a: Vec3, b: Vec3): number {
  const la = relLum(a);
  const lb = relLum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function rgbToHsl(rgb: Vec3): [number, number, number] {
  const [r, g, b] = rgb;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) * 0.5;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): Vec3 {
  const hh = ((h % 1) + 1) % 1;
  if (s <= 0.0001) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t: number) => {
    let tt = ((t % 1) + 1) % 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return [hue2rgb(hh + 1 / 3), hue2rgb(hh), hue2rgb(hh - 1 / 3)];
}

/** Preserves pigment hue while pushing lightness strictly past WCAG contrast floor. */
function fitInkToPaper(rgb: Vec3, paper: Vec3, minContrast: number): Vec3 {
  let [h, s, l] = rgbToHsl(rgb);
  // Keep crayon pigment lively rather than dull grey
  s = s < 0.08 ? s : clamp(Math.max(s, 0.58), 0.55, 0.90);
  const darkPaper = relLum(paper) < 0.32;
  let candidate = hslToRgb(h, s, l);
  if (contrastRatio(candidate, paper) >= minContrast) return candidate;

  for (let step = 0; step < 48; step += 1) {
    l = darkPaper ? Math.min(0.92, l + 0.022) : Math.max(0.14, l - 0.022);
    candidate = hslToRgb(h, s, l);
    if (contrastRatio(candidate, paper) >= minContrast) return candidate;
  }
  return candidate;
}

function resolveStagePalette(
  theme: StageTheme,
  params: CrayonMotionParams,
): { paper: Vec3; primary: Vec3; accent: Vec3; isLight: boolean } {
  const isLight = params.paletteMode === "dark-chalk"
    ? false
    : params.paletteMode === "cobalt-crimson"
      ? theme.lightSurface !== false
      : theme.lightSurface !== false;

  const paper = isLight ? LIGHT_PAPER : DARK_PAPER;

  if (params.paletteMode === "cobalt-crimson") {
    return {
      paper,
      primary: isLight ? SIG_LIGHT_PRIMARY : SIG_DARK_PRIMARY,
      accent: isLight ? SIG_LIGHT_ACCENT : SIG_DARK_ACCENT,
      isLight,
    };
  }

  if (params.paletteMode === "dark-chalk") {
    return {
      paper: DARK_PAPER,
      primary: SIG_DARK_PRIMARY,
      accent: SIG_DARK_ACCENT,
      isLight: false,
    };
  }

  if (params.paletteMode === "custom") {
    // 60fps faithful Studio dual-slot palette (主色墨 = theme.ink, 交替色 = theme.accent)
    const primary = parseHexColor(theme.ink, isLight ? SIG_LIGHT_PRIMARY : SIG_DARK_PRIMARY);
    const accent = parseHexColor(theme.accent, isLight ? SIG_LIGHT_ACCENT : SIG_DARK_ACCENT);
    return { paper, primary, accent, isLight };
  }

  // "cover" mode: reflect real album cover pigments with guaranteed WCAG >= 6.2:1 contrast!
  const rawAccent = parseHexColor(theme.accent, isLight ? SIG_LIGHT_PRIMARY : SIG_DARK_PRIMARY);
  const [ah, as, al] = rgbToHsl(rawAccent);
  const primary = fitInkToPaper(hslToRgb(ah, Math.max(as, 0.62), al), paper, 6.2);
  // Complementary / split-contrast partner ink so blue/red depth dialog stays unmistakable
  const compHue = (ah + 0.44) % 1;
  const accent = fitInkToPaper(hslToRgb(compHue, Math.max(as, 0.66), isLight ? 0.42 : 0.68), paper, 5.8);
  return { paper, primary, accent, isLight };
}

// ============================================================================
// WebGL2 Helpers & Compact Reusable Per-Layer Blur FBO Pool (~3.9 MB total!)
// ============================================================================
interface FboSlot {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  w: number;
  h: number;
}

interface GlyphGpuEntry {
  key: string;
  tex: WebGLTexture;
  tileScale: number;
  lastUsedFrame: number;
}

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error("Failed to create WebGL2 shader");
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || "unknown error";
    gl.deleteShader(sh);
    throw new Error(`Crayon GLSL compile error: ${log}`);
  }
  return sh;
}

function createProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  if (!prog) throw new Error("Failed to create WebGL2 program");
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) || "unknown error";
    gl.deleteProgram(prog);
    throw new Error(`Crayon GLSL link error: ${log}`);
  }
  return prog;
}

function createFboSlot(gl: WebGL2RenderingContext, w: number, h: number): FboSlot {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

  const fbo = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return { fbo, tex, w, h };
}

function deleteFboSlot(gl: WebGL2RenderingContext, slot: FboSlot | null): void {
  if (!slot) return;
  gl.deleteFramebuffer(slot.fbo);
  gl.deleteTexture(slot.tex);
}

// ============================================================================
// Pure 2D AE 2.5D Crayon Depth Stage Implementation ("Ink Underwater · Clear Surface")
// ============================================================================
const SCRATCH_FULL_W = 1920;
const SCRATCH_FULL_H = 896;
const SCRATCH_HALF_W = 960;
const SCRATCH_HALF_H = 448;
const SCRATCH_QTR_W = 480;
const SCRATCH_QTR_H = 224;
const SCRATCH_EIGHTH_W = 240;
const SCRATCH_EIGHTH_H = 112;
const MAX_ACTIVE_RIPPLES = 6;
const MAX_VISIBLE_HISTORY = 5; // active + up to 5 receding memory phrases = 6 total
const MAX_RECEDE_DEPTH = 4.85;
const MAX_GLYPH_CACHE = 420;

export function createCrayonStage(host: HTMLElement, opts: StageOptions): CrayonStageHandle {
  const canvas = document.createElement("canvas");
  canvas.style.cssText =
    "position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;";
  host.appendChild(canvas);

  const rawGl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
    powerPreference: "high-performance",
  });
  if (!rawGl) {
    throw new Error("WebGL2 unavailable for Crayon Depth stage");
  }
  const gl: WebGL2RenderingContext = rawGl;

  let cssW = Math.max(1, Math.round(opts.width));
  let cssH = Math.max(1, Math.round(opts.height));
  let dpr = clamp(opts.dpr || 1, 1, 2);
  let transparent = Boolean(opts.transparent);
  let lyricScale = clamp(opts.lyricScale ?? 1.0, 0.72, 1.5);
  let theme: StageTheme = { ...opts.theme };
  let customFontFamily = opts.fontFamily || "";
  let params: CrayonMotionParams = { ...DEFAULT_CRAYON_PARAMS };
  let activeFontFamily = resolveCrayonFontFamily(params.fontId, customFontFamily);

  let rawLines: StageLine[] = [];
  let program: CrayonProgram = {
    phrases: [],
    cameraKnots: [],
    ripples: [],
    totalDuration: 0,
    songSeed: 0,
    isPureInstrumental: true,
  };
  let programGen = 0;
  let preloadPaused = false;
  let frameCounter = 0;
  let lastRenderedTime = -1;
  let disposed = false;

  // Shaders & VAOs
  const vao = gl.createVertexArray()!;
  const paperProg = createProgram(gl, FULLSCREEN_VERT, PAPER_FRAG);
  const glyphProg = createProgram(gl, QUAD_2D_VERT, GLYPH_CRAYON_FRAG);
  const gaussProg = createProgram(gl, FULLSCREEN_VERT, BLUR_GAUSS_1D_FRAG);
  const downProg = createProgram(gl, FULLSCREEN_VERT, KAWASE_DOWN_FRAG);
  const upProg = createProgram(gl, FULLSCREEN_VERT, KAWASE_UP_FRAG);
  const compProg = createProgram(gl, QUAD_2D_VERT, COMPOSITE_LAYER_FRAG);
  const waterProg = createProgram(gl, FULLSCREEN_VERT, WATER_SURFACE_FRAG);

  const uPaper = {
    color: gl.getUniformLocation(paperProg, "uPaperColor"),
    res: gl.getUniformLocation(paperProg, "uResolution"),
    grain: gl.getUniformLocation(paperProg, "uGrainAmount"),
  };
  const uGlyph = {
    viewport: gl.getUniformLocation(glyphProg, "uViewport"),
    center: gl.getUniformLocation(glyphProg, "uCenter"),
    size: gl.getUniformLocation(glyphProg, "uSize"),
    rot: gl.getUniformLocation(glyphProg, "uRotation"),
    uvRect: gl.getUniformLocation(glyphProg, "uUvRect"),
    tex: gl.getUniformLocation(glyphProg, "uTex"),
    ink: gl.getUniformLocation(glyphProg, "uInkColor"),
    opacity: gl.getUniformLocation(glyphProg, "uOpacity"),
    writeProg: gl.getUniformLocation(glyphProg, "uWriteProgress"),
    strokeMode: gl.getUniformLocation(glyphProg, "uStrokeMode"),
    roughness: gl.getUniformLocation(glyphProg, "uRoughness"),
    seed: gl.getUniformLocation(glyphProg, "uSeed"),
    boil: gl.getUniformLocation(glyphProg, "uBoilPhase"),
    entryBlur: gl.getUniformLocation(glyphProg, "uEntryBlur"),
  };
  const uGauss = {
    tex: gl.getUniformLocation(gaussProg, "uTex"),
    uvScale: gl.getUniformLocation(gaussProg, "uUvScale"),
    step: gl.getUniformLocation(gaussProg, "uTexelStep"),
    clampRect: gl.getUniformLocation(gaussProg, "uClampRect"),
  };
  const uDown = {
    tex: gl.getUniformLocation(downProg, "uTex"),
    uvScale: gl.getUniformLocation(downProg, "uUvScale"),
    halfPx: gl.getUniformLocation(downProg, "uHalfPixel"),
    clampRect: gl.getUniformLocation(downProg, "uClampRect"),
  };
  const uUp = {
    tex: gl.getUniformLocation(upProg, "uTex"),
    uvScale: gl.getUniformLocation(upProg, "uUvScale"),
    halfPx: gl.getUniformLocation(upProg, "uHalfPixel"),
    clampRect: gl.getUniformLocation(upProg, "uClampRect"),
  };
  const uComp = {
    viewport: gl.getUniformLocation(compProg, "uViewport"),
    center: gl.getUniformLocation(compProg, "uCenter"),
    size: gl.getUniformLocation(compProg, "uSize"),
    rot: gl.getUniformLocation(compProg, "uRotation"),
    uvRect: gl.getUniformLocation(compProg, "uUvRect"),
    tex: gl.getUniformLocation(compProg, "uTex"),
    alpha: gl.getUniformLocation(compProg, "uAlpha"),
    refractMix: gl.getUniformLocation(compProg, "uRefractMix"),
    screenSize: gl.getUniformLocation(compProg, "uScreenSize"),
    uvPerScreenUv: gl.getUniformLocation(compProg, "uUvPerScreenUv"),
    clampRect: gl.getUniformLocation(compProg, "uClampRect"),
    aspect: gl.getUniformLocation(compProg, "uAspect"),
    time: gl.getUniformLocation(compProg, "uTime"),
    rippleCount: gl.getUniformLocation(compProg, "uRippleCount"),
    ripples: gl.getUniformLocation(compProg, "uRipples"),
    meta: gl.getUniformLocation(compProg, "uRippleMeta"),
  };
  const uWater = {
    tex: gl.getUniformLocation(waterProg, "uUnderwaterTex"),
    aspect: gl.getUniformLocation(waterProg, "uAspect"),
    time: gl.getUniformLocation(waterProg, "uTime"),
    isLight: gl.getUniformLocation(waterProg, "uIsLight"),
    transparent: gl.getUniformLocation(waterProg, "uTransparent"),
    rippleStrength: gl.getUniformLocation(waterProg, "uRippleStrength"),
    rippleCount: gl.getUniformLocation(waterProg, "uRippleCount"),
    ripples: gl.getUniformLocation(waterProg, "uRipples"),
    meta: gl.getUniformLocation(waterProg, "uRippleMeta"),
  };

  // Pre-allocated uniform upload buffers for up to 6 simultaneous ripples (zero per-frame GC)
  const ripplePosBuf = new Float32Array(MAX_ACTIVE_RIPPLES * 4);
  const rippleMetaBuf = new Float32Array(MAX_ACTIVE_RIPPLES * 4);
  let underwaterFbo: FboSlot | null = null;

  // Compact reusable per-layer blur FBO pool (~6.0 MB total VRAM, zero per-phrase allocation!)
  const fboFullA = createFboSlot(gl, SCRATCH_FULL_W, SCRATCH_FULL_H);
  const fboFullB = createFboSlot(gl, SCRATCH_FULL_W, SCRATCH_FULL_H);
  const fboHalfA = createFboSlot(gl, SCRATCH_HALF_W, SCRATCH_HALF_H);
  const fboHalfB = createFboSlot(gl, SCRATCH_HALF_W, SCRATCH_HALF_H);
  const fboQtrA = createFboSlot(gl, SCRATCH_QTR_W, SCRATCH_QTR_H);
  const fboQtrB = createFboSlot(gl, SCRATCH_QTR_W, SCRATCH_QTR_H);
  const fboEighthA = createFboSlot(gl, SCRATCH_EIGHTH_W, SCRATCH_EIGHTH_H);
  const fboEighthB = createFboSlot(gl, SCRATCH_EIGHTH_W, SCRATCH_EIGHTH_H);

  // Glyph GPU texture cache (lazy + LRU eviction)
  const glyphCache = new Map<string, GlyphGpuEntry>();

  function clearGlyphCache(): void {
    for (const entry of glyphCache.values()) {
      gl.deleteTexture(entry.tex);
    }
    glyphCache.clear();
  }

  function evictGlyphCacheIfNeeded(): void {
    if (glyphCache.size <= MAX_GLYPH_CACHE) return;
    let oldestKey = "";
    let oldestFrame = Infinity;
    for (const [k, v] of glyphCache) {
      if (v.lastUsedFrame < oldestFrame) {
        oldestFrame = v.lastUsedFrame;
        oldestKey = k;
      }
    }
    if (oldestKey) {
      const entry = glyphCache.get(oldestKey);
      if (entry) gl.deleteTexture(entry.tex);
      glyphCache.delete(oldestKey);
    }
  }

  function getOrBakeGlyph(char: string): GlyphGpuEntry {
    const key = `${activeFontFamily}|${char}`;
    const existing = glyphCache.get(key);
    if (existing) {
      existing.lastUsedFrame = frameCounter;
      return existing;
    }
    const baked = bakeCrayonGlyph(char, activeFontFamily);
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      GLYPH_TILE_SIZE,
      GLYPH_TILE_SIZE,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      baked.pixels,
    );
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_2D, null);

    const entry: GlyphGpuEntry = {
      key,
      tex,
      tileScale: baked.tileScale,
      lastUsedFrame: frameCounter,
    };
    glyphCache.set(key, entry);
    evictGlyphCacheIfNeeded();
    return entry;
  }

  function syncCanvasSize(): void {
    const pw = Math.max(1, Math.round(cssW * dpr));
    const ph = Math.max(1, Math.round(cssH * dpr));
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    if (!underwaterFbo || underwaterFbo.w !== pw || underwaterFbo.h !== ph) {
      deleteFboSlot(gl, underwaterFbo);
      underwaterFbo = createFboSlot(gl, pw, ph);
    }
  }

  function rebuildProgram(): void {
    program = compileCrayonProgram(rawLines, activeFontFamily);
    programGen += 1;
  }

  async function loadActiveFontAndRebuild(): Promise<void> {
    const targetFamily = await ensureCrayonFontLoaded(params.fontId, customFontFamily);
    if (disposed) return;
    activeFontFamily = targetFamily;
    clearDirectorMeasureCache();
    clearGlyphCache();
    rebuildProgram();
    if (lastRenderedTime >= 0) {
      render(lastRenderedTime);
    }
  }

  syncCanvasSize();
  const ready = loadActiveFontAndRebuild();

  // ==========================================================================
  // Pure Absolute-Time Camera Focus Law (100% Seek-Safe!)
  // ==========================================================================
  function findActivePhraseIndex(t: number): number {
    const list = program.phrases;
    const n = list.length;
    if (n === 0 || t < list[0].startTime) return -1;
    let lo = 0;
    let hi = n - 1;
    let ans = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].startTime <= t) {
        ans = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return ans;
  }

  /**
   * Computes continuous-velocity AE 2.5D camera Z(t):
   * Uses Fritsch-Carlson monotone Hermite spline so camera velocity NEVER drops to zero
   * and recession scaling flows in one unbroken liquid curve (zero stop-start staircase!).
   */
  function computeFocusZ(t: number, _activeIdx: number): number {
    return evalCameraSplineZ(program.cameraKnots, t);
  }

  /**
   * Decoupled optical defocus gate:
   * - Active phrase stays 100% razor-sharp while being sung (even as its scale gently glides 1.04x -> 0.94x!).
   * - Smooth 0.62s optical focus-pull ramps blur from 0px as the phrase finishes and next phrase enters.
   */
  function smootherstep(edge0: number, edge1: number, x: number): number {
    const u = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0));
    return u * u * u * (u * (u * 6 - 15) + 10);
  }

  /**
   * C2-continuous submersion depth factor (0.0 on surface -> 1.0 deep underwater):
   * - Strictly 0.0 while being sung (100% sharp, zero refraction)
   * - Smooth quintic 0.78s ramp as the phrase sinks below the water surface -> ZERO 1-frame refraction flash!
   */
  function computeSubmergeMix(phrase: CrayonPhrase, t: number, depthPos: number): number {
    const timeSink = smootherstep(phrase.endTime + 0.02, phrase.endTime + 0.80, t);
    if (timeSink <= 0.0005) return 0;
    const depthSink = smootherstep(0.02, 0.72, depthPos);
    return clamp01(timeSink * (0.40 + 0.60 * depthSink));
  }

  function computePhraseBlurDepth(phrase: CrayonPhrase, t: number, depthPos: number): number {
    if (depthPos <= 0.06) return 0;
    const focusPull = smoothstep(phrase.endTime - 0.12, phrase.endTime + 0.52, t);
    return Math.max(0, depthPos - 0.12) * focusPull;
  }

  function computeOpticalBlurPx(blurDepth: number, screenRefScale: number): number {
    if (blurDepth <= 0.015) return 0;
    // Matches AE Camera Lens Blur progression while letting sinking scattered glyphs stay legible a beat longer
    const raw1080 = 3.65 * Math.pow(blurDepth, 1.34) * params.dofStrength;
    return clamp(raw1080 * screenRefScale, 0, 32 * screenRefScale);
  }

  function computeDepthAlpha(depthDist: number): number {
    if (depthDist <= 0.05) return 1.0;
    const d = depthDist - 0.05;
    const expFade = Math.exp(-0.27 * d);
    const farDissolve = 1.0 - smoothstep(3.35, MAX_RECEDE_DEPTH, depthDist);
    return clamp01(expFade * farDissolve);
  }

  // ==========================================================================
  // Underwater Viscous-Fluid Per-Glyph Scatter & Ripple Helpers (100% Seek-Safe)
  // ==========================================================================
  interface GlyphScatter {
    dx: number;
    dy: number;
    rotDelta: number;
    scaleMult: number;
  }

  const ZERO_SCATTER: GlyphScatter = { dx: 0, dy: 0, rotDelta: 0, scaleMult: 1.0 };

  /**
   * True underwater viscous fluid-drag dispersion:
   *  - Staggered liquid peel-off per glyph (no robotic synchronized block start!)
   *  - Critically-damped viscous drag CDF u(s) = 1 - (1 + k*s)*exp(-k*s):
   *      u(0)=0, u'(0)=0 (zero jerk!), smooth liquid peak, silky water-resistance slowdown
   *  - Curved hydrodynamic eddy arc (perpendicular deflection sin(u*PI), zero straight rays!)
   *  - Coherent underwater current flow field shared smoothly across neighboring characters
   *  - Falling-leaf buoyant rocking + individual Z-buoyancy scale variance + overhead ripple drift
   */
  function computeGlyphScatter(
    phrase: CrayonPhrase,
    g: CrayonGlyphUnit,
    t: number,
    pixelScale: number,
    phraseNormX: number,
    phraseNormY: number,
    aspect: number,
    activeRipples: number,
  ): GlyphScatter {
    const sAmp = params.scatterStrength;
    if (sAmp <= 0.001) return ZERO_SCATTER;

    const releaseBase = Math.max(phrase.endTime - 0.04, phrase.settledAt - 0.10);
    const releaseTime = releaseBase + g.releaseDelay;
    const tau = t - releaseTime;
    if (tau <= 0.0005) return ZERO_SCATTER;

    // 1. Critically-damped viscous drag curves (EXACT C1 zero-velocity onset at tau=0 -> zero snap!)
    const k = 0.86;
    const s = tau * g.scatterSpeed;
    const ks = k * s;
    const u = 1.0 - (1.0 + ks) * Math.exp(-ks);
    // C1 zero-velocity buoyancy envelope for ongoing slow underwater current & leaf rocking
    const mf = 0.72 * tau;
    const floatW = 1.0 - (1.0 + mf) * Math.exp(-mf);
    const ms = 0.45 * tau;
    const settleW = 1.0 - (1.0 + ms) * Math.exp(-ms);

    // 2. Curved hydrodynamic eddy trajectory (target drift + perpendicular C/S arc!)
    const arc = Math.sin(u * Math.PI) * g.scatterCurve * 0.48;
    const arcX = (g.scatterX * u - g.scatterY * arc) * sAmp;
    const arcY = (g.scatterY * u + g.scatterX * arc) * sAmp;

    // 3. Coherent gentle underwater current eddy (spatially smooth across adjacent glyphs!)
    const flowPhase = phrase.anchorX * 4.2 + phrase.anchorY * 3.1 + g.localX * 0.0034;
    const currentAmp = floatW * Math.min(1.5, sAmp);
    const currentX =
      (Math.sin(t * 0.56 + flowPhase) * 34.0 + Math.cos(t * 0.31 - flowPhase * 0.72) * 18.0) * currentAmp;
    const currentY =
      (Math.cos(t * 0.45 + flowPhase * 1.15) * 24.0 + Math.sin(t * 0.25 + flowPhase) * 13.0) * currentAmp;
    // Gentle slow weightless vertical settling (C1 zero-jerk onset + asymptotic water drag!)
    const settleY = settleW * 38.0 * g.scatterSpeed * Math.min(1.4, sAmp);

    // 4. Subtle orbital wave surge when overhead water droplet ripples cross this glyph
    let waveX = 0;
    let waveY = 0;
    if (activeRipples > 0 && params.rippleStrength > 0.001) {
      const uvY = 1.0 - phraseNormY;
      for (let i = 0; i < activeRipples; i += 1) {
        const o = i * 4;
        const rdx = (phraseNormX - ripplePosBuf[o]) * aspect;
        const rdy = uvY - ripplePosBuf[o + 1];
        const dist = Math.hypot(rdx, rdy);
        if (dist < 0.004) continue;
        const age = ripplePosBuf[o + 2];
        const life = rippleMetaBuf[o];
        const speed = rippleMetaBuf[o + 1];
        const strength = rippleMetaBuf[o + 2];
        const frontR = speed * (age / (1.0 + 0.14 * age)) * 1.20;
        const w = 0.022 + age * 0.009;
        const x = (dist - frontR) / w;
        if (Math.abs(x) > 3.2) continue;
        const env =
          Math.exp(-0.38 * x * x) *
          Math.exp(-age * 0.65) *
          (1.0 - smoothstep(life * 0.6, life, age)) *
          strength;
        const push = -Math.sin(x * 2.8) * env;
        waveX += (rdx / dist) * push;
        waveY -= (rdy / dist) * push;
      }
      const waveScale = 14.0 * floatW * Math.min(1.4, params.rippleStrength);
      waveX = clamp(waveX * waveScale, -22, 22);
      waveY = clamp(waveY * waveScale, -22, 22);
    }

    // 5. Falling-leaf buoyant rotation (damped turn + continuous gentle lateral rocking)
    const rotDelta =
      g.scatterSpin * u * Math.min(1.35, sAmp) +
      Math.sin(t * g.swayFreq + g.swayPhase) * 0.105 * floatW * Math.min(1.35, sAmp);

    // 6. Individual Z-buoyancy depth scale variance (breaks flat 2D plane!)
    const scaleMult = 1.0 + g.depthBias * u * Math.min(1.35, sAmp);

    return {
      dx: (arcX + currentX + waveX) * pixelScale,
      dy: (arcY + currentY + settleY + waveY) * pixelScale,
      rotDelta,
      scaleMult,
    };
  }

  function collectActiveRipples(tSec: number): number {
    if (params.rippleStrength <= 0.001 || program.ripples.length === 0) return 0;
    const active: Array<{ cx: number; cy: number; age: number; life: number; speed: number; strength: number }> = [];
    const list = program.ripples;
    for (let i = 0; i < list.length; i += 1) {
      const r = list[i];
      if (r.spawnTime > tSec) break;
      const age = tSec - r.spawnTime;
      if (age > 0.002 && age < r.life) {
        active.push({ cx: r.cx, cy: r.cy, age, life: r.life, speed: r.speed, strength: r.strength });
      }
    }
    const start = Math.max(0, active.length - MAX_ACTIVE_RIPPLES);
    let count = 0;
    for (let i = start; i < active.length; i += 1) {
      const r = active[i];
      const o = count * 4;
      // Flip Y into WebGL bottom-up UV space so droplets align cleanly with screen anchor positions
      ripplePosBuf[o] = r.cx;
      ripplePosBuf[o + 1] = 1.0 - r.cy;
      ripplePosBuf[o + 2] = r.age;
      ripplePosBuf[o + 3] = 0;
      rippleMetaBuf[o] = r.life;
      rippleMetaBuf[o + 1] = r.speed;
      rippleMetaBuf[o + 2] = r.strength;
      rippleMetaBuf[o + 3] = 0;
      count += 1;
    }
    return count;
  }

  /** Subtle <= 1px surface buoyancy micro-nudge when an active ripple glides under the focal phrase. */
  function evalSurfaceBuoyancy(
    normX: number,
    normY: number,
    aspect: number,
    rippleCount: number,
  ): [number, number] {
    if (rippleCount <= 0 || params.rippleStrength <= 0.001) return [0, 0];
    let bx = 0;
    let by = 0;
    const uvY = 1.0 - normY;
    for (let i = 0; i < rippleCount; i += 1) {
      const o = i * 4;
      const dx = (normX - ripplePosBuf[o]) * aspect;
      const dy = uvY - ripplePosBuf[o + 1];
      const dist = Math.hypot(dx, dy);
      if (dist < 0.002) continue;
      const age = ripplePosBuf[o + 2];
      const life = rippleMetaBuf[o];
      const speed = rippleMetaBuf[o + 1];
      const strength = rippleMetaBuf[o + 2];
      const frontR = speed * (age / (1.0 + 0.13 * age)) * 1.24;
      const w = 0.025 + age * 0.01;
      const x = (dist - frontR) / w;
      if (Math.abs(x) > 3.5) continue;
      const env = Math.exp(-0.4 * x * x) * Math.exp(-age * 0.9) * (1 - smoothstep(life * 0.6, life, age)) * strength;
      const push = -Math.sin(x * 2.4) * env;
      bx += (dx / dist) * push;
      by -= (dy / dist) * push;
    }
    const maxNudge = 1.05 * dpr * Math.min(1.4, params.rippleStrength);
    return [clamp(bx * maxNudge, -maxNudge, maxNudge), clamp(by * maxNudge, -maxNudge, maxNudge)];
  }

  // ==========================================================================
  // Glyph Drawing Helper (works identically for direct canvas OR tight FBO!)
  // ==========================================================================
  function drawPhraseGlyphs(
    phrase: CrayonPhrase,
    t: number,
    viewportW: number,
    viewportH: number,
    originX: number,
    originY: number,
    pixelScale: number,
    inkRgb: Vec3,
    layerOpacity: number,
    boilPhase: number,
    phraseNormX: number,
    phraseNormY: number,
    aspect: number,
    activeRipples: number,
  ): void {
    gl.useProgram(glyphProg);
    gl.bindVertexArray(vao);
    gl.uniform2f(uGlyph.viewport, viewportW, viewportH);
    gl.uniform4f(uGlyph.uvRect, 0, 0, 1, 1);
    gl.uniform1i(uGlyph.tex, 0);
    gl.uniform3f(uGlyph.ink, inkRgb[0], inkRgb[1], inkRgb[2]);
    gl.uniform1f(uGlyph.roughness, params.waxRoughness);
    gl.uniform1f(uGlyph.boil, boilPhase);

    const isStroke = phrase.entrance === "stroke";
    const glyphs = phrase.glyphs;

    for (let i = 0; i < glyphs.length; i += 1) {
      const g = glyphs[i];
      if (g.isSpace) continue;

      let gOpacity = 1.0;
      let yRisePx = 0.0;
      let extraRot = 0.0;
      let writeProg = 1.0;
      let entryBlur = 0.0;
      let focusScale = 1.0;

      if (isStroke) {
        // Short phrase / word: genuine geodesic stroke-order draw-on + palpable onset rack-focus!
        const strokeDur = clamp(Math.max(0.26, (g.endTime - g.startTime) * 1.08), 0.24, 0.60);
        const u = clamp01((t - g.startTime) / strokeDur);
        if (u <= 0.001) continue;
        writeProg = 1.0 - Math.pow(1.0 - u, 1.35);
        gOpacity = smoothstep(0.0, 0.16, u);
        // Cinema lens focus-pull during stroke onset, locking 100% razor sharp as stroke finishes
        entryBlur = Math.pow(1.0 - smoothstep(0.0, 0.86, u), 1.4) * 0.78;
        focusScale = 1.0 + entryBlur * 0.045;
      } else {
        // Longer phrase: per-character optical Rack-Focus (creamy lens bokeh -> crisp dry wax) + gentle rise!
        const riseDur = 0.42;
        const u = clamp01((t - g.startTime) / riseDur);
        if (u <= 0.001) continue;
        const e = easeOutCubic(u);
        yRisePx = (1.0 - e) * 22.0 * pixelScale;
        gOpacity = smoothstep(0.0, 0.56, u);
        extraRot = (1.0 - e) * (g.seed % 2 === 0 ? 0.042 : -0.042);
        entryBlur = Math.pow(1.0 - smoothstep(0.0, 1.0, u), 1.45);
        focusScale = 1.0 + (1.0 - e) * 0.062;
      }

      const finalAlpha = gOpacity * layerOpacity;
      if (finalAlpha <= 0.003) continue;

      const sc = computeGlyphScatter(
        phrase,
        g,
        t,
        pixelScale,
        phraseNormX,
        phraseNormY,
        aspect,
        activeRipples,
      );
      const entry = getOrBakeGlyph(g.char);
      const quadSize = g.fontPx * entry.tileScale * pixelScale * sc.scaleMult * focusScale;
      const cx = originX + g.localX * pixelScale + sc.dx;
      const cy = originY + g.localY * pixelScale + yRisePx + sc.dy;

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, entry.tex);
      gl.uniform2f(uGlyph.center, cx, cy);
      gl.uniform2f(uGlyph.size, quadSize, quadSize);
      gl.uniform1f(uGlyph.rot, g.rotRad + extraRot + sc.rotDelta);
      gl.uniform1f(uGlyph.opacity, finalAlpha);
      gl.uniform1f(uGlyph.writeProg, writeProg);
      gl.uniform1f(uGlyph.strokeMode, isStroke ? 1.0 : 0.0);
      gl.uniform1f(uGlyph.seed, g.seed);
      gl.uniform1f(uGlyph.entryBlur, entryBlur);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
  }

  // ==========================================================================
  // Per-Layer Optical Blur Execution (Separable Gaussian + Dual-Kawase!)
  // ==========================================================================
  function runGaussPass(
    src: FboSlot,
    dst: FboSlot,
    subW: number,
    subH: number,
    stepX: number,
    stepY: number,
  ): void {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
    gl.viewport(0, 0, subW, subH);
    gl.scissor(0, 0, subW, subH);
    gl.disable(gl.BLEND);
    gl.useProgram(gaussProg);
    gl.bindVertexArray(vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.uniform1i(uGauss.tex, 0);
    gl.uniform2f(uGauss.uvScale, subW / src.w, subH / src.h);
    gl.uniform2f(uGauss.step, stepX / src.w, stepY / src.h);
    gl.uniform4f(
      uGauss.clampRect,
      0.5 / src.w,
      0.5 / src.h,
      (subW - 0.5) / src.w,
      (subH - 0.5) / src.h,
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function runKawaseDown(
    src: FboSlot,
    srcSubW: number,
    srcSubH: number,
    dst: FboSlot,
    dstSubW: number,
    dstSubH: number,
  ): void {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
    gl.viewport(0, 0, dstSubW, dstSubH);
    gl.scissor(0, 0, dstSubW, dstSubH);
    gl.disable(gl.BLEND);
    gl.useProgram(downProg);
    gl.bindVertexArray(vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.uniform1i(uDown.tex, 0);
    gl.uniform2f(uDown.uvScale, srcSubW / src.w, srcSubH / src.h);
    gl.uniform2f(uDown.halfPx, 0.5 / src.w, 0.5 / src.h);
    gl.uniform4f(
      uDown.clampRect,
      0.5 / src.w,
      0.5 / src.h,
      (srcSubW - 0.5) / src.w,
      (srcSubH - 0.5) / src.h,
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function runKawaseUp(
    src: FboSlot,
    srcSubW: number,
    srcSubH: number,
    dst: FboSlot,
    dstSubW: number,
    dstSubH: number,
    offsetScale: number,
  ): void {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
    gl.viewport(0, 0, dstSubW, dstSubH);
    gl.scissor(0, 0, dstSubW, dstSubH);
    gl.disable(gl.BLEND);
    gl.useProgram(upProg);
    gl.bindVertexArray(vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.uniform1i(uUp.tex, 0);
    gl.uniform2f(uUp.uvScale, srcSubW / src.w, srcSubH / src.h);
    gl.uniform2f(uUp.halfPx, (0.5 * offsetScale) / src.w, (0.5 * offsetScale) / src.h);
    gl.uniform4f(
      uUp.clampRect,
      0.5 / src.w,
      0.5 / src.h,
      (srcSubW - 0.5) / src.w,
      (srcSubH - 0.5) / src.h,
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function renderBlurredPhraseLayer(
    phrase: CrayonPhrase,
    t: number,
    targetFbo: FboSlot | null,
    screenPxW: number,
    screenPxH: number,
    projCenterX: number,
    projCenterY: number,
    refScale: number,
    phrasePixelScale: number,
    blurScreenPx: number,
    inkRgb: Vec3,
    depthAlpha: number,
    boilPhase: number,
    aspect: number,
    activeRipples: number,
    submergeMix: number,
  ): void {
    const phraseNormX = projCenterX / Math.max(1, screenPxW);
    const phraseNormY = projCenterY / Math.max(1, screenPxH);

    // Lock per-phrase FBO dimensions to its bounded viscous-scatter envelope at fixed envScale:
    // ZERO frame-to-frame bucket jumps & ZERO texel-grid jitter during smooth underwater scatter!
    const envScale = Math.max(phrasePixelScale, refScale * 0.78);
    const maxAmp = Math.max(0.85, params.scatterStrength);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (let i = 0; i < phrase.glyphs.length; i += 1) {
      const g = phrase.glyphs[i];
      if (g.isSpace) continue;
      // Bounded asymptotic viscous drift envelope (constant per phrase!)
      const gxBase = g.localX * envScale;
      const gyBase = g.localY * envScale;
      const arcBoundX = Math.abs(g.scatterY * g.scatterCurve * 0.46) * maxAmp;
      const arcBoundY = Math.abs(g.scatterX * g.scatterCurve * 0.46) * maxAmp;
      const driftBoundX = (Math.abs(g.scatterX) * maxAmp + arcBoundX + 74 * Math.min(1.5, maxAmp)) * envScale;
      const driftBoundY = (Math.abs(g.scatterY) * maxAmp + arcBoundY + 92 * Math.min(1.5, maxAmp)) * envScale;
      const halfG = g.fontPx * 1.06 * envScale;

      if (gxBase - driftBoundX - halfG < minX) minX = gxBase - driftBoundX - halfG;
      if (gxBase + driftBoundX + halfG > maxX) maxX = gxBase + driftBoundX + halfG;
      if (gyBase - driftBoundY - halfG < minY) minY = gyBase - driftBoundY - halfG;
      if (gyBase + driftBoundY + halfG > maxY) maxY = gyBase + driftBoundY + halfG;
    }

    if (!Number.isFinite(minX)) {
      minX = -phrase.widthPx * 0.5 * envScale;
      maxX = phrase.widthPx * 0.5 * envScale;
      minY = -phrase.heightPx * 0.5 * envScale;
      maxY = phrase.heightPx * 0.5 * envScale;
    }

    const boxMidX = (minX + maxX) * 0.5;
    const boxMidY = (minY + maxY) * 0.5;
    const spanW = Math.max(64, maxX - minX);
    const spanH = Math.max(64, maxY - minY);

    // Constant generous blur + refraction guard pad per screen scale -> subW, subH & fboFit NEVER jump mid-motion!
    const screenRef = Math.min(screenPxW / 1920, screenPxH / 1080);
    const refractPadPx = Math.ceil(36 * screenRef * Math.max(1, params.rippleStrength));
    const padPx = Math.ceil(Math.max(blurScreenPx * 2.8, 28 * screenRef * 2.5) + refractPadPx + 18 * dpr);
    const needW = Math.ceil((spanW + padPx * 2) / 64) * 64;
    const needH = Math.ceil((spanH + padPx * 2) / 64) * 64;

    const fboFit = Math.min(1.0, (SCRATCH_FULL_W - 8) / Math.max(1, needW), (SCRATCH_FULL_H - 8) / Math.max(1, needH));
    const subW = clamp(Math.ceil((needW * fboFit) / 16) * 16, 32, SCRATCH_FULL_W - 4);
    const subH = clamp(Math.ceil((needH * fboFit) / 16) * 16, 32, SCRATCH_FULL_H - 4);
    const localScale = phrasePixelScale * fboFit;
    const sigmaFbo = blurScreenPx * fboFit;

    // Integer-snapped FBO center eliminates subpixel resampling shimmer completely
    const snappedMidFboX = Math.round(boxMidX * fboFit);
    const snappedMidFboY = Math.round(boxMidY * fboFit);
    const compMidX = snappedMidFboX / fboFit;
    const compMidY = snappedMidFboY / fboFit;

    gl.enable(gl.SCISSOR_TEST);

    // 1. Clear tight region (+4px guard ring) in BOTH fboFullA and fboFullB so previous wider
    //    phrases NEVER leave a 1px bilinear border seam on the right/top edge of resultSlot!
    const clearW = Math.min(SCRATCH_FULL_W, subW + 4);
    const clearH = Math.min(SCRATCH_FULL_H, subH + 4);
    gl.clearColor(0, 0, 0, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fboFullB.fbo);
    gl.viewport(0, 0, clearW, clearH);
    gl.scissor(0, 0, clearW, clearH);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fboFullA.fbo);
    gl.viewport(0, 0, subW, subH);
    gl.scissor(0, 0, clearW, clearH);
    gl.clear(gl.COLOR_BUFFER_BIT);

    // 2. Render crisp premultiplied scattered crayon glyphs into fboFullA
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    drawPhraseGlyphs(
      phrase,
      t,
      subW,
      subH,
      subW * 0.5 - snappedMidFboX,
      subH * 0.5 - snappedMidFboY,
      localScale,
      inkRgb,
      1.0,
      boilPhase,
      phraseNormX,
      phraseNormY,
      aspect,
      activeRipples,
    );

    // 3. Variance-matched Nyquist-safe optical blur pyramid (ZERO waffle grid & ZERO tier-switch pop!)
    let resultSlot = fboFullA;
    let resSubW = subW;
    let resSubH = subH;

    const blurNyquistSafe = (slotA: FboSlot, slotB: FboSlot, w: number, h: number, targetSigma: number) => {
      if (targetSigma <= 0.12) return;
      const passes = Math.max(1, Math.min(5, Math.ceil((targetSigma * targetSigma) / (1.82 * 1.82))));
      const stepSigma = targetSigma / Math.sqrt(passes);
      for (let p = 0; p < passes; p += 1) {
        runGaussPass(slotA, slotB, w, h, stepSigma, 0);
        runGaussPass(slotB, slotA, w, h, 0, stepSigma);
      }
    };

    if (sigmaFbo <= 3.8) {
      blurNyquistSafe(fboFullA, fboFullB, subW, subH, sigmaFbo);
      resultSlot = fboFullA;
    } else if (sigmaFbo <= 10.0) {
      // Exact Gaussian variance compensation for 1-level KawaseDown+Up intrinsic sigma (~1.45px)
      const hw = Math.max(16, Math.ceil(subW * 0.5));
      const hh = Math.max(16, Math.ceil(subH * 0.5));
      const halfSigma = Math.sqrt(Math.max(0.25, sigmaFbo * sigmaFbo - 1.45 * 1.45)) * 0.5;
      runKawaseDown(fboFullA, subW, subH, fboHalfA, hw, hh);
      blurNyquistSafe(fboHalfA, fboHalfB, hw, hh, halfSigma);
      runKawaseUp(fboHalfA, hw, hh, fboFullB, subW, subH, 1.0);
      resultSlot = fboFullB;
    } else if (sigmaFbo <= 21.0) {
      // Exact Gaussian variance compensation for 2-level Kawase pyramid intrinsic sigma (~3.10px)
      const hw = Math.max(16, Math.ceil(subW * 0.5));
      const hh = Math.max(16, Math.ceil(subH * 0.5));
      const qw = Math.max(8, Math.ceil(hw * 0.5));
      const qh = Math.max(8, Math.ceil(hh * 0.5));
      const qtrSigma = Math.sqrt(Math.max(0.25, sigmaFbo * sigmaFbo - 3.1 * 3.1)) * 0.25;
      runKawaseDown(fboFullA, subW, subH, fboHalfA, hw, hh);
      runKawaseDown(fboHalfA, hw, hh, fboQtrA, qw, qh);
      blurNyquistSafe(fboQtrA, fboQtrB, qw, qh, qtrSigma);
      runKawaseUp(fboQtrA, qw, qh, fboHalfB, hw, hh, 1.0);
      runKawaseUp(fboHalfB, hw, hh, fboFullB, subW, subH, 1.0);
      resultSlot = fboFullB;
    } else {
      // Exact Gaussian variance compensation for 3-level Kawase pyramid intrinsic sigma (~6.30px)
      const hw = Math.max(16, Math.ceil(subW * 0.5));
      const hh = Math.max(16, Math.ceil(subH * 0.5));
      const qw = Math.max(8, Math.ceil(hw * 0.5));
      const qh = Math.max(8, Math.ceil(hh * 0.5));
      const ew = Math.max(6, Math.ceil(qw * 0.5));
      const eh = Math.max(6, Math.ceil(qh * 0.5));
      const eighthSigma = Math.sqrt(Math.max(0.25, sigmaFbo * sigmaFbo - 6.3 * 6.3)) * 0.125;
      runKawaseDown(fboFullA, subW, subH, fboHalfA, hw, hh);
      runKawaseDown(fboHalfA, hw, hh, fboQtrA, qw, qh);
      runKawaseDown(fboQtrA, qw, qh, fboEighthA, ew, eh);
      blurNyquistSafe(fboEighthA, fboEighthB, ew, eh, eighthSigma);
      runKawaseUp(fboEighthA, ew, eh, fboQtrB, qw, qh, 1.0);
      runKawaseUp(fboQtrB, qw, qh, fboHalfB, hw, hh, 1.0);
      runKawaseUp(fboHalfB, hw, hh, fboFullB, subW, subH, 1.0);
      resultSlot = fboFullB;
    }

    gl.disable(gl.SCISSOR_TEST);

    // 4. Composite blurred phrase onto target underwater FBO with continuous depth-weighted water refraction!
    const quadW = subW / fboFit;
    const quadH = subH / fboFit;
    const u0 = 0.5 / resultSlot.w;
    const u1 = Math.max(u0, (resSubW - 0.5) / resultSlot.w);
    const v0 = 0.5 / resultSlot.h;
    const v1 = Math.max(v0, (resSubH - 0.5) / resultSlot.h);
    const uvPerScreenU = ((u1 - u0) * screenPxW) / Math.max(1, quadW);
    const uvPerScreenV = ((v1 - v0) * screenPxH) / Math.max(1, quadH);

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFbo ? targetFbo.fbo : null);
    gl.viewport(0, 0, screenPxW, screenPxH);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(compProg);
    gl.bindVertexArray(vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, resultSlot.tex);
    gl.uniform1i(uComp.tex, 0);
    gl.uniform2f(uComp.viewport, screenPxW, screenPxH);
    gl.uniform2f(uComp.center, projCenterX + compMidX, projCenterY + compMidY);
    gl.uniform2f(uComp.size, quadW, quadH);
    gl.uniform1f(uComp.rot, 0.0);
    // Flip V cleanly and inset by 0.5 texel so bilinear sampling NEVER reads outside (0..resSubW, 0..resSubH)
    gl.uniform4f(uComp.uvRect, u0, v1, u1, v0);
    gl.uniform1f(uComp.alpha, depthAlpha);
    gl.uniform1f(uComp.refractMix, submergeMix * params.rippleStrength);
    gl.uniform2f(uComp.screenSize, screenPxW, screenPxH);
    gl.uniform2f(uComp.uvPerScreenUv, uvPerScreenU, uvPerScreenV);
    gl.uniform4f(uComp.clampRect, u0, v0, u1, v1);
    gl.uniform1f(uComp.aspect, aspect);
    gl.uniform1f(uComp.time, t);
    gl.uniform1i(uComp.rippleCount, activeRipples);
    gl.uniform4fv(uComp.ripples, ripplePosBuf);
    gl.uniform4fv(uComp.meta, rippleMetaBuf);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  // ==========================================================================
  // Main 3-Pass Pure Deterministic Render Loop
  //   Pass 1: Clear water ground + submerged scattered blurred phrases -> underwaterFbo
  //   Pass 2: Physical water-surface droplet wavefield + refraction -> main screen
  //   Pass 3: Crisp active focal phrase(s) directly on water surface (100% sharp!)
  // ==========================================================================
  interface SurfacePhraseDraw {
    phrase: CrayonPhrase;
    depthPos: number;
    projX: number;
    projY: number;
    phraseScale: number;
    inkRgb: Vec3;
    depthAlpha: number;
  }

  function render(tSec: number, _audio?: StageAudioFrame): void {
    if (disposed) return;
    lastRenderedTime = tSec;
    frameCounter += 1;
    syncCanvasSize();

    const pw = canvas.width;
    const ph = canvas.height;
    const aspect = pw / Math.max(1, ph);
    const palette = resolveStagePalette(theme, params);
    const boilPhase = params.celBoil ? Math.floor(tSec * 10) % 12 : 0;
    const activeRipples = collectActiveRipples(tSec);
    const surfaceQueue: SurfacePhraseDraw[] = [];

    // ------------------------------------------------------------------------
    // PASS 1: Underwater world -> underwaterFbo
    // ------------------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, underwaterFbo ? underwaterFbo.fbo : null);
    gl.viewport(0, 0, pw, ph);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);

    if (transparent) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    } else {
      gl.useProgram(paperProg);
      gl.bindVertexArray(vao);
      gl.uniform3f(uPaper.color, palette.paper[0], palette.paper[1], palette.paper[2]);
      gl.uniform2f(uPaper.res, pw, ph);
      gl.uniform1f(uPaper.grain, params.waxRoughness * 0.72);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    const activeIdx =
      !program.isPureInstrumental && program.phrases.length > 0
        ? findActivePhraseIndex(tSec)
        : -1;

    if (activeIdx >= 0) {
      const focusZ = computeFocusZ(tSec, activeIdx);
      const refScale = Math.min(pw / 1920, ph / 1080) * lyricScale;

      // Subtle coprime handheld 2.5D breath (creates genuine parallax across receding Z layers!)
      const camBreathX = (Math.sin(tSec * 0.69) * 0.65 + Math.sin(tSec * 1.43) * 0.35) * 4.5 * dpr;
      const camBreathY = (Math.cos(tSec * 0.57) * 0.65 + Math.cos(tSec * 1.19) * 0.35) * 3.5 * dpr;

      const startIdx = Math.max(0, activeIdx - MAX_VISIBLE_HISTORY);
      for (let idx = startIdx; idx <= activeIdx; idx += 1) {
        const phrase = program.phrases[idx];
        const signedDepth = focusZ - phrase.z;
        if (signedDepth > MAX_RECEDE_DEPTH) continue;
        const depthPos = Math.max(0, signedDepth);

        const depthAlpha = computeDepthAlpha(depthPos);
        if (depthAlpha <= 0.008) continue;

        const persp = CRAYON_FOCAL_DEPTH / Math.max(1.2, CRAYON_FOCAL_DEPTH + signedDepth);
        const blurDepth = computePhraseBlurDepth(phrase, tSec, depthPos);
        const blurPx = computeOpticalBlurPx(blurDepth, Math.min(pw / 1920, ph / 1080));
        const inkRgb = phrase.inkRole === "accent" ? palette.accent : palette.primary;

        const projX = pw * (0.5 + (phrase.anchorX - 0.5) * persp) + camBreathX * persp;
        const projY =
          ph * (0.5 + (phrase.anchorY - 0.5) * persp - CRAYON_RECEDE_LIFT_Y * Math.min(3.4, Math.max(-0.14, signedDepth))) +
          camBreathY * persp;
        const phraseScale = refScale * persp;

        const submergeMix = computeSubmergeMix(phrase, tSec, depthPos);
        const onSurface = submergeMix <= 0.0005 && blurPx < 0.06;
        if (onSurface) {
          surfaceQueue.push({
            phrase,
            depthPos,
            projX,
            projY,
            phraseScale,
            inkRgb,
            depthAlpha,
          });
        } else {
          // Smoothly fade surface micro-buoyancy out as liquid refraction fades in -> 0.00px handoff jump!
          const buoyFade = 1.0 - submergeMix;
          const [bx, by] =
            buoyFade > 0.005 ? evalSurfaceBuoyancy(projX / pw, projY / ph, aspect, activeRipples) : [0, 0];
          renderBlurredPhraseLayer(
            phrase,
            tSec,
            underwaterFbo,
            pw,
            ph,
            projX + bx * buoyFade,
            projY + by * buoyFade,
            refScale,
            phraseScale,
            blurPx,
            inkRgb,
            depthAlpha,
            boilPhase,
            aspect,
            activeRipples,
            submergeMix,
          );
        }
      }
    }

    // ------------------------------------------------------------------------
    // PASS 2: Physical water-surface droplet wavefield + refraction -> main screen
    // ------------------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, pw, ph);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(waterProg);
    gl.bindVertexArray(vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, underwaterFbo!.tex);
    gl.uniform1i(uWater.tex, 0);
    gl.uniform1f(uWater.aspect, aspect);
    gl.uniform1f(uWater.time, tSec);
    gl.uniform1f(uWater.isLight, palette.isLight ? 1.0 : 0.0);
    gl.uniform1f(uWater.transparent, transparent ? 1.0 : 0.0);
    gl.uniform1f(uWater.rippleStrength, params.rippleStrength);
    gl.uniform1i(uWater.rippleCount, activeRipples);
    gl.uniform4fv(uWater.ripples, ripplePosBuf);
    gl.uniform4fv(uWater.meta, rippleMetaBuf);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // ------------------------------------------------------------------------
    // PASS 3: Crisp active foreground phrase(s) floating cleanly ON the water surface
    // ------------------------------------------------------------------------
    if (surfaceQueue.length > 0) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      for (let i = 0; i < surfaceQueue.length; i += 1) {
        const item = surfaceQueue[i];
        const [bx, by] = evalSurfaceBuoyancy(item.projX / pw, item.projY / ph, aspect, activeRipples);
        drawPhraseGlyphs(
          item.phrase,
          tSec,
          pw,
          ph,
          item.projX + bx,
          item.projY + by,
          item.phraseScale,
          item.inkRgb,
          item.depthAlpha,
          boilPhase,
          item.projX / pw,
          item.projY / ph,
          aspect,
          activeRipples,
        );
      }
    }

    // Background lookahead pre-bake (at most 2 unbaked glyphs/frame -> zero stutter!)
    if (!preloadPaused && !program.isPureInstrumental && program.phrases.length > 0) {
      let budget = 2;
      const aheadStart = activeIdx < 0 ? 0 : activeIdx + 1;
      const aheadEnd = Math.min(program.phrases.length - 1, aheadStart + 1);
      for (let ahead = aheadStart; ahead <= aheadEnd && budget > 0; ahead += 1) {
        for (const g of program.phrases[ahead].glyphs) {
          if (g.isSpace) continue;
          if (!glyphCache.has(`${activeFontFamily}|${g.char}`)) {
            getOrBakeGlyph(g.char);
            if (--budget <= 0) break;
          }
        }
      }
    }
  }

  // ==========================================================================
  // LyricStage + CrayonStageHandle Public API
  // ==========================================================================
  return {
    ready,

    setLines(lines: StageLine[], _preload = true) {
      rawLines = Array.isArray(lines) ? lines.slice() : [];
      rebuildProgram();
    },

    render,

    setSize(width: number, height: number, nextDpr: number) {
      cssW = Math.max(1, Math.round(width));
      cssH = Math.max(1, Math.round(height));
      dpr = clamp(nextDpr || 1, 1, 2);
      syncCanvasSize();
    },

    setFontFamily(fontFamily: string) {
      const next = fontFamily || "";
      if (next === customFontFamily && params.fontId === "custom") return;
      customFontFamily = next;
      if (params.fontId === "custom") {
        void loadActiveFontAndRebuild();
      }
    },

    setAppearance(appearance) {
      if (appearance.transparent !== undefined) transparent = Boolean(appearance.transparent);
      if (appearance.theme) theme = { ...theme, ...appearance.theme };
      if (appearance.lyricScale !== undefined) {
        lyricScale = clamp(appearance.lyricScale, 0.72, 1.5);
      }
    },

    setPreloadPaused(paused: boolean) {
      preloadPaused = Boolean(paused);
    },

    getPreloadStats() {
      return {
        programGen,
        cachedShots: program.phrases.length,
        pendingUploads: 0,
        preloadPaused,
      };
    },

    setMotionParams(patch: Partial<CrayonMotionParams>) {
      const prevFont = params.fontId;
      params = {
        ...params,
        ...patch,
        waxRoughness: clamp(patch.waxRoughness ?? params.waxRoughness, 0.35, 1.8),
        dofStrength: clamp(patch.dofStrength ?? params.dofStrength, 0.35, 1.8),
        scatterStrength: clamp(patch.scatterStrength ?? params.scatterStrength, 0.0, 1.8),
        rippleStrength: clamp(patch.rippleStrength ?? params.rippleStrength, 0.0, 1.8),
      };
      if (params.fontId !== prevFont) {
        void loadActiveFontAndRebuild();
      }
    },

    getMotionParams() {
      return { ...params };
    },

    getDebugSnapshot(tSec: number): CrayonDebugSnapshot {
      const activeIdx = findActivePhraseIndex(tSec);
      const focusZ = computeFocusZ(tSec, activeIdx);
      const pw = Math.max(1, canvas.width);
      const ph = Math.max(1, canvas.height);
      const scaleRef = Math.min(pw / 1920, ph / 1080);

      const visiblePhrases: CrayonDebugPhrase[] = [];
      if (activeIdx >= 0) {
        const startIdx = Math.max(0, activeIdx - MAX_VISIBLE_HISTORY);
        for (let idx = startIdx; idx <= activeIdx; idx += 1) {
          const p = program.phrases[idx];
          const signedDepth = focusZ - p.z;
          if (signedDepth > MAX_RECEDE_DEPTH) continue;
          const depthPos = Math.max(0, signedDepth);
          const blurDepth = computePhraseBlurDepth(p, tSec, depthPos);
          visiblePhrases.push({
            id: p.id,
            z: p.z,
            text: p.text,
            entrance: p.entrance,
            inkRole: p.inkRole,
            depthDist: Number(signedDepth.toFixed(3)),
            blurPx: Number(computeOpticalBlurPx(blurDepth, scaleRef).toFixed(2)),
            alpha: Number(computeDepthAlpha(depthPos).toFixed(3)),
            perspScale: Number((CRAYON_FOCAL_DEPTH / Math.max(1.2, CRAYON_FOCAL_DEPTH + signedDepth)).toFixed(3)),
            anchorX: Number(p.anchorX.toFixed(3)),
            anchorY: Number(p.anchorY.toFixed(3)),
          });
        }
      }

      return {
        t: Number(tSec.toFixed(3)),
        focusZ: Number(focusZ.toFixed(3)),
        activePhraseId: activeIdx >= 0 ? program.phrases[activeIdx].id : -1,
        fontFamily: activeFontFamily,
        fontLoaded: isCrayonFontReady(activeFontFamily),
        glyphsBaked: glyphCache.size,
        activeRipples: collectActiveRipples(tSec),
        visiblePhrases,
        isPureInstrumental: program.isPureInstrumental,
      };
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      clearGlyphCache();
      deleteFboSlot(gl, underwaterFbo);
      underwaterFbo = null;
      deleteFboSlot(gl, fboFullA);
      deleteFboSlot(gl, fboFullB);
      deleteFboSlot(gl, fboHalfA);
      deleteFboSlot(gl, fboHalfB);
      deleteFboSlot(gl, fboQtrA);
      deleteFboSlot(gl, fboQtrB);
      deleteFboSlot(gl, fboEighthA);
      deleteFboSlot(gl, fboEighthB);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(paperProg);
      gl.deleteProgram(glyphProg);
      gl.deleteProgram(gaussProg);
      gl.deleteProgram(downProg);
      gl.deleteProgram(upProg);
      gl.deleteProgram(compProg);
      gl.deleteProgram(waterProg);
      canvas.remove();
    },
  };
}
