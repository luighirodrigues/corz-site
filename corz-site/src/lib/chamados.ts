import { randomInt } from "node:crypto";
import { alias } from "drizzle-orm/pg-core";
import { and, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db, esquema } from "@/db";
import { CARGOS, temPermissao } from "@/lib/admin/permissoes";
import type { Transacao } from "@/lib/admin/dados-acesso";
import { enfileirarAviso, reabrirAviso } from "@/lib/notificacoes";
import type { esquemaChamado } from "@/lib/validacao";

const { chamados, chamadoEventos, notificacoes, usuarios, statusChamadoEnum } = esquema;
const responsaveis = alias(usuarios, "responsaveis");
type Abertura = Omit<z.infer<typeof esquemaChamado>, "site">;
type Status = (typeof statusChamadoEnum.enumValues)[number];

export const STATUS_CHAMADOS = statusChamadoEnum.enumValues;
export const ROTULOS_STATUS = {
  novo: "Novo",
  em_atendimento: "Em atendimento",
  aguardando_cliente: "Aguardando cliente",
  resolvido: "Resolvido",
  fechado: "Fechado",
} satisfies Record<Status, string>;

export const CRITICIDADE: Record<string, string> = {
  "parada-total": "Parada total",
  degradado: "Degradado",
  duvida: "Dúvida ou solicitação",
} satisfies Record<Abertura["criticidade"], string>;

export const CATEGORIA: Record<string, string> = {
  conectividade: "Link de internet ou WAN",
  "rede-interna": "Rede interna, Wi-Fi ou switch",
  cloud: "Cloud, servidor ou backup",
  estacao: "Computador, e-mail ou acesso",
  telefonia: "Telefonia e PABX",
  seguranca: "Segurança, firewall ou incidente",
  outro: "Outro assunto",
} satisfies Record<Abertura["categoria"], string>;

export const entradaAtualizacaoChamado = z.strictObject({
  status: z.enum(STATUS_CHAMADOS).optional(),
  responsavelId: z.string().trim().max(120).nullable().transform((id) => id || null).optional(),
}).refine((dados) => dados.status !== undefined || dados.responsavelId !== undefined);

export const entradaRespostaChamado = z.strictObject({
  mensagem: z.string().trim().min(1).max(4000),
  chaveEnvio: z.uuid().transform((chave) => chave.toLowerCase()),
});

export class ErroChamado extends Error {
  constructor(message: string, readonly status: 404 | 409 | 422 | 503) {
    super(message);
  }
}

export async function resumoFilaChamados() {
  const abertos = inArray(chamados.status, ["novo", "em_atendimento", "aguardando_cliente"]);
  const [totais, recentes] = await Promise.all([
    db.select({ total: sql<number>`count(*)::int` }).from(chamados).where(abertos),
    db.select({
      id: chamados.id, protocolo: chamados.protocolo, empresa: chamados.empresa, criticidade: chamados.criticidade,
    }).from(chamados).where(abertos).orderBy(
      sql`(${chamados.criticidade} = 'parada-total') desc`, desc(chamados.criadoEm),
    ).limit(5),
  ]);
  return { total: totais[0]?.total ?? 0, recentes };
}

export async function abrirChamado(dados: Abertura, chaveAbertura?: string, ip?: string) {
  const entrada = {
    nome: dados.nome,
    email: dados.email,
    telefone: dados.telefone,
    empresa: dados.empresa,
    unidade: dados.unidade ?? null,
    criticidade: dados.criticidade,
    categoria: dados.categoria,
    descricao: dados.descricao,
  };
  return db.transaction(async (tx) => {
    for (let tentativa = 0; tentativa < 5; tentativa++) {
      const sufixo = randomInt(36 ** 6).toString(36).toUpperCase().padStart(6, "0");
      const protocolo = `CZ-${sufixo}`;
      const [chamado] = await tx.insert(chamados).values({ ...entrada, ip, chaveAbertura, protocolo })
        .onConflictDoNothing().returning({ id: chamados.id, criadoEm: chamados.criadoEm });

      if (!chamado) {
        if (!chaveAbertura) continue;
        const [anterior] = await tx.select().from(chamados).where(eq(chamados.chaveAbertura, chaveAbertura));
        if (!anterior) continue;
        if (Object.entries(entrada).some(([campo, valor]) => anterior[campo as keyof typeof entrada] !== valor)) {
          throw new ErroChamado("Este envio já foi gravado com outros dados.", 409);
        }
        return { id: anterior.id, protocolo: anterior.protocolo, chaveAviso: `chamado:abertura:${anterior.id}` };
      }

      const chaveAviso = `chamado:abertura:${chamado.id}`;
      const criticidade = CRITICIDADE[dados.criticidade];
      const categoria = CATEGORIA[dados.categoria];
      const abertaEm = new Intl.DateTimeFormat("pt-BR", {
        timeZone: "America/Sao_Paulo",
        dateStyle: "short",
        timeStyle: "medium",
      }).format(chamado.criadoEm);
      await enfileirarAviso(tx, chaveAviso, {
        para: process.env.EMAIL_CHAMADOS,
        urgente: dados.criticidade === "parada-total",
        assunto: `[${criticidade}] ${protocolo} — ${dados.empresa}`,
        titulo: `${protocolo} · ${criticidade}`,
        resumo: `${dados.nome}, da ${dados.empresa}, abriu um chamado de ${categoria.toLowerCase()}.`,
        responderPara: dados.email,
        campos: [
          { rotulo: "Protocolo", valor: protocolo },
          { rotulo: "Criticidade", valor: criticidade },
          { rotulo: "Categoria", valor: categoria },
          { rotulo: "Empresa", valor: dados.empresa },
          { rotulo: "Unidade", valor: dados.unidade },
          { rotulo: "Nome", valor: dados.nome },
          { rotulo: "E-mail", valor: dados.email },
          { rotulo: "Telefone", valor: dados.telefone },
          { rotulo: "Descrição", valor: dados.descricao },
          { rotulo: "Aberto em", valor: abertaEm },
          { rotulo: "IP", valor: ip },
        ],
      });
      await tx.insert(chamadoEventos).values({
        chamadoId: chamado.id,
        tipo: "abertura",
        statusNovo: "novo",
        notificacaoChave: chaveAviso,
      });
      return { id: chamado.id, protocolo, chaveAviso };
    }
    throw new ErroChamado("Não foi possível gerar o protocolo. Tente novamente.", 503);
  });
}

