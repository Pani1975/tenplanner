export const INQUIRY_AUDIENCES = ["monitor", "club", "jugador", "general"] as const;
export type InquiryAudience = (typeof INQUIRY_AUDIENCES)[number];

export const INQUIRY_AUDIENCE_LABELS: Record<InquiryAudience, string> = {
  monitor: "Monitor",
  club: "Club",
  jugador: "Jugador",
  general: "General",
};

/** Texto de la primera casilla del formulario según quién pregunta. */
export const INQUIRY_NAME_LABELS: Record<InquiryAudience, string> = {
  monitor: "Nombre del monitor",
  club: "Nombre del club",
  jugador: "Nombre del jugador",
  general: "Tu nombre",
};
