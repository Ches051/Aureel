import * as THREE from "three";
import { ArchiveVisibility } from "./archive-visibility";
import { ArchiveDrawCoverage, ArchiveShadowCoverage } from "./archive-draw-coverage";
import { InstanceUpdates } from "./instance-updates";
import { RenderState } from "./render-state";
import { SharedDepthAO, SharedDepthBokeh } from "./shared-depth";
import { disposeThreeTree } from "./three-resources";
import { ThemeWave } from "./theme-motion";
import { themeMaterial, themeEnvironment } from "./theme-material";
import { RhythmMotion, rhythmDisplacement, quietBands, type MusicBands, type RhythmStyle } from "./archive-play-motion";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createArchiveLighting, type LightingLook } from "./archive-lighting";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";
import { normalizeQuality, type RenderQuality } from "./render-quality";
import { applyTextureQuality, resetComposerResizeCache, resizeQuality } from "./quality-renderer";
import { CardAppearance } from "./appearance";
import { buildLabelGeometry } from "./cassette-parts";
import {
  buildHeroRealCassetteRig,
  buildMatrixRealCassetteParts,
  clearRealCassetteGltfCache,
  clearRealCassetteGltfPromises,
  drawRealCassetteSticker,
  getScannedPaperMaps,
  loadRealCassetteGltf,
  preloadCassetteCyclesAoMap,
  REAL_EMPTY_R,
  REAL_FULL_R,
  REAL_H,
  REAL_HUB_R,
  REAL_MM,
  REAL_W,
  updateRealTapeRibbonGeometry,
  type HeroRealCassetteRig,
} from "./real-cassette-loader";
import {
  acquireSteelStudioEnv,
  buildAureelDeckRig,
  clearAureelDeckGltfCache,
  DECK_CENTER_OFFSET_X_MM,
  DECK_DOOR_OPEN_RAD,
  disposeSteelStudioEnvMap,
  preloadCyclesStudioAssets,
  type AureelDeckRig,
  type DeckAction,
  type DeckControlId,
} from "./cassette-player-deck";
import { configureInternalOptics } from "./internal-optics";
import { DecryptionController } from "./decryption";
import { fileAtSlot, fileLocation } from "./data";
import {
  cellKey,
  sameCell,
  fileAtCell,
  poolCell,
  nearestOccurrence,
  wallLength,
  LOOP_COLUMNS,
  LOOP_ROWS,
  COLUMN_SPACING,
  ROW_SPACING,
  type ArchiveCell,
  type ArchiveNavigation,
} from "./archive-loop";
import { labelMarkSvg } from "./brand";
import { archiveFraming } from "./viewport-layout";
import { ArchiveDrag, ArchivePlaneMomentum, type DragAxis, type DragProjection, type DragPosition } from "./archive-drag";
import { assetUrl as publicAsset } from "./asset-url";
import { fullMotion, reducedMotion, type MotionPreferences } from "./motion-preferences";
import {
  archiveWave,
  extraction,
  baselineSelectionWave,
  rippleEnvelope,
  settlingWave,
  damp,
  columnStrength,
  idleWave,
  cinematicField,
  INSPECTION_LIFT,
  returnStep,
} from "./motion";

