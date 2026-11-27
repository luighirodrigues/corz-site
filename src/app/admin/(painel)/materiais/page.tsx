import Link from "next/link";
import { STATUS_MATERIAIS } from "@/conteudo/materiais";
import { exigirPermissao } from "@/lib/auth";
import { listarMateriaisAdmin } from "@/lib/materiais";

export const metadata = { title: "Materiais para download" };

export default async function AdminMateriais() {
  await exigirPermissao("materiais:gerenciar");
  const materiais = await listarMateriaisAdmin();
  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold">Materiais para download</h1>
          <p className="mt-1 text-sm text-[#535678]">Gerencie os arquivos do catálogo e os materiais dos artigos.</p>
        </div>
        <Link href="/admin/materiais/novo" className="rounded-md bg-[#3f39bd] px-4 py-2 text-sm font-medium text-white">Novo material</Link>
      </header>
      {materiais.length ? (
        <div className="overflow-x-auto rounded-xl border border-[#ddddec] bg-white">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead className="bg-[#f4f4fa] text-[#535678]">
              <tr>
                <th scope="col" className="px-5 py-3 font-medium">Material</th>
                <th scope="col" className="px-5 py-3 font-medium">Formato</th>
                <th scope="col" className="px-5 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eeeef5]">
              {materiais.map((material) => (
                <tr key={material.id}>
                  <td className="px-5 py-4">
                    <Link href={`/admin/materiais/${material.id}`} className="font-medium text-[#3f39bd] hover:underline">
                      {material.titulo}
                    </Link>
                  </td>
                  <td className="px-5 py-4">{material.tipo} · {material.paginas} {material.paginas === 1 ? "página" : "páginas"}</td>
                  <td className="px-5 py-4">{STATUS_MATERIAIS[material.status]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="rounded-xl border border-[#ddddec] bg-white p-5 text-sm text-[#535678]">Nenhum material cadastrado.</p>
      )}
    </div>
  );
}
