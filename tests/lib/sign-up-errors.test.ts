import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { signUpErrorKey } from "@/lib/auth/sign-up-errors";

describe("signUpErrorKey", () => {
  it("traduce los errores reales del alta", () => {
    expect(signUpErrorKey("Too many requests", 429)).toBe("errTooManyAttempts");
    expect(signUpErrorKey("email rate limit exceeded", 400)).toBe(
      "errEmailLimit"
    );
    expect(signUpErrorKey('Email address "a@b.test" is invalid', 400)).toBe(
      "errEmailRejected"
    );
    expect(
      signUpErrorKey("Password should be at least 10 characters.", 422)
    ).toBe("errPasswordWeak");
    expect(signUpErrorKey("invalid", 400)).toBe("errInvalidData");
  });

  it("cualquier otro error da el mensaje genérico, nunca el texto original", () => {
    expect(signUpErrorKey("Database error saving new user", 500)).toBe(
      "errTryAgain"
    );
    expect(signUpErrorKey(undefined, 500)).toBe("errTryAgain");
  });

  it("todas las claves existen en español e inglés", () => {
    const keys = [
      "errTooManyAttempts",
      "errEmailLimit",
      "errEmailRejected",
      "errPasswordWeak",
      "errInvalidData",
      "errTryAgain",
    ];
    for (const lang of ["es", "en"]) {
      const msgs = JSON.parse(readFileSync(`messages/${lang}.json`, "utf8"));
      for (const k of keys)
        expect(msgs.auth.register[k], `${lang}.${k}`).toBeTruthy();
    }
  });
});
