/**
 * 侧边栏播放队列「长按拖拽重排」高质感物理 FLIP 控制器：
 * - 220ms 轻柔长按激活（不干扰单击播放、右键菜单与滚轮滚动，期间位移 >6px 自动放行）；
 * - 悬浮磨砂玻璃卡片跟手 1:1 移动 + 极克制速度阻尼微倾角（≤ ±1.2°）+ 专辑氛围微光；
 * - 原槽位温润磨砂虚线凹槽实时滑入目标缝隙，其余歌曲行 60/144fps 纯 GPU translate3d 磁吸让位；
 * - 顶/底 44px 边缘平滑自动滚屏；松手 190ms 干脆磁吸落位（零弹簧乱晃），Esc 瞬间取消归位。
 */

export interface QueueReorderHooks {
  canDrag: () => boolean;
  onActiveChange: (active: boolean) => void;
  onCommit: (fromIndex: number, toIndex: number) => void;
  onLiftSound?: () => void;
  onStepSound?: () => void;
  onDropSound?: () => void;
}

const TOUCH_LONG_PRESS_MS = 200;
const MOUSE_HOLD_LIFT_MS = 240;
const MOUSE_DRAG_START_PX = 6;
const TOUCH_MOVE_CANCEL_PX = 8;
const EDGE_SCROLL_ZONE = 44;
const EDGE_SCROLL_MAX_PX = 9.5;
const DROP_SETTLE_MS = 190;

const GRIP_SVG =
  `<span class="q-drag-grip" aria-hidden="true">` +
  `<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">` +
  `<circle cx="5.5" cy="4.2" r="1.15"/><circle cx="10.5" cy="4.2" r="1.15"/>` +
  `<circle cx="5.5" cy="8" r="1.15"/><circle cx="10.5" cy="8" r="1.15"/>` +
  `<circle cx="5.5" cy="11.8" r="1.15"/><circle cx="10.5" cy="11.8" r="1.15"/>` +
  `</svg></span>`;

