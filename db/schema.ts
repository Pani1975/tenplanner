import {
  pgTable,
  uuid,
  varchar,
  text,
  integer,
  smallint,
  timestamp,
  pgEnum,
  json,
  boolean,
  date,
  index,
  numeric,
  doublePrecision,
  vector,
  uniqueIndex,
  jsonb,
  primaryKey,
  check,
  unique,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import type { StationItemJson } from "@/lib/block-items";
import type { GroupScheduleEntry } from "@/lib/groups/schedule";
import type { Availability, ExperienceEntry } from "@/lib/coach-profile";
import type { MatchScore } from "@/lib/tournaments/score";
import type { PointsTable } from "@/lib/tournaments/circuit";
import type { TournamentHours } from "@/lib/tournaments/hours";

// Enums
export const exerciseCategoryEnum = pgEnum("exercise_category", [
  "technique",
  "tactics",
  "fitness",
  "warm-up",
]);

export const sessionStatusEnum = pgEnum("session_status", [
  "scheduled",
  "completed",
  "cancelled",
]);

export const difficultyEnum = pgEnum("difficulty", [
  "beginner",
  "intermediate",
  "advanced",
]);

export const trainingPhaseEnum = pgEnum("training_phase", [
  "activation",
  "main",
  "cooldown",
]);

export const ejercicioFormatoEnum = pgEnum("ejercicio_formato", [
  "individual",
  "parejas",
  "grupal",
  "multigrupo",
]);

export const tipoActividadEnum = pgEnum("tipo_actividad", [
  "tecnico_tactico",
  "fisico",
  "cognitivo",
  "competitivo",
  "ludico",
]);

export const tipoPelotaEnum = pgEnum("tipo_pelota", [
  "normal",
  "lenta",
  "rapida",
  "sin_pelota",
  "gomaespuma",
  "roja",
  "naranja",
  "verde",
  "amarilla",
]);

export const aiEmbeddingSourceEnum = pgEnum("ai_embedding_source", [
  "exercise",
  "session",
]);

export const devTaskAssigneeEnum = pgEnum("dev_task_assignee", [
  "dario",
  "david",
  "ambos",
]);

export const devTaskStatusEnum = pgEnum("dev_task_status", [
  "pendiente",
  "resuelto",
]);

export const clubMemberRoleEnum = pgEnum("club_member_role", [
  "owner",
  "coach",
]);

export const clubMemberStatusEnum = pgEnum("club_member_status", [
  "active",
  "removed",
]);

export const clubInviteStatusEnum = pgEnum("club_invite_status", [
  "pending",
  "accepted",
  "revoked",
  "expired",
]);

// Multi-sport (PMV 261007) — tenis (ya implementado), pádel, pickleball y
// tenis playa comparten el mismo modelo de datos. El deporte es un contexto:
// se etiqueta en groups/classes/exercises/sessions/session_templates, y la
// vinculación monitor↔club es por (club, usuario, deporte).
export const sportEnum = pgEnum("sport", [
  "tenis",
  "padel",
  "pickleball",
  "tenis_playa",
]);

// Escalera de niveles (migración 0094). Catálogo: solo cambia con
// migraciones. `position` ordena dentro de (sport, track); track "base" o
// "adultos". Ver lib/skill-levels.ts.
export const skillLevels = pgTable(
  "skill_levels",
  {
    code: varchar("code", { length: 32 }).primaryKey(),
    sport: sportEnum("sport").default("tenis").notNull(),
    track: varchar("track", { length: 16 }).default("base").notNull(),
    position: smallint("position").notNull(),
    labelEs: varchar("label_es", { length: 64 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    unique("skill_levels_sport_track_position_uniq").on(
      t.sport,
      t.track,
      t.position
    ),
  ]
);

// Users — id references auth.users(id) managed by Supabase Auth
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey(),
    name: varchar("name", { length: 255 }).notNull(),
    email: varchar("email", { length: 255 }).notNull().unique(),
    image: text("image"),
    // Enlace público para reservar sus pistas (/reservar/<token>). null =
    // aún no lo ha generado.
    bookingToken: varchar("booking_token", { length: 40 }).unique(),
    city: varchar("city", { length: 255 }),
    role: varchar("role", { length: 20 }), // "player" | "coach" | "both"
    playerLevel: varchar("player_level", { length: 30 }), // "beginner" | "amateur" | "intermediate" | "advanced" | "competitive"
    yearsExperience: integer("years_experience"),
    surfacePreference: varchar("surface_preference", { length: 30 }), // "crystal" | "turf" | "cement" | "any"
    goals: text("goals"),
    isAdmin: boolean("is_admin").default(false).notNull(),
    // Modo de trabajo activo: null = particular/individual; si tiene valor,
    // todo lo que el usuario cree (sesiones, alumnos, clases, grupos,
    // eventos) se etiqueta automáticamente con este club y es visible para
    // el resto de miembros activos del club. Se elige y cambia desde el
    // perfil, no por elemento.
    activeClubId: uuid("active_club_id").references(
      (): AnyPgColumn => clubs.id,
      { onDelete: "set null" }
    ),
    // Cuenta de la plataforma (p. ej. admin@tenplanner.es): trabaja siempre
    // en "Modo Ten Planner": lo que crea o edita es de la plataforma
    // (Biblioteca pública, catálogo base de objetivos) y ve los Informes. No
    // tiene sesiones, alumnos ni club. Ver lib/work-mode.ts.
    isPlatformAccount: boolean("is_platform_account").default(false).notNull(),
    // "Modo administrador" (solo administradores, elegible en el selector de
    // modo): como la cuenta de la plataforma, lo que crea o edita es público.
    // Excluye el modo club (activeClubId queda a null).
    adminMode: boolean("admin_mode").default(false).notNull(),
    // "Modo gestión" (solo la cuenta del club, su dueño): informes y
    // estadísticas de monitores y alumnos del club, y gestión de monitores.
    // Solo consulta; activeClubId sigue apuntando a su club.
    managementMode: boolean("management_mode").default(false).notNull(),
    // DEPRECADO: no usar. Columna de la migración 0066_user_ten_planner_mode,
    // que sigue en producción. El "Modo Ten Planner" se deduce hoy de
    // isPlatformAccount y adminMode (ver app/(app)/layout.tsx).
    tenPlannerMode: boolean("ten_planner_mode").default(false).notNull(),
    // Deporte activo: el contexto que filtra todo lo que el usuario ve y
    // crea (sesiones, biblioteca, grupos...). Se elige y cambia desde el
    // selector de deporte, no por elemento. Independiente de activeClubId:
    // un usuario puede estar en modo club para un deporte y particular
    // para otro.
    activeSport: sportEnum("active_sport").default("tenis").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("users_active_club_id_idx").on(t.activeClubId)]
);

// Exercises
export const exercises = pgTable(
  "exercises",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 255 }).notNull(),
    description: text("description"),
    category: exerciseCategoryEnum("category").notNull(),
    difficulty: difficultyEnum("difficulty").notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    objectives: text("objectives"),
    // Organización que muestra la animación de clase para este ejercicio
    // (una AnimationScene de lib/classes/animation.ts). Null = se deduce
    // del texto.
    animationScene: varchar("animation_scene", { length: 24 }),
    // Existe en producción y ningún código la usa todavía (la animación sale
    // de animationScene y del texto). Se declara para que schema.ts coincida
    // con la base; no borrar.
    animation: json("animation"),
    steps: json("steps").$type<Array<{ title: string; description: string }>>(),
    materials: json("materials").$type<string[]>(),
    imageUrl: text("image_url"),
    location: varchar("location", { length: 50 }),
    videoUrl: text("video_url"),
    tips: text("tips"),
    phase: trainingPhaseEnum("phase"),
    // Un ejercicio puede servir en varias fases (p. ej. calentamiento y vuelta
    // a la calma). `phase` guarda la primera para compatibilidad.
    fases: jsonb("fases").$type<string[]>(),
    intensity: integer("intensity"), // 1-5, app-validated
    formato: ejercicioFormatoEnum("formato"),
    numJugadores: integer("num_jugadores"),
    tipoPelota: tipoPelotaEnum("tipo_pelota"),
    tipoActividad: tipoActividadEnum("tipo_actividad"),
    golpes: json("golpes").$type<string[]>(),
    efecto: json("efecto").$type<string[]>(),
    variantes: text("variantes"),
    observaciones: text("observaciones"),
    imageUrls: json("image_urls").$type<string[]>(),
    // New taxonomy (PMV 260506) — additive, replaces difficulty/intensity in UI
    nivel: varchar("nivel", { length: 32 }), // descubrimiento|desarrollo|consolidacion|especializacion|precompeticion|competicion|adultos_iniciacion|adultos_medio_alto
    aspectoJuego: varchar("aspecto_juego", { length: 16 }), // tecnica|tactica|mental|fisico
    parametro: varchar("parametro", { length: 16 }), // altura|profundidad|velocidad|direccion
    tipologia: varchar("tipologia", { length: 16 }), // juego|reto|otros_deportes
    duracionRango: varchar("duracion_rango", { length: 16 }), // 1-5|5-10|10-15|15-20|+20
    niveles: jsonb("niveles").$type<string[]>(),
    aspectosJuego: jsonb("aspectos_juego").$type<string[]>(),
    parametros: jsonb("parametros").$type<string[]>(),
    tiposActividad: jsonb("tipos_actividad").$type<string[]>(),
    caracter: jsonb("caracter").$type<string[]>(),
    situacionJuego: jsonb("situacion_juego").$type<string[]>(),
    tipoCompeticion: jsonb("tipo_competicion").$type<string[]>(), // individual|dobles
    // Autoría del ejercicio/clase: "ten_planner" | "libre" | el id de un
    // monitor/academia dado de alta (p. ej. "academia_christian_larsen").
    // Texto libre (no enum) para poder añadir nuevas autorías sin migración.
    autoria: varchar("autoria", { length: 64 }).default("libre"),
    isAiGenerated: boolean("is_ai_generated").default(false).notNull(),
    isGlobal: boolean("is_global").default(false).notNull(),
    // Solo para ejercicios globales: si es false, no aparece en la biblioteca,
    // el buscador, Dr. Planner ni las propuestas de sesión (salvo para el
    // administrador). Las clases que ya lo usan siguen funcionando.
    // Migración 0099_exercise_published.
    isPublished: boolean("is_published").default(true).notNull(),
    // null = ejercicio del espacio particular de su autor. Se asigna cuando
    // el monitor lo crea trabajando como un club (modo de trabajo): queda
    // compartido con todos los miembros activos de ese club ("Mis
    // ejercicios" del espacio del club). Mismo criterio que classes.clubId.
    clubId: uuid("club_id").references(() => clubs.id, {
      onDelete: "set null",
    }),
    // Deporte al que pertenece el ejercicio. Default "tenis" para que todo
    // el contenido existente quede migrado sin tocar datos.
    sport: sportEnum("sport").default("tenis").notNull(),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("exercises_created_by_idx").on(t.createdBy),
    index("exercises_created_by_name_idx").on(t.createdBy, t.name),
    index("exercises_is_global_idx").on(t.isGlobal),
    index("exercises_global_published_idx").on(t.isGlobal, t.isPublished),
    index("exercises_category_created_at_idx").on(t.category, t.createdAt),
    index("exercises_name_idx").on(t.name),
    index("exercises_autoria_idx").on(t.autoria),
    index("exercises_sport_idx").on(t.sport),
    index("exercises_club_id_idx").on(t.clubId),
    // Índices creados por migraciones SQL (0010, 0015, 0017, 0027) que ya
    // existen en producción; se declaran aquí para que schema.ts los refleje.
    index("exercises_name_trgm_idx").using("gin", t.name.op("gin_trgm_ops")),
    index("exercises_formato_idx").on(t.formato),
    index("exercises_tipo_actividad_idx").on(t.tipoActividad),
    index("exercises_tipo_pelota_idx").on(t.tipoPelota),
    index("exercises_num_jugadores_idx").on(t.numJugadores),
    index("exercises_niveles_gin_idx").using("gin", t.niveles),
    index("exercises_aspectos_juego_gin_idx").using("gin", t.aspectosJuego),
    index("exercises_parametros_gin_idx").using("gin", t.parametros),
    index("exercises_tipos_actividad_gin_idx").using("gin", t.tiposActividad),
    index("exercises_fases_gin_idx").using("gin", t.fases),
    index("exercises_tipo_competicion_gin_idx").using("gin", t.tipoCompeticion),
  ]
);

