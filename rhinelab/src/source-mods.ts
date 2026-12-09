import "./source-mods.css";
import { PLATFORM_ORDER, type MusicPlatform } from "./providers";

export interface SourceModItem {
  id: string;
  name: string;
  shortName: string;
  version: string;
  author: string;
  description: string;
  adapter: "netease" | "kugou" | "qq" | "spotify" | "standard-v1" | string;
  routePrefix: string;
  accentRgb: string;
  capabilities: string[];
  minAppVersion?: string;
  builtin?: boolean;
  hasUserOverride?: boolean;
  enabled: boolean;
  status: "running" | "idle" | "disabled" | "tampered" | "missing" | string;
  trusted: boolean;
  digestShort: string;
  sizeBytes: number;
  installedAt: number;
  source: string;
  sourceUrl?: string;
  port: number;
}

export interface ModSubscription {
  url: string;
  name: string;
  updatedAt: string;
  count: number;
  lastFetchedAt: number;
}

export interface SubscriptionModEntry {
  id: string;
  name: string;
  shortName: string;
  version: string;
  installedVersion: string;
  author: string;
  description: string;
  adapter: string;
  accentRgb: string;
  capabilities: string[];
  downloadUrl: string;
  sha256: string;
  sizeBytes: number;
  installState: "available" | "installed" | "update";
}

export interface SourceModsState {
  modsRoot: string;
  mods: SourceModItem[];
  enabledPlatforms: MusicPlatform[];
  subscriptions: ModSubscription[];
  hasBundledMods: boolean;
  builtinConsentAccepted: boolean;
  builtinConsentDeclined: boolean;
  builtinConsentUpdatedAt: number;
  needsBuiltinConsent: boolean;
}

interface ModsBridge {
  getState: () => Promise<SourceModsState>;
  rescan: () => Promise<SourceModsState>;
  pickFiles: () => Promise<{
    canceled?: boolean;
    ok?: boolean;
    installed?: SourceModItem[];
    errors?: Array<{ file: string; message: string }>;
    state: SourceModsState;
  }>;
  importPaths: (paths: string[]) => Promise<{
    canceled?: boolean;
    ok?: boolean;
    installed?: SourceModItem[];
    errors?: Array<{ file: string; message: string }>;
    state: SourceModsState;
  }>;
  importUrl: (payload: string | { url: string; sha256?: string; name?: string; source?: string; isDirectMod?: boolean }) => Promise<{
    ok?: boolean;
    canceled?: boolean;
    kind?: "mod" | "subscription";
    mod?: SourceModItem | null;
    subscription?: ModSubscription;
    items?: SubscriptionModEntry[];
    message?: string;
    state?: SourceModsState;
  }>;
  fetchSubscription: (url: string) => Promise<{
    ok?: boolean;
    subscription?: ModSubscription;
    items?: SubscriptionModEntry[];
    message?: string;
    state?: SourceModsState;
  }>;
  removeSubscription: (url: string) => Promise<{ ok?: boolean; state: SourceModsState }>;
  setEnabled: (
    id: string,
    enabled: boolean,
  ) => Promise<{ ok?: boolean; canceled?: boolean; needsBuiltinConsent?: boolean; message?: string; state: SourceModsState }>;
  respondBuiltinConsent: (
    accepted: boolean,
  ) => Promise<{ ok?: boolean; accepted?: boolean; message?: string; state: SourceModsState }>;
  uninstall: (id: string) => Promise<{ ok?: boolean; message?: string; state: SourceModsState }>;
  openFolder: () => Promise<string>;
  onChange: (cb: (state: SourceModsState) => void) => () => void;
}

interface WindowWithModsBridge {
  __WALNUT_WINDOW__?: {
    mods?: ModsBridge;
  };
}

const CAP_LABELS: Record<string, string> = {
  search: "搜索",
  playlist: "歌单",
  account: "账号",
  like: "收藏",
  comments: "评论",
  lyrics: "歌词",
  discover: "发现",
};

function getModsBridge(): ModsBridge | null {
  return (window as unknown as WindowWithModsBridge).__WALNUT_WINDOW__?.mods ?? null;
}

export function isDesktopModRuntime(): boolean {
  return Boolean(getModsBridge());
}

let initialized = false;
let initPromise: Promise<SourceModsState> | null = null;
let cachedState: SourceModsState = {
  modsRoot: "",
  mods: [],
  enabledPlatforms: isDesktopModRuntime() ? [] : [...PLATFORM_ORDER],
  subscriptions: [],
  hasBundledMods: false,
  builtinConsentAccepted: !isDesktopModRuntime(),
  builtinConsentDeclined: false,
  builtinConsentUpdatedAt: 0,
  needsBuiltinConsent: false,
};

// Cached fetched subscription entries by subscription URL
const subscriptionItemsCache = new Map<string, SubscriptionModEntry[]>();
let activeSubscriptionUrl = "";
const busyModIds = new Set<string>();
let urlImportBusy = false;

