import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { assetUrl } from "./asset-url";

// Exact IEC 60094 metric constants matching blender/build_real_cassette.py (MM = 0.02)
export const REAL_MM = 0.02;
export const REAL_W = 100.4 * REAL_MM; // 2.008
export const REAL_H = 63.8 * REAL_MM;  // 1.276
export const REAL_HUB_X = 21.25 * REAL_MM;
export const REAL_HUB_Y = 3.4 * REAL_MM;
export const REAL_HUB_R = 10.7 * REAL_MM;
export const REAL_EMPTY_R = 11.25 * REAL_MM;
export const REAL_FULL_R = 24.2 * REAL_MM;
export const REAL_TAPE_W = 3.81 * REAL_MM;

const ROLLER_X = 39.4 * REAL_MM;
const ROLLER_Y = -23.6 * REAL_MM;
const ROLLER_GROOVE_R = 2.28 * REAL_MM;
const POST_X = 33.2 * REAL_MM;
const POST_Y = -28.4 * REAL_MM;
const POST_R = 1.32 * REAL_MM;
const HEAD_TAPE_Y = -30.52 * REAL_MM;

const cachedGltfPromises = new Map<string, Promise<GLTF>>();

export function loadRealCassetteGltf(url: string): Promise<GLTF> {
  let promise = cachedGltfPromises.get(url);
  if (!promise) {
    promise = new GLTFLoader().loadAsync(url);
    cachedGltfPromises.set(url, promise);
  }
  return promise;
}

/** 仅清空 GLB 解析 Promise 与特写专属塑料/AO 贴图缓存（不动 3D 矩阵仍在使用的共享贴图，供托盘深休眠安全释放） */
export function clearRealCassetteGltfPromises(): void {
  cachedGltfPromises.clear();
  sharedPlasticNormal = null;
  sharedPlasticRoughness = null;
  sharedCassetteAo = null;
  cassetteAoPromise = null;
}

/** 释放 GLB 解析缓存（调用 disposeThreeTree 销毁源场景后必须移除缓存项，否则托盘恢复重挂载会拿到空场景） */
export function clearRealCassetteGltfCache(url?: string): void {
  if (url) {
    cachedGltfPromises.delete(url);
    return;
  }
  cachedGltfPromises.clear();
  if (sharedPaperBump) {
    sharedPaperBump.dispose();
    sharedPaperBump = null;
  }
  if (sharedTapeRings) {
    sharedTapeRings.dispose();
    sharedTapeRings = null;
  }
  if (sharedTapeRingsBump) {
    sharedTapeRingsBump.dispose();
    sharedTapeRingsBump = null;
  }
  if (sharedPaperNormal) {
    sharedPaperNormal.dispose();
    sharedPaperNormal = null;
  }
  if (sharedPaperRoughness) {
    sharedPaperRoughness.dispose();
    sharedPaperRoughness = null;
  }
  if (sharedWindowScale) {
    sharedWindowScale.dispose();
    sharedWindowScale = null;
  }
  if (sharedPlasticNormal) {
    sharedPlasticNormal.dispose();
    sharedPlasticNormal = null;
  }
  if (sharedPlasticRoughness) {
    sharedPlasticRoughness.dispose();
    sharedPlasticRoughness = null;
  }
  if (sharedCassetteAo) {
    sharedCassetteAo.dispose();
    sharedCassetteAo = null;
  }
  cassetteAoPromise = null;
}

/** Flip glTF top-left V (0=top, 1=bottom) to Three.js CanvasTexture V (1=top, 0=bottom). */
function flipGeometryUvV(geom: THREE.BufferGeometry): void {
  const uv = geom.getAttribute("uv");
  if (!uv) return;
  for (let i = 0; i < uv.count; i += 1) {
    uv.setY(i, 1 - uv.getY(i));
  }
  uv.needsUpdate = true;
}

/** Bake a single morph target weight (0 = full, 1 = empty) directly into a cloned BufferGeometry. */
function bakeMorph0(geom: THREE.BufferGeometry, weight: number): void {
  const pos = geom.getAttribute("position");
  const morphArr = geom.morphAttributes?.position;
  if (!pos || !morphArr || !morphArr[0]) return;
  const target = morphArr[0];
  const relative = geom.morphTargetsRelative !== false;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const tx = target.getX(i);
    const ty = target.getY(i);
    const tz = target.getZ(i);
    if (relative) {
      pos.setXYZ(i, x + tx * weight, y + ty * weight, z + tz * weight);
    } else {
      pos.setXYZ(i, x + (tx - x) * weight, y + (ty - y) * weight, z + (tz - z) * weight);
    }
  }
  pos.needsUpdate = true;
  geom.morphAttributes = {};
  geom.computeVertexNormals();
}

function normalizeForMerge(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g.clone();
  out.morphAttributes = {};
  out.morphTargetsRelative = false;
  for (const key of Object.keys(out.attributes)) {
    if (key !== "position" && key !== "normal" && key !== "uv") out.deleteAttribute(key);
  }
  if (!out.attributes.uv) {
    out.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(out.attributes.position.count * 2), 2));
  }
  if (!out.attributes.normal) out.computeVertexNormals();
  return out;
}

function classifyMatrixBucket(name: string): string | null {
  if (name === "Cassette_Label_Front") return "Printed_Label";
  if (
    name.startsWith("Shell_Front_") ||
    name.startsWith("Shell_Back") ||
    name.startsWith("Shell_Wall_") ||
    name.startsWith("Head_Bridge_") ||
    name === "Shell_Grip_Details" ||
    name.startsWith("Spindle_Collar_") ||
    name.startsWith("Window_Lens_")
  ) {
    return "Frosted_Polymer";
  }
  if (
    name === "Hub_L" ||
    name === "Hub_R" ||
    name.endsWith("_Collar") ||
    name === "Guide_Roller_L" ||
    name === "Guide_Roller_R"
  ) {
    return "Ivory_Edges";
  }
  if (name.endsWith("_Clip") || name === "Copper_Leaf_Spring") {
    return "Index_Inlay";
  }
  if (name === "Screws_Steel" || name.endsWith("_Pin") || name === "Head_Bay_Shield") {
    return "Titanium_Fasteners";
  }
  if (
    name.startsWith("Tape_Pack_") ||
    name === "Felt_Pressure_Pad" ||
    name === "Shell_Parting_Seam" ||
    name === "Screws_CrossSlot" ||
    name === "Internal_Rib_Cage" ||
    name.startsWith("Slip_Sheet_")
  ) {
    return "Optical_Diffuser";
  }
  return null;
}

/**
 * Extract the 41 Blender IEC 60094 meshes into 6 GPU-instanced matrix geometry buckets
 * scaled uniformly to fit `cardSize` and centered at `cardCenter`.
 */
