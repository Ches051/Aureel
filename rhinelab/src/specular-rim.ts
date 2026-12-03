/**
 * 全域「精密钛金边框追光（Pointer Specular Rim）」轻量委托引擎
 * - 仅挂 1 个 document 级 passive pointermove，按 rAF 合帧节流
 * - 大型浮层容器（.terminal-modal / .hub-modal / .queue-panel / .quick-panel）采用独立 0 子节点叶子层
 *   .specular-rim-layer 承载动态坐标变量，彻底杜绝祖先样式失效向长列表子树广播
 * - 严格 Read-Then-Write 批处理 + 边缘环带衰减 + 脏值过滤：零强制回流、列表腹地悬停 0 DOM 写入
 */
import "./specular-rim.css";

const RIM_SELECTOR = [
  "#player-bar:not(.empty):not(.is-hidden)",
  ".terminal-modal",
  ".hub-modal",
  ".pref-card",
  ".queue-panel.open",
  ".quick-panel.open",
  ".comment-drawer.is-focused .eg-focus-modal",
  ".comment-drawer.open .eg-composer-pill",
  ".comment-drawer.is-lightbox-open .eg-lb-bar",
  ".quick-zoom-rail.open",
  ".playlist-menu",
  ".track-ctx-menu",
  ".quality-menu",
  ".lyrics-menu",
  ".like-target-pop",
  ".platform-pill-btn",
  ".imm-track-pill",
  ".imm-offset-group",
  ".imm-btn",
  ".imm-bg-seg",
  ".imm-font-menu:not([hidden])",
  ".imm-float-bar",
  ".imm-float-unlock-pill",
].join(", ");

const ISOLATED_CONTAINER_SELECTOR = ".terminal-modal, .hub-modal, .queue-panel, .quick-panel, .eg-focus-modal";

const PROXIMITY_PX = 48;
/** 大型弹窗内部距四条边框超过该距离时，1px 边框径向光晕已完全透明，静默熄灭以避免无用写入 */
const INNER_BAND_FADE_START_PX = 124;
const INNER_BAND_FADE_END_PX = 188;

let initialized = false;

type RimWrittenState = { x: string; y: string; o: string };
type PendingRimUpdate = {
  el: HTMLElement;
  isolated: boolean;
  xStr: string;
  yStr: string;
  oStr: string;
};

export function initSpecularRim() {
  if (initialized) return;
  initialized = true;

  if (
    typeof window === "undefined" ||
    window.matchMedia("(hover: none)").matches ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return;
  }

  let latestX = -9999;
  let latestY = -9999;
  let rafId = 0;
  const litNodes = new Set<HTMLElement>();
  const isolatedLayerCache = new WeakMap<HTMLElement, HTMLElement>();
  const lastWritten = new WeakMap<HTMLElement, RimWrittenState>();

  const ensureRimLayer = (host: HTMLElement): HTMLElement => {
    const cached = isolatedLayerCache.get(host);
    if (cached && cached.parentElement === host) return cached;
    let layer = host.querySelector<HTMLElement>(":scope > .specular-rim-layer");
    if (!layer) {
      layer = document.createElement("i");
      layer.className = "specular-rim-layer";
      layer.setAttribute("aria-hidden", "true");
      host.appendChild(layer);
    }
    isolatedLayerCache.set(host, layer);
    return layer;
  };

  const writeRimProps = (target: HTMLElement, xStr: string, yStr: string, oStr: string) => {
    const prev = lastWritten.get(target);
    if (prev && prev.x === xStr && prev.y === yStr && prev.o === oStr) return;
    if (!prev || prev.x !== xStr) target.style.setProperty("--rim-x", xStr);
    if (!prev || prev.y !== yStr) target.style.setProperty("--rim-y", yStr);
    if (!prev || prev.o !== oStr) target.style.setProperty("--rim-o", oStr);
    lastWritten.set(target, { x: xStr, y: yStr, o: oStr });
  };

  const dimRimNode = (target: HTMLElement) => {
    if (!target.isConnected) return;
    const prev = lastWritten.get(target);
    if (prev && prev.o === "0") return;
    target.style.setProperty("--rim-o", "0");
    lastWritten.set(target, { x: prev?.x ?? "", y: prev?.y ?? "", o: "0" });
  };

  const clearAll = () => {
    for (const target of litNodes) {
      dimRimNode(target);
    }
    litNodes.clear();
  };

  const flush = () => {
    rafId = 0;
    const x = latestX;
    const y = latestY;
    if (x < -9000) {
      clearAll();
      return;
    }

    // Phase 1: 纯读取阶段（绝不穿插 DOM 写入，零 Forced Synchronous Layout）
    const candidates = document.querySelectorAll<HTMLElement>(RIM_SELECTOR);
    const updates: PendingRimUpdate[] = [];

    for (const el of candidates) {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;

      const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      const dist = dx === 0 && dy === 0 ? 0 : Math.hypot(dx, dy);
      if (dist > PROXIMITY_PX) continue;

      let intensity = dist === 0 ? 1 : Math.max(0, 1 - dist / PROXIMITY_PX);
      const isolated = el.matches(ISOLATED_CONTAINER_SELECTOR);
      if (isolated && dist === 0) {
        const innerEdgeDist = Math.min(x - r.left, r.right - x, y - r.top, r.bottom - y);
        if (innerEdgeDist >= INNER_BAND_FADE_END_PX) continue;
        if (innerEdgeDist > INNER_BAND_FADE_START_PX) {
          intensity *= (INNER_BAND_FADE_END_PX - innerEdgeDist) / (INNER_BAND_FADE_END_PX - INNER_BAND_FADE_START_PX);
        }
      }

      // 将视口坐标换算回元素自身未缩放的本地 CSS 像素空间（修复 #stage scale 缩放导致右侧偏移）
      const localW = el.offsetWidth || r.width;
      const localH = el.offsetHeight || r.height;
      const localX = ((x - r.left) / r.width) * localW;
      const localY = ((y - r.top) / r.height) * localH;
      updates.push({
        el,
        isolated,
        xStr: `${localX.toFixed(1)}px`,
        yStr: `${localY.toFixed(1)}px`,
        oStr: intensity.toFixed(3),
      });
    }

    // Phase 2: 纯写入阶段（大型浮层写入 0 子节点 .specular-rim-layer，零后代样式重算）
    const nextLit = new Set<HTMLElement>();
    for (const u of updates) {
      const target = u.isolated ? ensureRimLayer(u.el) : u.el;
      writeRimProps(target, u.xStr, u.yStr, u.oStr);
      nextLit.add(target);
    }

    for (const prev of litNodes) {
      if (!nextLit.has(prev)) {
        dimRimNode(prev);
      }
    }
    litNodes.clear();
    for (const cur of nextLit) litNodes.add(cur);
  };

  const schedule = (x: number, y: number) => {
    latestX = x;
    latestY = y;
    if (!rafId) rafId = requestAnimationFrame(flush);
  };

  document.addEventListener(
    "pointermove",
    (ev) => {
      if (ev.pointerType && ev.pointerType !== "mouse" && ev.pointerType !== "pen") return;
      schedule(ev.clientX, ev.clientY);
    },
    { passive: true },
  );

  document.addEventListener(
    "pointerleave",
    () => {
      schedule(-9999, -9999);
    },
    { passive: true },
  );

  window.addEventListener("blur", clearAll, { passive: true });
}
