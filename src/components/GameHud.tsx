import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

import type { GameEngine } from "@/game/engine";
import { MAX_HEARTS, type CourseHud, type HudState, type RunMode } from "@/game/types";
import { formatNumber, formatTime } from "@/lib/progress";
import {
  ArrowUpIcon,
  BoltIcon,
  ClockIcon,
  HeartIcon,
  PauseIcon,
  PlayIcon,
  RelicIcon,
  RestartIcon,
  SoundOffIcon,
  SoundOnIcon,
  SparkIcon,
} from "./icons";

export interface GameHudProps {
  engine: GameEngine;
  hud: HudState;
  mode: RunMode;
  titleLine: string;
  isTouch: boolean;
  paused: boolean;
  soundOn: boolean;
  onPause: () => void;
  onResume: () => void;
  onRestart: () => void;
  onExit: () => void;
  onToggleSound: () => void;
}

export function GameHud({
  engine,
  hud,
  mode,
  titleLine,
  isTouch,
  paused,
  soundOn,
  onPause,
  onResume,
  onRestart,
  onExit,
  onToggleSound,
}: GameHudProps) {
  const prevHearts = useRef(hud.hearts);
  const [hurtKey, setHurtKey] = useState(0);
  useEffect(() => {
    if (hud.hearts < prevHearts.current) setHurtKey((key) => key + 1);
    prevHearts.current = hud.hearts;
  }, [hud.hearts]);

  const progressPct =
    mode === "campaign"
      ? Math.min(100, Math.max(0, hud.progress * 100))
      : Math.min(100, Math.max(0, hud.distance / 6));
  const course = hud.course;
  const section = course?.sections[course.section];

  return (
    <>
      {hurtKey > 0 && <div key={hurtKey} className="hurt-flash" aria-hidden />}
      <div className="safe-top safe-x pointer-events-none absolute inset-x-0 top-0 z-30 select-none">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <div
              className="hud-chip"
              role="img"
              aria-label={`Сердца: ${hud.hearts} из ${MAX_HEARTS}`}
            >
              {Array.from({ length: MAX_HEARTS }, (_, index) => (
                <HeartIcon
                  key={index}
                  filled={index < hud.hearts}
                  className={`h-[18px] w-[18px] ${
                    index < hud.hearts
                      ? "text-rose drop-shadow-[0_0_10px_rgba(255,126,168,0.55)]"
                      : "text-cream/20"
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-2">
              {course && (
                <div className={`hud-chip ${course.relicFound ? "text-[#efbdff]" : "text-cream/55"}`}
                  role="img" aria-label={course.relicFound ? "Осколок солнца найден" : "Осколок солнца не найден"}>
                  <RelicIcon className="h-4 w-4" />
                </div>
              )}
              {hud.combo >= 2 && (
                <span
                  key={hud.combo}
                  className="combo-pop hud-chip border-mint/30 bg-mint/10 text-mint"
                  aria-label={`Множитель искр ${Math.min(5, hud.combo)}`}
                >
                  ×{Math.min(5, hud.combo)}
                </span>
              )}
              <div className="hud-chip" aria-label={`Собрано искр: ${hud.sparks}`}>
                <SparkIcon className="h-4 w-4 text-honey" />
                <span className="tabular-nums">{formatNumber(hud.sparks)}</span>
                {mode === "campaign" && (
                  <span className="hidden text-[11px] font-bold text-cream/40 sm:inline">
                    / {hud.totalSparks}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="icon-btn pointer-events-auto !h-10 !w-10"
                aria-label="Пауза"
                onClick={onPause}
              >
                <PauseIcon className="h-[18px] w-[18px]" />
              </button>
            </div>
          </div>

          <div className="panel flex items-center gap-3 px-3.5 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate font-display text-[10px] font-semibold uppercase tracking-[0.14em] text-cream/80" title={titleLine}>
                  {section ? `${course.section + 1}/${course.sections.length} · ${section.title}` : titleLine}
                </span>
                <span className="shrink-0 text-[11px] font-bold tabular-nums text-cream/60">
                  {mode === "campaign"
                    ? formatTime(hud.time)
                    : `${formatNumber(Math.floor(hud.distance))} м`}
                </span>
              </div>
              <div className="relative mt-2.5" role={course ? "progressbar" : undefined} aria-label={course ? "Маршрут главы" : undefined}
                aria-valuemin={course ? 0 : undefined} aria-valuemax={course ? 100 : undefined}
                aria-valuenow={course ? Math.round(progressPct) : undefined}>
                <div className="h-1.5 overflow-hidden rounded-sm bg-white/10">
                  <div className="h-full bg-honey shadow-[0_0_12px_rgba(255,211,107,0.55)] transition-[width] duration-150"
                    style={{ width: `${progressPct}%` }} />
                </div>
                {course?.sections.slice(1).map((stop, i) => (
                  <span key={stop.title} aria-hidden="true" title={stop.title}
                    className={`route-tick ${i + 1 <= course.section ? "route-tick-active" : ""}`}
                    style={{ left: `${stop.progress * 100}%` }} />
                ))}
              </div>
            </div>
            <div className="flex shrink-0 flex-col items-end border-l border-white/10 pl-3 leading-none">
              <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-cream/40">
                счёт
              </span>
              <span className="mt-1 font-display text-[15px] font-semibold tabular-nums text-honey">
                {formatNumber(hud.score)}
              </span>
            </div>
          </div>
          {course && !paused && <RouteCue course={course} isTouch={isTouch} />}
        </div>
      </div>

      {!isTouch && (
        <div className="key-hint pointer-events-none absolute inset-x-0 bottom-[max(1.1rem,env(safe-area-inset-bottom))] z-20 hidden justify-center px-4 md:flex">
          <div className="panel flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 px-4 py-2.5 text-[11px] font-semibold text-cream/65">
            <span className="inline-flex items-center gap-1">
              <span className="keycap">W</span>
              <span className="keycap">A</span>
              <span className="keycap">S</span>
              <span className="keycap">D</span>
              бег
            </span>
            <span className="text-cream/20">·</span>
            <span className="inline-flex items-center gap-1">
              <span className="keycap">Пробел</span>
              прыжок ×2
            </span>
            <span className="text-cream/20">·</span>
            <span className="inline-flex items-center gap-1">
              <span className="keycap">Shift</span>
              рывок
            </span>
            <span className="text-cream/20">·</span>
            <span className="inline-flex items-center gap-1">
              <span className="keycap">Esc</span>
              пауза
            </span>
          </div>
        </div>
      )}

      {!paused && isTouch && <TouchControls engine={engine} dashReady={hud.dashReady} />}

      {paused && (
        <PauseOverlay
          hud={hud}
          soundOn={soundOn}
          onResume={onResume}
          onRestart={onRestart}
          onExit={onExit}
          onToggleSound={onToggleSound}
        />
      )}
    </>
  );
}

function RouteCue({ course, isTouch }: { course: CourseHud; isTouch: boolean }) {
  const messages = {
    jump: isTouch ? "Держи джойстик вперёд и прыгай по золотым искрам." : "Беги к золотым искрам: W вперёд, Пробел для прыжка.",
    double: isTouch ? "Нажми прыжок ещё раз в воздухе, чтобы забраться выше." : "Нажми Пробел ещё раз в воздухе, чтобы забраться выше.",
    fork: "Обычный путь отмечен золотым. Сиреневая тропа ведёт к осколку.",
    spring: "Наступи на мятный батут и держи направление к верхнему острову.",
    ferry: "Дождись платформы у края, запрыгни на неё и сойди у другого берега.",
    crumble: "Звёздное стекло осыпается после касания. Не задерживайся на нём.",
    relay: isTouch ? "Перепрыгни на переправу, пока плита не осыпалась. Рывок поможет." : "Перепрыгни на переправу, пока плита не осыпалась. Рывок: Shift.",
    checkpoint: `Фонарь зажжён: ${course.sections[course.section]?.title}.`,
    recovery: "Мягкая площадка поймала Луми. Сердца на месте.",
    relic: "Осколок солнца найден. Донеси его до маяка!",
  };
  const key = course.notice === "checkpoint" ? course.hint ?? course.notice : course.notice ?? course.hint;
  if (!key) return null;
  const secret = key === "fork" || key === "relic";
  return (
    <div className="route-cue" data-tone={secret ? "secret" : course.notice ? "safe" : "trail"} key={key} role="status">
      {secret ? <RelicIcon className="h-4 w-4 shrink-0" /> : <SparkIcon className="h-4 w-4 shrink-0" />}
      <span>{messages[key]}</span>
    </div>
  );
}

// -------------------------------------------------------------- touch controls

function TouchControls({ engine, dashReady }: { engine: GameEngine; dashReady: boolean }) {
  const baseRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const pointerId = useRef<number | null>(null);

  const update = (clientX: number, clientY: number) => {
    const base = baseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxRadius = Math.max(24, rect.width * 0.3);
    let dx = (clientX - cx) / maxRadius;
    let dy = (clientY - cy) / maxRadius;
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    engine.setVirtualMove(dx, dy);
    if (knobRef.current) {
      knobRef.current.style.transform = `translate(${dx * maxRadius}px, ${dy * maxRadius}px)`;
    }
  };

  const reset = () => {
    pointerId.current = null;
    engine.setVirtualMove(0, 0);
    if (knobRef.current) knobRef.current.style.transform = "translate(0px, 0px)";
  };

  const handleDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (pointerId.current !== null) return;
    event.preventDefault();
    pointerId.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    update(event.clientX, event.clientY);
  };

  const handleMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerId !== pointerId.current) return;
    event.preventDefault();
    update(event.clientX, event.clientY);
  };

  const handleEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerId !== pointerId.current) return;
    reset();
  };

  const pressJump = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    engine.queueJump();
  };

  const pressDash = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    engine.queueDash();
  };

  return (
    <div className="touch-zone" onContextMenu={(event) => event.preventDefault()}>
      <div
        className="absolute"
        style={{
          left: "max(1rem, env(safe-area-inset-left))",
          bottom: "max(1.15rem, env(safe-area-inset-bottom))",
        }}
      >
        <div
          ref={baseRef}
          className="touch-joystick"
          role="group"
          aria-label="Джойстик движения"
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleEnd}
          onPointerCancel={handleEnd}
          onLostPointerCapture={handleEnd}
        >
          <div ref={knobRef} className="joystick-knob" />
        </div>
      </div>

      <div
        className="absolute flex items-end gap-3"
        style={{
          right: "max(1rem, env(safe-area-inset-right))",
          bottom: "max(1.15rem, env(safe-area-inset-bottom))",
        }}
      >
        <button
          type="button"
          className="touch-round touch-dash relative flex flex-col items-center justify-center gap-0.5"
          data-ready={dashReady}
          aria-label="Рывок"
          onPointerDown={pressDash}
          onContextMenu={(event) => event.preventDefault()}
        >
          <BoltIcon className="h-5 w-5" />
          <span className="text-[8px] font-extrabold uppercase tracking-[0.1em]">Рывок</span>
        </button>

        <button
          type="button"
          className="touch-round touch-jump flex flex-col items-center justify-center gap-0.5"
          aria-label="Прыжок"
          onPointerDown={pressJump}
          onContextMenu={(event) => event.preventDefault()}
        >
          <ArrowUpIcon className="h-7 w-7" strokeWidth={2.2} />
          <span className="text-[9px] font-extrabold uppercase tracking-[0.1em]">Прыжок</span>
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------- pause

function PauseOverlay({
  hud,
  soundOn,
  onResume,
  onRestart,
  onExit,
  onToggleSound,
}: {
  hud: HudState;
  soundOn: boolean;
  onResume: () => void;
  onRestart: () => void;
  onExit: () => void;
  onToggleSound: () => void;
}) {
  return (
    <div
      className="anim-fade absolute inset-0 z-40 flex items-center justify-center bg-ink/70 p-4 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label="Пауза"
    >
      <div className="modal-panel panel-marked max-w-sm text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-md border border-honey/40 bg-honey/10 text-honey">
          <PauseIcon className="h-6 w-6" />
        </span>
        <h2 className="mt-4 font-display text-2xl font-semibold tracking-tight">Пауза</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-cream/55">
          Передохни. Искры никуда не денутся.
        </p>
        <div className="route-line mx-auto mt-4 w-2/3" />

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <span className="stat-pill">
            <HeartIcon className="h-3.5 w-3.5 text-rose" />
            {hud.hearts} / {MAX_HEARTS}
          </span>
          <span className="stat-pill">
            <SparkIcon className="h-3.5 w-3.5 text-honey" />
            {hud.sparks}
          </span>
          <span className="stat-pill">
            <ClockIcon className="h-3.5 w-3.5 text-cream/70" />
            {formatTime(hud.time)}
          </span>
        </div>

        <div className="mt-5 flex flex-col gap-2.5">
          <button type="button" className="btn btn-primary btn-lg btn-block" onClick={onResume}>
            <PlayIcon className="h-4 w-4" />
            Продолжить
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            <button type="button" className="btn btn-ghost" onClick={onRestart}>
              <RestartIcon className="h-4 w-4" />
              Заново
            </button>
            <button type="button" className="btn btn-ghost" onClick={onExit}>
              В меню
            </button>
          </div>
          <button
            type="button"
            className="btn btn-quiet btn-sm mx-auto mt-1"
            onClick={onToggleSound}
            aria-pressed={soundOn}
          >
            {soundOn ? <SoundOnIcon className="h-4 w-4" /> : <SoundOffIcon className="h-4 w-4" />}
            {soundOn ? "Звук включён" : "Звук выключен"}
          </button>
        </div>
      </div>
    </div>
  );
}