async function bloquearChamado(tx: Transacao, id: string) {
  const [chamado] = await tx.select().from(chamados).where(eq(chamados.id, id)).for("update");
  if (!chamado) throw new ErroChamado("Chamado não encontrado.", 404);
  return chamado;
}

async function buscarResponsavel(tx: Transacao, id: string | null) {
  if (!id) return null;
  const [usuario] = await tx.select({ nome: usuarios.nome, cargo: usuarios.cargoPainel, ativo: usuarios.ativo })
    .from(usuarios).where(eq(usuarios.id, id));
  return usuario ?? null;
}

export async function atualizarChamado(id: string, autorId: string, dados: z.infer<typeof entradaAtualizacaoChamado>) {
  await db.transaction(async (tx) => {
    const atual = await bloquearChamado(tx, id);
    const status = dados.status ?? atual.status;
    const responsavelId = dados.responsavelId === undefined ? atual.responsavelId : dados.responsavelId;
    const mudouResponsavel = responsavelId !== atual.responsavelId;
    const mudouStatus = status !== atual.status;
    if (!mudouResponsavel && !mudouStatus) return;

    const novoResponsavel = mudouResponsavel ? await buscarResponsavel(tx, responsavelId) : null;
    if (mudouResponsavel && responsavelId && (!novoResponsavel?.ativo || !temPermissao(novoResponsavel.cargo, "chamados:responder"))) {
      throw new ErroChamado("Selecione uma pessoa ativa com acesso ao atendimento.", 422);
    }
    const anterior = mudouResponsavel ? await buscarResponsavel(tx, atual.responsavelId) : null;
    const autor = await buscarResponsavel(tx, autorId);
    const momento = new Date();

    await tx.update(chamados).set({ status, responsavelId, atualizadoEm: momento }).where(eq(chamados.id, id));
    await tx.insert(chamadoEventos).values({
      chamadoId: id,
      tipo: "atualizacao",
      autorId,
      autorNome: autor?.nome,
      statusAnterior: mudouStatus ? atual.status : null,
      statusNovo: mudouStatus ? status : null,
      responsavelAnterior: mudouResponsavel ? anterior?.nome ?? "Sem responsável" : null,
      responsavelNovo: mudouResponsavel ? novoResponsavel?.nome ?? "Sem responsável" : null,
      criadoEm: momento,
    });
  });
}

