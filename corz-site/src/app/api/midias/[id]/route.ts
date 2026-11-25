import { buscarMidia, lerMidia } from "@/lib/midias";
import { respostaJson } from "@/lib/requisicao";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const midia = await buscarMidia(id);
  if (!midia || midia.visibilidade !== "publica" || !midia.url) return respostaJson({ ok: false }, 404);
  try {
    return new Response(new Uint8Array(await lerMidia(midia)), {
      headers: {
        "Content-Type": midia.mime,
        "Content-Length": String(midia.tamanho),
        "Cache-Control": "public, max-age=86400, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return respostaJson({ ok: false }, 404);
  }
}
