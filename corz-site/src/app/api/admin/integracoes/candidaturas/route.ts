import { temPermissao } from "@/lib/admin/permissoes";
import { conferirCsrf, sessaoAtual } from "@/lib/auth";
import { esquemaAvisosCandidatura, gravarAvisosCandidatura } from "@/lib/candidaturas";
import { respostaJson } from "@/lib/requisicao";

export async function POST(req: Request) {
  const sessao = await sessaoAtual();
  if (!sessao) return respostaJson({ ok: false }, 401);
  if (!temPermissao(sessao.cargo, "integracoes:gerenciar") || !await conferirCsrf(req)) {
    return respostaJson({ ok: false }, 403);
  }
  const corpo = await req.json().catch(() => null);
  const analise = esquemaAvisosCandidatura.safeParse(corpo);
  if (!analise.success) return respostaJson({ ok: false, erro: "Confira o endereço do RH e os demais destinatários." }, 422);
  await gravarAvisosCandidatura(analise.data, sessao.usuarioId);
  return respostaJson({ ok: true });
}
