import type { LyricStage, LyricStageStyleMeta } from "../lyric-stage.js";

export const CRAYON_STYLE_META: LyricStageStyleMeta = {
  id: "crayon",
  name: "蜡笔景深",
  enName: "Crayon Depth",
  description: "纯 2D 手写蜡笔 · 短词笔画落笔 · 长句逐字上浮 · 严格单调 Z 轴光学虚化",
};

export type CrayonFontId = "chillzhuo" | "jason3" | "jason4" | "custom";
export type CrayonPaletteMode = "cobalt-crimson" | "cover" | "custom" | "dark-chalk";
export type CrayonEntranceKind = "stroke" | "rise";
export type CrayonInkRole = "primary" | "accent";

export interface CrayonMotionParams {
  fontId: CrayonFontId;
  paletteMode: CrayonPaletteMode;
  /** AE Roughen Edges crayon tooth intensity (0.4..1.8, default 1.0). */
  waxRoughness: number;
  /** Optical lens blur intensity for receding Z layers (0.4..1.8, default 1.0). */
  dofStrength: number;
  /** Underwater per-glyph scatter intensity as phrases sink (0..1.8, default 1.0). */
  scatterStrength: number;
  /** Water-surface droplet ripple & optical refraction intensity (0..1.8, default 1.0). */
  rippleStrength: number;
  /** Subtle 10fps hand-drawn edge micro-boil (<=0.35px, never shakes letter body). */
  celBoil: boolean;
}

export const DEFAULT_CRAYON_PARAMS: CrayonMotionParams = {
  fontId: "chillzhuo",
  paletteMode: "cobalt-crimson",
  waxRoughness: 1.0,
  dofStrength: 1.0,
  scatterStrength: 1.0,
  rippleStrength: 1.0,
  celBoil: true,
};

export interface CrayonFontSpec {
  readonly id: Exclude<CrayonFontId, "custom">;
  readonly label: string;
  readonly family: string;
  readonly url: string;
  readonly weightScale: number;
}

export const CRAYON_FONTS: readonly CrayonFontSpec[] = [
  {
    id: "chillzhuo",
    label: "寒蝉手拙体",
    family: "AureelChillZhuo",
    url: "/fonts/crayon/ChillZhuo.woff2",
    weightScale: 1.0,
  },
  {
    id: "jason3",
    label: "清松手写 3 号",
    family: "AureelJason3",
    url: "/fonts/crayon/JasonHandwriting3.woff2",
    weightScale: 0.96,
  },
  {
    id: "jason4",
    label: "清松手写 4 号",
    family: "AureelJason4",
    url: "/fonts/crayon/JasonHandwriting4.woff2",
    weightScale: 0.98,
  },
] as const;

export function getCrayonFontSpec(id: CrayonFontId): CrayonFontSpec {
  return CRAYON_FONTS.find((f) => f.id === id) ?? CRAYON_FONTS[0];
}

export interface CrayonGlyphUnit {
  char: string;
  startTime: number;
  endTime: number;
  /** Phrase-local X offset in reference 1080p logical px (centered around 0). */
  localX: number;
  /** Phrase-local Y baseline jitter in reference 1080p logical px. */
  localY: number;
  /** Glyph visual height in reference 1080p logical px. */
  fontPx: number;
  /** Advance width in reference 1080p logical px. */
  advancePx: number;
  /** Gentle human handwriting tilt in radians (~±2.2°). */
  rotRad: number;
  /** Deterministic underwater scatter target X (ref 1080p px at full viscous settle). */
  scatterX: number;
  /** Deterministic underwater scatter target Y (ref 1080p px at full viscous settle). */
  scatterY: number;
  /** Perpendicular hydrodynamic arc curvature (-1..+1) so glyphs glide along curved eddies. */
  scatterCurve: number;
  /** Organic per-glyph release stagger delay after phrase end (sec, 0..0.34). */
  releaseDelay: number;
  /** Individual buoyancy depth scale drift (-0.14..+0.10) breaking flat-plane feel. */
  depthBias: number;
  /** Slow underwater buoyancy rotation (radians). */
  scatterSpin: number;
  /** Individual fluid drag rate factor (0.76..1.24). */
  scatterSpeed: number;
  /** Gentle underwater current sway phase & frequency (rad/s). */
  swayPhase: number;
  swayFreq: number;
  isSpace: boolean;
  seed: number;
}

export interface CrayonPhrase {
  id: number;
  /** Strictly unique monotonically increasing depth coordinate: z = id * 1.0. */
  z: number;
  text: string;
  startTime: number;
  endTime: number;
  /** Time when entrance animation is 100% settled. */
  settledAt: number;
  entrance: CrayonEntranceKind;
  inkRole: CrayonInkRole;
  /** Normalized viewport anchor (0..1), collision-avoided against previous phrases. */
  anchorX: number;
  anchorY: number;
  /** Measured bounding box at reference 1080p viewport. */
  widthPx: number;
  heightPx: number;
  glyphs: CrayonGlyphUnit[];
  seed: number;
}

export interface CrayonCameraKnot {
  t: number;
  z: number;
  /** C1 monotone Hermite tangent dz/dt (strictly >= 0, zero overshoot!). */
  slope: number;
}

export interface CrayonRippleEvent {
  spawnTime: number;
  /** Normalized water surface origin X (0..1). */
  cx: number;
  /** Normalized water surface origin Y (0..1). */
  cy: number;
  /** Wavefront speed (screen heights / sec). */
  speed: number;
  /** Total visible ripple lifetime (sec). */
  life: number;
  /** Relative droplet strength (0.65..1.15). */
  strength: number;
}

export interface CrayonProgram {
  phrases: CrayonPhrase[];
  cameraKnots: CrayonCameraKnot[];
  ripples: CrayonRippleEvent[];
  totalDuration: number;
  songSeed: number;
  isPureInstrumental: boolean;
}

export interface CrayonDebugPhrase {
  id: number;
  z: number;
  text: string;
  entrance: CrayonEntranceKind;
  inkRole: CrayonInkRole;
  depthDist: number;
  blurPx: number;
  alpha: number;
  perspScale: number;
  anchorX: number;
  anchorY: number;
}

export interface CrayonDebugSnapshot {
  t: number;
  focusZ: number;
  activePhraseId: number;
  fontFamily: string;
  fontLoaded: boolean;
  glyphsBaked: number;
  activeRipples: number;
  visiblePhrases: CrayonDebugPhrase[];
  isPureInstrumental: boolean;
}

export interface CrayonStageHandle extends LyricStage {
  setMotionParams(patch: Partial<CrayonMotionParams>): void;
  getMotionParams(): CrayonMotionParams;
  getDebugSnapshot(t: number): CrayonDebugSnapshot;
}
