import type { ChoreoStep, Pt } from "@/lib/exercise-diagrams/types";
import { other, parseShot, sgn, Stage, type Level, type Side } from "./stage";

/**
 * Plantillas de las animaciones de clase. Cada una coloca a todo el grupo y
 * reparte los turnos para que nadie se quede parado.
 */
export interface TemplateInput {
  args: string[];
  o: Record<string, string>;
  /** Nº de alumnos de la clase. */
  n: number;
  lv: Level;
}
export type Template = (i: TemplateInput) => Stage;

const list = (v: string | undefined) =>
  (v ?? "")
    .split(",")
    .map((s) => s.replace(/_/g, " ").trim())
    .filter(Boolean);
/** Textos por turnos: un hueco vacío ("a,,b") es un turno sin texto. */
const words = (v: string | undefined) =>
  v ? v.split(",").map((s) => s.replace(/_/g, " ").trim()) : [];
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const spread = (n: number, lo: number, hi: number) =>
  range(n).map((i) =>
    n === 1 ? (lo + hi) / 2 : lo + ((hi - lo) * i) / (n - 1)
  );

/** Dianas, aros, conos y cuerda del campo contrario. */
function targets(st: Stage, o: Record<string, string>, side: Side = "F") {
  for (const z of list(o.z)) {
    const [tok, label] = z.split(":");
    st.zone(tok, side, label);
  }
  for (const [key, t] of [
    ["h", "hoop"],
    ["k", "cone"],
    ["cesta", "basket"],
  ] as const)
    for (const tok of list(o[key])) {
      const l = st.landing(parseShot(tok), side, [50, side === "F" ? 100 : 0]);
      st.el({ t, at: l.bounce ?? l.contact });
    }
  if (o.rope) {
    st.el({ t: "line", from: [6, 50], to: [94, 50] });
    st.el({ t: "text", at: [-6, 44], text: o.rope.replace(/_/g, " ") });
  }
  for (const z of list(o.own)) {
    const [tok, label] = z.split(":");
    st.zone(tok, other(side), label);
  }
}

// ------------------------------------------------------------- Cesta

const HOME: Record<string, number> = {
  net: 0.27,
  mid: 0.52,
  "34": 0.78,
  base: 1.02,
};

/**
 * Cesta: el monitor lanza y el alumno golpea; el resto hace la sombra en la
 * fila y todos rotan. Cada turno es una lista "lanzamiento>golpe"; con "/"
 * se alternan secuencias distintas entre turnos.
 */
const feed: Template = ({ args, o, n, lv }) => {
  const st = new Stage(lv);
  const L = st.L;
  const seqs = args
    .join(" ")
    .replace(/,/g, " ")
    .split("/")
    .map((s) =>
      s
        .trim()
        .split(/\s+/)
        .map((p) => p.split(">"))
    );
  const flat = seqs.flat();
  const net = flat.some(([f]) => /^[VHR]/.test(f));
  const teams = Math.min(+(o.q ?? 1), 2, o.def ? n - 1 : n);
  const homeD = HOME[o.pos ?? "base"];
  const spots = teams === 2 ? [30, 70] : [+(o.x ?? 50)];
  const hasDef = !!o.def;
  const group = hasDef ? n - 1 : n;
  const queueY = 50 + Math.min(60, L * homeD + (homeD > 0.9 ? 8.5 : L * 0.42));

  // El monitor, con la cesta: en bola roja al lado del alumno; en las demás,
  // al otro lado de la red.
  const near = o.near !== undefined || (lv === "R" && !net);
  const rights = flat.filter(([f]) => /^.[fF]/.test(f)).length;
  const lefts = flat.filter(([f]) => /^.[bB]/.test(f)).length;
  const coachPos: Pt = near
    ? rights && !lefts
      ? [86, 50 + L * 0.5]
      : lefts && !rights
        ? [14, 50 + L * 0.5]
        : [o.own ? 92 : 50, 50 + L * 0.3]
    : [
        list(o.h).length > 4 || /(^|,)Mc/.test(`${o.z ?? ""},${o.k ?? ""}`)
          ? 92
          : o.def === "net"
            ? 68
            : 58,
        50 -
          L *
            +(
              o.cy ?? (net || o.def === "net" ? 0.55 : lv === "N" ? 0.52 : 0.34)
            ),
      ];

  const lines: number[][] = spots.map(() => []);
  const slot = (team: number, k: number): Pt =>
    k === 0
      ? [spots[team], 50 + L * homeD]
      : teams === 2
        ? [spots[team] + (team ? 13 : -13) * (k - 1), queueY]
        : [spots[0] - 38 + (k - 1) * 13, queueY];
  range(group).forEach((i) => {
    const team = i % teams;
    const k = lines[team].length;
    lines[team].push(
      st.add("alumno", slot(team, k), "N", k ? "sombra" : "listo")
    );
  });
  const def = hasDef
    ? st.add("alumno", o.def === "net" ? st.net("F") : [50, 50 - L * 1.02], "F")
    : null;
  const coach = st.add("monitor", coachPos, near ? "N" : "F");
  st.el({
    t: "basket",
    at: [
      coachPos[0] + (coachPos[0] > 80 ? 0 : 11),
      coachPos[1] + (coachPos[0] > 80 ? 5 : 0),
    ],
  });
  targets(st, o);
  for (const z of list(o.near_k)) {
    const l = st.landing(parseShot(z), "N", [50, 0]);
    st.el({ t: "cone", at: l.contact });
  }

  const say = words(o.say);
  const perTurn = Math.max(...seqs.map((s) => s.length)) * 1.9 + 1;
  const turns = Math.max(
    seqs.length,
    teams,
    Math.min(
      +(o.r ?? 6),
      Math.max(2, Math.min(group, Math.round(15 / perTurn)))
    )
  );
  range(turns).forEach((turn) => {
    const team = turn % teams;
    const seq = seqs[turn % seqs.length];
    const who = lines[team][0];
    const home = slot(team, 0);
    const actor = st.actors[who];
    actor.home = home;
    st.lane.N = teams === 2 ? { x: spots[team], k: 0.45 } : { x: 50, k: 1 };
    st.round();
    let pos = home;
    seq.forEach(([feedTok, shotTok], i) => {
      const f = parseShot(feedTok);
      const fl = st.flight(coachPos, f, "N");
      const stand = st.stance(fl.contact, "N", f);
      st.step({
        moves: [
          ...st.go(who, stand),
          // La "sombra": su pareja se coloca justo detrás y le imita.
          ...(o.dup && lines[team][1] !== undefined
            ? st.go(lines[team][1], [
                stand[0] + (stand[0] > 50 ? -11 : 11),
                stand[1] + 5,
              ])
            : []),
        ],
        balls: [{ ...fl.ball, peak: near ? 6 : fl.ball.peak }],
        swings: [coach],
        dur: near ? 0.8 : fl.dur,
        notes: say.length
          ? [
              {
                at: [coachPos[0], coachPos[1] - 9],
                text: say[(turn * seq.length + i) % say.length],
              },
            ]
          : undefined,
      });
      if (!shotTok) {
        st.step({ dur: 0.6, swings: [who] });
        return;
      }
      const s = parseShot(shotTok);
      const out = st.flight(fl.contact, s, "F");
      const last = i === seq.length - 1;
      if (/[+*]/.test(s.flags)) pos = st.net("N", 50 + (out.end[0] - 50) * 0.4);
      const moves: NonNullable<ChoreoStep["moves"]> = [];
      if (!last || o.back) moves.push(...st.go(who, pos));
      else if (/[+]/.test(s.flags)) moves.push(...st.go(who, pos));
      if (def !== null) {
        const d = st.actors[def];
        const goal = st.stance(out.contact, "F", s);
        const u = s.flags.includes("x") ? 0.55 : 1;
        moves.push(
          ...st.go(def, [
            d.pos[0] + (goal[0] - d.pos[0]) * u,
            o.def === "net" ? d.pos[1] : d.pos[1] + (goal[1] - d.pos[1]) * u,
          ])
        );
      }
      st.step({
        moves,
        balls: [out.ball],
        swings:
          o.dup && lines[team][1] !== undefined ? [who, lines[team][1]] : [who],
        dur: out.dur,
        ...(o.kn !== undefined ? { knock: [turn % list(o.k).length] } : {}),
      });
    });
    if (o.hold)
      st.step({
        dur: 1.1,
        notes: [
          {
            at: [st.actors[who].pos[0], st.actors[who].pos[1] - 7],
            text: o.hold.replace(/_/g, " "),
          },
        ],
      });
    // Rotación: el que golpea pasa al final de su fila.
    const line = lines[team];
    line.push(line.shift()!);
    const moves = line.flatMap((id, k) => {
      const a = st.actors[id];
      a.ambient = k ? "sombra" : "listo";
      a.home = slot(team, 0);
      const to = slot(team, k);
      const via: Pt[] =
        id === who && line.length > 1
          ? [[a.pos[0] > 50 ? 96 : 4, (a.pos[1] + queueY) / 2]]
          : [];
      return st.go(id, to, line.length > 1 ? via : []);
    });
    if (def !== null) moves.push(...st.go(def, st.actors[def].home));
    st.step({ moves, dur: 1 });
  });
  return st;
};

/**
 * Cesta por parejas: uno golpea de derecha y el otro de revés; tras cada
 * golpe rodean por detrás su cono y vuelven al centro.
 */
const coneLoop: Template = ({ o, n, lv }) => {
  const st = new Stage(lv);
  const L = st.L;
  const y = 50 + L * 0.86;
  const xs = [62, 38];
  const waitAt = (k: number): Pt => [k % 2 ? 6 : 94, y + 6 - (k >> 1) * 11];
  const all = range(n).map((i) =>
    st.add(
      "alumno",
      i < 2 ? [xs[i], y] : waitAt(i - 2),
      "N",
      i < 2 ? "listo" : "sombra"
    )
  );
  const coachPos: Pt = [50, 50 - L * 0.34];
  const coach = st.add("monitor", coachPos, "F");
  st.el({ t: "basket", at: [coachPos[0] + 11, coachPos[1]] });
  for (const x of xs) st.el({ t: "cone", at: [x, y + 9] });
  const say = words(o.say);
  const turns = n > 3 ? 2 : 1;
  let line = [...all];
  range(turns).forEach((t) => {
    st.round();
    const pair = line.slice(0, 2);
    range(4).forEach((k) => {
      const who = pair[k % 2];
      const home: Pt = [xs[k % 2], y];
      const feedShot = parseShot(k % 2 ? "Mb" : "Mf");
      const hit = parseShot(k % 2 ? "Db" : "Df");
      const fl = st.flight(coachPos, feedShot, "N");
      st.step({
        moves: st.go(who, st.stance(fl.contact, "N", feedShot)),
        balls: [fl.ball],
        swings: [coach],
        dur: fl.dur,
      });
      const out = st.flight(fl.contact, hit, "F");
      const side = k % 2 ? -1 : 1;
      st.step({
        moves: st.go(who, home, [
          [home[0] + side * 9, y + 5],
          [home[0] + side * 4, y + 15],
          [home[0] - side * 5, y + 12],
        ]),
        balls: [out.ball],
        swings: [who],
        dur: Math.max(1.5, out.dur),
        notes: say.length
          ? [{ at: [home[0], y - 14], text: say[k % say.length] }]
          : undefined,
      });
    });
    if (turns > 1) {
      // Entra la siguiente pareja y la que golpeaba pasa a esperar.
      line = [...line.slice(2), ...pair];
      st.step({
        moves: line.flatMap((id, i) => {
          const to: Pt = i < 2 ? [xs[i], y] : waitAt(i - 2);
          st.actors[id].ambient = i < 2 ? "listo" : "sombra";
          st.actors[id].home = to;
          return st.go(id, to);
        }),
        dur: 1.2,
        notes: t ? undefined : [{ at: [50, 50], text: "Cambio" }],
      });
    }
  });
  return st;
};

