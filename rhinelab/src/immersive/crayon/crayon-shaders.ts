// ============================================================================
// Pure 2D WebGL2 Shaders for Aureel Crayon Depth v3
//   - ZERO 3D geometry, ZERO glass blocks, ZERO chromatic aberration
//   - Genuine 2D AE Roughen Edges + dry-wax paper tooth + geodesic stroke draw-on
//   - Premultiplied-alpha per-layer separable Gaussian + Dual-Kawase optical blur
// ============================================================================

export const FULLSCREEN_VERT = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);
out vec2 vUv;
void main() {
  vec2 p = POS[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

/** Ultra-clean bright luminous paper (light) or deep charcoal paper (dark) with whisper grain + 1-LSB IGN dither. */
export const PAPER_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec3 uPaperColor;
uniform vec2 uResolution;
uniform float uGrainAmount;
out vec4 fragColor;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
  vec2 px = vUv * uResolution;
  // Subtle physical paper fiber (extremely clean, never muddy!)
  float fiberA = valueNoise(px * 0.22);
  float fiberB = valueNoise(px * vec2(0.07, 0.42) + 19.7);
  float paper = (fiberA * 0.65 + fiberB * 0.35) - 0.5;

  // Barely perceptible soft studio vignette so center feels luminous
  vec2 centered = (vUv - 0.5) * vec2(1.15, 1.0);
  float vig = dot(centered, centered);

  // 1-LSB IGN blue-noise dither eliminates 8-bit gradient banding
  float dither = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;

  vec3 col = uPaperColor + vec3(paper * 0.011 * uGrainAmount) - vec3(vig * 0.012) + vec3(dither);
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

/** 2D rotated quad vertex shader (top-left pixel coordinates -> WebGL NDC). */
export const QUAD_2D_VERT = `#version 300 es
precision highp float;
const vec2 UNIT[6] = vec2[6](
  vec2(-0.5, -0.5),
  vec2( 0.5, -0.5),
  vec2(-0.5,  0.5),
  vec2(-0.5,  0.5),
  vec2( 0.5, -0.5),
  vec2( 0.5,  0.5)
);
uniform vec2 uViewport;
uniform vec2 uCenter;
uniform vec2 uSize;
uniform float uRotation;
uniform vec4 uUvRect; // (u0, v0, u1, v1)
out vec2 vUv;

void main() {
  vec2 lp = UNIT[gl_VertexID];
  vec2 scaled = lp * uSize;
  float c = cos(uRotation);
  float s = sin(uRotation);
  vec2 rot = vec2(scaled.x * c - scaled.y * s, scaled.x * s + scaled.y * c);
  vec2 posPx = uCenter + rot;

  vec2 ndc = vec2(
    (posPx.x / uViewport.x) * 2.0 - 1.0,
    1.0 - (posPx.y / uViewport.y) * 2.0
  );
  vec2 qUv = lp + 0.5;
  vUv = mix(uUvRect.xy, uUvRect.zw, qUv);
  gl_Position = vec4(ndc, 0.0, 1.0);
}
`;

/**
 * Pure 2D AE Roughen Edges + Dry-Wax Paper Tooth + Geodesic Stroke Write-On Shader.
 * Outputs PREMULTIPLIED alpha vec4(ink * a, a) so downstream per-layer optical blur
 * produces 100% pure luminous cobalt/crimson bokeh with ZERO dark fringes!
 */
export const GLYPH_CRAYON_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;

uniform sampler2D uTex;        // R: alpha, G: geodesic stroke order, B: interior distance
uniform vec3 uInkColor;        // Pure luminous pigment color (cobalt / vermilion / chalk)
uniform float uOpacity;        // 0..1
uniform float uWriteProgress;  // 0..1 (1.0 when settled or rise mode)
uniform float uStrokeMode;     // 1.0 for stroke write-on, 0.0 for rise
uniform float uRoughness;      // AE Roughen Edges intensity (default 1.0)
uniform float uSeed;           // Per-glyph seed
uniform float uBoilPhase;      // Stepped 10fps phase for subtle cel edge life
uniform float uEntryBlur;      // 0..1 optical rack-focus defocus on glyph onset

out vec4 fragColor;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm2(vec2 p) {
  float v = 0.0;
  v += 0.64 * vNoise(p);
  v += 0.36 * vNoise(p * 2.13 + vec2(11.7, 5.3));
  return v;
}

void main() {
  vec2 seedOff = vec2(fract(uSeed * 0.0173) * 37.0, fract(uSeed * 0.0291) * 53.0);
  // Barely perceptible 10fps hand-drawn cel micro-boil ONLY in noise space (glyph stays rock-steady!)
  vec2 boilShift = vec2(uBoilPhase * 0.09, -uBoilPhase * 0.07);

  // 1. AE Roughen Edges 2D domain displacement (crisp organic jagged crayon contour)
  vec2 nLow = vec2(
    fbm2(vUv * 24.0 + seedOff + boilShift),
    fbm2(vUv * 24.0 + seedOff + vec2(19.3, 7.1) - boilShift)
  ) * 2.0 - 1.0;

  vec2 nTooth = vec2(
    vNoise(vUv * 68.0 + seedOff * 1.7 + boilShift * 1.4),
    vNoise(vUv * 68.0 + seedOff * 1.7 + vec2(8.9, 23.4))
  ) * 2.0 - 1.0;

  vec2 disp = (nLow * 0.011 + nTooth * 0.0046) * uRoughness;
  vec2 rUv = clamp(vUv + disp, 0.002, 0.998);

  float waxAlpha = 0.0;

  if (uEntryBlur <= 0.002) {
    // Fast zero-overhead crisp settled path (100% identical dry-wax crayon sharpness!)
    vec3 texR = texture(uTex, rUv).rgb;
    float shape = smoothstep(0.24, 0.68, texR.r);
    if (shape <= 0.002) discard;

    float paperGrain = fbm2(vUv * 56.0 + seedOff * 1.3);
    float fineGrain = vNoise(vUv * 112.0 + seedOff * 2.1);
    float interior = texR.b;
    float shoulderZone = 1.0 - smoothstep(0.06, 0.70, interior);

    float edgeBite = smoothstep(0.50, 0.86, paperGrain * 0.72 + fineGrain * 0.28) * shoulderZone * 0.48 * uRoughness;
    float drySkip = smoothstep(0.75, 0.95, paperGrain * 0.60 + fineGrain * 0.40) * 0.28 * uRoughness;
    waxAlpha = shape * clamp(1.0 - edgeBite - drySkip, 0.0, 1.0);
  } else {
    // Optical Rack-Focus onset path: 16-tap Vogel circular disk + matching Mipmap LOD (creamy lens bokeh -> crisp wax)
    float blurR = uEntryBlur * 0.112;
    float lod = uEntryBlur * 4.15;
    float baseAngle = fract(uSeed * 0.137) * 6.2831853;
    float acc = 0.0;
    float wSum = 0.0;
    for (int i = 0; i < 16; i++) {
      float fi = float(i);
      float rad = sqrt((fi + 0.5) / 16.0) * blurR;
      float ang = fi * 2.39996323 + baseAngle;
      vec2 off = vec2(cos(ang), sin(ang)) * rad;
      float w = 1.0 - 0.25 * (rad / max(blurR, 0.0001));
      acc += textureLod(uTex, clamp(vUv + off, 0.002, 0.998), lod).r * w;
      wSum += w;
    }
    float bokeh = acc / max(wSum, 0.0001);
    // Keep pure creamy bokeh during high defocus, then rack smoothly into crisp dry-wax crayon grain
    float crispMix = smoothstep(0.42, 0.0, uEntryBlur);
    if (crispMix > 0.005) {
      vec3 texR = texture(uTex, rUv).rgb;
      float shape = smoothstep(0.24, 0.68, texR.r);
      float paperGrain = fbm2(vUv * 56.0 + seedOff * 1.3);
      float fineGrain = vNoise(vUv * 112.0 + seedOff * 2.1);
      float shoulderZone = 1.0 - smoothstep(0.06, 0.70, texR.b);
      float edgeBite = smoothstep(0.50, 0.86, paperGrain * 0.72 + fineGrain * 0.28) * shoulderZone * 0.48 * uRoughness;
      float drySkip = smoothstep(0.75, 0.95, paperGrain * 0.60 + fineGrain * 0.40) * 0.28 * uRoughness;
      float sharpWax = shape * clamp(1.0 - edgeBite - drySkip, 0.0, 1.0);
      waxAlpha = mix(bokeh, sharpWax, crispMix);
    } else {
      waxAlpha = bokeh;
    }
    if (waxAlpha <= 0.002) discard;
  }

  // 3. True Geodesic Stroke-Order Write-On Reveal for short words/phrases
  if (uStrokeMode > 0.5 && uWriteProgress < 0.999) {
    float sOrder = texture(uTex, vUv).g;
    float tipRough = (vNoise(vUv * 48.0 + seedOff) - 0.5) * 0.042;
    float win = 0.036 + uEntryBlur * 0.045;
    float p = uWriteProgress * (1.0 + win);
    float drawn = 1.0 - smoothstep(p - win, p, sOrder + tipRough);
    waxAlpha *= drawn;
  }

  float a = clamp(waxAlpha * uOpacity, 0.0, 1.0);
  if (a <= 0.002) discard;

  // Slight organic pigment density richness (still 100% pure hue, zero dark/black core!)
  vec3 pigment = uInkColor;
  fragColor = vec4(pigment * a, a);
}
`;

/**
 * 13-tap linear-filtered separable Gaussian blur inside a bounded FBO sub-rectangle.
 * Strictly clamps UVs inside uClampRect so adjacent unused FBO regions never leak!
 */
export const BLUR_GAUSS_1D_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uUvScale;    // (srcSubW / fboW, srcSubH / fboH)
uniform vec2 uTexelStep;  // (sigma / fboW, 0) or (0, sigma / fboH)
uniform vec4 uClampRect;  // (minU, minV, maxU, maxV)
out vec4 fragColor;

// Exact 13-tap Gaussian weights folded into 7 bilinear samples (offsets in units of sigma)
const float OFF[4] = float[4](0.0, 0.72, 1.56, 2.48);
const float W[4]   = float[4](0.2420, 0.2215, 0.1180, 0.0395);

void main() {
  vec2 uv = vUv * uUvScale;
  vec4 acc = texture(uTex, clamp(uv, uClampRect.xy, uClampRect.zw)) * W[0];
  for (int i = 1; i < 4; i++) {
    vec2 d = uTexelStep * OFF[i];
    acc += texture(uTex, clamp(uv + d, uClampRect.xy, uClampRect.zw)) * W[i];
    acc += texture(uTex, clamp(uv - d, uClampRect.xy, uClampRect.zw)) * W[i];
  }
  fragColor = acc;
}
`;

/** Dual-Kawase 5-tap smooth downsample for creamy deep-Z bokeh (> 7px). */
export const KAWASE_DOWN_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uUvScale;
uniform vec2 uHalfPixel;
uniform vec4 uClampRect;
out vec4 fragColor;

void main() {
  vec2 uv = vUv * uUvScale;
  vec2 hp = uHalfPixel;
  vec4 s = texture(uTex, clamp(uv, uClampRect.xy, uClampRect.zw)) * 4.0;
  s += texture(uTex, clamp(uv - hp, uClampRect.xy, uClampRect.zw));
  s += texture(uTex, clamp(uv + hp, uClampRect.xy, uClampRect.zw));
  s += texture(uTex, clamp(uv + vec2(hp.x, -hp.y), uClampRect.xy, uClampRect.zw));
  s += texture(uTex, clamp(uv - vec2(hp.x, -hp.y), uClampRect.xy, uClampRect.zw));
  fragColor = s * 0.125;
}
`;

/** Dual-Kawase 8-tap isotropic tent upsample (zero square/diamond ringing!). */
export const KAWASE_UP_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uUvScale;
uniform vec2 uHalfPixel;
uniform vec4 uClampRect;
out vec4 fragColor;

void main() {
  vec2 uv = vUv * uUvScale;
  vec2 hp = uHalfPixel;
  vec4 s = vec4(0.0);
  s += texture(uTex, clamp(uv + vec2(-hp.x * 2.0, 0.0), uClampRect.xy, uClampRect.zw));
  s += texture(uTex, clamp(uv + vec2(-hp.x, hp.y), uClampRect.xy, uClampRect.zw)) * 2.0;
  s += texture(uTex, clamp(uv + vec2(0.0, hp.y * 2.0), uClampRect.xy, uClampRect.zw));
  s += texture(uTex, clamp(uv + vec2(hp.x, hp.y), uClampRect.xy, uClampRect.zw)) * 2.0;
  s += texture(uTex, clamp(uv + vec2(hp.x * 2.0, 0.0), uClampRect.xy, uClampRect.zw));
  s += texture(uTex, clamp(uv + vec2(hp.x, -hp.y), uClampRect.xy, uClampRect.zw)) * 2.0;
  s += texture(uTex, clamp(uv + vec2(0.0, -hp.y * 2.0), uClampRect.xy, uClampRect.zw));
  s += texture(uTex, clamp(uv + vec2(-hp.x, -hp.y), uClampRect.xy, uClampRect.zw)) * 2.0;
  fragColor = s / 12.0;
}
`;

/**
 * Shared pure-optical water wavefield helpers (fish-scale refraction + droplet wave packets).
 * Shared identically between per-phrase COMPOSITE_LAYER_FRAG (continuous depth-weighted refraction)
 * and WATER_SURFACE_FRAG (localized droplet highlights) so droplet highlights align 1:1 with refraction!
 */
const WATER_WAVE_GLSL = `
void addScaleRefractWave(
  vec2 p,
  float t,
  vec2 dir,
  float freq,
  float speed,
  float phaseOff,
  float slopeAmp,
  inout vec2 gradAcc
) {
  float ph = dot(p, dir) * freq + t * speed + phaseOff;
  float s = sin(ph);
  float c = cos(ph);
  float h = exp(1.35 * (s - 1.0));
  float dh = 1.35 * c * h;
  gradAcc += dir * (dh * slopeAmp);
}

vec2 evalFishScaleRefractGrad(vec2 uv, float aspect, float t) {
  vec2 p0 = uv * vec2(aspect, 1.0);
  vec2 warp = vec2(
    sin(p0.y * 4.4 + p0.x * 1.8 + t * 0.30) * 0.052 + cos(p0.y * 7.6 - p0.x * 3.7 - t * 0.22) * 0.022,
    cos(p0.x * 4.1 - p0.y * 2.2 - t * 0.26) * 0.042 + sin(p0.x * 6.9 + p0.y * 4.3 + t * 0.19) * 0.018
  );
  vec2 p = (p0 + warp) * vec2(1.0, 1.68);

  vec2 g = vec2(0.0);
  addScaleRefractWave(p, t, normalize(vec2( 0.66,  0.75)), 28.0, 0.82, 0.31, 0.24, g);
  addScaleRefractWave(p, t, normalize(vec2(-0.66,  0.75)), 32.0, 0.90, 1.94, 0.23, g);
  addScaleRefractWave(p, t, normalize(vec2( 0.76,  0.65)), 42.0, 1.06, 3.17, 0.20, g);
  addScaleRefractWave(p, t, normalize(vec2(-0.75,  0.66)), 47.0, 1.16, 4.83, 0.19, g);
  addScaleRefractWave(p, t, normalize(vec2( 0.52,  0.85)), 58.0, 1.32, 1.12, 0.10, g);
  addScaleRefractWave(p, t, normalize(vec2(-0.51,  0.86)), 64.5, 1.44, 5.41, 0.095, g);
  addScaleRefractWave(p, t, normalize(vec2( 0.82,  0.57)), 78.0, 1.58, 2.68, 0.040, g);
  addScaleRefractWave(p, t, normalize(vec2(-0.81,  0.59)), 86.0, 1.70, 0.79, 0.036, g);
  return vec2(g.x, g.y * 1.22);
}

void evalDropletWaveField(
  vec2 uv,
  float aspect,
  int rippleCount,
  vec4 ripples[6],
  vec4 rippleMeta[6],
  out vec2 dropGrad,
  out float dropCaustic
) {
  dropGrad = vec2(0.0);
  dropCaustic = 0.0;
  if (rippleCount <= 0) return;
  for (int i = 0; i < 6; i++) {
    if (i >= rippleCount) break;
    vec4 r = ripples[i];
    vec4 m = rippleMeta[i];
    float age = r.z;
    float life = max(0.25, m.x);
    if (age <= 0.0 || age >= life) continue;

    float speed = m.y;
    float strength = m.z;
    vec2 delta = (uv - r.xy) * vec2(aspect, 1.0);
    float dist = length(delta);
    vec2 dir = dist > 0.0004 ? (delta / dist) : vec2(0.0);

    float frontR = speed * (age / (1.0 + 0.14 * age)) * 1.20;
    float width = 0.0125 + age * 0.0062;
    float x = (dist - frontR) / width;

    float birth = smoothstep(0.0, 0.055, age);
    float lifeFade = 1.0 - smoothstep(life * 0.60, life, age);
    float radAtten = 1.0 / sqrt(1.0 + frontR * 2.2);
    float envTime = exp(-age * 0.62) * birth * lifeFade * radAtten * strength;

    float xSkew = x > 0.0 ? x * 1.80 : x * 0.56;
    float envSpace = exp(-0.34 * xSkew * xSkew);
    float k = 3.05;
    float c = cos(x * k);
    float s = sin(x * k);

    float dEnvDx = -0.68 * xSkew * (x > 0.0 ? 1.80 : 0.56) * envSpace;
    float dhDx = dEnvDx * c - k * envSpace * s;

    float centerSafe = smoothstep(0.0, 0.007, dist);
    float waveSlope = dhDx * 0.42 * envTime * centerSafe;
    float waveHeight = envSpace * c * envTime * centerSafe;

    if (age < 0.46 && dist < 0.08) {
      float xd = dist / 0.015;
      float dimpleEnv = exp(-0.5 * xd * xd);
      float dimpleOsc = exp(-age * 6.2) * sin(age * 17.5) * smoothstep(0.46, 0.03, age) * strength;
      waveSlope += (-xd * dimpleEnv) * dimpleOsc * 0.72;
      waveHeight += dimpleEnv * dimpleOsc * 0.48;
    }

    dropGrad += dir * waveSlope;
    dropCaustic += waveHeight;
  }
}
`;

/**
 * Premultiplied phrase-layer composite quad shader with continuous per-phrase optical refraction!
 * - uRefractMix ramps smoothly 0.0 -> 1.0 as each phrase sinks into water (C2 continuity, ZERO flash/pop!)
 * - Single-channel pure monochrome Snell refraction (ZERO glare, ZERO chromatic fringe)
 */
export const COMPOSITE_LAYER_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uAlpha;
uniform float uRefractMix;     // submergeMix * rippleStrength (0.0 on surface -> smooth ramp underwater!)
uniform vec2 uScreenSize;      // (screenPxW, screenPxH)
uniform vec2 uUvPerScreenUv;   // local FBO UV delta per unit screen UV
uniform vec4 uClampRect;       // (minU, minV, maxU, maxV)
uniform float uAspect;
uniform float uTime;
uniform int uRippleCount;
uniform vec4 uRipples[6];
uniform vec4 uRippleMeta[6];
out vec4 fragColor;
${WATER_WAVE_GLSL}
void main() {
  vec2 sampleUv = vUv;
  if (uRefractMix > 0.0005) {
    vec2 screenUv = gl_FragCoord.xy / max(vec2(1.0), uScreenSize);
    vec2 scaleGrad = evalFishScaleRefractGrad(screenUv, uAspect, uTime);
    vec2 dropGrad;
    float dropCaustic;
    evalDropletWaveField(screenUv, uAspect, uRippleCount, uRipples, uRippleMeta, dropGrad, dropCaustic);
    vec2 screenOffset = (scaleGrad * 0.015 + dropGrad * 0.026) * vec2(1.0 / max(0.25, uAspect), 1.0) * uRefractMix;
    sampleUv = clamp(vUv + screenOffset * uUvPerScreenUv, uClampRect.xy, uClampRect.zw);
  }
  vec4 c = texture(uTex, sampleUv) * uAlpha;
  if (c.a <= 0.002) discard;
  fragColor = c;
}
`;

/**
 * Physical 2D Water-Surface Droplet Highlight & Underwater Composite Shader.
 * - Underwater phrases in uUnderwaterTex are ALREADY refracted at their exact continuous depth
 *   (submergeMix 0 -> 1) inside COMPOSITE_LAYER_FRAG -> ZERO binary 0%->100% refraction pop!
 * - Applies delicate localized droplet meniscus highlights strictly from dropGrad (ZERO full-screen glare!).
 */
export const WATER_SURFACE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;

uniform sampler2D uUnderwaterTex;
uniform float uAspect;
uniform float uTime;
uniform float uIsLight;
uniform float uTransparent;
uniform float uRippleStrength;
uniform int uRippleCount;
uniform vec4 uRipples[6];     // (cx, cy_gl, ageSec, unused)
uniform vec4 uRippleMeta[6];  // (lifeSec, speed, strength, unused)

out vec4 fragColor;
${WATER_WAVE_GLSL}
void main() {
  vec2 dropGrad = vec2(0.0);
  float dropCaustic = 0.0;

  if (uRippleStrength > 0.001 && uRippleCount > 0) {
    evalDropletWaveField(vUv, uAspect, uRippleCount, uRipples, uRippleMeta, dropGrad, dropCaustic);
  }

  float rAmp = uRippleStrength;
  vec4 under = texture(uUnderwaterTex, vUv);

  // Surface lighting STRICTLY from localized droplets (dropGrad ONLY -> ZERO full-screen glare!)
  vec2 lightDir = normalize(vec2(-0.56, 0.83));
  float slope = dot(dropGrad, lightDir);
  float crest = clamp(slope, 0.0, 1.0);
  float trough = clamp(-slope, 0.0, 1.0);
  float steep = clamp(length(dropGrad), 0.0, 1.6);

  // Transparent overlay mode (悬浮 / 矩阵 / 特写):
  // Calm background stays strictly alpha = 0; ONLY active droplet rings catch delicate liquid glint!
  if (uTransparent > 0.5) {
    float glintA = clamp((pow(crest, 1.6) * 0.30 + pow(crest, 4.0) * 0.28) * rAmp, 0.0, 0.48);
    float coolShadowA = clamp(pow(trough, 1.25) * 0.12 * rAmp, 0.0, 0.18);
    vec3 glintCol = uIsLight > 0.5 ? vec3(1.0, 1.0, 1.0) : vec3(0.78, 0.90, 1.0);
    vec3 shadowCol = uIsLight > 0.5 ? vec3(0.72, 0.84, 0.98) : vec3(0.02, 0.04, 0.08);
    float surfA = clamp(glintA + coolShadowA, 0.0, 0.52);
    vec3 surfPremul = glintCol * glintA + shadowCol * coolShadowA;
    vec3 outRgb = surfPremul + under.rgb * (1.0 - surfA);
    float outA = surfA + under.a * (1.0 - surfA);
    fragColor = vec4(clamp(outRgb, 0.0, 1.0), clamp(outA, 0.0, 1.0));
    return;
  }

  vec3 col = under.rgb;

  if (uIsLight > 0.5) {
    // Sunlit clear porcelain water: spotless empty surface, clean aqua-sky + white highlights strictly on droplet rings
    vec3 iceShadow = vec3(0.72, 0.84, 0.98);
    float shadowMix = clamp(pow(trough, 1.05) * 0.56 * rAmp, 0.0, 0.60);
    col = mix(col, min(col, iceShadow), shadowMix * 0.72);
    col = mix(col, iceShadow, shadowMix * 0.38);

    float caustic = clamp(dropCaustic, 0.0, 1.2) * 0.036 * rAmp;
    col += vec3(caustic * 0.90, caustic * 0.96, caustic);

    float sheen = clamp(pow(crest, 1.15) * 0.74 * rAmp, 0.0, 0.84);
    float spec = clamp(pow(crest, 3.2) * 0.58 * rAmp, 0.0, 0.66);
    col = mix(col, vec3(1.0), clamp(sheen + spec, 0.0, 0.95));
  } else {
    // Moonlit midnight water: serene deep ink surface, cool silver-ice moonlight strictly on droplet rings
    vec3 deepTrough = vec3(0.014, 0.024, 0.046);
    float shadowMix = clamp(pow(trough, 1.08) * 0.55 * rAmp, 0.0, 0.62);
    col = mix(col, deepTrough, shadowMix);

    float caustic = clamp(dropCaustic, 0.0, 1.2) * 0.045 * rAmp;
    col += vec3(0.36, 0.58, 0.92) * caustic;

    vec3 moonTint = vec3(0.58, 0.78, 1.0);
    float sheen = clamp(pow(crest, 1.30) * 0.36 * rAmp, 0.0, 0.46);
    float spec = clamp(pow(crest, 3.6) * 0.42 * rAmp, 0.0, 0.54);
    col += moonTint * sheen + vec3(0.92, 0.97, 1.0) * spec + vec3(0.10, 0.18, 0.30) * steep * 0.06 * rAmp;
  }

  // 1-LSB IGN dither keeps ultra-delicate light-water gradients 100% banding-free
  float dither = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  fragColor = vec4(clamp(col + vec3(dither), 0.0, 1.0), 1.0);
}
`;
