import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { sessionDrafts } from "@/db/schema";
import { createClient } from "@/lib/supabase/server";
import { isUuid, notFoundJson } from "@/lib/ids";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  if (!isUuid(id)) return notFoundJson();

  await db
    .delete(sessionDrafts)
    .where(and(eq(sessionDrafts.id, id), eq(sessionDrafts.userId, user.id)));

  return new NextResponse(null, { status: 204 });
}