export function buildMatrixRealCassetteParts(
  gltfScene: THREE.Object3D,
  cardSize: THREE.Vector3,
  cardCenter: THREE.Vector3,
): { parts: Map<string, THREE.BufferGeometry>; scale: number } {
  gltfScene.updateMatrixWorld(true);
  const scale = Math.min(cardSize.x / REAL_W, cardSize.y / REAL_H);
  const rootInv = gltfScene.matrixWorld.clone().invert();
  const fitMatrix = new THREE.Matrix4()
    .makeTranslation(cardCenter.x, cardCenter.y, cardCenter.z)
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale));

  const buckets = new Map<string, THREE.BufferGeometry[]>();

  gltfScene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const bucket = classifyMatrixBucket(obj.name || "");
    if (!bucket) return;

    const geom = obj.geometry.clone();
    // Bake realistic asymmetric spool balance for shelf cassettes (left ~74% full, right ~28% full)
    if (obj.name.startsWith("Tape_Pack_L")) bakeMorph0(geom, 0.24);
    else if (obj.name.startsWith("Tape_Pack_R")) bakeMorph0(geom, 0.72);
    if (bucket === "Printed_Label") flipGeometryUvV(geom);

    const localMat = rootInv.clone().multiply(obj.matrixWorld);
    geom.applyMatrix4(fitMatrix.clone().multiply(localMat));

    const arr = buckets.get(bucket) ?? [];
    arr.push(normalizeForMerge(geom));
    buckets.set(bucket, arr);
    geom.dispose();
  });

  // Deterministic bucket order: Frosted_Polymer first so instances[0] is always the full outer shell
  const orderedKeys = [
    "Frosted_Polymer",
    "Ivory_Edges",
    "Index_Inlay",
    "Titanium_Fasteners",
    "Optical_Diffuser",
    "Printed_Label",
  ];
  const parts = new Map<string, THREE.BufferGeometry>();
  for (const bucket of orderedKeys) {
    const list = buckets.get(bucket);
    if (!list || !list.length) continue;
    const merged = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    if (!merged) continue;
    merged.computeBoundingBox();
    merged.computeBoundingSphere();
    parts.set(bucket, merged);
  }
  return { parts, scale };
}

// ---------------------------------------------------------------------------
// Shared Textures for Hero Close-Up Cassette
// ---------------------------------------------------------------------------
let sharedPaperBump: THREE.CanvasTexture | null = null;
function getPaperBumpTexture(): THREE.CanvasTexture {
  if (sharedPaperBump) return sharedPaperBump;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = 122 + ((Math.sin(i * 12.9898) * 43758.5453) % 1) * 16;
    const v = Math.max(0, Math.min(255, Math.round(n)));
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(5, 2.5);
  sharedPaperBump = t;
  return t;
}

let sharedPaperNormal: THREE.Texture | null = null;
let sharedPaperRoughness: THREE.Texture | null = null;
export function getScannedPaperMaps(): { normal: THREE.Texture; roughness: THREE.Texture } {
  if (!sharedPaperNormal) {
    const tex = new THREE.TextureLoader().load(assetUrl("assets/textures/cassette-pbr/paper_normal.jpg"));
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2.4, 1.1);
    tex.anisotropy = 8;
    sharedPaperNormal = tex;
  }
  if (!sharedPaperRoughness) {
    const tex = new THREE.TextureLoader().load(assetUrl("assets/textures/cassette-pbr/paper_roughness.jpg"));
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2.4, 1.1);
    tex.anisotropy = 8;
    sharedPaperRoughness = tex;
  }
  return { normal: sharedPaperNormal, roughness: sharedPaperRoughness };
}

let sharedPlasticNormal: THREE.Texture | null = null;
let sharedPlasticRoughness: THREE.Texture | null = null;
/**
 * Shared 1K seamless scanned bead-blasted / EDM spark-eroded polymer micro-grain maps
 * (derived from real Plastic013A_2K scans; reused across player door bezel, elastomer rubber,
 * and cassette frosted head-bridge / POM hubs with zero duplicate VRAM).
 */
export function getPlasticMicrograinMaps(renderer?: THREE.WebGLRenderer): {
  normal: THREE.Texture;
  roughness: THREE.Texture;
} {
  const maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 8;
  if (!sharedPlasticNormal) {
    const tex = new THREE.TextureLoader().load(assetUrl("assets/textures/cassette-pbr/plastic_micrograin_normal.jpg"));
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3.8, 3.8);
    tex.anisotropy = maxAniso;
    sharedPlasticNormal = tex;
  }
  if (!sharedPlasticRoughness) {
    const tex = new THREE.TextureLoader().load(assetUrl("assets/textures/cassette-pbr/plastic_micrograin_roughness.jpg"));
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(3.8, 3.8);
    tex.anisotropy = maxAniso;
    sharedPlasticRoughness = tex;
  }
  return { normal: sharedPlasticNormal, roughness: sharedPlasticRoughness };
}

let sharedCassetteAo: THREE.Texture | null = null;
let cassetteAoPromise: Promise<THREE.Texture | null> | null = null;
/**
 * Preload the 2K Blender Cycles ray-traced contact AO atlas baked onto real-cassette.glb UV1 (TEXCOORD_1):
 * gives 6-tooth POM drive hubs, nylon guide rollers, screw bosses, internal rib cage & molded head bridge
 * photoreal micro-crevice shading at zero runtime cost.
 */
export function preloadCassetteCyclesAoMap(renderer?: THREE.WebGLRenderer): Promise<THREE.Texture | null> {
  if (sharedCassetteAo) return Promise.resolve(sharedCassetteAo);
  if (cassetteAoPromise) return cassetteAoPromise;
  const maxAniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 8;
  cassetteAoPromise = new THREE.TextureLoader()
    .loadAsync(assetUrl("assets/textures/cassette-pbr/cassette_cycles_ao_2k.png"))
    .then((tex) => {
      tex.flipY = false;
      tex.channel = 1;
      tex.colorSpace = THREE.NoColorSpace;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.anisotropy = maxAniso;
      tex.needsUpdate = true;
      sharedCassetteAo = tex;
      return tex;
    })
    .catch((err) => {
      console.warn("[cassette] Cycles 2K AO map load skipped:", err);
      return null;
    })
    .finally(() => {
      cassetteAoPromise = null;
    });
  return cassetteAoPromise;
}

