// ============================================================================
// Backdrop Registry + Lyric Stage Registry + Dual-Slot LRU Warm Pool
// Enables zero-stutter switching across current & future backdrops/lyric stages:
//   - Hover prewarm (async chunk + offscreen pre-hydrate)
//   - Atomic 280ms GPU opacity crossfade (outgoing stays live until incoming ready!)
//   - Max 2 live WebGL instances + 45s warm TTL auto-eviction
// ============================================================================

import type {
  LyricStage,
  StageAudioFrame,
  StageLine,
  StageOptions,
  StageTheme,
} from "./lyric-stage.js";
import type { ImmersiveBgMode } from "./studio-prefs";

type StageFactory = (host: HTMLElement, opts: StageOptions) => LyricStage;
let cachedCineTypeFactory: StageFactory | null = null;
async function loadCineTypeFactory(): Promise<StageFactory> {
  if (!cachedCineTypeFactory) {
    const mod = await import("./lyric-stage.js");
    cachedCineTypeFactory = mod.createLyricStage;
  }
  return cachedCineTypeFactory;
}

let cachedCrayonFactory: StageFactory | null = null;
async function loadCrayonFactory(): Promise<StageFactory> {
  if (!cachedCrayonFactory) {
    const mod = await import("./crayon/crayon-stage");
    cachedCrayonFactory = mod.createCrayonStage;
  }
  return cachedCrayonFactory;
}

export interface BackdropMeta {
  readonly id: ImmersiveBgMode;
  readonly name: string;
  readonly subtitle: string;
  readonly previewCss: string;
  readonly hasCustomParams: boolean;
}

export const BACKDROP_REGISTRY: readonly BackdropMeta[] = [
  {
    id: "optical",
    name: "光膜",
    subtitle: "暗房干涉流丝",
    previewCss: "radial-gradient(ellipse at 28% 32%, rgba(162,188,236,0.42), transparent 56%), radial-gradient(ellipse at 74% 68%, rgba(226,184,148,0.34), transparent 58%), linear-gradient(135deg,#070b14,#162033,#0a0d16)",
    hasCustomParams: true,
  },
  {
    id: "stage",
    name: "影院",
    subtitle: "封面柔焦暗幕",
    previewCss: "radial-gradient(ellipse at 50% 42%, rgba(214,168,120,0.34), rgba(16,16,22,0.92) 66%, #050508 100%)",
    hasCustomParams: false,
  },
  {
    id: "matrix",
    name: "矩阵",
    subtitle: "3D 磁带阵列",
    previewCss: "repeating-linear-gradient(90deg, rgba(255,255,255,0.08) 0 1px, transparent 1px 12px), repeating-linear-gradient(0deg, rgba(255,255,255,0.06) 0 1px, transparent 1px 12px), linear-gradient(135deg,#191d24,#0e1116)",
    hasCustomParams: false,
  },
  {
    id: "detail",
    name: "特写",
    subtitle: "3D 单盘特写",
    previewCss: "radial-gradient(circle at 50% 50%, rgba(243,192,136,0.28) 0 26%, rgba(24,26,32,0.92) 62%, #0c0e13 100%)",
    hasCustomParams: false,
  },
  {
    id: "floating",
    name: "悬浮",
    subtitle: "桌面透明词窗",
    previewCss: "",
    hasCustomParams: true,
  },
] as const;

export interface LyricStageEntry {
  readonly id: string;
  readonly name: string;
  readonly enName: string;
  readonly description: string;
  readonly badge: string;
  readonly loader: () => Promise<(host: HTMLElement, opts: StageOptions) => LyricStage>;
}

export const LYRIC_STAGE_REGISTRY: readonly LyricStageEntry[] = [
  {
    id: "cinetype",
    name: "影院流光",
    enName: "CineType",
    description: "电影动态排印 · 丝绸微光与磁吸流光粒子",
    badge: "默认",
    loader: loadCineTypeFactory,
  },
  {
    id: "crayon",
    name: "蜡笔景深",
    enName: "Crayon Depth",
    description: "手写蜡笔 · 水底缓散 · 物理水滴波纹折射",
    badge: "手写",
    loader: loadCrayonFactory,
  },
];

