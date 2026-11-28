import { formatHours } from "@/lib/stats/labels";
import { notFound, redirect } from "next/navigation";
import { TrainingStatsPanel } from "@/components/app/training-stats-panel";
import { loadStudentTrainingStats } from "@/lib/stats/load-training-stats";
import Link from "next/link";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import {
  Camera,
  Pencil,
  ClipboardList,
  Clock,
  Flame,
  Mail,
  Video,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { redirectIfStudentsLimited } from "@/lib/work-mode";
import { db } from "@/db";
import {
  clubs,
  students,
  sessionStudents,
  sessions,
  studentVideos,
  users,
} from "@/db/schema";
import { cn } from "@/lib/utils";
import { DeleteStudentButton } from "./delete-student-button";
import { SessionFeedback } from "./session-feedback";
import { UpcomingList } from "./upcoming-list";
import { GenerateProfileLinkButton } from "./generate-profile-link";
import { GuardiansPanel } from "./guardians-panel";
import { ImageConsentPanel } from "./image-consent-panel";
import { listGuardians } from "@/lib/guardians";
import { isAdult } from "@/lib/age";
import { howFoundLabel, leftReasonLabel } from "@/lib/students/membership";
import {
  canTagWithClub,
  getActiveWorkClubId,
  getOwnedClub,
  sharedWithClubCondition,
} from "@/lib/clubs";
import { AssignedCoachesPanel } from "@/components/app/assigned-coaches-panel";
import { getAssignableCoaches, listStudentCoaches } from "@/lib/club-coaches";
import { defaultBallForStudent, loadStudentObjectives } from "@/lib/objectives";
import { ObjectivesChecklist, type ScopeOption } from "./objectives-checklist";
import { ReportDialogButton } from "./report-dialog";
import { StudentVideosPanel } from "@/components/app/student-videos-panel";
import type { StudentVideoItem } from "@/lib/student-videos";
import {
  createStudentVideo,
  deleteStudentVideo,
  updateStudentVideo,
} from "./video-actions";
import { getTranslations } from "next-intl/server";
import { getLocale } from "next-intl/server";
import { getTerm } from "@/lib/i18n-terms";
import { isUuid } from "@/lib/ids";

type Gender = "male" | "female" | "other";
type DominantHand = "left" | "right";
type PlayerLevel =
  | "beginner"
  | "amateur"
  | "intermediate"
  | "advanced"
  | "competitive";

const GENDER_LABEL: Record<Gender, string> = {
  male: "Masculino",
  female: "Femenino",
  other: "Otro",
};
const HAND_LABEL: Record<DominantHand, string> = {
  left: "Zurdo",
  right: "Diestro",
};
const LEVEL_LABEL: Record<PlayerLevel, string> = {
  beginner: "Principiante",
  amateur: "Amateur",
  intermediate: "Intermedio",
  advanced: "Avanzado",
  competitive: "Competitivo",
};
const LEVEL_CODE: Record<PlayerLevel, string> = {
  beginner: "L1",
  amateur: "L2",
  intermediate: "L3",
  advanced: "L4",
  competitive: "L5",
};

function initialsFromName(name: string) {
  return name
    .split(" ")
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}
function ageFromBirthDate(birthDate: string) {
  const d = new Date(birthDate);
  if (isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
  return age;
}
function fmtDate(d: Date, loc: string = "es-ES") {
  return new Intl.DateTimeFormat(loc, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

interface PageProps {
  params: Promise<{ id: string }>;
}

const PAST_RENDER_LIMIT = 120;
const UPCOMING_RENDER_LIMIT = 120;

export default async function StudentDetailPage({ params }: PageProps) {
  const term = await getTerm();
  const tx = await getTranslations("ui.s_id_page");
  const tImage = await getTranslations("tournaments.imageConsent");
  const intlLocale = (await getLocale()) === "en" ? "en-GB" : "es-ES";
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const user = session?.user ?? null;
  if (!user) redirect("/login");
  await redirectIfStudentsLimited(user.id);

  const activeClubId = await getActiveWorkClubId(user.id);
  const [student] = await db
    .select()
    .from(students)
    .where(
      and(
        eq(students.id, id),
        sharedWithClubCondition(
          students.coachId,
          students.clubId,
          user.id,
          activeClubId
        )
      )
    )
    .limit(1);
  if (!student) notFound();

  const isOwner = student.coachId === user.id;
  const authorName = isOwner
    ? null
    : ((
        await db
          .select({ name: users.name })
          .from(users)
          .where(eq(users.id, student.coachId))
          .limit(1)
      )[0]?.name ?? null);

  // Contactos para los mensajes del club (solo alumnos de un club). Si las
  // tablas de mensajes no existieran, la ficha se muestra igual sin la sección.
  const guardiansData = student.clubId
    ? await Promise.all([
        listGuardians(student.id),
        db
          .select({ name: clubs.name })
          .from(clubs)
          .where(eq(clubs.id, student.clubId))
          .limit(1),
      ])
        .then(([list, [club]]) => ({ list, clubName: club?.name ?? "El club" }))
        .catch((error) => {
          console.error("[student] guardians failed", error);
          return null;
        })
    : null;

  const trainingStatsPromise = loadStudentTrainingStats(id);

  // Monitores asignados por el gestor (solo alumnos de un club).
  const ownedClub = student.clubId ? await getOwnedClub(user.id) : null;
  const canAssignCoaches = !!student.clubId && ownedClub?.id === student.clubId;
  const [assignedCoaches, coachOptions] = student.clubId
    ? await Promise.all([
        listStudentCoaches(id),
        canAssignCoaches
          ? getAssignableCoaches(student.clubId)
          : Promise.resolve([]),
      ])
    : [[], []];
  // Si las tablas de objetivos no existieran, la ficha se muestra igual sin la sección.
  const objectives = await loadStudentObjectives(student.id, {
    includeHidden: true,
  }).catch((error) => {
    console.error("[student] objectives failed", error);
    return null;
  });
  // Desde la ficha solo se personaliza para este alumno o, si es particular y
  // el monitor es el propietario, para todos sus alumnos particulares. Los
  // cambios para todo el club se hacen en /club/[clubId]/objetivos.
  // Fichas de vídeo. Si la tabla aún no existe (migración 0098 sin aplicar),
  // la ficha se muestra igual sin la sección.
  const videos: StudentVideoItem[] | null = await db
    .select({
      id: studentVideos.id,
      location: studentVideos.location,
      event: studentVideos.event,
      recordedOn: studentVideos.recordedOn,
      notes: studentVideos.notes,
      videoUrl: studentVideos.videoUrl,
    })
    .from(studentVideos)
    .where(eq(studentVideos.studentId, student.id))
    .orderBy(desc(studentVideos.recordedOn), desc(studentVideos.createdAt))
    .catch((error) => {
      console.error("[student] videos failed", error);
      return null;
    });
  // Igual que en las acciones: un alumno de club solo lo editan sus miembros.
  const canEditVideos =
    !student.clubId || (await canTagWithClub(user.id, student.clubId));
  const objectiveScopes: ScopeOption[] = [
    {
      id: "student",
      label: tx("soloEsteAlumno"),
      hint: `Los cambios solo afectan a ${student.name}.`,
    },
  ];
  if (!student.clubId && isOwner) {
    objectiveScopes.push({
      id: "coach",
      label: tx("todosMisAlumnos"),
      hint: tx("losCambiosAfectanA"),
    });
  }
  const [statsRows, past, upcoming] = await Promise.all([
    db
      .select({
        totalSessions: sql<number>`COUNT(*)`,
        pastCount: sql<number>`COUNT(*) FILTER (WHERE ${sessions.scheduledAt} < now())`,
        upcomingCount: sql<number>`COUNT(*) FILTER (WHERE ${sessions.scheduledAt} >= now())`,
        // Misma definición que "Tiempo jugado" (lib/stats/load-training-stats):
        // sesiones pasadas, no canceladas y a las que el alumno no faltó.
        playedCount: sql<number>`COUNT(*) FILTER (WHERE ${sessions.scheduledAt} < now() AND ${sessions.status} <> 'cancelled' AND (${sessionStudents.attended} IS NOT FALSE OR ${sessions.status} <> 'completed'))`,
        playedMinutes: sql<number>`COALESCE(SUM(${sessions.durationMinutes}) FILTER (WHERE ${sessions.scheduledAt} < now() AND ${sessions.status} <> 'cancelled' AND (${sessionStudents.attended} IS NOT FALSE OR ${sessions.status} <> 'completed')), 0)`,
        pastWithAttendanceCount: sql<number>`COUNT(*) FILTER (WHERE ${sessions.scheduledAt} < now() AND (${sessionStudents.attended} = true OR (${sessionStudents.attended} = false AND ${sessions.status} = 'completed')))`,
        attendedCount: sql<number>`COUNT(*) FILTER (WHERE ${sessions.scheduledAt} < now() AND ${sessionStudents.attended} = true)`,
        last30PastCount: sql<number>`COUNT(*) FILTER (WHERE ${sessions.scheduledAt} >= (now() - INTERVAL '30 days') AND ${sessions.scheduledAt} < now())`,
      })
      .from(sessionStudents)
      .innerJoin(sessions, eq(sessionStudents.sessionId, sessions.id))
      .where(eq(sessionStudents.studentId, student.id)),
    db
      .select({
        ssId: sessionStudents.id,
        attended: sessionStudents.attended,
        rating: sessionStudents.rating,
        feedback: sessionStudents.feedback,
        sessionId: sessions.id,
        title: sessions.title,
        scheduledAt: sessions.scheduledAt,
        durationMinutes: sessions.durationMinutes,
        intensity: sessions.intensity,
        objective: sessions.objective,
      })
      .from(sessionStudents)
      .innerJoin(sessions, eq(sessionStudents.sessionId, sessions.id))
      .where(
        and(
          eq(sessionStudents.studentId, student.id),
          sql`${sessions.scheduledAt} < now()`
        )
      )
      .orderBy(desc(sessions.scheduledAt))
      .limit(PAST_RENDER_LIMIT),
    db
      .select({
        ssId: sessionStudents.id,
        sessionId: sessions.id,
        title: sessions.title,
        scheduledAt: sessions.scheduledAt,
        durationMinutes: sessions.durationMinutes,
      })
      .from(sessionStudents)
      .innerJoin(sessions, eq(sessionStudents.sessionId, sessions.id))
      .where(
        and(
          eq(sessionStudents.studentId, student.id),
          sql`${sessions.scheduledAt} >= now()`
        )
      )
      .orderBy(asc(sessions.scheduledAt))
      .limit(UPCOMING_RENDER_LIMIT),
  ]);

  const stats = statsRows[0];
  const totalSessions = Number(stats?.totalSessions ?? 0);
  const pastCount = Number(stats?.pastCount ?? 0);
  const upcomingCount = Number(stats?.upcomingCount ?? 0);
  const playedCount = Number(stats?.playedCount ?? 0);
  const playedMinutes = Number(stats?.playedMinutes ?? 0);
  const pastWithAttendanceCount = Number(stats?.pastWithAttendanceCount ?? 0);
  const attendedCount = Number(stats?.attendedCount ?? 0);
  const attendanceRate =
    pastWithAttendanceCount > 0
      ? attendedCount / pastWithAttendanceCount
      : null;
  const isReliable =
    attendanceRate != null &&
    attendanceRate >= 0.8 &&
    pastWithAttendanceCount >= 3;

  const sessionsPerWeek =
    Number(stats?.last30PastCount ?? 0) > 0
      ? (Number(stats?.last30PastCount ?? 0) / 4.3).toFixed(1)
      : "0";

  const nextSession = upcoming[0];
  const age = student.birthDate ? ageFromBirthDate(student.birthDate) : null;
  const level = student.playerLevel as PlayerLevel | null;

  return (
    <div className="tp-page">
      <div className="tp-page-pad space-y-8">
        {/* Masthead */}
        <header className="tp-hero-panel p-6 text-white sm:p-8">
          <div className="mb-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Link
                href="/students"
                className="rounded-full border border-white/12 bg-white/8 px-3 py-1 text-[11px] font-black uppercase text-white/70 transition-colors hover:text-white"
              >
                {tx("alumnos")}
              </Link>
              <span className="text-[11px] font-black uppercase text-white/25">
                /
              </span>
              <p className="rounded-full bg-[#D6FF38] px-3 py-1 text-[11px] font-black uppercase text-[#050505]">
                {tx("fichaIndividual")}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <ReportDialogButton
                studentId={student.id}
                studentName={student.name}
              />
              {isOwner && (
                <>
                  <Link
                    href={`/students/${student.id}/edit`}
                    className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/12 px-3 text-[11px] font-black uppercase text-white/70 transition-colors hover:border-[#D6FF38] hover:text-[#D6FF38]"
                  >
                    <Pencil className="size-3" strokeWidth={1.6} />
                    {tx("editar")}
                  </Link>
                  <DeleteStudentButton
                    studentId={student.id}
                    studentName={student.name}
                  />
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-[auto_1fr] items-end gap-4 sm:gap-6">
            <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-full border-4 border-white/18 bg-white/8">
              {student.imageUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={student.imageUrl}
                  alt={student.name}
                  className="size-full object-cover"
                />
              ) : (
                <span className="text-2xl font-black text-white/86">
                  {initialsFromName(student.name)}
                </span>
              )}
            </div>
            <div className="min-w-0">
              <h1 className="break-words text-4xl font-black leading-tight text-white md:text-5xl">
                {student.name}
              </h1>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 mt-3 text-[12px] tabular-nums">
                {student.leftAt && (
                  <span className="rounded-full bg-red-500/20 px-3 py-1 text-[10px] font-black uppercase text-red-200">
                    {tx("deBajaDesdeV1", { v1: formatDay(student.leftAt, intlLocale) })}
                  </span>
                )}
                {level && (
                  <span className="rounded-full bg-white/8 px-3 py-1 text-[10px] font-black uppercase text-white/62">
                    {LEVEL_CODE[level]} · {term(LEVEL_LABEL[level])}
                  </span>
                )}
                {age != null && (
                  <span className="rounded-full bg-white/8 px-3 py-1 text-[10px] font-black uppercase text-white/58">
                    {tx("v1Anos", { v1: age })}</span>
                )}
                {isReliable && (
                  <span className="rounded-full bg-[#D6FF38]/15 px-3 py-1 text-[10px] font-black uppercase text-[#D6FF38]">
                    {tx("fiable")}
                  </span>
                )}
                {student.email && (
                  <span className="truncate text-white/50">
                    {student.email}
                  </span>
                )}
                {!isOwner && authorName && (
                  <span className="rounded-full bg-white/8 px-3 py-1 text-[10px] font-black uppercase text-white/58">
                    {tx("alumnoDeV1", { v1: authorName })}
                  </span>
                )}
              </div>
            </div>
          </div>
        </header>

        {student.clubId && (
          <AssignedCoachesPanel
            key={assignedCoaches.map((c) => c.id).join(",")}
            endpoint={`/api/students/${id}/coaches`}
            assigned={assignedCoaches}
            options={coachOptions}
            canEdit={canAssignCoaches}
            subject="este alumno"
          />
        )}

        {/* Stats strip */}
        <section className="tp-panel grid grid-cols-2 overflow-hidden p-0 md:grid-cols-4">
          <StatCell label={tx("sesionesTotales")} value={totalSessions.toString()} />
          <StatCell label={tx("entrenadas")} value={playedCount.toString()} />
          <StatCell label={tx("proximas")} value={upcomingCount.toString()} accent />
          <StatCell
            label={tx("horasEntrenadas")}
            value={formatHours(playedMinutes)}
          />
        </section>

        <TrainingStatsPanel
          stats={await trainingStatsPromise}
          title={tx("estadisticaDeEntrenamiento")}
        />

        {/* Perfil + enlace */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-[3fr_2fr]">
          <div className="tp-panel p-5 sm:p-6">
            <div className="grid grid-cols-[auto_1fr] items-baseline gap-3 border-b border-[#050505]/10 pb-3 dark:border-white/10">
              <p className="text-[10px] font-black tabular-nums text-brand">
                01
              </p>
              <p className="text-[10px] font-black uppercase text-foreground/50">
                {tx("fichaFisica")}
              </p>
            </div>
            <dl className="grid grid-cols-2 divide-x divide-y divide-[#050505]/10 border-b border-[#050505]/10 dark:divide-white/10 dark:border-white/10 md:grid-cols-3">
              <InfoRow
                label={tx("genero")}
                value={
                  student.gender ? GENDER_LABEL[student.gender as Gender] : "—"
                }
              />
              <InfoRow
                label={tx("nacimiento")}
                value={
                  student.birthDate
                    ? new Intl.DateTimeFormat(intlLocale, {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      }).format(new Date(student.birthDate))
                    : "—"
                }
              />
              <InfoRow
                label={tx("mano")}
                value={
                  student.dominantHand
                    ? HAND_LABEL[student.dominantHand as DominantHand]
                    : "—"
                }
              />
              <InfoRow
                label={tx("altura")}
                value={student.heightCm ? `${student.heightCm} cm` : "—"}
              />
              <InfoRow
                label={tx("peso")}
                value={student.weightKg ? `${student.weightKg} kg` : "—"}
              />
              <InfoRow
                label={tx("experiencia")}
                value={
                  student.yearsExperience != null
                    ? tx("v1AnoV2", { v1: student.yearsExperience, v2: student.yearsExperience !== 1 ? "s" : "" })
                    : "—"
                }
              />
            </dl>

            <p className="mt-6 mb-2 text-[10px] font-black uppercase text-foreground/50">
              {tx("altaYBaja")}
            </p>
            <dl className="grid grid-cols-2 divide-x divide-y divide-[#050505]/10 border-y border-[#050505]/10 dark:divide-white/10 dark:border-white/10 md:grid-cols-3">
              <InfoRow
                label={tx("fechaDeAlta")}
                value={formatDay(student.joinedAt, intlLocale)}
              />
              <InfoRow
                label={tx("comoNosConocio")}
                value={
                  [howFoundLabel(student.howFound), student.howFoundDetail]
                    .filter(Boolean)
                    .join(" · ") || "—"
                }
              />
              <InfoRow
                label={tx("estado")}
                value={student.leftAt ? "De baja" : "Activo"}
              />
              {student.leftAt && (
                <>
                  <InfoRow
                    label={tx("fechaDeBaja")}
                    value={formatDay(student.leftAt, intlLocale)}
                  />
                  <InfoRow
                    label={tx("motivoDeLaBaja")}
                    value={
                      [
                        leftReasonLabel(student.leftReason),
                        student.leftReasonDetail,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "—"
                    }
                  />
                </>
              )}
            </dl>
            {student.notes && (
              <div className="mt-6">
                <p className="mb-2 text-[10px] font-black uppercase text-foreground/50">
                  {tx("notasDelEntrenador")}
                </p>
                <p className="whitespace-pre-wrap rounded-[20px] border border-brand/20 bg-brand/10 p-4 text-[15px] font-semibold leading-relaxed text-foreground/80">
                  {student.notes}
                </p>
              </div>
            )}
          </div>

          <aside className="tp-panel p-5 sm:p-6">
            <div className="grid grid-cols-[auto_1fr] items-baseline gap-3 border-b border-[#050505]/10 pb-3 dark:border-white/10">
              <p className="text-[10px] font-black tabular-nums text-brand">
                02
              </p>
              <p className="text-[10px] font-black uppercase text-foreground/50">
                {tx("enlaceDePerfil")}
              </p>
            </div>
            <p className="text-[13px] text-foreground/60 leading-relaxed mt-4 mb-4">
              {tx("generaUnEnlaceTemporal")}
            </p>
            {isOwner ? (
              <GenerateProfileLinkButton studentId={student.id} />
            ) : (
              <p className="text-[12px] italic text-foreground/40">
                {tx("soloV1PuedeGenerar", { v1: authorName ?? tx("theCoach") })}</p>
            )}
          </aside>
        </section>

        {guardiansData && (
          <section className="tp-panel p-5 sm:p-6">
            <div className="mb-4 grid grid-cols-[auto_1fr] items-baseline gap-3 border-b border-[#050505]/10 pb-3 dark:border-white/10">
              <Mail className="size-3 text-brand" />
              <p className="text-[10px] font-black uppercase text-foreground/50">
                {tx("contactosParaMensajes")}
              </p>
            </div>
            <GuardiansPanel
              studentId={student.id}
              studentName={student.name}
              clubName={guardiansData.clubName}
              adult={isAdult(student.birthDate)}
              initialGuardians={guardiansData.list}
            />
          </section>
        )}

        <section className="tp-panel p-5 sm:p-6">
          <div className="mb-4 grid grid-cols-[auto_1fr] items-baseline gap-3 border-b border-[#050505]/10 pb-3 dark:border-white/10">
            <Camera className="size-3 text-brand" />
            <p className="text-[10px] font-black uppercase text-foreground/50">
              {tImage("title")}
            </p>
          </div>
          <ImageConsentPanel
            studentId={student.id}
            initial={{
              consent: student.imageConsent,
              on: student.imageConsentOn,
              ref: student.imageConsentRef,
            }}
          />
        </section>

        {/* Fiabilidad + Proyección */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="tp-panel p-5 sm:p-6">
            <div className="grid grid-cols-[auto_1fr] items-baseline gap-3 border-b border-[#050505]/10 pb-3 dark:border-white/10">
              <p className="text-[10px] font-black tabular-nums text-brand">
                03
              </p>
              <p className="text-[10px] font-black uppercase text-foreground/50">
                {tx("fiabilidadAsistencia")}
              </p>
            </div>
            {pastWithAttendanceCount === 0 ? (
              <p className="text-[13px] text-foreground/55 mt-4">
                {tx("registraLaAsistenciaEn")}
              </p>
            ) : (
              <div className="mt-5 space-y-3">
                <div className="flex items-baseline justify-between">
                  <span className="text-[10px] font-black uppercase text-foreground/55">
                    {tx("asistencia")}
                  </span>
                  <span className="text-3xl font-black tabular-nums text-foreground">
                    {Math.round((attendanceRate ?? 0) * 100)}%
                  </span>
                </div>
                <div className="h-px bg-foreground/10 relative overflow-hidden">
                  <div
                    className={cn(
                      "absolute inset-y-0 left-0 h-[3px] -translate-y-px",
                      (attendanceRate ?? 0) >= 0.8
                        ? "bg-brand"
                        : (attendanceRate ?? 0) >= 0.5
                          ? "bg-foreground/60"
                          : "bg-destructive"
                    )}
                    style={{
                      width: `${Math.round((attendanceRate ?? 0) * 100)}%`,
                    }}
                  />
                </div>
                <p className="text-[11px] text-foreground/50 tabular-nums">
                  {attendedCount}{" "}{tx("de")}{" "}{pastWithAttendanceCount}{" "}{tx("sesionesConRegistro")}{" "}
                  {isReliable
                    ? "Cliente fiable"
                    : pastWithAttendanceCount < 3
                      ? "Pocas sesiones"
                      : "Asistencia irregular"}
                </p>
              </div>
            )}
          </div>

          <div className="tp-panel p-5 sm:p-6">
            <div className="grid grid-cols-[auto_1fr] items-baseline gap-3 border-b border-[#050505]/10 pb-3 dark:border-white/10">
              <p className="text-[10px] font-black tabular-nums text-brand">
                04
              </p>
              <p className="text-[10px] font-black uppercase text-foreground/50">
                {tx("proyeccionRitmo")}
              </p>
            </div>
            <div className="grid grid-cols-3 gap-4 mt-5">
              <div>
                <p className="mb-1 text-[9px] font-black uppercase text-foreground/45">
                  {tx("proxima")}
                </p>
                {nextSession ? (
                  <Link
                    href={`/sessions/${nextSession.sessionId}`}
                    className="group block"
                  >
                    <p className="truncate text-[14px] font-black leading-tight text-foreground transition-colors group-hover:text-brand">
                      {nextSession.title}
                    </p>
                    <p className="text-[11px] text-foreground/50 mt-0.5 tabular-nums">
                      {fmtDate(new Date(nextSession.scheduledAt), intlLocale)}
                    </p>
                  </Link>
                ) : (
                  <p className="text-[13px] text-foreground/50">{tx("ninguna")}</p>
                )}
              </div>
              <div>
                <p className="mb-1 text-[9px] font-black uppercase text-foreground/45">
                  {tx("ritmo")}
                </p>
                <p className="text-3xl font-black tabular-nums leading-none text-foreground">
                  {sessionsPerWeek}
                </p>
                <p className="text-[11px] text-foreground/50 mt-1">
                  {tx("sesSemana30d")}
                </p>
              </div>
              <div>
                <p className="mb-1 text-[9px] font-black uppercase text-foreground/45">
                  {tx("acumuladas")}
                </p>
                <p className="text-3xl font-black tabular-nums leading-none text-foreground">
                  {formatHours(playedMinutes)}
                </p>
                <p className="text-[11px] text-foreground/50 mt-1">
                  {tx("entrenadas2")}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Vídeos */}
        {videos && (
          <section className="tp-panel p-5 sm:p-6">
            <div className="grid grid-cols-[auto_auto_1fr_auto] items-baseline gap-3 border-b border-[#050505]/10 pb-3 dark:border-white/10">
              <p className="text-[10px] font-black tabular-nums text-brand">
                05
              </p>
              <Video className="size-3 self-center text-brand" />
              <p className="text-[10px] font-black uppercase text-foreground/50">
                {tx("videos")}
              </p>
              <p className="text-[10px] font-black tabular-nums text-foreground/40">
                {videos.length}
              </p>
            </div>
            <StudentVideosPanel
              studentId={student.id}
              studentName={student.name}
              canEdit={canEditVideos}
              initialVideos={videos}
              actions={{
                create: createStudentVideo,
                update: updateStudentVideo,
                remove: deleteStudentVideo,
              }}
            />
          </section>
        )}

        {/* Objetivos por etapa */}
        {objectives && (
          <section className="tp-panel p-5 sm:p-6">
            <div className="grid grid-cols-[auto_1fr_auto] items-baseline gap-3 border-b border-[#050505]/10 pb-3 dark:border-white/10">
              <p className="text-[10px] font-black tabular-nums text-brand">
                06
              </p>
              <p className="text-[10px] font-black uppercase text-foreground/50">
                {tx("objetivosPorEtapa")}
              </p>
              <p className="text-[10px] font-black tabular-nums text-foreground/40">
                {objectives.filter((o) => !o.hidden && o.achieved).length}/
                {objectives.filter((o) => !o.hidden).length}
              </p>
            </div>
            <ObjectivesChecklist
              studentId={student.id}
              items={objectives}
              scopes={objectiveScopes}
              defaultBall={defaultBallForStudent(
                student.playerLevel,
                student.birthDate
              )}
            />
          </section>
        )}

        {/* Próximas */}
        <section className="tp-panel p-5 sm:p-6">
          <div className="grid grid-cols-[auto_1fr_auto] items-baseline gap-3 border-b border-[#050505]/10 pb-3 dark:border-white/10">
            <p className="text-[10px] font-black tabular-nums text-brand">07</p>
            <p className="text-[10px] font-black uppercase text-foreground/50">
              {tx("proximasSesiones")}
            </p>
            <p className="text-[10px] font-black tabular-nums text-foreground/40">
              {upcomingCount}
            </p>
          </div>
          <div className="pt-4">
            <UpcomingList
              items={upcoming.map((s) => ({
                ssId: s.ssId,
                sessionId: s.sessionId,
                title: s.title,
                scheduledAt: new Date(s.scheduledAt).toISOString(),
                durationMinutes: s.durationMinutes,
              }))}
            />
          </div>
        </section>

        {/* Historial */}
        <section className="tp-panel p-5 sm:p-6">
          <div className="grid grid-cols-[auto_1fr_auto] items-baseline gap-3 border-b border-[#050505]/10 pb-3 dark:border-white/10">
            <p className="text-[10px] font-black tabular-nums text-brand">08</p>
            <p className="text-[10px] font-black uppercase text-foreground/50">
              {tx("historialYFeedback")}
            </p>
            <p className="text-[10px] font-black tabular-nums text-foreground/40">
              {pastCount}
            </p>
          </div>
          {past.length === 0 ? (
            <p className="text-[13px] text-foreground/55 mt-6">
              {tx("todaviaNoHaySesiones2")}
            </p>
          ) : (
            <ul className="divide-y divide-[#050505]/10 dark:divide-white/10">
              {past.map((s, idx) => (
                <li
                  key={s.ssId}
                  className="py-5 grid grid-cols-1 lg:grid-cols-[auto_1fr_1fr] gap-5 items-start"
                >
                  <div className="flex items-start gap-4">
                    <span className="font-sans text-[10px] tabular-nums tracking-[0.18em] text-foreground/35 w-8 pt-1">
                      {String(idx + 1).padStart(3, "0")}
                    </span>
                    <div className="size-9 border border-foreground/20 flex items-center justify-center shrink-0">
                      <ClipboardList
                        className="size-3.5 text-foreground/60"
                        strokeWidth={1.6}
                      />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <Link
                      href={`/sessions/${s.sessionId}`}
                      className="block truncate text-[17px] font-black text-foreground transition-colors hover:text-brand"
                    >
                      {s.title}
                    </Link>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 mt-1 text-[11px] text-foreground/55 tabular-nums">
                      <span>{fmtDate(new Date(s.scheduledAt), intlLocale)}</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3" strokeWidth={1.6} />{" "}
                        {s.durationMinutes}′
                      </span>
                      {s.intensity != null && (
                        <span className="inline-flex items-center gap-1">
                          <Flame className="size-3" strokeWidth={1.6} />{" "}
                          {s.intensity}/5
                        </span>
                      )}
                    </div>
                    {s.objective && (
                      <p className="text-[12px] text-foreground/55 italic mt-1 truncate">
                        {s.objective}
                      </p>
                    )}
                  </div>
                  <div className="min-w-0">
                    {isOwner ? (
                      <SessionFeedback
                        sessionStudentId={s.ssId}
                        studentId={student.id}
                        initialAttended={s.attended}
                        initialRating={s.rating}
                        initialFeedback={s.feedback}
                      />
                    ) : (
                      <p className="text-[12px] italic text-foreground/40">
                        {s.attended == null
                          ? tx("sinRegistroDeAsistencia")
                          : s.attended
                            ? "Asistió."
                            : "No asistió."}
                        {s.rating != null && ` · ${s.rating}/5`}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <footer className="grid gap-3 pt-2 text-[11px] text-foreground/45 sm:grid-cols-[1fr_auto] sm:items-end sm:gap-4">
          <p className="max-w-md text-[13px] font-semibold text-foreground/55">
            {tx("entrenarEsAcompanarCada")}
          </p>
          <p className="font-black uppercase tabular-nums">
            {tx("tenplanner04V1", { v1: student.id.slice(0, 4) })}
          </p>
        </footer>
      </div>
    </div>
  );
}

function StatCell({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <div className="border-l border-[#050505]/10 px-4 py-5 first:border-l-0 dark:border-white/10">
      <p className="mb-1.5 text-[9px] font-black uppercase text-foreground/45">
        {label}
      </p>
      <p
        className={cn(
          "text-3xl font-black tabular-nums leading-none",
          accent ? "text-brand" : "text-foreground"
        )}
      >
        {value}
      </p>
    </div>
  );
}

/** "05 nov 2026" a partir de una fecha YYYY-MM-DD (sin desfase horario). */
function formatDay(isoDate: string | null, loc: string = "es-ES") {
  if (!isoDate) return "—";
  return new Intl.DateTimeFormat(loc, {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${isoDate}T12:00:00Z`));
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="px-4 py-4">
      <p className="mb-1 text-[9px] font-black uppercase text-foreground/45">
        {label}
      </p>
      <p className="text-[14px] text-foreground">{value}</p>
    </div>
  );
}
