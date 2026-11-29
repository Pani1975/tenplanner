"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  INQUIRY_NAME_LABELS,
  type InquiryAudience,
} from "@/lib/support/inquiries";

/** Formulario de dudas al final de cada apartado del Centro de ayuda. */
export function InquiryForm({ audience }: { audience: InquiryAudience }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<
    "idle" | "sending" | "sent" | "error" | "limit"
  >("idle");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("sending");
    try {
      const res = await fetch("/api/public/consultas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audience, name, email, message, website }),
      });
      if (res.ok) {
        setStatus("sent");
        setName("");
        setEmail("");
        setMessage("");
      } else {
        setStatus(res.status === 429 ? "limit" : "error");
      }
    } catch {
      setStatus("error");
    }
  }

  const idBase = `consulta-${audience}`;
  const labelClass = "text-xs font-black text-foreground";

  return (
    <section
      id={`dudas-${audience}`}
      className="mt-6 rounded-2xl border border-[#050505]/10 bg-white p-5 dark:border-white/10 dark:bg-[#10100e]"
    >
      <h3 className="text-base font-black text-foreground">
        ¿Tienes una duda?
      </h3>
      <p className="mt-1 text-sm leading-6 text-foreground/66">
        Escríbenos y te respondemos por correo. Solo guardamos tu nombre, tu
        email de contacto y tu duda.
      </p>

      {status === "sent" ? (
        <p
          role="status"
          className="mt-4 rounded-xl bg-brand/15 px-4 py-3 text-sm font-bold text-foreground"
        >
          ¡Gracias! Hemos recibido tu consulta y te responderemos pronto.
        </p>
      ) : (
        <form onSubmit={submit} className="mt-4 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor={`${idBase}-name`} className={labelClass}>
                {INQUIRY_NAME_LABELS[audience]}
              </label>
              <Input
                id={`${idBase}-name`}
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                minLength={2}
                maxLength={120}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor={`${idBase}-email`} className={labelClass}>
                Email de contacto
              </label>
              <Input
                id={`${idBase}-email`}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                maxLength={255}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <label htmlFor={`${idBase}-msg`} className={labelClass}>
              Tu duda
            </label>
            <Textarea
              id={`${idBase}-msg`}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              required
              minLength={5}
              maxLength={4000}
              rows={4}
            />
          </div>
          {/* Campo trampa para robots: oculto a personas. */}
          <div className="hidden" aria-hidden="true">
            <input
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(e) => setWebsite(e.target.value)}
              name="website"
            />
          </div>
          {status === "error" && (
            <p role="alert" className="text-sm font-bold text-red-600">
              No se pudo enviar. Revisa los datos e inténtalo de nuevo.
            </p>
          )}
          {status === "limit" && (
            <p role="alert" className="text-sm font-bold text-red-600">
              Has enviado varias consultas seguidas. Inténtalo más tarde.
            </p>
          )}
          <button
            type="submit"
            disabled={status === "sending"}
            className="inline-flex h-11 items-center gap-2 rounded-full bg-brand px-5 text-sm font-black text-brand-foreground disabled:opacity-60"
          >
            <Send className="size-4" />
            {status === "sending" ? "Enviando…" : "Enviar duda"}
          </button>
        </form>
      )}
    </section>
  );
}
