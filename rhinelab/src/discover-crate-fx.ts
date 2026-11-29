/**
 * 「胡桃档案 · 3D 磁带收纳盒」暗房光学投影与老式 VFD 仪器屏引擎 v3
 * 1. 左侧老式琥珀橙 VFD 荧光点阵屏（实时接入主播放音频频谱，局部脏矩形极速重绘）
 * 2. 暗房级克制丁达尔微光光路（柔边高斯衰减 + 空气微尘光丝，无生硬塑料几何圆锥边界，且 excludeFromAO）
 * 3. Analysis OS 精密档案空中投影排版（严格对齐暖白沙滩 ↔ 深海潮水色谱，零重影高锐度大字）
 */
import * as THREE from "three";
import { PLATFORM_META, type DiscoverTrack, type MusicPlatform } from "./providers";

export interface CrateDisplayData {
  id: string;
  platform: MusicPlatform;
  kind: "toplist" | "playlist" | "radar" | "similar";
  indexLabel: string;
  subCode: string;
  title: string;
  subtitle?: string;
  previewTracks: Array<{ name: string; artist: string }>;
  trackCount?: number;
  cover?: string;
  directTracks?: DiscoverTrack[];
}

const PLATFORM_SHORT_CODE: Record<MusicPlatform, string> = {
  netease: "CH-01 · NCM",
  kugou: "CH-02 · KG",
  qq: "CH-03 · QQM",
  spotify: "CH-04 · SPOTIFY",
};

function clipText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) {
    s = s.slice(0, -1);
  }
  return `${s}…`;
}

export interface VfdScreenController {
  texture: THREE.CanvasTexture;
  updateBars: (bands: Float32Array | null, timeSec: number, active: boolean) => void;
  dispose: () => void;
}

/** 1. 生成老式高密度 VFD 琥珀荧光点阵仪器屏 */
export function createVfdScreenController(data: CrateDisplayData, seed = 0): VfdScreenController {
  const w = 512;
  const h = 228;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  const drawStaticBase = () => {
    ctx.fillStyle = "#0b0805";
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = "rgba(38, 25, 13, 0.78)";
    for (let y = 6; y < h - 6; y += 4) {
      for (let x = 6; x < w - 6; x += 4) {
        ctx.fillRect(x, y, 2, 2);
      }
    }

    ctx.font = "600 15px Consolas, 'JetBrains Mono', monospace";
    ctx.fillStyle = "#c2742c";
    ctx.fillText(PLATFORM_SHORT_CODE[data.platform], 24, 34);
    ctx.fillStyle = "#e8be76";
    ctx.textAlign = "right";
    ctx.fillText(data.subCode.slice(0, 10).toUpperCase(), w - 24, 34);
    ctx.textAlign = "left";

    ctx.fillStyle = "rgba(212, 138, 78, 0.45)";
    ctx.fillRect(24, 48, w - 48, 1);

    ctx.save();
    ctx.font = "700 46px Consolas, 'JetBrains Mono', monospace";
    ctx.shadowColor = "rgba(232, 146, 48, 0.52)";
    ctx.shadowBlur = 8;
    ctx.fillStyle = "#f2c678";
    ctx.fillText(data.indexLabel, 22, 114);
    ctx.restore();

    ctx.font = "600 13px Consolas, 'JetBrains Mono', monospace";
    ctx.fillStyle = "#d48a4e";
    const shortKind =
      data.kind === "toplist"
        ? "OFFICIAL ARCHIVE"
        : data.kind === "radar"
          ? "RADAR SELECTION"
          : data.kind === "similar"
            ? "SIMILAR SIGNAL"
            : "CURATED EDITION";
    ctx.fillText(shortKind, 24, 152);
    ctx.fillStyle = "#915b29";
    ctx.fillText("BAY 01-18 · ANALOG", 24, 178);

    ctx.fillStyle = "rgba(6, 4, 2, 0.42)";
    for (let y = 0; y < h; y += 3) ctx.fillRect(0, y, 272, 1);
    for (let x = 0; x < 272; x += 3) ctx.fillRect(x, 0, 1, h);
  };

  drawStaticBase();

  const barSmooth = new Float32Array(12);
  let lastDrawSec = -1;

  const drawBarsOnly = (bands: Float32Array | null, timeSec: number, active: boolean) => {
    ctx.fillStyle = "#0b0805";
    ctx.fillRect(274, 72, 220, 136);

    for (let i = 0; i < 12; i += 1) {
      let target = 0;
      if (bands && bands.length >= 24 && active) {
        const bIdx = Math.min(bands.length - 1, Math.floor(i * 2.2 + 1));
        target = Math.min(1, bands[bIdx] * 1.45);
      } else {
        const wave = 0.22 + 0.30 * Math.abs(Math.sin(timeSec * (active ? 2.2 : 0.65) + i * 0.65 + seed * 1.7));
        target = active ? wave : 0.18 + 0.26 * Math.abs(Math.sin((i + 1) * 1.37 + seed * 2.1));
      }
      barSmooth[i] += (target - barSmooth[i]) * 0.32;
      const litCount = Math.max(1, Math.min(11, Math.round(barSmooth[i] * 11)));
      const bx = 278 + i * 17;
      for (let seg = 0; seg < 11; seg += 1) {
        const by = 194 - seg * 10;
        if (seg < litCount) {
          ctx.fillStyle = seg >= 8 ? "#f6d28b" : seg >= 4 ? "#de913c" : "#a85e1f";
        } else {
          ctx.fillStyle = "rgba(38, 25, 13, 0.65)";
        }
        ctx.fillRect(bx, by, 12, 6);
      }
    }

    ctx.fillStyle = "rgba(6, 4, 2, 0.40)";
    for (let y = 72; y < 208; y += 3) ctx.fillRect(274, y, 220, 1);
  };

  drawBarsOnly(null, 0, false);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  return {
    texture,
    updateBars(bands, timeSec, active) {
      if (timeSec - lastDrawSec < 0.042) return;
      lastDrawSec = timeSec;
      drawBarsOnly(bands, timeSec, active);
      texture.needsUpdate = true;
    },
    dispose() {
      texture.dispose();
    },
  };
}

