import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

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

/** 仅清空 GLB 解析 Promise 缓存（不动 3D 矩阵仍在使用的共享贴图，供托盘深休眠安全释放） */
export function clearRealCassetteGltfPromises(): void {
  cachedGltfPromises.clear();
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

let sharedTapeRings: THREE.CanvasTexture | null = null;
function getTapeRingsTexture(): THREE.CanvasTexture {
  if (sharedTapeRings) return sharedTapeRings;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  for (let x = 0; x < 512; x += 1) {
    const u = x / 511;
    const micro = Math.sin(x * 1.45) * 0.5 + 0.5;
    const band = Math.sin(x * 0.21 + 0.7) * 0.5 + 0.5;
    const edgeShade = 0.78 + 0.22 * Math.sin(u * Math.PI);
    const tone = (0.58 + micro * 0.24 + band * 0.18) * edgeShade;
    const r = Math.round(44 * tone + 14);
    const g = Math.round(28 * tone + 9);
    const b = Math.round(20 * tone + 6);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(x, 0, 1, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  sharedTapeRings = tex;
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
};

export function buildHeroRealCassetteRig(
  gltfScene: THREE.Group,
  cardSize: THREE.Vector3,
  cardCenter: THREE.Vector3,
  stickerTex: THREE.CanvasTexture,
): HeroRealCassetteRig {
  const group = gltfScene;
  group.updateMatrixWorld(true);
  const scale = Math.min(cardSize.x / REAL_W, cardSize.y / REAL_H);
  group.scale.setScalar(scale);
  group.position.copy(cardCenter);

  const packLMeshes: THREE.Mesh[] = [];
  const packRMeshes: THREE.Mesh[] = [];

  // 与矩阵外壳完全统一的明暗聚碳酸酯材质（亮色 #e5dfd4 / 暗色 #242a31，抽出零色差）
  const glossyShellMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#e5dfd4"),
    roughness: 0.12,
    metalness: 0.03,
    transparent: true,
    opacity: 0.48,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    ior: 1.56,
    reflectivity: 0.95,
    envMapIntensity: 1.50,
    depthWrite: false,
  });
  glossyShellMat.name = "Hero_Shell_Glossy";

  const matteShellMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#ded7cb"),
    roughness: 0.22,
    metalness: 0.03,
    transparent: true,
    opacity: 0.56,
    clearcoat: 0.72,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.40,
    depthWrite: false,
  });
  matteShellMat.name = "Hero_Shell_Matte";

  const ribMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#c9c2b6"),
    roughness: 0.36,
    metalness: 0.04,
    transparent: true,
    opacity: 0.46,
    envMapIntensity: 1.1,
    depthWrite: false,
  });

  const lensMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color("#ffffff"),
    roughness: 0.03,
    metalness: 0.0,
    transparent: true,
    opacity: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    ior: 1.5,
    envMapIntensity: 1.9,
    depthWrite: false,
  });

  const heroGlossyLight = new THREE.Color("#ebe4d8");
  const heroGlossyDark = new THREE.Color("#1d2b38");
  const heroMatteLight = new THREE.Color("#e2d9cb");
  const heroMatteDark = new THREE.Color("#16222d");
  const heroRibLight = new THREE.Color("#cec5b7");
  const heroRibDark = new THREE.Color("#223240");
  let lastHeroDarkAmount = -1;

  const rig: HeroRealCassetteRig = {
    group,
    packLMeshes,
    packRMeshes,
    ribbonGeom: new THREE.BufferGeometry(),
    ribbonMesh: new THREE.Mesh(),
    applyTheme(darkAmount: number) {
      const t = Math.max(0, Math.min(1, darkAmount));
      if (Math.abs(t - lastHeroDarkAmount) < 1e-4) return;
      lastHeroDarkAmount = t;
      glossyShellMat.color.copy(heroGlossyLight).lerp(heroGlossyDark, t);
      glossyShellMat.opacity = THREE.MathUtils.lerp(0.48, 0.50, t);
      glossyShellMat.envMapIntensity = THREE.MathUtils.lerp(1.50, 1.95, t);

      matteShellMat.color.copy(heroMatteLight).lerp(heroMatteDark, t);
      matteShellMat.opacity = THREE.MathUtils.lerp(0.56, 0.60, t);
      matteShellMat.envMapIntensity = THREE.MathUtils.lerp(1.40, 1.75, t);

      ribMat.color.copy(heroRibLight).lerp(heroRibDark, t);
      ribMat.opacity = THREE.MathUtils.lerp(0.42, 0.56, t);
    },
  };

  // Dynamic 3.81 mm magnetic tape ribbon
  const ribbonMat = new THREE.MeshPhysicalMaterial({
    color: 0x261710,
    roughness: 0.30,
    metalness: 0.10,
    clearcoat: 0.42,
    clearcoatRoughness: 0.22,
    side: THREE.DoubleSide,
  });
  rig.ribbonMesh = new THREE.Mesh(rig.ribbonGeom, ribbonMat);
  rig.ribbonMesh.name = "Dynamic_Tape_Ribbon";
  rig.ribbonMesh.frustumCulled = false;
  rig.ribbonMesh.renderOrder = 36;
  rig.ribbonMesh.userData.keepMaterial = true;
  group.add(rig.ribbonMesh);

  // Subtle laser-etched window gauge overlay on front viewing glass
  const scalePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(24.2 * REAL_MM, 14.4 * REAL_MM),
    new THREE.MeshBasicMaterial({
      map: getWindowScaleTexture(),
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    }),
  );
  scalePlane.position.set(0, REAL_HUB_Y, (4.3 - 0.52) * REAL_MM);
  scalePlane.renderOrder = 46;
  scalePlane.userData.keepMaterial = true;
  group.add(scalePlane);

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
    obj.castShadow = false;
    obj.receiveShadow = false;

    if (name === "Cassette_Label_Front") {
      // Flip V so Three.js default CanvasTexture (flipY=true) maps upright!
      flipGeometryUvV(obj.geometry);
      obj.userData.surface = "Printed_Label";
      obj.material = new THREE.MeshStandardMaterial({
        map: stickerTex,
        bumpMap: getPaperBumpTexture(),
        bumpScale: 0.002,
        roughness: 0.88,
        metalness: 0.0,
        envMapIntensity: 0.55,
      });
      obj.renderOrder = 38;
    } else if (name.startsWith("Tape_Pack_") && name.endsWith("_Face")) {
      if (name.startsWith("Tape_Pack_L")) packLMeshes.push(obj);
      else packRMeshes.push(obj);
      obj.material = new THREE.MeshPhysicalMaterial({
        map: getTapeRingsTexture(),
        color: 0xffffff,
        roughness: 0.54,
        metalness: 0.08,
        clearcoat: 0.18,
        clearcoatRoughness: 0.34,
        envMapIntensity: 1.0,
      });
      obj.renderOrder = 35;
    } else if (name.startsWith("Tape_Pack_") && name.endsWith("_Edge")) {
      if (name.startsWith("Tape_Pack_L")) packLMeshes.push(obj);
      else packRMeshes.push(obj);
      obj.material = new THREE.MeshPhysicalMaterial({
        color: 0x20130d,
        roughness: 0.28,
        metalness: 0.12,
        clearcoat: 0.45,
        clearcoatRoughness: 0.22,
      });
      obj.renderOrder = 35;
    } else if (name.startsWith("Window_Lens_")) {
      obj.material = lensMat;
      obj.renderOrder = 45;
    } else if (
      name === "Shell_Front_Bezel" ||
      name.startsWith("Head_Bridge_") ||
      name === "Shell_Grip_Details"
    ) {
      obj.material = matteShellMat;
      obj.renderOrder = 43;
    } else if (
      name.startsWith("Shell_Front_Base") ||
      name.startsWith("Shell_Back") ||
      name.startsWith("Shell_Wall_") ||
      name.startsWith("Spindle_Collar_")
    ) {
      obj.material = glossyShellMat;
      obj.renderOrder = 42;
    } else if (name === "Internal_Rib_Cage") {
      obj.material = ribMat;
      obj.renderOrder = 33;
    } else if (name === "Shell_Parting_Seam") {
      obj.material = new THREE.MeshStandardMaterial({
        color: 0x101215,
        roughness: 0.55,
        metalness: 0.15,
      });
      obj.renderOrder = 34;
    } else if (name.startsWith("Slip_Sheet_")) {
      obj.material = new THREE.MeshPhysicalMaterial({
        color: 0x181a1e,
        roughness: 0.48,
        metalness: 0.06,
        transparent: true,
        opacity: 0.30,
        depthWrite: false,
      });
      obj.renderOrder = 34;
    } else if (name === "Copper_Leaf_Spring") {
      obj.material = new THREE.MeshStandardMaterial({
        color: 0xd9924c,
        roughness: 0.20,
        metalness: 0.96,
        envMapIntensity: 1.9,
      });
      obj.renderOrder = 35;
    } else if (name === "Head_Bay_Shield") {
      obj.material = new THREE.MeshStandardMaterial({
        color: 0x9aa2ac,
        roughness: 0.26,
        metalness: 0.94,
        envMapIntensity: 1.75,
      });
      obj.renderOrder = 35;
    } else if (name === "Screws_Steel" || name.endsWith("_Pin")) {
      obj.material = new THREE.MeshStandardMaterial({
        color: 0xd5d9df,
        roughness: 0.18,
        metalness: 0.96,
        envMapIntensity: 1.95,
      });
      obj.renderOrder = 39;
    } else if (name === "Screws_CrossSlot") {
      obj.material = new THREE.MeshStandardMaterial({
        color: 0x101215,
        roughness: 0.78,
        metalness: 0.3,
      });
      obj.renderOrder = 40;
    } else if (name === "Felt_Pressure_Pad") {
      obj.material = new THREE.MeshStandardMaterial({
        color: 0x2a2725,
        roughness: 0.98,
        metalness: 0.0,
      });
      obj.renderOrder = 35;
    } else if (
      name === "Hub_L" ||
      name === "Hub_R" ||
      name.endsWith("_Collar") ||
      name.startsWith("Guide_Roller_")
    ) {
      obj.material = new THREE.MeshStandardMaterial({
        color: 0xf4f0e6,
        roughness: 0.30,
        metalness: 0.02,
        envMapIntensity: 0.95,
      });
      obj.renderOrder = 36;
    } else if (name.endsWith("_Clip")) {
      obj.material = new THREE.MeshStandardMaterial({
        color: 0xc9522a,
        roughness: 0.36,
        metalness: 0.04,
      });
      obj.renderOrder = 37;
    }
  });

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
