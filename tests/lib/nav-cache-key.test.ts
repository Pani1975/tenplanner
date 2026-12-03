import { describe, expect, it } from "vitest";
import { navCacheKey, navParamsFromKey } from "@/lib/nav/cache-key";

describe("navCacheKey", () => {
  it("es la misma clave con distinto orden y descarta lo que no filtra", () => {
    const a = navCacheKey(
      { nivel: "roja", golpe: ["volea", "derecha"], page: "3" },
      ["golpe", "nivel"]
    );
    const b = navCacheKey({ golpe: ["derecha", "volea"], nivel: "roja" }, [
      "nivel",
      "golpe",
    ]);
    expect(a).toBe(b);
    expect(a).not.toContain("page");
  });

  it("sin filtros da la clave vacía y vuelve a los mismos parámetros", () => {
    expect(navCacheKey({}, ["q"])).toBe("");
    const key = navCacheKey({ q: "smash", golpe: ["a", "b"] }, ["q", "golpe"]);
    expect(navParamsFromKey(key)).toEqual({ q: "smash", golpe: ["a", "b"] });
    expect(navParamsFromKey("")).toEqual({});
  });
});