export function getLyricStageEntry(id: string): LyricStageEntry {
  return LYRIC_STAGE_REGISTRY.find((s) => s.id === id) ?? LYRIC_STAGE_REGISTRY[0];
}

interface PoolSlot {
  id: string;
  el: HTMLDivElement;
  stage: LyricStage;
  lastUsedAt: number;
  evictTimer?: number;
}

export interface StagePoolConfig {
  width: number;
  height: number;
  dpr: number;
  theme: StageTheme;
  fontFamily: string;
  transparent: boolean;
  lyricScale: number;
}

/**
 * Dual-Slot LRU Warm Pool for Lyric Stages:
 * Keeps up to 2 mounted stage instances so switching lyric motion styles
 * crossfades atomically in 280ms with zero black flash and zero frame hitch.
 */
export class StagePoolManager {
  private readonly host: HTMLElement;
  private readonly slots = new Map<string, PoolSlot>();
  private readonly loading = new Map<string, Promise<PoolSlot | null>>();
  private activeId = LYRIC_STAGE_REGISTRY[0].id;
  private config: StagePoolConfig;
  private motionParamsByStyle: Record<string, Record<string, unknown>> = {};
  private lines: StageLine[] = [];
  private isOpen = false;
  private switchSeq = 0;
  private disposed = false;
  private static readonly MAX_SLOTS = 2;
  private static readonly WARM_EVICT_MS = 15_000;

  constructor(host: HTMLElement, initialConfig: StagePoolConfig, initialStyleId?: string) {
    this.host = host;
    this.config = { ...initialConfig };
    this.activeId = getLyricStageEntry(initialStyleId ?? LYRIC_STAGE_REGISTRY[0].id).id;
  }

  get currentStyleId(): string {
    return this.activeId;
  }

  get activeStage(): LyricStage | null {
    return this.slots.get(this.activeId)?.stage ?? null;
  }

  private createSlotSync(id: string, factory: (host: HTMLElement, opts: StageOptions) => LyricStage): PoolSlot {
    const el = document.createElement("div");
    el.className = "imm-stage-slot";
    el.dataset.stageId = id;
    el.style.opacity = "0";
    this.host.appendChild(el);

    const stage = factory(el, {
      width: this.config.width,
      height: this.config.height,
      dpr: this.config.dpr,
      theme: this.config.theme,
      fontFamily: this.config.fontFamily,
      transparent: this.config.transparent,
      lyricScale: this.config.lyricScale,
      safe: { x0: 0, y0: 0, x1: 1, y1: 1 },
      debug: false,
    });
    const savedMotion = this.motionParamsByStyle[id];
    const stageWithMotion = stage as LyricStage & { setMotionParams?: (patch: Record<string, unknown>) => void };
    if (savedMotion && typeof stageWithMotion.setMotionParams === "function") {
      stageWithMotion.setMotionParams(savedMotion);
    }

    const slot: PoolSlot = { id, el, stage, lastUsedAt: performance.now() };
    this.slots.set(id, slot);
    this.enforceLruCap(id);
    return slot;
  }

  private enforceLruCap(keepId: string) {
    if (this.slots.size <= StagePoolManager.MAX_SLOTS) return;
    let oldest: PoolSlot | null = null;
    for (const slot of this.slots.values()) {
      if (slot.id === keepId || slot.id === this.activeId) continue;
      if (!oldest || slot.lastUsedAt < oldest.lastUsedAt) oldest = slot;
    }
    if (oldest) this.disposeSlot(oldest.id);
  }

  private disposeSlot(id: string) {
    const slot = this.slots.get(id);
    if (!slot) return;
    if (slot.evictTimer !== undefined) window.clearTimeout(slot.evictTimer);
    this.slots.delete(id);
    try {
      slot.stage.dispose();
    } catch {
      /* ignore */
    }
    slot.el.remove();
  }

