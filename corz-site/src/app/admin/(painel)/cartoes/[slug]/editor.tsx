"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import type { Cartao, DadosCartao } from "@/lib/cartoes";
import { apiAdmin, csrf } from "@/lib/cliente";

const API = "/api/admin/cartoes";
const vazio: DadosCartao = {
  nome: "", cargo: "", empresa: "CORZ Tecnologia", fotoId: null, celular: "", telefoneFixo: "", email: "",
  endereco: "", mapa: "", site: "", mensagemWhatsapp: "", links: [], exibirVcard: true,
  wifi: { rede: "", senha: "", seguranca: "WPA" }, pix: { chave: "", nome: "", cidade: "" },
};
const CAIXA = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";
const BOTAO = "rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50";
const DESTAQUE = "rounded-lg bg-aco px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white">
      <h2 className="border-b border-slate-200 px-4 py-3 font-display text-lg font-bold">{titulo}</h2>
      <div className="space-y-3 p-4">{children}</div>
    </section>
  );
}

function Campo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return <label className="block min-w-0 space-y-1 text-sm font-medium"><span>{titulo}</span>{children}</label>;
}

export default function EditorCartao({ inicial, origem }: { inicial: Cartao | null; origem: string }) {
  const router = useRouter();
  const [salvo, setSalvo] = useState(inicial);
  const [slug, setSlug] = useState(inicial?.slug ?? "");
  const [dados, setDados] = useState(inicial?.rascunho ?? vazio);
  const [ocupado, setOcupado] = useState(false);
  const [mensagem, setMensagem] = useState("");
  const [falha, setFalha] = useState(false);
  const normalizado = slug.trim();
  const valido = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalizado) && normalizado.length <= 64;
  const alterado = !salvo || normalizado !== salvo.slug || JSON.stringify(dados) !== JSON.stringify(salvo.rascunho);
  const foto = dados.fotoId ? API + "/foto?id=" + encodeURIComponent(dados.fotoId) : "";
  const endereco = origem + "/" + normalizado;
  const downloads = salvo ? API + "/" + salvo.slug : "";
  const status = salvo?.publicado ? (salvo.ativo ? "Publicado" : "Desativado") : "Rascunho";

  function editar<K extends keyof DadosCartao>(campo: K, valor: DadosCartao[K]) {
    setDados((atual) => ({ ...atual, [campo]: valor }));
  }

  function campo(chave: "nome" | "cargo" | "empresa" | "celular" | "telefoneFixo" | "email" | "endereco" | "mapa" | "site" | "mensagemWhatsapp",
    titulo: string, { tipo = "text", max = 120, obrigatorio = false } = {}) {
    return <Campo titulo={titulo}><input className={CAIXA} type={tipo} maxLength={max} required={obrigatorio}
      value={dados[chave]} onChange={(e) => editar(chave, e.target.value)} /></Campo>;
  }

  async function executar(acao: () => Promise<string>) {
    setOcupado(true);
    setMensagem("");
    setFalha(false);
    try {
      setMensagem(await acao());
    } catch (erro) {
      setFalha(true);
      setMensagem(erro instanceof Error ? erro.message : "Não foi possível concluir a operação.");
    } finally {
      setOcupado(false);
    }
  }

  async function salvar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await executar(async () => {
      const resposta = await apiAdmin(API, {
        metodo: "PATCH", corpo: { slug: normalizado, anterior: salvo?.slug ?? null, revisao: salvo?.revisao ?? 0, dados },
      });
      if (!resposta.ok) throw new Error(String(resposta.dados.erro || "Não foi possível salvar o cartão."));
      const local = { ...dados, links: dados.links.map((link) => ({ titulo: link.titulo.trim(), endereco: link.endereco.trim() })) };
      setSalvo({
        slug: normalizado, revisao: (salvo?.revisao ?? 0) + 1, rascunho: local,
        publicado: salvo?.publicado ?? null, ativo: salvo?.ativo ?? false,
      });
      setDados(local);
      if (normalizado !== salvo?.slug) router.replace("/admin/cartoes/" + normalizado);
      return "Rascunho salvo.";
    });
  }

  async function publicar(ativo: boolean) {
    if (!salvo) return;
    await executar(async () => {
      const resposta = await apiAdmin(API, { corpo: { slug: salvo.slug, revisao: salvo.revisao, ativo } });
      if (!resposta.ok) throw new Error(String(resposta.dados.erro || "Não foi possível atualizar a publicação."));
      setSalvo({
        ...salvo, ativo, revisao: salvo.revisao + 1,
        publicado: ativo ? { revisao: salvo.revisao, dados: salvo.rascunho } : salvo.publicado,
      });
      return ativo ? "Cartão publicado." : "Cartão desativado.";
    });
  }

  async function enviarFoto(arquivo: File) {
    await executar(async () => {
      const resposta = await fetch(API + "/foto", {
        method: "POST", headers: { "Content-Type": arquivo.type, "x-corz-csrf": csrf() }, body: arquivo,
      });
      const resultado = await resposta.json();
      if (!resposta.ok || typeof resultado.id !== "string") throw new Error(resultado.erro || "Não foi possível enviar a foto.");
      editar("fotoId", resultado.id);
      return "Foto carregada. Salve o rascunho para manter a alteração.";
    });
  }

  return (
    <form onSubmit={salvar} className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link href="/admin/cartoes" className="text-sm text-aco underline underline-offset-4">Cartões digitais</Link>
          <h1 className="mt-2 break-words font-display text-3xl font-bold">{salvo?.rascunho.nome || "Novo cartão"}</h1>
          <p className="mt-1 text-sm text-[#535678]">{status}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={ocupado || !alterado} className={BOTAO}>Salvar rascunho</button>
          {salvo?.ativo && <button type="button" disabled={ocupado} className={BOTAO} onClick={() => void publicar(false)}>Desativar cartão</button>}
          <button type="button" disabled={ocupado || alterado} className={DESTAQUE} onClick={() => void publicar(true)}>
            {salvo?.ativo ? "Publicar alterações" : salvo?.publicado ? "Reativar cartão" : "Publicar cartão"}
          </button>
        </div>
      </header>
      {mensagem && <p role={falha ? "alert" : "status"} className={falha ? "text-sm text-red-700" : "text-sm text-green-800"}>{mensagem}</p>}
      <fieldset disabled={ocupado} className="grid min-w-0 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(300px,350px)]">
        <div className="min-w-0 space-y-5">
          <Secao titulo="Pessoa">
            <div className="grid gap-3 sm:grid-cols-2">{campo("nome", "Nome", { obrigatorio: true })}{campo("cargo", "Cargo")}</div>
            {campo("empresa", "Empresa", { obrigatorio: true })}
            <div className="flex flex-wrap items-center gap-3">
              {foto && <Image src={foto} width={60} height={60} alt="" className="aspect-square rounded-full object-cover" unoptimized />}
              <Campo titulo="Foto">
                <input className={CAIXA} type="file" accept="image/jpeg,image/png,image/webp" onChange={(evento) => {
                  const arquivo = evento.currentTarget.files?.[0];
                  if (arquivo) void enviarFoto(arquivo);
                  evento.currentTarget.value = "";
                }} />
              </Campo>
              {foto && <button className={BOTAO} type="button" onClick={() => editar("fotoId", null)}>Remover foto</button>}
            </div>
          </Secao>
          <Secao titulo="Contato">
            <div className="grid gap-3 sm:grid-cols-2">
              {campo("celular", "Celular e WhatsApp", { tipo: "tel", max: 40 })}
              {campo("telefoneFixo", "Telefone fixo", { tipo: "tel", max: 40 })}
            </div>
            {campo("email", "E-mail", { tipo: "email", max: 180 })}
            {campo("mensagemWhatsapp", "Mensagem inicial do WhatsApp", { max: 400 })}
            {campo("endereco", "Endereço", { max: 300 })}
            {campo("mapa", "Link do mapa", { tipo: "url", max: 2048 })}
            {campo("site", "Site da empresa", { tipo: "url", max: 2048 })}
          </Secao>
          <Secao titulo="Links extras">
            {dados.links.map((link, indice) => (
              <div key={indice} className="space-y-2 rounded-lg border border-slate-200 p-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <Campo titulo="Texto do link"><input className={CAIXA} required maxLength={80} value={link.titulo} onChange={(e) =>
                    editar("links", dados.links.map((item, i) => i === indice ? { ...item, titulo: e.target.value } : item))} /></Campo>
                  <Campo titulo="Endereço do link"><input className={CAIXA} required type="url" maxLength={2048} value={link.endereco} onChange={(e) =>
                    editar("links", dados.links.map((item, i) => i === indice ? { ...item, endereco: e.target.value } : item))} /></Campo>
                </div>
                <button type="button" className={BOTAO} onClick={() => editar("links", dados.links.filter((_, i) => i !== indice))}>Remover link</button>
              </div>
            ))}
            <button type="button" className={BOTAO} disabled={dados.links.length >= 15}
              onClick={() => editar("links", [...dados.links, { titulo: "", endereco: "" }])}>Adicionar link</button>
          </Secao>
          <Secao titulo="Opções de contato">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={dados.exibirVcard} onChange={(e) => editar("exibirVcard", e.target.checked)} /> Exibir botão Salvar contato
            </label>
            <details className="space-y-2 rounded-lg border border-slate-200 p-3">
              <summary className="cursor-pointer text-sm font-medium">Wi-Fi de visitantes</summary>
              <Campo titulo="Nome da rede"><input className={CAIXA} maxLength={64} value={dados.wifi.rede} onChange={(e) => editar("wifi", { ...dados.wifi, rede: e.target.value })} /></Campo>
              <Campo titulo="Senha da rede"><input className={CAIXA} maxLength={64} value={dados.wifi.senha} onChange={(e) => editar("wifi", { ...dados.wifi, senha: e.target.value })} /></Campo>
              <Campo titulo="Segurança da rede"><select className={CAIXA} value={dados.wifi.seguranca} onChange={(e) => editar("wifi", { ...dados.wifi, seguranca: e.target.value as "WPA" | "WEP" })}>
                <option>WPA</option><option>WEP</option>
              </select></Campo>
            </details>
            <details className="space-y-2 rounded-lg border border-slate-200 p-3">
              <summary className="cursor-pointer text-sm font-medium">Pix</summary>
              <Campo titulo="Chave Pix"><input className={CAIXA} maxLength={77} value={dados.pix.chave} onChange={(e) => editar("pix", { ...dados.pix, chave: e.target.value })} /></Campo>
              <Campo titulo="Recebedor"><input className={CAIXA} maxLength={80} value={dados.pix.nome} onChange={(e) => editar("pix", { ...dados.pix, nome: e.target.value })} /></Campo>
              <Campo titulo="Cidade"><input className={CAIXA} maxLength={50} value={dados.pix.cidade} onChange={(e) => editar("pix", { ...dados.pix, cidade: e.target.value })} /></Campo>
            </details>
          </Secao>
        </div>
        <aside className="min-w-0 space-y-5">
          <Secao titulo="Endereço público">
            <Campo titulo="Slug"><input className={CAIXA} value={slug} onChange={(e) => setSlug(e.target.value)}
              required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength={64} readOnly={!!salvo?.publicado} /></Campo>
            <p className="break-all text-sm text-[#535678]">{endereco}</p>
            {salvo?.publicado && <a className="text-sm text-aco underline underline-offset-4" href={origem + "/" + salvo.slug} target="_blank" rel="noreferrer">Abrir endereço público</a>}
          </Secao>
          <Secao titulo="Prévia">
            <div className="space-y-2 rounded-2xl bg-[#0b0a32] p-5 text-center text-[#f3f5fd]">
              {foto && <Image src={foto} width={84} height={84} alt="" className="mx-auto aspect-square rounded-full border border-[#8c80ff] object-cover" unoptimized />}
              <p className="break-words font-display text-xl font-bold">{dados.nome || "Nome da pessoa"}</p>
              <p className="break-words text-sm text-[#d7d9f1]">{[dados.cargo, dados.empresa].filter(Boolean).join(" · ")}</p>
              {dados.exibirVcard && <p className="rounded-lg bg-[#624cff] px-2 py-2 text-sm font-semibold">Salvar contato</p>}
              {[dados.celular || dados.telefoneFixo ? "WhatsApp" : "", dados.celular || dados.telefoneFixo ? "Ligar" : "", dados.email ? "Enviar e-mail" : "",
                dados.mapa || dados.endereco ? "Como chegar" : "", ...dados.links.map((link) => link.titulo), dados.wifi.rede ? "Wi-Fi para visitantes" : "",
                dados.pix.chave ? "Chave Pix" : ""].filter(Boolean).map((rotulo, i) => <p key={i} className="break-words rounded-lg bg-[#242259] px-2 py-1 text-sm">{rotulo}</p>)}
            </div>
          </Secao>
          <Secao titulo="QR code e arquivos">
            {valido && <Image className="mx-auto rounded-lg border border-slate-200" src={API + "/" + normalizado + "/qr.svg?previa=1"}
              alt="QR code do endereço público" width={144} height={144} unoptimized />}
            {salvo && !alterado ? <div className="flex flex-wrap gap-2">
              <a className={BOTAO} href={downloads + "/qr.svg"}>QR em SVG</a><a className={BOTAO} href={downloads + "/qr.png"}>QR em PNG</a>
              <a className={BOTAO} href={downloads + "/contato.vcf"}>vCard (.vcf)</a><a className={BOTAO} href={downloads + "/cartao.zip"}>Baixar .zip</a>
            </div> : <p className="text-sm text-[#535678]">Salve o rascunho para baixar os arquivos.</p>}
          </Secao>
        </aside>
      </fieldset>
    </form>
  );
}
