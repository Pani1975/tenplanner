import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import { after } from "next/server";
import { NextResponse } from "next/server";
import { db } from "@/db";
import {
  classes,
  exercises,
  groups,
  sessionBlockItems,
  sessionBlocks,
  sessionExercises,
  sessionStudents,
  sessions,
  students,
} from "@/db/schema";
import { createClient } from "@/lib/supabase/server";
import { removeSessionAudio } from "@/lib/session-audio";
import {
  sessionIdParamsSchema,
  updateSessionSchema,
  zodValidationErrorResponse,
} from "../validation";
import { exerciseVisibleToUserCondition } from "@/lib/exercise-access";
import { embedSession } from "@/lib/ai/semantic-search";
import {
  canTagWithClub,
  getActiveWorkClubId,
  sharedWithClubCondition,
} from "@/lib/clubs";
import { classDraftVisibility } from "@/lib/classes/visibility";
import { sumBlocksDuration, type StationItemJson } from "@/lib/block-items";
import {
  canEditSession,
  editableSessionCondition,
} from "@/lib/sessions/permissions";

function internalServerError() {
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}

type SessionBlockInputItem = {
  kind?: "exercise" | "text" | "warmup" | "stations";
  exerciseId?: string | null;
  freeText?: string | null;
  title?: string | null;
  durationMinutes?: number | null;
  notes?: string | null;
  stations?: Array<{
    kind: "exercise" | "text";
    exerciseId?: string | null;
    freeText?: string | null;
    durationMinutes?: number | null;
  }> | null;
  aspecto?: string | null;
  court?: number;
  ledBy?: string | null;
  turnMinutes?: number | null;
  turnSize?: number | null;
};

type SessionBlockInput = {
  orderIndex: number;
  title?: string | null;
  notes?: string | null;
  /** Dos pistas con rotación (solo con courts = 2). */
  rotates?: boolean;
  items: SessionBlockInputItem[];
};

type TrainingPhase = "activation" | "main" | "cooldown";

type ExerciseSnapshot = {
  id: string;
  name: string;
  description: string | null;
  durationMinutes: number;
};

const BLOCK_TITLE_BY_PHASE: Record<number, string> = {
  1: "Bloque inicial",
  2: "Bloque principal",
  3: "Bloque final",
};

function phaseToBlockOrder(phase?: string | null) {
  if (phase === "activation") return 1;
  if (phase === "cooldown") return 3;
  return 2;
}

function blockOrderToPhase(orderIndex: number): TrainingPhase {
  if (orderIndex === 1) return "activation";
  if (orderIndex === 3) return "cooldown";
  return "main";
}

function normalizePhase(phase?: string | null): TrainingPhase | null {
  if (phase === "activation" || phase === "main" || phase === "cooldown") {
    return phase;
  }
  return null;
}

function buildBlocksFromExercises(
  exerciseItems: {
    exerciseId: string;
    durationMinutes?: number | null;
    notes?: string | null;
    phase?: string | null;
  }[]
): SessionBlockInput[] {
  const grouped = new Map<number, SessionBlockInput>();
  for (const item of exerciseItems) {
    const orderIndex = phaseToBlockOrder(item.phase);
    const block =
      grouped.get(orderIndex) ??
      ({
        orderIndex,
        title: BLOCK_TITLE_BY_PHASE[orderIndex],
        notes: null,
        items: [],
      } satisfies SessionBlockInput);
    block.items.push({
      exerciseId: item.exerciseId,
      freeText: null,
      durationMinutes: item.durationMinutes ?? null,
      notes: item.notes ?? null,
    });
    grouped.set(orderIndex, block);
  }
  return [1, 2, 3].map(
    (orderIndex) =>
      grouped.get(orderIndex) ?? {
        orderIndex,
        title: BLOCK_TITLE_BY_PHASE[orderIndex],
        notes: null,
        items: [],
      }
  );
}