/** 2. 绘制 1400×520 Analysis OS 精密档案空中投影纹理（暗/浅双主题高对比清晰排版，零赛博杂色） */
function drawHoloCanvas(canvas: HTMLCanvasElement, data: CrateDisplayData, dark: boolean) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, w, h);

  const meta = PLATFORM_META[data.platform];

  // 严格对齐 theme-ui.ts：暗色（深海潮水：象牙白 #ece8df + 焦糖琥珀 #d99b56）；亮色（暖白沙滩：深炭墨 #181a18 + 棕铜 #926638）
  const ink = dark ? "rgba(238, 234, 226, 0.98)" : "rgba(22, 24, 22, 0.94)";
  const inkSoft = dark ? "rgba(212, 222, 230, 0.86)" : "rgba(44, 46, 42, 0.84)";
  const muted = dark ? "rgba(156, 178, 196, 0.78)" : "rgba(116, 108, 96, 0.84)";
  const accent = dark ? "#d99b56" : "#926638";
  const ruleCol = dark ? "rgba(216, 224, 232, 0.28)" : "rgba(28, 30, 26, 0.20)";
  const tickCol = dark ? "rgba(217, 155, 86, 0.65)" : "rgba(146, 102, 56, 0.58)";
  const halo = dark ? "rgba(8, 16, 24, 0.68)" : "rgba(238, 232, 223, 0.72)";

  const padX = 52;

  // 1. 顶部极细精密光学对准十字标与编号行（莱卡/Analysis OS 档案语言，无粗重科幻方框）
  const drawCross = (cx: number, cy: number) => {
    ctx.strokeStyle = tickCol;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx - 7, cy);
    ctx.lineTo(cx + 7, cy);
    ctx.moveTo(cx, cy - 7);
    ctx.lineTo(cx, cy + 7);
    ctx.stroke();
  };
  drawCross(padX - 18, 36);
  drawCross(w - padX + 18, 36);
  drawCross(padX - 18, h - 26);

  ctx.font = "600 17px Consolas, 'JetBrains Mono', monospace";
  ctx.fillStyle = accent;
  ctx.fillText(`ARCHIVE ${data.indexLabel}`, padX, 42);

  ctx.fillStyle = muted;
  ctx.textAlign = "right";
  ctx.fillText(`${meta.shortName}  /  ${data.subCode.toUpperCase()}`, w - padX, 42);
  ctx.textAlign = "left";

  // 2. 主标题：超大清晰锐利中文，微弱衬底轮廓确保无论前景背景都一眼读清
  ctx.save();
  ctx.shadowColor = halo;
  ctx.shadowBlur = dark ? 12 : 6;
  ctx.font = "600 50px 'Microsoft YaHei UI', 'PingFang SC', sans-serif";
  ctx.fillStyle = ink;
  ctx.fillText(clipText(ctx, data.title, w - padX * 2 - 40), padX, 110);
  ctx.restore();

  // 极细 1.5px 渐隐建筑分割标尺线（左侧小段琥珀铜强调）
  ctx.fillStyle = accent;
  ctx.fillRect(padX, 134, 48, 2);
  const ruleGrad = ctx.createLinearGradient(padX + 54, 0, w - padX, 0);
  ruleGrad.addColorStop(0, ruleCol);
  ruleGrad.addColorStop(0.75, dark ? "rgba(216, 224, 232, 0.10)" : "rgba(28, 30, 26, 0.08)");
  ruleGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = ruleGrad;
  ctx.fillRect(padX + 54, 134.5, w - padX * 2 - 54, 1.5);

  // 3. Top 3 曲目或简介（清爽呼吸留白 + 零花哨色块）
  if (data.previewTracks.length > 0) {
    const rows = data.previewTracks.slice(0, 3);
    rows.forEach((tr, idx) => {
      const y = 204 + idx * 84;

      // 首曲仅加一条极克制的左侧竖细标线，不做发光长条
      if (idx === 0) {
        ctx.fillStyle = accent;
        ctx.fillRect(padX, y - 28, 3, 34);
      }

      ctx.font = "700 22px Consolas, 'JetBrains Mono', monospace";
      ctx.fillStyle = idx === 0 ? accent : muted;
      ctx.fillText(String(idx + 1).padStart(2, "0"), padX + 18, y);

      ctx.save();
      ctx.shadowColor = halo;
      ctx.shadowBlur = dark ? 8 : 4;
      ctx.font = `${idx === 0 ? "600" : "500"} 34px 'Microsoft YaHei UI', 'PingFang SC', sans-serif`;
      ctx.fillStyle = idx === 0 ? ink : inkSoft;
      ctx.fillText(clipText(ctx, tr.name, 780), padX + 76, y + 1);
      ctx.restore();

      ctx.font = "500 21px 'Microsoft YaHei UI', 'PingFang SC', sans-serif";
      ctx.fillStyle = muted;
      ctx.textAlign = "right";
      ctx.fillText(clipText(ctx, tr.artist || "未知歌手", 340), w - padX, y);
      ctx.textAlign = "left";

      // 极细行间分隔发丝线
      if (idx < rows.length - 1) {
        ctx.fillStyle = dark ? "rgba(216, 224, 232, 0.09)" : "rgba(28, 30, 26, 0.07)";
        ctx.fillRect(padX + 18, y + 26, w - padX * 2 - 18, 1);
      }
    });
  } else {
    const desc = data.subtitle || "点击收纳盒，将本组馆藏完整载入 3D 磁带阵列";
    ctx.save();
    ctx.shadowColor = halo;
    ctx.shadowBlur = dark ? 8 : 4;
    ctx.font = "500 32px 'Microsoft YaHei UI', 'PingFang SC', sans-serif";
    ctx.fillStyle = inkSoft;
    ctx.fillText(clipText(ctx, desc, w - padX * 2 - 20), padX, 240);
    ctx.restore();
  }

  // 4. 底部极简档案底标
  const countLabel = data.trackCount ? `${data.trackCount} TRACKS` : "ARCHIVED TAPE SET";
  ctx.font = "600 15px Consolas, 'JetBrains Mono', monospace";
  ctx.fillStyle = muted;
  ctx.fillText(`OPTICAL INDEX  ·  ${countLabel}`, padX, h - 22);
  ctx.textAlign = "right";
  ctx.fillStyle = accent;
  ctx.fillText("CLICK TO MOUNT  /  SPACE PREVIEW", w - padX, h - 22);
  ctx.textAlign = "left";
}

