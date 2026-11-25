CREATE TYPE "public"."estado_notificacao" AS ENUM('pendente', 'processando', 'enviado', 'falhou');--> statement-breakpoint
CREATE TABLE "notificacoes" (
	"chave" text PRIMARY KEY NOT NULL,
	"aviso" jsonb NOT NULL,
	"estado" "estado_notificacao" DEFAULT 'pendente' NOT NULL,
	"tentativas" integer DEFAULT 0 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"reserva" text,
	"reserva_expira_em" timestamp with time zone,
	"ultima_tentativa_em" timestamp with time zone,
	"enviado_em" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "notificacoes_pendentes_idx" ON "notificacoes" USING btree ("estado","criado_em");