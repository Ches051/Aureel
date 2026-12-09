/**
 * Aureel 统一双卡座声学 DSP 引擎（零额外 AudioContext，全四平台生效）：
 * - A/B 双卡座 HTMLAudioElement 代理（DualDeckAudio）：兼容所有现有 songAudio 调用，支持等功率真交叉淡化（Crossfade）
 * - 10 段标准倍频程 Biquad EQ（32Hz–16kHz）+ 自动防削波前级 + 柔顺安全限幅器 + 真直通（True Bypass）
 * - 跨平台智能防炸耳响度均衡（Soft Loudness Leveling + 500 首单曲响度 LRU 记忆）
 * - 倍速播放（0.5×–2.0×，变速不变调）与音频输出设备热切换（setSinkId）
 */

export const EQ_FREQS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;
export const EQ_LABELS = ["32", "64", "125", "250", "500", "1k", "2k", "4k", "8k", "16k"] as const;
export const EQ_MIN_DB = -12;
export const EQ_MAX_DB = 12;
export const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

export type EqPresetId = "flat" | "tape" | "vocal" | "bass" | "latenight" | "live" | string;

export interface EqPreset {
  id: EqPresetId;
  name: string;
  gains: number[];
  builtin?: boolean;
}

export const BUILTIN_EQ_PRESETS: readonly EqPreset[] = [
  { id: "flat", name: "原声", gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], builtin: true },
  { id: "tape", name: "模拟磁带", gains: [1.5, 2.5, 2.0, 1.0, 0.5, 0, -0.5, -1.0, -2.0, -3.5], builtin: true },
  { id: "vocal", name: "人声清透", gains: [-1.5, -1.0, -0.5, 0.5, 1.5, 2.5, 3.0, 2.0, 0.5, 0], builtin: true },
  { id: "bass", name: "低频氛围", gains: [4.5, 4.0, 2.5, 1.0, 0, 0, 0.5, 1.0, 0.5, 0], builtin: true },
  { id: "latenight", name: "深夜轻听", gains: [-3.0, -1.5, 0.5, 1.5, 1.0, 0.5, 0, -1.0, -2.5, -3.5], builtin: true },
  { id: "live", name: "现场空间", gains: [2.0, 1.5, 0.5, -0.5, -0.5, 0.5, 1.5, 2.5, 3.0, 2.0], builtin: true },
] as const;

export interface AcousticSettings {
  eqEnabled: boolean;
  presetId: EqPresetId;
  gains: number[];
  customPresets: EqPreset[];
  loudnessEnabled: boolean;
  crossfadeSec: number;
  playbackRate: number;
  preservesPitch: boolean;
  sinkId: string;
}

export interface AudioOutputDeviceInfo {
  deviceId: string;
  label: string;
}

const STORAGE_KEY = "aureel_acoustic_dsp_v1";
const LOUDNESS_CACHE_KEY = "aureel_track_loudness_lru_v1";
const MAX_LOUDNESS_CACHE = 500;
const MAX_CUSTOM_PRESETS = 12;
const TARGET_RMS = 0.178; // 约 -15 dBFS 舒适听感基准
const MIN_LEVELER_GAIN = 0.35; // -9.1 dB
const MAX_LEVELER_GAIN = 1.88; // +5.5 dB

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function sanitizeGains(raw: unknown): number[] {
  const out = new Array<number>(EQ_FREQS.length).fill(0);
  if (!Array.isArray(raw)) return out;
  for (let i = 0; i < EQ_FREQS.length; i += 1) {
    const n = Number(raw[i]);
    if (Number.isFinite(n)) out[i] = Math.round(clamp(n, EQ_MIN_DB, EQ_MAX_DB) * 10) / 10;
  }
  return out;
}

function defaultAcousticSettings(): AcousticSettings {
  return {
    eqEnabled: false,
    presetId: "flat",
    gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    customPresets: [],
    loudnessEnabled: false,
    crossfadeSec: 0,
    playbackRate: 1,
    preservesPitch: true,
    sinkId: "",
  };
}

function loadAcousticSettings(): AcousticSettings {
  const base = defaultAcousticSettings();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const p = JSON.parse(raw) as Partial<AcousticSettings>;
    if (!p || typeof p !== "object") return base;
    base.eqEnabled = Boolean(p.eqEnabled);
    base.gains = sanitizeGains(p.gains);
    if (Array.isArray(p.customPresets)) {
      base.customPresets = p.customPresets
        .filter((x): x is EqPreset => Boolean(x && typeof x.id === "string" && typeof x.name === "string"))
        .slice(0, MAX_CUSTOM_PRESETS)
        .map((x) => ({
          id: x.id,
          name: x.name.trim().slice(0, 14) || "自定义",
          gains: sanitizeGains(x.gains),
          builtin: false,
        }));
    }
    base.presetId = typeof p.presetId === "string" && p.presetId ? p.presetId : "custom";
    base.loudnessEnabled = Boolean(p.loudnessEnabled);
    base.crossfadeSec = Number.isFinite(Number(p.crossfadeSec))
      ? Math.round(clamp(Number(p.crossfadeSec), 0, 8) * 10) / 10
      : 0;
    base.playbackRate = Number.isFinite(Number(p.playbackRate))
      ? Math.round(clamp(Number(p.playbackRate), 0.5, 2) * 100) / 100
      : 1;
    base.preservesPitch = p.preservesPitch !== false;
    base.sinkId = typeof p.sinkId === "string" ? p.sinkId : "";
  } catch {
    /* ignore */
  }
  return base;
}

