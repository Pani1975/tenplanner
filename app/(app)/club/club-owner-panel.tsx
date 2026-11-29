"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Loader2, Mail, UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { SPORT_LABELS, SPORT_OPTIONS, type Sport } from "@/lib/sport-constants";
import { useTranslations } from "next-intl";
import { useTerm } from "@/lib/i18n-terms";

interface Member {
  id: string;
  role: string;
  status: string;
  sport: Sport;
  createdAt: string | Date;
  name: string;
  email: string;
  image: string | null;
}

interface Invite {
  id: string;
  email: string;
  inviteeName: string | null;
  sport: Sport;
  token: string;
  status: string;
  createdAt: string | Date;
  expiresAt: string | Date;
}

interface Club {
  id: string;
  name: string;
  plannedCoachSeats: number | null;
}

export function ClubOwnerPanel({
  club,
  initialMembers,
  initialInvites,
  defaultSport = "tenis",
}: {
  club: Club;
  initialMembers: Member[];
  initialInvites: Invite[];
  defaultSport?: Sport;
}) {
  const term = useTerm();
  const tx = useTranslations("ui.s_club_clubownerpanel");
  const router = useRouter();
  const members = initialMembers;
  const [open, setOpen] = useState(false);
  const [invites, setInvites] = useState(initialInvites);
  const [inviteeName, setInviteeName] = useState("");
  const [email, setEmail] = useState("");
  const [sport, setSport] = useState<Sport>(defaultSport);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const seatCount = club.plannedCoachSeats;

  async function onInvite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/clubs/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          name: inviteeName.trim() || undefined,
          sport,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          typeof body?.error === "string"
            ? body.error
            : tx("noSePudoCrear")
        );
        return;
      }
      setInvites((prev) => [
        body.data,
        ...prev.filter((i) => i.id !== body.data.id),
      ]);
      const sent = body.emailSent
        ? tx("invitacionEnviadaAV1", { v1: body.data.email })
        : tx("noHemosPodidoEnviar");
      setNotice(
        body.profileCreated
          ? `${sent} Se ha creado su ficha (pendiente de rellenar) en Fichas de monitores.`
          : sent
      );
      setEmail("");
      setInviteeName("");
      setOpen(false);
      // Recarga la página para que aparezca la ficha recién creada.
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function revoke(id: string) {
    await fetch(`/api/clubs/invites/${id}`, { method: "DELETE" });
    setInvites((prev) => prev.filter((i) => i.id !== id));
    router.refresh();
  }

  async function copyLink(invite: Invite) {
    const url = `${window.location.origin}/invite/${invite.token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(invite.id);
      setTimeout(() => setCopiedId((c) => (c === invite.id ? null : c)), 2000);
    } catch {
      // clipboard unavailable — ignore, the link is still visible on screen
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="inline-flex min-h-12 items-center gap-2 rounded-full bg-[#D6FF38] px-6 text-base font-black text-[#050505] shadow-sm transition hover:brightness-95"
        >
          <UserPlus className="size-5" />
          Dar de alta monitor
        </button>
        {typeof seatCount === "number" && (
          <p className="text-xs font-semibold text-foreground/55">
            {tx("monitoresPrevistosV1Vinculados", { v1: seatCount, v2: members.length })}
          </p>
        )}
      </div>
      {notice && <p className="text-sm font-semibold text-foreground/70">{notice}</p>}

      {open && (
        <div className="rounded-[28px] border border-brand/40 bg-brand/5 p-5">
          <h2 className="flex items-center gap-2 text-sm font-black uppercase tracking-wide text-foreground/70">
            <Mail className="size-4" />
            {tx("invitarMonitor")}
          </h2>
          <p className="mt-1 text-xs leading-5 text-foreground/60">
            Le llega la invitación por correo y, si ya tiene cuenta en Ten
            Planner con ese correo, también como aviso dentro de su cuenta.
          </p>
          <form onSubmit={onInvite} className="mt-3 space-y-2">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="flex-1 space-y-1">
                <Label htmlFor="invite-name" className="sr-only">
                  {tx("nombreDelMonitor")}
                </Label>
                <Input
                  id="invite-name"
                  placeholder={tx("nombre")}
                  value={inviteeName}
                  onChange={(e) => setInviteeName(e.target.value)}
                  autoComplete="off"
                  required
                />
              </div>
              <div className="flex-1 space-y-1">
                <Label htmlFor="invite-email" className="sr-only">
                  {tx("emailDelMonitor")}
                </Label>
                <Input
                  id="invite-email"
                  type="email"
                  placeholder={tx("monitorEmailCom")}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <Button
                type="submit"
                disabled={submitting}
                className="h-11 shrink-0 rounded-full font-black"
              >
                {submitting && <Loader2 className="mr-2 size-4 animate-spin" />}
                {tx("invitar")}
              </Button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SPORT_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setSport(option.id)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-bold transition-colors",
                    sport === option.id
                      ? "border-brand bg-brand/10 text-foreground"
                      : "border-border text-muted-foreground hover:bg-muted"
                  )}
                >
                  {term(option.label)}
                </button>
              ))}
            </div>
          </form>
          {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
          <p className="mt-2 text-xs text-foreground/50">
            {tx("enviamosLaInvitacionPor")}
          </p>
        </div>
      )}

      {invites.length > 0 && (
        <div className="rounded-[28px] border border-[#050505]/10 bg-white p-5 dark:border-white/10 dark:bg-[#10100e]">
          <h2 className="text-sm font-black uppercase tracking-wide text-foreground/70">
            {tx("invitacionesPendientes")} ({invites.length})
          </h2>
          <ul className="mt-3 space-y-2">
            {invites.map((invite) => (
              <li
                key={invite.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-[#050505]/10 px-4 py-3 dark:border-white/10"
              >
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">
                  {invite.inviteeName
                    ? `${invite.inviteeName} · ${invite.email}`
                    : invite.email}
                  <span className="ml-2 rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-foreground/70">
                    {term(SPORT_LABELS[invite.sport])}
                  </span>
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => copyLink(invite)}
                    className="flex size-8 items-center justify-center rounded-full text-foreground/60 transition-colors hover:bg-[#F4F4F1] hover:text-foreground"
                    aria-label={tx("copiarEnlaceDeInvitacion")}
                  >
                    {copiedId === invite.id ? (
                      <Check className="size-4 text-brand" />
                    ) : (
                      <Copy className="size-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => revoke(invite.id)}
                    className="flex size-8 items-center justify-center rounded-full text-foreground/60 transition-colors hover:bg-destructive/10 hover:text-destructive"
                    aria-label={tx("anularInvitacion")}
                  >
                    <X className="size-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
