import { COURT, H, W, courtPoint } from "@/lib/classes/court-geometry";
import type {
  ChoreoBall,
  ChoreoStep,
  Diagram,
  DiagramElement,
  Pt,
} from "@/lib/exercise-diagrams/types";

/**
 * Motor de las coreografías de clase. Trabaja sobre la pista completa
 * (x = 0-100 a lo ancho, y = 0-100 a lo largo, red en y = 50) y produce un
 * `Diagram` con coreografía que dibuja la animación de la clase.
 *
 * Lado "N" (cercano, y > 50): el que mira hacia y = 0. Su derecha está en
 * x > 50. Lado "F" (lejano): mira hacia y = 100 y su derecha está en x < 50.
 */
export type Level = "R" | "N" | "V" | "A";
export type Side = "N" | "F";

/** Distancia de la red a la línea de fondo que se usa en cada nivel. */
export const REACH: Record<Level, number> = { R: 29, N: 40, V: 50, A: 50 };
const LATERAL: Record<Level, number> = { R: 0.75, N: 0.9, V: 1, A: 1 };

/** Qué hace un alumno mientras no le toca. */
export type Ambient = "listo" | "sombra" | "quieto";

interface Actor {
  id: number;
  role: "alumno" | "monitor" | "rival";
  pos: Pt;
  home: Pt;
  side: Side;
  ambient: Ambient;
}

export interface Shot {
  depth: string;
  lat: string;
  flags: string;
}

export const sgn = (s: Side) => (s === "N" ? 1 : -1);
export const other = (s: Side): Side => (s === "N" ? "F" : "N");
const same = (a: Pt, b: Pt) =>
  Math.abs(a[0] - b[0]) < 0.6 && Math.abs(a[1] - b[1]) < 0.6;
const mix = (a: Pt, b: Pt, u: number): Pt => [
  a[0] + (b[0] - a[0]) * u,
  a[1] + (b[1] - a[1]) * u,
];

const LAT: Record<string, number> = { f: 22, F: 35, b: -22, B: -35, c: 0 };

/**
 * Golpe escrito en corto: profundidad + lado (del que recibe) + matices.
 *  D fondo · M media pista · S corta · d dejada · V a la volea en la red ·
 *  H a la volea en media pista · R remate sin bote · Q remate con bote
 *  f/F derecha/muy abierta · b/B revés/muy abierta · c centro
 *  l globo · t liftada · p potente · s cortada · i se invierte de derecha ·
 *  + sube a la red tras golpear · * sube toda la pareja · x ganador ·
 *  n a la red · o fuera · T/W/B en un saque: a la T, abierto, al cuerpo
 */
export function parseShot(token: string): Shot {
  const m = token.match(/^([DMSdVHRQ])([fFbBc])([a-z+*]*)$/);
  if (!m) throw new Error(`Golpe no válido: ${token}`);
  return { depth: m[1], lat: m[2], flags: m[3] };
}

const DURATION: [string, number][] = [
  ["l", 1.6],
  ["d", 1.15],
  ["s", 1.2],
  ["t", 1.1],
  ["p", 0.75],
];

export class Stage {
  readonly L: number;
  readonly elements: DiagramElement[] = [];
  readonly actors: Actor[] = [];
  readonly steps: ChoreoStep[] = [];
  /** Paso en el que empieza cada ronda (los textos cambian ahí). */
  private readonly rounds: number[] = [];
  private beat = 0;

  constructor(readonly lv: Level) {
    this.L = REACH[lv];
  }

  /** Centro y anchura de juego de cada lado (dos filas, pistas estrechas). */
  readonly lane: Record<Side, { x: number; k: number }> = {
    N: { x: 50, k: 1 },
    F: { x: 50, k: 1 },
  };