let settings: AcousticSettings = loadAcousticSettings();
const listeners = new Set<(s: AcousticSettings) => void>();

function saveAcousticSettings() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    /* ignore */
  }
}

function emitSettingsChanged() {
  saveAcousticSettings();
  const snap = getAcousticSettings();
  for (const fn of listeners) {
    try {
      fn(snap);
    } catch {
      /* ignore */
    }
  }
}

export function getAcousticSettings(): AcousticSettings {
  return {
    ...settings,
    gains: [...settings.gains],
    customPresets: settings.customPresets.map((p) => ({ ...p, gains: [...p.gains] })),
  };
}

export function onAcousticSettingsChange(cb: (s: AcousticSettings) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function isAnyAcousticActive(s: AcousticSettings = settings): boolean {
  return Boolean(
    s.eqEnabled ||
    s.loudnessEnabled ||
    s.crossfadeSec > 0.05 ||
    Math.abs(s.playbackRate - 1) > 0.01,
  );
}

/** 仅判断当前是否存在真实改变音色/语速的调音（用于播放栏按钮克制微高亮，忽略常驻的音量平衡与无缝切歌） */
export function isAcousticToneModified(s: AcousticSettings = settings): boolean {
  const eqNonFlat = Boolean(s.eqEnabled && s.gains.some((g) => Math.abs(g) > 0.05));
  const speedChanged = Math.abs(s.playbackRate - 1) > 0.01;
  return eqNonFlat || speedChanged;
}

/* ---------------- Per-track Loudness LRU Memory (500 tracks) ---------------- */
const loudnessCache = new Map<string, number>();
let loudnessCacheLoaded = false;
let loudnessSaveTimer: number | null = null;

function ensureLoudnessCacheLoaded() {
  if (loudnessCacheLoaded) return;
  loudnessCacheLoaded = true;
  try {
    const raw = localStorage.getItem(LOUDNESS_CACHE_KEY);
    if (!raw) return;
    const arr = JSON.parse(raw) as Array<[string, number]>;
    if (!Array.isArray(arr)) return;
    for (const entry of arr) {
      if (Array.isArray(entry) && typeof entry[0] === "string" && Number.isFinite(entry[1])) {
        loudnessCache.set(entry[0], clamp(entry[1], MIN_LEVELER_GAIN, MAX_LEVELER_GAIN));
      }
    }
  } catch {
    /* ignore */
  }
}

function recordTrackLoudnessGain(trackKey: string, gain: number) {
  if (!trackKey) return;
  ensureLoudnessCacheLoaded();
  const g = Math.round(clamp(gain, MIN_LEVELER_GAIN, MAX_LEVELER_GAIN) * 1000) / 1000;
  if (loudnessCache.has(trackKey)) loudnessCache.delete(trackKey);
  loudnessCache.set(trackKey, g);
  while (loudnessCache.size > MAX_LOUDNESS_CACHE) {
    const first = loudnessCache.keys().next().value;
    if (first !== undefined) loudnessCache.delete(first);
    else break;
  }
  if (loudnessSaveTimer === null) {
    loudnessSaveTimer = window.setTimeout(() => {
      loudnessSaveTimer = null;
      try {
        localStorage.setItem(LOUDNESS_CACHE_KEY, JSON.stringify([...loudnessCache.entries()]));
      } catch {
        /* ignore */
      }
    }, 3000);
  }
}

/* ---------------- Equal-Power Crossfade Curves (64-pt smooth sin/cos) ---------------- */
const CURVE_STEPS = 64;
const EQUAL_POWER_IN = new Float32Array(CURVE_STEPS);
const EQUAL_POWER_OUT = new Float32Array(CURVE_STEPS);
for (let i = 0; i < CURVE_STEPS; i += 1) {
  const t = i / (CURVE_STEPS - 1);
  EQUAL_POWER_IN[i] = Math.max(0.0001, Math.sin(t * Math.PI * 0.5));
  EQUAL_POWER_OUT[i] = Math.max(0.0001, Math.cos(t * Math.PI * 0.5));
}

function applyPreservesPitch(el: HTMLAudioElement, preserve: boolean) {
  const anyEl = el as HTMLAudioElement & {
    preservesPitch?: boolean;
    webkitPreservesPitch?: boolean;
    mozPreservesPitch?: boolean;
  };
  try {
    if ("preservesPitch" in anyEl) anyEl.preservesPitch = preserve;
    if ("webkitPreservesPitch" in anyEl) anyEl.webkitPreservesPitch = preserve;
    if ("mozPreservesPitch" in anyEl) anyEl.mozPreservesPitch = preserve;
  } catch {
    /* ignore */
  }
}

/* ---------------- A/B Dual-Deck Audio Proxy ---------------- */
type ListenerEntry = {
  type: string;
  listener: EventListenerOrEventListenerObject;
  options?: boolean | AddEventListenerOptions;
  wrapper: EventListener;
};

export class DualDeckAudio {
  private readonly decks: [HTMLAudioElement, HTMLAudioElement];
  private activeIdx: 0 | 1 = 0;
  private deckGains: [GainNode | null, GainNode | null] = [null, null];
  private ctx: AudioContext | null = null;
  private tailStopTimer: number | null = null;
  private tailDeckIdx: 0 | 1 | null = null;
  private pendingCrossfadeCleanup: (() => void) | null = null;
  private readonly registeredListeners: ListenerEntry[] = [];
  private _volume = 0.5;
  private _muted = false;
  private _preload: HTMLAudioElement["preload"] = "auto";
  private _crossOrigin: string | null = "anonymous";

  constructor() {
    const a = new Audio();
    const b = new Audio();
    for (const el of [a, b]) {
      el.preload = this._preload;
      el.crossOrigin = this._crossOrigin;
      el.volume = this._volume;
      el.muted = this._muted;
      el.playbackRate = settings.playbackRate;
      applyPreservesPitch(el, settings.preservesPitch);
    }
    this.decks = [a, b];
  }

  get activeElement(): HTMLAudioElement {
    return this.decks[this.activeIdx];
  }

  get standbyElement(): HTMLAudioElement {
    return this.decks[this.activeIdx === 0 ? 1 : 0];
  }

  getRawDecks(): [HTMLAudioElement, HTMLAudioElement] {
    return this.decks;
  }

  bindAudioNodes(ctx: AudioContext, gainA: GainNode, gainB: GainNode) {
    this.ctx = ctx;
    this.deckGains = [gainA, gainB];
    const now = ctx.currentTime;
    gainA.gain.setValueAtTime(this.activeIdx === 0 ? 1 : 0.0001, now);
    gainB.gain.setValueAtTime(this.activeIdx === 1 ? 1 : 0.0001, now);
  }

  isCrossfading(): boolean {
    return this.tailDeckIdx !== null;
  }

  /** 托盘后台休眠时释放闲置副卡座的媒体解码管线与缓冲（不影响当前活跃播放卡座） */
  releaseStandbyDeck() {
    if (this.tailDeckIdx !== null) return;
    const standby = this.standbyElement;
    if (!standby) return;
    try {
      standby.pause();
      if (standby.getAttribute("src") || standby.src) {
        standby.removeAttribute("src");
        standby.load();
      }
    } catch {
      /* ignore */
    }
  }

  /** 立即清理退场残尾卡座（暂停、手动切歌重置或销毁时调用，绝不留幽灵重叠声） */
  cancelCrossfadeTail(fadeOutMs = 0) {
    if (this.pendingCrossfadeCleanup) {
      this.pendingCrossfadeCleanup();
      this.pendingCrossfadeCleanup = null;
    }
    if (this.tailStopTimer !== null) {
      window.clearTimeout(this.tailStopTimer);
      this.tailStopTimer = null;
    }
    const idx = this.tailDeckIdx;
    this.tailDeckIdx = null;
    if (idx === null) return;
    const deck = this.decks[idx];
    const gain = this.deckGains[idx];
    if (this.ctx && gain && fadeOutMs > 15 && !deck.paused) {
      const now = this.ctx.currentTime;
      const cur = Math.max(0.0001, gain.gain.value);
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(cur, now);
      gain.gain.linearRampToValueAtTime(0.0001, now + fadeOutMs / 1000);
      window.setTimeout(() => {
        if (this.activeIdx !== idx && this.tailDeckIdx !== idx) {
          deck.pause();
          deck.removeAttribute("src");
          try {
            deck.load();
          } catch {
            /* ignore */
          }
        }
      }, fadeOutMs + 30);
    } else {
      if (this.ctx && gain) {
        const now = this.ctx.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(0.0001, now);
      }
      deck.pause();
      deck.removeAttribute("src");
      try {
        deck.load();
      } catch {
        /* ignore */
      }
    }
  }

  /**
   * 真正的 A/B 双卡座等功率交叉淡化切换：
   * - 旧卡座绝不重新 seek 或中断，按余弦曲线平滑淡出并在结束后自动释放解码器；
   * - 新卡座立刻接管为主卡座（所有进度/歌词/锁相时钟自动指向新卡座），按正弦曲线平滑淡入。
   */
  crossfadeToUrl(url: string, durationSec: number): boolean {
    const dur = clamp(durationSec, 0.15, 8.5);
    const prevIdx = this.activeIdx;
    const nextIdx: 0 | 1 = prevIdx === 0 ? 1 : 0;
    const prevDeck = this.decks[prevIdx];
    const nextDeck = this.decks[nextIdx];
    const prevGain = this.deckGains[prevIdx];
    const nextGain = this.deckGains[nextIdx];

    // 若音频上下文尚未挂载或旧卡座本来就没在播，则无需双轨交叠
    if (!this.ctx || !prevGain || !nextGain || prevDeck.paused || !prevDeck.src) {
      return false;
    }

    // 若上一次 crossfade 尾巴或待起播监听还没完全结束，立即清掉旧尾巴
    if (this.pendingCrossfadeCleanup) {
      this.pendingCrossfadeCleanup();
      this.pendingCrossfadeCleanup = null;
    }
    if (this.tailStopTimer !== null) {
      window.clearTimeout(this.tailStopTimer);
      this.tailStopTimer = null;
    }
    this.tailDeckIdx = null;
    nextDeck.pause();

    // 切换主卡座指针：从此起所有外部读写的 songAudio 属性与事件均只响应新卡座
    this.activeIdx = nextIdx;
    this.tailDeckIdx = prevIdx;

    nextDeck.volume = this._volume;
    nextDeck.muted = this._muted;
    nextDeck.playbackRate = settings.playbackRate;
    applyPreservesPitch(nextDeck, settings.preservesPitch);
    nextDeck.src = url;

    // 先将新卡座增益静置在极低值，等在线音频真正缓冲出声（playing）后再同步起跑淡出/淡入，避免网络缓冲吃掉前半段淡入
    const initNow = this.ctx.currentTime;
    nextGain.gain.cancelScheduledValues(initNow);
    nextGain.gain.setValueAtTime(0.0001, initNow);

    let rampStarted = false;
    let waitTimer: number | null = null;
    const cleanupWait = () => {
      nextDeck.removeEventListener("playing", onNextPlaying);
      if (waitTimer !== null) {
        window.clearTimeout(waitTimer);
        waitTimer = null;
      }
      if (this.pendingCrossfadeCleanup === cleanupWait) {
        this.pendingCrossfadeCleanup = null;
      }
    };

    const startRamps = () => {
      if (rampStarted) return;
      rampStarted = true;
      cleanupWait();
      if (!this.ctx || this.activeIdx !== nextIdx || this.tailDeckIdx !== prevIdx) return;

      const now = this.ctx.currentTime;
      const prevEndedOrPaused = prevDeck.paused || prevDeck.ended;
      const prevRem =
        Number.isFinite(prevDeck.duration) && prevDeck.duration > 0 && Number.isFinite(prevDeck.currentTime)
          ? Math.max(0, prevDeck.duration - prevDeck.currentTime)
          : dur;

      if (prevEndedOrPaused || prevRem < 0.12) {
        // 旧曲已在缓冲期间自然播完：直接顺滑拉起新曲，避免无意义拉长静音淡入
        prevGain.gain.cancelScheduledValues(now);
        prevGain.gain.setValueAtTime(0.0001, now);
        nextGain.gain.cancelScheduledValues(now);
        nextGain.gain.setValueAtTime(0.0001, now);
        nextGain.gain.linearRampToValueAtTime(1, now + 0.16);
        this.tailDeckIdx = null;
        prevDeck.pause();
        prevDeck.removeAttribute("src");
        try {
          prevDeck.load();
        } catch {
          /* ignore */
        }
        return;
      }

      const activeDur = clamp(Math.min(dur, Math.max(0.35, prevRem)), 0.25, 8.5);
      const startPrev = clamp(prevGain.gain.value, 0.0001, 1);
      const outCurve = new Float32Array(CURVE_STEPS);
      for (let i = 0; i < CURVE_STEPS; i += 1) {
        outCurve[i] = Math.max(0.0001, EQUAL_POWER_OUT[i] * startPrev);
      }
      prevGain.gain.cancelScheduledValues(now);
      prevGain.gain.setValueAtTime(startPrev, now);
      prevGain.gain.setValueCurveAtTime(outCurve, now, activeDur);

      nextGain.gain.cancelScheduledValues(now);
      nextGain.gain.setValueAtTime(0.0001, now);
      nextGain.gain.setValueCurveAtTime(EQUAL_POWER_IN, now, activeDur);

      this.tailStopTimer = window.setTimeout(() => {
        this.tailStopTimer = null;
        if (this.tailDeckIdx === prevIdx && this.activeIdx !== prevIdx) {
          this.tailDeckIdx = null;
          prevDeck.pause();
          prevDeck.removeAttribute("src");
          try {
            prevDeck.load();
          } catch {
            /* ignore */
          }
          if (this.ctx) {
            const t = this.ctx.currentTime;
            prevGain.gain.cancelScheduledValues(t);
            prevGain.gain.setValueAtTime(0.0001, t);
          }
        }
      }, Math.round(activeDur * 1000) + 100);
    };

    const onNextPlaying = () => startRamps();
    this.pendingCrossfadeCleanup = cleanupWait;
    nextDeck.addEventListener("playing", onNextPlaying, { once: true });
    waitTimer = window.setTimeout(() => startRamps(), 1500);

    return true;
  }

  /** 确保当前主卡座增益为 1、备用卡座静音（非交叉淡化普通播放用） */
  ensureSingleDeckUnity() {
    if (!this.ctx) return;
    const activeGain = this.deckGains[this.activeIdx];
    if (activeGain && !this.isCrossfading()) {
      const now = this.ctx.currentTime;
      activeGain.gain.cancelScheduledValues(now);
      activeGain.gain.setValueAtTime(1, now);
    }
  }

  /* ---- Standard HTMLAudioElement compatible surface ---- */
  get src(): string {
    return this.activeElement.src;
  }
  set src(v: string) {
    this.activeElement.src = v;
  }
  get currentSrc(): string {
    return this.activeElement.currentSrc;
  }
  get currentTime(): number {
    return this.activeElement.currentTime;
  }
  set currentTime(v: number) {
    this.activeElement.currentTime = v;
  }
  get duration(): number {
    return this.activeElement.duration;
  }
  get paused(): boolean {
    return this.activeElement.paused;
  }
  get ended(): boolean {
    return this.activeElement.ended;
  }
  get readyState(): number {
    return this.activeElement.readyState;
  }
  get buffered(): TimeRanges {
    return this.activeElement.buffered;
  }
  get error(): MediaError | null {
    return this.activeElement.error;
  }
  get volume(): number {
    return this._volume;
  }
  set volume(v: number) {
    this._volume = clamp(v, 0, 1);
    this.decks[0].volume = this._volume;
    this.decks[1].volume = this._volume;
  }
  get muted(): boolean {
    return this._muted;
  }
  set muted(v: boolean) {
    this._muted = Boolean(v);
    this.decks[0].muted = this._muted;
    this.decks[1].muted = this._muted;
  }
  get preload(): HTMLAudioElement["preload"] {
    return this._preload;
  }
  set preload(v: HTMLAudioElement["preload"]) {
    this._preload = v;
    this.decks[0].preload = v;
    this.decks[1].preload = v;
  }
  get crossOrigin(): string | null {
    return this._crossOrigin;
  }
  set crossOrigin(v: string | null) {
    this._crossOrigin = v;
    this.decks[0].crossOrigin = v;
    this.decks[1].crossOrigin = v;
  }
  get playbackRate(): number {
    return this.activeElement.playbackRate;
  }
  set playbackRate(v: number) {
    const r = clamp(v, 0.5, 2);
    this.decks[0].playbackRate = r;
    this.decks[1].playbackRate = r;
  }
  setPreservesPitch(preserve: boolean) {
    applyPreservesPitch(this.decks[0], preserve);
    applyPreservesPitch(this.decks[1], preserve);
  }
  play(): Promise<void> {
    this.ensureSingleDeckUnity();
    return this.activeElement.play();
  }
  pause(): void {
    this.cancelCrossfadeTail(120);
    this.activeElement.pause();
  }
  load(): void {
    this.activeElement.load();
  }
  removeAttribute(name: string): void {
    this.activeElement.removeAttribute(name);
  }

  addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ): void {
    const optsObj = typeof options === "boolean" ? { capture: options } : options;
    const isOnce = Boolean(optsObj?.once);
    const baseOpts: AddEventListenerOptions | boolean | undefined =
      typeof options === "object" && options ? { ...options, once: false } : options;

    const entry: ListenerEntry = {
      type,
      listener,
      options: baseOpts,
      wrapper: (ev: Event) => {
        if (ev.currentTarget !== this.activeElement) return;
        if (isOnce) this.removeEventListener(type, listener, baseOpts);
        if (typeof listener === "function") listener.call(this.activeElement, ev);
        else listener.handleEvent(ev);
      },
    };
    this.registeredListeners.push(entry);
    this.decks[0].addEventListener(type, entry.wrapper, baseOpts);
    this.decks[1].addEventListener(type, entry.wrapper, baseOpts);
  }

  removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | EventListenerOptions,
  ): void {
    for (let i = this.registeredListeners.length - 1; i >= 0; i -= 1) {
      const e = this.registeredListeners[i];
      if (e.type === type && e.listener === listener) {
        this.decks[0].removeEventListener(type, e.wrapper, e.options);
        this.decks[1].removeEventListener(type, e.wrapper, e.options);
        this.registeredListeners.splice(i, 1);
      }
    }
    void options;
  }
}