const ease = (t: number) => {
  t = THREE.MathUtils.clamp(t, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/** 阵列里选中那张抬起的高度（原片 0.4） */
const PREVIEW_LIFT = 0.4;
// 深海潮水模式下外壳底色的目标色（对齐矩阵里深海蓝灰烟熏壳）
const SHELL_DARK = new THREE.Color("#0c131c");
/** 鼠标悬停时那张抬起的额外高度（原 0.28；现在比选中更高一点，悬停更好认） */
const HOVER_LIFT = 0.5;
export class ArchiveScene {
  private inputEvents = new AbortController();
  private presence = 1;
  private presenceTarget = 1;
  setPresentationVisible(visible: boolean, immediate = false) {
    this.presenceTarget = Number(visible);
    if (immediate) this.presence = this.presenceTarget;
    if (!visible) this.cancelPointer();
  }
  get presentationHidden() { return this.presenceTarget === 0 && this.presence === 0; }
  private presentationDrop(cell: ArchiveCell) {
    const delay = .15 * (1 + Math.tanh((cell.row - this.selectedCell.row) * .1 + (cell.lane - this.selectedCell.lane) * .25));
    return 35 * Math.pow(THREE.MathUtils.clamp((1 - this.presence - delay) / .7, 0, 1), 2);
  }
  revealImmediately() { this.reveal = this.targetReveal; }
  private traySuspended = false;
  private traySuspendGen = 0;
  private trayResourcesCleared = false;
  private contextWasLost = false;
  get isTraySuspended() { return this.traySuspended; }
  get needsContextRemount() { return this.contextWasLost; }

  /** 托盘深休眠：先将 3072×840 阵列图集与 1024×448 贴纸压缩成 ~180KB WebP 快照（0 显存、托盘冷页自动置换 +0 MB 运存），
   *  随后保留单一 WebGL2 上下文并将所有全屏 FBO / MSAA / AO / 2048 阴影 / 特写精模 / 封面解码池彻底释放或压至 1×1 */
  async suspendForTray(): Promise<void> {
    if (!this.loaded || this.traySuspended) return;
    this.traySuspended = true;
    this.trayResourcesCleared = false;
    const gen = ++this.traySuspendGen;
    this.finishDetailSwap();
    this.cancelPointer();
    this.setHover(null);
    // 在清空画布之前异步编码紧凑 WebP 快照（窗口已隐藏，~15ms 完成，零卡顿）
    await captureTrayCoverSnapshots();
    if (gen !== this.traySuspendGen || !this.traySuspended) return;
    // 卸载 40,204 面特写精模与装配模板（下次看特写自动懒重载）；重置 cardFade 哨兵防止唤醒后显隐死锁
    if (this.tapeModel) {
      this.model.remove(this.tapeModel);
      disposeThreeTree(this.tapeModel);
      this.tapeModel = undefined;
      this.tapeModelPromise = undefined;
      this.heroRig = undefined;
    }
    if (this.deckModel) {
      // 卸载 deckModel 前把常驻特写轮廓点光归还至 this.model，保持 NUM_POINT_LIGHTS=2 在托盘休眠/唤醒前后永不跳变
      this.deckRimKeyLight.intensity = 0;
      this.deckRimFillLight.intensity = 0;
      this.model.add(this.deckRimKeyLight, this.deckRimFillLight);
      this.model.remove(this.deckModel);
      disposeThreeTree(this.deckModel);
      this.deckModel = undefined;
      this.deckModelPromise = undefined;
      this.deckRig = undefined;
      this.deckManualOpen = false;
      this.deckHoverControl = null;
      this.detailGpuWarmed = false;
    }
    clearAureelDeckGltfCache();
    disposeSteelStudioEnvMap();
    this.cardFade = -1;
    try {
      this.renderer.domElement.style.filter = "";
    } catch {
      /* ignore */
    }
    if (this.assemblyTemplate) {
      this.assemblyTemplate.then(disposeThreeTree).catch(() => {});
      this.assemblyTemplate = undefined;
    }
    clearRealCassetteGltfPromises();
    // 释放 2048×2048 阴影贴图与全部全屏 FBO / MSAA / AO / Bokeh 缓冲
    this.light.shadow.map?.dispose();
    this.light.shadow.map = null;
    resetComposerResizeCache(this.composer);
    try {
      this.composer.setSize(1, 1);
      this.ao.setSize(1, 1);
      this.bokeh.setSize(1, 1);
      // 先重置像素比为 1 再缩至 1×1，彻底避免低缩放比例下 Math.floor(1 * ratio) === 0 产生 0×0 WebGL 画布
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(1, 1, false);
    } catch {
      /* ignore */
    }
    // 释放动态标签贴图与画布
    if (this.labelTexture) {
      this.labelTexture.dispose();
      this.labelTexture = undefined;
    }
    this.labelCanvas.width = 1;
    this.labelCanvas.height = 1;
    // 释放全部封面解码缓存、3072×840 阵列图集与 1024×448 贴纸画布
    clearAllCoverCaches();
    // 解除材质上已销毁纹理的旧引用
    for (const inst of this.instances) {
      const m = inst.material as THREE.MeshPhysicalMaterial;
      if (m.name === "Printed_Label") m.map = null;
    }
    this.model.traverse((o) => {
      if (o instanceof THREE.Mesh && o.userData.surface === "Printed_Label") {
        (o.material as THREE.MeshPhysicalMaterial).map = null;
      }
    });
    if (this.labelPlane) {
      (this.labelPlane.material as THREE.MeshBasicMaterial).map = null;
    }
    this.renderer.renderLists.dispose();
    try {
      this.renderer.getContext().finish();
    } catch {
      /* ignore */
    }
    this.trayResourcesCleared = true;
  }

  /** 从托盘深休眠瞬时零闪烁唤醒：并行解码 ~180KB WebP 快照（~7ms）并单次贴回整墙 40 盘封面；跨页时跳过旧快照直刷目标页 */
  async resumeFromTrayAsync(opts?: { skipAtlasSnapshot?: boolean }): Promise<boolean> {
    if (!this.loaded || !this.traySuspended) return false;
    this.traySuspendGen += 1;
    this.traySuspended = false;
    if (!this.trayResourcesCleared) {
      this.light.shadow.needsUpdate = true;
      this.renderState.invalidate();
      this.shadowState.invalidate();
      this.resize();
      this.renderImmediate();
      return true;
    }
    this.trayResourcesCleared = false;
    const skipSnap = Boolean(opts?.skipAtlasSnapshot);
    const snap = skipSnap
      ? { atlasBitmap: null, stickerBitmap: null }
      : await decodeTrayCoverSnapshots();
    // 若解码期间又切回休眠则立即释放位图并退出
    if (this.traySuspended) {
      try { snap.atlasBitmap?.close(); } catch { /* ignore */ }
      try { snap.stickerBitmap?.close(); } catch { /* ignore */ }
      return false;
    }
    // 同页时用 WebP 快照直接一次填满贴纸与 40 盘图集画布；跨页（如唱到第 41 首）跳过旧快照，避免闪回第 1 页封面
    const stickerTex = restoreCassetteStickerFromSnapshot(this.renderer, snap.stickerBitmap);
    const atlasTex = restoreArrayAtlasFromSnapshot(this.renderer, snap.atlasBitmap);
    for (const inst of this.instances) {
      const m = inst.material as THREE.MeshPhysicalMaterial;
      if (m.name === "Printed_Label") {
        m.map = atlasTex;
        m.needsUpdate = true;
      }
    }
    this.model.traverse((o) => {
      if (o instanceof THREE.Mesh && o.userData.surface === "Printed_Label") {
        const m = o.material as THREE.MeshPhysicalMaterial;
        m.map = stickerTex;
        m.needsUpdate = true;
      }
    });
    this.labelCanvas.width = 1024;
    this.labelCanvas.height = 440;
    this.labelTexture = new THREE.CanvasTexture(this.labelCanvas);
    this.labelTexture.colorSpace = THREE.SRGBColorSpace;
    this.labelTexture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    if (this.labelPlane) {
      const lm = this.labelPlane.material as THREE.MeshBasicMaterial;
      lm.map = this.labelTexture;
      lm.needsUpdate = true;
    }
    this.drawLabel(this.selectedRecordIndex);
    if (this.targetDetail > 0 || this.detail > 0.05) {
      // 托盘从特写界面唤醒：先让带完整 1024×448 WebP 封面贴纸的简化磁带立即可见（零空屏），再在显窗前限时等待 4 万面精细磁带落位
      this.cardFade = -1;
      for (const part of this.cardParts) {
        if (part === this.labelPlane) {
          part.visible = false;
          continue;
        }
        part.visible = true;
        part.traverse((o) => {
          if (o === this.labelPlane) o.visible = false;
        });
      }
      const loadPromise = this.ensureTapeModelLoaded();
      if (loadPromise) {
        await Promise.race([
          loadPromise,
          new Promise<void>((resolve) => window.setTimeout(resolve, 180)),
        ]);
      }
      if (this.traySuspended) return false;
    }
    this.light.shadow.needsUpdate = true;
    this.renderState.invalidate();
    this.shadowState.invalidate();
    resetComposerResizeCache(this.composer);
    this.resize();
    this.renderImmediate();
    try {
      this.renderer.getContext().flush();
    } catch {
      /* ignore */
    }
    // 最小化刚恢复时容器可能瞬时为 0×0，挂接自愈帧确保窗口展开首帧立即恢复全尺寸渲染（绝不卡死在 1×1）
    this.scheduleFullSizeGuard();
    return true;
  }

  private fullSizeGuardRaf = 0;
  private scheduleFullSizeGuard(attemptsLeft = 12) {
    if (this.fullSizeGuardRaf) {
      cancelAnimationFrame(this.fullSizeGuardRaf);
      this.fullSizeGuardRaf = 0;
    }
    if (!this.loaded || this.traySuspended) return;
    if (
      this.container.clientWidth > 1 &&
      this.container.clientHeight > 1 &&
      this.renderer.domElement.width > 1 &&
      this.composer.renderTarget1.width > 1
    ) {
      return;
    }
    if (attemptsLeft <= 0) return;
    this.fullSizeGuardRaf = requestAnimationFrame(() => {
      this.fullSizeGuardRaf = 0;
      if (!this.loaded || this.traySuspended) return;
      if (this.container.clientWidth > 1 && this.container.clientHeight > 1) {
        resetComposerResizeCache(this.composer);
        this.resize();
        this.renderImmediate();
      } else {
        this.scheduleFullSizeGuard(attemptsLeft - 1);
      }
    });
  }

  /** 对外自愈检查：系统睡眠唤醒或窗口还原后若 WebGL 仍停在 1×1，立刻重建全尺寸渲染目标并补绘一帧 */
  ensureFullSizeAndRender(): boolean {
    if (!this.loaded || this.traySuspended) return false;
    if (this.container.clientWidth <= 1 || this.container.clientHeight <= 1) {
      this.scheduleFullSizeGuard(12);
      return false;
    }
    if (
      this.renderer.domElement.width <= 1 ||
      this.renderer.domElement.height <= 1 ||
      this.composer.renderTarget1.width <= 1 ||
      this.ao.width <= 1
    ) {
      resetComposerResizeCache(this.composer);
      this.light.shadow.needsUpdate = true;
      this.renderState.invalidate();
      this.shadowState.invalidate();
      this.resize();
      this.renderImmediate();
      return true;
    }
    return false;
  }

  /** 兼容同步入口 */
  resumeFromTray() {
    void this.resumeFromTrayAsync();
  }

  dispose() {
    this.inputEvents.abort();
    this.cancelPointer();
    this.shadowCoverage?.dispose();
    this.shadowCoverage = undefined;
    if (this.pickProxy) {
      this.pickProxy.geometry.dispose();
      (this.pickProxy.material as THREE.Material).dispose();
      this.pickProxy.dispose();
      this.pickProxy = undefined;
    }
    if (this.modelPickProxy) {
      this.modelPickProxy = undefined;
    }
    if (this.aoProxy) {
      this.aoProxy.dispose();
      (this.aoProxy.material as THREE.Material).dispose();
      this.aoProxy = undefined;
    }
    disposeThreeTree(this.scene);
    // disposeThreeTree 已释放挂载在材质上的模块级 CanvasTexture，清空引用以便托盘恢复重挂载时为新 WebGL 上下文重新创建
    cassetteStickerTexture = undefined;
    heroCyclesStickerTexture = undefined;
    arrayAtlasTexture = undefined;
    this.labelTexture = undefined;
    this.labelCanvas.width = 1;
    this.labelCanvas.height = 1;
    this.appearance.disposeSources();
    this.model.clear();
    this.outgoing = [];
    this.instances = [];
    this.assemblyTemplate?.then(disposeThreeTree).catch(() => {});
    this.assemblyTemplate = undefined;
    this.tapeModelPromise = undefined;
    this.deckModel = undefined;
    this.deckModelPromise = undefined;
    this.deckRig = undefined;
    this.detailGpuWarmed = false;
    clearAureelDeckGltfCache();
    disposeSteelStudioEnvMap();
    this.light.shadow.map?.dispose();
    this.light.shadow.map = null;
    try {
      this.composer.setSize(1, 1);
      this.ao.setSize(1, 1);
      this.bokeh.setSize(1, 1);
      this.renderer.setSize(1, 1, false);
    } catch {
      /* ignore */
    }
    for (const pass of this.composer.passes) pass.dispose();
    this.composer.dispose();
    this.renderer.renderLists.dispose();
    this.renderer.dispose();
    try {
      this.renderer.getContext().finish();
    } catch {
      /* ignore */
    }
    this.renderer.forceContextLoss();
    this.renderer.domElement.width = 1;
    this.renderer.domElement.height = 1;
    this.renderer.domElement.remove();
    // 清除挂在 window 上的调试引用，防止旧材质/几何/Canvas 被全局钉住导致 WebGL 上下文无法 GC
    const win = window as unknown as Record<string, unknown>;
    delete win.__labelArray;
    delete win.__coverState;
    delete win.__ribbonBox;
    delete win.__path;
    delete win.__tapeState;
    this.loaded = false;
  }
  uiOnlyParallax = false;
  private theme = new ThemeWave();
  private subduedIndex = { value: 0 };
  private selectedIndexOnly = false;
  private superPerformance = false;
  setSuperPerformance(enabled: boolean) {
    if (this.superPerformance === enabled) return;
    this.superPerformance = enabled;
    for (const inst of this.instances) {
      const original = (inst.userData.fullMaterial ??= inst.material) as THREE.MeshPhysicalMaterial;
      if (enabled && !inst.userData.fastMaterial) {
        const fast = original.clone();
        fast.onBeforeCompile = original.onBeforeCompile;
        fast.customProgramCacheKey = original.customProgramCacheKey.bind(original);
        fast.transmission = 0;
        fast.clearcoat = 0;
        fast.roughness = Math.max(.45, original.roughness);
        inst.userData.fastMaterial = fast;
      }
      inst.material = enabled ? inst.userData.fastMaterial : original;
      inst.visible = !enabled || original.name.replace(/\.\d+$/, "") !== "Titanium_Fasteners";
    }
    resetComposerResizeCache(this.composer);
    this.resize();
    this.renderImmediate();
  }
  setSelectedIndexAccent(onlySelected: boolean) { this.selectedIndexOnly = onlySelected; }
  private themeAttribute?: THREE.InstancedBufferAttribute;
  get themeAmount() { return this.theme.background(this.clock > 0 ? this.clock : performance.now() / 1000); }
  get themeAnimating() { return this.theme.isAnimating(this.clock > 0 ? this.clock : performance.now() / 1000); }
  setTheme(dark: boolean, immediate = false) { this.theme.set(dark, performance.now() / 1000, this.selectedCell, immediate); }
  syncThemeStart(timeSec: number) { this.theme.syncStart(timeSec); }
  /** 按斜向海岸坐标 s ∈ [0, 1] 实时采样该区域主题色值（供特写右侧遮罩精确对齐右上/左下方向） */
  sampleThemeAtShore(shoreCoord: number, timeSec = this.clock > 0 ? this.clock : performance.now() / 1000) {
    return this.theme.sampleAtShore(shoreCoord, timeSec);
  }
  private playfield = { enabled: false, bands: quietBands(), strength: 1, flatten: 0, target: null as string | null, breathing: true };
  private flatMix = 0;
  private rhythm = new RhythmMotion();
  private rhythmStyle: RhythmStyle = "legacy";
  setRhythmStyle(style: RhythmStyle) { this.rhythmStyle = style; }
  private relayLifts = new Map<string, number>();
  private relayPoints = new Map<string, { cell: ArchiveCell; point: THREE.Vector3 }>();
  private relayActive = false;
  onRelayPick?: (key: string | null) => void;
  setPlayfield(enabled: boolean, bands: MusicBands, strength: number, flatten: number, target: string | null, breathing = true) {
    this.playfield = { enabled, bands, strength, flatten, target, breathing };
  }
  setRelayActive(active: boolean) {
    if (active === this.relayActive) return;
    this.cancelPointer(); this.setHover(null); this.relayActive = active;
    this.pointer.set(0, 0);
  }
  relayPulse(key: string) {
    const cell = this.relayPoints.get(key)?.cell;
    if (cell && !this.reduced) this.emitPulse(cell);
  }
  projectRelay(key: string) {
    const item = this.relayPoints.get(key);
    if (!item) return null;
    const point = item.point.clone().project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return { x: rect.left + (point.x + 1) * rect.width / 2, y: rect.top + (1 - point.y) * rect.height / 2 };
  }
  relayCandidates() {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.scene.updateMatrixWorld(true);
    return [...this.relayPoints.keys()].filter(key => {
      const p = this.projectRelay(key)!;
      const x = (p.x - rect.left) / rect.width, y = (p.y - rect.top) / rect.height;
      if (x < .18 || x > .82 || y < .32 || y > .76) return false;
      const hit = this.pickCell(p.x, p.y);
      return hit && cellKey(hit) === key;
    });
  }
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  // The reference uses a long lens 72–140 units from the cassette. A 0.1 near
  // plane quantizes adjacent optical layers to the same depth (visible shimmer).
  // All visible foreground geometry is beyond 5; retain the framing and lens.
  readonly camera = new THREE.PerspectiveCamera(34, 16 / 9, 5, 300);
  private composer: EffectComposer;
  private ao: SharedDepthAO;
  private bokeh: BokehPass;
  private instances: THREE.InstancedMesh[] = [];
  /** 实心包围盒拾取代理（避免射线穿过磁带观察窗/轮毂孔洞误选到后排磁带，且仅 12 面零 CPU 开销） */
  private pickProxy?: THREE.InstancedMesh;
  /** 当前选中磁带 this.model 的 12 面实心盒代理（永不递归遍历 4 万面特写精模！） */
  private modelPickProxy?: THREE.Mesh;
  /** 阵列 12 面实心盒 AO/深度代理（仅在 SharedDepthAO 法线/深度通道绘制，省去 800 万冗余背景三角面） */
  private aoProxy?: THREE.InstancedMesh;
  /** 磁带局部几何中心（用于特写镜头精准锁焦） */
  private cardCenterLocal = new THREE.Vector3(0, 2, 0);
  /** 摄像机连续自动对焦（AF-C）平滑焦距与静止缓存 */
  private smoothFocusDist = 0;
  private cachedMatrixFocusDist = 0;
  private lastFocusDetail = -1;
  private lastFocusCamPos = new THREE.Vector3(Infinity, Infinity, Infinity);
  private focusRaycaster = new THREE.Raycaster();
  private focusCenterNdc = new THREE.Vector2(0, 0);
  private matrixUpdates?: InstanceUpdates;
  private themeUpdates?: InstanceUpdates;
  private renderState = new RenderState();
  private shadowState = new RenderState();
  private wasPureThemeTide = false;
  private renderedFrames = 0;
  private reusedFrames = 0;
  private visibility = new ArchiveVisibility();
  private drawCoverage = new ArchiveDrawCoverage();
  private shadowCoverage?: ArchiveShadowCoverage;
  private instanceCapacity = LOOP_COLUMNS * LOOP_ROWS;
  private drawnCells: ArchiveCell[] = [];
  private extraCoverage = false;
  setArchiveCoverage(extra: boolean) { this.extraCoverage = extra; }
  private model = new THREE.Group();
  /** 预挂于 this.model 的 2 盏特写轮廓点光（全程 visible=true、休眠时 intensity=0），锁死 NUM_POINT_LIGHTS=2 杜绝首次进特写全场景着色器重编译 */
  private deckRimKeyLight = new THREE.PointLight("#fffaf2", 0, 14, 2);
  private deckRimFillLight = new THREE.PointLight("#eef5ff", 0, 14, 2);
  private appearance = new CardAppearance();
  private decryption = new DecryptionController();
  private cursor = new THREE.Vector2();
  private raycaster = new THREE.Raycaster();
  private dummy = new THREE.Object3D();
  private cells: ArchiveCell[] = [];
  private selectedCell: ArchiveCell = { lane: 2, row: 12 };
  private looping = false;
  private coordinateOrigin: ArchiveCell = { lane: 0, row: 0 };
  private lift = { value: 0, velocity: 0 };
  private rail = { value: 0, velocity: 0 };
  private shoulder = { value: 12, velocity: 0 };
  private laneFocus = { value: 2, velocity: 0 };
  private columnCamera = { value: 0, velocity: 0 };
  private returnY: number | null = null;
  private canInspect = false;
  private clearance = 0;
  private pulseGain = 1;
  private idleGain = 0;
  private lastInteraction = 0;
  private scanTime = 29.1;
  private scanBlend = 0;
  private cameraAim = new THREE.Vector3();
  private outgoing: {
    group: THREE.Group;
    slot: number;
    cell: ArchiveCell;
    lift: { value: number; velocity: number };
    returnY: number | null;
    clarity: number;
  }[] = [];
  private pulses: { row: number; lane: number; time: number }[] = [];
  private pendingPulse: ArchiveCell | null = null;
  private selectedSlot = 76;
  /** 选中那张卡当前对应的记录下标（0–39）——点“抽出的那张卡”时用它，别用格子反算 */
  private selectedRecordIndex = 0;
  /** 最近一次拾取是否命中了抽出的那张卡 */
  private pickModelHit = false;
  private detail = 0;
  private targetDetail = 0;
  static readonly MIN_ARCHIVE_ZOOM = 1;
  static readonly MAX_ARCHIVE_ZOOM = 1.75;
  private archiveZoom = 1;
  private targetArchiveZoom = 1;
  /** 特写切歌三段式物理运镜：支持随身听机舱内开仓退带/换带/合盖（mode="deck"），以及无机身时的矩阵沉降兜底（mode="matrix"） */
  private detailSwap: {
    mode: "deck" | "matrix";
    phase: "sink" | "glide" | "rise" | "eject" | "swap" | "load";
    targetIndex: number;
    phaseElapsed: number;
    onMidpoint?: () => void;
    onRise?: () => void;
    midpointDone: boolean;
    riseDone: boolean;
  } | null = null;
  get isDetailSwapping() {
    return Boolean(this.detailSwap);
  }
  get isDetailTargetActive() {
    return this.targetDetail > 0.5;
  }
  /** 立即落地未完成的特写换带运镜，确保 targetDetail 回到 1 且 onMidpoint/onRise 回调完整触发，杜绝特写文字永久 opacity:0 */
  finishDetailSwap(restoreDetail = true) {
    const sw = this.detailSwap;
    if (!sw) return;
    this.detailSwap = null;
    this.deckTapeSlide = 0;
    this.deckCassetteFade = 1;
    this.heroRig?.setFadeOpacity(1);
    if (!sw.midpointDone) {
      this.select(sw.targetIndex);
      if (restoreDetail) this.snapTrackToSelectedCell();
      sw.midpointDone = true;
      sw.onMidpoint?.();
    }
    if (restoreDetail) {
      this.targetDetail = 1;
      this.detail = 1;
      this.targetRotation = 0;
      this.returnY = null;
      this.ensureTapeModelLoaded();
      this.decryption.enter(true);
      this.renderState.invalidate();
    }
    if (!sw.riseDone) {
      sw.riseDone = true;
      sw.onRise?.();
    }
  }
  private cancelDetailSwap(invokeRise = true) {
    const sw = this.detailSwap;
    if (!sw) return;
    this.detailSwap = null;
    this.deckTapeSlide = 0;
    this.deckCassetteFade = 1;
    this.heroRig?.setFadeOpacity(1);
    if (invokeRise && !sw.riseDone) {
      sw.riseDone = true;
      sw.onRise?.();
    }
  }
  private snapTrackToSelectedCell() {
    const targetPos = this.cellPosition(this.selectedCell);
    this.columnCamera.value = targetPos.x;
    this.columnCamera.velocity = 0;
    this.rail.value = -2.17 - targetPos.z;
    this.rail.velocity = 0;
    this.shoulder.value = this.selectedCell.row;
    this.shoulder.velocity = 0;
    this.laneFocus.value = this.selectedCell.lane;
    this.laneFocus.velocity = 0;
  }
  private reveal = 0;
  private targetReveal = 0;
  private last = 0;
  private pointer = new THREE.Vector2();
  private dragging = false;
  private hoverCell: ArchiveCell | null = null;
  private hoverLifts = new Map<string, number>();
  /** 退选磁带的原生实例回落高度表（零模型克隆、零重叠闪烁，切带时旧卡顺滑沉回队列） */
  private leavingLifts = new Map<string, number>();
  private archiveDrag = new ArchiveDrag();
  private dragTrack: DragPosition | null = null;
  private navigatingDrag = false;
  private archiveMomentum: { motion: ArchivePlaneMomentum; time: number } | null = null;
  private holdingArchive = false;
  private cancelPointer = () => {};
  private pendingHover: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'> | null = null;
  private flushHover = () => {};
  private rotation = 0;
  private targetRotation = 0;
  private light: THREE.DirectionalLight;
  private lightBase = new THREE.Vector3();
  private beatPulse = 0;
  private beatLevel = 0;
  private beatActive = false;
  private clock = 0;
  private loaded = false;
  private labelCanvas = document.createElement("canvas");
  private labelTexture?: THREE.CanvasTexture;
  private labelMark = new Image();
  /** 贴纸矩形（由 cassette-parts 的 layout 给出，scene 不再自己算） */
  private cassetteLabelRect?: { x: number; y: number; z: number; w: number; h: number };
  /** tape3d 导出的磁带模型，只在抽出的特写里替换显示 */
  private tapeModel?: THREE.Group;
  private cardFade = -1;
  private labelPlane?: THREE.Mesh;
  /** 阵列贴纸：每个实例在 8×5 图集里的 UV 偏移 */
  private labelTiles?: THREE.InstancedBufferAttribute;
  private labelTileData?: Float32Array;
  private labelTilesDirty = false;
  private cardParts: THREE.Object3D[] = [];
  private motion: MotionPreferences = fullMotion();
  private quality = normalizeQuality(undefined);
  private appliedQuality = "";
  private smaa = new SMAAPass();
  private aoKernelSize = 16;
  private displayHeight = 0;
  private layoutKind = "";
  private quietIdle = false;
  private cameraNeedsSnap = true;
  private idleShadowSkip = 0;
  private dragShadowSkip = 0;
  private wasDragThrottled = false;
  get isQuietIdle() { return this.quietIdle; }
  get isActivelyDragging() { return this.archiveDrag.active || Boolean(this.archiveMomentum); }
  onSelect?: (index: number, cell?: ArchiveCell, options?: { drag?: boolean }) => void;
  onHover?: (index: number | null) => void;
  onNavigate?: (axis: "row" | "lane", direction: number) => void;
  onContextRestored?: () => void;
  onDeckAction?: (action: DeckAction) => void;
  onDeckVolumeChange?: (volume: number) => void;
  constructor(
    private container: HTMLElement,
    private readonly selectionPulse = baselineSelectionWave,
    private readonly deferSelectionPulse = false,
    private readonly lightingLook: LightingLook = "baseline",
  ) {
    this.renderer = new THREE.WebGLRenderer({
      // 几何抗锯齿由 EffectComposer 2x MSAA 承担（省去双份交换链 MSAA）；保留 alpha + stencil 防止 Windows 透明大圆角窗体被 DirectComposition 硬件覆盖层击穿露黑角
      antialias: false,
      stencil: true,
      alpha: true,
      premultipliedAlpha: true,
      powerPreference: "high-performance",
    });
    // 记录实际使用的 GPU：软件渲染（SwiftShader/llvmpipe）时上层会据此降画质
    try {
      const gl = this.renderer.getContext();
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
      (window as unknown as { __gpuRenderer?: string }).__gpuRenderer = name;
    } catch {
      /* 拿不到就算了 */
    }
    this.renderer.setPixelRatio(
      Math.min(devicePixelRatio, 1.5) *
        Math.min(innerWidth / 1920, innerHeight / 1080),
    );
    this.renderer.setSize(container.clientWidth, container.clientHeight, false);
    this.renderer.info.autoReset = false;
    this.renderer.shadowMap.enabled = true;
    // All composer passes see the same geometry within one application frame.
    // Generate the shadow map in the beauty pass and reuse it in depth/normal passes.
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.domElement.setAttribute(
      "aria-label",
      "三维研究档案阵列，点击选择，左右拖动切列，上下拖动或滚轮切换列内档案",
    );
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.addEventListener("webglcontextlost", (ev) => {
      // 阻止浏览器永久放弃 WebGL2 上下文（避免系统睡眠/驱动抖动导致 3D 矩阵永久空白）
      ev.preventDefault();
      this.contextWasLost = true;
    }, { signal: this.inputEvents.signal });
    this.renderer.domElement.addEventListener("webglcontextrestored", () => {
      this.contextWasLost = true;
      this.detailGpuWarmed = false;
      resetComposerResizeCache(this.composer);
      this.light.shadow.needsUpdate = true;
      this.renderState.invalidate();
      this.shadowState.invalidate();
      this.resize();
      this.renderImmediate();
      this.onContextRestored?.();
    }, { signal: this.inputEvents.signal });
    this.scene.background = new THREE.Color("#eee8df");
    // The frame updates world matrices once after simulation; subsequent
    // beauty, normal, depth and transmission renders reuse those same matrices.
    this.scene.matrixWorldAutoUpdate = false;
    this.scene.fog = new THREE.Fog("#eee8df", 22, 47);
    this.light = createArchiveLighting(this.renderer, this.scene, lightingLook);
    // 提前把 2 盏特写轮廓点光以 intensity=0、visible=true 挂入 model，确保场景自第 0 帧起 NUM_POINT_LIGHTS 恒定为 2
    this.deckRimKeyLight.position.set(-1.6, 2.0, 0.9);
    this.deckRimFillLight.position.set(2.2, 0.8, 0.7);
    this.deckRimKeyLight.userData.ignoreThemeDim = true;
    this.deckRimFillLight.userData.ignoreThemeDim = true;
    this.model.add(this.deckRimKeyLight, this.deckRimFillLight);
    this.light.castShadow = true;
    Object.assign(this.light.shadow.camera, {
      left: -16,
      right: 16,
      top: 15,
      bottom: -15,
      near: 0.1,
      far: 45,
    });
    this.light.shadow.mapSize.set(2048, 2048);
    this.light.shadow.normalBias = lightingLook === "refined" ? 0.018 : 0.035;
    this.light.shadow.bias = lightingLook === "refined" ? -0.00012 : -0.0003;
    this.light.shadow.radius = 4;
    this.lightBase.copy(this.light.position);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(420, 420),
      new THREE.MeshStandardMaterial({ color: "#dfd3c2", roughness: 0.95 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.name = "archive-floor";
    floor.position.y = -4.63;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.camera.position.set(-62.26, 35.98, 43.28);
    this.cameraAim.set(-0.5, 1.1, 0.4);
    this.camera.fov = 6.15;
    this.camera.lookAt(this.cameraAim);
    // 升级主渲染目标至 4x MSAA+Depth（彻底消除特写 0.8mm 按键黑缝与亚克力斜边阶梯锯齿），
    // 搭配非 MSAA 无深度 rt2，兼顾锐利抗锯齿与低显存
    this.composer = new EffectComposer(
      this.renderer,
      new THREE.WebGLRenderTarget(1, 1, { samples: 4, depthBuffer: true, stencilBuffer: false }),
    );
    this.composer.renderTarget2.dispose();
    this.composer.renderTarget2 = new THREE.WebGLRenderTarget(1, 1, {
      samples: 0,
      depthBuffer: false,
      stencilBuffer: false,
    });
    this.composer.renderTarget2.texture.name = "EffectComposer.rt2";
    this.composer.readBuffer = this.composer.renderTarget1;
    this.composer.writeBuffer = this.composer.renderTarget2;
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.ao = new SharedDepthAO(
      this.scene,
      this.camera,
      container.clientWidth,
      container.clientHeight,
      this.aoKernelSize,
    );
    this.ao.kernelRadius = lightingLook === "refined" ? 0.44 : 0.38;
    this.ao.minDistance = 0.001;
    this.ao.maxDistance = 0.09;
    this.composer.addPass(this.ao);
    this.bokeh = new SharedDepthBokeh(this.scene, this.camera, {
      focus: 25,
      aperture: 0.0018,
      maxblur: 0.011,
    }, () => this.ao);
    this.composer.addPass(this.bokeh);
    this.smaa.enabled = false;
    this.composer.addPass(this.smaa);
    this.composer.addPass(new OutputPass());
    this.bindPointer();
  }
  async load(_assetUrl?: string) {
    this.labelMark.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(labelMarkSvg)}`;
    await this.labelMark.decode();
    const count = LOOP_COLUMNS * LOOP_ROWS;
    for (let index = 0; index < count; index++) {
      const cell = poolCell(index);
      this.cells.push(cell);
    }
    // 精确使用原 archive-cassette.glb 的数学包围盒尺寸与中心点（零误差 1:1 复现），
    // 免去开机下载并解析 3.56 MB 废弃旧几何的 ~28 MB 渲染进程内存峰值与 400ms 启动耗时
    const cardSize = new THREE.Vector3(5.010389804840088, 3.700000047683716, 0.37640000879764557);
    const cardCenter = new THREE.Vector3(0.005194902420043945, 1.850000023841858, 0.058200009167194366);
    this.cardCenterLocal.copy(cardCenter);
    (window as unknown as { __card?: unknown }).__card = {
      w: Math.round(cardSize.x * 1000) / 1000,
      h: Math.round(cardSize.y * 1000) / 1000,
      d: Math.round(cardSize.z * 1000) / 1000,
    };

    // 矩阵里的 288 槽位使用 Blender 专用轻模 LOD；
    // 抽出进入特写时无缝切到完整 41 零件精模 real-cassette.glb
    const lodUrl = publicAsset("assets/real-cassette-lod.glb");
    const realGltf = await loadRealCassetteGltf(lodUrl);
    const cassette = buildMatrixRealCassetteParts(realGltf.scene, cardSize, cardCenter);
    // 合并几何提取完毕后立刻释放源 GLB 树并清除其缓存项，确保托盘深休眠后二次重挂载可干净重载
    disposeThreeTree(realGltf.scene);
    clearRealCassetteGltfCache(lodUrl);
    for (const [name, geom] of cassette.parts) {
      const mat = new THREE.MeshPhysicalMaterial({ name, ior: 1.46 });
      mat.envMapIntensity = 0.6;
      if (name === "Frosted_Polymer") {
        mat.color.set("#fffdfa");
        mat.transmission = 0.9;
        mat.thickness = 0.12;
        mat.roughness = 0.21;
        mat.ior = 1.46;
        mat.attenuationColor = new THREE.Color("#eee6df");
        mat.attenuationDistance = 2;
      }
      if (name === "Internal_Ceramic") {
        mat.color.set(this.lightingLook === "refined" ? "#c4baae" : "#c7beb6");
        mat.roughness = 0.6;
      }
      if (name === "Printed_Label") mat.color.set("#eae5dc");
      if (name === "Ivory_Edges") {
        mat.color.set("#f0e7df");
        mat.roughness = 0.31;
        mat.transmission = 0.65;
        mat.thickness = 0.04;
      }
      if (name === "Optical_Diffuser") {
        mat.color.set("#e2dad4");
        mat.transmission = 0;
        mat.roughness = 0.7;
      }
      if (name === "Subsurface_Optics") {
        mat.color.set(this.lightingLook === "refined" ? "#b9a796" : "#b9aba1");
        mat.roughness = 0.48;
        mat.metalness = 0.05;
      }
      if (name === "Optical_Edges") {
        // Internal refractive shoulders must be in the opaque capture: WebGL's
        // screen-space transmission cannot recursively sample another glass mesh.
        mat.transmission = 0;
        mat.color.set(this.lightingLook === "refined" ? "#d8c7b5" : "#d4c7be");
        mat.roughness = 0.26;
        mat.metalness = 0.08;
      }
      configureInternalOptics(name, mat);
      // 我们的磁带材质放在它们那套按名调参之后，最终以磁带为准
      applyCassetteMaterial(name, mat, this.renderer);
      if (name === "Frosted_Polymer") {
        // 真玻璃：透射 + 厚度 + IOR + 低粗糙度，反射来自 scene.environment
        mat.transmission = 0.92;
        mat.thickness = 0.18;
        mat.ior = 1.5;
        mat.attenuationDistance = 2.2;
        mat.attenuationColor = new THREE.Color("#e6ded4");
        mat.roughness = 0.06;
        mat.metalness = 0;
        mat.envMapIntensity = 1.6;
        mat.clearcoat = 1;
        mat.clearcoatRoughness = 0.03;
        mat.transparent = true;
        mat.opacity = 1;
        mat.depthWrite = false;
      }
      // 抬升中的这张卡沿用矩阵那套外观：确保“拿起来前”和“拿起来后”是同一台东西
      this.applyArrayLook(name, mat);
      if (name === "Carbon_Ink") continue;
      const selectedMesh = new THREE.Mesh(geom, mat);
      // 绘制顺序固定：内部件先画（写深度），半透明壳最后画且不写深度，
      // 这样"拉出来的磁带"不会一会儿在壳前、一会儿在壳后（穿透排序抖动）
      if (name === "Frosted_Polymer") {
        selectedMesh.renderOrder = 20;
        mat.depthWrite = false;
      } else {
        selectedMesh.renderOrder = 0;
        mat.depthWrite = true;
      }
      selectedMesh.userData.surface = name;
      selectedMesh.castShadow = name === "Optical_Diffuser";
      selectedMesh.receiveShadow = true;
      this.model.add(selectedMesh);
      this.cardParts.push(selectedMesh);
      // Only the shell, edge and fasteners remain visible within tightly packed rows.
      // Keep sub-millimetre optical/typographic geometry on the extracted cassette.
      if (
        ![
          "Frosted_Polymer",
          "Ivory_Edges",
          "Titanium_Fasteners",
          "Index_Inlay",
          "Optical_Diffuser",
          "Printed_Label",
        ].includes(name)
      ) {
        this.appearance.register(name, mat);
        continue;
      }
      const arrayMat = mat.clone();
      this.applyArrayLook(name, arrayMat);
      if (name === "Printed_Label") this.setupArrayLabel(geom, arrayMat, count);
      this.appearance.register(name, mat, arrayMat);
      if (!this.themeAttribute) {
        const initThemes = new Float32Array(count);
        initThemes.fill(this.themeAmount);
        this.themeAttribute = new THREE.InstancedBufferAttribute(initThemes, 1).setUsage(THREE.DynamicDrawUsage);
      }
      geom.setAttribute("archiveTheme", this.themeAttribute);
      themeMaterial(arrayMat, name, true, this.subduedIndex);
      const inst = new THREE.InstancedMesh(geom, arrayMat, count);
      // All surfaces move rigidly together; share the transform buffer on the GPU.
      inst.instanceMatrix = this.instances[0]?.instanceMatrix ?? inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      inst.castShadow = name === "Optical_Diffuser";
      inst.receiveShadow = true;
      inst.frustumCulled = false;
      // 矩阵背景磁带的 AO 接触暗角与景深深度由下方等尺寸 12 面实体盒代理承担（99.95% 省面，主彩色通道 100% 保持原高精几何）
      inst.userData.excludeFromAO = true;
      // 玻璃壳最后画，内部件先写深度，减少前后翻转
      if (name === "Frosted_Polymer") inst.renderOrder = 20;
      this.instances.push(inst);
      this.scene.add(inst);
    }
    // 12 面双面实心盒体：同时用于拾取代理（防穿透免 4 万面遍历）与阵列 2048 柔边阴影投射（阴影三角形直降 99.9%）
    const pickGeom = new THREE.BoxGeometry(
      REAL_W * cassette.scale,
      REAL_H * cassette.scale,
      10.4 * REAL_MM * cassette.scale,
    );
    pickGeom.translate(cardCenter.x, cardCenter.y, cardCenter.z);
    this.shadowCoverage = new ArchiveShadowCoverage(
      this.instances.find(mesh => mesh.castShadow)!,
      pickGeom,
    );
    this.scene.add(this.shadowCoverage.mesh);
    // 拾取只用第一个实例网格。给它一个固定的大包围球：既不必每帧 O(n) 重算，
    // 也不会因为实例矩阵每帧移动而失效（射线检测再逐个实例精确判定）。
    if (this.instances[0]) {
      this.instances[0].boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 100);
      const pickMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
      const proxy = new THREE.InstancedMesh(pickGeom, pickMat, count);
      proxy.instanceMatrix = this.instances[0].instanceMatrix;
      proxy.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 100);
      proxy.updateMatrixWorld(true);
      this.pickProxy = proxy;

      // 选中磁带 this.model 的独立 12 面代理盒（不加入场景渲染，仅用于 pickCell 与 AF-C 测距）
      const modelProxy = new THREE.Mesh(pickGeom, pickMat);
      modelProxy.matrixAutoUpdate = false;
      this.modelPickProxy = modelProxy;

      // 阵列 12 面实体盒 AO/景深深度代理：与实例阵列共享 instanceMatrix，仅在 SharedDepthAO 通道开启，
      // 彻底免去每帧对 200+ 盘背景磁带再跑一遍 800 万三角面的法线/深度通道，视觉 100% 一致
      const aoProxy = new THREE.InstancedMesh(pickGeom, new THREE.MeshBasicMaterial(), count);
      aoProxy.name = "archive-ao-proxy";
      aoProxy.instanceMatrix = this.instances[0].instanceMatrix;
      aoProxy.frustumCulled = false;
      aoProxy.visible = false;
      aoProxy.userData.aoOnly = true;
      this.aoProxy = aoProxy;
      this.scene.add(aoProxy);
    }
    this.labelCanvas.width = 1024;
    this.labelCanvas.height = 440;
    this.labelTexture = new THREE.CanvasTexture(this.labelCanvas);
    this.labelTexture.colorSpace = THREE.SRGBColorSpace;
    this.labelTexture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(0.99, 0.46),
      new THREE.MeshBasicMaterial({
        map: this.labelTexture,
        toneMapped: false,
        transparent: true,
        depthWrite: false,
      }),
    );
    if (this.cassetteLabelRect) {
      const rect = this.cassetteLabelRect;
      label.geometry.dispose();
      label.geometry = buildLabelGeometry({
        width: cardSize.x,
        height: cardSize.y,
        depth: cardSize.z,
      }) as unknown as THREE.PlaneGeometry;
      label.position.set(rect.x, rect.y, rect.z + 0.016);
    } else {
      label.position.set(-1.36, 3.04, 0.255);
    }
    label.visible = false;
    this.labelPlane = label;
    this.model.add(label);
    this.cardParts.push(label);
    this.appearance.prepare(this.model);
    this.appearance.apply(this.model, 0);
    this.drawLabel(0);
    this.scene.add(this.model);
    this.model.position.copy(this.cellPosition(poolCell(this.selectedSlot)));
    this.heroCardSize = cardSize.clone();
    this.loaded = true;
    // 40,204 面特写精模 real-cassette.glb 改为首次进入特写前按需加载，省去开机阶段 ~25 MB 内存/显存占用
  }

  /**
   * 特写用的磁带模型：由 tape3d 页面直接导出（同一份几何与材质），
   * 只在卡片抬起后显示；阵列里仍是原卡片，互不影响。
   */
  /**
   * 精细磁带（tape3d 导出）。材质、深度、渲染顺序一律保持导出原样；
   * 这里只做缩放、定位和可见性。
   */

  // ===== 播放驱动：Blender IEC 60094 形态键卷径 + 逆时针齿轮自转 + 真实外切磁带 + Aureel Slab-01 随身听 =====
  private heroRig?: HeroRealCassetteRig;
  private deckRig?: AureelDeckRig;
  private deckModel?: THREE.Group;
  private deckModelPromise?: Promise<void>;
  private deckManualOpen = false;
  private deckVolume = 0.75;
  private deckDoorCurrentRad = 0;
  private deckTapeSlide = 0;
  private deckCassetteFade = 1;
  private deckEnterActive = false;
  private deckEnterClock = 0;
  private deckExitActive = false;
  private deckExitClock = 0;
  private deckLastPresence = 0;
  private deckLastDockBlend = 0;
  private deckExitStartPresence = 0;
  private deckExitStartDockBlend = 0;
  private deckExitStartDoorRad = 0;
  private deckExitStartSlide = 0;
  /** 本帧真实渲染的垂直视口跨度（世界单位），用于将随身听/磁带缩放与真实焦距 0ms 同相锁死，根除进场缩水与退场膨胀 */
  private renderedSpan = 0;
  private lastTargetSpan = 0;
  private readonly deckProjTop = new THREE.Vector3();
  private readonly deckProjBot = new THREE.Vector3();
  private deckHoverControl: DeckControlId | null = null;
  private deckVolDragging = false;
  private readonly deckPosePos = new THREE.Vector3();
  private readonly deckPoseRotX = { value: 0 };
  private heroAngleL = 0.25;
  private heroAngleR = 1.65;
  private heroRollerAngle = 0;
  private lastThemeAmount = 0;
  private tapeProgress = 0;
  private tapePlaying = false;
  private tapeDuration = 0;
  private tapeSpinners: THREE.Object3D[] = [];
  private tapeRibbonMesh?: THREE.Mesh;
  private tapeHalfWidth = 0.0334;
  private tapeReelL = new THREE.Vector3(-0.42, 1.783, 0.78);
  private tapeReelR = new THREE.Vector3(0.42, 1.783, 0.78);
  private tapeRollL = new THREE.Vector3(-0.66, 1.213, 0.78);
  private tapeRollR = new THREE.Vector3(0.66, 1.213, 0.78);
  private tapeRollR2 = 0.029;
  private tapePacks: THREE.Object3D[] = [];
  private tapeLastProgress = -1;
  private tapeFullR = 0.6115;
  private tapeHubR = 0.5112;

  setPlayback(progress: number, playing: boolean, duration = 0) {
    this.tapeProgress = Math.min(1, Math.max(0, progress));
    this.tapePlaying = playing;
    this.tapeDuration = duration;
    if (playing && this.deckManualOpen && !this.detailSwap) {
      this.deckManualOpen = false;
    }
  }

  setDeckVolume(volume: number) {
    this.deckVolume = THREE.MathUtils.clamp(volume, 0, 1);
    this.deckRig?.setTargetVolume(this.deckVolume);
  }

  setDeckSpectrum(
    bands: Float32Array | null,
    playing: boolean,
    hasRealFft: boolean,
    beatLevel = 0,
    beatPulse = 0,
  ) {
    this.deckRig?.setSpectrum(bands, playing, hasRealFft, beatLevel, beatPulse);
  }

  pulseDeckButton(btn: Exclude<DeckControlId, "volume">) {
    this.deckRig?.pulseButton(btn);
    this.lastInteraction = this.clock;
    this.renderState.invalidate();
  }

  get isDeckDoorOpen(): boolean {
    return this.deckManualOpen;
  }

  setDeckDoorOpen(open: boolean) {
    this.deckEnterActive = false;
    this.deckExitActive = false;
    this.deckManualOpen = Boolean(open);
    this.lastInteraction = this.clock;
    this.renderState.invalidate();
  }

  /** 贴纸同步当前歌曲封面（null = 退回纸面占位） */
  setCover(cover?: string | null, title?: string, artist?: string) {
    applyStickerCover(cover ?? null, title ?? "", artist ?? "");
  }

  /** 阵列里每盘磁带显示自己那首歌的封面 */
  setArrayCovers(list: Array<{ url: string | null; title: string; artist: string }>) {
    const w = window as unknown as { __arrayPushes?: number };
    w.__arrayPushes = (w.__arrayPushes ?? 0) + 1;
    ensureArrayAtlas(this.renderer);
    applyArrayCovers(list);
  }

  /** 阵列贴纸材质：图集 + 每实例 UV 偏移（同一份几何，40 个实例各不相同） */
  private setupArrayLabel(
    geom: THREE.BufferGeometry,
    mat: THREE.MeshPhysicalMaterial,
    count: number,
  ) {
    mat.map = ensureArrayAtlas(this.renderer);
    const data = new Float32Array(count * 2);
    const attribute = new THREE.InstancedBufferAttribute(data, 2).setUsage(THREE.DynamicDrawUsage);
    geom.setAttribute("labelTile", attribute);
    this.labelTiles = attribute;
    this.labelTileData = data;
    const previous = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      previous?.call(mat, shader, renderer);
      shader.vertexShader = "attribute vec2 labelTile;\n" + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        "#include <uv_vertex>",
        `#include <uv_vertex>\n  vMapUv = vMapUv * vec2(${1 / ATLAS_COLS}, ${1 / ATLAS_ROWS}) + labelTile;`,
      );
    };
    mat.needsUpdate = true;
    (window as unknown as { __labelArray?: unknown }).__labelArray = { mat, geom, attr: attribute };
  }

  /** 离场卡片冻结贴纸：把当前画布拷一份给它，之后活画布再变都与它无关 */
  private freezeCardSticker(group: THREE.Object3D) {
    const texture = snapshotStickerTexture();
    if (!texture) return;
    let applied = 0;
    group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (o.userData.surface !== "Printed_Label" && o.userData.surface !== "Printed_Canvas") return;
      const source = o.material as THREE.MeshStandardMaterial;
      if (!source) return;
      // clone 出来再改 map：clone 与活模型共享材质，直接改会把当前这张也冻住
      const material = source.clone();
      material.map = texture;
      material.needsUpdate = true;
      o.material = material;
      o.userData.ownedMap = texture;
      applied += 1;
    });
    if (!applied) texture.dispose();
  }

  /** 写某个实例的贴纸 UV：单元格 → 曲目 → 图集行列 */
  private updateLabelTile(index: number, cell: ArchiveCell) {
    const data = this.labelTileData;
    if (!data) return;
    // 与选中、读取共用同一套「单元格 → 曲目」换算（行列按列内 8 首循环）
    const record = fileAtCell(cell);
    if (record === undefined) return;
    const u = (record % ATLAS_COLS) / ATLAS_COLS;
    // CanvasTexture 默认 flipY，图集第 r 行在 V 轴上是从上往下数的
    const v = 1 - (Math.floor(record / ATLAS_COLS) + 1) / ATLAS_ROWS;
    const offset = index * 2;
    if (data[offset] !== u || data[offset + 1] !== v) {
      data[offset] = u;
      data[offset + 1] = v;
      this.labelTilesDirty = true;
    }
  }

  /** 外切线：返回两个圆上的切点（want = 期望法线 x 的符号） */
  private extTangent(
    ax: number, ay: number, ar: number,
    bx: number, by: number, br: number,
    want: number,
  ): { ax: number; ay: number; bx: number; by: number } | null {
    const dx = bx - ax;
    const dy = by - ay;
    const d = Math.hypot(dx, dy);
    if (d < 1e-6) return null;
    const ux = dx / d;
    const uy = dy / d;
    const c = (ar - br) / d;
    const disc = 1 - c * c;
    if (disc <= 0) return null;
    const q = Math.sqrt(disc);
    // 按 tape3d 的规则：取"法线朝外"的那条外切线
    // （左卷 n.x<0 从卷外侧绕出；右卷 n.x>0），否则会走到两圆内侧
    for (const n of [
      { nx: ux * c - uy * q, ny: uy * c + ux * q },
      { nx: ux * c + uy * q, ny: uy * c - ux * q },
    ]) {
      if (Math.abs(n.nx) < 1e-6) continue;
      if (Math.sign(n.nx) !== Math.sign(want)) continue;
      return {
        ax: ax + n.nx * ar,
        ay: ay + n.ny * ar,
        bx: bx + n.nx * br,
        by: by + n.ny * br,
      };
    }
    return null;
  }

  /** 每帧重建带面：切线 → 绕左轮弧 → 底边 → 绕右轮弧 → 切线 */
  private rebuildRibbon() {
    const mesh = this.tapeRibbonMesh;
    if (!mesh) return;
    const span = this.tapeFullR ** 2 - this.tapeHubR ** 2;
    const p = this.tapeProgress;
    const rL = Math.sqrt(Math.max(this.tapeHubR ** 2, this.tapeFullR ** 2 - span * p));
    const rR = Math.sqrt(Math.max(this.tapeHubR ** 2, this.tapeHubR ** 2 + span * p));

    const cL = this.tapeReelL;
    const cR = this.tapeReelR;
    const wL = this.tapeRollL;
    const wR = this.tapeRollR;
    const rr = this.tapeRollR2;

    const tL = this.extTangent(cL.x, cL.y, rL, wL.x, wL.y, rr, -1);
    const tR = this.extTangent(wR.x, wR.y, rr, cR.x, cR.y, rR, +1);

    const pts: Array<[number, number]> = [];
    if (tL && tR) {
      const line = (x0: number, y0: number, x1: number, y1: number, n: number) => {
        for (let i = 0; i <= n; i += 1) {
          pts.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
        }
      };
      // ① 左卷 → 左轮 切线
      line(tL.ax, tL.ay, tL.bx, tL.by, 8);
      // ② 绕左轮：从切点走到最低点，只走 |Δ| ≤ 90° 的短弧
      const aStart = Math.atan2(tL.by - wL.y, tL.bx - wL.x);
      const aEnd = -Math.PI / 2;
      let d = aEnd - aStart;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      const steps = 12;
      for (let i = 1; i <= steps; i += 1) {
        const ang = aStart + (d * i) / steps;
        pts.push([wL.x + Math.cos(ang) * rr, wL.y + Math.sin(ang) * rr]);
      }
      // ③ 底边
      const bottomY = wL.y - rr;
      line(wL.x, bottomY, wR.x, bottomY, 10);
      // ④ 绕右轮：从最低点走到切点，同样只走短弧
      const bStart = -Math.PI / 2;
      const bEnd = Math.atan2(tR.ay - wR.y, tR.ax - wR.x); // 弧收在轮上的切点
      let e = bEnd - bStart;
      while (e > Math.PI) e -= Math.PI * 2;
      while (e < -Math.PI) e += Math.PI * 2;
      for (let i = 1; i <= steps; i += 1) {
        const ang = bStart + (e * i) / steps;
        pts.push([wR.x + Math.cos(ang) * rr, wR.y + Math.sin(ang) * rr]);
      }
      // ⑤ 右轮 → 右卷 切线
      line(tR.ax, tR.ay, tR.bx, tR.by, 8);   // 从右轮弧终点接上，方向不能再反
    }

    const pos = mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    const half = this.tapeHalfWidth;
    const used = Math.min(pts.length, Math.floor(pos.count / 2));
    for (let k = 0; k < used; k += 1) {
      const [x, y] = pts[k];
      pos.setXYZ(k * 2, x, y, half);
      pos.setXYZ(k * 2 + 1, x, y, -half);
    }
    if (used > 0) {
      const [lx, ly] = pts[used - 1];
      for (let k = used; k * 2 + 1 < pos.count; k += 1) {
        pos.setXYZ(k * 2, lx, ly, half);
        pos.setXYZ(k * 2 + 1, lx, ly, -half);
      }
    }
    (window as unknown as { __path?: unknown }).__path = pts.map(([x, y]) => [+x.toFixed(3), +y.toFixed(3)]);
    pos.needsUpdate = true;
    mesh.geometry.computeBoundingBox();
    mesh.geometry.computeBoundingSphere();
    {
      const bb = mesh.geometry.boundingBox!;
      (window as unknown as { __ribbonBox?: unknown }).__ribbonBox = {
        minX: +bb.min.x.toFixed(3), maxX: +bb.max.x.toFixed(3),
        minY: +bb.min.y.toFixed(3), maxY: +bb.max.y.toFixed(3),
        minZ: +bb.min.z.toFixed(3), maxZ: +bb.max.z.toFixed(3),
        verts: used,
      };
    }
  }

  // 只给外壳做暗色适配：底色 + 玻璃程度一起向矩阵那种磨砂灰靠，
  // 齿轮、贴纸、压带垫与几何都不碰
  private shellTint: {
    mat: THREE.MeshPhysicalMaterial;
    color: THREE.Color;
    transmission: number;
    roughness: number;
    clearcoat: number;
    envMapIntensity: number;
  }[] = [];

  private syncShellTint(amount: number) {
    if (this.shellTint.length && Math.abs(this.lastThemeAmount - amount) < 1e-4) {
      this.heroRig?.applyTheme(amount);
      this.deckRig?.applyTheme(amount);
      return;
    }
    this.lastThemeAmount = amount;
    this.heroRig?.applyTheme(amount);
    this.deckRig?.applyTheme(amount);
    if (!this.shellTint.length) {
      this.model.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        const mat = child.material as THREE.MeshPhysicalMaterial;
        if (!mat?.color) return;
        const surface = String(child.userData.surface ?? "");
        const name = String(mat.name ?? "");
        // 只认带透射的玻璃外壳；其余零件（齿轮、贴纸、压带垫）都不动
        const glassy = mat.transmission > 0.4;
        if (!glassy && surface !== "Frosted_Polymer" && !name.startsWith("Frosted_Polymer")) return;
        this.shellTint.push({
          mat,
          color: mat.color.clone(),
          transmission: mat.transmission,
          roughness: mat.roughness,
          clearcoat: mat.clearcoat,
          envMapIntensity: mat.envMapIntensity,
        });
      });
    }
    for (const entry of this.shellTint) {
      entry.mat.color.copy(entry.color).lerp(SHELL_DARK, amount);
      // 与矩阵和特写外壳统一为同一套明暗聚碳酸酯参数（亮色高透微烟 / 暗色深黑曜水晶，绝不半空变白）
      entry.mat.transmission = 0;
      entry.mat.opacity = THREE.MathUtils.lerp(0.34, 0.68, amount);
      entry.mat.clearcoat = THREE.MathUtils.lerp(1.0, 0.78, amount);
      entry.mat.envMapIntensity = THREE.MathUtils.lerp(1.72, 0.95, amount);
    }
  }

  /** 按进度驱动 Blender 形态键卷径（内径锁定齿轮外缘不内缩）、逆时针转动齿轮与动态外切磁带 */
  private driveTape(dt: number) {
    // timeupdate 每秒只有几次；这里按 dt 自行推进，齿轮/带面才是连续的
    if (this.tapePlaying && this.tapeDuration > 0) {
      this.tapeProgress = Math.min(1, this.tapeProgress + dt / this.tapeDuration);
    }
    const p = this.tapeProgress;

    if (this.heroRig) {
      const rig = this.heroRig;
      const area = REAL_FULL_R * REAL_FULL_R - REAL_EMPTY_R * REAL_EMPTY_R;
      const rL = Math.sqrt(REAL_EMPTY_R * REAL_EMPTY_R + area * (1 - p));
      const rR = Math.sqrt(REAL_EMPTY_R * REAL_EMPTY_R + area * p);
      const wL = Math.max(0, Math.min(1, (REAL_FULL_R - rL) / (REAL_FULL_R - REAL_EMPTY_R)));
      const wR = Math.max(0, Math.min(1, (REAL_FULL_R - rR) / (REAL_FULL_R - REAL_EMPTY_R)));

      for (const m of rig.packLMeshes) {
        if (m.morphTargetInfluences && m.morphTargetInfluences.length > 0) m.morphTargetInfluences[0] = wL;
      }
      for (const m of rig.packRMeshes) {
        if (m.morphTargetInfluences && m.morphTargetInfluences.length > 0) m.morphTargetInfluences[0] = wR;
      }

      const delta = this.tapeLastProgress < 0 ? 0 : p - this.tapeLastProgress;
      this.tapeLastProgress = p;
      // 播放时顺滑逆时针推进（开仓换带或手动开仓检视时自动停轴）；暂停时仅手动大幅拖动进度条才联动走带
      const spindlesEngaged = !this.deckManualOpen && this.detailSwap?.mode !== "deck" && this.deckDoorCurrentRad < 0.08;
      if (this.tapePlaying && spindlesEngaged && dt > 0) {
        const linearSpeed = 0.24;
        this.heroAngleL += (linearSpeed / Math.max(REAL_HUB_R, rL)) * dt;
        this.heroAngleR += (linearSpeed / Math.max(REAL_HUB_R, rR)) * dt;
        this.heroRollerAngle += (linearSpeed / (2.28 * 0.02)) * dt;
      } else if (Math.abs(delta) > 0.002) {
        const travel = delta * 9.5;
        this.heroAngleL += travel / Math.max(REAL_HUB_R, rL);
        this.heroAngleR += travel / Math.max(REAL_HUB_R, rR);
        this.heroRollerAngle += travel / (2.28 * 0.02);
      }

      if (rig.hubL) rig.hubL.rotation.z = this.heroAngleL;
      if (rig.hubR) rig.hubR.rotation.z = this.heroAngleR;
      if (rig.packL) rig.packL.rotation.z = this.heroAngleL;
      if (rig.packR) rig.packR.rotation.z = this.heroAngleR;
      if (rig.rollerL) rig.rollerL.rotation.z = this.heroRollerAngle;
      if (rig.rollerR) rig.rollerR.rotation.z = this.heroRollerAngle;
      this.deckRig?.syncSpindles(this.heroAngleL, this.heroAngleR);

      updateRealTapeRibbonGeometry(rig.ribbonGeom, rL, rR);
      (window as unknown as { __tapeState?: unknown }).__tapeState = {
        p: +p.toFixed(3),
        wL: +wL.toFixed(3),
        wR: +wR.toFixed(3),
        rL: +(rL / 0.02).toFixed(1),
        rR: +(rR / 0.02).toFixed(1),
      };
      return;
    }

    const span = this.tapeFullR ** 2 - this.tapeHubR ** 2;
    const rL = Math.sqrt(Math.max(this.tapeHubR ** 2, this.tapeFullR ** 2 - span * p));
    const rR = Math.sqrt(Math.max(this.tapeHubR ** 2, this.tapeHubR ** 2 + span * p));

    for (const pack of this.tapePacks) {
      const isLeft = pack.userData.tapeLeft === true;
      const base = isLeft ? this.tapeFullR : this.tapeHubR;
      const target = isLeft ? rL : rR;
      // 左卷以满卷为基准、右卷以空卷为基准 → 播放到底时左空右满
      pack.scale.setScalar(Math.max(0.2, target / base));
    }

    (window as unknown as { __tapeState?: unknown }).__tapeState = {
      p: +p.toFixed(3),
      packs: this.tapePacks.map((v) => +v.scale.x.toFixed(3)),
      rL: +rL.toFixed(3),
      rR: +rR.toFixed(3),
      fullR: this.tapeFullR,
      emptyR: this.tapeHubR,
    };
    const delta = this.tapeLastProgress < 0 ? 0 : p - this.tapeLastProgress;
    this.tapeLastProgress = p;
    if (delta !== 0) {
      const travel = Math.abs(delta) * 18;
      const dir = delta > 0 ? 1 : -1;
      for (const spinner of this.tapeSpinners) {
        const isLeft = spinner.userData.tapeLeft === true;
        const wheel = Math.max(0.05, isLeft ? rL : rR);
        // 两卷同向转（磁带从底部由左往右走）；只是半径不同导致角速度不同
        spinner.rotation.z += (dir * travel) / wheel;
      }
    }
    this.rebuildRibbon();
  }

  /** 矩阵与抬升磁带统一的 Cycles 高透水晶聚碳酸酯 + 扫描棉纸 PBR 材质（与 Slab-01 机舱内 100% 同源无色差） */
  private applyArrayLook(name: string, mat: THREE.MeshPhysicalMaterial): void {
    applyCassetteArrayMaterial(name, mat, this.renderer);
    if (name === "Frosted_Polymer") {
      mat.transmission = 0;
      mat.roughness = 0.055;
      mat.metalness = 0.02;
      mat.ior = 1.585;
      mat.reflectivity = 0.98;
      mat.envMapIntensity = 1.72;
      mat.clearcoat = 1.0;
      mat.clearcoatRoughness = 0.025;
      mat.transparent = true;
      mat.opacity = 0.34;
      mat.depthWrite = false;
      mat.color.set("#aeb7c2");
    } else if (name === "Optical_Diffuser") {
      mat.color.set("#2e1c14"); // 深棕氧化铁磁带卷
      mat.roughness = 0.36;
      mat.metalness = 0.12;
      mat.clearcoat = 0.35;
      mat.clearcoatRoughness = 0.20;
    } else if (name === "Ivory_Edges") {
      mat.transmission = 0;
      mat.color.set("#f5f2eb");
      mat.roughness = 0.26;
      mat.clearcoat = 0.14;
      mat.clearcoatRoughness = 0.22;
    } else if (name === "Index_Inlay") {
      mat.color.set("#d89048");
      mat.metalness = 0.92;
      mat.roughness = 0.22;
    } else if (name === "Titanium_Fasteners") {
      mat.color.set("#c4ccd6");
      mat.metalness = 0.96;
      mat.roughness = 0.16;
      mat.envMapIntensity = 1.45;
    } else if (name === "Printed_Label") {
      const paperMaps = getScannedPaperMaps();
      mat.color.set("#ffffff");
      mat.normalMap = paperMaps.normal;
      mat.normalScale = new THREE.Vector2(0.16, 0.16);
      mat.roughnessMap = paperMaps.roughness;
      mat.roughness = 0.86;
      mat.metalness = 0.0;
    }
  }

  private heroCardSize?: THREE.Vector3;
  private tapeModelPromise?: Promise<void>;
  private detailGpuWarmed = false;
  private detailPrewarmScheduled = false;

  /**
   * 后台静默预载 Aureel Slab-01 随身听与精模磁带：
   * 拉取解析双 GLB + 构建工作室 PMREM/拉丝/棉纸纹理 + KHR_parallel_shader_compile 异步预编译全部自定义 GLSL 着色器，
   * 彻底消灭首次点进特写界面时的卡顿与掉帧（不影响开机首屏，驻留矩阵期间 0 额外绘制开销）。
   */
  prewarmDetailHardware(): void {
    if (!this.loaded || this.traySuspended || !this.heroCardSize) return;
    if (this.deckModel && this.tapeModel) {
      this.warmDetailGpuPipelines();
      return;
    }
    this.ensureTapeModelLoaded();
  }

  private warmDetailGpuPipelines(): void {
    if (this.detailGpuWarmed || !this.loaded || this.traySuspended) return;
    if (!this.deckModel || !this.tapeModel || !this.deckRig || !this.heroRig) return;
    this.detailGpuWarmed = true;
    const loadGen = this.traySuspendGen;
    const deck = this.deckModel;
    const tape = this.tapeModel;
    const deckRig = this.deckRig;
    const heroRig = this.heroRig;

    // 1. 提前上传全部拉丝钢/微珠塑料/Cycles 2K AO/棉纸/环境贴图到显存
    const seenTex = new Set<THREE.Texture>();
    const uploadMaps = (root: THREE.Object3D) => {
      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const raw of mats) {
          const m = raw as Partial<THREE.MeshPhysicalMaterial> | undefined;
          if (!m) continue;
          for (const tex of [m.map, m.normalMap, m.roughnessMap, m.bumpMap, m.aoMap, m.envMap]) {
            if (tex && !seenTex.has(tex)) {
              seenTex.add(tex);
              this.renderer.initTexture(tex);
            }
          }
        }
      });
    };
    uploadMaps(deck);
    uploadMaps(tape);

    // 2. 关键：必须绑定与 EffectComposer.renderTarget1 完全同规格（4x MSAA + Linear + NoToneMapping）的 1×1 离屏 RenderTarget，
    //    否则默认 screen target (null) 会按 ACESFilmic + SRGB_TRANSFER 编译出另一套着色器，导致首次进特写 100% 缓存未命中！
    //    且必须先 await 态 A（半透进场态 p=0.5）全部后台编译完成并热绘，再编译并热绘态 B（不透明稳态 p=1.0），
    //    杜绝同帧二次覆写 currentProgram，彻底把首次点击的 [2407ms, 1691ms] 双尖峰打到 0 阻塞！
    const warmRt = new THREE.WebGLRenderTarget(1, 1, {
      samples: 4,
      depthBuffer: true,
      stencilBuffer: false,
    });

    const isStale = () =>
      this.traySuspended ||
      loadGen !== this.traySuspendGen ||
      !this.loaded ||
      this.deckModel !== deck ||
      this.tapeModel !== tape ||
      this.targetDetail > 0.5 ||
      this.detail > 0.05;

    const warmVariant = async (presence: number, heroFade: number) => {
      if (isStale()) return;
      const prevDeckVis = deck.visible;
      const prevTapeVis = tape.visible;
      const prevPresence = deckRig.getPresence();
      const prevHeroFade = this.deckCassetteFade;
      const prevTarget = this.renderer.getRenderTarget();
      let compilePromise: Promise<THREE.Object3D>;
      try {
        this.renderer.setRenderTarget(warmRt);
        deckRig.setPresence(presence);
        heroRig.setFadeOpacity(heroFade);
        deck.visible = true;
        tape.visible = true;
        this.model.updateMatrixWorld(true);
        compilePromise = this.renderer.compileAsync(this.model, this.camera, this.scene);
      } finally {
        this.renderer.setRenderTarget(prevTarget);
        deckRig.setPresence(prevPresence);
        heroRig.setFadeOpacity(prevHeroFade);
        deck.visible = prevDeckVis;
        tape.visible = prevTapeVis;
        this.model.updateMatrixWorld(true);
      }
      await compilePromise;
      if (isStale()) return;
      // 全部着色器已在后台线程编译链接就绪，此时执行 1×1 4xMSAA 离屏绘制仅耗时 ~2ms，把全部 VAO/PSO 一次性锁进显存
      const curDeckVis = deck.visible;
      const curTapeVis = tape.visible;
      const curPresence = deckRig.getPresence();
      const curHeroFade = this.deckCassetteFade;
      const rtBeforeDraw = this.renderer.getRenderTarget();
      const prevAutoClear = this.renderer.autoClear;
      try {
        this.renderer.setRenderTarget(warmRt);
        this.renderer.autoClear = true;
        deckRig.setPresence(presence);
        heroRig.setFadeOpacity(heroFade);
        deck.visible = true;
        tape.visible = true;
        this.model.updateMatrixWorld(true);
        this.renderer.render(this.scene, this.camera);
      } finally {
        this.renderer.setRenderTarget(rtBeforeDraw);
        this.renderer.autoClear = prevAutoClear;
        deckRig.setPresence(curPresence);
        heroRig.setFadeOpacity(curHeroFade);
        deck.visible = curDeckVis;
        tape.visible = curTapeVis;
        this.model.updateMatrixWorld(true);
      }
    };

    const warmSmaa = async () => {
      if (isStale()) return;
      // 关键：detail 跨过 0.35 时 this.smaa.enabled 首次翻 true，其 SMAAWeightsShader 含 16 步展开搜索循环，
      // Windows ANGLE/D3D11 首次同步编译耗时高达 ~2.3 秒！这里提前在后台线程并行预编译全部 3 个 SMAA 着色器并热绘一次。
      const smaaAny = this.smaa as unknown as {
        _materialEdges?: THREE.ShaderMaterial;
        _materialWeights?: THREE.ShaderMaterial;
        _materialBlend?: THREE.ShaderMaterial;
        _areaTexture?: THREE.Texture;
        _searchTexture?: THREE.Texture;
        _edgesRT?: THREE.WebGLRenderTarget;
      };
      if (smaaAny._areaTexture) this.renderer.initTexture(smaaAny._areaTexture);
      if (smaaAny._searchTexture) this.renderer.initTexture(smaaAny._searchTexture);
      const smaaMats = [
        smaaAny._materialEdges,
        smaaAny._materialWeights,
        smaaAny._materialBlend,
      ].filter((m): m is THREE.ShaderMaterial => Boolean(m));
      if (!smaaMats.length) return;

      const smaaWarmScene = new THREE.Scene();
      const smaaWarmCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      const smaaQuadGeom = new THREE.PlaneGeometry(2, 2);
      for (const sm of smaaMats) {
        smaaWarmScene.add(new THREE.Mesh(smaaQuadGeom, sm));
      }
      const prevRt = this.renderer.getRenderTarget();
      let compilePromise: Promise<THREE.Object3D>;
      try {
        this.renderer.setRenderTarget(smaaAny._edgesRT ?? warmRt);
        compilePromise = this.renderer.compileAsync(smaaWarmScene, smaaWarmCam);
      } finally {
        this.renderer.setRenderTarget(prevRt);
      }
      await compilePromise;
      smaaQuadGeom.dispose();
      if (isStale()) return;

      const smaaInRt = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: false, stencilBuffer: false });
      const smaaOutRt = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: false, stencilBuffer: false });
      const rtBeforeDraw = this.renderer.getRenderTarget();
      const prevAutoClear = this.renderer.autoClear;
      const prevRenderToScreen = this.smaa.renderToScreen;
      try {
        this.smaa.renderToScreen = false;
        this.smaa.render(this.renderer, smaaOutRt, smaaInRt);
      } finally {
        this.smaa.renderToScreen = prevRenderToScreen;
        this.renderer.setRenderTarget(rtBeforeDraw);
        this.renderer.autoClear = prevAutoClear;
        smaaInRt.dispose();
        smaaOutRt.dispose();
      }
    };

    void (async () => {
      try {
        // Because all deck & hero materials permanently stay transparent=true (zero runtime mat.transparent flips!),
        // ONE single 4xMSAA Linear compileAsync + 1x1 warm-draw + SMAA 3-pass async prewarm eliminates 100% of first-click freezes!
        await warmVariant(1.0, 1.0);
        await warmSmaa();
        if (!isStale()) {
          (window as unknown as { __detailGpuWarmed?: boolean }).__detailGpuWarmed = true;
        }
      } catch {
        /* ignore context loss during async precompile */
      } finally {
        try { warmRt.dispose(); } catch { /* ignore */ }
      }
    })();
  }

  private ensureTapeModelLoaded(): Promise<void> | undefined {
    if (!this.heroCardSize) return this.tapeModelPromise;
    const loadGen = this.traySuspendGen;
    if (!this.deckModel && !this.deckModelPromise) {
      this.deckModelPromise = this.loadDeckModel(this.cardCenterLocal, this.heroCardSize, loadGen).catch(() => {
        this.deckModelPromise = undefined;
      });
    }
    if (this.tapeModel) return this.tapeModelPromise;
    if (this.tapeModelPromise) return this.tapeModelPromise;
    this.tapeModelPromise = this.loadTapeModel(this.cardCenterLocal, this.heroCardSize, loadGen).catch(() => {
      this.tapeModelPromise = undefined;
    });
    return this.tapeModelPromise;
  }

  private async loadDeckModel(center: THREE.Vector3, size: THREE.Vector3, loadGen: number) {
    try {
      const [gltf, studioAssets] = await Promise.all([
        new GLTFLoader().loadAsync(publicAsset("assets/aureel-cassette-player.glb")),
        preloadCyclesStudioAssets(
          this.renderer,
          publicAsset("assets/textures/cassette-pbr/slab01_cycles_studio.hdr"),
          publicAsset("assets/textures/cassette-pbr/slab01_cycles_ao_2k.png"),
        ),
      ]);
      if (this.traySuspended || loadGen !== this.traySuspendGen) {
        disposeThreeTree(gltf.scene);
        this.deckModelPromise = undefined;
        return;
      }
      // If real-cassette.glb finished earlier with the temporary fallback envMap, upgrade it seamlessly to the real Cycles HDRI!
      if (this.tapeModel && studioAssets?.envMap) {
        this.tapeModel.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) {
            const pm = m as THREE.MeshStandardMaterial;
            if (pm && "envMap" in pm && pm.envMap && pm.envMap !== studioAssets.envMap) {
              pm.envMap = studioAssets.envMap;
              pm.needsUpdate = true;
            }
          }
        });
      }
      const rig = buildAureelDeckRig(
        gltf.scene,
        size,
        center,
        this.renderer,
        () => {
          this.renderState.invalidate();
          if (!this.traySuspended && this.loaded) this.renderImmediate();
        },
        { key: this.deckRimKeyLight, fill: this.deckRimFillLight },
      );
      rig.applyTheme(this.lastThemeAmount);
      rig.setTargetVolume(this.deckVolume);
      rig.syncSpindles(this.heroAngleL, this.heroAngleR);
      this.model.add(rig.group);
      this.deckModel = rig.group;
      this.deckRig = rig;
      applyTextureQuality(rig.group, this.renderer, this.quality);
      this.renderState.invalidate();
      this.shadowState.invalidate();
      if (this.tapeModel && !this.traySuspended && this.loaded) {
        this.warmDetailGpuPipelines();
      }
      // 仅在真正处于特写态时强制即时重绘；后台预载期间保持静默零顿挫
      if (!this.traySuspended && this.loaded && (this.targetDetail > 0.5 || this.detail > 0.05)) {
        this.renderImmediate();
      }
    } catch (error) {
      console.warn("aureel-cassette-player.glb 载入失败", error);
      this.deckModelPromise = undefined;
    }
  }

  private async loadTapeModel(center: THREE.Vector3, size: THREE.Vector3, loadGen: number) {
    try {
      const [gltf, cassetteAoMap] = await Promise.all([
        new GLTFLoader().loadAsync(publicAsset("assets/real-cassette.glb")),
        preloadCassetteCyclesAoMap(this.renderer),
      ]);
      if (this.traySuspended || loadGen !== this.traySuspendGen) {
        disposeThreeTree(gltf.scene);
        this.tapeModelPromise = undefined;
        return;
      }
      const rig = buildHeroRealCassetteRig(
        gltf.scene,
        size,
        center,
        heroCyclesSticker(this.renderer),
        acquireSteelStudioEnv(this.renderer),
        cassetteAoMap,
      );
      rig.applyTheme(this.lastThemeAmount);
      this.model.add(rig.group);
      this.tapeModel = rig.group;
      this.heroRig = rig;
      applyTextureQuality(rig.group, this.renderer, this.quality);
      // 载入完毕立刻按当前抬升进度同步精细/简化磁带显隐并强制重绘，彻底根治托盘唤醒后 |f - cardFade| === 0 导致磁带隐身
      const f = THREE.MathUtils.clamp((this.lift.value - 0.6) / 3.2, 0, 1);
      const showFine = f >= 0.25 || (this.targetDetail > 0.5 && this.detail > 0.22);
      this.cardFade = f;
      rig.group.visible = showFine;
      for (const part of this.cardParts) {
        if (part === this.labelPlane) {
          part.visible = false;
          continue;
        }
        part.visible = !showFine;
        part.traverse((o) => {
          if (o === this.labelPlane) o.visible = false;
        });
      }
      if (f <= 0.002 || f >= 0.998) {
        try {
          this.renderer.domElement.style.filter = "";
        } catch {
          /* ignore */
        }
      }
      this.driveTape(0);
      this.renderState.invalidate();
      this.shadowState.invalidate();
      if (this.deckModel && !this.traySuspended && this.loaded) {
        this.warmDetailGpuPipelines();
      }
      if (!this.traySuspended && this.loaded && (this.targetDetail > 0.5 || this.detail > 0.05)) {
        this.renderImmediate();
      }
    } catch (error) {
      console.warn("real-cassette.glb 载入失败", error);
      this.tapeModelPromise = undefined;
    }
  }

  private assemblyTemplate?: Promise<THREE.Group>;
  async createAssemblyModel() {
    this.assemblyTemplate ??= new GLTFLoader()
      .loadAsync(publicAsset("assets/archive-assembly.glb"))
      .then((gltf) => {
        gltf.scene.updateMatrixWorld(true);
        return gltf.scene;
      })
      .catch((error) => {
        this.assemblyTemplate = undefined;
        throw error;
      });
    const template = await this.assemblyTemplate;
    const model = new THREE.Group();
    const meshes: THREE.Mesh[] = [];
    template.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const name = (object.material as THREE.Material).name.replace(
        /\.\d+$/,
        "",
      );
      const mesh = new THREE.Mesh(
        object.geometry.clone().applyMatrix4(object.matrixWorld),
        object.material,
      );
      mesh.userData.surface = name;
      mesh.userData.assemblyPart = object.userData.assemblyPart;
      model.add(mesh);
      meshes.push(mesh);
    });
    this.appearance.prepare(model);
    this.appearance.apply(model, 1);
    this.appearance.setClarity(model, this.modelClarity());
    this.appearance.setTheme(model, this.themeAmount);
    const canvas = document.createElement("canvas");
    canvas.width = this.labelCanvas.width;
    canvas.height = this.labelCanvas.height;
    canvas.getContext("2d")!.drawImage(this.labelCanvas, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(0.99, 0.46),
      new THREE.MeshBasicMaterial({
        map: texture,
        toneMapped: false,
        transparent: true,
        depthWrite: false,
      }),
    );
    label.position.set(-1.36, 3.04, 0.255);
    label.userData.assemblyPart = "cover";
    label.userData.themeAmount = themeMaterial(label.material, "Printed_Canvas");
    label.userData.themeAmount.value = this.themeAmount;
    model.add(label);
    meshes.push(label);
    return {
      model,
      setClarity: (value: number) => this.appearance.setClarity(model, value),
      dispose: () => {
        for (const mesh of meshes) {
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
        }
        texture.dispose();
      },
    };
  }
  setMode(mode: "hidden" | "archive" | "detail") {
    if (mode === "detail") this.finishDetailSwap(true);
    else this.cancelDetailSwap(true);
    this.cancelPointer();
    this.setHover(null);
    if (mode === "detail") {
      this.ensureTapeModelLoaded();
      this.decryption.enter(this.scanBlend > .9 && this.decryption.clarity > .999);
    }
    else this.decryption.leave();
    if (mode === "hidden") this.decryption.select();
    if (mode !== "archive") this.pendingPulse = null;
    const wasLooping = this.looping;
    this.looping = mode !== "hidden";
    if (!wasLooping && (mode === "archive" || mode === "detail")) {
      // 跳过开机过场或直入矩阵/特写时，首帧立刻锁死稳态机位与稳态 reveal=1，
      // 彻底消除前 2 秒 entryZ=-28 推出阴影视锥 & entryFogShift=+28 推飞雾距导致的整屏发灰褪色
      this.cameraNeedsSnap = true;
      this.reveal = 1;
      this.targetReveal = 1;
      this.shadowState.invalidate();
      this.renderState.invalidate();
      if (!this.detailPrewarmScheduled && (!this.deckModel || !this.tapeModel)) {
        this.detailPrewarmScheduled = true;
        window.setTimeout(() => {
          this.detailPrewarmScheduled = false;
          this.prewarmDetailHardware();
        }, 60);
      }
    }
    if (!this.looping) {
      const canonical = fileLocation(fileAtSlot(this.selectedSlot));
      this.selectedCell = { lane: canonical.lane, row: canonical.row };
      this.coordinateOrigin = { lane: 0, row: 0 };
      for (const old of this.outgoing) {
        this.scene.remove(old.group);
        this.appearance.dispose(old.group);
      }
      this.outgoing = [];
    }
    const wasDetailTarget = this.targetDetail > 0.5;
    this.lastInteraction = this.clock;
    this.targetReveal = mode === "hidden" ? 0 : 1;
    this.targetDetail = mode === "detail" ? 1 : 0;
    this.dragging = false;
    if (mode === "detail") {
      this.returnY = null;
      this.deckExitActive = false;
      if (!wasDetailTarget && this.motion.detailTransition && this.detail < 0.85) {
        this.deckEnterActive = true;
        this.deckEnterClock = 0;
      } else {
        this.deckEnterActive = false;
      }
    } else {
      this.deckEnterActive = false;
      this.deckManualOpen = false;
      this.deckHoverControl = null;
      this.deckVolDragging = false;
      this.deckRig?.setHovered(null);
      this.deckRig?.setVolumeDragging(false);
      this.targetRotation = 0;
      if (this.rotation !== 0) this.returnY = this.model.position.y;
      if (wasDetailTarget && mode === "archive" && this.motion.detailTransition && this.deckLastPresence > 0.02) {
        this.deckExitActive = true;
        this.deckExitClock = 0;
        this.deckExitStartPresence = this.deckLastPresence;
        this.deckExitStartDockBlend = this.deckLastDockBlend;
        this.deckExitStartDoorRad = this.deckDoorCurrentRad;
        this.deckExitStartSlide = this.deckTapeSlide;
      } else {
        this.deckExitActive = false;
      }
      if (mode === "hidden") this.renderedSpan = 0;
    }
  }

  /**
   * 特写界面的物理切歌运镜：
   * 当前磁带顺滑下沉归位矩阵 → 镜头沿 3D 阵列滑移到目标卡槽 → 新磁带升起回到特写镜头。
   * 支持快速连点切歌自动改道，返回 false 表示无需动画（由调用方瞬切）。
   */
  swapDetailTrack(
    targetIndex: number,
    hooks?: { onMidpoint?: () => void; onRise?: () => void },
  ): boolean {
    if (!this.motion.detailTransition || !this.loaded || !this.looping) return false;
    if (this.detail < 0.08 && !this.detailSwap) return false;
    this.ensureTapeModelLoaded();

    const canInDeckSwap = Boolean(this.deckRig && this.heroRig && this.detail >= 0.68);
    this.deckEnterActive = false;
    this.deckExitActive = false;
    this.deckManualOpen = false;

    if (this.detailSwap) {
      const sw = this.detailSwap;
      sw.targetIndex = targetIndex;
      sw.onMidpoint = hooks?.onMidpoint;
      sw.onRise = hooks?.onRise;
      if (sw.mode === "deck") {
        if (sw.phase === "swap" || sw.phase === "load") {
          sw.phase = "swap";
          sw.phaseElapsed = 0;
          sw.riseDone = false;
          this.select(targetIndex);
          this.snapTrackToSelectedCell();
          sw.midpointDone = true;
          sw.onMidpoint?.();
        }
        return true;
      }
      if (sw.phase === "glide") {
        sw.phaseElapsed = 0;
        this.select(targetIndex);
        sw.midpointDone = true;
        sw.onMidpoint?.();
      } else if (sw.phase === "rise") {
        if (this.detail < 0.42) {
          sw.phase = "glide";
          sw.phaseElapsed = 0;
          sw.riseDone = false;
          this.targetDetail = 0;
          this.select(targetIndex);
          sw.midpointDone = true;
          sw.onMidpoint?.();
        } else {
          sw.phase = "sink";
          sw.phaseElapsed = 0;
          sw.midpointDone = false;
          sw.riseDone = false;
          this.decryption.leave();
          this.targetDetail = 0;
          this.targetRotation = 0;
          this.returnY = null;
        }
      }
      return true;
    }

    this.cancelPointer();
    this.setHover(null);
    this.dragging = false;
    this.pendingPulse = null;
    this.lastInteraction = this.clock;
    this.returnY = null;

    if (canInDeckSwap) {
      this.deckRig?.pulseButton("eject");
      this.targetDetail = 1;
      this.detailSwap = {
        mode: "deck",
        phase: "eject",
        targetIndex,
        phaseElapsed: 0,
        onMidpoint: hooks?.onMidpoint,
        onRise: hooks?.onRise,
        midpointDone: false,
        riseDone: false,
      };
      return true;
    }

    this.decryption.leave();
    this.targetDetail = 0;
    this.targetRotation = 0;
    this.detailSwap = {
      mode: "matrix",
      phase: "sink",
      targetIndex,
      phaseElapsed: 0,
      onMidpoint: hooks?.onMidpoint,
      onRise: hooks?.onRise,
      midpointDone: false,
      riseDone: false,
    };
    return true;
  }
  // Legacy review pages use the old whole-scene toggle.
  setReduced(value: boolean) { this.setMotion(value ? reducedMotion() : fullMotion()); }

  /** 节拍光（变暗型）：pulse 是拍点脉冲（0~1），level 是低频能量（0~1），active 表示是否在放歌 */
  setBeat(pulse: number, level: number, active = false) {
    this.beatPulse = Math.min(1, Math.max(0, pulse));
    this.beatLevel = Math.min(1, Math.max(0, level));
    this.beatActive = active;
  }
  /** 矩阵视角高度倍率（严格限制 1.00× 最近默认 ~ 1.75× 俯视上限，防止同屏磁带过多卡顿） */
  setArchiveZoom(value: number, immediate = false) {
    const clamped = Math.max(
      ArchiveScene.MIN_ARCHIVE_ZOOM,
      Math.min(ArchiveScene.MAX_ARCHIVE_ZOOM, Number.isFinite(value) ? value : 1),
    );
    this.targetArchiveZoom = clamped;
    if (immediate) this.archiveZoom = clamped;
    this.renderState.invalidate();
  }
  getArchiveZoom() {
    return this.targetArchiveZoom;
  }
  setMotion(value: MotionPreferences) {
    if ((!value.pointerParallax || !value.dragMomentum) && (this.motion.pointerParallax || this.motion.dragMomentum)) this.cancelPointer();
    if (!value.dragMomentum) {
      this.archiveMomentum = null;
      this.columnCamera.velocity = 0;
      this.rail.velocity = 0;
    }
    if (!value.pointerParallax) this.pointer.set(0, 0);
    if (!value.selectionWave) this.pulses = [];
    if (!value.idleWave) this.idleGain = 0;
    this.motion = { ...value };
    if (!value.modelDecryption) {
      this.appearance.setClarity(this.model, this.modelClarity());
      for (const old of this.outgoing) {
        old.clarity = 0;
        this.appearance.setClarity(old.group, 0);
      }
    }
  }
  private get reduced() { return Object.values(this.motion).every(value => !value); }
  private modelClarity() {
    // Disabling the reveal animation preserves the material state of each mode.
    return this.motion.modelDecryption ? this.decryption.clarity : this.targetDetail;
  }
  setQuality(value: RenderQuality | boolean) {
    const quality =
      typeof value === "boolean"
        ? normalizeQuality(undefined, value)
        : normalizeQuality(value);
    const key = JSON.stringify(quality);
    if (this.appliedQuality === key) return;
    this.appliedQuality = key;
    this.quality = quality;
    if (quality.aoSamples && quality.aoSamples !== this.aoKernelSize) {
      const old = this.ao;
      this.ao = new SharedDepthAO(this.scene, this.camera, 1, 1, quality.aoSamples);
      this.ao.kernelRadius = old.kernelRadius;
      this.ao.minDistance = old.minDistance;
      this.ao.maxDistance = old.maxDistance;
      const index = this.composer.passes.indexOf(old);
      this.composer.removePass(old);
      this.composer.insertPass(this.ao, index);
      old.dispose();
      this.aoKernelSize = quality.aoSamples;
    }
    this.ao.enabled = quality.aoSamples > 0;
    this.bokeh.enabled = quality.depthOfField > 0;
    this.smaa.enabled = quality.antialias === "smaa";
    this.renderer.shadowMap.enabled = quality.shadows > 0;
    const size = Math.min(
      quality.shadows || 1024,
      this.renderer.capabilities.maxTextureSize,
    );
    if (this.light.shadow.mapSize.x !== size) {
      this.light.shadow.map?.dispose();
      this.light.shadow.map = null;
      this.light.shadow.mapSize.set(size, size);
    }
    this.light.shadow.needsUpdate = true;
    applyTextureQuality(this.scene, this.renderer, quality);
    resetComposerResizeCache(this.composer);
    this.resize();
    this.renderImmediate();
  }
  private cellPosition(cell: ArchiveCell) {
    return new THREE.Vector3(
      (cell.lane - 2) * COLUMN_SPACING,
      -4.6,
      (cell.row - 15.5) * ROW_SPACING,
    );
  }

  /** 调试用：某一格卡片在屏幕上的像素坐标（给真实鼠标点击复现用） */
  screenPointOfSlot(slot: number): { x: number; y: number; lane: number; row: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const matrix = new THREE.Matrix4();
    const point = new THREE.Vector3();
    let fallback: { x: number; y: number; lane: number; row: number } | null = null;
    // 用本帧真正画出来的实例矩阵，而不是 cellPosition(cell)：
    // 后者不含波纹/悬停高度与相机偏移，取到的点会落在别的卡上。
    for (let index = 0; index < this.drawnCells.length; index += 1) {
      const cell = this.drawnCells[index];
      if (fileAtCell(cell) !== slot) continue;
      this.instances[0].getMatrixAt(index, matrix);
      point.setFromMatrixPosition(matrix).project(this.camera);
      if (point.z > 1) continue;
      const p = {
        x: rect.left + (point.x * 0.5 + 0.5) * rect.width,
        y: rect.top + (-point.y * 0.5 + 0.5) * rect.height,
        lane: cell.lane,
        row: cell.row,
      };
      if (p.x >= 0 && p.y >= 0 && p.x <= innerWidth && p.y <= innerHeight) return p;
      fallback ??= p;
    }
    return fallback;
  }
  private rebaseCoordinates() {
    // Periodically reduce the logical coordinates while preserving every
    // relative position, spring velocity, ripple and idle phase.
    const shift = {
      lane:
        Math.abs(this.selectedCell.lane) > 2048
          ? Math.round((this.selectedCell.lane - 2) / 5) * 5
          : 0,
      row:
        Math.abs(this.selectedCell.row) > 2048
          ? Math.floor((this.selectedCell.row - 12) / 8) * 8
          : 0,
    };
    if (!shift.lane && !shift.row) return;
    this.setHover(null);
    this.hoverLifts.clear();
    this.leavingLifts.clear();
    this.selectedCell.lane -= shift.lane;
    this.selectedCell.row -= shift.row;
    this.coordinateOrigin.lane += shift.lane;
    this.coordinateOrigin.row += shift.row;
    this.laneFocus.value -= shift.lane;
    this.shoulder.value -= shift.row;
    this.columnCamera.value -= shift.lane * COLUMN_SPACING;
    this.rail.value += shift.row * ROW_SPACING;
    for (const old of this.outgoing) {
      old.cell.lane -= shift.lane;
      old.cell.row -= shift.row;
    }
    for (const pulse of this.pulses) {
      pulse.lane -= shift.lane;
      pulse.row -= shift.row;
    }
    if (this.pendingPulse) {
      this.pendingPulse.lane -= shift.lane;
      this.pendingPulse.row -= shift.row;
    }
  }
  /**
   * 调试用：选中的“格子 ↔ 槽位”是否自洽。
   * slot 必须等于 main 里选中的槽位，否则抽出的那张卡会顶掉另一首歌。
   */
  debugSelection() {
    return {
      cell: { ...this.selectedCell },
      slot: fileAtCell(this.selectedCell),
      index: this.selectedRecordIndex,
    };
  }

  /**
   * 槽位 → 离当前选中最近的一格（fileAtCell 的反解）。
   * 只用于“内容重排后让抽出的卡跟着它那首歌走”，不参与任何内容查询。
   */
  private cellForWallSlot(slot: number, current: ArchiveCell): ArchiveCell {
    const count = wallLength();
    const lane = Math.round(current.lane);
    const laneOffset = ((lane % 5) + 5) % 5; // = wrap(lane, 5)
    const rowResidue = (((slot - laneOffset * 8) % count) + count) % count;
    return { lane, row: nearestOccurrence(12 + rowResidue, current.row, count) };
  }

  /**
   * 墙面内容重排（插入/删除/翻页）之后：重画抽出卡的贴纸；
   * 它那首歌换了格子就跟着走到新格子（同一列、最近的那一格）。
   */
  retargetSelection(slot: number) {
    if (!this.loaded) return;
    const cell = this.looping ? this.cellForWallSlot(slot, this.selectedCell) : this.selectedCell;
    this.selectedRecordIndex = slot;
    if (!sameCell(cell, this.selectedCell)) {
      this.selectedCell = cell;
      this.returnY = null;
    }
    this.drawLabel(slot);
  }

  select(index: number, navigation?: ArchiveNavigation) {
    if (!this.navigatingDrag) this.cancelPointer();
    this.setHover(null);
    this.lastInteraction = this.clock;
    this.selectedRecordIndex = index;
    const next = fileLocation(index).slot;
    const canonical = fileLocation(index);
    const cell = this.looping
      ? navigation && "cell" in navigation
        ? { ...navigation.cell }
        : navigation?.axis === "lane"
          ? {
              lane: Math.round(this.selectedCell.lane) + navigation.direction,
              row: Math.round(this.selectedCell.row),
            }
          // 没有给格子时不要再用“档案规范位”：那张卡会落在显示另一首歌的格子上，
          // 抽出来就成了“同一个位置有一首是别的歌”。按槽位取最近的同槽格。
          : this.cellForWallSlot(index, this.selectedCell)
      : { lane: canonical.lane, row: canonical.row };
    const prevCell = { ...this.selectedCell };
    const changed = !sameCell(cell, this.selectedCell);
    const spawnOutgoingClone = false;
    if (spawnOutgoingClone && this.looping && changed && this.loaded && this.lift.value > 0.0001) {
      const group = this.model.clone(true);
      const label = group.children[group.children.length - 1] as THREE.Mesh;
      const canvas = document.createElement("canvas");
      canvas.width = 1024;
      canvas.height = 440;
      canvas.getContext("2d")!.drawImage(this.labelCanvas, 0, 0);
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      label.material = new THREE.MeshBasicMaterial({
        map,
        toneMapped: false,
        transparent: true,
        depthWrite: false,
      });
      this.appearance.prepare(group);
      this.freezeCardSticker(group);
      this.appearance.apply(group, ease(this.lift.value / 0.4));
      this.appearance.setClarity(group, this.modelClarity());
      this.scene.add(group);
      this.outgoing.push({
        group,
        slot: this.selectedSlot,
        cell: { ...this.selectedCell },
        lift: { ...this.lift },
        returnY: group.rotation.y !== 0 ? group.position.y : null,
        clarity: this.modelClarity(),
      });
      this.lift.value = 0;
      this.lift.velocity = 0;
    } else if (this.looping && changed && this.loaded && !this.detailSwap && !this.targetDetail) {
      // 零克隆平滑换带：旧磁带将当前高度交给原生实例 leavingLifts 顺滑回落，新磁带从自身当前高度（通常为 0）丝滑抬起
      if (this.lift.value > 0.002 && this.motion.selectionTransition) {
        this.leavingLifts.set(cellKey(prevCell), Math.min(this.lift.value, PREVIEW_LIFT));
      }
      const nextKey = cellKey(cell);
      const inheritedLift = Math.max(
        this.hoverLifts.get(nextKey) ?? 0,
        this.leavingLifts.get(nextKey) ?? 0,
      );
      this.leavingLifts.delete(nextKey);
      this.lift.value = this.motion.selectionTransition ? inheritedLift : PREVIEW_LIFT;
      this.lift.velocity = 0;
    }
    this.selectedSlot = next;
    this.selectedCell = cell;
    // 在 this.model 跳到新磁带槽位的同一同步帧内，立即把目标磁带已在内存解码好的封面画到活贴纸上，
    // 彻底杜绝点击未选中磁带时闪现“上一首旧封面”或“空白占位底色”！
    primeStickerFromArrayTile(fileAtCell(cell));
    if (changed && this.detailSwap?.mode !== "deck") {
      this.decryption.select();
      this.rotation = 0;
      this.returnY = null;
    }
    const returning = this.outgoing.findIndex((o) => sameCell(o.cell, cell));
    if (returning >= 0) {
      const o = this.outgoing[returning];
      this.lift = { ...o.lift };
      this.rotation = o.group.rotation.y;
      this.returnY = o.returnY;
      this.decryption.select(o.clarity);
      this.scene.remove(o.group);
      this.appearance.dispose(o.group);
      this.outgoing.splice(returning, 1);
    }
    if (!this.detailSwap && !this.navigatingDrag) {
      if (this.deferSelectionPulse) {
        this.pendingPulse = this.looping ? { ...cell } : null;
      } else this.emitPulse(cell);
    } else if (this.detailSwap) {
      this.pendingPulse = null;
    }
    if (this.detailSwap?.mode !== "deck") this.targetRotation = 0;
    this.drawLabel(index);
  }
  private emitPulse(cell: ArchiveCell) {
    this.pulses.push({ ...cell, time: this.clock });
    this.pulses = this.pulses.slice(-6);
  }
  private drawLabel(index: number) {
    if (!this.labelTexture) return;
    const c = this.labelCanvas.getContext("2d")!;
    c.fillStyle = "#e6e2d9";
    c.fillRect(0, 0, 1024, 440);
    c.fillStyle = "#171713";
    c.fillRect(12, 12, 1000, 6);
    c.fillRect(12, 419, 1000, 3);
    c.font = "bold 81px MiSans";
    c.fillText("WALNUT ARCHIVE, LLC.", 22, 116);
    c.font = "32px MiSans";
    c.fillStyle = "#878476";
    c.fillText("INTERNAL DATABASE", 25, 174);
    c.fillStyle = "#171713";
    c.font = "bold 130px MiSans";
    c.fillText("NO." + String(index + 1).padStart(3, "0"), 22, 360);
    c.fillRect(782, 32, 221, 39);
    c.fillStyle = "#eee9de";
    c.font = "24px MiSans";
    c.fillText("R L / I S", 809, 61);
    c.fillStyle = "#171713";
    c.font = "bold 64px MiSans";
    c.fillText("INFO", 830, 143);
    c.drawImage(this.labelMark, 790, 242, 210, 98);
    this.labelTexture.needsUpdate = true;
  }
  private ensureInstanceCapacity(required: number) {
    if (required <= this.instanceCapacity) return;
    const capacity = Math.max(required, this.instanceCapacity * 2);
    const matrix = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 16), 16).setUsage(THREE.DynamicDrawUsage);
    matrix.array.set(this.instances[0].instanceMatrix.array);
    for (const inst of this.instances) {
      inst.dispose();
      inst.instanceMatrix = matrix;
    }
    if (this.aoProxy) {
      this.aoProxy.dispose();
      this.aoProxy.instanceMatrix = matrix;
    }
    const previousTheme = this.themeAttribute;
    this.themeAttribute = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
    if (previousTheme) this.themeAttribute.array.set(previousTheme.array);
    for (const inst of this.instances) inst.geometry.setAttribute("archiveTheme", this.themeAttribute);
    const previousTiles = this.labelTiles;
    if (previousTiles) {
      const tiles = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2).setUsage(THREE.DynamicDrawUsage);
      tiles.array.set(previousTiles.array);
      this.labelTiles = tiles;
      this.labelTileData = tiles.array as Float32Array;
      for (const inst of this.instances) inst.geometry.setAttribute("labelTile", tiles);
    }
    this.matrixUpdates = new InstanceUpdates(matrix);
    this.themeUpdates = new InstanceUpdates(this.themeAttribute);
    this.instanceCapacity = capacity;
  }
  /** 窗口拖拽缩放期间的零开销纵横比更新（不重建全屏 FBO、不清空画布，保持 3D 比例实时跟手不变形） */
  updateAspectOnly() {
    if (!this.loaded || this.traySuspended) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w > 0 && h > 0) {
      const nextAspect = w / h;
      if (Number.isFinite(nextAspect) && nextAspect > 0) {
        this.camera.aspect = nextAspect;
        this.camera.updateProjectionMatrix();
        this.renderState.invalidate();
      }
    }
  }
  /** 同步立即补绘一帧当前场景（供 resize()/画质切换/托盘恢复 后同帧填满新 WebGL 缓冲区，彻底杜绝清零闪黑） */
  renderImmediate() {
    if (!this.loaded || this.traySuspended) return;
    try {
      if (this.renderer.getContext().isContextLost()) return;
    } catch {
      return;
    }
    this.renderState.invalidate();
    if (this.renderer.shadowMap.enabled && !this.light.shadow.map) {
      this.light.shadow.needsUpdate = true;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.renderer.info.reset();
    this.renderedFrames++;
    if (this.superPerformance) {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.composer.readBuffer = this.composer.renderTarget1;
      this.composer.writeBuffer = this.composer.renderTarget2;
      this.composer.render();
    }
  }
  getWebglHealth() {
    try {
      const gl = this.renderer.getContext();
      return {
        contextLost: gl.isContextLost(),
        glError: gl.getError(),
        canvasW: this.renderer.domElement.width,
        canvasH: this.renderer.domElement.height,
        rt1W: this.composer.renderTarget1.width,
        rt1H: this.composer.renderTarget1.height,
        aoW: this.ao.width,
        aoH: this.ao.height,
      };
    } catch {
      return { contextLost: true, glError: -1, canvasW: 0, canvasH: 0, rt1W: 0, rt1H: 0, aoW: 0, aoH: 0 };
    }
  }
  resize() {
    if (this.traySuspended) return;
    this.renderState.invalidate();
    const w = this.container.clientWidth,
      h = this.container.clientHeight;
    if (w <= 0 || h <= 0) return;
    const kind = this.container.closest<HTMLElement>("[data-layout]")?.dataset.layout ?? "";
    const displayHeight = this.container.getBoundingClientRect().height;
    if (this.layoutKind === "cinematic" && kind !== "cinematic" && this.displayHeight > 0 && displayHeight > 0) {
      // Removing letterboxing starts from the same apparent model size. The
      // existing camera interpolation then carries it to the responsive anchor.
      const nextFov = THREE.MathUtils.radToDeg(2 * Math.atan(
        Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * displayHeight / this.displayHeight,
      ));
      if (Number.isFinite(nextFov) && nextFov > 0.5 && nextFov < 120) {
        this.camera.fov = nextFov;
      }
    }
    this.displayHeight = displayHeight;
    this.layoutKind = kind;
    this.renderedSpan = 0;
    const dimensions = resizeQuality(
      this.renderer,
      this.composer,
      this.container,
      this.quality,
      this.superPerformance,
    );
    const aoTargetW = Math.max(1, Math.floor(dimensions.width * this.quality.aoResolution));
    const aoTargetH = Math.max(1, Math.floor(dimensions.height * this.quality.aoResolution));
    if (this.ao.width !== aoTargetW || this.ao.height !== aoTargetH) {
      this.ao.setSize(aoTargetW, aoTargetH);
    }
    const wantSharedDepth =
      this.quality.aoSamples > 0 &&
      this.quality.depthOfField > 0 &&
      this.quality.aoResolution === 1 &&
      !this.superPerformance;
    this.ao.setSharing(wantSharedDepth);
    this.container.dataset.renderQuality = JSON.stringify({
      ...JSON.parse(this.container.dataset.renderQuality!),
      aoSamples: this.quality.aoSamples > 0 ? this.aoKernelSize : 0,
      aoWidth: this.ao.width,
      aoHeight: this.ao.height,
      shadows: this.renderer.shadowMap.enabled
        ? this.light.shadow.mapSize.x
        : 0,
      depthOfField: this.quality.depthOfField,
    });
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  private canBrowse() {
    return (
      this.presenceTarget === 1 &&
      this.looping &&
      !this.targetDetail &&
      this.detail < 0.2 &&
      this.reveal >= 0.8 &&
      this.loaded &&
      !this.container.closest("[inert]")
    );
  }
  private setHover(cell: ArchiveCell | null) {
    if (
      (!cell && !this.hoverCell) ||
      (cell && this.hoverCell && sameCell(cell, this.hoverCell))
    )
      return;
    this.hoverCell = cell ? { ...cell } : null;
    this.onHover?.(cell ? (this.pickModelHit ? this.selectedRecordIndex : fileAtCell(cell)) : null);
  }
  private pickCell(x: number, y: number) {
    this.pickModelHit = false;
    const r = this.renderer.domElement.getBoundingClientRect();
    this.cursor.set(
      ((x - r.left) / r.width) * 2 - 1,
      (-(y - r.top) / r.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.cursor, this.camera);
    if (this.pickProxy && this.instances[0]) {
      this.pickProxy.instanceMatrix = this.instances[0].instanceMatrix;
      this.pickProxy.count = this.instances[0].count;
    }
    if (this.modelPickProxy) {
      this.model.updateMatrixWorld();
      this.modelPickProxy.matrixWorld.copy(this.model.matrixWorld);
    }
    const pickTarget = this.pickProxy ?? this.instances[0];
    const modelTarget = this.modelPickProxy ?? this.model;
    const hit = this.raycaster.intersectObjects(
      [pickTarget, modelTarget, ...this.outgoing.map((o) => o.group)],
      true,
    )[0];
    if (!hit) return null;
    if (hit.object === this.modelPickProxy) {
      this.pickModelHit = true;
      return { ...this.selectedCell };
    }
    if (hit.instanceId !== undefined) return { ...this.drawnCells[hit.instanceId] };
    let object: THREE.Object3D | null = hit.object;
    while (object) {
      // 点中“抽出来的那张卡”：它显示的是选中记录，格子反算并不可靠
      if (object === this.model) {
        this.pickModelHit = true;
        return { ...this.selectedCell };
      }
      const copy = this.outgoing.find((o) => o.group === object);
      if (copy) return { ...copy.cell };
      object = object.parent;
    }
    return { ...this.selectedCell };
  }
  private trackCoordinate(axis: DragAxis, value: number) {
    return axis === "lane"
      ? value / COLUMN_SPACING + 2
      : (-value - 2.17) / ROW_SPACING + 15.5;
  }
  private dragProjection(): DragProjection {
    this.model.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    const center = this.model.localToWorld(new THREE.Vector3(0, 1.85, 0));
    const rect = this.renderer.domElement.getBoundingClientRect();
    const project = (motion: THREE.Vector3) => {
      const from = center
        .clone()
        .addScaledVector(motion, -0.5)
        .project(this.camera);
      const to = center
        .clone()
        .addScaledVector(motion, 0.5)
        .project(this.camera);
      return {
        x: ((to.x - from.x) * rect.width) / 2,
        y: (-(to.y - from.y) * rect.height) / 2,
      };
    };
    // Positive navigation moves the array along -X for columns and -Z for rows.
    return {
      lane: project(new THREE.Vector3(-COLUMN_SPACING, 0, 0)),
      row: project(new THREE.Vector3(0, 0, -ROW_SPACING)),
    };
  }
  private trackPosition(axis: DragAxis, coordinate: number) {
    return axis === "lane"
      ? (coordinate - 2) * COLUMN_SPACING
      : -2.17 - (coordinate - 15.5) * ROW_SPACING;
  }
  private navigatePlane(coordinate: DragPosition) {
    const goal = { lane: Math.round(coordinate.lane), row: Math.round(coordinate.row) };
    if (sameCell(goal, this.selectedCell)) return;
    this.navigatingDrag = true;
    try {
      // 快速甩动每帧最多触发一次焦点落位，避免单帧连续重绘 64 次 1024px 贴纸/标签画布与 GPU 纹理上传风暴
      this.onSelect?.(this.pickModelHit ? this.selectedRecordIndex : fileAtCell(goal), goal, { drag: true });
    } finally {
      this.navigatingDrag = false;
    }
  }
  private stopMomentum() {
    if (this.archiveMomentum) {
      this.columnCamera.velocity = 0;
      this.rail.velocity = 0;
    }
    this.archiveMomentum = null;
  }
  private bindPointer() {
    const canvas = this.renderer.domElement;
    let activePointer: number | null = null;
    let previousX = 0,
      startX = 0,
      startY = 0,
      moved = false;
    let browse = false,
      cancelled = false;
    let startTrack = { lane: 0, row: 0 };
    let pressedDeckControl: DeckControlId | null = null;
    let deckVolDrag = false;
    let deckVolStartX = 0;
    let deckVolStartVal = 0.75;
    let deckVolArmed = false;
    const pointers = new Set<number>();
    const pickDeckControl = (x: number, y: number): DeckControlId | null => {
      if (!this.deckRig || !this.canInspect || this.canBrowse()) return null;
      const r = canvas.getBoundingClientRect();
      this.cursor.set(
        ((x - r.left) / r.width) * 2 - 1,
        (-(y - r.top) / r.height) * 2 + 1,
      );
      this.raycaster.setFromCamera(this.cursor, this.camera);
      return this.deckRig.pickControl(this.raycaster);
    };
    const hover = (e: Pick<PointerEvent, 'clientX' | 'clientY' | 'pointerType'>) => {
      if (e.pointerType !== "mouse") return;
      if (!this.canBrowse()) {
        if (this.canInspect) {
          const r = canvas.getBoundingClientRect();
          this.pointer.set(
            (e.clientX - r.left) / r.width - 0.5,
            (e.clientY - r.top) / r.height - 0.5,
          );
          const ctrl = pickDeckControl(e.clientX, e.clientY);
          const prevCtrl = this.deckHoverControl;
          this.deckHoverControl = ctrl;
          this.deckRig?.setHovered(ctrl);
          if (ctrl !== prevCtrl) {
            this.lastInteraction = this.clock;
            this.renderState.invalidate();
          }
          canvas.style.cursor = ctrl === "volume" ? "ew-resize" : ctrl ? "pointer" : "grab";
        }
        return;
      }
      if (this.archiveMomentum) return;
      const r = canvas.getBoundingClientRect();
      this.pointer.set(
        (e.clientX - r.left) / r.width - 0.5,
        (e.clientY - r.top) / r.height - 0.5,
      );
      const cell = this.pickCell(e.clientX, e.clientY);
      this.setHover(cell);
      canvas.style.cursor = cell ? "pointer" : "grab";
    };
    this.flushHover = () => {
      const sample = this.pendingHover;
      this.pendingHover = null;
      if (sample) hover(sample);
    };
    const reset = () => {
      this.pendingHover = null;
      const id = activePointer;
      activePointer = null;
      this.dragging = false;
      this.dragTrack = null;
      this.holdingArchive = false;
      this.archiveDrag.reset();
      browse = false;
      pressedDeckControl = null;
      deckVolDrag = false;
      deckVolArmed = false;
      this.deckVolDragging = false;
      this.deckRig?.setVolumeDragging(false);
      this.setHover(null);
      if (!this.canInspect) {
        this.deckHoverControl = null;
        this.deckRig?.setHovered(null);
      }
      canvas.style.cursor = this.canBrowse() || this.canInspect ? "grab" : "default";
      if (id !== null && canvas.hasPointerCapture(id))
        canvas.releasePointerCapture(id);
    };
    this.cancelPointer = () => {
      cancelled = true;
      this.stopMomentum();
      pointers.clear();
      reset();
    };
    const moveArchive = (e: PointerEvent) => {
      const pending = !this.archiveDrag.active;
      for (const sample of e.getCoalescedEvents?.() ?? []) {
        this.archiveDrag.move(sample.clientX, sample.clientY, sample.timeStamp);
      }
      this.archiveDrag.move(e.clientX, e.clientY, e.timeStamp);
      moved ||= this.archiveDrag.moved;
      if (!this.archiveDrag.active) return;
      if (pending) {
        startTrack = { lane: this.columnCamera.value, row: this.rail.value };
      }
      this.setHover(null);
      this.lastInteraction = this.clock;
      canvas.style.cursor = "grabbing";
      this.dragTrack = {
        lane: startTrack.lane + this.archiveDrag.value.lane * COLUMN_SPACING,
        row: startTrack.row - this.archiveDrag.value.row * ROW_SPACING,
      };
      this.columnCamera.value = this.dragTrack.lane;
      this.rail.value = this.dragTrack.row;
      this.columnCamera.velocity = this.rail.velocity = 0;
      this.navigatePlane({
        lane: this.trackCoordinate("lane", this.columnCamera.value),
        row: this.trackCoordinate("row", this.rail.value),
      });
    };
    canvas.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (!this.canBrowse() && !this.canInspect) return;
      this.pendingHover = null;
      pointers.add(e.pointerId);
      if (pointers.size > 1) {
        cancelled = true;
        reset();
        return;
      }
      activePointer = e.pointerId;
      cancelled = false;
      moved = this.archiveMomentum !== null;
      startX = previousX = e.clientX;
      startY = e.clientY;
      browse = this.canBrowse();
      this.stopMomentum();
      if (browse) {
        this.columnCamera.velocity = 0;
        this.rail.velocity = 0;
      }
      this.holdingArchive = browse;
      pressedDeckControl = !browse && this.canInspect ? pickDeckControl(e.clientX, e.clientY) : null;
      if (pressedDeckControl === "volume") {
        deckVolDrag = true;
        deckVolArmed = false;
        deckVolStartX = e.clientX;
        deckVolStartVal = this.deckVolume;
        this.deckVolDragging = true;
        this.deckRig?.setVolumeDragging(true);
        this.dragging = false;
        canvas.style.cursor = "ew-resize";
      } else {
        deckVolDrag = false;
        deckVolArmed = false;
        this.deckVolDragging = false;
        this.deckRig?.setVolumeDragging(false);
        this.dragging = !browse && this.canInspect;
      }
      startTrack = { lane: this.columnCamera.value, row: this.rail.value };
      this.archiveDrag.start(e.clientX, e.clientY, this.dragProjection(), e.timeStamp);
      this.setHover(null);
      canvas.setPointerCapture(e.pointerId);
      if (this.relayActive) { this.holdingArchive = false; this.dragging = false; }
    }, { signal: this.inputEvents.signal });
    canvas.addEventListener("pointermove", (e) => {
      if (this.relayActive) {
        if (e.pointerId === activePointer) moved ||= Math.hypot(e.clientX - startX, e.clientY - startY) > 7;
        return;
      }
      if (activePointer !== null && e.pointerId !== activePointer) return;
      if (activePointer === null) {
        // Coalesce uncaptured hover only; dragging and release velocity stay immediate.
        this.pendingHover = { clientX: e.clientX, clientY: e.clientY, pointerType: e.pointerType };
        return;
      }
      if (cancelled) return;
      moved ||= Math.hypot(e.clientX - startX, e.clientY - startY) > 7;
      if (browse) {
        if (!this.canBrowse()) {
          this.cancelPointer();
          return;
        }
        moveArchive(e);
        return;
      }
      if (deckVolDrag && this.canInspect) {
        const rawDx = e.clientX - deckVolStartX;
        // 4px 微死区防误触 + 220px 柔和线性全程阻尼，彻底避免第一次碰到音量突变吓人
        if (!deckVolArmed && Math.abs(rawDx) < 4) return;
        deckVolArmed = true;
        const effectiveDx = rawDx > 0 ? rawDx - 4 : rawDx + 4;
        const nextVol = THREE.MathUtils.clamp(deckVolStartVal + effectiveDx / 220, 0, 1);
        this.setDeckVolume(nextVol);
        this.onDeckVolumeChange?.(nextVol);
        this.lastInteraction = this.clock;
        this.renderState.invalidate();
        return;
      }
      if (this.dragging && this.canInspect) {
        this.targetRotation = THREE.MathUtils.clamp(
          this.targetRotation + (e.clientX - previousX) * 0.004,
          -0.92,
          0.92,
        );
        previousX = e.clientX;
      }
    }, { signal: this.inputEvents.signal });
    canvas.addEventListener("pointerup", (e) => {
      pointers.delete(e.pointerId);
      if (e.pointerId !== activePointer) return;
      if (this.relayActive) {
        if (!cancelled && !moved) { const cell = this.pickCell(e.clientX, e.clientY); this.onRelayPick?.(cell ? cellKey(cell) : null); }
        reset(); return;
      }
      if (!cancelled && browse && this.canBrowse()) {
        moveArchive(e);
        if (this.archiveDrag.active) {
          if (this.motion.dragMomentum) {
            this.archiveMomentum = {
              time: performance.now() / 1000,
              motion: new ArchivePlaneMomentum(
                { lane: this.trackCoordinate("lane", this.columnCamera.value), row: this.trackCoordinate("row", this.rail.value) },
                this.archiveDrag.releaseVelocity(e.timeStamp, false),
              ),
            };
          }
        } else if (!moved) {
          const cell = this.pickCell(e.clientX, e.clientY);
          if (cell) {
          this.onSelect?.(this.pickModelHit ? this.selectedRecordIndex : fileAtCell(cell), cell, { drag: false });
        }
        }
      } else if (!cancelled && !browse && !deckVolDrag && !moved && pressedDeckControl && pressedDeckControl !== "volume" && this.canInspect) {
        this.lastInteraction = this.clock;
        this.deckEnterActive = false;
        this.deckExitActive = false;
        if (pressedDeckControl === "play") {
          this.deckManualOpen = false;
          this.deckRig?.pulseButton("play");
          this.onDeckAction?.("play-toggle");
        } else if (pressedDeckControl === "rew") {
          this.deckManualOpen = false;
          this.deckRig?.pulseButton("rew");
          this.onDeckAction?.("prev");
        } else if (pressedDeckControl === "ff") {
          this.deckManualOpen = false;
          this.deckRig?.pulseButton("ff");
          this.onDeckAction?.("next");
        } else if (pressedDeckControl === "eject") {
          this.deckManualOpen = !this.deckManualOpen;
          this.deckRig?.pulseButton("eject");
          this.onDeckAction?.("eject-toggle");
        }
        this.renderState.invalidate();
      }
      reset();
    }, { signal: this.inputEvents.signal });
    canvas.addEventListener("pointercancel", (e) => {
      pointers.delete(e.pointerId);
      if (e.pointerId === activePointer) {
        cancelled = true;
        reset();
      }
    }, { signal: this.inputEvents.signal });
    canvas.addEventListener("lostpointercapture", (e) => {
      pointers.delete(e.pointerId);
      if (e.pointerId === activePointer) {
        cancelled = true;
        reset();
      }
    }, { signal: this.inputEvents.signal });
    canvas.addEventListener("pointerleave", () => {
      this.pendingHover = null;
      this.pointer.set(0, 0);
      this.setHover(null);
      this.deckHoverControl = null;
      this.deckRig?.setHovered(null);
    }, { signal: this.inputEvents.signal });
    canvas.addEventListener(
      "wheel",
      (e) => {
        if (this.relayActive) { e.preventDefault(); return; }
        // 特写模式下悬停在顶部音量滑块上轻滚滚轮：±5% 细腻微调，不抢占其他区域滚动
        if (this.canInspect && !this.canBrowse() && activePointer === null && !e.ctrlKey) {
          const hitVol = this.deckHoverControl === "volume" || pickDeckControl(e.clientX, e.clientY) === "volume";
          if (hitVol && Math.abs(e.deltaY) >= 1) {
            e.preventDefault();
            const dir = e.deltaY < 0 ? 1 : -1;
            const nextVol = THREE.MathUtils.clamp(Math.round((this.deckVolume + dir * 0.05) * 100) / 100, 0, 1);
            this.deckHoverControl = "volume";
            this.deckRig?.setHovered("volume");
            this.setDeckVolume(nextVol);
            this.onDeckVolumeChange?.(nextVol);
            this.lastInteraction = this.clock;
            this.renderState.invalidate();
            return;
          }
        }
        if (!this.canBrowse() || activePointer !== null || e.ctrlKey) return;
        e.preventDefault();
        const unit =
          e.deltaMode === 1
            ? 40
            : e.deltaMode === 2
              ? Math.max(120, canvas.clientHeight * 0.65)
              : 1;
        const rawX = THREE.MathUtils.clamp(e.deltaX * unit, -320, 320);
        const rawY = THREE.MathUtils.clamp(e.deltaY * unit, -320, 320);
        // 支持纵向滚轮沿行漫游、横向滚轮或 Shift+滚轮沿列漫游；绝不触发选歌切歌/起播
        const laneDeltaPx = e.shiftKey && Math.abs(rawX) < 1 ? rawY : rawX;
        const rowDeltaPx = e.shiftKey && Math.abs(rawX) < 1 ? 0 : rawY;
        if (Math.abs(laneDeltaPx) < 0.5 && Math.abs(rowDeltaPx) < 0.5) return;

        this.setHover(null);
        this.lastInteraction = this.clock;
        const curPos = this.archiveMomentum
          ? this.archiveMomentum.motion.value
          : {
              lane: this.trackCoordinate("lane", this.columnCamera.value),
              row: this.trackCoordinate("row", this.rail.value),
            };

        if (this.motion.dragMomentum) {
          // 100px ≈ 1 格典型滚轮刻度 -> 3.0 cells/s（配合 friction=2.4，自然滑行 ~1.25 格并柔和吸附）
          const dvLane = (laneDeltaPx / 100) * 2.8;
          const dvRow = (rowDeltaPx / 100) * 3.1;
          const prevVel = this.archiveMomentum
            ? this.archiveMomentum.motion.velocity
            : { lane: 0, row: 0 };
          const blendVel = (prev: number, dv: number) => {
            if (Math.abs(dv) < 0.01) return prev;
            if (prev !== 0 && Math.sign(prev) !== Math.sign(dv)) return THREE.MathUtils.clamp(dv, -22, 22);
            return THREE.MathUtils.clamp(prev + dv, -22, 22);
          };
          this.archiveMomentum = {
            time: performance.now() / 1000,
            motion: new ArchivePlaneMomentum(curPos, {
              lane: blendVel(prevVel.lane, dvLane),
              row: blendVel(prevVel.row, dvRow),
            }),
          };
        } else {
          const stepLane = laneDeltaPx !== 0 ? Math.sign(laneDeltaPx) : 0;
          const stepRow = rowDeltaPx !== 0 ? Math.sign(rowDeltaPx) : 0;
          const nextPos = {
            lane: Math.round(curPos.lane) + stepLane,
            row: Math.round(curPos.row) + stepRow,
          };
          this.columnCamera.value = this.trackPosition("lane", nextPos.lane);
          this.rail.value = this.trackPosition("row", nextPos.row);
          this.columnCamera.velocity = 0;
          this.rail.velocity = 0;
          this.navigatePlane(nextPos);
        }
      },
      { ...{ passive: false }, signal: this.inputEvents.signal },
    );
    window.addEventListener("blur", () => this.cancelPointer(), { signal: this.inputEvents.signal });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.cancelPointer();
    }, { signal: this.inputEvents.signal });
    window.addEventListener("resize", () => this.cancelPointer(), { signal: this.inputEvents.signal });
    // After multi-touch cancels capture, a finger can finish outside the canvas.
    window.addEventListener("pointerup", (e) => pointers.delete(e.pointerId), { signal: this.inputEvents.signal });
    window.addEventListener("pointercancel", (e) =>
      pointers.delete(e.pointerId), { signal: this.inputEvents.signal }
    );
  }
  update(
    time: number,
    cinematic?: { reveal: number; lift: number; zoom: number; time: number },
  ) {
    const elapsed = Math.max(0, time - this.last || 0.016);
    const dt = Math.min(elapsed, 0.05);
    this.last = time;
    this.clock = time;
    if (!this.loaded || this.traySuspended) return;
    try {
      if (this.renderer.getContext().isContextLost()) return;
    } catch {
      return;
    }
    this.flushHover();
    const step = !this.motion.surfaceTransitions ? 1 : Math.min(elapsed, .25) / 1.1;
    this.presence += Math.sign(this.presenceTarget - this.presence) * Math.min(step, Math.abs(this.presenceTarget - this.presence));
    this.renderer.domElement.style.opacity = String(THREE.MathUtils.clamp(this.presence / .16, 0, 1));
    this.theme.beginFrame(time);
    themeEnvironment(this.scene, this.renderer, this.themeAmount);
    // 节拍光（变暗型）：白场景里“变暗→回亮”比“加亮”明显得多，也不会糊成一层雾。
    // 放歌时整面墙压到 92%，每一拍回到 100%；不放歌时完全不干预（保持原亮度）。
    // 走曝光而不是灯：这个场景大部分亮度来自环境贴图，只调主光几乎看不出来。
    // 必须写在 themeEnvironment 之后——它每帧会按主题重算曝光。
    if (this.beatActive) {
      const dim = 0.86 + this.beatPulse * 0.14 + this.beatLevel * 0.02;
      this.renderer.toneMappingExposure *= Math.min(1, dim);
    }
    const swapping = Boolean(this.detailSwap);
    const blend = 1 - Math.exp(-dt * (this.motion.selectionTransition ? 2.8 : 35));
    const detailBlend = 1 - Math.exp(-dt * (this.motion.detailTransition ? (swapping ? 4.6 : 2.8) : 35));
    this.reveal = cinematic
      ? cinematic.reveal
      : THREE.MathUtils.lerp(this.reveal, this.targetReveal, blend);
    if (
      Math.abs(this.archiveZoom - this.targetArchiveZoom) < 0.0004 ||
      !this.motion.selectionTransition
    ) {
      this.archiveZoom = this.targetArchiveZoom;
    } else {
      this.archiveZoom = THREE.MathUtils.lerp(
        this.archiveZoom,
        this.targetArchiveZoom,
        1 - Math.exp(-dt * 10),
      );
    }
    this.rotation = this.targetDetail
      ? THREE.MathUtils.lerp(this.rotation, this.targetRotation, detailBlend)
      : swapping
        ? Math.abs(this.rotation) < 0.002
          ? 0
          : this.rotation * Math.exp(-dt * 8.5)
        : returnStep(this.rotation, dt, !this.motion.detailTransition);
    const shot = cinematic?.time ?? 29.1;
    if (cinematic) {
      this.scanTime = shot;
      this.scanBlend = 1;
    } else {
      this.scanTime += dt;
      this.scanBlend *= Math.exp(-dt * 3);
    }
    if (!this.canBrowse()) {
      this.setHover(null);
      if (this.holdingArchive || this.archiveMomentum) this.cancelPointer();
    }
    if (this.looping && !cinematic && !this.holdingArchive && !this.archiveMomentum) this.rebaseCoordinates();
    const momentum = !cinematic ? this.archiveMomentum : null;
    if (momentum) {
      momentum.motion.step(Math.min(Math.max(time - momentum.time, 0), 0.25));
      momentum.time = time;
      this.navigatePlane(momentum.motion.value);
      this.lastInteraction = time;
    }
    const hoverKey = !cinematic && this.hoverCell ? cellKey(this.hoverCell) : null;
    if (hoverKey && !this.hoverLifts.has(hoverKey)) this.hoverLifts.set(hoverKey, 0);
    let hoverLiftsSettled = true;
    for (const [key, value] of this.hoverLifts) {
      const target = key === hoverKey ? HOVER_LIFT : 0;
      const next = cinematic ? 0 : !this.motion.selectionTransition ? target : THREE.MathUtils.lerp(value, target, 1 - Math.exp(-dt * 14));
      if (Math.abs(target - next) > 0.002) hoverLiftsSettled = false;
      if (target === 0 && next < 0.0001) this.hoverLifts.delete(key);
      else if (Math.abs(target - next) <= 0.0001) this.hoverLifts.set(key, target);
      else this.hoverLifts.set(key, next);
    }
    const hoverLift = (cell: ArchiveCell) => this.hoverLifts.get(cellKey(cell)) ?? 0;
    let leavingLiftsSettled = true;
    const selectedCellKey = cellKey(this.selectedCell);
    for (const [key, value] of this.leavingLifts) {
      if (key === selectedCellKey || cinematic || !this.motion.selectionTransition) {
        this.leavingLifts.delete(key);
        continue;
      }
      const next = THREE.MathUtils.lerp(value, 0, 1 - Math.exp(-dt * 11));
      if (next > 0.002) leavingLiftsSettled = false;
      if (next < 0.0004) this.leavingLifts.delete(key);
      else this.leavingLifts.set(key, next);
    }
    const leavingLift = (cell: ArchiveCell) => this.leavingLifts.get(cellKey(cell)) ?? 0;
    const chosen = this.cellPosition(this.selectedCell);
    const selectedRow = this.selectedCell.row;
    const selectedLane = this.selectedCell.lane;
    damp(this.shoulder, selectedRow, this.motion.selectionTransition ? (swapping ? 6.2 : 5) : 35, dt);
    damp(this.laneFocus, selectedLane, this.motion.selectionTransition ? (swapping ? 5.6 : 4) : 35, dt);
    // A held or freely coasting plane owns both tracks; selection cannot pull it.
    if (!this.holdingArchive && !momentum) {
      damp(this.columnCamera, chosen.x, this.motion.selectionTransition ? (swapping ? 5.8 : 3.7) : 35, dt);
      damp(this.rail, cinematic ? 0 : -2.17 - chosen.z, this.motion.selectionTransition ? (swapping ? 5.8 : 3.7) : 35, dt);
    }
    if (momentum) {
      this.columnCamera.value = this.trackPosition("lane", momentum.motion.lane.value);
      this.rail.value = this.trackPosition("row", momentum.motion.row.value);
      this.columnCamera.velocity = momentum.motion.lane.velocity * COLUMN_SPACING;
      this.rail.velocity = -momentum.motion.row.velocity * ROW_SPACING;
      if (momentum.motion.phase === "idle") this.archiveMomentum = null;
    }
    if (this.dragTrack && !cinematic) {
      this.columnCamera.value = this.dragTrack.lane;
      this.rail.value = this.dragTrack.row;
      this.columnCamera.velocity = this.rail.velocity = 0;
    }
    if (cinematic) {
      this.rail.value = 0;
      this.rail.velocity = 0;
      this.lift.value = extraction(shot);
      this.lift.velocity = 0;
      this.shoulder.value = selectedRow;
      this.laneFocus.value = selectedLane;
      this.laneFocus.velocity = 0;
      this.columnCamera.value = chosen.x;
      this.columnCamera.velocity = 0;
    }
    // Keep the illuminated set near the origin. Lateral navigation is a track
    // movement of the whole array, just like the existing front/back rail.
    const trackX = cinematic ? 0 : this.columnCamera.value;
    this.pulses = this.pulses.filter((p) => time - p.time < 3.2);
    const aligningCopy = this.outgoing.some((o) => o.returnY !== null);
    const idle =
      !cinematic &&
      this.motion.idleWave &&
      this.targetReveal > 0 &&
      !this.targetDetail &&
      this.detail < 0.01 &&
      this.returnY === null &&
      !aligningCopy &&
      time - this.lastInteraction > 1.8;
    this.quietIdle =
      !cinematic &&
      !this.theme.isAnimating(time) &&
      !this.archiveDrag.active &&
      !this.archiveMomentum &&
      !this.detailSwap &&
      !this.deckEnterActive &&
      !this.deckExitActive &&
      Math.abs(this.renderedSpan - this.lastTargetSpan) < 0.002 &&
      Math.abs(this.detail - this.targetDetail) < 0.002 &&
      Math.abs(this.reveal - this.targetReveal) < 0.002 &&
      Math.abs(this.archiveZoom - this.targetArchiveZoom) < 0.001 &&
      Math.abs(this.rotation - this.targetRotation) < 0.001 &&
      Math.abs(this.columnCamera.velocity) < 0.01 &&
      Math.abs(this.rail.velocity) < 0.01 &&
      Math.abs(this.lift.velocity) < 0.01 &&
      this.outgoing.length === 0 &&
      this.pulses.length === 0 &&
      hoverLiftsSettled &&
      leavingLiftsSettled &&
      time - this.lastInteraction > 1.8;
    if (!this.quietIdle) this.idleShadowSkip = 0;
    this.idleGain = cinematic
      ? 0
      : THREE.MathUtils.lerp(
          this.idleGain,
          idle ? (this.playfield.enabled ? (this.playfield.breathing && !this.relayActive ? 1 - this.playfield.bands.activity : 0) : 1) : 0,
          1 - Math.exp(-dt * (idle ? 0.8 : 4)),
        );
    this.pulseGain = THREE.MathUtils.lerp(
      this.pulseGain,
      this.targetDetail || swapping || this.returnY !== null || aligningCopy ? 0 : 1,
      1 - Math.exp(-dt * 8),
    );
    const play = this.playfield;
    const activePlay = !cinematic && !this.targetDetail && play.enabled;
    const rhythm = this.rhythm.update(activePlay && !this.reduced ? play.bands : quietBands(), time, dt, this.rhythmStyle);
    this.flatMix += ((activePlay ? play.flatten : 0) - this.flatMix) * (this.reduced ? 1 : 1 - Math.exp(-dt * 4));
    this.subduedIndex.value = Math.max(Number(this.selectedIndexOnly), this.flatMix);
    const indexDim = (lift: number) => this.selectedIndexOnly
      ? 1 - ease(lift / .4) * (1 - this.flatMix)
      : this.flatMix;
    const gameTarget = activePlay ? play.target : null;
    if (gameTarget && !this.relayLifts.has(gameTarget)) this.relayLifts.set(gameTarget, 0);
    for (const [key, height] of this.relayLifts) {
      const next = height + ((key === gameTarget ? .95 : 0) - height) * (this.reduced ? 1 : 1 - Math.exp(-dt * 8));
      if (next < .001 && key !== gameTarget) this.relayLifts.delete(key); else this.relayLifts.set(key, next);
    }
    const spectrumPoint = new THREE.Vector3();
    const screenX = (row: number, lane: number) => {
      spectrumPoint.set((lane - 2) * COLUMN_SPACING - trackX, -4.6, (row - 15.5) * ROW_SPACING + this.rail.value).project(this.camera);
      return (spectrumPoint.x + 1) / 2;
    };
    const fieldCache = new Map<number, Map<number, number>>();
    const calculateField = (row: number, lane: number) => {
      if (cinematic)
        return cinematicField(
          row,
          lane,
          shot,
          this.shoulder.value,
          this.laneFocus.value,
        );
      const height =
        archiveWave(
          row + this.coordinateOrigin.row,
          lane + this.coordinateOrigin.lane,
          this.scanTime,
        ) *
          this.scanBlend;
      const breathing = idleWave(
          row + this.coordinateOrigin.row,
          lane + this.coordinateOrigin.lane,
          time,
        ) *
          this.idleGain;
      let pulseHeight = 0;
      if (!cinematic && this.motion.selectionWave) {
        let ripple = 0;
        for (const p of this.pulses) {
          const distance = Math.hypot(row - p.row, (lane - p.lane) * 2.2);
          const age = time - p.time;
          ripple +=
            this.selectionPulse(distance, age) *
            (this.deferSelectionPulse ? rippleEnvelope(distance, age) : 1);
        }
        pulseHeight = THREE.MathUtils.clamp(ripple, -0.6, 0.6) * this.pulseGain;
      }
      const distance = row - this.shoulder.value;
      const tideOcean = !this.reduced ? this.theme.oceanElevation(row, lane, time) * (1 - this.detail) : 0;
      return (
        (height +
        settlingWave(distance, 26.56) *
          columnStrength(lane, this.laneFocus.value)) * (1 - this.flatMix) + breathing + pulseHeight + tideOcean +
        (activePlay && !this.reduced ? rhythmDisplacement(row, lane, time, play.bands, play.strength, rhythm, screenX(row, lane)) : 0) +
        (this.relayLifts.get(cellKey({ row, lane })) ?? 0)
      );
    };
    const field = (row: number, lane: number): number => {
      let values = fieldCache.get(lane);
      if (!values) { values = new Map(); fieldCache.set(lane, values); }
      const previous = values.get(row);
      if (previous !== undefined) return previous;
      const value = calculateField(row, lane);
      values.set(row, value);
      return value;
    };
    const selectedBase = chosen.y + field(selectedRow, selectedLane);
    if (!cinematic) {
      if (this.returnY !== null && this.rotation !== 0) {
        this.lift.value = this.returnY - selectedBase;
        this.lift.velocity = 0;
      } else {
        this.returnY = null;
        damp(
          this.lift,
          this.targetDetail
            ? INSPECTION_LIFT
            : this.detailSwap && this.detailSwap.mode === "matrix" && this.detailSwap.phase !== "rise"
              ? 0
              : this.outgoing.some(
                    (o) =>
                      o.returnY !== null &&
                      o.cell.lane === selectedLane &&
                      Math.abs(o.cell.row - selectedRow) < 5,
                  )
                ? 0
                : PREVIEW_LIFT * this.targetReveal * (1 - this.flatMix),
          !this.targetDetail && !swapping
            ? this.motion.selectionTransition
              ? (this.detail > 0.05 || this.lift.value > 0.55 || this.deckExitActive ? 5.4 : 7.2)
              : 35
            : !this.motion.detailTransition
              ? 35
              : swapping
                ? this.detailSwap?.phase === "sink"
                  ? 6.4
                  : 5.4
                : 4.2,
          dt,
        );
      }
    }
    const cameraTarget = this.targetDetail
      ? ease((this.lift.value - 0.8) / 2.4)
      : this.returnY !== null
        ? this.detail
        : ease((this.lift.value - PREVIEW_LIFT) / (INSPECTION_LIFT - PREVIEW_LIFT));
    this.detail = cinematic
      ? cinematic.zoom
      : THREE.MathUtils.lerp(this.detail, cameraTarget, detailBlend);

    // 推进特写切歌物理状态机（随身听机舱内开仓换带 mode="deck" / 矩阵兜底 mode="matrix"）
    if (this.detailSwap && !cinematic) {
      const sw = this.detailSwap;
      sw.phaseElapsed += dt;
      if (sw.mode === "deck") {
        if (sw.phase === "eject") {
          if (sw.phaseElapsed >= 0.42) {
            sw.phase = "swap";
            sw.phaseElapsed = 0;
            this.select(sw.targetIndex);
            this.snapTrackToSelectedCell();
            if (!sw.midpointDone) {
              sw.midpointDone = true;
              sw.onMidpoint?.();
            }
          }
        } else if (sw.phase === "swap") {
          if (sw.phaseElapsed >= 0.09) {
            sw.phase = "load";
            sw.phaseElapsed = 0;
          }
        } else if (sw.phase === "load") {
          if (!sw.riseDone && sw.phaseElapsed >= 0.16) {
            sw.riseDone = true;
            sw.onRise?.();
          }
          if (sw.phaseElapsed >= 0.48) {
            if (!sw.riseDone) {
              sw.riseDone = true;
              sw.onRise?.();
            }
            this.deckRig?.pulseButton("play");
            this.detailSwap = null;
          }
        }
      } else if (sw.phase === "sink") {
        // 沉平（lift <= 0.04 且 detail <= 0.06）立刻平滑切槽，既零闪烁又绝不拖泥带水
        if ((this.lift.value <= 0.04 && this.detail <= 0.06) || sw.phaseElapsed >= 0.85) {
          this.lift.velocity = 0;
          sw.phase = "glide";
          sw.phaseElapsed = 0;
          this.select(sw.targetIndex);
          if (!sw.midpointDone) {
            sw.midpointDone = true;
            sw.onMidpoint?.();
          }
        }
      } else if (sw.phase === "glide") {
        const targetPos = this.cellPosition(this.selectedCell);
        const dx = Math.abs(this.columnCamera.value - targetPos.x);
        const dz = Math.abs(this.rail.value - (-2.17 - targetPos.z));
        if ((sw.phaseElapsed >= 0.24 && dx < 0.24 && dz < 0.24) || sw.phaseElapsed >= 0.48) {
          sw.phase = "rise";
          sw.phaseElapsed = 0;
          this.targetDetail = 1;
          this.targetRotation = 0;
          this.returnY = null;
          this.decryption.enter(false);
        }
      } else if (sw.phase === "rise") {
        if (!sw.riseDone && (this.detail >= 0.48 || sw.phaseElapsed >= 0.30)) {
          sw.riseDone = true;
          sw.onRise?.();
        }
        if ((this.detail >= 0.975 && this.lift.value >= INSPECTION_LIFT - 0.08) || sw.phaseElapsed >= 0.78) {
          if (!sw.riseDone) {
            sw.riseDone = true;
            sw.onRise?.();
          }
          this.detailSwap = null;
        }
      }
    }

    const detail = this.detail;
    // Keep the physical decryption timeline alive even when its model visuals
    // are disabled; the document mask uses the same timeline independently.
    this.decryption.update(dt, detail > .78 && this.lift.value > 3.3, false,
      cinematic ? shot + 5 : undefined);
    this.appearance.apply(this.model, ease(this.lift.value / PREVIEW_LIFT));
    this.appearance.setClarity(this.model, this.modelClarity());
    // Reference 26.92–27.76: the array travels horizontally into a white field.
    const entry = cinematic ? ease((shot - 21.9) / 0.86) : this.reveal;
    const entranceTime = THREE.MathUtils.clamp((shot - 21.92) / 0.75, 0, 1);
    const entryZ = cinematic
      ? -23 * (1 - entranceTime) ** 2
      : -28 * (1 - entry);
    for (let i = this.outgoing.length - 1; i >= 0; i--) {
      const o = this.outgoing[i];
      const p = this.cellPosition(o.cell);
      const baseY = p.y + field(o.cell.row, o.cell.lane);
      o.group.rotation.y = returnStep(o.group.rotation.y, dt, !this.motion.detailTransition);
      if (o.returnY !== null) {
        o.lift.value = o.returnY - baseY;
        o.lift.velocity = 0;
        if (o.group.rotation.y === 0) o.returnY = null;
      } else damp(o.lift, 0, this.motion.detailTransition ? 4.5 : 35, dt);
      o.group.position.set(
        p.x - trackX,
        baseY + o.lift.value + hoverLift(o.cell) - this.presentationDrop(o.cell),
        p.z + entryZ + this.rail.value,
      );
      // 材质从"选中态"回到阵列态时做一段平滑过渡，否则快速归位会闪一下
      const targetQuality = ease(o.lift.value / 0.4);
      const morph = o as unknown as { morph?: number };
      morph.morph =
        morph.morph === undefined
          ? targetQuality
          : morph.morph + (targetQuality - morph.morph) * Math.min(1, dt * 14);
      this.appearance.apply(o.group, morph.morph);
      this.appearance.setTheme(o.group, this.theme.sample(o.cell, time), indexDim(o.lift.value));
      o.clarity = this.motion.modelDecryption ? o.clarity * Math.exp(-dt * 9) : 0;
      this.appearance.setClarity(o.group, o.clarity);
      const { row, lane } = o.cell;
      o.group.rotation.x =
        (field(row + 0.5, lane) - field(row - 0.5, lane)) *
        0.024 *
        (1 - detail) *
        (1 - morph.morph);
      if (o.lift.value < 0.0001 && Math.abs(o.group.rotation.y) < 0.0001) {
        this.scene.remove(o.group);
        this.appearance.dispose(o.group);
        this.outgoing.splice(i, 1);
      }
    }
    if (
      this.pendingPulse &&
      !cinematic &&
      !this.targetDetail &&
      this.targetReveal
    ) {
      const selectedY = selectedBase + this.lift.value;
      const oldCardsLower = this.outgoing.every(
        (old) =>
          old.cell.lane !== selectedLane ||
          Math.abs(old.cell.row - selectedRow) > 4 ||
          old.group.position.y + 0.015 < selectedY,
      );
      // The new file causes the wave: finish most of its rise and let nearby
      // outgoing files get below it before starting the outward pulse.
      if (this.lift.value >= 0.35 && this.returnY === null && oldCardsLower) {
        if (this.motion.selectionWave) this.emitPulse(this.pendingPulse);
        this.pendingPulse = null;
      }
    }
    // 精/简磁带显隐交接与随身听姿态已后移至相机 renderedSpan 更新之后，确保与真实焦距 0ms 同相锁死。
    if (new URLSearchParams(location.search).get("pick") === "1" && !(window as unknown as { __pickBound?: boolean }).__pickBound) {
      (window as unknown as { __pickBound?: boolean }).__pickBound = true;
      const canvas = this.renderer.domElement;
      window.addEventListener("pointerdown", (event) => {
        const rect = canvas.getBoundingClientRect();
        const ndc = new THREE.Vector2(
          ((event.clientX - rect.left) / rect.width) * 2 - 1,
          -((event.clientY - rect.top) / rect.height) * 2 + 1,
        );
        const ray = new THREE.Raycaster();
        ray.setFromCamera(ndc, this.camera);
        const hits = ray.intersectObjects(this.model.children, true);
        const summary = hits.length
          ? hits
              .slice(0, 4)
              .map((h) => {
                const mesh = h.object as THREE.Mesh;
                const m = mesh.material as THREE.Material;
                mesh.geometry.computeBoundingBox();
                const b = mesh.geometry.boundingBox!;
                return `${m?.name ?? "?"}(${(b.max.z - b.min.z).toFixed(3)})`;
              })
              .join(" > ")
          : "(nothing)";
        {
          const badge = document.createElement("div");
          badge.textContent = summary;
          badge.style.cssText = `position:fixed;left:${event.clientX + 12}px;top:${event.clientY - 12}px;z-index:99;background:#1b1b1b;color:#fff;font:12px/1.4 monospace;padding:6px 10px;border-radius:6px;pointer-events:none`;
          document.body.appendChild(badge);
          window.setTimeout(() => badge.remove(), 8000);
        }
        console.info(
          "[pick]",
          hits.slice(0, 5).map((h) => {
            const mesh = h.object as THREE.Mesh;
            const m = mesh.material as THREE.Material;
            mesh.geometry.computeBoundingBox();
            const b = mesh.geometry.boundingBox!;
            return {
              mat: m?.name ?? "?",
              dist: +h.distance.toFixed(2),
              size: [
                +(b.max.x - b.min.x).toFixed(3),
                +(b.max.y - b.min.y).toFixed(3),
                +(b.max.z - b.min.z).toFixed(3),
              ],
              vis: mesh.visible,
            };
          }),
        );
      }, true);
    }

    if (
      new URLSearchParams(location.search).get("hide") === "1" &&
      !(window as unknown as { __hideTool?: boolean }).__hideTool
    ) {
      (window as unknown as { __hideTool?: boolean }).__hideTool = true;
      // 候选：按体积从小到大排（薄片优先），跳过外壳与贴纸
      const candidates: THREE.Mesh[] = [];
      this.model.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const n = ((o.material as THREE.Material)?.name ?? "").toLowerCase();
        if (n.includes("shell") || n === "label") return;
        o.geometry.computeBoundingBox();
        const b = o.geometry.boundingBox!;
        const vol = (b.max.x - b.min.x) * (b.max.y - b.min.y) * (b.max.z - b.min.z);
        (o as unknown as { __vol?: number }).__vol = vol;
        candidates.push(o);
      });
      candidates.sort(
        (a, b) => ((a as unknown as { __vol?: number }).__vol ?? 0) - ((b as unknown as { __vol?: number }).__vol ?? 0),
      );

      const badge = document.createElement("div");
      badge.style.cssText =
        "position:fixed;right:16px;top:16px;z-index:99;background:#1b1b1b;color:#fff;font:12px/1.5 monospace;padding:8px 12px;border-radius:6px;pointer-events:none";
      badge.textContent = `hide 工具：共 ${candidates.length} 个候选，按 H 隐藏下一个 / R 恢复`;
      document.body.appendChild(badge);

      let index = 0;
      window.addEventListener("keydown", (event) => {
        if (event.key === "h" || event.key === "H") {
          const mesh = candidates[index];
          if (mesh) {
            mesh.visible = false;
            const m = mesh.material as THREE.Material;
            mesh.geometry.computeBoundingBox();
            const b = mesh.geometry.boundingBox!;
            badge.textContent = `#${index} ${m?.name ?? "?"} · ${(b.max.x - b.min.x).toFixed(2)}/${(
              b.max.y - b.min.y
            ).toFixed(2)}/${(b.max.z - b.min.z).toFixed(3)}`;
            console.info("[hide]", index, m?.name);
          }
          index += 1;
        }
        if (event.key === "g" || event.key === "G") {
          // 一键切换 ribbon（带面）可见性，用来确认灰片是否属于它
          let nowVisible = false;
          this.model.traverse((o) => {
            if (!(o instanceof THREE.Mesh)) return;
            const n = ((o.material as THREE.Material)?.name ?? "").toLowerCase();
            if (!n.includes("ribbon")) return;
            o.visible = !o.visible;
            nowVisible = o.visible;
          });
          badge.textContent = nowVisible ? "ribbon: 显示中" : "ribbon: 已隐藏";
        }
        if (event.key === "r" || event.key === "R") {
          for (const mesh of candidates) mesh.visible = true;
          index = 0;
          badge.textContent = `已全部恢复（共 ${candidates.length} 个）`;
        }
      });
    }

    this.driveTape(dt);

    // 若本帧 detailSwap 刚调用了 this.select() 切换槽位，必须实时重取 selectedCell，
    // 否则 this.model 会在切换那一帧错停在旧槽位上，与旧槽位阵列实例重合导致 Z-fighting 闪一下！
    const modelCell = this.selectedCell;
    const modelPos = this.cellPosition(modelCell);
    const modelRow = modelCell.row;
    const modelLane = modelCell.lane;

    const themeAmount = this.theme.sample(modelCell, time);
    this.appearance.setTheme(this.model, themeAmount, indexDim(this.lift.value));
    this.syncShellTint(themeAmount);
    this.model.position.set(
      modelPos.x - trackX,
      modelPos.y + field(modelRow, modelLane) + this.lift.value + hoverLift(modelCell) - this.presentationDrop(modelCell),
      modelPos.z + entryZ + this.rail.value,
    );

    // Extraction only changes elevation. Reframing belongs to the camera so the lifted
    // Aureel Slab-01 & cassette rise with zero mid-air twist and stay 100% parallel with the 3D matrix below.
    this.model.rotation.set(
      (field(modelRow + 0.5, modelLane) -
        field(modelRow - 0.5, modelLane)) *
        0.024 *
        (1 - detail) *
        (1 - ease(this.lift.value / 0.4)),
      cinematic ? 0 : this.rotation,
      0,
    );
    this.deckRig?.setStudioYaw(0);
    // Measured from frame 787: X edge (382,-204), adjacent row (78,38).
    // The label vertical edge constrains height; the file base is occluded.
    // Do not calibrate field of view from the visible fragment of a file.
    const orbit = ease((shot - 22.6) / 1.6);
    const settle = ease((shot - 24.25) / 2.25);
    const activeZoom = cinematic ? 1 : THREE.MathUtils.lerp(this.archiveZoom, 1, detail);
    const zoomT = Math.max(
      0,
      (activeZoom - ArchiveScene.MIN_ARCHIVE_ZOOM) /
        (ArchiveScene.MAX_ARCHIVE_ZOOM - ArchiveScene.MIN_ARCHIVE_ZOOM),
    );
    const yaw = THREE.MathUtils.degToRad(89 - 22 * orbit - 8 * settle);
    const elevation = THREE.MathUtils.degToRad(
      3 + 40 * ease((shot - 21.96) / 0.22) - 8 * orbit - 16 * settle + 9 * zoomT,
    );
    const span = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(10.8, 10.3, orbit),
      7.33,
      settle,
    );
    const responsiveOpening = Boolean(cinematic) && this.container.closest<HTMLElement>("[data-layout]")?.dataset.layout === "opening";
    const openingAspect = responsiveOpening ? this.container.clientWidth / this.container.clientHeight / (16 / 9) : 1;
    const openingSpan = (value: number) => value / Math.min(1, openingAspect);
    const distance = THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(28 + 7 * orbit, 140, settle),
      72,
      detail,
    );
    const arrayAim = new THREE.Vector3(
      -1.091,
      THREE.MathUtils.lerp(-2.55 + 0.4 * orbit, -0.045, settle),
      THREE.MathUtils.lerp(2.48, 0.481, settle),
    );
    const cameraAim = arrayAim.clone();
    const viewDirection = new THREE.Vector3(
      -Math.sin(yaw) * Math.cos(elevation),
      Math.sin(elevation),
      Math.cos(yaw) * Math.cos(elevation),
    );
    if (cinematic) {
      const earlyTurn = ease((shot - 27.3) / 1.3);
      const finalTurn = ease((shot - 28.6) / 5.4);
      const shotYaw =
        yaw - THREE.MathUtils.degToRad(9 * earlyTurn + 32 * finalTurn);
      const shotElevation =
        elevation - THREE.MathUtils.degToRad(1.5 * earlyTurn + 3.7 * finalTurn);
      viewDirection.set(
        -Math.sin(shotYaw) * Math.cos(shotElevation),
        Math.sin(shotElevation),
        Math.cos(shotYaw) * Math.cos(shotElevation),
      );
    } else {
      // Exact original RhineLab Detail camera vector so the 3D cassette matrix below stays 100% authentic!
      viewDirection
        .lerp(new THREE.Vector3(-0.277, 0.238, 0.931), detail)
        .normalize();
    }
    if (cinematic) {
      const pan = ease((shot - 25.4) / 0.95);
      const right = new THREE.Vector3()
        .crossVectors(new THREE.Vector3(0, 1, 0), viewDirection)
        .normalize();
      cameraAim.addScaledVector(
        right,
        -2.05 * (1 - pan) * ease((shot - 24.2) / 0.8),
      );
    }
    if (cinematic && shot >= 25.05 && shot <= 27.3) {
      // Frames 760–785: the camera carries the same physical column from the
      // right into the selected position while the neighboring crests subside.
      const pan = ease((shot - 25.4) / 1.05);
      const right = new THREE.Vector3()
        .crossVectors(new THREE.Vector3(0, 1, 0), viewDirection)
        .normalize();
      const up = new THREE.Vector3()
        .crossVectors(viewDirection, right)
        .normalize();
      const pixelScale = 1080 / openingSpan(span);
      const anchorAim = this.model.position
        .clone()
        .add(new THREE.Vector3(-2.5, 3.7, 0));
      anchorAim.addScaledVector(
        right,
        -(THREE.MathUtils.lerp(840, 518, pan) - 960) * openingAspect / pixelScale,
      );
      anchorAim.addScaledVector(
        up,
        -(540 - THREE.MathUtils.lerp(340, 288, pan)) / pixelScale,
      );
      cameraAim.lerp(anchorAim, ease((shot - 25.05) / 0.35));
    }
    if (cinematic && shot > 27.3) {
      const close = ease((shot - 27.3) / 6.7);
      const extractionCamera = ease((shot - 27.3) / 1.25);
      const screenX = THREE.MathUtils.lerp(
        518 - 98 * extractionCamera,
        618,
        close,
      );
      const screenY = THREE.MathUtils.lerp(
        296 + 34 * extractionCamera,
        287,
        close,
      );
      const pixelScale = 1080 / openingSpan(THREE.MathUtils.lerp(span, 5.9, detail));
      const right = new THREE.Vector3()
        .crossVectors(new THREE.Vector3(0, 1, 0), viewDirection)
        .normalize();
      const up = new THREE.Vector3()
        .crossVectors(viewDirection, right)
        .normalize();
      const anchorAim = this.model.position
        .clone()
        .add(new THREE.Vector3(-2.5, 3.7, 0));
      anchorAim.addScaledVector(right, -(screenX - 960) * openingAspect / pixelScale);
      anchorAim.addScaledVector(up, -(540 - screenY) / pixelScale);
      cameraAim.lerp(anchorAim, ease((shot - 27.3) / 0.5));
    }
    const zoomedSpan = span * activeZoom;
    const framing = archiveFraming(this.container.clientWidth, this.container.clientHeight, zoomedSpan, detail,
      this.container.closest<HTMLElement>("[data-layout]")?.dataset.layout === "compact");
    if (!cinematic) {
      const right = new THREE.Vector3()
        .crossVectors(new THREE.Vector3(0, 1, 0), viewDirection)
        .normalize();
      const up = new THREE.Vector3()
        .crossVectors(viewDirection, right)
        .normalize();
      const width = this.container.clientWidth, height = this.container.clientHeight;
      const pixelScale = height / framing.span;
      if (framing.portrait) {
        // Keep the preview camera independent of the live lift, wave and rail.
        // Following model.position here would visually cancel those motions.
        const previewAim = new THREE.Vector3(0, -4.6 + settlingWave(0, 26.56) + 0.4 + 1.85, -2.17);
        previewAim.addScaledVector(up, (framing.previewY - 0.5) * height / pixelScale);
        cameraAim.copy(previewAim);
      }
      const detailAim = this.model.position
        .clone()
        .add(new THREE.Vector3(0, 1.85, 0));
      detailAim.addScaledVector(right, (0.5 - framing.detailX) * width / pixelScale);
      detailAim.addScaledVector(up, (framing.detailY - 0.5) * height / pixelScale);
      cameraAim.lerp(detailAim, detail);
    }
    const cameraPosition = cameraAim
      .clone()
      .addScaledVector(viewDirection, distance);
    if (!cinematic && this.motion.pointerParallax && !this.uiOnlyParallax) {
      cameraPosition.x += this.pointer.x * 0.12;
      cameraPosition.y -= this.pointer.y * 0.12;
    }
    const cameraTransition = this.targetDetail || this.detail > 0.01
      ? this.motion.detailTransition
      : this.motion.selectionTransition;
    const snapCameraNow = !cinematic && this.cameraNeedsSnap;
    if (cinematic || snapCameraNow) this.cameraNeedsSnap = false;
    const camRate = !this.targetDetail && this.detail > 0.01 ? 7.5 : 5;
    const cameraBlend = cinematic || snapCameraNow ? 1 : cameraTransition ? 1 - Math.exp(-dt * camRate) : 1;
    this.camera.position.lerp(cameraPosition, cameraBlend);
    this.cameraAim.lerp(cameraAim, cameraBlend);
    this.camera.lookAt(this.cameraAim);
    const renderedDistance = this.camera.position.distanceTo(this.cameraAim);
    const targetSpan = cinematic
      ? openingSpan(THREE.MathUtils.lerp(span, 5.9, detail))
      : framing.span;
    this.lastTargetSpan = targetSpan;
    if (cinematic || snapCameraNow) {
      this.renderedSpan = targetSpan;
    } else {
      if (this.renderedSpan <= 0) {
        this.renderedSpan =
          2 * Math.max(1, renderedDistance) * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
      }
      this.renderedSpan = THREE.MathUtils.lerp(this.renderedSpan, targetSpan, cameraBlend);
      if (Math.abs(this.renderedSpan - targetSpan) < 1e-4) this.renderedSpan = targetSpan;
    }
    this.camera.fov = THREE.MathUtils.radToDeg(
      2 * Math.atan(this.renderedSpan / (2 * Math.max(1, renderedDistance))),
    );
    const fog = this.scene.fog as THREE.Fog;
    // The camera position is damped after its target distance changes. Anchor
    // fog to the rendered camera AND compensate for non-cinematic entryZ shift
    // so entering the archive never washes the matrix grey behind the fog plane.
    const fogTheme = this.themeAmount;
    const entryFogShift = cinematic ? 0 : Math.max(0, -entryZ);
    fog.near = renderedDistance + THREE.MathUtils.lerp(5 - 4 * fogTheme, -1, detail) + 10 * zoomT + entryFogShift;
    fog.far = renderedDistance + THREE.MathUtils.lerp(25 - 9 * fogTheme, 12, detail) + 34 * zoomT + entryFogShift;

    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();

    // 光学视口锁死（Optical Span-Lock）：在同一帧相机 renderedSpan 确定之后再同步磁带/随身听缩放与姿态，
    // 用 DETAIL_FIT_SCALE=0.805（精确匹配 5.90/7.33 变焦比）从数学上保证进场 0px 回缩、退场 0px 膨胀！
    if (!cinematic) {
      const compactLayout = this.container.closest<HTMLElement>("[data-layout]")?.dataset.layout === "compact";
      const vw = this.container.clientWidth;
      const vh = this.container.clientHeight;
      const archiveSpanNow = archiveFraming(vw, vh, span * this.archiveZoom, 0, compactLayout).span;
      const detailSpanNow = archiveFraming(vw, vh, span, 1, compactLayout).span;
      const spanRange = archiveSpanNow - detailSpanNow;
      const detailEngaged = this.detail > 0.001 || this.targetDetail > 0.5 || this.deckExitActive || Boolean(this.detailSwap);
      const zoomProg = !detailEngaged
        ? 0
        : spanRange > 0.25
          ? THREE.MathUtils.clamp((archiveSpanNow - this.renderedSpan) / spanRange, 0, 1)
          : detail;
      const DETAIL_FIT_SCALE = 0.805;
      const detailFitScale = THREE.MathUtils.lerp(1, DETAIL_FIT_SCALE, zoomProg);

      // 精/简磁带显隐交接：退场保持精模直到 detailFitScale 回归 1:1（误差 < 0.8%），彻底杜绝交接帧尺寸跳变
      if (this.tapeModel) {
        const f = THREE.MathUtils.clamp((this.lift.value - 0.6) / 3.2, 0, 1);
        const showFine =
          f >= 0.25 ||
          (this.deckExitActive && this.deckExitClock < 0.34) ||
          Math.abs(detailFitScale - 1) > 0.008;
        if (Math.abs(f - this.cardFade) > 0.002 || this.tapeModel.visible !== showFine) {
          this.cardFade = f;
          const canvas = this.renderer.domElement;
          if (canvas.style.filter) canvas.style.filter = "";

          this.tapeModel.visible = showFine;
          for (const part of this.cardParts) {
            if (part === this.labelPlane) {
              part.visible = false;
              continue;
            }
            part.visible = !showFine;
            part.traverse((o) => {
              if (o === this.labelPlane) o.visible = false;
            });
          }
        }
      }

      if (this.deckRig) {
        const deckRig = this.deckRig;
        const ENTER_DOOR_START_RAD = THREE.MathUtils.degToRad(14);
        const ENTER_DOOR_RAD = THREE.MathUtils.degToRad(18);
        const ENTER_SLIDE_MAX = 0.15;
        const EXIT_DOOR_RAD = THREE.MathUtils.degToRad(16);
        const EXIT_SLIDE_MAX = 0.12;

        if (this.deckEnterActive && (this.targetDetail < 0.5 || this.detailSwap?.mode === "deck")) {
          this.deckEnterActive = false;
        }
        if (this.deckExitActive && this.targetDetail > 0.5) {
          this.deckExitActive = false;
        }

        let deckPresence = 0;
        let deckApproachT = 1;
        let dockPoseBlend = 0;
        let targetDoorRad = 0;
        let targetSlide = 0;
        let targetFade = 1;
        let instantPose = false;

        if (this.detailSwap?.mode === "deck") {
          deckPresence = 1;
          deckApproachT = 1;
          dockPoseBlend = 1;
          const sw = this.detailSwap;
          if (sw.phase === "eject") {
            const p = THREE.MathUtils.clamp(sw.phaseElapsed / 0.42, 0, 1);
            targetDoorRad = DECK_DOOR_OPEN_RAD;
            targetSlide = ease(THREE.MathUtils.clamp((p - 0.34) / 0.66, 0, 1)) * 1.15;
            targetFade = 1 - ease(THREE.MathUtils.clamp((p - 0.62) / 0.38, 0, 1));
          } else if (sw.phase === "swap") {
            targetDoorRad = DECK_DOOR_OPEN_RAD;
            targetSlide = 1.15;
            targetFade = 0;
            instantPose = true;
          } else if (sw.phase === "load") {
            const p = THREE.MathUtils.clamp(sw.phaseElapsed / 0.48, 0, 1);
            targetDoorRad = p < 0.56 ? DECK_DOOR_OPEN_RAD : DECK_DOOR_OPEN_RAD * (1 - ease((p - 0.56) / 0.44));
            targetSlide = (1 - ease(THREE.MathUtils.clamp(p / 0.54, 0, 1))) * 1.15;
            targetFade = ease(THREE.MathUtils.clamp(p / 0.30, 0, 1));
          }
        } else if (this.deckEnterActive) {
          // 单气呵成入仓编排（零悬空停顿、零先缩后进）：
          // 1) detail < 0.36：磁带笔直平行抬离矩阵，屏幕高度随相机稳步单调过渡（0px 回缩）；
          // 2) detail >= 0.36：顺势启动独立平滑时钟（~0.90s）——随身听从下方承托实化迎入 →
          //    360ms 柔缓前倾 18° 落入导轨 → 260ms 沿导轨滑入双主轴 → 380ms 阻尼磁吸合盖（18°→0°）。
          const clearOfMatrix = detail >= 0.36;
          if (clearOfMatrix) {
            this.deckEnterClock += dt;
          }
          const t = this.deckEnterClock;
          deckPresence = clearOfMatrix ? ease(THREE.MathUtils.clamp(t / 0.28, 0, 1)) : 0;
          deckApproachT = clearOfMatrix ? ease(THREE.MathUtils.clamp(t / 0.40, 0, 1)) : 0;
          dockPoseBlend = clearOfMatrix ? ease(THREE.MathUtils.clamp((t - 0.02) / 0.36, 0, 1)) : 0;

          const openT = ease(THREE.MathUtils.clamp(t / 0.24, 0, 1));
          const slideT = ease(THREE.MathUtils.clamp((t - 0.30) / 0.26, 0, 1));
          const closeT = ease(THREE.MathUtils.clamp((t - 0.50) / 0.38, 0, 1));
          targetDoorRad = THREE.MathUtils.lerp(ENTER_DOOR_START_RAD, ENTER_DOOR_RAD, openT) * (1 - closeT);
          targetSlide = ENTER_SLIDE_MAX * (1 - slideT);
          if (!clearOfMatrix || t <= 0.01) {
            instantPose = true;
          }
          if (t >= 0.92 && this.deckDoorCurrentRad < 0.001 && this.deckTapeSlide < 0.001) {
            this.deckEnterActive = false;
          }
        } else if (this.deckExitActive) {
          // 退回矩阵（零膨胀）：缩放完全由 renderedSpan 驱动，绝不提前放大；
          // 0→180ms 轻快松扣 → 40→240ms 随身听在空域向下退隐 → 80→320ms 磁带扶正回 0° 平行落回矩阵。
          this.deckExitClock += dt;
          const t = this.deckExitClock;
          deckPresence = this.deckExitStartPresence * (1 - ease(THREE.MathUtils.clamp((t - 0.04) / 0.20, 0, 1)));
          deckApproachT = 1 - ease(THREE.MathUtils.clamp((t - 0.04) / 0.24, 0, 1));
          dockPoseBlend = this.deckExitStartDockBlend * (1 - ease(THREE.MathUtils.clamp((t - 0.08) / 0.24, 0, 1)));
          const openT = ease(THREE.MathUtils.clamp(t / 0.18, 0, 1));
          const slideOutT = ease(THREE.MathUtils.clamp((t - 0.05) / 0.15, 0, 1));
          targetDoorRad = THREE.MathUtils.lerp(
            this.deckExitStartDoorRad,
            Math.max(this.deckExitStartDoorRad, EXIT_DOOR_RAD),
            openT,
          );
          targetSlide = THREE.MathUtils.lerp(
            this.deckExitStartSlide,
            Math.max(this.deckExitStartSlide, EXIT_SLIDE_MAX),
            slideOutT,
          );
          if (t >= 0.36) {
            deckPresence = 0;
            deckApproachT = 0;
            dockPoseBlend = 0;
            targetDoorRad = 0;
            targetSlide = 0;
            instantPose = true;
            if (detail < 0.05) {
              this.deckExitActive = false;
            }
          }
        } else {
          // 稳态特写 / 减弱动效兜底
          deckPresence = ease(THREE.MathUtils.clamp((detail - 0.36) / 0.28, 0, 1));
          deckApproachT = deckPresence;
          dockPoseBlend = ease(THREE.MathUtils.clamp((detail - 0.36) / 0.32, 0, 1));
          if (this.deckManualOpen && detail > 0.85) {
            targetDoorRad = DECK_DOOR_OPEN_RAD;
            targetSlide = 0.24;
          }
        }

        this.deckLastPresence = deckPresence;
        this.deckLastDockBlend = dockPoseBlend;

        const scale = deckRig.scale * detailFitScale;
        const deckShiftX = -DECK_CENTER_OFFSET_X_MM * REAL_MM * scale * zoomProg;

        if (instantPose) {
          this.deckDoorCurrentRad = targetDoorRad;
          this.deckTapeSlide = targetSlide;
          this.deckCassetteFade = targetFade;
        } else {
          // Hardware mechanical interlock (0.000mm roof/bezel clipping guarantee):
          const doorClearForSlide = THREE.MathUtils.clamp(
            (this.deckDoorCurrentRad - THREE.MathUtils.degToRad(13)) / THREE.MathUtils.degToRad(6),
            0,
            1,
          );
          const interlockedSlide =
            targetSlide > this.deckTapeSlide ? targetSlide * doorClearForSlide : targetSlide;
          const interlockedDoor =
            this.deckTapeSlide > 0.025 ? Math.max(targetDoorRad, THREE.MathUtils.degToRad(14)) : targetDoorRad;

          const doorRate = this.deckEnterActive || this.deckExitActive ? 24 : 16;
          const slideRate = this.deckEnterActive || this.deckExitActive ? 24 : 18;
          const kDoor = 1 - Math.exp(-dt * doorRate);
          const kSlide = 1 - Math.exp(-dt * slideRate);
          const kFade = 1 - Math.exp(-dt * 16);
          this.deckDoorCurrentRad += (interlockedDoor - this.deckDoorCurrentRad) * kDoor;
          this.deckTapeSlide += (interlockedSlide - this.deckTapeSlide) * kSlide;
          this.deckCassetteFade += (targetFade - this.deckCassetteFade) * kFade;
        }
        if (Math.abs(targetDoorRad - this.deckDoorCurrentRad) < 1e-4 && this.deckTapeSlide <= 0.025) {
          this.deckDoorCurrentRad = targetDoorRad;
        }
        if (Math.abs(targetSlide - this.deckTapeSlide) < 1e-4 && (targetSlide <= this.deckTapeSlide || this.deckDoorCurrentRad >= THREE.MathUtils.degToRad(18.5))) {
          this.deckTapeSlide = targetSlide;
        }
        if (Math.abs(targetFade - this.deckCassetteFade) < 1e-3) this.deckCassetteFade = targetFade;

        deckRig.setFitScale(detailFitScale);
        deckRig.setPresence(deckPresence);
        deckRig.update(dt, {
          playing: this.tapePlaying && this.detailSwap?.mode !== "deck",
          doorOpenRad: this.deckDoorCurrentRad,
          manualDoorOpen: this.deckManualOpen,
          time,
        });
        deckRig.group.position.set(
          this.cardCenterLocal.x + deckShiftX,
          this.cardCenterLocal.y - (1 - deckApproachT) * 0.20,
          this.cardCenterLocal.z - (1 - deckApproachT) * 0.03,
        );

        if (this.heroRig) {
          this.heroRig.group.scale.setScalar(scale);
          if (dockPoseBlend > 0.0005) {
            deckRig.computeCassetteLocalPose(
              this.deckDoorCurrentRad,
              this.deckTapeSlide,
              this.deckPosePos,
              this.deckPoseRotX,
            );
            this.heroRig.group.position.set(
              this.cardCenterLocal.x + deckShiftX + this.deckPosePos.x * scale * dockPoseBlend,
              this.cardCenterLocal.y + this.deckPosePos.y * scale * dockPoseBlend,
              this.cardCenterLocal.z + this.deckPosePos.z * scale * dockPoseBlend,
            );
            this.heroRig.group.rotation.x = this.deckPoseRotX.value * dockPoseBlend;
            this.heroRig.setFadeOpacity(this.deckCassetteFade);
          } else {
            this.heroRig.group.position.set(
              this.cardCenterLocal.x + deckShiftX,
              this.cardCenterLocal.y,
              this.cardCenterLocal.z,
            );
            this.heroRig.group.rotation.x = 0;
            this.heroRig.setFadeOpacity(1);
          }
        }

        // 实时投影单盘磁带在画布上的真实像素高度（用于自动化验证进场 0px 回缩、退场 0px 膨胀）
        this.model.updateMatrixWorld(true);
        const halfH = REAL_H * 0.5 * scale;
        this.deckProjTop
          .set(this.cardCenterLocal.x + deckShiftX, this.cardCenterLocal.y + halfH, this.cardCenterLocal.z)
          .applyMatrix4(this.model.matrixWorld)
          .project(this.camera);
        this.deckProjBot
          .set(this.cardCenterLocal.x + deckShiftX, this.cardCenterLocal.y - halfH, this.cardCenterLocal.z)
          .applyMatrix4(this.model.matrixWorld)
          .project(this.camera);
        const cassPx = Math.abs(this.deckProjTop.y - this.deckProjBot.y) * 0.5 * vh;

        (window as unknown as { __deckState?: unknown }).__deckState = {
          loaded: true,
          presence: +deckPresence.toFixed(3),
          doorDeg: +THREE.MathUtils.radToDeg(this.deckDoorCurrentRad).toFixed(1),
          slide: +this.deckTapeSlide.toFixed(3),
          dockBlend: +dockPoseBlend.toFixed(3),
          fitScale: +detailFitScale.toFixed(4),
          renderedSpan: +this.renderedSpan.toFixed(3),
          cassPx: +cassPx.toFixed(1),
          enterClock: this.deckEnterActive ? +this.deckEnterClock.toFixed(3) : null,
          exitClock: this.deckExitActive ? +this.deckExitClock.toFixed(3) : null,
          fade: +this.deckCassetteFade.toFixed(3),
          manualOpen: this.deckManualOpen,
          swapMode: this.detailSwap?.mode ?? null,
          swapPhase: this.detailSwap?.phase ?? null,
          hovered: this.deckHoverControl,
          volume: +this.deckVolume.toFixed(2),
          controls: deckPresence >= 0.85
            ? deckRig.projectControls(this.camera, this.renderer.domElement.getBoundingClientRect())
            : {},
        };
      } else if (this.heroRig && this.heroCardSize) {
        const heroBaseScale = Math.min(this.heroCardSize.x / REAL_W, this.heroCardSize.y / REAL_H);
        this.heroRig.group.scale.setScalar(heroBaseScale * detailFitScale);
      }
    }
    // Music can depend on projected X; invalidate after the camera advances.
    if (activePlay && !this.reduced) fieldCache.clear();
    // Build and compact the instance set only after the actual damped camera
    // is final for this frame. Picking uses the same packed index-to-cell map.
    const fixed = (Boolean(cinematic) || !this.looping) && !responsiveOpening;
    // 视锥剔除边界固定在亮色最大雾距包络，避免切主题期间 fog.far 逐帧伸缩反复增删 40-80 盘远端磁带与重传贴纸缓冲
    const visibilityFar = renderedDistance + THREE.MathUtils.lerp(25, 12, detail) + 48 * zoomT;
    this.cells = fixed ? Array.from({ length: 160 }, (_, i) => poolCell(i))
      : this.visibility.update(this.camera, visibilityFar, trackX, entryZ + this.rail.value, this.extraCoverage);
    // 安全帧率保护：正常 16:9 / 21:9 屏幕即使在 1.75× 满屏也仅需 ~350–520 盘磁带，
    // 640 兜底绝不截断四角边缘；仅极端多联屏时按真实世界坐标距实时视野中心排序，拖动永不缺角
    const MAX_DRAWN_ARCHIVE_CELLS = 640;
    if (!fixed && this.cells.length > MAX_DRAWN_ARCHIVE_CELLS) {
      const aimX = this.cameraAim.x;
      const aimZ = this.cameraAim.z;
      const railZ = entryZ + this.rail.value;
      this.cells = [...this.cells].sort((a, b) => {
        const ax = (a.lane - 2) * COLUMN_SPACING - trackX - aimX;
        const az = (a.row - 15.5) * ROW_SPACING + railZ - aimZ;
        const bx = (b.lane - 2) * COLUMN_SPACING - trackX - aimX;
        const bz = (b.row - 15.5) * ROW_SPACING + railZ - aimZ;
        return ax * ax + az * az - (bx * bx + bz * bz);
      });
    }
    const hidden = new Set(this.outgoing.map(o => cellKey(o.cell)));
    hidden.add(cellKey(this.selectedCell));
    this.drawnCells = [];
    this.relayPoints.clear();
    this.drawCoverage.update(this.camera);
    this.shadowCoverage?.begin();
    this.matrixUpdates ??= new InstanceUpdates(this.instances[0].instanceMatrix);
    if (this.themeAttribute) this.themeUpdates ??= new InstanceUpdates(this.themeAttribute);
    for (const cell of this.cells) {
      const { row, lane } = cell;
      if (hidden.has(cellKey(cell))) continue;
      const x = (lane - 2) * COLUMN_SPACING - trackX;
      const y = -4.6 + field(row, lane) + Math.max(hoverLift(cell), leavingLift(cell)) - this.presentationDrop(cell);
      const z = (row - 15.5) * ROW_SPACING + entryZ + this.rail.value;
      if (!fixed && !this.visibility.intersects(x, y, z)) continue;

      const slope = field(row + .5, lane) - field(row - .5, lane);
      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(slope * .024 * (1 - detail), 0, 0);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      if (play.enabled) this.relayPoints.set(cellKey(cell), { cell: { ...cell }, point: new THREE.Vector3(0, 3.5, 0).applyMatrix4(this.dummy.matrix) });
      this.shadowCoverage?.add(this.dummy.matrix);
      if (!this.drawCoverage.contains(x, y, z)) continue;
      if (this.drawnCells.length >= MAX_DRAWN_ARCHIVE_CELLS) break;
      const i = this.drawnCells.length;
      this.ensureInstanceCapacity(i + 1);
      this.drawnCells.push(cell);
      this.updateLabelTile(i, cell);
      this.themeUpdates?.scalar(i, this.theme.sample(cell, time));
      this.matrixUpdates!.set(i * 16, this.dummy.matrix.elements);
    }
    const visibleMatricesChanged = this.matrixUpdates!.commit();
    const shadowMatricesChanged = this.shadowCoverage?.commit() ?? false;
    const matricesChanged = visibleMatricesChanged || shadowMatricesChanged;
    for (const inst of this.instances) {
      inst.count = this.drawnCells.length;
    }
    if (this.aoProxy) {
      this.aoProxy.count = this.drawnCells.length;
    }
    // 不再每帧重算包围球：实例网格本来就关掉了视锥剔除，
    // 点击拾取时 InstancedMesh.raycast 会自己惰性计算一次。
    this.themeUpdates?.commit();
    if (this.labelTilesDirty && this.labelTiles) {
      this.labelTiles.needsUpdate = true;
      this.labelTilesDirty = false;
    }
    flushArrayAtlas();
    let neighborTop = -Infinity;
    const lane = selectedLane,
      row = selectedRow;
    for (let r = row - 5; r <= row + 5; r++) {
      if (r !== row)
        neighborTop = Math.max(neighborTop, -4.6 + field(r, lane) + 3.76);
    }
    for (const o of this.outgoing) {
      if (o.cell.lane === lane && Math.abs(o.cell.row - row) <= 5) {
        neighborTop = Math.max(neighborTop, o.group.position.y + 3.76);
      }
    }
    this.clearance = this.model.position.y - neighborTop;
    this.canInspect =
      !cinematic &&
      Boolean(this.targetDetail) &&
      detail > 0.9 &&
      this.pulseGain < 0.01 &&
      this.clearance > 0.3;
    this.container.dataset.inspection =
      this.returnY !== null
        ? "aligning"
        : this.canInspect
          ? "ready"
          : this.targetDetail
            ? "lifting"
            : "preview";
    this.scene.updateMatrixWorld();
    // 摄像机连续自动对焦（AF-C）：
    // - 矩阵视角：对屏幕视觉正中心测距（无命中时回退到 cameraAim），确保视中心磁带永远锐利、前后排自然散景；
    // - 特写视角：平滑拉焦并精准锁死在特写磁带真实几何中心，保证整盘磁带高清锐利、背景柔化。
    const heroCenterWorld = this.cardCenterLocal.clone().applyMatrix4(this.model.matrixWorld);
    const heroDist = Math.max(1, -heroCenterWorld.applyMatrix4(this.camera.matrixWorldInverse).z);
    let matrixDist = Math.max(
      1,
      -this.cameraAim.clone().applyMatrix4(this.camera.matrixWorldInverse).z,
    );
    // 纯主题海浪起伏期间（未拖拽/切歌/拉特写）：冻结静态焦点（免去每帧 400+ 实例射线检测与景深呼吸抽搐）并跳过 2048x2048 阴影重建
    const pureThemeTideOnly =
      this.theme.isAnimating(time) &&
      !cinematic &&
      !this.archiveDrag.active &&
      !this.archiveMomentum &&
      !this.detailSwap &&
      !this.deckEnterActive &&
      !this.deckExitActive &&
      Math.abs(this.renderedSpan - this.lastTargetSpan) < 0.002 &&
      Math.abs(this.detail - this.targetDetail) < 0.002 &&
      Math.abs(this.reveal - this.targetReveal) < 0.002 &&
      this.outgoing.length === 0;
    if (detail < 0.85 && this.instances[0]) {
      const needRay =
        !(pureThemeTideOnly && this.cachedMatrixFocusDist > 0) &&
        (matricesChanged ||
          this.cachedMatrixFocusDist <= 0 ||
          Math.abs(detail - this.lastFocusDetail) > 0.0005 ||
          this.lastFocusCamPos.distanceToSquared(this.camera.position) > 1e-6);
      if (needRay) {
        this.lastFocusDetail = detail;
        this.lastFocusCamPos.copy(this.camera.position);
        if (this.pickProxy) {
          this.pickProxy.instanceMatrix = this.instances[0].instanceMatrix;
          this.pickProxy.count = this.instances[0].count;
        }
        if (this.modelPickProxy) {
          this.modelPickProxy.matrixWorld.copy(this.model.matrixWorld);
        }
        this.focusRaycaster.setFromCamera(this.focusCenterNdc, this.camera);
        // 仅对 12 面实心盒代理测距（recursive: false），彻底免除每帧 4 万面 CPU 遍历
        const targets: THREE.Object3D[] = [this.pickProxy ?? this.instances[0]];
        if (this.modelPickProxy) targets.push(this.modelPickProxy);
        const centerHit = this.focusRaycaster.intersectObjects(targets, false)[0];
        if (centerHit) {
          const hitCam = centerHit.point.clone().applyMatrix4(this.camera.matrixWorldInverse);
          if (-hitCam.z > 1) this.cachedMatrixFocusDist = -hitCam.z;
          else this.cachedMatrixFocusDist = matrixDist;
        } else {
          this.cachedMatrixFocusDist = matrixDist;
        }
      }
      if (this.cachedMatrixFocusDist > 1) matrixDist = this.cachedMatrixFocusDist;
    }
    const focusBlend = THREE.MathUtils.smoothstep(detail, 0.12, 0.86);
    const targetFocusDist = THREE.MathUtils.lerp(matrixDist, heroDist, focusBlend);
    if (this.smoothFocusDist <= 0 || Math.abs(targetFocusDist - this.smoothFocusDist) < 0.005) {
      this.smoothFocusDist = targetFocusDist;
    } else {
      this.smoothFocusDist = THREE.MathUtils.lerp(
        this.smoothFocusDist,
        targetFocusDist,
        1 - Math.exp(-10 * dt),
      );
    }
    const bokehUniforms = this.bokeh.uniforms as Record<
      string,
      { value: number }
    >;
    // 特写模式（Aureel Slab-01 实体随身听）彻底屏蔽景深散景糊化与 0.67x SSAO 颗粒，
    // 并自动启用 SMAA 边缘抗锯齿，保证光学亚克力窗、棉纸贴纸文字与 0.8mm 按键缝 100% 像素级锐利；
    // 矩阵模式（detail === 0）100% 维持原有景深与 AO，绝不改动矩阵本体观感！
    const detailSharp = THREE.MathUtils.smoothstep(detail, 0.25, 0.82);
    const matrixAperture = (0.00024 * this.quality.depthOfField) / 100;
    const effectiveAperture = cinematic
      ? (THREE.MathUtils.lerp(0.00024, 0.00054, detail) * this.quality.depthOfField) / 100
      : matrixAperture * (1 - detailSharp);
    const detailBlocksDofAo = !cinematic && detailSharp >= 0.85;
    bokehUniforms.focus.value = this.smoothFocusDist;
    bokehUniforms.aperture.value = effectiveAperture;
    this.bokeh.enabled = !detailBlocksDofAo && this.quality.depthOfField > 0 && effectiveAperture > 0.00001;
    this.ao.enabled = !detailBlocksDofAo && this.quality.aoSamples > 0;
    this.smaa.enabled = this.quality.antialias === "smaa" || (!cinematic && detail > 0.35);
    this.renderer.info.reset();
    // Keep all simulation and picking current. Reuse the composited canvas only
    // when its actual inputs are identical, including late textures and materials.
    const state = this.renderState;
    // A changed instance buffer already proves the image changed. Avoid a
    // material/matrix snapshot on those busy frames; capture when it settles.
    if (
      matricesChanged ||
      cinematic ||
      Boolean(this.detailSwap) ||
      this.deckEnterActive ||
      this.deckExitActive ||
      Math.abs(this.renderedSpan - this.lastTargetSpan) >= 0.002 ||
      this.theme.isAnimating(time) ||
      (detail > 0.25 && Boolean(this.deckRig?.isSpectrumActive()))
    ) {
      state.invalidate();
    } else {
      state.begin();
      state.floats(...this.camera.projectionMatrix.elements, ...this.camera.matrixWorldInverse.elements,
        ...this.camera.position.toArray(),
        fog.near, fog.far, this.themeAmount, this.subduedIndex.value,
        bokehUniforms.focus.value, bokehUniforms.aperture.value,
        Number(this.bokeh.enabled), Number(this.ao.enabled), Number(this.smaa.enabled));
      this.scene.traverse(object => {
        state.add(object.id, Number(object.visible));
        if (!(object instanceof THREE.Mesh)) return;
        object.modelViewMatrix.multiplyMatrices(this.camera.matrixWorldInverse, object.matrixWorld);
        object.normalMatrix.getNormalMatrix(object.modelViewMatrix);
        state.floats(...object.modelViewMatrix.elements, ...object.normalMatrix.elements, ...object.matrixWorld.elements);
        const rawMat = Array.isArray(object.material) ? object.material[0] : object.material;
        const mat = rawMat as Partial<THREE.MeshPhysicalMaterial> | undefined;
        // Three increments material.version for its own double-sided transmission
        // passes. Track application-controlled inputs, not that render-side counter.
        state.add(object.geometry.id, mat?.uuid ?? "", mat?.map?.uuid, mat?.map?.version ?? 0);
        state.floats(
          mat?.opacity ?? 1, mat?.roughness ?? 0, mat?.metalness ?? 0, mat?.transmission ?? 0, mat?.thickness ?? 0,
          mat?.attenuationDistance ?? 0, mat?.clearcoat ?? 0, mat?.clearcoatRoughness ?? 0,
          mat?.emissiveIntensity ?? 0,
          mat?.color?.r ?? 0, mat?.color?.g ?? 0, mat?.color?.b ?? 0,
          mat?.attenuationColor?.r ?? 0, mat?.attenuationColor?.g ?? 0, mat?.attenuationColor?.b ?? 0);
        for (const name of ['appearance', 'glassClarity', 'themeAmount', 'subduedIndex'])
          state.floats(object.userData[name]?.value ?? 0);
        if (object instanceof THREE.InstancedMesh)
          state.add(object.count, object.instanceMatrix.version, this.themeAttribute?.version ?? 0);
      });
      if (!state.end()) { this.reusedFrames++; return; }
    }
    this.renderedFrames++;
    const settledDetailShellOnly = detail > 0.96 && this.quietIdle;
    const activeDragMotion = this.archiveDrag.active || Boolean(this.archiveMomentum);
    if (pureThemeTideOnly || settledDetailShellOnly) {
      if (pureThemeTideOnly) this.wasPureThemeTide = true;
      this.renderer.shadowMap.needsUpdate = this.light.shadow.needsUpdate;
    } else if (this.quietIdle && idle) {
      // 纯微幅呼吸起伏期（仅 ~2mm 垂直摆动，柔边阴影位移 < 0.2px 肉眼不可见）：彻底冻结 2048 阴影贴图重绘，空闲阴影 GPU 消耗归零
      if (this.wasDragThrottled) {
        this.wasDragThrottled = false;
        this.renderer.shadowMap.needsUpdate = true;
      } else {
        this.renderer.shadowMap.needsUpdate = this.light.shadow.needsUpdate;
      }
    } else if (activeDragMotion) {
      // 快速拖动与惯性滑行期：柔边 2048 阴影每 3 帧更新一次，松手刹停瞬间立即补一帧锐利阴影，高速甩动零飙高、零残影
      const allowDragShadow = this.dragShadowSkip === 0;
      this.dragShadowSkip = (this.dragShadowSkip + 1) % 3;
      this.wasDragThrottled = !allowDragShadow;
      this.renderer.shadowMap.needsUpdate = allowDragShadow || this.light.shadow.needsUpdate;
    } else {
      this.dragShadowSkip = 0;
      const forcePostDragSnap = this.wasDragThrottled;
      this.wasDragThrottled = false;
      const shadow = this.shadowState;
      shadow.begin();
      shadow.add(this.light.shadow.mapSize.x, Number(this.renderer.shadowMap.enabled));
      shadow.floats(...this.light.matrixWorld.elements, ...this.light.target.matrixWorld.elements);
      this.scene.traverseVisible(object => {
        if (!(object instanceof THREE.Mesh) || !object.castShadow) return;
        shadow.add(object.id, object.geometry.id);
        shadow.floats(...object.matrixWorld.elements);
        if (object instanceof THREE.InstancedMesh) shadow.add(object.count, object.instanceMatrix.version);
      });
      const shadowChanged = shadow.end();
      // 浪涌刚自然归平那一帧磁带已精确回到原位，仅 instanceMatrix.version 自增过：静默吸收基线，彻底消灭停帧 2048x2048 阴影卡顿
      const settledCleanlyFromTide =
        this.wasPureThemeTide &&
        !cinematic &&
        !this.archiveDrag.active &&
        !this.archiveMomentum &&
        !this.detailSwap &&
        Math.abs(this.detail - this.targetDetail) < 0.002 &&
        Math.abs(this.reveal - this.targetReveal) < 0.002 &&
        Math.abs(this.columnCamera.velocity) < 0.01 &&
        Math.abs(this.rail.velocity) < 0.01 &&
        Math.abs(this.lift.velocity) < 0.01 &&
        this.outgoing.length === 0;
      this.wasPureThemeTide = false;
      this.renderer.shadowMap.needsUpdate =
        forcePostDragSnap || (shadowChanged && !settledCleanlyFromTide) || this.light.shadow.needsUpdate;
    }
    if (this.superPerformance) this.renderer.render(this.scene, this.camera);
    else {
      // 固定 RenderPass/AO 使用 MSAA+Depth 的 renderTarget1，Bokeh 写入非 MSAA 的 renderTarget2
      this.composer.readBuffer = this.composer.renderTarget1;
      this.composer.writeBuffer = this.composer.renderTarget2;
      this.composer.render();
    }
  }
  projectCard(x: number, y: number) {
    this.model.updateMatrixWorld(true);
    const p = this.model
      .localToWorld(new THREE.Vector3(x, y, 0.255))
      .project(this.camera);
    return [(p.x + 1) * this.container.clientWidth / 2, (1 - p.y) * this.container.clientHeight / 2];
  }
  get decryptionFrame() { return this.decryption.frame; }
  finishDecryption() { this.decryption.finish(); }
  get detailVisibility() {
    return ease((this.detail - 0.25) / 0.55);
  }
  getStats() {
    this.model.updateMatrixWorld(true);
    const project = (x: number, y: number, z: number) => {
      const p = this.model
        .localToWorld(new THREE.Vector3(x, y, z))
        .project(this.camera);
      return [Math.round((p.x + 1) * this.container.clientWidth / 2), Math.round((1 - p.y) * this.container.clientHeight / 2)];
    };
    return {
      decryption: { ...this.decryption.frame, clarity: this.decryption.clarity, modelClarity: this.modelClarity() },
      topLeft: project(-2.5, 3.7, 0),
      topRight: project(2.5, 3.7, 0),
      labelTopLeft: project(-1.855, 3.27, 0.255),
      labelBottomLeft: project(-1.855, 2.81, 0.255),
      modelPosition: this.model.position
        .toArray()
        .map((v) => Math.round(v * 10000) / 10000),
      cameraPosition: this.camera.position
        .toArray()
        .map((v) => Math.round(v * 10000) / 10000),
      fieldOfView: this.camera.fov,
      loaded: this.loaded,
      drawCalls: this.renderer.info.render.calls,
      renderedFrames: this.renderedFrames,
      reusedFrames: this.reusedFrames,
      superPerformance: this.superPerformance,
      presentation: this.presence,
      triangles: this.renderer.info.render.triangles,
      archiveCount: this.drawnCells.length,
      archiveCandidates: this.cells.length,
      archiveCulled: this.cells.length - this.drawnCells.length,
      archiveCapacity: this.instanceCapacity,
      archiveCoverage: this.extraCoverage ? "extra" : "standard",
      returningFiles: this.outgoing.length,
      selectionPhase: this.pendingPulse
        ? "lifting"
        : this.pulses.length
          ? "wave"
          : "settled",
      pendingPulse: this.pendingPulse ? { ...this.pendingPulse } : null,
      pulses: this.pulses.map((pulse) => ({ ...pulse })),
      referenceTime: Math.round((this.scanTime + 5) * 100) / 100,
      selectedSlot: this.selectedSlot,
      selectedLane: Math.floor(this.selectedSlot / 32),
      selectedCell: { ...this.selectedCell },
      hoverCell: this.hoverCell ? { ...this.hoverCell } : null,
      hoverLifts: Object.fromEntries(this.hoverLifts),
      leavingLifts: Object.fromEntries(this.leavingLifts),
      dragTrack: this.dragTrack ? { ...this.dragTrack } : null,
      archiveMomentum: this.archiveMomentum ? {
        phase: this.archiveMomentum.motion.phase,
        value: this.archiveMomentum.motion.value,
        velocity: this.archiveMomentum.motion.velocity,
      } : null,
      holdingArchive: this.holdingArchive,
      quietIdle: this.quietIdle,
      archiveDragActive: this.archiveDrag.active,
      quietIdleBlockers: [
        this.theme.isAnimating(this.clock) ? "theme" : "",
        this.archiveDrag.active ? "drag" : "",
        this.archiveMomentum ? "momentum" : "",
        this.detailSwap ? "detailSwap" : "",
        Math.abs(this.detail - this.targetDetail) >= 0.002 ? "detail" : "",
        Math.abs(this.reveal - this.targetReveal) >= 0.002 ? "reveal" : "",
        Math.abs(this.columnCamera.velocity) >= 0.01 ? "colVel" : "",
        Math.abs(this.rail.velocity) >= 0.01 ? "railVel" : "",
        Math.abs(this.lift.velocity) >= 0.01 ? "liftVel" : "",
        this.outgoing.length > 0 ? "outgoing" : "",
        this.pulses.length > 0 ? "pulses" : "",
        this.clock - this.lastInteraction <= 1.8 ? `recent(${(this.clock - this.lastInteraction).toFixed(2)}s)` : "",
      ].filter(Boolean),
      dragProjection: this.dragProjection(),
      dragMapping: this.archiveDrag.active ? "free" : null,
      coordinateOrigin: { ...this.coordinateOrigin },
      poolBounds: {
        minLane: Math.min(...this.cells.map((c) => c.lane)),
        maxLane: Math.max(...this.cells.map((c) => c.lane)),
        minRow: Math.min(...this.cells.map((c) => c.row)),
        maxRow: Math.max(...this.cells.map((c) => c.row)),
      },
      laneFocus: this.laneFocus.value,
      columnCamera: this.columnCamera.value,
      rotation: this.rotation,
      clearance: this.clearance,
      canInspect: this.canInspect,
      returnPhase: this.returnY !== null ? "aligning" : "lowering",
      extraction: Math.round(this.lift.value * 1000) / 1000,
      appearance: Math.round(ease(this.lift.value / 0.4) * 1000) / 1000,
      cameraDetail: Math.round(this.detail * 1000) / 1000,
      idleGain: this.idleGain,
      flatten: this.flatMix,
      spectrumActivity: this.playfield.bands.activity,
      selectedIndexDim: this.model.children.find(child => child.userData.surface === "Index_Inlay")?.userData.subduedIndex?.value,
      returningIndexDims: this.outgoing.map(o => ({ cell: o.cell, dim: o.group.children.find(child => child.userData.surface === "Index_Inlay")?.userData.subduedIndex?.value })),
      cameraDistance: this.camera.position.distanceTo(this.cameraAim),
      cameraNear: this.camera.near,
      cameraFar: this.camera.far,
      fogNear: (this.scene.fog as THREE.Fog).near,
      fogFar: (this.scene.fog as THREE.Fog).far,
      returningAppearance: this.outgoing.map((o) => ({
        slot: o.slot,
        clarity: o.group.children.find(child => child.userData.surface === "Frosted_Polymer")?.userData.glassClarity?.value,
        cell: { ...o.cell },
        lift: o.lift.value,
        quality: ease(o.lift.value / 0.4),
        rotation: o.group.rotation.y,
        worldY: o.group.position.y,
        phase: o.returnY !== null ? "aligning" : "lowering",
      })),
      rail: Math.round(this.rail.value * 1000) / 1000,
    };
  }
}