  x(side: Side, lat: string): number {
    const { x, k } = this.lane[side];
    return x + sgn(side) * LAT[lat] * LATERAL[this.lv] * k;
  }
  y(side: Side, d: number): number {
    return 50 + sgn(side) * d;
  }
  base(side: Side, lat = "c"): Pt {
    return [this.x(side, lat), this.y(side, this.L + 1)];
  }
  net(side: Side, x = 50): Pt {
    return [x, this.y(side, this.L * 0.27 + 1)];
  }

  add(
    role: Actor["role"],
    pos: Pt,
    side: Side = "N",
    ambient: Ambient = "listo",
    label?: string
  ): number {
    const id = this.actors.length;
    this.actors.push({ id, role, pos, home: pos, side, ambient });
    this.elements.push({
      t: "player",
      at: pos,
      role,
      ...(label ? { label } : {}),
    });
    return id;
  }
  el(e: DiagramElement) {
    this.elements.push(e);
  }
  round() {
    this.rounds.push(this.steps.length);
  }

  /** Mueve a un jugador a `to`; devuelve el tramo (o nada si ya está). */
  go(who: number, to: Pt, via: Pt[] = []) {
    const a = this.actors[who];
    if (same(a.pos, to) && via.length === 0) return [];
    const move = { who, path: [a.pos, ...via, to] };
    a.pos = to;
    return [move];
  }

  /** Añade un paso; quien no hace nada en él se mueve en su sitio. */
  step(s: ChoreoStep) {
    const moves = [...(s.moves ?? [])];
    const busy = new Set(moves.map((m) => m.who));
    this.beat += 1;
    for (const a of this.actors) {
      if (busy.has(a.id) || a.ambient === "quieto" || a.role === "monitor")
        continue;
      const [x, y] = a.pos;
      const k = (a.id + this.beat) % 2 === 0 ? 1 : -1;
      const amp = (s.dur ?? 1) < 0.8 ? 0.7 : 1;
      moves.push({
        who: a.id,
        path:
          a.ambient === "sombra"
            ? [
                [x, y],
                [x + 3 * k * amp, y - sgn(a.side) * 1.6 * amp],
                [x - 2 * k * amp, y - sgn(a.side) * 0.6],
                [x, y],
              ]
            : [
                [x, y],
                [x + 1.6 * k * amp, y - sgn(a.side) * 0.9],
                [x, y],
              ],
      });
    }
    const notes = s.notes?.filter((t) => t.text);
    this.steps.push({ ...s, moves, notes: notes?.length ? notes : undefined });
  }

  /** Bote y punto de impacto del que recibe en `side`. */
  landing(shot: Shot, side: Side, from: Pt, receiver?: Actor) {
    const L = this.L;
    const s = sgn(side);
    const x = this.x(side, shot.lat);
    const line = (yy: number, bx: number, by: number) => {
      const u = by === from[1] ? 1 : (yy - from[1]) / (by - from[1]);
      const raw = from[0] + (bx - from[0]) * u;
      return Math.max(-8, Math.min(108, raw));
    };
    const at = (bounce: number, contact: number) => {
      const by = 50 + s * bounce * L;
      const cy = 50 + s * contact * L;
      return { bounce: [x, by] as Pt, contact: [line(cy, x, by), cy] as Pt };
    };
    const air = (d: number) => ({
      bounce: null as Pt | null,
      contact: [x, 50 + s * d * L] as Pt,
    });
    switch (shot.depth) {
      case "V":
        return air(0.25);
      case "H":
        return air(0.52);
      case "R":
        return air(0.34);
      case "Q":
        return at(0.52, 0.66);
    }
    // Quien está en la red la coge antes de que bote (salvo globo o ganador).
    if (
      receiver &&
      Math.abs(receiver.pos[1] - 50) < 0.45 * L &&
      !/[lx]/.test(shot.flags) &&
      "DM".includes(shot.depth)
    ) {
      const ry = receiver.pos[1];
      return {
        bounce: null as Pt | null,
        contact: [line(ry, x, 50 + s * 0.8 * L), ry] as Pt,
      };
    }
    switch (shot.depth) {
      case "M":
        return at(0.56, 0.84);
      case "S":
        return at(0.32, 0.5);
      case "d":
        return at(0.15, 0.24);
      default:
        return at(0.82, 1.03);
    }
  }

