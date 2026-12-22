/** 音频分析：给播放条那颗 <audio> / 双卡座挂 AnalyserNode + 声学 DSP 总线，产出「低频能量 + 拍点脉冲」。 */
import { buildBeatMap, type BeatMap } from "./beat-map";
import { buildAcousticDspGraph, DualDeckAudio, tickAcousticLoudness } from "./audio-dsp";

export type BeatState = {
  ready: boolean;
  context: string;
  /** 低频能量，0~1（已做不对称包络，用于“呼吸”） */
  level: number;
  /** 拍点脉冲，0~1（触发即 1，随后 ~140ms 衰减） */
  pulse: number;
  /** 人声主频段（300Hz–3.4kHz）实时平滑能量，0~1（用于沉浸歌词拖音延展） */
  vocal: number;
  /** 累计触发的拍点数（调试用） */
  onsets: number;
  /** 距离上一次拍点的间隔，秒 */
  gap: number;
  /** 触发来源：map = 预计算拍点图（帧级同步），live = 实时检测 */
  mode: "idle" | "live" | "map";
  /** 拍点图估出来的 BPM 与总拍点数 */
  bpm: number;
  total: number;
};

const ATTACK = 0.075;
const RELEASE = 0.05;
const VOCAL_ATTACK = 0.22;
const VOCAL_RELEASE = 0.045;
const PULSE_DECAY = 0.14;
const REFRACTORY = 0.22;
const LOW_BINS = 6;
const FLUX_HISTORY = 48;

let context: AudioContext | null = null;
let fadeGain: GainNode | null = null;
let analyser: AnalyserNode | null = null;
let bins: Uint8Array<ArrayBuffer> | null = null;
let lastAt = 0;
let lastOnsetAt = 0;
let prevEnergy = 0;
let onsetCount = 0;
const fluxRing: number[] = [];

const state: BeatState = {
  ready: false,
  context: "idle",
  level: 0,
  pulse: 0,
  vocal: 0,
  onsets: 0,
  gap: 0,
  mode: "idle",
  bpm: 0,
  total: 0,
};

let beatMap: BeatMap | null = null;
let mapCursor = 0;
let mapToken = 0;
let mapAbort: AbortController | null = null;
let lastAudioTime = 0;
let lastOnsetAudio = 0;

/** 只读快照，给调试面板 / 探针用 */
export function getBeatState(): BeatState {
  return { ...state };
}

let idleSuspendTimer: number | null = null;

/** 在用户手势或歌曲起播时调用：把 AudioContext 从 suspended 拉起来 */
export function resumeAudio() {
  if (idleSuspendTimer !== null) {
    window.clearTimeout(idleSuspendTimer);
    idleSuspendTimer = null;
  }
  void context?.resume();
}

/** 歌曲暂停/结束/空闲时自动挂起 AudioContext，彻底释放系统声卡流以消除硬件底噪 */
export function suspendAudioIfIdle(delayMs = 600) {
  if (!context) return;
  if (idleSuspendTimer !== null) {
    window.clearTimeout(idleSuspendTimer);
    idleSuspendTimer = null;
  }
  idleSuspendTimer = window.setTimeout(() => {
    idleSuspendTimer = null;
    if (context && context.state === "running") {
      void context.suspend().catch(() => {});
    }
  }, Math.max(80, delayMs));
}

/** 给拍点图解码用的 AudioContext（和播放同一个，避免两套时钟） */
export function getAudioContext(): AudioContext | null {
  return context;
}

let smoothClockAudio = 0;
let smoothClockPerfMs = 0;
let smoothClockSrc = "";
let smoothClockLastRaw = 0;
let smoothClockRawAtMs = 0;
let smoothClockLastReturn = 0;
let smoothClockWasPlaying = false;

/** 手动拖拽或切段 seek 后立刻硬同步锁相时钟，彻底杜绝首帧回弹 */
export function resetSmoothAudioClock(timeSec = 0) {
  const safe = Number.isFinite(timeSec) && timeSec > 0 ? timeSec : 0;
  const nowMs = performance.now();
  smoothClockAudio = safe;
  smoothClockPerfMs = nowMs;
  smoothClockLastRaw = safe;
  smoothClockRawAtMs = nowMs;
  smoothClockLastReturn = safe;
  smoothClockWasPlaying = false;
}

/**
 * 高精度单调锁相音频时钟（对标 AMLL / Apple Music Web）：
 * - 消除 HTMLAudioElement.currentTime 每 20~250ms 阶梯跳变导致的进度条跳格与逐字抖动；
 * - 同帧多消费者（播放栏/队列条/特写/沉浸词幕/桌面歌词）严格共享同一毫秒级锁相值；
 * - 切歌、暂停、拖拽 seek 或真实缓冲卡顿时立即硬同步/限幅，绝不漂移或越界；
 * - 自动补偿 Web Audio AudioContext 的扬声器/耳机输出缓冲延迟（outputLatency + baseLatency/2）。
 */
