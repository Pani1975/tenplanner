// Avatares de la ficha del monitor. Sin dependencias de servidor: se usa en
// componentes cliente y en la validación del esquema.
//
// Valor guardado en club_coach_profiles.avatar:
// - "gallery:<id>": uno de los dibujos de abajo.
// - URL pública de una foto subida al almacenamiento de Supabase del proyecto.

export type HairStyle =
  | "short"
  | "long"
  | "bun"
  | "curly"
  | "cap"
  | "headband"
  | "bald";

export type GalleryAvatar = {
  id: string;
  bg: string;
  skin: string;
  hair: string;
  shirt: string;
  style: HairStyle;
};

export const GALLERY_AVATARS: GalleryAvatar[] = [
  { id: "a1", bg: "#D6FF38", skin: "#F2C9A0", hair: "#3B2416", shirt: "#050505", style: "short" },
  { id: "a2", bg: "#BFE3FF", skin: "#E8B48A", hair: "#1E1410", shirt: "#2457C5", style: "long" },
  { id: "a3", bg: "#FFD7C2", skin: "#8D5A3B", hair: "#120C08", shirt: "#E4572E", style: "curly" },
  { id: "a4", bg: "#E5DBFF", skin: "#F5D2B5", hair: "#C98A3D", shirt: "#6B3FD1", style: "bun" },
  { id: "a5", bg: "#C9F2D9", skin: "#C68B5E", hair: "#2A1A12", shirt: "#0F7A4A", style: "cap" },
  { id: "a6", bg: "#FFF0B3", skin: "#F0C29B", hair: "#5A3A22", shirt: "#050505", style: "headband" },
  { id: "a7", bg: "#D9D9D2", skin: "#6E432A", hair: "#0D0907", shirt: "#D6FF38", style: "short" },
  { id: "a8", bg: "#FFC8DD", skin: "#F7D7C0", hair: "#E0B15A", shirt: "#B8336A", style: "long" },
  { id: "a9", bg: "#BDEBEB", skin: "#D9A47A", hair: "#3A2A20", shirt: "#127C7C", style: "bald" },
  { id: "a10", bg: "#FFE0A8", skin: "#A86B45", hair: "#1A110C", shirt: "#2457C5", style: "bun" },
  { id: "a11", bg: "#DDEBFF", skin: "#F3CBA6", hair: "#8A4B23", shirt: "#E4572E", style: "curly" },
  { id: "a12", bg: "#E8FFB0", skin: "#7C4C30", hair: "#0D0907", shirt: "#050505", style: "headband" },
];

export const GALLERY_PREFIX = "gallery:";
export const AVATAR_STORAGE_BUCKET = "exercise-media";
export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;

export function galleryAvatar(value: string | null | undefined) {
  if (!value?.startsWith(GALLERY_PREFIX)) return null;
  const id = value.slice(GALLERY_PREFIX.length);
  return GALLERY_AVATARS.find((a) => a.id === id) ?? null;
}

/**
 * ¿Es un valor de avatar válido? Un dibujo de la galería o una foto del
 * almacenamiento público de este proyecto (nunca una URL cualquiera).
 */
export function isAllowedAvatar(value: string) {
  if (value.startsWith(GALLERY_PREFIX)) return galleryAvatar(value) !== null;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return false;
  try {
    const url = new URL(value);
    const origin = new URL(base).origin;
    return (
      url.origin === origin &&
      url.pathname.startsWith("/storage/v1/object/public/")
    );
  } catch {
    return false;
  }
}

/** Iniciales para cuando no hay foto ni dibujo. */
export function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters =
    parts.length >= 2 ? parts[0][0] + parts[1][0] : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}