/* ============================================================
 * 磁带的材质与印刷贴纸（形状与配色沿用 tape3d）
 * 阵列的实例化 / 循环 / 抽取 / 解密机制来自本项目（MIT）。
 * ============================================================ */

let cassetteStickerCanvas: HTMLCanvasElement | undefined;
let cassetteStickerTexture: THREE.CanvasTexture | undefined;
/** Dedicated Cycles archival cotton-paper label texture strictly for Hero close-up inside Slab-01 */
let heroCyclesStickerCanvas: HTMLCanvasElement | undefined;
let heroCyclesStickerTexture: THREE.CanvasTexture | undefined;
/** 当前封面（null = 纸面占位）；切歌时替换 */
let stickerCover: HTMLImageElement | null = null;
let stickerCoverUrl: string | null = null;
let stickerTitle = "";
let stickerArtist = "";
/** 加载竞态：只让最后一次请求落地 */
let stickerToken = 0;

/** 按像素宽度截断（贴纸标题只有一行） */
function stickerEllipsis(c: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (!text) return "";
  if (c.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && c.measureText(out + "…").width > maxWidth) out = out.slice(0, -1);
  return out + "…";
}

/** 重画整张贴纸：阵列抬升态与 Slab-01 特写精模统一使用同一张专辑封面棉纸贴纸（所拿即所放，彻底根治半空黑变白） */
function paintCassetteSticker(): void {
  const cover = stickerCover && stickerCover.naturalWidth > 0 ? stickerCover : null;
  if (cassetteStickerCanvas) {
    const c = cassetteStickerCanvas.getContext("2d")!;
    drawRealCassetteSticker(c, cassetteStickerCanvas.width, cassetteStickerCanvas.height, cover, stickerTitle, stickerArtist, false);
    if (cassetteStickerTexture) cassetteStickerTexture.needsUpdate = true;
  }
  if (heroCyclesStickerCanvas) {
    const hc = heroCyclesStickerCanvas.getContext("2d")!;
    drawRealCassetteSticker(hc, heroCyclesStickerCanvas.width, heroCyclesStickerCanvas.height, cover, stickerTitle, stickerArtist, false);
    if (heroCyclesStickerTexture) heroCyclesStickerTexture.needsUpdate = true;
  }
}

