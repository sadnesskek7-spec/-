/**
 * Thin, defensive wrapper around the Yandex Games SDK.
 *
 * The game is fully playable outside of the Yandex platform: every method
 * gracefully degrades when the SDK is not available. Inside Yandex Games this
 * module wires Loading API, Gameplay API, ads, cloud saves and the leaderboard.
 */

import { SAVE_CLOUD_KEY } from "@/lib/progress";

export const LEADERBOARD_NAME = "lumiBest";

interface YandexPlayer {
  getData(keys?: string[]): Promise<Record<string, unknown> | undefined>;
  setData(data: Record<string, unknown>, flush?: boolean): Promise<unknown>;
}

interface YandexLeaderboardEntry {
  rank: number;
  score: number;
  player?: { publicName?: string };
  extraData?: string;
}

interface YandexLeaderboards {
  setLeaderboardScore(name: string, score: number, extraData?: string): Promise<unknown>;
  getLeaderboardEntries(
    name: string,
    options?: { quantityTop?: number; includeUser?: boolean; quantityAround?: number },
  ): Promise<{
    entries?: YandexLeaderboardEntry[];
    userRank?: number;
  }>;
}

interface YandexAdv {
  showFullscreenAdv?(options: {
    callbacks?: { onClose?: (wasShown?: boolean) => void; onError?: (error: unknown) => void };
  }): void;
  showRewardedVideo?(options: {
    callbacks?: {
      onOpen?: () => void;
      onRewarded?: () => void;
      onClose?: () => void;
      onError?: (error: unknown) => void;
    };
  }): void;
}

interface YandexSDK {
  features?: {
    LoadingAPI?: { ready?: () => void };
    GameplayAPI?: { start?: () => void; stop?: () => void };
  };
  adv?: YandexAdv;
  getPlayer?(options?: { scopes?: boolean; signed?: boolean }): Promise<YandexPlayer>;
  getLeaderboards?(): Promise<YandexLeaderboards>;
}

/** Entry shape returned to the UI for the optional top-players card. */
export interface LeaderboardEntry {
  rank: number;
  name: string;
  score: number;
}

let sdk: YandexSDK | null = null;
let initPromise: Promise<void> | null = null;
let initResolve: (() => void) | null = null;
let loadingReadyCalled = false;
let playerPromise: Promise<YandexPlayer | null> | null = null;

function getYaGamesInit(): (() => Promise<unknown>) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { YaGames?: { init?: () => Promise<unknown> } };
  return w.YaGames && typeof w.YaGames.init === "function" ? w.YaGames.init.bind(w.YaGames) : null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/**
 * Initialises the SDK as soon as its script is available. The returned signal
 * resolves once initialisation has either succeeded or timed out, so callers
 * can show the menu immediately and merge cloud progress when it arrives.
 */
export function startYandexInit(): Promise<void> {
  if (initPromise) return initPromise;

  initPromise = new Promise<void>((resolve) => {
    initResolve = resolve;
  });

  void (async () => {
    try {
      const init = getYaGamesInit();
      if (!init) {
        const started = Date.now();
        let found: (() => Promise<unknown>) | null = null;
        while (!found && Date.now() - started < 3500) {
          await sleep(100);
          found = getYaGamesInit();
        }
        if (!found) return;
        const timeout = new Promise<null>((res) => window.setTimeout(() => res(null), 4500));
        const value = await Promise.race([found(), timeout]);
        sdk = (value as YandexSDK | null) ?? null;
      } else {
        sdk = ((await init()) as YandexSDK) ?? null;
      }
    } catch (error) {
      console.warn("[Yandex] SDK init failed, running in standalone mode.", error);
      sdk = null;
    } finally {
      initResolve?.();
      initResolve = null;
    }
  })();

  return initPromise;
}

export function isYandex(): boolean {
  return sdk !== null;
}

export function isYandexResolved(): boolean {
  return initPromise !== null && (sdk !== null || initResolve === null);
}

export function gameplayStart(): void {
  try {
    sdk?.features?.GameplayAPI?.start?.();
  } catch {
    /* optional API */
  }
}

export function gameplayStop(): void {
  try {
    sdk?.features?.GameplayAPI?.stop?.();
  } catch {
    /* optional API */
  }
}

