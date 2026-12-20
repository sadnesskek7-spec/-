/**
 * Deterministic floating-island world generator.
 *
 * The generator is prefix-stable for endless runs: generating 30 or 54 islands
 * from the same seed produces exactly the same first 30 islands, sparks and
 * enemies. That lets the daily challenge grow the world while keeping every
 * player's route identical for the whole day.
 */

export interface Island {
  index: number;
  x: number;
  y: number;
  z: number;
  r: number;
  depth: number;
  final: boolean;
  spring: boolean;
  width?: number;
  springOffset?: [x: number, z: number];
  motion?: PlatformMotion;
  crumble?: number;
  recovery?: boolean;
  landmark?: Landmark;
}

export interface PlatformMotion {
  x: number;
  y: number;
  z: number;
  period: number;
  phase?: number;
}

export type Landmark = "grove" | "mushrooms" | "wood-arch" | "dunes-gate" | "prism" |
  "orrery" | "star-arch" | "sun-shrine" | "prism-shrine" | "lighthouse";

export type CourseHint = "jump" | "double" | "fork" | "spring" | "ferry" | "crumble" | "relay";

export interface CourseSection {
  island: number;
  title: string;
  progress: number;
}

export interface CourseEdge {
  from: number;
  to: number;
  side: boolean;
  move: "jump" | "double" | "spring" | "ride";
}

export interface CourseData {
  sections: CourseSection[];
  edges: CourseEdge[];
  hints: Partial<Record<number, CourseHint>>;
  relic: { island: number; x: number; y: number; z: number };
}

export interface SparkData {
  id: number;
  /** An alternate trail can offer the same collectible at a second location. */
  slot?: number;
  island: number;
  x: number;
  y: number;
  z: number;
  taken: boolean;
  phase: number;
}

export interface EnemyData {
  id: number;
  island: number;
  cx: number;
  cz: number;
  radius: number;
  phase: number;
  speed: number;
  alive: boolean;
}

export interface WorldData {
  islands: Island[];
  sparks: SparkData[];
  enemies: EnemyData[];
  totalSparks: number;
  minIslandY: number;
  pathLength: number;
  course?: CourseData;
}

