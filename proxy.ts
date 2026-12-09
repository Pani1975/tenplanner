import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  countView,
  FREE_VIEWS_COOKIE,
  FREE_VIEWS_MAX_AGE,
  isBotUserAgent,
  isLibraryPath,
  viewKey,
} from "./lib/free-views";
import { AUTH_COOKIE_OPTIONS } from "./lib/supabase/cookie-options";

const PUBLIC_PREFIXES = [
  "/login",
  "/register",
  "/forgot-password",
  "/reset-password",
  "/auth/callback",
  "/auth/confirm",
  // Entrar, registrarse, contraseña y cerrar sesión (cada ruta comprueba lo
  // que necesita).
  "/api/auth/",
  "/ayuda",
  "/classes",
  "/exercises",
  "/s/",
  "/animacion/",
  "/privacy",
  "/privacidad",
  "/aviso-legal",
  "/cookies",
  "/terminos",
  "/landing/",
  "/familia/",
  "/invite/",
  "/ficha-monitor/",
  "/api/cron/",
  "/api/public/sport",
  "/api/public/consultas",
  "/api/public/reservas/",
  "/reservar/",
  "/t/",
  // Perfil público del jugador (solo si él lo activa).
  "/j/",
  "/api/public/torneos/",
  // Torneos de prueba sin registro (datos en el navegador).
  "/probar-torneos",
];
const PUBLIC_EXACT = new Set(["/"]);
// Logged-out visitors are sent to /login only for these app pages. Any other
// unknown path falls through to the router so it can answer with a real 404
// instead of a 200 login page. The (app) and admin layouts still enforce auth.
const PRIVATE_PAGE_PREFIXES = [
  "/admin",
  "/calendar",
  "/classes",
  "/club",
  "/dashboard",
  "/exercises",
  "/groups",
  "/mi-espacio",
  "/mi-familia",
  "/mis-partidos",
  "/pasar-al-club",
  "/jugador",
  "/places",
  "/profile",
  "/resources",
  "/sessions",
  "/setup",
  "/students",
  "/torneos",
];
const RECOVERABLE_REFRESH_TOKEN_ERRORS = new Set([
  "refresh_token_already_used",
  "refresh_token_not_found",
  "invalid_refresh_token",
]);
const isProd = process.env.NODE_ENV === "production";

function buildCsp(nonce: string): string {
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "frame-src https://www.youtube-nocookie.com https://www.youtube.com",
    "form-action 'self'",
    "img-src 'self' data: blob: https://*.supabase.co https://i.ytimg.com https://images.pexels.com https://lh3.googleusercontent.com https://avatars.githubusercontent.com https://tile.openstreetmap.org",
    "font-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    `script-src 'self'${isProd ? ` 'nonce-${nonce}' 'strict-dynamic'` : " 'unsafe-inline' 'unsafe-eval'"}`,
    "connect-src 'self' https://*.supabase.co https://api.pexels.com",
    "media-src 'self' blob: https://*.supabase.co",
    "object-src 'none'",
    "worker-src 'self' blob:",
    ...(isProd ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

function withSecurityHeaders(
  response: NextResponse,
  csp: string
): NextResponse {
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), interest-cohort=()"
  );
  if (isProd) {
    response.headers.set(
      "Strict-Transport-Security",
      "max-age=63072000; includeSubDomains; preload"
    );
  }
  return response;
}

function isRecoverableAuthError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const maybeError = error as {
    code?: string;
    name?: string;
    status?: number;
    message?: string;
  };

  if (maybeError.name === "AuthSessionMissingError") return true;

  if (
    typeof maybeError.code === "string" &&
    RECOVERABLE_REFRESH_TOKEN_ERRORS.has(maybeError.code)
  ) {
    return true;
  }

  const message =
    typeof maybeError.message === "string"
      ? maybeError.message.toLowerCase()
      : "";

  if (message.includes("auth session missing")) return true;

  return maybeError.status === 400 && message.includes("refresh token");
}