  /** Sitio desde el que se golpea una pelota que llega a `contact`. */
  stance(contact: Pt, side: Side, shot: Shot): Pt {
    const right = shot.flags.includes("i") || !"bB".includes(shot.lat);
    const s = sgn(side);
    return [contact[0] - (right ? 4 : -4) * s, contact[1] + s * 1.2];
  }

  flight(from: Pt, shot: Shot, side: Side, receiver?: Actor) {
    const { bounce, contact } = this.landing(shot, side, from, receiver);
    const s = sgn(side);
    const f = shot.flags;
    let path: Pt[];
    let end = contact;
    if (f.includes("n")) {
      end = [mix(from, contact, 0.5)[0], 50 - s * 0.6];
      path = [from, end];
    } else if (f.includes("o")) {
      end = [contact[0], 50 + s * this.L * 1.16];
      path = [from, end];
    } else if (bounce && f.includes("x")) {
      end = [
        Math.max(-10, Math.min(110, contact[0] + (contact[0] - bounce[0]))),
        Math.max(-13, Math.min(113, contact[1] + s * 9)),
      ];
      path = [from, bounce, end];
    } else path = bounce ? [from, bounce, contact] : [from, contact];

    const smash = f.includes("p") && !bounce;
    let peak = 8;
    if (f.includes("l") || "RQ".includes(shot.depth)) peak = 21;
    else if (f.includes("t")) peak = 12;
    else if (f.includes("s")) peak = 4.5;
    else if (f.includes("p")) peak = smash ? 3 : 5;
    else if (shot.depth === "d") peak = 6.5;
    else if ("VH".includes(shot.depth)) peak = 5;
    let dur = 0.95;
    if ("RQ".includes(shot.depth)) dur = 1.35;
    else if ("VH".includes(shot.depth)) dur = 0.75;
    else if (shot.depth === "S") dur = 0.9;
    for (const [k, v] of DURATION)
      if (f.includes(k) || (k === "d" && shot.depth === "d")) {
        dur = v;
        break;
      }
    const ball: ChoreoBall = {
      path,
      bounces: path.length === 3 ? [1] : [],
      peak,
    };
    return { ball, dur, contact, bounce, end };
  }

  /** Zona donde bota un golpe, para marcarla en la pista. */
  zone(token: string, side: Side, label?: string) {
    const shot = parseShot(token);
    const b = this.landing(shot, side, [50, this.y(other(side), this.L)]);
    const [x, y] = b.bounce ?? b.contact;
    const s = sgn(side);
    const w = "FB".includes(shot.lat) ? 8 : shot.lat === "c" ? 16 : 13;
    const h = shot.depth === "D" ? 0.17 : shot.depth === "d" ? 0.12 : 0.16;
    const lim = (v: number) =>
      s > 0
        ? Math.min(50 + this.L, Math.max(50, v))
        : Math.max(50 - this.L, Math.min(50, v));
    this.el({
      t: "zone",
      from: [Math.max(0, x - w), lim(y - h * this.L)],
      to: [Math.min(100, x + w), lim(y + h * this.L)],
      ...(label ? { label } : {}),
    });
  }

