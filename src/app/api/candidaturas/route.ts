import { after } from "next/server";
import { z } from "zod";
import { gravarCandidatura, LIMITE_CURRICULO, tipoCurriculo } from "@/lib/candidaturas";
import { enviarAviso } from "@/lib/email";
import { processarAviso } from "@/lib/notificacoes";
import { ipDoCliente, limitar, respostaJson, mesmaOrigem } from "@/lib/requisicao";
import { esquemaCandidatura, errosDe } from "@/lib/validacao";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LIMITE_REQUISICAO = LIMITE_CURRICULO + 64 * 1024;
class RequisicaoGrande extends Error {}

async function lerMultipart(req: Request) {
  if (Number(req.headers.get("content-length")) > LIMITE_REQUISICAO) throw new RequisicaoGrande();
  let lidos = 0;
  const corpo = req.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(dados, controle) {
      lidos += dados.byteLength;
      if (lidos > LIMITE_REQUISICAO) throw new RequisicaoGrande();
      controle.enqueue(dados);
    },
  }));
  return new Response(corpo, { headers: { "Content-Type": req.headers.get("content-type") ?? "" } }).formData();
}

export async function POST(req: Request) {
  if (!await mesmaOrigem(req)) return respostaJson({ ok: false, erro: "Origem não autorizada." }, 403);
  const ip = await ipDoCliente();
  if (!limitar(`candidatura:${ip}`, { limite: 8, janelaMs: 10 * 60_000 }).permitido) {
    return respostaJson({ ok: false, erro: "Muitos envios seguidos. Tente novamente em alguns minutos." }, 429);
  }
  const chave = z.uuid().safeParse(req.headers.get("idempotency-key"));
  if (!chave.success) return respostaJson({ ok: false, erro: "Envio sem identificação válida." }, 422);

  let formulario: FormData;
  try {
    formulario = await lerMultipart(req);
  } catch (erro) {
    if (erro instanceof RequisicaoGrande) return respostaJson({ ok: false, erros: { curriculo: "O arquivo passa de 5 MB." } }, 413);
    return respostaJson({ ok: false, erro: "Requisição inválida." }, 400);
  }
  const campos = Object.fromEntries([...formulario.entries()].filter(([, valor]) => typeof valor === "string"));
  const dados = esquemaCandidatura.safeParse(campos);
  if (!dados.success) return respostaJson({ ok: false, erros: errosDe(dados.error) }, 422);
  const curriculo = formulario.get("curriculo");
  if (!(curriculo instanceof File) || !curriculo.size) {
    return respostaJson({ ok: false, erros: { curriculo: "Anexe seu currículo." } }, 422);
  }
  if (curriculo.size > LIMITE_CURRICULO) {
    return respostaJson({ ok: false, erros: { curriculo: "O arquivo passa de 5 MB." } }, 413);
  }
  const conteudo = Buffer.from(await curriculo.arrayBuffer());
  const extensao = tipoCurriculo(curriculo.name, curriculo.type, conteudo);
  if (!extensao) return respostaJson({ ok: false, erros: { curriculo: "Envie um currículo válido em PDF, DOC ou DOCX." } }, 422);

  try {
    const salvo = await gravarCandidatura({ chave: chave.data.toLowerCase(), dados: dados.data, conteudo, extensao });
    if (!salvo.id) return respostaJson({ ok: false, erro: "Este envio foi registrado com outros dados." }, 409);
    if (salvo.aviso) {
      const aviso = salvo.aviso;
      after(async () => { await processarAviso(enviarAviso, aviso); });
    }
    return respostaJson({ ok: true, id: salvo.id });
  } catch {
    return respostaJson({ ok: false, erro: "Não foi possível confirmar a candidatura. Tente novamente com os mesmos dados." }, 503);
  }
}
