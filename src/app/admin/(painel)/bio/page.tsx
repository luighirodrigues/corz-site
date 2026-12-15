import { exigirPermissao } from "@/lib/auth";
import { lerRascunhoBio } from "@/lib/bio";
import { CAMINHO_BIO, origensPublicas } from "@/lib/dominios";
import EditorBio from "./editor";

export const dynamic = "force-dynamic";
export const metadata = { title: "Link da bio" };

export default async function AdminBio() {
  await exigirPermissao("bio:editar");
  const inicial = await lerRascunhoBio();

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-3xl font-bold">Link da bio</h1>
          <p className="mt-1 text-sm text-[#535678]">Salve as alterações no rascunho e publique quando estiver pronto.</p>
        </div>
        <a href={new URL(CAMINHO_BIO, origensPublicas().site).href} target="_blank" rel="noreferrer" className="text-sm text-aco underline underline-offset-4">Abrir bio publicada</a>
      </header>
      <EditorBio inicial={inicial} />
    </div>
  );
}
