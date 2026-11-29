import { desc } from "drizzle-orm";
import { db } from "@/db";
import { supportInquiries } from "@/db/schema";
import { AdminPageHeader, adminPageShell } from "../_components/admin-ui";
import { ConsultasClient } from "./consultas-client";

export default async function ConsultasPage() {
  const rows = await db
    .select()
    .from(supportInquiries)
    .orderBy(desc(supportInquiries.createdAt))
    .limit(500);

  return (
    <div className={adminPageShell}>
      <AdminPageHeader
        title="Consultas"
        description="Dudas enviadas desde el formulario del Centro de ayuda por monitores, clubes y jugadores."
      />
      <ConsultasClient
        initialRows={rows.map((r) => ({
          id: r.id,
          audience: r.audience,
          name: r.name,
          email: r.email,
          message: r.message,
          handled: r.handledAt !== null,
          createdAt: r.createdAt.toISOString(),
        }))}
      />
    </div>
  );
}
