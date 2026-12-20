import { CHAPTERS, CHAPTER_SEEDS, THEMES } from "@/game/content";
import { TOTAL_CHAPTERS, type RunConfig, type RunResult } from "@/game/types";

export const COURSE_REVISION = 1;
export const RELIC_DUST = 30;
export const SAVE_STORAGE_KEY = "lumi.save.v1";
/** Key used inside the Yandex Player data object. */
export const SAVE_CLOUD_KEY = "lumiSaveV1";

export interface ChapterRecord {
  stars: number;
  bestScore: number;
  bestTime: number;
  sparks: number;
  totalSparks: number;
  wins: number;
  relic: boolean;
  courseRevision: number;
}

export interface DailyRecord {
  day: string;
  bestScore: number;
  bestDistance: number;
  bestAt: number;
}

export interface GiftRecord {
  lastClaim: string;
  streak: number;
  best: number;
}

export interface SaveData {
  version: 1;
  dust: number;
  /** Highest unlocked chapter index. */
  unlocked: number;
  soundOn: boolean;
  chapters: Record<string, ChapterRecord>;
  daily: DailyRecord;
  dailyEver: number;
  gift: GiftRecord;
  updatedAt: number;
}

export interface ResultView extends RunResult {
  stars: number;
  dustBase: number;
  dustAwarded: number;
  doubled: boolean;
  newBest: boolean;
  unlockedNext: boolean;
  relicAwarded: boolean;
}

const LEVEL_START = [0, 70, 200, 420, 720, 1100, 1600, 2300, 3200, 4400, 6000, 8000, 11000];
const LEVEL_TITLES = [
  "Искорка",
  "Уголёк",
  "Светлячок",
  "Хранитель",
  "Звёздный огонь",
  "Сияние",
  "Солнечный",
  "Легенда",
];

export function emptyChapterRecord(): ChapterRecord {
  return { stars: 0, bestScore: 0, bestTime: 0, sparks: 0, totalSparks: 0, wins: 0, relic: false, courseRevision: 0 };
}

export function defaultSave(): SaveData {
  const chapters: Record<string, ChapterRecord> = {};
  for (const chapter of CHAPTERS) chapters[String(chapter.id)] = emptyChapterRecord();
  return {
    version: 1,
    dust: 0,
    unlocked: 0,
    soundOn: true,
    chapters,
    daily: { day: "", bestScore: 0, bestDistance: 0, bestAt: 0 },
    dailyEver: 0,
    gift: { lastClaim: "", streak: 0, best: 0 },
    updatedAt: 0,
  };
}

// ---------------------------------------------------------------- date & format

export function todayKeyUTC(now: Date | number = new Date()): string {
  const date = typeof now === "number" ? new Date(now) : now;
  return date.toISOString().slice(0, 10);
}

export function previousDayKey(dayKey: string): string {
  const t = Date.parse(`${dayKey}T00:00:00Z`);
  if (!Number.isFinite(t)) return "";
  return new Date(t - 86_400_000).toISOString().slice(0, 10);
}

export function msUntilDailyReset(now: number = Date.now()): number {
  const d = new Date(now);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0);
  return Math.max(0, next - now);
}

export function formatTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatNumber(value: number): string {
  return Math.round(value).toLocaleString("ru-RU");
}

export function formatMeters(value: number): string {
  return `${formatNumber(value)} м`;
}

// ---------------------------------------------------------------- configs

export function makeCampaignConfig(chapterId: number): RunConfig {
  const id = Math.max(0, Math.min(CHAPTERS.length - 1, Math.floor(chapterId)));
  const chapter = CHAPTERS[id];
  return {
    mode: "campaign",
    chapterId: id,
    seed: CHAPTER_SEEDS[id] ?? 20260214,
    themeIndex: chapter.themeIndex,
  };
}

export function makeDailyConfig(now: Date = new Date()): RunConfig {
  const dayKey = todayKeyUTC(now);
  const dayNumber = Math.floor(Date.parse(`${dayKey}T00:00:00Z`) / 86_400_000);
  const themeIndex = ((dayNumber % THEMES.length) + THEMES.length) % THEMES.length;
  const numeric = Number(dayKey.replace(/-/g, "")) % 2_147_483_647;
  return {
    mode: "daily",
    chapterId: themeIndex,
    seed: numeric > 0 ? numeric : 424242,
    themeIndex,
    dayKey,
  };
}

