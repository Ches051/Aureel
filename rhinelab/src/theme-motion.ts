export type ThemeCell = { row: number; lane: number };
const key = (cell: ThemeCell) => `${cell.lane}:${cell.row}`;
const ease = (t: number) => {
  t = Math.max(0, Math.min(1, t));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const easeInOutSine = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return -0.5 * (Math.cos(Math.PI * c) - 1);
};

/** 全局 WebGL 分形海浪与 3D 磁带阵列严格共用的时长与斜向波前参数（全程 [0, 1] 连续流态无提前急刹） */
export const TIDE_WAVE_DURATION_SEC = 1.38;
/** 3D 矩阵宽浪干脆归平总时长（1 道主涌浪 + 1 道柔谷 + 极轻收尾余波，1.72s 丝滑落停零弹簧感） */
export const TIDE_WAVE_SETTLE_SEC = 1.72;
export const TIDE_WAVE_SWEEP_RATIO = 1.0;
export const TIDE_WAVE_FRONT_MIN = -0.28;
export const TIDE_WAVE_FRONT_MAX = 1.28;

/** 与 tide-overlay.ts 着色器完全一致的斜向海岸波前位置 front ∈ [-0.28, 1.28]（以屏幕中心 0.50 严格对称） */
export function evalTideWaveFront(elapsedSec: number, toDark: boolean): number {
  const progress = Math.max(0, Math.min(1, elapsedSec / TIDE_WAVE_DURATION_SEC));
  const wProg = easeInOutSine(Math.min(1, progress / TIDE_WAVE_SWEEP_RATIO));
  return toDark
    ? TIDE_WAVE_FRONT_MIN + (TIDE_WAVE_FRONT_MAX - TIDE_WAVE_FRONT_MIN) * wProg
    : TIDE_WAVE_FRONT_MAX - (TIDE_WAVE_FRONT_MAX - TIDE_WAVE_FRONT_MIN) * wProg;
}

/**
 * 3D 矩阵海浪专用单调 C² 流体波前（全段单峰非负速度，干脆利落且彻底零顿挫）：
 * - 导数 f'(u) = 3·u·(1-u)²·(2+5u) 在 u≈0.427（t≈0.73s）达到唯一峰速，0~0.85s 与 WebGL 严丝合缝（误差 ≤0.02）；
 * - 1.38s 后顺滑续航收尾，1.72s 处速度与加速度同步归零（f'(1)=f''(1)=0）。
 */
export function evalOceanWaveFront(elapsedSec: number, toDark: boolean): number {
  const u = Math.max(0, Math.min(1, elapsedSec / TIDE_WAVE_SETTLE_SEC));
  const travel = u * u * (3 + u - 6 * u * u + 3 * u * u * u);
  const span = 1.86;
  return toDark
    ? TIDE_WAVE_FRONT_MIN + span * travel
    : TIDE_WAVE_FRONT_MAX - span * travel;
}

