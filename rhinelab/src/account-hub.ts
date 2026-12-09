/**
 * 「四声道物理磁带铭牌卡座 × 精密光学折射 2.0」多平台音源与账号枢纽
 * 恒定工业机身几何 + 持久弹簧滑轨 + 方向感知景深推片 + 莱卡棱镜扫光 + 机械滚轮声道码
 */
import "./account-hub.css";
import { escapeHtml } from "./html";
import { loginProfile } from "./player";
import { createScopedTidePlayer, type ScopedTidePlayer } from "./tide-overlay";
import {
  getEnabledPlatforms,
  getSourceModsState,
  isPlatformModEnabled,
  onSourceModsChange,
  openSourceDisclaimerModal,
  pickAndImportModFiles,
} from "./source-mods";
import {
  PLATFORM_META,
  PLATFORM_ORDER,
  kugouFetchUserPlaylists,
  kugouLoginCellphone,
  kugouQrCheck,
  kugouQrStart,
  kugouSendCaptcha,
  loadMultiAuth,
  qqFetchUserPlaylists,
  qqQrCheck,
  qqQrStart,
  saveMultiAuth,
  spotifyFetchLikedTracks,
  spotifyFetchUserPlaylists,
  spotifyLoginCancel,
  spotifyLoginCheck,
  spotifyLoginStart,
  spotifyLoginStatus,
  spotifyLogout,
  type MultiAuthState,
  type MusicPlatform,
  type PlatformAccount,
} from "./providers";

function thumbUrl(url: string, size = 120): string {
  if (!url) return "";
  let next = url.trim().replace(/^http:\/\//i, "https://");
  if (next.includes("{size}")) next = next.replace(/\{size\}/g, String(size));
  if (/music\.126\.net/.test(next) && !next.includes("param=")) {
    return `${next}${next.includes("?") ? "&" : "?"}param=${size}y${size}`;
  }
  return next;
}

function fallbackAvatarForAccount(platform: MusicPlatform, acc: PlatformAccount): string {
  if (acc.avatarUrl) return thumbUrl(acc.avatarUrl, 120);
  if (platform === "qq" && acc.connected) {
    const isWechat = /(?:^|;\s*)login_type=1\b/i.test(acc.cookie || "") || /(?:^|;\s*)(?:qm_keyst|qqmusic_key)=W_X/i.test(acc.cookie || "");
    const uin = String(acc.uid || "").replace(/\D/g, "");
    if (!isWechat && /^\d{5,}$/.test(uin)) {
      return `https://q1.qlogo.cn/g?b=qq&nk=${uin}&s=640`;
    }
  }
  return "";
}

export interface AccountHubCallbacks {
  isPlaying: () => boolean;
  getNeteaseStats: () => { likedCount: number; playlistCount: number; tierLabel: string };
  getAccountTierBadge?: (platform: MusicPlatform) => { label: string; kind: "vip" | "free" | "unknown" } | null;
  getLikedCount?: (platform: MusicPlatform) => number | null;
  onPlayTickSound: () => void;
  onSyncNetease: () => Promise<void>;
  onSyncKugou: () => Promise<void>;
  onSyncQq?: () => Promise<void>;
  onSyncSpotify?: () => Promise<void>;
  onNeteaseLoggedIn: (cookie: string, profile: { nickname: string | null; avatarUrl: string | null }) => Promise<void>;
  onNeteaseSignedOut: () => void;
  onKugouLoggedIn: (account: PlatformAccount) => Promise<void>;
  onKugouSignedOut: () => void;
  onQqLoggedIn?: (account: PlatformAccount) => Promise<void>;
  onQqSignedOut?: () => void;
  onSpotifyLoggedIn?: (account: PlatformAccount) => Promise<void>;
  onSpotifySignedOut?: () => void;
  onPrimaryChanged: (platform: MusicPlatform) => void;
  onNotify: (msg: string) => void;
  onOpenModsSettings?: () => void;
  onOpen?: () => void;
  onClose?: () => void;
}

export interface AccountHubController {
  readonly isOpen: boolean;
  open(initialPlatform?: MusicPlatform): void;
  close(): void;
  toggle(): void;
  syncPlayingReel(playing: boolean): void;
  refreshState(): void;
}

const REEL_SVG =
  `<svg class="hub-deck-reel" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">` +
  `<circle cx="12" cy="12" r="9"/>` +
  `<circle cx="12" cy="12" r="3"/>` +
  `<path d="M12 3v6M12 15v6M3 12h6M15 12h6"/>` +
  `</svg>`;

const PLATFORM_CODE: Record<MusicPlatform, string> = {
  netease: "NCM",
  kugou: "KUGOU",
  qq: "QQM",
  spotify: "SPOTIFY",
};

const RAIL_STEP_PX = 88; // 78px 卡座高度 + 10px 间距

/** 双频精密机械卡扣 + 极轻海岸潮汐呼吸音效（向下=涨潮上扬 / 向上=退潮轻落） */
let detentCtx: AudioContext | null = null;
let detentSuspendTimer: number | null = null;
let tideNoiseBuf: AudioBuffer | null = null;
function playMechanicalDetent(
  channelIndex: number,
  span = 1,
  fallbackTick: () => void,
  tideDir?: "down" | "up",
) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      fallbackTick();
      return;
    }
    if (!detentCtx) detentCtx = new AudioCtx();
    if (detentSuspendTimer !== null) {
      window.clearTimeout(detentSuspendTimer);
      detentSuspendTimer = null;
    }
    if (detentCtx.state === "suspended") void detentCtx.resume();
    const now = detentCtx.currentTime;

    // 低频机械滑块落位阻尼
    const bodyOsc = detentCtx.createOscillator();
    const bodyGain = detentCtx.createGain();
    bodyOsc.type = "triangle";
    const baseHz = 152 + channelIndex * 18;
    bodyOsc.frequency.setValueAtTime(baseHz + span * 14, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(68, now + 0.032);
    bodyGain.gain.setValueAtTime(0.0001, now);
    bodyGain.gain.linearRampToValueAtTime(0.044, now + 0.003);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.036);
    bodyOsc.connect(bodyGain).connect(detentCtx.destination);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.04);

    // 高频金属定位销微触点
    const clickOsc = detentCtx.createOscillator();
    const clickGain = detentCtx.createGain();
    clickOsc.type = "sine";
    clickOsc.frequency.setValueAtTime(1420 + channelIndex * 120, now + 0.006);
    clickOsc.frequency.exponentialRampToValueAtTime(760, now + 0.02);
    clickGain.gain.setValueAtTime(0.0001, now + 0.006);
    clickGain.gain.linearRampToValueAtTime(0.022, now + 0.008);
    clickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);
    clickOsc.connect(clickGain).connect(detentCtx.destination);
    clickOsc.start(now + 0.006);
    clickOsc.stop(now + 0.026);

    // 切卡时叠加一缕极柔和的涨潮 / 退潮水声气韵（仅 280ms，极轻不扰人）
    if (tideDir) {
      if (!tideNoiseBuf) {
        const len = Math.floor(detentCtx.sampleRate * 0.35);
        tideNoiseBuf = detentCtx.createBuffer(1, len, detentCtx.sampleRate);
        const ch = tideNoiseBuf.getChannelData(0);
        let b0 = 0;
        let b1 = 0;
        let b2 = 0;
        for (let i = 0; i < len; i += 1) {
          const w = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + w * 0.029;
          b1 = 0.985 * b1 + w * 0.032;
          b2 = 0.95 * b2 + w * 0.048;
          ch[i] = (b0 + b1 + b2 + w * 0.09) * 0.55;
        }
      }
      const src = detentCtx.createBufferSource();
      src.buffer = tideNoiseBuf;
      const bp = detentCtx.createBiquadFilter();
      bp.type = "bandpass";
      bp.Q.value = 1.4;
      if (tideDir === "down") {
        // 涨潮：温柔上涌
        bp.frequency.setValueAtTime(420, now);
        bp.frequency.exponentialRampToValueAtTime(1120, now + 0.24);
      } else {
        // 退潮：轻柔回落
        bp.frequency.setValueAtTime(1040, now);
        bp.frequency.exponentialRampToValueAtTime(380, now + 0.25);
      }
      const washGain = detentCtx.createGain();
      washGain.gain.setValueAtTime(0.0001, now);
      washGain.gain.linearRampToValueAtTime(0.017, now + 0.07);
      washGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.29);
      src.connect(bp).connect(washGain).connect(detentCtx.destination);
      src.start(now);
      src.stop(now + 0.31);
    }
    // 播完 380ms 自动挂起 detentCtx，释放系统声卡流杜绝空闲底噪
    detentSuspendTimer = window.setTimeout(() => {
      detentSuspendTimer = null;
      if (detentCtx && detentCtx.state === "running") {
        void detentCtx.suspend().catch(() => {});
      }
    }, 380);
  } catch {
    fallbackTick();
  }
}

/** 极短精密仪表字符定格解码（180ms，不花哨） */
function runTelemetryDecode(el: HTMLElement | null, target: string) {
  if (!el) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    el.textContent = target;
    return;
  }
  const glyphs = "0123456789ABCDEFGHKMNQSVX";
  let frame = 0;
  const totalFrames = 7;
  const tick = () => {
    if (!el.isConnected) return;
    frame += 1;
    if (frame >= totalFrames) {
      el.textContent = target;
      return;
    }
    const locked = Math.floor((frame / totalFrames) * target.length);
    let out = "";
    for (let i = 0; i < target.length; i += 1) {
      if (i < locked) out += target[i];
      else out += glyphs[(frame * 7 + i * 11) % glyphs.length];
    }
    el.textContent = out;
    window.setTimeout(tick, 24);
  };
  tick();
}

