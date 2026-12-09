/**
 * 「胡桃档案 · 3D 磁带收纳盒陈列」电影级摄影棚引擎 v3
 * 100% 复用主矩阵（scene.ts）的同源画质管线：
 * - createArchiveLighting("refined") + themeEnvironment（暖白沙滩 ↔ 深海潮水无缝渐变）
 * - 2048×2048 PCFSoftShadowMap 柔和斜投影 + 无边际哑光摄影棚地面 + 远景线性柔雾
 * - EffectComposer + SharedDepthAO（SSAO 接触缝隙暗角）+ SharedDepthBokeh（电影浅景深）+ OutputPass
 * - FOV 18° 电影中长焦 3/4 微俯构图 + 真实喷砂阳极铝/直纹胡桃木 PBR 肌理
 * - 挂载于 #stage 内，天然共享 ScreenFinish 胶片颗粒/光学暗角与 .scene-atmosphere 大气层
 */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import "./discover-gallery.css";
import { createArchiveLighting } from "./archive-lighting";
import { themeEnvironment } from "./theme-material";
import { SharedDepthAO, SharedDepthBokeh } from "./shared-depth";
import {
  applyStudioCrateMaterials,
  createCratePbrBundle,
  type CratePbrBundle,
} from "./discover-crate-materials";
import {
  createCrateHoloRig,
  createVfdScreenController,
  type CrateDisplayData,
  type CrateHoloRig,
  type VfdScreenController,
} from "./discover-crate-fx";
import { getEnabledPlatforms, isPlatformModEnabled } from "./source-mods";
import {
  PLATFORM_META,
  PLATFORM_ORDER,
  fetchPlatformCollectionTracks,
  fetchPlatformRadarPlaylists,
  fetchPlatformRecommendPlaylists,
  fetchPlatformSimilarSongs,
  fetchPlatformToplists,
  platformOfTrackId,
  type DiscoverTrack,
  type MusicPlatform,
} from "./providers";
import { escapeHtml } from "./html";

export type DiscoverCategory = "toplist" | "playlist" | "radar" | "similar";

export interface DiscoverGalleryCallbacks {
  getPrimaryPlatform: () => MusicPlatform;
  getSeedTrack: () => { id: number; name: string; artist: string } | null;
  getTargetFps: () => number;
  getIsDarkTheme: () => boolean;
  isLowPower?: () => boolean;
  onToggleTheme?: () => void;
  getSpectrumBands: () => Float32Array | null;
  isAudioPlaying: () => boolean;
  onPlayTick: () => void;
  onNotify: (msg: string) => void;
  onPreviewTrack: (crateTitle: string, track: DiscoverTrack, platform: MusicPlatform) => void;
  onLoadTracks: (title: string, tracks: DiscoverTrack[], platform: MusicPlatform) => void;
  onOpen?: () => void;
  onClose?: () => void;
}

export interface DiscoverGalleryController {
  readonly isOpen: boolean;
  open(initialCategory?: DiscoverCategory): void;
  close(): void;
  toggle(): void;
  setTheme(dark: boolean): void;
}

interface SpineItem {
  mesh: THREE.Object3D;
  localX: number;
  baseZ: number;
  curOffset: number;
}

interface CrateInstance {
  index: number;
  data: CrateDisplayData;
  root: THREE.Group;
  model: THREE.Group;
  holoRig: CrateHoloRig;
  vfd: VfdScreenController;
  spines: SpineItem[];
  dustCover: THREE.Object3D | null;
  dustCoverBaseRotX: number;
  hitBox: THREE.Mesh;
  focusWeight: number;
  hoverAmount: number;
  baseY: number;
}

const CATEGORY_LIST: Array<{ id: DiscoverCategory; label: string; en: string }> = [
  { id: "toplist", label: "精选榜单", en: "CHARTS" },
  { id: "playlist", label: "推荐歌单", en: "CURATED" },
  { id: "radar", label: "私人雷达", en: "RADAR" },
  { id: "similar", label: "相似发现", en: "SIMILAR" },
];

interface LoadedTemplate {
  group: THREE.Group;
  bottomOffset: number;
}

let cachedTemplatePromise: Promise<LoadedTemplate> | null = null;

function loadCrateTemplate(): Promise<LoadedTemplate> {
  if (cachedTemplatePromise) return cachedTemplatePromise;
  const loader = new GLTFLoader();
  cachedTemplatePromise = loader.loadAsync("/assets/archive-crate.glb").then((gltf) => {
    const group = gltf.scene;
    group.updateMatrixWorld(true);

    // 精确测量箱体底部位置，使所有收纳盒严丝合缝落座在 Y=0 哑光摄影棚地面上（零悬空、零穿模）
    const box = new THREE.Box3().setFromObject(group);
    const bottomOffset = Number.isFinite(box.min.y) ? -box.min.y : 0.38;

    group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const nextMats = mats.map((m) => {
        if (!(m instanceof THREE.MeshStandardMaterial)) return m;
        // 清理 Blender 导出的极重 transmission 折射材质，改用克制丝绒半透高分子材质（对齐主矩阵）
        if (m.name === "Mat_SmokedAcrylic") {
          return new THREE.MeshPhysicalMaterial({
            name: m.name,
            color: new THREE.Color(0x283440),
            roughness: 0.24,
            metalness: 0.04,
            transparent: true,
            opacity: 0.14,
            clearcoat: 0.35,
            clearcoatRoughness: 0.22,
            depthWrite: false,
          });
        }
        if (m.name === "Mat_ScreenGlass") {
          return new THREE.MeshPhysicalMaterial({
            name: m.name,
            color: new THREE.Color(0xdce4ec),
            roughness: 0.12,
            metalness: 0.02,
            transparent: true,
            opacity: 0.09,
            clearcoat: 0.55,
            clearcoatRoughness: 0.12,
            depthWrite: false,
          });
        }
        if (m.name === "Mat_CassetteJewelCase") {
          return new THREE.MeshPhysicalMaterial({
            name: m.name,
            color: new THREE.Color(0xcbd6e0),
            roughness: 0.18,
            metalness: 0.02,
            transparent: true,
            opacity: 0.16,
            clearcoat: 0.45,
            clearcoatRoughness: 0.16,
            depthWrite: false,
          });
        }
        return m;
      });
      obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
    });

    return { group, bottomOffset };
  }).catch((err) => {
    cachedTemplatePromise = null;
    throw err;
  });
  return cachedTemplatePromise;
}

