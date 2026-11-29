"use client";

import { useRef, useState } from "react";
import { Camera, Loader2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  AVATAR_MAX_BYTES,
  AVATAR_STORAGE_BUCKET,
  GALLERY_AVATARS,
  GALLERY_PREFIX,
} from "@/lib/coach-avatars";
import { CoachAvatar, GalleryAvatarArt } from "@/components/app/coach-avatar";
import { cn } from "@/lib/utils";

/**
 * Elegir la imagen de la ficha: un dibujo de la galería o una foto real.
 * La foto se sube con la sesión de quien rellena la ficha (el club o el
 * monitor) a su carpeta del almacenamiento; sin sesión (enlace público) solo
 * hay galería.
 */
export function CoachAvatarPicker({
  value,
  onChange,
  name,
  allowUpload,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
  name: string;
  allowUpload: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setError(null);
    if (!file.type.startsWith("image/")) {
      setError("Solo se admiten imágenes.");
      return;
    }
    if (file.size > AVATAR_MAX_BYTES) {
      setError("Máximo 5 MB.");
      return;
    }
    setUploading(true);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Inicia sesión para subir una foto.");
      const ext = (file.name.split(".").pop() ?? "jpg").toLowerCase();
      const path = `${user.id}/coach-avatars/${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await supabase.storage
        .from(AVATAR_STORAGE_BUCKET)
        .upload(path, file, { contentType: file.type });
      if (uploadError) throw uploadError;
      const {
        data: { publicUrl },
      } = supabase.storage.from(AVATAR_STORAGE_BUCKET).getPublicUrl(path);
      onChange(publicUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo subir la foto.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4">
        <CoachAvatar
          avatar={value}
          name={name || "?"}
          className="size-20 ring-2 ring-brand/40"
        />
        <div className="flex flex-wrap gap-2">
          {allowUpload && (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={uploading}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-4 text-sm font-bold text-foreground hover:bg-muted disabled:opacity-60"
            >
              {uploading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Camera className="size-4" />
              )}
              Subir foto
            </button>
          )}
          {value && (
            <button
              type="button"
              onClick={() => onChange(null)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-sm font-bold text-foreground/60 hover:bg-muted"
            >
              <X className="size-4" />
              Quitar
            </button>
          )}
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void upload(file);
            }}
          />
        </div>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div>
        <p className="mb-2 text-xs font-semibold text-foreground/55">
          O elige un dibujo:
        </p>
        <div className="grid grid-cols-6 gap-2 sm:grid-cols-12">
          {GALLERY_AVATARS.map((a) => {
            const key = `${GALLERY_PREFIX}${a.id}`;
            const on = value === key;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => onChange(key)}
                aria-label={`Dibujo ${a.id.slice(1)}`}
                aria-pressed={on}
                className={cn(
                  "aspect-square overflow-hidden rounded-full ring-offset-2 ring-offset-background transition",
                  on ? "ring-2 ring-brand" : "opacity-80 hover:opacity-100"
                )}
              >
                <GalleryAvatarArt avatar={a} />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
