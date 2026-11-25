import { temPermissao } from "@/lib/admin/permissoes";
import { conferirCsrf, sessaoAtual } from "@/lib/auth";
import { respostaJson } from "@/lib/requisicao";
import { enviarLeadSalesforce } from "@/lib/salesforce";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const sessao = await sessaoAtual();
  if (!sessao) return respostaJson({ ok: false }, 401);
  if (!temPermissao(sessao.cargo, "leads:salesforce") || !await conferirCsrf(req)) {
    return respostaJson({ ok: false }, 403);
  }
  const { id } = await params;
  const resultado = await enviarLeadSalesforce(id, sessao.usuarioId);
  if (resultado.estado === "ausente") return respostaJson({ ok: false }, 404);
  if (resultado.estado === "falhou") return respostaJson({ ok: false, erro: resultado.erro }, 502);
  return respostaJson({ ok: true, id: resultado.idRemoto, aviso: "Lead enviado ao Salesforce." });
}
