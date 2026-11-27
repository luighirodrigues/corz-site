import Link from "next/link";
import { exigirPermissao } from "@/lib/auth";
import { listarCartoes, statusCartao, urlCartao } from "@/lib/cartoes";

export const metadata = { title: "Cartões digitais" };
export const dynamic = "force-dynamic";

export default async function AdminCartoes({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  await exigirPermissao("cartoes:gerenciar");
  const { q, status } = await searchParams;
  const consulta = typeof q === "string" ? q.trim() : "";
  const normalizar = (valor: string) => valor.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
  const cartoes = (await listarCartoes()).filter((cartao) =>
    (!status || statusCartao(cartao) === status) &&
    normalizar(cartao.rascunho.nome + " " + urlCartao(cartao.slug)).includes(normalizar(consulta)),
  );

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold">Cartões digitais</h1>
          <p className="mt-1 text-sm text-[#535678]">Edite os dados de contato, publique cartões e baixe o QR code para impressão.</p>
        </div>
        <Link href="/admin/cartoes/novo" className="rounded-lg bg-aco px-4 py-2.5 text-sm font-semibold text-white">Novo cartão</Link>
      </header>
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <form className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-4">
          <input type="search" name="q" aria-label="Nome ou endereço" placeholder="Nome ou endereço" defaultValue={consulta}
            className="min-w-0 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <select name="status" aria-label="Status" defaultValue={typeof status === "string" ? status : ""}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">Todos os status</option>
            <option>Publicado</option><option>Rascunho</option><option>Desativado</option>
          </select>
          <button type="submit" className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold">Filtrar</button>
        </form>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-[#535678]"><tr><th scope="col" className="p-4">Pessoa</th>
              <th scope="col" className="p-4">Endereço</th><th scope="col" className="p-4">Status</th><th scope="col" className="p-4"><span className="sr-only">Ações</span></th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {cartoes.map((cartao) => (
                <tr key={cartao.slug}>
                  <td className="p-4"><strong>{cartao.rascunho.nome}</strong>{cartao.rascunho.cargo && <p className="text-[#535678]">{cartao.rascunho.cargo}</p>}</td>
                  <td className="p-4">{cartao.publicado ? <a className="underline underline-offset-4" href={urlCartao(cartao.slug)} target="_blank" rel="noreferrer">{urlCartao(cartao.slug)}</a> : urlCartao(cartao.slug)}</td>
                  <td className="p-4"><span className={"rounded-full px-2.5 py-1 text-xs font-semibold " + (cartao.ativo ? "bg-green-50 text-green-800" : "bg-slate-100 text-slate-700")}>{statusCartao(cartao)}</span></td>
                  <td className="p-4"><Link href={"/admin/cartoes/" + cartao.slug} aria-label={"Editar cartão de " + cartao.rascunho.nome} className="font-semibold text-aco hover:underline">Editar</Link></td>
                </tr>
              ))}
              {!cartoes.length && <tr><td colSpan={4} className="p-8 text-center text-[#535678]">Nenhum cartão encontrado.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
