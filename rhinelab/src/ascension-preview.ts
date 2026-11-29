import { createAscensionStage } from "./immersive/ascension/ascension-stage";
import {
  ALL_ASCENSION_FORMS,
  ASCENSION_FORM_META,
} from "./immersive/ascension/ascension-layouts";
import type { AscensionFormSetting } from "./immersive/ascension/ascension-types";
import type { StageLine } from "./immersive/lyric-stage.js";

declare global {
  interface Window {
    __frameReady?: boolean;
    __ascensionStage?: ReturnType<typeof createAscensionStage>;
    __setDemoState?: (opts: {
      t?: number;
      form?: AscensionFormSetting;
      track?: "reminder" | "cjk";
      light?: boolean;
      morphFrom?: string;
      morphTo?: string;
      morphU?: number;
    }) => void;
  }
}

// Poetic Chinese demo lyrics mapped cleanly onto Reminder's exact authentic rhythm & timestamps
// so the user can test BOTH Reminder English word-sync AND Chinese vertical stele + CJK stroke morph!
const CJK_SACRED_LINES_TEXT = [
  "星穹垂落无尽光尘",
  "旧日碑铭于云海深处苏醒",
  "每一缕微声都化作阶梯",
  "拾级而上，走向遥远圣渊",
  "风穿过寂静长廊，金辉轻洒",
  "言灵交错",
  "残缺笔锋在星火间悄然补全",
  "神殿拱顶映出千重浮阶",
  "我们踏过昨日的诗句与回响",
  "盘旋星塔直抵苍穹极处",
  "光羽自虚空缓缓升腾",
  "圣歌回荡于天地之间",
  "不问尽头，只向微光前行",
  "繁星织就漫长归途",
  "月白与暖金在雾霭中交融",
  "旧词化阶，新铭启封",
  "神性潜藏于寂静与留白",
  "一步，一印，一重天",
  "长风卷起古卷残墨",
  "万千笔画如星河旋流重组",
  "圣道尽头日冕轻旋",
  "所有走过的路皆成光辉",
  "沉入云海的誓言再度发亮",
  "此去登神，永无止境",
];

function buildCjkLinesFromReminder(reminderLines: StageLine[]): StageLine[] {
  return reminderLines.map((line, i) => {
    const text = CJK_SACRED_LINES_TEXT[i % CJK_SACRED_LINES_TEXT.length];
    const chars = Array.from(text);
    const dur = Math.max(0.8, line.endTime - line.startTime);
    const step = dur / Math.max(1, chars.length);
    return {
      startTime: line.startTime,
      endTime: line.endTime,
      fullText: text,
      isWordSynced: true,
      words: chars.map((ch, ci) => ({
        text: ch,
        startTime: line.startTime + ci * step,
        endTime: line.startTime + (ci + 1) * step,
      })),
    };
  });
}

const DARK_THEME = {
  ink: "#fbf4e6",
  accent: "#e5c185",
  dim: "#b8a78f",
  lightSurface: false,
};

const LIGHT_THEME = {
  ink: "#221a13",
  accent: "#a87630",
  dim: "#7a6955",
  lightSurface: true,
};

