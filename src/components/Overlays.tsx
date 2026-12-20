import { CHAPTERS, type Chapter } from "@/game/content";
import { CAMPAIGN_OVERVIEW } from "@/game/campaign";
import {
  COURSE_REVISION,
  RELIC_DUST,
  formatMeters,
  formatNumber,
  formatTime,
  totalStars,
  type ResultView,
  type SaveData,
} from "@/lib/progress";
import { CoursePreview } from "./CoursePreview";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  DustIcon,
  GiftIcon,
  LockIcon,
  PlayIcon,
  RelicIcon,
  RestartIcon,
  ShareIcon,
  SparkIcon,
  TrophyIcon,
} from "./icons";

// ---------------------------------------------------------------- loading

export function LoadingScreen() {
  return (
    <div className="loading-screen" role="status" aria-live="polite">
      <div className="floating">
        <span
          aria-hidden
          className="grid h-20 w-20 place-items-center rounded-md border border-honey/40 bg-honey/10 text-honey shadow-[0_0_60px_-12px_rgba(255,190,90,0.55)]"
        >
          <SparkIcon className="h-9 w-9" />
        </span>
      </div>

      <div className="mt-7 font-display text-4xl font-extrabold tracking-[-0.04em] text-cream">
        ЛУМИ
      </div>
      <div className="hero-title-outline mt-2 text-[0.8rem]">Хранитель искр</div>

      <div className="loading-track mt-9" />
      <p className="mt-5 text-[10.5px] font-bold uppercase tracking-[0.22em] text-cream/45">
        Зажигаем искры…
      </p>

      <p className="absolute bottom-[max(1.5rem,env(safe-area-inset-bottom))] left-0 right-0 px-6 text-center text-xs leading-relaxed text-cream/45">
        Совет: в воздухе можно прыгнуть ещё раз.
        <br />
        А рывок помогает перелететь широкую пропасть.
      </p>
    </div>
  );
}

// ------------------------------------------------------------------ error

export function ErrorScreen({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="absolute inset-0 z-[85] flex items-center justify-center bg-[radial-gradient(90%_70%_at_50%_28%,#2f1b6d_0%,#140a2e_58%,#090417_100%)] p-6 text-center">
      <div className="panel panel-marked max-w-md px-6 py-7">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-md border border-honey/40 bg-honey/10 text-honey">
          <SparkIcon className="h-6 w-6" />
        </span>
        <h1 className="mt-5 font-display text-2xl font-semibold leading-tight sm:text-3xl">
          Искра пока не зажглась
        </h1>
        <div className="route-line mx-auto mt-4 w-24" />
        <p className="mt-4 text-sm leading-relaxed text-cream/60">
          Не удалось запустить 3D-сцену. Проверь, включён ли WebGL и аппаратное ускорение
          в браузере, и попробуй открыть игру заново.
        </p>
        <button type="button" className="btn btn-primary btn-lg mt-6" onClick={onRetry}>
          <RestartIcon className="h-5 w-5" />
          Попробовать снова
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ toast

export function Toast({ text }: { text: string }) {
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-[95] flex justify-center px-4"
    >
      <div className="anim-rise panel max-w-[min(100%,26rem)] px-4 py-2.5 text-center text-[13px] font-bold leading-snug shadow-2xl">
        {text}
      </div>
    </div>
  );
}

// --------------------------------------------------------------- ad overlay

export function AdOverlay({ label = "Готовим награду…" }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="absolute inset-0 z-[92] flex items-center justify-center bg-ink/75 px-6 backdrop-blur-md"
    >
      <div className="panel panel-marked px-6 py-5 text-center">
        <span
          aria-hidden
          className="mx-auto block h-7 w-7 animate-spin rounded-[3px] border-2 border-white/15 border-t-honey"
        />
        <p className="mt-3.5 text-sm font-extrabold">{label}</p>
        <p className="mt-1 text-[11px] text-cream/45">Держим искру тёплой</p>
      </div>
    </div>
  );
}