// Places (coach-managed locations: Pista 1, Pista 2, Gimnasio…)
export const places = pgTable(
  "places",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    coachId: uuid("coach_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    description: text("description"),
    // Reserva pública: si la pista se puede reservar desde el enlace público
    // y su horario (minutos desde medianoche, hora local).
    bookingEnabled: boolean("booking_enabled").notNull().default(false),
    bookingOpenMinute: integer("booking_open_minute").notNull().default(480),
    bookingCloseMinute: integer("booking_close_minute").notNull().default(1320),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("places_coach_id_idx").on(t.coachId),
    uniqueIndex("places_coach_name_uniq").on(t.coachId, t.name),
  ]
);

// Reservas públicas de pistas (desde /reservar/<token>, sin cuenta).
export const courtBookings = pgTable(
  "court_bookings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    placeId: uuid("place_id")
      .references(() => places.id, { onDelete: "cascade" })
      .notNull(),
    // Dueño de la pista (el monitor o la cuenta del club).
    ownerId: uuid("owner_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    startAt: timestamp("start_at", { withTimezone: true }).notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    // Cliente: nombre y apellidos. Reserva del club: para qué es.
    fullName: varchar("full_name", { length: 120 }).notNull(),
    // "public" = desde el enlace público; "club" = la hace el propio club.
    kind: varchar("kind", { length: 16 }).notNull().default("public"),
    // Reserva del club: quién la hizo (administrador o monitor del club).
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("court_bookings_place_start_idx").on(t.placeId, t.startAt),
    index("court_bookings_owner_start_idx").on(t.ownerId, t.startAt),
  ]
);

// Sessions
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    title: varchar("title", { length: 255 }).notNull(),
    description: text("description"),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    // Monitor que imparte la sesión (puede no ser quien la creó: el gestor
    // del club la crea y se la asigna). null = la imparte el creador.
    // Ver lib/sessions/permissions.ts.
    coachId: uuid("coach_id").references(() => users.id, {
      onDelete: "set null",
    }),
    objective: text("objective"),
    material: text("material"),
    observations: text("observations"),
    sourceClassId: uuid("source_class_id").references(() => classes.id, {
      onDelete: "set null",
    }),
    intensity: integer("intensity"), // 1-5, app-validated
    tags: json("tags").$type<string[]>(),
    location: varchar("location", { length: 50 }),
    placeId: uuid("place_id").references(() => places.id, {
      onDelete: "set null",
    }),
    // Grupo al que se imparte la sesión (se elige en el asistente). null =
    // sin grupo (alumnos sueltos o clase particular).
    groupId: uuid("group_id").references(() => groups.id, {
      onDelete: "set null",
    }),
    // null = particular (personal work). Set when the coach creates this
    // on behalf of a club they're linked to — the club only sees items
    // tagged with its own id, never the coach's other work.
    clubId: uuid("club_id").references(() => clubs.id, {
      onDelete: "set null",
    }),
    // Deporte de la sesión. Si viene de una clase/grupo, hereda el suyo al
    // crearse; default "tenis" para que lo existente migre sin tocar datos.
    sport: sportEnum("sport").default("tenis").notNull(),
    // Pistas que usa la sesión (1 o 2). Con 2, cada item del plan indica su
    // pista (session_block_items.court). Default 1 = como siempre.
    courts: smallint("courts").default(1).notNull(),
    // Lugar de la segunda pista (Mis lugares). Con courts = 2 la sesión
    // ocupa placeId y secondPlaceId (reservas y coincidencias).
    secondPlaceId: uuid("second_place_id").references(() => places.id, {
      onDelete: "set null",
    }),
    status: sessionStatusEnum("status").notNull().default("scheduled"),
    statusNote: text("status_note"), // notas de completada / motivo de cancelada
    // Comentario libre del monitor sobre la sesión en general; se puede
    // escribir antes o después de marcarla como completada.
    coachComment: text("coach_comment"),
    // Valoración global de la clase (1-5), obligatoria al terminar la sesión en marcha.
    coachRating: integer("coach_rating"),
    // DEPRECADO: no usar. Viene de la migración 0084 de s-pl; existe en
    // producción, nunca se ha rellenado. La valoración de la sesión es
    // coachRating. Ver docs/f1-plan.md ("Tres campos de valoración").
    sessionRating: integer("session_rating"),
    // Cierre: ¿se dio tal y como estaba planificada? (null = sin responder)
    // y motivo del cambio (clave de lib/sessions/plan-change.ts, opcional).
    planFollowed: boolean("plan_followed"),
    planChangeReason: varchar("plan_change_reason", { length: 40 }),
    // Nota de voz del monitor sobre la sesión en general: ruta del archivo
    // en el bucket privado "session-audio" y duración en segundos.
    coachAudioPath: text("coach_audio_path"),
    coachAudioSeconds: integer("coach_audio_seconds"),
    // Motor "Monta la clase" (migración 0095): versión del motor ("auto_v1")
    // o null, la entrada (GenerateInput) y la traza para explicar y depurar.
    generatedBy: varchar("generated_by", { length: 16 }),
    generationInput: jsonb("generation_input"),
    generationTrace: jsonb("generation_trace"),
    // Vía de creación (ver SessionCreatedVia en lib/sessions/created-via.ts).
    // null = anterior a la medición.
    createdVia: varchar("created_via", { length: 16 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("sessions_user_id_idx").on(t.userId),
    index("sessions_scheduled_at_idx").on(t.scheduledAt),
    index("sessions_user_scheduled_at_idx").on(t.userId, t.scheduledAt),
    index("sessions_place_id_idx").on(t.placeId),
    index("sessions_second_place_id_idx").on(t.secondPlaceId),
    index("sessions_club_id_idx").on(t.clubId),
    index("sessions_sport_idx").on(t.sport),
    index("sessions_group_id_idx").on(t.groupId),
    index("sessions_coach_id_idx").on(t.coachId),
    // Ya existen en producción (migraciones 0015 y 0026).
    index("sessions_source_class_id_idx").on(t.sourceClassId),
    index("sessions_title_trgm_idx").using("gin", t.title.op("gin_trgm_ops")),
  ]
);

// Session Exercises (M:N pivot table)
export const sessionExercises = pgTable(
  "session_exercises",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sessionId: uuid("session_id")
      .references(() => sessions.id, { onDelete: "cascade" })
      .notNull(),
    exerciseId: uuid("exercise_id")
      .references(() => exercises.id, { onDelete: "cascade" })
      .notNull(),
    orderIndex: integer("order_index").notNull(),
    durationMinutes: integer("duration_minutes"),
    notes: text("notes"),
    phase: trainingPhaseEnum("phase"),
    intensity: integer("intensity"),
    coachRating: integer("coach_rating"), // 1-5 rating by coach after session
    actualDurationSeconds: integer("actual_duration_seconds"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    executionNotes: text("execution_notes"),
    wasSkipped: boolean("was_skipped").default(false).notNull(),
  },
  (t) => [
    index("session_exercises_session_id_idx").on(t.sessionId),
    index("session_exercises_session_order_idx").on(t.sessionId, t.orderIndex),
    index("session_exercises_exercise_id_idx").on(t.exerciseId),
  ]
);

// Session blocks are the stable PMV snapshot used when a class is scheduled.
export const sessionBlocks = pgTable(
  "session_blocks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sessionId: uuid("session_id")
      .references(() => sessions.id, { onDelete: "cascade" })
      .notNull(),
    orderIndex: integer("order_index").notNull(),
    title: varchar("title", { length: 120 }),
    notes: text("notes"),
    // Dos pistas con rotación: los dos grupos hacen el programa de las dos
    // pistas y rotan a mitad; los minutos son por grupo (ver 0103).
    rotates: boolean("rotates").default(false).notNull(),
  },
  (t) => [
    uniqueIndex("session_blocks_session_order_uniq").on(
      t.sessionId,
      t.orderIndex
    ),
    index("session_blocks_session_id_idx").on(t.sessionId),
  ]
);

export const sessionBlockItems = pgTable(
  "session_block_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    blockId: uuid("block_id")
      .references(() => sessionBlocks.id, { onDelete: "cascade" })
      .notNull(),
    exerciseId: uuid("exercise_id").references(() => exercises.id, {
      onDelete: "set null",
    }),
    exerciseName: varchar("exercise_name", { length: 255 }),
    exerciseDescription: text("exercise_description"),
    freeText: text("free_text"),
    // Título corto para items de texto libre (kind="text"), mostrado en
    // negrita igual que el nombre de un ejercicio de biblioteca. Opcional:
    // una anotación o actividad libre puede no llevar título.
    title: varchar("title", { length: 120 }),
    orderIndex: integer("order_index").notNull(),
    durationMinutes: integer("duration_minutes"),
    notes: text("notes"),
    // "exercise"|"text"|"warmup"|"stations"; null = legacy (infer from
    // exerciseId/freeText).
    kind: varchar("kind", { length: 16 }),
    // Sub-items for kind="stations" (2-10 estaciones); see lib/block-items.ts.
    stations: jsonb("stations").$type<StationItemJson[]>(),
    // Aspecto del juego (tecnica|tactica|fisico|mental) para items de texto
    // libre sin ejercicio de biblioteca asociado: permite que las
    // estadísticas de la sesión cuenten su tiempo aunque no se haya creado
    // una ficha completa. Null para ejercicios de biblioteca (su aspecto
    // sale de exercises.aspecto_juego) y para items sin clasificar.
    aspectoJuego: varchar("aspecto_juego", { length: 16 }),
    // Comentario del monitor sobre este ejercicio/actividad de la sesión
    // (antes o después de darla). Se conserva al editar el plan.
    coachComment: text("coach_comment"),
    // Nota de voz sobre este ejercicio/actividad (bucket "session-audio").
    coachAudioPath: text("coach_audio_path"),
    coachAudioSeconds: integer("coach_audio_seconds"),
    // Pista en la que se hace el item (1 o 2). Solo importa si la sesión
    // tiene sessions.courts = 2; los items antiguos quedan en la pista 1.
    court: smallint("court").default(1).notNull(),
    // Quién dirige el item: "coach" (con monitor) | "auto" (autónomo).
    // null = sin indicar.
    ledBy: varchar("led_by", { length: 8 }),
    // Por turnos: cada alumno turn_minutes minutos, de turn_size en turn_size
    // (null = todos a la vez). Ver 0104.
    turnMinutes: smallint("turn_minutes"),
    turnSize: smallint("turn_size"),
  },
  (t) => [
    index("session_block_items_block_id_idx").on(t.blockId),
    index("session_block_items_block_order_idx").on(t.blockId, t.orderIndex),
    index("session_block_items_exercise_id_idx").on(t.exerciseId),
  ]
);

