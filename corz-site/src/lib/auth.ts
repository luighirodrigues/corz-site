import "server-only";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import { and, desc, eq, gt, isNotNull, lt } from "drizzle-orm";
import { db, esquema } from "@/db";
import { digerir, iguaisEmTempoConstante, tokenAleatorio } from "@/lib/cifra";
import { agenteDoCliente, ipDoCliente } from "@/lib/requisicao";
import { NOME_COOKIE, NOME_CSRF, VIDA_MAXIMA_MS } from "@/lib/constantes";
import { lerPolitica, registrarAuditoria, type Transacao } from "@/lib/admin/dados-acesso";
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

export async function credenciaisSessao() {
  const [jar, ip, agente] = await Promise.all([cookies(), ipDoCliente(), agenteDoCliente()]);
  return { tokenAnterior: jar.get(NOME_COOKIE)?.value, ip, agente };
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
  const [jar, cabecalhos] = await Promise.all([cookies(), headers()]);
  const host = validarHost(cabecalhos.get("host"));
  const localDeTeste = host?.dominio === "interno" && host.siteLocal;
  const desenvolvimento = process.env.NODE_ENV !== "production";
  const opcoes = { secure: !desenvolvimento && !localDeTeste, sameSite: "lax" as const, path: "/", maxAge: vida / 1000 };
  jar.set(NOME_COOKIE, token, { ...opcoes, httpOnly: true });
  jar.set(NOME_CSRF, csrf, opcoes);
}

async function lerSessao(confirmada: boolean) {
  const token = (await cookies()).get(NOME_COOKIE)?.value;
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
  const jar = await cookies();
  const token = jar.get(NOME_COOKIE)?.value;
  if (token) await db.delete(sessoes).where(eq(sessoes.tokenHash, digerir(token)));
  jar.delete(NOME_COOKIE);
  jar.delete(NOME_CSRF);
}

export async function conferirCsrf(req: Request) {
  const doCabecalho = req.headers.get("x-corz-csrf");
  if (!doCabecalho || !/^[A-Za-z0-9_-]{32}$/.test(doCabecalho)) return false;
  const doCookie = (await cookies()).get(NOME_CSRF)?.value;
  if (!doCookie || !iguaisEmTempoConstante(doCookie, doCabecalho)) return false;
  const resultado = await lerSessao(false);
  const hash = resultado?.linha.csrfHash;
  return Boolean(hash && iguaisEmTempoConstante(hash, digerir(doCabecalho)));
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
