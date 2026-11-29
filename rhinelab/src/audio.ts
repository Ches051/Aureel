import { hasTypingBetween } from "./typing-rhythm";
import { TYPING_PCM, TYPING_SAMPLE_RATE } from "./typing-samples";
import { assetUrl } from "./asset-url";
export type Sound =
  | "page-open"
  | "page-close"
  | "ui-tick"
  | "brand"
  | "text-reveal"
  | "key"
  | "tick"
  | "column"
  | "open"
  | "confirm"
  | "back"
  | "scan"
  | "welcome"
  | "array"
  | "inspect"
  | "explode"
  | "assemble";
export type SoundScene = "boot" | "archive" | "detail" | "viewer";
export type AudioPreferences = {
  sound: boolean;
  music: boolean;
  soundVolume: number;
  musicVolume: number;
};
const STEMS = ["atmosphere", "motif", "pulse"] as const;
const LOOP_SECONDS = 160 / 3;
const noiseBuffers = new WeakMap<BaseAudioContext, AudioBuffer>();
const typingBuffers = new WeakMap<
  BaseAudioContext,
  { buffers: AudioBuffer[]; next: number }
>();
function typingSample(c: BaseAudioContext) {
  let bank = typingBuffers.get(c);
  if (!bank) {
    bank = {
      buffers: TYPING_PCM.map((encoded) => {
        const bytes = atob(encoded);
        const buffer = c.createBuffer(1, bytes.length / 2, TYPING_SAMPLE_RATE);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) {
          const word =
            bytes.charCodeAt(i * 2) | (bytes.charCodeAt(i * 2 + 1) << 8);
          data[i] = (word > 32767 ? word - 65536 : word) / 32768;
        }
        return buffer;
      }),
      next: 0,
    };
    typingBuffers.set(c, bank);
  }
  return bank.buffers[bank.next++ % bank.buffers.length];
}
const clamp = (x: number) =>
  Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0));
export const rampLevel = (
  param: AudioParam,
  value: number,
  now: number,
  seconds = 0.05,
) => {
  if (typeof param.cancelAndHoldAtTime === "function") {
    param.cancelAndHoldAtTime(now);
  } else {
    const held = param.value;
    param.cancelScheduledValues(now);
    param.setValueAtTime(held, now);
  }
  param.linearRampToValueAtTime(value, now + seconds);
};
export const BOOT_CUES: readonly { time: number; sound: Sound }[] = [
  { time: 9.16, sound: "brand" },
  { time: 11.84, sound: "confirm" },
  { time: 19.48, sound: "scan" },
  { time: 21.84, sound: "confirm" },
  { time: 22.76, sound: "welcome" },
  { time: 23.52, sound: "text-reveal" },
  { time: 25.04, sound: "text-reveal" },
  { time: 26.92, sound: "array" },
  { time: 30.68, sound: "open" },
  { time: 34.3, sound: "inspect" },
];

