import { createHash, createHmac } from "node:crypto";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { db, esquema } from "@/db";
import { lerPolitica, registrarAuditoria, type Transacao } from "@/lib/admin/dados-acesso";
import { iguaisEmTempoConstante } from "@/lib/cifra";
import { origensPublicas } from "@/lib/dominios";
import { enfileirarAviso } from "@/lib/notificacoes";
import { arquivoSftp } from "@/lib/sftp";
import type { esquemaCandidatura } from "@/lib/validacao";

export const LIMITE_CURRICULO = 5 * 1024 * 1024;
export const TIPOS_CURRICULO = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;

type Extensao = keyof typeof TIPOS_CURRICULO;
type Armazenamento = typeof arquivoSftp;
type Candidatura = typeof esquema.candidaturas.$inferSelect;
type Arquivo = typeof esquema.curriculosArquivos.$inferSelect;
type Dados = Omit<z.infer<typeof esquemaCandidatura>, "site">;
const tabela = esquema.candidaturas;
const arquivos = esquema.curriculosArquivos;
const CONFIG = "avisos_candidatura";
const MINUTO = 60_000;

export const candidaturaAvisoChave = (id: string) => `candidatura:${id}`;
const sha256 = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");

function docxValido(bytes: Buffer) {
  if (bytes.length < 22 || bytes.readUInt32LE(0) !== 0x04034b50) return false;
  const fim = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (fim < 0 || fim + 22 > bytes.length) return false;
  const total = bytes.readUInt16LE(fim + 10);
  let cursor = bytes.readUInt32LE(fim + 16);
  if (total > 5_000 || cursor + bytes.readUInt32LE(fim + 12) !== fim) return false;
  const nomes = new Set<string>();
  for (let i = 0; i < total; i++) {
    if (cursor + 46 > fim || bytes.readUInt32LE(cursor) !== 0x02014b50) return false;
    const nomeFim = cursor + 46 + bytes.readUInt16LE(cursor + 28);
    if (nomeFim > fim) return false;
    nomes.add(bytes.toString("utf8", cursor + 46, nomeFim));
    cursor = nomeFim + bytes.readUInt16LE(cursor + 30) + bytes.readUInt16LE(cursor + 32);
  }
  return cursor === fim && nomes.has("[Content_Types].xml") && nomes.has("word/document.xml");
}

export function tipoCurriculo(nome: string, mime: string, bytes: Buffer): Extensao | null {
  if (!bytes.length || bytes.length > LIMITE_CURRICULO) return null;
  const ext = nome.toLowerCase().split(".").pop();
  if (ext === "pdf" && mime === TIPOS_CURRICULO.pdf && /^%PDF-\d\.\d/.test(bytes.toString("ascii", 0, 8))) return ext;
  if (ext === "doc" && mime === TIPOS_CURRICULO.doc &&
      bytes.subarray(0, 8).toString("hex") === "d0cf11e0a1b11ae1" &&
      bytes.includes(Buffer.from("WordDocument\0", "utf16le"))) return ext;
  if (ext === "docx" && mime === TIPOS_CURRICULO.docx && docxValido(bytes)) return ext;
  return null;
}

export const esquemaAvisosCandidatura = z.object({
  ativo: z.boolean(),
  rh: z.union([z.email(), z.literal("")]),
  outros: z.array(z.email()).max(20),
}).refine((aviso) => !aviso.ativo || Boolean(aviso.rh), { message: "Informe o e-mail do RH para ativar os avisos." });

export async function lerAvisosCandidatura(banco: Pick<typeof db, "select"> = db) {
  const config = esquema.configuracoes;
  const [linha] = await banco.select({ valor: config.valor }).from(config).where(eq(config.chave, CONFIG));
  return esquemaAvisosCandidatura.safeParse(linha?.valor).data ?? { ativo: false, rh: "", outros: [] };
}

