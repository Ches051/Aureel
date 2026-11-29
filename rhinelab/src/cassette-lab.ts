import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { fetchDailySongs, fetchRadarTracks, type Track } from "./player";

// ---------------------------------------------------------------------------
// Exact IEC 60094 Metric Constants (matching build_real_cassette.py, MM = 0.02)
// ---------------------------------------------------------------------------
const MM = 0.02;
const HUB_X = 21.25 * MM;
const HUB_Y = 3.4 * MM;
const HUB_R = 10.7 * MM;
const EMPTY_R = 11.25 * MM;
const FULL_R = 24.2 * MM;
const TAPE_W = 3.81 * MM;

const ROLLER_X = 39.4 * MM;
const ROLLER_Y = -23.6 * MM;
const ROLLER_GROOVE_R = 2.28 * MM;

const POST_X = 33.2 * MM;
const POST_Y = -28.4 * MM;
const POST_R = 1.32 * MM;
const HEAD_TAPE_Y = -30.52 * MM;

const host = document.getElementById("canvas-host")!;
const statusEl = document.getElementById("status-bar")!;

// ---------------------------------------------------------------------------
// High-Craft Renderer & Custom Softbox Photo-Studio Environment
// ---------------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: true,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
host.appendChild(renderer.domElement);

const scene = new THREE.Scene();

/** Build a clean luxury product-photography softbox environment for crisp Fresnel reflections. */
function buildStudioEnvironment(darkMode: boolean): THREE.Texture {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(darkMode ? 0x0e1014 : 0xdad5cc);

  const addPanel = (
    w: number,
    h: number,
    color: number,
    intensity: number,
    pos: [number, number, number],
    look: [number, number, number] = [0, 0, 0],
  ) => {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity) });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(...pos);
    mesh.lookAt(...look);
    envScene.add(mesh);
  };

  // Large overhead hero softbox (creates that iconic glossy horizontal highlight across polycarbonate!)
  addPanel(14, 5.5, 0xfffaf2, darkMode ? 3.8 : 2.8, [0.8, 7.5, 4.2]);
  // Warm key strip on right-front
  addPanel(4.5, 9.0, 0xffe9cf, darkMode ? 2.6 : 1.9, [8.0, 2.5, 6.0]);
  // Cool architectural fill strip on left
  addPanel(5.0, 9.0, 0xcbe0ff, darkMode ? 1.8 : 1.6, [-8.5, 1.5, 4.5]);
  // Crisp amber rim strip behind to outline transparent edges
  addPanel(12, 3.0, 0xffd2a1, darkMode ? 3.2 : 2.1, [0.0, 3.2, -8.0]);
  // Subtle lower bounce strip so bottom head bridge & brass spring catch soft light
  addPanel(12, 6.0, darkMode ? 0x3b3834 : 0xede7dc, darkMode ? 1.4 : 1.1, [0, -6.5, 3.0]);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(envScene, 0.032);
  pmrem.dispose();
  return rt.texture;
}

let envTex = buildStudioEnvironment(true);
scene.environment = envTex;

// Telephoto 26-deg lens -> authentic industrial product photography perspective (zero wide-angle bloat!)
const camera = new THREE.PerspectiveCamera(26, window.innerWidth / window.innerHeight, 0.05, 50);
camera.position.set(1.42, 0.78, 3.32);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.minDistance = 1.15;
controls.maxDistance = 7.5;
controls.target.set(0.08, -0.02, 0);

// Sculpted Studio 3-Point Rig
const keyLight = new THREE.DirectionalLight(0xfff5e8, 2.35);
keyLight.position.set(2.8, 3.8, 4.2);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
keyLight.shadow.bias = -0.0004;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xcfe0f5, 0.95);
fillLight.position.set(-3.6, 1.4, 2.6);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xffcf99, 1.45);
rimLight.position.set(0.6, -1.8, -3.4);
scene.add(rimLight);

const underFill = new THREE.DirectionalLight(0xffe6cc, 0.55);
underFill.position.set(0, -3.5, 1.8);
scene.add(underFill);

const ambientLight = new THREE.AmbientLight(0xffffff, 0.24);
scene.add(ambientLight);

// Subtle floating studio contact shadow plane beneath cassette
function makeContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(256, 128, 12, 256, 128, 230);
  g.addColorStop(0.0, "rgba(0, 0, 0, 0.52)");
  g.addColorStop(0.45, "rgba(0, 0, 0, 0.20)");
  g.addColorStop(1.0, "rgba(0, 0, 0, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);
  const t = new THREE.CanvasTexture(c);
  t.needsUpdate = true;
  return t;
}
const shadowPlane = new THREE.Mesh(
  new THREE.PlaneGeometry(2.75, 1.15),
  new THREE.MeshBasicMaterial({
    map: makeContactShadowTexture(),
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  }),
);
shadowPlane.rotation.x = -Math.PI * 0.5;
shadowPlane.position.set(0, -0.78, 0);
scene.add(shadowPlane);

