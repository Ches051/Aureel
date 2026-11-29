export interface StageWord {
  text: string;
  startTime: number;
  endTime: number;
}

export interface StageLine {
  startTime: number;
  endTime: number;
  fullText: string;
  trans?: string;
  untimed?: boolean;
  words?: StageWord[];
  /** True ONLY when line carries authentic millisecond word/syllable timestamps (YRC / TTML / KLYRIC). */
  isWordSynced?: boolean;
}

export interface StageTheme {
  ink: string;
  accent: string;
  dim: string;
  /** Optional custom giant architectural backdrop watermark color (falls back to accent/ink blend). */
  watermark?: string;
  /** Optional custom geometric motif & orbital graphic color (falls back to accent). */
  motif?: string;
  /** True when rendering over a bright/light surface (e.g. Warm Sand + Transparent Cassette). */
  lightSurface?: boolean;
}

export interface StageSafeRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface StageOptions {
  width: number;
  height: number;
  dpr: number;
  theme: StageTheme;
  fontFamily: string;
  transparent: boolean;
  /** User-customizable lyric motion scale multiplier (0.75..1.50, default 1.00). */
  lyricScale?: number;
  safe?: StageSafeRect;
  debug?: boolean;
}

export interface StageAudioFrame {
  level: number;
  pulse: number;
  /** Optional real-time vocal-band (300Hz–3.4kHz) energy 0..1 for dynamic vocal sustain holds. */
  vocal?: number;
  /** Optional monotonically increasing beat onset counter for optical ripple spawning. */
  onsets?: number;
}

export interface LyricStage {
  /** Replace all lyric lines. Next render(t) immediately reflects the new song. Pass preload=false when hidden. */
  setLines(lines: StageLine[], preload?: boolean): void;
  /** Pure deterministic render at absolute playback time t (seconds). */
  render(t: number, audio?: StageAudioFrame): void;
  /** Resize backing store and layout immediately to new CSS size and DPR. */
  setSize(width: number, height: number, dpr: number): void;
  /** Hot-switch typography font family and clear cached glyph textures. */
  setFontFamily(fontFamily: string): void;
  /** Hot-switch transparent/backdrop mode, theme palette (with optional smooth GPU color transition), and lyric scale in-place without recreating WebGL. */
  setAppearance(appearance: { transparent?: boolean; theme?: StageTheme; lyricScale?: number; liveScalePreview?: boolean; themeTransitionMs?: number }): void;
  /** Pause or resume background look-ahead shot & GPU texture preloading while overlay is hidden. */
  setPreloadPaused?(paused: boolean): void;
  /** Diagnostic telemetry for preload & shot cache state. */
  getPreloadStats?(): { programGen: number; cachedShots: number; pendingUploads: number; preloadPaused: boolean };
  /** Release all GPU textures, WebGL context, offscreen canvases, and DOM nodes. */
  dispose(): void;
  /** Resolves once the WebGL renderer and fonts have initialized. */
  readonly ready: Promise<void>;
}

export interface LyricStageStyleMeta {
  readonly id: string;
  readonly name: string;
  readonly enName: string;
  readonly description: string;
}

export const LYRIC_STAGE_STYLE: LyricStageStyleMeta;

export function createLyricStage(host: HTMLElement, opts: StageOptions): LyricStage;