// ------------------------------------------------------------- Saque

const deuceX = (x: number) => x > 50;

/** Cuadro de saque en diagonal: bote y continuación de un saque. */
function serveTarget(st: Stage, side: Side, fromX: number, kind: string) {
  const s = sgn(side); // lado del sacador
  const deuce = (fromX - 50) * s > 0;
  const off = kind === "T" ? 5 : kind === "W" ? 31 : 18;
  const x = 50 - s * (deuce ? 1 : -1) * off;
  const d = st.lv === "R" ? 15 : st.lv === "N" ? 18 : 21;
  return { bounce: [x, 50 - s * d] as Pt, deuce };
}

const SERVE_SAY: Record<string, string> = {
  T: "A la T",
  W: "Abierto",
  B: "Al cuerpo",
};

const serve: Template = ({ args, o, n, lv }) => {
  const st = new Stage(lv);
  const L = st.L;
  const kinds = args.length ? args : ["T", "W"];
  const d = o.y === "sl" ? 0.56 * L : o.y === "34" ? 0.78 * L : L + 2;
  const nearN = Math.ceil(n / 2);
  const slots = [58, 42, 73, 27];
  const groups: Record<Side, number[]> = { N: [], F: [] };
  range(n).forEach((i) => {
    const side: Side = i < nearN ? "N" : "F";
    const k = side === "N" ? i : i - nearN;
    const s = sgn(side);
    groups[side].push(
      st.add("alumno", [50 + (slots[k] - 50) * s, 50 + s * d], side, "sombra")
    );
  });
  const coach = st.add("monitor", [105, 50 + 0.6 * L]);
  if (o.z !== undefined || o.k !== undefined) {
    const labels = list(o.z);
    [...new Set(kinds)].forEach((k, i) =>
      [58, 42].forEach((x) => {
        const t = serveTarget(st, "N", x, k).bounce;
        if (o.k !== undefined) st.el({ t: "cone", at: t });
        else
          st.el({
            t: "zone",
            from: [t[0] - 5.5, t[1] - 6],
            to: [t[0] + 5.5, t[1] + 6],
            ...(labels[i] ? { label: labels[i] } : {}),
          });
      })
    );
  }
  if (o.rope) {
    st.el({ t: "line", from: [6, 50], to: [94, 50] });
    st.el({ t: "text", at: [-6, 44], text: o.rope.replace(/_/g, " ") });
  }
  if (o.h !== undefined)
    for (const id of [...groups.N, ...groups.F]) {
      const a = st.actors[id];
      st.el({
        t: "hoop",
        at: [a.pos[0] + 5 * sgn(a.side), a.pos[1] - sgn(a.side) * 5],
      });
    }
  const back: Pt[] = [];
  const peak = o.spin !== undefined ? 11 : 5.5;
  range(Math.min(6, Math.max(4, kinds.length * 2))).forEach((r) => {
    const side: Side = r % 2 ? "F" : "N";
    const s = sgn(side);
    const kind = kinds[Math.floor(r / 2) % kinds.length];
    const ids = groups[side];
    st.round();
    const hand = (id: number): Pt => {
      const [x, y] = st.actors[id].pos;
      return [x + 4 * s, y - 2 * s];
    };
    const toss = (id: number) => {
      const h = hand(id);
      return { path: [h, [h[0] + 0.2, h[1] - 0.6 * s]] as Pt[], peak: 17 };
    };
    const coachMove = st.go(coach, [
      r % 2 ? 105 : 105,
      50 + (r % 2 ? -0.6 : 0.6) * L,
    ]);
    if (o.hand === undefined)
      st.step({
        moves: coachMove,
        balls: ids.map(toss),
        dur: 1,
        notes: o.say
          ? [
              {
                at: [50, 50 + s * L * 0.72],
                text: words(o.say)[r % words(o.say).length] || SERVE_SAY[kind],
              },
            ]
          : kinds.length > 1
            ? [{ at: [50, 50 + s * L * 0.72], text: SERVE_SAY[kind] }]
            : undefined,
      });
    if (o.toss !== undefined) {
      st.step({ dur: 0.6 });
      return;
    }
    const step =
      o.hand !== undefined
        ? coachMove
        : o.in !== undefined
          ? ids.flatMap((id) =>
              st.go(id, [st.actors[id].pos[0], st.actors[id].pos[1] - s * 6])
            )
          : [];
    st.step({
      moves: step,
      balls: ids.map((id) => {
        const h = hand(id);
        const from: Pt = o.in !== undefined ? [h[0], h[1] + s * 6] : h;
        const t = serveTarget(st, side, st.actors[id].pos[0], kind).bounce;
        const dy = (t[1] - from[1]) * 0.32;
        return {
          path: [from, t, [t[0] + (t[0] - from[0]) * 0.32, t[1] + dy]] as Pt[],
          bounces: [1],
          peak,
        };
      }),
      swings: ids,
      dur: o.spin !== undefined ? 1.15 : 0.9,
    });
    if (o.back !== undefined) {
      // Escalera de saques: cada acierto, un paso atrás.
      ids.forEach((id) => back.push(st.actors[id].pos));
      st.step({
        moves: ids.flatMap((id) =>
          st.go(id, [st.actors[id].pos[0], st.actors[id].pos[1] + s * L * 0.2])
        ),
        dur: 0.8,
      });
    } else if (o.in !== undefined)
      st.step({
        moves: ids.flatMap((id) => st.go(id, st.actors[id].home)),
        dur: 0.8,
      });
    else st.step({ dur: 0.4 });
  });
  return st;
};

// ------------------------------------------------------------- Puntos

/**
 * Puntos y peloteos guionizados. Cada ronda ("/") es un punto: empieza con
 * "S?" (saque T/W/B), "M:golpe" (pelota del monitor) o con un bote propio.
 *  t=1 | 2 | 21 | 12: jugadores por lado (el primero es quien empieza).
 *  a / b = net | mid | base: dónde empieza cada lado.
 */
