import { after } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { abrirChamado, ErroChamado, excedeuLimiteDiarioChamado, localizarAberturaChamado } from "@/lib/chamados";
import { enviarAviso } from "@/lib/email";
import { processarAviso } from "@/lib/notificacoes";
import {
  consultarClienteOmnisystem,
  documentoOmnisystem,
  identificarDocumentoOmnisystem,
  omnisystemAtivo,
} from "@/lib/omnisystem";
import { ErroCorpoGrande, ipDoCliente, lerJsonLimitado, respostaJson, mesmaOrigem } from "@/lib/requisicao";
import { esquemaChamado, errosDe } from "@/lib/validacao";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!(await mesmaOrigem(req))) {
    return respostaJson({ ok: false, erro: "Origem não autorizada." }, 403);
  }

  const ip = await ipDoCliente();

  let corpo: unknown;
  try {
    corpo = await lerJsonLimitado(req);
  } catch (erro) {
    if (erro instanceof ErroCorpoGrande) {
      return respostaJson({ ok: false, erro: "Requisição muito grande." }, 413);
    }
    return respostaJson({ ok: false, erro: "Requisição inválida." }, 400);
  }
  const analise = esquemaChamado.safeParse(corpo);
  if (!analise.success) return respostaJson({ ok: false, erros: errosDe(analise.error) }, 422);
  if (analise.data.site) return respostaJson({ ok: true, protocolo: "—" });

  const cabecalho = req.headers.get("idempotency-key");
  const chave = z.uuid().optional().safeParse(cabecalho ?? undefined);
  if (!chave.success) return respostaJson({ ok: false, erro: "Identificador de envio inválido." }, 422);
  const chaveAbertura = chave.data?.toLowerCase();
  const integrado = omnisystemAtivo();
  const documento = documentoOmnisystem(z.object({ documento: z.unknown() }).safeParse(corpo).data?.documento);
  if (integrado && !documento) return respostaJson({ ok: false, erros: { documento: "Informe um CPF ou CNPJ válido." } }, 422);
  if (integrado && !chaveAbertura) return respostaJson({ ok: false, erro: "Atualize a página e tente novamente." }, 422);

  try {
    const documentoHash = documento && chaveAbertura ? identificarDocumentoOmnisystem(documento, chaveAbertura) : undefined;
    let chamado = chaveAbertura ? await localizarAberturaChamado(analise.data, chaveAbertura, documentoHash) : null;
    if (!chamado) {
      if (await excedeuLimiteDiarioChamado(db, ip, analise.data.email)) {
        return respostaJson({
          ok: false,
          erro: "Limite diário de abertura de chamados atingido. Se for urgente, ligue para (53) 3027-2698.",
        }, 429);
      }
      if (integrado && documento && documentoHash) {
        const cliente = await consultarClienteOmnisystem(documento, analise.data.email).catch(() => null);
        chamado = cliente
          ? await abrirChamado(analise.data, chaveAbertura, ip, {
              clienteId: cliente.id,
              documentoHash,
              emailVerificado: cliente.emailVerificado,
            })
          : await abrirChamado(analise.data, chaveAbertura, ip);
      } else {
        chamado = await abrirChamado(analise.data, chaveAbertura, ip);
      }
    }
    after(async () => { await processarAviso(enviarAviso, chamado.chaveAviso); });
    if (!integrado) return respostaJson({ ok: true, protocolo: chamado.protocolo });
    return respostaJson({ ok: true, protocolo: chamado.protocolo, integracao: "triagem" }, 202);
  } catch (erro) {
    if (erro instanceof ErroChamado) return respostaJson({ ok: false, erro: erro.message }, erro.status);
    console.error("[corz] Não foi possível gravar a abertura de um chamado.");
    return respostaJson({
      ok: false,
      erro: "Não foi possível confirmar a abertura. Tente novamente ou, se for urgente, ligue para (53) 3027-2698.",
    }, 503);
  }
}
