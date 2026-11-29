"use client";

import { useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  INQUIRY_AUDIENCE_LABELS,
  type InquiryAudience,
} from "@/lib/support/inquiries";
import { adminActionClass, adminPanelClass } from "../_components/admin-ui";

interface Row {
  id: string;
  audience: string;
  name: string;
  email: string;
  message: string;
  handled: boolean;
  createdAt: string;
}

export function ConsultasClient({ initialRows }: { initialRows: Row[] }) {
  const [rows, setRows] = useState(initialRows);
  const [filter, setFilter] = useState<"pending" | "all">("pending");

  const visible = rows.filter((r) => filter === "all" || !r.handled);
  const pending = rows.filter((r) => !r.handled).length;

  async function toggle(row: Row) {
    const handled = !row.handled;
    const res = await fetch(`/api/admin/consultas/${row.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ handled }),
    });
    if (!res.ok) {
      toast.error("No se pudo actualizar la consulta");
      return;
    }
    setRows((prev) =>
      prev.map((r) => (r.id === row.id ? { ...r, handled } : r))
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ["pending", `Pendientes (${pending})`],
            ["all", `Todas (${rows.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={cn(
              adminActionClass,
              filter === key && "border-brand bg-brand text-brand-foreground"
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <div
          className={cn(
            adminPanelClass,
            "p-8 text-center text-sm text-foreground/60"
          )}
        >
          {filter === "pending"
            ? "No hay consultas pendientes."
            : "Todavía no ha llegado ninguna consulta."}
        </div>
      ) : (
        <ul className="space-y-3">
          {visible.map((r) => (
            <li key={r.id} className={cn(adminPanelClass, "space-y-3 p-5")}>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-brand/15 px-2.5 py-1 font-black text-brand">
                  {INQUIRY_AUDIENCE_LABELS[r.audience as InquiryAudience] ??
                    r.audience}
                </span>
                <span className="font-black text-foreground">{r.name}</span>
                <a
                  href={`mailto:${r.email}`}
                  className="font-semibold text-foreground/70 underline"
                >
                  {r.email}
                </a>
                <span className="text-foreground/45">
                  {new Date(r.createdAt).toLocaleString("es-ES", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </span>
              </div>
              <p className="whitespace-pre-wrap text-sm leading-6 text-foreground/80">
                {r.message}
              </p>
              <button
                type="button"
                onClick={() => toggle(r)}
                className={adminActionClass}
              >
                {r.handled ? "Volver a pendiente" : "Marcar como atendida"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
