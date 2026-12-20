import { edgeEndpoints, springPoint } from "./course-play";
import { lerp, mulberry32, type CourseEdge, type CourseHint, type EnemyData, type Island,
  type SparkData, type WorldData } from "./worldgen";

type Site = [name: string, x: number, y: number, forward: number, radius: number,
  options?: Partial<Omit<Island, "index" | "x" | "y" | "z" | "r">>];

interface Blueprint {
  sites: Site[];
  main: string[];
  branch: string[];
  sections: [site: string, title: string][];
  hints: Record<string, CourseHint>;
  double?: string[];
  relic: string;
  enemies: [site: string, x: number, z: number, radius: number][];
  description: string;
}

const FOREST: Blueprint = {
  description: "Первые прыжки над мягким мхом, развилка в кронах и взлёт к алтарю рассвета.",
  sites: [
    ["start", 0, 1, 0, 5.2, { width: 6.3, landmark: "grove" }],
    ["moss", 0, 1.28, 9.1, 3.0, { width: 3.8 }],
    ["net", 0, -0.82, 9.1, 6.25, { width: 5.2, recovery: true }],
    ["steps", -2.1, 1.72, 17.3, 3.55, { width: 4.1 }],
    ["grove", -0.8, 2.05, 27, 4.6, { width: 5.5, landmark: "mushrooms" }],
    ["low-a", -3.25, 1.7, 35.5, 2.8, { width: 3.0 }],
    ["lower", -3.7, 2.15, 42.7, 2.75, { width: 3.3 }],
    ["canopy", 5.95, 3.55, 33.8, 2.6, { width: 2.65 }],
    ["nest", 6.45, 4.55, 41, 2.9, { width: 3.1, landmark: "mushrooms" }],
    ["arch", 0, 2.7, 50.6, 4.65, { width: 5.55, landmark: "wood-arch" }],
    ["bloom", 1.5, 2.47, 60.9, 4, { width: 4.6, spring: true, springOffset: [0, -1.65] }],
    ["crown", 1.5, 5.2, 69.2, 3.2, { width: 3.35 }],
    ["lookout", -1, 5.5, 77.6, 3.75, { width: 4.15, landmark: "wood-arch" }],
    ["sun", -0.7, 5.6, 88.8, 5.7, { width: 6.4, landmark: "sun-shrine" }],
  ],
  main: ["start", "moss", "steps", "grove", "low-a", "lower", "arch", "bloom", "crown", "lookout", "sun"],
  branch: ["grove", "canopy", "nest", "arch"],
  sections: [["start", "Сонная поляна"], ["grove", "Грибная роща"], ["arch", "Корневая арка"], ["lookout", "Дозорная крона"]],
  hints: { start: "jump", moss: "double", grove: "fork", bloom: "spring" },
  double: ["canopy", "nest"],
  relic: "nest",
  enemies: [["lower", -1.3, -0.55, 0.55], ["crown", 1.5, -0.5, 0.48]],
};

const DUNES: Blueprint = {
  description: "Подвижные кристальные переправы, высокий тайник и диагональный перелёт над каньоном.",
  sites: [
    ["start", 0, 1, 0, 4.8, { width: 6, landmark: "dunes-gate" }],
    ["ledge", 1.5, 1.25, 8.7, 2.9, { width: 3.3 }],
    ["pier", 2, 1.15, 17.45, 4.5, { width: 5.3, landmark: "prism" }],
    ["ferry-a", 1.8, 1.48, 25.4, 1.65, { width: 2.05, motion: { x: 0.35, y: 0, z: 2.8, period: 5.2 } }],
    ["sand-net", 1.6, -0.96, 25.7, 7, { width: 5.3, recovery: true }],
    ["far-bank", 0.5, 1.75, 33.6, 4.7, { width: 5.5, landmark: "dunes-gate" }],
    ["ferry-b", -2.3, 1.95, 43.9, 1.8, { width: 2.25, motion: { x: 1.65, y: -0.18, z: 3.55, period: 5.8, phase: 0.25 } }],
    ["shelter", -4, 2.2, 54.0, 4.3, { width: 4.7, landmark: "prism" }],
    ["slope", -5.6, 2.65, 63.1, 3.05, { width: 3.25 }],
    ["crest", -3.6, 3.1, 71.2, 3.25, { width: 3.35 }],
    ["pink-step", 3.45, 4.0, 58.9, 2.4, { width: 2.45 }],
    ["gem-vault", 5.9, 4.8, 67.2, 2.7, { width: 3.0, landmark: "prism" }],
    ["pink-return", 4.6, 4.35, 74.1, 2.3, { width: 2.45 }],
    ["ridge", -0.6, 3.35, 80.0, 4.7, { width: 5.6, landmark: "dunes-gate" }],
    ["ferry-c", 2.5, 3.87, 91.3, 1.75, { width: 2.2, motion: { x: -2.95, y: -0.38, z: 4.9, period: 6.7, phase: 0.6 } }],
    ["sand-spire", 5.7, 4.25, 101.5, 4.2, { width: 4.55 }],
    ["prism-sun", 1.6, 4.85, 112.6, 5.5, { width: 6.7, landmark: "prism-shrine" }],
  ],
  main: ["start", "ledge", "pier", "ferry-a", "far-bank", "ferry-b", "shelter", "slope", "crest", "ridge", "ferry-c", "sand-spire", "prism-sun"],
  branch: ["shelter", "pink-step", "gem-vault", "pink-return", "ridge"],
  sections: [["start", "Янтарные ворота"], ["pier", "Первый причал"], ["shelter", "Звонкая терраса"], ["ridge", "Призматический гребень"]],
  hints: { pier: "ferry", "far-bank": "ferry", shelter: "fork", ridge: "ferry" },
  double: ["pink-step", "gem-vault", "crest"],
  relic: "gem-vault",
  enemies: [["slope", -1, -0.3, 0.62], ["sand-spire", 1.8, -0.45, 0.75]],
};