export interface WorldGenOptions {
  seed: number;
  count: number;
  difficulty: number;
  /** No finish island, unlimited growth. */
  endless: boolean;
  withEnemies: boolean;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(a: number, b: number): number {
  let h = (a ^ Math.imul(b + 0x9e3779b9, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Positive modulo. */
export function wrap(value: number, size: number): number {
  const m = value % size;
  return m < 0 ? m + size : m;
}

export function pick<T>(items: T[], rng: () => number): T {
  const index = Math.min(items.length - 1, Math.max(0, Math.floor(rng() * items.length)));
  return items[index] as T;
}

const TAU = Math.PI * 2;

export function generateWorldData(options: WorldGenOptions): WorldData {
  const { seed, count, difficulty, endless, withEnemies } = options;
  const safeSeed = seed >>> 0 || 1;
  const rng = mulberry32(safeSeed);
  const phaseA = rng() * TAU;
  const phaseB = rng() * TAU;
  const phaseC = rng() * TAU;
  const base = clamp(difficulty, 0.12, 0.85);
  const total = Math.max(3, Math.floor(count));

  const islands: Island[] = [];
  const sparks: SparkData[] = [];
  const enemies: EnemyData[] = [];
  let sparkId = 0;
  let enemyId = 0;

  const addSpark = (island: number, x: number, y: number, z: number) => {
    sparks.push({ id: sparkId++, island, x, y, z, taken: false, phase: rng() * TAU });
  };

  const addGroundSparks = (isl: Island, amount: number, keepClearOfBeacon: boolean) => {
    for (let k = 0; k < amount; k += 1) {
      const angle = rng() * TAU;
      const radius = isl.r * (0.28 + rng() * 0.26);
      let x = isl.x + Math.cos(angle) * radius;
      let z = isl.z + Math.sin(angle) * radius;
      if (keepClearOfBeacon) {
        const dx = x - isl.x;
        const dz = z - isl.z;
        if (dx * dx + dz * dz < 1.6 * 1.6) {
          z = isl.z + Math.sin(angle) * Math.max(radius, 1.9);
        }
      }
      x = Math.max(isl.x - isl.r * 0.6, Math.min(isl.x + isl.r * 0.6, x));
      z = Math.max(isl.z - isl.r * 0.6, Math.min(isl.z + isl.r * 0.6, z));
      addSpark(isl.index, x, isl.y + 0.92, z);
    }
  };

  // ------------------------------------------------------------- first island
  const first: Island = {
    index: 0,
    x: 0,
    y: 1.0,
    z: 0,
    r: 3.5,
    depth: 2.4,
    final: false,
    spring: false,
  };
  islands.push(first);
  addGroundSparks(first, 2, false);

  let prev: Island = first;

  for (let i = 1; i < total; i += 1) {
    const isFinal = !endless && i === total - 1;
    const wave = endless ? Math.min(0.45, Math.max(0, (i - 9) / 80)) : 0;
    const d = clamp(base + wave + (isFinal ? -0.22 : 0), 0.12, 0.95);

    const r = isFinal ? 4.15 : clamp(lerp(3.15, 2.4, d) + (rng() - 0.5) * 0.5, 2.15, 3.7);

    const meander = endless
      ? Math.sin(i * 0.21 + phaseC) * 2.3 + Math.sin(i * 0.43 + phaseB) * 0.85
      : 0;
    const desiredX =
      Math.sin(i * 0.52 + phaseA) * 3.0 +
      Math.sin(i * 1.29 + phaseB) * 1.05 +
      meander +
      (rng() - 0.5) * lerp(1.25, 1.8, d);
    const dx = clamp(desiredX - prev.x, -2.2, 2.2);
    const x = prev.x + dx;

    const dyRaw = 0.12 + (rng() - 0.4) * lerp(0.62, 1.0, d);
    const dy = clamp(dyRaw, -0.38, 0.68);
    const y = Math.max(0.45, prev.y + dy);
    const climb = Math.max(0, y - prev.y);

    const gap = Math.max(
      0.95,
      lerp(2.05, 1.25, d) + rng() * 0.22 - climb * 0.28,
    );
    const centerDist = prev.r + r + gap;
    const dz = Math.sqrt(Math.max(1.2, centerDist * centerDist - dx * dx));
    const z = prev.z - dz;

    const depth = (2.0 + rng() * 1.7) * (isFinal ? 1.25 : 1) * (0.85 + (r / 3.1) * 0.3);
    // Unconditional roll keeps the sequence prefix-stable for endless runs.
    const springRoll = rng();
    const spring = !isFinal && i >= 3 && springRoll < 0.17;
    const isl: Island = { index: i, x, y, z, r, depth, final: isFinal, spring };
    islands.push(isl);

    // Ground collectibles on the island.
    if (isFinal) {
      addSpark(i, x - r * 0.42, y + 0.92, z + 0.35);
      addSpark(i, x + r * 0.42, y + 0.92, z + 0.35);
    } else {
      const amount = 1 + (rng() < 0.55 ? 1 : 0) + (rng() < 0.24 ? 1 : 0);
      addGroundSparks(isl, amount, false);
    }

    // Two glimmering sparks trace the jump arc between the two islands.
    for (let k = 0; k < 2; k += 1) {
      const t = (k === 0 ? 0.34 : 0.67) + (rng() - 0.5) * 0.08;
      const lateral = (rng() - 0.5) * 0.6;
      addSpark(
        i,
        lerp(prev.x, x, t) + lateral,
        Math.max(prev.y, y) + 1.5 + Math.sin(t * Math.PI) * 0.42,
        lerp(prev.z, z, t) + lateral * 0.3,
      );
    }

    // A shadow creature (never on the first islands and never by the beacon).
    if (withEnemies && !isFinal && i >= 3) {
      const chance = clamp(lerp(0.12, 0.5, d) + wave * 0.5, 0, 0.78);
      if (rng() < chance) {
        const angle = rng() * TAU;
        const offset = r * (0.18 + rng() * 0.12);
        enemies.push({
          id: enemyId++,
          island: i,
          cx: x + Math.cos(angle) * offset,
          cz: z + Math.sin(angle) * offset,
          radius: r * (0.2 + rng() * 0.13),
          phase: rng() * TAU,
          speed: (0.72 + rng() * 0.55) * (0.85 + d * 0.45),
          alive: true,
        });
      }
    }

    prev = isl;
  }

  let minIslandY = Infinity;
  for (const isl of islands) minIslandY = Math.min(minIslandY, isl.y);

  return {
    islands,
    sparks,
    enemies,
    totalSparks: sparks.length,
    minIslandY: Number.isFinite(minIslandY) ? minIslandY : 0.45,
    pathLength: Math.max(1, -prev.z),
  };
}
