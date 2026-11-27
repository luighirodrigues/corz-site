import { CARGOS, CARGO_NOMES, PERMISSOES, temPermissao } from "@/lib/admin/permissoes";
import { exigirPermissao } from "@/lib/auth";

export const metadata = { title: "Cargos e permissões" };

export default async function Cargos() {
  await exigirPermissao("usuarios:gerenciar");
  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-bold">Cargos e permissões</h1>
      <div className="overflow-x-auto rounded-xl border border-[#dadcec] bg-white">
        <table className="w-full divide-y divide-[#dadcec] text-left text-sm">
          <thead className="bg-[#eeeff8]">
            <tr>
              <th scope="col" className="px-4 py-3">Permissão</th>
              {CARGOS.map((cargo) => <th key={cargo} scope="col" className="px-4 py-3">{CARGO_NOMES[cargo]}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#dadcec]">
            {Object.entries(PERMISSOES).map(([permissao, nome]) => (
              <tr key={permissao}>
                <th scope="row" className="px-4 py-3 font-medium">{nome}</th>
                {CARGOS.map((cargo) => (
                  <td key={cargo} className="px-4 py-3">{temPermissao(cargo, permissao) ? "Sim" : "—"}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