/* ---------------- Web Audio DSP Chain State ---------------- */
let dspCtx: AudioContext | null = null;
let dspDeck: DualDeckAudio | null = null;
let levelerGain: GainNode | null = null;
let preampGain: GainNode | null = null;
let eqFilters: BiquadFilterNode[] = [];
let safetyLimiter: DynamicsCompressorNode | null = null;
let dspAnalyser: AnalyserNode | null = null;
let rmsBuf: Float32Array<ArrayBuffer> | null = null;

// Loudness runtime state
let activeTrackKey = "";
let runningRawRms = TARGET_RMS;
let loudnessObservedSamples = 0;
let currentLevelerGainVal = 1;
let lastLoudnessSampleMs = 0;

export function createDualDeckAudio(): DualDeckAudio {
  const d = new DualDeckAudio();
  dspDeck = d;
  return d;
}

/** 由 audio-analyser.ts 在初始化 AudioContext 时调用：串联双卡座与完整 DSP 总线 */
export function buildAcousticDspGraph(
  ctx: AudioContext,
  sourceA: AudioNode,
  sourceB: AudioNode | null,
  fadeGain: GainNode,
  analyser: AnalyserNode,
  deck?: DualDeckAudio,
): void {
  dspCtx = ctx;
  dspAnalyser = analyser;
  if (deck) dspDeck = deck;

  const gainA = ctx.createGain();
  const gainB = ctx.createGain();
  gainA.gain.value = 1;
  gainB.gain.value = 0.0001;
  sourceA.connect(gainA);
  if (sourceB) sourceB.connect(gainB);
  if (dspDeck) dspDeck.bindAudioNodes(ctx, gainA, gainB);

  const mixBus = ctx.createGain();
  mixBus.gain.value = 1;
  gainA.connect(mixBus);
  gainB.connect(mixBus);

  levelerGain = ctx.createGain();
  levelerGain.gain.value = 1;

  preampGain = ctx.createGain();
  preampGain.gain.value = 1;

  eqFilters = EQ_FREQS.map((freq, idx) => {
    const f = ctx.createBiquadFilter();
    f.type = "peaking";
    f.frequency.value = freq;
    f.Q.value = idx === 0 || idx === EQ_FREQS.length - 1 ? 0.85 : 1.41;
    f.gain.value = 0;
    return f;
  });

  safetyLimiter = ctx.createDynamicsCompressor();
  safetyLimiter.threshold.value = -1.5;
  safetyLimiter.knee.value = 8;
  safetyLimiter.ratio.value = 12;
  safetyLimiter.attack.value = 0.003;
  safetyLimiter.release.value = 0.12;

  // Wire serial chain: mixBus -> levelerGain -> preampGain -> eqFilters[0..9] -> safetyLimiter -> fadeGain -> analyser -> destination
  mixBus.connect(levelerGain);
  levelerGain.connect(preampGain);
  let cursor: AudioNode = preampGain;
  for (const f of eqFilters) {
    cursor.connect(f);
    cursor = f;
  }
  cursor.connect(safetyLimiter);
  safetyLimiter.connect(fadeGain);
  fadeGain.connect(analyser);
  analyser.connect(ctx.destination);

  rmsBuf = new Float32Array(new ArrayBuffer(analyser.fftSize * 4));
  applyDspParameters(true);
  if (settings.sinkId) {
    void applyAudioSinkIdInternal(settings.sinkId);
  }
}

