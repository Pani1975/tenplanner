import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/auth/finish-sign-in";
import {
  getClientIp,
  rateLimit,
  tooManyRequestsResponse,
} from "@/lib/rate-limit";

/**
 * Acciones de cuenta que antes hacía el navegador con la sesión de Supabase.
 * Las cookies de sesión son httpOnly (lib/supabase/cookie-options.ts): solo el
 * servidor puede leerlas y escribirlas, así que todo pasa por aquí.
 */
type Ctx = { params: Promise<{ action: string }> };

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(1).max(200);

const signInSchema = z.object({ email, password });
const emailSchema = z.object({ email });
const oauthSchema = z.object({
  next: z.string().max(500).optional().nullable(),
  accountType: z
    .enum(["familia", "jugador", "monitor", "club"])
    .optional()
    .nullable(),
  adult: z.boolean().optional(),
});
const signUpSchema = z.object({
  email,
  password: z.string().min(8).max(200),
  name: z.string().trim().min(1).max(120),
  accountType: z.enum(["familia", "jugador"]).optional().nullable(),
  adultConfirmed: z.boolean().optional(),
  club: z
    .object({
      name: z.string().trim().min(1).max(160),
      seats: z.string().max(10).optional().nullable(),
      address: z.string().max(300).optional().nullable(),
      phone: z.string().max(40).optional().nullable(),
      website: z.string().max(300).optional().nullable(),
    })
    .optional()
    .nullable(),
});
const updateUserSchema = z
  .object({
    password: z.string().min(8).max(200).optional(),
    fullName: z.string().trim().min(1).max(120).optional(),
  })
  .refine((v) => v.password || v.fullName);

const ok = (data: unknown = { ok: true }) => NextResponse.json({ data });
const fail = (error: string, status = 400) =>
  NextResponse.json({ error }, { status });

// Eventos del registro en los registros de Vercel. Nunca correo, nombre ni
// contraseña: solo tipo de cuenta y códigos.
function logRegisterEvent(
  event: "register_started" | "register_failed" | "register_completed",
  accountType: string,
  extra: Record<string, string | boolean> = {}
) {
  console.log(
    JSON.stringify({
      event,
      accountType,
      ...extra,
      timestamp: new Date().toISOString(),
    })
  );
}

async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function limited(request: Request, key: string, max: number) {
  const result = await rateLimit(
    `auth-${key}:${getClientIp(request.headers)}`,
    max,
    15 * 60_000
  );
  return result.ok ? null : tooManyRequestsResponse(result);
}

export async function POST(request: Request, ctx: Ctx) {
  const { action } = await ctx.params;
  const origin = new URL(request.url).origin;
  const body = await readJson(request);
  const supabase = await createClient();

  switch (action) {
    case "sign-in": {
      const tooMany = await limited(request, "sign-in", 20);
      if (tooMany) return tooMany;
      const parsed = signInSchema.safeParse(body);
      if (!parsed.success) return fail("invalid");
      const { error } = await supabase.auth.signInWithPassword(parsed.data);
      if (error) {
        return fail(
          error.message.toLowerCase().includes("email not confirmed")
            ? "email_not_confirmed"
            : "invalid",
          401
        );
      }
      return ok();
    }

    case "sign-up": {
      const tooMany = await limited(request, "sign-up", 10);
      if (tooMany) return tooMany;
      const parsed = signUpSchema.safeParse(body);
      if (!parsed.success) {
        logRegisterEvent("register_failed", "desconocido", { code: "invalid" });
        return fail("invalid");
      }
      const v = parsed.data;
      const accountType = v.club ? "club" : (v.accountType ?? "monitor");
      logRegisterEvent("register_started", accountType);
      const { data, error } = await supabase.auth.signUp({
        email: v.email,
        password: v.password,
        options: {
          emailRedirectTo: `${origin}/auth/callback`,
          data: {
            full_name: v.name,
            role: "coach",
            ...(v.accountType ? { account_type: v.accountType } : {}),
            ...(v.adultConfirmed
              ? { adult_confirmed_at: new Date().toISOString() }
              : {}),
            ...(v.club
              ? {
                  club_name: v.club.name,
                  club_seats: v.club.seats || null,
                  club_address: v.club.address || null,
                  club_phone: v.club.phone || null,
                  club_website: v.club.website || null,
                }
              : {}),
          },
        },
      });
      if (error) {
        logRegisterEvent("register_failed", accountType, {
          code: error.code ?? "unknown",
        });
        return fail(error.message);
      }
      const identities = data.user?.identities;
      // Supabase no da error si el correo ya existe: se marca aparte.
      logRegisterEvent("register_completed", accountType, {
        needsEmailConfirmation: !data.session,
        alreadyRegistered: Array.isArray(identities) && identities.length === 0,
      });
      return ok({
        userId: data.user?.id ?? null,
        email: data.user?.email ?? null,
        hasSession: !!data.session,
        alreadyRegistered: Array.isArray(identities) && identities.length === 0,
      });
    }

    case "resend": {
      const tooMany = await limited(request, "resend", 5);
      if (tooMany) return tooMany;
      const parsed = emailSchema.safeParse(body);
      if (!parsed.success) return fail("invalid");
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: parsed.data.email,
        options: { emailRedirectTo: `${origin}/auth/callback` },
      });
      return error ? fail("resend_failed", 502) : ok();
    }

    case "forgot-password": {
      const tooMany = await limited(request, "forgot", 5);
      if (tooMany) return tooMany;
      const parsed = emailSchema.safeParse(body);
      if (!parsed.success) return fail("invalid");
      const { error } = await supabase.auth.resetPasswordForEmail(
        parsed.data.email,
        { redirectTo: `${origin}/reset-password` }
      );
      return error ? fail(error.message, 502) : ok();
    }

    case "oauth": {
      const parsed = oauthSchema.safeParse(body ?? {});
      if (!parsed.success) return fail("invalid");
      const callback = new URL(`${origin}/auth/callback`);
      if (parsed.data.accountType) {
        callback.searchParams.set("account_type", parsed.data.accountType);
        if (parsed.data.accountType === "jugador" && parsed.data.adult) {
          callback.searchParams.set("adult", "1");
        }
      }
      if (parsed.data.next) {
        callback.searchParams.set("next", safeNext(parsed.data.next));
      }
      // El verificador PKCE queda en una cookie httpOnly; /auth/callback lo
      // lee en el servidor al volver de Google.
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: callback.toString(), skipBrowserRedirect: true },
      });
      if (error || !data.url) return fail("oauth_failed", 502);
      return ok({ url: data.url });
    }

    case "update-user": {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return fail("Unauthorized", 401);
      const parsed = updateUserSchema.safeParse(body);
      if (!parsed.success) return fail("invalid");
      const { error } = await supabase.auth.updateUser({
        ...(parsed.data.password ? { password: parsed.data.password } : {}),
        ...(parsed.data.fullName
          ? { data: { full_name: parsed.data.fullName } }
          : {}),
      });
      return error ? fail(error.message) : ok();
    }

    case "sign-out": {
      await supabase.auth.signOut();
      return ok();
    }

    default:
      return fail("Not found", 404);
  }
}

// ¿Hay sesión? Lo usa la página de nueva contraseña, que llega desde el
// enlace del correo (/auth/confirm ya abrió la sesión en el servidor).
export async function GET(_request: Request, ctx: Ctx) {
  const { action } = await ctx.params;
  if (action !== "session") return fail("Not found", 404);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return ok({ signedIn: !!user });
}