export async function registrarResposta(id: string, autorId: string, dados: z.infer<typeof entradaRespostaChamado>) {
  const chaveAviso = `chamado:resposta:${dados.chaveEnvio}`;
  return db.transaction(async (tx) => {
    const chamado = await bloquearChamado(tx, id);
    const autor = await buscarResponsavel(tx, autorId);
    const momento = new Date();
    await enfileirarAviso(tx, chaveAviso, {
      para: chamado.email,
      responderPara: process.env.EMAIL_CHAMADOS,
      rodape: "Para continuar o atendimento, responda a este e-mail com o protocolo do chamado.",
      assunto: `[${chamado.protocolo}] Resposta do suporte CORZ`,
      titulo: `Resposta ao chamado ${chamado.protocolo}`,
      resumo: `Olá, ${chamado.nome}. A equipe de suporte da CORZ respondeu ao seu chamado.`,
      campos: [
        { rotulo: "Protocolo", valor: chamado.protocolo },
        { rotulo: "Resposta", valor: dados.mensagem },
      ],
    });
    const [evento] = await tx.insert(chamadoEventos).values({
      id: dados.chaveEnvio,
      chamadoId: id,
      tipo: "resposta",
      autorId,
      autorNome: autor?.nome,
      mensagem: dados.mensagem,
      notificacaoChave: chaveAviso,
      criadoEm: momento,
    }).onConflictDoNothing({ target: chamadoEventos.id }).returning({ id: chamadoEventos.id });
    if (evento) {
      await tx.update(chamados).set({ atualizadoEm: momento }).where(eq(chamados.id, id));
      return chaveAviso;
    }

    const [anterior] = await tx.select().from(chamadoEventos).where(eq(chamadoEventos.id, dados.chaveEnvio));
    if (anterior?.tipo !== "resposta" || anterior.chamadoId !== id || anterior.autorId !== autorId || anterior.mensagem !== dados.mensagem) {
      throw new ErroChamado("Este envio já foi gravado com outros dados.", 409);
    }
    return chaveAviso;
  });
}

export async function reenviarNotificacaoChamado(id: string, eventoId: string) {
  const [evento] = await db.select({ chave: chamadoEventos.notificacaoChave }).from(chamadoEventos)
    .where(and(eq(chamadoEventos.chamadoId, id), eq(chamadoEventos.id, eventoId)));
  if (!evento?.chave) throw new ErroChamado("Aviso não encontrado.", 404);
  if (!(await reabrirAviso(evento.chave))) throw new ErroChamado("Somente um aviso com falha pode ser reenviado.", 409);
  return evento.chave;
}

export async function buscarChamado(id: string) {
  const [registro] = await db.select({ chamado: chamados, responsavel: responsaveis.nome })
    .from(chamados).leftJoin(responsaveis, eq(chamados.responsavelId, responsaveis.id)).where(eq(chamados.id, id));
  if (!registro) return null;
  const eventos = await db.select({
    id: chamadoEventos.id,
    tipo: chamadoEventos.tipo,
    autorNome: chamadoEventos.autorNome,
    mensagem: chamadoEventos.mensagem,
    statusAnterior: chamadoEventos.statusAnterior,
    statusNovo: chamadoEventos.statusNovo,
    responsavelAnterior: chamadoEventos.responsavelAnterior,
    responsavelNovo: chamadoEventos.responsavelNovo,
    notificacaoEstado: notificacoes.estado,
    criadoEm: chamadoEventos.criadoEm,
  }).from(chamadoEventos).leftJoin(notificacoes, eq(chamadoEventos.notificacaoChave, notificacoes.chave))
    .where(eq(chamadoEventos.chamadoId, id)).orderBy(chamadoEventos.sequencia);
  return { ...registro, eventos };
}

export async function listarResponsaveisChamado() {
  return db.select({ id: usuarios.id, nome: usuarios.nome }).from(usuarios)
    .where(and(eq(usuarios.ativo, true), inArray(usuarios.cargoPainel, CARGOS.filter((cargo) => temPermissao(cargo, "chamados:responder")))))
    .orderBy(usuarios.nome);
}

const statusAbertos: Status[] = ["novo", "em_atendimento", "aguardando_cliente"];
export const filtrosFilaChamados = z.object({
  q: z.string().trim().max(120).catch(""),
  status: z.enum(["abertos", "resolvido", "fechado", "todos"]).catch("abertos"),
  criticidade: z.enum(["parada-total", "degradado", "duvida"]).optional().catch(undefined),
  responsavel: z.enum(["comigo", "sem"]).optional().catch(undefined),
});

export async function listarChamados(filtros: z.infer<typeof filtrosFilaChamados>, usuarioId: string) {
  const busca = filtros.q.replace(/[\\%_]/g, "\\$&");
  return db.select({ chamado: chamados, responsavel: responsaveis.nome }).from(chamados)
    .leftJoin(responsaveis, eq(chamados.responsavelId, responsaveis.id))
    .where(and(
      busca ? or(ilike(chamados.protocolo, `%${busca}%`), ilike(chamados.empresa, `%${busca}%`), ilike(chamados.email, `%${busca}%`)) : undefined,
      filtros.status === "abertos" ? inArray(chamados.status, statusAbertos) :
        filtros.status !== "todos" ? eq(chamados.status, filtros.status) : undefined,
      filtros.criticidade ? eq(chamados.criticidade, filtros.criticidade) : undefined,
      filtros.responsavel === "comigo" ? eq(chamados.responsavelId, usuarioId) :
        filtros.responsavel === "sem" ? isNull(chamados.responsavelId) : undefined,
    ))
    .orderBy(sql`case ${chamados.criticidade} when 'parada-total' then 1 when 'degradado' then 2 else 3 end`, desc(chamados.criadoEm))
    .limit(200);
}