function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

function applyDspParameters(immediate = false) {
  if (!dspCtx || !preampGain || !levelerGain || !eqFilters.length) return;
  const now = dspCtx.currentTime;
  const useInstant = immediate || dspCtx.state !== "running";
  const tau = 0.022;

  if (settings.eqEnabled) {
    let maxBoost = 0;
    for (let i = 0; i < eqFilters.length; i += 1) {
      const g = clamp(settings.gains[i] ?? 0, EQ_MIN_DB, EQ_MAX_DB);
      if (g > maxBoost) maxBoost = g;
      eqFilters[i].gain.cancelScheduledValues(now);
      if (useInstant) eqFilters[i].gain.setValueAtTime(g, now);
      else eqFilters[i].gain.setTargetAtTime(g, now, tau);
    }
    // 自动防削波前级补偿：避免大幅拉高某频段导致数字过载破音
    const preampDb = -Math.min(10, maxBoost * 0.65);
    const preampLin = dbToLinear(preampDb);
    preampGain.gain.cancelScheduledValues(now);
    if (useInstant) preampGain.gain.setValueAtTime(preampLin, now);
    else preampGain.gain.setTargetAtTime(preampLin, now, tau);
  } else {
    // 真直通（True Bypass）：全部滤波器 0 dB、前级 1.0，零染色
    for (let i = 0; i < eqFilters.length; i += 1) {
      eqFilters[i].gain.cancelScheduledValues(now);
      if (useInstant) eqFilters[i].gain.setValueAtTime(0, now);
      else eqFilters[i].gain.setTargetAtTime(0, now, tau);
    }
    preampGain.gain.cancelScheduledValues(now);
    if (useInstant) preampGain.gain.setValueAtTime(1, now);
    else preampGain.gain.setTargetAtTime(1, now, tau);
  }

  levelerGain.gain.cancelScheduledValues(now);
  if (!settings.loudnessEnabled) {
    currentLevelerGainVal = 1;
    if (useInstant) levelerGain.gain.setValueAtTime(1, now);
    else levelerGain.gain.setTargetAtTime(1, now, 0.08);
  } else {
    const target = clamp(currentLevelerGainVal, MIN_LEVELER_GAIN, MAX_LEVELER_GAIN);
    if (useInstant) levelerGain.gain.setValueAtTime(target, now);
    else levelerGain.gain.setTargetAtTime(target, now, 0.25);
  }
}