  /**
   * Intercambio: cada golpe lo da un lado y lo recibe el otro. Quien golpea
   * recupera su sitio (o sube a la red) y quien recibe llega a la pelota.
   */
  rally(
    teams: Record<Side, number[]>,
    tokens: string[],
    opts: {
      side: Side;
      hitter?: number;
      from?: Pt;
      /** La primera pelota la pone el monitor. */
      feeder?: number;
      notes?: ChoreoStep["notes"];
      hold?: number;
    }
  ) {
    let side = opts.side;
    let hitter = opts.feeder ?? opts.hitter ?? teams[side][0];
    let from: Pt =
      opts.from ??
      ([
        this.actors[hitter].pos[0] + 4 * sgn(side),
        this.actors[hitter].pos[1] - sgn(side) * 1.2,
      ] as Pt);
    tokens.forEach((token, i) => {
      const shot = parseShot(token);
      const rec = other(side);
      const receivers = teams[rec].map((id) => this.actors[id]);
      const reach = (a: Actor) =>
        this.cost(a, this.landing(shot, rec, from, a).contact, shot);
      const target = [...receivers].sort((a, b) => reach(a) - reach(b))[0];
      const f = this.flight(from, shot, rec, target);
      const moves: NonNullable<ChoreoStep["moves"]> = [];
      const winner = /[xno]/.test(shot.flags);
      if (target) {
        const st = this.stance(f.contact, rec, shot);
        // Ante un ganador sale a por ella, pero no llega.
        const to = winner ? mix(target.pos, st, 0.55) : st;
        moves.push(...this.go(target.id, to));
        // La pareja acompaña hacia el lado de la pelota, sin pisarse.
        for (const mate of receivers)
          if (mate.id !== target.id) {
            let x = mate.pos[0] + (f.contact[0] - mate.pos[0]) * 0.12;
            const close =
              Math.abs(x - to[0]) < 22 && Math.abs(mate.pos[1] - to[1]) < 9;
            if (close) x = to[0] + (to[0] > 50 ? -26 : 26);
            moves.push(...this.go(mate.id, [x, mate.pos[1]]));
          }
      }
      const isCoach = hitter === opts.feeder && i === 0;
      if (!isCoach) {
        const h = this.actors[hitter];
        const up = /[+*]/.test(shot.flags);
        const atNet = Math.abs(h.pos[1] - 50) < 0.45 * this.L;
        const goal: Pt = up
          ? this.net(
              side,
              teams[side].length > 1
                ? h.home[0] < 50
                  ? 34
                  : 66
                : 50 + (f.end[0] - 50) * 0.45
            )
          : atNet
            ? [50 + (h.home[0] - 50) * 0.6 + (f.end[0] - 50) * 0.2, h.pos[1]]
            : h.home;
        if (!(winner && !up)) moves.push(...this.go(hitter, goal));
        if (shot.flags.includes("*"))
          for (const id of teams[side])
            if (id !== hitter)
              moves.push(
                ...this.go(
                  id,
                  this.net(side, this.actors[id].home[0] < 50 ? 34 : 66)
                )
              );
      }
      this.step({
        moves,
        balls: [f.ball],
        swings: [hitter],
        dur: f.dur,
        ...(i === 0 && opts.notes ? { notes: opts.notes } : {}),
      });
      from = f.contact;
      if (target) hitter = target.id;
      side = rec;
    });
    this.step({ dur: opts.hold ?? 0.5 });
  }

  private cost(a: Actor, contact: Pt, shot: Shot): number {
    const dx = Math.abs(a.pos[0] - contact[0]) * 0.9;
    const net = Math.abs(a.pos[1] - 50) < 0.45 * this.L;
    // Con un globo o una pelota corta llega antes quien está más cerca.
    const far = net && shot.flags.includes("l") && shot.depth === "D" ? 30 : 0;
    const back = net ? 0 : "Sd".includes(shot.depth) ? 14 : 6;
    return dx + far + back;
  }

  /** Vuelta de todos a su sitio inicial, para que el bucle no dé un salto. */
  private reset() {
    const moves = this.actors.flatMap((a) => {
      const start = this.elements.filter((e) => e.t === "player")[a.id] as {
        at: Pt;
      };
      return this.go(a.id, start.at);
    });
    if (moves.length) this.step({ moves, dur: 1.1 });
  }