/** 专属特写 1200×526 高清专辑封面棉纸贴纸纹理（与矩阵/抬升态完全同源，搭配 Cycles 扫描纸纹法线与粗糙度） */
function heroCyclesSticker(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  if (!heroCyclesStickerCanvas) {
    heroCyclesStickerCanvas = document.createElement("canvas");
    heroCyclesStickerCanvas.width = 1200;
    heroCyclesStickerCanvas.height = 526;
  }
  if (!heroCyclesStickerTexture) {
    heroCyclesStickerTexture = new THREE.CanvasTexture(heroCyclesStickerCanvas);
    heroCyclesStickerTexture.colorSpace = THREE.SRGBColorSpace;
    heroCyclesStickerTexture.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
    const cover = stickerCover && stickerCover.naturalWidth > 0 ? stickerCover : null;
    drawRealCassetteSticker(
      heroCyclesStickerCanvas.getContext("2d")!,
      heroCyclesStickerCanvas.width,
      heroCyclesStickerCanvas.height,
      cover,
      stickerTitle,
      stickerArtist,
      false,
    );
    heroCyclesStickerTexture.needsUpdate = true;
  }
  return heroCyclesStickerTexture;
}

/** 贴纸纹理：阵列、选中卡、特写 GLB 共用同一张，切歌只重画一次（1024×448 高清匹配 87.6×38.4 mm，显存直降 56%） */
function cassetteSticker(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  if (!cassetteStickerCanvas) {
    cassetteStickerCanvas = document.createElement("canvas");
    cassetteStickerCanvas.width = 1024;
    cassetteStickerCanvas.height = 448;
  }
  if (!cassetteStickerTexture) {
    cassetteStickerTexture = new THREE.CanvasTexture(cassetteStickerCanvas);
    cassetteStickerTexture.colorSpace = THREE.SRGBColorSpace;
    cassetteStickerTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    paintCassetteSticker();
  }
  return cassetteStickerTexture;
}

