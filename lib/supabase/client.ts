import { createClient as createSupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente de Supabase para el navegador, SIN sesión: las cookies de sesión
 * son httpOnly y solo las maneja el servidor (lib/supabase/cookie-options.ts).
 * Sirve para subir archivos con un permiso firmado (uploadFile) y para las
 * URL públicas del almacenamiento.
 */
let client: ReturnType<typeof createSupabaseClient> | null = null;

export function createClient() {
  client ??= createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
  return client;
}

/**
 * Sube un archivo a una ruta propia del usuario (el servidor comprueba que lo
 * es) y devuelve su URL pública.
 */
export async function uploadFile(
  bucket: "avatars" | "resources" | "exercise-media",
  path: string,
  file: Blob,
  options: { contentType?: string; upsert?: boolean } = {}
): Promise<string> {
  const res = await fetch("/api/storage/upload-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ bucket, path, upsert: options.upsert ?? false }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    data?: { path: string; token: string };
    error?: string;
  };
  if (!res.ok || !json.data) {
    throw new Error(json.error ?? "No se pudo subir el archivo.");
  }
  const storage = createClient().storage.from(bucket);
  const { error } = await storage.uploadToSignedUrl(
    json.data.path,
    json.data.token,
    file,
    { contentType: options.contentType, upsert: options.upsert }
  );
  if (error) throw new Error(error.message);
  return storage.getPublicUrl(json.data.path).data.publicUrl;
}

/** Llamada a las acciones de cuenta del servidor (app/api/auth/[action]). */
export async function authAction<T = { ok: true }>(
  action: string,
  body?: unknown
): Promise<{ data?: T; error?: string; status: number }> {
  const res = await fetch(`/api/auth/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const json = (await res.json().catch(() => ({}))) as {
    data?: T;
    error?: string;
  };
  return { ...json, status: res.status };
}
