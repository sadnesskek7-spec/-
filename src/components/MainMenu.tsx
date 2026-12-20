import { useEffect, useState } from "react";

import { CHAPTERS, THEMES } from "@/game/content";
import {
  formatNumber,
  giftPreview,
  levelInfo,
  makeDailyConfig,
  msUntilDailyReset,
  todayKeyUTC,
  totalStars,
  type SaveData,
} from "@/lib/progress";
import type { LeaderboardEntry } from "@/lib/yandex";
import {
  ArrowRightIcon,
  ArrowUpIcon,
  BoltIcon,
  CalendarIcon,
  ClockIcon,
  CloseIcon,
  DustIcon,
  ExpandIcon,
  GiftIcon,
  HeartIcon,
  InfoIcon,
  MapIcon,
  SoundOffIcon,
  SoundOnIcon,
  SparkIcon,
  TrophyIcon,
} from "./icons";

export interface MainMenuProps {
  save: SaveData;
  leaderboard: LeaderboardEntry[] | null;
  isTouch: boolean;
  isFullscreen: boolean;
  onPlay: () => void;
  onChapters: () => void;
  onDaily: () => void;
  onGift: () => void;
  onToggleSound: () => void;
  onToggleFullscreen: () => void;
}

const DECOR_SPARKS = [
  { left: "8%", top: "24%", size: 20, color: "text-honey/80", slow: false, desktopOnly: true },
  { left: "43%", top: "15%", size: 14, color: "text-cream/60", slow: true, desktopOnly: true },
  { left: "55%", top: "34%", size: 10, color: "text-honey/60", slow: false, desktopOnly: false },
  { left: "24%", top: "58%", size: 12, color: "text-mint/70", slow: true, desktopOnly: true },
  { left: "70%", top: "18%", size: 22, color: "text-coral/70", slow: false, desktopOnly: true },
  { left: "90%", top: "62%", size: 14, color: "text-honey/60", slow: true, desktopOnly: false },
];