/** 切歌时调用：若命中单曲响度缓存，在第一拍出声前即刻预置舒适增益（零炸耳前奏） */
export function notifyAcousticTrackChanged(trackId: number | string | null) {
  const key = trackId !== null && trackId !== undefined ? String(trackId) : "";
  activeTrackKey = key;
  loudnessObservedSamples = 0;
  runningRawRms = TARGET_RMS;
  if (!settings.loudnessEnabled) {
    currentLevelerGainVal = 1;
    applyDspParameters(false);
    return;
  }
  ensureLoudnessCacheLoaded();
  const cached = key ? loudnessCache.get(key) : undefined;
  currentLevelerGainVal = cached !== undefined ? cached : 1;
  if (dspCtx && levelerGain) {
    const now = dspCtx.currentTime;
    levelerGain.gain.setTargetAtTime(currentLevelerGainVal, now, 0.08);
  }
}

/** 在主音频 tick 中低频调用（每 ~120ms 采样一次，零堆分配，不增加 CPU 开销） */
export function tickAcousticLoudness(nowMs: number) {
  if (!settings.loudnessEnabled || !dspCtx || !dspAnalyser || !rmsBuf || !levelerGain) return;
  if (dspCtx.state !== "running") return;
  if (nowMs - lastLoudnessSampleMs < 120) return;
  lastLoudnessSampleMs = nowMs;

  dspAnalyser.getFloatTimeDomainData(rmsBuf);
  let sumSq = 0;
  const n = rmsBuf.length;
  for (let i = 0; i < n; i += 1) {
    const s = rmsBuf[i];
    sumSq += s * s;
  }
  const postRms = Math.sqrt(sumSq / n);
  // 忽略静音或极轻前奏（< -38 dBFS），绝不把底噪或寂静前奏硬拉大
  const appliedTotal = Math.max(0.1, currentLevelerGainVal * (preampGain ? preampGain.gain.value : 1));
  const rawRms = postRms / appliedTotal;
  if (rawRms < 0.012 || !Number.isFinite(rawRms)) return;

  loudnessObservedSamples += 1;
  const alpha = loudnessObservedSamples < 12 ? 0.14 : 0.05;
  runningRawRms += (rawRms - runningRawRms) * alpha;

  const desired = clamp(TARGET_RMS / Math.max(0.02, runningRawRms), MIN_LEVELER_GAIN, MAX_LEVELER_GAIN);
  currentLevelerGainVal += (desired - currentLevelerGainVal) * 0.15;
  levelerGain.gain.setTargetAtTime(currentLevelerGainVal, dspCtx.currentTime, 0.9);

  if (activeTrackKey && loudnessObservedSamples === 45) {
    recordTrackLoudnessGain(activeTrackKey, currentLevelerGainVal);
  } else if (activeTrackKey && loudnessObservedSamples > 45 && loudnessObservedSamples % 120 === 0) {
    recordTrackLoudnessGain(activeTrackKey, currentLevelerGainVal);
  }
}

