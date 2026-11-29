/**
 * 「胡桃档案 · 3D 磁带收纳盒」电影级棚拍 PBR 材质引擎
 * - 程序化生成 512px 微喷砂阳极铝法线/粗糙度贴图与真实直纹黑胡桃木纹 Albedo/Bump/Roughness 贴图
 * - 严格对齐主矩阵（theme-material.ts）的「暖白沙滩 ↔ 深海潮水」色谱：
 *   暗色：深海烟熏蓝黑 #1c2936 + 烟熏黑胡桃 + 钛银 #c8d4de + 焦糖琥珀 #d48a4e
 *   亮色：暖雾阳极浅砂 #dfd9cf + 天然胡桃木 + 暖灰钛 + 复古棕铜 #9b7247
 */
import * as THREE from "three";

export interface CratePbrBundle {
  metalBump: THREE.CanvasTexture;
  metalRough: THREE.CanvasTexture;
  walnutAlbedo: THREE.CanvasTexture;
  walnutBump: THREE.CanvasTexture;
  walnutRough: THREE.CanvasTexture;
  paperRough: THREE.CanvasTexture;
  dispose: () => void;
}

/** 确定性伪随机，保证每次打开纹理一致且零闪烁 */
function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, octaves = 4): number {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i += 1) {
    v += amp * smoothNoise(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return v;
}

function makeCanvasTex(canvas: HTMLCanvasElement, repeatX: number, repeatY: number, isColor = false): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** 生成一套共享的高精棚拍 PBR 贴图（只生成一次，全局复用） */
export function createCratePbrBundle(): CratePbrBundle {
  const size = 512;

  // 1. 微喷砂 + 极细拉丝阳极铝 Bump & Roughness
  const mBumpCanvas = document.createElement("canvas");
  mBumpCanvas.width = size;
  mBumpCanvas.height = size;
  const mBumpCtx = mBumpCanvas.getContext("2d")!;
  const mBumpImg = mBumpCtx.createImageData(size, size);

  const mRoughCanvas = document.createElement("canvas");
  mRoughCanvas.width = size;
  mRoughCanvas.height = size;
  const mRoughCtx = mRoughCanvas.getContext("2d")!;
  const mRoughImg = mRoughCtx.createImageData(size, size);

  for (let y = 0; y < size; y += 1) {
    const rowStreak = (smoothNoise(0.5, y * 0.42) - 0.5) * 20;
    for (let x = 0; x < size; x += 1) {
      const idx = (y * size + x) * 4;
      const sand = (hash2(x * 1.13, y * 1.13) - 0.5) * 34;
      const microBrush = (smoothNoise(x * 0.04, y * 0.72) - 0.5) * 26 + rowStreak;
      const bVal = Math.max(0, Math.min(255, Math.round(128 + sand * 0.7 + microBrush * 0.5)));
      mBumpImg.data[idx] = bVal;
      mBumpImg.data[idx + 1] = bVal;
      mBumpImg.data[idx + 2] = bVal;
      mBumpImg.data[idx + 3] = 255;

      // 粗糙度在 0.46 ~ 0.68 之间微起伏，形成真实微漫反射金属光泽，彻底消除廉价塑料镜面反光
      const cloud = (fbm(x * 0.015, y * 0.015, 3) - 0.5) * 28;
      const rVal = Math.max(108, Math.min(186, Math.round(148 + sand * 0.45 + microBrush * 0.35 + cloud)));
      mRoughImg.data[idx] = rVal;
      mRoughImg.data[idx + 1] = rVal;
      mRoughImg.data[idx + 2] = rVal;
      mRoughImg.data[idx + 3] = 255;
    }
  }
  mBumpCtx.putImageData(mBumpImg, 0, 0);
  mRoughCtx.putImageData(mRoughImg, 0, 0);

  // 2. 真实美国黑胡桃木直纹 + 导管微孔 Albedo / Bump / Roughness
  const wColCanvas = document.createElement("canvas");
  wColCanvas.width = size;
  wColCanvas.height = size;
  const wColCtx = wColCanvas.getContext("2d")!;
  const wColImg = wColCtx.createImageData(size, size);

  const wBumpCanvas = document.createElement("canvas");
  wBumpCanvas.width = size;
  wBumpCanvas.height = size;
  const wBumpCtx = wBumpCanvas.getContext("2d")!;
  const wBumpImg = wBumpCtx.createImageData(size, size);

  const wRoughCanvas = document.createElement("canvas");
  wRoughCanvas.width = size;
  wRoughCanvas.height = size;
  const wRoughCtx = wRoughCanvas.getContext("2d")!;
  const wRoughImg = wRoughCtx.createImageData(size, size);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const idx = (y * size + x) * 4;
      const u = x / size;
      const v = y / size;
      // 柔和自然年轮扭曲 + 长纤维纹理
      const warp = fbm(u * 3.2, v * 1.4, 4) * 1.85;
      const ringCoord = u * 18.0 + warp * 2.2;
      const ring = 0.5 + 0.5 * Math.sin(ringCoord * Math.PI * 2.0);
      const fiber = smoothNoise(x * 0.55, y * 0.045);
      // 细微开放导管微孔（黑胡桃标志性真实质感）
      const poreNoise = smoothNoise(x * 0.85, y * 0.08);
      const pore = poreNoise > 0.80 ? (poreNoise - 0.80) / 0.20 : 0;

      // 中性灰度偏暖基色，再由材质 .color 分别染为深烟熏胡桃（暗色）或温润天然胡桃（亮色）
      const lum = 0.68 + ring * 0.24 + (fiber - 0.5) * 0.14 - pore * 0.26;
      const cr = Math.max(40, Math.min(255, Math.round(lum * 228)));
      const cg = Math.max(32, Math.min(255, Math.round(lum * 206)));
      const cb = Math.max(24, Math.min(255, Math.round(lum * 184)));
      wColImg.data[idx] = cr;
      wColImg.data[idx + 1] = cg;
      wColImg.data[idx + 2] = cb;
      wColImg.data[idx + 3] = 255;

      const wb = Math.max(0, Math.min(255, Math.round(144 + ring * 26 + (fiber - 0.5) * 24 - pore * 95)));
      wBumpImg.data[idx] = wb;
      wBumpImg.data[idx + 1] = wb;
      wBumpImg.data[idx + 2] = wb;
      wBumpImg.data[idx + 3] = 255;

      // 手工哑光木蜡油：木面 0.64，导管深孔处更哑光 0.86
      const wr = Math.max(138, Math.min(235, Math.round(168 - ring * 18 + pore * 58 + (fiber - 0.5) * 18)));
      wRoughImg.data[idx] = wr;
      wRoughImg.data[idx + 1] = wr;
      wRoughImg.data[idx + 2] = wr;
      wRoughImg.data[idx + 3] = 255;
    }
  }
  wColCtx.putImageData(wColImg, 0, 0);
  wBumpCtx.putImageData(wBumpImg, 0, 0);
  wRoughCtx.putImageData(wRoughImg, 0, 0);

  // 3. 复古印刷纸张微颗粒 Roughness（用于 18 盘磁带书脊，消除矢量反光塑料感）
  const pSize = 256;
  const pCanvas = document.createElement("canvas");
  pCanvas.width = pSize;
  pCanvas.height = pSize;
  const pCtx = pCanvas.getContext("2d")!;
  const pImg = pCtx.createImageData(pSize, pSize);
  for (let y = 0; y < pSize; y += 1) {
    for (let x = 0; x < pSize; x += 1) {
      const idx = (y * pSize + x) * 4;
      const g = Math.max(165, Math.min(228, Math.round(196 + (hash2(x, y) - 0.5) * 44)));
      pImg.data[idx] = g;
      pImg.data[idx + 1] = g;
      pImg.data[idx + 2] = g;
      pImg.data[idx + 3] = 255;
    }
  }
  pCtx.putImageData(pImg, 0, 0);

  const metalBump = makeCanvasTex(mBumpCanvas, 2.5, 2.5, false);
  const metalRough = makeCanvasTex(mRoughCanvas, 2.5, 2.5, false);
  const walnutAlbedo = makeCanvasTex(wColCanvas, 1.4, 1.4, true);
  const walnutBump = makeCanvasTex(wBumpCanvas, 1.4, 1.4, false);
  const walnutRough = makeCanvasTex(wRoughCanvas, 1.4, 1.4, false);
  const paperRough = makeCanvasTex(pCanvas, 2, 2, false);

  return {
    metalBump,
    metalRough,
    walnutAlbedo,
    walnutBump,
    walnutRough,
    paperRough,
    dispose() {
      metalBump.dispose();
      metalRough.dispose();
      walnutAlbedo.dispose();
      walnutBump.dispose();
      walnutRough.dispose();
      paperRough.dispose();
    },
  };
}

