CREATE TYPE "public"."visibilidade_midia" AS ENUM('privada', 'publica');--> statement-breakpoint
ALTER TABLE "midias" ADD COLUMN "visibilidade" "visibilidade_midia" DEFAULT 'privada' NOT NULL;