import zlib from "node:zlib";

// --- Pure-Node PNG + Multi-Size Windows ICO Renderer (4x4 SSAA Pure 2D Flat SDF, Zero External Deps) ---
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

export function encodePngRgba(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowOff = y * (width * 4 + 1);
    raw[rowOff] = 0;
    rgba.copy(raw, rowOff + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, pngChunk("IHDR", ihdr), pngChunk("IDAT", idat), pngChunk("IEND", Buffer.alloc(0))]);
}

function sdRoundRect(px, py, hw, hh, r) {
  const qx = Math.abs(px) - hw + r;
  const qy = Math.abs(py) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

/**
 * Aureel 纯 2D 扁平极简主符号 SDF（方案 A · 纯白流畅圆拱 A + 中心声源圆点）：
 * - 顶部大半径圆润穹拱平滑切入 22° 双侧斜腿，底足内侧采用精确相切圆角外展收脚，零棱角生硬感；
 * - 拱内光学视觉重心悬浮一枚饱满纯白圆点，呼应 Aureel（Aura + Reel）品牌声核；
 * - 100% 精确闭合解析距离场，与 favicon.svg 保持 1:1 几何同源，16px–512px 全尺寸锐利。
 */
const ARCH_ALPHA = (22 * Math.PI) / 180;
const COS_A = Math.cos(ARCH_ALPHA);
const SIN_A = Math.sin(ARCH_ALPHA);

function archGeometry(strokeBoost = 1.0) {
  const cy = -0.108;
  const baseStroke = 0.098 * strokeBoost;
  const rOut = 0.156 + (baseStroke - 0.098) * 0.45;
  const rIn = rOut - baseStroke;
  const yBase = 0.258;
  // 内侧底部相切圆弧半径（柔和外展收脚，底部留出利落水平底边衔接外侧尖角）
  const rHeel = Math.min(0.132, (baseStroke * 0.86) / (1 - SIN_A));
  const hy = yBase - rHeel;
  const hx = (rIn + rHeel + (hy - cy) * SIN_A) / COS_A;
  const dotY = 0.072;
  const dotR = 0.068 * Math.sqrt(strokeBoost);
  return { cy, rOut, rIn, yBase, rHeel, hx, hy, dotY, dotR };
}

function sampleMonogramSdf(u, v, scale = 1.0, strokeBoost = 1.0) {
  const ax = Math.abs(u / scale);
  const y = v / scale;
  const g = archGeometry(strokeBoost);

  // 沿右腿方向 (sin α, cos α) 的投影：s <= 0 为顶部圆拱区，s > 0 为斜腿区
  const dy = y - g.cy;
  const s = ax * SIN_A + dy * COS_A;
  const perp = ax * COS_A - dy * SIN_A;

  // 1) 外轮廓（圆拱 + 22° 斜线 + 水平底线）
  const dOuterWall = s <= 0 ? Math.hypot(ax, dy) - g.rOut : perp - g.rOut;
  const dBottom = y - g.yBase;
  const dOuter = Math.max(dOuterWall, dBottom);

  // 2) 内轮廓（同心小圆拱 + 内斜线）
  const dInnerHole = s <= 0 ? Math.hypot(ax, dy) - g.rIn : perp - g.rIn;
  let dArch = Math.max(dOuter, -dInnerHole);

  // 3) 内足外展流畅圆角（圆心 (hx, hy) 同时相切于内斜线与水平底线，精确切割内脚尖）
  const vx = ax - g.hx;
  const vy = y - g.hy;
  const inHeelCone = vx < 0 && vx * SIN_A + vy * COS_A > 0;
  if (inHeelCone) {
    const dHeel = Math.hypot(vx, vy) - g.rHeel;
    dArch = Math.max(dOuterWall, dHeel);
  }

  // 4) 中心声源圆点
  const dDot = Math.hypot(ax, y - g.dotY) - g.dotR;

  return Math.min(dArch, dDot) * scale;
}

/** 渲染 Aureel 主应用图标原始 RGBA 像素（纯 2D 扁平深墨超椭圆 #111824 + 纯白流畅音拱 A 与声核圆点），4×4 超采样 */
export function renderAureelIconRgba(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const ss = 4;
  const invSS = 1 / (ss * ss);
  const strokeBoost = size <= 20 ? 1.16 : size <= 32 ? 1.08 : size <= 48 ? 1.03 : 1.0;

  // 100% 纯平哑光深墨底色 (#111824) + 纯净亮白主符号 (#FFFFFF)，零 3D、零倒角、零多余外环
  const bgR = 17;
  const bgG = 24;
  const bgB = 36;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;

      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const u = (px + (sx + 0.5) / ss) / size - 0.5;
          const v = (py + (sy + 0.5) / ss) / size - 0.5;

          const dBg = sdRoundRect(u, v, 0.466, 0.466, 0.172);
          if (dBg > 0) continue;

          const dMono = sampleMonogramSdf(u, v, 1.0, strokeBoost);
          if (dMono < 0) {
            accR += 255;
            accG += 255;
            accB += 255;
          } else {
            accR += bgR;
            accG += bgG;
            accB += bgB;
          }
          accA += 1;
        }
      }

      const idx = (py * size + px) * 4;
      if (accA > 0) {
        rgba[idx] = Math.round(accR / accA);
        rgba[idx + 1] = Math.round(accG / accA);
        rgba[idx + 2] = Math.round(accB / accA);
        rgba[idx + 3] = Math.round(accA * invSS * 255);
      }
    }
  }
  return rgba;
}

