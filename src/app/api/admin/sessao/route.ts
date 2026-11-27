import { eq } from "drizzle-orm";
import { after } from "next/server";
import { setTimeout as esperar } from "node:timers/promises";
import { db, esquema } from "@/db";
import { esquemaLogin } from "@/lib/validacao";
import { enviarAviso } from "@/lib/email";
import { limitar, respostaJson } from "@/lib/requisicao";
import {
  auditar,
  conferirCsrf,
  conferirSenha,
  credenciaisSessao,
  criarSessao,
  encerrarSessao,
  gravarCookiesSessao,
  sessaoAtual,
  sessaoPendente,
} from "@/lib/auth";
import { limiteDeAcesso, registrarAuditoria, registrarTentativa } from "@/lib/admin/dados-acesso";
import { bloqueioAcesso, origemAcessoPublico } from "@/lib/admin/rotas-acesso";

export const runtime = "nodejs";

const FALHA = "E-mail ou senha incorretos.";
const HASH_REFERENCIA = "$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHRzb21lc2FsdA$RdescudvJCsgt3ub+b+dWRWJTmaaJObG";

export async function POST(req: Request) {
  if (!(await origemAcessoPublico(req))) {
    return respostaJson({ ok: false, erro: "Origem inválida." }, 403);
  }
  const analise = esquemaLogin.safeParse(await req.json().catch(() => null));
  if (!analise.success) return respostaJson({ ok: false, erro: "Informe e-mail e senha válidos." }, 422);

  const { email, senha } = analise.data;
  const cliente = await credenciaisSessao();
  const resultado = await db.transaction(async (transacao) => {
    const limite = await limiteDeAcesso(transacao, "login", email, cliente.ip);
    if (limite.bloqueado) return { status: 429 } as const;

    const [usuario] = await transacao.select().from(esquema.usuarios)
      .where(eq(esquema.usuarios.email, email)).for("update");
    const senhaConfere = await conferirSenha(usuario?.senhaHash || HASH_REFERENCIA, senha);
    const autorizado = Boolean(usuario?.ativo && senhaConfere);
    await registrarTentativa(transacao, "login", email, cliente.ip, autorizado);
    if (!usuario || !autorizado) {
      await registrarAuditoria({ acao: "falha_login", entidade: "sessao", ip: cliente.ip }, transacao);
      const alertar = Boolean(usuario?.ativo && limite.falhasEmail + 1 >= limite.limiteEmail);
      return { status: 401, atrasoMs: limite.atrasoMs, alertar } as const;
    }

    const sessao = await criarSessao(transacao, usuario.id, cliente);
    return { status: 200, sessao, configurar2fa: !usuario.doisFatores, atrasoMs: limite.atrasoMs } as const;
  });

  if (resultado.status === 429) {
    return bloqueioAcesso();
  }
  if (resultado.atrasoMs > 0) await esperar(resultado.atrasoMs);
  if (resultado.status === 401) {
    if (resultado.alertar && limitar(`alerta-login:${email}`, { limite: 1, janelaMs: 60 * 60_000 }).permitido) {
      after(async () => {
        await enviarAviso({
          para: email,
          assunto: "[CORZ Painel] Tentativas de login sem sucesso",
          titulo: "Aviso de segurança do painel",
          resumo: "Foram registradas várias tentativas incorretas de acesso à sua conta. Se não foi você, revise sua senha e as sessões ativas.",
          campos: [{ rotulo: "IP de origem da última tentativa", valor: cliente.ip }],
        });
      });
    }
    return respostaJson({ ok: false, erro: FALHA }, 401);
  }
  await gravarCookiesSessao(resultado.sessao);
  return respostaJson({ ok: true, precisa2fa: true, configurar2fa: resultado.configurar2fa });
}

export async function DELETE(req: Request) {
  if (!(await conferirCsrf(req))) return respostaJson({ ok: false, erro: "Token inválido." }, 403);
  const sessao = await sessaoAtual() ?? await sessaoPendente();
  if (sessao) {
    await auditar({ usuarioId: sessao.usuarioId, acao: "sair", entidade: "sessao", entidadeId: sessao.sessaoId });
  }
  await encerrarSessao();
  return respostaJson({ ok: true });
}