export function createAccountHub(callbacks: AccountHubCallbacks): AccountHubController {
  let backdrop: HTMLElement | null = null;
  let selectedPlatform: MusicPlatform = "netease";
  let lastDeckIndex = 0;
  let authTabMode: "qr" | "alt" = "qr";
  let pollTimer: number | undefined;
  let sliderStretchTimer: number | undefined;
  let scopedTide: ScopedTidePlayer | null = null;
  let qrSessionToken = 0;
  let activeSpotifyAuthKey = "";
  let lastRenderedPaneSig = "";

  function paneStateSignature(auth: ReturnType<typeof loadMultiAuth>, plat: MusicPlatform): string {
    const acc = auth.accounts[plat];
    const badge = callbacks.getAccountTierBadge?.(plat);
    const badgeSig = badge ? `${badge.kind}:${badge.label}` : "";
    return `${plat}|${acc.connected ? 1 : 0}|${acc.sessionExpired ? 1 : 0}|${auth.primaryPlatform === plat ? 1 : 0}|${acc.connected ? `${acc.nickname || ""}|${acc.tierLabel || ""}|${badgeSig}|${acc.playlistCount ?? -1}|${acc.likedCount ?? -1}` : ""}`;
  }

  function stopTideTransition() {
    scopedTide?.cancel();
  }

  function stopPolling() {
    if (pollTimer !== undefined) {
      window.clearInterval(pollTimer);
      pollTimer = undefined;
    }
    if (activeSpotifyAuthKey) {
      const k = activeSpotifyAuthKey;
      activeSpotifyAuthKey = "";
      void spotifyLoginCancel(k);
    }
    qrSessionToken += 1;
  }

  function close() {
    stopPolling();
    scopedTide?.destroy();
    scopedTide = null;
    if (sliderStretchTimer !== undefined) {
      window.clearTimeout(sliderStretchTimer);
      sliderStretchTimer = undefined;
    }
    if (!backdrop) return;
    const node = backdrop;
    backdrop = null;
    node.classList.remove("is-open");
    window.removeEventListener("keydown", onKeyDown, true);
    callbacks.onClose?.();
    window.setTimeout(() => node.remove(), 220);
  }

  function activePlatformList(): MusicPlatform[] {
    return getEnabledPlatforms();
  }

  function switchDeck(next: MusicPlatform, playSound = true) {
    const list = activePlatformList();
    if (!backdrop || next === selectedPlatform || !list.includes(next)) return;
    const prevIdx = Math.max(0, list.indexOf(selectedPlatform));
    const nextIdx = Math.max(0, list.indexOf(next));
    const dir: "down" | "up" = nextIdx >= prevIdx ? "down" : "up";
    const span = Math.abs(nextIdx - prevIdx);
    lastDeckIndex = prevIdx;
    selectedPlatform = next;
    authTabMode = "qr";
    if (playSound) playMechanicalDetent(nextIdx, span, callbacks.onPlayTickSound, dir);
    // 键盘或代码切卡时清除旧按钮焦点，避免残留聚焦态
    if (document.activeElement instanceof HTMLElement && backdrop.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    updateModal({ transition: dir, prevIdx, span });
  }

  function onKeyDown(e: KeyboardEvent) {
    if (!backdrop) return;
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
      return;
    }
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;

    const list = activePlatformList();
    if (!list.length) return;
    const curIdx = Math.max(0, list.indexOf(selectedPlatform));
    if (e.key === "ArrowDown") {
      e.preventDefault();
      e.stopPropagation();
      switchDeck(list[(curIdx + 1) % list.length]);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation();
      switchDeck(list[(curIdx - 1 + list.length) % list.length]);
    } else if (e.key >= "1" && e.key <= String(list.length)) {
      e.preventDefault();
      e.stopPropagation();
      const target = list[Number(e.key) - 1];
      if (target) switchDeck(target);
    }
  }

  function currentAuth(): MultiAuthState {
    const st = loadMultiAuth();
    const neCookie = localStorage.getItem("cookie");
    if (neCookie && !st.accounts.netease.connected) {
      st.accounts.netease = { ...st.accounts.netease, connected: true, cookie: neCookie };
    } else if (!neCookie && st.accounts.netease.connected) {
      st.accounts.netease = { connected: false };
    }
    return st;
  }

  function applyModalAccent(modal: HTMLElement, platform: MusicPlatform) {
    const hasOnline = activePlatformList().length > 0;
    const rgbStr = hasOnline ? PLATFORM_META[platform].accentRgb : "118, 168, 151";
    const [r, g, b] = rgbStr.split(",").map((v) => v.trim());
    if (r && g && b) {
      modal.style.setProperty("--hub-r", r);
      modal.style.setProperty("--hub-g", g);
      modal.style.setProperty("--hub-b", b);
    }
    const stage = modal.querySelector<HTMLElement>(".hub-stage");
    if (stage) stage.dataset.deck = hasOnline ? platform : "local";
  }

  /** 首次打开或热插拔模组后构建持久化左栏（滑块与卡片不销毁重建，确保弹簧物理滑移 100% 丝滑） */
  function buildPersistentRail(modal: HTMLElement) {
    const rail = modal.querySelector<HTMLElement>(".hub-rail");
    const body = modal.querySelector<HTMLElement>(".hub-body");
    if (!rail) return;
    const list = activePlatformList();
    body?.classList.toggle("is-pure-local", list.length === 0);
    if (!list.length) {
      rail.hidden = true;
      rail.innerHTML = "";
      return;
    }
    rail.hidden = false;

    const notchesHtml = list.map(
      (_, idx) => `<i class="hub-ruler-notch" data-notch-idx="${idx}" style="top:${39 + idx * RAIL_STEP_PX}px"></i>`,
    ).join("");

    const cardsHtml = list.map((pid) => {
      const meta = PLATFORM_META[pid];
      return (
        `<button type="button" class="hub-deck-card" data-hub-platform="${pid}" style="--card-accent:${meta.accentRgb}">` +
        `<span class="hub-deck-icon">${meta.iconSvg}</span>` +
        `<span class="hub-deck-info">` +
        `<span class="hub-deck-top"><span class="hub-deck-name">${meta.name}</span><span class="hub-primary-chip" hidden>主音源</span></span>` +
        `<span class="hub-deck-sub"><i class="hub-status-dot"></i><span class="hub-deck-sub-text">未连接</span></span>` +
        `</span>` +
        `<span class="hub-deck-reel-slot"></span>` +
        `</button>`
      );
    }).join("");

    rail.innerHTML =
      `<div class="hub-rail-track">` +
      `<div class="hub-rail-ruler" aria-hidden="true">${notchesHtml}</div>` +
      `<div class="hub-spring-slider" aria-hidden="true"></div>` +
      cardsHtml +
      `</div>`;

    rail.querySelectorAll<HTMLButtonElement>(".hub-deck-card").forEach((card) => {
      card.addEventListener("pointermove", (ev) => {
        const rect = card.getBoundingClientRect();
        const nx = (ev.clientX - rect.left) / Math.max(1, rect.width);
        const ny = (ev.clientY - rect.top) / Math.max(1, rect.height);
        const rx = (0.5 - ny) * 9.5;
        const ry = (nx - 0.5) * 10.5;
        card.style.setProperty("--rx", `${rx.toFixed(2)}deg`);
        card.style.setProperty("--ry", `${ry.toFixed(2)}deg`);
        card.style.setProperty("--mx", `${Math.round(nx * 100)}%`);
        card.style.setProperty("--my", `${Math.round(ny * 100)}%`);
      });
      card.addEventListener("pointerleave", () => {
        card.style.setProperty("--rx", "0deg");
        card.style.setProperty("--ry", "0deg");
      });
      card.addEventListener("click", () => {
        const next = card.dataset.hubPlatform as MusicPlatform;
        if (next) switchDeck(next, true);
      });
    });
  }

  /** 原地同步左栏滑块位置、惯性拉伸与各平台实时状态 */
  function syncRail(modal: HTMLElement, auth: MultiAuthState, span = 0) {
    const list = activePlatformList();
    if (!list.length) return;
    const selIdx = Math.max(0, list.indexOf(selectedPlatform));
    const slider = modal.querySelector<HTMLElement>(".hub-spring-slider");
    if (slider) {
      slider.style.setProperty("--rail-y", `${selIdx * RAIL_STEP_PX}px`);
      if (span >= 1) {
        const stretch = Math.min(1.09, 1 + span * 0.032);
        slider.style.setProperty("--rail-sy", String(stretch));
        if (sliderStretchTimer !== undefined) window.clearTimeout(sliderStretchTimer);
        sliderStretchTimer = window.setTimeout(() => {
          slider.style.setProperty("--rail-sy", "1");
        }, 145);
      } else {
        slider.style.setProperty("--rail-sy", "1");
      }
    }

    modal.querySelectorAll<HTMLElement>(".hub-ruler-notch").forEach((notch) => {
      notch.classList.toggle("is-active", Number(notch.dataset.notchIdx) === selIdx);
    });

    const playing = callbacks.isPlaying();
    modal.querySelectorAll<HTMLButtonElement>(".hub-deck-card").forEach((card) => {
      const pid = card.dataset.hubPlatform as MusicPlatform;
      if (!pid) return;
      const meta = PLATFORM_META[pid];
      const acc = auth.accounts[pid];
      const isSelected = pid === selectedPlatform;
      const isPrimary = auth.primaryPlatform === pid;
      card.classList.toggle("is-selected", isSelected);

      const chip = card.querySelector<HTMLElement>(".hub-primary-chip");
      if (chip) chip.hidden = !isPrimary;

      const dot = card.querySelector<HTMLElement>(".hub-status-dot");
      if (dot) dot.classList.toggle("is-live", acc.connected && !acc.sessionExpired);

      const subEl = card.querySelector<HTMLElement>(".hub-deck-sub-text");
      if (subEl) {
        subEl.textContent = acc.connected
          ? acc.sessionExpired
            ? "登录已失效"
            : acc.nickname || `${meta.shortName}已连接`
          : "未连接";
      }

      const reelSlot = card.querySelector<HTMLElement>(".hub-deck-reel-slot");
      if (reelSlot) {
        if (isPrimary) {
          const existing = reelSlot.querySelector<SVGElement>(".hub-deck-reel");
          if (existing) existing.classList.toggle("is-spinning", playing);
          else {
            reelSlot.innerHTML = REEL_SVG.replace(
              'class="hub-deck-reel"',
              `class="hub-deck-reel${playing ? " is-spinning" : ""}"`,
            );
          }
        } else {
          reelSlot.innerHTML = "";
        }
      }
    });
  }

  /**
   * 复用全局「深海潮汐」WebGL 3 层旋转 fBM + 解析脊噪声分形海浪着色器：
   * - 仅在右侧舞台区域播放纯海浪与蕾丝泡沫，绝不触发黑白主题切换
   * - 向下切 = 涨潮（自下而上涌过）；向上切 = 退潮（自上而下褪去）
   * - 新旧面板以柔边渐变遮罩紧贴分形浪峰交接，零硬边、零重影
   */
  function runTideTransition(
    _modal: HTMLElement,
    oldPane: HTMLElement | null,
    newPane: HTMLElement,
    dir: "down" | "up",
    _accentRgb: string,
  ) {
    stopTideTransition();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!scopedTide || !oldPane || reduced) {
      oldPane?.remove();
      return;
    }

    const surge = dir === "down";
    oldPane.classList.add("is-tide-leaving");
    newPane.classList.add("is-tide-entering");

    // 初始帧先藏住新面板，等待分形海浪卷出
    const initMask = surge
      ? "linear-gradient(to top, #000 -24%, transparent -2%)"
      : "linear-gradient(to top, transparent 102%, #000 124%)";
    newPane.style.maskImage = initMask;
    newPane.style.webkitMaskImage = initMask;

    scopedTide.trigger({
      surge,
      durationMs: 920,
      onFrame: (progress, waveFrontUv) => {
        const cutPct = waveFrontUv * 100;
        if (surge) {
          const newMask = `linear-gradient(to top, #000 ${(cutPct - 18).toFixed(1)}%, transparent ${(cutPct + 6).toFixed(1)}%)`;
          const oldMask = `linear-gradient(to top, transparent ${(cutPct - 12).toFixed(1)}%, #000 ${(cutPct + 12).toFixed(1)}%)`;
          newPane.style.maskImage = newMask;
          newPane.style.webkitMaskImage = newMask;
          oldPane.style.maskImage = oldMask;
          oldPane.style.webkitMaskImage = oldMask;
          newPane.style.transform = `translate3d(0, ${((1 - progress) * 8).toFixed(2)}px, 0)`;
          oldPane.style.transform = `translate3d(0, ${(-progress * 6).toFixed(2)}px, 0)`;
        } else {
          const newMask = `linear-gradient(to top, transparent ${(cutPct - 6).toFixed(1)}%, #000 ${(cutPct + 18).toFixed(1)}%)`;
          const oldMask = `linear-gradient(to top, #000 ${(cutPct - 12).toFixed(1)}%, transparent ${(cutPct + 12).toFixed(1)}%)`;
          newPane.style.maskImage = newMask;
          newPane.style.webkitMaskImage = newMask;
          oldPane.style.maskImage = oldMask;
          oldPane.style.webkitMaskImage = oldMask;
          newPane.style.transform = `translate3d(0, ${(-(1 - progress) * 8).toFixed(2)}px, 0)`;
          oldPane.style.transform = `translate3d(0, ${(progress * 6).toFixed(2)}px, 0)`;
        }
      },
      onComplete: () => {
        oldPane.remove();
        newPane.classList.remove("is-tide-entering");
        newPane.style.maskImage = "";
        newPane.style.webkitMaskImage = "";
        newPane.style.transform = "";
      },
    });
  }

  /** 生成统一的 Zone 1 顶带（带机械滚轮声道码） */
  function buildHeaderHtml(
    platform: MusicPlatform,
    title: string,
    desc: string,
    stateLabel: string,
    isLive: boolean,
    startDrumIdx: number,
  ): string {
    return (
      `<div class="hub-pane-head">` +
      `<div class="hub-pane-head-main">` +
      `<div class="hub-telemetry">` +
      `<span>CH-</span>` +
      `<span class="hub-drum-window"><span class="hub-drum-strip" style="--drum-idx:${startDrumIdx}"><span>01</span><span>02</span><span>03</span><span>04</span></span></span>` +
      `<span class="hub-telemetry-sep">//</span>` +
      `<span class="hub-telemetry-code">${PLATFORM_CODE[platform]}</span>` +
      `</div>` +
      `<h3 class="hub-pane-title">${title}</h3>` +
      `<p class="hub-pane-desc">${desc}</p>` +
      `</div>` +
      `<span class="hub-state-tag${isLive ? " is-live" : ""}"><i class="hub-status-dot${isLive ? " is-live" : ""}"></i>${stateLabel}</span>` +
      `</div>`
    );
  }

  /** 渲染右侧舞台（支持 60fps 海岸涨潮 / 退潮浪峰交接 + 机械滚轮同步） */
  function renderRightPane(
    modal: HTMLElement,
    auth: MultiAuthState,
    opts: { transition?: "down" | "up" | "flip" | "none"; prevIdx?: number },
  ) {
    stopPolling();
    stopTideTransition();
    const viewport = modal.querySelector<HTMLElement>(".hub-stage-viewport");
    if (!viewport) return;

    const list = activePlatformList();
    if (!list.length) {
      const modSt = getSourceModsState();
      const canEnableBuiltin = Boolean(modSt.hasBundledMods && !modSt.builtinConsentAccepted);
      viewport.innerHTML =
        `<div class="hub-pane hub-pure-local-stage">` +
        `<div class="hub-pure-ico" aria-hidden="true">⬡</div>` +
        `<h3 class="hub-pure-title">当前处于纯净本地模式</h3>` +
        `<p class="hub-pure-sub">${
          canEnableBuiltin
            ? "内置在线音源尚未确认启用。阅读并同意使用协议与免责声明后即可零重启启用，也可直接导入外部 .aureel-mod.zip 模组包。"
            : "尚未启用在线音源模组。将 .aureel-mod.zip 拖入窗口，或在「设置 → 音源模组」导入模组包与订阅源即可解锁在线曲库。"
        }</p>` +
        `<div class="hub-pure-actions">` +
        (canEnableBuiltin
          ? `<button type="button" class="hub-btn is-primary" id="hub-pure-consent-btn">查看声明并启用内置音源</button>` +
            `<button type="button" class="hub-btn" id="hub-pure-import-btn">导入外部模组</button>` +
            `<button type="button" class="hub-btn" id="hub-pure-manage-btn">模组管理</button>`
          : `<button type="button" class="hub-btn is-primary" id="hub-pure-import-btn">导入音源模组</button>` +
            `<button type="button" class="hub-btn" id="hub-pure-manage-btn">打开模组管理</button>`) +
        `</div>` +
        `</div>`;
      viewport.querySelector<HTMLButtonElement>("#hub-pure-consent-btn")?.addEventListener("click", () => {
        openSourceDisclaimerModal({
          mode: "consent",
          onNotify: (msg) => callbacks.onNotify(msg),
        });
      });
      viewport.querySelector<HTMLButtonElement>("#hub-pure-import-btn")?.addEventListener("click", () => {
        void pickAndImportModFiles().then((res) => {
          if (res.canceled) return;
          if (res.installed.length) {
            callbacks.onNotify(`已热加载：${res.installed.map((m) => m.shortName || m.name).join("、")}`);
          } else if (res.errors.length) {
            callbacks.onNotify(`导入失败：${res.errors[0].message}`);
          }
        });
      });
      viewport.querySelector<HTMLButtonElement>("#hub-pure-manage-btn")?.addEventListener("click", () => {
        close();
        callbacks.onOpenModsSettings?.();
      });
      return;
    }

    if (!list.includes(selectedPlatform)) {
      selectedPlatform = list[0];
    }
    const curIdx = Math.max(0, list.indexOf(selectedPlatform));
    const prevIdx = opts.prevIdx ?? curIdx;
    const transition = opts.transition ?? "none";

    const existingPanes = Array.from(viewport.querySelectorAll<HTMLElement>(".hub-pane"));
    const primaryOld = existingPanes.length ? existingPanes[existingPanes.length - 1] : null;
    for (const extra of existingPanes) {
      if (extra !== primaryOld) extra.remove();
    }
    if (transition !== "down" && transition !== "up") {
      primaryOld?.remove();
    }

    const meta = PLATFORM_META[selectedPlatform];
    const acc = auth.accounts[selectedPlatform];
    const isPrimary = auth.primaryPlatform === selectedPlatform;

    const pane = document.createElement("div");
    pane.className = "hub-pane";
    if (transition === "flip") pane.classList.add("is-flip-in");

    if (acc.connected) {
      renderConnectedPane(pane, selectedPlatform, acc, isPrimary, prevIdx);
    } else if (meta.supportsOAuth) {
      renderSpotifyOAuthPane(pane, prevIdx);
    } else if (meta.supportsQr) {
      renderQrOrSmsPane(pane, selectedPlatform, prevIdx);
    } else {
      renderCookieVaultPane(pane, selectedPlatform, prevIdx);
    }

    viewport.appendChild(pane);

    if (transition === "down" || transition === "up") {
      runTideTransition(modal, primaryOld, pane, transition, meta.accentRgb);
      const drum = pane.querySelector<HTMLElement>(".hub-drum-strip");
      if (drum) {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            drum.style.setProperty("--drum-idx", String(curIdx));
          });
        });
      }
      runTelemetryDecode(pane.querySelector<HTMLElement>(".hub-telemetry-code"), PLATFORM_CODE[selectedPlatform]);
    } else {
      const drum = pane.querySelector<HTMLElement>(".hub-drum-strip");
      if (drum) drum.style.setProperty("--drum-idx", String(curIdx));
    }
  }

  /** 2A：已连接态 — 核桃实体通行证铭牌卡（固定三段骨架） */
  function renderConnectedPane(
    pane: HTMLElement,
    platform: MusicPlatform,
    acc: PlatformAccount,
    isPrimary: boolean,
    startDrumIdx: number,
  ) {
    const meta = PLATFORM_META[platform];
    const neStats = platform === "netease" ? callbacks.getNeteaseStats() : null;
    const liveLiked = callbacks.getLikedCount?.(platform);
    const likedVal =
      platform === "netease"
        ? String(neStats?.likedCount ?? 0)
        : typeof liveLiked === "number"
          ? String(liveLiked)
          : typeof acc.likedCount === "number"
            ? String(acc.likedCount)
            : "—";
    const plVal =
      platform === "netease"
        ? String(neStats?.playlistCount ?? 0)
        : typeof acc.playlistCount === "number"
          ? String(acc.playlistCount)
          : "—";
    const isExpired = Boolean(acc.sessionExpired);
    const liveBadge = !isExpired ? callbacks.getAccountTierBadge?.(platform) : null;
    const tierText = isExpired
      ? "登录已过期 · 请重新登录"
      : liveBadge?.label ||
        (platform === "netease"
          ? neStats?.tierLabel || "网易云账号"
          : acc.tierLabel || `${meta.shortName}已连接`);
    const badgeClass = isExpired
      ? "hub-badge is-expired"
      : liveBadge?.kind === "vip"
        ? "hub-badge is-vip"
        : liveBadge?.kind === "free"
          ? "hub-badge is-free"
          : "hub-badge";
    const avatarSrc = fallbackAvatarForAccount(platform, acc);

    pane.innerHTML =
      buildHeaderHtml(platform, meta.name, meta.tagline, isExpired ? "EXPIRED" : "SYNCED", !isExpired, startDrumIdx) +
      `<div class="hub-chamber-wrap">` +
      `<div class="hub-chamber">` +
      `<div class="hub-pass-top">` +
      `<span class="hub-avatar">${avatarSrc ? `<img alt="" src="${escapeHtml(avatarSrc)}" referrerpolicy="no-referrer" decoding="async"/>` : "♪"}</span>` +
      `<div class="hub-user-meta">` +
      `<strong>${escapeHtml(acc.nickname || `${meta.shortName}账号`)}</strong>` +
      `<div class="hub-user-badges"><span class="${badgeClass}">${escapeHtml(tierText)}</span>${isPrimary ? `<span class="hub-primary-chip">当前主音源</span>` : ""}</div>` +
      `</div>` +
      `</div>` +
      `<div class="hub-pass-divider"></div>` +
      `<div class="hub-metrics">` +
      `<div class="hub-metric"><b>${escapeHtml(likedVal)}</b><span>喜欢曲目</span></div>` +
      `<div class="hub-metric"><b>${escapeHtml(plVal)}</b><span>个人歌单</span></div>` +
      `<div class="hub-metric"><b>${escapeHtml(meta.lyricEngine)}</b><span>歌词引擎</span></div>` +
      `</div>` +
      `</div>` +
      `</div>` +
      `<div class="hub-actions">` +
      `<div class="hub-actions-group">` +
      (isExpired
        ? `<button type="button" class="hub-btn is-primary" id="hub-relogin-btn">↻ 重新登录 ${meta.shortName}</button>`
        : `<button type="button" class="hub-btn is-primary${isPrimary ? " is-primary-locked" : ""}" id="hub-set-primary" ${isPrimary ? "disabled" : ""}>${isPrimary ? `<i class="hub-primary-dot" aria-hidden="true"></i><span>当前主音源</span>` : `设 ${meta.shortName} 为主音源`}</button>`) +
      `<button type="button" class="hub-btn" id="hub-sync-btn">↻ 同步曲库</button>` +
      `</div>` +
      `<button type="button" class="hub-btn is-danger" id="hub-signout-btn">退出登录</button>` +
      `</div>`;

    pane.querySelector<HTMLImageElement>(".hub-avatar img")?.addEventListener("error", (ev) => {
      const img = ev.currentTarget as HTMLImageElement;
      const box = img.parentElement;
      if (box) box.textContent = "♪";
    });

    pane.querySelector<HTMLButtonElement>("#hub-relogin-btn")?.addEventListener("click", () => {
      const nextAuth = currentAuth();
      nextAuth.accounts[platform] = { connected: false };
      saveMultiAuth(nextAuth);
      if (platform === "netease") localStorage.removeItem("cookie");
      updateModal({ transition: "none" });
    });

    pane.querySelector<HTMLButtonElement>("#hub-set-primary")?.addEventListener("click", (ev) => {
      const btn = ev.currentTarget as HTMLButtonElement;
      if (btn.disabled) return;
      const nextAuth = currentAuth();
      nextAuth.primaryPlatform = platform;
      saveMultiAuth(nextAuth);
      playMechanicalDetent(PLATFORM_ORDER.indexOf(platform), 1, callbacks.onPlayTickSound);
      btn.disabled = true;
      btn.classList.add("is-primary-locked", "is-locking");
      btn.innerHTML = `<i class="hub-primary-dot" aria-hidden="true"></i><span>当前主音源</span>`;
      callbacks.onPrimaryChanged(platform);
      window.setTimeout(() => {
        if (backdrop && selectedPlatform === platform) updateModal({ transition: "none" });
      }, 340);
    });

    pane.querySelector<HTMLButtonElement>("#hub-sync-btn")?.addEventListener("click", async (ev) => {
      const btn = ev.currentTarget as HTMLButtonElement;
      btn.disabled = true;
      btn.textContent = "同步中…";
      try {
        if (platform === "netease") await callbacks.onSyncNetease();
        else if (platform === "kugou") await callbacks.onSyncKugou();
        else if (platform === "qq") await callbacks.onSyncQq?.();
        else if (platform === "spotify") await callbacks.onSyncSpotify?.();
        btn.textContent = "✓ 同步完成";
        window.setTimeout(() => {
          if (backdrop) updateModal({ transition: "none" });
        }, 850);
      } catch {
        btn.disabled = false;
        btn.textContent = "↻ 同步曲库";
      }
    });

    pane.querySelector<HTMLButtonElement>("#hub-signout-btn")?.addEventListener("click", () => {
      const nextAuth = currentAuth();
      const wasPrimary = nextAuth.primaryPlatform === platform;
      nextAuth.accounts[platform] = { connected: false };
      let fallbackPlat: MusicPlatform = nextAuth.primaryPlatform;
      if (wasPrimary) {
        const enabledList = activePlatformList();
        fallbackPlat =
          enabledList.find((p) => p !== platform && nextAuth.accounts[p].connected) ??
          enabledList[0] ??
          "netease";
        nextAuth.primaryPlatform = fallbackPlat;
      }
      saveMultiAuth(nextAuth);
      if (wasPrimary) callbacks.onPrimaryChanged(fallbackPlat);
      if (platform === "netease") callbacks.onNeteaseSignedOut();
      else if (platform === "kugou") callbacks.onKugouSignedOut();
      else if (platform === "qq") callbacks.onQqSignedOut?.();
      else if (platform === "spotify") {
        void spotifyLogout();
        callbacks.onSpotifySignedOut?.();
      } else callbacks.onNotify(`已清除 ${meta.name} 本地凭证`);
      updateModal({ transition: "flip" });
    });
  }

  /** 2B：未登录态 — 横排光学取景框 + 腔体内精密水平滑移（酷狗支持短信、QQ 支持 Cookie 兜底） */
  function renderQrOrSmsPane(pane: HTMLElement, platform: MusicPlatform, startDrumIdx: number) {
    const meta = PLATFORM_META[platform];
    const hasAlt = meta.supportsSms || meta.supportsCookie;
    const mode: "qr" | "alt" = hasAlt ? authTabMode : "qr";
    const isSms = platform === "kugou";
    const serviceLabel = "内置本地服务";
    const qrTabTitle = "光学扫码";
    const altTabTitle = isSms ? "短信验证" : "Cookie";
    const altModeCode = isSms ? "CELLPHONE OTP" : "COOKIE VAULT";
    const altStateTag = isSms ? "SMS AUTH" : "COOKIE";

    const buildChamberInner = (m: "qr" | "alt") => {
      if (m === "alt" && isSms) {
        return (
          `<div class="hub-sms-layout">` +
          `<p class="hub-sms-tip">输入酷狗音乐绑定手机号，通过一次性短信验证码安全接入本机曲库。</p>` +
          `<div class="hub-input-row"><input class="hub-input" id="hub-kg-mobile" type="tel" placeholder="输入 11 位手机号" maxlength="11"/><button type="button" class="hub-btn" id="hub-kg-send">获取验证码</button></div>` +
          `<div class="hub-input-row"><input class="hub-input" id="hub-kg-code" type="text" placeholder="输入 6 位短信验证码" maxlength="8"/></div>` +
          `</div>`
        );
      }
      if (m === "alt") {
        const hintText = "若扫码受限，可打开 y.qq.com 登录后复制含 uin 与 qqmusic_key 的 Cookie 粘贴下方。";
        return (
          `<div class="hub-vault-layout">` +
          `<p class="hub-vault-tip">${hintText}</p>` +
          `<textarea class="hub-textarea" id="hub-cookie-input" placeholder="粘贴 ${meta.name} Cookie（仅存本机）…"></textarea>` +
          `<input class="hub-input" id="hub-cookie-nick" type="text" placeholder="自定义显示昵称（可选，如：我的 ${meta.shortName}）"/>` +
          `</div>`
        );
      }
      const step1 =
        platform === "qq"
          ? "打开手机 QQ 扫一扫授权 QQ 音乐"
          : `打开手机端 ${meta.qrAppName}`;
      return (
        `<div class="hub-qr-layout">` +
        `<div class="hub-qr-frame is-loading" id="hub-qr-frame">` +
        `<i class="hub-qr-corner tl"></i><i class="hub-qr-corner tr"></i><i class="hub-qr-corner bl"></i><i class="hub-qr-corner br"></i>` +
        `<div class="hub-qr-beam" aria-hidden="true"></div>` +
        `<span class="hub-qr-placeholder">唤醒光学取景仪…</span>` +
        `</div>` +
        `<div class="hub-qr-aside">` +
        `<ul class="hub-qr-steps">` +
        `<li><span>${step1}</span></li>` +
        `<li><span>扫码确认登录授权</span></li>` +
        `<li><span>登录状态仅保存在本机，可多平台并存</span></li>` +
        `</ul>` +
        `<div class="hub-status-pill" id="hub-qr-pill"><i class="hub-status-dot"></i><span>等待生成二维码…</span></div>` +
        `</div>` +
        `</div>`
      );
    };

    const buildFooterInner = (m: "qr" | "alt") => {
      if (m === "alt" && isSms) {
        return `<span class="hub-status-pill">酷狗 · ${serviceLabel}</span><button type="button" class="hub-btn is-primary" id="hub-kg-sms-login">登录酷狗音乐</button>`;
      }
      if (m === "alt") {
        return `<span class="hub-status-pill">${meta.shortName} · ${serviceLabel}</span><button type="button" class="hub-btn is-primary" id="hub-cookie-save">保存本地凭证</button>`;
      }
      const curAuth = currentAuth();
      const guestPrimaryBtn =
        curAuth.primaryPlatform !== platform
          ? `<button type="button" class="hub-btn" id="hub-guest-primary">游客体验主音源</button>`
          : "";
      return (
        `<span class="hub-status-pill">实时加密握手 · ${serviceLabel}</span>` +
        `<div class="hub-actions-group">${guestPrimaryBtn}<button type="button" class="hub-btn" id="hub-qr-refresh">↻ 刷新二维码</button></div>`
      );
    };

    const segHtml = hasAlt
      ? `<div class="hub-seg" data-mode="${mode === "alt" ? "sms" : "qr"}" role="tablist" aria-label="登录方式">` +
        `<span class="hub-seg-thumb" aria-hidden="true"></span>` +
        `<button type="button" class="hub-seg-btn${mode === "qr" ? " is-active" : ""}" data-auth-mode="qr">${qrTabTitle}</button>` +
        `<button type="button" class="hub-seg-btn${mode === "alt" ? " is-active" : ""}" data-auth-mode="alt">${altTabTitle}</button>` +
        `</div>`
      : `<span class="hub-auth-label">OPTICAL QR SCANNER</span>`;

    pane.innerHTML =
      buildHeaderHtml(platform, `连接 ${meta.name}`, meta.tagline, mode === "alt" ? altStateTag : "OPTICAL QR", false, startDrumIdx) +
      `<div class="hub-chamber-wrap">` +
      `<div class="hub-chamber">` +
      `<div class="hub-auth-bar"><span class="hub-auth-label" id="hub-auth-mode-label">${mode === "alt" ? altModeCode : "LIVE VIEWFINDER"}</span>${segHtml}</div>` +
      `<div class="hub-auth-content"><div class="hub-auth-view">${buildChamberInner(mode)}</div></div>` +
      `</div>` +
      `</div>` +
      `<div class="hub-actions">${buildFooterInner(mode)}</div>`;

    const bindCookieVaultForm = () => {
      pane.querySelector<HTMLButtonElement>("#hub-cookie-save")?.addEventListener("click", async () => {
        const cookieVal = pane.querySelector<HTMLTextAreaElement>("#hub-cookie-input")?.value.trim() || "";
        const nickVal = pane.querySelector<HTMLInputElement>("#hub-cookie-nick")?.value.trim() || "";
        if (cookieVal.length < 8) {
          callbacks.onNotify("请先粘贴完整的平台 Cookie 或 sessionid");
          return;
        }
        const nextAuth = currentAuth();
        const uinMatch = cookieVal.match(/(?:^|;\s*)(?:uin|wxuin)=[oO]?(\d+)/);
        const acc: PlatformAccount = {
          connected: true,
          uid: uinMatch?.[1],
          cookie: cookieVal,
          nickname: nickVal || (uinMatch?.[1] ? `QQ 音乐 ${uinMatch[1].slice(-4)}` : `${meta.shortName}已连接`),
          tierLabel: `${meta.shortName} Cookie 凭证`,
          updatedAt: Date.now(),
        };
        nextAuth.accounts[platform] = acc;
        saveMultiAuth(nextAuth);
        if (platform === "qq") {
          void qqFetchUserPlaylists().then((pls) => {
            const cur = currentAuth();
            if (cur.accounts.qq.connected) {
              cur.accounts.qq.playlistCount = pls.length;
              saveMultiAuth(cur);
              if (backdrop && selectedPlatform === "qq") updateModal({ transition: "none" });
            }
          });
          await callbacks.onQqLoggedIn?.(acc);
        }
        playMechanicalDetent(PLATFORM_ORDER.indexOf(platform), 1, callbacks.onPlayTickSound);
        updateModal({ transition: "flip" });
      });
    };

    const activateModeHandlers = (m: "qr" | "alt", viewEl: HTMLElement) => {
      if (m === "alt" && isSms) {
        stopPolling();
        bindKugouSmsForm(pane);
        window.setTimeout(() => {
          viewEl.querySelector<HTMLInputElement>("#hub-kg-mobile")?.focus({ preventScroll: true });
        }, 210);
      } else if (m === "alt") {
        stopPolling();
        bindCookieVaultForm();
        window.setTimeout(() => {
          viewEl.querySelector<HTMLTextAreaElement>("#hub-cookie-input")?.focus({ preventScroll: true });
        }, 210);
      } else {
        const startFlow = () => {
          if (platform === "netease") void startNeteaseQrFlow(viewEl);
          else if (platform === "kugou") void startKugouQrFlow(viewEl);
          else if (platform === "qq") void startQqQrFlow(viewEl);
        };
        pane.querySelector<HTMLButtonElement>("#hub-qr-refresh")?.addEventListener("click", () => {
          playMechanicalDetent(PLATFORM_ORDER.indexOf(platform), 0, callbacks.onPlayTickSound);
          setQrUi(viewEl, { stateClass: "is-loading", pillText: "正在重新生成二维码…" });
          startFlow();
        });
        pane.querySelector<HTMLButtonElement>("#hub-guest-primary")?.addEventListener("click", () => {
          const nextAuth = currentAuth();
          nextAuth.primaryPlatform = platform;
          saveMultiAuth(nextAuth);
          playMechanicalDetent(PLATFORM_ORDER.indexOf(platform), 1, callbacks.onPlayTickSound);
          callbacks.onPrimaryChanged(platform);
          updateModal({ transition: "none" });
        });
        startFlow();
      }
    };

    // 原地精密光学水平滑移切换（不重绘外框与标题，仅驱动滑块与腔体内部交接）
    const seg = pane.querySelector<HTMLElement>(".hub-seg");
    pane.querySelectorAll<HTMLButtonElement>("[data-auth-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextMode = btn.dataset.authMode as "qr" | "alt";
        if (!nextMode || nextMode === authTabMode) return;
        const goingAlt = nextMode === "alt";
        authTabMode = nextMode;
        playMechanicalDetent(PLATFORM_ORDER.indexOf(platform), 0, callbacks.onPlayTickSound);

        if (seg) seg.dataset.mode = goingAlt ? "sms" : "qr";
        pane.querySelectorAll<HTMLButtonElement>("[data-auth-mode]").forEach((b) => {
          b.classList.toggle("is-active", b.dataset.authMode === nextMode);
        });

        const modeLabel = pane.querySelector<HTMLElement>("#hub-auth-mode-label");
        if (modeLabel) modeLabel.textContent = goingAlt ? altModeCode : "LIVE VIEWFINDER";
        const stateTag = pane.querySelector<HTMLElement>(".hub-state-tag");
        if (stateTag) stateTag.innerHTML = `<i class="hub-status-dot"></i>${goingAlt ? altStateTag : "OPTICAL QR"}`;

        const host = pane.querySelector<HTMLElement>(".hub-auth-content");
        if (host) {
          const oldViews = Array.from(host.querySelectorAll<HTMLElement>(".hub-auth-view"));
          for (const old of oldViews) {
            old.classList.remove("is-enter-right", "is-enter-left");
            old.classList.add(goingAlt ? "is-exit-left" : "is-exit-right");
            window.setTimeout(() => old.remove(), 270);
          }
          const nextView = document.createElement("div");
          nextView.className = `hub-auth-view ${goingAlt ? "is-enter-right" : "is-enter-left"}`;
          nextView.innerHTML = buildChamberInner(nextMode);
          host.appendChild(nextView);

          const actions = pane.querySelector<HTMLElement>(".hub-actions");
          if (actions) {
            actions.innerHTML = buildFooterInner(nextMode);
            actions.classList.remove("is-slot-swap");
            void actions.offsetWidth;
            actions.classList.add("is-slot-swap");
          }

          activateModeHandlers(nextMode, nextView);
        }
      });
    });

    const initialView = pane.querySelector<HTMLElement>(".hub-auth-view");
    if (initialView) activateModeHandlers(mode, initialView);
  }

  function renderCookieVaultPane(pane: HTMLElement, platform: MusicPlatform, startDrumIdx: number) {
    renderQrOrSmsPane(pane, platform, startDrumIdx);
  }

  function setQrUi(
    scope: HTMLElement,
    opts: { img?: string; stateClass?: string; pillText: string; pillKind?: "ok" | "warn"; expired?: boolean; onRetry?: () => void },
  ) {
    const frame = scope.querySelector<HTMLElement>("#hub-qr-frame");
    const pill = scope.querySelector<HTMLElement>("#hub-qr-pill");
    if (frame) {
      frame.classList.remove("is-loading", "is-scanned", "is-expired");
      if (opts.stateClass) frame.classList.add(opts.stateClass);
      if (opts.img) {
        const existingImg = frame.querySelector("img");
        if (existingImg) existingImg.src = opts.img;
        else {
          frame.querySelector(".hub-qr-placeholder")?.remove();
          const img = document.createElement("img");
          img.alt = "扫码登录二维码";
          img.src = opts.img;
          frame.appendChild(img);
        }
      }
      frame.querySelector(".hub-qr-overlay")?.remove();
      if (opts.expired && opts.onRetry) {
        const ov = document.createElement("div");
        ov.className = "hub-qr-overlay";
        ov.innerHTML = `<span>二维码已失效</span><button type="button" class="hub-btn is-primary" style="height:28px;padding:0 12px;font-size:11px">点击刷新</button>`;
        ov.querySelector("button")?.addEventListener("click", opts.onRetry);
        frame.appendChild(ov);
      }
    }
    if (pill) {
      pill.classList.remove("is-ok", "is-warn");
      if (opts.pillKind === "ok") pill.classList.add("is-ok");
      if (opts.pillKind === "warn") pill.classList.add("is-warn");
      pill.innerHTML = `<i class="hub-status-dot${opts.pillKind === "ok" ? " is-live" : ""}"></i><span>${escapeHtml(opts.pillText)}</span>`;
    }
  }

  async function startNeteaseQrFlow(scope: HTMLElement) {
    const token = ++qrSessionToken;
    try {
      const keyData = await fetch(`/ne/login/qr/key?t=${Date.now()}`, { credentials: "include" }).then((r) => r.json());
      if (token !== qrSessionToken || !backdrop) return;
      const unikey = keyData?.data?.unikey;
      if (!unikey) throw new Error("no unikey");
      const imgData = await fetch(
        `/ne/login/qr/create?key=${encodeURIComponent(unikey)}&qrimg=true&t=${Date.now()}`,
        { credentials: "include" },
      ).then((r) => r.json());
      if (token !== qrSessionToken || !backdrop) return;
      const qrimg = imgData?.data?.qrimg;
      if (!qrimg) throw new Error("no qrimg");
      setQrUi(scope, { img: qrimg, pillText: "请使用网易云音乐 App 扫码" });

      pollTimer = window.setInterval(async () => {
        if (token !== qrSessionToken || !backdrop) {
          stopPolling();
          return;
        }
        try {
          const check = await fetch(`/ne/login/qr/check?key=${encodeURIComponent(unikey)}&t=${Date.now()}`, {
            credentials: "include",
          }).then((r) => r.json());
          if (token !== qrSessionToken || !backdrop) return;
          if (check.code === 800) {
            stopPolling();
            setQrUi(scope, {
              stateClass: "is-expired",
              pillText: "二维码已过期",
              pillKind: "warn",
              expired: true,
              onRetry: () => void startNeteaseQrFlow(scope),
            });
          } else if (check.code === 802) {
            setQrUi(scope, {
              stateClass: "is-scanned",
              pillText: "已扫码，请在手机端确认",
              pillKind: "ok",
            });
          } else if (check.code === 803 && check.cookie) {
            stopPolling();
            localStorage.setItem("cookie", check.cookie);
            const prof = await loginProfile();
            const nextAuth = currentAuth();
            nextAuth.accounts.netease = {
              connected: true,
              cookie: check.cookie,
              nickname: prof.nickname || "网易云用户",
              avatarUrl: prof.avatarUrl || undefined,
              updatedAt: Date.now(),
            };
            saveMultiAuth(nextAuth);
            await callbacks.onNeteaseLoggedIn(check.cookie, prof);
            if (backdrop) updateModal({ transition: "flip" });
          }
        } catch {
          /* ignore */
        }
      }, 2200);
    } catch {
      if (token !== qrSessionToken || !backdrop) return;
      setQrUi(scope, {
        stateClass: "is-expired",
        pillText: "无法连接网易云内置本地服务",
        pillKind: "warn",
        expired: true,
        onRetry: () => void startNeteaseQrFlow(scope),
      });
    }
  }

  async function startKugouQrFlow(scope: HTMLElement) {
    const token = ++qrSessionToken;
    try {
      const qr = await kugouQrStart();
      if (token !== qrSessionToken || !backdrop) return;
      if (!qr) throw new Error("no kugou qr");
      setQrUi(scope, { img: qr.qrimg, pillText: "请使用酷狗音乐 App 扫码" });

      pollTimer = window.setInterval(async () => {
        if (token !== qrSessionToken || !backdrop) {
          stopPolling();
          return;
        }
        try {
          const st = await kugouQrCheck(qr.key);
          if (token !== qrSessionToken || !backdrop) return;
          if (st.state === "expired") {
            stopPolling();
            setQrUi(scope, {
              stateClass: "is-expired",
              pillText: "二维码已过期",
              pillKind: "warn",
              expired: true,
              onRetry: () => void startKugouQrFlow(scope),
            });
          } else if (st.state === "scanned") {
            setQrUi(scope, {
              stateClass: "is-scanned",
              pillText: st.nickname ? `已扫码（${st.nickname}），请确认` : "已扫码，请在手机确认",
              pillKind: "ok",
            });
          } else if (st.state === "success") {
            stopPolling();
            const account: PlatformAccount = {
              connected: true,
              uid: st.userid,
              token: st.token,
              cookie: st.cookie,
              nickname: st.nickname,
              avatarUrl: st.avatarUrl,
              tierLabel: "酷狗账号",
              updatedAt: Date.now(),
            };
            const nextAuth = currentAuth();
            nextAuth.accounts.kugou = account;
            saveMultiAuth(nextAuth);
            void kugouFetchUserPlaylists().then((pls) => {
              const cur = currentAuth();
              if (cur.accounts.kugou.connected) {
                cur.accounts.kugou.playlistCount = pls.length;
                saveMultiAuth(cur);
                if (backdrop && selectedPlatform === "kugou") updateModal({ transition: "none" });
              }
            });
            await callbacks.onKugouLoggedIn(account);
            if (backdrop) updateModal({ transition: "flip" });
          }
        } catch {
          /* ignore */
        }
      }, 2400);
    } catch {
      if (token !== qrSessionToken || !backdrop) return;
      setQrUi(scope, {
        stateClass: "is-expired",
        pillText: "无法连接酷狗内置本地服务",
        pillKind: "warn",
        expired: true,
        onRetry: () => void startKugouQrFlow(scope),
      });
    }
  }

  async function startQqQrFlow(scope: HTMLElement) {
    const token = ++qrSessionToken;
    try {
      const qr = await qqQrStart();
      if (token !== qrSessionToken || !backdrop) return;
      if (!qr) throw new Error("no qq qr");
      setQrUi(scope, { img: qr.qrimg, pillText: "请使用手机 QQ 扫码授权" });

      pollTimer = window.setInterval(async () => {
        if (token !== qrSessionToken || !backdrop) {
          stopPolling();
          return;
        }
        try {
          const st = await qqQrCheck(qr.qrsig);
          if (token !== qrSessionToken || !backdrop) return;
          if (st.state === "expired") {
            stopPolling();
            setQrUi(scope, {
              stateClass: "is-expired",
              pillText: "二维码已过期",
              pillKind: "warn",
              expired: true,
              onRetry: () => void startQqQrFlow(scope),
            });
          } else if (st.state === "error") {
            stopPolling();
            setQrUi(scope, {
              stateClass: "is-expired",
              pillText: st.msg || "QQ 登录换票失败，请重试",
              pillKind: "warn",
              expired: true,
              onRetry: () => void startQqQrFlow(scope),
            });
          } else if (st.state === "scanned") {
            setQrUi(scope, {
              stateClass: "is-scanned",
              pillText: st.nickname ? `已扫码（${st.nickname}），请在手机确认` : "已扫码，请在手机确认",
              pillKind: "ok",
            });
          } else if (st.state === "success") {
            stopPolling();
            const account: PlatformAccount = {
              connected: true,
              uid: st.uin,
              token: st.musickey,
              cookie: st.cookie,
              nickname: st.nickname,
              ...(st.avatarUrl ? { avatarUrl: st.avatarUrl } : {}),
              tierLabel: "QQ 音乐账号",
              updatedAt: Date.now(),
            };
            const nextAuth = currentAuth();
            nextAuth.accounts.qq = account;
            saveMultiAuth(nextAuth);
            void qqFetchUserPlaylists().then((pls) => {
              const cur = currentAuth();
              if (cur.accounts.qq.connected) {
                cur.accounts.qq.playlistCount = pls.length;
                saveMultiAuth(cur);
                if (backdrop && selectedPlatform === "qq") updateModal({ transition: "none" });
              }
            });
            await callbacks.onQqLoggedIn?.(account);
            if (backdrop) updateModal({ transition: "flip" });
          }
        } catch {
          /* ignore */
        }
      }, 2200);
    } catch {
      if (token !== qrSessionToken || !backdrop) return;
      setQrUi(scope, {
        stateClass: "is-expired",
        pillText: "无法连接 QQ 音乐内置本地服务",
        pillKind: "warn",
        expired: true,
        onRetry: () => void startQqQrFlow(scope),
      });
    }
  }

  /** 2C：Spotify 浏览器 OAuth 2.0 PKCE 一键授权面板（保持恒定工业机身三段骨架） */
  function renderSpotifyOAuthPane(pane: HTMLElement, startDrumIdx: number) {
    const meta = PLATFORM_META.spotify;
    pane.innerHTML =
      buildHeaderHtml("spotify", `连接 ${meta.name}`, meta.tagline, "OAUTH 2.0", false, startDrumIdx) +
      `<div class="hub-chamber-wrap">` +
      `<div class="hub-chamber">` +
      `<div class="hub-auth-bar"><span class="hub-auth-label">BROWSER OAUTH PKCE</span><span class="hub-auth-label">LOCAL BRIDGE</span></div>` +
      `<div class="hub-auth-content"><div class="hub-auth-view">` +
      `<div class="hub-sms-layout">` +
      `<ul class="hub-qr-steps">` +
      `<li><span>点击下方按钮在浏览器打开 Spotify 官方授权页</span></li>` +
      `<li><span>确认授权后将自动返回完成登录</span></li>` +
      `<li><span>Premium 支持原声直连播放；Free 支持浏览歌单与推荐</span></li>` +
      `</ul>` +
      `<div class="hub-status-pill" id="hub-sp-pill"><i class="hub-status-dot"></i><span>准备就绪，等待发起授权</span></div>` +
      `<a class="hub-btn" id="hub-sp-fallback-link" href="#" target="_blank" rel="noopener noreferrer" hidden style="align-self:flex-start;text-decoration:none;">↗ 若浏览器未自动弹出，点此手动打开授权页</a>` +
      `</div>` +
      `</div></div>` +
      `</div>` +
      `</div>` +
      `<div class="hub-actions">` +
      `<span class="hub-status-pill">Spotify · 内置本地服务</span>` +
      `<div class="hub-actions-group">` +
      `<button type="button" class="hub-btn" id="hub-sp-cancel" hidden>取消等待</button>` +
      `<button type="button" class="hub-btn is-primary" id="hub-sp-start">浏览器授权登录 Spotify</button>` +
      `</div>` +
      `</div>`;

    const pill = pane.querySelector<HTMLElement>("#hub-sp-pill");
    const startBtn = pane.querySelector<HTMLButtonElement>("#hub-sp-start");
    const cancelBtn = pane.querySelector<HTMLButtonElement>("#hub-sp-cancel");
    const fallbackLink = pane.querySelector<HTMLAnchorElement>("#hub-sp-fallback-link");

    const setSpPill = (text: string, kind?: "ok" | "warn") => {
      if (!pill) return;
      pill.classList.remove("is-ok", "is-warn");
      if (kind === "ok") pill.classList.add("is-ok");
      else if (kind === "warn") pill.classList.add("is-warn");
      pill.innerHTML = `<i class="hub-status-dot"></i><span>${escapeHtml(text)}</span>`;
    };

    cancelBtn?.addEventListener("click", () => {
      const k = activeSpotifyAuthKey;
      stopPolling();
      if (!k) void spotifyLoginCancel();
      if (startBtn) {
        startBtn.disabled = false;
        startBtn.textContent = "浏览器授权登录 Spotify";
      }
      if (cancelBtn) cancelBtn.hidden = true;
      if (fallbackLink) fallbackLink.hidden = true;
      setSpPill("已取消本次授权等待");
    });

    startBtn?.addEventListener("click", async () => {
      stopPolling();
      const token = ++qrSessionToken;
      playMechanicalDetent(PLATFORM_ORDER.indexOf("spotify"), 0, callbacks.onPlayTickSound);
      startBtn.disabled = true;
      startBtn.textContent = "等待浏览器授权…";
      if (cancelBtn) cancelBtn.hidden = false;
      setSpPill("正在唤起浏览器 Spotify OAuth 授权页…");
      try {
        const started = await spotifyLoginStart();
        if (token !== qrSessionToken || !backdrop) return;
        if (!started?.key) {
          throw new Error("无法连接 Spotify 内置本地服务");
        }
        activeSpotifyAuthKey = started.key;
        if (started.authUrl && fallbackLink) {
          fallbackLink.href = started.authUrl;
          fallbackLink.hidden = false;
        }
        setSpPill("已在浏览器打开授权页，请在浏览器中完成同意…", "ok");

        pollTimer = window.setInterval(async () => {
          if (token !== qrSessionToken || !backdrop) {
            stopPolling();
            return;
          }
          try {
            const st = await spotifyLoginCheck(started.key);
            if (token !== qrSessionToken || !backdrop) return;
            if (st.state === "approved") {
              activeSpotifyAuthKey = "";
              stopPolling();
              const isPremium = Boolean(st.user?.premium);
              const account: PlatformAccount = {
                connected: true,
                uid: st.user?.id,
                nickname: st.user?.nickname || "Spotify 用户",
                avatarUrl: st.user?.avatarUrl,
                premium: isPremium,
                tierLabel: isPremium ? "Spotify Premium" : "Spotify Free",
                updatedAt: Date.now(),
              };
              const nextAuth = currentAuth();
              nextAuth.accounts.spotify = account;
              saveMultiAuth(nextAuth);
              void Promise.all([spotifyFetchUserPlaylists(), spotifyFetchLikedTracks(500)]).then(([pls, liked]) => {
                const cur = currentAuth();
                if (cur.accounts.spotify.connected) {
                  cur.accounts.spotify.playlistCount = pls.length;
                  cur.accounts.spotify.likedCount = liked.length;
                  saveMultiAuth(cur);
                  if (backdrop && selectedPlatform === "spotify") updateModal({ transition: "none" });
                }
              });
              await callbacks.onSpotifyLoggedIn?.(account);
              if (backdrop) updateModal({ transition: "flip" });
            } else if (st.state === "error" || st.state === "expired") {
              activeSpotifyAuthKey = "";
              stopPolling();
              startBtn.disabled = false;
              startBtn.textContent = "重新发起 Spotify 授权";
              if (cancelBtn) cancelBtn.hidden = true;
              setSpPill(st.message || (st.state === "expired" ? "授权已超时，请重试" : "授权未完成"), "warn");
            }
          } catch {
            /* ignore transient poll hiccup */
          }
        }, 1500);
      } catch (err) {
        if (token !== qrSessionToken || !backdrop) return;
        startBtn.disabled = false;
        startBtn.textContent = "浏览器授权登录 Spotify";
        if (cancelBtn) cancelBtn.hidden = true;
        setSpPill(err instanceof Error ? err.message : "无法连接 Spotify 内置本地服务", "warn");
      }
    });
  }

  function bindKugouSmsForm(scope: HTMLElement) {
    const mobileInput = scope.querySelector<HTMLInputElement>("#hub-kg-mobile");
    const codeInput = scope.querySelector<HTMLInputElement>("#hub-kg-code");
    const sendBtn = scope.querySelector<HTMLButtonElement>("#hub-kg-send");
    const loginBtn = scope.querySelector<HTMLButtonElement>("#hub-kg-sms-login");

    sendBtn?.addEventListener("click", async () => {
      const mobile = mobileInput?.value.trim() || "";
      if (!/^1\d{10}$/.test(mobile)) {
        callbacks.onNotify("请输入正确的 11 位手机号");
        return;
      }
      sendBtn.disabled = true;
      sendBtn.textContent = "发送中…";
      const res = await kugouSendCaptcha(mobile);
      if (res.ok) {
        callbacks.onNotify("酷狗验证码已发送，请查收短信");
        let sec = 60;
        const cd = window.setInterval(() => {
          sec -= 1;
          if (!sendBtn.isConnected || sec <= 0) {
            window.clearInterval(cd);
            if (sendBtn.isConnected) {
              sendBtn.disabled = false;
              sendBtn.textContent = "获取验证码";
            }
          } else {
            sendBtn.textContent = `${sec}s`;
          }
        }, 1000);
      } else {
        sendBtn.disabled = false;
        sendBtn.textContent = "获取验证码";
        callbacks.onNotify(res.msg || "发送失败");
      }
    });

    loginBtn?.addEventListener("click", async () => {
      const mobile = mobileInput?.value.trim() || "";
      const code = codeInput?.value.trim() || "";
      if (!/^1\d{10}$/.test(mobile) || code.length < 4) {
        callbacks.onNotify("请填写手机号和短信验证码");
        return;
      }
      loginBtn.disabled = true;
      loginBtn.textContent = "登录中…";
      const res = await kugouLoginCellphone(mobile, code);
      if (res.ok && res.account) {
        stopPolling();
        const nextAuth = currentAuth();
        nextAuth.accounts.kugou = res.account;
        saveMultiAuth(nextAuth);
        void kugouFetchUserPlaylists().then((pls) => {
          const cur = currentAuth();
          if (cur.accounts.kugou.connected) {
            cur.accounts.kugou.playlistCount = pls.length;
            saveMultiAuth(cur);
            if (backdrop && selectedPlatform === "kugou") updateModal({ transition: "none" });
          }
        });
        await callbacks.onKugouLoggedIn(res.account);
        if (backdrop) updateModal({ transition: "flip" });
      } else {
        loginBtn.disabled = false;
        loginBtn.textContent = "登录酷狗音乐";
        callbacks.onNotify(res.msg || "酷狗登录失败");
      }
    });
  }

  function updateModal(opts: { transition?: "down" | "up" | "flip" | "none"; prevIdx?: number; span?: number }) {
    if (!backdrop) return;
    const modal = backdrop.querySelector<HTMLElement>(".hub-modal");
    if (!modal) return;
    const auth = currentAuth();
    applyModalAccent(modal, selectedPlatform);
    syncRail(modal, auth, opts.span ?? 0);
    lastRenderedPaneSig = paneStateSignature(auth, selectedPlatform);
    renderRightPane(modal, auth, {
      transition: opts.transition ?? "none",
      prevIdx: opts.prevIdx ?? lastDeckIndex,
    });
  }

  /** 后台状态回写专用无打扰刷新：始终同步左栏，仅在当前选中平台的关键连接态变化时才重绘右栏，防止打断正在输入的短信/Cookie/扫码流程 */
  function softRefreshModal() {
    if (!backdrop) return;
    const modal = backdrop.querySelector<HTMLElement>(".hub-modal");
    if (!modal) return;
    const auth = currentAuth();
    applyModalAccent(modal, selectedPlatform);
    syncRail(modal, auth, 0);
    const nextSig = paneStateSignature(auth, selectedPlatform);
    if (nextSig !== lastRenderedPaneSig) {
      lastRenderedPaneSig = nextSig;
      renderRightPane(modal, auth, { transition: "none", prevIdx: lastDeckIndex });
    }
  }

  function open(initialPlatform?: MusicPlatform) {
    if (backdrop) {
      if (initialPlatform && initialPlatform !== selectedPlatform) {
        switchDeck(initialPlatform, false);
      }
      return;
    }
    const auth = currentAuth();
    const enabledList = activePlatformList();
    const desired = initialPlatform ?? auth.primaryPlatform;
    selectedPlatform = enabledList.includes(desired) ? desired : (enabledList[0] ?? "netease");
    lastDeckIndex = Math.max(0, enabledList.indexOf(selectedPlatform));
    authTabMode = "qr";

    const wrap = document.createElement("div");
    wrap.className = "hub-backdrop";
    wrap.innerHTML =
      `<div class="hub-modal" role="dialog" aria-modal="true" aria-label="多平台音源与账号中心">` +
      `<header class="hub-head">` +
      `<div class="hub-head-title"><strong>音源与账号枢纽</strong><span>MULTI-DECK ARCHIVE</span></div>` +
      `<div class="hub-head-right"><button type="button" class="hub-close" aria-label="关闭">×</button></div>` +
      `</header>` +
      `<div class="hub-body">` +
      `<aside class="hub-rail" aria-label="音乐平台列表"></aside>` +
      `<section class="hub-stage" data-deck="${selectedPlatform}">` +
      `<div class="hub-orb hub-orb-a" aria-hidden="true"></div>` +
      `<div class="hub-orb hub-orb-b" aria-hidden="true"></div>` +
      `<div class="hub-stage-grid" aria-hidden="true"></div>` +
      `<div class="hub-stage-viewport"></div>` +
      `<canvas class="hub-tide-canvas" aria-hidden="true"></canvas>` +
      `</section>` +
      `</div>` +
      `</div>`;

    const modal = wrap.querySelector<HTMLElement>(".hub-modal")!;
    buildPersistentRail(modal);
    const tideCanvas = modal.querySelector<HTMLCanvasElement>(".hub-tide-canvas");
    scopedTide = tideCanvas ? createScopedTidePlayer(tideCanvas) : null;

    wrap.addEventListener("pointerdown", (e) => {
      if (e.target === wrap) close();
    });
    wrap.querySelector(".hub-close")?.addEventListener("click", close);

    backdrop = wrap;
    updateModal({ transition: "none", prevIdx: lastDeckIndex, span: 0 });
    document.body.appendChild(wrap);
    window.addEventListener("keydown", onKeyDown, true);
    callbacks.onOpen?.();
    requestAnimationFrame(() => wrap.classList.add("is-open"));
    // 后台校对 Spotify 本机持久化加密会话（仅 Spotify 模组已启用时发起请求）
    if (isPlatformModEnabled("spotify")) void spotifyLoginStatus().then((st) => {
      if (!st.reachable) return;
      const cur = currentAuth();
      if (st.signedIn) {
        const u = st.user;
        const isPremium = Boolean(u?.premium);
        const changed =
          !cur.accounts.spotify.connected ||
          Boolean(cur.accounts.spotify.sessionExpired) ||
          cur.accounts.spotify.nickname !== (u?.nickname || cur.accounts.spotify.nickname) ||
          cur.accounts.spotify.premium !== isPremium;
        cur.accounts.spotify = {
          ...cur.accounts.spotify,
          connected: true,
          uid: u?.id || cur.accounts.spotify.uid,
          nickname: u?.nickname || cur.accounts.spotify.nickname || "Spotify 用户",
          avatarUrl: u?.avatarUrl || cur.accounts.spotify.avatarUrl,
          premium: isPremium,
          tierLabel: isPremium ? "Spotify Premium" : "Spotify Free",
          sessionExpired: false,
        };
        if (changed) {
          saveMultiAuth(cur);
          if (backdrop) softRefreshModal();
        }
      } else if (cur.accounts.spotify.connected) {
        cur.accounts.spotify = { ...cur.accounts.spotify, sessionExpired: true };
        saveMultiAuth(cur);
        if (backdrop) softRefreshModal();
      }
    });
  }

  // 音源模组热增删/启停时，若账号中心正打开则无缝重绘左栏与舞台
  onSourceModsChange(() => {
    if (!backdrop) return;
    const modal = backdrop.querySelector<HTMLElement>(".hub-modal");
    if (!modal) return;
    const list = activePlatformList();
    if (list.length && !list.includes(selectedPlatform)) {
      selectedPlatform = list[0];
    }
    buildPersistentRail(modal);
    lastRenderedPaneSig = "";
    updateModal({ transition: "none", prevIdx: 0, span: 0 });
  });

  return {
    get isOpen() {
      return Boolean(backdrop);
    },
    open,
    close,
    toggle() {
      if (backdrop) close();
      else open();
    },
    syncPlayingReel(playing: boolean) {
      if (!backdrop) return;
      backdrop.querySelectorAll<SVGElement>(".hub-deck-reel").forEach((el) => {
        el.classList.toggle("is-spinning", playing);
      });
    },
    refreshState() {
      if (backdrop) softRefreshModal();
    },
  };
}
