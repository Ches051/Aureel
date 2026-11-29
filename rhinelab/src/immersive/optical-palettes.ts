// ============================================================================
// Optical Palettes (Physical Linear Space) + 4-Quadrant Fluid Cover Derivation
// + Vivid 5-Slot Cover-Following WCAG Lyric Color Solver
// ============================================================================

import type { StageTheme } from "./lyric-stage.js";
import type { OpticalPaletteId } from "./studio-prefs";

export type Vec3 = [number, number, number];

export interface CoverColorProfile {
  /** Primary atmosphere color of the album cover (#rrggbb). */
  dominant: string;
  /** Most vivid / iconic focal color of the album cover (#rrggbb). */
  vibrant: string;
  /** Real secondary color present on the cover (or harmonious depth shade if single-hue). */
  secondary: string;
  /** 4-quadrant real spatial cover colors: [Top-Left, Top-Right, Bottom-Left, Bottom-Right]. */
  quadrants?: [string, string, string, string];
  /** True when the album cover is black-and-white / low-chroma monochrome. */
  isMonochrome?: boolean;
}

export type CoverColorInput = string | CoverColorProfile | null | undefined;

export interface OpticalPalette {
  id: OpticalPaletteId;
  name: string;
  shortName: string;
  isLight: boolean;
  /** 1.0 for 'cover' mode (shader renders 4-quadrant fluid cover field), 0.0 for fixed gallery presets. */
  coverFidelity: number;
  swatchCss: string;
  substrate: Vec3;
  midTone: Vec3;
  keyLight: Vec3;
  rimLight: Vec3;
  accent: Vec3;
  /** 4-quadrant physical-linear cover fluid colors [TL, TR, BL, BR] for curl-advected optical glass. */
  coverQuads: [Vec3, Vec3, Vec3, Vec3];
  lyricInk: string;
  lyricAccent: string;
  lyricDim: string;
  lyricWatermark?: string;
  lyricMotif?: string;
}

export const STATIC_OPTICAL_PALETTES: Record<Exclude<OpticalPaletteId, "cover">, OpticalPalette> = {
  apo: {
    id: "apo",
    name: "暮蓝鎏金",
    shortName: "暮蓝鎏金",
    isLight: false,
    coverFidelity: 0,
    swatchCss: "linear-gradient(135deg,#080c15,#3a4c6d,#e8cba2)",
    substrate: [0.0005, 0.0008, 0.0018],
    midTone: [0.007, 0.014, 0.032],
    keyLight: [0.92, 0.80, 0.64],
    rimLight: [0.36, 0.58, 0.92],
    accent: [0.58, 0.44, 0.82],
    coverQuads: [
      [0.007, 0.014, 0.032],
      [0.02, 0.03, 0.05],
      [0.004, 0.008, 0.018],
      [0.03, 0.024, 0.016],
    ],
    lyricInk: "#f7f3ec",
    lyricAccent: "#f0cca0",
    lyricDim: "#9d978e",
  },
  obsidian: {
    id: "obsidian",
    name: "曜石黑金",
    shortName: "曜石黑金",
    isLight: false,
    coverFidelity: 0,
    swatchCss: "linear-gradient(135deg,#050506,#272930,#dfc29b)",
    substrate: [0.0004, 0.0004, 0.0006],
    midTone: [0.006, 0.0065, 0.009],
    keyLight: [0.95, 0.86, 0.74],
    rimLight: [0.46, 0.58, 0.78],
    accent: [0.82, 0.58, 0.40],
    coverQuads: [
      [0.006, 0.0065, 0.009],
      [0.014, 0.012, 0.010],
      [0.004, 0.004, 0.006],
      [0.018, 0.014, 0.010],
    ],
    lyricInk: "#faf8f5",
    lyricAccent: "#f5deb8",
    lyricDim: "#9a9690",
  },
  cyanotype: {
    id: "cyanotype",
    name: "银盐蓝晒",
    shortName: "银盐蓝晒",
    isLight: false,
    coverFidelity: 0,
    swatchCss: "linear-gradient(135deg,#040912,#1c4a6b,#a6dced)",
    substrate: [0.0003, 0.0012, 0.0028],
    midTone: [0.005, 0.022, 0.048],
    keyLight: [0.64, 0.86, 0.96],
    rimLight: [0.78, 0.66, 0.54],
    accent: [0.30, 0.74, 0.88],
    coverQuads: [
      [0.005, 0.022, 0.048],
      [0.012, 0.036, 0.068],
      [0.003, 0.014, 0.032],
      [0.016, 0.028, 0.042],
    ],
    lyricInk: "#f2f7fb",
    lyricAccent: "#f5cfa0",
    lyricDim: "#8fa4b8",
  },
  daylight: {
    id: "daylight",
    name: "石英宣纸",
    shortName: "石英宣纸",
    isLight: true,
    coverFidelity: 0,
    swatchCss: "linear-gradient(135deg,#e2e0db,#b7bcc5,#b0695c)",
    substrate: [0.68, 0.665, 0.625],
    midTone: [0.42, 0.43, 0.445],
    keyLight: [0.96, 0.94, 0.90],
    rimLight: [0.56, 0.68, 0.84],
    accent: [0.66, 0.34, 0.28],
    coverQuads: [
      [0.68, 0.665, 0.625],
      [0.62, 0.63, 0.64],
      [0.60, 0.58, 0.55],
      [0.66, 0.62, 0.59],
    ],
    lyricInk: "#14191e",
    lyricAccent: "#9e3b2e",
    lyricDim: "#59554e",
  },
};

