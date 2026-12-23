// Elección del tipo de cuenta de quien entra con Google por primera vez.
//
// Google no dice si la persona es club, monitor o jugador. Quien entraba
// desde /login se quedaba como monitor sin saberlo, y un club necesita su
// propia cuenta. Ahora la cuenta nueva queda marcada en los metadatos y el
// panel la manda a /elegir-cuenta hasta que elige.

export const CHOOSE_ACCOUNT_PATH = "/elegir-cuenta";

export function isAccountTypePending(
  metadata: Record<string, unknown> | null | undefined
): boolean {
  return metadata?.account_type_pending === true;
}

/** ¿Hay que preguntar el tipo de cuenta tras volver de Google? */
export function needsAccountTypeChoice(input: {
  /** La cuenta se acaba de crear con este acceso. */
  isNew: boolean;
  provider: string | null | undefined;
  /** Tipo elegido antes en /register (llega en el enlace de vuelta). */
  requestedType: string | null;
  next: string;
}): boolean {
  if (!input.isNew || input.provider !== "google") return false;
  // Quien viene de una invitación ya tiene decidido su papel.
  if (/^\/(invite|familia)\//.test(input.next)) return false;
  // «Como club» también pasa por aquí: falta el nombre del club.
  return !["monitor", "jugador", "familia"].includes(input.requestedType ?? "");
}