/** 涨潮/退潮斜向海岸波：支持首帧真实 rAF 惰性锁表，以连续 2D 多峰交替行进涌浪驱动整片 3D 磁带矩阵起伏。 */
export class ThemeWave {
  target = 0;
  private start = -10;
  private pendingStart = false;
  private origin: ThemeCell = { row: 12, lane: 2 };
  private from = new Map<string, number>();
  private latest = new Map<string, number>();
  private backgroundFrom = 0;
  set(dark: boolean, time: number, origin: ThemeCell, immediate = false) {
    const target = dark ? 1 : 0;
    if (target === this.target && !immediate) return;
    this.backgroundFrom = immediate ? target : this.background(time);
    this.from = immediate ? new Map() : new Map(this.latest);
    this.target = target;
    this.start = immediate ? time - 10 : time;
    this.pendingStart = !immediate;
    this.origin = { ...origin };
  }
  /** 在首个真实垂直同步 rAF 到达时与 WebGL 海浪锁存同一个起跑时间戳，杜绝首帧跳帧 */
  syncStart(time: number) {
    if (this.pendingStart) {
      this.start = time;
      this.pendingStart = false;
    }
  }
  isAnimating(time: number) { return this.pendingStart || (time - this.start < TIDE_WAVE_SETTLE_SEC + 0.04); }
  /** 按斜向海岸坐标 s ∈ [0, 1] 精确采样该区域的实时主题进度（左下 s≈0.15、左中背景 s=0.44、右侧特写 s=0.76） */
  sampleAtShore(shoreCoord: number, time: number): number {
    if (this.pendingStart) return this.backgroundFrom;
    const elapsed = Math.max(0, time - this.start);
    if (elapsed >= TIDE_WAVE_DURATION_SEC) return this.target;
    const toDark = this.target === 1;
    const front = evalTideWaveFront(elapsed, toDark);
    const d = toDark ? front - shoreCoord : shoreCoord - front;
    const localT = ease((d + 0.08) / 0.36);
    return this.backgroundFrom + (this.target - this.backgroundFrom) * localT;
  }
  background(time: number) {
    // 3D 主画面背景对齐左中相位（s=0.44）：涨潮左下→右上时早于右侧特写变暗，退潮右上→左下时晚于右侧特写变亮
    return this.sampleAtShore(0.44, time);
  }
  beginFrame(time?: number) {
    this.latest.clear();
    if (this.pendingStart && time !== undefined) {
      this.start = time;
      this.pendingStart = false;
    }
  }
  /**
   * 按 3D 等距摄像机精确屏幕投影，将 (lane, row) 映射至与 WebGL 共用的斜向海岸坐标 s(uv) = 0.52*uv.x + 0.48*uv.y（用于翻色同步）。
   */
  cellShoreCoord(cell: ThemeCell): number {
    const linear =
      0.5 +
      (cell.lane - this.origin.lane) * 0.194 +
      (cell.row - this.origin.row) * 0.011;
    const organic =
      Math.sin(cell.lane * 1.45 + cell.row * 0.28) * 0.042 +
      Math.cos(cell.lane * 2.7 - cell.row * 0.56) * 0.024;
    return linear + organic;
  }
  /**
   * 整片 3D 磁带矩阵的连续 2D 交替起伏海浪高度场（直接并入 scene.ts calculateField）：
   * - 无高频逐卡杂波、无松垮左右摇摆，矩阵本身构成一张连绵起伏的连续海面；
   * - 同时沿列间(lane)与高密度列内(row，每列 ~25 张紧邻磁带)展开斜向相位，拉出如丝绸般连续的波脊线；
   * - 采用强阻尼宽浪整形（λ=0.82，w_trail=0.42）：单张磁带仅做「主涌浪 +0.55 → 柔缓浪谷 -0.12 → 极轻余波顺平」，
   *   彻底消除多次弹簧回弹，同时在整片矩阵上保留连绵交替的宽阔海面起伏，1.72s 内干脆且丝滑归平。
   */
  oceanElevation(row: number, lane: number, time: number): number {
    if (this.pendingStart) return 0;
    const elapsed = time - this.start;
    if (elapsed <= 0 || elapsed >= TIDE_WAVE_SETTLE_SEC) return 0;

    // 220ms 丝滑起步 + 820ms 干脆 C² 余波收束，最后 120ms 振幅趋零无感静止
    const envIn = ease(elapsed / 0.22);
    const envOut = 1 - ease((elapsed - 0.90) / (TIDE_WAVE_SETTLE_SEC - 0.90));
    const env = envIn * envOut;
    if (env <= 1e-4) return 0;

    const toDark = this.target === 1;
    const front = evalOceanWaveFront(elapsed, toDark);

    const dLane = lane - this.origin.lane;
    const dRow = row - this.origin.row;
    // 连续光滑 2D 斜向海面坐标：列内每行 0.036 相位差使 25 张磁带呈现细腻波浪曲面，仅叠极长波微弧
    const waveS = 0.5 + dLane * 0.195 + dRow * 0.036 + Math.sin(dRow * 0.09) * 0.025;
    const d = toDark ? front - waveS : waveS - front;

    if (d < -0.64 || d > 1.75) return 0;

    // 宽波长 λ = 0.82（ω = 7.66）：主峰 d=+0.14 -> 跟随浪谷 d=+0.55 -> 极轻收尾余波 d=+0.96 -> 归平
    const carrier = Math.cos((d - 0.14) * 7.66);
    // C∞ 真实海浪峰谷非对称整形（峰高 +1.06、谷浅 -0.38，杜绝穿底面地板且浪脊立体舒展）
    const waveShape = 0.28 + 0.72 * carrier + 0.12 * (carrier * carrier - 0.5);
    // 强阻尼非对称空间包络（迎浪面 w=0.24 舒展托起，浪后 w=0.42 利落阻尼收平，绝不产生多周期弹簧回弹）
    const width = d < 0.14 ? 0.24 : 0.42;
    const u = (d - 0.14) / width;
    const spatialEnv = Math.exp(-0.5 * u * u);

    const amp = (toDark ? 0.52 : 0.39) * env;
    return waveShape * spatialEnv * amp;
  }
  buoyancy(cell: ThemeCell, time: number) {
    return this.oceanElevation(cell.row, cell.lane, time);
  }
  sample(cell: ThemeCell, time: number) {
    if (this.pendingStart) {
      const from = this.from.get(key(cell)) ?? this.backgroundFrom;
      this.latest.set(key(cell), from);
      return from;
    }
    const elapsed = Math.max(0, time - this.start);
    if (elapsed >= TIDE_WAVE_DURATION_SEC) return this.target;
    const toDark = this.target === 1;
    const front = evalTideWaveFront(elapsed, toDark);
    const cellS = this.cellShoreCoord(cell);
    const d = toDark ? front - cellS : cellS - front;
    const localT = ease((d + 0.04) / 0.28);
    const from = this.from.get(key(cell)) ?? this.backgroundFrom;
    const value = from + (this.target - from) * localT;
    this.latest.set(key(cell), value);
    return value;
  }
}
