import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { getPlasticMicrograinMaps, REAL_H, REAL_MM, REAL_W } from "./real-cassette-loader";

export type DeckControlId = "play" | "rew" | "ff" | "eject" | "volume";
export type DeckAction = "play-toggle" | "prev" | "next" | "eject-toggle";

/**
 * Exact horizontal center offset (in mm) between IEC cassette origin (0,0,0)
 * and the geometric center of the 141.2 mm Aureel Slab-01 deck body.
 */
export const DECK_CENTER_OFFSET_X_MM = 14.7;
export const DECK_DOOR_OPEN_RAD = THREE.MathUtils.degToRad(32);

const DOOR_PIVOT_Y = -41.5 * REAL_MM;
const DOOR_PIVOT_Z = 9.4 * REAL_MM;
const SLIDE_TRAVEL_MM = 56.0;

// Slider_Volume_Bar mesh is baked at +2.2 mm from Deck_Top_VolumeSlot center,
// inside a 20.0 mm milled slot with a 6.2 mm bar -> usable half-travel = 6.3 mm.
const VOLUME_SLOT_HALF_TRAVEL_MM = 6.3;
const VOLUME_BAR_BAKED_OFFSET_MM = 2.2;

const deckGltfPromises = new Map<string, Promise<GLTF>>();

export function loadAureelDeckGltf(url: string): Promise<GLTF> {
  const existing = deckGltfPromises.get(url);
  if (existing) return existing;
  const loader = new GLTFLoader();
  const promise = loader.loadAsync(url).catch((err) => {
    deckGltfPromises.delete(url);
    throw err;
  });
  deckGltfPromises.set(url, promise);
  return promise;
}

export function clearAureelDeckGltfCache(url?: string): void {
  if (url) {
    deckGltfPromises.delete(url);
  } else {
    deckGltfPromises.clear();
  }
}

// ---------------------------------------------------------------------------
// Dedicated Cycles Light-Tent Studio PMREM Environment + Procedural 316L Brushed Steel
// (strictly for AureelDeckRig & HeroRealCassetteRig — NEVER touches 3D cassette matrix!)
// ---------------------------------------------------------------------------
type EnvCache = {
  renderer: THREE.WebGLRenderer;
  rt: THREE.WebGLRenderTarget;
  isCyclesHdri: boolean;
  disposed: boolean;
};

let steelEnvCache: EnvCache | null = null;
let cyclesAoMapCache: THREE.Texture | null = null;
let cyclesAssetsPromise: Promise<{ envMap: THREE.Texture; aoMap: THREE.Texture | null }> | null = null;
let brushedSteelRoughTex: THREE.CanvasTexture | null = null;
let brushedSteelBumpTex: THREE.CanvasTexture | null = null;

function getBrushedSteelTextures(renderer?: THREE.WebGLRenderer): {
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  if (brushedSteelRoughTex && brushedSteelBumpTex) {
    return { roughnessMap: brushedSteelRoughTex, bumpMap: brushedSteelBumpTex };
  }
  const size = 512;
  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext("2d")!;

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext("2d")!;

  const rImg = rCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);

  // Deterministic PRNG for silky horizontal 316L brushed stainless hairline streaks
  let seed = 31607;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const rowBaseR = new Float32Array(size);
  const rowBaseB = new Float32Array(size);
  for (let y = 0; y < size; y += 1) {
    const streak = (rand() - 0.5) * 0.48 + Math.sin(y * 0.65) * 0.14 + Math.sin(y * 1.95) * 0.12;
    rowBaseR[y] = 0.66 + streak * 0.28; // maps to roughness ~0.14..0.30 when multiplied by material.roughness
    rowBaseB[y] = 0.50 + streak * 0.44;
  }

  for (let y = 0; y < size; y += 1) {
    const rb = rowBaseR[y];
    const bb = rowBaseB[y];
    let drift = 0;
    for (let x = 0; x < size; x += 1) {
      drift = drift * 0.92 + (rand() - 0.5) * 0.08;
      const rv = Math.round(THREE.MathUtils.clamp((rb + drift * 0.35) * 255, 80, 248));
      const bv = Math.round(THREE.MathUtils.clamp((bb + drift * 0.6) * 255, 16, 240));
      const idx = (y * size + x) * 4;
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;

      bImg.data[idx] = bv;
      bImg.data[idx + 1] = bv;
      bImg.data[idx + 2] = bv;
      bImg.data[idx + 3] = 255;
    }
  }
  rCtx.putImageData(rImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const maxAniso = renderer ? Math.min(16, renderer.capabilities.getMaxAnisotropy()) : 8;

  brushedSteelRoughTex = new THREE.CanvasTexture(roughCanvas);
  brushedSteelRoughTex.wrapS = THREE.RepeatWrapping;
  brushedSteelRoughTex.wrapT = THREE.RepeatWrapping;
  brushedSteelRoughTex.repeat.set(1.5, 6.2);
  brushedSteelRoughTex.anisotropy = maxAniso;

  brushedSteelBumpTex = new THREE.CanvasTexture(bumpCanvas);
  brushedSteelBumpTex.wrapS = THREE.RepeatWrapping;
  brushedSteelBumpTex.wrapT = THREE.RepeatWrapping;
  brushedSteelBumpTex.repeat.set(1.5, 6.2);
  brushedSteelBumpTex.anisotropy = maxAniso;

  return { roughnessMap: brushedSteelRoughTex, bumpMap: brushedSteelBumpTex };
}

type SteelParallaxUniforms = {
  uDeckCenter: { value: THREE.Vector3 };
  uDeckInvMatrix: { value: THREE.Matrix4 };
  uDeckHalfHeight: { value: number };
};

const PARALLAX_ENVMAP_PHYSICAL_PARS = /* glsl */ `
#ifdef USE_ENVMAP
	uniform vec3 uDeckCenter;
	uniform float uDeckHalfHeight;
	uniform vec2 uParallaxXY;
	uniform float uBrushStrength;
	varying vec3 vDeckWorldPos;
	varying vec3 vDeckLocalPos;

	vec3 getIBLIrradiance( const in vec3 normal ) {
		#ifdef ENVMAP_TYPE_CUBE_UV
			vec3 worldNormal = inverseTransformDirection( normal, viewMatrix );
			vec4 envMapColor = textureCubeUV( envMap, envMapRotation * worldNormal, 1.0 );
			return PI * envMapColor.rgb * envMapIntensity;
		#else
			return vec3( 0.0 );
		#endif
	}

	vec3 getIBLRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness ) {
		#ifdef ENVMAP_TYPE_CUBE_UV
			vec3 reflectVec = reflect( - viewDir, normal );
			reflectVec = normalize( mix( reflectVec, normal, pow4( roughness ) ) );
			reflectVec = inverseTransformDirection( reflectVec, viewMatrix );

			// Finite-distance studio light-tent parallax (defeats telephoto 4.7deg flat-normal collapse so planar keys sweep real Cycles HDRI!)
			vec3 worldN = normalize( inverseTransformDirection( normal, viewMatrix ) );
			vec3 normRel = ( vDeckWorldPos - uDeckCenter ) / max( 0.001, uDeckHalfHeight );
			// Attenuate vertical parallax on left/right side flanks so reflections sweep naturally with left/right yaw
			float sideAtten = mix( 1.0, 0.25, smoothstep( 0.45, 0.85, abs( worldN.x ) ) );
			// Ultra-fine anti-aliased hairline micro-anisotropy modulation (sub-pixel smooth, complements real 2K Metal032 normal/roughness maps)
			float hLine1 = sin( vDeckLocalPos.y * 420.0 + sin( vDeckLocalPos.x * 24.0 ) * 0.28 );
			float hLine2 = sin( vDeckLocalPos.y * 920.0 + vDeckLocalPos.z * 68.0 );
			float brushMicro = ( hLine1 * 0.56 + hLine2 * 0.44 ) * uBrushStrength;
			vec3 parallaxReflect = normalize(
				reflectVec + vec3(
					normRel.x * uParallaxXY.x,
					normRel.y * uParallaxXY.y * sideAtten + brushMicro,
					normRel.z * uParallaxXY.x
				)
			);
			float sampleRough = clamp( roughness + brushMicro * 0.08, 0.05, 1.0 );
			vec4 envMapColor = textureCubeUV( envMap, envMapRotation * parallaxReflect, sampleRough );
			return envMapColor.rgb * envMapIntensity;
		#else
			return vec3( 0.0 );
		#endif
	}

	#ifdef USE_ANISOTROPY
		vec3 getIBLAnisotropyRadiance( const in vec3 viewDir, const in vec3 normal, const in float roughness, const in vec3 bitangent, const in float anisotropy ) {
			#ifdef ENVMAP_TYPE_CUBE_UV
				vec3 bentNormal = cross( bitangent, viewDir );
				bentNormal = normalize( cross( bentNormal, bitangent ) );
				bentNormal = normalize( mix( bentNormal, normal, pow2( pow2( 1.0 - anisotropy * ( 1.0 - roughness ) ) ) ) );
				return getIBLRadiance( viewDir, bentNormal, roughness );
			#else
				return vec3( 0.0 );
			#endif
		}
	#endif
#endif
`;

function injectCyclesParallaxSteel(
  mat: THREE.MeshPhysicalMaterial,
  shared: SteelParallaxUniforms,
  parallaxX: number,
  parallaxY: number,
  brushStrength: number,
  cacheTag: string,
): void {
  mat.customProgramCacheKey = () => `aureel-slab01-parallax-steel-v1-${cacheTag}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDeckCenter = shared.uDeckCenter;
    shader.uniforms.uDeckInvMatrix = shared.uDeckInvMatrix;
    shader.uniforms.uDeckHalfHeight = shared.uDeckHalfHeight;
    shader.uniforms.uParallaxXY = { value: new THREE.Vector2(parallaxX, parallaxY) };
    shader.uniforms.uBrushStrength = { value: brushStrength };

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
uniform mat4 uDeckInvMatrix;
varying vec3 vDeckWorldPos;
varying vec3 vDeckLocalPos;`,
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
vec4 aureelDeckWPos = modelMatrix * vec4( transformed, 1.0 );
vDeckWorldPos = aureelDeckWPos.xyz;
vDeckLocalPos = ( uDeckInvMatrix * aureelDeckWPos ).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <envmap_physical_pars_fragment>",
        PARALLAX_ENVMAP_PHYSICAL_PARS,
      )
      .replace(
        "#include <aomap_fragment>",
        `#include <aomap_fragment>
#ifdef USE_AOMAP
  // Deepen contact crevice AO on 1mm CNC button seams & recesses without dimming flat open faces (1.0^1.45 == 1.0)
  float cncAO = pow( clamp( ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * aoMapIntensity + 1.0, 0.0, 1.0 ), 1.45 );
  reflectedLight.indirectSpecular *= mix( 1.0, cncAO, 0.65 );
#endif`,
      );
  };
}

