import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import type { z } from "zod";
import { db, esquema } from "@/db";
import { enfileirarAviso } from "./notificacoes";
import type { esquemaLeadChecklist } from "./validacao";

export const MATERIAL_CHECKLIST = {
  slug: "checklist-ciberseguranca",
  titulo: "Checklist de cibersegurança",
} as const;

export const checklistAvisoChave = (id: string) => `checklist:${id}`;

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

  return db.transaction(async (tx) => {
    const [novo] = await tx.insert(esquema.leads)
      .values({ ...registro, chaveEnvio, resumoEnvio, aceiteEm: new Date(), ip })
      .onConflictDoNothing({ target: esquema.leads.chaveEnvio })
      .returning({ id: esquema.leads.id });

    let lead: { id: string; novo: boolean };
    if (novo) {
      lead = { ...novo, novo: true };
    } else {
      const [anterior] = await tx.select({
        id: esquema.leads.id,
        resumoEnvio: esquema.leads.resumoEnvio,
      }).from(esquema.leads).where(eq(esquema.leads.chaveEnvio, chaveEnvio));
      if (anterior?.resumoEnvio !== resumoEnvio) return null;
      lead = { id: anterior.id, novo: false };
    }

    /* A chave amarra o envio ao lead, não à requisição: o reenvio do
       formulário e a passagem do agendador encontram a mesma linha. O
       `onConflictDoNothing` preserva a mensagem original. */
    await enfileirarAviso(tx, checklistAvisoChave(lead.id), {
      para: dados.email,
      assunto: "Seu checklist de cibersegurança CORZ",
      titulo: "Seu checklist de cibersegurança CORZ",
      resumo:
        `Olá, ${dados.nome}! O checklist de cibersegurança CORZ para sua empresa está em anexo. ` +
        "Use-o para avaliar as sete áreas que ajudam a proteger a sua operação. Equipe CORZ",
      campos: [],
      anexoEstatico: "checklist-ciberseguranca",
    });

    return lead;
  });
}
