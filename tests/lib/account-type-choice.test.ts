import { describe, expect, it } from "vitest";
import {
  isAccountTypePending,
  needsAccountTypeChoice,
} from "@/lib/auth/account-type-choice";

const base = {
  isNew: true,
  provider: "google",
  requestedType: null,
  next: "/dashboard",
};

describe("elegir el tipo de cuenta al entrar con Google", () => {
  it("se pregunta a una cuenta nueva que entra desde /login", () => {
    expect(needsAccountTypeChoice(base)).toBe(true);
  });
  it("«Como club» también pasa: falta el nombre del club", () => {
    expect(needsAccountTypeChoice({ ...base, requestedType: "club" })).toBe(true);
  });
  it.each(["monitor", "jugador", "familia"])(
    "no se repite a quien ya eligió %s en el registro",
    (requestedType) => {
      expect(needsAccountTypeChoice({ ...base, requestedType })).toBe(false);
    }
  );
  it("no se pregunta a cuentas que ya existían ni a las de correo", () => {
    expect(needsAccountTypeChoice({ ...base, isNew: false })).toBe(false);
    expect(needsAccountTypeChoice({ ...base, provider: "email" })).toBe(false);
  });
  it.each(["/invite/abc", "/familia/abc"])(
    "una invitación (%s) ya decide el papel",
    (next) => {
      expect(needsAccountTypeChoice({ ...base, next })).toBe(false);
    }
  );
  it("solo cuenta como pendiente la marca exacta", () => {
    expect(isAccountTypePending({ account_type_pending: true })).toBe(true);
    expect(isAccountTypePending({ account_type_pending: null })).toBe(false);
    expect(isAccountTypePending(null)).toBe(false);
  });
});