  /**
   * Coloca cada rótulo donde no tape a nadie: lo más cerca posible de su
   * sitio y quieto mientras dure el mismo texto.
   */
  private placeNotes() {
    const px = (p: Pt) => courtPoint("tenis", p);
    const at = this.elements
      .filter((e) => e.t === "player")
      .map((e) => (e as { at: Pt }).at);
    // Por dónde pasan los jugadores en cada paso (muestreado).
    const tracks = this.steps.map((s) => {
      const pts = at.flatMap((p, who) => {
        const path = s.moves?.find((m) => m.who === who)?.path ?? [p];
        at[who] = path[path.length - 1];
        return [0, 0.25, 0.5, 0.75, 1].map((u) => {
          const f = u * (path.length - 1);
          const i = Math.min(path.length - 1, Math.floor(f));
          return px(
            mix(path[i], path[Math.min(path.length - 1, i + 1)], f - i)
          );
        });
      });
      return pts;
    });
    const fixed = this.elements.flatMap((e) =>
      e.t === "cone" || e.t === "basket" || e.t === "hoop" || e.t === "text"
        ? [px(e.at)]
        : e.t === "zone" && e.label
          ? [px(mix(e.from, e.to, 0.5))]
          : []
    );
    const id = (i: number) => JSON.stringify(this.steps[i]?.notes ?? null);
    for (let i = 0; i < this.steps.length; ) {
      let j = i + 1;
      while (j < this.steps.length && id(j) === id(i)) j++;
      const notes = this.steps[i].notes;
      if (notes) {
        const people = tracks.slice(i, j).flat();
        const used: { x: number; y: number; half: number }[] = [];
        const placed = notes.map((note) => {
          const half = note.text.length * 2.9 + 6;
          const c = px(note.at);
          let best = { x: c.x, y: c.y, cost: Infinity };
          for (const dy of [0, -13, 13, -22, 22, -32, 32, -45, 45])
            for (const dx of [0, -18, 18, -36, 36, -56, 56]) {
              const x = Math.max(half + 2, Math.min(W - half - 2, c.x + dx));
              const y = Math.max(10, Math.min(H - 12, c.y + dy));
              const over = (q: { x: number; y: number }, r: number) =>
                Math.abs(q.x - x) < half + r && Math.abs(q.y - y) < 7 + r;
              const cost =
                Math.hypot(x - c.x, y - c.y) * 0.05 +
                (people.filter((q) => over(q, 7)).length / (j - i)) * 3 +
                fixed.filter((q) => over(q, 5)).length * 2 +
                used.filter(
                  (q) =>
                    Math.abs(q.x - x) < q.half + half && Math.abs(q.y - y) < 16
                ).length *
                  40;
              if (cost < best.cost - 1e-9) best = { x, y, cost };
            }
          used.push({ x: best.x, y: best.y, half });
          return {
            text: note.text,
            at: [
              ((COURT.y + COURT.h - best.y) / COURT.h) * 100,
              ((best.x - COURT.x) / COURT.w) * 100,
            ] as Pt,
          };
        });
        for (let k = i; k < j; k++) this.steps[k].notes = placed;
      }
      i = j;
    }
  }

  build(captions: string[]): Diagram {
    this.reset();
    this.placeNotes();
    const starts = this.rounds.length ? this.rounds : [0];
    const texts = captions.filter(Boolean);
    this.steps.forEach((s, i) => {
      if (!texts.length) return;
      let r = 0;
      while (r + 1 < starts.length && starts[r + 1] <= i) r++;
      const n = Math.min(texts.length, starts.length);
      // Cada texto ocupa un tramo seguido de rondas: da tiempo a leerlo.
      const k =
        n === texts.length
          ? Math.floor((r * n) / starts.length)
          : Math.floor((i * texts.length) / this.steps.length);
      s.text = texts[Math.min(texts.length - 1, k)];
    });
    return {
      court: "tenis",
      elements: this.elements,
      choreo: { steps: this.steps, loop: true },
      ...(texts[0] ? { caption: texts[0] } : {}),
    };
  }
}