const listeners = new Set<(state: SourceModsState) => void>();

function normalizeState(raw?: SourceModsState | null): SourceModsState {
  if (!raw || typeof raw !== "object") {
    return {
      modsRoot: "",
      mods: [],
      enabledPlatforms: isDesktopModRuntime() ? [] : [...PLATFORM_ORDER],
      subscriptions: [],
      hasBundledMods: false,
      builtinConsentAccepted: !isDesktopModRuntime(),
      builtinConsentDeclined: false,
      builtinConsentUpdatedAt: 0,
      needsBuiltinConsent: false,
    };
  }
  const mods = Array.isArray(raw.mods) ? raw.mods : [];
  const enabledPlatforms = Array.isArray(raw.enabledPlatforms)
    ? raw.enabledPlatforms.filter((p): p is MusicPlatform => PLATFORM_ORDER.includes(p))
    : [];
  const subscriptions = Array.isArray(raw.subscriptions) ? raw.subscriptions : [];
  return {
    modsRoot: String(raw.modsRoot || ""),
    mods,
    enabledPlatforms,
    subscriptions,
    hasBundledMods: Boolean(raw.hasBundledMods),
    builtinConsentAccepted: Boolean(raw.builtinConsentAccepted),
    builtinConsentDeclined: Boolean(raw.builtinConsentDeclined),
    builtinConsentUpdatedAt: Number(raw.builtinConsentUpdatedAt || 0),
    needsBuiltinConsent: Boolean(raw.needsBuiltinConsent),
  };
}

function applyState(next: SourceModsState) {
  cachedState = normalizeState(next);
  // Keep subscription installState badges in sync with locally installed versions
  const installedMap = new Map(cachedState.mods.map((m) => [m.id, m.version]));
  for (const items of subscriptionItemsCache.values()) {
    for (const it of items) {
      const curVer = installedMap.get(it.id);
      if (!curVer) {
        it.installState = "available";
        it.installedVersion = "";
      } else {
        it.installedVersion = curVer;
        it.installState = compareVer(it.version, curVer) > 0 ? "update" : "installed";
      }
    }
  }
  if (!activeSubscriptionUrl && cachedState.subscriptions.length) {
    activeSubscriptionUrl = cachedState.subscriptions[0].url;
  } else if (activeSubscriptionUrl && !cachedState.subscriptions.some((s) => s.url === activeSubscriptionUrl)) {
    activeSubscriptionUrl = cachedState.subscriptions[0]?.url || "";
  }
  for (const fn of listeners) {
    try {
      fn(cachedState);
    } catch {
      /* ignore */
    }
  }
}

function compareVer(a: string, b: string): number {
  const pa = a.replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d;
  }
  return 0;
}

export function initSourceMods(): Promise<SourceModsState> {
  if (initPromise) return initPromise;
  const bridge = getModsBridge();
  if (!bridge) {
    initialized = true;
    cachedState = {
      modsRoot: "",
      mods: [],
      enabledPlatforms: [...PLATFORM_ORDER],
      subscriptions: [],
      hasBundledMods: false,
      builtinConsentAccepted: true,
      builtinConsentDeclined: false,
      builtinConsentUpdatedAt: 0,
      needsBuiltinConsent: false,
    };
    initPromise = Promise.resolve(cachedState);
    return initPromise;
  }
  bridge.onChange((next) => {
    applyState(next);
  });
  initPromise = bridge
    .getState()
    .then((st) => {
      initialized = true;
      applyState(st);
      return cachedState;
    })
    .catch(() => {
      initialized = true;
      return cachedState;
    });
  return initPromise;
}

export function isSourceModsReady(): boolean {
  return initialized;
}

export function getSourceModsState(): SourceModsState {
  return cachedState;
}

export function getEnabledPlatforms(): MusicPlatform[] {
  if (!isDesktopModRuntime()) return [...PLATFORM_ORDER];
  return cachedState.enabledPlatforms;
}

export function isPlatformModEnabled(plat: MusicPlatform): boolean {
  if (!isDesktopModRuntime()) return true;
  return cachedState.enabledPlatforms.includes(plat);
}

export function hasAnyOnlineSourceMod(): boolean {
  return getEnabledPlatforms().length > 0;
}

