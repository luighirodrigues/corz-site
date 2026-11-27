import { ErroAcesso } from "@/lib/admin/dados-acesso";
import { temPermissao } from "@/lib/admin/permissoes";
import { auditar, conferirCsrf, exigirTotpAtual, sessaoAtual } from "@/lib/auth";
import { csvSeguro } from "@/lib/csv";
import { buscarLeads, lerFiltrosLeads } from "@/lib/leads";
import { ipDoCliente, respostaJson } from "@/lib/requisicao";

export async function GET() {
  const sessao = await sessaoAtual();
  if (!sessao) return respostaJson({ ok: false }, 401);
  if (!temPermissao(sessao.cargo, "leads:exportar")) return respostaJson({ ok: false }, 403);
  return respostaJson({ ok: false, erro: "Confirme com o código do autenticador para exportar." }, 405);
}

export async function POST(req: Request) {
  const sessao = await sessaoAtual();
  if (!sessao) return respostaJson({ ok: false }, 401);
  if (!temPermissao(sessao.cargo, "leads:exportar") || !(await conferirCsrf(req))) {
    return respostaJson({ ok: false }, 403);
  }

  const corpo = await req.json().catch(() => null) as { q?: unknown; origem?: unknown; codigo?: unknown } | null;
  try {
    await exigirTotpAtual(sessao, corpo?.codigo, await ipDoCliente());
  } catch (erro) {
    if (erro instanceof ErroAcesso) return respostaJson({ ok: false, erro: erro.message }, erro.status);
    throw erro;
  }

  const filtros = lerFiltrosLeads({ q: corpo?.q, origem: corpo?.origem });
  const leads = await buscarLeads(filtros, 10_001);
  if (leads.length > 10_000) {
    return respostaJson({ ok: false, erro: "Refine os filtros para exportar até 10.000 leads por vez." }, 422);
  }

  await auditar({
    usuarioId: sessao.usuarioId,
    acao: "exportar_leads",
    entidade: "lead",
    detalhe: { q: filtros.q || null, origem: filtros.origem || null, quantidade: leads.length },
  });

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