// Students (managed by coaches)
export const students = pgTable(
  "students",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    coachId: uuid("coach_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    // Nombre completo (nombre + apellidos), el que se muestra en listas,
    // informes y PDF. La API lo recalcula a partir de first_name/last_name.
    name: varchar("name", { length: 255 }).notNull(),
    firstName: varchar("first_name", { length: 255 }),
    lastName: varchar("last_name", { length: 255 }),
    email: varchar("email", { length: 255 }),
    gender: varchar("gender", { length: 20 }), // "male" | "female" | "other"
    birthDate: date("birth_date"),
    heightCm: integer("height_cm"),
    weightKg: integer("weight_kg"),
    dominantHand: varchar("dominant_hand", { length: 10 }), // "left" | "right"
    // Código de skill_levels (FK desde la migración 0094). null = sin nivel.
    playerLevel: varchar("player_level", { length: 30 }).references(
      () => skillLevels.code,
      { onDelete: "set null", onUpdate: "cascade" }
    ),
    yearsExperience: integer("years_experience"),
    yearStartedTennis: integer("year_started_tennis"),
    yearStartedRacketSports: integer("year_started_racket_sports"),
    phone: varchar("phone", { length: 32 }),
    preferredSchedule: text("preferred_schedule"),
    // Localidad de procedencia (texto libre) y sus coordenadas aproximadas
    // (centro de la localidad, no una dirección). Se usan solo para el mapa
    // de procedencia de las estadísticas del club.
    locality: varchar("locality", { length: 120 }),
    localityLat: doublePrecision("locality_lat"),
    localityLng: doublePrecision("locality_lng"),
    // Fecha de alta en la escuela: editable; por defecto, la de creación.
    joinedAt: date("joined_at")
      .default(sql`CURRENT_DATE`)
      .notNull(),
    // Alta: cómo nos conoció (clave de lib/students/membership.ts + detalle).
    howFound: varchar("how_found", { length: 40 }),
    howFoundDetail: varchar("how_found_detail", { length: 255 }),
    // Baja: fecha y motivo (clave + detalle). left_at a null = alumno activo.
    leftAt: date("left_at"),
    leftReason: varchar("left_reason", { length: 40 }),
    leftReasonDetail: varchar("left_reason_detail", { length: 500 }),
    notes: text("notes"),
    imageUrl: text("image_url"),
    profileToken: varchar("profile_token", { length: 128 }).unique(),
    profileTokenExpiresAt: timestamp("profile_token_expires_at", {
      withTimezone: true,
    }),
    consentGivenAt: timestamp("consent_given_at", { withTimezone: true }),
    consentVersion: varchar("consent_version", { length: 20 }),
    // Autorización de imagen (migración 0107): true / false / null = sin datos,
    // fecha y referencia del documento firmado, y quién la anotó.
    imageConsent: boolean("image_consent"),
    imageConsentOn: date("image_consent_on"),
    imageConsentRef: varchar("image_consent_ref", { length: 200 }),
    imageConsentBy: uuid("image_consent_by").references(() => users.id, {
      onDelete: "set null",
    }),
    // null = particular student. Set when the coach adds this student on
    // behalf of a club they're linked to.
    clubId: uuid("club_id").references(() => clubs.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("students_coach_id_idx").on(t.coachId),
    index("students_coach_name_idx").on(t.coachId, t.name),
    index("students_club_id_idx").on(t.clubId),
    // Ya existe en producción (migración 0015).
    index("students_name_trgm_idx").using("gin", t.name.op("gin_trgm_ops")),
  ]
);

// Catálogo de objetivos por etapa (bola roja / naranja / verde y las cuatro
// etapas de pelota amarilla) y aspecto del
// juego. Basado en tenisXetapas (RFET): `source` indica si el objetivo recoge
// un punto de la RFET ("rfet"), es un desglose propuesto ("desglose") o lo ha
// creado un monitor ("propio").
export const tennisObjectives = pgTable(
  "tennis_objectives",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    code: text("code").notNull().unique(),
    sport: text("sport").default("tenis").notNull(),
    ball: text("ball").notNull(), // "roja" | "naranja" | "verde" | etapa amarilla (especializacion, precompeticion, competicion, rendimiento)
    stage: text("stage").notNull(),
    ageRange: text("age_range").notNull(),
    aspect: text("aspect").notNull(), // "tecnico" | "tactico" | "mental" | "fisico"
    block: text("block").notNull(),
    title: text("title").notNull(),
    criterion: text("criterion"),
    source: text("source").default("desglose").notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    // Objetivo final de su subcategoría (se muestra al final y destacado).
    isFinal: boolean("is_final").default(false).notNull(),
    // Ámbito: los tres a null = catálogo base de Ten Planner. Un objetivo propio
    // pertenece a UN solo ámbito: un club (todos sus alumnos), un monitor (sus
    // alumnos particulares, sin club) o un alumno concreto.
    clubId: uuid("club_id").references(() => clubs.id, {
      onDelete: "cascade",
    }),
    coachId: uuid("coach_id").references(() => users.id, {
      onDelete: "cascade",
    }),
    studentId: uuid("student_id").references(() => students.id, {
      onDelete: "cascade",
    }),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("tennis_objectives_ball_aspect_idx").on(
      t.ball,
      t.aspect,
      t.sortOrder
    ),
    index("tennis_objectives_club_id_idx").on(t.clubId),
    index("tennis_objectives_coach_id_idx").on(t.coachId),
    index("tennis_objectives_student_id_idx").on(t.studentId),
    check(
      "tennis_objectives_single_scope_chk",
      sql`num_nonnulls(${t.clubId}, ${t.coachId}, ${t.studentId}) <= 1`
    ),
  ]
);

// Ajustes sobre un objetivo (base o propio) para un club, un monitor o un
// alumno. Cada campo a null = "sin cambio": gana el ajuste más específico
// (alumno > club/monitor > original). Borrar la fila restaura el original.
export const objectiveOverrides = pgTable(
  "objective_overrides",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    objectiveId: uuid("objective_id")
      .references(() => tennisObjectives.id, { onDelete: "cascade" })
      .notNull(),
    clubId: uuid("club_id").references(() => clubs.id, {
      onDelete: "cascade",
    }),
    coachId: uuid("coach_id").references(() => users.id, {
      onDelete: "cascade",
    }),
    studentId: uuid("student_id").references(() => students.id, {
      onDelete: "cascade",
    }),
    hidden: boolean("hidden"),
    title: text("title"),
    criterion: text("criterion"),
    // Posición de este objetivo dentro de su grupo para este ámbito.
    sortOrder: integer("sort_order"),
    // Grupo al que se ha arrastrado el objetivo en este ámbito (bola, aspecto
    // y bloque van siempre juntos; null = el grupo original).
    ball: text("ball"),
    aspect: text("aspect"),
    block: text("block"),
    updatedBy: uuid("updated_by").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("objective_overrides_club_uniq")
      .on(t.objectiveId, t.clubId)
      .where(sql`${t.clubId} is not null`),
    uniqueIndex("objective_overrides_coach_uniq")
      .on(t.objectiveId, t.coachId)
      .where(sql`${t.coachId} is not null`),
    uniqueIndex("objective_overrides_student_uniq")
      .on(t.objectiveId, t.studentId)
      .where(sql`${t.studentId} is not null`),
    index("objective_overrides_student_idx").on(t.studentId),
    check(
      "objective_overrides_single_scope_chk",
      sql`num_nonnulls(${t.clubId}, ${t.coachId}, ${t.studentId}) = 1`
    ),
  ]
);

// Objetivos marcados como conseguidos por alumno. Cualquier alumno puede tener
// marcado cualquier objetivo, sea de su bola o de otra.
export const studentObjectives = pgTable(
  "student_objectives",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    studentId: uuid("student_id")
      .references(() => students.id, { onDelete: "cascade" })
      .notNull(),
    objectiveId: uuid("objective_id")
      .references(() => tennisObjectives.id, { onDelete: "cascade" })
      .notNull(),
    achieved: boolean("achieved").default(true).notNull(),
    achievedAt: timestamp("achieved_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    markedBy: uuid("marked_by").references(() => users.id, {
      onDelete: "set null",
    }),
    notes: text("notes"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique("student_objectives_student_id_objective_id_key").on(
      t.studentId,
      t.objectiveId
    ),
    index("student_objectives_student_idx").on(t.studentId),
  ]
);

// Fichas de vídeo del alumno (migración 0098). Solo se guarda el enlace
// (YouTube, Google Drive...), no el archivo.
export const studentVideos = pgTable(
  "student_videos",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    studentId: uuid("student_id")
      .references(() => students.id, { onDelete: "cascade" })
      .notNull(),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    location: varchar("location", { length: 200 }),
    event: varchar("event", { length: 200 }),
    recordedOn: date("recorded_on"),
    notes: text("notes"),
    videoUrl: text("video_url").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("student_videos_student_recorded_idx").on(t.studentId, t.recordedOn),
    check("student_videos_video_url_chk", sql`${t.videoUrl} ~* '^https?://'`),
  ]
);

// Session ↔ Students pivot
export const sessionStudents = pgTable(
  "session_students",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sessionId: uuid("session_id")
      .references(() => sessions.id, { onDelete: "cascade" })
      .notNull(),
    studentId: uuid("student_id")
      .references(() => students.id, { onDelete: "cascade" })
      .notNull(),
    attended: boolean("attended"),
    rating: integer("rating"),
    feedback: text("feedback"),
    feedbackAt: timestamp("feedback_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("session_students_session_student_uniq").on(
      t.sessionId,
      t.studentId
    ),
    index("session_students_session_id_idx").on(t.sessionId),
    index("session_students_student_id_idx").on(t.studentId),
  ]
);

// Groups (coach-defined groups of students)
export const groups = pgTable(
  "groups",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    coachId: uuid("coach_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    name: varchar("name", { length: 255 }).notNull(),
    description: text("description"),
    // null = particular group. Set when the coach creates this on behalf
    // of a club they're linked to.
    clubId: uuid("club_id").references(() => clubs.id, {
      onDelete: "set null",
    }),
    // Un deporte por grupo (fijo a la creación). Un alumno puede
    // pertenecer a varios grupos del mismo o de distinto deporte —
    // ver group_students, que no lleva sport.
    sport: sportEnum("sport").default("tenis").notNull(),
    // Días de la semana (y hora) en que el grupo tiene clase habitualmente;
    // ver lib/groups/schedule.ts. Null/[] = sin horario fijo configurado.
    weeklySchedule: jsonb("weekly_schedule").$type<GroupScheduleEntry[]>(),
    // Objetivos de trabajo del grupo: texto libre, uno por línea. Se pueden
    // cargar del catálogo de Objetivos o escribir a mano.
    objetivos: text("objetivos"),
    // Nivel por defecto del grupo (código de skill_levels): respaldo cuando
    // los asistentes del día no tienen nivel. null = sin definir.
    defaultLevel: varchar("default_level", { length: 32 }).references(
      () => skillLevels.code,
      { onDelete: "set null", onUpdate: "cascade" }
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("groups_coach_id_idx").on(t.coachId),
    index("groups_club_id_idx").on(t.clubId),
    index("groups_sport_idx").on(t.sport),
  ]
);

export const groupStudents = pgTable(
  "group_students",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    groupId: uuid("group_id")
      .references(() => groups.id, { onDelete: "cascade" })
      .notNull(),
    studentId: uuid("student_id")
      .references(() => students.id, { onDelete: "cascade" })
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("group_students_group_student_uniq").on(t.groupId, t.studentId),
    index("group_students_group_id_idx").on(t.groupId),
    index("group_students_student_id_idx").on(t.studentId),
  ]
);

// Session lists (listas de sesiones favoritas, p. ej. "Favoritas")
export const sessionLists = pgTable(
  "session_lists",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    emoji: varchar("emoji", { length: 10 }).default("⭐"),
    isDefault: boolean("is_default").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index("session_lists_user_id_idx").on(t.userId)]
);

export const sessionListItems = pgTable(
  "session_list_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    listId: uuid("list_id")
      .references(() => sessionLists.id, { onDelete: "cascade" })
      .notNull(),
    sessionId: uuid("session_id")
      .references(() => sessions.id, { onDelete: "cascade" })
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("session_list_items_list_session_uniq").on(
      t.listId,
      t.sessionId
    ),
    index("session_list_items_list_id_idx").on(t.listId),
    index("session_list_items_session_id_idx").on(t.sessionId),
  ]
);

// Exercise ratings (1-5 per user)
export const exerciseRatings = pgTable(
  "exercise_ratings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    exerciseId: uuid("exercise_id")
      .references(() => exercises.id, { onDelete: "cascade" })
      .notNull(),
    rating: integer("rating").notNull(), // 1-5
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("exercise_ratings_user_exercise_uniq").on(
      t.userId,
      t.exerciseId
    ),
    index("exercise_ratings_exercise_id_idx").on(t.exerciseId),
    index("exercise_ratings_user_id_idx").on(t.userId),
  ]
);

// Exercise lists (named collections of exercises)
export const exerciseLists = pgTable(
  "exercise_lists",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    emoji: varchar("emoji", { length: 10 }).default("📋"),
    isDefault: boolean("is_default").default(false).notNull(),
    // Espacio de la lista de favoritos: null = particular (solo su autor);
    // un club = "Favoritos club", compartidas y editables por todos los
    // miembros activos del club. Ver lib/exercises/lists.ts.
    clubId: uuid("club_id").references(() => clubs.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("exercise_lists_user_id_idx").on(t.userId),
    index("exercise_lists_club_id_idx").on(t.clubId),
  ]
);

