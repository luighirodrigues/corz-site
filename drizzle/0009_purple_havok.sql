CREATE TYPE "public"."estado_omnisystem" AS ENUM('pendente', 'enviando', 'enviado', 'falhou', 'incerto');--> statement-breakpoint
ALTER TABLE "chamados" ADD COLUMN "omnisystem_cliente_id" integer;--> statement-breakpoint
ALTER TABLE "chamados" ADD COLUMN "omnisystem_id" integer;--> statement-breakpoint
ALTER TABLE "chamados" ADD COLUMN "omnisystem_estado" "estado_omnisystem";--> statement-breakpoint
ALTER TABLE "chamados" ADD COLUMN "omnisystem_documento" varchar(64);--> statement-breakpoint
ALTER TABLE "chamados" ADD COLUMN "omnisystem_inicio" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "chamados" ADD COLUMN "omnisystem_erro_http" integer;--> statement-breakpoint
CREATE INDEX "chamados_omnisystem_fila_idx" ON "chamados" USING btree ("omnisystem_estado","criado_em");