import { and, desc, eq, ilike, inArray, lt, ne, or, sql } from "drizzle-orm";
import { db, esquema } from "@/db";
import { lerPolitica } from "@/lib/admin/dados-acesso";

export const ORIGENS_LEADS = {
  CONTATO: "Contato",
  DIAGNOSTICO: "Diagnóstico",
  MATERIAL: "Download de material",
  CHECKLIST: "Landing do checklist",
  NEWSLETTER: "Newsletter",
} as const;

export const FILTROS_ORIGEM = Object.keys(ORIGENS_LEADS) as (keyof typeof ORIGENS_LEADS)[];

export function lerFiltrosLeads(entrada: { q?: unknown; origem?: unknown }): {
  q: string;
  origem: keyof typeof ORIGENS_LEADS | "";
} {
  const q = typeof entrada.q === "string" ? entrada.q.trim().slice(0, 120) : "";
  const origem = FILTROS_ORIGEM.find((origem) => origem === entrada.origem) ?? "";
  return { q, origem };
}

export function buscarLeads(filtros: ReturnType<typeof lerFiltrosLeads>, limite: number) {
  const lead = esquema.leads;
  const termo = filtros.q ? `%${filtros.q.replace(/[\\%_]/g, "\\$&")}%` : null;
  return db.select({
    id: lead.id,
    nome: lead.nome,
    email: lead.email,
    telefone: lead.telefone,
    empresa: lead.empresa,
    cargo: lead.cargo,
    origem: lead.origem,
    interesse: lead.interesse,
    mensagem: lead.mensagem,
    pagina: lead.pagina,
    utm: lead.utm,
    unidades: lead.unidades,
    aceiteEm: lead.aceiteEm,
    criadoEm: lead.criadoEm,
  }).from(lead).where(and(
    ne(lead.origem, "SUPORTE"),
    filtros.origem ? eq(lead.origem, filtros.origem) : undefined,
    termo ? or(ilike(lead.nome, termo), ilike(lead.email, termo), ilike(lead.empresa, termo)) : undefined,
  )).orderBy(desc(lead.criadoEm), desc(lead.id)).limit(limite);
}

export async function buscarLead(id: string) {
  const lead = esquema.leads;
  const [registro] = await db.select({
    id: lead.id,
    nome: lead.nome,
    email: lead.email,
    telefone: lead.telefone,
    empresa: lead.empresa,
    cargo: lead.cargo,
    origem: lead.origem,
    interesse: lead.interesse,
    mensagem: lead.mensagem,
    pagina: lead.pagina,
    utm: lead.utm,
    unidades: lead.unidades,
    aceiteEm: lead.aceiteEm,
    criadoEm: lead.criadoEm,
  }).from(lead).where(and(eq(lead.id, id), ne(lead.origem, "SUPORTE")));
  return registro ?? null;
}

export async function expirarLeads() {
  const { retencaoLeadsMeses } = await lerPolitica();
  const leads = esquema.leads;
  return db.transaction(async (tx) => {
    const expirados = await tx.select({ id: leads.id }).from(leads)
      .where(lt(leads.criadoEm, sql`now() - make_interval(months => ${retencaoLeadsMeses})`))
      .orderBy(leads.criadoEm).limit(500).for("update", { skipLocked: true });
    if (!expirados.length) return 0;
    const ids = expirados.map(({ id }) => id);
    await tx.delete(esquema.notificacoes).where(inArray(
      esquema.notificacoes.chave,
      ids.flatMap((id) => [`material:${id}`, `material-equipe:${id}`, `checklist:${id}`]),
    ));
    const removidos = await tx.delete(leads).where(inArray(leads.id, ids)).returning({ id: leads.id });
    return removidos.length;
  });
}
