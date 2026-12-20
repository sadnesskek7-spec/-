/**
 * Procedural texture library for the Lumi renderer.
 *
 * Every surface is painted from seamless simplex noise (sampled on a torus, so
 * tiles wrap in both directions). Each recipe bakes:
 *   - albedo: mostly neutral luminance with a slight hue bias, so the palette's
 *     per-instance colours keep driving the art direction;
 *   - a tangent-space normal map derived from the same height field.
 *
 * Results are cached for the lifetime of the page and shared between materials.
 * Data texture conventions follow the threejs-textures skill: scalar maps stay
 * in NoColorSpace, colour maps in SRGBColorSpace, mipmaps and anisotropy are
 * requested explicitly.
 */
import * as THREE from "three";
import { createNoise2D, createNoise4D } from "simplex-noise";

const TAU = Math.PI * 2;
const SLOPE = 4.4;

function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const noise4D = createNoise4D(prng(0x51f15e));
const noise2D = createNoise2D(prng(0xc10d5e));

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Simplex noise sampled on the product of two circles: perfectly tileable 2D. */
function torus(u: number, v: number, fu: number, fv: number, seed: number): number {
  const a = TAU * u * fu;
  const b = TAU * v * fv;
  const r = 0.86;
  return noise4D(
    Math.cos(a) * r + seed * 0.137,
    Math.sin(a) * r - seed * 0.271,
    Math.cos(b) * r + seed * 0.419,
    Math.sin(b) * r + seed * 0.533,
  );
}

/** Tileable fractal Brownian motion. `fu` / `fv` are whole cycles across the tile. */
function fbm(
  u: number,
  v: number,
  fu: number,
  fv: number,
  octaves: number,
  seed: number,
  gain = 0.5,
): number {
  let amp = 1;
  let sum = 0;
  let norm = 0;
  let f = 1;
  for (let o = 0; o < octaves; o += 1) {
    sum += amp * torus(u, v, fu * f, fv * f, seed + o * 17.17);
    norm += amp;
    amp *= gain;
    f *= 2;
  }
  return sum / norm;
}

/** Non-periodic fbm for sprite-like textures (clouds). */
function fbm2(x: number, y: number, octaves: number, seed = 0, gain = 0.5): number {
  let amp = 1;
  let sum = 0;
  let norm = 0;
  let f = 1;
  for (let o = 0; o < octaves; o += 1) {
    sum += amp * noise2D(x * f + seed * 7.13 + o * 11.7, y * f - seed * 3.91 + o * 4.3);
    norm += amp;
    amp *= gain;
    f *= 2;
  }
  return sum / norm;
}

// ------------------------------------------------------------------ surfaces

export type SurfaceKind = "grass" | "sand" | "moss" | "soil" | "rock" | "bark" | "foliage";

interface SurfaceTextures {
  map: THREE.DataTexture;
  normalMap: THREE.DataTexture;
}

interface PaintTarget {
  r: number;
  g: number;
  b: number;
  h: number;
}

interface Recipe {
  size: number;
  strength: number;
  paint(u: number, v: number, out: PaintTarget): void;
}