const points: Template = ({ args, o, n, lv }) => {
  const st = new Stage(lv);
  const L = st.L;
  const [sa, sb] =
    o.t === "2"
      ? [2, 2]
      : o.t === "21"
        ? [2, 1]
        : o.t === "12"
          ? [1, 2]
          : [1, 1];
  const size = sa + sb;
  const scripts = args
    .join("")
    .split("/")
    .map((s) => s.split(",").filter(Boolean));
  const groups = Math.max(1, Math.floor(n / size));
  let rounds = Math.max(scripts.length, groups);
  const est = scripts.reduce((a, s) => a + s.length + 1.8, 0) / scripts.length;
  if (rounds * est > 26) rounds = Math.max(scripts.length, 2);
  const flip = o.noflip === undefined;

  const home = (
    side: Side,
    k: number,
    m: number,
    where: string | undefined
  ): Pt => {
    const s = sgn(side);
    const d =
      where === "net" ? 0.27 * L + 1 : where === "mid" ? 0.54 * L : L + 1;
    const xs = m === 2 ? [34, 66] : [50];
    return [50 + (xs[k] - 50) * s, 50 + s * d];
  };
  const bench = (k: number): Pt => [111, 58 + k * 12];

  const ids = range(n).map(() => -1);
  // Colocación inicial = primera ronda; el resto, junto a la pista.
  const lineup = (r: number) => {
    const g = r % groups;
    const order = range(size).map((i) => (g * size + i) % n);
    const side: Side = flip && r % 2 ? "F" : "N";
    return { a: order.slice(0, sa), b: order.slice(sa), side };
  };
  const serving = (r: number) =>
    scripts[r % scripts.length][0]?.startsWith("S");
  const place = (r: number) => {
    const { a, b, side } = lineup(r);
    const s = sgn(side);
    const deuce = r % 2 === 0;
    const pos = new Map<number, Pt>();
    const dob = size === 4;
    a.forEach((p, k) => {
      if (serving(r) && k === 0)
        pos.set(p, [
          50 + s * (deuce ? 7 : -7) * (dob ? 2 : 1),
          50 + s * (L + 2),
        ]);
      else if (serving(r) && dob)
        pos.set(p, st.net(side, 50 - s * (deuce ? 22 : -22)));
      else
        pos.set(
          p,
          home(side, k, sa, dob && o.f === "mix" ? (k ? "net" : "base") : o.a)
        );
    });
    b.forEach((p, k) => {
      if (serving(r) && k === 0)
        pos.set(p, [50 - s * (deuce ? 24 : -24), 50 - s * (L + 2)]);
      else if (serving(r) && dob)
        pos.set(p, st.net(other(side), 50 + s * (deuce ? 20 : -20)));
      else
        pos.set(
          p,
          home(
            other(side),
            k,
            sb,
            dob && o.f === "mix" ? (k ? "net" : "base") : o.b
          )
        );
    });
    return { pos, a, b, side };
  };
  const first = place(0);
  let w = 0;
  range(n).forEach((i) => {
    const p = first.pos.get(i);
    const side: Side = first.a.includes(i) ? "N" : "F";
    ids[i] = st.add(
      "alumno",
      p ?? bench(w++),
      p ? side : "N",
      p ? "listo" : "sombra"
    );
  });
  const needsCoach = scripts.some((s) => s[0]?.startsWith("M:"));
  const coachPos: Pt = o.coach === "in" ? [50, 50] : [-9, 50];
  const coach = st.add("monitor", coachPos);
  if (needsCoach) st.el({ t: "basket", at: [-9, 41] });
  targets(st, o);
  if (o.near_line) {
    const y = 50 + L * +o.near_line;
    st.el({ t: "line", from: [4, y], to: [96, y], dashed: true });
    if (flip)
      st.el({ t: "line", from: [4, 100 - y], to: [96, 100 - y], dashed: true });
  }
  if (o.band) {
    const h = +o.band;
    st.el({ t: "zone", from: [50 - h, 50 - L], to: [50 + h, 50 + L] });
  }
  if (o.half) {
    // Diagonal de derecha (a), de revés (b) o solo la mitad de un lado (F).
    const near: [Pt, Pt] =
      o.half === "b"
        ? [
            [0, 50],
            [50, 100],
          ]
        : [
            [50, 50],
            [100, 100],
          ];
    const far: [Pt, Pt] =
      o.half === "b"
        ? [
            [50, 0],
            [100, 50],
          ]
        : [
            [0, 0],
            [50, 50],
          ];
    if (o.half !== "F") st.el({ t: "zone", from: near[0], to: near[1] });
    st.el({ t: "zone", from: far[0], to: far[1] });
  }

  const say = words(o.say);
  range(rounds).forEach((r) => {
    const { pos, a, b, side } = place(r);
    if (r > 0) {
      let k = 0;
      const moves = range(n).flatMap((i) => {
        const p = pos.get(i);
        const actor = st.actors[ids[i]];
        const to = p ?? bench(k++);
        actor.side = p ? (a.includes(i) ? side : other(side)) : "N";
        actor.ambient = p ? "listo" : "sombra";
        const far = Math.abs(actor.pos[1] - to[1]) > 45;
        return st.go(ids[i], to, far ? [[104, 50]] : []);
      });
      st.step({
        moves,
        dur: 1.3,
        notes:
          groups > 1
            ? [
                {
                  at: [50, 50 - L * 0.5],
                  text: o.swap?.replace(/_/g, " ") ?? "Cambio",
                },
              ]
            : undefined,
      });
    }
    range(n).forEach((i) => {
      const p = pos.get(i);
      if (p) {
        const act = st.actors[ids[i]];
        const srv = serving(r) && (i === a[0] || i === b[0]);
        act.home = srv
          ? size === 4
            ? [50 + (p[0] - 50) * 0.9, p[1]]
            : [50, p[1]]
          : p;
      }
    });
    st.round();
    const teams = {
      [side]: a.map((i) => ids[i]),
      [other(side)]: b.map((i) => ids[i]),
    } as Record<Side, number[]>;
    const script = scripts[r % scripts.length];
    const notes = say.length
      ? [
          {
            at: [50, 50 + sgn(side) * L * 0.62] as Pt,
            text: say[r % say.length],
          },
        ]
      : undefined;
    const s = sgn(side);
    if (script[0].startsWith("S")) {
      const srv = teams[side][0];
      const ret = teams[other(side)][0];
      const [x, y] = st.actors[srv].pos;
      const h: Pt = [x + 4 * s, y - 2 * s];
      st.step({
        balls: [{ path: [h, [h[0] + 0.2, h[1] - 0.6 * s]], peak: 17 }],
        dur: 0.9,
        notes,
      });
      const t = serveTarget(st, side, x, script[0][1] ?? "W").bounce;
      const u = (50 - s * (L + 1) - h[1]) / (t[1] - h[1]);
      const contact: Pt = [
        Math.max(-4, Math.min(104, h[0] + (t[0] - h[0]) * u)),
        50 - s * (L + 1),
      ];
      const vol = script[0].includes("+");
      const right = (contact[0] - st.actors[ret].pos[0]) * -s > 0;
      const stand: Pt = [contact[0] + (right ? 4 : -4) * s, contact[1] - s];
      const mv = [
        ...st.go(ret, stand),
        ...st.go(
          srv,
          vol
            ? st.net(
                side,
                size === 4 ? (deuceX(st.actors[srv].pos[0]) ? 66 : 34) : 50
              )
            : st.actors[srv].home
        ),
      ];
      if (script.length === 1) {
        st.step({
          moves: mv,
          balls: [{ path: [h, t, contact], bounces: [1], peak: 5.5 }],
          swings: [srv],
          dur: 0.9,
        });
        st.step({ dur: 0.5 });
      } else {
        st.step({
          moves: mv,
          balls: [{ path: [h, t, contact], bounces: [1], peak: 5.5 }],
          swings: [srv],
          dur: 0.9,
        });
        st.rally(teams, script.slice(1), {
          side: other(side),
          hitter: ret,
          from: contact,
        });
      }
    } else if (script[0].startsWith("M:")) {
      const toks = [script[0].slice(2), ...script.slice(1)];
      st.rally(teams, toks, {
        side: other(side),
        feeder: coach,
        from: [coachPos[0] + 3, coachPos[1]],
        notes,
      });
    } else st.rally(teams, script, { side, notes });
  });
  return st;
};

// ------------------------------------------------- Peloteo por parejas

const DIST: Record<string, number> = {
  net: 0.27,
  mini: 0.5,
  mid: 0.76,
  base: 1.02,
};

/**
 * Parejas peloteando a la vez, cada una en su pasillo o en su diagonal.
 *  d=near[:far] distancia; cross=f|b|x; prog: retroceden al acertar.
 *  Los argumentos son los matices de cada golpe ("-" normal, s, l, t, p, v…).
 */
const lanes: Template = ({ args, o, n, lv }) => {
  const st = new Stage(lv);
  const L = st.L;
  const k = Math.max(1, Math.floor(n / 2));
  const [dn, df] = (o.d ?? "base").split(":");
  const nearD = DIST[dn] * L;
  const farD = DIST[df ?? dn] * L;
  let xn: number[];
  let xf: number[];
  if (o.cross === "x" && k === 2) {
    xn = [76, 24];
    xf = [24, 76];
  } else if (o.cross) {
    xn = k === 3 ? [88, 71, 54] : k === 2 ? [84, 62] : [74];
    xf = xn.map((x) => x - (k === 3 ? 42 : 46));
    if (o.cross === "b") {
      xn = xn.map((x) => 100 - x);
      xf = xf.map((x) => 100 - x);
    }
  } else {
    xn = k === 3 ? [18, 50, 82] : k === 2 ? [28, 72] : [50];
    xf = xn;
  }
  if (o.band !== undefined) {
    // Todo ocurre dentro de la franja central.
    xn = k === 3 ? [32, 50, 68] : k === 2 ? [38, 62] : [50];
    xf = xn;
  }
  const near = xn.map((x) => st.add("alumno", [x, 50 + nearD], "N"));
  const far = xf.map((x) => st.add("alumno", [x, 50 - farD], "F"));
  if (n % 2) st.add("alumno", [111, 60], "N", "sombra");
  const coach = st.add("monitor", [-9, 50]);
  targets(st, { ...o, z: "" });
  if (o.z !== undefined) {
    // "fondo": pasada la línea de saque; "amplia": lejos de las líneas.
    const [x, d0, d1] = o.z === "amplia" ? [14, 0.5, 0.86] : [2, 0.56, 1];
    for (const s of [1, -1])
      st.el({
        t: "zone",
        from: [x, 50 + s * d0 * L],
        to: [100 - x, 50 + s * d1 * L],
      });
  }
  if (o.band !== undefined)
    st.el({ t: "zone", from: [30, 50 - L], to: [70, 50 + L] });
  if (o.line)
    for (const x of xn)
      st.el({ t: "line", from: [x - 9, 50], to: [x + 9, 50] });
  const shots = args.length ? args : ["-", "-", "-", "-", "-", "-"];
  let count = shots.length % 2 ? [...shots, ...shots] : shots;
  // Al menos seis golpes: si no, el bucle queda demasiado corto.
  while (count.length < (nearD + farD < 1.6 * L ? 8 : 6))
    count = [...count, ...count];
  const say = words(o.say);
  count.forEach((flags, i) => {
    if (i % 2 === 0) st.round();
    const prog = o.prog !== undefined ? Math.floor(i / 2) : 0;
    const grow = 1 + prog * 0.42;
    const moves: NonNullable<ChoreoStep["moves"]> = [];
    const balls = near.map((_, lane) => {
      const fwd = (i + lane) % 2 === 0;
      const from = st.actors[fwd ? near[lane] : far[lane]];
      const to = st.actors[fwd ? far[lane] : near[lane]];
      const s = sgn(from.side);
      const a: Pt = [from.pos[0] + 3.5 * s, from.pos[1] - s];
      const sway = ((i * 7 + lane * 5) % 3) - 1;
      const dTo = (to.side === "N" ? nearD : farD) * grow;
      const goal: Pt = [
        to.home[0] + sway * (o.cross || k === 3 ? 2 : 4),
        50 + sgn(to.side) * Math.min(L * 1.02, dTo),
      ];
      moves.push(...st.go(to.id, goal));
      const c: Pt = [goal[0] + 3.5 * sgn(to.side), goal[1] - sgn(to.side)];
      const air =
        flags.includes("v") ||
        flags.includes("g") ||
        Math.abs(goal[1] - 50) < 0.36 * L;
      // Bota a tres cuartos del que recibe, sea cual sea la distancia.
      const da = Math.abs(a[1] - 50);
      const dc = Math.abs(c[1] - 50);
      const u = (da + 0.74 * dc) / (da + dc);
      const b: Pt = [a[0] + (c[0] - a[0]) * u, a[1] + (c[1] - a[1]) * u];
      const base = Math.abs(a[1] - c[1]) < 40 ? 6 : 9;
      const peak = flags.includes("g")
        ? 0.4
        : flags.includes("l")
          ? 20
          : flags.includes("t")
            ? 12
            : flags.includes("s")
              ? 4
              : flags.includes("p")
                ? 5
                : base;
      return air
        ? {
            path: [a, c],
            peak: flags.includes("g") ? 0.4 : flags.includes("l") ? 18 : 5,
          }
        : { path: [a, b, c], bounces: [1], peak };
    });
    st.step({
      moves,
      balls,
      swings: near.map((_, lane) =>
        (i + lane) % 2 === 0 ? near[lane] : far[lane]
      ),
      dur: flags.includes("l")
        ? 1.4
        : flags.includes("p")
          ? 0.75
          : Math.max(0.75, 0.55 + (nearD + farD) / 200),
      notes: say.length
        ? [{ at: [50, 50], text: say[i % say.length] }]
        : undefined,
    });
  });
  void coach;
  return st;
};

// ------------------------------------------------- Trabajo físico

const motion = (kind: string, [x, y]: Pt, k = 1): Pt[] => {
  switch (kind) {
    case "jump":
      return [
        [x, y],
        [x, y - 3.6],
        [x, y],
        [x, y - 3.6],
        [x, y],
        [x, y - 3.6],
        [x, y],
      ];
    case "side":
      return [
        [x, y],
        [x + 6 * k, y - 1.5],
        [x, y],
        [x - 6 * k, y - 1.5],
        [x, y],
      ];
    case "squat":
      return [
        [x, y],
        [x, y + 1.8],
        [x, y],
        [x, y + 1.8],
        [x, y],
      ];
    case "lunge":
      return [
        [x, y],
        [x, y - 5],
        [x, y],
        [x + 1, y - 5],
        [x, y],
      ];
    case "rot":
      return [
        [x, y],
        [x + 5 * k, y],
        [x - 5 * k, y],
        [x + 5 * k, y],
        [x, y],
      ];
    case "run":
      return [
        [x, y],
        [x, y - 8],
        [x, y + 1],
        [x, y - 8],
        [x, y],
      ];
    case "one":
      return [
        [x, y],
        [x + 1.5, y - 0.4],
        [x - 1.5, y + 0.4],
        [x + 1.5, y],
        [x, y],
      ];
    default: // hold: aguantar la postura
      return [
        [x, y],
        [x + 0.5, y - 0.5],
        [x, y],
      ];
  }
};

