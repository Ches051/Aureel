// ============================================================================
// 全站通用输入框右键编辑菜单（剪切 / 复制 / 粘贴 / 全选）+ 剪贴板读写统一封装
// 设计要点：
//   - Electron 桌面端优先直连主进程 clipboard IPC（<1ms、零权限弹窗）；Web 环境平滑回退 navigator.clipboard
//   - 自动覆盖全站所有 <textarea>、文本类 <input> 与 [contenteditable="true"]（含搜索框、评论框、设置/登录弹窗）
//   - 非输入框选中文本时自动提供单行轻巧「复制」，且绝不抢占歌曲行等已有自定义右键菜单（尊重 ev.defaultPrevented）
//   - mousedown/pointerdown preventDefault 锁定焦点与选区，绝不导致呼吸式输入胶囊失焦折叠
//   - 兼容 input[type="number"|"email"] 无 selectionStart 规范限制，优先 execCommand 保留 Ctrl+Z 撤销栈
//   - 复用 .track-ctx-menu 暖白沙滩/深海潮水双主题 + specular-rim 扫光边框，z-index: 10050 稳居全站最顶层
// ============================================================================

type WalnutWindowBridge = {
  readClipboardText?: () => Promise<string>;
  writeClipboardText?: (text: string) => Promise<boolean>;
};

const TEXT_INPUT_TYPES = new Set([
  "",
  "text",
  "search",
  "url",
  "email",
  "tel",
  "number",
  "password",
]);

const SELECTION_API_INPUT_TYPES = new Set([
  "",
  "text",
  "search",
  "url",
  "tel",
  "password",
]);

const ICO_CUT =
  `<svg class="track-ctx-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
  `<circle cx="4.3" cy="11.8" r="1.9"/><circle cx="11.7" cy="11.8" r="1.9"/>` +
  `<path d="M5.6 10.4L12.2 2.8M10.4 10.4L3.8 2.8"/>` +
  `</svg>`;
const ICO_COPY =
  `<svg class="track-ctx-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
  `<rect x="5.5" y="5.5" width="8" height="8" rx="1.6"/>` +
  `<path d="M10.5 5.5V3.6A1.4 1.4 0 0 0 9.1 2.2H3.6A1.4 1.4 0 0 0 2.2 3.6v5.5a1.4 1.4 0 0 0 1.4 1.4h1.9"/>` +
  `</svg>`;
const ICO_PASTE =
  `<svg class="track-ctx-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
  `<path d="M6 2.5h4a1 1 0 0 1 1 1V4H5v-.5a1 1 0 0 1 1-1z"/>` +
  `<path d="M5 3.6H3.8A1.3 1.3 0 0 0 2.5 4.9v8.3a1.3 1.3 0 0 0 1.3 1.3h8.4a1.3 1.3 0 0 0 1.3-1.3V4.9a1.3 1.3 0 0 0-1.3-1.3H11"/>` +
  `<path d="M5.5 8.5h5M5.5 11.2h3.4"/>` +
  `</svg>`;
const ICO_SELECT_ALL =
  `<svg class="track-ctx-ico" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">` +
  `<path d="M2.5 5V3.5a1 1 0 0 1 1-1H5M11 2.5h1.5a1 1 0 0 1 1 1V5M13.5 11v1.5a1 1 0 0 1-1 1H11M5 13.5H3.5a1 1 0 0 1-1-1V11"/>` +
  `<path d="M5.3 6.4h5.4M5.3 9.6h5.4"/>` +
  `</svg>`;

function getNativeBridge(): WalnutWindowBridge | null {
  const w = window as unknown as { __WALNUT_WINDOW__?: WalnutWindowBridge };
  return w.__WALNUT_WINDOW__ ?? null;
}

export function hasNativeClipboardBridge(): boolean {
  const b = getNativeBridge();
  return Boolean(b?.readClipboardText && b?.writeClipboardText);
}