const RECIPES: Record<SurfaceKind, Recipe> = {
  grass: {
    size: 256,
    strength: 1.0,
    paint(u, v, o) {
      const broad = fbm(u, v, 2, 2, 4, 11.3);
      const clump = fbm(u, v, 7, 7, 3, 23.1);
      const blades = fbm(u, v, 38, 11, 2, 31.7);
      const fine = fbm(u, v, 54, 16, 2, 37.9);
      const l = clamp01(0.885 + 0.1 * broad + 0.075 * clump + 0.038 * blades + 0.022 * fine);
      o.r = clamp01(l * (1.0 + 0.03 * clump + 0.018 * broad));
      o.g = l;
      o.b = clamp01(l * (0.915 + 0.028 * clump + 0.028 * blades));
      o.h = clamp01(0.5 + 0.3 * clump + 0.2 * blades + 0.1 * fine + 0.08 * broad);
    },
  },
  sand: {
    size: 256,
    strength: 0.78,
    paint(u, v, o) {
      const warp = fbm(u, v, 2, 2, 2, 3.1);
      const ripple = Math.sin(TAU * (v * 13 + 0.3 * warp) + 0.6 * Math.sin(TAU * u * 2));
      const broad = fbm(u, v, 3, 3, 4, 5.2);
      const grain = fbm(u, v, 26, 26, 2, 7.7);
      const l = clamp01(0.9 + 0.065 * broad + 0.038 * ripple + 0.024 * grain);
      o.r = clamp01(l * 1.01);
      o.g = clamp01(l * 0.99);
      o.b = clamp01(l * 0.95);
      o.h = clamp01(0.5 + 0.2 * broad + 0.22 * ripple + 0.1 * grain);
    },
  },
  moss: {
    size: 256,
    strength: 1.05,
    paint(u, v, o) {
      const broad = fbm(u, v, 2, 2, 3, 2.3);
      const lumps = fbm(u, v, 9, 9, 3, 4.1);
      const fine = fbm(u, v, 28, 28, 2, 8.8);
      const l = clamp01(0.875 + 0.1 * broad + 0.085 * lumps + 0.035 * fine);
      o.r = clamp01(l * (0.975 + 0.035 * lumps));
      o.g = l;
      o.b = clamp01(l * (1.01 + 0.03 * broad));
      o.h = clamp01(0.5 + 0.3 * lumps + 0.22 * fine + 0.1 * broad);
    },
  },
  soil: {
    size: 192,
    strength: 1.0,
    paint(u, v, o) {
      const warp = fbm(u, v, 2, 3, 3, 1.7);
      const band = Math.sin(TAU * (v * 5 + 0.45 * warp));
      const clump = fbm(u, v, 9, 6, 3, 3.3);
      const grit = fbm(u, v, 28, 28, 2, 5.9);
      const l = clamp01(0.865 + 0.08 * clump + 0.055 * band + 0.03 * grit);
      o.r = l;
      o.g = clamp01(l * 0.965);
      o.b = clamp01(l * 0.93);
      o.h = clamp01(0.5 + 0.22 * clump + 0.22 * band + 0.14 * grit);
    },
  },
  rock: {
    size: 256,
    strength: 1.35,
    paint(u, v, o) {
      const broad = fbm(u, v, 2, 2, 4, 5.3);
      const warp = fbm(u, v, 2, 3, 2, 7.7);
      const strata = Math.sin(TAU * (v * 4 + 0.55 * warp + 0.1 * broad));
      const ridges = 1 - Math.abs(fbm(u, v, 8, 8, 3, 11.3));
      const cracks = smooth(0.6, 0.92, ridges);
      const grain = fbm(u, v, 30, 30, 2, 13.7);
      const l = clamp01(0.875 + 0.075 * broad + 0.055 * strata + 0.035 * grain - 0.085 * cracks);
      o.r = l;
      o.g = clamp01(l * 0.985);
      o.b = clamp01(l * 0.97);
      o.h = clamp01(0.5 + 0.2 * broad + 0.18 * strata + 0.16 * ridges - 0.16 * cracks + 0.08 * grain);
    },
  },
  bark: {
    size: 256,
    strength: 1.55,
    paint(u, v, o) {
      const ridges = Math.pow(1 - Math.abs(fbm(u, v, 5, 2, 4, 3.9)), 1.3);
      const fibres = fbm(u, v, 18, 5, 2, 8.1);
      const crevices = smooth(0.7, 0.95, 1 - Math.abs(fbm(u, v, 3, 9, 2, 12.3)));
      const knots = smooth(0.2, 0.42, fbm(u, v, 2, 2, 2, 14.9));
      const l = clamp01(0.7 + 0.27 * ridges + 0.05 * fibres - 0.085 * crevices - 0.06 * knots);
      o.r = l;
      o.g = clamp01(l * 0.955);
      o.b = clamp01(l * 0.89);
      o.h = clamp01(0.42 + 0.38 * ridges + 0.1 * fibres - 0.14 * crevices - 0.08 * knots);
    },
  },
  foliage: {
    size: 192,
    strength: 0.9,
    paint(u, v, o) {
      const clusters = fbm(u, v, 5, 5, 4, 3.3);
      const leaves = fbm(u, v, 12, 12, 3, 6.7);
      const ridged = 1 - Math.abs(fbm(u, v, 7, 7, 2, 9.9));
      const l = clamp01(0.865 + 0.115 * clusters + 0.075 * leaves + 0.045 * ridged);
      o.r = clamp01(l * (0.99 + 0.03 * clusters));
      o.g = clamp01(l * (1.01 + 0.025 * leaves));
      o.b = clamp01(l * (0.925 + 0.02 * clusters));
      o.h = clamp01(0.5 + 0.3 * clusters + 0.22 * leaves + 0.08 * ridged);
    },
  },
};

// ------------------------------------------------------------------ plumbing