export function getSmoothAudioTime(
  element: Pick<HTMLAudioElement, "currentTime" | "src" | "paused" | "ended" | "readyState" | "playbackRate">,
): number {
  const raw = Number.isFinite(element.currentTime) ? element.currentTime : 0;
  const nowMs = performance.now();
  const src = element.src || "";
  if (!src || element.paused || element.ended || element.readyState < 2) {
    smoothClockAudio = raw;
    smoothClockPerfMs = nowMs;
    smoothClockSrc = src;
    smoothClockLastRaw = raw;
    smoothClockRawAtMs = nowMs;
    smoothClockLastReturn = raw;
    smoothClockWasPlaying = false;
    return raw;
  }

  // 同帧去重：进度条 rAF 与歌词 rAF 在同一渲染帧内调用时返回完全一致的锁相时刻
  if (
    smoothClockWasPlaying &&
    src === smoothClockSrc &&
    smoothClockPerfMs > 0 &&
    nowMs - smoothClockPerfMs >= 0 &&
    nowMs - smoothClockPerfMs < 2 &&
    raw === smoothClockLastRaw
  ) {
    return smoothClockLastReturn;
  }

  const rate = Number.isFinite(element.playbackRate) && element.playbackRate > 0 ? element.playbackRate : 1;
  const dtSec = Math.max(0, (nowMs - smoothClockPerfMs) / 1000);
  let predicted = smoothClockAudio + dtSec * rate;

  if (!smoothClockWasPlaying || src !== smoothClockSrc || smoothClockPerfMs <= 0) {
    predicted = raw;
    smoothClockLastRaw = raw;
    smoothClockRawAtMs = nowMs;
  } else if (raw !== smoothClockLastRaw) {
    const rawMovedBack = raw < smoothClockLastRaw - 0.02;
    const err = raw - predicted;
    // 拖拽 seek、切段或后台切回时立刻硬同步；正常硬件时钟步进时单调柔和锁相收敛
    if (rawMovedBack || Math.abs(err) > 0.35) {
      predicted = raw;
    } else {
      predicted = Math.max(smoothClockAudio, predicted + err * 0.25);
    }
    smoothClockLastRaw = raw;
    smoothClockRawAtMs = nowMs;
  } else {
    // 硬件 currentTime 尚未跳进下一缓冲块：按精确播放速率平滑外推，并对真实缓冲卡顿做上限保护
    const maxLead = raw <= 0.001 ? 0.12 : 0.35;
    const staleCap = raw + maxLead * rate;
    const staleSec = (nowMs - smoothClockRawAtMs) / 1000;
    if (staleSec > 0.5 && predicted > staleCap) {
      predicted = staleCap;
    } else {
      predicted = Math.min(predicted, staleCap);
    }
    predicted = Math.max(smoothClockAudio, predicted);
  }

  smoothClockAudio = predicted;
  smoothClockPerfMs = nowMs;
  smoothClockSrc = src;

  let outLatency = 0;
  if (context && context.state === "running") {
    const ctxAny = context as AudioContext & { outputLatency?: number; baseLatency?: number };
    const ol = typeof ctxAny.outputLatency === "number" && Number.isFinite(ctxAny.outputLatency) ? ctxAny.outputLatency : 0;
    const bl = typeof ctxAny.baseLatency === "number" && Number.isFinite(ctxAny.baseLatency) ? ctxAny.baseLatency : 0;
    outLatency = Math.max(0, Math.min(0.12, ol + bl * 0.5));
  }
  const result = Math.max(0, predicted - outLatency);
  smoothClockLastReturn = result;
  smoothClockWasPlaying = true;
  return result;
}

/** 立刻中止当前未完成的拍点图下载/解码并清空状态，切歌时防止旧曲全文件拉流抢占带宽 */
export function cancelBeatMapPrime() {
  mapToken += 1;
  if (mapAbort) {
    try {
      mapAbort.abort();
    } catch {
      /* ignore */
    }
    mapAbort = null;
  }
  beatMap = null;
  mapCursor = 0;
  state.mode = "idle";
  state.bpm = 0;
  state.total = 0;
}

