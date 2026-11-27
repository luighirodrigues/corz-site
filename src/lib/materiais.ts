import "server-only";
import { createHmac } from "node:crypto";
import { and, asc, desc, eq, gt, inArray } from "drizzle-orm";
import { z } from "zod";
import { db, esquema } from "@/db";
import { TIPOS_MATERIAIS, type Material } from "@/conteudo/materiais";
import { bloquearChaves, ErroAcesso, registrarAuditoria } from "./admin/dados-acesso";
import { digerir, iguaisEmTempoConstante, subchave } from "./cifra";
import { lerMidia } from "./midias";
import { enfileirarAviso } from "./notificacoes";
import type { esquemaLeadMaterial } from "./validacao";

const { artigos, leads, materiais, midias, resgatesMateriais } = esquema;
const ID = z.string().min(1).max(80);
const validadeHoras = 24;

export const esquemaMaterial = z.object({
  id: ID.optional(),
  slug: z.string().trim().max(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use letras minúsculas, números e hífens no endereço."),
  titulo: z.string().trim().min(1).max(120),
  descricao: z.string().trim().min(1).max(3000),
  tipo: z.enum(TIPOS_MATERIAIS),
  paginas: z.coerce.number().int().min(1).max(10000),
  status: z.enum(esquema.statusMaterialEnum.enumValues),
  telefoneObrigatorio: z.boolean(),
  artigos: z.array(ID).max(200),
});

const camposPublicos = {
  id: materiais.id,
  slug: materiais.slug,
  titulo: materiais.titulo,
  descricao: materiais.descricao,
  tipo: materiais.tipo,
  paginas: materiais.paginas,
  capa: midias.url,
  telefoneObrigatorio: materiais.telefoneObrigatorio,
};

type DadosPublicos = Pick<typeof materiais.$inferSelect, Exclude<keyof typeof camposPublicos, "capa">> & { capa: string };

function comoMaterial({ tipo, paginas, ...dados }: DadosPublicos): Material {
  return { ...dados, formato: `${tipo} · PDF · ${paginas} ${paginas === 1 ? "página" : "páginas"}`, status: "PUBLICADO" };
}

function materiaisPublicos() {
  return db.select(camposPublicos).from(materiais)
    .innerJoin(midias, and(eq(midias.id, materiais.capaId), eq(midias.visibilidade, "publica")));
}

export async function listarMateriaisPublicados() {
  const itens = await materiaisPublicos().where(eq(materiais.status, "PUBLICADO")).orderBy(desc(materiais.atualizadoEm));
  return itens.map(comoMaterial);
}

export async function buscarMaterialPublicado(id: string): Promise<Material | null> {
  const [material] = await materiaisPublicos().where(and(eq(materiais.id, id), eq(materiais.status, "PUBLICADO")));
  return material ? comoMaterial(material) : null;
}

export function listarOpcoesMateriais() {
  return db.select({ id: materiais.id, titulo: materiais.titulo, status: materiais.status })
    .from(materiais).orderBy(asc(materiais.titulo));
}

export function listarMateriaisAdmin() {
  return db.select().from(materiais).orderBy(desc(materiais.atualizadoEm));
}

export async function buscarMaterialAdmin(id: string) {
  const [material] = await db.select().from(materiais).where(eq(materiais.id, id));
  return material ?? null;
}

export function listarArtigosParaMateriais() {
  return db.select({ id: artigos.id, titulo: artigos.titulo, materialId: artigos.materialId })
    .from(artigos).orderBy(asc(artigos.titulo));
}

export async function salvarMaterial(
  entrada: z.infer<typeof esquemaMaterial>,
  midia: { arquivoId?: string; capaId?: string },
  autor: { usuarioId: string; ip: string },
) {
  const { id, artigos: vinculados, ...dados } = entrada;
  return db.transaction(async (tx) => {
    const atual = id ? (await tx.select().from(materiais).where(eq(materiais.id, id)).for("update"))[0] : null;
    if (id && !atual) throw new ErroAcesso("Material não encontrado.", 404);

    const arquivoId = midia.arquivoId ?? atual?.arquivoId;
    const capaId = midia.capaId ?? atual?.capaId;
    if (dados.status === "PUBLICADO" && (!arquivoId || !capaId)) {
      throw new ErroAcesso("Inclua o arquivo PDF e a capa para publicar.", 422);
    }
    const valores = { ...dados, arquivoId, capaId, atualizadoEm: new Date() };
    const [salvo] = id
      ? await tx.update(materiais).set(valores).where(eq(materiais.id, id)).returning()
      : await tx.insert(materiais).values(valores).returning();

    const ids = [...new Set(vinculados)];
    const existentes = ids.length
      ? await tx.select({ id: artigos.id, materialId: artigos.materialId }).from(artigos)
        .where(inArray(artigos.id, ids)).orderBy(asc(artigos.id)).for("update")
      : [];
    if (existentes.length !== ids.length) throw new ErroAcesso("Um dos artigos selecionados não existe.", 422);
    if (existentes.some((artigo) => artigo.materialId && artigo.materialId !== salvo.id)) {
      throw new ErroAcesso("Um dos artigos selecionados já está vinculado a outro material.", 409);
    }
    await tx.update(artigos).set({ materialId: null }).where(eq(artigos.materialId, salvo.id));
    if (ids.length) await tx.update(artigos).set({ materialId: salvo.id }).where(inArray(artigos.id, ids));
    await registrarAuditoria({
      ...autor,
      acao: atual?.status !== "PUBLICADO" && salvo.status === "PUBLICADO" ? "material.publicar" : "material.salvar",
      entidade: "material", entidadeId: salvo.id, detalhe: { status: salvo.status },
    }, tx);
    return salvo.id;
  });
}

function assinarResgate(leadId: string) {
  return createHmac("sha256", subchave("material")).update(`corz:material:v1:${leadId}`).digest("base64url");
}

function linkDownload(leadId: string) {
  return `/api/materiais/download/${encodeURIComponent(leadId)}?token=${assinarResgate(leadId)}`;
}

export async function gravarLeadMaterial(
  dados: z.infer<typeof esquemaLeadMaterial>,
  chaveEnvio: string,
  origemSite: string,
  ip: string,
  emailEquipe?: string,
) {
  return db.transaction(async (tx) => {
    const [material] = await tx.select().from(materiais)
      .where(and(eq(materiais.id, dados.materialId), eq(materiais.status, "PUBLICADO"))).for("share");
    if (!material?.arquivoId || !material.capaId) return { estado: "indisponivel" } as const;
    if (material.telefoneObrigatorio && !dados.telefone) return { estado: "telefone" } as const;

    const { nome, email, telefone, empresa, cargo, unidades, origem, pagina, utm, aceite } = dados;
    const dadosLead = { nome, email, telefone, empresa, cargo, unidades, origem, pagina, utm };
    const resumoEnvio = digerir(JSON.stringify({
      ...dadosLead,
      utm: utm && Object.fromEntries(Object.entries(utm).sort(([a], [b]) => a.localeCompare(b))),
      materialId: material.id,
      aceite,
    }));
    const agora = new Date();
    await bloquearChaves(tx, [`chave-envio:${chaveEnvio}`, `email-material:${email}`]);
    const [anterior] = await tx.select({ id: leads.id, resumoEnvio: leads.resumoEnvio, expiraEm: resgatesMateriais.expiraEm })
      .from(leads).leftJoin(resgatesMateriais, eq(resgatesMateriais.leadId, leads.id)).where(eq(leads.chaveEnvio, chaveEnvio));
    if (anterior) {
      if (anterior.resumoEnvio !== resumoEnvio) return { estado: "conflito" } as const;
      if (!anterior.expiraEm || anterior.expiraEm <= agora) return { estado: "expirado" } as const;
      return { estado: "existente", id: anterior.id, download: linkDownload(anterior.id) } as const;
    }

    const desde = new Date(agora.getTime() - 24 * 60 * 60_000);
    const [recente] = await tx.select({ id: leads.id }).from(leads).where(and(
      eq(leads.email, email),
      inArray(leads.origem, ["CHECKLIST", "MATERIAL"]),
      gt(leads.criadoEm, desde),
    )).limit(1);
    if (recente) return { estado: "limite" } as const;

    const [novo] = await tx.insert(leads).values({
      ...dadosLead,
      materialSlug: material.slug,
      interesse: material.titulo,
      chaveEnvio, resumoEnvio, aceiteEm: agora, ip,
    }).onConflictDoNothing({ target: leads.chaveEnvio }).returning({ id: leads.id });
    if (!novo) return { estado: "conflito" } as const;

    const download = linkDownload(novo.id);
    await tx.insert(resgatesMateriais).values({
      leadId: novo.id, materialId: material.id, arquivoId: material.arquivoId,
      expiraEm: new Date(agora.getTime() + validadeHoras * 60 * 60 * 1000),
    });
    await enfileirarAviso(tx, `material:${novo.id}`, {
      para: email,
      assunto: `[CORZ] ${material.titulo}`,
      titulo: material.titulo,
      resumo: `${nome}, seu material está pronto. O link vale por ${validadeHoras} horas a partir da solicitação.`,
      campos: [{ rotulo: "Download", valor: "Baixar o PDF", href: new URL(download, origemSite).href }],
    });
    await enfileirarAviso(tx, `material-equipe:${novo.id}`, {
      para: emailEquipe,
      assunto: `[Site] Download de material — ${nome}`,
      titulo: material.titulo,
      resumo: "Novo lead do formulário de desbloqueio.",
      responderPara: email,
      campos: [
        { rotulo: "Nome", valor: nome },
        { rotulo: "E-mail", valor: email },
        { rotulo: "Empresa", valor: empresa },
        { rotulo: "Cargo", valor: cargo },
        { rotulo: "Unidades", valor: unidades },
        { rotulo: "Telefone", valor: telefone },
      ],
    });
    return { estado: "novo", id: novo.id, download } as const;
  });
}

export async function resgatarMaterial(leadId: string, token: string) {
  if (!ID.safeParse(leadId).success || !/^[A-Za-z0-9_-]{43}$/.test(token)
      || !iguaisEmTempoConstante(token, assinarResgate(leadId))) return null;

  const [resgate] = await db.select({ arquivo: midias }).from(resgatesMateriais)
    .innerJoin(materiais, eq(materiais.id, resgatesMateriais.materialId))
    .innerJoin(midias, eq(midias.id, resgatesMateriais.arquivoId))
    .where(and(
      eq(resgatesMateriais.leadId, leadId),
      gt(resgatesMateriais.expiraEm, new Date()),
      eq(materiais.status, "PUBLICADO"),
      eq(midias.visibilidade, "privada"),
      eq(midias.mime, "application/pdf"),
    ));
  if (!resgate) return null;
  return { nome: resgate.arquivo.nome, bytes: await lerMidia(resgate.arquivo) };
}
