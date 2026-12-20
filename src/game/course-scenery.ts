import * as THREE from "three";
import type { Theme } from "./content";
import { edgeEndpoints, springPoint, type CoursePlatform } from "./course-play";
import { lerp, type CourseData, type Island, type WorldData } from "./worldgen";
import { getSurface, repeatTexture } from "./textures";

interface PlatformView {
  group: THREE.Group;
  deck: THREE.Group;
  trim: THREE.MeshBasicMaterial;
  ghost?: THREE.Mesh;
  homeColor: THREE.Color;
}

interface LanternView {
  core: THREE.Mesh;
  ring: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
}

export interface CourseScenery {
  group: THREE.Group;
  update(time: number, checkpoint: number, hasRelic: boolean): void;
}

const GOLD = "#ffce80";
const VIOLET = "#e2a0ff";
const MINT = "#7cf3de";
const WARN = new THREE.Color("#ffad67").multiplyScalar(1.6);
const TAU = Math.PI * 2;

function matte(color: string): THREE.MeshStandardMaterial {
  const detail = getSurface("rock");
  return new THREE.MeshStandardMaterial({
    color,
    map: repeatTexture(detail.map, 2, 2),
    normalMap: repeatTexture(detail.normalMap, 2, 2),
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.78,
    flatShading: true,
  });
}

function light(color: string, power = 1): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({ color });
  mat.color.multiplyScalar(power);
  return mat;
}

function mesh(group: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material,
  x: number, y: number, z: number, sx = 1, sy = 1, sz = 1): THREE.Mesh {
  const view = new THREE.Mesh(geo, mat);
  view.position.set(x, y, z);
  view.scale.set(sx, sy, sz);
  group.add(view);
  return view;
}

function glow(group: THREE.Group, texture: THREE.Texture, color: string, size: number, y: number): THREE.Sprite {
  const mat = new THREE.SpriteMaterial({ map: texture, color, opacity: 0.48, transparent: true,
    depthWrite: false, blending: THREE.AdditiveBlending });
  const halo = new THREE.Sprite(mat);
  halo.position.y = y;
  halo.scale.setScalar(size);
  group.add(halo);
  return halo;
}