/** Todo el grupo hace el mismo ejercicio frente al monitor. "Texto:tipo". */
const gym: Template = ({ args, o, n, lv }) => {
  const st = new Stage(lv);
  const rows = n > 4 ? 2 : 1;
  const per = Math.ceil(n / rows);
  const pts = range(n).map((i): Pt => {
    const r = Math.floor(i / per);
    const inRow = r === rows - 1 ? n - per * (rows - 1) : per;
    return [spread(inRow, 14, 86)[i % per], rows === 2 ? 72 + r * 18 : 80];
  });
  const st0 = pts.map((p) => st.add("alumno", p, "N", "quieto"));
  const coach = st.add("monitor", [50, 60]);
  if (o.ladder !== undefined)
    pts.forEach(([x, y]) =>
      st.el({ t: "line", from: [x - 7, y + 4], to: [x + 7, y + 4] })
    );
  if (o.mat !== undefined)
    pts.forEach(([x, y]) =>
      st.el({ t: "zone", from: [x - 9, y - 4], to: [x + 9, y + 4] })
    );
  if (o.fence !== undefined)
    st.el({ t: "line", from: [2, 100], to: [98, 100] });
  const items = args.map((a) => a.replace(/_/g, " ").split(":"));
  items.forEach(([label, kind = "hold"], i) => {
    range(2).forEach((rep) => {
      if (rep === 0) st.round();
      st.step({
        moves: st0.map((id, k) => ({
          who: id,
          path: motion(kind, st.actors[id].pos, (k + rep) % 2 ? -1 : 1),
        })),
        dur: kind === "hold" ? 1.7 : 1.5,
        notes: [{ at: [50, 38], text: label }],
      });
    });
    void i;
  });
  void coach;
  return st;
};

const STATION_SPOTS: Pt[] = [
  [20, 16],
  [80, 16],
  [80, 84],
  [20, 84],
  [80, 50],
  [20, 50],
];

/** Circuito por estaciones rotulado: cada uno trabaja en la suya y rotan. */
const circ: Template = ({ args, n, lv }) => {
  const st = new Stage(lv);
  const items = args.map((a) => a.replace(/_/g, " ").split(":"));
  // Recorrido en el sentido de las agujas, para que nadie se cruce.
  const order =
    items.length <= 4
      ? [0, 1, 2, 3]
      : items.length === 5
        ? [0, 1, 4, 2, 3]
        : [0, 1, 4, 2, 3, 5];
  const spots = items.map((_, i) => STATION_SPOTS[order[i]]);
  spots.forEach(([x, y], i) => {
    st.el({ t: "cone", at: [x > 50 ? x + 14 : x - 14, y] });
    st.el({ t: "text", at: [x + (x > 50 ? -13 : 11), y], text: items[i][0] });
  });
  const seat = (station: number, k: number): Pt => {
    const crowd = Math.ceil(n / items.length);
    const [x, y] = spots[station];
    return [x, y + (k - (crowd - 1) / 2) * 6.6];
  };
  const at = range(n).map((i) => i % items.length);
  const place = () => {
    const used = new Map<number, number>();
    return at.map((s) => {
      const k = used.get(s) ?? 0;
      used.set(s, k + 1);
      return seat(s, k);
    });
  };
  const ids = place().map((p) => st.add("alumno", p, "N", "quieto"));
  st.add("monitor", [50, items.length > 4 ? 66 : 50]);
  range(Math.min(4, items.length)).forEach(() => {
    st.round();
    range(2).forEach((rep) =>
      st.step({
        moves: ids.map((id, i) => ({
          who: id,
          path: motion(
            items[at[i]][1] ?? "hold",
            st.actors[id].pos,
            (i + rep) % 2 ? -1 : 1
          ),
        })),
        dur: 1.5,
      })
    );
    at.forEach((s, i) => (at[i] = (s + 1) % items.length));
    const next = place();
    st.step({
      moves: ids.flatMap((id, i) => st.go(id, next[i])),
      dur: 1.2,
      notes: [{ at: [50, 40], text: "Rotan" }],
    });
  });
  return st;
};

/** Recorrido cerrado que el grupo hace en fila, sin parar. */
function train(
  st: Stage,
  n: number,
  loop: Pt[],
  opts: {
    swing?: number[];
    laps?: number;
    gap?: number;
    label?: string[];
    dur?: number;
  } = {}
) {
  const m = loop.length;
  const gap = opts.gap ?? Math.max(1, Math.floor(m / n));
  const start = range(n).map((i) => (i * gap) % m);
  const ids = start.map((s) => st.add("alumno", loop[s], "N", "quieto"));
  const total = m * (opts.laps ?? 1);
  const per = Math.max(1, Math.round(total / 9));
  const idx = [...start];
  for (let c = 0; c < total; c += per) {
    const take = Math.min(per, total - c);
    st.round();
    const swings: number[] = [];
    const moves = ids.map((id, i) => {
      const path: Pt[] = [loop[idx[i] % m]];
      for (let j = 1; j <= take; j++) {
        path.push(loop[(idx[i] + j) % m]);
        if (opts.swing?.includes((idx[i] + j) % m)) swings.push(id);
      }
      idx[i] = (idx[i] + take) % m;
      st.actors[id].pos = path[path.length - 1];
      return { who: id, path };
    });
    const step = Math.floor(c / per);
    st.step({
      moves,
      linear: true,
      swings,
      dur: opts.dur ?? 1.25,
      notes: opts.label?.length
        ? [
            {
              at: [50, 50],
              text: opts.label[
                Math.floor((step * opts.label.length) / Math.ceil(total / per))
              ],
            },
          ]
        : undefined,
    });
  }
  return ids;
}

const rect = (x0: number, y0: number, x1: number, y1: number, k = 3): Pt[] => {
  const seg = (a: Pt, b: Pt, m: number) =>
    range(m).map(
      (i): Pt => [
        a[0] + ((b[0] - a[0]) * i) / m,
        a[1] + ((b[1] - a[1]) * i) / m,
      ]
    );
  return [
    ...seg([x0, y0], [x1, y0], k),
    ...seg([x1, y0], [x1, y1], k),
    ...seg([x1, y1], [x0, y1], k),
    ...seg([x0, y1], [x0, y0], k),
  ];
};

/** Desplazamientos: carreras, conos, escalera, aros… */
const run: Template = ({ args, o, n, lv }) => {
  const st = new Stage(lv);
  const kind = args[0];
  const label = words(o.say);
  const coachAt = (p: Pt) => st.add("monitor", p);
  switch (kind) {
    case "lateral": {
      // Cada uno en su calle, de cono a cono.
      const ys = n > 4 ? spread(n, 8, 92) : [12, 34, 66, 88].slice(0, n);
      const ids = ys.map((y) => st.add("alumno", [22, y], "N", "quieto"));
      ys.forEach((y) =>
        [14, 86].forEach((x) => st.el({ t: "cone", at: [x, y] }))
      );
      coachAt([111, 50]);
      range(6).forEach((i) => {
        st.round();
        const goal = i % 2 ? 22 : 78;
        st.step({
          moves: ids.flatMap((id) => st.go(id, [goal, st.actors[id].pos[1]])),
          dur: o.slow ? 1.8 : 1.2,
          notes: label.length
            ? [
                {
                  at: [50, 50],
                  text: label[Math.floor((i * label.length) / 6)],
                },
              ]
            : undefined,
        });
        st.step({ dur: 0.45, swings: o.sw ? ids : [] });
      });
      return st;
    }
    case "frenada": {
      // Salida, frenada en la línea y vuelta.
      const xs = spread(n, 12, 88);
      const ids = xs.map((x) => st.add("alumno", [x, 98], "N", "quieto"));
      st.el({ t: "line", from: [4, 66], to: [96, 66], dashed: true });
      coachAt([50, 54]);
      range(3).forEach(() => {
        st.round();
        st.step({
          moves: ids.flatMap((id, i) => st.go(id, [xs[i], 69])),
          dur: 0.9,
          notes: [{ at: [50, 42], text: label[0] ?? "¡Ya!" }],
        });
        st.step({
          dur: 0.9,
          notes: [{ at: [50, 42], text: label[1] ?? "Freno" }],
        });
        st.step({
          moves: ids.flatMap((id, i) =>
            st.go(
              id,
              o.diag !== undefined ? [xs[(i + 1) % n], 98] : [xs[i], 98]
            )
          ),
          dur: 1.3,
          notes: [{ at: [50, 42], text: label[2] ?? "Vuelvo" }],
        });
      });
      return st;
    }
    case "abanico":
    case "estrella": {
      // Dos grupos, uno por campo: sale uno y vuelve al centro.
      const L = st.L;
      const cones: Pt[] =
        kind === "abanico"
          ? [
              [12, 0.86],
              [20, 0.4],
              [50, 0.24],
              [80, 0.4],
              [88, 0.86],
            ].map(([x, d]) => [x, d] as Pt)
          : [
              [10, 1],
              [22, 0.45],
              [50, 0.22],
              [78, 0.45],
              [90, 1],
            ];
      const sides: Side[] = ["N", "F"];
      const groups = sides.map((side, g) => {
        const s = sgn(side);
        cones.forEach(([x, d]) =>
          st.el({ t: "cone", at: [x, 50 + s * d * L] })
        );
        const m = g === 0 ? Math.ceil(n / 2) : Math.floor(n / 2);
        return range(m).map((k) =>
          st.add(
            "alumno",
            k === 0
              ? [50, 50 + s * L * 0.98]
              : [50 + (k % 2 ? 11 : -11), 50 + s * (L + 8)],
            side
          )
        );
      });
      coachAt([-9, 50]);
      const seq = o.order ? o.order.split("").map(Number) : [0, 3, 2, 1, 4, 2];
      seq.forEach((c, i) => {
        st.round();
        const out = groups.map((g, k) => ({
          id: g[i % g.length],
          s: sgn(sides[k]),
          next: g[(i + 1) % g.length],
          g,
        }));
        st.step({
          moves: out.flatMap(({ id, s }) => {
            const [x, d] = cones[s > 0 ? c : cones.length - 1 - c];
            return st.go(id, [
              x + (x > 50 ? -7 : x < 50 ? 7 : 0),
              50 + s * d * L + (x === 50 ? s * 5 : 0),
            ]);
          }),
          dur: 0.95,
          notes: label.length
            ? [{ at: [50, 50], text: label[i % label.length] }]
            : undefined,
        });
        st.step({ dur: 0.4, swings: o.sw ? out.map((v) => v.id) : [] });
        st.step({
          moves: out.flatMap(({ id, s, next, g }) => {
            if (g.length === 1) return st.go(id, [50, 50 + s * L * 0.98]);
            const spot = st.actors[next].pos;
            return [
              ...st.go(next, [50, 50 + s * L * 0.98]),
              ...st.go(id, spot),
            ];
          }),
          dur: 1,
        });
      });
      return st;
    }
    case "zigzag":
    case "ajuste": {
      const ys = [14, 28, 42, 58, 72, 86];
      const xs =
        kind === "zigzag" ? [30, 52, 30, 52, 30, 52] : [24, 50, 34, 58, 28, 46];
      ys.forEach((y, i) => st.el({ t: "cone", at: [xs[i], y] }));
      const go = ys.map((y, i): Pt => [xs[i] + (i % 2 ? 10 : -10), y]);
      const back: Pt[] = spread(6, 94, 6).map((y) => [88, y]);
      train(st, n, [...go, [60, 98], ...back, [60, 3]], {
        swing: o.sw || kind === "ajuste" ? [1, 3, 5] : [],
        label,
      });
      coachAt([111, 50]);
      return st;
    }
    case "escalera":
    case "aros": {
      const ys = [20, 27, 34, 41, 48, 55, 62, 69];
      if (kind === "escalera")
        st.el({ t: "ladder", from: [30, 18], to: [30, 71] });
      else ys.forEach((y, i) => st.el({ t: "hoop", at: [i % 2 ? 34 : 24, y] }));
      const go = ys.map(
        (y, i): Pt => [
          kind === "aros" ? (i % 2 ? 34 : 24) : 30 + (i % 2 ? 3 : -3),
          y,
        ]
      );
      const back: Pt[] = [
        [34, 84],
        [52, 94],
        [74, 90],
        [86, 74],
        [88, 56],
        [88, 38],
        [84, 20],
        [66, 9],
        [44, 9],
      ];
      train(st, n, [...go, ...back], {
        swing: o.sw !== undefined ? [go.length + 1, go.length + 2] : [],
        label,
      });
      coachAt([111, 50]);
      return st;
    }
    case "obstaculos": {
      [
        [14, 88],
        [14, 76],
      ].forEach((p) => st.el({ t: "hoop", at: p as Pt }));
      [
        [12, 60],
        [24, 50],
        [12, 40],
        [24, 30],
      ].forEach((p) => st.el({ t: "cone", at: p as Pt }));
      [
        [40, 14],
        [54, 14],
        [68, 14],
      ].forEach(([x, y]) =>
        st.el({ t: "line", from: [x, y - 4], to: [x, y + 4] })
      );
      st.el({ t: "ladder", from: [86, 26], to: [86, 62] });
      train(
        st,
        n,
        [
          [14, 90],
          [14, 78],
          [22, 62],
          [14, 52],
          [22, 42],
          [14, 32],
          [24, 16],
          [38, 12],
          [54, 12],
          [70, 12],
          [85, 22],
          [86, 36],
          [86, 50],
          [86, 64],
          [78, 84],
          [50, 94],
          [30, 96],
        ],
        { label }
      );
      coachAt([50, 50]);
      return st;
    }
    case "cuadrado":
      [
        [14, 60],
        [86, 60],
        [86, 94],
        [14, 94],
      ].forEach(([x, y]) => st.el({ t: "cone", at: [x, y] }));
      train(st, n, rect(22, 63, 78, 91), { label });
      coachAt([50, 77]);
      return st;
    case "lineas":
      train(st, n, [...rect(4, 1, 96, 99, 4)], {
        label,
        dur: o.slow ? 2 : 1.25,
      });
      coachAt([-9, 50]);
      return st;
    default:
      throw new Error(`Recorrido desconocido: ${kind}`);
  }
};

