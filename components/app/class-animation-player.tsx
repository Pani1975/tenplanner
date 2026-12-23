"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Droplets,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Target,
  X,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ShareButton } from "@/components/app/share-button";
import {
  DiagramLayer,
  diagramCaption,
} from "@/components/app/exercise-diagram-clip";
import {
  BallMarker,
  BlockStripe,
  COURT,
  CoachMarker,
  ConeMarker,
  CourtBase,
  H,
  MID_Y,
  NET_X,
  SERVICE_LEFT_X,
  SERVICE_RIGHT,
  SINGLES_BOTTOM,
  SINGLES_TOP,
  StudentMarker,
  W,
} from "@/components/app/class-court";
import type { Diagram } from "@/lib/exercise-diagrams/types";
import { cn } from "@/lib/utils";
import {
  buildAnimationTimeline,
  stationNames,
  classMinuteAt,
  type AnimationInputBlock,
  type AnimationInputItem,
  type AnimationScene,
  type AnimationSentence,
  type AnimationStep,
  type AnimationTimeline,
} from "@/lib/classes/animation";
import { useTranslations } from "next-intl";
import { useTerm } from "@/lib/i18n-terms";

// ---------------------------------------------------------------------
// Botón de play (ficha de presentación y ficha de la clase)
// ---------------------------------------------------------------------

interface ClassData {
  name: string;
  duracionMinutes: number;
  objetivos: string | null;
  blocks: AnimationInputBlock[];
  numAlumnos?: number | null;
  nivel?: string | null;
  restDiagram?: Diagram | null;
  introDiagram?: Diagram | null;
}

interface SessionPayload {
  title: string;
  objective: string | null;
  blocks: Array<{
    orderIndex: number;
    title: string | null;
    items: Array<AnimationInputItem & { libraryDescription?: string | null }>;
  }>;
}

/** Adapta una sesión al formato que usa el reproductor. */
function sessionToClassData(s: SessionPayload): ClassData {
  return {
    name: s.title,
    duracionMinutes: 0,
    objetivos: s.objective,
    blocks: s.blocks.map((b) => ({
      orderIndex: b.orderIndex,
      title: b.title,
      items: b.items.map(({ libraryDescription, ...item }) => ({
        ...item,
        exerciseDescription: item.exerciseDescription ?? libraryDescription,
      })),
    })),
  };
}

/**
 * Añade a cada ejercicio su animación, con tantos alumnos como tenga la clase:
 * primero la coreografía de clase; si no la tiene, su esquema de pista. Se
 * carga bajo demanda: solo hace falta al abrir la animación.
 */
async function withDiagrams(c: ClassData): Promise<ClassData> {
  try {
    const [{ getExerciseDiagram }, scenes] = await Promise.all([
      import("@/lib/exercise-diagrams"),
      import("@/lib/class-scenes"),
    ]);
    const opts = { students: c.numAlumnos, level: c.nivel };
    return {
      ...c,
      restDiagram: scenes.buildClassScene("descanso", opts),
      introDiagram: scenes.buildClassScene("corro charla", opts),
      blocks: c.blocks.map((b) => ({
        ...b,
        items: b.items.map((item) => ({
          ...item,
          diagram:
            scenes.getClassScene(item.exerciseId, opts) ??
            getExerciseDiagram(item.exerciseId) ??
            (item.exerciseId
              ? null
              : item.kind === "stations"
                ? scenes.getStationsScene(stationNames(item.stations), opts)
                : (scenes.getTextScene(item.title, opts) ??
                  scenes.getTextScene(item.freeText, opts))),
        })),
      })),
    };
  } catch {
    return c;
  }
}

/** En una clase, el texto propio de un ejercicio manda sobre el de la biblioteca. */
function classToAnimationData(c: ClassData): ClassData {
  return {
    ...c,
    blocks: c.blocks.map((b) => ({
      ...b,
      items: b.items.map((item) =>
        item.exerciseId && item.freeText?.trim()
          ? { ...item, exerciseDescription: item.freeText, freeText: null }
          : item
      ),
    })),
  };
}

