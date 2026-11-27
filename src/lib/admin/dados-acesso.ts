import { hash, verify } from "@node-rs/argon2";
import { and, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import { db, esquema } from "@/db";
import { temPermissao, type Cargo } from "./permissoes";

export type Transacao = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const emailAcesso = z.string().trim().max(180).email().transform((valor) => valor.toLowerCase());
export const nomeAcesso = z.string().trim().min(2).max(120);

const PARAMETROS_ARGON = {
  memoryCost: 19_456,
  timeCost: 2,
  outputLen: 32,
  parallelism: 1,
};

export const gerarHashSenha = (senha: string) => hash(senha, PARAMETROS_ARGON);

export async function conferirSenha(hashArmazenado: string, senha: string) {
  try {
    return await verify(hashArmazenado, senha, PARAMETROS_ARGON);
  } catch {
    return false;
  }
}

export type PapelLegado = "ADMIN" | "EDITOR" | "AUTOR";

export function papelLegado(cargo: Cargo): PapelLegado {
  if (cargo === "admin") return "ADMIN";
  if (temPermissao(cargo, "blog:publicar")) return "EDITOR";
  return "AUTOR";
}

export class ErroAcesso extends Error {
  constructor(mensagem: string, readonly status: number) {
    super(mensagem);
  }
}

type EventoAuditoria = {
  usuarioId?: string | null;
  acao: string;
  entidade: string;
  entidadeId?: string | null;
  detalhe?: unknown;
  ip?: string;
};

export async function registrarAuditoria(
  { usuarioId, acao, entidade, entidadeId, detalhe, ip }: EventoAuditoria,
  banco: Pick<typeof db, "insert"> = db
) {
  await banco.insert(esquema.logsAuditoria).values({
    usuarioId: usuarioId ?? null,
    acao,
    entidade,
    entidadeId: entidadeId ?? null,
    detalhe: detalhe ?? null,
    ip,
  });
}

export async function revogarSessoes(usuarioId: string, banco: Transacao) {
  await banco.delete(esquema.sessoes).where(eq(esquema.sessoes.usuarioId, usuarioId));
}

export type Politica = Omit<typeof esquema.politicaAdmin.$inferInsert, "id">;
const ID_POLITICA = "painel";

export async function lerPolitica(banco: Pick<typeof db, "select"> = db) {
  const [politica] = await banco.select({
    ocioMinutos: esquema.politicaAdmin.ocioMinutos,
    tentativasPorEmail: esquema.politicaAdmin.tentativasPorEmail,
    retencaoCurriculosMeses: esquema.politicaAdmin.retencaoCurriculosMeses,
    retencaoLeadsMeses: esquema.politicaAdmin.retencaoLeadsMeses,
  }).from(esquema.politicaAdmin).where(eq(esquema.politicaAdmin.id, ID_POLITICA));

  return politica ?? {
    ocioMinutos: 480,
    tentativasPorEmail: 5,
    retencaoCurriculosMeses: 12,
    retencaoLeadsMeses: 24,
  };
}

export async function gravarPolitica(politica: Required<Politica>, transacao: Transacao) {
  await transacao.insert(esquema.politicaAdmin).values({
    id: ID_POLITICA,
    ...politica,
  }).onConflictDoUpdate({ target: esquema.politicaAdmin.id, set: politica });
}

export async function bloquearChaves(transacao: Transacao, chaves: string[]) {
  for (const chave of [...new Set(chaves)].sort()) {
    await transacao.execute(sql`select pg_advisory_xact_lock(hashtextextended(${chave}, 0))`);
  }
}

type TipoTentativa = "login" | "2fa" | "recuperacao" | "resgatar";

export async function limiteDeAcesso(
  transacao: Transacao,
  tipo: TipoTentativa,
  email: string,
  ip: string
): Promise<{ bloqueado: boolean; atrasoMs: number; falhasEmail: number; limiteEmail: number }> {
  await bloquearChaves(transacao, [`acesso:${tipo}:email:${email}`, `acesso:${tipo}:ip:${ip}`]);
  const agora = Date.now();
  const desde = new Date(agora - 15 * 60_000).toISOString();
  const desdeSucessoDate = new Date(agora - 7 * 24 * 60 * 60_000);
  const desdeSucesso = desdeSucessoDate.toISOString();
  const { tentativasPorEmail } = await lerPolitica(transacao);
  const tabela = esquema.tentativasLogin;
  const [contagem] = await transacao.select({
    porPar: sql<number>`count(*) filter (where ${tabela.email} = ${email} and ${tabela.ip} = ${ip} and ${tabela.sucesso} = false and ${tabela.criadoEm} > ${desde}::timestamptz)::int`,
    porEmail: sql<number>`count(*) filter (where ${tabela.email} = ${email} and ${tabela.sucesso} = false and ${tabela.criadoEm} > ${desde}::timestamptz)::int`,
    porIp: sql<number>`count(*) filter (where ${tabela.ip} = ${ip} and ${tabela.sucesso} = false and ${tabela.criadoEm} > ${desde}::timestamptz)::int`,
    sucessoRecente: sql<number>`count(*) filter (where ${tabela.email} = ${email} and ${tabela.ip} = ${ip} and ${tabela.sucesso} = true and ${tabela.criadoEm} > ${desdeSucesso}::timestamptz)::int`,
  }).from(tabela).where(and(
    eq(tabela.tipo, tipo),
    gt(tabela.criadoEm, desdeSucessoDate),
    sql`(${tabela.email} = ${email} or ${tabela.ip} = ${ip})`,
  ));

  const porPar = contagem?.porPar ?? 0;
  const porEmail = contagem?.porEmail ?? 0;
  const porIp = contagem?.porIp ?? 0;
  const temSucessoRecente = (contagem?.sucessoRecente ?? 0) > 0;

  const bloqueado =
    porPar >= tentativasPorEmail ||
    porIp >= 20 ||
    (!temSucessoRecente && porEmail >= tentativasPorEmail * 4);
  const atrasoMs =
    !bloqueado && !temSucessoRecente && porEmail >= tentativasPorEmail
      ? Math.min(2_500, (porEmail - tentativasPorEmail + 1) * 350)
      : 0;

  return { bloqueado, atrasoMs, falhasEmail: porEmail, limiteEmail: tentativasPorEmail };
}

export async function registrarTentativa(
  transacao: Transacao,
  tipo: TipoTentativa,
  email: string,
  ip: string,
  sucesso = false
) {
  await transacao.insert(esquema.tentativasLogin).values({ tipo, email, ip, sucesso });
}

export async function alterarConta(
  alvo: { id: string } | { email: string },
  mudanca: { cargo?: Cargo; ativo?: boolean },
  autor: { usuarioId?: string; ip?: string }
) {
  return db.transaction(async (transacao) => {
    await bloquearChaves(transacao, ["admin:gerir-contas"]);
    const tabela = esquema.usuarios;
    if (autor.usuarioId) {
      const [ator] = await transacao.select({ cargo: tabela.cargoPainel, ativo: tabela.ativo })
        .from(tabela).where(eq(tabela.id, autor.usuarioId));
      if (!ator?.ativo || !temPermissao(ator.cargo, "usuarios:gerenciar")) {
        throw new ErroAcesso("Sem permissão.", 403);
      }
    }
    const filtro = "id" in alvo ? eq(tabela.id, alvo.id) : eq(tabela.email, alvo.email);
    const [usuario] = await transacao.select().from(tabela).where(filtro).for("update");
    if (!usuario) throw new ErroAcesso("Usuário não encontrado.", 404);

    const cargo = mudanca.cargo ?? usuario.cargoPainel;
    const ativo = mudanca.ativo ?? usuario.ativo;
    if (ativo && usuario.convidadoEm && !usuario.conviteAceitoEm) {
      throw new ErroAcesso("O usuário precisa aceitar o convite para ativar a conta.", 409);
    }
    if (cargo === usuario.cargoPainel && ativo === usuario.ativo) return;

    if (usuario.cargoPainel === "admin" && usuario.ativo && (!ativo || cargo !== "admin")) {
      const [outro] = await transacao.select({ id: tabela.id }).from(tabela).where(and(
        eq(tabela.ativo, true),
        eq(tabela.cargoPainel, "admin"),
        sql`${tabela.id} <> ${usuario.id}`,
      )).limit(1);
      if (!outro) throw new ErroAcesso("É preciso manter um administrador ativo.", 409);
    }

    await transacao.update(tabela).set({
      cargoPainel: cargo,
      papel: papelLegado(cargo),
      ativo,
      atualizadoEm: new Date(),
    }).where(eq(tabela.id, usuario.id));
    await revogarSessoes(usuario.id, transacao);
    if (mudanca.ativo === false) {
      await transacao.delete(esquema.tokensAcesso).where(eq(esquema.tokensAcesso.usuarioId, usuario.id));
    }
    await registrarAuditoria({
      ...autor,
      acao: "alterar_conta",
      entidade: "usuario",
      entidadeId: usuario.id,
      detalhe: { de: { cargo: usuario.cargoPainel, ativo: usuario.ativo }, para: { cargo, ativo } },
    }, transacao);
  });
}
