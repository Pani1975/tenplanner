import { classSearchCondition } from "@/lib/classes/search";
import type { Metadata } from "next";
import { SaveSearchToListButton } from "@/components/app/save-search-to-list";
import { getWorkMode, libraryHeading } from "@/lib/work-mode";
import Link from "next/link";
import { ImportTextDialog } from "@/components/app/import-text-dialog";
import { TEXT_IMPORT_ENABLED } from "@/lib/feature-flags";
import {
  eq,
  or,
  desc,
  and,
  sql,
  count,
  inArray,
  isNull,
} from "drizzle-orm";
import { createClient } from "@/lib/supabase/server";
import { db } from "@/db";
import { classes, classFavorites } from "@/db/schema";
import {
  Plus,
  Search,
  FileText,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
} from "lucide-react";
import {
  classNavQueryString,
  classOrderBy,
  CLASS_SORTS,
  CLASS_SORT_DEFAULT,
  parseClassSort,
  type ClassSort,
} from "@/lib/nav/class-nav";
import { AUTORIAS, nivelesForSport } from "@/lib/exercise-taxonomy";
import { getActiveWorkClubId, sharedWithClubCondition } from "@/lib/clubs";
import { PendingTargetBanner } from "@/components/app/pending-session-target";
import { spaceLabels } from "@/lib/space-labels";
import { getActiveSport } from "@/lib/sports";
import { getPublicSportCookie } from "@/lib/public-sport";
import { ClassListsSection } from "@/components/app/class-lists-section";
import { PublicClassListsSection } from "@/components/app/public-class-lists-section";
import { getSpaceLabel, isUserAdmin } from "@/lib/classes/lists";
import { ClassesGrid } from "./classes-grid";
import { LevelBallDot } from "@/components/app/level-balls";
import { AutoSubmitRadio } from "@/components/app/auto-submit-radio";
import { getLocale } from "next-intl/server";
import { getTranslations } from "next-intl/server";
import { getTerm } from "@/lib/i18n-terms";

const TABS = ["all", "library", "mine", "favorites", "drafts"] as const;

// Clases por página. Antes el listado cortaba en 60 sin forma de ver el
// resto (una biblioteca de ~250 clases quedaba oculta).
const PAGE_SIZE = 60;
type Tab = (typeof TABS)[number];

// "Mis clases"/"Mis listas" pasan a "Clases club"/"Listas club" trabajando
// como un club (ver lib/space-labels.ts).
function tabLabelsFor(inClub: boolean): Record<Tab, string> {
  const labels = spaceLabels(inClub);
  return {
    all: "Ver todas",
    library: "Biblioteca",
    mine: labels.classes,
    favorites: labels.lists,
    drafts: "Borradores",
  };
}

function nivelFiltersForSport(
  sport: string | null | undefined,
  term: (es: string) => string
) {
  return [
    { id: "", label: term("Todos") },
    ...nivelesForSport(sport).map((n) => ({
      id: n.id,
      label: n.edad
        ? `${term(n.label)} (${n.edad.replace(" años", "")})`
        : term(n.label),
    })),
  ];
}

const DURACION_FILTERS = [
  { id: "", label: "Cualquiera" },
  { id: "30", label: "30 min" },
  { id: "45", label: "45 min" },
  { id: "55", label: "55 min" },
  { id: "60", label: "60 min" },
  { id: "75", label: "75 min" },
  { id: "90", label: "90 min" },
  { id: "120", label: "+90 min" },
];

const ASPECTO_FILTERS = [
  { id: "tecnica", label: "Técnica" },
  { id: "tactica", label: "Táctica" },
  { id: "mental", label: "Mental / cognitivo" },
  { id: "fisico", label: "Físico / movilidad" },
];

const GOLPES_FILTERS = [
  { id: "derecha", label: "Derecha" },
  { id: "reves", label: "Revés" },
  { id: "saque", label: "Saque" },
  { id: "volea", label: "Volea" },
  { id: "remate", label: "Remate" },
  { id: "dejada", label: "Dejada" },
  { id: "globo", label: "Globo" },
];

const SORT_LABELS: Record<ClassSort, string> = {
  nivel: "Por nivel",
  alpha: "Alfabético",
  popular: "Más populares",
  recent: "Más recientes",
  oldest: "Más antiguos",
};

interface PageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function paramList(value: string | string[] | undefined) {
  if (Array.isArray(value)) return value.map((v) => v.trim()).filter(Boolean);
  if (typeof value === "string" && value.trim()) return [value.trim()];
  return [];
}