function readInitialDark(fallback?: () => boolean): boolean {
  if (fallback) return fallback();
  return document.documentElement.dataset.darkSurface !== "false";
}

export function createDiscoverGallery(callbacks: DiscoverGalleryCallbacks): DiscoverGalleryController {
  let overlay: HTMLElement | null = null;
  let hostEl: HTMLElement | null = null;
  let renderer: THREE.WebGLRenderer | null = null;
  let composer: EffectComposer | null = null;
  let aoPass: SharedDepthAO | null = null;
  let bokehPass: SharedDepthBokeh | null = null;
  let scene: THREE.Scene | null = null;
  let camera: THREE.PerspectiveCamera | null = null;
  let crateGroup: THREE.Group | null = null;
  let studioFloorGroup: THREE.Group | null = null;
  let pbrBundle: CratePbrBundle | null = null;
  let datumLineMat: THREE.LineBasicMaterial | null = null;
  let datumTickMat: THREE.MeshBasicMaterial | null = null;
  let datumCursorMesh: THREE.Mesh | null = null;

  let darkMode = readInitialDark(callbacks.getIsDarkTheme);
  let themeAmount = darkMode ? 1 : 0;
  let themeObserver: MutationObserver | null = null;

  let activeCategory: DiscoverCategory = "toplist";
  let activePlatform: MusicPlatform = "netease";
  let crates: CrateInstance[] = [];
  let hoveredIdx = -1;
  let heroIdx = 0;
  let lastDetentIdx = -1;
  let loadingAction = false;
  let loadSeq = 0;
  let actionSeq = 0;

  // 弧形纵深陈列位置（连续浮点索引 0..N-1）
  let carouselPos = 0;
  let targetPos = 0;
  let isSpinningRoulette = false;

  // 指针交互 + 指尖磁带波浪拨弄
  const pointerNdc = new THREE.Vector2(0, 0);
  let pointerInside = false;
  let dragging = false;
  let pressedCrateIdx = -1;
  let dragStartX = 0;
  let dragStartPos = 0;
  let dragMoved = false;
  let heroRiffLocalX: number | null = null;
  let lastRiffSpine = -1;
  let heroHoverTime = 0;
  const raycaster = new THREE.Raycaster();
  const invHeroMatrix = new THREE.Matrix4();
  const localHitPt = new THREE.Vector3();

  // 电影长焦机位常量（FOV 18°，左前上方 3/4 微俯，与主矩阵视角/光向完全同源）
  const CAM_BASE_POS = new THREE.Vector3(-2.75, 3.55, 11.85);
  const CAM_BASE_LOOK = new THREE.Vector3(0.05, 0.78, -0.15);
  const heroWorldCenter = new THREE.Vector3();

  let rafId = 0;
  let lastRenderMs = 0;
  let clockStart = 0;
  let resizeObserver: ResizeObserver | null = null;

  const dataCache = new Map<string, { at: number; items: CrateDisplayData[] }>();
  const trackListCache = new Map<string, DiscoverTrack[]>();
  const DATA_TTL_MS = 5 * 60_000;

  function setStatus(text: string | null, spinning = false) {
    const el = overlay?.querySelector<HTMLElement>(".dg-status-banner");
    if (!el) return;
    if (!text) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    const safe = escapeHtml(text);
    el.innerHTML = spinning
      ? `<span class="dg-spinner" aria-hidden="true"></span><span>${safe}</span>`
      : `<span>${safe}</span>`;
  }

  function syncCategoryPill() {
    if (!overlay) return;
    const tabs = overlay.querySelector<HTMLElement>(".dg-cat-tabs");
    const activeBtn = tabs?.querySelector<HTMLElement>(".dg-cat-btn.is-active");
    const pill = tabs?.querySelector<HTMLElement>(".dg-cat-pill");
    if (!tabs || !activeBtn || !pill) return;
    pill.style.width = `${activeBtn.offsetWidth}px`;
    pill.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
  }

  function renderRulerTicks() {
    const host = overlay?.querySelector<HTMLElement>("#dg-ruler-ticks");
    if (!host) return;
    host.innerHTML = crates
      .map((c, i) => {
        const safeTitle = escapeHtml(c.data.title);
        return `<button type="button" class="dg-tick${i === heroIdx ? " is-active" : ""}" data-dg-idx="${i}" title="${safeTitle}" aria-label="${safeTitle}"><i></i></button>`;
      })
      .join("");
    host.querySelectorAll<HTMLButtonElement>(".dg-tick").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.dgIdx);
        if (Number.isFinite(idx)) {
          isSpinningRoulette = false;
          targetPos = idx;
          callbacks.onPlayTick();
        }
      });
    });
  }

  function syncHeroFooter(idx: number) {
    const label = overlay?.querySelector<HTMLElement>("#dg-hero-caption");
    const indexReadout = overlay?.querySelector<HTMLElement>("#dg-index-readout");
    const cur = crates[idx];
    if (label) {
      label.textContent = cur ? cur.data.title : "AUREEL";
    }
    if (indexReadout) {
      indexReadout.innerHTML = cur
        ? `${String(idx + 1).padStart(2, "0")}<span> / ${String(crates.length).padStart(2, "0")}</span>`
        : `00<span> / 00</span>`;
    }
    overlay?.querySelectorAll<HTMLElement>(".dg-tick").forEach((el, i) => {
      el.classList.toggle("is-active", i === idx);
    });
  }

  function applyThemeToCratesAndUi(dark: boolean) {
    darkMode = dark;
    if (overlay) {
      overlay.setAttribute("data-dg-theme", dark ? "dark" : "light");
      const themeBtn = overlay.querySelector<HTMLButtonElement>("#dg-theme-btn");
      if (themeBtn) {
        themeBtn.textContent = dark ? "☀" : "☾";
        themeBtn.title = dark ? "切换至暖白沙滩主题" : "切换至深海潮水主题";
        themeBtn.setAttribute("aria-label", themeBtn.title);
      }
    }
    if (datumLineMat) {
      datumLineMat.color.setHex(dark ? 0x627c92 : 0x8f8578);
      datumLineMat.opacity = dark ? 0.16 : 0.14;
    }
    if (datumTickMat) {
      datumTickMat.color.setHex(dark ? 0xd48a4e : 0x9b7247);
      datumTickMat.opacity = dark ? 0.85 : 0.72;
    }
    if (pbrBundle) {
      crates.forEach((c) => {
        applyStudioCrateMaterials(c.model, pbrBundle!, dark);
        c.holoRig.setTheme(dark);
      });
    }
  }

  function clearCrates() {
    if (!crateGroup) return;
    for (const c of crates) {
      crateGroup.remove(c.root);
      c.holoRig.dispose();
      c.vfd.dispose();
      c.hitBox.geometry.dispose();
      (c.hitBox.material as THREE.Material).dispose();
      c.model.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => m.dispose());
        }
      });
    }
    crates = [];
    hoveredIdx = -1;
    heroIdx = 0;
    lastDetentIdx = -1;
    renderRulerTicks();
  }

  /** 将真实四平台榜单/歌单/雷达/相似数据转为 3D 磁带盒阵列 */
  async function loadCategoryData(category: DiscoverCategory, platform: MusicPlatform): Promise<CrateDisplayData[]> {
    const rawSeed = callbacks.getSeedTrack();
    const seed = rawSeed && platformOfTrackId(rawSeed.id) === platform ? rawSeed : null;
    const cacheKey = `${category}:${platform}:${category === "similar" ? (seed?.id ?? 0) : "all"}`;
    const cached = dataCache.get(cacheKey);
    if (cached && Date.now() - cached.at < DATA_TTL_MS) {
      return cached.items;
    }

    let items: CrateDisplayData[] = [];

    if (category === "toplist") {
      const lists = await fetchPlatformToplists(platform);
      items = lists.slice(0, 12).map((pl, idx) => ({
        id: pl.id,
        platform,
        kind: "toplist",
        indexLabel: `NO.${String(idx + 1).padStart(2, "0")}`,
        subCode: pl.updateText || "CHART",
        title: pl.name,
        subtitle: pl.updateText,
        previewTracks: pl.previewTracks ?? [],
        cover: pl.cover,
      }));
    } else if (category === "playlist") {
      const lists = await fetchPlatformRecommendPlaylists(platform);
      items = lists.slice(0, 12).map((pl, idx) => ({
        id: pl.id,
        platform,
        kind: "playlist",
        indexLabel: `PL.${String(idx + 1).padStart(2, "0")}`,
        subCode: pl.tag || "CURATED",
        title: pl.name,
        subtitle: pl.subtitle || "精选收藏",
        previewTracks: [],
        trackCount: pl.trackCount,
        cover: pl.cover,
      }));
    } else if (category === "radar") {
      const lists = await fetchPlatformRadarPlaylists(platform);
      items = lists.slice(0, 10).map((pl, idx) => ({
        id: pl.id,
        platform,
        kind: "radar",
        indexLabel: `RD.${String(idx + 1).padStart(2, "0")}`,
        subCode: pl.tag || "RADAR",
        title: pl.name,
        subtitle: pl.subtitle || "个性化定制雷达",
        previewTracks: [],
        trackCount: pl.trackCount,
        cover: pl.cover,
      }));
    } else {
      const songs = await fetchPlatformSimilarSongs(platform, seed?.id ?? 0);
      if (songs.length > 0) {
        const chunkSize = Math.max(5, Math.ceil(songs.length / 4));
        const groups: DiscoverTrack[][] = [];
        for (let i = 0; i < songs.length; i += chunkSize) {
          groups.push(songs.slice(i, i + chunkSize));
        }
        const labels = ["共鸣选集 A", "深夜漫游 B", "同频律动 C", "延展余韵 D"];
        items = groups.map((grp, idx) => ({
          id: `similar-${platform}-${idx}`,
          platform,
          kind: "similar",
          indexLabel: `SM.${String(idx + 1).padStart(2, "0")}`,
          subCode: seed ? `SEED` : "RADIO",
          title: seed ? `与「${seed.name.slice(0, 8)}」${labels[idx] ?? `选集 ${idx + 1}`}` : `相似漫游 · ${labels[idx] ?? idx + 1}`,
          subtitle: seed ? `基于 ${seed.artist}《${seed.name}》实时声学推荐` : "基于当前播放曲目声学特征生成",
          previewTracks: grp.slice(0, 3).map((t) => ({ name: t.name, artist: t.artist })),
          trackCount: grp.length,
          directTracks: grp,
        }));
      }
    }

    if (items.length > 0) {
      dataCache.set(cacheKey, { at: Date.now(), items });
    }
    return items;
  }

  /** 预拉前 3 个无预览曲目的收纳盒 Top 3 曲目，并无缝刷新空中投影纹理 */
  async function hydrateMissingPreviews(list: CrateDisplayData[], seq: number) {
    const targets = list.filter((d) => d.previewTracks.length === 0 && !d.directTracks).slice(0, 3);
    for (const item of targets) {
      if (seq !== loadSeq || !overlay) return;
      try {
        const tracks = await fetchPlatformCollectionTracks(
          item.platform,
          item.id,
          item.kind === "toplist" ? "toplist" : "playlist",
        );
        if (seq !== loadSeq || !overlay) return;
        trackListCache.set(`${item.platform}:${item.id}`, tracks);
        if (tracks.length > 0) {
          item.previewTracks = tracks.slice(0, 3).map((t) => ({ name: t.name, artist: t.artist }));
          item.trackCount = tracks.length;
          const ci = crates.find((c) => c.data.id === item.id);
          if (ci) {
            const prevY = ci.holoRig.group.position.y;
            ci.holoRig.dispose();
            ci.root.remove(ci.holoRig.group);
            ci.holoRig = createCrateHoloRig(item, darkMode);
            ci.holoRig.group.position.y = prevY;
            ci.root.add(ci.holoRig.group);
          }
        }
      } catch {
        // 静默跳过单条预拉失败
      }
    }
  }

  async function refreshGalleryContent() {
    if (!crateGroup) return;
    const seq = ++loadSeq;
    const enabledList = getEnabledPlatforms();
    if (!enabledList.length) {
      clearCrates();
      setStatus("当前未启用在线音源模组 · 可在「设置 → 音源模组」导入", false);
      return;
    }
    if (!isPlatformModEnabled(activePlatform)) {
      activePlatform = enabledList[0];
      syncHudButtons();
    }
    setStatus(`正在检索 ${PLATFORM_META[activePlatform].shortName} 档案馆藏…`, true);
    clearCrates();

    try {
      const [template, items] = await Promise.all([
        loadCrateTemplate(),
        loadCategoryData(activeCategory, activePlatform),
      ]);
      if (seq !== loadSeq || !overlay || !crateGroup) return;

      if (items.length === 0) {
        setStatus(`当前「${PLATFORM_META[activePlatform].shortName}」暂无可陈列的馆藏，请切换平台或分类`, false);
        return;
      }

      if (!pbrBundle) {
        pbrBundle = createCratePbrBundle();
      }

      const startIdx = Math.min(items.length - 1, items.length >= 3 ? 1 : 0);
      carouselPos = startIdx;
      targetPos = startIdx;
      heroIdx = startIdx;
      lastDetentIdx = startIdx;

      items.forEach((data, idx) => {
        const root = new THREE.Group();
        const model = template.group.clone(true);
        const vfd = createVfdScreenController(data, idx);
        const spines: SpineItem[] = [];
        let dustCover: THREE.Object3D | null = null;

        model.traverse((obj) => {
          if (obj.name === "CrateDustCover") {
            dustCover = obj;
          }
          if (obj.name.startsWith("CrateTapeSpine_")) {
            spines.push({
              mesh: obj,
              localX: obj.position.x,
              baseZ: obj.position.z,
              curOffset: 0,
            });
          }
          if (!(obj instanceof THREE.Mesh)) return;
          const srcMats = Array.isArray(obj.material) ? obj.material : [obj.material];
          const clonedMats = srcMats.map((m) => m.clone());
          const mat0 = clonedMats[0];
          const isTransparent =
            mat0 instanceof THREE.Material &&
            (mat0.transparent ||
              mat0.name === "Mat_SmokedAcrylic" ||
              mat0.name === "Mat_ScreenGlass" ||
              mat0.name === "Mat_CassetteJewelCase");

          // 仅不透明实心硬件投射并接收真实棚拍阴影；半透玻璃不投黑影且不扰乱 SSAO
          obj.castShadow = !isTransparent;
          obj.receiveShadow = !isTransparent;
          if (isTransparent) {
            obj.userData.excludeFromAO = true;
          }

          if (obj.name === "CrateOledScreen" || (mat0 && mat0.name === "Mat_VfdScreen")) {
            obj.castShadow = false;
            obj.material = new THREE.MeshBasicMaterial({
              map: vfd.texture,
              toneMapped: false,
            });
            return;
          }
          obj.material = Array.isArray(obj.material) ? clonedMats : clonedMats[0];
        });

        // 注入微喷砂阳极铝 / 直纹胡桃木 / 哑光纸脊 PBR 贴图与主矩阵同源暗浅色谱
        applyStudioCrateMaterials(model, pbrBundle!, darkMode);

        // 严格贴地：箱体最低点正好落在 Y = 0
        model.position.y = template.bottomOffset;
        root.add(model);

        const holoRig = createCrateHoloRig(data, darkMode);
        holoRig.group.position.y = template.bottomOffset;
        root.add(holoRig.group);

        // 透明射线交互包围盒（标记 excludeFromAO 彻底隐藏于深度/AO 通道）
        const hitGeo = new THREE.BoxGeometry(2.55, 2.35, 1.35);
        const hitMat = new THREE.MeshBasicMaterial({ visible: false });
        const hitBox = new THREE.Mesh(hitGeo, hitMat);
        hitBox.position.set(0, template.bottomOffset + 0.65, 0.1);
        hitBox.userData.crateIndex = idx;
        hitBox.userData.excludeFromAO = true;
        root.add(hitBox);

        crateGroup!.add(root);
        crates.push({
          index: idx,
          data,
          root,
          model,
          holoRig,
          vfd,
          spines,
          dustCover,
          dustCoverBaseRotX: dustCover ? (dustCover as THREE.Object3D).rotation.x : 0,
          hitBox,
          focusWeight: idx === startIdx ? 1 : 0,
          hoverAmount: 0,
          baseY: 0,
        });
      });

      renderRulerTicks();
      syncHeroFooter(startIdx);
      setStatus(null);

      void hydrateMissingPreviews(items, seq);
    } catch (err) {
      if (seq !== loadSeq) return;
      setStatus(`载入馆藏失败：${err instanceof Error ? err.message : "网络繁忙"}`, false);
    }
  }

  /** 随机抽盒：模拟精密点唱机机械棘轮惯性滑移并落定在惊喜盒上 */
  function triggerMysterySpin() {
    if (crates.length < 2) return;
    let pick = Math.floor(Math.random() * crates.length);
    if (pick === heroIdx) pick = (pick + 1 + Math.floor(Math.random() * (crates.length - 1))) % crates.length;
    callbacks.onPlayTick();
    isSpinningRoulette = true;
    targetPos = pick;
    callbacks.onNotify(`随机档案抽取启动…`);
  }

  /** 现场试听主角盒第 1 首歌（保留摄影棚，真实音频频谱驱动左侧 VFD 电平跳动） */
  async function previewHeroCrate() {
    const cur = crates[heroIdx];
    if (!cur || loadingAction) return;
    const actSeq = ++actionSeq;
    loadingAction = true;
    callbacks.onPlayTick();
    setStatus(`正在抽取「${cur.data.title}」首曲试听…`, true);
    try {
      const tracks =
        cur.data.directTracks ??
        trackListCache.get(`${cur.data.platform}:${cur.data.id}`) ??
        (await fetchPlatformCollectionTracks(
          cur.data.platform,
          cur.data.id,
          cur.data.kind === "toplist" ? "toplist" : "playlist",
        ));
      if (actSeq !== actionSeq || !overlay) return;
      if (tracks.length > 0) {
        trackListCache.set(`${cur.data.platform}:${cur.data.id}`, tracks);
        callbacks.onPreviewTrack(cur.data.title, tracks[0], cur.data.platform);
      } else {
        callbacks.onNotify("该档案盒暂未返回可试听曲目");
      }
    } catch {
      if (actSeq === actionSeq && overlay) callbacks.onNotify("获取试听曲目失败，请稍后重试");
    } finally {
      if (actSeq === actionSeq) {
        loadingAction = false;
        setStatus(null);
      }
    }
  }

  /** 点击主角盒整盒上墙；点击侧翼盒丝滑滑入中央聚焦位 */
  async function handleCrateClick(crate: CrateInstance) {
    if (loadingAction) return;
    if (Math.abs(crate.index - carouselPos) > 0.35) {
      isSpinningRoulette = false;
      targetPos = crate.index;
      callbacks.onPlayTick();
      return;
    }

    const actSeq = ++actionSeq;
    loadingAction = true;
    callbacks.onPlayTick();
    setStatus(`正在取出「${crate.data.title}」全部磁带…`, true);
    try {
      const tracks =
        crate.data.directTracks ??
        trackListCache.get(`${crate.data.platform}:${crate.data.id}`) ??
        (await fetchPlatformCollectionTracks(
          crate.data.platform,
          crate.data.id,
          crate.data.kind === "toplist" ? "toplist" : "playlist",
        ));
      if (actSeq !== actionSeq || !overlay) return;

      if (!tracks || tracks.length === 0) {
        callbacks.onNotify(`「${crate.data.title}」暂无可用曲目，请尝试其他档案盒`);
        setStatus(null);
        loadingAction = false;
        return;
      }

      trackListCache.set(`${crate.data.platform}:${crate.data.id}`, tracks);
      callbacks.onLoadTracks(crate.data.title, tracks, crate.data.platform);
      close();
    } catch (err) {
      if (actSeq === actionSeq && overlay) {
        callbacks.onNotify(`获取曲目失败：${err instanceof Error ? err.message : "请重试"}`);
        setStatus(null);
      }
    } finally {
      if (actSeq === actionSeq) loadingAction = false;
    }
  }

  /** 搭建与主矩阵 100% 同源的无边际哑光摄影棚地面 + 极简建筑标尺弧线 */
  function buildStudioFloor(parent: THREE.Group) {
    // 1. 与 scene.ts 完全一致的 archive-floor 哑光无缝地面（themeEnvironment 会自动按名联动颜色！）
    const floorGeo = new THREE.PlaneGeometry(180, 180);
    const floorMat = new THREE.MeshStandardMaterial({
      color: "#dfd3c2",
      roughness: 0.95,
      metalness: 0.0,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.name = "archive-floor";
    floor.position.y = 0;
    floor.receiveShadow = true;
    parent.add(floor);

    // 2. 极克制建筑地面弧形标尺线（低不透明度 14%，指示弧形阵列轴线，不抢主体风头）
    const curvePts: THREE.Vector3[] = [];
    for (let i = -40; i <= 40; i += 1) {
      const t = i / 8;
      const x = t * 3.05;
      const z = -Math.pow(Math.abs(t), 1.38) * 1.18 + 0.62;
      curvePts.push(new THREE.Vector3(x, 0.002, z));
    }
    const lineGeo = new THREE.BufferGeometry().setFromPoints(curvePts);
    datumLineMat = new THREE.LineBasicMaterial({
      color: darkMode ? 0x627c92 : 0x8f8578,
      transparent: true,
      opacity: darkMode ? 0.16 : 0.14,
      depthWrite: false,
    });
    const datumLine = new THREE.Line(lineGeo, datumLineMat);
    datumLine.userData.excludeFromAO = true;
    parent.add(datumLine);

    // 3. 中央主角盒正前方地面极细铜琥珀焦点短标（宽 0.42m、细 1.2cm，精密仪器感）
    const tickGeo = new THREE.PlaneGeometry(0.42, 0.014);
    datumTickMat = new THREE.MeshBasicMaterial({
      color: darkMode ? 0xd48a4e : 0x9b7247,
      transparent: true,
      opacity: darkMode ? 0.85 : 0.72,
      depthWrite: false,
    });
    datumCursorMesh = new THREE.Mesh(tickGeo, datumTickMat);
    datumCursorMesh.rotation.x = -Math.PI / 2;
    datumCursorMesh.position.set(0, 0.003, 0.72);
    datumCursorMesh.userData.excludeFromAO = true;
    parent.add(datumCursorMesh);
  }

  function initThree(host: HTMLElement) {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    const lowPower = Boolean(callbacks.isLowPower?.());

    renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    const dpr = Math.min(window.devicePixelRatio || 1, lowPower ? 1.15 : 1.5);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    host.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    scene.background = new THREE.Color("#eee8df");
    scene.fog = new THREE.Fog("#eee8df", 14.8, 30.5);

    // 100% 复用主矩阵 refined 棚拍主光 + 补光 + RoomEnvironment PMREM
    const keyLight = createArchiveLighting(renderer, scene, "refined");
    keyLight.castShadow = true;
    Object.assign(keyLight.shadow.camera, {
      left: -13,
      right: 13,
      top: 11,
      bottom: -11,
      near: 2,
      far: 38,
    });
    keyLight.shadow.mapSize.set(lowPower ? 1024 : 2048, lowPower ? 1024 : 2048);
    keyLight.shadow.normalBias = 0.02;
    keyLight.shadow.bias = -0.00018;
    keyLight.shadow.radius = 4;

    camera = new THREE.PerspectiveCamera(18, w / h, 0.5, 80);
    camera.position.copy(CAM_BASE_POS);
    camera.lookAt(CAM_BASE_LOOK);

    studioFloorGroup = new THREE.Group();
    buildStudioFloor(studioFloorGroup);
    scene.add(studioFloorGroup);

    crateGroup = new THREE.Group();
    scene.add(crateGroup);

    // 立即按当前暗/浅主题初始化摄影棚环境与雾色（无首帧闪白）
    themeAmount = darkMode ? 1 : 0;
    themeEnvironment(scene, renderer, themeAmount);

    // 接入与主矩阵完全同源的 EffectComposer + SharedDepthAO (SSAO) + SharedDepthBokeh (景深)
    if (!lowPower) {
      composer = new EffectComposer(
        renderer,
        new THREE.WebGLRenderTarget(1, 1, { samples: 4 }),
      );
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
      composer.addPass(new RenderPass(scene, camera));

      aoPass = new SharedDepthAO(scene, camera, w, h, 24);
      aoPass.kernelRadius = 0.24;
      aoPass.minDistance = 0.0008;
      aoPass.maxDistance = 0.048;
      composer.addPass(aoPass);

      bokehPass = new SharedDepthBokeh(
        scene,
        camera,
        {
          focus: 12.4,
          aperture: 0.00058,
          maxblur: 0.0058,
        },
        () => aoPass!,
      );
      bokehPass.setSize(w, h);
      composer.addPass(bokehPass);

      composer.addPass(new OutputPass());
    }

    resizeObserver = new ResizeObserver(() => {
      if (!hostEl || !renderer || !camera) return;
      const rw = Math.max(1, hostEl.clientWidth);
      const rh = Math.max(1, hostEl.clientHeight);
      camera.aspect = rw / rh;
      camera.updateProjectionMatrix();
      renderer.setSize(rw, rh);
      if (composer) {
        composer.setSize(rw, rh);
        aoPass?.setSize(rw, rh);
        bokehPass?.setSize(rw, rh);
      }
      syncCategoryPill();
    });
    resizeObserver.observe(host);
  }

  function renderLoop(nowMs: number) {
    if (!overlay || !renderer || !scene || !camera) return;
    rafId = requestAnimationFrame(renderLoop);

    const fps = Math.max(30, callbacks.getTargetFps() || 60);
    const frameBudget = 1000 / fps;
    if (nowMs - lastRenderMs < frameBudget - 1.5) return;
    const dt = Math.min(0.05, (nowMs - (lastRenderMs || nowMs)) / 1000);
    lastRenderMs = nowMs;
    const elapsed = (nowMs - clockStart) / 1000;

    // 1. 丝滑主题环境渐变（与主矩阵一致，切暗/亮如潮汐推进，零生硬闪跳）
    const targetTheme = darkMode ? 1 : 0;
    if (Math.abs(themeAmount - targetTheme) > 0.0005) {
      themeAmount += (targetTheme - themeAmount) * Math.min(1, dt * 6.5);
      if (Math.abs(themeAmount - targetTheme) <= 0.0005) themeAmount = targetTheme;
      themeEnvironment(scene, renderer, themeAmount);
    }

    // 2. 弧形纵深陈列阻尼滑移 / 随机抽盒机械减速
    const maxIdx = Math.max(0, crates.length - 1);
    targetPos = Math.max(0, Math.min(maxIdx, targetPos));
    if (isSpinningRoulette) {
      const diff = targetPos - carouselPos;
      carouselPos += diff * Math.min(1, dt * 4.2);
      if (Math.abs(diff) < 0.022) {
        carouselPos = targetPos;
        isSpinningRoulette = false;
      }
    } else {
      carouselPos += (targetPos - carouselPos) * Math.min(1, dt * 8.6);
    }

    const roundedHero = Math.max(0, Math.min(maxIdx, Math.round(carouselPos)));
    if (roundedHero !== heroIdx) {
      heroIdx = roundedHero;
      syncHeroFooter(heroIdx);
    }
    if (roundedHero !== lastDetentIdx && crates.length > 0) {
      lastDetentIdx = roundedHero;
      callbacks.onPlayTick();
    }

    // 3. 指针射线检测 + 主角盒 18 盘磁带指尖波浪拨弄
    heroRiffLocalX = null;
    if (pointerInside && !dragging && crates.length > 0) {
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(crates.map((c) => c.hitBox), false);
      const hit = hits[0];
      hoveredIdx = hit ? Number(hit.object.userData.crateIndex ?? -1) : -1;
      hostEl?.classList.toggle("is-hovering", hoveredIdx >= 0);

      if (hit && hoveredIdx === heroIdx && crates[heroIdx]) {
        const heroModel = crates[heroIdx].model;
        heroModel.updateMatrixWorld(true);
        invHeroMatrix.copy(heroModel.matrixWorld).invert();
        localHitPt.copy(hit.point).applyMatrix4(invHeroMatrix);
        if (localHitPt.y < 0.65 && localHitPt.x > -0.35 && localHitPt.x < 1.15) {
          heroRiffLocalX = localHitPt.x;
        }
      }
    } else {
      hoveredIdx = -1;
      hostEl?.classList.remove("is-hovering");
    }

    // 4. 电影长焦机位极微视差呼吸（稳重克制，绝不晕眩）
    const parX = pointerInside ? pointerNdc.x * 0.28 : Math.sin(elapsed * 0.22) * 0.08;
    const parY = pointerInside ? pointerNdc.y * 0.14 : Math.cos(elapsed * 0.18) * 0.04;
    camera.position.x += (CAM_BASE_POS.x + parX - camera.position.x) * Math.min(1, dt * 4.5);
    camera.position.y += (CAM_BASE_POS.y + parY - camera.position.y) * Math.min(1, dt * 4.5);
    camera.position.z += (CAM_BASE_POS.z - camera.position.z) * Math.min(1, dt * 4.5);
    camera.lookAt(CAM_BASE_LOOK.x + parX * 0.18, CAM_BASE_LOOK.y, CAM_BASE_LOOK.z);

    // 5. 读取主播放器实时音频频谱，驱动主角盒 VFD 荧光电平表
    const playing = callbacks.isAudioPlaying();
    const bands = playing ? callbacks.getSpectrumBands() : null;

    // 6. 建筑级纵深错层陈列排布（全部稳重落座在 Y=0 哑光地面，承接真实斜投影与 SSAO）
    for (let i = 0; i < crates.length; i += 1) {
      const c = crates[i];
      const dist = i - carouselPos;
      const absDist = Math.abs(dist);
      const isHero = i === heroIdx && absDist < 0.48;
      const isHover = i === hoveredIdx;

      c.focusWeight += ((isHero ? 1 : Math.max(0, 1 - absDist * 0.85)) - c.focusWeight) * Math.min(1, dt * 8.5);
      c.hoverAmount += ((isHover ? 1 : 0) - c.hoverAmount) * Math.min(1, dt * 9.0);

      // 沿温柔建筑弧线向左右后方退入远雾与 Bokeh 焦外，主角盒微步出对焦
      const x = dist * 3.05;
      const z = -Math.pow(absDist, 1.38) * 1.18 + c.focusWeight * 0.24;
      // 所有收纳盒稳稳接地（Y=0），悬停仅极轻微气浮 1.2cm 提示可交互，绝不乱飘
      const y = c.hoverAmount * 0.012;

      c.root.position.set(x, y, z);

      // 略微内收弧面朝向（主角盒微呈 +5° 迎向镜头，显出精致 3/4 工业体块感）
      const rotY = -dist * 0.16 + c.focusWeight * 0.08 + (isHover && !isHero ? (dist > 0 ? -0.04 : 0.04) : 0);
      c.root.rotation.set(0, rotY, 0);

      // 克制建筑比例（不夸大变形，仅主角盒微增 4% 聚焦气场）
      const scale = 0.94 + c.focusWeight * 0.08 + c.hoverAmount * 0.015;
      c.root.scale.setScalar(scale);

      // 防尘盖板：悬停主角盒时平滑轻掀 6.5°
      if (c.dustCover) {
        if (isHero && isHover) heroHoverTime = Math.min(1, heroHoverTime + dt * 4.5);
        else if (isHero) heroHoverTime = Math.max(0, heroHoverTime - dt * 3.8);
        const lift = isHero ? heroHoverTime * 0.115 : 0;
        c.dustCover.rotation.x = c.dustCoverBaseRotX - lift;
      }

      // 指尖波浪拨弄 18 盘磁带侧面（高斯波峰顺滑轻抽 + 精密咔哒反馈）
      if (c.spines.length > 0) {
        let nearestSpine = -1;
        let nearestDist = 99;
        for (let s = 0; s < c.spines.length; s += 1) {
          const sp = c.spines[s];
          let targetOff = 0;
          if (isHero && heroRiffLocalX !== null) {
            const dx = Math.abs(sp.localX - heroRiffLocalX);
            if (dx < nearestDist) {
              nearestDist = dx;
              nearestSpine = s;
            }
            if (dx < 0.26) {
              targetOff = Math.exp(-(dx * dx) / 0.016) * 0.11;
            }
          }
          sp.curOffset += (targetOff - sp.curOffset) * Math.min(1, dt * 16.0);
          sp.mesh.position.z = sp.baseZ + sp.curOffset;
        }
        if (isHero && heroRiffLocalX !== null && nearestDist < 0.07 && nearestSpine !== lastRiffSpine) {
          lastRiffSpine = nearestSpine;
          callbacks.onPlayTick();
        } else if (isHero && heroRiffLocalX === null) {
          lastRiffSpine = -1;
        }
      }

      // 更新暗房光学光束与空中 Analysis OS 排版
      c.holoRig.update(elapsed, c.focusWeight);

      // 更新左侧老式 VFD 琥珀屏实时频谱
      if (isHero || absDist < 1.4) {
        c.vfd.updateBars(isHero ? bands : null, elapsed, isHero && playing);
      }
    }

    // 同步 Bokeh 景深焦平面至当前主角盒精确距离，保证主角盒与空中大字如刀锋般锐利
    if (bokehPass && crates[heroIdx]) {
      crates[heroIdx].root.getWorldPosition(heroWorldCenter);
      heroWorldCenter.y += 0.65;
      const focusDist = camera.position.distanceTo(heroWorldCenter);
      (bokehPass.uniforms as Record<string, { value: number }>).focus.value = focusDist;
    }

    // 地面焦标丝滑追随当前主角盒位置
    if (datumCursorMesh && crates.length > 0) {
      const heroOffset = (heroIdx - carouselPos) * 3.05;
      datumCursorMesh.position.x += (heroOffset - datumCursorMesh.position.x) * Math.min(1, dt * 10);
    }

    if (composer) {
      composer.render();
    } else {
      renderer.render(scene, camera);
    }
  }

  function onKeyDown(e: KeyboardEvent) {
    if (!overlay) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      e.stopPropagation();
      isSpinningRoulette = false;
      targetPos = Math.max(0, Math.round(targetPos) - 1);
      callbacks.onPlayTick();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      e.stopPropagation();
      isSpinningRoulette = false;
      targetPos = Math.min(Math.max(0, crates.length - 1), Math.round(targetPos) + 1);
      callbacks.onPlayTick();
    } else if (e.key === " " && crates[heroIdx]) {
      e.preventDefault();
      e.stopPropagation();
      void previewHeroCrate();
    } else if (e.key === "Enter" && crates[heroIdx]) {
      e.preventDefault();
      e.stopPropagation();
      void handleCrateClick(crates[heroIdx]);
    }
  }

  function syncHudButtons() {
    if (!overlay) return;
    overlay.querySelectorAll<HTMLButtonElement>("[data-dg-cat]").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.dgCat === activeCategory);
    });
    overlay.querySelectorAll<HTMLButtonElement>("[data-dg-plat]").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.dgPlat === activePlatform);
    });
    syncCategoryPill();
  }

  function open(initialCategory?: DiscoverCategory) {
    if (overlay) {
      if (initialCategory && initialCategory !== activeCategory) {
        activeCategory = initialCategory;
        syncHudButtons();
        void refreshGalleryContent();
      }
      return;
    }
    const enabledList = getEnabledPlatforms();
    const desiredPlat = callbacks.getPrimaryPlatform();
    activePlatform = enabledList.includes(desiredPlat) ? desiredPlat : (enabledList[0] ?? "netease");
    darkMode = readInitialDark(callbacks.getIsDarkTheme);
    if (initialCategory) activeCategory = initialCategory;

    const root = document.createElement("section");
    root.className = "dg-overlay";
    root.setAttribute("data-dg-theme", darkMode ? "dark" : "light");
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Aureel · 3D 磁带收纳盒陈列");

    const catHtml = CATEGORY_LIST.map(
      (c) =>
        `<button type="button" class="dg-cat-btn${c.id === activeCategory ? " is-active" : ""}" data-dg-cat="${c.id}"><span>${c.label}</span></button>`,
    ).join("");

    const platHtml = enabledList.map((pid) => {
      const m = PLATFORM_META[pid];
      return `<button type="button" class="dg-plat-btn${pid === activePlatform ? " is-active" : ""}" data-dg-plat="${pid}"><i></i><span>${m.shortName}</span></button>`;
    }).join("");

    root.innerHTML =
      `<div class="dg-canvas-host" id="dg-canvas-host"></div>` +
      `<div class="scene-atmosphere dg-atmosphere" aria-hidden="true"></div>` +
      `<header class="dg-topbar">` +
      `<div class="dg-top-left">` +
      `<button type="button" class="dg-back-btn" id="dg-close-btn" aria-label="返回主阵列">← <span>返回阵列</span><kbd>ESC</kbd></button>` +
      `<div class="dg-heading"><span>AUREEL / DISCOVERY VAULT</span><strong>磁带馆藏陈列</strong></div>` +
      `</div>` +
      `<div class="dg-cat-tabs" role="tablist"><span class="dg-cat-pill" aria-hidden="true"></span>${catHtml}</div>` +
      `<div class="dg-right-controls">` +
      `<div class="dg-plat-group" role="group" aria-label="音源平台">${platHtml}</div>` +
      `<button type="button" class="dg-action-btn" id="dg-mystery-btn" title="随机抽取一只档案磁带盒">随机抽盒</button>` +
      `<button type="button" class="dg-theme-btn" id="dg-theme-btn" title="${darkMode ? "切换至暖白沙滩主题" : "切换至深海潮水主题"}" aria-label="${darkMode ? "切换至暖白沙滩主题" : "切换至深海潮水主题"}">${darkMode ? "☀" : "☾"}</button>` +
      `</div>` +
      `</header>` +
      `<div class="dg-status-banner" hidden></div>` +
      `<footer class="dg-footer">` +
      `<div class="dg-footer-left">` +
      `<span class="dg-index-readout" id="dg-index-readout">00<span> / 00</span></span>` +
      `<div class="dg-footer-meta"><strong id="dg-hero-caption">AUREEL</strong><button type="button" class="dg-preview-btn" id="dg-preview-btn" title="空格键现场试听首曲">▶ 试听首曲 <kbd>SPACE</kbd></button></div>` +
      `</div>` +
      `<div class="dg-ruler-ticks" id="dg-ruler-ticks" aria-label="馆藏索引刻度"></div>` +
      `<span class="dg-footer-hint">滚轮 / 拖拽翻盒 · 扫过磁带波浪轻抽 · 点击主角盒整盒上墙</span>` +
      `</footer>`;

    // 挂载到 #stage 内，天然继承 ScreenFinish 胶片微颗粒与光学暗角（与 model-viewer 完全一致）
    const stageHost = document.querySelector<HTMLElement>("#stage") ?? document.body;
    stageHost.appendChild(root);
    overlay = root;
    hostEl = root.querySelector<HTMLElement>("#dg-canvas-host");

    root.querySelector("#dg-close-btn")?.addEventListener("click", close);
    root.querySelector("#dg-mystery-btn")?.addEventListener("click", triggerMysterySpin);
    root.querySelector("#dg-preview-btn")?.addEventListener("click", () => void previewHeroCrate());
    root.querySelector("#dg-theme-btn")?.addEventListener("click", () => {
      callbacks.onPlayTick();
      if (callbacks.onToggleTheme) {
        callbacks.onToggleTheme();
      } else {
        applyThemeToCratesAndUi(!darkMode);
      }
    });

    root.querySelectorAll<HTMLButtonElement>("[data-dg-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.dgCat as DiscoverCategory;
        if (!next || next === activeCategory) return;
        activeCategory = next;
        callbacks.onPlayTick();
        syncHudButtons();
        void refreshGalleryContent();
      });
    });
    root.querySelectorAll<HTMLButtonElement>("[data-dg-plat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const next = btn.dataset.dgPlat as MusicPlatform;
        if (!next || next === activePlatform) return;
        activePlatform = next;
        callbacks.onPlayTick();
        syncHudButtons();
        void refreshGalleryContent();
      });
    });

    if (hostEl) {
      initThree(hostEl);

      hostEl.addEventListener(
        "wheel",
        (e) => {
          e.preventDefault();
          isSpinningRoulette = false;
          const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
          targetPos = Math.max(0, Math.min(Math.max(0, crates.length - 1), targetPos + delta * 0.0026));
        },
        { passive: false },
      );

      hostEl.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || !hostEl) return;
        const r = hostEl.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
        pointerNdc.y = -((e.clientY - r.top) / Math.max(1, r.height)) * 2 + 1;
        pointerInside = true;
        isSpinningRoulette = false;
        dragging = true;
        dragMoved = false;
        pressedCrateIdx = hoveredIdx;
        dragStartX = e.clientX;
        dragStartPos = targetPos;
        hostEl.classList.add("is-dragging");
      });

      hostEl.addEventListener("pointermove", (e) => {
        if (!hostEl) return;
        const r = hostEl.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
        pointerNdc.y = -((e.clientY - r.top) / Math.max(1, r.height)) * 2 + 1;
        pointerInside = true;
        if (dragging) {
          const dx = e.clientX - dragStartX;
          if (Math.abs(dx) > 6) dragMoved = true;
          targetPos = Math.max(0, Math.min(Math.max(0, crates.length - 1), dragStartPos - dx * 0.0044));
        }
      });

      hostEl.addEventListener("pointerleave", () => {
        pointerInside = false;
        dragging = false;
        pressedCrateIdx = -1;
        hostEl?.classList.remove("is-dragging", "is-hovering");
      });

      hostEl.addEventListener("pointerup", () => {
        const wasClick = dragging && !dragMoved;
        const clickIdx = pressedCrateIdx >= 0 ? pressedCrateIdx : hoveredIdx;
        dragging = false;
        pressedCrateIdx = -1;
        hostEl?.classList.remove("is-dragging");
        if (wasClick && clickIdx >= 0 && crates[clickIdx]) {
          void handleCrateClick(crates[clickIdx]);
        } else if (!wasClick) {
          targetPos = Math.round(targetPos);
        }
      });
    }

    themeObserver = new MutationObserver(() => {
      applyThemeToCratesAndUi(document.documentElement.dataset.darkSurface !== "false");
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-dark-surface"] });

    window.addEventListener("keydown", onKeyDown, true);
    callbacks.onOpen?.();

    clockStart = performance.now();
    lastRenderMs = 0;
    rafId = requestAnimationFrame(renderLoop);

    requestAnimationFrame(() => {
      root.classList.add("is-open");
      syncCategoryPill();
    });

    void refreshGalleryContent();
  }

  function close() {
    if (!overlay) return;
    loadSeq += 1;
    actionSeq += 1;
    loadingAction = false;
    isSpinningRoulette = false;
    cancelAnimationFrame(rafId);
    rafId = 0;
    window.removeEventListener("keydown", onKeyDown, true);
    themeObserver?.disconnect();
    themeObserver = null;
    resizeObserver?.disconnect();
    resizeObserver = null;
    clearCrates();

    if (studioFloorGroup) {
      studioFloorGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    }
    pbrBundle?.dispose();
    pbrBundle = null;

    bokehPass?.dispose();
    bokehPass = null;
    aoPass?.dispose();
    aoPass = null;
    composer?.dispose();
    composer = null;

    if (scene?.environment) {
      scene.environment.dispose();
      scene.environment = null;
    }

    if (renderer) {
      renderer.dispose();
      renderer = null;
    }
    scene = null;
    camera = null;
    studioFloorGroup = null;
    crateGroup = null;
    datumLineMat = null;
    datumTickMat = null;
    datumCursorMesh = null;

    const node = overlay;
    overlay = null;
    hostEl = null;
    node.classList.remove("is-open");
    callbacks.onClose?.();
    window.setTimeout(() => node.remove(), 260);
  }

  return {
    get isOpen() {
      return Boolean(overlay);
    },
    open,
    close,
    toggle() {
      if (overlay) close();
      else open();
    },
    setTheme(dark: boolean) {
      applyThemeToCratesAndUi(dark);
    },
  };
}
