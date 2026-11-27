import { exigirPermissao } from "@/lib/auth";
import Link from "next/link";
import { formatarDataHora } from "@/lib/cliente";
import { buscarLeads, FILTROS_ORIGEM, lerFiltrosLeads, ORIGENS_LEADS } from "@/lib/leads";
import { temPermissao } from "@/lib/admin/permissoes";
import ExportarLeads from "./ExportarLeads";

export const dynamic = "force-dynamic";
export const metadata = { title: "Leads" };

const CORES: Record<string, string> = {
  CONTATO: "#3F39BD",
  DIAGNOSTICO: "#6993E3",
  SUPORTE: "#B44A5C",
  MATERIAL: "#3F39BD",
  CHECKLIST: "#3F39BD",
  NEWSLETTER: "#6993E3",
};

export default async function PaginaLeads({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; origem?: string }>;
}) {
  const sessao = await exigirPermissao("leads:ver");
  const filtros = lerFiltrosLeads(await searchParams);
  const leads = await buscarLeads(filtros, 200);

  return (
    <div className="space-y-8">
      <header>
        <h1 className="mt-3 font-display text-[2rem] font-bold leading-tight tracking-[-0.02em] text-tinta-900">
          Leads
        </h1>
      </header>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <form className="flex flex-wrap items-end gap-3" action="/admin/leads">
          <label className="grid gap-1 text-sm">
            Buscar lead
            <input name="q" defaultValue={filtros.q} maxLength={120} className="rounded-md border border-petroleo/20 bg-white px-3 py-2" />
          </label>
          <label className="grid gap-1 text-sm">
            Origem
            <select name="origem" defaultValue={filtros.origem} className="rounded-md border border-petroleo/20 bg-white px-3 py-2">
              <option value="">Todas</option>
              {FILTROS_ORIGEM.map((origem) => <option key={origem} value={origem}>{ORIGENS_LEADS[origem]}</option>)}
            </select>
          </label>
          <button className="rounded-md bg-[#3f39bd] px-4 py-2 text-sm text-white">Filtrar</button>
        </form>
        {temPermissao(sessao.cargo, "leads:exportar") && (
          <ExportarLeads q={filtros.q} origem={filtros.origem} />
        )}
      </div>

      {leads.length === 0 ? (
        <div className="rounded-[10px] border border-dashed border-petroleo/22 bg-branco px-8 py-16 text-center text-[0.9375rem] text-tinta-900/50">
          Nenhum lead encontrado.
        </div>
      ) : (
        <ul className="space-y-px overflow-hidden rounded-[10px] border border-petroleo/14 bg-petroleo/12">
          {leads.map((lead) => (
            <li id={lead.id} key={lead.id} className="bg-branco">
              <details className="group">
                <summary className="flex cursor-pointer flex-wrap items-center gap-x-5 gap-y-2 px-6 py-4 transition-colors hover:bg-papel-050">
                  <span
                    aria-hidden
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ background: CORES[lead.origem] ?? "#0C0A41" }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.9375rem] font-medium text-tinta-900">
                      {lead.nome}
                      {lead.empresa && (
                        <span className="font-normal text-tinta-900/50">
                          {" "}· {lead.empresa}
                        </span>
                      )}
                    </span>
                    <span className="block truncate text-[0.75rem] text-tinta-900/45">
                      {lead.email}
                      {lead.telefone && ` · ${lead.telefone}`}
                    </span>
                  </span>
                  <span className="rounded-[6px] border border-petroleo/16 px-2 py-0.5 font-mono text-[0.625rem] tracking-[0.06em] text-tinta-900/55">
                    {lead.origem === "SUPORTE" ? "Suporte" : ORIGENS_LEADS[lead.origem]}
                  </span>
                  <span className="w-40 shrink-0 text-right font-mono text-[0.6875rem] text-tinta-900/45">
                    {formatarDataHora(lead.criadoEm)}
                  </span>
                </summary>

                <div className="border-t border-petroleo/10 bg-papel-050 px-6 py-5">
                  <Link href={`/admin/leads/${lead.id}`} className="mb-4 inline-block text-sm font-medium text-[#3f39bd] hover:underline">
                    Abrir detalhes
                  </Link>
                  <dl className="grid gap-4 sm:grid-cols-3">
                    {lead.interesse && (
                      <div>
                        <dt className="rotulo text-petroleo/45">Interesse</dt>
                        <dd className="mt-1 text-[0.875rem] text-tinta-900">
                          {lead.interesse}
                        </dd>
                      </div>
                    )}
                    {lead.pagina && (
                      <div>
                        <dt className="rotulo text-petroleo/45">Página</dt>
                        <dd className="mt-1 font-mono text-[0.75rem] text-tinta-900">
                          {lead.pagina}
                        </dd>
                      </div>
                    )}
                    {lead.utm ? (
                      <div>
                        <dt className="rotulo text-petroleo/45">Campanha</dt>
                        <dd className="mt-1 font-mono text-[0.75rem] text-tinta-900">
                          {Object.entries(lead.utm as Record<string, string>)
                            .map(([k, v]) => `${k.replace("utm_", "")}=${v}`)
                            .join(" · ")}
                        </dd>
                      </div>
                    ) : null}
                    {lead.unidades && <div><dt className="rotulo text-petroleo/45">Unidades</dt><dd>{lead.unidades}</dd></div>}
                    {lead.aceiteEm && <div><dt className="rotulo text-petroleo/45">Aceite</dt><dd>{formatarDataHora(lead.aceiteEm)}</dd></div>}
                  </dl>

                  {lead.mensagem && (
                    <p className="mt-5 max-w-[70ch] whitespace-pre-wrap border-l-2 border-petroleo/25 pl-4 text-[0.9375rem] leading-relaxed text-tinta-900/78">
                      {lead.mensagem}
                    </p>
                  )}

                  <div className="mt-5 flex flex-wrap gap-4">
                    <a
                      href={`mailto:${lead.email}`}
                      className="text-[0.875rem] font-semibold text-[#3F39BD]"
                    >
                      Responder por e-mail →
                    </a>
                    {lead.telefone && (
                      <a
                        href={`https://wa.me/${lead.telefone.replace(/\D/g, "")}`}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[0.875rem] font-semibold text-[#3F39BD]"
                      >
                        Abrir WhatsApp →
                      </a>
                    )}
                  </div>
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