/* ---------------- Public Mutation Helpers ---------------- */
export function setEqEnabled(enabled: boolean) {
  settings.eqEnabled = Boolean(enabled);
  applyDspParameters(false);
  emitSettingsChanged();
}

export function setEqBandGain(index: number, db: number) {
  if (index < 0 || index >= EQ_FREQS.length) return;
  settings.gains[index] = Math.round(clamp(db, EQ_MIN_DB, EQ_MAX_DB) * 10) / 10;
  if (!settings.eqEnabled && Math.abs(settings.gains[index]) >= 0.1) {
    settings.eqEnabled = true;
  }
  settings.presetId = matchPresetId(settings.gains);
  applyDspParameters(false);
  emitSettingsChanged();
}

export function resetEqBands() {
  settings.gains = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  settings.presetId = "flat";
  applyDspParameters(false);
  emitSettingsChanged();
}

export function applyEqPreset(presetId: EqPresetId) {
  const all = getAllEqPresets();
  const found = all.find((p) => p.id === presetId);
  if (!found) return;
  settings.presetId = found.id;
  settings.gains = [...found.gains];
  settings.eqEnabled = found.id !== "flat";
  applyDspParameters(false);
  emitSettingsChanged();
}

export function saveCustomEqPreset(name: string): EqPreset | null {
  const clean = name.trim().slice(0, 14);
  if (!clean) return null;
  const existingIdx = settings.customPresets.findIndex((p) => p.name === clean);
  if (existingIdx >= 0) {
    settings.customPresets[existingIdx].gains = [...settings.gains];
    settings.presetId = settings.customPresets[existingIdx].id;
    emitSettingsChanged();
    return settings.customPresets[existingIdx];
  }
  if (settings.customPresets.length >= MAX_CUSTOM_PRESETS) {
    settings.customPresets.shift();
  }
  const preset: EqPreset = {
    id: `custom_${Date.now().toString(36)}`,
    name: clean,
    gains: [...settings.gains],
    builtin: false,
  };
  settings.customPresets.push(preset);
  settings.presetId = preset.id;
  emitSettingsChanged();
  return preset;
}

