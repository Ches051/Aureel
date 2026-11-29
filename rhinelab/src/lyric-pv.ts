// 歌词 PV 层（Walnut Archive）
// 数据契约：Line { startTime, endTime, fullText, words: [{ text, startTime, endTime }] }
// 画面由外部时钟驱动：render(t) 无状态，seek/暂停都不会漂。
//
// 机位与版式的做法来自 folia 的实测结论（非搬运外观）：
//  · 焦点 = 逐字线性插值 → 只走 trackingFactor(0.5) → 再乘 cameraIntensity（两层衰减）
//  · pivot 挂在焦点上，缩放/旋转围绕它，而不是画布中心
//  · 位移用归一化量（frameX * W * cameraIntensity）
//  · 念完之后加确定性呼吸，画面永不静止
//  · 版式：先算尺寸再算间距（columnStep = maxW + stackGap），结构上不重叠；
//          放不下就按 7 档整体缩放 [1,.92,.84,.76,.68,.6,.52]，安全区 0.48W×0.46H

const SANS = '"Microsoft YaHei", "Noto Sans SC", sans-serif';

export interface PvWord { text: string; startTime: number; endTime: number }
export interface PvLine { startTime: number; endTime: number; fullText: string; words: PvWord[] }

export interface PvOptions {
  width?: number;
  height?: number;
  cameraIntensity?: number;   // 0..1，整体镜头强度（folia 的 tuning.cameraIntensity）
  trackingFactor?: number;    // 焦点跟到几分之几（folia 默认 0.5）
  accent?: string;
  ink?: string;
  lead?: number;              // 入场提前量（秒）
}

interface Chunk {
  text: string;
  chars: string[];
  adv: number[];
  track: number;
  w: number;
  h: number;
  size: number;
  dir: 'h' | 'v';      // 竖排 / 横排（folia 的 layoutDirection）
  rot90: boolean;      // 非中文的“竖着放”：整块旋转 90°（folia 对非 CJK 的处理）
  step: number;        // 竖排时的字距
  cx: number;
  cy: number;
  rot: number;
  at: number;
  end: number;
  accent: boolean;
}

interface Shot {
  line: PvLine;
  idx: number;
  chunks: Chunk[];
  scale: number;
  hero: { x: number; y: number };
  zoom: number;            // 编译期每镜头基准视距（sonnetProgram.ts:174-186）
  kind: 'tableau' | 'ribbon' | 'column';
  /** 相机跟踪用的字形：时间序、只保留语义块（不含装饰） */
  track: { baseX: number; baseY: number; startTime: number }[];
  revealDone: number;   // 最后一个字入场完成的时间
  seed: number;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (x: number) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);