// ---------------------------------------------------------------------------
// Tactile Archival Cotton-Paper Sticker Texture (1200 x 526 matching 87.6 x 38.4 mm)
// ---------------------------------------------------------------------------
const labelCanvas = document.createElement("canvas");
labelCanvas.width = 1200;
labelCanvas.height = 526;
const labelCtx = labelCanvas.getContext("2d")!;
const labelTex = new THREE.CanvasTexture(labelCanvas);
labelTex.colorSpace = THREE.SRGBColorSpace;
labelTex.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
// glTF 2.0 UV origin is top-left (Blender exporter flips V), so flipY must be false!
labelTex.flipY = false;

// Subtle cotton paper bump texture so light grazes naturally across the matte paper sticker
function makePaperBumpTexture(): THREE.CanvasTexture {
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
  return t;
}
const paperBumpTex = makePaperBumpTexture();

let currentTitle = "晴天";
let currentArtist = "周杰伦";
let currentCode = "NO.01";
let currentCoverImg: HTMLImageElement | null = null;
let currentAccent = "#9e6b43";

function extractAccentColor(img: HTMLImageElement): string {
  try {
    const c = document.createElement("canvas");
    c.width = 16;
    c.height = 16;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0, 16, 16);
    const d = ctx.getImageData(0, 0, 16, 16).data;
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      if (lum > 38 && lum < 218) {
        r += d[i]; g += d[i + 1]; b += d[i + 2]; n += 1;
      }
    }
    if (n > 0) {
      // Muted editorial desaturation so accent always looks tasteful, never neon
      const avgR = r / n, avgG = g / n, avgB = b / n;
      const gray = 0.3 * avgR + 0.59 * avgG + 0.11 * avgB;
      const mr = Math.round(gray + (avgR - gray) * 0.72);
      const mg = Math.round(gray + (avgG - gray) * 0.72);
      const mb = Math.round(gray + (avgB - gray) * 0.72);
      return `rgb(${mr}, ${mg}, ${mb})`;
    }
  } catch {
    /* ignore CORS */
  }
  return "#9e6b43";
}