export function buildCourseScenery(world: WorldData, theme: Theme, texture: THREE.Texture,
  platforms: Map<number, CoursePlatform>): CourseScenery | null {
  const course = world.course;
  if (!course) return null;
  const group = new THREE.Group();
  group.name = "handcrafted-course";

  const dockGeo = new THREE.CylinderGeometry(1, 0.9, 1, 20);
  const taperedGeo = new THREE.CylinderGeometry(0.76, 1, 1, 10);
  const orb = new THREE.IcosahedronGeometry(1, 1);
  const diamond = new THREE.OctahedronGeometry(1);
  const rim = new THREE.RingGeometry(0.89, 1, 36).rotateX(-Math.PI / 2);
  const hoop = new THREE.TorusGeometry(1, 0.045, 6, 38);
  const bands = new THREE.TorusGeometry(1, 0.085, 8, 28, Math.PI);
  const stone = matte(theme.key === "night" ? "#40497d" : theme.key === "dunes" ? "#cc8a65" : "#6a586a");
  const shadowStone = matte(theme.key === "night" ? "#24284e" : theme.key === "dunes" ? "#8d495f" : "#594257");
  const inlay = light(theme.beaconBase, 1.1);
  const arbor: THREE.Mesh[] = [];

  for (const island of world.islands) {
    const w = island.width ?? island.r;
    if (island.recovery) {
      const color = theme.key === "forest" ? "#87d9b4" : theme.key === "dunes" ? "#e2b48c" : "#8eafde";
      const cushion = matte(color);
      const bed = mesh(group, dockGeo, cushion, island.x, island.y - 0.23, island.z, w, 0.46, island.r);
      bed.receiveShadow = true;
      for (let i = 0; i < 9; i += 1) {
        const angle = i * TAU / 9;
        mesh(group, orb, cushion, island.x + Math.cos(angle) * w * 0.84,
          island.y - 0.32, island.z + Math.sin(angle) * island.r * 0.87, 1.05, 0.52, 1.18);
      }
      continue;
    }

    if (!island.landmark) continue;
    const site = new THREE.Group();
    site.position.set(island.x, island.y, island.z);
    group.add(site);
    switch (island.landmark) {
      case "grove":
      case "mushrooms": {
        const palette = [matte("#f68065"), matte("#ffcd81"), matte("#a170b9")];
        const spotMat = matte("#ffe7ba");
        const stem = matte("#bf8b85");
        const big = island.index === 0 || w > 4.5;
        for (let i = 0; i < 5; i += 1) {
          const side = i % 2 === 0 ? -1 : 1;
          const x = side * w * (0.51 + (i % 3) * 0.155);
          const z = -island.r * 0.4 + i * island.r * 0.18;
          const h = (big ? 2.0 : 0.9) + (i % 3) * (big ? 0.82 : 0.4);
          const cap = h * 0.46;
          mesh(site, taperedGeo, stem, x, h / 2, z, 0.2 + h * 0.063, h, 0.21 + h * 0.045).rotation.z = side * 0.08;
          const crown = mesh(site, orb, palette[i % palette.length], x - side * h * 0.05, h, z, cap, cap * 0.46, cap * 0.93);
          crown.castShadow = true;
          mesh(site, orb, spotMat, x - side * h * 0.05, h - cap * 0.17, z, cap * 0.8, cap * 0.14, cap * 0.74);
          for (let j = 0; j < 5; j += 1) {
            const angle = j * 2.4 + i * 1.6;
            const r = (0.3 + j * 0.1) * cap;
            mesh(site, orb, spotMat, crown.position.x + Math.cos(angle) * r,
              h + cap * (0.43 - j * 0.03), z + Math.sin(angle) * r, cap * 0.085, cap * 0.04, cap * 0.085);
          }
        }
        break;
      }
      case "wood-arch":
      case "star-arch": {
        const star = island.landmark === "star-arch";
        const size = Math.min(w * 0.62, 2.8);
        const z = -island.r * 0.43;
        for (const side of [-1, 1]) {
          mesh(site, taperedGeo, shadowStone, side * size, 0.75, z, 0.52, 1.5, 0.54).castShadow = true;
          mesh(site, dockGeo, inlay, side * size, 0.48, z, 0.5, 0.095, 0.5);
        }
        mesh(site, bands, stone, 0, 1.25, z, size, size * 0.86, size * 1.65).castShadow = true;
        mesh(site, bands, inlay, 0, 1.25, z + 0.18, size * 0.96, size * 0.83, 0.38);
        mesh(site, diamond, light(star ? MINT : GOLD, 1.35), 0, 1.62 + size * 0.85, z, 0.24, 0.54, 0.24);
        break;
      }
      case "dunes-gate":
      case "prism":
      case "prism-shrine": {
        const gate = island.landmark === "dunes-gate";
        const final = island.final;
        const colors = [matte("#eea5da"), matte("#86ddf1"), matte("#c29beb")];
        for (const side of [-1, 1]) {
          const bx = side * w * (gate ? 0.59 : 0.66);
          const bz = -island.r * (final ? 0.44 : 0.32);
          const h = gate || final ? 3.35 : 1.8;
          mesh(site, taperedGeo, stone, bx, h * 0.42, bz, 0.61, h * 0.84, 0.61).castShadow = true;
          mesh(site, dockGeo, inlay, bx, h * 0.7, bz, 0.47, 0.09, 0.47);
          for (let j = 0; j < 3; j += 1) {
            const peak = mesh(site, diamond, colors[j], bx + (j - 1) * 0.41, h * (0.8 - j * 0.2), bz + j * 0.45,
              0.42, h * (0.4 - j * 0.07), 0.44);
            peak.rotation.z = (j - 1) * 0.29;
            peak.castShadow = true;
          }
        }
        if (gate) {
          const ring = mesh(site, hoop, inlay, 0, 3.2, -island.r * 0.32, w * 0.59, 1.0, 1);
          ring.rotation.x = 0.1;
        }
        break;
      }
      case "orrery": {
        const x = w * (island.index % 2 === 0 ? -0.64 : 0.64);
        const z = -island.r * 0.38;
        mesh(site, taperedGeo, stone, x, 0.55, z, 0.84, 1.1, 0.84).castShadow = true;
        mesh(site, dockGeo, inlay, x, 1.08, z, 0.62, 0.13, 0.62);
        const orbit = mesh(site, hoop, inlay, x, 2.38, z, 1.46, 1.46, 1.46);
        orbit.rotation.z = 0.56;
        arbor.push(orbit);
        const orbit2 = mesh(site, hoop, light("#b2b9ff", 1.2), x, 2.38, z, 1.19, 1.19, 1.19);
        orbit2.rotation.x = 0.95;
        arbor.push(orbit2);
        mesh(site, orb, light("#8de7ff", 1.45), x, 2.38, z, 0.36, 0.36, 0.36);
        break;
      }
      case "sun-shrine": {
        const z = -island.r * 0.49;
        mesh(site, bands, stone, 0, 2.05, z, 3.65, 3.65, 3.4).castShadow = true;
        mesh(site, bands, inlay, 0, 2.05, z + 0.29, 3.46, 3.46, 0.65);
        for (const x of [-3.5, 3.5]) {
          mesh(site, taperedGeo, stone, x, 1.05, z, 0.88, 2.1, 0.86).castShadow = true;
          mesh(site, dockGeo, inlay, x, 1.6, z, 0.74, 0.12, 0.74);
        }
        break;
      }
      case "lighthouse": {
        const z = -3.42;
        mesh(site, dockGeo, shadowStone, 0, 0.24, z, 2.1, 0.48, 2.1).receiveShadow = true;
        mesh(site, taperedGeo, stone, 0, 2.43, z, 1.38, 4.25, 1.38).castShadow = true;
        for (const [y, size] of [[0.5, 1.57], [1.28, 1.40], [3.54, 1.15], [4.62, 1.3], [6.16, 1.18]]) {
          mesh(site, dockGeo, inlay, 0, y, z, size, 0.11, size);
        }
        const pillar = matte("#899fbd");
        for (let i = 0; i < 8; i += 1) {
          const angle = i * TAU / 8;
          mesh(site, taperedGeo, pillar, Math.cos(angle) * 0.95, 5.53, z + Math.sin(angle) * 0.95, 0.085, 1.78, 0.085);
        }
        const inside = new THREE.Group();
        inside.position.set(0, 5.52, z);
        site.add(inside);
        mesh(inside, diamond, light("#a7fdff", 2.25), 0, 0, 0, 0.62, 0.73, 0.62);
        glow(inside, texture, "#9ff5ff", 3.9, 0);
        mesh(site, new THREE.ConeGeometry(1.45, 1.45, 10), shadowStone, 0, 6.92, z);
        mesh(site, diamond, inlay, 0, 7.76, z, 0.23, 0.48, 0.23);
        break;
      }
    }
  }

  const deckViews = new Map<number, PlatformView>();
  for (const [id, platform] of platforms) {
    const island = platform.island;
    const w = island.width ?? island.r;
    const deckGroup = new THREE.Group();
    deckGroup.position.set(island.x, island.y, island.z);
    group.add(deckGroup);
    const deck = new THREE.Group();
    deckGroup.add(deck);
    const ferry = !!island.motion;
    const trim = light(ferry ? MINT : "#a8b7ff", 1.45);
    const upper = matte(ferry ? "#41687c" : "#5866b6");
    const base = mesh(deck, dockGeo, upper, 0, -0.15, 0, w, 0.30, island.r);
    base.castShadow = true;
    base.receiveShadow = true;
    mesh(deck, taperedGeo, stone, 0, -0.34, 0, w * 0.98, 0.22, island.r * 0.98);
    mesh(deck, rim, trim, 0, 0.012, 0, w * 0.94, 1, island.r * 0.94);
    mesh(deck, diamond, trim, 0, ferry ? -0.69 : -0.42, 0, 0.3, ferry ? 0.58 : 0.28, 0.3);
    for (let j = 0; j < 6; j += 1) {
      const angle = j * TAU / 6;
      const stud = mesh(deck, diamond, trim, w * 0.72 * Math.cos(angle), 0.032,
        island.r * 0.72 * Math.sin(angle), ferry ? 0.15 : 0.23, 0.012, ferry ? 0.15 : 0.48);
      stud.rotation.y = -angle;
    }
    let ghost: THREE.Mesh | undefined;
    if (!ferry) {
      const material = new THREE.MeshBasicMaterial({ color: "#b5c2ff", transparent: true, opacity: 0.26, depthWrite: false });
      ghost = mesh(deckGroup, rim, material, 0, 0.014, 0, w, 1, island.r);
      ghost.visible = false;
    } else if (island.motion) {
      const travel = island.motion;
      const path = light("#7bdcdb", 0.9);
      const count = Math.ceil(Math.hypot(travel.x, travel.z) * 2 / 1.05);
      for (let j = 0; j <= count; j += 1) {
        const t = 2 * j / count - 1;
        mesh(group, diamond, path, island.x + t * travel.x, island.y + t * travel.y - 0.65,
          island.z + t * travel.z, 0.11, 0.08, 0.11);
      }
    }
    deckViews.set(id, { group: deckGroup, deck, trim, ghost, homeColor: trim.color.clone() });
  }

  for (const island of world.islands) {
    if (!island.spring) continue;
    const pad = springPoint(island);
    mesh(group, rim, light(MINT, 1.45), pad.x, pad.y + 0.062, pad.z, 1.12, 1, 1.12);
  }

  makeTrail(group, course, world.islands);

  const stakes: LanternView[] = [];
  for (const [index, section] of course.sections.entries()) {
    const island = world.islands[section.island];
    const flag = new THREE.Group();
    flag.position.set(island.x - (island.width ?? island.r) * 0.53, island.y, island.z + island.r * 0.27);
    group.add(flag);
    mesh(flag, dockGeo, stone, 0, 0.08, 0, 0.55, 0.15, 0.55);
    mesh(flag, taperedGeo, stone, 0, 0.58, 0, 0.125, 1.12, 0.125);
    const mat = light(index === 0 ? MINT : GOLD, 1.04);
    const core = mesh(flag, diamond, mat, 0, 1.38, 0, 0.27, 0.38, 0.27);
    const ring = mesh(flag, rim, mat, 0, 0.06, 0, 0.68, 1, 0.68);
    stakes.push({ core, ring, material: mat });
  }

  const relic = new THREE.Group();
  relic.position.set(course.relic.x, course.relic.y, course.relic.z);
  group.add(relic);
  const jewel = mesh(relic, diamond, light(VIOLET, 1.8), 0, 0, 0, 0.46, 0.68, 0.46);
  const frame = mesh(relic, hoop, light("#ffe0a3", 1.45), 0, 0, 0, 0.82, 0.82, 0.82);
  glow(relic, texture, VIOLET, 3.1, 0);
  mesh(group, dockGeo, shadowStone, course.relic.x, course.relic.y - 1.23, course.relic.z, 0.68, 0.14, 0.68);
  mesh(group, rim, light(VIOLET, 1.08), course.relic.x, course.relic.y - 1.14, course.relic.z, 0.63, 1, 0.63);

  const cool = new THREE.Color(MINT);
  const warm = new THREE.Color(GOLD).multiplyScalar(0.7);
  return {
    group,
    update(time, checkpoint, hasRelic) {
      for (const [id, view] of deckViews) {
        const state = platforms.get(id)!;
        const island = state.island;
        view.group.position.set(island.x, island.y, island.z);
        view.deck.visible = state.solid;
        if (view.ghost) view.ghost.visible = !state.solid;
        const tension = state.warning * state.warning;
        view.trim.color.copy(view.homeColor).lerp(WARN, tension * (0.82 + 0.18 * Math.sin(time * 22)));
        view.deck.position.x = Math.sin(time * 33 + id) * tension * 0.075;
        view.deck.rotation.z = Math.sin(time * 19) * tension * 0.028;
      }
      for (const [i, stake] of stakes.entries()) {
        stake.core.rotation.y = time * (i === checkpoint ? 1.8 : 0.65);
        stake.core.position.y = 1.38 + Math.sin(time * 2.5 + i) * 0.08;
        stake.material.color.copy(i <= checkpoint ? cool : warm).multiplyScalar(i === checkpoint ? 1.55 : 0.95);
        const scale = i === checkpoint ? 0.68 + Math.sin(time * 2.5) * 0.055 : 0.66;
        stake.ring.scale.set(scale, 1, scale);
      }
      arbor.forEach((orbit, i) => { orbit.rotation.y = time * (i % 2 === 0 ? 0.42 : -0.32) + i * 0.9; });
      relic.visible = !hasRelic;
      relic.position.y = course.relic.y + Math.sin(time * 2.8) * 0.15;
      jewel.rotation.y = time * 1.4;
      frame.rotation.set(0.38 + Math.sin(time) * 0.17, time * 0.68, 0.42);
    },
  };
}

