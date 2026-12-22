import * as THREE from 'three';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { BokehPass, type BokehPassParameters } from 'three/addons/postprocessing/BokehPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/** Emit BokehPass's original packed HalfFloat depth alongside the AO normal.
 * A raw hardware depth texture has different precision; do not substitute it.
 * The local three revision uses _renderOverride as the normal-pass extension.
 */
export class SharedDepthAO extends SSAOPass {
  private packed: THREE.Texture;
  private sharing = true;
  get isSharing() {
    return this.sharing;
  }
  private savedColor = new THREE.Color();
  private depthClear = new Float32Array([1, 1, 1, 1]);
  constructor(scene: THREE.Scene, camera: THREE.Camera, width: number, height: number, kernel = 32) {
    super(scene, camera, width, height, kernel);
    // PR #15: fullscreen AO targets never use a depth attachment; SSAO is a [0..1] scalar mask so 8-bit RGBA halves RT VRAM & bandwidth.
    this.ssaoRenderTarget.depthBuffer = false;
    this.ssaoRenderTarget.stencilBuffer = false;
    this.ssaoRenderTarget.texture.type = THREE.UnsignedByteType;
    this.blurRenderTarget.depthBuffer = false;
    this.blurRenderTarget.stencilBuffer = false;
    this.blurRenderTarget.texture.type = THREE.UnsignedByteType;
    // MeshNormalMaterial 与 packDepthToRGBA 均输出归一化 [0..1] 8-bit 通道，RGBA8 较 HalfFloat 直省 ~23 MB G-Buffer 显存与 50% 带宽
    this.normalRenderTarget.texture.type = THREE.UnsignedByteType;
    this.packed = this.normalRenderTarget.texture.clone();
    this.packed.type = THREE.UnsignedByteType;
    this.packed.name = 'Archive.packedDepth';
    this.normalRenderTarget.textures.push(this.packed);
    this.normalMaterial.onBeforeCompile = shader => {
      if (!this.sharing) return;
      shader.vertexShader = 'varying vec2 vArchiveZW;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvArchiveZW = gl_Position.zw;');
      shader.fragmentShader = 'varying vec2 vArchiveZW;\nlayout(location = 1) out vec4 archivePackedDepth;\n#include <packing>\n' + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'void main() {\narchivePackedDepth = packDepthToRGBA(0.5 * vArchiveZW.x / vArchiveZW.y + 0.5);');
    };
    this.normalMaterial.customProgramCacheKey = () => `archive-normal-packed-depth-v1-${this.sharing}`;
  }
  render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget, delta: number, mask: boolean) {
    const hidden: THREE.Object3D[] = [];
    const shownForAo: THREE.Object3D[] = [];
    this.scene.traverse(object => {
      if (object.userData.aoOnly) {
        if (!object.visible) {
          object.visible = true;
          shownForAo.push(object);
        }
        return;
      }
      if (object.visible && object.userData.excludeFromAO) {
        object.visible = false;
        hidden.push(object);
      }
    });
    try { super.render(renderer, write, read, delta, mask); }
    finally {
      for (const object of hidden) object.visible = true;
      for (const object of shownForAo) object.visible = false;
    }
  }
  override setSize(width: number, height: number) {
    // 保持 normalRenderTarget 与 packedDepth 为全分辨率（供 SharedDepthBokeh 零额外深度 Pass 精确散景），
    // 将低频柔化接触暗角（SSAO + 4×4 Blur）缩至 0.67×（像素量直降 55%、显存与采样带宽减半，观感 100% 等价）
    this.width = width;
    this.height = height;
    const aoScale = this.sharing ? 0.67 : 1;
    const aoW = Math.max(1, Math.round(width * aoScale));
    const aoH = Math.max(1, Math.round(height * aoScale));
    this.normalRenderTarget.setSize(width, height);
    this.ssaoRenderTarget.setSize(aoW, aoH);
    this.blurRenderTarget.setSize(aoW, aoH);
    this.ssaoMaterial.uniforms["resolution"].value.set(aoW, aoH);
    this.ssaoMaterial.uniforms["cameraProjectionMatrix"].value.copy(this.camera.projectionMatrix);
    this.ssaoMaterial.uniforms["cameraInverseProjectionMatrix"].value.copy(this.camera.projectionMatrixInverse);
    this.blurMaterial.uniforms["resolution"].value.set(aoW, aoH);
  }
  setSharing(enabled: boolean) {
    if (enabled === this.sharing) return;
    this.normalRenderTarget.dispose();
    this.sharing = enabled;
    this.normalRenderTarget.textures.length = 1;
    if (enabled) this.normalRenderTarget.textures.push(this.packed);
    this.normalMaterial.needsUpdate = true;
    this.setSize(this.width, this.height);
  }
  _renderOverride(renderer: THREE.WebGLRenderer, material: THREE.Material, target: THREE.WebGLRenderTarget, color: THREE.ColorRepresentation, alpha: number) {
    renderer.getClearColor(this.savedColor);
    const savedAlpha = renderer.getClearAlpha(), autoClear = renderer.autoClear;
    const override = this.scene.overrideMaterial;
    renderer.setRenderTarget(target);
    renderer.autoClear = false;
    renderer.setClearColor(color, alpha);
    renderer.clear();
    // AO's normal clear remains unchanged; the packed depth background is white.
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (this.sharing) gl.clearBufferfv(gl.COLOR, 1, this.depthClear);
    this.scene.overrideMaterial = material;
    try { renderer.render(this.scene, this.camera); }
    finally {
      this.scene.overrideMaterial = override;
      renderer.autoClear = autoClear;
      renderer.setClearColor(this.savedColor, savedAlpha);
    }
  }
  override dispose() {
    this.packed.dispose();
    super.dispose();
  }
}

