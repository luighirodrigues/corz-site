CREATE TYPE "public"."status_chamado" AS ENUM('novo', 'em_atendimento', 'aguardando_cliente', 'resolvido', 'fechado');--> statement-breakpoint
CREATE TYPE "public"."tipo_evento_chamado" AS ENUM('abertura', 'atualizacao', 'resposta');--> statement-breakpoint
CREATE TABLE "chamado_eventos" (
	"id" text PRIMARY KEY NOT NULL,
	"sequencia" integer GENERATED ALWAYS AS IDENTITY (sequence name "chamado_eventos_sequencia_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"chamado_id" text NOT NULL,
	"tipo" "tipo_evento_chamado" NOT NULL,
	"autor_id" text,
	"autor_nome" varchar(120),
	"mensagem" text,
	"status_anterior" "status_chamado",
	"status_novo" "status_chamado",
	"responsavel_anterior" varchar(120),
	"responsavel_novo" varchar(120),
	"notificacao_chave" varchar(180),
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chamados" (
	"id" text PRIMARY KEY NOT NULL,
	"protocolo" varchar(9) NOT NULL,
	"chave_abertura" varchar(36),
	"nome" varchar(160) NOT NULL,
	"email" varchar(180) NOT NULL,
	"telefone" varchar(40) NOT NULL,
	"empresa" varchar(160) NOT NULL,
	"unidade" varchar(160),
	"criticidade" varchar(20) NOT NULL,
	"categoria" varchar(32) NOT NULL,
	"descricao" text NOT NULL,
	"ip" varchar(64),
	"status" "status_chamado" DEFAULT 'novo' NOT NULL,
	"responsavel_id" text,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chamado_eventos" ADD CONSTRAINT "chamado_eventos_chamado_id_chamados_id_fk" FOREIGN KEY ("chamado_id") REFERENCES "public"."chamados"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chamado_eventos" ADD CONSTRAINT "chamado_eventos_autor_id_usuarios_id_fk" FOREIGN KEY ("autor_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chamado_eventos" ADD CONSTRAINT "chamado_eventos_notificacao_chave_notificacoes_chave_fk" FOREIGN KEY ("notificacao_chave") REFERENCES "public"."notificacoes"("chave") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chamados" ADD CONSTRAINT "chamados_responsavel_id_usuarios_id_fk" FOREIGN KEY ("responsavel_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chamado_eventos_ordem_idx" ON "chamado_eventos" USING btree ("chamado_id","sequencia");--> statement-breakpoint
CREATE UNIQUE INDEX "chamados_protocolo_idx" ON "chamados" USING btree ("protocolo");--> statement-breakpoint
CREATE UNIQUE INDEX "chamados_chave_abertura_idx" ON "chamados" USING btree ("chave_abertura");--> statement-breakpoint
CREATE INDEX "chamados_status_data_idx" ON "chamados" USING btree ("status","criado_em");--> statement-breakpoint
CREATE INDEX "chamados_responsavel_idx" ON "chamados" USING btree ("responsavel_id");