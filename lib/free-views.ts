/**
 * Límite de fichas de la biblioteca (ejercicios y clases) para visitantes sin
 * cuenta: 10 fichas distintas y después se pide registrarse. Las listas, la
 * búsqueda y los filtros no cuentan: son el escaparate. Lo cuenta una cookie del navegador, así que es un freno
 * suave, no una barrera: quien borre las cookies empieza de nuevo. No afecta
 * a quien tiene sesión ni a los buscadores (Google sigue indexando).
 */
export const FREE_VIEWS_LIMIT = 10;
// Nombre nuevo (antes tp_free_views): las cookies antiguas se llenaban solas
// con las precargas y dejarían bloqueados a visitantes que apenas miraron nada.
export const FREE_VIEWS_COOKIE = "tp_free_fichas";
export const FREE_VIEWS_MAX_AGE = 60 * 60 * 24 * 30;

const BOT_RE =
  /bot|crawl|spider|slurp|googleother|google-inspectiontool|mediapartners|apis-google|facebookexternalhit|embedly|whatsapp|telegram|linkedin|pinterest|preview|lighthouse|pagespeed/i;

export function isBotUserAgent(ua: string | null | undefined): boolean {
  return !!ua && BOT_RE.test(ua);
}

/** ¿Es la ficha de un ejercicio o de una clase? (ni las listas ni la API) */
export function isLibraryDetailPath(pathname: string): boolean {
  return /^\/(exercises|classes)\/[^/]+/.test(pathname);
}

/** Clave corta y estable de una ficha (sin los filtros desde los que se abrió). */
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
