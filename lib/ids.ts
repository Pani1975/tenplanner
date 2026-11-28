import { NextResponse } from "next/server";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * ¿Es un identificador con formato válido? Los ids de las URL se comprueban
 * antes de llegar a la base: uno inválido (p. ej. /classes/abc) debe dar
 * «no encontrado», no un error del servidor (informe de Solincan, 4.7).
 */
export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

/** Respuesta 404 de las rutas de la API para un id con formato inválido. */
export function notFoundJson() {
  return NextResponse.json({ error: "Not found" }, { status: 404 });
}
