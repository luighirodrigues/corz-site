import "server-only";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { and, desc, eq, gt, isNotNull, lt } from "drizzle-orm";
import { verify as verificarOtp } from "otplib";
import { db, esquema } from "@/db";
import { decifrar, digerir, iguaisEmTempoConstante, tokenAleatorio } from "@/lib/cifra";
import { agenteDoCliente, ipDoCliente } from "@/lib/requisicao";
import { NOME_COOKIE, NOME_COOKIE_SEGURO, NOME_CSRF, NOME_CSRF_SEGURO, VIDA_MAXIMA_MS } from "@/lib/constantes";
import {
  ErroAcesso,
  lerPolitica,
  limiteDeAcesso,
  registrarAuditoria,
  registrarTentativa,
  type Transacao,
} from "@/lib/admin/dados-acesso";
import { temPermissao, type Cargo, type Permissao } from "@/lib/admin/permissoes";
import { validarHost } from "@/lib/dominios";

export { conferirSenha, gerarHashSenha } from "@/lib/admin/dados-acesso";

const VIDA_PENDENTE_MS = 10 * 60_000;
const sessoes = esquema.sessoes;
const usuarios = esquema.usuarios;

export type Sessao = {
  sessaoId: string;
  usuarioId: string;
  nome: string;
  email: string;
  cargo: Cargo;
};

async function nomesCookies() {
  const cabecalhos = await headers();
  const host = validarHost(cabecalhos.get("host"));
  const localDeTeste = host?.dominio === "interno" && host.siteLocal;
  const desenvolvimento = process.env.NODE_ENV !== "production";
  const seguro = !desenvolvimento && !localDeTeste && Boolean(host?.origem.startsWith("https:"));
  return {
    sessao: seguro ? NOME_COOKIE_SEGURO : NOME_COOKIE,
    csrf: seguro ? NOME_CSRF_SEGURO : NOME_CSRF,
    seguro,
  };
}

export async function credenciaisSessao() {
  const [jar, ip, agente, nomes] = await Promise.all([cookies(), ipDoCliente(), agenteDoCliente(), nomesCookies()]);
  return { tokenAnterior: jar.get(nomes.sessao)?.value, ip, agente };
}

export async function criarSessao(
  transacao: Transacao,
  usuarioId: string,
  cliente: Awaited<ReturnType<typeof credenciaisSessao>>,
  confirmada = false
) {
  const token = tokenAleatorio(32);
  const csrf = tokenAleatorio(24);
  const agora = new Date();
  const vida = confirmada ? VIDA_MAXIMA_MS : VIDA_PENDENTE_MS;
  if (cliente.tokenAnterior) {
    await transacao.delete(sessoes).where(eq(sessoes.tokenHash, digerir(cliente.tokenAnterior)));
  }
  const [linha] = await transacao.insert(sessoes).values({
    usuarioId,
    tokenHash: digerir(token),
    csrfHash: digerir(csrf),
    confirmadaEm: confirmada ? agora : null,
    expiraEm: new Date(agora.getTime() + vida),
    ultimoUso: agora,
    ip: cliente.ip,
    agente: cliente.agente,
  }).returning({ id: sessoes.id });
  return { sessaoId: linha!.id, token, csrf, vida };
}

export async function gravarCookiesSessao({ token, csrf, vida }: Awaited<ReturnType<typeof criarSessao>>) {
  const [jar, nomes] = await Promise.all([cookies(), nomesCookies()]);
  const opcoes = { secure: nomes.seguro, sameSite: "lax" as const, path: "/", maxAge: vida / 1000 };
  jar.set(nomes.sessao, token, { ...opcoes, httpOnly: true });
  jar.set(nomes.csrf, csrf, opcoes);
}

async function lerSessao(confirmada: boolean) {
  const [jar, nomes] = await Promise.all([cookies(), nomesCookies()]);
  const token = jar.get(nomes.sessao)?.value;
  if (!token) return null;
  const agora = new Date();
  const { ocioMinutos } = await lerPolitica();
  const limiteOcioso = new Date(agora.getTime() - ocioMinutos * 60_000);
  const [linha] = await db.select({
    sessaoId: sessoes.id,
    usuarioId: usuarios.id,
    nome: usuarios.nome,
    email: usuarios.email,
    cargo: usuarios.cargoPainel,
    csrfHash: sessoes.csrfHash,
    confirmadaEm: sessoes.confirmadaEm,
    ultimoUso: sessoes.ultimoUso,
    configurar2fa: eq(usuarios.doisFatores, false),
  }).from(sessoes).innerJoin(usuarios, eq(sessoes.usuarioId, usuarios.id)).where(and(
    eq(sessoes.tokenHash, digerir(token)),
    gt(sessoes.expiraEm, agora),
    gt(sessoes.ultimoUso, limiteOcioso),
    eq(usuarios.ativo, true),
    isNotNull(sessoes.csrfHash),
    confirmada ? isNotNull(sessoes.confirmadaEm) : undefined,
    confirmada ? eq(usuarios.doisFatores, true) : undefined,
    confirmada ? isNotNull(usuarios.segredo2fa) : undefined,
  ));
  return linha ? { linha, agora } : null;
}

