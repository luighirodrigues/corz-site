ALTER TYPE "public"."origem_lead" ADD VALUE 'CHECKLIST' BEFORE 'NEWSLETTER';--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "material_slug" varchar(160);--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "unidades" varchar(30);--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "aceite_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "chave_envio" varchar(36);--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "resumo_envio" varchar(64);--> statement-breakpoint
CREATE UNIQUE INDEX "leads_chave_envio_idx" ON "leads" USING btree ("chave_envio");