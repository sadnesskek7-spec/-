import type { Island } from "./worldgen";

export interface CoursePlatform {
  island: Island;
  home: { x: number; y: number; z: number };
  dx: number;
  dy: number;
  dz: number;
  armedAt: number | null;
  warning: number;
  solid: boolean;
  justBroke: boolean;
}

const REBUILD_TIME = 1.9;

type Position = Pick<Island, "x" | "y" | "z">;

export function isOnIsland(island: Island, x: number, z: number, pad = 0): boolean {
  const dx = (x - island.x) / ((island.width ?? island.r) + pad);
  const dz = (z - island.z) / (island.r + pad);
  return dx * dx + dz * dz <= 1;
}

export function radiusToward(island: Island, dx: number, dz: number): number {
  const distance = Math.hypot(dx, dz);
  const normalized = Math.hypot(dx / (island.width ?? island.r), dz / island.r);
  return normalized ? distance / normalized : island.r;
}

export function springPoint(island: Island): Position {
  const [dx, dz] = island.springOffset ?? [0.44 * (island.width ?? island.r), 0];
  return { x: island.x + dx, y: island.y, z: island.z + dz };
}

export function createCoursePlatforms(islands: Island[]): Map<number, CoursePlatform> {
  const platforms = new Map<number, CoursePlatform>();
  for (const island of islands) {
    if (!island.motion && !island.crumble) continue;
    platforms.set(island.index, {
      island, home: { x: island.x, y: island.y, z: island.z },
      dx: 0, dy: 0, dz: 0, armedAt: null, warning: 0, solid: true, justBroke: false,
    });
  }
  return platforms;
}

export function armPlate(platform: CoursePlatform | undefined, time: number): boolean {
  if (!platform?.island.crumble || !platform.solid || platform.armedAt !== null) return false;
  platform.armedAt = time;
  return true;
}

export function stepCoursePlatform(platform: CoursePlatform, time: number): void {
  const { island, home } = platform;
  if (island.motion) {
    const { x, y, z, period, phase = 0 } = island.motion;
    const beat = Math.cos((time / period + phase) * Math.PI * 2);
    const nx = home.x + x * beat;
    const ny = home.y + y * beat;
    const nz = home.z + z * beat;
    platform.dx = nx - island.x;
    platform.dy = ny - island.y;
    platform.dz = nz - island.z;
    island.x = nx;
    island.y = ny;
    island.z = nz;
  }

  platform.justBroke = false;
  if (!island.crumble || platform.armedAt === null) return;
  const age = time - platform.armedAt;
  platform.justBroke = platform.solid && age >= island.crumble;
  platform.solid = age < island.crumble;
  platform.warning = Math.max(0, Math.min(1, age / island.crumble));
  if (age >= island.crumble + REBUILD_TIME) {
    platform.armedAt = null;
    platform.warning = 0;
    platform.solid = true;
  }
}

export function nearestDock(island: Island, toward: Position): Position {
  const travel = island.motion;
  if (!travel) return island;
  const sign = travel.x * (toward.x - island.x) + travel.z * (toward.z - island.z) > 0 ? 1 : -1;
  return { x: island.x + travel.x * sign, y: island.y + travel.y * sign, z: island.z + travel.z * sign };
}

export function edgeEndpoints(from: Island, to: Island, margin: number): [Position, Position] {
  const a = nearestDock(from, to);
  const b = nearestDock(to, from);
  const range = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const ux = (b.x - a.x) / range;
  const uz = (b.z - a.z) / range;
  const launch = Math.min(range * 0.48, radiusToward(from, ux, uz) - margin);
  const landing = Math.min(range * 0.48, radiusToward(to, ux, uz) - margin);
  return [
    { x: a.x + ux * launch, y: a.y, z: a.z + uz * launch },
    { x: b.x - ux * landing, y: b.y, z: b.z - uz * landing },
  ];
}