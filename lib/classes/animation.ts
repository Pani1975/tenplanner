// Animación de los bloques de una clase (prueba piloto).
//
// Convierte los bloques/items de una clase en una línea de tiempo que
// reproduce ClassAnimationPlayer: cada actividad se explica frase a frase
// (con su descripción completa) mientras la pista muestra la organización.
// La duración de cada actividad depende de cuánto texto hay que leer, no de
// sus minutos reales (esos los marca el reloj de la clase).
//
// La lógica vive aquí, separada del componente, para poder testearla y
// para extenderla a todas las clases cuando se valide el piloto: basta con
// ampliar `hasClassAnimation`.

import { buildTimeline } from "@/lib/exercise-diagrams/animate";
import type { Diagram } from "@/lib/exercise-diagrams/types";
import {
  DEFAULT_BLOCK_ITEM_DURATION,
  resolveItemKind,
  type BlockItemKind,
} from "@/lib/block-items";

export function hasClassAnimation(
  _classId?: string,
  _animationEnabled?: boolean | null
): boolean {
  // Todas las clases tienen animación: se genera de sus bloques y cada
  // ejercicio puede fijar su escena (exercises.animation_scene).
  return true;
}

// Sesiones con animación (piloto): se van añadiendo una a una.
const ANIMATED_SESSION_IDS = new Set([
  "9113f402-0ed1-4537-9e79-17e4775b4504", // 261016_Galácticas
]);

export function hasSessionAnimation(sessionId: string): boolean {
  return ANIMATED_SESSION_IDS.has(sessionId);
}

/** Duración máxima de la animación completa, en segundos. */
export const ANIMATION_MAX_SECONDS = 480;
/** Tope de tiempo que se reserva para ver entera una coreografía. */
const SCENE_MAX_SECONDS = 20;
/** Velocidad de lectura cómoda (caracteres por segundo). */
const READ_CHARS_PER_SEC = 16;
/** Pausa extra por frase para que el ojo salte a la siguiente. */
const SENTENCE_BASE_SECONDS = 1.2;
/** Tiempo con solo el título en pantalla antes de la primera frase. */
const STEP_LEAD_SECONDS = 2;
/** Margen al final de cada actividad para terminar de leer. */
const STEP_TAIL_SECONDS = 1.5;
const MIN_STEP_SECONDS = 4.5;
/** Escenas que necesitan más tiempo para verse completas. */
const SCENE_MIN_SECONDS: Partial<Record<AnimationScene, number>> = {
  // Las dos variantes de la reina de la pista, enteras.
  points: 2 * 6.7 + 1,
  // Varias rondas de saque para que se vea subir al fondo y el +1.
  elevator: 12,
};
const REST_SECONDS = 5;
const REST_LEAD_SECONDS = 0.6;
const INTRO_LEAD_SECONDS = 2.5;
const OUTRO_SECONDS = 4;

export type AnimationScene =
  | "warmup"
  | "tee"
  | "guided"
  | "juggle"
  | "rally"
  | "pairs"
  | "relay"
  | "shadow"
  | "stations"
  | "serve"
  | "game"
  | "mirror"
  | "reaction"
  | "alley"
  | "points"
  | "elevator"
  | "volley"
  | "tag"
  | "match"
  | "circuit"
  | "minitennis"
  | "neutral"
  | "talk"
  | "rest"
  | "cooldown";

export interface AnimationInputItem {
  kind?: string | null;
  exerciseId?: string | null;
  exerciseName?: string | null;
  exerciseDescription?: string | null;
  exerciseObjectives?: string | null;
  freeText?: string | null;
  title?: string | null;
  durationMinutes?: number | null;
  stations?: unknown;
  /** Notas del monitor sobre el elemento. */
  notes?: string | null;
  /** Escena fijada en la ficha del ejercicio (manda sobre la deducida). */
  animationScene?: string | null;
  /** Esquema animado del ejercicio de biblioteca (si tiene). */
  diagram?: Diagram | null;
}

export interface AnimationInputBlock {
  orderIndex: number;
  title?: string | null;
  items: AnimationInputItem[];
}

export interface AnimationSentence {
  /** Etiqueta opcional ("RETO", "Organización"…) extraída del texto. */
  label: string | null;
  text: string;
  /** Segundo de la animación en el que aparece. */
  at: number;
}