let maxAnisotropy = 4;

/** Called once the renderer exists so textures can use anisotropic filtering. */
export function initTextureLibrary(anisotropy: number): void {
  maxAnisotropy = Math.max(1, Math.min(8, anisotropy));
}

interface TextureOptions {
  srgb?: boolean;
  repeat?: boolean;
  mipmaps?: boolean;
}

function makeTexture(
  data: Uint8Array,
  width: number,
  height: number,
  options: TextureOptions = {},
): THREE.DataTexture {
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  texture.flipY = false;
  const repeat = options.repeat ?? true;
  texture.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.magFilter = THREE.LinearFilter;
  if (options.mipmaps === false) {
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
  } else {
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
  }
  texture.colorSpace = options.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.anisotropy = repeat ? maxAnisotropy : 1;
  texture.needsUpdate = true;
  return texture;
}

function buildSurface(kind: SurfaceKind): SurfaceTextures {
  const recipe = RECIPES[kind];
  const size = recipe.size;
  const albedo = new Uint8Array(size * size * 4);
  const heights = new Float32Array(size * size);
  const out: PaintTarget = { r: 1, g: 1, b: 1, h: 0.5 };

  for (let y = 0; y < size; y += 1) {
    const v = (y + 0.5) / size;
    for (let x = 0; x < size; x += 1) {
      const u = (x + 0.5) / size;
      recipe.paint(u, v, out);
      const index = y * size + x;
      heights[index] = out.h;
      const offset = index * 4;
      albedo[offset] = Math.round(clamp01(out.r) * 255);
      albedo[offset + 1] = Math.round(clamp01(out.g) * 255);
      albedo[offset + 2] = Math.round(clamp01(out.b) * 255);
      albedo[offset + 3] = 255;
    }
  }

  // Tangent-space normals from the height field (wrapping neighbours).
  const normals = new Uint8Array(size * size * 4);
  const strength = recipe.strength * SLOPE;
  for (let y = 0; y < size; y += 1) {
    const rowUp = ((y - 1 + size) % size) * size;
    const rowDown = ((y + 1) % size) * size;
    const row = y * size;
    for (let x = 0; x < size; x += 1) {
      const xPrev = (x - 1 + size) % size;
      const xNext = (x + 1) % size;
      const nx = (heights[row + xPrev] - heights[row + xNext]) * strength;
      const ny = (heights[rowUp + x] - heights[rowDown + x]) * strength;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const offset = (row + x) * 4;
      normals[offset] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      normals[offset + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      normals[offset + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      normals[offset + 3] = 255;
    }
  }

  return {
    map: makeTexture(albedo, size, size, { srgb: true }),
    normalMap: makeTexture(normals, size, size),
  };
}

const surfaces = new Map<SurfaceKind, SurfaceTextures>();

export function getSurface(kind: SurfaceKind): SurfaceTextures {
  let surface = surfaces.get(kind);
  if (!surface) {
    surface = buildSurface(kind);
    surfaces.set(kind, surface);
  }
  return surface;
}

/**
 * Clones share the same GPU source; only UV transform differs. Returns the
 * original texture when no repeat is needed.
 */
export function repeatTexture(source: THREE.DataTexture, rx: number, ry: number): THREE.Texture {
  if (rx === 1 && ry === 1) return source;
  const clone = source.clone();
  clone.repeat.set(rx, ry);
  clone.wrapS = THREE.RepeatWrapping;
  clone.wrapT = THREE.RepeatWrapping;
  clone.needsUpdate = true;
  return clone;
}

// -------------------------------------------------------------------- sprites

let glowTexture: THREE.DataTexture | null = null;
let sparkTexture: THREE.DataTexture | null = null;
let cloudTexture: THREE.DataTexture | null = null;
let skyCloudTexture: THREE.DataTexture | null = null;

/** Soft round light used by halos, lanterns, the sun and the player flame. */
export function getGlowTexture(): THREE.DataTexture {
  if (glowTexture) return glowTexture;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = ((x + 0.5) / size) * 2 - 1;
      const dy = ((y + 0.5) / size) * 2 - 1;
      const soft = clamp01(1 - Math.hypot(dx, dy));
      const alpha = clamp01(Math.pow(soft, 2.3) * 0.85 + Math.pow(soft, 8) * 0.35);
      const offset = (y * size + x) * 4;
      data[offset] = 255;
      data[offset + 1] = 255;
      data[offset + 2] = 255;
      data[offset + 3] = Math.round(alpha * 255);
    }
  }
  glowTexture = makeTexture(data, size, size, { srgb: true, repeat: false, mipmaps: false });
  return glowTexture;
}

