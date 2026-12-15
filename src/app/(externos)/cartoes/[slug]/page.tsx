import type { Metadata } from "next";
import Image from "next/image";
import { notFound, redirect } from "next/navigation";
import { cache, type ComponentProps, type ReactNode } from "react";
import LuzMarca from "@/components/sistema/LuzMarca";
import { atalhosCartao, buscarCartaoPublico, gerarQrCartao, gerarVCard, qrWifiCartao, urlCartao } from "@/lib/cartoes";
import { origensPublicas, PREFIXO_CARTOES } from "@/lib/dominios";
import { Compartilhar, CopiarPix, JanelaCartao, TrocarContato } from "./acoes";
import estilos from "./cartao.module.css";
import { IconeCartao } from "./icone";

export const dynamic = "force-dynamic";
const buscar = cache(buscarCartaoPublico);
const PECAS = ["esquerda", "direita", "base"] as const;
type Props = { params: Promise<{ slug: string }> };
type Icone = ComponentProps<typeof IconeCartao>["nome"];

function Atalho({ icone, rotulo }: { icone: Icone; rotulo: string }) {
  return <><span className={estilos.circulo}><IconeCartao nome={icone} /></span>{rotulo}</>;
}

function Linha({ icone, titulo, children }: { icone: Icone; titulo: string; children?: ReactNode }) {
  return (
    <>
      <IconeCartao nome={icone} className={estilos.iconeLinha} />
      <span><strong>{titulo}</strong>{children && <small>{children}</small>}</span>
      <IconeCartao nome="seta" className={estilos.seta} />
    </>
  );
}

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
  const base = PREFIXO_CARTOES + "/" + slug;
  const url = urlCartao(slug);
  const atalhos = atalhosCartao(dados);
  const telefones = atalhos.filter(({ endereco }) => endereco.startsWith("tel:"));
  const whatsapp = atalhos.find(({ titulo }) => titulo === "WhatsApp");
  const email = atalhos.find(({ endereco }) => endereco.startsWith("mailto:"));
  const mapa = atalhos.find(({ titulo }) => titulo === "Como chegar");
  const [wifi, offline] = await Promise.all([
    dados.wifi.rede ? qrWifiCartao(dados.wifi) : null,
    dados.exibirVcard ? gerarQrCartao(gerarVCard({ ...dados, endereco: "", site: "" }, url), "png") : null,
  ]);

  return (
    <main className={`${estilos.pagina} ${whatsapp ? estilos.comTroca : ""}`}>
      <div className={estilos.ambiente} aria-hidden="true"><LuzMarca /></div>
      <article className={estilos.cartao}>
        <header className={estilos.topo}>
          <a href={dados.site || site} aria-label="Site da CORZ Tecnologia"><Image src="/marca/corz-horizontal-branco.svg" alt="CORZ" width={96} height={21} unoptimized /></a>
        </header>
        <div className={estilos.perfil}>
          <svg className={estilos.simbolo} viewBox="0 0 1931 1484" aria-hidden="true" focusable="false">
            {PECAS.map((peca) => <use key={peca} className={estilos[peca]} href={`/marca/corz-simbolo-cartao.svg#${peca}`} />)}
          </svg>
          {dados.fotoId && <Image className={estilos.foto} src={base + "/foto"} alt="" width={140} height={140} unoptimized preload />}
          <h1>{dados.nome}</h1>
          <p>{[dados.cargo, dados.empresa].filter(Boolean).join(", ")}</p>
        </div>
        <div className={`${estilos.acoes} ${!dados.exibirVcard ? estilos.semVcard : ""}`}>
          {offline && (
            <JanelaCartao className={estilos.acao} titulo="Modo offline" botao={<><IconeCartao nome="qr" />Modo offline</>}>
              <p>Escaneie o QR code para guardar este contato sem precisar abrir o cartão online.</p>
              <Image className={estilos.codigoQr} src={"data:image/png;base64," + offline.toString("base64")} alt="QR code com os dados do contato" width={260} height={260} unoptimized />
            </JanelaCartao>
          )}
          {dados.exibirVcard && <a className={estilos.salvar} href={base + "/vcard"}><IconeCartao nome="salvar" />Salvar contato</a>}
          <Compartilhar nome={dados.nome} endereco={url} />
        </div>
        {atalhos.length > 0 && <nav className={estilos.atalhos} aria-label="Contato rápido">
          {telefones.length === 1 && <a className={estilos.atalho} href={telefones[0].endereco}><Atalho icone="telefone" rotulo="Ligar" /></a>}
          {telefones.length > 1 && <JanelaCartao className={estilos.atalho} titulo="Ligar" botao={<Atalho icone="telefone" rotulo="Ligar" />}>
            <div className={estilos.opcoes}>
              {telefones.map((telefone, indice) => (
                <a key={telefone.titulo} className={estilos.linha} href={telefone.endereco}>
                  <Linha icone="telefone" titulo={telefone.titulo}>{indice === 0 ? dados.celular : dados.telefoneFixo}</Linha>
                </a>
              ))}
            </div>
          </JanelaCartao>}
          {email && <a className={estilos.atalho} href={email.endereco}><Atalho icone="email" rotulo="E-mail" /></a>}
          {whatsapp && <a className={estilos.atalho} href={whatsapp.endereco}><Atalho icone="whatsapp" rotulo="WhatsApp" /></a>}
          {mapa && <JanelaCartao className={estilos.atalho} titulo="Como chegar" botao={<Atalho icone="mapa" rotulo="Mapa" />}>
            {dados.endereco && <p>{dados.endereco}</p>}
            <a className={estilos.salvar} href={mapa.endereco}>Abrir mapa <IconeCartao nome="seta" /></a>
          </JanelaCartao>}
        </nav>}
        {dados.links.length > 0 && <nav className={estilos.grupo} aria-label="Links">
          {dados.links.map((link, indice) => {
            const dominio = new URL(link.endereco).hostname.replace(/^www\./, "");
            const icone = dominio === "instagram.com" ? "instagram" : dominio === "linkedin.com" ? "linkedin" : "site";
            return <a key={indice} className={estilos.linha} href={link.endereco}><Linha titulo={link.titulo} icone={icone}>{dominio}</Linha></a>;
          })}
        </nav>}
        {(wifi || dados.pix.chave) && <div className={estilos.grupo}>
          {wifi && <JanelaCartao className={estilos.linha} titulo="Wi-Fi para visitantes" botao={<Linha icone="wifi" titulo="Wi-Fi para visitantes">{dados.wifi.rede}</Linha>}>
            <p>{dados.wifi.rede}</p>
            <Image className={estilos.codigoQr} src={"data:image/png;base64," + wifi.toString("base64")} alt="QR code para conectar ao Wi-Fi" width={260} height={260} unoptimized />
          </JanelaCartao>}
          {dados.pix.chave && <JanelaCartao className={estilos.linha} titulo="Chave Pix" botao={<Linha icone="pix" titulo="Chave Pix" />}>
            {dados.pix.nome && <p>{dados.pix.nome}{dados.pix.cidade && " · " + dados.pix.cidade}</p>}
            <p><code>{dados.pix.chave}</code></p>
            <CopiarPix chave={dados.pix.chave} />
          </JanelaCartao>}
        </div>}
        <footer className={estilos.rodape}>Cartão digital da <a href={dados.site || site}>{dados.empresa}</a></footer>
        <aside className={estilos.qr} aria-label="Abrir no celular">
          <strong>Acessar no celular</strong>
          <Image src={base + "/qr.svg"} alt={"QR code para abrir o cartão de " + dados.nome} width={164} height={164} unoptimized />
          <p>Aponte a câmera do celular para abrir este cartão.</p>
        </aside>
      </article>
      {whatsapp && <TrocarContato nome={dados.nome} whatsapp={whatsapp.endereco} />}
    </main>
  );
}
