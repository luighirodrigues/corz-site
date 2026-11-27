import { entradaRespostaChamado, registrarResposta } from "@/lib/chamados";
import { respostaJson } from "@/lib/requisicao";
import { autorizarChamado, enviarNotificacaoDepois, lerId, operarChamado } from "../../operacoes";

export const runtime = "nodejs";

export async function POST(req: Request, { params }: RouteContext<"/api/admin/chamados/[id]/respostas">) {
  const sessao = await autorizarChamado(req, "chamados:responder");
  if (sessao instanceof Response) return sessao;
  const id = lerId((await params).id);
  if (!id.success) return respostaJson({ ok: false, erro: "Chamado não encontrado." }, 404);
  const dados = entradaRespostaChamado.safeParse(await req.json().catch(() => null));
  if (!dados.success) return respostaJson({ ok: false, erro: "Escreva uma resposta de até 4.000 caracteres." }, 422);

  return operarChamado(async () => {
    const chave = await registrarResposta(id.data, sessao.usuarioId, dados.data);
    enviarNotificacaoDepois(chave);
    return respostaJson({ ok: true, aviso: "Resposta registrada. Acompanhe o envio no histórico." }, 202);
  });
}