/** Trote alrededor de la pista con paradas de movilidad. */
const jog: Template = ({ args, n, lv, o }) => {
  const st = new Stage(lv);
  const loop = rect(3, 4, 97, 96, 4);
  const ids = train(st, n, loop, { gap: 1, laps: 0.5, dur: 1.1 });
  st.add("monitor", [50, 42]);
  args.forEach((a) => {
    const [label, kind = "side"] = a.replace(/_/g, " ").split(":");
    st.round();
    range(2).forEach((rep) =>
      st.step({
        moves: ids.map((id, i) => ({
          who: id,
          path: motion(kind, st.actors[id].pos, (i + rep) % 2 ? -1 : 1),
        })),
        dur: 1.3,
        notes: [{ at: [50, 55], text: label }],
      })
    );
  });
  void o;
  return st;
};

// ------------------------------------------------- En grupo

/** Corro o semicírculo: charla, estiramientos, respiración. */
const circle: Template = ({ args, o, n, lv }) => {
  const st = new Stage(lv);
  const kind = args[0];
  const c: Pt = [50, 74];
  const talk = kind === "charla";
  const ring = (i: number, r: number): Pt => {
    const a = talk
      ? Math.PI * (0.12 + (0.76 * i) / Math.max(1, n - 1))
      : (i / (n + 1)) * Math.PI * 2 - Math.PI / 2 + (Math.PI * 2) / (n + 1);
    return talk
      ? [c[0] + Math.cos(a) * 40 * r, c[1] - 8 + Math.sin(a) * 23 * r]
      : [c[0] + Math.cos(a) * 36 * r, c[1] + Math.sin(a) * 19 * r];
  };
  const ids = range(n).map((i) => st.add("alumno", ring(i, 1), "N", "listo"));
  const coach = st.add("monitor", talk ? [c[0], c[1] - 19] : [c[0], c[1] - 19]);
  if (o.board !== undefined) st.el({ t: "board", at: [c[0] - 26, c[1] - 20] });
  if (kind === "tumbados")
    ids.forEach((id) => {
      const [x, y] = st.actors[id].pos;
      st.el({ t: "zone", from: [x - 9, y - 4], to: [x + 9, y + 4] });
    });
  const said = words(o.say);
  const count = Math.max(4, said.length, o.speak !== undefined ? n : 0);
  range(count).forEach((i) => {
    st.round();
    const word = said.length ? said[i % said.length] : undefined;
    const at = c;
    if (o.speak !== undefined) {
      // Habla cada uno por turno.
      const who = ids[i % n];
      const [x, y] = st.actors[who].pos;
      st.step({
        moves: [
          {
            who,
            path: [
              [x, y],
              [x + (c[0] - x) * 0.18, y + (c[1] - y) * 0.18],
              [x, y],
            ],
          },
        ],
        swings: [who],
        dur: 1.9,
        notes: [
          {
            at: [c[0], c[1] - (talk ? 2 : 0)],
            text: word ?? "Habla",
          },
        ],
      });
      return;
    }
    if (kind === "respira" || kind === "tumbados") {
      const breath = (r: number) =>
        ids.map((id, k) => ({
          who: id,
          path: [st.actors[id].pos, ring(k, r)] as Pt[],
        }));
      const grow = kind === "respira" ? 1.16 : 1.03;
      st.step({
        moves: breath(grow),
        dur: 2,
        notes: [{ at, text: said[0] ?? "Inspiro" }],
      });
      ids.forEach((id, k) => (st.actors[id].pos = ring(k, grow)));
      st.step({
        moves: breath(1),
        dur: 2.4,
        notes: [{ at, text: said[1] ?? "Suelto" }],
      });
      ids.forEach((id, k) => (st.actors[id].pos = ring(k, 1)));
      return;
    }
    if (kind === "estira")
      st.step({
        moves: ids.map((id, k) => ({
          who: id,
          path: motion(
            k % 2 ? "one" : "rot",
            st.actors[id].pos,
            i % 2 ? 0.5 : -0.5
          ),
        })),
        dur: 2.3,
        notes: word ? [{ at, text: word }] : undefined,
      });
    else {
      const [x, y] = st.actors[coach].pos;
      const nod = ids[i % n];
      const [nx, ny] = st.actors[nod].pos;
      st.step({
        moves: [
          {
            who: coach,
            path: [
              [x, y],
              [x + (i % 2 ? 7 : -7), y + 1],
              [x, y],
            ],
          },
          {
            who: nod,
            path: [
              [nx, ny],
              [nx, ny - 2],
              [nx, ny],
            ],
          },
        ],
        dur: 2,
        notes: word ? [{ at: [c[0], c[1] - 2], text: word }] : undefined,
      });
    }
  });
  return st;
};

/** Parejas frente a frente: conversación, espejo, estiramiento asistido. */
const duo: Template = ({ args, o, n, lv }) => {
  const st = new Stage(lv);
  const kind = args[0];
  const k = Math.max(1, Math.floor(n / 2));
  const xs = k === 3 ? [16, 50, 84] : k === 2 ? [28, 72] : [50];
  const gap = kind === "espejo" ? 10 : 6;
  const cy = kind === "espejo" ? 50 : 76;
  const a = xs.map((x) => st.add("alumno", [x, cy + gap], "N", "quieto"));
  const b = xs.map((x) => st.add("alumno", [x, cy - gap], "F", "quieto"));
  // Con un número impar, el último trabaja junto a una pareja.
  if (n % 2) st.add("alumno", [k === 1 ? 72 : 50, cy + gap], "N", "sombra");
  st.add("monitor", [50, kind === "espejo" ? 88 : 50]);
  const said = words(o.say);
  range(6).forEach((i) => {
    st.round();
    const lead = Math.floor(i / 3) % 2 ? b : a;
    const word = said.length
      ? said[Math.floor((i * said.length) / 6)]
      : undefined;
    const notes = word
      ? [{ at: [50, kind === "espejo" ? 28 : 94] as Pt, text: word }]
      : undefined;
    if (kind === "espejo") {
      const dx = [10, -10, 0][i % 3];
      st.step({
        moves: [...a, ...b].flatMap((id, j) =>
          st.go(id, [xs[j % k] + dx, st.actors[id].home[1]])
        ),
        dur: 1.5,
        notes,
        swings: lead,
      });
    } else if (kind === "habla")
      st.step({
        moves: lead.map((id) => {
          const [x, y] = st.actors[id].pos;
          return {
            who: id,
            path: [
              [x, y],
              [x + 2, y - sgn(st.actors[id].side) * 2],
              [x, y],
            ] as Pt[],
          };
        }),
        swings: i % 2 ? b : a,
        dur: 1.7,
        notes,
      });
    else
      st.step({
        moves: [...a, ...b].map((id, j) => ({
          who: id,
          path: motion(kind, st.actors[id].pos, j % 2 ? 1 : -1),
        })),
        dur: 1.8,
        notes,
      });
  });
  return st;
};

