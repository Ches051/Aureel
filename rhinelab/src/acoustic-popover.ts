/**
 * Aureel 声学工作台浮层控制器（10 段实时频响曲线 EQ · 防炸耳响度均衡 · 交叉淡化 · 倍速 · 输出设备）
 * 仅在展开期间运行轻量化 Canvas rAF，关闭即刻停帧，零后台内存与 CPU 占用。
 */
import "./acoustic-popover.css";
import { getSpectrumBands } from "./audio-analyser";
import {
  EQ_FREQS,
  EQ_LABELS,
  EQ_MAX_DB,
  EQ_MIN_DB,
  SPEED_OPTIONS,
  applyEqPreset,
  computeEqResponseCurve,
  deleteCustomEqPreset,
  getAcousticSettings,
  getAllEqPresets,
  getBuiltinEqPresets,
  getCustomEqPresets,
  listAudioOutputDevices,
  onAcousticSettingsChange,
  renameCustomEqPreset,
  resetEqBands,
  saveCustomEqPreset,
  setAcousticPlaybackRate,
  setAcousticPreservesPitch,
  setAudioOutputDevice,
  setCrossfadeSec,
  setEqBandGain,
  setEqEnabled,
  setLoudnessEnabled,
  updateCustomEqPreset,
  type AcousticSettings,
  type EqPreset,
} from "./audio-dsp";
import { escapeHtml } from "./html";

export interface AcousticPopoverHooks {
  onBeforeOpen: () => void;
  onTickSound?: () => void;
  onNotify?: (msg: string) => void;
}

const CURVE_POINTS = 140;
const LOG_MIN = Math.log2(22);
const LOG_MAX = Math.log2(20500);
const CURVE_FREQS = new Float32Array(new ArrayBuffer(CURVE_POINTS * 4));
for (let i = 0; i < CURVE_POINTS; i += 1) {
  const t = i / (CURVE_POINTS - 1);
  CURVE_FREQS[i] = Math.pow(2, LOG_MIN + (LOG_MAX - LOG_MIN) * t);
}
const CURVE_DB = new Float32Array(new ArrayBuffer(CURVE_POINTS * 4));
const SPEC_BANDS = new Float32Array(new ArrayBuffer(40 * 4));

// 预设缩略曲线固定 24 点对数频率采样（零重复分配）
const SPARK_POINTS = 24;
const SPARK_FREQS = new Float32Array(new ArrayBuffer(SPARK_POINTS * 4));
for (let i = 0; i < SPARK_POINTS; i += 1) {
  const t = i / (SPARK_POINTS - 1);
  SPARK_FREQS[i] = Math.pow(2, LOG_MIN + (LOG_MAX - LOG_MIN) * t);
}
const SPARK_DB = new Float32Array(new ArrayBuffer(SPARK_POINTS * 4));

const CLOSE_SVG = `<svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M2.2 2.2L9.8 9.8M9.8 2.2L2.2 9.8"/></svg>`;
const CHEVRON_SVG = `<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.6L6 7.6L9 4.6"/></svg>`;
const CHECK_SVG = `<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.4 6.2L4.9 8.7L9.7 3.6"/></svg>`;
const EDIT_SVG = `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M11.2 2.4a1.6 1.6 0 0 1 2.3 2.3L6 12.2l-3.1.8.8-3.1z"/></svg>`;
const TRASH_SVG = `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.8 4.4h10.4"/><path d="M6.2 2.5h3.6"/><path d="M4.2 4.4l.7 8.4a1.2 1.2 0 0 0 1.2 1.1h3.8a1.2 1.2 0 0 0 1.2-1.1l.7-8.4"/><path d="M6.8 7.1v4M9.2 7.1v4"/></svg>`;
const ICO_DEFAULT_SVG = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M2.6 6.2h2.5l3.2-2.6v8.8L5.1 9.8H2.6a.8.8 0 0 1-.8-.8V7a.8.8 0 0 1 .8-.8z"/><path d="M11 5.6a3.4 3.4 0 0 1 0 4.8"/><path d="M13 3.9a5.8 5.8 0 0 1 0 8.2"/></svg>`;
const ICO_HEADPHONES_SVG = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M2.6 9.5V8a5.4 5.4 0 0 1 10.8 0v1.5"/><rect x="2.1" y="8.8" width="2.7" height="4.4" rx="1.2"/><rect x="11.2" y="8.8" width="2.7" height="4.4" rx="1.2"/></svg>`;
const ICO_MONITOR_SVG = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2.6" width="12" height="8.4" rx="1.6"/><path d="M5.6 13.4h4.8M8 11v2.4"/></svg>`;
const ICO_SPEAKER_SVG = `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="2" width="9" height="12" rx="1.8"/><circle cx="8" cy="5.3" r="1"/><circle cx="8" cy="10.2" r="2.2"/></svg>`;

