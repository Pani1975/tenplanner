/**
 * Opciones de las cookies de sesión de Supabase. `httpOnly`: el JavaScript
 * de la página no puede leerlas, así que un script malicioso no puede robar
 * la sesión (informe de Solincan, 4.2). Por eso todo lo que necesita la
 * sesión (entrar, registrarse, contraseña, cerrar sesión, subir archivos) se
 * hace en el servidor: ver `app/api/auth/*` y `app/api/storage/upload-url`.
 */
export const AUTH_COOKIE_OPTIONS = {
  path: "/",
  sameSite: "lax" as const,
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
};
