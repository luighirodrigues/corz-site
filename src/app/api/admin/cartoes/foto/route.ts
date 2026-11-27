import { z } from "zod";
import { conferirCsrf, sessaoAtual } from "@/lib/auth";
import { temPermissao } from "@/lib/admin/permissoes";
import { fotoCartao } from "@/lib/cartoes";
import { cadastrarMidia, LIMITE_MIDIA } from "@/lib/midias";
import { respostaJson } from "@/lib/requisicao";

export async function POST(req: Request) {
  const sessao = await sessaoAtual();
  if (!sessao) return respostaJson({ ok: false, erro: "Não autenticado." }, 401);
  if (!temPermissao(sessao.cargo, "cartoes:gerenciar") || !(await conferirCsrf(req))) {
    return respostaJson({ ok: false, erro: "Acesso negado." }, 403);
  }
  const tamanho = Number(req.headers.get("content-length"));
  if (tamanho > LIMITE_MIDIA) return respostaJson({ ok: false, erro: "Envie uma imagem de até 15 MB." }, 413);
  if (!["image/jpeg", "image/png", "image/webp"].includes(req.headers.get("content-type") || "")) {
    return respostaJson({ ok: false, erro: "Envie uma imagem JPEG, PNG ou WebP." }, 415);
  }
  if (!req.body) return respostaJson({ ok: false, erro: "Selecione uma imagem." }, 422);
  const fluxo = req.body.getReader();
  const partes: Uint8Array[] = [];
  let lidos = 0;
  while (true) {
    const { value, done } = await fluxo.read();
    if (done) break;
    lidos += value.byteLength;
    if (lidos > LIMITE_MIDIA) {
      await fluxo.cancel().catch(() => {});
      return respostaJson({ ok: false, erro: "Envie uma imagem de até 15 MB." }, 413);
    }
    partes.push(value);
  }
  try {
    const foto = await cadastrarMidia({
      bytes: Buffer.concat(partes), nome: "foto-cartao", visibilidade: "publica",
      usuarioId: sessao.usuarioId, publicarUrl: false,
    });
    return respostaJson({ ok: true, id: foto.id }, 201);
  } catch {
    return respostaJson({ ok: false, erro: "Não foi possível cadastrar a imagem. Verifique o arquivo e tente novamente." }, 422);
  }
}

export async function GET(req: Request) {
  const sessao = await sessaoAtual();
  if (!sessao) return respostaJson({ ok: false }, 401);
  if (!temPermissao(sessao.cargo, "cartoes:gerenciar")) return respostaJson({ ok: false }, 403);
  const id = z.uuid().safeParse(new URL(req.url).searchParams.get("id"));
  const foto = id.success ? await fotoCartao(id.data) : null;
  if (!foto) return respostaJson({ ok: false }, 404);
  return new Response(new Uint8Array(foto.bytes), { headers: { "Content-Type": foto.mime, "Cache-Control": "no-store" } });
}