async function boot() {
  const host = document.getElementById("stage-host")!;
  const audio = document.getElementById("au") as HTMLAudioElement;
  const playBtn = document.getElementById("play-btn") as HTMLButtonElement;
  const seekEl = document.getElementById("seek") as HTMLInputElement;
  const clockEl = document.getElementById("clock")!;
  const telemetryEl = document.getElementById("telemetry")!;
  const themeBtn = document.getElementById("theme-toggle") as HTMLButtonElement;
  const morphNowBtn = document.getElementById("morph-now-btn") as HTMLButtonElement;
  const formPillsEl = document.getElementById("form-pills")!;
  const lightSlider = document.getElementById("s-light") as HTMLInputElement;
  const bgSlider = document.getElementById("s-bg") as HTMLInputElement;
  const veilSlider = document.getElementById("s-veil") as HTMLInputElement;

  const qs = new URLSearchParams(location.search);
  const captureMode = qs.has("t");
  if (captureMode) document.body.classList.add("is-capture");

  const initialLight = qs.get("theme") === "light";
  if (initialLight) document.documentElement.dataset.light = "true";

  // Wait briefly for web fonts (Cinzel + Playfair + Noto Serif SC) so typography bakes razor-sharp
  try {
    await Promise.race([
      document.fonts.ready,
      new Promise((r) => setTimeout(r, 1400)),
    ]);
  } catch {
    /* ignore */
  }

  const reminderData = (await (await fetch("/lyrics/reminder.json")).json()) as {
    lines: StageLine[];
  };
  const reminderLines: StageLine[] = reminderData.lines.map((l) => ({
    ...l,
    isWordSynced: Boolean(l.words && l.words.length > 0),
  }));
  const cjkLines = buildCjkLinesFromReminder(reminderLines);

  const stage = createAscensionStage(host, {
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: Math.min(2, window.devicePixelRatio || 1),
    theme: initialLight ? LIGHT_THEME : DARK_THEME,
    fontFamily: '"Cinzel", "Playfair Display", "Noto Serif SC", Georgia, serif',
    transparent: false,
    lyricScale: 1.0,
  });
  window.__ascensionStage = stage;

  let activeTrack: "reminder" | "cjk" = qs.get("track") === "cjk" ? "cjk" : "reminder";
  let isLight = initialLight;
  stage.setLines(activeTrack === "cjk" ? cjkLines : reminderLines, true);

  const qsForm = qs.get("form") as AscensionFormSetting | null;
  if (qsForm && (qsForm === "auto" || ALL_ASCENSION_FORMS.includes(qsForm))) {
    stage.setMotionParams({ form: qsForm });
  }

  // Real-time WebAudio analyser (connected lazily on user gesture!)
  let audioCtx: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let freqData: Uint8Array<ArrayBuffer> | null = null;
  let prevEnergy = 0;

  function ensureAnalyser() {
    if (audioCtx) {
      if (audioCtx.state === "suspended") void audioCtx.resume();
      return;
    }
    try {
      audioCtx = new AudioContext();
      const src = audioCtx.createMediaElementSource(audio);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.82;
      src.connect(analyser);
      analyser.connect(audioCtx.destination);
      freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    } catch {
      /* fallback synthetic pulse */
    }
  }

  function sampleAudio(t: number) {
    if (analyser && freqData && !audio.paused) {
      analyser.getByteFrequencyData(freqData);
      let bass = 0;
      let mid = 0;
      for (let i = 1; i <= 8; i += 1) bass += freqData[i];
      for (let i = 9; i <= 36; i += 1) mid += freqData[i];
      const level = Math.min(1, (bass / (8 * 255)) * 0.65 + (mid / (28 * 255)) * 0.5);
      const pulse = Math.max(0, Math.min(1, (level - prevEnergy) * 4.5));
      prevEnergy = prevEnergy * 0.85 + level * 0.15;
      return { level, pulse, vocal: Math.min(1, mid / (28 * 210)) };
    }
    // Gentle deterministic sacred breathing for static/capture inspection
    const beat = Math.pow(Math.max(0, Math.sin(t * 2.6)), 3) * 0.25;
    return { level: 0.38 + beat, pulse: beat * 0.6, vocal: 0.45 };
  }

  function fmtTime(sec: number): string {
    const m = Math.floor(sec / 60);
    const s = (sec % 60).toFixed(1).padStart(4, "0");
    return `${String(m).padStart(2, "0")}:${s}`;
  }

  function syncButtons() {
    const curForm = stage.getMotionParams().form;
    formPillsEl.querySelectorAll<HTMLButtonElement>("[data-form]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.form === curForm));
    });
    document.querySelectorAll<HTMLButtonElement>("[data-track]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.dataset.track === activeTrack));
    });
    themeBtn.setAttribute("aria-pressed", String(isLight));
    themeBtn.textContent = isLight ? "切换暗夜圣殿" : "切换白昼圣堂";
  }

  // Deterministic capture mode: ?t=42.5&form=helix&track=cjk&morphTo=colonnade&morphOffset=1.4
  if (captureMode) {
    const t = parseFloat(qs.get("t") || "20");
    const morphTo = qs.get("morphTo") as AscensionFormSetting | null;
    const morphOffset = parseFloat(qs.get("morphOffset") || "0");
    if (morphTo && morphTo !== "auto" && ALL_ASCENSION_FORMS.includes(morphTo)) {
      // Pre-render at t - morphOffset on initial form, then switch to trigger real 3.2s constellation morph!
      stage.render(Math.max(0, t - morphOffset), sampleAudio(Math.max(0, t - morphOffset)));
      stage.setMotionParams({ form: morphTo });
      stage.render(t, sampleAudio(t));
    } else {
      // Warm 2 frames so textures & smooth audio settle cleanly
      stage.render(Math.max(0, t - 0.016), sampleAudio(t));
      stage.render(t, sampleAudio(t));
    }
    window.__frameReady = true;
    return;
  }

  // Interactive playback + manual time clock when paused so 3.2s manual form morphs STILL animate smoothly!
  let pausedMorphClock = 0;
  let lastWall = performance.now();
  let demoTime = 11.4; // Start right as first vocal rises!
  audio.currentTime = demoTime;

  function togglePlay() {
    ensureAnalyser();
    if (audio.paused) {
      void audio.play();
      playBtn.textContent = "⏸ 暂停";
    } else {
      audio.pause();
      playBtn.textContent = "▶ 播放";
    }
  }

  playBtn.addEventListener("click", togglePlay);
  seekEl.addEventListener("input", () => {
    const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 219;
    const target = (Number(seekEl.value) / 1000) * dur;
    audio.currentTime = target;
    demoTime = target;
  });

  formPillsEl.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-form]");
    const next = btn?.dataset.form as AscensionFormSetting | undefined;
    if (!next) return;
    stage.setMotionParams({ form: next });
    pausedMorphClock = 3.4;
    syncButtons();
  });

  morphNowBtn.addEventListener("click", () => {
    const cur = stage.getDebugState().activeForm;
    const idx = ALL_ASCENSION_FORMS.indexOf(cur);
    const next = ALL_ASCENSION_FORMS[(idx + 1) % ALL_ASCENSION_FORMS.length];
    stage.setMotionParams({ form: next });
    pausedMorphClock = 3.4;
    syncButtons();
  });

  document.querySelectorAll<HTMLButtonElement>("[data-track]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.track as "reminder" | "cjk";
      if (next === activeTrack) return;
      activeTrack = next;
      stage.setLines(activeTrack === "cjk" ? cjkLines : reminderLines, true);
      syncButtons();
    });
  });

  themeBtn.addEventListener("click", () => {
    isLight = !isLight;
    document.documentElement.dataset.light = isLight ? "true" : "false";
    stage.setAppearance({ theme: isLight ? LIGHT_THEME : DARK_THEME });
    syncButtons();
  });

  lightSlider.addEventListener("input", () => {
    stage.setMotionParams({ sacredLight: parseFloat(lightSlider.value) });
  });
  bgSlider.addEventListener("input", () => {
    stage.setMotionParams({ backdropGlyphs: parseFloat(bgSlider.value) });
  });
  veilSlider.addEventListener("input", () => {
    stage.setMotionParams({ veilSoftness: parseFloat(veilSlider.value) });
  });

  window.addEventListener("keydown", (e) => {
    if (e.code === "Space") {
      e.preventDefault();
      togglePlay();
    } else if (e.code === "ArrowRight") {
      audio.currentTime = Math.min((audio.duration || 219) - 0.2, audio.currentTime + 5);
      demoTime = audio.currentTime;
    } else if (e.code === "ArrowLeft") {
      audio.currentTime = Math.max(0, audio.currentTime - 5);
      demoTime = audio.currentTime;
    }
  });

  window.addEventListener("resize", () => {
    stage.setSize(window.innerWidth, window.innerHeight, Math.min(2, window.devicePixelRatio || 1));
  });

  syncButtons();

  function tick(now: number) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastWall) / 1000));
    lastWall = now;

    if (!audio.paused) {
      demoTime = audio.currentTime;
    } else if (pausedMorphClock > 0) {
      pausedMorphClock = Math.max(0, pausedMorphClock - dt);
      demoTime += dt * 0.95; // Gently advance clock while previewing 3.2s morph when paused!
    }

    stage.render(demoTime, sampleAudio(demoTime));

    const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 219;
    clockEl.textContent = `${fmtTime(demoTime)} / ${fmtTime(dur)}`;
    if (!seekEl.matches(":active")) {
      seekEl.value = String(Math.round((demoTime / dur) * 1000));
    }
    const dbg = stage.getDebugState();
    const fMeta = ASCENSION_FORM_META[dbg.activeForm];
    const morphNote = dbg.morphU < 0.99 ? ` · 星河重组 ${Math.round(dbg.morphU * 100)}%` : "";
    telemetryEl.textContent = `${fMeta.name} · 第 ${Math.max(1, Math.floor(dbg.climb) + 1)} 阶 · 版式 ${dbg.activeLayout}${morphNote}`;

    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

void boot();