export const OPTICAL_PALETTE_LIST: Array<{ id: OpticalPaletteId; name: string; swatchCss: string }> = [
  { id: "apo", name: "暮蓝鎏金", swatchCss: STATIC_OPTICAL_PALETTES.apo.swatchCss },
  { id: "obsidian", name: "曜石黑金", swatchCss: STATIC_OPTICAL_PALETTES.obsidian.swatchCss },
  { id: "cyanotype", name: "银盐蓝晒", swatchCss: STATIC_OPTICAL_PALETTES.cyanotype.swatchCss },
  { id: "daylight", name: "石英宣纸", swatchCss: STATIC_OPTICAL_PALETTES.daylight.swatchCss },
  { id: "cover", name: "跟随封面 · 随专辑主色自适应", swatchCss: "conic-gradient(from 135deg,#2a3b5c,#7c4d66,#d6a874,#3e6f7a,#2a3b5c)" },
];

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function parseHexRgb01(hex: string | undefined): [number, number, number] {
  if (typeof hex !== "string") return [0.76, 0.72, 0.68];
  const clean = hex.trim().replace(/^#/, "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return [0.76, 0.72, 0.68];
  return [
    parseInt(full.slice(0, 2), 16) / 255,
    parseInt(full.slice(2, 4), 16) / 255,
    parseInt(full.slice(4, 6), 16) / 255,
  ];
}

function rgb01ToHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n * 255))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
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
  return [h * 60, s, l];
}