/** Shared by live playback and OfflineAudioContext verification. */
export function synthesizeSound(
  c: BaseAudioContext,
  destination: AudioNode,
  type: Sound,
  at: number,
  pan = 0,
) {
  const output = c.createGain(),
    stereo = c.createStereoPanner();
  stereo.pan.value = Math.max(-0.65, Math.min(0.65, pan));
  output.connect(stereo);
  stereo.connect(destination);
  const sources: AudioScheduledSourceNode[] = [];
  let remaining = 0,
    end = at;
  const connect = (
    source: AudioScheduledSourceNode,
    node: AudioNode,
    gain: number,
    delay: number,
    duration: number,
    attack = 0.006,
    preserveEnvelope = false,
  ) => {
    const env = c.createGain(),
      start = at + delay;
    if (preserveEnvelope) {
      // The reference excerpt already contains the impact envelope and edge fades.
      env.gain.setValueAtTime(gain, start);
    } else {
      env.gain.setValueAtTime(0, start);
      env.gain.linearRampToValueAtTime(
        gain,
        start + Math.min(attack, duration * 0.3),
      );
      env.gain.exponentialRampToValueAtTime(0.00001, start + duration);
      env.gain.linearRampToValueAtTime(0, start + duration + 0.012);
    }
    node.connect(env);
    env.connect(output);
    sources.push(source);
    remaining++;
    source.onended = () => {
      source.disconnect();
      node.disconnect();
      env.disconnect();
      if (--remaining === 0) {
        output.disconnect();
        stereo.disconnect();
      }
    };
    source.start(start);
    source.stop(start + duration + 0.015);
    end = Math.max(end, start + duration + 0.015);
  };
  const tone = (
    f: number,
    to: number,
    gain: number,
    duration: number,
    delay = 0,
    attack = 0.006,
  ) => {
    const osc = c.createOscillator();
    osc.frequency.setValueAtTime(f, at + delay);
    osc.frequency.exponentialRampToValueAtTime(to, at + delay + duration);
    connect(osc, osc, gain, delay, duration, attack);
  };
  const air = (
    f: number,
    to: number,
    gain: number,
    duration: number,
    delay = 0,
    attack = 0.008,
  ) => {
    let buffer = noiseBuffers.get(c);
    if (!buffer) {
      buffer = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      const data = buffer.getChannelData(0);
      let seed = 773;
      for (let i = 0; i < data.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        data[i] = seed / 2147483648 - 1;
      }
      noiseBuffers.set(c, buffer);
    }
    const src = c.createBufferSource(),
      filter = c.createBiquadFilter();
    src.buffer = buffer;
    filter.type = "bandpass";
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(f, at + delay);
    filter.frequency.exponentialRampToValueAtTime(to, at + delay + duration);
    src.connect(filter);
    connect(src, filter, gain, delay, duration, attack);
  };
  // A thin glass plate: a fast contact transient excites unequal modes.
  // Upper modes fade first, leaving a small, clear body instead of a long bell.
  const glass = (
    fundamental: number,
    gain: number,
    decay: number,
    delay = 0,
  ) => {
    const modes = [
      [1, 1, 1],
      [1.47, 0.39, 0.66],
      [2.09, 0.21, 0.4],
      [2.73, 0.095, 0.25],
      [3.86, 0.035, 0.15],
    ];
    for (const [ratio, amplitude, damping] of modes) {
      const frequency = fundamental * ratio;
      if (frequency > Math.min(8500, c.sampleRate * 0.42)) continue;
      tone(
        frequency,
        frequency,
        gain * amplitude,
        decay * damping,
        delay,
        0.0012,
      );
    }
    // 去除高频白噪声起振，保留纯净通透的玻璃/钟片谐波（避免任何底噪/沙沙感）
  };
  switch (type) {
    case "page-open":
      tone(360, 480, 0.028, 0.14, 0, 0.014);
      tone(960, 960, 0.008, 0.07, 0.055, 0.01);
      break;
    case "page-close":
      tone(420, 280, 0.024, 0.12, 0, 0.01);
      break;
    case "ui-tick":
      tone(820, 820, 0.02, 0.046, 0, 0.003);
      break;
    case "brand":
      tone(146.83, 146.83, 0.036, 0.68, 0, 0.08);
      tone(293.66, 293.66, 0.028, 0.58, 0.07, 0.07);
      tone(440, 440, 0.02, 0.5, 0.17, 0.055);
      break;
    case "text-reveal":
      tone(1050, 1050, 0.011, 0.052, 0, 0.005);
      break;
    case "key": {
      const source = c.createBufferSource();
      source.buffer = typingSample(c);
      connect(source, source, 0.18, 0, source.buffer.duration, 0, true);
      break;
    }
    case "tick":
      glass(1680, 0.056, 0.22);
      break;
    case "column":
      glass(1280, 0.058, 0.28);
      glass(2050, 0.015, 0.16, 0.045);
      break;
    case "open":
      glass(1150, 0.062, 0.52);
      glass(2180, 0.022, 0.32, 0.16);
      break;
    case "confirm":
      tone(640, 640, 0.034, 0.09, 0, 0.008);
      tone(960, 960, 0.022, 0.14, 0.095, 0.009);
      break;
    case "back":
      glass(1120, 0.058, 0.2);
      tone(560, 560, 0.011, 0.09, 0.025, 0.002);
      break;
    case "scan":
      for (let i = 0; i < 4; i++)
        tone(760, 760, 0.022, 0.06, i * 0.19 + 0.15, 0.007);
      break;
    case "welcome":
      [293.66, 440, 659.25, 739.99].forEach((f, i) =>
        tone(f, f, 0.03, 1.45, i * 0.095, 0.05),
      );
      break;
    case "array":
      for (let i = 0; i < 5; i++)
        glass(1180 + i * 170, 0.038 - i * 0.004, 0.28, 0.05 + i * 0.105);
      break;
    case "inspect":
      tone(1120, 1120, 0.024, 0.05, 0, 0.005);
      tone(1120, 1120, 0.016, 0.05, 0.11, 0.005);
      break;
    case "explode":
      [1220, 1680, 2260].forEach((f, i) =>
        glass(f, 0.048 - i * 0.008, 0.36 - i * 0.05, i * 0.115),
      );
      break;
    case "assemble":
      [2260, 1680, 1220].forEach((f, i) =>
        glass(f, 0.032 + i * 0.007, 0.18, i * 0.095),
      );
      break;
  }
  return {
    end,
    stop(now: number) {
      rampLevel(output.gain, 0, now, 0.018);
      for (const source of sources) {
        try {
          source.stop(now + 0.02);
        } catch {
          /* already ended */
        }
      }
    },
  };
}

