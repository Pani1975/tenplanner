-- Consultas del formulario de dudas del Centro de ayuda. Solo las ve el
-- administrador. Acceso solo desde el servidor (RLS activada, sin políticas).
-- Idempotente.
CREATE TABLE IF NOT EXISTS "support_inquiries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "audience" varchar(20) NOT NULL,
  "name" varchar(120) NOT NULL,
  "email" varchar(255) NOT NULL,
  "message" text NOT NULL,
  "user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "handled_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "support_inquiries_created_idx" ON "support_inquiries" ("created_at");
--> statement-breakpoint
ALTER TABLE "support_inquiries" ENABLE ROW LEVEL SECURITY;