// Exercise list items (exercises in a list)
export const exerciseListItems = pgTable(
  "exercise_list_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    listId: uuid("list_id")
      .references(() => exerciseLists.id, { onDelete: "cascade" })
      .notNull(),
    exerciseId: uuid("exercise_id")
      .references(() => exercises.id, { onDelete: "cascade" })
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("exercise_list_items_list_exercise_uniq").on(
      t.listId,
      t.exerciseId
    ),
    index("exercise_list_items_list_id_idx").on(t.listId),
    index("exercise_list_items_exercise_id_idx").on(t.exerciseId),
  ]
);

// Exercise drafts (persisted per user)
export const exerciseDrafts = pgTable(
  "exercise_drafts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    payload: json("payload").$type<Record<string, unknown>>().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("exercise_drafts_user_updated_at_idx").on(t.userId, t.updatedAt),
  ]
);

// Session drafts (persisted per user)
export const sessionDrafts = pgTable(
  "session_drafts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    payload: json("payload").$type<Record<string, unknown>>().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index("session_drafts_user_updated_at_idx").on(t.userId, t.updatedAt)]
);

// Session templates (marketplace — no scheduledAt, no students)
export const sessionTemplates = pgTable(
  "session_templates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    authorId: uuid("author_id").references(() => users.id, {
      onDelete: "set null",
    }),
    title: varchar("title", { length: 255 }).notNull(),
    description: text("description"),
    objective: text("objective"),
    durationMinutes: integer("duration_minutes").notNull(),
    intensity: integer("intensity"),
    tags: json("tags").$type<string[]>(),
    location: varchar("location", { length: 50 }),
    adoptionsCount: integer("adoptions_count").default(0).notNull(),
    sport: sportEnum("sport").default("tenis").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("session_templates_author_id_idx").on(t.authorId),
    index("session_templates_created_at_idx").on(t.createdAt),
    index("session_templates_adoptions_count_idx").on(t.adoptionsCount),
    index("session_templates_sport_idx").on(t.sport),
  ]
);

// Session template exercises
export const sessionTemplateExercises = pgTable(
  "session_template_exercises",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    templateId: uuid("template_id")
      .references(() => sessionTemplates.id, { onDelete: "cascade" })
      .notNull(),
    exerciseId: uuid("exercise_id")
      .references(() => exercises.id, { onDelete: "cascade" })
      .notNull(),
    orderIndex: integer("order_index").notNull(),
    durationMinutes: integer("duration_minutes"),
    notes: text("notes"),
    phase: trainingPhaseEnum("phase"),
    intensity: integer("intensity"),
  },
  (t) => [
    uniqueIndex("session_template_exercises_template_order_uniq").on(
      t.templateId,
      t.orderIndex
    ),
    index("session_template_exercises_template_id_idx").on(t.templateId),
    index("session_template_exercises_exercise_id_idx").on(t.exerciseId),
  ]
);

// Session template adoptions (audit)
export const sessionTemplateAdoptions = pgTable(
  "session_template_adoptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    templateId: uuid("template_id")
      .references(() => sessionTemplates.id, { onDelete: "cascade" })
      .notNull(),
    coachId: uuid("coach_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    sessionId: uuid("session_id").references(() => sessions.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("session_template_adoptions_template_session_uniq").on(
      t.templateId,
      t.sessionId
    ),
    index("session_template_adoptions_template_id_idx").on(t.templateId),
    index("session_template_adoptions_coach_id_idx").on(t.coachId),
  ]
);

// =====================================================================
// CLASSES (PMV 260506) — biblioteca de plantillas reutilizables
// Una "class" es una plantilla con 3 bloques (inicial / principal / final).
// Cuando se "agenda" a un grupo en una fecha/lugar, se convierte en una
// session.
// =====================================================================
export const classes = pgTable(
  "classes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    name: varchar("name", { length: 255 }).notNull(),
    duracionMinutes: integer("duracion_minutes").notNull(),
    alumnosTipo: varchar("alumnos_tipo", { length: 16 }), // individual|grupal
    objetivos: text("objetivos"),
    material: text("material"),
    videoUrl: text("video_url"),
    aspectosImportantes: text("aspectos_importantes"),
    numAlumnos: integer("num_alumnos"),
    nivel: varchar("nivel", { length: 32 }),
    aspectoJuego: varchar("aspecto_juego", { length: 16 }),
    niveles: jsonb("niveles").$type<string[]>(),
    aspectosJuego: jsonb("aspectos_juego").$type<string[]>(),
    golpes: json("golpes").$type<string[]>(),
    // Etiquetas libres (las mismas que en las sesiones).
    tags: jsonb("tags").$type<string[]>(),
    // Animación de la clase activada (p. ej. al guardarla desde una sesión
    // que la tenía). Se genera siempre a partir de sus bloques actuales.
    animationEnabled: boolean("animation_enabled").default(false).notNull(),
    isLibrary: boolean("is_library").default(false).notNull(),
    // Autoría de la clase: "ten_planner" | "libre" | el id de un
    // monitor/academia dado de alta (p. ej. "academia_christian_larsen").
    // Mismo campo/semántica que exercises.autoria (ver comentario allí).
    // En producción es varchar(100) NOT NULL con default 'ten_planner'; la
    // app sigue mandando "libre" si no se indica otra (no cambiar sin revisar
    // quién crea clases sin autoría).
    autoria: varchar("autoria", { length: 100 }).default("libre").notNull(),
    // null = clase particular. Se asigna cuando el monitor crea esta clase
    // en nombre de un club al que está vinculado.
    clubId: uuid("club_id").references(() => clubs.id, {
      onDelete: "set null",
    }),
    // Deporte de la clase (biblioteca de plantillas por deporte).
    sport: sportEnum("sport").default("tenis").notNull(),
    // Pistas que usa la plantilla (1 o 2). Con 2, cada elemento del plan
    // indica su pista (class_block_exercises.court). Default 1 = como siempre.
    courts: smallint("courts").default(1).notNull(),
    // "published" | "draft". Un borrador solo lo ve quien lo creó (aún se
    // está configurando); ver lib/classes/visibility.ts.
    status: varchar("status", { length: 16 }).default("published").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("classes_created_by_idx").on(t.createdBy),
    index("classes_is_library_idx").on(t.isLibrary),
    index("classes_nivel_idx").on(t.nivel),
    index("classes_name_idx").on(t.name),
    index("classes_niveles_gin_idx").using("gin", t.niveles),
    index("classes_aspectos_juego_gin_idx").using("gin", t.aspectosJuego),
    index("classes_autoria_idx").on(t.autoria),
    index("classes_club_id_idx").on(t.clubId),
    index("classes_sport_idx").on(t.sport),
    index("classes_status_idx").on(t.status),
  ]
);

export const classBlocks = pgTable(
  "class_blocks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    classId: uuid("class_id")
      .references(() => classes.id, { onDelete: "cascade" })
      .notNull(),
    orderIndex: integer("order_index").notNull(), // 1=inicial, 2=principal, 3=final
    title: varchar("title", { length: 120 }),
    notes: text("notes"),
    // Dos pistas con rotación (igual que session_blocks.rotates, ver 0103).
    rotates: boolean("rotates").default(false).notNull(),
  },
  (t) => [
    uniqueIndex("class_blocks_class_order_uniq").on(t.classId, t.orderIndex),
    index("class_blocks_class_id_idx").on(t.classId),
  ]
);

export const classBlockExercises = pgTable(
  "class_block_exercises",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    blockId: uuid("block_id")
      .references(() => classBlocks.id, { onDelete: "cascade" })
      .notNull(),
    exerciseId: uuid("exercise_id").references(() => exercises.id, {
      onDelete: "set null",
    }),
    freeText: text("free_text"), // si exerciseId es null, contenido manual
    // Título corto para items de texto libre (kind="text"), mostrado en
    // negrita igual que el nombre de un ejercicio de biblioteca. Opcional:
    // una anotación o actividad libre puede no llevar título.
    title: varchar("title", { length: 120 }),
    orderIndex: integer("order_index").notNull(),
    durationMinutes: integer("duration_minutes"),
    // Notas del monitor sobre este elemento (las mismas que en la sesión).
    notes: text("notes"),
    // "exercise"|"text"|"warmup"|"stations"; null = legacy (infer from
    // exerciseId/freeText).
    kind: varchar("kind", { length: 16 }),
    // Sub-items for kind="stations" (2-10 estaciones); see lib/block-items.ts.
    stations: jsonb("stations").$type<StationItemJson[]>(),
    // Aspecto del juego (tecnica|tactica|fisico|mental) para items de texto
    // libre sin ejercicio de biblioteca asociado: permite que las
    // estadísticas de la sesión cuenten su tiempo aunque no se haya creado
    // una ficha completa. Null para ejercicios de biblioteca (su aspecto
    // sale de exercises.aspecto_juego) y para items sin clasificar.
    aspectoJuego: varchar("aspecto_juego", { length: 16 }),
    // Pista del elemento (1 o 2) y quién lo dirige ("coach" | "auto" | null);
    // solo cuentan si classes.courts = 2. Igual que en session_block_items.
    court: smallint("court").default(1).notNull(),
    ledBy: varchar("led_by", { length: 8 }),
    turnMinutes: smallint("turn_minutes"),
    turnSize: smallint("turn_size"),
  },
  (t) => [
    index("class_block_exercises_block_id_idx").on(t.blockId),
    index("class_block_exercises_block_order_idx").on(t.blockId, t.orderIndex),
    index("class_block_exercises_exercise_id_idx").on(t.exerciseId),
  ]
);

export const classFavorites = pgTable(
  "class_favorites",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    classId: uuid("class_id")
      .references(() => classes.id, { onDelete: "cascade" })
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("class_favorites_user_class_uniq").on(t.userId, t.classId),
    index("class_favorites_user_id_idx").on(t.userId),
  ]
);

export const classLists = pgTable(
  "class_lists",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    name: varchar("name", { length: 100 }).notNull(),
    emoji: varchar("emoji", { length: 10 }).default("CL"),
    isDefault: boolean("is_default").default(false).notNull(),
    // Espacio de la lista ("Mis listas"): null = espacio particular (solo la
    // ve su autor); un club = compartida con los miembros activos de ese
    // club mientras trabajan en su modo. Ver sharedWithClubCondition.
    clubId: uuid("club_id").references(() => clubs.id, {
      onDelete: "set null",
    }),
    // Lista pública de la biblioteca (p. ej. "Lista clases bola roja"):
    // solo un admin puede marcarla. Cualquiera puede verla y copiarla a su
    // espacio desde la Biblioteca.
    isPublic: boolean("is_public").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("class_lists_user_id_idx").on(t.userId),
    index("class_lists_club_id_idx").on(t.clubId),
    index("class_lists_is_public_idx").on(t.isPublic),
  ]
);

export const classListItems = pgTable(
  "class_list_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    listId: uuid("list_id")
      .references(() => classLists.id, { onDelete: "cascade" })
      .notNull(),
    classId: uuid("class_id")
      .references(() => classes.id, { onDelete: "cascade" })
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("class_list_items_list_class_uniq").on(t.listId, t.classId),
    index("class_list_items_list_id_idx").on(t.listId),
    index("class_list_items_class_id_idx").on(t.classId),
  ]
);

export const classDrafts = pgTable(
  "class_drafts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    payload: json("payload").$type<Record<string, unknown>>().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index("class_drafts_user_updated_at_idx").on(t.userId, t.updatedAt)]
);

// Calendar events (free-form items in the calendar, distinct from sessions)
export const calendarEvents = pgTable(
  "calendar_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    description: text("description"),
    startAt: timestamp("start_at", { withTimezone: true }).notNull(),
    endAt: timestamp("end_at", { withTimezone: true }).notNull(),
    // null = particular event. Set when the coach creates this on behalf
    // of a club they're linked to.
    clubId: uuid("club_id").references(() => clubs.id, {
      onDelete: "set null",
    }),
    // Creado desde el Espacio gestión: solo lo ve el gestor (su dueño), en ese
    // modo; ni los monitores ni él mismo en el modo del club.
    management: boolean("management").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("calendar_events_user_id_idx").on(t.userId),
    index("calendar_events_start_at_idx").on(t.startAt),
    index("calendar_events_user_start_at_idx").on(t.userId, t.startAt),
    index("calendar_events_club_id_idx").on(t.clubId),
  ]
);

