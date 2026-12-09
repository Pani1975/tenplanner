/**
 * Límite de fichas de la biblioteca (ejercicios y clases) para visitantes sin
 * cuenta: 20 fichas distintas y después se pide registrarse. Solo cuentan las
 * fichas: buscar, filtrar y recorrer los listados es libre, para que nadie
 * agote el cupo antes de haber leído nada. Lo cuenta una cookie del navegador,
 * así que es un freno suave, no una barrera: quien borre las cookies empieza
 * de nuevo. No afecta a quien tiene sesión ni a los buscadores (Google sigue
 * indexando).
 */
export const FREE_VIEWS_LIMIT = 20;
// El 2 del nombre es la versión del esquema. Las cookies antiguas guardaban
// claves de listados y de búsquedas, que ya no cuentan: reusar el nombre
// dejaría a esos visitantes con huecos gastados en páginas que hoy son
// libres. Al cambiarlo, empiezan de cero con el cupo nuevo.
export const FREE_VIEWS_COOKIE = "tp_free_views2";
export const FREE_VIEWS_MAX_AGE = 60 * 60 * 24 * 30;

const BOT_RE =
  /bot|crawl|spider|slurp|googleother|google-inspectiontool|mediapartners|apis-google|facebookexternalhit|embedly|whatsapp|telegram|linkedin|pinterest|preview|lighthouse|pagespeed/i;

export function isBotUserAgent(ua: string | null | undefined): boolean {
  return !!ua && BOT_RE.test(ua);
}

/** Rutas bajo /exercises y /classes que no son la ficha de nada. */
const NOT_A_DETAIL = new Set(["new", "lists"]);
const LIBRARY_DETAIL_RE = /^\/(?:exercises|classes)\/([^/]+)\/?$/;

/**
 * ¿Es la ficha de un ejercicio o de una clase de la biblioteca pública?
 * Los listados (/exercises, /classes), sus búsquedas y sus filtros no cuentan,
 * y tampoco la API ni las pantallas de crear o editar.
 */
export function isLibraryPath(pathname: string): boolean {
  const match = LIBRARY_DETAIL_RE.exec(pathname);
  return !!match && !NOT_A_DETAIL.has(match[1]);
}

/**
 * Clave corta y estable de una ficha. Solo la ruta: la misma ficha abierta
 * desde dos búsquedas distintas (…?q=atrapa) es una sola visita.
 */
export function viewKey(pathname: string): string {
  const s = pathname.replace(/\/+$/, "");
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export function parseViews(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(".")
    .filter((k) => /^[0-9a-z]{1,8}$/.test(k))
    .slice(0, FREE_VIEWS_LIMIT);
}

/** Resultado de contar una visita. */
export function countView(
  raw: string | undefined,
  key: string
): { allowed: boolean; views: string[]; changed: boolean } {
  const views = parseViews(raw);
  if (views.includes(key)) return { allowed: true, views, changed: false };
  if (views.length >= FREE_VIEWS_LIMIT)
    return { allowed: false, views, changed: false };
  return { allowed: true, views: [...views, key], changed: true };
}
