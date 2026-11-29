"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CoachAvatar } from "@/components/app/coach-avatar";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Check,
  Unlink,
  Copy,
  Link2,
  Loader2,
  Mail,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  CoachProfileForm,
  type CoachProfileInitial,
  type CoachProfileSubmitResult,
} from "@/components/app/coach-profile-form";
import type { CoachProfileView } from "@/lib/club-coach-profiles";
import {
  formatExperienceRange,
  summarizeAvailability,
  type CoachProfileData,
} from "@/lib/coach-profile";
import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";
import { useLocale } from "next-intl";
import { useTerm } from "@/lib/i18n-terms";

type Member = {
  id: string;
  name: string;
  email: string;
  image: string | null;
  sportLabel: string;
};

/** Una tarjeta: la ficha del monitor, su cuenta en el club o las dos. */
type Entry = {
  key: string;
  name: string;
  email: string;
  profile: CoachProfileView | null;
  member: Member | null;
};

type Creating =
  | null
  | { mode: "direct"; prefill?: CoachProfileInitial }
  | { mode: "link" };

const dateFormat = (loc: string) => new Intl.DateTimeFormat(loc, {
  day: "numeric",
  month: "short",
  year: "numeric",
});

function sortByName(list: CoachProfileView[]) {
  return [...list].sort((a, b) => a.fullName.localeCompare(b.fullName, "es"));
}

async function callApi(
  url: string,
  method: "POST" | "PATCH" | "DELETE",
  body?: unknown
) {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const json = await res.json().catch(() => null);
  return { ok: res.ok, json } as {
    ok: boolean;
    json: {
      data?: CoachProfileView;
      emailSent?: boolean;
      error?: string;
      fieldErrors?: Record<string, string>;
    } | null;
  };
}

function failure(
  json: {
    error?: string;
    fieldErrors?: Record<string, string>;
  } | null
): CoachProfileSubmitResult {
  return {
    ok: false,
    error: json?.error ?? "No se pudo guardar. Inténtalo de nuevo.",
    fieldErrors: json?.fieldErrors,
  };
}