// Tareas del Modo gestión: las crea y ve solo el gestor del club (su dueño).
// Responsable: un monitor del club, el propio club u otra persona en texto.
// Con notify_email, un cron diario avisa por correo al gestor (notified_at
// evita repetirlo).
export const managementTasks = pgTable(
  "management_tasks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clubId: uuid("club_id")
      .references(() => clubs.id, { onDelete: "cascade" })
      .notNull(),
    createdBy: uuid("created_by")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    description: text("description"),
    dueDate: date("due_date", { mode: "string" }),
    notifyEmail: boolean("notify_email").default(false).notNull(),
    notifiedAt: timestamp("notified_at", { withTimezone: true }),
    responsibleKind: varchar("responsible_kind", { length: 10 })
      .$type<"coach" | "club" | "other">()
      .default("club")
      .notNull(),
    responsibleUserId: uuid("responsible_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    responsibleText: varchar("responsible_text", { length: 255 }),
    doneAt: timestamp("done_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("management_tasks_club_due_idx").on(t.clubId, t.dueDate),
    check(
      "management_tasks_responsible_kind_chk",
      sql`${t.responsibleKind} IN ('coach', 'club', 'other')`
    ),
  ]
);

// Festivos del calendario (rango de fechas sin hora). Los crea el club o un
// monitor. groupId null = todo el espacio (club o particular); con groupId,
// solo ese grupo. Una sesión que cae en festivo se marca "no se imparte" en
// la vista, sin borrarla.
export const calendarHolidays = pgTable(
  "calendar_holidays",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    clubId: uuid("club_id").references(() => clubs.id, {
      onDelete: "set null",
    }),
    groupId: uuid("group_id").references(() => groups.id, {
      onDelete: "cascade",
    }),
    title: varchar("title", { length: 255 }).notNull(),
    description: text("description"),
    startDate: date("start_date", { mode: "string" }).notNull(),
    endDate: date("end_date", { mode: "string" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("calendar_holidays_user_id_idx").on(t.userId),
    index("calendar_holidays_club_dates_idx").on(t.clubId, t.startDate),
    index("calendar_holidays_group_id_idx").on(t.groupId),
    check("calendar_holidays_range_chk", sql`${t.endDate} >= ${t.startDate}`),
  ]
);

// Resources ("Mis recursos") — enlaces, documentos e imágenes de utilidad
// para el monitor, organizados en Todos / Favoritos.
export const resources = pgTable(
  "resources",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    description: text("description"),
    url: text("url"),
    documentUrl: text("document_url"),
    documentName: varchar("document_name", { length: 255 }),
    imageUrl: text("image_url"),
    isFavorite: boolean("is_favorite").default(false).notNull(),
    // null = recurso del espacio particular de su autor. Si se crea
    // trabajando como un club (modo de trabajo), queda en la carpeta de su
    // autor dentro de "Recursos club" y lo ven todos los miembros activos.
    // Mismo criterio que exercises.clubId / classes.clubId.
    clubId: uuid("club_id").references(() => clubs.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("resources_user_id_idx").on(t.userId),
    index("resources_club_id_idx").on(t.clubId),
    index("resources_user_favorite_idx").on(t.userId, t.isFavorite),
    index("resources_user_created_at_idx").on(t.userId, t.createdAt),
  ]
);

// Dr. Planner chat history
export const drPlannerChats = pgTable(
  "dr_planner_chats",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    title: varchar("title", { length: 255 })
      .notNull()
      .default("Nueva conversación"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("dr_planner_chats_user_id_idx").on(t.userId),
    index("dr_planner_chats_updated_at_idx").on(t.updatedAt),
    index("dr_planner_chats_user_updated_at_idx").on(t.userId, t.updatedAt),
  ]
);

// Dr. Planner messages (normalized from drPlannerChats.messages json blob)
export const drPlannerMessages = pgTable(
  "dr_planner_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    chatId: uuid("chat_id")
      .references(() => drPlannerChats.id, { onDelete: "cascade" })
      .notNull(),
    role: varchar("role", { length: 20 }).notNull(),
    parts: json("parts").$type<Record<string, unknown>[]>().notNull(),
    orderIndex: integer("order_index").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("dr_planner_messages_chat_order_idx").on(t.chatId, t.orderIndex),
  ]
);

// Relations
export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  exercises: many(exercises),
  coachedStudents: many(students),
  groups: many(groups),
  classLists: many(classLists),
  calendarEvents: many(calendarEvents),
  resources: many(resources),
}));

export const calendarEventsRelations = relations(calendarEvents, ({ one }) => ({
  user: one(users, {
    fields: [calendarEvents.userId],
    references: [users.id],
  }),
}));

export const resourcesRelations = relations(resources, ({ one }) => ({
  user: one(users, {
    fields: [resources.userId],
    references: [users.id],
  }),
}));

export const exercisesRelations = relations(exercises, ({ one, many }) => ({
  createdByUser: one(users, {
    fields: [exercises.createdBy],
    references: [users.id],
  }),
  sessionExercises: many(sessionExercises),
}));

export const sessionsRelations = relations(sessions, ({ one, many }) => ({
  user: one(users, {
    fields: [sessions.userId],
    references: [users.id],
  }),
  sourceClass: one(classes, {
    fields: [sessions.sourceClassId],
    references: [classes.id],
  }),
  sessionExercises: many(sessionExercises),
  sessionStudents: many(sessionStudents),
  blocks: many(sessionBlocks),
}));

export const sessionExercisesRelations = relations(
  sessionExercises,
  ({ one }) => ({
    session: one(sessions, {
      fields: [sessionExercises.sessionId],
      references: [sessions.id],
    }),
    exercise: one(exercises, {
      fields: [sessionExercises.exerciseId],
      references: [exercises.id],
    }),
  })
);

export const sessionBlocksRelations = relations(
  sessionBlocks,
  ({ one, many }) => ({
    session: one(sessions, {
      fields: [sessionBlocks.sessionId],
      references: [sessions.id],
    }),
    items: many(sessionBlockItems),
  })
);

export const sessionBlockItemsRelations = relations(
  sessionBlockItems,
  ({ one }) => ({
    block: one(sessionBlocks, {
      fields: [sessionBlockItems.blockId],
      references: [sessionBlocks.id],
    }),
    exercise: one(exercises, {
      fields: [sessionBlockItems.exerciseId],
      references: [exercises.id],
    }),
  })
);

export const studentsRelations = relations(students, ({ one, many }) => ({
  coach: one(users, {
    fields: [students.coachId],
    references: [users.id],
  }),
  sessionStudents: many(sessionStudents),
  groupStudents: many(groupStudents),
}));

export const sessionStudentsRelations = relations(
  sessionStudents,
  ({ one }) => ({
    session: one(sessions, {
      fields: [sessionStudents.sessionId],
      references: [sessions.id],
    }),
    student: one(students, {
      fields: [sessionStudents.studentId],
      references: [students.id],
    }),
  })
);

export const groupsRelations = relations(groups, ({ one, many }) => ({
  coach: one(users, { fields: [groups.coachId], references: [users.id] }),
  groupStudents: many(groupStudents),
}));

export const groupStudentsRelations = relations(groupStudents, ({ one }) => ({
  group: one(groups, {
    fields: [groupStudents.groupId],
    references: [groups.id],
  }),
  student: one(students, {
    fields: [groupStudents.studentId],
    references: [students.id],
  }),
}));

export const drPlannerChatsRelations = relations(
  drPlannerChats,
  ({ many }) => ({
    messages: many(drPlannerMessages),
  })
);

export const drPlannerMessagesRelations = relations(
  drPlannerMessages,
  ({ one }) => ({
    chat: one(drPlannerChats, {
      fields: [drPlannerMessages.chatId],
      references: [drPlannerChats.id],
    }),
  })
);

export const sessionTemplatesRelations = relations(
  sessionTemplates,
  ({ one, many }) => ({
    author: one(users, {
      fields: [sessionTemplates.authorId],
      references: [users.id],
    }),
    templateExercises: many(sessionTemplateExercises),
    adoptions: many(sessionTemplateAdoptions),
  })
);

export const sessionTemplateExercisesRelations = relations(
  sessionTemplateExercises,
  ({ one }) => ({
    template: one(sessionTemplates, {
      fields: [sessionTemplateExercises.templateId],
      references: [sessionTemplates.id],
    }),
    exercise: one(exercises, {
      fields: [sessionTemplateExercises.exerciseId],
      references: [exercises.id],
    }),
  })
);

export const sessionTemplateAdoptionsRelations = relations(
  sessionTemplateAdoptions,
  ({ one }) => ({
    template: one(sessionTemplates, {
      fields: [sessionTemplateAdoptions.templateId],
      references: [sessionTemplates.id],
    }),
    coach: one(users, {
      fields: [sessionTemplateAdoptions.coachId],
      references: [users.id],
    }),
    session: one(sessions, {
      fields: [sessionTemplateAdoptions.sessionId],
      references: [sessions.id],
    }),
  })
);

export const exerciseDraftsRelations = relations(exerciseDrafts, ({ one }) => ({
  user: one(users, {
    fields: [exerciseDrafts.userId],
    references: [users.id],
  }),
}));

export const sessionDraftsRelations = relations(sessionDrafts, ({ one }) => ({
  user: one(users, {
    fields: [sessionDrafts.userId],
    references: [users.id],
  }),
}));

export const placesRelations = relations(places, ({ one, many }) => ({
  coach: one(users, { fields: [places.coachId], references: [users.id] }),
  sessions: many(sessions),
}));

export const classesRelations = relations(classes, ({ one, many }) => ({
  createdByUser: one(users, {
    fields: [classes.createdBy],
    references: [users.id],
  }),
  blocks: many(classBlocks),
  favorites: many(classFavorites),
}));

export const classBlocksRelations = relations(classBlocks, ({ one, many }) => ({
  class: one(classes, {
    fields: [classBlocks.classId],
    references: [classes.id],
  }),
  blockExercises: many(classBlockExercises),
}));

export const classBlockExercisesRelations = relations(
  classBlockExercises,
  ({ one }) => ({
    block: one(classBlocks, {
      fields: [classBlockExercises.blockId],
      references: [classBlocks.id],
    }),
    exercise: one(exercises, {
      fields: [classBlockExercises.exerciseId],
      references: [exercises.id],
    }),
  })
);

export const classFavoritesRelations = relations(classFavorites, ({ one }) => ({
  user: one(users, {
    fields: [classFavorites.userId],
    references: [users.id],
  }),
  class: one(classes, {
    fields: [classFavorites.classId],
    references: [classes.id],
  }),
}));

export const classListsRelations = relations(classLists, ({ one, many }) => ({
  user: one(users, {
    fields: [classLists.userId],
    references: [users.id],
  }),
  items: many(classListItems),
}));

export const classListItemsRelations = relations(classListItems, ({ one }) => ({
  list: one(classLists, {
    fields: [classListItems.listId],
    references: [classLists.id],
  }),
  class: one(classes, {
    fields: [classListItems.classId],
    references: [classes.id],
  }),
}));

export const classDraftsRelations = relations(classDrafts, ({ one }) => ({
  user: one(users, { fields: [classDrafts.userId], references: [users.id] }),
}));

// Landing page editable content (admin-managed copy)
export const landingContent = pgTable("landing_content", {
  key: varchar("key", { length: 80 }).primaryKey(),
  // jsonb en producción.
  value: jsonb("value").$type<unknown>().notNull(),
  type: varchar("type", { length: 20 }).notNull().default("string"),
  label: varchar("label", { length: 200 }),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
  updatedBy: uuid("updated_by").references(() => users.id, {
    onDelete: "set null",
  }),
});

