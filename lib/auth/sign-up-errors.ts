// Los errores del alta (servidor y Supabase) llegan en inglés: nunca se
// enseñan tal cual, se traducen a una clave de `auth.register` en messages/.
export type SignUpErrorKey =
  | "errTooManyAttempts"
  | "errEmailLimit"
  | "errEmailRejected"
  | "errPasswordWeak"
  | "errInvalidData"
  | "errTryAgain";

export function signUpErrorKey(
  message: string | undefined,
  status: number
): SignUpErrorKey {
  const lower = (message ?? "").toLowerCase();
  if (status === 429 || lower.includes("too many requests")) {
    return "errTooManyAttempts";
  }
  if (lower.includes("rate limit")) return "errEmailLimit";
  if (lower.includes("email address") && lower.includes("invalid")) {
    return "errEmailRejected";
  }
  if (lower.includes("password")) return "errPasswordWeak";
  if (lower === "invalid") return "errInvalidData";
  return "errTryAgain";
}
