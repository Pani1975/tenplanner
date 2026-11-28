import Link from "next/link";
import { redirect } from "next/navigation";
import { and, gte, inArray, isNull, lt, ne } from "drizzle-orm";
import {
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Settings2,
} from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { db } from "@/db";
import { courtBookings, places, sessions } from "@/db/schema";
import {
  localDateOf,
  localMinutesOf,
  localToUtc,
  minutesLabel,
} from "@/lib/bookings/availability";
import { loadTournamentBusy, sessionAtPlaces } from "@/lib/bookings/server";
import { timeZoneForOwner, usablePlaceOwners } from "@/lib/bookings/places";
import { cn } from "@/lib/utils";
import { CancelBookingButton } from "./cancel-booking-button";
import { loadOccupancy } from "@/lib/bookings/occupancy";
import {
  MonthView,
  WeekView,
  YearLegend,
  YearView,
  mondayOf,
  shiftDay,
} from "./range-views";
import { ClubBookingButton } from "./club-booking-button";
import { getTranslations } from "next-intl/server";
import { getLocale } from "next-intl/server";
import { getTerm } from "@/lib/i18n-terms";

export async function generateMetadata() {
  const term = await getTerm();
  return { title: term("Reservas de pistas") };
}

/** Alto de una hora en la rejilla, en píxeles. */
const HOUR_PX = 56;

type Block = {
  key: string;
  kind: "session" | "booking" | "club" | "tournament";
  id: string;
  label: string;
  startMinute: number;
  endMinute: number;
  status?: string;
  /** Sesión de dos pistas: 2 = ocupa también la columna de al lado y se
   * dibuja una sola vez a lo ancho; "split" = pistas no contiguas. */
  span?: 2 | "split";
  /** Reserva en una pista propia: se ve el nombre y se puede cancelar. */
  owned?: boolean;
};

const VIEWS = ["dia", "semana", "mes", "anio"] as const;
type View = (typeof VIEWS)[number];