export function ClassAnimationButton({
  classId,
  sessionId,
  variant = "icon",
  className,
}: {
  /** Se indica uno de los dos: la clase o la sesión a animar. */
  classId?: string;
  sessionId?: string;
  variant?: "icon" | "hero";
  className?: string;
}) {
  const tx = useTranslations("ui.s_app_classanimationplayer");
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<ClassData | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(() => {
    setOpen(true);
    if (data) return;
    setError(false);
    const url = sessionId
      ? `/api/sessions/${sessionId}`
      : `/api/classes/${classId}`;
    fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((json) =>
        withDiagrams(
          sessionId
            ? sessionToClassData(json.data as SessionPayload)
            : classToAnimationData(json.data as ClassData)
        )
      )
      .then(setData)
      .catch(() => setError(true));
  }, [classId, sessionId, data]);

  const openPlayer = useCallback(
    (e: React.MouseEvent) => {
      // En la ficha de presentación el botón está sobre un enlace.
      e.preventDefault();
      e.stopPropagation();
      load();
    },
    [load]
  );

  // Enlace compartido de una clase (?animacion=<id>): abre la animación.
  const autoOpened = useRef(false);
  useEffect(() => {
    if (autoOpened.current || !classId) return;
    const wanted = new URLSearchParams(window.location.search).get("animacion");
    if (wanted === classId) {
      // Tras el primer render, para no encadenar renders en el efecto.
      const timer = setTimeout(() => {
        autoOpened.current = true;
        load();
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [classId, load]);

  return (
    <>
      {variant === "hero" ? (
        <button
          type="button"
          onClick={openPlayer}
          className={cn(
            "group inline-flex items-center gap-2.5 rounded-full bg-[#D6FF38] py-1.5 pl-1.5 pr-4 text-sm font-bold text-[#050505] transition hover:shadow-[0_0_0_6px_rgba(214,255,56,0.18)]",
            className
          )}
        >
          <span className="flex size-8 items-center justify-center rounded-full bg-[#050505] text-[#D6FF38] transition-transform group-hover:scale-105">
            <Play className="size-3.5 translate-x-px fill-current" />
          </span>
          {tx("verAnimacion")}
        </button>
      ) : (
        <button
          type="button"
          onClick={openPlayer}
          aria-label={tx("verAnimacionDeLa")}
          title={tx("verAnimacionDeLa")}
          className={cn(
            "flex size-10 items-center justify-center rounded-full bg-[#D6FF38] text-[#050505] shadow-[0_6px_18px_rgba(5,5,5,0.25)] ring-4 ring-white transition hover:scale-105 dark:ring-[#050505]",
            className
          )}
        >
          <Play className="size-4 translate-x-px fill-current" />
        </button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          className="max-h-[calc(100dvh-1rem)] grid-cols-[minmax(0,1fr)] gap-0 overflow-y-auto border-white/10 bg-[#050505] p-0 text-white sm:max-w-5xl"
        >
          <DialogTitle className="sr-only">
            {tx("animacionDeLaClase", { v1: data?.name ?? "" })}
          </DialogTitle>
          {data ? (
            <ClassAnimationPlayer
              name={data.name}
              objectives={data.objetivos}
              blocks={data.blocks}
              restDiagram={data.restDiagram}
              introDiagram={data.introDiagram}
              onClose={() => setOpen(false)}
              sharePath={
                sessionId
                  ? `/animacion/sesion/${sessionId}`
                  : `/classes/${classId}?animacion=${classId}`
              }
              kindLabel={
                sessionId
                  ? tx("animacionDeLaSesion")
                  : tx("animacionDeLaClase2")
              }
            />
          ) : (
            <div className="flex h-72 flex-col items-center justify-center gap-3 text-sm text-white/60">
              {error ? (
                <>
                  No se pudo cargar la clase.
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="rounded-full border border-white/20 px-4 py-1.5 font-semibold text-white"
                  >
                    {tx("cerrar")}
                  </button>
                </>
              ) : (
                <Loader2 className="size-6 animate-spin text-[#D6FF38]" />
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

// ---------------------------------------------------------------------
// Reproductor
// ---------------------------------------------------------------------

const BLOCK_COLORS = ["#38BDF8", "#D6FF38", "#C4B5FD", "#FDBA74"];

function blockColor(i: number) {
  return BLOCK_COLORS[i % BLOCK_COLORS.length];
}

function ballColorFor(name: string) {
  const n = name.toLowerCase();
  if (n.includes("naranja")) return "#FB923C";
  if (n.includes("verde")) return "#4ADE80";
  if (n.includes("roja")) return "#EF4444";
  return "#E8F95A";
}

function formatClock(min: number) {
  const total = Math.floor(min * 60);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function ClassAnimationPlayer({
  name,
  objectives,
  blocks,
  restDiagram,
  introDiagram,
  onClose,
  sharePath,
  kindLabel = "Animación de la clase",
}: {
  name: string;
  objectives?: string | null;
  blocks: AnimationInputBlock[];
  restDiagram?: Diagram | null;
  introDiagram?: Diagram | null;
  onClose?: () => void;
  /** Enlace que se comparte con el botón de compartir. */
  sharePath?: string;
  kindLabel?: string;
}) {
  const term = useTerm();
  const tx = useTranslations("ui.s_app_classanimationplayer");
  const timeline = useMemo(
    () =>
      buildAnimationTimeline(blocks, { objectives, restDiagram, introDiagram }),
    [blocks, objectives, restDiagram, introDiagram]
  );
  const reduceMotion = useReducedMotion() ?? false;
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(true);
  const tRef = useRef(0);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const next = Math.min(timeline.totalSeconds, tRef.current + dt);
      tRef.current = next;
      setT(next);
      if (next >= timeline.totalSeconds) {
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, timeline.totalSeconds]);

  const seek = (to: number) => {
    const clamped = Math.max(0, Math.min(timeline.totalSeconds, to));
    tRef.current = clamped;
    setT(clamped);
  };
  const restart = () => {
    seek(0);
    setPlaying(true);
  };
  const togglePlay = () => {
    if (tRef.current >= timeline.totalSeconds) restart();
    else setPlaying((p) => !p);
  };

  const { steps } = timeline;
  const phase: "intro" | "steps" | "outro" =
    t < timeline.introSeconds
      ? "intro"
      : t >= timeline.stepsEnd
        ? "outro"
        : "steps";
  const stepIndex =
    phase === "steps" ? steps.findIndex((s) => t >= s.start && t < s.end) : -1;
  const step = stepIndex >= 0 ? steps[stepIndex] : null;
  const clockMin = classMinuteAt(timeline, t);
  const ended = t >= timeline.totalSeconds;
  const blockCount = new Set(steps.map((s) => s.blockIndex)).size;
  const ballColor = ballColorFor(name);

  // Saltar a la actividad anterior / siguiente. "Anterior" vuelve al
  // principio de la actual si ya se lleva un rato en ella.
  const goPrev = () => {
    if (phase === "outro") return seek(steps.at(-1)?.start ?? 0);
    if (!step) return seek(0);
    if (t - step.start > 2) return seek(step.start);
    seek(stepIndex > 0 ? steps[stepIndex - 1].start : 0);
  };
  const goNext = () => {
    if (phase === "intro") return seek(steps[0]?.start ?? 0);
    if (step) seek(step.end);
  };

  return (
    <div className="relative">
      {/* Cabecera */}
      <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-4">
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#D6FF38]">
            {kindLabel}
          </p>
          <p className="truncate font-heading text-lg font-semibold leading-tight">
            {/* El objetivo se lee completo justo debajo, en la portada. */}
            {name.split(" · ")[0]}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span
            className="hidden rounded-full border border-white/10 px-2.5 py-1 font-mono text-[11px] tabular-nums text-white/55 sm:inline"
            title={tx("minutoDeLaClase")}
          >
            {tx("minV1DeV2", {
              v1: Math.floor(clockMin),
              v2: timeline.totalClassMinutes,
            })}
          </span>
          <span
            className="rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 font-mono text-xs tabular-nums text-white/80"
            title={tx("duracionDelVideo")}
          >
            {formatClock(t / 60)}
            <span className="text-white/60">
              {" "}
              / {formatClock(timeline.totalSeconds / 60)}
            </span>
          </span>
          {sharePath && (
            <ShareButton
              title={`${kindLabel}: ${name}`}
              text={tx("miraLaAnimacionDe", { v1: name })}
              path={sharePath}
              iconOnly
              className="flex size-8 items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
            />
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label={tx("cerrar")}
              className="flex size-8 items-center justify-center rounded-full text-white/60 hover:bg-white/10 hover:text-white"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-4 px-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        {/* Pista animada */}
        <div className="relative self-start overflow-hidden rounded-lg border border-white/10 bg-[#0B1A2B]">
          <Court
            timeline={timeline}
            t={t}
            step={step}
            phase={phase}
            ballColor={ballColor}
            reduceMotion={reduceMotion}
          />
          <AnimatePresence>
            {phase === "outro" && (
              <motion.div
                key="outro"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#050505]/75 text-center backdrop-blur-[2px]"
              >
                <p className="font-heading text-2xl font-semibold text-[#D6FF38] sm:text-3xl">
                  {tx("claseCompletada")}
                </p>
                {ended && (
                  <button
                    type="button"
                    onClick={restart}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/20 px-4 py-1.5 text-sm font-semibold hover:border-[#D6FF38] hover:text-[#D6FF38]"
                  >
                    <RotateCcw className="size-3.5" /> {tx("repetir")}
                  </button>
                )}
              </motion.div>
            )}
          </AnimatePresence>
          <CourtCaption
            text={
              phase !== "steps" || !step
                ? null
                : step.diagram && !step.isRest
                  ? diagramCaption(step.diagram, t - step.start)
                  : SCENE_LEGEND[step.scene]
                    ? term(SCENE_LEGEND[step.scene] as string)
                    : null
            }
          />
        </div>

        {/* Explicación */}
        <div className="min-h-[230px] lg:min-h-0">
          <AnimatePresence mode="wait">
            {phase === "intro" && (
              <motion.div
                key="intro"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: reduceMotion ? 0 : 0.3 }}
              >
                <p className="font-heading text-2xl font-semibold leading-tight">
                  {name}
                </p>
                <p className="mt-1.5 text-sm text-white/60">
                  {tx("v1MinV2Bloques", {
                    v1: timeline.totalClassMinutes,
                    v2: blockCount,
                    v3: steps.filter((s) => !s.isRest).length,
                  })}
                </p>
                {timeline.intro.length > 0 && (
                  <>
                    <p className="mt-5 flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-[#D6FF38]">
                      <Target className="size-3.5" /> {tx("objetivosDeLaClase")}
                    </p>
                    <Sentences
                      sentences={timeline.intro}
                      t={t}
                      reduceMotion={reduceMotion}
                    />
                  </>
                )}
              </motion.div>
            )}

            {step && (
              <motion.div
                key={`step-${stepIndex}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: reduceMotion ? 0 : 0.3 }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#050505]"
                    style={{ backgroundColor: blockColor(step.blockIndex) }}
                  >
                    {step.blockTitle}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-white/60">
                    {tx("v1MinMinutoV2", {
                      v1: step.minutes,
                      v2: Math.round(step.classStartMin),
                      v3: Math.round(step.classStartMin + step.minutes),
                    })}
                  </span>
                </div>
                <p className="mt-2.5 flex items-center gap-2 font-heading text-2xl font-semibold leading-tight">
                  {step.isRest && (
                    <Droplets className="size-5 shrink-0 text-sky-300" />
                  )}
                  {step.title}
                </p>
                <Sentences
                  sentences={step.sentences}
                  t={t}
                  reduceMotion={reduceMotion}
                />
              </motion.div>
            )}

            {phase === "outro" && (
              <motion.div
                key="outro-text"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
              >
                <p className="font-heading text-2xl font-semibold leading-tight">
                  {tx("resumenDeLaClase")}
                </p>
                <BlockSummary timeline={timeline} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Línea de tiempo + controles */}
      <div className="flex items-center gap-2 px-5 pb-5 pt-4 sm:gap-3">
        <button
          type="button"
          onClick={goPrev}
          aria-label={tx("actividadAnterior")}
          title={tx("actividadAnterior")}
          className="flex size-8 shrink-0 items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-white"
        >
          <SkipBack className="size-4" />
        </button>
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? "Pausar" : "Reproducir"}
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[#D6FF38] text-[#050505] transition hover:scale-105"
        >
          {playing ? (
            <Pause className="size-4 fill-current" />
          ) : ended ? (
            <RotateCcw className="size-4" />
          ) : (
            <Play className="size-4 translate-x-px fill-current" />
          )}
        </button>
        <button
          type="button"
          onClick={goNext}
          aria-label={tx("actividadSiguiente")}
          title={tx("actividadSiguiente")}
          disabled={phase === "outro"}
          className="flex size-8 shrink-0 items-center justify-center rounded-full text-white/70 hover:bg-white/10 hover:text-white disabled:opacity-30"
        >
          <SkipForward className="size-4" />
        </button>
        <TimelineBar
          timeline={timeline}
          clockMin={clockMin}
          activeIndex={stepIndex}
          onSeek={(s) => seek(s.start)}
        />
      </div>
    </div>
  );
}

/** Frases que van apareciendo una a una; la actual resaltada. */
function Sentences({
  sentences,
  t,
  reduceMotion,
}: {
  sentences: AnimationSentence[];
  t: number;
  reduceMotion: boolean;
}) {
  const term = useTerm();
  const visible = sentences.filter((s) => t >= s.at);
  const current = visible.length - 1;
  const listRef = useRef<HTMLUListElement>(null);

  // Mantiene a la vista la frase nueva cuando el texto no cabe.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [visible.length]);

  return (
    <ul
      ref={listRef}
      className="mt-4 max-h-[42vh] space-y-2.5 overflow-y-auto pr-1 lg:max-h-[300px]"
    >
      {visible.map((s, i) => (
        <motion.li
          key={i}
          initial={reduceMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className={cn(
            "border-l-2 pl-3 text-[15px] leading-6 transition-colors duration-500",
            i === current
              ? "border-[#D6FF38] text-white"
              : "border-white/15 text-white/55"
          )}
        >
          {s.label && (
            <span className="mr-1.5 inline-block rounded bg-[#D6FF38]/15 px-1.5 py-px align-[1px] text-[10px] font-bold uppercase tracking-wider text-[#D6FF38]">
              {term(s.label)}
            </span>
          )}
          {s.text}
        </motion.li>
      ))}
    </ul>
  );
}

function BlockSummary({ timeline }: { timeline: AnimationTimeline }) {
  const tx = useTranslations("ui.s_app_classanimationplayer");
  const byBlock = new Map<
    number,
    { title: string; minutes: number; activities: string[] }
  >();
  for (const s of timeline.steps) {
    const b = byBlock.get(s.blockIndex) ?? {
      title: s.blockTitle,
      minutes: 0,
      activities: [],
    };
    b.minutes += s.minutes;
    if (!s.isRest) b.activities.push(s.title);
    byBlock.set(s.blockIndex, b);
  }
  return (
    <ul className="mt-4 space-y-3">
      {[...byBlock.entries()].map(([i, b]) => (
        <li
          key={i}
          className="border-l-2 pl-3"
          style={{ borderColor: blockColor(i) }}
        >
          <p className="text-sm font-semibold">
            {b.title}{" "}
            <span className="font-normal text-white/60">
              {tx("v1Min", { v1: b.minutes })}
            </span>
          </p>
          <p className="text-[13px] leading-5 text-white/60">
            {b.activities.join(" · ")}
          </p>
        </li>
      ))}
    </ul>
  );
}

function TimelineBar({
  timeline,
  clockMin,
  activeIndex,
  onSeek,
}: {
  timeline: AnimationTimeline;
  clockMin: number;
  activeIndex: number;
  onSeek: (step: AnimationStep) => void;
}) {
  const total = timeline.totalClassMinutes || 1;
  return (
    <div className="relative ml-1 min-w-0 flex-1">
      <div className="flex h-3 gap-[2px] overflow-hidden rounded-full">
        {timeline.steps.map((s, i) => (
          <button
            key={i}
            type="button"
            onClick={() => onSeek(s)}
            title={`${s.title} · ${s.minutes} min`}
            aria-label={`Ir a ${s.title}`}
            className={cn(
              "h-full transition-opacity",
              i === activeIndex ? "opacity-100" : "opacity-45 hover:opacity-80"
            )}
            style={{
              width: `${(s.minutes / total) * 100}%`,
              minWidth: 4,
              background: s.isRest
                ? `repeating-linear-gradient(135deg, ${blockColor(s.blockIndex)} 0 3px, transparent 3px 6px)`
                : blockColor(s.blockIndex),
            }}
          />
        ))}
      </div>
      <div
        className="pointer-events-none absolute -top-1 h-5 w-[3px] -translate-x-1/2 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.8)]"
        style={{ left: `${(clockMin / total) * 100}%` }}
      />
    </div>
  );
}

const SCENE_LEGEND: Partial<Record<AnimationScene, string>> = {
  warmup: "Carrera alrededor de la pista",
  tee: "Golpeo desde la torre · resto: sombras por parejas",
  guided: "El monitor guía el golpe",
  juggle: "Cada alumno controla su pelota",
  rally: "Golpeo con el monitor",
  pairs: "Peloteo por parejas en media pista",
  relay: "Relevos por equipos hasta los aros",
  shadow: "Golpea uno · su pareja hace de sombra",
  stations: "Circuito por estaciones",
  serve: "Saque al cuadro",
  game: "Juego de vidas con el monitor",
  mirror: "Espejo por parejas: uno guía y el otro copia",
  reaction: "El monitor lanza a un lado desde la línea de saque",
  alley: "Peloteo desde el fondo en el pasillo de dobles",
  points: "Reina de la pista desde el fondo · primera bola del monitor",
  elevator: "Ascensor: sacan a la vez · quien mete pasa al fondo",
  volley: "Voleas en la red con el monitor",
  tag: "Juego de persecución",
  match: "Puntos desde el fondo · el resto espera turno",
  circuit: "Circuito de coordinación",
  minitennis: "Minitenis en los cuadros de saque",
  neutral: "Cesta: el monitor lanza y el alumno golpea; rotan en fila",
  talk: "Charla con el monitor en la pizarra",
  rest: "Descanso",
  cooldown: "Estiramientos en corro",
};

/**
 * Pie de la pista: qué organización se ve (escena genérica) o la frase del
 * esquema del ejercicio. Mismo sitio y estilo en todas las actividades.
 */
function CourtCaption({ text }: { text: string | null }) {
  return (
    <p className="flex min-h-[2.6em] items-center justify-center px-3 pb-2 pt-1.5 text-center text-xs font-medium leading-snug text-white/80">
      <AnimatePresence mode="wait" initial={false}>
        {text && (
          <motion.span
            key={text}
            initial={{ opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            {text}
          </motion.span>
        )}
      </AnimatePresence>
    </p>
  );
}

// ---------------------------------------------------------------------
// Pista (SVG) — escenas calculadas a partir del tiempo, sin estado
// ---------------------------------------------------------------------

const STUDENTS = 4;

type Pt = { x: number; y: number };

function lerp(a: number, b: number, p: number) {
  return a + (b - a) * p;
}
function lerpPt(a: Pt, b: Pt, p: number): Pt {
  return { x: lerp(a.x, b.x, p), y: lerp(a.y, b.y, p) };
}
function ease(p: number) {
  const c = Math.min(1, Math.max(0, p));
  return c < 0.5 ? 2 * c * c : 1 - (-2 * c + 2) ** 2 / 2;
}

/** Punto sobre el perímetro de un rectángulo (u en 0..1). */
function perimeter(u: number, inset: number): Pt {
  const x0 = COURT.x - inset;
  const y0 = COURT.y - inset;
  const w = COURT.w + inset * 2;
  const h = COURT.h + inset * 2;
  const len = 2 * (w + h);
  let d = (((u % 1) + 1) % 1) * len;
  if (d < w) return { x: x0 + d, y: y0 };
  d -= w;
  if (d < h) return { x: x0 + w, y: y0 + d };
  d -= h;
  if (d < w) return { x: x0 + w - d, y: y0 + h };
  d -= w;
  return { x: x0, y: y0 + h - d };
}

/** Bola sin bote (volea): sube y baja en un solo arco. */
function airFlight(from: Pt, to: Pt, p: number, height = 18) {
  const ground = lerpPt(from, to, p);
  return {
    ball: { x: ground.x, y: ground.y - height * Math.sin(p * Math.PI) },
    shadow: ground,
  };
}

/** Punto sobre una polilínea cerrada (u en 0..1). */
function along(path: Pt[], u: number): Pt {
  const segs = path.map((a, i) => [a, path[(i + 1) % path.length]] as const);
  const lens = segs.map(([a, b]) => Math.hypot(b.x - a.x, b.y - a.y));
  const total = lens.reduce((x, y) => x + y, 0);
  let d = (((u % 1) + 1) % 1) * total;
  for (let i = 0; i < segs.length; i++) {
    if (d <= lens[i]) return lerpPt(segs[i][0], segs[i][1], d / lens[i]);
    d -= lens[i];
  }
  return path[0];
}

/** Bola que va de `from` a `to` con bote al 70 % del recorrido. */
function flight(from: Pt, to: Pt, p: number, height = 44) {
  const ground = lerpPt(from, to, p);
  const lift =
    p < 0.7
      ? height * Math.sin((p / 0.7) * Math.PI)
      : height * 0.36 * Math.sin(((p - 0.7) / 0.3) * Math.PI);
  return { ball: { x: ground.x, y: ground.y - lift }, shadow: ground };
}

interface SceneFrame {
  coach: Pt;
  students: Pt[];
  balls: { ball: Pt; shadow: Pt | null }[];
  tee?: Pt;
  ring?: Pt;
  /** Aros en el suelo (relevos). */
  rings?: Pt[];
  /** Conos (salidas, estaciones). */
  cones?: Pt[];
  /** Resalta los pasillos de dobles. */
  alleys?: boolean;
  /** Textos sobre la pista (p. ej. "+1", "Reina"). */
  labels?: { at: Pt; text: string; opacity: number }[];
  /** Cesta de bolas del monitor. */
  basket?: Pt;
  /** Pizarra del monitor; `ink` (0-1) es cuánto lleva dibujado. */
  board?: Pt & { ink: number };
}

// --- Reina de la pista: secuencia de golpes por variante ---------------

interface QueenShot {
  /** Duración del tramo, en segundos de escena. */
  dur: number;
  /** Posición de la candidata y de la reina al acabar el tramo. */
  aspirant: Pt;
  queen: Pt;
  /** Bola del tramo: quién la golpea y adónde va. */
  ball?: { from: "coach" | "aspirant" | "queen"; to: Pt; height: number };
  caption?: string;
}

const Q_ASPIRANT_START = { x: COURT.x + COURT.w - 8, y: MID_Y - 18 };
const Q_QUEEN_START = { x: COURT.x + 8, y: MID_Y + 18 };

// Variante 1: bola al revés (lado +y de la candidata, que mira a la red),
// se invierte y juega de derecha cruzada; la reina juega libre.
const QUEEN_INSIDE_OUT: QueenShot[] = [
  {
    dur: 0.5,
    aspirant: Q_ASPIRANT_START,
    queen: Q_QUEEN_START,
    caption: "Bola al revés · se invierte de derecha",
  },
  {
    dur: 0.9,
    aspirant: { x: COURT.x + COURT.w - 12, y: MID_Y + 26 },
    queen: Q_QUEEN_START,
    ball: {
      from: "coach",
      to: { x: COURT.x + COURT.w - 24, y: MID_Y + 12 },
      height: 22,
    },
  },
  {
    dur: 1.1,
    aspirant: { x: COURT.x + COURT.w - 10, y: MID_Y + 10 },
    queen: { x: COURT.x + 14, y: MID_Y - 34 },
    ball: {
      from: "aspirant",
      to: { x: COURT.x + 30, y: MID_Y - 40 },
      height: 42,
    },
  },
  {
    dur: 1.1,
    aspirant: { x: COURT.x + COURT.w - 16, y: MID_Y - 34 },
    queen: { x: COURT.x + 10, y: MID_Y - 8 },
    ball: {
      from: "queen",
      to: { x: COURT.x + COURT.w - 30, y: MID_Y - 42 },
      height: 42,
    },
  },
  {
    dur: 1.1,
    aspirant: { x: COURT.x + COURT.w - 10, y: MID_Y - 6 },
    queen: { x: COURT.x + 14, y: MID_Y + 36 },
    ball: {
      from: "aspirant",
      to: { x: COURT.x + 30, y: MID_Y + 42 },
      height: 42,
    },
  },
  {
    dur: 1.1,
    aspirant: { x: COURT.x + COURT.w - 40, y: MID_Y + 30 },
    queen: { x: COURT.x + 10, y: MID_Y + 10 },
    ball: { from: "queen", to: { x: NET_X + 70, y: MID_Y + 46 }, height: 36 },
    caption: "Punto",
  },
  { dur: 0.9, aspirant: Q_ASPIRANT_START, queen: Q_QUEEN_START },
];

// Variante 2: bola a la derecha (lado -y) y cruzado corto al cuadro de saque.
const QUEEN_SHORT_CROSS: QueenShot[] = [
  {
    dur: 0.5,
    aspirant: Q_ASPIRANT_START,
    queen: Q_QUEEN_START,
    caption: "Bola a la derecha · cruzado corto",
  },
  {
    dur: 0.9,
    aspirant: { x: COURT.x + COURT.w - 12, y: MID_Y - 30 },
    queen: Q_QUEEN_START,
    ball: {
      from: "coach",
      to: { x: COURT.x + COURT.w - 26, y: MID_Y - 40 },
      height: 22,
    },
  },
  {
    dur: 1.1,
    aspirant: { x: COURT.x + COURT.w - 14, y: MID_Y - 12 },
    queen: { x: NET_X - 58, y: MID_Y + 40 },
    ball: {
      from: "aspirant",
      to: { x: NET_X - 40, y: MID_Y + 32 },
      height: 24,
    },
  },
  {
    dur: 1.1,
    aspirant: { x: COURT.x + COURT.w - 12, y: MID_Y + 30 },
    queen: { x: COURT.x + 30, y: MID_Y + 20 },
    ball: {
      from: "queen",
      to: { x: COURT.x + COURT.w - 26, y: MID_Y + 38 },
      height: 36,
    },
  },
  {
    dur: 1.1,
    aspirant: { x: COURT.x + COURT.w - 10, y: MID_Y + 4 },
    queen: { x: COURT.x + 12, y: MID_Y - 30 },
    ball: {
      from: "aspirant",
      to: { x: COURT.x + 28, y: MID_Y - 38 },
      height: 42,
    },
  },
  {
    dur: 1.1,
    aspirant: { x: COURT.x + COURT.w - 40, y: MID_Y - 40 },
    queen: { x: COURT.x + 10, y: MID_Y - 6 },
    ball: { from: "queen", to: { x: NET_X + 66, y: MID_Y - 48 }, height: 36 },
    caption: "Punto",
  },
  { dur: 0.9, aspirant: Q_ASPIRANT_START, queen: Q_QUEEN_START },
];

const QUEEN_CYCLE = QUEEN_INSIDE_OUT.reduce((a, s) => a + s.dur, 0);

function queenRally(shots: QueenShot[], time: number, coach: Pt) {
  let start = 0;
  let prevA = shots.at(-1)!.aspirant;
  let prevQ = shots.at(-1)!.queen;
  for (const shot of shots) {
    if (time < start + shot.dur) {
      const p = (time - start) / shot.dur;
      const aspirant = lerpPt(prevA, shot.aspirant, ease(p));
      const queen = lerpPt(prevQ, shot.queen, ease(p));
      let ball: SceneFrame["balls"][number] | null = null;
      if (shot.ball) {
        const from =
          shot.ball.from === "coach"
            ? coach
            : shot.ball.from === "aspirant"
              ? prevA
              : prevQ;
        ball = flight(from, shot.ball.to, p, shot.ball.height);
      } else if (shot === shots[0]) {
        ball = { ball: { x: coach.x - 8, y: coach.y - 8 }, shadow: null };
      }
      return {
        aspirant,
        queen,
        ball,
        caption: shot.caption ?? null,
        captionOpacity: p < 0.8 ? 1 : 1 - (p - 0.8) / 0.2,
      };
    }
    start += shot.dur;
    prevA = shot.aspirant;
    prevQ = shot.queen;
  }
  return {
    aspirant: prevA,
    queen: prevQ,
    ball: null,
    caption: null,
    captionOpacity: 0,
  };
}

function sceneFrame(
  scene: AnimationScene | "idle",
  t: number,
  still: boolean
): SceneFrame {
  const tt = still ? 0 : t;
  switch (scene) {
    case "warmup": {
      // Los alumnos corren alrededor de la pista; el monitor en el centro.
      const students = Array.from({ length: STUDENTS }, (_, i) =>
        perimeter(tt * 0.06 + i / STUDENTS, 12)
      );
      return { coach: { x: NET_X, y: MID_Y }, students, balls: [] };
    }
    case "tee": {
      // Alumno 1 golpea desde la torre con el monitor detrás; la bola va al
      // aro del otro campo. Los demás, por parejas, hacen sombras.
      const tee = { x: COURT.x + 70, y: MID_Y + 4 };
      const hitter = { x: tee.x - 14, y: tee.y + 12 };
      const coach = { x: hitter.x - 18, y: hitter.y + 10 };
      const ring = { x: COURT.x + COURT.w - 60, y: MID_Y - 30 };
      const sway = still ? 0 : Math.sin(tt * 3.2) * 3;
      const students = [
        hitter,
        { x: COURT.x + 40, y: COURT.y + 22 + sway },
        { x: COURT.x + 66, y: COURT.y + 22 - sway },
        { x: COURT.x + 40, y: COURT.y + COURT.h - 22 + sway },
      ];
      const cycle = (tt * 0.45) % 1;
      const balls =
        cycle < 0.15
          ? [{ ball: { x: tee.x, y: tee.y - 10 }, shadow: null }]
          : [flight(tee, ring, (cycle - 0.15) / 0.85, 40)];
      return { coach, students, balls, tee, ring };
    }
    case "guided": {
      // Monitor junto al alumno, le lanza bolas cortas y le guía el gesto.
      const hitter = { x: COURT.x + COURT.w - 60, y: MID_Y + 8 };
      const coach = { x: hitter.x - 26, y: hitter.y - 18 };
      const students = Array.from({ length: STUDENTS }, (_, i) =>
        i === 0
          ? hitter
          : { x: COURT.x + COURT.w + 22, y: COURT.y + 30 + i * 30 }
      );
      const cycle = (tt * 0.6) % 1;
      const balls = [
        flight(
          { x: coach.x + 6, y: coach.y + 4 },
          { x: hitter.x - 8, y: hitter.y - 4 },
          cycle,
          20
        ),
      ];
      return { coach, students, balls };
    }
    case "juggle": {
      // Cada alumno, repartido por su zona, mantiene la pelota sobre la
      // raqueta mientras camina despacio.
      const homes = [
        { x: COURT.x + 70, y: COURT.y + 45 },
        { x: COURT.x + 120, y: COURT.y + COURT.h - 40 },
        { x: COURT.x + COURT.w - 120, y: COURT.y + 42 },
        { x: COURT.x + COURT.w - 70, y: COURT.y + COURT.h - 45 },
      ];
      const students = homes.map((h, i) => ({
        x: h.x + Math.cos(tt * 0.5 + i * 1.7) * 14,
        y: h.y + Math.sin(tt * 0.5 + i * 1.7) * 10,
      }));
      const balls = students.map((s, i) => {
        const hop = Math.abs(Math.sin(tt * 3.4 + i * 0.9)) * 12;
        return {
          ball: { x: s.x + 9, y: s.y - 10 - hop },
          shadow: null,
        };
      });
      return { coach: { x: NET_X, y: MID_Y }, students, balls };
    }
    case "rally": {
      // Monitor a la izquierda lanzando; alumno activo a la derecha y el
      // resto haciendo fila detrás. La bola cruza la red y bota.
      const coach = { x: COURT.x + 46, y: MID_Y };
      const hitter = { x: COURT.x + COURT.w - 52, y: MID_Y + 6 };
      const students = Array.from({ length: STUDENTS }, (_, i) =>
        i === 0
          ? hitter
          : { x: COURT.x + COURT.w + 22, y: COURT.y + 30 + i * 30 }
      );
      const cycle = (tt * 0.6) % 2; // ida (0-1) y vuelta (1-2)
      const forward = cycle < 1;
      const p = forward ? cycle : cycle - 1;
      const from = forward ? coach : hitter;
      const to = forward ? hitter : coach;
      return { coach, students, balls: [flight(from, to, p)] };
    }
    case "pairs": {
      // Dos parejas pelotean a media pista, una arriba y otra abajo.
      const rows = [COURT.y + 38, COURT.y + COURT.h - 38];
      const students = [
        { x: NET_X - 48, y: rows[0] },
        { x: NET_X + 48, y: rows[0] },
        { x: NET_X - 48, y: rows[1] },
        { x: NET_X + 48, y: rows[1] },
      ];
      const balls = [0, 1].map((pair) => {
        const a = students[pair * 2];
        const b = students[pair * 2 + 1];
        const cycle = (tt * 0.55 + pair * 0.5) % 2;
        const forward = cycle < 1;
        const p = forward ? cycle : cycle - 1;
        return flight(forward ? a : b, forward ? b : a, p, 26);
      });
      return {
        coach: { x: NET_X, y: COURT.y + COURT.h + 14 },
        students,
        balls,
      };
    }
    case "relay": {
      // Dos equipos tras un cono en el fondo; sale uno de cada fila hasta los
      // aros junto a la red, deja su objeto y vuelve a chocar la mano.
      const rings: Pt[] = [];
      for (const dx of [-62, -40, -18])
        for (const dy of [-22, 0, 22])
          rings.push({ x: NET_X + dx, y: MID_Y + dy });
      const lanes = [MID_Y - 40, MID_Y + 40];
      const cones = lanes.map((y) => ({ x: COURT.x + 14, y }));
      const students: Pt[] = [];
      const balls: SceneFrame["balls"] = [];
      lanes.forEach((y, team) => {
        const raw = tt * 0.32 + team * 0.45;
        const cycle = raw % 1;
        const turn = Math.floor(raw) % 2;
        const target = rings[(Math.floor(raw) * 4 + team * 5) % rings.length];
        const start = cones[team];
        const runner =
          cycle < 0.5
            ? lerpPt(start, target, ease(cycle * 2))
            : lerpPt(target, start, ease((cycle - 0.5) * 2));
        const waiting = { x: COURT.x - 8, y: y + (team === 0 ? -8 : 8) };
        const pair = turn === 0 ? [runner, waiting] : [waiting, runner];
        students.push(...pair);
        if (cycle < 0.5)
          balls.push({
            ball: { x: runner.x + 7, y: runner.y - 8 },
            shadow: null,
          });
      });
      return {
        coach: { x: COURT.x + 70, y: MID_Y },
        students,
        balls,
        rings,
        cones,
      };
    }
    case "shadow": {
      // El monitor lanza; un alumno golpea y su pareja, justo detrás, imita
      // el gesto. La otra pareja hace la escalera de coordinación.
      const coach = { x: COURT.x + 46, y: MID_Y };
      const hitter = { x: COURT.x + COURT.w - 62, y: MID_Y - 12 };
      const swing = still ? 0 : Math.sin(tt * 3.8) * 3;
      const shadow = { x: hitter.x + 18 + swing, y: hitter.y + 8 };
      const ladderY = COURT.y + COURT.h - 16;
      const hop = (i: number) => (still ? 0 : ((tt * 0.35 + i * 0.5) % 1) * 70);
      const students = [
        hitter,
        shadow,
        { x: COURT.x + COURT.w - 110 + hop(0), y: ladderY },
        { x: COURT.x + COURT.w - 110 + hop(1), y: ladderY },
      ];
      const cycle = (tt * 0.55) % 1;
      return {
        coach,
        students,
        balls: [flight(coach, { x: hitter.x - 8, y: hitter.y }, cycle, 30)],
      };
    }
    case "stations": {
      // Cinco estaciones; los alumnos rotan a la siguiente cada pocos segundos.
      const cones = [
        { x: COURT.x + 50, y: COURT.y + 32 },
        { x: COURT.x + 50, y: COURT.y + COURT.h - 32 },
        { x: COURT.x + COURT.w - 100, y: COURT.y + 32 },
        { x: COURT.x + COURT.w - 100, y: COURT.y + COURT.h - 32 },
        { x: COURT.x + COURT.w - 34, y: MID_Y },
      ];
      const PERIOD = 4;
      const round = Math.floor(tt / PERIOD);
      const local = (tt % PERIOD) / PERIOD;
      const moving = !still && local > 0.8;
      const students = Array.from({ length: STUDENTS }, (_, i) => {
        const at = cones[(i + round) % cones.length];
        const next = cones[(i + round + 1) % cones.length];
        const base = moving ? lerpPt(at, next, ease((local - 0.8) / 0.2)) : at;
        return { x: base.x + 10, y: base.y + 6 };
      });
      const balls = moving
        ? []
        : students.map((s, i) => ({
            ball: {
              x: s.x + 9,
              y: s.y - 10 - Math.abs(Math.sin(tt * 3.4 + i)) * 10,
            },
            shadow: null,
          }));
      return { coach: { x: NET_X, y: MID_Y }, students, balls, cones };
    }
    case "serve": {
      // Saque desde el fondo: lanzamiento delante, golpe y bola al cuadro.
      const hitter = { x: COURT.x + COURT.w - 8, y: MID_Y + 22 };
      const students = Array.from({ length: STUDENTS }, (_, i) =>
        i === 0
          ? hitter
          : { x: COURT.x + COURT.w + 22, y: COURT.y + 30 + i * 30 }
      );
      const box = { x: COURT.x + COURT.w * 0.22 + 36, y: MID_Y - 34 };
      const cycle = (tt * 0.5) % 1;
      const ball =
        cycle < 0.3
          ? {
              ball: {
                x: hitter.x - 6,
                y: hitter.y - 10 - Math.sin((cycle / 0.3) * Math.PI) * 24,
              },
              shadow: null,
            }
          : flight(
              { x: hitter.x - 6, y: hitter.y - 10 },
              box,
              (cycle - 0.3) / 0.7,
              30
            );
      return {
        coach: { x: NET_X + 30, y: COURT.y + COURT.h + 14 },
        students,
        balls: [ball],
        ring: box,
      };
    }
    case "game": {
      // "Vidas": cada alumno golpea desde el cono la bola del monitor; el
      // eliminado espera al otro lado e intenta cogerla con la mano.
      const cone = { x: COURT.x + COURT.w - 14, y: MID_Y };
      const hitter = { x: cone.x - 10, y: cone.y + 4 };
      const coach = { x: NET_X + 50, y: MID_Y + 34 };
      const raw = tt * 0.42;
      const cycle = raw % 1;
      const target = {
        x: COURT.x + 60 + ((Math.floor(raw) * 37) % 60),
        y: MID_Y - 40 + ((Math.floor(raw) * 53) % 80),
      };
      const catcherHome = { x: COURT.x + 80, y: MID_Y };
      const catcher = lerpPt(
        catcherHome,
        { x: target.x + 10, y: target.y },
        ease(Math.max(0, (cycle - 0.4) / 0.6)) * 0.85
      );
      const students = [
        hitter,
        { x: COURT.x + COURT.w + 16, y: MID_Y - 22 },
        { x: COURT.x + COURT.w + 16, y: MID_Y + 22 },
        catcher,
      ];
      const ball =
        cycle < 0.35
          ? flight(coach, { x: hitter.x - 6, y: hitter.y }, cycle / 0.35, 18)
          : flight(
              { x: hitter.x - 6, y: hitter.y },
              target,
              (cycle - 0.35) / 0.65,
              46
            );
      return { coach, students, balls: [ball], cones: [cone] };
    }
    case "mirror": {
      // Espejo por parejas, en paralelo: cada pareja frente a frente a los
      // lados de la red; el guía se desplaza y su compañero le copia.
      const rows = [MID_Y - 36, MID_Y + 36];
      const students: Pt[] = [];
      rows.forEach((y, pair) => {
        const lead = still ? 0 : Math.sin(tt * 1.7 + pair * 1.3) * 20;
        const copy = still ? 0 : Math.sin((tt - 0.3) * 1.7 + pair * 1.3) * 20;
        students.push(
          { x: NET_X - 34, y: y + lead },
          { x: NET_X + 34, y: y + copy }
        );
      });
      return {
        coach: { x: NET_X, y: COURT.y + COURT.h + 14 },
        students,
        balls: [],
      };
    }
    case "reaction": {
      // El monitor, en la línea de saque y en el mismo campo que el jugador,
      // lanza la pelota a un lado; el jugador sale rápido a por ella y vuelve
      // al centro. Los demás esperan su turno detrás del fondo.
      const coach = { x: SERVICE_RIGHT, y: MID_Y };
      const ready = { x: COURT.x + COURT.w - 30, y: MID_Y };
      const raw = tt * 0.45;
      const cycle = raw % 1;
      const side = Math.floor(raw) % 2 === 0 ? -1 : 1;
      const target = { x: ready.x - 8, y: MID_Y + side * 46 };
      const player =
        cycle < 0.2
          ? ready
          : cycle < 0.5
            ? lerpPt(ready, target, ease((cycle - 0.2) / 0.3))
            : cycle < 0.62
              ? target
              : lerpPt(target, ready, ease((cycle - 0.62) / 0.38));
      const students = [
        player,
        { x: COURT.x + COURT.w + 24, y: MID_Y - 34 },
        { x: COURT.x + COURT.w + 24, y: MID_Y },
        { x: COURT.x + COURT.w + 24, y: MID_Y + 34 },
      ];
      const balls =
        cycle < 0.2
          ? [{ ball: { x: coach.x + 7, y: coach.y - 8 }, shadow: null }]
          : cycle < 0.5
            ? [flight(coach, target, (cycle - 0.2) / 0.3, 20)]
            : cycle < 0.62
              ? [{ ball: { x: target.x + 7, y: target.y - 8 }, shadow: null }]
              : [];
      return { coach, students, balls };
    }
    case "alley": {
      // Peloteo entre jugadoras desde el fondo, dentro del pasillo de
      // dobles: una pareja en cada pasillo, a la vez.
      const lanes = [
        (COURT.y + SINGLES_TOP) / 2,
        (SINGLES_BOTTOM + COURT.y + COURT.h) / 2,
      ];
      const students: Pt[] = [];
      const balls: SceneFrame["balls"] = [];
      lanes.forEach((y, pair) => {
        const a = { x: COURT.x + 6, y };
        const b = { x: COURT.x + COURT.w - 6, y };
        students.push(a, b);
        const cycle = (tt * 0.45 + pair * 0.5) % 2;
        const forward = cycle < 1;
        const p = forward ? cycle : cycle - 1;
        balls.push(flight(forward ? a : b, forward ? b : a, p, 34));
      });
      return {
        coach: { x: NET_X, y: MID_Y },
        students,
        balls,
        alleys: true,
      };
    }
    case "points": {
      // Reina de la pista desde el fondo, alternando las dos variantes:
      // 1) El monitor lanza al revés de la candidata, que se invierte y
      //    golpea de derecha; la reina juega donde quiera y se disputa el
      //    punto.
      // 2) El monitor lanza a la derecha de la candidata, que cruza corto
      //    (bota en el cuadro de saque) y se juega el punto.
      const coach = { x: NET_X + 28, y: COURT.y + COURT.h + 14 };
      const variant = Math.floor(tt / QUEEN_CYCLE) % 2;
      const local = still ? 0 : tt % QUEEN_CYCLE;
      const f = queenRally(
        variant === 0 ? QUEEN_INSIDE_OUT : QUEEN_SHORT_CROSS,
        local,
        coach
      );
      const students = [
        f.aspirant,
        { x: COURT.x + COURT.w + 24, y: MID_Y + 10 },
        { x: COURT.x + COURT.w + 24, y: MID_Y + 40 },
        f.queen,
      ];
      const labels: NonNullable<SceneFrame["labels"]> = [
        { at: { x: f.queen.x, y: f.queen.y - 14 }, text: "Reina", opacity: 1 },
      ];
      if (f.caption)
        labels.push({
          at: { x: NET_X + 80, y: COURT.y - 4 },
          text: f.caption,
          opacity: f.captionOpacity,
        });
      return {
        coach,
        students,
        balls: f.ball ? [f.ball] : [],
        labels,
      };
    }
    case "elevator": {
      // Ascensor con el servicio: todas sacan a la vez desde 3/4 (entre la
      // línea de servicio y la de fondo). La que mete pasa a la línea de
      // fondo; la que falla se queda. Si desde el fondo vuelve a meter,
      // suma 1 punto y vuelve a empezar desde 3/4.
      const rows = [
        SINGLES_TOP + 16,
        MID_Y - 22,
        MID_Y + 22,
        SINGLES_BOTTOM - 16,
      ];
      const midX = (SERVICE_RIGHT + COURT.x + COURT.w) / 2;
      const baseX = COURT.x + COURT.w + 6;
      const RATE = 0.4;
      const raw = tt * RATE;
      const round = Math.floor(raw);
      const local = raw % 1;
      // Resultado fijo por jugadora y ronda (≈ 60 % de aciertos).
      const makes = (i: number, r: number) => (i * 7 + r * 13 + 3) % 5 < 3;
      // Posición (0 = 3/4, 1 = fondo) al empezar cada ronda.
      const levelAt = (i: number, r: number) => {
        let level = 0;
        for (let k = 0; k < r; k++) {
          if (!makes(i, k)) level = 0;
          else level = level === 0 ? 1 : 0;
        }
        return level;
      };
      const students: Pt[] = [];
      const balls: SceneFrame["balls"] = [];
      const labels: NonNullable<SceneFrame["labels"]> = [];
      rows.forEach((y, i) => {
        const now = levelAt(i, round);
        const before = round > 0 ? levelAt(i, round - 1) : now;
        const xNow = now ? baseX : midX;
        const xBefore = before ? baseX : midX;
        const x = local < 0.2 ? lerp(xBefore, xNow, ease(local / 0.2)) : xNow;
        const pos = { x, y };
        students.push(pos);
        if (local < 0.2) return;
        const hand = { x: x - 6, y: y - 10 };
        const inBall = makes(i, round);
        const target = inBall
          ? {
              x: NET_X - 46 + (i % 2) * 10,
              y: y < MID_Y ? MID_Y + 26 : MID_Y - 26,
            }
          : { x: NET_X + 3, y: y < MID_Y ? MID_Y - 8 : MID_Y + 8 };
        if (local < 0.35) {
          const up = Math.sin(((local - 0.2) / 0.15) * Math.PI) * 22;
          balls.push({ ball: { x: hand.x, y: hand.y - up }, shadow: null });
        } else if (local < 0.8) {
          balls.push(
            flight(hand, target, (local - 0.35) / 0.45, inBall ? 30 : 16)
          );
        }
        // Mete desde el fondo: +1 que sube desde la jugadora.
        if (inBall && now === 1 && local >= 0.6) {
          const p = (local - 0.6) / 0.4;
          labels.push({
            at: { x: pos.x, y: pos.y - 14 - p * 22 },
            text: "+1",
            opacity: p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3,
          });
        }
      });
      return {
        coach: { x: NET_X + 30, y: COURT.y + COURT.h + 14 },
        students,
        balls,
        labels,
      };
    }
    case "volley": {
      // Voleas: dos alumnos junto a la red; el monitor lanza desde el otro
      // campo y vuelven la bola sin dejarla botar. El resto espera en fila.
      const coach = { x: SERVICE_LEFT_X, y: MID_Y };
      const volleyers = [
        { x: NET_X + 26, y: MID_Y - 30 },
        { x: NET_X + 26, y: MID_Y + 30 },
      ];
      const students = [
        ...volleyers,
        { x: COURT.x + COURT.w + 24, y: MID_Y - 16 },
        { x: COURT.x + COURT.w + 24, y: MID_Y + 16 },
      ];
      const raw = tt * 0.7;
      const who = Math.floor(raw) % 2;
      const p = raw % 1;
      const hitter = volleyers[who];
      const balls =
        p < 0.55
          ? [airFlight(coach, { x: hitter.x - 6, y: hitter.y }, p / 0.55, 20)]
          : [
              airFlight(
                { x: hitter.x - 6, y: hitter.y },
                { x: COURT.x + 70, y: MID_Y + (who ? 30 : -30) },
                (p - 0.55) / 0.45,
                16
              ),
            ];
      return { coach, students, balls };
    }
    case "tag": {
      // Persecución: los alumnos corren por la pista y uno (1) persigue al
      // más cercano siguiendo su rastro.
      const paths = [0, 1, 2].map((i) => ({
        x: NET_X + Math.sin(tt * 0.9 + i * 2.1) * 120,
        y: MID_Y + Math.sin(tt * 1.3 + i * 1.4) * 55,
      }));
      const target = paths[Math.floor(tt / 4) % 3];
      const lagged = {
        x:
          NET_X +
          Math.sin((tt - 0.5) * 0.9 + (Math.floor(tt / 4) % 3) * 2.1) * 120,
        y:
          MID_Y +
          Math.sin((tt - 0.5) * 1.3 + (Math.floor(tt / 4) % 3) * 1.4) * 55,
      };
      const chaser = still
        ? { x: NET_X, y: MID_Y }
        : lerpPt(lagged, target, 0.2);
      return {
        coach: { x: NET_X, y: COURT.y + COURT.h + 14 },
        students: [chaser, ...paths],
        balls: [],
        labels: [
          { at: { x: chaser.x, y: chaser.y - 13 }, text: "Pilla", opacity: 1 },
        ],
      };
    }
    case "match": {
      // Puntos desde el fondo: dos alumnos juegan el punto; los demás
      // esperan su turno en fila junto a la pista.
      const ys = [MID_Y - 40, MID_Y + 10, MID_Y - 10, MID_Y + 40];
      const raw = tt * 0.5;
      const shot = Math.floor(raw);
      const p = raw % 1;
      const left = { x: COURT.x + 10, y: ys[shot % 4] };
      const right = { x: COURT.x + COURT.w - 10, y: ys[(shot + 2) % 4] };
      const prevLeft = { x: COURT.x + 10, y: ys[(shot + 3) % 4] };
      const prevRight = { x: COURT.x + COURT.w - 10, y: ys[(shot + 1) % 4] };
      const a = lerpPt(prevLeft, left, ease(Math.min(1, p * 1.6)));
      const b = lerpPt(prevRight, right, ease(Math.min(1, p * 1.6)));
      const forward = shot % 2 === 0;
      return {
        coach: { x: NET_X + 24, y: COURT.y + COURT.h + 14 },
        students: [
          a,
          b,
          { x: COURT.x + COURT.w + 24, y: MID_Y + 20 },
          { x: COURT.x + COURT.w + 24, y: MID_Y + 48 },
        ],
        balls: [flight(forward ? a : b, forward ? b : a, p, 40)],
      };
    }
    case "circuit": {
      // Circuito: zigzag entre conos y vuelta; los alumnos lo recorren en
      // fila, uno detrás de otro.
      const cones = [0, 1, 2, 3, 4].map((i) => ({
        x: COURT.x + 70 + i * 50,
        y: MID_Y + (i % 2 ? 28 : -28),
      }));
      const path = [
        { x: COURT.x + 30, y: MID_Y },
        ...cones.map((c) => ({ x: c.x, y: c.y + (c.y < MID_Y ? 16 : -16) })),
        { x: COURT.x + COURT.w - 30, y: MID_Y },
        { x: COURT.x + COURT.w - 30, y: COURT.y + COURT.h - 12 },
        { x: COURT.x + 30, y: COURT.y + COURT.h - 12 },
      ];
      const students = Array.from({ length: STUDENTS }, (_, i) =>
        along(path, still ? i * 0.12 : tt * 0.07 + i * 0.12)
      );
      return {
        coach: { x: NET_X, y: COURT.y + 10 },
        students,
        balls: [],
        cones,
      };
    }
    case "minitennis": {
      // Minitenis: puntos suaves dentro de los cuadros de saque, una pareja
      // en cada mitad de la pista.
      const pairs = [
        [
          { x: NET_X - 44, y: MID_Y - 34 },
          { x: NET_X + 44, y: MID_Y - 34 },
        ],
        [
          { x: NET_X - 44, y: MID_Y + 34 },
          { x: NET_X + 44, y: MID_Y + 34 },
        ],
      ];
      const students: Pt[] = [];
      const balls: SceneFrame["balls"] = [];
      pairs.forEach(([a0, b0], i) => {
        const sway = still ? 0 : Math.sin(tt * 2 + i) * 8;
        const a = { x: a0.x, y: a0.y + sway };
        const b = { x: b0.x, y: b0.y - sway };
        students.push(a, b);
        const cycle = (tt * 0.8 + i * 0.5) % 2;
        const forward = cycle < 1;
        balls.push(
          flight(
            forward ? a : b,
            forward ? b : a,
            forward ? cycle : cycle - 1,
            14
          )
        );
      });
      return {
        coach: { x: NET_X, y: COURT.y + COURT.h + 14 },
        students,
        balls,
      };
    }
    case "neutral": {
      // Cesta: el monitor, cerca y con la cesta, lanza al primero de la fila;
      // golpea, la bola cruza la red y pasa al final de la fila. Así cada
      // actividad sin organización propia se ve como un ejercicio de golpeo.
      const coach = { x: NET_X + 34, y: MID_Y - 6 };
      const spot = { x: NET_X + 78, y: MID_Y + 10 };
      const queue = (k: number) => ({
        x: NET_X + 112 + k * 18,
        y: COURT.y + COURT.h - 18,
      });
      const target = { x: COURT.x + 70, y: MID_Y - 26 };
      const cycleLen = 2.4;
      const turn = Math.floor(tt / cycleLen);
      const c = (tt % cycleLen) / cycleLen;
      const students = Array.from({ length: STUDENTS }, (_, i) => {
        // Puesto de cada alumno en la fila en este turno (0 = golpea).
        const pos = (i - turn + STUDENTS * 1000) % STUDENTS;
        const prevPos = (pos + 1) % STUDENTS;
        const at = (k: number) => (k === 0 ? spot : queue(k - 1));
        // Al empezar el turno cada uno avanza un puesto.
        const move = ease(c / 0.25);
        if (still) return at(pos);
        if (pos === STUDENTS - 1) {
          // El que acaba de golpear vuelve rodeando por fuera.
          const from = at(0);
          const to = at(pos);
          const mid = { x: (from.x + to.x) / 2 + 10, y: COURT.y + COURT.h + 8 };
          return move < 0.5
            ? lerpPt(from, mid, move * 2)
            : lerpPt(mid, to, (move - 0.5) * 2);
        }
        return lerpPt(at(prevPos), at(pos), move);
      });
      const basket = { x: coach.x + 12, y: coach.y + 12 };
      let balls: SceneFrame["balls"] = [];
      if (!still) {
        if (c >= 0.25 && c < 0.55)
          balls = [airFlight(coach, spot, (c - 0.25) / 0.3, 10)];
        else if (c >= 0.55 && c < 0.95)
          balls = [flight(spot, target, (c - 0.55) / 0.4, 30)];
      }
      return {
        coach,
        students,
        balls,
        basket,
        cones: [target],
      };
    }
    case "talk": {
      // Charla en la pizarra: alumnos sentados en semicírculo atendiendo y
      // el monitor explica dibujando.
      const board = { x: NET_X - 46, y: MID_Y - 30 };
      const coach = {
        x: board.x + 30 + (still ? 0 : Math.sin(tt * 0.9) * 6),
        y: board.y + 18,
      };
      const students = Array.from({ length: STUDENTS }, (_, i) => {
        const a = Math.PI * (0.15 + (0.7 * i) / (STUDENTS - 1));
        return {
          x: board.x + Math.cos(a) * 62 + 10,
          y:
            board.y +
            20 +
            Math.sin(a) * 58 +
            (still ? 0 : Math.sin(tt * 2 + i) * 1.2),
        };
      });
      const ink = still ? 1 : (tt % 6) / 5;
      return {
        coach,
        students,
        balls: [],
        board: { ...board, ink: Math.min(1, ink) },
      };
    }
    case "rest": {
      // Todos al banco, junto a la red.
      const students = Array.from({ length: STUDENTS }, (_, i) => ({
        x: NET_X - 75 + i * 30,
        y: COURT.y + COURT.h + 14,
      }));
      return {
        coach: { x: NET_X + 75, y: COURT.y + COURT.h + 14 },
        students,
        balls: [],
      };
    }
    case "cooldown": {
      // Corro en el centro con respiración lenta.
      const r = 34 + (still ? 0 : Math.sin(tt * 1.2) * 3);
      const pos = (i: number) => {
        const a = (i / (STUDENTS + 1)) * Math.PI * 2 - Math.PI / 2;
        return { x: NET_X + Math.cos(a) * r, y: MID_Y + Math.sin(a) * r };
      };
      return {
        coach: pos(STUDENTS),
        students: Array.from({ length: STUDENTS }, (_, i) => pos(i)),
        balls: [],
      };
    }
    default: {
      const students = Array.from({ length: STUDENTS }, (_, i) => ({
        x: COURT.x + COURT.w - 40,
        y: COURT.y + 25 + i * 33,
      }));
      return { coach: { x: COURT.x + 40, y: MID_Y }, students, balls: [] };
    }
  }
}

const BLEND_SECONDS = 0.8;

function Court({
  timeline,
  t,
  step,
  phase,
  ballColor,
  reduceMotion,
}: {
  timeline: AnimationTimeline;
  t: number;
  step: AnimationStep | null;
  phase: "intro" | "steps" | "outro";
  ballColor: string;
  reduceMotion: boolean;
}) {
  const steps = timeline.steps;
  const idx = step ? steps.indexOf(step) : -1;
  const diagram =
    (phase === "steps" ? step?.diagram : timeline.introDiagram) ?? null;
  const scene: AnimationScene | "idle" =
    phase === "steps" && step ? step.scene : "idle";
  const prevStep = idx > 0 ? steps[idx - 1] : null;
  const prevScene: AnimationScene | "idle" = prevStep ? prevStep.scene : "idle";

  // Cada escena empieza desde su principio al llegar a la actividad.
  const localT = step ? Math.max(0, t - step.start) : t;
  let frame = sceneFrame(scene, localT, reduceMotion);
  // Transición suave entre escenas genéricas: los jugadores se desplazan a
  // su nueva posición en lugar de saltar; bolas y material aparecen al llegar.
  if (
    step &&
    !diagram &&
    !prevStep?.diagram &&
    prevScene !== scene &&
    !reduceMotion
  ) {
    const p = ease((t - step.start) / BLEND_SECONDS);
    if (p < 1) {
      const prev = sceneFrame(
        prevScene,
        prevStep ? t - prevStep.start : t,
        reduceMotion
      );
      frame = {
        coach: lerpPt(prev.coach, frame.coach, p),
        students: frame.students.map((s, i) => lerpPt(prev.students[i], s, p)),
        balls: p > 0.85 ? frame.balls : [],
        tee: p > 0.5 ? frame.tee : undefined,
        ring: p > 0.5 ? frame.ring : undefined,
        rings: p > 0.5 ? frame.rings : undefined,
        cones: p > 0.5 ? frame.cones : undefined,
        labels: p > 0.85 ? frame.labels : undefined,
      };
    }
  }

  const accent = step ? blockColor(step.blockIndex) : "#D6FF38";
  const dim = scene === "rest";

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="block h-auto w-full"
      role="img"
      aria-label={step ? `${step.blockTitle}: ${step.title}` : "Pista"}
    >
      <CourtBase dim={dim} alleys={!diagram && frame.alleys} />
      <BlockStripe color={accent} />

      {diagram ? (
        // Entra con un fundido corto para que el cambio no sea un salto.
        <g opacity={reduceMotion ? 1 : Math.min(1, 0.15 + localT / 0.45)}>
          <DiagramLayer
            diagram={diagram}
            time={reduceMotion ? 0 : localT}
            ballColor={ballColor}
          />
        </g>
      ) : (
        <SceneLayer frame={frame} ballColor={ballColor} />
      )}

      {/* Descanso: gota de agua */}
      {dim && (
        <g
          transform={`translate(${NET_X} ${MID_Y - 4}) scale(${
            reduceMotion ? 1 : 1 + Math.sin(t * 4) * 0.08
          })`}
        >
          <circle r={26} fill="#050505" opacity={0.55} />
          <path
            d="M0 -15 C 8 -4, 11 2, 11 6 A 11 11 0 0 1 -11 6 C -11 2, -8 -4, 0 -15 Z"
            fill="#7DD3FC"
          />
        </g>
      )}
    </svg>
  );
}

/** Jugadores, bolas y material de una escena genérica. */
function SceneLayer({
  frame,
  ballColor,
}: {
  frame: SceneFrame;
  ballColor: string;
}) {
  return (
    <g>
      {/* Material: aros y conos */}
      {frame.rings?.map((r, i) => (
        <circle
          key={`r${i}`}
          cx={r.x}
          cy={r.y}
          r={8}
          fill="none"
          stroke="#FACC15"
          strokeWidth={2}
        />
      ))}
      {frame.cones?.map((c, i) => (
        <ConeMarker key={`c${i}`} x={c.x} y={c.y} />
      ))}

      {/* Material: aro (diana) y torre/tee */}
      {frame.ring && (
        <circle
          cx={frame.ring.x}
          cy={frame.ring.y}
          r={13}
          fill="none"
          stroke="#FACC15"
          strokeWidth={3}
        />
      )}
      {frame.tee && (
        <g>
          <rect
            x={frame.tee.x - 2}
            y={frame.tee.y - 6}
            width={4}
            height={12}
            fill="#F97316"
          />
          <rect
            x={frame.tee.x - 6}
            y={frame.tee.y + 5}
            width={12}
            height={3}
            rx={1}
            fill="#F97316"
          />
        </g>
      )}
      {frame.basket && (
        <g>
          <rect
            x={frame.basket.x - 8}
            y={frame.basket.y - 6}
            width={16}
            height={12}
            rx={2}
            fill="#0F766E"
            stroke="#CCFBF1"
            strokeWidth={1}
          />
          <circle
            cx={frame.basket.x - 3}
            cy={frame.basket.y - 1}
            r={3}
            fill={ballColor}
          />
          <circle
            cx={frame.basket.x + 3}
            cy={frame.basket.y + 1.5}
            r={3}
            fill={ballColor}
          />
        </g>
      )}
      {frame.board && (
        <g>
          <rect
            x={frame.board.x - 22}
            y={frame.board.y - 15}
            width={44}
            height={30}
            rx={2}
            fill="#F4F4F1"
            stroke="#050505"
            strokeWidth={1}
          />
          <path
            d={`M ${frame.board.x - 15} ${frame.board.y + 6} q 8 -16 16 -4 t 13 -6`}
            fill="none"
            stroke="#1D5A96"
            strokeWidth={1.6}
            strokeDasharray={`${frame.board.ink * 60} 60`}
          />
        </g>
      )}

      {/* Sombras de las bolas */}
      {frame.balls.map(
        (b, i) =>
          b.shadow && (
            <ellipse
              key={`s${i}`}
              cx={b.shadow.x}
              cy={b.shadow.y + 3}
              rx={5}
              ry={2}
              fill="#000"
              opacity={0.35}
            />
          )
      )}

      {/* Alumnos */}
      {frame.students.map((s, i) => (
        <StudentMarker key={i} x={s.x} y={s.y} label={String(i + 1)} />
      ))}

      {/* Monitor */}
      <CoachMarker x={frame.coach.x} y={frame.coach.y} />

      {frame.balls.map((b, i) => (
        <BallMarker key={`b${i}`} x={b.ball.x} y={b.ball.y} color={ballColor} />
      ))}

      {frame.labels?.map((l, i) => (
        <text
          key={`l${i}`}
          x={l.at.x}
          y={l.at.y}
          textAnchor="middle"
          fontSize={l.text.length > 2 ? 8.5 : 12}
          fontWeight={800}
          fill="#D6FF38"
          stroke="#050505"
          strokeWidth={0.6}
          opacity={l.opacity}
        >
          {l.text}
        </text>
      ))}
    </g>
  );
}