function clearSupabaseAuthCookies(
  request: NextRequest,
  response: NextResponse
) {
  const authCookieNames = request.cookies
    .getAll()
    .map((cookie) => cookie.name)
    .filter((name) => name.startsWith("sb-"));

  authCookieNames.forEach((name) => {
    request.cookies.delete(name);
    response.cookies.set(name, "", { path: "/", maxAge: 0 });
  });
}

function isSameOriginRequest(request: NextRequest): boolean {
  const expected = request.nextUrl.origin;
  const origin = request.headers.get("origin");
  if (origin) return origin === expected;

  const referer = request.headers.get("referer");
  if (!referer) return false;

  try {
    return new URL(referer).origin === expected;
  } catch {
    return false;
  }
}

export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const createResponse = () =>
    withSecurityHeaders(
      NextResponse.next({ request: { headers: requestHeaders } }),
      csp
    );

  let supabaseResponse = createResponse();
  let cookiesRefreshed = false;
  let shouldClearAuthCookies = false;

  const { pathname } = request.nextUrl;

  // Vuelta de Google (OAuth) a la portada: si Supabase no tiene autorizada
  // la URL /auth/callback, devuelve al usuario a la "Site URL" (la portada)
  // con ?code=… y la sesión no llega a completarse. Se reenvía al callback
  // con los mismos parámetros para terminar el inicio de sesión.
  if (pathname === "/") {
    const params = request.nextUrl.searchParams;
    if (params.has("code")) {
      const url = request.nextUrl.clone();
      url.pathname = "/auth/callback";
      return withSecurityHeaders(NextResponse.redirect(url), csp);
    }
    if (params.has("error") && params.has("error_description")) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = "";
      url.searchParams.set("error", "auth_callback_failed");
      return withSecurityHeaders(NextResponse.redirect(url), csp);
    }
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: AUTH_COOKIE_OPTIONS,
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesRefreshed = true;
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = createResponse();
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, {
              ...options,
              ...AUTH_COOKIE_OPTIONS,
            })
          );
        },
      },
    }
  );

  // CSRF hardening: for state-changing API requests, require same-origin Origin/Referer.
  const method = request.method.toUpperCase();
  const isMutation = ["POST", "PUT", "PATCH", "DELETE"].includes(method);
  if (isMutation && pathname.startsWith("/api/")) {
    if (!isSameOriginRequest(request)) {
      return withSecurityHeaders(
        NextResponse.json(
          { error: "Cross-origin request blocked" },
          { status: 403 }
        ),
        csp
      );
    }
  }

  const authHeader = request.headers.get("authorization");
  const hasBearerToken =
    typeof authHeader === "string" && authHeader.startsWith("Bearer ");
  const isExercisesReadApi =
    request.method === "GET" && pathname.startsWith("/api/exercises");
  const isClassesReadApi =
    request.method === "GET" && pathname.startsWith("/api/classes");
  const isProfileBootstrapApi =
    pathname === "/api/users" && request.method === "POST" && hasBearerToken;
  // Torneos de prueba sin cuenta: la API de torneos deja pasar a quien trae
  // el enlace de edición (cookie tpg_<id>); la ruta comprueba el enlace.
  const isGuestTournamentApi =
    pathname.startsWith("/api/tournaments/") &&
    request.cookies.getAll().some((c) => c.name.startsWith("tpg_"));
  const isPublic =
    PUBLIC_EXACT.has(pathname) ||
    PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(p)) ||
    isGuestTournamentApi ||
    isExercisesReadApi ||
    isClassesReadApi ||
    isProfileBootstrapApi;
  const isApiRoute = pathname.startsWith("/api/");
  const isPrivatePage = PRIVATE_PAGE_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );
  // Biblioteca pública: máximo FREE_VIEWS_LIMIT fichas para visitantes sin
  // cuenta. Los listados y sus búsquedas no gastan cupo.
  //
  // Solo cuentan las navegaciones de verdad del navegador. Next borra las
  // cabeceras de Flight (RSC y next-router-prefetch entre ellas) antes de
  // llegar aquí, así que desde el proxy un prefetch de <Link> y una
  // navegación del router son indistinguibles: las dos son peticiones fetch
  // y llegan con sec-fetch-dest: empty. La única señal fiable que queda es
  // sec-fetch-dest: document. Sin este filtro, bajar por un listado dispara
  // el prefetch de cada tarjeta y agota el cupo sin abrir una sola ficha.
  const isDocumentRequest =
    request.headers.get("sec-fetch-dest") === "document";
  const gateLibrary =
    request.method === "GET" &&
    isDocumentRequest &&
    isLibraryPath(pathname) &&
    !isBotUserAgent(request.headers.get("user-agent"));
  // La biblioteca es pública, pero si trae cookie de sesión hay que
  // comprobar al usuario igualmente: el refresco del token solo lo puede
  // escribir el proxy (ver lib/supabase/server.ts). Si no se hace aquí, un
  // access token caducado se rota en el Server Component, no se llega a
  // guardar, y la siguiente petición invalida el refresh token y cierra la
  // sesión.
  const isLibraryArea =
    pathname === "/exercises" ||
    pathname === "/classes" ||
    pathname.startsWith("/exercises/") ||
    pathname.startsWith("/classes/");
  const hasAuthCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-"));
  const shouldCheckUser =
    !isPublic ||
    pathname === "/login" ||
    pathname === "/register" ||
    (isLibraryArea && hasAuthCookie);

  let user: Awaited<ReturnType<typeof supabase.auth.getUser>>["data"]["user"] =
    null;
  if (shouldCheckUser) {
    try {
      const {
        data: { user: currentUser },
        error,
      } = await supabase.auth.getUser();

      if (error) throw error;
      user = currentUser;
    } catch (error) {
      if (isRecoverableAuthError(error)) {
        shouldClearAuthCookies = true;
        clearSupabaseAuthCookies(request, supabaseResponse);
      } else {
        console.error("Unexpected Supabase auth error in proxy", error);
      }
    }
  }

  if (!user && !isPublic) {
    if (isApiRoute) {
      const response = NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 }
      );
      if (shouldClearAuthCookies) clearSupabaseAuthCookies(request, response);
      return withSecurityHeaders(response, csp);
    }
    if (!isPrivatePage) {
      return withSecurityHeaders(supabaseResponse, csp);
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    const response = NextResponse.redirect(url);
    if (shouldClearAuthCookies) clearSupabaseAuthCookies(request, response);
    return withSecurityHeaders(response, csp);
  }

  if (gateLibrary && !user) {
    const result = countView(
      request.cookies.get(FREE_VIEWS_COOKIE)?.value,
      viewKey(pathname)
    );
    if (!result.allowed) {
      const url = request.nextUrl.clone();
      url.pathname = "/register";
      url.search = "?limite=1";
      return withSecurityHeaders(NextResponse.redirect(url), csp);
    }
    if (result.changed) {
      supabaseResponse.cookies.set(FREE_VIEWS_COOKIE, result.views.join("."), {
        path: "/",
        maxAge: FREE_VIEWS_MAX_AGE,
        sameSite: "lax",
        httpOnly: true,
        secure: isProd,
      });
    }
  }

  // Sesiones abiertas antes de pasar a cookies httpOnly: al navegar, se
  // vuelven a escribir las cookies de sesión como httpOnly (el navegador
  // sustituye la antigua, que el JavaScript de la página sí podía leer).
  if (
    user &&
    !cookiesRefreshed &&
    request.method === "GET" &&
    request.headers.get("sec-fetch-dest") === "document"
  ) {
    for (const c of request.cookies.getAll()) {
      if (!c.name.startsWith("sb-")) continue;
      supabaseResponse.cookies.set(c.name, c.value, {
        ...AUTH_COOKIE_OPTIONS,
        maxAge: 400 * 24 * 60 * 60,
      });
    }
  }

  if (user && (pathname === "/login" || pathname === "/register")) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return withSecurityHeaders(NextResponse.redirect(url), csp);
  }

  return withSecurityHeaders(supabaseResponse, csp);
}

export const config = {
  matcher: [
    // Static PWA/SEO files must never hit the auth redirect: a service worker
    // script behind a redirect fails to register.
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|sw.js|manifest.webmanifest|apple-icon.png|icon-.*\\.png|opengraph-image|landing/).*)",
  ],
};