function normalizeBlocks(
  blocks: SessionBlockInput[] | null | undefined,
  exerciseItems: {
    exerciseId: string;
    durationMinutes?: number | null;
    notes?: string | null;
    phase?: string | null;
  }[]
) {
  const source =
    blocks && blocks.length > 0
      ? blocks
      : buildBlocksFromExercises(exerciseItems);
  const byOrder = new Map<number, SessionBlockInput>();

  for (const block of source) {
    const orderIndex = block.orderIndex;
    const existing =
      byOrder.get(orderIndex) ??
      ({
        orderIndex,
        title: block.title ?? BLOCK_TITLE_BY_PHASE[orderIndex],
        notes: block.notes ?? null,
        items: [],
      } satisfies SessionBlockInput);

    existing.title =
      block.title ?? existing.title ?? BLOCK_TITLE_BY_PHASE[orderIndex];
    existing.notes = block.notes ?? existing.notes ?? null;
    existing.rotates = block.rotates ?? existing.rotates;
    existing.items.push(...block.items);
    byOrder.set(orderIndex, existing);
  }

  return [1, 2, 3].map(
    (orderIndex) =>
      byOrder.get(orderIndex) ?? {
        orderIndex,
        title: BLOCK_TITLE_BY_PHASE[orderIndex],
        notes: null,
        items: [],
      }
  );
}

function exerciseIdsFromBlocks(blocks: SessionBlockInput[]) {
  return blocks.flatMap((block) =>
    block.items.flatMap((item) => [
      ...(item.exerciseId ? [item.exerciseId] : []),
      ...(item.stations ?? []).flatMap((s) =>
        s.exerciseId ? [s.exerciseId] : []
      ),
    ])
  );
}

function buildCompatibilityExercises(
  blocks: SessionBlockInput[],
  exerciseItems: {
    exerciseId: string;
    durationMinutes?: number | null;
    notes?: string | null;
    phase?: string | null;
    intensity?: number | null;
  }[]
) {
  if (exerciseItems.length > 0) return exerciseItems;

  return blocks.flatMap((block) =>
    block.items.flatMap((item) =>
      item.exerciseId
        ? [
            {
              exerciseId: item.exerciseId,
              durationMinutes: item.durationMinutes ?? null,
              notes: item.notes ?? null,
              phase: blockOrderToPhase(block.orderIndex),
              intensity: null,
            },
          ]
        : []
    )
  );
}

