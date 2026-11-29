-- El email de la ficha del monitor pasa a ser opcional (el teléfono ya lo
-- era en la tabla). La unicidad club+email sigue valiendo para los que lo
-- tienen: varios NULL no chocan. Idempotente.
ALTER TABLE "club_coach_profiles" ALTER COLUMN "email" DROP NOT NULL;
