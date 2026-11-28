import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { db } from "@/db";
import { drPlannerChats, drPlannerMessages, users } from "@/db/schema";
import { and, asc, eq } from "drizzle-orm";
import { DrPlannerChat } from "./chat-client";
import { isDrPlannerEnabled } from "@/lib/app-settings";
import { DrPlannerLocked } from "@/components/app/dr-planner/dr-planner-locked";
import { isUuid } from "@/lib/ids";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default async function DrPlannerChatPage({ params }: PageProps) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const user = session?.user ?? null;
  if (!user) redirect("/login");

  const [enabled, profile] = await Promise.all([
    isDrPlannerEnabled(),
    db
      .select({ isAdmin: users.isAdmin })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1),
  ]);

  if (!enabled) {
    return <DrPlannerLocked isAdmin={profile[0]?.isAdmin ?? false} />;
  }

  const [chat] = await db
    .select({ title: drPlannerChats.title })
    .from(drPlannerChats)
    .where(and(eq(drPlannerChats.id, id), eq(drPlannerChats.userId, user.id)))
    .limit(1);

  if (!chat) notFound();

  const rows = await db
    .select({
      id: drPlannerMessages.id,
      role: drPlannerMessages.role,
      parts: drPlannerMessages.parts,
    })
    .from(drPlannerMessages)
    .where(eq(drPlannerMessages.chatId, id))
    .orderBy(asc(drPlannerMessages.orderIndex));

  return (
    <DrPlannerChat
      chatId={id}
      initialTitle={chat.title}
      initialMessages={rows as unknown as Record<string, unknown>[]}
    />
  );
}
