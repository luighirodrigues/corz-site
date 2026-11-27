import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, esquema } from "@/db";
import { exigirPermissao } from "@/lib/auth";
import { temPermissao } from "@/lib/admin/permissoes";
import EditorArtigo from "@/components/admin/EditorArtigo";
import { formatarDataHora, paraCampoDataHora } from "@/lib/cliente";
import BotaoArquivar from "@/components/admin/BotaoArquivar";
import { listarOpcoesMateriais } from "@/lib/materiais";

export const dynamic = "force-dynamic";
export const metadata = { title: "Editar artigo" };

export default async function EditarArtigo({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const sessao = await exigirPermissao("blog:editar");
  const { id } = await params;

  const [artigo] = await db
    .select()
    .from(esquema.artigos)
    .where(eq(esquema.artigos.id, id))
    .limit(1);

  if (!artigo) notFound();

  const podePublicar = temPermissao(sessao.cargo, "blog:publicar");

  const [categorias, tags, materiais] = await Promise.all([
    db
      .select({ id: esquema.categorias.id, nome: esquema.categorias.nome })
      .from(esquema.categorias)
      .orderBy(esquema.categorias.ordem),
    db
      .select({ nome: esquema.tags.nome })
      .from(esquema.artigosTags)
      .innerJoin(esquema.tags, eq(esquema.artigosTags.tagId, esquema.tags.id))
      .where(eq(esquema.artigosTags.artigoId, id)),
    listarOpcoesMateriais(),
  ]);

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="rotulo text-petroleo/45">Editando</span>
          <p className="mt-2 font-mono text-[0.6875rem] text-tinta-900/45">
            Criado em {formatarDataHora(artigo.criadoEm)} · última alteração em{" "}
            {formatarDataHora(artigo.atualizadoEm)}
          </p>
        </div>
        {podePublicar && artigo.status !== "ARQUIVADO" && (
          <BotaoArquivar id={artigo.id} />
        )}
      </header>

      <EditorArtigo
        categorias={categorias}
        materiais={materiais}
        podePublicar={podePublicar}
        inicial={{
          id: artigo.id,
          titulo: artigo.titulo,
          slug: artigo.slug,
          subtitulo: artigo.subtitulo ?? "",
          resumo: artigo.resumo,
          conteudo: artigo.conteudo,
          respostaCurta: artigo.respostaCurta ?? "",
          status: artigo.status,
          materialId: artigo.materialId ?? "",
          agendadoPara: paraCampoDataHora(artigo.agendadoPara),
          capaUrl: artigo.capaUrl ?? "",
          capaAlt: artigo.capaAlt ?? "",
          categoriaId: artigo.categoriaId ?? "",
          tags: tags.map((t) => t.nome),
          destaque: artigo.destaque,
          seoTitulo: artigo.seoTitulo ?? "",
          seoDescricao: artigo.seoDescricao ?? "",
          seoImagem: artigo.seoImagem ?? "",
          canonical: artigo.canonical ?? "",
          noindex: artigo.noindex,
          faq: artigo.faq ?? [],
        }}
      />
    </div>
  );
}
