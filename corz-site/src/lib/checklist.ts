import { createHash } from "node:crypto";
import { and, eq, gt, inArray } from "drizzle-orm";
import type { z } from "zod";
import { db, esquema } from "@/db";
import { bloquearChaves } from "./admin/dados-acesso";
import { enfileirarAviso } from "./notificacoes";
import type { esquemaLeadChecklist } from "./validacao";

export const MATERIAL_CHECKLIST = {
  slug: "checklist-ciberseguranca",
  titulo: "Checklist de cibersegurança",
} as const;

export const checklistAvisoChave = (id: string) => `checklist:${id}`;

export class ErroLimiteChecklist extends Error {}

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
    await bloquearChaves(tx, [`chave-envio:${chaveEnvio}`, `email-material:${dados.email}`]);
    const [anterior] = await tx.select({
      id: esquema.leads.id,
      resumoEnvio: esquema.leads.resumoEnvio,
    }).from(esquema.leads).where(eq(esquema.leads.chaveEnvio, chaveEnvio));

    let lead: { id: string; novo: boolean };
    if (anterior) {
      if (anterior.resumoEnvio !== resumoEnvio) return null;
      lead = { id: anterior.id, novo: false };
    } else {
      const desde = new Date(Date.now() - 24 * 60 * 60_000);
      const [recente] = await tx.select({ id: esquema.leads.id }).from(esquema.leads).where(and(
        eq(esquema.leads.email, dados.email),
        inArray(esquema.leads.origem, ["CHECKLIST", "MATERIAL"]),
        gt(esquema.leads.criadoEm, desde),
      )).limit(1);
      if (recente) {
        throw new ErroLimiteChecklist("Já enviamos um material para este e-mail nas últimas 24 horas. Confira sua caixa de entrada ou spam.");
      }

      const [novo] = await tx.insert(esquema.leads)
        .values({ ...registro, chaveEnvio, resumoEnvio, aceiteEm: new Date(), ip })
        .onConflictDoNothing({ target: esquema.leads.chaveEnvio })
        .returning({ id: esquema.leads.id });
      if (!novo) return null;
      lead = { ...novo, novo: true };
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
