import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { sendEmail } from "@/lib/email";
import { renderActionEmailHtml } from "@/lib/email-layout";
import {
  INQUIRY_AUDIENCE_LABELS,
  type InquiryAudience,
} from "@/lib/support/inquiries";

/**
 * Avisa por correo a los administradores de una consulta nueva del Centro de
 * ayuda. «Responder» en el correo contesta directamente a quien preguntó.
 * Si falla, no pasa nada: la consulta ya está guardada en /admin/consultas.
 */
export async function notifyAdminsOfInquiry(
  inquiry: {
    audience: InquiryAudience;
    name: string;
    email: string;
    message: string;
  },
  siteUrl: string
) {
  try {
    const admins = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.isAdmin, true));
    if (admins.length === 0) return;

    const who = INQUIRY_AUDIENCE_LABELS[inquiry.audience];
    const url = `${siteUrl}/admin/consultas`;
    const subject = `Nueva consulta (${who}): ${inquiry.name}`.slice(0, 150);
    const paragraphs = [
      `${who}: ${inquiry.name} (${inquiry.email})`,
      inquiry.message,
    ];
    const html = renderActionEmailHtml({
      greeting: "Nueva consulta en el Centro de ayuda",
      paragraphs,
      buttonLabel: "Ver consultas",
      buttonUrl: url,
      footnote:
        "Si respondes a este correo, la respuesta le llega directamente a quien preguntó.",
    });
    const text = `${paragraphs.join("\n\n")}\n\nVer consultas: ${url}`;

    for (const admin of admins) {
      await sendEmail({
        to: admin.email,
        subject,
        html,
        text,
        replyTo: inquiry.email,
      });
    }
  } catch (e) {
    console.error("[consultas] aviso por correo", e);
  }
}
