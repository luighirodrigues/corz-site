import { atualizarChamado, buscarChamado, entradaAtualizacaoChamado } from "@/lib/chamados";
import { respostaJson } from "@/lib/requisicao";
import { autorizarChamado, lerId, operarChamado } from "../operacoes";

export const runtime = "nodejs";

export async function GET(req: Request, { params }: RouteContext<"/api/admin/chamados/[id]">) {
  const sessao = await autorizarChamado(req, "chamados:ver");
  if (sessao instanceof Response) return sessao;
  const id = lerId((await params).id);
  return operarChamado(async () => {
    const resultado = id.success ? await buscarChamado(id.data) : null;
    if (!resultado) return respostaJson({ ok: false, erro: "Chamado não encontrado." }, 404);
    const { id: chamadoId, protocolo, status, responsavelId } = resultado.chamado;
    return respostaJson({ ok: true, chamado: { id: chamadoId, protocolo, status, responsavelId }, eventos: resultado.eventos });
  });
}

export async function PATCH(req: Request, { params }: RouteContext<"/api/admin/chamados/[id]">) {
  const sessao = await autorizarChamado(req, "chamados:responder");
  if (sessao instanceof Response) return sessao;
  const id = lerId((await params).id);
  if (!id.success) return respostaJson({ ok: false, erro: "Chamado não encontrado." }, 404);
  const dados = entradaAtualizacaoChamado.safeParse(await req.json().catch(() => null));
  if (!dados.success) return respostaJson({ ok: false, erro: "Verifique os dados do atendimento." }, 422);

  return operarChamado(async () => {
    await atualizarChamado(id.data, sessao.usuarioId, dados.data);
    return respostaJson({ ok: true });
  });
}
