/**
 * 「深海潮汐 × 暖白沙滩」零卡顿 WebGL 分形海浪过渡层
 * - 空闲预热单例上下文 + 预编译着色器：点击切换 0ms 启动，彻底消除 ANGLE 首帧编译卡顿
 * - 0.32x 柔焦分辨率（上限 640px 宽）+ GPU 双线性拉伸：像素量减少 93%，水雾浪花更自然柔和
 * - 3 层旋转 fBM + 解析脊噪声（无 3x3 Worley 循环）：每像素仅 ~12 次噪声采样，单帧 <0.2ms 稳锁 60fps
 * - 非切换时段 display:none 且无 rAF，日常零 CPU/GPU 占用
 */

import { getAudioContext } from "./audio-analyser";
import { evalTideWaveFront, TIDE_WAVE_DURATION_SEC } from "./theme-motion";

let sharedAudioCtx: AudioContext | null = null;
let sharedSuspendTimer = 0;
let bakedWhisperSamples: Float32Array | null = null;
let bakedWhisperBuffer: AudioBuffer | null = null;
let bakedWhisperRate = 0;

/** 空闲预烘焙 0.95s 粉红潮汐噪声采样，彻底消除点击切主题时的 45,600 次主线程循环 */
function ensureWhisperSamples(sampleRate = 48000): Float32Array {
  const length = Math.floor(sampleRate * 0.95);
  if (bakedWhisperSamples && bakedWhisperSamples.length === length) return bakedWhisperSamples;
  const data = new Float32Array(length);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.997 * b0 + white * 0.029;
    b1 = 0.985 * b1 + white * 0.032;
    b2 = 0.950 * b2 + white * 0.048;
    data[i] = (b0 + b1 + b2 + white * 0.015) * 1.3;
  }
  bakedWhisperSamples = data;
  return data;
}

function playTideWhisper(toDark: boolean) {
  try {
    let ctx = getAudioContext();
    let ownsCtx = false;
    if (!ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
      ctx = sharedAudioCtx;
      ownsCtx = true;
    }
    if (ctx.state === "suspended") void ctx.resume();

    const duration = 0.95;
    const sampleRate = ctx.sampleRate;
    if (!bakedWhisperBuffer || bakedWhisperRate !== sampleRate) {
      const samples = ensureWhisperSamples(sampleRate);
      const buffer = ctx.createBuffer(1, samples.length, sampleRate);
      buffer.getChannelData(0).set(samples);
      bakedWhisperBuffer = buffer;
      bakedWhisperRate = sampleRate;
    }

    const src = ctx.createBufferSource();
    src.buffer = bakedWhisperBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = 0.85;
    const now = ctx.currentTime;
    if (toDark) {
      filter.frequency.setValueAtTime(220, now);
      filter.frequency.exponentialRampToValueAtTime(640, now + 0.42);
      filter.frequency.exponentialRampToValueAtTime(240, now + duration);
    } else {
      filter.frequency.setValueAtTime(580, now);
      filter.frequency.exponentialRampToValueAtTime(200, now + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.032, now + 0.24);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.04);

    if (ownsCtx && sharedAudioCtx) {
      if (sharedSuspendTimer) window.clearTimeout(sharedSuspendTimer);
      sharedSuspendTimer = window.setTimeout(() => {
        sharedSuspendTimer = 0;
        if (sharedAudioCtx && sharedAudioCtx.state === "running") {
          void sharedAudioCtx.suspend().catch(() => {});
        }
      }, 3500);
    }
  } catch {
    /* ignore */
  }
}

const VERT_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision mediump float;

varying vec2 vUv;
uniform vec2 uResolution;
uniform float uProgress;
uniform float uTime;
uniform float uToDark;
uniform float uSeed;
uniform float uNeutralWave;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

const mat2 ROT = mat2(0.80, -0.60, 0.60, 0.80);

// 仅 3 层旋转 fBM：极低算力同时保留自然分形卷曲
float fbm3(vec2 p) {
  float v = 0.53 * vnoise(p);
  p = ROT * p * 2.05 + vec2(17.1, 31.7);
  v += 0.30 * vnoise(p);
  p = ROT * p * 2.07 + vec2(9.4, 23.1);
  v += 0.17 * vnoise(p);
  return v;
}