export async function sessaoAtual(): Promise<Sessao | null> {
  const resultado = await lerSessao(true);
  if (!resultado) return null;
  const { linha, agora } = resultado;
  await db.update(sessoes).set({ ultimoUso: agora }).where(and(
    eq(sessoes.id, linha.sessaoId),
    lt(sessoes.ultimoUso, agora),
  ));
  const { sessaoId, usuarioId, nome, email, cargo } = linha;
  return { sessaoId, usuarioId, nome, email, cargo };
}

export async function sessaoPendente() {
  const resultado = await lerSessao(false);
  return resultado && !resultado.linha.confirmadaEm ? resultado.linha : null;
}

export async function encerrarSessao() {
  const [jar, nomes] = await Promise.all([cookies(), nomesCookies()]);
  const token = jar.get(nomes.sessao)?.value;
  if (token) await db.delete(sessoes).where(eq(sessoes.tokenHash, digerir(token)));
  jar.delete(nomes.sessao);
  jar.delete(nomes.csrf);
}

export async function conferirCsrf(req: Request) {
  const doCabecalho = req.headers.get("x-corz-csrf");
  if (!doCabecalho || !/^[A-Za-z0-9_-]{32}$/.test(doCabecalho)) return false;
  const [jar, nomes] = await Promise.all([cookies(), nomesCookies()]);
  const doCookie = jar.get(nomes.csrf)?.value;
  if (!doCookie || !iguaisEmTempoConstante(doCookie, doCabecalho)) return false;
  const resultado = await lerSessao(false);
  const hash = resultado?.linha.csrfHash;
  return Boolean(hash && iguaisEmTempoConstante(hash, digerir(doCabecalho)));
}

/**
 * Exige um código TOTP inédito do autenticador para ações administrativas
 * sensíveis, protegendo contra execução silenciosa por script em outra página.
 */
export async function exigirTotpAtual(sessao: Pick<Sessao, "usuarioId" | "email">, codigoBruto: unknown, ip: string) {
  const codigo = typeof codigoBruto === "string" ? codigoBruto.trim() : "";
  if (!/^\d{6}$/.test(codigo)) {
    throw new ErroAcesso("Informe o código de 6 dígitos do autenticador.", 422);
  }
  const valido = await db.transaction(async (tx) => {
    // A confirmação no login também bloqueia os limites antes da linha do usuário.
    if ((await limiteDeAcesso(tx, "2fa", sessao.email, ip)).bloqueado) {
      throw new ErroAcesso("Muitas tentativas. Aguarde 15 minutos.", 429);
    }
    const [usuario] = await tx.select({
      id: usuarios.id,
      ativo: usuarios.ativo,
      doisFatores: usuarios.doisFatores,
      segredo2fa: usuarios.segredo2fa,
      totpUltimoPasso: usuarios.totpUltimoPasso,
    }).from(usuarios).where(and(eq(usuarios.id, sessao.usuarioId), eq(usuarios.email, sessao.email))).for("update");
    if (!usuario?.ativo || !usuario.doisFatores || !usuario.segredo2fa) {
      throw new ErroAcesso("Autenticação em duas etapas não configurada.", 403);
    }
    const verificacao = await verificarOtp({
      token: codigo,
      secret: decifrar(usuario.segredo2fa),
      epochTolerance: 30,
      afterTimeStep: usuario.totpUltimoPasso ?? undefined,
    });
    const valido = verificacao.valid && "timeStep" in verificacao;
    await registrarTentativa(tx, "2fa", sessao.email, ip, valido);
    if (!valido) {
      await registrarAuditoria({
        usuarioId: usuario.id,
        acao: "falha_2fa_sensivel",
        entidade: "usuario",
        entidadeId: usuario.id,
        ip,
      }, tx);
      return false;
    }
    await tx.update(usuarios).set({ totpUltimoPasso: verificacao.timeStep }).where(eq(usuarios.id, usuario.id));
    return true;
  });
  if (!valido) throw new ErroAcesso("Código do autenticador inválido, expirado ou já usado.", 422);
}

export async function auditar(evento: Parameters<typeof registrarAuditoria>[0]) {
  await registrarAuditoria({ ...evento, ip: await ipDoCliente() });
}

export async function ultimosAuditos(limite = 20) {
  const logs = esquema.logsAuditoria;
  return db.select({
    id: logs.id,
    acao: logs.acao,
    entidade: logs.entidade,
    entidadeId: logs.entidadeId,
    criadoEm: logs.criadoEm,
    autor: usuarios.nome,
  }).from(logs).leftJoin(usuarios, eq(logs.usuarioId, usuarios.id)).orderBy(desc(logs.criadoEm)).limit(limite);
}

export async function exigirSessao() {
  const sessao = await sessaoAtual();
  if (!sessao) notFound();
  return sessao;
}

export async function exigirPermissao(permissao: Permissao) {
  const sessao = await exigirSessao();
  if (!temPermissao(sessao.cargo, permissao)) notFound();
  return sessao;
}
