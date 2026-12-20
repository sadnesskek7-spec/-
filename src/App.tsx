import { useCallback, useEffect, useRef, useState } from "react";

import { GameHud } from "@/components/GameHud";
import { MainMenu } from "@/components/MainMenu";
import {
  AdOverlay,
  ChapterSelect,
  ErrorScreen,
  LoadingScreen,
  ResultScreen,
  Toast,
} from "@/components/Overlays";
import { CHAPTERS, THEMES } from "@/game/content";
import { GameEngine } from "@/game/engine";
import {
  TOTAL_CHAPTERS,
  createEmptyHud,
  type HudState,
  type RunConfig,
  type RunResult,
} from "@/game/types";
import {
  applyDoubleDust,
  claimGift,
  formatMeters,
  formatNumber,
  loadLocalSave,
  makeCampaignConfig,
  makeDailyConfig,
  persistLocalSave,
  pickNewerSave,
  settleRun,
  todayKeyUTC,
  type ResultView,
  type SaveData,
} from "@/lib/progress";
import {
  fetchLeaderboard,
  gameplayStart,
  gameplayStop,
  isYandex,
  loadCloudSave,
  notifyLoadingReady,
  saveCloudSave,
  showInterstitialAd,
  showRewardedAd,
  startYandexInit,
  submitLeaderboardScore,
  type LeaderboardEntry,
} from "@/lib/yandex";

type Screen = "loading" | "menu" | "chapters" | "game" | "result" | "error";

const AD_COOLDOWN_MS = 90_000;