export interface AnimationStep {
  blockIndex: number; // 0..n-1 (posición del bloque)
  blockTitle: string;
  title: string;
  sentences: AnimationSentence[];
  kind: BlockItemKind;
  isRest: boolean;
  scene: AnimationScene;
  minutes: number;
  /** Minuto de la clase en el que empieza la actividad. */
  classStartMin: number;
  /** Esquema animado del ejercicio: sustituye a la escena genérica. */
  diagram?: Diagram;
  /** Segundo de la animación en el que empieza / acaba. */
  start: number;
  end: number;
}

export interface AnimationTimeline {
  /** Objetivos de la clase, frase a frase, durante la presentación. */
  intro: AnimationSentence[];
  steps: AnimationStep[];
  totalClassMinutes: number;
  introSeconds: number;
  /** Escena de la presentación (el grupo escucha al monitor). */
  introDiagram?: Diagram;
  /** Fin de la última actividad (empieza el cierre). */
  stepsEnd: number;
  totalSeconds: number;
}

const DEFAULT_BLOCK_TITLES = [
  "Bloque inicial",
  "Bloque principal",
  "Bloque final",
];

function isRestItem(item: AnimationInputItem, kind: BlockItemKind) {
  if (kind === "warmup") return true;
  const name = (item.title ?? item.exerciseName ?? "").trim().toLowerCase();
  return name === "descanso" || name.startsWith("descanso ");
}

export const ANIMATION_SCENES: readonly AnimationScene[] = [
  "warmup",
  "tee",
  "guided",
  "juggle",
  "rally",
  "pairs",
  "relay",
  "shadow",
  "stations",
  "serve",
  "game",
  "mirror",
  "reaction",
  "alley",
  "points",
  "elevator",
  "volley",
  "tag",
  "match",
  "circuit",
  "minitennis",
  "neutral",
  "talk",
  "rest",
  "cooldown",
];

export function isAnimationScene(v: unknown): v is AnimationScene {
  return (
    typeof v === "string" && (ANIMATION_SCENES as readonly string[]).includes(v)
  );
}

/** Título corto para un texto libre largo sin nombre. */
function titleFromText(text: string | null | undefined): string {
  if (!text) return "";
  const named = text.match(/\b(rey|reina) de la pista\b/i);
  if (named)
    return `${named[1][0].toUpperCase()}${named[1].slice(1).toLowerCase()} de la pista`;
  const words = text.trim().split(/\s+/);
  let out = "";
  for (const w of words) {
    if ((out + " " + w).trim().length > 48) break;
    out = (out + " " + w).trim();
  }
  return out.length < text.trim().length ? `${out}…` : out;
}

function sceneFor(
  blockPos: number,
  blockCount: number,
  isRest: boolean,
  kind: BlockItemKind,
  title: string,
  body: string
): AnimationScene {
  if (isRest) return "rest";
  if (kind === "stations") return "stations";
  const isFirst = blockPos === 0 && blockCount > 1;
  const isLast = blockPos === blockCount - 1 && blockCount > 1;
  // El título manda (es lo más concreto); si no dice nada, la descripción.
  return (
    sceneFromText(title.toLowerCase(), isFirst, isLast, true) ??
    sceneFromText(`${title} ${body}`.toLowerCase(), isFirst, isLast, false) ??
    // Sin organización reconocible: cesta con el monitor; al final de la
    // clase, la charla de cierre.
    (isLast ? "talk" : "neutral")
  );
}

