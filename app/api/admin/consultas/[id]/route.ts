import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { supportInquiries, users } from "@/db/schema";
import { createClient } from "@/lib/supabase/server";

const bodySchema = z.object({ handled: z.boolean() });

// Marcar una consulta como atendida (o devolverla a pendiente). Solo admin.
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const [row] = await db
    .select({ isAdmin: users.isAdmin })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);
  if (!row?.isAdmin) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success || !z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  const [updated] = await db
    .update(supportInquiries)
    .set({ handledAt: parsed.data.handled ? new Date() : null })
    .where(eq(supportInquiries.id, id))
    .returning({ id: supportInquiries.id });
  if (!updated) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ data: { ok: true } });
}
