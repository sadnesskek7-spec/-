import assert from "node:assert/strict";
import { test } from "node:test";
import { createCampaignWorld } from "../src/game/campaign";
import { CHAPTER_SEEDS } from "../src/game/content";
import { armPlate, createCoursePlatforms, edgeEndpoints, isOnIsland, springPoint, stepCoursePlatform } from "../src/game/course-play";
import type { RunResult } from "../src/game/types";
import { generateWorldData } from "../src/game/worldgen";
import { COURSE_REVISION, RELIC_DUST, defaultSave, normalizeSave, settleRun } from "../src/lib/progress";

for (const [chapter, seed] of CHAPTER_SEEDS.entries()) {
  test(`chapter ${chapter + 1}: both lanes rejoin, checkpoint order and spark counts are valid`, () => {
    const world = createCampaignWorld(chapter, seed);
    const { sections, edges, relic } = world.course!;
    assert.deepEqual(createCampaignWorld(chapter, seed), world);
    assert.equal(sections.length, 4);

    for (const section of sections) {
      const island = world.islands[section.island];
      assert.ok(!island.motion && !island.crumble && !island.recovery);
      assert.ok(section.progress >= 0 && section.progress < 1);
    }

    const lanes: number[][] = [];
    for (const detour of [false, true]) {
      const lane = [0];
      while (!world.islands[lane.at(-1)!].final) {
        const options = edges.filter(({ from }) => from === lane.at(-1));
        const edge = (detour && options.find(({ side }) => side)) || options.find(({ side }) => !side) || options[0];
        assert.ok(edge && !lane.includes(edge.to));
        const from = world.islands[edge.from];
        const to = world.islands[edge.to];
        const [a, b] = edgeEndpoints(from, to, 0.25);
        assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 7.35, `${edge.from} -> ${edge.to}: gap too wide`);
        assert.ok(b.y - a.y <= (edge.move === "spring" ? 3.1 : 2.4));
        assert.ok(!to.recovery);
        lane.push(to.index);
      }
      assert.deepEqual(lane.filter((id) => sections.some(({ island }) => id === island)), sections.map(({ island }) => island));
      assert.equal(lane.includes(relic.island), detour);
      const slots = new Set(world.sparks.filter(({ island }) => lane.includes(island)).map(({ id, slot }) => slot ?? id));
      assert.ok(slots.size >= Math.ceil(world.totalSparks * 0.7));
      lanes.push(lane);
    }
    assert.notDeepEqual(lanes[0], lanes[1]);
    assert.equal(new Set(world.sparks.map(({ id, slot }) => slot ?? id)).size, world.totalSparks);
    assert.equal(world.islands.filter(({ final }) => final).length, 1);
  });
}

test("platform bounds and pad position agree with authored geometry", () => {
  const world = createCampaignWorld(0, CHAPTER_SEEDS[0]);
  const [spawn] = world.islands;
  assert.ok(isOnIsland(spawn, spawn.x + spawn.r + 0.1, spawn.z));
  assert.ok(!isOnIsland(spawn, spawn.x, spawn.z - spawn.r - 0.35));
  const spring = world.islands.find((island) => island.spring)!;
  const pad = springPoint(spring);
  assert.ok(isOnIsland(spring, pad.x, pad.z, -0.9));
  assert.ok(Math.hypot(pad.x - spring.x, pad.z - spring.z) > 0.93);
});

test("ferries provide per-step displacement and star glass regenerates", () => {
  const dunes = createCampaignWorld(1, CHAPTER_SEEDS[1]);
  const ferry = [...createCoursePlatforms(dunes.islands).values()].find(({ island }) => island.motion)!;
  stepCoursePlatform(ferry, 0);
  const last = ferry.island.z;
  stepCoursePlatform(ferry, ferry.island.motion!.period / 2);
  assert.ok(Math.abs(ferry.dz) > 1);
  assert.equal(ferry.island.z - last, ferry.dz);
  assert.equal(ferry.solid, true);

  const night = createCampaignWorld(2, CHAPTER_SEEDS[2]);
  const plate = [...createCoursePlatforms(night.islands).values()].find(({ island }) => island.crumble)!;
  assert.ok(armPlate(plate, 10));
  assert.ok(!armPlate(plate, 10.1));
  const t = plate.island.crumble!;
  stepCoursePlatform(plate, 10 + t * 0.8);
  assert.ok(plate.solid && plate.warning > 0.7);
  stepCoursePlatform(plate, 10 + t + 0.05);
  assert.ok(!plate.solid && plate.justBroke);
  stepCoursePlatform(plate, 10 + t + 0.1);
  assert.ok(!plate.solid && !plate.justBroke);
  stepCoursePlatform(plate, 10 + t + 2);
  assert.ok(plate.solid && plate.armedAt === null);
  assert.ok(armPlate(plate, 10 + t + 3));
});

test("extending a daily world does not change its completed prefix", () => {
  const options = { seed: 20260921, difficulty: 0.38, endless: true, withEnemies: true };
  const first = generateWorldData({ ...options, count: 30 });
  const extended = generateWorldData({ ...options, count: 54 });
  assert.deepEqual(extended.islands.slice(0, 30), first.islands);
  assert.deepEqual(extended.sparks.slice(0, first.totalSparks), first.sparks);
  assert.deepEqual(extended.enemies.slice(0, first.enemies.length), first.enemies);
  assert.equal(extended.course, undefined);
});

test("relics persist only after a win and their bonus pays once", () => {
  const finish: RunResult = {
    mode: "campaign", chapterId: 0, seed: CHAPTER_SEEDS[0], themeIndex: 0, win: true,
    sparks: 25, totalSparks: 29, time: 31, score: 1150, distance: 88, heartsLeft: 3,
    heartsLost: 0, canRevive: false, relicFound: true,
  };
  const saved = defaultSave();
  saved.chapters["0"] = { ...saved.chapters["0"], bestScore: 9000, bestTime: 12, stars: 2, wins: 1 };
  const failure = settleRun({ ...finish, win: false, canRevive: true, heartsLeft: 0 }, saved);
  assert.equal(failure.save, saved);
  assert.equal(failure.view.dustAwarded, 0);
  const first = settleRun(finish, saved);
  assert.equal(first.save.chapters["0"].courseRevision, COURSE_REVISION);
  assert.equal(first.save.chapters["0"].bestTime, finish.time);
  assert.equal(first.save.chapters["0"].bestScore, finish.score);
  assert.equal(first.save.chapters["0"].stars, 3);
  assert.equal(first.save.unlocked, 1);
  assert.ok(first.view.relicAwarded);
  const restored = normalizeSave(JSON.parse(JSON.stringify(first.save)));
  assert.ok(restored.chapters["0"].relic);
  const replay = settleRun(finish, restored);
  assert.ok(!replay.view.relicAwarded);
  assert.equal(first.view.dustAwarded - replay.view.dustAwarded, RELIC_DUST);
});