export function CoachProfilesPanel({
  clubName,
  initialProfiles,
  members: initialMembers,
}: {
  clubName: string;
  initialProfiles: CoachProfileView[];
  members: Member[];
}) {
  const intlLocale = useLocale() === "en" ? "en-GB" : "es-ES";
  const tx = useTranslations("ui.s_monitores_coachprofilespanel");
  const [profiles, setProfiles] = useState(initialProfiles);
  const [creating, setCreating] = useState<Creating>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const router = useRouter();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [members, setMembers] = useState(initialMembers);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const profileEmails = new Set(profiles.map((p) => p.email));
  const accountEmails = new Set(members.map((m) => m.email.toLowerCase()));
  const membersWithoutProfile = members.filter(
    (m) => !profileEmails.has(m.email.toLowerCase())
  );
  const memberByEmail = new Map(
    members.map((m) => [m.email.toLowerCase(), m] as const)
  );
  const entries: Entry[] = [
    ...profiles.map((p) => ({
      key: `p:${p.id}`,
      name: p.fullName,
      email: p.email,
      profile: p,
      member: memberByEmail.get(p.email) ?? null,
    })),
    ...membersWithoutProfile.map((m) => ({
      key: `m:${m.id}`,
      name: m.name,
      email: m.email,
      profile: null,
      member: m,
    })),
  ].sort((x, y) => x.name.localeCompare(y.name, "es"));
  const openEntry = entries.find((e) => e.key === openKey) ?? null;

  function upsert(view: CoachProfileView) {
    setProfiles((prev) =>
      sortByName([...prev.filter((p) => p.id !== view.id), view])
    );
  }

  function describeLinkResult(
    view: CoachProfileView,
    emailSent: boolean | undefined
  ) {
    setNotice(
      emailSent
        ? `Enlace enviado a ${view.email}.`
        : tx("noHemosPodidoEnviar", { v1: view.email })
    );
  }

  async function createDirect(
    data: CoachProfileData
  ): Promise<CoachProfileSubmitResult> {
    const { ok, json } = await callApi("/api/clubs/coach-profiles", "POST", {
      mode: "direct",
      profile: data,
    });
    if (!ok || !json?.data) return failure(json);
    upsert(json.data);
    setCreating(null);
    setOpenKey(`p:${json.data.id}`);
    setNotice(`Ficha de ${json.data.fullName} guardada.`);
    return { ok: true };
  }

  async function requestLink(fullName: string, email: string) {
    setError(null);
    setNotice(null);
    const { ok, json } = await callApi("/api/clubs/coach-profiles", "POST", {
      mode: "link",
      fullName,
      email,
    });
    if (!ok || !json?.data) {
      setError(json?.error ?? tx("noSePudoCrear"));
      return false;
    }
    upsert(json.data);
    setCreating(null);
    describeLinkResult(json.data, json.emailSent);
    return true;
  }

  async function saveEdit(
    id: string,
    data: CoachProfileData
  ): Promise<CoachProfileSubmitResult> {
    const { ok, json } = await callApi(
      `/api/clubs/coach-profiles/${id}`,
      "PATCH",
      { profile: data }
    );
    if (!ok || !json?.data) return failure(json);
    upsert(json.data);
    setEditingId(null);
    setNotice(`Ficha de ${json.data.fullName} guardada.`);
    return { ok: true };
  }

  async function resendLink(profile: CoachProfileView) {
    setBusyId(profile.id);
    setError(null);
    setNotice(null);
    try {
      const { ok, json } = await callApi(
        `/api/clubs/coach-profiles/${profile.id}/link`,
        "POST"
      );
      if (!ok || !json?.data) {
        setError(json?.error ?? tx("noSePudoEnviar"));
        return;
      }
      upsert(json.data);
      describeLinkResult(json.data, json.emailSent);
    } finally {
      setBusyId(null);
    }
  }

  async function remove(profile: CoachProfileView) {
    if (
      !window.confirm(
        tx("eliminarLaFichaDe", { v1: profile.fullName })
      )
    )
      return;
    setBusyId(profile.id);
    setError(null);
    setNotice(null);
    try {
      const { ok, json } = await callApi(
        `/api/clubs/coach-profiles/${profile.id}`,
        "DELETE"
      );
      if (!ok) {
        setError(json?.error ?? tx("noSePudoEliminar"));
        return;
      }
      setProfiles((prev) => prev.filter((p) => p.id !== profile.id));
      setOpenKey(null);
    } finally {
      setBusyId(null);
    }
  }

  async function removeMember(member: Member) {
    if (
      !window.confirm(
        `¿Desvincular a ${member.name} del club? Dejará de ver el contenido del club.`
      )
    )
      return;
    setBusyId(member.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/clubs/members/${member.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setError("No se pudo desvincular al monitor.");
        return;
      }
      setMembers((prev) => prev.filter((m) => m.id !== member.id));
      setOpenKey(null);
      setNotice(`${member.name} ya no está vinculado al club.`);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function copyLink(profile: CoachProfileView) {
    if (!profile.linkToken) return;
    const url = `${window.location.origin}/ficha-monitor/${profile.linkToken}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(profile.id);
      setTimeout(() => setCopiedId((c) => (c === profile.id ? null : c)), 2000);
    } catch {
      // Sin portapapeles: el gestor puede volver a pedir el envío por email.
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-black text-foreground">
            Monitores del club{" "}
            <span className="text-base font-bold text-foreground/45">
              ({entries.length})
            </span>
          </h2>
          <p className="mt-1 max-w-xl text-xs leading-5 text-foreground/55">
            {tx("datosDeContactoFormacion")}
          </p>
        </div>
        {creating === null && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setCreating({ mode: "direct" })}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-4 text-sm font-bold text-foreground hover:bg-muted"
            >
              <Plus className="size-4" />
              {tx("rellenarUnaFicha")}
            </button>
            <button
              type="button"
              onClick={() => setCreating({ mode: "link" })}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-4 text-sm font-bold text-foreground hover:bg-muted"
            >
              <Mail className="size-4" />
              {tx("pedirQueLaRellene")}
            </button>
          </div>
        )}
      </div>

      {notice && <p className="text-sm font-semibold text-foreground/70">{notice}</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}

      {creating?.mode === "direct" && (
        <div className="rounded-[28px] border border-brand/30 bg-brand/5 p-5">
          <h3 className="mb-4 text-sm font-black text-foreground">
            {tx("nuevaFichaDeMonitor")}
          </h3>
          <CoachProfileForm
            key={creating.prefill?.email ?? "new"}
            initial={creating.prefill}
            submitLabel="Guardar ficha"
            onSubmit={createDirect}
            onCancel={() => setCreating(null)}
          />
        </div>
      )}

      {creating?.mode === "link" && (
        <RequestLinkForm
          clubName={clubName}
          onSubmit={requestLink}
          onCancel={() => setCreating(null)}
        />
      )}

      {entries.length === 0 && creating === null && (
        <p className="rounded-[28px] border border-dashed border-foreground/15 p-8 text-center text-sm text-foreground/55">
          Todavía no hay monitores. Pulsa «Dar de alta monitor» para invitar
          al primero.
        </p>
      )}

      {entries.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {entries.map((entry) => {
            const { profile, member } = entry;
            return (
              <li key={entry.key}>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setOpenKey(entry.key);
                  }}
                  className="group flex h-full w-full flex-col items-center gap-3 rounded-[28px] border border-[#050505]/10 bg-white p-5 text-center transition hover:-translate-y-0.5 hover:border-brand/60 hover:shadow-md dark:border-white/10 dark:bg-[#10100e]"
                >
                  <CoachAvatar
                    avatar={profile?.avatar}
                    fallbackImage={member?.image}
                    name={entry.name}
                    className="size-24 ring-4 ring-brand/30 transition group-hover:ring-brand/70"
                  />
                  <span className="w-full">
                    <span className="block break-words text-xl font-black leading-tight text-foreground">
                      {entry.name}
                    </span>
                    <span className="mt-1 block truncate text-xs text-foreground/55">
                      {entry.email}
                    </span>
                  </span>
                  <span className="mt-auto flex flex-wrap justify-center gap-1.5">
                    {member ? (
                      <Chip tone="brand">{member.sportLabel}</Chip>
                    ) : (
                      <Chip tone="muted">Sin cuenta en el club</Chip>
                    )}
                    {!profile ? (
                      <Chip tone="amber">Sin ficha</Chip>
                    ) : profile.status === "pending" ? (
                      <Chip tone="amber">Ficha pendiente</Chip>
                    ) : (
                      <Chip tone="muted">Ficha completa</Chip>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog
        open={openEntry !== null}
        onOpenChange={(open) => {
          if (!open) {
            setOpenKey(null);
            setEditingId(null);
          }
        }}
      >
        {openEntry && (
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
            <EntryDetail
              entry={openEntry}
              accountEmails={accountEmails}
              editing={
                !!openEntry.profile && editingId === openEntry.profile.id
              }
              busy={
                busyId === openEntry.profile?.id ||
                busyId === openEntry.member?.id
              }
              copied={copiedId === openEntry.profile?.id}
              intlLocale={intlLocale}
              onEdit={(id) => setEditingId(id)}
              onCancelEdit={() => setEditingId(null)}
              onSave={saveEdit}
              onResend={resendLink}
              onCopy={copyLink}
              onRemove={remove}
              onRemoveMember={removeMember}
              onRequestLink={(m) => requestLink(m.name, m.email)}
              onFillFor={(m) => {
                setOpenKey(null);
                setCreating({
                  mode: "direct",
                  prefill: { fullName: m.name, email: m.email },
                });
              }}
            />
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}

function Chip({
  tone,
  children,
}: {
  tone: "brand" | "amber" | "muted";
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide",
        tone === "brand" && "bg-brand/15 text-foreground/80",
        tone === "amber" && "bg-amber-500/15 text-amber-700 dark:text-amber-300",
        tone === "muted" && "bg-foreground/[0.06] text-foreground/60"
      )}
    >
      {children}
    </span>
  );
}

function EntryDetail({
  entry,
  accountEmails,
  editing,
  busy,
  copied,
  intlLocale,
  onEdit,
  onCancelEdit,
  onSave,
  onResend,
  onCopy,
  onRemove,
  onRemoveMember,
  onRequestLink,
  onFillFor,
}: {
  entry: Entry;
  accountEmails: Set<string>;
  editing: boolean;
  busy: boolean;
  copied: boolean;
  intlLocale: string;
  onEdit: (id: string) => void;
  onCancelEdit: () => void;
  onSave: (
    id: string,
    data: CoachProfileData
  ) => Promise<CoachProfileSubmitResult>;
  onResend: (profile: CoachProfileView) => void;
  onCopy: (profile: CoachProfileView) => void;
  onRemove: (profile: CoachProfileView) => void;
  onRemoveMember: (member: Member) => void;
  onRequestLink: (member: Member) => void;
  onFillFor: (member: Member) => void;
}) {
  const tx = useTranslations("ui.s_monitores_coachprofilespanel");
  const { profile, member } = entry;
  // Monitor con cuenta que rellenó su perfil: lo controla él (desde su
  // Perfil); el gestor solo lo ve.
  const coachControlled =
    !!profile && profile.filledByCoach && accountEmails.has(profile.email);
  const firstName = entry.name.split(" ")[0];

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-4 pr-8">
        <CoachAvatar
          avatar={profile?.avatar}
          fallbackImage={member?.image}
          name={entry.name}
          className="size-20 ring-4 ring-brand/30"
        />
        <div className="min-w-0">
          <DialogTitle className="break-words text-2xl font-black leading-tight text-foreground">
            {entry.name}
          </DialogTitle>
          <p className="mt-1 truncate text-sm text-foreground/55">
            {entry.email}
            {profile?.phone ? ` · ${profile.phone}` : ""}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {member ? (
              <Chip tone="brand">{member.sportLabel}</Chip>
            ) : (
              <Chip tone="muted">Sin cuenta en el club</Chip>
            )}
          </div>
        </div>
      </div>

      {profile && editing ? (
        <CoachProfileForm
          initial={profile}
          submitLabel="Guardar cambios"
          onSubmit={(data) => onSave(profile.id, data)}
          onCancel={onCancelEdit}
        />
      ) : profile ? (
        <>
          {profile.status === "pending" ? (
            <p className="text-sm text-foreground/60">
              {profile.linkToken
                ? `Esperando a que ${firstName} rellene su ficha. El enlace caduca el ${dateFormat(intlLocale).format(new Date(profile.linkExpiresAt!))}.`
                : tx("noHayUnEnlace")}
            </p>
          ) : (
            <ProfileSummary profile={profile} />
          )}
          {coachControlled && (
            <p className="text-xs text-foreground/55">
              {tx("estePerfilLoMantiene", { v1: firstName })}
            </p>
          )}
        </>
      ) : (
        <p className="text-sm text-foreground/60">
          {firstName} está vinculado al club pero todavía no tiene ficha.{" "}
          {tx("loRellenaElMonitor")}.
        </p>
      )}

      {!editing && (
        <div className="flex flex-wrap gap-2 border-t border-foreground/10 pt-4">
          {profile && !coachControlled && (
            <>
              <ActionButton
                onClick={() => onEdit(profile.id)}
                icon={<Pencil className="size-3.5" />}
              >
                {profile.status === "pending" ? "Rellenar yo" : "Editar ficha"}
              </ActionButton>
              <ActionButton
                onClick={() => onResend(profile)}
                disabled={busy}
                icon={
                  busy ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Mail className="size-3.5" />
                  )
                }
              >
                {profile.status === "pending"
                  ? tx("enviarEnlaceDeNuevo")
                  : tx("pedirQueLaActualice")}
              </ActionButton>
            </>
          )}
          {profile?.linkToken && (
            <ActionButton
              onClick={() => onCopy(profile)}
              icon={
                copied ? (
                  <Check className="size-3.5 text-brand" />
                ) : (
                  <Copy className="size-3.5" />
                )
              }
            >
              {copied ? "Copiado" : "Copiar enlace"}
            </ActionButton>
          )}
          {!profile && member && (
            <>
              <ActionButton
                onClick={() => onRequestLink(member)}
                icon={<Mail className="size-3.5" />}
              >
                {tx("pedirFicha")}
              </ActionButton>
              <ActionButton
                onClick={() => onFillFor(member)}
                icon={<Pencil className="size-3.5" />}
              >
                Rellenar yo
              </ActionButton>
            </>
          )}
          {profile && (
            <ActionButton
              onClick={() => onRemove(profile)}
              disabled={busy}
              icon={<Trash2 className="size-3.5" />}
              danger
            >
              Eliminar ficha
            </ActionButton>
          )}
          {member && (
            <ActionButton
              onClick={() => onRemoveMember(member)}
              disabled={busy}
              icon={<Unlink className="size-3.5" />}
              danger
            >
              Desvincular del club
            </ActionButton>
          )}
        </div>
      )}
    </div>
  );
}

function ActionButton({
  children,
  icon,
  onClick,
  disabled,
  danger,
}: {
  children: React.ReactNode;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition-colors disabled:opacity-60",
        danger
          ? "border-border text-foreground/60 hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive"
          : "border-border text-foreground hover:bg-muted"
      )}
    >
      {icon}
      {children}
    </button>
  );
}

function RequestLinkForm({
  clubName,
  onSubmit,
  onCancel,
}: {
  clubName: string;
  onSubmit: (fullName: string, email: string) => Promise<boolean>;
  onCancel: () => void;
}) {
  const tx = useTranslations("ui.s_monitores_coachprofilespanel");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!fullName.trim() || !email.trim()) return;
        setSending(true);
        try {
          await onSubmit(fullName.trim(), email.trim());
        } finally {
          setSending(false);
        }
      }}
      className="mt-4 space-y-4 rounded-2xl border border-brand/30 bg-brand/5 p-4"
    >
      <div>
        <h3 className="flex items-center gap-2 text-sm font-black text-foreground">
          <Link2 className="size-4" />
          {tx("pedirLaFichaAl")}
        </h3>
        <p className="mt-1 text-xs leading-5 text-foreground/55">
          {tx("leLlegaraUnCorreo", { v1: clubName })}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="link-name">{tx("nombre")}</Label>
          <Input
            id="link-name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            autoComplete="off"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="link-email">{tx("email")}</Label>
          <Input
            id="link-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="off"
          />
        </div>
      </div>
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={sending || !fullName.trim() || !email.trim()}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-brand px-5 text-sm font-black text-brand-foreground disabled:opacity-60"
        >
          {sending && <Loader2 className="size-4 animate-spin" />}
          {tx("enviarEnlace")}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={sending}
          className="h-10 rounded-full border border-border px-4 text-sm font-bold text-foreground hover:bg-muted"
        >
          {tx("cancelar")}
        </button>
      </div>
    </form>
  );
}

function ProfileSummary({ profile }: { profile: CoachProfileView }) {
  const term = useTerm();
  const intlLocale = useLocale() === "en" ? "en-GB" : "es-ES";
  const tx = useTranslations("ui.s_monitores_coachprofilespanel");
  const availability = summarizeAvailability(profile.availability);
  const rows: { label: string; value: React.ReactNode }[] = [
    { label: tx("telefono"), value: profile.phone ?? "—" },
    { label: tx("email"), value: profile.email },
    {
      label: tx("formacionAcademica"),
      value: profile.academicTraining ?? "—",
    },
    { label: tx("formacionEnTenis"), value: profile.tennisTraining ?? "—" },
    {
      label: tx("disponibilidad"),
      value:
        availability.length > 0 ? (
          <ul className="space-y-0.5">
            {availability.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        ) : (
          "—"
        ),
    },
    {
      label: tx("empezoADarClases"),
      value: profile.startedTeachingYear ?? "—",
    },
    {
      label: tx("experienciaComoMonitor"),
      value:
        profile.experience.length > 0 ? (
          <ul className="space-y-1">
            {profile.experience.map((entry, i) => (
              <li key={i}>
                <span className="font-semibold">
                  {formatExperienceRange(entry.startYear, entry.endYear)}
                </span>
                {(entry.company || entry.role) && (
                  <span className="text-foreground/60">
                    {" · "}
                    {[entry.company, entry.role].filter(Boolean).join(" — ")}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          "—"
        ),
    },
  ];
  return (
    <div className="space-y-3">
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {rows.map((row) => (
          <div key={row.label} className="min-w-0">
            <dt className="text-[11px] font-black uppercase tracking-wide text-foreground/45">
              {term(row.label)}
            </dt>
            <dd className="mt-0.5 whitespace-pre-line break-words text-sm text-foreground">
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-[11px] text-foreground/45">
        {tx("v1ActualizadaElV2", { v1: profile.filledByCoach
          ? tx("filledByCoach")
          : tx("filledByClub"), v2: dateFormat(intlLocale).format(new Date(profile.updatedAt)) })}
      </p>
    </div>
  );
}