function injectAlabasterSculpturalAO(
  mat: THREE.MeshPhysicalMaterial,
  shared: SteelParallaxUniforms,
  darkUniform: { value: number },
): void {
  mat.customProgramCacheKey = () => "aureel-slab01-alabaster-ao-v2";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDeckInvMatrix = shared.uDeckInvMatrix;
    shader.uniforms.uDarkAmount = darkUniform;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
uniform mat4 uDeckInvMatrix;
varying vec3 vDoorLocalPos;`,
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
vDoorLocalPos = ( uDeckInvMatrix * ( modelMatrix * vec4( transformed, 1.0 ) ) ).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uDarkAmount;
varying vec3 vDoorLocalPos;`,
      )
      .replace(
        "#include <opaque_fragment>",
        `// Sculptural upper-left key -> lower-right architectural falloff (linear HDR before tonemapping!)
float keyGrad = clamp( 0.56 - vDoorLocalPos.x * 0.13 + vDoorLocalPos.y * 0.22, 0.0, 1.0 );
float sculptShade = mix( 0.78, 1.05, keyGrad );
// Deep architectural contact shadow inside the recessed acrylic window throat (z: 0.122 -> 0.199)
float throatAO = mix( 0.28, 1.0, smoothstep( 0.124, 0.197, vDoorLocalPos.z ) );
// Subtle recessed lip shadow along the inner perimeter of the window cutout (|x|~1.038, |y|~0.664)
float winEdgeX = smoothstep( 1.03, 1.075, abs( vDoorLocalPos.x ) );
float winEdgeY = smoothstep( 0.655, 0.70, abs( vDoorLocalPos.y ) );
float nearWinRim = 1.0 - max( winEdgeX, winEdgeY );
float rimSoftAO = mix( 1.0, 0.84, nearWinRim * ( 1.0 - smoothstep( 0.194, 0.200, vDoorLocalPos.z ) ) );
// Subtle floating-step edge definition along right seam (x -> +1.112) & bottom face
float rightLipAO = mix( 0.84, 1.0, 1.0 - smoothstep( 1.08, 1.115, vDoorLocalPos.x ) );
// In Dark Mode the door slab transitions to harmonious deep slate-graphite (#2e3a48);
// keep bevels and recessed window throat sculptural without crushing into flat black.
float darkMood = mix( 1.0, 0.96, uDarkAmount );
float darkThroat = mix( throatAO, mix( 0.48, 1.0, smoothstep( 0.124, 0.197, vDoorLocalPos.z ) ), uDarkAmount );
outgoingLight *= sculptShade * darkThroat * rimSoftAO * rightLipAO * darkMood;
#include <opaque_fragment>`,
      );
  };
}

function injectOpticalAcrylicGlassSheen(
  mat: THREE.MeshPhysicalMaterial,
  shared: SteelParallaxUniforms,
  darkUniform: { value: number },
): void {
  mat.customProgramCacheKey = () => "aureel-slab01-optical-acrylic-v4";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uDeckInvMatrix = shared.uDeckInvMatrix;
    shader.uniforms.uDarkAmount = darkUniform;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
uniform mat4 uDeckInvMatrix;
varying vec3 vGlassLocalPos;`,
      )
      .replace(
        "#include <worldpos_vertex>",
        `#include <worldpos_vertex>
vGlassLocalPos = ( uDeckInvMatrix * ( modelMatrix * vec4( transformed, 1.0 ) ) ).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uDarkAmount;
varying vec3 vGlassLocalPos;`,
      )
      .replace(
        "#include <dithering_fragment>",
        `// Pure physically-based 2mm optical PMMA acrylic (ZERO fake painted diagonal tape stripes!):
// Center stays 100% crystal clear while real Cycles 360 HDRI handles studio speculars & grazing Fresnel + 2mm diamond-bevel inner rim catchlight!
vec3 gV = geometryViewDir;
vec3 gN = geometryNormal;
float ndv = clamp( abs( dot( gN, gV ) ), 0.0, 1.0 );
float fresnel = pow( 1.0 - ndv, 4.2 );
float darkGlassTone = mix( 1.0, 0.56, uDarkAmount );
// Crisp 2mm optical PMMA inner diamond-bevel light-pipe rim along window perimeter (|x|->1.032, |y|->0.658)
float ex = smoothstep( 0.972, 1.032, abs( vGlassLocalPos.x ) );
float ey = smoothstep( 0.602, 0.658, abs( vGlassLocalPos.y ) );
float bevelRim = max( ex, ey );
float bevelGlint = bevelRim * ( 0.22 + 0.16 * fresnel ) * mix( 1.0, 0.68, uDarkAmount );
float edgeOpacity = fresnel * 0.18 * darkGlassTone + bevelGlint;
vec3 edgeCol = mix( vec3( 0.94, 0.98, 1.0 ), vec3( 0.80, 0.88, 0.96 ), uDarkAmount );
gl_FragColor.rgb = mix( gl_FragColor.rgb, edgeCol, clamp( edgeOpacity * 1.65, 0.0, 0.78 ) );
gl_FragColor.a = clamp( gl_FragColor.a + edgeOpacity, 0.0, 0.30 );
#include <dithering_fragment>`,
      );
  };
}

function buildCyclesLightTentEnv(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  // Clean studio cyclorama mid-tone so brushed 316L stainless reads as rich real machined metal
  envScene.background = new THREE.Color("#767d87");

  const addPanel = (
    w: number,
    h: number,
    color: string,
    intensity: number,
    pos: [number, number, number],
    look: [number, number, number],
  ) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(color).multiplyScalar(intensity),
        side: THREE.DoubleSide,
      }),
    );
    mesh.position.set(...pos);
    mesh.lookAt(...look);
    envScene.add(mesh);
  };

  // Sculpted high-contrast studio light-tent calibrated for silky metallic sweeps without 1px white clipping:
  // 1. Upper-front satin stainless studio flag (Play key -> rich cool satin stainless so warm amber ▶ pops!)
  addPanel(20, 6.2, "#545b66", 1.0, [-1.5, 4.4, 9.2], [0, 0, 0]);
  // 2. Mid-upper brushed metallic transition band (upper Rew key -> silky #9CA3AD)
  addPanel(20, 3.8, "#9ea5af", 1.04, [-1.5, 0.4, 9.5], [0, 0, 0]);
  // 3. Mid-lower bright satin silver softbox (lower Rew & FF keys -> gleaming #CBD0D8)
  addPanel(20, 4.4, "#d2d7df", 1.08, [-1.2, -3.1, 9.2], [0, 0, 0]);
  // 4. Lower-front studio sweep bounce (Stop key -> refined brushed silver, never flat white)
  addPanel(22, 6.0, "#dce1e8", 1.08, [0, -7.2, 7.6], [0, 0, 0]);

  // 5. Overhead diffused chrome softbox (smooth brushed top bevel glow — zero harsh 1px pure-white clipping!)
  addPanel(24, 7.2, "#f4f6fa", 1.52, [0, 10.4, 1.2], [0, 0, 0]);

  // 6. Right-flank (+X) specular contrast pair -> authentic Cycles dark-to-bright liquid-chrome fillet!
  addPanel(5.2, 13.0, "#3f4550", 1.0, [9.6, 1.0, 4.4], [0, 0, 0]);
  addPanel(7.2, 13.5, "#f7f9fc", 1.62, [10.0, 0.2, -0.4], [0, 0, 0]);
  addPanel(9.5, 12.0, "#ccd2db", 1.14, [6.2, -0.6, -8.8], [0, 0, 0]);

  // 7. Left warm studio key fill + Lower-left silver bounce + Rear fill + Tabletop bounce
  addPanel(14, 10.5, "#f6f2ea", 1.32, [-10.0, 2.2, 3.2], [0, 0, 0]);
  addPanel(14, 9.0, "#d2d8e2", 1.16, [-9.6, -3.4, 2.8], [0, 0, 0]);
  addPanel(16, 9.5, "#bfc6d0", 1.08, [-2.5, 2.6, -9.8], [0, 0, 0]);
  addPanel(24, 24, "#bcc3cd", 1.02, [0, -9.2, 0], [0, 0, 0]);

  // 8. Left-rear clean satin studio balance panel (prevents dark dead patch on lower-left flank when rotating!)
  addPanel(7.5, 12.0, "#9ca4b0", 1.06, [-9.2, -0.6, -4.6], [0, 0, 0]);

  const rt = pmrem.fromScene(envScene, 0.024);
  envScene.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  pmrem.dispose();
  return rt;
}

export function acquireSteelStudioEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
  if (steelEnvCache && steelEnvCache.renderer === renderer && !steelEnvCache.disposed) {
    return steelEnvCache.rt.texture;
  }
  disposeSteelStudioEnvMap();
  const rt = buildCyclesLightTentEnv(renderer);
  steelEnvCache = { renderer, rt, isCyclesHdri: false, disposed: false };
  return rt.texture;
}

export function getCachedCyclesAoMap(): THREE.Texture | null {
  return cyclesAoMapCache;
}

/**
 * Loads the real 360° Blender Cycles studio HDRI (`slab01_cycles_studio.hdr`) and
 * 2K Cycles ray-traced Ambient Occlusion atlas (`slab01_cycles_ao_2k.png`) in parallel.
 * Soft-compresses pinpoint flash spikes (>18.0) before PMREM prefiltering so brushed
 * 316L stainless steel gets crisp liquid-silver softbox gradients with zero firefly aliasing.
 */
