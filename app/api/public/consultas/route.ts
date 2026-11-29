import { NextResponse, after } from "next/server";
import { getSiteUrl } from "@/lib/email";
import { notifyAdminsOfInquiry } from "@/lib/support/notify";
import { z } from "zod";
import { db } from "@/db";
import { supportInquiries } from "@/db/schema";
import { createClient } from "@/lib/supabase/server";
import {
  getClientIp,
  rateLimit,
  tooManyRequestsResponse,
} from "@/lib/rate-limit";
import { INQUIRY_AUDIENCES } from "@/lib/support/inquiries";

const bodySchema = z.object({
  audience: z.enum(INQUIRY_AUDIENCES),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().max(255).email(),
  message: z.string().trim().min(5).max(4000),
  // Campo trampa: las personas no lo ven ni lo rellenan.
  website: z.string().max(200).optional(),
});

// Formulario de dudas del Centro de ayuda. Público (también sin sesión).
export async function POST(request: Request) {
  const limit = await rateLimit(
    `consultas:${getClientIp(request.headers)}`,
    5,
    60 * 60_000
  );
  if (!limit.ok) return tooManyRequestsResponse(limit);

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  const { website, ...data } = parsed.data;
  // Si el campo trampa viene relleno, es un robot: respondemos «ok» sin guardar.
  if (website) return NextResponse.json({ data: { ok: true } });

  let userId: string | null = null;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    userId = user?.id ?? null;
  } catch {
    userId = null;
  }

  try {
    await db.insert(supportInquiries).values({ ...data, userId });
    const siteUrl = getSiteUrl(request.url);
    after(() => notifyAdminsOfInquiry(data, siteUrl));
    return NextResponse.json(
      { data: { ok: true } },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e) {
    console.error("[consultas]", e);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