/** 切歌起播稳定后调用：先取消旧歌的拍点图，再在后台低优先级解这首歌的 */
export async function primeBeatMap(url: string) {
  const ctx = context;
  if (!ctx) return;
  cancelBeatMapPrime();
  const token = mapToken;
  const controller = new AbortController();
  mapAbort = controller;
  try {
    const built = await buildBeatMap(url, ctx, controller.signal);
    if (token !== mapToken || controller.signal.aborted || !built || !built.events.length) return;
    beatMap = built;
    mapCursor = 0;
    lastAudioTime = 0;
    state.bpm = built.bpm;
    state.total = built.events.length;
  } finally {
    if (mapAbort === controller) mapAbort = null;
  }
}

function seekCursor(audioTime: number): number {
  if (!beatMap) return 0;
  let low = 0;
  let high = beatMap.events.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (beatMap.events[mid].t < audioTime) low = mid + 1;
    else high = mid;
  }
  return low;
}

/** 立即设置音频渐入/渐出增益节点值（0~1），取消所有未完成斜坡 */
export function setAudioFadeImmediate(gain: number): boolean {
  if (!context || !fadeGain) return false;
  const g = Math.max(0.0001, Math.min(1, gain));
  const now = context.currentTime;
  fadeGain.gain.cancelScheduledValues(now);
  fadeGain.gain.setValueAtTime(g, now);
  return true;
}

/** 平滑渐变音频增益（零爆音斜坡，返回是否成功由 Web Audio 接管） */
export function rampAudioFade(targetGain: number, durationSec: number): boolean {
  if (!context || !fadeGain) return false;
  const g = Math.max(0.0001, Math.min(1, targetGain));
  const now = context.currentTime;
  const current = Math.max(0.0001, Math.min(1, fadeGain.gain.value));
  fadeGain.gain.cancelScheduledValues(now);
  fadeGain.gain.setValueAtTime(current, now);
  if (durationSec <= 0.015) {
    fadeGain.gain.setValueAtTime(g, now);
  } else {
    fadeGain.gain.linearRampToValueAtTime(g, now + durationSec);
  }
  return true;
}

export function attachAnalyser(element: HTMLAudioElement | DualDeckAudio): AudioContext | null {
  if (context) return context;
  try {
    context = new AudioContext();
    fadeGain = context.createGain();
    fadeGain.gain.value = 1;
    analyser = context.createAnalyser();
    analyser.fftSize = 1024; // 44.1k 采样下 ≈ 23ms 窗
    analyser.smoothingTimeConstant = 0.4;
    if (element instanceof DualDeckAudio) {
      const [deckA, deckB] = element.getRawDecks();
      const sourceA = context.createMediaElementSource(deckA);
      const sourceB = context.createMediaElementSource(deckB);
      buildAcousticDspGraph(context, sourceA, sourceB, fadeGain, analyser, element);
    } else {
      const source = context.createMediaElementSource(element);
      buildAcousticDspGraph(context, source, null, fadeGain, analyser);
    }
    bins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    state.ready = true;
    // 若挂接时歌曲未播放，立刻挂起 AudioContext 避免无声占用系统声卡流
    if (element.paused) {
      void context.suspend().catch(() => {});
    }
  } catch (error) {
    console.warn("[beat] 分析器接线失败", error);
  }
  return context;
}

