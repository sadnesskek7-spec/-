import { useEffect, useState } from"react";

import { CHAPTERS, THEMES } from"@/game/content";
import {
  formatNumber,
  giftPreview,
  levelInfo,
  makeDailyConfig,
  msUntilDailyReset,
  todayKeyUTC,
  totalStars,
  type SaveData,
} from"@/lib/progress";
import type { LeaderboardEntry } from"@/lib/yandex";
import {
  ArrowRightIcon,
  ArrowUpIcon,
  BoltIcon,
  ClockIcon,
  CloseIcon,
  ExpandIcon,
  GiftIcon,
  HeartIcon,
  InfoIcon,
  MapIcon,
  SoundOffIcon,
  SoundOnIcon,
  SparkIcon,
} from"./icons";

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
      <header className="safe-top relative z-10 flex items-center justify-between gap-3 px-5 sm:px-8 lg:px-12">
        <div className="flex items-center gap-3">
          <SparkIcon className="h-6 w-6 text-honey" aria-hidden />
          <div className="leading-none">
            <div className="font-display text-[16px] font-medium text-cream">Луми</div>
            <div className="mt-1 text-[12px] text-cream/45">Хранитель искр</div>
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

      <main className="safe-bottom relative z-10 flex flex-1 flex-col px-5 pt-6 sm:px-8 lg:px-12 lg:pt-4">
        <div className="flex flex-1 flex-col gap-9 lg:flex-row lg:items-start lg:gap-12">
          {/* ── герой ─────────────────────────────────────────────── */}
          <section className="flex min-w-0 flex-1 flex-col justify-start pt-2 lg:justify-center lg:pt-0">
            <div className="anim-rise max-w-xl">
              <div className="index-label">
                <b>01</b>Ночное путешествие
              </div>

              <h1 className="hero-title mt-4">ЛУМИ</h1>
              <div className="hero-title-outline mt-2.5">Хранитель искр</div>

              <div className="route-line mt-6 max-w-md" />

              <p className="hero-sub mt-5">
                Тьма погасила солнце, и острова утонули в сумерках. Проведи Луми по трём
                мирам, собери искры и зажги Небесный маяк.
              </p>
            </div>

            <div className="anim-rise delay-2 mt-7 flex flex-col gap-3.5 lg:mt-9">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onPlay}
                  className="btn btn-primary btn-lg"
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

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <button
                  type="button"
                  onClick={() => setHowToOpen(true)}
                  className="inline-flex items-center gap-1.5 font-medium text-cream/70 transition hover:text-honey"
                >
                  <InfoIcon className="h-4 w-4" />
                  Как играть
                </button>
                <span className="text-cream/45">
                  Новый маршрут каждый день — вызов дня
                </span>
              </div>
            </div>
          </section>

          {/* ── полевая карта ─────────────────────────────────────── */}
          <aside className="hidden w-[22rem] shrink-0 flex-col gap-4 lg:flex xl:w-[23.5rem]">
            <DailyTicket
              bestScore={dailyBest}
              themeLabel={dailyTheme}
              onPlay={onDaily}
              className="anim-rise delay-2"
            />
            <StatsLedger
              save={save}
              giftAmount={giftAmount}
              onGift={onGift}
              className="anim-rise delay-3"
            />
            {leaderboard && leaderboard.length > 0 && (
              <LeaderboardLedger entries={leaderboard} className="anim-rise delay-4" />
            )}
          </aside>
        </div>

        {/* ── мобильная раскладка ───────────────────────────────── */}
        <div className="mt-8 flex flex-col gap-4 lg:hidden">
          <div className="anim-rise delay-1">
            <DailyTicket bestScore={dailyBest} themeLabel={dailyTheme} onPlay={onDaily} />
          </div>

          <div className="anim-rise delay-2 flex flex-col gap-2.5">
            <button type="button" onClick={onPlay} className="btn btn-primary btn-lg btn-block">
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

          <StatsLedger
            save={save}
            giftAmount={giftAmount}
            onGift={onGift}
            className="anim-rise delay-3"
          />
        </div>
      </main>

      <footer className="relative z-10 px-5 pb-4 text-[11px] font-semibold text-cream/45 sm:px-8 lg:px-12">
        Сохранение — на этом устройстве
      </footer>

      {howToOpen && <HowToModal isTouch={isTouch} onClose={() => setHowToOpen(false)} />}
    </div>
  );
}

// ------------------------------------------------------------- талон дня