/** Tell Yandex that all game resources are loaded and the player can play. */
export function notifyLoadingReady(): void {
  if (loadingReadyCalled) return;
  if (!sdk) return;
  loadingReadyCalled = true;
  try {
    sdk.features?.LoadingAPI?.ready?.();
  } catch {
    /* optional API */
  }
}

async function getPlayer(): Promise<YandexPlayer | null> {
  if (!sdk || typeof sdk.getPlayer !== "function") return null;
  if (!playerPromise) {
    playerPromise = sdk
      .getPlayer({ scopes: false })
      .then((player) => player ?? null)
      .catch(() => null);
  }
  return playerPromise;
}

export async function loadCloudSave(): Promise<unknown> {
  const player = await getPlayer();
  if (!player) return null;
  try {
    const data = await player.getData([SAVE_CLOUD_KEY]);
    return data ? (data[SAVE_CLOUD_KEY] ?? null) : null;
  } catch {
    return null;
  }
}

export async function saveCloudSave(save: unknown): Promise<void> {
  const player = await getPlayer();
  if (!player) return;
  try {
    await player.setData({ [SAVE_CLOUD_KEY]: save }, true);
  } catch {
    try {
      await player.setData({ [SAVE_CLOUD_KEY]: save });
    } catch {
      /* offline or the player data API is unavailable */
    }
  }
}

/**
 * Rewarded video. Returns true when the reward was earned. In standalone mode
 * (or if the ad API is unavailable) it resolves true after a short delay so
 * the feature stays testable outside Yandex Games.
 */
export function showRewardedAd(): Promise<boolean> {
  const adv = sdk?.adv;
  return new Promise<boolean>((resolve) => {
    if (!adv || typeof adv.showRewardedVideo !== "function") {
      window.setTimeout(() => resolve(true), 450);
      return;
    }

    let settled = false;
    let rewarded = false;
    const finish = (value: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(fallback);
      resolve(value);
    };
    const fallback = window.setTimeout(() => finish(rewarded), 14_000);

    try {
      adv.showRewardedVideo({
        callbacks: {
          onRewarded: () => {
            rewarded = true;
          },
          onClose: () => finish(rewarded),
          onError: () => finish(false),
        },
      });
    } catch {
      finish(false);
    }
  });
}

/**
 * Interstitial video between levels. The platform may decide not to show an ad
 * and call onClose(false) immediately; either way the promise resolves once the
 * player can continue.
 */
export function showInterstitialAd(): Promise<void> {
  const adv = sdk?.adv;
  return new Promise<void>((resolve) => {
    if (!adv || typeof adv.showFullscreenAdv !== "function") {
      resolve();
      return;
    }

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(fallback);
      resolve();
    };
    const fallback = window.setTimeout(finish, 11_000);

    try {
      adv.showFullscreenAdv({
        callbacks: {
          onClose: () => finish(),
          onError: () => finish(),
        },
      });
    } catch {
      finish();
    }
  });
}

export async function submitLeaderboardScore(score: number): Promise<void> {
  if (!sdk || typeof sdk.getLeaderboards !== "function") return;
  if (!Number.isFinite(score) || score <= 0) return;
  try {
    const leaderboards = await sdk.getLeaderboards();
    await leaderboards.setLeaderboardScore(LEADERBOARD_NAME, Math.round(score));
  } catch {
    /* the leaderboard might not be configured in the developer console yet */
  }
}

/** Top players + the current player's neighbourhood. Null means "hide the UI". */
export async function fetchLeaderboard(): Promise<LeaderboardEntry[] | null> {
  if (!sdk || typeof sdk.getLeaderboards !== "function") return null;
  try {
    const leaderboards = await sdk.getLeaderboards();
    const result = await leaderboards.getLeaderboardEntries(LEADERBOARD_NAME, {
      quantityTop: 5,
      includeUser: true,
      quantityAround: 2,
    });
    const entries = result.entries ?? [];
    if (entries.length === 0) return null;
    return entries.map((e) => ({
      rank: Math.round(e.rank),
      name: e.player?.publicName || "Игрок",
      score: Math.round(e.score),
    }));
  } catch {
    return null;
  }
}