/** Persecución: uno o dos pillan; con `lines` solo se pisan las líneas. */
const tag: Template = ({ o, n, lv }) => {
  const st = new Stage(lv);
  const chasers = Math.min(+(o.p ?? 1), n - 1);
  const runners0 = n - chasers;
  const T = 9;
  const half = o.half !== undefined;
  const line = rect(12.5, 23, 87.5, 77, 6);
  const big = rect(12.5, 1, 87.5, 99, 6);
  const pos = (i: number, t: number): Pt => {
    if (o.lines !== undefined) {
      const loop = i % 2 ? big : line;
      const u = ((((t / T) * (i % 4 < 2 ? 1 : -1) + i / n) % 1) + 1) % 1;
      const f = u * loop.length;
      const a = loop[Math.floor(f) % loop.length];
      const b = loop[(Math.floor(f) + 1) % loop.length];
      return [a[0] + (b[0] - a[0]) * (f % 1), a[1] + (b[1] - a[1]) * (f % 1)];
    }
    const w = (t / T) * Math.PI * 2;
    const x = 50 + 38 * Math.sin(w + (i / runners0) * Math.PI * 2);
    const y = Math.sin(w * 2 + i * 2.6);
    return [x, half ? 76 + 18 * y : 50 + 40 * y];
  };
  const runners = n - chasers;
  const free = range(runners).map((i) =>
    st.add("alumno", pos(i, 0), "N", "quieto")
  );
  const chase = range(chasers).map((c) =>
    st.add("rival", pos(c, -0.75), "N", "quieto", "P")
  );
  st.add("monitor", [-9, 50]);
  if (o.k !== undefined)
    for (const at of [
      [22, 22],
      [78, 22],
      [50, 50],
      [22, 78],
      [78, 78],
    ] as Pt[])
      st.el({ t: "cone", at });
  if (o.z !== undefined)
    for (const s of [1, -1])
      st.el({
        t: "zone",
        from: [12.5, 50 + s * 4],
        to: [87.5, 50 + s * 28],
        label: "Zona segura",
      });
  range(T).forEach((t) => {
    st.round();
    const seg = (i: number, d: number) =>
      range(5).map((k) => pos(i, t + d + k / 4));
    st.step({
      moves: [
        ...free.map((id, i) => ({ who: id, path: seg(i, 0) })),
        ...chase.map((id, c) => ({ who: id, path: seg(c, -0.75) })),
      ],
      linear: true,
      dur: 1.25,
      balls:
        o.ball === "pase" && chase.length > 1
          ? [
              {
                path: [pos(0, t + (t % 2 ? 0.25 : -0.75) + 0), pos(1, t + 0.2)],
                peak: 7,
              },
            ]
          : o.ball === "mano" || o.ball === "bote"
            ? free.map((_, i) => ({
                path: seg(i, 0).map(([x, y]): Pt => [x + 5.5, y]),
                bounces: o.ball === "bote" ? [1, 2, 3] : [],
                peak: o.ball === "bote" ? 3 : 0,
                carried: true,
              }))
            : undefined,
      notes: o.say
        ? [
            {
              at: [50, half ? 22 : 50],
              text: words(o.say)[Math.floor((t * words(o.say).length) / T)],
            },
          ]
        : undefined,
    });
    free.forEach((id, i) => (st.actors[id].pos = pos(i, t + 1)));
    chase.forEach((id, c) => (st.actors[id].pos = pos(c, t + 0.25)));
  });
  return st;
};

/** El cartero: deja la carta detrás de uno del corro y este le persigue. */
const postman: Template = ({ o, n, lv }) => {
  const st = new Stage(lv);
  const c: Pt = [50, 74];
  const seats = n - 1;
  const ring = (a: number, r: number): Pt => [
    c[0] + Math.cos(a) * 21 * r,
    c[1] + Math.sin(a) * 10 * r,
  ];
  const ang = (i: number) => (i / seats) * Math.PI * 2;
  const arc = (from: number, to: number, r: number) =>
    range(13).map((k) => ring(from + ((to - from) * k) / 12, r));
  const sitting = range(seats).map((i) =>
    st.add("alumno", ring(ang(i), 1), "N", "quieto")
  );
  let mail = st.add("alumno", ring(ang(0) - 0.6, 1.75), "N", "quieto");
  st.add("monitor", [-9, 50]);
  const text = words(o.say)[0] ?? "¡Carta para ti!";
  let a = ang(0) - 0.6;
  range(2).forEach((r) => {
    st.round();
    // Da la vuelta por fuera con la carta y la deja detrás de uno.
    const seat = (r * 2 + 2) % seats;
    let drop = ang(seat);
    while (drop < a + 2) drop += Math.PI * 2;
    const walk = arc(a, drop, 1.75);
    st.go(mail, walk[walk.length - 1]);
    st.step({
      moves: [{ who: mail, path: walk }],
      balls: [{ path: walk.map(([x, y]) => [x + 5, y]), carried: true }],
      linear: true,
      dur: 2.6,
    });
    const letter = ring(drop, 1.75);
    const chaser = sitting[seat];
    // El cartero huye, da la vuelta entera y se sienta en el hueco.
    const flee = arc(drop, drop + Math.PI * 2 - 0.05, 1.75);
    const chase = [ring(drop, 1), ...arc(drop - 0.2, drop + 4.9, 1.75)];
    const carry = (path: Pt[]) => path.map(([x, y]): Pt => [x + 5, y]);
    st.step({
      dur: 0.7,
      balls: [{ path: carry([letter, letter]), carried: true }],
      notes: [{ at: [50, 40], text }],
    });
    st.go(mail, flee[flee.length - 1]);
    st.go(chaser, chase[chase.length - 1]);
    st.step({
      moves: [
        { who: mail, path: flee },
        { who: chaser, path: chase },
      ],
      balls: [{ path: carry(chase.slice(1)), carried: true }],
      linear: true,
      dur: 3,
      notes: [{ at: [50, 40], text: "¡Corre!" }],
    });
    st.step({
      moves: st.go(mail, ring(drop, 1)),
      dur: 0.7,
    });
    sitting[seat] = mail;
    mail = chaser;
    a = drop + 4.9;
  });
  return st;
};

/** Cadena humana: quien es pillado se da la mano y la cadena crece. */
const chain: Template = ({ o, n, lv }) => {
  const st = new Stage(lv);
  const spots: Pt[] = [
    [50, 58],
    [16, 66],
    [84, 72],
    [28, 92],
    [72, 94],
    [50, 78],
  ];
  const ids = range(n).map((i) =>
    st.add(i ? "alumno" : "rival", spots[i], "N", "quieto", i ? undefined : "P")
  );
  st.add("monitor", [-9, 50]);
  const text = words(o.say)[0] ?? "La cadena crece";
  const row = [ids[0]];
  range(n - 1).forEach((r) => {
    st.round();
    const prey = ids[r + 1];
    const p = st.actors[prey].pos;
    // La presa huye un poco y la cadena la alcanza con uno de sus extremos.
    const flee: Pt = [
      Math.max(8, Math.min(92, p[0] + (p[0] > 50 ? 6 : -6))),
      Math.max(56, Math.min(96, p[1] + (r % 2 ? -5 : 5))),
    ];
    const left = flee[0] < 50;
    const order = left ? [prey, ...row] : [...row, prey];
    const at = (k: number): Pt => [
      left ? flee[0] + k * 10 : flee[0] - (order.length - 1 - k) * 10,
      flee[1],
    ];
    st.step({
      moves: [
        ...st.go(prey, flee),
        ...row.flatMap((id) => st.go(id, at(order.indexOf(id)))),
        ...ids.slice(r + 2).flatMap((id, k) => {
          // El resto se aparta de la cadena.
          const [x, y] = st.actors[id].pos;
          const dy = Math.abs(y - flee[1]) < 11 ? (y > 76 ? -14 : 14) : 0;
          return st.go(
            id,
            [x, Math.max(56, Math.min(96, y + dy))],
            dy ? [] : [[x + (k % 2 ? 5 : -5), y - 3]]
          );
        }),
      ],
      dur: 1.7,
    });
    row.splice(0, row.length, ...order);
    st.step({ dur: 0.8, notes: [{ at: [50, 40], text }] });
  });
  st.round();
  const goal = row.map((_, k): Pt => [50 + (k - (n - 1) / 2) * 10, 74]);
  st.step({ moves: row.flatMap((id, k) => st.go(id, goal[k])), dur: 1.4 });
  st.step({
    moves: row.map((id, k) => ({ who: id, path: motion("jump", goal[k]) })),
    dur: 1.6,
    notes: [{ at: [50, 40], text: "¡Cadena completa!" }],
  });
  return st;
};

/** Balón medicinal: por parejas o contra la pared. Los args son los gestos. */
const throws: Template = ({ args, o, n, lv }) => {
  const st = new Stage(lv);
  const names = args.map((a) => a.replace(/_/g, " "));
  if (o.wall !== undefined) {
    const xs = spread(n, 14, 86);
    const ids = xs.map((x) => st.add("alumno", [x, 88], "N", "listo"));
    st.el({ t: "line", from: [4, 58], to: [96, 58] });
    st.el({ t: "text", at: [50, 54], text: "Pared" });
    st.add("monitor", [50, 101]);
    names.forEach((name) => {
      st.round();
      range(2).forEach(() => {
        st.step({
          balls: xs.map((x) => ({
            path: [
              [x + 3, 86],
              [x + 3, 59],
            ] as Pt[],
            peak: 6,
          })),
          swings: ids,
          dur: 0.7,
          notes: [{ at: [50, 40], text: name }],
        });
        st.step({
          balls: xs.map((x) => ({
            path: [
              [x + 3, 59],
              [x + 3, 86],
            ] as Pt[],
            peak: 5,
          })),
          dur: 0.9,
          notes: [{ at: [50, 40], text: name }],
        });
      });
    });
    return st;
  }
  const k = Math.max(1, Math.floor(n / 2));
  const xs = k === 3 ? [18, 50, 82] : k === 2 ? [28, 72] : [50];
  const a = xs.map((x) => st.add("alumno", [x, 92], "N"));
  const b = xs.map((x) => st.add("alumno", [x, 66], "F"));
  if (n % 2) st.add("alumno", [k === 1 ? 72 : 50, 92], "N", "sombra");
  st.add("monitor", [50, 54]);
  names.forEach((name) => {
    st.round();
    range(4).forEach((i) => {
      const fwd = i % 2 === 0;
      st.step({
        balls: xs.map((x) => ({
          path: (fwd
            ? [
                [x + 3, 90],
                [x - 3, 68],
              ]
            : [
                [x - 3, 68],
                [x + 3, 90],
              ]) as Pt[],
          peak: /cabeza|saque|arriba/i.test(name) ? 13 : 5,
        })),
        swings: fwd ? a : b,
        dur: 0.95,
        notes: [{ at: [50, 27], text: name }],
      });
    });
  });
  return st;
};

