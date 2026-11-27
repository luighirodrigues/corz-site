import { consultarAuditoria, filtrosAuditoria } from "@/lib/admin/consulta-auditoria";
import { temPermissao } from "@/lib/admin/permissoes";
import { auditar, sessaoAtual } from "@/lib/auth";
import { csvSeguro } from "@/lib/csv";
import { respostaJson } from "@/lib/requisicao";

export async function GET(req: Request) {
  const sessao = await sessaoAtual();
  if (!sessao) return respostaJson({ ok: false }, 401);
  if (!temPermissao(sessao.cargo, "seguranca:gerenciar")) return respostaJson({ ok: false }, 403);

  const { searchParams } = new URL(req.url);
  const filtros = filtrosAuditoria({ usuarioId: searchParams.get("usuarioId"), acao: searchParams.get("acao") });
  const eventos = await consultarAuditoria(filtros, 10_001);
  if (eventos.length > 10_000) {
    return respostaJson({ ok: false, erro: "Refine os filtros para exportar até 10.000 eventos por vez." }, 422);
  }
  await auditar({
    usuarioId: sessao.usuarioId,
    acao: "exportar_auditoria",
    entidade: "auditoria",
    detalhe: {
      usuarioId: filtros.usuarioId || null,
      acao: filtros.acao || null,
      quantidade: eventos.length,
    },
  });
  return new Response(csvSeguro([
    ["Data", "Pessoa", "Ação", "Entidade", "Identificador"],
    ...eventos.map((evento) => [evento.criadoEm, evento.autor, evento.acao, evento.entidade, evento.entidadeId]),
  ]), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="corz-auditoria.csv"',
      "Cache-Control": "no-store",
    },
  });
}
