"use client";

import { useState, type FormEvent } from "react";
import { csrf } from "@/lib/cliente";
import type { Bio } from "@/lib/bio";
import { useHidratado } from "../../login/useHidratado";

const CAMPO = "w-full rounded-md border border-[#dadcec] bg-white px-3 py-2 text-sm";
const ROTULO = "grid gap-1 text-sm";
const ACAO = "rounded-md border border-[#dadcec] px-3 py-1.5 text-sm enabled:hover:bg-papel-050 disabled:opacity-50";
const TIPOS = { normal: "Padrão", destaque: "Destaque", contato: "Contato", "em-breve": "Em breve" } as const;

type Link = Bio["links"][number];

export default function EditorBio({ inicial }: { inicial: { revisao: number; conteudo: Bio } }) {
  const hidratado = useHidratado();
  const [conteudo, definirConteudo] = useState(inicial.conteudo);
  const [salvo, definirSalvo] = useState(inicial);
  const [acao, definirAcao] = useState<"salvar" | "publicar" | null>(null);
  const [retorno, definirRetorno] = useState<{ texto: string; erro: boolean } | null>(null);
  const sujo = JSON.stringify(conteudo) !== JSON.stringify(salvo.conteudo);

  function editarLink(id: string, alteracao: Partial<Link>) {
    definirConteudo((previo) => ({ ...previo, links: previo.links.map((link) => link.id === id ? { ...link, ...alteracao } : link) }));
  }

  function mover(indice: number, deslocamento: number) {
    definirConteudo((previo) => {
      const links = [...previo.links];
      const destino = indice + deslocamento;
      if (destino < 0 || destino >= links.length) return previo;
      const [link] = links.splice(indice, 1);
      links.splice(destino, 0, link);
      return { ...previo, links };
    });
  }

  function adicionar() {
    const id = crypto.randomUUID();
    definirConteudo((previo) => ({
      ...previo,
      links: [...previo.links, { id, titulo: "", descricao: "", destino: "", tipo: "normal", visivel: true }],
    }));
  }

  async function enviar(intencao: "salvar" | "publicar") {
    if (acao || !hidratado || (intencao === "publicar" && sujo)) return;
    definirAcao(intencao);
    definirRetorno(null);
    try {
      const resposta = await fetch("/api/admin/bio", {
        method: intencao === "salvar" ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", "x-corz-csrf": csrf() },
        body: JSON.stringify(intencao === "salvar" ? { revisao: salvo.revisao, conteudo } : { revisao: salvo.revisao }),
      });
      const resultado = await resposta.json().catch(() => null) as { erro?: string } | null;
      if (!resposta.ok) throw new Error(resultado?.erro ?? "Não foi possível atualizar a bio.");
      if (intencao === "salvar") definirSalvo({ revisao: salvo.revisao + 1, conteudo });
      definirRetorno({ erro: false, texto: intencao === "salvar" ? "Rascunho salvo." : "Bio publicada." });
    } catch (erro) {
      definirRetorno({ erro: true, texto: erro instanceof Error ? erro.message : "Não foi possível atualizar a bio." });
    } finally {
      definirAcao(null);
    }
  }

  function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (sujo) void enviar("salvar");
  }

  return (
    <form onSubmit={salvar} aria-busy={!!acao}>
      <fieldset disabled={!hidratado || !!acao} className="space-y-5">
        <section aria-labelledby="bio-abertura" className="space-y-3 rounded-xl border border-[#dadcec] bg-white p-5">
          <h2 id="bio-abertura" className="font-display text-xl font-bold">Abertura</h2>
          <label className={ROTULO}>Título
            <input required maxLength={200} className={CAMPO} value={conteudo.titulo} onChange={(e) => definirConteudo({ ...conteudo, titulo: e.target.value })} />
          </label>
          <label className={ROTULO}>Descrição
            <textarea required rows={2} maxLength={500} className={CAMPO} value={conteudo.descricao} onChange={(e) => definirConteudo({ ...conteudo, descricao: e.target.value })} />
          </label>
          <label className={ROTULO}>Aviso de atendimento
            <input maxLength={160} className={CAMPO} value={conteudo.aviso} onChange={(e) => definirConteudo({ ...conteudo, aviso: e.target.value })} />
          </label>
        </section>
        <section aria-labelledby="bio-links" className="space-y-3 rounded-xl border border-[#dadcec] bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="bio-links" className="font-display text-xl font-bold">Links</h2>
            <button type="button" className={ACAO} onClick={adicionar} disabled={conteudo.links.length >= 30}>Adicionar link</button>
          </div>
          {conteudo.links.length === 0 && <p className="text-sm text-[#535678]">A bio ainda não tem links.</p>}
          <ol className="space-y-3">
            {conteudo.links.map((link, indice) => (
              <li key={link.id}>
                <fieldset className="space-y-3 rounded-lg border border-[#dadcec] px-3 pb-3">
                  <legend className="px-1 text-sm font-semibold">{link.titulo || `Link ${indice + 1}`}</legend>
                  <div className="grid gap-3 md:grid-cols-2">
                    <label className={ROTULO}>Título do link
                      <input required maxLength={90} className={CAMPO} value={link.titulo} onChange={(e) => editarLink(link.id, { titulo: e.target.value })} />
                    </label>
                    <label className={ROTULO}>Destino
                      <input type="url" required={link.tipo !== "em-breve"} maxLength={2048} placeholder="https://, mailto: ou tel:" className={CAMPO} value={link.destino} onChange={(e) => editarLink(link.id, { destino: e.target.value })} />
                    </label>
                    <label className={ROTULO}>Descrição
                      <input maxLength={240} className={CAMPO} value={link.descricao} onChange={(e) => editarLink(link.id, { descricao: e.target.value })} />
                    </label>
                    <label className={ROTULO}>Estilo
                      <select className={CAMPO} value={link.tipo} onChange={(e) => editarLink(link.id, { tipo: e.target.value as Link["tipo"] })}>
                        {Object.entries(TIPOS).map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
                      </select>
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="mr-auto flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={link.visivel} onChange={(e) => editarLink(link.id, { visivel: e.target.checked })} /> Visível na bio
                    </label>
                    <button type="button" className={ACAO} disabled={indice === 0} onClick={() => mover(indice, -1)} aria-label={`Subir ${link.titulo || `link ${indice + 1}`}`}>Subir</button>
                    <button type="button" className={ACAO} disabled={indice === conteudo.links.length - 1} onClick={() => mover(indice, 1)} aria-label={`Descer ${link.titulo || `link ${indice + 1}`}`}>Descer</button>
                    <button type="button" className={`${ACAO} text-vinho`} onClick={() => definirConteudo({ ...conteudo, links: conteudo.links.filter(({ id }) => id !== link.id) })}>Remover</button>
                  </div>
                </fieldset>
              </li>
            ))}
          </ol>
        </section>
        <footer className="flex flex-wrap items-center gap-3">
          <button type="submit" className={ACAO} disabled={!sujo}>{acao === "salvar" ? "Salvando…" : "Salvar rascunho"}</button>
          <button type="button" onClick={() => void enviar("publicar")} disabled={sujo} className="rounded-md bg-[#3f39bd] px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
            {acao === "publicar" ? "Publicando…" : "Publicar"}
          </button>
          {retorno && <p role={retorno.erro ? "alert" : "status"} className={`text-sm ${retorno.erro ? "text-vinho" : "text-[#535678]"}`}>{retorno.texto}</p>}
        </footer>
      </fieldset>
    </form>
  );
}
