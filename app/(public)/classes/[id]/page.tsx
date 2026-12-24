import type { Metadata } from "next";
import { classMetadata } from "@/lib/seo";
import Link from "next/link";
import { getClubMonitorSpaceClubs, isTenPlannerMode } from "@/lib/work-mode";
import { notFound } from "next/navigation";
import { and, asc, avg, count, desc, eq, inArray, ne, or } from "drizzle-orm";
import {
  ArrowLeft,
  BarChart3,
  Clock,
  Star,
  Users,
  Target,
  Package,
  Hash,
  GraduationCap,
  Dumbbell,
  Video,
  ExternalLink,
} from "lucide-react";
import { getYouTubeEmbedUrl } from "@/lib/video-embed";
import { AddClassMenuButton } from "@/components/app/add-class-menu-button";
import { AddToPendingSessionButton } from "@/components/app/pending-session-target";
import { PendingTargetBanner } from "@/components/app/pending-session-target";
import {
  CopyToSpaceButton,
  type CopyTarget,
} from "@/components/app/copy-to-space-button";
import { createClient } from "@/lib/supabase/server";
import { db } from "@/db";
import {
  classes,
  classBlocks,
  classBlockExercises,
  classListItems,
  classLists,
  exercises,
  groups,
  sessions,
  sessionStudents,
} from "@/db/schema";
import { ClassActions } from "./class-actions";
import { resolveItemKind, type StationItemJson } from "@/lib/block-items";
import { PrevNextNav } from "@/components/app/prev-next-nav";
import { BackToSearchLink } from "@/components/app/back-to-search-link";
import { classNavQueryString, getClassNavIds } from "@/lib/nav/class-nav";
import {
  ASPECTO_JUEGO_LABELS,
  autoriaLabel,
  nivelLabel,
} from "@/lib/exercise-taxonomy";
import { getActiveWorkClubId } from "@/lib/clubs";
import {
  classListSpaceCondition,
  getClassListNavIds,
} from "@/lib/classes/lists";
import { canSeeClassDraft } from "@/lib/classes/visibility";
import { hasClassAnimation } from "@/lib/classes/animation";
import { LevelBalls } from "@/components/app/level-balls";
import { ClassAnimationButton } from "@/components/app/class-animation-player";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { getLocale } from "next-intl/server";
import { getTerm } from "@/lib/i18n-terms";
import { isUuid } from "@/lib/ids";

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function classValues(values: string[] | null, fallback: string | null) {
  return Array.isArray(values) && values.length > 0
    ? values
    : fallback
      ? [fallback]
      : [];
}

/** Fase de la clase según el orden del bloque (1 = inicio, 3 = final). */
const PHASE_LABELS: Record<number, string> = {
  1: "Calentamiento",
  2: "Bloque principal",
  3: "Vuelta a la calma",
};

function phaseLabel(orderIndex: number): string {
  return PHASE_LABELS[orderIndex] ?? "Bloque";
}