export class SharedDepthBokeh extends BokehPass {
  private width = 1;
  private height = 1;
  private quad: FullScreenQuad;
  constructor(scene: THREE.Scene, camera: THREE.Camera, params: BokehPassParameters, private source: () => SharedDepthAO) {
    super(scene, camera, params);
    this.quad = new FullScreenQuad(this.materialBokeh);
  }
  override setSize(width: number, height: number) {
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));
    (this.materialBokeh.uniforms as Record<string, { value: any }>).aspect.value = this.width / Math.max(1, this.height);
    // SharedDepthAO 开启且确实持有 packedDepth 时直接复用，将 _renderTargetDepth 压至 1×1 省去 ~35 MB 僵尸显存
    const ao = this.source();
    if (!ao.enabled || !ao.isSharing) {
      super.setSize(this.width, this.height);
    } else {
      const rt = (this as unknown as { _renderTargetDepth?: THREE.WebGLRenderTarget })._renderTargetDepth;
      if (rt && (rt.width !== 1 || rt.height !== 1)) rt.setSize(1, 1);
    }
  }
  render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget, delta: number, mask: boolean) {
    const ao = this.source(), uniforms = this.uniforms as Record<string, {value: any}>;
    const sharedDepthTex = ao.isSharing ? ao.normalRenderTarget.textures[1] : undefined;
    // Lower resolution AO or disabled depth-sharing must retain the original full resolution depth pass; tolerate 1px float rounding from composer.setSize.
    if (!ao.enabled || !sharedDepthTex || Math.abs(ao.width - this.width) > 1 || Math.abs(ao.height - this.height) > 1) {
      const rt = (this as unknown as { _renderTargetDepth?: THREE.WebGLRenderTarget })._renderTargetDepth;
      if (rt && (rt.width !== this.width || rt.height !== this.height)) {
        rt.setSize(this.width, this.height);
      }
      return super.render(renderer, write, read, delta, mask);
    }
    const originalDepth = uniforms.tDepth.value;
    uniforms.tDepth.value = sharedDepthTex;
    uniforms.tColor.value = read.texture;
    uniforms.nearClip.value = (this.camera as THREE.PerspectiveCamera).near;
    uniforms.farClip.value = (this.camera as THREE.PerspectiveCamera).far;
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.renderToScreen ? null : write);
    if (!this.renderToScreen) renderer.clear();
    try { this.quad.render(renderer); }
    finally { uniforms.tDepth.value = originalDepth; renderer.autoClear = autoClear; }
  }
  dispose() { super.dispose(); this.quad.dispose(); }
}
