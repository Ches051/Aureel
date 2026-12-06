/**
 * 离线拍点图：把整首歌解码成波形，算低频包络 → 正向差分 → 自适应峰值，得到 {时间, 强度} 列表。
 * 播放时只用 audio.currentTime 与列表对表触发，**没有检测延迟**（mineradio 同思路）。
 */
export type BeatEvent = { t: number; strength: number };
export type BeatMap = { bpm: number; events: BeatEvent[]; duration: number };

/** 每 10ms 一格的包络 */
const HOP_HZ = 100;
/** 峰值最小间隔（秒）：低于这个的当同一次鼓点 */
const MIN_GAP = 0.18;
/** 整首歌最多保留多少个拍点，防止长曲内存爆掉 */
const MAX_EVENTS = 4000;

/** 离线拍点图大文件体积护栏：超过 6 MB 或无损 FLAC/WAV 自动交由零内存实时 AnalyserNode 检测，杜绝 ~90-150 MB 重复 PCM 解码峰值 */
const MAX_OFFLINE_BEATMAP_BYTES = 6 * 1024 * 1024;

export async function buildBeatMap(
  url: string,
  context: AudioContext,
  signal?: AbortSignal,
): Promise<BeatMap | null> {
  try {
    if (signal?.aborted) return null;
    if (/\.flac(\?|$)|\.wav(\?|$)/i.test(url)) return null;
    const response = await fetch(url, signal ? { signal } : undefined);
    if (!response.ok || signal?.aborted) return null;
    const ctype = (response.headers.get("content-type") || "").toLowerCase();
    const clen = Number(response.headers.get("content-length") || "0");
    if (
      ctype.includes("flac") ||
      ctype.includes("wav") ||
      (Number.isFinite(clen) && clen > MAX_OFFLINE_BEATMAP_BYTES)
    ) {
      try {
        await response.body?.cancel();
      } catch {
        /* ignore */
      }
      return null;
    }
    const bytes = await response.arrayBuffer();
    if (signal?.aborted || bytes.byteLength > MAX_OFFLINE_BEATMAP_BYTES) return null;
    const buffer = await context.decodeAudioData(bytes);
    if (signal?.aborted) return null;

    const data = buffer.getChannelData(0);
    const sampleRate = buffer.sampleRate;
    const hop = Math.max(1, Math.round(sampleRate / HOP_HZ));

    // 1) 低频包络：先做一个 ~40ms 的滑动平均当作低通
    const frames = Math.floor(data.length / hop);
    const rms = new Float32Array(frames);
    for (let f = 0; f < frames; f++) {
      let sum = 0;
      const start = f * hop;
      for (let i = 0; i < hop; i++) {
        const v = data[start + i] ?? 0;
        sum += v * v;
      }
      rms[f] = Math.sqrt(sum / hop);
    }
    const smoothed = new Float32Array(frames);
    const win = 4;
    for (let f = 0; f < frames; f++) {
      let sum = 0;
      let count = 0;
      for (let k = -win; k <= win; k++) {
        const idx = f + k;
        if (idx < 0 || idx >= frames) continue;
        sum += rms[idx];
        count += 1;
      }
      smoothed[f] = sum / Math.max(1, count);
    }

    // 2) 正向差分 = 谱通量的近似（起音才有值）
    const flux = new Float32Array(frames);
    for (let f = 1; f < frames; f++) flux[f] = Math.max(0, smoothed[f] - smoothed[f - 1]);

    // 3) 自适应阈值：1 秒窗口的均值 + 1.2 倍标准差
    const winFrames = HOP_HZ;
    const events: BeatEvent[] = [];
    let lastT = -1;
    let peak = 0;
    for (let f = 1; f < frames; f++) {
      const from = Math.max(0, f - winFrames);
      let mean = 0;
      for (let k = from; k < f; k++) mean += flux[k];
      mean /= Math.max(1, f - from);
      let variance = 0;
      for (let k = from; k < f; k++) variance += (flux[k] - mean) * (flux[k] - mean);
      variance /= Math.max(1, f - from);
      const threshold = mean + Math.sqrt(variance) * 1.2 + 0.004;
      const t = f / HOP_HZ;
      if (flux[f] > threshold && t - lastT > MIN_GAP) {
        // 强度：相对峰值归一，后面做视觉缩放用
        peak = Math.max(peak, flux[f]);
        events.push({ t, strength: flux[f] });
        lastT = t;
        if (events.length >= MAX_EVENTS) break;
      }
    }

    // 4) 用相邻拍点间隔估 BPM（只做展示/调试用）
    const gaps: number[] = [];
    for (let i = 1; i < events.length; i++) gaps.push(events[i].t - events[i - 1].t);
    gaps.sort((a, b) => a - b);
    const median = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0;
    const bpm = median > 0 ? Math.round(60 / median) : 0;

    // 5) 强度归一到 0..1
    const maxStrength = Math.max(1e-6, ...events.map((e) => e.strength));
    for (const event of events) event.strength = Math.min(1, event.strength / maxStrength);

    return { bpm, events, duration: buffer.duration };
  } catch (error) {
    console.warn("[beat] 拍点图生成失败", error);
    return null;
  }
}