function drawLabelSticker() {
  const ctx = labelCtx;
  const W = labelCanvas.width;   // 1200 -> 87.6 mm
  const H = labelCanvas.height;  // 526  -> 38.4 mm

  // Crisp archival cotton-paper outer border frame (14 px)
  ctx.fillStyle = "#f2ede3";
  ctx.fillRect(0, 0, W, H);

  // Full-bleed Album Cover Art filling almost the entire sticker (~92% of surface!)
  const pad = 12;
  const artW = W - pad * 2;
  const artH = H - pad * 2;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(pad, pad, artW, artH, 10);
  ctx.clip();

  if (currentCoverImg && currentCoverImg.complete && currentCoverImg.naturalWidth > 0) {
    const iw = currentCoverImg.naturalWidth;
    const ih = currentCoverImg.naturalHeight;
    // Aspect-fill crop centered slightly upper-middle so the richest part of the cover sits cleanly in view
    const targetAspect = artW / artH;
    const imgAspect = iw / ih;
    let sx = 0, sy = 0, sw = iw, sh = ih;
    if (imgAspect < targetAspect) {
      sh = iw / targetAspect;
      sy = (ih - sh) * 0.34;
    } else {
      sw = ih * targetAspect;
      sx = (iw - sw) * 0.5;
    }
    ctx.drawImage(currentCoverImg, sx, sy, sw, sh, pad, pad, artW, artH);
  } else {
    // Rich editorial fallback artwork when no album art is loaded yet
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0.0, "#211d1a");
    g.addColorStop(0.45, "#594131");
    g.addColorStop(1.0, "#a6764c");
    ctx.fillStyle = g;
    ctx.fillRect(pad, pad, artW, artH);
    ctx.strokeStyle = "rgba(255, 248, 236, 0.16)";
    ctx.lineWidth = 2;
    for (const r of [140, 220, 310, 410]) {
      ctx.beginPath();
      ctx.arc(W * 0.72, H * 0.25, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Subtle top editorial vignette scrim ONLY for razor-sharp white typography legibility (keeps cover vivid!)
  const topScrim = ctx.createLinearGradient(0, pad, 0, 218);
  topScrim.addColorStop(0.0, "rgba(10, 10, 12, 0.54)");
  topScrim.addColorStop(0.65, "rgba(10, 10, 12, 0.28)");
  topScrim.addColorStop(1.0, "rgba(10, 10, 12, 0.44)");
  ctx.fillStyle = topScrim;
  ctx.fillRect(pad, pad, artW, 206);

  // Subtle scrim over side wings & bottom micro-strip so micro-typography stays legible on bright covers
  const sideScrim = ctx.createLinearGradient(0, 212, 0, H);
  sideScrim.addColorStop(0.0, "rgba(10, 10, 12, 0.22)");
  sideScrim.addColorStop(1.0, "rgba(10, 10, 12, 0.58)");
  ctx.fillStyle = sideScrim;
  ctx.fillRect(pad, 212, artW, H - 212);

  // Tactile matte cotton-paper print grain over artwork
  ctx.fillStyle = "rgba(255, 250, 240, 0.032)";
  for (let i = 0; i < 850; i += 1) {
    const gx = (i * 137) % W;
    const gy = (i * 73) % H;
    ctx.fillRect(gx, gy, (i % 3) + 1, 1);
  }

  // Clean restrained editorial typography inside top chamfer-safe band (x = 92 .. 1108, y = 26 .. 204)
  ctx.shadowColor = "rgba(0, 0, 0, 0.55)";
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 2;

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(255, 250, 242, 0.72)";
  ctx.font = '600 13px ui-monospace, "Cascadia Mono", Consolas, monospace';
  ctx.fillText(`ARCHIVE EDITION  ·  ${currentCode}  ·  CrO₂`, 92, 54);

  // Song Title (crisp white editorial headline)
  ctx.fillStyle = "#fbf8f2";
  let titleSize = 48;
  ctx.font = `700 ${titleSize}px "MiSans", "PingFang SC", "Microsoft YaHei", sans-serif`;
  while (titleSize > 24 && ctx.measureText(currentTitle).width > 820) {
    titleSize -= 2;
    ctx.font = `700 ${titleSize}px "MiSans", "PingFang SC", "Microsoft YaHei", sans-serif`;
  }
  ctx.fillText(currentTitle || "未命名曲目", 92, 122);

  // Author / Artist right beneath title
  ctx.fillStyle = "rgba(255, 246, 232, 0.86)";
  let artistSize = 25;
  ctx.font = `500 ${artistSize}px "MiSans", "PingFang SC", "Microsoft YaHei", sans-serif`;
  while (artistSize > 17 && ctx.measureText(currentArtist).width > 760) {
    artistSize -= 1;
    ctx.font = `500 ${artistSize}px "MiSans", "PingFang SC", "Microsoft YaHei", sans-serif`;
  }
  ctx.fillText(currentArtist || "未知作者", 92, 168);

  // Compact translucent upper-right Side A / C-60 badge (minimal footprint so cover stays dominant!)
  ctx.shadowBlur = 8;
  ctx.textAlign = "right";
  ctx.fillStyle = "#fbf8f2";
  ctx.font = '700 44px "MiSans", system-ui, sans-serif';
  ctx.fillText("A", 1106, 94);
  ctx.fillStyle = "rgba(255, 248, 238, 0.78)";
  ctx.font = '600 13px ui-monospace, Consolas, monospace';
  ctx.fillText("SIDE · C-60", 1106, 122);

  // Delicate micro-labels on left/right wings flanking the viewing window
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255, 250, 242, 0.84)";
  ctx.font = '700 14px ui-monospace, Consolas, monospace';
  ctx.fillText("◀  PLAY", 80, 326);
  ctx.fillStyle = "rgba(255, 250, 242, 0.56)";
  ctx.font = '600 11px ui-monospace, Consolas, monospace';
  ctx.fillText("STEREO", 80, 352);

  ctx.fillStyle = "rgba(255, 250, 242, 0.84)";
  ctx.font = '700 15px ui-monospace, Consolas, monospace';
  ctx.fillText("TYPE II", W - 80, 326);
  ctx.fillStyle = "rgba(255, 250, 242, 0.56)";
  ctx.font = '600 11px ui-monospace, Consolas, monospace';
  ctx.fillText("70µs EQ", W - 80, 352);

  // Bottom micro-ticks below viewing window (clean crisp white hairline)
  ctx.shadowBlur = 4;
  const tickY = 472;
  ctx.strokeStyle = "rgba(255, 250, 242, 0.55)";
  ctx.lineWidth = 1.4;
  for (let i = 0; i <= 20; i += 1) {
    const tx = 210 + (W - 420) * (i / 20);
    const major = i % 5 === 0;
    ctx.beginPath();
    ctx.moveTo(tx, tickY);
    ctx.lineTo(tx, tickY + (major ? 10 : 5));
    ctx.stroke();
    if (major) {
      ctx.fillStyle = "rgba(255, 250, 242, 0.78)";
      ctx.font = '600 11px ui-monospace, Consolas, monospace';
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(String(100 - i * 5), tx, tickY + 13);
    }
  }

  ctx.fillStyle = "rgba(255, 250, 242, 0.62)";
  ctx.font = '600 11px ui-monospace, Consolas, monospace';
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("IEC 60094", 28, 492);
  ctx.textAlign = "right";
  ctx.fillText("4.76 cm/s", W - 28, 492);

  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;
  ctx.restore();

  // Crisp subtle paper rim around viewing window cutout so die-cut edge looks tactile
  ctx.strokeStyle = "rgba(242, 237, 227, 0.75)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(152, 214, 896, 246, 62);
  ctx.stroke();

  labelTex.needsUpdate = true;
}

drawLabelSticker();

// ---------------------------------------------------------------------------
// Laser-Etched Optical Window Gauge Texture (for Window_Lens_Front)
// ---------------------------------------------------------------------------
function makeWindowScaleTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 310;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, c.width, c.height);

  // Subtle etched translucent white gauge markings right across the center viewing glass
  ctx.strokeStyle = "rgba(255, 250, 240, 0.58)";
  ctx.fillStyle = "rgba(255, 250, 240, 0.68)";
  ctx.lineWidth = 2;

  const yLine = 155;
  ctx.beginPath();
  ctx.moveTo(46, yLine);
  ctx.lineTo(466, yLine);
  ctx.stroke();

  const marks = [
    { x: 56, label: "100" },
    { x: 156, label: "" },
    { x: 256, label: "50" },
    { x: 356, label: "" },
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
  for (const m of marks) {
    if (m.label) ctx.fillText(m.label, m.x, yLine - 24);
  }
  // Center direction indicator triangle
  ctx.beginPath();
  ctx.moveTo(246, yLine + 38);
  ctx.lineTo(266, yLine + 38);
  ctx.lineTo(256, yLine + 24);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
const windowScaleTex = makeWindowScaleTexture();

// ---------------------------------------------------------------------------
// Realistic Anisotropic Concentric Magnetic Tape Texture (for Tape_Pack Faces)
// ---------------------------------------------------------------------------
function makeTapeRingsTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  for (let x = 0; x < 512; x += 1) {
    const u = x / 511;
    // Fine wound-layer micro-grooves + subtle depth shading near inner hub & outer rim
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
  return tex;
}
const tapeRingsTex = makeTapeRingsTexture();

// ---------------------------------------------------------------------------
// Dynamic Physical Magnetic Tape Ribbon (Exact CCW Outer Tangents, 3.81 mm wide)
// ---------------------------------------------------------------------------
const ribbonMat = new THREE.MeshPhysicalMaterial({
  color: 0x261710,
  roughness: 0.28,
  metalness: 0.12,
  clearcoat: 0.45,
  clearcoatRoughness: 0.22,
  side: THREE.DoubleSide,
});
const ribbonGeom = new THREE.BufferGeometry();
const ribbonMesh = new THREE.Mesh(ribbonGeom, ribbonMat);
ribbonMesh.name = "Dynamic_Tape_Ribbon";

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

function updateDynamicRibbon(rL: number, rR: number) {
  const pts: Array<[number, number]> = [];
  const pushArc = (cx: number, cy: number, r: number, a0: number, a1: number, steps: number) => {
    for (let i = 0; i <= steps; i += 1) {
      const a = a0 + (a1 - a0) * (i / steps);
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  };

  const rRol = ROLLER_GROOVE_R;
  // 1. Left Reel (-HUB_X, HUB_Y, rL) outer-left tangent -> Left Roller (-ROLLER_X, ROLLER_Y, rRol)
  const nL = externalTangentAngle(-HUB_X, HUB_Y, rL, -ROLLER_X, ROLLER_Y, rRol, -1);
  // Subtle wrap anchor slightly behind left tangent so ribbon merges seamlessly into left tape pack
  pushArc(-HUB_X, HUB_Y, rL + 0.0005, nL - 0.18, nL, 4);

  // Normalize nL into (0, 2*pi) around ~pi (left side) and wrap CCW down to bottom of Left Roller (~3*pi/2)
  let aRolL0 = ((nL % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const aRolL1 = Math.PI * 1.44; // bottom-right exit toward inner guide post
  if (aRolL0 > aRolL1) aRolL0 -= Math.PI * 2;
  pushArc(-ROLLER_X, ROLLER_Y, rRol, aRolL0, aRolL1, 10);

  // 2. Smooth pass under Left Guide Post -> straight horizontal across Bottom Head Bay (over Felt Pad!)
  pts.push([-POST_X, POST_Y - POST_R]);
  pts.push([-29.0 * MM, HEAD_TAPE_Y]);
  pts.push([0.0, HEAD_TAPE_Y]);
  pts.push([+29.0 * MM, HEAD_TAPE_Y]);
  pts.push([+POST_X, POST_Y - POST_R]);

  // 3. Right Roller (+ROLLER_X, ROLLER_Y, rRol) CCW wrap -> Right Reel (+HUB_X, HUB_Y, rR) outer-right tangent
  const nR = externalTangentAngle(+HUB_X, HUB_Y, rR, +ROLLER_X, ROLLER_Y, rRol, +1);
  let aRolR1 = ((nR % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  if (aRolR1 > Math.PI) aRolR1 -= Math.PI * 2; // near 0 rad
  const aRolR0 = -Math.PI * 0.44; // bottom-left entry from right guide post
  pushArc(+ROLLER_X, ROLLER_Y, rRol, aRolR0, aRolR1, 10);

  // Merge seamlessly into right tape pack
  pushArc(+HUB_X, HUB_Y, rR + 0.0005, nR, nR + 0.18, 4);

  const halfW = TAPE_W * 0.49;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < pts.length; i += 1) {
    const [x, y] = pts[i];
    positions.push(x, y, -halfW);
    positions.push(x, y, +halfW);
    if (i < pts.length - 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  ribbonGeom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  ribbonGeom.setIndex(indices);
  ribbonGeom.computeVertexNormals();
}

// ---------------------------------------------------------------------------
// Cassette Model References & Luxury Shell Finishes
// ---------------------------------------------------------------------------
let cassetteRoot: THREE.Object3D | null = null;
let hubL: THREE.Object3D | null = null;
let hubR: THREE.Object3D | null = null;
let packL: THREE.Object3D | null = null;
let packR: THREE.Object3D | null = null;
const packLMeshes: THREE.Mesh[] = [];
const packRMeshes: THREE.Mesh[] = [];
let rollerL: THREE.Object3D | null = null;
let rollerR: THREE.Object3D | null = null;

const shellGlossyMeshes: THREE.Mesh[] = [];
const shellMatteMeshes: THREE.Mesh[] = [];
const windowLensMeshes: THREE.Mesh[] = [];
const internalRibMeshes: THREE.Mesh[] = [];

type ShellStyle = "smoke" | "clear" | "champagne" | "studio";
let currentShellStyle: ShellStyle = "smoke";

function applyShellStyle(style: ShellStyle) {
  currentShellStyle = style;

  const glossyMat = new THREE.MeshPhysicalMaterial(
    style === "smoke"
      ? {
          color: 0x1a1e24,
          roughness: 0.07,
          metalness: 0.04,
          transparent: true,
          opacity: 0.42,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
          ior: 1.58,
          reflectivity: 0.96,
          envMapIntensity: 1.85,
          depthWrite: false,
        }
      : style === "clear"
        ? {
            color: 0xeaf0f6,
            roughness: 0.06,
            metalness: 0.0,
            transparent: true,
            opacity: 0.25,
            clearcoat: 1.0,
            clearcoatRoughness: 0.04,
            ior: 1.56,
            reflectivity: 0.95,
            envMapIntensity: 1.75,
            depthWrite: false,
          }
        : style === "champagne"
          ? {
              color: 0xdccbb2,
              roughness: 0.26,
              metalness: 0.08,
              transparent: true,
              opacity: 0.58,
              clearcoat: 0.55,
              clearcoatRoughness: 0.18,
              ior: 1.52,
              envMapIntensity: 1.35,
              depthWrite: false,
            }
          : {
              // studio matte obsidian (opaque classic Nakamichi / Sony Metal Master shell!)
              color: 0x1b1c1f,
              roughness: 0.34,
              metalness: 0.08,
              transparent: false,
              opacity: 1.0,
              clearcoat: 0.35,
              clearcoatRoughness: 0.26,
              envMapIntensity: 1.25,
              depthWrite: true,
            },
  );

  const matteMat = new THREE.MeshPhysicalMaterial(
    style === "smoke"
      ? {
          color: 0x14171c,
          roughness: 0.24,
          metalness: 0.05,
          transparent: true,
          opacity: 0.58,
          clearcoat: 0.65,
          clearcoatRoughness: 0.14,
          envMapIntensity: 1.5,
          depthWrite: false,
        }
      : style === "clear"
        ? {
            color: 0xdde4ec,
            roughness: 0.22,
            metalness: 0.0,
            transparent: true,
            opacity: 0.36,
            clearcoat: 0.75,
            clearcoatRoughness: 0.12,
            envMapIntensity: 1.45,
            depthWrite: false,
          }
        : style === "champagne"
          ? {
              color: 0xd0bc9e,
              roughness: 0.38,
              metalness: 0.12,
              transparent: true,
              opacity: 0.74,
              clearcoat: 0.35,
              clearcoatRoughness: 0.24,
              envMapIntensity: 1.2,
              depthWrite: false,
            }
          : {
              color: 0x141518,
              roughness: 0.46,
              metalness: 0.1,
              transparent: false,
              opacity: 1.0,
              clearcoat: 0.2,
              clearcoatRoughness: 0.32,
              envMapIntensity: 1.15,
              depthWrite: true,
            },
  );

  const ribMat = new THREE.MeshPhysicalMaterial({
    color: style === "smoke" || style === "studio" ? 0x262a30 : style === "champagne" ? 0xc2ae90 : 0xcbd3dc,
    roughness: 0.34,
    metalness: 0.05,
    transparent: style !== "studio",
    opacity: style === "clear" ? 0.42 : style === "smoke" ? 0.56 : 0.72,
    envMapIntensity: 1.2,
    depthWrite: style === "studio",
  });

  const lensMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.03,
    metalness: 0.0,
    transparent: true,
    opacity: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    ior: 1.5,
    envMapIntensity: 2.0,
    depthWrite: false,
  });

  for (const m of shellGlossyMeshes) {
    m.material = glossyMat;
    m.renderOrder = 3;
  }
  for (const m of shellMatteMeshes) {
    m.material = matteMat;
    m.renderOrder = 4;
  }
  for (const m of internalRibMeshes) {
    m.material = ribMat;
    m.renderOrder = 1;
  }
  for (const m of windowLensMeshes) {
    m.material = lensMat;
    m.renderOrder = 5;
  }
}

// ---------------------------------------------------------------------------
// Load Blender IEC 60094 Asset (`real-cassette.glb`)
// ---------------------------------------------------------------------------
const loader = new GLTFLoader();
loader.load(
  `/assets/real-cassette.glb?v=${Date.now()}`,
  (gltf) => {
    cassetteRoot = gltf.scene;
    cassetteRoot.add(ribbonMesh);

    // Subtle floating laser-etched gauge overlay seated right on the front central viewing lens
    const scalePlane = new THREE.Mesh(
      new THREE.PlaneGeometry(24.2 * MM, 14.4 * MM),
      new THREE.MeshBasicMaterial({
        map: windowScaleTex,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
    );
    scalePlane.position.set(0, HUB_Y, (4.3 - 0.52) * MM);
    scalePlane.renderOrder = 6;
    cassetteRoot.add(scalePlane);

    cassetteRoot.traverse((obj) => {
      const name = obj.name || "";
      if (name === "Hub_L") hubL = obj;
      else if (name === "Hub_R") hubR = obj;
      else if (name === "Tape_Pack_L") packL = obj;
      else if (name === "Tape_Pack_R") packR = obj;
      else if (name === "Guide_Roller_L") rollerL = obj;
      else if (name === "Guide_Roller_R") rollerR = obj;

      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = false;
      obj.receiveShadow = false;

      if (name === "Cassette_Label_Front") {
        obj.material = new THREE.MeshStandardMaterial({
          map: labelTex,
          bumpMap: paperBumpTex,
          bumpScale: 0.0022,
          roughness: 0.88,
          metalness: 0.0,
          envMapIntensity: 0.55,
        });
        obj.renderOrder = 2;
      } else if (name.startsWith("Tape_Pack_") && name.endsWith("_Face")) {
        if (name.startsWith("Tape_Pack_L")) packLMeshes.push(obj);
        else packRMeshes.push(obj);
        obj.material = new THREE.MeshPhysicalMaterial({
          map: tapeRingsTex,
          color: 0xffffff,
          roughness: 0.56,
          metalness: 0.08,
          clearcoat: 0.18,
          clearcoatRoughness: 0.35,
          envMapIntensity: 1.0,
        });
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
      } else if (name.startsWith("Window_Lens_")) {
        windowLensMeshes.push(obj);
      } else if (
        name === "Shell_Front_Bezel" ||
        name.startsWith("Head_Bridge_") ||
        name === "Shell_Grip_Details"
      ) {
        shellMatteMeshes.push(obj);
      } else if (
        name.startsWith("Shell_Front_Base") ||
        name.startsWith("Shell_Back") ||
        name.startsWith("Shell_Wall_") ||
        name.startsWith("Spindle_Collar_")
      ) {
        shellGlossyMeshes.push(obj);
      } else if (name === "Internal_Rib_Cage") {
        internalRibMeshes.push(obj);
      } else if (name === "Shell_Parting_Seam") {
        obj.material = new THREE.MeshStandardMaterial({
          color: 0x0b0c0e,
          roughness: 0.55,
          metalness: 0.15,
        });
      } else if (name.startsWith("Slip_Sheet_")) {
        obj.material = new THREE.MeshPhysicalMaterial({
          color: 0x16181c,
          roughness: 0.48,
          metalness: 0.06,
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
        });
        obj.renderOrder = 1;
      } else if (name === "Copper_Leaf_Spring") {
        obj.material = new THREE.MeshStandardMaterial({
          color: 0xd9924c,
          roughness: 0.20,
          metalness: 0.96,
          envMapIntensity: 1.9,
        });
      } else if (name === "Head_Bay_Shield") {
        obj.material = new THREE.MeshStandardMaterial({
          color: 0x9aa2ac,
          roughness: 0.26,
          metalness: 0.94,
          envMapIntensity: 1.75,
        });
      } else if (name === "Screws_Steel" || name.endsWith("_Pin")) {
        obj.material = new THREE.MeshStandardMaterial({
          color: 0xd5d9df,
          roughness: 0.18,
          metalness: 0.96,
          envMapIntensity: 1.95,
        });
      } else if (name === "Screws_CrossSlot") {
        obj.material = new THREE.MeshStandardMaterial({
          color: 0x101215,
          roughness: 0.78,
          metalness: 0.3,
        });
      } else if (name === "Felt_Pressure_Pad") {
        obj.material = new THREE.MeshStandardMaterial({
          color: 0x2a2725,
          roughness: 0.98,
          metalness: 0.0,
        });
      } else if (name === "Hub_L" || name === "Hub_R" || name.endsWith("_Collar") || name.startsWith("Guide_Roller_")) {
        obj.material = new THREE.MeshStandardMaterial({
          color: 0xf4f0e6,
          roughness: 0.30,
          metalness: 0.02,
          envMapIntensity: 0.95,
        });
      } else if (name.endsWith("_Clip")) {
        // Dieter Rams / Braun signature burnt-terracotta clamp clip!
        obj.material = new THREE.MeshStandardMaterial({
          color: 0xc9522a,
          roughness: 0.36,
          metalness: 0.04,
        });
      }
    });

    applyShellStyle(currentShellStyle);
    scene.add(cassetteRoot);
    syncTapeState();
    statusEl.textContent = "已加载 Blender 5.3 原创 IEC 60094 磁带（100.4×63.8×12.1mm · 41个精密零件）";
  },
  undefined,
  (err) => {
    console.error("Failed to load real-cassette.glb", err);
    statusEl.textContent = "加载 real-cassette.glb 失败，请检查控制台。";
  },
);

// ---------------------------------------------------------------------------
// Area-Conserving Real-Time Tape Transfer Physics
// ---------------------------------------------------------------------------
let progress = 0.24;
let playing = true;
let fastMode = false;
let angleL = 0.3;
let angleR = 1.6;
let rollerAngle = 0;

const slider = document.getElementById("progress-slider") as HTMLInputElement;
const readoutPct = document.getElementById("readout-pct")!;
const readoutRadii = document.getElementById("readout-radii")!;

function computeRadii(p: number): [number, number] {
  const t = Math.max(0, Math.min(1, p));
  const area = FULL_R * FULL_R - EMPTY_R * EMPTY_R;
  const rL = Math.sqrt(EMPTY_R * EMPTY_R + area * (1 - t));
  const rR = Math.sqrt(EMPTY_R * EMPTY_R + area * t);
  return [rL, rR];
}

function syncTapeState() {
  const [rL, rR] = computeRadii(progress);
  // Drive Blender GPU Shape Keys ('Empty' morph target) so ONLY outer radius contracts/grows
  // while inner radius stays locked permanently to the white hub outer wall (10.65 mm)!
  const wL = Math.max(0, Math.min(1, (FULL_R - rL) / (FULL_R - EMPTY_R)));
  const wR = Math.max(0, Math.min(1, (FULL_R - rR) / (FULL_R - EMPTY_R)));
  for (const m of packLMeshes) {
    if (m.morphTargetInfluences && m.morphTargetInfluences.length > 0) {
      m.morphTargetInfluences[0] = wL;
    }
  }
  for (const m of packRMeshes) {
    if (m.morphTargetInfluences && m.morphTargetInfluences.length > 0) {
      m.morphTargetInfluences[0] = wR;
    }
  }
  if (hubL) hubL.rotation.z = angleL;
  if (hubR) hubR.rotation.z = angleR;
  if (packL) packL.rotation.z = angleL;
  if (packR) packR.rotation.z = angleR;
  if (rollerL) rollerL.rotation.z = rollerAngle;
  if (rollerR) rollerR.rotation.z = rollerAngle;
  updateDynamicRibbon(rL, rR);

  slider.value = String(Math.round(progress * 1000));
  readoutPct.textContent = `${(progress * 100).toFixed(1)}%`;
  readoutRadii.textContent = `L: ${(rL / MM).toFixed(1)}mm · R: ${(rR / MM).toFixed(1)}mm`;
}

// ---------------------------------------------------------------------------
// Smooth Camera Presets (Product Photography Framing)
// ---------------------------------------------------------------------------
let camAnimTargetPos: THREE.Vector3 | null = null;
let camAnimTargetLook: THREE.Vector3 | null = null;

const CAM_PRESETS: Record<string, { pos: [number, number, number]; look: [number, number, number] }> = {
  iso:   { pos: [1.42, 0.78, 3.32],  look: [0.08, -0.02, 0] },
  front: { pos: [0.0, 0.02, 3.55],   look: [0.08, 0.0, 0] },
  head:  { pos: [0.22, -1.65, 1.85], look: [0.0, -0.52, 0] },
  back:  { pos: [-1.18, 0.56, -3.38], look: [-0.06, 0.0, 0] },
};

function goCam(key: string) {
  const p = CAM_PRESETS[key];
  if (!p) return;
  camAnimTargetPos = new THREE.Vector3(...p.pos);
  camAnimTargetLook = new THREE.Vector3(...p.look);
  document.querySelectorAll<HTMLButtonElement>("[data-cam]").forEach((btn) => {
    btn.setAttribute("aria-pressed", String(btn.dataset.cam === key));
  });
}

controls.addEventListener("start", () => {
  camAnimTargetPos = null;
  camAnimTargetLook = null;
});

// ---------------------------------------------------------------------------
// UI Controls Wiring
// ---------------------------------------------------------------------------
const btnPlay = document.getElementById("btn-play") as HTMLButtonElement;
const btnSpeed = document.getElementById("btn-speed") as HTMLButtonElement;
const btnStudio = document.getElementById("btn-studio") as HTMLButtonElement;
const inTitle = document.getElementById("in-title") as HTMLInputElement;
const inArtist = document.getElementById("in-artist") as HTMLInputElement;
const btnFetchSong = document.getElementById("btn-fetch-song") as HTMLButtonElement;
const inCoverFile = document.getElementById("in-cover-file") as HTMLInputElement;

btnPlay.addEventListener("click", () => {
  playing = !playing;
  btnPlay.textContent = playing ? "❚❚ 暂停走带" : "▶ 开始走带";
});

btnSpeed.addEventListener("click", () => {
  fastMode = !fastMode;
  btnSpeed.setAttribute("aria-pressed", String(fastMode));
  btnSpeed.textContent = fastMode ? "12× 快进" : "1× 实速";
});

btnStudio.addEventListener("click", () => {
  const dark = document.body.classList.toggle("dark-studio");
  btnStudio.textContent = dark ? "亮棚" : "暗棚";
  envTex.dispose();
  envTex = buildStudioEnvironment(dark);
  scene.environment = envTex;
  ambientLight.intensity = dark ? 0.24 : 0.42;
  shadowPlane.material.opacity = dark ? 0.65 : 0.34;
});

slider.addEventListener("input", () => {
  progress = Number(slider.value) / 1000;
  syncTapeState();
});

document.querySelectorAll<HTMLButtonElement>("[data-shell]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const s = btn.dataset.shell as ShellStyle;
    applyShellStyle(s);
    document.querySelectorAll<HTMLButtonElement>("[data-shell]").forEach((b) => {
      b.setAttribute("aria-pressed", String(b === btn));
    });
  });
});

document.querySelectorAll<HTMLButtonElement>("[data-cam]").forEach((btn) => {
  btn.addEventListener("click", () => goCam(btn.dataset.cam || "iso"));
});

inTitle.addEventListener("input", () => {
  currentTitle = inTitle.value;
  drawLabelSticker();
});
inArtist.addEventListener("input", () => {
  currentArtist = inArtist.value;
  drawLabelSticker();
});

function loadCoverUrl(url: string) {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    currentCoverImg = img;
    currentAccent = extractAccentColor(img);
    drawLabelSticker();
  };
  img.onerror = () => {
    currentCoverImg = null;
    drawLabelSticker();
  };
  img.src = url;
}

inCoverFile.addEventListener("change", () => {
  const file = inCoverFile.files?.[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  loadCoverUrl(url);
});

let cachedTracks: Track[] = [];
let trackCursor = 0;

async function pullRealTrack() {
  try {
    if (!cachedTracks.length) {
      const [radar, daily] = await Promise.all([
        fetchRadarTracks().catch(() => ({ playlistId: 0, tracks: [] as Track[] })),
        fetchDailySongs().catch(() => [] as Track[]),
      ]);
      cachedTracks = [...daily, ...(radar.tracks || [])].filter((t) => Boolean(t.cover));
    }
    if (cachedTracks.length) {
      const t = cachedTracks[trackCursor % cachedTracks.length];
      trackCursor += 1;
      currentTitle = t.name;
      currentArtist = t.artist;
      currentCode = `NO.${String(trackCursor).padStart(2, "0")}`;
      inTitle.value = currentTitle;
      inArtist.value = currentArtist;
      if (t.cover) {
        const cleanUrl = t.cover.includes("param=") ? t.cover : `${t.cover}?param=400y400`;
        loadCoverUrl(cleanUrl);
      } else {
        drawLabelSticker();
      }
      statusEl.textContent = `贴纸已同步曲目：《${t.name}》— ${t.artist}`;
      return;
    }
    statusEl.textContent = "本机 3011 服务未返回曲目，可直接输入文字或上传封面。";
  } catch {
    statusEl.textContent = "未连接 3011 曲库，可手动输入歌名/作者或上传封面。";
  }
}

btnFetchSong.addEventListener("click", () => {
  void pullRealTrack();
});

void pullRealTrack();

// ---------------------------------------------------------------------------
// Animation Loop
// ---------------------------------------------------------------------------
let lastTime = performance.now();
function animate(now: number) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  if (playing) {
    const rate = fastMode ? 0.085 : 0.008;
    progress += rate * dt;
    if (progress >= 1) progress = 0;

    // Real IEC 60094 physics: both reels & rollers spin COUNTER-CLOCKWISE (+Z in Three.js front view)!
    const [rL, rR] = computeRadii(progress);
    const linearSpeed = fastMode ? 2.4 : 0.28;
    angleL += (linearSpeed / Math.max(HUB_R, rL)) * dt;
    angleR += (linearSpeed / Math.max(HUB_R, rR)) * dt;
    rollerAngle += (linearSpeed / ROLLER_GROOVE_R) * dt;
    syncTapeState();
  }

  if (camAnimTargetPos && camAnimTargetLook) {
    const k = 1 - Math.exp(-7.5 * dt);
    camera.position.lerp(camAnimTargetPos, k);
    controls.target.lerp(camAnimTargetLook, k);
    if (camera.position.distanceTo(camAnimTargetPos) < 0.004) {
      camAnimTargetPos = null;
      camAnimTargetLook = null;
    }
  }

  controls.update();
  renderer.render(scene, camera);
}

requestAnimationFrame(animate);

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