// ---------------------------------------------------------------- persistence

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
}

function num(value: unknown, fallback = 0): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function normalizeSave(raw: unknown): SaveData {
  const base = defaultSave();
  const rec = asRecord(raw);
  if (!rec) return base;

  const chapters = { ...base.chapters };
  const rawChapters = asRecord(rec.chapters);
  if (rawChapters) {
    for (const chapter of CHAPTERS) {
      const rr = asRecord(rawChapters[String(chapter.id)]);
      if (!rr) continue;
      chapters[String(chapter.id)] = {
        stars: clamp(Math.floor(num(rr.stars)), 0, 3),
        bestScore: Math.max(0, Math.floor(num(rr.bestScore))),
        bestTime: Math.max(0, num(rr.bestTime)),
        sparks: Math.max(0, Math.floor(num(rr.sparks))),
        totalSparks: Math.max(0, Math.floor(num(rr.totalSparks))),
        wins: Math.max(0, Math.floor(num(rr.wins))),
        relic: rr.relic === true,
        courseRevision: Math.max(0, Math.floor(num(rr.courseRevision))),
      };
    }
  }

  const rawDaily = asRecord(rec.daily);
  const rawGift = asRecord(rec.gift);

  return {
    version: 1,
    dust: Math.max(0, Math.floor(num(rec.dust))),
    unlocked: clamp(Math.floor(num(rec.unlocked)), 0, TOTAL_CHAPTERS - 1),
    soundOn: typeof rec.soundOn === "boolean" ? rec.soundOn : true,
    chapters,
    daily: {
      day: typeof rawDaily?.day === "string" ? rawDaily.day : "",
      bestScore: Math.max(0, Math.floor(num(rawDaily?.bestScore))),
      bestDistance: Math.max(0, Math.floor(num(rawDaily?.bestDistance))),
      bestAt: Math.max(0, num(rawDaily?.bestAt)),
    },
    dailyEver: Math.max(0, Math.floor(num(rec.dailyEver))),
    gift: {
      lastClaim: typeof rawGift?.lastClaim === "string" ? rawGift.lastClaim : "",
      streak: Math.max(0, Math.floor(num(rawGift?.streak))),
      best: Math.max(0, Math.floor(num(rawGift?.best))),
    },
    updatedAt: Math.max(0, num(rec.updatedAt)),
  };
}

export function loadLocalSave(): SaveData {
  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return defaultSave();
    return normalizeSave(JSON.parse(raw));
  } catch {
    return defaultSave();
  }
}

export function persistLocalSave(save: SaveData): void {
  try {
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(save));
  } catch {
    /* private mode / storage full — the game still works in memory */
  }
}

/** Pick the freshest save by its timestamp. */
export function pickNewerSave(local: SaveData, remote: unknown): SaveData {
  const cloud = normalizeSave(remote);
  return cloud.updatedAt > local.updatedAt ? cloud : local;
}

// ---------------------------------------------------------------- progression