const NIGHT: Blueprint = {
  description: "Хрупкий звёздный мост, тропа под сиянием и последний подъём к настоящему маяку.",
  sites: [
    ["start", 0, 2, 0, 5, { width: 6.2, landmark: "orrery" }],
    ["test-glass", 0.7, 2.05, 8.4, 2.15, { width: 2.55, crumble: 1.75 }],
    ["star-net", 0.8, -0.2, 8.3, 6.55, { width: 5.45, recovery: true }],
    ["observatory", 1.8, 2.4, 16.7, 4.7, { width: 5.25, landmark: "orrery" }],
    ["glass-1", -0.5, 3, 25.2, 2, { width: 2.2, crumble: 1.55 }],
    ["glass-2", -2.7, 3.6, 31.6, 2.1, { width: 2.45, crumble: 1.43 }],
    ["hall", -2.5, 4, 40.6, 4.85, { width: 5.6, landmark: "star-arch" }],
    ["glass-3", -4.5, 4.7, 50.1, 2.3, { width: 2.7, crumble: 1.48 }],
    ["glass-4", -5.2, 5.65, 57.5, 2.15, { width: 2.5, crumble: 1.48 }],
    ["sky-glass", 4.5, 5.75, 47.5, 2.2, { width: 2.35, crumble: 1.62 }],
    ["star-seat", 7.3, 7, 55.5, 3, { width: 3, landmark: "star-arch" }],
    ["skylight", 4.9, 7.25, 62.6, 2.15, { width: 2.35 }],
    ["gallery", -1.35, 6.55, 67.5, 4.75, { width: 5.55, landmark: "orrery" }],
    ["launch", 0.5, 7.15, 78.4, 3.55, { width: 4.2, spring: true, springOffset: [0.1, -1.45] }],
    ["summit-glass", 0.9, 9.85, 85.8, 2.55, { width: 2.8, crumble: 1.75 }],
    ["sky-ferry", 2.25, 10.15, 93.9, 2, { width: 2.5, motion: { x: -1.35, y: -0.5, z: 2.6, period: 5.5, phase: 0.2 } }],
    ["lighthouse", 0.6, 10.8, 105.8, 6, { width: 7, landmark: "lighthouse" }],
  ],
  main: ["start", "test-glass", "observatory", "glass-1", "glass-2", "hall", "glass-3", "glass-4", "gallery", "launch", "summit-glass", "sky-ferry", "lighthouse"],
  branch: ["hall", "sky-glass", "star-seat", "skylight", "gallery"],
  sections: [["start", "Звёздный сад"], ["observatory", "Обсерватория"], ["hall", "Арка созвездий"], ["gallery", "Верхняя галерея"]],
  hints: { start: "crumble", "test-glass": "crumble", hall: "fork", launch: "spring", "summit-glass": "relay" },
  double: ["sky-glass", "star-seat", "glass-4", "gallery"],
  relic: "star-seat",
  enemies: [],
};

const BLUEPRINTS = [FOREST, DUNES, NIGHT];

export const CAMPAIGN_OVERVIEW = BLUEPRINTS.map(({ description, sections }) => ({
  description,
  stops: sections.length,
}));