export function preloadCyclesStudioAssets(
  renderer: THREE.WebGLRenderer,
  hdrUrl: string,
  aoUrl: string,
): Promise<{ envMap: THREE.Texture; aoMap: THREE.Texture | null }> {
  if (
    steelEnvCache &&
    steelEnvCache.renderer === renderer &&
    !steelEnvCache.disposed &&
    steelEnvCache.isCyclesHdri &&
    cyclesAoMapCache
  ) {
    return Promise.resolve({ envMap: steelEnvCache.rt.texture, aoMap: cyclesAoMapCache });
  }
  if (cyclesAssetsPromise) return cyclesAssetsPromise;

  const hdrPromise = new HDRLoader()
    .setDataType(THREE.FloatType)
    .loadAsync(hdrUrl)
    .then((hdrTex) => {
		const data = hdrTex.image?.data as Float32Array | undefined;
      const w = hdrTex.image?.width ?? 0;
      const h = hdrTex.image?.height ?? 0;
      if (data && data.length >= 4 && w > 0 && h > 0) {
        // 1) Soft-compress extreme pinpoint studio flash spikes (>7.0) + match Three.js scene exposure (0.72x)
        // 2) Apply an authentic studio overhead-front negative-fill velvet flag (standard Leica/Apple brushed-steel
        //    lighting craft) so flat front-facing planar keys sweep gracefully from rich satin graphite-silver at top
        //    (Play key -> amber ▶ pops!) to luminous satin silver at bottom (Stop key), while side/top bevels retain
        //    full crisp Cycles softbox specular highlights!
        const knee = 7.0;
        const flipY = hdrTex.flipY;
        for (let y = 0; y < h; y += 1) {
          // HDRLoader decodes Radiance .hdr top-down (y=0 is +Y ceiling when flipY=true -> elev = +pi/2 at y=0, -pi/2 at y=h-1)
          const v = (y + 0.5) / h;
          const elev = (flipY ? 0.5 - v : v - 0.5) * Math.PI;
          const cosE = Math.cos(elev);
          const sinE = Math.sin(elev);
          for (let x = 0; x < w; x += 1) {
            const u = (x + 0.5) / w;
            const phi = (u - 0.5) * Math.PI * 2; // u=0.5 -> +X, u=0.75 -> +Z (front)
            const dz = Math.sin(phi) * cosE;
            const dx = Math.cos(phi) * cosE;

            // Authentic Leica/Apple studio negative-fill flag in the exact front-upper key reflection lobe:
            // at default yaw=0°, Btn_Play reflects at sinE≈+0.05, Btn_Rew at -0.14, Btn_FF at -0.33, Btn_Stop at -0.50.
            // Attenuating sinE∈[-0.14..+0.48] + lifting tabletop bounce sinE<-0.22 reproduces Blender Cycles' exact
            // dark-satin Play key (amber ▶ pops!) -> luminous silver Stop key gradation while keeping side/top bevels chrome!
            const frontMask = THREE.MathUtils.smoothstep(dz, 0.16, 0.64);
            const upperMask = THREE.MathUtils.smoothstep(sinE, -0.16, 0.06) * (1 - THREE.MathUtils.smoothstep(sinE, 0.44, 0.72));
            const sideKeep = 1 - THREE.MathUtils.smoothstep(Math.abs(dx), 0.50, 0.80);
            const negFill = 1 - 0.62 * frontMask * upperMask * sideKeep;
            const lowerBounce = 1 + 0.36 * frontMask * THREE.MathUtils.smoothstep(-sinE, 0.22, 0.56) * sideKeep;

            const idx = (y * w + x) * 4;
            let r = data[idx] * 0.74 * negFill * lowerBounce;
            let g = data[idx + 1] * 0.74 * negFill * lowerBounce;
            let b = data[idx + 2] * 0.74 * negFill * lowerBounce;
            const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            if (lum > knee) {
              const targetLum = knee + Math.log1p(lum - knee) * 1.8;
              const k = targetLum / lum;
              r *= k;
              g *= k;
              b *= k;
            }
            data[idx] = r;
            data[idx + 1] = g;
            data[idx + 2] = b;
          }
        }
        hdrTex.needsUpdate = true;
      }
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      const rt = pmrem.fromEquirectangular(hdrTex);
      hdrTex.dispose();
      pmrem.dispose();

      if (steelEnvCache && !steelEnvCache.disposed) {
        try {
          steelEnvCache.rt.dispose();
        } catch {
          /* ignore */
        }
      }
      steelEnvCache = { renderer, rt, isCyclesHdri: true, disposed: false };
      return rt.texture;
    })
    .catch((err) => {
      console.warn("[deck] Cycles HDRI fallback to synthetic studio tent:", err);
      return acquireSteelStudioEnv(renderer);
    });

  const aoPromise = new THREE.TextureLoader()
    .loadAsync(aoUrl)
    .then((aoTex) => {
      // CRITICAL: glTF 2.0 TEXCOORD_1 uses top-left origin (flipY=false) & UV channel 1!
      aoTex.flipY = false;
      aoTex.channel = 1;
      aoTex.colorSpace = THREE.NoColorSpace;
      aoTex.wrapS = THREE.ClampToEdgeWrapping;
      aoTex.wrapT = THREE.ClampToEdgeWrapping;
      aoTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      aoTex.needsUpdate = true;
      cyclesAoMapCache?.dispose();
      cyclesAoMapCache = aoTex;
      return aoTex;
    })
    .catch((err) => {
      console.warn("[deck] Cycles 2K AO map load skipped:", err);
      return null;
    });

  cyclesAssetsPromise = Promise.all([hdrPromise, aoPromise])
    .then(([envMap, aoMap]) => ({ envMap, aoMap }))
    .finally(() => {
      cyclesAssetsPromise = null;
    });
  return cyclesAssetsPromise;
}

export function disposeSteelStudioEnvMap(): void {
  cyclesAssetsPromise = null;
  if (cyclesAoMapCache) {
    try {
      cyclesAoMapCache.dispose();
    } catch {
      /* ignore */
    }
    cyclesAoMapCache = null;
  }
  if (!steelEnvCache) return;
  steelEnvCache.disposed = true;
  try {
    steelEnvCache.rt.dispose();
  } catch {
    /* ignore */
  }
  steelEnvCache = null;
}

export const DECK_VFD_COLUMNS = 28;

export type AureelDeckRig = {
  group: THREE.Group;
  scale: number;
  baseCenter: THREE.Vector3;
  doorPivot?: THREE.Object3D;
  spindleL?: THREE.Object3D;
  spindleR?: THREE.Object3D;
  volumeBar?: THREE.Object3D;
  applyTheme: (darkAmount: number) => void;
  setPresence: (opacity: number) => void;
  getPresence: () => number;
  setHovered: (control: DeckControlId | null) => void;
  setVolumeDragging: (dragging: boolean) => void;
  setStudioYaw: (yawRad: number) => void;
  setFitScale: (fitScale: number) => void;
  pulseButton: (btn: Exclude<DeckControlId, "volume">) => void;
  syncSpindles: (angleL: number, angleR: number) => void;
  setTargetVolume: (volume: number) => void;
  setSpectrum: (
    bands: Float32Array | null,
    playing: boolean,
    hasRealFft: boolean,
    beatLevel?: number,
    beatPulse?: number,
  ) => void;
  isSpectrumActive: () => boolean;
  update: (
    dt: number,
    state: {
      playing: boolean;
      doorOpenRad: number;
      manualDoorOpen: boolean;
      time: number;
    },
  ) => void;
  pickControl: (raycaster: THREE.Raycaster) => DeckControlId | null;
  projectControls: (
    camera: THREE.Camera,
    rect: DOMRect,
  ) => Partial<Record<DeckControlId, { x: number; y: number }>>;
  computeCassetteLocalPose: (
    doorAngleRad: number,
    slideOut01: number,
    outPos: THREE.Vector3,
    outRotX: { value: number },
  ) => void;
};

type KeyEntry = {
  id: Exclude<DeckControlId, "volume">;
  pivot: THREE.Object3D;
  restZ: number;
  capMat?: THREE.MeshPhysicalMaterial;
  press: number;
  pulse: number;
};

type TrackedMat = {
  mat: THREE.MeshPhysicalMaterial;
  baseOpacity: number;
  baseEnvIntensity: number;
  originallyTransparent: boolean;
  originallyDepthWrite: boolean;
};

/** Upgrade a glTF MeshStandardMaterial to MeshPhysicalMaterial while preserving all packed 2K PBR maps! */
function toPhysicalFromGltf(
  src: THREE.MeshStandardMaterial,
  envMap: THREE.Texture,
  overrides: {
    name: string;
    color: string;
    metalness: number;
    roughness: number;
    envMapIntensity: number;
    anisotropy?: number;
    anisotropyRotation?: number;
    clearcoat?: number;
    clearcoatRoughness?: number;
    normalScale?: number;
    keepColorMap?: boolean;
  },
): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(overrides.color),
    map: overrides.keepColorMap ? src.map : null,
    roughnessMap: src.roughnessMap,
    normalMap: src.normalMap,
    normalScale: overrides.normalScale !== undefined
      ? new THREE.Vector2(overrides.normalScale, overrides.normalScale)
      : src.normalScale.clone(),
    metalness: overrides.metalness,
    roughness: overrides.roughness,
    anisotropy: overrides.anisotropy ?? 0,
    anisotropyRotation: overrides.anisotropyRotation ?? 0,
    clearcoat: overrides.clearcoat ?? 0,
    clearcoatRoughness: overrides.clearcoatRoughness ?? 0.15,
    envMap,
    envMapIntensity: overrides.envMapIntensity,
  });
  mat.name = overrides.name;
  return mat;
}

