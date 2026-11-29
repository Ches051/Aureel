import type { StageLine } from "../lyric-stage.js";

export type AscensionFormId = "sanctum" | "colonnade" | "cloister" | "relics" | "helix";
export type AscensionFormSetting = "auto" | AscensionFormId;

/** 6 non-rigid hand-carved ancient inscription foreground compositions (ZERO essay lines!). */
export type InvocationLayoutId = "scatter" | "pillar" | "scurve" | "seal" | "split" | "orbit";

export interface AscensionMotionParams {
  /** Stairway form selection: 'auto' (restrained grand acts) or locked form. */
  form: AscensionFormSetting;
  /** Sacred light intensity (moonlight god rays, astrolabe, ascending motes): 0.2..1.4 */
  sacredLight: number;
  /** Monumental defocused background glyph opacity multiplier: 0..1.5 */
  backdropGlyphs: number;
  /** Veiled softness on woven stairway inscriptions: 0.15..0.90 */
  veilSoftness: number;
}

export const DEFAULT_ASCENSION_PARAMS: AscensionMotionParams = {
  form: "auto",
  sacredLight: 0.92,
  backdropGlyphs: 1.0,
  veilSoftness: 0.52,
};

/**
 * Single atomic letter / CJK character that rises out of sand in the crooked foreground
 * inscription, then peels off at its word's exact timestamp and arcs into the dreamy
 * star-sand particle stairway to physically weave and illuminate it!
 */
export interface CompiledGlyphAtom {
  atomIndex: number;
  lineIndex: number;
  charIndexInLine: number;
  char: string;
  isCjk: boolean;
  /** Authentic word/syllable start time (when this char illuminates). */
  singStart: number;
  /** When this char peels off from the foreground inscription to fly into the particle stairway. */
  releaseTime: number;
  /** Velvety curved flight duration (seconds). */
  flightDur: number;
  /** Exact timestamp when this char locks into its particle step slot. */
  landTime: number;
  /** Target logical step index on the stairway (0, 1, 2, ...). */
  stepIndex: number;
  /** Normalized horizontal slot along the step cloud (0.06..0.94). */
  slotU: number;
  /** Normalized vertical weave offset inside the step cloud (-0.36..+0.36). */
  weaveV: number;
  /** Hand-carved organic size multiplier inside the step (0.76..1.38). */
  scaleJitter: number;
  /** Hand-carved crooked angle inside the step (radians, ±12 deg). */
  rotJitter: number;
  /** Interlacing depth layer (0 = deep veiled echo, 1 = mid weave, 2 = luminous crest). */
  layer: 0 | 1 | 2;
  /** Deterministic random 0..1. */
  seed: number;
}

export interface CompiledAscensionLine {
  index: number;
  raw: StageLine;
  text: string;
  trans: string;
  startTime: number;
  endTime: number;
  visualWidth: number;
  isCjk: boolean;
  layout: InvocationLayoutId;
  side: -1 | 0 | 1;
  heroToken: string;
  secondaryToken: string;
  parts: [string, string];
  atoms: CompiledGlyphAtom[];
  climbAtStart: number;
  climbAtEnd: number;
  roman: string;
  seed: number;
}

export interface CompiledGrandAct {
  actIndex: number;
  form: AscensionFormId;
  morphStartTime: number;
  morphDuration: number;
  startLineIndex: number;
}

export interface CompiledAscensionProgram {
  songSeed: number;
  lines: CompiledAscensionLine[];
  allAtoms: CompiledGlyphAtom[];
  acts: CompiledGrandAct[];
  totalSteps: number;
  stepAtoms: Map<number, CompiledGlyphAtom[]>;
  duration: number;
}

/** Pure 2D painterly architectural silhouette of a single star-sand particle step. */
export interface StepRect2D {
  cx: number;
  y: number;
  width: number;
  height: number;
  angle: number;
  scale: number;
  alpha: number;
  zOrder: number;
  silkThread: number;
}

/** Single sand grain shedding off an uncovering brushstroke flank as the rune rises from sand! */
export interface SandShedGrain {
  x: number;
  y: number;
  nx: number;
  ny: number;
  /** Exact emergence progress (0..1) when this stroke flank breaks through the sand! */
  emergeP: number;
  /** Reading phase along the inscription (0..1). */
  phase: number;
  size: number;
  driftVx: number;
  driftVy: number;
  gravity: number;
  rand: number;
}

/** Exact hand-carved crooked placement of one character inside the foreground inscription canvas. */
export interface PlacedHeroChar {
  charIndex: number;
  atomIndex: number;
  char: string;
  cx: number;
  cy: number;
  fontSize: number;
  weight: number;
  rot: number;
  scaleX: number;
  scaleY: number;
  phase: number;
  isKeyGlyph: boolean;
  /** Bounding box inside the hero canvas for per-character peel-off masking! */
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}
