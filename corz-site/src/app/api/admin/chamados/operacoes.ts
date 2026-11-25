import { after } from "next/server";
import { z } from "zod";
import { conferirCsrf, sessaoAtual } from "@/lib/auth";
import { temPermissao } from "@/lib/admin/permissoes";
import { ErroChamado } from "@/lib/chamados";
import { enviarAviso } from "@/lib/email";
import { processarAviso } from "@/lib/notificacoes";
import { respostaJson } from "@/lib/requisicao";

export async function autorizarChamado(req: Request, permissao: "chamados:ver" | "chamados:responder") {
  const sessao = await sessaoAtual();
  if (!sessao) return respostaJson({ ok: false, erro: "Não autenticado." }, 401);
  if (!temPermissao(sessao.cargo, permissao) || (req.method !== "GET" && !(await conferirCsrf(req)))) {
    return respostaJson({ ok: false, erro: "Acesso negado." }, 403);
  }
  return sessao;
}

export async function operarChamado(acao: () => Promise<Response>) {
  try {
    return await acao();
  } catch (erro) {
    if (erro instanceof ErroChamado) return respostaJson({ ok: false, erro: erro.message }, erro.status);
    console.error("[corz] Falha na operação de atendimento.");
    return respostaJson({ ok: false, erro: "Não foi possível confirmar a operação. Tente novamente." }, 503);
  }
}

export function enviarNotificacaoDepois(chave: string) {
  after(async () => { await processarAviso(enviarAviso, chave); });
}

export function lerId(id: string) {
  return z.uuid().transform((valor) => valor.toLowerCase()).safeParse(id);
}
