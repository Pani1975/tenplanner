import { describe, expect, it } from "vitest";
import {
  getClassScene,
  getStationsScene,
  getTextScene,
} from "@/lib/class-scenes";
import specs from "@/lib/class-scenes/specs.json";
import textSpecs from "@/lib/class-scenes/specs-texto.json";
import { buildClassScene } from "@/lib/class-scenes";
import { buildTimeline } from "@/lib/exercise-diagrams/animate";
import type { Diagram } from "@/lib/exercise-diagrams/types";

const students = (d: Diagram) =>
  d.elements.filter((e) => e.t === "player" && e.role !== "monitor").length;

describe("animaciones de los ejercicios de clase", () => {
  it.each([2, 3, 4, 5, 6])(
    "todas se construyen con %i alumnos, se mueven y cierran el bucle",
    (n) => {
      const all = [...Object.values(specs), ...Object.values(textSpecs)];
      for (const spec of all) {
        const d = buildClassScene(spec, { students: n });
        const tl = buildTimeline(d);
        expect(students(d), spec).toBe(n);
        expect(tl.duration, spec).toBeGreaterThan(4);
        expect(tl.duration, spec).toBeLessThan(32);
        const end = tl.players.map((p) => p.start);
        for (const s of tl.steps)
          for (const m of s.moves) end[m.who] = m.path[m.path.length - 1];
        end.forEach((p, i) => {
          const [x, y] = tl.players[i].start;
          expect(Math.hypot(p[0] - x, p[1] - y), spec).toBeLessThan(1);
        });
      }
    }
  );

  it("las opciones sin valor cambian la escena", () => {
    // Lanzar y parar la pelota no debe acabar en un saque al otro campo.
    const toss = buildClassScene("saque T toss= | a | b", { students: 4 });
    const crosses = toss.choreo!.steps.some((s) =>
      s.balls?.some((b) => b.bounces?.length)
    );
    expect(crosses).toBe(false);
  });

  it("reconoce actividades escritas a mano y bloques de estaciones", () => {
    expect(getTextScene("Escalera de coordinación")).not.toBeNull();
    expect(getTextScene("ESCALERA DE COORDINACION")).not.toBeNull();
    expect(getTextScene("Algo que no existe")).toBeNull();
    expect(getTextScene("")).toBeNull();
    const st = getStationsScene(["Comba", "Escalera", "Plancha"]);
    expect(st?.elements.filter((e) => e.t === "text")).toHaveLength(3);
    expect(getClassScene("no-existe")).toBeNull();
  });
});
