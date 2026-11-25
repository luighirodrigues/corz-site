import { after } from "next/server";
import { z } from "zod";
import { abrirChamado, ErroChamado } from "@/lib/chamados";
import { enviarAviso } from "@/lib/email";
import { processarAviso } from "@/lib/notificacoes";
import { ipDoCliente, limitar, respostaJson, mesmaOrigem } from "@/lib/requisicao";
import { esquemaChamado, errosDe } from "@/lib/validacao";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!(await mesmaOrigem(req))) {
    return respostaJson({ ok: false, erro: "Origem não autorizada." }, 403);
  }

  const ip = await ipDoCliente();
  const taxa = limitar(`chamado:${ip}`, { limite: 12, janelaMs: 10 * 60_000 });
  if (!taxa.permitido) {
    return respostaJson({
      ok: false,
      erro: "Muitas aberturas seguidas. Se for urgente, ligue para (53) 3027-2698.",
    }, 429);
  }

  let corpo: unknown;
  try {
    corpo = await req.json();
  } catch {
    return respostaJson({ ok: false, erro: "Requisição inválida." }, 400);
  }
  const analise = esquemaChamado.safeParse(corpo);
  if (!analise.success) return respostaJson({ ok: false, erros: errosDe(analise.error) }, 422);
  if (analise.data.site) return respostaJson({ ok: true, protocolo: "—" });

  const cabecalho = req.headers.get("idempotency-key");
  const chave = z.uuid().optional().safeParse(cabecalho ?? undefined);
  if (!chave.success) return respostaJson({ ok: false, erro: "Identificador de envio inválido." }, 422);

  try {
    const chamado = await abrirChamado(analise.data, chave.data?.toLowerCase(), ip);
    after(async () => { await processarAviso(enviarAviso, chamado.chaveAviso); });
    return respostaJson({ ok: true, protocolo: chamado.protocolo });
  } catch (erro) {
    if (erro instanceof ErroChamado) return respostaJson({ ok: false, erro: erro.message }, erro.status);
    console.error("[corz] Não foi possível gravar a abertura de um chamado.");
    return respostaJson({
      ok: false,
      erro: "Não foi possível confirmar a abertura. Tente novamente ou, se for urgente, ligue para (53) 3027-2698.",
    }, 503);
  }
}
