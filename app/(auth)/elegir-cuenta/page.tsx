import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isAccountTypePending } from "@/lib/auth/account-type-choice";
import { createClient } from "@/lib/supabase/server";
import { ChooseAccountClient } from "./choose-account-client";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function ChooseAccountPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (!isAccountTypePending(user.user_metadata)) redirect("/dashboard");
  const { type } = await searchParams;
  return <ChooseAccountClient initialType={type === "club" ? "club" : null} />;
}
