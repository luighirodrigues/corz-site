import Link from "next/link";
import { exigirPermissao } from "@/lib/auth";
import { CATEGORIA, CRITICIDADE, ROTULOS_STATUS, filtrosFilaChamados, listarChamados } from "@/lib/chamados";
import { formatarDataHora } from "@/lib/cliente";

export const metadata = { title: "Chamados de suporte" };

const campo = "rounded-md border border-petroleo/20 bg-white px-3 py-2";

export default async function FilaChamados({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sessao = await exigirPermissao("chamados:ver");
  const filtros = filtrosFilaChamados.parse(await searchParams);
  const fila = await listarChamados(filtros, sessao.usuarioId);

  return (
    <div className="space-y-7">
      <header>
        <h1 className="font-display text-[2rem] font-bold leading-tight text-tinta-900">Chamados de suporte</h1>
        <p className="mt-2 text-sm text-tinta-900/65">A prioridade segue a criticidade informada na abertura.</p>
      </header>
      <form className="flex flex-wrap items-end gap-3" action="/admin/chamados">
        <label className="grid gap-1 text-sm">Protocolo, empresa ou e-mail
          <input className={campo} name="q" maxLength={120} defaultValue={filtros.q} />
        </label>
        <label className="grid gap-1 text-sm">Status
          <select name="status" className={campo} defaultValue={filtros.status}>
            <option value="abertos">Em aberto</option>
            <option value="resolvido">Resolvidos</option>
            <option value="fechado">Fechados</option>
            <option value="todos">Todos</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm">Criticidade
          <select name="criticidade" className={campo} defaultValue={filtros.criticidade ?? ""}>
            <option value="">Todas</option>
            {Object.entries(CRITICIDADE).map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm">Responsável
          <select name="responsavel" className={campo} defaultValue={filtros.responsavel ?? ""}>
            <option value="">Todos</option>
            <option value="comigo">Comigo</option>
            <option value="sem">Sem responsável</option>
          </select>
        </label>
        <button className="rounded-md bg-[#3f39bd] px-4 py-2 text-sm text-white">Filtrar</button>
      </form>

      {fila.length === 0 ? <p className="rounded-lg border border-dashed border-petroleo/25 bg-white p-8 text-center text-sm">Nenhum chamado encontrado.</p> : (
        <div className="overflow-x-auto rounded-lg border border-petroleo/15 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-papel-050 text-tinta-900/65">
              <tr>
                {['Protocolo', 'Cliente', 'Criticidade', 'Status', 'Abertura', 'Responsável'].map((coluna) => (
                  <th key={coluna} scope="col" className="whitespace-nowrap px-4 py-3 font-medium">{coluna}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {fila.map(({ chamado, responsavel }) => (
                <tr key={chamado.id} className="border-t border-petroleo/12">
                  <td className="whitespace-nowrap px-4 py-3"><Link href={`/admin/chamados/${chamado.id}`} className="font-mono font-semibold text-[#3f39bd]">{chamado.protocolo}</Link></td>
                  <td className="px-4 py-3"><strong className="block">{chamado.empresa}{chamado.unidade ? ` · ${chamado.unidade}` : ""}</strong><span className="text-tinta-900/65">{CATEGORIA[chamado.categoria]}</span></td>
                  <td className={`whitespace-nowrap px-4 py-3 ${chamado.criticidade === "parada-total" ? "font-semibold text-negativo" : ""}`}>{CRITICIDADE[chamado.criticidade]}</td>
                  <td className="whitespace-nowrap px-4 py-3">{ROTULOS_STATUS[chamado.status]}</td>
                  <td className="whitespace-nowrap px-4 py-3">{formatarDataHora(chamado.criadoEm)}</td>
                  <td className="whitespace-nowrap px-4 py-3">{responsavel ?? "Sem responsável"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