/** 统一写入系统剪贴板（桌面端直走 Electron 主进程零权限失败；Web 端回退 navigator.clipboard + execCommand） */
export async function writeAppClipboard(text: string): Promise<boolean> {
  const value = String(text ?? "");
  const bridge = getNativeBridge();
  if (bridge?.writeClipboardText) {
    try {
      const ok = await bridge.writeClipboardText(value);
      if (ok) return true;
    } catch {
      /* fallback */
    }
  }
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      /* fallback */
    }
  }
  // 最终兼容回退：临时离屏 textarea + execCommand("copy")
  try {
    const tmp = document.createElement("textarea");
    tmp.value = value;
    tmp.setAttribute("readonly", "");
    tmp.style.cssText = "position:fixed;top:-9999px;left:-9999px;opacity:0;";
    document.body.appendChild(tmp);
    tmp.select();
    const ok = document.execCommand("copy");
    tmp.remove();
    return Boolean(ok);
  } catch {
    return false;
  }
}

/** 统一读取系统剪贴板文本（桌面端直走 Electron 主进程零权限弹窗；Web 端回退 navigator.clipboard） */
export async function readAppClipboard(timeoutMs = 1500): Promise<string> {
  const bridge = getNativeBridge();
  if (bridge?.readClipboardText) {
    try {
      const res = await Promise.race([
        bridge.readClipboardText(),
        new Promise<string>((resolve) => window.setTimeout(() => resolve(""), timeoutMs)),
      ]);
      return String(res ?? "");
    } catch {
      return "";
    }
  }
  if (navigator.clipboard?.readText) {
    try {
      const res = await Promise.race([
        navigator.clipboard.readText(),
        new Promise<string>((resolve) => window.setTimeout(() => resolve(""), timeoutMs)),
      ]);
      return String(res ?? "");
    } catch {
      return "";
    }
  }
  return "";
}

type EditableElement = HTMLInputElement | HTMLTextAreaElement | HTMLElement;

function isTextControl(el: Element): el is HTMLInputElement | HTMLTextAreaElement {
  if (el instanceof HTMLTextAreaElement) return !el.disabled;
  if (el instanceof HTMLInputElement) {
    if (el.disabled) return false;
    return TEXT_INPUT_TYPES.has((el.type || "text").toLowerCase());
  }
  return false;
}

function findEditableTarget(rawTarget: EventTarget | null): EditableElement | null {
  if (!(rawTarget instanceof Element)) return null;
  if (isTextControl(rawTarget)) return rawTarget;
  const closestInput = rawTarget.closest("textarea, input");
  if (closestInput && isTextControl(closestInput)) return closestInput;
  const ce = rawTarget.closest<HTMLElement>("[contenteditable]");
  if (ce && ce.isContentEditable) return ce;
  return null;
}

function supportsSelectionApi(el: HTMLInputElement | HTMLTextAreaElement): boolean {
  if (el instanceof HTMLTextAreaElement) return true;
  return SELECTION_API_INPUT_TYPES.has((el.type || "text").toLowerCase());
}

interface EditableSnapshot {
  el: EditableElement;
  isControl: boolean;
  isContentEditable: boolean;
  isPassword: boolean;
  readOnly: boolean;
  hasValue: boolean;
  hasSelection: boolean;
  selectedText: string;
  selStart: number;
  selEnd: number;
  savedRange: Range | null;
}

function captureEditableSnapshot(el: EditableElement): EditableSnapshot {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    const isPassword = el instanceof HTMLInputElement && el.type.toLowerCase() === "password";
    const readOnly = Boolean(el.readOnly);
    const val = el.value || "";
    let selStart = val.length;
    let selEnd = val.length;
    let selectedText = "";
    if (supportsSelectionApi(el)) {
      try {
        selStart = el.selectionStart ?? val.length;
        selEnd = el.selectionEnd ?? selStart;
        selectedText = selEnd > selStart ? val.slice(selStart, selEnd) : "";
      } catch {
        selectedText = window.getSelection()?.toString() || "";
      }
    } else {
      selectedText = window.getSelection()?.toString() || "";
    }
    return {
      el,
      isControl: true,
      isContentEditable: false,
      isPassword,
      readOnly,
      hasValue: val.length > 0,
      hasSelection: selectedText.length > 0,
      selectedText,
      selStart,
      selEnd,
      savedRange: null,
    };
  }

  // contenteditable 元素
  const sel = window.getSelection();
  const savedRange = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).cloneRange() : null;
  const selectedText = sel ? sel.toString() : "";
  const textContent = el.textContent || "";
  return {
    el,
    isControl: false,
    isContentEditable: true,
    isPassword: false,
    readOnly: el.getAttribute("aria-readonly") === "true",
    hasValue: textContent.length > 0,
    hasSelection: selectedText.length > 0,
    selectedText,
    selStart: 0,
    selEnd: 0,
    savedRange,
  };
}

