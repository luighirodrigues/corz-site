import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import { db, esquema } from "@/db";
import type { esquemaLeadChecklist } from "./validacao";

export const MATERIAL_CHECKLIST = {
  slug: "checklist-ciberseguranca",
  titulo: "Checklist de cibersegurança",
} as const;

export async function gravarLeadChecklist(
  dados: z.infer<typeof esquemaLeadChecklist>,
  chaveEnvio: string,
  pagina: string,
  ip: string,
) {
  const registro = {
    nome: dados.nome,
    email: dados.email,
    telefone: dados.telefone,
    empresa: dados.empresa,
    cargo: dados.cargo,
    unidades: dados.unidades,
    origem: dados.origem,
    materialSlug: MATERIAL_CHECKLIST.slug,
    interesse: MATERIAL_CHECKLIST.titulo,
    pagina,
    utm: dados.utm && {
      source: dados.utm.source,
      medium: dados.utm.medium,
      campaign: dados.utm.campaign,
      term: dados.utm.term,
      content: dados.utm.content,
    },
  };
  const resumoEnvio = createHash("sha256").update(JSON.stringify(registro)).digest("hex");
  const [novo] = await db.insert(esquema.leads)
    .values({ ...registro, chaveEnvio, resumoEnvio, aceiteEm: new Date(), ip })
    .onConflictDoNothing({ target: esquema.leads.chaveEnvio })
    .returning({ id: esquema.leads.id });
  if (novo) return { ...novo, novo: true };

  const [anterior] = await db.select({
    id: esquema.leads.id,
    resumoEnvio: esquema.leads.resumoEnvio,
  }).from(esquema.leads).where(eq(esquema.leads.chaveEnvio, chaveEnvio));
  return anterior?.resumoEnvio === resumoEnvio ? { id: anterior.id, novo: false } : null;
}
