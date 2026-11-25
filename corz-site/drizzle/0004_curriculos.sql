CREATE TYPE "public"."estado_candidatura" AS ENUM('pendente', 'confirmada', 'arquivada', 'excluindo');--> statement-breakpoint
CREATE TABLE "candidaturas" (
	"id" text PRIMARY KEY NOT NULL,
	"chave_envio" varchar(36) NOT NULL,
	"resumo_envio" varchar(64) NOT NULL,
	"nome" varchar(160) NOT NULL,
	"email" varchar(180) NOT NULL,
	"telefone" varchar(40),
	"area" varchar(100) NOT NULL,
	"linkedin" text,
	"instagram" text,
	"mensagem" text,
	"estado" "estado_candidatura" DEFAULT 'pendente' NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmado_em" timestamp with time zone,
	"arquivado_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "curriculos_arquivos" (
	"candidatura_id" text PRIMARY KEY NOT NULL,
	"referencia_sftp" text NOT NULL,
	"extensao" varchar(4) NOT NULL,
	"tipo" varchar(100) NOT NULL,
	"tamanho" integer NOT NULL,
	"sha256" varchar(64) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "curriculos_arquivos" ADD CONSTRAINT "curriculos_arquivos_candidatura_id_candidaturas_id_fk" FOREIGN KEY ("candidatura_id") REFERENCES "public"."candidaturas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "candidaturas_chave_idx" ON "candidaturas" USING btree ("chave_envio");--> statement-breakpoint
CREATE INDEX "candidaturas_fila_idx" ON "candidaturas" USING btree ("estado","criado_em");--> statement-breakpoint
CREATE INDEX "candidaturas_area_idx" ON "candidaturas" USING btree ("area");--> statement-breakpoint
CREATE UNIQUE INDEX "curriculos_referencia_idx" ON "curriculos_arquivos" USING btree ("referencia_sftp");