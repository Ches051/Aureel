// Pixi 骨架 v1 —— 按 folia 的层序搭壳（外框 / 巨字 / 墨烟 / 固定几何 / 背景装饰）
// 参数名与变体名照抄 folia（sonnetFixedGeoVariants.ts、sonnetBackgroundDecor.ts、types.ts 的 DEFAULT_SONNET_TUNING）
// 这一版只验证「层序 + 构图」，文字层与后期还没接。

import { Application, Container, Graphics, Sprite, Text } from 'pixi.js';

const W = 1280;
const H = 720;
const SANS = '"Microsoft YaHei", "Noto Sans SC", sans-serif';
const mctx = document.createElement('canvas').getContext('2d')!;
const measureChar = (ch: string, size = 82) => { mctx.font = `800 ${size}px ${SANS}`; return mctx.measureText(ch).width; };
const easeOutExpo = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * Math.max(0, x)));
const SPAN_PER_CHAR = 0.12;   // 每个字的“唱出”时长（yrc 词级时间均分到字）

// tuning 真值（src/types.ts:565 DEFAULT_SONNET_TUNING）
const TUNING = {
  cameraIntensity: 1,
  mgDensity: 1,
  showGuide: true,
  showBackgroundMg: true,
  showFixedGeo: true,
  showGiantDecorativeText: true,
  showBackgroundDecor: true,
  outerFrameMode: 'full',
  postProcessVignette: 0.85,
};

const FIXED_GEO_VARIANTS = [
  'classic-blocks', 'twin-pillars', 'disc-ring', 'diamond-pair',
  'stripe-stack', 'corner-els', 'twin-wedges', 'cross-ring',
] as const;

const hash = (s: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
};

