import { reenviarNotificacaoChamado } from "@/lib/chamados";
import { respostaJson } from "@/lib/requisicao";
import { autorizarChamado, enviarNotificacaoDepois, lerId, operarChamado } from "../../../operacoes";

export const runtime = "nodejs";

export async function POST(req: Request, { params }: RouteContext<"/api/admin/chamados/[id]/notificacoes/[eventoId]">) {
  const sessao = await autorizarChamado(req, "chamados:responder");
  if (sessao instanceof Response) return sessao;
  const valores = await params;
  const id = lerId(valores.id);
  const eventoId = lerId(valores.eventoId);
  if (!id.success || !eventoId.success) return respostaJson({ ok: false, erro: "Aviso não encontrado." }, 404);

  return operarChamado(async () => {
    const chave = await reenviarNotificacaoChamado(id.data, eventoId.data);
    enviarNotificacaoDepois(chave);
    return respostaJson({ ok: true, aviso: "Aviso recolocado na fila." }, 202);
  });
}
