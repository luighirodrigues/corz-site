import Link from "next/link";
import { and, desc, eq, ne } from "drizzle-orm";
import { db, esquema } from "@/db";
import { exigirPermissao } from "@/lib/auth";
import { formatarDataHora } from "@/lib/cliente";
import { AREAS_CANDIDATURA } from "@/lib/validacao";

export const metadata = { title: "Currículos" };

export default async function Curriculos({ searchParams }: { searchParams: Promise<{ area?: string }> }) {
  await exigirPermissao("curriculos:ver");
  const { area } = await searchParams;
  const filtro = AREAS_CANDIDATURA.find((opcao) => opcao === area) ?? "";
  const c = esquema.candidaturas;
  const registros = await db.select({
    id: c.id, nome: c.nome, area: c.area, estado: c.estado, criadoEm: c.criadoEm,
  }).from(c).where(and(ne(c.estado, "pendente"), filtro ? eq(c.area, filtro) : undefined))
    .orderBy(desc(c.criadoEm)).limit(200);

  return (
    <div className="space-y-6">
      <h1 className="font-display text-3xl font-bold">Currículos</h1>
      <form action="/admin/curriculos" className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm">
          Área
          <select name="area" defaultValue={filtro} className="rounded-md border border-[#dadcec] bg-white px-3 py-2">
            <option value="">Todas</option>
            {AREAS_CANDIDATURA.map((opcao) => <option key={opcao}>{opcao}</option>)}
          </select>
        </label>
        <button className="rounded-md bg-[#3f39bd] px-4 py-2 text-sm text-white">Filtrar</button>
      </form>
      <ul className="divide-y divide-[#dadcec] rounded-xl border border-[#dadcec] bg-white">
        {registros.map((registro) => (
          <li key={registro.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
            <div>
              <Link href={`/admin/curriculos/${registro.id}`} className="font-medium text-[#3f39bd] hover:underline">{registro.nome}</Link>
              <p className="text-sm text-[#535678]">{registro.area} · {formatarDataHora(registro.criadoEm)}</p>
            </div>
            <span className="text-sm text-[#535678]">{registro.estado === "confirmada" ? "Recebido" : registro.estado === "arquivada" ? "Arquivado" : "Exclusão pendente"}</span>
          </li>
        ))}
        {registros.length === 0 && <li className="px-5 py-4 text-sm text-[#535678]">Nenhum currículo encontrado.</li>}
      </ul>
    </div>
  );
}
