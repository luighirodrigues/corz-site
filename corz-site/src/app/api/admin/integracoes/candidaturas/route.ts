import { ErroAcesso } from "@/lib/admin/dados-acesso";
import { temPermissao } from "@/lib/admin/permissoes";
import { conferirCsrf, exigirTotpAtual, sessaoAtual } from "@/lib/auth";
import { esquemaAvisosCandidatura, gravarAvisosCandidatura } from "@/lib/candidaturas";
import { ipDoCliente, respostaJson } from "@/lib/requisicao";

export async function POST(req: Request) {
  const sessao = await sessaoAtual();
  if (!sessao) return respostaJson({ ok: false }, 401);
  if (!temPermissao(sessao.cargo, "integracoes:gerenciar") || !await conferirCsrf(req)) {
    return respostaJson({ ok: false }, 403);
  }
  const corpo = await req.json().catch(() => null);
  const { codigo, ...resto } = corpo && typeof corpo === "object" && !Array.isArray(corpo)
    ? (corpo as Record<string, unknown>)
    : { codigo: undefined };
  const analise = esquemaAvisosCandidatura.safeParse(corpo && typeof corpo === "object" && !Array.isArray(corpo) ? resto : corpo);
  if (!analise.success) return respostaJson({ ok: false, erro: "Confira o endereço do RH e os demais destinatários." }, 422);
  try {
    await exigirTotpAtual(sessao, codigo, await ipDoCliente());
  } catch (erro) {
    if (erro instanceof ErroAcesso) return respostaJson({ ok: false, erro: erro.message }, erro.status);
    throw erro;
  }
  await gravarAvisosCandidatura(analise.data, sessao.usuarioId);
  return respostaJson({ ok: true });
}
