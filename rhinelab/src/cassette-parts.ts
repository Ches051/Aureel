import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RIBBON_INDICES, RIBBON_POSITIONS } from "./tape-ribbon";

/**
 * 阵列里用的「简化磁带」几何（面数受控，几百个实例同屏）。
 * 特写用的是 tape3d 导出的完整 GLB，这里是它的轻量替身，形状/配色与之一致。
 *
 * 坐标：x 宽、y 高、z 厚，按包围盒中心居中（与 archive-cassette.glb 一致）。
 * 定标沿用 tape3d：宽 1.8、高 1.06、厚 0.15；卷心 ±0.42，轮毂 0.155，满卷 0.33。
 */

export type CassetteSize = { width: number; height: number; depth: number };

export type CassetteBuild = {
  parts: Map<string, THREE.BufferGeometry>;
  label: { cx: number; cy: number; cz: number; w: number; h: number };
};

const M = {
  w: 1.8,
  h: 1.06,
  d: 0.15,
  hubX: 0.42,
  hubY: 0.04,
  // 实测：原版壳中心 y=-0.090，开孔/轮毂中心 y=+0.040，贴纸中心 y=-0.083
  winY: 0.13,
  labelY: 0.1255,
  hubR: 0.155,
  boreR: 0.055,
  gearTip: 0.099,
  fullR: 0.33,
  tapeW: 0.0669,
  winR: 0.13,
  winBand: 0.26,
  labelW: 1.7,
  labelH: 0.7067,
  labelR: 0.09,
  labelCy: 0.036,
  labelHoleR: 0.134,
  labelHoleBand: 0.268,
  screwX: 0.82,
  screwY: 0.45,
  gapHalf: 0.34,
};

function roundedRect(w: number, h: number, r: number, cx = 0, cy = 0): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2 + cx;
  const y = -h / 2 + cy;
  const rr = Math.max(0.001, Math.min(r, w / 2, h / 2));
  s.moveTo(x + rr, y);
  s.lineTo(x + w - rr, y);
  s.absarc(x + w - rr, y + rr, rr, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - rr);
  s.absarc(x + w - rr, y + h - rr, rr, 0, Math.PI / 2, false);
  s.lineTo(x + rr, y + h);
  s.absarc(x + rr, y + h - rr, rr, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + rr);
  s.absarc(x + rr, y + rr, rr, Math.PI, Math.PI * 1.5, false);
  s.closePath();
  return s;
}

function gearPoints(rBase: number, rTip: number, teeth: number): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  const step = (Math.PI * 2) / teeth;
  const baseHalf = step * 0.24;
  const tipHalf = step * 0.19;
  for (let i = 0; i < teeth; i += 1) {
    const a = i * step - Math.PI / 2;
    for (const [ang, r] of [
      [a - baseHalf, rBase],
      [a - tipHalf, rTip],
      [a + tipHalf, rTip],
      [a + baseHalf, rBase],
      [a + baseHalf + (step / 2 - baseHalf) * 0.5, rBase],
    ] as Array<[number, number]>) {
      pts.push([Math.cos(ang) * r, Math.sin(ang) * r]);
    }
  }
  return pts;
}

function gearHole(rBase: number, rTip: number, teeth: number): THREE.Path {
  const hole = new THREE.Path();
  gearPoints(rBase, rTip, teeth)
    .slice()
    .reverse()
    .forEach(([x, y], i) => (i === 0 ? hole.moveTo(x, y) : hole.lineTo(x, y)));
  hole.closePath();
  return hole;
}

/** 长圆孔（观察窗：两端半圆 + 上下直边） */
function stadiumHole(radius: number, band: number, ax: number, ay: number, bx: number, by: number): THREE.Path {
  const half = band / 2;
  const dx = Math.sqrt(Math.max(1e-6, radius * radius - half * half));
  const theta = Math.asin(Math.min(1, half / radius));
  const p = new THREE.Path();
  p.moveTo(bx + dx, by + half);
  p.lineTo(ax - dx, ay + half);
  p.absarc(ax, ay, radius, Math.PI - theta, Math.PI * 2 - theta, false);
  p.lineTo(bx - dx, by - half);
  p.absarc(bx, by, radius, Math.PI + theta, Math.PI * 2 + theta, false);
  p.closePath();
  return p;
}

function extrudeAt(shape: THREE.Shape, depth: number, zCenter: number, curveSegments = 20): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments });
  g.translate(0, 0, zCenter - depth / 2);
  return g;
}

