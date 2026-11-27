import { db, esquema } from "@/db";
import { exigirPermissao } from "@/lib/auth";
import { temPermissao } from "@/lib/admin/permissoes";
import EditorArtigo from "@/components/admin/EditorArtigo";
import { listarOpcoesMateriais } from "@/lib/materiais";

export const dynamic = "force-dynamic";
export const metadata = { title: "Novo artigo" };

export default async function NovoArtigo() {
  const sessao = await exigirPermissao("blog:editar");

  const [categorias, materiais] = await Promise.all([db
    .select({ id: esquema.categorias.id, nome: esquema.categorias.nome })
    .from(esquema.categorias)
    .orderBy(esquema.categorias.ordem), listarOpcoesMateriais()]);

  return (
    <div className="space-y-8">
      <header>
        <span className="rotulo text-petroleo/45">Novo artigo</span>
      </header>
      <EditorArtigo
        categorias={categorias}
        materiais={materiais}
        podePublicar={temPermissao(sessao.cargo, "blog:publicar")}
      />
    </div>
  );
}