export async function gravarAvisosCandidatura(valor: z.infer<typeof esquemaAvisosCandidatura>, autorId: string) {
  await db.transaction(async (tx) => {
    await tx.insert(esquema.configuracoes).values({ chave: CONFIG, valor })
      .onConflictDoUpdate({ target: esquema.configuracoes.chave, set: { valor, atualizadoEm: new Date() } });
    await registrarAuditoria({ usuarioId: autorId, acao: "alterar_avisos_candidatura", entidade: "integracao", detalhe: { ativo: valor.ativo } }, tx);
  });
}

async function confirmar(tx: Transacao, candidatura: Candidatura) {
  const id = candidatura.id;
  await tx.update(tabela).set({ estado: "confirmada", confirmadoEm: new Date() }).where(eq(tabela.id, id));
  const config = await lerAvisosCandidatura(tx);
  if (!config.ativo) return null;
  const chave = candidaturaAvisoChave(id);
  const href = new URL(`/admin/curriculos/${id}`, origensPublicas().site).href;
  await enfileirarAviso(tx, chave, {
    para: [...new Set([config.rh, ...config.outros].map((email) => email.toLowerCase()))].join(", "),
    assunto: "[CORZ] Nova candidatura",
    titulo: "Nova candidatura",
    resumo: "Uma candidatura foi recebida no site.",
    campos: [
      { rotulo: "Área", valor: candidatura.area },
      { rotulo: "Candidatura", valor: "Abrir registro no painel", href },
    ],
  });
  return chave;
}

async function validarArquivoRemoto(
  armazenamento: Armazenamento, arquivo: Arquivo, variante: "temporario" | "final",
) {
  const tamanho = await armazenamento.tamanho(arquivo.referenciaSftp, variante);
  if (tamanho !== arquivo.tamanho) return false;
  return sha256(await armazenamento.ler(arquivo.referenciaSftp, tamanho, undefined, variante)) === arquivo.sha256;
}

export async function gravarCandidatura(
  { chave, dados, conteudo, extensao }: { chave: string; dados: Dados; conteudo: Buffer; extensao: Extensao },
  armazenamento: Armazenamento = arquivoSftp,
) {
  const resumoArquivo = sha256(conteudo);
  const { nome, email, telefone, area, linkedin, instagram, mensagem } = dados;
  const detalhes = { nome, email, telefone, area, linkedin, instagram, mensagem };
  const resumoEnvio = sha256(JSON.stringify([detalhes, extensao, resumoArquivo]));
  await db.transaction(async (tx) => {
    const [nova] = await tx.insert(tabela).values({ chaveEnvio: chave, resumoEnvio, ...detalhes })
      .onConflictDoNothing({ target: tabela.chaveEnvio }).returning({ id: tabela.id });
    if (nova) {
      await tx.insert(arquivos).values({
        candidaturaId: nova.id, referenciaSftp: nova.id, extensao,
        tipo: TIPOS_CURRICULO[extensao], tamanho: conteudo.length, sha256: resumoArquivo,
      });
    }
  });

  return db.transaction(async (tx) => {
    const [linha] = await tx.select().from(tabela).where(eq(tabela.chaveEnvio, chave)).for("update");
    if (!linha || linha.resumoEnvio !== resumoEnvio || linha.estado === "excluindo") return { id: null, aviso: null };
    if (linha.estado !== "pendente") return { id: linha.id, aviso: null };
    const [arquivo] = await tx.select().from(arquivos).where(eq(arquivos.candidaturaId, linha.id));
    if (!arquivo) throw new Error("Referência do currículo ausente.");
    const referencia = arquivo.referenciaSftp;
    const final = await armazenamento.tamanho(referencia, "final");
    if (final === null) {
      await armazenamento.excluir(referencia, "temporario");
      await armazenamento.gravarTemporario(referencia, conteudo);
      await armazenamento.promover(referencia);
    } else if (!await validarArquivoRemoto(armazenamento, arquivo, "final")) {
      throw new Error("Arquivo SFTP final divergente.");
    }
    return { id: linha.id, aviso: await confirmar(tx, linha) };
  });
}

async function removerArquivos(armazenamento: Armazenamento, arquivo?: Arquivo) {
  if (!arquivo) return;
  await armazenamento.excluir(arquivo.referenciaSftp, "temporario");
  await armazenamento.excluir(arquivo.referenciaSftp, "final");
}