function buildPresetSparklineSvg(gains: readonly number[]): string {
  computeEqResponseCurve(SPARK_FREQS, SPARK_DB, gains);
  const w = 52;
  const h = 20;
  const padY = 2.5;
  const pts: string[] = [];
  for (let i = 0; i < SPARK_POINTS; i += 1) {
    const x = (i / (SPARK_POINTS - 1)) * w;
    const clamped = Math.max(EQ_MIN_DB, Math.min(EQ_MAX_DB, SPARK_DB[i]));
    const t = (EQ_MAX_DB - clamped) / (EQ_MAX_DB - EQ_MIN_DB);
    const y = padY + t * (h - padY * 2);
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  return (
    `<svg class="ac-spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">` +
    `<line x1="0" y1="${(h / 2).toFixed(1)}" x2="${w}" y2="${(h / 2).toFixed(1)}" class="ac-spark-zero"/>` +
    `<polyline points="${pts.join(" ")}" class="ac-spark-line"/>` +
    `</svg>`
  );
}

function cleanDeviceLabel(raw: string): string {
  const cleaned = (raw || "")
    .replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, "")
    .replace(/^(默认|通信|Default|Communications)\s*[-–—]\s*/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return cleaned || "系统默认输出";
}

function deviceIconSvg(label: string, deviceId: string): string {
  if (!deviceId) return ICO_DEFAULT_SVG;
  if (/headphone|headset|earbud|airpods|buds|pods|sony wh|wh-1000|bose|sennheiser|beats|耳机|耳麦|蓝牙|bluetooth|hands-free/i.test(label)) {
    return ICO_HEADPHONES_SVG;
  }
  if (/monitor|display|hdmi|dp|nvidia|amd high definition|intel.*display|lg |dell |asus |aoc |benq |viewsonic|samsung|vx\d|显示器|屏幕/i.test(label)) {
    return ICO_MONITOR_SVG;
  }
  return ICO_SPEAKER_SVG;
}

export function createAcousticPopover(hooks: AcousticPopoverHooks) {
  let root: HTMLDivElement | null = null;
  let anchorEl: HTMLElement | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let rafId = 0;
  let lastFrameMs = 0;
  let unsubSettings: (() => void) | null = null;
  let barResizeObserver: ResizeObserver | null = null;
  let dragBand = -1;
  let dragMode: "none" | "single" | "paint" = "none";
  let lastPaintBand = -1;
  let lastPaintDb = 0;
  let hoverBand = -1;
  let myPresetsOpen = false;
  let renamingPresetId: string | null = null;
  let lastCustomPresetId: string | null = null;
  let sinkDrawerOpen = false;
  let cachedDevices: Array<{ deviceId: string; label: string }> = [{ deviceId: "", label: "系统默认输出" }];
  const displayGains: number[] = new Array(EQ_FREQS.length).fill(0);

  const PAD_L = 30;
  const PAD_R = 14;
  const PAD_T = 14;
  const PAD_B = 22;

  function freqToX(freq: number, w: number): number {
    const t = (Math.log2(freq) - LOG_MIN) / (LOG_MAX - LOG_MIN);
    return PAD_L + t * (w - PAD_L - PAD_R);
  }

  function dbToY(db: number, h: number): number {
    const t = (EQ_MAX_DB - db) / (EQ_MAX_DB - EQ_MIN_DB);
    return PAD_T + t * (h - PAD_T - PAD_B);
  }

  function yToDb(y: number, h: number): number {
    const t = (y - PAD_T) / Math.max(1, h - PAD_T - PAD_B);
    const db = EQ_MAX_DB - t * (EQ_MAX_DB - EQ_MIN_DB);
    return Math.max(EQ_MIN_DB, Math.min(EQ_MAX_DB, Math.round(db * 2) / 2));
  }

  function bandCoords(w: number, h: number, gains: readonly number[]): Array<{ x: number; y: number; db: number }> {
    return EQ_FREQS.map((f, i) => {
      const db = gains[i] ?? 0;
      return { x: freqToX(f, w), y: dbToY(db, h), db };
    });
  }

  function nearestBandByX(cx: number, w: number): number {
    let bestIdx = 0;
    let bestDx = Infinity;
    for (let i = 0; i < EQ_FREQS.length; i += 1) {
      const dx = Math.abs(cx - freqToX(EQ_FREQS[i], w));
      if (dx < bestDx) {
        bestDx = dx;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function hitTestDot(cx: number, cy: number, w: number, h: number): number {
    const pts = bandCoords(w, h, displayGains);
    let bestIdx = -1;
    let bestDist = 17;
    for (let i = 0; i < pts.length; i += 1) {
      const d = Math.hypot(cx - pts[i].x, cy - pts[i].y);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function hitTestBand(cx: number, cy: number, w: number, h: number): number {
    const dot = hitTestDot(cx, cy, w, h);
    if (dot >= 0) return dot;
    let nearestXIdx = -1;
    let nearestDx = 26;
    for (let i = 0; i < EQ_FREQS.length; i += 1) {
      const dx = Math.abs(cx - freqToX(EQ_FREQS[i], w));
      if (dx < nearestDx) {
        nearestDx = dx;
        nearestXIdx = i;
      }
    }
    return nearestXIdx;
  }

  function syncDisplayGainsImmediate(s: AcousticSettings) {
    for (let i = 0; i < EQ_FREQS.length; i += 1) {
      displayGains[i] = s.eqEnabled ? (s.gains[i] ?? 0) : 0;
    }
  }

  function stepDisplayGains(s: AcousticSettings, dtSec: number) {
    const k = dragBand >= 0 ? 1 : 1 - Math.exp(-Math.min(0.08, Math.max(0.004, dtSec)) * 22);
    for (let i = 0; i < EQ_FREQS.length; i += 1) {
      const target = s.eqEnabled ? (s.gains[i] ?? 0) : 0;
      const diff = target - displayGains[i];
      if (Math.abs(diff) < 0.02 || k >= 0.99) displayGains[i] = target;
      else displayGains[i] += diff * k;
    }
  }

  function updateReadout(s: AcousticSettings) {
    if (!root) return;
    const el = root.querySelector<HTMLElement>("[data-ac-readout]");
    if (!el) return;
    const activeIdx = dragBand >= 0 ? dragBand : hoverBand;
    if (activeIdx >= 0) {
      const db = s.eqEnabled ? (s.gains[activeIdx] ?? 0) : 0;
      const sign = db > 0 ? "+" : "";
      el.textContent = `${EQ_LABELS[activeIdx]}Hz · ${sign}${db.toFixed(1)}dB`;
      return;
    }
    if (!s.eqEnabled) {
      el.textContent = "直通";
      return;
    }
    const preset = getAllEqPresets().find((p) => p.id === s.presetId);
    el.textContent = preset ? preset.name : "自定义";
  }

  function drawGraph() {
    if (!canvas || !root) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth || 400;
    const h = canvas.clientHeight || 152;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const g = canvas.getContext("2d");
    if (!g) return;
    g.save();
    g.scale(dpr, dpr);
    g.clearRect(0, 0, w, h);

    const isDark = document.documentElement.dataset.darkSurface === "true";
    const s = getAcousticSettings();
    const cs = getComputedStyle(root);
    const strokeAccent = cs.getPropertyValue("--ac-curve-stroke").trim() || (isDark ? "#e8f3fc" : "#1c2430");
    const nodeAccent = cs.getPropertyValue("--ac-accent").trim() || (isDark ? "#8ad0f2" : "#8c5a2b");
    const gridColor = isDark ? "rgba(186, 216, 240, 0.08)" : "rgba(23, 24, 22, 0.085)";
    const zeroColor = isDark ? "rgba(186, 216, 240, 0.22)" : "rgba(23, 24, 22, 0.22)";
    const labelColor = isDark ? "rgba(220, 234, 248, 0.48)" : "rgba(23, 24, 22, 0.52)";

    // 1) 细线声学网格 (+12 / +6 / 0 / -6 / -12 dB)
    g.font = '10px ui-monospace, "Cascadia Mono", Consolas, monospace';
    g.textBaseline = "middle";
    for (const db of [12, 6, 0, -6, -12]) {
      const y = Math.round(dbToY(db, h)) + 0.5;
      g.beginPath();
      g.moveTo(PAD_L, y);
      g.lineTo(w - PAD_R, y);
      g.strokeStyle = db === 0 ? zeroColor : gridColor;
      g.lineWidth = 1;
      g.stroke();

      g.fillStyle = labelColor;
      g.textAlign = "right";
      const txt = db > 0 ? `+${db}` : `${db}`;
      g.fillText(txt, PAD_L - 6, y);
    }

    // 纵向频点细线 + 底部频点刻度
    g.textAlign = "center";
    g.textBaseline = "top";
    for (let i = 0; i < EQ_FREQS.length; i += 1) {
      const x = Math.round(freqToX(EQ_FREQS[i], w)) + 0.5;
      g.beginPath();
      g.moveTo(x, PAD_T);
      g.lineTo(x, h - PAD_B);
      g.strokeStyle = gridColor;
      g.lineWidth = 1;
      g.stroke();

      g.fillStyle = i === dragBand || i === hoverBand ? (isDark ? "#edf4fb" : "#171816") : labelColor;
      g.fillText(EQ_LABELS[i], x, h - PAD_B + 6);
    }

    // 2) 底层超微弱实时频谱纱幕（复用已有 AnalyserNode）
    const hasSpec = getSpectrumBands(SPEC_BANDS, true);
    if (hasSpec) {
      const plotW = w - PAD_L - PAD_R;
      const baseY = h - PAD_B;
      const plotH = h - PAD_T - PAD_B;
      g.beginPath();
      g.moveTo(PAD_L, baseY);
      for (let i = 0; i < SPEC_BANDS.length; i += 1) {
        const sx = PAD_L + (i / (SPEC_BANDS.length - 1)) * plotW;
        const sy = baseY - Math.pow(SPEC_BANDS[i], 1.15) * plotH * 0.72;
        g.lineTo(sx, sy);
      }
      g.lineTo(w - PAD_R, baseY);
      g.closePath();
      const specGrad = g.createLinearGradient(0, PAD_T, 0, baseY);
      specGrad.addColorStop(0, isDark ? "rgba(186, 216, 240, 0.14)" : "rgba(23, 24, 22, 0.09)");
      specGrad.addColorStop(1, "rgba(128, 128, 128, 0.0)");
      g.fillStyle = specGrad;
      g.fill();
    }

    // 3) 物理精确综合频响曲线（RBJ Peaking 实时传递函数，与 10 枚节点同步缓动变形）
    computeEqResponseCurve(CURVE_FREQS, CURVE_DB, displayGains);
    let maxDisplayAbs = 0;
    for (let i = 0; i < displayGains.length; i += 1) {
      const a = Math.abs(displayGains[i]);
      if (a > maxDisplayAbs) maxDisplayAbs = a;
    }
    const curveLit = s.eqEnabled || maxDisplayAbs > 0.05;
    const zeroY = dbToY(0, h);
    g.beginPath();
    for (let i = 0; i < CURVE_POINTS; i += 1) {
      const x = freqToX(CURVE_FREQS[i], w);
      const y = dbToY(Math.max(EQ_MIN_DB - 1.5, Math.min(EQ_MAX_DB + 1.5, CURVE_DB[i])), h);
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }

    // 曲线下方轻柔着色填充
    g.save();
    g.lineTo(w - PAD_R, zeroY);
    g.lineTo(PAD_L, zeroY);
    g.closePath();
    const areaGrad = g.createLinearGradient(0, PAD_T, 0, h - PAD_B);
    if (curveLit) {
      areaGrad.addColorStop(0, isDark ? "rgba(138, 206, 240, 0.24)" : "rgba(184, 134, 72, 0.22)");
      areaGrad.addColorStop(0.5, isDark ? "rgba(138, 206, 240, 0.04)" : "rgba(184, 134, 72, 0.04)");
      areaGrad.addColorStop(1, isDark ? "rgba(138, 206, 240, 0.18)" : "rgba(184, 134, 72, 0.16)");
    } else {
      areaGrad.addColorStop(0, "rgba(128, 128, 128, 0.0)");
      areaGrad.addColorStop(1, "rgba(128, 128, 128, 0.0)");
    }
    g.fillStyle = areaGrad;
    g.fill();
    g.restore();

    // 曲线主描边
    g.beginPath();
    for (let i = 0; i < CURVE_POINTS; i += 1) {
      const x = freqToX(CURVE_FREQS[i], w);
      const y = dbToY(Math.max(EQ_MIN_DB - 1.5, Math.min(EQ_MAX_DB + 1.5, CURVE_DB[i])), h);
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.strokeStyle = curveLit ? strokeAccent : (isDark ? "rgba(210, 226, 242, 0.34)" : "rgba(23, 24, 22, 0.28)");
    g.lineWidth = curveLit ? 2.15 : 1.4;
    g.lineJoin = "round";
    g.lineCap = "round";
    g.stroke();

    // 4) 10 枚可拖拽频段节点（严格与 displayGains 同步）
    const pts = bandCoords(w, h, displayGains);
    for (let i = 0; i < pts.length; i += 1) {
      const pt = pts[i];
      const active = i === dragBand || i === hoverBand;
      if (active) {
        g.beginPath();
        g.arc(pt.x, pt.y, 10, 0, Math.PI * 2);
        g.fillStyle = isDark ? "rgba(237, 244, 251, 0.14)" : "rgba(23, 24, 22, 0.1)";
        g.fill();
      }
      g.beginPath();
      g.arc(pt.x, pt.y, active ? 5.2 : 4.0, 0, Math.PI * 2);
      g.fillStyle = curveLit
        ? (active ? (isDark ? "#ffffff" : "#111418") : nodeAccent)
        : (isDark ? "rgba(210, 226, 242, 0.45)" : "rgba(23, 24, 22, 0.38)");
      g.fill();
      g.lineWidth = 1.6;
      g.strokeStyle = isDark ? "#0d1824" : "#f6f1e9";
      g.stroke();

      // 拖动节点时在上方显示清晰 dB 小气泡
      if (i === dragBand) {
        const sign = pt.db > 0 ? "+" : "";
        const label = `${sign}${pt.db.toFixed(1)}`;
        const ty = pt.y > PAD_T + 20 ? pt.y - 16 : pt.y + 16;
        g.font = '600 10px ui-monospace, "Cascadia Mono", Consolas, monospace';
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillStyle = isDark ? "#f2f7fc" : "#171816";
        g.fillText(label, pt.x, ty);
      }
    }

    g.restore();
  }

  function startLoop() {
    if (rafId) return;
    lastFrameMs = performance.now();
    const step = (nowMs: number) => {
      if (!root) {
        rafId = 0;
        return;
      }
      const dtSec = Math.max(0.004, Math.min(0.08, (nowMs - lastFrameMs) / 1000));
      lastFrameMs = nowMs;
      stepDisplayGains(getAcousticSettings(), dtSec);
      drawGraph();
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
  }

  function stopLoop() {
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function positionPopover() {
    if (!root || !anchorEl) return;
    if (document.getElementById("stage")?.dataset.mode === "boot") {
      close(true);
      return;
    }
    const bar = anchorEl.closest<HTMLElement>("#player-bar") ?? document.getElementById("player-bar");
    if (bar && (bar.classList.contains("empty") || bar.classList.contains("is-hidden") || bar.classList.contains("compact"))) {
      close(true);
      return;
    }
    const rect = anchorEl.getBoundingClientRect();
    const barRect = bar?.getBoundingClientRect();
    const validBar = Boolean(barRect && barRect.width > 40 && barRect.height >= 20);
    const crown = bar?.querySelector<HTMLElement>("#pb-lyric-crown");
    const hasCrown = Boolean(bar?.classList.contains("has-lyric-crown") && crown && !crown.hidden);
    const gap = hasCrown ? 10 : 12;
    const topEdge = validBar && barRect ? barRect.top : rect.top;
    const w = root.offsetWidth || 472;
    // 水平右缘与 #player-bar 严丝合缝对齐（窄屏自动安全夹紧，始终距视口 ≥16px）
    const preferredLeft = validBar && barRect ? barRect.right - w : rect.right - w;
    const left = Math.max(16, Math.min(window.innerWidth - w - 16, preferredLeft));
    const bottomPx = Math.max(16, Math.round(window.innerHeight - topEdge + gap));
    root.style.left = `${Math.round(left)}px`;
    root.style.top = "auto";
    root.style.bottom = `${bottomPx}px`;
  }

  function renderDynamicState(s: AcousticSettings) {
    if (!root) return;
    const eqSwitch = root.querySelector<HTMLButtonElement>("[data-ac-eq-toggle]");
    if (eqSwitch) eqSwitch.setAttribute("aria-checked", String(s.eqEnabled));

    const loudSwitch = root.querySelector<HTMLButtonElement>("[data-ac-loud-toggle]");
    if (loudSwitch) loudSwitch.setAttribute("aria-checked", String(s.loudnessEnabled));

    const xfInput = root.querySelector<HTMLInputElement>("[data-ac-xfade]");
    const xfVal = root.querySelector<HTMLElement>("[data-ac-xfade-val]");
    if (xfInput && document.activeElement !== xfInput) xfInput.value = s.crossfadeSec.toFixed(1);
    if (xfVal) xfVal.textContent = s.crossfadeSec <= 0.05 ? "关" : `${s.crossfadeSec.toFixed(1)}s`;

    const pitchBtn = root.querySelector<HTMLButtonElement>("[data-ac-pitch]");
    if (pitchBtn) pitchBtn.setAttribute("aria-pressed", String(s.preservesPitch));

    root.querySelectorAll<HTMLButtonElement>("[data-ac-speed]").forEach((btn) => {
      const v = Number(btn.dataset.acSpeed);
      btn.classList.toggle("is-active", Math.abs(v - s.playbackRate) < 0.01);
    });

    // 仅渲染固定的 6 枚系统预设（永不被自定义预设挤爆或滚动裁切）
    const presetsWrap = root.querySelector<HTMLElement>("[data-ac-presets]");
    if (presetsWrap) {
      const builtins = getBuiltinEqPresets();
      presetsWrap.innerHTML = builtins
        .map((p) => {
          const active = (s.eqEnabled && s.presetId === p.id) || (!s.eqEnabled && p.id === "flat");
          return `<button type="button" class="ac-preset-pill${active ? " is-active" : ""}" data-ac-preset="${escapeHtml(p.id)}">${escapeHtml(p.name)}</button>`;
        })
        .join("");
    }

    renderMyPresets(s);
    renderOutputDevices(s.sinkId);
    updateReadout(s);
    if (dragBand >= 0) syncDisplayGainsImmediate(s);
    drawGraph();
  }

  function renderMyPresets(s: AcousticSettings) {
    if (!root) return;
    const customs = getCustomEqPresets();
    if (customs.some((p) => p.id === s.presetId)) {
      lastCustomPresetId = s.presetId;
    } else if (lastCustomPresetId && !customs.some((p) => p.id === lastCustomPresetId)) {
      lastCustomPresetId = null;
    }
    if (renamingPresetId && !customs.some((p) => p.id === renamingPresetId)) {
      renamingPresetId = null;
    }

    const activeIsCustom = s.eqEnabled && customs.some((p) => p.id === s.presetId);
    const toggleBtn = root.querySelector<HTMLButtonElement>("[data-ac-my-toggle]");
    const countEl = root.querySelector<HTMLElement>("[data-ac-my-count]");
    if (toggleBtn) {
      toggleBtn.classList.toggle("is-open", myPresetsOpen);
      toggleBtn.classList.toggle("has-active", activeIsCustom);
      toggleBtn.setAttribute("aria-expanded", String(myPresetsOpen));
    }
    if (countEl) {
      countEl.textContent = String(customs.length);
      countEl.hidden = customs.length === 0;
    }

    const drawer = root.querySelector<HTMLElement>("[data-ac-my-drawer]");
    if (drawer) {
      drawer.classList.toggle("is-open", myPresetsOpen);
      drawer.setAttribute("aria-hidden", String(!myPresetsOpen));
    }

    // 当用户选中某条自建预设并微调了曲线时，直接在该条预设行右侧原位浮现「更新」按钮
    const modifiedTargetId =
      s.eqEnabled && s.presetId === "custom" && lastCustomPresetId ? lastCustomPresetId : null;

    const listEl = root.querySelector<HTMLElement>("[data-ac-my-list]");
    if (!listEl) return;
    listEl.hidden = customs.length === 0;
    listEl.classList.toggle("is-scrollable", customs.length > 4);
    listEl.innerHTML = customs
      .map((p: EqPreset) => {
        const active = s.eqEnabled && s.presetId === p.id;
        const isModified = Boolean(modifiedTargetId && p.id === modifiedTargetId);
        if (renamingPresetId === p.id) {
          return (
            `<div class="ac-my-item is-renaming" data-ac-my-row="${escapeHtml(p.id)}">` +
            `<input type="text" class="ac-my-rename-input" data-ac-rename-input="${escapeHtml(p.id)}" value="${escapeHtml(p.name)}" maxlength="14" aria-label="重命名预设" />` +
            `<button type="button" class="ac-my-ico-btn is-confirm" data-ac-rename-ok="${escapeHtml(p.id)}" title="确认改名" aria-label="确认改名">${CHECK_SVG}</button>` +
            `<button type="button" class="ac-my-ico-btn" data-ac-rename-cancel title="取消" aria-label="取消">${CLOSE_SVG}</button>` +
            `</div>`
          );
        }
        return (
          `<div class="ac-my-item${active ? " is-active" : ""}${isModified ? " is-modified" : ""}" data-ac-my-row="${escapeHtml(p.id)}">` +
          `<button type="button" class="ac-my-main" data-ac-my-apply="${escapeHtml(p.id)}" title="套用「${escapeHtml(p.name)}」">` +
          buildPresetSparklineSvg(p.gains) +
          `<span class="ac-my-name">${escapeHtml(p.name)}</span>` +
          `<span class="ac-my-check" aria-hidden="true">${CHECK_SVG}</span>` +
          `</button>` +
          `<div class="ac-my-actions">` +
          (isModified
            ? `<button type="button" class="ac-my-row-update" data-ac-my-update="${escapeHtml(p.id)}" title="用当前曲线更新「${escapeHtml(p.name)}」">更新</button>`
            : "") +
          `<button type="button" class="ac-my-ico-btn" data-ac-my-rename="${escapeHtml(p.id)}" title="重命名" aria-label="重命名预设">${EDIT_SVG}</button>` +
          `<button type="button" class="ac-my-ico-btn is-danger" data-ac-my-delete="${escapeHtml(p.id)}" title="删除预设" aria-label="删除预设">${TRASH_SVG}</button>` +
          `</div>` +
          `</div>`
        );
      })
      .join("");
  }

  function setMyPresetsOpen(next: boolean) {
    if (!root) return;
    if (next && sinkDrawerOpen) setSinkDrawerOpen(false);
    myPresetsOpen = next;
    if (!next) renamingPresetId = null;
    renderMyPresets(getAcousticSettings());
    if (next) {
      const inp = root.querySelector<HTMLInputElement>("[data-ac-save-input]");
      if (getCustomEqPresets().length === 0 && inp) {
        window.setTimeout(() => inp.focus(), 60);
      }
    }
  }

  function renderOutputDevices(curSinkId = getAcousticSettings().sinkId) {
    if (!root) return;
    const devs = cachedDevices.length ? cachedDevices : [{ deviceId: "", label: "系统默认输出" }];
    const activeDev = devs.find((d) => d.deviceId === curSinkId) ?? devs[0];
    const cleanActive = cleanDeviceLabel(activeDev.label);

    const icoEl = root.querySelector<HTMLElement>("[data-ac-sink-ico]");
    const nameEl = root.querySelector<HTMLElement>("[data-ac-sink-name]");
    const triggerEl = root.querySelector<HTMLButtonElement>("[data-ac-sink-toggle]");
    if (icoEl) icoEl.innerHTML = deviceIconSvg(activeDev.label, activeDev.deviceId);
    if (nameEl) nameEl.textContent = cleanActive;
    if (triggerEl) triggerEl.title = activeDev.label;

    const listEl = root.querySelector<HTMLElement>("[data-ac-sink-list]");
    if (!listEl) return;
    listEl.classList.toggle("is-scrollable", devs.length > 4);
    listEl.innerHTML = devs
      .map((d) => {
        const active = d.deviceId === activeDev.deviceId;
        const clean = cleanDeviceLabel(d.label);
        return (
          `<button type="button" role="option" class="ac-sink-opt${active ? " is-active" : ""}" ` +
          `aria-selected="${String(active)}" data-ac-sink-opt="${escapeHtml(d.deviceId)}" title="${escapeHtml(d.label)}">` +
          `<span class="ac-sink-opt-ico" aria-hidden="true">${deviceIconSvg(d.label, d.deviceId)}</span>` +
          `<span class="ac-sink-opt-name">${escapeHtml(clean)}</span>` +
          `<span class="ac-sink-opt-check" aria-hidden="true">${CHECK_SVG}</span>` +
          `</button>`
        );
      })
      .join("");
  }

  function setSinkDrawerOpen(next: boolean) {
    if (!root) return;
    if (next && myPresetsOpen) setMyPresetsOpen(false);
    sinkDrawerOpen = next;
    const card = root.querySelector<HTMLElement>("[data-ac-sink-card]");
    const trigger = root.querySelector<HTMLButtonElement>("[data-ac-sink-toggle]");
    const drawer = root.querySelector<HTMLElement>("[data-ac-sink-drawer]");
    card?.classList.toggle("is-open", next);
    trigger?.setAttribute("aria-expanded", String(next));
    drawer?.setAttribute("aria-hidden", String(!next));
    if (next) {
      void populateOutputDevices().then(() => {
        const active = root?.querySelector<HTMLElement>(".ac-sink-opt.is-active");
        active?.scrollIntoView({ block: "nearest" });
      });
    }
  }

  async function populateOutputDevices() {
    if (!root) return;
    const devs = await listAudioOutputDevices();
    if (!root) return;
    cachedDevices = devs.length ? devs : [{ deviceId: "", label: "系统默认输出" }];
    renderOutputDevices(getAcousticSettings().sinkId);
  }

  function bindCanvasEvents(cv: HTMLCanvasElement) {
    const getLocal = (ev: PointerEvent | WheelEvent | MouseEvent) => {
      const r = cv.getBoundingClientRect();
      return { x: ev.clientX - r.left, y: ev.clientY - r.top, w: r.width, h: r.height };
    };

    const paintBandRange = (fromIdx: number, fromDb: number, toIdx: number, toDb: number) => {
      if (fromIdx === toIdx) {
        displayGains[toIdx] = toDb;
        setEqBandGain(toIdx, toDb);
        return;
      }
      const step = toIdx > fromIdx ? 1 : -1;
      const span = Math.abs(toIdx - fromIdx);
      for (let i = fromIdx + step; step > 0 ? i <= toIdx : i >= toIdx; i += step) {
        const t = Math.abs(i - fromIdx) / span;
        const interp = Math.round((fromDb + (toDb - fromDb) * t) * 2) / 2;
        displayGains[i] = interp;
        setEqBandGain(i, interp);
      }
    };

    cv.addEventListener("pointerdown", (ev) => {
      if (ev.button !== 0) return;
      const { x, y, w, h } = getLocal(ev);
      const hitDot = hitTestDot(x, y, w, h);
      const idx = hitDot >= 0 ? hitDot : nearestBandByX(x, w);
      const db = yToDb(y, h);
      dragBand = idx;
      // 直接抓圆点 → 单频段精准竖拖；点画布空白区 → 支持一笔左右扫画整条曲线
      dragMode = hitDot >= 0 ? "single" : "paint";
      lastPaintBand = idx;
      lastPaintDb = db;
      cv.classList.add("is-dragging");
      try {
        cv.setPointerCapture(ev.pointerId);
      } catch {
        /* ignore */
      }
      displayGains[idx] = db;
      setEqBandGain(idx, db);
      hooks.onTickSound?.();
    });

    cv.addEventListener("pointermove", (ev) => {
      const { x, y, w, h } = getLocal(ev);
      if (dragBand >= 0) {
        const db = yToDb(y, h);
        if (dragMode === "paint") {
          const curIdx = nearestBandByX(x, w);
          dragBand = curIdx;
          paintBandRange(lastPaintBand, lastPaintDb, curIdx, db);
          lastPaintBand = curIdx;
          lastPaintDb = db;
        } else {
          displayGains[dragBand] = db;
          setEqBandGain(dragBand, db);
        }
        return;
      }
      const nextHover = hitTestBand(x, y, w, h);
      if (nextHover !== hoverBand) {
        hoverBand = nextHover;
        updateReadout(getAcousticSettings());
      }
    });

    const endDrag = (ev: PointerEvent) => {
      if (dragBand < 0) return;
      dragBand = -1;
      dragMode = "none";
      lastPaintBand = -1;
      cv.classList.remove("is-dragging");
      try {
        cv.releasePointerCapture(ev.pointerId);
      } catch {
        /* ignore */
      }
      updateReadout(getAcousticSettings());
    };
    cv.addEventListener("pointerup", endDrag);
    cv.addEventListener("pointercancel", endDrag);
    cv.addEventListener("pointerleave", () => {
      if (dragBand < 0 && hoverBand >= 0) {
        hoverBand = -1;
        updateReadout(getAcousticSettings());
      }
    });

    cv.addEventListener("dblclick", (ev) => {
      const { x, y, w, h } = getLocal(ev);
      const idx = hitTestBand(x, y, w, h);
      if (idx >= 0) {
        setEqBandGain(idx, 0);
        hooks.onTickSound?.();
      }
    });

    cv.addEventListener(
      "wheel",
      (ev) => {
        ev.preventDefault();
        const { x, y, w, h } = getLocal(ev);
        const s = getAcousticSettings();
        const idx = hitTestBand(x, y, w, h);
        if (idx < 0) return;
        const delta = ev.deltaY < 0 ? 0.5 : -0.5;
        setEqBandGain(idx, (s.gains[idx] ?? 0) + delta);
      },
      { passive: false },
    );
  }

  function onOutsidePointerDown(ev: PointerEvent) {
    if (!root) return;
    const t = ev.target as HTMLElement | null;
    if (t && (root.contains(t) || t.closest('[data-action="bar-acoustic"]'))) return;
    close(false);
  }

  function onKeyDown(ev: KeyboardEvent) {
    if (ev.key === "Escape" && root) {
      ev.stopPropagation();
      if (renamingPresetId) {
        renamingPresetId = null;
        renderMyPresets(getAcousticSettings());
        return;
      }
      if (myPresetsOpen) {
        setMyPresetsOpen(false);
        return;
      }
      if (sinkDrawerOpen) {
        setSinkDrawerOpen(false);
        return;
      }
      close(false);
    }
  }

  function onResize() {
    positionPopover();
  }

  function close(immediate = false) {
    if (!root) return;
    const el = root;
    const prevAnchor = anchorEl;
    root = null;
    anchorEl = null;
    canvas = null;
    dragBand = -1;
    dragMode = "none";
    lastPaintBand = -1;
    hoverBand = -1;
    myPresetsOpen = false;
    renamingPresetId = null;
    sinkDrawerOpen = false;
    stopLoop();
    barResizeObserver?.disconnect();
    barResizeObserver = null;
    unsubSettings?.();
    unsubSettings = null;
    window.removeEventListener("pointerdown", onOutsidePointerDown, true);
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("resize", onResize);
    if (prevAnchor && document.activeElement === prevAnchor) prevAnchor.blur();
    if (immediate) {
      el.remove();
    } else {
      el.classList.remove("is-open");
      window.setTimeout(() => el.remove(), 190);
    }
  }

  function open(anchor: HTMLElement) {
    if (root) {
      close(false);
      return;
    }
    if (document.getElementById("stage")?.dataset.mode === "boot") return;
    const bar = anchor.closest<HTMLElement>("#player-bar") ?? document.getElementById("player-bar");
    if (bar && (bar.classList.contains("empty") || bar.classList.contains("is-hidden") || bar.classList.contains("compact"))) {
      return;
    }
    const barCheck = bar?.getBoundingClientRect();
    if (barCheck && barCheck.height < 20) return;

    hooks.onBeforeOpen();
    const s = getAcousticSettings();
    syncDisplayGainsImmediate(s);
    const el = document.createElement("div");
    el.className = "acoustic-popover";
    el.id = "acoustic-popover";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", "声学工作台");
    el.innerHTML =
      `<div class="ac-head">` +
      `<div class="ac-head-left">` +
      `<span class="ac-title">声学均衡</span>` +
      `<button type="button" class="ac-switch" role="switch" aria-label="开启均衡器" aria-checked="${String(s.eqEnabled)}" data-ac-eq-toggle></button>` +
      `<span class="ac-live-readout" data-ac-readout></span>` +
      `</div>` +
      `<div class="ac-head-right">` +
      `<button type="button" class="ac-my-trigger" data-ac-my-toggle aria-expanded="false">` +
      `<span>我的预设</span><span class="ac-my-count" data-ac-my-count hidden>0</span><span class="ac-my-chevron" aria-hidden="true">${CHEVRON_SVG}</span>` +
      `</button>` +
      `<button type="button" class="ac-mini-btn" data-ac-reset>归零</button>` +
      `<button type="button" class="ac-close-btn" data-ac-close aria-label="关闭">${CLOSE_SVG}</button>` +
      `</div>` +
      `</div>` +
      `<div class="ac-presets" data-ac-presets></div>` +
      `<div class="ac-my-drawer" data-ac-my-drawer aria-hidden="true">` +
      `<div class="ac-my-drawer-inner">` +
      `<div class="ac-my-panel">` +
      `<div class="ac-my-save-row">` +
      `<input type="text" class="ac-save-input" data-ac-save-input maxlength="14" placeholder="给当前曲线起个名字（如：夜间耳机）" />` +
      `<button type="button" class="ac-my-save-btn" data-ac-save-confirm>保存</button>` +
      `</div>` +
      `<div class="ac-my-list" data-ac-my-list hidden></div>` +
      `</div>` +
      `</div>` +
      `</div>` +
      `<div class="ac-graph-well"><canvas class="ac-canvas" data-ac-canvas title="拖拽圆点单段微调，按住空白区可一笔扫画曲线，双击归零"></canvas></div>` +
      `<div class="ac-controls">` +
      `<div class="ac-row ac-row--split">` +
      `<div class="ac-cell" title="自动平衡不同歌曲之间的音量落差"><span class="ac-label">音量平衡</span><button type="button" class="ac-switch" role="switch" aria-label="跨平台音量平衡" aria-checked="${String(s.loudnessEnabled)}" data-ac-loud-toggle></button></div>` +
      `<div class="ac-cell ac-cell--grow" title="切歌时上一首结尾渐弱、下一首自然渐入，消除两首歌之间的空白停顿"><span class="ac-label">无缝切歌</span><input type="range" class="ac-slider" min="0" max="8" step="0.5" value="${s.crossfadeSec.toFixed(1)}" aria-label="无缝切歌时长" data-ac-xfade /><span class="ac-val" data-ac-xfade-val></span></div>` +
      `</div>` +
      `<div class="ac-row">` +
      `<span class="ac-label">倍速</span>` +
      `<div class="ac-speed-group">` +
      SPEED_OPTIONS.map((v) => `<button type="button" class="ac-speed-btn" data-ac-speed="${v}">${v === 1 ? "1×" : `${v}×`}</button>`).join("") +
      `<button type="button" class="ac-pitch-btn" data-ac-pitch aria-pressed="${String(s.preservesPitch)}" title="变速时保持原唱音高">原调</button>` +
      `</div>` +
      `</div>` +
      `<div class="ac-sink-card" data-ac-sink-card>` +
      `<div class="ac-sink-drawer" data-ac-sink-drawer aria-hidden="true">` +
      `<div class="ac-sink-drawer-inner">` +
      `<div class="ac-sink-list" role="listbox" aria-label="音频输出设备" data-ac-sink-list></div>` +
      `</div>` +
      `</div>` +
      `<button type="button" class="ac-sink-trigger" data-ac-sink-toggle aria-haspopup="listbox" aria-expanded="false">` +
      `<span class="ac-label">输出设备</span>` +
      `<span class="ac-sink-cur">` +
      `<span class="ac-sink-ico" data-ac-sink-ico aria-hidden="true">${ICO_DEFAULT_SVG}</span>` +
      `<span class="ac-sink-name" data-ac-sink-name>系统默认输出</span>` +
      `<span class="ac-sink-chevron" aria-hidden="true">${CHEVRON_SVG}</span>` +
      `</span>` +
      `</button>` +
      `</div>` +
      `</div>`;

    document.body.append(el);
    root = el;
    anchorEl = anchor;
    canvas = el.querySelector<HTMLCanvasElement>("[data-ac-canvas]");
    if (canvas) bindCanvasEvents(canvas);

    const commitRename = (id: string) => {
      const inp = el.querySelector<HTMLInputElement>(`[data-ac-rename-input="${CSS.escape(id)}"]`);
      const nextName = inp?.value.trim() || "";
      if (nextName) {
        const renamed = renameCustomEqPreset(id, nextName);
        if (renamed) {
          hooks.onTickSound?.();
          hooks.onNotify?.(`已重命名为「${renamed.name}」`);
        }
      }
      renamingPresetId = null;
      renderMyPresets(getAcousticSettings());
    };

    el.addEventListener("click", (ev) => {
      const t = ev.target as HTMLElement | null;
      if (!t) return;
      if (t.closest("[data-ac-sink-toggle]")) {
        hooks.onTickSound?.();
        setSinkDrawerOpen(!sinkDrawerOpen);
        return;
      }
      const sinkOpt = t.closest<HTMLElement>("[data-ac-sink-opt]");
      if (sinkOpt) {
        const deviceId = sinkOpt.dataset.acSinkOpt ?? "";
        const matched = cachedDevices.find((d) => d.deviceId === deviceId);
        const label = cleanDeviceLabel(matched?.label || sinkOpt.querySelector(".ac-sink-opt-name")?.textContent || "系统默认输出");
        hooks.onTickSound?.();
        setSinkDrawerOpen(false);
        void setAudioOutputDevice(deviceId).then((ok) => {
          renderOutputDevices(getAcousticSettings().sinkId);
          hooks.onNotify?.(ok ? `已切换输出至「${label}」` : `已切回「${label}」`);
        });
        return;
      }
      if (t.closest("[data-ac-my-toggle]")) {
        hooks.onTickSound?.();
        setMyPresetsOpen(!myPresetsOpen);
        return;
      }
      if (t.closest("[data-ac-save-confirm]")) {
        const inp = el.querySelector<HTMLInputElement>("[data-ac-save-input]");
        const val = inp?.value.trim() || "";
        if (val) {
          const saved = saveCustomEqPreset(val);
          if (saved) lastCustomPresetId = saved.id;
          hooks.onTickSound?.();
          hooks.onNotify?.(`已保存预设「${val}」`);
          if (inp) inp.value = "";
        } else {
          inp?.focus();
        }
        return;
      }
      const updBtn = t.closest<HTMLButtonElement>("[data-ac-my-update]");
      if (updBtn && updBtn.dataset.acMyUpdate) {
        const updated = updateCustomEqPreset(updBtn.dataset.acMyUpdate);
        if (updated) {
          hooks.onTickSound?.();
          hooks.onNotify?.(`已将当前曲线更新至「${updated.name}」`);
        }
        return;
      }
      const renameOk = t.closest<HTMLElement>("[data-ac-rename-ok]");
      if (renameOk && renameOk.dataset.acRenameOk) {
        commitRename(renameOk.dataset.acRenameOk);
        return;
      }
      if (t.closest("[data-ac-rename-cancel]")) {
        renamingPresetId = null;
        renderMyPresets(getAcousticSettings());
        return;
      }
      const renameBtn = t.closest<HTMLElement>("[data-ac-my-rename]");
      if (renameBtn && renameBtn.dataset.acMyRename) {
        hooks.onTickSound?.();
        renamingPresetId = renameBtn.dataset.acMyRename;
        renderMyPresets(getAcousticSettings());
        const inp = el.querySelector<HTMLInputElement>(`[data-ac-rename-input="${CSS.escape(renamingPresetId)}"]`);
        inp?.focus();
        inp?.select();
        return;
      }
      const delBtn = t.closest<HTMLElement>("[data-ac-my-delete]");
      if (delBtn && delBtn.dataset.acMyDelete) {
        const id = delBtn.dataset.acMyDelete;
        const targetPreset = getCustomEqPresets().find((p) => p.id === id);
        hooks.onTickSound?.();
        deleteCustomEqPreset(id);
        if (targetPreset) hooks.onNotify?.(`已删除预设「${targetPreset.name}」`);
        return;
      }
      const applyMyBtn = t.closest<HTMLElement>("[data-ac-my-apply]");
      if (applyMyBtn && applyMyBtn.dataset.acMyApply) {
        const id = applyMyBtn.dataset.acMyApply;
        lastCustomPresetId = id;
        hooks.onTickSound?.();
        applyEqPreset(id);
        return;
      }

      if (sinkDrawerOpen && !t.closest("[data-ac-sink-card]")) {
        setSinkDrawerOpen(false);
      }
      if (t.closest("[data-ac-close]")) {
        hooks.onTickSound?.();
        close(false);
        return;
      }
      if (t.closest("[data-ac-eq-toggle]")) {
        hooks.onTickSound?.();
        setEqEnabled(!getAcousticSettings().eqEnabled);
        return;
      }
      if (t.closest("[data-ac-loud-toggle]")) {
        hooks.onTickSound?.();
        setLoudnessEnabled(!getAcousticSettings().loudnessEnabled);
        return;
      }
      if (t.closest("[data-ac-reset]")) {
        hooks.onTickSound?.();
        resetEqBands();
        return;
      }
      const presetBtn = t.closest<HTMLElement>("[data-ac-preset]");
      if (presetBtn && presetBtn.dataset.acPreset) {
        hooks.onTickSound?.();
        applyEqPreset(presetBtn.dataset.acPreset);
        return;
      }
      const speedBtn = t.closest<HTMLElement>("[data-ac-speed]");
      if (speedBtn && speedBtn.dataset.acSpeed) {
        hooks.onTickSound?.();
        setAcousticPlaybackRate(Number(speedBtn.dataset.acSpeed));
        return;
      }
      if (t.closest("[data-ac-pitch]")) {
        hooks.onTickSound?.();
        setAcousticPreservesPitch(!getAcousticSettings().preservesPitch);
      }
    });

    el.addEventListener("input", (ev) => {
      const inp = ev.target as HTMLInputElement | null;
      if (inp && inp.matches("[data-ac-xfade]")) {
        setCrossfadeSec(Number(inp.value));
      }
    });

    el.addEventListener("keydown", (ev) => {
      const t = ev.target as HTMLInputElement | null;
      if (!t) return;
      if (t.matches("[data-ac-save-input]") && ev.key === "Enter") {
        ev.preventDefault();
        el.querySelector<HTMLButtonElement>("[data-ac-save-confirm]")?.click();
      } else if (t.matches("[data-ac-rename-input]") && ev.key === "Enter") {
        ev.preventDefault();
        const id = t.dataset.acRenameInput;
        if (id) commitRename(id);
      }
    });

    renderDynamicState(s);
    positionPopover();
    void populateOutputDevices();
    unsubSettings = onAcousticSettingsChange((next) => renderDynamicState(next));
    if (bar && typeof ResizeObserver !== "undefined") {
      barResizeObserver = new ResizeObserver(() => positionPopover());
      barResizeObserver.observe(bar);
    }
    requestAnimationFrame(() => el.classList.add("is-open"));
    startLoop();

    window.addEventListener("pointerdown", onOutsidePointerDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", onResize);
  }

  return {
    open,
    close,
    get isOpen(): boolean {
      return Boolean(root);
    },
  };
}