async function getAccessibleExerciseSnapshots(
  userId: string,
  exerciseIds: string[]
) {
  const uniqueIds = Array.from(new Set(exerciseIds));
  if (uniqueIds.length === 0) {
    return {
      snapshots: new Map<string, ExerciseSnapshot>(),
      inaccessibleIds: [],
    };
  }

  const rows = await db
    .select({
      id: exercises.id,
      name: exercises.name,
      description: exercises.description,
      durationMinutes: exercises.durationMinutes,
    })
    .from(exercises)
    .where(
      and(
        inArray(exercises.id, uniqueIds),
        exerciseVisibleToUserCondition(userId)
      )
    );

  const snapshots = new Map(rows.map((row) => [row.id, row]));
  const inaccessibleIds = uniqueIds.filter((id) => !snapshots.has(id));

  return { snapshots, inaccessibleIds };
}

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const params = await context.params;
  const parsedParams = sessionIdParamsSchema.safeParse(params);
  if (!parsedParams.success) {
    return zodValidationErrorResponse(parsedParams.error);
  }

  const { id } = parsedParams.data;

  try {
    const [session] = await db
      .select()
      .from(sessions)
      .where(and(eq(sessions.id, id), await editableSessionCondition(user.id)))
      .limit(1);

    if (!session) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    const exerciseRows = await db
      .select({
        orderIndex: sessionExercises.orderIndex,
        durationMinutes: sessionExercises.durationMinutes,
        notes: sessionExercises.notes,
        phase: sessionExercises.phase,
        intensity: sessionExercises.intensity,
        coachRating: sessionExercises.coachRating,
        actualDurationSeconds: sessionExercises.actualDurationSeconds,
        completedAt: sessionExercises.completedAt,
        executionNotes: sessionExercises.executionNotes,
        wasSkipped: sessionExercises.wasSkipped,
        exerciseId: exercises.id,
        exerciseName: exercises.name,
        exerciseCategory: exercises.category,
        exerciseDifficulty: exercises.difficulty,
        exerciseDurationMinutes: exercises.durationMinutes,
      })
      .from(sessionExercises)
      .innerJoin(exercises, eq(sessionExercises.exerciseId, exercises.id))
      .where(eq(sessionExercises.sessionId, id))
      .orderBy(asc(sessionExercises.orderIndex));

    const studentRows = await db
      .select({
        id: students.id,
        name: students.name,
        imageUrl: students.imageUrl,
      })
      .from(sessionStudents)
      .innerJoin(students, eq(sessionStudents.studentId, students.id))
      .where(eq(sessionStudents.sessionId, id));

    const blockRows = await db
      .select({
        blockId: sessionBlocks.id,
        blockOrderIndex: sessionBlocks.orderIndex,
        blockTitle: sessionBlocks.title,
        blockNotes: sessionBlocks.notes,
        itemId: sessionBlockItems.id,
        itemOrderIndex: sessionBlockItems.orderIndex,
        itemExerciseId: sessionBlockItems.exerciseId,
        itemExerciseName: sessionBlockItems.exerciseName,
        itemExerciseDescription: sessionBlockItems.exerciseDescription,
        itemFreeText: sessionBlockItems.freeText,
        itemDurationMinutes: sessionBlockItems.durationMinutes,
        itemNotes: sessionBlockItems.notes,
        itemKind: sessionBlockItems.kind,
        itemStations: sessionBlockItems.stations,
        // Datos de la biblioteca (para la animación cuando el ítem no tiene
        // descripción propia).
        itemLibraryDescription: exercises.description,
        itemExerciseObjectives: exercises.objectives,
        itemAnimationScene: exercises.animationScene,
      })
      .from(sessionBlocks)
      .leftJoin(
        sessionBlockItems,
        eq(sessionBlockItems.blockId, sessionBlocks.id)
      )
      .leftJoin(exercises, eq(exercises.id, sessionBlockItems.exerciseId))
      .where(eq(sessionBlocks.sessionId, id))
      .orderBy(
        asc(sessionBlocks.orderIndex),
        asc(sessionBlockItems.orderIndex)
      );

    const blockMap = new Map<
      string,
      {
        id: string;
        orderIndex: number;
        title: string | null;
        notes: string | null;
        items: Array<{
          id: string;
          orderIndex: number;
          exerciseId: string | null;
          exerciseName: string | null;
          exerciseDescription: string | null;
          freeText: string | null;
          durationMinutes: number | null;
          notes: string | null;
          kind: string | null;
          stations: StationItemJson[] | null;
          libraryDescription: string | null;
          exerciseObjectives: string | null;
          animationScene: string | null;
        }>;
      }
    >();

    for (const row of blockRows) {
      const block =
        blockMap.get(row.blockId) ??
        ({
          id: row.blockId,
          orderIndex: row.blockOrderIndex,
          title: row.blockTitle,
          notes: row.blockNotes,
          items: [],
        } satisfies {
          id: string;
          orderIndex: number;
          title: string | null;
          notes: string | null;
          items: Array<{
            id: string;
            orderIndex: number;
            exerciseId: string | null;
            exerciseName: string | null;
            exerciseDescription: string | null;
            freeText: string | null;
            durationMinutes: number | null;
            notes: string | null;
            kind: string | null;
            stations: StationItemJson[] | null;
            libraryDescription: string | null;
            exerciseObjectives: string | null;
            animationScene: string | null;
          }>;
        });
      if (row.itemId) {
        block.items.push({
          id: row.itemId,
          orderIndex: row.itemOrderIndex ?? 0,
          exerciseId: row.itemExerciseId,
          exerciseName: row.itemExerciseName,
          exerciseDescription: row.itemExerciseDescription,
          freeText: row.itemFreeText,
          durationMinutes: row.itemDurationMinutes,
          notes: row.itemNotes,
          kind: row.itemKind,
          stations: row.itemStations as StationItemJson[] | null,
          libraryDescription: row.itemLibraryDescription ?? null,
          exerciseObjectives: row.itemExerciseObjectives ?? null,
          animationScene: row.itemAnimationScene ?? null,
        });
      }
      blockMap.set(row.blockId, block);
    }

    return NextResponse.json({
      data: {
        id: session.id,
        title: session.title,
        description: session.description,
        scheduledAt: session.scheduledAt,
        durationMinutes: session.durationMinutes,
        userId: session.userId,
        objective: session.objective,
        material: session.material,
        observations: session.observations,
        sourceClassId: session.sourceClassId,
        intensity: session.intensity,
        tags: session.tags,
        location: session.location,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        exercises: exerciseRows.map((e) => ({
          exerciseId: e.exerciseId,
          name: e.exerciseName,
          category: e.exerciseCategory,
          difficulty: e.exerciseDifficulty,
          orderIndex: e.orderIndex,
          durationMinutes: e.durationMinutes ?? e.exerciseDurationMinutes,
          notes: e.notes,
          phase: e.phase,
          intensity: e.intensity,
          coachRating: e.coachRating,
          actualDurationSeconds: e.actualDurationSeconds,
          completedAt: e.completedAt,
          executionNotes: e.executionNotes,
          wasSkipped: e.wasSkipped,
        })),
        blocks: Array.from(blockMap.values()).sort(
          (a, b) => a.orderIndex - b.orderIndex
        ),
        students: studentRows,
      },
    });
  } catch {
    return internalServerError();
  }
}