// Admin-managed platform settings and feature flags.
export const appSettings = pgTable(
  "app_settings",
  {
    key: varchar("key", { length: 120 }).primaryKey(),
    value: json("value").$type<unknown>().notNull(),
    type: varchar("type", { length: 20 }).notNull().default("boolean"),
    label: varchar("label", { length: 200 }).notNull(),
    description: text("description"),
    category: varchar("category", { length: 80 }).notNull().default("general"),
    isPublic: boolean("is_public").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
    updatedBy: uuid("updated_by").references(() => users.id, {
      onDelete: "set null",
    }),
  },
  (t) => [
    index("app_settings_category_idx").on(t.category),
    index("app_settings_public_idx").on(t.isPublic),
  ]
);

// Semantic search index for AI retrieval over sessions and exercises.
export const aiDocumentEmbeddings = pgTable(
  "ai_document_embeddings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerId: uuid("owner_id").references(() => users.id, {
      onDelete: "cascade",
    }),
    source: aiEmbeddingSourceEnum("source").notNull(),
    sourceId: uuid("source_id").notNull(),
    content: text("content").notNull(),
    contentHash: varchar("content_hash", { length: 64 }).notNull(),
    metadata: json("metadata")
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    embedding: vector("embedding", { dimensions: 1024 }).notNull(),
    embeddedAt: timestamp("embedded_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("ai_doc_embeddings_owner_source_idx").on(t.ownerId, t.source),
    index("ai_doc_embeddings_source_id_idx").on(t.source, t.sourceId),
    index("ai_doc_embeddings_hash_idx").on(t.contentHash),
    // Creados por la migración 0022; ya existen en producción.
    uniqueIndex("ai_doc_embeddings_global_source_uniq")
      .on(t.source, t.sourceId)
      .where(sql`${t.ownerId} IS NULL`),
    uniqueIndex("ai_doc_embeddings_owner_source_uniq")
      .on(t.ownerId, t.source, t.sourceId)
      .where(sql`${t.ownerId} IS NOT NULL`),
    // OJO: producción sigue con vector(1536) y este índice de la 0022 porque
    // la migración 0083 (Voyage, 1024 dim.) nunca se aplicó allí. Ver
    // docs/handoff.md.
    index("ai_doc_embeddings_embedding_hnsw_idx").using(
      "hnsw",
      t.embedding.op("vector_cosine_ops")
    ),
  ]
);

// AI usage ledger for admin cost and token analytics.
export const aiUsageEvents = pgTable(
  "ai_usage_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    chatId: uuid("chat_id").references(() => drPlannerChats.id, {
      onDelete: "set null",
    }),
    provider: varchar("provider", { length: 40 })
      .notNull()
      .default("anthropic"),
    model: varchar("model", { length: 120 }).notNull(),
    operation: varchar("operation", { length: 80 })
      .notNull()
      .default("dr_planner_chat"),
    inputTokens: integer("input_tokens").default(0).notNull(),
    outputTokens: integer("output_tokens").default(0).notNull(),
    totalTokens: integer("total_tokens").default(0).notNull(),
    cacheReadTokens: integer("cache_read_tokens").default(0).notNull(),
    cacheWriteTokens: integer("cache_write_tokens").default(0).notNull(),
    estimatedCostUsd: numeric("estimated_cost_usd", {
      precision: 12,
      scale: 6,
    })
      .default("0")
      .notNull(),
    currency: varchar("currency", { length: 3 }).notNull().default("USD"),
    finishReason: varchar("finish_reason", { length: 80 }),
    requestId: varchar("request_id", { length: 160 }),
    metadata: json("metadata")
      .$type<Record<string, unknown>>()
      .default({})
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index("ai_usage_events_user_created_idx").on(t.userId, t.createdAt),
    index("ai_usage_events_model_created_idx").on(t.model, t.createdAt),
    index("ai_usage_events_created_at_idx").on(t.createdAt),
  ]
);

// Admin controls for limiting individual AI users.
export const aiUserRestrictions = pgTable(
  "ai_user_restrictions",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    isRestricted: boolean("is_restricted").default(false).notNull(),
    customMessage: text("custom_message"),
    dailyTokenLimit: integer("daily_token_limit"),
    monthlyTokenLimit: integer("monthly_token_limit"),
    modelOverride: varchar("model_override", { length: 120 }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
    updatedBy: uuid("updated_by").references(() => users.id, {
      onDelete: "set null",
    }),
  },
  (t) => [
    index("ai_user_restrictions_restricted_idx").on(t.isRestricted),
    index("ai_user_restrictions_model_idx").on(t.modelOverride),
  ]
);

// Internal task tracker for David & Darío — not visible to other admins or users.
export const devTasks = pgTable(
  "dev_tasks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    title: varchar("title", { length: 255 }).notNull(),
    description: text("description").notNull(),
    assignedTo: devTaskAssigneeEnum("assigned_to").notNull(),
    status: devTaskStatusEnum("status").default("pendiente").notNull(),
    startDate: date("start_date"),
    endDate: date("end_date"),
    observaciones: text("observaciones"),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("dev_tasks_status_idx").on(t.status),
    index("dev_tasks_assigned_to_idx").on(t.assignedTo),
    index("dev_tasks_created_at_idx").on(t.createdAt),
  ]
);

// Clubs — an organization account that can link several coaches' spaces
// under shared management. The registering user becomes the `owner` member.
export const clubs = pgTable(
  "clubs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 255 }).notNull(),
    ownerId: uuid("owner_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    // Informational only for now — no seat billing/enforcement.
    plannedCoachSeats: integer("planned_coach_seats"),
    // Ficha de identificación del club (Perfil, en modo club).
    fullName: varchar("full_name", { length: 255 }),
    address: text("address"),
    // Contacto del club, pedido en el registro ("Como Club").
    phone: varchar("phone", { length: 50 }),
    website: varchar("website", { length: 255 }),
    // Número de pistas por tipo de superficie; ver lib/club-identity.ts.
    courts: jsonb("courts").$type<Partial<Record<string, number>>>(),
    foundedYear: integer("founded_year"),
    // Ficha del club en "Mi club" (lib/club-identity.ts).
    email: varchar("email", { length: 255 }),
    coverImageUrl: text("cover_image_url"),
    photos: jsonb("photos").$type<string[]>(),
    // Enlaces de vídeo (YouTube u otros).
    videos: jsonb("videos").$type<string[]>(),
    padelCourts: integer("padel_courts"),
    hasCafeteria: boolean("has_cafeteria"),
    hasParking: boolean("has_parking"),
    // Zona horaria del club: Reservas de pistas, reserva pública y torneos
    // (Europe/Madrid | Atlantic/Canary). Migración 0111.
    timeZone: varchar("time_zone", { length: 40 })
      .default("Europe/Madrid")
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("clubs_owner_id_idx").on(t.ownerId)]
);

// Plantillas del informe de gestión del club: nombre y lista de datos
// (ids de lib/club-report/catalog.ts). El periodo se elige al generarlo.
export const reportTemplates = pgTable(
  "report_templates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clubId: uuid("club_id")
      .references(() => clubs.id, { onDelete: "cascade" })
      .notNull(),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    name: varchar("name", { length: 120 }).notNull(),
    metrics: jsonb("metrics").$type<string[]>().default([]).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("report_templates_club_id_idx").on(t.clubId)]
);

// Club membership — one row per (club, user). The owner also gets a row
// here (role "owner") so membership checks don't need a special case.
export const clubMembers = pgTable(
  "club_members",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clubId: uuid("club_id")
      .references(() => clubs.id, { onDelete: "cascade" })
      .notNull(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    // La vinculación monitor↔club es por (club, usuario, deporte): un
    // mismo monitor puede estar dado de alta en el Club X para tenis y
    // pádel, pero no para pickleball, con una fila por combinación.
    sport: sportEnum("sport").default("tenis").notNull(),
    role: clubMemberRoleEnum("role").notNull(),
    status: clubMemberStatusEnum("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("club_members_club_user_sport_uniq").on(
      t.clubId,
      t.userId,
      t.sport
    ),
    index("club_members_club_id_idx").on(t.clubId),
    index("club_members_user_id_idx").on(t.userId),
    index("club_members_sport_idx").on(t.sport),
  ]
);

// Pending invitations to join a club as a coach, by email — works even if
// the invited address has no TenPlanner account yet.
export const clubInvites = pgTable(
  "club_invites",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clubId: uuid("club_id")
      .references(() => clubs.id, { onDelete: "cascade" })
      .notNull(),
    email: varchar("email", { length: 255 }).notNull(),
    // Nombre del monitor tal como lo escribe el director al invitarlo.
    inviteeName: varchar("invitee_name", { length: 255 }),
    token: varchar("token", { length: 128 }).notNull().unique(),
    status: clubInviteStatusEnum("status").notNull().default("pending"),
    // El deporte para el que se invita al monitor — una invitación es para
    // un deporte; el mismo email puede tener invitaciones pendientes
    // distintas para deportes distintos del mismo club.
    sport: sportEnum("sport").default("tenis").notNull(),
    invitedByUserId: uuid("invited_by_user_id")
      .references(() => users.id, { onDelete: "set null" })
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  },
  (t) => [
    index("club_invites_club_id_idx").on(t.clubId),
    index("club_invites_email_idx").on(t.email),
    index("club_invites_sport_idx").on(t.sport),
  ]
);