/** 渲染 Aureel 主应用图标 PNG（4×4 超采样） */
export function renderAureelIconPng(size) {
  return encodePngRgba(size, size, renderAureelIconRgba(size));
}

/**
 * 编码微软标准 Windows 32-bit BGRA BMP DIB 图标帧（40 字节 BITMAPINFOHEADER + 自底向上 BGRA XOR 图 + 1-bit DWORD 对齐 AND 掩码）。
 * 16/24/32/48/64 尺寸使用经典 BMP DIB，128/256 使用 PNG，彻底兼容所有 Windows Shell / 桌面图标缓存与旧版渲染链路。
 */
export function encodeIcoBmpDib(size, rgba) {
  const headerSize = 40;
  const xorSize = size * size * 4;
  const andRowStride = Math.ceil(size / 32) * 4;
  const andSize = andRowStride * size;
  const out = Buffer.alloc(headerSize + xorSize + andSize);

  // BITMAPINFOHEADER (40 bytes)
  out.writeUInt32LE(40, 0);                 // biSize
  out.writeInt32LE(size, 4);                // biWidth
  out.writeInt32LE(size * 2, 8);            // biHeight (XOR + AND)
  out.writeUInt16LE(1, 12);                 // biPlanes
  out.writeUInt16LE(32, 14);                // biBitCount (32-bit BGRA)
  out.writeUInt32LE(0, 16);                 // biCompression (BI_RGB)
  out.writeUInt32LE(xorSize + andSize, 20); // biSizeImage

  // Bottom-up 32-bit BGRA XOR mask + 1-bit AND mask
  const xorBase = headerSize;
  const andBase = headerSize + xorSize;
  for (let y = 0; y < size; y++) {
    const srcRow = size - 1 - y;
    const dstXorRow = xorBase + y * size * 4;
    const dstAndRow = andBase + y * andRowStride;
    for (let x = 0; x < size; x++) {
      const sIdx = (srcRow * size + x) * 4;
      const dIdx = dstXorRow + x * 4;
      const a = rgba[sIdx + 3];
      if (a > 0) {
        out[dIdx] = rgba[sIdx + 2];     // B
        out[dIdx + 1] = rgba[sIdx + 1]; // G
        out[dIdx + 2] = rgba[sIdx];     // R
        out[dIdx + 3] = a;              // A
      }
      if (a < 128) {
        out[dstAndRow + (x >> 3)] |= 0x80 >>> (x & 7);
      }
    }
  }
  return out;
}

