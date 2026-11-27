import { randomInt } from "node:crypto";
import { alias } from "drizzle-orm/pg-core";
import { and, desc, eq, gt, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db, esquema } from "@/db";
import { CARGOS, temPermissao } from "@/lib/admin/permissoes";
import { bloquearChaves, registrarAuditoria, type Transacao } from "@/lib/admin/dados-acesso";
import { CATEGORIAS_CHAMADO } from "@/lib/categorias-chamado";
import { enfileirarAviso, reabrirAviso } from "@/lib/notificacoes";
import type { esquemaChamado } from "@/lib/validacao";

const { chamados, chamadoEventos, notificacoes, usuarios, statusChamadoEnum } = esquema;
const responsaveis = alias(usuarios, "responsaveis");
type Abertura = Omit<z.infer<typeof esquemaChamado>, "site">;
type Status = (typeof statusChamadoEnum.enumValues)[number];
type VinculoOmnisystem = { clienteId: number; documentoHash: string; emailVerificado?: boolean | null };
type EntradaAbertura = {
  nome: string;
  email: string;
  telefone: string;
  empresa: string;
  unidade: string | null;
  criticidade: Abertura["criticidade"];
  categoria: Abertura["categoria"];
  descricao: string;
};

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
  ...CATEGORIAS_CHAMADO,
};

export const entradaAtualizacaoChamado = z.strictObject({
  status: z.enum(STATUS_CHAMADOS).optional(),
  responsavelId: z.string().trim().max(120).nullable().transform((id) => id || null).optional(),
}).refine((dados) => dados.status !== undefined || dados.responsavelId !== undefined);

export const entradaRespostaChamado = z.strictObject({
  mensagem: z.string().trim().min(1).max(4000),
  chaveEnvio: z.uuid().transform((chave) => chave.toLowerCase()),
});

export class ErroChamado extends Error {
  constructor(message: string, readonly status: 404 | 409 | 422 | 429 | 503) {
    super(message);
  }
}

export function limiteDiarioChamados(env: Record<string, string | undefined> = process.env): number {
  const bruto = env.CHAMADOS_LIMITE_DIARIO?.trim();
  if (!bruto || !/^\d+$/.test(bruto)) return 4;
  const valor = Number(bruto);
  return Number.isSafeInteger(valor) && valor >= 1 ? valor : 4;
}