/** 3. 暗房级克制丁达尔微光光束 Shader（无硬几何边界，极柔空气雾感） */
const BEAM_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  void main() {
    vUv = uv;
    vNormalView = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const BEAM_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uFocus;
  uniform float uDark;
  uniform vec3 uColorDark;
  uniform vec3 uColorLight;
  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    // vUv.y: 0.0 = 底部镜头微口, 1.0 = 上方空中文字处
    float along = vUv.y;
    vec3 V = normalize(vViewPos);
    vec3 N = normalize(vNormalView);

    // 极柔高斯菲涅尔边界衰减：彻底消除生硬的几何圆锥硬边！
    float facing = abs(dot(N, V));
    float softEdge = pow(facing, 2.45);

    // 纵向柔和能量衰减：镜头口起渐入、中段极柔和空气感、顶部无痕消散
    float entryFade = smoothstep(0.0, 0.14, along);
    float exitFade = pow(1.0 - smoothstep(0.45, 1.0, along), 1.6);
    float coreFalloff = mix(1.0, 0.28, smoothstep(0.05, 0.92, along));

    // 极细腻缓慢向上流动的暗房微尘光丝
    float angle = vUv.x * 6.2831853;
    float ray1 = 0.5 + 0.5 * sin(angle * 4.0 + uTime * 0.45 + along * 2.5);
    float ray2 = noise(vec2(vUv.x * 12.0, along * 5.0 - uTime * 0.32));
    float mist = 0.58 + 0.22 * ray1 + 0.20 * ray2;

    // 微弱漂浮微尘点
    float dust = smoothstep(0.84, 0.98, noise(vec2(vUv.x * 28.0 + uTime * 0.06, along * 14.0 - uTime * 0.45)));

    vec3 baseCol = mix(uColorLight, uColorDark, uDark);
    float baseAlpha = mix(0.065, 0.145, uDark) * mix(0.28, 1.0, uFocus);
    float alpha = softEdge * entryFade * exitFade * coreFalloff * mist * baseAlpha;
    alpha += dust * softEdge * entryFade * exitFade * mix(0.03, 0.08, uDark) * uFocus;

    gl_FragColor = vec4(baseCol, clamp(alpha, 0.0, 0.28));
  }
