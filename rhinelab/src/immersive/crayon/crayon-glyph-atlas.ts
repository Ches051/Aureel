import { CRAYON_FONTS, getCrayonFontSpec, type CrayonFontId } from "./crayon-types";

// ============================================================================
// Bundled SIL OFL Handwritten Font Loader (zero external CDN, instant offline)
// ============================================================================
const injectedFontIds = new Set<string>();
const loadedFontFamilies = new Set<string>();
const fontLoadPromises = new Map<string, Promise<boolean>>();

function ensureFontFaceRule(family: string, url: string): void {
  if (typeof document === "undefined" || injectedFontIds.has(family)) return;
  injectedFontIds.add(family);
  const style = document.createElement("style");
  style.dataset.aureelCrayonFont = family;
  style.textContent = `@font-face { font-family: "${family}"; src: url("${url}") format("woff2"); font-weight: 400; font-style: normal; font-display: swap; }`;
  document.head.appendChild(style);
}

export function resolveCrayonFontFamily(fontId: CrayonFontId, customFamily: string): string {
  if (fontId === "custom" && customFamily.trim()) {
    return customFamily.trim().split(",")[0].replace(/^["']|["']$/g, "");
  }
  return getCrayonFontSpec(fontId).family;
}

export function isCrayonFontReady(family: string): boolean {
  return loadedFontFamilies.has(family);
}

export async function ensureCrayonFontLoaded(fontId: CrayonFontId, customFamily = ""): Promise<string> {
  // Always register all 3 bundled SIL OFL fonts so rare JP-only kanji (e.g. 臓) seamlessly
  // fall back to authentic handwriting (Jason3/Jason4) instead of jarring system Gothic/Mincho!
  for (const spec of CRAYON_FONTS) {
    ensureFontFaceRule(spec.family, spec.url);
  }

  const loadOne = (fam: string) => {
    if (loadedFontFamilies.has(fam)) return Promise.resolve(true);
    let pending = fontLoadPromises.get(fam);
    if (!pending) {
      pending = (async () => {
        try {
          if (typeof document !== "undefined" && document.fonts?.load) {
            await document.fonts.load(`400 48px "${fam}"`, "私はありがとう心臓你听见了吗Hello");
          }
          loadedFontFamilies.add(fam);
          return true;
        } catch {
          return false;
        }
      })();
      fontLoadPromises.set(fam, pending);
    }
    return pending;
  };

  if (fontId !== "custom") {
    const spec = getCrayonFontSpec(fontId);
    // Load primary + Jason3 handwritten Kanji fallback concurrently
    await Promise.all([
      loadOne(spec.family),
      spec.id !== "jason3" ? loadOne(CRAYON_FONTS[1].family) : Promise.resolve(true),
      typeof document !== "undefined" && document.fonts?.ready ? document.fonts.ready : Promise.resolve(),
    ]);
    return spec.family;
  }

  const fam = resolveCrayonFontFamily("custom", customFamily);
  await Promise.all([
    loadOne(fam),
    loadOne(CRAYON_FONTS[0].family),
    loadOne(CRAYON_FONTS[1].family),
  ]);
  return fam;
}

// ============================================================================
// High-Res 256×256 Glyph + True Geodesic Stroke-Order Write-On Map Baker
// Channels packed into RGBA8 Uint8Array (zero Uint8ClampedArray TS issues!):
//   R: Crisp 256×256 Canvas2D glyph alpha (0..255)
//   G: Geodesic topological stroke-order write-on progress S(x,y) (0..255)
//   B: Interior distance from outer ink edge (0 = edge, 255 = deep stroke core)
//   A: 255
// ============================================================================
export const GLYPH_TILE_SIZE = 256;
const RASTER_FONT_PX = 164;
const GRID = 64;
const GRID_N = GRID * GRID;

export interface BakedGlyphData {
  key: string;
  char: string;
  width: number;
  height: number;
  /** Aspect ratio of logical glyph box relative to fontPx (always 1.0 for square padded tile). */
  tileScale: number;
  /** Tight normalized optical X/Y centering offset applied during baking. */
  pixels: Uint8Array;
}

// Reusable scratch buffers (zero per-glyph heap churn!)
let bakeCanvas: HTMLCanvasElement | null = null;
let bakeCtx: CanvasRenderingContext2D | null = null;
const gMask = new Uint8Array(GRID_N);
const gComp = new Int16Array(GRID_N);
const gQueue = new Int16Array(GRID_N);
const gDist = new Float32Array(GRID_N);
const gStroke = new Float32Array(GRID_N);
const gStrokeTmp = new Float32Array(GRID_N);
const gEdgeDist = new Uint8Array(GRID_N);
const gVisited = new Uint8Array(GRID_N);

// Min-heap scratch for 64×64 geodesic Dijkstra (at most 4096 nodes)
const heapNode = new Int16Array(GRID_N * 4);
const heapKey = new Float32Array(GRID_N * 4);

function getBakeCtx(): CanvasRenderingContext2D {
  if (!bakeCanvas) {
    bakeCanvas = document.createElement("canvas");
    bakeCanvas.width = GLYPH_TILE_SIZE;
    bakeCanvas.height = GLYPH_TILE_SIZE;
    bakeCtx = bakeCanvas.getContext("2d", { willReadFrequently: true });
  }
  if (!bakeCtx) throw new Error("Canvas2D unavailable for glyph baking");
  return bakeCtx;
}

const DX4 = [1, -1, 0, 0];
const DY4 = [0, 0, 1, -1];
const DX8 = [1, 0, 1, -1, 0, -1, 1, -1];
const DY8 = [0, 1, 1, 0, -1, -1, -1, 1];
// Directional handwriting bias: moving down/right is cheapest, moving up/left is slightly costlier
// so loops & hooks sweep in authentic human writing direction!
const COST8 = [1.0, 1.0, 1.36, 1.32, 1.36, 1.72, 1.48, 1.48];

interface StrokeComp {
  id: number;
  area: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  seedIdx: number;
  seedScore: number;
  orderScore: number;
}

function computeStrokeAndInteriorMaps(alpha256: Uint8ClampedArray): void {
  const scale = GLYPH_TILE_SIZE / GRID; // 4

  // 1. Downsample 256×256 alpha -> 64×64 binary ink mask (max-pooled 4×4 so thin strokes never break!)
  for (let gy = 0; gy < GRID; gy += 1) {
    const sy0 = gy * scale;
    for (let gx = 0; gx < GRID; gx += 1) {
      const sx0 = gx * scale;
      let maxA = 0;
      for (let dy = 0; dy < scale; dy += 1) {
        const row = (sy0 + dy) * GLYPH_TILE_SIZE;
        for (let dx = 0; dx < scale; dx += 1) {
          const a = alpha256[(row + sx0 + dx) * 4 + 3];
          if (a > maxA) maxA = a;
        }
      }
      gMask[gy * GRID + gx] = maxA >= 44 ? 1 : 0;
    }
  }

  // 2. Interior distance from outer ink boundary (multi-source BFS from empty cells)
  let qHead = 0;
  let qTail = 0;
  gEdgeDist.fill(255);
  for (let i = 0; i < GRID_N; i += 1) {
    if (gMask[i] === 0) {
      gEdgeDist[i] = 0;
      gQueue[qTail++] = i;
    }
  }
  while (qHead < qTail) {
    const cur = gQueue[qHead++];
    const dNext = gEdgeDist[cur] + 1;
    if (dNext > 12) continue;
    const cx = cur % GRID;
    const cy = (cur / GRID) | 0;
    for (let k = 0; k < 4; k += 1) {
      const nx = cx + DX4[k];
      const ny = cy + DY4[k];
      if (nx < 0 || nx >= GRID || ny < 0 || ny >= GRID) continue;
      const ni = ny * GRID + nx;
      if (gEdgeDist[ni] > dNext) {
        gEdgeDist[ni] = dNext;
        gQueue[qTail++] = ni;
      }
    }
  }

  // 3. 4-connected component labeling to isolate natural strokes & radicals (e.g. 禾 vs ム, left stem vs loop in は)
  gComp.fill(-1);
  const comps: StrokeComp[] = [];
  for (let i = 0; i < GRID_N; i += 1) {
    if (gMask[i] === 0 || gComp[i] !== -1) continue;
    const cid = comps.length;
    let head = 0;
    let tail = 0;
    gQueue[tail++] = i;
    gComp[i] = cid;

    let minX = GRID;
    let minY = GRID;
    let maxX = 0;
    let maxY = 0;
    let seedIdx = i;
    let seedScore = 1e9;

    while (head < tail) {
      const cur = gQueue[head++];
      const cx = cur % GRID;
      const cy = (cur / GRID) | 0;
      if (cx < minX) minX = cx;
      if (cx > maxX) maxX = cx;
      if (cy < minY) minY = cy;
      if (cy > maxY) maxY = cy;
      // Start writing each stroke at its topmost-leftmost tip
      const sScore = cy * 0.56 + cx * 0.44;
      if (sScore < seedScore) {
        seedScore = sScore;
        seedIdx = cur;
      }
      for (let k = 0; k < 8; k += 1) {
        const nx = cx + DX8[k];
        const ny = cy + DY8[k];
        if (nx < 0 || nx >= GRID || ny < 0 || ny >= GRID) continue;
        const ni = ny * GRID + nx;
        if (gMask[ni] === 1 && gComp[ni] === -1) {
          gComp[ni] = cid;
          gQueue[tail++] = ni;
        }
      }
    }

    comps.push({
      id: cid,
      area: tail,
      minX,
      minY,
      maxX,
      maxY,
      seedIdx,
      seedScore,
      // Natural writing order: left radical before right radical, top bar before bottom bar
      orderScore: (minX + 0.22 * maxX) * 0.58 + (minY + 0.18 * maxY) * 0.42,
    });
  }

  gStroke.fill(-1);

  if (comps.length === 0) {
    for (let i = 0; i < GRID_N; i += 1) gStroke[i] = 0.5;
    return;
  }

  // Filter meaningful components; sort by authentic writing order
  comps.sort((a, b) => a.orderScore - b.orderScore);
  const weights = comps.map((c) => Math.pow(Math.max(3, c.area), 0.72));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

  // 4. Geodesic directional wavefront inside each component
  let cursorT = 0;
  for (let ci = 0; ci < comps.length; ci += 1) {
    const comp = comps[ci];
    const slice = weights[ci] / totalWeight;
    // Crisp sequential radical/stroke progression (2% micro-overlap avoids stray early dots!)
    const t0 = ci === 0 ? 0 : Math.max(0, cursorT - slice * 0.02);
    const t1 = ci === comps.length - 1 ? 1.0 : Math.min(1.0, cursorT + slice);
    cursorT += slice;

    // Dijkstra from comp.seedIdx strictly inside this component
    let hLen = 0;
    const push = (node: number, key: number) => {
      let idx = hLen++;
      heapNode[idx] = node;
      heapKey[idx] = key;
      while (idx > 0) {
        const p = (idx - 1) >> 1;
        if (heapKey[p] <= heapKey[idx]) break;
        const tn = heapNode[p]; const tk = heapKey[p];
        heapNode[p] = heapNode[idx]; heapKey[p] = heapKey[idx];
        heapNode[idx] = tn; heapKey[idx] = tk;
        idx = p;
      }
    };
    const pop = (): number => {
      const top = heapNode[0];
      hLen -= 1;
      if (hLen > 0) {
        heapNode[0] = heapNode[hLen];
        heapKey[0] = heapKey[hLen];
        let idx = 0;
        while (true) {
          const l = (idx << 1) + 1;
          const r = l + 1;
          let smallest = idx;
          if (l < hLen && heapKey[l] < heapKey[smallest]) smallest = l;
          if (r < hLen && heapKey[r] < heapKey[smallest]) smallest = r;
          if (smallest === idx) break;
          const tn = heapNode[smallest]; const tk = heapKey[smallest];
          heapNode[smallest] = heapNode[idx]; heapKey[smallest] = heapKey[idx];
          heapNode[idx] = tn; heapKey[idx] = tk;
          idx = smallest;
        }
      }
      return top;
    };

    const touched: number[] = [];
    gDist[comp.seedIdx] = 0;
    gVisited[comp.seedIdx] = 1;
    touched.push(comp.seedIdx);
    push(comp.seedIdx, 0);

    let maxD = 0.001;
    while (hLen > 0) {
      const cur = pop();
      const cd = gDist[cur];
      if (cd > maxD) maxD = cd;
      const cx = cur % GRID;
      const cy = (cur / GRID) | 0;

      for (let k = 0; k < 8; k += 1) {
        const nx = cx + DX8[k];
        const ny = cy + DY8[k];
        if (nx < 0 || nx >= GRID || ny < 0 || ny >= GRID) continue;
        const ni = ny * GRID + nx;
        if (gComp[ni] !== comp.id) continue;
        const nd = cd + COST8[k];
        if (!gVisited[ni] || nd < gDist[ni]) {
          if (!gVisited[ni]) {
            gVisited[ni] = 1;
            touched.push(ni);
          }
          gDist[ni] = nd;
          push(ni, nd);
        }
      }
    }

    for (let ti = 0; ti < touched.length; ti += 1) {
      const idx = touched[ti];
      const u = Math.min(1, gDist[idx] / maxD);
      gStroke[idx] = t0 + u * (t1 - t0);
      gVisited[idx] = 0;
    }
  }

  // 5. Dilate stroke progress 4 cells outward into empty halo so bilinear upsampling never drops to 0 at edges
  for (let pass = 0; pass < 4; pass += 1) {
    gStrokeTmp.set(gStroke);
    for (let gy = 0; gy < GRID; gy += 1) {
      for (let gx = 0; gx < GRID; gx += 1) {
        const idx = gy * GRID + gx;
        if (gStroke[idx] >= 0) continue;
        let sum = 0;
        let cnt = 0;
        for (let k = 0; k < 8; k += 1) {
          const nx = gx + DX8[k];
          const ny = gy + DY8[k];
          if (nx < 0 || nx >= GRID || ny < 0 || ny >= GRID) continue;
          const v = gStroke[ny * GRID + nx];
          if (v >= 0) {
            sum += v;
            cnt += 1;
          }
        }
        if (cnt > 0) gStrokeTmp[idx] = sum / cnt;
      }
    }
    gStroke.set(gStrokeTmp);
  }
  for (let i = 0; i < GRID_N; i += 1) {
    if (gStroke[i] < 0) gStroke[i] = 1.0;
  }
}

function sampleBilinearGrid(buf: Float32Array, u: number, v: number): number {
  const fx = Math.max(0, Math.min(GRID - 1.001, u * GRID - 0.5));
  const fy = Math.max(0, Math.min(GRID - 1.001, v * GRID - 0.5));
  const x0 = fx | 0;
  const y0 = fy | 0;
  const x1 = Math.min(GRID - 1, x0 + 1);
  const y1 = Math.min(GRID - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const a = buf[y0 * GRID + x0];
  const b = buf[y0 * GRID + x1];
  const c = buf[y1 * GRID + x0];
  const d = buf[y1 * GRID + x1];
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
}

function sampleBilinearByte(buf: Uint8Array, u: number, v: number): number {
  const fx = Math.max(0, Math.min(GRID - 1.001, u * GRID - 0.5));
  const fy = Math.max(0, Math.min(GRID - 1.001, v * GRID - 0.5));
  const x0 = fx | 0;
  const y0 = fy | 0;
  const x1 = Math.min(GRID - 1, x0 + 1);
  const y1 = Math.min(GRID - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const a = buf[y0 * GRID + x0];
  const b = buf[y0 * GRID + x1];
  const c = buf[y1 * GRID + x0];
  const d = buf[y1 * GRID + x1];
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
}

export function bakeCrayonGlyph(char: string, fontFamily: string): BakedGlyphData {
  const ctx = getBakeCtx();
  ctx.clearRect(0, 0, GLYPH_TILE_SIZE, GLYPH_TILE_SIZE);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#ffffff";
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.font = `400 ${RASTER_FONT_PX}px "${fontFamily}", "AureelJason3", "AureelJason4", "AureelChillZhuo", sans-serif`;

  const m = ctx.measureText(char);
  const asc = Number.isFinite(m.actualBoundingBoxAscent) && m.actualBoundingBoxAscent > 0
    ? m.actualBoundingBoxAscent
    : RASTER_FONT_PX * 0.78;
  const desc = Number.isFinite(m.actualBoundingBoxDescent) && m.actualBoundingBoxDescent >= 0
    ? m.actualBoundingBoxDescent
    : RASTER_FONT_PX * 0.16;
  const left = Number.isFinite(m.actualBoundingBoxLeft) ? m.actualBoundingBoxLeft : RASTER_FONT_PX * 0.45;
  const right = Number.isFinite(m.actualBoundingBoxRight) ? m.actualBoundingBoxRight : RASTER_FONT_PX * 0.45;

  const inkW = Math.max(1, left + right);
  const inkH = Math.max(1, asc + desc);
  const maxSafe = GLYPH_TILE_SIZE - 48; // 24px generous margin on all sides for AE Roughen Edges!
  const boxFit = Math.min(1.0, maxSafe / Math.max(inkW, inkH));
  // Normalize rare fallback CJK glyphs (e.g. JP-only 臓 falling back from ChillZhuo -> Jason3)
  // to ChillZhuo's exact optical cap height so every character in a phrase shares natural handwriting scale!
  const maxOpticalH = fontFamily === "AureelChillZhuo" ? RASTER_FONT_PX * 0.74 : RASTER_FONT_PX * 1.05;
  const opticalFit = inkH > maxOpticalH ? maxOpticalH / inkH : 1.0;
  const fit = boxFit * opticalFit;

  // Shared optical em-box baseline so CJK, Kana, Latin ascenders/descenders & punctuation align naturally!
  const defaultBaselineY = RASTER_FONT_PX * 0.34;
  const halfSafe = maxSafe * 0.5;
  let baselineY = defaultBaselineY;
  if ((baselineY - asc) * fit < -halfSafe) {
    baselineY = asc - halfSafe / fit;
  }
  if ((baselineY + desc) * fit > halfSafe) {
    baselineY = halfSafe / fit - desc;
  }
  let shiftX = 0;
  if (-left * fit < -halfSafe) shiftX = left - halfSafe / fit;
  if (right * fit > halfSafe) shiftX = halfSafe / fit - right;

  ctx.save();
  ctx.translate(GLYPH_TILE_SIZE * 0.5, GLYPH_TILE_SIZE * 0.5);
  ctx.scale(fit, fit);
  // Subtle rounded wax-crayon tip fullness (+2.8% em) gives slender pen skeletons real oil-pastel body!
  ctx.lineWidth = RASTER_FONT_PX * 0.028;
  ctx.strokeText(char, shiftX, baselineY);
  ctx.fillText(char, shiftX, baselineY);
  ctx.restore();

  const imgData = ctx.getImageData(0, 0, GLYPH_TILE_SIZE, GLYPH_TILE_SIZE).data;
  computeStrokeAndInteriorMaps(imgData);

  const pixels = new Uint8Array(GLYPH_TILE_SIZE * GLYPH_TILE_SIZE * 4);
  const invSize = 1 / GLYPH_TILE_SIZE;
  for (let y = 0; y < GLYPH_TILE_SIZE; y += 1) {
    const v = (y + 0.5) * invSize;
    const rowOff = y * GLYPH_TILE_SIZE;
    for (let x = 0; x < GLYPH_TILE_SIZE; x += 1) {
      const u = (x + 0.5) * invSize;
      const o = (rowOff + x) * 4;
      const alpha = imgData[o + 3];
      const strokeProg = sampleBilinearGrid(gStroke, u, v);
      // Normalize edge distance (0..4 cells -> 0..1) so shader knows stroke edge vs core
      const interior = Math.min(1, sampleBilinearByte(gEdgeDist, u, v) / 3.8);
      pixels[o] = alpha;
      pixels[o + 1] = Math.max(0, Math.min(255, Math.round(strokeProg * 255)));
      pixels[o + 2] = Math.max(0, Math.min(255, Math.round(interior * 255)));
      pixels[o + 3] = 255;
    }
  }

  return {
    key: `${fontFamily}|${char}`,
    char,
    width: GLYPH_TILE_SIZE,
    height: GLYPH_TILE_SIZE,
    // Undo only boxFit (canvas containment), preserving opticalFit normalization for fallback glyphs
    tileScale: GLYPH_TILE_SIZE / (RASTER_FONT_PX * boxFit),
    pixels,
  };
}