let sharedTapeRings: THREE.CanvasTexture | null = null;
function getTapeRingsTexture(): THREE.CanvasTexture {
  if (sharedTapeRings) return sharedTapeRings;
  // Anti-aliased polar-UV Type II espresso-ferrite wound tape map (smooth silky bands — ZERO Nyquist shimmer!)
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(c.width, c.height);
  const d = img.data;
  for (let y = 0; y < c.height; y += 1) {
    const ang = (y / c.height) * Math.PI * 2;
    const radialSheen = 0.5 + 0.5 * Math.cos(ang * 2 + 0.55);
    for (let x = 0; x < c.width; x += 1) {
      const u = x / (c.width - 1);
      const fine = 0.5 + 0.5 * Math.sin(u * 92 + ang * 0.5);
      const med = 0.5 + 0.5 * Math.sin(u * 38 + 0.9);
      const bands = 0.5 + 0.5 * Math.sin(u * 14 + Math.sin(u * 5.2) * 1.1);
      const edgeShade = 0.84 + 0.16 * Math.sin(u * Math.PI);
      const lum = (0.48 * bands + 0.34 * med + 0.18 * fine) * edgeShade;
      const idx = (y * c.width + x) * 4;
      d[idx] = Math.min(255, Math.round((0.145 + lum * 0.195 + radialSheen * 0.044) * 255));
      d[idx + 1] = Math.min(255, Math.round((0.090 + lum * 0.130 + radialSheen * 0.028) * 255));
      d[idx + 2] = Math.min(255, Math.round((0.064 + lum * 0.092 + radialSheen * 0.020) * 255));
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 16;
  sharedTapeRings = tex;
  return tex;
}

let sharedTapeRingsBump: THREE.CanvasTexture | null = null;
function getTapeRingsBumpTexture(): THREE.CanvasTexture {
  if (sharedTapeRingsBump) return sharedTapeRingsBump;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(c.width, c.height);
  const d = img.data;
  for (let y = 0; y < c.height; y += 1) {
    const ang = (y / c.height) * Math.PI * 2;
    for (let x = 0; x < c.width; x += 1) {
      const u = x / (c.width - 1);
      const fine = Math.sin(u * 92 + ang * 0.5) * 0.42;
      const med = Math.sin(u * 38 + 0.9) * 0.34;
      const v = Math.max(0, Math.min(255, Math.round((0.5 + fine * 0.34 + med * 0.24) * 255)));
      const idx = (y * c.width + x) * 4;
      d[idx] = v;
      d[idx + 1] = v;
      d[idx + 2] = v;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 16;
  sharedTapeRingsBump = tex;
  return tex;
}

let sharedWindowScale: THREE.CanvasTexture | null = null;
function getWindowScaleTexture(): THREE.CanvasTexture {
  if (sharedWindowScale) return sharedWindowScale;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 310;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.strokeStyle = "rgba(255, 250, 240, 0.56)";
  ctx.fillStyle = "rgba(255, 250, 240, 0.68)";
  ctx.lineWidth = 2;
  const yLine = 155;
  ctx.beginPath();
  ctx.moveTo(46, yLine);
  ctx.lineTo(466, yLine);
  ctx.stroke();

  const marks = [
    { x: 56, label: "100" },
    { x: 256, label: "50" },
    { x: 456, label: "0" },
  ];
  ctx.font = '600 22px ui-monospace, Consolas, monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  for (let i = 0; i <= 16; i += 1) {
    const x = 56 + 400 * (i / 16);
    const major = i % 4 === 0;
    ctx.beginPath();
    ctx.moveTo(x, yLine - (major ? 16 : 8));
    ctx.lineTo(x, yLine + (major ? 16 : 8));
    ctx.stroke();
  }
  for (const m of marks) ctx.fillText(m.label, m.x, yLine - 24);

  ctx.beginPath();
  ctx.moveTo(246, yLine + 38);
  ctx.lineTo(266, yLine + 38);
  ctx.lineTo(256, yLine + 24);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  sharedWindowScale = tex;
  return tex;
}

// ---------------------------------------------------------------------------
// Dynamic Outer-Tangent 3.81 mm Magnetic Tape Ribbon
// ---------------------------------------------------------------------------
function externalTangentAngle(
  x1: number,
  y1: number,
  r1: number,
  x2: number,
  y2: number,
  r2: number,
  side: 1 | -1,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.max(1e-5, Math.hypot(dx, dy));
  const base = Math.atan2(dy, dx);
  const ratio = Math.max(-0.98, Math.min(0.98, (r1 - r2) / dist));
  return base + side * Math.acos(ratio);
}

export function updateRealTapeRibbonGeometry(geom: THREE.BufferGeometry, rL: number, rR: number): void {
  const pts: Array<[number, number]> = [];
  const pushArc = (cx: number, cy: number, r: number, a0: number, a1: number, steps: number) => {
    for (let i = 0; i <= steps; i += 1) {
      const a = a0 + (a1 - a0) * (i / steps);
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  };

  const rRol = ROLLER_GROOVE_R;
  const nL = externalTangentAngle(-REAL_HUB_X, REAL_HUB_Y, rL, -ROLLER_X, ROLLER_Y, rRol, -1);
  pushArc(-REAL_HUB_X, REAL_HUB_Y, rL + 0.0005, nL - 0.18, nL, 4);

  let aRolL0 = ((nL % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const aRolL1 = Math.PI * 1.44;
  if (aRolL0 > aRolL1) aRolL0 -= Math.PI * 2;
  pushArc(-ROLLER_X, ROLLER_Y, rRol, aRolL0, aRolL1, 10);

  pts.push([-POST_X, POST_Y - POST_R]);
  pts.push([-29.0 * REAL_MM, HEAD_TAPE_Y]);
  pts.push([0.0, HEAD_TAPE_Y]);
  pts.push([+29.0 * REAL_MM, HEAD_TAPE_Y]);
  pts.push([+POST_X, POST_Y - POST_R]);

  const nR = externalTangentAngle(+REAL_HUB_X, REAL_HUB_Y, rR, +ROLLER_X, ROLLER_Y, rRol, +1);
  let aRolR1 = ((nR % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  if (aRolR1 > Math.PI) aRolR1 -= Math.PI * 2;
  const aRolR0 = -Math.PI * 0.44;
  pushArc(+ROLLER_X, ROLLER_Y, rRol, aRolR0, aRolR1, 10);
  pushArc(+REAL_HUB_X, REAL_HUB_Y, rR + 0.0005, nR, nR + 0.18, 4);

  const halfW = REAL_TAPE_W * 0.49;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < pts.length; i += 1) {
    const [x, y] = pts[i];
    positions.push(x, y, -halfW, x, y, +halfW);
    if (i < pts.length - 1) {
      const a = i * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  geom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
}

// ---------------------------------------------------------------------------
// Hero Close-Up Rig Setup (with GPU Morph Targets + Theme-Responsive Shell!)
// ---------------------------------------------------------------------------
export type HeroRealCassetteRig = {
  group: THREE.Group;
  hubL?: THREE.Object3D;
  hubR?: THREE.Object3D;
  packL?: THREE.Object3D;
  packR?: THREE.Object3D;
  rollerL?: THREE.Object3D;
  rollerR?: THREE.Object3D;
  packLMeshes: THREE.Mesh[];
  packRMeshes: THREE.Mesh[];
  ribbonGeom: THREE.BufferGeometry;
  ribbonMesh: THREE.Mesh;
  applyTheme: (darkAmount: number) => void;
  setFadeOpacity: (alpha: number) => void;
};

/**
 * Physically-based Thick-Wall Injection-Molded Polycarbonate Optics (Beer-Lambert Edge Absorption + IOR 1.585 Fresnel):
 * - Face-on: crystal transparent so wound tape, brushed screws & POM hubs stay razor sharp;
 * - Grazing walls & beveled steps: optical path length thickens -> realistic edge tint absorption + crisp studio rim catchlight
 *   (strictly theme-aware so Dark Mode obsidian crystal stays jet-deep and 1:1 matched with the 3D Matrix!).
 */
function injectCrystalFresnelRim(
  mat: THREE.MeshPhysicalMaterial,
  darkUniform: { value: number },
  tag: "glossy" | "matte",
): void {
  const isMatte = tag === "matte";
  mat.customProgramCacheKey = () => `aureel-crystal-shell-fresnel-v3-${tag}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDarkShell = darkUniform;
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uDarkShell;`,
      )
      .replace(
        "#include <opaque_fragment>",
        `float ndv = clamp( abs( dot( geometryNormal, geometryViewDir ) ), 0.0, 1.0 );
float cFres = pow( 1.0 - ndv, ${isMatte ? "2.1" : "2.4"} );
float sharpRim = pow( 1.0 - ndv, ${isMatte ? "3.8" : "4.6"} );
// Beer-Lambert thick polycarbonate wall absorption: grazing cut walls deepen naturally instead of looking like thin cellophane
vec3 wallTint = mix( vec3( 0.72, 0.77, 0.83 ), vec3( 0.42, 0.50, 0.62 ), uDarkShell );
outgoingLight *= mix( vec3( 1.0 ), wallTint, cFres * ${isMatte ? "0.42" : "0.52"} );
diffuseColor.a = clamp( diffuseColor.a * ( mix( ${isMatte ? "0.84" : "0.74"}, ${isMatte ? "0.92" : "0.88"}, uDarkShell ) + cFres * mix( ${isMatte ? "0.95" : "1.32"}, ${isMatte ? "0.34" : "0.48"}, uDarkShell ) ), 0.0, 0.96 );
vec3 rimCol = mix( vec3( 0.90, 0.94, 0.99 ), vec3( 0.34, 0.44, 0.56 ), uDarkShell );
float rimAmp = mix( ${isMatte ? "0.14" : "0.26"}, ${isMatte ? "0.06" : "0.10"}, uDarkShell );
outgoingLight += rimCol * sharpRim * rimAmp * diffuseColor.a;
#include <opaque_fragment>`,
      );
  };
}

export function buildHeroRealCassetteRig(
  gltfScene: THREE.Group,
  cardSize: THREE.Vector3,
  cardCenter: THREE.Vector3,
  stickerTex: THREE.CanvasTexture,
  steelEnvMap?: THREE.Texture | null,
  cassetteAoMap?: THREE.Texture | null,
): HeroRealCassetteRig {
  const group = gltfScene;
  group.updateMatrixWorld(true);
  const scale = Math.min(cardSize.x / REAL_W, cardSize.y / REAL_H);
  group.scale.setScalar(scale);
  group.position.copy(cardCenter);

  const packLMeshes: THREE.Mesh[] = [];
  const packRMeshes: THREE.Mesh[] = [];
  const envTex = steelEnvMap ?? undefined;
  const aoTex = cassetteAoMap ?? sharedCassetteAo ?? undefined;
  const microMaps = getPlasticMicrograinMaps();
  const darkShellUniform = { value: 0 };

  // Mirror-Polished Injection-Molded Polycarbonate Main Shell (Light: high-clarity cool smoked crystal /
  // Dark: true deep jet-obsidian smoked crystal with controlled envMapIntensity + real Cycles UV2 crevice AO!)
  const glossyShellMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#aeb7c2"),
    roughness: 0.038,
    metalness: 0.015,
    transparent: true,
    opacity: 0.27,
    clearcoat: 1.0,
    clearcoatRoughness: 0.020,
    ior: 1.585,
    reflectivity: 0.98,
    aoMap: aoTex,
    aoMapIntensity: 0.72,
    envMap: envTex,
    envMapIntensity: 1.48,
    depthWrite: false,
  });
  glossyShellMat.name = "Hero_Shell_Glossy";
  injectCrystalFresnelRim(glossyShellMat, darkShellUniform, "glossy");

  // EDM Spark-Eroded Micro-Textured Matte Polycarbonate (Trapezoidal Head Bridge, Front Bezel & Grip Details):
  // Real scanned micro-grain normal + roughness + Cycles 2K AO creates authentic Sony/TDK frosted vs glossy contrast!
  const matteShellMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#9ba4b0"),
    normalMap: microMaps.normal,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughnessMap: microMaps.roughness,
    roughness: 0.44,
    metalness: 0.015,
    transparent: true,
    opacity: 0.40,
    clearcoat: 0.26,
    clearcoatRoughness: 0.26,
    sheen: 0.22,
    sheenRoughness: 0.62,
    sheenColor: new THREE.Color("#dce3ec"),
    ior: 1.585,
    aoMap: aoTex,
    aoMapIntensity: 0.88,
    envMap: envTex,
    envMapIntensity: 1.10,
    depthWrite: false,
  });
  matteShellMat.name = "Hero_Shell_Matte";
  injectCrystalFresnelRim(matteShellMat, darkShellUniform, "matte");

  const ribMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#68717d"),
    normalMap: microMaps.normal,
    normalScale: new THREE.Vector2(0.16, 0.16),
    roughness: 0.34,
    metalness: 0.02,
    clearcoat: 0.30,
    clearcoatRoughness: 0.22,
    transparent: true,
    opacity: 0.48,
    aoMap: aoTex,
    aoMapIntensity: 0.92,
    envMap: envTex,
    envMapIntensity: 0.82,
    depthWrite: false,
  });

  const lensMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#ffffff"),
    roughness: 0.012,
    metalness: 0.0,
    transparent: true,
    opacity: 0.028,
    clearcoat: 1.0,
    clearcoatRoughness: 0.010,
    ior: 1.492,
    envMap: envTex,
    envMapIntensity: 0.95,
    depthWrite: false,
  });

  const lightGlossyCol = new THREE.Color("#aeb7c2");
  const darkGlossyCol = new THREE.Color("#090e15");
  const lightMatteCol = new THREE.Color("#9ba4b0");
  const darkMatteCol = new THREE.Color("#080c12");
  const lightMatteSheen = new THREE.Color("#dce3ec");
  const darkMatteSheen = new THREE.Color("#3a4554");
  const lightRibCol = new THREE.Color("#68717d");
  const darkRibCol = new THREE.Color("#060a0f");
  const lightLensCol = new THREE.Color("#ffffff");
  const darkLensCol = new THREE.Color("#141c26");

  // Track internal non-shell materials with explicit Light -> Dark envMapIntensity curves
  const envThemedMats: Array<{
    mat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
    lightEnv: number;
    darkEnv: number;
  }> = [];
  let lastHeroDarkAmount = -1;
  let lastFadeAlpha = 1;
  const fadeEntries: Array<{
    mat: THREE.Material & { opacity: number; transparent: boolean; depthWrite: boolean };
    baseOpacity: number;
    origTransparent: boolean;
    origDepthWrite: boolean;
  }> = [];
  const seenFadeMats = new Set<THREE.Material>();
  const trackFadeMat = (mat: THREE.Material) => {
    if (seenFadeMats.has(mat)) return;
    seenFadeMats.add(mat);
    const m = mat as THREE.Material & { opacity: number; transparent: boolean; depthWrite: boolean };
    const origDepthWrite = m.depthWrite !== false;
    // Lock transparent = true permanently (with strict renderOrder 30..45 & depthWrite=true at alpha>=0.992):
    // eliminates runtime mat.transparent flips & mat.needsUpdate=true shader recompiles on Detail open & swap!
    m.transparent = true;
    fadeEntries.push({
      mat: m,
      baseOpacity: m.opacity ?? 1,
      origTransparent: true,
      origDepthWrite,
    });
  };
  const syncFadeBase = (mat: THREE.Material, baseOpacity: number) => {
    for (const e of fadeEntries) {
      if (e.mat === mat) {
        e.baseOpacity = baseOpacity;
        e.mat.opacity = baseOpacity * lastFadeAlpha;
        return;
      }
    }
  };

  const rig: HeroRealCassetteRig = {
    group,
    packLMeshes,
    packRMeshes,
    ribbonGeom: new THREE.BufferGeometry(),
    ribbonMesh: new THREE.Mesh(),
    // Exact 1:1 dark/light shell match with the 3D Matrix (prevents bright steelEnvMap from turning Dark obsidian white!)
    applyTheme(darkAmount: number) {
      const t = Math.max(0, Math.min(1, darkAmount));
      if (Math.abs(t - lastHeroDarkAmount) < 1e-4) return;
      lastHeroDarkAmount = t;
      darkShellUniform.value = t;

      glossyShellMat.color.copy(lightGlossyCol).lerp(darkGlossyCol, t);
      const gOp = THREE.MathUtils.lerp(0.27, 0.78, t);
      glossyShellMat.opacity = gOp * lastFadeAlpha;
      syncFadeBase(glossyShellMat, gOp);
      glossyShellMat.envMapIntensity = THREE.MathUtils.lerp(1.48, 0.36, t);
      glossyShellMat.clearcoat = THREE.MathUtils.lerp(1.0, 0.78, t);
      glossyShellMat.aoMapIntensity = THREE.MathUtils.lerp(0.72, 0.48, t);

      matteShellMat.color.copy(lightMatteCol).lerp(darkMatteCol, t);
      const mOp = THREE.MathUtils.lerp(0.40, 0.88, t);
      matteShellMat.opacity = mOp * lastFadeAlpha;
      syncFadeBase(matteShellMat, mOp);
      matteShellMat.envMapIntensity = THREE.MathUtils.lerp(1.10, 0.28, t);
      matteShellMat.clearcoat = THREE.MathUtils.lerp(0.26, 0.20, t);
      matteShellMat.sheenColor.copy(lightMatteSheen).lerp(darkMatteSheen, t);
      matteShellMat.aoMapIntensity = THREE.MathUtils.lerp(0.88, 0.62, t);

      ribMat.color.copy(lightRibCol).lerp(darkRibCol, t);
      const rOp = THREE.MathUtils.lerp(0.48, 0.84, t);
      ribMat.opacity = rOp * lastFadeAlpha;
      syncFadeBase(ribMat, rOp);
      ribMat.envMapIntensity = THREE.MathUtils.lerp(0.82, 0.20, t);

      lensMat.color.copy(lightLensCol).lerp(darkLensCol, t);
      const lOp = THREE.MathUtils.lerp(0.028, 0.022, t);
      lensMat.opacity = lOp * lastFadeAlpha;
      syncFadeBase(lensMat, lOp);
      lensMat.envMapIntensity = THREE.MathUtils.lerp(0.95, 0.24, t);

      for (const item of envThemedMats) {
        item.mat.envMapIntensity = THREE.MathUtils.lerp(item.lightEnv, item.darkEnv, t);
      }
    },
    setFadeOpacity(alpha: number) {
      const a = THREE.MathUtils.clamp(alpha, 0, 1);
      if (Math.abs(a - lastFadeAlpha) < 1e-3) return;
      lastFadeAlpha = a;
      const fading = a < 0.992;
      for (const e of fadeEntries) {
        e.mat.opacity = e.baseOpacity * a;
        // Only toggle depthMask (0-cost GL state); NEVER flip mat.transparent or mat.needsUpdate at runtime!
        e.mat.depthWrite = fading ? false : e.origDepthWrite;
      }
    },
  };

  // Dynamic 3.81 mm magnetic tape ribbon
  const ribbonMat = new THREE.MeshPhysicalMaterial({
    color: 0x261710,
    roughness: 0.30,
    metalness: 0.10,
    clearcoat: 0.42,
    clearcoatRoughness: 0.22,
    envMap: envTex,
    envMapIntensity: 0.9,
    side: THREE.DoubleSide,
  });
  rig.ribbonMesh = new THREE.Mesh(rig.ribbonGeom, ribbonMat);
  rig.ribbonMesh.name = "Dynamic_Tape_Ribbon";
  rig.ribbonMesh.frustumCulled = false;
  rig.ribbonMesh.renderOrder = 36;
  rig.ribbonMesh.userData.keepMaterial = true;
  group.add(rig.ribbonMesh);

  group.traverse((obj) => {
    const name = obj.name || "";
    if (name === "Hub_L") rig.hubL = obj;
    else if (name === "Hub_R") rig.hubR = obj;
    else if (name === "Tape_Pack_L") rig.packL = obj;
    else if (name === "Tape_Pack_R") rig.packR = obj;
    else if (name === "Guide_Roller_L") rig.rollerL = obj;
    else if (name === "Guide_Roller_R") rig.rollerR = obj;

    if (!(obj instanceof THREE.Mesh)) return;
    obj.frustumCulled = false;
    obj.userData.keepMaterial = true;
    obj.userData.excludeFromAO = true;
    obj.castShadow = false;
    obj.receiveShadow = false;

    if (name === "Cassette_Label_Front") {
      // Flip V so Three.js default CanvasTexture (flipY=true) maps upright!
      flipGeometryUvV(obj.geometry);
      obj.userData.surface = "Printed_Label";
      const paperMaps = getScannedPaperMaps();
      const labelMat = new THREE.MeshStandardMaterial({
        map: stickerTex,
        normalMap: paperMaps.normal,
        normalScale: new THREE.Vector2(0.18, 0.18),
        roughnessMap: paperMaps.roughness,
        bumpMap: getPaperBumpTexture(),
        bumpScale: 0.0006,
        roughness: 0.84,
        metalness: 0.0,
        envMap: envTex,
        envMapIntensity: 0.78,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      obj.material = labelMat;
      envThemedMats.push({ mat: labelMat, lightEnv: 0.78, darkEnv: 0.42 });
      obj.renderOrder = 39;
    } else if (name.startsWith("Tape_Pack_") && name.endsWith("_Face")) {
      if (name.startsWith("Tape_Pack_L")) packLMeshes.push(obj);
      else packRMeshes.push(obj);
      const tapeMat = new THREE.MeshPhysicalMaterial({
        map: getTapeRingsTexture(),
        bumpMap: getTapeRingsBumpTexture(),
        bumpScale: 0.0010,
        color: 0xcfa88d,
        roughness: 0.36,
        metalness: 0.12,
        clearcoat: 0.32,
        clearcoatRoughness: 0.22,
        envMap: envTex,
        envMapIntensity: 1.0,
      });
      obj.material = tapeMat;
      envThemedMats.push({ mat: tapeMat, lightEnv: 1.0, darkEnv: 0.68 });
      obj.renderOrder = 35;
    } else if (name.startsWith("Tape_Pack_") && name.endsWith("_Edge")) {
      if (name.startsWith("Tape_Pack_L")) packLMeshes.push(obj);
      else packRMeshes.push(obj);
      obj.material = new THREE.MeshPhysicalMaterial({
        color: 0x261811,
        roughness: 0.26,
        metalness: 0.14,
        clearcoat: 0.45,
        clearcoatRoughness: 0.20,
        envMap: envTex,
        envMapIntensity: 0.92,
      });
      obj.renderOrder = 35;
    } else if (name === "Window_Lens_Back") {
      obj.material = lensMat;
      obj.renderOrder = 31;
    } else if (name.startsWith("Window_Lens_")) {
      obj.material = lensMat;
      obj.renderOrder = 45;
    } else if (name === "Head_Bridge_Back") {
      obj.material = matteShellMat;
      obj.renderOrder = 30;
    } else if (
      name === "Shell_Front_Bezel" ||
      name.startsWith("Head_Bridge_") ||
      name === "Shell_Grip_Details"
    ) {
      obj.material = matteShellMat;
      obj.renderOrder = 44;
    } else if (
      name.startsWith("Shell_Back") ||
      name === "Shell_Wall_Back" ||
      name === "Spindle_Collar_Back"
    ) {
      obj.material = glossyShellMat;
      obj.renderOrder = 30;
    } else if (
      name.startsWith("Shell_Front_Base") ||
      name.startsWith("Shell_Wall_") ||
      name.startsWith("Spindle_Collar_")
    ) {
      obj.material = glossyShellMat;
      obj.renderOrder = 43;
    } else if (name === "Internal_Rib_Cage") {
      obj.material = ribMat;
      obj.renderOrder = 33;
    } else if (name === "Shell_Parting_Seam") {
      obj.material = new THREE.MeshStandardMaterial({
        color: 0x14181e,
        roughness: 0.55,
        metalness: 0.15,
      });
      obj.renderOrder = 34;
    } else if (name === "Slip_Sheet_Back") {
      obj.material = new THREE.MeshPhysicalMaterial({
        color: 0x15181e,
        normalMap: microMaps.normal,
        normalScale: new THREE.Vector2(0.10, 0.10),
        roughness: 0.36,
        metalness: 0.18,
        sheen: 0.34,
        sheenRoughness: 0.48,
        sheenColor: new THREE.Color("#3b4350"),
        transparent: true,
        opacity: 0.24,
        envMap: envTex,
        envMapIntensity: 0.55,
        depthWrite: false,
      });
      obj.renderOrder = 32;
    } else if (name.startsWith("Slip_Sheet_")) {
      obj.material = new THREE.MeshPhysicalMaterial({
        color: 0x171b22,
        normalMap: microMaps.normal,
        normalScale: new THREE.Vector2(0.10, 0.10),
        roughness: 0.36,
        metalness: 0.18,
        sheen: 0.32,
        sheenRoughness: 0.48,
        sheenColor: new THREE.Color("#3b4350"),
        transparent: true,
        opacity: 0.18,
        envMap: envTex,
        envMapIntensity: 0.52,
        depthWrite: false,
      });
      obj.renderOrder = 38;
    } else if (name === "Copper_Leaf_Spring") {
      const m = new THREE.MeshStandardMaterial({
        color: 0xd9924c,
        roughness: 0.20,
        metalness: 0.96,
        aoMap: obj.geometry.getAttribute("uv1") ? aoTex : undefined,
        aoMapIntensity: 0.75,
        envMap: envTex,
        envMapIntensity: 1.25,
      });
      obj.material = m;
      envThemedMats.push({ mat: m, lightEnv: 1.25, darkEnv: 0.95 });
      obj.renderOrder = 35;
    } else if (name === "Head_Bay_Shield") {
      const m = new THREE.MeshStandardMaterial({
        color: 0x9aa2ac,
        roughness: 0.24,
        metalness: 0.94,
        aoMap: obj.geometry.getAttribute("uv1") ? aoTex : undefined,
        aoMapIntensity: 0.80,
        envMap: envTex,
        envMapIntensity: 1.15,
      });
      obj.material = m;
      envThemedMats.push({ mat: m, lightEnv: 1.15, darkEnv: 0.72 });
      obj.renderOrder = 35;
    } else if (name === "Screws_Steel" || name.endsWith("_Pin")) {
      const m = new THREE.MeshStandardMaterial({
        color: 0x9aa2ad,
        roughness: 0.22,
        metalness: 0.94,
        envMap: envTex,
        envMapIntensity: 1.05,
      });
      obj.material = m;
      envThemedMats.push({ mat: m, lightEnv: 1.05, darkEnv: 0.85 });
      obj.renderOrder = 40;
    } else if (name === "Screws_CrossSlot") {
      obj.material = new THREE.MeshStandardMaterial({
        color: 0x0e1014,
        roughness: 0.80,
        metalness: 0.25,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      obj.renderOrder = 41;
    } else if (name === "Felt_Pressure_Pad") {
      obj.material = new THREE.MeshPhysicalMaterial({
        color: 0x262321,
        roughness: 0.96,
        metalness: 0.0,
        sheen: 0.56,
        sheenRoughness: 0.86,
        sheenColor: new THREE.Color("#4e4842"),
        aoMap: obj.geometry.getAttribute("uv1") ? aoTex : undefined,
        aoMapIntensity: 0.90,
      });
      obj.renderOrder = 35;
    } else if (
      name === "Hub_L" ||
      name === "Hub_R" ||
      name.endsWith("_Collar") ||
      name.startsWith("Guide_Roller_")
    ) {
      // Authentic Injection-Molded Satin POM (Acetal) Engineering Polymer + 2K Cycles Ray-Traced Tooth/Flange AO!
      const hasUv1 = Boolean(obj.geometry.getAttribute("uv1"));
      const m = new THREE.MeshPhysicalMaterial({
        color: 0xebe6dc,
        normalMap: microMaps.normal,
        normalScale: new THREE.Vector2(0.08, 0.08),
        roughnessMap: microMaps.roughness,
        roughness: 0.44,
        metalness: 0.0,
        clearcoat: 0.34,
        clearcoatRoughness: 0.24,
        sheen: 0.18,
        sheenRoughness: 0.52,
        sheenColor: new THREE.Color("#faf6ee"),
        ior: 1.48,
        aoMap: hasUv1 ? aoTex : undefined,
        aoMapIntensity: 1.05,
        envMap: envTex,
        envMapIntensity: 0.78,
      });
      obj.material = m;
      envThemedMats.push({ mat: m, lightEnv: 0.78, darkEnv: 0.54 });
      obj.renderOrder = 36;
    } else if (name.endsWith("_Clip")) {
      // High-Density Molded Terracotta-Orange POM Leader Clamp Clip + Cycles Contact AO
      const hasUv1 = Boolean(obj.geometry.getAttribute("uv1"));
      const m = new THREE.MeshPhysicalMaterial({
        color: 0xc9522a,
        normalMap: microMaps.normal,
        normalScale: new THREE.Vector2(0.08, 0.08),
        roughness: 0.36,
        metalness: 0.02,
        clearcoat: 0.42,
        clearcoatRoughness: 0.22,
        sheen: 0.14,
        sheenRoughness: 0.50,
        sheenColor: new THREE.Color("#f08a62"),
        ior: 1.48,
        aoMap: hasUv1 ? aoTex : undefined,
        aoMapIntensity: 0.95,
        envMap: envTex,
        envMapIntensity: 0.68,
      });
      obj.material = m;
      envThemedMats.push({ mat: m, lightEnv: 0.68, darkEnv: 0.46 });
      obj.renderOrder = 37;
    }
    if (Array.isArray(obj.material)) {
      for (const m of obj.material) trackFadeMat(m);
    } else if (obj.material) {
      trackFadeMat(obj.material);
    }
  });
  trackFadeMat(ribbonMat);

  return rig;
}

// ---------------------------------------------------------------------------
// Unified Full-Bleed Album Cover Sticker Renderer (Used by BOTH Matrix & Close-Up!)
// ---------------------------------------------------------------------------
function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (!text) return "";
  if (ctx.measureText(text).width <= maxW) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(out + "…").width > maxW) out = out.slice(0, -1);
  return out + "…";
}

/**
 * Draw our full-bleed album cover cotton-paper sticker aligned strictly to the
 * chamfered-top-corner + wide rounded-rect viewing window geometry of real-cassette.glb.
 * Works identically at full 1200x526 hero resolution AND 480x210 matrix atlas tile resolution!
 */
export function drawRealCassetteSticker(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  cover: HTMLImageElement | null,
  title: string,
  artist: string,
  compact = false,
): void {
  const sx = W / 1200;
  const sy = H / 526;
  const s = Math.min(sx, sy);

  // Archival cotton-paper outer border frame
  ctx.fillStyle = "#f2ede3";
  ctx.fillRect(0, 0, W, H);

  const pad = Math.max(3, Math.round(12 * s));
  const artW = W - pad * 2;
  const artH = H - pad * 2;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(pad, pad, artW, artH, Math.max(3, 10 * s));
  ctx.clip();

  if (cover && cover.naturalWidth > 0) {
    const iw = cover.naturalWidth;
    const ih = cover.naturalHeight;
    const targetAspect = artW / artH;
    const imgAspect = iw / ih;
    let cx = 0, cy = 0, cw = iw, ch = ih;
    if (imgAspect < targetAspect) {
      ch = iw / targetAspect;
      cy = (ih - ch) * 0.34;
    } else {
      cw = ih * targetAspect;
      cx = (iw - cw) * 0.5;
    }
    ctx.drawImage(cover, cx, cy, cw, ch, pad, pad, artW, artH);
  } else {
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0.0, "#24201c");
    g.addColorStop(0.48, "#5c4534");
    g.addColorStop(1.0, "#a8794f");
    ctx.fillStyle = g;
    ctx.fillRect(pad, pad, artW, artH);
  }

  // Subtle top vignette scrim for crisp white editorial title + artist over any cover brightness
  const winTopY = 216 * sy;
  const topScrim = ctx.createLinearGradient(0, pad, 0, winTopY);
  topScrim.addColorStop(0.0, "rgba(10, 10, 12, 0.52)");
  topScrim.addColorStop(0.65, "rgba(10, 10, 12, 0.24)");
  topScrim.addColorStop(1.0, "rgba(10, 10, 12, 0.42)");
  ctx.fillStyle = topScrim;
  ctx.fillRect(pad, pad, artW, winTopY - pad);

  const lowerScrim = ctx.createLinearGradient(0, winTopY, 0, H);
  lowerScrim.addColorStop(0.0, "rgba(10, 10, 12, 0.18)");
  lowerScrim.addColorStop(1.0, "rgba(10, 10, 12, 0.54)");
  ctx.fillStyle = lowerScrim;
  ctx.fillRect(pad, winTopY, artW, H - winTopY);

  if (!compact) {
    ctx.fillStyle = "rgba(255, 250, 240, 0.03)";
    for (let i = 0; i < 650; i += 1) {
      ctx.fillRect((i * 137) % W, (i * 73) % H, (i % 3) + 1, 1);
    }
  }

  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = Math.max(4, 12 * s);
  ctx.shadowOffsetY = Math.max(1, 2 * s);

  const leftX = 92 * sx;
  const maxTextW = (compact ? 860 : 820) * sx;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";

  if (!compact) {
    ctx.fillStyle = "rgba(255, 250, 242, 0.72)";
    ctx.font = `600 ${Math.round(13 * s)}px ui-monospace, Consolas, monospace`;
    ctx.fillText("ARCHIVE EDITION  ·  HIGH BIAS CrO₂", leftX, 54 * sy);
  }

  // Song Title (clean white inside top safe zone above viewing window!)
  ctx.fillStyle = "#fbf8f2";
  let titlePx = Math.round((compact ? 54 : 48) * s);
  ctx.font = `700 ${titlePx}px "MiSans", "PingFang SC", "Microsoft YaHei", sans-serif`;
  if (!compact) {
    while (titlePx > Math.round(24 * s) && ctx.measureText(title).width > maxTextW) {
      titlePx -= 2;
      ctx.font = `700 ${titlePx}px "MiSans", "PingFang SC", "Microsoft YaHei", sans-serif`;
    }
  }
  ctx.fillText(fitText(ctx, title || "未命名曲目", maxTextW), leftX, (compact ? 114 : 122) * sy);

  // Author / Artist right beneath title
  if (artist) {
    ctx.fillStyle = "rgba(255, 246, 232, 0.86)";
    const artistPx = Math.round((compact ? 30 : 25) * s);
    ctx.font = `500 ${artistPx}px "MiSans", "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.fillText(fitText(ctx, artist, maxTextW * 0.92), leftX, (compact ? 168 : 168) * sy);
  }

  // Compact Side A / C-60 mark on upper right
  ctx.textAlign = "right";
  ctx.fillStyle = "#fbf8f2";
  ctx.font = `700 ${Math.round(44 * s)}px "MiSans", system-ui, sans-serif`;
  ctx.fillText("A", 1106 * sx, 94 * sy);
  if (!compact) {
    ctx.fillStyle = "rgba(255, 248, 238, 0.78)";
    ctx.font = `600 ${Math.round(13 * s)}px ui-monospace, Consolas, monospace`;
    ctx.fillText("SIDE · C-60", 1106 * sx, 122 * sy);

    // Side wings flanking viewing window
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(255, 250, 242, 0.84)";
    ctx.font = `700 ${Math.round(14 * s)}px ui-monospace, Consolas, monospace`;
    ctx.fillText("◀  PLAY", 80 * sx, 326 * sy);
    ctx.fillStyle = "rgba(255, 250, 242, 0.56)";
    ctx.font = `600 ${Math.round(11 * s)}px ui-monospace, Consolas, monospace`;
    ctx.fillText("STEREO", 80 * sx, 352 * sy);

    ctx.fillStyle = "rgba(255, 250, 242, 0.84)";
    ctx.font = `700 ${Math.round(15 * s)}px ui-monospace, Consolas, monospace`;
    ctx.fillText("TYPE II", (1200 - 80) * sx, 326 * sy);
    ctx.fillStyle = "rgba(255, 250, 242, 0.56)";
    ctx.font = `600 ${Math.round(11 * s)}px ui-monospace, Consolas, monospace`;
    ctx.fillText("70µs EQ", (1200 - 80) * sx, 352 * sy);

    // Bottom hairline ticks below viewing window
    const tickY = 472 * sy;
    ctx.strokeStyle = "rgba(255, 250, 242, 0.55)";
    ctx.lineWidth = Math.max(1, 1.4 * s);
    for (let i = 0; i <= 20; i += 1) {
      const tx = (210 + 780 * (i / 20)) * sx;
      const major = i % 5 === 0;
      ctx.beginPath();
      ctx.moveTo(tx, tickY);
      ctx.lineTo(tx, tickY + (major ? 10 : 5) * sy);
      ctx.stroke();
      if (major) {
        ctx.fillStyle = "rgba(255, 250, 242, 0.78)";
        ctx.font = `600 ${Math.round(11 * s)}px ui-monospace, Consolas, monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(String(100 - i * 5), tx, tickY + 13 * sy);
      }
    }
    ctx.fillStyle = "rgba(255, 250, 242, 0.62)";
    ctx.font = `600 ${Math.round(11 * s)}px ui-monospace, Consolas, monospace`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("IEC 60094", 28 * sx, 492 * sy);
    ctx.textAlign = "right";
    ctx.fillText("4.76 cm/s", (1200 - 28) * sx, 492 * sy);
  }

  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.restore();

  // Tactile die-cut cream rim framing the rounded viewing window cutout
  ctx.strokeStyle = "rgba(242, 237, 227, 0.78)";
  ctx.lineWidth = Math.max(1.2, 3 * s);
  ctx.beginPath();
  ctx.roundRect(152 * sx, 214 * sy, 896 * sx, 246 * sy, 62 * s);
  ctx.stroke();
}

