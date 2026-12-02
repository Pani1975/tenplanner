"use client";

import { useState } from "react";
import { ChevronDown, SlidersHorizontal, X } from "lucide-react";
import {
  ASPECTO_JUEGO_LABELS,
  CARACTER,
  FASES,
  NIVEL_IDS,
  NIVEL_LEGACY_IDS,
  NIVELES,
  SITUACION_JUEGO,
  TIPO_ACTIVIDAD_LABELS,
  TIPO_COMPETICION,
  TIPOS_EJERCICIO,
  nivelesForSport,
  nivelLabel,
  resolveFases,
  type TipoEjercicio,
} from "@/lib/exercise-taxonomy";
import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";
import { useTerm } from "@/lib/i18n-terms";

/** Campos de clasificación que usa el buscador de ejercicios. */
export interface PickerTaggedExercise {
  nivel?: string | null;
  niveles?: string[] | null;
  phase?: string | null;
  fases?: string[] | null;
  aspectoJuego?: string | null;
  aspectosJuego?: string[] | null;
  golpes?: string[] | null;
  tiposActividad?: string[] | null;
  caracter?: string[] | null;
  situacionJuego?: string[] | null;
  tipoCompeticion?: string[] | null;
  durationMinutes?: number | null;
}

export interface PickerFilters {
  nivel: string;
  fase: string;
  aspecto: string;
  golpe: string;
  /** Solo en el buscador ampliado (sesiones). */
  tipo?: string;
  caracter?: string;
  situacion?: string;
  competicion?: string;
  /** Duración máxima en minutos ("" = cualquiera). */
  duracion?: string;
}

export const EMPTY_PICKER_FILTERS: PickerFilters = {
  nivel: "",
  fase: "",
  aspecto: "",
  golpe: "",
  tipo: "",
  caracter: "",
  situacion: "",
  competicion: "",
  duracion: "",
};

const GOLPE_LABELS: Record<string, string> = {
  derecha: "Derecha",
  reves: "Revés",
  saque: "Saque",
  resto: "Resto",
  volea: "Volea",
  remate: "Remate",
  globo: "Globo",
  dejada: "Dejada",
};
const GOLPE_ORDER = Object.keys(GOLPE_LABELS);
const DURACIONES = ["5", "10", "15", "20"];

/** "Descubrimiento (4-6 años)": nombre del nivel con su tramo de edad. */
function nivelOptionLabel(id: string): string {
  const edad = NIVELES.find((n) => n.id === id)?.edad;
  return edad ? `${nivelLabel(id)} (${edad})` : nivelLabel(id);
}

function nivelesOf(ex: PickerTaggedExercise): string[] {
  if (ex.niveles && ex.niveles.length > 0) return ex.niveles;
  return ex.nivel ? [ex.nivel] : [];
}

function aspectosOf(ex: PickerTaggedExercise): string[] {
  if (ex.aspectosJuego && ex.aspectosJuego.length > 0) return ex.aspectosJuego;
  return ex.aspectoJuego ? [ex.aspectoJuego] : [];
}

function moreFiltersCount(filters: PickerFilters): number {
  return [
    filters.caracter,
    filters.situacion,
    filters.competicion,
    filters.duracion,
  ].filter(Boolean).length;
}

export function hasPickerFilters(filters: PickerFilters): boolean {
  return !!(
    filters.nivel ||
    filters.fase ||
    filters.aspecto ||
    filters.golpe ||
    filters.tipo ||
    moreFiltersCount(filters) > 0
  );
}

export function matchesPickerFilters(
  ex: PickerTaggedExercise,
  filters: PickerFilters
): boolean {
  if (filters.nivel && !nivelesOf(ex).includes(filters.nivel)) return false;
  if (filters.fase && !resolveFases(ex).includes(filters.fase)) return false;
  if (filters.aspecto && !aspectosOf(ex).includes(filters.aspecto))
    return false;
  if (filters.golpe && !(ex.golpes ?? []).includes(filters.golpe)) return false;
  if (filters.tipo && !(ex.tiposActividad ?? []).includes(filters.tipo))
    return false;
  if (filters.caracter && !(ex.caracter ?? []).includes(filters.caracter))
    return false;
  if (
    filters.situacion &&
    !(ex.situacionJuego ?? []).includes(filters.situacion)
  )
    return false;
  if (
    filters.competicion &&
    !(ex.tipoCompeticion ?? []).includes(filters.competicion)
  )
    return false;
  if (
    filters.duracion &&
    (ex.durationMinutes ?? 0) > Number(filters.duracion)
  )
    return false;
  return true;
}