function sceneFromText(
  t: string,
  isFirst: boolean,
  isLast: boolean,
  isTitle: boolean
): AnimationScene | null {
  const isGame = /\bvidas\b|eliminad/.test(t);
  // Ejercicios con organización propia, en cualquier bloque.
  // (En la torre/tee "espejo" describe las sombras, no el ejercicio.)
  if (/\bespejo\b/.test(t) && !/\btorre\b|\btee\b/.test(t)) return "mirror";
  if (/\breacci[oó]n\b|\breactiv[ao]s?\b/.test(t)) return "reaction";
  if (/pasillo de dobles/.test(t)) return "alley";
  if (/\bascensor\b/.test(t) && /\bsaque\b|\bservicio\b|\bsirven\b/.test(t))
    return "elevator";
  if (
    /\b(rey|reina) de la pista|\bpuntos? en (el|los) cuadros? de saque/.test(t)
  )
    return "points";
  // Charla, pizarra, objetivos o trabajo mental sin pelota.
  if (
    /pizarra|charla|visualiza|reflexi|autoan[aá]lisis|objetivo del d[ií]a|compromiso|\bfrase\b|en dos palabras|\bdiario\b|rutina mental|plan de partido|repaso de|puesta en com[uú]n|\bvalores\b|comunicaci[oó]n con/.test(
      t
    ) &&
    !/\bpelotea|\bcesta\b|\bpuntos?\b.*\bjuega/.test(t)
  )
    return "talk";
  if (/estira|respira|relaj|vuelta a la calma|\bcorro\b|masaje/.test(t))
    return "cooldown";
  if (isFirst && /pelote[oa]n?\b|\bpelotear\b/.test(t)) return "pairs";
  if (/\brelevos?\b/.test(t) || (/\baros?\b/.test(t) && /\bequipos?\b/.test(t)))
    return "relay";
  if (/malabar|toques|(sobre|encima de) las cuerdas|autotoque/.test(t))
    return "juggle";
  if (
    /\bpilla|\bpillar|persecuci|\bpolic[ií]as\b|\bladrones\b|atrapa(r)? a/.test(
      t
    )
  )
    return "tag";
  if (
    !(isTitle && /raqueta|pelota|\bbola\b/.test(t)) &&
    /escalera|coordinaci|sprint|pliometr|\bcore\b|\bfuerza\b|saltos?\b|comba|\bgomas?\b|movilidad|equilibrio|activaci[oó]n f[ií]sica|circuito|autocargas|preventiv|\bhombro\b/.test(
      t
    )
  )
    return isFirst ? "warmup" : "circuit";
  if (isFirst && /\bcorr(e|er|en|iendo)\b|carrera|trote|desplazamiento/.test(t))
    return "warmup";
  if (/\btorre\b|\btee\b/.test(t)) return "tee";
  // "zona de servicio" es solo un lugar de la pista, no un saque.
  if (
    /\bsaque\b|\bsacar[aá]n?\b|\bsirven\b/.test(t) ||
    (isTitle && /\brestos?\b/.test(t)) ||
    /(?<!zona de )\bservicio\b/.test(t)
  )
    return "serve";
  // "guiada" antes que "malabares": "la mano sobre las cuerdas" del monitor
  // describe un golpe guiado, no un ejercicio de control de pelota.
  if (/guiad|mano sobre|acompaña/.test(t)) return "guided";
  if (/\bsombra\b/.test(t)) return "shadow";
  if (isGame) return "game";
  if (/mini-?tenis|cuadros? de saque/.test(t)) return "minitennis";
  if (
    /\bvoleas?\b|\bvolear\b|\bremates?\b|\bglobos?\b|\ben la red\b|aproximaci/.test(
      t
    )
  )
    return "volley";
  if (
    /\bpartidos?\b|\bpuntos?\b|\bdobles\b|\bjuegos?\b|\bset\b|tie-?break|\bmarcador\b|\bventaja\b/.test(
      t
    )
  )
    return "match";
  if (/\bcesta\b|\bcesto\b/.test(t)) return "neutral";
  if (
    /pelote[oa]n?\b|\bpelotear\b|\bcruzad|\bparalelo|\brally\b|intercambio/.test(
      t
    )
  )
    return "pairs";
  if (
    /\b(monitor|entrenador|profesor)\b/.test(t) &&
    /\blanz|aliment|\benv[ií]a/.test(t)
  )
    return "rally";
  return null;
}

const LABEL_RE = /^([A-ZÁÉÍÓÚÑa-záéíóúñ][\wÁÉÍÓÚÑáéíóúñ ]{1,22}):\s+(.+)$/;

/**
 * Parte un texto en frases legibles. Respeta los saltos de línea, separa en
 * puntos/exclamaciones/interrogaciones y en listas "1) … 2) …", junta los
 * trozos muy cortos (p. ej. "NIVEL 1.") con la frase siguiente y extrae
 * etiquetas del tipo "RETO: …".
 */
