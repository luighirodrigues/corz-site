import Link from "next/link";
import { and, count, desc, eq, gte, ne, sql } from "drizzle-orm";
import { db, esquema } from "@/db";
import { CARGO_NOMES, temPermissao, type Permissao } from "@/lib/admin/permissoes";
import { exigirSessao } from "@/lib/auth";
import { formatarDataHora } from "@/lib/cliente";
import { CRITICIDADE, resumoFilaChamados } from "@/lib/chamados";

export const dynamic = "force-dynamic";
export const metadata = { title: "Início" };

async function resumoBlog() {
  const [agendados, artigos] = await Promise.all([
    db.select({ total: count() }).from(esquema.artigos).where(eq(esquema.artigos.status, "AGENDADO")),
    db.select({
      id: esquema.artigos.id,
      titulo: esquema.artigos.titulo,
      status: esquema.artigos.status,
    }).from(esquema.artigos).orderBy(desc(esquema.artigos.atualizadoEm)).limit(5),
  ]);
  return { total: agendados[0]?.total ?? 0, artigos };
}

async function resumoLeads() {
  const semana = new Date(Date.now() - 7 * 24 * 60 * 60 * 1_000);
  const [ultimos7Dias, leads] = await Promise.all([
    db.select({ total: count() }).from(esquema.leads).where(and(
      ne(esquema.leads.origem, "SUPORTE"),
      gte(esquema.leads.criadoEm, semana),
    )),
    db.select({
      id: esquema.leads.id,
      nome: esquema.leads.nome,
      empresa: esquema.leads.empresa,
      origem: esquema.leads.origem,
      criadoEm: esquema.leads.criadoEm,
    }).from(esquema.leads).where(ne(esquema.leads.origem, "SUPORTE"))
      .orderBy(desc(esquema.leads.criadoEm)).limit(5),
  ]);
  return { total: ultimos7Dias[0]?.total ?? 0, leads };
}

const CARTAO = "rounded-xl border border-[#dadcec] bg-white";
const LINK = "font-medium text-[#3f39bd] hover:underline";

function Indicador({ href, titulo, total }: { href: string; titulo: string; total: number }) {
  return (
    <Link href={href} className={`${CARTAO} block p-5 hover:border-[#6993e3]`}>
      <span className="block text-sm text-[#535678]">{titulo}</span>
      <strong className="font-display text-3xl text-[#0c0a41]">{total}</strong>
    </Link>
  );
}

export default async function PainelInicio() {
  const { nome, cargo } = await exigirSessao();
  const ha = (permissao: Permissao) => temPermissao(cargo, permissao);
  const [blog, leads, chamados, materiais, curriculos] = await Promise.all([
    ha("blog:editar") ? resumoBlog() : null,
    ha("leads:ver") ? resumoLeads() : null,
    ha("chamados:ver") ? resumoFilaChamados() : null,
    ha("materiais:gerenciar") ? db.select({ total: count() }).from(esquema.leads).where(and(
      eq(esquema.leads.origem, "MATERIAL"),
      gte(esquema.leads.criadoEm, sql`now() - interval '30 days'`),
    )) : null,
    ha("curriculos:ver") ? db.select({ total: count() }).from(esquema.candidaturas).where(and(
      eq(esquema.candidaturas.estado, "confirmada"),
      gte(esquema.candidaturas.confirmadoEm, sql`now() - interval '7 days'`),
    )) : null,
  ]);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-3xl font-bold text-[#0c0a41]">Olá, {nome.split(" ")[0]}</h1>
        <p className="mt-2 text-[#535678]">Resumo das áreas do cargo <strong>{CARGO_NOMES[cargo]}</strong>.</p>
      </header>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {chamados && <Indicador href="/admin/chamados" titulo="Chamados abertos" total={chamados.total} />}
        {leads && <Indicador href="/admin/leads" titulo="Leads nos últimos 7 dias" total={leads.total} />}
        {materiais && <Indicador href="/admin/materiais" titulo="Downloads de material em 30 dias" total={materiais[0]?.total ?? 0} />}
        {blog && <Indicador href="/admin/artigos?status=AGENDADO" titulo="Artigos agendados" total={blog.total} />}
        {curriculos && <Indicador href="/admin/curriculos" titulo="Currículos nos últimos 7 dias" total={curriculos[0]?.total ?? 0} />}
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        {chamados && (
          <section className={CARTAO}>
            <header className="flex items-center justify-between gap-4 border-b border-[#dadcec] px-5 py-4">
              <h2 className="font-display font-bold">Chamados que pedem atenção</h2>
              <Link href="/admin/chamados" className={LINK}>Ver todos</Link>
            </header>
            {chamados.recentes.length ? (
              <ul className="divide-y divide-[#dadcec]">
                {chamados.recentes.map((chamado) => (
                  <li key={chamado.id} className="flex flex-wrap justify-between gap-2 px-5 py-3 text-sm">
                    <Link href={`/admin/chamados/${chamado.id}`} className={LINK}>{chamado.protocolo} · {chamado.empresa}</Link>
                    <span className="text-[#535678]">{CRITICIDADE[chamado.criticidade]}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="px-5 py-4 text-sm text-[#535678]">Nenhum chamado aberto.</p>}
          </section>
        )}
        {leads && (
          <section className={CARTAO}>
            <header className="flex items-center justify-between gap-4 border-b border-[#dadcec] px-5 py-4">
              <h2 className="font-display font-bold">Leads mais recentes</h2>
              <Link href="/admin/leads" className={LINK}>Ver todos</Link>
            </header>
            {leads.leads.length ? (
              <ul className="divide-y divide-[#dadcec]">
                {leads.leads.map((lead) => (
                  <li key={lead.id} className="flex flex-wrap justify-between gap-2 px-5 py-3">
                    <div>
                      <Link href={`/admin/leads/${lead.id}`} className={LINK}>{lead.nome}</Link>
                      <p className="text-sm text-[#535678]">{lead.empresa || "—"} · {lead.origem}</p>
                    </div>
                    <p className="text-xs text-[#535678]">{formatarDataHora(lead.criadoEm)}</p>
                  </li>
                ))}
              </ul>
            ) : <p className="px-5 py-4 text-sm text-[#535678]">Nenhum lead recebido.</p>}
          </section>
        )}
        {blog && (
          <section className={CARTAO}>
            <header className="flex items-center justify-between gap-4 border-b border-[#dadcec] px-5 py-4">
              <h2 className="font-display font-bold">Blog</h2>
              <Link href="/admin/artigos/novo" className={LINK}>Novo artigo</Link>
            </header>
            {blog.artigos.length ? (
              <ul className="divide-y divide-[#dadcec]">
                {blog.artigos.map((artigo) => (
                  <li key={artigo.id} className="flex flex-wrap justify-between gap-2 px-5 py-3">
                    <Link href={`/admin/artigos/${artigo.id}`} className={LINK}>{artigo.titulo}</Link>
                    <span className="text-sm text-[#535678]">{artigo.status}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="px-5 py-4 text-sm text-[#535678]">Nenhum artigo cadastrado.</p>}
          </section>
        )}
      </div>
    </div>
  );
}