function DailyTicket({
  bestScore,
  themeLabel,
  onPlay,
  className ="",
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
  const countdown = `${String(hours).padStart(2,"0")}:${String(minutes).padStart(2,"0")}:${String(seconds).padStart(2,"0")}`;

  return (
    <section className={`ticket ${className}`}>
      <div className="ticket-body">
        <div className="flex items-center justify-between gap-3">
          <span className="index-label">
            <b>02</b>Вызов дня
          </span>
          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium tabular-nums text-honey">
            <ClockIcon className="h-3.5 w-3.5" />
            {countdown}
          </span>
        </div>

        <div className="mt-3 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-[15px] font-medium leading-snug text-cream">
              «{themeLabel}»
            </div>
            <p className="mt-1 text-[13px] leading-snug text-cream/70">
              Бесконечный забег. Маршрут меняется каждый день.
            </p>
          </div>
        </div>

        <div className="route-line mt-4" />

        <div className="mt-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-cream/45">
              {bestScore > 0 ? "Рекорд дня" : "Рекорда пока нет"}
            </div>
            <div className="ticket-number mt-1 text-[1.7rem] leading-none">
              {bestScore > 0 ? formatNumber(bestScore) : "—"}
            </div>
          </div>
          <button type="button" onClick={onPlay} className="btn btn-ghost btn-sm shrink-0">
            Бежать
            <ArrowRightIcon className="h-4 w-4" />
          </button>
        </div>
      </div>
    </section>
  );
}

// ------------------------------------------------------------ ledger статов

function StatsLedger({
  save,
  giftAmount,
  onGift,
  className ="",
}: {
  save: SaveData;
  giftAmount: number | null;
  onGift: () => void;
  className?: string;
}) {
  const level = levelInfo(save.dust);
  const stars = totalStars(save);
  const maxStars = CHAPTERS.length * 3;

  return (
    <section className={`panel px-4 py-4 sm:px-5 ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <span className="index-label">
          <b>03</b>Хранитель
        </span>
      </div>

      <div className="mt-2.5 flex items-baseline justify-between gap-2">
        <span className="text-[15px] font-medium text-cream">
          Уровень {level.level}
        </span>
        <span className="text-[12px] font-medium text-cream/70">{level.title}</span>
      </div>

      <div className="mt-2.5 h-1.5 overflow-hidden rounded-sm bg-white/10">
        <div
          className="h-full origin-left bg-honey transition-transform duration-500"
          style={{ transform: `scaleX(${level.progress})` }}
        />
      </div>
      <div className="mt-1.5 text-[11px] font-semibold text-cream/45">
        {level.nextAt !== null
          ? `До следующего уровня: ${formatNumber(level.nextAt - save.dust)} пыли`
          : "Максимальный уровень"}
      </div>

      <div className="ledger mt-3">
        <div className="ledger-row">
          <span className="ledger-label">Пыль</span>
          <span className="ledger-value ledger-value-gold">{formatNumber(save.dust)}</span>
        </div>
        <div className="ledger-row">
          <span className="ledger-label">Звёзды глав</span>
          <span className="ledger-value">
            {stars} / {maxStars}
          </span>
        </div>
        {save.gift.streak > 0 && (
          <div className="ledger-row">
            <span className="ledger-label">Серия дней</span>
            <span className="ledger-value">{save.gift.streak}</span>
          </div>
        )}
      </div>

      {giftAmount !== null && (
        <button type="button" onClick={onGift} className="btn btn-primary btn-sm btn-block mt-3">
          <GiftIcon className="h-4 w-4" />
          Подарок дня: +{giftAmount} пыли
        </button>
      )}
    </section>
  );
}

// ---------------------------------------------------------- ledger рейтинга

function LeaderboardLedger({
  entries,
  className ="",
}: {
  entries: LeaderboardEntry[];
  className?: string;
}) {
  return (
    <section className={`panel px-4 py-4 sm:px-5 ${className}`}>
      <div className="flex items-center gap-2">
        <span className="index-label">
          <b>04</b>Рейтинг
        </span>
      </div>

      <ol className="ledger mt-2">
        {entries.slice(0, 5).map((entry) => (
          <li key={`${entry.rank}-${entry.name}`} className="ledger-row gap-2">
            <span
              className={`w-6 shrink-0 text-[12px] font-medium tabular-nums ${
                entry.rank <= 3 ? "text-honey" : "text-cream/45"
              }`}
            >
              {entry.rank}
            </span>
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-cream">
              {entry.name}
            </span>
            <span className="ledger-value text-[13px]">{formatNumber(entry.score)}</span>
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
    tint: "text-honey",
    title: "Зажги маяк",
    text: "Золотая тропа ведёт к маяку. На сиреневой можно найти осколок солнца.",
  },
  {
    icon: SparkIcon,
    tint: "text-coral",
    title: "Собирай искры",
    text: "Искры указывают путь и множат счёт. Серия искр подряд даёт множитель до ×5.",
  },
  {
    icon: ArrowUpIcon,
    tint: "text-mint",
    title: "Прыгай дважды",
    text: "В воздухе нажми прыжок ещё раз. Рывок проносит над пропастью и разгоняет теней.",
  },
  {
    icon: HeartIcon,
    tint: "text-rose",
    title: "Береги сердца",
    text: "Падение или встреча с тенью отнимают сердце. Зажжённый фонарь станет точкой возврата.",
  },
];

function HowToModal({ isTouch, onClose }: { isTouch: boolean; onClose: () => void }) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key ==="Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="howto-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="hero-kicker">Шпаргалка</div>
            <h2 id="howto-title" className="mt-1.5 text-xl font-medium sm:text-2xl">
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

        <div className="route-line mt-4" />

        <p className="mt-4 text-sm leading-relaxed text-cream/70">
          Луми — маленький хранитель искр. Тьма разбросала его огонь по островам, и только ты
          можешь вернуть свет.
        </p>

        <ul className="mt-4 grid gap-3.5">
          {HOW_TO_STEPS.map((step) => (
            <li key={step.title} className="flex items-start gap-3">
              <span
                className={`grid h-9 w-9 shrink-0 place-items-center rounded-md border border-white/10 bg-white/[0.05] ${step.tint}`}
              >
                <step.icon className="h-4.5 w-4.5" />
              </span>
              <div className="min-w-0">
                <div className="text-[14px] font-medium">{step.title}</div>
                <p className="mt-0.5 text-[13px] leading-relaxed text-cream/70">{step.text}</p>
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-4 rounded-md border border-white/10 bg-white/[0.04] p-3.5">
          <div className="flex items-center gap-2 text-[11px] font-medium text-honey">
            <BoltIcon className="h-4 w-4" />
            Управление
          </div>
          {isTouch ? (
            <p className="mt-2 text-[13px] leading-relaxed text-cream">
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

        <button type="button" className="btn btn-primary btn-lg btn-block mt-5" onClick={onClose}>
          Понятно, вперёд
        </button>
      </div>
    </div>
  );
}
