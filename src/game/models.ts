/**
 * Procedural model geometry for the Lumi renderer, rebuilt from scratch.
 *
 * Every model here is a deterministic function of a seed, so a world regenerates
 * identically on each run while still looking hand-sculpted. Conventions follow
 * the threejs-geometry skill:
 *
 *   - lathe profiles for anything round with a silhouette (island caps, rims,
 *     trunks, plinths) — ordered bottom-to-top so the winding yields outward
 *     normals;
 *   - noise displacement along the radial direction only, which is a pure
 *     function of the vertex position, so duplicated vertices on non-indexed
 *     geometry never crack apart;
 *   - `mergeGeometries` from three/addons to fold spikes, eyes and crystal
 *     facets into single geometries (one draw call per part);
 *   - unit geometry matches the instance scales already baked into the world
 *     builder, so swapping a primitive for a sculpted model never changes the
 *     layout of a single island.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createNoise4D } from "simplex-noise";

const TAU = Math.PI * 2;

function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const noise4D = createNoise4D(prng(0x2f7a31));

/**
 * Radial noise displacement. The offset is derived from `normalize(position)`
 * alone, so shared and duplicated vertices move identically and the surface
 * stays watertight. Returns the geometry for chaining.
 */
function displaceRadial(
  geometry: THREE.BufferGeometry,
  amp: number,
  freq: number,
  seed: number,
): THREE.BufferGeometry {
  const position = geometry.attributes.position;
  const vertex = new THREE.Vector3();
  const direction = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 1) {
    vertex.fromBufferAttribute(position, i);
    const length = vertex.length() || 1;
    direction.copy(vertex).divideScalar(length);
    const n = noise4D(
      direction.x * freq + seed,
      direction.y * freq - seed * 0.37,
      direction.z * freq + seed * 0.61,
      seed,
    );
    vertex.addScaledVector(direction, n * amp);
    position.setXYZ(i, vertex.x, vertex.y, vertex.z);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

function lathe(profile: [number, number][], segments: number): THREE.BufferGeometry {
  return new THREE.LatheGeometry(
    profile.map(([x, y]) => new THREE.Vector2(x, y)),
    segments,
  );
}

// ------------------------------------------------------------------ islands

/**
 * Grass/sand/moss cap: a unit cylinder rebuilt as a lathe with a soft domed
 * shoulder, so island edges catch a highlight instead of reading as a hard rim.
 * Bottom-to-top profile keeps the winding outward.
 */
export function islandCapGeometry(segments: number): THREE.BufferGeometry {
  return lathe(
    [
      [0, -0.5],
      [0.97, -0.5],
      [0.995, -0.06],
      [1.0, 0.3],
      [0.985, 0.42],
      [0.93, 0.48],
      [0.84, 0.5],
      [0, 0.5],
    ],
    segments,
  );
}

/**
 * Soil rim under the cap: slightly wider than the cap at the top so a lip of
 * earth shows around the grass, and wide enough at the bottom to fully occlude
 * the rock layer's open edge from below.
 */
export function islandRimGeometry(segments: number): THREE.BufferGeometry {
  return lathe(
    [
      [0, -0.5],
      [0.94, -0.5],
      [0.96, -0.35],
      [1.0, -0.05],
      [1.02, 0.28],
      [1.0, 0.42],
      [0.95, 0.49],
      [0.88, 0.5],
      [0, 0.5],
    ],
    segments,
  );
}

/**
 * Floating-island rock: rings tapered from 0.92 to 0.30, warped by angular
 * noise that gets craggier toward the tip, closed by a hanging point. The
 * flat-shaded material facets every triangle into chiselled stone.
 */
export function rockUndersideGeometry(radial = 10): THREE.BufferGeometry {
  const rings = 6;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let j = 0; j < rings; j += 1) {
    const t = j / (rings - 1);
    const baseR = 0.92 * (1 - t) ** 0.8 + 0.3 * t ** 1.2;
    const baseY = 0.5 - t;
    for (let i = 0; i <= radial; i += 1) {
      const a = (i / radial) * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const lump = noise4D(ca * 2.1, sa * 2.1, t * 2.6 + 5.17, 5.17);
      const crag = 0.16 * lump * (0.4 + 0.6 * t);
      const yJitter = 0.05 * noise4D(ca * 1.4, sa * 1.4, t * 3.1 + 9.4, 9.4) * t;
      positions.push(ca * baseR * (1 + crag), baseY + yJitter, sa * baseR * (1 + crag));
      uvs.push(i / radial, t);
    }
  }

  const stride = radial + 1;
  for (let j = 0; j < rings - 1; j += 1) {
    for (let i = 0; i < radial; i += 1) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const tip = positions.length / 3;
  positions.push(0, -0.63, 0);
  uvs.push(0.5, 1);
  const last = (rings - 1) * stride;
  for (let i = 0; i < radial; i += 1) {
    indices.push(tip, last + i, last + i + 1);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Grass overhang drip — the soft cone that fakes a rolling grass edge. */
export function grassDripGeometry(): THREE.BufferGeometry {
  return new THREE.ConeGeometry(1, 1, 5, 1);
}

/** Hanging rock tooth under an island, warped so no two silhouettes repeat. */
export function stalactiteGeometry(): THREE.BufferGeometry {
  return displaceRadial(new THREE.ConeGeometry(1, 1, 6, 1), 0.22, 2.4, 4.4);
}

// ---------------------------------------------------------------- greenery

/**
 * Tree trunk: lathe profile with a root flare that tapers into a slight lean,
 * replacing the plain cylinder. Unit height 1, unit radius ≈ 0.16, matching
 * the instance scales in the world builder.
 */
export function trunkGeometry(): THREE.BufferGeometry {
  return lathe(
    [
      [0, -0.5],
      [0.165, -0.5],
      [0.15, -0.42],
      [0.128, -0.18],
      [0.118, 0.1],
      [0.108, 0.5],
      [0, 0.5],
    ],
    7,
  );
}

/**
 * Foliage crown: a subdivided icosahedron pushed around by smooth noise so the
 * silhouette is lobed rather than polyhedral. Flat-shaded for the toy-block
 * look the material already expects.
 */
export function foliageBlobGeometry(): THREE.BufferGeometry {
  return displaceRadial(new THREE.IcosahedronGeometry(1, 1), 0.17, 1.6, 2.9);
}

/**
 * Grass tuft: six tapered blades fanning out from a shared root, bent outward
 * with per-blade height jitter. Geometry spans y ∈ [-0.25, 0.25] so existing
 * instance placements stay put; the wind shader reads `position.y`, which
 * still runs root (0) to tip (1) after the shift.
 */
export function grassTuftGeometry(): THREE.BufferGeometry {
  const blades = 6;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let b = 0; b < blades; b += 1) {
    const jitter = Math.sin(b * 7.13 + 1.7);
    const height = 0.5 * (0.78 + 0.22 * (0.5 + 0.5 * jitter));
    const lean = height * (0.42 + 0.2 * (0.5 - 0.5 * jitter));
    const baseHalf = 0.05;
    const midHalf = 0.016;
    const yMid = -0.25 + height * 0.6;
    const yTip = -0.25 + height;

    const start = positions.length / 3;
    const verts: [number, number, number, number, number][] = [
      [-baseHalf, -0.25, 0, 0, 0],
      [baseHalf, -0.25, 0, 1, 0],
      [-midHalf, yMid, lean * 0.5, 0, 0.6],
      [midHalf, yMid, lean * 0.5, 1, 0.6],
      [0, yTip, lean, 0.5, 1],
    ];
    for (const [x, y, z, u, v] of verts) {
      const yaw = (b / blades) * TAU + Math.sin(b * 12.9898) * 0.42;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      positions.push(cos * x + sin * z, y, -sin * x + cos * z);
      uvs.push(u, v);
    }
    indices.push(
      start, start + 1, start + 3,
      start, start + 3, start + 2,
      start + 2, start + 3, start + 4,
    );
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Decorative boulder: a dodecahedron roughened into an irregular rock. */
export function decoRockGeometry(): THREE.BufferGeometry {
  return displaceRadial(new THREE.DodecahedronGeometry(0.35, 0), 0.085, 1.5, 7.3);
}

// ---------------------------------------------------------------- collectibles

/**
 * Crystal: a hexagonal shaft that swells in the middle and closes into points,
 * rebuilt from merged primitives so the facets read as cut gemstone. Keeps the
 * 0.28 radius / 1.15 height envelope of the cone it replaces.
 */
export function crystalGeometry(): THREE.BufferGeometry {
  const lower = new THREE.CylinderGeometry(0.28, 0.165, 0.44, 6, 1);
  lower.translate(0, -0.12, 0);
  const upper = new THREE.CylinderGeometry(0.19, 0.28, 0.2, 6, 1);
  upper.translate(0, 0.2, 0);
  const tipTop = new THREE.ConeGeometry(0.19, 0.275, 6, 1);
  tipTop.translate(0, 0.4375, 0);
  const tipBottom = new THREE.ConeGeometry(0.165, 0.235, 6, 1);
  tipBottom.rotateX(Math.PI);
  tipBottom.translate(0, -0.4575, 0);
  const merged = mergeGeometries([lower, upper, tipTop, tipBottom]);
  if (!merged) throw new Error("[Lumi] crystal merge failed");
  lower.dispose();
  upper.dispose();
  tipTop.dispose();
  tipBottom.dispose();
  return merged;
}

// ---------------------------------------------------------------- structure

/**
 * Bounce-pad base: the flat cylinder rebuilt as a lathe with a rolled lip, so
 * the pad reads as a cushion pressed into the island rather than a disc.
 * Envelope: radius 0.9 → 0.78, height 0.17.
 */
export function springPadGeometry(): THREE.BufferGeometry {
  return lathe(
    [
      [0, -0.085],
      [0.9, -0.085],
      [0.895, -0.03],
      [0.87, 0.035],
      [0.81, 0.072],
      [0.74, 0.085],
      [0, 0.085],
    ],
    12,
  );
}

/**
 * Beacon plinth: a stepped, chamfered stone base (radius 1.35 → 1.0, height
 * 0.32) so the goal marker feels carved instead of extruded.
 */
export function beaconPlinthGeometry(): THREE.BufferGeometry {
  return lathe(
    [
      [0, -0.16],
      [1.35, -0.16],
      [1.33, -0.08],
      [1.27, 0.0],
      [1.16, 0.09],
      [1.02, 0.15],
      [1.0, 0.16],
      [0, 0.16],
    ],
    12,
  );
}

// ------------------------------------------------------------------- enemies

/**
 * Shadow-creature body: a sphere whose back half is displaced into lumps while
 * the face stays smooth, so the eyes never sink into the surface. Three spikes
 * merged into the same geometry keep the silhouette menacing for one draw call.
 */
export function enemyBodyGeometry(): THREE.BufferGeometry {
  const body = new THREE.SphereGeometry(0.46, 14, 10);
  const position = body.attributes.position;
  const vertex = new THREE.Vector3();
  const direction = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 1) {
    vertex.fromBufferAttribute(position, i);
    const length = vertex.length() || 1;
    direction.copy(vertex).divideScalar(length);
    // Lumps live on the back (local +z); the face (−z) stays round.
    const back = THREE.MathUtils.smoothstep(direction.z, -0.1, 0.35);
    if (back > 0.001) {
      const n = noise4D(direction.x * 3.1 + 11.3, direction.y * 3.1, direction.z * 3.1, 11.3);
      vertex.addScaledVector(direction, n * 0.09 * back);
      position.setXYZ(i, vertex.x, vertex.y, vertex.z);
    }
  }
  position.needsUpdate = true;
  body.computeVertexNormals();

  const spikes: THREE.BufferGeometry[] = [body];
  const spikeDirs: [number, number, number][] = [
    [0, 0.85, 0.5],
    [-0.55, 0.55, 0.62],
    [0.55, 0.5, 0.66],
  ];
  const up = new THREE.Vector3(0, 1, 0);
  for (const [x, y, z] of spikeDirs) {
    const dir = new THREE.Vector3(x, y, z).normalize();
    const spike = new THREE.ConeGeometry(0.07, 0.24, 5, 1);
    spike.translate(0, 0.12, 0);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(up, dir);
    spike.applyQuaternion(quaternion);
    spike.translate(dir.x * 0.4, dir.y * 0.4, dir.z * 0.4);
    spikes.push(spike);
  }

  const merged = mergeGeometries(spikes);
  if (!merged) throw new Error("[Lumi] enemy body merge failed");
  for (let i = 1; i < spikes.length; i += 1) spikes[i]?.dispose();
  return merged;
}

/** Both eyes baked into one geometry at their final offsets. */
export function enemyEyeGeometry(): THREE.BufferGeometry {
  const eyes: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const eye = new THREE.SphereGeometry(0.075, 8, 6);
    eye.scale(1, 1.25, 0.55);
    eye.translate(side * 0.155, 0.07, -0.415);
    eyes.push(eye);
  }
  const merged = mergeGeometries(eyes);
  if (!merged) throw new Error("[Lumi] enemy eye merge failed");
  eyes.forEach((eye) => eye.dispose());
  return merged;
}

/** Both pupils baked into one geometry at their final offsets. */
export function enemyPupilGeometry(): THREE.BufferGeometry {
  const pupils: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const pupil = new THREE.SphereGeometry(0.035, 6, 4);
    pupil.translate(side * 0.155, 0.07, -0.45);
    pupils.push(pupil);
  }
  const merged = mergeGeometries(pupils);
  if (!merged) throw new Error("[Lumi] enemy pupil merge failed");
  pupils.forEach((pupil) => pupil.dispose());
  return merged;
}
