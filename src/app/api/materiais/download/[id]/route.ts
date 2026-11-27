import { resgatarMaterial } from "@/lib/materiais";

export const runtime = "nodejs";

const protecao = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const token = new URL(req.url).searchParams.get("token");
  if (!token) return new Response(null, { status: 404, headers: protecao });

  try {
    const arquivo = await resgatarMaterial(id, token);
    if (!arquivo) return new Response(null, { status: 404, headers: protecao });
    const nome = arquivo.nome.replace(/[^a-zA-Z0-9_.-]/g, "_");
    return new Response(new Uint8Array(arquivo.bytes), {
      headers: {
        ...protecao,
        "Content-Type": "application/pdf",
        "Content-Length": String(arquivo.bytes.length),
        "Content-Disposition": `attachment; filename="${nome}"`,
      },
    });
  } catch {
    return new Response(null, { status: 503, headers: protecao });
  }
}