// ------------------------------------------------------------- chapter select

export interface ChapterSelectProps {
  save: SaveData;
  onBack: () => void;
  onPlay: (chapterId: number) => void;
}

export function ChapterSelect({ save, onBack, onPlay }: ChapterSelectProps) {
  const stars = totalStars(save);
  const maxStars = CHAPTERS.length * 3;
  const relics = Object.values(save.chapters).filter((chapter) => chapter.relic).length;

  return (
    <div
      className="anim-fade overlay-scroll absolute inset-0 z-20 text-cream"
      style={{
        background:
          "radial-gradient(110% 85% at 12% 0%, #2c1966 0%, rgba(13,7,34,0.96) 46%, #0b0620 100%)",
      }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute -right-24 top-10 h-72 w-72 rounded-full bg-[#ff8d64]/12 blur-3xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -left-24 bottom-0 h-80 w-80 rounded-full bg-[#5b6bff]/12 blur-3xl"
      />

      <div className="relative mx-auto flex min-h-full w-full max-w-6xl flex-col px-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] sm:px-8">
        <header className="flex items-center justify-between gap-4">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onBack}>
            <ArrowLeftIcon className="h-4 w-4" />
            Назад
          </button>
          <div className="text-right">
            <div className="index-label">Путь Луми</div>
            <div className="mt-1.5 font-display text-[11px] font-semibold tabular-nums text-cream/60">
              {stars}/{maxStars} звёзд · {relics}/{CHAPTERS.length} осколков
            </div>
          </div>
        </header>

        <div className="mt-7 flex flex-wrap items-end justify-between gap-3 sm:mt-9">
          <div>
            <div className="index-label">
              <b>02</b>Маршрут
            </div>
            <h2 className="mt-2.5 font-display text-[2rem] font-extrabold leading-none tracking-[-0.03em] sm:text-4xl">
              Главы
            </h2>
          </div>
          <p className="max-w-xs text-[12.5px] leading-relaxed text-cream/50">
            Золотая тропа ведёт к маякам. Сверни на сиреневую, если хочешь найти осколок солнца.
          </p>
        </div>

        <div className="route-line mt-5" />

        <div className="mt-5 grid gap-3.5 sm:gap-4 md:grid-cols-3">
          {CHAPTERS.map((chapter) => {
            const record = save.chapters[String(chapter.id)];
            const unlocked = chapter.id <= save.unlocked;
            const wins = record?.wins ?? 0;
            const chapterStars = record?.stars ?? 0;
            const bestScore = record?.courseRevision === COURSE_REVISION ? record.bestScore : 0;
            const overview = CAMPAIGN_OVERVIEW[chapter.id];
            const prevChapter = chapter.id > 0 ? (CHAPTERS[chapter.id - 1] ?? null) : null;

            return (
              <article
                key={chapter.id}
                data-locked={!unlocked}
                className={`chapter-card anim-rise delay-${Math.min(4, chapter.id + 1)} ${
                  unlocked && chapter.id === save.unlocked ? "border-honey/50" : ""
                }`}
              >
                <div className="grid h-full grid-cols-[7.4rem_1fr] md:flex md:flex-col">
                  <div className="relative min-h-[11.5rem] md:h-40 md:min-h-0">
                    <CoursePreview chapter={chapter} className="absolute inset-0" />
                    <span
                      aria-hidden
                      className="chapter-numeral absolute bottom-1.5 left-2.5 z-10 [-webkit-text-stroke:1.5px_rgba(255,244,226,0.9)]"
                    >
                      {String(chapter.id + 1).padStart(2, "0")}
                    </span>
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col p-3.5 sm:p-4">
                    <div className="flex items-center gap-2">
                      <span
                        className="font-display text-[10px] font-semibold uppercase tracking-[0.18em]"
                        style={{ color: chapter.accent }}
                      >
                        Глава {chapter.numeral}
                      </span>
                      {unlocked ? (
                        chapterStars > 0 ? (
                          <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-extrabold text-honey">
                            <SparkIcon className="h-3.5 w-3.5" />
                            {chapterStars}/3
                          </span>
                        ) : null
                      ) : (
                        <span className="ml-auto inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-cream/40">
                          <LockIcon className="h-3.5 w-3.5" />
                          закрыто
                        </span>
                      )}
                    </div>

                    <h3 className="mt-1.5 font-display text-[15px] font-semibold leading-snug sm:text-[1.05rem]">
                      {chapter.title}
                    </h3>
                    <div className="mt-0.5 text-[11.5px] font-semibold text-cream/45">
                      {chapter.tagline}
                    </div>
                    <p className="mt-2 hidden text-[12.5px] leading-relaxed text-cream/65 lg:block">
                      {overview.description}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-cream/65">
                      <span>{overview.stops - 1} путевых фонаря</span>
                      <span className={`inline-flex items-center gap-1 ${record?.relic ? "text-violet" : ""}`}>
                        <RelicIcon className="h-3.5 w-3.5" />
                        {record?.relic ? "Осколок найден" : "Тайный осколок"}
                      </span>
                    </div>

                    <div className="mt-3.5 flex-1" />

                    {unlocked ? (
                      <>
                        <button
                          type="button"
                          className="btn btn-primary btn-block"
                          onClick={() => onPlay(chapter.id)}
                        >
                          <PlayIcon className="h-4 w-4" />
                          {wins > 0 ? "Играть снова" : "Играть"}
                        </button>
                        {bestScore > 0 && (
                          <p className="mt-2 text-center text-[11px] tabular-nums text-cream/50">
                            Лучший счёт: {formatNumber(bestScore)}
                          </p>
                        )}
                      </>
                    ) : (
                      <>
                        <button type="button" disabled className="btn btn-quiet btn-block">
                          <LockIcon className="h-4 w-4" />
                          Закрыто
                        </button>
                        <p className="mt-2 text-[11px] leading-snug text-cream/40">
                          Пройди «{prevChapter?.title ?? "предыдущую главу"}», чтобы открыть.
                        </p>
                      </>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        <p className="mt-6 text-center text-[11.5px] leading-relaxed text-cream/50">
          Три звезды даёт глава, в которой собрано не меньше 70% искр и не потеряно ни одного
          сердца.
        </p>
      </div>
    </div>
  );
}

// --------------------------------------------------------------- result screen

export interface ResultScreenProps {
  view: ResultView;
  chapter: Chapter | null;
  nextChapter: Chapter | null;
  busy: boolean;
  onNext: () => void;
  onRetry: () => void;
  onMenu: () => void;
  onRevive: () => void;
  onDouble: () => void;
  onShare: () => void;
}

export function ResultScreen({
  view,
  chapter,
  nextChapter,
  busy,
  onNext,
  onRetry,
  onMenu,
  onRevive,
  onDouble,
  onShare,
}: ResultScreenProps) {
  const isDaily = view.mode === "daily";
  const won = view.win;
  const isFinalChapter = !isDaily && view.chapterId === CHAPTERS.length - 1;

  const heading = won
    ? isFinalChapter
      ? "Солнце вернулось!"
      : "Маяк зажжён!"
    : isDaily
      ? "Забег окончен"
      : "Почти получилось!";

  const kicker = isDaily
    ? "Вызов дня"
    : `Глава ${chapter?.numeral ?? ""} · ${chapter?.title ?? ""}`;

  const subtitle = won
    ? isFinalChapter
      ? "Небесный маяк горит, и первые лучи солнца касаются островов. Луми справился."
      : "Ещё один маяк зажжён, и тьма отступает. Луми стал ближе к солнцу."
    : isDaily
      ? `Ты прошёл ${formatMeters(view.distance)}. В следующий раз — дальше!`
      : "Тьма оказалась сильнее в этот раз. Но у Луми ещё есть искра — попробуй ещё раз.";

  const showNext = won && !isDaily && !!nextChapter;
  const showRevive = !won && view.canRevive;
  const freeContinue = showRevive && !isDaily;

  const tiles = isDaily
    ? [
        { label: "Дистанция", value: formatMeters(view.distance) },
        { label: "Искры", value: formatNumber(view.sparks) },
        { label: "Время", value: formatTime(view.time) },
        { label: "Счёт", value: formatNumber(view.score) },
      ]
    : [
        {
          label: "Искры",
          value:
            view.totalSparks > 0 ? `${view.sparks} / ${view.totalSparks}` : formatNumber(view.sparks),
        },
        { label: "Время", value: formatTime(view.time) },
        { label: "Счёт", value: formatNumber(view.score) },
        { label: "Сердца", value: `${view.heartsLeft} / 3` },
      ];

  const primary = showNext
    ? { label: "Следующая глава", icon: <ArrowRightIcon className="h-5 w-5" />, action: onNext }
    : showRevive
      ? {
          label: freeContinue ? "Продолжить от фонаря" : "Продолжить с рекламой",
          icon: <PlayIcon className="h-4 w-4" />,
          action: onRevive,
        }
      : won
        ? { label: "На главную", icon: null, action: onMenu }
        : {
            label: isDaily ? "Ещё забег" : "Попробовать снова",
            icon: <RestartIcon className="h-5 w-5" />,
            action: onRetry,
          };

  const retryLabel = isDaily
    ? "Начать заново"
    : won
      ? "Пройти ещё раз"
      : "Начать главу заново";

  return (
    <div className="result-overlay overlay-scroll anim-fade absolute inset-0 z-40 flex items-start justify-center px-4 pb-[max(1.75rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] sm:items-center sm:px-6">
      <div className="relative w-full max-w-3xl">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-16 left-1/2 h-56 w-56 -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(255,211,107,0.25),rgba(255,211,107,0)_68%)] blur-2xl"
        />

        <div className="anim-rise relative flex flex-col items-center text-center">
          <div
            className={`grid h-12 w-12 place-items-center rounded-md border ${
              won ? "border-honey/45 bg-honey/12 text-honey" : "border-white/10 bg-white/[0.05] text-cream/70"
            }`}
          >
            <SparkIcon className="h-6 w-6" filled={won} />
          </div>

          <div className="hero-kicker mt-4">{kicker}</div>
          <h2
            className={`mt-2.5 max-w-[20ch] font-display text-[1.9rem] font-extrabold leading-[1.05] tracking-[-0.03em] text-balance sm:text-[2.7rem] ${
              won ? "text-gold" : "text-cream"
            }`}
          >
            {heading}
          </h2>
          <div className="route-line mx-auto mt-4 w-40" />
          <p className="mt-4 max-w-[38rem] text-[13.5px] leading-relaxed text-cream/60 sm:text-[15px]">
            {subtitle}
          </p>

          {view.newBest && (
            <span className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-mint/35 bg-mint/10 px-3 py-1 text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-mint">
              <TrophyIcon className="h-3.5 w-3.5" />
              {isDaily ? "Новый рекорд дня" : "Новый лучший счёт главы"}
            </span>
          )}

          {isDaily ? (
            <div className="mt-5">
              <div className="ticket-number font-display text-[2.9rem] leading-none tracking-[-0.04em] sm:text-[3.7rem]">
                {formatNumber(view.score)}
              </div>
              <div className="mt-2.5 text-[10.5px] font-bold uppercase tracking-[0.2em] text-cream/45">
                очков в вызове дня
              </div>
            </div>
          ) : won ? (
            <div className="mt-5 flex items-center justify-center gap-2.5 sm:gap-3.5">
              {[0, 1, 2].map((index) => (
                <SparkIcon
                  key={index}
                  filled={index < view.stars}
                  className={`anim-pop h-11 w-11 sm:h-14 sm:w-14 ${
                    index < view.stars
                      ? "text-honey drop-shadow-[0_0_18px_rgba(255,190,90,0.6)]"
                      : "text-cream/15"
                  }`}
                  style={{ animationDelay: `${index * 0.12}s` }}
                />
              ))}
            </div>
          ) : null}

          <div className="mt-6 grid w-full grid-cols-2 gap-2.5 sm:mt-7 sm:grid-cols-4 sm:gap-3">
            {tiles.map((tile) => (
              <div key={tile.label} className="panel px-3 py-3 text-center sm:px-4">
                <div className="text-[9.5px] font-bold uppercase tracking-[0.18em] text-cream/40">
                  {tile.label}
                </div>
                <div className="mt-1.5 font-display text-[16px] font-semibold leading-none tabular-nums sm:text-[1.15rem]">
                  {tile.value}
                </div>
              </div>
            ))}
          </div>

          {(view.dustAwarded > 0 || view.relicFound) && (
            <div className="mt-4 flex flex-col items-center justify-center gap-2 sm:flex-row sm:gap-3">
              {view.dustAwarded > 0 && (
                <span className="inline-flex items-center gap-2 rounded-md border border-honey/30 bg-honey/10 px-4 py-2 text-[13px] font-extrabold text-honey">
                  <DustIcon className="h-4 w-4" />
                  Награда: +{formatNumber(view.dustAwarded)} пыли {view.doubled && <span className="text-honey/70">×2</span>}
                </span>
              )}
              {view.relicFound && (
                <span className="inline-flex items-center gap-1.5 text-[12px] font-extrabold text-violet">
                  <RelicIcon className="h-4 w-4" />
                  {view.relicAwarded ? `Осколок в коллекции (+${RELIC_DUST} пыли)` : won ? "Осколок уже в коллекции" : "Осколок с тобой. Донеси до маяка!"}
                </span>
              )}
            </div>
          )}

          <div className="mt-6 flex w-full flex-col items-center gap-2.5">
            <button
              type="button"
              className="btn btn-primary btn-lg w-full sm:w-auto sm:min-w-[17rem]"
              onClick={primary.action}
              disabled={busy}
            >
              {primary.icon}
              <span>{primary.label}</span>
            </button>

            {showRevive && (
              <p className="text-[11.5px] leading-relaxed text-cream/45">
                {freeContinue ? "Три сердца восстановятся, собранные искры останутся с тобой." : "Короткая реклама вернёт Луми три сердца."}
              </p>
            )}

            <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
              {primary.action !== onRetry && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={onRetry}
                  disabled={busy}
                >
                  <RestartIcon className="h-4 w-4" />
                  {retryLabel}
                </button>
              )}
              {primary.action !== onMenu && (
                <button
                  type="button"
                  className="btn btn-quiet btn-sm"
                  onClick={onMenu}
                  disabled={busy}
                >
                  В меню
                </button>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
              {view.dustBase > 0 && !view.doubled && (
                <button
                  type="button"
                  className="btn btn-quiet btn-sm"
                  onClick={onDouble}
                  disabled={busy}
                >
                  <GiftIcon className="h-4 w-4" />×2 пыль за рекламу
                </button>
              )}
              <button
                type="button"
                className="btn btn-quiet btn-sm"
                onClick={onShare}
                disabled={busy}
              >
                <ShareIcon className="h-4 w-4" />
                Поделиться
              </button>
            </div>
          </div>

          {showNext && nextChapter && (
            <p className="mt-3 text-[11.5px] font-semibold text-cream/40">
              Дальше: глава {nextChapter.numeral} · {nextChapter.title}
            </p>
          )}

          {!isDaily && won && view.stars < 3 && (
            <p className="mt-3 max-w-md text-[11.5px] leading-relaxed text-cream/40">
              Три звезды даёт глава, в которой собрано не меньше 70% искр и не потеряно ни одного
              сердца.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