export function MainMenu({
  save,
  leaderboard,
  isTouch,
  isFullscreen,
  onPlay,
  onChapters,
  onDaily,
  onGift,
  onToggleSound,
  onToggleFullscreen,
}: MainMenuProps) {
  const [howToOpen, setHowToOpen] = useState(false);

  const wins = CHAPTERS.map((chapter) => save.chapters[String(chapter.id)]?.wins ?? 0);
  const anyWins = wins.some((count) => count > 0);
  const allDone = wins.every((count) => count > 0);
  const primaryLabel = allDone ? "Играть снова" : anyWins ? "Продолжить путь" : "Начать путь";

  const dayKey = todayKeyUTC();
  const giftAmount = giftPreview(save, dayKey);
  const dailyBest = save.daily.day === dayKey ? save.daily.bestScore : 0;
  const dailyTheme = THEMES[makeDailyConfig().themeIndex]?.label ?? THEMES[0].label;

  return (
    <div className="menu-overlay anim-fade">
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        {DECOR_SPARKS.map((spark, index) => (
          <SparkIcon
            key={index}
            className={`absolute ${spark.color} ${spark.slow ? "twinkle-slow" : "twinkle"} ${
              spark.desktopOnly ? "hidden lg:block" : ""
            }`}
            style={{
              left: spark.left,
              top: spark.top,
              width: spark.size,
              height: spark.size,
            }}
          />
        ))}
      </div>

      <header className="safe-top relative z-10 flex items-center justify-between gap-3 px-5 sm:px-8 lg:px-12">
        <div className="flex items-center gap-2.5">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-honey/15 text-honey ring-1 ring-honey/30 shadow-[0_12px_30px_-12px_rgba(255,180,80,0.8)]">
            <SparkIcon className="h-5 w-5" />
          </span>
          <div className="leading-none">
            <div className="font-display text-[10px] font-bold uppercase tracking-[0.24em] text-cream/90">
              Хранитель искр
            </div>
            <div className="mt-1.5 text-[11px] font-semibold tracking-wide text-cream/50">
              3D-приключение
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            className="icon-btn"
            aria-label={save.soundOn ? "Выключить звук" : "Включить звук"}
            aria-pressed={save.soundOn}
            onClick={onToggleSound}
          >
            {save.soundOn ? (
              <SoundOnIcon className="h-5 w-5" />
            ) : (
              <SoundOffIcon className="h-5 w-5" />
            )}
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label={isFullscreen ? "Выйти из полноэкранного режима" : "На весь экран"}
            onClick={onToggleFullscreen}
          >
            <ExpandIcon className="h-5 w-5" />
          </button>
        </div>
      </header>

      <main className="safe-bottom relative z-10 flex flex-1 flex-col px-5 pt-5 sm:px-8 lg:px-12 lg:pt-3">
        <div className="flex flex-1 flex-col lg:flex-row lg:items-end lg:gap-10">
          <section className="flex min-w-0 flex-1 flex-col justify-start pt-1 lg:justify-end lg:pb-2">
            <div className="anim-rise max-w-xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="stat-pill border-honey/25 bg-honey/10 text-honey">
                  <SparkIcon className="h-3.5 w-3.5" />
                  3D-приключение
                </span>
                <span className="stat-pill hidden sm:inline-flex">
                  <HeartIcon className="h-3.5 w-3.5 text-rose" />
                  3 главы
                </span>
                <span className="stat-pill hidden md:inline-flex">
                  <TrophyIcon className="h-3.5 w-3.5 text-honey" />
                  вызов дня
                </span>
              </div>

              <h1 className="hero-title mt-3.5 pl-1 sm:mt-4">ЛУМИ</h1>
              <div className="hero-sub mt-2 pl-1.5">Хранитель искр</div>

              <p className="hero-para mt-4 max-w-md text-[0.94rem] leading-relaxed text-cream/75 sm:text-base">
                Тьма погасила солнце, и острова утонули в сумерках. Проведи Луми по трём
                мирам, собери искры и зажги Небесный маяк.
              </p>
            </div>

            <div className="anim-rise delay-2 mt-7 hidden lg:flex lg:flex-col lg:gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onPlay}
                  className="btn btn-primary btn-lg pl-7 pr-7"
                >
                  <SparkIcon className="h-5 w-5" />
                  <span>{primaryLabel}</span>
                  <ArrowRightIcon className="h-5 w-5" />
                </button>
                <button type="button" onClick={onChapters} className="btn btn-ghost btn-lg">
                  <MapIcon className="h-[1.15rem] w-[1.15rem]" />
                  Все главы
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-cream/55">
                <button
                  type="button"
                  onClick={() => setHowToOpen(true)}
                  className="inline-flex items-center gap-1.5 font-bold text-cream/75 transition hover:text-cream"
                >
                  <InfoIcon className="h-4 w-4" />
                  Как играть
                </button>
                <span className="text-cream/25">·</span>
                <span>Бесконечный забег каждый день</span>
              </div>
            </div>
          </section>

          <aside className="hidden w-[21.5rem] shrink-0 flex-col gap-4 lg:flex xl:w-[23rem]">
            <DailyCard
              bestScore={dailyBest}
              themeLabel={dailyTheme}
              onPlay={onDaily}
              className="anim-rise delay-2"
            />
            <StatsCard
              save={save}
              giftAmount={giftAmount}
              onGift={onGift}
              className="anim-rise delay-3"
            />
            {leaderboard && leaderboard.length > 0 && (
              <LeaderboardCard entries={leaderboard} className="anim-rise delay-4" />
            )}
          </aside>
        </div>

        <div className="mt-5 flex flex-col gap-3 lg:hidden">
          <div className="anim-rise delay-1">
            <DailyCard bestScore={dailyBest} themeLabel={dailyTheme} onPlay={onDaily} />
          </div>

          <div className="anim-rise delay-2 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onPlay}
              className="btn btn-primary btn-lg btn-block"
            >
              <SparkIcon className="h-5 w-5" />
              <span>{primaryLabel}</span>
              <ArrowRightIcon className="h-5 w-5" />
            </button>
            <div className="grid grid-cols-2 gap-2.5">
              <button type="button" onClick={onChapters} className="btn btn-ghost">
                <MapIcon className="h-[1.15rem] w-[1.15rem]" />
                Все главы
              </button>
              <button type="button" onClick={() => setHowToOpen(true)} className="btn btn-ghost">
                <InfoIcon className="h-[1.15rem] w-[1.15rem]" />
                Как играть
              </button>
            </div>
          </div>

          <StatsCard
            save={save}
            giftAmount={giftAmount}
            onGift={onGift}
            className="anim-rise delay-3"
            compact
          />
        </div>
      </main>

      {howToOpen && <HowToModal isTouch={isTouch} onClose={() => setHowToOpen(false)} />}
    </div>
  );
}

// ----------------------------------------------------------------- daily card

