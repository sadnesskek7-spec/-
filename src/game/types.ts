import type { CourseHint } from "./worldgen";

export const MAX_HEARTS = 3;
export const TOTAL_CHAPTERS = 3;

export type RunMode = "campaign" | "daily";

export interface RunConfig {
  mode: RunMode;
  /** For campaign: chapter index. For daily: theme index (also 0..2). */
  chapterId: number;
  seed: number;
  themeIndex: number;
  /** UTC date key, only for the daily challenge. */
  dayKey?: string;
}

export interface HudState {
  hearts: number;
  sparks: number;
  totalSparks: number;
  time: number;
  score: number;
  combo: number;
  distance: number;
  /** 0..1 for campaign, 0 for daily. */
  progress: number;
  dashReady: boolean;
  course: CourseHud | null;
}

export type CourseNotice = "checkpoint" | "recovery" | "relic";

export interface CourseHud {
  section: number;
  sections: { title: string; progress: number }[];
  hint: CourseHint | null;
  notice: CourseNotice | null;
  relicFound: boolean;
}

export interface RunResult {
  mode: RunMode;
  chapterId: number;
  seed: number;
  themeIndex: number;
  dayKey?: string;
  win: boolean;
  sparks: number;
  totalSparks: number;
  time: number;
  score: number;
  distance: number;
  heartsLeft: number;
  /** How many hearts were lost during the whole run (also counts before a revive). */
  heartsLost: number;
  /** Continue at a campaign lantern, or via the daily rewarded revive. */
  canRevive: boolean;
  relicFound: boolean;
}

export interface EngineCallbacks {
  onHud?: (hud: HudState) => void;
  onFinish?: (result: RunResult) => void;
  onFail?: (result: RunResult) => void;
  onPauseRequest?: () => void;
}

export function createEmptyHud(): HudState {
  return {
    hearts: MAX_HEARTS,
    sparks: 0,
    totalSparks: 0,
    time: 0,
    score: 0,
    combo: 0,
    distance: 0,
    progress: 0,
    dashReady: true,
    course: null,
  };
}