export function updateCustomEqPreset(id: string): EqPreset | null {
  const found = settings.customPresets.find((p) => p.id === id);
  if (!found) return null;
  found.gains = [...settings.gains];
  settings.presetId = found.id;
  emitSettingsChanged();
  return { ...found, gains: [...found.gains] };
}

export function renameCustomEqPreset(id: string, newName: string): EqPreset | null {
  const clean = newName.trim().slice(0, 14);
  if (!clean) return null;
  const found = settings.customPresets.find((p) => p.id === id);
  if (!found) return null;
  found.name = clean;
  emitSettingsChanged();
  return { ...found, gains: [...found.gains] };
}

export function deleteCustomEqPreset(id: string) {
  const idx = settings.customPresets.findIndex((p) => p.id === id);
  if (idx < 0) return;
  settings.customPresets.splice(idx, 1);
  if (settings.presetId === id) {
    settings.presetId = matchPresetId(settings.gains);
  }
  emitSettingsChanged();
}

export function getBuiltinEqPresets(): readonly EqPreset[] {
  return BUILTIN_EQ_PRESETS;
}

export function getCustomEqPresets(): EqPreset[] {
  return settings.customPresets.map((p) => ({ ...p, gains: [...p.gains] }));
}

export function getAllEqPresets(): EqPreset[] {
  return [...BUILTIN_EQ_PRESETS, ...settings.customPresets];
}

function matchPresetId(gains: number[]): EqPresetId {
  for (const p of getAllEqPresets()) {
    let same = true;
    for (let i = 0; i < EQ_FREQS.length; i += 1) {
      if (Math.abs((p.gains[i] ?? 0) - (gains[i] ?? 0)) > 0.05) {
        same = false;
        break;
      }
    }
    if (same) return p.id;
  }
  return "custom";
}

export function setLoudnessEnabled(enabled: boolean) {
  settings.loudnessEnabled = Boolean(enabled);
  if (settings.loudnessEnabled && activeTrackKey) {
    ensureLoudnessCacheLoaded();
    const cached = loudnessCache.get(activeTrackKey);
    currentLevelerGainVal = cached !== undefined ? cached : 1;
  } else {
    currentLevelerGainVal = 1;
  }
  applyDspParameters(false);
  emitSettingsChanged();
}

export function setCrossfadeSec(sec: number) {
  settings.crossfadeSec = Math.round(clamp(sec, 0, 8) * 10) / 10;
  emitSettingsChanged();
}