function DailyCard({
  bestScore,
  themeLabel,
  onPlay,
  className = "",
}: {
  bestScore: number;
  themeLabel: string;
  onPlay: () => void;
  className?: string;
}) {
  const [remaining, setRemaining] = useState(() => msUntilDailyReset());

  useEffect(() => {
    const id = window.setInterval(() => setRemaining(msUntilDailyReset()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const hours = Math.floor(remaining / 3_600_000);
  const minutes = Math.floor((remaining % 3_600_000) / 60_000);
  const seconds = Math.floor((remaining % 60_000) / 1000);
  const countdown = `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;

  return (
    <section className={`glass relative overflow-hidden rounded-[1.75rem] p-4 sm:p-5 ${className}`}>
      <div
        aria-hidden
        className="absolute -right-12 -top-16 h-44 w-44 rounded-full bg-[radial-gradient(circle,rgba(255,211,107,0.36),rgba(255,211,107,0)_65%)]"
      />
      <div className="relative flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-honey to-coral text-ink shadow-[0_14px_30px_-12px_rgba(255,170,80,0.9)]">
          <CalendarIcon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-[10px] font-bold uppercase tracking-[0.2em] text-honey/90">
              Вызов дня
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold tabular-nums text-cream/55">
              <ClockIcon className="h-3.5 w-3.5" />
              {countdown}
            </span>
          </div>
          <div className="mt-1 text-[1.02rem] font-extrabold leading-snug">
            Один маршрут — для всех
          </div>
          <p className="mt-1 text-[12.5px] leading-snug text-cream/65">
            Бесконечный забег в теме «{themeLabel}». Новый маршрут — каждый день.
          </p>
        </div>
      </div>
      <div className="relative mt-3.5 flex items-center justify-between gap-3 border-t border-white/10 pt-3">
        <span className="min-w-0 text-[12px] leading-snug text-cream/60">
          {bestScore > 0 ? (
            <>
              Рекорд дня:{" "}
              <b className="font-extrabold tabular-nums text-cream">{formatNumber(bestScore)}</b>
            </>
          ) : (
            "Сегодня ещё нет рекорда"
          )}
        </span>
        <button type="button" onClick={onPlay} className="btn btn-mint btn-sm shrink-0">
          Бежать
          <ArrowRightIcon className="h-4 w-4" />
        </button>
      </div>
    </section>
  );
}

// ----------------------------------------------------------------- stats card

function StatsCard({
  save,
  giftAmount,
  onGift,
  className = "",
  compact = false,
}: {
  save: SaveData;
  giftAmount: number | null;
  onGift: () => void;
  className?: string;
  compact?: boolean;
}) {
  const level = levelInfo(save.dust);
  const stars = totalStars(save);
  const maxStars = CHAPTERS.length * 3;

  return (
    <section className={`glass rounded-[1.75rem] p-4 sm:p-5 ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="font-display text-[10px] font-bold uppercase tracking-[0.2em] text-cream/45">
            Хранитель
          </div>
          <div className="mt-1 truncate text-[15px] font-extrabold leading-tight sm:text-base">
            Уровень {level.level} · {level.title}
          </div>
        </div>
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-cream/10 text-honey ring-1 ring-white/10">
          <DustIcon className="h-5 w-5" />
        </div>
      </div>

      <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-gradient-to-r from-honey via-coral to-rose transition-[width] duration-700"
          style={{ width: `${Math.round(level.progress * 100)}%` }}
        />
      </div>
      <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-cream/45">
        <span>
          {level.nextAt !== null
            ? `До следующего уровня: ${formatNumber(level.nextAt - save.dust)} пыли`
            : "Максимальный уровень"}
        </span>
        {giftAmount === null && save.gift.streak > 0 && (
          <span className="shrink-0">серия: {save.gift.streak} дн.</span>
        )}
      </div>

      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        <span className="stat-pill">
          <DustIcon className="h-3.5 w-3.5 text-honey" />
          {formatNumber(save.dust)} пыли
        </span>
        <span className="stat-pill">
          <SparkIcon className="h-3.5 w-3.5 text-honey" filled={false} />
          {stars}/{maxStars} звёзд глав
        </span>
        {giftAmount !== null && (
          <button
            type="button"
            onClick={onGift}
            className={`btn btn-primary btn-sm ${compact ? "w-full" : "w-full"}`}
          >
            <GiftIcon className="h-4 w-4" />
            Подарок дня: +{giftAmount} пыли
          </button>
        )}
      </div>
    </section>
  );
}

// ----------------------------------------------------------- leaderboard card

function LeaderboardCard({
  entries,
  className = "",
}: {
  entries: LeaderboardEntry[];
  className?: string;
}) {
  return (
    <section className={`glass rounded-[1.75rem] p-4 sm:p-5 ${className}`}>
      <div className="flex items-center gap-2 font-display text-[10px] font-bold uppercase tracking-[0.2em] text-cream/45">
        <TrophyIcon className="h-4 w-4 text-honey" />
        Рейтинг игроков
      </div>
      <ol className="mt-3 space-y-1.5">
        {entries.slice(0, 5).map((entry) => (
          <li
            key={`${entry.rank}-${entry.name}`}
            className="flex items-center gap-3 rounded-xl px-1.5 py-1 text-sm"
          >
            <span
              className={`grid h-6 w-6 shrink-0 place-items-center rounded-lg text-[11px] font-extrabold ${
                entry.rank <= 3 ? "bg-honey/20 text-honey" : "bg-white/[0.07] text-cream/55"
              }`}
            >
              {entry.rank}
            </span>
            <span className="min-w-0 flex-1 truncate text-cream/80">{entry.name}</span>
            <span className="shrink-0 font-extrabold tabular-nums text-cream">
              {formatNumber(entry.score)}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

// --------------------------------------------------------------- how-to modal

const HOW_TO_STEPS = [
  {
    icon: SparkIcon,
    tint: "bg-honey/15 text-honey",
    title: "Зажги маяк",
    text: "Золотая тропа ведёт к маяку. На сиреневой можно найти осколок солнца.",
  },
  {
    icon: SparkIcon,
    tint: "bg-coral/15 text-coral",
    title: "Собирай искры",
    text: "Искры указывают путь и множат счёт. Серия искр подряд даёт множитель до ×5.",
  },
  {
    icon: ArrowUpIcon,
    tint: "bg-mint/15 text-mint",
    title: "Прыгай дважды",
    text: "В воздухе нажми прыжок ещё раз. Рывок проносит над пропастью и разгоняет теней.",
  },
  {
    icon: HeartIcon,
    tint: "bg-rose/15 text-rose",
    title: "Береги сердца",
    text: "Падение или встреча с тенью отнимают сердце. Зажжённый фонарь станет точкой возврата.",
  },
];

function HowToModal({ isTouch, onClose }: { isTouch: boolean; onClose: () => void }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-panel glass"
        role="dialog"
        aria-modal="true"
        aria-labelledby="howto-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="hero-kicker">Шпаргалка</div>
            <h2
              id="howto-title"
              className="mt-1.5 font-display text-xl font-bold sm:text-2xl"
            >
              Как играть
            </h2>
          </div>
          <button
            type="button"
            className="icon-btn !h-9 !w-9"
            aria-label="Закрыть"
            onClick={onClose}
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-cream/70">
          Луми — маленький хранитель искр. Тьма разбросала его огонь по островам, и только ты
          можешь вернуть свет.
        </p>

        <ul className="mt-4 space-y-3">
          {HOW_TO_STEPS.map((step) => (
            <li key={step.title} className="flex items-start gap-3">
              <span
                className={`grid h-10 w-10 shrink-0 place-items-center rounded-2xl ${step.tint}`}
              >
                <step.icon className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-extrabold">{step.title}</div>
                <p className="mt-0.5 text-[12.5px] leading-relaxed text-cream/65">{step.text}</p>
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.05] p-3.5">
          <div className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[0.18em] text-honey/85">
            <BoltIcon className="h-4 w-4" />
            Управление
          </div>
          {isTouch ? (
            <p className="mt-2 text-[13px] leading-relaxed text-cream/75">
              Слева — джойстик для бега. Справа — большая кнопка прыжка (в воздухе она делает
              второй прыжок) и кнопка рывка.
            </p>
          ) : (
            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] text-cream/70">
              <span className="inline-flex items-center gap-1.5">
                <span className="keycap">W</span>
                <span className="keycap">A</span>
                <span className="keycap">S</span>
                <span className="keycap">D</span>
                бег
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="keycap">Пробел</span>
                прыжок ×2
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="keycap">Shift</span>
                рывок
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="keycap">Esc</span>
                пауза
              </span>
            </div>
          )}
        </div>

        <button
          type="button"
          className="btn btn-primary btn-lg btn-block mt-5"
          onClick={onClose}
        >
          Понятно, вперёд!
        </button>
      </div>
    </div>
  );
}
