"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  Circle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Plus,
} from "lucide-react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SessionDateDialog,
  type DialogResult,
} from "@/components/app/session-date-dialog";
import {
  EventDialog,
  type CalendarEventData,
} from "@/components/app/event-dialog";
import { HolidayDialog } from "@/components/app/holiday-dialog";
import { TaskDialog } from "@/components/app/task-dialog";
import type { ManagementTaskData } from "@/lib/management-tasks";
import { DayAgenda } from "@/components/app/day-agenda";
import {
  holidayAppliesTo,
  type CalendarHolidayData,
} from "@/lib/calendar/holidays";
import { retitleForDate } from "@/lib/sessions/retitle";
import { useTouchDragSessions } from "@/lib/hooks/use-touch-drag-sessions";
import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";
import { useLocale } from "next-intl";
import { useTerm } from "@/lib/i18n-terms";

interface SessionData {
  id: string;
  title: string;
  scheduledAt: string;
  durationMinutes: number;
  userId?: string;
  groupId?: string | null;
  /** Monitor que la imparte, solo cuando no es el usuario actual
   * (compartida vía club). */
  authorName?: string | null;
  /** Puede moverla (la creó, la imparte o es el gestor del club). */
  canEdit?: boolean;
  /** Monitor que la imparte, para el filtro por monitor. */
  coachId?: string | null;
  coachName?: string | null;
}

interface CalendarClientProps {
  sessions: SessionData[];
  events?: CalendarEventData[];
  holidays?: CalendarHolidayData[];
  /** Grupos del espacio actual, para limitar un festivo a un grupo. */
  groups?: { id: string; name: string }[];
  /** Id del usuario actual — una sesión/evento de otro monitor (compartido
   * vía club) no se puede arrastrar ni editar desde aquí, solo abrir. */
  currentUserId?: string;
  /** Modo gestión: el calendario del club más las tareas y eventos del gestor. */
  management?: boolean;
  /** Tareas del Modo gestión (solo con `management`). */
  tasks?: ManagementTaskData[];
  /** Monitores del club, para elegir responsable de una tarea. */
  coaches?: { id: string; name: string }[];
  /** Torneos que ocupan pistas: un elemento por cada día del torneo. */
  tournaments?: {
    id: string;
    name: string;
    startDate: string;
    endDate: string | null;
    draft: boolean;
    places: string[];
  }[];
  /** Monitor elegido de entrada (?monitor= en la dirección). */
  initialMonitor?: string | null;
}

/** Tipos de elemento que se pueden mostrar u ocultar. */
type ItemType = "sessions" | "events" | "tournaments" | "tasks" | "holidays";

const TYPE_LABELS: Record<ItemType, string> = {
  sessions: "Sesiones",
  events: "Eventos",
  tournaments: "Torneos",
  tasks: "Tareas",
  holidays: "Festivos",
};

/** Punto de color de cada tipo (el mismo que en el calendario). */
const TYPE_DOT: Record<ItemType, string> = {
  sessions: "bg-[#050505] ring-1 ring-white dark:bg-white dark:ring-[#050505]",
  events: "bg-[#2563eb]",
  tournaments: "bg-[#d6f04a]",
  tasks: "bg-[#b45309]",
  holidays: "bg-[#e11d48]",
};

const ALL_TYPES: ItemType[] = [
  "sessions",
  "events",
  "tournaments",
  "tasks",
  "holidays",
];
const TYPES_STORAGE_KEY = "tp-calendar-types";

/** Qué calendario se ve en el Modo gestión. */
type Scope = "club" | "gestion" | "both";

const SCOPE_LABELS: Record<Scope, string> = {
  club: "Calendario del club",
  gestion: "Calendario de gestión",
  both: "Ambos",
};

type DayItem =
  | { kind: "session"; time: Date; session: SessionData }
  | { kind: "event"; time: Date; event: CalendarEventData };

type ViewMode = "day" | "week" | "month" | "year";

const VIEW_LABELS: Record<ViewMode, string> = {
  day: "Día",
  week: "Semana",
  month: "Mes",
  year: "Año",
};

const DAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const MONTHS = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

/** Azul: evento del club. Violeta: evento de gestión. Ámbar: tarea. Lima: torneo. */
function eventColor(event: CalendarEventData) {
  if (event.tournamentId)
    return "bg-[#d6f04a]/45 text-[#3d4a00] hover:bg-[#d6f04a] hover:text-black dark:bg-[#d6f04a]/20 dark:text-[#d6f04a] dark:hover:text-black";
  if (event.taskId)
    return "bg-[#b45309]/15 text-[#92400e] hover:bg-[#b45309] hover:text-white dark:text-[#fbbf77]";
  if (event.management)
    return "bg-[#7c3aed]/15 text-[#6d28d9] hover:bg-[#7c3aed] hover:text-white dark:text-[#c4b5fd]";
  return "bg-[#2563eb]/15 text-[#1d4ed8] hover:bg-[#2563eb] hover:text-white dark:text-[#93b9ff]";
}

function getDaysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfMonth(year: number, month: number) {
  // 0=Sun, adjust to Mon-start: Mon=0 ... Sun=6
  const day = new Date(year, month, 1).getDay();
  return (day + 6) % 7;
}

function pad2(n: number) {
  return n.toString().padStart(2, "0");
}

function dateKey(d: Date) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function addDays(d: Date, n: number) {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + n);
  return copy;
}

function startOfWeek(d: Date) {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = (copy.getDay() + 6) % 7; // Mon=0 ... Sun=6
  copy.setDate(copy.getDate() - dow);
  return copy;
}