`;

/** 4. 极锐利零重影空中文字 Shader（聚焦时色散完全归零，仅保留轻微空气呼吸） */
const HOLO_PROJ_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const HOLO_PROJ_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform float uTime;
  uniform float uFocus;
  uniform float uDark;
  varying vec2 vUv;

  void main() {
    // 聚焦时色散彻底归 0，字迹锐利如 Leica 测距仪光学标尺
    float disp = mix(0.0014, 0.0, smoothstep(0.35, 0.95, uFocus));
    vec4 cR = texture2D(uMap, vUv + vec2(disp, 0.0));
    vec4 cG = texture2D(uMap, vUv);
    vec4 cB = texture2D(uMap, vUv - vec2(disp, 0.0));

    float alpha = max(cG.a, max(cR.a, cB.a) * 0.7);
    if (alpha < 0.01) discard;

    vec3 col = vec3(cR.r, cG.g, cB.b);

    // 几乎不可察觉的微弱光学呼吸（绝不闪烁干扰阅读）
    float breath = 0.97 + 0.03 * sin(uTime * 1.4);
    float edgeMask = smoothstep(0.0, 0.02, vUv.x) * smoothstep(1.0, 0.98, vUv.x)
                   * smoothstep(0.0, 0.025, vUv.y) * smoothstep(1.0, 0.975, vUv.y);

    float outAlpha = alpha * edgeMask * mix(0.18, 0.99, smoothstep(0.08, 0.85, uFocus));
    gl_FragColor = vec4(col * breath, clamp(outAlpha, 0.0, 1.0));
  }
`;

export interface CrateHoloRig {
  group: THREE.Group;
  update: (timeSec: number, focus: number) => void;
  setTheme: (dark: boolean) => void;
  dispose: () => void;
}