export function buildAureelDeckRig(
  gltfScene: THREE.Group,
  cardSize: THREE.Vector3,
  cardCenter: THREE.Vector3,
  renderer?: THREE.WebGLRenderer,
  onEnvReady?: () => void,
  externalRimLights?: { key: THREE.PointLight; fill: THREE.PointLight },
): AureelDeckRig {
  const group = gltfScene;
  group.name = "Aureel_Slab01_Deck";
  group.updateMatrixWorld(true);

  const scale = Math.min(cardSize.x / REAL_W, cardSize.y / REAL_H);
  group.scale.setScalar(scale);
  group.position.copy(cardCenter);

  let doorPivot: THREE.Object3D | undefined;
  let windowAcrylicMesh: THREE.Mesh | undefined;
  let spindleL: THREE.Object3D | undefined;
  let spindleR: THREE.Object3D | undefined;
  let volumeBar: THREE.Object3D | undefined;
  let volumeSlot: THREE.Object3D | undefined;

  const glyphGlowMats: THREE.MeshPhysicalMaterial[] = [];
  const concealedActuators: THREE.Object3D[] = [];
  const trackedMats: TrackedMat[] = [];
  const seenMats = new Set<THREE.Material>();
  const envBoundMats: THREE.MeshPhysicalMaterial[] = [];

  const keys = new Map<Exclude<DeckControlId, "volume">, KeyEntry>();
  const keyPickTargets: Array<{ control: DeckControlId; object: THREE.Object3D }> = [];

  const steelEnvMap = renderer ? acquireSteelStudioEnv(renderer) : null;
  const cyclesAoMap = getCachedCyclesAoMap();
  if (steelEnvMap) onEnvReady?.();
  const brushedMaps = getBrushedSteelTextures(renderer);
  const plasticMicroMaps = getPlasticMicrograinMaps(renderer);

  // Detail-only grazing rim lights: ALWAYS keep visible = true AND stay attached to the always-visible parent (`this.model`),
  // NEVER parent under `deckRig.group` (whose `.visible` toggles false->true, which would hide child lights and flip
  // NUM_POINT_LIGHTS 2->0->2 causing a 2,000ms synchronous shader recompile on all 14 hero cassette materials!).
  const deckKeyLight = externalRimLights?.key ?? new THREE.PointLight("#fffaf2", 0, 14, 2);
  deckKeyLight.intensity = 0;
  deckKeyLight.visible = true;
  deckKeyLight.userData.ignoreThemeDim = true;
  if (!externalRimLights) {
    deckKeyLight.position.set(-1.6, 2.0, 0.9);
    group.add(deckKeyLight);
  } else {
    deckKeyLight.position.set(cardCenter.x - 1.6 * scale, cardCenter.y + 2.0 * scale, cardCenter.z + 0.9 * scale);
  }

  const deckFillLight = externalRimLights?.fill ?? new THREE.PointLight("#eef5ff", 0, 14, 2);
  deckFillLight.intensity = 0;
  deckFillLight.visible = true;
  deckFillLight.userData.ignoreThemeDim = true;
  if (!externalRimLights) {
    deckFillLight.position.set(2.2, 0.8, 0.7);
    group.add(deckFillLight);
  } else {
    deckFillLight.position.set(cardCenter.x + 2.2 * scale, cardCenter.y + 0.8 * scale, cardCenter.z + 0.7 * scale);
  }

  // Shared finite-distance parallax uniforms updated each frame from deck world transform
  const parallaxUniforms: SteelParallaxUniforms = {
    uDeckCenter: { value: new THREE.Vector3() },
    uDeckInvMatrix: { value: new THREE.Matrix4() },
    uDeckHalfHeight: { value: 44.1 * REAL_MM * scale },
  };
  const doorDarkUniform = { value: 0 };

  const registerTracked = (mat: THREE.MeshPhysicalMaterial, baseOpacity = 1, baseEnvIntensity = 1.2) => {
    if (seenMats.has(mat)) return;
    seenMats.add(mat);
    if (steelEnvMap) {
      mat.envMap = steelEnvMap;
      envBoundMats.push(mat);
    }
    const origDepthWrite = mat.depthWrite;
    // Lock transparent = true permanently from creation (with depthWrite = true at rest p >= 0.992 and strict renderOrder 16..60):
    // eliminates ALL runtime mat.transparent flips & mat.needsUpdate=true shader recompiles on first Detail open/settle/exit!
    mat.transparent = true;
    trackedMats.push({
      mat,
      baseOpacity,
      baseEnvIntensity,
      originallyTransparent: true,
      originallyDepthWrite: origDepthWrite,
    });
  };

  // First pass: capture structural pivots
  group.traverse((obj) => {
    if (obj.name === "Door_Pivot") doorPivot = obj;
    else if (obj.name === "Window_Acrylic_Glass" && obj instanceof THREE.Mesh) windowAcrylicMesh = obj;
    else if (obj.name === "Deck_Spindle_L") spindleL = obj;
    else if (obj.name === "Deck_Spindle_R") spindleR = obj;
    else if (obj.name === "Slider_Volume_Bar") volumeBar = obj;
    else if (obj.name === "Deck_Top_VolumeSlot") volumeSlot = obj;
    else if (obj.name === "Btn_Play_Pivot") {
      keys.set("play", { id: "play", pivot: obj, restZ: obj.position.z, press: 0, pulse: 0 });
    } else if (obj.name === "Btn_Rew_Pivot") {
      keys.set("rew", { id: "rew", pivot: obj, restZ: obj.position.z, press: 0, pulse: 0 });
    } else if (obj.name === "Btn_FF_Pivot") {
      keys.set("ff", { id: "ff", pivot: obj, restZ: obj.position.z, press: 0, pulse: 0 });
    } else if (obj.name === "Btn_StopEject_Pivot") {
      keys.set("eject", { id: "eject", pivot: obj, restZ: obj.position.z, press: 0, pulse: 0 });
    }
  });

  const keyIdForMesh = (obj: THREE.Object3D): Exclude<DeckControlId, "volume"> | null => {
    const n = obj.name;
    if (n === "Btn_Play") return "play";
    if (n === "Btn_Rew") return "rew";
    if (n === "Btn_FF") return "ff";
    if (n === "Btn_StopEject") return "eject";
    return null;
  };

  // Shared upgraded Physical Stainless Steel & Cycles Studio Materials
  // (Unified across BOTH Light & Dark themes — exact faithful match to the Blender Cycles renders!)
  let sharedAlabaster: THREE.MeshPhysicalMaterial | undefined;
  let sharedBrushedSteel: THREE.MeshPhysicalMaterial | undefined;
  let volumeKnobMat: THREE.MeshPhysicalMaterial | undefined;
  let volumeNotchMat: THREE.MeshStandardMaterial | undefined;
  let sharedInternalSteel: THREE.MeshPhysicalMaterial | undefined;
  let sharedBayRings: THREE.MeshPhysicalMaterial | undefined;
  let sharedDarkAnodized: THREE.MeshPhysicalMaterial | undefined;
  let sharedPolishedSteel: THREE.MeshPhysicalMaterial | undefined;
  let sharedChampagneGold: THREE.MeshPhysicalMaterial | undefined;
  let sharedGlyphCharcoal: THREE.MeshPhysicalMaterial | undefined;
  let sharedGlyphGlow: THREE.MeshPhysicalMaterial | undefined;
  let sharedElastomer: THREE.MeshPhysicalMaterial | undefined;

  const syncParallaxMatrices = () => {
    group.getWorldPosition(parallaxUniforms.uDeckCenter.value);
    parallaxUniforms.uDeckInvMatrix.value.copy(group.matrixWorld).invert();
  };

  // Second pass: upgrade all glTF materials to true anisotropic stainless steel MeshPhysicalMaterial
  let parallaxAnchorBound = false;
  group.traverse((obj) => {
    obj.frustumCulled = false;
    if (!(obj instanceof THREE.Mesh)) return;
    if (!parallaxAnchorBound && (obj.name === "Deck_MainBody" || obj.name === "Btn_Play")) {
      parallaxAnchorBound = true;
      obj.onBeforeRender = syncParallaxMatrices;
    }
    obj.userData.keepMaterial = true;
    obj.userData.excludeFromAO = true;
    obj.castShadow = false;
    obj.receiveShadow = false;

    const rawMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const matName = rawMat?.name ?? "";

    // Optical PMMA Acrylic Front Window — Pure Cycles HDRI reflection + 2mm beveled diamond rim (0 fake stripes!)
    if (obj.name === "Window_Acrylic_Glass" || matName === "Mat_Slab_Optical_Acrylic") {
      const acrylic = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color("#ffffff"),
        roughness: 0.008,
        metalness: 0.0,
        transparent: true,
        opacity: 0.022,
        clearcoat: 1.0,
        clearcoatRoughness: 0.006,
        ior: 1.492,
        reflectivity: 1.0,
        envMap: steelEnvMap ?? undefined,
        envMapIntensity: 1.32,
        depthWrite: false,
      });
      acrylic.name = "Aureel_Optical_Acrylic_Runtime";
      injectOpticalAcrylicGlassSheen(acrylic, parallaxUniforms, doorDarkUniform);
      obj.material = acrylic;
      obj.renderOrder = 60;
      registerTracked(acrylic, 0.022, 1.32);
      return;
    }

    if (!(rawMat instanceof THREE.MeshStandardMaterial)) return;
    const envTex = steelEnvMap!;
    const hasUv1 = Boolean(obj.geometry.getAttribute("uv1"));

    // 1. 4 Flush Brushed Satin Aluminum Planar Keys (neutral bright architectural silver + real 2K Metal032 + Cycles UV2 AO!)
    const keyId = keyIdForMesh(obj);
    if (keyId) {
      const keyMat = toPhysicalFromGltf(rawMat, envTex, {
        name: `Aureel_BrushedSteel_Key_${keyId}`,
        color: "#c8cacd",
        metalness: 0.92,
        roughness: rawMat.roughnessMap ? 0.96 : 0.23,
        anisotropy: 0.38,
        anisotropyRotation: 0,
        clearcoat: 0.05,
        clearcoatRoughness: 0.18,
        normalScale: 0.11,
        envMapIntensity: 0.88,
      });
      if (!rawMat.roughnessMap) {
        keyMat.roughnessMap = brushedMaps.roughnessMap;
      }
      if (!rawMat.normalMap) {
        keyMat.bumpMap = brushedMaps.bumpMap;
        keyMat.bumpScale = 0.00045;
      }
      if (hasUv1 && cyclesAoMap) {
        keyMat.aoMap = cyclesAoMap;
        keyMat.aoMapIntensity = 1.0;
      }
      injectCyclesParallaxSteel(keyMat, parallaxUniforms, 0.14, 0.42, 0.0022, "key");
      obj.material = keyMat;
      obj.renderOrder = 22;
      const entry = keys.get(keyId);
      if (entry) entry.capMat = keyMat;
      registerTracked(keyMat, 1, 0.88);
      return;
    }

    // 2. Left Floating Fine Bead-Blasted Ceramic-PBT Door Frame (real 2K micro-grain normal + physical sheen + 2K Cycles AO!)
    if (matName === "Mat_Slab_Alabaster_Matte") {
      if (!sharedAlabaster) {
        sharedAlabaster = toPhysicalFromGltf(rawMat, envTex, {
          name: "Aureel_Cycles_Alabaster_Door",
          color: "#f0ede6",
          metalness: 0.02,
          roughness: rawMat.roughnessMap ? 0.92 : 0.46,
          clearcoat: 0.14,
          clearcoatRoughness: 0.28,
          normalScale: 0.30,
          envMapIntensity: 0.72,
        });
        sharedAlabaster.ior = 1.52;
        sharedAlabaster.sheen = 0.26;
        sharedAlabaster.sheenRoughness = 0.56;
        sharedAlabaster.sheenColor = new THREE.Color("#fffcf6");
        if (!sharedAlabaster.normalMap) {
          sharedAlabaster.normalMap = plasticMicroMaps.normal;
        }
        if (!sharedAlabaster.roughnessMap) {
          sharedAlabaster.roughnessMap = plasticMicroMaps.roughness;
        }
        if (hasUv1 && cyclesAoMap) {
          sharedAlabaster.aoMap = cyclesAoMap;
          sharedAlabaster.aoMapIntensity = 1.15;
        } else {
          injectAlabasterSculpturalAO(sharedAlabaster, parallaxUniforms, doorDarkUniform);
        }
      }
      obj.material = sharedAlabaster;
      obj.renderOrder = 52;
      registerTracked(sharedAlabaster, 1, 0.72);
      return;
    }

    // 3A. Internal Rotating Spindles & Bay Rings -> Strictly ISOLATED from high-frequency brushed shader (0 flicker!)
    if (obj.name === "Deck_Bay_ReelRings") {
      if (!sharedBayRings) {
        sharedBayRings = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color("#28303b"),
          metalness: 0.72,
          roughness: 0.38,
          envMap: envTex,
          envMapIntensity: 0.58,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        });
        sharedBayRings.name = "Aureel_Internal_BayRings";
      }
      // Pull +0.56mm forward (+0.18mm clear in front of nudged Deck_Bay_Backplate, +0.18mm clear behind cassette!)
      obj.position.z += 0.56 * REAL_MM;
      obj.material = sharedBayRings;
      obj.renderOrder = 17;
      registerTracked(sharedBayRings, 1, 0.58);
      return;
    }
    if (
      obj.name.startsWith("Deck_Spindle_") ||
      obj.name === "Deck_Pinch_Roller_Hub"
    ) {
      if (matName === "Mat_Slab_Planar_Key_Aluminum" || matName === "Mat_Slab_Brushed_Silver_Body") {
        sharedInternalSteel ??= new THREE.MeshPhysicalMaterial({
          color: new THREE.Color("#b8c0ca"),
          metalness: 0.92,
          roughness: 0.24,
          envMap: envTex,
          envMapIntensity: 0.92,
        });
        sharedInternalSteel.name = "Aureel_Internal_Machined_Steel";
        obj.material = sharedInternalSteel;
        obj.renderOrder = 26;
        registerTracked(sharedInternalSteel, 1, 0.92);
        return;
      }
    }

    // 3B-1. Top Volume Slider Knob -> Dedicated brushed satin silver clone + real 2K Metal032 + Cycles UV2 AO!
    if (obj.name === "Slider_Volume_Bar") {
      volumeKnobMat = toPhysicalFromGltf(rawMat, envTex, {
        name: "Aureel_316L_Volume_Knob",
        color: "#e2e3e5",
        metalness: 0.90,
        roughness: rawMat.roughnessMap ? 0.95 : 0.22,
        anisotropy: 0.38,
        anisotropyRotation: 0,
        clearcoat: 0.10,
        clearcoatRoughness: 0.15,
        normalScale: 0.10,
        envMapIntensity: 1.00,
      });
      if (!rawMat.roughnessMap) {
        volumeKnobMat.roughnessMap = brushedMaps.roughnessMap;
      }
      if (!rawMat.normalMap) {
        volumeKnobMat.bumpMap = brushedMaps.bumpMap;
        volumeKnobMat.bumpScale = 0.00045;
      }
      if (hasUv1 && cyclesAoMap) {
        volumeKnobMat.aoMap = cyclesAoMap;
        volumeKnobMat.aoMapIntensity = 0.95;
      }
      injectCyclesParallaxSteel(volumeKnobMat, parallaxUniforms, 0.16, 0.36, 0.0022, "key");
      obj.material = volumeKnobMat;
      obj.renderOrder = 24;
      registerTracked(volumeKnobMat, 1, 1.00);
      return;
    }

    // 3B. Exterior Main Chassis, Stepped Right Wing, Rear Monoblock -> Neutral Brushed Silver Unibody + 2K Metal032 + Cycles UV2 AO!
    if (matName === "Mat_Slab_Brushed_Silver_Body" || matName === "Mat_Slab_Planar_Key_Aluminum") {
      if (!sharedBrushedSteel) {
        sharedBrushedSteel = toPhysicalFromGltf(rawMat, envTex, {
          name: "Aureel_316L_Brushed_Stainless",
          color: "#b4b7bc",
          metalness: 0.95,
          roughness: rawMat.roughnessMap ? 0.96 : 0.26,
          anisotropy: 0.34,
          anisotropyRotation: 0,
          clearcoat: 0.06,
          clearcoatRoughness: 0.16,
          normalScale: 0.12,
          envMapIntensity: 0.90,
        });
        if (!rawMat.roughnessMap) {
          sharedBrushedSteel.roughnessMap = brushedMaps.roughnessMap;
        }
        if (!rawMat.normalMap) {
          sharedBrushedSteel.bumpMap = brushedMaps.bumpMap;
          sharedBrushedSteel.bumpScale = 0.00045;
        }
        if (hasUv1 && cyclesAoMap) {
          sharedBrushedSteel.aoMap = cyclesAoMap;
          sharedBrushedSteel.aoMapIntensity = 1.0;
        }
        injectCyclesParallaxSteel(sharedBrushedSteel, parallaxUniforms, 0.15, 0.36, 0.0024, "body");
      }
      obj.material = sharedBrushedSteel;
      obj.renderOrder = 20;
      registerTracked(sharedBrushedSteel, 1, 0.90);
      return;
    }

    // 4. Internal Machined Steel (Capstans, Guide Pins, Hinges, Permalloy Head — restrained satin steel, zero blinding glare dots!)
    if (matName === "Mat_Slab_Polished_Steel") {
      sharedPolishedSteel ??= new THREE.MeshPhysicalMaterial({
        color: new THREE.Color("#8e96a0"),
        metalness: 0.90,
        roughness: 0.28,
        envMap: envTex,
        envMapIntensity: 0.80,
      });
      sharedPolishedSteel.name = "Aureel_Polished_Steel";
      obj.material = sharedPolishedSteel;
      obj.renderOrder = 26;
      registerTracked(sharedPolishedSteel, 1, 0.80);
      return;
    }

    // 5. Champagne-Amber Brushed Brass/Gold (3.5mm Jack Rim, Spindle Axles, Concealed Key Actuators)
    if (matName === "Mat_Slab_Champagne_Amber") {
      sharedChampagneGold ??= toPhysicalFromGltf(rawMat, envTex, {
        name: "Aureel_Champagne_Gold",
        color: "#d9a45c",
        metalness: 0.94,
        roughness: 0.20,
        anisotropy: 0.55,
        normalScale: 0.14,
        envMapIntensity: 1.12,
      });
      obj.material = sharedChampagneGold;
      // Concealed actuators sit BEHIND the 4 silver key caps: keep renderOrder < 22 and hide while fading (depthWrite=false)
      // so they NEVER bleed yellow/gold through the silver keys during entry/exit transition!
      if (obj.name.endsWith("_Actuator")) {
        obj.renderOrder = 18;
        concealedActuators.push(obj);
      } else {
        obj.renderOrder = 26;
      }
      registerTracked(sharedChampagneGold, 1, 1.12);
      return;
    }

    // 6. Deep Charcoal Satin Anodized Internal Cassette Bay & Crisp Jet-Black Key Shadow Seams
    if (matName === "Mat_Slab_Dark_Anodized") {
      const isKeyShadowGap = obj.name === "Deck_KeyPocket_ShadowBacking";
      if (isKeyShadowGap) {
        const gapMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color("#040507"),
          metalness: 0.06,
          roughness: 0.96,
          envMap: envTex,
          envMapIntensity: 0.06,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        gapMat.name = "Aureel_KeyPocket_ShadowGap";
        obj.material = gapMat;
        obj.renderOrder = 16;
        registerTracked(gapMat as unknown as THREE.MeshPhysicalMaterial, 1, 0.06);
        return;
      }
      if (obj.name === "Deck_Bay_Backplate") {
        const bayMat = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color("#14171d"),
          metalness: 0.56,
          roughness: 0.52,
          envMap: envTex,
          envMapIntensity: 0.42,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        if (hasUv1 && cyclesAoMap) {
          bayMat.aoMap = cyclesAoMap;
          bayMat.aoMapIntensity = 0.85;
        }
        bayMat.name = "Aureel_Dark_Anodized_Bay";
        // CRITICAL ANTI-FLICKER: Deck_Bay_Backplate and Deck_Body_RearMonoblock are both baked at y=BAY_Y_BACK (6.1mm)!
        // Pulling Deck_Bay_Backplate +0.38mm forward completely eliminates 0.000mm coplanar Z-fighting inside the cassette window!
        obj.position.z += 0.38 * REAL_MM;
        obj.material = bayMat;
        obj.renderOrder = 16;
        registerTracked(bayMat, 1, 0.42);
        return;
      }
      if (!sharedDarkAnodized) {
        sharedDarkAnodized = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color("#13171e"),
          metalness: 0.42,
          roughness: 0.64,
          envMap: envTex,
          envMapIntensity: 0.38,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        sharedDarkAnodized.name = "Aureel_Dark_Anodized_Slot";
      }
      obj.material = sharedDarkAnodized;
      obj.renderOrder = 16;
      registerTracked(sharedDarkAnodized, 1, 0.38);
      return;
    }

    // 7. Crisp Slate-Graphite Etched Glyphs (<<, >>, Stop — polygonOffset prevents coplanar shimmer!)
    if (matName === "Mat_Slab_Glyph_Charcoal") {
      if (!sharedGlyphCharcoal) {
        sharedGlyphCharcoal = toPhysicalFromGltf(rawMat, envTex, {
          name: "Aureel_Glyph_Graphite",
          color: "#363b43",
          metalness: 0.20,
          roughness: 0.46,
          envMapIntensity: 0.42,
        });
        sharedGlyphCharcoal.polygonOffset = true;
        sharedGlyphCharcoal.polygonOffsetFactor = -1;
        sharedGlyphCharcoal.polygonOffsetUnits = -1;
      }
      obj.material = sharedGlyphCharcoal;
      obj.renderOrder = 24;
      registerTracked(sharedGlyphCharcoal, 1, 0.42);
      return;
    }

    // 8. Warm Champagne-Amber Jewel Micro-LED Play Glyph & Right-Flank Pinhole LED
    if (matName === "Mat_Slab_Glyph_WarmGold" || obj.name === "LED_Indicator" || obj.name === "Btn_Play_Glyph") {
      if (!sharedGlyphGlow) {
        sharedGlyphGlow = new THREE.MeshPhysicalMaterial({
          color: new THREE.Color("#ffd890"),
          emissive: new THREE.Color("#ff9d2e"),
          emissiveIntensity: 2.0,
          roughness: 0.16,
          metalness: 0.0,
          envMap: steelEnvMap ?? undefined,
          envMapIntensity: 0.50,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        });
        sharedGlyphGlow.name = "Aureel_Glyph_WarmGlow";
        glyphGlowMats.push(sharedGlyphGlow);
      }
      obj.material = sharedGlyphGlow;
      obj.renderOrder = 25;
      registerTracked(sharedGlyphGlow, 1, 0.50);
      return;
    }

    // 9. Soft-Touch Matte EPDM Elastomer Rubber (Window Gasket, Pinch Roller, Linear Feet)
    if (!sharedElastomer) {
      sharedElastomer = toPhysicalFromGltf(rawMat, envTex, {
        name: "Aureel_Elastomer",
        color: "#181a1f",
        metalness: 0.0,
        roughness: 0.86,
        normalScale: 0.28,
        envMapIntensity: 0.52,
      });
      sharedElastomer.ior = 1.46;
      sharedElastomer.sheen = 0.38;
      sharedElastomer.sheenRoughness = 0.72;
      sharedElastomer.sheenColor = new THREE.Color("#484e58");
      if (!sharedElastomer.normalMap) {
        sharedElastomer.normalMap = plasticMicroMaps.normal;
      }
    }
    obj.material = sharedElastomer;
    obj.renderOrder = 20;
    registerTracked(sharedElastomer, 1, 0.52);
  });

  // Register interactive raycast targets
  for (const [id, entry] of keys) {
    keyPickTargets.push({ control: id, object: entry.pivot });
  }

  // Top CNC Volume Slot: 3D Signal-Orange Inlaid Level Bar + Knob Reference Notch + Upward-Only Anti-Accidental Hitbox
  let volFillMesh: THREE.Mesh | undefined;
  let volFillMat: THREE.MeshStandardMaterial | undefined;
  let volSlotMinX = 0;
  let volSlotUsableW = 18.8 * REAL_MM;
  if (volumeSlot instanceof THREE.Mesh) {
    volumeSlot.geometry.computeBoundingBox();
    const sBox = volumeSlot.geometry.boundingBox;
    const vCenter = sBox ? sBox.getCenter(new THREE.Vector3()) : new THREE.Vector3();
    const vMaxY = sBox ? sBox.max.y : vCenter.y;
    volSlotMinX = vCenter.x - 9.4 * REAL_MM;
    volSlotUsableW = 18.8 * REAL_MM;

    // 1. Crisp 3D signal-orange luminous inlay bar resting flush on top of the dark milled recess (visible even at 13° grazing view!)
    volFillMat = new THREE.MeshStandardMaterial({
      name: "Aureel_Volume_Slot_AmberFill",
      color: new THREE.Color("#ff7c20"),
      emissive: new THREE.Color("#ff6510"),
      emissiveIntensity: 0.92,
      roughness: 0.28,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    volFillMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.34 * REAL_MM, 1.55 * REAL_MM),
      volFillMat,
    );
    volFillMesh.name = "Volume_Slot_AmberBar";
    volFillMesh.position.set(vCenter.x, vMaxY + 0.16 * REAL_MM, vCenter.z);
    volFillMesh.renderOrder = 23;
    volFillMesh.frustumCulled = false;
    volFillMesh.userData.keepMaterial = true;
    volFillMesh.userData.excludeFromAO = true;
    volumeSlot.add(volFillMesh);
    registerTracked(volFillMat as unknown as THREE.MeshPhysicalMaterial, 1, 0.45);

    // 2. Upward-only anti-accidental hitbox hugging the top slot & knob (extends upward into open air, ZERO spill onto front metal bezel!)
    const volHitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(21.5 * REAL_MM, 4.4 * REAL_MM, 5.2 * REAL_MM),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    volHitMesh.name = "Slider_Volume_Hitbox";
    volHitMesh.position.set(vCenter.x, vMaxY + 0.95 * REAL_MM, vCenter.z);
    volHitMesh.userData.keepMaterial = true;
    volHitMesh.renderOrder = 61;
    volumeSlot.add(volHitMesh);
    keyPickTargets.push({ control: "volume", object: volHitMesh });
  } else if (volumeBar) {
    keyPickTargets.push({ control: "volume", object: volumeBar });
  }

  // 3. Centered Braun Signal-Orange Reference Notch inlaid on top of Slider_Volume_Bar
  let volumeBarRestY = 0;
  let volumeBarHoverLift = 0;
  if (volumeBar instanceof THREE.Mesh) {
    volumeBarRestY = volumeBar.position.y;
    volumeBar.geometry.computeBoundingBox();
    const bBox = volumeBar.geometry.boundingBox;
    const bCenter = bBox ? bBox.getCenter(new THREE.Vector3()) : new THREE.Vector3();
    const bMaxY = bBox ? bBox.max.y : bCenter.y;
    volumeNotchMat = new THREE.MeshStandardMaterial({
      name: "Aureel_Volume_Knob_Notch",
      color: new THREE.Color("#ff7a1f"),
      emissive: new THREE.Color("#ff6610"),
      emissiveIntensity: 0.72,
      roughness: 0.30,
      metalness: 0.08,
    });
    const notchMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.05 * REAL_MM, 0.18 * REAL_MM, 2.25 * REAL_MM),
      volumeNotchMat,
    );
    notchMesh.name = "Volume_Knob_Notch";
    notchMesh.position.set(bCenter.x, bMaxY + 0.06 * REAL_MM, bCenter.z);
    notchMesh.renderOrder = 25;
    notchMesh.userData.keepMaterial = true;
    notchMesh.userData.excludeFromAO = true;
    volumeBar.add(notchMesh);
    registerTracked(volumeNotchMat as unknown as THREE.MeshPhysicalMaterial, 1, 0.5);
  }

  const colHoverSheen = new THREE.Color("#fffcf6");

  // -------------------------------------------------------------------------
  // Glass-Laminated Braun / Hi-Fi Orange Segmented VFD Spectrum Bar (28 cols x 8 blocks)
  // Mounted inside Door_Pivot behind the front surface of Window_Acrylic_Glass (renderOrder = 58)
  // so optical diagonal glass sheen glides over it & it tilts 32° physically with the hinged door!
  // -------------------------------------------------------------------------
  const vfdTargets = new Float32Array(DECK_VFD_COLUMNS);
  const vfdBands = new Float32Array(DECK_VFD_COLUMNS);
  const vfdPeaks = new Float32Array(DECK_VFD_COLUMNS);
  const vfdPeakHold = new Float32Array(DECK_VFD_COLUMNS);
  let vfdPlaying = false;
  let vfdHasRealFft = false;
  let vfdBeatLevel = 0;
  let vfdBeatPulse = 0;

  const vfdUniforms = {
    uBands: { value: vfdBands },
    uPeaks: { value: vfdPeaks },
    uPresence: { value: 0 },
    uDarkAmount: doorDarkUniform,
  };

  const vfdMat = new THREE.ShaderMaterial({
    uniforms: vfdUniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.FrontSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
      }
    `,
    fragmentShader: /* glsl */ `
      #define VFD_COLS 28
      #define VFD_ROWS 8.0
      uniform float uBands[VFD_COLS];
      uniform float uPeaks[VFD_COLS];
      uniform float uPresence;
      uniform float uDarkAmount;
      varying vec2 vUv;

      void main() {
        if ( uPresence <= 0.01 ) discard;

        float colF = vUv.x * float( VFD_COLS );
        float rowF = vUv.y * VFD_ROWS;
        int col = clamp( int( floor( colF ) ), 0, VFD_COLS - 1 );
        int row = clamp( int( floor( rowF ) ), 0, 7 );

        vec2 cellLocal = vec2( fract( colF ) - 0.5, fract( rowF ) - 0.5 );

        // 28 spaced vertical bars (62% width, 38% crisp horizontal air gap) x 8 stacked blocks (64% height, 36% vertical cut)
        vec2 halfSize = vec2( 0.31, 0.32 );
        float cornerR = 0.06;
        vec2 q = abs( cellLocal ) - halfSize + vec2( cornerR );
        float sdf = length( max( q, 0.0 ) ) + min( max( q.x, q.y ), 0.0 ) - cornerR;
        float aa = max( fwidth( sdf ), 0.012 );
        float cellMask = 1.0 - smoothstep( -aa, aa, sdf );
        float haloMask = exp( -max( sdf, 0.0 ) * 13.5 ) * ( 1.0 - cellMask );

        // Fetch band level & discrete peak-hold cap
        float level = 0.0;
        float peak = 0.0;
        for ( int i = 0; i < VFD_COLS; i++ ) {
          if ( i == col ) {
            level = uBands[i];
            peak = uPeaks[i];
          }
        }

        float litRows = level * VFD_ROWS;
        float rowIdx = float( row );
        float bodyFill = clamp( ( litRows - rowIdx ) * 1.45, 0.0, 1.0 );
        // Crisp discrete quantization feel: blocks above threshold snap cleanly on
        bodyFill = smoothstep( 0.14, 0.62, bodyFill );

        int peakRow = int( floor( clamp( peak * VFD_ROWS - 0.001, 0.0, 7.0 ) ) );
        float isPeak = ( peak > 0.055 && row == peakRow ) ? 1.0 : 0.0;

        float rowT = rowIdx / 7.0;
        // ONE unified Braun Signal-Orange hardware LED color across BOTH Light & Dark themes!
        // (Physical micro-LEDs inside glass never shift hue when ambient room lighting changes!)
        vec3 bodyCol = mix( vec3( 1.16, 0.16, 0.004 ), vec3( 1.38, 0.34, 0.015 ), rowT );
        vec3 peakCol = vec3( 1.48, 0.56, 0.075 );

        // Crisp micro-LED inner prism depth so every square feels physically lit inside glass
        float prism = 1.06 - dot( cellLocal * vec2( 1.35, 1.35 ), cellLocal * vec2( 1.35, 1.35 ) ) * 0.42;
        vec3 litCol = mix( bodyCol, peakCol, isPeak * 0.82 ) * prism;

        float activeLit = max( bodyFill, isPeak );
        // Pure crystal glass: completely hide unlit / unused squares (zero grey ghost grid!)
        if ( activeLit < 0.01 ) discard;

        // Translucent optical-glass HUD feel: consistent semi-transparent orange across BOTH themes
        float litOpacity = 0.74 * activeLit;
        float haloStrength = activeLit * 0.20;
        vec3 finalRgb = litCol * ( cellMask + haloMask );
        float finalAlpha = ( litOpacity * cellMask + haloStrength * haloMask ) * uPresence;

        if ( finalAlpha < 0.004 ) discard;
        gl_FragColor = vec4( finalRgb, clamp( finalAlpha, 0.0, 0.86 ) );
      }
    `,
  });

  if (doorPivot) {
    // Derive exact glass front-inner Z from Window_Acrylic_Glass bounding box so VFD sits cleanly INSIDE
    // the 2.4mm optical acrylic pane — strictly IN FRONT of all cassette screws & capstans (0 clipping holes!)
    let glassInnerZ = 0.28 * REAL_MM;
    if (windowAcrylicMesh) {
      windowAcrylicMesh.geometry.computeBoundingBox();
      const ab = windowAcrylicMesh.geometry.boundingBox;
      if (ab) {
        glassInnerZ = ab.max.z - 0.18 * REAL_MM;
      }
    }
    // Lower window zone: 94.0 x 15.6 mm, deck y in [-30.6, -15.0] mm -> doorPivot local y = +18.7 mm
    const vfdMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(94.0 * REAL_MM, 15.6 * REAL_MM),
      vfdMat,
    );
    vfdMesh.name = "Window_VFD_Spectrum";
    vfdMesh.position.set(0, (41.5 - 22.8) * REAL_MM, glassInnerZ);
    vfdMesh.renderOrder = 58;
    vfdMesh.frustumCulled = false;
    vfdMesh.userData.keepMaterial = true;
    vfdMesh.userData.excludeFromAO = true;
    doorPivot.add(vfdMesh);
  }

  const colDoorLight = new THREE.Color("#f0ede6");
  const colDoorDark = new THREE.Color("#22252b");
  const colDoorSheenLight = new THREE.Color("#fffcf6");
  const colDoorSheenDark = new THREE.Color("#5c6572");
  let lastDarkAmount = -1;
  let lastPresence = -1;
  let hoveredControl: DeckControlId | null = null;
  let volumeDragging = false;
  let currentDoorRad = 0;
  let currentVol = 0.72;
  let targetVol = 0.72;
  let currentGlow = 0.6;

  const updateKeyHighlights = () => {
    for (const [id, entry] of keys) {
      if (!entry.capMat) continue;
      const isHover = hoveredControl === id;
      entry.capMat.emissive.copy(colHoverSheen);
      entry.capMat.emissiveIntensity = isHover ? 0.055 : 0;
    }
    const volActive = hoveredControl === "volume" || volumeDragging;
    if (volumeKnobMat) {
      volumeKnobMat.emissive.copy(colHoverSheen);
      volumeKnobMat.emissiveIntensity = volActive ? 0.085 : 0;
    }
    if (volumeNotchMat) {
      volumeNotchMat.emissiveIntensity = volActive ? 1.35 : 0.82;
    }
    if (volFillMat) {
      volFillMat.emissiveIntensity = volActive ? 1.35 : 0.92;
    }
  };

  // Brushed 316L stainless steel & metallic hardware stay IDENTICAL across BOTH Light & Dark themes.
  // ONLY the fine bead-blasted ceramic-PBT door bezel transitions cleanly from warm architectural porcelain (#f0ede6)
  // in Light Mode to low-saturation neutral deep matte graphite (#22252b) in Dark Mode.
  const applyTheme = (darkAmount: number) => {
    const t = THREE.MathUtils.clamp(darkAmount, 0, 1);
    if (Math.abs(t - lastDarkAmount) < 1e-4) return;
    lastDarkAmount = t;
    doorDarkUniform.value = t;
    const envScale = THREE.MathUtils.lerp(1.0, 1.14, t);
    for (const entry of trackedMats) {
      if (entry.mat.name === "Aureel_Optical_Acrylic_Runtime") {
        entry.mat.envMapIntensity = THREE.MathUtils.lerp(1.32, 0.84, t);
        continue;
      }
      entry.mat.envMapIntensity = entry.baseEnvIntensity * envScale;
    }
    if (sharedAlabaster) {
      sharedAlabaster.color.copy(colDoorLight).lerp(colDoorDark, t);
      sharedAlabaster.roughness = sharedAlabaster.roughnessMap
        ? THREE.MathUtils.lerp(0.92, 0.96, t)
        : THREE.MathUtils.lerp(0.46, 0.54, t);
      sharedAlabaster.clearcoat = THREE.MathUtils.lerp(0.14, 0.16, t);
      sharedAlabaster.clearcoatRoughness = THREE.MathUtils.lerp(0.30, 0.26, t);
      sharedAlabaster.sheen = THREE.MathUtils.lerp(0.26, 0.34, t);
      sharedAlabaster.sheenRoughness = THREE.MathUtils.lerp(0.56, 0.48, t);
      sharedAlabaster.sheenColor.copy(colDoorSheenLight).lerp(colDoorSheenDark, t);
      sharedAlabaster.envMapIntensity = THREE.MathUtils.lerp(0.72, 0.64, t);
      if (sharedAlabaster.aoMap) {
        sharedAlabaster.aoMapIntensity = THREE.MathUtils.lerp(1.15, 1.0, t);
      }
    }
    updateKeyHighlights();
  };

  const setPresence = (opacity: number) => {
    const p = THREE.MathUtils.clamp(opacity, 0, 1);
    if (Math.abs(p - lastPresence) < 1e-3) return;
    lastPresence = p;
    vfdUniforms.uPresence.value = p;
    group.visible = p > 0.015;
    const isFading = p < 0.992;
    const lightActive = p > 0.01;
    // NEVER toggle deckKeyLight.visible / deckFillLight.visible (keeps NUM_POINT_LIGHTS constant -> 0 shader recompiles!)
    deckKeyLight.intensity = lightActive ? 1.8 * p : 0;
    deckFillLight.intensity = lightActive ? 1.2 * p : 0;
    for (const act of concealedActuators) {
      act.visible = !isFading;
    }
    for (const entry of trackedMats) {
      const nextOp = entry.baseOpacity * p;
      entry.mat.opacity = nextOp;
      // Only toggle depthMask (0-cost GL state); NEVER flip mat.transparent or mat.needsUpdate at runtime!
      entry.mat.depthWrite = isFading ? false : entry.originallyDepthWrite;
    }
  };

  let lastStudioYaw = 0;
  const setStudioYaw = (yawRad: number) => {
    if (Math.abs(yawRad - lastStudioYaw) < 1e-4) return;
    lastStudioYaw = yawRad;
    for (const mat of envBoundMats) {
      mat.envMapRotation.set(0, -yawRad, 0);
    }
  };

  let lastFitScale = 1;
  const setFitScale = (fitScale: number) => {
    const s = Math.max(0.2, fitScale);
    if (Math.abs(s - lastFitScale) < 1e-4) return;
    lastFitScale = s;
    const effective = scale * s;
    group.scale.setScalar(effective);
    parallaxUniforms.uDeckHalfHeight.value = 44.1 * REAL_MM * effective;
  };

  const setHovered = (control: DeckControlId | null) => {
    if (hoveredControl === control) return;
    hoveredControl = control;
    updateKeyHighlights();
  };

  const setVolumeDragging = (dragging: boolean) => {
    if (volumeDragging === dragging) return;
    volumeDragging = dragging;
    updateKeyHighlights();
  };

  const pulseButton = (btn: Exclude<DeckControlId, "volume">) => {
    const entry = keys.get(btn);
    if (entry) entry.pulse = 1;
  };

  const syncSpindles = (angleL: number, angleR: number) => {
    if (spindleL) spindleL.rotation.z = angleL;
    if (spindleR) spindleR.rotation.z = angleR;
  };

  const setTargetVolume = (volume: number) => {
    targetVol = THREE.MathUtils.clamp(volume, 0, 1);
  };

  const setSpectrum = (
    bands: Float32Array | null,
    playing: boolean,
    hasRealFft: boolean,
    beatLevel = 0,
    beatPulse = 0,
  ) => {
    vfdPlaying = playing;
    vfdHasRealFft = hasRealFft;
    vfdBeatLevel = beatLevel;
    vfdBeatPulse = beatPulse;
    if (bands && bands.length > 0 && playing) {
      let sum = 0;
      const srcN = bands.length;
      for (let i = 0; i < DECK_VFD_COLUMNS; i += 1) {
        const idx = Math.min(srcN - 1, Math.floor((i * srcN) / DECK_VFD_COLUMNS));
        const val = THREE.MathUtils.clamp(bands[idx], 0, 1);
        vfdTargets[i] = val;
        sum += val;
      }
      if (sum < 0.02) vfdHasRealFft = false;
    } else if (!playing) {
      vfdTargets.fill(0);
    }
  };

  const isSpectrumActive = (): boolean => {
    if (vfdPlaying) return true;
    for (let i = 0; i < DECK_VFD_COLUMNS; i += 1) {
      if (vfdBands[i] > 0.01 || vfdPeaks[i] > 0.01) return true;
    }
    return false;
  };

  const update = (
    dt: number,
    state: {
      playing: boolean;
      doorOpenRad: number;
      manualDoorOpen: boolean;
      time: number;
    },
  ) => {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    // Single-source rigid mechanical lock: doorPivot.rotation.x uses state.doorOpenRad directly
    // (already smoothly damped in scene.ts with hardware interlocks) so the cassette in Door_Pocket_Rails
    // NEVER lags or leads Door_Alabaster_Slab / Window_Acrylic_Glass (0.000mm phase lag, zero clipping!).
    currentDoorRad = state.doorOpenRad;
    if (doorPivot) doorPivot.rotation.x = currentDoorRad;

    // 4 planar stainless keys tactile indentation (critically damped, zero rubbery oscillation)
    const keyBlend = 1 - Math.exp(-safeDt * 18);
    for (const [id, entry] of keys) {
      if (entry.pulse > 0) {
        entry.pulse = Math.max(0, entry.pulse - safeDt * 5.6);
      }
      let targetPress = 0;
      if (id === "play" && state.playing && !state.manualDoorOpen) targetPress = 0.78;
      if (id === "eject" && state.manualDoorOpen) targetPress = 0.62;
      targetPress = Math.min(1.15, targetPress + entry.pulse * 0.92);
      entry.press += (targetPress - entry.press) * keyBlend;
      entry.pivot.position.z = entry.restZ - entry.press * (1.85 * REAL_MM);
    }

    // Warm champagne-amber Play glyph + right-flank pinhole LED breathing
    const targetGlow = state.playing
      ? 1.55 + Math.sin(state.time * 2.1) * 0.18
      : 0.42;
    currentGlow += (targetGlow - currentGlow) * (1 - Math.exp(-safeDt * 8));
    for (const m of glyphGlowMats) {
      m.emissiveIntensity = currentGlow;
    }

    // Advance 28-column orange VFD block spectrum + discrete Hi-Fi Peak-Hold physics
    const activePlay = state.playing && !state.manualDoorOpen;
    const tSec = state.time;
    const attackK = 1 - Math.exp(-safeDt * 24);
    const decayK = 1 - Math.exp(-safeDt * 9.5);
    for (let i = 0; i < DECK_VFD_COLUMNS; i += 1) {
      let targetVal = 0;
      if (activePlay) {
        if (vfdHasRealFft) {
          // Gentle musical shaping: boost mid-high readability slightly while preserving deep bass punch
          const pos = i / (DECK_VFD_COLUMNS - 1);
          targetVal = THREE.MathUtils.clamp(Math.pow(vfdTargets[i], 0.86) * (0.94 + pos * 0.16), 0, 1);
        } else {
          // CORS-safe musical envelope fallback when audio element plays without readable WebAudio FFT bins
          const pos = i / (DECK_VFD_COLUMNS - 1);
          const arch = 1.0 - Math.pow((pos - 0.36) * 1.12, 2.0) * 0.52;
          const w1 = 0.5 + 0.5 * Math.sin(tSec * (3.6 + (i % 5) * 0.72) + i * 0.58);
          const w2 = 0.5 + 0.5 * Math.cos(tSec * (6.2 + (i % 3) * 1.15) - i * 0.91);
          const groove = 0.24 + 0.42 * w1 * w2 + 0.32 * Math.max(vfdBeatLevel, vfdBeatPulse * 0.65);
          targetVal = THREE.MathUtils.clamp(groove * arch, 0.06, 0.94);
        }
      }
      const cur = vfdBands[i];
      const next = cur + (targetVal - cur) * (targetVal > cur ? attackK : decayK);
      vfdBands[i] = next < 0.004 ? 0 : next;

      // Peak-hold cap: snap up instantly, hold 200ms, then step down crisply
      if (vfdBands[i] >= vfdPeaks[i]) {
        vfdPeaks[i] = vfdBands[i];
        vfdPeakHold[i] = 0.20;
      } else if (vfdPeakHold[i] > 0) {
        vfdPeakHold[i] -= safeDt;
      } else {
        vfdPeaks[i] = Math.max(vfdBands[i], vfdPeaks[i] - safeDt * 1.05);
        if (vfdPeaks[i] < 0.005) vfdPeaks[i] = 0;
      }
    }

    // Sync finite-distance studio parallax uniforms to current world transform (tracks rotation/drag seamlessly!)
    group.updateMatrixWorld(false);
    group.getWorldPosition(parallaxUniforms.uDeckCenter.value);
    parallaxUniforms.uDeckInvMatrix.value.copy(group.matrixWorld).invert();

    // Top flush linear CNC volume slider travel + tactile hover micro-lift & 3D signal-orange inlay bar sync
    currentVol += (targetVol - currentVol) * (1 - Math.exp(-safeDt * 16));
    if (Math.abs(targetVol - currentVol) < 1e-4) currentVol = targetVol;
    const volHoverTarget = hoveredControl === "volume" || volumeDragging ? 1 : 0;
    volumeBarHoverLift += (volHoverTarget - volumeBarHoverLift) * (1 - Math.exp(-safeDt * 16));
    if (Math.abs(volHoverTarget - volumeBarHoverLift) < 1e-3) volumeBarHoverLift = volHoverTarget;
    if (volFillMesh) {
      const knobFrac = 0.1649 + 0.6702 * THREE.MathUtils.clamp(currentVol, 0, 1);
      const fillW = Math.max(0.4 * REAL_MM, volSlotUsableW * knobFrac);
      volFillMesh.scale.x = fillW;
      volFillMesh.position.x = volSlotMinX + fillW * 0.5;
      volFillMesh.visible = lastPresence > 0.015 && currentVol > 0.005;
    }
    if (volumeBar) {
      const mmX =
        (-VOLUME_SLOT_HALF_TRAVEL_MM + VOLUME_SLOT_HALF_TRAVEL_MM * 2 * currentVol) -
        VOLUME_BAR_BAKED_OFFSET_MM;
      volumeBar.position.x = mmX * REAL_MM;
      volumeBar.position.y = volumeBarRestY + volumeBarHoverLift * (0.28 * REAL_MM);
    }
  };

  const pickControl = (raycaster: THREE.Raycaster): DeckControlId | null => {
    if (!group.visible || lastPresence < 0.72) return null;
    group.updateMatrixWorld(true);
    let bestDist = Infinity;
    let bestCtrl: DeckControlId | null = null;
    for (const target of keyPickTargets) {
      const hits = raycaster.intersectObject(target.object, true);
      if (hits.length > 0 && hits[0].distance < bestDist) {
        bestDist = hits[0].distance;
        bestCtrl = target.control;
      }
    }
    return bestCtrl;
  };

  const projVec = new THREE.Vector3();
  const projBox = new THREE.Box3();
  const projectControls = (
    camera: THREE.Camera,
    rect: DOMRect,
  ): Partial<Record<DeckControlId, { x: number; y: number }>> => {
    const out: Partial<Record<DeckControlId, { x: number; y: number }>> = {};
    if (!group.visible || lastPresence < 0.72) return out;
    group.updateMatrixWorld(true);
    for (const target of keyPickTargets) {
      if (out[target.control]) continue;
      projBox.setFromObject(target.object);
      if (projBox.isEmpty()) continue;
      projBox.getCenter(projVec).project(camera);
      out[target.control] = {
        x: Math.round(rect.left + ((projVec.x + 1) * rect.width) / 2),
        y: Math.round(rect.top + ((1 - projVec.y) * rect.height) / 2),
      };
    }
    return out;
  };

  const computeCassetteLocalPose = (
    doorAngleRad: number,
    slideOut01: number,
    outPos: THREE.Vector3,
    outRotX: { value: number },
  ) => {
    // Vector from Door_Pivot (0, -41.5mm, +9.4mm) to cassette center (0, 0, 0) plus slide along tilted pocket rails
    const relY = -DOOR_PIVOT_Y + THREE.MathUtils.clamp(slideOut01, 0, 1.4) * (SLIDE_TRAVEL_MM * REAL_MM);
    const relZ = -DOOR_PIVOT_Z;
    const c = Math.cos(doorAngleRad);
    const s = Math.sin(doorAngleRad);
    const rotY = relY * c - relZ * s;
    const rotZ = relY * s + relZ * c;
    outPos.set(0, DOOR_PIVOT_Y + rotY, DOOR_PIVOT_Z + rotZ);
    outRotX.value = doorAngleRad;
  };

  applyTheme(0);
  setPresence(0);

  return {
    group,
    scale,
    baseCenter: cardCenter.clone(),
    doorPivot,
    spindleL,
    spindleR,
    volumeBar,
    applyTheme,
    setPresence,
    getPresence: () => Math.max(0, lastPresence),
    setHovered,
    setVolumeDragging,
    setStudioYaw,
    setFitScale,
    pulseButton,
    syncSpindles,
    setTargetVolume,
    setSpectrum,
    isSpectrumActive,
    update,
    pickControl,
    projectControls,
    computeCassetteLocalPose,
  };
}