const hash = (s: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
};
const rand = (seed: number) => {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const SAFE = { x0: 0.26, x1: 0.74, y0: 0.27, y1: 0.73 };  // 0.48W × 0.46H
const LADDER = [1, 0.92, 0.84, 0.76, 0.68, 0.6, 0.52];
const SIZE = { hero: 118, support: 64, accent: 84 };
const STACK_GAP = 34;

export const createLyricPv = (
  canvas: HTMLCanvasElement,
  lines: PvLine[],
  opts: PvOptions = {},
) => {
  const W = opts.width ?? 1280;
  const H = opts.height ?? 720;
  const ci = opts.cameraIntensity ?? 1;   // folia 的默认 cameraIntensity = 1（types.ts:566）
  const tf = opts.trackingFactor ?? 0.5;
  const ACCENT = opts.accent ?? '#f3c088';
  const INK = opts.ink ?? '#f7efe2';
  const LEAD = opts.lead ?? 0.16;

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);

  const mctx = document.createElement('canvas').getContext('2d')!;
  const measure = (t: string, f: string) => { mctx.font = f; return mctx.measureText(t).width; };

  const textBox = (text: string, size: number, dir: 'h' | 'v') => {
    const chars = Array.from(text);
    const adv = chars.map(ch => measure(ch, `800 ${size}px ${SANS}`));
    const track = size * 0.04;
    if (dir === 'v') {
      // 竖排：粗体中文用 1.02 字距（0.9 会咬字，前面实测过）
      const step = size * 1.02;
      return { chars, adv, track, w: size * 1.16, h: step * chars.length, step };
    }
    const w = adv.reduce((a, b) => a + b, 0) + track * Math.max(0, chars.length - 1);
    return { chars, adv, track, w, h: size * 1.18, step: 0 };
  };

  // ---------- 编译：行 → chunk + 位置（结构上不重叠） ----------
  const compile = (line: PvLine, idx: number): Shot => {
    const rndSplit = rand(hash(`${line.fullText}:${idx}`));
    const groups: PvWord[][] = [];
    let i = 0;
    while (i < line.words.length) {
      const left = line.words.length - i;
      const n = left <= 3 ? left : (rndSplit() < 0.5 ? 2 : 3);
      groups.push(line.words.slice(i, i + n));
      i += n;
    }

    const sx0 = W * SAFE.x0, sx1 = W * SAFE.x1;
    const sy0 = H * SAFE.y0, sy1 = H * SAFE.y1;
    const seed = hash(`L${idx}:${line.fullText}`);
    // 基准视距：普通镜头 1.22 + [0,0.26]（sonnetProgram.ts:174-186）
    const zoom = 1.22 + rand(seed ^ 0x9e3779b9)() * 0.26;
    const kZoom = 1 / zoom;   // 摆放区按 zoom 反缩，避免推近后字被切在画面外

    // 每个镜头抽一种布局（同 seed 同结果），像 folia 那样按镜头换版式
    const kindRand = rand(seed ^ 0x5bf03635)();
    const layoutKind: 'tableau' | 'ribbon' | 'column' =
      kindRand < 0.42 ? 'tableau' : kindRand < 0.78 ? 'ribbon' : 'column';

    // 每一档整体缩放都重新走一遍「框体散点摆放 + 矩形分离」的布局
    // 散点 + rectSeparation 是 folia 里 fragment collage 的做法（sonnetShotFlowLayouts.ts:371-410）
    for (const scale of LADDER) {
      const rnd = rand(seed);
      const boxes = groups.map((part, g) => {
        const role = g === 0 ? 'hero' : g === groups.length - 1 ? 'accent' : 'support';
        // ribbon / column 里 support 更小，才能在一行/一侧放得下（hero > support 的层级不变）
        const supportMul = layoutKind === 'tableau' ? 1 : 0.78;
        const size = (role === 'hero' ? SIZE.hero : role === 'accent' ? SIZE.accent : SIZE.support) * supportMul * scale;
        const text = part.map(w => w.text).join('');
        const isCjk = /[\u4e00-\u9fff\u3040-\u30ff]/.test(text);
        // 只有 tableau 走竖排；ribbon / column 全部水平（folia 的 ribbon 也是整条水平）
        const dir: 'h' | 'v' = layoutKind === 'tableau' && isCjk && rnd() < 0.65 ? 'v' : 'h';
        // hero 永远不旋转；旋转块只给 tableau 的 support（sonnetShotFlowLayouts.ts:390-398）
        const rot90 = layoutKind === 'tableau' && role !== 'hero' && dir === 'h' && !isCjk && rnd() < 0.4;
        const box = textBox(text, size, dir);
        return { text, size, box, dir, rot90, role, part, at: part[0].startTime, end: part[part.length - 1].endTime };
      });

      // quiet-tableau 的真实规则（sonnetShotFlowLayouts.ts:85-126，逐行照做，坐标以画面中心为 0）
      const safeHalfW = W * 0.48 * kZoom;   // 推近后可见范围变小，摆放区要按 1/zoom 收
      const safeHalfH = H * 0.46 * kZoom;
      const dims = boxes.map(b => (b.rot90 ? [b.box.h, b.box.w] : [b.box.w, b.box.h]) as [number, number]);
      const xs: number[] = [];
      const ys: number[] = [];
      const flowGap = Math.max(16, Math.min(40, boxes[0].size * 0.35));
      const stackGap = Math.max(24, flowGap * 1.35);

      if (layoutKind === 'ribbon') {
        // 一条横线：hero 在中间，其余词向右依次铺开（读序从左到右）
        xs.push(0); ys.push(0);
        let curX = 0 + dims[0][0] / 2 + flowGap;
        for (let g = 1; g < boxes.length; g += 1) {
          xs.push(curX + dims[g][0] / 2);
          ys.push(0);
          curX += dims[g][0] + flowGap;
        }
      } else if (layoutKind === 'column') {
        // 编辑栏：hero 占左侧大字，其余词缩成小字在右侧成栏
        xs.push(-W * 0.16); ys.push(0);
        let curY = -safeHalfH;
        for (let g = 1; g < boxes.length; g += 1) {
          const x = -W * 0.16 + dims[0][0] / 2 + flowGap * 2.2;
          if (curY + dims[g][1] > safeHalfH) break;
          xs.push(x); ys.push(curY + dims[g][1] / 2);
          curY += dims[g][1] + stackGap * 0.6;
        }
      } else {
        // quiet-tableau（sonnetShotFlowLayouts.ts:85-126）：hero y=-0.1H，后来的词向下堆，满了向左开列
        const heroY0 = -H * 0.1;
        const columnStep = Math.max(...dims.map(d => d[0])) + stackGap;
        xs.push(0); ys.push(heroY0);
        let column = 0;
        let currentY = heroY0 + dims[0][1] / 2 + stackGap;
        for (let g = 1; g < boxes.length; g += 1) {
          if (currentY + dims[g][1] > safeHalfH) {
            column += 1;
            currentY = -safeHalfH;
          }
          xs.push(-column * columnStep);
          ys.push(currentY + dims[g][1] / 2);
          currentY += dims[g][1] + stackGap;
        }
      }

      // 出安全区就整体缩（placeWithGlobalFit 的判定）
      let ok = xs.length === boxes.length;
      for (let g = 0; g < xs.length; g += 1) {
        const [bw2, bh2] = dims[g];
        if (Math.abs(xs[g]) + bw2 / 2 > safeHalfW + 0.5) ok = false;
        if (Math.abs(ys[g]) + bh2 / 2 > safeHalfH + 0.5) ok = false;
      }
      if (!ok) continue;

      // 入场方向：ribbon 从左右进、column 从右进、tableau 从上下进（folia 的 enterX/enterY）
      const chunks: Chunk[] = boxes.map((b, g) => ({
        ...b.box, text: b.text, size: b.size, dir: b.dir, rot90: b.rot90,
        cx: W / 2 + xs[g], cy: H / 2 + ys[g], rot: (rnd() - 0.5) * 0.05,
        at: b.at, end: b.end, accent: b.role === 'accent',
        enterX: layoutKind === 'ribbon' ? 24 : layoutKind === 'column' ? 26 : 0,
        enterY: layoutKind === 'tableau' ? (g === 0 ? 20 : -20) : 0,
      }));

      const hero = chunks[0];
      return {
        line, idx, chunks, scale,
        hero: { x: hero.cx, y: hero.cy },
        zoom,
        kind: layoutKind,
        track: chunks.map(c => ({ baseX: c.cx, baseY: c.cy, startTime: c.at })),
        revealDone: Math.max(...chunks.map(c => c.end)),
        seed,
      };
    }
    // 兜底：最小档单列
    const scale = LADDER[LADDER.length - 1];
    const chunks: Chunk[] = groups.map((part, g) => {
      const role = g === 0 ? 'hero' : g === groups.length - 1 ? 'accent' : 'support';
      const size = SIZE[role] * scale;
      const text = part.map(w => w.text).join('');
      const box = textBox(text, size, 'h');
      const rowStep = Math.max(40, box.h + 20);
      const cx = (sx0 + sx1) / 2;
      const cy = (sy0 + sy1) / 2 + (g - (groups.length - 1) / 2) * rowStep;
      return { ...box, text, size, dir: 'h' as const, rot90: false, cx, cy, rot: 0, at: part[0].startTime, end: part[part.length - 1].endTime, accent: role === 'accent' };
    });
    return {
      line, idx, chunks, scale,
      hero: { x: chunks[0].cx, y: chunks[0].cy },
      zoom,
      kind: layoutKind,
      track: chunks.map(c => ({ baseX: c.cx, baseY: c.cy, startTime: c.at })),
      revealDone: Math.max(...chunks.map(c => c.end)),
      seed,
    };
  };

  const shots = lines.map(compile);

  // ---------- 焦点（逐字线性 + 只走一半） ----------
  const focusAt = (shot: Shot, time: number, factor = tf) => {
    const gs = shot.track;
    if (!gs.length) return { x: 0, y: 0 };
    const cx = (gs[0].baseX + gs[gs.length - 1].baseX) / 2;
    const cy = (gs[0].baseY + gs[gs.length - 1].baseY) / 2;
    const half = (x: number, y: number) => ({ x: cx + (x - cx) * factor, y: cy + (y - cy) * factor });
    if (time <= gs[0].startTime) return half(gs[0].baseX, gs[0].baseY);
    if (time >= gs[gs.length - 1].startTime) return half(gs[gs.length - 1].baseX, gs[gs.length - 1].baseY);
    for (let i = 0; i < gs.length - 1; i += 1) {
      const a = gs[i], b = gs[i + 1];
      if (time < a.startTime || time > b.startTime) continue;
      const k = (time - a.startTime) / Math.max(0.001, b.startTime - a.startTime);
      return half(a.baseX + (b.baseX - a.baseX) * k, a.baseY + (b.baseY - a.baseY) * k);
    }
    return half(gs[0].baseX, gs[0].baseY);
  };

  const findShot = (t: number) => {
    for (let i = 0; i < shots.length; i += 1) {
      if (t >= shots[i].line.startTime && t < shots[i].line.endTime) return i;
    }
    return -1;
  };

  // ---------- 画 ----------
  const bg = () => {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#14110e');
    g.addColorStop(1, '#0c0a08');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    const r = ctx.createRadialGradient(W * 0.74, H * 0.22, 0, W * 0.74, H * 0.22, H);
    r.addColorStop(0, 'rgba(126,80,36,.40)');
    r.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = r;
    ctx.fillRect(0, 0, W, H);
  };

  const grid = (t: number) => {
    ctx.save();
    ctx.strokeStyle = 'rgba(216,207,192,.05)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += 80) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y <= H; y += 80) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    ctx.restore();
  };

  const drawChunk = (c: Chunk, t: number, alpha: number) => {
    if (alpha <= 0.01) return;
    const span = Math.max(0.28, c.end - c.at);
    ctx.save();
    ctx.translate(c.cx, c.cy);
    ctx.rotate(c.rot + (c.rot90 ? Math.PI / 2 : 0));
    ctx.font = `800 ${c.size}px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (c.dir === 'v') {
      // 竖排：逐字向下，标点缩到右上
      const top = -(c.step * c.chars.length) / 2;
      c.chars.forEach((ch, i) => {
        const at = c.at + (span * i) / Math.max(1, c.chars.length);
        const k = ease(clamp((t - at + LEAD * 2.2) / (LEAD * 2.2), 0, 1));
        if (k <= 0.002) return;
        const isPunct = /[，。、；：！？]/.test(ch);
        ctx.globalAlpha = k * alpha;
        ctx.fillStyle = c.accent ? ACCENT : INK;
        ctx.shadowColor = 'rgba(243,192,136,.30)';
        ctx.shadowBlur = c.size * 0.16;
        ctx.fillText(ch, isPunct ? c.size * 0.3 : 0, top + c.step * i + c.step / 2 + (1 - k) * 10);
        ctx.shadowBlur = 0;
      });
      ctx.restore();
      return;
    }

    let cx = -c.w / 2;
    c.chars.forEach((ch, i) => {
      const at = c.at + (span * i) / Math.max(1, c.chars.length);
      const k = ease(clamp((t - at + LEAD * 2.2) / (LEAD * 2.2), 0, 1));
      const gx = cx + c.adv[i] / 2;
      cx += c.adv[i] + c.track;
      if (k <= 0.002) return;
      ctx.globalAlpha = k * alpha;
      ctx.fillStyle = c.accent ? ACCENT : INK;
      ctx.shadowColor = 'rgba(243,192,136,.30)';
      ctx.shadowBlur = c.size * 0.16;
      ctx.fillText(ch, gx, (1 - k) * 10);
      ctx.shadowBlur = 0;
    });
    ctx.restore();
  };

  const vignette = () => {
    const v = ctx.createRadialGradient(W * 0.55, H * 0.45, H * 0.24, W * 0.55, H * 0.45, H * 1.1);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,.58)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, W, H);
  };

  const grain = (t: number) => {
    const r = rand(Math.floor(t * 24) + 991);
    ctx.save();
    for (let i = 0; i < 7000; i += 1) {
      const a = r() * 0.13;
      ctx.fillStyle = r() > 0.5 ? `rgba(255,255,255,${a * 0.4})` : `rgba(0,0,0,${a})`;
      ctx.fillRect(r() * W, r() * H, 1, 1);
    }
    ctx.restore();
  };

  // ---------- 一帧 ----------
  const render = (t: number) => {
    bg();
    const i = findShot(t);
    if (i < 0) { grid(t); grain(t); vignette(); return; }
    const shot = shots[i];
    const dur = Math.max(0.8, shot.line.endTime - shot.line.startTime);
    const progress = clamp((t - shot.line.startTime) / dur, 0, 1);
    const r = rand(shot.seed);

    // ① 机位：folia 是「单调缓动路径」，不是正弦振荡
    //    sonnetMotion.ts:180-244（resolveShotPathProgress + resolveShotMotionFrame）
    const easeOutExpo = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(x, 0, 1)));
    const pathProgress = (p: number) => {
      if (p < 0.18) return easeOutExpo(p / 0.18) * 0.22;
      if (p < 0.78) return 0.22 + ((p - 0.18) / 0.6) * 0.56;
      const settle = (p - 0.78) / 0.22;
      return 0.78 + (1 - (1 - settle) * (1 - settle)) * 0.22;
    };
    const eased = pathProgress(progress);
    const MF: Record<string, { x0: number; x1: number; y0: number; y1: number; s0: number; s1: number; r0: number; r1: number }> = {
      tableau: { x0: -0.022, x1: 0.018, y0: 0.014, y1: -0.011, s0: 1, s1: 1.028, r0: -0.002, r1: 0.001 },
      ribbon: { x0: -0.16, x1: 0.12, y0: 0.05, y1: -0.035, s0: 0.98, s1: 1.05, r0: 0.008, r1: -0.006 },
      column: { x0: -0.055, x1: 0.040, y0: 0.025, y1: -0.015, s0: 0.98, s1: 1.05, r0: -0.006, r1: 0.004 },
    };
    const mf = MF[shot.kind];
    const phase = rand(shot.seed ^ 0x51ed)() * Math.PI * 2;   // 呼吸相位（每镜头固定）
    let frameX = mf.x0 + eased * (mf.x1 - mf.x0);
    let frameY = mf.y0 + eased * (mf.y1 - mf.y0);
    let frameScale = mf.s0 + eased * (mf.s1 - mf.s0);
    let frameRot = mf.r0 + eased * (mf.r1 - mf.r0);
    // type-impact 的冲击开场（:209）：前 18% 额外从 1.22 落回 1
    if (shot.kind === 'tableau') {
      frameScale += (1 - easeOutExpo(Math.min(progress / 0.18, 1))) * 0.22;
    }

    // ③ 三条耦合（用户定的政策，folia 没有：它的路径是死的）
    //   a. 镜头方向跟着这一行文字的实际走向（从右往左排就反号）
    //   a. 镜头方向跟着这一行文字的实际走向；而且**反向作用于内容**：
    //      要让右侧的新词进入画面，内容必须向左移（否则新词永远顶在画面右边缘被切）
    const firstC = shot.chunks[0];
    const lastC = shot.chunks[shot.chunks.length - 1];
    const dirSign = Math.sign((lastC?.cx ?? 0) - (firstC?.cx ?? 0)) || 1;
    frameX = -frameX * dirSign;
    //   b. 字号被 ladder 缩小时，镜头补偿拉近（scale 1.0 → 无补偿，0.52 → 约 1.9 倍）
    const scaleComp = clamp(1 / shot.scale, 1, 1.9);
    //   c. 文字整体有旋转时，镜头跟着转一部分（rot90 是排版旋转，不算）
    const rots = shot.chunks.filter(c => !c.rot90).map(c => c.rot);
    const rotFollow = rots.length ? rots.reduce((a, b) => a + b, 0) / rots.length : 0;
    frameRot += rotFollow * 0.6;

    const breathWeight = clamp((t - shot.revealDone) / 1.2, 0, 1);
    if (breathWeight > 0) {
      const tau = t * Math.PI * 2;   // 秒 → 周期单位
      frameX += Math.sin(tau * 0.07 + phase) * 0.006 * breathWeight;
      frameY += Math.sin(tau * 0.11 + phase * 1.3) * 0.006 * breathWeight;
      frameScale += Math.sin(tau * 0.09 + phase * 1.3) * 0.002 * breathWeight;
      frameRot += Math.sin(tau * 0.05 + phase) * 0.0015 * breathWeight;
    }

    // ③ 焦点 → pivot（两层衰减，pivot 用内容绝对坐标）
    // 焦点：**时间平滑**的词块落点（对应 folia 的 resolveSonnetSmoothedCameraFocus）
    // 做法：在 t 之前取 4 个采样点，越近权重越大 → 换词时是滑过去，不是瞬移；且无状态、seek 安全。
    const pivotAtTime = (tt: number) => {
      const c = shot.chunks.filter(k => k.at <= tt).pop() ?? shot.chunks[0];
      return { x: c.cx, y: c.cy };
    };
    const NS = 4;
    const span = 0.30;
    let pxs = 0, pys = 0, wsum = 0;
    for (let i = 0; i < NS; i += 1) {
      const w = 1 - i / NS;
      const p = pivotAtTime(t - span * (i / (NS - 1)));
      pxs += p.x * w;
      pys += p.y * w;
      wsum += w;
    }
    const follow = 0.6;
    const pivotX = pxs / wsum;
    const pivotY = pys / wsum;
    const shiftX = (W / 2 - pivotX) * follow;
    const shiftY = (H / 2 - pivotY) * follow;

    // ④ 死跟：把「当前字」搬到画面中心，再围绕它缩放/旋转
    ctx.save();
    ctx.translate(shiftX + frameX * W * 0.1, shiftY + frameY * H * 0.1);
    ctx.translate(pivotX, pivotY);
    ctx.rotate(frameRot * ci);
    // 最终倍率要夹住：zoom(1.22-1.48) × frameScale(1-1.22) × scaleComp(1-1.9) 会叠加到 3 倍以上，
    // 那样任何摆放都会被裁，所以上限卡在 1.8（对应 1280 画布约 710px 可见宽）
    const s = clamp(shot.zoom * (1 + (frameScale - 1) * ci) * scaleComp, 1.0, 1.8);
    ctx.scale(s, s);
    ctx.translate(-pivotX, -pivotY);

    // ?trace：把镜头用到的量画在角落（不用控制台，截图就能看）
    if (new URLSearchParams(location.search).has('trace')) {
      ctx.save();
      ctx.font = '400 12px monospace';
      ctx.fillStyle = 'rgba(243,192,136,.85)';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      const lines = [
        `t=${t.toFixed(2)}  line=${shot.idx + 1}  fit=${(shot.scale * 100).toFixed(0)}%`,
        `zoom=${shot.zoom.toFixed(3)}  frameScale=${frameScale.toFixed(3)}  s=${s.toFixed(3)}`,
        `hero=(${shot.hero.x.toFixed(0)},${shot.hero.y.toFixed(0)})  focus=(${(W / 2 + 0).toFixed(0)}..)  pivot=(${pivotX.toFixed(0)},${pivotY.toFixed(0)})`,
        `frameXY=(${frameX.toFixed(3)},${frameY.toFixed(3)})  breath=${breathWeight.toFixed(2)}`,
        `dy_hero=${(shot.hero.y - pivotY).toFixed(0)}px  → hero 上移≈${((shot.hero.y - pivotY) * (s - 1)).toFixed(0)}px`,
      ];
      lines.forEach((ln, i) => ctx.fillText(ln, 16, 16 + i * 16));
      ctx.restore();
    }

    grid(t);
    const fadeOut = 1 - clamp((t - (shot.line.endTime - 0.18)) / 0.18, 0, 1);
    shot.chunks.forEach(c => drawChunk(c, t, fadeOut));
    ctx.restore();

    grain(t);
    vignette();
  };

  return {
    render,
    setLines(next: PvLine[]) { /* 预留：换歌时重编译 */ },
    stats() {
      return {
        lines: shots.length,
        chunks: shots.reduce((a, s) => a + s.chunks.length, 0),
        fits: [...new Set(shots.map(s => s.scale))].sort((a, b) => b - a),
        cameraIntensity: ci,
        trackingFactor: tf,
      };
    },
    shots,
  };
};
