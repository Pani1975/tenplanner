import { notFound, redirect } from "next/navigation";
import { Users2 } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import {
  getClubAccountClubId,
  getOwnedClub,
  listClubRoster,
} from "@/lib/clubs";
import { getActiveSport } from "@/lib/sports";
import { ClubOwnerPanel } from "../../club/club-owner-panel";
import { listClubCoachProfiles } from "@/lib/club-coach-profiles";
import { CoachProfilesPanel } from "./coach-profiles-panel";
import { getTranslations } from "next-intl/server";
import { getTerm } from "@/lib/i18n-terms";
import { SPORT_LABELS } from "@/lib/sport-constants";

export async function generateMetadata() {
  const term = await getTerm();
  return { title: term("Monitores") };
}
export const dynamic = "force-dynamic";

// Modo gestión: invitar monitores al club, ver quién está dentro, darles de
// baja y llevar la ficha de cada uno. Solo la cuenta del club.
export default async function ManagementCoachesPage() {
  const tx = await getTranslations("ui.s_monitores_page");
  const term = await getTerm();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  if (!(await getClubAccountClubId(user.id))) notFound();
  const [club, activeSport] = await Promise.all([
    getOwnedClub(user.id),
    getActiveSport(user.id),
  ]);
  if (!club) notFound();
  const [{ members, invites }, profiles] = await Promise.all([
    listClubRoster(club.id),
    listClubCoachProfiles(club.id),
  ]);

  return (
    <div className="tp-page">
      <div className="tp-page-pad mx-auto max-w-5xl space-y-6">
        <header className="tp-hero-panel p-6 text-white sm:p-8">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full bg-[#D6FF38] px-3 py-1 text-[11px] font-black uppercase text-[#050505]">
            <Users2 className="size-3.5" />
            {tx("modoGestion")}
          </div>
          <h1 className="text-4xl font-black leading-tight sm:text-5xl">
            {tx("monitoresV1", { v1: club.name })}
          </h1>
          <p className="mt-3 max-w-2xl text-sm font-semibold leading-6 text-white/62">
            {tx("invitaMonitoresPorEmail", { v1: club.name })}</p>
        </header>
        <ClubOwnerPanel
          club={club}
          initialMembers={members}
          initialInvites={invites}
          defaultSport={activeSport}
        />
        <CoachProfilesPanel
          key={[
            ...profiles.map((p) => `${p.id}:${p.updatedAt}`),
            ...members.map((m) => m.id),
          ].join("|")}
          clubName={club.name}
          initialProfiles={profiles}
          members={members.map((m) => ({
            id: m.id,
            name: m.name,
            email: m.email,
            image: m.image,
            sportLabel: term(SPORT_LABELS[m.sport]),
          }))}
        />
      </div>
    </div>
  );
}