/** Rondo: los de fuera se pasan la pelota y el del medio intenta cortarla. */
const rondo: Template = ({ n, lv }) => {
  const st = new Stage(lv);
  const groups = n >= 6 ? 2 : 1;
  const size = Math.floor(n / groups);
  const centers: Pt[] =
    groups === 2
      ? [
          [50, 24],
          [50, 76],
        ]
      : [[50, 76]];
  const seat = (g: number, k: number): Pt => {
    const a = (k / (size - 1)) * Math.PI * 2 + (size === 3 ? 0 : Math.PI / 6);
    return [centers[g][0] + Math.cos(a) * 32, centers[g][1] + Math.sin(a) * 15];
  };
  const teams = centers.map((c, g) =>
    range(size).map((k) => st.add("alumno", k === size - 1 ? c : seat(g, k)))
  );
  st.add("monitor", [-9, 50]);
  range(8).forEach((i) => {
    if (i % 2 === 0) st.round();
    const change = i === 4;
    if (change) {
      // Quien pierde la pelota pasa al centro.
      const moves = teams.flatMap((t, g) => {
        const out = t[0];
        const mid = t[size - 1];
        const spot = st.actors[out].home;
        t[0] = mid;
        t[size - 1] = out;
        st.actors[mid].home = spot;
        return [...st.go(mid, spot), ...st.go(out, centers[g])];
      });
      st.step({
        moves,
        dur: 1.2,
        notes: centers.map((c) => ({
          at: [c[0], c[1]] as Pt,
          text: "¡Al medio!",
        })),
      });
    }
    const m = size - 1;
    st.step({
      moves: teams.flatMap((t, g) => {
        const a = st.actors[t[i % m]].home;
        const b = st.actors[t[(i + 1) % m]].home;
        return st.go(t[m], [
          centers[g][0] + ((a[0] + b[0]) / 2 - centers[g][0]) * 0.45,
          centers[g][1] + ((a[1] + b[1]) / 2 - centers[g][1]) * 0.45,
        ]);
      }),
      balls: teams.map((t) => {
        const a = st.actors[t[i % m]].home;
        const b = st.actors[t[(i + 1) % m]].home;
        return {
          path: [
            [a[0] + 3, a[1]],
            [b[0] + 3, b[1]],
          ] as Pt[],
          peak: 7,
        };
      }),
      swings: teams.map((t) => t[i % m]),
      dur: 1,
    });
  });
  return st;
};

/**
 * Juegos de órdenes: el grupo se mueve según lo que dice el monitor.
 * Cada argumento es "Texto:acción".
 */
const commands: Template = ({ args, o, n, lv }) => {
  const st = new Stage(lv);
  const all = o.all !== undefined;
  const y0 = all ? 8 : 58;
  const y1 = all ? 92 : 96;
  const spot = (i: number, r: number): Pt => [
    12 + ((((i * 0.618 + r * 0.37) % 1) + 1) % 1) * 76,
    y0 + (((i + 0.5) / n + r * 0.29) % 1) * (y1 - y0),
  ];
  const ids = range(n).map((i) => st.add("alumno", spot(i, 0), "N", "quieto"));
  st.add("monitor", all ? [-9, 50] : [50, 44]);
  const corners: Pt[] = all
    ? [
        [14, 8],
        [86, 8],
        [86, 92],
        [14, 92],
      ]
    : [
        [14, 60],
        [86, 60],
        [86, 95],
        [14, 95],
      ];
  if (args.some((a) => /:e\d$/.test(a)) || o.k !== undefined)
    corners.forEach((c) => st.el({ t: "cone", at: c }));
  if (o.home !== undefined)
    ids.forEach((id) =>
      st.el({ t: "cone", at: [st.actors[id].pos[0], st.actors[id].pos[1] + 4] })
    );
  let turn = 0;
  const said: Pt = all ? [50, 50] : [50, 30];
  args.forEach((a) => {
    const [text, act = "corre"] = a.replace(/_/g, " ").split(":");
    st.round();
    const notes = [{ at: said, text }];
    const group = (c: Pt): Pt[] =>
      ids.map((_, i) => [
        c[0] + (c[0] > 50 ? -1 : 1) * (5 + (i % 3) * 13),
        c[1] + (c[1] > (y0 + y1) / 2 ? -1 : 1) * Math.floor(i / 3) * 7,
      ]);
    let to: Pt[] | null = null;
    if (act === "corre" || act === "camina")
      to = ids.map((_, i) => spot(i, ++turn && turn / n + 1));
    else if (act === "casa") to = ids.map((id) => st.actors[id].home);
    else if (act === "red") to = spread(n, 12, 88).map((x) => [x, 54.5]);
    else if (act === "fondo") to = spread(n, 12, 88).map((x) => [x, 98]);
    else if (act === "centro")
      to = ids.map((_, i) => [
        50 + Math.cos((i / n) * 6.283) * 20,
        (y0 + y1) / 2 + Math.sin((i / n) * 6.283) * 10,
      ]);
    else if (/^e\d$/.test(act)) to = group(corners[+act[1] - 1]);
    if (to) {
      const slow = act === "camina";
      st.step({
        moves: ids.flatMap((id, i) => st.go(id, to[i])),
        dur: slow ? 2.6 : 1.7,
        notes,
      });
      st.step({ dur: 0.5, notes });
    } else
      range(2).forEach((rep) =>
        st.step({
          moves: ids.map((id, i) => ({
            who: id,
            path: motion(
              act === "quieto" ? "hold" : act,
              st.actors[id].pos,
              (i + rep) % 2 ? -1 : 1
            ),
          })),
          swings: act === "lunge" ? ids : [],
          dur: 1.2,
          notes,
        })
      );
  });
  return st;
};

/** Dos bandos: uno escapa a su línea y el otro intenta pillarlo. */
const sides: Template = ({ args, o, n, lv }) => {
  const st = new Stage(lv);
  const half = Math.ceil(n / 2);
  const treasure = o.aros !== undefined;
  const yN = treasure ? 92 : 58;
  const yF = treasure ? 8 : 42;
  const a = spread(half, 24, 76).map((x) =>
    st.add("alumno", [x, yN], "N", "listo")
  );
  const b = spread(n - half, 24, 76).map((x) =>
    st.add("alumno", [x, yF], "F", "listo")
  );
  st.add("monitor", [-9, 50]);
  if (treasure) {
    st.el({ t: "hoop", at: [50, 100] });
    st.el({ t: "hoop", at: [50, 0] });
  } else if (o.pelota !== undefined) st.el({ t: "cone", at: [50, 50] });
  const call = args.map((t) => t.replace(/_/g, " "));
  range(Math.max(4, call.length)).forEach((r) => {
    st.round();
    const text = call[r % call.length];
    const notes = [{ at: [50, 50] as Pt, text }];
    if (treasure) {
      const go = (g: number[], y: number, k: number) =>
        g.flatMap((id, i) =>
          st.go(
            id,
            [50 + (i - (g.length - 1) / 2) * 13, y],
            [[18 + ((i + k) % 2) * 64, 50]]
          )
        );
      st.step({ moves: [...go(a, 6, 0), ...go(b, 94, 1)], dur: 2, notes });
      st.step({
        moves: [...a, ...b].flatMap((id, i) =>
          st.go(id, st.actors[id].home, [[i % 2 ? 90 : 10, 50]])
        ),
        dur: 2,
        notes,
      });
      return;
    }
    const [run, chase, s] = r % 2 ? [b, a, -1] : [a, b, 1];
    if (o.pelota !== undefined) {
      // Pañuelo: sale uno de cada equipo a por la pelota del centro.
      const one = a[r % a.length];
      const two = b[r % b.length];
      st.step({
        moves: [...st.go(one, [55, 54]), ...st.go(two, [45, 46])],
        dur: 1.1,
        notes,
      });
      st.step({
        moves: [
          ...st.go(r % 2 ? two : one, st.actors[r % 2 ? two : one].home),
          ...st.go(r % 2 ? one : two, [50, r % 2 ? 32 : 68]),
        ],
        dur: 1.2,
        notes,
      });
      st.step({
        moves: st.go(r % 2 ? one : two, st.actors[r % 2 ? one : two].home),
        dur: 0.9,
      });
      return;
    }
    st.step({
      moves: [
        ...run.flatMap((id) => st.go(id, [st.actors[id].pos[0], 50 + s * 47])),
        ...chase.flatMap((id) =>
          st.go(id, [st.actors[id].pos[0], 50 + s * 38])
        ),
      ],
      dur: 1.6,
      notes,
    });
    st.step({ dur: 0.5 });
    st.step({
      moves: [...run, ...chase].flatMap((id) => st.go(id, st.actors[id].home)),
      dur: 1.4,
    });
  });
  return st;
};

/** Noria: se golpea y se corre a la fila del otro campo. */
const wheel: Template = ({ o, n, lv }) => {
  // Con dos alumnos no hay filas entre las que rotar: pelotean.
  if (n < 3) return lanes({ args: [], o: { ...o, d: "mid" }, n, lv });
  const st = new Stage(lv);
  const L = st.L * 0.62;
  const near: number[] = [];
  const far: number[] = [];
  const seat = (side: Side, k: number): Pt => [
    50 + (side === "N" ? 1 : -1) * (k ? 9 : 0),
    50 + sgn(side) * (L + k * 8),
  ];
  range(n).forEach((i) => {
    const side: Side = i % 2 ? "F" : "N";
    const q = side === "N" ? near : far;
    q.push(st.add("alumno", seat(side, q.length), side));
  });
  st.add("monitor", [-9, 50]);
  const said = words(o.say);
  range(n).forEach((i) => {
    st.round();
    const side: Side = i % 2 ? "F" : "N";
    const [q, other] = side === "N" ? [near, far] : [far, near];
    const s = sgn(side);
    const who = q.shift()!;
    const from = st.actors[who].pos;
    const to = st.actors[other[0]].pos;
    const p: Pt[] = [
      [from[0] + 3 * s, from[1] - s],
      [50, 50 - s * L * 0.55],
      [to[0] - 3 * s, to[1] + s],
    ];
    other.push(who);
    st.actors[who].side = side === "N" ? "F" : "N";
    st.step({
      balls: [{ path: p, bounces: [1], peak: 9 }],
      swings: [who],
      moves: [
        ...st.go(who, seat(st.actors[who].side, other.length - 1), [
          [side === "N" ? 94 : 6, 50],
        ]),
        ...q.flatMap((id, k) => st.go(id, seat(side, k))),
      ],
      dur: 1.5,
      notes: said.length
        ? [{ at: [50, 50], text: said[i % said.length] }]
        : undefined,
    });
  });
  return st;
};