/** 渲染透明底高反差单色托盘小图标（darkTaskbar=true 输出纯白，false 输出纯深墨） */
export function renderTrayMonochromePng(size, darkTaskbar = true) {
  const rgba = Buffer.alloc(size * size * 4);
  const ss = 4;
  const invSS = 1 / (ss * ss);
  const cr = darkTaskbar ? 255 : 17;
  const cg = darkTaskbar ? 255 : 24;
  const cb = darkTaskbar ? 255 : 36;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let hits = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const u = (px + (sx + 0.5) / ss) / size - 0.5;
          const v = (py + (sy + 0.5) / ss) / size - 0.5;
          if (sampleMonogramSdf(u, v, 1.36, size <= 24 ? 1.14 : 1.06) < 0) hits += 1;
        }
      }
      const idx = (py * size + px) * 4;
      if (hits > 0) {
        rgba[idx] = cr;
        rgba[idx + 1] = cg;
        rgba[idx + 2] = cb;
        rgba[idx + 3] = Math.round(hits * invSS * 255);
      }
    }
  }
  return encodePngRgba(size, size, rgba);
}

export function buildIco(frameBuffers, sizes) {
  const count = frameBuffers.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);

  const entries = [];
  let offset = 6 + count * 16;
  for (let i = 0; i < count; i++) {
    const s = sizes[i];
    const buf = frameBuffers[i];
    const entry = Buffer.alloc(16);
    entry[0] = s >= 256 ? 0 : s;
    entry[1] = s >= 256 ? 0 : s;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(buf.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += buf.length;
  }
  return Buffer.concat([header, ...entries, ...frameBuffers]);
}

/** 生成标准 Windows 混合 ICO（16/24/32/48/64 采用 32-bit BMP DIB，128/256 采用 PNG） */
export function buildHybridAureelIco(sizes = [16, 24, 32, 48, 64, 128, 256]) {
  const frames = sizes.map((s) => {
    const rgba = renderAureelIconRgba(s);
    return s <= 64 ? encodeIcoBmpDib(s, rgba) : encodePngRgba(s, s, rgba);
  });
  return buildIco(frames, sizes);
}

export function renderAureelFaviconSvg() {
  const g = archGeometry(1.0);
  const toSvg = (u, v) => `${((u + 0.5) * 64).toFixed(2)} ${((v + 0.5) * 64).toFixed(2)}`;
  const rSvg = (r) => (r * 64).toFixed(2);

  // 精确计算 64×64 SVG 坐标系下的切点（与 SDF 数学 100% 一致）
  const outTx = g.rOut * COS_A;
  const outTy = g.cy - g.rOut * SIN_A;
  const outBx = (g.rOut + (g.yBase - g.cy) * SIN_A) / COS_A;

  const inTx = g.rIn * COS_A;
  const inTy = g.cy - g.rIn * SIN_A;
  const heelLegX = g.hx - g.rHeel * COS_A;
  const heelLegY = g.hy + g.rHeel * SIN_A;

  const archPath = [
    `M ${toSvg(-outBx, g.yBase)}`,
    `L ${toSvg(-outTx, outTy)}`,
    `A ${rSvg(g.rOut)} ${rSvg(g.rOut)} 0 0 1 ${toSvg(outTx, outTy)}`,
    `L ${toSvg(outBx, g.yBase)}`,
    `L ${toSvg(g.hx, g.yBase)}`,
    `A ${rSvg(g.rHeel)} ${rSvg(g.rHeel)} 0 0 1 ${toSvg(heelLegX, heelLegY)}`,
    `L ${toSvg(inTx, inTy)}`,
    `A ${rSvg(g.rIn)} ${rSvg(g.rIn)} 0 0 0 ${toSvg(-inTx, inTy)}`,
    `L ${toSvg(-heelLegX, heelLegY)}`,
    `A ${rSvg(g.rHeel)} ${rSvg(g.rHeel)} 0 0 1 ${toSvg(-g.hx, g.yBase)}`,
    `Z`,
  ].join(" ");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect x="2.18" y="2.18" width="59.64" height="59.64" rx="11.01" fill="#111824"/>
  <path d="${archPath}" fill="#ffffff"/>
  <circle cx="32" cy="${((g.dotY + 0.5) * 64).toFixed(2)}" r="${rSvg(g.dotR)}" fill="#ffffff"/>
</svg>
`;
}
