import { after } from "next/server";
import { z } from "zod";
import { decidirOmnisystemChamado } from "@/lib/chamados";
import { processarChamadoOmnisystem } from "@/lib/fila-omnisystem";
import { ipDoCliente, respostaJson } from "@/lib/requisicao";
import { autorizarChamado, lerId, operarChamado } from "../../operacoes";

export const runtime = "nodejs";

const entrada = z.strictObject({
  acao: z.enum(["aprovar", "descartar"]),
});

export async function POST(req: Request, { params }: RouteContext<"/api/admin/chamados/[id]/omnisystem">) {
  const sessao = await autorizarChamado(req, "chamados:responder");
  if (sessao instanceof Response) return sessao;
  const id = lerId((await params).id);
  if (!id.success) return respostaJson({ ok: false, erro: "Chamado não encontrado." }, 404);
  const dados = entrada.safeParse(await req.json().catch(() => null));
  if (!dados.success) return respostaJson({ ok: false, erro: "Ação inválida." }, 422);

  return operarChamado(async () => {
    const estado = await decidirOmnisystemChamado(id.data, sessao.usuarioId, dados.data.acao, await ipDoCliente());
    if (estado === "pendente") {
      after(async () => {
        await processarChamadoOmnisystem(id.data).catch(() => {});
      });
    }
    return respostaJson({
      ok: true,
      aviso: estado === "pendente"
        ? "Envio ao Omnisystem aprovado e colocado na fila."
        : "Envio ao Omnisystem descartado.",
    }, estado === "pendente" ? 202 : 200);
  });
}