const DAY_LONG = (loc: string) => new Intl.DateTimeFormat(loc, {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
const DAY_SHORT = (loc: string) => new Intl.DateTimeFormat(loc, {
  weekday: "short",
  timeZone: "UTC",
});

/**
 * Ocupación de las pistas de un día: una columna por pista con las sesiones
 * (del monitor o del club) y las reservas de clientes desde el enlace público.
 */
export default async function CourtBookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ dia?: string; vista?: string }>;
}) {
  const term = await getTerm();
  const intlLocale = (await getLocale()) === "en" ? "en-GB" : "es-ES";
  const tx = await getTranslations("ui.s_reservaspistas_page");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  // Pistas que ve: las suyas; si trabaja como monitor en el entorno de un
  // club, solo las del club (las gestiona el administrador; puede
  // reservarlas). Sus pistas particulares, en su entorno particular.
  const owners = await usablePlaceOwners(user.id);
  const { clubOwnerId, clubName } = owners;
  const clubAsMonitor = !!clubOwnerId && clubOwnerId !== user.id;
  const ownerIds = clubAsMonitor ? [clubOwnerId] : owners.ownerIds;
  // Hora del club («Mi club»); sin club, la de siempre.
  const tz = await timeZoneForOwner(clubAsMonitor ? clubOwnerId : user.id);

  const today = localDateOf(new Date(), tz);
  const { dia, vista: vistaParam } = await searchParams;
  const date =
    dia && /^\d{4}-\d{2}-\d{2}$/.test(dia) && !isNaN(Date.parse(dia))
      ? dia
      : today;
  // Vista como en el calendario: día (rejilla por horas), semana, mes, año.
  const vista: View = (VIEWS as readonly string[]).includes(vistaParam ?? "")
    ? (vistaParam as View)
    : "dia";
  const [yy, mm] = date.split("-").map(Number);
  const monthStart = `${date.slice(0, 7)}-01`;
  const nextMonth = new Date(Date.UTC(yy, mm, 1)).toISOString().slice(0, 10);
  const prevMonth = new Date(Date.UTC(yy, mm - 2, 1))
    .toISOString()
    .slice(0, 10);
  const range =
    vista === "semana"
      ? { start: mondayOf(date), end: shiftDay(mondayOf(date), 7) }
      : vista === "mes"
        ? { start: monthStart, end: nextMonth }
        : vista === "anio"
          ? { start: `${yy}-01-01`, end: `${yy + 1}-01-01` }
          : { start: date, end: shiftDay(date, 1) };
  const prevDate =
    vista === "semana"
      ? shiftDay(date, -7)
      : vista === "mes"
        ? prevMonth
        : vista === "anio"
          ? `${yy - 1}-01-01`
          : shiftDay(date, -1);
  const nextDate =
    vista === "semana"
      ? shiftDay(date, 7)
      : vista === "mes"
        ? nextMonth
        : vista === "anio"
          ? `${yy + 1}-01-01`
          : shiftDay(date, 1);
  const href = (v: View, d: string) => `/reservas-pistas?vista=${v}&dia=${d}`;
  const dayStart = localToUtc(date, 0, tz);
  const dayEnd = localToUtc(date, 24 * 60, tz);

  const placeRows = await db
    .select({
      id: places.id,
      name: places.name,
      bookingEnabled: places.bookingEnabled,
      openMinute: places.bookingOpenMinute,
      closeMinute: places.bookingCloseMinute,
      ownerId: places.coachId,
    })
    .from(places)
    .where(inArray(places.coachId, ownerIds))
    .orderBy(places.name);
  const placeIds = placeRows.map((p) => p.id);
  const ownedPlaceIds = new Set(
    placeRows.filter((p) => p.ownerId === user.id).map((p) => p.id)
  );
  const clubPlaceCount = placeRows.length - ownedPlaceIds.size;
  // Los nombres de quien reserva solo los ve el dueño de la pista (y el
  // monitor que hizo una reserva del club ve la suya).
  const canSee = (placeId: string, createdBy: string | null | undefined) =>
    ownedPlaceIds.has(placeId) || createdBy === user.id;
  const bookingLabel = (
    placeId: string,
    kind: string | null,
    fullName: string,
    createdBy: string | null
  ) =>
    canSee(placeId, createdBy)
      ? kind === "club"
        ? `${term("Club")}: ${fullName}`
        : fullName
      : kind === "club"
        ? term("Reserva del club")
        : term("Reservada");

  // Semana, mes y año: ocupación del periodo (la vista Día carga lo suyo).
  const rangeItems = (
    vista === "dia"
      ? []
      : await loadOccupancy(
          placeIds,
          localToUtc(range.start, 0, tz),
          localToUtc(range.end, 0, tz),
          tz
        )
  ).map(({ createdBy, ...i }) =>
    (i.kind === "booking" || i.kind === "club") && !canSee(i.placeId, createdBy)
      ? {
          ...i,
          label: term(i.kind === "club" ? "Reserva del club" : "Reservada"),
        }
      : i
  );

  const [sessionRows, bookingRows, tournamentRows] =
    placeIds.length === 0 || vista !== "dia"
      ? [[], [], []]
      : await Promise.all([
          db
            .select({
              id: sessions.id,
              placeId: sessions.placeId,
              secondPlaceId: sessions.secondPlaceId,
              title: sessions.title,
              start: sessions.scheduledAt,
              minutes: sessions.durationMinutes,
              status: sessions.status,
            })
            .from(sessions)
            .where(
              and(
                sessionAtPlaces(placeIds),
                ne(sessions.status, "cancelled"),
                gte(
                  sessions.scheduledAt,
                  new Date(dayStart.getTime() - 10 * 3600_000)
                ),
                lt(sessions.scheduledAt, dayEnd)
              )
            ),
          db
            .select({
              id: courtBookings.id,
              placeId: courtBookings.placeId,
              fullName: courtBookings.fullName,
              bookingKind: courtBookings.kind,
              createdBy: courtBookings.createdBy,
              start: courtBookings.startAt,
              minutes: courtBookings.durationMinutes,
            })
            .from(courtBookings)
            .where(
              and(
                inArray(courtBookings.placeId, placeIds),
                isNull(courtBookings.cancelledAt),
                gte(
                  courtBookings.startAt,
                  new Date(dayStart.getTime() - 10 * 3600_000)
                ),
                lt(courtBookings.startAt, dayEnd)
              )
            ),
          loadTournamentBusy(placeIds, dayStart, dayEnd),
        ]);

  // Minutos del día (hora local) de cada bloque, recortados al día.
  const toBlock = (
    start: Date,
    minutes: number
  ): { startMinute: number; endMinute: number } | null => {
    const end = new Date(start.getTime() + minutes * 60_000);
    if (end <= dayStart || start >= dayEnd) return null;
    const startMinute = start < dayStart ? 0 : localMinutesOf(start, tz);
    const endMinute =
      end >= dayEnd ? 24 * 60 : localMinutesOf(end, tz) || 24 * 60;
    return { startMinute, endMinute };
  };

  const blocksByPlace = new Map<string, Block[]>();
  // Una sesión de dos pistas pinta un bloque en cada lugar que ocupa.
  // Si las dos pistas son columnas contiguas, la sesión se dibuja una sola
  // vez cubriendo las dos; si no, un bloque en cada una marcado «2 pistas».
  const placeIndex = new Map(placeRows.map((p, i) => [p.id, i]));
  for (const s of sessionRows) {
    const b = toBlock(s.start, s.minutes);
    if (!b) continue;
    const ids = [s.placeId, s.secondPlaceId].filter(
      (id): id is string => !!id && placeIndex.has(id)
    );
    const two = !!s.placeId && !!s.secondPlaceId && ids.length === 2;
    const adjacent =
      two &&
      Math.abs(
        (placeIndex.get(ids[0]) ?? 0) - (placeIndex.get(ids[1]) ?? 0)
      ) === 1;
    const targets = adjacent
      ? [
          ids.reduce((a, c) =>
            (placeIndex.get(a) ?? 0) < (placeIndex.get(c) ?? 0) ? a : c
          ),
        ]
      : ids;
    for (const placeId of targets) {
      const list = blocksByPlace.get(placeId) ?? [];
      list.push({
        key: `s-${s.id}-${placeId}`,
        kind: "session",
        id: s.id,
        label: s.title,
        status: s.status,
        span: adjacent ? 2 : two ? "split" : undefined,
        ...b,
      });
      blocksByPlace.set(placeId, list);
    }
  }
  for (const r of bookingRows) {
    const b = toBlock(r.start, r.minutes);
    if (!b) continue;
    const list = blocksByPlace.get(r.placeId) ?? [];
    list.push({
      key: `b-${r.id}`,
      kind: r.bookingKind === "club" ? "club" : "booking",
      id: r.id,
      label: bookingLabel(r.placeId, r.bookingKind, r.fullName, r.createdBy),
      owned: canSee(r.placeId, r.createdBy),
      ...b,
    });
    blocksByPlace.set(r.placeId, list);
  }

  for (const t of tournamentRows) {
    const b = toBlock(t.start, (t.end.getTime() - t.start.getTime()) / 60_000);
    if (!b) continue;
    const list = blocksByPlace.get(t.placeId) ?? [];
    list.push({
      key: `t-${t.id}-${t.placeId}-${b.startMinute}`,
      kind: "tournament",
      id: t.id,
      label: `Torneo: ${t.name}`,
      ...b,
    });
    blocksByPlace.set(t.placeId, list);
  }

  // Franja visible: horario de las pistas, ampliado si hay algo fuera.
  const allBlocks = [...blocksByPlace.values()].flat();
  const firstHour = Math.floor(
    Math.min(
      ...placeRows.map((p) => p.openMinute),
      ...allBlocks.map((b) => b.startMinute),
      8 * 60
    ) / 60
  );
  const lastHour = Math.ceil(
    Math.max(
      ...placeRows.map((p) => p.closeMinute),
      ...allBlocks.map((b) => b.endMinute),
      22 * 60
    ) / 60
  );
  const hours = Array.from(
    { length: lastHour - firstHour },
    (_, i) => firstHour + i
  );
  const top = (minute: number) => ((minute - firstHour * 60) / 60) * HOUR_PX;

  const week = Array.from({ length: 7 }, (_, i) => shiftDay(date, i - 3));
  const dayDate = (d: string) => new Date(`${d}T00:00:00Z`);
  // Recuento de la leyenda (del día o del periodo).
  const counts =
    vista === "dia"
      ? {
          session: sessionRows.filter((s) => s.placeId).length,
          booking: bookingRows.filter((b) => b.bookingKind !== "club").length,
          club: bookingRows.filter((b) => b.bookingKind === "club").length,
          tournament: new Set(tournamentRows.map((t) => t.id)).size,
        }
      : {
          session: new Set(
            rangeItems.filter((i) => i.kind === "session").map((i) => i.id)
          ).size,
          booking: rangeItems.filter((i) => i.kind === "booking").length,
          club: rangeItems.filter((i) => i.kind === "club").length,
          tournament: new Set(
            rangeItems.filter((i) => i.kind === "tournament").map((i) => i.id)
          ).size,
        };
  const titleFmt = (opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(intlLocale, { ...opts, timeZone: "UTC" });
  const rangeTitleRaw =
    vista === "dia"
      ? DAY_LONG(intlLocale).format(dayDate(date))
      : vista === "semana"
        ? `${titleFmt({ day: "numeric", month: "short" }).format(dayDate(range.start))} – ${titleFmt({ day: "numeric", month: "short", year: "numeric" }).format(dayDate(shiftDay(range.end, -1)))}`
        : vista === "mes"
          ? titleFmt({ month: "long", year: "numeric" }).format(dayDate(monthStart))
          : String(yy);
  // Solo la primera letra en mayúscula («Noviembre de 2026»).
  const rangeTitle =
    rangeTitleRaw.charAt(0).toUpperCase() + rangeTitleRaw.slice(1);
  const isCurrent = today >= range.start && today < range.end;
  const term1 = (s: string) => term(s);

  return (
    <div className="tp-page">
      <div className="tp-page-pad space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-black text-foreground">
              <CalendarCheck className="size-6 text-brand" />
              {tx("reservasDePistas")}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {tx("ocupacionDeCadaPista")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* El monitor de un club también reserva las pistas del club. */}
            {placeRows.length > 0 && (
              <ClubBookingButton
                places={placeRows.map((p) => ({ id: p.id, name: p.name }))}
                date={date}
                asMonitor={clubAsMonitor}
              />
            )}
            {/* Las pistas del club las configura el administrador. */}
            {!clubAsMonitor && (
              <Link
                href="/places"
                className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
              >
                <Settings2 className="size-3.5" />
                {tx("pistasHorarioYEnlace")}
              </Link>
            )}
          </div>
        </header>

        {/* Periodo y vista, como en el calendario */}
        <div className="tp-panel flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center justify-between gap-3 sm:justify-start">
            <Link
              href={href(vista, prevDate)}
              aria-label={tx("anterior")}
              className="grid size-10 shrink-0 place-items-center rounded-full border border-border hover:bg-muted"
            >
              <ChevronLeft className="size-4" />
            </Link>
            <h2 className="min-w-0 flex-1 text-center text-lg font-black text-foreground sm:min-w-[220px] sm:flex-none">
              {rangeTitle}
            </h2>
            <Link
              href={href(vista, nextDate)}
              aria-label={tx("siguiente")}
              className="grid size-10 shrink-0 place-items-center rounded-full border border-border hover:bg-muted"
            >
              <ChevronRight className="size-4" />
            </Link>
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
            <div className="inline-flex rounded-full border border-border bg-muted/50 p-1">
              {VIEWS.map((v) => (
                <Link
                  key={v}
                  href={href(v, date)}
                  aria-current={vista === v ? "page" : undefined}
                  className={cn(
                    "rounded-full px-3 py-1.5 text-xs font-black transition-colors",
                    vista === v
                      ? "bg-brand text-brand-foreground"
                      : "text-foreground/60 hover:text-foreground"
                  )}
                >
                  {tx(`vista_${v}`)}
                </Link>
              ))}
            </div>
            {!isCurrent && (
              <Link
                href={href(vista, today)}
                className="grid h-10 place-items-center rounded-full border border-border px-4 text-sm font-black text-foreground/70 hover:bg-muted"
              >
                {tx("hoy")}
              </Link>
            )}
          </div>
        </div>

        {/* Vista Día: tira de la semana para saltar de día */}
        {vista === "dia" && (
        <nav aria-label={tx("dia")} className="flex items-center gap-2">
          <Link
            href={`/reservas-pistas?dia=${shiftDay(date, -1)}`}
            aria-label={tx("diaAnterior")}
            className="grid size-9 shrink-0 place-items-center rounded-full border border-border hover:bg-muted"
          >
            <ChevronLeft className="size-4" />
          </Link>
          <div className="grid flex-1 grid-cols-7 gap-1">
            {week.map((d) => (
              <Link
                key={d}
                href={`/reservas-pistas?dia=${d}`}
                aria-current={d === date ? "date" : undefined}
                className={cn(
                  "flex flex-col items-center rounded-xl border py-1.5 text-center transition-colors",
                  d === date
                    ? "border-foreground bg-foreground text-background"
                    : "border-border hover:bg-muted",
                  d === today && d !== date && "border-brand"
                )}
              >
                <span className="text-[10px] font-bold uppercase opacity-70">
                  {DAY_SHORT(intlLocale).format(dayDate(d)).replace(".", "")}
                </span>
                <span className="text-sm font-black">
                  {dayDate(d).getUTCDate()}
                </span>
              </Link>
            ))}
          </div>
          <Link
            href={`/reservas-pistas?dia=${shiftDay(date, 1)}`}
            aria-label={tx("diaSiguiente")}
            className="grid size-9 shrink-0 place-items-center rounded-full border border-border hover:bg-muted"
          >
            <ChevronRight className="size-4" />
          </Link>
        </nav>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-brand" />{" "}{tx("sesiones")}
            {counts.session})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-amber-400" />{" "}{tx("reservasDeClientes")}
            {counts.booking})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-violet-500" />{" "}{tx("reservasDelClub")}{counts.club})
          </span>
          {counts.tournament > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-[#d6f04a]" />{" "}
              {tx("torneos")} ({counts.tournament})
            </span>
          )}
          {vista === "anio" && (
            <YearLegend less={tx("menos")} more={tx("mas")} />
          )}
        </div>

        {clubAsMonitor && clubPlaceCount > 0 && (
          <p className="rounded-2xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
            {tx("pistasDelClubSoloLectura", { club: clubName ?? "" })}
          </p>
        )}

        {placeRows.length === 0 ? (
          clubAsMonitor ? (
            <p className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">
              {tx("clubSinPistas", { club: clubName ?? "" })}
            </p>
          ) : (
            <p className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">
              Aún no tienes pistas. Dalas de alta en{" "}
              <Link href="/places" className="font-semibold underline">
                {tx("lugares")}
              </Link>
              .
            </p>
          )
        ) : vista === "semana" ? (
          <WeekView
            weekStart={range.start}
            today={today}
            places={placeRows}
            items={rangeItems}
            locale={intlLocale}
            moreLabel={(n) => tx("masN", { n })}
            term={term1}
          />
        ) : vista === "mes" ? (
          <MonthView
            monthStart={monthStart}
            today={today}
            items={rangeItems}
            placeNames={new Map(placeRows.map((p) => [p.id, p.name]))}
            locale={intlLocale}
            moreLabel={(n) => tx("masN", { n })}
            term={term1}
          />
        ) : vista === "anio" ? (
          <YearView
            year={yy}
            today={today}
            items={rangeItems}
            capacityMinutes={placeRows.reduce(
              (sum, p) =>
                sum +
                (p.bookingEnabled ? p.closeMinute - p.openMinute : 14 * 60),
              0
            )}
            locale={intlLocale}
            monthHref={(d) => href("mes", d)}
          />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-border bg-card">
            <div
              className="grid min-w-max"
              style={{
                gridTemplateColumns: `3.25rem repeat(${placeRows.length}, minmax(9.5rem, 1fr))`,
              }}
            >
              {/* Cabecera */}
              <div className="sticky left-0 z-20 border-b border-border bg-card" />
              {placeRows.map((p) => (
                <div
                  key={p.id}
                  className="border-b border-l border-border px-2 py-2 text-center"
                >
                  <p className="truncate text-sm font-bold text-foreground">
                    {p.name}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    {p.bookingEnabled
                      ? `${term("Reservable")} ${minutesLabel(p.openMinute)}–${minutesLabel(p.closeMinute)}`
                      : term("Solo sesiones")}
                  </p>
                </div>
              ))}

              {/* Horas */}
              <div
                className="sticky left-0 z-10 bg-card"
                style={{ height: hours.length * HOUR_PX }}
              >
                {hours.map((h) => (
                  <div
                    key={h}
                    className="pr-1.5 text-right text-[10px] tabular-nums text-muted-foreground"
                    style={{ height: HOUR_PX }}
                  >
                    {String(h).padStart(2, "0")}:00
                  </div>
                ))}
              </div>

              {/* Columnas de pistas */}
              {placeRows.map((p) => (
                <div
                  key={p.id}
                  className="relative border-l border-border"
                  style={{ height: hours.length * HOUR_PX }}
                >
                  {hours.map((h, i) => (
                    <div
                      key={h}
                      className={cn(
                        "absolute inset-x-0 border-t border-border/50",
                        // Fuera del horario de reserva: sombreado.
                        p.bookingEnabled &&
                          (h * 60 < p.openMinute || h * 60 >= p.closeMinute) &&
                          "bg-muted/40"
                      )}
                      style={{ top: i * HOUR_PX, height: HOUR_PX }}
                    />
                  ))}
                  {(blocksByPlace.get(p.id) ?? [])
                    .sort((a, b) => a.startMinute - b.startMinute)
                    .map((b) => {
                      const height = Math.max(
                        top(b.endMinute) - top(b.startMinute) - 2,
                        22
                      );
                      const time = `${minutesLabel(b.startMinute)}–${minutesLabel(b.endMinute % 1440)}`;
                      const content = (
                        <>
                          <span className="block truncate text-[12px] font-bold leading-tight">
                            {term(b.label)}
                          </span>
                          <span className="block text-[10px] tabular-nums opacity-75">
                            {time}
                            {b.span ? tx("2Pistas") : ""}
                            {b.kind === "session" && b.status === "completed"
                              ? tx("completada")
                              : ""}
                          </span>
                        </>
                      );
                      if (b.kind === "tournament") {
                        return (
                          <Link
                            key={b.key}
                            href={`/torneos/${b.id}`}
                            className="absolute inset-x-1 overflow-hidden rounded-lg border border-[#a8c22a] bg-[#d6f04a]/40 px-2 py-1 text-foreground hover:bg-[#d6f04a]/60"
                            style={{ top: top(b.startMinute) + 1, height }}
                          >
                            {content}
                          </Link>
                        );
                      }
                      return b.kind === "session" ? (
                        <Link
                          key={b.key}
                          href={`/sessions/${b.id}`}
                          className={cn(
                            "absolute left-1 overflow-hidden rounded-lg border border-brand/60 bg-brand/25 px-2 py-1 text-foreground hover:bg-brand/40",
                            b.span === 2 ? "z-10" : "right-1"
                          )}
                          style={{
                            top: top(b.startMinute) + 1,
                            height,
                            // Cubre su columna y la siguiente.
                            ...(b.span === 2
                              ? { width: "calc(200% - 0.5rem + 1px)" }
                              : {}),
                          }}
                        >
                          {content}
                        </Link>
                      ) : (
                        <div
                          key={b.key}
                          className={cn(
                            "absolute inset-x-1 flex items-start gap-1 overflow-hidden rounded-lg border px-2 py-1 text-foreground",
                            b.kind === "club"
                              ? "border-violet-500/60 bg-violet-500/20"
                              : "border-amber-500/60 bg-amber-400/25"
                          )}
                          style={{ top: top(b.startMinute) + 1, height }}
                        >
                          <div className="min-w-0 flex-1">{content}</div>
                          {b.owned && (
                            <CancelBookingButton id={b.id} name={b.label} />
                          )}
                        </div>
                      );
                    })}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
