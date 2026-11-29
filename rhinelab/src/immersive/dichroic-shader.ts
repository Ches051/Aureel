// ============================================================================
// 光膜 · Dichroic Iso-Silk — Single-Pass WebGL2 Optical Thin-Film Shader
//   1. Hero (85%): Continuously flowing darkroom APO thin-film silk ribbons
//      (2-stage curl-advected glass film / aspheric lens / cylindrical prism)
//      with true 3-wavelength Airy optical interference
//   2. Clever Signature Accent (15%): 0%-shadow-floor light-gated optical
//      iso-thickness contour filaments derived from the exact same surface
//      height & OPD field, surging chromatically on drum-beat crests
//   3. Tactile Craft: Screen-anchored 15-deg hexagonal quartz micro-prism
//      lattice + broad elliptical acoustic billows + IGN blue-noise dither
// ============================================================================

export const FULLSCREEN_VERTEX_GLSL = `#version 300 es
precision highp float;

const vec2 POS[3] = vec2[3](
  vec2(-1.0, -1.0),
  vec2( 3.0, -1.0),
  vec2(-1.0,  3.0)
);

void main() {
  gl_Position = vec4(POS[gl_VertexID], 0.0, 1.0);
}
`;

export const DICHROIC_FRAGMENT_GLSL = `#version 300 es
precision highp float;

out vec4 fragColor;

uniform vec2 uResolution;
uniform float uDpr;
uniform float uTime;
uniform float uFlowTime;
uniform float uLevel;
uniform float uPulse;
uniform vec4 uRipples[4];

// Palette (physical linear space)
uniform vec3 uSubstrate;
uniform vec3 uMidTone;
uniform vec3 uKeyLight;
uniform vec3 uRimLight;
uniform vec3 uAccent;
uniform float uIsLight;
uniform float uCoverFidelity;
uniform vec3 uCoverTL;
uniform vec3 uCoverTR;
uniform vec3 uCoverBL;
uniform vec3 uCoverBR;

// Material parameters
uniform float uSurfaceShape;    // 0: Flowing Silk Film, 1: Aspheric Lens, 2: Cylindrical Prism
uniform float uFilmThickness;   // nm (280..740)
uniform float uRefractiveIndex; // 1.32..1.78
uniform float uIridescence;     // 0..1 thin-film coating chroma
uniform float uContourStrength; // 0..1.4 delicate light-gated optical contour accent
uniform float uContourDensity;  // 8..36 contour spacing
uniform float uFacetSize;       // physical px per precision quartz micro-prism (2.2..7.5)
uniform float uFacetSparkle;    // 0..1.4 micro-prism grazing glint & bevel intensity
uniform float uBeatUndulation;  // 0..1.6 elastic membrane bulge amplitude on drum hits
uniform float uBeatRipple;      // 0..1.5 4-slot broad silky wave-packet amplitude
uniform float uLightSpeed;      // integrated externally into uFlowTime
uniform float uLightExposure;   // 0.4..1.7 exposure

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm3(vec2 p) {
  const mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  float sum = 0.0;
  float amp = 0.56;
  sum += amp * vnoise(p);
  p = rot * p * 1.92 + vec2(13.4, 7.8);
  amp *= 0.46;
  sum += amp * vnoise(p);
  p = rot * p * 1.95 + vec2(5.1, 19.3);
  amp *= 0.38;
  sum += amp * vnoise(p);
  return sum;
}

float ignDither(vec2 coord) {
  return fract(52.9829189 * fract(dot(coord, vec2(0.06711056, 0.00583715))));
}

float membraneBeatHeight(vec2 p, float flow) {
  float hBeat = 0.0;
  const mat2 rot18 = mat2(0.9510565, -0.3090170, 0.3090170, 0.9510565);
  vec2 q = rot18 * p;
  float swell = (uPulse * 0.22 + uLevel * 0.08) * uBeatUndulation;
  float gust = 0.65 + 0.35 * sin(q.x * 2.2 - flow * 1.25 + q.y * 0.7);
  hBeat += swell * gust * exp(-0.48 * dot(p, p));

  if (uBeatRipple > 0.001) {
    for (int k = 0; k < 4; k++) {
      vec4 rip = uRipples[k];
      float age = rip.z;
      float amp = rip.w;
      if (amp > 0.001 && age >= 0.0 && age < 2.8) {
        vec2 d = rot18 * (p - rip.xy);
        float r = sqrt(dot(d * vec2(0.76, 1.14), d * vec2(0.76, 1.14)) + 0.055);
        float front = age * 0.72;
        float dr = r - front;
        float width = 0.25 + age * 0.075;
        float env = exp(-(dr * dr) / (width * width));
        float birth = smoothstep(0.0, 0.075, age);
        float decay = exp(-age * 1.08);
        float wave = (0.76 * cos(dr * 5.8) + 0.24) * env;
        hBeat += wave * amp * birth * decay * 0.135 * uBeatRipple;
      }
    }
  }
  return hBeat;
}

vec2 opticalHeight(vec2 p, float flow) {
  float hBase = 0.0;

  if (uSurfaceShape < 0.5) {
    const mat2 rot18 = mat2(0.9510565, -0.3090170, 0.3090170, 0.9510565);
    vec2 q = rot18 * p;
    vec2 p1 = q * vec2(0.76, 1.12) - vec2(flow * 0.32, flow * 0.06);
    vec2 w1 = vec2(fbm3(p1), fbm3(p1 + vec2(4.7, 2.3))) - 0.5;
    vec2 p2 = q * vec2(1.02, 1.38) + w1 * 1.25 - vec2(flow * 0.52, -flow * 0.09);
    float silkFold = (fbm3(p2) - 0.48) * 0.74;
    float windWave = 0.11 * sin(q.x * 2.25 - flow * 1.05 + w1.y * 2.1);
    hBase = q.y * 0.24 + silkFold + windWave;
  } else if (uSurfaceShape < 1.5) {
    float slow = flow * 0.45;
    vec2 c = vec2(0.24 + 0.18 * sin(slow * 0.62), -0.10 + 0.12 * cos(slow * 0.51));
    vec2 d = p - c;
    float r2 = dot(d, d);
    float r = sqrt(r2 + 0.055);
    float lens = -0.34 * r2 + 0.10 * r2 * r2;
    float bend = 0.12 * sin(d.x * 2.1 - d.y * 1.35 - slow * 1.15);
    float zone = 0.045 * cos(r * 4.5 - slow * 0.85);
    hBase = lens + bend + zone;
  } else {
    float slow = flow * 0.45;
    float ang = -0.48 + 0.07 * sin(slow * 0.42);
    mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
    vec2 q = rot * p;
    float flute1 = 0.24 * cos(q.x * 2.5 - slow * 1.10) * exp(-q.x * q.x * 0.28);
    float flute2 = 0.11 * sin(q.x * 4.2 - q.y * 0.8 - slow * 0.78);
    float bevel = -0.14 * q.y * q.y;
    hBase = flute1 + flute2 + bevel;
  }

  float hBeat = membraneBeatHeight(p, flow);
  return vec2(hBase + hBeat, hBeat);
}

vec3 opticalNormal(vec2 p, float flow) {
  float eps = 0.005;
  float hL = opticalHeight(p - vec2(eps, 0.0), flow).x;
  float hR = opticalHeight(p + vec2(eps, 0.0), flow).x;
  float hD = opticalHeight(p - vec2(0.0, eps), flow).x;
  float hU = opticalHeight(p + vec2(0.0, eps), flow).x;
  return normalize(vec3((hL - hR) / (2.0 * eps), (hD - hU) / (2.0 * eps), 1.0));
}

vec4 hexMicroPrism(vec2 fragPx, float cellPx) {
  const mat2 rot15 = mat2(0.9659258, -0.2588190, 0.2588190, 0.9659258);
  vec2 p = (rot15 * fragPx) / max(cellPx, 2.0);

  const vec2 s = vec2(1.0, 1.7320508);
  vec2 h = s * 0.5;
  vec2 a = mod(p, s) - h;
  vec2 b = mod(p - h, s) - h;
  vec2 gv = dot(a, a) < dot(b, b) ? a : b;
  vec2 id = floor((p - gv) * 2.0 + 0.5);

  vec2 ag = abs(gv);
  float hexDist = max(dot(ag, normalize(s)), ag.x);
  float edgeDist = max(0.0, 0.5 - hexDist);

  float cellHash = hash12(id + vec2(13.7, 29.1));
  vec2 microJitter = (hash22(id + vec2(51.3, 17.9)) - 0.5) * 0.55;
  vec2 facetTilt = gv * 1.15 + microJitter;
  return vec4(facetTilt, edgeDist, cellHash);
}

float slitSpecular(vec3 N, vec3 H, vec3 slitAxis, float alphaAlong, float alphaAcross) {
  vec3 T = normalize(slitAxis - N * dot(slitAxis, N));
  vec3 B = normalize(cross(N, T));
  float NdotH = max(dot(N, H), 0.001);
  float TdotH = dot(T, H);
  float BdotH = dot(B, H);
  float e = (TdotH * TdotH) / (alphaAlong * alphaAlong) + (BdotH * BdotH) / (alphaAcross * alphaAcross);
  float denom = e + NdotH * NdotH;
  return 1.0 / (3.14159265 * alphaAlong * alphaAcross * denom * denom + 1e-4);
}

vec3 airyOpticalCoating(float opdNm) {
  const vec3 lambda = vec3(635.0, 540.0, 455.0);
  vec3 phase = (6.2831853 * opdNm) / lambda + 2.35;
  vec3 refl = 0.5 + 0.5 * cos(phase);
  refl.g *= 0.78;
  float lum = dot(refl, vec3(0.2126, 0.7152, 0.0722));
  return mix(vec3(lum), refl, 0.78);
}

void main() {
  float minDim = min(uResolution.x, uResolution.y);
  vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / minDim;

  float flow = uFlowTime;
  vec2 hv = opticalHeight(p, flow);
  float h = hv.x;
  float hBeat = hv.y;
  vec3 Nmacro = opticalNormal(p, flow);
  vec3 V = normalize(vec3(-p * 0.22, 1.0));

  float a1 = flow * 0.28 + 0.62;
  float a2 = -flow * 0.21 + 2.78;
  vec3 L1 = normalize(vec3(cos(a1) * 0.74, sin(a1) * 0.52 + 0.18, 0.76));
  vec3 L2 = normalize(vec3(cos(a2) * 0.82, sin(a2) * 0.48 - 0.14, 0.66));
  vec3 H1 = normalize(L1 + V);
  vec3 H2 = normalize(L2 + V);

  vec3 slit1 = normalize(vec3(-sin(a1 * 0.45 + 0.35), cos(a1 * 0.45 + 0.35), 0.12));
  vec3 slit2 = normalize(vec3(cos(a2 * 0.38), sin(a2 * 0.38), 0.10));

  float NdotV = max(dot(Nmacro, V), 0.04);
  float fresnel = 0.03 + 0.97 * pow(1.0 - NdotV, 3.6);

  float ribbonBroad1 = slitSpecular(Nmacro, H1, slit1, 0.66, 0.22) * 0.092;
  float ribbonCore1  = slitSpecular(Nmacro, H1, slit1, 0.46, 0.095) * 0.038;
  float ribbonBroad2 = slitSpecular(Nmacro, H2, slit2, 0.72, 0.25) * 0.068;
  float ribbonCore2  = slitSpecular(Nmacro, H2, slit2, 0.50, 0.11) * 0.026;
  float totalMacroLum = ribbonBroad1 + ribbonCore1 + ribbonBroad2 + ribbonCore2;

  float cellPx = max(uFacetSize * max(uDpr, 1.0), 2.2);
  vec4 hex = hexMicroPrism(gl_FragCoord.xy, cellPx);
  vec2 facetTilt = hex.xy;
  float edgeDist = hex.z;
  float cellHash = hex.w;

  float cellFw = fwidth(edgeDist);
  float microBandLimit = smoothstep(0.55, 0.12, cellFw);

  vec3 Nfacet = normalize(Nmacro + vec3(facetTilt * 0.09, 0.0));
  float fSpec1 = slitSpecular(Nfacet, H1, slit1, 0.42, 0.095) * 0.034;
  float fSpec2 = slitSpecular(Nfacet, H2, slit2, 0.46, 0.108) * 0.024;
  float bevelLine = (1.0 - smoothstep(0.0, max(cellFw * 1.4, 0.045), edgeDist)) * microBandLimit;
  float domeShade = mix(0.86, 1.14, smoothstep(0.0, 0.45, edgeDist)) * mix(0.91, 1.10, cellHash);

  float sinTheta2 = max(0.0, 1.0 - NdotV * NdotV);
  float nFilm = max(uRefractiveIndex, 1.1);
  float cosThetaT = sqrt(max(0.04, 1.0 - sinTheta2 / (nFilm * nFilm)));

  float photoelasticShift = hBeat * 480.0;
  float localThickness = uFilmThickness + h * 460.0 + photoelasticShift;
  float opdMacro = 2.0 * nFilm * localThickness * cosThetaT;
  float opdFacet = opdMacro + (cellHash - 0.5) * 68.0;

  vec3 thinMacro = airyOpticalCoating(opdMacro);
  vec3 thinFacet = airyOpticalCoating(opdFacet);

  vec3 coverMacroTone = mix(uAccent * 1.12 + 0.06, uRimLight * 1.04 + 0.06, 0.34);
  vec3 presetCoatedMacro = mix(thinMacro, uAccent * 1.2 + 0.12, 0.26);
  vec3 presetCoatedFacet = mix(thinFacet, uAccent * 1.25 + 0.10, 0.22);
  vec3 coverCoatedMacro = mix(thinMacro * 0.42 + 0.58, coverMacroTone, 0.76);
  vec3 coverCoatedFacet = mix(thinFacet * 0.42 + 0.58, coverMacroTone, 0.72);
  vec3 coatedTint = mix(vec3(1.0), mix(presetCoatedMacro, coverCoatedMacro, uCoverFidelity), max(uIridescence, uCoverFidelity * 0.56));
  vec3 facetTint  = mix(vec3(1.0), mix(presetCoatedFacet, coverCoatedFacet, uCoverFidelity), max(uIridescence, uCoverFidelity * 0.50));

  // Light-gated optical iso-thickness contour filaments (0% darkroom shadow floor)
  float beatCrestVis = smoothstep(0.016, 0.145, abs(hBeat));
  float isoField = h + (opdMacro - 2.0 * nFilm * uFilmThickness) * 0.00032;
  float vIso = isoField * uContourDensity;
  float dvIso = max(fwidth(vIso), 1e-4);
  float pxScale = max(uDpr, 1.0);

  float minorDistPx = abs(fract(vIso - 0.5) - 0.5) / dvIso;
  float minorExt = smoothstep(0.003, 0.018, dvIso);
  float minorBand = exp(-1.55 * dvIso * dvIso);
  float minorContour = (1.0 - smoothstep(0.28 * pxScale, 0.28 * pxScale + 1.05, minorDistPx)) * minorExt * minorBand;

  float vMaj = vIso * 0.25;
  float dvMaj = max(fwidth(vMaj), 1e-4);
  float majorDistPx = abs(fract(vMaj - 0.5) - 0.5) / dvMaj;
  float majorBand = exp(-1.25 * dvMaj * dvMaj) * smoothstep(0.0012, 0.006, dvMaj);
  float majorContour = (1.0 - smoothstep(0.45 * pxScale, 0.45 * pxScale + 1.15, majorDistPx)) * majorBand;
  float majorGroove = (1.0 - smoothstep(1.1 * pxScale, 2.8 * pxScale, majorDistPx)) * (1.0 - majorContour) * majorBand;

  float sheenGate = smoothstep(0.075, 0.30, totalMacroLum + fresnel * totalMacroLum * 1.15);
  float beatGate  = beatCrestVis * (0.58 + 0.42 * smoothstep(0.015, 0.22, totalMacroLum + fresnel * 0.32));
  float calmGate  = sheenGate * 0.54;
  float surgeGate = beatGate * (0.98 + 0.52 * uPulse);
  float contourGate = clamp(max(calmGate, surgeGate) + calmGate * surgeGate * 0.32, 0.0, 1.65) * uContourStrength;
  float daylightGate = smoothstep(0.042, 0.22, totalMacroLum + beatGate * 0.36 + max(0.0, h) * 0.10) * uContourStrength;

  vec3 beatDispersion = airyOpticalCoating(opdMacro + 145.0 * (hBeat >= 0.0 ? 1.0 : -1.0) * beatGate + 85.0 * uPulse);
  vec3 contourHue = mix(coatedTint * mix(uRimLight, uKeyLight, 0.56), uKeyLight * coatedTint, 0.42);
  contourHue = mix(contourHue, beatDispersion * mix(uKeyLight, uAccent, 0.36) * 1.22, beatGate * 0.76);
  vec3 majorHue   = mix(contourHue, mix(uKeyLight, uAccent, 0.42), 0.32 + 0.30 * beatGate);

  float audioLift = 1.0 + uPulse * 0.11 + uLevel * 0.04;

  vec3 rimCoating = mix(
    mix(vec3(1.0), coatedTint.bgr, 0.42),
    mix(vec3(1.0), uRimLight * 0.72 + 0.36, 0.62),
    uCoverFidelity
  );
  vec3 sheenMacro =
    uKeyLight * (ribbonBroad1 + ribbonCore1) * coatedTint +
    uRimLight * (ribbonBroad2 + ribbonCore2) * rimCoating;

  float litEnvelope = smoothstep(0.015, 0.24, totalMacroLum + fresnel * 0.26 + beatCrestVis * 0.22);
  vec3 prismGlint = (uKeyLight * fSpec1 + uRimLight * fSpec2) * facetTint * domeShade;
  vec3 prismBevel = mix(uRimLight, uKeyLight, 0.55) * coatedTint * bevelLine * litEnvelope * (0.040 + 0.032 * beatCrestVis);
  float facetRelief = mix(1.0, domeShade * (1.0 - 0.12 * bevelLine), litEnvelope * uFacetSparkle * 0.50 * microBandLimit);

  // Smooth linear-space blend between darkroom glass and daylight quartz (enables silky palette glide!)
  float curvBody = clamp(0.45 + h * 1.25 + fresnel * 0.52, 0.0, 1.0);
  // 4-quadrant curl-advected real cover fluid field (Apple Music liquid-silk spatial flow!)
  vec2 screenUv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
  vec2 centeredUv = screenUv - 0.5;
  float driftAng = 0.18 * sin(flow * 0.16);
  mat2 driftRot = mat2(cos(driftAng), -sin(driftAng), sin(driftAng), cos(driftAng));
  vec2 coverUv = clamp(driftRot * centeredUv + 0.5 + Nmacro.xy * 0.24 + vec2(h * 0.16, -h * 0.12), 0.0, 1.0);
  vec2 qf = smoothstep(0.05, 0.95, coverUv);
  vec3 coverField = mix(mix(uCoverBL, uCoverBR, qf.x), mix(uCoverTL, uCoverTR, qf.x), qf.y);

  vec3 presetBaseGlass = mix(uSubstrate, uMidTone, curvBody * 0.68);
  vec3 coverBaseGlass = mix(uSubstrate * 0.72, coverField, 0.44 + curvBody * 0.56);
  vec3 baseGlass = mix(presetBaseGlass, coverBaseGlass, uCoverFidelity);
  vec3 glazeBody = mix(uMidTone, coverField * 1.08, uCoverFidelity);
  vec3 thinGlaze = glazeBody * coatedTint * (0.30 + 0.70 * fresnel + 0.34 * beatCrestVis) * (0.52 + 0.48 * uIridescence);
  // Subtle secondary cover chroma veil across oblique folds in cover-follow mode
  vec3 coverObliqueVeil = mix(uRimLight, coverField, 0.45) * fresnel * (0.065 + 0.075 * smoothstep(-0.2, 0.55, h)) * uCoverFidelity;
  vec3 darkCol = (baseGlass + thinGlaze + coverObliqueVeil) * facetRelief;
  darkCol += (sheenMacro * 0.96 + (prismGlint * 0.80 + prismBevel) * uFacetSparkle) * uLightExposure * audioLift;
  darkCol *= 1.0 - majorGroove * 0.28 * min(contourGate, 1.15);
  float beatFlash = 1.0 + beatGate * (0.95 + 0.55 * uPulse);
  darkCol += (contourHue * minorContour * 0.068 + majorHue * majorContour * 0.165)
    * contourGate * beatFlash * (0.52 + 0.68 * totalMacroLum + 0.48 * beatCrestVis) * uLightExposure;
  float darkVig = smoothstep(1.22, 0.18, length(p * vec2(0.82, 1.0)));
  darkCol *= mix(0.48, 0.64, uCoverFidelity) + mix(0.52, 0.36, uCoverFidelity) * darkVig;

  float darkPeak = max(darkCol.r, max(darkCol.g, darkCol.b));
  float darkShoulder = mix(0.52, 0.62, uCoverFidelity);
  if (darkPeak > darkShoulder) {
    float mapped = darkShoulder + 0.32 * (1.0 - exp(-(darkPeak - darkShoulder) * 1.85));
    darkCol = darkCol * (mapped / darkPeak);
  }

  vec3 col = darkCol;
  if (uIsLight > 0.001) {
    float curvShade = clamp(0.5 + h * 1.15, 0.0, 1.0);
    vec3 presetQuartz = mix(uMidTone * 1.18, uSubstrate, 0.54 + 0.46 * curvShade);
    // In cover-follow daylight mode, flow all 4 real cover watercolor quadrants cleanly across silk folds!
    vec3 coverQuartz = mix(coverField * 0.96, mix(coverField, uSubstrate, 0.28), curvShade);
    coverQuartz = mix(coverQuartz, mix(uRimLight, coverField, 0.45), clamp(fresnel * 0.24, 0.0, 0.30));
    vec3 baseQuartz = mix(presetQuartz, coverQuartz, uCoverFidelity);
    vec3 tintShift = mix(
      mix(vec3(1.0), thinMacro * 0.85 + 0.25, uIridescence * 0.26),
      mix(vec3(1.0), mix(uAccent * 0.42 + 0.68, thinMacro * 0.45 + 0.60, 0.28), max(uIridescence, 0.24) * 0.28),
      uCoverFidelity
    );
    vec3 lightCol = baseQuartz * tintShift * facetRelief;
    lightCol += (sheenMacro * mix(0.24, 0.32, uCoverFidelity) + prismGlint * 0.24 * uFacetSparkle) * uLightExposure * audioLift;
    lightCol -= vec3(0.018) * bevelLine * litEnvelope * uFacetSparkle;

    vec3 inkMinor = mix(uMidTone * 0.48, mix(vec3(0.14, 0.15, 0.18), uAccent * 0.46, uCoverFidelity * 0.72), 0.65);
    vec3 inkMajor = mix(uAccent * 0.56, uAccent * 0.24 + vec3(0.025), 0.42);
    lightCol = mix(lightCol, inkMinor, clamp(minorContour * mix(0.22, 0.26, uCoverFidelity) * daylightGate, 0.0, 0.36));
    lightCol = mix(lightCol, inkMajor, clamp(majorContour * mix(0.40, 0.46, uCoverFidelity) * daylightGate, 0.0, 0.54));

    float lightVig = smoothstep(1.26, 0.24, length(p * vec2(0.84, 1.0)));
    vec3 lightEdge = mix(uMidTone * 1.12, coverField * 0.90, uCoverFidelity);
    lightCol = mix(lightEdge, lightCol, mix(0.78, 0.74, uCoverFidelity) + mix(0.22, 0.26, uCoverFidelity) * lightVig);
    col = mix(darkCol, lightCol, clamp(uIsLight, 0.0, 1.0));
  }

  col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  col += (ignDither(gl_FragCoord.xy) - 0.5) / 255.0;
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;