export const mountSonnetSkeleton = async (canvas: HTMLCanvasElement, seedText = 'walnut') => {
  const app = new Application();
  await app.init({ canvas, width: W, height: H, background: '#0f0d0b', antialias: true, resolution: 1 });
  const seed = hash(seedText);
  const variantIndex = seed % FIXED_GEO_VARIANTS.length;
  const geoVariant = FIXED_GEO_VARIANTS[variantIndex];

  const primary = 0xf3c088;
  const secondary = 0x8a6a44;

  const world = new Container();
  app.stage.addChild(world);

  // ---------- 1 外框（outerFrameMode: 'full'） ----------
  if (TUNING.outerFrameMode === 'full') {
    const f = new Graphics();
    f.rect(24, 24, W - 48, H - 48).stroke({ width: 1, color: primary, alpha: 0.18 });
    f.rect(40, 40, W - 80, H - 80).stroke({ width: 1, color: primary, alpha: 0.07 });
    world.addChild(f);
  }

  // ---------- 2 背景巨字（showGiantDecorativeText） ----------
  if (TUNING.showGiantDecorativeText) {
    const giant = new Text({ text: 'WALNUT ARCHIVE', style: { fontFamily: SANS, fontSize: 190, fontWeight: '800', fill: 0xd8cfc0 } });
    giant.alpha = 0.045;
    giant.rotation = -0.02;
    giant.position.set(-160, 60);
    world.addChild(giant);
  }

  // ---------- 3 背景墨烟（showBackgroundMg）—— 不用 filter，改用多层透明圆近似模糊 ----------
  const smoke = new Container();
  if (TUNING.showBackgroundMg) {
    const rnd = (() => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();
    for (let i = 0; i < 6; i += 1) {
      const g = new Graphics();
      const r = 180 + rnd() * 260;
      const cx = W * (0.1 + rnd() * 0.8);
      const cy = H * (0.1 + rnd() * 0.8);
      for (let k = 6; k >= 1; k -= 1) {
        g.circle(cx, cy, r * (0.55 + k * 0.09)).fill({ color: 0xc6cec6, alpha: 0.012 });
      }
      smoke.addChild(g);
    }
    world.addChild(smoke);
  }

  // ---------- 4 固定几何（buildSonnetFixedGeo 的简化版，按真变体名分支） ----------
  const geo = new Container();
  if (TUNING.showFixedGeo) {
    const R = 210;
    const g = new Graphics();
    const line = { width: 1, color: primary, alpha: 0.22 };
    switch (geoVariant) {
      case 'disc-ring': {
        g.circle(0, 0, R).stroke(line);
        g.circle(0, 0, R * 0.62).stroke({ ...line, alpha: 0.12 });
        for (let i = 0; i < 12; i += 1) {
          const a = (i * Math.PI) / 6;
          g.moveTo(Math.cos(a) * R, Math.sin(a) * R).lineTo(Math.cos(a) * (R + 9), Math.sin(a) * (R + 9));
        }
        break;
      }
      case 'stripe-stack': {
        for (let i = 0; i < 7; i += 1) g.rect(-R + i * 26, -R, 2, R * 2).fill({ color: secondary, alpha: 0.16 });
        break;
      }
      case 'classic-blocks': {
        g.rect(-R, -R * 0.7, 120, 120).stroke(line);
        g.rect(R - 60, R * 0.4, 90, 90).stroke({ ...line, alpha: 0.14 });
        break;
      }
      case 'twin-pillars': {
        g.rect(-R * 0.8, -R, 2, R * 2).stroke(line);
        g.rect(R * 0.8, -R, 2, R * 2).stroke(line);
        break;
      }
      default: {
        g.circle(0, 0, R * 0.8).stroke(line);
        g.rect(-R, 0, R * 2, 1).stroke({ ...line, alpha: 0.1 });
      }
    }
    g.position.set(W * 0.5, H * 0.52);
    geo.addChild(g);
    world.addChild(geo);
  }

  // ---------- 5 背景装饰（buildSonnetBackgroundDecor 的简化版：图标点阵） ----------
  const decor = new Container();
  if (TUNING.showBackgroundDecor) {
    const rnd = (() => { let s = (seed ^ 0x9e37) >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();
    for (let i = 0; i < 14; i += 1) {
      const d = new Graphics();
      const size = 3 + Math.round(rnd() * 3);
      d.rect(0, 0, size, size).fill({ color: primary, alpha: 0.10 + rnd() * 0.12 });
      d.position.set(60 + rnd() * (W - 120), 60 + rnd() * (H - 120));
      decor.addChild(d);
    }
    world.addChild(decor);
  }

  // ---------- 暗角（postProcessVignette 0.85） ----------
  const vig = new Graphics();
  for (let i = 0; i < 26; i += 1) {
    const k = i / 26;
    vig.rect(0, 0, W, H).stroke({ width: 1, color: 0x000000, alpha: 0.02 * TUNING.postProcessVignette * (1 - k) * 26 });
  }
  const vigLayer = new Container();
  vigLayer.addChild(vig);
  app.stage.addChild(vigLayer);

  // ---------- 每帧：极缓推近 + 墨烟漂移（幅度都是 tuning 量级） ----------
  // ---------- 6 文字层（对应 sonnetTextViewBuilder：字形层 + 光晕层，逐字揭示） ----------
  interface LyricWord { text: string; startTime: number; endTime: number }
  interface LyricLine { startTime: number; endTime: number; fullText: string; words: LyricWord[] }

  const lyricLayer = new Container();
  world.addChild(lyricLayer);
  // 上一行：换行时先留着淡出（folia 的过渡是“下一行开始前退完”，不是硬切）
  const prevLayer = new Container();
  world.addChild(prevLayer);
  let prevStart: number | null = null;
  let prevHoldAt = 0;   // 旧行允许开始淡出的时刻（= 该行最后一个字唱完）
  const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
  const basePos = new Map<Container, { x: number; y: number; ex: number; ey: number; mk: Graphics }>();
  let lines: LyricLine[] = [];
  let currentIdx = -1;
  let built: { chars: { view: Container; at: number }[]; line: LyricLine }[] = [];

  const buildLine = (line: LyricLine) => {
    built = [];
    const text = line.fullText;
    const chars = Array.from(text);
    // 单一字号、左对齐单列（对应“能看的排版”先于花活）
    const size = 82;
    const left = W * 0.10;
    const top = H * 0.40;
    let x = left;
    let row = 0;
    let perChar = Math.max(0.06, (line.endTime - line.startTime) / Math.max(1, chars.length));
    const group: { view: Container; at: number }[] = [];
    chars.forEach((ch, i) => {
      const cw = measureChar(ch, size);
      // 折行：这个字自己也必须放得下（之前只判 x，字会顶出右边被切）
      if (x + cw > W * 0.87) { row += 1; x = left; }
      const at = line.startTime + i * perChar;

      // 步 1：每个字烘一次纹理（textureResolution 1.5× 超采样），之后只动 sprite 的 transform
      const tmp = new Text({ text: ch, style: { fontFamily: SANS, fontSize: size, fontWeight: '800', fill: 0xf7efe2 } });
      const tex = app.renderer.generateTexture({ target: tmp, resolution: 1.5, antialias: true });
      tmp.destroy();

      // 光晕：同一字形的 halo Text，用 style.dropShadow 烘焙（sonnetTextViewBuilder.ts:151-166），
      // blur = max(12, fontSize*0.18)，padding = max(20, blur*2.5)；不是运行时滤镜
      const holder = new Container();
      const haloBlur = Math.max(12, size * 0.18);
      const halo = new Text({
        text: ch,
        style: {
          fontFamily: SANS,
          fontSize: size,
          fontWeight: '800',
          fill: 0xf3c088,
          dropShadow: { color: 0xf3c088, blur: haloBlur, distance: 0, angle: 0, alpha: 0.9 },
          padding: Math.max(20, haloBlur * 2.5),
        },
      });
      halo.position.set(0, 0);
      halo.alpha = 0;
      holder.addChild(halo);
      const view = new Sprite(tex);
      holder.addChild(view);
      // 逐字遮罩：矩形从左向右涨（“字被唱出来”，不是整字亮起）
      const mk = new Graphics();
      mk.rect(0, 0, tex.width, tex.height).fill({ color: 0xffffff });
      mk.scale.set(0, 1);
      holder.addChild(mk);
      view.mask = mk;
      halo.mask = mk;   // 光晕也必须被同一个遮罩裁，否则会露出完整字形（多一个鬼影）
      const bx = x;
      const by = top + row * size * 1.28;
      holder.position.set(bx, by);
      holder.alpha = 0.22;                 // 未唱：暗丝
      lyricLayer.addChild(holder);
      // 入场方向（sonnetShotFlowLayouts.ts:107-125 的 enterX/enterY）：
      // 后半行的字从右进、第一行从下进、其余行从上进
      const ex = bx > W * 0.5 ? 26 : 0;
      const ey = row === 0 ? 20 : -20;
      basePos.set(holder, { x: bx, y: by, ex, ey, mk });

      group.push({ view: holder, at });
      x += cw + size * 0.04;   // 步进用字形 advance，不用纹理宽
    });
    built.push({ chars: group, line });
  };

  const setLines = (next: LyricLine[]) => {
    lines = next;
    currentIdx = -1;
    lyricLayer.removeChildren();
    built = [];
  };

  const dbg = { t: 0, idx: -1, lit: 0, total: 0, prevAlpha: 1, haloMax: 0 };

  const render = (t: number) => {
    const p = Math.min(1, t / 30);
    const zoom = 1.02 + p * 0.06 * TUNING.cameraIntensity;
    world.scale.set(zoom);
    world.position.set((W / 2) * (1 - zoom), (H / 2) * (1 - zoom));
    smoke.children.forEach((child, i) => {
      child.position.x += Math.sin(t * 0.3 + i) * 0.12;
      child.position.y += Math.cos(t * 0.24 + i) * 0.10;
    });

    // 歌词：当前行重建，逐字揭示（已唱亮 / 正在唱琥珀 / 未唱暗）
    if (lines.length) {
      let idx = -1;
      for (let i = 0; i < lines.length; i += 1) {
        if (t >= lines[i].startTime && t < lines[i].endTime) { idx = i; break; }
      }
      if (idx !== currentIdx) {
        // 换行：把旧行的显示对象搬进 prevLayer 留着淡出，不立即销毁
        if (lyricLayer.children.length) {
          while (lyricLayer.children.length) prevLayer.addChild(lyricLayer.children[0]);
          prevStart = t;
          // 旧行最后一个字的出现时间 + 它唱完的时间（SPAN_PER_CHAR）+ 一点余辉
          const oldLine = currentIdx >= 0 ? lines[currentIdx] : null;
          const oldChars = oldLine ? Array.from(oldLine.fullText).length : 0;
          const oldPerChar = oldLine ? Math.max(0.06, (oldLine.endTime - oldLine.startTime) / Math.max(1, oldChars)) : 0.07;
          prevHoldAt = oldLine ? oldLine.startTime + (oldChars - 1) * oldPerChar + SPAN_PER_CHAR + 0.12 : t;
        }
        currentIdx = idx;
        built = [];
        if (idx >= 0) buildLine(lines[idx]);
      }
      // 旧行淡出：等这一行最后一个字唱完（lastAt + 灯管余辉）才开始退，避免“整行一闪”
      if (prevStart !== null) {
        const cur = idx >= 0 ? lines[idx] : null;
        const prevLine = idx >= 0 ? lines[idx - 1] : null;
        const d = cur && prevLine
          ? Math.min(0.24, Math.max(0.14, (cur.startTime - prevLine.startTime) * 0.18))
          : 0.2;
        const startFade = Math.max(prevStart, prevHoldAt);
        const k = (t - startFade) / d;
        if (k >= 1) {
          while (prevLayer.children.length) prevLayer.removeChild(prevLayer.children[0]).destroy({ children: true });
          prevStart = null;
          prevLayer.alpha = 1;
        } else {
          prevLayer.alpha = 1 - easeInOut(Math.min(1, Math.max(0, k)));
        }
      }
      let lit = 0;
      let haloMax = 0;
      built.forEach(({ chars }) => {
        chars.forEach(({ view, at }) => {
          const b = basePos.get(view);
          if (!b) return;
          if (t < at) {
            // 未唱：原位、暗丝
            view.alpha = 0.22;
            view.position.set(b.x, b.y);
            view.scale.set(1);
            return;
          }
          // 入场：从 y+26 落位、alpha 0→1、scale 0.94→1，easeOutExpo 0.34s
          const p = Math.min(1, (t - at) / 0.34);
          const k = easeOutExpo(p);
          const sung = Math.min(1, Math.max(0, (t - at) / SPAN_PER_CHAR));
          // 已唱驻留 0.82、正在唱 1.0、未唱 0.22 —— 避免“最后一个字落定时整行同时最亮”的闪
          const isCurrent = t >= at && t < at + SPAN_PER_CHAR * 1.3;
          view.alpha = isCurrent ? 1 : (sung >= 1 ? 0.82 : 0.22 + k * 0.6);
          view.position.set(b.x + (1 - k) * b.ex, b.y + (1 - k) * b.ey);
          const sc = 0.94 + k * 0.06;
          view.scale.set(sc);
          b.mk.scale.set(easeOutExpo(sung), 1);
          // 光晕跟着“唱出量”慢慢渗出（不是整字阶跃亮）
          const haloChild = view.children[0];
          if (haloChild) {
            haloChild.alpha = Math.pow(sung, 2.2) * 0.85;
            haloMax = Math.max(haloMax, haloChild.alpha);
          }
          if (sung >= 1) lit += 1;
        });
      });
      dbg.t = t; dbg.idx = idx; dbg.lit = lit; dbg.total = built[0]?.chars.length ?? 0;
      dbg.prevAlpha = prevLayer.alpha; dbg.haloMax = haloMax;
    }
  };

  return { render, setLines, geoVariant, tuning: TUNING, dbg };
};
