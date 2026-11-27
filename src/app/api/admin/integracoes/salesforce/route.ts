import { ErroAcesso } from "@/lib/admin/dados-acesso";
import { temPermissao } from "@/lib/admin/permissoes";
import { conferirCsrf, exigirTotpAtual, sessaoAtual } from "@/lib/auth";
import { ipDoCliente, respostaJson } from "@/lib/requisicao";
import { esquemaConfigSalesforce, gravarConfigSalesforce, mensagemSalesforce, testarSalesforce } from "@/lib/salesforce";

export async function POST(req: Request) {
  const sessao = await sessaoAtual();
  if (!sessao) return respostaJson({ ok: false }, 401);
  if (!temPermissao(sessao.cargo, "integracoes:gerenciar") || !await conferirCsrf(req)) {
    return respostaJson({ ok: false }, 403);
  }
  const dados = await req.json().catch(() => null);
  if (dados?.acao === "testar") {
    try {
      const campo = await testarSalesforce();
      return respostaJson({ ok: true, aviso: `Conexão verificada com o External ID ${campo}.` });
    } catch (erro) {
      return respostaJson({ ok: false, erro: mensagemSalesforce(erro) }, 502);
    }
  }
  const { codigo, ...resto } = dados && typeof dados === "object" && !Array.isArray(dados)
    ? (dados as Record<string, unknown>)
    : { codigo: undefined };
  const config = esquemaConfigSalesforce.safeParse(dados && typeof dados === "object" && !Array.isArray(dados) ? resto : dados);
  if (!config.success) {
    return respostaJson({ ok: false, erro: "Verifique os destinatários, o responsável e os mapeamentos. Os campos Salesforce devem ser distintos." }, 422);
  }
  try {
    await exigirTotpAtual(sessao, codigo, await ipDoCliente());
    await gravarConfigSalesforce(config.data, sessao.usuarioId);
    return respostaJson({ ok: true });
  } catch (erro) {
    if (erro instanceof ErroAcesso) return respostaJson({ ok: false, erro: erro.message }, erro.status);
    return respostaJson({ ok: false, erro: mensagemSalesforce(erro) }, 422);
  }
}