function isSameDate(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function formatDayTitle(d: Date, loc: string = "es-ES") {
  const s = new Intl.DateTimeFormat(loc, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(d);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function CalendarClient({
  sessions: initialSessions,
  events: initialEvents = [],
  holidays: initialHolidays = [],
  groups = [],
  currentUserId,
  management = false,
  tasks: initialTasks = [],
  tournaments = [],
  coaches = [],
  initialMonitor = null,
}: CalendarClientProps) {
  const tx = useTranslations("ui.s_calendar_calendarclient");
  const term = useTerm();
  const intlLocale = useLocale() === "en" ? "en-GB" : "es-ES";
  const router = useRouter();
  const today = new Date();
  const todayMidnight = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );
  const [sessions, setSessions] = useState(initialSessions);
  const [events, setEvents] = useState(initialEvents);
  const [holidays, setHolidays] = useState(initialHolidays);
  const [toDelete, setToDelete] = useState<SessionData | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{
    mode: "move" | "duplicate";
    session: SessionData;
  } | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [view, setView] = useState<ViewMode>("month");
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [focusDate, setFocusDate] = useState<Date>(todayMidnight);

  // Eventos (zona azul del calendario, distintos de las sesiones)
  const [eventDialog, setEventDialog] = useState<{
    event: CalendarEventData | null;
  } | null>(null);
  const [eventToDelete, setEventToDelete] = useState<CalendarEventData | null>(
    null
  );
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);
  const [eventError, setEventError] = useState<string | null>(null);

  // Festivos (zona rosa del calendario): rango de fechas, sin hora.
  const [holidayDialog, setHolidayDialog] = useState<{
    holiday: CalendarHolidayData | null;
  } | null>(null);
  const [holidayToDelete, setHolidayToDelete] =
    useState<CalendarHolidayData | null>(null);
  const [deletingHolidayId, setDeletingHolidayId] = useState<string | null>(
    null
  );
  const [holidayError, setHolidayError] = useState<string | null>(null);

  // Tareas de gestión (ámbar) y qué calendario se ve en el Modo gestión.
  const [tasks, setTasks] = useState(initialTasks);
  const [taskDialog, setTaskDialog] = useState<{
    task: ManagementTaskData | null;
    date?: string | null;
  } | null>(null);
  const [scope, setScope] = useState<Scope>("both");

  // Qué tipos se ven (se recuerda en este navegador) y de qué monitor.
  const [visibleTypes, setVisibleTypes] = useState<Set<ItemType>>(
    () => new Set(ALL_TYPES)
  );
  useEffect(() => {
    try {
      const saved = JSON.parse(
        localStorage.getItem(TYPES_STORAGE_KEY) ?? "null"
      ) as unknown;
      if (Array.isArray(saved)) {
        const valid = saved.filter((t): t is ItemType =>
          ALL_TYPES.includes(t as ItemType)
        );
        // eslint-disable-next-line react-hooks/set-state-in-effect -- preferencia guardada en el navegador
        setVisibleTypes(new Set(valid));
      }
    } catch {
      // Preferencia ilegible: se ven todos.
    }
  }, []);
  function toggleType(t: ItemType) {
    setVisibleTypes((prev) => {
      const next = new Set(prev);
      if (next.has(t)) next.delete(t);
      else next.add(t);
      try {
        localStorage.setItem(TYPES_STORAGE_KEY, JSON.stringify([...next]));
      } catch {
        // Sin almacenamiento: el filtro vale solo para esta visita.
      }
      return next;
    });
  }
  const show = (t: ItemType) => visibleTypes.has(t);

  // Monitores que imparten alguna de las sesiones cargadas ("Yo" primero).
  const sessionMonitors = Array.from(
    new Map(
      sessions
        .filter((s) => s.coachId)
        .map((s) => [s.coachId!, s.coachName ?? "Sin nombre"] as const)
    ),
    ([id, name]) => ({ id, name })
  ).sort((a, b) =>
    a.id === currentUserId
      ? -1
      : b.id === currentUserId
        ? 1
        : a.name.localeCompare(b.name, "es")
  );
  const [monitorFilter, setMonitorFilter] = useState<string | null>(
    initialMonitor
  );
  const activeMonitor = sessionMonitors.some((m) => m.id === monitorFilter)
    ? monitorFilter
    : null;

  // En el Modo gestión se puede ver solo el calendario del club (sesiones,
  // eventos del club y festivos), solo el de gestión (lo que el gestor
  // añade: eventos y tareas) o ambos. Fuera de gestión todo es del club.
  const showClub = !management || scope !== "gestion";
  const showGestion = management && scope !== "club";
  const scopedSessions =
    showClub && show("sessions")
      ? sessions.filter((s) => !activeMonitor || s.coachId === activeMonitor)
      : [];
  // Los festivos ocultos siguen marcando las sesiones que no se imparten.
  const scopedHolidays = showClub ? holidays : [];
  const taskEvents: CalendarEventData[] = tasks
    .filter((t) => t.dueDate)
    .map((t) => {
      const at = new Date(`${t.dueDate}T09:00:00`).toISOString();
      return {
        id: `task-${t.id}`,
        taskId: t.id,
        title: `${t.done ? "✓" : "☐"} ${t.title}`,
        description: t.description,
        startAt: at,
        endAt: at,
        userId: currentUserId,
        management: true,
        authorName: t.responsibleLabel,
      };
    });
  // Cada día del torneo, como evento de todo el día (es del club).
  const tournamentEvents: CalendarEventData[] = tournaments.flatMap((t) => {
    const out: CalendarEventData[] = [];
    const cursor = new Date(`${t.startDate}T00:00:00`);
    const last = new Date(`${t.endDate ?? t.startDate}T00:00:00`);
    for (let i = 0; i < 60 && cursor <= last; i++) {
      const at = cursor.toISOString();
      out.push({
        id: `tournament-${t.id}-${i}`,
        tournamentId: t.id,
        title: `${tx("tournamentPrefix")} · ${t.name}${t.draft ? ` (${tx("tournamentDraft")})` : ""}`,
        description: t.places.join(", ") || null,
        startAt: at,
        endAt: at,
        userId: currentUserId,
        authorName: null,
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    return out;
  });
  const scopedEvents = [
    ...(show("events")
      ? events.filter((e) => (e.management ? showGestion : showClub))
      : []),
    ...(showGestion && show("tasks") ? taskEvents : []),
    ...(showClub && show("tournaments") ? tournamentEvents : []),
  ];

  function openEvent(event: CalendarEventData) {
    if (event.tournamentId) {
      router.push(`/torneos/${event.tournamentId}`);
      return;
    }
    if (event.taskId) {
      setTaskDialog({ task: tasks.find((t) => t.id === event.taskId) ?? null });
    } else {
      setEventDialog({ event });
    }
  }

  function requestDeleteEvent(event: CalendarEventData) {
    // Las tareas se eliminan desde su diálogo; los torneos, desde su ficha.
    if (event.taskId || event.tournamentId) openEvent(event);
    else setEventToDelete(event);
  }

  function handleTaskSaved(saved: ManagementTaskData, jump = true) {
    setTasks((prev) =>
      prev.some((t) => t.id === saved.id)
        ? prev.map((t) => (t.id === saved.id ? saved : t))
        : [...prev, saved]
    );
    if (jump && saved.dueDate) {
      const d = new Date(`${saved.dueDate}T00:00:00`);
      setViewYear(d.getFullYear());
      setViewMonth(d.getMonth());
      setSelectedDay(d.getDate());
      setFocusDate(d);
    }
    router.refresh();
  }

  async function toggleTaskDone(task: ManagementTaskData) {
    const res = await fetch(`/api/management-tasks/${task.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: task.title,
        description: task.description,
        dueDate: task.dueDate,
        notifyEmail: task.notifyEmail,
        responsibleKind: task.responsibleKind,
        responsibleUserId: task.responsibleUserId,
        responsibleText: task.responsibleText,
        done: !task.done,
      }),
    });
    if (res.ok) {
      const json = (await res.json()) as { data: ManagementTaskData };
      handleTaskSaved(json.data, false);
    }
  }

  const daysInMonth = getDaysInMonth(viewYear, viewMonth);
  const firstDay = getFirstDayOfMonth(viewYear, viewMonth);
  const totalCells = Math.ceil((firstDay + daysInMonth) / 7) * 7;

  // Índices por día (clave AAAA-MM-DD) — cubren toda la ventana cargada,
  // no solo el mes visible, para poder alimentar las vistas de semana y
  // año sin volver a pedir datos al servidor.
  const sessionsByDateKey = new Map<string, SessionData[]>();
  for (const s of scopedSessions) {
    const k = dateKey(new Date(s.scheduledAt));
    if (!sessionsByDateKey.has(k)) sessionsByDateKey.set(k, []);
    sessionsByDateKey.get(k)!.push(s);
  }
  const eventsByDateKey = new Map<string, CalendarEventData[]>();
  for (const e of scopedEvents) {
    const k = dateKey(new Date(e.startAt));
    if (!eventsByDateKey.has(k)) eventsByDateKey.set(k, []);
    eventsByDateKey.get(k)!.push(e);
  }

  // Cada festivo se expande a sus días (con tope por si el rango es absurdo).
  const holidaysByDateKey = new Map<string, CalendarHolidayData[]>();
  for (const h of scopedHolidays) {
    const cursor = new Date(`${h.startDate}T00:00:00`);
    const last = new Date(`${h.endDate}T00:00:00`);
    for (let i = 0; i < 400 && cursor <= last; i++) {
      const k = dateKey(cursor);
      if (!holidaysByDateKey.has(k)) holidaysByDateKey.set(k, []);
      holidaysByDateKey.get(k)!.push(h);
      cursor.setDate(cursor.getDate() + 1);
    }
  }
  const groupNameById = new Map(groups.map((g) => [g.id, g.name]));

  function holidaysForDate(d: Date): CalendarHolidayData[] {
    if (!show("holidays")) return [];
    return holidaysByDateKey.get(dateKey(d)) ?? [];
  }

  /** La sesión cae en un festivo que le afecta: no se imparte (no se borra). */
  function isNotTaught(session: SessionData) {
    const k = dateKey(new Date(session.scheduledAt));
    return (holidaysByDateKey.get(k) ?? []).some((h) =>
      holidayAppliesTo(h, k, session.groupId)
    );
  }

  function sessionIdNotTaught(id: string) {
    const session = sessions.find((x) => x.id === id);
    return session ? isNotTaught(session) : false;
  }

  function holidayLabel(h: CalendarHolidayData) {
    const group = h.groupId ? groupNameById.get(h.groupId) : null;
    return group ? `${h.title} · ${group}` : h.title;
  }

  function itemsForDate(d: Date): DayItem[] {
    const k = dateKey(d);
    const daySessions = sessionsByDateKey.get(k) ?? [];
    const dayEvents = eventsByDateKey.get(k) ?? [];
    return [
      ...daySessions.map((session) => ({
        kind: "session" as const,
        time: new Date(session.scheduledAt),
        session,
      })),
      ...dayEvents.map((event) => ({
        kind: "event" as const,
        time: new Date(event.startAt),
        event,
      })),
    ].sort((a, b) => a.time.getTime() - b.time.getTime());
  }

  function switchView(next: ViewMode) {
    if (next === view) return;
    if ((next === "day" || next === "week") && view === "month") {
      setFocusDate(
        selectedDay !== null
          ? new Date(viewYear, viewMonth, selectedDay)
          : focusDate
      );
    }
    if (next === "month" && (view === "day" || view === "week")) {
      setViewYear(focusDate.getFullYear());
      setViewMonth(focusDate.getMonth());
      setSelectedDay(focusDate.getDate());
    }
    if (next === "year") {
      setViewYear(
        view === "day" || view === "week" ? focusDate.getFullYear() : viewYear
      );
    }
    setView(next);
  }

  function goToPrev() {
    if (view === "day") {
      setFocusDate((d) => addDays(d, -1));
      return;
    }
    if (view === "week") {
      setFocusDate((d) => addDays(d, -7));
      return;
    }
    if (view === "year") {
      setViewYear((y) => y - 1);
      return;
    }
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
    setSelectedDay(null);
  }

  function goToNext() {
    if (view === "day") {
      setFocusDate((d) => addDays(d, 1));
      return;
    }
    if (view === "week") {
      setFocusDate((d) => addDays(d, 7));
      return;
    }
    if (view === "year") {
      setViewYear((y) => y + 1);
      return;
    }
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
    setSelectedDay(null);
  }

  function goToToday() {
    setFocusDate(todayMidnight);
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    if (view === "month") setSelectedDay(today.getDate());
  }

  function headerLabel() {
    if (view === "day") return formatDayTitle(focusDate, intlLocale);
    if (view === "week") {
      const start = startOfWeek(focusDate);
      const end = addDays(start, 6);
      const sameMonth = start.getMonth() === end.getMonth();
      const startLabel = sameMonth
        ? `${start.getDate()}`
        : `${start.getDate()} ${term(MONTHS[start.getMonth()]).slice(0, 3)}`;
      return `${startLabel} – ${end.getDate()} ${term(MONTHS[end.getMonth()]).slice(0, 3)} ${end.getFullYear()}`;
    }
    if (view === "year") return `${viewYear}`;
    return `${term(MONTHS[viewMonth])} ${viewYear}`;
  }

  function handleEventSaved(saved: CalendarEventData) {
    setEvents((prev) => {
      const exists = prev.some((e) => e.id === saved.id);
      return exists
        ? prev.map((e) => (e.id === saved.id ? saved : e))
        : [...prev, saved];
    });
    const d = new Date(saved.startAt);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    setSelectedDay(d.getDate());
    setFocusDate(new Date(d.getFullYear(), d.getMonth(), d.getDate()));
    setEventError(null);
    router.refresh();
  }

  async function deleteEvent(event: CalendarEventData) {
    setDeletingEventId(event.id);
    setEventError(null);
    try {
      const res = await fetch(`/api/calendar-events/${event.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setEventError(tx("noSePudoEliminar"));
        return;
      }
      setEvents((prev) => prev.filter((e) => e.id !== event.id));
      router.refresh();
    } catch {
      setEventError(tx("errorDeRedIntentalo"));
    } finally {
      setDeletingEventId(null);
    }
  }

  function handleHolidaySaved(saved: CalendarHolidayData) {
    setHolidays((prev) => {
      const exists = prev.some((h) => h.id === saved.id);
      return exists
        ? prev.map((h) => (h.id === saved.id ? saved : h))
        : [...prev, saved];
    });
    const d = new Date(`${saved.startDate}T00:00:00`);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    setSelectedDay(d.getDate());
    setFocusDate(d);
    setHolidayError(null);
    router.refresh();
  }

  async function deleteHoliday(holiday: CalendarHolidayData) {
    setDeletingHolidayId(holiday.id);
    setHolidayError(null);
    try {
      const res = await fetch(`/api/calendar-holidays/${holiday.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setHolidayError(tx("noSePudoEliminar2"));
        return;
      }
      setHolidays((prev) => prev.filter((h) => h.id !== holiday.id));
      router.refresh();
    } catch {
      setHolidayError(tx("errorDeRedIntentalo"));
    } finally {
      setDeletingHolidayId(null);
    }
  }

  async function deleteSession(session: SessionData) {
    setDeletingId(session.id);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/sessions/${session.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setDeleteError(tx("noSePudoEliminar3"));
        return;
      }
      setSessions((prev) => prev.filter((s) => s.id !== session.id));
      router.refresh();
    } catch {
      setDeleteError(tx("errorDeRedIntentalo"));
    } finally {
      setDeletingId(null);
    }
  }

  // Arrastrar una sesión a otro día: conserva la hora y, si el nombre es un
  // código AAMMDD_Grupo, actualiza la fecha del nombre.
  async function moveSessionToDate(sessionId: string, target: Date) {
    const session = sessions.find((s) => s.id === sessionId);
    if (!session) return;
    const old = new Date(session.scheduledAt);
    if (isSameDate(old, target)) return;
    const withTime = new Date(
      target.getFullYear(),
      target.getMonth(),
      target.getDate(),
      old.getHours(),
      old.getMinutes()
    );
    const newTitle = retitleForDate(session.title, old, withTime);
    const previous = sessions;
    setActionError(null);
    setSessions((prev) =>
      prev.map((s) =>
        s.id === sessionId
          ? {
              ...s,
              scheduledAt: withTime.toISOString(),
              title: newTitle ?? s.title,
            }
          : s
      )
    );
    try {
      const res = await fetch(`/api/sessions/${sessionId}/schedule`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scheduledAt: withTime.toISOString(),
          ...(newTitle ? { title: newTitle } : {}),
        }),
      });
      if (!res.ok) throw new Error("failed");
      router.refresh();
    } catch {
      setSessions(previous);
      setActionError(tx("noSePudoMover"));
    }
  }

  // Arrastre con el dedo (móvil/tablet): pulsación larga sobre la sesión y
  // arrastrar a otro día. El ratón sigue usando el drag & drop nativo.
  useTouchDragSessions({
    onHover: setDragOverDate,
    onDrop: (id, key) => {
      const [y, m, d] = key.split("-").map(Number);
      void moveSessionToDate(id, new Date(y, m - 1, d));
    },
  });

  function handleDialogDone(result: DialogResult) {
    if (!dialog) return;
    const original = dialog.session;
    if (dialog.mode === "move") {
      setSessions((prev) =>
        prev.map((s) =>
          s.id === original.id
            ? { ...s, scheduledAt: result.scheduledAt, title: result.title }
            : s
        )
      );
    } else {
      setSessions((prev) => [
        ...prev,
        {
          id: result.id,
          title: result.title,
          scheduledAt: result.scheduledAt,
          durationMinutes: original.durationMinutes,
        },
      ]);
      const d = new Date(result.scheduledAt);
      setViewYear(d.getFullYear());
      setViewMonth(d.getMonth());
      setSelectedDay(d.getDate());
    }
    setActionError(null);
    router.refresh();
  }

  const selectedSessions =
    selectedDay !== null
      ? (sessionsByDateKey.get(
          dateKey(new Date(viewYear, viewMonth, selectedDay))
        ) ?? [])
      : [];
  const selectedDayItems: DayItem[] =
    selectedDay !== null
      ? itemsForDate(new Date(viewYear, viewMonth, selectedDay))
      : [];

  const focusDaySessions = sessionsByDateKey.get(dateKey(focusDate)) ?? [];
  const focusDayItems = itemsForDate(focusDate);

  const weekStart = startOfWeek(focusDate);
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  function defaultDateForNewEvent() {
    if (view === "day" || view === "week") {
      return new Date(
        focusDate.getFullYear(),
        focusDate.getMonth(),
        focusDate.getDate(),
        9,
        0
      );
    }
    if (selectedDay !== null)
      return new Date(viewYear, viewMonth, selectedDay, 9, 0);
    return new Date();
  }

  function pdfLabelFor(d: Date) {
    return `${MONTHS[d.getMonth()].toLowerCase()}-${d.getDate()}-${d.getFullYear()}`;
  }

  function renderMiniMonth(month: number) {
    const dim = getDaysInMonth(viewYear, month);
    const fd = getFirstDayOfMonth(viewYear, month);
    const cells = Math.ceil((fd + dim) / 7) * 7;
    return (
      <div
        key={month}
        className="rounded-2xl border border-[#050505]/10 bg-white p-3 dark:border-white/10 dark:bg-[#10100e]"
      >
        <button
          type="button"
          onClick={() => {
            setViewMonth(month);
            setSelectedDay(null);
            setView("month");
          }}
          className="mb-2 block w-full text-center text-xs font-black uppercase text-foreground/70 hover:text-brand"
        >
          {term(MONTHS[month])}
        </button>
        <div className="grid grid-cols-7 gap-y-1">
          {Array.from({ length: cells }).map((_, idx) => {
            const dayNum = idx - fd + 1;
            const isValid = dayNum >= 1 && dayNum <= dim;
            if (!isValid) return <div key={idx} />;
            const d = new Date(viewYear, month, dayNum);
            const key = dateKey(d);
            const hasItems =
              sessionsByDateKey.has(key) || eventsByDateKey.has(key);
            const isHoliday = show("holidays") && holidaysByDateKey.has(key);
            const isToday = isSameDate(d, todayMidnight);
            return (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setFocusDate(d);
                  setView("day");
                }}
                className="mx-auto flex flex-col items-center justify-center py-0.5"
              >
                <span
                  className={cn(
                    "flex size-6 items-center justify-center rounded-full text-[10px] font-bold",
                    isToday
                      ? "bg-brand text-brand-foreground"
                      : isHoliday
                        ? "bg-[#e11d48]/15 text-[#be123c] dark:text-[#fda4af]"
                        : "text-foreground/70 hover:bg-muted"
                  )}
                >
                  {dayNum}
                </span>
                <span
                  className={cn(
                    "mt-0.5 size-1 rounded-full",
                    hasItems && !isToday ? "bg-brand" : "bg-transparent"
                  )}
                />
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  const chip = (active: boolean) =>
    cn(
      "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold transition-colors",
      active
        ? "bg-[#050505] text-white dark:bg-[#D6FF38] dark:text-[#050505]"
        : "text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground"
    );
  const typeOptions = ALL_TYPES.filter((t) => t !== "tasks" || management);

  return (
    <div className="space-y-6">
      <div className="space-y-2 rounded-lg border border-[#050505]/10 bg-white p-2 dark:border-white/10 dark:bg-white/[0.045]">
        <div
          role="group"
          aria-label="Qué mostrar en el calendario"
          className="flex flex-wrap items-center gap-2"
        >
          <span className="pl-2 text-[11px] font-bold uppercase tracking-wide text-foreground/60">
            Mostrar
          </span>
          {typeOptions.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={show(t)}
              onClick={() => toggleType(t)}
              className={cn(
                chip(show(t)),
                !show(t) && "line-through decoration-foreground/40"
              )}
            >
              <span
                aria-hidden
                className={cn("size-2 rounded-full", TYPE_DOT[t])}
              />
              {term(TYPE_LABELS[t])}
            </button>
          ))}
        </div>
        {show("sessions") && sessionMonitors.length > 1 && (
          <div
            role="group"
            aria-label="Sesiones por monitor"
            className="flex flex-wrap items-center gap-2 border-t border-[#050505]/10 pt-2 dark:border-white/10"
          >
            <span className="pl-2 text-[11px] font-bold uppercase tracking-wide text-foreground/60">
              Sesiones de
            </span>
            <button
              type="button"
              aria-pressed={!activeMonitor}
              onClick={() => setMonitorFilter(null)}
              className={chip(!activeMonitor)}
            >
              Todos los monitores
            </button>
            {sessionMonitors.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={activeMonitor === m.id}
                onClick={() =>
                  setMonitorFilter(activeMonitor === m.id ? null : m.id)
                }
                className={chip(activeMonitor === m.id)}
              >
                {m.name}
              </button>
            ))}
          </div>
        )}
      </div>
      {management && (
        <>
          <div
            role="group"
            aria-label={tx("queCalendarioVer")}
            className="flex flex-wrap items-center gap-2 rounded-lg border border-[#050505]/10 bg-white p-2 dark:border-white/10 dark:bg-white/[0.045]"
          >
            <span className="pl-2 text-[11px] font-bold uppercase tracking-wide text-foreground/60">
              {tx("ver")}
            </span>
            {(["club", "gestion", "both"] as const).map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={scope === s}
                onClick={() => setScope(s)}
                className={cn(
                  "inline-flex h-8 items-center rounded-full px-3 text-[13px] font-semibold transition-colors",
                  scope === s
                    ? "bg-[#050505] text-white dark:bg-[#D6FF38] dark:text-[#050505]"
                    : "text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground"
                )}
              >
                {term(SCOPE_LABELS[s])}
              </button>
            ))}
          </div>

          <section className="tp-panel space-y-3 p-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-black uppercase tracking-wide text-foreground/70">
                {tx("tareasDeGestion")}
              </h2>
              <button
                type="button"
                onClick={() => setTaskDialog({ task: null })}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#b45309] px-3.5 text-[13px] font-black text-white transition-colors hover:bg-[#92400e]"
              >
                <Plus className="size-3.5" />
                {tx("nuevaTarea")}
              </button>
            </div>
            {tasks.length === 0 ? (
              <p className="text-sm text-foreground/60">
                {tx("aunNoHayTareas")}
              </p>
            ) : (
              <ul className="divide-y divide-[#050505]/10 dark:divide-white/10">
                {[...tasks]
                  .sort(
                    (a, b) =>
                      Number(a.done) - Number(b.done) ||
                      (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999")
                  )
                  .map((t) => (
                    <li key={t.id} className="flex items-center gap-3 py-2">
                      <button
                        type="button"
                        onClick={() => void toggleTaskDone(t)}
                        aria-label={
                          t.done
                            ? tx("marcarComoPendiente")
                            : tx("marcarComoHecha")
                        }
                        className="shrink-0 text-[#b45309]"
                      >
                        {t.done ? (
                          <CheckCircle2 className="size-5" />
                        ) : (
                          <Circle className="size-5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setTaskDialog({ task: t })}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p
                          className={cn(
                            "truncate text-sm font-bold text-foreground",
                            t.done && "line-through opacity-55"
                          )}
                        >
                          {t.title}
                        </p>
                        <p className="truncate text-xs text-foreground/60">
                          {t.dueDate
                            ? new Intl.DateTimeFormat(intlLocale, {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                              }).format(new Date(`${t.dueDate}T00:00:00`))
                            : "Sin fecha"}
                          {" · "}
                          {t.responsibleLabel}
                          {t.notifyEmail ? tx("avisoPorCorreo") : ""}
                        </p>
                      </button>
                    </li>
                  ))}
              </ul>
            )}
          </section>
        </>
      )}

      {/* Calendar header */}
      <div className="tp-panel flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <div className="flex items-center justify-between gap-3 sm:justify-start">
          <button
            onClick={goToPrev}
            className="flex size-10 items-center justify-center rounded-full border border-[#050505]/10 bg-white transition-colors hover:bg-brand dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-brand dark:hover:text-brand-foreground"
            aria-label={tx("anterior")}
          >
            <ChevronLeft className="size-4" />
          </button>
          <h2 className="min-w-0 flex-1 text-center text-xl font-black capitalize text-foreground sm:min-w-[220px] sm:flex-none">
            {headerLabel()}
          </h2>
          <button
            onClick={goToNext}
            className="flex size-10 items-center justify-center rounded-full border border-[#050505]/10 bg-white transition-colors hover:bg-brand dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-brand dark:hover:text-brand-foreground"
            aria-label={tx("siguiente")}
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <div className="inline-flex rounded-full border border-[#050505]/10 bg-[#F4F4F1] p-1 dark:border-white/10 dark:bg-white/[0.04]">
            {(["day", "week", "month", "year"] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => switchView(v)}
                className={cn(
                  "rounded-full px-3 py-1.5 text-xs font-black transition-colors",
                  view === v
                    ? "bg-brand text-brand-foreground"
                    : "text-foreground/60 hover:text-foreground"
                )}
              >
                {term(VIEW_LABELS[v])}
              </button>
            ))}
          </div>
          <button
            onClick={goToToday}
            className="h-10 rounded-full border border-[#050505]/10 bg-white px-4 text-sm font-black text-foreground/62 transition-colors hover:bg-muted hover:text-foreground dark:border-white/10 dark:bg-white/[0.04]"
          >
            {tx("hoy")}
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  aria-label={tx("anadir")}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-brand px-4 text-sm font-black text-brand-foreground transition-colors hover:bg-brand/90"
                />
              }
            >
              <Plus className="size-3.5" />
              <span className="hidden sm:inline">{tx("anadir")}</span>
              <ChevronDown className="size-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem render={<Link href="/sessions/new" />}>
                <ClipboardList className="size-4" />
                {tx("nuevaSesion")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setEventDialog({ event: null })}>
                <CalendarDays className="size-4 text-[#2563eb]" />
                {tx("nuevoEvento")}
              </DropdownMenuItem>
              {management && (
                <DropdownMenuItem
                  onClick={() =>
                    setTaskDialog({
                      task: null,
                      date: dateKey(defaultDateForNewEvent()),
                    })
                  }
                >
                  <CheckCircle2 className="size-4 text-[#b45309]" />
                  {tx("nuevaTarea")}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                onClick={() => setHolidayDialog({ holiday: null })}
              >
                <CalendarOff className="size-4 text-[#e11d48]" />
                {tx("nuevoFestivo")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Vista mensual */}
      {view === "month" && (
        <>
          <div className="overflow-x-auto rounded-[28px] border border-[#050505]/10 bg-white shadow-[0_24px_80px_-60px_rgba(5,5,5,0.7)] dark:border-white/10 dark:bg-[#10100e]">
            <div className="min-w-[640px]">
              <div className="grid grid-cols-7 border-b border-[#050505]/10 bg-[#F4F4F1] dark:border-white/10 dark:bg-white/[0.04]">
                {DAYS.map((d) => (
                  <div
                    key={d}
                    className="py-3 text-center text-xs font-black uppercase text-foreground/60"
                  >
                    {term(d)}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7">
                {Array.from({ length: totalCells }).map((_, idx) => {
                  const dayNum = idx - firstDay + 1;
                  const isValid = dayNum >= 1 && dayNum <= daysInMonth;
                  const cellDate = isValid
                    ? new Date(viewYear, viewMonth, dayNum)
                    : null;
                  const cellKey = cellDate ? dateKey(cellDate) : null;
                  const isToday =
                    isValid && cellDate && isSameDate(cellDate, todayMidnight);
                  const isPast =
                    isValid && cellDate !== null && cellDate < todayMidnight;
                  const isSelected = isValid && selectedDay === dayNum;
                  const daySessions =
                    isValid && cellKey
                      ? (sessionsByDateKey.get(cellKey) ?? [])
                      : [];
                  const dayItems: DayItem[] = cellDate
                    ? itemsForDate(cellDate)
                    : [];
                  const hasSessions = daySessions.length > 0;
                  const hasItems = dayItems.length > 0;
                  const dayHolidays = cellDate ? holidaysForDate(cellDate) : [];
                  const hasHoliday = dayHolidays.length > 0;

                  return (
                    <div
                      key={idx}
                      data-drop-date={isValid ? cellKey : undefined}
                      onClick={() => {
                        if (!isValid) return;
                        const next = dayNum === selectedDay ? null : dayNum;
                        setSelectedDay(next);
                        if (next !== null)
                          setFocusDate(new Date(viewYear, viewMonth, next));
                      }}
                      onDragOver={(e) => {
                        if (!isValid || !cellKey) return;
                        e.preventDefault();
                        e.dataTransfer.dropEffect = "move";
                        if (dragOverDate !== cellKey) setDragOverDate(cellKey);
                      }}
                      onDragLeave={() => {
                        if (dragOverDate === cellKey) setDragOverDate(null);
                      }}
                      onDrop={(e) => {
                        if (!isValid || !cellDate) return;
                        e.preventDefault();
                        setDragOverDate(null);
                        const id = e.dataTransfer.getData("text/plain");
                        if (id) void moveSessionToDate(id, cellDate);
                      }}
                      className={cn(
                        isValid &&
                          dragOverDate === cellKey &&
                          "ring-2 ring-inset ring-brand bg-brand/15",
                        "min-h-[78px] border-b border-r border-[#050505]/10 p-2 transition-colors last-of-type:border-r-0 dark:border-white/10 sm:min-h-[108px]",
                        isValid ? "cursor-pointer" : "cursor-default",
                        !isValid && "bg-[#F4F4F1]/70 dark:bg-white/[0.025]",
                        isValid &&
                          hasHoliday &&
                          !isSelected &&
                          "bg-[#e11d48]/[0.06]",
                        isValid && isPast && !isSelected && "opacity-50",
                        isSelected && "bg-brand/15",
                        isValid &&
                          !isSelected &&
                          "hover:bg-[#F4F4F1] dark:hover:bg-white/[0.04]",
                        idx >= totalCells - 7 && "border-b-0"
                      )}
                    >
                      {isValid && (
                        <>
                          <div className="flex items-center justify-between">
                            <span
                              className={cn(
                                "flex size-8 items-center justify-center rounded-full text-sm font-black",
                                isToday && "bg-brand text-brand-foreground",
                                !isToday && "text-foreground"
                              )}
                            >
                              {dayNum}
                            </span>
                            {hasItems && !isToday && (
                              <span
                                className={cn(
                                  "size-1.5 rounded-full",
                                  hasSessions ? "bg-brand" : "bg-[#2563eb]"
                                )}
                              />
                            )}
                          </div>
                          {(hasItems || hasHoliday) && (
                            <div className="mt-1 space-y-0.5">
                              {dayHolidays.slice(0, 1).map((h) => (
                                <div
                                  key={`h-${h.id}`}
                                  title={holidayLabel(h)}
                                  className="truncate rounded-full bg-[#e11d48]/15 px-1.5 py-0.5 text-[10px] font-bold leading-tight text-[#be123c] dark:text-[#fda4af]"
                                >
                                  {holidayLabel(h)}
                                </div>
                              ))}
                              {dayHolidays.length > 1 && (
                                <div className="px-1.5 text-[10px] text-[#be123c] dark:text-[#fda4af]">
                                  {tx("v1FestivoV2", {
                                    v1: dayHolidays.length - 1,
                                    v2: dayHolidays.length - 1 !== 1 ? "s" : "",
                                  })}
                                </div>
                              )}
                              {dayItems.slice(0, 2).map((item) =>
                                item.kind === "session" ? (
                                  <Link
                                    key={`s-${item.session.id}`}
                                    href={`/sessions/${item.session.id}`}
                                    draggable={
                                      !currentUserId || !!item.session.canEdit
                                    }
                                    data-session-drag-id={
                                      !currentUserId || !!item.session.canEdit
                                        ? item.session.id
                                        : undefined
                                    }
                                    onDragStart={(e) => {
                                      if (
                                        currentUserId &&
                                        !item.session.canEdit
                                      ) {
                                        e.preventDefault();
                                        return;
                                      }
                                      e.dataTransfer.setData(
                                        "text/plain",
                                        item.session.id
                                      );
                                      e.dataTransfer.effectAllowed = "move";
                                    }}
                                    onDragEnd={() => setDragOverDate(null)}
                                    onClick={(e) => e.stopPropagation()}
                                    title={
                                      item.session.authorName
                                        ? `${item.session.title} · ${item.session.authorName}`
                                        : item.session.title
                                    }
                                    className={cn(
                                      "block select-none truncate rounded-full bg-brand/20 px-1.5 py-0.5 [-webkit-touch-callout:none] text-[10px] font-bold leading-tight text-foreground transition-colors hover:bg-brand hover:text-brand-foreground",
                                      isNotTaught(item.session) &&
                                        "line-through opacity-60"
                                    )}
                                  >
                                    {item.session.title}
                                    {item.session.authorName && (
                                      <span className="opacity-60">
                                        {" "}
                                        · {item.session.authorName}
                                      </span>
                                    )}
                                  </Link>
                                ) : (
                                  <button
                                    key={`e-${item.event.id}`}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (
                                        currentUserId &&
                                        item.event.userId !== currentUserId
                                      )
                                        return;
                                      openEvent(item.event);
                                    }}
                                    title={
                                      item.event.authorName
                                        ? `${item.event.title} · ${item.event.authorName}`
                                        : item.event.title
                                    }
                                    className={cn(
                                      "block w-full truncate rounded-full px-1.5 py-0.5 text-left text-[10px] font-bold leading-tight transition-colors",
                                      eventColor(item.event)
                                    )}
                                  >
                                    {item.event.title}
                                    {item.event.authorName && (
                                      <span className="opacity-60">
                                        {" "}
                                        · {item.event.authorName}
                                      </span>
                                    )}
                                  </button>
                                )
                              )}
                              {dayItems.length > 2 && (
                                <div className="text-[10px] text-muted-foreground px-1.5">
                                  {tx("v1Mas", { v1: dayItems.length - 2 })}
                                </div>
                              )}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {selectedDay !== null && (
            <DayAgenda
              title={`${term(MONTHS[viewMonth])} ${selectedDay}`}
              items={selectedDayItems}
              sessionsForPdf={selectedSessions}
              pdfDayLabel={pdfLabelFor(
                new Date(viewYear, viewMonth, selectedDay)
              )}
              onAddEvent={() => setEventDialog({ event: null })}
              onMoveSession={(s) => setDialog({ mode: "move", session: s })}
              onDuplicateSession={(s) =>
                setDialog({ mode: "duplicate", session: s })
              }
              onDeleteSession={(s) => setToDelete(s)}
              deletingSessionId={deletingId}
              onEditEvent={openEvent}
              onDeleteEvent={requestDeleteEvent}
              deletingEventId={deletingEventId}
              deleteError={deleteError}
              eventError={eventError}
              holidays={holidaysForDate(
                new Date(viewYear, viewMonth, selectedDay)
              )}
              holidayLabel={holidayLabel}
              isSessionNotTaught={sessionIdNotTaught}
              onAddHoliday={() => setHolidayDialog({ holiday: null })}
              onEditHoliday={(h) => setHolidayDialog({ holiday: h })}
              onDeleteHoliday={(h) => setHolidayToDelete(h)}
              deletingHolidayId={deletingHolidayId}
              holidayError={holidayError}
            />
          )}
        </>
      )}

      {/* Vista diaria */}
      {view === "day" && (
        <DayAgenda
          title={formatDayTitle(focusDate, intlLocale)}
          items={focusDayItems}
          sessionsForPdf={focusDaySessions}
          pdfDayLabel={pdfLabelFor(focusDate)}
          onAddEvent={() => setEventDialog({ event: null })}
          onMoveSession={(s) => setDialog({ mode: "move", session: s })}
          onDuplicateSession={(s) =>
            setDialog({ mode: "duplicate", session: s })
          }
          onDeleteSession={(s) => setToDelete(s)}
          deletingSessionId={deletingId}
          onEditEvent={openEvent}
          onDeleteEvent={requestDeleteEvent}
          deletingEventId={deletingEventId}
          deleteError={deleteError}
          eventError={eventError}
          holidays={holidaysForDate(focusDate)}
          holidayLabel={holidayLabel}
          isSessionNotTaught={sessionIdNotTaught}
          onAddHoliday={() => setHolidayDialog({ holiday: null })}
          onEditHoliday={(h) => setHolidayDialog({ holiday: h })}
          onDeleteHoliday={(h) => setHolidayToDelete(h)}
          deletingHolidayId={deletingHolidayId}
          holidayError={holidayError}
        />
      )}

      {/* Vista semanal */}
      {view === "week" && (
        <div className="overflow-x-auto rounded-[28px] border border-[#050505]/10 bg-white shadow-[0_24px_80px_-60px_rgba(5,5,5,0.7)] dark:border-white/10 dark:bg-[#10100e]">
          <div className="grid min-w-[700px] grid-cols-7 divide-x divide-[#050505]/10 dark:divide-white/10">
            {weekDays.map((d) => {
              const key = dateKey(d);
              const items = itemsForDate(d);
              const isToday = isSameDate(d, todayMidnight);
              return (
                <div
                  key={key}
                  data-drop-date={key}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "move";
                    if (dragOverDate !== key) setDragOverDate(key);
                  }}
                  onDragLeave={() => {
                    if (dragOverDate === key) setDragOverDate(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverDate(null);
                    const id = e.dataTransfer.getData("text/plain");
                    if (id) void moveSessionToDate(id, d);
                  }}
                  className={cn(
                    "min-h-[160px] p-2 transition-colors",
                    dragOverDate === key &&
                      "ring-2 ring-inset ring-brand bg-brand/15"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setFocusDate(d);
                      setView("day");
                    }}
                    className="mb-2 flex w-full items-center justify-between gap-2 rounded-lg px-1 py-0.5 text-left hover:bg-muted"
                  >
                    <span className="text-[11px] font-black uppercase text-foreground/60">
                      {term(DAYS[(d.getDay() + 6) % 7])}
                    </span>
                    <span
                      className={cn(
                        "flex size-7 items-center justify-center rounded-full text-xs font-black",
                        isToday
                          ? "bg-brand text-brand-foreground"
                          : "text-foreground"
                      )}
                    >
                      {d.getDate()}
                    </span>
                  </button>
                  <div className="space-y-1">
                    {holidaysForDate(d).map((h) => (
                      <div
                        key={`h-${h.id}`}
                        title={holidayLabel(h)}
                        className="truncate rounded-full bg-[#e11d48]/15 px-2 py-1 text-[11px] font-bold leading-tight text-[#be123c] dark:text-[#fda4af]"
                      >
                        {holidayLabel(h)}
                      </div>
                    ))}
                    {items.map((item) =>
                      item.kind === "session" ? (
                        <Link
                          key={`s-${item.session.id}`}
                          href={`/sessions/${item.session.id}`}
                          draggable={!currentUserId || !!item.session.canEdit}
                          data-session-drag-id={
                            !currentUserId || !!item.session.canEdit
                              ? item.session.id
                              : undefined
                          }
                          onDragStart={(e) => {
                            if (currentUserId && !item.session.canEdit) {
                              e.preventDefault();
                              return;
                            }
                            e.dataTransfer.setData(
                              "text/plain",
                              item.session.id
                            );
                            e.dataTransfer.effectAllowed = "move";
                          }}
                          onDragEnd={() => setDragOverDate(null)}
                          title={
                            item.session.authorName
                              ? `${item.session.title} · ${item.session.authorName}`
                              : item.session.title
                          }
                          className={cn(
                            "block select-none truncate rounded-full bg-brand/20 px-2 py-1 [-webkit-touch-callout:none] text-[11px] font-bold leading-tight text-foreground transition-colors hover:bg-brand hover:text-brand-foreground",
                            isNotTaught(item.session) &&
                              "line-through opacity-60"
                          )}
                        >
                          {item.session.title}
                          {item.session.authorName && (
                            <span className="opacity-60">
                              {" "}
                              · {item.session.authorName}
                            </span>
                          )}
                        </Link>
                      ) : (
                        <button
                          key={`e-${item.event.id}`}
                          type="button"
                          onClick={() => {
                            if (
                              currentUserId &&
                              item.event.userId !== currentUserId
                            )
                              return;
                            openEvent(item.event);
                          }}
                          title={
                            item.event.authorName
                              ? `${item.event.title} · ${item.event.authorName}`
                              : item.event.title
                          }
                          className={cn(
                            "block w-full truncate rounded-full px-2 py-1 text-left text-[11px] font-bold leading-tight transition-colors",
                            eventColor(item.event)
                          )}
                        >
                          {item.event.title}
                          {item.event.authorName && (
                            <span className="opacity-60">
                              {" "}
                              · {item.event.authorName}
                            </span>
                          )}
                        </button>
                      )
                    )}
                    {items.length === 0 && holidaysForDate(d).length === 0 && (
                      <p className="px-1 text-[11px] text-muted-foreground">
                        —
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Vista anual */}
      {view === "year" && (
        <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 12 }).map((_, m) => renderMiniMonth(m))}
        </div>
      )}

      {actionError && (
        <p className="text-sm font-medium text-destructive">{actionError}</p>
      )}

      {dialog && (
        <SessionDateDialog
          key={`${dialog.mode}-${dialog.session.id}`}
          mode={dialog.mode}
          session={dialog.session}
          open
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          onDone={handleDialogDone}
        />
      )}

      {eventDialog && (
        <EventDialog
          key={eventDialog.event?.id ?? "new"}
          event={eventDialog.event}
          defaultDate={defaultDateForNewEvent()}
          open
          onOpenChange={(open) => {
            if (!open) setEventDialog(null);
          }}
          onSaved={handleEventSaved}
        />
      )}

      {taskDialog && (
        <TaskDialog
          key={taskDialog.task?.id ?? "new"}
          task={taskDialog.task}
          defaultDate={taskDialog.date}
          coaches={coaches}
          open
          onOpenChange={(open) => {
            if (!open) setTaskDialog(null);
          }}
          onSaved={(t) => handleTaskSaved(t)}
          onDeleted={(id) => {
            setTasks((prev) => prev.filter((t) => t.id !== id));
            router.refresh();
          }}
        />
      )}

      {holidayDialog && (
        <HolidayDialog
          key={holidayDialog.holiday?.id ?? "new"}
          holiday={holidayDialog.holiday}
          defaultDate={defaultDateForNewEvent()}
          groups={groups}
          open
          onOpenChange={(open) => {
            if (!open) setHolidayDialog(null);
          }}
          onSaved={handleHolidaySaved}
        />
      )}

      <ConfirmDialog
        open={holidayToDelete !== null}
        onOpenChange={(open) => {
          if (!open) setHolidayToDelete(null);
        }}
        title={tx("eliminarEsteFestivo")}
        description={
          holidayToDelete
            ? tx("v1DejaraDeAparecer", { v1: holidayToDelete.title })
            : undefined
        }
        confirmLabel={tx("eliminar")}
        destructive
        onConfirm={() => {
          if (holidayToDelete) void deleteHoliday(holidayToDelete);
        }}
      />

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(open) => {
          if (!open) setToDelete(null);
        }}
        title={tx("eliminarEstaSesion")}
        description={
          toDelete ? tx("v1SeBorraraCon", { v1: toDelete.title }) : undefined
        }
        confirmLabel={tx("eliminar")}
        destructive
        onConfirm={() => {
          if (toDelete) void deleteSession(toDelete);
        }}
      />

      <ConfirmDialog
        open={eventToDelete !== null}
        onOpenChange={(open) => {
          if (!open) setEventToDelete(null);
        }}
        title={tx("eliminarEsteEvento")}
        description={
          eventToDelete
            ? tx("v1SeEliminaraDel", { v1: eventToDelete.title })
            : undefined
        }
        confirmLabel={tx("eliminar")}
        destructive
        onConfirm={() => {
          if (eventToDelete) void deleteEvent(eventToDelete);
        }}
      />
    </div>
  );
}
