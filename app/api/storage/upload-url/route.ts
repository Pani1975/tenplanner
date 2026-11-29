import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

/**
 * Permiso firmado para subir un archivo. La sesión vive en cookies httpOnly,
 * así que el navegador no puede subir con ella: pide aquí un permiso para una
 * ruta concreta y sube el archivo con ese permiso (uploadToSignedUrl).
 * Cada usuario solo puede escribir en lo suyo:
 *   avatars:   <id>.<ext>
 *   resources, exercise-media:  <id>/...
 */
const schema = z.object({
  bucket: z.enum(["avatars", "resources", "exercise-media"]),
  path: z
    .string()
    .min(3)
    .max(300)
    .regex(/^[A-Za-z0-9._\-/]+$/)
    .refine((p) => !p.includes("..") && !p.startsWith("/") && !p.includes("//")),
  upsert: z.boolean().optional(),
});

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success)
    return NextResponse.json({ error: "Ruta no válida" }, { status: 422 });
  const { bucket, path, upsert } = parsed.data;

  const own =
    bucket === "avatars"
      ? new RegExp(`^${user.id}\\.[A-Za-z0-9]{1,8}$`).test(path)
      : path.startsWith(`${user.id}/`);
  if (!own)
    return NextResponse.json({ error: "Ruta no válida" }, { status: 403 });

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUploadUrl(path, { upsert: !!upsert });
  if (error || !data) {
    console.error("[storage] signed upload url failed", error);
    return NextResponse.json(
      { error: "No se pudo preparar la subida." },
      { status: 502 }
    );
  }
  return NextResponse.json({ data: { path: data.path, token: data.token } });
}