function makeTrail(group: THREE.Group, course: CourseData, islands: Island[]): void {
  const arrow = new THREE.Shape();
  arrow.moveTo(-0.34, -0.16);
  arrow.lineTo(0, 0.06);
  arrow.lineTo(0.34, -0.16);
  arrow.lineTo(0.34, 0.025);
  arrow.lineTo(0, 0.26);
  arrow.lineTo(-0.34, 0.025);
  arrow.closePath();
  const chevron = new THREE.ShapeGeometry(arrow).rotateX(-Math.PI / 2);
  const glint = new THREE.OctahedronGeometry(1);
  const geometry = [chevron, chevron, glint];
  const batches: THREE.Matrix4[][] = [[], [], []];
  const mark = new THREE.Object3D();
  for (const link of course.edges) {
    const from = islands[link.from];
    const to = islands[link.to];
    const [a, b] = edgeEndpoints(from, to, 1.18);
    const yaw = Math.atan2(-(b.x - a.x), -(b.z - a.z));
    if (!from.motion && !from.crumble) {
      for (let i = 0; i < 2; i += 1) {
        const offset = i * 0.36;
        mark.position.set(a.x + Math.sin(yaw) * offset, from.y + 0.019, a.z + Math.cos(yaw) * offset);
        mark.rotation.set(0, yaw, 0);
        mark.scale.setScalar(link.side ? 0.92 : 1.08);
        mark.updateMatrix();
        batches[link.side ? 1 : 0].push(mark.matrix.clone());
      }
    }
    if (link.side) {
      for (const t of [0.26, 0.5, 0.74]) {
        mark.position.set(lerp(a.x, b.x, t), lerp(a.y, b.y, t) + 1.05 + Math.sin(Math.PI * t) * 0.55, lerp(a.z, b.z, t));
        mark.rotation.set(0, t * 3, 0.2);
        mark.scale.set(0.095, 0.15, 0.095);
        mark.updateMatrix();
        batches[2].push(mark.matrix.clone());
      }
    }
  }
  batches.forEach((matrices, i) => {
    if (!matrices.length) return;
    const trail = new THREE.InstancedMesh(geometry[i], light(i === 0 ? GOLD : VIOLET, i === 2 ? 1.35 : 1.11), matrices.length);
    matrices.forEach((matrix, j) => trail.setMatrixAt(j, matrix));
    trail.instanceMatrix.needsUpdate = true;
    group.add(trail);
  });
}