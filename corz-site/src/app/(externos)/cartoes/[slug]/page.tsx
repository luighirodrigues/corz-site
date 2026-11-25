import type { Metadata } from "next";
import Image from "next/image";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { atalhosCartao, buscarCartaoPublico, qrWifiCartao, urlCartao } from "@/lib/cartoes";
import { origensPublicas } from "@/lib/dominios";
import { Compartilhar, CopiarPix } from "./acoes";
import estilos from "./cartao.module.css";

export const dynamic = "force-dynamic";
const buscar = cache(buscarCartaoPublico);
type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const cartao = await buscar(slug);
  const dados = cartao?.ativo ? cartao.publicado?.dados : null;
  const robots = { index: false, follow: false, nocache: true, noimageindex: true, nosnippet: true };
  if (!dados) return { title: "Cartão digital CORZ", robots };
  const url = urlCartao(slug);
  const titulo = dados.nome + " | " + dados.empresa;
  const descricao = [dados.cargo, dados.empresa].filter(Boolean).join(" · ");
  const images = dados.fotoId ? [{ url: url + "/foto", alt: "Foto de " + dados.nome }] : [];
  return {
    title: { absolute: titulo }, description: descricao, robots,
    alternates: { canonical: url },
    openGraph: { type: "profile", locale: "pt_BR", url, title: titulo, description: descricao, images },
    twitter: { card: "summary", title: titulo, description: descricao, images },
  };
}

export default async function CartaoPublico({ params }: Props) {
  const { slug } = await params;
  const cartao = await buscar(slug);
  if (!cartao?.publicado) notFound();
  const site = origensPublicas().site.href;
  if (!cartao.ativo) redirect(site);
  const { dados } = cartao.publicado;
  const base = "/" + slug;
  const url = urlCartao(slug);
  const wifi = dados.wifi.rede ? await qrWifiCartao(dados.wifi) : null;
  const atalhos = atalhosCartao(dados);

  return (
    <main className={estilos.pagina}>
      <article className={estilos.cartao}>
        <header className={estilos.topo}>
          <a href={site} aria-label="Site da CORZ Tecnologia"><Image src="/marca/corz-horizontal-branco.svg" alt="CORZ" width={112} height={24} unoptimized /></a>
        </header>
        <div className={estilos.perfil}>
          {dados.fotoId && <Image className={estilos.foto} src={base + "/foto"} alt="" width={136} height={136} unoptimized preload />}
          <h1>{dados.nome}</h1>
          {dados.cargo && <p>{dados.cargo}</p>}
          <p className={estilos.empresa}>{dados.empresa}</p>
        </div>
        <div className={estilos.conteudo}>
          {dados.exibirVcard && <a className={estilos.salvar} href={base + "/vcard"}>Salvar contato</a>}
          <div className={estilos.atalhos}>
            {atalhos.map((link) => <a key={link.titulo} href={link.endereco}>{link.titulo}</a>)}
          </div>
          {dados.endereco && <address>{dados.endereco}</address>}
          {dados.links.length > 0 && <nav className={estilos.links} aria-label="Links">
            {dados.links.map((link, indice) => <a key={indice} href={link.endereco}>{link.titulo}<span aria-hidden="true">↗</span></a>)}
          </nav>}
          {wifi && <details>
            <summary>Wi-Fi para visitantes</summary>
            <p>{dados.wifi.rede}</p>
            <Image src={"data:image/png;base64," + wifi.toString("base64")} alt="QR code para conectar ao Wi-Fi" width={164} height={164} unoptimized />
          </details>}
          {dados.pix.chave && <details>
            <summary>Chave Pix</summary>
            {dados.pix.nome && <p>{dados.pix.nome}{dados.pix.cidade && " · " + dados.pix.cidade}</p>}
            <p><code>{dados.pix.chave}</code></p>
            <CopiarPix chave={dados.pix.chave} />
          </details>}
          <div className={estilos.compartilhar}><Compartilhar nome={dados.nome} endereco={url} /></div>
        </div>
        <footer className={estilos.rodape}>Cartão digital da <a href={dados.site || site}>{dados.empresa}</a></footer>
      </article>
      <aside className={estilos.qr}>
        <Image src={base + "/qr.svg"} alt={"QR code para abrir o cartão de " + dados.nome} width={124} height={124} unoptimized />
        <p>Acesse pelo celular</p>
      </aside>
    </main>
  );
}