/** Valores presentes en los ejercicios, ordenados según `order`. */
function presentValues(values: string[], order: readonly string[]): string[] {
  const unique = Array.from(new Set(values.filter(Boolean)));
  const rank = (v: string) => {
    const i = order.indexOf(v);
    return i === -1 ? order.length : i;
  };
  return unique.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

const SELECT_CLASS =
  "h-8 w-full min-w-0 rounded-lg border border-border bg-background px-2 text-[11px] text-foreground focus:outline-none focus:ring-1 focus:ring-brand/40";

/** Selector con su etiqueta encima (buscador ampliado). */
function LabeledSelect({
  label,
  value,
  onChange,
  allLabel,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  allLabel: string;
  options: { id: string; label: string }[];
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          SELECT_CLASS,
          value && "border-brand/60 bg-brand/10 font-semibold"
        )}
      >
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Filtros de Nivel / Fase / Aspecto del juego / Golpe para el buscador de
 * ejercicios de clases y sesiones. Solo ofrece los valores que tienen los
 * ejercicios disponibles.
 *
 * `extended` (asistente de sesión): Nivel, Tipo de ejercicio, Golpe y
 * Aspecto, en ese orden y con etiqueta, sin Fase (se elige por bloque), y
 * «Más filtros» plegable (carácter, situación de juego, individual/dobles y
 * duración).
 */
export function ExercisePickerFilters({
  exercises,
  value,
  onChange,
  className,
  showAllOptions = false,
  sport,
  extended = false,
}: {
  exercises: PickerTaggedExercise[];
  value: PickerFilters;
  onChange: (next: PickerFilters) => void;
  className?: string;
  /** Ofrece todos los valores posibles (en vez de solo los presentes en
   * `exercises`): para buscadores que filtran en el servidor. */
  showAllOptions?: boolean;
  /** Deporte activo: limita los niveles ofrecidos en modo `showAllOptions`. */
  sport?: string | null;
  /** Buscador ampliado del asistente de sesión (ver arriba). */
  extended?: boolean;
}) {
  const term = useTerm();
  const tx = useTranslations("ui.s_app_exercisepickerfilters");
  const [moreOpen, setMoreOpen] = useState(() => moreFiltersCount(value) > 0);
  const niveles = showAllOptions
    ? nivelesForSport(sport).map((n) => n.id as string)
    : presentValues(
        exercises.flatMap(nivelesOf),
        NIVEL_IDS as readonly string[]
      ).filter(
        (id) =>
          !NIVEL_LEGACY_IDS.includes(id) &&
          // Valores sueltos que no son un nivel (p. ej. «familiarizacion»).
          (NIVEL_IDS as readonly string[]).includes(id)
      );
  const fases = showAllOptions
    ? FASES
    : FASES.filter((f) =>
        exercises.some((ex) => resolveFases(ex).includes(f.id))
      );
  const aspectos = showAllOptions
    ? Object.keys(ASPECTO_JUEGO_LABELS)
    : presentValues(
        exercises.flatMap(aspectosOf),
        Object.keys(ASPECTO_JUEGO_LABELS)
      );
  const golpes = showAllOptions
    ? GOLPE_ORDER
    : presentValues(
        exercises.flatMap((ex) => ex.golpes ?? []),
        GOLPE_ORDER
      );
  const set = (patch: Partial<PickerFilters>) =>
    onChange({ ...value, ...patch });

  if (extended) {
    // Solo los tipos actuales (los antiguos no se ofrecen al filtrar).
    const tipos = presentValues(
      exercises.flatMap((ex) => ex.tiposActividad ?? []),
      TIPOS_EJERCICIO
    ).filter((id) => (TIPOS_EJERCICIO as readonly string[]).includes(id));
    const present = (
      values: string[],
      list: readonly { id: string; label: string }[]
    ) => list.filter((o) => values.includes(o.id));
    const caracteres = present(
      exercises.flatMap((ex) => ex.caracter ?? []),
      CARACTER
    );
    const situaciones = present(
      exercises.flatMap((ex) => ex.situacionJuego ?? []),
      SITUACION_JUEGO
    );
    const competiciones = present(
      exercises.flatMap((ex) => ex.tipoCompeticion ?? []),
      TIPO_COMPETICION
    );
    const extra = moreFiltersCount(value);

    return (
      <div className={cn("space-y-2", className)}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <LabeledSelect
            label={tx("nivel")}
            value={value.nivel}
            onChange={(v) => set({ nivel: v })}
            allLabel={tx("todos")}
            options={niveles.map((id) => ({
              id,
              label: nivelOptionLabel(id),
            }))}
          />
          <LabeledSelect
            label={tx("tipoDeEjercicio")}
            value={value.tipo ?? ""}
            onChange={(v) => set({ tipo: v })}
            allLabel={tx("todos")}
            options={tipos.map((id) => ({
              id,
              label: TIPO_ACTIVIDAD_LABELS[id as TipoEjercicio] ?? id,
            }))}
          />
          <LabeledSelect
            label={tx("golpe")}
            value={value.golpe}
            onChange={(v) => set({ golpe: v })}
            allLabel={tx("todos")}
            options={golpes.map((id) => ({
              id,
              label: GOLPE_LABELS[id] ?? id,
            }))}
          />
          <LabeledSelect
            label={tx("aspecto")}
            value={value.aspecto}
            onChange={(v) => set({ aspecto: v })}
            allLabel={tx("todos")}
            options={aspectos.map((id) => ({
              id,
              label:
                ASPECTO_JUEGO_LABELS[
                  id as keyof typeof ASPECTO_JUEGO_LABELS
                ] ?? id,
            }))}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setMoreOpen((open) => !open)}
            aria-expanded={moreOpen}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-foreground/70 hover:text-foreground"
          >
            <SlidersHorizontal className="size-3" />
            {tx("masFiltros")}
            {extra > 0 && (
              <span className="rounded-full bg-brand px-1.5 text-[10px] text-brand-foreground">
                {extra}
              </span>
            )}
            <ChevronDown
              className={cn("size-3 transition-transform", moreOpen && "rotate-180")}
            />
          </button>
          {hasPickerFilters(value) && (
            <button
              type="button"
              onClick={() => onChange(EMPTY_PICKER_FILTERS)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
            >
              <X className="size-3" />
              {tx("quitarFiltros")}
            </button>
          )}
        </div>

        {moreOpen && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <LabeledSelect
              label={tx("caracter")}
              value={value.caracter ?? ""}
              onChange={(v) => set({ caracter: v })}
              allLabel={tx("todos")}
              options={caracteres}
            />
            <LabeledSelect
              label={tx("situacionDeJuego")}
              value={value.situacion ?? ""}
              onChange={(v) => set({ situacion: v })}
              allLabel={tx("todas")}
              options={situaciones}
            />
            <LabeledSelect
              label={tx("individualODobles")}
              value={value.competicion ?? ""}
              onChange={(v) => set({ competicion: v })}
              allLabel={tx("todos")}
              options={competiciones}
            />
            <LabeledSelect
              label={tx("duracion")}
              value={value.duracion ?? ""}
              onChange={(v) => set({ duracion: v })}
              allLabel={tx("cualquiera")}
              options={DURACIONES.map((m) => ({
                id: m,
                label: tx("hastaV1Min", { v1: m }),
              }))}
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="grid grid-cols-2 gap-1.5">
        <select
          aria-label={tx("filtrarPorNivel")}
          value={value.nivel}
          onChange={(e) => set({ nivel: e.target.value })}
          className={SELECT_CLASS}
        >
          <option value="">{tx("nivelTodos")}</option>
          {niveles.map((id) => (
            <option key={id} value={id}>
              {nivelOptionLabel(id)}
            </option>
          ))}
        </select>
        <select
          aria-label={tx("filtrarPorFaseDe")}
          value={value.fase}
          onChange={(e) => set({ fase: e.target.value })}
          className={SELECT_CLASS}
        >
          <option value="">{tx("faseTodas")}</option>
          {fases.map((f) => (
            <option key={f.id} value={f.id}>
              {term(f.label)}
            </option>
          ))}
        </select>
        <select
          aria-label={tx("filtrarPorAspectoDel")}
          value={value.aspecto}
          onChange={(e) => set({ aspecto: e.target.value })}
          className={SELECT_CLASS}
        >
          <option value="">{tx("aspectoTodos")}</option>
          {aspectos.map((id) => (
            <option key={id} value={id}>
              {ASPECTO_JUEGO_LABELS[id as keyof typeof ASPECTO_JUEGO_LABELS] ??
                id}
            </option>
          ))}
        </select>
        <select
          aria-label={tx("filtrarPorGolpe")}
          value={value.golpe}
          onChange={(e) => set({ golpe: e.target.value })}
          className={SELECT_CLASS}
        >
          <option value="">{tx("golpeTodos")}</option>
          {golpes.map((id) => (
            <option key={id} value={id}>
              {GOLPE_LABELS[id] ?? id}
            </option>
          ))}
        </select>
      </div>
      {hasPickerFilters(value) && (
        <button
          type="button"
          onClick={() => onChange(EMPTY_PICKER_FILTERS)}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
        >
          <X className="size-3" />
          {tx("quitarFiltros")}
        </button>
      )}
    </div>
  );
}