export const metadata: Metadata = {
  title: "Plantillas de clases de tenis",
  description:
    "Plantillas de clase de tenis por niveles, listas para usar o adaptar. Planifica tus sesiones en minutos con Ten Planner.",
  alternates: { canonical: "/classes" },
};

export default async function ClassesPage({ searchParams }: PageProps) {
  const term = await getTerm();
  const intlLocale = (await getLocale()) === "en" ? "en-GB" : "es-ES";
  const tx = await getTranslations("ui.s_classes_page");
  const params = await searchParams;
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const user = session?.user ?? null;

  const sport = user
    ? await getActiveSport(user.id)
    : await getPublicSportCookie();


  const requestedTab = (params.tab as string) ?? "all";
  const tab: Tab = TABS.includes(requestedTab as Tab)
    ? (requestedTab as Tab)
    : "all";
  // Modo administrador: trabaja sobre la Biblioteca pública, sin espacio
  // propio, así que no tiene "Mis clases".
  const workMode = user ? await getWorkMode(user.id) : null;
  const inTenPlanner = workMode?.kind === "tenplanner";
  const activeTab: Tab =
    !user && (tab === "mine" || tab === "favorites")
      ? "all"
      : inTenPlanner && tab === "mine"
        ? "library"
        : tab;

  // Cabecera de "Mis listas": en qué espacio se está (particular o club) y
  // si el usuario es admin (puede publicar listas en la Biblioteca).
  const listsMeta =
    activeTab === "favorites" && user
      ? await Promise.all([
          isUserAdmin(user.id),
          getActiveWorkClubId(user.id),
        ]).then(async ([isAdmin, clubId]) => ({
          isAdmin,
          inClub: !!clubId,
          spaceLabel: await getSpaceLabel(clubId),
        }))
      : null;

  // Cabecera con el dueño: "Clases Ten Planner" en la Biblioteca,
  // "Clases CT Tenerife" / "Clases de David" en el espacio propio.
  const heading = libraryHeading("Clases", workMode, activeTab === "library", await getLocale());

  const q = typeof params.q === "string" ? params.q.trim() : "";
  const nivel = typeof params.nivel === "string" ? params.nivel : "";
  const duracion = typeof params.duracion === "string" ? params.duracion : "";
  const aspectoList = paramList(params.aspecto);
  const golpeList = paramList(params.golpe);
  const autoriaList = paramList(params.autoria).filter((a) =>
    AUTORIAS.some((x) => x.id === a)
  );
  const activeSort = parseClassSort(params);
  const parsedPage = Number(typeof params.page === "string" ? params.page : 1);
  const requestedPage =
    Number.isFinite(parsedPage) && parsedPage > 0 ? Math.floor(parsedPage) : 1;

  // For drafts tab we don't query classes
  let rows: Array<{
    id: string;
    name: string;
    duracionMinutes: number;
    alumnosTipo: string | null;
    numAlumnos: number | null;
    objetivos: string | null;
    animationEnabled: boolean;
    nivel: string | null;
    niveles: string[] | null;
    aspectoJuego: string | null;
    aspectosJuego: string[] | null;
    isLibrary: boolean;
    autoria: string | null;
    status: string | null;
    createdAt: Date;
  }> = [];
  let totalRows = 0;
  let currentPage = requestedPage;
  let draftCount = 0;
  let draftRows: Array<{
    id: string;
    name: string;
    updatedAt: Date;
  }> = [];

  if (user) {
    // Borradores: clases propias aún sin publicar (status = "draft").
    draftRows = await db
      .select({
        id: classes.id,
        name: classes.name,
        updatedAt: classes.updatedAt,
      })
      .from(classes)
      .where(
        and(
          eq(classes.createdBy, user.id),
          eq(classes.status, "draft"),
          eq(classes.sport, sport)
        )
      )
      .orderBy(desc(classes.updatedAt))
      .limit(50);
    draftCount = draftRows.length;
  }

  const activeClubId = user ? await getActiveWorkClubId(user.id) : null;
  const TAB_LABELS = tabLabelsFor(!!activeClubId);
  const mineOrClub = user
    ? sharedWithClubCondition(
        classes.createdBy,
        classes.clubId,
        user.id,
        activeClubId
      )
    : null;

  if (activeTab !== "drafts") {
    const conds = [eq(classes.sport, sport)];
    if (activeTab === "mine" && user) {
      // "Mis clases" también incluye los borradores propios: si no, una
      // clase recién creada como borrador (p. ej. al pulsar Enter, que por
      // seguridad guarda como borrador) desaparece sin dejar rastro y el
      // monitor termina editando por error otra clase distinta.
      conds.push(
        or(
          and(eq(classes.status, "published"), mineOrClub!),
          and(eq(classes.createdBy, user.id), eq(classes.status, "draft"))
        )!
      );
    } else {
      conds.push(eq(classes.status, "published"));
      if (activeTab === "library") {
        conds.push(eq(classes.isLibrary, true));
      } else if (activeTab === "favorites" && user) {
        conds.push(
          sql`${classes.id} IN (SELECT class_id FROM class_favorites WHERE user_id = ${user.id})`
        );
      } else {
        conds.push(
          user
            ? or(eq(classes.isLibrary, true), mineOrClub!)!
            : eq(classes.isLibrary, true)
        );
      }
    }
    const search = q ? classSearchCondition(q) : undefined;
    if (search) conds.push(search);
    if (nivel) {
      conds.push(
        or(
          sql`${classes.niveles} @> ${JSON.stringify([nivel])}::jsonb`,
          eq(classes.nivel, nivel)
        )!
      );
    }
    if (aspectoList.length > 0) {
      // Coincide si la clase tiene AL MENOS UNO de los aspectos seleccionados.
      conds.push(
        or(
          ...aspectoList.map(
            (a) =>
              or(
                sql`${classes.aspectosJuego} @> ${JSON.stringify([a])}::jsonb`,
                eq(classes.aspectoJuego, a)
              )!
          )
        )!
      );
    }
    if (autoriaList.length > 0) {
      // "Libre" incluye también las clases sin autoría asignada.
      conds.push(
        or(
          inArray(classes.autoria, autoriaList),
          ...(autoriaList.includes("libre") ? [isNull(classes.autoria)] : [])
        )!
      );
    }
    if (duracion === "120") {
      conds.push(sql`${classes.duracionMinutes} > 90`);
    } else if (duracion) {
      const d = Number(duracion);
      if (Number.isFinite(d)) conds.push(eq(classes.duracionMinutes, d));
    }
    if (golpeList.length > 0) {
      // Coincide si la clase tiene AL MENOS UNO de los golpes seleccionados.
      conds.push(
        or(
          ...golpeList.map(
            (g) => sql`${classes.golpes}::jsonb @> ${`["${g}"]`}::jsonb`
          )
        )!
      );
    }

    const [{ total }] = await db
      .select({ total: count() })
      .from(classes)
      .where(and(...conds));
    totalRows = Number(total);
    // Una página fuera de rango (p. ej. tras filtrar) vuelve a la última.
    currentPage = Math.min(
      requestedPage,
      Math.max(1, Math.ceil(totalRows / PAGE_SIZE))
    );

    const rawRows = await db
      .select({
        id: classes.id,
        name: classes.name,
        duracionMinutes: classes.duracionMinutes,
        alumnosTipo: classes.alumnosTipo,
        numAlumnos: classes.numAlumnos,
        objetivos: classes.objetivos,
        animationEnabled: classes.animationEnabled,
        nivel: classes.nivel,
        niveles: classes.niveles,
        aspectoJuego: classes.aspectoJuego,
        aspectosJuego: classes.aspectosJuego,
        isLibrary: classes.isLibrary,
        autoria: classes.autoria,
        status: classes.status,
        createdAt: classes.createdAt,
      })
      .from(classes)
      .where(and(...conds))
      .orderBy(...classOrderBy(activeSort, q), classes.id)
      .limit(PAGE_SIZE)
      .offset((currentPage - 1) * PAGE_SIZE);
    rows = rawRows;
  }

  // Favorites set para pintar el corazón si aplica
  const favRows = user
    ? await db
        .select({ classId: classFavorites.classId })
        .from(classFavorites)
        .where(eq(classFavorites.userId, user.id))
    : [];
  const favorites = new Set(favRows.map((f) => f.classId));
  const navQs = classNavQueryString(params);

  const totalPages = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));

  function buildPageHref(page: number) {
    const sp = new URLSearchParams();
    if (tab !== "all") sp.set("tab", tab);
    if (q) sp.set("q", q);
    if (nivel) sp.set("nivel", nivel);
    if (duracion) sp.set("duracion", duracion);
    aspectoList.forEach((a) => sp.append("aspecto", a));
    golpeList.forEach((g) => sp.append("golpe", g));
    autoriaList.forEach((a) => sp.append("autoria", a));
    if (activeSort !== CLASS_SORT_DEFAULT) sp.set("sort", activeSort);
    if (page > 1) sp.set("page", String(page));
    return sp.toString() ? `/classes?${sp.toString()}` : "/classes";
  }

  function buildSortHref(sort: ClassSort) {
    const sp = new URLSearchParams();
    if (tab !== "all") sp.set("tab", tab);
    if (q) sp.set("q", q);
    if (nivel) sp.set("nivel", nivel);
    if (duracion) sp.set("duracion", duracion);
    aspectoList.forEach((a) => sp.append("aspecto", a));
    golpeList.forEach((g) => sp.append("golpe", g));
    autoriaList.forEach((a) => sp.append("autoria", a));
    if (sort !== CLASS_SORT_DEFAULT) sp.set("sort", sort);
    return sp.toString() ? `/classes?${sp.toString()}` : "/classes";
  }

  return (
    <div className="relative min-h-full overflow-hidden bg-[#F4F4F1] px-4 py-6 text-[#050505] dark:bg-[#050505] dark:text-[#F4F4F1] sm:px-6 md:px-10 lg:px-12">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(circle_at_78%_18%,rgba(214,255,56,0.24),transparent_34%),linear-gradient(180deg,rgba(5,5,5,0.06),transparent)] dark:bg-[radial-gradient(circle_at_78%_18%,rgba(214,255,56,0.18),transparent_34%)]" />
      <div className="relative space-y-6">
        <PendingTargetBanner />
        <header className="overflow-hidden rounded-lg bg-[#050505] text-white shadow-[0_24px_80px_rgba(5,5,5,0.18)]">
          <div className="grid gap-6 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_auto] lg:p-8">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-sans text-[10px] uppercase tracking-[0.24em] text-[#D6FF38]">
                  {heading.kicker}
                </p>
              </div>
              <h1 className="mt-3 break-words font-heading text-4xl font-semibold leading-none tracking-normal text-white sm:text-5xl">
                {heading.title}
              </h1>
              <p className="mt-4 max-w-2xl text-[14px] leading-relaxed text-white/68">
                {tx("plantillasReutilizablesConBloques")}
              </p>
            </div>
            <div className="flex flex-col items-start gap-3 lg:items-end lg:justify-between">
              <div className="grid gap-2 text-center">
                {activeTab !== "favorites" && (
                  <div className="rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2">
                    <p className="font-heading text-2xl leading-none text-[#D6FF38]">
                      {totalRows}
                    </p>
                    <p className="mt-1 text-[9px] uppercase tracking-[0.18em] text-white/60">
                      {tx("visibles")}
                    </p>
                  </div>
                )}
              </div>
              {user && (
                <div className="flex flex-wrap items-center gap-2">
                  {TEXT_IMPORT_ENABLED &&
                    (activeTab === "mine" || activeTab === "drafts") && (
                    <ImportTextDialog
                      kind="classes"
                      allowFile={!!activeClubId}
                      spaceLabel={
                        activeClubId ? tx("elEspacioDeTu") : "tu espacio"
                      }
                    />
                  )}
                  <Link
                    href="/classes/new"
                    className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#D6FF38] px-5 text-[13px] font-black text-[#050505] transition hover:bg-white"
                  >
                    <Plus className="size-4" />
                    {tx("nuevaClase")}
                  </Link>
                </div>
              )}
            </div>
          </div>
          <div className="h-2 bg-[#D6FF38]" />
        </header>

        {/* Tabs */}
        <nav className="flex gap-2 overflow-x-auto rounded-lg border border-[#050505]/10 bg-white/70 p-1 shadow-sm backdrop-blur dark:border-white/10 dark:bg-white/[0.04]">
          {TABS.map((t) => {
            if (!user && (t === "mine" || t === "favorites" || t === "drafts"))
              return null;
            if (t === "mine" && inTenPlanner) return null;
            const active = activeTab === t;
            const sp = new URLSearchParams();
            if (t !== "all") sp.set("tab", t);
            if (q) sp.set("q", q);
            if (nivel) sp.set("nivel", nivel);
            if (duracion) sp.set("duracion", duracion);
            aspectoList.forEach((a) => sp.append("aspecto", a));
            golpeList.forEach((g) => sp.append("golpe", g));
            autoriaList.forEach((a) => sp.append("autoria", a));
            if (activeSort !== CLASS_SORT_DEFAULT) sp.set("sort", activeSort);
            return (
              <Link
                key={t}
                href={sp.toString() ? `/classes?${sp.toString()}` : "/classes"}
                className={`inline-flex min-h-10 shrink-0 items-center rounded-full px-4 text-sm font-semibold transition-colors ${
                  active
                    ? "bg-[#D6FF38] text-[#050505]"
                    : "text-muted-foreground hover:bg-[#050505]/5 hover:text-foreground dark:hover:bg-white/8"
                }`}
              >
                {term(TAB_LABELS[t])}
                {t === "drafts" && draftCount > 0 && (
                  <span className="ml-1.5 text-[10px] tabular-nums opacity-60">
                    ({draftCount})
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {activeTab === "drafts" && user ? (
          draftRows.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-[#050505]/18 bg-white/60 px-6 py-20 text-center dark:border-white/15 dark:bg-white/[0.04]">
              <div className="flex size-14 items-center justify-center rounded-lg border border-[#D6FF38]/40 bg-[#D6FF38]/20">
                <FileText className="size-6 text-[#5F7000] dark:text-[#D6FF38]" />
              </div>
              <div>
                <p className="text-base font-semibold text-foreground/60">
                  {tx("sinBorradores")}
                </p>
                <p className="text-sm text-foreground/60 mt-1">
                  {tx("lasClasesQueGuardes")}
                </p>
              </div>
              <Link
                href="/classes/new"
                className="mt-1 inline-flex items-center gap-2 rounded-full bg-[#050505] px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-[#D6FF38] hover:text-[#050505] dark:bg-[#D6FF38] dark:text-[#050505]"
              >
                {tx("crearClase")}
              </Link>
            </div>
          ) : (
            <ul className="space-y-2">
              {draftRows.map((draft, i) => {
                const name = draft.name.trim() || tx("claseSinTitulo");
                return (
                  <li
                    key={draft.id}
                    className="flex items-center gap-3 rounded-lg border border-[#050505]/10 bg-white/70 px-4 py-3 shadow-sm dark:border-white/10 dark:bg-white/[0.04]"
                  >
                    <span className="font-sans text-[9px] tabular-nums text-foreground/60 shrink-0">
                      {(i + 1).toString().padStart(2, "0")}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-[14px] font-heading text-foreground truncate">
                        {name}
                      </p>
                      <p className="text-[11px] text-foreground/60 mt-0.5 tabular-nums">
                        {new Intl.DateTimeFormat(intlLocale, {
                          dateStyle: "medium",
                          timeStyle: "short",
                        }).format(new Date(draft.updatedAt))}
                      </p>
                    </div>
                    <Link
                      href={`/classes/${draft.id}/edit`}
                      className="inline-flex items-center gap-1 rounded-full bg-[#D6FF38] px-3 py-1.5 text-[12px] font-semibold text-[#050505] transition hover:bg-[#050505] hover:text-white dark:hover:bg-white"
                    >
                      {tx("continuar")}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )
        ) : activeTab === "favorites" && user ? (
          <>
            <ClassListsSection
              isAdmin={listsMeta?.isAdmin ?? false}
              spaceLabel={listsMeta?.spaceLabel ?? null}
              inClub={listsMeta?.inClub ?? false}
              sport={sport}
            />
            {/* Listas públicas de la Biblioteca, copiables a las propias */}
            <div className="pb-8">
              <PublicClassListsSection
                sport={sport}
                loggedIn
                inClub={listsMeta?.inClub ?? false}
              />
            </div>
          </>
        ) : (
          <>
            {/* Filtros: search + nivel + duración + aspecto + golpe + autoría */}
            <form
              className="grid gap-3 rounded-lg border border-[#050505]/10 bg-white/70 p-3 shadow-sm dark:border-white/10 dark:bg-white/[0.04] md:grid-cols-[minmax(220px,1fr)_repeat(5,auto)_auto] md:items-end"
              action="/classes"
            >
              {tab !== "all" && <input type="hidden" name="tab" value={tab} />}
              {activeSort !== CLASS_SORT_DEFAULT && (
                <input type="hidden" name="sort" value={activeSort} />
              )}
              <div className="flex-1 min-w-[200px]">
                <label
                  htmlFor="q"
                  className="block text-[11px] font-mono uppercase tracking-wider text-muted-foreground mb-1.5"
                >
                  {tx("buscar")}
                </label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                  <input
                    id="q"
                    name="q"
                    defaultValue={q}
                    placeholder={tx("nombreContenidoObjetivos")}
                    className="h-11 w-full rounded-full border border-[#050505]/12 bg-[#F4F4F1] pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-[#D6FF38] focus:outline-none focus:ring-2 focus:ring-[#D6FF38]/40 dark:border-white/10 dark:bg-[#050505]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase tracking-wider text-muted-foreground mb-1.5">
                  {tx("nivel")}
                </label>
                {/* Desplegable propio (no <select>) para poder mostrar la
                    pelota de cada nivel: roja, naranja, verde y amarilla. */}
                <details className="relative">
                  <summary className="flex h-11 w-full min-w-[12rem] cursor-pointer list-none items-center justify-between gap-2 rounded-full border border-[#050505]/12 bg-[#F4F4F1] px-4 text-sm text-foreground focus:border-[#D6FF38] focus:outline-none focus:ring-2 focus:ring-[#D6FF38]/40 dark:border-white/10 dark:bg-[#050505]">
                    <span className="flex items-center gap-2">
                      {nivel && <LevelBallDot nivel={nivel} />}
                      {nivelFiltersForSport(sport, term).find((n) => n.id === nivel)
                        ?.label ?? term("Todos")}
                    </span>
                    <ChevronDown className="size-4 text-muted-foreground" />
                  </summary>
                  <div className="absolute z-10 mt-2 w-64 space-y-1 rounded-lg border border-[#050505]/12 bg-white p-2 shadow-lg dark:border-white/10 dark:bg-[#0a0a0a]">
                    {nivelFiltersForSport(sport, term).map((n) => (
                      <label
                        key={n.id || "todos"}
                        className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm text-foreground hover:bg-[#D6FF38]/10 has-[:checked]:bg-[#D6FF38]/20 has-[:checked]:font-semibold"
                      >
                        <AutoSubmitRadio
                          name="nivel"
                          value={n.id}
                          defaultChecked={nivel === n.id}
                          className="sr-only"
                        />
                        {n.id ? (
                          <LevelBallDot nivel={n.id} />
                        ) : (
                          <span className="size-4 shrink-0" />
                        )}
                        {n.label}
                      </label>
                    ))}
                  </div>
                </details>
              </div>
              <div>
                <label
                  htmlFor="duracion"
                  className="block text-[11px] font-mono uppercase tracking-wider text-muted-foreground mb-1.5"
                >
                  {tx("duracion")}
                </label>
                <select
                  id="duracion"
                  name="duracion"
                  defaultValue={duracion}
                  className="h-11 rounded-full border border-[#050505]/12 bg-[#F4F4F1] px-3 text-sm text-foreground focus:border-[#D6FF38] focus:outline-none focus:ring-2 focus:ring-[#D6FF38]/40 dark:border-white/10 dark:bg-[#050505]"
                >
                  {DURACION_FILTERS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {term(d.label)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase tracking-wider text-muted-foreground mb-1.5">
                  {tx("aspecto")}{" "}
                  <span className="normal-case tracking-normal text-muted-foreground">
                    {tx("varios")}
                  </span>
                </label>
                <details className="relative">
                  <summary className="flex h-11 w-full min-w-[9rem] cursor-pointer list-none items-center justify-between gap-2 rounded-full border border-[#050505]/12 bg-[#F4F4F1] px-4 text-sm text-foreground focus:border-[#D6FF38] focus:outline-none focus:ring-2 focus:ring-[#D6FF38]/40 dark:border-white/10 dark:bg-[#050505]">
                    {aspectoList.length > 0
                      ? ASPECTO_FILTERS.filter((a) =>
                          aspectoList.includes(a.id)
                        )
                          .map((a) => a.label)
                          .join(", ")
                      : term("Cualquiera")}
                  </summary>
                  <div className="absolute z-10 mt-2 w-56 space-y-1 rounded-lg border border-[#050505]/12 bg-white p-2 shadow-lg dark:border-white/10 dark:bg-[#0a0a0a]">
                    {ASPECTO_FILTERS.map((a) => (
                      <label
                        key={a.id}
                        className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-foreground hover:bg-[#D6FF38]/10"
                      >
                        <input
                          type="checkbox"
                          name="aspecto"
                          value={a.id}
                          defaultChecked={aspectoList.includes(a.id)}
                          className="size-4 rounded border-foreground/20 text-[#D6FF38] focus:ring-[#D6FF38]/30"
                        />
                        {term(a.label)}
                      </label>
                    ))}
                    {/* En el móvil el desplegable tapa el botón Filtrar:
                        se aplica desde aquí mismo. */}
                    <button
                      type="submit"
                      className="mt-1 h-10 w-full rounded-full bg-[#050505] text-sm font-semibold text-white transition-colors hover:bg-[#D6FF38] hover:text-[#050505] dark:bg-[#D6FF38] dark:text-[#050505] dark:hover:bg-white"
                    >
                      {tx("aplicar")}
                    </button>
                  </div>
                </details>
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase tracking-wider text-muted-foreground mb-1.5">
                  {tx("golpe")}{" "}
                  <span className="normal-case tracking-normal text-muted-foreground">
                    {tx("varios")}
                  </span>
                </label>
                <details className="relative">
                  <summary className="flex h-11 w-full min-w-[9rem] cursor-pointer list-none items-center justify-between gap-2 rounded-full border border-[#050505]/12 bg-[#F4F4F1] px-4 text-sm text-foreground focus:border-[#D6FF38] focus:outline-none focus:ring-2 focus:ring-[#D6FF38]/40 dark:border-white/10 dark:bg-[#050505]">
                    {golpeList.length > 0
                      ? GOLPES_FILTERS.filter((g) => golpeList.includes(g.id))
                          .map((g) => g.label)
                          .join(", ")
                      : term("Cualquiera")}
                  </summary>
                  <div className="absolute z-10 mt-2 w-56 space-y-1 rounded-lg border border-[#050505]/12 bg-white p-2 shadow-lg dark:border-white/10 dark:bg-[#0a0a0a]">
                    {GOLPES_FILTERS.map((g) => (
                      <label
                        key={g.id}
                        className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-foreground hover:bg-[#D6FF38]/10"
                      >
                        <input
                          type="checkbox"
                          name="golpe"
                          value={g.id}
                          defaultChecked={golpeList.includes(g.id)}
                          className="size-4 rounded border-foreground/20 text-[#D6FF38] focus:ring-[#D6FF38]/30"
                        />
                        {term(g.label)}
                      </label>
                    ))}
                    {/* En el móvil el desplegable tapa el botón Filtrar:
                        se aplica desde aquí mismo. */}
                    <button
                      type="submit"
                      className="mt-1 h-10 w-full rounded-full bg-[#050505] text-sm font-semibold text-white transition-colors hover:bg-[#D6FF38] hover:text-[#050505] dark:bg-[#D6FF38] dark:text-[#050505] dark:hover:bg-white"
                    >
                      {tx("aplicar")}
                    </button>
                  </div>
                </details>
              </div>
              <div>
                <label className="block text-[11px] font-mono uppercase tracking-wider text-muted-foreground mb-1.5">
                  {tx("autoria")}{" "}
                  <span className="normal-case tracking-normal text-muted-foreground">
                    {tx("varios")}
                  </span>
                </label>
                <details className="relative">
                  <summary className="flex h-11 w-full min-w-[9rem] cursor-pointer list-none items-center justify-between gap-2 rounded-full border border-[#050505]/12 bg-[#F4F4F1] px-4 text-sm text-foreground focus:border-[#D6FF38] focus:outline-none focus:ring-2 focus:ring-[#D6FF38]/40 dark:border-white/10 dark:bg-[#050505]">
                    {autoriaList.length > 0
                      ? AUTORIAS.filter((g) => autoriaList.includes(g.id))
                          .map((g) => g.label)
                          .join(", ")
                      : term("Cualquiera")}
                  </summary>
                  <div className="absolute z-10 mt-2 w-64 space-y-1 rounded-lg border border-[#050505]/12 bg-white p-2 shadow-lg dark:border-white/10 dark:bg-[#0a0a0a]">
                    {AUTORIAS.map((g) => (
                      <label
                        key={g.id}
                        className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-foreground hover:bg-[#D6FF38]/10"
                      >
                        <input
                          type="checkbox"
                          name="autoria"
                          value={g.id}
                          defaultChecked={autoriaList.includes(g.id)}
                          className="size-4 rounded border-foreground/20 text-[#D6FF38] focus:ring-[#D6FF38]/30"
                        />
                        {term(g.label)}
                      </label>
                    ))}
                    {/* En el móvil el desplegable tapa el botón Filtrar:
                        se aplica desde aquí mismo. */}
                    <button
                      type="submit"
                      className="mt-1 h-10 w-full rounded-full bg-[#050505] text-sm font-semibold text-white transition-colors hover:bg-[#D6FF38] hover:text-[#050505] dark:bg-[#D6FF38] dark:text-[#050505] dark:hover:bg-white"
                    >
                      {tx("aplicar")}
                    </button>
                  </div>
                </details>
              </div>
              <button
                type="submit"
                className="h-11 rounded-full bg-[#050505] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#D6FF38] hover:text-[#050505] dark:bg-[#D6FF38] dark:text-[#050505] dark:hover:bg-white"
              >
                {tx("filtrar")}
              </button>
            </form>

            {/* Orden */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="shrink-0 px-1 font-sans text-[10px] uppercase tracking-[0.2em] text-foreground/60">
                {tx("ordenarPor")}
              </span>
              {CLASS_SORTS.map((s) => {
                const isActive = activeSort === s;
                return (
                  <Link
                    key={s}
                    href={buildSortHref(s)}
                    className={`whitespace-nowrap rounded-full border px-3 py-2 text-[11px] font-sans font-semibold tracking-[0.08em] transition-colors ${
                      isActive
                        ? "border-[#D6FF38] bg-[#D6FF38] text-[#050505]"
                        : "border-foreground/15 text-foreground/60 hover:border-foreground/30 hover:text-foreground"
                    }`}
                  >
                    {term(SORT_LABELS[s])}
                  </Link>
                );
              })}
            </div>

            {user && rows.length > 0 && activeTab !== "drafts" ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-sans text-[10px] uppercase tracking-[0.18em] text-foreground/60">
                  {tx("v1ClaseV2", { v1: totalRows, v2: totalRows !== 1 ? "s" : "" })}
                </p>
                <SaveSearchToListButton
                  kind="class"
                  query={navQs}
                  total={totalRows}
                />
              </div>
            ) : null}

            {/* Listado */}
            {rows.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#050505]/18 bg-white/60 px-6 py-16 text-center dark:border-white/15 dark:bg-white/[0.04]">
                <p className="text-[15px] font-medium text-foreground mb-2">
                  {tx("noHayClasesQue")}
                </p>
                <p className="text-[13px] text-foreground/60 max-w-md mx-auto">
                  {tx("pruebaAQuitarAlgun")}
                </p>
                {user && (
                  <Link
                    href="/classes/new"
                    className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-[#050505] px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-[#D6FF38] hover:text-[#050505] dark:bg-[#D6FF38] dark:text-[#050505]"
                  >
                    <Plus className="size-3.5" />
                    {tx("crearLaPrimera")}
                  </Link>
                )}
              </div>
            ) : (
              <ClassesGrid
                items={rows.map((cls) => ({
                  ...cls,
                  favorited: favorites.has(cls.id),
                }))}
                navQs={navQs}
                canSelect={!!user}
              />
            )}

            {totalPages > 1 && (
              <nav
                aria-label={tx("paginacion")}
                className="flex items-center justify-between gap-3 rounded-lg border border-[#050505]/10 bg-white/70 px-4 py-3 text-[13px] shadow-sm dark:border-white/10 dark:bg-white/[0.04]"
              >
                <span className="tabular-nums text-foreground/60">
                  {tx("v1V2DeV3", { v1: (currentPage - 1) * PAGE_SIZE + 1, v2: Math.min(currentPage * PAGE_SIZE, totalRows), v3: totalRows, v4: currentPage, v5: totalPages })}
                </span>
                <span className="flex items-center gap-2">
                  {currentPage > 1 ? (
                    <Link
                      href={buildPageHref(currentPage - 1)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#050505]/12 px-3.5 py-1.5 font-semibold transition hover:border-[#D6FF38] dark:border-white/12"
                    >
                      <ArrowLeft className="size-3.5" />{" "}{tx("anterior")}
                    </Link>
                  ) : null}
                  {currentPage < totalPages ? (
                    <Link
                      href={buildPageHref(currentPage + 1)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#D6FF38] px-3.5 py-1.5 font-semibold text-[#050505] transition hover:bg-[#c8f52e]"
                    >
                      {tx("siguiente")}{" "}<ArrowRight className="size-3.5" />
                    </Link>
                  ) : null}
                </span>
              </nav>
            )}
          </>
        )}
      </div>
    </div>
  );
}