export function createCrateHoloRig(data: CrateDisplayData, initialDark: boolean): CrateHoloRig {
  const group = new THREE.Group();
  group.name = "CrateHoloRig";
  group.userData.excludeFromAO = true;

  const canvas = document.createElement("canvas");
  canvas.width = 1400;
  canvas.height = 520;
  drawHoloCanvas(canvas, data, initialDark);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;

  // 起点：正面微型光学镜头位置 (X = -0.58, Y = 0.24, Z = 0.50)
  // 终点：收纳盒正上方干净空域 (X = 0.02, Y = 1.24, Z = 0.44)，零遮挡下方 18 盘磁带
  const lensOrigin = new THREE.Vector3(-0.58, 0.24, 0.50);
  const holoCenter = new THREE.Vector3(0.02, 1.24, 0.44);

  const beamDir = new THREE.Vector3().subVectors(holoCenter, lensOrigin);
  const beamLen = beamDir.length();
  const beamMid = new THREE.Vector3().addVectors(lensOrigin, holoCenter).multiplyScalar(0.5);

  const beamGeo = new THREE.CylinderGeometry(0.95, 0.04, beamLen, 44, 1, true);
  beamGeo.scale(1.22, 1.0, 0.34);

  const beamUniforms = {
    uTime: { value: 0 },
    uFocus: { value: 0.2 },
    uDark: { value: initialDark ? 1.0 : 0.0 },
    // 严格统一为温润暖琥珀微光，绝不用廉价赛博青蓝
    uColorDark: { value: new THREE.Color(0xdca25e) },
    uColorLight: { value: new THREE.Color(0x9b7247) },
  };
  const beamMat = new THREE.ShaderMaterial({
    vertexShader: BEAM_VERT,
    fragmentShader: BEAM_FRAG,
    uniforms: beamUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: initialDark ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const beamMesh = new THREE.Mesh(beamGeo, beamMat);
  beamMesh.position.copy(beamMid);
  beamMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), beamDir.clone().normalize());
  beamMesh.renderOrder = 6;
  beamMesh.userData.excludeFromAO = true;
  group.add(beamMesh);

  // 镜头出口极细微暖光晕（克制不刺眼）
  const glintGeo = new THREE.CircleGeometry(0.048, 24);
  const glintMat = new THREE.MeshBasicMaterial({
    color: initialDark ? 0xe8b068 : 0x9b7247,
    transparent: true,
    opacity: initialDark ? 0.42 : 0.22,
    depthWrite: false,
    blending: initialDark ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const glintMesh = new THREE.Mesh(glintGeo, glintMat);
  glintMesh.position.copy(lensOrigin).add(new THREE.Vector3(0, 0, 0.01));
  glintMesh.renderOrder = 7;
  glintMesh.userData.excludeFromAO = true;
  group.add(glintMesh);

  // 上方纯净空中投影平面
  const planeW = 2.66;
  const planeH = 0.99;
  const planeGeo = new THREE.PlaneGeometry(planeW, planeH);
  const planeUniforms = {
    uMap: { value: tex },
    uTime: { value: 0 },
    uFocus: { value: 0.2 },
    uDark: { value: initialDark ? 1.0 : 0.0 },
  };
  const planeMat = new THREE.ShaderMaterial({
    vertexShader: HOLO_PROJ_VERT,
    fragmentShader: HOLO_PROJ_FRAG,
    uniforms: planeUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.NormalBlending,
  });
  const planeMesh = new THREE.Mesh(planeGeo, planeMat);
  planeMesh.position.copy(holoCenter);
  planeMesh.rotation.x = -0.05;
  planeMesh.renderOrder = 8;
  planeMesh.userData.excludeFromAO = true;
  group.add(planeMesh);

  let isDark = initialDark;

  return {
    group,
    update(timeSec, focus) {
      beamUniforms.uTime.value = timeSec;
      beamUniforms.uFocus.value = focus;
      planeUniforms.uTime.value = timeSec;
      planeUniforms.uFocus.value = focus;
      planeMesh.position.y = holoCenter.y + Math.sin(timeSec * 1.15) * 0.008 * focus;
      glintMat.opacity = (isDark ? 0.42 : 0.22) * (0.25 + 0.75 * focus);
    },
    setTheme(dark: boolean) {
      if (dark === isDark) return;
      isDark = dark;
      beamUniforms.uDark.value = dark ? 1.0 : 0.0;
      planeUniforms.uDark.value = dark ? 1.0 : 0.0;
      beamMat.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
      beamMat.needsUpdate = true;
      glintMat.color.setHex(dark ? 0xe8b068 : 0x9b7247);
      glintMat.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
      glintMat.needsUpdate = true;
      drawHoloCanvas(canvas, data, dark);
      tex.needsUpdate = true;
    },
    dispose() {
      tex.dispose();
      beamGeo.dispose();
      beamMat.dispose();
      glintGeo.dispose();
      glintMat.dispose();
      planeGeo.dispose();
      planeMat.dispose();
    },
  };
}
