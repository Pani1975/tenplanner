-- Foto o avatar del perfil del jugador: "gallery:<id>" (dibujo de la
-- galería) o URL pública de una foto subida. Idempotente.
ALTER TABLE "player_profiles" ADD COLUMN IF NOT EXISTS "avatar" text;
