import type { Diagram } from "@/lib/exercise-diagrams/types";
import { normalizeSearchText } from "@/lib/exercises/search-text";
import textSpecs from "./specs-texto.json";
import specs from "./specs.json";
import type { Level } from "./stage";
import { TEMPLATES } from "./templates";

/**
 * Animación de cada ejercicio dentro de una clase. `specs.json` guarda, por
 * ejercicio, una línea corta con la plantilla, sus datos y los textos:
 *
 *   "cesta Df>Df z=Df | Texto 1 | Texto 2"
 *
 * La coreografía se genera al abrir la animación, con tantos alumnos como
 * tenga la clase y las distancias de su nivel.
 */
const LEVELS: Record<string, Level> = {
  descubrimiento: "R",
  desarrollo: "N",
  consolidacion: "V",
};

export function buildClassScene(
  spec: string,
  opts: SceneOptions = {}
): Diagram {
  const [head, ...captions] = spec.split("|").map((s) => s.trim());
  const [name, ...rest] = head.split(/\s+/);
  const template = TEMPLATES[name];
  if (!template) throw new Error(`Plantilla desconocida: ${name}`);
  const o: Record<string, string> = {};
  const args: string[] = [];
  for (const tok of rest) {
    const m = tok.match(/^([a-z_0-9]+)=(.*)$/i);
    if (m) o[m[1]] = m[2];
    else args.push(tok);
  }
  const n = Math.max(2, Math.min(6, opts.students || 4));
  const lv = (o.lv as Level) ?? LEVELS[opts.level ?? ""] ?? "A";
  return template({ args, o, n, lv }).build(captions);
}

interface SceneOptions {
  students?: number | null;
  level?: string | null;
}

export function getClassScene(
  exerciseId: string | null | undefined,
  opts: SceneOptions = {}
): Diagram | null {
  const spec = exerciseId
    ? (specs as Record<string, string>)[exerciseId]
    : undefined;
  return spec ? buildClassScene(spec, opts) : null;
}

/** Actividades escritas a mano: se reconocen por cómo empieza su texto. */
export function getTextScene(
  text: string | null | undefined,
  opts: SceneOptions = {}
): Diagram | null {
  const key = normalizeSearchText(text ?? "");
  if (!key) return null;
  const all = textSpecs as Record<string, string>;
  const hit =
    all[key] ??
    all[
      Object.keys(all)
        .filter((k) => k.split(" ").length > 2 && key.startsWith(k))
        .sort((a, b) => b.length - a.length)[0]
    ];
  return hit ? buildClassScene(hit, opts) : null;
}

/** Bloque de estaciones: una por puesto, rotuladas, y el grupo rota. */
export function getStationsScene(
  names: string[],
  opts: SceneOptions = {}
): Diagram | null {
  if (names.length < 2) return null;
  const kinds = ["lunge", "side", "squat", "rot", "jump", "run"];
  const clean = names.slice(0, 6).map((name, i) => {
    let label = name.replace(/[:|=]/g, " ").trim();
    // El rótulo de la pista es corto: se corta por palabras enteras.
    while (label.length > 18 && label.includes(" "))
      label = label.slice(0, label.lastIndexOf(" "));
    label = label.replace(/\s+(de|con|y|el|la|del|en|a)$/i, "");
    return `${label.replace(/\s+/g, "_")}:${kinds[i]}`;
  });
  return buildClassScene(
    `circuito ${clean.join(" ")} | Cada grupo trabaja en su estación | A la señal, todos rotan a la siguiente`,
    opts
  );
}
