CREATE TYPE "public"."status_material" AS ENUM('RASCUNHO', 'PUBLICADO', 'ARQUIVADO');--> statement-breakpoint
ALTER TYPE "public"."status_artigo" ADD VALUE 'EM_REVISAO' BEFORE 'AGENDADO';--> statement-breakpoint
CREATE TABLE "materiais" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" varchar(160) NOT NULL,
	"titulo" varchar(120) NOT NULL,
	"descricao" text NOT NULL,
	"tipo" varchar(40) NOT NULL,
	"paginas" integer NOT NULL,
	"status" "status_material" DEFAULT 'RASCUNHO' NOT NULL,
	"arquivo_id" text,
	"capa_id" text,
	"telefone_obrigatorio" boolean DEFAULT false NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "resgates_materiais" (
	"lead_id" text PRIMARY KEY NOT NULL,
	"material_id" text NOT NULL,
	"arquivo_id" text NOT NULL,
	"expira_em" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "artigos" ADD COLUMN "material_id" text;--> statement-breakpoint
ALTER TABLE "materiais" ADD CONSTRAINT "materiais_arquivo_id_midias_id_fk" FOREIGN KEY ("arquivo_id") REFERENCES "public"."midias"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "materiais" ADD CONSTRAINT "materiais_capa_id_midias_id_fk" FOREIGN KEY ("capa_id") REFERENCES "public"."midias"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resgates_materiais" ADD CONSTRAINT "resgates_materiais_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resgates_materiais" ADD CONSTRAINT "resgates_materiais_material_id_materiais_id_fk" FOREIGN KEY ("material_id") REFERENCES "public"."materiais"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resgates_materiais" ADD CONSTRAINT "resgates_materiais_arquivo_id_midias_id_fk" FOREIGN KEY ("arquivo_id") REFERENCES "public"."midias"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "materiais_slug_idx" ON "materiais" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "materiais_status_idx" ON "materiais" USING btree ("status","atualizado_em");--> statement-breakpoint
CREATE INDEX "resgates_materiais_material_idx" ON "resgates_materiais" USING btree ("material_id");--> statement-breakpoint
ALTER TABLE "artigos" ADD CONSTRAINT "artigos_material_id_materiais_id_fk" FOREIGN KEY ("material_id") REFERENCES "public"."materiais"("id") ON DELETE set null ON UPDATE no action;