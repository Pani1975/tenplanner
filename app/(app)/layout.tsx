import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { createClient } from "@/lib/supabase/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  CHOOSE_ACCOUNT_PATH,
  isAccountTypePending,
} from "@/lib/auth/account-type-choice";
import AppShell from "@/components/app/app-shell";
import { getAppSettings, type SettingKey } from "@/lib/app-settings";
import {
  getActiveWorkClubId,
  getClubAccountClubId,
  getClubOptionsForUser,
  getPendingInvitesForEmail,
} from "@/lib/clubs";
import { getActiveSport } from "@/lib/sports";
import { isFamilyOnlyUser } from "@/lib/family";
import { isFamilyAccountType } from "@/lib/family-account";
import { isPlayerView } from "@/lib/players/view";
import { getPlayerLinks } from "@/lib/players/club";
import { NO_PLAYER_LINKS } from "@/lib/players/links";
import { countUnreadMessages } from "@/lib/messages";
import { FullIntlProvider } from "@/components/full-intl-provider";

const APP_LAYOUT_SETTING_KEYS = [
  "feature.dr_planner_enabled",
  "feature.session_templates_enabled",
  "feature.exercise_creation_enabled",
  "feature.groups_enabled",
  "feature.calendar_enabled",
  "system.maintenance_banner",
  "brand.app_name",
] as const satisfies readonly SettingKey[];

type SettingsMap = Awaited<ReturnType<typeof getAppSettings>>;

function booleanSetting(
  settings: SettingsMap,
  key: SettingKey,
  fallback = false
) {
  const value = settings.get(key);
  return typeof value === "boolean" ? value : fallback;
}

function stringSetting(settings: SettingsMap, key: SettingKey, fallback = "") {
  const value = settings.get(key);
  return typeof value === "string" ? value : fallback;
}

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");
  // Entró con Google por primera vez y aún no ha elegido el tipo de cuenta.
  if (isAccountTypePending(user.user_metadata)) redirect(CHOOSE_ACCOUNT_PATH);

  const [
    [row],
    appSettings,
    workModeClubs,
    activeWorkClubId,
    activeSport,
    familyOnly,
    pendingInvites,
    unreadMessages,
    clubAccountClubId,
  ] = await Promise.all([
    db
      .select({
        isAdmin: users.isAdmin,
        image: users.image,
        isPlatformAccount: users.isPlatformAccount,
        adminMode: users.adminMode,
        managementMode: users.managementMode,
      })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1),
    getAppSettings(APP_LAYOUT_SETTING_KEYS),
    getClubOptionsForUser(user.id),
    getActiveWorkClubId(user.id),
    getActiveSport(user.id),
    // Si falla (p. ej. sin tablas de mensajes), se muestra la app completa
    isFamilyOnlyUser(user.id, isFamilyAccountType(user.user_metadata)).catch(
      () => false
    ),
    // Invitaciones de club a su email: se avisan dentro de la app
    getPendingInvitesForEmail(user.id, user.email).catch(() => []),
    // Contador de mensajes nuevos junto a "Mensajes"
    countUnreadMessages(user.id).catch(() => 0),
    // Cuenta de un club: Modo <club> + Modo gestión, sin Modo particular
    getClubAccountClubId(user.id),
  ]);

  const isAdmin = row?.isAdmin ?? false;
  // Vista de jugador: cuenta de jugador o administrador con «Ver como:
  // jugador» (lib/players/view.ts). Con club vinculado ve también Mis
  // sesiones, Mensajes e Informes.
  const playerView = await isPlayerView(user, familyOnly);
  const playerLinks = playerView
    ? await getPlayerLinks(user.id).catch(() => NO_PLAYER_LINKS)
    : NO_PLAYER_LINKS;
  const avatarUrl =
    row?.image ??
    (typeof user.user_metadata?.avatar_url === "string"
      ? user.user_metadata.avatar_url
      : null);
  const drPlannerEnabled = booleanSetting(
    appSettings,
    "feature.dr_planner_enabled",
    false
  );
  const maintenanceBanner = stringSetting(
    appSettings,
    "system.maintenance_banner"
  );
  const appName = stringSetting(appSettings, "brand.app_name", "TenPlanner");

  return (
    <FullIntlProvider>
      <AppShell
        user={user}
        avatarUrl={avatarUrl}
        isAdmin={isAdmin}
        drPlannerEnabled={drPlannerEnabled}
        features={{
          sessionTemplates: booleanSetting(
            appSettings,
            "feature.session_templates_enabled",
            true
          ),
          exerciseCreation: booleanSetting(
            appSettings,
            "feature.exercise_creation_enabled",
            true
          ),
          groups: booleanSetting(appSettings, "feature.groups_enabled", true),
          calendar: booleanSetting(appSettings, "feature.calendar_enabled", true),
        }}
        maintenanceBanner={maintenanceBanner}
        appName={appName}
        workModeClubs={workModeClubs}
        activeWorkClubId={activeWorkClubId}
        tenPlannerMode={!!row?.isPlatformAccount || (isAdmin && !!row?.adminMode)}
        platformAccount={!!row?.isPlatformAccount}
        clubAccountClubId={clubAccountClubId}
        managementMode={!!clubAccountClubId && !!row?.managementMode}
        activeSport={activeSport}
        familyOnly={familyOnly || playerView}
        playerAccount={playerView}
        playerLinks={playerLinks}
        pendingInvites={pendingInvites}
        unreadMessages={unreadMessages}
      >
        {children}
      </AppShell>
    </FullIntlProvider>
  );
}