export function onSourceModsChange(cb: (state: SourceModsState) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export async function pickAndImportModFiles(): Promise<{
  canceled?: boolean;
  installed: SourceModItem[];
  errors: Array<{ file: string; message: string }>;
}> {
  const bridge = getModsBridge();
  if (!bridge) return { canceled: true, installed: [], errors: [] };
  const res = await bridge.pickFiles();
  if (res?.state) applyState(res.state);
  return {
    canceled: res?.canceled,
    installed: res?.installed ?? [],
    errors: res?.errors ?? [],
  };
}

export async function importModPaths(paths: string[]): Promise<{
  canceled?: boolean;
  installed: SourceModItem[];
  errors: Array<{ file: string; message: string }>;
}> {
  const bridge = getModsBridge();
  if (!bridge) return { canceled: true, installed: [], errors: [] };
  const res = await bridge.importPaths(paths);
  if (res?.state) applyState(res.state);
  return {
    canceled: res?.canceled,
    installed: res?.installed ?? [],
    errors: res?.errors ?? [],
  };
}

export async function toggleModEnabled(
  id: string,
  enabled: boolean,
): Promise<{ ok?: boolean; canceled?: boolean; needsBuiltinConsent?: boolean; message?: string; state?: SourceModsState }> {
  const bridge = getModsBridge();
  if (!bridge) return { ok: false };
  busyModIds.add(id);
  try {
    const res = await bridge.setEnabled(id, enabled);
    if (res?.state) applyState(res.state);
    return res;
  } finally {
    busyModIds.delete(id);
  }
}

export async function respondBuiltinConsent(
  accepted: boolean,
): Promise<{ ok?: boolean; accepted?: boolean; message?: string; state?: SourceModsState }> {
  const bridge = getModsBridge();
  if (!bridge || typeof bridge.respondBuiltinConsent !== "function") {
    return { ok: false };
  }
  const res = await bridge.respondBuiltinConsent(Boolean(accepted));
  if (res?.state) applyState(res.state);
  return res;
}

export async function uninstallSourceMod(
  id: string,
): Promise<{ ok?: boolean; message?: string; state?: SourceModsState }> {
  const bridge = getModsBridge();
  if (!bridge) return { ok: false };
  busyModIds.add(id);
  try {
    const res = await bridge.uninstall(id);
    if (res?.state) applyState(res.state);
    return res;
  } finally {
    busyModIds.delete(id);
  }
}

export async function refreshModSubscription(url: string) {
  const bridge = getModsBridge();
  if (!bridge) return { ok: false, items: [] as SubscriptionModEntry[] };
  const res = await bridge.fetchSubscription(url);
  if (res?.ok && Array.isArray(res.items)) {
    subscriptionItemsCache.set(url, res.items);
    activeSubscriptionUrl = url;
  }
  if (res?.state) applyState(res.state);
  return res;
}

export async function handleModFilesDrop(paths: string[], onNotify: (msg: string, isErr?: boolean) => void) {
  const zipPaths = paths.filter((p) => /\.zip$/i.test(p));
  if (!zipPaths.length) return false;
  onNotify(`正在校验并导入 ${zipPaths.length} 个音源模组…`);
  const res = await importModPaths(zipPaths);
  if (res.canceled) return true;
  if (res.installed.length) {
    const names = res.installed.map((m) => m.shortName || m.name).join("、");
    onNotify(`已热加载音源模组：${names}`);
  }
  if (res.errors.length) {
    onNotify(`导入失败：${res.errors[0].file} (${res.errors[0].message})`, true);
  }
  return true;
}

/* ==================== Settings Tab Markup & Event Wiring ==================== */

function esc(s: string): string {
  return String(s || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function fmtSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function statusPillMarkup(mod: SourceModItem): string {
  if (mod.status === "running") return `<span class="sm-pill is-running"><i></i>运行中</span>`;
  if (mod.status === "idle") return `<span class="sm-pill is-idle"><i></i>已启用</span>`;
  if (mod.status === "consent-required") return `<span class="sm-pill is-warn"><i></i>待确认</span>`;
  if (mod.status === "tampered") return `<span class="sm-pill is-warn"><i></i>需重新信任</span>`;
  return `<span class="sm-pill is-off"><i></i>已停用</span>`;
}

/* ==================== 音源知情同意门控与完整免责声明弹窗 ==================== */

let disclaimerOverlayEl: HTMLElement | null = null;
let disclaimerEscHandler: ((e: KeyboardEvent) => void) | null = null;

export function isSourceDisclaimerModalOpen(): boolean {
  return Boolean(disclaimerOverlayEl && disclaimerOverlayEl.isConnected);
}

export function closeSourceDisclaimerModal(): void {
  if (disclaimerEscHandler) {
    window.removeEventListener("keydown", disclaimerEscHandler, true);
    disclaimerEscHandler = null;
  }
  const el = disclaimerOverlayEl;
  disclaimerOverlayEl = null;
  if (!el) return;
  el.classList.remove("is-open");
  window.setTimeout(() => {
    try {
      el.remove();
    } catch {
      /* ignore */
    }
  }, 200);
}

export function openSourceDisclaimerModal(opts?: {
  mode?: "consent" | "view";
  onNotify?: (msg: string, isErr?: boolean) => void;
  onResolved?: (accepted: boolean) => void;
}): void {
  if (disclaimerOverlayEl) {
    if (disclaimerEscHandler) {
      window.removeEventListener("keydown", disclaimerEscHandler, true);
      disclaimerEscHandler = null;
    }
    try {
      disclaimerOverlayEl.remove();
    } catch {
      /* ignore */
    }
    disclaimerOverlayEl = null;
  }

  const mode = opts?.mode || "view";
  const st = cachedState;
  const isConsent = mode === "consent";
  const canEnableInView = !isConsent && st.hasBundledMods && !st.builtinConsentAccepted;
  const canRevokeInView = !isConsent && st.hasBundledMods && st.builtinConsentAccepted;

  const overlay = document.createElement("div");
  overlay.id = "aureel-source-disclaimer-overlay";
  overlay.className = "sm-dm-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "sm-dm-title");

  const statusTagText = st.builtinConsentAccepted
    ? "已同意内置音源协议"
    : st.hasBundledMods
      ? "当前为纯净本地模式"
      : "纯净开源宿主模式";

  const footerHtml = isConsent
    ? `<div class="sm-dm-foot is-consent">` +
      `<button type="button" class="sm-dm-btn" data-sm-dm-decline>暂不启用，仅用本地曲库</button>` +
      `<button type="button" class="sm-dm-btn is-primary" data-sm-dm-accept>我已阅读并同意，启用内置音源</button>` +
      `</div>`
    : `<div class="sm-dm-foot is-view">` +
      `<div class="sm-dm-foot-meta">` +
      `<span class="sm-dm-status-chip">${esc(statusTagText)}</span>` +
      (canRevokeInView
        ? `<button type="button" class="sm-dm-text-btn" data-sm-dm-revoke>撤回同意并切回本地</button>`
        : "") +
      `</div>` +
      `<div class="sm-dm-foot-btns">` +
      (canEnableInView
        ? `<button type="button" class="sm-dm-btn is-accent" data-sm-dm-accept>同意并启用内置音源</button>`
        : "") +
      `<button type="button" class="sm-dm-btn is-primary" data-sm-dm-close>我已了解</button>` +
      `</div>` +
      `</div>`;

  overlay.innerHTML =
    `<div class="sm-dm-card">` +
    `<div class="sm-dm-head">` +
    `<div class="sm-dm-brand">` +
    `<span class="sm-dm-glyph" aria-hidden="true">` +
    `<svg width="20" height="20" viewBox="0 0 64 64" fill="none"><path d="M 11.77 48.51 L 22.74 21.35 A 9.98 9.98 0 0 1 41.26 21.35 L 52.23 48.51 L 51.17 48.51 A 8.45 8.45 0 0 1 43.33 43.23 L 35.44 23.70 A 3.71 3.71 0 0 0 28.56 23.70 L 20.67 43.23 A 8.45 8.45 0 0 1 12.83 48.51 Z" fill="currentColor"/><circle cx="32" cy="36.61" r="4.35" fill="currentColor"/></svg>` +
    `</span>` +
    `<div class="sm-dm-titles">` +
    `<h2 class="sm-dm-title" id="sm-dm-title">音源模组使用协议与免责声明</h2>` +
    `<p class="sm-dm-sub">${isConsent ? "首次启用内置在线音源前，请确认以下开源中立与合规声明" : "开源中立播放器声明与音源模组使用边界"}</p>` +
    `</div>` +
    `</div>` +
    (isConsent
      ? ""
      : `<button type="button" class="sm-dm-close" data-sm-dm-close aria-label="关闭声明">×</button>`) +
    `</div>` +
    `<div class="sm-dm-body">` +
    `<ul class="sm-dm-list">` +
    `<li><span class="sm-dm-dot" aria-hidden="true"></span><div><strong>开源中立宿主</strong>Aureel 本体为免费开源的本地无损音乐播放器与通用音源模组宿主，自身不存储、不托管、不分发任何受版权保护的音视频内容。</div></li>` +
    `<li><span class="sm-dm-dot" aria-hidden="true"></span><div><strong>学习与个人账号互联</strong>内置及外部音源模组（网易云音乐、酷狗音乐、QQ 音乐、Spotify 等）仅作为技术学习与个人账号互联的开源接口适配组件，严禁用于商业盈利、会员破解或付费内容违规下载。</div></li>` +
    `<li><span class="sm-dm-dot" aria-hidden="true"></span><div><strong>知情自愿与责任归属</strong>在线曲库、歌词、封面与会员权益均归原平台及版权方所有。点击同意启用即代表由你本人主动选择并同意接入相关音源模组，由此产生的使用行为与合规责任由使用者自行承担，与 Aureel 播放器本体及开发者无关。</div></li>` +
    `<li><span class="sm-dm-dot" aria-hidden="true"></span><div><strong>随时可控可撤回</strong>你可随时在「设置 → 音源模组」停用、替换任意模组，或随时撤回同意、仅使用本地无损曲库离线聆听。</div></li>` +
    `</ul>` +
    `</div>` +
    footerHtml +
    `</div>`;

  document.body.appendChild(overlay);
  disclaimerOverlayEl = overlay;

  requestAnimationFrame(() => {
    overlay.classList.add("is-open");
  });

  let busy = false;
  const setBtnsDisabled = (flag: boolean) => {
    overlay.querySelectorAll<HTMLButtonElement>("button").forEach((b) => {
      b.disabled = flag;
    });
  };

  overlay.querySelectorAll<HTMLButtonElement>("[data-sm-dm-close]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (busy) return;
      closeSourceDisclaimerModal();
    });
  });

  overlay.querySelector<HTMLButtonElement>("[data-sm-dm-accept]")?.addEventListener("click", () => {
    if (busy) return;
    busy = true;
    setBtnsDisabled(true);
    void respondBuiltinConsent(true)
      .then((res) => {
        closeSourceDisclaimerModal();
        if (res?.ok) {
          opts?.onNotify?.("已同意声明并热启用内置音源模组");
          opts?.onResolved?.(true);
        } else {
          opts?.onNotify?.(res?.message || "启用内置音源失败", true);
        }
      })
      .catch((err) => {
        busy = false;
        setBtnsDisabled(false);
        opts?.onNotify?.(String(err?.message || err), true);
      });
  });

  const handleDeclineOrRevoke = (isRevoke: boolean) => {
    if (busy) return;
    busy = true;
    setBtnsDisabled(true);
    void respondBuiltinConsent(false)
      .then((res) => {
        closeSourceDisclaimerModal();
        if (res?.ok) {
          opts?.onNotify?.(
            isRevoke
              ? "已撤回内置音源授权并切回纯净本地模式"
              : "已进入纯净本地模式 · 可随时在「设置 → 音源模组」启用",
          );
          opts?.onResolved?.(false);
        } else {
          opts?.onNotify?.(res?.message || "切换模式失败", true);
        }
      })
      .catch((err) => {
        busy = false;
        setBtnsDisabled(false);
        opts?.onNotify?.(String(err?.message || err), true);
      });
  };

  overlay.querySelector<HTMLButtonElement>("[data-sm-dm-decline]")?.addEventListener("click", () => {
    handleDeclineOrRevoke(false);
  });

  overlay.querySelector<HTMLButtonElement>("[data-sm-dm-revoke]")?.addEventListener("click", () => {
    handleDeclineOrRevoke(true);
  });

  if (!isConsent) {
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay && !busy) {
        closeSourceDisclaimerModal();
      }
    });
    disclaimerEscHandler = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        e.preventDefault();
        e.stopPropagation();
        closeSourceDisclaimerModal();
      }
    };
    window.addEventListener("keydown", disclaimerEscHandler, true);
  }
}