export function setAcousticPlaybackRate(rate: number) {
  const r = Math.round(clamp(rate, 0.5, 2) * 100) / 100;
  settings.playbackRate = r;
  if (dspDeck) dspDeck.playbackRate = r;
  emitSettingsChanged();
}

export function setAcousticPreservesPitch(preserve: boolean) {
  settings.preservesPitch = Boolean(preserve);
  if (dspDeck) dspDeck.setPreservesPitch(settings.preservesPitch);
  emitSettingsChanged();
}

export async function listAudioOutputDevices(): Promise<AudioOutputDeviceInfo[]> {
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.enumerateDevices !== "function") {
    return [{ deviceId: "", label: "系统默认输出" }];
  }
  try {
    const devs = await navigator.mediaDevices.enumerateDevices();
    const outs = devs.filter((d) => d.kind === "audiooutput");
    const result: AudioOutputDeviceInfo[] = [{ deviceId: "", label: "系统默认输出" }];
    const seen = new Set<string>(["", "default", "communications"]);
    let idx = 1;
    for (const d of outs) {
      if (!d.deviceId || seen.has(d.deviceId)) continue;
      seen.add(d.deviceId);
      const rawLabel = (d.label || "").trim();
      result.push({
        deviceId: d.deviceId,
        label: rawLabel || `音频输出设备 ${idx}`,
      });
      idx += 1;
    }
    return result;
  } catch {
    return [{ deviceId: "", label: "系统默认输出" }];
  }
}

async function applyAudioSinkIdInternal(deviceId: string): Promise<boolean> {
  const id = deviceId || "";
  let ok = false;
  if (dspCtx) {
    const ctxAny = dspCtx as AudioContext & { setSinkId?: (sinkId: string) => Promise<void> };
    if (typeof ctxAny.setSinkId === "function") {
      try {
        await ctxAny.setSinkId(id);
        ok = true;
      } catch {
        // 设备可能已拔出，静默回退系统默认
        if (id) {
          try {
            await ctxAny.setSinkId("");
          } catch {
            /* ignore */
          }
        }
      }
    }
  }
  if (!ok && dspDeck) {
    for (const el of dspDeck.getRawDecks()) {
      const elAny = el as HTMLAudioElement & { setSinkId?: (sinkId: string) => Promise<void> };
      if (typeof elAny.setSinkId === "function") {
        try {
          await elAny.setSinkId(id);
          ok = true;
        } catch {
          /* ignore */
        }
      }
    }
  }
  return ok;
}

export async function setAudioOutputDevice(deviceId: string): Promise<boolean> {
  settings.sinkId = deviceId || "";
  emitSettingsChanged();
  return applyAudioSinkIdInternal(settings.sinkId);
}

/**
 * 计算给定频率点数组上的精确复合频响（dB），供声学工作台 Canvas 与预设缩略曲线渲染。
 * 直接采用与 Chromium Web Audio BiquadFilterNode (type="peaking") 完全同源的 RBJ 二阶传递函数 |H(e^{jω})|，
 * 彻底规避 Chromium getFrequencyResponse() 忽略 setTargetAtTime() 导致播放态曲线锁死在 0dB 的内核缺陷，
 * 且零每帧内存分配、在播放/暂停/未起播及预设缓动形变下 100% 物理精确同步。
 */
export function computeEqResponseCurve(
  freqs: Float32Array<ArrayBuffer>,
  outDb: Float32Array<ArrayBuffer>,
  gainsOverride?: readonly number[],
): void {
  const n = freqs.length;
  outDb.fill(0);
  const srcGains = gainsOverride ?? (settings.eqEnabled ? settings.gains : null);
  if (!srcGains) return;

  const fs = dspCtx?.sampleRate && dspCtx.sampleRate > 8000 ? dspCtx.sampleRate : 48000;
  const twoPiOverFs = (2 * Math.PI) / fs;

  for (let b = 0; b < EQ_FREQS.length; b += 1) {
    const gDb = srcGains[b] ?? 0;
    if (Math.abs(gDb) < 0.01) continue;

    const f0 = EQ_FREQS[b];
    const q = b === 0 || b === EQ_FREQS.length - 1 ? 0.85 : 1.41;
    const w0 = f0 * twoPiOverFs;
    if (w0 >= Math.PI * 0.99) continue;

    const cosW0 = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * q);
    const A = Math.pow(10, gDb / 40);

    const a0 = 1 + alpha / A;
    const invA0 = 1 / a0;
    const b0 = (1 + alpha * A) * invA0;
    const b1 = (-2 * cosW0) * invA0;
    const b2 = (1 - alpha * A) * invA0;
    const a1 = b1;
    const a2 = (1 - alpha / A) * invA0;

    for (let i = 0; i < n; i += 1) {
      const w = freqs[i] * twoPiOverFs;
      const cw1 = Math.cos(w);
      const sw1 = Math.sin(w);
      const cw2 = 2 * cw1 * cw1 - 1;
      const sw2 = 2 * sw1 * cw1;

      const nr = b0 + b1 * cw1 + b2 * cw2;
      const ni = -b1 * sw1 - b2 * sw2;
      const dr = 1 + a1 * cw1 + a2 * cw2;
      const di = -a1 * sw1 - a2 * sw2;

      const numSq = nr * nr + ni * ni;
      const denSq = Math.max(1e-12, dr * dr + di * di);
      outDb[i] += 10 * Math.log10(Math.max(1e-10, numSq / denSq));
    }
  }
}
