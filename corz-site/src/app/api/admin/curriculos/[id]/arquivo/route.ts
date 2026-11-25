import { createHash } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { db, esquema } from "@/db";
import { temPermissao } from "@/lib/admin/permissoes";
import { auditar, sessaoAtual } from "@/lib/auth";
import { validarLinkCurriculo } from "@/lib/candidaturas";
import { respostaJson } from "@/lib/requisicao";
import { arquivoSftp } from "@/lib/sftp";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const sessao = await sessaoAtual();
  if (!sessao) return respostaJson({ ok: false }, 401);
  if (!temPermissao(sessao.cargo, "curriculos:ver")) return respostaJson({ ok: false }, 403);
  const { id } = await params;
  if (!validarLinkCurriculo(id, sessao.sessaoId, new URL(req.url).searchParams)) {
    return respostaJson({ ok: false, erro: "Link inválido ou expirado." }, 403);
  }
  const candidatura = esquema.candidaturas;
  const arquivo = esquema.curriculosArquivos;
  const [info] = await db.select().from(arquivo)
    .innerJoin(candidatura, eq(candidatura.id, arquivo.candidaturaId))
    .where(and(eq(candidatura.id, id), inArray(candidatura.estado, ["confirmada", "arquivada"])));
  if (!info) return respostaJson({ ok: false }, 404);
  const { referenciaSftp, tamanho, tipo, extensao, sha256 } = info.curriculos_arquivos;
  try {
    const bytes = await arquivoSftp.ler(referenciaSftp, tamanho);
    if (createHash("sha256").update(bytes).digest("hex") !== sha256) {
      return respostaJson({ ok: false, erro: "Não foi possível verificar a integridade do arquivo." }, 503);
    }
    await auditar({ usuarioId: sessao.usuarioId, acao: "abrir_curriculo", entidade: "candidatura", entidadeId: id });
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": tipo,
        "Content-Disposition": `attachment; filename="curriculo.${extensao}"`,
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      },
    });
  } catch {
    return respostaJson({ ok: false, erro: "Arquivo temporariamente indisponível." }, 503);
  }
}

export function HEAD() {
  return new Response(null, { status: 405, headers: { Allow: "GET", "Cache-Control": "no-store" } });
}
