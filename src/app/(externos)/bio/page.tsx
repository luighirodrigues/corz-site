import type { Metadata } from "next";
import Image from "next/image";
import { cache } from "react";
import LuzMarca from "@/components/sistema/LuzMarca";
import { lerBioPublicada, type Bio } from "@/lib/bio";
import { CAMINHO_BIO, origemOficial } from "@/lib/dominios";
import { AcaoBio } from "./acoes";
import estilos from "./bio.module.css";
import { SimboloBio } from "./simbolo";

const SITE = origemOficial("site");
const BIO = `${SITE}${CAMINHO_BIO}`;
const ASSETS = "/bio-assets";
const publicada = cache(lerBioPublicada);

export async function generateMetadata(): Promise<Metadata> {
  const { titulo } = await publicada();
  const imagem = new URL(`${ASSETS}/compartilhar.jpg`, SITE).href;
  return {
    title: { absolute: "CORZ Tecnologia" },
    description: titulo,
    alternates: {
      canonical: BIO,
      types: { "text/markdown": [{ url: new URL("/llms.txt", SITE), title: "Resumo da CORZ" }] },
    },
    robots: { index: false, follow: false, nocache: true },
    manifest: `${ASSETS}/site.webmanifest`,
    icons: {
      icon: [`${ASSETS}/favicon.ico`, { url: `${ASSETS}/favicon.svg`, type: "image/svg+xml" }],
      apple: `${ASSETS}/apple-touch-icon.png`,
    },
    openGraph: {
      type: "website", locale: "pt_BR", url: BIO, title: "CORZ Tecnologia", description: titulo,
      images: [{ url: imagem, width: 1200, height: 630, alt: "CORZ Tecnologia" }],
    },
    twitter: { card: "summary_large_image", title: "CORZ Tecnologia", description: titulo, images: [imagem] },
  };
}

type Busca = Record<string, string | string[] | undefined>;
const CAMPANHA = { utm_source: "instagram", utm_medium: "bio", utm_campaign: "link_na_bio" };
const ICONES: Record<string, string> = {
  "comercial-whatsapp": "M5 18l1-4a8 8 0 1 1 3 3z M9 8c1 4 3 6 7 7",
  "suporte-whatsapp": "M4 14v-3a8 8 0 1 1 16 0v3 M4 12h3v6H4z M17 12h3v6h-3z M20 18l-3 3h-4",
  solucoes: "M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z",
  site: "M3 5h18v14H3z M3 9h18 M7 7h1",
  linkedin: "M5 9v10 M5 5h.01 M10 19V9m0 4a4 4 0 0 1 8 0v6",
  "avaliar-google": "m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z",
  carreiras: "M3 8h18v12H3z M8 8V4h8v4 M3 13h18 M10 13v2h4v-2",
  podcast: "M8 18a8 8 0 1 1 8 0 M12 13h.01 M10 15h4l-.7 6h-2.6z",
  instagram: "M4 4h16v16H4z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0m2-5h.01",
  email: "M3 5h18v14H3z M3 7l9 6 9-6",
  telefone: "M7 3H4c-1 0-1 1-1 2 0 7 8 15 15 15 1 0 2 0 2-1v-3l-5-2-2 2c-3-2-5-4-6-6l2-2z",
  mapa: "M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0z M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
};
const SETA = "M6 18 18 6M9 6h9v9";

function Icone({ caminho }: { caminho: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={caminho} />
    </svg>
  );
}

function comCampanha(destino: string, busca: Busca) {
  const url = new URL(destino);
  if (url.origin !== SITE) return destino;
  for (const [chave, padrao] of Object.entries(CAMPANHA)) {
    const informado = busca[chave];
    if (!url.searchParams.has(chave)) url.searchParams.set(chave, typeof informado === "string" ? informado.slice(0, 100) || padrao : padrao);
  }
  return url.href;
}

function saudacao() {
  const hora = Number(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "numeric", hourCycle: "h23" }).format());
  if (hora >= 5 && hora < 12) return "Bom dia.";
  if (hora >= 12 && hora < 18) return "Boa tarde.";
  return "Boa noite.";
}

function LinkBio({ link, busca }: { link: Bio["links"][number]; busca: Busca }) {
  const texto = <span><strong>{link.titulo}</strong>{link.descricao && <small>{link.descricao}</small>}</span>;
  if (link.tipo === "em-breve") return <div className={`${estilos.linha} ${estilos.breve}`}><Icone caminho={ICONES[link.id] ?? SETA} />{texto}<small>Em breve</small></div>;
  const destino = comCampanha(link.destino, busca);
  if (link.tipo === "destaque") return <a className={estilos.destaque} href={destino}>{texto}<span><Icone caminho={SETA} /></span></a>;
  if (link.tipo === "contato") {
    const copiavel = /^(?:mailto|tel):/.test(link.destino);
    return (
      <div className={estilos.contato}>
        <a href={destino}><Icone caminho={ICONES[link.id] ?? SETA} />{texto}</a>
        {copiavel && <AcaoBio valor={link.destino.slice(link.destino.indexOf(":") + 1)} rotulo={`Copiar ${link.titulo}`} />}
      </div>
    );
  }
  return <a className={estilos.linha} href={destino}><Icone caminho={ICONES[link.id] ?? SETA} />{texto}<Icone caminho={SETA} /></a>;
}

export default async function PaginaBio({ searchParams }: { searchParams: Promise<Busca> }) {
  const [bio, busca] = await Promise.all([publicada(), searchParams]);
  return (
    <div className={estilos.bio}>
      <div className={estilos.ambiente} aria-hidden="true">
        <LuzMarca />
      </div>
      <div className={estilos.pagina}>
        <div className={estilos.lado}>
          <header className={estilos.topo}>
            <a href={comCampanha(`${SITE}/`, busca)} aria-label="CORZ Tecnologia, ir para o site">
              <Image src="/marca/corz-horizontal-branco.svg" width={113} height={25} alt="CORZ Tecnologia" unoptimized />
            </a>
            <AcaoBio valor={BIO} rotulo="Compartilhar esta página" compartilhar />
          </header>
          <section className={estilos.abertura}>
            <SimboloBio arquivo={`${ASSETS}/simbolo.svg`} />
            <h1><span>{saudacao()}</span>{bio.titulo}</h1>
            <p>{bio.descricao}</p>
            {bio.aviso && <p className={estilos.estado}><span aria-hidden="true" />{bio.aviso}</p>}
          </section>
        </div>
        <main className={estilos.conteudo}>
          <nav aria-label="Links da CORZ" className={estilos.lista}>
            {bio.links.map((link) => <LinkBio key={link.id} link={link} busca={busca} />)}
          </nav>
          <footer className={estilos.rodape}>
            <span>© {new Date().getFullYear()} CORZ Tecnologia</span>
            <a href={comCampanha(`${SITE}/legal/privacidade`, busca)}>Política de privacidade</a>
          </footer>
        </main>
      </div>
    </div>
  );
}