/** 由主循环每帧调用（不要自己再开一个 rAF：主循环已经有 40fps 上限） */
export function tickBeat(nowMs: number, audioTime = 0) {
  if (!analyser || !bins || !context) return;
  // AudioContext 被浏览器挂起时（切后台、还没手势）不更新，避免冻结值被当成信号
  if (context.state !== "running") {
    state.context = context.state;
    state.pulse = 0;
    state.vocal = 0;
    lastAt = 0;
    return;
  }
  const dt = lastAt ? Math.min(0.1, (nowMs - lastAt) / 1000) : 0.016;
  lastAt = nowMs;
  state.context = context.state;
  tickAcousticLoudness(nowMs);

  analyser.getByteFrequencyData(bins);
  let sum = 0;
  for (let i = 0; i < LOW_BINS; i++) sum += bins[i];
  const energy = sum / (LOW_BINS * 255);

  // 人声主频段（300Hz ~ 3.4kHz）平滑能量：复用已有 512 点 FFT，零额外音频上下文与零堆分配
  // 混合频段均值与峰值，既能敏锐捕捉高音纯音拖音（如假声/头声强泛音峰），又滤除偶发单频毛刺
  const binHz = context.sampleRate / analyser.fftSize;
  const vStart = Math.max(1, Math.floor(300 / binHz));
  const vEnd = Math.min(bins.length - 1, Math.ceil(3400 / binHz));
  let vSum = 0;
  let vPeak = 0;
  for (let b = vStart; b <= vEnd; b += 1) {
    const val = bins[b] / 255;
    vSum += val;
    if (val > vPeak) vPeak = val;
  }
  const vAvg = vSum / Math.max(1, vEnd - vStart + 1);
  const vocalRaw = Math.min(1, vAvg * 0.52 + vPeak * 0.48);
  state.vocal += (vocalRaw - state.vocal) * (vocalRaw > state.vocal ? VOCAL_ATTACK : VOCAL_RELEASE);

  // 不对称包络：上升快、回落慢（mineradio 同一套 0.075 / 0.05）
  state.level += (energy - state.level) * (energy > state.level ? ATTACK : RELEASE);

  // —— 优先用预计算拍点图：拿音频时钟对表触发，没有检测延迟 ——
  if (beatMap) {
    state.mode = "map";
    if (audioTime + 0.4 < lastAudioTime) mapCursor = seekCursor(audioTime);
    lastAudioTime = audioTime;
    let fired = false;
    while (mapCursor < beatMap.events.length && beatMap.events[mapCursor].t <= audioTime) {
      const event = beatMap.events[mapCursor];
      mapCursor += 1;
      const age = audioTime - event.t;
      if (age > 0.3) continue; // 跳转后的一批旧事件不算
      state.pulse = Math.max(state.pulse, 0.55 + 0.45 * event.strength);
      onsetCount += 1;
      state.gap = lastOnsetAudio > 0 ? Math.max(0, audioTime - lastOnsetAudio) : 0;
      lastOnsetAudio = audioTime;
      fired = true;
    }
    if (!fired) state.pulse = Math.max(0, state.pulse - dt / PULSE_DECAY);
    state.onsets = onsetCount;
    return;
  }

  // —— 没有拍点图时的兜底：实时谱通量检测 ——
  state.mode = "live";
  const flux = Math.max(0, energy - prevEnergy);
  prevEnergy = energy;

  // 自适应阈值：跟最近 ~1.2 秒的均值/方差比，避免整首歌音量一大就失效
  fluxRing.push(flux);
  if (fluxRing.length > FLUX_HISTORY) fluxRing.shift();
  let mean = 0;
  for (const v of fluxRing) mean += v;
  mean /= fluxRing.length;
  let variance = 0;
  for (const v of fluxRing) variance += (v - mean) * (v - mean);
  variance /= fluxRing.length;
  const threshold = mean + Math.sqrt(variance) * 1.1 + 0.008;

  const since = (nowMs - lastOnsetAt) / 1000;
  if (flux > threshold && energy > 0.03 && since > REFRACTORY) {
    lastOnsetAt = nowMs;
    onsetCount += 1;
    state.pulse = 1;
    state.gap = since;
  } else {
    state.pulse = Math.max(0, state.pulse - dt / PULSE_DECAY);
  }

  // 不对称包络：上升快、回落慢（mineradio 同一套 0.075 / 0.05）
  state.level += (energy - state.level) * (energy > state.level ? ATTACK : RELEASE);
  state.onsets = onsetCount;
}

/**
 * 将实时 FFT 512 频点按听觉对数聚合成 target.length 个平滑频段（0~1），
 * 复用已有 AnalyserNode，零额外音频上下文与零每帧堆分配。
 */
export function getSpectrumBands(target: Float32Array, active: boolean): boolean {
  const n = target.length;
  if (!n) return false;
  if (!active || !analyser || !bins || !context || context.state !== "running") {
    let any = false;
    for (let i = 0; i < n; i += 1) {
      target[i] *= 0.82;
      if (target[i] < 0.005) target[i] = 0;
      else any = true;
    }
    return any;
  }
  // 覆盖约 40Hz ~ 12kHz（bin 1 ~ 280），低中频分配更细，观感更贴合人声与鼓点
  const minBin = 1;
  const maxBin = Math.min(bins.length - 1, 260);
  const ratio = maxBin / minBin;
  for (let i = 0; i < n; i += 1) {
    const start = Math.floor(minBin * Math.pow(ratio, i / n));
    const end = Math.max(start + 1, Math.floor(minBin * Math.pow(ratio, (i + 1) / n)));
    let peak = 0;
    let avg = 0;
    for (let b = start; b < end && b < bins.length; b += 1) {
      const val = bins[b] / 255;
      avg += val;
      if (val > peak) peak = val;
    }
    avg /= Math.max(1, end - start);
    // 略微强调中高频的听感权重，同时保留低频厚重度
    const shaped = Math.min(1, (avg * 0.55 + peak * 0.45) * (0.9 + (i / n) * 0.35));
    const prev = target[i];
    target[i] = prev + (shaped - prev) * (shaped > prev ? 0.45 : 0.2);
  }
  return true;
}