export async function PUT(request: Request, context: RouteContext) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const params = await context.params;
  const parsedParams = sessionIdParamsSchema.safeParse(params);
  if (!parsedParams.success) {
    return zodValidationErrorResponse(parsedParams.error);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsedBody = updateSessionSchema.safeParse(body);
  if (!parsedBody.success) {
    return zodValidationErrorResponse(parsedBody.error);
  }

  const { id } = parsedParams.data;

  try {
    const [existing] = await db
      .select({
        userId: sessions.userId,
        coachId: sessions.coachId,
        clubId: sessions.clubId,
        status: sessions.status,
        courts: sessions.courts,
        secondPlaceId: sessions.secondPlaceId,
      })
      .from(sessions)
      .where(eq(sessions.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    if (!(await canEditSession(user.id, existing))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const {
      reopenIfCompleted,
      exercises: exerciseItems,
      blocks,
      studentIds,
      tags,
      durationManual,
      courts: requestedCourts,
      generation,
      absentStudentIds,
      ...sessionFields
    } = parsedBody.data;
    const courts = (requestedCourts ?? existing.courts) === 2 ? 2 : 1;

    if (studentIds !== undefined) {
      const unique = Array.from(new Set(studentIds));
      if (unique.length > 0) {
        const ownedRows = await db
          .select({ id: students.id })
          .from(students)
          .where(
            and(eq(students.coachId, user.id), inArray(students.id, unique))
          );
        if (ownedRows.length !== unique.length) {
          return NextResponse.json(
            { error: "Algunos alumnos no pertenecen al entrenador" },
            { status: 400 }
          );
        }
      }
    }

    if (sessionFields.groupId) {
      const groupActiveClubId = await getActiveWorkClubId(user.id);
      const [accessibleGroup] = await db
        .select({ id: groups.id })
        .from(groups)
        .where(
          and(
            eq(groups.id, sessionFields.groupId),
            sharedWithClubCondition(
              groups.coachId,
              groups.clubId,
              user.id,
              groupActiveClubId
            )
          )
        )
        .limit(1);
      if (!accessibleGroup) {
        return NextResponse.json(
          { error: "El grupo no existe o no es accesible" },
          { status: 400 }
        );
      }
    }

    if (sessionFields.sourceClassId) {
      const classActiveClubId = await getActiveWorkClubId(user.id);
      const [sourceClass] = await db
        .select({ id: classes.id })
        .from(classes)
        .where(
          and(
            eq(classes.id, sessionFields.sourceClassId),
            or(
              eq(classes.isLibrary, true),
              sharedWithClubCondition(
                classes.createdBy,
                classes.clubId,
                user.id,
                classActiveClubId
              )
            ),
            classDraftVisibility(user.id)
          )
        )
        .limit(1);

      if (!sourceClass) {
        return NextResponse.json(
          { error: "La clase de origen no existe o no es accesible" },
          { status: 400 }
        );
      }
    }

    const replacesPlan = exerciseItems !== undefined || blocks !== undefined;
    const normalizedBlocks = replacesPlan
      ? normalizeBlocks(blocks, exerciseItems ?? [])
      : [];
    // Sin dos pistas todo va en la pista 1 (aunque el cliente mande otra cosa).
    for (const block of normalizedBlocks) {
      // La rotación solo existe con dos pistas.
      block.rotates = courts === 2 && block.rotates === true;
      for (const item of block.items) {
        item.court = courts === 2 && item.court === 2 ? 2 : 1;
      }
    }
    const compatibilityExercises = replacesPlan
      ? buildCompatibilityExercises(normalizedBlocks, exerciseItems ?? [])
      : [];
    const exerciseIds = replacesPlan
      ? [
          ...compatibilityExercises.map((item) => item.exerciseId),
          ...exerciseIdsFromBlocks(normalizedBlocks),
        ]
      : [];
    const { snapshots, inaccessibleIds } = await getAccessibleExerciseSnapshots(
      user.id,
      exerciseIds
    );

    if (inaccessibleIds.length > 0) {
      return NextResponse.json(
        { error: "Algunos ejercicios no existen o no son accesibles" },
        { status: 400 }
      );
    }

    const updateValues: Record<string, unknown> = {};
    // Las pistas solo cambian junto con el plan (los items llevan su pista).
    if (replacesPlan) updateValues.courts = courts;
    // Plan diseñado por Ten Planner (motor F1) sobre una sesión existente.
    if (generation) {
      updateValues.generatedBy = "auto_v1";
      updateValues.generationInput = generation.input;
      updateValues.generationTrace = generation.trace ?? null;
    }
    // Una sesión completada que se edita vuelve a "pendiente": se marcará
    // otra vez como completada (con su cierre) cuando corresponda.
    if (reopenIfCompleted && existing.status === "completed") {
      updateValues.status = "scheduled";
      updateValues.planFollowed = null;
      updateValues.planChangeReason = null;
    }
    if (sessionFields.title !== undefined)
      updateValues.title = sessionFields.title;
    if (sessionFields.description !== undefined)
      updateValues.description = sessionFields.description;
    if (sessionFields.scheduledAt !== undefined)
      updateValues.scheduledAt = new Date(sessionFields.scheduledAt);
    if (sessionFields.objective !== undefined)
      updateValues.objective = sessionFields.objective;
    if (sessionFields.material !== undefined)
      updateValues.material = sessionFields.material;
    if (sessionFields.observations !== undefined)
      updateValues.observations = sessionFields.observations;
    if (sessionFields.sourceClassId !== undefined)
      updateValues.sourceClassId = sessionFields.sourceClassId;
    if (sessionFields.intensity !== undefined)
      updateValues.intensity = sessionFields.intensity;
    if (sessionFields.location !== undefined)
      updateValues.location = sessionFields.location;
    if (sessionFields.placeId !== undefined)
      updateValues.placeId = sessionFields.placeId;
    // Segundo lugar: solo con dos pistas; con una se vacía.
    if (replacesPlan || sessionFields.secondPlaceId !== undefined) {
      updateValues.secondPlaceId =
        courts === 2
          ? (sessionFields.secondPlaceId ?? existing.secondPlaceId ?? null)
          : null;
    }
    if (sessionFields.groupId !== undefined)
      updateValues.groupId = sessionFields.groupId;
    if (
      sessionFields.coachId !== undefined &&
      sessionFields.coachId !== (existing.coachId ?? existing.userId)
    ) {
      // Solo en sesiones del club y con un monitor activo de ese club.
      const coachId = sessionFields.coachId;
      if (!coachId) updateValues.coachId = null;
      else if (
        existing.clubId &&
        (await canTagWithClub(coachId, existing.clubId))
      )
        updateValues.coachId = coachId === existing.userId ? null : coachId;
      else
        return NextResponse.json(
          { error: "El monitor no pertenece al club" },
          { status: 400 }
        );
    }
    if (tags !== undefined) {
      updateValues.tags =
        tags && tags.length > 0
          ? Array.from(new Set(tags.map((t) => t.trim()).filter(Boolean)))
          : null;
    }

    // Igual que al crear: si el plan se está reemplazando, la duración real
    // se recalcula a partir de su contenido en vez de fiarse de un número
    // que puede haber quedado desactualizado. Un valor enviado explícito
    // solo se respeta cuando no hay contenido del que calcularla.
    if (durationManual && sessionFields.durationMinutes !== undefined) {
      // Duración fijada a mano por el monitor: se respeta tal cual.
      updateValues.durationMinutes = sessionFields.durationMinutes;
    } else if (replacesPlan) {
      const exerciseDurationById = new Map(
        Array.from(snapshots.values()).map((row) => [
          row.id,
          row.durationMinutes,
        ])
      );
      const computedDuration = sumBlocksDuration(
        normalizedBlocks,
        exerciseDurationById
      );
      if (computedDuration > 0) {
        updateValues.durationMinutes = computedDuration;
      } else if (sessionFields.durationMinutes !== undefined) {
        updateValues.durationMinutes = sessionFields.durationMinutes;
      }
    } else if (sessionFields.durationMinutes !== undefined) {
      updateValues.durationMinutes = sessionFields.durationMinutes;
    }

    const orphanAudioPaths: string[] = [];
    // Fuera de la transacción: consulta con otra conexión (ver execution/route).
    const canEdit = await editableSessionCondition(user.id);
    const updatedSession = await db.transaction(async (tx) => {
      const [session] = await tx
        .update(sessions)
        .set(updateValues)
        .where(and(eq(sessions.id, id), canEdit))
        .returning();

      if (replacesPlan) {
        // Conservar lo registrado al dar la clase (valoración, notas,
        // tiempos) de los ejercicios que siguen en la sesión.
        const previousExecution = await tx
          .select({
            exerciseId: sessionExercises.exerciseId,
            coachRating: sessionExercises.coachRating,
            actualDurationSeconds: sessionExercises.actualDurationSeconds,
            completedAt: sessionExercises.completedAt,
            executionNotes: sessionExercises.executionNotes,
            wasSkipped: sessionExercises.wasSkipped,
          })
          .from(sessionExercises)
          .where(eq(sessionExercises.sessionId, id));
        const executionByExercise = new Map<
          string,
          (typeof previousExecution)[number][]
        >();
        for (const row of previousExecution) {
          const list = executionByExercise.get(row.exerciseId) ?? [];
          list.push(row);
          executionByExercise.set(row.exerciseId, list);
        }

        await tx
          .delete(sessionExercises)
          .where(eq(sessionExercises.sessionId, id));

        if (compatibilityExercises.length > 0) {
          await tx.insert(sessionExercises).values(
            compatibilityExercises.map((item, idx) => {
              const previous = executionByExercise
                .get(item.exerciseId)
                ?.shift();
              return {
                sessionId: id,
                exerciseId: item.exerciseId,
                orderIndex: idx,
                durationMinutes: item.durationMinutes ?? null,
                notes: item.notes ?? null,
                phase: normalizePhase(item.phase),
                intensity: item.intensity ?? null,
                coachRating: previous?.coachRating ?? null,
                actualDurationSeconds: previous?.actualDurationSeconds ?? null,
                completedAt: previous?.completedAt ?? null,
                executionNotes: previous?.executionNotes ?? null,
                wasSkipped: previous?.wasSkipped ?? false,
              };
            })
          );
        }

        // Lo escrito en la sesión se queda tal cual: la descripción propia de
        // cada ejercicio se conserva en vez de volver a la de la biblioteca.
        const previousDescriptions = new Map<string, string>();
        const previousItems = await tx
          .select({
            exerciseId: sessionBlockItems.exerciseId,
            exerciseDescription: sessionBlockItems.exerciseDescription,
            blockOrder: sessionBlocks.orderIndex,
            itemOrder: sessionBlockItems.orderIndex,
            title: sessionBlockItems.title,
            freeText: sessionBlockItems.freeText,
            coachComment: sessionBlockItems.coachComment,
            coachAudioPath: sessionBlockItems.coachAudioPath,
            coachAudioSeconds: sessionBlockItems.coachAudioSeconds,
          })
          .from(sessionBlockItems)
          .innerJoin(
            sessionBlocks,
            eq(sessionBlocks.id, sessionBlockItems.blockId)
          )
          .where(eq(sessionBlocks.sessionId, id))
          .orderBy(
            asc(sessionBlocks.orderIndex),
            asc(sessionBlockItems.orderIndex)
          );

        // Los comentarios y notas de voz del monitor sobre cada ejercicio
        // también se conservan al editar el plan. Los items se recrean, así que se
        // emparejan por bloque + ejercicio/texto (y por orden si se repiten).
        const commentKey = (
          blockOrder: number,
          item: {
            exerciseId?: string | null;
            title?: string | null;
            freeText?: string | null;
          },
          seen: Map<string, number>
        ) => {
          const base = [
            blockOrder,
            item.exerciseId ?? "",
            item.title?.trim() ?? "",
            item.freeText?.trim() ?? "",
          ].join("|");
          const n = seen.get(base) ?? 0;
          seen.set(base, n + 1);
          return `${base}|${n}`;
        };
        const previousComments = new Map<
          string,
          {
            comment: string | null;
            audioPath: string | null;
            audioSeconds: number | null;
          }
        >();
        const seenPrevious = new Map<string, number>();
        for (const row of previousItems) {
          const key = commentKey(row.blockOrder, row, seenPrevious);
          if (row.coachComment?.trim() || row.coachAudioPath)
            previousComments.set(key, {
              comment: row.coachComment?.trim() ? row.coachComment : null,
              audioPath: row.coachAudioPath,
              audioSeconds: row.coachAudioSeconds,
            });
        }
        const keptAudioPaths = new Set<string>();
        const seenNew = new Map<string, number>();
        for (const row of previousItems) {
          if (
            row.exerciseId &&
            row.exerciseDescription?.trim() &&
            !previousDescriptions.has(row.exerciseId)
          )
            previousDescriptions.set(row.exerciseId, row.exerciseDescription);
        }

        await tx.delete(sessionBlocks).where(eq(sessionBlocks.sessionId, id));

        function buildStations(
          stations: SessionBlockInputItem["stations"]
        ): StationItemJson[] {
          return (stations ?? []).map((s) => ({
            kind: s.kind,
            exerciseId: s.exerciseId ?? null,
            exerciseName: s.exerciseId
              ? (snapshots.get(s.exerciseId)?.name ?? null)
              : null,
            freeText: s.freeText ?? null,
            durationMinutes: s.durationMinutes ?? null,
          }));
        }

        for (const block of normalizedBlocks) {
          const [sessionBlock] = await tx
            .insert(sessionBlocks)
            .values({
              sessionId: id,
              orderIndex: block.orderIndex,
              title: block.title ?? BLOCK_TITLE_BY_PHASE[block.orderIndex],
              notes: block.notes ?? null,
              rotates: block.rotates === true,
            })
            .returning({ id: sessionBlocks.id });

          if (block.items.length > 0) {
            await tx.insert(sessionBlockItems).values(
              block.items.map((item, idx) => {
                const snapshot = item.exerciseId
                  ? snapshots.get(item.exerciseId)
                  : undefined;
                const kept = previousComments.get(
                  commentKey(block.orderIndex, item, seenNew)
                );
                if (kept?.audioPath) keptAudioPaths.add(kept.audioPath);
                return {
                  blockId: sessionBlock.id,
                  exerciseId: item.exerciseId ?? null,
                  exerciseName: snapshot?.name ?? null,
                  exerciseDescription:
                    (item.exerciseId
                      ? previousDescriptions.get(item.exerciseId)
                      : undefined) ??
                    snapshot?.description ??
                    null,
                  freeText: item.freeText?.trim() || null,
                  title: item.title?.trim() || null,
                  orderIndex: idx,
                  durationMinutes:
                    item.durationMinutes ?? snapshot?.durationMinutes ?? null,
                  notes: item.notes ?? null,
                  coachComment: kept?.comment ?? null,
                  coachAudioPath: kept?.audioPath ?? null,
                  coachAudioSeconds: kept?.audioSeconds ?? null,
                  kind: item.kind ?? null,
                  stations:
                    item.kind === "stations"
                      ? buildStations(item.stations)
                      : null,
                  aspectoJuego: item.exerciseId ? null : (item.aspecto ?? null),
                  court: item.court ?? 1,
                  ledBy: courts === 2 ? (item.ledBy ?? null) : null,
                  turnMinutes: courts === 2 ? (item.turnMinutes ?? null) : null,
                  turnSize:
                    courts === 2 && item.turnMinutes ? (item.turnSize ?? 1) : null,
                };
              })
            );
          }
        }

        // Notas de voz de ejercicios que ya no están en el plan: su archivo
        // se borra al terminar (el item se ha recreado sin ellas).
        for (const row of previousItems) {
          if (row.coachAudioPath && !keptAudioPaths.has(row.coachAudioPath))
            orphanAudioPaths.push(row.coachAudioPath);
        }
      }

      if (studentIds !== undefined) {
        // Solo se quitan los alumnos que ya no están y se añaden los nuevos:
        // así no se pierde la asistencia, la valoración ni los comentarios
        // de quien sigue en la sesión (antes se borraba todo y se recreaba).
        const unique = Array.from(new Set(studentIds));
        const current = await tx
          .select({ studentId: sessionStudents.studentId })
          .from(sessionStudents)
          .where(eq(sessionStudents.sessionId, id));
        const currentIds = new Set(current.map((r) => r.studentId));
        const keep = new Set(unique);
        const toRemove = [...currentIds].filter((sid) => !keep.has(sid));
        const toAdd = unique.filter((sid) => !currentIds.has(sid));
        if (toRemove.length > 0) {
          await tx
            .delete(sessionStudents)
            .where(
              and(
                eq(sessionStudents.sessionId, id),
                inArray(sessionStudents.studentId, toRemove)
              )
            );
        }
        if (toAdd.length > 0) {
          await tx
            .insert(sessionStudents)
            .values(toAdd.map((studentId) => ({ sessionId: id, studentId })));
        }
      }

      // "No vienen" previstos al diseñar la clase con Ten Planner: solo se
      // marcan los que aún no tenían asistencia anotada. Solo cuentan como
      // falta si la sesión llega a completarse (lib/sessions/attendance.ts).
      if (session && absentStudentIds && absentStudentIds.length > 0) {
        await tx
          .update(sessionStudents)
          .set({ attended: false })
          .where(
            and(
              eq(sessionStudents.sessionId, id),
              inArray(sessionStudents.studentId, absentStudentIds),
              isNull(sessionStudents.attended)
            )
          );
      }

      return session;
    });

    if (orphanAudioPaths.length > 0) {
      after(() => removeSessionAudio(orphanAudioPaths));
    }

    if (updatedSession) {
      after(() =>
        embedSession(updatedSession.id, user.id).catch(console.error)
      );
    }

    return NextResponse.json({ data: updatedSession });
  } catch {
    return internalServerError();
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const params = await context.params;
  const parsedParams = sessionIdParamsSchema.safeParse(params);
  if (!parsedParams.success) {
    return zodValidationErrorResponse(parsedParams.error);
  }

  const { id } = parsedParams.data;

  try {
    const [existing] = await db
      .select({
        userId: sessions.userId,
        coachId: sessions.coachId,
        clubId: sessions.clubId,
        coachAudioPath: sessions.coachAudioPath,
      })
      .from(sessions)
      .where(eq(sessions.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Session not found" }, { status: 404 });
    }

    if (!(await canEditSession(user.id, existing))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Los archivos de audio no se borran solos con la sesión.
    const audioRows = await db
      .select({ path: sessionBlockItems.coachAudioPath })
      .from(sessionBlockItems)
      .innerJoin(sessionBlocks, eq(sessionBlocks.id, sessionBlockItems.blockId))
      .where(eq(sessionBlocks.sessionId, id));
    const audioPaths = [
      existing.coachAudioPath,
      ...audioRows.map((row) => row.path),
    ];

    await db.delete(sessions).where(eq(sessions.id, id));
    await removeSessionAudio(audioPaths);

    return NextResponse.json({ ok: true });
  } catch {
    return internalServerError();
  }
}
