import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { SMAAPass } from "three/addons/postprocessing/SMAAPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { renderDimensions, type RenderQuality } from "./render-quality";

export function applyTextureQuality(
  root: THREE.Object3D,
  renderer: THREE.WebGLRenderer,
  quality: RenderQuality,
) {
  const maximum = Math.min(
    quality.anisotropy,
    renderer.capabilities.getMaxAnisotropy(),
  );
  const textures = new Set<THREE.Texture>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    for (const material of Array.isArray(object.material)
      ? object.material
      : [object.material]) {
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture && !value.isRenderTargetTexture)
          textures.add(value);
      }
    }
  });
  for (const texture of textures) {
    if (texture.anisotropy === maximum) continue;
    texture.anisotropy = maximum;
    texture.needsUpdate = true;
  }
}

type ComposerResizeState = {
  cssW: number;
  cssH: number;
  physW: number;
  physH: number;
  ratio: number;
};

const lastComposerResize = new WeakMap<EffectComposer, ComposerResizeState>();

export function resetComposerResizeCache(composer: EffectComposer) {
  lastComposerResize.delete(composer);
}

export function resizeQuality(
  renderer: THREE.WebGLRenderer,
  composer: EffectComposer,
  host: HTMLElement,
  quality: RenderQuality,
  superPerformance = false,
) {
  const width = Math.max(1, host.clientWidth),
    height = Math.max(1, host.clientHeight);
  const hostRectW = host.getBoundingClientRect().width;
  const stageScale = Number.isFinite(hostRectW) && hostRectW > 0 ? hostRectW / width : 1;
  const dimensions = renderDimensions(
    quality,
    width,
    height,
    stageScale,
    devicePixelRatio,
    renderer.capabilities.maxTextureSize,
    superPerformance ? 921_600 : 8_294_400,
  );
  const physW = Math.max(1, Math.floor(dimensions.width));
  const physH = Math.max(1, Math.floor(dimensions.height));
  const prev = lastComposerResize.get(composer);
  const sameSize =
    prev !== undefined &&
    prev.cssW === width &&
    prev.cssH === height &&
    prev.physW === physW &&
    prev.physH === physH &&
    Math.abs(prev.ratio - dimensions.ratio) <= 1e-4;

  if (!sameSize) {
    renderer.setPixelRatio(dimensions.ratio);
    // 传 false 不向 canvas 写入固定内联 px 宽高：由 CSS 100% 铺满容器，拖窗缩放期间彻底零边缘露白与截断感
    renderer.setSize(width, height, false);
    // 锁定 EffectComposer 内部像素比为 1，直接传入精确物理像素整数，
    // 彻底消除 composer.setPixelRatio() 造成的双倍重建及浮点尺寸与 SharedDepthAO 整数尺寸错位导致的第 3 次重建与 blitFramebuffer 风险
    (composer as unknown as { _pixelRatio: number })._pixelRatio = 1;
    composer.setSize(physW, physH);
    // 保持 renderTarget2 为非 MSAA 无深度目标，省去 ~46 MB 冗余显存
    if (composer.renderTarget2.samples > 0 || composer.renderTarget2.depthBuffer) {
      composer.renderTarget2.dispose();
      composer.renderTarget2 = new THREE.WebGLRenderTarget(physW, physH, {
        samples: 0,
        depthBuffer: false,
        stencilBuffer: false,
      });
      composer.renderTarget2.texture.name = "EffectComposer.rt2";
      composer.readBuffer = composer.renderTarget1;
      composer.writeBuffer = composer.renderTarget2;
    }
    lastComposerResize.set(composer, {
      cssW: width,
      cssH: height,
      physW,
      physH,
      ratio: dimensions.ratio,
    });
  }
  renderer.transmissionResolutionScale = quality.transmission;
  host.dataset.renderQuality = JSON.stringify({
    ...dimensions,
    antialias: quality.antialias,
    transmission: quality.transmission,
    anisotropy: Math.min(
      quality.anisotropy,
      renderer.capabilities.getMaxAnisotropy(),
    ),
    superPerformance,
  });
  return dimensions;
}

export function createViewerPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
) {
  // 给合成器一个 4x MSAA 的渲染目标：SMAA 是后处理，管不了几何边缘的锯齿，
  // 真正的抗锯齿（螺丝、窗口边、磁带边缘）要靠多重采样缓冲。
  const target = new THREE.WebGLRenderTarget(1, 1, { samples: 4 });
  const composer = new EffectComposer(renderer, target);
  const smaa = new SMAAPass();
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(smaa);
  composer.addPass(new OutputPass());
  return { composer, smaa };
}