function hslToRgb(hDeg: number, s: number, l: number): [number, number, number] {
  const h = (((hDeg % 360) + 360) % 360) / 360;
  const sc = Math.max(0, Math.min(1, s));
  const lc = Math.max(0, Math.min(1, l));
  if (sc === 0) return [lc, lc, lc];
  const q = lc < 0.5 ? lc * (1 + sc) : lc + sc - lc * sc;
  const p = 2 * lc - q;
  const hue2rgb = (t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return [hue2rgb(h + 1 / 3), hue2rgb(h), hue2rgb(h - 1 / 3)];
}

function srgbToLinear(rgb: [number, number, number]): Vec3 {
  return [Math.pow(rgb[0], 2.2), Math.pow(rgb[1], 2.2), Math.pow(rgb[2], 2.2)];
}

function hueDiffDeg(a: number, b: number): number {
  const d = Math.abs((((a - b) % 360) + 360) % 360);
  return d > 180 ? 360 - d : d;
}

function mixHueDeg(a: number, b: number, t: number): number {
  const delta = ((b - a + 540) % 360) - 180;
  return (((a + delta * t) % 360) + 360) % 360;
}

/** Perceptual chroma lift: revives muted real-world photographic covers (S=0.22..0.40) into rich gallery color without neon clipping. */
function boostPhotoChroma(s: number, power = 0.58): number {
  return Math.pow(clamp(s, 0, 1), power);
}

function relLumRgb(c: [number, number, number]): number {
  const lin = (v: number) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
}

function contrastAgainstLum(fg: [number, number, number], bgLum: number): number {
  const fgLum = relLumRgb(fg);
  return (Math.max(fgLum, bgLum) + 0.05) / (Math.min(fgLum, bgLum) + 0.05);
}

/**
 * Solve lightness L for a target hue+sat so foreground achieves >= minRatio WCAG contrast
 * against dark or light surfaces WITHOUT ever abandoning the album cover's true hue!
 */
function solveFaithfulLightness(
  hue: number,
  sat: number,
  bgLum: number,
  isLightBg: boolean,
  minRatio: number,
  preferredL: number,
  minL: number,
  maxL: number,
): [number, number, number] {
  const l = clamp(preferredL, minL, maxL);
  let rgb = hslToRgb(hue, sat, l);
  if (contrastAgainstLum(rgb, bgLum) >= minRatio) return rgb;

  if (isLightBg) {
    let lo = minL;
    let hi = l;
    for (let i = 0; i < 14; i += 1) {
      const mid = (lo + hi) * 0.5;
      const cand = hslToRgb(hue, sat, mid);
      if (contrastAgainstLum(cand, bgLum) >= minRatio) lo = mid;
      else hi = mid;
    }
    rgb = hslToRgb(hue, sat, lo);
  } else {
    let lo = l;
    let hi = maxL;
    for (let i = 0; i < 14; i += 1) {
      const mid = (lo + hi) * 0.5;
      const cand = hslToRgb(hue, sat, mid);
      if (contrastAgainstLum(cand, bgLum) >= minRatio) hi = mid;
      else lo = mid;
    }
    rgb = hslToRgb(hue, sat, hi);
  }
  return rgb;
}

export function normalizeCoverProfile(input?: CoverColorInput): CoverColorProfile {
  if (input && typeof input === "object") {
    const dom = typeof input.dominant === "string" && input.dominant.trim() ? input.dominant.trim() : "#b8b4ae";
    const vib = typeof input.vibrant === "string" && input.vibrant.trim() ? input.vibrant.trim() : dom;
    const sec = typeof input.secondary === "string" && input.secondary.trim() ? input.secondary.trim() : dom;
    const rawQ = input.quadrants;
    const quads: [string, string, string, string] =
      Array.isArray(rawQ) && rawQ.length === 4 && rawQ.every((q) => typeof q === "string" && q.trim())
        ? [rawQ[0].trim(), rawQ[1].trim(), rawQ[2].trim(), rawQ[3].trim()]
        : [dom, vib, sec, dom];
    if (typeof input.isMonochrome === "boolean") {
      return { dominant: dom, vibrant: vib, secondary: sec, quadrants: quads, isMonochrome: input.isMonochrome };
    }
    const [, s1] = rgbToHsl(...parseHexRgb01(dom));
    const [, s2] = rgbToHsl(...parseHexRgb01(vib));
    return { dominant: dom, vibrant: vib, secondary: sec, quadrants: quads, isMonochrome: Math.max(s1, s2) < 0.085 };
  }
  if (typeof input === "string" && input.trim()) {
    const clean = input.trim();
    const [r, g, b] = parseHexRgb01(clean);
    const [h, s, l] = rgbToHsl(r, g, b);
    const isMono = s < 0.085;
    const secRgb = isMono
      ? hslToRgb(h, 0.02, clamp(l * 0.82 + 0.08, 0.25, 0.72))
      : hslToRgb((h + 26) % 360, clamp(s * 0.88, 0.20, 0.84), clamp(l, 0.34, 0.68));
    const secHex = rgb01ToHex(...secRgb);
    return {
      dominant: clean,
      vibrant: clean,
      secondary: secHex,
      quadrants: [clean, secHex, clean, secHex],
      isMonochrome: isMono,
    };
  }
  return {
    dominant: "#c8c2b8",
    vibrant: "#dfd8cc",
    secondary: "#a9a39b",
    quadrants: ["#c8c2b8", "#dfd8cc", "#a9a39b", "#c8c2b8"],
    isMonochrome: true,
  };
}

/**
 * Derive an unmistakable, dramatic 4-quadrant fluid optical palette & vivid 5-slot lyric colors
 * directly from the album cover's real spatial colors in BOTH darkroom and daylight paper modes.
 */
export function deriveCoverOpticalPalette(coverInput?: CoverColorInput, lightMode = false): OpticalPalette {
  const profile = normalizeCoverProfile(coverInput);
  const domRgbRaw = parseHexRgb01(profile.dominant);
  const vibRgbRaw = parseHexRgb01(profile.vibrant);
  const secRgbRaw = parseHexRgb01(profile.secondary);
  const quadHexes = profile.quadrants ?? [profile.dominant, profile.vibrant, profile.secondary, profile.dominant];

  const [domH, domS] = rgbToHsl(...domRgbRaw);
  const [vibH, vibS] = rgbToHsl(...vibRgbRaw);
  const [secH, secS] = rgbToHsl(...secRgbRaw);
  const isMono = Boolean(profile.isMonochrome) || Math.max(domS, vibS, secS) < 0.08;
  const hasRealSecondary = !isMono && hueDiffDeg(vibH, secH) >= 32 && secS >= 0.12;

  if (isMono) {
    // True B&W / Silver-Gelatin album cover -> refined platinum / graphite fluid spatial gradients
    const quadLinear = quadHexes.map((qh) => {
      const [, , ql] = rgbToHsl(...parseHexRgb01(qh));
      if (lightMode) {
        const l = clamp(0.79 + ql * 0.13, 0.78, 0.93);
        return srgbToLinear(hslToRgb(215, 0.03, l));
      }
      const l = clamp(0.11 + ql * 0.18, 0.11, 0.30);
      return srgbToLinear(hslToRgb(215, 0.03, l));
    }) as [Vec3, Vec3, Vec3, Vec3];

    if (lightMode) {
      const subRgb: [number, number, number] = [0.905, 0.910, 0.920];
      const midRgb: [number, number, number] = [0.73, 0.742, 0.762];
      const keyRgb: [number, number, number] = [0.98, 0.985, 0.992];
      const rimRgb: [number, number, number] = [0.64, 0.67, 0.715];
      const accRgb: [number, number, number] = [0.28, 0.31, 0.37];
      return {
        id: "cover",
        name: "跟随封面",
        shortName: "跟随封面",
        isLight: true,
        coverFidelity: 1,
        swatchCss: "linear-gradient(135deg,#eef0f4,#b8bec8,#3b424d)",
        substrate: srgbToLinear(subRgb),
        midTone: srgbToLinear(midRgb),
        keyLight: srgbToLinear(keyRgb),
        rimLight: srgbToLinear(rimRgb),
        accent: srgbToLinear(accRgb),
        coverQuads: quadLinear,
        lyricInk: "#181b21",
        lyricAccent: "#38414f",
        lyricDim: "#5d6470",
        lyricWatermark: "#7a828f",
        lyricMotif: "#495362",
      };
    }
    const subRgb: [number, number, number] = [0.095, 0.098, 0.108];
    const midRgb: [number, number, number] = [0.24, 0.252, 0.275];
    const keyRgb: [number, number, number] = [0.91, 0.925, 0.95];
    const rimRgb: [number, number, number] = [0.66, 0.69, 0.74];
    const accRgb: [number, number, number] = [0.80, 0.83, 0.88];
    return {
      id: "cover",
      name: "跟随封面",
      shortName: "跟随封面",
      isLight: false,
      coverFidelity: 1,
      swatchCss: "linear-gradient(135deg,#1d2026,#6d7480,#e6eaf2)",
      substrate: srgbToLinear(subRgb),
      midTone: srgbToLinear(midRgb),
      keyLight: srgbToLinear(keyRgb),
      rimLight: srgbToLinear(rimRgb),
      accent: srgbToLinear(accRgb),
      coverQuads: quadLinear,
      lyricInk: "#f3f6fb",
      lyricAccent: "#dde4ef",
      lyricDim: "#9aa2ae",
      lyricWatermark: "#b0b8c5",
      lyricMotif: "#cad2de",
    };
  }

  // ===== CHROMATIC COVER — RICH 4-QUADRANT SPATIAL FLUID FIELD =====
  // Lift real-world photo chroma gracefully so even muted photographic covers clearly transform the screen!
  const domBoost = boostPhotoChroma(domS, 0.56);
  const vibBoost = boostPhotoChroma(vibS, 0.54);
  const secBoost = boostPhotoChroma(secS, 0.56);

  // Anchor the primary backdrop hue slightly toward vibrant when dominant is duller than vibrant
  const primaryHue = domS < vibS * 0.55 ? mixHueDeg(domH, vibH, 0.45) : domH;
  const effectiveSecH = hasRealSecondary ? secH : (vibH + 28) % 360;

  // Map each of the 4 actual cover quadrants into rich fluid optical space!
  const coverQuads = quadHexes.map((qHex, idx) => {
    const [qh, qs, ql] = rgbToHsl(...parseHexRgb01(qHex));
    const qIsChromatic = qs >= 0.085;
    const fallbackHue = idx % 2 === 0 ? primaryHue : effectiveSecH;
    const useH = qIsChromatic ? qh : fallbackHue;
    const qBoost = qIsChromatic ? boostPhotoChroma(qs, 0.56) : domBoost * 0.62;

    if (lightMode) {
      // Luminous expressive watercolor quadrants (L = 0.77..0.88, S = 0.34..0.68) -> unmistakable per-song transformation!
      const s = clamp(qBoost * 0.74, 0.32, 0.68);
      const l = clamp(0.775 + ql * 0.105, 0.77, 0.885);
      return srgbToLinear(hslToRgb(useH, s, l));
    }
    // Deep, lush darkroom velvet quadrants (L = 0.21..0.38, S = 0.48..0.86) -> dramatic Apple-Music-grade silk depth!
    const s = clamp(qBoost * 0.92, 0.46, 0.86);
    const l = clamp(0.20 + ql * 0.175 + (idx === 1 ? 0.03 : 0), 0.19, 0.385);
    return srgbToLinear(hslToRgb(useH, s, l));
  }) as [Vec3, Vec3, Vec3, Vec3];

  // Solve vivid, unmistakable 5-slot cover-following lyric theme
  const theme = resolveCoverLyricTheme(profile, lightMode, false);

  if (lightMode) {
    // Rich airy watercolor paper base (clearly tinted by cover, zero dull beige washout!)
    const subRgb = hslToRgb(primaryHue, clamp(domBoost * 0.56, 0.28, 0.52), 0.865);
    const midHue = hasRealSecondary ? mixHueDeg(primaryHue, effectiveSecH, 0.34) : primaryHue;
    const midRgb = hslToRgb(midHue, clamp(Math.max(domBoost, secBoost) * 0.68, 0.38, 0.64), 0.725);
    const keyRgb = hslToRgb(vibH, clamp(vibBoost * 0.48, 0.24, 0.46), 0.945);
    const rimRgb = hslToRgb(effectiveSecH, clamp(secBoost * 0.74, 0.38, 0.68), 0.745);
    const accRgb = hslToRgb(vibH, clamp(vibBoost * 0.90, 0.52, 0.84), 0.42);

    const sw1 = rgb01ToHex(...hslToRgb(primaryHue, clamp(domBoost * 0.66, 0.34, 0.62), 0.80));
    const sw2 = rgb01ToHex(...hslToRgb(vibH, clamp(vibBoost * 0.90, 0.56, 0.86), 0.50));
    const sw3 = rgb01ToHex(...hslToRgb(effectiveSecH, clamp(secBoost * 0.80, 0.44, 0.76), 0.58));

    return {
      id: "cover",
      name: "跟随封面",
      shortName: "跟随封面",
      isLight: true,
      coverFidelity: 1,
      swatchCss: `linear-gradient(135deg,${sw1},${sw2},${sw3})`,
      substrate: srgbToLinear(subRgb),
      midTone: srgbToLinear(midRgb),
      keyLight: srgbToLinear(keyRgb),
      rimLight: srgbToLinear(rimRgb),
      accent: srgbToLinear(accRgb),
      coverQuads,
      lyricInk: theme.ink,
      lyricAccent: theme.accent,
      lyricDim: theme.dim,
      lyricWatermark: theme.watermark,
      lyricMotif: theme.motif,
    };
  }

  // Darkroom fluid cover backdrop: dramatically elevated silk body & shadow chroma so every song transforms!
  const subRgb = hslToRgb(primaryHue, clamp(domBoost * 0.86, 0.44, 0.76), 0.135);
  const midRgb = hslToRgb(primaryHue, clamp(Math.max(domBoost, vibBoost * 0.85) * 0.96, 0.54, 0.86), 0.315);
  const keyRgb = hslToRgb(vibH, clamp(vibBoost * 0.74, 0.42, 0.72), 0.79);
  const rimRgb = hslToRgb(effectiveSecH, clamp(secBoost * 0.94, 0.50, 0.86), 0.64);
  const accRgb = hslToRgb(vibH, clamp(vibBoost * 0.98, 0.58, 0.92), 0.60);

  const sw1 = rgb01ToHex(...hslToRgb(primaryHue, clamp(domBoost * 0.90, 0.48, 0.80), 0.28));
  const sw2 = rgb01ToHex(...hslToRgb(vibH, clamp(vibBoost * 0.96, 0.58, 0.88), 0.58));
  const sw3 = rgb01ToHex(...hslToRgb(effectiveSecH, clamp(secBoost * 0.88, 0.48, 0.82), 0.60));

  return {
    id: "cover",
    name: "跟随封面",
    shortName: "跟随封面",
    isLight: false,
    coverFidelity: 1,
    swatchCss: `linear-gradient(135deg,${sw1},${sw2},${sw3})`,
    substrate: srgbToLinear(subRgb),
    midTone: srgbToLinear(midRgb),
    keyLight: srgbToLinear(keyRgb),
    rimLight: srgbToLinear(rimRgb),
    accent: srgbToLinear(accRgb),
    coverQuads,
    lyricInk: theme.ink,
    lyricAccent: theme.accent,
    lyricDim: theme.dim,
    lyricWatermark: theme.watermark,
    lyricMotif: theme.motif,
  };
}

export function resolveOpticalPalette(
  id: OpticalPaletteId,
  coverInput?: CoverColorInput,
  lightMode = false,
): OpticalPalette {
  if (id === "cover") return deriveCoverOpticalPalette(coverInput, lightMode);
  return STATIC_OPTICAL_PALETTES[id] ?? STATIC_OPTICAL_PALETTES.apo;
}

export function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

/**
 * Vivid 5-Slot「跟随封面」Lyric Color Solver!
 * Works independently across ALL background modes (optical cover, fixed dark/light palettes, 3D peek, desktop floating).
 * - Dark surfaces: main ink carries unmistakable pastel cover glow (NOT flat dead white!), accent ignites in pure cover vibrant,
 *   motif & watermark echo the cover's real secondary color.
 * - Light surfaces: main ink is rich cover-tinted deep mineral ink (NOT flat dead black!), accent is vivid cover gemstone pigment.
 */
export function resolveCoverLyricTheme(
  coverInput: CoverColorInput,
  lightSurface: boolean,
  floating = false,
): StageTheme {
  const profile = normalizeCoverProfile(coverInput);
  const [domH, domS] = rgbToHsl(...parseHexRgb01(profile.dominant));
  const [vibH, vibS] = rgbToHsl(...parseHexRgb01(profile.vibrant));
  const [secH, secS] = rgbToHsl(...parseHexRgb01(profile.secondary));
  const isMono = Boolean(profile.isMonochrome) || Math.max(domS, vibS, secS) < 0.08;
  const hasRealSecondary = !isMono && hueDiffDeg(vibH, secH) >= 32 && secS >= 0.12;

  if (isMono) {
    return lightSurface
      ? {
          ink: floating ? "#12151a" : "#181b21",
          accent: "#38414f",
          dim: "#5d6470",
          watermark: "#7a828f",
          motif: "#495362",
          lightSurface: true,
        }
      : {
          ink: floating ? "#f8fafd" : "#f3f6fb",
          accent: "#dde4ef",
          dim: "#9aa2ae",
          watermark: "#b0b8c5",
          motif: "#cad2de",
          lightSurface: false,
        };
  }

  const domBoost = boostPhotoChroma(domS, 0.56);
  const vibBoost = boostPhotoChroma(vibS, 0.54);
  const secBoost = boostPhotoChroma(secS, 0.56);
  const effectiveSecH = hasRealSecondary ? secH : (vibH + 28) % 360;

  if (lightSurface) {
    // Evaluate contrast over rich cover watercolor light paper (~L=0.83)
    const paperLum = 0.66;
    // Main ink: rich, unmistakable cover-tinted deep mineral ink (burgundy / forest / indigo / imperial plum!)
    const inkSat = clamp(domBoost * 0.76, 0.44, 0.68);
    const inkRgb = solveFaithfulLightness(domH, inkSat, paperLum, true, floating ? 9.5 : 8.4, 0.20, 0.11, 0.25);
    // Accent: vivid, saturated cover gemstone pigment (ruby / emerald / sapphire / violet / terracotta!)
    const accSat = clamp(vibBoost * 0.96, 0.68, 0.94);
    const accRgb = solveFaithfulLightness(vibH, accSat, paperLum, true, 5.8, 0.36, 0.18, 0.44);
    // Dim: distinct cover-tinted secondary mineral tone
    const dimSat = clamp(domBoost * 0.46, 0.26, 0.44);
    const dimRgb = solveFaithfulLightness(domH, dimSat, paperLum, true, 4.2, 0.42, 0.28, 0.48);
    // Motif & Watermark: cover's REAL secondary color (for genuine two-tone cover identity!)
    const motifHue = hasRealSecondary ? effectiveSecH : vibH;
    const motifSat = clamp(Math.max(secBoost, vibBoost * 0.85) * 0.88, 0.56, 0.86);
    const motifRgb = solveFaithfulLightness(motifHue, motifSat, paperLum, true, 5.0, 0.38, 0.20, 0.46);
    const wmRgb = hslToRgb(hasRealSecondary ? effectiveSecH : domH, clamp(Math.max(domBoost, secBoost) * 0.62, 0.34, 0.58), 0.46);

    return {
      ink: rgb01ToHex(...inkRgb),
      accent: rgb01ToHex(...accRgb),
      dim: rgb01ToHex(...dimRgb),
      watermark: rgb01ToHex(...wmRgb),
      motif: rgb01ToHex(...motifRgb),
      lightSurface: true,
    };
  }

  // Dark surfaces: evaluate contrast over lifted velvet darkroom fold (~L=0.22)
  const darkLum = 0.055;
  // Main ink: unmistakable luminous cover-tinted pastel pearl (sakura-rose / mint / lavender / ice-sky / warm champagne!)
  const inkSat = clamp(vibBoost * 0.64, floating ? 0.28 : 0.36, floating ? 0.48 : 0.58);
  const inkRgb = solveFaithfulLightness(vibH, inkSat, darkLum, false, floating ? 10.2 : 8.6, 0.90, 0.85, 0.95);
  // Accent: pure radiant glowing cover vibrant focal color!
  const accSat = clamp(vibBoost * 0.98, 0.72, 0.96);
  const accRgb = solveFaithfulLightness(vibH, accSat, darkLum, false, 6.8, 0.72, 0.64, 0.82);
  // Dim: rich cover-colored mist
  const dimSat = clamp(domBoost * 0.54, 0.30, 0.50);
  const dimRgb = solveFaithfulLightness(domH, dimSat, darkLum, false, 4.4, 0.68, 0.60, 0.76);
  // Motif: cover's REAL secondary color glowing across rings & audio bars!
  const motifSat = clamp(Math.max(secBoost, vibBoost * 0.85) * 0.92, 0.62, 0.90);
  const motifRgb = solveFaithfulLightness(effectiveSecH, motifSat, darkLum, false, 6.0, 0.72, 0.64, 0.82);
  // Watermark: atmospheric giant background hue carrying cover secondary/dominant
  const wmHue = hasRealSecondary ? mixHueDeg(domH, effectiveSecH, 0.60) : domH;
  const wmRgb = hslToRgb(wmHue, clamp(Math.max(domBoost, secBoost) * 0.78, 0.44, 0.74), 0.64);

  return {
    ink: rgb01ToHex(...inkRgb),
    accent: rgb01ToHex(...accRgb),
    dim: rgb01ToHex(...dimRgb),
    watermark: rgb01ToHex(...wmRgb),
    motif: rgb01ToHex(...motifRgb),
    lightSurface: false,
  };
}

/**
 * Resolve cover-following lyric theme over any Optical Backdrop palette.
 * Always honors the current album cover across all 5 slots while adapting seamlessly to dark or light surface.
 */
export function resolveOpticalLyricTheme(
  paletteId: OpticalPaletteId,
  coverInput: CoverColorInput,
  lightMode = false,
): StageTheme {
  const pal = resolveOpticalPalette(paletteId, coverInput, lightMode);
  return resolveCoverLyricTheme(coverInput, pal.isLight, false);
}
