CREATE TYPE "public"."cargo_painel" AS ENUM('suporte', 'comercial', 'conteudo', 'agencia', 'gerente', 'admin');--> statement-breakpoint
CREATE TYPE "public"."tipo_token_acesso" AS ENUM('convite', 'recuperacao');--> statement-breakpoint
CREATE TABLE "politica_admin" (
	"id" text PRIMARY KEY NOT NULL,
	"ocio_minutos" integer DEFAULT 480 NOT NULL,
	"tentativas_por_email" integer DEFAULT 5 NOT NULL,
	"retencao_curriculos_meses" integer DEFAULT 12 NOT NULL,
	"retencao_leads_meses" integer DEFAULT 24 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tokens_acesso" (
	"id" text PRIMARY KEY NOT NULL,
	"usuario_id" text NOT NULL,
	"tipo" "tipo_token_acesso" NOT NULL,
	"token_hash" text NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "categorias" ALTER COLUMN "cor" SET DEFAULT '#6993E3';--> statement-breakpoint
ALTER TABLE "sessoes" ADD COLUMN "csrf_hash" text;--> statement-breakpoint
ALTER TABLE "sessoes" ADD COLUMN "confirmada_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sessoes" ADD COLUMN "segredo_pendente" text;--> statement-breakpoint
ALTER TABLE "tentativas_login" ADD COLUMN "tipo" varchar(24) DEFAULT 'login' NOT NULL;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "cargo_painel" "cargo_painel" DEFAULT 'suporte' NOT NULL;--> statement-breakpoint
UPDATE "usuarios" SET "cargo_painel" = CASE
  WHEN "papel" = 'ADMIN' THEN 'admin'::"cargo_painel"
  ELSE 'conteudo'::"cargo_painel"
END;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "convite_aceito_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "convidado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "usuarios" ADD COLUMN "totp_ultimo_passo" integer;--> statement-breakpoint
ALTER TABLE "tokens_acesso" ADD CONSTRAINT "tokens_acesso_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "tokens_acesso_token_idx" ON "tokens_acesso" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "tokens_acesso_usuario_tipo_idx" ON "tokens_acesso" USING btree ("usuario_id","tipo");