export function renderSourceModsSettingsPane(): string {
  const st = cachedState;
  const desktop = isDesktopModRuntime();
  if (!desktop) {
    return (
      `<div class="pref-card sm-empty-card">` +
      `<div class="sm-empty-title">浏览器预览模式</div>` +
      `<div class="sm-empty-sub">音源模组热插拔仅在 Aureel 桌面客户端可用</div>` +
      `</div>`
    );
  }

  const installedHtml = st.mods.length
    ? st.mods
        .map((m) => {
          const caps = m.capabilities
            .slice(0, 5)
            .map((c) => CAP_LABELS[c] || c)
            .join(" · ");
          const sizeTxt = fmtSize(m.sizeBytes);
          const metaLine = [caps, sizeTxt, m.digestShort ? `SHA ${m.digestShort.slice(0, 8)}` : ""].filter(Boolean).join("  ·  ");
          const isBusy = busyModIds.has(m.id);
          const originTag = m.builtin
            ? `<span class="sm-origin-tag">内置</span>`
            : m.hasUserOverride
              ? `<span class="sm-origin-tag is-override">已热覆盖</span>`
              : "";
          const actionBtnHtml = m.builtin
            ? ""
            : m.hasUserOverride
              ? `<button type="button" class="sm-icon-btn" data-sm-uninstall="${esc(m.id)}" ${isBusy ? "disabled" : ""} title="还原为内置版本" aria-label="还原 ${esc(m.name)}">` +
                `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>` +
                `</button>`
              : `<button type="button" class="sm-icon-btn is-danger" data-sm-uninstall="${esc(m.id)}" ${isBusy ? "disabled" : ""} title="卸载模组" aria-label="卸载 ${esc(m.name)}">` +
                `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>` +
                `</button>`;
          return (
            `<div class="sm-mod-card${m.enabled ? " is-enabled" : ""}" style="--sm-accent:${esc(m.accentRgb || "144, 203, 183")}">` +
            `<span class="sm-mod-dot" aria-hidden="true"></span>` +
            `<div class="sm-mod-info">` +
            `<div class="sm-mod-top">` +
            `<strong class="sm-mod-name">${esc(m.name)}</strong>` +
            `<span class="sm-mod-ver">v${esc(m.version)}</span>` +
            originTag +
            statusPillMarkup(m) +
            `</div>` +
            `<div class="sm-mod-meta">${esc(metaLine || m.description || m.author)}</div>` +
            `</div>` +
            `<div class="sm-mod-actions">` +
            `<label class="pref-switch" aria-label="切换 ${esc(m.name)}"><input type="checkbox" data-sm-toggle="${esc(m.id)}" ${m.enabled ? "checked" : ""} ${isBusy ? "disabled" : ""}/><span class="pref-switch-track"></span></label>` +
            actionBtnHtml +
            `</div>` +
            `</div>`
          );
        })
        .join("")
    : `<div class="sm-drop-empty" data-sm-pick>` +
      `<div class="sm-drop-ico" aria-hidden="true">⬡</div>` +
      `<div class="sm-drop-title">当前为纯净本地模式</div>` +
      `<div class="sm-drop-sub">将 .aureel-mod.zip 拖入窗口，或点击上方导入模组包 / 粘贴订阅源</div>` +
      `</div>`;

  // Subscription market section (only appears if user has configured custom subscription URLs)
  let marketHtml = "";
  if (st.subscriptions.length > 0) {
    const activeSub = st.subscriptions.find((s) => s.url === activeSubscriptionUrl) || st.subscriptions[0];
    const items = activeSub ? subscriptionItemsCache.get(activeSub.url) || [] : [];
    const subTabs = st.subscriptions
      .map(
        (s) =>
          `<div class="sm-sub-chip${s.url === activeSub?.url ? " is-active" : ""}">` +
          `<button type="button" class="sm-sub-pick" data-sm-sub-select="${esc(s.url)}">${esc(s.name)}<span>${s.count}</span></button>` +
          `<button type="button" class="sm-sub-act" data-sm-sub-refresh="${esc(s.url)}" title="刷新订阅">↻</button>` +
          `<button type="button" class="sm-sub-act is-del" data-sm-sub-remove="${esc(s.url)}" title="移除订阅">×</button>` +
          `</div>`,
      )
      .join("");

    const marketCards = items.length
      ? items
          .map((it) => {
            const isBusy = busyModIds.has(it.id);
            const btnLabel =
              isBusy ? "安装中…" : it.installState === "update" ? `更新 v${it.version}` : it.installState === "installed" ? "已安装" : "安装";
            const btnCls =
              it.installState === "installed" ? "pref-action-btn" : "pref-action-btn sm-btn-accent";
            return (
              `<div class="sm-market-card" style="--sm-accent:${esc(it.accentRgb || "144, 203, 183")}">` +
              `<span class="sm-mod-dot" aria-hidden="true"></span>` +
              `<div class="sm-mod-info">` +
              `<div class="sm-mod-top"><strong class="sm-mod-name">${esc(it.name)}</strong><span class="sm-mod-ver">v${esc(it.version)}</span></div>` +
              `<div class="sm-mod-meta">${esc(it.description || it.author)}${it.sizeBytes ? ` · ${fmtSize(it.sizeBytes)}` : ""}</div>` +
              `</div>` +
              `<button type="button" class="${btnCls}" data-sm-market-install="${esc(it.id)}" data-sm-market-url="${esc(it.downloadUrl)}" data-sm-market-sha="${esc(it.sha256)}" data-sm-market-name="${esc(it.name)}" ${isBusy || it.installState === "installed" ? "disabled" : ""}>${esc(btnLabel)}</button>` +
              `</div>`
            );
          })
          .join("")
      : `<div class="sm-market-hint"><button type="button" class="pref-action-btn" data-sm-sub-refresh="${esc(activeSub?.url || "")}">拉取订阅模组列表</button></div>`;

    const pendingCount = items.filter((it) => it.installState !== "installed").length;
    const installAllBtn =
      pendingCount > 0 && activeSub
        ? `<button type="button" class="pref-action-btn sm-btn-accent" data-sm-market-install-all="${esc(activeSub.url)}">一键全部安装 (${pendingCount})</button>`
        : "";

    marketHtml =
      `<div class="pref-section-label">自定义订阅源</div>` +
      `<div class="sm-sub-bar">${subTabs}${installAllBtn}</div>` +
      `<div class="pref-card sm-list-card">${marketCards}</div>`;
  }

  const consentBannerHtml =
    st.hasBundledMods && !st.builtinConsentAccepted
      ? `<div class="pref-card sm-consent-banner">` +
        `<div class="sm-consent-copy">` +
        `<strong>内置在线音源待确认启用</strong>` +
        `<span>当前为纯净本地模式，同意使用协议与免责声明后即可零重启热启用全部内置音源。</span>` +
        `</div>` +
        `<button type="button" class="pref-action-btn sm-btn-accent" data-sm-open-consent>查看声明并启用</button>` +
        `</div>`
      : "";

  const disclaimerFooterHtml =
    `<div class="sm-disclaimer-foot">` +
    `<span>内置与外部音源模组均由用户自主确认启用，与播放器本体无关</span>` +
    `<button type="button" class="sm-link-btn" data-sm-open-disclaimer>查看完整免责声明</button>` +
    `</div>`;

  return (
    `<div class="sm-toolbar">` +
    `<button type="button" class="pref-action-btn sm-btn-accent" data-sm-pick>+ 导入模组包</button>` +
    `<button type="button" class="pref-action-btn" data-sm-folder>打开目录</button>` +
    `<button type="button" class="pref-action-btn" data-sm-rescan>重扫</button>` +
    `</div>` +
    `<form class="sm-url-bar" data-sm-url-form>` +
    `<input type="url" class="sm-url-input" data-sm-url-input placeholder="粘贴 .aureel-mod.zip 或模组订阅 .json 链接" autocomplete="off" spellcheck="false" />` +
    `<button type="submit" class="pref-action-btn" data-sm-url-submit ${urlImportBusy ? "disabled" : ""}>${urlImportBusy ? "拉取中…" : "导入"}</button>` +
    `</form>` +
    consentBannerHtml +
    `<div class="pref-section-label">已安装音源 · ${st.mods.length}</div>` +
    `<div class="pref-card sm-list-card">${installedHtml}</div>` +
    marketHtml +
    disclaimerFooterHtml
  );
}

