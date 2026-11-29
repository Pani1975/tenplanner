-- Foto o avatar de la ficha del monitor (Gestión → Monitores y Perfil).
-- "gallery:<id>" para un dibujo de la galería o la URL pública de una foto
-- subida. Idempotente.
ALTER TABLE "club_coach_profiles" ADD COLUMN IF NOT EXISTS "avatar" text;