  private scheduleSlotEvict(slot: PoolSlot) {
    if (slot.evictTimer !== undefined) window.clearTimeout(slot.evictTimer);
    slot.evictTimer = window.setTimeout(() => {
      slot.evictTimer = undefined;
      if (!this.isOpen || slot.id !== this.activeId) {
        this.disposeSlot(slot.id);
      }
    }, StagePoolManager.WARM_EVICT_MS);
  }

  /** Mount the active lyric stage (0ms if cached, else async lazy-loads PixiJS chunk on first open). */
  ensureActiveMounted(renderT: number, audio: StageAudioFrame): LyricStage | null {
    this.isOpen = true;
    const existing = this.slots.get(this.activeId);
    if (existing) {
      if (existing.evictTimer !== undefined) {
        window.clearTimeout(existing.evictTimer);
        existing.evictTimer = undefined;
      }
      existing.lastUsedAt = performance.now();
      existing.el.style.opacity = "1";
      existing.stage.setSize(this.config.width, this.config.height, this.config.dpr);
      existing.stage.setAppearance({
        transparent: this.config.transparent,
        theme: this.config.theme,
        lyricScale: this.config.lyricScale,
      });
      existing.stage.setLines(this.lines, true);
      existing.stage.setPreloadPaused?.(false);
      existing.stage.render(renderT, audio);
      return existing.stage;
    }

    if (this.activeId === LYRIC_STAGE_REGISTRY[0].id && cachedCineTypeFactory) {
      const slot = this.createSlotSync(this.activeId, cachedCineTypeFactory);
      slot.el.style.opacity = "1";
      slot.stage.setLines(this.lines, true);
      slot.stage.render(renderT, audio);
      return slot.stage;
    }

    const targetId = this.activeId;
    void this.prewarm(targetId, renderT, audio).then((slot) => {
      if (!slot || this.disposed || !this.isOpen || this.activeId !== targetId) return;
      if (slot.evictTimer !== undefined) {
        window.clearTimeout(slot.evictTimer);
        slot.evictTimer = undefined;
      }
      slot.el.style.opacity = "1";
      slot.stage.setSize(this.config.width, this.config.height, this.config.dpr);
      slot.stage.setFontFamily(this.config.fontFamily);
      slot.stage.setAppearance({
        transparent: this.config.transparent,
        theme: this.config.theme,
        lyricScale: this.config.lyricScale,
      });
      slot.stage.setLines(this.lines, true);
      slot.stage.setPreloadPaused?.(false);
      slot.stage.render(renderT, audio);
    });
    return null;
  }

  /** Hover / idle pre-warm for any registered future lyric stage. */
  async prewarm(styleId: string, renderT: number, audio: StageAudioFrame): Promise<PoolSlot | null> {
    if (this.disposed) return null;
    const entry = getLyricStageEntry(styleId);
    const existing = this.slots.get(entry.id);
    if (existing) {
      existing.lastUsedAt = performance.now();
      return existing;
    }
    const inflight = this.loading.get(entry.id);
    if (inflight) return inflight;

    const p = entry
      .loader()
      .then(async (factory) => {
        if (this.disposed) return null;
        const slot = this.createSlotSync(entry.id, factory);
        slot.stage.setLines(this.lines, true);
        await slot.stage.ready;
        if (this.disposed) return null;
        slot.stage.render(renderT, audio);
        if (entry.id !== this.activeId) {
          slot.stage.setPreloadPaused?.(true);
          this.scheduleSlotEvict(slot);
        }
        return slot;
      })
      .catch(() => null)
      .finally(() => {
        this.loading.delete(entry.id);
      });
    this.loading.set(entry.id, p);
    return p;
  }