export function settleRun(
  result: RunResult,
  save: SaveData,
): { save: SaveData; view: ResultView } {
  const next: SaveData = {
    ...save,
    chapters: { ...save.chapters },
    daily: { ...save.daily },
    gift: { ...save.gift },
    updatedAt: Date.now(),
  };

  let stars = 0;
  let dustBase = 0;
  let newBest = false;
  let unlockedNext = false;
  let relicAwarded = false;

  if (result.mode === "campaign") {
    if (result.win) {
      stars =
        1 +
        (result.heartsLost === 0 ? 1 : 0) +
        (result.sparks >= Math.ceil(result.totalSparks * 0.7) ? 1 : 0);
      dustBase =
        22 +
        result.chapterId * 14 +
        stars * 10 +
        Math.floor(result.sparks * 0.8) +
        result.heartsLeft * 2;

      const key = String(result.chapterId);
      const prev = save.chapters[key] ?? emptyChapterRecord();
      // Old procedural routes keep their stars and unlocks, but not comparable times or scores.
      const record = prev.courseRevision === COURSE_REVISION ? prev : emptyChapterRecord();
      newBest = result.score > record.bestScore;
      relicAwarded = result.relicFound && !prev.relic;
      if (relicAwarded) dustBase += RELIC_DUST;
      next.chapters[key] = {
        stars: Math.max(prev.stars, stars),
        bestScore: Math.max(record.bestScore, result.score),
        bestTime: record.bestTime > 0 ? Math.min(record.bestTime, result.time) : result.time,
        sparks: Math.max(record.sparks, result.sparks),
        totalSparks: result.totalSparks || record.totalSparks,
        wins: prev.wins + 1,
        relic: prev.relic || result.relicFound,
        courseRevision: COURSE_REVISION,
      };

      if (
        result.chapterId + 1 < TOTAL_CHAPTERS &&
        result.chapterId + 1 > save.unlocked
      ) {
        next.unlocked = result.chapterId + 1;
        unlockedNext = true;
      }
    }
  } else {
    dustBase = 4 + Math.floor(result.score / 70) + Math.floor(result.sparks * 0.5);
    const day = result.dayKey || todayKeyUTC();
    const prev =
      save.daily.day === day
        ? save.daily
        : { day, bestScore: 0, bestDistance: 0, bestAt: 0 };
    newBest = result.score > prev.bestScore;
    next.daily = {
      day,
      bestScore: Math.max(prev.bestScore, result.score),
      bestDistance: Math.max(prev.bestDistance, result.distance),
      bestAt: newBest ? Date.now() : prev.bestAt,
    };
    next.dailyEver = Math.max(save.dailyEver, result.score);
  }

  dustBase = Math.max(0, Math.floor(dustBase));
  next.dust = save.dust + dustBase;

  return {
    save: result.mode === "campaign" && !result.win ? save : next,
    view: {
      ...result,
      stars,
      dustBase,
      dustAwarded: dustBase,
      doubled: false,
      newBest,
      unlockedNext,
      relicAwarded,
    },
  };
}

export function applyDoubleDust(
  view: ResultView,
  save: SaveData,
): { save: SaveData; view: ResultView } {
  if (view.doubled || view.dustBase <= 0) return { save, view };
  return {
    save: { ...save, dust: save.dust + view.dustBase, updatedAt: Date.now() },
    view: { ...view, doubled: true, dustAwarded: view.dustBase * 2 },
  };
}

export function giftAmountForStreak(streak: number): number {
  return 20 + Math.min(6, Math.max(0, streak - 1)) * 5;
}

/** Returns the amount that can be claimed today, or null if already claimed. */
export function giftPreview(save: SaveData, dayKey: string): number | null {
  if (save.gift.lastClaim === dayKey) return null;
  const continues = save.gift.lastClaim === previousDayKey(dayKey);
  const streak = continues ? save.gift.streak + 1 : 1;
  return giftAmountForStreak(streak);
}

export function claimGift(
  save: SaveData,
  dayKey: string,
): { save: SaveData; amount: number } {
  const amount = giftPreview(save, dayKey);
  if (amount === null) return { save, amount: 0 };

  const continues = save.gift.lastClaim === previousDayKey(dayKey);
  const streak = continues ? save.gift.streak + 1 : 1;

  return {
    amount,
    save: {
      ...save,
      dust: save.dust + amount,
      gift: {
        lastClaim: dayKey,
        streak,
        best: Math.max(save.gift.best, streak),
      },
      updatedAt: Date.now(),
    },
  };
}

export function levelInfo(dust: number): {
  level: number;
  title: string;
  progress: number;
  nextAt: number | null;
} {
  let idx = 0;
  for (let i = 0; i < LEVEL_START.length; i += 1) {
    if (dust >= (LEVEL_START[i] ?? 0)) idx = i;
  }
  const startAt = LEVEL_START[idx] ?? 0;
  const nextAt = idx + 1 < LEVEL_START.length ? (LEVEL_START[idx + 1] ?? null) : null;
  const progress = nextAt === null ? 1 : clamp((dust - startAt) / Math.max(1, nextAt - startAt), 0, 1);
  return {
    level: idx + 1,
    title: LEVEL_TITLES[Math.min(idx, LEVEL_TITLES.length - 1)] ?? LEVEL_TITLES[0]!,
    progress,
    nextAt,
  };
}

export function totalStars(save: SaveData): number {
  return Object.values(save.chapters).reduce((sum, rec) => sum + rec.stars, 0);
}