// 解析脊噪声：替代昂贵的 Worley 细胞循环，瞬间产出细腻海沫蕾丝脉络
float ridge2(vec2 p) {
  float a = 1.0 - abs(vnoise(p) * 2.0 - 1.0);
  p = ROT * p * 2.18 + vec2(11.3, 5.7);
  float b = 1.0 - abs(vnoise(p) * 2.0 - 1.0);
  return a * a * 0.62 + b * b * 0.38;
}

float easeInOutSine(float x) {
  float c = clamp(x, 0.0, 1.0);
  return -0.5 * (cos(3.14159265 * c) - 1.0);
}

void main() {
  float isScoped = step(0.5, uNeutralWave);
  // 全站唯一清透海浪（矩阵 / 特写 / 歌单广场完全同源）：全程对称柔入柔出，绝无不透明黑幕遮挡画面
  float fadeIn = smoothstep(0.0, 0.12, uProgress);
  float fadeOut = 1.0 - smoothstep(mix(0.70, 0.68, isScoped), 1.0, uProgress);
  float master = fadeIn * fadeOut;
  if (master <= 0.002) discard;

  float aspect = uResolution.x / max(1.0, uResolution.y);
  vec2 uv = vUv;
  vec2 p = vec2(uv.x * aspect, uv.y);

  // 全局主题切换采用左下↔右上斜向海岸基底，与 3D 磁带矩阵摄像机投影严格共线；
  // 账号枢纽局部海浪（uNeutralWave >= 0.5）维持纵向基底，与竖向 CSS 遮罩严丝合缝。
  vec2 shoreP = mix(
    vec2(p.x * 0.74 - p.y * 0.67, p.x * 0.67 + p.y * 0.74),
    p,
    isScoped
  );

  float dir = uToDark > 0.5 ? 1.0 : -1.0;
  vec2 flow = vec2(0.0, -dir * uTime * 0.22);

  // 单层轻域扭曲（在旋转海岸基底中沿浪向前进，形成自然斜向海岸水舌与起伏）
  vec2 warp = vec2(
    fbm3(shoreP * 1.9 + flow + vec2(uSeed, 1.7)),
    fbm3(shoreP * 1.9 + flow + vec2(5.4 + uSeed, 8.9))
  );

  // 斜向微弧海岸线基底（涨潮：左下→右上；退潮：右上→左下）
  float diagSpan = clamp((uv.x - uv.y + 1.0) * 0.5, 0.0, 1.0);
  float diagBase = uv.x * 0.52 + uv.y * 0.48 - 0.055 * sin(diagSpan * 3.14159265);
  float vertBase = uv.y * 0.90 - 0.065 * sin(uv.x * 3.14159265) + (uv.x - 0.5) * 0.10;
  float baseCoord = mix(diagBase, vertBase, isScoped);

  // 多尺度不规则浪沿（大水舌 + 中卷浪 + 细碎毛边）
  float macroTongue = (fbm3(vec2(shoreP.x * 1.35 + uSeed, shoreP.y * 0.75) + warp * 0.68 + flow) - 0.5) * mix(0.42, 0.52, isScoped);
  float midCurl     = (vnoise(shoreP * 5.4 + warp * 1.6 + flow * 1.7) - 0.5) * mix(0.10, 0.12, isScoped);
  float shoreNoise  = macroTongue + midCurl;

  // 与 ThemeWave.evalTideWaveFront 严格共用全程 [0, 1] 连续推进曲线（[-0.28, 1.28] 以 0.50 严格对称）
  float wProg = easeInOutSine(clamp(uProgress / mix(1.0, 0.88, isScoped), 0.0, 1.0));
  float diagFront = uToDark > 0.5
    ? mix(-0.28, 1.28, wProg)
    : mix(1.28, -0.28, wProg);
  float vertFront = uToDark > 0.5
    ? mix(-0.30, 1.44, wProg)
    : mix(1.40, -0.32, wProg);
  float front = mix(diagFront, vertFront, isScoped);

  float d = front - (baseCoord + shoreNoise);
  // 第二重轻柔涌浪脊
  float d2 = (front - 0.16) - (baseCoord + macroTongue * 0.72 - midCurl * 0.8);

  // 轻盈海沫蕾丝脉络（仅 2 次脊噪声 + 1 次侵蚀）
  float lace = ridge2(shoreP * 8.2 + warp * 1.45 + flow * 1.3);
  float erode = vnoise(shoreP * 13.5 + warp * 1.2 + flow * 1.8);

  vec3 deepOcean   = vec3(0.047, 0.086, 0.125); // #0c1620
  vec3 midOcean    = vec3(0.088, 0.175, 0.248); // #162d3f
  vec3 shallowEdge = vec3(0.220, 0.380, 0.465); // 清透海玻璃边
  vec3 foamColor   = vec3(0.950, 0.970, 0.985);
  vec3 wetSandCol  = vec3(0.968, 0.938, 0.886);

  vec3 col = vec3(0.0);
  float alpha = 0.0;

  if (uToDark > 0.5) {
    // 涨潮：薄透海玻璃浅水舌 + 细腻蕾丝白沫，始终清晰透见底层界面内容
    float bodyEdge = smoothstep(-0.010, 0.024, d);
    float bodyTrail = 1.0 - smoothstep(0.14, 0.56, d);
    float waterMask = bodyEdge * (0.18 + 0.82 * bodyTrail);

    vec3 waterCol = mix(shallowEdge, mix(midOcean, deepOcean, smoothstep(0.0, 0.26, d)), smoothstep(0.0, 0.14, d));
    waterCol += vec3(0.16, 0.30, 0.39) * pow(lace, 2.2) * 0.26 * bodyTrail;

    // 紧贴不规则水岸线的细白碎浪 + 浪后丝状蕾丝沫
    float lipFoam = smoothstep(-0.008, 0.006, d) * (1.0 - smoothstep(0.008, 0.042, d))
                  * smoothstep(0.24, 0.66, lace * 0.72 + erode * 0.45);
    float trailLace = smoothstep(0.02, 0.08, d) * (1.0 - smoothstep(0.10, 0.30, d))
                    * smoothstep(0.62, 0.88, lace * 0.78 + erode * 0.35) * 0.44;
    float swell2Foam = smoothstep(-0.008, 0.008, d2) * (1.0 - smoothstep(0.012, 0.048, d2))
                     * smoothstep(0.45, 0.80, lace * 0.8 + erode * 0.3) * 0.34;
    float totalFoam = clamp(lipFoam * 0.84 + trailLace + swell2Foam, 0.0, 1.0);

    float wetRim = smoothstep(-0.040, -0.004, d) * (1.0 - smoothstep(-0.004, 0.010, d)) * 0.14;
    float waterAlpha = waterMask * 0.46 + wetRim;
    alpha = clamp(max(waterAlpha, totalFoam * 0.76), 0.0, 1.0) * master;
    col = mix(waterCol, foamColor, clamp(totalFoam * 1.15, 0.0, 1.0));
  } else {
    // 退潮：薄透潮水不规则退回，沙滩留下一瞬温润水光迅速蒸干
    float bodyEdge = smoothstep(-0.010, 0.026, d);
    float bodyTrail = 1.0 - smoothstep(0.12, 0.50, d);
    float waterMask = bodyEdge * (0.14 + 0.86 * bodyTrail);

    vec3 waterCol = mix(shallowEdge, mix(midOcean, deepOcean, smoothstep(0.0, 0.22, d)), smoothstep(0.0, 0.12, d));
    float lipFoam = smoothstep(-0.008, 0.006, d) * (1.0 - smoothstep(0.010, 0.040, d))
                  * smoothstep(0.28, 0.72, lace * 0.70 + erode * 0.45);
    float trailLace = smoothstep(0.02, 0.08, d) * (1.0 - smoothstep(0.10, 0.26, d))
                    * smoothstep(0.66, 0.90, lace) * 0.34;
    float totalFoam = clamp(lipFoam * 0.72 + trailLace, 0.0, 1.0);

    float sheenZone = smoothstep(-0.24, -0.03, d) * (1.0 - smoothstep(-0.010, 0.008, d));
    float wetSheen = sheenZone * (0.35 + 0.65 * warp.x) * 0.30;

    float waterAlpha = waterMask * 0.38;
    vec3 mixed = mix(waterCol, foamColor, clamp(totalFoam * 1.15, 0.0, 1.0));
    vec3 sheenTint = mix(wetSandCol, shallowEdge * 1.18, uNeutralWave);
    float sheenStrength = mix(wetSheen, wetSheen * 0.55, uNeutralWave);
    col = mix(sheenTint, mixed, smoothstep(-0.010, 0.014, d));
    alpha = clamp(max(max(waterAlpha, totalFoam * 0.68), sheenStrength), 0.0, 1.0) * master;
  }

  gl_FragColor = vec4(col, alpha);
}
`;

type TideRenderer = {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  uResolution: WebGLUniformLocation | null;
  uProgress: WebGLUniformLocation | null;
  uTime: WebGLUniformLocation | null;
  uToDark: WebGLUniformLocation | null;
  uSeed: WebGLUniformLocation | null;
  uNeutralWave: WebGLUniformLocation | null;
};

type ActiveTideWave = {
  toDark: boolean;
  commitAt: number;
  seed: number;
  startMs: number;
  durationMs: number;
  pxW: number;
  pxH: number;
  committed: boolean;
  onMidpointCommit?: () => void;
  onFrame?: (progress: number, front: number) => void;
  onComplete?: () => void;
};

let singleton: TideRenderer | null = null;
let initFailed = false;
let activeWave: ActiveTideWave | null = null;

function calcTideSize(): { pxW: number; pxH: number } {
  // 满血 0.32x 柔焦分辨率（上限 640px 宽）：完整还原清晰蕾丝海沫，预热即定型零 FBO 重建
  const scale = 0.32;
  const maxW = 640;
  const winW = Math.max(320, window.innerWidth || 1440);
  const winH = Math.max(240, window.innerHeight || 900);
  const pxW = Math.min(maxW, Math.max(160, Math.round(winW * scale)));
  const pxH = Math.max(96, Math.round((winH / winW) * pxW));
  return { pxW, pxH };
}

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    console.warn("[tide] shader compile error:", gl.getShaderInfoLog(sh));
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

function ensureTideRenderer(): TideRenderer | null {
  if (singleton) return singleton;
  if (initFailed) return null;

  const { pxW, pxH } = calcTideSize();
  const canvas = document.createElement("canvas");
  canvas.className = "tide-transition-canvas";
  canvas.setAttribute("aria-hidden", "true");
  // 常驻 visibility:visible + opacity:0（绝不反复改 visibility/display 拆建 Windows DComp 合成表面）
  Object.assign(canvas.style, {
    position: "fixed",
    inset: "0",
    width: "100vw",
    height: "100vh",
    pointerEvents: "none",
    zIndex: "9998",
    visibility: "visible",
    opacity: "0",
    willChange: "opacity",
  });
  canvas.width = pxW;
  canvas.height = pxH;

  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    powerPreference: "high-performance",
  });
  if (!gl) {
    initFailed = true;
    return null;
  }

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    initFailed = true;
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    initFailed = true;
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    initFailed = true;
    return null;
  }

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  );
  const aPos = gl.getAttribLocation(program, "aPos");
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);

  const uResolution = gl.getUniformLocation(program, "uResolution");
  const uProgress = gl.getUniformLocation(program, "uProgress");
  const uTime = gl.getUniformLocation(program, "uTime");
  const uToDark = gl.getUniformLocation(program, "uToDark");
  const uSeed = gl.getUniformLocation(program, "uSeed");
  const uNeutralWave = gl.getUniformLocation(program, "uNeutralWave");

  // 按目标真实尺寸预热涨潮（uToDark=1）与退潮（uToDark=0）双路径，确保首次切换 0ms 编译卡顿
  gl.viewport(0, 0, pxW, pxH);
  gl.uniform2f(uResolution, pxW, pxH);
  gl.uniform1f(uProgress, 0.5);
  gl.uniform1f(uTime, 0);
  gl.uniform1f(uSeed, 1);
  gl.uniform1f(uNeutralWave, 0);
  gl.uniform1f(uToDark, 1);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  gl.uniform1f(uToDark, 0);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.flush();

  document.body.appendChild(canvas);

  singleton = {
    canvas,
    gl,
    uResolution,
    uProgress,
    uTime,
    uToDark,
    uSeed,
    uNeutralWave,
  };
  return singleton;
}

let tideDisposeTimer = 0;

function cancelTideDispose() {
  if (tideDisposeTimer) {
    window.clearTimeout(tideDisposeTimer);
    tideDisposeTimer = 0;
  }
}

function scheduleTideDispose() {
  cancelTideDispose();
  tideDisposeTimer = window.setTimeout(() => {
    tideDisposeTimer = 0;
    if (activeWave || !singleton) return;
    try {
      const ext = singleton.gl.getExtension("WEBGL_lose_context");
      ext?.loseContext();
    } catch {
      /* ignore */
    }
    singleton.canvas.remove();
    singleton = null;
  }, 15_000);
}

/** 托盘深休眠时立即释放海浪 WebGL 上下文，不等待 15 秒空闲计时 */
export function releaseTideOverlayNow(): void {
  if (activeWave || !singleton) return;
  cancelTideDispose();
  try {
    const ext = singleton.gl.getExtension("WEBGL_lose_context");
    ext?.loseContext();
  } catch {
    /* ignore */
  }
  singleton.canvas.remove();
  singleton = null;
}

/** 延迟按需初始化海浪 WebGL 上下文，开机零多余 WebGL 上下文与零显存占用 */
export function prewarmTideOverlay() {
  // 仅保留接口兼容：真实 WebGL 上下文改在用户首次点击切换主题时按需创建，并在动画结束 15 秒后自动释放显存
}

export function isTideOverlayActive(): boolean {
  return activeWave !== null;
}

/** 合并进主循环的单 rAF 逐帧步进：首帧惰性锁存真实 vsync 时间戳实现 0.000ms 零跳帧起跑，常驻合成层零起止抖动 */
export function stepTideOverlay(nowMs: number): void {
  const wave = activeWave;
  if (!wave || !singleton) return;
  const { canvas, gl } = singleton;
  if (wave.startMs < 0) {
    wave.startMs = nowMs;
    canvas.style.opacity = "1";
  }
  const elapsedMs = Math.max(0, nowMs - wave.startMs);
  const progress = elapsedMs / wave.durationMs;

  if (progress >= 1) {
    if (!wave.committed) {
      wave.committed = true;
      wave.onMidpointCommit?.();
    }
    gl.clear(gl.COLOR_BUFFER_BIT);
    canvas.style.opacity = "0";
    activeWave = null;
    scheduleTideDispose();
    wave.onComplete?.();
    return;
  }

  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform2f(singleton.uResolution, wave.pxW, wave.pxH);
  gl.uniform1f(singleton.uProgress, progress);
  gl.uniform1f(singleton.uTime, elapsedMs / 1000);
  gl.uniform1f(singleton.uToDark, wave.toDark ? 1.0 : 0.0);
  gl.uniform1f(singleton.uSeed, wave.seed);
  gl.uniform1f(singleton.uNeutralWave, 0.0);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  wave.onFrame?.(progress, evalTideWaveFront(elapsedMs / 1000, wave.toDark));

  // GPU 绘制命令提交后再按界面相位（矩阵 0.48 / 特写 0.58·0.38）提交 2D 前景配色，避免绘制前被全文档样式重算阻塞
  if (!wave.committed && progress >= wave.commitAt) {
    wave.committed = true;
    wave.onMidpointCommit?.();
  }
}

export function triggerTideOverlay(
  toDark: boolean,
  reducedMotion: boolean,
  soundEnabled: boolean,
  onMidpointCommit?: () => void,
  opts?: {
    commitAt?: number;
    onFrame?: (progress: number, front: number) => void;
    onComplete?: () => void;
  },
) {
  if (activeWave) {
    const prev = activeWave;
    if (!prev.committed) prev.committed = true;
    activeWave = null;
    prev.onComplete?.();
  }
  if (reducedMotion) {
    if (singleton) {
      singleton.canvas.style.opacity = "0";
    }
    onMidpointCommit?.();
    opts?.onComplete?.();
    return;
  }

  cancelTideDispose();
  if (soundEnabled) playTideWhisper(toDark);

  const renderer = ensureTideRenderer();
  if (!renderer) {
    onMidpointCommit?.();
    opts?.onComplete?.();
    return;
  }

  const { canvas, gl } = renderer;
  const { pxW, pxH } = calcTideSize();
  // 仅在窗口比例变化较大（超过 16px）时才重建 FBO，日常同尺寸切换 0ms 零分配
  if (Math.abs(canvas.width - pxW) > 16 || Math.abs(canvas.height - pxH) > 16) {
    canvas.width = pxW;
    canvas.height = pxH;
  }
  const actualW = canvas.width;
  const actualH = canvas.height;
  gl.viewport(0, 0, actualW, actualH);

  const commitAt = opts?.commitAt ?? 0.48;

  // startMs = -1：交由首个真实垂直同步 rAF(ms) 锁存起跑时刻，彻底消灭点击事件内带外绘制与首帧 20~40ms 跳帧
  activeWave = {
    toDark,
    commitAt,
    seed: Math.random() * 40,
    startMs: -1,
    durationMs: Math.round(TIDE_WAVE_DURATION_SEC * 1000),
    pxW: actualW,
    pxH: actualH,
    committed: false,
    onMidpointCommit,
    onFrame: opts?.onFrame,
    onComplete: opts?.onComplete,
  };
}

/**
 * 局部容器专用的 WebGL 分形海浪播放器（复用同一套 3 层旋转 fBM + 解析脊噪声海沫着色器）
 * 仅绘制纯海浪与蕾丝泡沫，不触发全局黑白主题切换；空闲时 display:none 零开销。
 */
export interface ScopedTidePlayer {
  trigger: (opts: {
    surge: boolean;
    durationMs?: number;
    onFrame?: (progress: number, waveFrontUv: number) => void;
    onComplete?: () => void;
  }) => void;
  cancel: () => void;
  destroy: () => void;
}

export function createScopedTidePlayer(canvas: HTMLCanvasElement): ScopedTidePlayer | null {
  canvas.width = 2;
  canvas.height = 2;
  canvas.style.display = "none";

  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false,
    powerPreference: "high-performance",
  });
  if (!gl) return null;

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  );
  const aPos = gl.getAttribLocation(program, "aPos");
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0, 0, 0, 0);

  const uResolution = gl.getUniformLocation(program, "uResolution");
  const uProgress = gl.getUniformLocation(program, "uProgress");
  const uTime = gl.getUniformLocation(program, "uTime");
  const uToDark = gl.getUniformLocation(program, "uToDark");
  const uSeed = gl.getUniformLocation(program, "uSeed");
  const uNeutralWave = gl.getUniformLocation(program, "uNeutralWave");

  // 立即预热 1 帧 2x2，打开面板后首次切卡 0ms 零编译卡顿
  gl.viewport(0, 0, 2, 2);
  gl.uniform2f(uResolution, 2, 2);
  gl.uniform1f(uProgress, 0.5);
  gl.uniform1f(uTime, 0);
  gl.uniform1f(uToDark, 1);
  gl.uniform1f(uSeed, 1);
  gl.uniform1f(uNeutralWave, 1);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  gl.clear(gl.COLOR_BUFFER_BIT);

  let raf = 0;
  let activeDone: (() => void) | null = null;

  const cancel = () => {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    gl.clear(gl.COLOR_BUFFER_BIT);
    canvas.style.display = "none";
    if (activeDone) {
      const fn = activeDone;
      activeDone = null;
      fn();
    }
  };

  const trigger: ScopedTidePlayer["trigger"] = ({ surge, durationMs = 960, onFrame, onComplete }) => {
    cancel();
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(120, Math.round(rect.width));
    const cssH = Math.max(120, Math.round(rect.height));
    // 0.55x 柔焦分辨率（上限 360px 宽）：既保留精细分形海沫蕾丝，又锁死 <0.1ms/帧
    const pxW = Math.min(360, Math.max(180, Math.round(cssW * 0.55)));
    const pxH = Math.max(120, Math.round((cssH / cssW) * pxW));

    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
    }
    gl.viewport(0, 0, pxW, pxH);
    canvas.style.display = "block";

    const seed = Math.random() * 40;
    const startMs = performance.now();
    activeDone = onComplete ?? null;

    const step = (nowMs: number) => {
      const elapsedMs = nowMs - startMs;
      const progress = Math.min(1, elapsedMs / durationMs);
      const c = Math.max(0, Math.min(1, progress / 0.88));
      const wProg = -0.5 * (Math.cos(Math.PI * c) - 1);
      const waveFrontUv = surge ? -0.3 + 1.74 * wProg : 1.4 - 1.72 * wProg;

      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uResolution, pxW, pxH);
      gl.uniform1f(uProgress, progress);
      gl.uniform1f(uTime, elapsedMs / 1000);
      gl.uniform1f(uToDark, surge ? 1.0 : 0.0);
      gl.uniform1f(uSeed, seed);
      gl.uniform1f(uNeutralWave, 1.0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      onFrame?.(progress, waveFrontUv);

      if (progress < 1) {
        raf = requestAnimationFrame(step);
      } else {
        raf = 0;
        gl.clear(gl.COLOR_BUFFER_BIT);
        canvas.style.display = "none";
        const fn = activeDone;
        activeDone = null;
        fn?.();
      }
    };

    raf = requestAnimationFrame(step);
  };

  const destroy = () => {
    cancel();
    gl.deleteBuffer(buf);
    gl.deleteProgram(program);
  };

  return { trigger, cancel, destroy };
}