async function removerRegistro(tx: Transacao, id: string, autor?: string) {
  await tx.delete(esquema.notificacoes).where(eq(esquema.notificacoes.chave, candidaturaAvisoChave(id)));
  const removidos = await tx.delete(tabela).where(eq(tabela.id, id)).returning({ id: tabela.id });
  if (removidos.length) {
    await registrarAuditoria({ usuarioId: autor, acao: "excluir_candidatura", entidade: "candidatura", entidadeId: id }, tx);
  }
}

export async function excluirCandidatura(id: string, autor: string, armazenamento: Armazenamento = arquivoSftp) {
  const [linha] = await db.update(tabela).set({ estado: "excluindo" }).where(eq(tabela.id, id)).returning({ id: tabela.id });
  if (!linha) return false;
  await reconciliarCandidatura(id, autor, armazenamento);
  return true;
}

async function reconciliarCandidatura(id: string, autor?: string, armazenamento: Armazenamento = arquivoSftp) {
  await db.transaction(async (tx) => {
    const busca = tx.select().from(tabela).where(eq(tabela.id, id));
    const [linha] = await (autor ? busca.for("update") : busca.for("update", { skipLocked: true }));
    if (!linha || !["pendente", "excluindo"].includes(linha.estado)) return;
    const [arquivo] = await tx.select().from(arquivos).where(eq(arquivos.candidaturaId, id));
    if (linha.estado === "excluindo") {
      await removerArquivos(armazenamento, arquivo);
      await removerRegistro(tx, id, autor);
      return;
    }
    if (arquivo && await validarArquivoRemoto(armazenamento, arquivo, "final")) {
      await confirmar(tx, linha);
      return;
    }
    if (arquivo && await armazenamento.tamanho(arquivo.referenciaSftp, "final") === null &&
        await validarArquivoRemoto(armazenamento, arquivo, "temporario")) {
      await armazenamento.promover(arquivo.referenciaSftp);
      await confirmar(tx, linha);
      return;
    }
    if (linha.criadoEm.getTime() < Date.now() - 24 * 60 * MINUTO) {
      await removerArquivos(armazenamento, arquivo);
      await removerRegistro(tx, id);
    }
  });
}

export async function manterCandidaturas() {
  const { retencaoCurriculosMeses } = await lerPolitica();
  await db.update(tabela).set({ estado: "arquivada", arquivadoEm: new Date() }).where(and(
    eq(tabela.estado, "confirmada"),
    lt(tabela.confirmadoEm, sql`now() - make_interval(months => ${retencaoCurriculosMeses})`),
  ));
  const pendentes = await db.select({ id: tabela.id }).from(tabela).where(and(
    inArray(tabela.estado, ["pendente", "excluindo"]),
    lt(tabela.criadoEm, new Date(Date.now() - 5 * MINUTO)),
  )).orderBy(tabela.criadoEm).limit(4);
  const resultados = await Promise.allSettled(pendentes.map(({ id }) => reconciliarCandidatura(id)));
  return resultados.filter((resultado) => resultado.status === "rejected").length;
}

function assinaturaArquivo(id: string, sessaoId: string, expira: number) {
  const segredo = process.env.CIFRA_SEGREDO;
  if (!segredo) throw new Error("CIFRA_SEGREDO não configurado.");
  return createHmac("sha256", segredo).update(`curriculo:${sessaoId}:${id}:${expira}`).digest("base64url");
}

export function linkCurriculo(id: string, sessaoId: string) {
  const expira = Date.now() + 10 * MINUTO;
  return `/api/admin/curriculos/${id}/arquivo?exp=${expira}&token=${assinaturaArquivo(id, sessaoId, expira)}`;
}

export function validarLinkCurriculo(id: string, sessaoId: string, params: URLSearchParams) {
  const expira = Number(params.get("exp"));
  const token = params.get("token");
  return Boolean(token && Number.isSafeInteger(expira) && expira > Date.now() &&
    iguaisEmTempoConstante(token, assinaturaArquivo(id, sessaoId, expira)));
}
