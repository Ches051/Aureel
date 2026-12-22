// ============================================================================
// Studio Preferences — 3-Layer Update-Safe Persistence Vault
// Layer 1: Versioned Schema deep-merge (adds new fields without wiping user prefs)
// Layer 2: Synchronous localStorage cache (0ms first-frame paint, zero flicker)
// Layer 3: Desktop %APPDATA%\Aureel\studio-prefs.json atomic disk vault
//          (survives overwrite installs, updates, port changes & cache clears)
// ============================================================================

export type ImmersiveFontId = "playfair" | "syne" | "cinzel" | "montserrat" | "oswald" | "misans";
export type CrayonStudioFontId = "chillzhuo" | "jason3" | "jason4" | ImmersiveFontId;
export type CrayonColorPresetId = "cobalt-crimson" | "cover" | "cinnabar" | "cyber" | "custom";
export type ImmersiveBgMode = "optical" | "stage" | "matrix" | "detail" | "floating";
export type OpticalPaletteId = "apo" | "cover" | "obsidian" | "cyanotype" | "daylight";
export type LyricMotionStyleId = "cinetype" | "crayon";

export interface CrayonStudioPrefs {
  fontId: CrayonStudioFontId;
  palettePreset: CrayonColorPresetId;
  ink?: string;
  accent?: string;
  waxRoughness: number;
  dofStrength: number;
  scatterStrength: number;
  rippleStrength: number;
}

export const DEFAULT_CRAYON_STUDIO_PREFS: CrayonStudioPrefs = {
  fontId: "chillzhuo",
  palettePreset: "cobalt-crimson",
  waxRoughness: 1.0,
  dofStrength: 1.0,
  scatterStrength: 1.0,
  rippleStrength: 1.0,
};

const VALID_CRAYON_FONTS = new Set<string>([
  "chillzhuo",
  "jason3",
  "jason4",
  "playfair",
  "syne",
  "cinzel",
  "montserrat",
  "oswald",
  "misans",
]);
const VALID_CRAYON_PRESETS = new Set<string>(["cobalt-crimson", "cover", "cinnabar", "cyber", "custom"]);

export interface OpticalMaterialPrefs {
  paletteId: OpticalPaletteId;
  surfaceShape: 0 | 1 | 2;
  contourStrength: number;
  contourDensity: number;
  filmThickness: number;
  refractiveIndex: number;
  iridescence: number;
  facetSize: number;
  facetSparkle: number;
  beatUndulation: number;
  beatRipple: number;
  lightSpeed: number;
  lightExposure: number;
  audioFlowBoost: number;
  [extraKey: string]: unknown;
}

export interface LyricColorOverrides {
  ink?: string;
  accent?: string;
  dim?: string;
  watermark?: string;
  motif?: string;
}

export interface FloatingStagePrefs {
  dimAlpha: number;
  vignette: number;
  barAlpha: number;
  textAlpha: number;
}

export const DEFAULT_FLOATING_PREFS: FloatingStagePrefs = {
  dimAlpha: 0,
  vignette: 0,
  barAlpha: 1,
  textAlpha: 1,
};

export interface StudioPrefsV1 {
  schemaVersion: number;
  updatedAt: number;
  bgMode: ImmersiveBgMode;
  fontId: ImmersiveFontId;
  motionStyleId: LyricMotionStyleId | string;
  lyricScale: number;
  autoContrast: boolean;
  lyricColors: LyricColorOverrides;
  optical: OpticalMaterialPrefs;
  floating?: FloatingStagePrefs;
  motionParams: Record<string, Record<string, unknown>>;
  [extraKey: string]: unknown;
}

