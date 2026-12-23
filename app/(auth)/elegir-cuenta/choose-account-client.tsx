"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Building2, ChevronLeft, Loader2, User, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authAction } from "@/lib/supabase/client";

type Step = "club" | "jugador" | null;

export function ChooseAccountClient({ initialType }: { initialType: Step }) {
  const t = useTranslations("auth.register");
  const tc = useTranslations("auth.chooseAccount");
  const [step, setStep] = useState<Step>(initialType);
  const [clubName, setClubName] = useState("");
  const [minor, setMinor] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(body: Record<string, unknown>) {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/account/type", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({}))) as {
        data?: { next: string };
        error?: string;
      };
      if (res.ok && json.data) {
        // Carga completa: la sesión lleva los datos nuevos de la cuenta.
        window.location.assign(json.data.next);
        return;
      }
      if (json.error === "already_chosen") {
        window.location.assign("/dashboard");
        return;
      }
      setError(json.error === "is_coach" ? tc("errIsCoach") : tc("errSave"));
    } catch {
      setError(tc("errSave"));
    }
    setSaving(false);
  }

  function submitClub(event: FormEvent) {
    event.preventDefault();
    const name = clubName.trim();
    if (name.length < 2) {
      setError(t("errClubName"));
      return;
    }
    void save({ type: "club", clubName: name });
  }

  async function signOut() {
    await authAction("sign-out", {});
    window.location.assign("/");
  }

  const options = [
    {
      key: "club",
      icon: Building2,
      title: t("asClub"),
      text: t("asClubText"),
      onClick: () => setStep("club"),
    },
    {
      key: "monitor",
      icon: User,
      title: t("asCoach"),
      text: t("asCoachText"),
      onClick: () => void save({ type: "monitor" }),
    },
    {
      key: "jugador",
      icon: UserRound,
      title: t("asPlayer"),
      text: t("asPlayerText"),
      onClick: () => setStep("jugador"),
    },
  ];

  return (
    <div className="w-full rounded-[32px] border border-[#050505]/10 bg-white p-5 shadow-[0_28px_90px_-50px_rgba(5,5,5,0.65)] dark:border-white/10 dark:bg-[#10100e] sm:p-7">
      {step && (
        <button
          type="button"
          onClick={() => {
            setStep(null);
            setMinor(false);
            setError(null);
          }}
          className="mb-4 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wide text-foreground/60 transition-colors hover:text-foreground"
        >
          <ChevronLeft className="size-3.5" />
          {t("changeType")}
        </button>
      )}

      <div>
        <p className="tp-kicker">{tc("kicker")}</p>
      </div>
      <h1 className="mt-3 text-3xl font-black leading-tight text-foreground">
        {step === "club"
          ? tc("clubTitle")
          : step === "jugador"
            ? t("ageQuestion")
            : t("choiceTitle")}
      </h1>
      {step !== "jugador" && (
        <p className="mt-2 text-sm leading-6 text-foreground/62">
          {step === "club" ? tc("clubText") : t("choiceSubtitle")}
        </p>
      )}

      {!step && (
        <div className="mt-6 grid gap-3">
          {options.map(({ key, icon: Icon, title, text, onClick }) => (
            <button
              key={key}
              type="button"
              disabled={saving}
              onClick={onClick}
              className="flex items-start gap-4 rounded-[22px] border border-[#050505]/10 bg-[#F4F4F1] p-5 text-left transition-colors hover:border-brand disabled:opacity-60 dark:border-white/10 dark:bg-white/[0.04]"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand/15 text-brand">
                <Icon className="size-5" />
              </span>
              <span>
                <span className="block text-base font-black text-foreground">
                  {title}
                </span>
                <span className="mt-1 block text-sm leading-5 text-foreground/62">
                  {text}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}

      {step === "club" && (
        <form onSubmit={submitClub} className="mt-6 space-y-4">
          <div className="space-y-2">
            <Label htmlFor="clubName">{t("clubName")}</Label>
            <Input
              id="clubName"
              value={clubName}
              maxLength={160}
              autoFocus
              autoComplete="organization"
              onChange={(e) => {
                setClubName(e.target.value);
                setError(null);
              }}
              aria-invalid={!!error}
            />
          </div>
          <Button
            type="submit"
            disabled={saving}
            className="h-11 w-full rounded-full"
          >
            {saving && <Loader2 className="mr-2 size-4 animate-spin" />}
            {tc("createClub")}
          </Button>
        </form>
      )}

      {step === "jugador" && (
        <div className="mt-6 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              disabled={saving}
              className="h-11 rounded-full"
              onClick={() => void save({ type: "jugador", adult: true })}
            >
              {t("ageYes")}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              className="h-11 rounded-full"
              onClick={() => setMinor(true)}
            >
              {t("ageNo")}
            </Button>
          </div>
          {minor && (
            <p className="text-sm leading-6 text-foreground/70">
              {t("minorInfo")}
            </p>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      )}

      <p className="mt-5 text-center text-sm text-muted-foreground">
        {tc("notYou")}{" "}
        <button
          type="button"
          onClick={() => void signOut()}
          className="font-semibold text-brand"
        >
          {tc("signOut")}
        </button>
      </p>
    </div>
  );
}
