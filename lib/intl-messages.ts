type Messages = Record<string, unknown>;

/**
 * Traducciones que necesitan los componentes de cliente de la portada y de lo
 * que se pinta en la raíz (banner de cookies, avisos, error, 404). El resto
 * de la app las recibe completas con FullIntlProvider en sus layouts.
 */
export const ROOT_CLIENT_NAMESPACES = [
  "common",
  "cookieBanner",
  "landing",
  "meta",
  "terms",
  "ui.s_app_error",
  "ui.s_app_notfound",
  "ui.s_landing_floatingsidebar",
  "ui.s_landing_installappbutton",
] as const;

/** Copia de `messages` con solo las rutas indicadas ("ui.s_app_error"…). */
export function pickMessages(
  messages: Messages,
  paths: readonly string[]
): Messages {
  const out: Messages = {};
  for (const path of paths) {
    const parts = path.split(".");
    let src: unknown = messages;
    for (const p of parts) {
      src = src && typeof src === "object" ? (src as Messages)[p] : undefined;
    }
    if (src === undefined) continue;
    let dst = out;
    parts.forEach((p, i) => {
      if (i === parts.length - 1) dst[p] = src;
      else dst = (dst[p] ??= {}) as Messages;
    });
  }
  return out;
}
