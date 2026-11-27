import { Envelope } from "@/components/sistema/primitivos";
import MaterialDownload from "@/components/blocos/MaterialDownload";
import { listarMateriaisPublicados } from "@/lib/materiais";
import { metadados } from "@/lib/seo";

export const dynamic = "force-dynamic";

const titulo = "Materiais para quem cuida de muitas unidades";
const descricao = "Guias, checklists e planilhas que a equipe da CORZ usa com clientes. Gratuitos, com um cadastro rápido.";
export const metadata = metadados({ titulo, descricao, caminho: "/materiais" });

export default async function CatalogoMateriais() {
  const materiais = await listarMateriaisPublicados();
  return (
    <>
      <header className="bg-tinta-950 pb-14 pt-28 text-branco sm:pb-20 sm:pt-36">
        <Envelope>
          <h1 className="max-w-[19ch] font-display text-4xl font-bold leading-none tracking-[-0.045em] sm:text-6xl">{titulo}</h1>
          <p className="mt-5 max-w-[58ch] text-base leading-relaxed text-branco/75 sm:text-lg">{descricao}</p>
        </Envelope>
      </header>
      <section aria-label="Catálogo de materiais" className="bg-papel-000 py-12 sm:py-16">
        <Envelope>
          {materiais.length ? (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {materiais.map((material) => <MaterialDownload key={material.id} material={material} variante="catalogo" />)}
            </div>
          ) : (
            <p className="text-tinta-900/65">Nenhum material disponível no momento.</p>
          )}
        </Envelope>
      </section>
    </>
  );
}
