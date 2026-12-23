import { describe, expect, it } from "vitest";
import {
  countView,
  FREE_VIEWS_LIMIT,
  isBotUserAgent,
  isLibraryDetailPath,
  viewKey,
} from "@/lib/free-views";

describe("límite de visitas sin registro", () => {
  it("deja ver 10 fichas distintas y bloquea la 11", () => {
    let raw: string | undefined;
    for (let i = 0; i < FREE_VIEWS_LIMIT; i++) {
      const r = countView(raw, viewKey(`/exercises/${i}`));
      expect(r.allowed).toBe(true);
      raw = r.views.join(".");
    }
    expect(countView(raw, viewKey("/classes/x")).allowed).toBe(false);
  });
  it("recargar una página ya vista no gasta cupo, ni siquiera con el límite alcanzado", () => {
    let raw: string | undefined;
    for (let i = 0; i < FREE_VIEWS_LIMIT; i++)
      raw = countView(raw, viewKey(`/exercises/${i}`)).views.join(".");
    const again = countView(raw, viewKey("/exercises/3"));
    expect(again.allowed).toBe(true);
    expect(again.changed).toBe(false);
  });
  it("ejercicios y clases cuentan juntos, y cada ficha una sola vez", () => {
    expect(viewKey("/exercises/a")).not.toBe(viewKey("/classes/a"));
    expect(viewKey("/exercises/a/")).toBe(viewKey("/exercises/a"));
  });
  it("una cookie manipulada no rompe nada", () => {
    expect(countView("%%%..<script>", "abc").allowed).toBe(true);
  });
  it("solo cuenta las fichas: ni las listas ni la API", () => {
    expect(isLibraryDetailPath("/exercises/123")).toBe(true);
    expect(isLibraryDetailPath("/classes/123")).toBe(true);
    expect(isLibraryDetailPath("/exercises")).toBe(false);
    expect(isLibraryDetailPath("/classes")).toBe(false);
    expect(isLibraryDetailPath("/api/exercises/123")).toBe(false);
    expect(isLibraryDetailPath("/exercises-viejo")).toBe(false);
  });
  it("reconoce buscadores", () => {
    expect(isBotUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
    expect(isBotUserAgent("Mozilla/5.0 (Windows NT 10.0) Chrome/120")).toBe(false);
  });
});
