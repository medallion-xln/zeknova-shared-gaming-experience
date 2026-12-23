import * as T from "../../assets/vendor/three.module.min.js";
const { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType } = /** @type {any} */ (T);

function hash2D(x, y, seed = 1337) {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

export function valueNoise2D(x, y, seed = 1337) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = smoothstep(x - xi);
  const yf = smoothstep(y - yi);
  const a = hash2D(xi, yi, seed);
  const b = hash2D(xi + 1, yi, seed);
  const c = hash2D(xi, yi + 1, seed);
  const d = hash2D(xi + 1, yi + 1, seed);
  return (a + (b - a) * xf) * (1 - yf) + (c + (d - c) * xf) * yf;
}

export function fbm2D(x, y, octaves = 4, seed = 1337) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, y * freq, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return norm > 0 ? sum / norm : 0;
}

function makeTexture(data, width, height, { srgb = false, repeat = true, mipmaps = true } = {}) {
  const tex = new DataTexture(data, width, height, RGBAFormat, UnsignedByteType);
  if (srgb) tex.colorSpace = SRGBColorSpace;
  if (repeat) {
    tex.wrapS = RepeatWrapping;
    tex.wrapT = RepeatWrapping;
  }
  tex.magFilter = LinearFilter;
  tex.minFilter = mipmaps ? LinearMipmapLinearFilter : LinearFilter;
  tex.generateMipmaps = mipmaps;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Multi-octave procedural terrain detail texture (albedo micro-variation).
 */
export function createTerrainDetailTexture(size = 128, seed = 101) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm2D((x / size) * 8, (y / size) * 8, 4, seed);
      const grain = valueNoise2D((x / size) * 28, (y / size) * 28, seed + 17);
      const v = Math.round((0.76 + n * 0.18 + grain * 0.06) * 255);
      const idx = (y * size + x) * 4;
      data[idx] = Math.min(255, v);
      data[idx + 1] = Math.min(255, Math.round(v * 0.99));
      data[idx + 2] = Math.min(255, Math.round(v * 0.96));
      data[idx + 3] = 255;
    }
  }
  return makeTexture(data, size, size, { srgb: true });
}

/**
 * Procedural weathered/worn metal roughness + scratch map for structures.
 */
export function createWornMetalTexture(size = 128, seed = 202) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const streak = fbm2D((x / size) * 3, (y / size) * 22, 3, seed);
      const grime = fbm2D((x / size) * 7, (y / size) * 7, 4, seed + 33);
      const edge = Math.min(x, y, size - 1 - x, size - 1 - y) < 4 ? 0.18 : 0;
      const roughness = Math.max(0.2, Math.min(1, 0.38 + streak * 0.28 + grime * 0.24 + edge));
      const v = Math.round(roughness * 255);
      const idx = (y * size + x) * 4;
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = v;
      data[idx + 3] = 255;
    }
  }
  return makeTexture(data, size, size, { srgb: false });
}

/**
 * Procedural height/displacement texture for terrain and stone micro-relief.
 */
export function createHeightDisplacementTexture(size = 128, seed = 303) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const h = fbm2D((x / size) * 6, (y / size) * 6, 4, seed);
      const v = Math.round(Math.max(0, Math.min(1, h)) * 255);
      const idx = (y * size + x) * 4;
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = v;
      data[idx + 3] = 255;
    }
  }
  return makeTexture(data, size, size, { srgb: false });
}

/**
 * 4-channel RGBA splat mask (R=grass/moss, G=sand/dust, B=rock/cliff, A=wet/shore).
 */
export function createSplatWeightTexture(size = 128, seed = 404) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * 5;
      const v = (y / size) * 5;
      const r = fbm2D(u, v, 3, seed);
      const g = fbm2D(u + 7, v + 3, 3, seed + 11);
      const b = fbm2D(u + 2, v + 9, 3, seed + 23);
      const a = fbm2D(u + 5, v + 5, 3, seed + 37);
      const sum = Math.max(0.001, r + g + b + a);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((r / sum) * 255);
      data[idx + 1] = Math.round((g / sum) * 255);
      data[idx + 2] = Math.round((b / sum) * 255);
      data[idx + 3] = Math.round((a / sum) * 255);
    }
  }
  return makeTexture(data, size, size, { srgb: false });
}