/**
 * 将主矩阵同源的「暖白沙滩 ↔ 深海潮水」棚拍 PBR 材质精确应用到单个收纳盒实例上。
 * 所有材质在导入后均拥有真实肌理贴图、柔和微漫反射与主矩阵一致的色彩哲学。
 */
export function applyStudioCrateMaterials(
  crateRoot: THREE.Object3D,
  pbr: CratePbrBundle,
  dark: boolean,
) {
  crateRoot.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach((m) => {
      if (!(m instanceof THREE.MeshStandardMaterial)) return;

      // 1. 阳极铝主机壳 + 前操作面板：对齐主矩阵 Frosted_Polymer (#1d2b38) / 暖雾浅砂 (#dfd9cf)
      if (m.name === "Mat_AnodizedBody" || m.name === "Mat_FaceplateAlum" || m.name === "Mat_Gunmetal") {
        if (!m.bumpMap) {
          m.bumpMap = pbr.metalBump;
          m.roughnessMap = pbr.metalRough;
        }
        const isFaceplate = m.name === "Mat_FaceplateAlum";
        if (dark) {
          // 深海烟熏阳极蓝黑：与主矩阵暗色磁带外壳同色相、同沉静度
          m.color.setHex(isFaceplate ? 0x16212c : 0x1e2d3b);
          m.metalness = isFaceplate ? 0.52 : 0.46;
          m.roughness = 0.92; // 乘以 roughnessMap (~0.55) 落在真实微喷砂范围 0.48~0.62
          m.bumpScale = 0.0024;
        } else {
          // 暖白沙滩阳极浅灰白：像 Dieter Rams Braun / Leica 银雾阳极铝
          m.color.setHex(isFaceplate ? 0xd2cbc0 : 0xe2dcd2);
          m.metalness = isFaceplate ? 0.28 : 0.22;
          m.roughness = 0.96;
          m.bumpScale = 0.0020;
        }
        m.needsUpdate = true;
        return;
      }

      // 2. 美国黑胡桃木框：真实直纹胡桃木纹 + 导管微孔凹凸
      if (m.name === "Mat_Walnut") {
        if (!m.map) {
          m.map = pbr.walnutAlbedo;
          m.bumpMap = pbr.walnutBump;
          m.roughnessMap = pbr.walnutRough;
        }
        if (dark) {
          // 深烟熏黑胡桃（极低饱和，融入深海潮水深夜摄影棚）
          m.color.setHex(0x4b382d);
          m.metalness = 0.02;
          m.roughness = 1.0;
          m.bumpScale = 0.0046;
        } else {
          // 温润天然黑胡桃（与暖白沙滩纸面形成高级材质对话）
          m.color.setHex(0x7c593e);
          m.metalness = 0.02;
          m.roughness = 0.94;
          m.bumpScale = 0.0042;
        }
        m.needsUpdate = true;
        return;
      }

      // 3. 18 盘印刷磁带侧面：哑光复古纸张肌理，适度收敛饱和度融入棚拍光影
      if (m.name === "Mat_CassetteSpine" || m.name === "Mat_SpineAtlas" || obj.name.startsWith("CrateTapeSpine")) {
        if (!m.roughnessMap) {
          m.roughnessMap = pbr.paperRough;
        }
        m.color.setHex(dark ? 0xcfd4d8 : 0xf4eee4);
        m.metalness = 0.02;
        m.roughness = 0.95;
        m.needsUpdate = true;
        return;
      }

      // 4. 钛银旋钮 / 拨杆 / 精工紧固件（对齐主矩阵 Titanium_Fasteners）
      if (m.name.includes("Chrome") || m.name.includes("Steel") || m.name.includes("Switch") || m.name.includes("Knurl")) {
        if (!m.bumpMap) {
          m.bumpMap = pbr.metalBump;
        }
        m.color.setHex(dark ? 0xb4c2ce : 0x9b958b);
        m.metalness = dark ? 0.72 : 0.62;
        m.roughness = 0.34;
        m.bumpScale = 0.0014;
        m.needsUpdate = true;
        return;
      }

      // 5. 琥珀铜点缀 / 光学镜头圈（对齐主矩阵 Index_Inlay）
      if (m.name.includes("Brass") || m.name.includes("Amber") || m.name.includes("Gold")) {
        m.color.setHex(dark ? 0xd48a4e : 0x9b7247);
        m.metalness = 0.65;
        m.roughness = 0.32;
        m.needsUpdate = true;
        return;
      }

      // 6. 屏幕边框 / 暗黑内腔 / 散热格栅
      if (m.name.includes("Bezel") || m.name.includes("Dark") || m.name.includes("Interior") || m.name.includes("Rubber")) {
        m.color.setHex(dark ? 0x0e151d : 0x262522);
        m.metalness = 0.14;
        m.roughness = 0.72;
        m.needsUpdate = true;
        return;
      }

      // 7. 磨砂半透茶色防尘盖与透明磁带盒：克制雾面丝绒玻璃（非亮晶晶塑料）
      if (m.name === "Mat_SmokedAcrylic") {
        m.color.setHex(dark ? 0x1e2c3a : 0x6b6155);
        m.opacity = dark ? 0.14 : 0.12;
        m.roughness = 0.24;
        m.metalness = 0.04;
        m.needsUpdate = true;
        return;
      }

      if (m.name === "Mat_CassetteJewelCase") {
        m.color.setHex(dark ? 0x9eb4c8 : 0xeae4da);
        m.opacity = dark ? 0.16 : 0.18;
        m.roughness = 0.18;
        m.needsUpdate = true;
      }
    });
  });
}