export function splitSentences(
  text: string | null | undefined
): { label: string | null; text: string }[] {
  if (!text) return [];
  const pieces = text
    .split(/\n+/)
    .flatMap((line) =>
      line
        .split(/(?<=[.!?…])\s+(?=[¡¿"«(A-ZÁÉÍÓÚÑ0-9])|\s+(?=\d+\)\s)/)
        .map((p) => p.trim())
    )
    .filter(Boolean);

  const merged: string[] = [];
  let carry = "";
  for (const p of pieces) {
    const joined = carry ? `${carry} ${p}` : p;
    if (joined.length < 14) carry = joined;
    else {
      merged.push(joined);
      carry = "";
    }
  }
  if (carry) {
    if (merged.length) merged[merged.length - 1] += ` ${carry}`;
    else merged.push(carry);
  }

  return merged.map((s) => {
    const m = s.match(LABEL_RE);
    // Una etiqueta es corta y no es una frase normal con dos puntos.
    if (m && m[1].split(" ").length <= 3)
      return { label: m[1].trim(), text: m[2].trim() };
    return { label: null, text: s };
  });
}

function readSeconds(text: string) {
  return SENTENCE_BASE_SECONDS + text.length / READ_CHARS_PER_SEC;
}

/** Nombres de las estaciones de un bloque (los que tengan). */
export function stationNames(stations: unknown): string[] {
  return (Array.isArray(stations) ? stations : [])
    .map((st) => {
      const o = st as { exerciseName?: string | null; title?: string | null };
      return (o?.exerciseName || o?.title || "").trim();
    })
    .filter(Boolean);
}

/** Actividad sin nada que enseñar (p. ej. su ejercicio se borró). */
function isEmptyItem(item: AnimationInputItem, kind: BlockItemKind) {
  return (
    kind !== "warmup" &&
    kind !== "stations" &&
    !item.exerciseId &&
    ![item.exerciseName, item.title, item.freeText, item.notes].some((t) =>
      t?.trim()
    )
  );
}

const REST_FALLBACK = "Agua, recoger pelotas y breve comentario del monitor.";

function restText(item: AnimationInputItem) {
  const raw = (item.freeText ?? "").trim();
  // "DESCANSO (1 min): agua, …" → "Agua, …"
  const clean = raw.replace(/^descanso\s*(\([^)]*\))?\s*:?\s*/i, "");
  if (!clean) return REST_FALLBACK;
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

export function buildAnimationTimeline(
  blocks: AnimationInputBlock[],
  options: {
    objectives?: string | null;
    maxSeconds?: number;
    /** Escena de los descansos y de la presentación. */
    restDiagram?: Diagram | null;
    introDiagram?: Diagram | null;
  } = {}
): AnimationTimeline {
  const maxSeconds = options.maxSeconds ?? ANIMATION_MAX_SECONDS;
  const ordered = [...blocks].sort((a, b) => a.orderIndex - b.orderIndex);

  type Draft = Omit<AnimationStep, "start" | "end" | "sentences"> & {
    parts: { label: string | null; text: string }[];
  };
  const drafts: Draft[] = [];
  let classMin = 0;

  ordered.forEach((block, blockPos) => {
    const blockTitle =
      block.title?.trim() ||
      DEFAULT_BLOCK_TITLES[block.orderIndex - 1] ||
      "Bloque";
    for (const item of block.items) {
      const kind = resolveItemKind(item);
      if (isEmptyItem(item, kind)) continue;
      const isRest = isRestItem(item, kind);
      const minutes = item.durationMinutes ?? DEFAULT_BLOCK_ITEM_DURATION;
      const stationCount = Array.isArray(item.stations)
        ? item.stations.length
        : 0;
      const hasName = !!(item.exerciseName || item.title);
      const isStations = kind === "stations";
      // Texto libre sin nombre: si su primera frase es corta hace de título;
      // si no, se busca un título y el texto se explica entero.
      const freeSentences = splitSentences(item.freeText);
      // "Reto: 10 derechas" → el título conserva la etiqueta.
      const first = freeSentences[0];
      const firstFree = first
        ? first.label
          ? `${first.label}: ${first.text}`
          : first.text
        : "";
      const firstIsTitle =
        !hasName && !isRest && !isStations && firstFree.length <= 60;
      const title = isRest
        ? "Descanso"
        : isStations
          ? `Estaciones (${stationCount})`
          : item.exerciseName ||
            item.title ||
            (firstIsTitle ? firstFree : titleFromText(item.freeText)) ||
            "Actividad";
      // Texto de la explicación: la descripción del ejercicio de biblioteca
      // o el texto libre del item (salvo la frase usada como título).
      const body = isRest
        ? restText(item)
        : item.exerciseDescription?.trim() || item.freeText || "";
      let parts = splitSentences(body);
      if (
        firstIsTitle &&
        !item.exerciseDescription?.trim() &&
        parts.length > 0 &&
        parts[0].text === first?.text
      )
        parts = parts.slice(1);
      if (isStations) {
        const names = stationNames(item.stations);
        if (names.length)
          parts = [...parts, { label: "Estaciones", text: names.join(" · ") }];
      }
      const notes = isRest ? null : item.notes?.trim();
      if (notes) parts = [...parts, { label: "Notas", text: notes }];
      const objective = isRest ? null : item.exerciseObjectives?.trim();
      if (objective) parts = [...parts, { label: "Objetivo", text: objective }];
      drafts.push({
        blockIndex: blockPos,
        blockTitle,
        title,
        parts,
        kind,
        isRest,
        scene:
          !isRest && isAnimationScene(item.animationScene)
            ? item.animationScene
            : sceneFor(blockPos, ordered.length, isRest, kind, title, body),
        minutes,
        classStartMin: classMin,
        ...(isRest
          ? options.restDiagram
            ? { diagram: options.restDiagram }
            : {}
          : item.diagram
            ? { diagram: item.diagram }
            : {}),
      });
      classMin += minutes;
    }
  });

  const introParts = splitSentences(options.objectives);

  // Duraciones "naturales" (a velocidad de lectura cómoda).
  const introNatural =
    INTRO_LEAD_SECONDS +
    introParts.reduce((acc, p) => acc + readSeconds(p.text), 0) +
    (introParts.length ? STEP_TAIL_SECONDS : 0);
  const stepNatural = drafts.map((d) => {
    // Los descansos se repiten y su texto es siempre parecido: pausa corta.
    if (d.isRest) return REST_SECONDS;
    const reading = d.parts.reduce((acc, p) => acc + readSeconds(p.text), 0);
    return Math.max(
      MIN_STEP_SECONDS,
      // La coreografía se ve al menos una vez de principio a fin.
      d.diagram?.choreo?.loop
        ? Math.min(SCENE_MAX_SECONDS, buildTimeline(d.diagram).duration)
        : d.diagram
          ? 0
          : (SCENE_MIN_SECONDS[d.scene] ?? 0),
      STEP_LEAD_SECONDS + reading + STEP_TAIL_SECONDS
    );
  });
  const natural =
    introNatural + stepNatural.reduce((a, b) => a + b, 0) + OUTRO_SECONDS;
  // Si no cabe en el máximo, se acelera todo por igual.
  const k = natural > maxSeconds ? maxSeconds / natural : 1;

  const placeSentences = (
    parts: { label: string | null; text: string }[],
    from: number
  ) => {
    let at = from;
    return parts.map((p) => {
      const s = { ...p, at };
      at += readSeconds(p.text) * k;
      return s;
    });
  };

  const intro = placeSentences(introParts, INTRO_LEAD_SECONDS * k);
  const introSeconds = introNatural * k;

  let t = introSeconds;
  const steps: AnimationStep[] = drafts.map((d, i) => {
    const start = t;
    t += stepNatural[i] * k;
    const { parts, ...rest } = d;
    const lead = d.isRest ? REST_LEAD_SECONDS : STEP_LEAD_SECONDS;
    const sentences = placeSentences(parts, start + lead * k);
    return { ...rest, sentences, start, end: t };
  });

  return {
    intro,
    steps,
    totalClassMinutes: classMin,
    introSeconds,
    ...(options.introDiagram ? { introDiagram: options.introDiagram } : {}),
    stepsEnd: t,
    totalSeconds: t + OUTRO_SECONDS * k,
  };
}

/** Minuto de clase (simulado) que corresponde al segundo `t` de animación. */
export function classMinuteAt(timeline: AnimationTimeline, t: number): number {
  const { steps } = timeline;
  if (steps.length === 0 || t <= timeline.introSeconds) return 0;
  if (t >= timeline.stepsEnd) return timeline.totalClassMinutes;
  const step = steps.find((s) => t >= s.start && t < s.end) ?? steps.at(-1)!;
  const p = (t - step.start) / (step.end - step.start);
  return step.classStartMin + step.minutes * Math.min(1, Math.max(0, p));
}