/** 贴纸画布快照：给离场卡片定格"它自己那首歌"，不再跟着活画布变。
 *  离场卡片在阵列里很小，半分辨率就够，省一半显存上传。 */
function snapshotStickerTexture(): THREE.CanvasTexture | null {
  const source = cassetteStickerCanvas;
  if (!source) return null;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(source.width * 0.5);
  canvas.height = Math.round(source.height * 0.5);
  canvas.getContext("2d")!.drawImage(source, 0, 0, canvas.width, canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** 上一次画到贴纸上的内容：同一首歌重复 setCover 时不再重画+重传 */
let stickerSignature = "\u0000";

/** 规范化封面 URL 作为跨清晰度缓存键（忽略 http/https 与 ?param=尺寸 参数） */
function canonicalCoverKey(url: string | null | undefined): string {
  if (!url) return "";
  return url
    .replace(/^https?:\/\//i, "")
    .replace(/([?&])param=\d+y\d+&?/i, "$1")
    .replace(/[?&]$/, "");
}

/** 高清封面缓存（按规范键缓存，切回已看过的歌曲 0ms 瞬切无重绘闪烁） */
const highResCoverCache = new Map<string, HTMLImageElement>();
/** 阵列图集已解码封面索引（按规范键缓存，点击任意阵列磁带同步零帧闪衔接） */
const arrayCoverByKey = new Map<string, HTMLImageElement>();

/** 选中新槽位当帧同步预填目标磁带封面：优先高清缓存，其次复用阵列中已解码的同曲封面 */
function primeStickerFromArrayTile(record: number | undefined): void {
  if (record === undefined) return;
  const tile = arrayTiles[record];
  if (!tile) return;
  const key = canonicalCoverKey(tile.url);
  const ready =
    (key ? highResCoverCache.get(key) : undefined) ??
    (tile.image && tile.image.naturalWidth > 0 ? tile.image : undefined) ??
    (key ? arrayCoverByKey.get(key) : undefined);
  stickerTitle = tile.title;
  stickerArtist = tile.artist;
  if (ready && ready.naturalWidth > 0) {
    stickerCover = ready;
    stickerCoverUrl = tile.url;
  }
  // 留空 signature，允许随后 main.ts 传入高清原图时平滑升清（但不会清空已画好的封面）
  stickerSignature = "\u0000";
  paintCassetteSticker();
}

/** 切歌：换封面；优先同步命中高清/阵列缓存，后台无缝升清，杜绝旧图/占位闪动 */
function applyStickerCover(url: string | null, title: string, artist: string): void {
  const signature = `${url ?? ""}\u0001${title}\u0001${artist}`;
  if (signature === stickerSignature) return;
  stickerSignature = signature;
  stickerTitle = title;
  stickerArtist = artist;
  const token = ++stickerToken;
  if (!url) {
    stickerCover = null;
    stickerCoverUrl = null;
    paintCassetteSticker();
    (window as unknown as { __coverState?: unknown }).__coverState = {
      url: null,
      title,
      loaded: false,
      canvas: cassetteStickerCanvas,
    };
    return;
  }

  const key = canonicalCoverKey(url);
  const cachedHi = highResCoverCache.get(key);
  if (cachedHi && cachedHi.naturalWidth > 0) {
    // LRU 续热，保证近期听过的歌曲始终留存
    highResCoverCache.delete(key);
    highResCoverCache.set(key, cachedHi);
    stickerCover = cachedHi;
    stickerCoverUrl = url;
    paintCassetteSticker();
    (window as unknown as { __coverState?: unknown }).__coverState = {
      url,
      title,
      loaded: true,
      canvas: cassetteStickerCanvas,
    };
    return;
  }

  // 若阵列中已解码同曲缩略图，先同步画上同曲封面占位（绝不退回空白底色，也绝不残留上一首歌封面）
  const cachedThumb = arrayCoverByKey.get(key);
  if (cachedThumb && cachedThumb.naturalWidth > 0) {
    stickerCover = cachedThumb;
    stickerCoverUrl = url;
    paintCassetteSticker();
  } else if (canonicalCoverKey(stickerCoverUrl) !== key) {
    stickerCoverUrl = url;
    stickerCover = null;
    paintCassetteSticker();
  }

  const image = new Image();
  image.crossOrigin = "anonymous";
  image.decoding = "async";
  image.onload = () => {
    if (image.naturalWidth > 0 && key) {
      highResCoverCache.delete(key);
      highResCoverCache.set(key, image);
      if (highResCoverCache.size > 16) {
        const oldest = highResCoverCache.keys().next().value;
        if (oldest) highResCoverCache.delete(oldest);
      }
    }
    if (token !== stickerToken) return;
    stickerCover = image;
    stickerCoverUrl = url;
    paintCassetteSticker();
    (window as unknown as { __coverState?: unknown }).__coverState = {
      url,
      title,
      loaded: true,
      canvas: cassetteStickerCanvas,
    };
  };
  image.onerror = () => {
    if (token !== stickerToken) return;
    // 若已有同曲缩略图在显示则保留，不要闪成空白
    if (!cachedThumb) {
      stickerCover = null;
      paintCassetteSticker();
    }
    (window as unknown as { __coverState?: unknown }).__coverState = {
      url,
      title,
      loaded: Boolean(cachedThumb),
      error: true,
      canvas: cassetteStickerCanvas,
    };
  };
  image.src = url;
}

/* ---- 阵列贴纸图集：40 盘磁带各取自己那首歌的封面（384×168 仍有 2.8× 超采样，显存与上传带宽直降 44%） ---- */
const ATLAS_COLS = 8;
const ATLAS_ROWS = 5; // 8 × 5 = 40，正好一排一首
const ATLAS_TILE_W = 384;
const ATLAS_TILE_H = 168;
const ARRAY_COVER_PARALLEL = 16;

let arrayAtlasCanvas: HTMLCanvasElement | undefined;
let arrayAtlasTexture: THREE.CanvasTexture | undefined;
let arrayAtlasDirty = false;
const arrayTiles: Array<{
  url: string | null;
  title: string;
  artist: string;
  image: HTMLImageElement | null;
  fromSnapshot?: boolean;
  token: number;
}> = [];
const arrayCoverQueue: number[] = [];
const arrayPendingPaints = new Set<number>();
let arrayCoverActive = 0;

/** 托盘零闪烁恢复紧凑快照（WebP ~180KB + ~35KB，0 显存占用，托盘冷页自动置换 +0 MB 工作集） */
let trayAtlasSnapshotBlob: Blob | null = null;
let trayAtlasSnapshotTiles: Array<{ url: string | null; title: string; artist: string; hadCover: boolean }> = [];
let trayStickerSnapshotBlob: Blob | null = null;
let trayStickerSnapshotMeta: { signature: string; title: string; artist: string; url: string | null } | null = null;

function canvasToWebpBlob(canvas: HTMLCanvasElement | undefined, quality: number): Promise<Blob | null> {
  if (!canvas || canvas.width <= 1 || canvas.height <= 1) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob && blob.size > 64 ? blob : null), "image/webp", quality);
    } catch {
      resolve(null);
    }
  });
}