export class TerminalAudio {
  private prefs: AudioPreferences = {
    sound: false,
    music: false,
    soundVolume: 0.55,
    musicVolume: 0.5,
  };
  private context?: AudioContext;
  private effects?: GainNode;
  private musicBus?: GainNode;
  private duck?: GainNode;
  private stemGains: GainNode[] = [];
  private buffers?: AudioBuffer[];
  private loading?: Promise<void>;
  private fetching?: Promise<ArrayBuffer[]>;
  private musicData?: ArrayBuffer[];
  private tracks: AudioBufferSourceNode[] = [];
  private voices: ReturnType<typeof synthesizeSound>[] = [];
  private lastSound = new Map<Sound, number>();
  private scene: SoundScene = "boot";
  private offset = 0;
  private startedAt = 0;
  private unlocked = false;
  private disposed = false;
  private bootTime: number | null = null;
  private error = "";
  private requestId = 0;
  private suspension: Promise<void> = Promise.resolve();
  private bootMix = -1;
  private playedKeys = 0;
  private entryPending = false;
  private hostPaused = false;
  private idleSuspendTimer: number | null = null;
  setHostPaused(paused: boolean) {
    this.hostPaused = paused;
    if (paused) this.hide();
    else this.visibility();
  }
  constructor() {
    document.addEventListener("pointerdown", this.gesture, { capture: true });
    document.addEventListener("keydown", this.gesture, { capture: true });
    document.addEventListener("visibilitychange", this.visibility);
    window.addEventListener("pagehide", this.hide);
    window.addEventListener("pageshow", this.visibility);
  }
  private clearIdleSuspend() {
    if (this.idleSuspendTimer !== null) {
      window.clearTimeout(this.idleSuspendTimer);
      this.idleSuspendTimer = null;
    }
  }
  private scheduleIdleSuspend(delayMs = 360) {
    this.clearIdleSuspend();
    if (!this.context || this.disposed) return;
    this.idleSuspendTimer = window.setTimeout(() => {
      this.idleSuspendTimer = null;
      const c = this.context;
      if (!c || this.disposed || c.state !== "running") return;
      const now = c.currentTime;
      const stillPlaying = this.voices.some((v) => v.end > now + 0.02);
      if (stillPlaying) {
        this.scheduleIdleSuspend(280);
        return;
      }
      this.suspension = c.suspend().catch(() => {});
    }, Math.max(120, delayMs));
  }
  private gesture = () => {
    if (this.entryPending) return;
    this.unlocked = true;
    // 不在普通点击时常驻唤醒声卡流，避免 Windows 蓝牙/高敏耳机持续出现硬件底噪；
    // 仅在真正播放交互音效时按需唤醒并在播完后自动挂起。
  };
  holdForEntry() {
    this.entryPending = true;
  }
  releaseEntry() {
    this.entryPending = false;
  }
  cancelEntry() {
    this.hide();
  }
  async unlock() {
    this.unlocked = true;
    if (!this.prefs.sound) return true;
    await this.activate();
    const ok = this.context?.state === "running";
    if (ok) this.scheduleIdleSuspend(260);
    return ok;
  }
  // 背景三轨环境音已移除：保留空操作兼容接口，不再拉取/解码无用音轨
  prepareMusic() {
    return Promise.resolve([] as ArrayBuffer[]);
  }
  restartBoot() {
    this.stopEffects();
    this.bootTime = 6.76;
    this.bootMix = -1;
  }
  private hide = () => {
    this.requestId++;
    this.clearIdleSuspend();
    this.stopMusic();
    this.stopEffects();
    this.suspension =
      this.context?.suspend().catch(() => {}) ?? Promise.resolve();
  };
  private visibility = () => {
    this.bootTime = null;
    if (document.hidden) this.hide();
    // 切回前台时不常驻唤醒 AudioContext，等待实际触发音效时再按需唤醒
  };
  configure(prefs: AudioPreferences) {
    this.prefs = {
      sound: !!prefs.sound,
      music: false,
      soundVolume: clamp(prefs.soundVolume),
      musicVolume: clamp(prefs.musicVolume),
    };
    if (this.context) {
      rampLevel(
        this.effects!.gain,
        this.prefs.sound ? this.prefs.soundVolume : 0,
        this.context.currentTime,
      );
      rampLevel(this.musicBus!.gain, 0, this.context.currentTime, 0.12);
    }
    if (!this.prefs.sound) {
      this.stopEffects();
      this.hide();
    }
  }
  private createContext() {
    const c = (this.context = new AudioContext()),
      master = c.createGain();
    // 移除高压缩比 DynamicsCompressor，杜绝空闲噪声抬升与瞬态泵浦感
    master.gain.value = 0.78;
    this.effects = c.createGain();
    this.musicBus = c.createGain();
    this.duck = c.createGain();
    this.effects.gain.value = this.prefs.sound ? this.prefs.soundVolume : 0;
    this.musicBus.gain.value = 0;
    this.effects.connect(master);
    this.musicBus.connect(this.duck);
    this.duck.connect(master);
    master.connect(c.destination);
    this.stemGains = STEMS.map(() => {
      const gain = c.createGain();
      gain.gain.value = 0;
      gain.connect(this.musicBus!);
      return gain;
    });
    this.mixScene();
    return c;
  }
  private async activate() {
    if (
      this.disposed ||
      this.hostPaused ||
      document.hidden ||
      !this.unlocked ||
      !this.prefs.sound
    )
      return;
    const id = ++this.requestId;
    try {
      const c = this.context ?? this.createContext();
      const resume = c.state === "running" ? Promise.resolve() : c.resume();
      await Promise.all([this.suspension, resume]);
      if (id !== this.requestId || this.disposed || document.hidden) return;
      if (c.state !== "running") return;
    } catch (e) {
      this.error = e instanceof Error ? e.message : "Audio unavailable";
    }
  }
  private loadMusic(c: AudioContext) {
    if (this.buffers) return Promise.resolve();
    this.loading ??= this.prepareMusic()
      .then(data => Promise.all(data.map(bytes => c.decodeAudioData(bytes.slice(0)))))
      .then((buffers) => {
        this.buffers = buffers;
        this.error = "";
      })
      .finally(() => {
        this.loading = undefined;
      });
    return this.loading;
  }
  private startMusic() {
    const c = this.context;
    if (
      !c ||
      c.state !== "running" ||
      !this.buffers ||
      this.hostPaused ||
      this.tracks.length ||
      !this.prefs.music ||
      this.disposed ||
      document.hidden
    )
      return;
    this.startedAt = c.currentTime + 0.04;
    this.tracks = this.buffers.map((buffer, i) => {
      const src = c.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.loopStart = 0;
      src.loopEnd = Math.min(LOOP_SECONDS, buffer.duration);
      src.connect(this.stemGains[i]);
      src.start(this.startedAt, this.offset % src.loopEnd);
      return src;
    });
    this.musicBus!.gain.cancelScheduledValues(c.currentTime);
    this.musicBus!.gain.setValueAtTime(0, c.currentTime);
    this.musicBus!.gain.linearRampToValueAtTime(
      this.prefs.musicVolume,
      c.currentTime + 1.2,
    );
  }
  private stopMusic() {
    const c = this.context;
    if (!c || !this.tracks.length) return;
    this.offset =
      (this.offset + Math.max(0, c.currentTime - this.startedAt)) %
      LOOP_SECONDS;
    this.tracks.forEach((track, i) => {
      const fade = c.createGain();
      track.disconnect();
      track.connect(fade);
      fade.connect(this.stemGains[i]);
      fade.gain.setValueAtTime(1, c.currentTime);
      fade.gain.linearRampToValueAtTime(0, c.currentTime + 0.06);
      track.stop(c.currentTime + 0.07);
      track.onended = () => {
        track.disconnect();
        fade.disconnect();
      };
    });
    this.tracks = [];
  }
  private stopEffects() {
    if (this.context)
      this.voices.forEach((v) => v.stop(this.context!.currentTime));
    this.voices = [];
    this.lastSound.clear();
  }
  setScene(scene: SoundScene) {
    if (this.scene === scene) return;
    this.scene = scene;
    this.bootTime = null;
    this.bootMix = -1;
    this.stopEffects();
    this.mixScene();
  }
  private mixScene() {
    if (!this.context) return;
    const gains = {
      boot: [0.48, 0.32, 0.18],
      archive: [0.9, 0.72, 0.65],
      detail: [0.72, 0.36, 0.12],
      viewer: [0.8, 0.24, 0.28],
    }[this.scene];
    this.stemGains.forEach((g, i) =>
      rampLevel(g.gain, gains[i], this.context!.currentTime, 1.1),
    );
  }
  play(type: Sound = "tick", pan = 0) {
    if (
      !this.prefs.sound ||
      this.prefs.soundVolume <= 0 ||
      this.hostPaused ||
      !this.unlocked ||
      document.hidden ||
      this.disposed
    )
      return;
    const c = this.context ?? this.createContext();
    this.clearIdleSuspend();
    if (c.state !== "running") {
      void c.resume().then(() => {
        if (this.disposed || this.hostPaused || document.hidden || !this.prefs.sound) return;
        this.emitVoice(c, type, pan);
      }).catch(() => {});
      return;
    }
    this.emitVoice(c, type, pan);
  }
  private emitVoice(c: AudioContext, type: Sound, pan: number) {
    const now = c.currentTime,
      interval =
        type === "key"
          ? 0.024
          : type === "tick" || type === "column"
            ? 0.055
            : 0.12;
    if (now - (this.lastSound.get(type) ?? -Infinity) < interval) return;
    this.lastSound.set(type, now);
    this.voices = this.voices.filter((v) => v.end > now);
    if (this.voices.length >= 10) this.voices.shift()!.stop(now);
    const voice = synthesizeSound(c, this.effects!, type, now + 0.004, pan);
    this.voices.push(voice);
    if (this.prefs.soundVolume > 0) window.dispatchEvent(new CustomEvent("rhine-local-sound", {
      detail: { until: performance.now() / 1000 + Math.max(0, voice.end - now) + .2 },
    }));
    if (type === "key") this.playedKeys++;
    const tailMs = Math.max(320, Math.ceil((voice.end - now) * 1000) + 260);
    this.scheduleIdleSuspend(tailMs);
  }
  updateBoot(appTime: number, frozen = false) {
    const time = appTime + 5;
    const previous = this.bootTime;
    this.bootTime = time;
    const phase = time < 22.76 ? 0 : time < 26.92 ? 1 : time < 34.3 ? 2 : 3;
    if (phase !== this.bootMix && this.context) {
      this.bootMix = phase;
      const gains = [
        [0.48, 0.32, 0.18],
        [0.68, 0.55, 0.32],
        [0.9, 0.72, 0.65],
        [0.72, 0.36, 0.12],
      ][phase];
      this.stemGains.forEach((g, i) =>
        rampLevel(g.gain, gains[i], this.context!.currentTime, 0.9),
      );
    }
    if (
      frozen ||
      previous === null ||
      time < previous ||
      time - previous > 0.3
    ) {
      this.stopEffects();
      return;
    }
    for (const cue of BOOT_CUES)
      if (cue.time > previous && cue.time <= time) this.play(cue.sound);
    if (hasTypingBetween(previous, time)) this.play("key");
  }
  stats() {
    return {
      state: this.context?.state ?? "locked",
      scene: this.scene,
      tracks: this.tracks.length,
      voices: this.voices.filter(
        (v) => v.end > (this.context?.currentTime ?? 0),
      ).length,
      loaded: !!this.buffers,
      playedKeys: this.playedKeys,
      error: this.error,
      preferences: { ...this.prefs },
    };
  }
  dispose() {
    this.disposed = true;
    this.requestId++;
    this.clearIdleSuspend();
    this.stopMusic();
    this.stopEffects();
    document.removeEventListener("pointerdown", this.gesture, true);
    document.removeEventListener("keydown", this.gesture, true);
    document.removeEventListener("visibilitychange", this.visibility);
    window.removeEventListener("pagehide", this.hide);
    window.removeEventListener("pageshow", this.visibility);
    void this.context?.close();
  }
}