export function createCampaignWorld(chapter: number, seed: number): WorldData {
  const plan = BLUEPRINTS[chapter] ?? FOREST;
  const rng = mulberry32(seed);
  const ids = new Map(plan.sites.map(([name], index) => [name, index]));
  const site = (name: string) => ids.get(name)!;
  const islands: Island[] = plan.sites.map(([name, x, y, forward, r, options], index) => ({
    index, x, y, z: -forward, r,
    depth: options?.recovery ? 1.1 : Math.min(4.3, 1.1 + r * 0.52),
    final: name === plan.main[plan.main.length - 1], spring: false, ...options,
  }));
  const end = islands[site(plan.main[plan.main.length - 1])];
  const pathLength = -end.z;
  const edge = (from: number, to: number, side: boolean): CourseEdge => ({
    from, to, side,
    move: islands[from].spring ? "spring" : islands[from].motion || islands[to].motion ? "ride" :
      plan.double?.includes(plan.sites[to][0]) ? "double" : "jump",
  });
  const route = (names: string[], side: boolean) => names.slice(1).map((name, i) => edge(site(names[i]), site(name), side));
  const edges = [...route(plan.main, false), ...route(plan.branch, true)];
  const sections = plan.sections.map(([name, title]) => ({ island: site(name), title, progress: -islands[site(name)].z / pathLength }));
  const hints = Object.fromEntries(Object.entries(plan.hints).map(([name, hint]) => [site(name), hint]));

  const sparks: SparkData[] = [];
  const addSpark = (island: number, x: number, y: number, z: number, slot?: number) => {
    sparks.push({ id: sparks.length, slot, island, x, y, z, phase: rng() * Math.PI * 2, taken: false });
  };
  addSpark(0, 0, islands[0].y + 0.82, -2.1);
  const splitStart = plan.main.indexOf(plan.branch[0]);
  const splitEnd = plan.main.indexOf(plan.branch[plan.branch.length - 1]);
  const sharedSlots: number[] = [];
  for (const link of edges) {
    if (link.side) continue;
    const from = islands[link.from];
    const to = islands[link.to];
    const [a, b] = edgeEndpoints(from, to, 0.48);
    const startId = sparks.length;
    if (!from.motion && !from.spring) addSpark(from.index, a.x, a.y + 0.85, a.z);
    if (link.move !== "ride" && Math.hypot(a.x - b.x, a.z - b.z) > 2.15) {
      const launch = from.spring ? springPoint(from) : a;
      addSpark(to.index, lerp(launch.x, b.x, 0.62), lerp(launch.y, b.y, 0.62) + (from.spring ? 2.25 : 1.75), lerp(launch.z, b.z, 0.62));
    }
    if (!to.motion) addSpark(to.index, b.x, b.y + 0.92, b.z);
    const mainIndex = plan.main.indexOf(plan.sites[link.from][0]);
    if (mainIndex >= splitStart && mainIndex < splitEnd) {
      for (let id = startId; id < sparks.length; id += 1) sharedSlots.push(id);
    }
  }
  const totalSparks = sparks.length;
  // Each lane offers the same spark budget. Crossing both cannot double the reward.
  const alternate = edges.filter(({ side }) => side).flatMap(({ from, to }) => {
    const [a, b] = edgeEndpoints(islands[from], islands[to], 0.51);
    return [
      { island: from, x: a.x, y: a.y + 0.9, z: a.z },
      { island: to, x: lerp(a.x, b.x, 0.57), y: lerp(a.y, b.y, 0.57) + 1.75, z: lerp(a.z, b.z, 0.57) },
      { island: to, x: b.x, y: b.y + 0.94, z: b.z },
    ];
  });
  sharedSlots.forEach((slot, i) => {
    const location = alternate[Math.floor((i + 0.5) * alternate.length / sharedSlots.length)];
    addSpark(location.island, location.x, location.y, location.z, slot);
  });

  const enemies: EnemyData[] = plan.enemies.map(([name, x, z, radius], id) => {
    const island = islands[site(name)];
    return { id, island: island.index, cx: island.x + x, cz: island.z + z, radius, phase: rng() * 6.28,
      speed: 0.9 + rng() * 0.35, alive: true };
  });
  const relicIsland = islands[site(plan.relic)];
  return {
    islands, sparks, enemies, totalSparks, pathLength,
    minIslandY: Math.min(...islands.map(({ y }) => y)),
    course: { edges, sections, hints, relic: { island: relicIsland.index, x: relicIsland.x, y: relicIsland.y + 1.3, z: relicIsland.z } },
  };
}