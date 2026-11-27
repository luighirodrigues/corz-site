ALTER TYPE "public"."estado_omnisystem" ADD VALUE 'triagem' BEFORE 'pendente';--> statement-breakpoint
ALTER TYPE "public"."estado_omnisystem" ADD VALUE 'descartado';--> statement-breakpoint
ALTER TABLE "chamados" ADD COLUMN "omnisystem_email_verificado" boolean;--> statement-breakpoint
CREATE INDEX "chamados_ip_data_idx" ON "chamados" USING btree ("ip","criado_em");--> statement-breakpoint
CREATE INDEX "chamados_email_data_idx" ON "chamados" USING btree ("email","criado_em");--> statement-breakpoint
CREATE INDEX "leads_email_origem_data_idx" ON "leads" USING btree ("email","origem","criado_em");