export function bindSourceModsSettingsEvents(
  bodyEl: HTMLElement,
  opts: { onNotify: (msg: string, isErr?: boolean) => void; onRefresh: () => void },
) {
  const bridge = getModsBridge();
  if (!bridge) return;

  // Auto-load active subscription items if saved but not yet cached in this session
  if (activeSubscriptionUrl && !subscriptionItemsCache.has(activeSubscriptionUrl)) {
    const targetUrl = activeSubscriptionUrl;
    void refreshModSubscription(targetUrl).then(() => opts.onRefresh());
  }

  bodyEl.querySelectorAll<HTMLElement>("[data-sm-pick]").forEach((el) => {
    el.addEventListener("click", () => {
      void pickAndImportModFiles().then((res) => {
        if (res.canceled) return;
        if (res.installed.length) {
          opts.onNotify(`已热加载：${res.installed.map((m) => m.shortName || m.name).join("、")}`);
        }
        if (res.errors.length) {
          opts.onNotify(`导入失败：${res.errors[0].file} (${res.errors[0].message})`, true);
        }
        opts.onRefresh();
      });
    });
  });

  bodyEl.querySelector<HTMLElement>("[data-sm-folder]")?.addEventListener("click", () => {
    void bridge.openFolder();
  });

  bodyEl.querySelector<HTMLElement>("[data-sm-rescan]")?.addEventListener("click", () => {
    void bridge.rescan().then((st) => {
      applyState(st);
      opts.onNotify(`已重新扫描模组目录 · 发现 ${st.mods.length} 个音源模组`);
      opts.onRefresh();
    });
  });

  bodyEl.querySelector<HTMLFormElement>("[data-sm-url-form]")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const input = bodyEl.querySelector<HTMLInputElement>("[data-sm-url-input]");
    const url = (input?.value || "").trim();
    if (!url || urlImportBusy) return;
    urlImportBusy = true;
    opts.onRefresh();
    void bridge
      .importUrl({ url })
      .then((res) => {
        urlImportBusy = false;
        if (res?.canceled) {
          opts.onRefresh();
          return;
        }
        if (!res?.ok) {
          opts.onNotify(res?.message || "链接拉取失败", true);
          opts.onRefresh();
          return;
        }
        if (res.kind === "subscription") {
          if (res.subscription && Array.isArray(res.items)) {
            subscriptionItemsCache.set(res.subscription.url, res.items);
            activeSubscriptionUrl = res.subscription.url;
          }
          if (res.state) applyState(res.state);
          opts.onNotify(`已添加订阅「${res.subscription?.name || "自定义源"}」· ${res.items?.length ?? 0} 个模组`);
        } else {
          if (res.state) applyState(res.state);
          opts.onNotify(`已热加载音源模组：${res.mod?.name || "新音源"}`);
        }
        opts.onRefresh();
      })
      .catch((err) => {
        urlImportBusy = false;
        opts.onNotify(String(err?.message || err), true);
        opts.onRefresh();
      });
  });

  bodyEl.querySelector<HTMLElement>("[data-sm-open-consent]")?.addEventListener("click", () => {
    openSourceDisclaimerModal({
      mode: "consent",
      onNotify: opts.onNotify,
      onResolved: () => opts.onRefresh(),
    });
  });

  bodyEl.querySelector<HTMLElement>("[data-sm-open-disclaimer]")?.addEventListener("click", () => {
    openSourceDisclaimerModal({
      mode: "view",
      onNotify: opts.onNotify,
      onResolved: () => opts.onRefresh(),
    });
  });

  bodyEl.querySelectorAll<HTMLInputElement>("[data-sm-toggle]").forEach((input) => {
    input.addEventListener("change", () => {
      const id = input.dataset.smToggle || "";
      if (!id || busyModIds.has(id)) return;
      const cur = cachedState.mods.find((m) => m.id === id);
      const next = Boolean(input.checked);
      if (next && cur?.status === "consent-required") {
        input.checked = false;
        openSourceDisclaimerModal({
          mode: "consent",
          onNotify: opts.onNotify,
          onResolved: () => opts.onRefresh(),
        });
        return;
      }
      opts.onRefresh();
      void toggleModEnabled(id, next).then((res) => {
        if (res?.needsBuiltinConsent) {
          openSourceDisclaimerModal({
            mode: "consent",
            onNotify: opts.onNotify,
            onResolved: () => opts.onRefresh(),
          });
        } else if (res && !res.ok && !res.canceled) {
          opts.onNotify(res.message || "切换模组状态失败", true);
        } else if (res?.ok && cur) {
          opts.onNotify(next ? `已热启用「${cur.name}」` : `已停用「${cur.name}」并释放服务`);
        }
        opts.onRefresh();
      });
    });
  });

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-sm-uninstall]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.smUninstall || "";
      if (!id || busyModIds.has(id)) return;
      const cur = cachedState.mods.find((m) => m.id === id);
      const wasOverride = Boolean(cur?.hasUserOverride);
      void uninstallSourceMod(id).then((res) => {
        if (res?.ok) {
          opts.onNotify(wasOverride ? `已还原「${cur?.name || id}」为内置版本` : `已卸载音源模组「${cur?.name || id}」`);
        } else {
          opts.onNotify(res?.message || "操作失败", true);
        }
        opts.onRefresh();
      });
    });
  });

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-sm-market-install-all]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const subUrl = btn.dataset.smMarketInstallAll || "";
      const items = (subscriptionItemsCache.get(subUrl) || []).filter((it) => it.installState !== "installed");
      if (!items.length) return;
      btn.disabled = true;
      btn.textContent = "安装中…";
      void (async () => {
        let okCount = 0;
        for (const it of items) {
          busyModIds.add(it.id);
          opts.onRefresh();
          try {
            const res = await bridge.importUrl({
              url: it.downloadUrl,
              sha256: it.sha256,
              name: it.name,
              source: "subscription",
              isDirectMod: true,
            });
            if (res?.canceled) break;
            if (res?.ok) {
              okCount += 1;
              if (res.state) applyState(res.state);
            }
          } finally {
            busyModIds.delete(it.id);
          }
        }
        if (okCount > 0) opts.onNotify(`已批量热加载 ${okCount} 个音源模组`);
        opts.onRefresh();
      })();
    });
  });

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-sm-sub-select]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const url = btn.dataset.smSubSelect || "";
      if (!url) return;
      activeSubscriptionUrl = url;
      if (!subscriptionItemsCache.has(url)) {
        void refreshModSubscription(url).then(() => opts.onRefresh());
      } else {
        opts.onRefresh();
      }
    });
  });

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-sm-sub-refresh]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const url = btn.dataset.smSubRefresh || "";
      if (!url) return;
      opts.onNotify("正在刷新订阅清单…");
      void refreshModSubscription(url).then((res) => {
        if (res?.ok) opts.onNotify(`已刷新订阅 · ${res.items?.length ?? 0} 个可用模组`);
        else opts.onNotify(res?.message || "订阅刷新失败", true);
        opts.onRefresh();
      });
    });
  });

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-sm-sub-remove]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const url = btn.dataset.smSubRemove || "";
      if (!url) return;
      subscriptionItemsCache.delete(url);
      void bridge.removeSubscription(url).then((res) => {
        if (res?.state) applyState(res.state);
        opts.onNotify("已移除该订阅源");
        opts.onRefresh();
      });
    });
  });

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-sm-market-install]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.smMarketInstall || "";
      const url = btn.dataset.smMarketUrl || "";
      const sha256 = btn.dataset.smMarketSha || "";
      const name = btn.dataset.smMarketName || id;
      if (!id || !url || busyModIds.has(id)) return;
      busyModIds.add(id);
      opts.onRefresh();
      void bridge
        .importUrl({ url, sha256, name, source: "subscription", isDirectMod: true })
        .then((res) => {
          busyModIds.delete(id);
          if (res?.canceled) {
            opts.onRefresh();
            return;
          }
          if (res?.ok) {
            if (res.state) applyState(res.state);
            opts.onNotify(`已安装并启用「${res.mod?.name || name}」`);
          } else {
            opts.onNotify(res?.message || `安装「${name}」失败`, true);
          }
          opts.onRefresh();
        })
        .catch((err) => {
          busyModIds.delete(id);
          opts.onNotify(String(err?.message || err), true);
          opts.onRefresh();
        });
    });
  });
}
