import { describe, expect, it } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { classSearchCondition } from "@/lib/classes/search";

const params = (q: string) =>
  new PgDialect().sqlToQuery(classSearchCondition(q)!).params;

describe("classSearchCondition", () => {
  it("busca igual con tilde que sin ella", () => {
    expect(params("precisión")).toEqual(params("precision"));
    expect(params("PRECISION")).toContain("%precision%");
    expect(params("revés")).toEqual(params("reves"));
  });

  it("exige todas las palabras, en cualquier orden", () => {
    expect(params("saque roja")).toEqual(
      expect.arrayContaining(["%saque%", "%roja%"])
    );
  });

  it("sin palabras útiles no filtra", () => {
    expect(classSearchCondition("de la")).toBeUndefined();
  });
});