export async function excedeuLimiteDiarioChamado(
  banco: Pick<typeof db, "select">,
  ip?: string,
  email?: string,
  limite = limiteDiarioChamados(),
) {
  const desde = new Date(Date.now() - 24 * 60 * 60_000);
  const ipLimpo = ip && ip !== "desconhecido" ? ip : undefined;
  const emailLimpo = email?.trim().toLowerCase() || undefined;
  if (!ipLimpo && !emailLimpo) return false;
  const condicao = ipLimpo && emailLimpo
    ? or(eq(chamados.ip, ipLimpo), eq(chamados.email, emailLimpo))
    : ipLimpo
      ? eq(chamados.ip, ipLimpo)
      : eq(chamados.email, emailLimpo!);
  const [contagem] = await banco.select({
    porIp: ipLimpo
      ? sql<number>`count(*) filter (where ${chamados.ip} = ${ipLimpo})::int`
      : sql<number>`0`,
    porEmail: emailLimpo
      ? sql<number>`count(*) filter (where ${chamados.email} = ${emailLimpo})::int`
      : sql<number>`0`,
  }).from(chamados).where(and(gt(chamados.criadoEm, desde), condicao));
  return (contagem?.porIp ?? 0) >= limite || (contagem?.porEmail ?? 0) >= limite;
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

function entradaAbertura(dados: Abertura): EntradaAbertura {
  return {
    nome: dados.nome,
    email: dados.email,
    telefone: dados.telefone,
    empresa: dados.empresa,
    unidade: dados.unidade ?? null,
    criticidade: dados.criticidade,
    categoria: dados.categoria,
    descricao: dados.descricao,
  };
}

/**
 * Compara o reenvio com o que já foi gravado. A chave de idempotência
 * protege o registro local; a impressão do documento impede que o mesmo
 * envio seja reaproveitado para outro CNPJ/CPF.
 */
function conferirReenvio(
  anterior: typeof chamados.$inferSelect,
  entrada: EntradaAbertura,
  documentoHash?: string,
) {
  if (Object.entries(entrada).some(([campo, valor]) => anterior[campo as keyof EntradaAbertura] !== valor)) {
    throw new ErroChamado("Este envio já foi gravado com outros dados.", 409);
  }
  if (anterior.omnisystemDocumento && anterior.omnisystemDocumento !== documentoHash) {
    throw new ErroChamado("Este envio já foi gravado com outro documento.", 409);
  }
}

/** Reencontra uma abertura já gravada pela chave de idempotência. */
export async function localizarAberturaChamado(
  dados: Abertura,
  chaveAbertura: string,
  documentoHash?: string,
) {
  const [anterior] = await db.select().from(chamados).where(eq(chamados.chaveAbertura, chaveAbertura));
  if (!anterior) return null;
  conferirReenvio(anterior, entradaAbertura(dados), documentoHash);
  return {
    id: anterior.id,
    protocolo: anterior.protocolo,
    chaveAviso: `chamado:abertura:${anterior.id}`,
    integracao: anterior.omnisystemEstado,
  };
}

export async function abrirChamado(
  dados: Abertura,
  chaveAbertura?: string,
  ip?: string,
  vinculo?: VinculoOmnisystem,
) {
  const entrada = entradaAbertura(dados);
  const integracao = vinculo
    ? {
        omnisystemClienteId: vinculo.clienteId,
        omnisystemDocumento: vinculo.documentoHash,
        omnisystemEmailVerificado: vinculo.emailVerificado ?? null,
        omnisystemEstado: "triagem" as const,
      }
    : {};
  const ipValido = ip && ip !== "desconhecido" ? ip : undefined;
  return db.transaction(async (tx) => {
    await bloquearChaves(tx, [
      ...(chaveAbertura ? [`chamado:chave:${chaveAbertura}`] : []),
      ...(ipValido ? [`chamado:diario:ip:${ipValido}`] : []),
      `chamado:diario:email:${entrada.email}`,
    ]);
    if (chaveAbertura) {
      const [anterior] = await tx.select().from(chamados).where(eq(chamados.chaveAbertura, chaveAbertura));
      if (anterior) {
        conferirReenvio(anterior, entrada, vinculo?.documentoHash);
        return {
          id: anterior.id,
          protocolo: anterior.protocolo,
          chaveAviso: `chamado:abertura:${anterior.id}`,
          integracao: anterior.omnisystemEstado,
        };
      }
    }

    if (await excedeuLimiteDiarioChamado(tx, ipValido, entrada.email)) {
      throw new ErroChamado(
        "Limite diário de abertura de chamados atingido. Se for urgente, ligue para (53) 3027-2698.",
        429,
      );
    }

    for (let tentativa = 0; tentativa < 5; tentativa++) {
      const sufixo = randomInt(36 ** 6).toString(36).toUpperCase().padStart(6, "0");
      const protocolo = `CZ-${sufixo}`;
      const [chamado] = await tx.insert(chamados).values({ ...entrada, ...integracao, ip, chaveAbertura, protocolo })
        .onConflictDoNothing().returning({ id: chamados.id, criadoEm: chamados.criadoEm });

      if (!chamado) {
        if (!chaveAbertura) continue;
        const [anterior] = await tx.select().from(chamados).where(eq(chamados.chaveAbertura, chaveAbertura));
        if (!anterior) continue;
        conferirReenvio(anterior, entrada, vinculo?.documentoHash);
        return {
          id: anterior.id,
          protocolo: anterior.protocolo,
          chaveAviso: `chamado:abertura:${anterior.id}`,
          integracao: anterior.omnisystemEstado,
        };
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
      return {
        id: chamado.id,
        protocolo,
        chaveAviso,
        integracao: vinculo ? "triagem" as const : null,
      };
    }
    throw new ErroChamado("Não foi possível gerar o protocolo. Tente novamente.", 503);
  });
}

export async function decidirOmnisystemChamado(
  id: string,
  autorId: string,
  acao: "aprovar" | "descartar",
  ip: string,
) {
  return db.transaction(async (tx) => {
    const atual = await bloquearChamado(tx, id);
    if (atual.omnisystemEstado !== "triagem" || !atual.omnisystemClienteId) {
      throw new ErroChamado("Este chamado não está aguardando triagem do Omnisystem.", 409);
    }
    const proximoEstado = acao === "aprovar" ? "pendente" as const : "descartado" as const;
    await tx.update(chamados).set({
      omnisystemEstado: proximoEstado,
      atualizadoEm: new Date(),
    }).where(eq(chamados.id, id));
    await registrarAuditoria({
      usuarioId: autorId,
      acao: acao === "aprovar" ? "aprovar_omnisystem" : "descartar_omnisystem",
      entidade: "chamado",
      entidadeId: id,
      detalhe: { protocolo: atual.protocolo, clienteId: atual.omnisystemClienteId },
      ip,
    }, tx);
    return proximoEstado;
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