/** Tarjeta de un ejercicio de la clase, con enlace a su ficha. */
function ExerciseCard({
  exercise: ex,
  number,
  numberLabel,
  durationMinutes,
  phase,
  classId,
}: {
  exercise: {
    id: string;
    name: string;
    description: string | null;
    materials: string[] | null;
    videoUrl: string | null;
  };
  number: number;
  /** "Estación" en las estaciones; sin etiqueta, solo el número. */
  numberLabel?: string;
  /** Minutos del ejercicio en la clase (si los tiene). */
  durationMinutes?: number | null;
  /** Fase de la clase en la que está el ejercicio. */
  phase: string;
  classId: string;
}) {
  const tx = useTranslations("ui.s_id_page");
  return (
    <Link
      href={`/exercises/${ex.id}?fromClass=${classId}`}
      target="_blank"
      rel="noopener noreferrer"
      className="flex h-full gap-3 rounded-lg border border-border/80 bg-background px-4 py-3 shadow-sm transition-colors hover:border-brand/40"
    >
      <span
        className={
          numberLabel
            ? "shrink-0 pt-0.5 font-mono text-[10px] uppercase text-muted-foreground"
            : "w-5 shrink-0 pt-0.5 text-right font-mono text-xs text-muted-foreground"
        }
      >
        {numberLabel ? `${numberLabel} ${number}` : number}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-foreground">
          {ex.name}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
          <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
            {phase}
          </span>
          {durationMinutes ? (
            <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground tabular-nums">
              {tx("v1Min", { v1: durationMinutes })}</span>
          ) : null}
          {ex.videoUrl && (
            <span className="rounded-full bg-brand/10 px-1.5 py-0.5 text-[10px] font-semibold text-brand">
              {tx("video")}
            </span>
          )}
        </span>
        {ex.description && (
          <span className="mt-1.5 block text-xs leading-relaxed text-muted-foreground line-clamp-2">
            {ex.description}
          </span>
        )}
        {ex.materials && ex.materials.length > 0 && (
          <span className="mt-1.5 flex flex-wrap gap-1">
            {ex.materials.map((m) => (
              <span
                key={m}
                className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-muted/60 px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
              >
                <Package className="size-2.5 opacity-60" />
                {m}
              </span>
            ))}
          </span>
        )}
      </span>
    </Link>
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  return classMetadata(id);
}

export default async function ClassDetailPage({
  params,
  searchParams,
}: PageProps) {
  const term = await getTerm();
  const intlLocale = (await getLocale()) === "en" ? "en-GB" : "es-ES";
  const tx = await getTranslations("ui.s_id_page");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const navParams = await searchParams;
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const user = session?.user ?? null;

  const [cls] = await db
    .select()
    .from(classes)
    .where(eq(classes.id, id))
    .limit(1);
  if (!cls) notFound();
  const classVideoEmbedUrl = getYouTubeEmbedUrl(cls.videoUrl);

  const isOwner = !!user && cls.createdBy === user.id;
  const activeWorkClubId = user ? await getActiveWorkClubId(user.id) : null;
  let sharedViaClub = false;
  if (!cls.isLibrary && !isOwner && user && cls.clubId) {
    sharedViaClub = cls.clubId === activeWorkClubId;
  }
  if (!cls.isLibrary && !isOwner && !sharedViaClub) notFound();
  if (!canSeeClassDraft(cls, user?.id)) notFound();

  // Copiar a "Mis clases": de la Biblioteca al espacio activo; una clase que
  // el propio monitor creó en el espacio de un club, a su espacio particular.
  // En Modo administrador no hay espacio propio al que copiar.
  const inTenPlanner = user ? await isTenPlannerMode(user.id) : false;
  const copyTargets: CopyTarget[] = [];
  if (user && !inTenPlanner && cls.isLibrary && cls.status === "published")
    copyTargets.push("active");
  // Las clases del club no se ofrecen para copiar al espacio particular: el
  // contenido del club se queda en el club.
  // "Enviar al club": en el Modo monitor, una clase de su espacio.
  const sendClubs =
    user && isOwner && !cls.isLibrary && !cls.clubId
      ? ((await getClubMonitorSpaceClubs(user.id)) ?? [])
      : [];
  // La Biblioteca pública solo se edita y se borra en Modo Ten Planner.
  // (la de la plataforma la edita sea quien sea quien la creó).
  const canEditClass = cls.isLibrary ? !!user && inTenPlanner : isOwner;

  const blocks = await db
    .select()
    .from(classBlocks)
    .where(eq(classBlocks.classId, id))
    .orderBy(asc(classBlocks.orderIndex));

  const items = blocks.length
    ? await db
        .select({
          id: classBlockExercises.id,
          blockId: classBlockExercises.blockId,
          exerciseId: classBlockExercises.exerciseId,
          freeText: classBlockExercises.freeText,
          title: classBlockExercises.title,
          notes: classBlockExercises.notes,
          orderIndex: classBlockExercises.orderIndex,
          durationMinutes: classBlockExercises.durationMinutes,
          kind: classBlockExercises.kind,
          stations: classBlockExercises.stations,
          court: classBlockExercises.court,
          ledBy: classBlockExercises.ledBy,
          exerciseName: exercises.name,
          exerciseDescription: exercises.description,
        })
        .from(classBlockExercises)
        .leftJoin(exercises, eq(exercises.id, classBlockExercises.exerciseId))
        .where(or(...blocks.map((b) => eq(classBlockExercises.blockId, b.id)))!)
        .orderBy(
          asc(classBlockExercises.blockId),
          asc(classBlockExercises.orderIndex)
        )
    : [];

  // Ejercicios de la clase (también los de las estaciones), en el orden en
  // que aparecen, con su ficha enlazada: igual que en la ficha de la sesión.
  const linkedIds: string[] = [];
  for (const block of blocks)
    for (const it of items.filter((i) => i.blockId === block.id)) {
      if (it.exerciseId) linkedIds.push(it.exerciseId);
      for (const st of (it.stations as StationItemJson[] | null) ?? [])
        if (st.kind === "exercise" && st.exerciseId)
          linkedIds.push(st.exerciseId);
    }
  const uniqueLinkedIds = Array.from(new Set(linkedIds));
  const linkedRows = uniqueLinkedIds.length
    ? await db
        .select({
          id: exercises.id,
          name: exercises.name,
          description: exercises.description,
          materials: exercises.materials,
          videoUrl: exercises.videoUrl,
        })
        .from(exercises)
        .where(inArray(exercises.id, uniqueLinkedIds))
    : [];
  const linkedById = new Map(linkedRows.map((r) => [r.id, r]));
  type LinkedExercise = (typeof linkedRows)[number];
  // Lista de "Ejercicios" en el orden de la clase: cada ejercicio suelto una
  // vez, y cada bloque de estaciones junto, como "Ejercicio estaciones" con
  // sus estaciones dentro.
  type ExerciseEntry =
    | {
        kind: "exercise";
        exercise: LinkedExercise;
        durationMinutes: number | null;
        phase: string;
      }
    | {
        kind: "stations";
        key: string;
        durationMinutes: number | null;
        phase: string;
        stations: Array<
          | { kind: "exercise"; exercise: LinkedExercise }
          | { kind: "text"; text: string }
        >;
      };
  const classExercises: ExerciseEntry[] = [];
  const listedExerciseIds = new Set<string>();
  for (const block of blocks)
    for (const it of items.filter((i) => i.blockId === block.id)) {
      const stations = (it.stations as StationItemJson[] | null) ?? [];
      if (resolveItemKind(it) === "stations") {
        type StationEntry = Extract<
          ExerciseEntry,
          { kind: "stations" }
        >["stations"][number];
        const group = stations.flatMap((st): StationEntry[] => {
          const exercise =
            st.kind === "exercise" && st.exerciseId
              ? linkedById.get(st.exerciseId)
              : undefined;
          if (exercise) return [{ kind: "exercise", exercise }];
          return st.freeText?.trim()
            ? [{ kind: "text", text: st.freeText.trim() }]
            : [];
        });
        if (group.length > 0)
          classExercises.push({
            kind: "stations",
            key: it.id,
            durationMinutes: it.durationMinutes,
            phase: phaseLabel(block.orderIndex),
            stations: group,
          });
        continue;
      }
      const exercise = it.exerciseId ? linkedById.get(it.exerciseId) : null;
      if (exercise && !listedExerciseIds.has(exercise.id)) {
        listedExerciseIds.add(exercise.id);
        classExercises.push({
          kind: "exercise",
          exercise,
          durationMinutes: it.durationMinutes,
          phase: phaseLabel(block.orderIndex),
        });
      }
    }
  const classExerciseCount = classExercises.reduce(
    (n, e) =>
      n +
      (e.kind === "exercise"
        ? 1
        : e.stations.filter((st) => st.kind === "exercise").length),
    0
  );

  // Favorito = la clase está en al menos una de las listas del monitor
  // (el corazón de la ficha abre ese selector; ver ClassFavoriteToggle).
  const isFav = user
    ? !!(
        await db
          .select({ id: classListItems.listId })
          .from(classListItems)
          .innerJoin(classLists, eq(classLists.id, classListItems.listId))
          .where(
            and(
              classListSpaceCondition(user.id, activeWorkClubId),
              eq(classListItems.classId, id)
            )
          )
          .limit(1)
      )[0]
    : false;

  // Uso de esta clase en las sesiones del propio usuario: cierra el círculo
  // entre la plantilla (clase) y cómo le ha ido en la práctica (sesiones).
  // Siempre sobre sus propias sesiones, aunque la clase sea de biblioteca o
  // de otro monitor del club: lo que importa aquí es el feedback de quien
  // la ha dado, no quién la escribió.
  const classUsageSessions = user
    ? await db
        .select({
          id: sessions.id,
          scheduledAt: sessions.scheduledAt,
          status: sessions.status,
          groupId: sessions.groupId,
          groupName: groups.name,
        })
        .from(sessions)
        .leftJoin(groups, eq(groups.id, sessions.groupId))
        .where(
          and(
            eq(sessions.sourceClassId, id),
            eq(sessions.userId, user.id),
            ne(sessions.status, "cancelled")
          )
        )
        .orderBy(desc(sessions.scheduledAt))
    : [];

  const [ratingAgg] =
    classUsageSessions.length > 0
      ? await db
          .select({
            avgRating: avg(sessionStudents.rating),
            ratingCount: count(sessionStudents.rating),
          })
          .from(sessionStudents)
          .where(
            inArray(
              sessionStudents.sessionId,
              classUsageSessions.map((s) => s.id)
            )
          )
      : [];
  const avgRating = ratingAgg?.avgRating ? Number(ratingAgg.avgRating) : null;
  const ratingCount = ratingAgg?.ratingCount ?? 0;

  // Agrupa por grupo: cuántas veces y cuándo fue la última (las sesiones ya
  // vienen ordenadas por fecha descendente, así que el primer visto = última).
  const groupUsageMap = new Map<
    string,
    { groupId: string; name: string; count: number; lastAt: Date }
  >();
  for (const s of classUsageSessions) {
    if (!s.groupId) continue;
    const existing = groupUsageMap.get(s.groupId);
    if (existing) existing.count += 1;
    else
      groupUsageMap.set(s.groupId, {
        groupId: s.groupId,
        name: s.groupName ?? "Grupo",
        count: 1,
        lastAt: s.scheduledAt,
      });
  }
  const groupUsage = Array.from(groupUsageMap.values());
  const completedCount = classUsageSessions.filter(
    (s) => s.status === "completed"
  ).length;

  const blockTitles = ["Bloque inicial", "Bloque principal", "Bloque final"];
  const classNiveles = classValues(cls.niveles, cls.nivel);
  const classAspectos = classValues(cls.aspectosJuego, cls.aspectoJuego);

  // Desde una lista de clases (?desdeLista=<id>): las flechas recorren esa
  // lista y se vuelve a las listas. Si no, la búsqueda/filtros de la
  // Biblioteca o de Mis clases.
  const fromListRaw = navParams.desdeLista;
  const fromListId =
    typeof fromListRaw === "string" && /^[0-9a-f-]{36}$/i.test(fromListRaw)
      ? fromListRaw
      : null;
  const listNavIds = fromListId
    ? await getClassListNavIds(fromListId, user?.id ?? null)
    : null;
  const navIds =
    listNavIds ??
    (await getClassNavIds(navParams, {
      userId: user?.id ?? null,
    }));
  const navIdx = navIds.indexOf(id);
  const navQs = listNavIds
    ? `desdeLista=${fromListId}`
    : classNavQueryString(navParams);
  const navSuffix = navQs ? `?${navQs}` : "";
  const prevHref =
    navIdx > 0 ? `/classes/${navIds[navIdx - 1]}${navSuffix}` : null;
  const nextHref =
    navIdx >= 0 && navIdx < navIds.length - 1
      ? `/classes/${navIds[navIdx + 1]}${navSuffix}`
      : null;
  const backToSearchHref = listNavIds
    ? "/classes?tab=favorites"
    : navQs
      ? `/classes?${navQs}`
      : null;

  return (
    <div className="relative min-h-full overflow-hidden bg-[#F4F4F1] px-4 py-6 text-[#050505] dark:bg-[#050505] dark:text-[#F4F4F1] sm:px-6 md:px-10 lg:px-12">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(circle_at_78%_18%,rgba(214,255,56,0.22),transparent_34%),linear-gradient(180deg,rgba(5,5,5,0.06),transparent)] dark:bg-[radial-gradient(circle_at_78%_18%,rgba(214,255,56,0.16),transparent_34%)]" />
      <PendingTargetBanner className="relative mb-4" />
      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/classes"
            title={tx("volverATodasLas")}
            className="inline-flex items-center gap-2 rounded-full border border-[#050505]/12 bg-white px-3 py-2 text-sm font-semibold text-muted-foreground shadow-sm transition-colors hover:border-[#D6FF38] hover:text-foreground dark:border-white/10 dark:bg-white/[0.04]"
          >
            <ArrowLeft className="size-4" />{" "}{tx("volverAClases")}
          </Link>
          <BackToSearchLink
            href={backToSearchHref}
            label={listNavIds ? tx("volverALasListas") : undefined}
          />
        </div>
        <PrevNextNav
          prevHref={prevHref}
          nextHref={nextHref}
          position={navIdx >= 0 ? navIdx + 1 : null}
          total={navIds.length > 0 ? navIds.length : null}
        />
      </div>

      <div className="relative mt-6 overflow-hidden rounded-lg bg-[#050505] text-white shadow-[0_24px_80px_rgba(5,5,5,0.18)]">
        <div className="p-5 sm:p-7 lg:p-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <LevelBalls
              niveles={classNiveles}
              sport={cls.sport}
              className="sm:order-last"
            />
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                {cls.status === "draft" && (
                  <span className="rounded-full border border-amber-300/60 bg-amber-300/15 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-200">
                    {tx("borrador")}
                  </span>
                )}
                {cls.isLibrary && (
                  <span className="rounded-full bg-[#D6FF38] px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[#050505]">
                    {tx("biblioteca")}
                  </span>
                )}
                {cls.autoria && cls.autoria !== "libre" && (
                  <span className="rounded-full border border-white/14 bg-white/[0.06] px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/62">
                    {term(autoriaLabel(cls.autoria))}
                  </span>
                )}
                {classNiveles.map((nivel) => (
                  <span
                    key={nivel}
                    className="rounded-full border border-white/14 bg-white/[0.06] px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/62"
                  >
                    {term(nivelLabel(nivel))}
                  </span>
                ))}
                {classAspectos.map((aspecto) => (
                  <span
                    key={aspecto}
                    className="rounded-full border border-white/14 bg-white/[0.06] px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/62 capitalize"
                  >
                    {term(
                      ASPECTO_JUEGO_LABELS[
                        aspecto as keyof typeof ASPECTO_JUEGO_LABELS
                      ] ?? aspecto.replace(/_/g, " ")
                    )}
                  </span>
                ))}
              </div>
              <h1 className="max-w-4xl font-heading text-4xl font-semibold leading-tight tracking-normal text-white sm:text-5xl">
                {cls.name}
              </h1>
              <div className="mt-4 flex flex-wrap gap-4 text-sm text-white/68">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="size-3.5" /> {cls.duracionMinutes}{" "}{tx("min")}
                </span>
                {cls.alumnosTipo && (
                  <span className="inline-flex items-center gap-1.5 capitalize">
                    <Users className="size-3.5" />{" "}
                    {cls.numAlumnos
                      ? `${cls.numAlumnos} ${term("alumnos")}`
                      : term(
                          cls.alumnosTipo === "grupal"
                            ? "Grupal"
                            : cls.alumnosTipo === "individual"
                              ? "Individual"
                              : cls.alumnosTipo
                        )}
                  </span>
                )}
              </div>
              {hasClassAnimation(cls.id, cls.animationEnabled) && (
                <ClassAnimationButton
                  classId={cls.id}
                  variant="hero"
                  className="mt-5"
                />
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {canEditClass && (
                <Link
                  href={`/classes/${cls.id}/edit`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/16 px-4 py-2 text-sm font-semibold text-white/70 transition hover:border-[#D6FF38] hover:text-[#D6FF38]"
                >
                  {cls.status === "draft" ? tx("terminarYPublicar") : term("Editar")}
                </Link>
              )}
              <CopyToSpaceButton
                kind="class"
                id={cls.id}
                targets={copyTargets}
                sendClubs={sendClubs}
                tone="dark"
                inClub={!!activeWorkClubId}
              />
              <ClassActions
                classId={cls.id}
                initialFavorite={isFav}
                className={cls.name}
                canDelete={canEditClass}
                loggedIn={!!user}
              />
            </div>
          </div>
        </div>
        <div className="h-2 bg-[#D6FF38]" />
      </div>

      {/* Uso en sesiones: cierra el círculo entre la plantilla y cómo le ha
          ido en la práctica. Solo con sesión iniciada, y siempre sobre las
          propias sesiones del usuario (su feedback, no el de otros). Va lo
          primero: es lo que más se consulta al abrir una clase ya en uso. */}
      {user && (
        <div className="rounded-lg border border-[#050505]/10 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.04] sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <BarChart3 className="size-4 text-brand" />
              <h2 className="font-heading text-base text-foreground">
                {tx("usoEnTusSesiones")}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <AddToPendingSessionButton classId={cls.id} />
              <AddClassMenuButton classId={cls.id} />
            </div>
          </div>

          {classUsageSessions.length === 0 ? (
            <p className="text-sm text-foreground/60">
              {tx("aunNoHasDado")}
            </p>
          ) : (
            <>
              <div className="flex flex-wrap gap-4 mb-4 text-sm">
                <span className="text-foreground/80">
                  <strong className="text-foreground">
                    {classUsageSessions.length}
                  </strong>{" "}
                  {tx("sesion")}{classUsageSessions.length !== 1 ? "es" : ""}
                  {completedCount > 0 &&
                    ` · ${completedCount} completada${completedCount !== 1 ? "s" : ""}`}
                </span>
                {ratingCount > 0 && avgRating !== null && (
                  <span className="inline-flex items-center gap-1 text-foreground/80">
                    <Star className="size-3.5 fill-amber-400 text-amber-400" />
                    <strong className="text-foreground">
                      {avgRating.toFixed(1)}
                    </strong>
                    /5 · {ratingCount}{" "}{tx("valoracion")}
                    {ratingCount !== 1 ? "es" : ""}{" "}{tx("deAlumnos")}
                  </span>
                )}
              </div>

              {groupUsage.length > 0 && (
                <ul className="divide-y divide-[#050505]/8 border-t border-[#050505]/8 dark:divide-white/8 dark:border-white/8">
                  {groupUsage.map((g) => (
                    <li
                      key={g.groupId}
                      className="flex items-center justify-between gap-3 py-2.5 text-sm"
                    >
                      <Link
                        href={`/groups/${g.groupId}`}
                        className="font-medium text-foreground hover:text-brand"
                      >
                        {g.name}
                      </Link>
                      <span className="text-foreground/60 text-xs">
                        {tx("v1VezV2Ultima", { v1: g.count, v2: g.count !== 1 ? "es" : "", v3: new Intl.DateTimeFormat(intlLocale, {
                          dateStyle: "medium",
                        }).format(g.lastAt) })}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>
      )}

      {/* Etiquetas */}
      {Array.isArray(cls.tags) && cls.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {cls.tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-full border border-brand/20 bg-brand/10 px-2.5 py-1 text-xs text-brand"
            >
              <Hash className="size-3" />
              {tag}
            </span>
          ))}
        </div>
      )}

      {/* Objetivos / Material */}
      <div className="grid sm:grid-cols-2 gap-4">
        {cls.objetivos && (
          <div className="rounded-lg border border-[#050505]/10 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.04]">
            <div className="flex items-center gap-2 mb-3">
              <Target className="size-4 text-brand" />
              <h2 className="font-heading text-base text-foreground">
                {tx("objetivos")}
              </h2>
            </div>
            <p className="text-sm text-foreground/80 whitespace-pre-line leading-relaxed">
              {cls.objetivos}
            </p>
          </div>
        )}
        {cls.material && (
          <div className="rounded-lg border border-[#050505]/10 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.04]">
            <div className="flex items-center gap-2 mb-3">
              <Package className="size-4 text-brand" />
              <h2 className="font-heading text-base text-foreground">
                {tx("material")}
              </h2>
            </div>
            <p className="text-sm text-foreground/80 whitespace-pre-line leading-relaxed">
              {cls.material}
            </p>
          </div>
        )}
      </div>

      {/* Vídeo de la clase */}
      {cls.videoUrl && (
        <div className="rounded-lg border border-[#050505]/10 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.04]">
          <div className="flex items-center gap-2 mb-3">
            <Video className="size-4 text-brand" />
            <h2 className="font-heading text-base text-foreground">
              Vídeo de la clase
            </h2>
          </div>
          {classVideoEmbedUrl && (
            <div className="relative mb-3 aspect-video w-full overflow-hidden rounded-lg border border-border bg-black">
              <iframe
                src={classVideoEmbedUrl}
                title={`Vídeo: ${cls.name}`}
                className="absolute inset-0 size-full"
                loading="lazy"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
              />
            </div>
          )}
          <a
            href={cls.videoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 text-sm font-medium text-brand transition-colors hover:text-brand/80"
          >
            <Video className="size-4" />
            {classVideoEmbedUrl ? "Ver en YouTube" : "Ver vídeo"}
            <ExternalLink className="size-3" />
          </a>
        </div>
      )}

      {/* Resumen de bloques */}
      {blocks.length > 0 && (
        <div className="rounded-lg border border-[#050505]/10 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.04] sm:p-6">
          <h2 className="font-heading text-xl text-foreground mb-4">
            {tx("indiceDeActividades")}
          </h2>
          <ol className="space-y-4">
            {blocks.map((block, idx) => {
              const blockItems = items.filter((i) => i.blockId === block.id);
              return (
                <li
                  key={block.id}
                  className="space-y-2 border-l-2 border-[#D6FF38] pl-4"
                >
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[#5F7000] dark:text-[#D6FF38]">
                    {String(idx + 1).padStart(2, "0")} ·{" "}
                    {block.title ??
                      blockTitles[block.orderIndex - 1] ??
                      "Bloque"}
                  </p>
                  {cls.courts === 2 && block.rotates && (
                    <p className="text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground">
                        {tx("losGruposRotan")}
                      </span>{" "}
                      dos grupos, cada uno hace las dos pistas (los minutos son
                      por grupo).
                    </p>
                  )}
                  <ul className="space-y-1.5">
                    {blockItems.length === 0 ? (
                      <li className="text-sm text-muted-foreground italic">
                        {tx("sinEjercicios")}
                      </li>
                    ) : (
                      blockItems.map((item, i) => {
                        const itemKind = resolveItemKind(item);
                        return (
                          <li
                            key={`${item.blockId}-${i}`}
                            className="text-sm text-foreground/85 flex items-start gap-2"
                          >
                            <span className="text-muted-foreground tabular-nums text-xs pt-0.5">
                              {String(i + 1).padStart(2, "0")}
                            </span>
                            <span className="flex-1">
                              {itemKind === "warmup" ? (
                                <span className="font-medium text-foreground">
                                  {tx("descanso")}
                                </span>
                              ) : itemKind === "stations" ? (
                                <>
                                  <span className="font-medium text-foreground">
                                    {tx("estacionesV1", { v1: (item.stations as StationItemJson[])
                                      ?.length ?? 0 })}</span>
                                  {item.freeText && (
                                    <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                                      {item.freeText}
                                    </span>
                                  )}
                                  <ul className="mt-1.5 space-y-1 pl-4">
                                    {(
                                      (item.stations as StationItemJson[]) ?? []
                                    ).map((st, si) => (
                                      <li
                                        key={si}
                                        className="text-xs text-foreground/75"
                                      >
                                        {String(si + 1).padStart(2, "0")} ·{" "}
                                        {st.kind === "exercise" &&
                                        st.exerciseId &&
                                        st.exerciseName ? (
                                          <Link
                                            href={`/exercises/${st.exerciseId}?fromClass=${cls.id}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="font-medium text-foreground underline decoration-brand/50 underline-offset-2 hover:text-brand"
                                          >
                                            {st.exerciseName}
                                          </Link>
                                        ) : (
                                          (st.freeText ?? "-")
                                        )}
                                      </li>
                                    ))}
                                  </ul>
                                </>
                              ) : item.exerciseId && item.exerciseName ? (
                                <Link
                                  href={`/exercises/${item.exerciseId}?fromClass=${cls.id}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-medium text-foreground underline decoration-brand/50 underline-offset-2 hover:text-brand"
                                >
                                  {item.exerciseName}
                                </Link>
                              ) : item.title ? (
                                <span className="font-medium text-foreground">
                                  {item.title}
                                </span>
                              ) : (
                                (item.freeText ?? "-")
                              )}
                              {cls.courts === 2 && (
                                <span className="ml-2 inline-flex items-center gap-1 align-middle">
                                  <span className="rounded-full bg-brand/15 px-1.5 py-0.5 text-[10px] font-bold text-brand">
                                    {tx("pistaV1", { v1: item.court === 2 ? 2 : 1 })}
                                  </span>
                                  {(item.ledBy === "coach" ||
                                    item.ledBy === "auto") && (
                                    <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                      {item.ledBy === "coach"
                                        ? "Con monitor"
                                        : "Autónomo"}
                                    </span>
                                  )}
                                </span>
                              )}
                              {item.durationMinutes && (
                                <span className="text-muted-foreground ml-2 text-xs">
                                  {tx("v1MinV2", { v1: item.durationMinutes, v2: itemKind === "stations" ? tx("inTotalSuffix2") : "" })}
                                </span>
                              )}
                              {itemKind === "exercise" &&
                                (item.freeText || item.exerciseDescription) && (
                                  <span className="mt-1 block text-xs leading-5 text-muted-foreground line-clamp-2">
                                    {item.freeText || item.exerciseDescription}
                                  </span>
                                )}
                              {itemKind === "text" &&
                                item.title &&
                                item.freeText && (
                                  <span className="mt-1 block text-xs leading-5 text-muted-foreground line-clamp-2">
                                    {item.freeText}
                                  </span>
                                )}
                              {item.notes && (
                                <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                                  <span className="font-semibold">{tx("notas")}</span>{" "}
                                  {item.notes}
                                </span>
                              )}
                            </span>
                          </li>
                        );
                      })
                    )}
                  </ul>
                  {block.notes && (
                    <p className="text-xs text-muted-foreground italic pl-6">
                      {block.notes}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {classExercises.length > 0 && (
        <div className="rounded-lg border border-[#050505]/10 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.04] sm:p-6">
          <div className="mb-4 flex items-center gap-2">
            <Dumbbell className="size-4 text-brand" />
            <h2 className="font-heading text-xl text-foreground">{tx("ejercicios")}</h2>
            <span className="text-xs text-muted-foreground">
              {classExerciseCount}
            </span>
          </div>
          <ol className="grid gap-3 sm:grid-cols-2">
            {classExercises.map((entry, idx) =>
              entry.kind === "exercise" ? (
                <li key={entry.exercise.id}>
                  <ExerciseCard
                    exercise={entry.exercise}
                    number={idx + 1}
                    durationMinutes={entry.durationMinutes}
                    phase={entry.phase}
                    classId={cls.id}
                  />
                </li>
              ) : (
                <li
                  key={entry.key}
                  className="rounded-lg border border-brand/30 bg-brand/[0.04] p-3 shadow-sm sm:col-span-2"
                >
                  <div className="mb-3 flex flex-wrap items-baseline gap-x-2 gap-y-1 px-1">
                    <span className="w-5 shrink-0 text-right font-mono text-xs text-muted-foreground">
                      {idx + 1}
                    </span>
                    <span className="text-sm font-semibold text-foreground">
                      {tx("ejercicioEstaciones")}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {tx("v1EstacionesV2", { v1: entry.stations.length, v2: entry.durationMinutes
                        ? tx("minTotalSuffix", { n: entry.durationMinutes })
                        : "" })}
                    </span>
                  </div>
                  <ol className="grid gap-2 sm:grid-cols-2">
                    {entry.stations.map((st, si) => (
                      <li key={si}>
                        {st.kind === "exercise" ? (
                          <ExerciseCard
                            exercise={st.exercise}
                            number={si + 1}
                            numberLabel="Estación"
                            phase={entry.phase}
                            classId={cls.id}
                          />
                        ) : (
                          <div className="flex h-full gap-3 rounded-lg border border-border/80 bg-background px-4 py-3">
                            <span className="shrink-0 pt-0.5 font-mono text-[10px] uppercase text-muted-foreground">
                              {tx("estacionV1", { v1: si + 1 })}
                            </span>
                            <span className="text-xs leading-relaxed text-foreground/80">
                              {st.text}
                            </span>
                          </div>
                        )}
                      </li>
                    ))}
                  </ol>
                </li>
              )
            )}
          </ol>
        </div>
      )}

      {cls.aspectosImportantes && (
        <div className="rounded-lg border border-[#050505]/10 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-white/[0.04]">
          <h2 className="font-heading text-base text-foreground mb-3">
            {tx("aspectosImportantes")}
          </h2>
          <p className="text-sm text-foreground/80 whitespace-pre-line leading-relaxed">
            {cls.aspectosImportantes}
          </p>
        </div>
      )}

      {!user && (
        <div className="rounded-lg border border-dashed border-[#050505]/18 bg-white/60 px-6 py-8 text-center dark:border-white/15 dark:bg-white/[0.04]">
          <GraduationCap
            className="size-8 text-muted-foreground mx-auto mb-3"
            strokeWidth={1.4}
          />
          <p className="text-sm text-foreground/80">
            <Link
              href="/register"
              className="text-brand font-semibold hover:underline"
            >
              {tx("creaUnaCuentaGratis")}
            </Link>{" "}
            para añadir esta clase a tus sesiones y a tus favoritos.
          </p>
        </div>
      )}
    </div>
  );
}