function norm(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  for (const key of Object.keys(out.attributes)) {
    if (key !== "position" && key !== "normal" && key !== "uv") out.deleteAttribute(key);
  }
  if (!out.attributes.uv) {
    out.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(out.attributes.position.count * 2), 2));
  }
  if (!out.attributes.normal) out.computeVertexNormals();
  return out;
}

function merge(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(list.map(norm), false);
  if (!merged) throw new Error("cassette-parts: merge 失败");
  merged.computeBoundingBox();
  return merged;
}

export function buildCassetteParts(size: CassetteSize): CassetteBuild {
  const parts = new Map<string, THREE.BufferGeometry>();
  const k = Math.min(size.width / M.w, size.height / M.h);
  const kz = Math.min(k, size.depth / M.d);
  const S = (v: number) => v * k;
  const cy = 0;

  const halfD = S(M.d) / 2;
  const plateT = S(0.013);

  // 壳：前后板（带观察窗）
  {
    const outline = roundedRect(S(M.w), S(M.h), S(0.055), 0, cy);
    outline.holes.push(
      stadiumHole(S(M.winR), S(M.winBand), -S(M.hubX), cy + S(M.winY), S(M.hubX), cy + S(M.winY)),
    );
    // 侧壁：真实磁带是一整圈围边，不是两片悬浮的盖子。
    // 外轮廓比壳小一圈的厚度，中间挖掉，形成一圈"墙"，把前后板之间的缝封住。
    const wallT = S(0.05);
    // 外轮廓与壳完全一致（齐平），只把内部挖空 —— 否则侧壁会比壳窄一圈，看起来是凹槽
    const wall = roundedRect(S(M.w), S(M.h), S(0.055), 0, cy);
    wall.holes.push(roundedRect(S(M.w) - wallT * 2, S(M.h) - wallT * 2, Math.max(S(0.02), S(0.055) - wallT), 0, cy));
    const wallDepth = Math.max(S(0.002), S(M.d) - plateT * 2);

    parts.set(
      "Frosted_Polymer",
      merge([
        extrudeAt(outline, plateT, halfD - plateT / 2),
        extrudeAt(outline, plateT, -halfD + plateT / 2),
        extrudeAt(wall, wallDepth, 0),
      ]),
    );
  }

  // 轮毂（左右各一颗，6 齿星形孔）
  const hubGeo = (sx: number) => {
    const circle = new THREE.Shape();
    circle.absarc(0, 0, S(M.hubR), 0, Math.PI * 2, false);
    circle.holes.push(gearHole(S(M.boreR), S(M.gearTip), 6));
    const g = extrudeAt(circle, S(0.103), 0, 40);
    g.translate(S(M.hubX) * sx, cy + S(M.winY), 0);
    return g;
  };
  parts.set("Ivory_Edges", hubGeo(-1));
  parts.set("Index_Inlay", hubGeo(1));

  // 带卷：薄盘，往内收一点
  {
    const pack = (sx: number, r: number) => {
      const g = new THREE.CylinderGeometry(S(r), S(r), S(M.tapeW), 40);
      g.rotateX(Math.PI / 2);
      g.translate(S(M.hubX) * sx, cy + S(M.winY), -S(0.018));
      return g;
    };
    parts.set("Optical_Diffuser", merge([pack(-1, M.fullR), pack(1, M.hubR * 1.04)]));
  }

  // 带路：直接使用原型 GLB 里抽出来的 ribbon 几何（1024 顶点 / 1022 三角形）
  // ⚠️ 原型 GLB 的 236 号面是导出时冻结下来的"翻折大三角"（面积 0.019，其余面中位数 0.0002），
  //    在 GLB 里已用 Blender 删除；这份烘焙副本必须同步剔除，否则矩阵卡片上会出现同一道灰三角。
  {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(RIBBON_POSITIONS.slice(), 3));
    const DROP_TRIANGLE = 236;
    const src = RIBBON_INDICES;
    const triCount = src.length / 3;
    const kept: number[] = [];
    for (let t = 0; t < triCount; t += 1) {
      if (t === DROP_TRIANGLE) continue;
      kept.push(src[t * 3], src[t * 3 + 1], src[t * 3 + 2]);
    }
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(kept), 1));
    g.scale(S(1), S(1), S(1));
    g.translate(0, cy, 0);
    g.computeVertexNormals();
    parts.set("Optical_Edges", g);
  }

  // 贴纸（UV 归一化到贴纸矩形）
  {
    const shape = roundedRect(S(M.labelW), S(M.labelH), S(M.labelR), 0, cy + S(M.labelY));
    shape.holes.push(
      stadiumHole(S(M.labelHoleR), S(M.labelHoleBand), -S(M.hubX), cy + S(M.winY), S(M.hubX), cy + S(M.winY)),
    );
    const g = extrudeAt(shape, S(0.0026), halfD, 20);
    const x0 = -S(M.labelW) / 2;
    const y0 = cy + S(M.labelY) - S(M.labelH) / 2;
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) {
      uv.setXY(i, (pos.getX(i) - x0) / S(M.labelW), (pos.getY(i) - y0) / S(M.labelH));
    }
    uv.needsUpdate = true;
    parts.set("Printed_Label", g);
  }

  // 螺钉（四角，只做得起形）
  {
    const list: THREE.BufferGeometry[] = [];
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const head = new THREE.CylinderGeometry(S(0.026), S(0.026), S(0.005), 16);
        head.rotateX(Math.PI / 2);
        head.translate(S(M.screwX) * sx, cy + S(M.screwY) * sy, halfD + S(0.0025));
        list.push(head);
      }
    }
    parts.set("Titanium_Fasteners", merge(list));
  }

  // ---- 内部件（只进特写网格：这几个材质名不在阵列白名单里） ----
  {
    // 两根轴（与轮毂同轴）
    const axle = (sx: number) => {
      const g = new THREE.CylinderGeometry(S(0.042), S(0.042), S(0.1), 24);
      g.rotateX(Math.PI / 2);
      g.translate(S(M.hubX) * sx, cy + S(M.winY), 0);
      return g;
    };
    parts.set("Internal_Ceramic", merge([axle(-1), axle(1)]));
  }
  {
    // 两个导带轮
    const roller = (sx: number) => {
      const g = new THREE.CylinderGeometry(S(0.03), S(0.03), S(M.tapeW) * 1.2, 20);
      g.rotateX(Math.PI / 2);
      g.translate(S(0.66) * sx, cy - S(0.44), 0);
      return g;
    };
    parts.set("Subsurface_Optics", merge([roller(-1), roller(1)]));
  }
  {
    // 压带垫：桥 + 脊 + 立柱 + 毡垫
    const yBottom = cy - S(0.47);   // 原版走带底线相对壳中心 -0.47
    const bridge = new THREE.BoxGeometry(S(0.32), S(0.012), S(0.1));
    bridge.translate(0, yBottom + S(0.062), 0);
    const ridge = new THREE.BoxGeometry(S(0.1), S(0.012), S(0.06));
    ridge.translate(0, yBottom + S(0.074), 0);
    const stem = new THREE.BoxGeometry(S(0.028), S(0.036), S(0.028));
    stem.translate(0, yBottom + S(0.038), 0);
    const felt = new THREE.BoxGeometry(S(0.08), S(0.018), S(0.084));
    felt.translate(0, yBottom + S(0.011), 0);
    parts.set("Optical_Film", merge([bridge, ridge, stem, felt]));
  }

  const zScale = kz / k;
  if (Math.abs(zScale - 1) > 1e-4) {
    for (const g of parts.values()) g.scale(1, 1, zScale);
  }

  return {
    parts,
    label: { cx: 0, cy: cy + S(M.labelY), cz: halfD * zScale, w: S(M.labelW), h: S(M.labelH) },
  };
}

/** 贴纸几何（带观察窗镂空），以贴纸矩形中心为原点，UV 归一化 0..1 */
export function buildLabelGeometry(size: CassetteSize): THREE.BufferGeometry {
  const k = Math.min(size.width / M.w, size.height / M.h);
  const S = (v: number) => v * k;
  const dy = S(M.winY) - S(M.labelY);
  const shape = roundedRect(S(M.labelW), S(M.labelH), S(M.labelR), 0, 0);
  shape.holes.push(stadiumHole(S(M.labelHoleR), S(M.labelHoleBand), -S(M.hubX), dy, S(M.hubX), dy));
  const g = new THREE.ExtrudeGeometry(shape, { depth: S(0.0026), bevelEnabled: false, curveSegments: 20 });
  g.translate(0, 0, -S(0.0013));
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    uv.setXY(i, pos.getX(i) / S(M.labelW) + 0.5, pos.getY(i) / S(M.labelH) + 0.5);
  }
  uv.needsUpdate = true;
  return g;
}