export default function App() {
  // ------------------------------------------------------------ state & refs
  const [save, setSave] = useState<SaveData>(() => loadLocalSave());
  const saveRef = useRef(save);

  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const screenRef = useRef<Screen>("loading");

  const [screen, setScreen] = useState<Screen>("loading");
  const [hud, setHud] = useState<HudState>(() => createEmptyHud());
  const [runConfig, setRunConfig] = useState<RunConfig | null>(null);
  const runConfigRef = useRef<RunConfig | null>(null);
  const [result, setResult] = useState<ResultView | null>(null);
  const resultRef = useRef<ResultView | null>(null);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const toastCounterRef = useRef(0);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[] | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isTouch, setIsTouch] = useState<boolean>(
    () =>
      typeof window !== "undefined" &&
      (window.matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0),
  );

  const cloudTimerRef = useRef<number | null>(null);
  const adGateRef = useRef<number>(Date.now());
  const bootedRef = useRef(false);

  const onRunEndRef = useRef<(run: RunResult) => void>(() => undefined);
  const pauseRequestRef = useRef<() => void>(() => undefined);

  const goScreen = useCallback((next: Screen) => {
    screenRef.current = next;
    setScreen(next);
  }, []);

  const showToast = useCallback((text: string, duration = 2800) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastCounterRef.current += 1;
    setToast({ id: toastCounterRef.current, text });
    toastTimerRef.current = window.setTimeout(() => setToast(null), duration);
  }, []);

  /** First-ever run gets one short control hint, then never again. */
  const showRunHint = useCallback(
    (touch: boolean) => {
      try {
        if (window.localStorage.getItem("lumi.hint.v1")) return;
        window.localStorage.setItem("lumi.hint.v1", "1");
      } catch {
        /* storage blocked — just show the hint */
      }
      showToast(
        touch
          ? "Слева — движение, справа — прыжок и рывок. В воздухе прыгни ещё раз!"
          : "WASD — движение · Пробел — прыжок (дважды в воздухе) · Shift — рывок",
        5600,
      );
    },
    [showToast],
  );

  const commitSave = useCallback((next: SaveData) => {
    saveRef.current = next;
    setSave(next);
    persistLocalSave(next);
    if (cloudTimerRef.current) window.clearTimeout(cloudTimerRef.current);
    cloudTimerRef.current = window.setTimeout(() => {
      void saveCloudSave(saveRef.current);
    }, 800);
  }, []);

  // -------------------------------------------------------------- gameplay flow

  const pauseGame = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || screenRef.current !== "game" || engine.isPaused()) return;
    engine.setPaused(true);
    setPaused(true);
    gameplayStop();
  }, []);

  const resumeGame = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setPaused(false);
    setPaused(false);
    gameplayStart();
  }, []);

  const togglePauseRequest = useCallback(() => {
    if (screenRef.current !== "game") return;
    if (engineRef.current?.isPaused()) resumeGame();
    else pauseGame();
  }, [pauseGame, resumeGame]);

  const handleRunEnd = useCallback(
    (raw: RunResult) => {
      if (screenRef.current !== "game") return;

      const settled = settleRun(raw, saveRef.current);
      if (settled.save !== saveRef.current) commitSave(settled.save);
      resultRef.current = settled.view;
      setResult(settled.view);
      setPaused(false);
      goScreen("result");
      gameplayStop();

      if (raw.mode === "daily") {
        void (async () => {
          await submitLeaderboardScore(settled.save.daily.bestScore);
          const entries = await fetchLeaderboard();
          if (entries) setLeaderboard(entries);
        })();
      }
    },
    [commitSave, goScreen],
  );

  const startRun = useCallback(
    (config: RunConfig) => {
      const engine = engineRef.current;
      if (!engine) return;

      engine.setPaused(false);
      engine.startRun(config);

      runConfigRef.current = config;
      setRunConfig(config);
      resultRef.current = null;
      setResult(null);
      setPaused(false);
      goScreen("game");
      gameplayStart();
      if (config.mode === "daily") showRunHint(isTouch);
    },
    [goScreen, isTouch, showRunHint],
  );

  const returnToMenu = useCallback(() => {
    engineRef.current?.toAttract();
    setPaused(false);
    setResult(null);
    resultRef.current = null;
    runConfigRef.current = null;
    setRunConfig(null);
    goScreen("menu");
    gameplayStop();
  }, [goScreen]);

  const maybeShowInterstitial = useCallback(async () => {
    const now = Date.now();
    if (now - adGateRef.current < AD_COOLDOWN_MS) return;
    adGateRef.current = now;

    const engine = engineRef.current;
    engine?.setPaused(true);
    gameplayStop();
    await showInterstitialAd();
    engine?.setPaused(false);
  }, []);

  const handleNextChapter = useCallback(async () => {
    const view = resultRef.current;
    if (!view || busyRef.current) return;

    busyRef.current = true;
    setBusy(true);
    await maybeShowInterstitial();

    const nextId = view.chapterId + 1;
    if (nextId < TOTAL_CHAPTERS) startRun(makeCampaignConfig(nextId));
    else returnToMenu();

    busyRef.current = false;
    setBusy(false);
  }, [maybeShowInterstitial, returnToMenu, startRun]);

  const handleRetry = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    await maybeShowInterstitial();

    const config = runConfigRef.current;
    if (config) {
      startRun(config.mode === "daily" ? makeDailyConfig() : makeCampaignConfig(config.chapterId));
    }

    busyRef.current = false;
    setBusy(false);
  }, [maybeShowInterstitial, startRun]);

  const handleResultMenu = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    await maybeShowInterstitial();
    returnToMenu();
    busyRef.current = false;
    setBusy(false);
  }, [maybeShowInterstitial, returnToMenu]);

  const handleRevive = useCallback(async () => {
    const view = resultRef.current;
    const engine = engineRef.current;
    if (!view || !engine || !view.canRevive || busyRef.current) return;

    if (view.mode === "campaign") {
      if (!engine.revive()) return;
      setResult(null);
      resultRef.current = null;
      setPaused(false);
      goScreen("game");
      gameplayStart();
      return;
    }

    busyRef.current = true;
    setBusy(true);
    gameplayStop();
    engine.setPaused(true);

    const rewarded = await showRewardedAd();
    engine.setPaused(false);

    if (rewarded && engine.revive()) {
      setResult(null);
      resultRef.current = null;
      setPaused(false);
      goScreen("game");
      gameplayStart();
    } else if (!rewarded) {
      showToast("Не удалось показать рекламу. Попробуй ещё раз.");
    } else {
      showToast("Продолжение уже недоступно.");
    }

    busyRef.current = false;
    setBusy(false);
  }, [goScreen, showToast]);

  const handleDoubleDust = useCallback(async () => {
    const view = resultRef.current;
    const engine = engineRef.current;
    if (!view || view.doubled || view.dustBase <= 0 || busyRef.current) return;

    busyRef.current = true;
    setBusy(true);
    engine?.setPaused(true);

    const rewarded = await showRewardedAd();
    engine?.setPaused(false);

    if (rewarded) {
      const next = applyDoubleDust(view, saveRef.current);
      resultRef.current = next.view;
      commitSave(next.save);
      setResult(next.view);
      showToast("Пыль удвоена!");
    } else {
      showToast("Не удалось показать рекламу. Попробуй ещё раз.");
    }

    busyRef.current = false;
    setBusy(false);
  }, [commitSave, showToast]);

  const handlePlayCampaign = useCallback(() => {
    const highest = Math.min(saveRef.current.unlocked, TOTAL_CHAPTERS - 1);
    startRun(makeCampaignConfig(highest));
  }, [startRun]);

  const handlePlayChapter = useCallback(
    (chapterId: number) => {
      startRun(makeCampaignConfig(chapterId));
    },
    [startRun],
  );

  const handlePlayDaily = useCallback(() => {
    startRun(makeDailyConfig());
  }, [startRun]);

  const handleRestartFromPause = useCallback(() => {
    const config = runConfigRef.current;
    if (!config) return;
    setPaused(false);
    startRun(config.mode === "daily" ? makeDailyConfig() : makeCampaignConfig(config.chapterId));
  }, [startRun]);

  const handleExitFromPause = useCallback(() => {
    engineRef.current?.setPaused(false);
    returnToMenu();
  }, [returnToMenu]);

  const handleGift = useCallback(() => {
    const claimed = claimGift(saveRef.current, todayKeyUTC());
    if (claimed.amount <= 0) return;
    commitSave(claimed.save);
    showToast(`Подарок дня: +${claimed.amount} пыли`);
  }, [commitSave, showToast]);

  const handleToggleSound = useCallback(() => {
    const next: SaveData = {
      ...saveRef.current,
      soundOn: !saveRef.current.soundOn,
      updatedAt: Date.now(),
    };
    commitSave(next);
    const engine = engineRef.current;
    engine?.setSoundEnabled(next.soundOn);
    if (next.soundOn) engine?.unlockAudio();
  }, [commitSave]);

  const handleToggleFullscreen = useCallback(async () => {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const root = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => void;
    };

    try {
      if (document.fullscreenElement || doc.webkitFullscreenElement) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else doc.webkitExitFullscreen?.();
      } else if (root.requestFullscreen) {
        await root.requestFullscreen();
      } else if (root.webkitRequestFullscreen) {
        root.webkitRequestFullscreen();
      } else {
        showToast("Полный экран недоступен в этом браузере");
      }
    } catch {
      showToast("Не удалось включить полный экран");
    }
  }, [showToast]);

  const handleShare = useCallback(async () => {
    const view = resultRef.current;
    if (!view) return;

    const chapter = CHAPTERS[Math.min(view.themeIndex, CHAPTERS.length - 1)] ?? CHAPTERS[0];
    const title = "Луми: Хранитель искр";
    const text =
      view.mode === "daily"
        ? `«Луми: Хранитель искр» — мой результат в вызове дня: ${formatNumber(view.score)} очков и ${formatMeters(view.distance)}. А ты сможешь дальше?`
        : view.win
          ? `Я зажёг маяк в главе «${chapter?.title ?? "Луми"}»! ${formatNumber(view.score)} очков, ${view.stars} из 3 звёзд${view.relicFound ? " и осколок солнца" : ""}. Помоги Луми вернуть солнце!`
          : `Я почти прошёл главу «${chapter?.title ?? "Луми"}» в игре «Луми: Хранитель искр». Попробуй побить мой результат!`;
    const url = window.location.href;

    const nav = navigator as Navigator & {
      share?: (data: { title?: string; text?: string; url?: string }) => Promise<void>;
    };

    try {
      if (typeof nav.share === "function") {
        await nav.share({ title, text, url });
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(`${text} ${url}`);
        showToast("Текст и ссылка скопированы!");
        return;
      }
      window.prompt("Скопируй и поделись результатом:", `${text} ${url}`);
    } catch (error) {
      if ((error as { name?: string } | null)?.name === "AbortError") return;
      try {
        await navigator.clipboard.writeText(`${text} ${url}`);
        showToast("Текст и ссылка скопированы!");
      } catch {
        showToast("Не удалось скопировать текст");
      }
    }
  }, [showToast]);

  // ------------------------------------------------------------- refs & effects

  useEffect(() => {
    onRunEndRef.current = handleRunEnd;
    pauseRequestRef.current = togglePauseRequest;
  }, [handleRunEnd, togglePauseRequest]);

  useEffect(() => {
    const onTouchStart = () => setIsTouch(true);
    window.addEventListener("touchstart", onTouchStart, { once: true, passive: true });
    return () => window.removeEventListener("touchstart", onTouchStart);
  }, []);

  useEffect(() => {
    const onChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      setIsFullscreen(Boolean(document.fullscreenElement ?? doc.webkitFullscreenElement));
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("webkitfullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("webkitfullscreenchange", onChange);
    };
  }, []);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden) {
        if (screenRef.current === "game" && !engineRef.current?.isPaused()) pauseGame();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [pauseGame]);

  useEffect(() => {
    let cancelled = false;
    const host = hostRef.current;
    if (!host) {
      goScreen("error");
      return;
    }

    let engine: GameEngine | null = null;
    try {
      engine = new GameEngine(host, {
        onHud: (nextHud) => {
          if (!cancelled) setHud(nextHud);
        },
        onFinish: (run) => onRunEndRef.current(run),
        onFail: (run) => onRunEndRef.current(run),
        onPauseRequest: () => pauseRequestRef.current(),
      });
      engineRef.current = engine;
      engine.setSoundEnabled(saveRef.current.soundOn);
    } catch (error) {
      console.error("[Lumi] WebGL scene failed to initialise", error);
      if (!cancelled) goScreen("error");
      return;
    }

    const currentEngine = engine;
    const fontsReady: Promise<unknown> = document.fonts
      ? document.fonts.ready.catch(() => undefined)
      : Promise.resolve(undefined);
    const minDelay = new Promise<void>((resolve) => {
      window.setTimeout(resolve, 900);
    });

    void Promise.all([fontsReady, minDelay]).then(() => {
      if (cancelled) return;
      if (screenRef.current === "loading") goScreen("menu");
      bootedRef.current = true;
      notifyLoadingReady();
    });

    void startYandexInit()
      .then(async () => {
        if (cancelled || !isYandex()) return;
        if (bootedRef.current) notifyLoadingReady();

        try {
          const remote = await loadCloudSave();
          const currentScreen = screenRef.current;
          if (
            remote !== null &&
            (currentScreen === "loading" ||
              currentScreen === "menu" ||
              currentScreen === "chapters")
          ) {
            const local = saveRef.current;
            const merged = pickNewerSave(local, remote);
            if (merged !== local) {
              saveRef.current = merged;
              setSave(merged);
              persistLocalSave(merged);
            } else if (local.updatedAt > 0) {
              void saveCloudSave(local);
            }
          } else if (saveRef.current.updatedAt > 0) {
            void saveCloudSave(saveRef.current);
          }

          const entries = await fetchLeaderboard();
          if (!cancelled && entries) setLeaderboard(entries);
        } catch (error) {
          console.warn("[Lumi] Yandex progress sync skipped", error);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      if (cloudTimerRef.current) {
        window.clearTimeout(cloudTimerRef.current);
        cloudTimerRef.current = null;
      }
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      engineRef.current = null;
      currentEngine.dispose();
    };
  }, [goScreen]);

  // ------------------------------------------------------------------- derived

  const mode = runConfig?.mode ?? "campaign";
  let titleLine = "";
  if (runConfig) {
    if (runConfig.mode === "campaign") {
      const chapter = CHAPTERS[runConfig.chapterId] ?? CHAPTERS[0];
      titleLine = `Глава ${chapter.numeral} · ${chapter.title}`;
    } else {
      titleLine = `Вызов дня · ${THEMES[runConfig.themeIndex]?.label ?? "Маршрут"}`;
    }
  }

  const resultChapter = result
    ? result.mode === "campaign"
      ? (CHAPTERS[result.chapterId] ?? CHAPTERS[0])
      : (CHAPTERS[result.themeIndex] ?? CHAPTERS[0])
    : null;
  const nextChapter =
    result && result.mode === "campaign" && result.chapterId + 1 < CHAPTERS.length
      ? (CHAPTERS[result.chapterId + 1] ?? null)
      : null;

  const engine = engineRef.current;

  return (
    <div className="fixed inset-0 select-none overflow-hidden bg-[#0b0620] text-cream">
      <div ref={hostRef} className="game-host" />
      <div className="game-vignette" aria-hidden />
      <div className="game-grain" aria-hidden />

      {screen === "menu" && (
        <MainMenu
          save={save}
          leaderboard={leaderboard}
          isTouch={isTouch}
          isFullscreen={isFullscreen}
          onPlay={handlePlayCampaign}
          onChapters={() => goScreen("chapters")}
          onDaily={handlePlayDaily}
          onGift={handleGift}
          onToggleSound={handleToggleSound}
          onToggleFullscreen={() => {
            void handleToggleFullscreen();
          }}
        />
      )}

      {screen === "chapters" && (
        <ChapterSelect
          save={save}
          onBack={() => goScreen("menu")}
          onPlay={handlePlayChapter}
        />
      )}

      {screen === "game" && engine && (
        <GameHud
          engine={engine}
          hud={hud}
          mode={mode}
          titleLine={titleLine}
          isTouch={isTouch}
          paused={paused}
          soundOn={save.soundOn}
          onPause={pauseGame}
          onResume={resumeGame}
          onRestart={handleRestartFromPause}
          onExit={handleExitFromPause}
          onToggleSound={handleToggleSound}
        />
      )}

      {screen === "result" && result && (
        <ResultScreen
          view={result}
          chapter={resultChapter}
          nextChapter={nextChapter}
          busy={busy}
          onNext={() => {
            void handleNextChapter();
          }}
          onRetry={() => {
            void handleRetry();
          }}
          onMenu={() => {
            void handleResultMenu();
          }}
          onRevive={() => {
            void handleRevive();
          }}
          onDouble={() => {
            void handleDoubleDust();
          }}
          onShare={() => {
            void handleShare();
          }}
        />
      )}

      {screen === "loading" && <LoadingScreen />}
      {screen === "error" && <ErrorScreen onRetry={() => window.location.reload()} />}
      {busy && <AdOverlay />}

      {toast && <Toast key={toast.id} text={toast.text} />}
    </div>
  );
}
