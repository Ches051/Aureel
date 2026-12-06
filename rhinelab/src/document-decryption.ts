import type { DecryptionFrame } from "./decryption";

type Cover = { window: HTMLElement; ink: HTMLElement; order: number };

/** Decorative redaction, driven by the physical archive's reveal cue. */
export class DocumentDecryption {
  private root: HTMLElement | null = null;
  private covers: Cover[] = [];
  private started: number | null = null;
  private resetAt = 0;
  private waitUntil = 0;
  private progress = 0;

  reset(root: HTMLElement, clear: boolean) {
    this.remove();
    this.root = root;
    this.started = null;
    const nowSec = performance.now() / 1000;
    this.resetAt = nowSec;
    // 每次进特写都重新盖一次：等一小会儿让面板开始淡入，再统一揭字
    this.waitUntil = clear ? 0 : nowSec + 0.18;
    this.progress = clear ? 1 : 0;
    this.refresh();
  }

  forceClear() {
    this.started = null;
    this.progress = 1;
    this.remove();
  }

  refresh() {
    this.remove();
    if (!this.root || this.progress === 1) return;
    // Measure text fragments, including wrapped lines, without splitting or
    // replacing the actual text. Stage scaling cancels out in local coordinates.
    const targets = this.root.querySelectorAll<HTMLElement>(
      "h2, .detail-title-cn, .metadata dd, .tab-panel p, .research-notes li, .log-row",
    );
    targets.forEach((target) => {
      target.classList.add("document-redacted");
      const bounds = target.getBoundingClientRect();
      const scale = bounds.width / target.offsetWidth;
      if (!scale || !Number.isFinite(scale)) return;
      const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
      const lines: { x: number; y: number; right: number; bottom: number }[] = [];
      let node: Node | null;
      while ((node = walker.nextNode())) {
        if (!node.textContent?.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) {
          if (!rect.width || !rect.height) continue;
          const x = (rect.left - bounds.left) / scale;
          const y = (rect.top - bounds.top) / scale;
          const right = (rect.right - bounds.left) / scale;
          const bottom = (rect.bottom - bounds.top) / scale;
          const line = lines.find((entry) => Math.abs(entry.y - y) < 6);
          if (line) {
            line.x = Math.min(line.x, x);
            line.y = Math.min(line.y, y);
            line.right = Math.max(line.right, right);
            line.bottom = Math.max(line.bottom, bottom);
          } else lines.push({ x, y, right, bottom });
        }
      }
      for (const line of lines) {
        const window = document.createElement("span");
        window.className = "document-redaction-window";
        window.setAttribute("aria-hidden", "true");
        const left = Math.max(0, line.x - 1);
        const right = Math.min(target.clientWidth, line.right + 1);
        window.style.cssText = `left:${left}px;top:${line.y - 1}px;width:${right - left}px;height:${line.bottom - line.y + 2}px`;
        const ink = document.createElement("span");
        ink.className = "document-redaction-ink";
        window.append(ink);
        target.append(window);
        this.covers.push({ window, ink, order: this.covers.length });
      }
    });
    this.paint();
  }

  update(now: number, _frame: DecryptionFrame, reduced: boolean) {
    if (!this.root || this.progress === 1) return;
    if (reduced || (this.resetAt > 0 && now - this.resetAt > 2.2)) {
      this.progress = 1;
    } else {
      // 每次进特写都完整播一遍：等面板露出来（至少 35% 不透明）再开始揭字；超 1.25s 强行起步防止卡黑
      if (this.started === null) {
        const waitedTooLong = this.resetAt > 0 && now - this.resetAt > 1.25;
        if (!waitedTooLong) {
          if (now < this.waitUntil) {
            this.paint();
            return;
          }
          const opacity = Number.parseFloat(getComputedStyle(this.root).opacity);
          if (!Number.isFinite(opacity) || opacity < 0.35) {
            this.paint();
            return;
          }
        }
        this.started = now;
      }
      this.progress = Math.min(1, Math.max(0, (now - this.started) / 0.6));
    }
    if (this.progress === 1) this.remove();
    else if (this.started !== null) this.paint();
  }

  private paint() {
    const count = Math.max(1, this.covers.length - 1);
    for (const cover of this.covers) {
      const delay = (cover.order / count) * 0.12;
      const t = Math.min(1, Math.max(0, (this.progress - delay) / 0.78));
      // Brief acceleration, decisive departure, long deceleration; no bounce.
      const eased = t < 0.2
        ? 0.4 * (t / 0.2) ** 2
        : 1 - 0.6 * ((1 - t) / 0.8) ** (16 / 3);
      if (t >= 0.995) {
        cover.window.style.visibility = "hidden";
      } else {
        cover.window.style.visibility = "";
        cover.ink.style.transform = `translateX(${eased * 103}%)`;
      }
    }
  }

  private remove() {
    for (const cover of this.covers) cover.window.remove();
    this.covers = [];
  }
}