async function captureTrayCoverSnapshots(): Promise<void> {
  const atlasTilesMeta = arrayTiles.map((t) => ({
    url: t?.url ?? null,
    title: t?.title ?? "",
    artist: t?.artist ?? "",
    hadCover: Boolean((t?.image && t.image.naturalWidth > 0) || t?.fromSnapshot || !t?.url),
  }));
  const stickerMeta =
    stickerSignature && stickerSignature !== "\u0000"
      ? { signature: stickerSignature, title: stickerTitle, artist: stickerArtist, url: stickerCoverUrl }
      : null;
  const [atlasBlob, stickerBlob] = await Promise.all([
    canvasToWebpBlob(arrayAtlasCanvas, 0.84),
    canvasToWebpBlob(cassetteStickerCanvas, 0.86),
  ]);
  if (atlasBlob) {
    trayAtlasSnapshotBlob = atlasBlob;
    trayAtlasSnapshotTiles = atlasTilesMeta;
  }
  if (stickerBlob) {
    trayStickerSnapshotBlob = stickerBlob;
    trayStickerSnapshotMeta = stickerMeta;
  }
}

async function decodeTrayCoverSnapshots(): Promise<{ atlasBitmap: ImageBitmap | null; stickerBitmap: ImageBitmap | null }> {
  const decode = async (blob: Blob | null): Promise<ImageBitmap | null> => {
    if (!blob || typeof createImageBitmap !== "function") return null;
    try {
      return await createImageBitmap(blob);
    } catch {
      return null;
    }
  };
  const [atlasBitmap, stickerBitmap] = await Promise.all([
    decode(trayAtlasSnapshotBlob),
    decode(trayStickerSnapshotBlob),
  ]);
  return { atlasBitmap, stickerBitmap };
}