function restoreSelection(snap: EditableSnapshot): void {
  snap.el.focus({ preventScroll: true });
  if (snap.isControl && (snap.el instanceof HTMLInputElement || snap.el instanceof HTMLTextAreaElement)) {
    if (supportsSelectionApi(snap.el)) {
      try {
        const max = snap.el.value.length;
        const s = Math.max(0, Math.min(max, snap.selStart));
        const e = Math.max(s, Math.min(max, snap.selEnd));
        snap.el.setSelectionRange(s, e);
      } catch {
        /* ignore */
      }
    }
    return;
  }
  if (snap.isContentEditable && snap.savedRange) {
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(snap.savedRange);
    }
  }
}

function dispatchValueEvents(el: HTMLElement): void {
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function performDeleteSelection(snap: EditableSnapshot): void {
  restoreSelection(snap);
  if (snap.isControl && (snap.el instanceof HTMLInputElement || snap.el instanceof HTMLTextAreaElement)) {
    const el = snap.el;
    const before = el.value;
    let ok = false;
    try {
      ok = document.execCommand("delete");
    } catch {
      ok = false;
    }
    if (!ok || (snap.hasSelection && el.value === before)) {
      if (supportsSelectionApi(el)) {
        try {
          el.setRangeText("", snap.selStart, snap.selEnd, "start");
          dispatchValueEvents(el);
          return;
        } catch {
          /* fallback */
        }
      }
      if (snap.selectedText && el.value.includes(snap.selectedText)) {
        el.value = el.value.replace(snap.selectedText, "");
        dispatchValueEvents(el);
      }
    }
    return;
  }
  if (snap.isContentEditable) {
    try {
      document.execCommand("delete");
    } catch {
      snap.savedRange?.deleteContents();
      dispatchValueEvents(snap.el);
    }
  }
}

function performInsertText(snap: EditableSnapshot, rawClip: string): void {
  if (!rawClip) return;
  restoreSelection(snap);
  if (snap.isControl && (snap.el instanceof HTMLInputElement || snap.el instanceof HTMLTextAreaElement)) {
    const el = snap.el;
    // 单行 input 自动把换行压成空格，防止粘贴多行文本被浏览器直接丢弃或截断
    let toInsert = el instanceof HTMLInputElement ? rawClip.replace(/[\r\n]+/g, " ") : rawClip;
    const maxLen = el.maxLength;
    const before = el.value;
    if (maxLen > 0) {
      const selLen = supportsSelectionApi(el)
        ? Math.max(0, (el.selectionEnd ?? snap.selEnd) - (el.selectionStart ?? snap.selStart))
        : snap.selectedText.length;
      const remaining = Math.max(0, maxLen - (before.length - selLen));
      toInsert = toInsert.slice(0, remaining);
    }
    if (!toInsert) return;

    let ok = false;
    try {
      ok = document.execCommand("insertText", false, toInsert);
    } catch {
      ok = false;
    }
    if (!ok || el.value === before) {
      if (supportsSelectionApi(el)) {
        try {
          const s = el.selectionStart ?? snap.selStart;
          const e = el.selectionEnd ?? snap.selEnd;
          el.setRangeText(toInsert, s, e, "end");
          dispatchValueEvents(el);
          return;
        } catch {
          /* fallback */
        }
      }
      // 兼容 input[type="number"|"email"] 不支持 setRangeText
      el.value = el instanceof HTMLInputElement && el.type.toLowerCase() === "number"
        ? toInsert.trim()
        : `${before}${toInsert}`;
      dispatchValueEvents(el);
    }
    return;
  }

  if (snap.isContentEditable) {
    let ok = false;
    try {
      ok = document.execCommand("insertText", false, rawClip);
    } catch {
      ok = false;
    }
    if (!ok && snap.savedRange) {
      snap.savedRange.deleteContents();
      snap.savedRange.insertNode(document.createTextNode(rawClip));
      dispatchValueEvents(snap.el);
    }
  }
}

function performSelectAll(snap: EditableSnapshot): void {
  snap.el.focus({ preventScroll: true });
  if (snap.isControl && (snap.el instanceof HTMLInputElement || snap.el instanceof HTMLTextAreaElement)) {
    snap.el.select();
    return;
  }
  if (snap.isContentEditable) {
    const sel = window.getSelection();
    if (sel) {
      const range = document.createRange();
      range.selectNodeContents(snap.el);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }
}

interface MenuEntry {
  id: string;
  label: string;
  shortcut: string;
  icon: string;
  disabled?: boolean;
  sepBefore?: boolean;
  run: () => void | Promise<void>;
}

let activeEditMenu: HTMLElement | null = null;
let openSeq = 0;

export function closeEditContextMenu(): void {
  if (!activeEditMenu) return;
  activeEditMenu.remove();
  activeEditMenu = null;
  window.removeEventListener("pointerdown", onOutsidePointerDown, true);
  window.removeEventListener("keydown", onMenuKeydown, true);
  window.removeEventListener("scroll", onWindowScroll, true);
  window.removeEventListener("resize", closeEditContextMenu);
  window.removeEventListener("blur", closeEditContextMenu);
}

function onOutsidePointerDown(ev: PointerEvent): void {
  if (activeEditMenu && !activeEditMenu.contains(ev.target as Node)) {
    closeEditContextMenu();
  }
}

function onWindowScroll(ev: Event): void {
  if (activeEditMenu && ev.target instanceof Node && activeEditMenu.contains(ev.target)) return;
  closeEditContextMenu();
}

function onMenuKeydown(ev: KeyboardEvent): void {
  if (!activeEditMenu) return;
  if (ev.key === "Escape") {
    ev.preventDefault();
    ev.stopImmediatePropagation();
    closeEditContextMenu();
  }
}

function mountEditMenu(x: number, y: number, entries: MenuEntry[]): void {
  closeEditContextMenu();
  // 与全站歌曲右键菜单严格互斥，绝不重叠
  document.querySelectorAll(".track-ctx-menu").forEach((el) => el.remove());

  const menu = document.createElement("div");
  menu.className = "track-ctx-menu edit-ctx-menu";
  menu.setAttribute("role", "menu");
  menu.innerHTML = entries
    .map(
      (it, idx) =>
        `${it.sepBefore ? `<div class="track-ctx-sep" role="separator"></div>` : ""}` +
        `<button type="button" class="track-ctx-item edit-ctx-item" role="menuitem" data-edit-idx="${idx}"${
          it.disabled ? " disabled" : ""
        }>` +
          `${it.icon}` +
          `<span class="edit-ctx-label">${it.label}</span>` +
          `<span class="edit-ctx-kbd">${it.shortcut}</span>` +
        `</button>`,
    )
    .join("");

  // 关键防失焦：按压菜单项时绝不夺走输入框焦点、绝不丢失文本选区或折起呼吸式写评胶囊
  const keepFocus = (ev: Event) => {
    ev.preventDefault();
    ev.stopPropagation();
  };
  menu.addEventListener("mousedown", keepFocus);
  menu.addEventListener("pointerdown", keepFocus);

  menu.addEventListener("click", (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-edit-idx]");
    if (!btn || btn.disabled) return;
    const entry = entries[Number(btn.dataset.editIdx)];
    closeEditContextMenu();
    if (entry) void entry.run();
  });

  document.body.appendChild(menu);
  const rect = menu.getBoundingClientRect();
  const pad = 8;
  const left = x + rect.width > window.innerWidth - pad ? Math.max(pad, x - rect.width) : Math.max(pad, x);
  const top = y + rect.height > window.innerHeight - pad ? Math.max(pad, y - rect.height) : Math.max(pad, y);
  menu.style.left = `${Math.round(left)}px`;
  menu.style.top = `${Math.round(top)}px`;

  activeEditMenu = menu;
  window.addEventListener("pointerdown", onOutsidePointerDown, true);
  window.addEventListener("keydown", onMenuKeydown, true);
  window.addEventListener("scroll", onWindowScroll, true);
  window.addEventListener("resize", closeEditContextMenu);
  window.addEventListener("blur", closeEditContextMenu);
}

let installed = false;

/** 安装全站通用输入框右键编辑菜单（只需在应用启动时调用一次） */
export function installEditContextMenu(): () => void {
  if (installed) return () => {};
  installed = true;

  const onContextMenu = async (ev: MouseEvent) => {
    // 已有自定义右键菜单（如歌曲行 / 下载管理键）消费时直接让路
    if (ev.defaultPrevented) return;
    if ((ev.target as HTMLElement | null)?.closest(".track-ctx-menu")) {
      ev.preventDefault();
      return;
    }

    const editable = findEditableTarget(ev.target);
    if (!editable) {
      const selText = (window.getSelection()?.toString() || "").trim();
      if (!selText) return;
      ev.preventDefault();
      mountEditMenu(ev.clientX, ev.clientY, [
        {
          id: "copy",
          label: "复制",
          shortcut: "Ctrl+C",
          icon: ICO_COPY,
          run: async () => {
            await writeAppClipboard(selText);
          },
        },
      ]);
      return;
    }

    ev.preventDefault();
    const mySeq = ++openSeq;

    // 右键未聚焦输入框时自动聚焦（如收起态评论胶囊自动平滑舒展，方便直接粘贴）
    if (document.activeElement !== editable) {
      editable.focus({ preventScroll: true });
    }
    const snap = captureEditableSnapshot(editable);

    // 桌面端毫秒级无感读取剪贴板以精准判断「粘贴」是否可用；Web 端延后至点击时读取避免弹出权限窗
    let cachedClipText: string | null = null;
    let canPaste = !snap.readOnly;
    if (!snap.readOnly && hasNativeClipboardBridge()) {
      cachedClipText = await readAppClipboard(180);
      if (mySeq !== openSeq) return;
      canPaste = cachedClipText.length > 0;
    }

    const entries: MenuEntry[] = [
      {
        id: "cut",
        label: "剪切",
        shortcut: "Ctrl+X",
        icon: ICO_CUT,
        disabled: snap.readOnly || snap.isPassword || !snap.hasSelection,
        run: async () => {
          if (!snap.selectedText) return;
          await writeAppClipboard(snap.selectedText);
          performDeleteSelection(snap);
        },
      },
      {
        id: "copy",
        label: "复制",
        shortcut: "Ctrl+C",
        icon: ICO_COPY,
        disabled: snap.isPassword || !snap.hasSelection,
        run: async () => {
          if (!snap.selectedText) return;
          await writeAppClipboard(snap.selectedText);
        },
      },
      {
        id: "paste",
        label: "粘贴",
        shortcut: "Ctrl+V",
        icon: ICO_PASTE,
        disabled: !canPaste,
        run: async () => {
          const text = cachedClipText !== null ? cachedClipText : await readAppClipboard();
          if (!text) return;
          performInsertText(snap, text);
        },
      },
      {
        id: "select-all",
        label: "全选",
        shortcut: "Ctrl+A",
        icon: ICO_SELECT_ALL,
        sepBefore: true,
        disabled: !snap.hasValue,
        run: () => {
          performSelectAll(snap);
        },
      },
    ];

    mountEditMenu(ev.clientX, ev.clientY, entries);
  };

  document.addEventListener("contextmenu", onContextMenu);
  return () => {
    installed = false;
    closeEditContextMenu();
    document.removeEventListener("contextmenu", onContextMenu);
  };
}