export const DEFAULT_OPTICAL_PREFS: OpticalMaterialPrefs = {
  paletteId: "apo",
  surfaceShape: 0,
  contourStrength: 0.30,
  contourDensity: 18,
  filmThickness: 520,
  refractiveIndex: 1.52,
  iridescence: 0.24,
  facetSize: 4.4,
  facetSparkle: 0.42,
  beatUndulation: 0.50,
  beatRipple: 0.40,
  lightSpeed: 0.25,
  lightExposure: 0.86,
  audioFlowBoost: 0.00,
};

export const STUDIO_PREFS_SCHEMA_VERSION = 2;
const LS_STUDIO_PREFS = "aureel_studio_prefs_v1";
const LEGACY_LS_BG = "walnut_imm_bg_mode_v2";
const LEGACY_LS_FONT = "walnut_imm_font_v1";

const VALID_BG_MODES = new Set<string>(["optical", "stage", "matrix", "detail", "floating"]);
const VALID_FONTS = new Set<string>(["playfair", "syne", "cinzel", "montserrat", "oswald", "misans"]);
const VALID_PALETTES = new Set<string>(["apo", "cover", "obsidian", "cyanotype", "daylight"]);

export function createDefaultStudioPrefs(): StudioPrefsV1 {
  return {
    schemaVersion: STUDIO_PREFS_SCHEMA_VERSION,
    updatedAt: 0,
    bgMode: "optical",
    fontId: "playfair",
    motionStyleId: "cinetype",
    lyricScale: 1.0,
    autoContrast: true,
    lyricColors: {},
    optical: { ...DEFAULT_OPTICAL_PREFS },
    motionParams: {},
  };
}

