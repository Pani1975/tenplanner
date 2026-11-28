import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { db } from "@/db";
import { sessionStudents, sessions, students } from "@/db/schema";
import { asc, eq } from "drizzle-orm";
import { loadSessionPlan } from "@/lib/sessions/plan";
import { getExerciseDiagrams } from "@/lib/exercise-diagrams";
import { ExecuteSessionClient } from "./execute-client";
import { canEditSession } from "@/lib/sessions/permissions";
import { isUuid } from "@/lib/ids";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function ExecuteSessionPage({ params }: PageProps) {
  const supabase = await createClient();
  const {
    data: { session: authSession },
  } = await supabase.auth.getSession();
  const user = authSession?.user ?? null;
  if (!user) redirect("/login");

  const { id } = await params;
  if (!isUuid(id)) notFound();

  const [sessionRow] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, id))
    .limit(1);

  if (!sessionRow) notFound();
  if (!(await canEditSession(user.id, sessionRow))) notFound();

  const studentRows = await db
    .select({
      id: students.id,
      name: students.name,
      attended: sessionStudents.attended,
      rating: sessionStudents.rating,
    })
    .from(sessionStudents)
    .innerJoin(students, eq(sessionStudents.studentId, students.id))
    .where(eq(sessionStudents.sessionId, id))
    .orderBy(asc(students.name));

  const plan = await loadSessionPlan(id, user.id);
  const resolvedExercises = plan.items.map((item, orderIndex) => {
    if (item.kind === "exercise") {
      return {
        key: item.key,
        kind: "exercise" as const,
        exerciseId: item.exerciseId,
        name: item.name,
        category: item.category,
        difficulty: item.difficulty,
        description: item.description,
        durationMinutes: item.durationMinutes ?? item.defaultDurationMinutes,
        notes: item.notes,
        orderIndex,
        steps: item.steps,
        tips: item.tips,
        materials: item.materials,
      };
    }
    if (item.kind === "warmup") {
      return {
        key: item.key,
        kind: "text" as const,
        exerciseId: null,
        name: "Descanso",
        category: "warmup",
        difficulty: "",
        description: null,
        durationMinutes: item.durationMinutes ?? 0,
        notes: item.notes,
        orderIndex,
        steps: [],
        tips: null,
        materials: [],
      };
    }
    if (item.kind === "stations") {
      const stationLines = item.stations.map(
        (station, idx) =>
          `${idx + 1}. ${station.kind === "exercise" ? (station.exerciseName ?? "Ejercicio") : (station.freeText ?? "")}`
      );
      return {
        key: item.key,
        kind: "text" as const,
        exerciseId: null,
        name: "Estaciones",
        category: "stations",
        difficulty: "",
        description: [item.introText, ...stationLines]
          .filter((v) => v && v.trim())
          .join("\n"),
        durationMinutes: item.durationMinutes ?? 0,
        notes: item.notes,
        orderIndex,
        steps: [],
        tips: null,
        materials: [],
      };
    }
    return {
      key: item.key,
      kind: "text" as const,
      exerciseId: null,
      name: item.text,
      category: "text",
      difficulty: "",
      description: item.description,
      durationMinutes: item.durationMinutes ?? 0,
      notes: item.notes,
      orderIndex,
      steps: [],
      tips: null,
      materials: [],
    };
  });

  // Dos pistas: cada elemento indica su pista, bloque y rotación.
  const twoCourts = sessionRow.courts === 2;
  const rotatingBlocks = new Set(
    plan.blocks.filter((b) => b.rotates).map((b) => b.orderIndex)
  );
  const exercisesForClient = resolvedExercises.map((e, i) => {
    const item = plan.items[i];
    if (!item) return e;
    // El bloque decide el color de la tarjeta (calentamiento, principal, calma).
    if (!twoCourts) return { ...e, blockOrder: item.blockOrder };
    return {
      ...e,
      court: item.court === 2 ? (2 as const) : (1 as const),
      ledBy: item.ledBy ?? null,
      turnMinutes: item.turnMinutes ?? null,
      turnSize: item.turnSize ?? null,
      blockOrder: item.blockOrder,
      blockRotates: rotatingBlocks.has(item.blockOrder),
    };
  });

  return (
    <ExecuteSessionClient
      userId={user.id}
      session={{
        id: sessionRow.id,
        title: sessionRow.title,
        durationMinutes: sessionRow.durationMinutes,
        scheduledAt: sessionRow.scheduledAt.toISOString(),
        status: sessionRow.status,
        coachRating: sessionRow.coachRating,
        coachComment: sessionRow.coachComment,
        courts: twoCourts ? 2 : 1,
      }}
      students={studentRows}
      exercises={exercisesForClient}
      diagrams={getExerciseDiagrams(
        resolvedExercises
          .map((e) => e.exerciseId)
          .filter((x): x is string => !!x)
      )}
    />
  );
}