// ---------------------------------------------------------------------------
// Cycles Archival Cotton-Paper Editorial Label Renderer (Strictly for Hero Detail Deck!)
// Faithful 1:1 match to our Blender Cycles hero render (01_hero_three_quarter.png),
// dynamically personalized with each track's title, artist & cover-derived archival top ribbon!
// Leaves 3D matrix drawRealCassetteSticker 100% untouched.
// ---------------------------------------------------------------------------
let coverSampleCanvas: HTMLCanvasElement | null = null;

function extractArchivalAccentHex(cover: HTMLImageElement | null): string {
  const fallback = "#ca9871"; // Cycles signature warm champagne-copper foil
  if (!cover || cover.naturalWidth <= 0) return fallback;
  try {
    if (!coverSampleCanvas) {
      coverSampleCanvas = document.createElement("canvas");
      coverSampleCanvas.width = 16;
      coverSampleCanvas.height = 16;
    }
    const sc = coverSampleCanvas.getContext("2d", { willReadFrequently: true });
    if (!sc) return fallback;
    sc.drawImage(cover, 0, 0, 16, 16);
    const data = sc.getImageData(0, 0, 16, 16).data;

    let bestScore = -1;
    let bestH = 26 / 360;
    let bestS = 0.44;
    const tmp = new THREE.Color();
    const hsl = { h: 0, s: 0, l: 0 };

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] / 255;
      const g = data[i + 1] / 255;
      const b = data[i + 2] / 255;
      tmp.setRGB(r, g, b, THREE.SRGBColorSpace);
      tmp.getHSL(hsl);
      const midL = 1 - Math.abs(hsl.l - 0.50) * 1.8;
      const score = hsl.s * Math.max(0.15, midL);
      if (score > bestScore) {
        bestScore = score;
        bestH = hsl.h;
        bestS = hsl.s;
      }
    }
    if (bestScore < 0.14) return fallback;
    // Harmonize into authentic archival Pantone print foil (refined, never neon!)
    const clampedS = THREE.MathUtils.clamp(bestS * 0.68, 0.30, 0.54);
    const clampedL = 0.60;
    tmp.setHSL(bestH, clampedS, clampedL);
    return `#${tmp.getHexString()}`;
  } catch {
    return fallback;
  }
}