export function attachQueueLongPressReorder(list: HTMLOListElement, hooks: QueueReorderHooks) {
  let pressTimer: number | null = null;
  let armingRow: HTMLElement | null = null;
  let armingPointerType = "mouse";
  let pointerId = -1;
  let startX = 0;
  let startY = 0;
  let ptrX = 0;
  let ptrY = 0;
  let lastPtrY = 0;
  let suppressClickUntil = 0;

  // Active drag session
  let active = false;
  let settling = false;
  let rows: HTMLElement[] = [];
  let fromIdx = -1;
  let targetIdx = -1;
  let rowStride = 52;
  let originRect: DOMRect | null = null;
  let startScrollTop = 0;
  let ghost: HTMLDivElement | null = null;
  let rafId = 0;
  let tiltDeg = 0;
  let lastStepTickMs = 0;

  const clearPressTimer = () => {
    if (pressTimer !== null) {
      window.clearTimeout(pressTimer);
      pressTimer = null;
    }
    if (armingRow) {
      armingRow.classList.remove("is-press-arming");
      armingRow = null;
    }
  };

  const updateSiblingOffsets = () => {
    for (let i = 0; i < rows.length; i += 1) {
      const el = rows[i];
      if (i === fromIdx) {
        const slotDelta = (targetIdx - fromIdx) * rowStride;
        el.style.transform = `translate3d(0, ${slotDelta}px, 0)`;
        continue;
      }
      let shift = 0;
      if (fromIdx < targetIdx && i > fromIdx && i <= targetIdx) {
        shift = -rowStride;
      } else if (fromIdx > targetIdx && i >= targetIdx && i < fromIdx) {
        shift = rowStride;
      }
      el.style.transform = shift ? `translate3d(0, ${shift}px, 0)` : "translate3d(0, 0, 0)";
    }
  };

  const computeTargetIndex = () => {
    if (!originRect || rows.length <= 1) return fromIdx;
    const scrollDelta = list.scrollTop - startScrollTop;
    const visualDeltaY = ptrY - startY + scrollDelta;
    const deltaSlots = Math.round(visualDeltaY / Math.max(24, rowStride));
    return Math.max(0, Math.min(rows.length - 1, fromIdx + deltaSlots));
  };

  const positionGhost = () => {
    if (!ghost || !originRect) return;
    const listRect = list.getBoundingClientRect();
    const minTop = listRect.top - 14;
    const maxTop = listRect.bottom - originRect.height + 14;
    const rawTop = originRect.top + (ptrY - startY);
    const clampedTop = Math.max(minTop, Math.min(maxTop, rawTop));
    const dx = Math.max(-14, Math.min(14, (ptrX - startX) * 0.16));
    const dy = clampedTop - originRect.top;
    ghost.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(1.028) rotate(${tiltDeg.toFixed(2)}deg)`;
  };

  const stepFrame = () => {
    if (!active || settling) {
      rafId = 0;
      return;
    }
    // 1) 边缘自动滚屏（靠近顶部/底部 44px 缓冲区按深度平滑滚屏）
    const listRect = list.getBoundingClientRect();
    let autoScroll = 0;
    if (ptrY < listRect.top + EDGE_SCROLL_ZONE) {
      const ratio = Math.max(0, Math.min(1, (listRect.top + EDGE_SCROLL_ZONE - ptrY) / EDGE_SCROLL_ZONE));
      autoScroll = -ratio * ratio * EDGE_SCROLL_MAX_PX;
    } else if (ptrY > listRect.bottom - EDGE_SCROLL_ZONE) {
      const ratio = Math.max(0, Math.min(1, (ptrY - (listRect.bottom - EDGE_SCROLL_ZONE)) / EDGE_SCROLL_ZONE));
      autoScroll = ratio * ratio * EDGE_SCROLL_MAX_PX;
    }
    if (autoScroll !== 0) {
      const maxScroll = Math.max(0, list.scrollHeight - list.clientHeight);
      const nextScroll = Math.max(0, Math.min(maxScroll, list.scrollTop + autoScroll));
      if (Math.abs(nextScroll - list.scrollTop) > 0.1) {
        list.scrollTop = nextScroll;
      }
    }

    // 2) 极克制阻尼速度微倾角（±1.2° 以内，手停即平滑回正，绝不乱晃）
    const velY = ptrY - lastPtrY;
    lastPtrY = ptrY;
    const desiredTilt = Math.max(-1.2, Math.min(1.2, velY * 0.055));
    tiltDeg += (desiredTilt - tiltDeg) * 0.24;
    if (Math.abs(tiltDeg) < 0.02 && Math.abs(desiredTilt) < 0.02) tiltDeg = 0;

    // 3) 刷新目标槽位与兄弟行 FLIP 磁吸让位
    const nextIdx = computeTargetIndex();
    if (nextIdx !== targetIdx) {
      targetIdx = nextIdx;
      updateSiblingOffsets();
      const now = performance.now();
      if (now - lastStepTickMs > 55) {
        lastStepTickMs = now;
        hooks.onStepSound?.();
      }
    }

    positionGhost();
    rafId = window.requestAnimationFrame(stepFrame);
  };

  const cleanupGlobalListeners = () => {
    window.removeEventListener("pointermove", onWindowPointerMove, true);
    window.removeEventListener("pointerup", onWindowPointerUp, true);
    window.removeEventListener("pointercancel", onWindowPointerCancel, true);
    window.removeEventListener("keydown", onWindowKeyDown, true);
    window.removeEventListener("blur", onWindowBlur);
  };

  const finishDrag = (cancelled: boolean) => {
    clearPressTimer();
    cleanupGlobalListeners();
    if (!active) return;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    suppressClickUntil = performance.now() + 380;
    settling = true;

    const commitFrom = fromIdx;
    const commitTo = cancelled ? fromIdx : targetIdx;
    const slotRow = rows[commitFrom];
    if (cancelled && commitFrom >= 0) {
      targetIdx = commitFrom;
      updateSiblingOffsets();
    }

    const activeGhost = ghost;
    const origin = originRect;
    const destRect = slotRow?.getBoundingClientRect() ?? origin;

    if (activeGhost && origin && destRect) {
      const dx = destRect.left - origin.left;
      const dy = destRect.top - origin.top;
      activeGhost.classList.add("is-settling");
      activeGhost.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(1) rotate(0deg)`;
    }

    const finalize = () => {
      activeGhost?.remove();
      ghost = null;
      for (const el of rows) {
        el.style.transform = "";
        el.classList.remove("is-drag-slot", "is-press-arming");
      }
      list.classList.remove("is-reordering");
      document.body.classList.remove("is-queue-reordering");
      const savedScrollTop = list.scrollTop;
      active = false;
      settling = false;
      rows = [];
      originRect = null;
      fromIdx = -1;
      targetIdx = -1;
      pointerId = -1;
      hooks.onActiveChange(false);

      if (!cancelled && commitFrom >= 0 && commitTo >= 0 && commitFrom !== commitTo) {
        hooks.onDropSound?.();
        hooks.onCommit(commitFrom, commitTo);
        // 锁定提交后的滚动位置，防止列表回跳到当前播放行
        list.scrollTop = savedScrollTop;
        requestAnimationFrame(() => {
          list.scrollTop = savedScrollTop;
        });
      }
    };

    window.setTimeout(finalize, DROP_SETTLE_MS + 10);
  };

  const beginLift = (row: HTMLElement) => {
    if (active || settling) return;
    if (!hooks.canDrag()) {
      clearPressTimer();
      cleanupGlobalListeners();
      return;
    }
    const allRows = [...list.querySelectorAll<HTMLElement>(":scope > .q-row")];
    const idx = allRows.indexOf(row);
    if (idx < 0 || allRows.length < 2) {
      clearPressTimer();
      cleanupGlobalListeners();
      return;
    }

    clearPressTimer();
    active = true;
    settling = false;
    rows = allRows;
    fromIdx = idx;
    targetIdx = idx;
    tiltDeg = 0;
    lastPtrY = ptrY;
    startScrollTop = list.scrollTop;
    hooks.onActiveChange(true);

    list.classList.add("is-reordering");
    document.body.classList.add("is-queue-reordering");

    const rect = row.getBoundingClientRect();
    originRect = rect;
    if (allRows.length >= 2) {
      const r0 = allRows[0].getBoundingClientRect();
      const r1 = allRows[1].getBoundingClientRect();
      const measured = Math.round(r1.top - r0.top);
      rowStride = measured > 20 && measured < 120 ? measured : Math.round(rect.height + 2);
    } else {
      rowStride = Math.round(rect.height + 2);
    }

    // 构造脱离文档流的磨砂悬浮玻璃卡片（完整保留封面氛围色、歌名与时长，右侧换上精致六点拖拽握把）
    const clone = document.createElement("div");
    clone.className = "q-drag-ghost" + (row.classList.contains("current") ? " current" : "");
    const accentRgb = row.style.getPropertyValue("--row-accent-rgb");
    const accentCol = row.style.getPropertyValue("--row-accent-color");
    if (accentRgb) clone.style.setProperty("--row-accent-rgb", accentRgb);
    if (accentCol) clone.style.setProperty("--row-accent-color", accentCol);
    if (row.dataset.rowAccent) clone.dataset.rowAccent = row.dataset.rowAccent;
    clone.style.left = `${Math.round(rect.left)}px`;
    clone.style.top = `${Math.round(rect.top)}px`;
    clone.style.width = `${Math.round(rect.width)}px`;
    clone.style.height = `${Math.round(rect.height)}px`;

    const mainBtn = row.querySelector<HTMLElement>(".q-main");
    if (mainBtn) {
      const mainCopy = mainBtn.cloneNode(true) as HTMLElement;
      mainCopy.removeAttribute("data-queue-index");
      mainCopy.style.pointerEvents = "none";
      clone.append(mainCopy);
    }
    clone.insertAdjacentHTML("beforeend", GRIP_SVG);
    document.body.append(clone);
    ghost = clone;

    row.classList.add("is-drag-slot");
    updateSiblingOffsets();
    hooks.onLiftSound?.();

    requestAnimationFrame(() => {
      if (!active || !ghost) return;
      ghost.classList.add("is-lifted");
      positionGhost();
    });

    rafId = window.requestAnimationFrame(stepFrame);
  };

  const onWindowPointerMove = (ev: PointerEvent) => {
    if (pointerId >= 0 && ev.pointerId !== pointerId) return;
    ptrX = ev.clientX;
    ptrY = ev.clientY;
    if (!active && armingRow) {
      const dist = Math.hypot(ptrX - startX, ptrY - startY);
      if (armingPointerType === "mouse") {
        // 桌面鼠标按下后只要拖出 >=6px 立即起拖，无需原地死等；原地轻点 <6px 仍瞬时切歌
        if (dist >= MOUSE_DRAG_START_PX) {
          ev.preventDefault();
          beginLift(armingRow);
        }
      } else if (dist > TOUCH_MOVE_CANCEL_PX) {
        clearPressTimer();
        cleanupGlobalListeners();
        pointerId = -1;
      }
      return;
    }
    if (active) {
      ev.preventDefault();
    }
  };

  const onWindowPointerUp = (ev: PointerEvent) => {
    if (pointerId >= 0 && ev.pointerId !== pointerId) return;
    if (active) {
      ev.preventDefault();
      finishDrag(false);
    } else {
      clearPressTimer();
      cleanupGlobalListeners();
      pointerId = -1;
    }
  };

  const onWindowPointerCancel = (ev: PointerEvent) => {
    if (pointerId >= 0 && ev.pointerId !== pointerId) return;
    if (active) {
      finishDrag(true);
    } else {
      clearPressTimer();
      cleanupGlobalListeners();
      pointerId = -1;
    }
  };

  const onWindowKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === "Escape" && active) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      finishDrag(true);
    }
  };

  const onWindowBlur = () => {
    if (active) finishDrag(true);
    else {
      clearPressTimer();
      cleanupGlobalListeners();
      pointerId = -1;
    }
  };

  list.addEventListener("dragstart", (ev) => {
    ev.preventDefault();
  });

  list.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || active || settling) return;
    const target = ev.target as HTMLElement | null;
    if (!target || target.closest(".q-actions, [data-queue-action]")) return;
    const row = target.closest<HTMLElement>(".q-row");
    if (!row || !hooks.canDrag()) return;

    const fromGrip = Boolean(target.closest("[data-queue-grip]"));
    clearPressTimer();
    armingRow = row;
    armingPointerType = ev.pointerType || "mouse";
    pointerId = ev.pointerId;
    startX = ev.clientX;
    startY = ev.clientY;
    ptrX = ev.clientX;
    ptrY = ev.clientY;
    lastPtrY = ev.clientY;

    window.addEventListener("pointermove", onWindowPointerMove, true);
    window.addEventListener("pointerup", onWindowPointerUp, true);
    window.addEventListener("pointercancel", onWindowPointerCancel, true);
    window.addEventListener("keydown", onWindowKeyDown, true);
    window.addEventListener("blur", onWindowBlur);

    // 点住悬停 6 点握把：0ms 立即起拖
    if (fromGrip) {
      ev.preventDefault();
      beginLift(row);
      return;
    }

    row.classList.add("is-press-arming");
    const holdDelay = armingPointerType === "mouse" ? MOUSE_HOLD_LIFT_MS : TOUCH_LONG_PRESS_MS;
    pressTimer = window.setTimeout(() => {
      pressTimer = null;
      beginLift(row);
    }, holdDelay);
  });

  // 防止长按松手后冒泡误触单行点击切歌
  list.addEventListener(
    "click",
    (ev) => {
      if (active || settling || performance.now() < suppressClickUntil) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
      }
    },
    true,
  );

  // 正在长按蓄力时若用户开始滚轮滚动，立刻放行滚轮不抢手势
  list.addEventListener(
    "wheel",
    () => {
      if (!active && armingRow) {
        clearPressTimer();
        cleanupGlobalListeners();
        pointerId = -1;
      }
    },
    { passive: true },
  );

  return {
    get isActive() {
      return active || settling;
    },
    cancel: () => finishDrag(true),
  };
}
