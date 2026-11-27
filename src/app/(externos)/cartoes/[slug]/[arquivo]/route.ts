import { origensPublicas } from "@/lib/dominios";
import { buscarCartaoPublico, fotoCartao, gerarQrCartao, gerarVCard, ROBOTS_CARTAO, urlCartao } from "@/lib/cartoes";

type Contexto = { params: Promise<{ slug: string; arquivo: string }> };

export async function GET(_req: Request, { params }: Contexto) {
  const { slug, arquivo } = await params;
  const headers = new Headers({ "Cache-Control": "no-store", "X-Robots-Tag": ROBOTS_CARTAO });
  if (!["qr.svg", "qr.png", "vcard", "foto"].includes(arquivo)) return new Response(null, { status: 404, headers });
  const cartao = await buscarCartaoPublico(slug);
  if (!cartao?.publicado) return new Response(null, { status: 404, headers });
  if (!cartao.ativo) {
    headers.set("Location", origensPublicas().site.href);
    return new Response(null, { status: 307, headers });
  }
  const dados = cartao.publicado.dados;
  if (arquivo === "foto") {
    const foto = dados.fotoId ? await fotoCartao(dados.fotoId) : null;
    if (!foto) return new Response(null, { status: 404, headers });
    headers.set("Content-Type", foto.mime);
    return new Response(new Uint8Array(foto.bytes), { headers });
  }
  const url = urlCartao(slug);
  if (arquivo === "vcard") {
    if (!dados.exibirVcard) return new Response(null, { status: 404, headers });
    headers.set("Content-Type", "text/vcard; charset=utf-8");
    headers.set("Content-Disposition", 'attachment; filename="' + slug + '.vcf"');
    return new Response(gerarVCard(dados, url), { headers });
  }
  const svg = arquivo === "qr.svg";
  const qr = await gerarQrCartao(url, svg ? "svg" : "png");
  headers.set("Content-Type", svg ? "image/svg+xml" : "image/png");
  return new Response(typeof qr === "string" ? qr : new Uint8Array(qr), { headers });
}