function restoreCassetteStickerFromSnapshot(
  renderer: THREE.WebGLRenderer,
  bitmap: ImageBitmap | null,
): THREE.CanvasTexture {
  if (!bitmap) return cassetteSticker(renderer);
  if (!cassetteStickerCanvas) {
    cassetteStickerCanvas = document.createElement("canvas");
  }
  cassetteStickerCanvas.width = 1024;
  cassetteStickerCanvas.height = 448;
  const ctx = cassetteStickerCanvas.getContext("2d")!;
  ctx.clearRect(0, 0, 1024, 448);
  ctx.drawImage(bitmap, 0, 0, 1024, 448);
  try { bitmap.close(); } catch { /* ignore */ }
  if (!cassetteStickerTexture) {
    cassetteStickerTexture = new THREE.CanvasTexture(cassetteStickerCanvas);
    cassetteStickerTexture.colorSpace = THREE.SRGBColorSpace;
    cassetteStickerTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  cassetteStickerTexture.needsUpdate = true;
  if (trayStickerSnapshotMeta) {
    stickerSignature = trayStickerSnapshotMeta.signature;
    stickerTitle = trayStickerSnapshotMeta.title;
    stickerArtist = trayStickerSnapshotMeta.artist;
    stickerCoverUrl = trayStickerSnapshotMeta.url;
  }
  return cassetteStickerTexture;
}

function restoreArrayAtlasFromSnapshot(
  renderer: THREE.WebGLRenderer,
  bitmap: ImageBitmap | null,
): THREE.CanvasTexture {
  if (!bitmap) return ensureArrayAtlas(renderer);
  if (!arrayAtlasCanvas) {
    arrayAtlasCanvas = document.createElement("canvas");
  }
  arrayAtlasCanvas.width = ATLAS_COLS * ATLAS_TILE_W;
  arrayAtlasCanvas.height = ATLAS_ROWS * ATLAS_TILE_H;
  const ctx = arrayAtlasCanvas.getContext("2d")!;
  ctx.clearRect(0, 0, arrayAtlasCanvas.width, arrayAtlasCanvas.height);
  ctx.drawImage(bitmap, 0, 0, arrayAtlasCanvas.width, arrayAtlasCanvas.height);
  try { bitmap.close(); } catch { /* ignore */ }
  if (!arrayAtlasTexture) {
    arrayAtlasTexture = new THREE.CanvasTexture(arrayAtlasCanvas);
    arrayAtlasTexture.colorSpace = THREE.SRGBColorSpace;
    arrayAtlasTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  arrayAtlasTexture.needsUpdate = true;
  arrayAtlasDirty = false;
  // 还原各槽位签名元数据：托盘期间列表未变时，唤醒后跳过 40 张冗余重下与重绘闪烁
  arrayTiles.length = 0;
  for (let i = 0; i < trayAtlasSnapshotTiles.length; i += 1) {
    const meta = trayAtlasSnapshotTiles[i];
    arrayTiles[i] = {
      url: meta.url,
      title: meta.title,
      artist: meta.artist,
      image: null,
      fromSnapshot: meta.hadCover,
      token: 1,
    };
  }
  return arrayAtlasTexture;
}

/** 单块图集贴图：与特写同款全幅专辑封面贴纸（精确对齐开窗位置） */
function paintArrayTile(index: number): void {
  const canvas = arrayAtlasCanvas;
  if (!canvas) return;
  const tile = arrayTiles[index];
  const c = canvas.getContext("2d")!;
  const x = (index % ATLAS_COLS) * ATLAS_TILE_W;
  const y = Math.floor(index / ATLAS_COLS) * ATLAS_TILE_H;
  c.save();
  c.beginPath();
  c.rect(x, y, ATLAS_TILE_W, ATLAS_TILE_H);
  c.clip();
  c.translate(x, y);
  const cover = tile?.image && tile.image.naturalWidth > 0 ? tile.image : null;
  drawRealCassetteSticker(c, ATLAS_TILE_W, ATLAS_TILE_H, cover, tile?.title ?? "", tile?.artist ?? "", true);
  c.restore();
  arrayAtlasDirty = true;
  const stats = (window as unknown as { __atlasStats?: { paints: number; uploads: number } }).__atlasStats;
  if (stats) stats.paints += 1;
}

function ensureArrayAtlas(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  if (!arrayAtlasCanvas) {
    arrayAtlasCanvas = document.createElement("canvas");
    arrayAtlasCanvas.width = ATLAS_COLS * ATLAS_TILE_W;
    arrayAtlasCanvas.height = ATLAS_ROWS * ATLAS_TILE_H;
    for (let i = 0; i < ATLAS_COLS * ATLAS_ROWS; i += 1) paintArrayTile(i);
  }
  if (!arrayAtlasTexture) {
    arrayAtlasTexture = new THREE.CanvasTexture(arrayAtlasCanvas);
    arrayAtlasTexture.colorSpace = THREE.SRGBColorSpace;
    arrayAtlasTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  return arrayAtlasTexture;
}

/** 图集上传节流：最多每 120ms 传一次，避免每张封面都整表重传 */
function flushArrayAtlas(): void {
  if (!arrayAtlasDirty || !arrayAtlasTexture) return;
  arrayAtlasTexture.needsUpdate = true;
  arrayAtlasDirty = false;
  const stats = (window as unknown as { __atlasStats?: { paints: number; uploads: number } }).__atlasStats;
  if (stats) stats.uploads += 1;
}

let atlasFlushTimer: number | undefined;
let lastAtlasFlushAt = 0;

/** 有格子画好后智能节流上传：首帧到达极速 16ms 上屏，连发期间 36ms 合并批次 */
function scheduleAtlasFlush(): void {
  if (atlasFlushTimer !== undefined) return;
  const elapsed = performance.now() - lastAtlasFlushAt;
  const delay = elapsed > 120 ? 16 : 36;
  atlasFlushTimer = window.setTimeout(() => {
    atlasFlushTimer = undefined;
    lastAtlasFlushAt = performance.now();
    flushArrayAtlas();
  }, delay);
}

/** 已解码的封面图缓存 + 进行中 Promise 去重：同一 URL 绝不重复下载，后台预载命中后可无缝接管 */
const arrayImageCache = new Map<string, HTMLImageElement>();
const arrayInflightPromises = new Map<string, Promise<HTMLImageElement | null>>();
const arrayPrewarmQueue: string[] = [];
let arrayPrewarmActive = 0;
let arrayPrewarmResumeTimer: number | undefined;

function rememberArrayImage(url: string, img: HTMLImageElement): void {
  if (img.naturalWidth <= 0) return;
  arrayImageCache.delete(url);
  arrayImageCache.set(url, img);
  const key = canonicalCoverKey(url);
  if (key) {
    arrayCoverByKey.delete(key);
    arrayCoverByKey.set(key, img);
  }
  // 收紧阵列封面解码池到 48 张（覆盖一整屏 40 盘 + 缓冲，大幅降低托盘/前景位图驻留内存）
  while (arrayImageCache.size > 48) {
    const oldest = arrayImageCache.keys().next().value;
    if (!oldest) break;
    const oldImg = arrayImageCache.get(oldest);
    arrayImageCache.delete(oldest);
    const oldKey = canonicalCoverKey(oldest);
    if (oldKey && arrayCoverByKey.get(oldKey) === oldImg) {
      arrayCoverByKey.delete(oldKey);
    }
  }
  while (arrayCoverByKey.size > 48) {
    const oldestKey = arrayCoverByKey.keys().next().value;
    if (!oldestKey) break;
    arrayCoverByKey.delete(oldestKey);
  }
}

/** 托盘深休眠时彻底释放封面位图缓存与大尺寸 2D 贴纸画布，恢复前景时自动按需重建 */
export function clearAllCoverCaches(): void {
  if (atlasFlushTimer !== undefined) {
    window.clearTimeout(atlasFlushTimer);
    atlasFlushTimer = undefined;
  }
  if (arrayPrewarmResumeTimer !== undefined) {
    window.clearTimeout(arrayPrewarmResumeTimer);
    arrayPrewarmResumeTimer = undefined;
  }
  arrayCoverQueue.length = 0;
  arrayPrewarmQueue.length = 0;
  arrayPendingPaints.clear();
  arrayInflightPromises.clear();
  arrayImageCache.clear();
  arrayCoverByKey.clear();
  highResCoverCache.clear();
  arrayTiles.length = 0;
  arrayAtlasDirty = false;
  stickerToken += 1;
  stickerSignature = "\u0000";
  stickerCover = null;
  stickerCoverUrl = null;
  if (cassetteStickerTexture) {
    cassetteStickerTexture.dispose();
    cassetteStickerTexture = undefined;
  }
  if (cassetteStickerCanvas) {
    cassetteStickerCanvas.width = 1;
    cassetteStickerCanvas.height = 1;
    cassetteStickerCanvas = undefined;
  }
  if (heroCyclesStickerTexture) {
    heroCyclesStickerTexture.dispose();
    heroCyclesStickerTexture = undefined;
  }
  if (heroCyclesStickerCanvas) {
    heroCyclesStickerCanvas.width = 1;
    heroCyclesStickerCanvas.height = 1;
    heroCyclesStickerCanvas = undefined;
  }
  if (arrayAtlasTexture) {
    arrayAtlasTexture.dispose();
    arrayAtlasTexture = undefined;
  }
  if (arrayAtlasCanvas) {
    arrayAtlasCanvas.width = 1;
    arrayAtlasCanvas.height = 1;
    arrayAtlasCanvas = undefined;
  }
  const win = window as unknown as Record<string, unknown>;
  delete win.__coverState;
  clearRealCassetteGltfCache();
}

function loadArrayCoverImage(url: string, highPriority = false): Promise<HTMLImageElement | null> {
  const cached = arrayImageCache.get(url);
  if (cached && cached.naturalWidth > 0) return Promise.resolve(cached);
  const key = canonicalCoverKey(url);
  if (key) {
    const byKey = arrayCoverByKey.get(key);
    if (byKey && byKey.naturalWidth > 0) {
      arrayImageCache.set(url, byKey);
      return Promise.resolve(byKey);
    }
  }
  const existing = arrayInflightPromises.get(url);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const attempt = (srcUrl: string, allowProxyFallback: boolean) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      if (highPriority) {
        (img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = "high";
      }
      img.onload = () => {
        arrayInflightPromises.delete(url);
        if (img.naturalWidth > 0) {
          rememberArrayImage(url, img);
          resolve(img);
        } else {
          resolve(null);
        }
      };
      img.onerror = () => {
        if (allowProxyFallback && /^https?:\/\//i.test(srcUrl)) {
          attempt(`/img-proxy?url=${encodeURIComponent(srcUrl)}`, false);
          return;
        }
        arrayInflightPromises.delete(url);
        resolve(null);
      };
      img.src = srcUrl;
    };
    attempt(url, true);
  });
  arrayInflightPromises.set(url, promise);
  return promise;
}

function schedulePrewarmResume(): void {
  if (arrayPrewarmResumeTimer !== undefined || !arrayPrewarmQueue.length) return;
  arrayPrewarmResumeTimer = window.setTimeout(() => {
    arrayPrewarmResumeTimer = undefined;
    pumpPrewarmCovers();
  }, 180);
}

function pumpPrewarmCovers(): void {
  // 当前可见矩阵仍有封面在拉取时，主动让出连接池给前台可见磁带，避免抢占带宽
  if (arrayCoverQueue.length > 0 || arrayCoverActive > 0) {
    schedulePrewarmResume();
    return;
  }
  while (arrayPrewarmActive < 6 && arrayPrewarmQueue.length) {
    const url = arrayPrewarmQueue.shift()!;
    if (arrayImageCache.has(url) || arrayInflightPromises.has(url)) continue;
    const key = canonicalCoverKey(url);
    if (key && arrayCoverByKey.has(key)) continue;
    arrayPrewarmActive += 1;
    void loadArrayCoverImage(url, false).finally(() => {
      arrayPrewarmActive -= 1;
      pumpPrewarmCovers();
    });
  }
}

/** 提前把其他音源/歌单的 220px 磁带封面预解码进矩阵图集内存缓存，切源瞬间 0ms 贴图 */
export function prewarmArrayCovers(urls: string[]): void {
  for (const url of urls) {
    if (!url || arrayImageCache.has(url) || arrayInflightPromises.has(url)) continue;
    const key = canonicalCoverKey(url);
    if (key && arrayCoverByKey.has(key)) continue;
    arrayPrewarmQueue.push(url);
  }
  // 控制预热队列上限，避免冷门旧列表淹没新列表
  if (arrayPrewarmQueue.length > 180) {
    arrayPrewarmQueue.splice(0, arrayPrewarmQueue.length - 180);
  }
  pumpPrewarmCovers();
}

// 调试用：图集绘制/上传状态（打包前清理）
(window as unknown as { __atlasDebug?: unknown }).__atlasDebug = () => ({
  dirty: arrayAtlasDirty,
  uploads: (window as unknown as { __atlasStats?: { uploads: number } }).__atlasStats?.uploads ?? 0,
  cached: arrayImageCache.size,
  snapshotAtlasBytes: trayAtlasSnapshotBlob?.size ?? 0,
  snapshotStickerBytes: trayStickerSnapshotBlob?.size ?? 0,
  fromSnapshotCount: arrayTiles.filter((t) => t?.fromSnapshot).length,
  tiles: arrayTiles.slice(0, 6).map((tile) => ({ url: tile?.url ? tile.url.slice(-46) : null, img: Boolean(tile?.image), snap: Boolean(tile?.fromSnapshot) })),
});

function pumpArrayCovers(): void {
  while (arrayCoverActive < ARRAY_COVER_PARALLEL && arrayCoverQueue.length) {
    const index = arrayCoverQueue.shift()!;
    const tile = arrayTiles[index];
    if (!tile || !tile.url) continue;
    const url = tile.url;
    const cached = arrayImageCache.get(url);
    if (cached && cached.naturalWidth > 0) {
      tile.image = cached;
      paintArrayTile(index);
      scheduleAtlasFlush();
      continue;
    }
    const token = tile.token;
    arrayCoverActive += 1;
    void loadArrayCoverImage(url, true).then((img) => {
      arrayCoverActive -= 1;
      if (arrayTiles[index]?.token === token) {
        arrayTiles[index].image = img;
        paintArrayTile(index);
        scheduleAtlasFlush();
      }
      if (arrayCoverQueue.length > 0) {
        pumpArrayCovers();
      } else if (arrayCoverActive === 0) {
        schedulePrewarmResume();
      }
    });
  }
}

/** 40 张卡各自的封面；切源时立刻丢弃旧音源排队、高优直拉当前可见槽位，命中缓存当帧同步上屏 */
function applyArrayCovers(list: Array<{ url: string | null; title: string; artist: string }>): void {
  // 切换音源时立即清空旧音源残留的待下载队列，防止旧贴图阻塞新音源
  arrayCoverQueue.length = 0;

  let instantPainted = 0;
  let anyPainted = 0;
  const total = ATLAS_COLS * ATLAS_ROWS;
  const pendingIndices: number[] = [];

  for (let i = 0; i < list.length && i < total; i += 1) {
    const next = list[i];
    const previous = arrayTiles[i];
    if (
      previous &&
      previous.url === next.url &&
      previous.title === next.title &&
      previous.artist === next.artist &&
      (previous.image || previous.fromSnapshot || !next.url)
    ) {
      continue;
    }
    const cachedImg = next.url
      ? (arrayImageCache.get(next.url) ?? (() => {
          const key = canonicalCoverKey(next.url);
          return key ? arrayCoverByKey.get(key) : undefined;
        })())
      : undefined;
    const hit = cachedImg && cachedImg.naturalWidth > 0 ? cachedImg : null;

    if (!previous) {
      arrayTiles[i] = { url: next.url, title: next.title, artist: next.artist, image: hit, fromSnapshot: false, token: 1 };
    } else {
      previous.token += 1;
      previous.url = next.url;
      previous.title = next.title;
      previous.artist = next.artist;
      previous.image = hit;
      previous.fromSnapshot = false;
    }
    paintArrayTile(i);
    anyPainted += 1;
    if (hit) {
      instantPainted += 1;
    } else if (next.url) {
      pendingIndices.push(i);
    }
  }

  // 优先拉取首屏视觉焦点（前 16 个核心槽位最先出图，其余紧随其后）
  if (pendingIndices.length > 0) {
    for (const idx of pendingIndices) arrayCoverQueue.push(idx);
  }

  if (instantPainted > 0 || anyPainted > 0) {
    // 命中预解码缓存或移除/清空尾部槽位直接同步上传 GPU，切换与删除瞬间 0ms 刷新！
    if (atlasFlushTimer !== undefined) {
      window.clearTimeout(atlasFlushTimer);
      atlasFlushTimer = undefined;
    }
    lastAtlasFlushAt = performance.now();
    flushArrayAtlas();
  }
  if (arrayCoverQueue.length > 0) pumpArrayCovers();
}

function applyCassetteMaterial(
  name: string,
  mat: THREE.MeshPhysicalMaterial,
  renderer: THREE.WebGLRenderer,
): void {
  mat.metalness = 0;
  mat.transmission = 0;
  mat.opacity = 1;
  mat.transparent = false;
  mat.depthWrite = true;
  mat.side = THREE.FrontSide;
  if (name === "Frosted_Polymer") {
    mat.color.set("#ece6db");
    mat.roughness = 0.34;
    mat.clearcoat = 0.8;
    mat.clearcoatRoughness = 0.16;
    mat.envMapIntensity = 0.85;
  }
  if (name === "Ivory_Edges") {
    mat.color.set("#f4efe6");
    mat.roughness = 0.32;
  }
  if (name === "Index_Inlay") {
    mat.color.set("#c96c3a");
    mat.metalness = 0.52;
    mat.roughness = 0.30;
  }
  if (name === "Optical_Edges") {
    // 带面是零厚度曲面，必须双面
    mat.side = THREE.DoubleSide;
  }
  if (name === "Optical_Diffuser") {
    mat.color.set("#221712");   // 磁带卷与内部结构：深氧化铁棕黑
    mat.roughness = 0.58;
  }
  if (name === "Optical_Edges") {
    mat.color.set("#2e241b");
    mat.roughness = 0.5;
  }
  if (name === "Titanium_Fasteners") {
    mat.color.set("#cdd2d9");
    mat.metalness = 0.92;
    mat.roughness = 0.22;
  }
  if (name === "Printed_Label") {
    mat.map = cassetteSticker(renderer);
    mat.color.set("#ffffff");
    mat.roughness = 0.88;
  }
}

function applyCassetteArrayMaterial(
  name: string,
  mat: THREE.MeshPhysicalMaterial,
  renderer: THREE.WebGLRenderer,
): void {
  applyCassetteMaterial(name, mat, renderer);
  if (name === "Frosted_Polymer") {
    mat.color.set("#f0eade");
    mat.roughness = 0.4;
  }
}