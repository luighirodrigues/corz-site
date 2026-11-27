CREATE TABLE "salesforce_tentativas" (
	"id" text PRIMARY KEY NOT NULL,
	"lead_id" text NOT NULL,
	"usuario_id" text,
	"sucesso" boolean NOT NULL,
	"id_remoto" varchar(18),
	"erro" varchar(180),
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "salesforce_tentativas" ADD CONSTRAINT "salesforce_tentativas_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salesforce_tentativas" ADD CONSTRAINT "salesforce_tentativas_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "salesforce_tentativas_lead_idx" ON "salesforce_tentativas" USING btree ("lead_id","criado_em");