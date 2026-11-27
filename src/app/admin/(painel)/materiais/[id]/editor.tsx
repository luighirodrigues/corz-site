"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { STATUS_MATERIAIS, TIPOS_MATERIAIS } from "@/conteudo/materiais";
import { csrf } from "@/lib/cliente";

type MaterialEditavel = {
  id: string;
  slug: string;
  titulo: string;
  descricao: string;
  tipo: string;
  paginas: number;
  status: keyof typeof STATUS_MATERIAIS;
  telefoneObrigatorio: boolean;
  arquivo?: string;
  capa?: string;
};

const campo = "mt-1 w-full rounded-md border border-[#ddddec] bg-white px-3 py-2 text-sm text-[#07062c]";
const painel = "space-y-4 rounded-xl border border-[#ddddec] bg-white p-5 sm:p-6";
const subtitulo = "font-display text-lg font-bold";

export default function EditorMaterial({
  inicial,
  artigos,
}: {
  inicial: MaterialEditavel | null;
  artigos: { id: string; titulo: string; materialId: string | null }[];
}) {
  const router = useRouter();
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState<{ erro: boolean; texto: string } | null>(null);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (ocupado) return;
    const formulario = evento.currentTarget;
    const dados = new FormData(formulario);
    const titulo = String(dados.get("titulo") ?? "");
    if (!String(dados.get("slug") ?? "").trim()) {
      dados.set("slug", titulo.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""));
    }
    if (inicial) dados.set("id", inicial.id);
    setOcupado(true);
    setMensagem(null);
    try {
      const resposta = await fetch("/api/admin/materiais", {
        method: inicial ? "PATCH" : "POST",
        headers: { "x-corz-csrf": csrf() },
        body: dados,
      });
      const corpo = await resposta.json();
      if (!resposta.ok || !corpo.ok) {
        throw new Error(corpo.erros?.slug?.[0] ?? corpo.erro ?? "Não foi possível salvar o material.");
      }
      if (!inicial) {
        router.replace(`/admin/materiais/${corpo.id}`);
      } else {
        for (const nome of ["arquivo", "capa"]) {
          const entrada = formulario.elements.namedItem(nome);
          if (entrada instanceof HTMLInputElement) entrada.value = "";
        }
        setMensagem({ erro: false, texto: "Material salvo." });
        router.refresh();
      }
    } catch (erro) {
      setMensagem({ erro: true, texto: erro instanceof Error ? erro.message : "Não foi possível salvar o material." });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={enviar} aria-busy={ocupado} className="space-y-4">
      <fieldset disabled={ocupado} className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <section className={painel}>
            <h2 className={subtitulo}>Conteúdo</h2>
            <label className="block text-sm font-medium">Título
              <input className={campo} name="titulo" required maxLength={120} defaultValue={inicial?.titulo} />
            </label>
            <label className="block text-sm font-medium">Endereço (slug)
              <input className={campo} name="slug" maxLength={160} defaultValue={inicial?.slug} placeholder="Gerado a partir do título" />
            </label>
            <label className="block text-sm font-medium">Descrição
              <textarea className={campo} name="descricao" required maxLength={3000} rows={4} defaultValue={inicial?.descricao} />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">Tipo
                <select className={campo} name="tipo" defaultValue={inicial?.tipo}>
                  {TIPOS_MATERIAIS.map((tipo) => <option key={tipo}>{tipo}</option>)}
                </select>
              </label>
              <label className="text-sm font-medium">Páginas
                <input className={campo} name="paginas" type="number" min={1} max={10000} required defaultValue={inicial?.paginas ?? 1} />
              </label>
            </div>
          </section>
          <section className={painel}>
            <h2 className={subtitulo}>Arquivo e capa</h2>
            <label className="block text-sm font-medium">Arquivo PDF
              <input className={campo} name="arquivo" type="file" accept="application/pdf,.pdf" />
            </label>
            <p className="text-xs text-[#535678]">{inicial?.arquivo ? `Arquivo atual: ${inicial.arquivo}` : "Até 15 MB."}</p>
            <label className="block text-sm font-medium">Capa
              <input className={campo} name="capa" type="file" accept="image/jpeg,image/png,image/webp" />
            </label>
            {inicial?.capa ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={inicial.capa} alt="Capa atual" className="aspect-video w-32 rounded-md object-cover" />
            ) : <p className="text-xs text-[#535678]">JPEG, PNG ou WebP de até 3 MB.</p>}
          </section>
        </div>
        <div className="space-y-5">
          <section className={painel}>
            <h2 className={subtitulo}>Publicação</h2>
            <label className="block text-sm font-medium">Status
              <select className={campo} name="status" defaultValue={inicial?.status ?? "RASCUNHO"}>
                {Object.entries(STATUS_MATERIAIS).map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
              </select>
            </label>
            <label className="block text-sm font-medium">Artigos vinculados
              <select
                name="artigos"
                className={campo}
                multiple
                size={Math.min(7, Math.max(3, artigos.length))}
                defaultValue={artigos.filter((artigo) => inicial && artigo.materialId === inicial.id).map((artigo) => artigo.id)}
              >
                {artigos.map((artigo) => (
                  <option key={artigo.id} value={artigo.id} disabled={!!artigo.materialId && artigo.materialId !== inicial?.id}>
                    {artigo.titulo}{artigo.materialId && artigo.materialId !== inicial?.id ? " (já vinculado)" : ""}
                  </option>
                ))}
              </select>
            </label>
          </section>
          <section className={painel}>
            <h2 className={subtitulo}>Formulário de desbloqueio</h2>
            <p className="text-sm text-[#535678]">Nome, e-mail, empresa, cargo, número de unidades e aceite da política de privacidade são obrigatórios.</p>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" name="telefoneObrigatorio" defaultChecked={inicial?.telefoneObrigatorio} className="accent-[#3f39bd]" />
              Exigir telefone
            </label>
          </section>
          <button disabled={ocupado} className="rounded-md bg-[#3f39bd] px-4 py-2 text-sm font-medium text-white disabled:opacity-60">
            {ocupado ? "Salvando…" : "Salvar material"}
          </button>
          {mensagem && <p role={mensagem.erro ? "alert" : "status"} className="text-sm">{mensagem.texto}</p>}
        </div>
      </fieldset>
    </form>
  );
}
