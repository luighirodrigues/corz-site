import { sessaoAtual } from "@/lib/auth";
import { temPermissao } from "@/lib/admin/permissoes";
import { buscarCartao, esquemaSlugCartao, gerarQrCartao, gerarVCard, ROBOTS_CARTAO, urlCartao } from "@/lib/cartoes";
import { gerarZipCartao } from "@/lib/cartao-zip";
import { respostaJson } from "@/lib/requisicao";

type Contexto = { params: Promise<{ slug: string; arquivo: string }> };

export async function GET(req: Request, { params }: Contexto) {
  const sessao = await sessaoAtual();
  if (!sessao) return respostaJson({ ok: false }, 401);
  if (!temPermissao(sessao.cargo, "cartoes:gerenciar")) return respostaJson({ ok: false }, 403);
  const { slug, arquivo } = await params;
  if (!esquemaSlugCartao.safeParse(slug).success || !["qr.svg", "qr.png", "contato.vcf", "cartao.zip"].includes(arquivo)) {
    return respostaJson({ ok: false }, 404);
  }
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": ROBOTS_CARTAO,
    "Content-Disposition": 'attachment; filename="' + slug + "-" + arquivo + '"',
  });
  const url = urlCartao(slug);
  if (arquivo === "qr.svg" || arquivo === "qr.png") {
    const svg = arquivo === "qr.svg";
    if (svg && new URL(req.url).searchParams.has("previa")) headers.delete("Content-Disposition");
    headers.set("Content-Type", svg ? "image/svg+xml" : "image/png");
    const qr = await gerarQrCartao(url, svg ? "svg" : "png");
    return new Response(typeof qr === "string" ? qr : new Uint8Array(qr), { headers });
  }
  const cartao = await buscarCartao(slug);
  if (!cartao) return respostaJson({ ok: false }, 404);
  if (arquivo === "contato.vcf") {
    headers.set("Content-Type", "text/vcard; charset=utf-8");
    return new Response(gerarVCard(cartao.rascunho, url), { headers });
  }
  headers.set("Content-Type", "application/zip");
  return new Response(new Uint8Array(await gerarZipCartao(slug, cartao.rascunho)), { headers });
}