/**
 * Procedural water caustic interference pattern for riverbeds and shorelines.
 */
export function createCausticTexture(size = 128, seed = 505) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 4;
      const v = (y / size) * Math.PI * 4;
      const w1 = Math.sin(u + Math.sin(v * 1.5 + seed));
      const w2 = Math.cos(v * 1.3 - Math.cos(u * 1.2));
      const web = Math.pow(Math.max(0, 1 - Math.abs(w1 + w2) * 0.62), 3);
      const val = Math.round(Math.min(1, web) * 255);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(val * 0.72);
      data[idx + 1] = Math.round(val * 0.96);
      data[idx + 2] = val;
      data[idx + 3] = Math.round(val * 0.85);
    }
  }
  return makeTexture(data, size, size, { srgb: true });
}

/**
 * Organic foliage alpha mask for perforated canopy/understory cards.
 */
export function createFoliageAlphaMask(size = 64, seed = 606) {
  const data = new Uint8Array(size * size * 4);
  const half = size * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const dist = Math.hypot(dx, dy);
      const edgeNoise = fbm2D((x / size) * 7, (y / size) * 7, 3, seed);
      const alpha = dist < 0.72 + (edgeNoise - 0.5) * 0.35 ? 255 : 0;
      const idx = (y * size + x) * 4;
      data[idx] = alpha;
      data[idx + 1] = alpha;
      data[idx + 2] = alpha;
      data[idx + 3] = alpha;
    }
  }
  return makeTexture(data, size, size, { srgb: false, repeat: false });
}

/**
 * Radial scorch/impact decal texture for terrain-projected combat decals.
 */
export function createDecalScorchTexture(size = 64, seed = 707) {
  const data = new Uint8Array(size * size * 4);
  const half = size * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const dist = Math.hypot(dx, dy);
      const n = fbm2D((x / size) * 8, (y / size) * 8, 3, seed);
      const falloff = Math.max(0, 1 - dist * (0.9 + n * 0.35));
      const idx = (y * size + x) * 4;
      const shade = Math.round(28 + n * 34);
      data[idx] = shade;
      data[idx + 1] = Math.round(shade * 0.9);
      data[idx + 2] = Math.round(shade * 0.85);
      data[idx + 3] = Math.round(Math.pow(falloff, 1.6) * 235);
    }
  }
  return makeTexture(data, size, size, { srgb: true, repeat: false });
}

/**
 * Procedural interior room-grid texture for habitable building windows.
 */
export function createInteriorWindowTexture(size = 128, seed = 808) {
  const data = new Uint8Array(size * size * 4);
  const cells = 4;
  const cellPx = size / cells;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cx = Math.floor(x / cellPx);
      const cy = Math.floor(y / cellPx);
      const lx = (x % cellPx) / cellPx;
      const ly = (y % cellPx) / cellPx;
      const mullion = lx < 0.09 || lx > 0.91 || ly < 0.1 || ly > 0.9;
      const lit = hash2D(cx, cy, seed) > 0.32;
      const depthShade = 0.45 + (1 - ly) * 0.55;
      const idx = (y * size + x) * 4;
      if (mullion) {
        data[idx] = 22;
        data[idx + 1] = 36;
        data[idx + 2] = 44;
        data[idx + 3] = 255;
      } else if (lit) {
        data[idx] = Math.round(215 * depthShade);
        data[idx + 1] = Math.round(238 * depthShade);
        data[idx + 2] = Math.round(210 * depthShade);
        data[idx + 3] = 255;
      } else {
        data[idx] = Math.round(24 * depthShade);
        data[idx + 1] = Math.round(48 * depthShade);
        data[idx + 2] = Math.round(58 * depthShade);
        data[idx + 3] = 255;
      }
    }
  }
  return makeTexture(data, size, size, { srgb: true });
}