export function drawHeroCyclesCassetteSticker(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  cover: HTMLImageElement | null,
  title: string,
  artist: string,
): void {
  const sx = W / 1200;
  const sy = H / 526;
  const s = Math.min(sx, sy);

  // 1. Bright crisp warm archival Japanese cotton-paper base (#f8f5ef -> luminous Cycles ivory!)
  ctx.fillStyle = "#f8f5ef";
  ctx.fillRect(0, 0, W, H);

  // Subtle deterministic cotton paper fiber micro-texture
  ctx.fillStyle = "rgba(92, 82, 68, 0.024)";
  for (let i = 0; i < 900; i += 1) {
    const px = ((i * 197 + 31) % 1200) * sx;
    const py = ((i * 89 + 17) % 526) * sy;
    ctx.fillRect(px, py, ((i % 3) + 1) * sx, 1.1 * sy);
  }

  // 2. Top chamfered archival accent ribbon (cover-derived refined foil, copper fallback!)
  const ribbonColor = extractArchivalAccentHex(cover);
  const ribTop = 10 * sy;
  const ribH = 38 * sy;
  const ribGrad = ctx.createLinearGradient(0, ribTop, W, ribTop);
  ribGrad.addColorStop(0.0, ribbonColor);
  ribGrad.addColorStop(1.0, ribbonColor);
  ctx.fillStyle = ribGrad;
  ctx.fillRect(16 * sx, ribTop, W - 32 * sx, ribH);

  // Fine dark architectural divider right below top ribbon
  ctx.strokeStyle = "rgba(42, 46, 52, 0.42)";
  ctx.lineWidth = Math.max(1.2, 1.8 * s);
  ctx.beginPath();
  ctx.moveTo(26 * sx, ribTop + ribH + 2 * sy);
  ctx.lineTo(W - 26 * sx, ribTop + ribH + 2 * sy);
  ctx.stroke();

  // 3. Top-left dark charcoal Side-A square emblem
  const badgeX = 68 * sx;
  const badgeY = 66 * sy;
  const badgeS = 54 * s;
  ctx.fillStyle = "#3e4249";
  ctx.beginPath();
  ctx.roundRect(badgeX, badgeY, badgeS, badgeS, 4 * s);
  ctx.fill();

  ctx.fillStyle = "#f4f1ea";
  ctx.font = `700 ${Math.round(33 * s)}px "MiSans", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("A", badgeX + badgeS * 0.5, badgeY + badgeS * 0.52);

  ctx.fillStyle = "#918c83";
  ctx.font = `600 ${Math.round(10 * s)}px ui-monospace, Consolas, monospace`;
  ctx.fillText("SIDE A", badgeX + badgeS * 0.5, badgeY + badgeS + 14 * sy);

  // 4. Editorial Track Title & Artist on fine archival ruled lines (x = 148..1128)
  const textL = 148 * sx;
  const textR = 1128 * sx;

  // Upper right technical spec ("TYPE II · CHROME 60")
  ctx.textAlign = "right";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#8a857c";
  ctx.font = `600 ${Math.round(13 * s)}px ui-monospace, Consolas, monospace`;
  ctx.fillText("TYPE II  ·  CHROME 60", textR, 102 * sy);

  // Song Title (crisp dark charcoal editorial typography)
  ctx.textAlign = "left";
  const maxTitleW = 730 * sx;
  let titlePx = Math.round(31 * s);
  ctx.fillStyle = "#262a31";
  ctx.font = `600 ${titlePx}px "MiSans", "PingFang SC", "Microsoft YaHei", sans-serif`;
  const cleanTitle = (title || "AUREEL · ARCHIVE").trim();
  while (titlePx > Math.round(20 * s) && ctx.measureText(cleanTitle).width > maxTitleW) {
    titlePx -= 1;
    ctx.font = `600 ${titlePx}px "MiSans", "PingFang SC", "Microsoft YaHei", sans-serif`;
  }
  ctx.fillText(fitText(ctx, cleanTitle, maxTitleW), textL, 102 * sy);

  // Primary ruled line
  ctx.strokeStyle = "rgba(44, 48, 54, 0.28)";
  ctx.lineWidth = Math.max(1, 1.3 * s);
  ctx.beginPath();
  ctx.moveTo(textL, 117 * sy);
  ctx.lineTo(textR, 117 * sy);
  ctx.stroke();

  // Artist subtitle + subtle archive tag on right
  if (artist) {
    ctx.fillStyle = "#4d525b";
    ctx.font = `500 ${Math.round(19 * s)}px "MiSans", "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.fillText(fitText(ctx, artist.trim(), 740 * sx), textL, 146 * sy);
  } else {
    ctx.fillStyle = "#8a857c";
    ctx.font = `500 ${Math.round(14 * s)}px ui-monospace, Consolas, monospace`;
    ctx.fillText("AUREEL  ·  MAGNETIC  ARCHIVE", textL, 146 * sy);
  }
  ctx.textAlign = "right";
  ctx.fillStyle = "#9d988f";
  ctx.font = `600 ${Math.round(11 * s)}px ui-monospace, Consolas, monospace`;
  ctx.fillText("IEC 60094", textR, 146 * sy);

  // Secondary & tertiary fine ruled lines
  ctx.strokeStyle = "rgba(44, 48, 54, 0.14)";
  ctx.lineWidth = Math.max(0.9, 1.1 * s);
  ctx.beginPath();
  ctx.moveTo(textL, 160 * sy);
  ctx.lineTo(textR, 160 * sy);
  ctx.stroke();

  ctx.strokeStyle = "rgba(44, 48, 54, 0.08)";
  ctx.beginPath();
  ctx.moveTo(textL, 188 * sy);
  ctx.lineTo(textR, 188 * sy);
  ctx.stroke();

  // 5. Left wing technical markings beside viewing window
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const leftWingX = 76 * sx;
  ctx.fillStyle = "#6c7078";
  ctx.font = `600 ${Math.round(14 * s)}px ui-monospace, Consolas, monospace`;
  ctx.fillText("TYPE II", leftWingX, 278 * sy);
  ctx.fillStyle = "#99948b";
  ctx.font = `500 ${Math.round(10 * s)}px ui-monospace, Consolas, monospace`;
  ctx.fillText("HIGH BIAS", leftWingX, 300 * sy);
  ctx.fillText("70µs", leftWingX, 316 * sy);

  ctx.strokeStyle = "rgba(80, 84, 92, 0.24)";
  ctx.lineWidth = Math.max(1, 1.2 * s);
  for (let i = 0; i < 5; i += 1) {
    const ty = (346 + i * 16) * sy;
    const half = (i % 2 === 0 ? 18 : 10) * sx;
    ctx.beginPath();
    ctx.moveTo(leftWingX - half, ty);
    ctx.lineTo(leftWingX + half, ty);
    ctx.stroke();
  }

  // 6. Right wing "60 / MIN / NR □ IN" markings (iconic Cycles composition!)
  const rightWingX = 1124 * sx;
  ctx.fillStyle = "#4d5159";
  ctx.font = `700 ${Math.round(34 * s)}px "MiSans", "Segoe UI", system-ui, sans-serif`;
  ctx.fillText("60", rightWingX, 292 * sy);
  ctx.fillStyle = "#8a857c";
  ctx.font = `600 ${Math.round(11 * s)}px ui-monospace, Consolas, monospace`;
  ctx.fillText("MIN", rightWingX, 322 * sy);
  ctx.fillText("NR  □  IN", rightWingX, 360 * sy);
  ctx.fillStyle = "#9e9990";
  ctx.font = `500 ${Math.round(10 * s)}px ui-monospace, Consolas, monospace`;
  ctx.fillText("70µs EQ", rightWingX, 388 * sy);

  // 7. Bottom archival micro-print strip below viewing window
  ctx.fillStyle = "#8a857c";
  ctx.font = `600 ${Math.round(11 * s)}px ui-monospace, Consolas, monospace`;
  ctx.fillText(
    "HIGH RESOLUTION COMPACT CASSETTE   ·   AUREEL MAGNETIC ARCHIVE   ·   STEREO",
    W * 0.5,
    492 * sy,
  );

  // 8. Delicate die-cut rim around the rounded viewing window cutout
  ctx.strokeStyle = "rgba(42, 46, 52, 0.16)";
  ctx.lineWidth = Math.max(1.2, 2.0 * s);
  ctx.beginPath();
  ctx.roundRect(152 * sx, 214 * sy, 896 * sx, 246 * sy, 62 * s);
  ctx.stroke();
}