// Monitores asignados por el gestor del club a un grupo o a un alumno del club.
// Es una relación muchos-a-muchos (un grupo puede tener varios monitores y un
// monitor varios grupos). Solo asigna el dueño del club, y solo entre los
// monitores activos del propio club; ver lib/club-coaches.ts.
export const groupCoaches = pgTable(
  "group_coaches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    groupId: uuid("group_id")
      .references(() => groups.id, { onDelete: "cascade" })
      .notNull(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    assignedByUserId: uuid("assigned_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("group_coaches_group_user_uniq").on(t.groupId, t.userId),
    index("group_coaches_group_id_idx").on(t.groupId),
    index("group_coaches_user_id_idx").on(t.userId),
  ]
);

export const studentCoaches = pgTable(
  "student_coaches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    studentId: uuid("student_id")
      .references(() => students.id, { onDelete: "cascade" })
      .notNull(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    assignedByUserId: uuid("assigned_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex("student_coaches_student_user_uniq").on(t.studentId, t.userId),
    index("student_coaches_student_id_idx").on(t.studentId),
    index("student_coaches_user_id_idx").on(t.userId),
  ]
);

// Ficha de un monitor del club (Gestión → Monitores). La rellena el gestor
// directamente o el propio monitor desde un enlace con token de un solo uso;
// hasta que la rellena, `status` es "pending" y `phone` puede estar vacío.
// Se relaciona con una cuenta de Ten Planner por el email, no por clave.
export const clubCoachProfiles = pgTable(
  "club_coach_profiles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clubId: uuid("club_id")
      .references(() => clubs.id, { onDelete: "cascade" })
      .notNull(),
    fullName: varchar("full_name", { length: 255 }).notNull(),
    // Siempre en minúsculas: una ficha por email dentro de cada club.
    email: varchar("email", { length: 255 }),
    phone: varchar("phone", { length: 32 }),
    academicTraining: text("academic_training"),
    tennisTraining: text("tennis_training"),
    // { lunes: ["manana", "tarde"], ... }; ver lib/coach-profile.ts.
    availability: jsonb("availability").$type<Availability>(),
    startedTeachingYear: integer("started_teaching_year"),
    experience: jsonb("experience").$type<ExperienceEntry[]>(),
    // "gallery:<id>" (dibujo de la galería) o URL pública de una foto.
    avatar: text("avatar"),
    status: varchar("status", { length: 10 }).default("complete").notNull(),
    // Enlace para que el monitor rellene su ficha; se anula al enviarla.
    profileToken: varchar("profile_token", { length: 128 }).unique(),
    profileTokenExpiresAt: timestamp("profile_token_expires_at", {
      withTimezone: true,
    }),
    // Solo si la rellenó el propio monitor, al aceptar el tratamiento de datos.
    consentGivenAt: timestamp("consent_given_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("club_coach_profiles_club_email_uniq").on(t.clubId, t.email),
    index("club_coach_profiles_club_id_idx").on(t.clubId),
  ]
);

export const clubsRelations = relations(clubs, ({ many }) => ({
  members: many(clubMembers),
  invites: many(clubInvites),
}));

export const clubMembersRelations = relations(clubMembers, ({ one }) => ({
  club: one(clubs, { fields: [clubMembers.clubId], references: [clubs.id] }),
  user: one(users, { fields: [clubMembers.userId], references: [users.id] }),
}));

export const clubInvitesRelations = relations(clubInvites, ({ one }) => ({
  club: one(clubs, { fields: [clubInvites.clubId], references: [clubs.id] }),
}));

// ─── Avisos club → familias (fase 1 de la comunicación del club) ──────────────
// Las políticas RLS, funciones y triggers viven en la migración SQL
// 0054_avisos_familias.sql; aquí solo el esquema de tablas.

// Tutores / familias de un alumno. Hoy los alumnos no tienen cuenta: cada
// tutor activa la suya con un enlace (inviteToken) y a partir de ahí
// userId = su usuario. Un alumno adulto puede ser su propio "tutor".
export const studentGuardians = pgTable(
  "student_guardians",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    studentId: uuid("student_id")
      .references(() => students.id, { onDelete: "cascade" })
      .notNull(),
    userId: uuid("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    name: varchar("name", { length: 120 }).notNull(),
    email: varchar("email", { length: 255 }),
    phone: varchar("phone", { length: 32 }),
    // "madre" | "padre" | "tutor_legal" | "alumno"
    relationship: varchar("relationship", { length: 30 }),
    inviteToken: varchar("invite_token", { length: 128 }).unique(),
    inviteExpiresAt: timestamp("invite_expires_at", { withTimezone: true }),
    // Consentimiento RGPD para recibir avisos del club
    consentGivenAt: timestamp("consent_given_at", { withTimezone: true }),
    consentVersion: varchar("consent_version", { length: 20 }),
    // Baja: deja de ver avisos y respuestas
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("student_guardians_student_id_idx").on(t.studentId),
    index("student_guardians_user_id_idx").on(t.userId),
  ]
);

// A quién va un mensaje del club:
// - "club": familias de todos los alumnos del club
// - "group": familias de un grupo (groupId)
// - "student": tutores de un alumno, o el propio alumno si es mayor (studentId)
// - "coaches": todos los monitores del club (del deporte `sport` si se indica)
// - "coach": un monitor concreto (recipientUserId)
export const announcementAudienceEnum = pgEnum("announcement_audience", [
  "club",
  "group",
  "student",
  "coaches",
  "coach",
]);

// Mensajes del club. Quién puede enviar y quién puede leer cada tipo lo
// deciden las políticas RLS de las migraciones 0054 y 0055.
export const announcements = pgTable(
  "announcements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    clubId: uuid("club_id")
      .references(() => clubs.id, { onDelete: "cascade" })
      .notNull(),
    audience: announcementAudienceEnum("audience").default("group").notNull(),
    groupId: uuid("group_id").references(() => groups.id, {
      onDelete: "cascade",
    }),
    studentId: uuid("student_id").references(() => students.id, {
      onDelete: "cascade",
    }),
    recipientUserId: uuid("recipient_user_id").references(() => users.id, {
      onDelete: "cascade",
    }),
    // Solo para audience "coaches": limita a los monitores de ese deporte
    sport: sportEnum("sport"),
    // Opcional: liga el aviso a una sesión de ese grupo
    sessionId: uuid("session_id").references(() => sessions.id, {
      onDelete: "set null",
    }),
    authorId: uuid("author_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    title: varchar("title", { length: 140 }).notNull(),
    body: text("body").notNull(),
    allowReplies: boolean("allow_replies").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
    // Borrado lógico
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("announcements_club_created_idx").on(t.clubId, t.createdAt),
    index("announcements_group_created_idx").on(t.groupId, t.createdAt),
    index("announcements_student_created_idx").on(t.studentId, t.createdAt),
    index("announcements_recipient_created_idx").on(
      t.recipientUserId,
      t.createdAt
    ),
    check("announcements_body_len", sql`char_length(${t.body}) <= 4000`),
    check(
      "announcements_audience_target",
      sql`(${t.audience} = 'club' and ${t.groupId} is null and ${t.studentId} is null and ${t.recipientUserId} is null)
       or (${t.audience} = 'group' and ${t.groupId} is not null and ${t.studentId} is null and ${t.recipientUserId} is null)
       or (${t.audience} = 'student' and ${t.studentId} is not null and ${t.groupId} is null and ${t.recipientUserId} is null)
       or (${t.audience} = 'coaches' and ${t.groupId} is null and ${t.studentId} is null and ${t.recipientUserId} is null)
       or (${t.audience} = 'coach' and ${t.recipientUserId} is not null and ${t.groupId} is null and ${t.studentId} is null)`
    ),
  ]
);

// Respuestas: un hilo privado por familia dentro de cada aviso
// (threadGuardianId). Las demás familias nunca lo ven.
export const announcementReplies = pgTable(
  "announcement_replies",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    announcementId: uuid("announcement_id")
      .references(() => announcements.id, { onDelete: "cascade" })
      .notNull(),
    threadGuardianId: uuid("thread_guardian_id")
      .references(() => studentGuardians.id, { onDelete: "cascade" })
      .notNull(),
    authorId: uuid("author_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("announcement_replies_thread_idx").on(
      t.announcementId,
      t.threadGuardianId,
      t.createdAt
    ),
    check("announcement_replies_body_len", sql`char_length(${t.body}) <= 2000`),
  ]
);

// Confirmaciones de lectura ("leído por 12 de 15")
export const announcementReads = pgTable(
  "announcement_reads",
  {
    announcementId: uuid("announcement_id")
      .references(() => announcements.id, { onDelete: "cascade" })
      .notNull(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    readAt: timestamp("read_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.announcementId, t.userId] })]
);

export const studentGuardiansRelations = relations(
  studentGuardians,
  ({ one, many }) => ({
    student: one(students, {
      fields: [studentGuardians.studentId],
      references: [students.id],
    }),
    user: one(users, {
      fields: [studentGuardians.userId],
      references: [users.id],
    }),
    replies: many(announcementReplies),
  })
);

export const announcementsRelations = relations(
  announcements,
  ({ one, many }) => ({
    club: one(clubs, {
      fields: [announcements.clubId],
      references: [clubs.id],
    }),
    group: one(groups, {
      fields: [announcements.groupId],
      references: [groups.id],
    }),
    session: one(sessions, {
      fields: [announcements.sessionId],
      references: [sessions.id],
    }),
    author: one(users, {
      fields: [announcements.authorId],
      references: [users.id],
    }),
    replies: many(announcementReplies),
    reads: many(announcementReads),
  })
);

export const announcementRepliesRelations = relations(
  announcementReplies,
  ({ one }) => ({
    announcement: one(announcements, {
      fields: [announcementReplies.announcementId],
      references: [announcements.id],
    }),
    thread: one(studentGuardians, {
      fields: [announcementReplies.threadGuardianId],
      references: [studentGuardians.id],
    }),
    author: one(users, {
      fields: [announcementReplies.authorId],
      references: [users.id],
    }),
  })
);

export const announcementReadsRelations = relations(
  announcementReads,
  ({ one }) => ({
    announcement: one(announcements, {
      fields: [announcementReads.announcementId],
      references: [announcements.id],
    }),
    user: one(users, {
      fields: [announcementReads.userId],
      references: [users.id],
    }),
  })
);

// Importar texto con Ten Planner: una fila por importación, para limitar las
// importaciones por usuario y día (migración 0097).
export const textImports = pgTable(
  "text_imports",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    kind: varchar("kind", { length: 16 }).notNull(), // exercises | classes
    chars: integer("chars").default(0).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index("text_imports_user_created_idx").on(t.userId, t.createdAt)]
);

// Circuitos de torneos (migración 0106): agrupan torneos del mismo
// organizador. Un torneo sin circuito es independiente.
export const tournamentCircuits = pgTable(
  "tournament_circuits",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerType: varchar("owner_type", { length: 10 }).notNull(), // club | coach
    clubId: uuid("club_id").references(() => clubs.id, { onDelete: "cascade" }),
    coachId: uuid("coach_id").references(() => users.id, {
      onDelete: "cascade",
    }),
    createdBy: uuid("created_by")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    sport: sportEnum("sport").default("tenis").notNull(),
    name: varchar("name", { length: 160 }).notNull(),
    season: varchar("season", { length: 20 }),
    // Enlace público de la clasificación general (/t/c/<slug>).
    slug: varchar("slug", { length: 80 }).notNull(),
    // Tabla de puntos propia; null = DEFAULT_POINTS (lib/tournaments/circuit.ts).
    points: jsonb("points").$type<PointsTable>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("tournament_circuits_club_id_idx").on(t.clubId),
    index("tournament_circuits_coach_id_idx").on(t.coachId),
    uniqueIndex("tournament_circuits_slug_uniq").on(t.slug),
  ]
);

// Torneos (migración 0106). Organiza un club (ownerType "club", clubId) o
// un monitor en modo particular (ownerType "coach", coachId). Estados y
// reglas en lib/tournaments/. Los datos de contacto de las inscripciones
// solo los ve el organizador; la página pública usa publicName().
export const tournaments = pgTable(
  "tournaments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerType: varchar("owner_type", { length: 10 }).notNull(), // club | coach
    clubId: uuid("club_id").references(() => clubs.id, { onDelete: "cascade" }),
    coachId: uuid("coach_id").references(() => users.id, {
      onDelete: "cascade",
    }),
    createdBy: uuid("created_by")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    sport: sportEnum("sport").default("tenis").notNull(),
    name: varchar("name", { length: 160 }).notNull(),
    slug: varchar("slug", { length: 80 }).notNull(),
    // null = torneo independiente; si no, el circuito al que pertenece.
    circuitId: uuid("circuit_id").references(() => tournamentCircuits.id, {
      onDelete: "set null",
    }),
    description: text("description"),
    modality: varchar("modality", { length: 10 }).notNull(), // singles | doubles
    levelCode: varchar("level_code", { length: 32 }).references(
      () => skillLevels.code,
      { onDelete: "set null", onUpdate: "cascade" }
    ),
    // Categoría (Benjamín… +60 u otra libre); sustituye al nivel. 0114.
    category: varchar("category", { length: 60 }),
    format: varchar("format", { length: 20 }).notNull(), // knockout | round_robin
    // draft | open | closed | in_progress | finished. "open" pasado el plazo
    // se muestra como "closed" (lib/tournaments/status.ts).
    status: varchar("status", { length: 20 }).default("draft").notNull(),
    // public: cualquiera con el enlace. private: solo jugadores y familias
    // vinculados al club (o a los alumnos del monitor). Migración 0107.
    visibility: varchar("visibility", { length: 10 })
      .default("public")
      .notNull(),
    // Fotos publicadas también en la página pública (si el torneo es público).
    photosPublic: boolean("photos_public").default(false).notNull(),
    posterTemplate: varchar("poster_template", { length: 10 })
      .default("classic")
      .notNull(),
    posterImagePath: text("poster_image_path"),
    // Archivado por el organizador (sale de su lista principal). 0108.
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    // Orden de juego publicado (página pública y familias). 0108.
    schedulePublishedAt: timestamp("schedule_published_at", {
      withTimezone: true,
    }),
    // Zona horaria del torneo (plazo y orden de juego). 0109.
    timeZone: varchar("time_zone", { length: 40 })
      .default("Europe/Madrid")
      .notNull(),
    maxEntries: integer("max_entries"),
    startDate: date("start_date").notNull(),
    endDate: date("end_date"),
    registrationDeadline: timestamp("registration_deadline", {
      withTimezone: true,
    }),
    // Pistas/lugares usados (ids de places).
    placeIds: jsonb("place_ids").$type<string[]>(),
    // Horario en que ocupa esas pistas; null = todo el día. 0110.
    playHours: jsonb("play_hours").$type<TournamentHours>(),
    // Torneo de prueba sin cuenta (owner_type = guest). 0112.
    guestEmail: varchar("guest_email", { length: 255 }),
    guestName: varchar("guest_name", { length: 120 }),
    guestTokenHash: varchar("guest_token_hash", { length: 64 }),
    guestVerifiedAt: timestamp("guest_verified_at", { withTimezone: true }),
    guestExpiresAt: timestamp("guest_expires_at", { withTimezone: true }),
    guestWarnedAt: timestamp("guest_warned_at", { withTimezone: true }),
    // Reglas del marcador (lib/tournaments/score.ts).
    bestOf: smallint("best_of").default(3).notNull(),
    gamesPerSet: smallint("games_per_set").default(6).notNull(),
    finalSet: varchar("final_set", { length: 20 })
      .default("super_tiebreak")
      .notNull(), // full | super_tiebreak
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("tournaments_slug_uniq").on(t.slug),
    index("tournaments_club_id_idx").on(t.clubId),
    index("tournaments_coach_id_idx").on(t.coachId),
    index("tournaments_circuit_id_idx").on(t.circuitId),
  ]
);

// Una inscripción = un jugador (individual) o una pareja (dobles).
export const tournamentEntries = pgTable(
  "tournament_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tournamentId: uuid("tournament_id")
      .references(() => tournaments.id, { onDelete: "cascade" })
      .notNull(),
    source: varchar("source", { length: 10 }).notNull(), // school | link | manual (externo añadido por el organizador)
    studentId: uuid("student_id").references(() => students.id, {
      onDelete: "set null",
    }),
    groupId: uuid("group_id").references(() => groups.id, {
      onDelete: "set null",
    }),
    firstName: varchar("first_name", { length: 120 }).notNull(),
    lastName: varchar("last_name", { length: 160 }),
    email: varchar("email", { length: 255 }), // normalizeEmail
    phone: varchar("phone", { length: 32 }), // normalizePhone
    isMinor: boolean("is_minor").default(false).notNull(),
    guardianName: varchar("guardian_name", { length: 120 }),
    guardianEmail: varchar("guardian_email", { length: 255 }),
    guardianPhone: varchar("guardian_phone", { length: 32 }),
    levelCode: varchar("level_code", { length: 32 }).references(
      () => skillLevels.code,
      { onDelete: "set null", onUpdate: "cascade" }
    ),
    partnerStudentId: uuid("partner_student_id").references(() => students.id, {
      onDelete: "set null",
    }),
    partnerFirstName: varchar("partner_first_name", { length: 120 }),
    partnerLastName: varchar("partner_last_name", { length: 160 }),
    partnerEmail: varchar("partner_email", { length: 255 }),
    partnerPhone: varchar("partner_phone", { length: 32 }),
    partnerIsMinor: boolean("partner_is_minor").default(false).notNull(),
    partnerGuardianName: varchar("partner_guardian_name", { length: 120 }),
    partnerGuardianEmail: varchar("partner_guardian_email", { length: 255 }),
    partnerGuardianPhone: varchar("partner_guardian_phone", { length: 32 }),
    // pending (falta consentimiento; ocupa plaza) | confirmed | waitlist |
    // cancelled. Confirmada exige consentAt (CHECK en la migración).
    status: varchar("status", { length: 12 }).default("pending").notNull(),
    seed: smallint("seed"),
    consentAt: timestamp("consent_at", { withTimezone: true }),
    consentVersion: varchar("consent_version", { length: 20 }),
    // form (enlace público) | coach_declared | guardian_link
    consentMethod: varchar("consent_method", { length: 20 }),
    consentByUserId: uuid("consent_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    consentByName: varchar("consent_by_name", { length: 120 }),
    // Consentimiento de la pareja (dobles), por su propio representante.
    partnerConsentAt: timestamp("partner_consent_at", { withTimezone: true }),
    partnerConsentMethod: varchar("partner_consent_method", { length: 20 }),
    partnerConsentByUserId: uuid("partner_consent_by_user_id").references(
      () => users.id,
      { onDelete: "set null" }
    ),
    partnerConsentByName: varchar("partner_consent_by_name", { length: 120 }),
    // Externos: autorización de imagen (los alumnos la tienen en su ficha).
    imageConsentAt: timestamp("image_consent_at", { withTimezone: true }),
    partnerImageConsentAt: timestamp("partner_image_consent_at", {
      withTimezone: true,
    }),
    // Para que quien se inscribe por enlace pueda cancelar desde el correo.
    cancelToken: varchar("cancel_token", { length: 64 }),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("tournament_entries_tournament_status_idx").on(
      t.tournamentId,
      t.status,
      t.createdAt
    ),
    uniqueIndex("tournament_entries_cancel_token_uniq").on(t.cancelToken),
    uniqueIndex("tournament_entries_student_uniq")
      .on(t.tournamentId, t.studentId)
      .where(sql`student_id IS NOT NULL AND status <> 'cancelled'`),
    uniqueIndex("tournament_entries_partner_student_uniq")
      .on(t.tournamentId, t.partnerStudentId)
      .where(sql`partner_student_id IS NOT NULL AND status <> 'cancelled'`),
    uniqueIndex("tournament_entries_email_uniq")
      .on(t.tournamentId, sql`lower(${t.email})`)
      .where(
        sql`email IS NOT NULL AND source <> 'school' AND status <> 'cancelled'`
      ),
    uniqueIndex("tournament_entries_phone_uniq")
      .on(t.tournamentId, t.phone)
      .where(
        sql`phone IS NOT NULL AND source <> 'school' AND status <> 'cancelled'`
      ),
  ]
);

// Partidos. Eliminatoria: round 1 = primera ronda, position = orden en la
// ronda; el ganador pasa a nextMatchId por el lado nextSlot. Liguilla:
// round = jornada. score: MatchScore de lib/tournaments/score.ts.
export const tournamentMatches = pgTable(
  "tournament_matches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tournamentId: uuid("tournament_id")
      .references(() => tournaments.id, { onDelete: "cascade" })
      .notNull(),
    round: smallint("round").notNull(),
    position: smallint("position").notNull(),
    groupLabel: varchar("group_label", { length: 10 }),
    entryAId: uuid("entry_a_id").references(() => tournamentEntries.id, {
      onDelete: "set null",
    }),
    entryBId: uuid("entry_b_id").references(() => tournamentEntries.id, {
      onDelete: "set null",
    }),
    score: jsonb("score").$type<MatchScore>(),
    resultType: varchar("result_type", { length: 12 }), // normal | walkover | retired
    winnerEntryId: uuid("winner_entry_id").references(
      () => tournamentEntries.id,
      { onDelete: "set null" }
    ),
    status: varchar("status", { length: 12 }).default("pending").notNull(), // pending | played | bye
    nextMatchId: uuid("next_match_id").references(
      (): AnyPgColumn => tournamentMatches.id,
      { onDelete: "set null" }
    ),
    nextSlot: varchar("next_slot", { length: 1 }), // a | b
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    courtLabel: varchar("court_label", { length: 60 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    uniqueIndex("tournament_matches_slot_uniq").on(
      t.tournamentId,
      t.round,
      t.position
    ),
  ]
);

// Noticias del torneo (migración 0107): del organizador o del club, sin datos
// de inscritos. publishedAt nulo = borrador.
export const tournamentNews = pgTable(
  "tournament_news",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tournamentId: uuid("tournament_id")
      .references(() => tournaments.id, { onDelete: "cascade" })
      .notNull(),
    authorType: varchar("author_type", { length: 10 }).notNull(), // organizer | club
    authorUserId: uuid("author_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    authorName: varchar("author_name", { length: 160 }).notNull(),
    title: varchar("title", { length: 160 }).notNull(),
    body: text("body").notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("tournament_news_tournament_idx").on(t.tournamentId, t.publishedAt),
  ]
);

// Fotos del torneo: archivo en el bucket privado tournament-media (URLs
// firmadas de corta vida).
export const tournamentPhotos = pgTable(
  "tournament_photos",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tournamentId: uuid("tournament_id")
      .references(() => tournaments.id, { onDelete: "cascade" })
      .notNull(),
    storagePath: text("storage_path").notNull(),
    caption: varchar("caption", { length: 200 }),
    width: integer("width"),
    height: integer("height"),
    published: boolean("published").default(false).notNull(),
    uploadedBy: uuid("uploaded_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index("tournament_photos_tournament_idx").on(t.tournamentId, t.createdAt),
  ]
);

// Personas etiquetadas en una foto (inscripción + lado).
export const tournamentPhotoTags = pgTable(
  "tournament_photo_tags",
  {
    photoId: uuid("photo_id")
      .references(() => tournamentPhotos.id, { onDelete: "cascade" })
      .notNull(),
    entryId: uuid("entry_id")
      .references(() => tournamentEntries.id, { onDelete: "cascade" })
      .notNull(),
    side: varchar("side", { length: 10 }).notNull(), // player | partner
  },
  (t) => [
    primaryKey({
      name: "tournament_photo_tags_pk",
      columns: [t.photoId, t.entryId, t.side],
    }),
  ]
);

// Mis partidos (migración 0115_player_matches): registro privado de la
// actividad del jugador. Solo lo ve y edita su dueño; el club no lo ve. Los
// datos del rival son de terceros: nunca en listados públicos ni en la API
// de otros usuarios. Validación en lib/matches/validation.ts.
export const matchTypeEnum = pgEnum("match_type", [
  // Orden de la base tras 0117_match_types. "partido_oficial" sin uso.
  "torneo_federado",
  "partido_oficial",
  "torneo_no_federado",
  "entrenamiento",
]);

export const matches = pgTable(
  "matches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    matchType: matchTypeEnum("match_type").notNull(),
    matchDate: date("match_date").notNull(),
    tournamentUrl: text("tournament_url"),
    rivalFirstName: text("rival_first_name"),
    rivalLastName: text("rival_last_name"),
    rivalLicense: text("rival_license"),
    finalResult: text("final_result"),
    // Nombre del torneo (opcional). Sale en el perfil público si el partido
    // se marca para mostrarse; el rival nunca.
    tournamentName: varchar("tournament_name", { length: 120 }),
    showOnProfile: boolean("show_on_profile").default(false).notNull(),
    // Ronda (palmarés público): código de lib/matches/rounds.ts; con "otra",
    // el texto libre de roundOther. Migración 0118_match_round.
    round: varchar("round", { length: 20 }),
    roundOther: varchar("round_other", { length: 60 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [index("matches_user_date_idx").on(t.userId, t.matchDate)]
);

// Perfil del jugador (migración 0116_player_profiles): independiente de su
// ficha de alumno en un club. Puede hacerse público (/j/<slug>); un menor no.
// birthDate nunca se publica: solo sirve para la categoría
// (lib/players/category.ts). La foto es la de la cuenta (users.image) si
// showPhoto está activado.
export const playerProfiles = pgTable(
  "player_profiles",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    firstName: varchar("first_name", { length: 80 }).notNull(),
    lastName: varchar("last_name", { length: 120 }).notNull(),
    birthDate: date("birth_date"),
    showPhoto: boolean("show_photo").default(false).notNull(),
    // "gallery:<id>" (dibujo de la galería) o URL pública de una foto.
    avatar: text("avatar"),
    clubName: varchar("club_name", { length: 120 }),
    dominantHand: varchar("dominant_hand", { length: 10 }), // "right" | "left"
    favoriteShot: varchar("favorite_shot", { length: 20 }),
    startedAge: smallint("started_age"),
    favoritePlayer: varchar("favorite_player", { length: 80 }),
    birthPlace: varchar("birth_place", { length: 120 }),
    isPublic: boolean("is_public").default(false).notNull(),
    slug: varchar("slug", { length: 80 }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex("player_profiles_slug_uniq").on(t.slug)]
);

/** Tareas personales del jugador («Mis tareas»); solo las ve su dueño. */
export const playerTasks = pgTable(
  "player_tasks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .references(() => users.id, { onDelete: "cascade" })
      .notNull(),
    title: varchar("title", { length: 255 }).notNull(),
    description: text("description"),
    dueDate: date("due_date", { mode: "string" }),
    doneAt: timestamp("done_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index("player_tasks_user_idx").on(t.userId, t.dueDate)]
);

/**
 * Consultas del formulario de dudas del Centro de ayuda (monitores, clubes,
 * jugadores y zona general). Solo las ve el administrador.
 */
export const supportInquiries = pgTable(
  "support_inquiries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    /** monitor | club | jugador | general */
    audience: varchar("audience", { length: 20 }).notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    email: varchar("email", { length: 255 }).notNull(),
    message: text("message").notNull(),
    /** Cuenta que la envió, si tenía sesión iniciada. */
    userId: uuid("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    handledAt: timestamp("handled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index("support_inquiries_created_idx").on(t.createdAt)]
);
