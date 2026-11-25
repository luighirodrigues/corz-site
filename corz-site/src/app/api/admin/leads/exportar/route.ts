import { sessaoAtual } from "@/lib/auth";
import { temPermissao } from "@/lib/admin/permissoes";
import { csvSeguro } from "@/lib/csv";
import { buscarLeads, lerFiltrosLeads } from "@/lib/leads";
import { respostaJson } from "@/lib/requisicao";

export async function GET(req: Request) {
  const sessao = await sessaoAtual();
  if (!sessao) return respostaJson({ ok: false }, 401);
  if (!temPermissao(sessao.cargo, "leads:exportar")) return respostaJson({ ok: false }, 403);

  const { searchParams } = new URL(req.url);
  const filtros = lerFiltrosLeads({ q: searchParams.get("q"), origem: searchParams.get("origem") });
  const leads = await buscarLeads(filtros, 10_001);
  if (leads.length > 10_000) {
    return respostaJson({ ok: false, erro: "Refine os filtros para exportar até 10.000 leads por vez." }, 422);
  }

  return new Response(csvSeguro([
    ["Recebido em", "Origem", "Nome", "E-mail", "Empresa", "Cargo", "Telefone", "Unidades", "Material", "Página", "Aceite", "Campanha"],
    ...leads.map((lead) => [
      lead.criadoEm, lead.origem, lead.nome, lead.email, lead.empresa, lead.cargo,
      lead.telefone, lead.unidades, lead.interesse, lead.pagina, lead.aceiteEm,
      lead.utm ? JSON.stringify(lead.utm) : null,
    ]),
  ]), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="corz-leads.csv"',
      "Cache-Control": "no-store",
    },
  });
}