/** Four-point sparkle for stars, fireflies, collectibles and particles. */
export function getSparkTexture(): THREE.DataTexture {
  if (sparkTexture) return sparkTexture;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = ((x + 0.5) / size) * 2 - 1;
      const dy = ((y + 0.5) / size) * 2 - 1;
      const r = Math.hypot(dx, dy);
      const core = Math.pow(Math.max(0, 1 - r * 1.32), 3.4);
      const horizontal = Math.pow(Math.max(0, 1 - Math.abs(dy) * 17), 2.2) * Math.max(0, 1 - Math.abs(dx) * 0.95);
      const vertical = Math.pow(Math.max(0, 1 - Math.abs(dx) * 17), 2.2) * Math.max(0, 1 - Math.abs(dy) * 0.95);
      const a = (dx + dy) * 0.7071;
      const b = (dy - dx) * 0.7071;
      const diagonalA =
        Math.pow(Math.max(0, 1 - Math.abs(b) * 26), 2) * Math.max(0, 1 - Math.abs(a) * 1.05) * 0.55;
      const diagonalB =
        Math.pow(Math.max(0, 1 - Math.abs(a) * 26), 2) * Math.max(0, 1 - Math.abs(b) * 1.05) * 0.55;
      const alpha = clamp01(Math.max(core, horizontal * 0.95, vertical * 0.95, diagonalA, diagonalB));
      const offset = (y * size + x) * 4;
      data[offset] = 255;
      data[offset + 1] = 255;
      data[offset + 2] = 255;
      data[offset + 3] = Math.round(alpha * 255);
    }
  }
  sparkTexture = makeTexture(data, size, size, { srgb: true, repeat: false, mipmaps: false });
  return sparkTexture;
}

/** Puffy lit sprite with soft alpha, used by clouds and the cloud sea. */
export function getCloudTexture(): THREE.DataTexture {
  if (cloudTexture) return cloudTexture;
  const width = 192;
  const height = 96;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const v = (y + 0.5) / height;
    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const nx = (u - 0.5) * 2.7;
      const ny = (v - 0.5) * 3.2;
      const broad = fbm2(nx + 3.1, ny + 7.7, 4);
      const puffs = fbm2(nx * 2.15 - 1.3, ny * 2.7 + 2.2, 3);
      const vFall = clamp01(1 - Math.pow(Math.abs((v - 0.5) / 0.42), 2.3));
      const uFall = clamp01(1 - Math.pow(Math.abs((u - 0.5) / 0.5), 2.8));
      const density = 0.42 + broad * 0.72 + puffs * 0.34 + vFall * uFall * 0.34;
      const alpha = smooth(0.24, 0.74, density) * smooth(0, 0.3, vFall) * smooth(0, 0.32, uFall);
      const shade = 0.8 + 0.2 * smooth(0.2, 0.95, v) + 0.05 * puffs;
      const offset = (y * width + x) * 4;
      const value = Math.round(clamp01(shade) * 255);
      data[offset] = value;
      data[offset + 1] = value;
      data[offset + 2] = value;
      data[offset + 3] = Math.round(clamp01(alpha) * 255);
    }
  }
  cloudTexture = makeTexture(data, width, height, { srgb: true, repeat: false });
  return cloudTexture;
}

/**
 * Equirectangular cloud density map sampled by the sky dome shader.
 * Row v=0 is the horizon, v=1 the zenith; the density band lives between.
 */
export function getSkyCloudTexture(): THREE.DataTexture {
  if (skyCloudTexture) return skyCloudTexture;
  const width = 512;
  const height = 128;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const elevation = (y + 0.5) / height;
    const band = smooth(0.015, 0.11, elevation) * (1 - smooth(0.42, 0.74, elevation));
    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const big = fbm(u, elevation, 3, 2, 4, 5.1);
      const detail = fbm(u, elevation, 9, 5, 3, 9.3);
      const density = smooth(0.1, 0.44, big + detail * 0.32) * band;
      const offset = (y * width + x) * 4;
      const value = Math.round(clamp01(density) * 255);
      data[offset] = value;
      data[offset + 1] = value;
      data[offset + 2] = value;
      data[offset + 3] = 255;
    }
  }
  const texture = makeTexture(data, width, height, { repeat: true });
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = Math.min(maxAnisotropy, 4);
  skyCloudTexture = texture;
  return skyCloudTexture;
}