  /** Atomic zero-black-flash crossfade switch between lyric stages. */
  async switchStyle(styleId: string, getLiveTime: () => number, getLiveAudio: () => StageAudioFrame): Promise<void> {
    const entry = getLyricStageEntry(styleId);
    if (entry.id === this.activeId && this.slots.has(entry.id)) return;
    const seq = ++this.switchSeq;
    const nextSlot = await this.prewarm(entry.id, getLiveTime(), getLiveAudio());
    if (this.disposed || seq !== this.switchSeq || !nextSlot) return;

    const prevSlot = this.slots.get(this.activeId);
    this.activeId = entry.id;
    if (nextSlot.evictTimer !== undefined) {
      window.clearTimeout(nextSlot.evictTimer);
      nextSlot.evictTimer = undefined;
    }
    nextSlot.lastUsedAt = performance.now();
    nextSlot.stage.setSize(this.config.width, this.config.height, this.config.dpr);
    nextSlot.stage.setFontFamily(this.config.fontFamily);
    nextSlot.stage.setAppearance({
      transparent: this.config.transparent,
      theme: this.config.theme,
      lyricScale: this.config.lyricScale,
    });
    nextSlot.stage.setLines(this.lines, this.isOpen);
    nextSlot.stage.setPreloadPaused?.(!this.isOpen);
    nextSlot.stage.render(getLiveTime(), getLiveAudio());

    // GPU opacity crossfade (280ms)
    requestAnimationFrame(() => {
      if (this.disposed || this.activeId !== entry.id) return;
      nextSlot.el.style.opacity = "1";
      if (prevSlot && prevSlot !== nextSlot) {
        prevSlot.el.style.opacity = "0";
        prevSlot.stage.setPreloadPaused?.(true);
        this.scheduleSlotEvict(prevSlot);
      }
    });
  }

  setLines(nextLines: StageLine[], preload: boolean) {
    this.lines = nextLines;
    const active = this.slots.get(this.activeId);
    if (active) active.stage.setLines(nextLines, preload);
  }

  setSize(width: number, height: number, dpr: number) {
    this.config.width = width;
    this.config.height = height;
    this.config.dpr = dpr;
    const active = this.slots.get(this.activeId);
    if (active) active.stage.setSize(width, height, dpr);
  }

  setFontFamily(fontFamily: string) {
    this.config.fontFamily = fontFamily;
    for (const slot of this.slots.values()) {
      slot.stage.setFontFamily(fontFamily);
    }
  }

  setAppearance(patch: { transparent?: boolean; theme?: StageTheme; lyricScale?: number; liveScalePreview?: boolean; themeTransitionMs?: number }) {
    if (typeof patch.transparent === "boolean") this.config.transparent = patch.transparent;
    if (patch.theme) this.config.theme = patch.theme;
    if (typeof patch.lyricScale === "number") this.config.lyricScale = patch.lyricScale;
    const active = this.slots.get(this.activeId);
    if (active) {
      active.stage.setAppearance(patch);
    }
  }

  setMotionParams(styleId: string, patch: Record<string, unknown>) {
    const prev = this.motionParamsByStyle[styleId] ?? {};
    this.motionParamsByStyle[styleId] = { ...prev, ...patch };
    const slot = this.slots.get(styleId);
    const stageWithMotion = slot?.stage as (LyricStage & { setMotionParams?: (p: Record<string, unknown>) => void }) | undefined;
    if (stageWithMotion && typeof stageWithMotion.setMotionParams === "function") {
      stageWithMotion.setMotionParams(patch);
    }
  }

  render(t: number, audio: StageAudioFrame) {
    const active = this.slots.get(this.activeId);
    if (active) active.stage.render(t, audio);
  }

  getActiveCanvas(): HTMLCanvasElement | null {
    const active = this.slots.get(this.activeId);
    return active?.el.querySelector("canvas") ?? null;
  }

  pauseAll() {
    this.isOpen = false;
    for (const slot of this.slots.values()) {
      slot.stage.setPreloadPaused?.(true);
      this.scheduleSlotEvict(slot);
    }
  }

  disposeAll() {
    this.disposed = true;
    for (const id of Array.from(this.slots.keys())) {
      this.disposeSlot(id);
    }
    this.host.innerHTML = "";
  }
}
