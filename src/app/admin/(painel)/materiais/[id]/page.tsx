import Link from "next/link";
import { notFound } from "next/navigation";
import { exigirPermissao } from "@/lib/auth";
import { buscarMaterialAdmin, listarArtigosParaMateriais } from "@/lib/materiais";
import { buscarMidia } from "@/lib/midias";
import EditorMaterial from "./editor";

export const metadata = { title: "Editor de material" };

export default async function AdminMaterial({ params }: { params: Promise<{ id: string }> }) {
  await exigirPermissao("materiais:gerenciar");
  const { id } = await params;
  const [material, artigos] = await Promise.all([
    id === "novo" ? null : buscarMaterialAdmin(id),
    listarArtigosParaMateriais(),
  ]);
  if (id !== "novo" && !material) notFound();

  const [arquivo, capa] = await Promise.all([
    material?.arquivoId ? buscarMidia(material.arquivoId) : null,
    material?.capaId ? buscarMidia(material.capaId) : null,
  ]);
  const inicial = material && {
    id: material.id,
    slug: material.slug,
    titulo: material.titulo,
    descricao: material.descricao,
    tipo: material.tipo,
    paginas: material.paginas,
    status: material.status,
    telefoneObrigatorio: material.telefoneObrigatorio,
    arquivo: arquivo?.nome,
    capa: capa?.url,
  };
  return (
    <div className="space-y-6">
      <header>
        <Link href="/admin/materiais" className="text-sm text-[#3f39bd] hover:underline">Voltar para materiais</Link>
        <h1 className="mt-2 font-display text-3xl font-bold">{material?.titulo ?? "Novo material"}</h1>
      </header>
      <EditorMaterial key={id} inicial={inicial} artigos={artigos} />
    </div>
  );
}
