import { after } from "next/server";
import { temPermissao } from "@/lib/admin/permissoes";
import { conferirCsrf, sessaoAtual } from "@/lib/auth";
import { candidaturaAvisoChave, excluirCandidatura } from "@/lib/candidaturas";
import { enviarAviso } from "@/lib/email";
import { processarAviso, reabrirAviso } from "@/lib/notificacoes";
import { respostaJson } from "@/lib/requisicao";

async function autorizar(req: Request) {
  const sessao = await sessaoAtual();
  if (!sessao) return { resposta: respostaJson({ ok: false }, 401) };
  if (!temPermissao(sessao.cargo, "curriculos:ver") || !await conferirCsrf(req)) {
    return { resposta: respostaJson({ ok: false }, 403) };
  }
  return { sessao };
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const acesso = await autorizar(req);
  if (acesso.resposta) return acesso.resposta;
  const { id } = await params;
  try {
    if (!await excluirCandidatura(id, acesso.sessao.usuarioId)) return respostaJson({ ok: false }, 404);
    return respostaJson({ ok: true });
  } catch {
    return respostaJson({ ok: false, erro: "A exclusão está pendente. O sistema tentará remover o arquivo novamente." }, 503);
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const acesso = await autorizar(req);
  if (acesso.resposta) return acesso.resposta;
  const { id } = await params;
  const chave = candidaturaAvisoChave(id);
  if (!await reabrirAviso(chave)) return respostaJson({ ok: false, erro: "Nenhum aviso com falha para reenviar." }, 409);
  after(async () => { await processarAviso(enviarAviso, chave); });
  return respostaJson({ ok: true, aviso: "Reenvio agendado." }, 202);
}
