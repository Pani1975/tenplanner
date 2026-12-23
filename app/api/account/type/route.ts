import { NextResponse } from "next/server";
import { z } from "zod";
import { isAccountTypePending } from "@/lib/auth/account-type-choice";
import { createClubFromSignup } from "@/lib/club-signup";
import { getCoachMemberships } from "@/lib/clubs";
import { createClient } from "@/lib/supabase/server";
import { resetToDefaultWorkMode } from "@/lib/work-mode";

const bodySchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("club"),
    clubName: z.string().trim().min(2).max(160),
  }),
  z.object({ type: z.literal("monitor") }),
  // Jugador: solo mayores de 18, igual que en /register.
  z.object({ type: z.literal("jugador"), adult: z.literal(true) }),
]);

const HOME = { club: "/club", monitor: "/dashboard", jugador: "/jugador" };

/** Tipo de cuenta de quien entró con Google por primera vez (/elegir-cuenta). */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Solo una vez, al crear la cuenta: un monitor no se convierte en club.
  if (!isAccountTypePending(user.user_metadata))
    return NextResponse.json({ error: "already_chosen" }, { status: 409 });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json({ error: "invalid" }, { status: 422 });
  const choice = parsed.data;

  try {
    if (choice.type === "club") {
      if ((await getCoachMemberships(user.id)).length > 0)
        return NextResponse.json({ error: "is_coach" }, { status: 409 });
      // Si ya se creó en un intento anterior, no lo duplica.
      await createClubFromSignup({
        id: user.id,
        email: user.email,
        user_metadata: { club_name: choice.clubName },
      });
    }

    const { error } = await supabase.auth.updateUser({
      data: {
        account_type_pending: null,
        ...(choice.type === "jugador"
          ? {
              account_type: "jugador",
              adult_confirmed_at: new Date().toISOString(),
            }
          : {}),
      },
    });
    if (error) throw error;
    await resetToDefaultWorkMode(user.id);
  } catch (error) {
    console.error("Error saving account type", { userId: user.id, error });
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }

  console.log(
    JSON.stringify({
      event: "register_completed",
      accountType: choice.type,
      provider: "google",
      timestamp: new Date().toISOString(),
    })
  );
  return NextResponse.json({ data: { next: HOME[choice.type] } });
}
