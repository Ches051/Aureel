import * as THREE from "three";

const surfaces: Record<string, string> = {
  // 深海潮水模式下外壳统一为低饱和深海烟熏蓝黑 #1d2b38，轮毂保持象牙白
  Frosted_Polymer: "#1d2b38", Ivory_Edges: "#f4f0e6", Optical_Diffuser: "#141a1e",
  Titanium_Fasteners: "#c8d4de", Index_Inlay: "#d48a4e", Printed_Label: "#22323f",
  Subsurface_Optics: "#8aa1b0", Optical_Edges: "#b4c4cc", Carbon_Ink: "#b2c0c8",
};
/** Extend existing optical shaders; one float per instance avoids new meshes or passes. */
export function themeMaterial(material: THREE.Material, name: string, instanced = false, subduedIndex = { value: 0 }) {
  const amount = { value: 0 };
  // 贴了封面/图集的标签不参与暗色压暗：暗色主题下否则整张封面会被染成深色
  const mappedLabel =
    (name === "Printed_Label" || name === "Printed_Canvas") &&
    Boolean((material as THREE.MeshStandardMaterial).map);
  if (mappedLabel) return amount;
  const before = material.onBeforeCompile;
  const cache = material.customProgramCacheKey.bind(material)();
  const color = new THREE.Color(surfaces[name] ?? (name.includes("Orange") ? "#bb8850" : "#969f9f"));
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.rhineTheme = amount;
    shader.uniforms.rhineDarkSurface = { value: color };
    shader.uniforms.rhineSubduedIndex = subduedIndex;
    if (instanced) {
      shader.vertexShader = "attribute float archiveTheme; varying float vRhineTheme;\n" + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvRhineTheme = archiveTheme;");
      shader.fragmentShader = "varying float vRhineTheme;\n" + shader.fragmentShader;
    }
    shader.fragmentShader = "uniform float rhineTheme; uniform vec3 rhineDarkSurface; uniform float rhineSubduedIndex;\n" + shader.fragmentShader;
    const mix = instanced ? "vRhineTheme" : "rhineTheme";
    const printed = name === "Printed_Canvas";
    const anchor = printed ? "#include <opaque_fragment>" : "#include <roughnessmap_fragment>";
    const dark = printed
      ? "mix(vec3(0.023, 0.032, 0.037), vec3(0.78, 0.78, 0.71), 1.0 - smoothstep(0.12, 0.65, dot(diffuseColor.rgb, vec3(.2126,.7152,.0722))))"
      : name === "Frosted_Polymer" && !instanced
        ? "mix(rhineDarkSurface, vec3(0.92, 0.96, 0.97), glassRevealAtHeight(archiveClarity, vArchiveHeight))"
        : name === "Index_Inlay" ? "mix(rhineDarkSurface, vec3(0.030, 0.042, 0.048), rhineSubduedIndex)" : "rhineDarkSurface";
    const output = printed ? "outgoingLight" : "diffuseColor.rgb";
    shader.fragmentShader = shader.fragmentShader.replace(anchor, `${output} = mix(${output}, ${dark}, ${mix});\n${anchor}`);
  };
  material.customProgramCacheKey = () => `${cache}-rhine-theme-${name}-${instanced}`;
  return amount;
}

type Baseline = {
  background: THREE.Color;
  fog?: THREE.Color;
  intensity: number;
  exposure: number;
  lights: { light: THREE.Light; intensity: number }[];
  floor?: { material: THREE.MeshStandardMaterial; color: THREE.Color };
  lastAmount: number;
  lastExposure: number;
};
const scenes = new WeakMap<THREE.Scene, Baseline>();
const background = new THREE.Color("#0c1620"), floorColor = new THREE.Color("#11202e"), mistColor = new THREE.Color("#1a2f42");
const srgbA = { r: 0, g: 0, b: 0 };
const srgbB = { r: 0, g: 0, b: 0 };
/** 在 sRGB 感知空间做零分配颜色插值，确保 3D 背景与 2D CSS 遮罩亮度曲线严格一致（消除 Gamma 2.2 倒挂） */
function lerpColorSrgb(out: THREE.Color, from: THREE.Color, to: THREE.Color, t: number) {
  from.getRGB(srgbA, THREE.SRGBColorSpace);
  to.getRGB(srgbB, THREE.SRGBColorSpace);
  out.setRGB(
    srgbA.r + (srgbB.r - srgbA.r) * t,
    srgbA.g + (srgbB.g - srgbA.g) * t,
    srgbA.b + (srgbB.b - srgbA.b) * t,
    THREE.SRGBColorSpace,
  );
}
export function themeEnvironment(scene: THREE.Scene, renderer: THREE.WebGLRenderer, amount: number) {
  let baseline = scenes.get(scene);
  if (!baseline) {
    const lights: Baseline["lights"] = [];
    scene.traverse(object => { if (object instanceof THREE.Light) lights.push({ light: object, intensity: object.intensity }); });
    const floor = scene.getObjectByName("archive-floor") as THREE.Mesh | undefined;
    const material = floor?.material as THREE.MeshStandardMaterial | undefined;
    baseline = {
      background: (scene.background as THREE.Color).clone(),
      fog: scene.fog?.color.clone(),
      intensity: scene.environmentIntensity,
      exposure: renderer.toneMappingExposure,
      lights,
      floor: material ? { material, color: material.color.clone() } : undefined,
      lastAmount: -1,
      lastExposure: renderer.toneMappingExposure,
    };
    scenes.set(scene, baseline);
  }
  // 静止帧脏检查：跳过灯光遍历与色值插值，仅以 O(1) 复位基准曝光供节拍脉冲叠乘
  if (Math.abs(baseline.lastAmount - amount) < 1e-4) {
    renderer.toneMappingExposure = baseline.lastExposure;
    return;
  }
  baseline.lastAmount = amount;
  lerpColorSrgb(scene.background as THREE.Color, baseline.background, background, amount);
  if (scene.fog && baseline.fog) lerpColorSrgb(scene.fog.color, baseline.fog, mistColor, amount);
  if (baseline.floor) lerpColorSrgb(baseline.floor.material.color, baseline.floor.color, floorColor, amount);
  scene.environmentIntensity = THREE.MathUtils.lerp(baseline.intensity, .32, amount);
  baseline.lastExposure = THREE.MathUtils.lerp(baseline.exposure, .98, amount);
  renderer.toneMappingExposure = baseline.lastExposure;
  for (const { light, intensity } of baseline.lights) light.intensity = intensity * (1 - .35 * amount);
}