/** Pasillo de compañeros: cada uno lo cruza mientras le chocan la mano. */
const corridor: Template = ({ o, n, lv }) => {
  const st = new Stage(lv);
  const seats = range(n - 1).map(
    (i): Pt => [i % 2 ? 60 : 40, 64 + Math.floor(i / 2) * 11]
  );
  const start: Pt = [50, 100];
  const order = range(n).map((i) =>
    st.add("alumno", i < n - 1 ? seats[i] : start, "N", "listo")
  );
  st.add("monitor", [50, 53]);
  const said = words(o.say);
  range(Math.min(4, n)).forEach((r) => {
    st.round();
    const who = order[n - 1];
    st.step({
      moves: st.go(who, [50, 58]),
      swings: order.slice(0, n - 1),
      dur: 2.2,
      notes: [{ at: [50, 36], text: said[r % said.length] }],
    });
    // Sale el siguiente y el que ha pasado ocupa su sitio.
    const next = order[r % (n - 1)];
    st.step({
      moves: [
        ...st.go(next, start, [[st.actors[next].pos[0] > 50 ? 74 : 26, 90]]),
        ...st.go(who, seats[r % (n - 1)], [
          [st.actors[next].home[0] > 50 ? 76 : 24, 62],
        ]),
      ],
      dur: 1.5,
    });
    order[r % (n - 1)] = who;
    order[n - 1] = next;
  });
  return st;
};

/** Relevos por equipos: sale uno de cada fila, hace la tarea y vuelve. */
const relay: Template = ({ args, o, n, lv }) => {
  const st = new Stage(lv);
  const goal = args[0] ?? "aros";
  const xs = [26, 74];
  const y0 = 92;
  const teams = xs.map((x, t) =>
    range(t === 0 ? Math.ceil(n / 2) : Math.floor(n / 2)).map((k) =>
      st.add("alumno", [x, y0 + k * 6.2], "N", "listo")
    )
  );
  xs.forEach((x) => st.el({ t: "cone", at: [x - 13, y0] }));
  const spots: Pt[] = [];
  if (goal === "aros")
    for (const y of [56, 62, 68])
      for (const x of [38, 50, 62]) spots.push([x, y]);
  else spots.push([26, 60], [74, 60]);
  spots.forEach((s) => st.el({ t: goal === "conos" ? "cone" : "hoop", at: s }));
  st.add("monitor", [50, 84]);
  const said = words(o.say);
  range(Math.max(3, teams[0].length)).forEach((r) => {
    st.round();
    const out = teams.map((q) => q[0]);
    const to = out.map((_, t): Pt => {
      const s = goal === "aros" ? spots[(r * 4 + t * 5) % 9] : spots[t];
      return [s[0] + (t ? 7 : -7), s[1] + 1];
    });
    st.step({
      moves: out.flatMap((id, t) => st.go(id, to[t])),
      dur: 1.6,
      notes: said.length
        ? [{ at: [50, 40], text: said[(r * 2) % said.length] }]
        : undefined,
    });
    st.step({ dur: 0.4, swings: out });
    st.step({
      moves: teams.flatMap((q, t) => {
        const seats = q.map((_, k): Pt => [xs[t], y0 + k * 6.2]);
        q.push(q.shift()!);
        return q.flatMap((id, k) =>
          st.go(
            id,
            seats[k],
            id === out[t] ? [[xs[t] + (t ? 13 : -13), y0 - 4]] : []
          )
        );
      }),
      dur: 1.7,
      notes: said.length
        ? [{ at: [50, 40], text: said[(r * 2 + 1) % said.length] }]
        : undefined,
    });
  });
  return st;
};

/** Fila que recibe pelotas rodando o botando y las deja pasar o las esquiva. */
const dodge: Template = ({ n, lv }) => {
  const st = new Stage(lv);
  const ids = range(n).map((i) =>
    st.add("alumno", [50, 66 + i * 6], "N", "quieto")
  );
  const coach = st.add("monitor", [50, 30]);
  st.el({ t: "basket", at: [61, 30] });
  const calls = [
    ["¡Gusano bueno!", 0.6, false],
    ["¡Gusano malo!", 0.6, true],
    ["¡Abejorro!", 9, true],
  ] as const;
  calls.forEach(([text, peak, avoid]) => {
    st.round();
    st.step({ dur: 1.4, notes: [{ at: [50, 44], text }] });
    st.step({
      moves: avoid
        ? ids.map((id, i) => {
            const [x, y] = st.actors[id].pos;
            return {
              who: id,
              path: [
                [x, y],
                [x + (i % 2 ? 13 : -13), y],
                [x + (i % 2 ? 13 : -13), y],
                [x, y],
              ] as Pt[],
            };
          })
        : [],
      balls: [
        {
          path: [
            [50, 33],
            [50, 60],
            [50, 108],
          ],
          bounces: peak > 1 ? [1] : [],
          peak,
        },
      ],
      swings: [coach],
      dur: 1.7,
      notes: [{ at: [50, 44], text }],
    });
    st.step({ dur: 0.5 });
  });
  return st;
};

/** Guerra de pelotas: los dos lados lanzan a la vez por encima de la red. */
const battle: Template = ({ n, lv }) => {
  const st = new Stage(lv);
  const half = Math.ceil(n / 2);
  const a = spread(half, 20, 80).map((x) => st.add("alumno", [x, 82], "N"));
  const b = spread(n - half, 22, 78).map((x) => st.add("alumno", [x, 18], "F"));
  st.add("monitor", [-9, 50]);
  range(5).forEach((r) => {
    st.round();
    const all = [...a, ...b];
    const from = all.map((id) => st.actors[id].pos);
    const to = all.map(
      (id, i): Pt => [
        18 + ((i * 29 + r * 23) % 65),
        st.actors[id].side === "N"
          ? 72 + ((i + r) % 3) * 9
          : 28 - ((i + r) % 3) * 9,
      ]
    );
    st.step({
      moves: all.flatMap((id, i) => st.go(id, to[i])),
      balls: all.map((id, i) => {
        const s = sgn(st.actors[id].side);
        const x = 15 + ((i * 41 + r * 17) % 70);
        const y = 50 - s * (22 + ((i + r) % 3) * 8);
        return {
          path: [
            [from[i][0] + 3 * s, from[i][1] - s],
            [x, y],
            [x, y - s * 8],
          ] as Pt[],
          bounces: [1],
          peak: 9,
        };
      }),
      swings: all,
      dur: 1.5,
      notes:
        r === 0
          ? [{ at: [50, 50], text: "¡Ya!" }]
          : r === 4
            ? [{ at: [50, 50], text: "¡Tiempo!" }]
            : undefined,
    });
  });
  return st;
};

/** Recoger pelotas y material a la cesta. */
const pick: Template = ({ o, n, lv }) => {
  const st = new Stage(lv);
  const basket: Pt = [50, 60];
  const balls = range(n * 2).map(
    (i): Pt => [12 + ((i * 0.618) % 1) * 76, 6 + (i / (n * 2)) * 90]
  );
  balls.forEach((b) =>
    st.el({ t: o.kind === "conos" ? "cone" : "ball", at: b })
  );
  st.el({ t: "basket", at: basket });
  const seat = (i: number): Pt => {
    const a = (i / n) * Math.PI * 2;
    return [basket[0] + Math.cos(a) * 20, basket[1] + Math.sin(a) * 9.5];
  };
  const ids = range(n).map((i) => st.add("alumno", seat(i), "N", "quieto"));
  st.add("monitor", [-9, 50]);
  range(2).forEach((r) => {
    st.round();
    st.step({
      moves: ids.flatMap((id, i) =>
        st.go(id, balls[(i + r * n) % balls.length])
      ),
      dur: 2.4,
      notes: o.say ? [{ at: [50, 46], text: words(o.say)[r * 2] }] : undefined,
    });
    st.step({
      moves: ids.flatMap((id, i) => st.go(id, seat(i))),
      dur: 2.4,
      notes: o.say
        ? [{ at: [50, 46], text: words(o.say)[r * 2 + 1] ?? words(o.say)[0] }]
        : undefined,
    });
  });
  st.round();
  st.step({ dur: 2 });
  return st;
};

/** Montar la pista: por equipos llevan conos a las esquinas y líneas. */
const build: Template = ({ n, lv }) => {
  const st = new Stage(lv);
  const L = st.L;
  const x0 = lv === "R" ? 26 : 14;
  const spots: Pt[] = [
    [x0, 50 + L],
    [100 - x0, 50 + L],
    [100 - x0, 50 - L],
    [x0, 50 - L],
    [x0, 50],
    [100 - x0, 50],
  ];
  st.el({ t: "basket", at: [50, 64] });
  const ids = range(n).map((i) =>
    st.add(
      "alumno",
      [38 + (i % 3) * 12, 70 + Math.floor(i / 3) * 9],
      "N",
      "quieto"
    )
  );
  st.add("monitor", [50, 57]);
  spots.forEach((s) => st.el({ t: "cone", at: s }));
  st.round();
  st.step({
    moves: ids.flatMap((id, i) =>
      st.go(id, [
        spots[i % 6][0] + (spots[i % 6][0] > 50 ? -8 : 8),
        spots[i % 6][1],
      ])
    ),
    dur: 2.6,
    notes: [{ at: [50, 44], text: "A su sitio" }],
  });
  st.step({ dur: 1.2, notes: [{ at: [50, 44], text: "Coloco" }] });
  st.round();
  const loop = rect(x0 - 4, 50 - L - 3, 104 - x0, 53 + L, 3);
  const near = ids.map((id) => {
    const p = st.actors[id].pos;
    return loop.reduce(
      (b, q, j) =>
        Math.hypot(q[0] - p[0], q[1] - p[1]) <
        Math.hypot(loop[b][0] - p[0], loop[b][1] - p[1])
          ? j
          : b,
      0
    );
  });
  range(6).forEach((t) => {
    st.step({
      moves: ids.map((id, i) => {
        const path = [
          st.actors[id].pos,
          loop[(near[i] + t * 2 + 1) % 12],
          loop[(near[i] + t * 2 + 2) % 12],
        ];
        st.actors[id].pos = path[2];
        return { who: id, path };
      }),
      linear: true,
      dur: 1.3,
      notes: [
        {
          at: [50, 44],
          text: ["Fondo", "Lateral", "Red", "Fondo", "Lateral", "¡Lista!"][t],
        },
      ],
    });
  });
  return st;
};

/** Descanso: todos al banco, beben agua. */
const rest: Template = ({ n, lv }) => {
  const st = new Stage(lv);
  const ys = spread(n + 1, 50 - n * 5.2, 50 + n * 5.2);
  range(n).forEach((i) => st.add("alumno", [-9, ys[i]], "N", "listo"));
  st.add("monitor", [-9, ys[n]]);
  range(3).forEach(() => st.step({ dur: 1.4 }));
  return st;
};

export const TEMPLATES: Record<string, Template> = {
  cesta: feed,
  saque: serve,
  puntos: points,
  parejas: lanes,
  gym,
  circuito: circ,
  corre: run,
  trote: jog,
  corro: circle,
  duo,
  pilla: tag,
  cadena: chain,
  conos: coneLoop,
  cartero: postman,
  balon: throws,
  recoge: pick,
  rondo,
  ordenes: commands,
  bandos: sides,
  noria: wheel,
  pasillo: corridor,
  relevos: relay,
  esquiva: dodge,
  tomatina: battle,
  monta: build,
  descanso: rest,
};
