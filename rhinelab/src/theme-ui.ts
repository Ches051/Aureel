import "./theme.css";
const palette = {
  // 亮色：暖白沙滩（Warm Sand） ↔ 暗色：深海潮水（Midnight Tide）
  ink: ["#161816", "#e4eaec"], muted: ["#787166", "#93a8b8"], line: ["#b3aa9c", "#3e5b73"],
  paper: ["#eee8df", "#0c1620"], panel: ["#f3ede4", "#132230"], field: ["#e8e1d5", "#1b2e40"],
  accent: ["#9b7247", "#c9a876"],
} as const;
let previous = -1;
export let themeAmount = 0;
function rgb(hex: string) { return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); }
/** 播放条哑光浮面的分段颜色：亮/暗两套按 amount 逐帧插值，避免整条突然换色 */
const barGlass = {
  light: {
    glow: [255, 252, 246, 0.74], s0: [254, 252, 249, 0.86], s1: [253, 250, 246, 0.90],
    s2: [250, 246, 240, 0.93], s3: [247, 242, 236, 0.95],
  },
  dark: {
    glow: [180, 218, 245, 0.08], s0: [24, 38, 54, 0.85], s1: [22, 35, 50, 0.88],
    s2: [18, 30, 44, 0.91], s3: [15, 25, 37, 0.94],
  },
} as const;
function mixRgba(from: readonly number[], to: readonly number[], amount: number) {
  const v = from.map((f, i) => f + (to[i] - f) * amount);
  return `rgba(${Math.round(v[0])}, ${Math.round(v[1])}, ${Math.round(v[2])}, ${v[3].toFixed(3)})`;
}
let themeTransitionTimer: number | undefined;
/** 在主题切换期间为表层文字/底色临时开启平滑过渡，延至 2.10s 海浪彻底归平后再于空闲帧移除，杜绝尾波段全文档重算 */
export function triggerThemeTransition(durationMs = 1850) {
  const root = document.documentElement;
  root.dataset.themeTransition = "true";
  if (themeTransitionTimer !== undefined) window.clearTimeout(themeTransitionTimer);
  themeTransitionTimer = window.setTimeout(() => {
    themeTransitionTimer = undefined;
    const cleanup = () => {
      if (themeTransitionTimer === undefined) delete root.dataset.themeTransition;
    };
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => void })
      .requestIdleCallback;
    if (ric) ric(cleanup, { timeout: 400 });
    else cleanup();
  }, durationMs);
}
export function paintTheme(amount: number) {
  if (Math.abs(amount - previous) < 0.0001) return;
  previous = themeAmount = amount;
  const root = document.documentElement;
  root.dataset.darkSurface = String(amount >= 0.5);
  root.style.setProperty("--theme-amount", amount.toFixed(4));
  for (const [name, values] of Object.entries(palette)) {
    const from = rgb(values[0]), to = rgb(values[1]);
    const value = from.map((v, i) => Math.round(v + (to[i] - v) * amount)).join(", ");
    root.style.setProperty(`--theme-${name}`, `rgb(${value})`);
    root.style.setProperty(`--theme-${name}-rgb`, value);
  }
  for (const key of ["glow", "s0", "s1", "s2", "s3"] as const) {
    root.style.setProperty(`--pb-${key}`, mixRgba(barGlass.light[key], barGlass.dark[key], amount));
  }
}
/**
 * 单次原子提交 2D UI 主题令牌（替代 60/120fps 每帧写 20 个 :root 变量）：
 * - 在分形海浪遮蔽波前瞬间一次性落定终态令牌 + 短促轻量 CSS 过渡；
 * - data-theme-transition 延迟至海浪彻底结束（~1680ms）后才清理，杜绝尾帧二次全文档 Style Recalc。
 */
export function commitUiTheme(dark: boolean, animate = true) {
  if (animate) triggerThemeTransition(1850);
  paintTheme(dark ? 1 : 0);
}
export function themeSettingsMarkup(dark: boolean) {
  return `<div class="theme-settings"><div><strong>界面配色 · 潮汐与沙滩</strong><span>涨潮入夜、退潮见沙，磁带阵列随浪花逐张过渡</span></div><div class="theme-choices" role="group" aria-label="界面配色"><button data-color-theme="light" aria-pressed="${!dark}">暖白沙滩</button><button data-color-theme="dark" aria-pressed="${dark}">深海潮水</button></div></div>`;
}
