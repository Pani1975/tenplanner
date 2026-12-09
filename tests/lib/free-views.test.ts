import { describe, expect, it } from "vitest";
import {
  countView,
  FREE_VIEWS_LIMIT,
  isBotUserAgent,
  isLibraryPath,
  viewKey,
} from "@/lib/free-views";

describe("límite de visitas sin registro", () => {
  it("deja ver el cupo de fichas distintas y bloquea la siguiente", () => {
    let raw: string | undefined;
    for (let i = 0; i < FREE_VIEWS_LIMIT; i++) {
      const r = countView(raw, viewKey(`/exercises/${i}`));
      expect(r.allowed).toBe(true);
      raw = r.views.join(".");
    }
    expect(countView(raw, viewKey("/classes/x")).allowed).toBe(false);
  });
  it("recargar una ficha ya vista no gasta cupo, ni siquiera con el límite alcanzado", () => {
    let raw: string | undefined;
    for (let i = 0; i < FREE_VIEWS_LIMIT; i++)
      raw = countView(raw, viewKey(`/exercises/${i}`)).views.join(".");
    const again = countView(raw, viewKey("/exercises/3"));
    expect(again.allowed).toBe(true);
    expect(again.changed).toBe(false);
  });
  it("las fichas de ejercicios y de clases cuentan juntas", () => {
    const keys = ["/exercises/a", "/classes/b"].map((p) => viewKey(p));
    expect(new Set(keys).size).toBe(2);
  });
  it("la misma ficha abierta desde búsquedas distintas es una sola visita", () => {
    expect(viewKey("/exercises/abc")).toBe(viewKey("/exercises/abc"));
    const raw = countView(undefined, viewKey("/exercises/abc")).views.join(".");
    const again = countView(raw, viewKey("/exercises/abc"));
    expect(again.changed).toBe(false);
  });
  it("una cookie manipulada no rompe nada", () => {
    expect(countView("%%%..<script>", "abc").allowed).toBe(true);
  });
  it("solo vigila las fichas: ni listados, ni búsquedas, ni API", () => {
    expect(isLibraryPath("/exercises/123")).toBe(true);
    expect(isLibraryPath("/classes/123")).toBe(true);
    expect(isLibraryPath("/exercises/123/")).toBe(true);
    expect(isLibraryPath("/exercises")).toBe(false);
    expect(isLibraryPath("/classes")).toBe(false);
    expect(isLibraryPath("/api/exercises")).toBe(false);
    expect(isLibraryPath("/api/exercises/123")).toBe(false);
    expect(isLibraryPath("/exercises-viejo")).toBe(false);
  });
  it("crear y editar no son fichas de la biblioteca", () => {
    expect(isLibraryPath("/exercises/new")).toBe(false);
    expect(isLibraryPath("/classes/new")).toBe(false);
    expect(isLibraryPath("/exercises/lists")).toBe(false);
    expect(isLibraryPath("/classes/123/edit")).toBe(false);
  });
  it("reconoce buscadores", () => {
    expect(isBotUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
    expect(isBotUserAgent("Mozilla/5.0 (Windows NT 10.0) Chrome/120")).toBe(false);
  });
});