function sanitizeHexColor(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const s = v.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(s)) return s.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`.toLowerCase();
  }
  return undefined;
}

function sanitizeLyricColors(raw: unknown): LyricColorOverrides {
  if (!isPlainRecord(raw)) return {};
  const out: LyricColorOverrides = {};
  for (const k of ["ink", "accent", "dim", "watermark", "motif"] as const) {
    const clean = sanitizeHexColor(raw[k]);
    if (clean) out[k] = clean;
  }
  return out;
}

function clampNum(v: unknown, fallback: number, min: number, max: number): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

export function resolveFloatingStagePrefs(prefs: StudioPrefsV1): FloatingStagePrefs {
  const raw: Record<string, unknown> = isPlainRecord(prefs.floating) ? prefs.floating : {};
  return {
    dimAlpha: Math.round(clampNum(raw.dimAlpha, DEFAULT_FLOATING_PREFS.dimAlpha, 0, 0.9) * 100) / 100,
    vignette: Math.round(clampNum(raw.vignette, DEFAULT_FLOATING_PREFS.vignette, 0, 1) * 100) / 100,
    barAlpha: Math.round(clampNum(raw.barAlpha, DEFAULT_FLOATING_PREFS.barAlpha, 0, 1) * 100) / 100,
    textAlpha: Math.round(clampNum(raw.textAlpha, DEFAULT_FLOATING_PREFS.textAlpha, 0.35, 1) * 100) / 100,
  };
}

export function resolveCrayonStudioPrefs(prefs: StudioPrefsV1): CrayonStudioPrefs {
  const raw = isPlainRecord(prefs.motionParams?.crayon) ? prefs.motionParams.crayon : {};
  const ink = sanitizeHexColor(raw.ink);
  const accent = sanitizeHexColor(raw.accent);
  const presetRaw = typeof raw.palettePreset === "string" && VALID_CRAYON_PRESETS.has(raw.palettePreset)
    ? (raw.palettePreset as CrayonColorPresetId)
    : DEFAULT_CRAYON_STUDIO_PREFS.palettePreset;
  return {
    fontId:
      typeof raw.fontId === "string" && VALID_CRAYON_FONTS.has(raw.fontId)
        ? (raw.fontId as CrayonStudioFontId)
        : DEFAULT_CRAYON_STUDIO_PREFS.fontId,
    palettePreset: presetRaw,
    ...(ink ? { ink } : {}),
    ...(accent ? { accent } : {}),
    waxRoughness: Math.round(clampNum(raw.waxRoughness, DEFAULT_CRAYON_STUDIO_PREFS.waxRoughness, 0.35, 1.8) * 100) / 100,
    dofStrength: Math.round(clampNum(raw.dofStrength, DEFAULT_CRAYON_STUDIO_PREFS.dofStrength, 0.35, 1.8) * 100) / 100,
    scatterStrength: Math.round(clampNum(raw.scatterStrength, DEFAULT_CRAYON_STUDIO_PREFS.scatterStrength, 0, 1.8) * 100) / 100,
    rippleStrength: Math.round(clampNum(raw.rippleStrength, DEFAULT_CRAYON_STUDIO_PREFS.rippleStrength, 0, 1.8) * 100) / 100,
  };
}

/**
 * Forward & backward compatible deep merge:
 * - Preserves all user-customized keys AND any unknown future extension keys
 * - Fills only newly added schema defaults
 * - Sanitizes out-of-range numeric values cleanly
 */
export function mergeStudioPrefs(raw: unknown): StudioPrefsV1 {
  const base = createDefaultStudioPrefs();
  if (!isPlainRecord(raw)) return base;

  const rawVer =
    typeof raw.schemaVersion === "number" && Number.isFinite(raw.schemaVersion) ? raw.schemaVersion : 1;

  const merged: StudioPrefsV1 = {
    ...base,
    ...raw,
    schemaVersion: Math.max(STUDIO_PREFS_SCHEMA_VERSION, rawVer),
    updatedAt: typeof raw.updatedAt === "number" && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0,
    bgMode: typeof raw.bgMode === "string" && VALID_BG_MODES.has(raw.bgMode) ? (raw.bgMode as ImmersiveBgMode) : base.bgMode,
    fontId: typeof raw.fontId === "string" && VALID_FONTS.has(raw.fontId) ? (raw.fontId as ImmersiveFontId) : base.fontId,
    motionStyleId: typeof raw.motionStyleId === "string" && raw.motionStyleId.trim() ? raw.motionStyleId.trim() : base.motionStyleId,
    lyricScale: Math.round(clampNum(raw.lyricScale, base.lyricScale, 0.75, 1.50) * 100) / 100,
    autoContrast: typeof raw.autoContrast === "boolean" ? raw.autoContrast : base.autoContrast,
    lyricColors: sanitizeLyricColors(raw.lyricColors),
    optical: { ...DEFAULT_OPTICAL_PREFS },
    motionParams: isPlainRecord(raw.motionParams)
      ? { ...(raw.motionParams as Record<string, Record<string, unknown>>) }
      : {},
  };

  if (isPlainRecord(raw.optical)) {
    const o = raw.optical;
    const rawShape = Math.round(clampNum(o.surfaceShape, DEFAULT_OPTICAL_PREFS.surfaceShape, 0, 2));
    // Gentle v1 -> v2 default migration: upgrade untouched v1 factory defaults to the calibrated v2 defaults
    const migrateV1 = rawVer < 2;
    const rawFacetSize = clampNum(o.facetSize, DEFAULT_OPTICAL_PREFS.facetSize, 2.2, 7.5);
    const rawFacetSparkle = clampNum(o.facetSparkle, DEFAULT_OPTICAL_PREFS.facetSparkle, 0, 1.4);
    const rawBeatUndul = clampNum(o.beatUndulation, DEFAULT_OPTICAL_PREFS.beatUndulation, 0, 1.6);
    const rawLightSpeed = clampNum(o.lightSpeed, DEFAULT_OPTICAL_PREFS.lightSpeed, 0, 2);
    merged.optical = {
      ...o,
      paletteId: typeof o.paletteId === "string" && VALID_PALETTES.has(o.paletteId)
        ? (o.paletteId as OpticalPaletteId)
        : DEFAULT_OPTICAL_PREFS.paletteId,
      surfaceShape: (rawShape === 1 ? 1 : rawShape === 2 ? 2 : 0) as 0 | 1 | 2,
      contourStrength: clampNum(o.contourStrength, DEFAULT_OPTICAL_PREFS.contourStrength, 0, 1.4),
      contourDensity: Math.round(clampNum(o.contourDensity, DEFAULT_OPTICAL_PREFS.contourDensity, 8, 36)),
      filmThickness: Math.round(clampNum(o.filmThickness, DEFAULT_OPTICAL_PREFS.filmThickness, 280, 740)),
      refractiveIndex: clampNum(o.refractiveIndex, DEFAULT_OPTICAL_PREFS.refractiveIndex, 1.32, 1.78),
      iridescence: clampNum(o.iridescence, DEFAULT_OPTICAL_PREFS.iridescence, 0, 1),
      facetSize: migrateV1 && Math.abs(rawFacetSize - 3.5) < 0.01 ? DEFAULT_OPTICAL_PREFS.facetSize : rawFacetSize,
      facetSparkle: migrateV1 && Math.abs(rawFacetSparkle - 0.28) < 0.005 ? DEFAULT_OPTICAL_PREFS.facetSparkle : rawFacetSparkle,
      beatUndulation: migrateV1 && Math.abs(rawBeatUndul - 0.90) < 0.005 ? DEFAULT_OPTICAL_PREFS.beatUndulation : rawBeatUndul,
      beatRipple: clampNum(o.beatRipple, DEFAULT_OPTICAL_PREFS.beatRipple, 0, 1.5),
      lightSpeed: migrateV1 && Math.abs(rawLightSpeed - 0.60) < 0.005 ? DEFAULT_OPTICAL_PREFS.lightSpeed : rawLightSpeed,
      lightExposure: clampNum(o.lightExposure, DEFAULT_OPTICAL_PREFS.lightExposure, 0.4, 1.7),
      audioFlowBoost: clampNum(o.audioFlowBoost, DEFAULT_OPTICAL_PREFS.audioFlowBoost, 0, 1.5),
    };
  }

  if (isPlainRecord(raw.floating)) {
    merged.floating = resolveFloatingStagePrefs({
      ...merged,
      floating: raw.floating as unknown as FloatingStagePrefs,
    });
  }

  return merged;
}

/** Synchronous Layer-2 read (+ one-time lossless migration from legacy keys). */
export function loadStudioPrefsSync(): StudioPrefsV1 {
  try {
    const raw = localStorage.getItem(LS_STUDIO_PREFS);
    if (raw) {
      return mergeStudioPrefs(JSON.parse(raw));
    }
    // First-time upgrade from legacy keys: preserve explicit font & non-default bgMode
    const base = createDefaultStudioPrefs();
    const legacyFont = localStorage.getItem(LEGACY_LS_FONT);
    if (legacyFont && VALID_FONTS.has(legacyFont)) {
      base.fontId = legacyFont as ImmersiveFontId;
    }
    const legacyBg = localStorage.getItem(LEGACY_LS_BG);
    // Keep new flagship 'optical' as default unless user explicitly used matrix/detail/floating
    if (legacyBg === "matrix" || legacyBg === "detail" || legacyBg === "floating") {
      base.bgMode = legacyBg;
    }
    return base;
  } catch {
    return createDefaultStudioPrefs();
  }
}

interface DesktopPrefsBridge {
  loadStudioPrefs?: () => Promise<unknown>;
  saveStudioPrefs?: (data: unknown) => Promise<boolean> | void;
}

function getDesktopPrefsBridge(): DesktopPrefsBridge | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { __WALNUT_WINDOW__?: DesktopPrefsBridge };
  return w.__WALNUT_WINDOW__ ?? null;
}

let lsTimer: number | undefined;
let diskTimer: number | undefined;
let pendingDiskPayload: StudioPrefsV1 | null = null;

function writeLocalStorageNow(prefs: StudioPrefsV1) {
  try {
    localStorage.setItem(LS_STUDIO_PREFS, JSON.stringify(prefs));
    // Mirror legacy keys cleanly so any external reader stays in sync
    localStorage.setItem(LEGACY_LS_BG, prefs.bgMode);
    localStorage.setItem(LEGACY_LS_FONT, prefs.fontId);
  } catch {
    /* ignore storage quota errors */
  }
}

async function writeDesktopDiskVault(prefs: StudioPrefsV1): Promise<void> {
  const bridge = getDesktopPrefsBridge();
  if (bridge?.saveStudioPrefs) {
    try {
      await bridge.saveStudioPrefs(prefs);
      return;
    } catch {
      /* fall through to same-origin endpoint if desktop server handles it */
    }
  }
  if (!bridge) return;
  try {
    await fetch("/__desktop-prefs/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(prefs),
    });
  } catch {
    /* ignore in pure web preview */
  }
}

/** Save updated studio preferences (debounced during rapid slider drag, immediate on commit). */
export function persistStudioPrefs(prefs: StudioPrefsV1, immediate = false): void {
  prefs.updatedAt = Date.now();
  const snapshot: StudioPrefsV1 = {
    ...prefs,
    lyricColors: { ...prefs.lyricColors },
    optical: { ...prefs.optical },
    ...(prefs.floating ? { floating: { ...prefs.floating } } : {}),
    motionParams: { ...prefs.motionParams },
  };
  pendingDiskPayload = snapshot;

  if (lsTimer !== undefined) {
    window.clearTimeout(lsTimer);
    lsTimer = undefined;
  }
  if (immediate) {
    writeLocalStorageNow(snapshot);
  } else {
    lsTimer = window.setTimeout(() => {
      lsTimer = undefined;
      if (pendingDiskPayload) writeLocalStorageNow(pendingDiskPayload);
    }, 160);
  }

  if (diskTimer !== undefined) {
    window.clearTimeout(diskTimer);
    diskTimer = undefined;
  }
  const diskDelay = immediate ? 40 : 260;
  diskTimer = window.setTimeout(() => {
    diskTimer = undefined;
    const payload = pendingDiskPayload;
    if (payload) void writeDesktopDiskVault(payload);
  }, diskDelay);
}

/**
 * Layer-3 hydration on app boot:
 * If desktop %APPDATA%\Aureel\studio-prefs.json has a newer or missing-in-LS backup
 * (e.g. after app update, reinstall, or local port change), restore seamlessly!
 */
export async function hydrateStudioPrefsFromDisk(
  current: StudioPrefsV1,
  onHydrated: (next: StudioPrefsV1) => void,
): Promise<void> {
  const bridge = getDesktopPrefsBridge();
  if (!bridge) return;

  let diskRaw: unknown = null;
  try {
    if (bridge.loadStudioPrefs) {
      diskRaw = await bridge.loadStudioPrefs();
    } else {
      const res = await fetch("/__desktop-prefs/load", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as { ok?: boolean; prefs?: unknown };
        diskRaw = json?.prefs ?? null;
      }
    }
  } catch {
    return;
  }

  if (!isPlainRecord(diskRaw)) {
    // Disk vault empty but localStorage already has user prefs -> back up to disk immediately!
    if (current.updatedAt > 0) {
      void writeDesktopDiskVault(current);
    }
    return;
  }

  const diskMerged = mergeStudioPrefs(diskRaw);
  let hasLs = false;
  try {
    hasLs = Boolean(localStorage.getItem(LS_STUDIO_PREFS));
  } catch {
    hasLs = false;
  }

  if (!hasLs || diskMerged.updatedAt > current.updatedAt) {
    writeLocalStorageNow(diskMerged);
    onHydrated(diskMerged);
  } else if (current.updatedAt > diskMerged.updatedAt) {
    void writeDesktopDiskVault(current);
  }
}
